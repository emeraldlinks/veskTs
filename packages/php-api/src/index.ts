/**
 * @vesk/php-api — compile Vesk `api/route.ts` handlers to native PHP.
 *
 * The adapter calls `compilePhpApi` during a `--target php` build and writes
 * the returned artefacts into the deployment directory. Consumers can also use
 * `compileRouteFile` directly for tooling and tests.
 */
import { compileRouteFile, phpHandlerName, PhpCompileError, type CompiledRoute, type CompileOptions, type HttpMethod } from './compiler.js';
import { compileStandaloneFunction, Emitter, type EmitterOptions } from './emitter.js';
import { PHP_API_RUNTIME } from './runtime.js';
import { parse } from '@vesk/compiler/src/parser';
import { readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';

export interface PhpApiRouteInput {
  /** Manifest path, e.g. `/api/echo/:msg` (used to name the handler file). */
  routePath: string;
  /** Absolute path to the route's TypeScript source. */
  filePath: string;
}

export interface PhpApiHandler {
  /** Handler basename without `.php`, e.g. `echo__msg`. */
  name: string;
  routePath: string;
  methods: HttpMethod[];
  hasConfig: boolean;
  dependencies: string[];
  php: string;
}

export interface PhpApiOutput {
  /** PHP runtime source for `vesk/runtime/php-api.php`. */
  runtime: string;
  handlers: PhpApiHandler[];
  /** Routes that need a Node fallback (e.g. third-party-only imports). */
  unsupported: Array<{ routePath: string; filePath: string; message: string }>;
}

/**
 * Compile every API route for the PHP target.
 *
 * Fails loudly when two routes would collide on the same handler filename —
 * silently overwriting one handler would make a route unreachable.
 */
export function compilePhpApi(routes: PhpApiRouteInput[], options: CompileOptions = {}): PhpApiOutput {
  const handlers: PhpApiHandler[] = [];
  const unsupported: PhpApiOutput['unsupported'] = [];
  const seen = new Map<string, string>();
  for (const route of routes) {
    const name = phpHandlerName(route.routePath);
    const previous = seen.get(name);
    if (previous !== undefined) {
      throw new PhpCompileError(
        'HANDLER_NAME_COLLISION',
        `API routes "${previous}" and "${route.routePath}" both map to vesk/api/${name}.php. Rename one directory or use a distinct static segment.`,
        route.filePath,
        0,
        0,
      );
    }
    let compiled: CompiledRoute;
    try {
      compiled = compileRouteFile(route.filePath, options);
    } catch (err) {
      if (err instanceof PhpCompileError) {
        unsupported.push({ routePath: route.routePath, filePath: route.filePath, message: err.message });
        continue;
      }
      throw err;
    }
    seen.set(name, route.routePath);
    handlers.push({
      name,
      routePath: route.routePath,
      methods: compiled.handlers,
      hasConfig: compiled.hasConfig,
      dependencies: compiled.dependencies,
      php: compiled.php,
    });
  }
  return { runtime: PHP_API_RUNTIME, handlers, unsupported };
}

export { compileRouteFile, phpHandlerName, PhpCompileError, PHP_API_RUNTIME };
export type { CompiledRoute, CompileOptions, HttpMethod };
export { compilePhpSsrPage } from './ssr.js';
export type { PhpSsrPageInput, PhpSsrPageOutput } from './ssr.js';

const STANDALONE_ALLOWED_BARE = new Set([
  '@vesk/runtime',
  '@vesk/runtime/server',
  '@vesk/runtime/client',
  '@vesk/types',
  '@vesk/reactivity',
]);

function isRelativeStandalone(spec: string): boolean {
  return spec.startsWith('./') || spec.startsWith('../') || spec.startsWith('/');
}

function isAllowedStandaloneBare(spec: string, options: EmitterOptions = {}): boolean {
  const modules = options.modules || {};
  if (Object.prototype.hasOwnProperty.call(modules, spec)) return true;
  if (STANDALONE_ALLOWED_BARE.has(spec)) return true;
  for (const prefix of STANDALONE_ALLOWED_BARE) if (spec.startsWith(prefix + '/')) return true;
  return false;
}

const SOURCE_EXTENSIONS = ['.ts', '.tsx', '.mts', '.cts', '.js', '.mjs', '.cjs', '.jsx'];

function fileExists(path: string): boolean {
  try { return statSync(path).isFile(); } catch { return false; }
}

function resolveLocalModule(fromFile: string, spec: string): string | null {
  const base = resolve(dirname(fromFile), spec);
  const candidates: string[] = [];
  const ext = extname(base);
  if (ext) {
    candidates.push(base);
    if (ext === '.js') for (const replacement of ['.ts', '.tsx', '.mts', '.cts']) candidates.push(base.slice(0, -3) + replacement);
    else if (ext === '.mjs') candidates.push(base.slice(0, -4) + '.mts');
    else if (ext === '.cjs') candidates.push(base.slice(0, -4) + '.cts');
  } else {
    for (const extension of SOURCE_EXTENSIONS) candidates.push(base + extension);
    for (const extension of SOURCE_EXTENSIONS) candidates.push(join(base, 'index' + extension));
  }
  for (const candidate of candidates) if (fileExists(candidate)) return candidate;
  return null;
}

interface StandaloneModule {
  file: string;
  source: string;
  program: any;
}

function collectStandaloneModules(rootFile: string, options: EmitterOptions = {}): StandaloneModule[] {
  const order: StandaloneModule[] = [];
  const visited = new Set<string>();
  const visiting = new Set<string>();
  const visit = (file: string, fromNode: any = null): void => {
    const abs = resolve(file);
    if (visited.has(abs)) return;
    if (visiting.has(abs)) {
      throw new PhpCompileError('CIRCULAR_IMPORT', `Circular import detected while compiling ${abs} for the PHP target.`, abs, 0, 0);
    }
    visiting.add(abs);
    const source = readFileSync(abs, 'utf-8');
    const program = parse(source, { filename: abs });
    for (const statement of (program.body || []) as any[]) {
      if (!statement || statement.type !== 'ImportDeclaration' || (statement as any).importKind === 'type') continue;
      const spec = String(statement.source?.value ?? '');
      const hasValue = (statement.specifiers || []).some((s: any) => s.type === 'ImportDefaultSpecifier' || s.type === 'ImportNamespaceSpecifier' || s.importKind !== 'type');
      if (!hasValue && (statement.specifiers || []).length > 0) continue;
      if (isRelativeStandalone(spec)) {
        const resolved = resolveLocalModule(abs, spec);
        if (!resolved) throw new PhpCompileError('UNSUPPORTED_IMPORT', `Cannot resolve import "${spec}" for the PHP target.`, abs, statement.loc?.start?.line ?? 0, statement.loc?.start?.column ?? 0);
        visit(resolved, statement);
        continue;
      }
      if (isAllowedStandaloneBare(spec, options)) continue;
      throw new PhpCompileError('UNSUPPORTED_IMPORT', `Import "${spec}" cannot be compiled to PHP. Only local modules, Vesk runtime imports, and plugin-mapped modules are supported in this file.`, abs, statement.loc?.start?.line ?? 0, statement.loc?.start?.column ?? 0);
    }
    visiting.delete(abs);
    visited.add(abs);
    order.push({ file: abs, source, program });
  };
  visit(rootFile);
  return order;
}

function exportedNameOf(statement: any): string | null {
  if (!statement) return null;
  if (statement.type === 'ExportNamedDeclaration') {
    const decl = statement.declaration;
    if (!decl) return null;
    if (decl.type === 'FunctionDeclaration' && decl.id) return decl.id.name;
    if (decl.type === 'VariableDeclaration' && decl.declarations.length === 1 && decl.declarations[0].id?.type === 'Identifier') return decl.declarations[0].id.name;
    return null;
  }
  if (statement.type === 'FunctionDeclaration' && statement.id) return statement.id.name;
  if (statement.type === 'VariableDeclaration' && statement.declarations.length === 1 && statement.declarations[0].id?.type === 'Identifier') return statement.declarations[0].id.name;
  return null;
}

function collectDeclaredNames(statements: any[]): string[] {
  const names: string[] = [];
  const seen = new Set<string>();
  const add = (name: string): void => { if (seen.has(name)) return; seen.add(name); names.push(name); };
  const pat = (pattern: any): void => {
    if (!pattern) return;
    if (pattern.type === 'Identifier') return add(pattern.name);
    if (pattern.type === 'ObjectPattern') {
      for (const prop of pattern.properties || []) {
        if (prop.type === 'RestElement') pat(prop.argument);
        else pat(prop.value?.type === 'AssignmentPattern' ? prop.value.left : prop.value);
      }
      return;
    }
    if (pattern.type === 'ArrayPattern') {
      for (const el of pattern.elements || []) {
        if (!el) continue;
        pat(el.type === 'RestElement' ? el.argument : el.type === 'AssignmentPattern' ? el.left : el);
      }
      return;
    }
    if (pattern.type === 'AssignmentPattern') return pat(pattern.left);
  };
  for (const raw of statements) {
    const stmt = raw && raw.type === 'ExportNamedDeclaration' ? raw.declaration : raw;
    if (!stmt) continue;
    if (stmt.type === 'VariableDeclaration') for (const decl of stmt.declarations || []) pat(decl.id);
    else if (stmt.type === 'FunctionDeclaration' && stmt.id) add(stmt.id.name);
  }
  return names;
}

function visibleStandaloneStatements(body: any[]): any[] {
  return (body || []).filter((s) => s && s.type !== 'ImportDeclaration' && s.type !== 'TSInterfaceDeclaration' && s.type !== 'TSTypeAliasDeclaration');
}

interface StandaloneParts {
  /** PHP statements for top-level declarations (null inits + assignments). */
  declarations: string[];
  /** exportName => `static function(...){...}` closure text. */
  handlers: Record<string, string>;
}

function compileStandaloneParts(file: string, exportPhpNames: Record<string, string>, options: EmitterOptions = {}): StandaloneParts | null {
  const modules = collectStandaloneModules(file, options);
  const modEmitter = new Emitter(file, { modules: options.modules || {} }) as any;
  modEmitter.collectImports(modules);
  const scope = modEmitter.newScope();
  const routeModule = modules[modules.length - 1];
  const dependencyModules = modules.slice(0, -1);
  const declared: string[] = [];
  for (const mod of dependencyModules) declared.push(...collectDeclaredNames(visibleStandaloneStatements(mod.program.body)));
  for (const statement of visibleStandaloneStatements(routeModule.program.body)) declared.push(...collectDeclaredNames([statement]));

  const uniq: string[] = [];
  const seen = new Set<string>();
  for (const name of declared) {
    if (seen.has(name)) continue;
    seen.add(name);
    uniq.push(name);
    modEmitter.bindName(name, scope);
  }
  const declarations: string[] = [];
  for (const name of uniq) declarations.push(`$${sanitizePhpName(name)} = null;`);
  const emitStatements = (body: any[]): void => {
    for (const statement of body) {
      if (!statement) continue;
      if (statement.type === 'ImportDeclaration' || statement.type === 'TSInterfaceDeclaration' || statement.type === 'TSTypeAliasDeclaration') continue;
      let target = statement;
      if (statement.type === 'ExportNamedDeclaration') {
        if (!statement.declaration) continue;
        target = statement.declaration;
      }
      if (target.type === 'ExportDefaultDeclaration') continue;
      const name = exportedNameOf(statement);
      // Keep top-level declarations (especially generated schema) so handlers can
      // reference them at runtime, but avoid duplicating exported handler bodies.
      if (name && Object.prototype.hasOwnProperty.call(exportPhpNames, name)) continue;
      const text = modEmitter.compileStatements([target], scope, '');
      declarations.push(text.endsWith('\n') ? text.slice(0, -1) : text);
    }
  };
  for (const mod of dependencyModules) emitStatements(mod.program.body);
  emitStatements(routeModule.program.body);
  const handlers = new Map<string, string>();
  for (const exportName of Object.keys(exportPhpNames)) {
    let fn: any = null;
    for (const statement of visibleStandaloneStatements(routeModule.program.body)) {
      const name = exportedNameOf(statement);
      if (name !== exportName) continue;
      const decl = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement;
      fn = decl && decl.type === 'FunctionDeclaration' ? decl : (decl?.type === 'VariableDeclaration' ? decl.declarations?.[0]?.init : decl);
      if (fn) break;
    }
    if (!fn) continue;
    const captures = modEmitter.compileCaptures(scope, new Set(), true);
    const local = new Map(scope);
    const prelude: string[] = [];
    const params = modEmitter.emitParamsPublic(fn.params || [], local, prelude);
    const body: string[] = prelude;
    if (fn.body && fn.body.type === 'BlockStatement') body.push(modEmitter.compileStatements(fn.body.body, local, '  '));
    else if (fn.body) body.push(`  return ${modEmitter.compileExpression(fn.body, local)};\n`);
    handlers.set(exportName, `static function(${params.join(', ')})${captures} {\n${body.join('')}}`);
  }
  if (handlers.size === 0) return null;
  return { declarations, handlers: Object.fromEntries(handlers) };
}

function compileStandaloneModule(file: string, exportPhpNames: Record<string, string>, options: EmitterOptions = {}): string | null {
  const parts = compileStandaloneParts(file, exportPhpNames, options);
  if (!parts) return null;
  const handlers = Object.entries(parts.handlers).map(([name, closure]) => `'${name}' => ${closure}`);
  const lines: string[] = [];
  lines.push('<?php');
  lines.push('declare(strict_types=1);');
  lines.push(`// @vesk-generated by @vesk/php-api from ${file}`);
  lines.push('// Do not edit. The TypeScript source is the source of truth.');
  lines.push('');
  if (parts.declarations.length > 0) lines.push(...parts.declarations, '');
  lines.push(`return [${handlers.join(', ')}];`);
  lines.push('');
  return lines.join('\n');
}

function assertStandaloneImportsSupported(program: any, file: string, options: EmitterOptions = {}): void {
  for (const statement of program.body || []) {
    if (!statement || statement.type !== 'ImportDeclaration' || (statement as any).importKind === 'type') continue;
    const spec = String(statement.source?.value ?? '');
    const hasValue = (statement.specifiers || []).some((s: any) =>
      s.type === 'ImportDefaultSpecifier' || s.type === 'ImportNamespaceSpecifier' || s.importKind !== 'type',
    );
    if (!hasValue && (statement.specifiers || []).length > 0) continue;
    if (isRelativeStandalone(spec)) continue;
    if (isAllowedStandaloneBare(spec, options)) continue;
    throw new PhpCompileError(
      'UNSUPPORTED_IMPORT',
      `Import "${spec}" cannot be compiled to PHP. Only local modules, Vesk runtime imports, and plugin-mapped modules are supported in this file.`,
      file,
      statement.loc?.start?.line ?? 0,
      statement.loc?.start?.column ?? 0,
    );
  }
}

/** Compile a middleware chain (ordered `middleware` exports) to PHP. */
export function compilePhpMiddleware(sources: Array<{ file: string; source: string }>, options: EmitterOptions = {}): string | null {
  const closures: string[] = [];
  const declarations: string[] = [];
  const seenDeclarations = new Set<string>();
  for (let i = 0; i < sources.length; i++) {
    const program = parse(sources[i].source, { filename: sources[i].file });
    assertStandaloneImportsSupported(program, sources[i].file, options);
    const phpName = `__vesk_mw_${sanitizePhpName(sources[i].file)}_${i}`;
    const hasLocal = (program.body || []).some((s: any) =>
      s?.type === 'ImportDeclaration' && isRelativeStandalone(String(s.source?.value ?? '')),
    );
    if (hasLocal) {
      // Inline the whole local module graph (same mechanism as _events.ts)
      // so middleware can import helpers/consts instead of being forced to
      // stay self-contained. Declarations are deduped across chain sources.
      const parts = compileStandaloneParts(sources[i].file, { middleware: phpName }, options);
      if (!parts) continue;
      for (const d of parts.declarations) {
        if (seenDeclarations.has(d)) continue;
        seenDeclarations.add(d);
        declarations.push(d);
      }
      const closure = parts.handlers.middleware;
      if (!closure) continue;
      closures.push(closure);
      continue;
    }
    const php = compileStandaloneFunction(program, sources[i].file, 'middleware', phpName, options);
    if (!php) continue;
    const marker = `function ${phpName}`;
    const at = php.indexOf(marker);
    closures.push(at < 0 ? php : `${php.slice(0, at)}static function${php.slice(at + marker.length)}`);
  }
  if (closures.length === 0) return null;
  return [
    '<?php',
    'declare(strict_types=1);',
    '// @vesk-generated middleware chain — do not edit.',
    '',
    ...(declarations.length > 0 ? [...declarations, ''] : []),
    'return [',
    ...closures.map((body) => `${body},`),
    '];',
    '',
  ].join('\n');
}

function sanitizePhpName(value: string): string {
  let out = '';
  for (const ch of value) {
    const ok = (ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9');
    out += ok ? ch : '_';
  }
  return out;
}

/** Compile `_events.ts` exports (`onStart`/`onRequest`/`onStop`/`onError`) to PHP. */
export function compilePhpEvents(file: string, source: string, options: EmitterOptions = {}): string | null {
  const program = parse(source, { filename: file });
  assertStandaloneImportsSupported(program, file, options);
  const hasLocal = (program.body || []).some((s: any) => s?.type === 'ImportDeclaration' && isRelativeStandalone(String(s.source?.value ?? '')));
  if (hasLocal) {
    return compileStandaloneModule(file, {
      onStart: '__vesk_onStart',
      onRequest: '__vesk_onRequest',
      onStop: '__vesk_onStop',
      onError: '__vesk_onError',
    }, options);
  }
  const handlers: Array<[string, string]> = [
    ['onStart', '__vesk_onStart'],
    ['onRequest', '__vesk_onRequest'],
    ['onStop', '__vesk_onStop'],
    ['onError', '__vesk_onError'],
  ];
  const functions: string[] = [];
  const entries: string[] = [];
  for (const [exportName, phpName] of handlers) {
    const php = compileStandaloneFunction(program, file, exportName, phpName, options);
    if (!php) continue;
    functions.push(php);
    entries.push(`'${exportName}' => '${phpName}'`);
  }
  if (entries.length === 0) return null;
  return [
    '<?php',
    'declare(strict_types=1);',
    '// @vesk-generated server events — do not edit.',
    '',
    ...functions,
    `return [${entries.join(', ')}];`,
    '',
  ].join('\n');
}
