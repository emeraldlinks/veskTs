/**
 * Foreign-framework syntax and unsupported JSX positions.
 *
 * These are the hallucinations AI agents bring from React/Vue/Svelte/Angular.
 * Before these checks most of them compiled, then failed during SSR or shipped
 * a client chunk the browser could not parse. Every rejection names the user's
 * file/line and the Vesk replacement.
 *
 * Run with: npx tsx packages/compiler/src/foreign-syntax.test.ts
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
    console.log(`  ✗ ${name}`);
    console.log(`    ${(e as Error).message}`);
  }
}

function compile(src: string, filename = 'Page.vsk'): void {
  const ast = parse(src, { filename });
  generateIR(ast, src, filename);
}

function expectRejected(src: string, code?: string, pattern?: RegExp): VeskError {
  let error: VeskError | null = null;
  try {
    compile(src);
  } catch (e) {
    if (!(e instanceof VeskError)) throw e;
    error = e;
  }
  if (!error) throw new Error('expected the build to reject this source');
  if (code && error.code !== code) throw new Error(`expected ${code}, got ${error.code}: ${error.message}`);
  if (pattern && !pattern.test(`${error.message} ${error.suggestions.join(' ')}`)) {
    throw new Error(`message did not match ${pattern}: ${error.message}`);
  }
  return error;
}

function expectAccepted(src: string): void {
  compile(src);
}

console.log('\n=== Foreign APIs ===');

for (const [name, call] of [
  ['useState', 'const [n, setN] = useState(0)'],
  ['useEffect', 'useEffect(() => {})'],
  ['useMemo', 'const n = useMemo(() => 1, [])'],
  ['useRef', 'const r = useRef(null)'],
  ['useContext', 'const c = useContext(Ctx)'],
] as const) {
  test(`${name} in a body statement is rejected`, () => {
    const err = expectRejected(`component App() {\n\t${call}\n\t<p>hi</p>\n}`, 'V0505');
    if (!err.message.includes(name)) throw new Error(`did not name ${name}: ${err.message}`);
    if (err.file !== 'Page.vsk' || typeof err.line !== 'number') throw new Error('missing file/line');
  });
}

test('React hooks in expression mode are rejected too', () => {
  expectRejected(`component App() {\n\tconst n = useState(0)\n\treturn <p>{n}</p>\n}`, 'V0505');
});

test('batch() is rejected with the flushSync alternative', () => {
  expectRejected(`component App() {\n\tbatch(() => {})\n\t<p>hi</p>\n}`, 'V0505', /flushSync/);
});

test('React namespace access is rejected', () => {
  expectRejected(`component App() {\n\tconst n = React.useState(0)\n\t<p>{n}</p>\n}`, 'V0505', /React/);
});

test('Vue primitives are rejected', () => {
  for (const call of ['const n = ref(0)', 'const n = computed(() => 1)', 'onMounted(() => {})']) {
    expectRejected(`component App() {\n\t${call}\n\t<p>hi</p>\n}`, 'V0505');
  }
});

test('Svelte runes and lifecycle are rejected', () => {
  for (const call of ['const n = $state(0)', 'const n = $derived(1)', '$effect(() => {})', 'onMount(() => {})']) {
    expectRejected(`component App() {\n\t${call}\n\t<p>hi</p>\n}`, 'V0505');
  }
});

test('a $: reactive label is rejected', () => {
  expectRejected(`component App() {\n\tlet count = 0\n\t$: doubled = count * 2\n\t<p>{doubled}</p>\n}`, 'V0505', /\$:/);
});

test('framework imports are rejected, but type-only imports are allowed', () => {
  expectRejected(`import { useState } from 'react'\ncomponent App() {\n\t<p>hi</p>\n}`, 'V0505', /react/);
  expectRejected(`import { ref } from 'vue'\ncomponent App() {\n\t<p>hi</p>\n}`, 'V0505', /vue/);
  expectRejected(`import { useRouter } from 'next/navigation'\ncomponent App() {\n\t<p>hi</p>\n}`, 'V0505', /next/);
  expectAccepted(`import type { ReactNode } from 'react'\ncomponent App(props: { children?: ReactNode }) {\n\t<p>hi</p>\n}`);
});

test('getServerSideProps is rejected with the load() alternative', () => {
  expectRejected(
    `export const getServerSideProps = async () => ({ props: {} })\ncomponent App() {\n\t<p>hi</p>\n}`,
    'V0505',
    /load/,
  );
});

test('a local binding shadows a foreign name', () => {
  expectAccepted(`component App() {\n\tconst useState = () => 1\n\tconst n = useState()\n\t<p>{n}</p>\n}`);
  expectAccepted(`component App() {\n\tconst ref = (n: number) => n\n\tconst n = ref(1)\n\t<p>{n}</p>\n}`);
});

test('real Vesk runtime calls keep compiling', () => {
  expectAccepted(`component App() {
	const &[n, cell] = track(0)
	const doubled = derived(() => n * 2)
	effect(() => { window.innerWidth })
	on_destroy(() => { window.removeEventListener('resize', () => {}) })
	<p>{doubled}{cell}</p>
}`);
});

console.log('\n=== Foreign JSX attributes ===');

for (const [name, attr] of [
  ['className', 'className="box"'],
  ['htmlFor', 'htmlFor="email"'],
  ['v-if', 'v-if={false}'],
  ['v-for', 'v-for={item in items}'],
] as const) {
  test(`${name} on an intrinsic element is rejected`, () => {
    expectRejected(`component App() {\n\t<div ${attr}>hi</div>\n}`, 'V0505', new RegExp(name.replace('-', '\\-')));
  });
}

test('on:click and bind:value are rejected', () => {
  expectRejected(`component App() {\n\t<button on:click={() => {}}>go</button>\n}`, 'V0505', /onClick/);
  expectRejected(`component App() {\n\t<input bind:value={name} />\n}`, 'V0505', /bindValue/);
});

test('dangerouslySetInnerHTML is rejected', () => {
  expectRejected(
    `component App() {\n\t<div dangerouslySetInnerHTML={{ __html: '<b>x</b>' }} />\n}`,
    'V0505',
    /Md|escapes/,
  );
});

test('React-only default props are rejected', () => {
  expectRejected(`component App() {\n\t<input defaultValue="x" />\n}`, 'V0505', /bindValue/);
});

test('real JSX attributes and component props keep compiling', () => {
  expectAccepted(`component Box(props: { className?: string }) {\n\t<div class={props.className}>{props.children}</div>\n}`);
  expectAccepted(`component App() {
	<label for="email">Email</label>
	<input id="email" onInput={() => {}} style={{ color: 'red' }} />
	<Box className="box">hi</Box>
}`);
});

console.log('\n=== TrackDecl misuse ===');

for (const [label, body] of [
  ['second binding called', 'const &[x, setX] = track(0)\n\tsetX(1)'],
  ['plain destructured second binding called', 'const [x, setX] = track(0)\n\tsetX(1)'],
] as const) {
  test(`${label} is rejected as a cell call`, () => {
    expectRejected(`component App() {\n\t${body}\n\t<p>hi</p>\n}`, 'V0502', /cell|set\(/);
  });
}

test('a value read through .value is rejected (statement and expression mode)', () => {
  expectRejected(`component App() {\n\tconst &[count] = track(0)\n\t<p>{count.value}</p>\n}`, 'V0502', /unwrapped/);
  expectRejected(`component App() {\n\tconst &[count] = track(0)\n\treturn <p>{count.value}</p>\n}`, 'V0502', /unwrapped/);
});

test('a raw cell keeps .value and .set working', () => {
  expectAccepted(`component App() {\n\tconst cell = track(0)\n\t<p>{cell.value}</p>\n}`);
  expectAccepted(`component App() {\n\tconst &[x, cell] = track(0)\n\tcell.set(1)\n\t<p>{x}</p>\n}`);
});

test('a nested binding with the same name is not mistaken for the cell', () => {
  expectAccepted(`component App() {
	const &[x, cell] = track(0)
	const run = (cell: (n: number) => void) => { cell(1) }
	<p>{x}</p>
}`);
});

test('calling the cell half in an event handler (onClick or onclick) stays valid', () => {
  expectAccepted(`component App() {
	const &[count, setCount] = track(0)
	<button onClick={() => setCount(count + 1)}>{count}</button>
}`);
  expectAccepted(`component App() {
	const &[count, setCount] = track(0)
	<button onclick={() => setCount(count + 1)}>{count}</button>
}`);
});

console.log('\n=== Unsupported JSX positions ===');

test('JSX in assignment/object/array/call argument is rejected', () => {
  const cases = [
    'const el = <p/>',
    'const obj = { node: <p/> }',
    'const list = [<p/>]',
    'foo(<p/>)',
    'const el = cond ? <p/> : <b/>',
  ];
  for (const body of cases) {
    expectRejected(`component App() {\n\t${body}\n\t<p>hi</p>\n}`, 'V0506', /JSX/);
  }
});

test('JSX in a returned object/array/call is rejected', () => {
  for (const body of ['return { node: <p/> }', 'return [<p/>]', 'return foo(<p/>)']) {
    expectRejected(`component App() {\n\t${body}\n}`, 'V0506', /JSX/);
  }
});

test('rendered JSX positions keep working', () => {
  expectAccepted(`component App() {\n\tconst el = 1\n\t<p>{el}</p>\n}`);
  expectAccepted(`component App() {\n\treturn <p>hi</p>\n}`);
  expectAccepted(`component App() {\n\tif (true) { <p>hi</p> }\n}`);
  expectAccepted(`component App() {\n\tconst items = [1]\n\treturn <ul>{items.map((i) => <li>{i}</li>)}</ul>\n}`);
  expectAccepted(`component App() {\n\treturn <p>{cond ? <b>a</b> : <i>b</i>}</p>\n}`);
});

test('expression-mode ternary JSX is lowered, not rejected', () => {
  expectAccepted(`component Child {\n\treturn <span>child</span>\n}\ncomponent App() {\n\tconst &[show] = track(true)\n\treturn show ? <Child/> : null\n}`);
});

console.log('\n=== Parser hints ===');

for (const [label, src, pattern] of [
  ['Vue @event', `component App() {\n\t<button @click={() => {}}>go</button>\n}`, /Vue event/],
  ['Vue :bound', `component App() {\n\t<div :class="box">hi</div>\n}`, /Vue binding|:prop/],
  ['Angular *ngIf', `component App() {\n\t<div *ngIf="show">hi</div>\n}`, /Angular/],
  ['Svelte block', `component App() {\n\t{#if show}\n\t<p>hi</p>\n\t{/if}\n}`, /Svelte block/],
  ['Svelte raw HTML', `component App() {\n\t{@html '<b>x</b>'}\n}`, /scaped|Md/],
  ['Astro frontmatter', `---\nconst x = 1\n---\ncomponent App() {\n\t<p>hi</p>\n}`, /Astro/],
] as const) {
  test(`${label} gets a targeted V0505`, () => {
    expectRejected(src, 'V0505', pattern as RegExp);
  });
}

test('let &count gets the TrackDecl syntax message', () => {
  const err = expectRejected(`component App() {\n\tlet &count = track(0)\n\t<p>{count}</p>\n}`, 'V0505', /TrackDecl|ampersand/);
  if (err.file !== 'Page.vsk') throw new Error('missing file');
});

console.log(`\n${'='.repeat(50)}`);
console.log(`Results: ${passed} passed, ${failed} failed, ${passed + failed} total`);
if (failed > 0) process.exit(1);
else console.log('All foreign-syntax tests passed!');
