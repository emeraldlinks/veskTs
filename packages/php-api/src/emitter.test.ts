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

function compile(src: string, deps: { file: string; src: string }[] = [], options: { modules?: Record<string, { default?: string; named?: Record<string, string>; namespace?: Record<string, string> }> } = {}): string {
  const modules = deps.map((d) => ({ file: d.file, program: parse(d.src, { filename: d.file }) }));
  modules.push({ file: 'route.ts', program: parse(src, { filename: 'route.ts' }) });
  return compileModule(modules, options).php;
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

it('rejects classes', () => {
  expectError(`class Foo {}\nexport function GET() { return Response.json({}); }`, 'UNSUPPORTED');
});

it('maps fetch to the synchronous HTTP helper', () => {
  const php = compile(`
    export async function GET() {
      const res = await fetch('https://example.com', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      return Response.json({ ok: res.ok, status: res.status, body: await res.json() });
    }
  `);
  assert(php.includes('\\Vesk\\Rt\\fetch_request('), 'fetch maps to helper');
  assert(php.includes('->json()'), 'response body stays an instance call');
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

it('maps plugin bare imports onto PHP symbols', () => {
  const modules = {
    'slintorm': {
      named: {
        createORM: '\\Slintorm\\createORM',
        db: '\\Slintorm\\db',
      },
      default: '\\Slintorm\\OrmManager',
    },
  };
  const php = compile(`
    import ORMManager, { createORM, db } from 'slintorm';
    export function GET() {
      const orm = createORM({ driver: 'sqlite' });
      const manager = new ORMManager({ driver: 'sqlite' });
      return Response.json({ ok: db(orm), manager });
    }
  `, [], { modules });
  assert(php.includes('\\Slintorm\\createORM('), 'named function mapping');
  assert(php.includes('new \\Slintorm\\OrmManager('), 'default class mapping');
  assert(php.includes('\\Slintorm\\db('), 'second named mapping');
});

it('maps namespace imports and mapped constructors', () => {
  const modules = {
    'slintorm': {
      namespace: {
        ORMManager: '\\Slintorm\\OrmManager',
        createORM: '\\Slintorm\\createORM',
      },
    },
  };
  const php = compile(`
    import * as orm from 'slintorm';
    export function GET() {
      const manager = new orm.ORMManager({ driver: 'sqlite' });
      const instance = orm.createORM({ driver: 'sqlite' });
      return Response.json({ manager, instance });
    }
  `, [], { modules });
  assert(php.includes('new \\Slintorm\\OrmManager('), 'namespace new mapping');
  assert(php.includes('\\Slintorm\\createORM('), 'namespace call mapping');
});

it('prefers plugin instance methods over same-named array helpers', () => {
  const modules = { 'slintorm': { default: '\\Slintorm\\OrmManager' } };
  const php = compile(`
    import ORMManager from 'slintorm';
    export function GET() {
      const orm = new ORMManager();
      const found = orm.DB.User.find(1);
      const listed = orm.DB.User.where('id', 1).get();
      const first = [1, 2].find((v) => v === 2);
      return Response.json({ found, listed, first });
    }
  `, [], { modules });
  assert(php.includes('->find(1)'), 'plugin model find must call the instance method');
  assert(php.includes('->get()'), 'plugin query get must call the instance method');
  assert(php.includes('find_value('), 'array find must still use the array helper');
});

it('maps Date construction and accessors', () => {
  const php = compile(`
    export function GET() {
      const now = new Date();
      const epoch = new Date(0);
      return Response.json({ iso: now.toISOString(), ms: epoch.getTime(), year: epoch.getUTCFullYear(), value: Date.now() });
    }
  `);
  assert(php.includes('date_from_ms(\\Vesk\\Rt\\now_ms())'), 'new Date() maps to the RT-prefixed date helper');
  assert(php.includes('date_toISOString('), 'toISOString maps to helper');
  assert(php.includes('date_getTime('), 'getTime maps to helper');
  assert(php.includes('date_getUTCFullYear('), 'getUTCFullYear maps to helper');
});

it('captures outer variables in nested closures', () => {
  const modules = { 'slintorm': { default: '\\Slintorm\\OrmManager' } };
  const php = compile(`
    import ORMManager from 'slintorm';
    export async function GET() {
      const orm = new ORMManager();
      const row = await orm.transaction(async () => {
        return await orm.DB.User.create({ name: 'Ada' });
      });
      return Response.json(row);
    }
  `, [], { modules });
  assert(php.includes('function () use ($orm)'), 'closure must capture outer orm');
  assert(php.includes('$orm->transaction'), 'outer call uses orm');
});

it('rejects unknown names from a mapped module', () => {
  const err = (() => {
    try {
      compile(`
        import { missing } from 'slintorm';
        export function GET() { return Response.json({}); }
      `, [], { modules: { 'slintorm': { named: {} } } });
    } catch (e) { return e as PhpCompileError; }
    return null;
  })();
  assert(err instanceof PhpCompileError, 'expected PhpCompileError');
  assert(err.message.includes('missing'), `message: ${err.message}`);
});

it('compiles browser globals inside nested closures to a runtime stub', () => {
  const out = compile(`
export async function GET(req: any) {
  const go = async (e: Event) => { window.location.assign('/'); };
  return go;
}
`);
  assert(out.includes('browser_missing'), 'window inside a handler compiles to the stub');
});

it('still rejects browser globals at module top level', () => {
  let err: unknown = null;
  try {
    compile(`export const x = window.location;`);
  } catch (e) { err = e; }
  assert(err instanceof PhpCompileError, 'top-level window must fail');
  assert((err as PhpCompileError).message.includes('not available'), `message: ${(err as PhpCompileError).message}`);
});

it('compiles typeof on browser globals to the undefined literal', () => {
  const out = compile(`
export async function GET(req: any) {
  const go = async () => { if (typeof window !== 'undefined') { window.location.reload(); } };
  return go;
}
`);
  assert(out.includes("'undefined'"), 'typeof window guard');
  assert(out.includes('browser_missing'), 'direct use still stubbed');
});

it('gives TS optional parameters without defaults a null default in PHP', () => {
  const out = compile(`
export async function GET(req: any) {
  const writeAudit = async (a: number, b: number, details?: Record<string, unknown>) => { return details; };
  return writeAudit(1, 2);
}
`);
  assert(/\$details = null/.test(out), `optional param must default to null: ${out}`);
  assert(!/function \(\$a, \$b, \$details\)/.test(out), 'param must not stay required');
});

it('keeps explicit parameter defaults', () => {
  const out = compile(`
export async function GET(req: any) {
  const f = async (a: number, details: Record<string, unknown> = { ok: true }) => { return details; };
  return f(1);
}
`);
  assert(out.includes('$details ='), 'explicit default must be emitted');
  assert(!/\$details = null/.test(out), 'explicit default must not be replaced by null');
});

it('compiles argument-less new Date() with the namespaced now_ms fallback', () => {
  const out = compile(`
export async function GET(req: any) {
  const now = new Date();
  return { now };
}
`);
  assert(out.includes('date_from_ms(\\Vesk\\Rt\\now_ms())'), `no-arg Date must use the RT-prefixed fallback: ${out}`);
});

it('compiles browser timers to no-op stubs instead of failing SSR', () => {
  // A named helper using setTimeout used to hard-fail the whole page's SSR
  // compilation ("not supported in synchronous PHP handlers") even though
  // the code is dead weight during SSR.
  const out = compile(`
export async function GET(req: any) {
  const nudge = () => { setTimeout(() => {}, 300); };
  nudge();
  return { ok: true };
}
`);
  assert(out.includes('browser_timer'), 'setTimeout compiles to the stub');
  assert(!out.includes('not supported'), 'no hard failure');
});

it('compiles clearTimeout/clearInterval to no-op stubs', () => {
  const out = compile(`
export async function GET(req: any) {
  const t = setInterval(() => {}, 100);
  clearInterval(t);
  return { ok: true };
}
`);
  assert(out.includes('browser_timer_clear'), 'clearInterval compiles to the stub');
});

it('stubs unsupported constructors inside nested closures', () => {
  // `new URLSearchParams(...)` / `new IntersectionObserver(...)` in client-only
  // code used to hard-fail the whole route's SSR compilation even though the
  // code is dead weight during SSR.
  const out = compile(`
export async function GET(req: any) {
  const read = () => { const sp = new URLSearchParams('a=1'); return sp; };
  return read();
}
`);
  assert(out.includes('browser_missing'), 'new URLSearchParams inside a closure compiles to the stub');
  assert(!out.includes('not supported'), 'no hard failure');
});

it('stubs observer constructors inside nested closures', () => {
  const out = compile(`
export async function GET(req: any) {
  const watch = () => { const io = new IntersectionObserver(() => {}, {}); return io; };
  return watch();
}
`);
  assert(out.includes('browser_missing'), 'new IntersectionObserver inside a closure compiles to the stub');
  assert(!out.includes('not supported'), 'no hard failure');
});

it('still rejects unsupported constructors at module top level', () => {
  let err: unknown = null;
  try {
    compile(`export const x = new URLSearchParams('a=1');`);
  } catch (e) { err = e; }
  assert(err instanceof PhpCompileError, 'top-level new URLSearchParams must fail');
  assert((err as PhpCompileError).message.includes('not supported'), `message: ${(err as PhpCompileError).message}`);
});

it('compiles client-side router hooks to server-side runtime helpers', () => {
  // These used to fall through to an undefined `$usePathname(...)` variable-function
  // call that fataled the route during PHP SSR. They now map to runtime helpers
  // that return the current request's values (value hooks) or no-op (actions).
  const out = compile(`
export async function GET(req: any) {
  const pathname = usePathname();
  const navigate = useNavigate();
  const router = useRouter();
  const sp = useSearchParams();
  useLoadingIndicator();
  return { pathname, navigate, router, sp };
}
`);
  assert(out.includes('vesk_usePathname'), 'usePathname → runtime helper');
  assert(out.includes('vesk_useNavigate'), 'useNavigate → runtime helper');
  assert(out.includes('vesk_useRouter'), 'useRouter → runtime helper');
  assert(out.includes('vesk_useSearchParams'), 'useSearchParams → runtime helper');
  assert(out.includes('vesk_useLoadingIndicator'), 'useLoadingIndicator → runtime helper');
  assert(!out.includes('not supported'), 'no hard failure');
});

console.log(`\n=== Results: ${passed} passed, ${failed} failed ===`);
if (failed > 0) process.exit(1);
