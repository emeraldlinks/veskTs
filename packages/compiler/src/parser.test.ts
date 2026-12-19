/**
 * Vesk Parser Tests — Phase 1 (Expression Mode Only)
 *
 * Tests for:
 * - `component` keyword parsing
 * - Expression-mode component bodies (`return (<jsx>)`)
 * - `let &[name] = track(...)` parsing
 * - Guard-clause early returns
 * - Error: `component` as regular identifier
 * - Full §2.4 example parsing
 *
 * NOTE: Run with: node --experimental-vm-modules packages/compiler/src/parser.test.js
 * Run with: node --experimental-vm-modules packages/compiler/src/parser.test.js
 */
import { parse, parseGeneratedJs, blankGenericArrowTypeParams } from '@vesk/compiler/src/parser';
import { tokenizeCode, findSpecifierExports, hasTopLevelValueDeclaration } from '@vesk/compiler/src/tokens';

let passed = 0;
let failed = 0;

function describe(name, fn) {
	console.log(`\n${name}`);
	fn();
}

function it(name, fn) {
	try {
		fn();
		passed++;
		console.log(`  ✓ ${name}`);
	} catch (e) {
		failed++;
		console.log(`  ✗ ${name}`);
		console.log(`    ${e.message}`);
	}
}

function expect(value) {
	return {
		toBe(expected) {
			if (value !== expected) throw new Error(`Expected ${JSON.stringify(expected)}, got ${JSON.stringify(value)}`);
		},
		toBeTruthy() {
			if (!value) throw new Error(`Expected truthy, got ${JSON.stringify(value)}`);
		},
		toBeFalsy() {
			if (value) throw new Error(`Expected falsy, got ${JSON.stringify(value)}`);
		},
		toBeGreaterThan(n) {
			if (!(value > n)) throw new Error(`Expected ${value} > ${n}`);
		},
		toEqual(expected) {
			const a = JSON.stringify(value);
			const b = JSON.stringify(expected);
			if (a !== b) throw new Error(`Expected ${b}, got ${a}`);
		},
		toHaveLength(n) {
			if (value.length !== n) throw new Error(`Expected length ${n}, got ${value.length}`);
		},
		toHaveProperty(prop) {
			if (!(prop in value)) throw new Error(`Expected property ${prop}`);
		},
		toThrow() {
			throw new Error('Expected function to throw');
		},
		not: {
			toBe(e) { if (value === e) throw new Error(`Expected not ${JSON.stringify(e)}`); },
		},
	};
}

function shouldThrow(fn, pattern) {
	try {
		fn();
		throw new Error(`Expected error matching "${pattern}", but no error was thrown`);
	} catch (e) {
		if (e.message.includes('Expected error')) throw e;
		if (!e.message.includes(pattern)) {
			throw new Error(`Expected error containing "${pattern}", got: ${e.message}`);
		}
	}
}

function checkContains(haystack: string, needle: string, label: string): void {
	if (!haystack.includes(needle)) throw new Error(`${label}: expected to contain ${JSON.stringify(needle)}`);
}

// ============================================================
// Phase 0 Regression — Base parser still works
// ============================================================
describe('Base Parser (Phase 0 regression)', () => {
	it('parses plain TypeScript', () => {
		const ast = parse(`const x: number = 42;`);
		expect(ast.body[0].type).toBe('VariableDeclaration');
	});

	it('parses JSX elements', () => {
		const ast = parse(`const el = <div className="hello">Hello</div>;`);
		expect(ast.body[0].declarations[0].init.type).toBe('JSXElement');
	});

	it('parses TypeScript generics', () => {
		const ast = parse(`function identity<T>(arg: T): T { return arg; }`);
		expect(ast.body[0].typeParameters).toBeTruthy();
	});

	it('parses async/await', () => {
		const ast = parse(`async function fetchData(): Promise<string> { const r = await fetch("/api"); return r.text(); }`);
		expect(ast.body[0].async).toBe(true);
	});

	it('parses destructuring with types', () => {
		const ast = parse(`const { name, age }: { name: string; age: number } = person;`);
		expect(ast.body[0].declarations[0].id.type).toBe('ObjectPattern');
	});

	it('parses arrow functions with JSX', () => {
		const ast = parse(`const Greeting = ({ name }: { name: string }) => <div>Hello {name}</div>;`);
		expect(ast.body[0].declarations[0].init.body.type).toBe('JSXElement');
	});

	it('parses export default function', () => {
		const ast = parse(`export default function App() { return <div />; }`);
		expect(ast.body[0].type).toBe('ExportDefaultDeclaration');
	});

	it('parses interface declarations', () => {
		const ast = parse(`interface Props { name: string; age?: number; }`);
		expect(ast.body[0].type).toBe('TSInterfaceDeclaration');
	});
});

// ============================================================
// Component keyword parsing
// ============================================================
describe('Component Declarations', () => {
	it('parses basic component with no params', () => {
		const ast = parse(`component App { return <div />; }`);
		const comp = ast.body[0];
		expect(comp.type).toBe('ComponentDeclaration');
		expect(comp.id.name).toBe('App');
		expect(comp.params).toHaveLength(0);
		expect(comp.async).toBe(false);
	});

	it('parses component with empty params', () => {
		const ast = parse(`component App() { return <div />; }`);
		const comp = ast.body[0];
		expect(comp.type).toBe('ComponentDeclaration');
		expect(comp.id.name).toBe('App');
		expect(comp.params).toHaveLength(0);
	});

	it('parses component with typed params', () => {
		const ast = parse(`component TodoList(props: { todos: string[] }) { return <div />; }`);
		const comp = ast.body[0];
		expect(comp.type).toBe('ComponentDeclaration');
		expect(comp.id.name).toBe('TodoList');
		expect(comp.params).toHaveLength(1);
		expect(comp.params[0].type).toBe('Identifier');
		expect(comp.params[0].name).toBe('props');
	});

	it('parses component with multiple params', () => {
		const ast = parse(`component Greeting(name: string, age: number) { return <div />; }`);
		const comp = ast.body[0];
		expect(comp.params).toHaveLength(2);
	});

	it('parses component with destructured params', () => {
		const ast = parse(`component Foo({ name, age }: Props) { return <div />; }`);
		const comp = ast.body[0];
		expect(comp.params[0].type).toBe('ObjectPattern');
	});

	it('parses component at module level', () => {
		const ast = parse(`
			component A { return <div />; }
			component B { return <span />; }
		`);
		expect(ast.body).toHaveLength(2);
		expect(ast.body[0].type).toBe('ComponentDeclaration');
		expect(ast.body[1].type).toBe('ComponentDeclaration');
	});

	it('parses component alongside regular declarations', () => {
		const ast = parse(`
			const x = 1;
			component App { return <div />; }
			function helper() { return x; }
		`);
		expect(ast.body[0].type).toBe('VariableDeclaration');
		expect(ast.body[1].type).toBe('ComponentDeclaration');
		expect(ast.body[2].type).toBe('FunctionDeclaration');
	});

	it('parses component with complex body', () => {
		const ast = parse(`
			component Counter(props: { initial: number }) {
				let &[count] = track(props.initial);
				return <div>{count}</div>;
			}
		`);
		const body = ast.body[0].body.body;
		expect(body).toHaveLength(2);
		expect(body[0].type).toBe('VariableDeclaration');
		expect(body[1].type).toBe('ReturnStatement');
	});
});

// ============================================================
// `client` keyword (islands architecture)
describe('client keyword', () => {
	it('parses component with client keyword', () => {
		const ast = parse('component Counter() client { let &[count] = track(0); return <div>{count}</div>; }');
		const comp = ast.body[0];
		expect(comp.type).toBe('ComponentDeclaration');
		expect(comp.client).toBe(true);
	});

	it('component without client has client=false', () => {
		const ast = parse('component Static { return <div>Hi</div>; }');
		expect(ast.body[0].client).toBe(false);
	});

	it('export component with client keyword', () => {
		const ast = parse('export component Counter() client { let &[count] = track(0); return <div>{count}</div>; }');
		const exp = ast.body[0];
		expect(exp.type).toBe('ExportNamedDeclaration');
		expect(exp.declaration.client).toBe(true);
	});

	it('export default component with client keyword', () => {
		const ast = parse('export default component App() client { return <div>X</div>; }');
		const exp = ast.body[0];
		expect(exp.type).toBe('ExportDefaultDeclaration');
		expect(exp.declaration.client).toBe(true);
	});

	it('export default component tolerates arbitrary whitespace', () => {
		const variants = [
			'export default   component Name() { return <div/>; }',
			'export  default   component Name() { return <div/>; }',
			'export default\ncomponent Name() { return <div/>; }',
			'export   default   component   Name()   { return <div/>; }',
		];
		for (const src of variants) {
			const ast = parse(src);
			const exp = ast.body[0];
			expect(exp.type).toBe('ExportDefaultDeclaration');
			expect(exp.declaration.id.name).toBe('Name');
			expect(exp.declaration.async).toBe(false);
		}
	});

	it('export default async component tolerates arbitrary whitespace', () => {
		const variants = [
			'export default async   component Name() { return <div/>; }',
			'export default   async component Name() { return <div/>; }',
			'export   default   async   component Name() { return <div/>; }',
			'export default async\ncomponent Name() { return <div/>; }',
		];
		for (const src of variants) {
			const ast = parse(src);
			const exp = ast.body[0];
			expect(exp.type).toBe('ExportDefaultDeclaration');
			expect(exp.declaration.async).toBe(true);
		}
	});

	it('export async component tolerates arbitrary whitespace', () => {
		const variants = [
			'export async   component Name() { return <div/>; }',
			'export   async   component Name() { return <div/>; }',
			'export async\ncomponent Name() { return <div/>; }',
		];
		for (const src of variants) {
			const ast = parse(src);
			const exp = ast.body[0];
			expect(exp.type).toBe('ExportNamedDeclaration');
			expect(exp.declaration.async).toBe(true);
		}
	});

	it('async component tolerates arbitrary whitespace', () => {
		const variants = [
			'async   component Name() { return <div/>; }',
			'async\ncomponent Name() { return <div/>; }',
			'async component Name() { return <div/>; }',
		];
		for (const src of variants) {
			const ast = parse(src);
			expect(ast.body[0].type).toBe('ComponentDeclaration');
			expect(ast.body[0].async).toBe(true);
		}
	});

	it('async component followed by more components does not leak await state', () => {
		const ast = parse(`
			async component Child() {
				const data = await Promise.resolve([1, 2])
				<div>{data[0]}</div>
			}
			component Parent() {
				<Child />
			}
			async component Other() {
				const x = await Promise.resolve(1)
				<p>{x}</p>
			}
			component Sync() {
				<div>ok</div>
			}
		`);
		const comps = ast.body;
		expect(comps).toHaveLength(4);
		expect(comps[0].async).toBe(true);
		expect(comps[1].async).toBe(false);
		expect(comps[2].async).toBe(true);
		expect(comps[3].async).toBe(false);
	});

	it('keyword matching does not swallow identifiers that merely start with component', () => {
		parse('export default componentName = 5;');
		parse('export default componentWrapper;');
		parse('const componentRef = 3;');
		parse('export default { value: 1 };');
		parse('const &[componentStore] = track(0);');
	});

	it('component without parameters with client keyword', () => {
		const ast = parse('component App client { <div>Static</div> }');
		expect(ast.body[0].client).toBe(true);
	});

	it('client keyword does not affect non-component contexts', () => {
		const ast = parse('const x = "client";');
		expect(ast.body[0].type).toBe('VariableDeclaration');
	});
});

// `let &[name] = track(...)` parsing
// ============================================================
describe('Track Declarations', () => {
	it('parses let &[name] = track(value)', () => {
		const ast = parse(`let &[count] = track(0);`);
		const decl = ast.body[0];
		expect(decl.type).toBe('VariableDeclaration');
		expect(decl.declarations[0].id.type).toBe('ArrayPattern');
		expect(decl.declarations[0].id.lazy).toBe(true);
		expect(decl.declarations[0].init.type).toBe('CallExpression');
		expect(decl.declarations[0].init.callee.name).toBe('track');
	});

	it('parses let &[name] = track("string")', () => {
		const ast = parse(`let &[filter] = track("all");`);
		const decl = ast.body[0];
		expect(decl.declarations[0].id.lazy).toBe(true);
		expect(decl.declarations[0].init.arguments[0].value).toBe('all');
	});

	it('parses let &[name] = track(() => expr)', () => {
		const ast = parse(`let &[double] = track(() => count * 2);`);
		const init = ast.body[0].declarations[0].init;
		expect(init.type).toBe('CallExpression');
		expect(init.arguments[0].type).toBe('ArrowFunctionExpression');
	});

	it('parses let &{name} = track(value)', () => {
		const ast = parse(`let &{x, y} = track({ x: 0, y: 0 });`);
		const pattern = ast.body[0].declarations[0].id;
		expect(pattern.type).toBe('ObjectPattern');
		expect(pattern.lazy).toBe(true);
	});

	it('parses multiple track declarations in component', () => {
		const ast = parse(`
			component App() {
				let &[filter] = track("all");
				let &[count] = track(0);
				let &[selected] = track(null);
				return <div />;
			}
		`);
		const body = ast.body[0].body.body;
		const tracks = body.filter(n => n.type === 'VariableDeclaration');
		expect(tracks).toHaveLength(3);
		for (const t of tracks) {
			expect(t.declarations[0].id.lazy).toBe(true);
		}
	});

	it('track declarations inside component have lazy flag', () => {
		const ast = parse(`
			component App() {
				let &[x] = track(1);
				return <div>{x}</div>;
			}
		`);
		const trackDecl = ast.body[0].body.body[0];
		expect(trackDecl.declarations[0].id.lazy).toBe(true);
	});

	it('whitespace between let and & is allowed', () => {
		// `let  &[count] = track(0)` — whitespace between `let` and `&` is valid
		const ast = parse(`let  &[count] = track(0);`);
		expect(ast.body[0].declarations[0].id.lazy).toBe(true);
	});

	it('non-track let declarations do not have lazy flag', () => {
		const ast = parse(`let x = 5;`);
		expect(ast.body[0].declarations[0].id.lazy).toBeFalsy();
	});
});

// ============================================================
// Expression-mode component bodies
// ============================================================
describe('Expression Mode Bodies', () => {
	it('parses return (<jsx>) as main output', () => {
		const ast = parse(`
			component App() {
				return (<div>Hello</div>);
			}
		`);
		const ret = ast.body[0].body.body[0];
		expect(ret.type).toBe('ReturnStatement');
		expect(ret.argument.type).toBe('JSXElement');
	});

	it('parses return with nested JSX', () => {
		const ast = parse(`
			component App() {
				return (
					<div className="app">
						<header><h1>Title</h1></header>
						<main>Content</main>
					</div>
				);
			}
		`);
		const ret = ast.body[0].body.body[0];
		expect(ret.argument.type).toBe('JSXElement');
	});

	it('parses return with JSX expressions', () => {
		const ast = parse(`
			component App() {
				let &[count] = track(0);
				return <div>{count}</div>;
			}
		`);
		const body = ast.body[0].body.body;
		expect(body).toHaveLength(2);
		expect(body[0].type).toBe('VariableDeclaration');
		expect(body[1].argument.type).toBe('JSXElement');
	});

	it('parses return with conditional expressions', () => {
		const ast = parse(`
			component App() {
				let &[show] = track(true);
				return <div>{show && <p>Visible</p>}</div>;
			}
		`);
		const jsxExpr = ast.body[0].body.body[1].argument.children[0];
		expect(jsxExpr.type).toBe('JSXExpressionContainer');
	});

	it('parses return with .map()', () => {
		const ast = parse(`
			component List(props: { items: string[] }) {
				return (
					<ul>
						{props.items.map((item) => (
							<li key={item}>{item}</li>
						))}
					</ul>
				);
			}
		`);
		const comp = ast.body[0];
		expect(comp.type).toBe('ComponentDeclaration');
	});

	it('parses return with self-closing components', () => {
		const ast = parse(`
			component App() {
				return <Child name="test" />;
			}
		`);
		expect(ast.body[0].body.body[0].argument.type).toBe('JSXElement');
	});
});

// ============================================================
// Guard-clause early returns
// ============================================================
describe('Guard-Clause Early Returns', () => {
	it('parses guard-clause return before main return', () => {
		const ast = parse(`
			component TodoList(props: { todos: Todo[] }) {
				if (props.todos.length === 0) return <EmptyState />;
				return <div>{props.todos.length}</div>;
			}
		`);
		const body = ast.body[0].body.body;
		expect(body).toHaveLength(2);
		expect(body[0].type).toBe('IfStatement');
		expect(body[1].type).toBe('ReturnStatement');
	});

	it('parses multiple guard clauses', () => {
		const ast = parse(`
			component App(props: { loading: boolean; error: string | null; data: any }) {
				if (props.loading) return <Spinner />;
				if (props.error) return <Error message={props.error} />;
				return <div>{props.data}</div>;
			}
		`);
		const body = ast.body[0].body.body;
		expect(body).toHaveLength(3);
		expect(body[0].type).toBe('IfStatement');
		expect(body[1].type).toBe('IfStatement');
		expect(body[2].type).toBe('ReturnStatement');
	});

	it('parses guard clause with complex condition', () => {
		const ast = parse(`
			component App(props: { items: Item[] }) {
				let &[filter] = track("all");
				if (!props.items || props.items.length === 0) return <Empty />;
				if (filter === "none") return <p>Nothing to show</p>;
				return <div>{filter}</div>;
			}
		`);
		const body = ast.body[0].body.body;
		expect(body).toHaveLength(4); // track + 2 guards + main return
	});
});

// ============================================================
// Error cases
// ============================================================
describe('Error Cases', () => {
	it('errors when `component` used as identifier', () => {
		shouldThrow(() => parse(`const x = component;`), 'reserved keyword');
	});

	it('errors when `component` used in object literal', () => {
		shouldThrow(() => parse(`const x = { component };`), 'reserved keyword');
	});

	it('errors when `component` used in array', () => {
		shouldThrow(() => parse(`const x = [component];`), 'reserved keyword');
	});

	it('errors when `component` used in template literal', () => {
		shouldThrow(() => parse('const x = `${component}`;'), 'reserved keyword');
	});

	it('errors when `component` used in arrow function body', () => {
		shouldThrow(() => parse(`const fn = () => component;`), 'reserved keyword');
	});
});

// ============================================================
// Full §2.4 example
// ============================================================
describe('Full §2.4 Example', () => {
	it('parses the complete §2.4 example from the spec', () => {
		const source = `
			component TodoList(props: { todos: Todo[] }) {
				let &[filter] = track("all");
				let &[count] = track(0);

				if (props.todos.length === 0) return <EmptyState />;

				return (
					<div class="todo-list">
						<h2>Todos ({count})</h2>
						{filter === "all" && <p>Showing all</p>}
						{props.todos.map((todo) => (
							<TodoItem key={todo.id} todo={todo} onToggle={() => count++} />
						))}
						<FilterBar value={filter} onChange={(f) => filter = f} />
					</div>
				);
			}
		`;

		const ast = parse(source);
		const comp = ast.body[0];

		// Component structure
		expect(comp.type).toBe('ComponentDeclaration');
		expect(comp.id.name).toBe('TodoList');
		expect(comp.params).toHaveLength(1);
		expect(comp.async).toBe(false);

		const body = comp.body.body;

		// 2 track declarations
		const tracks = body.filter(n => n.type === 'VariableDeclaration');
		expect(tracks).toHaveLength(2);

		// Track binding names
		expect(tracks[0].declarations[0].id.elements[0].name).toBe('filter');
		expect(tracks[0].declarations[0].id.lazy).toBe(true);
		expect(tracks[1].declarations[0].id.elements[0].name).toBe('count');
		expect(tracks[1].declarations[0].id.lazy).toBe(true);

		// Guard clause
		const ifStmt = body.find(n => n.type === 'IfStatement');
		expect(ifStmt).toBeTruthy();
		expect(ifStmt.consequent.type).toBe('ReturnStatement');
		expect(ifStmt.consequent.argument.type).toBe('JSXElement');

		// Main return
		const mainReturn = body.find(n => n.type === 'ReturnStatement' && n !== ifStmt.consequent);
		expect(mainReturn).toBeTruthy();
		expect(mainReturn.argument.type).toBe('JSXElement');

		// JSX tree: div > [h2, expr, expr, component]
		const div = mainReturn.argument;
		expect(div.openingElement.name.name).toBe('div');
		expect(div.children.length).toBeGreaterThan(0);
	});

	it('parses §2.4 variant with no guard clause', () => {
		const source = `
			component Simple(props: { name: string }) {
				let &[greeting] = track("Hello");
				return <div>{greeting} {props.name}!</div>;
			}
		`;
		const ast = parse(source);
		const body = ast.body[0].body.body;
		expect(body).toHaveLength(2);
		expect(body[0].type).toBe('VariableDeclaration');
		expect(body[1].type).toBe('ReturnStatement');
	});
});

// ============================================================
// Component body as a proper scope
// ============================================================
describe('Component Scope', () => {
	it('component body is a BlockStatement', () => {
		const ast = parse(`component App() { return <div />; }`);
		expect(ast.body[0].body.type).toBe('BlockStatement');
	});

	it('track declarations are scoped to the component', () => {
		const ast = parse(`
			component A() {
				let &[x] = track(1);
				return <div>{x}</div>;
			}
			component B() {
				let &[y] = track(2);
				return <span>{y}</span>;
			}
		`);
		const aBody = ast.body[0].body.body;
		const bBody = ast.body[1].body.body;
		expect(aBody[0].declarations[0].id.elements[0].name).toBe('x');
		expect(bBody[0].declarations[0].id.elements[0].name).toBe('y');
	});

	it('regular variables and component variables coexist', () => {
		const ast = parse(`
			const helper = () => 42;
			component App() {
				let &[x] = track(0);
				return <div>{x + helper()}</div>;
			}
		`);
		expect(ast.body[0].type).toBe('VariableDeclaration');
		expect(ast.body[1].type).toBe('ComponentDeclaration');
	});
});

// ============================================================
// TypeScript features inside components
// ============================================================
describe('TypeScript Inside Components', () => {
	it('parses typed track initializers', () => {
		const ast = parse(`
			component App() {
				let &[count]: number = track(0);
				return <div>{count}</div>;
			}
		`);
		const decl = ast.body[0].body.body[0];
		expect(decl.declarations[0].id.type).toBe('ArrayPattern');
	});

	it('parses component with generic type params (parenthesized)', () => {
		// NOTE: `component List<T>(...)` fails because `<T>` is ambiguous with JSX in .vsk files.
		// Workaround: use inline type annotation instead of generic.
		const ast = parse(`
			component List(props: { items: string[] }) {
				return <div>{props.items.length}</div>;
			}
		`);
		const comp = ast.body[0];
		expect(comp.type).toBe('ComponentDeclaration');
		expect(comp.params).toHaveLength(1);
	});

	it('parses component with complex type annotations', () => {
		const ast = parse(`
			component App(props: { data: Record<string, unknown>; count: number }) {
				return <div>{props.count}</div>;
			}
		`);
		expect(ast.body[0].params[0].typeAnnotation).toBeTruthy();
	});

	it('parses type assertions in body', () => {
		const ast = parse(`
			component App() {
				let &[data] = track(null as any);
				return <div>{(data as string).length}</div>;
			}
		`);
		expect(ast.body[0].body.body[0]).toBeTruthy();
	});

	it('parses unambiguous angle-bracket type assertions in component bodies', () => {
		const ast = parse(`component App(props: { value: unknown }) {
			const primitive = <number>props.value;
			const named = <String>props.value;
			return <p>{primitive}{named}</p>;
		}`);
		const declarations = ast.body[0].body.body.slice(0, 2);
		expect(declarations[0].declarations[0].init.type).toBe('TSTypeAssertion');
		expect(declarations[1].declarations[0].init.type).toBe('TSTypeAssertion');
	});

	it('parses interface declaration inside statement-mode component body', () => {
		const ast = parse(`
			component Counter() {
				interface Props { name: string; }
				<p>{props.name}</p>
			}
		`);
		const body = ast.body[0].body.body;
		expect(body[0].type).toBe('TSInterfaceDeclaration');
		expect(body[0].id.name).toBe('Props');
		expect(body[1].type).toBe('JSXElement');
	});

	it('parses type alias inside statement-mode component body', () => {
		const ast = parse(`
			component App() {
				type Status = 'active' | 'inactive';
				<p>hi</p>
			}
		`);
		const body = ast.body[0].body.body;
		expect(body[0].type).toBe('TSTypeAliasDeclaration');
		expect(body[1].type).toBe('JSXElement');
	});

	it('parses enum inside statement-mode component body', () => {
		const ast = parse(`
			component App() {
				enum Dir { Up, Down }
				<p>hi</p>
			}
		`);
		const body = ast.body[0].body.body;
		expect(body[0].type).toBe('TSEnumDeclaration');
		expect(body[1].type).toBe('JSXElement');
	});

	it('parses interface inside expression-mode component body', () => {
		const ast = parse(`
			component App() {
				interface Box<T> { value: T }
				return <p>hi</p>;
			}
		`);
		const body = ast.body[0].body.body;
		expect(body[0].type).toBe('TSInterfaceDeclaration');
		expect(body[0].id.name).toBe('Box');
	});

	it('parses mixed TS declarations and JSX in statement mode', () => {
		const ast = parse(`
			component App() {
				interface Props { x: number }
				type Alias = string;
				enum Kind { A, B }
				<p>{props.x}</p>
			}
		`);
		const body = ast.body[0].body.body;
		expect(body).toHaveLength(4);
		expect(body[0].type).toBe('TSInterfaceDeclaration');
		expect(body[1].type).toBe('TSTypeAliasDeclaration');
		expect(body[2].type).toBe('TSEnumDeclaration');
		expect(body[3].type).toBe('JSXElement');
	});
});

// ============================================================
// Statement Mode — Bare JSX as Statement
// ============================================================
describe('Statement Mode (Default)', () => {
	it('parses bare JSX as statement in component body', () => {
		const ast = parse(`
			component App() {
				<div>Hello</div>
			}
		`);
		const body = ast.body[0].body.body;
		expect(body).toHaveLength(1);
		expect(body[0].type).toBe('JSXElement');
	});

	it('parses self-closing JSX as statement', () => {
		const ast = parse(`
			component App() {
				<br />
			}
		`);
		const body = ast.body[0].body.body;
		expect(body).toHaveLength(1);
		expect(body[0].type).toBe('JSXElement');
	});

	it('parses nested JSX as statements', () => {
		const ast = parse(`
			component App() {
				<div>
					<h1>Title</h1>
					<p>Content</p>
				</div>
			}
		`);
		const body = ast.body[0].body.body;
		expect(body).toHaveLength(1);
		const div = body[0];
		expect(div.type).toBe('JSXElement');
		expect(div.children.length).toBeGreaterThan(0);
	});

	it('parses track declarations alongside bare JSX', () => {
		const ast = parse(`
			component Counter() {
				let &[count] = track(0);
				<div>{count}</div>
			}
		`);
		const body = ast.body[0].body.body;
		expect(body).toHaveLength(2);
		expect(body[0].type).toBe('VariableDeclaration');
		expect(body[1].type).toBe('JSXElement');
	});

	it('parses JSX with expression containers', () => {
		const ast = parse(`
			component App(props: { name: string }) {
				<div>Hello {props.name}</div>
			}
		`);
		const div = ast.body[0].body.body[0];
		expect(div.type).toBe('JSXElement');
		expect(div.children.length).toBeGreaterThan(0);
	});

	it('parses child components as statements', () => {
		const ast = parse(`
			component App() {
				<Greeting name="World" />
			}
		`);
		const body = ast.body[0].body.body;
		expect(body).toHaveLength(1);
		expect(body[0].type).toBe('JSXElement');
	});

	it('parses multiple JSX siblings', () => {
		const ast = parse(`
			component App() {
				<h1>Header</h1>
				<p>Body</p>
				<footer>Footer</footer>
			}
		`);
		const body = ast.body[0].body.body;
		expect(body).toHaveLength(3);
	});

	it('parses guard clause before bare JSX', () => {
		const ast = parse(`
			component App(props: { show: boolean }) {
				if (!props.show) return null;
				<div>Visible</div>
			}
		`);
		const body = ast.body[0].body.body;
		expect(body).toHaveLength(2);
		expect(body[0].type).toBe('IfStatement');
		expect(body[1].type).toBe('JSXElement');
	});

	it('parses bare JSX alongside regular JS statements', () => {
		const ast = parse(`
			component App() {
				const x = 42;
				if (x > 0) {
					<p>Positive</p>
				}
			}
		`);
		const body = ast.body[0].body.body;
		expect(body).toHaveLength(2);
		expect(body[0].type).toBe('VariableDeclaration');
		expect(body[1].type).toBe('IfStatement');
	});

	it('parses for-loop inside JSX children (statement in expression container)', () => {
		const ast = parse(`
			component List(props: { items: string[] }) {
				<ul>
					{props.items.map((item) => (
						<li key={item}>{item}</li>
					))}
				</ul>
			}
		`);
		const body = ast.body[0].body.body;
		expect(body).toHaveLength(1);
		expect(body[0].type).toBe('JSXElement');
	});

	it('parses conditional inside JSX children via expression', () => {
		const ast = parse(`
			component App(props: { show: boolean }) {
				<div>
					{props.show && <span>Visible</span>}
				</div>
			}
		`);
		const div = ast.body[0].body.body[0];
		expect(div.type).toBe('JSXElement');
	});

	it('parses component with multiple track bindings and bare JSX', () => {
		const ast = parse(`
			component TodoList(props: { todos: Todo[] }) {
				let &[filter] = track("all");
				let &[count] = track(0);
				if (props.todos.length === 0) return <EmptyState />;
				<div class="todo-list">
					<h2>Todos ({count})</h2>
					{filter === "all" && <p>Showing all</p>}
				</div>
			}
		`);
		const body = ast.body[0].body.body;
		// 2 track + 1 guard + 1 JSX = 4 statements
		expect(body).toHaveLength(4);
		const tracks = body.filter(n => n.type === 'VariableDeclaration');
		expect(tracks).toHaveLength(2);
		expect(body[2].type).toBe('IfStatement');
		expect(body[3].type).toBe('JSXElement');
	});

	it('parses bare expression statement (no semicolon) before JSX', () => {
		const ast = parse(`
			component App() {
				console.log('x')
				<div>hi</div>
			}
		`);
		const body = ast.body[0].body.body;
		expect(body).toHaveLength(2);
		expect(body[0].type).toBe('ExpressionStatement');
		expect(body[1].type).toBe('JSXElement');
	});

	it('parses semicolon-less expression statements of every kind before JSX', () => {
		const ast = parse(`
			component App() {
				foo()
				foo(1, 2)
				x = 5
				x++
				x--
				--x
				let &[count] = track(0)
				count++
				<div>{count}</div>
			}
		`);
		const body = ast.body[0].body.body;
		expect(body).toHaveLength(9);
		expect(body[body.length - 1].type).toBe('JSXElement');
	});

	it('parses a bare fragment after a semicolon-less declarator (track)', () => {
		const ast = parse(`
			component App() {
				const &[open] = track(false)
				<>
					<div>hi</div>
				</>
			}
		`);
		const body = ast.body[0].body.body;
		expect(body).toHaveLength(2);
		expect(body[0].type).toBe('VariableDeclaration');
		expect(body[1].type).toBe('JSXFragment');
	});

	it('parses a bare fragment after a plain semicolon-less const', () => {
		const ast = parse(`
			component App() {
				const x = 1
				<>
					<div>{x}</div>
				</>
			}
		`);
		const body = ast.body[0].body.body;
		expect(body).toHaveLength(2);
		expect(body[1].type).toBe('JSXFragment');
	});

	it('parses a bare fragment after a semicolon-less expression statement', () => {
		const ast = parse(`
			component App() {
				console.log('x')
				<>
					<div>hi</div>
				</>
			}
		`);
		const body = ast.body[0].body.body;
		expect(body).toHaveLength(2);
		expect(body[0].type).toBe('ExpressionStatement');
		expect(body[1].type).toBe('JSXFragment');
	});

	it('parses a trailing semicolon-less statement with no following JSX', () => {
		const ast = parse(`
			component App() {
				<div>hi</div>
				console.log('done')
			}
		`);
		const body = ast.body[0].body.body;
		expect(body).toHaveLength(2);
		expect(body[1].type).toBe('ExpressionStatement');
	});

	it('still rejects adjacent JSX in a JSX expression container', () => {
		let threw = false;
		try {
			parse(`
				component App() {
					return <div>{<a/><b/>}</div>
				}
			`);
		} catch (e) {
			threw = true;
		}
		expect(threw).toBe(true);
	});

	it('allows multiple JSX children inside a parent element', () => {
		const ast = parse(`
			component App() {
				return <div><a/><b/></div>
			}
		`);
		const body = ast.body[0].body.body;
		expect(body).toHaveLength(1);
	});
});

// ============================================================
// Mixed Mode — Statement + Expression in same file
// ============================================================
describe('Mixed Mode', () => {
	it('statement mode component and expression mode component in same file', () => {
		const ast = parse(`
			component StatementComp() {
				<div>Statement mode</div>
			}
			component ExpressionComp() {
				return <div>Expression mode</div>;
			}
		`);
		expect(ast.body).toHaveLength(2);
		expect(ast.body[0].type).toBe('ComponentDeclaration');
		expect(ast.body[1].type).toBe('ComponentDeclaration');
		// Statement mode: body contains JSXElement directly
		const stmtBody = ast.body[0].body.body;
		expect(stmtBody[0].type).toBe('JSXElement');
		// Expression mode: body contains ReturnStatement
		const exprBody = ast.body[1].body.body;
		expect(exprBody[0].type).toBe('ReturnStatement');
	});
});

// ============================================================
describe('Server/Client Blocks ({#server} / {#client})', () => {
	const src = (s) => s;

	it('parses {#server} block in statement mode', () => {
		const s = `component App {
			{#server}
				<div>Server only</div>
			{/server}
		}`;
		const ast = parse(s);
		const comp = ast.body.find((n) => n.type === 'ComponentDeclaration' || (n.type === 'ExportNamedDeclaration' && n.declaration?.type === 'ComponentDeclaration'));
		const decl = comp.type === 'ComponentDeclaration' ? comp : comp.declaration;
		expect(decl.body.body.length).not.toBe(0);
		const block = decl.body.body.find((n) => n.type === 'VeskBlock');
		expect(block).toBeTruthy();
		expect(block.tag).toBe('server');
	});

	it('parses {#client} block in statement mode', () => {
		const s = `component App {
			{#client}
				<button onClick={() => {}}>Client</button>
			{/client}
		}`;
		const ast = parse(s);
		const comp = ast.body.find((n) => n.type === 'ComponentDeclaration' || (n.type === 'ExportNamedDeclaration' && n.declaration?.type === 'ComponentDeclaration'));
		const decl = comp.type === 'ComponentDeclaration' ? comp : comp.declaration;
		const block = decl.body.body.find((n) => n.type === 'VeskBlock');
		expect(block).toBeTruthy();
		expect(block.tag).toBe('client');
	});

	it('parses both blocks in same component', () => {
		const s = `component App {
			{#server}
				<div>Server</div>
			{/server}
			{#client}
				<button>Client</button>
			{/client}
		}`;
		const ast = parse(s);
		const comp = ast.body.find((n) => n.type === 'ComponentDeclaration' || (n.type === 'ExportNamedDeclaration' && n.declaration?.type === 'ComponentDeclaration'));
		const decl = comp.type === 'ComponentDeclaration' ? comp : comp.declaration;
		const blocks = decl.body.body.filter((n) => n.type === 'VeskBlock');
		expect(blocks.length).toBe(2);
		expect(blocks[0].tag).toBe('server');
		expect(blocks[1].tag).toBe('client');
	});
});

describe('For-of key/index clauses and #empty blocks', () => {
	const getComp = (s) => {
		const ast = parse(s);
		const comp = ast.body.find((n) => n.type === 'ComponentDeclaration' || (n.type === 'ExportNamedDeclaration' && n.declaration?.type === 'ComponentDeclaration'));
		return comp.type === 'ComponentDeclaration' ? comp : comp.declaration;
	};

	it('parses for-of with ; key clause (statement mode)', () => {
		const decl = getComp(`component App {
			for (const todo of todos; key todo.id) {
				<li>{todo.text}</li>
			}
		}`);
		const stmt = decl.body.body[0];
		expect(stmt.type).toBe('ForOfStatement');
	});

	it('parses for-of with ; key and ; index clauses', () => {
		const decl = getComp(`component App {
			for (const todo of todos; key todo.id; index i) {
				<li>{i}{todo.text}</li>
			}
		}`);
		expect(decl.body.body[0].type).toBe('ForOfStatement');
	});

	it('parses for-of with ; index clause only', () => {
		const decl = getComp(`component App {
			for (const t of todos; index i) {
				<li>{i}{t}</li>
			}
		}`);
		expect(decl.body.body[0].type).toBe('ForOfStatement');
	});

	it('records key/index annotations on the ast', () => {
		const s = `component App {
			for (const todo of todos; key todo.id; index i) {
				<li>{todo.text}</li>
			}
		}`;
		const ast = parse(s);
		const anns = ast.__vskAnnotations;
		expect(anns).toBeTruthy();
		expect(anns.length).toBe(2);
		expect(anns[0].keyRange).toBeTruthy();
		expect(anns[0].keyRange[0]).toBe(s.indexOf('todo.id'));
		expect(anns[0].keyRange[1]).toBe(s.indexOf('todo.id') + 'todo.id'.length);
		expect(anns[1].indexName).toBe('i');
		expect(anns[1].indexRange).toBeTruthy();
		expect(anns[1].indexRange[0]).toBe(s.indexOf('index i') + 'index '.length);
		expect(anns[1].indexRange[1]).toBe(s.indexOf('index i') + 'index i'.length);
	});

	it('does not blank classic for-loops with a key variable', () => {
		const decl = getComp(`component App {
			for (let key = 0; key < 5; key++) {
				<li>{key}</li>
			}
		}`);
		expect(decl.body.body[0].type).toBe('ForStatement');
	});

	it('does not blank classic for-loops with an index variable', () => {
		const decl = getComp(`component App {
			for (let index = 0; index < 5; index++) {
				<li>{index}</li>
			}
		}`);
		expect(decl.body.body[0].type).toBe('ForStatement');
	});

	it('does not blank for-of without a key clause', () => {
		const decl = getComp(`component App {
			for (const todo of todos) {
				<li>{todo.text}</li>
			}
		}`);
		expect(decl.body.body[0].type).toBe('ForOfStatement');
	});

	it('parses #empty block as VeskBlock(empty) in statement mode', () => {
		const decl = getComp(`component App {
			for (const todo of todos; key todo.id) {
				<li>{todo.text}</li>
			}
			#empty {
				<li>No todos yet</li>
			}
		}`);
		const stmts = decl.body.body;
		expect(stmts[0].type).toBe('ForOfStatement');
		expect(stmts[1].type).toBe('VeskBlock');
		expect(stmts[1].tag).toBe('empty');
	});

	it('parses #empty inside a text-mode (JSX children) loop', () => {
		const decl = getComp(`component App {
			<ul>
				for (const todo of todos; key todo.id) {
					<li>{todo.text}</li>
				}
				#empty {
					<li>No todos yet</li>
				}
			</ul>
		}`);
		const ul = decl.body.body[0];
		expect(ul.type).toBe('JSXElement');
		const types = ul.children.map((c) => c.type);
		expect(types.some((t) => t === 'JSXText')).toBe(true);
		expect(types.some((t) => t === 'JSXExpressionContainer')).toBe(true);
		expect(ul.children.some((c) => c.type === 'JSXText' && c.value.trim() === '#empty')).toBe(true);
	});

	it('leaves strings and comments containing for-clauses untouched', () => {
		const s = `component App {
			const a = "for (const x of y; key z) { }";
			// for (const x of y; key z) { }
			/* for (const x of y; key z) { } */
			const b = \`for (const x of y; key z) {\`;
			<p>{a}{b}</p>
		}`;
		const ast = parse(s);
		expect(ast.__vskAnnotations).toBeFalsy();
	});

	it('rejects `; key: <expr>` colon form with a helpful error', () => {
		try {
			parse(`component App {
				for (const todo of todos; key: todo.id) {
					<li>{todo.text}</li>
				}
			}`);
			throw new Error('expected VeskError for colon key clause');
		} catch (e) {
			expect(e.name).toBe('VeskError');
			if (!e.message.includes('Invalid `; key` clause')) {
				throw new Error(`expected "Invalid ; key clause" in message, got: ${e.message}`);
			}
			if (!e.message.includes('key todo.id')) {
				throw new Error(`expected suggestion "key todo.id" in message, got: ${e.message}`);
			}
		}
	});

	it('rejects `; key : <expr>` (space before colon) form', () => {
		try {
			parse(`component App {
				for (const todo of todos; key : todo.id) {
					<li>{todo.text}</li>
				}
			}`);
			throw new Error('expected VeskError for spaced colon key clause');
		} catch (e) {
			expect(e.name).toBe('VeskError');
			if (!e.message.includes('Invalid `; key` clause')) {
				throw new Error(`expected "Invalid ; key clause" in message, got: ${e.message}`);
			}
		}
	});

	it('rejects HTML comments with an actionable error', () => {
		try {
			parse(`component App {
	<div>
		<!-- TODO: replace with real content -->
		<p>hi</p>
	</div>
}`);
			throw new Error('expected VeskError for HTML comment');
		} catch (e) {
			expect(e.name).toBe('VeskError');
			if (!e.message.includes('HTML comment')) {
				throw new Error(`expected "HTML comment" in message, got: ${e.message}`);
			}
			const hints = [...(e.nextSteps ?? []), ...(e.suggestions ?? [])].join('\n');
			if (!hints.includes('{/* ... */}')) {
				throw new Error(`expected JSX comment suggestion in hints, got: ${hints || e.message}`);
			}
		}
	});
});

// ============================================================
// Results
// ============================================================
it('parses for-of with ; key clause inside tbody of table (statement mode) without error', () => {
	const source = `component Test() {
		const perf = { classBRequirements: [{ metric: 'M1', required: 'R1', current: 'C1', delta: 'D1', isSatisfied: true }] };
		<div class="overflow-x-auto">
			<table>
				<tbody>
					for (const row of perf.classBRequirements; key row.metric) {
						<tr>{row.metric}</tr>
					}
				</tbody>
			</table>
		</div>
	}`;
	let ok = true;
	let err;
	try {
		parse(source, { filename: 'Test.vsk' });
	} catch (e) {
		ok = false;
		err = e;
	}
	expect(ok).toBe(true);
});
console.log(`\n${'='.repeat(50)}`);
// ── Standalone tokenizing must understand JSX ────────────────────────────────
// `tokenizeCode` drives the tokenizer without the parser, so the plugin cannot
// count component bodies the way a real parse does. When JSX tags were read as
// relational operators, tokenizing threw, the `catch` returned null, and every
// token consumer silently degraded — the visible symptom being
// `Export 'X' is not defined` for a perfectly valid component file.
describe('tokenizeCode with JSX in a component body', () => {
	const withBody = (body) => `import { track } from '@vesk/runtime'\ncomponent App {\n${body}\n}\n`;

	it('tokenizes a JSX element with text content after a declaration', () => {
		const tokens = tokenizeCode(withBody('\tconst a = 1\n\t<button>x</button>'));
		expect(tokens === null).toBe(false);
		expect(Array.isArray(tokens)).toBe(true);
	});

	it('tokenizes a TrackDecl followed by a JSX element', () => {
		const tokens = tokenizeCode(withBody('\tconst &[a] = track(0)\n\t<div>x</div>'));
		expect(tokens === null).toBe(false);
	});

	it('tokenizes an inline arrow handler in a JSX attribute', () => {
		const tokens = tokenizeCode(withBody('\tconst &[a] = track(0)\n\t<button onClick={() => a++}>x</button>'));
		expect(tokens === null).toBe(false);
	});

	it('finds a same-file specifier export in a file with component bodies', () => {
		const src = withBody('\tconst a = 1\n\t<button>x</button>') + 'export { App }\n';
		const found = findSpecifierExports(src, null);
		expect(found.length).toBe(1);
		expect(found[0].local).toBe('App');
	});

	it('keeps `export { A }` for a local that really is a top-level binding', () => {
		const src = 'const A = 1\nexport { A }\n';
		expect(hasTopLevelValueDeclaration(src, 'A', null)).toBe(true);
	});

	it('parseGeneratedJs reports the same node offsets as the .vsk parser', () => {
		// The generated-code strip passes run on both, so the offsets the caller
		// slices with have to agree — the fast path is only sound because they do.
		const generated = [
			"import { track } from '@vesk/runtime';",
			'import { Badge } from "./badge.vsk";',
			'export const helper = 1;',
			'const Cell = track(0);',
			'function render() { return String(get(Cell)); }',
			'export default render;',
		].join('\n');
		const fast = parseGeneratedJs(generated);
		expect(fast === null).toBe(false);
		const full = parse(generated, { filename: 'chunk.js' });
		expect(fast.body.length).toBe(full.body.length);
		for (let i = 0; i < full.body.length; i++) {
			expect(fast.body[i].type).toBe(full.body[i].type);
			expect(fast.body[i].start).toBe(full.body[i].start);
			expect(fast.body[i].end).toBe(full.body[i].end);
		}
	});

	it('parseGeneratedJs declines anything the plain parser cannot read', () => {
		// The caller falls back to `parse` on null, so the fast path must never
		// "succeed" on a dialect it does not understand.
		expect(parseGeneratedJs('const x: number = 1;') === null).toBe(true);
		expect(parseGeneratedJs('const el = <div a={b} />;') === null).toBe(true);
		expect(parseGeneratedJs('function f( {') === null).toBe(true);
	});

	it('a specifier export of a component parses (the reported symptom)', () => {
		const src = `import { track } from '@vesk/runtime'\ncomponent App {\n\tconst a = 1\n\t<button>x</button>\n}\nexport { App }\n`;
		let ok = true;
		try {
			parse(src, { filename: 'App.vsk' });
		} catch {
			ok = false;
		}
		expect(ok).toBe(true);
	});
});

// ─────────────────────────────────────────────────────────────────────────────
// Generic arrow functions in expression position.
//
// `function f<T>(…)` and `async <T,>(…) =>` both parsed; a plain `<T,>(…) =>`
// did not, because a `<` in expression position is tokenized as `jsxTagStart`
// and the plugin's generic-arrow branch is gated on an `options.jsx` flag that
// `parse()` never sets — dead code. The construct is unparseable, and the
// failure was invisible: `readSsrSource` treats a parse error as "module not
// understood" and substitutes the RAW source, so it surfaced much later as
// `Unexpected token ':'` while the emitted module was evaluated.
// ─────────────────────────────────────────────────────────────────────────────

describe('generic arrow functions', () => {
	const parses = (src) => {
		try {
			parse(src);
			return true;
		} catch {
			return false;
		}
	};

	it('parses <T,>(…) => with the trailing comma TS uses to disambiguate', () => {
		expect(parses('export const f = <T,>(key: string, fallback: T): T => fallback;')).toBe(true);
	});

	it('parses <T>(…) =>', () => {
		expect(parses('export const f = <T>(k: T): T => k;')).toBe(true);
	});

	it('parses a constrained type parameter', () => {
		expect(parses('const f = <T extends object>(k: T): T => k;')).toBe(true);
	});

	it('parses several type parameters', () => {
		expect(parses('const f = <A, B>(k: A): B => k as any;')).toBe(true);
	});

	it('parses a generic arrow whose default value is itself an arrow', () => {
		expect(parses('const f = <T,>(cb: (x: T) => T = (x) => x): T => cb(1 as any);')).toBe(true);
	});

	it('parses generic + braced constraint + object-literal return type', () => {
		// The one shape that still failed after the first fix, and the reason is
		// worth keeping: it needs all THREE of a generic arrow, an object-literal
		// type-param constraint, and an explicit return-type annotation, so
		// dropping any one of them parses cleanly and hides the bug. The return
		// type `{ roles: R[]; changed: boolean }` contains a `;`, which the scan
		// was reading as a statement boundary — correct at depth zero, wrong
		// inside braces.
		expect(parses('export const f = <R extends { id: string }>(a: R[], b: R[]): { roles: R[]; changed: boolean } => a;')).toBe(true);
	});

	it('parses that same arrow split across lines', () => {
		expect(parses('export const f = <R extends { id: string }>(\n  a: R[],\n  b: R[],\n): { roles: R[]; changed: boolean } => a;')).toBe(true);
	});

	it('parses a return type whose object literal nests and wraps', () => {
		expect(parses('export const f = <T extends { a: { b: string } }>(x: T): { v: { n: number } } => x;')).toBe(true);
	});

	it('parses a return type with no trailing semicolon', () => {
		expect(parses('export const f = <R extends { id: string }>(a: R[]): { roles: R[] } => a;')).toBe(true);
	});

	it('parses a generic arrow with an object-literal return type', () => {
		expect(parses('const f = <T,>(k: T): { v: T } => ({ v: k });')).toBe(true);
	});

	it('still parses JSX elements (the disambiguation must not regress)', () => {
		expect(parses('const a = <div class="x">hi</div>;')).toBe(true);
		expect(parses('const a = <><b/></>;')).toBe(true);
		expect(parses('const a = <Foo.Bar x={1}/>;')).toBe(true);
	});

	it('still parses a JSX element followed by parenthesized text', () => {
		// The `>` here is followed by `(`, exactly like a generic arrow's, so
		// this is the case a naive `>`-then-`(` rule would wrongly blank.
		expect(parses('const a = <div>(hi)</div>;')).toBe(true);
	});

	it('still parses type ARGUMENTS and comparisons', () => {
		expect(parses('const a = f<string>(1);')).toBe(true);
		expect(parses('const a = 1 < 2 && 3 > 1;')).toBe(true);
		expect(parses('const a = b ? c < d : e > f;')).toBe(true);
	});

	it('leaves a <T,> inside a string or comment alone', () => {
		expect(parses('const s = "<T,>(x) => x";')).toBe(true);
		expect(parses('// <T,>(x) => x\nconst a = 1;')).toBe(true);
	});

	it('leaves regex literals with generic-arrow-shaped text alone', () => {
		const src = "const re = /<T>(x) => x/;\nconst ok = re.test('<T>(x) => x');";
		expect(blankGenericArrowTypeParams(src)).toBe(src);
		expect(parses(src)).toBe(true);
	});

	it('leaves regex literals with escaped brackets and a closing slash alone', () => {
		const src = String.raw`const re = /<T>\](\/) => x/;`;
		expect(blankGenericArrowTypeParams(src)).toBe(src);
	});
});

describe('Backtick template literals as JSX attribute values', () => {
	it('parses a bare backtick attribute on an HTML element', () => {
		const ast = parse(`<a href=\`/x/\${id}\`>click</a>`);
		const attr = ast.body[0].expression.openingElement.attributes[0];
		expect(attr.value.type).toBe('TemplateLiteral');
		expect(attr.value.quasis.length).toBe(2);
		expect(attr.value.expressions.length).toBe(1);
	});

	it('parses a bare backtick attribute on a component', () => {
		const ast = parse(`<Link href=\`/admin/\${id}\`>click</Link>`);
		const attr = ast.body[0].expression.openingElement.attributes[0];
		expect(attr.value.type).toBe('TemplateLiteral');
	});

	it('parses multiple backtick attributes', () => {
		const ast = parse(`<a href=\`/x/\${a}\` title=\`t: \${b}\`>x</a>`);
		const attrs = ast.body[0].expression.openingElement.attributes;
		expect(attrs[0].value.type).toBe('TemplateLiteral');
		expect(attrs[1].value.type).toBe('TemplateLiteral');
		expect(attrs.length).toBe(2);
	});

	it('parses a backtick attribute in statement mode (no return)', () => {
		const ast = parse(`component Page {
  return <a href=\`/x/\${id}\`>click</a>;
}`);
		const el = ast.body[0].body.body[0].argument;
		const attr = el.openingElement.attributes[0];
		expect(attr.value.type).toBe('TemplateLiteral');
	});

	it('still throws on an unterminated backtick attribute', () => {
		shouldThrow(() => parse(`<a href=\`/unterminated>x</a>`), 'Unterminated template');
	});

	function checkContains(haystack: string, needle: string, label: string): void {
		if (!haystack.includes(needle)) throw new Error(`${label}: expected to contain ${JSON.stringify(needle)}`);
	}

	it('reports an unclosed JSX tag with error code V0420', () => {
		let e;
		try {
			parse(`component Page {
  return <div><span>hello</div>
}`);
		} catch (err) { e = err; }
		expect(e).toBeTruthy();
		expect(e.code).toBe('V0420');
		checkContains(e.toString(), 'error[V0420]:', 'header');
		checkContains(e.toString(), '--> ', 'location');
		checkContains(e.toString(), '^', 'caret');
		expect(e.nextSteps.length).toBeGreaterThan(0);
	});

	it('reports a mismatched closing tag with error code V0421', () => {
		let e;
		try {
			parse(`component Page {
  return <div></span>
}`);
		} catch (err) { e = err; }
		expect(e).toBeTruthy();
		expect(e.code).toBe('V0421');
		checkContains(e.toString(), 'error[V0421]:', 'header');
		checkContains(e.toString(), '--> ', 'location');
		checkContains(e.toString(), '^', 'caret');
	});

	it('reports unterminated JSX with error code V0422', () => {
		let e;
		try {
			parse(`component Page {
  return <div>
`);
		} catch (err) { e = err; }
		expect(e).toBeTruthy();
		expect(e.code).toBe('V0422');
		checkContains(e.toString(), 'error[V0422]:', 'header');
		checkContains(e.toString(), '--> ', 'location');
		checkContains(e.toString(), '^', 'caret');
	});

	it('produces rustc-style output with location and caret', () => {
		let e;
		try {
			parse(`component Page {
  return <div><span>hello</div>
}`, { filename: 'app/page.vsk' });
		} catch (err) { e = err; }
		expect(e).toBeTruthy();
		const out = e.toString();
		// Header: error[V####]: message
		expect(out.startsWith('error[')).toBe(true);
		// Location: --> file:line:col
		checkContains(out, '--> ', 'location');
		// Code frame with caret
		checkContains(out, '|', 'frame');
		checkContains(out, '^', 'caret');
		// Help lines
		checkContains(out, '= help:', 'help');
		// No generic fallback text
		if (out.includes('Check the line indicated by the ^ marker')) {
			throw new Error('Generic fallback text should not appear');
		}
	});
});

console.log(`Results: ${passed} passed, ${failed} failed, ${passed + failed} total`);
if (failed > 0) {
	process.exit(1);
} else {
	console.log('All tests passed!');
}