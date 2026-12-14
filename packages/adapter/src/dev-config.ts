/**
 * Browser-config view of `vesk.config.{ts,js}` for the DevTools (B1).
 *
 * This is the Dev-Server-side bridge between the browser panel and the real
 * config file. It reads the config source + parses it (same transpile+inject
 * trick the CLI main entry uses), and writes back a validated source so an
 * invalid config never clobbers the file. `applyConfigToggle` edits a single
 * key in the `defineConfig({...})` object literal, preserving formatting.
 *
 * Path containment + validation are enforced here; the dev panel router
 * applies capability/permission checks before these are reachable.
 */
import { existsSync, readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, dirname, join } from 'node:path';
import { defineConfig, validateConfig, preset } from '@vesk/compiler/src/config';
import { parse as parseVsk } from '@vesk/compiler/src/parser';
import { fileImportUrl } from '@vesk/compiler/src/module-url';
import type { VeskConfig } from '@vesk/types';

export interface ConfigReadResult {
  path: string | null;
  exists: boolean;
  source: string;
  config: VeskConfig;
}

export interface ConfigFileInfo {
  path: string | null;
  isTs: boolean;
}

/** Locate the project's config file (vesk.config.ts preferred, then .js). */
export function findConfigFile(projectDir: string): ConfigFileInfo {
  const ts = resolve(projectDir, 'vesk.config.ts');
  if (existsSync(ts)) return { path: ts, isTs: true };
  const js = resolve(projectDir, 'vesk.config.js');
  if (existsSync(js)) return { path: js, isTs: false };
  return { path: null, isTs: false };
}

function resolveConfig(raw: VeskConfig): VeskConfig {
  const config = (typeof defineConfig === 'function' ? defineConfig(raw) : raw) as VeskConfig;
  if (typeof validateConfig === 'function') validateConfig(config);
  return config;
}

/**
 * Transpile+parse a config source into a validated VeskConfig. Shared by read
 * and write paths so they agree on what "valid" means. Host code is executed
 * in an isolated temp module so edits re-evaluate fresh on every call.
 */
export async function parseConfigSource(source: string, isTs: boolean, projectDir?: string): Promise<VeskConfig> {
  if (!source.trim()) return {};
  let js = source;
  if (isTs) {
    const { transpile } = (await import('typescript')) as { transpile: (src: string, opts: Record<string, number>) => string };
    js = transpile(source, { module: 99, target: 99 });
    const baseInjected = new Set(['defineConfig', 'definePlugin', 'preset']);
    const injected = new Set([...baseInjected, 'validateConfig']);
    const extra: string[] = [];
    const ast = parseAstOrNull(js);
    if (ast) {
      const ranges: Array<[number, number]> = [];
      for (const node of (ast as any).body) {
        if (node.type !== 'ImportDeclaration' || node.source?.value !== '@vesk/compiler') continue;
        for (const spec of node.specifiers ?? []) {
          const local = spec.local?.name;
          if (typeof local !== 'string') continue;
          if (spec.type === 'ImportNamespaceSpecifier') continue;
          const imported = spec.type === 'ImportDefaultSpecifier'
            ? 'default'
            : spec.imported?.name ?? spec.imported?.value;
          if (typeof imported !== 'string' || !injected.has(imported)) continue;
          if (local !== imported || !baseInjected.has(imported)) extra.push(`${imported}: ${local}`);
        }
        let end: number = node.end;
        if (js[end] === ';') end++;
        if (js.startsWith('\r\n', end)) end += 2;
        else if (js[end] === '\n' || js[end] === '\r') end++;
        ranges.push([node.start, end]);
      }
      ranges.sort((a, b) => b[0] - a[0]);
      for (const [start, end] of ranges) js = js.slice(0, start) + js.slice(end);
    }
    js = `const { defineConfig, definePlugin, preset } = globalThis.__vesk_inject;\n`
      + (extra.length ? `const { ${extra.join(', ')} } = globalThis.__vesk_inject;\n` : '')
      + js;
  }
  // Evaluate the config from a module rooted INSIDE the project (`.vesk/`) so
  // bare package imports in `vesk.config.ts` (e.g. `@vesk/plugin-tailwind`)
  // resolve against the project's `node_modules` rather than the OS temp dir.
  const base = projectDir
    ? (mkdirSync(join(projectDir, '.vesk'), { recursive: true }), join(projectDir, '.vesk'))
    : undefined;
  const dir = base ? mkdtempSync(join(base, 'cfg-')) : mkdtempSync(join(tmpdir(), 'vesk-cfg-'));
  const tmpFile = join(dir, 'config.mjs');
  try {
    writeFileSync(tmpFile, js, 'utf-8');
    (globalThis as Record<string, unknown>).__vesk_inject = {
      defineConfig,
      // Pass-through like the real definePlugin (which validates + returns
      // its argument): a stub returning {} would strip the plugin's `name`
      // and make validateConfig reject the file (GET /__vesk/config → 500).
      definePlugin: (p: unknown) => p,
      preset,
      validateConfig,
    };
    const mod = await import(fileImportUrl(tmpFile, Date.now()));
    const raw = (mod.default ?? mod) as VeskConfig | (() => VeskConfig);
    const cfg = (typeof raw === 'function' ? raw() : raw) as VeskConfig;
    return resolveConfig(cfg);
  } finally {
    delete (globalThis as Record<string, unknown>).__vesk_inject;
    try { rmSync(dir, { recursive: true, force: true }); } catch { /* best-effort */ }
  }
}

/** Read + parse the project config. Throws on an invalid config. */
export async function readConfig(projectDir: string): Promise<ConfigReadResult> {
  const { path, isTs } = findConfigFile(projectDir);
  if (!path) return { path: null, exists: false, source: '', config: {} };
  const source = readFileSync(path, 'utf-8');
  const config = await parseConfigSource(source, isTs, projectDir);
  return { path, exists: true, source, config };
}

/**
 * Write a full new config source back, after validation. Guarantees an invalid
 * config never clobbers the file (throws before writing).
 */
export async function writeConfigSource(projectDir: string, source: string): Promise<ConfigReadResult> {
  const { path, isTs } = findConfigFile(projectDir);
  const target = path || resolve(projectDir, 'vesk.config.ts');
  await parseConfigSource(source, isTs, projectDir); // validate BEFORE writing
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, source, 'utf-8');
  const config = await parseConfigSource(source, isTs, projectDir);
  return { path: target, exists: true, source, config };
}

/** True for characters JavaScript regex `\s` matches. */
function isWhitespace(c: string | undefined): boolean {
  if (!c) return false;
  if (c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '\v' || c === '\f') return true;
  const code = c.charCodeAt(0);
  return code === 0x00a0 || code === 0x1680 || (code >= 0x2000 && code <= 0x200a)
    || code === 0x2028 || code === 0x2029 || code === 0x202f || code === 0x205f
    || code === 0x3000 || code === 0xfeff;
}

function isIdentStart(c: string | undefined): boolean {
  if (!c) return false;
  return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c === '_' || c === '$';
}

function isIdentPart(c: string | undefined): boolean {
  if (!c) return false;
  return isIdentStart(c) || (c >= '0' && c <= '9');
}

function isDigit(c: string | undefined): boolean {
  return !!c && c >= '0' && c <= '9';
}

function isAlnum(c: string | undefined): boolean {
  return !!c && ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || isDigit(c));
}

function trimEnd(source: string, end = source.length): string {
  let i = end;
  while (i > 0 && isWhitespace(source[i - 1])) i--;
  return source.slice(0, i);
}

function collapseBlankLines(source: string): string {
  let out = '';
  let i = 0;
  while (i < source.length) {
    const c = source[i];
    if (c !== '\n' && c !== '\r') { out += c; i++; continue; }
    let run = 0;
    while (i < source.length) {
      if (source[i] === '\r' && source[i + 1] === '\n') { run++; i += 2; }
      else if (source[i] === '\n' || source[i] === '\r') { run++; i++; }
      else break;
    }
    out += run > 2 ? '\n\n' : (source.slice(0, i).endsWith('\r\n') ? '\r\n'.repeat(run) : '\n'.repeat(run));
  }
  return out;
}

/**
 * Apply a single `key` → `value` toggle to a `vesk.config.ts` source by
 * editing the object literal passed to `defineConfig(...)`, preserving all
 * other formatting/comments. Returns the new source, or `null` when there is
 * no safe literal-edit point (caller falls back to the direct editor).
 */
export function applyConfigToggle(source: string, key: string, value: unknown): string | null {
  if (typeof key !== 'string' || !isBareKey(key)) return null;
  const ast = parseAstOrNull(source);
  const obj = ast ? configObjectOf(ast) : null;
  if (!obj) return null;
  const normalized = normalizeDisplayValue(value);
  const props: any[] = Array.isArray(obj.properties) ? obj.properties : [];
  const prop = props.find((p) => p?.type === 'Property' && propertyKeyName(p) === key);
  if (prop) {
    if (prop.method || prop.kind === 'get' || prop.kind === 'set') return null;
    if (prop.shorthand || prop.key?.start === prop.value?.start) {
      return source.slice(0, prop.start) + `${key}: ${serializeValue(normalized)}` + source.slice(prop.end);
    }
    if (typeof prop.value?.start !== 'number' || typeof prop.value?.end !== 'number') return null;
    return source.slice(0, prop.value.start) + serializeValue(normalized) + source.slice(prop.value.end);
  }
  const close = obj.end - 1;
  if (source[close] !== '}') return null;
  const insertAt = trimEnd(source, close).length;
  const inner = source.slice(obj.start + 1, insertAt).trim();
  const comma = inner && !source.slice(0, insertAt).endsWith(',') ? ',' : '';
  return source.slice(0, insertAt) + comma + `\n\t${key}: ${serializeValue(normalized)}\n` + source.slice(close);
}

/** Coerce UI-provided values to literal-safe JSON-ish equivalents. */
function normalizeDisplayValue(v: unknown): unknown {
  if (v === undefined) return null;
  if (typeof v === 'number' || typeof v === 'boolean' || v === null) return v;
  if (Array.isArray(v)) return v.map(normalizeDisplayValue);
  if (typeof v === 'object') {
    const o: Record<string, unknown> = {};
    for (const k of Object.keys(v as Record<string, unknown>)) o[k] = normalizeDisplayValue((v as Record<string, unknown>)[k]);
    return o;
  }
  return String(v);
}

function serializeObject(obj: Record<string, unknown>): string {
  return Object.keys(obj)
    .map((k) => `${isBareKey(k) ? k : JSON.stringify(k)}: ${serializeValue(obj[k])}`)
    .join(', ');
}

function isBareKey(k: string): boolean {
  if (!isIdentStart(k[0])) return false;
  for (let i = 1; i < k.length; i++) if (!isIdentPart(k[i])) return false;
  return true;
}

function serializeValue(v: unknown): string {
  if (v === null) return 'null';
  if (typeof v === 'string') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(serializeValue).join(', ') + ']';
  if (typeof v === 'object') return '{ ' + serializeObject(v as Record<string, unknown>) + ' }';
  return String(v);
}

// ─── vesk.config.ts plugin import / plugins[] surgical editors ─────────────

/** Derive a safe import identifier for a package spec. `importNameForPackage('@vesk/plugin-tailwind')` -> `tailwindcss` (known) else `myPlugin` etc. */
export function importNameForPackage(pkg: string): string {
  if (pkg === '@vesk/plugin-tailwind') return 'tailwindcss';
  const slash = pkg.lastIndexOf('/');
  let last = slash === -1 ? pkg : pkg.slice(slash + 1);
  if (last.startsWith('plugin-')) last = last.slice('plugin-'.length);
  const parts: string[] = [];
  let current = '';
  for (let i = 0; i < last.length; i++) {
    if (isAlnum(last[i])) current += last[i];
    else if (current) { parts.push(current); current = ''; }
  }
  if (current) parts.push(current);
  if (parts.length === 0) return 'plugin';
  let camel = '';
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (i === 0) camel += p.toLowerCase();
    else camel += p.charAt(0).toUpperCase() + p.slice(1).toLowerCase();
  }
  let name = '';
  for (const c of camel) if (isIdentPart(c)) name += c;
  if (!name) name = 'plugin';
  if (!isIdentStart(name[0])) name = '_' + name;
  const reserved = new Set(['import', 'export', 'default', 'const', 'let', 'var']);
  if (reserved.has(name)) name += 'Plugin';
  return name;
}

// ─── AST helpers (acorn + tsPlugin) — the only syntax-analysis path ────────

function parseAstOrNull(source: string): any | null {
  try {
    // `parseVsk` is the compiler's base parser (acorn + TypeScript + Vesk JSX).
    // It handles plain TS/JS config files as well as Vesk syntax, and reports
    // ranges/locs needed for surgical edits.
    return parseVsk(source, { sourceType: 'module' } as any);
  } catch {
    return null;
  }
}

function propertyKeyName(prop: any): string | null {
  const key = prop?.key;
  if (!key) return null;
  if (key.type === 'Identifier') return key.name;
  if (key.type === 'Literal') return String(key.value);
  return null;
}

function configObjectOf(ast: any): any | null {
  if (!ast || !Array.isArray(ast.body)) return null;
  for (const node of ast.body) {
    if (node.type !== 'ExportDefaultDeclaration' || !node.declaration) continue;
    let decl: any = node.declaration;
    if (decl.type === 'CallExpression' && decl.callee?.type === 'Identifier' && decl.callee.name === 'defineConfig' && decl.arguments?.length) {
      const arg = decl.arguments[0];
      if (arg?.type === 'ObjectExpression') return arg;
      if (arg?.type === 'ArrowFunctionExpression' && arg.body?.type === 'ObjectExpression') return arg.body;
      return null;
    }
    if (decl.type === 'ObjectExpression') return decl;
    if (decl.type === 'ArrowFunctionExpression' && decl.body?.type === 'ObjectExpression') return decl.body;
    return null;
  }
  return null;
}

function findConfigProperty(obj: any, name: string): any | null {
  if (!obj || !Array.isArray(obj.properties)) return null;
  for (const prop of obj.properties) {
    if (prop?.type === 'Property' && propertyKeyName(prop) === name) return prop;
  }
  return null;
}

function findLastImportEnd(src: string, ast: any): number {
  let last = -1;
  if (ast && Array.isArray(ast.body)) {
    for (const node of ast.body) {
      if (node.type !== 'ImportDeclaration' || typeof node.end !== 'number') continue;
      let end: number = node.end;
      if (end < src.length && src[end] === ';') end += 1;
      if (src.startsWith('\r\n', end)) end += 2;
      else if (src[end] === '\n' || src[end] === '\r') end += 1;
      if (end > last) last = end;
    }
  }
  return last;
}

function findFirstExportStart(ast: any): number {
  if (!ast || !Array.isArray(ast.body)) return -1;
  for (const node of ast.body) {
    if (node.type === 'ExportDefaultDeclaration' || node.type === 'ExportNamedDeclaration') return node.start;
  }
  return -1;
}

function findPluginImportAst(src: string, pkg: string): { name: string; start: number; end: number } | null {
  const ast = parseAstOrNull(src);
  if (!ast) return null;
  for (const node of (ast as any).body) {
    if (node.type === 'ImportDeclaration' && node.source && node.source.value === pkg) {
      const spec = node.specifiers && node.specifiers[0];
      if (spec && spec.local && typeof spec.local.name === 'string') {
        return { name: spec.local.name, start: node.start, end: node.end };
      }
    }
  }
  return null;
}

function findPluginsArrayBounds(src: string): { open: number; close: number; objOpen: number; objClose: number } | null {
  const ast = parseAstOrNull(src);
  const obj = ast ? configObjectOf(ast) : null;
  if (!obj) return null;
  const objOpen: number = obj.start;
  const objClose: number = obj.end - 1;
  const prop = findConfigProperty(obj, 'plugins');
  if (prop && prop.value?.type === 'ArrayExpression') {
    return { open: prop.value.start, close: prop.value.end - 1, objOpen, objClose };
  }
  return { open: -1, close: -1, objOpen, objClose };
}

function elementUsesName(el: any, name: string): boolean {
  if (!el) return false;
  if (el.type === 'Identifier') return el.name === name;
  if (el.type === 'CallExpression' && el.callee?.type === 'Identifier') return el.callee.name === name;
  if (el.type === 'MemberExpression' && el.object?.type === 'Identifier') return el.object.name === name;
  return false;
}

function insertIntoPluginsArray(source: string, entryCall: string): string {
  const ast = parseAstOrNull(source);
  const obj = ast ? configObjectOf(ast) : null;
  if (!obj) return source;
  const importName = entryCall.slice(0, entryCall.indexOf('(')).trim();
  const prop = findConfigProperty(obj, 'plugins');
  if (prop && prop.value?.type === 'ArrayExpression') {
    const arr = prop.value;
    for (const el of arr.elements ?? []) if (elementUsesName(el, importName)) return source;
    const open = arr.start;
    const close = arr.end - 1;
    const inner = source.slice(open + 1, close).trim();
    if (!inner) return source.slice(0, open + 1) + '\n\t\t' + entryCall + '\n\t' + source.slice(close);
    const insertAt = trimEnd(source, close).length;
    const needsComma = !source.slice(0, insertAt).endsWith(',');
    return source.slice(0, insertAt) + (needsComma ? ',' : '') + '\n\t\t' + entryCall + '\n\t' + source.slice(close);
  }
  const objClose = obj.end - 1;
  const insertAt = trimEnd(source, objClose).length;
  const inner = source.slice(obj.start + 1, insertAt).trim();
  const comma = inner && !source.slice(0, insertAt).endsWith(',') ? ',' : '';
  return source.slice(0, insertAt) + comma + '\n\tplugins: [\n\t\t' + entryCall + '\n\t]\n' + source.slice(objClose);
}

function removeFromPluginsArray(source: string, importName: string): string {
  const ast = parseAstOrNull(source);
  const obj = ast ? configObjectOf(ast) : null;
  if (!obj) return source;
  const prop = findConfigProperty(obj, 'plugins');
  if (!prop || prop.value?.type !== 'ArrayExpression') return source;
  const arr = prop.value;
  const elements: any[] = Array.isArray(arr.elements) ? arr.elements : [];
  let found = false;
  const kept: any[] = [];
  for (const el of elements) {
    if (!el) continue;
    if (elementUsesName(el, importName)) found = true;
    else kept.push(el);
  }
  if (!found) return source;
  const open = arr.start;
  const close = arr.end - 1;
  if (kept.length === 0) return source.slice(0, open + 1) + source.slice(close);
  const inner = '\n\t\t' + kept.map((e) => source.slice(e.start, e.end).trim()).join(',\n\t\t') + '\n\t';
  return source.slice(0, open + 1) + inner + source.slice(close);
}

function hasIdentifierAst(source: string, name: string): boolean {
  const ast = parseAstOrNull(source);
  if (!ast) return false;
  let found = false;
  function walk(node: any): void {
    if (!node || typeof node !== 'object' || found) return;
    if (node.type === 'Identifier' && node.name === name) { found = true; return; }
    for (const k of Object.keys(node)) {
      const v = (node as any)[k];
      if (Array.isArray(v)) for (const el of v) walk(el);
      else if (v && typeof v.type === 'string') walk(v);
    }
  }
  walk(ast);
  return found;
}

/**
 * Surgically add a plugin import + `plugins: [...]` entry to `vesk.config.ts`.
 * Idempotent - no duplicate import/entry if already present. Validates via
 * `parseConfigSource` before writing so an invalid file is never clobbered.
 * Uses AST for all syntax analysis (no regex for import/plugins detection).
 */
export async function addPluginToConfig(projectDir: string, pkg: string): Promise<void> {
  const { path } = findConfigFile(projectDir);
  let source: string;
  if (!path) {
    const importName = importNameForPackage(pkg);
    const entry = pkg === '@vesk/plugin-tailwind' ? `${importName}({ entry: 'app/global.css', appDir: 'app' })` : `${importName}()`;
    source = `import { defineConfig } from '@vesk/compiler'\nimport ${importName} from '${pkg}'\n\nexport default defineConfig({\n\tplugins: [\n\t\t${entry}\n\t]\n})\n`;
    await writeConfigSource(projectDir, source);
    return;
  }
  source = readFileSync(path, 'utf-8');
  const ast = parseAstOrNull(source);
  const existingImport = findPluginImportAst(source, pkg);
  let importName: string;
  if (existingImport) {
    importName = existingImport.name;
    const obj = ast ? configObjectOf(ast) : null;
    const prop = obj ? findConfigProperty(obj, 'plugins') : null;
    const arr = prop?.value?.type === 'ArrayExpression' ? prop.value : null;
    if (arr && (arr.elements ?? []).some((el: any) => elementUsesName(el, importName))) return;
  } else {
    importName = importNameForPackage(pkg);
    let base = importName;
    let n = 1;
    while (hasIdentifierAst(source, base)) {
      base = `${importName}${n++}`;
      if (n > 20) break;
    }
    if (base !== importName) importName = base;
    const importLine = `import ${importName} from '${pkg}'\n`;
    const lastImportEnd = findLastImportEnd(source, ast);
    if (lastImportEnd !== -1) {
      source = source.slice(0, lastImportEnd) + importLine + source.slice(lastImportEnd);
    } else {
      const expIdx = ast ? findFirstExportStart(ast) : -1;
      if (expIdx !== -1) source = source.slice(0, expIdx) + importLine + '\n' + source.slice(expIdx);
      else source = importLine + source;
    }
  }
  const entry = pkg === '@vesk/plugin-tailwind' ? `${importName}({ entry: 'app/global.css', appDir: 'app' })` : `${importName}()`;
  const newSource = insertIntoPluginsArray(source, entry);
  if (newSource === source) return;
  await writeConfigSource(projectDir, newSource);
}

/**
 * Surgically remove a plugin's import and its `plugins: [...]` entry.
 * Returns true if file was changed. Uses AST for import/plugins detection.
 */
export async function removePluginFromConfig(projectDir: string, pkg: string): Promise<boolean> {
  const { path } = findConfigFile(projectDir);
  if (!path) return false;
  let source = readFileSync(path, 'utf-8');
  const original = source;
  const existingImport = findPluginImportAst(source, pkg);
  let importName: string | null = existingImport ? existingImport.name : null;
  if (!importName) importName = importNameForPackage(pkg);
  if (pkg === '@vesk/plugin-tailwind' && !existingImport) {
    const alt = findPluginImportAst(source, '@vesk/plugin-tailwind');
    if (alt) importName = alt.name;
  }
  if (existingImport) {
    let end = existingImport.end;
    if (source[end] === ';') end++;
    if (source.startsWith('\r\n', end)) end += 2;
    else if (source[end] === '\n' || source[end] === '\r') end += 1;
    source = source.slice(0, existingImport.start) + source.slice(end);
  }
  if (importName) {
    const maybeNew = removeFromPluginsArray(source, importName);
    if (maybeNew === source && pkg === '@vesk/plugin-tailwind' && importName === 'tailwind') {
      const alt2 = removeFromPluginsArray(source, 'tailwindcss');
      if (alt2 !== source) source = alt2;
    } else {
      source = maybeNew;
    }
  }
  source = collapseBlankLines(source);
  if (source === original) return false;
  await writeConfigSource(projectDir, source);
  return true;
}
