/**
 * Route compiler + handler-name tests.
 * Run: npx tsx packages/php-api/src/compiler.test.ts
 */
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { compileRouteFile, phpHandlerName, PhpCompileError } from './compiler.js';
import { compilePhpApi, compilePhpEvents, compilePhpMiddleware } from './index.js';

let passed = 0;
let failed = 0;
function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(msg);
}
function it(name: string, fn: () => void) {
  try { fn(); passed++; console.log(`  ok ${name}`); }
  catch (e) { failed++; console.log(`  FAIL ${name}\n    ${(e as Error).message}`); }
}

function tempApp() {
  const root = mkdtempSync(join(tmpdir(), 'vesk-php-api-'));
  const write = (rel: string, src: string) => {
    const full = join(root, rel);
    mkdirSync(join(full, '..'), { recursive: true });
    writeFileSync(full, src, 'utf-8');
    return full;
  };
  return { root, write };
}

function expectCode(fn: () => unknown, code: string): PhpCompileError {
  try { fn(); }
  catch (e) {
    if (e instanceof PhpCompileError) {
      assert(e.code === code, `expected ${code}, got ${e.code}: ${e.message}`);
      return e;
    }
    throw e;
  }
  throw new Error(`expected PhpCompileError ${code}, none thrown`);
}

console.log('\n=== php-api compiler ===');

it('compiles a route and reports methods/config', () => {
  const { root, write } = tempApp();
  const file = write('api/hello/route.ts', `
    export const config = { csrf: false };
    export function GET() { return Response.json({ ok: true }); }
    export function POST() { return Response.json({ ok: true }); }
  `);
  const out = compileRouteFile(file);
  assert(out.handlers.join(',') === 'GET,POST', `methods: ${out.handlers}`);
  assert(out.hasConfig === true, 'config flag');
  assert(out.php.includes("'handle' =>"), 'handle closure');
  assert(out.dependencies[out.dependencies.length - 1].endsWith('route.ts'), 'route must be last');
  rmSync(root, { recursive: true, force: true });
});

it('inlines local imports dependencies-first', () => {
  const { root, write } = tempApp();
  write('shared/util.ts', `export const value = 41;`);
  write('shared/index.ts', `export function bump(n: number) { return n + 1; }`);
  const file = write('api/x/route.ts', `
    import { value } from '../../shared/util';
    import { bump } from '../../shared';
    export function GET() { return Response.json({ v: bump(value) }); }
  `);
  const out = compileRouteFile(file);
  assert(out.dependencies.length === 3, `expected 3 modules, got ${out.dependencies.length}`);
  assert(out.dependencies[0].endsWith('util.ts'), 'first dep util.ts');
  assert(out.dependencies[1].endsWith('index.ts'), 'second dep index.ts');
  assert(out.dependencies[2].endsWith('route.ts'), 'route last');
  const utilAt = out.php.indexOf("$value = 41");
  assert(utilAt >= 0 && utilAt < out.php.indexOf("'handle' =>"), 'dependency emitted first');
  rmSync(root, { recursive: true, force: true });
});

it('resolves .js specifiers to .ts sources', () => {
  const { root, write } = tempApp();
  write('lib/math.ts', `export function double(n: number) { return n * 2; }`);
  const file = write('api/m/route.ts', `
    import { double } from '../../lib/math.js';
    export function GET() { return Response.json({ v: double(2) }); }
  `);
  const out = compileRouteFile(file);
  assert(out.dependencies[0].endsWith('math.ts'), `resolved ${out.dependencies[0]}`);
  rmSync(root, { recursive: true, force: true });
});

it('allows Vesk runtime bare imports and rejects others', () => {
  const { root, write } = tempApp();
  const ok = write('api/ok/route.ts', `
    import { VeskResponse } from '@vesk/runtime/server';
    export function GET() { return VeskResponse.json({}); }
  `);
  compileRouteFile(ok);
  const bad = write('api/bad/route.ts', `
    import { z } from 'zod';
    export function GET() { return Response.json({}); }
  `);
  expectCode(() => compileRouteFile(bad), 'UNSUPPORTED');
  rmSync(root, { recursive: true, force: true });
});

it('allows plugin-mapped bare imports', () => {
  const { root, write } = tempApp();
  const file = write('api/db/route.ts', `
    import { createORM } from 'slintorm';
    export function GET() {
      const orm = createORM({ driver: 'sqlite' });
      return Response.json({ ok: !!orm });
    }
  `);
  const out = compileRouteFile(file, {
    modules: { 'slintorm': { named: { createORM: '\\\\Slintorm\\\\createORM' } } },
  });
  assert(out.php.includes('\\\\Slintorm\\\\createORM('), 'mapped call in PHP output');
  rmSync(root, { recursive: true, force: true });
});

it('detects circular imports', () => {
  const { root, write } = tempApp();
  write('cycle/a.ts', `import { b } from './b'; export const a = () => b;`);
  write('cycle/b.ts', `import { a } from './a'; export const b = () => a;`);
  const file = write('api/c/route.ts', `import { a } from '../../cycle/a'; export function GET() { return Response.json({ a }); }`);
  expectCode(() => compileRouteFile(file), 'CIRCULAR_IMPORT');
  rmSync(root, { recursive: true, force: true });
});

it('maps route paths to handler filenames', () => {
  assert(phpHandlerName('/api/hello') === 'hello', 'simple');
  assert(phpHandlerName('/api/users/:id') === 'users__id', 'dynamic');
  assert(phpHandlerName('/api/files/[...path]') === 'files_____path_', 'catch-all');
  assert(phpHandlerName('/api') === 'index', 'root api');
  assert(phpHandlerName('/api/a-b_c') === 'a-b_c', 'keeps dash/underscore');
});

it('rejects handler filename collisions', () => {
  const { root, write } = tempApp();
  const a = write('api/a.b/route.ts', `export function GET() { return Response.json({}); }`);
  const b = write('api/a_b/route.ts', `export function GET() { return Response.json({}); }`);
  expectCode(() => compilePhpApi([
    { routePath: '/api/a.b', filePath: a },
    { routePath: '/api/a_b', filePath: b },
  ]), 'HANDLER_NAME_COLLISION');
  rmSync(root, { recursive: true, force: true });
});

it('returns runtime source and compiled handlers', () => {
  const { root, write } = tempApp();
  const file = write('api/ping/route.ts', `export function GET() { return Response.json({ ok: true }); }`);
  const out = compilePhpApi([{ routePath: '/api/ping', filePath: file }]);
  assert(out.runtime.includes('namespace Vesk\\Rt;'), 'runtime namespace');
  assert(out.runtime.includes('class VeskResponse'), 'runtime response');
  assert(out.handlers.length === 1, 'one handler');
  assert(out.handlers[0].name === 'ping', 'handler name');
  assert(out.handlers[0].methods.join(',') === 'GET', 'handler methods');
  rmSync(root, { recursive: true, force: true });
});

it('emits middleware chains as anonymous closures to avoid redeclare collisions', () => {
  const source = `export async function middleware(ctx: any, next: any) { return next(); }`;
  const first = compilePhpMiddleware([{ file: '/app/api/scope/source/middleware.ts', source }]);
  assert(!!first, 'chains compile');
  assert(first.includes('return ['), 'returns callable array');
  assert(first.includes('static function'), 'uses a closure');
  assert(!first.includes('function __vesk_mw_'), 'does not declare a global function');
});

it('inlines local imports and module consts into middleware with local imports', () => {
  const { root, write } = tempApp();
  write('src/helpers.ts', `export const TAG = 'mw';\nexport function note(s: string): string { return TAG + ':' + s; }\n`);
  const mwPath = write('app/middleware.ts', `
import { note } from '../src/helpers';
export async function middleware(ctx: any, next: any) {
  (ctx as any).tag = note('x');
  return next();
}
`);
  try {
    const chain = compilePhpMiddleware([{ file: mwPath, source: readFileSync(mwPath, 'utf8') }]);
    assert(!!chain, 'chain compiles');
    assert(chain!.includes('note'), 'imported helper inlined');
    assert(chain!.includes('TAG'), 'imported const inlined');
    assert(chain!.includes('static function'), 'closure emitted');
    assert(chain!.includes('return ['), 'returns callable array');
    assert(!chain!.includes("'middleware' =>"), 'chain is a bare ordered array, not an export map');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

it('compiles server events with local imports into scoped closures', () => {
  const { root, write } = tempApp();
  write('src/schema/generated.ts', `export const schema = { User: { table: 'users' } };`);
  write('src/register.ts', `export async function registerModels(orm: any) { await orm.defineModel('users', 'User'); }`);
  const source = `
    import ORMManager from 'slintorm';
    import { schema } from '../src/schema/generated';
    import { registerModels } from '../src/register';
    export async function onStart(ctx: any) {
      const runtimeSchema = JSON.parse(JSON.stringify(schema));
      const orm = new ORMManager({ schema: runtimeSchema });
      await registerModels(orm);
      ctx.set('db', orm.DB);
    }
  `;
  const file = write('app/_events.ts', source);
  const php = compilePhpEvents(file, source, {
    modules: { slintorm: { default: '\\\\Slintorm\\\\OrmManager' } },
  }) ?? '';
  assert(php.includes('$schema = null;'), 'local module state emitted');
  assert(php.includes("$registerModels($orm);"), 'local import callable');
  assert(php.includes("'onStart' => static function($ctx) use (&$schema"), 'handler captures module state');
  assert(!php.includes('function __vesk_onStart'), 'handler is a scoped closure');
  rmSync(root, { recursive: true, force: true });
});

it('inlines multiple model definitions with single quotes', () => {
  const { root, write } = tempApp();
  write('src/schema/generated.ts', `export const schema = { User: { table: 'user' }, Post: { table: 'posts' } };`);
  write('src/register.ts', `export async function registerModels(orm: any) {
    await orm.defineModel<User>('user', 'User');
    await orm.defineModel<Post>('posts', 'Post');
  }`);
  const source = `
    import ORMManager from 'slintorm';
    import { schema } from '../src/schema/generated';
    import { registerModels } from '../src/register';
    export async function onStart(ctx: any) {
      const runtimeSchema = JSON.parse(JSON.stringify(schema));
      const orm = new ORMManager({ schema: runtimeSchema });
      await registerModels(orm);
      ctx.set('db', orm.DB);
    }
  `;
  const file = write('app/_events.ts', source);
  const php = compilePhpEvents(file, source, {
    modules: { slintorm: { default: '\\\\Slintorm\\\\OrmManager' } },
  }) ?? '';
  assert(php.includes("$orm->defineModel('user', 'User');"), 'first single-quoted definition');
  assert(php.includes("$orm->defineModel('posts', 'Post');"), 'second single-quoted definition');
  assert(php.includes("'Post' =>"), 'second model schema');
  assert(php.includes("$registerModels($orm);"), 'local registration callable');
  assert(!php.includes('function __vesk_onStart'), 'handler remains a scoped closure');
  rmSync(root, { recursive: true, force: true });
});

console.log(`\n=== Results: ${passed} passed, ${failed} failed ===`);
if (failed > 0) process.exit(1);
