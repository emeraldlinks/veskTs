/**
 * PHP emitter unit tests.
 * Run: npx tsx packages/php-api/src/emitter.test.ts
 */
import { parse } from '@vesk/compiler/src/parser';
import { compileModule } from './emitter.js';
import { PhpCompileError } from './errors.js';

let passed = 0;
let failed = 0;
function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(msg);
}
function it(name: string, fn: () => void) {
  try { fn(); passed++; console.log(`  ok ${name}`); }
  catch (e) { failed++; console.log(`  FAIL ${name}\n    ${(e as Error).message}`); }
}

function compile(src: string, deps: { file: string; src: string }[] = []): string {
  const modules = deps.map((d) => ({ file: d.file, program: parse(d.src, { filename: d.file }) }));
  modules.push({ file: 'route.ts', program: parse(src, { filename: 'route.ts' }) });
  return compileModule(modules).php;
}

function expectError(src: string, code: string): PhpCompileError {
  try {
    compile(src);
  } catch (e) {
    if (e instanceof PhpCompileError) {
      assert(e.code === code, `expected code ${code}, got ${e.code}: ${e.message}`);
      return e;
    }
    throw e;
  }
  throw new Error(`expected PhpCompileError ${code}, none thrown`);
}

console.log('\n=== php-api emitter ===');

it('emits handlers, config and module state capture', () => {
  const php = compile(`
    import { VeskResponse } from '@vesk/runtime/server';
    export const config = { csrf: false, maxDuration: 5 };
    const prefix = 'hi';
    export async function GET(req: any) { return VeskResponse.json({ p: prefix }); }
    export function POST(req: any) { return VeskResponse.text('ok'); }
  `);
  assert(php.includes("'handle' =>"), 'dispatcher handle');
  assert(php.includes('VeskResponse'), 'handler uses runtime');
  assert(php.includes("'GET' =>"), 'GET handler');
  assert(php.includes("'POST' =>"), 'POST handler');
  assert(php.includes('export_config'), 'config export');
  assert(php.includes('use ($prefix)'), 'module state captured');
});

it('detects every exported HTTP method', () => {
  const php = compile(`
    export function GET() { return Response.json({}); }
    export function PUT() { return Response.json({}); }
    export function PATCH() { return Response.json({}); }
    export function DELETE() { return Response.json({}); }
    export function HEAD() { return new Response(null); }
    export function OPTIONS() { return new Response(null); }
  `);
  for (const m of ['GET', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']) {
    assert(php.includes(`'${m}' =>`), `missing ${m}`);
  }
});

it('preserves JS logical/truthiness value semantics', () => {
  const php = compile(`
    export function GET(req: any) {
      const q = req.query.q || 'fallback';
      const both = q && req.method;
      if (q) { return Response.json({ q, both }); }
      return Response.json({});
    }
  `);
  assert(php.includes('or_value('), 'or_value helper');
  assert(php.includes('and_value('), 'and_value helper');
  assert(php.includes('truthy('), 'truthy condition');
});

it('maps request access helpers', () => {
  const php = compile(`
    export function POST(req: any) {
      const q = req.query.get('q');
      const p = req.query.q;
      const h = req.headers.get('x-test');
      const c = req.cookies.get('sid');
      const t = req.text();
      const f = req.form();
      const j = req.json();
      return Response.json({ q, p, h, c, t, f, j, m: req.method, u: req.url });
    }
  `);
  assert(php.includes("$req->query"), 'query');
  assert(php.includes("$req->header('x-test')"), 'header accessor');
  assert(php.includes('$req->cookie('), 'cookies');
  assert(php.includes('$req->text()'), 'text body');
  assert(php.includes('$req->form()'), 'form body');
  assert(php.includes('$req->json()'), 'json body');
  assert(php.includes('$req->method'), 'method');
  assert(php.includes('$req->url'), 'url');
});

it('maps response factories and chain methods', () => {
  const php = compile(`
    import { VeskResponse, notFound } from '@vesk/runtime/server';
    export function GET() {
      const a = VeskResponse.json({ ok: true }, { status: 201 });
      const b = Response.html('<p>x</p>');
      const c = VeskResponse.text('t').setStatus(202).cors({ origin: '*' });
      const d = VeskResponse.redirect('/a', 301);
      const e = VeskResponse.json({}).redirect('/b');
      const f = a.getHeader('content-type');
      void a; void b; void c; void d; void e; void f;
      return b;
    }
    export function POST() { notFound('gone'); }
  `);
  assert(php.includes('VeskResponse::json('), 'json factory');
  assert(php.includes('VeskResponse::html('), 'html factory');
  assert(php.includes('VeskResponse::redirect('), 'static redirect');
  assert(php.includes('->setStatus(202)'), 'setStatus chain');
  assert(php.includes('->cors('), 'cors chain');
  assert(php.includes('->redirectTo('), 'instance redirectTo');
  assert(php.includes('->getHeader('), 'getHeader chain');
  assert(php.includes('\\Vesk\\Rt\\throwNotFound('), 'notFound helper');
});

it('emits control flow', () => {
  const php = compile(`
    export function GET(req: any) {
      const items = [1, 2, 3];
      let total = 0;
      for (let i = 0; i < items.length; i++) { total += items[i]; }
      for (const n of items) { total += n; }
      while (total < 100) { total += 10; }
      do { total -= 1; } while (total > 50);
      try { total = Number.parseInt(req.query.n) || total; }
      catch (e) { total = 0; }
      switch (total) {
        case 1: return Response.json({ one: true });
        default: break;
      }
      return Response.json({ total });
    }
  `);
  assert(php.includes('for (;'), 'for loop');
  assert(php.includes('foreach ('), 'for-of loop');
  assert(php.includes('while ('), 'while loop');
  assert(php.includes('do {'), 'do/while loop');
  assert(php.includes('try {'), 'try');
  assert(php.includes('catch ('), 'catch');
  assert(php.includes('switch ('), 'switch');
});

it('emits literals, spread and destructuring', () => {
  const php = compile(`
    export function GET(req: any) {
      const base = { a: 1, b: [2, 3] };
      const merged = { ...base, c: 4 };
      const arr = [0, ...base.b];
      const { a, c, ...others } = merged;
      const [first, ...rest] = arr;
      const t = \`sum=\${a + c}\`;
      return Response.json({ merged, arr, a, c, first, rest, t });
    }
  `);
  assert(php.includes('object_merge('), 'object spread');
  assert(php.includes('array_concat('), 'array spread');
  assert(php.includes('object_rest('), 'object rest');
  assert(php.includes("'sum='"), 'template literal text');
  assert(php.includes('add('), 'addition helper');
});

it('inlines imported modules before the route module', () => {
  const php = compile(
    `
    import { greet } from './helper';
    export function GET() { return Response.json({ m: greet('x') }); }
    `,
    [{ file: 'helper.ts', src: `export function greet(n: string) { return 'hi ' + n; }` }],
  );
  const helperAt = php.indexOf('$greet = function');
  const handleAt = php.indexOf("'handle' =>");
  assert(helperAt >= 0, 'helper closure missing');
  assert(helperAt < handleAt, 'helper must be emitted before handler');
});

it('rejects unsupported constructs with a location', () => {
  const err = expectError(`
    export function GET() {
      const r = /abc/;
      return Response.json({});
    }
  `, 'UNSUPPORTED');
  assert(err.line >= 1, `expected a line number, got ${err.line}`);
});

it('rejects classes and fetch', () => {
  expectError(`class Foo {}\nexport function GET() { return Response.json({}); }`, 'UNSUPPORTED');
  expectError(`export function GET() { return fetch('http://x'); }`, 'UNSUPPORTED');
});

it('parenthesizes new-expression method targets', () => {
  const php = compile(`
    export function GET(req: Request) {
      const short = new URL(req.url).searchParams.get('short');
      return Response.json({ short });
    }
  `);
  assert(php.includes('(new \\Vesk\\Rt\\Url('), 'new-expression receiver is parenthesized');
  assert(!php.includes('new \\Vesk\\Rt\\Url($req->url)->'), 'no unparenthesized new receiver');
});

console.log(`\n=== Results: ${passed} passed, ${failed} failed ===`);
if (failed > 0) process.exit(1);
