/**
 * @vesk/php-api — compile Vesk `api/route.ts` handlers to native PHP.
 *
 * The adapter calls `compilePhpApi` during a `--target php` build and writes
 * the returned artefacts into the deployment directory. Consumers can also use
 * `compileRouteFile` directly for tooling and tests.
 */
import { compileRouteFile, phpHandlerName, PhpCompileError, type CompiledRoute, type CompileOptions, type HttpMethod } from './compiler.js';
import { compileStandaloneFunction, type EmitterOptions } from './emitter.js';
import { PHP_API_RUNTIME } from './runtime.js';
import { parse } from '@vesk/compiler/src/parser';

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

/** Compile a middleware chain (ordered `middleware` exports) to PHP. */
export function compilePhpMiddleware(sources: Array<{ file: string; source: string }>): string | null {
  const closures: string[] = [];
  for (let i = 0; i < sources.length; i++) {
    const program = parse(sources[i].source, { filename: sources[i].file });
    const phpName = `__vesk_mw_${sanitizePhpName(sources[i].file)}_${i}`;
    const php = compileStandaloneFunction(program, sources[i].file, 'middleware', phpName);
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
