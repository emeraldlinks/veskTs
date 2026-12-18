/**
 * Route-file compiler for the PHP backend.
 *
 * Reads a Vesk `api/route.ts`, parses it with the same acorn+TypeScript parser
 * the Vesk compiler uses, inlines local relative imports (dependencies first),
 * and hands the ordered module list to the AST emitter. Bare imports other than
 * the Vesk runtime are rejected with a source location — there is no PHP
 * equivalent to guess at.
 */
import { readFileSync, existsSync, statSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { parse } from '@vesk/compiler/src/parser';
import { PhpCompileError, unsupported } from './errors.js';
import { compileModule, type HttpMethod, type ModuleSource } from './emitter.js';
import type { PhpModuleMap } from '@vesk/types';

const SOURCE_EXTENSIONS = ['.ts', '.tsx', '.mts', '.cts', '.js', '.mjs', '.cjs', '.jsx'];

/**
 * Bare specifiers that map onto the PHP runtime. The emitter already rewrites
 * the names they introduce (`VeskResponse`, `notFound`, `redirect`, …), so the
 * import statement itself is simply dropped.
 */
const ALLOWED_BARE = new Set([
  '@vesk/runtime',
  '@vesk/runtime/server',
  '@vesk/runtime/client',
  '@vesk/types',
  '@vesk/reactivity',
]);

export interface CompileOptions {
  /** Bare imports a Vesk plugin maps onto native PHP symbols. */
  modules?: PhpModuleMap;
}

export interface CompiledRoute {
  /** Generated PHP source for the handler file. */
  php: string;
  /** HTTP methods the route exports. */
  handlers: HttpMethod[];
  /** Whether the route exports a `config` object. */
  hasConfig: boolean;
  /** Absolute paths of every module that was inlined, route file last. */
  dependencies: string[];
}

function isRelativeSpecifier(spec: string): boolean {
  return spec.startsWith('./') || spec.startsWith('../') || spec.startsWith('/');
}

function isAllowedBare(spec: string, modules?: PhpModuleMap): boolean {
  if (modules && Object.prototype.hasOwnProperty.call(modules, spec)) return true;
  if (ALLOWED_BARE.has(spec)) return true;
  for (const prefix of ALLOWED_BARE) {
    if (spec.startsWith(prefix + '/')) return true;
  }
  return false;
}

function fileExists(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

/**
 * Resolve a local import specifier to an on-disk source file.
 *
 * Handles extensionless imports, `/index` directories, and the TypeScript
 * ESM convention of importing `./x.js` while the file on disk is `./x.ts`.
 */
function resolveLocalModule(fromFile: string, spec: string): string | null {
  const base = resolve(dirname(fromFile), spec);
  const candidates: string[] = [];
  const ext = extname(base);
  if (ext) {
    candidates.push(base);
    if (ext === '.js') {
      for (const replacement of ['.ts', '.tsx', '.mts', '.cts']) {
        candidates.push(base.slice(0, -3) + replacement);
      }
    } else if (ext === '.mjs') {
      candidates.push(base.slice(0, -4) + '.mts');
    } else if (ext === '.cjs') {
      candidates.push(base.slice(0, -4) + '.cts');
    }
  } else {
    for (const extension of SOURCE_EXTENSIONS) candidates.push(base + extension);
    for (const extension of SOURCE_EXTENSIONS) candidates.push(join(base, 'index' + extension));
  }
  for (const candidate of candidates) {
    if (fileExists(candidate)) return candidate;
  }
  return null;
}

interface CollectedModule {
  file: string;
  source: string;
  program: any;
}

interface ImportRef {
  spec: string;
  node: any;
}

function localImports(program: any): ImportRef[] {
  const refs: ImportRef[] = [];
  for (const statement of program.body) {
    if (!statement || statement.type !== 'ImportDeclaration') continue;
    // `import type { X }` and `import { type X }` carry no runtime value.
    if (statement.importKind === 'type') continue;
    const valueSpecifiers = (statement.specifiers || []).some(
      (s: any) => s.type !== 'ImportDefaultSpecifier' && s.type !== 'ImportNamespaceSpecifier' && s.importKind !== 'type',
    );
    const hasDefaultOrNamespace = (statement.specifiers || []).some(
      (s: any) => s.type === 'ImportDefaultSpecifier' || s.type === 'ImportNamespaceSpecifier',
    );
    if (!valueSpecifiers && !hasDefaultOrNamespace && (statement.specifiers || []).length > 0) continue;
    refs.push({ spec: statement.source.value, node: statement });
  }
  return refs;
}

const EMPTY_IMPORT_NAMES = new Set([
  // Runtime/server helpers the emitter implements directly.
  'VeskRequest', 'VeskResponse', 'ServerResponse', 'Request', 'Response',
  'notFound', 'redirect', 'useParams', 'cookies', 'headers', 'signCookie',
  'withValidation', 'cors', 'getServerContext', 'setServerContext',
]);

export function collectModules(routeFile: string, options: CompileOptions = {}): CollectedModule[] {
  const absoluteRoute = resolve(routeFile);
  const order: CollectedModule[] = [];
  const visited = new Set<string>();
  const visiting = new Set<string>();

  const visit = (file: string): void => {
    if (visited.has(file)) return;
    if (visiting.has(file)) {
      throw new PhpCompileError(
        'CIRCULAR_IMPORT',
        `Circular import detected while compiling ${file} for the PHP target. Break the cycle or split the shared module.`,
        file,
        0,
        0,
      );
    }
    visiting.add(file);
    const source = readFileSync(file, 'utf-8');
    const program = parse(source, { filename: file });
    for (const ref of localImports(program)) {
      if (isRelativeSpecifier(ref.spec)) {
        const resolved = resolveLocalModule(file, ref.spec);
        if (!resolved) throw unsupported(`Cannot resolve import "${ref.spec}" for the PHP target.`, file, ref.node);
        visit(resolved);
        continue;
      }
      if (isAllowedBare(ref.spec, options.modules)) continue;
      throw unsupported(
        `Import "${ref.spec}" cannot be compiled to PHP. Only local modules and the Vesk runtime (` +
          `"@vesk/runtime", "@vesk/runtime/server") are supported. Move the logic into a local module or a PHP helper.`,
        file,
        ref.node,
      );
    }
    visiting.delete(file);
    visited.add(file);
    order.push({ file, source, program });
  };

  visit(absoluteRoute);
  return order;
}

/**
 * Compile a single `api/route.ts` (and everything it imports locally) to a PHP
 * handler file. Throws `PhpCompileError` for constructs PHP cannot represent.
 */
export function compileRouteFile(routeFile: string, options: CompileOptions = {}): CompiledRoute {
  const modules = collectModules(routeFile, options);
  const sources: ModuleSource[] = modules.map((mod) => ({ file: mod.file, program: mod.program }));
  const compiled = compileModule(sources, { modules: options.modules });
  return {
    php: compiled.php,
    handlers: compiled.handlers,
    hasConfig: compiled.hasConfig,
    dependencies: modules.map((mod) => mod.file),
  };
}

/**
 * Map a route path (`/api/echo/:msg`, `/api/posts`, `/api`) to the basename of
 * its PHP handler file. This mirrors the derivation the PHP bootstrap performs
 * from the manifest path, so both sides agree without a second lookup table.
 */
export function phpHandlerName(routePath: string): string {
  let path = routePath;
  if (path === '/api' || path.startsWith('/api/')) path = path.slice(4);
  while (path.startsWith('/')) path = path.slice(1);
  while (path.endsWith('/')) path = path.slice(0, -1);
  let out = '';
  for (let i = 0; i < path.length; i++) {
    const code = path.charCodeAt(i);
    const isAlphaNum = (code >= 48 && code <= 57) || (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
    const ch = path[i];
    out += isAlphaNum || ch === '_' || ch === '-' ? ch : '_';
  }
  return out.length === 0 ? 'index' : out;
}

export { PhpCompileError };
export type { HttpMethod, ModuleSource };
