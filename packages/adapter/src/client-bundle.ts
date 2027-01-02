import { readFileSync, existsSync, writeFileSync, unlinkSync, statSync, rmSync, mkdtempSync, mkdirSync } from 'node:fs';
import { resolve, join, dirname, relative, sep, isAbsolute, win32 } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir, availableParallelism } from 'node:os';
import { build, transform } from './esbuild-fallback.js';
import { hashedName } from '@vesk/adapter/src/asset-hash';
import { stripCodeTypes } from '@vesk/compiler/src/strip-ts';
import { parse, parseGeneratedJs } from '@vesk/compiler/src/parser';
import { compileClient, compileClientBoth, nameAllocFor, vskComponentNames } from '@vesk/compiler/src/client-codegen';
import { VskComponentOwners } from '@vesk/compiler/src/vsk-collision';
import { resolveComponentName } from '@vesk/compiler/src/server-codegen';
import { collectVskImportPaths, vskImportLines } from '@vesk/compiler/src/vsk-imports';
import { inlineMdContentAttrs, guessProjectRoots } from '@vesk/compiler/src/md-inline';
import { resolveImportPath, resolveSsrModule, findTsconfigPath } from '@vesk/compiler/src/module-imports';
import { serverOnlyPlugin } from '@vesk/adapter/src/server-only-plugin';
import type { RouteNode, ClientBundleOptions, ClientBundleResult, ChunkEntry, MonolithicBundleParts, ClientBundleChunkSpec, ClientBundleFileEntry } from '@vesk/adapter/src/types';
import { trimNewlines, underscoreBrackets } from '@vesk/adapter/src/text-utils';

/**
 * Run `fn` over `items` with at most `limit` in flight, preserving input
 * order in the result array. The first rejection propagates once the in-flight
 * work settles, so a `--strict` chunk failure still fails the build rather than
 * being swallowed by a sibling's success.
 */
async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  let firstError: unknown = null;
  const worker = async (): Promise<void> => {
    for (;;) {
      const i = next++;
      if (i >= items.length) return;
      if (firstError !== null) return;
      try {
        out[i] = await fn(items[i], i);
      } catch (e) {
        if (firstError === null) firstError = e;
        return;
      }
    }
  };
  const workers: Promise<void>[] = [];
  for (let i = 0; i < Math.min(limit, items.length); i++) workers.push(worker());
  await Promise.all(workers);
  if (firstError !== null) throw firstError;
  return out;
}

const __dirname = dirname(fileURLToPath(import.meta.url));

function fileUnchanged(filePath: string, cached: { mtimeMs: number; size: number }): boolean {
  try {
    const st = statSync(filePath);
    return st.mtimeMs === cached.mtimeMs && st.size === cached.size;
  } catch {
    return false;
  }
}

function hasServerMiddleware(nodes: RouteNode[]): boolean {
  for (const node of nodes) {
    if (node.hasMiddleware) return true;
    if (node.children?.length && hasServerMiddleware(node.children)) return true;
  }
  return false;
}

export function isLocalOrAbsoluteImport(source: string): boolean {
  return isAbsolute(source) || win32.isAbsolute(source) || source.startsWith('./') || source.startsWith('../');
}

function buildRouterOpts(options?: ClientBundleOptions, serverMiddleware?: boolean): string {
  const ttl = options?.routeDataCache;
  const opts: string[] = [];
  if (serverMiddleware) opts.push('serverMiddleware: true');
  if (typeof ttl === 'number' && ttl > 0) {
    opts.push(`routeDataCache: ${ttl}`);
  }
  return opts.length ? `, { ${opts.join(', ')} }` : '';
}

function findRuntimeSrc(appDir: string): string {
  const monorepoRoot = resolve(__dirname, '..', '..', '..');
  const candidates = [
    resolve(monorepoRoot, 'packages', 'runtime', 'dist'),
    resolve(appDir, '..', 'node_modules', '@vesk/runtime'),
    resolve(appDir, 'node_modules', '@vesk/runtime'),
  ];
  for (const base of candidates) {
    for (const dir of [base, join(base, 'dist')]) {
      if (existsSync(join(dir, 'index-client.js'))) return dir;
    }
  }
  throw new Error('@vesk/runtime/dist not found — run "npm run build" first');
}

/**
 * Pure name-collection used by `generateClientBundle`'s tree-shake request.
 *
 * Parses the (already compiled) client module with the compiler's AST pass and
 * keeps only genuine top-level `import { … } from '@vesk/runtime…'` declarations.
 * Import-shaped text inside template literals, strings, or comments — e.g. a
 * doc code sample stored as `const md = \`import { VeskResponse } from
 * '@vesk/runtime/server'\`` — never becomes an ImportDeclaration node, so those
 * server-only names cannot poison the client runtime request. This is
 * deliberately AST-only (no text scanning): text heuristics are what let
 * server-only names leak into the client tree-shake request in the first
 * place. If the compiled module ever fails to parse, we collect nothing rather
 * than guess.
 */
export function extractRuntimeImportNames(code: string): string[] {
  const names: string[] = [];
  // Shares the parse with the strip passes (same generated string, read-only
  // AST) — see parseForStrip.
  const ast = parseForStrip(code) as { body?: Array<unknown> } | null;
  if (!ast) return names;
  const body = ast.body ?? [];
  for (const raw of body) {
    const node = raw as {
      type?: string;
      importKind?: string;
      source?: { value?: unknown };
      specifiers?: Array<{
        type?: string;
        imported?: { name?: string } | null;
        local?: { name?: string } | null;
      }>;
    };
    if (node.type !== 'ImportDeclaration') continue;
    const src = node.source?.value;
    if (typeof src !== 'string' || !(src === '@vesk/runtime' || src.startsWith('@vesk/runtime/'))) continue;
    if (node.importKind === 'type') continue;
    for (const spec of node.specifiers ?? []) {
      const name = spec.type === 'ImportSpecifier' ? spec.imported?.name : spec.local?.name;
      if (name) names.push(name);
    }
  }
  return names;
}

/**
 * Minimal structural view of a compiled client module's top-level statements.
 * Everything here is read from the compiler's AST — no text scanning — so
 * import-shaped doc samples inside template literals are never treated as real
 * statements (see `removeCompiledNodes`).
 */
interface CompiledNode {
  type?: string;
  importKind?: string;
  source?: { value?: unknown };
  id?: { name?: string };
  declarations?: Array<{ id?: { name?: string }; init?: { type?: string; object?: { type?: string; name?: string } } }>;
  declaration?: {
    type?: string;
    object?: { type?: string; name?: string };
    declarations?: Array<{ init?: { type?: string; object?: { type?: string; name?: string } } }>;
  };
  start?: number;
  end?: number;
}

function isRuntimeImport(node: CompiledNode): boolean {
  if (node.type !== 'ImportDeclaration') return false;
  const src = node.source?.value;
  return src === '@vesk/runtime' || (typeof src === 'string' && src.startsWith('@vesk/runtime/'));
}

function isVskImport(node: CompiledNode): boolean {
  if (node.type !== 'ImportDeclaration') return false;
  const src = node.source?.value;
  return typeof src === 'string' && src.endsWith('.vsk');
}

function isAnyImport(node: CompiledNode): boolean {
  return node.type === 'ImportDeclaration';
}

/**
 * Generated client-preamble nodes the bundle must not re-emit: the local
 * `const __components = {}` / `const __hydrators = {}` registries plus the
 * `__cleanup` / `__place` helpers — the chunk IIFEs already define their own
 * registries, so a second declaration in the same scope would shadow the live
 * map (registrations would land on a detached object).
 */
function isRuntimePreamble(node: CompiledNode): boolean {
  if (node.type === 'FunctionDeclaration' && (node.id?.name === '__cleanup' || node.id?.name === '__place' || node.id?.name === '__reconcileRegion')) {
    return true;
  }
  if (node.type === 'VariableDeclaration') {
    const name = node.declarations?.[0]?.id?.name;
    return name === '__components' || name === '__hydrators';
  }
  return false;
}

/**
 * `export default __components[<name>];` / `export const <name> = __components[<name>];`
 * aliases emitted by codegen. Hydrate-mode codegen emits the same alias against
 * `__hydrators`. The bundle registers components on those maps directly, so
 * these module-level re-exports must go — two surviving `export default`s in
 * one chunk are a `SyntaxError: Identifier '.default' has already been
 * declared` that kills every page script.
 */
function isComponentExport(node: CompiledNode): boolean {
  const isRegistry = (ref: unknown): boolean => {
    const n = ref as { type?: string; object?: { type?: string; name?: string } } | null | undefined;
    return !!n && n.type === 'MemberExpression' && n.object?.type === 'Identifier'
      && (n.object.name === '__components' || n.object.name === '__hydrators');
  };
  if (node.type === 'ExportDefaultDeclaration') {
    return isRegistry(node.declaration);
  }
  if (node.type === 'ExportNamedDeclaration') {
    const init = node.declaration?.type === 'VariableDeclaration' ? node.declaration.declarations?.[0]?.init : undefined;
    return isRegistry(init);
  }
  return false;
}

/**
 * Top-level statements an HMR eval snippet must never carry: imports,
 * re-exports and the registry preamble (`const __components = …`,
 * `const __hydrators = …`) plus the `__cleanup` / `__place` helpers. The
 * eval runs against a live chunk scope where those already exist.
 */
export function isSnippetDrop(node: CompiledNode): boolean {
  if (isAnyImport(node) || isComponentExport(node) || isRuntimePreamble(node)) return true;
  return node.type === 'VariableDeclaration'
    && (node.declarations?.[0]?.id?.name === '__components'
      || node.declarations?.[0]?.id?.name === '__hydrators');
}

/**
 * Extracts matched top-level statements from a compiled client module using
 * the parser's exact `start`/`end` offsets — the complement of
 * `removeCompiledNodes`. AST-only, like everything else in this file.
 */
function extractCompiledNodes(code: string, isTarget: (node: CompiledNode) => boolean): string {
  let ast: unknown;
  try {
    ast = parse(code);
  } catch {
    return '';
  }
  const parts: string[] = [];
  for (const raw of (ast as { body?: Array<unknown> }).body ?? []) {
    const node = raw as CompiledNode;
    if (isTarget(node) && typeof node.start === 'number' && typeof node.end === 'number') {
      let cut = node.end;
      if (code[cut] === ';') cut++;
      parts.push(code.slice(node.start, cut));
    }
  }
  return parts.join('\n');
}

function isModuleLevel(node: CompiledNode): boolean {
  // import/export statements must stay at module top level (hoisted imports
  // of the same module are harmless duplicates); everything else is scoped.
  return node.type === 'ImportDeclaration'
    || node.type === 'ExportNamedDeclaration'
    || node.type === 'ExportDefaultDeclaration';
}

/**
 * When a chunk's esbuild bundle fails to resolve bare specifiers, the
 * historical fallback strips every import, leaving dangling free identifiers
 * that surface as a baffling `ReferenceError: X is not defined` at render
 * time. Native-only `@vesk/*` library imports can NEVER resolve in the
 * browser dev preview — make that a first-class, readable failure by emitting
 * a throwing proxy for every binding those imports declare: the binding reads
 * as a function, so `typeof` stays truthful, and the throw carries the
 * library, the binding, and the remedy. Other bare specifiers (e.g. `motion`,
 * dev-preview-provided) are left dangling — genuinely missing packages still
 * fail as ReferenceErrors, which is honest. AST-only; never a text scan.
 */
export function nativeLibraryImportStubs(code: string): string {
  let ast: unknown;
  try {
    ast = parse(code);
  } catch {
    return '';
  }
  const body = (ast as { body?: Array<CompiledNode> }).body ?? [];
  const bindings: Array<[string, string]> = [];
  for (const node of body) {
    if (node?.type !== 'ImportDeclaration') continue;
    const src = node.source?.value;
    if (typeof src !== 'string' || !src.startsWith('@vesk/') || src.startsWith('@vesk/runtime')) continue;
    for (const spec of (node as { specifiers?: Array<{ local?: { name?: string } }> }).specifiers ?? []) {
      if (typeof spec?.local?.name === 'string') bindings.push([spec.local.name, src]);
    }
  }
  if (bindings.length === 0) return '';
  const lines = bindings.map(([local, spec]) => {
    const message =
      `web preview: native library "${spec}" has no browser equivalent on the web ` +
      `(dev-only) — binding "${local}" cannot be provided in vesk dev --web. Build for Android to use it.`;
    const thrower = `throw Object.assign(new Error(${JSON.stringify(message)}), { __veskPreviewMissing: ${JSON.stringify(spec)} })`;
    return (
      `const ${local} = new Proxy(function () {}, { ` +
      `get: function () { ${thrower}; }, ` +
      `apply: function () { ${thrower}; }, ` +
      `construct: function () { ${thrower}; } });`
    );
  });
  return lines.join('\n') + '\n\n';
}

/**
 * Report, and under `--strict` fail on, a server-only package that reached a
 * client chunk.
 *
 * Not an error by default: importing `../db.ts` from a page is the normal way
 * to write a server-rendered page, and the import is harmless as long as the
 * binding is only touched during SSR — which is the whole reason the bundler
 * substitutes a throwing stub instead of breaking the module. `--strict` is the
 * gate for authors who want the build to refuse it outright, the same bargain
 * `--strict` already makes for unresolvable chunk imports.
 */
function reportServerOnlyImports(
  chunkName: string,
  hits: Array<{ specifier: string; binding: string; importer: string }>,
  strict: boolean | undefined,
): void {
  const detail = [...new Set(hits.map(h => `"${h.binding}" from "${h.specifier}"`))].join(', ');
  if (strict) {
    throw new Error(
      `[vesk] ${chunkName} imports a server-only package in client code: ${detail}. ` +
      'Move that work into an API route (app/api/**/route.ts) or a server action. ' +
      'Pass without --strict to allow it (the binding is replaced by a throwing stub).',
    );
  }
  console.error(
    `[vesk] ${chunkName}: removed server-only import from client code (${detail}). ` +
    'It is replaced by a stub that throws if the component calls it at runtime — ' +
    'server-only work belongs in an API route or a server action.',
  );
}

/**
 * Demotes surviving value exports to plain declarations (`export const x`
 * becomes `const x`) and drops bare re-export lists (`export { x }`,
 * `export default …`). Code-split chunks execute as classic scripts inside
 * an IIFE, so any `export` statement is a SyntaxError — and the chunk-local
 * binding is all cross-file references need (components resolve through the
 * `__components` / `__hydrators` registries). Offset-based on the parser AST.
 */
export function demoteExports(code: string): string {
  let ast: unknown;
  try {
    ast = parse(code);
  } catch {
    return code;
  }
  const body = (ast as { body?: Array<unknown> }).body ?? [];
  type Edit = { start: number; end: number; text: string };
  const edits: Edit[] = [];
  for (const raw of body) {
    const node = raw as CompiledNode & { declaration?: CompiledNode & { start?: number; end?: number } };
    if (typeof node.start !== 'number' || typeof node.end !== 'number') continue;
    if (node.type === 'ExportNamedDeclaration' && node.declaration
      && typeof node.declaration.start === 'number' && typeof node.declaration.end === 'number') {
      edits.push({ start: node.start, end: node.end, text: code.slice(node.declaration.start, node.declaration.end) });
    } else if (node.type === 'ExportNamedDeclaration' || node.type === 'ExportDefaultDeclaration') {
      let cut = node.end;
      if (code[cut] === ';') cut++;
      edits.push({ start: node.start, end: cut, text: '' });
    }
  }
  edits.sort((a, b) => b.start - a.start);
  for (const e of edits) code = code.slice(0, e.start) + e.text + code.slice(e.end);
  return code;
}

/**
 * Parse-free stand-in for the per-chunk `import` scan: a chunk carries live
 * `import` statements iff its deduped head rendered non-empty, or its import
 * merge aborted (in which case some file bodies retain their raw imports for
 * esbuild to bundle). Equivalent to parsing the assembled chunk code, without
 * the ~50-100KB acorn parse per chunk on every dev rebuild.
 */
function chunkHasImports(headLen: number, mergeAborted: boolean): boolean {
  return headLen > 0 || mergeAborted;
}

/**
 * Scans a module's own source for the names it imports from `@vesk/runtime*`.
 * The shared-module pass needs them so the entry bundle publishes exactly the
 * bindings the shared code will read back off `globalThis`.
 */
export function runtimeImportsOf(filePath: string, seen: Set<string> = new Set()): string[] {
  if (seen.has(filePath)) return [];
  seen.add(filePath);
  let text: string;
  try {
    text = readFileSync(filePath, 'utf8');
  } catch {
    return [];
  }
  // AST only. Import-shaped text inside template literals is content, not an
  // import — a docs page whose sample says `import { HttpError } from
  // '@vesk/runtime/src/resource'` must not force a client tree-shake request
  // for a name the client barrel may not export. Text scanning here used to
  // hoist those samples into the shared bundle and break hydration with
  // "does not provide an export named …".
  let ast: { body?: Array<unknown> } | null = null;
  try {
    ast = parse(text, { filename: filePath }) as { body?: Array<unknown> };
  } catch {
    return [];
  }
  const names: string[] = [];
  const relatives: string[] = [];
  const collect = (node: {
    source?: { value?: unknown } | null;
    importKind?: string | null;
    specifiers?: Array<{ type?: string; importKind?: string | null; imported?: { name?: string } | null; local?: { name?: string } | null }>;
  }, runtimeNames: boolean): void => {
    const src = node.source?.value;
    if (typeof src !== 'string') return;
    if (src === '@vesk/runtime' || src.startsWith('@vesk/runtime/')) {
      if (!runtimeNames || node.importKind === 'type') return;
      for (const spec of node.specifiers ?? []) {
        if (spec.importKind === 'type') continue;
        const name = spec.type === 'ImportSpecifier' ? spec.imported?.name : spec.local?.name;
        if (name) names.push(name);
      }
    } else if (src.startsWith('.')) {
      relatives.push(src);
    }
  };
  for (const raw of ast.body ?? []) {
    const node = raw as {
      type?: string;
      source?: { value?: unknown } | null;
      importKind?: string | null;
      specifiers?: Array<{ type?: string; importKind?: string | null; imported?: { name?: string } | null; local?: { name?: string } | null }>;
    };
    if (node.type === 'ImportDeclaration') collect(node, true);
    // Re-exports (`export { x } from '@vesk/runtime'`, `export * from './x'`)
    // are imports too; the shared bundle must publish their runtime bindings
    // and follow their relative graph.
    else if (node.type === 'ExportNamedDeclaration' || node.type === 'ExportAllDeclaration') collect(node, true);
  }
  // Shared modules import each other (student.ts -> ./store), and the shim
  // redirects EVERY @vesk/runtime import in the shared bundle — including the
  // transitive ones. Exporting only the direct sources' bindings makes
  // esbuild reject the build ("No matching export in runtime-shim.js"), the
  // pass falls back to per-chunk inlining, and every chunk gets its own copy
  // of the store: writes land in one Cell, components subscribe to another.
  for (const relativeImport of relatives) {
    const base = resolve(dirname(filePath), relativeImport);
    const candidates = [base, `${base}.ts`, `${base}.tsx`, `${base}.js`, `${base}.jsx`,
      join(base, 'index.ts'), join(base, 'index.tsx'), join(base, 'index.js')];
    for (const candidate of candidates) {
      try {
        if (!existsSync(candidate) || !statSync(candidate).isFile()) continue;
      } catch {
        continue;
      }
      names.push(...runtimeImportsOf(candidate, seen));
      break;
    }
  }
  return names;
}

/**
 * esbuild resolver that redirects `@vesk/runtime*` imports in the shared-module
 * pass to a generated shim reading the ENTRY bundle's runtime off `globalThis`.
 * `shimPath` is generated by the caller, which knows which names are needed.
 */
function sharedRuntimeResolver(shimPath: string): {
  name: string;
  setup: (build: { onResolve: (filter: unknown, cb: (args: { path: string }) => { path: string } | null) => void }) => void;
} {
  return {
    name: 'vesk-shared-runtime',
    setup(build) {
      build.onResolve({ filter: /^@vesk\/runtime(\/.*)?$/ }, () => ({ path: shimPath }));
    },
  };
}

interface ChunkSpecifier {
  kind: 'default' | 'namespace' | 'named';
  local?: string;
  imported?: string;
}

/**
 * Accumulates every import a code-split chunk needs and rebuilds it as a
 * single deduped import block.
 *
 * A chunk is the concatenation of several independently compiled files, and
 * each file's component AND hydrator both keep their imports verbatim. So the
 * same named binding frequently appears multiple times in one chunk — once per
 * (file, comp|hyd) pair, plus once per extra file. acorn's `parse()` rejects
 * that with `Identifier has already been declared`, so a naive `import` scan
 * used to silently pass and esbuild — which rejects the same duplicates —
 * never ran; the chunk shipped with raw `import` statements inside its
 * classic-script IIFE and hydration died with `SyntaxError: Cannot use import
 * statement outside a module`.
 *
 * Processing each file's contribution in isolation avoids the duplicate
 * bindings entirely (a single compiled file parses cleanly), folds the imports
 * into a per-source map keyed by local binding, strips them from the file
 * body, and later emits one merged import block at the top of the chunk.
 */
class ChunkImports {
  private bySource = new Map<string, {
    default?: ChunkSpecifier;
    namespace?: ChunkSpecifier;
    named: Map<string, ChunkSpecifier>;
  }>();
  private aborted = false;
  private abortReason: string | null = null;

  private fail(reason: string, code: string): string {
    if (!this.aborted) {
      this.aborted = true;
      this.abortReason = reason;
    }
    return code;
  }

  /** Folds one file's imports into the merged set and returns the code with its imports stripped. */
  add(code: string, filePath: string, specSink?: ClientBundleChunkSpec[]): string {
    if (!code || this.aborted) return code;
    let ast: unknown;
    try {
      ast = parse(code);
    } catch {
      // A single compiled file is always valid ESM; if it somehow is not,
      // stop merging so the assembler falls back to the historical path.
      return this.fail(`unparseable contribution from ${filePath}`, code);
    }
    const body = (ast as { body?: Array<unknown> }).body ?? [];
    const ranges: Array<[number, number]> = [];
    for (const raw of body) {
      const node = raw as CompiledNode & { specifiers?: Array<unknown>; source?: { value?: unknown } };
      if (node.type !== 'ImportDeclaration' || typeof node.start !== 'number' || typeof node.end !== 'number') continue;
      const src = node.source?.value;
      if (typeof src !== 'string') continue;
      const resolved = resolveImportPath(src, dirname(filePath));
      for (const spec of node.specifiers ?? []) {
        const s = spec as { type?: string; local?: { name?: string }; imported?: { name?: string } };
        const local = s.local?.name;
        if (typeof local !== 'string') return this.fail(`nameless specifier from '${resolved}' in ${filePath}`, code);
        if (s.type === 'ImportDefaultSpecifier') {
          if (!this.foldSpec(resolved, 'default', local, undefined, filePath, code)) return code;
          specSink?.push({ source: resolved, kind: 'default', local });
        } else if (s.type === 'ImportNamespaceSpecifier') {
          if (!this.foldSpec(resolved, 'namespace', local, undefined, filePath, code)) return code;
          specSink?.push({ source: resolved, kind: 'namespace', local });
        } else if (s.type === 'ImportSpecifier') {
          const imported = s.imported?.name;
          if (typeof imported !== 'string') return this.fail(`nameless named-import from '${resolved}' in ${filePath}`, code);
          if (!this.foldSpec(resolved, 'named', local, imported, filePath, code)) return code;
          specSink?.push({ source: resolved, kind: 'named', local, imported });
        }
      }
      let cut = node.end;
      if (code[cut] === ';') cut++;
      ranges.push([node.start, cut]);
    }
    if (ranges.length === 0) return code;
    return removeRanges(code, ranges);
  }

  /**
   * Shared single-spec fold used by both the fresh compile path and the
   * parse-free warm replay. Returns false (and aborts the merge) on a
   * conflicting binding — same shape as the pre-refactor inline logic.
   */
  foldSpec(source: string, kind: 'default' | 'namespace' | 'named', local: string, imported: string | undefined, filePath: string, code: string): boolean {
    let group = this.bySource.get(source);
    if (!group) {
      group = { named: new Map() };
      this.bySource.set(source, group);
    }
    if (kind === 'default') {
      if (group.default && group.default.local !== local) { this.fail(`conflicting default imports from '${source}' in ${filePath}`, code); return false; }
      group.default = { kind: 'default', local };
    } else if (kind === 'namespace') {
      if (group.namespace && group.namespace.local !== local) { this.fail(`conflicting namespace imports from '${source}' in ${filePath}`, code); return false; }
      group.namespace = { kind: 'namespace', local };
    } else {
      if (typeof imported !== 'string') { this.fail(`nameless named-import from '${source}' in ${filePath}`, code); return false; }
      const existing = group.named.get(imported);
      if (existing && existing.local !== local) { this.fail(`'${imported}' from '${source}' bound to both '${existing.local}' and '${local}' in ${filePath}`, code); return false; }
      group.named.set(imported, { kind: 'named', local, imported });
    }
    return true;
  }

  /** True when every file parsed and merged cleanly (no conflict, no parse abort). */
  get ok(): boolean {
    return !this.aborted;
  }

  /** Why the merge aborted (null when `ok`). Surfaced by the assembler. */
  get reason(): string | null {
    return this.abortReason;
  }

  /** Every import source this chunk's merged block pulls in (absolute paths). */
  sources(): string[] {
    return this.aborted ? [] : [...this.bySource.keys()];
  }

  /**
   * The named bindings this chunk imports from `source`, so a shared-module
   * shim can re-export exactly what consumers use (re-exporting `*` from the
   * real module would drag it back into the chunk being built).
   */
  bindingsFor(source: string): { named: string[]; hasDefault: boolean } {
    const group = this.bySource.get(source);
    if (!group) return { named: [], hasDefault: false };
    return { named: [...group.named.keys()].sort(), hasDefault: !!group.default };
  }

  /** Renders the deduped import block (empty string when there are no imports). */
  render(): string {
    if (this.aborted || this.bySource.size === 0) return '';
    const lines: string[] = [];
    const sources = [...this.bySource.keys()].sort();
    for (const src of sources) {
      const g = this.bySource.get(src)!;
      const parts: string[] = [];
      if (g.default) parts.push(`import ${g.default.local} from ${JSON.stringify(src)}`);
      if (g.namespace) parts.push(`import * as ${g.namespace.local} from ${JSON.stringify(src)}`);
      const named = [...g.named.values()].sort((a, b) => (a.imported! < b.imported! ? -1 : 1));
      if (named.length > 0) {
        const specs = named.map((sp) => (sp.imported === sp.local ? sp.local! : `${sp.imported} as ${sp.local}`)).join(', ');
        parts.push(`import { ${specs} } from ${JSON.stringify(src)}`);
      }
      lines.push(parts.join('\n'));
    }
    return lines.join('\n');
  }
}

/** Removes a set of offset ranges from a source string, high-to-low. */
function removeRanges(code: string, ranges: Array<[number, number]>): string {
  const sorted = [...ranges].sort((a, b) => b[0] - a[0]);
  let out = code;
  for (const [start, end] of sorted) {
    out = out.slice(0, start) + out.slice(end);
  }
  return out.trim();
}

/**
 * Historical cache replay: re-parse a cached entry's import-carrying codes
 * and re-fold them into the chunk accumulator. Used only on rare fold aborts
 * and old-style cache entries — the parse-free fast path is the norm.
 */
function fallbackReplay(cached: ClientBundleFileEntry, filePath: string, imports: ChunkImports): string {
  const comp = cached.compCode ? trimNewlines(imports.add(cached.compCode, filePath)) : '';
  const hyd = cached.hydCode ? trimNewlines(imports.add(cached.hydCode, filePath)) : '';
  return [comp, hyd].filter(Boolean).join('\n');
}

/**
 * Scopes one file's contribution to the shared chunk: module-level
 * import/export statements pass through untouched, all other top-level
 * statements (component registrations, top-level `const` helpers, …) are
 * wrapped in a block. Without this, same-named top-level bindings from
 * different `.vsk` files (e.g. two files declaring `const stages`) collide
 * in the concatenated chunk scope and the whole chunk fails to parse —
 * killing hydration for the entire page. Cross-file references always go
 * through the `__components` / `__hydrators` registries (never bare
 * identifiers), so hiding file locals in a block is safe; assignments like
 * `__components["X"] = …` still reach the outer binding.
 */
function scopeFileContribution(code: string): string {
  const head = extractCompiledNodes(code, isModuleLevel);
  const rest = removeCompiledNodes(code, isModuleLevel);
  if (!rest.trim()) return head;
  const scoped = (head ? head + '\n' : '') + '{\n' + rest + '\n}';
  // Never trade a potential duplicate-binding error for a certain syntax
  // error: if the scoped form does not parse, keep the original.
  try {
    parse(scoped);
    return scoped;
  } catch {
    return code;
  }
}

/**
 * Single-parse composition of `demoteExports(removeCompiledNodes(code,
 * isSnippetDrop))`: drop matches and demote surviving exports in ONE acorn
 * pass over the original offsets. The two operations never overlap (dropped
 * statements are imports/preamble/component-re-exports; demoted ones are
 * other export declarations), so composing their edits yields byte-identical
 * output — at roughly half the parse cost of the two-pass chain the HMR
 * hot path used to run on every edit.
 */
export function stripAndDemoteInOnePass(code: string): string {
  const ast = parseForStrip(code);
  if (!ast) return code;
  const body = ast.body ?? [];
  type Edit = { start: number; end: number; text?: string };
  const edits: Edit[] = [];
  for (const raw of body) {
    const node = raw as CompiledNode & { declaration?: CompiledNode & { start?: number; end?: number } };
    if (typeof node.start !== 'number' || typeof node.end !== 'number') continue;
    const isExport = node.type === 'ExportNamedDeclaration' || node.type === 'ExportDefaultDeclaration';
    if (isSnippetDrop(node)) {
      let cut = node.end;
      if (code[cut] === ';') cut++;
      if (code.startsWith('\r\n', cut)) cut += 2;
      else if (code[cut] === '\n' || code[cut] === '\r') cut++;
      edits.push({ start: node.start, end: cut });
    } else if (isExport && node.type === 'ExportNamedDeclaration' && node.declaration
      && typeof node.declaration.start === 'number' && typeof node.declaration.end === 'number') {
      edits.push({ start: node.start, end: node.end, text: code.slice(node.declaration.start, node.declaration.end) });
    } else if (isExport) {
      let cut = node.end;
      if (code[cut] === ';') cut++;
      edits.push({ start: node.start, end: cut });
    }
  }
  if (edits.length === 0) return code;
  edits.sort((a, b) => b.start - a.start);
  for (const e of edits) {
    code = code.slice(0, e.start) + (e.text ?? '') + code.slice(e.end);
  }
  return code;
}

/**
 * Builds the eval-safe HMR update snippet for one compiled file: drops
 * imports, re-exports and the registry preamble (`const __components = …`,
 * `const __hydrators = …`), demotes remaining value exports, and wraps the
 * rest in a block. Component registrations (`__components["X"] = …`) still
 * reach the live registries and stay visible to nothing else, file
 * top-level bindings (`const navItems`, helpers, …) stay visible to the
 * component closures that reference them, and repeated evals of the same
 * file can no longer redeclare its top-level consts. Without the file
 * scope, an updated component renders against missing bindings and the
 * swap fails with a ReferenceError that surfaces nowhere the tests assert
 * (no reload, stale DOM, zero page errors).
 *
 * Single-parse strip+demote (see `stripAndDemoteInOnePass`) — this sits on
 * the dev-server's per-edit hot path, where the old two-pass chain cost a
 * second full acorn parse on every file save.
 */
export function buildHmrEvalSnippet(code: string): string {
  const body = stripAndDemoteInOnePass(code).trim();
  if (!body) return '';
  const scoped = `{\n${body}\n}`;
  // Never trade a potential duplicate-binding error for a certain syntax
  // error: if the scoped form does not parse, keep the unscoped body. The body
  // is generated JS, so plain acorn is the right tool (parseGeneratedJs) and
  // it must not go through the cache: this string is unique per call.
  return parseGeneratedJs(scoped) !== null ? scoped : body;
}

/**
 * Removes matched top-level statements from a compiled client module using the
 * parser's exact `start`/`end` offsets — never a text scan, so a doc sample
 * stored inside a template literal can never be mistaken for a real statement.
 * If the module cannot be parsed it is returned untouched (the compiler's own
 * output is always valid ESM, so that branch is unreachable in practice).
 */
/**
 * Parsed-AST cache for the strip passes over GENERATED code.
 *
 * Every compiled file goes through several `removeCompiledNodes` passes with
 * different predicates (`isVskImport`, `isRuntimeImport`, `isComponentExport`,
 * ...) and each one used to re-parse the same string with the full `.vsk`
 * pipeline. On a CPU profile of a 28-route build, parsing was ~70% of the
 * whole build and the generated-code strips were the bulk of it. The ASTs are
 * only read here (node.start/end plus the caller's predicate), so one parse can
 * serve every pass over the same string.
 *
 * Bounded: cleared wholesale past the cap, because a watch session keeps
 * calling this with new strings forever.
 */
const stripAstCache = new Map<string, { body?: unknown[] } | null>();
const STRIP_AST_CACHE_MAX = 512;

function parseForStrip(code: string): { body?: unknown[] } | null {
  const hit = stripAstCache.get(code);
  if (hit !== undefined) return hit;
  // Plain acorn for generated JS (see parseGeneratedJs); the `.vsk` pipeline
  // only for the rare module it cannot read.
  let ast = parseGeneratedJs(code) as { body?: unknown[] } | null;
  if (!ast) {
    try {
      ast = parse(code) as { body?: unknown[] };
    } catch {
      ast = null;
    }
  }
  if (stripAstCache.size >= STRIP_AST_CACHE_MAX) stripAstCache.clear();
  stripAstCache.set(code, ast);
  return ast;
}

export function removeCompiledNodes(code: string, isTarget: (node: CompiledNode) => boolean): string {
  const ast = parseForStrip(code);
  if (!ast) return code;
  const ranges: Array<[number, number]> = [];
  for (const raw of ast.body ?? []) {
    const node = raw as CompiledNode;
    if (isTarget(node) && typeof node.start === 'number' && typeof node.end === 'number') {
      ranges.push([node.start, node.end]);
    }
  }
  if (ranges.length === 0) return code;
  ranges.sort((a, b) => b[0] - a[0]);
  for (const [start, end] of ranges) {
    let cut = end;
    if (code[cut] === ';') cut++;
    if (code.startsWith('\r\n', cut)) cut += 2;
    else if (code[cut] === '\n' || code[cut] === '\r') cut++;
    code = code.slice(0, start) + code.slice(cut);
  }
  return code;
}

/** Name of the cross-route shared chunk. Route chunks import from it. */
export const SHARED_CHUNK_NAME = 'shared.js';

/**
 * esbuild stamps every bundled module with a `// <path>` banner. The shared,
 * per-chunk and mono passes write their entries into `mkdtemp` scratch dirs, so
 * that random suffix lands in the chunk BYTES — and because production chunk
 * names are content hashes, it changes the hash on every build even when the
 * source is byte-identical. (The shared scratch dir is the worst offender: its
 * shim modules are imported by every route chunk, so its name leaks into all of
 * them AND the entry bundle.) Strip the random suffix so the banner, and
 * therefore the hash, is stable across builds. Without this, every rebuild
 * emits a fresh copy of every chunk instead of overwriting in place.
 */
const SCRATCH_PREFIXES = ['tmp-vesk-chunk-', 'tmp-vesk-shared-', 'tmp-vesk-mono-'] as const;

/**
 * Normalizes scratch paths by scanning characters — no regex (AGENTS: codegen
 * text is never regex-rewritten). A match is a literal scratch prefix followed
 * by the random alphanumeric suffix `mkdtemp` appended.
 */
export function stabilizeScratchPaths(code: string): string {
  let out = '';
  let i = 0;
  while (i < code.length) {
    let prefix: string | null = null;
    for (const candidate of SCRATCH_PREFIXES) {
      if (code.startsWith(candidate, i)) { prefix = candidate; break; }
    }
    if (!prefix) { out += code[i]; i++; continue; }
    out += prefix;
    i += prefix.length;
    while (i < code.length) {
      const c = code.charCodeAt(i);
      const alnum = (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
      if (!alnum) break;
      i++;
    }
  }
  return out;
}

/**
 * The chunk file stem for a route: its directory under `app/`, with dynamic
 * segment brackets neutralised. Exported so the dev server can map an incoming
 * chunk request back to its route (see routeFullPathForChunk) without
 * duplicating the naming rule.
 */
export function buildChunkName(appDir: string, node: RouteNode): string {
  const dir = relative(appDir, node.sourceDir || '');
  const parts = dir.split(sep).filter(Boolean);
  const slug = parts.length > 0 ? parts.join('-') : 'index';
  return underscoreBrackets(slug);
}

export async function generateClientBundle(
  routeTree: RouteNode[],
  appDir: string,
  componentMap?: Map<string, string>,
  options?: ClientBundleOptions,
): Promise<ClientBundleResult> {
  const runtimeDir = findRuntimeSrc(appDir);

  let seen = new Set<string>();
  const __stats = { chunks: 0, compiled: 0, distinct: new Set<string>(), parseMs: 0 };
  const chunks: ChunkEntry[] = [];
  const runtimeImportNames = new Set<string>();
  const cache = options?.cache;
  const minify = options?.minify === true;
  const safeMinify = minify ? { minifyWhitespace: true, minifySyntax: true } : {};
  const only = options?.only && options.only.length > 0 ? new Set(options.only) : null;
  // `undefined` means every route; an empty array means none (only the shared
  // chunk is built). The dev HMR path relies on that distinction when an edit
  // affects no route chunk.
  const onlyRoutes = options?.onlyRoutes !== undefined ? new Set(options.onlyRoutes) : null;
  const returnEdited = !!options?.returnEditedSources && !!only;
  const editedSources = returnEdited ? new Map<string, string>() : undefined;
  const editedNames = returnEdited ? new Map<string, string | null>() : undefined;
  let cachedFileHits = 0;
  let compiledFiles = 0;
  let mainFromCache = false;
  // Shared-module bundle inlined at the top of the entry chunk (code-split
  // path only). Non-empty when app modules are shared between route chunks.
  let sharedModuleBundle = '';

  function mustReuseWithoutStat(filePath: string): boolean {
    return !!only && !only.has(filePath);
  }

  /**
   * Collects the runtime names a module genuinely imports from `@vesk/runtime*`
   * (see `extractRuntimeImportNames`). Deliberately AST-only — import-shaped
   * text inside template literals (e.g. a doc sample `const md = \`import {
   * VeskResponse } from '@vesk/runtime/server'\``) must NOT force a client
   * tree-shake request for a server-only name.
   */
  function collectRuntimeImports(code: string): void {
    for (const name of extractRuntimeImportNames(code)) runtimeImportNames.add(name);
  }

  function stripRuntimeImport(code: string): string {
    return removeCompiledNodes(code, (node) => isRuntimeImport(node) || isRuntimePreamble(node));
  }

  function stripVskImports(code: string): string {
    return removeCompiledNodes(code, isVskImport);
  }

  function resolveVskImports(filePath: string, compile: (path: string, resolvedName: string | null) => void): string[] {
    const src = readFileSync(filePath, 'utf-8');
    const resolved: string[] = [];
    for (const importPath of collectVskImportPaths(vskImportLines(src), filePath)) {
      try {
        readFileSync(importPath);
      } catch {
        continue;
      }
      // resolvedName is intentionally null: compileFile derives the same
      // name from its own IR pass, and the alias branch is unreachable
      // when resolvedName matches — this avoids a second full parse of
      // every imported file.
      resolved.push(importPath);
      compile(importPath, null);
    }
    return resolved;
  }

  function stripExports(code: string): string {
    return removeCompiledNodes(code, isComponentExport);
  }

  function compileFile(filePath: string, resolvedName: string | null, output: string[], imports: ChunkImports): void {
    if (seen.has(filePath)) return;
    seen.add(filePath);

    // Cache-hit fast path: replay the entry's recorded contribution with no
    // file reads or parses. Deps recurse through the same path so each hit
    // costs one stat call (zero with `only`).
    const cachedEntry = cache?.files.get(filePath);
    // If one of this file's .md dependencies was the edited target, its
    // inlined content is stale by definition — force a recompile.
    let dependsOnEdited = false;
    if (cachedEntry && only && !only.has(filePath)) {
      for (const p of only) {
        if (cachedEntry.imports.includes(p)) { dependsOnEdited = true; break; }
      }
    }
    const cacheUsable = !!cachedEntry && !dependsOnEdited &&
      (mustReuseWithoutStat(filePath) || fileUnchanged(filePath, cachedEntry));
    const cached = cacheUsable ? cachedEntry : undefined;
    if (cached && cacheUsable) {
      cachedFileHits++;
      for (const dep of cached.imports) compileFile(dep, cache?.files.get(dep)?.actualName ?? '', output, imports);
      // Comp and hyd contributions of one file share its top-level bindings
      // (e.g. `const links` used by both the component and its hydrator),
      // so they must be scoped together in a single block. Cached codes keep
      // their imports; each side is folded separately because comp+hyd of one
      // file carry the same import twice (joint parse would abort the merge).
      // Mirror the fresh path exactly: strip, rename the hydrator registry,
      // trim — otherwise warm output drifts from cold output.
      let cachedFileCode = '';
      if (cached.compBody !== undefined) {
        // Parse-free warm replay: the body/scoped strings and the folded
        // import specifiers were computed once at fresh-compile time, so this
        // hit costs zero parses (the hot path paid ~5 acorn parses per cached
        // file per chunk before — ~4k parses per edit on the test app).
        let aborted = false;
        for (const s of cached.importSpecs ?? []) {
          if (!imports.foldSpec(s.source, s.kind, s.local, s.imported, filePath, cached.compCode)) { aborted = true; break; }
        }
        if (aborted) {
          // Rare fold conflict — fall back to the historical parse path so
          // the merge-abort semantics (and `ok` reporting) stay identical.
          cachedFileCode = fallbackReplay(cached, filePath, imports);
        } else if (cached.scoped) {
          output.push(cached.scoped);
        }
      } else {
        // Old-style entry (e.g. populated before the parse-free fields were
        // introduced): historical replay.
        cachedFileCode = fallbackReplay(cached, filePath, imports);
      }
      if (cachedFileCode.trim()) output.push(scopeFileContribution(cachedFileCode));
      for (const n of cached.runtimeNames) runtimeImportNames.add(n);
      if (cached.actualName && resolvedName !== null && cached.actualName !== resolvedName) {
        output.push(`Object.defineProperty(__components, ${JSON.stringify(resolvedName)}, { get: () => __components[${JSON.stringify(cached.actualName)}], configurable: true });`);
        output.push(`Object.defineProperty(__hydrators, ${JSON.stringify(resolvedName)}, { get: () => __hydrators[${JSON.stringify(cached.actualName)}], configurable: true });`);
      }
      return;
    }

    compiledFiles++;
    __stats.compiled++; __stats.distinct.add(filePath);
    let src = inlineMdContentAttrs(readFileSync(filePath, 'utf-8'), dirname(filePath), guessProjectRoots(appDir));
    const namesBefore = cache ? new Set(runtimeImportNames) : null;

    const importedPaths = resolveVskImports(filePath, (p, n) => compileFile(p, n, output, imports));

    // One parse/IR pass feeds both client modes AND the component-name
    // lookup — the dev hot path pays the acorn+TS parse once per edit
    // instead of three times.
    const __p0 = performance.now();
    const { comp: rawComp, hyd: rawHyd, name: actualName, aliases, reexportPaths, componentNames } = compileClientBoth(src, null, filePath);
    __stats.parseMs += performance.now() - __p0;
    for (const cn of componentNames || []) componentOwners.claim(cn, filePath);
    // Cache keeps the import-carrying codes so a warm build can re-fold them
    // into its own fresh accumulator; the emitted codes are import-stripped.
    // The bodies/specs/scoped artifacts are cached too so warm replay never
    // re-parses (see the `compBody !== undefined` fast path above).
    const compWithImports = rawComp ? stripExports(stripVskImports(stripRuntimeImport(rawComp))) : '';
    const hydWithImports = rawHyd ? stripExports(stripVskImports(stripRuntimeImport(rawHyd))) : '';
    const compSpecs: ClientBundleChunkSpec[] = [];
    const hydSpecs: ClientBundleChunkSpec[] = [];
    const compCode = compWithImports ? trimNewlines(imports.add(compWithImports, filePath, compSpecs)) : '';
    const hydCode = hydWithImports ? trimNewlines(imports.add(hydWithImports, filePath, hydSpecs)) : '';
    if (rawComp) collectRuntimeImports(rawComp);
    if (rawHyd) collectRuntimeImports(rawHyd);

    if (returnEdited && only!.has(filePath)) {
      // Eval-safe snippet for HMR fnSources (see buildHmrEvalSnippet):
      // full file scope so component closures keep their top-level
      // bindings, without imports/exports or the registry preamble, and
      // block-wrapped so repeated evals cannot redeclare them.
      editedSources!.set(filePath, rawComp ? buildHmrEvalSnippet(rawComp) : '');
      editedNames!.set(filePath, actualName);
    }

    // Comp and hyd contributions of one file share its top-level bindings,
    // so they are scoped together in a single block (see replay path above).
    const fileCode = [compCode, hydCode].filter(Boolean).join('\n');
    const scopedContribution = fileCode.trim() ? scopeFileContribution(fileCode) : '';
    if (scopedContribution) output.push(scopedContribution);
    if (actualName && resolvedName !== null && actualName !== resolvedName) {
      output.push(`Object.defineProperty(__components, ${JSON.stringify(resolvedName)}, { get: () => __components[${JSON.stringify(actualName)}], configurable: true });`);
      output.push(`Object.defineProperty(__hydrators, ${JSON.stringify(resolvedName)}, { get: () => __hydrators[${JSON.stringify(actualName)}], configurable: true });`);
    }
    // `.vsk` export/import aliases (`export { A as B }`, `import { A as B }`):
    // nothing is emitted for them, so register lazy getters that resolve to
    // the canonical name. Lazy because the target may be contributed later.
    for (const alias of aliases || []) {
      output.push(`Object.defineProperty(__components, ${JSON.stringify(alias.exported)}, { get: () => __components[${JSON.stringify(alias.local)}], configurable: true });`);
      output.push(`Object.defineProperty(__hydrators, ${JSON.stringify(alias.exported)}, { get: () => __hydrators[${JSON.stringify(alias.local)}], configurable: true });`);
    }
    // `export * from './x.vsk'` / `export { A } from './x.vsk'`: the target is
    // not reachable through an import statement, so compile it here.
    for (const reexportPath of reexportPaths || []) compileFile(reexportPath, null, output, imports);

    if (cache && namesBefore) {
      const st = statSync(filePath);
      cache.files.set(filePath, {
        mtimeMs: st.mtimeMs,
        size: st.size,
        compCode: compWithImports,
        hydCode: hydWithImports,
        actualName,
        runtimeNames: [...runtimeImportNames].filter((n) => !namesBefore.has(n)),
        imports: importedPaths,
        compBody: compCode,
        hydBody: hydCode,
        scoped: scopedContribution,
        importSpecs: [...compSpecs, ...hydSpecs],
      });
    }
  }

  const codeSplit = !!(options?.codeSplit);
  const transformPlugins = options?.plugins || [];

  // Every `.vsk` component in the bundle shares ONE registry keyed by declared
  // name, so two files declaring `component X` silently resolve to whichever
  // compiled last. Warn once per build — see vsk-collision.ts for why this is
  // a warning and not an error.
  const componentOwners = new VskComponentOwners();

  /** Run every active plugin's `onTransformJS` over an emitted bundle/chunk source. */
  async function applyTransformPlugins(code: string, filePath: string): Promise<string> {
    if (transformPlugins.length === 0) return code;
    let out = code;
    for (const plugin of transformPlugins) {
      if (typeof plugin.onTransformJS === 'function') {
        const result = await plugin.onTransformJS(out, filePath);
        if (typeof result === 'string') out = result;
      }
    }
    return out;
  }

  if (codeSplit) {
    type ChunkSource = { name: string; code: string; node: RouteNode; imports: boolean; importsTable: ChunkImports };
    const chunkEntries: ChunkSource[] = [];
    // Import tables of EVERY route chunk, even the ones `onlyRoutes` filters
    // out. Shared-module selection must not depend on the subset being built:
    // the entry bundle publishes `globalThis.__veskShared` once at startup,
    // and an on-demand chunk built from a single route would otherwise see each
    // module "used once" and inline a duplicate copy — the exact module-scope
    // duplication (auth/session cells) the shared pass exists to prevent.
    const allRouteImportTables: ChunkImports[] = [];

    function walkSplit(nodes: RouteNode[], _chain: RouteNode[]): void {
      for (const node of nodes) {
        // Each chunk must be self-contained: reset the compile dedupe so a
        // shared .vsk component (e.g. a site-wide Footer imported by the root
        // layout) is emitted into every chunk that references it. With a
        // single global `seen`, the first chunk to import a component owns it
        // and later chunks reference `__components["X"]` without registering
        // it — which breaks standalone layouts, whose match chain drops the
        // index chunk at runtime.
        seen = new Set<string>();
        const chunkCode: string[] = [];
        const chunkImports = new ChunkImports();
        const pagePath = resolve(appDir, node.sourceDir, 'page.vsk');
        if (node.page && existsSync(pagePath)) {
          compileFile(pagePath, node.page, chunkCode, chunkImports);
        }
        const layoutPath = resolve(appDir, node.sourceDir, 'layout.vsk');
        if (node.layout && existsSync(layoutPath)) {
          compileFile(layoutPath, node.layout, chunkCode, chunkImports);
        }
        const errorPath = resolve(appDir, node.sourceDir, 'error.vsk');
        if (node.error && existsSync(errorPath)) {
          compileFile(errorPath, node.error, chunkCode, chunkImports);
        }
        const notFoundPath = resolve(appDir, node.sourceDir, 'not-found.vsk');
        if (node.notFound && existsSync(notFoundPath)) {
          compileFile(notFoundPath, node.notFound, chunkCode, chunkImports);
        }
        const offlinePath = resolve(appDir, node.sourceDir, 'offline.vsk');
        if (node.offline && existsSync(offlinePath)) {
          compileFile(offlinePath, node.offline, chunkCode, chunkImports);
        }
        const networkPath = resolve(appDir, node.sourceDir, 'network.vsk');
        if (node.network && existsSync(networkPath)) {
          compileFile(networkPath, node.network, chunkCode, chunkImports);
        }
        const loadingPath = resolve(appDir, node.sourceDir, 'loading.vsk');
        if (node.loading && existsSync(loadingPath)) {
          compileFile(loadingPath, node.loading, chunkCode, chunkImports);
        }
        if (chunkCode.length > 0) {
          const chunkName = `page-${buildChunkName(appDir, node)}.js`;
          // Record the import table before the route-level filter below:
          // shared-module selection (line ~1130) needs the FULL app graph so
          // that an on-demand `onlyRoutes` build picks the same shared set as
          // the entry bundle built at startup.
          allRouteImportTables.push(chunkImports);
          // Route-level filter for on-demand dev builds. `only` is FILE-level:
          // it keeps a recompile cheap but still walks every route, so it
          // cannot make a COLD build lazy.
          if (!onlyRoutes || onlyRoutes.has(node.fullPath)) {
          // Prepend this chunk's deduped imports (one statement per source, no
          // duplicate bindings) so the classic script exposes the bare
          // identifiers its file bodies reference, and esbuild can parse and
          // inline them.
          if (!chunkImports.ok) console.error('[vesk] chunk import merge aborted for', chunkName + ':', chunkImports.reason);
          const head = chunkImports.render();
          const code = (head ? head + '\n\n' : '') + chunkCode.join('\n\n');
          chunkEntries.push({ name: chunkName, code, node, importsTable: chunkImports, imports: chunkHasImports(head.length, !chunkImports.ok), });
          }
        }
        walkSplit(node.children || [], [..._chain, node]);
      }
    }
    walkSplit(routeTree, []);

    const sharedCode: string[] = [];
    const sharedImports = new ChunkImports();
    const compMap = componentMap || new Map();
    seen = new Set<string>();
    for (const [compName, compPath] of compMap) {
      compileFile(compPath, compName, sharedCode, sharedImports);
    }
    if (sharedCode.length > 0) {
      if (!sharedImports.ok) console.error('[vesk] chunk import merge aborted for shared.js:', sharedImports.reason);
      const head = sharedImports.render();
      const code = (head ? head + '\n\n' : '') + sharedCode.join('\n\n');
      chunkEntries.push({ name: SHARED_CHUNK_NAME, code, node: null as unknown as RouteNode, importsTable: sharedImports, imports: chunkHasImports(head.length, !sharedImports.ok), });
    }

    const chunkIIFE = (body: string): string =>
      `(()=>{\nconst __components = globalThis.__components;\nconst __hydrators = globalThis.__hydrators;\n${body}\n})();\n`;

    /**
     * Modules imported by MORE THAN ONE chunk are bundled ONCE and shipped
     * inside the main bundle, instead of being inlined into every chunk.
     *
     * Per-chunk bundling duplicates them, and a duplicated module means a
     * duplicated module SCOPE: a module-scope `track()` cell in `auth/store.ts`
     * exists once per chunk, so signing in through the login chunk left the
     * portal chunk's copy of the session empty and the router rendered the
     * signed-out view — silently, with a green build and no thrown error.
     *
     * The one copy lives in the entry bundle (loaded by every page before any
     * route chunk exists) and publishes itself on `globalThis.__veskShared`;
     * each route chunk imports a generated shim that reads its bindings from
     * there. Keeping it in the MAIN bundle rather than a separate chunk is what
     * makes it race-free: dynamically inserted classic scripts are async by
     * default and do not execute in insertion order, so a shared chunk fetched
     * alongside route chunks can — and did — lose that race.
     *
     * Only app-local modules qualify. A node_modules package used by several
     * chunks is pure third-party code with no module state worth sharing, and
     * hoisting one (a `lucide-vesk` barrel) would pull it into the entry
     * bundle for every page.
     */
    const sharedUsage = new Map<string, number>();
    const sharedUsageTables: ChunkImports[] = [...allRouteImportTables];
    if (sharedCode.length > 0) sharedUsageTables.push(sharedImports);
    for (const table of sharedUsageTables) {
      for (const source of new Set(table.sources())) {
        sharedUsage.set(source, (sharedUsage.get(source) ?? 0) + 1);
      }
    }
    const isAppLocal = (source: string): boolean =>
      !source.includes('node_modules') && source.startsWith(resolve(appDir, '..'));
    // Resolve bare package specifiers (`vesk-paystack/client`) to their real
    // files before inspecting them. The import tables key bare specifiers as
    // written, while the shared bundle needs a path esbuild can load from the
    // temp directory (the app's node_modules is not an ancestor of it).
    const sharedFilesFor = new Map<string, string>();
    for (const [source, uses] of sharedUsage) {
      let file = source;
      if (!source.startsWith('/')) {
        try {
          file = resolveSsrModule(source, appDir) ?? source;
        } catch {
          // Unresolvable specifier — not hoistable.
        }
      }
      if (file.endsWith('.vsk') || !existsSync(file)) continue;
      // A module that imports the runtime carries reactive state: `track()`
      // cells created in one bundled copy of @vesk/runtime are invisible to
      // effects subscribed against the entry bundle's copy. Package modules
      // (`node_modules`) were excluded historically because third-party code
      // has "no module state worth sharing" — but a hook library that owns a
      // tracked cell is exactly that state. Hoist any such module into the
      // shared bundle, where its runtime imports are redirected to the single
      // entry instance, even when only one chunk uses it.
      let needsRuntime = false;
      try {
        needsRuntime = runtimeImportsOf(file).length > 0;
      } catch {
        // Unparseable/unreadable — leave it to the per-chunk bundler.
      }
      if (needsRuntime || (uses > 1 && isAppLocal(source))) {
        sharedFilesFor.set(source, file);
      }
    }
    const sharedSources = [...new Set(sharedFilesFor.values())];
    if (process.env.VESK_DEBUG_SHARED) {
      console.error('[shared] candidates:', [...sharedUsage.entries()].map(([s, n]) => `${n}x ${s}`).join('\n'));
      console.error('[shared] selected:', [...sharedFilesFor.entries()].map(([s, f]) => `${s} -> ${f}`).join('\n'));
    }

    const chunkAlias: Record<string, string> = {};
    let sharedBundleCode = '';
    // Runtime bindings the shared modules need. The entry bundle publishes each
    // of these on `globalThis`, and the shared bundle reads them back, so the
    // app and its stores share ONE runtime instance.
    const sharedRuntimeNames = new Set<string>();
    if (sharedSources.length > 0) {
      const tmpBase = mkdtempSync(join(resolve(appDir, '..'), 'tmp-vesk-shared-'));
      try {
        // One entry that imports every shared module and publishes the whole
        // map on a global, so esbuild emits a single deduped body.
        const sharedEntry = join(tmpBase, 'shared-entry.js');
        const lines: string[] = [];
        const members: string[] = [];
        sharedSources.forEach((source, i) => {
          lines.push(`import * as m${i} from ${JSON.stringify(source)};`);
          members.push(`  ${JSON.stringify(source)}: m${i},`);
        });
        lines.push(`globalThis.__veskShared = { ${members.join('\n')} };`);
        writeFileSync(sharedEntry, lines.join('\n'));
        const appTsconfig = findTsconfigPath(appDir);
        // Which runtime bindings do the shared modules need? The entry bundle
        // publishes exactly these on `globalThis`; the shim reads them back.
        const runtimeShim = join(tmpBase, 'runtime-shim.js');
        const runtimeLines = [
          '// ONE runtime instance: the entry bundle publishes these on globalThis,',
          '// and route chunks import the same functions. A second bundled copy',
          '// would mean a second Cell class and a second currentEffect.',
          'const __r = (n) => (...args) => globalThis[n](...args);',
        ];
        for (const source of sharedSources) {
          for (const name of runtimeImportsOf(source)) sharedRuntimeNames.add(name);
        }
        for (const name of [...sharedRuntimeNames].sort()) {
          runtimeLines.push(`export const ${name} = __r(${JSON.stringify(name)});`);
        }
        writeFileSync(runtimeShim, runtimeLines.join('\n') + '\n');
        const result = await build({
          entryPoints: [sharedEntry],
          bundle: true,
          format: 'iife',
          platform: 'browser',
          write: false,
          logLevel: 'silent',
          loader: { '.js': 'tsx' },
          legalComments: 'none',
          ...safeMinify,
          // `@vesk/runtime` MUST stay the entry bundle's instance. Bundling a
          // second copy in here gives the app a second `Cell` class and a
          // second `currentEffect` variable: a store cell written from a click
          // notifies subscribers registered against the OTHER copy, so nothing
          // the store drives ever updates — writes land, no error, no repaint.
          plugins: [sharedRuntimeResolver(runtimeShim)],
          ...(appTsconfig ? { tsconfig: appTsconfig } : {}),
        });
        sharedBundleCode = stabilizeScratchPaths(result.outputFiles[0].text);
        // Per-chunk shims: `export const login = __veskShared['…'].login`.
        // esbuild inlines these tiny stubs instead of the real module. A
        // package can be imported by its bare specifier in one chunk and by
        // its absolute path in another; both aliases read the same file entry.
        [...sharedFilesFor.entries()].forEach(([source, file], i) => {
          const named = new Set<string>();
          let hasDefault = false;
          for (const entry of chunkEntries) {
            const bindings = entry.importsTable.bindingsFor(source);
            bindings.named.forEach((n) => named.add(n));
            hasDefault = hasDefault || bindings.hasDefault;
          }
          const shim = join(tmpBase, `shim-${i}.js`);
          const shimLines = [`const m = globalThis.__veskShared[${JSON.stringify(file)}];`];
          if (hasDefault) shimLines.push(`export default m["default"];`);
          for (const name of [...named].sort()) {
            shimLines.push(`export const ${name} = m[${JSON.stringify(name)}];`);
          }
          writeFileSync(shim, shimLines.join('\n') + '\n');
          chunkAlias[source] = shim;
        });
      } catch (e) {
        // A failed shared pass must never ship a half-shared graph: fall back
        // to per-chunk inlining (the historical behaviour, duplicated modules
        // and all) rather than to dangling bindings.
        console.error('[vesk] shared-module pass failed; falling back to per-chunk inlining:', (e as Error).message);
        sharedBundleCode = '';
        for (const key of Object.keys(chunkAlias)) delete chunkAlias[key];
      }
    }

    const sharedRedirectPlugin =
      Object.keys(chunkAlias).length > 0
        ? {
            name: 'vesk-shared-modules',
            setup(build: { onResolve: (filter: unknown, cb: (args: { path: string }) => { path: string } | null) => void }) {
              build.onResolve({ filter: /.*/ }, (args: { path: string }) => {
                const mapped = chunkAlias[args.path];
                return mapped ? { path: mapped } : null;
              });
            },
          }
        : null;

    // Each chunk is bundled through its own esbuild pass. Those passes are
    // independent, so they run CONCURRENTLY: one esbuild round-trip per chunk
    // was the single largest slice of `vesk dev` startup (37 chunks on a
    // 37-route app, strictly serial, with every core but one idle). Results are
    // written back in the original order so chunk load order — which the
    // preload/annotation passes below depend on — is unchanged.
    const buildChunkEntry = async (entry: ChunkSource): Promise<ChunkEntry | null> => {
      if (!entry.code.trim()) return null;
      let finalCode: string;
      if (entry.imports) {
        // Bundle the chunk through esbuild so every remaining import (npm
        // packages like lucide-vesk and rewritten relative `.ts` value
        // modules) is inlined into the IIFE — a classic script cannot carry
        // a live `import`, and a stripped binding referenced by a component
        // would otherwise throw `X is not defined` at hydration. Imports were
        // already deduped per file by `ChunkImports`, so esbuild can parse the
        // bundle entry.
        const tmpBase = mkdtempSync(join(resolve(appDir, '..'), 'tmp-vesk-chunk-'));
        const tmpFile = join(tmpBase, 'entry.js');
        const toBundle = `const __components = globalThis.__components;\nconst __hydrators = globalThis.__hydrators;\n${entry.code}\n`;
        writeFileSync(tmpFile, toBundle);
        // Keeps a database driver out of a browser bundle. The interception has
        // to be here, inside the bundler, because that is the only place the
        // transitive import `db.ts → slintorm → pg` is ever visible: by now the
        // chunk's own import list is merged, and the offender is almost never
        // in it.
        const serverOnlyHits: Array<{ specifier: string; binding: string; importer: string }> = [];
        const driverHits: Array<{ specifier: string; importer: string }> = [];
        const eagerHits: Array<{ specifier: string; bindings: string[]; importer: string }> = [];
        const serverOnlyGuard = serverOnlyPlugin({
          onStub: hit => serverOnlyHits.push(hit),
          onDriver: hit => driverHits.push(hit),
          onEager: hit => eagerHits.push(hit),
        });
        try {
          // Pass the app tsconfig so esbuild resolves tsconfig `paths` aliases
          // (`@/x`, `@app/x`) inside transitively bundled modules too.
          const appTsconfig = findTsconfigPath(appDir);
          // Build an alias map so esbuild can resolve bare specifiers
          // (e.g. "vesk-qr") from the app's node_modules. The entry code lives
          // in a temp directory, so esbuild's default resolver (walking up from
          // the entry file) can't find app-level node_modules. resolveDir
          // doesn't exist in this esbuild version, so we alias each bare
          // specifier to its resolved absolute path.
          const alias: Record<string, string> = {};
          for (const source of entry.importsTable.sources()) {
            if (isLocalOrAbsoluteImport(source)) continue;
            let resolved = resolveSsrModule(source, appDir);
            if (!resolved) resolved = resolveImportPath(source, appDir);
            if (resolved && !resolved.startsWith('\0builtin:')) {
              alias[source] = resolved;
            }
          }
          const result = await Promise.race([
            build({
              entryPoints: [tmpFile],
              // The temp dir name is random per build, and esbuild bakes the
              // entry path into the output as a `// <path>` banner. Left as
              // cwd-relative, that random string lands in the chunk bytes, so
              // the content hash changes on every build even when the source is
              // identical — every rebuild then emits a fresh `page-X.<hash>.js`
              // and never overwrites the old one. Anchoring the working dir to
              // the temp dir makes the banner the stable `// entry.js`.
              absWorkingDir: tmpBase,
              bundle: true,
              format: 'iife',
              platform: 'browser',
              write: false,
              logLevel: 'silent',
              loader: { '.js': 'tsx' },
              ...safeMinify,
              // Bundled dependencies (lucide-vesk above all) carry a license
              // banner per module, and a barrel import pulls in hundreds of
              // them. Those banners were ~339 KB of a 350 KB chunk, which is
              // what kept a barrel import from being usable at all. Attribution
              // for a dependency stays in its own package; shipping every
              // module's header inside our own chunk adds nothing.
              legalComments: 'none',
              // Shared app modules are NOT inlined here: the resolver below
              // redirects them to a generated shim reading
              // `globalThis.__veskShared`, so the single copy in
              // shared-modules.js serves every route chunk. (esbuild's `alias`
              // option only accepts bare package names, so this is a resolver
              // rather than a map.)
              ...(sharedRedirectPlugin ? { plugins: [sharedRedirectPlugin, serverOnlyGuard] } : { plugins: [serverOnlyGuard] }),
              ...(appTsconfig ? { tsconfig: appTsconfig } : {}),
              // Alias bare specifiers to their resolved absolute paths so
              // esbuild can find them from the temp chunk dir.
              ...(Object.keys(alias).length ? { alias } : {}),
            }),
            new Promise((_, reject) => setTimeout(() => reject(new Error('chunk esbuild timeout')), 60000)),
          ]);
          finalCode = stabilizeScratchPaths(result.outputFiles[0].text);
        } catch (e) {
          const err = e as { errors?: Array<{ text: string; location?: { file?: string; line?: number; column?: number } }>; message?: string };
          const detail = err?.errors?.map((x) => {
            const at = x.location?.file ? ` (${x.location.file}${x.location.line ? `:${x.location.line}` : ''})` : '';
            return x.text + at;
          }).join(' | ') || err?.message || String(e);
          console.error('[vesk] chunk bundle failed', entry.name, detail);
          // A module-scope server-only use is diagnosed here rather than after
          // the try: the bundler itself throws when the transitive TCP driver
          // (pg → node:net) can't be browser-bundled, which would otherwise
          // shadow the real, actionable problem.
          if (eagerHits.length > 0) {
            const eagerDetail = eagerHits
              .map(h => `${h.importer} uses ${h.bindings.map(b => `"${b}"`).join(', ')} from "${h.specifier}" at module scope`)
              .join('; ');
            console.error('[vesk] server-only package used at module scope in client code', entry.name + ':', eagerDetail);
            throw new Error(
              `[vesk] ${entry.name}: ${eagerDetail}.\n` +
              'A module-scope statement runs the moment the browser evaluates the chunk, so a ' +
              'server-only package cannot be substituted there. Move that work into an API route ' +
              '(app/api/**/route.ts) or a server action — if the binding is only used from inside ' +
              'a function, this build already handles it.',
            );
          }
          // Under --strict this must fail the build. The fallback below is a
          // DEVELOPMENT convenience only: it strips the unresolvable import
          // and leaves every name it bound dangling, so the chunk parses, the
          // build exits 0, and the page dies at hydration with `X is not
          // defined` — far from the import that caused it. A wrong-case deep
          // import (`lucide-vesk/icons/terminal`) hit exactly this.
          if (options?.strict) {
            throw new Error(`[vesk] chunk bundle failed: ${entry.name} — ${detail}`);
          }
          // Fall back to the historical behavior: strip every import so the
          // classic script at least parses. Bindings imported from native-only
          // `@vesk/*` libraries get throwing stubs (a readable degradation
          // instead of a baffling `X is not defined`); every other stripped
          // name stays dangling, which is the pre-existing failure mode.
          const stripped = demoteExports(removeCompiledNodes(entry.code, isAnyImport));
          finalCode = chunkIIFE(nativeLibraryImportStubs(entry.code) + stripped);
        } finally {
          try { rmSync(tmpBase, { recursive: true, force: true }); } catch {}
        }
        if (driverHits.length > 0) {
          const detail = [...new Set(driverHits.map(h => `${h.specifier} (from ${h.importer})`))].join(', ');
          console.error('[vesk] chunk bundle contains a TCP-only driver', entry.name + ':', detail);
          throw new Error(
            `[vesk] ${entry.name} pulls a TCP-only driver into the browser bundle: ${detail}. ` +
            "A browser cannot open a socket. Import the package's edge/browser-safe entry if it " +
            'ships one, or keep database access in an API route (app/api/**/route.ts) or a server action.',
          );
        }
        if (serverOnlyHits.length > 0) {
          reportServerOnlyImports(entry.name, serverOnlyHits, options?.strict);
        }
      } else {
        // No-import chunk: wrap the compiled source in the registry IIFE. The
        // compiler still emits module-level `export const pageProps` / re-export
        // lists, and a classic script cannot carry an `export` — demote value
        // exports to bindings and drop bare re-export lists (components resolve
        // via the __components / __hydrators registries, matching the mono path).
        finalCode = chunkIIFE(demoteExports(entry.code));
      }
      return { name: entry.name, code: finalCode };
    };

    // Dev may defer route chunk BODIES (see ClientBundleOptions.skipRouteChunks).
    // The shared chunk is still built — route chunks import from it — and
    // `main` is assembled separately below, so the entry bundle is unaffected.
    // Chunk URLs are published for every route regardless; see annotate().
    const effectiveChunkEntries = options?.skipRouteChunks
      ? chunkEntries.filter((e) => e.name === SHARED_CHUNK_NAME)
      : chunkEntries;

    // Concurrency is capped below the core count: esbuild's own service is
    // already multi-process, so oversubscribing every chunk at once trades
    // throughput for memory on the constrained machines this runs on.
    const envConcurrency = process.env.VESK_CHUNK_CONCURRENCY ? Number(process.env.VESK_CHUNK_CONCURRENCY) : NaN;
    const CHUNK_CONCURRENCY = Number.isFinite(envConcurrency) && envConcurrency >= 1
      ? Math.floor(envConcurrency)
      : Math.max(1, Math.min(6, (availableParallelism?.() ?? 4) - 1));
    const built = await mapWithConcurrency(effectiveChunkEntries, CHUNK_CONCURRENCY, buildChunkEntry);
    for (const c of built) {
      if (c !== null) chunks.push(c);
    }

    function annotate(nodes: RouteNode[]): void {
      for (const node of nodes) {
        const chunkName = `page-${buildChunkName(appDir, node)}.js`;
        // Production chunk names are content-hashed, and the ROUTER asks for
        // chunks by the URL baked here — so the hash has to be applied to this
        // reference, not just to the file on disk. Getting it wrong is silent
        // and total: every chunk 404s, the server answers those requests with
        // the SPA fallback (text/html), the browser refuses the script, and the
        // page never hydrates at all.
        const emitted = chunks.find((c) => c.name === chunkName && c.code.trim());
        if (emitted) {
          const fileName = options?.hmr ? chunkName : hashedName(chunkName, emitted.code);
          node.chunk = `/_vesk/static/${fileName}`;
        } else if (options?.skipRouteChunks && (node.page || node.layout)) {
          // The body is deferred, but the URL must still be published now.
          // The route tree — chunk URLs included — is baked into the ENTRY
          // bundle and the client router fetches `node.chunk` with no server
          // round-trip in between, so leaving it undefined means the chunk is
          // never requested and the page hydrates with nothing registered.
          // Dev chunk URLs are unhashed, so they depend only on the route and
          // are identical whether or not the body has been built — which also
          // keeps the entry bundle's cache key stable across lazy builds.
          //
          // Layout-only container nodes (e.g. `app/public` with `layout.vsk`
          // but no `page.vsk`) DO own a chunk: hydration calls the layout
          // hydrator for every chain node, and without this URL the layout
          // chunk is never loaded -> `hydLayout is not a function` -> the
          // default 500 page replaces the SSR output.
          //
          // Page-less and layout-less container nodes (a directory with only
          // a dynamic child, e.g. `app/portal/assessments/[assessmentId]`) get
          // no chunk, exactly as in a production build. Publishing one here
          // makes the router eagerly preload a URL that is never built: the
          // 404 surfaces as a dev overlay ("Failed to load chunk") on
          // unrelated pages.
          node.chunk = `/_vesk/static/${chunkName}`;
        }
        annotate(node.children || []);
      }
    }
    annotate(routeTree);
    // Publish shared modules from the ENTRY bundle so they exist before any
    // route chunk is even requested (see the shared-module pass above).
    sharedModuleBundle = sharedBundleCode;
    // The shared modules read these runtime bindings back off `globalThis`, so
    // the entry bundle must publish them even when no `.vsk` file imports them
    // (a store-only app would otherwise get `undefined` for `track`).
    for (const name of sharedRuntimeNames) runtimeImportNames.add(name);

    const mainKey = JSON.stringify(routeTree) + '|' + [...runtimeImportNames].sort().join(',') + `|${!!options?.hmr}|${!!options?.importRuntime}|${options?.routeDataCache ?? ''}|${sharedModuleBundle.length}`;
    let main: string;
    if (cache?.mainBundle && cache.mainBundle.key === mainKey) {
      mainFromCache = true;
      main = cache.mainBundle.code;
    } else {
      main = await buildMainBundle(routeTree, runtimeDir, true, {}, !!options?.hmr, !!options?.importRuntime, runtimeImportNames, options?.routeDataCache, sharedModuleBundle);
      if (cache) cache.mainBundle = { key: mainKey, code: main };
    }
    const transformedChunks: ChunkEntry[] = [];
    for (const chunk of chunks) {
      transformedChunks.push({ ...chunk, code: await applyTransformPlugins(chunk.code, chunk.name) });
    }
    componentOwners.report('client bundle');
    if (process.env.VESK_BUILD_PROFILE) console.error(`  [client] chunks=${chunks.length} compiled=${__stats.compiled} distinct=${__stats.distinct.size} parseMs=${__stats.parseMs.toFixed(0)}`);
    const finalMain = await applyTransformPlugins(stabilizeScratchPaths(main), 'client.js');
    return { main: await maybeMinifyMain(finalMain), chunks: transformedChunks, cachedFileHits, compiledFiles, mainFromCache, editedSources, editedNames };
  } else {
    let componentLines: string[] = [];
    let hydratorLines: string[] = [];
    let aliasLines: string[] = [];
    let hydratorAliasLines: string[] = [];

    // Mono builds bundle every file into one module scope. External-package
    // imports (e.g. vesk-qr) are not stripped by stripVskImports/stripRuntimeImport,
    // so multiple files importing the same package would emit duplicate
    // `import { X } from "pkg"` declarations — a SyntaxError. Fold them into
    // one deduped import block instead (mirrors what ChunkImports does for
    // code-split chunks).
    const monoImports = new ChunkImports();

    function compileFileMono(filePath: string, resolvedName: string): void {
      if (seen.has(filePath)) return;
      seen.add(filePath);
      const src = readFileSync(filePath, 'utf-8');

      resolveVskImports(filePath, (p, n) => compileFileMono(p, n || ''));

      for (const cn of vskComponentNames(src, filePath)) componentOwners.claim(cn, filePath);

      // Share one name allocator so the comp and hyd contributions (which are
      // joined into a single scoped block below) never reuse `$n` names.
      const monoAlloc = nameAllocFor(filePath);
      const compCode = compileClient(src, null, { forceClient: true, sourcePath: filePath, nameAllocator: monoAlloc });
      const hydCode = compileClient(src, null, { hydrate: true, forceClient: true, includeTopLevel: false, sourcePath: filePath, nameAllocator: monoAlloc });
      if (compCode) collectRuntimeImports(compCode);
      if (hydCode) collectRuntimeImports(hydCode);
      // Comp and hyd share the file's top-level bindings — scope together.
      let strippedComp = compCode ? trimNewlines(stripExports(stripVskImports(stripRuntimeImport(compCode)))) : '';
      let strippedHyd = hydCode ? trimNewlines(stripExports(stripVskImports(stripRuntimeImport(hydCode)))) : '';
      // Fold remaining external-package imports into the shared dedup set and
      // strip them from each file's contribution, so the same package imported
      // by multiple files only emits one `import` statement.
      if (monoImports.ok) {
        strippedComp = strippedComp ? trimNewlines(monoImports.add(strippedComp, filePath)) : '';
        strippedHyd = strippedHyd ? trimNewlines(monoImports.add(strippedHyd, filePath)) : '';
      }
      const fileCode = [strippedComp, strippedHyd].filter(Boolean).join('\n');
      if (fileCode.trim()) componentLines.push(scopeFileContribution(fileCode));

      const actualName = resolveComponentName(src);
      if (actualName && actualName !== resolvedName) {
        aliasLines.push(`Object.defineProperty(__components, ${JSON.stringify(resolvedName)}, { get: () => __components[${JSON.stringify(actualName)}], configurable: true });`);
        hydratorAliasLines.push(`Object.defineProperty(__hydrators, ${JSON.stringify(resolvedName)}, { get: () => __hydrators[${JSON.stringify(actualName)}], configurable: true });`);
      }
    }

    function walkMono(nodes: RouteNode[]): void {
      for (const node of nodes) {
        const pagePath = resolve(appDir, node.sourceDir, 'page.vsk');
        if (node.page && existsSync(pagePath)) compileFileMono(pagePath, node.page);
        const layoutPath = resolve(appDir, node.sourceDir, 'layout.vsk');
        if (node.layout && existsSync(layoutPath)) compileFileMono(layoutPath, node.layout);
        const errorPath = resolve(appDir, node.sourceDir, 'error.vsk');
        if (node.error && existsSync(errorPath)) compileFileMono(errorPath, node.error);
        const notFoundPath = resolve(appDir, node.sourceDir, 'not-found.vsk');
        if (node.notFound && existsSync(notFoundPath)) compileFileMono(notFoundPath, node.notFound);
        const offlinePath = resolve(appDir, node.sourceDir, 'offline.vsk');
        if (node.offline && existsSync(offlinePath)) compileFileMono(offlinePath, node.offline);
        const networkPath = resolve(appDir, node.sourceDir, 'network.vsk');
        if (node.network && existsSync(networkPath)) compileFileMono(networkPath, node.network);
        const loadingPath = resolve(appDir, node.sourceDir, 'loading.vsk');
        if (node.loading && existsSync(loadingPath)) compileFileMono(loadingPath, node.loading);
        walkMono(node.children || []);
      }
    }
    walkMono(routeTree);

    const compMap = componentMap || new Map();
    for (const [compName, compPath] of compMap) {
      compileFileMono(compPath, compName);
    }

    // Emit the deduplicated external-package import block at the top of the
    // bundle so every file can reference those bindings without duplicate
    // declarations. If the import merge aborted (conflicting bindings), log a
    // warning and leave imports in place (best-effort, matches historical behaviour).
    if (monoImports.ok) {
      const head = monoImports.render();
      if (head) componentLines.unshift(head);
    } else {
      console.error('[vesk] mono import merge aborted:', monoImports.reason);
    }

    let main = await buildMainBundle(routeTree, runtimeDir, false, {
      componentLines, hydratorLines, aliasLines, hydratorAliasLines,
    }, !!options?.hmr, !!options?.importRuntime, runtimeImportNames, options?.routeDataCache);
    // Bundle the monolithic output through esbuild so bare external-package
    // imports (e.g. vesk-qr) are inlined instead of shipped as filesystem
    // paths the browser cannot load. Without this, client.js contains
    // `import ... from "/absolute/path/to/node_modules/…"` — the dev server
    // answers that with its SPA fallback (text/html), the module script dies,
    // the router never starts and hydration never completes.
    const appTsconfig = findTsconfigPath(appDir);
    const tmpBase = mkdtempSync(join(resolve(appDir, '..'), 'tmp-vesk-mono-'));
    try {
      const tmpFile = join(tmpBase, 'entry.js');
      writeFileSync(tmpFile, main, 'utf-8');
      const result = await build({
        entryPoints: [tmpFile],
        bundle: true,
        format: 'iife',
        platform: 'browser',
        write: false,
        logLevel: 'silent',
        loader: { '.js': 'tsx' },
        legalComments: 'none',
        ...safeMinify,
        ...(appTsconfig ? { tsconfig: appTsconfig } : {}),
        // Stub only the OPTIONAL CJS deps (canvas for raster export, @zxing/*
        // for scan validation). They degrade gracefully and their absence must
        // not break the bundle.
        //
        // `qrcode-generator` must NOT be stubbed: it is the pure-JS encoder
        // every client-side QR (vesk-qr's dynamic `import("qrcode-generator")`)
        // runs on. Stubbing it to `export {}` makes `getQrcode()` resolve to an
        // empty object, so `CofoundrMatrix.generate()` throws
        // "QREncodingError: generator is not a function" during hydration and
        // the page falls back to the client error boundary. esbuild bundles it
        // as CJS fine; only genuinely Node-only/optional deps belong here.
        plugins: [
          {
            name: 'stub-browser-packages',
            setup(b: any) {
              b.onResolve(
                { filter: /^(canvas|@zxing\/(browser|node))(\/|$)/ },
                (args: any) => ({ path: args.path, namespace: 'browser-stub' }),
              );
              b.onLoad({ filter: /.*/, namespace: 'browser-stub' }, () => ({
                contents: 'export {}\n',
                loader: 'js',
              }));
            },
          },
        ],
      });
      main = stabilizeScratchPaths(result.outputFiles[0].text);
    } catch (e) {
      const detail = (e as { errors?: Array<{ text: string }> })?.errors?.map((x) => x.text).join(' | ') || (e as Error).message || String(e);
      console.error('[vesk] client bundle failed', detail);
      throw new Error(`[vesk] client bundle failed — ${detail}`);
    } finally {
      try { rmSync(tmpBase, { recursive: true, force: true }); } catch {}
    }
    // Mono (non-codeSplit) builds are the production path — no incremental cache.
    componentOwners.report('client bundle');
    const finalMain = await applyTransformPlugins(stabilizeScratchPaths(main), 'client.js');
    return { main: await maybeMinifyMain(finalMain), chunks: [] };
  }

  /**
   * Whitespace/syntax minification only. Identifier renaming is not used here:
   * the runtime IIFE has historical esbuild renaming bugs (see
   * `bundleRuntimeNames`) and route code relies on stable global names like
   * `__components`, so stripping bytes without touching names is the safe win.
   */
  async function maybeMinifyMain(code: string): Promise<string> {
    if (!minify) return code;
    try {
      const result = await transform(code, {
        loader: 'js',
        target: 'es2022',
        legalComments: 'none',
        minifyWhitespace: true,
        minifySyntax: true,
      });
      return result.code;
    } catch (e) {
      console.error('[vesk] client minify failed; shipping unminified bundle:', (e as Error).message);
      return code;
    }
  }
}

function stripTypes(code: string): string {
  return stripCodeTypes(code);
}

function runtimeStatementCut(code: string, end: number): number {
  let cut = end;
  if (code[cut] === ';') cut++;
  if (code.startsWith('\r\n', cut)) cut += 2;
  else if (code[cut] === '\n' || code[cut] === '\r') cut++;
  return cut;
}

function runtimeScriptSource(code: string): string {
  const ast = parseForStrip(code);
  if (!ast) return code;
  type Edit = { start: number; end: number; text?: string };
  const edits: Edit[] = [];
  for (const raw of ast.body ?? []) {
    const node = raw as CompiledNode & { declaration?: CompiledNode };
    if (typeof node.start !== 'number' || typeof node.end !== 'number') continue;
    if (node.type === 'ImportDeclaration' || node.type === 'ExportAllDeclaration'
      || node.type === 'ExportDefaultDeclaration') {
      edits.push({ start: node.start, end: runtimeStatementCut(code, node.end) });
    } else if (node.type === 'ExportNamedDeclaration') {
      if (node.declaration && typeof node.declaration.start === 'number' && typeof node.declaration.end === 'number') {
        edits.push({ start: node.start, end: node.declaration.start });
      } else {
        edits.push({ start: node.start, end: runtimeStatementCut(code, node.end) });
      }
    }
  }
  if (edits.length === 0) return code;
  edits.sort((a, b) => b.start - a.start);
  for (const e of edits) code = code.slice(0, e.start) + (e.text ?? '') + code.slice(e.end);
  return code;
}

export function buildRuntimeCode(runtimeDir: string): string {
  const runtimeFiles = [
    'ripple-constants.js', 'ripple-utils.js', 'ripple-runtime.js', 'ripple-blocks.js',
    'context.js', 'hydrate.js', 'resource.js',
    'reconcile.js', 'bindings.js', 'router-match.js', 'router-components.js', 'router.js',
    'portal.js',
    'seo.js', 'image.js', 'experiment.js', 'form.js', 'action.js',
  ];
  let code = '';
  for (const f of runtimeFiles) {
    const p = join(runtimeDir, f);
    if (existsSync(p)) {
      const src = runtimeScriptSource(stripTypes(readFileSync(p, 'utf-8')));
      code += `// --- ${f} ---\n${src}\n`;
    }
  }
  let exportNames: string[] = [];
  try {
    exportNames = [...runtimeExportNames(runtimeDir)];
  } catch {
    exportNames = [];
  }

  code += '// --- exports ---\n';
  for (const name of exportNames) {
    if (name) code += `export { ${name} };\n`;
  }
  return code;
}

/**
 * Names the client runtime actually exports, so the tree-shaken bundle only
 * emits the modules reachable from the used set.
 *
 * Parses index-client.js with the AST parser instead of regex so that direct
 * declarations (export function locals() {}, export const x = 1, export class
 * Foo {}) are captured alongside re-exports (export { X } from '...').
 */
export function runtimeExportNames(runtimeDir: string): Set<string> {
  const indexSrc = readFileSync(join(runtimeDir, 'index-client.js'), 'utf-8');
  const names = new Set<string>();
  const ast = parse(indexSrc, { filename: join(runtimeDir, 'index-client.js') });
  for (const node of ast.body) {
    const n = node as unknown as Record<string, unknown>;
    if (n.type === 'ExportNamedDeclaration') {
      if (n.declaration) {
        // Direct declaration: export function foo() {}, export const x = 1,
        // export class Bar {}
        const decl = n.declaration as unknown as Record<string, unknown>;
        if (decl.type === 'FunctionDeclaration' && decl.id) {
          names.add(String((decl.id as unknown as Record<string, unknown>).name));
        } else if (decl.type === 'ClassDeclaration' && decl.id) {
          names.add(String((decl.id as unknown as Record<string, unknown>).name));
        } else if (decl.type === 'VariableDeclaration') {
          for (const d of (decl.declarations as unknown as Record<string, unknown>[])) {
            if ((d.id as unknown as Record<string, unknown>).type === 'Identifier') {
              names.add(String((d.id as unknown as Record<string, unknown>).name));
            }
          }
        }
      } else if (n.source) {
        // Re-export: export { X } from '...' or export { X as Y } from '...'
        for (const spec of (n.specifiers as unknown as Record<string, unknown>[])) {
          if (spec.type === 'ExportSpecifier') {
            const exported = (spec.exported as unknown as Record<string, unknown>).name;
            if (exported) names.add(String(exported));
          }
        }
      }
    }
  }
  return names;
}

let runtimeEntryId = 0;

/**
 * Fixed entry filename for the runtime tree-shake. A stable entry path keeps
 * esbuild's banner comment constant, so the output is deterministic across
 * builds (a per-call unique filename would embed a new path into the bundle
 * every time).
 */
const RUNTIME_ENTRY = '.runtime-tree-entry.mjs';

/**
 * esbuild resolves entry points and absolute import specifiers with forward
 * slashes; a native Windows path (`C:\...`) is not resolvable.
 */
function esbuildPath(p: string): string {
  return sep === '/' ? p : p.split(sep).join('/');
}

/**
 * The tree-shake entry is written outside the project tree on purpose. It used
 * to be written into `node_modules/@vesk/runtime/dist`, which (a) tripped the
 * dev watcher on every build — an endless rebuild loop on Windows, where
 * `fs.watch` reports backslash paths that slipped past the `node_modules/`
 * skip check — and (b) raced concurrent builds, so one build could delete the
 * entry while another was still resolving it (`Could not resolve …`). The
 * entry now lives in a temp dir and imports the runtime by absolute path.
 */
function runtimeTreeShakeEntry(): string {
  return join(tmpdir(), 'vesk-runtime-tree-shake', RUNTIME_ENTRY);
}

/** Serializes tree-shake builds so concurrent callers never share the entry file. */
let treeShakeQueue: Promise<unknown> = Promise.resolve();

/**
 * Builds a single self-contained runtime module for the given used names.
 *
 * The runtime's real module graph is bundled by esbuild into one IIFE whose
 * scope is fully closed, so its internal identifiers can never collide with
 * page code. Only the exact names the app uses are re-exported as module-scope
 * const bindings. This replaces the old regex-based file concatenation, which
 * leaked runtime module-scope names into the page scope.
 */
export function buildTreeShakenRuntime(runtimeDir: string, usedNames: string[]): Promise<string> {
  const run = treeShakeQueue.then(() => buildTreeShakenRuntimeNow(runtimeDir, usedNames));
  treeShakeQueue = run.catch(() => undefined);
  return run;
}

async function buildTreeShakenRuntimeNow(runtimeDir: string, usedNames: string[]): Promise<string> {
  const unique = [...new Set(usedNames)];
  const available = runtimeExportNames(runtimeDir);
  const missing = unique.filter((n) => !available.has(n));
  if (missing.length > 0) {
    console.error(`vesk: runtime names not exported — ${missing.join(', ')}; falling back to full runtime`);
    // Fall back to a FULL esbuild bundle of every name that DOES exist, not
    // to the legacy concatenation. The concat strips `export ` from whole
    // runtime files and drops them into ONE module scope, where
    // hydrate.js and router.js both declare a top-level `hydrateInitial`
    // (`Identifier 'hydrateInitial' has already been declared`) — a
    // page-wide SyntaxError. So the "safety net" guaranteed total failure
    // for every page, which is the opposite of its job. The bundle keeps
    // the runtime in a closed IIFE, so the unknown names are simply absent
    // (a clear ReferenceError at the one call site) instead of every page
    // dying at evaluation.
    const full = await bundleRuntimeNames(runtimeDir, [...available]);
    if (full) return full;
    // esbuild itself failed — last resort is the old concat.
    return buildRuntimeCode(runtimeDir);
  }
  return (await bundleRuntimeNames(runtimeDir, unique, true)) ?? buildRuntimeCode(runtimeDir);
}

/**
 * Bundles the named runtime exports into one closed IIFE plus an explicit
 * re-export tail. Returns null when esbuild fails, so callers can fall back.
 */
async function bundleRuntimeNames(
  runtimeDir: string,
  names: string[],
  strict = false,
): Promise<string | null> {
  if (names.length === 0) return null;
  const entry = runtimeTreeShakeEntry();
  const indexClient = esbuildPath(join(runtimeDir, 'index-client.js'));
  const unique = [...new Set(names)];
  try {
    try { mkdirSync(dirname(entry), { recursive: true }); } catch { /* exists */ }
    try { rmSync(entry); } catch { /* not present yet */ }
    writeFileSync(entry, `export { ${unique.join(', ')} } from ${JSON.stringify(indexClient)};\n`);
    const result = await Promise.race([
      build({
        entryPoints: [esbuildPath(entry)],
        bundle: true,
        format: 'iife',
        globalName: '__veskRuntime',
        platform: 'browser',
        target: ['es2022'],
        treeShaking: true,
        // Do not let esbuild rename identifiers here. This bundle is one large
        // IIFE built from many runtime modules, and the renaming pass of some
        // esbuild versions (observed on 0.25.12) emits a free reference to an
        // undefined minified name (ReferenceError: m is not defined) that kills
        // client hydration for the whole app. Whitespace-only output keeps the
        // runtime deterministic at a modest size cost; tree-shaking still prunes
        // unreachable modules, so names coming out of the IIFE are untouched.
        minify: false,
        write: false,
        logLevel: 'silent',
      }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('runtime esbuild timeout')), 60000)),
    ]);
    const bundle = result.outputFiles[0].text;
    return `${bundle}\nconst { ${unique.join(', ')} } = __veskRuntime;\nexport { ${unique.join(', ')} };\n`;
  } catch (e) {
    if (strict) console.error('vesk: runtime tree-shake failed, falling back to full runtime:', (e as Error).message);
    return null;
  } finally {
    try { unlinkSync(entry); } catch { /* ignore */ }
  }
}

/**
 * Appends the HMR eval hook to the dev client bundle.
 *
 * The gadget is gated by a per-server-session nonce: the dev server generates
 * `globalThis.__vesk_hmr_nonce` at boot and broadcasts it inside every
 * `update` message. The browser evaluates component sources only when the
 * message nonce matches, so a cross-site WebSocket (or any other injection
 * vector) cannot drive arbitrary eval without also reading the nonce from a
 * same-origin page — which the WS origin check already blocks.
 */
function appendHmrGlobals(code: string): string {
  return code +
    "globalThis.__vesk_hmr_eval = (code, n) => {\n" +
    "  if (!n || n !== globalThis.__vesk_hmr_nonce) throw new Error('vesk hmr: invalid nonce');\n" +
    "  return eval(code);\n" +
    "};\n";
}

async function buildMainBundle(
  routeTree: RouteNode[],
  runtimeDir: string,
  codeSplit: boolean,
  mono?: Partial<MonolithicBundleParts>,
  hmr?: boolean,
  importRuntime?: boolean,
  runtimeImportNames?: Set<string>,
  routeDataCache?: number,
  sharedModuleBundle = '',
): Promise<string> {
  const baseRuntimeImports = ['createFileRouter', 'get', 'set', 'effect', 'track', 'destroy_block', 'getActiveComponent', 'setActiveComponent', 'NavLink', 'Link', 'reactiveProps', '__vesk_component', '__vesk_ensure_delegate', 'matchRoute', 'ensureChunk', 'toDomNode', 'rerenderNode'];
  const allRuntimeImports = runtimeImportNames && runtimeImportNames.size > 0
    ? [...new Set([...baseRuntimeImports, ...runtimeImportNames])]
    : baseRuntimeImports;

  const runtimeGlobals = [
    'reconcile', 'createHydrateWalker', 'needsHydration', 'hydrate',
    'hydrateViewport', 'hydrateIdle', 'hydrateOnInteraction', 'collectVskMarkers',
    'matchRoute', 'ensureChunk',
  ];
  const usedRuntimeNames = [...new Set([...baseRuntimeImports, ...allRuntimeImports, ...runtimeGlobals])];
  const runtimeCode = importRuntime ? '' : await buildTreeShakenRuntime(runtimeDir, usedRuntimeNames);

  const preamble = importRuntime
    ? `import { ${allRuntimeImports.join(', ')} } from '/_vesk/runtime.js';\n\n`
    : runtimeCode + '\n';

  const hydrationEventHelper = `if (typeof globalThis.__vesk_dispatch_after_hydration !== 'function') {
	globalThis.__vesk_dispatch_after_hydration = function(dispatch, event, target) {
		var g = globalThis;
		var pending = g.__vesk_hydration_promise;
		if (g.__vesk_hydrated === false && pending) {
			if (event && event.cancelable && typeof event.preventDefault === 'function' && (event.type === 'click' || event.type === 'submit' || event.type === 'dblclick' || event.type === 'contextmenu' || event.type === 'auxclick')) event.preventDefault();
			var run = function() {
				var current = g.__vesk_hydration_promise;
				if (g.__vesk_hydrated === false && current && current !== pending) {
					g.__vesk_dispatch_after_hydration(dispatch, event, target);
					return;
				}
				if (target && target.isConnected === false) return;
				dispatch(event);
			};
			if (typeof pending.then === 'function') pending.then(run, run);
			else run();
			return;
		}
		dispatch(event);
	};
}
`;

  const cleanupFn = 'function __cleanup(start, end) {\n\tlet n = start.nextSibling;\n\twhile (n && n !== end) {\n\t\tconst next = n.nextSibling;\n\t\tn.remove();\n\t\tn = next;\n\t}\n}\n';

  const placeFn = 'function __place(start, end, nodes, fallback) {\n' +
    '\tif (start.parentNode !== null) {\n' +
    '\t\tconst p = start.parentNode;\n' +
    '\t\tfor (let i = 0; i < nodes.length; i++) p.insertBefore(nodes[i], end);\n' +
    '\t\treturn;\n' +
    '\t}\n' +
    '\tif (nodes.length > 0 && nodes[0].parentNode) {\n' +
    '\t\tconst p = nodes[0].parentNode;\n' +
    '\t\tp.insertBefore(start, nodes[0]);\n' +
    '\t\tp.insertBefore(end, nodes[nodes.length - 1].nextSibling);\n' +
    '\t\t// Client-surplus nodes (SSR rendered fewer items than the client data)\n' +
    '\t\t// are freshly claimed and still detached — move them into the region in\n' +
    '\t\t// client order before `end`, instead of stranding them off-parent.\n' +
    '\t\tfor (let i = 0; i < nodes.length; i++) {\n' +
    '\t\t\tif (nodes[i].parentNode === null) p.insertBefore(nodes[i], end);\n' +
    '\t\t}\n' +
    '\t\treturn;\n' +
    '\t}\n' +
    '\tfallback.appendChild(start);\n' +
    '\tfallback.appendChild(end);\n' +
    '\tfor (let i = 0; i < nodes.length; i++) fallback.insertBefore(nodes[i], end);\n' +
    '}\n';

  const reconcileRegionFn = 'function __reconcileRegion(parent, id, branch, walker) {\n' +
    '\tif (!parent) return;\n' +
    '\tlet start = null;\n' +
    '\tlet end = null;\n' +
    '\tfor (let n = parent.firstChild; n; n = n.nextSibling) {\n' +
    '\t\tif (n.nodeType !== 8) continue;\n' +
    "\t\tconst text = n.textContent || '';\n" +
    "\t\tif (text === 'vesk-r:' + id + ':0' || text === 'vesk-r:' + id + ':1') start = n;\n" +
    "\t\telse if (text === 'vesk-r-end:' + id) end = n;\n" +
    '\t\tif (start && end) break;\n' +
    '\t}\n' +
    '\tif (!start || !end) return;\n' +
    "\tconst ssrBranch = (start.textContent || '').slice(-2) === ':1' ? 1 : 0;\n" +
    '\tif (ssrBranch !== branch) {\n' +
    '\t\tlet n = start.nextSibling;\n' +
    '\t\twhile (n && n !== end) {\n' +
    '\t\t\tconst next = n.nextSibling;\n' +
    '\t\t\tn.remove();\n' +
    '\t\t\tn = next;\n' +
    '\t\t}\n' +
    '\t\tif (walker && walker.retireDetached) walker.retireDetached();\n' +
    '\t}\n' +
    '\tstart.remove();\n' +
    '\tend.remove();\n' +
    '}\n';

  const updateComponentsFn = 'function __updateComponents(nodes) {\n' +
    '  for (const n of nodes) {\n' +
    "    if (n._pageName && __components[n._pageName]) n.page = __components[n._pageName];\n" +
    "    if (n._layoutName && __components[n._layoutName]) n.layout = __components[n._layoutName];\n" +
    "    if (n._errorName && __components[n._errorName]) n.error = __components[n._errorName];\n" +
    "    if (n._notFoundName && __components[n._notFoundName]) n.notFound = __components[n._notFoundName];\n" +
    "    if (n._offlineName && __components[n._offlineName]) n.offline = __components[n._offlineName];\n" +
    "    if (n._networkName && __components[n._networkName]) n.network = __components[n._networkName];\n" +
    '    if (n.children) __updateComponents(n.children);\n' +
    '  }\n' +
    '}\n';

  const routeTreeJson = JSON.stringify(routeTree);

  if (codeSplit) {
    const resolveNamesFn = 'function __resolveNames(nodes) {\n' +
      '  for (const n of nodes) {\n' +
      "    if (n.chunk) n._chunk = n.chunk;\n" +
      "    if (n.chunkError) n._chunkError = n.chunkError;\n" +
      "    if (typeof n.page === 'string') n._pageName = n.page;\n" +
      "    if (typeof n.layout === 'string') n._layoutName = n.layout;\n" +
      "    if (typeof n.error === 'string') n._errorName = n.error;\n" +
      "    if (typeof n.notFound === 'string') n._notFoundName = n.notFound;\n" +
      "    if (typeof n.offline === 'string') n._offlineName = n.offline;\n" +
      "    if (typeof n.network === 'string') n._networkName = n.network;\n" +
      '    if (n.children) __resolveNames(n.children);\n' +
      '  }\n' +
      '}\n';

    const pendCode =
      'const __pendChunks = [];\n' +
      "const __currentPath = typeof window !== 'undefined' ? window.location.pathname : '/';\n" +
      "if (typeof matchRoute === 'function') {\n" +
      '  const __currentMatch = matchRoute(__routeTree, __currentPath);\n' +
      '  if (__currentMatch) {\n' +
      '    for (const n of __currentMatch.matchChain) {\n' +
      "      if (n._chunk && !__pendChunks.includes(n._chunk)) __pendChunks.push(n._chunk);\n" +
      '    }\n' +
      '  }\n' +
      '}\n';

    const routerOpts = buildRouterOpts({ routeDataCache }, hasServerMiddleware(routeTree));

    const startRouterCode =
      'const __startRouter = function() {\n' +
      '  __updateComponents(__routeTree);\n' +
      `  const __router = createFileRouter(__routeTree${routerOpts});\n` +
      '  __router.__hydrators = __hydrators;\n' +
      '  __router.__updateComponents = __updateComponents;\n' +
      '  globalThis.__vesk_router = __router;\n' +
      "  if (typeof document !== 'undefined') __router.start();\n" +
      '};\n' +
      "if (__pendChunks.length > 0 && typeof ensureChunk === 'function') {\n" +
      "  Promise.all(__pendChunks.map(u => ensureChunk(u).catch(() => undefined))).then(__startRouter);\n" +
      '} else {\n' +
      '  __startRouter();\n' +
      '}\n';

    // Chunks execute as classic scripts, so the bootstrap's chunk loader
    // and route matcher must exist on globalThis before any chunk loads.
    // Runtime names are only emitted when a chunk's compiled code imports
    // them — otherwise an app without (say) keyed maps would reference an
    // unimported `reconcile` and kill the whole module.
    const globalNames = [
      'reactiveProps', '__vesk_component', '__vesk_ensure_delegate',
      'getActiveComponent', 'setActiveComponent', 'track',
      'set', 'get', 'effect', 'destroy_block', 'reconcile', 'NavLink', 'Link',
      'createHydrateWalker', 'needsHydration', 'hydrate', 'hydrateViewport',
      'hydrateIdle', 'hydrateOnInteraction', 'collectVskMarkers',
      'matchRoute', 'ensureChunk',
    ];
    const importedSet = new Set(allRuntimeImports);
    const runtimeGlobals =
      globalNames
        .filter(n => importedSet.has(n))
        .map(n => `globalThis.${n} = ${n};\n`)
        .join('') +
      'globalThis.__runtime_comps = __runtime_comps;\n' +
      'globalThis.__cleanup = __cleanup;\n' +
      'globalThis.__place = __place;\n' +
      'globalThis.__reconcileRegion = __reconcileRegion;\n\n';

    const extraGlobals = [...(runtimeImportNames || [])]
      .filter(n => n && n !== 'default')
      .map(n => `globalThis.${n} = ${n};\n`)
      .join('');

    const code = preamble +
      hydrationEventHelper +
      'const __components = globalThis.__components || (globalThis.__components = {});\n' +
      'const __hydrators = globalThis.__hydrators || (globalThis.__hydrators = {});\n' +
      'const __runtime_comps = __components;\n\n' +
      runtimeGlobals + extraGlobals +
      // Shared app modules run HERE: after the runtime bindings are published,
      // before anything can request a route chunk. Earlier (at the top of the
      // bundle) `globalThis.track` was still undefined, so every module-scope
      // cell in a store was created against a missing runtime.
      (sharedModuleBundle ? sharedModuleBundle + '\n' : '') +
      cleanupFn +
      placeFn +
      reconcileRegionFn +
      'globalThis.__components = __components;\n' +
      resolveNamesFn +
      updateComponentsFn +
      'const __routeTree = ' + routeTreeJson + ';\n' +
      '__resolveNames(__routeTree);\n' +
      pendCode +
      startRouterCode;
    return hmr ? appendHmrGlobals(code) : code;
  }

  const componentLines = mono?.componentLines || [];
  const hydratorLines = mono?.hydratorLines || [];
  const aliasLines = mono?.aliasLines || [];
  const hydratorAliasLines = mono?.hydratorAliasLines || [];

  const aliasCode = aliasLines.length > 0 ? aliasLines.join('\n') + '\n' : '';
  const hydratorAliasCode = hydratorAliasLines.length > 0 ? hydratorAliasLines.join('\n') + '\n' : '';

  const routerOpts = buildRouterOpts({ routeDataCache }, hasServerMiddleware(routeTree));

  const code = preamble +
    hydrationEventHelper +
    'const __components = {};\n' +
    'const __hydrators = {};\n' +
    'const __runtime_comps = __components;\n\n' +
    componentLines.join('\n\n') + '\n' +
    aliasCode +
    hydratorLines.join('\n\n') + '\n' +
    hydratorAliasCode +
    cleanupFn +
    placeFn +
    reconcileRegionFn +
    'globalThis.__components = __components;\n' +
    'globalThis.__runtime_comps = __runtime_comps;\n' +
    'globalThis.__cleanup = __cleanup;\n' +
    'globalThis.__place = __place;\n' +
    'globalThis.__reconcileRegion = __reconcileRegion;\n' +
    allRuntimeImports.map(n => `globalThis.${n} = ${n};\n`).join('') +
    'function __resolveNames(nodes) {\n' +
    '  for (const n of nodes) {\n' +
    "    if (typeof n.page === 'string') {\n" +
    '      n._pageName = n.page;\n' +
    '      n.page = __components[n.page];\n' +
    '    }\n' +
    "    if (typeof n.layout === 'string') {\n" +
    '      n._layoutName = n.layout;\n' +
    '      n.layout = __components[n.layout];\n' +
    '    }\n' +
    "    if (typeof n.error === 'string') { n._errorName = n.error; n.error = __components[n.error]; }\n" +
    "    if (typeof n.notFound === 'string') { n._notFoundName = n.notFound; n.notFound = __components[n.notFound]; }\n" +
    "    if (typeof n.offline === 'string') { n._offlineName = n.offline; n.offline = __components[n.offline]; }\n" +
    "    if (typeof n.network === 'string') { n._networkName = n.network; n.network = __components[n.network]; }\n" +
    '    if (n.children) __resolveNames(n.children);\n' +
    '  }\n' +
    '}\n' +
    updateComponentsFn +
    'const __routeTree = ' + routeTreeJson + ';\n' +
    '__resolveNames(__routeTree);\n' +
    `const __router = createFileRouter(__routeTree${routerOpts});\n` +
    'globalThis.__vesk_router = __router;\n' +
    '__router.__hydrators = __hydrators;\n' +
    '__router.__updateComponents = __updateComponents;\n' +
    "if (typeof document !== 'undefined') __router.start();\n";
  return hmr ? appendHmrGlobals(code) : code;
}
