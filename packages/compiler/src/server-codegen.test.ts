/**
 * Server Codegen Tests — Phase 2
 *
 * Run with: node --experimental-vm-modules packages/compiler/src/server-codegen.test.js
 */
import { render, renderPage, irNodeToJS, compileFile, renderFullPage, renderPageStream, setVskHydrate, setVskMarkerless, precompileFile, hydratePrecompile } from '@vesk/compiler/src/server-codegen';
import { ModuleRegistry } from '@vesk/compiler/src/module-imports';
import { mergeHeadHtml } from '@vesk/compiler/src/server-codegen';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { compileClient } from '@vesk/compiler/src/client-codegen';
import { parse } from '@vesk/compiler/src/parser';
import { generateIR } from '@vesk/compiler/src/ir-generator';
import {
	StaticNode, TextNode, DynamicBinding, OpaqueDynamicRegion,
	MapRegion, WhileLoop, SwitchBlock, TryCatch, ForLoop,
	RuntimeStatement, TrackDecl, ComponentCall, Expression,
} from '@vesk/compiler/src/ir';
import { irToJSON, irFromJSON } from '@vesk/compiler/src/precompile-runtime';

let passed = 0;
let failed = 0;
let asyncChain: Promise<void> = Promise.resolve();

function describe(name, fn) { console.log(`\n${name}`); fn(); }
function it(name, fn) {
	if (fn.constructor.name === 'AsyncFunction') {
		asyncChain = asyncChain.then(async () => {
			try {
				await fn();
				passed++;
				console.log(`  ✓ ${name}`);
			} catch (e) {
				failed++;
				console.log(`  ✗ ${name}`);
				console.log(`    ${e.message}`);
			}
		});
		return;
	}
	try { fn(); passed++; console.log(`  ✓ ${name}`); }
	catch (e) { failed++; console.log(`  ✗ ${name}`); console.log(`    ${e.message}`); }
}

function expect(value) {
	return {
		toBe(expected) { if (value !== expected) throw new Error(`Expected ${JSON.stringify(expected)}, got ${JSON.stringify(value)}`); },
		toContain(sub) { if (!String(value).includes(sub)) throw new Error(`Expected to contain ${JSON.stringify(sub)} in ${JSON.stringify(value)}`); },
		toBeTruthy() { if (!value) throw new Error(`Expected truthy, got ${JSON.stringify(value)}`); },
		toHaveLength(n) { if (value.length !== n) throw new Error(`Expected length ${n}, got ${value.length}`); },
		toBeInstanceOf(cls) { if (!(value instanceof cls)) throw new Error(`Expected instance of ${cls.name}`); },
		get not() {
			return {
				toBe(expected) { if (value === expected) throw new Error(`Expected NOT ${JSON.stringify(expected)}`); },
				toContain(sub) { if (String(value).includes(sub)) throw new Error(`Expected NOT to contain ${JSON.stringify(sub)}`); },
			};
		},
	};
}

// ============================================================
// Static HTML Rendering
// ============================================================
describe('Static HTML Rendering', () => {
	it('renders a simple div', () => {
		expect(render('component App { return <div>Hello</div>; }', 'App')).toBe('<div>Hello</div>');
	});
	it('renders nested elements', () => {
		expect(render('component App { return <div><span>Hi</span></div>; }', 'App')).toBe('<div><span>Hi</span></div>');
	});
	it('renders attributes', () => {
		expect(render('component App { return <div class="c" id="i">X</div>; }', 'App')).toBe('<div class="c" id="i">X</div>');
	});
	it('renders dynamic attributes exactly once', () => {
		expect(render('component App(props: { c: string }) { return <div class={props.c}>x</div>; }', 'App', { c: 'red' })).toBe('<div class="red">x</div>');
	});
	it('renders template-literal dynamic attributes once', () => {
		expect(render('component App(props: { c: string }) { return <div class={`bg-${props.c}`}>x</div>; }', 'App', { c: 'red' })).toBe('<div class="bg-red">x</div>');
	});
	it('mixes static and dynamic attributes without duplication', () => {
		expect(render('component App(props: { id: string }) { return <div class="a" id={props.id}>x</div>; }', 'App', { id: 'i1' })).toBe('<div class="a" id="i1">x</div>');
	});
	it('renders dynamic attributes once in statement mode', () => {
		const html = render(`
			component App(props: { c: string }) {
				<div class={props.c} data-n="1">x</div>
			}
		`, 'App', { c: 'blue' });
		expect(html).toContain('class="blue"');
		expect(html).toContain('data-n="1"');
		expect(html.match(/class=/g) || []).toHaveLength(1);
		expect(html.match(/data-n=/g) || []).toHaveLength(1);
	});
	it('renders self-closing HTML tags', () => {
		expect(render('component App { return <br />; }', 'App')).toBe('<br />');
	});
	it('renders boolean attributes', () => {
		expect(render('component App { return <input disabled />; }', 'App')).toBe('<input disabled />');
	});
	it('renders deeply nested structure', () => {
		const html = render(`
			component App {
				return (<div><header><nav><a href="/">Home</a></nav></header></div>);
			}
		`, 'App');
		expect(html).toContain('<header>');
		expect(html).toContain('<nav>');
	});
});

// ============================================================
// Loop control flow (continue / break) in SSR
// ============================================================
describe('SSR loop control flow', () => {
	it('guard continue skips the matching item in a JSX for-of', () => {
		const html = render(`
			component App(props: { items: number[] }) {
				<ul>
					for (const it of props.items) {
						if (it === 2) continue
						<li>{it}</li>
					}
				</ul>
			}
		`, 'App', { items: [1, 2, 3] });
		expect(html).toBe('<ul><li>1</li><li>3</li></ul>');
	});
	it('guard break stops the loop in a JSX for-of', () => {
		const html = render(`
			component App(props: { items: number[] }) {
				<ul>
					for (const it of props.items) {
						if (it === 3) break
						<li>{it}</li>
					}
				</ul>
			}
		`, 'App', { items: [1, 2, 3, 4] });
		expect(html).toBe('<ul><li>1</li><li>2</li></ul>');
	});
	it('guard continue in a no-JSX computation loop accumulates correctly', () => {
		const html = render(`
			component App(props: { items: (number | null)[] }) {
				let total = 0
				for (const it of props.items) {
					if (it === null) continue
					total = total + it
				}
				<div>{total}</div>
			}
		`, 'App', { items: [1, null, 2, null, 3] });
		expect(html).toBe('<div>6</div>');
	});
	it('track decls after a guard return still render their current value', () => {
		const html = render(`
			component App(props: { items: string[] }) {
				if (!props.items.length) return <p>empty</p>
				let &[first] = track(props.items[0])
				first = props.items[props.items.length - 1]
				<div>{first}</div>
			}
		`, 'App', { items: ['a', 'b', 'c'] });
		expect(html).toBe('<div>c</div>');
	});
	it('guard return falls through to the empty branch', () => {
		const html = render(`
			component App(props: { items: string[] }) {
				if (!props.items.length) return <p>empty</p>
				let &[first] = track(props.items[0])
				<div>{first}</div>
			}
		`, 'App', { items: [] });
		expect(html).toBe('<p>empty</p>');
	});
});

// ============================================================
// Dynamic Expression Rendering
// ============================================================
describe('Dynamic Expression Rendering', () => {
	it('renders text interpolation', () => {
		expect(render(
			'component App(props: { name: string }) { return <div>Hello, {props.name}!</div>; }',
			'App', { name: 'World' }
		)).toBe('<div>Hello, World!</div>');
	});
	it('renders number interpolation', () => {
		expect(render(
			'component App(props: { count: number }) { return <div>{props.count}</div>; }',
			'App', { count: 42 }
		)).toBe('<div>42</div>');
	});
	it('renders null as empty', () => {
		expect(render(
			'component App(props: { v: any }) { return <div>{props.v}</div>; }',
			'App', { v: null }
		)).toBe('<div></div>');
	});
	it('escapes HTML in dynamic content', () => {
		const html = render(
			'component App(props: { text: string }) { return <div>{props.text}</div>; }',
			'App', { text: '<script>alert("xss")</script>' }
		);
		expect(html).toContain('&lt;script&gt;');
		expect(html).not.toContain('<script>');
	});
	it('re-escapes entity-decoded static text (regression: raw &lt;style&gt; broke the document parse)', () => {
		const html = render(
			'component App { return <p><code>&lt;style&gt;</code> hoisting</p>; }',
			'App'
		);
		expect(html).toContain('&lt;style&gt;');
		expect(html).not.toContain('<p><code><style>');
	});
	it('re-escapes entity-decoded static text in statement mode', () => {
		const html = render(`
			component App {
				<p>
					<code>&lt;script&gt;</code> hoisting
				</p>
			}
		`, 'App');
		expect(html).toContain('&lt;script&gt;');
		expect(html).not.toContain('<p><code><script>');
	});
	it('re-escapes ampersand in static text', () => {
		const html = render(
			'component App { return <span>&amp; has no hooks</span>; }',
			'App'
		);
		expect(html).toContain('&amp; has no hooks');
		expect(html).not.toContain('& has no hooks');
	});
	it('renders property access', () => {
		expect(render(
			'component App(props: { u: { n: string } }) { return <div>{props.u.n}</div>; }',
			'App', { u: { n: 'Alice' } }
		)).toBe('<div>Alice</div>');
	});
	it('renders arithmetic', () => {
		expect(render(
			'component App(props: { x: number }) { return <div>{props.x * 2}</div>; }',
			'App', { x: 5 }
		)).toBe('<div>10</div>');
	});
});

// ============================================================
// Conditional Rendering
// ============================================================
describe('Conditional Rendering', () => {
	it('renders && true', () => {
		expect(render(
			'component App(props: { s: boolean }) { return <div>{props.s && <span>Y</span>}</div>; }',
			'App', { s: true }
		)).toBe('<div><span>Y</span></div>');
	});
	it('renders && false', () => {
		expect(render(
			'component App(props: { s: boolean }) { return <div>{props.s && <span>Y</span>}</div>; }',
			'App', { s: false }
		)).toBe('<div></div>');
	});
	it('renders ternary true', () => {
		expect(render(
			'component App(props: { a: boolean }) { return <div>{props.a ? <span>On</span> : <span>Off</span>}</div>; }',
			'App', { a: true }
		)).toBe('<div><span>On</span></div>');
	});
	it('renders ternary false', () => {
		expect(render(
			'component App(props: { a: boolean }) { return <div>{props.a ? <span>On</span> : <span>Off</span>}</div>; }',
			'App', { a: false }
		)).toBe('<div><span>Off</span></div>');
	});
	it('renders guard clause (fired)', () => {
		expect(render(`
			component App(props: { loading: boolean; data: string }) {
				if (props.loading) return <div>Loading...</div>;
				return <div>{props.data}</div>;
			}
		`, 'App', { loading: true, data: '' })).toBe('<div>Loading...</div>');
	});
	it('renders guard clause (not fired)', () => {
		expect(render(`
			component App(props: { loading: boolean; data: string }) {
				if (props.loading) return <div>Loading...</div>;
				return <div>{props.data}</div>;
			}
		`, 'App', { loading: false, data: 'Hello' })).toBe('<div>Hello</div>');
	});
	it('renders multiple guard clauses', () => {
		expect(render(`
			component App(props: { l: boolean; e: string | null; d: string }) {
				if (props.l) return <div>L</div>;
				if (props.e) return <div>E:{props.e}</div>;
				return <div>{props.d}</div>;
			}
		`, 'App', { l: false, e: 'err', d: '' })).toBe('<div>E:err</div>');
	});
	it('renders guard then main return', () => {
		expect(render(`
			component App(props: { l: boolean; e: string | null; d: string }) {
				if (props.l) return <div>L</div>;
				if (props.e) return <div>E:{props.e}</div>;
				return <div>{props.d}</div>;
			}
		`, 'App', { l: false, e: null, d: 'OK' })).toBe('<div>OK</div>');
	});
});

// ============================================================
// List Rendering (.map)
// ============================================================
describe('List Rendering (.map)', () => {
	it('renders a mapped list', () => {
		expect(render(`
			component App(props: { items: string[] }) {
				return (<ul>{props.items.map((item) => (<li>{item}</li>))}</ul>);
			}
		`, 'App', { items: ['A', 'B', 'C'] })).toBe('<ul><li>A</li><li>B</li><li>C</li></ul>');
	});
	it('renders empty list', () => {
		expect(render(`
			component App(props: { items: string[] }) {
				return (<ul>{props.items.map((item) => (<li>{item}</li>))}</ul>);
			}
		`, 'App', { items: [] })).toBe('<ul></ul>');
	});
	it('renders list with complex items', () => {
		const html = render(`
			component App(props: { users: { name: string; age: number }[] }) {
				return (<div>{props.users.map((u) => (<div key={u.name}><span>{u.name}</span><span>{u.age}</span></div>))}</div>);
			}
		`, 'App', { users: [{ name: 'A', age: 30 }, { name: 'B', age: 25 }] });
		expect(html).toContain('<span>A</span>');
		expect(html).toContain('<span>30</span>');
		expect(html).toContain('<span>B</span>');
	});
});

// ============================================================
// Child Component Rendering
// ============================================================
describe('Child Component Rendering', () => {
	it('renders a child component', () => {
		expect(render(`
			component Greet(props: { name: string }) { return <span>Hi {props.name}</span>; }
			component App { return <div><Greet name="World" /></div>; }
		`, 'App')).toBe('<div><span>Hi World</span></div>');
	});
	it('renders multiple child components', () => {
		expect(render(`
			component Li(props: { t: string }) { return <li>{props.t}</li>; }
			component App { return <ul><Li t="A" /><Li t="B" /><Li t="C" /></ul>; }
		`, 'App')).toBe('<ul><li>A</li><li>B</li><li>C</li></ul>');
	});
	it('renders nested child components', () => {
		expect(render(`
			component Inner(props: { v: string }) { return <span>{props.v}</span>; }
			component Outer(props: { l: string }) { return <div><Inner v={props.l} /></div>; }
			component App { return <Outer l="test" />; }
		`, 'App')).toBe('<div><span>test</span></div>');
	});
	it('renders child with expression prop', () => {
		expect(render(`
			component D(props: { text: string }) { return <p>{props.text}</p>; }
			component App(props: { msg: string }) { return <D text={props.msg} />; }
		`, 'App', { msg: 'Hi!' })).toBe('<p>Hi!</p>');
	});
});

// ============================================================
// Full §2.4 Example (server variant)
// ============================================================
describe('Full §2.4 Example', () => {
	it('renders with data', () => {
		const html = render(`
			component TodoList(props: { todos: string[] }) {
				if (props.todos.length === 0) return <div class="empty">No todos</div>;
				return (
					<div class="todo-list">
						<h2>Todos</h2>
						{props.todos.map((todo) => (<div class="todo-item">{todo}</div>))}
					</div>
				);
			}
		`, 'TodoList', { todos: ['Milk', 'Dog'] });
		expect(html).toContain('class="todo-list"');
		expect(html).toContain('<h2>Todos</h2>');
		expect(html).toContain('<div class="todo-item">Milk</div>');
		expect(html).toContain('<div class="todo-item">Dog</div>');
	});
	it('renders guard clause for empty', () => {
		expect(render(`
			component TodoList(props: { todos: string[] }) {
				if (props.todos.length === 0) return <div class="empty">No todos</div>;
				return <div class="todo-list">Has todos</div>;
			}
		`, 'TodoList', { todos: [] })).toBe('<div class="empty">No todos</div>');
	});
});

// ============================================================
// Statement Mode Server Rendering
// ============================================================
describe('Statement Mode Server Rendering', () => {
	it('renders bare JSX as statement', () => {
		expect(render(`
			component App {
				<div>Hello</div>
			}
		`, 'App')).toBe('<div>Hello</div>');
	});
	it('renders self-closing JSX as statement', () => {
		expect(render(`
			component App {
				<br />
			}
		`, 'App')).toBe('<br />');
	});
	it('renders multiple sibling elements', () => {
		expect(render(`
			component App {
				<h1>Title</h1>
				<p>Body</p>
			}
		`, 'App')).toBe('<h1>Title</h1><p>Body</p>');
	});
	it('renders expression container at body level', () => {
		expect(render(`
			component App(props: { msg: string }) {
				<p>{props.msg}</p>
			}
		`, 'App', { msg: 'Hi' })).toBe('<p>Hi</p>');
	});
	it('renders nested elements in statement mode', () => {
		expect(render(`
			component App {
				<div><span>Nested</span></div>
			}
		`, 'App')).toBe('<div><span>Nested</span></div>');
	});
	it('renders attributes in statement mode', () => {
		expect(render(`
			component App {
				<div class="c" id="i">X</div>
			}
		`, 'App')).toBe('<div class="c" id="i">X</div>');
	});
	it('renders track declarations alongside bare JSX', () => {
		expect(render(`
			component App {
				let &[Header] = track(Header);
				<div>Body</div>
			}
		`, 'App')).toBe('<div>Body</div>');
	});
	it('renders child components in statement mode', () => {
		expect(render(`
			component Inner(props: { v: string }) { return <span>{props.v}</span>; }
			component App {
				<Inner v="test" />
			}
		`, 'App')).toBe('<span>test</span>');
	});
	it('renders if at body level (true)', () => {
		expect(render(`
			component App(props: { s: boolean }) {
				if (props.s) { <div>Show</div> }
			}
		`, 'App', { s: true })).toBe('<div>Show</div>');
	});
	it('renders if at body level (false)', () => {
		expect(render(`
			component App(props: { s: boolean }) {
				if (props.s) { <div>Show</div> }
			}
		`, 'App', { s: false })).toBe('');
	});
	it('renders if/else at body level', () => {
		expect(render(`
			component App(props: { s: boolean }) {
				if (props.s) { <div>On</div> } else { <div>Off</div> }
			}
		`, 'App', { s: true })).toBe('<div>On</div>');
		expect(render(`
			component App(props: { s: boolean }) {
				if (props.s) { <div>On</div> } else { <div>Off</div> }
			}
		`, 'App', { s: false })).toBe('<div>Off</div>');
	});
  	it('renders for-of at body level', () => {
 		const html = render(`
 			component App(props: { items: string[] }) {
 				for (const item of props.items) { <div>{item}</div> }
 			}
 		`, 'App', { items: ['A', 'B', 'C'] });
 		expect(html).toBe('<div>A</div><div>B</div><div>C</div>');
 	});
 	it('for-of emits a const-declared loop variable', () => {
 		const src = `
 			component App(props: { items: string[] }) {
 				for (const item in props.items) { <div>{item}</div> }
 			}
 		`;
 		const ir = generateIR(parse(src), src);
 		function findLoop(nodes: any[]): ForLoop | null {
 			for (const n of nodes) {
 				if (n instanceof ForLoop) return n;
 				for (const key of ['body', 'bodyTemplate', 'children', 'alternateNodes']) {
 					if (Array.isArray((n as any)[key])) {
 						const r = findLoop((n as any)[key]);
 						if (r) return r;
 					}
 				}
 			}
 			return null;
 		}
 		const loop = findLoop(ir.components[0].body);
 		expect(loop).toBeTruthy();
 		const code = irNodeToJS(loop as any, new Map());
 		expect(code).toContain('for (const item of ');
 		expect(code).not.toContain('for (item of ');
 	});
	it('renders keyed for-of with #empty state (items present)', () => {
		const html = render(`
			component App(props: { todos: { id: number, text: string }[] }) {
				for (const todo of props.todos; key todo.id) {
					<li>{todo.text}</li>
				}
				#empty {
					<li>No todos yet</li>
				}
			}
		`, 'App', { todos: [{ id: 1, text: 'A' }, { id: 2, text: 'B' }] });
		expect(html).toBe('<li>A</li><li>B</li>');
	});
	it('renders keyed for-of with #empty state (empty list)', () => {
		const html = render(`
			component App(props: { todos: { id: number, text: string }[] }) {
				for (const todo of props.todos; key todo.id) {
					<li>{todo.text}</li>
				}
				#empty {
					<li>No todos yet</li>
				}
			}
		`, 'App', { todos: [] });
		expect(html).toBe('<li>No todos yet</li>');
	});
	it('renders for-of with ; index clause', () => {
		const html = render(`
			component App(props: { items: string[] }) {
				for (const item of props.items; index i) {
					<div>{i}:{item}</div>
				}
			}
		`, 'App', { items: ['A', 'B'] });
		expect(html).toBe('<div>0:A</div><div>1:B</div>');
	});
	it('renders sibling indexed for-of loops without __i redeclaration (statement mode)', () => {
		const html = render(`
			component App(props: { tiers: string[], progs: { id: string, label: string }[] }) {
				<div>
					<select>
						for (const t of props.tiers; index tIdx; key t) {
							<option value={t}>{t}</option>
						}
					</select>
					<select>
						for (const p of props.progs; index pIdx; key p.id) {
							<option value={p.id}>{p.label}</option>
						}
					</select>
				</div>
			}
		`, 'App', { tiers: ['a', 'b'], progs: [{ id: 'x', label: 'X' }] });
		expect(html).toBe('<div><select><option value="a">a</option><option value="b">b</option></select><select><option value="x">X</option></select></div>');
	});
	it('renders sibling indexed for-of loops without __i redeclaration (expression mode)', () => {
		const html = render(`
			component App(props: { tiers: string[], progs: { id: string, label: string }[] }) {
				return <div>
					<select>
						for (const t of props.tiers; index tIdx; key t) {
							<option value={t}>{t}</option>
						}
					</select>
					<select>
						for (const p of props.progs; index pIdx; key p.id) {
							<option value={p.id}>{p.label}</option>
						}
					</select>
				</div>;
			}
		`, 'App', { tiers: ['a', 'b'], progs: [{ id: 'x', label: 'X' }] });
		expect(html).toBe('<div><select><option value="a">a</option><option value="b">b</option></select><select><option value="x">X</option></select></div>');
	});
	it('renders text-mode for-of with #empty state', () => {
		const html = render(`
			component App(props: { todos: { id: number, text: string }[] }) {
				<ul>
					for (const todo of props.todos; key todo.id) {
						<li>{todo.text}</li>
					}
					#empty {
						<li>No todos yet</li>
					}
				</ul>
			}
		`, 'App', { todos: [] });
		expect(html).toBe('<ul><li>No todos yet</li></ul>');
	});
	it('renders tracked items in text-mode for-of', () => {
		const html = render(`
			component App() {
				let &[todos] = track([{ id: 1, text: 'A' }, { id: 2, text: 'B' }]);
				<ul>
					for (const todo of todos; key todo.id) {
						<li>{todo.text}</li>
					}
					empty {
						<li>No todos yet</li>
					}
				</ul>
			}
		`, 'App', {});
		expect(html).toBe('<ul><li>A</li><li>B</li></ul>');
	});
	it('renders keyed for-of with items', () => {
		const html = render(`
			component App(props: { todos: { id: number, text: string }[] }) {
				for (const todo of props.todos; key todo.id) {
					<li>{todo.text}</li>
				}
			}
		`, 'App', { todos: [{ id: 1, text: 'A' }, { id: 2, text: 'B' }] });
		expect(html).toBe('<li>A</li><li>B</li>');
	});
	it('hydrate SSR stamps data-vsk-key and markers on keyed items', () => {
		const html = render(`
			component App(props: { items: { id: number, name: string }[] }) {
				return <ul>{props.items.map((item) => <li key={item.id}>{item.name}</li>)}</ul>;
			}
		`, 'App', { items: [{ id: 1, name: 'A' }, { id: 2, name: 'B' }] }, new Map(), { hydrate: true, markerless: false });
		expect(html).toBe('<!--vsk:t:ul--><ul><!--vsk:t:li--><li data-vsk-key="1">A</li><!--vsk:t:li--><li data-vsk-key="2">B</li></ul>');
	});
	it('hydrate SSR stamps data-vsk-key on statement-mode keyed for-of roots', () => {
		const html = render(`
			component App(props: { todos: { id: number, text: string }[] }) {
				<ul>
					for (const todo of props.todos; key todo.id) {
						<li>{todo.text}</li>
					}
				</ul>
			}
		`, 'App', { todos: [{ id: 7, text: 'X' }] }, new Map(), { hydrate: true, markerless: false });
		expect(html).toBe('<!--vsk:t:ul--><ul><!--vsk:t:li--><li data-vsk-key="7">X</li></ul>');
	});
	it('non-hydrate SSR emits no markers or data-vsk-key', () => {
		const html = render(`
			component App(props: { items: { id: number, name: string }[] }) {
				return <ul>{props.items.map((item) => <li key={item.id}>{item.name}</li>)}</ul>;
			}
		`, 'App', { items: [{ id: 1, name: 'A' }, { id: 2, name: 'B' }] });
		expect(html).toBe('<ul><li>A</li><li>B</li></ul>');
		expect(html.includes('<!--vsk-->')).toBe(false);
		expect(html.includes('data-vsk-key')).toBe(false);
	});
	it('hydrate SSR stamps claim markers on fully-static else-if branches so the client can rebranch in place', () => {
		const html = render(`
			component App() {
				let &[target] = track("ssr")
				if (target === "ssr") {
					<p>SSR</p>
				} else if (target === "web") {
					<p>WEB</p>
				}
			}
		`, 'App', {}, new Map(), { hydrate: true, markerless: false });
		// the initially-rendered static branch is claimable, not a bare element,
		// and the SSR branch index is recorded so hydration can drop it when the
		// client's initial branch differs.
		expect(html).toContain('<!--vsk:t:p--><p>SSR</p>');
		expect(html).toContain('<!--vesk-r:');
		expect(html).toContain(':0-->');
		expect(html).toContain('<!--vesk-r-end:');
	});
	it('renders empty block for empty list', () => {
		const html = render(`
			component App(props: { todos: { id: number, text: string }[] }) {
				for (const todo of props.todos; key todo.id) {
					<li>{todo.text}</li>
				}
				empty {
					<li>No todos yet</li>
				}
			}
		`, 'App', { todos: [] });
		expect(html).toBe('<li>No todos yet</li>');
	});
	it('renders empty block for null list', () => {
		const html = render(`
			component App(props: { todos: { id: number, text: string }[] }) {
				for (const todo of props.todos; key todo.id) {
					<li>{todo.text}</li>
				}
				empty {
					<li>No todos yet</li>
				}
			}
		`, 'App', { todos: null });
		expect(html).toBe('<li>No todos yet</li>');
	});
	it('renders items when list is populated despite empty block', () => {
		const html = render(`
			component App(props: { todos: { id: number, text: string }[] }) {
				for (const todo of props.todos; key todo.id) {
					<li>{todo.text}</li>
				}
				empty {
					<li>No todos yet</li>
				}
			}
		`, 'App', { todos: [{ id: 1, text: 'A' }] });
		expect(html).toBe('<li>A</li>');
	});
	it('renders empty block with index clause', () => {
		const html = render(`
			component App(props: { todos: string[] }) {
				for (const todo of props.todos; index i) {
					<li>{i}: {todo}</li>
				}
				empty {
					<li>None</li>
				}
			}
		`, 'App', { todos: [] });
		expect(html).toBe('<li>None</li>');
	});
	it('renders empty block for empty #empty syntax', () => {
		const html = render(`
			component App(props: { todos: string[] }) {
				for (const todo of props.todos) {
					<li>{todo}</li>
				}
				#empty {
					<li>Nothing here</li>
				}
			}
		`, 'App', { todos: [] });
		expect(html).toBe('<li>Nothing here</li>');
	});
	it('renders nested empty block inside if', () => {
		const html = render(`
			component App(props: { show: boolean, todos: string[] }) {
				if (props.show) {
					for (const todo of props.todos) {
						<div>{todo}</div>
					}
					empty {
						<p>No todos</p>
					}
				}
			}
		`, 'App', { show: true, todos: [] });
		expect(html).toBe('<p>No todos</p>');
	});
	it('renders return escape in statement mode', () => {
		expect(render(`
			component App {
				return <div>Escape</div>;
			}
		`, 'App')).toBe('<div>Escape</div>');
	});
	it('renders while at body level', () => {
		let count = 0;
		const fn = () => {
			const result = ++count;
			return { items: [1, 2, 3], index: () => result };
		};
		// We'll test with a simple while that iterates over an array via index
		expect(render(`
			component App(props: { items: number[], n: number }) {
				let i = 0;
				while (i < props.n) {
					<div>{props.items[i]}</div>
					i = i + 1;
				}
			}
		`, 'App', { items: ['A', 'B', 'C'], n: 2 })).toBe('<div>A</div><div>B</div>');
	});
	it('renders do-while at body level', () => {
		expect(render(`
			component App(props: { items: number[], n: number }) {
				let i = 0;
				do {
					<div>{props.items[i]}</div>
					i = i + 1;
				} while (i < props.n);
			}
		`, 'App', { items: ['X', 'Y', 'Z'], n: 2 })).toBe('<div>X</div><div>Y</div>');
	});
	it('renders switch at body level', () => {
		expect(render(`
			component App(props: { kind: string }) {
				switch (props.kind) {
					case 'a':
						<div>A</div>
					case 'b':
						<div>B</div>
					default:
						<div>Other</div>
				}
			}
		`, 'App', { kind: 'a' })).toBe('<div>A</div>');
		expect(render(`
			component App(props: { kind: string }) {
				switch (props.kind) {
					case 'a':
						<div>A</div>
					case 'b':
						<div>B</div>
					default:
						<div>Other</div>
				}
			}
		`, 'App', { kind: 'b' })).toBe('<div>B</div>');
		expect(render(`
			component App(props: { kind: string }) {
				switch (props.kind) {
					case 'a':
						<div>A</div>
					case 'b':
						<div>B</div>
					default:
						<div>Other</div>
				}
			}
		`, 'App', { kind: 'z' })).toBe('<div>Other</div>');
	});
	it('renders try/catch at body level', () => {
		expect(render(`
			component App {
				try {
					<div>OK</div>
				} catch {
					<div>Error</div>
				}
			}
		`, 'App')).toBe('<div>OK</div>');
	});
	it('renders for loop at body level', () => {
		expect(render(`
			component App(props: { items: string[] }) {
				for (let i = 0; i < props.items.length; i = i + 1) {
					<div>{props.items[i]}</div>
				}
			}
		`, 'App', { items: ['A', 'B'] })).toBe('<div>A</div><div>B</div>');
	});
	it('renders for-in loop at body level', () => {
		expect(render(`
			component App(props: { obj: Record<string, string> }) {
				for (const key in props.obj) {
					<div>{key}</div>
				}
			}
		`, 'App', { obj: { x: 'a', y: 'b' } })).toBe('<div>x</div><div>y</div>');
	});
	it('preserves non-JSX runtime statements', () => {
		expect(render(`
			component App(props: { x: number }) {
				const y = props.x * 2;
				<div>{y}</div>
			}
		`, 'App', { x: 5 })).toBe('<div>10</div>');
	});
	it('renders runtime statement nested inside an element (semicolon)', () => {
		expect(render(`
			component App(props: { items: string[] }) {
				<div class="w">
					const total = props.items.length * 2;
					<p>{total}</p>
				</div>
			}
		`, 'App', { items: ['a', 'b', 'c'] })).toBe('<div class="w"><p>6</p></div>');
	});
	it('renders runtime statement nested inside an element (ASI, no semicolon)', () => {
		expect(render(`
			component App(props: { items: string[] }) {
				<div class="w">
					const total = props.items.length * 2
					<p>t={total}</p>
				</div>
			}
		`, 'App', { items: ['a', 'b', 'c'] })).toBe('<div class="w"><p>t=6</p></div>');
	});
	it('does not hoist const keyword from literal JSX text', () => {
		expect(render(`
			component App {
				<p>const is a keyword, let go</p>
			}
		`, 'App')).toBe('<p>const is a keyword, let go</p>');
	});
	it('nested runtime statement with comparison operators', () => {
		expect(render(`
			component App(props: { score: number }) {
				<div class="w">
					const flag = props.score > 5;
					<p>{String(flag)}</p>
				</div>
			}
		`, 'App', { score: 7 })).toBe('<div class="w"><p>true</p></div>');
		expect(render(`
			component App(props: { score: number }) {
				<div class="w">
					const flag = props.score < 5;
					<p>{String(flag)}</p>
				</div>
			}
		`, 'App', { score: 7 })).toBe('<div class="w"><p>false</p></div>');
	});
	it('nested runtime statement with object, array, and destructure initializers', () => {
		expect(render(`
			component App(props: { obj: Record<string, number> }) {
				<div class="w">
					const cfg = { a: 1, b: 2 };
					<p>{cfg.a + cfg.b}</p>
				</div>
			}
		`, 'App', { obj: { a: 1, b: 2 } })).toBe('<div class="w"><p>3</p></div>');
		expect(render(`
			component App(props: { obj: { a: number; b: number } }) {
				<div class="w">
					const { a, b } = props.obj;
					<p>{a + b}</p>
				</div>
			}
		`, 'App', { obj: { a: 1, b: 2 } })).toBe('<div class="w"><p>3</p></div>');
		expect(render(`
			component App {
				<div class="w">
					const [x, y] = [1, 2];
					<p>{x + y}</p>
				</div>
			}
		`, 'App')).toBe('<div class="w"><p>3</p></div>');
	});
	it('nested runtime statement with arrow/ternary/template initializers', () => {
		expect(render(`
			component App(props: { score: number }) {
				<div class="w">
					const label = props.score > 5 ? 'big' : 'small';
					<p>{label}</p>
				</div>
			}
		`, 'App', { score: 7 })).toBe('<div class="w"><p>big</p></div>');
		expect(render(`
			component App(props: { score: number }) {
				<div class="w">
					const label = \`score;\${props.score}\`;
					<p>{label}</p>
				</div>
			}
		`, 'App', { score: 7 })).toBe('<div class="w"><p>score;7</p></div>');
		expect(render(`
			component App {
				<div class="w">
					const f = (x) => x * 2;
					<p>{f(3)}</p>
				</div>
			}
		`, 'App')).toBe('<div class="w"><p>6</p></div>');
		expect(render(`
			component App {
				<div class="w">
					const f = (x) => { const y = x + 1; return y; };
					<p>{f(1)}</p>
				</div>
			}
		`, 'App')).toBe('<div class="w"><p>2</p></div>');
	});
	it('nested runtime statement with string containing semicolon', () => {
		expect(render(`
			component App {
				<div class="w">
					const s = "a;b;c";
					<p>{s}</p>
				</div>
			}
		`, 'App')).toBe('<div class="w"><p>a;b;c</p></div>');
	});
	it('nested runtime statement spanning multiple lines (parsed parens)', () => {
		expect(render(`
			component App(props: { items: string[]; obj: Record<string, number> }) {
				<div class="w">
					const sum = props.items.length
						+ props.obj.a;
					<p>{sum}</p>
				</div>
			}
		`, 'App', { items: ['a', 'b', 'c'], obj: { a: 1 } })).toBe('<div class="w"><p>4</p></div>');
		expect(render(`
			component App(props: { items: string[] }) {
				<div class="w">
					const v = (props.items.length + 1) * 2;
					<p>{v}</p>
				</div>
			}
		`, 'App', { items: ['a', 'b', 'c'] })).toBe('<div class="w"><p>8</p></div>');
	});
	it('nested var and let declarations', () => {
		expect(render(`
			component App(props: { items: string[] }) {
				<div class="w">
					var total = props.items.length * 2;
					<p>{total}</p>
				</div>
			}
		`, 'App', { items: ['a', 'b', 'c'] })).toBe('<div class="w"><p>6</p></div>');
		expect(render(`
			component App(props: { items: string[] }) {
				<div class="w">
					let total = props.items.length
					<p>len={total}</p>
				</div>
			}
		`, 'App', { items: ['a', 'b', 'c'] })).toBe('<div class="w"><p>len=3</p></div>');
		expect(render(`
			component App(props: { items: string[] }) {
				<div class="w">
					const total = props.items.length
					<p>len={total}</p>
				</div>
			}
		`, 'App', { items: ['a', 'b', 'c'] })).toBe('<div class="w"><p>len=3</p></div>');
	});
	it('keeps prose starting with const/let/var as JSX text, not code', () => {
		expect(render(`
			component App {
				<p>const value = 5 apples</p>
			}
		`, 'App')).toBe('<p>const value = 5 apples</p>');
		expect(render(`
			component App {
				<p>let x = y</p>
			}
		`, 'App')).toBe('<p>let x = y</p>');
		expect(render(`
			component App {
				<p>var args = rest</p>
			}
		`, 'App')).toBe('<p>var args = rest</p>');
		expect(render(`
			component App {
				<p>let me help you</p>
			}
		`, 'App')).toBe('<p>let me help you</p>');
		expect(render(`
			component App {
				<p>say const x = 1 to me</p>
			}
		`, 'App')).toBe('<p>say const x = 1 to me</p>');
	});
	it('nested const inside an if consequent element', () => {
		expect(render(`
			component App(props: { score: number }) {
				<div>
					if (props.score > 5) {
						const big = props.score * 2;
						<p>{big}</p>
					} else {
						<p>low</p>
					}
				</div>
			}
		`, 'App', { score: 7 })).toBe('<div><p>14</p></div>');
	});
	describe('bare expression statements as element children', () => {
		function captureLog(fn: () => string) {
			const orig = console.log;
			const calls: unknown[][] = [];
			console.log = (...args: unknown[]) => { calls.push(args); };
			let out = '';
			try { out = fn(); } finally { console.log = orig; }
			return { out, calls };
		}
		it('executes a bare console.log child and does not leak its source as text', () => {
			const { out, calls } = captureLog(() => render(`
				component App(props: { x: number }) {
					<div class="log">
						console.log("render start", props.x)
						<p>done</p>
					</div>
				}
			`, 'App', { x: 5 }));
			expect(out).toBe('<div class="log"><p>done</p></div>');
			expect(JSON.stringify(calls)).toBe(`[["render start",5]]`);
		});
		it('executes multiple bare statements on separate lines', () => {
			const { out, calls } = captureLog(() => render(`
				component App(props: { x: number }) {
					<div class="log">
						console.log("first")
						console.log("second", props.x)
						<p>ok</p>
					</div>
				}
			`, 'App', { x: 5 }));
			expect(out).toBe('<div class="log"><p>ok</p></div>');
			expect(JSON.stringify(calls)).toBe(`[["first"],["second",5]]`);
		});
		it('runs a bare call whose effect is observable in later output', () => {
			expect(render(`
				component App(props: { x: number }) {
					const &[n, nCell] = track(0)
					set(nCell, props.x * 2)
					<p>{n}</p>
				}
			`, 'App', { x: 5 })).toBe('<p>10</p>');
		});
		it('keeps prose with parenthesised text as text', () => {
			expect(render(`
				component App {
					<p>call me (maybe); ok</p>
				}
			`, 'App')).toBe('<p>call me (maybe); ok</p>');
			expect(render(`
				component App {
					<p>the(cat) sat</p>
				}
			`, 'App')).toBe('<p>the(cat) sat</p>');
			expect(render(`
				component App {
					<p>do(that)</p>
				}
			`, 'App')).toBe('<p>do(that)</p>');
		});
		it('keeps a call followed by more prose on the same line as text', () => {
			expect(render(`
				component App(props: { x: number }) {
					<p>doSomething(props.x) then more</p>
				}
			`, 'App', { x: 1 })).toBe('<p>doSomething(props.x) then more</p>');
			expect(render(`
				component App(props: { x: number }) {
					<p>inline doSomething(props.x)</p>
				}
			`, 'App', { x: 1 })).toBe('<p>inline doSomething(props.x)</p>');
		});
		it('keeps a braced string as forced text', () => {
			expect(render(`
				component App {
					<div>{"doSomething(props.x)"}</div>
				}
			`, 'App')).toBe('<div>doSomething(props.x)</div>');
		});
		it('keeps an unbound identifier on its own line as text', () => {
			expect(render(`
				component App {
					<div>
						plainVar
						<p>x</p>
					</div>
				}
			`, 'App')).toBe('<div> plainVar <p>x</p></div>');
		});
	});
	it('renders labeled statement with JSX', () => {
		expect(render(`
			component App(props: { flag: boolean }) {
				myLabel: {
					<div>Labeled</div>
				}
			}
		`, 'App', { flag: true })).toBe('<div>Labeled</div>');
	});
	it('renders semicolon-less expression statements before JSX', () => {
		expect(render(`
			component App(props: { x: number }) {
				console.log('side effect')
				const y = props.x * 2
				<div>{y}</div>
			}
		`, 'App', { x: 5 })).toBe('<div>10</div>');
	});
	it('renders semicolon-less statements after JSX', () => {
		expect(render(`
			component App {
				<div>hi</div>
				console.log('done')
			}
		`, 'App')).toBe('<div>hi</div>');
 	});
 });

// ============================================================
// Async Components & Async Discipline
// ============================================================
describe('Async Components', () => {
	it('renders an async component with await', async () => {
		expect(await render(`
			async component Async() {
				const data = await Promise.resolve('hi')
				<div>{data}</div>
			}
		`, 'Async')).toBe('<div>hi</div>');
	});

	it('async parent renders an async child', async () => {
		expect(await render(`
			async component Child() {
				const data = await Promise.resolve('hello')
				<div>{data}</div>
			}
			async component Parent() {
				<Child />
			}
		`, 'Parent')).toBe('<div>hello</div>');
	});

	it('deeply nested chain requires explicit async at every level', async () => {
		expect(await render(`
			async component Leaf() {
				const data = await Promise.resolve(42)
				<p>{data}</p>
			}
			async component Mid() {
				<Leaf />
			}
			async component Root() {
				<Mid />
			}
		`, 'Root')).toBe('<p>42</p>');
	});

	it('awaits async children inside conditionals on SSR', async () => {
		expect(await render(`
			async component Card() {
				const data = await Promise.resolve('card')
				<p>{data}</p>
			}
			async component App(props: { show: boolean }) {
				if (props.show) {
					<Card />
				}
			}
		`, 'App', { show: true })).toBe('<p>card</p>');
	});
});

describe('Async Discipline', () => {
	const mustError = (source: string, componentName: string, parentName: string, childName: string): any => {
		try {
			render(source, componentName);
			throw new Error(`Expected compile error for "${componentName}" -> "${childName}"`);
		} catch (e: any) {
			expect(e.constructor.name).toBe('VeskError');
			expect(e.message).toContain(parentName);
			expect(e.message).toContain(childName);
			expect(e.message).toContain('async');
			return e;
		}
	};

	it('sync parent calling async child is a compile error (statement mode)', () => {
		const e = mustError(`
			async component Child() {
				const data = await Promise.resolve('hi')
				<div>{data}</div>
			}
			component Parent() {
				<Child />
			}
		`, 'Parent', 'Parent', 'Child');
		expect(e.line).toBe(7);
		expect(e.column).toBe(5);
	});

	it('sync parent calling async child is a compile error (expression mode)', () => {
		mustError(`
			async component Child() {
				const data = await Promise.resolve('hi')
				return <div>{data}</div>
			}
			component Parent() {
				return <Child />
			}
		`, 'Parent', 'Parent', 'Child');
	});

	it('a sync link anywhere in the chain is a compile error', () => {
		mustError(`
			async component Leaf() {
				const data = await Promise.resolve(42)
				return <p>{data}</p>
			}
			component Mid() {
				return <Leaf />
			}
			async component Root() {
				return <Mid />
			}
		`, 'Root', 'Mid', 'Leaf');
	});

	it('async children inside a conditional still require an async parent', () => {
		mustError(`
			async component Card() {
				const data = await Promise.resolve('card')
				return <p>{data}</p>
			}
			component App(props: { show: boolean }) {
				if (props.show) {
					<Card />
				}
			}
		`, 'App', 'App', 'Card');
	});

	it('useFetch child from sync parent is a compile error', () => {
		mustError(`
			component Fetcher() {
				const data = useFetch('/api/x')
				<p>{data.loading ? '…' : 'ok'}</p>
			}
			component Parent() {
				<Fetcher />
			}
		`, 'Parent', 'Parent', 'Fetcher');
	});

	it('useFetch text inside a template literal does not make a child async (statement mode)', () => {
		const html = render(`
			component Snippet() {
				const md = \`const res = useFetch.stream(() => '/api/docs/' + active)\`
				<p>{md}</p>
			}
			component Parent() {
				<Snippet />
			}
		`, 'Parent');
		expect(html).toContain('useFetch.stream');
		expect(html).toContain("'/api/docs/'");
	});

	it('useFetch text inside a string does not make an expression-mode child async', () => {
		const html = render(`
			component Snippet() {
				const md = 'useFetch("/api/x") text'
				return <p>{md}</p>
			}
			component Parent() {
				<Snippet />
			}
		`, 'Parent');
		expect(html).toContain('useFetch(&quot;/api/x&quot;) text');
	});

	it('a template literal bound in JSX does not make an expression-mode child async', () => {
		const html = render(`
			component Snippet() {
				const show = (t: string) => \`the docs example calls useFetch.stream(\${t})\`
				return <p>{show('x')}</p>
			}
			component Parent() {
				<Snippet />
			}
		`, 'Parent');
		expect(html).toContain('useFetch.stream(x)');
	});

	it('a real useFetch call stays async even when strings also mention useFetch', () => {
		mustError(`
			component Fetcher() {
				const md = \`hint: useFetch.stream()\`
				const data = useFetch('/api/x')
				<p>{data.data}{md}</p>
			}
			component Parent() {
				<Fetcher />
			}
		`, 'Parent', 'Parent', 'Fetcher');
	});

	it('useFetch parent may render a useFetch child without declared async', async () => {
		const savedFetch = globalThis.fetch;
		globalThis.fetch = () => Promise.resolve({
			ok: true,
			json: () => Promise.resolve('yay'),
		}) as any;
		try {
			const html = await render(`
				component Fetcher() {
					const data = useFetch('/api/x')
					<p>{data.data}</p>
				}
				component Parent() {
					const own = useFetch('/api/y')
					<Fetcher />
				}
			`, 'Parent');
			expect(html).toBe('<p>yay</p>');
		} finally {
			globalThis.fetch = savedFetch;
		}
	});

	it('SSR data stays isolated per page — no useFetch means no data script', async () => {
		const savedFetch = globalThis.fetch;
		globalThis.fetch = (url: unknown) => Promise.resolve({
			ok: true,
			json: () => Promise.resolve('payload-for-' + url),
		}) as any;
		try {
			const withFetch = await renderFullPage(`
				component Data() {
					const d = useFetch('/api/a')
					<p>{d.data ?? 'loading'}</p>
				}
			`, 'Data', {}, new Map(), { hydrate: true });
			expect(withFetch).toContain('__vsk_ssr_data');
			expect(withFetch).toContain('/api/a');

			const withoutFetch = await renderFullPage(`
				component Plain() {
					<p>no data here</p>
				}
			`, 'Plain', {}, new Map(), { hydrate: true });
			expect(withoutFetch).not.toContain('__vsk_ssr_data');
			expect(withoutFetch).not.toContain('/api/a');
		} finally {
			globalThis.fetch = savedFetch;
		}
	});

	it('concurrent SSR renders never mix useFetch data (AsyncLocalStorage)', async () => {
		const savedFetch = globalThis.fetch;
		globalThis.fetch = (url: unknown) => new Promise((res) =>
			setTimeout(() => res({ ok: true, json: () => Promise.resolve('v-' + url) } as any), 15)
		);
		try {
			const mk = (url: string, comp: string) => renderFullPage(`
				component ${comp}() {
					const d = useFetch('${url}')
					<p>{d.data ?? 'loading'}</p>
				}
			`, comp, {}, new Map(), { hydrate: true });
			const [h1, h2] = await Promise.all([mk('/api/one', 'One'), mk('/api/two', 'Two')]);
			expect(h1).toContain('/api/one');
			expect(h1).not.toContain('/api/two');
			expect(h2).toContain('/api/two');
			expect(h2).not.toContain('/api/one');
		} finally {
			globalThis.fetch = savedFetch;
		}
	});

	it('layout rendering a slot does not need async (markerless: plain output, no slot boundary)', async () => {
		const html = await render(`
			async component Page() {
				const data = await Promise.resolve('page')
				<h1>{data}</h1>
			}
			component Layout(props: { children: unknown }) {
				<main>{props.children}</main>
			}
		`, 'Layout', { children: 'slot' });
		// Markerless drops the id-paired `<!--vsk-slot:sN-->` boundary: SSR
		// output is plain and the client scopes page claims via the
		// `createLayoutSlot` boundary walker instead.
		expect(html).toBe('<main>slot</main>');
		expect(html).not.toContain('vsk-slot');
		expect(html.indexOf('</main>')).toBe(html.length - '</main>'.length);
	});
});

// ============================================================
// Error Cases
// ============================================================
describe('Error Cases', () => {
	it('throws for unknown component', () => {
		try { render('component App { return <div />; }', 'X'); throw new Error('no throw'); }
		catch (e) { expect(e.message).toContain('not found'); }
	});

	it('undeclared component tag fails with actionable message, not __veskScope crash (statement mode)', () => {
		try {
			render(`
				component App {
					<main><Slot /></main>
				}
			`, 'App');
			throw new Error('no throw');
		} catch (e: any) {
			expect(e.message).toContain('"Slot" was not found');
			expect(e.message).toContain('component');
			expect(e.message).not.toContain('__veskScope');
		}
	});

	it('undeclared component tag fails with actionable message, not __veskScope crash (expression mode)', () => {
		try {
			render(`
				component App { return <main><Slot /></main>; }
			`, 'App');
			throw new Error('no throw');
		} catch (e: any) {
			expect(e.message).toContain('"Slot" was not found');
			expect(e.message).not.toContain('__veskScope');
		}
	});
});

// ============================================================
// IR Generation (unit tests)
// ============================================================
describe('IR Generation', () => {
	const src = (s) => s;
	it('generates IR for a static component', () => {
		const s = 'component App { return <div>Hello</div>; }';
		const ir = generateIR(parse(s), s);
		expect(ir.components).toHaveLength(1);
		expect(ir.components[0].name).toBe('App');
		expect(ir.components[0].body[0]).toBeInstanceOf(StaticNode);
	});
	it('generates IR with dynamic bindings', () => {
		const s = 'component App(props: { name: string }) { return <div>{props.name}</div>; }';
		const ir = generateIR(parse(s), s);
		expect(ir.components[0].body[0]).toBeInstanceOf(StaticNode);
		expect(ir.components[0].body[0].children[0]).toBeInstanceOf(DynamicBinding);
	});
	it('generates IR with track declarations preserved', () => {
		const s = 'component App() { let &[x] = track(0); return <div>{x}</div>; }';
		const ir = generateIR(parse(s), s);
		expect(ir.components[0].body).toHaveLength(2);
		expect(ir.components[0].body[0]).toBeInstanceOf(TrackDecl);
		expect(ir.components[0].body[1]).toBeInstanceOf(StaticNode);
	});
	it('generates IR for guard clauses', () => {
		const s = 'component App(props: { show: boolean }) { if (props.show) return <span>Y</span>; return <span>N</span>; }';
		const ir = generateIR(parse(s), s);
		expect(ir.components[0].body).toHaveLength(1);
		expect(ir.components[0].body[0]).toBeInstanceOf(OpaqueDynamicRegion);
	});
	it('generates IR for .map()', () => {
		const s = 'component App(props: { items: string[] }) { return <div>{props.items.map((i) => <span>{i}</span>)}</div>; }';
		const ir = generateIR(parse(s), s);
		expect(ir.components[0].body[0]).toBeInstanceOf(StaticNode);
		expect(ir.components[0].body[0].children[0]).toBeInstanceOf(MapRegion);
	});
	it('generates IR for child components', () => {
		const s = 'component C(props: { n: string }) { return <span>{props.n}</span>; } component App { return <div><C n="x" /></div>; }';
		const ir = generateIR(parse(s), s);
		expect(ir.components).toHaveLength(2);
		expect(ir.components[1].body[0]).toBeInstanceOf(StaticNode);
		expect(ir.components[1].body[0].children[0]).toBeInstanceOf(ComponentCall);
	});
});

// ============================================================
describe('Sub-Component Static Extraction', () => {

	it('static subtree omits markers in hydrate mode', () => {
		const html = render(`component App { return <div><span>Static</span></div>; }`, 'App', {}, new Map(), { hydrate: true });
		// <div> contains a fully static <span> → no markers of either form
		expect(html).not.toContain('<!--vsk-->');
		expect(html).not.toContain('<!--vsk:');
	});

	it('dynamic element gets a typed marker', () => {
		const html = render(`component App(props: { n: number }) { return <div>{props.n}</div>; }`, 'App', { n: 42 }, new Map(), { hydrate: true, markerless: false });
		expect(html).toContain('<!--vsk:t:div--><div>42</div>');
	});

	it('static child inside dynamic container lacks <!--vsk--> markers', () => {
		const html = render(`component App(props: { n: number }) { return <div class="outer"><span>Static</span><p>{props.n}</p></div>; }`, 'App', { n: 7 }, new Map(), { hydrate: true, markerless: false });
		expect(html.match(/<!--vsk:t:/g)).toHaveLength(2);
		// The <span> should NOT have <!--vsk--> (fully static subtree)
		// The <p> with DynamicBinding should have <!--vsk-->
		expect(html).toContain('<span>Static</span>');
		expect(html).toContain('<!--vsk:t:p--><p>7</p>');
	});

	it('non-hydrate mode never has markers', () => {
		const html = render(`component App(props: { n: number }) { return <div>{props.n}</div>; }`, 'App', { n: 1 }, new Map(), { hydrate: false });
		expect(html).not.toContain('<!--vsk-->');
		expect(html).not.toContain('<!--vsk:');
	});

	it('deeply nested static subtree gets no markers', () => {
		const html = render(`component App(props: { n: number }) { return <div><article><section><p>Deep</p></section></article><span>{props.n}</span></div>; }`, 'App', { n: 3 }, new Map(), { hydrate: true, markerless: false });
		// Only the dynamic <span> and its dynamic ancestors get markers
		expect(html).toContain('<!--vsk:t:span--><span>3</span>');
		// The static <article>/<section>/<p> chain has NO markers
		expect(html).toContain('<article><section><p>Deep</p></section></article>');
	});

});

// ============================================================
// Hydrate component-call boundary is marker-only
// ============================================================
describe('Hydrate component-call wrapper', () => {

	it('expression mode: boundary is marker-only (no box before component root)', () => {
		const html = render(`
			component Nav { return <header class="sticky top-0">Hi</header>; }
			component App { return <Nav />; }
		`, 'App', {}, new Map(), { hydrate: true, markerless: false });
		// The component call-site renders exactly `<!--vsk:c:Nav-->` + the
		// callee's own root. No `<span style="display:contents">` box may sit between
		// marker and root: the hydration walker's claim reads the root directly
		// off the marker, and a box in between tag-mismatches the claim
		// (nextElement('div') hitting a span), freezing the walker cursor.
		expect(html).toBe('<!--vsk:c:Nav--><header class="sticky top-0">Hi</header>');
	});

	it('statement mode: bare JSX child gets the same marker-only boundary', () => {
		const html = render(`
			component Nav { <header class="sticky top-0">Hi</header> }
			component App { <Nav /> }
		`, 'App', {}, new Map(), { hydrate: true, markerless: false });
		expect(html).toBe('<!--vsk:c:Nav--><header class="sticky top-0">Hi</header>');
	});

	it('fragment roots share one call-site marker, no shared container', () => {
		const html = render(`
			component Split { <header>Top</header> <nav>Nav</nav> }
			component App { <Split /> }
		`, 'App', {}, new Map(), { hydrate: true, markerless: false });
		// Marker-only boundary: multiple statement-mode roots still claim
		// directly off the shared walker; no layout wrapper is introduced.
		expect(html).toBe('<!--vsk:c:Split--><header>Top</header><nav>Nav</nav>');
	});

	it('component inside a <p> keeps its marker inside the paragraph', () => {
		const html = render(`
			component Linkish { <a href="/docs" class="hover:text-foreground no-underline text-muted-foreground">docs</a> }
			component App {
				<p class="eyebrow mb-4 flex items-center gap-2">
					<Linkish />
					<span aria-hidden>/</span>
					<span>Language</span>
				</p>
			}
		`, 'App', {}, new Map(), { hydrate: true, markerless: false });
		// The marker-only boundary is `<!--vsk:c:Linkish--><a …>docs</a>` — the marker
		// precedes phrasing content (`<a>`), which never triggers an implicit
		// `<p>` close, so SSR-body parsing keeps the marker in the paragraph.
		expect(html).toBe('<!--vsk:t:p--><p class="eyebrow mb-4 flex items-center gap-2"><!--vsk:c:Linkish--><a href="/docs" class="hover:text-foreground no-underline text-muted-foreground">docs</a><span aria-hidden>/</span><span>Language</span></p>');
	});

	it('non-hydrate mode emits no wrapper element', () => {
		const html = render(`
			component Nav { return <header class="sticky top-0">Hi</header>; }
			component App { return <Nav />; }
		`, 'App', {}, new Map(), { hydrate: false });
		expect(html).toBe('<header class="sticky top-0">Hi</header>');
		expect(html).not.toContain('display:contents');
	});

	it('B1: component boundary carries the typed marker in expression mode', () => {
		const html = render(`
			component Card { return <section>Hi</section>; }
			component App { return <div><Card /></div>; }
		`, 'App', {}, new Map(), { hydrate: true, markerless: false });
		expect(html).toContain('<!--vsk:c:Card--><section>Hi</section>');
		expect(html).not.toContain('<!--vsk--><section>Hi</section>');
	});

	it('B1: component boundary carries the typed marker in statement mode', () => {
		const html = render(`
			component Card { <section>Hi</section> }
			component App { <div><Card /></div> }
		`, 'App', {}, new Map(), { hydrate: true, markerless: false });
		expect(html).toContain('<!--vsk:c:Card--><section>Hi</section>');
		expect(html).not.toContain('<!--vsk--><section>Hi</section>');
	});

	it('B1: static-subtree markers stay bare while component markers type', () => {
		const html = render(`
			component Card { return <section>Hi</section>; }
			component App { return <div>{true ? <Card /> : null}</div>; }
		`, 'App', {}, new Map(), { hydrate: true, markerless: false });
		// Opaque-region static claims stay bare; the call-site is typed.
		expect(html).toContain('<!--vsk:c:Card-->');
	});

});

// ============================================================
describe('Server/Client Blocks', () => {
	it('ServerBlock renders children in server output', () => {
		const html = render(`component App {
			{#server}
				<p>ServerOnly</p>
			{/server}
		}`, 'App');
		expect(html).toContain('<p>ServerOnly</p>');
	});
	it('ClientBlock is stripped from server output', () => {
		const html = render(`component App client {
			{#client}
				<button>ClientBtn</button>
			{/client}
			<p>Always</p>
		}`, 'App');
		expect(html).not.toContain('ClientBtn');
		expect(html).toContain('Always');
	});
	it('ServerBlock renders in server, ClientBlock in client island', () => {
		const html = render(`component App {
			{#server}<span>S</span>{/server}
			<span>B</span>
		}`, 'App');
		expect(html).toContain('<span>S</span>');
		expect(html).toContain('<span>B</span>');
		expect(html).toContain('<span>B</span>');
	});
});

describe('SEO — Head Block', () => {
	it('HeadBlock rendered into <title>', () => {
		const ast = parse(`component App {
			<Head>
				<title>My Title</title>
			</Head>
			<p>Body</p>
		}`);
		const ir = generateIR(ast, `component App {
			<Head>
				<title>My Title</title>
			</Head>
			<p>Body</p>
		}`);
		const comp = ir.components[0];
		const headNode = comp.body.find((n) => n.constructor.name === 'HeadBlock');
		expect(headNode).toBeTruthy();
	});
	it('renderPage returns head content separately', () => {
		const result = renderPage(`component App {
			<Head>
				<title>Page Title</title>
				<meta name="desc" content="A page" />
			</Head>
			<p>Body</p>
		}`, 'App');
		expect(result.body).toContain('<p>Body</p>');
		expect(result.head).toContain('Page Title');
		expect(result.head).toContain('<meta');
	});
	it('tracks route-declared head tags with data-vesk-head', () => {
		const result = renderPage(`component App {
			<Head>
				<title>Tracked Title</title>
				<meta name="desc" content="A page" />
				<link rel="stylesheet" href="/fonts.css" />
				<base href="/" />
				<style>body { color: red }</style>
			</Head>
			<p>Body</p>
		}`, 'App');
		expect(result.head).toContain('data-vesk-head');
		expect(result.head).toContain('<title data-vesk-head>Tracked Title</title>');
		expect(result.head).toContain('<meta name="desc" content="A page" data-vesk-head />');
		expect(result.head).toContain('<link rel="stylesheet" href="/fonts.css" data-vesk-head />');
		expect(result.head).toContain('<base href="/" data-vesk-head />');
		expect(result.head).toContain('<style data-vesk-head>');
	});
	it('keeps two links that share an href but differ by rel', () => {
		const result = renderPage(`component App {
			<Head>
				<link rel="icon" type="image/jpeg" href="/logo.jpg" />
				<link rel="apple-touch-icon" href="/logo.jpg" />
			</Head>
			<p>Body</p>
		}`, 'App');
		expect(result.head).toContain('<link rel="icon" type="image/jpeg" href="/logo.jpg" data-vesk-head />');
		expect(result.head).toContain('<link rel="apple-touch-icon" href="/logo.jpg" data-vesk-head />');
	});
	it('does not tag script or charset head tags', () => {
		const result = renderPage(`component App {
			<Head>
				<meta charset="utf-8" />
				<script src="/analytics.js"></script>
				<noscript>No JS</noscript>
				<link rel="stylesheet" href="/app.css" />
			</Head>
			<p>Body</p>
		}`, 'App');
		expect(result.head).toContain('<meta charset="utf-8" />');
		expect(result.head).not.toContain('<meta charset="utf-8" data-vesk-head');
		expect(result.head).toContain('<script src="/analytics.js"></script>');
		expect(result.head).not.toContain('script src="/analytics.js" data-vesk-head');
		expect(result.head).toContain('<noscript>No JS</noscript>');
		expect(result.head).not.toContain('noscript data-vesk-head');
		expect(result.head).toContain('<link rel="stylesheet" href="/app.css" data-vesk-head />');
	});
	it('markerless full-page render stays markerless with route head tags', async () => {
		setVskMarkerless(true);
		try {
			const html = await renderFullPage(`component App {
				<Head>
					<title>Markerless Title</title>
					<link rel="stylesheet" href="/route.css" />
				</Head>
				<p>Body</p>
			}`, 'App');
			expect(html).not.toContain('vsk');
			expect(html).not.toContain('<!--');
			expect(html).not.toContain('data-vsk');
			expect(html).toContain('>Markerless Title<');
			expect(html).toContain('data-vesk-head');
		} finally {
			setVskMarkerless(false);
			setVskHydrate(false);
		}
	});
	it('mergeHeadHtml preserves data-vesk-head on layout and page tags', () => {
		const merged = mergeHeadHtml(
			'<meta name="desc" content="page" data-vesk-head />',
			'<link rel="stylesheet" href="/layout.css" data-vesk-head />'
		);
		expect(merged.html).toContain('data-vesk-head');
		expect(merged.html).toContain('/layout.css');
	});
});

describe('Root Event Delegation', () => {
	it('server renders without event handler attributes', () => {
		const html = render(`component App {
			let &[c] = track(0);
			<button onClick={() => c.set(1)}>Click</button>
		}`, 'App');
		expect(html).not.toContain('onClick');
		expect(html).toContain('<button>');
		expect(html).toContain('Click');
	});
	it('preserves static inline event attributes', () => {
		const html = render(`component App {
			<button onclick="showToast()">Click</button>
		}`, 'App');
		expect(html).toContain('onclick="showToast()"');
	});
	it('does not HTML-escape single quotes inside static inline event attributes', () => {
		const html = render(`component App {
			<button onclick="showToast('saved')">Click</button>
		}`, 'App');
		expect(html).toContain(`onclick="showToast('saved')"`);
		expect(html).not.toContain('showToast(&#39;saved&#39;)');
	});
	it('client codegen emits delegation setup', () => {
		const code = compileClient(`component App {
			let &[c] = track(0);
			<button onClick={() => c.set(1)}>Click</button>
		}`, 'App', { forceClient: true, hydrate: true });
		expect(code).toContain('__vesk_ensure_delegate("click")');
		expect(code).not.toContain('__vesk_dlg_click');
		expect(code).toContain('data-vsk-ev');
		expect(code).toContain('__evh_click');
	});
});

describe('Compile-Cache (cached) Rendering + Hydrate Markers', () => {
	const pageSrc = `component App(props: { name: string }) {
		<div>Hello, {props.name}!</div>
	}`;

	function hydratePrecompile(source) {
		setVskHydrate(true);
		setVskMarkerless(false);
		try {
			return compileFile(source);
		} finally {
			setVskHydrate(false);
			setVskMarkerless(false);
		}
	}

	function plainPrecompile(source) {
		setVskHydrate(false);
		try {
			return compileFile(source);
		} finally {
			setVskHydrate(false);
		}
	}

	it('renderPage with hydrate-precompiled cached emits markers', async () => {
		const cached = hydratePrecompile(pageSrc);
		const result = await renderPage(pageSrc, 'App', { name: 'W' }, new Map(), { hydrate: true, markerless: false, cached });
		setVskHydrate(false);
		expect(result.body).toBe('<!--vsk:t:div--><div>Hello, W!</div>');
	});
	it('renderPage with non-hydrate-precompiled cached omits markers (regression guard)', async () => {
		const cached = plainPrecompile(pageSrc);
		const result = await renderPage(pageSrc, 'App', { name: 'W' }, new Map(), { hydrate: true, cached });
		setVskHydrate(false);
		expect(result.body).toBe('<div>Hello, W!</div>');
	});
	it('cached hydrate render matches fresh compile render', async () => {
		const cached = hydratePrecompile(pageSrc);
		const viaCache = await renderPage(pageSrc, 'App', { name: 'W' }, new Map(), { hydrate: true, markerless: false, cached });
		setVskHydrate(false);
		const viaFresh = await renderPage(pageSrc, 'App', { name: 'W' }, new Map(), { hydrate: true, markerless: false });
		setVskHydrate(false);
		expect(viaCache.body).toBe(viaFresh.body);
	});
	it('renderFullPage with hydrate-precompiled cached emits markers', async () => {
		const cached = hydratePrecompile(pageSrc);
		const html = await renderFullPage(pageSrc, 'App', { name: 'W' }, new Map(), { hydrate: true, markerless: false, cached });
		setVskHydrate(false);
		expect(html).toContain('<!--vsk:t:div-->');
		expect(html).toContain('Hello, W!');
	});
	it('renderPageStream with hydrate-precompiled cached emits markers', async () => {
		const cached = hydratePrecompile(pageSrc);
		const stream = renderPageStream(pageSrc, 'App', { name: 'W' }, new Map(), { hydrate: true, markerless: false, cached });
		let out = '';
		for await (const chunk of stream) out += chunk;
		setVskHydrate(false);
		expect(out).toContain('<!--vsk:t:div-->');
		expect(out).toContain('<div>Hello, W!</div>');
	});
	it('renderPageStream honors clientScriptUrl like renderFullPage', async () => {
		const stream = renderPageStream(`component App { return <div>hi</div>; }`, 'App', {}, new Map(), { clientScriptUrl: '/_vesk/client.js' });
		let out = '';
		for await (const chunk of stream) out += chunk;
		expect(out).toContain('<script type="module" src="/_vesk/client.js"></script>');
		expect(out).toContain('</body>');
	});
	it('renderPageStream streams await boundaries as separate chunks', async () => {
		const src = `
			async component App() {
				<p>before</p>
				const data = await Promise.resolve('after')
				<p>{data}</p>
			}
		`;
		const stream = renderPageStream(src, 'App', {}, new Map(), { streaming: true });
		let out = '';
		for await (const chunk of stream) out += chunk;
		expect(out).toContain('<p>before</p>');
		expect(out).toContain('data-vsk-boundary=');
		expect(out).toContain('__vskResolveBoundary');
		expect(out).toContain('\\u003cp>after\\u003c/p>');
		expect(out.indexOf('<p>before</p>') < out.indexOf('<script>globalThis.__vskResolveBoundary("')).toBe(true);
	});
	it('renderPageStream streams sequential await boundaries in order', async () => {
		const src = `
			async component App() {
				<p>one</p>
				const a = await Promise.resolve('A')
				<p>{a}</p>
				const b = await Promise.resolve('B')
				<p>{b}</p>
			}
		`;
		const stream = renderPageStream(src, 'App', {}, new Map(), { streaming: true });
		let out = '';
		for await (const chunk of stream) out += chunk;
		expect(out).toContain('<p>one</p><template data-vsk-boundary=');
		expect(out).toContain('\\u003cp>A\\u003c/p>');
		expect(out).toContain('\\u003cp>B\\u003c/p>');
		expect(out.indexOf('\\u003cp>A\\u003c/p>') < out.indexOf('\\u003cp>B\\u003c/p>')).toBe(true);
	});
	it('renderPageStream streams Pending fallback then async content (statement mode)', async () => {
		const src = `
			async component App() {
				<Pending fallback={<p>loading</p>}>
					{async () => {
						const data = await Promise.resolve('done')
						return <p>{data}</p>
					}}
				</Pending>
			}
		`;
		const stream = renderPageStream(src, 'App', {}, new Map(), { streaming: true });
		let out = '';
		for await (const chunk of stream) out += chunk;
		expect(out).toContain('<p>loading</p><template data-vsk-boundary=');
		expect(out).toContain('\\u003cp>done\\u003c/p>');
		expect(out.indexOf('<p>loading</p>') < out.indexOf('\\u003cp>done\\u003c/p>')).toBe(true);
	});
	it('renderPageStream streams Pending fallback then async content (expression mode)', async () => {
		const src = `
			async component App() {
				return <Pending fallback={<p>loading</p>}>{async () => <p>done</p>}</Pending>
			}
		`;
		const stream = renderPageStream(src, 'App', {}, new Map(), { streaming: true });
		let out = '';
		for await (const chunk of stream) out += chunk;
		expect(out).toContain('<p>loading</p><template data-vsk-boundary=');
		expect(out).toContain('\\u003cp>done\\u003c/p>');
	});
	it('renderPageStream streams #pending/#fallback sugar (statement mode)', async () => {
		const src = `
			async component App() {
				<div>shell</div>
				#pending {
					const data = await Promise.resolve('done')
					<p>{data}</p>
				}
				#fallback {
					<p>loading</p>
				}
			}
		`;
		const stream = renderPageStream(src, 'App', {}, new Map(), { streaming: true });
		let out = '';
		for await (const chunk of stream) out += chunk;
		expect(out).toContain('<div>shell</div>');
		expect(out).toContain('<p>loading</p><template data-vsk-boundary=');
		expect(out).toContain('\\u003cp>done\\u003c/p>');
	});
	it('renderPageStream streams #pending/#fallback sugar in expression component statement position', async () => {
		const src = `
			async component App() {
				let body: unknown = 'loading'
				#pending {
					const data = await Promise.resolve('done')
					body = data
				}
				#fallback {
					<p>loading</p>
				}
				return <div>{body}</div>
			}
		`;
		const stream = renderPageStream(src, 'App', {}, new Map(), { streaming: true });
		let out = '';
		for await (const chunk of stream) out += chunk;
		expect(out).toContain('<p>loading</p>');
		expect(out).toContain('done');
	});
	it('Pending renders only resolved content without streaming', async () => {
		const src = `
			async component App() {
				return <Pending fallback={<p>loading</p>}>{async () => <p>done</p>}</Pending>
			}
		`;
		expect(await render(src, 'App')).toBe('<p>done</p>');
	});
	it('renderPageStream streams await boundaries in expression mode', async () => {
		const src = `
			async component App() {
				const data = await Promise.resolve('after')
				return <div>{data}</div>
			}
		`;
		const stream = renderPageStream(src, 'App', {}, new Map(), { streaming: true });
		let out = '';
		for await (const chunk of stream) out += chunk;
		expect(out).toContain('data-vsk-boundary=');
		expect(out).toContain('\\u003cdiv>after\\u003c/div>');
	});
	it('renderPageStream omits client script when no clientScriptUrl', async () => {
		const stream = renderPageStream(`component App { return <div>hi</div>; }`, 'App', {}, new Map(), {});
		let out = '';
		for await (const chunk of stream) out += chunk;
		expect(out).not.toContain('<script type="module"');
	});
});

describe('Markerless SSR (structural hydration)', () => {
	const probeSrc = `
		component App(props: { name: string }) {
			const &[count] = track(0);
			<div class="wrapper">
				<p>{count}</p>
				<button onClick={() => {}}>increment</button>
			</div>
		}
	`;

	it('markerless hydrate emits plain HTML with zero hydration comments/attrs', async () => {
		setVskMarkerless(true);
		try {
			const result = await renderPage(probeSrc, 'App', { name: 'W' }, new Map(), { hydrate: true, markerless: true });
			expect(result.body).not.toContain('<!--vsk');
			expect(result.body).not.toContain('data-vsk');
			expect(result.body).toBe('<div class="wrapper"><p>0</p><button>increment</button></div>');
		} finally {
			setVskMarkerless(false);
			setVskHydrate(false);
		}
	});

	it('marker mode still emits markers when the same source compiles with hydrate only', async () => {
		setVskMarkerless(false);
		try {
			const result = await renderPage(probeSrc, 'App', { name: 'W' }, new Map(), { hydrate: true, markerless: false });
			expect(result.body).toContain('<!--vsk:t:div-->');
			expect(result.body).toContain('<!--vsk:t:p-->');
			expect(result.body).toContain('<!--vsk:t:button-->');
		} finally {
			setVskHydrate(false);
		}
	});

	it('markerless keyed maps drop data-vsk-key and render the plain body template', async () => {
		const src = `
			component App(props: { items: { id: number }[] }) {
				<ul>
					{props.items.map((it) => <li key={it.id}>{it.id}</li>)}
				</ul>
			}
		`;
		setVskMarkerless(true);
		try {
			const result = await renderPage(src, 'App', { items: [{ id: 1 }, { id: 2 }] }, new Map(), { hydrate: true, markerless: true });
			expect(result.body).toBe('<ul><li>1</li><li>2</li></ul>');
			expect(result.body).not.toContain('data-vsk-key');
			expect(result.body).not.toContain('<!--vsk');
		} finally {
			setVskMarkerless(false);
			setVskHydrate(false);
		}
	});

	// A `key` prop on a component call is honored as the map key: the SSR side
	// still renders the plain body template (keys never reach the DOM in
	// markerless mode) and the client keyed path claims by key.
	it('markerless component-rooted keyed maps render the plain body with no key markers', async () => {
		const src = `
			component ItemRow(props: { id: number }) {
				<li data-id={props.id}>{props.id}</li>
			}
			component App(props: { items: { id: number }[] }) {
				<ul>
					{props.items.map((it) => <ItemRow key={it.id} id={it.id} />)}
				</ul>
			}
		`;
		setVskMarkerless(true);
		try {
			const result = await renderPage(src, 'App', { items: [{ id: 1 }, { id: 2 }] }, new Map(), { hydrate: true, markerless: true });
			expect(result.body).toBe('<ul><li data-id="1">1</li><li data-id="2">2</li></ul>');
			expect(result.body).not.toContain('data-vsk-key');
			expect(result.body).not.toContain('<!--vsk');
		} finally {
			setVskMarkerless(false);
			setVskHydrate(false);
		}
	});

	it('markerless layout slots drop slot boundary comments', async () => {
		const src = `
			component Layout(props: { children: unknown }) {
				<main>{props.children}</main>
			}
		`;
		setVskMarkerless(true);
		try {
			const result = await renderPage(src, 'Layout', { children: 'slot' }, new Map(), { hydrate: true, markerless: true });
			expect(result.body).not.toContain('vsk-slot');
			expect(result.body).not.toContain('<!--vsk');
			expect(result.body).toBe('<main>slot</main>');
		} finally {
			setVskMarkerless(false);
			setVskHydrate(false);
		}
	});

	it('markerless component calls drop the c: component marker', async () => {
		const src = `
			component Inner(props: { label: string }) {
				<span>{props.label}</span>
			}
			component App(props) {
				<Inner label="hi" />
			}
		`;
		setVskMarkerless(true);
		try {
			const result = await renderPage(src, 'App', {}, new Map(), { hydrate: true, markerless: true });
			expect(result.body).not.toContain('<!--vsk');
			expect(result.body).toBe('<span>hi</span>');
		} finally {
			setVskMarkerless(false);
			setVskHydrate(false);
		}
	});

	// Full-surface zero-marker invariant: across every SSR emitter (static
	// nodes, dynamic text, ternaries, keyed maps, component borders, events,
	// islands, slots/layouts) a markerless hydrate render must ship ZERO vsk
	// comments, ZERO `data-vsk-*` attributes, and zero HTML comments. User-
	// authored attributes (data-id/data-user) survive untouched.
	it('markerless full expression/statement surface emits zero vsk markers/attrs', async () => {
		const src = `
			component Child(props: { x: string }) { <span data-user={props.x}>{props.x}</span> }
			component StaticChild() { <strong class="s">static</strong> }
			component Chip client(props: { label: string }) { <span class="chip">{props.label}</span> }
			component Section(props: { children: unknown }) { <section class="sec">{props.children}</section> }
			export default component App(props) {
				const &[n] = track(3);
				const &[open] = track(true);
				const &[items] = track([{ id: 1, a: 'A' }, { id: 2, a: 'B' }]);
				let lvl = 2;
				let total = 0;
				<div id="root">
					<h1 class="title">{n}</h1>
					{open ? <em class="yes">on</em> : <em class="no">off</em>}
					{items.map((it) => <li key={it.id} data-id={it.id}>{it.a}</li>)}
					<Child x="hi" />
					<StaticChild />
					<button onClick={() => {}}>go</button>
					<Chip label="iso" />
					<Section><b>inner</b></Section>
					while (total < 1) { <i class="w">w{total}</i>; total += 1; }
					if (lvl === 2) { <em class="z2">two</em> } else { <em class="zx">x</em> }
					<p class="static">note</p>
					<em>{lvl}</em>
				</div>
			}
		`;
		setVskMarkerless(true);
		try {
			const result = await renderPage(src, 'App', {}, new Map(), { hydrate: true, markerless: true });
			expect(result.body).not.toContain('vsk');
			expect(result.body).not.toContain('<!--');
			expect(result.body).not.toContain('data-vsk');
			// User-authored dynamic/static attrs are untouched.
			expect(result.body).toContain('data-id="1"');
			expect(result.body).toContain('data-user="hi"');
			// The feature surface renders exactly (structural cursor target).
			expect(result.body).toBe(
				'<div id="root"><h1 class="title">3</h1><em class="yes">on</em>' +
				'<li data-id="1">A</li><li data-id="2">B</li>' +
				'<span data-user="hi">hi</span><strong class="s">static</strong><button>go</button>' +
				'<span class="chip">iso</span><section class="sec"><b>inner</b></section>' +
				'<i class="w">w0</i><em class="z2">two</em><p class="static">note</p><em>2</em></div>'
			);
		} finally {
			setVskMarkerless(false);
			setVskHydrate(false);
		}
	});

	it('markerless full-page render (document + scripts) emits zero vsk markers/attrs', async () => {
		const src = `
			export default component App(props) {
				const &[items] = track([{ id: 1 }, { id: 2 }]);
				<ul>{items.map((it) => <li key={it.id}>{it.id}</li>)}</ul>
			}
		`;
		setVskMarkerless(true);
		try {
			const html = await renderFullPage(src, 'App', {}, new Map(), { hydrate: true, markerless: true });
			expect(html).not.toContain('vsk');
			expect(html).not.toContain('<!--');
			expect(html).not.toContain('data-vsk');
			// prettifyHtml reformats the body; assert the surface instead.
			expect(html).toContain('<div id="root">');
			expect(html.replace(/\s+/g, '')).toContain('<ul><li>1</li><li>2</li></ul>');
		} finally {
			setVskMarkerless(false);
			setVskHydrate(false);
		}
	});
});

describe('Statement-mode guard-clause early return', () => {
	it('guard taken renders only guard output', () => {
		const html = render(`
			component App(props: { ok: boolean }) {
				if (!props.ok) {
					return <div>missing</div>;
				}
				<div>found</div>
			}
		`, 'App', { ok: false });
		expect(html).toBe('<div>missing</div>');
	});
	it('guard not taken renders rest', () => {
		const html = render(`
			component App(props: { ok: boolean }) {
				if (!props.ok) {
					return <div>missing</div>;
				}
				<div>found</div>
			}
		`, 'App', { ok: true });
		expect(html).toBe('<div>found</div>');
	});
	it('literal-false guard renders rest', () => {
		const html = render(`
			component App {
				if (false) {
					return <div>never</div>;
				}
				<div>always</div>
			}
		`, 'App');
		expect(html).toBe('<div>always</div>');
	});
	it('statements after guard use narrowed values (lookup pattern)', () => {
		const src = `
			const getDoc = (slug) => slug === 'a' ? { title: 'A' } : undefined;
			component App(props: { slug: string }) {
				const doc = getDoc(props.slug);
				if (!doc) {
					return <div>404</div>;
				}
				<div>{doc.title}</div>
			}
		`;
		expect(render(src, 'App', { slug: 'nope' })).toBe('<div>404</div>');
		expect(render(src, 'App', { slug: 'a' })).toBe('<div>A</div>');
	});
	it('bare return guard renders nothing when taken (VersionBadge shape)', () => {
		// `if (c) return` has no argument — it must still short-circuit, with
		// later roots scoped into the not-taken branch.
		const src = `
			component App(props: { show: boolean }) {
				if (!props.show) return
				<span>v{props.ver}</span>
			}
		`;
		expect(render(src, 'App', { show: false, ver: '0.2.33' })).toBe('');
		expect(render(src, 'App', { show: true, ver: '0.2.33' })).toBe('<span>v0.2.33</span>');
	});
	it('bare return guard in brace form renders nothing when taken', () => {
		const src = `
			component App(props: { show: boolean }) {
				if (!props.show) {
					return
				}
				<div>found</div>
			}
		`;
		expect(render(src, 'App', { show: false })).toBe('');
		expect(render(src, 'App', { show: true })).toBe('<div>found</div>');
	});
	it('multiple guards fold right', () => {
		const src = `
			component App(props: { n: number }) {
				if (props.n === 1) {
					return <div>one</div>;
				}
				if (props.n === 2) {
					return <div>two</div>;
				}
				<div>other</div>
			}
		`;
		expect(render(src, 'App', { n: 1 })).toBe('<div>one</div>');
		expect(render(src, 'App', { n: 2 })).toBe('<div>two</div>');
		expect(render(src, 'App', { n: 3 })).toBe('<div>other</div>');
	});
	it('if/else with returns in both branches still works', () => {
		const src = `
			component App(props: { ok: boolean }) {
				if (props.ok) {
					return <div>yes</div>;
				} else {
					return <div>no</div>;
				}
			}
		`;
		expect(render(src, 'App', { ok: true })).toBe('<div>yes</div>');
		expect(render(src, 'App', { ok: false })).toBe('<div>no</div>');
	});
});

describe('Dynamic component tags — SSR invokes the value', () => {
	it('member-expression tag renders value output (expression)', () => {
		const html = render(`
			const Check = (props) => '<svg class="' + props.class + '"></svg>';
			const items = [{ icon: Check }];
			component App { return <div>{items.map((it) => <it.icon class="x" />)}</div>; }
		`, 'App');
		expect(html).toBe('<div><svg class="x"></svg></div>');
	});
	it('member-expression tag renders value output (statement)', () => {
		const html = render(`
			const Check = (props) => '<b>' + props.t + '</b>';
			const items = [{ icon: Check }];
			component App { <div>for (const it of items) { <it.icon t="y" /> }</div> }
		`, 'App');
		expect(html).toBe('<div><b>y</b></div>');
	});
	it('top-level bound component renders value output (expression)', () => {
		const html = render(`
			const MyIcon = (props) => '<i>' + props.label + '</i>';
			component App { return <div><MyIcon label="hi" /></div>; }
		`, 'App');
		expect(html).toBe('<div><i>hi</i></div>');
	});
	it('top-level bound component renders value output (statement)', () => {
		const html = render(`
			const MyIcon = (props) => '<i>' + props.label + '</i>';
			component App { <div><MyIcon label="hi" /></div> }
		`, 'App');
		expect(html).toBe('<div><i>hi</i></div>');
	});
	it('same-file component still renders via registry (expression + statement)', () => {
		expect(render(`
			component Inner { return <span>hi</span>; }
			component App { return <div><Inner /></div>; }
		`, 'App')).toBe('<div><span>hi</span></div>');
		expect(render(`
			component Inner { <span>hi</span> }
			component App { <div><Inner /></div> }
		`, 'App')).toBe('<div><span>hi</span></div>');
	});
	it('component declaration wins over same-named top-level binding', () => {
		const html = render(`
			const Foo = (props) => 'const-value';
			component Foo { return <span>comp-value</span>; }
			component App { return <div><Foo /></div>; }
		`, 'App');
		expect(html).toBe('<div><span>comp-value</span></div>');
	});
});

// ============================================================
// Cross-File Scope Isolation (callee __veskScope)
// Two `.vsk` files declaring the same top-level name must each SSR
// their OWN value — the hoist-first-wins merge must not leak one
// file's binding into another component. Covered in both body modes.
// ============================================================
describe('Cross-File Scope Isolation', () => {
	function writeFiles(files: Record<string, string>): { dir: string; paths: Record<string, string> } {
		const dir = mkdtempSync(join(tmpdir(), 'vesk-scope-'));
		const paths: Record<string, string> = {};
		for (const [name, src] of Object.entries(files)) {
			const p = join(dir, name);
			writeFileSync(p, src);
			paths[name] = p;
		}
		return { dir, paths };
	}
	it('sibling files with colliding top-level names render own values (expression + statement)', async () => {
		const { dir, paths } = writeFiles({
			// expression-mode body
			'alpha.vsk': `const stages = ['alpha-one', 'alpha-two'];\ncomponent Alpha { return <span>{stages[1]}</span>; }\n`,
			// statement-mode body (bare JSX)
			'beta.vsk': `const stages = ['beta-one', 'beta-two'];\ncomponent Beta { <span>{stages[1]}</span> }\n`,
			// beta imported FIRST so alpha is the merge loser pre-fix
			'page.vsk': `import { Beta } from './beta.vsk'\nimport { Alpha } from './alpha.vsk'\ncomponent Home { return <div><Alpha /><Beta /></div>; }\n`,
		});
		try {
			const src = readFileSync(paths['page.vsk'], 'utf-8');
			const out = await renderPage(src, 'Home', {}, new Map(), { sourcePath: paths['page.vsk'] });
			const body = typeof out === 'string' ? out : (out as { body: string }).body;
			expect(body).toBe('<div><span>alpha-two</span><span>beta-two</span></div>');
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});
	it('reversed import order still isolates scopes', async () => {
		const { dir, paths } = writeFiles({
			'alpha.vsk': `const stages = ['alpha-one', 'alpha-two'];\ncomponent Alpha { <span>{stages[0]}</span> }\n`,
			'beta.vsk': `const stages = ['beta-one', 'beta-two'];\ncomponent Beta { return <span>{stages[0]}</span>; }\n`,
			'page.vsk': `import { Alpha } from './alpha.vsk'\nimport { Beta } from './beta.vsk'\ncomponent Home { return <div><Alpha /><Beta /></div>; }\n`,
		});
		try {
			const src = readFileSync(paths['page.vsk'], 'utf-8');
			const out = await renderPage(src, 'Home', {}, new Map(), { sourcePath: paths['page.vsk'] });
			const body = typeof out === 'string' ? out : (out as { body: string }).body;
			expect(body).toBe('<div><span>alpha-one</span><span>beta-one</span></div>');
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});
	it('depth-2 nesting isolates scopes at every level', async () => {
		const { dir, paths } = writeFiles({
			'leaf.vsk': `const tag = 'leaf';\ncomponent Leaf { return <i>{tag}</i>; }\n`,
			'mid.vsk': `import { Leaf } from './leaf.vsk'\nconst tag = 'mid';\ncomponent Mid { <b>{tag}<Leaf /></b> }\n`,
			'page.vsk': `import { Mid } from './mid.vsk'\nconst tag = 'page';\ncomponent Home { return <div>{tag}<Mid /></div>; }\n`,
		});
		try {
			const src = readFileSync(paths['page.vsk'], 'utf-8');
			const out = await renderPage(src, 'Home', {}, new Map(), { sourcePath: paths['page.vsk'] });
			const body = typeof out === 'string' ? out : (out as { body: string }).body;
			expect(body).toBe('<div>page<b>mid<i>leaf</i></b></div>');
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});
});

console.log(`\n${'='.repeat(50)}`);
describe('Dynamic attribute undefined/false omission', () => {
	it('omits attributes whose expression is undefined', () => {
		expect(render('component App(props: { d?: boolean }) { return <button disabled={props.d}>x</button>; }', 'App', { d: undefined })).toBe('<button>x</button>');
	});
	it('omits attributes whose expression is false', () => {
		expect(render('component App(props: { d?: boolean }) { return <button disabled={props.d}>x</button>; }', 'App', { d: false })).toBe('<button>x</button>');
	});
	it('emits attribute with its value when true', () => {
		expect(render('component App(props: { d?: boolean }) { return <button disabled={props.d}>x</button>; }', 'App', { d: true })).toBe('<button disabled="true">x</button>');
	});
	it('emits attribute with its string value', () => {
		expect(render('component App(props: { a?: string }) { return <div aria-expanded={props.a}>x</div>; }', 'App', { a: 'true' })).toBe('<div aria-expanded="true">x</div>');
	});
	it('omits nullish class bindings', () => {
		expect(render('component App(props: { c?: string }) { return <div class={props.c}>x</div>; }', 'App', {})).toBe('<div>x</div>');
	});
	it('keeps static attributes when a dynamic sibling is omitted', () => {
		expect(render('component App(props: { d?: boolean }) { return <button class="btn" disabled={props.d}>x</button>; }', 'App', {})).toBe('<button class="btn">x</button>');
	});
	it('omits undefined bindings on self-closing tags', () => {
		expect(render('component App(props: { d?: boolean }) { return <input disabled={props.d} />; }', 'App', {})).toBe('<input />');
	});
	it('avoids recreating static output when all dynamic attrs are omitted', () => {
		const html = render('component App(props: { d?: boolean }) { return <button class="btn" disabled={props.d}>x</button>; }', 'App', { d: false });
		expect(html).toBe('<button class="btn">x</button>');
		expect(html.indexOf('undefined')).toBe(-1);
	});
});

// ─────────────────────────────────────────────────────────────────────────────
// Self-closing JSX is not self-closing HTML.
//
// Two bugs, both invisible in the source and both found by reading served
// markup rather than by writing a test:
///
///   1. `<div class="dot" />` was emitted verbatim. The HTML parser IGNORES the
///      trailing slash on a non-void element, so this opens a `<div>` and every
///      following sibling becomes its child. The client's `createElement` builds
///      a real element, so the served structure and the client structure
///      disagreed — the DOM was wrong before hydration even started.
///
///   2. On a self-closed element, dynamic attributes were appended AFTER the
///      tag (`<img /> src="..."`), where the parser drops them. A
///      `style={{ backgroundColor: accent }}` on a decorative dot simply never
///      appeared in the served page.
///
/// Void elements must keep `/>`, and so must anything inside `<svg>`/`<math>`,
/// where self-closing syntax IS part of the content model.
// ─────────────────────────────────────────────────────────────────────────────
describe('self-closing elements in SSR output', () => {
	it('emits an explicit end tag for a self-closed non-void element', () => {
		expect(render('component App { return <div class="dot" />; }', 'App')).toBe('<div class="dot"></div>');
	});
	it('does the same for every non-void HTML tag', () => {
		for (const tag of ['span', 'div', 'p', 'section', 'button', 'a', 'label']) {
			expect(render(`component App { return <${tag} class="x" />; }`, 'App')).toBe(`<${tag} class="x"></${tag}>`);
		}
	});
	it('keeps following siblings as siblings, not children', () => {
		const html = render('component App { return <div><div class="a" /><span>after</span></div>; }', 'App');
		expect(html).toBe('<div><div class="a"></div><span>after</span></div>');
		// The regression signature: `<span>` nested inside the dot.
		expect(html.indexOf('<div class="a"><span>')).toBe(-1);
	});
	it('keeps `/>` for void elements', () => {
		expect(render('component App { return <img src="/x.png" />; }', 'App')).toBe('<img src="/x.png" />');
		expect(render('component App { return <br />; }', 'App')).toBe('<br />');
		expect(render('component App { return <p>a<br />b</p>; }', 'App')).toBe('<p>a<br />b</p>');
	});
	it('keeps `/>` for SVG children, where self-closing is valid', () => {
		expect(render('component App { return <svg viewBox="0 0 24 24"><path d="M1 1" /></svg>; }', 'App'))
			.toBe('<svg viewBox="0 0 24 24"><path d="M1 1" /></svg>');
		expect(render('component App { return <svg><circle cx="1" /></svg>; }', 'App'))
			.toBe('<svg><circle cx="1" /></svg>');
	});
	it('places a DYNAMIC attribute inside the tag, not after it', () => {
		const html = render('component App(props: { c: string }) { return <div class="dot" style={{ backgroundColor: props.c }} />; }', 'App', { c: '#f00' });
		expect(html).toBe('<div class="dot" style="background-color:#f00;"></div>');
		// The old shape put the attribute after the tag, where it was dropped.
		expect(html.indexOf('"></div> style=')).toBe(-1);
	});
	it('places a dynamic attribute inside a VOID tag', () => {
		const html = render('component App(props: { s: string }) { return <img src={props.s} />; }', 'App', { s: '/x.png' });
		expect(html).toBe('<img src="/x.png" />');
		expect(html.indexOf('/> src=')).toBe(-1);
	});
	it('places a dynamic attribute inside an SVG child', () => {
		const html = render('component App(props: { d: string }) { return <svg><path d={props.d} /></svg>; }', 'App', { d: 'M1 1' });
		expect(html).toBe('<svg><path d="M1 1" /></svg>');
	});
	it('handles a dynamic class AND style together on a self-closed element', () => {
		const html = render('component App(props: { c: string; s: string }) { return <div class={props.c} style={{ backgroundColor: props.s }} />; }', 'App', { c: 'dot', s: '#0f0' });
		expect(html).toBe('<div class="dot" style="background-color:#0f0;"></div>');
	});
	it('keeps the leading dash for vendor-prefixed style keys', () => {
		const html = render('component App(props: { t: string }) { return <div style={{ WebkitTransform: props.t }} />; }', 'App', { t: 'rotate(1deg)' });
		expect(html).toBe('<div style="-webkit-transform:rotate(1deg);"></div>');
	});
	it('still nests children normally inside a non-void element', () => {
		expect(render('component App { return <div><span>a</span></div>; }', 'App')).toBe('<div><span>a</span></div>');
	});
});
describe('AOT hydrate — serverless module resolution', () => {
	it('resolves @vesk/runtime through the SSR runtime when the build dir is gone', async () => {
		// Serverless hosts build at one absolute path and run at another, so a
		// bundled module's `dir` is a dead path at request time. A module that
		// imports the runtime must still hydrate from the in-memory runtime
		// instance instead of a filesystem require.
		const dir = mkdtempSync(join(tmpdir(), 'vesk-hydrate-'));
		writeFileSync(join(dir, 'lib.ts'), "import { createStore } from '@vesk/runtime/store';\nexport const store = createStore({ n: 41 });\n");
		writeFileSync(join(dir, 'page.vsk'), "import { store } from './lib.ts';\nexport component Page() { <p>{store.get().n + 1}</p> }\n");
		const registry = new ModuleRegistry();
		const plan = precompileFile(
			readFileSync(join(dir, 'page.vsk'), 'utf-8'),
			join(dir, 'page.vsk'),
			registry,
		);
		for (const m of plan.modules) m.dir = join(dir, 'vanished');
		rmSync(dir, { recursive: true, force: true });
		const cached = hydratePrecompile(plan, registry.modules());
		const result = await renderPage('', 'Page', {}, new Map(), { hydrate: true, cached });
		expect(result.body).toContain('42');
	});
});

describe('AOT hydrate — shared plan refs', () => {
	it('resolves subFiles from the shared plan registry', () => {
		const dir = mkdtempSync(join(tmpdir(), 'vesk-planref-'));
		writeFileSync(join(dir, 'Child.vsk'), 'component Child() { <b>child</b> }\n');
		writeFileSync(
			join(dir, 'page.vsk'),
			"import { Child } from './Child.vsk'\nexport component Page() { <div><Child /></div> }\n",
		);
		const registry = new ModuleRegistry();
		const plan = precompileFile(
			readFileSync(join(dir, 'page.vsk'), 'utf-8'),
			join(dir, 'page.vsk'),
			registry,
		);
		expect(plan.subFiles.length > 0).toBe(true);
		const shared: Record<number, any> = {};
		plan.subFiles.forEach((sub, id) => {
			shared[id] = sub.plan;
			(sub.plan as any) = { __vskPlanRef: id };
		});
		const cached = hydratePrecompile(plan, registry.modules(), shared);
		expect(cached.componentMap.has('Child')).toBe(true);
		rmSync(dir, { recursive: true, force: true });
	});
});

describe('AOT plan — file source dedup', () => {
	it('stores the whole file source once, not on every IR node', () => {
		// Regression: Expression/RuntimeStatement.source holds the WHOLE file
		// source, and serializing it per node duplicated it hundreds of times
		// per plan (~80% of a large SSR function) — the serverless-build OOM.
		const source = [
			'component Widget(props) {',
			'\tconst &[n] = track(props.n ?? 0)',
			'\tconst label = `count ${get(n)}`',
			'\t<div class="w"><span>{label}</span><button onclick={() => set(n, get(n) + 1)}>{get(n) + 1}</button></div>',
			'}',
			'',
		].join('\n');
		const plan = precompileFile(source, '/app/does-not-exist/Widget.vsk');
		const json = JSON.stringify(plan);
		const escaped = JSON.stringify(source).slice(1, -1);
		const occurrences = json.split(escaped).length - 1;
		expect(occurrences).toBe(1);
		expect(json).toContain('"source":true');
	});

	it('restores Expression/RuntimeStatement.source on hydrate', () => {
		const source = 'component A(props) {\n\tconst x = 1 + 2\n\tconst y = x * 3\n\t<p>{y}</p>\n}\n';
		const plan = precompileFile(source, '/app/does-not-exist/A.vsk');
		const ir = irFromJSON(plan.ir) as { components: Array<{ body: unknown[] }> };
		const nodes: Array<{ source?: unknown }> = [];
		(function walk(n: unknown) {
			if (!n || typeof n !== 'object') return;
			if (Array.isArray(n)) { n.forEach(walk); return; }
			nodes.push(n as { source?: unknown });
			for (const v of Object.values(n)) walk(v);
		})(ir.components[0].body);
		expect(nodes.some((n) => n.source === source)).toBe(true);
		expect(nodes.some((n) => n.source === true)).toBe(false);
	});

	it('round-trips irToJSON/irFromJSON with source restored on marked nodes', () => {
		const source = 'component B() {\n\tconst v = 40 + 2\n\t<i>{v}</i>\n}\n';
		const ir = generateIR(parse(source), source, undefined);
		const revived = irFromJSON(irToJSON(ir)) as { components: Array<{ body: unknown[] }> };
		const nodes: Array<{ source?: unknown }> = [];
		(function walk(n: unknown) {
			if (!n || typeof n !== 'object') return;
			if (Array.isArray(n)) { n.forEach(walk); return; }
			nodes.push(n as { source?: unknown });
			for (const v of Object.values(n)) walk(v);
		})(revived.components[0].body);
		expect(nodes.some((n) => n.source === source)).toBe(true);
		expect(nodes.some((n) => n.source === true)).toBe(false);
	});
});

asyncChain.then(() => {
	console.log(`Results: ${passed} passed, ${failed} failed, ${passed + failed} total`);
	if (failed > 0) process.exit(1);
	else console.log('All tests passed!');
});
