/**
 * Effects must be created while a reactive block is active. This suite pins the
 * build-time failures for positions that are guaranteed to run later:
 * module scope, DOM event handlers, timer/promise/listener callbacks, and
 * on_destroy teardown. It also pins the synchronous positions that MUST keep
 * compiling (body-level effects, effects in .map callbacks, effects created by
 * a helper called during render, effects nested inside another effect).
 *
 * Run with: npx tsx packages/compiler/src/abuse-effect-placement.test.ts
 */
import { parse } from '@vesk/compiler/src/parser';
import { generateIR } from '@vesk/compiler/src/ir-generator';
import { VeskError } from '@vesk/compiler/src/errors';

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    failed++;
    console.log(`  ✗ ${name} — ${(e as Error).message}`);
  }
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
  throw new Error('expected the build to reject this source, but it compiled');
}

function expectAccepted(src: string): void {
  compile(src);
}

test('client: effect in a DOM event handler fails the build', () => {
  const err = expectRejected(`component Page {
    let &[n] = track(0)
    <button onClick={() => { effect(() => { set(n, 1) }) }}>go</button>
  }`);
  if (err.code !== 'V0504') throw new Error(`expected V0504, got ${err.code}`);
  if (!/event handler/.test(err.message)) throw new Error(`missing handler context: ${err.message}`);
  if (err.file !== 'Page.vsk') throw new Error(`expected file Page.vsk, got ${err.file}`);
  if (typeof err.line !== 'number') throw new Error('expected a source line');
});

test('client: effect inside setTimeout fails the build', () => {
  const err = expectRejected(`component Page {
    setTimeout(() => { effect(() => {}) }, 0)
    <p>hi</p>
  }`);
  if (err.code !== 'V0504') throw new Error(`expected V0504, got ${err.code}`);
  if (!/timer|callback|deferred/.test(err.message + err.tip)) throw new Error(`missing timer context: ${err.message}`);
});

test('client: effect inside a promise .then fails the build', () => {
  const err = expectRejected(`component Page {
    fetch('/api').then(() => { effect(() => {}) })
    <p>hi</p>
  }`);
  if (err.code !== 'V0504') throw new Error(`expected V0504, got ${err.code}`);
});

test('client: effect inside on_destroy teardown fails the build', () => {
  const err = expectRejected(`component Page {
    on_destroy(() => { effect(() => {}) })
    <p>hi</p>
  }`);
  if (err.code !== 'V0504') throw new Error(`expected V0504, got ${err.code}`);
});

test('module scope: effect at file top level fails the build', () => {
  const err = expectRejected(`import { effect } from '@vesk/runtime'
effect(() => {})
component Page { <p>hi</p> }`);
  if (err.code !== 'V0504') throw new Error(`expected V0504, got ${err.code}`);
  if (!/module scope/.test(err.message)) throw new Error(`missing module-scope context: ${err.message}`);
});

test('allowed: body-level effect inside the component', () => {
  expectAccepted(`component Page {
    let &[n] = track(0)
    effect(() => { set(n, 1) })
    <p>{n}</p>
  }`);
});

test('allowed: effect in a synchronous .map render callback', () => {
  expectAccepted(`component Page {
    let &[items] = track([1, 2])
    <div>{get(items).map((i) => { effect(() => {}); return <span>{i}</span> })}</div>
  }`);
});

test('allowed: effect created by a helper called during render', () => {
  expectAccepted(`component Page {
    const setup = () => { effect(() => {}) }
    setup()
    <p>hi</p>
  }`);
});

test('allowed: effect nested inside another effect', () => {
  expectAccepted(`component Page {
    effect(() => { effect(() => {}) })
    <p>hi</p>
  }`);
});

test('allowed: timer callback that writes a cell (no effect)', () => {
  expectAccepted(`component Page {
    let &[n] = track(0)
    setTimeout(() => { set(n, 1) }, 0)
    <p>{n}</p>
  }`);
});

test('allowed: function defined at module scope that creates an effect when called later', () => {
  expectAccepted(`import { effect } from '@vesk/runtime'
function setup() { effect(() => {}) }
component Page { setup(); <p>hi</p> }`);
});

console.log(`\nResults: ${passed} passed, ${failed} failed, ${passed + failed} total`);
if (failed > 0) process.exit(1);
