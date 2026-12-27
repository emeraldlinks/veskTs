import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { scanRoutes, matchUrl, collectSources, generateRouteManifest, extractMiddleware, extractMiddlewareParts, extractComponentName } from '@vesk/compiler/src/router';

let passed = 0;
let failed = 0;

function test(name, fn) {
	try { fn(); passed++; console.log(`  ✓ ${name}`); }
	catch (e) { failed++; console.log(`  ✗ ${name} — ${e.message}`); }
}

function expect(actual) {
	return {
		toBe(expected) {
			if (actual !== expected) throw new Error(`expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
		},
		toEqual(expected) {
			const a = JSON.stringify(actual);
			const b = JSON.stringify(expected);
			if (a !== b) throw new Error(`expected ${b}, got ${a}`);
		},
		toContain(expected) {
			if (!actual.includes(expected)) throw new Error(`expected to contain ${expected}`);
		},
		toBeTruthy() { if (!actual) throw new Error(`expected truthy, got ${actual}`); },
		toBeNull() { if (actual !== null) throw new Error(`expected null, got ${actual}`); },
		toBeGreaterThanOrEqual(expected) { if (actual < expected) throw new Error(`expected ${actual} >= ${expected}`); },
		not: {
			toBeNull() { if (actual === null) throw new Error(`expected not null`); },
			toContain(expected) { if (actual.includes(expected)) throw new Error(`expected not to contain ${expected}`); },
		}
	};
}

function createFixture(files) {
	const tmp = mkdtempSync(join(tmpdir(), 'vesk-router-test-'));
	for (const [path, content] of Object.entries(files)) {
		const fullPath = join(tmp, path);
		mkdirSync(join(fullPath, '..'), { recursive: true });
		writeFileSync(fullPath, content || '');
	}
	return tmp;
}

function cleanup(tmp) {
	try { rmSync(tmp, { recursive: true }); } catch {}
}

// ── Tests ──────────────────────────────────────────────────────

console.log('Windows component names\n');

test('component names use URL separators for Windows paths', () => {
	expect(extractComponentName('C:\\Users\\KERRY\\myshopp\\app\\admin\\panel', 'page', 'C:\\Users\\KERRY\\myshopp\\app')).toBe('Page_Admin_panel');
	expect(extractComponentName('C:\\Users\\KERRY\\myshopp\\app\\admin\\panel', 'layout', 'C:\\Users\\KERRY\\myshopp\\app')).toBe('Layout_Admin_panel');
	expect(extractComponentName('C:/Users/KERRY/myshopp/app/admin/panel', 'page', 'C:/Users/KERRY/myshopp/app')).toBe('Page_Admin_panel');
	expect(extractComponentName('C:\\Users\\KERRY/myshopp/app/admin/panel', 'page', 'C:\\Users\\KERRY/myshopp/app')).toBe('Page_Admin_panel');
});

console.log('Route Scanner\n');

test('scans empty dir returns empty tree', () => {
	const tmp = createFixture({});
	const tree = scanRoutes(tmp);
	expect(tree.length).toBe(0);
	cleanup(tmp);
});

test('scans root page.vsk', () => {
	const tmp = createFixture({
		'app/page.vsk': '',
	});
	const tree = scanRoutes(join(tmp, 'app'));
	expect(tree.length).toBe(1);
	expect(tree[0].fullPath).toBe('/');
	expect(tree[0].page).toBeTruthy();
	cleanup(tmp);
});

test('scans offline.vsk and network.vsk into node names + sources', () => {
	const tmp = createFixture({
		'app/page.vsk': '',
		'app/offline.vsk': '',
		'app/network.vsk': '',
	});
	const tree = scanRoutes(join(tmp, 'app'));
	expect(tree.length).toBe(1);
	expect(tree[0].offline).toBe('Offline_Index');
	expect(tree[0].network).toBe('Network_Index');
	const sources = collectSources(tree);
	expect(sources.get('Offline_Index')).toContain('offline.vsk');
	expect(sources.get('Network_Index')).toContain('network.vsk');
	const manifest = generateRouteManifest(tree);
	expect(manifest).toContain('offline: Offline_Index');
	expect(manifest).toContain('network: Network_Index');
	cleanup(tmp);
});

test('nested offline.vsk resolves segment-scoped name', () => {
	const tmp = createFixture({
		'app/blog/page.vsk': '',
		'app/blog/offline.vsk': '',
	});
	const tree = scanRoutes(join(tmp, 'app'));
	const blog = tree[0].children[0];
	expect(blog.offline).toBe('Offline_Blog');
	cleanup(tmp);
});

test('scans root layout + page', () => {
	const tmp = createFixture({
		'app/layout.vsk': '',
		'app/page.vsk': '',
	});
	const tree = scanRoutes(join(tmp, 'app'));
	expect(tree.length).toBe(1);
	expect(tree[0].fullPath).toBe('/');
	expect(tree[0].layout).toBeTruthy();
	expect(tree[0].page).toBeTruthy();
	cleanup(tmp);
});

test('scans nested route', () => {
	const tmp = createFixture({
		'app/layout.vsk': '',
		'app/page.vsk': '',
		'app/about/page.vsk': '',
	});
	const tree = scanRoutes(join(tmp, 'app'));
	expect(tree.length).toBe(1); // root node
	expect(tree[0].children.length).toBe(1);
	expect(tree[0].children[0].fullPath).toBe('/about');
	expect(tree[0].children[0].page).toContain('Page_');
	cleanup(tmp);
});

test('scans dynamic route [slug]', () => {
	const tmp = createFixture({
		'app/layout.vsk': '',
		'app/blog/[slug]/page.vsk': '',
	});
	const tree = scanRoutes(join(tmp, 'app'));
	// root → blog → [slug]
	const blog = tree[0].children.find(c => c.path === 'blog');
	expect(blog).toBeTruthy();
	expect(blog.children.length).toBe(1);
	const slug = blog.children[0];
	expect(slug.isDynamic).toBe(true);
	expect(slug.path).toBe(':slug');
	expect(slug.fullPath).toBe('/blog/:slug');
	expect(slug.page).toBeTruthy();
	cleanup(tmp);
});

test('scans catch-all [...path]', () => {
	const tmp = createFixture({
		'app/docs/[...path]/page.vsk': '',
	});
	const tree = scanRoutes(join(tmp, 'app'));
	// root → docs → [...path]
	const docs = tree[0].children.find(c => c.path === 'docs');
	expect(docs).toBeTruthy();
	expect(docs.children.length).toBe(1);
	const catchAll = docs.children[0];
	expect(catchAll.isCatchAll).toBe(true);
	expect(catchAll.path).toContain(':');
	cleanup(tmp);
});

test('route groups (parenthesized)', () => {
	const tmp = createFixture({
		'app/(marketing)/page.vsk': '',
		'app/(marketing)/layout.vsk': '',
		'app/(dashboard)/page.vsk': '',
	});
	const tree = scanRoutes(join(tmp, 'app'));
	expect(tree.length).toBe(1); // groups are children of root
	expect(tree[0].children.length).toBe(2);
	for (const child of tree[0].children) {
		expect(child.isGroup).toBe(true);
	}
	cleanup(tmp);
});

test('private folders (_ prefix) are ignored', () => {
	const tmp = createFixture({
		'app/page.vsk': '',
		'app/_private/page.vsk': '',
		'app/_private/_components/helper.vsk': '',
	});
	const tree = scanRoutes(join(tmp, 'app'));
	expect(tree[0].children.length).toBe(0);
	cleanup(tmp);
});

test('generates unique component names', () => {
	const tmp = createFixture({
		'app/page.vsk': '',
		'app/about/page.vsk': '',
		'app/blog/[slug]/page.vsk': '',
	});
	const tree = scanRoutes(join(tmp, 'app'));
	const sources = collectSources(tree);
	const names = [...sources.keys()];
	expect(names.length).toBe(3);
	// Page at root → Page_index (root dir = 'app', relative = '', parts = [])
	// Page at about → Page_about
	// Page at [slug] → slug (after cleaning brackets)
	expect(names.filter(n => n.startsWith('Page_')).length).toBe(3);
	cleanup(tmp);
});

test('flags standalone layout via export const standalone = true', () => {
	const tmp = createFixture({
		'app/layout.vsk': '',
		'app/page.vsk': '',
		'app/store/layout.vsk': 'export const standalone = true;\ncomponent StoreLayout(props: { children?: any }) { return props.children; }',
		'app/store/page.vsk': '',
	});
	const tree = scanRoutes(join(tmp, 'app'));
	expect(!!tree[0].standalone).toBe(false);
	const store = tree[0].children.find(c => c.path === 'store');
	expect(store).toBeTruthy();
	expect(store.standalone).toBe(true);
	cleanup(tmp);
});

test('matches URL under a standalone layout without ancestor chain', () => {
	const tmp = createFixture({
		'app/layout.vsk': '',
		'app/page.vsk': '',
		'app/store/layout.vsk': 'export const standalone = true;\ncomponent StoreLayout(props: { children?: any }) { return props.children; }',
		'app/store/items/page.vsk': '',
	});
	const tree = scanRoutes(join(tmp, 'app'));
	const match = matchUrl(tree, '/store/items');
	expect(match).not.toBeNull();
	const chain = match.nodes;
	expect(chain.some(n => n.standalone)).toBe(true);
	// The root layout node must NOT be part of the standalone chain.
	const rootNode = tree[0];
	expect(chain.includes(rootNode)).toBe(false);
	expect(chain[chain.length - 1].page).toBeTruthy();
	cleanup(tmp);
});

test('keeps ancestor chain for non-standalone routes', () => {
	const tmp = createFixture({
		'app/layout.vsk': '',
		'app/page.vsk': '',
		'app/blog/page.vsk': '',
	});
	const tree = scanRoutes(join(tmp, 'app'));
	const match = matchUrl(tree, '/blog');
	expect(match).not.toBeNull();
	const rootNode = tree[0];
	expect(match.nodes.includes(rootNode)).toBe(true);
	cleanup(tmp);
});

console.log('\nRoute matching\n');

test('matches root path', () => {
	const tmp = createFixture({
		'app/layout.vsk': '',
		'app/page.vsk': '',
	});
	const tree = scanRoutes(join(tmp, 'app'));
	const match = matchUrl(tree, '/');
	expect(match).not.toBeNull();
	expect(match.nodes.length).toBeGreaterThanOrEqual(1);
	cleanup(tmp);
});

test('matches nested path', () => {
	const tmp = createFixture({
		'app/layout.vsk': '',
		'app/page.vsk': '',
		'app/about/page.vsk': '',
	});
	const tree = scanRoutes(join(tmp, 'app'));
	const match = matchUrl(tree, '/about');
	expect(match).not.toBeNull();
	const pageNode = match.nodes.find(n => n.page);
	expect(pageNode).toBeTruthy();
	cleanup(tmp);
});

test('matches dynamic segment and extracts params', () => {
	const tmp = createFixture({
		'app/blog/[slug]/page.vsk': '',
	});
	const tree = scanRoutes(join(tmp, 'app'));
	const match = matchUrl(tree, '/blog/hello-world');
	expect(match).not.toBeNull();
	expect(match.params.slug).toBe('hello-world');
	cleanup(tmp);
});

test('matches catch-all', () => {
	const tmp = createFixture({
		'app/docs/[...path]/page.vsk': '',
	});
	const tree = scanRoutes(join(tmp, 'app'));
	const match = matchUrl(tree, '/docs/guide/getting-started');
	expect(match).not.toBeNull();
	expect(match.params.path).toBe('guide/getting-started');
	cleanup(tmp);
});

test('middleware-only catch-all does not match a page route', () => {
	const tmp = createFixture({
		'app/page.vsk': '',
		'app/api/[...path]/middleware.ts': 'export async function middleware(ctx, next) { return next(); }',
	});
	const tree = scanRoutes(join(tmp, 'app'));
	const match = matchUrl(tree, '/unknown');
	expect(match).toBeNull();
	cleanup(tmp);
});

console.log('\nRoute manifest generation\n');

test('generates import statements for all components', () => {
	const tmp = createFixture({
		'app/layout.vsk': '',
		'app/page.vsk': '',
		'app/about/page.vsk': '',
	});
	const tree = scanRoutes(join(tmp, 'app'));
	const code = generateRouteManifest(tree, { importPrefix: '../' });
	// Should have imports for page and layout components
	expect(code).toContain('import { Layout_');
	expect(code).toContain('import { Page_');
	expect(code).toContain('export default');
	cleanup(tmp);
});

// ── Middleware extraction ──────────────────────────────────────

console.log('\nMiddleware Extraction\n');

test('extracts simple middleware', () => {
	const tmp = createFixture({
		'app/middleware.ts': "export async function middleware(ctx) {\n\tctx.set('x', '1');\n}",
	});
	try {
		const out = extractMiddleware(join(tmp, 'app/middleware.ts'));
		expect(out).toContain('async function middleware(ctx)');
		expect(out).toContain("ctx.set('x', '1')");
	} finally { cleanup(tmp); }
});

test('strips TS annotations from middleware params when emitting JS', () => {
	const tmp = createFixture({
		'app/middleware.ts': [
			"import type { MiddlewareContext } from '@vesk/compiler';",
			'export async function middleware(ctx: MiddlewareContext, next: () => Promise<void>) {',
			"  ctx.set('user', { id: 1 });",
			'  return next();',
			'}',
		].join('\n'),
	});
	try {
		const out = extractMiddleware(join(tmp, 'app/middleware.ts'));
		expect(out).toContain('async function middleware(ctx, next)');
		expect(out).not.toContain('MiddlewareContext');
		expect(out).not.toContain('Promise<void>');
		expect(out).toContain("ctx.set('user', { id: 1 })");
		expect(out).toContain('return next()');
	} finally { cleanup(tmp); }
});

test('extracts middleware with default params containing parens', () => {
	const tmp = createFixture({
		'app/middleware.ts': [
			"import { someDefault } from './defaults';",
			'export function middleware(ctx = someDefault({ mode: "x" })) {',
			"  return ctx.set('k', 'v');",
			'}',
		].join('\n'),
	});
	try {
		const out = extractMiddleware(join(tmp, 'app/middleware.ts'));
		expect(out).toContain('async function middleware(ctx = someDefault({ mode: "x" }))');
		expect(out).toContain("ctx.set('k', 'v')");
	} finally { cleanup(tmp); }
});

test('extracts middleware with string default containing parens', () => {
	const tmp = createFixture({
		'app/middleware.ts': [
			'export async function middleware({ path = "/fallback", tags = ["a", "b"] }) {',
			'  console.log(path);',
			'}',
		].join('\n'),
	});
	try {
		const out = extractMiddleware(join(tmp, 'app/middleware.ts'));
		expect(out).toContain('async function middleware({ path = "/fallback", tags = ["a", "b"] })');
		expect(out).toContain('console.log(path)');
	} finally { cleanup(tmp); }
});

test('extracts body with braces and template strings', () => {
	const tmp = createFixture({
		'app/middleware.ts': [
			'export async function middleware(ctx) {',
			'  const msg = `count: ${ctx.count}`;',
			'  if (ctx.ok) { return; }',
			'  return msg;',
			'}',
		].join('\n'),
	});
	try {
		const out = extractMiddleware(join(tmp, 'app/middleware.ts'));
		expect(out).toContain('const msg = `count: ${ctx.count}`;');
		expect(out).toContain('if (ctx.ok) { return; }');
		expect(out).toContain('return msg;');
	} finally { cleanup(tmp); }
});

test('preserves bare package imports in middleware parts', () => {
	const parts = extractMiddlewareParts([
		"import { VeskResponse } from '@vesk/runtime/server';",
		'export async function middleware(ctx, next) {',
		'  return VeskResponse.redirect(\'/login\', 302);',
		'}',
	].join('\n'));
	expect(parts).not.toBeNull();
	expect(parts!.imports).toContain("import { VeskResponse } from '@vesk/runtime/server';");
});

test('inlines top-level function and class declarations, never the middleware fn itself', () => {
	const parts = extractMiddlewareParts([
		"import { join as joinPath } from 'node:path';",
		'let cached: unknown = null;',
		'const arrowHelper = (x: number) => x + 1;',
		'function loadSession(): Promise<unknown> {',
		'	return Promise.resolve(cached);',
		'}',
		'class RateLimiter {',
		'	hit() { return true; }',
		'}',
		'export function helperFn() { return 1; }',
		'export async function middleware(ctx, next) {',
		'	const s = await loadSession();',
		'	ctx.set(\'limiter\', new RateLimiter());',
		'	ctx.set(\'arrow\', arrowHelper(1));',
		'	ctx.set(\'helper\', helperFn());',
		'	return next();',
		'}',
	].join('\n'));
	expect(parts).not.toBeNull();
	// function + class declarations survive into the inlined body
	expect(parts!.body).toContain('function loadSession()');
	expect(parts!.body).toContain('class RateLimiter');
	// exported decls inline WITHOUT the `export` keyword (invalid inside a fn body)
	expect(parts!.body).toContain('function helperFn');
	expect(parts!.body).not.toContain('export function helperFn');
	expect(parts!.body).toContain('const arrowHelper');
	expect(parts!.body).toContain('let cached');
	// the middleware fn itself must NOT be re-inlined as a nested declaration
	expect(parts!.body).not.toContain('async function middleware');
	expect(parts!.params).toContain('ctx');
	expect(parts!.body).toContain('await loadSession()');
});

test('inlines function declarations when middleware is exported plain (no export keyword duplication)', () => {
	const parts = extractMiddlewareParts([
		'function boot() { return 1; }',
		'export async function middleware(ctx, next) {',
		'	ctx.set(\'boot\', boot());',
		'	return next();',
		'}',
	].join('\n'));
	expect(parts).not.toBeNull();
	expect(parts!.body).toContain('function boot()');
	const middlewareDecls = parts!.body.split('function middleware').length - 1;
	expect(middlewareDecls).toBe(0);
});

test('returns null when no middleware export exists', () => {
	const tmp = createFixture({
		'app/middleware.ts': 'export const x = 1;',
	});
	try {
		expect(extractMiddleware(join(tmp, 'app/middleware.ts'))).toBeNull();
	} finally { cleanup(tmp); }
});

// ─────────────────────────────────────────────────────────────────────────────
// A route group can BE the page: `app/(public)/page.vsk` serves `/`.
//
// The group branch only recursed into its children, and at `/` no child matches
// (each carries a path segment), so the group was skipped and the match fell
// through to the page-less ROOT node — a chain with no page, i.e. a 404. SSR was
// unaffected because the server routes from the build manifest, which is exactly
// why this looked like a hydration-only bug: the page served fine and then 404'd
// in the browser with no hydration.
//
// The shape that triggers it is ordinary: several group shells created ahead of
// the pages that will go in them, only one of which has a page at the group root.
// ─────────────────────────────────────────────────────────────────────────────
console.log('Route group as the page for the zero-segment path\n');

test('a group with its own page.vsk serves /', () => {
	const tmp = createFixture({
		'app/layout.vsk': 'component layout { <div>{props.children}</div> }',
		'app/(admin)/layout.vsk': 'component layout { <div>{props.children}</div> }',
		'app/(portal)/layout.vsk': 'component layout { <div>{props.children}</div> }',
		'app/(public)/layout.vsk': 'component layout { <div>{props.children}</div> }',
		'app/(public)/page.vsk': 'component page { <h1>HOME</h1> }',
		'app/(public)/about/page.vsk': 'component page { <h1>About</h1> }',
	});
	try {
		const tree = scanRoutes(join(tmp, 'app'));
		const m = matchUrl(tree, '/');
		expect(m).not.toBeNull();
		const withPage = m.nodes.filter((n) => n.page);
		expect(withPage.length).toBeGreaterThanOrEqual(1);
		// The regression signature: chain length 1 with no page node.
		expect(withPage[withPage.length - 1].page).toEqual('Page_Public');
	} finally { cleanup(tmp); }
});

test('nested routes under that group still win over the group page', () => {
	const tmp = createFixture({
		'app/layout.vsk': 'component layout { <div>{props.children}</div> }',
		'app/(public)/layout.vsk': 'component layout { <div>{props.children}</div> }',
		'app/(public)/page.vsk': 'component page { <h1>HOME</h1> }',
		'app/(public)/about/page.vsk': 'component page { <h1>About</h1> }',
		'app/(public)/about/deep/page.vsk': 'component page { <h1>Deep</h1> }',
	});
	try {
		const tree = scanRoutes(join(tmp, 'app'));
		// NOTE on chain order: the SSR matcher emits a group AFTER its matched
		// child (`/about` -> [about, (public)]), while the client's
		// `flattenLayoutChain` drops the group when a child matched
		// (`/about` -> [about]). That difference is pre-existing and harmless —
		// SSR routes from the build manifest, and the client resolves the page by
		// scanning the chain from the END. Assert membership rather than position,
		// so this test pins the fix instead of the ordering quirk.
		const pagesOf = (m) => m.nodes.filter((n) => n.page).map((n) => n.page);
		expect(pagesOf(matchUrl(tree, '/'))).toContain('Page_Public');
		expect(pagesOf(matchUrl(tree, '/about'))).toContain('Page_Public_about');
		expect(pagesOf(matchUrl(tree, '/about/deep'))).toContain('Page_Public_about_deep');
		// The group page is in the chain (SSR keeps it for its layout) but the
		// DEEP page is the one that wins; the client resolves the page from the
		// end of the chain.
		expect(pagesOf(matchUrl(tree, '/about/deep'))).toContain('Page_Public_about_deep');
	} finally { cleanup(tmp); }
});

test('a group with NO page does not match / (still a 404)', () => {
	const tmp = createFixture({
		'app/layout.vsk': 'component layout { <div>{props.children}</div> }',
		'app/(admin)/layout.vsk': 'component layout { <div>{props.children}</div> }',
		'app/(admin)/panel/page.vsk': 'component page { <h1>Panel</h1> }',
	});
	try {
		const tree = scanRoutes(join(tmp, 'app'));
		const m = matchUrl(tree, '/');
		// Matches the root, but that root has no page — the caller 404s, which is
		// correct: no group owns a page at `/`.
		expect(m.nodes.filter((n) => n.page).length).toEqual(0);
		const panel = matchUrl(tree, '/panel');
		expect(panel.nodes.filter((n) => n.page)[0].page).toEqual('Page_Admin_panel');
	} finally { cleanup(tmp); }
});


console.log('chain order is root -> group -> page\n');

test('the page is the LAST node in the chain (dev SSR depends on it)', () => {
	// `dev-server.ts` renders the page only for `i === chain.length - 1`. When
	// the group was emitted last, `/about` resolved to the GROUP's own
	// page.vsk — the index — so `vesk dev` served the home page for every
	// nested route while `vesk start` (which routes from the build manifest)
	// served the right one. The client then corrected the page after hydration,
	// which read as "the index flashes first".
	const tmp = createFixture({
		'app/layout.vsk': 'component layout { <div>{props.children}</div> }',
		'app/(public)/layout.vsk': 'component layout { <div>{props.children}</div> }',
		'app/(public)/page.vsk': 'component page { <h1>HOME</h1> }',
		'app/(public)/about/page.vsk': 'component page { <h1>About</h1> }',
	});
	try {
		const tree = scanRoutes(join(tmp, 'app'));
		const chain = (u: string) => matchUrl(tree, u).nodes;
		const last = chain('/about')[chain('/about').length - 1];
		expect(last.fullPath).toEqual('/about');
		expect(last.page).toEqual('Page_Public_about');
		// The group precedes its matched child, and still carries its layout.
		const group = chain('/about').find((n) => n.isGroup);
		expect(group !== undefined).toEqual(true);
		expect(group.layout).toEqual('Layout_Public');
		// For `/` the group IS last (it owns the page there).
		expect(chain('/')[chain('/').length - 1].isGroup).toEqual(true);
	} finally { cleanup(tmp); }
});

test('a group that does not match leaves no trace in the chain', () => {
	const tmp = createFixture({
		'app/layout.vsk': 'component layout { <div>{props.children}</div> }',
		'app/(admin)/layout.vsk': 'component layout { <div>{props.children}</div> }',
		'app/(public)/layout.vsk': 'component layout { <div>{props.children}</div> }',
		'app/(public)/page.vsk': 'component page { <h1>HOME</h1> }',
		'app/(public)/about/page.vsk': 'component page { <h1>About</h1> }',
	});
	try {
		const tree = scanRoutes(join(tmp, 'app'));
		const names = (u: string) => matchUrl(tree, u).nodes.filter((n) => n.page).map((n) => n.page);
		expect(names('/about')).toContain('Page_Public_about');
		// The empty (admin) group must not appear for a (public) route.
		expect(names('/about')).not.toContain('Page_Admin');
	} finally { cleanup(tmp); }
});

// ── Sibling precedence: static beats dynamic ─────────────────────────────
// Regression: child order comes from a localeCompare of directory names,
// which puts `[id]` ahead of `me`, so a literal segment was shadowed by a
// dynamic sibling and its page became unreachable.

console.log('matchUrl precedence\n');

function leafFullPath(match) {
	return match ? match.nodes[match.nodes.length - 1].fullPath : null;
}

test('static sibling wins over a dynamic sibling', () => {
	const tmp = createFixture({
		'users/page.vsk': 'export default component P { <div>x</div> }',
		'users/[id]/page.vsk': 'export default component P { <div>x</div> }',
		'users/me/page.vsk': 'export default component P { <div>x</div> }',
	});
	try {
		const tree = scanRoutes(tmp);
		expect(leafFullPath(matchUrl(tree, '/users/me'))).toBe('/users/me');
		expect(matchUrl(tree, '/users/me').params).toEqual({});
		// the dynamic sibling still answers for anything else
		const dyn = matchUrl(tree, '/users/42');
		expect(leafFullPath(dyn)).toBe('/users/:id');
		expect(dyn.params.id).toBe('42');
		// and the collection page is untouched
		expect(leafFullPath(matchUrl(tree, '/users'))).toBe('/users');
	} finally { cleanup(tmp); }
});

test('static sibling wins even when the dynamic sibling has children', () => {
	const tmp = createFixture({
		'users/[id]/posts/page.vsk': 'export default component P { <div>x</div> }',
		'users/me/page.vsk': 'export default component P { <div>x</div> }',
	});
	try {
		const tree = scanRoutes(tmp);
		expect(leafFullPath(matchUrl(tree, '/users/me'))).toBe('/users/me');
	} finally { cleanup(tmp); }
});

test('catch-all loses to a dynamic sibling with its own page', () => {
	const tmp = createFixture({
		'[id]/page.vsk': 'export default component P { <div>x</div> }',
		'[...rest]/page.vsk': 'export default component P { <div>x</div> }',
	});
	try {
		const tree = scanRoutes(tmp);
		expect(leafFullPath(matchUrl(tree, '/docs'))).toBe('/:id');
	} finally { cleanup(tmp); }
});

test('precedence does not reorder the emitted chain for deeper matches', () => {
	const tmp = createFixture({
		'users/page.vsk': 'export default component P { <div>x</div> }',
		'users/[id]/page.vsk': 'export default component P { <div>x</div> }',
		'users/[id]/posts/page.vsk': 'export default component P { <div>x</div> }',
		'users/[id]/posts/[pid]/page.vsk': 'export default component P { <div>x</div> }',
	});
	try {
		const tree = scanRoutes(tmp);
		expect(leafFullPath(matchUrl(tree, '/users/42/posts/9'))).toBe('/users/:id/posts/:pid');
		expect(matchUrl(tree, '/users/42/posts/9').params).toEqual({ id: '42', pid: '9' });
		expect(leafFullPath(matchUrl(tree, '/users/42/posts'))).toBe('/users/:id/posts');
	} finally { cleanup(tmp); }
});

console.log(`\nResults: ${passed} passed, ${failed} failed, ${passed + failed} total`);
if (failed > 0) process.exit(1);
console.log('All router tests passed!');
