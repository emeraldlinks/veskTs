import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { compileVskCodegen, vskToTsx, generateVskDts } from '@vesk/compiler/src/vsk-tsx';

const expect = (cond: boolean, msg: string) => {
  if (!cond) {
    console.error(`  ✗ ${msg}`);
    process.exitCode = 1;
  }
};

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    passed++;
  } catch (e: any) {
    failed++;
    console.error(`  ✗ ${name}: ${e.message}`);
  }
}

const has = (hay: string, needle: string, msg: string) => {
  if (!hay.includes(needle)) throw new Error(`${msg}\n  expected to contain: ${needle}\n  got: ${hay}`);
};
const notHas = (hay: string, needle: string, msg: string) => {
  if (hay.includes(needle)) throw new Error(`${msg}\n  expected NOT to contain: ${needle}`);
};

const fixture = (name: string) => readFileSync(new URL(`../fixtures/${name}.vsk`, import.meta.url), 'utf-8');

test('statement mode: component → function', () => {
  const tsx = vskToTsx(`component Greeting { <div>Hello World</div> }`);
  has(tsx, 'function Greeting() { <div>Hello World</div> }', 'header transform');
  notHas(tsx, 'component Greeting', 'component keyword removed');
});

test('export component with typed props', () => {
  const tsx = vskToTsx(fixture('with-props'));
  has(tsx, 'function Card(props: { title: string })', 'typed props kept');
});

test('export default component', () => {
  const tsx = vskToTsx(fixture('export-default'));
  has(tsx, 'export default function App', 'default export');
});

test('export named component', () => {
  const tsx = vskToTsx(fixture('export-named'));
  has(tsx, 'export function App', 'named export');
});

test('client island keyword stripped', () => {
  const tsx = vskToTsx(`component Counter(props: { initial: number }) client { <p>{props.initial}</p> }`);
  has(tsx, 'function Counter(props: { initial: number }) {', 'client stripped');
});

test('async component', () => {
  const tsx = vskToTsx(`async component Lazy { <div>hi</div> }`);
  has(tsx, 'async function Lazy() {', 'async function');
});

test('expression mode preserved', () => {
  const src = `component X(props: { a: number }) { return (<div>{props.a}</div>); }`;
  const tsx = vskToTsx(src);
  has(tsx, 'function X(props: { a: number }) { return (<div>{props.a}</div>); }', 'expression body kept');
});

test('track decl rewritten to typed aliases', () => {
  const tsx = vskToTsx(`component C { let &[count, c] = track(0); <p>{count.get()}</p> }`);
  has(tsx, 'const __cell = track(0); let count = __cell.get(); let c: any = count', 'two-name track');
  const single = vskToTsx(`component C { let &[n] = track(5); <p>{n}</p> }`);
  has(single, 'const __cell = track(5); let n = __cell.get()', 'single-name track');
});

test('const track decl absorbs the const keyword (no "const let")', () => {
  const tsx = vskToTsx(`component C { const &[count] = track<number>(10); <p>{count}</p> }`);
  has(tsx, 'let count: number = (track(10) as unknown as number);', 'const keyword absorbed');
  notHas(tsx, 'const let', 'no duplicated keyword');
  notHas(tsx, ';;', 'no doubled semicolon');
});

test('multi-name const track decl keeps a single statement terminator', () => {
  const tsx = vskToTsx(`component C { const &[posts, cell] = track<number[]>([]); <p>{posts}</p> }`);
  has(tsx, 'let posts: number[] = (track([]) as unknown as number[]); let cell: any = posts', 'multi-name rewrite');
  notHas(tsx, 'const let', 'no duplicated keyword');
  notHas(tsx, ';;', 'no doubled semicolon');
});

test('typed track decl keeps annotation', () => {
  const tsx = vskToTsx(`component C { let &[count]: number = track(0); <p>{count}</p> }`);
  has(tsx, 'let count: number = (track(0) as unknown as number);', 'annotation preserved');
});

test('track<T> type arg becomes value annotation', () => {
  const tsx = vskToTsx(`component C { let &[count] = track<number>(0); <p>{count}</p> }`);
  has(tsx, 'let count: number = (track(0) as unknown as number);', 'type arg used');
});

test('untyped track decl falls back to any', () => {
  const tsx = vskToTsx(`component C { let &[count] = track(0); <p>{count}</p> }`);
  has(tsx, 'const __cell = track(0); let count = __cell.get();', 'any fallback');
});

test('style block stripped', () => {
  const tsx = vskToTsx(`component C { <style>.x { color: red }</style> <div class="x">hi</div> }`);
  notHas(tsx, '<style>', 'style block gone');
  has(tsx, '<div class="x">hi</div>', 'jsx kept');
});

test('style region records the exact CSS content start after its opening tag', () => {
  const src = `component C { <style>.x { color: red }</style><div class="x" /> }`;
  const region = compileVskCodegen(src).styleRegions[0];
  expect(region !== undefined, 'style region is recorded');
  if (region) {
    expect(region.contentStart === src.indexOf('.x'), 'contentStart points at CSS, not <style>');
    expect(src.slice(region.contentStart, region.contentStart + region.content.length) === region.content, 'content range matches CSS text');
  }
});

test('key and index clauses survive in scoped LSP TSX with source mappings', () => {
  const src = `component List(props: { items: { id: number }[] }) {
  for (const todo of props.items; key todo.id; index i) {
    <p>{i}{todo.id}</p>
  }
}`;
  const result = compileVskCodegen(src, { typedCells: true });
  has(result.code, 'void (todo.id);', 'key expression is type-checked in loop scope');
  has(result.code, 'const i: number = 0;', 'index binding is available in loop scope');
  const keyStart = src.indexOf('todo.id');
  expect(result.mappings.some((mapping) => mapping.sourceOffsets[0] === keyStart), 'key maps to source');
  const indexStart = src.indexOf('index i') + 'index '.length;
  expect(result.mappings.some((mapping) => mapping.sourceOffsets[0] === indexStart), 'index maps to source');
  expect(result.errors.length === 0, 'custom loop compiles without errors');
  const generated = ts.createSourceFile('generated.tsx', result.code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  expect(generated.parseDiagnostics.length === 0, 'generated TSX parses');
});

test('angle assertions become mapped TSX-safe as assertions in both body modes', () => {
  const sources = [
    `component Statement(props: { value: unknown }) {
  const value = <number>props.value;
  <p>{value}</p>
}`,
    `component Expression(props: { value: unknown }) {
  return <p>{(<number>props.value)}</p>;
}`,
  ];
  for (const source of sources) {
    const result = compileVskCodegen(source, { typedCells: true });
    has(result.code, 'props.value as number', 'assertion converted to TSX-safe syntax');
    const assertionStart = source.indexOf('<number>');
    expect(result.mappings.some((mapping) => mapping.sourceOffsets[0] === assertionStart + '<number>'.length), 'expression maps to source');
    expect(result.mappings.some((mapping) => mapping.sourceOffsets[0] === assertionStart + 1), 'type maps to source');
    const generated = ts.createSourceFile('generated.tsx', result.code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    expect(generated.parseDiagnostics.length === 0, 'rewritten TSX parses');
    expect(result.errors.length === 0, 'source compiles');
  }
});

test('Head ambient injected when used in a module', () => {
  const tsx = vskToTsx(`import { track } from '@vesk/runtime'\ncomponent C { <Head><title>T</title></Head> <div>hi</div> }`);
  has(tsx, 'declare const Head: (props: { children?: Component }) => Component;', 'Head ambient');
});

test('no Head ambient for script files (global ambient covers it)', () => {
  const tsx = vskToTsx(`component C { <Head><title>T</title></Head> <div>hi</div> }`);
  notHas(tsx, 'declare const Head', 'no per-file ambient');
});

test('runtime imports and top-level code untouched', () => {
  const tsx = vskToTsx(`import { createContext } from '@vesk/runtime';\nexport async function load() { return { props: {} } }\ncomponent C { <div>hi</div> }`);
  has(tsx, `import { createContext } from '@vesk/runtime';`, 'import kept');
  has(tsx, `export async function load() { return { props: {} } }`, 'top-level fn kept');
});

test('vsk import kept', () => {
  const tsx = vskToTsx(`import { Helper } from './helper.vsk';\ncomponent C { <Helper base={5} /> }`);
  has(tsx, `import { Helper } from './helper.vsk';`, 'vsk import kept');
  has(tsx, `<Helper base={5} />`, 'jsx call kept');
});

// ---------------- d.ts ----------------

test('dts: typed single props param', () => {
  const dts = generateVskDts(`export component Card(props: { title: string }) { <div class="card">{props.title}</div> }`);
  has(dts, 'export type CardProps = { title: string };', 'props alias');
  has(dts, 'export declare function Card(props: CardProps & { children?: Component }): Component;', 'card signature');
});

test('dts: positional params synthesized', () => {
  const dts = generateVskDts(`export component Greeting(name: string, age: number) { <p>{name} {age}</p> }`);
  has(dts, 'export type GreetingProps = { "name": string; "age": number };', 'synthesized object type');
});

test('dts: untyped props → any', () => {
  const dts = generateVskDts(fixture('simple'));
  has(dts, 'export type AppProps = any;', 'any props');
  has(dts, 'export declare function App(props: any): Component;', 'app signature');
  has(dts, `import { Button } from './Button.vsk';`, 'imported component kept');
});

test('dts: default export', () => {
  const dts = generateVskDts(fixture('export-default'));
  has(dts, 'export default function App(props: any): Component;', 'default function');
});

test('dts: interface declarations included', () => {
  const dts = generateVskDts(`interface Post { title: string }\nexport component Feed(props: { posts: Post[] }) { <p>x</p> }`);
  has(dts, 'interface Post { title: string }', 'interface slice');
  has(dts, 'export type FeedProps = { posts: Post[] };', 'props alias');
});

test('dts: named and aliased type re-exports kept', () => {
  const dts = generateVskDts(`type Foo = { a: string }\ntype Bar = number\nexport { Foo, Bar as Renamed };\nexport type { Bar };`);
  has(dts, 'type Foo = { a: string }', 'local type kept');
  has(dts, 'type Bar = number', 'second local type kept');
  has(dts, 'export { Foo, Bar as Renamed }', 'named/aliased specifiers kept');
  has(dts, 'export type { Bar }', 'export type specifier kept');
});

test('dts: export * statements kept', () => {
  const dts = generateVskDts(`export * from './shared';\nexport component App { <p>x</p> }`);
  has(dts, `export * from './shared';`, 'export all kept');
});

test('dts: a local component self re-export is not duplicated', () => {
  const dts = generateVskDts(`export component Foo { <p>x</p> }\nexport { Foo };`);
  has(dts, 'export declare function Foo(props: any): Component;', 'component signature');
  notHas(dts, 'export { Foo }', 'no duplicate re-export');
});

test('dts: collision with user Props type inlines instead', () => {
  const dts = generateVskDts(`type AppProps = { custom: boolean }\nexport component App(props: { label: string }) { <p>x</p> }`);
  has(dts, 'type AppProps = { custom: boolean }', 'user type kept');
  notHas(dts, 'export type AppProps', 'no duplicate alias');
  has(dts, 'export declare function App(props: { label: string } & { children?: Component }): Component;', 'inlined type');
});

test('dts: css imports filtered, js imports kept', () => {
  const dts = generateVskDts(`import './global.css';\nimport { Helper } from './helper.vsk';\nexport component App { <p>x</p> }`);
  notHas(dts, 'global.css', 'css import dropped');
  has(dts, `import { Helper } from './helper.vsk';`, 'vsk import kept');
});

test('dts: destructured params type from annotation', () => {
  const dts = generateVskDts(`interface Props { name: string }\nexport component Foo({ name, age }: Props) { <p>{name}</p> }`);
  has(dts, 'export type FooProps = Props;', 'annotation type used');
});

test('commented-out code is stripped for tsc (issue #1/#2)', () => {
  const out = vskToTsx(`import { track } from '@vesk/runtime'

component Home(props: { count: number }) {
	const &[n] = track(0)
	//const bad: number = "not a number"
	<div>
		//<span class="old">OLD</span>
		<span>{props.count}</span>
		//{props.count + 100}
	</div>
}
`);
  has(out, 'props.count', 'live binding survives');
  notHas(out, 'not a number', 'commented-out declaration stripped');
  notHas(out, 'count + 100', 'commented-out expression stripped');
  notHas(out, 'OLD', 'commented-out JSX stripped');
});

test('block comments are stripped for tsc (issue #1/#2)', () => {
  const out = vskToTsx(`component Home(props: { count: number }) {
	/* const bad: number = "not a number" */
	<div>
		/* <span class="old">OLD</span> */
		<span>{props.count}</span>
		/* {props.count + 100} */
	</div>
}
`);
  has(out, 'props.count', 'live binding survives');
  notHas(out, 'not a number', 'commented-out declaration stripped');
  notHas(out, 'count + 100', 'commented-out expression stripped');
  notHas(out, 'OLD', 'commented-out JSX stripped');
});

console.log(`\n==================================================`);
console.log(`Results: ${passed} passed, ${failed} failed, ${passed + failed} total`);
console.log(`${failed === 0 ? 'All tests passed!' : 'Some tests failed!'}`);
process.exit(failed > 0 ? 1 : 0);
