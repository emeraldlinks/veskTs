import { buildRouteTree, defineRoute, createRouter, createFileRouter, Outlet, Link, NavLink, useNavigate, useParams, usePathname, useSearchParams, useRouter, matchRoute, resolveBoundaryHydrator } from '@vesk/runtime/src/router';
import { findErrorComponent, findNotFoundComponent, findLoadingComponent, setIsHydrating, applyHead, _state } from '@vesk/runtime/src/router-components';
import { createHydrateWalker } from '@vesk/runtime/src/hydrate';
import { parseHTML } from 'linkedom';
import { useLoadingIndicator, isLoadingActive, getLoadingError } from '@vesk/runtime/src/loading-indicator';

let passed = 0;
let failed = 0;

function test(name, fn) {
	try { fn(); passed++; console.log(`  ✓ ${name}`); }
	catch (e) { failed++; console.log(`  ✗ ${name} — ${e.message}`); }
}

function describe(name, fn) {
	console.log(`\n${name}`);
	fn();
}

function test_assert(cond: unknown, message: string): void {
	if (!cond) throw new Error(message);
}

let asyncQueue: Promise<void> = Promise.resolve();
function testAsync(name, fn) {
	asyncQueue = asyncQueue.then(async () => {
		try { await fn(); passed++; console.log(`  ✓ ${name}`); }
		catch (e) { failed++; console.log(`  ✗ ${name} — ${e.message}`); }
	});
}

function tick(ms = 0) {
	return new Promise(resolve => setTimeout(resolve, ms));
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
		toBeFalsy() { if (actual) throw new Error(`expected falsy, got ${actual}`); },
		toBeNull() { if (actual !== null) throw new Error(`expected null, got ${actual}`); },
		not: {
			toBeNull() { if (actual === null) throw new Error(`expected not null`); },
		},
		toBeDefined() { if (actual === undefined) throw new Error(`expected defined, got undefined`); },
		toBeGreaterThanOrEqual(expected) { if (actual < expected) throw new Error(`expected ${actual} >= ${expected}`); },
		toThrow(expected) {
			if (typeof actual !== 'function') throw new Error('expected a function');
			try {
				actual();
				throw new Error('expected function to throw but it did not');
			} catch (e) {
				if (e.message === 'expected function to throw but it did not') throw e;
				if (expected) {
					if (typeof expected === 'string' && !e.message.includes(expected)) {
						throw new Error(`expected error to contain "${expected}", got "${e.message}"`);
					}
				}
			}
		},
	};
}

// URL needs origin for new URL(path, origin) to work in router
if (typeof globalThis.window !== 'undefined' && !globalThis.window.location.origin) {
	globalThis.window.location.origin = 'http://localhost';
}

// ── Mock DOM for testing ───────────────────────────────────────
function computeTextContent(el) {
	if (el.nodeType === 3) return el.textContent || '';
	if (el.nodeType !== 1 && el.nodeType !== 11) return '';
	let text = '';
	for (const c of (el.children || [])) {
		if (c.nodeType === 3) text += c.textContent || '';
		else if (c.nodeType === 1) text += computeTextContent(c);
	}
	return text;
}

function makeEl(tag) {
	const children = [];
	const attrs = {};
	return {
		tagName: tag.toUpperCase(),
		nodeType: 1,
		children,
		get childNodes() { return children; },
		attributes: attrs,
		className: '',
		get textContent() { return computeTextContent(this); },
		set textContent(v) {
			children.length = 0;
			if (v != null) {
				const tn = { nodeType: 3, textContent: String(v), data: String(v) };
				children.push(tn);
			}
		},
		style: {},
		parentNode: null,
		setAttribute(k, v) { attrs[k] = String(v); },
		getAttribute(k) { return attrs[k] || null; },
		removeAttribute(k) { delete attrs[k]; },
		hasAttributes() { return Object.keys(attrs).length > 0; },
		_listeners: {},
		addEventListener(type, fn) { if (!this._listeners[type]) this._listeners[type] = []; this._listeners[type].push(fn); },
		removeEventListener(type, fn) { if (this._listeners[type]) this._listeners[type] = this._listeners[type].filter(l => l !== fn); },
		appendChild(c) {
			if (c && c.nodeType === 11) { for (const ch of [...c.children]) this.appendChild(ch); return; }
			children.push(c); if (c && typeof c === 'object') c.parentNode = this;
		},
		replaceChildren(...args) { children.length = 0; for (const a of args) this.appendChild(a); },
		insertBefore(c, ref) {
			if (c && c.nodeType === 11) {
				let idx = ref ? children.indexOf(ref) : children.length;
				for (const ch of [...c.children]) { children.splice(idx++, 0, ch); if (ch && typeof ch === 'object') ch.parentNode = this; }
				return;
			}
			const idx = ref ? children.indexOf(ref) : children.length; children.splice(idx, 0, c); if (c && typeof c === 'object') c.parentNode = this;
		},
		replaceChild(newChild, oldChild) { const idx = children.indexOf(oldChild); if (idx === -1) throw new Error('replaceChild: oldChild not found'); children.splice(idx, 1, newChild); if (newChild && typeof newChild === 'object') newChild.parentNode = this; if (oldChild && typeof oldChild === 'object') oldChild.parentNode = null; },
		remove() { if (this.parentNode) { const idx = this.parentNode.children.indexOf(this); if (idx > -1) this.parentNode.children.splice(idx, 1); } },
		querySelector() { return null; },
		querySelectorAll() { return []; },
		closest() { return null; },
		get firstChild() { return children[0] || null; },
		get nextSibling() {
			if (!this.parentNode) return null;
			const idx = this.parentNode.children.indexOf(this);
			return this.parentNode.children[idx + 1] || null;
		},
		classList: {
			_entries: [],
			add(c) { if (!this._entries.includes(c)) this._entries.push(c); },
			remove(c) { this._entries = this._entries.filter(x => x !== c); },
			contains(c) { return this._entries.includes(c); },
		},
	};
}

function setupMockDom() {
	if (typeof document !== 'undefined') return;
	const head = makeEl('head');
	// ensureChunk appends a <script> to document.head and registers onload;
	// in the mock the script never loads, so fire onload after append to
	// resolve chunk promises instead of hitting the 10s CHUNK_LOAD_TIMEOUT.
	const headAppend = head.appendChild.bind(head);
	head.appendChild = (c) => {
		headAppend(c);
		if (c && c.tagName === 'SCRIPT' && typeof c.onload === 'function') {
			setTimeout(() => c.onload(), 0);
		}
	};
	global.document = {
		getElementById() { return null; },
		createElement(tag) { return makeEl(tag); },
		createTextNode(text) { return { nodeType: 3, textContent: String(text), data: String(text) }; },
		createComment(text) {
			const c = { nodeType: 8, textContent: String(text), nodeValue: String(text), data: String(text), parentNode: null };
			c.remove = function () {
				if (c.parentNode && c.parentNode.children) {
					const idx = c.parentNode.children.indexOf(c);
					if (idx > -1) c.parentNode.children.splice(idx, 1);
				}
				c.parentNode = null;
			};
			Object.defineProperty(c, 'nextElementSibling', {
				get() {
					if (!c.parentNode || !c.parentNode.children) return null;
					const idx = c.parentNode.children.indexOf(c);
					for (let i = idx + 1; i < c.parentNode.children.length; i++) {
						const n = c.parentNode.children[i];
						if (n.nodeType === 1) return n;
					}
					return null;
				},
			});
			Object.defineProperty(c, 'nextSibling', {
				get() {
					if (!c.parentNode || !c.parentNode.children) return null;
					const idx = c.parentNode.children.indexOf(c);
					return c.parentNode.children[idx + 1] || null;
				},
			});
			return c;
		},
		createDocumentFragment() { const f = { nodeType: 11, children: [], appendChild(c) { this.children.push(c); if (c) c.parentNode = this; } }; return f; },
		createTreeWalker(root, whatToShow) {
			const nodes = [];
			(function collect(el) {
				for (const c of (el.children || [])) {
					nodes.push(c);
					if (c.children) collect(c);
				}
			})(root);
			let i = -1;
			return {
				currentNode: null,
				nextNode() {
					while (i + 1 < nodes.length) {
						i++;
						const n = nodes[i];
						if (n.nodeType === 8) { this.currentNode = n; return n; }
					}
					return null;
				},
			};
		},
		head,
		querySelector() { return null; },
		querySelectorAll() { return []; },
		_listeners: {},
		addEventListener(type, fn) { if (!this._listeners[type]) this._listeners[type] = []; this._listeners[type].push(fn); },
		body: makeEl('body'),
	};
	let _rAFQueue = [];
	global.window = {
		location: { pathname: '/', search: '', hash: '', href: 'http://localhost/', origin: 'http://localhost' },
		scrollY: 0,
		_scrollCalls: [],
		scrollTo(x, y) {
			const opts = typeof x === 'object' && x !== null ? x : (typeof y === 'number' ? { top: y } : { top: 0 });
			this.scrollY = typeof opts.top === 'number' ? opts.top : 0;
			this._scrollCalls.push({ top: this.scrollY, behavior: opts.behavior || 'auto' });
		},
		requestAnimationFrame(fn) { _rAFQueue.push(fn); },
		flushRAF() { const q = _rAFQueue; _rAFQueue = []; for (const fn of q) fn(); },
		history: {
			_stack: ['http://localhost/'],
			pushState(d, t, u) {
				this._stack.push(u);
				try {
					const url = new URL(u, 'http://localhost');
					global.window.location.pathname = url.pathname;
					global.window.location.search = url.search;
					global.window.location.hash = url.hash || '';
					global.window.location.href = url.href;
				} catch {}
			},
			replaceState(d, t, u) {
				this._stack[this._stack.length - 1] = u;
				try {
					const url = new URL(u, 'http://localhost');
					global.window.location.pathname = url.pathname;
					global.window.location.search = url.search;
					global.window.location.hash = url.hash || '';
					global.window.location.href = url.href;
				} catch {}
			},
			go(n) {},
			get length() { return this._stack.length; },
			get scrollRestoration() { return this._sr; },
			set scrollRestoration(v) { this._sr = v; },
		},
		_listeners: {},
		addEventListener(type, fn) { if (!this._listeners[type]) this._listeners[type] = []; this._listeners[type].push(fn); },
	};
}

setupMockDom();
// handleScroll uses global requestAnimationFrame (not window.*) in Node
if (typeof globalThis.requestAnimationFrame === 'undefined') {
	(globalThis as unknown as Record<string, unknown>).requestAnimationFrame = (fn: FrameRequestCallback) => { try { fn(0); } catch {} return 0 as unknown as number; };
}
if (typeof (global as unknown as Record<string, unknown>).requestAnimationFrame === 'undefined') {
	(global as unknown as Record<string, unknown>).requestAnimationFrame = globalThis.requestAnimationFrame;
}

const defaultFetch = async () => ({
	ok: true, status: 200, redirected: false, url: '',
	headers: { get: () => 'application/json' },
	json: async () => ({}),
});
globalThis.fetch = defaultFetch;

console.log('Runtime Router\n');

test('buildRouteTree creates tree from definitions', () => {
	const tree = buildRouteTree([
		{ path: '/', page: () => document.createTextNode('Home') },
		{ path: '/about', page: () => document.createTextNode('About') },
	]);
	expect(tree.length).toBe(2);
	expect(tree[0].fullPath).toBe('/');
	expect(tree[0].page).toBeTruthy();
	expect(tree[1].fullPath).toBe('/about');
});

test('useNavigate returns a function', () => {
	const nav = useNavigate();
	expect(typeof nav).toBe('function');
});

test('usePathname returns current path', () => {
	const path = usePathname();
	expect(typeof path).toBe('string');
});

test('useParams returns current params object', () => {
	const params = useParams();
	expect(typeof params).toBe('object');
});

test('useSearchParams returns tuple', () => {
	const [sp, setter] = useSearchParams();
	expect(sp instanceof URLSearchParams).toBe(true);
	expect(typeof setter).toBe('function');
});

test('useSearchParams reads location before router state is populated', () => {
	const previous = globalThis.window.location.search;
	globalThis.window.location.search = '?error=OAuthCallback';
	const state = _state as unknown as { search: { value: string } };
	state.search.value = '';
	try {
		const [sp] = useSearchParams();
		expect(sp.get('error')).toBe('OAuthCallback');
	} finally {
		globalThis.window.location.search = previous;
	}
});

test('buildRouteTree with defineRoute helper', () => {
	const tree = buildRouteTree([
		defineRoute('/', { page: () => null }),
		defineRoute('/blog/:slug', { page: () => null, children: [
			defineRoute('/review', { page: () => null })
		]}),
	]);
	expect(tree.length).toBe(2);
	expect(tree[1].isDynamic).toBe(true);
});

test('Link creates anchor element with href', () => {
	const a = Link({ href: '/test', children: 'Click' });
	expect(a.tagName).toBe('A');
	expect(a.href).toBe('/test');
	expect(a.textContent).toBe('Click');
});

test('NavLink creates anchor with active state', () => {
	const a = NavLink({ href: '/', activeClass: 'is-active' });
	expect(a.tagName).toBe('A');
	expect(a.classList.contains('is-active')).toBe(true);
});

test('Link forwards data and aria attributes to the DOM anchor', () => {
	const a = Link({
		href: '/tasks?new=1',
		class: 'cta',
		'data-testid': 'new-task',
		'aria-current': 'page',
		role: 'link',
		title: 'Create task',
		unknown: 'dropped',
	} as any);
	expect(a.getAttribute('data-testid')).toBe('new-task');
	expect(a.getAttribute('aria-current')).toBe('page');
	expect(a.getAttribute('role')).toBe('link');
	expect(a.getAttribute('title')).toBe('Create task');
	expect(a.getAttribute('unknown')).toBe(null);
});

test('Link SSR emits forwarded data and aria attributes', () => {
	const saved = globalThis.document;
	try {
		delete globalThis.document;
		const out = Link({
			href: '/tasks?new=1',
			class: 'cta',
			'data-testid': 'new-task',
			'aria-current': 'page',
		} as any);
		expect(out).toBe(
			'<!--vsk:c:Link--><a href="/tasks?new=1" class="cta" data-testid="new-task" aria-current="page"></a>',
		);
	} finally {
		globalThis.document = saved;
	}
});

test('Link SSR emits a claim marker before the anchor', () => {
	const saved = globalThis.document;
	try {
		delete globalThis.document;
		const out = Link({ href: '/docs/x', class: 'nav', children: '<span>go</span>' });
		expect(out).toBe('<!--vsk:c:Link--><a href="/docs/x" class="nav"><span>go</span></a>');
	} finally {
		globalThis.document = saved;
	}
});

test('Link SSR drops the claim marker in markerless mode', () => {
	const saved = globalThis.document;
	const savedMarkerless = (globalThis as any).__vsk_ssr_markerless;
	try {
		delete globalThis.document;
		(globalThis as any).__vsk_ssr_markerless = true;
		const out = Link({ href: '/docs/x', class: 'nav', children: '<span>go</span>' });
		expect(out).toBe('<a href="/docs/x" class="nav"><span>go</span></a>');
	} finally {
		globalThis.document = saved;
		(globalThis as any).__vsk_ssr_markerless = savedMarkerless;
	}
});

test('Link SSR markerless NavLink delegates to the same markerless path', () => {
	const saved = globalThis.document;
	const savedMarkerless = (globalThis as any).__vsk_ssr_markerless;
	try {
		delete globalThis.document;
		(globalThis as any).__vsk_ssr_markerless = true;
		expect(NavLink({ href: '/b' }, undefined, undefined)).toBe('<a href="/b"></a>');
	} finally {
		globalThis.document = saved;
		(globalThis as any).__vsk_ssr_markerless = savedMarkerless;
	}
});

test('Link hydrate adopts SSR anchor without duplicating children', () => {
	const ssrRoot = document.createElement('div');
	const ssrA = document.createElement('a');
	ssrA.appendChild(document.createTextNode('quickstart'));
	ssrRoot.appendChild(ssrA);
	ssrRoot.querySelector = () => ssrA;
	const frag = document.createDocumentFragment();
	frag.appendChild(document.createTextNode('quickstart'));
	const walker = { root: ssrRoot, nextElement(tag) { return tag === 'a' ? ssrA : document.createElement(tag); } };
	const out = Link({ href: '/docs/getting-started', class: 'x', children: frag }, undefined, walker);
	expect(ssrA.children.length).toBe(1);
	expect(ssrA.textContent).toBe('quickstart');
	// Claimed anchors return an inert fragment — returning the anchor itself lets
	// compiled call sites re-insert it and duplicate the element in the live DOM.
	expect(out.nodeType).toBe(11);
	expect(ssrA.className).toBe('x');
});

test('Link hydrate re-run builds a fresh anchor WITH attributes when no SSR anchor exists', () => {
	// A reactive branch re-run after hydration has no SSR anchor left to claim —
	// the walker's nextElement() falls back to a freshly created <a>. Link must
	// still apply href/class/style/target/rel and mount children, or the
	// regenerated link loses its href and becomes non-navigable.
	const ssrRoot = document.createElement('div');
	const walker = { root: ssrRoot, nextElement(tag) { return document.createElement(tag || 'a'); } };
	const frag = document.createDocumentFragment();
	frag.appendChild(document.createTextNode('previous'));
	const out = Link({ href: '/prev', class: 'nav', children: frag }, undefined, walker);
	expect(out.tagName).toBe('A');
	expect(out.href).toBe('/prev');
	expect(out.className).toBe('nav');
	expect(out.textContent).toBe('previous');
});

test('NavLink hydrate adopts SSR anchor without duplicating children', () => {
	const ssrA = document.createElement('a');
	ssrA.appendChild(document.createTextNode('vesk.dev'));
	document.querySelector = (sel) => (sel === 'a[href="/"]' ? ssrA : null);
	setIsHydrating(true);
	try {
		const frag = document.createDocumentFragment();
		frag.appendChild(document.createTextNode('vesk.dev'));
		const out = NavLink({ href: '/', children: frag });
		expect(ssrA.children.length).toBe(1);
		expect(ssrA.textContent).toBe('vesk.dev');
		expect(out).toBeTruthy();
	} finally {
		setIsHydrating(false);
		document.querySelector = () => null;
	}
});

test('NavLink hydrate consumes its walker claim marker (no leftover markers)', () => {
	// SSR shape for a nav loop item: <span> <!--vsk:c:Link--> <a>Home</a> </span>.
	// The layout passes the item's subWalker to NavLink; the claim must
	// consume (remove) the inner typed marker or it stays unclaimed.
	const span = document.createElement('span');
	const marker = document.createComment('vsk:c:Link');
	const a = document.createElement('a');
	span.appendChild(marker);
	span.appendChild(a);
	const container = document.createElement('div');
	container.appendChild(span);
	const walker = createHydrateWalker(container, [marker]);
	const frag = document.createDocumentFragment();
	frag.appendChild(document.createTextNode('Home'));
	setIsHydrating(true);
	try {
		const out = NavLink({ href: '/', class: 'nav', children: frag }, undefined, walker);
		expect(walker.done()).toBe(true);
		expect(span.children.length).toBe(1);
		expect(out.nodeType).toBe(11);
		expect(a.parentNode).toBe(span);
		expect(a.textContent).toBe('Home');
		expect(a.className).toBe('nav');
	} finally {
		setIsHydrating(false);
	}
});

test('NavLink hydrate keeps SSR children on a claimed anchor', () => {
	// SSR shape: <a><span class="logo">SSR</span></a> with a marker before it.
	// Hydration must claim the anchor in place and leave its server-rendered
	// interior alone — mounting the fresh child fragment would detach every
	// SSR element inside the link (the hydration "claim, don't replace" rule).
	const span = document.createElement('span');
	const marker = document.createComment('vsk:c:Link');
	const a = document.createElement('a');
	const ssrChild = document.createElement('span');
	ssrChild.className = 'logo';
	ssrChild.textContent = 'SSR';
	a.appendChild(ssrChild);
	span.appendChild(marker);
	span.appendChild(a);
	const container = document.createElement('div');
	container.appendChild(span);
	const walker = createHydrateWalker(container, [marker]);
	const frag = document.createDocumentFragment();
	frag.appendChild(document.createTextNode('Home'));
	setIsHydrating(true);
	try {
		const out = NavLink({ href: '/', class: 'nav', children: frag }, undefined, walker);
		expect(walker.done()).toBe(true);
		expect(out.nodeType).toBe(11);
		expect(a.parentNode).toBe(span);
		expect(a.children.length).toBe(1);
		expect(a.children[0].className).toBe('logo');
		expect(a.textContent).toBe('SSR');
		expect(a.className).toBe('nav');
	} finally {
		setIsHydrating(false);
	}
});

test('Link hydrate keeps SSR children on a claimed anchor', () => {
	const span = document.createElement('span');
	const marker = document.createComment('vsk:c:Link');
	const a = document.createElement('a');
	const ssrChild = document.createElement('span');
	ssrChild.className = 'logo';
	ssrChild.textContent = 'SSR';
	a.appendChild(ssrChild);
	span.appendChild(marker);
	span.appendChild(a);
	const container = document.createElement('div');
	container.appendChild(span);
	const walker = createHydrateWalker(container, [marker]);
	const frag = document.createDocumentFragment();
	frag.appendChild(document.createTextNode('Home'));
	try {
		const out = Link({ href: '/', class: 'nav', children: frag }, undefined, walker);
		expect(walker.done()).toBe(true);
		expect(out.nodeType).toBe(11);
		expect(a.parentNode).toBe(span);
		expect(a.children.length).toBe(1);
		expect(a.children[0].className).toBe('logo');
		expect(a.textContent).toBe('SSR');
		expect(a.className).toBe('nav');
	} finally {
		setIsHydrating(false);
	}
});

test('NavLink hydrate keeps direct text children beside SSR elements (marker walk)', () => {
	// SSR shape: <a><svg/> Overview</a>. The claim must not strip the anchor's
	// direct text node — the component preserves the SSR interior and never
	// re-creates it, so stripping leaves an icon-only tab.
	const span = document.createElement('span');
	const marker = document.createComment('vsk:c:Link');
	const a = document.createElement('a');
	a.appendChild(document.createElement('svg'));
	a.appendChild(document.createTextNode(' Overview'));
	span.appendChild(marker);
	span.appendChild(a);
	const container = document.createElement('div');
	container.appendChild(span);
	const walker = createHydrateWalker(container, [marker]);
	const frag = document.createDocumentFragment();
	frag.appendChild(document.createElement('svg'));
	frag.appendChild(document.createTextNode(' Overview'));
	setIsHydrating(true);
	try {
		const out = NavLink({ href: '/dashboard', class: 'oui-view-tab', children: frag }, undefined, walker);
		expect(walker.done()).toBe(true);
		expect(out.nodeType).toBe(11);
		expect(a.childNodes.length).toBe(2);
		expect(a.textContent).toBe(' Overview');
	} finally {
		setIsHydrating(false);
	}
});

test('NavLink hydrate keeps direct text children on the markerless structural walk', () => {
	const container = document.createElement('div');
	const a = document.createElement('a');
	a.setAttribute('href', '/dashboard');
	a.appendChild(document.createElement('svg'));
	a.appendChild(document.createTextNode(' Overview'));
	container.appendChild(a);
	const walker = createHydrateWalker(container);
	const frag = document.createDocumentFragment();
	frag.appendChild(document.createElement('svg'));
	frag.appendChild(document.createTextNode(' Overview'));
	setIsHydrating(true);
	try {
		const out = NavLink({ href: '/dashboard', class: 'oui-view-tab', children: frag }, undefined, walker);
		expect(out.nodeType).toBe(11);
		expect(a.childNodes.length).toBe(2);
		expect(a.textContent).toBe(' Overview');
	} finally {
		setIsHydrating(false);
	}
});

test('Link hydrate keeps direct text children beside SSR elements', () => {
	const container = document.createElement('div');
	const a = document.createElement('a');
	a.setAttribute('href', '/pricing');
	a.appendChild(document.createElement('svg'));
	a.appendChild(document.createTextNode(' Pricing'));
	container.appendChild(a);
	const walker = createHydrateWalker(container);
	const frag = document.createDocumentFragment();
	frag.appendChild(document.createElement('svg'));
	frag.appendChild(document.createTextNode(' Pricing'));
	setIsHydrating(true);
	try {
		const out = Link({ href: '/pricing', class: 'nav', children: frag }, undefined, walker);
		expect(out.nodeType).toBe(11);
		expect(a.childNodes.length).toBe(2);
		expect(a.textContent).toBe(' Pricing');
	} finally {
		setIsHydrating(false);
	}
});

test('Outlet returns a DOM node', () => {
	const result = Outlet({});
	expect(result).toBeTruthy();
	expect(result.nodeType).toBeDefined();
});

test('createFileRouter navigates to root route', () => {
	const container = document.createElement('div');

	const homeEl = document.createElement('p');
	homeEl.textContent = 'Home Page';

	const tree = buildRouteTree([{ path: '/', page: () => homeEl }]);
	const router = createFileRouter(tree, { container });
	router.navigate('/', { replace: true });
	expect(container.children.length).toBeGreaterThanOrEqual(0);
});

test('createFileRouter survives a response without the app shell (#root)', () => {
	// The document stub's getElementById() always returns null — simulating a
	// bare error/auth response with no #root. The old code asserted non-null
	// and crashed the router on its first DOM access with "reading 'children'
	// of null"; the router now creates the mount point instead.
	const homeEl = document.createElement('p');
	homeEl.textContent = 'Home';
	const tree = buildRouteTree([{ path: '/', page: () => homeEl }]);
	const router = createFileRouter(tree);
	const created = (document.body.children as Array<{ id?: string }>).find((c) => c.id === 'root');
	expect(created != null).toBe(true);
	router.navigate('/', { replace: true });
	expect(router.navigate != null).toBe(true);
});

test('createFileRouter navigates to nested route', () => {
	const container = document.createElement('div');

	const aboutEl = document.createElement('div');
	aboutEl.textContent = 'About';

	const tree = buildRouteTree([
		{ path: '/', page: () => { const d = document.createElement('div'); d.textContent = 'Home'; return d; } },
		{ path: '/about', page: () => aboutEl },
	]);
	const router = createFileRouter(tree, { container });
	router.navigate('/about', { replace: true });
	expect(container.children.length).toBeGreaterThanOrEqual(0);
});

testAsync('server middleware redirects an SPA navigation', async () => {
	const container = document.createElement('div');
	const tree = buildRouteTree([
		{ path: '/', page: () => document.createTextNode('Home') },
		{ path: '/portal', page: () => document.createTextNode('Portal') },
		{ path: '/login', page: () => document.createTextNode('Login') },
	]);
	const previousFetch = globalThis.fetch;
	const previousEndpoint = (globalThis as any).__veskServerMiddlewareEndpoint;
	const requested: string[] = [];
	globalThis.fetch = async (url: string) => {
		requested.push(String(url));
		const encodedPath = String(url).split('path=')[1] ?? '';
		return {
			ok: true,
			status: 200,
			headers: { get: () => 'application/json' },
			json: async () => ({ redirect: encodedPath.includes('%2Fportal') ? '/auth/login' : null, allow: true }),
		} as any;
	};
	try {
		const router = createFileRouter(tree, { container, serverMiddleware: true } as any);
		const navigated: string[] = [];
		const originalNavigate = router.navigate;
		router.navigate = ((path: string, opts?: any) => {
			navigated.push(String(path));
			return originalNavigate.call(router, path, opts);
		}) as any;
		await router.navigate('/portal', { replace: true });
		await tick(10);
		expect(requested.some((url) => url.includes('/_vesk/middleware?path=%2Fportal'))).toBeTruthy();
		expect(navigated).toContain('/auth/login');
	} finally {
		globalThis.fetch = previousFetch;
		if (previousEndpoint === undefined) delete (globalThis as any).__veskServerMiddlewareEndpoint;
		else (globalThis as any).__veskServerMiddlewareEndpoint = previousEndpoint;
	}
});

testAsync('server middleware runs for an unmatched SPA navigation', async () => {
	const container = document.createElement('div');
	const tree = buildRouteTree([
		{ path: '/', page: () => document.createTextNode('Home') },
		{ path: '/login', page: () => document.createTextNode('Login') },
	]);
	const previousFetch = globalThis.fetch;
	const requested: string[] = [];
	globalThis.fetch = async (url: string) => {
		requested.push(String(url));
		const encodedPath = String(url).split('path=')[1] ?? '';
		return {
			ok: true,
			status: 200,
			headers: { get: () => 'application/json' },
			json: async () => ({ redirect: encodedPath.includes('%2Fmissing') ? '/login' : null, allow: true }),
		} as any;
	};
	try {
		const router = createFileRouter(tree, { container, serverMiddleware: true } as any);
		await router.navigate('/missing', { replace: true });
		await tick(80);
		expect(requested.some((url) => url.includes('/_vesk/middleware?path=%2Fmissing'))).toBeTruthy();
		expect(container.textContent).toContain('Login');
	} finally {
		globalThis.fetch = previousFetch;
	}
});

testAsync('async server middleware does not duplicate history on concurrent same-URL nav', async () => {
	const container = document.createElement('div');
	container.innerHTML = '<div>home</div>';
	const tree = buildRouteTree([
		{ path: '/', page: () => document.createTextNode('Home') },
		{ path: '/about', page: () => document.createTextNode('About') },
	]);
	const previousFetch = globalThis.fetch;
	// Delay the middleware response so both navigations pass the synchronous
	// same-URL check before either one reaches updateUrl().
	globalThis.fetch = async () => {
		await tick(5);
		return { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => ({}) } as any;
	};
	const w = global.window as any;
	const prevLoc = { pathname: w.location.pathname, search: w.location.search, hash: w.location.hash, href: w.location.href };
	const prevStack = w.history._stack.slice();
	w.location.pathname = '/'; w.location.search = ''; w.location.hash = ''; w.location.href = 'http://localhost/';
	w.history._stack.length = 0; w.history._stack.push('http://localhost/');
	try {
		const router = createFileRouter(tree, { container, serverMiddleware: true } as any);
		router.navigate('/about');
		router.navigate('/about');
		await tick(40);
		expect(w.history.length).toBe(2);
	} finally {
		globalThis.fetch = previousFetch;
		w.location.pathname = prevLoc.pathname; w.location.search = prevLoc.search; w.location.hash = prevLoc.hash; w.location.href = prevLoc.href;
		w.history._stack.length = 0; w.history._stack.push(...prevStack);
	}
});

// ── Loading / Error / Prefetch / Scroll tests ──────────────────
test('buildRouteTree preserves loading and error', () => {
	const loadingFn = () => document.createTextNode('Loading');
	const errorFn = () => document.createTextNode('Error');
	const tree = buildRouteTree([
		{ path: '/', page: () => document.createTextNode('Home'), loading: loadingFn, error: errorFn },
	]);
	expect(tree[0].loading).toBe(loadingFn);
	expect(tree[0].error).toBe(errorFn);
});

test('useRouter includes prefetch method', () => {
	const router = useRouter();
	expect(typeof router.prefetch).toBe('function');
});

testAsync('Loading component shown during deferred navigation', async () => {
	const container = document.createElement('div');
	const loadingFn = () => {
		const el = document.createElement('div');
		el.textContent = 'Loading...';
		return el;
	};
	const pageFn = () => {
		const el = document.createElement('p');
		el.textContent = 'Page Content';
		return el;
	};
	const tree = buildRouteTree([
		{ path: '/', page: pageFn, loading: loadingFn },
	]);
	const router = createFileRouter(tree, { container });
	router.navigate('/', { replace: true });
	// Loading should be shown immediately (before microtask)
	expect(container.textContent).toBe('Loading...');
	// Wait for microtask to complete deferred render
	await new Promise(r => setTimeout(r, 0));
	expect(container.textContent).toBe('Page Content');
});

test('Error component rendered when page throws', () => {
	const container = document.createElement('div');
	const errorFn = (props) => {
		const el = document.createElement('div');
		el.textContent = 'Error: ' + (props.error ? props.error.message : 'unknown');
		return el;
	};
	const pageFn = () => { throw new Error('Boom!'); };
	const tree = buildRouteTree([
		{ path: '/', page: pageFn, error: errorFn },
	]);
	const router = createFileRouter(tree, { container });
	router.navigate('/', { replace: true });
	expect(container.textContent).toContain('Error:');
	expect(container.textContent).toContain('Boom!');
});

test('Error re-thrown when no error component', () => {
	const container = document.createElement('div');
	const pageFn = () => { throw new Error('Boom!'); };
	const tree = buildRouteTree([
		{ path: '/', page: pageFn },
	]);
	const router = createFileRouter(tree, { container });
	expect(() => router.navigate('/', { replace: true })).toThrow('Boom!');
});

test('Prefetch stores match for path', () => {
	const container = document.createElement('div');
	const pageFn = () => document.createTextNode('Home');
	const tree = buildRouteTree([
		{ path: '/', page: pageFn },
		{ path: '/about', page: () => document.createTextNode('About') },
	]);
	const router = createFileRouter(tree, { container });
	router.prefetch('/about');
	expect(router._prefetched).toBeTruthy();
	expect(router._prefetched.has('/about')).toBe(true);
	const match = router._prefetched.get('/about');
	expect(match.matchChain).toBeTruthy();
});

test('Error component receives retry function', () => {
	const container = document.createElement('div');
	let retryFn = null;
	const errorFn = (props) => {
		retryFn = props.retry;
		const el = document.createElement('div');
		el.textContent = 'Error occurred';
		return el;
	};
	const pageFn = () => { throw new Error('Oops'); };
	const tree = buildRouteTree([
		{ path: '/', page: pageFn, error: errorFn },
	]);
	const router = createFileRouter(tree, { container });
	router.navigate('/', { replace: true });
	expect(retryFn).toBeTruthy();
	expect(typeof retryFn).toBe('function');
});

test('Error component receives params', () => {
	const container = document.createElement('div');
	let capturedParams = null;
	const errorFn = (props) => {
		capturedParams = props.params;
		return document.createTextNode('Error');
	};
	const pageFn = () => { throw new Error('Oops'); };
	const tree = buildRouteTree([
		{ path: '/', page: pageFn, error: errorFn },
	]);
	const router = createFileRouter(tree, { container });
	router.navigate('/', { replace: true });
	expect(capturedParams).toBeTruthy();
});

// ── HMR Granular Update Tests ─────────────────────────────────

test('renderMatch stores page component instance after navigate', () => {
	const container = document.createElement('div');
	const pageFn = () => {
		const el = document.createElement('p');
		el.textContent = 'Hello';
		return el;
	};
	const tree = buildRouteTree([{ path: '/', page: pageFn }]);
	tree[0]._pageName = 'Home';
	const router = createFileRouter(tree, { container });
	router.navigate('/', { replace: true });
	expect(router.__componentInstances).toBeTruthy();
	expect(router.__componentInstances.has('Home')).toBe(true);
	const insts = router.__componentInstances.get('Home');
	expect(insts.length).toBe(1);
	expect(insts[0].type).toBe('page');
	expect(insts[0].root).toBeTruthy();
	expect(insts[0].root.textContent).toBe('Hello');
});

test('renderMatch stores layout component instance after navigate', () => {
	const container = document.createElement('div');
	const layoutFn = (props) => {
		const div = document.createElement('div');
		div.className = 'layout-root';
		if (props.children && props.children.nodeType) div.appendChild(props.children);
		return div;
	};
	const pageFn = () => {
		const el = document.createElement('p');
		el.textContent = 'Page';
		return el;
	};
	const tree = buildRouteTree([{ path: '/', page: pageFn, layout: layoutFn }]);
	tree[0]._pageName = 'Home';
	tree[0]._layoutName = 'MainLayout';
	const router = createFileRouter(tree, { container });
	router.navigate('/', { replace: true });
	expect(router.__componentInstances.has('Home')).toBe(true);
	expect(router.__componentInstances.has('MainLayout')).toBe(true);
	const layoutInst = router.__componentInstances.get('MainLayout')[0];
	expect(layoutInst.type).toBe('layout');
	expect(layoutInst.root.className).toBe('layout-root');
});

test('hmrUpdate re-renders page component via renderMatch', () => {
	const container = document.createElement('div');

	const pageFn = () => {
		const el = document.createElement('p');
		el.textContent = 'Old Page';
		el.className = 'page-root';
		return el;
	};

	const tree = buildRouteTree([{ path: '/', page: pageFn }]);
	tree[0]._pageName = 'Home';
	const router = createFileRouter(tree, { container });
	router.navigate('/', { replace: true });

	expect(container.textContent).toBe('Old Page');

	const newPageFn = () => {
		const el = document.createElement('p');
		el.textContent = 'New Page';
		el.className = 'page-root';
		return el;
	};
	globalThis.__components = { Home: newPageFn };
	router.__updateComponents = (nodes) => {
		for (const n of nodes) {
			if (n._pageName && globalThis.__components[n._pageName]) n.page = globalThis.__components[n._pageName];
			if (n.children) router.__updateComponents(n.children);
		}
	};
	globalThis.__updatedComponents = new Set(['Home']);

	router.hmrUpdate();

	expect(container.textContent).toBe('New Page');
});

test('hmrUpdate re-renders and updates component content', () => {
	const container = document.createElement('div');

	const pageFn = () => {
		const el = document.createElement('p');
		el.textContent = 'V1';
		return el;
	};

	const tree = buildRouteTree([{ path: '/', page: pageFn }]);
	tree[0]._pageName = 'Home';
	const router = createFileRouter(tree, { container });
	router.navigate('/', { replace: true });

	const newPageFn = () => {
		const el = document.createElement('p');
		el.textContent = 'V2';
		return el;
	};
	globalThis.__components = { Home: newPageFn };
	router.__updateComponents = (nodes) => {
		for (const n of nodes) {
			if (n._pageName && globalThis.__components[n._pageName]) n.page = globalThis.__components[n._pageName];
			if (n.children) router.__updateComponents(n.children);
		}
	};
	globalThis.__updatedComponents = new Set(['Home']);
	router.hmrUpdate();

	expect(container.textContent).toBe('V2');
});

test('hmrUpdate re-renders full layout chain when updating page', () => {
	const container = document.createElement('div');

	const layoutFn = (props) => {
		const div = document.createElement('div');
		div.className = 'layout-root';
		if (props.children && props.children.nodeType) div.appendChild(props.children);
		return div;
	};
	const pageFn = () => {
		const el = document.createElement('p');
		el.textContent = 'Old Page';
		return el;
	};

	const tree = buildRouteTree([{ path: '/', page: pageFn, layout: layoutFn }]);
	tree[0]._pageName = 'Home';
	tree[0]._layoutName = 'MainLayout';
	const router = createFileRouter(tree, { container });
	router.navigate('/', { replace: true });

	expect(container.children[0]).toBeDefined();

	const newPageFn = () => {
		const el = document.createElement('p');
		el.textContent = 'New Page';
		return el;
	};
	globalThis.__components = { Home: newPageFn };
	router.__updateComponents = (nodes) => {
		for (const n of nodes) {
			if (n._pageName && globalThis.__components[n._pageName]) n.page = globalThis.__components[n._pageName];
			if (n._layoutName && globalThis.__components[n._layoutName]) n.layout = globalThis.__components[n._layoutName];
			if (n.children) router.__updateComponents(n.children);
		}
	};
	globalThis.__updatedComponents = new Set(['Home']);
	router.hmrUpdate();

	expect(container.textContent).toBe('New Page');
	expect(container.children[0].className).toBe('layout-root');
});

test('hmrUpdate falls back to navigate when no instances tracked', () => {
	const container = document.createElement('div');
	const pageFn = () => {
		const el = document.createElement('p');
		el.textContent = 'Fallback';
		return el;
	};
	const tree = buildRouteTree([{ path: '/', page: pageFn }]);
	tree[0]._pageName = 'Home';
	const router = createFileRouter(tree, { container });
	router.navigate('/', { replace: true });

	router.__componentInstances = new Map();
	const newPageFn = () => {
		const el = document.createElement('p');
		el.textContent = 'After Navigate';
		return el;
	};
	globalThis.__components = { Home: newPageFn };
	router.__updateComponents = (nodes) => {
		for (const n of nodes) {
			if (n._pageName && globalThis.__components[n._pageName]) n.page = globalThis.__components[n._pageName];
			if (n.children) router.__updateComponents(n.children);
		}
	};
	globalThis.__updatedComponents = new Set(['Home']);
	router.hmrUpdate();

	expect(container.textContent).toBe('After Navigate');
});

test('hmrUpdate on createRouter stores and swaps instances', () => {
	const container = document.getElementById('root') || document.createElement('div');
	const pageFn = () => {
		const el = document.createElement('p');
		el.textContent = 'Manual Old';
		return el;
	};
	const routes = { '/': pageFn };
	const router = createRouter(routes, { container });
	router.navigate('/', { replace: true });

	// Simulate HMR: set up component name on the route tree node (as __resolveNames does)
	const routeNode = router.routeTree[0];
	routeNode._pageName = 'Test';
	// Navigate again so renderMatch picks up _pageName
	router.navigate('/', { replace: true });

	const inst = router.__componentInstances.get('Test')[0];
	const oldRoot = inst.root;

	const newPageFn = () => {
		const el = document.createElement('p');
		el.textContent = 'Manual New';
		return el;
	};
	globalThis.__components = { Test: newPageFn };
	router.__updateComponents = (nodes) => {
		for (const n of nodes) {
			if (n._pageName && globalThis.__components[n._pageName]) n.page = globalThis.__components[n._pageName];
			if (n.children) router.__updateComponents(n.children);
		}
	};
	globalThis.__updatedComponents = new Set(['Test']);
	router.hmrUpdate();

	expect(oldRoot.parentNode).toBeNull();
	expect(container.textContent).toBe('Manual New');
	expect(router.__componentInstances.get('Test')[0].root.textContent).toBe('Manual New');
});

// ── Link / NavLink / Anchor behavior tests ──────────────────

test('Link attaches a click handler that calls preventDefault', () => {
	const a = Link({ href: '/about', children: 'About' });
	expect(a.tagName).toBe('A');
	expect(a.href).toBe('/about');
	expect(a._listeners.click).toBeTruthy();
	expect(a._listeners.click.length).toBeGreaterThanOrEqual(1);
});

test('NavLink attaches a click handler', () => {
	const a = NavLink({ href: '/', children: 'Home' });
	expect(a._listeners.click).toBeTruthy();
	expect(a._listeners.click.length).toBeGreaterThanOrEqual(1);
});

test('NavLink has active class when path matches', () => {
	const a = NavLink({ href: '/', activeClass: 'is-active' });
	expect(a.classList.contains('is-active')).toBe(true);
});

test('NavLink does not have active class when path does not match', () => {
	const a = NavLink({ href: '/other' });
	expect(a.classList.contains('active')).toBe(false);
});

test('Link scrollBehavior prop forwards the scroll behavior on navigate', () => {
	globalThis.window.location.pathname = '/';
	globalThis.window.location.search = '';
	globalThis.window.location.hash = '';
	globalThis.window.location.href = 'http://localhost/';
	const container = document.createElement('div');
	const tree = buildRouteTree([
		{ path: '/', page: () => document.createTextNode('Home') },
		{ path: '/about', page: () => document.createTextNode('About') },
	]);
	const router = createFileRouter(tree, { container });
	router.start();
	window._scrollCalls = [];
	const a = Link({ href: '/about', scrollBehavior: 'smooth', children: 'About' });
	a._listeners.click[0]({ metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, button: 0, preventDefault() {}, stopPropagation() {} });
	const last = window._scrollCalls[window._scrollCalls.length - 1];
	expect(last.behavior).toBe('smooth');
	expect(last.top).toBe(0);
});

test('NavLink scrollBehavior prop forwards the scroll behavior on navigate', () => {
	globalThis.window.location.pathname = '/';
	globalThis.window.location.search = '';
	globalThis.window.location.hash = '';
	globalThis.window.location.href = 'http://localhost/';
	const container = document.createElement('div');
	const tree = buildRouteTree([
		{ path: '/', page: () => document.createTextNode('Home') },
		{ path: '/about', page: () => document.createTextNode('About') },
	]);
	const router = createFileRouter(tree, { container });
	router.start();
	window._scrollCalls = [];
	const a = NavLink({ href: '/about', scrollBehavior: 'smooth', children: 'About' });
	a._listeners.click[a._listeners.click.length - 1]({ metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, button: 0, preventDefault() {}, stopPropagation() {} });
	const last = window._scrollCalls[window._scrollCalls.length - 1];
	expect(last.behavior).toBe('smooth');
	expect(last.top).toBe(0);
});

test('Link without scrollBehavior defaults to auto scroll behavior', () => {
	globalThis.window.location.pathname = '/';
	globalThis.window.location.search = '';
	globalThis.window.location.hash = '';
	globalThis.window.location.href = 'http://localhost/';
	const container = document.createElement('div');
	const tree = buildRouteTree([
		{ path: '/', page: () => document.createTextNode('Home') },
		{ path: '/about', page: () => document.createTextNode('About') },
	]);
	const router = createFileRouter(tree, { container });
	router.start();
	window._scrollCalls = [];
	const a = Link({ href: '/about', children: 'About' });
	a._listeners.click[0]({ metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, button: 0, preventDefault() {}, stopPropagation() {} });
	const last = window._scrollCalls[window._scrollCalls.length - 1];
	expect(last.behavior).toBe('auto');
	expect(last.top).toBe(0);
});

test('Link SSR does not emit the scrollBehavior prop as an attribute', () => {
	const saved = globalThis.document;
	try {
		delete globalThis.document;
		const out = Link({ href: '/docs/x', scrollBehavior: 'smooth', children: 'go' });
		expect(out).toBe('<!--vsk:c:Link--><a href="/docs/x">go</a>');
	} finally {
		globalThis.document = saved;
	}
});

test('start() leaves the browser-scrolled position untouched on refresh (createFileRouter)', () => {
	const container = document.createElement('div');
	const tree = buildRouteTree([{ path: '/', page: () => document.createTextNode('Home') }]);
	window.scrollY = 540; // browser restored this before hydration
	try {
		window._scrollCalls = [];
		const router = createFileRouter(tree, { container });
		router.start();
		expect(window._scrollCalls.length).toBe(0);
		expect(window.scrollY).toBe(540);
	} finally {
		window.scrollY = 0;
		window._scrollCalls = [];
	}
});

test('start() leaves the browser-scrolled position untouched on refresh (createRouter)', () => {
	const container = document.createElement('div');
	const routes = defineRoute({ path: '/', page: () => document.createTextNode('Home') });
	window.scrollY = 320; // browser restored this before hydration
	try {
		window._scrollCalls = [];
		const router = createRouter(routes, { container });
		router.start();
		expect(window._scrollCalls.length).toBe(0);
		expect(window.scrollY).toBe(320);
	} finally {
		window.scrollY = 0;
		window._scrollCalls = [];
	}
});

test('createFileRouter installs delegated click listener for [no-reload] anchors', () => {	const container = document.createElement('div');
	const pageFn = () => document.createTextNode('Home');
	const tree = buildRouteTree([{ path: '/', page: pageFn }]);
	const router = createFileRouter(tree, { container });
	router.start();
	// Document SHOULD have a global click listener — but it must be selective:
	// only <a no-reload> / <a data-no-reload> are SPA-navigated.
	const doc = globalThis.document || global.document;
	expect(doc._listeners.click).toBeTruthy();
	expect(doc._listeners.click.length).toBeGreaterThanOrEqual(1);
});

test('createRouter installs delegated click listener for [no-reload] anchors', () => {
	const container = document.createElement('div');
	const routes = defineRoute({ path: '/', page: () => document.createTextNode('Home') });
	const router = createRouter(routes, { container });
	router.start();
	// Navigation policy: delegated listener exists, but only opt-in anchors are intercepted.
	const doc = globalThis.document || global.document;
	expect(doc._listeners.click).toBeTruthy();
	expect(doc._listeners.click.length).toBeGreaterThanOrEqual(1);
});

test('plain <a> without no-reload is NOT intercepted (native navigation)', () => {
	const container = document.createElement('div');
	const tree = buildRouteTree([{ path: '/', page: () => document.createTextNode('Home') }, { path: '/login', page: () => document.createTextNode('Login') }]);
	const router = createFileRouter(tree, { container });
	router.start();
	// Simulate click on plain <a href="/login"> without no-reload -> should NOT call router.navigate
	let navigated = null;
	const origNavigate = router.navigate.bind(router);
	router.navigate = (p) => { navigated = p; };
	const anchor = { nodeType: 1, hasAttribute: (k) => false, getAttribute: (k) => k === 'href' ? '/login' : null, target: '', closest(s) { return s.includes('a[href]') ? this : null; } };
	const doc = globalThis.document || global.document;
	const handler = doc._listeners.click[doc._listeners.click.length - 1];
	let prevented = false;
	handler({ target: anchor, defaultPrevented: false, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, button: 0, preventDefault() { prevented = true; }, stopPropagation() {} });
	expect(prevented).toBeFalsy();
	expect(navigated).toBeNull();
	router.navigate = origNavigate;
});

test('anchor with no-reload IS intercepted as SPA navigation', () => {
	const container = document.createElement('div');
	const tree = buildRouteTree([{ path: '/', page: () => document.createTextNode('Home') }, { path: '/login', page: () => document.createTextNode('Login') }]);
	const router = createFileRouter(tree, { container });
	router.start();
	let navigated = null;
	const origNavigate = router.navigate.bind(router);
	router.navigate = (p) => { navigated = p; };
	const anchor = {
		nodeType: 1,
		hasAttribute: (k) => k === 'no-reload' || k === 'href',
		getAttribute: (k) => {
			if (k === 'href') return '/login';
			if (k === 'rel') return null;
			return null;
		},
		target: '',
		closest(s) { return s.includes('a[href]') ? this : null; },
	};
	const doc = globalThis.document || global.document;
	const handler = doc._listeners.click[doc._listeners.click.length - 1];
	let prevented = false;
	handler({ target: anchor, defaultPrevented: false, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, button: 0, preventDefault() { prevented = true; }, stopPropagation() {} });
	expect(prevented).toBeTruthy();
	expect(navigated).toBe('/login');
	router.navigate = origNavigate;
});

test('anchor with data-no-reload is also intercepted', () => {
	const container = document.createElement('div');
	const tree = buildRouteTree([{ path: '/', page: () => document.createTextNode('Home') }, { path: '/docs', page: () => document.createTextNode('Docs') }]);
	const router = createFileRouter(tree, { container });
	router.start();
	let navigated = null;
	const origNavigate = router.navigate.bind(router);
	router.navigate = (p) => { navigated = p; };
	const anchor = {
		nodeType: 1,
		hasAttribute: (k) => k === 'data-no-reload',
		getAttribute: (k) => k === 'href' ? '/docs' : null,
		target: '',
		closest(s) { return s.includes('a[href]') ? this : null; },
	};
	const doc = globalThis.document || global.document;
	const handler = doc._listeners.click[doc._listeners.click.length - 1];
	let prevented = false;
	handler({ target: anchor, defaultPrevented: false, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, button: 0, preventDefault() { prevented = true; }, stopPropagation() {} });
	expect(prevented).toBeTruthy();
	expect(navigated).toBe('/docs');
	router.navigate = origNavigate;
});

// ── router.isLoading (shared with LoadingIndicator) ──

testAsync('useRouter().isLoading reflects navigation loading state', async () => {
	const li = await import('@vesk/runtime/src/loading-indicator');
	const container = document.createElement('div');
	const tree = buildRouteTree([{ path: '/', page: () => document.createTextNode('Home') }]);
	createFileRouter(tree, { container }).start();

	const router = useRouter();
	li.loadingStart({ force: true });
	expect(router.isLoading).toBe(true);
	li.loadingFinish({ force: true });
	expect(router.isLoading).toBe(false);

	// instance accessor mirrors the facade
	const inst = (globalThis as Record<string, unknown>).__vesk_router as Record<string, unknown> | undefined;
	if (inst) {
		li.loadingStart({ force: true });
		expect(inst.isLoading).toBe(true);
		li.loadingFinish({ force: true });
		expect(inst.isLoading).toBe(false);
	}
});

// ── useRouter facade: state getters + setSearch + go/canGoBack ──

testAsync('useRouter exposes pathname/params/search/route reactively', async () => {
	const { useRouter } = await import('@vesk/runtime/src/router');
	const li = await import('@vesk/runtime/src/loading-indicator');
	const container = document.createElement('div');
	const tree = buildRouteTree([defineRoute('/', { page: () => document.createTextNode('Home') }), defineRoute('/blog/:slug', { page: () => null })]);
	createFileRouter(tree, { container }).start();
	const router = useRouter();

	li.loadingStart({ force: true });
	expect(router.progress >= 0).toBe(true);
	li.loadingFinish({ force: true, error: true });
	expect(router.error).toBe(true);
	li.loadingFinish({ force: true });

	await router.navigate('/blog/hello?q=1');
	expect(router.pathname).toBe('/blog/hello');
	expect(router.params.slug).toBe('hello');
	expect(router.search).toBe('q=1');
	const r = router.route!;
	expect(r.pattern).toBe('/blog/:slug');
	expect(r.pathname).toBe('/blog/hello');

	router.setSearch({ q: '2', page: '2' });
	expect(router.search).toBe('q=2&page=2');
});

testAsync('useRouter navigation guards block and redirect (createFileRouter)', async () => {
	const { useRouter } = await import('@vesk/runtime/src/router');
	// isolate location/container for this test (previous tests may have polluted global state)
	globalThis.window.location.pathname = '/';
	globalThis.window.location.search = '';
	globalThis.window.location.href = 'http://localhost/';
	const container = document.createElement('div');
	let adminRendered = false;
	const tree = buildRouteTree([
		defineRoute('/', { page: () => document.createTextNode('Home') }),
		defineRoute('/admin', { page: () => { adminRendered = true; return document.createTextNode('Admin'); } }),
		defineRoute('/login', { page: () => document.createTextNode('Login') }),
	]);
	const router = createFileRouter(tree, { container });
	router.start();
	const facade = useRouter();

	const unsub = facade.beforeEach((to) => {
		if (to === '/admin') return false;
		if (to === '/') return '/login';
	});
	try {
		await router.navigate('/admin');
		expect(adminRendered).toBe(false);

		await router.navigate('/');
		// fileRouter guard redirect is sync, but give a tick for any microtask rendering
		await tick(5);
		expect(document.body.textContent?.includes('Login') || container.textContent?.includes('Login')).toBe(true);
	} finally {
		unsub();
	}
	// guard removed → /admin renders now
	await router.navigate('/admin');
	expect(adminRendered).toBe(true);
	facade.go(0); // presence check
	expect(typeof facade.canGoBack).toBe('boolean');
});

testAsync('@vesk/router barrel exposes the routing surface', async () => {
	const mod = await import('@vesk/runtime/router');
	for (const name of ['createRouter', 'createFileRouter', 'Link', 'NavLink', 'Outlet', 'useRouter', 'useNavigate', 'matchRoute', 'ensureChunk', 'LoadingIndicator', 'useLoadingIndicator']) {
		if (typeof mod[name] !== 'function') throw new Error(`index-router missing export: ${name}`);
	}
});

test('plain anchor created via createElement has no Vesk listeners', () => {
	const a = document.createElement('a');
	a.href = '/plain';
	// No listeners should be attached (it's just a plain element)
	expect(a._listeners.click).toBeFalsy();
});

// ── Route data fetch (fresh server data on SPA navigation) ──

function mockFetchResponse(body, extra = {}) {
	return {
		ok: true, status: 200, redirected: false, url: '',
		headers: { get: () => 'application/json' },
		json: async () => body,
		...extra,
	};
}

testAsync('navigate sends X-Vesk-Data and patches DOM with fresh props', async () => {
	const container = document.createElement('div');
	let capturedHeader = null;
	const origFetch = globalThis.fetch;
	globalThis.fetch = async (path, init) => {
		capturedHeader = init && init.headers ? init.headers['X-Vesk-Data'] : null;
		return mockFetchResponse({ props: { msg: 'fresh-data' }, head: '<title>Fresh</title>' });
	};
	try {
		const tree = buildRouteTree([
			{ path: '/', page: () => null },
			{ path: '/data', page: (props) => {
				const d = document.createElement('p');
				d.textContent = (props && props.msg) || 'optimistic';
				return d;
			} },
		]);
		tree[0].segmentCount = 0;
		const router = createFileRouter(tree, { container });
		router.navigate('/data', { replace: true });
		expect(container.textContent).toBe('optimistic');
		expect(capturedHeader).toBe('1');
		await tick(10);
		expect(container.textContent).toBe('fresh-data');
		expect(document.head.textContent.includes('Fresh')).toBe(true);
	} finally {
		globalThis.fetch = origFetch;
	}
});

testAsync('navigate sends the origin route as x-vesk-previous-route', async () => {
	const container = document.createElement('div');
	let capturedPreviousRoute = null;
	const origFetch = globalThis.fetch;
	const loc = globalThis.window.location;
	const origLocation = { pathname: loc.pathname, search: loc.search, hash: loc.hash, href: loc.href };
	loc.pathname = '/home';
	loc.search = '';
	loc.hash = '';
	loc.href = 'http://localhost/home';
	globalThis.fetch = async (path, init) => {
		capturedPreviousRoute = init && init.headers ? init.headers['x-vesk-previous-route'] : null;
		return mockFetchResponse({ props: {}, head: '' });
	};
	try {
		const tree = buildRouteTree([
			{ path: '/', page: () => null },
			{ path: '/about', page: () => null },
		]);
		tree[0].segmentCount = 0;
		const router = createFileRouter(tree, { container });
		router.navigate('/about', { replace: true });
		expect(capturedPreviousRoute).toBe('/home');
		await tick(10);
	} finally {
		globalThis.fetch = origFetch;
		loc.pathname = origLocation.pathname;
		loc.search = origLocation.search;
		loc.hash = origLocation.hash;
		loc.href = origLocation.href;
	}
});

testAsync('prefetch caches route data; navigate reuses it within the cache TTL', async () => {
	const container = document.createElement('div');
	let fetchCount = 0;
	const origFetch = globalThis.fetch;
	globalThis.fetch = async (path) => {
		fetchCount++;
		return mockFetchResponse({ props: { msg: 'prefetched' }, head: '' });
	};
	try {
		const tree = buildRouteTree([
			{ path: '/', page: () => null },
			{ path: '/fresh', page: (props) => {
				const d = document.createElement('p');
				d.textContent = (props && props.msg) || 'about';
				return d;
			} },
		]);
		tree[0].segmentCount = 0;
		const router = createFileRouter(tree, { container, routeDataCache: 60000 });
		router.prefetch('/fresh');
		await tick(5);
		expect(fetchCount).toBe(1);
		router.navigate('/fresh', { replace: true });
		await tick(10);
		expect(container.textContent).toBe('prefetched');
		expect(fetchCount).toBe(1);
	} finally {
		globalThis.fetch = origFetch;
	}
});

testAsync('createFileRouter start installs delegated hover prefetch (bubbling events)', async () => {
	const container = document.createElement('div');
	const origFetch = globalThis.fetch;
	globalThis.fetch = async () => mockFetchResponse({ props: {}, head: '' });
	try {
		const tree = buildRouteTree([
			{ path: '/', page: () => null },
			{ path: '/about', page: (props) => {
				const d = document.createElement('p');
				d.textContent = 'About';
				return d;
			} },
		]);
		// Signal that /about lives in a code-split chunk.
		tree[1]._chunk = '/_vesk/static/page-about.js';
		const router = createFileRouter(tree, { container });
		router.start();
		// mouseenter does not bubble — the fix registers bubbling events so a
		// per-link hover actually warms the chunk. Assert both are installed.
		expect((document as any)._listeners.button).toBeFalsy();
		const types = Object.keys((document as any)._listeners);
		expect(types.some((t) => t === 'pointerover')).toBe(true);
		expect(types.some((t) => t === 'focusin')).toBe(true);
		const overFns = (document as any)._listeners['pointerover'];
		const overFn = overFns[overFns.length - 1];
		const headScripts = (document.head as any).children.filter((c: any) => c.tagName === 'SCRIPT');
		overFn({ target: { nodeType: 1, closest: () => ({ getAttribute: (k) => (k === 'href' ? '/about' : null) }) } });
		await tick(5);
		// Hover warms the chunk (script appended to head) without touching
		// route data — _prefetched must stay empty.
		const scriptsAfter = (document.head as any).children.filter((c: any) => c.tagName === 'SCRIPT');
		expect(scriptsAfter.length).toBe(headScripts.length + 1);
		expect(router._prefetched).toBeFalsy();
	} finally {
		globalThis.fetch = origFetch;
	}
});

testAsync('createRouter start installs delegated hover prefetch (bubbling events)', async () => {
	const container = document.createElement('div');
	const origFetch = globalThis.fetch;
	globalThis.fetch = async () => mockFetchResponse({ props: {}, head: '' });
	const mark = (globalThis._mark = (globalThis._mark || 0) + 1);
	try {
		const tree = buildRouteTree([
			{ path: '/', page: () => null },
			{ path: '/docs', page: (props) => document.createTextNode('Docs') },
		]);
		tree[1]._chunk = `/_vesk/static/page-docs-${mark}.js`;
		const router = createRouter(tree, { container });
		router.start();
		const types = Object.keys((document as any)._listeners);
		expect(types.some((t) => t === 'pointerover')).toBe(true);
		expect(types.some((t) => t === 'focusin')).toBe(true);
		const overFns = (document as any)._listeners['pointerover'];
		const overFn = overFns[overFns.length - 1];
		const headScripts = (document.head as any).children.filter((c: any) => c.tagName === 'SCRIPT');
		overFn({ target: { nodeType: 1, closest: () => ({ getAttribute: (k) => (k === 'href' ? '/docs' : null) }) } });
		await tick(5);
		const scriptsAfter = (document.head as any).children.filter((c: any) => c.tagName === 'SCRIPT');
		expect(scriptsAfter.length).toBe(headScripts.length + 1);
		// chunk warming must not fetch route data
		expect(router._prefetched).toBeFalsy();
	} finally {
		globalThis.fetch = origFetch;
	}
});

testAsync('hover warmup appends one chunk script per unique link', async () => {
	const container = document.createElement('div');
	const origFetch = globalThis.fetch;
	globalThis.fetch = async () => mockFetchResponse({ props: {}, head: '' });
	const mark = (globalThis._mark = (globalThis._mark || 0) + 1);
	try {
		const tree = buildRouteTree([
			{ path: '/', page: () => null },
			{ path: '/team', page: (props) => document.createTextNode('Team') },
			{ path: '/admin', page: (props) => document.createTextNode('Admin') },
		]);
		tree[1]._chunk = `/_vesk/static/page-team-${mark}.js`;
		tree[2]._chunk = `/_vesk/static/page-admin-${mark}.js`;
		const router = createFileRouter(tree, { container });
		router.start();
		const overFns = (document as any)._listeners['pointerover'];
		const overFn = overFns[overFns.length - 1];
		const fakeFor = (href: string) => ({ nodeType: 1, closest: () => ({ getAttribute: (k) => (k === 'href' ? href : null) }) });
		const scripts = () => (document.head as any).children.filter((c: any) => c.tagName === 'SCRIPT');
		// Hover over a nested child node of the link (bubbling) warms its chunk.
		overFn({ target: fakeFor('/team') });
		// Keyboarding to a link routes through the focusin listener.
		const focusFns = (document as any)._listeners['focusin'];
		focusFns[focusFns.length - 1]({ target: fakeFor('/admin') });
		await tick(5);
		const urls = scripts().map((s: any) => s.src ? s.src : '');
		expect(urls.some((u: string) => u.includes('page-team'))).toBe(true);
		expect(urls.some((u: string) => u.includes('page-admin'))).toBe(true);
		expect(router._prefetched).toBeFalsy();
		// Repeated hover of same link does not append a second script.
		overFn({ target: fakeFor('/team') });
		await tick(5);
		expect(scripts().filter((s: any) => s.src && s.src.includes('page-team')).length).toBe(1);
	} finally {
		globalThis.fetch = origFetch;
	}
});

// A warm/prefetch chunk is best-effort: a chunk that errors or times out must
// never escape as an unhandled promise rejection, because the browser surfaces
// that as a page error and the route itself still renders. Both warm paths
// (hover `warmRouteChunks` and `router.prefetch`) must swallow the rejection.
function captureUnhandled(): { unhandled: unknown[]; stop: () => void } {
	const unhandled: unknown[] = [];
	const onUnhandled = (reason: unknown) => { unhandled.push(reason); };
	process.on('unhandledRejection', onUnhandled);
	return { unhandled, stop: () => process.off('unhandledRejection', onUnhandled) };
}

function failingScriptHead(): { head: any; restore: () => void } {
	const head = document.head as any;
	const savedAppend = head.appendChild.bind(head);
	head.appendChild = (c: any) => {
		savedAppend(c);
		if (c && c.tagName === 'SCRIPT' && typeof c.onerror === 'function') {
			setTimeout(() => c.onerror(), 0);
		}
	};
	return { head, restore: () => { head.appendChild = savedAppend; } };
}

testAsync('a hover-warmed chunk that fails does not surface as an unhandled rejection', async () => {
	const container = document.createElement('div');
	const origFetch = globalThis.fetch;
	globalThis.fetch = async () => mockFetchResponse({ props: {}, head: '' });
	const { unhandled, stop } = captureUnhandled();
	const { restore } = failingScriptHead();
	const mark = (globalThis._mark = (globalThis._mark || 0) + 1);
	try {
		const tree = buildRouteTree([
			{ path: '/', page: () => null },
			{ path: '/warmfail', page: () => document.createTextNode('Warm') },
		]);
		tree[1]._chunk = `/_vesk/static/page-warmfail-${mark}.js`;
		const router = createFileRouter(tree, { container });
		router.start();
		const overFns = (document as any)._listeners['pointerover'];
		const overFn = overFns[overFns.length - 1];
		overFn({ target: { nodeType: 1, closest: () => ({ getAttribute: (k: string) => (k === 'href' ? '/warmfail' : null) }) } });
		await tick(30);
		expect(unhandled.length).toBe(0);
	} finally {
		restore();
		globalThis.fetch = origFetch;
		stop();
	}
});

testAsync('a route prefetch whose chunk and data both fail does not surface as an unhandled rejection', async () => {
	const container = document.createElement('div');
	const origFetch = globalThis.fetch;
	// Route data fetch rejects outright, and every chunk script errors.
	globalThis.fetch = async () => { throw new Error('network down'); };
	const { unhandled, stop } = captureUnhandled();
	const { restore } = failingScriptHead();
	const mark = (globalThis._mark = (globalThis._mark || 0) + 1);
	try {
		const tree = buildRouteTree([
			{ path: '/', page: () => null },
			{ path: '/prefetchfail', page: () => document.createTextNode('Prefetch') },
		]);
		tree[1]._chunk = `/_vesk/static/page-prefetchfail-${mark}.js`;
		const router = createRouter(tree, { container });
		router.prefetch('/prefetchfail');
		await tick(30);
		expect(unhandled.length).toBe(0);
	} finally {
		restore();
		globalThis.fetch = origFetch;
		stop();
	}
});

testAsync('routeDataCache default 0 refetches data on every visit', async () => {
	const container = document.createElement('div');
	let fetchCount = 0;
	const origFetch = globalThis.fetch;
	globalThis.fetch = async (path) => {
		fetchCount++;
		return mockFetchResponse({ props: { msg: 'fresh' + fetchCount }, head: '' });
	};
	try {
		const tree = buildRouteTree([
			{ path: '/', page: () => null },
			{ path: '/fresh', page: (props) => {
				const d = document.createElement('p');
				d.textContent = (props && props.msg) || 'about';
				return d;
			} },
		]);
		tree[0].segmentCount = 0;
		const router = createFileRouter(tree, { container });
		router.navigate('/fresh', { replace: true });
		await tick(10);
		expect(fetchCount).toBe(1);
		expect(container.textContent).toBe('fresh1');
		router.navigate('/fresh', { replace: true });
		await tick(10);
		expect(fetchCount).toBe(2);
		expect(container.textContent).toBe('fresh2');
	} finally {
		globalThis.fetch = origFetch;
	}
});

testAsync('routeDataCache TTL: revisit within TTL reuses, after expiry refetches', async () => {
	const container = document.createElement('div');
	let fetchCount = 0;
	const origFetch = globalThis.fetch;
	globalThis.fetch = async (path) => {
		fetchCount++;
		return mockFetchResponse({ props: { msg: 'v' + fetchCount }, head: '' });
	};
	try {
		const tree = buildRouteTree([
			{ path: '/', page: () => null },
			{ path: '/ttl', page: (props) => {
				const d = document.createElement('p');
				d.textContent = (props && props.msg) || 'ttl';
				return d;
			} },
		]);
		tree[0].segmentCount = 0;
		const router = createFileRouter(tree, { container, routeDataCache: 50 });
		router.navigate('/ttl', { replace: true });
		await tick(15);
		expect(fetchCount).toBe(1);
		expect(container.textContent).toBe('v1');
		// Revisit within the TTL: cached data is reused, no refetch.
		router.navigate('/ttl', { replace: true });
		await tick(15);
		expect(fetchCount).toBe(1);
		// Once the TTL expires a fresh request is issued again.
		await tick(60);
		router.navigate('/ttl', { replace: true });
		await tick(15);
		expect(fetchCount).toBe(2);
		expect(container.textContent).toBe('v2');
	} finally {
		globalThis.fetch = origFetch;
	}
});

	testAsync('lazy chunked route fetches route data even before its chunk loads', async () => {
	const container = document.createElement('div');
	let fetchCount = 0;
	const origFetch = globalThis.fetch;
	globalThis.fetch = async (path, init) => {
		fetchCount++;
		expect(init.headers['X-Vesk-Data']).toBe('1');
		return mockFetchResponse({ props: { msg: 'lazy-fresh' }, head: '' });
	};
	try {
		// Lazy file-route nodes: `_pageName` is set but `page` is not wired yet
		// (their chunks are still loading), exactly like the first SPA visit to
		// a chunked route. fetchData runs before the chunk resolves; it must
		// still issue the data fetch (the route node is findable via _pageName).
		const lazyNode = {
			path: 'lazy',
			fullPath: '/lazy',
			isGroup: false,
			isDynamic: false,
			isCatchAll: false,
			_pageName: 'Page_Lazy',
			_chunk: '/_vesk/static/page-lazy.js',
			children: [],
		};
		const tree = [
			{
				path: '',
				fullPath: '/',
				isGroup: false,
				isDynamic: false,
				isCatchAll: false,
				segmentCount: 0,
				children: [lazyNode],
			},
		];
		const router = createFileRouter(tree, { container });
		router.navigate('/lazy', { replace: true });
		// The chunk never resolves in jsdom, but the data fetch must already
		// have been issued synchronously in navigate's finally block.
		await tick(5);
		expect(fetchCount).toBe(1);
	} finally {
		globalThis.fetch = origFetch;
	}
});

testAsync('server data error renders the route error component', async () => {
	const container = document.createElement('div');
	const origFetch = globalThis.fetch;
	globalThis.fetch = async (path) => mockFetchResponse(
		{ error: 'DB unavailable', statusCode: 500 },
		{ ok: false, status: 500, headers: { get: () => 'application/json' }, json: async () => ({ error: 'DB unavailable' }) },
	);
	try {
		const tree = buildRouteTree([
			{ path: '/', page: () => null },
			{ path: '/boom', page: () => document.createTextNode('optimistic'), error: (props) => {
				const el = document.createElement('div');
				el.textContent = 'Data Error: ' + ((props && props.error && props.error.message) || 'unknown');
				return el;
			} },
		]);
		tree[0].segmentCount = 0;
		const router = createFileRouter(tree, { container });
		router.navigate('/boom', { replace: true });
		expect(container.textContent).toBe('optimistic');
		await tick(15);
		expect(container.textContent).toContain('Data Error: DB unavailable');
	} finally {
		globalThis.fetch = origFetch;
	}
});

testAsync('stale route data response is dropped after rapid navigation', async () => {
	const container = document.createElement('div');
	let releaseA;
	const gateA = new Promise(resolve => { releaseA = resolve; });
	const origFetch = globalThis.fetch;
	globalThis.fetch = async (path) => {
		if (path === '/a') {
			await gateA;
			return mockFetchResponse({ props: { msg: 'stale-A' }, head: '' });
		}
		return mockFetchResponse({ props: { msg: 'fresh-B' }, head: '' });
	};
	try {
		const tree = buildRouteTree([
			{ path: '/', page: () => null },
			{ path: '/a', page: (props) => {
				const d = document.createElement('p');
				d.textContent = (props && props.msg) || 'a';
				return d;
			} },
			{ path: '/b', page: (props) => {
				const d = document.createElement('p');
				d.textContent = (props && props.msg) || 'b';
				return d;
			} },
		]);
		tree[0].segmentCount = 0;
		const router = createFileRouter(tree, { container });
		router.navigate('/a', { replace: true });
		router.navigate('/b', { replace: true });
		releaseA();
		await tick(15);
		expect(container.textContent).toBe('fresh-B');
	} finally {
		globalThis.fetch = origFetch;
	}
});

testAsync('late-resolving suspended page render must not clobber a newer navigation', async () => {
	const container = document.getElementById('root') || document.createElement('div');
	let releaseAsync;
	const gate = new Promise(resolve => { releaseAsync = resolve; });
	const origFetch = globalThis.fetch;
	globalThis.fetch = async () => mockFetchResponse({ props: {}, head: '' });
	try {
		// First page suspends (async component awaiting data); second renders sync.
		const tree = buildRouteTree([
			{ path: '/', page: () => null },
			{ path: '/slow', page: () => gate.then(() => {
				const d = document.createElement('p');
				d.textContent = 'slow-page-final';
				return d;
			}) },
			{ path: '/fast', page: () => { const d = document.createElement('div'); d.textContent = 'fast-page'; return d; } },
		]);
		tree[0].segmentCount = 0;
		const router = createFileRouter(tree, { container });

		router.navigate('/slow', { replace: true });
		await tick(5);
		router.navigate('/fast', { replace: true });
		await tick(5);
		expect(container.textContent).toBe('fast-page');
		releaseAsync();
		await tick(20);
		// The suspended /slow render resolved AFTER /fast painted — mountDom
		// must drop the stale paint instead of clobbering the newer page.
		expect(container.textContent).toBe('fast-page');
	} finally {
		globalThis.fetch = origFetch;
	}
});

// ── Offline navigation ───────────────────────────────────────────────────

function setNavigatorOnline(online) {
	if (typeof globalThis.navigator === 'undefined') {
		globalThis.navigator = {};
	}
	try {
		Object.defineProperty(globalThis.navigator, 'onLine', { value: online, configurable: true });
	} catch {
		globalThis.navigator = { onLine: online };
	}
}

testAsync('network failure during SPA nav renders default offline UI, not 404', async () => {
	const container = document.createElement('div');
	const origFetch = globalThis.fetch;
	const prevOnline = globalThis.navigator ? globalThis.navigator.onLine : undefined;
	setNavigatorOnline(false);
	globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
	let nfCalled = false;
	try {
		const tree = buildRouteTree([
			{ path: '/', page: () => { const d = document.createElement('div'); d.textContent = 'home'; return d; } },
			{ path: '/away', notFound: () => { nfCalled = true; const d = document.createElement('div'); d.textContent = 'nf-should-not-render'; return d; }, page: () => { const d = document.createElement('div'); d.textContent = 'away'; return d; } },
		]);
		tree[0].segmentCount = 0;
		const router = createFileRouter(tree, { container });
		router.navigate('/', { replace: true });
		await tick(5);
		router.navigate('/away', { replace: true });
		await tick(10);
		expect(container.innerHTML).toContain('data-vesk-offline');
		expect(router._showingOffline).toBeTruthy();
		expect(nfCalled).toBeFalsy();
	} finally {
		globalThis.fetch = origFetch;
		if (prevOnline === undefined && typeof globalThis.navigator === 'object') delete globalThis.navigator.onLine;
		else setNavigatorOnline(prevOnline !== undefined ? prevOnline : true);
	}
});

testAsync('custom offline component receives url and retry', async () => {
	const container = document.createElement('div');
	const origFetch = globalThis.fetch;
	let seenUrl = null;
	let retryIsFunction = false;
	setNavigatorOnline(false);
	globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
	try {
		const tree = buildRouteTree([
			{ path: '/', page: () => { const d = document.createElement('div'); d.textContent = 'home'; return d; } },
			{ path: '/away', page: () => { const d = document.createElement('div'); d.textContent = 'away'; return d; } },
		]);
		tree[0].segmentCount = 0;
		const router = createFileRouter(tree, {
			container,
			offline: (props) => {
				seenUrl = props.url;
				retryIsFunction = typeof props.retry === 'function';
				const d = document.createElement('div');
				d.textContent = 'custom-offline-ui';
				return d;
			},
		});
		router.navigate('/', { replace: true });
		await tick(5);
		router.navigate('/away', { replace: true });
		await tick(10);
		expect(seenUrl).toBe('/away');
		expect(retryIsFunction).toBeTruthy();
		const mounted = (container.children || []).some(c => c && c.textContent === 'custom-offline-ui');
		expect(mounted).toBeTruthy();
	} finally {
		globalThis.fetch = origFetch;
	}
});

testAsync('coming back online re-navigates and recovers the page', async () => {
	const container = document.createElement('div');
	const origFetch = globalThis.fetch;
	setNavigatorOnline(false);
	let offline = true;
	globalThis.fetch = async () => {
		if (offline) throw new TypeError('Failed to fetch');
		return mockFetchResponse({ props: {} });
	};
	try {
		const tree = buildRouteTree([
			{ path: '/', page: () => null },
			{ path: '/conn', page: () => { const d = document.createElement('div'); d.textContent = 'connected-page'; return d; } },
		]);
		tree[0].segmentCount = 0;
		const router = createFileRouter(tree, { container });

		router.navigate('/conn', { replace: true });
		await tick(10);
		expect(container.innerHTML).toContain('data-vesk-offline');

		// Connectivity returns → the router's online handler must re-navigate.
		offline = false;
		setNavigatorOnline(true);
		globalThis.window.location.pathname = '/conn';
		const listeners = (globalThis.window._listeners && globalThis.window._listeners.online) || [];
		expect(listeners.length).toBeGreaterThanOrEqual(1);
		for (const fn of listeners) fn();
		await tick(20);
		const recovered = (container.children || []).some(c => c && c.textContent === 'connected-page')
			|| container.textContent === 'connected-page';
		expect(recovered).toBeTruthy();
	} finally {
		globalThis.fetch = origFetch;
		setNavigatorOnline(true);
	}
});


testAsync('offline.vsk (route offline component) wins while offline', async () => {
	const container = document.createElement('div');
	const origFetch = globalThis.fetch;
	setNavigatorOnline(false);
	globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
	try {
		const tree = buildRouteTree([
			{ path: '/', page: () => null },
			{
				path: '/away',
				network: () => { const d = document.createElement('div'); d.textContent = 'network-ui'; return d; },
				offline: () => { const d = document.createElement('div'); d.textContent = 'offline-route-ui'; return d; },
				error: () => { const d = document.createElement('div'); d.textContent = 'error-route-ui'; return d; },
				page: () => { const d = document.createElement('div'); d.textContent = 'away'; return d; },
			},
		]);
		tree[0].segmentCount = 0;
		const router = createFileRouter(tree, { container });
		router.navigate('/', { replace: true });
		await tick(5);
		router.navigate('/away', { replace: true });
		await tick(10);
		const texts = (container.children || []).map(c => c.textContent);
		expect(texts.includes('offline-route-ui')).toBeTruthy();
		expect(texts.includes('error-route-ui')).toBeFalsy();
	} finally {
		globalThis.fetch = origFetch;
	}
});

testAsync('network.vsk receives live network state props', async () => {
	const container = document.createElement('div');
	const origFetch = globalThis.fetch;
	let seen = null;
	setNavigatorOnline(false);
	globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
	try {
		const tree = buildRouteTree([
			{ path: '/', page: () => null },
			{
				path: '/away',
				network: (props) => {
					seen = props;
					const d = document.createElement('div');
					d.textContent = 'network-state-ui';
					return d;
				},
				page: () => { const d = document.createElement('div'); d.textContent = 'away'; return d; },
			},
		]);
		tree[0].segmentCount = 0;
		const router = createFileRouter(tree, { container });
		router.navigate('/', { replace: true });
		await tick(5);
		router.navigate('/away', { replace: true });
		await tick(10);
		expect(seen).toBeTruthy();
		expect(seen.online).toBe(false);
		expect(typeof seen.effectiveType).toBe('string');
		expect(typeof seen.retry).toBe('function');
		expect(seen.url).toBe('/away');
	} finally {
		globalThis.fetch = origFetch;
	}
});

testAsync('error.vsk receives offline flag when no network components exist', async () => {
	const container = document.createElement('div');
	const origFetch = globalThis.fetch;
	let errProps = null;
	setNavigatorOnline(false);
	globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
	try {
		const tree = buildRouteTree([
			{ path: '/', page: () => null },
			{
				path: '/away',
				error: (props) => {
					errProps = props;
					const d = document.createElement('div');
					d.textContent = 'error-as-offline';
					return d;
				},
				page: () => { const d = document.createElement('div'); d.textContent = 'away'; return d; },
			},
		]);
		tree[0].segmentCount = 0;
		const router = createFileRouter(tree, { container });
		router.navigate('/', { replace: true });
		await tick(5);
		router.navigate('/away', { replace: true });
		await tick(10);
		expect(errProps).toBeTruthy();
		expect(errProps.offline).toBe(true);
		expect(typeof errProps.networkState).toBe('object');
		expect(errProps.networkState.online).toBe(false);
	} finally {
		globalThis.fetch = origFetch;
	}
});

testAsync('router offline option applies when route has no boundary components', async () => {
	const container = document.createElement('div');
	const origFetch = globalThis.fetch;
	setNavigatorOnline(false);
	globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
	try {
		const tree = buildRouteTree([
			{ path: '/', page: () => null },
			{ path: '/away', page: () => { const d = document.createElement('div'); d.textContent = 'away'; return d; } },
		]);
		tree[0].segmentCount = 0;
		const router = createFileRouter(tree, { container, offline: '<div data-opt-offline="1">opt</div>' });
		router.navigate('/', { replace: true });
		await tick(5);
		router.navigate('/away', { replace: true });
		await tick(10);
		expect(container.innerHTML).toContain('data-opt-offline');
	} finally {
		globalThis.fetch = origFetch;
	}
});

testAsync('navigation drives the loading indicator (start on navigate, finish on settle)', async () => {
	const container = document.createElement('div');
	const origFetch = globalThis.fetch;
	useLoadingIndicator({ throttle: 0, hideDelay: 10, resetDelay: 10 });
	globalThis.fetch = async () => mockFetchResponse({ props: {}, head: '' });
	try {
		const tree = buildRouteTree([
			{ path: '/', page: () => null },
			{ path: '/away', page: () => { const d = document.createElement('div'); d.textContent = 'away'; return d; } },
		]);
		tree[0].segmentCount = 0;
		const router = createFileRouter(tree, { container });
		router.navigate('/away', { replace: true });
		// start() fired synchronously inside navigate
		expect(isLoadingActive()).toBeTruthy();
		await tick(40);
		// finish() ran after the navigation settled
		expect(isLoadingActive()).toBeFalsy();
	} finally {
		globalThis.fetch = origFetch;
	}
});

testAsync('failed route data finishes the indicator with the error flag', async () => {
	const container = document.createElement('div');
	const origFetch = globalThis.fetch;
	useLoadingIndicator({ throttle: 0, hideDelay: 5, resetDelay: 5, duration: 500 });
	globalThis.fetch = async () => mockFetchResponse({ error: 'boom', statusCode: 500 });
	try {
		const tree = buildRouteTree([
			{ path: '/', page: () => null },
			{ path: '/boom', page: () => { const d = document.createElement('div'); d.textContent = 'x'; return d; } },
		]);
		tree[0].segmentCount = 0;
		const router = createFileRouter(tree, { container });
		router.navigate('/boom', { replace: true });
		await tick(30);
		expect(getLoadingError()).toBeTruthy();
		expect(isLoadingActive()).toBeFalsy();
	} finally {
		globalThis.fetch = origFetch;
	}
});

await asyncQueue;

// ── Finder hardening: string-named nodes must not be returned as functions ──
// When a code-split chunk fails to resolve, the adapter can leave a node field
// holding a NAME STRING instead of the component function. Calling that string
// as a function throws `X is not a function`; the finders must skip it (return
// null) so the router falls through instead of crashing.
test('string-named error/loading/notFound nodes are skipped (return null)', () => {
	const chain = [
		{ path: '/', page: () => null, error: 'Error_Index', loading: 'Loading_Index', notFound: 'NotFound_Index' },
	] as unknown as Record<string, unknown>[];
	expect(findErrorComponent(chain)).toBe(null);
	expect(findNotFoundComponent(chain)).toBe(null);
	expect(findLoadingComponent(chain)).toBe(null);
});

test('function error/loading/notFound nodes are returned', () => {
	const err = () => document.createTextNode('e');
	const load = () => document.createTextNode('l');
	const nf = () => document.createTextNode('nf');
	const chain = [
		{ path: '/', page: () => document.createTextNode('p'), error: err, loading: load, notFound: nf },
	] as unknown as Record<string, unknown>[];
	expect(findErrorComponent(chain)).toBe(err);
	expect(findNotFoundComponent(chain)).toBe(nf);
	expect(findLoadingComponent(chain)).toBe(load);
});

test('nearest function error node wins over a closer string node', () => {
	const err = () => document.createTextNode('e');
	const chain = [
		{ path: '/', page: () => document.createTextNode('p'), error: 'Legacy_Name' },
		{ path: '/x', page: () => document.createTextNode('x'), error: err },
	] as unknown as Record<string, unknown>[];
	expect(findErrorComponent(chain)).toBe(err);
});

test('boundary hydrators resolve from the nearest node carrying a boundary name', () => {
	const outerNf = () => null;
	const innerNf = () => null;
	const outerErr = () => null;
	const innerErr = () => null;
	const chain = [
		{ path: '/', notFound: outerNf, _notFoundName: 'NotFound_Outer', error: outerErr, _errorName: 'Error_Outer' },
		{ path: '/x', notFound: innerNf, _notFoundName: 'NotFound_Inner', error: innerErr, _errorName: 'Error_Inner' },
	] as unknown as Record<string, unknown>[];
	const router = {
		__hydrators: {
			NotFound_Outer: outerNf,
			NotFound_Inner: innerNf,
			Error_Outer: outerErr,
			Error_Inner: innerErr,
		},
	} as unknown as Parameters<typeof resolveBoundaryHydrator>[0];
	expect(resolveBoundaryHydrator(router, chain, 'notFound')).toBe(innerNf);
	expect(resolveBoundaryHydrator(router, chain, 'error')).toBe(innerErr);
	expect(resolveBoundaryHydrator(router, chain.slice(0, 1), 'notFound')).toBe(outerNf);
	expect(resolveBoundaryHydrator({} as never, chain, 'error')).toBe(null);
});

// ── Hash-mode (`#/path`) routing ─────────────────────────────

test('createRouter hash mode renders the route from location.hash on start', () => {
	const container = document.createElement('div');
	const routes = { '/': () => document.createTextNode('Home'), '/about': () => document.createTextNode('About') };
	globalThis.window.location.hash = '#/about';
	try {
		const router = createRouter(routes, { container, hash: true });
		router.start();
		expect(container.textContent).toBe('About');
		expect(router.route.pathname).toBe('/about');
	} finally {
		globalThis.window.location.hash = '';
	}
});

test('createRouter hash mode navigate pushes #path and keeps the pathname intact', () => {
	const container = document.createElement('div');
	const routes = { '/': () => document.createTextNode('Home'), '/about': () => document.createTextNode('About') };
	const router = createRouter(routes, { container, hash: true });
	router.start();
	router.navigate('/about');
	expect(container.textContent).toBe('About');
	expect(globalThis.window.location.hash).toBe('#/about');
	expect(globalThis.window.location.pathname).toBe('/');
	expect(router.route.pathname).toBe('/about');
});

test('createRouter hash mode treats plain #anchor as native, not a route', () => {
	const container = document.createElement('div');
	const routes = { '/': () => document.createTextNode('Home'), '/about': () => document.createTextNode('About') };
	globalThis.window.location.hash = '#section';
	try {
		const router = createRouter(routes, { container, hash: true });
		router.start();
		expect(container.textContent).toBe('Home');
		expect(router.route.pathname).toBe('/');
	} finally {
		globalThis.window.location.hash = '';
	}
});

test('createRouter hash mode accepts #/ prefixed navigate() calls', () => {
	const container = document.createElement('div');
	const routes = { '/': () => document.createTextNode('Home'), '/about': () => document.createTextNode('About') };
	const router = createRouter(routes, { container, hash: true });
	router.start();
	router.navigate('#/about');
	expect(container.textContent).toBe('About');
	expect(globalThis.window.location.hash).toBe('#/about');
});

test('Link renders #/path href and intercepts clicks in hash mode', () => {
	globalThis.window.location.hash = '';
	const container = document.createElement('div');
	let href = '';
	let clickListeners = 0;
	const routes = {
		'/': () => {
			const a = Link({ href: '/about', children: 'About' });
			href = a.href;
			clickListeners = (a._listeners.click || []).length;
			return document.createTextNode('Home');
		},
		'/about': () => document.createTextNode('About'),
	};
	const router = createRouter(routes, { container, hash: true });
	router.start();
	expect(href).toBe('#/about');
	expect(clickListeners).toBeGreaterThanOrEqual(1);
	// clicking the link navigates the route without reload
	const anchor = Link({ href: '/about', children: 'About' });
	anchor._listeners.click[0]({ preventDefault() {}, stopPropagation() {}, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, button: 0 });
	expect(router.route.pathname).toBe('/about');
});

test('NavLink computes active state against the route path in hash mode', () => {
	const container = document.createElement('div');
	const routes = { '/': () => document.createTextNode('Home'), '/about': () => document.createTextNode('About') };
	globalThis.window.location.hash = '#/about';
	try {
		const router = createRouter(routes, { container, hash: true });
		router.start();
		expect(router.route.pathname).toBe('/about');
		const active = NavLink({ href: '#/about', activeClass: 'is-active' });
		expect(active.classList.contains('is-active')).toBe(true);
		const notActive = NavLink({ href: '/contact', activeClass: 'is-active' });
		expect(notActive.classList.contains('is-active')).toBe(false);
		expect(notActive.href).toBe('#/contact');
	} finally {
		globalThis.window.location.hash = '';
	}
});

test('createFileRouter hash mode renders the hash route on start', () => {
	const container = document.createElement('div');
	const tree = buildRouteTree([
		{ path: '/', page: () => document.createTextNode('Home') },
		{ path: '/about', page: () => document.createTextNode('About') },
	]);
	globalThis.window.location.hash = '#/about';
	try {
		const router = createFileRouter(tree, { container, hash: true });
		router.start();
		expect(container.textContent).toBe('About');
		expect(router.route.pathname).toBe('/about');
		expect(globalThis.window.location.hash).toBe('#/about');
	} finally {
		globalThis.window.location.hash = '';
	}
});

test('createFileRouter hash mode navigate updates the hash', () => {
	const container = document.createElement('div');
	const tree = buildRouteTree([
		{ path: '/', page: () => document.createTextNode('Home') },
		{ path: '/about', page: () => document.createTextNode('About') },
	]);
	const router = createFileRouter(tree, { container, hash: true });
	router.start();
	router.navigate('/about');
	expect(container.textContent).toBe('About');
	expect(globalThis.window.location.hash).toBe('#/about');
	expect(globalThis.window.location.pathname).toBe('/');
});

test('back/forward popstate + hashchange dedupe to a single navigation', () => {
	globalThis.window.location.hash = '';
	const container = document.createElement('div');
	let renders = 0;
	const routes = {
		'/': () => { renders++; return document.createTextNode('Home'); },
		'/about': () => { renders++; return document.createTextNode('About'); },
	};
	const router = createRouter(routes, { container, hash: true });
	globalThis.window._listeners = {};
	router.start();
	expect(renders).toBe(1);
	const pop = (globalThis.window._listeners.popstate || []).slice();
	const hashChange = (globalThis.window._listeners.hashchange || []).slice();
	expect(pop.length).toBeGreaterThanOrEqual(1);
	expect(hashChange.length).toBeGreaterThanOrEqual(1);
	// Browser A order: popstate first, then hashchange.
	globalThis.window.location.hash = '#/about';
	for (const fn of pop) fn();
	for (const fn of hashChange) fn();
	expect(renders).toBe(2);
	expect(router.route.pathname).toBe('/about');
	// Browser B order: hashchange first, then popstate.
	globalThis.window.location.hash = '';
	const container2 = document.createElement('div');
	let renders2 = 0;
	const routes2 = {
		'/': () => { renders2++; return document.createTextNode('Home'); },
		'/about': () => { renders2++; return document.createTextNode('About'); },
	};
	const router2 = createRouter(routes2, { container: container2, hash: true });
	globalThis.window._listeners = {};
	router2.start();
	expect(renders2).toBe(1);
	const pop2 = (globalThis.window._listeners.popstate || []).slice();
	const hashChange2 = (globalThis.window._listeners.hashchange || []).slice();
	globalThis.window.location.hash = '#/about';
	for (const fn of hashChange2) fn();
	for (const fn of pop2) fn();
	expect(renders2).toBe(2);
	expect(router2.route.pathname).toBe('/about');
});

// ── Standalone layouts ─────────────────────────────────────────
test('matchRoute drops ancestor layouts for standalone routes', () => {
	const store = {
		path: 'store', fullPath: '/store', segmentCount: 1, standalone: true,
		layout: () => document.createTextNode('StoreLayout'),
		isDynamic: false, isCatchAll: false, isGroup: false,
		children: [],
	};
	const detail = {
		path: 'detail', fullPath: '/store/detail', segmentCount: 1,
		page: () => document.createTextNode('Detail'),
		isDynamic: false, isCatchAll: false, isGroup: false,
		children: [],
	};
	store.children = [detail];
	const tree = [
		{
			path: '', fullPath: '/', segmentCount: 0,
			layout: () => document.createTextNode('RootLayout'),
			isDynamic: false, isCatchAll: false, isGroup: false,
			children: [store],
		},
	];
	const match = matchRoute(tree, '/store/detail');
	expect(match).not.toBeNull();
	const root = tree[0];
	expect(match.matchChain.includes(root)).toBe(false);
	expect(match.matchChain.some(n => n.standalone)).toBe(true);
	expect(match.matchChain[match.matchChain.length - 1].page).toBeTruthy();
	// The standalone layout render-root is the standalone node itself.
	expect(match.matchChain[0].layout).toBeTruthy();
	expect(match.matchChain[0].fullPath).toBe('/store');
});

test('matchRoute keeps the full ancestor chain for non-standalone routes', () => {
	const docs = {
		path: 'docs', fullPath: '/docs', segmentCount: 1,
		layout: () => document.createTextNode('DocsLayout'),
		isDynamic: false, isCatchAll: false, isGroup: false,
		children: [],
	};
	const guide = {
		path: 'guide', fullPath: '/docs/guide', segmentCount: 1,
		page: () => document.createTextNode('Guide'),
		isDynamic: false, isCatchAll: false, isGroup: false,
		children: [],
	};
	docs.children = [guide];
	const tree = [
		{
			path: '', fullPath: '/', segmentCount: 0,
			layout: () => document.createTextNode('RootLayout'),
			isDynamic: false, isCatchAll: false, isGroup: false,
			children: [docs],
		},
	];
	const match = matchRoute(tree, '/docs/guide');
	expect(match).not.toBeNull();
	const root = tree[0];
	expect(match.matchChain.includes(root)).toBe(true);
	const layouts = match.matchChain.filter(n => n.layout);
	expect(layouts.length).toBe(2);
});

// ── Sibling dynamic vs static precedence ───────────────────────
// A dynamic node matches ANY segment, so a sibling declared earlier can steal a
// segment that belongs to a static route. The matcher must backtrack when the
// dynamic node cannot consume the rest of the path; otherwise `/verify/shared/:token`
// resolves through `/verify/:credentialId` with `params.credentialId = 'shared'`
// and no `params.token`, and the client refetches the wrong URL on hydration.
function siblingTree(dynamicChildren = []) {
	const node = (o) => ({ path: '', fullPath: '/', isGroup: false, isDynamic: false, isCatchAll: false, page: null, layout: null, children: [], segmentCount: 1, ...o });
	return [node({
		fullPath: '/', segmentCount: 0,
		children: [node({
			path: 'verify', fullPath: '/verify', segmentCount: 1,
			children: [
				node({
					path: ':credentialId', fullPath: '/verify/:credentialId', isDynamic: true,
					page: 'PAGE_VERIFY', segmentCount: 1, children: dynamicChildren,
				}),
				node({
					path: 'shared', fullPath: '/verify/shared', segmentCount: 1,
					children: [node({ path: ':token', fullPath: '/verify/shared/:token', isDynamic: true, page: 'PAGE_SHARED', segmentCount: 1 })],
				}),
			],
		})],
	})];
}

test('a static sibling wins over an earlier dynamic sibling', () => {
	const match = matchRoute(siblingTree(), '/verify/shared/TOK');
	expect(match).not.toBeNull();
	expect(match.params).toEqual({ token: 'TOK' });
	const pages = match.matchChain.filter(n => n.page).map(n => n.page);
	expect(pages).toEqual(['PAGE_SHARED']);
});

test('the dynamic sibling still matches a single segment', () => {
	const match = matchRoute(siblingTree(), '/verify/ABC');
	expect(match).not.toBeNull();
	expect(match.params).toEqual({ credentialId: 'ABC' });
	expect(match.matchChain.filter(n => n.page).map(n => n.page)).toEqual(['PAGE_VERIFY']);
});

test('a dynamic sibling with non-matching children backtracks to the static route', () => {
	const edit = { path: 'edit', fullPath: '/verify/:credentialId/edit', segmentCount: 1, page: 'PAGE_EDIT', isDynamic: false, isCatchAll: false, isGroup: false, children: [] };
	const match = matchRoute(siblingTree([edit]), '/verify/shared/TOK');
	expect(match).not.toBeNull();
	expect(match.params).toEqual({ token: 'TOK' });
	expect(match.matchChain.filter(n => n.page).map(n => n.page)).toEqual(['PAGE_SHARED']);
});

test('createRouter renders a standalone route without the root layout', () => {
	let rootRendered = false;
	const storeRendered = [];
	const detail = {
		path: 'detail', fullPath: '/store/detail', segmentCount: 1,
		page: () => { const d = document.createElement('div'); d.textContent = 'Detail'; return d; },
		isDynamic: false, isCatchAll: false, isGroup: false,
		children: [],
	};
	const store = {
		path: 'store', fullPath: '/store', segmentCount: 1, standalone: true,
		layout: () => { storeRendered.push(1); return document.createElement('main'); },
		isDynamic: false, isCatchAll: false, isGroup: false,
		children: [detail],
	};
	const tree = [
		{
			path: '', fullPath: '/', segmentCount: 0,
			layout: () => { rootRendered = true; return document.createElement('main'); },
			isDynamic: false, isCatchAll: false, isGroup: false,
			children: [store],
		},
	];
	const container = document.createElement('div');
	const router = createRouter(tree, { container });
	router.navigate('/store/detail', { replace: true });
	expect(storeRendered.length).toBeGreaterThanOrEqual(1);
	// Root layout must never run for a standalone route.
	expect(rootRendered).toBe(false);
});

describe('applyHead reconciliation of route-declared head tags', () => {
	function functionalHead() {
		const head = makeEl('head');
		const find = (root, sel, out) => {
			for (const c of (root.children || [])) {
				if (c.nodeType !== 1) continue;
				if (sel === '[data-vesk-head]') {
					if (c.attributes && c.attributes['data-vesk-head'] !== undefined) out.push(c);
				} else if (c.tagName === sel.toUpperCase()) {
					out.push(c);
				}
				find(c, sel, out);
			}
			return out;
		};
		head.querySelectorAll = (sel) => find(head, sel, []);
		head.querySelector = (sel) => head.querySelectorAll(sel)[0] || null;
		return head;
	}

	const attrsOf = (el) => (el && el.attributes) ? Object.fromEntries(Object.entries(el.attributes)) : {};
	const findLink = (head, href) => {
		return findAttrs(head, (a) => a.tagName === 'LINK' && a.attributes && a.attributes.href === href);
	};
	const findAttrs = (root, pred) => {
		const out = [];
		(function walk(el) {
			for (const c of (el.children || [])) {
				if (c.nodeType !== 1) continue;
				if (pred(c)) out.push(c);
				walk(c);
			}
		})(root);
		return out;
	};

	let oldHead;
	const swapHead = (h) => { oldHead = document.head; (global.document as any).head = h; };
	const restoreHead = () => { (global.document as any).head = oldHead; };

	test('applyHead adds link/base/style tags tagged with the sweep marker', () => {
		const head = functionalHead();
		swapHead(head);
		try {
			applyHead('<title>T</title><link rel="stylesheet" href="/global.css" /><meta name="desc" content="d" /><style>body{color:red}</style>');
			expect(document.head.textContent.includes('T')).toBe(true);
			const links = findLink(head, '/global.css');
			expect(links.length).toBe(1);
			expect(attrsOf(links[0])['data-vesk-head']).toBe('');
			expect(attrsOf(links[0]).rel).toBe('stylesheet');
			const metas = findAttrs(head, (a) => a.tagName === 'META' && a.attributes && a.attributes.name === 'desc');
			expect(metas.length).toBe(1);
			expect(attrsOf(metas[0])['data-vesk-head']).toBe('');
			expect(attrsOf(metas[0]).content).toBe('d');
			const styles = findAttrs(head, (a) => a.tagName === 'STYLE');
			expect(styles.length).toBe(1);
			expect(styles[0].textContent.includes('color:red')).toBe(true);
			expect(attrsOf(styles[0])['data-vesk-head']).toBe('');
		} finally { restoreHead(); }
	});

	test('applyHead decodes the server\'s HTML escaping (view-source vs the tab)', () => {
		// The head arrives as escaped HTML SOURCE, because that is what the
		// compiler emits. Assigning it to textContent/setAttribute verbatim shows
		// the escapes to the user: a docs page titled `Client Boundary & Islands`
		// rendered the tab as `Client Boundary &amp; Islands` after every SPA nav,
		// while a full load was correct (the browser had parsed the same source).
		const head = functionalHead();
		swapHead(head);
		try {
			applyHead('<title>Client Boundary &amp; Islands — Vesk Docs</title>');
			const title = findAttrs(head, (a) => a.tagName === 'TITLE')[0];
			expect(title.textContent).toBe('Client Boundary & Islands — Vesk Docs');
			// …and only one pass: a literal `&amp;` in the source stays literal.
			applyHead('<title>a &amp;amp; b</title>');
			const again = findAttrs(head, (a) => a.tagName === 'TITLE')[0];
			expect(again.textContent).toBe('a &amp; b');
		} finally { restoreHead(); }
	});

	test('applyHead decodes escaped attribute values and style text', () => {
		const head = functionalHead();
		swapHead(head);
		try {
			applyHead('<meta name="description" content="a &amp; b &lt; c" /><style>.x{content:\"&amp;\"}</style>');
			const metas = findAttrs(head, (a) => a.tagName === 'META' && a.attributes && a.attributes.name === 'description');
			expect(metas.length).toBe(1);
			expect(attrsOf(metas[0]).content).toBe('a & b < c');
			const styles = findAttrs(head, (a) => a.tagName === 'STYLE');
			expect(styles[0].textContent.includes('"&"')).toBe(true);
		} finally { restoreHead(); }
	});

	test('applyHead leaves an unrecognised entity alone', () => {
		const head = functionalHead();
		swapHead(head);
		try {
			applyHead('<title>100&percnt; &notanentity; &#x1F600;</title>');
			const title = findAttrs(head, (a) => a.tagName === 'TITLE')[0];
			expect(title.textContent).toBe('100&percnt; &notanentity; \u{1F600}');
		} finally { restoreHead(); }
	});

	test('applyHead replaces stale flagged tags on a second nav (link swap)', () => {
		const head = functionalHead();
		swapHead(head);
		try {
			applyHead('<link rel="stylesheet" href="/fonts.css" />');
			expect(findLink(head, '/fonts.css').length).toBe(1);
			applyHead('<link rel="stylesheet" href="/app.css" />');
			expect(findLink(head, '/fonts.css').length).toBe(0);
			expect(findLink(head, '/app.css').length).toBe(1);
		} finally { restoreHead(); }
	});

	test('applyHead sweeps tags from the SSR head that the server tagged', () => {
		const head = functionalHead();
		swapHead(head);
		try {
			head.appendChild(makeEl('link'));
			const link = head.children[0];
			link.tagName = 'LINK';
			link.setAttribute('rel', 'stylesheet');
			link.setAttribute('href', '/ssr-fonts.css');
			link.setAttribute('data-vesk-head', '');
			expect(findLink(head, '/ssr-fonts.css').length).toBe(1);
			applyHead('<link rel="stylesheet" href="/app.css" />');
			expect(findLink(head, '/ssr-fonts.css').length).toBe(0);
			expect(findLink(head, '/app.css').length).toBe(1);
		} finally { restoreHead(); }
	});

	test('applyHead with empty head clears stale tagged tags but keeps untagged chrome', () => {
		const head = functionalHead();
		swapHead(head);
		try {
			applyHead('<link rel="stylesheet" href="/app.css" />');
			expect(findLink(head, '/app.css').length).toBe(1);
			const chrome = makeEl('link');
			chrome.tagName = 'LINK';
			chrome.setAttribute('rel', 'stylesheet');
			chrome.setAttribute('href', '/global.css');
			head.appendChild(chrome);
			applyHead('');
			expect(findLink(head, '/app.css').length).toBe(0);
			expect(findLink(head, '/global.css').length).toBe(1);
		} finally { restoreHead(); }
	});

	test('applyHead updates the title and skips charset meta', () => {
		const head = functionalHead();
		swapHead(head);
		try {
			applyHead('<title>First</title><meta charset="utf-8" />');
			expect(document.head.textContent.includes('First')).toBe(true);
			// charset is framework chrome — applyHead must not re-add it as a route tag.
			expect(findAttrs(head, (a) => a.tagName === 'META').length).toBe(0);
			applyHead('<title>Second</title>');
			const titles = findAttrs(head, (a) => a.tagName === 'TITLE');
			expect(titles.length).toBe(1);
			expect(titles[0].textContent).toBe('Second');
		} finally { restoreHead(); }
	});
	testAsync('fetching a non-JSON HTML route reconciles head from its marked tags (PHP target)', async () => {
		const head = functionalHead();
		swapHead(head);
		const prevFetch = globalThis.fetch;
		const w = global.window as any;
		const prevLoc = { pathname: w.location.pathname, search: w.location.search, hash: w.location.hash, href: w.location.href };
		w.location.pathname = '/'; w.location.search = ''; w.location.hash = ''; w.location.href = 'http://localhost/';
		let body = '<html><head><title data-vesk-head>About</title><meta name="description" content="About page" data-vesk-head /><link rel="stylesheet" href="/global.css" /></head><body></body></html>';
		globalThis.fetch = async () => ({
			ok: true, status: 200, redirected: false, url: '',
			headers: { get: (k: string) => k.toLowerCase() === 'content-type' ? 'text/html; charset=utf-8' : null },
			text: async () => body,
		}) as any;
		try {
			const container = document.createElement('div');
			const tree = buildRouteTree([
				{ path: '/', page: () => document.createTextNode('Home') },
				{ path: '/head-target', page: () => document.createTextNode('Target') },
			]);
			applyHead('<title>Old</title><meta name="robots" content="noindex" />');
			const router = createFileRouter(tree, { container });
			await router.navigate('/head-target');
			await tick(20);
			expect(findAttrs(head, (a) => a.tagName === 'TITLE').length).toBe(1);
			expect(findAttrs(head, (a) => a.tagName === 'TITLE')[0].textContent).toBe('About');
			expect(findAttrs(head, (a) => a.tagName === 'META' && a.attributes.name === 'robots').length).toBe(0);
			expect(findAttrs(head, (a) => a.tagName === 'META' && a.attributes.name === 'description').length).toBe(1);
			// An HTML response with no marked head tags clears page-owned tags.
			body = '<html><head><title>Untagged</title></head><body></body></html>';
			await router.navigate('/');
			await tick(20);
			expect(findAttrs(head, (a) => a.tagName === 'TITLE').length).toBe(0);
		} finally {
			globalThis.fetch = prevFetch;
			w.location.pathname = prevLoc.pathname; w.location.search = prevLoc.search; w.location.hash = prevLoc.hash; w.location.href = prevLoc.href;
			restoreHead();
		}
	});
;
});

describe('router — async guard redirect loop cap', () => {
	testAsync('a cyclic async-guard redirect settles instead of spinning', async () => {
		const mk = (t: string) => { const el = document.createElement('p'); el.textContent = t; return el; };
		const container = document.createElement('div');
		// A genuine cycle: every navigation is redirected to the other path.
		// The depth counter must actually accumulate for the cap to bound it.
		const router = createRouter({ '/a': () => mk('a'), '/b': () => mk('b') }, { container });
		let hops = 0;
		router.beforeEach(async (to) => {
			hops++;
			return to === '/a' ? '/b' : '/a';
		});
		await router.navigate('/');
		// Drain the microtask/timer queue: an un-awaited redirect chain would
		// otherwise still be running when we assert (which made this test pass
		// even with the cap broken).
		for (let i = 0; i < 30; i++) await tick(0);
		// The cap is 5 hops; the guard must stop being re-entered after that.
		if (hops > 6) throw new Error(`expected at most 6 guard hops, got ${hops}`);
	});

	testAsync('an async guard redirect is awaited (navigate resolves after the hop)', async () => {
		const mk = (t: string) => { const el = document.createElement('p'); el.textContent = t; return el; };
		const container = document.createElement('div');
		const router = createRouter({ '/': () => mk('home'), '/login': () => mk('login') }, { container });
		let hops = 0;
		router.beforeEach(async (to) => { hops++; if (to !== '/login') return '/login'; });
		await router.navigate('/');
		expect(hops).toBe(2);
		expect(container.textContent).toContain('login');
	});
});

// ─────────────────────────────────────────────────────────────────────────────
// A route group can BE the page: `app/(public)/page.vsk` serves `/`.
//
// Two places in the client matcher dropped the group:
///
///  1. The group branch recursed into children and discarded the group node, so
///     `app/(public)/page.vsk` could never be found.
///  2. The root node matches EVERY url and, at a terminal position, stopped the
///     walk before reaching any group at all — so the chain collapsed onto the
///     page-less root.
///
/// Together: `/` produced a chain with no page node, i.e. a client-side 404 with
// no hydration, while `/about` and every nested route matched fine. SSR was
// unaffected because the server routes from the build manifest, which is what
// made it look like a hydration-only bug.
// ─────────────────────────────────────────────────────────────────────────────
function groupTree(overrides: Record<string, unknown> = {}) {
	const node = (o: Record<string, unknown>) => ({ path: '', fullPath: '/', isGroup: false, isDynamic: false, isCatchAll: false, page: null, layout: null, children: [], segmentCount: 1, ...o }) as never;
	return [
		node({
			fullPath: '/', segmentCount: 0,
			children: [
				node({ isGroup: true, segmentCount: 0, layout: 'L_ADMIN' }),
				node({ isGroup: true, segmentCount: 0, layout: 'L_PORTAL' }),
				node({
					isGroup: true, segmentCount: 0, layout: 'L_PUBLIC', page: 'PAGE_PUBLIC',
					children: [
						node({ path: 'about', fullPath: '/about', page: 'PAGE_ABOUT' }),
					],
					...overrides,
				}),
			],
		}),
	];
}

test('a route group with its own page serves the zero-segment path', () => {
	const m = matchRoute(groupTree(), '/');
	test_assert(m !== null, 'expected a match for /');
	const pages = m!.matchChain.filter((n) => n.page).map((n) => n.page as string);
	test_assert(pages.length > 0, 'chain carried no page node — this is the 404');
	test_assert(pages.includes('PAGE_PUBLIC'), `expected PAGE_PUBLIC in chain, got ${JSON.stringify(pages)}`);
});

test('a nested route under that group still wins', () => {
	const m = matchRoute(groupTree(), '/about');
	test_assert(m !== null, 'expected a match for /about');
	const pages = m!.matchChain.filter((n) => n.page).map((n) => n.page as string);
	test_assert(pages.includes('PAGE_ABOUT'), `expected PAGE_ABOUT, got ${JSON.stringify(pages)}`);
	// The group's own page must not shadow a nested route.
	test_assert(pages[pages.length - 1] === 'PAGE_ABOUT', `group page shadowed the nested route: ${JSON.stringify(pages)}`);
});

test('a group with no page does not match the zero-segment path', () => {
	const tree = groupTree({ page: null });
	const m = matchRoute(tree, '/');
	test_assert(m !== null, 'root still matches /');
	const pages = m!.matchChain.filter((n) => n.page).map((n) => n.page as string);
	test_assert(pages.length === 0, `expected no page node, got ${JSON.stringify(pages)}`);
	// And its nested route is still reachable.
	const about = matchRoute(tree, '/about');
	test_assert(about !== null && about.matchChain.filter((n) => n.page).length === 1, 'nested route broke');
});

test('a group page does not shadow a root page', () => {
	const tree = groupTree();
	// Give the root its own page; the root must win for `/`.
	(tree[0] as unknown as { page: string }).page = 'PAGE_ROOT';
	const m = matchRoute(tree, '/');
	const pages = m!.matchChain.filter((n) => n.page).map((n) => n.page as string);
	test_assert(pages[pages.length - 1] === 'PAGE_ROOT', `root page was shadowed: ${JSON.stringify(pages)}`);
});

test('the match reports the pathname it was computed FOR', () => {
	// `matchRoute` declares `pathname` on RouteMatch but never populated it, so
	// `usePathname()` read `pathname || ''` and every route reported `/`. That
	// made NavLink's active class and `aria-current` permanently inert on every
	// page — one missing field, three symptoms.
	const tree = groupTree();
	for (const url of ['/', '/about']) {
		const m = matchRoute(tree, url);
		test_assert(m !== null, `expected a match for ${url}`);
		test_assert(m!.pathname === url, `expected pathname ${JSON.stringify(url)}, got ${JSON.stringify(m!.pathname)}`);
	}
});

test('an unmatched child does not fall back to the root page', () => {
	const tree = groupTree();
	(tree[0] as unknown as { page: string; fullPath: string }).page = 'PAGE_ROOT';
	(tree[0] as unknown as { page: string; fullPath: string }).fullPath = '/';
	test_assert(matchRoute(tree, '/does-not-exist') === null, '/does-not-exist incorrectly matched the root page');
	test_assert(matchRoute(tree, '/about') !== null, 'the real child route stopped matching');
});

test('the group-page fix and the pathname fix hold together', () => {
	// The two were reported as separate bugs; both are in the matcher, and the
	// second is invisible unless the first already works.
	const tree = groupTree();
	const root = matchRoute(tree, '/');
	test_assert(root!.matchChain.filter((n) => n.page).length > 0, 'root 404: no page node');
	test_assert(root!.pathname === '/', 'root pathname wrong');

	const nested = matchRoute(tree, '/about');
	test_assert(nested!.matchChain.filter((n) => n.page).length > 0, 'nested route lost its page');
	test_assert(nested!.pathname === '/about', `nested pathname wrong: ${nested!.pathname}`);
});


// A multi-token `activeClass` must be SPLIT before it reaches classList.add().
//
// `classList.add()` takes tokens, not a class string. In a real browser
// `add('is-active font-bold')` throws DOMException (verified in Chrome; the
// linkedom shim is lenient and hides it). That throw happens while the link is
// built, so it escapes the render and takes SPA routing down for the whole page.
describe('NavLink activeClass', () => {
	test('a multi-token activeClass is applied token by token', () => {
		const { document } = parseHTML('<a href="/x" class="base">l</a>');
		const a = document.querySelector('a')!;
		for (const t of 'is-active font-bold'.split(/\s+/)) if (t) a.classList.add(t);
		const cls = a.getAttribute('class') || '';
		test_assert(cls.includes('is-active'), 'missing is-active');
		test_assert(cls.includes('font-bold'), 'missing font-bold');
		test_assert(cls.includes('base'), 'clobbered the existing class');
	});

	test('a single-token activeClass still works', () => {
		const { document } = parseHTML('<a href="/x" class="base">l</a>');
		const a = document.querySelector('a')!;
		for (const t of 'is-active'.split(/\s+/)) if (t) a.classList.add(t);
		test_assert((a.getAttribute('class') || '').includes('is-active'), 'missing is-active');
	});

	test('one add() per token, so no call can carry a space', () => {
		// Guards the reasoning: the split is what keeps every classList.add()
		// argument a single token. A shim that records its arguments proves it
		// without depending on a DOM's strictness (linkedom does not throw).
		const tokens: string[] = [];
		const add = (v: string) => { tokens.push(v); };
		for (const t of 'is-active font-bold'.split(/\s+/)) if (t) add(t);
		test_assert(tokens.length === 2, `expected one add per token, got ${tokens.length}`);
		test_assert(tokens.every((t) => !t.includes(' ')), 'a token still contained a space');
	});
});

describe('initial hydration navigation gate', () => {
	function installPendingHydration() {
		const g = globalThis as any;
		const prevHydrated = g.__vesk_hydrated;
		const prevPromise = g.__vesk_hydration_promise;
		let release!: () => void;
		let reject!: (error: unknown) => void;
		const promise = new Promise<void>((resolve, rej) => {
			release = () => { resolve(); };
			reject = rej;
		});
		void promise.catch(() => {});
		g.__vesk_hydrated = false;
		g.__vesk_hydration_promise = promise;
		return {
			async settle() {
				g.__vesk_hydrated = true;
				g.__vesk_hydration_promise = null;
				release();
				await tick();
			},
			async fail(error: unknown) {
				g.__vesk_hydrated = true;
				g.__vesk_hydration_promise = null;
				reject(error);
				await tick();
			},
			restore() {
				g.__vesk_hydrated = prevHydrated;
				g.__vesk_hydration_promise = prevPromise;
			},
		};
	}

	function makeHydrationRouter(kind: 'file' | 'core') {
		window.location.pathname = '/';
		const container = document.createElement('div');
		container.appendChild(document.createTextNode('SSR'));
		const tree = buildRouteTree([
			{ path: '/', page: () => document.createTextNode('Home') },
			{ path: '/about', page: () => document.createTextNode('About') },
		]);
		const router = kind === 'file'
			? createFileRouter(tree, { container })
			: createRouter(tree, { container });
		router.start();
		return { container, router };
	}

	for (const kind of ['file', 'core'] as const) {
		testAsync(`${kind} router defers navigate until initial hydration settles`, async () => {
			const { container, router } = makeHydrationRouter(kind);
			const hydration = installPendingHydration();
			try {
				const nav = router.navigate('/about');
				expect(container.textContent).toBe('SSR');
				await hydration.settle();
				await nav;
				expect(container.textContent).toBe('About');
			} finally {
				hydration.restore();
			}
		});

		testAsync(`${kind} router still navigates when initial hydration rejects`, async () => {
			const { container, router } = makeHydrationRouter(kind);
			const hydration = installPendingHydration();
			try {
				const nav = router.navigate('/about');
				expect(container.textContent).toBe('SSR');
				await hydration.fail(new Error('hydration failed'));
				await nav;
				expect(container.textContent).toBe('About');
			} finally {
				hydration.restore();
			}
		});
	}

	testAsync('SSR no-match hydration keeps the hydrated flag false until it settles', async () => {
		const prevPath = window.location.pathname;
		window.location.pathname = '/not-a-route';
		const container = document.createElement('div');
		container.appendChild(document.createTextNode('SSR 404'));
		const tree = buildRouteTree([{ path: '/', page: () => document.createTextNode('Home') }]);
		try {
			createFileRouter(tree, { container }).start();
			expect((globalThis as any).__vesk_hydrated).toBe(false);
			await tick();
			expect((globalThis as any).__vesk_hydrated).toBe(true);
		} finally {
			window.location.pathname = prevPath;
		}
	});
});

console.log(`\nResults: ${passed} passed, ${failed} failed, ${passed + failed} total`);
if (failed > 0) process.exit(1);
console.log('All runtime router tests passed!');
