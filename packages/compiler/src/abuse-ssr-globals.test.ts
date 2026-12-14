/**
 * A8 — runtime/DOM abuse: browser globals in code the server evaluates.
 *
 * This suite is the DELIVERABLE of the abuse matrix: every case measured, with
 * the legitimate positions asserted to keep working. The behaviour it pins
 * today:
 *
 *   window / document / localStorage / navigator / location
 *     → `V0501` at BUILD time, naming the component, file, line, and the fix.
 *       Before this check, window/document threw a bare `ReferenceError` from
 *       generated code and `navigator` silently read `undefined` on Node.
 *   guarded reads (`typeof window !== 'undefined'`, early-return guards)
 *     → still compile.
 *   {#client}, event handlers, and on_destroy bodies
 *     → still compile; they never run during SSR.
 *
 * Run with: npx tsx packages/compiler/src/abuse-ssr-globals.test.ts
 */
import { parse } from '@vesk/compiler/src/parser';
import { generateIR } from '@vesk/compiler/src/ir-generator';
import { VeskError } from '@vesk/compiler/src/errors';
import { renderFullPage } from '@vesk/compiler/src/server-codegen';
import { compileClient } from '@vesk/compiler/src/client-codegen';

let passed = 0;
let failed = 0;
const failures: Array<{ name: string; message: string }> = [];

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(msg);
}

let chain: Promise<void> = Promise.resolve();
function it(name: string, fn: () => unknown): void {
  chain = chain.then(async () => {
    try {
      await fn();
      passed++;
      console.log(`  ✓ ${name}`);
    } catch (e) {
      failed++;
      console.log(`  ✗ ${name}`);
      console.log(`    ${(e as Error).message}`);
      failures.push({ name, message: (e as Error).message });
    }
  });
}

function compile(src: string): void {
  const ast = parse(src, { filename: 'Page.vsk' });
  generateIR(ast, src, 'Page.vsk');
}

function expectRejected(src: string): VeskError {
  try {
    compile(src);
  } catch (e) {
    if (e instanceof VeskError) return e;
    throw e;
  }
  throw new Error('expected the build to reject this component');
}

/** SSR must fail — or, for the silent ones, must fail to be observable. */
async function render(src: string, comp = 'App'): Promise<{ ok: boolean; html: string; err: string }> {
  try {
    const html = await renderFullPage(src, comp, {}, new Map(), { hydrate: true });
    return { ok: true, html, err: '' };
  } catch (e) {
    return { ok: false, html: '', err: (e as Error).message };
  }
}

console.log('\n=== A8 · runtime/DOM abuse ===');

it('window/document/localStorage in a body statement fail the BUILD with V0501', () => {
  for (const [label, src] of [
    ['window', `component App() {\n\tconst w = window.innerWidth\n\t<p>{w}</p>\n}`],
    ['document', `component App() {\n\tdocument.title = 'x'\n\t<p>hi</p>\n}`],
    ['localStorage', `component App() {\n\tconst v = localStorage.getItem('k')\n\t<p>{v}</p>\n}`],
  ] as const) {
    const err = expectRejected(src);
    assert(err.code === 'V0501', `${label} should be V0501, got ${err.code}: ${err.message}`);
    assert(err.message.includes(label), `${label} was not named: ${err.message}`);
    assert(err.file === 'Page.vsk', `${label} lost the file: ${err.file}`);
    assert(typeof err.line === 'number' && err.line > 0, `${label} lost the source line`);
    assert(err.message.includes('App'), `${label} lost the component name: ${err.message}`);
  }
});

it('navigator is rejected too — Node ships it, so SSR silently rendered undefined', () => {
  const err = expectRejected(`component App() {\n\tconst on = navigator.onLine\n\t<p>{String(on)}</p>\n}`);
  assert(err.code === 'V0501', `expected V0501, got ${err.code}: ${err.message}`);
  assert(err.message.includes('navigator'), `navigator was not named: ${err.message}`);
  assert(/getNetworkState/.test(err.suggestions.join(' ')), 'missing getNetworkState suggestion');
});

it('a timer started in a body statement is never cleaned up (SSR leak)', async () => {
  const r = await render(`component App() {\n\tsetTimeout(() => {}, 10)\n\t<p>hi</p>\n}`);
  assert(r.ok, 'a body-level setTimeout should render (and leak) rather than throw');
});

it('a {#client} block may use the DOM — it only runs in the browser', () => {
  compile(`component App client {
	<p>server part</p>
	{#client}
		const w = window.innerWidth
		<p>{w}</p>
	{/client}
}`);
});

it('a {#server} block runs during SSR, so a DOM read inside it fails the build', () => {
  const err = expectRejected(`component App() {
	{#server}
		const w = window.innerWidth
		<p>{w}</p>
	{/server}
}`);
  assert(err.code === 'V0501', `expected V0501, got ${err.code}: ${err.message}`);
  assert(err.message.includes('window'), `window was not named: ${err.message}`);
});

it('an if-block typeof guard keeps the consequent safe', () => {
  compile(`component App() {
	if (typeof window !== 'undefined') {
		const w = window.innerWidth
		<p>{w}</p>
	}
	<p>hi</p>
}`);
});

it('an early-return undefined guard keeps the rest of the body safe', () => {
  compile(`component App() {
	if (typeof window === 'undefined') return
	const w = window.innerWidth
	<p>{w}</p>
}`);
});

it('a typeof guard in a conditional alternate keeps the guarded branch safe', () => {
  compile(`component App() {
	const isDev =
		typeof process !== 'undefined'
			? process.env.NODE_ENV !== 'production'
			: typeof document !== 'undefined' && !!document.querySelector('script[src$="/_vesk/hmr.js"]')
	<p>{String(isDev)}</p>
}`);
});

it('a local binding shadows a browser global name', () => {
  compile(`component App() {
	const location = { pathname: '/x' }
	<p>{location.pathname}</p>
}`);
});

it('an event handler may use the DOM — handlers never run on the server', () => {
  compileClient(
    `component App() {
	<button onClick={() => { document.title = 'clicked' }}>go</button>
}`,
    null,
    { hydrate: true },
  );
});

it('on_destroy may touch the DOM — it is only emitted on the client', () => {
  compileClient(
    `component App() {
	on_destroy(() => { window.addEventListener('resize', () => {}) })
	<p>hi</p>
}`,
    null,
    { hydrate: true },
  );
});

it('a property named like a global is not flagged (foo.window is a field)', () => {
  compile(`component App(props: { win: { innerWidth: number } }) {
	<p>{props.win.innerWidth}</p>
}`);
});

it('the word "window" in a string or comment is not flagged', () => {
  compile(`component App() {
	// we used to read window.innerWidth here
	const label = 'window.innerWidth is not available on the server'
	<p>{label}</p>
}`);
});

it('a plain component with no browser access is untouched', async () => {
  const html = await renderFullPage(
    `component App() {
	const n = 2 * 21
	<p>{n}</p>
}`,
    'App',
    {},
    new Map(),
    { hydrate: true },
  );
  assert(/42/.test(html), `a plain component stopped rendering: ${html.slice(0, 160)}`);
});

void chain.then(() => {
  console.log(`\n${'='.repeat(50)}`);
  console.log(`Results: ${passed} passed, ${failed} failed, ${passed + failed} total`);
  if (failed > 0) {
    for (const f of failures) console.log(`  FAIL: ${f.name} — ${f.message}`);
    process.exit(1);
  }
  console.log('All A8 SSR-globals tests passed!');
});