import { track, get } from '@vesk/runtime/src/ripple-runtime';
import { createContext } from '@vesk/runtime/src/context';
import { createHydrateWalker } from '@vesk/runtime/src/hydrate';
import { isLoadingActive, getLoadingState } from '@vesk/runtime/src/loading-indicator';
import { escapeAttr } from './text-utils.js';

/** Navigation scroll behavior: how the router moves the window when
 * navigating. Passed through `<Link scrollBehavior="smooth">` /
 * `<NavLink scrollBehavior="smooth">` and honored by `window.scrollTo`. */
export type ScrollBehavior = 'auto' | 'instant' | 'smooth';

interface Router {
	start(): Router;
	navigate(path: string, opts?: { replace?: boolean; scrollBehavior?: ScrollBehavior }): void;
	prefetch(path: string): void;
	readonly currentPath: string;
	_outletPlaceholders?: HTMLElement[];
	_currentSegments?: { rendered: Node }[] | null;
	_depth?: number;
	_hashMode?: boolean;
	[k: string]: unknown;
}

export class Redirect extends Error {
	url: string;
	status: number;
	declare name: 'Redirect';

	constructor(url: string, status = 302) {
		super(`Redirect to ${url}`);
		this.url = url;
		this.status = status;
		this.name = 'Redirect';
	}
}

export function redirect(url: string, status = 302): never {
	throw new Redirect(url, status);
}

export function permanentRedirect(url: string): never {
	throw new Redirect(url, 308);
}

export class NotFoundError extends Error {
	declare name: 'NotFoundError';

	constructor(msg = 'Not Found') {
		super(msg);
		this.name = 'NotFoundError';
	}
}

export function notFound(): never {
	throw new NotFoundError();
}

export const RouterCtx = createContext<Router | null>(null);

let _currentRouter: Router | null = null;
let _outletId = 0;

/** True when the active router was created with `hash: true`. */
function routerMode(): boolean {
	const r = RouterCtx.get() || _currentRouter;
	return !!(r && (r as { _hashMode?: boolean })._hashMode);
}

/** Strips a leading `#` from an href in hash mode so it compares to the route path. */
function routeHrefOf(href: string): string {
	return routerMode() && href.startsWith('#') ? href.slice(1) : href;
}

/** Whether an href is a SPA route ("/path" or "#/path" in hash mode) vs a native target. */
function isRouteHref(href: string): boolean {
	if (!routerMode()) return !href.startsWith('#');
	return !href.startsWith('#') || href.startsWith('#/');
}

/**
 * Adds an active-state class that may contain SEVERAL tokens.
 *
 * `classList.add()` takes a list of tokens, not a class string: passing
 * `"is-active font-bold"` throws `InvalidCharacterError`, because the whole
 * string is validated as ONE token. That exception is thrown while the link is
 * being built, so it propagates out of the render and kills SPA routing for the
 * whole page — which is how a two-token `activeClass` in one app took
 * navigation down. Splitting the value is what every caller already assumes.
 */
function addActiveClass(el: Element, activeClass: string | undefined | null): void {
	const value = String(activeClass || 'active');
	let word = '';
	for (let i = 0; i <= value.length; i++) {
		const c = value[i];
		if (i === value.length || c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '\v' || c === '\f') {
			if (word) el.classList.add(word);
			word = '';
		} else {
			word += c;
		}
	}
}

export let __isHydrating = false;

export function setIsHydrating(v: boolean): void {
	__isHydrating = v;
}

export const _state = {
	path: track('/'),
	params: track({} as Record<string, string>),
	search: track(''),
};

export const _scrollPositions = new Map<string, number>();
export let _isPopStateNavigation = false;

export function setIsPopStateNavigation(v: boolean): void {
	_isPopStateNavigation = v;
}

export function setCurrentRouter(r: Router | null): void {
	_currentRouter = r;
}

export function getCurrentRouter(): Router | null {
	return _currentRouter;
}

/**
 * Node fields like `error`, `loading`, `notFound` can hold an unresolved name
 * string when a chunk fails to load (see the adapter's string-name fallback).
 * Calling a string as a function throws `X is not a function`, and it also
 * masks the real hydration failure. These finders therefore only return a node
 * value when it is actually a callable function; offline/network nodes keep
 * their `string` fallback semantics and are matched by name separately.
 */
function isFn(v: unknown): v is Function {
	return typeof v === 'function';
}

export function findLoadingComponent(chain: Record<string, unknown>[]): Function | null {
	for (let i = chain.length - 1; i >= 0; i--) {
		const v = chain[i].loading;
		if (isFn(v)) return v;
	}
	return null;
}

export function findErrorComponent(chain: Record<string, unknown>[]): Function | null {
	for (let i = chain.length - 1; i >= 0; i--) {
		const v = chain[i].error;
		if (isFn(v)) return v;
	}
	return null;
}

export function findNotFoundComponent(chain: Record<string, unknown>[]): Function | null {
	for (let i = chain.length - 1; i >= 0; i--) {
		const v = chain[i].notFound;
		if (isFn(v)) return v;
	}
	return null;
}

export function findOfflineComponent(chain: Record<string, unknown>[]): Function | string | null {
	for (let i = chain.length - 1; i >= 0; i--) {
		const v = chain[i].offline;
		if (v !== undefined && v !== null) return v as Function | string;
	}
	return null;
}

export function findNetworkComponent(chain: Record<string, unknown>[]): Function | string | null {
	for (let i = chain.length - 1; i >= 0; i--) {
		const v = chain[i].network;
		if (v !== undefined && v !== null) return v as Function | string;
	}
	return null;
}

export function showLoadingInContainer(container: HTMLElement, loadingFn: Function, params: Record<string, string>): void {
	const tempRoot = document.createDocumentFragment();
	const walker = createHydrateWalker(tempRoot as unknown as HTMLElement, []);
	const loadingContent = loadingFn({ params }, new Map(), walker);
	container.replaceChildren();
	if (loadingContent && typeof loadingContent === 'object' && (loadingContent as Node).nodeType) {
		container.appendChild(loadingContent as Node);
	} else if (typeof loadingContent === 'string') {
		container.innerHTML = loadingContent;
	}
}

export function handleScroll(pathname: string, isReplace?: boolean, scrollBehavior?: ScrollBehavior): void {
	if (typeof window === 'undefined' || typeof window.scrollTo !== 'function') return;
	const behavior = scrollBehavior === 'smooth' || scrollBehavior === 'instant' ? scrollBehavior : 'auto';
	if (_isPopStateNavigation) {
		setIsPopStateNavigation(false);
		const savedY = _scrollPositions.get(pathname);
		requestAnimationFrame(() => {
			window.scrollTo({ top: savedY !== undefined ? savedY : 0, behavior });
		});
	} else if (!isReplace) {
		requestAnimationFrame(() => window.scrollTo({ top: 0, behavior }));
	}
}

const HEAD_MARKER = 'data-vesk-head';

/**
 * Undo the server's HTML escaping for head text and attribute values.
 *
 * The head arrives as an HTML *source* string — the compiler escapes it exactly
 * as it escapes body text (`&amp; &lt; &gt; &quot; &#39;`). Writing that source
 * straight into `textContent`/`setAttribute` shows the escapes to the user: a
 * docs page titled `Client Boundary & Islands` got the tab title
 * `Client Boundary &amp; Islands` after every client-side navigation, while a
 * full load was fine (the browser had parsed the same source itself). One
 * pass, left to right, so `&amp;amp;` decodes to the literal `&amp;` and never
 * further.
 */
const HEAD_ENTITIES: Record<string, string> = {
	amp: '&',
	lt: '<',
	gt: '>',
	quot: '"',
	apos: "'",
	nbsp: '\u00a0',
};

function isHeadSpace(c: string | undefined): boolean {
	return c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '\v' || c === '\f';
}

function decodeHeadText(value: string): string {
	if (value.indexOf('&') === -1) return value;
	let out = '';
	for (let i = 0; i < value.length; i++) {
		const c = value[i];
		if (c !== '&') {
			out += c;
			continue;
		}
		let j = i + 1;
		let body = '';
		let valid = false;
		const first = value[j];
		if (first === '#') {
			j++;
			if (value[j] === 'x' || value[j] === 'X') {
				j++;
				const start = j;
				while (j < value.length) {
					const h = value[j];
					const hex = (h >= '0' && h <= '9') || (h >= 'a' && h <= 'f') || (h >= 'A' && h <= 'F');
					if (!hex) break;
					j++;
				}
				valid = j > start;
			} else {
				const start = j;
				while (j < value.length && value[j] >= '0' && value[j] <= '9') j++;
				valid = j > start;
			}
		} else if ((first >= 'a' && first <= 'z') || (first >= 'A' && first <= 'Z')) {
			j++;
			while (j < value.length) {
				const n = value[j];
				const alnum = (n >= 'a' && n <= 'z') || (n >= 'A' && n <= 'Z') || (n >= '0' && n <= '9');
				if (!alnum) break;
				j++;
			}
			valid = true;
		}
		if (!valid || value[j] !== ';') {
			out += '&';
			continue;
		}
		body = value.slice(i + 1, j);
		const match = '&' + body + ';';
		if (body.charCodeAt(0) === 35) {
			const hex = body.charCodeAt(1) === 120 || body.charCodeAt(1) === 88;
			const num = parseInt(hex ? body.slice(2) : body.slice(1), hex ? 16 : 10);
			if (!Number.isFinite(num) || num < 0 || num > 0x10ffff) {
				out += match;
			} else {
				try {
					out += String.fromCodePoint(num);
				} catch {
					out += match;
				}
			}
		} else {
			const named = HEAD_ENTITIES[body.toLowerCase()];
			out += named === undefined ? match : named;
		}
		i = j;
	}
	return out;
}

function isHeadAttrNameChar(c: string): boolean {
	return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c === '-' || c === ':';
}

function applyHeadAttrs(el: HTMLElement, raw: string): void {
	let i = 0;
	while (i < raw.length) {
		while (i < raw.length && isHeadSpace(raw[i])) i++;
		const start = i;
		while (i < raw.length && isHeadAttrNameChar(raw[i])) i++;
		if (i === start) {
			i++;
			continue;
		}
		const name = raw.slice(start, i);
		while (i < raw.length && isHeadSpace(raw[i])) i++;
		if (raw[i] !== '=') continue;
		i++;
		while (i < raw.length && isHeadSpace(raw[i])) i++;
		const quote = raw[i];
		if (quote !== '"' && quote !== "'") continue;
		i++;
		const valueStart = i;
		while (i < raw.length && raw[i] !== quote) i++;
		const value = raw.slice(valueStart, i);
		if (i < raw.length) i++;
		if (name.toLowerCase() === 'charset') continue;
		el.setAttribute(name, decodeHeadText(value));
	}
}

interface HeadTag {
	attrs: string;
	content: string;
}

function findHeadTags(html: string, tag: string): HeadTag[] {
	const lower = html.toLowerCase();
	const needle = '<' + tag.toLowerCase();
	const out: HeadTag[] = [];
	let i = 0;
	while (i < lower.length) {
		const open = lower.indexOf(needle, i);
		if (open === -1) break;
		const after = open + needle.length;
		const next = lower[after];
		if (next && !isHeadSpace(next) && next !== '>' && next !== '/') {
			i = open + 1;
			continue;
		}
		let end = after;
		let quote = '';
		while (end < html.length) {
			const c = html[end];
			if (quote) {
				if (c === quote) quote = '';
			} else if (c === '"' || c === "'") {
				quote = c;
			} else if (c === '>') {
				break;
			}
			end++;
		}
		if (end >= html.length) break;
		const attrs = html.slice(after, end);
		let content = '';
		if (tag === 'title' || tag === 'style') {
			const close = lower.indexOf('</' + tag.toLowerCase(), end + 1);
			if (close !== -1) content = html.slice(end + 1, close);
		}
		out.push({ attrs, content });
		i = end + 1;
	}
	return out;
}

export function applyHead(headHtml: string): void {
	if (typeof document === 'undefined') return;
	const head = document.head;
	if (!head) return;

	for (const el of Array.from(head.querySelectorAll('[' + HEAD_MARKER + ']'))) {
		el.remove();
	}

	if (!headHtml) return;

	const titleTag = findHeadTags(headHtml, 'title')[0];
	if (titleTag) {
		const t = document.createElement('title');
		t.textContent = decodeHeadText(titleTag.content);
		t.setAttribute(HEAD_MARKER, '');
		head.appendChild(t);
	}

	for (const m of findHeadTags(headHtml, 'meta')) {
		const meta = document.createElement('meta');
		applyHeadAttrs(meta, m.attrs);
		if (!meta.hasAttributes()) continue;
		meta.setAttribute(HEAD_MARKER, '');
		head.appendChild(meta);
	}

	for (const m of findHeadTags(headHtml, 'link')) {
		const link = document.createElement('link');
		applyHeadAttrs(link, m.attrs);
		if (!link.hasAttributes()) continue;
		link.setAttribute(HEAD_MARKER, '');
		head.appendChild(link);
	}

	const baseTag = findHeadTags(headHtml, 'base')[0];
	if (baseTag) {
		const base = document.createElement('base');
		applyHeadAttrs(base, baseTag.attrs);
		if (base.hasAttributes()) {
			base.setAttribute(HEAD_MARKER, '');
			head.appendChild(base);
		}
	}

	for (const m of findHeadTags(headHtml, 'style')) {
		const style = document.createElement('style');
		style.textContent = decodeHeadText(m.content);
		style.setAttribute(HEAD_MARKER, '');
		head.appendChild(style);
	}
}

interface OutletProps {
	children?: unknown;
}

export function Outlet(props?: OutletProps): Node {
	const router = RouterCtx.get();
	if (!router) return document.createComment('outlet');
	const div = document.createElement('div');
	div.setAttribute('data-vesk-outlet', String(_outletId++));
	div.style.display = 'contents';
	if (router._outletPlaceholders) {
		router._outletPlaceholders.push(div);
	}
	const seg = router._currentSegments && router._currentSegments[router._depth || 0];
	if (seg && seg.rendered) {
		div.appendChild(seg.rendered);
	}
	return div;
}

interface LinkProps {
	href: string;
	children?: unknown;
	class?: string;
	style?: string;
	target?: string;
	rel?: string;
	/** Scroll behavior used when this link navigates (`auto` | `instant` | `smooth`). */
	scrollBehavior?: ScrollBehavior;
	[k: string]: unknown;
}

type HydrateWalker = ReturnType<typeof createHydrateWalker>;

/** Mounts DOM (non-string) link children inside a target, preserving element structure. */
function mountLinkChildren(target: Element, children: unknown): void {
	if ((children as Node).nodeType) {
		target.appendChild(children as Node);
	} else if (Array.isArray(children)) {
		for (const c of children) {
			if (c && (c as Node).nodeType) target.appendChild(c as Node);
			else if (c != null) target.appendChild(document.createTextNode(String(c)));
		}
	}
}

export function Link(
	props: LinkProps,
	registry?: Map<string, unknown>,
	hydrate?: HydrateWalker,
): Node | string {
	const href = props.href || '#';
	if (hydrate && hydrate.nextElement) {
		// Self-claiming components keep the SSR interior ("claim, don't replace"),
		// so the anchor's direct text children must survive the claim. `nextElement`
		// strips them (expecting the compiled child program to recreate the text)
		// but this component never recreates interior nodes when the anchor has
		// children, which silently dropped labels like `<Icon /> Overview`.
		let a = (hydrate.claimOnly ? hydrate.claimOnly('a') : hydrate.nextElement('a')) as HTMLAnchorElement;
		// The claimed SSR anchor is already attached in place; returning it lets
		// compiled call sites re-insert it and duplicate the element. Keep it
		// claimed and return an inert fragment. Only a genuinely fresh anchor
		// (conditional region re-run with no SSR counterpart) is returned.
		const claimed = a ? a.parentNode !== null : false;
		if (!a) a = document.createElement('a');
		applyLinkDom(a, props, href);
		// A claimed anchor already carries the server-rendered interior. The
		// compiler builds this child fragment fresh (hydrate mode is disabled
		// for self-claiming runtime components), so mounting it would detach
		// every SSR element inside the link and re-attach a duplicate — the
		// hydration contract is "claim, don't replace". Only an empty root (a
		// fresh anchor, or an SSR shell whose children were not emitted) needs
		// the fragment mounted.
		if (a.childNodes.length === 0 && props.children != null) {
			if (typeof props.children === 'string' || typeof props.children === 'number') {
				a.textContent = String(props.children);
			} else {
				mountLinkChildren(a, props.children);
			}
		}
		a.addEventListener('click', (e) => {
			if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
			if (props.target === '_blank') return;
			if (!isRouteHref(href)) return;
			e.preventDefault();
			e.stopPropagation();
			const nav = useNavigate();
			nav(href, { scrollBehavior: props.scrollBehavior });
		});
		return claimed ? document.createDocumentFragment() : a;
	}
	const attrs = [
		`href="${escapeAttr(href)}"`,
		props.class ? `class="${escapeAttr(String(props.class))}"` : '',
		props.style ? `style="${escapeAttr(String(props.style))}"` : '',
		props.target ? `target="${escapeAttr(String(props.target))}"` : '',
		props.rel ? `rel="${escapeAttr(String(props.rel))}"` : '',
		...passThroughAttrs(props).map(([key, value]) => `${key}="${escapeAttr(value)}"`),
	].filter(Boolean).join(' ');
	let childStr = '';
	if (props.children != null) {
		childStr = typeof props.children === 'string' ? props.children
			: typeof props.children === 'number' ? String(props.children)
			: '';
	}
	if (typeof document === 'undefined') {
		// The marker makes the anchor claimable: hydrated call sites run
		// `nextElement('a')` inside the component's boundary walker, and
		// without a marker the claim lands on the next sibling's marker,
		// eats it, and cascades into fresh-node fallback. Keyed
		// (`c:Link`) — no bare markers; the call-site marker carries the
		// caller name while this one names the self-rendered anchor.
		// Markerless SSR (the default) drops the self-prefix entirely:
		// the compiler emits no call-site marker in that mode, so the
		// anchor is claimed positionally.
		const markerlessSsr = (globalThis as any).__vsk_ssr_markerless === true;
		if (markerlessSsr) {
			return `<a ${attrs}>${childStr}</a>`;
		}
		return `<!--vsk:c:Link--><a ${attrs}>${childStr}</a>`;
	}
	const a = document.createElement('a');
	applyLinkDom(a, props, href);
	if (childStr) {
		a.textContent = childStr;
	} else if (props.children != null) {
		mountLinkChildren(a, props.children);
	}
	a.addEventListener('click', (e) => {
		if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
		if (props.target === '_blank') return;
		if (!isRouteHref(href)) return;
		e.preventDefault();
		e.stopPropagation();
		const nav = useNavigate();
		nav(href, { scrollBehavior: props.scrollBehavior });
	});
	return a;
}

interface NavLinkProps extends LinkProps {
	activeClass?: string;
	ariaCurrent?: boolean | string;
}

/** Attributes `<Link>`/`<NavLink>` forward verbatim so consumers can attach
 *  test hooks (`data-testid`), accessibility state (`aria-current`) and other
 *  standard anchor attributes without wrapping the link in an extra element. */
function passThroughAttrs(props: LinkProps): [string, string][] {
	const out: [string, string][] = [];
	for (const [key, value] of Object.entries(props)) {
		if (value == null || value === false) continue;
		const lower = key.toLowerCase();
		const allowed =
			lower.startsWith('data-') ||
			lower.startsWith('aria-') ||
			lower === 'role' ||
			lower === 'id' ||
			lower === 'title' ||
			lower === 'tabindex' ||
			lower === 'download' ||
			lower === 'hreflang' ||
			lower === 'referrerpolicy';
		if (!allowed) continue;
		out.push([key, value === true ? '' : String(value)]);
	}
	return out;
}

function applyLinkDom(a: HTMLAnchorElement, props: LinkProps, href: string): void {
	const displayHref = routerMode() && !href.startsWith('#') ? '#' + href : href;
	a.href = displayHref;
	if (props.class) a.className = props.class;
	if (props.style) a.setAttribute('style', props.style);
	if (props.target) a.target = props.target;
	if (props.rel) a.rel = props.rel;
	for (const [key, value] of passThroughAttrs(props)) a.setAttribute(key, value);
}

export function NavLink(
	props: NavLinkProps,
	registry?: Map<string, unknown>,
	hydrate?: HydrateWalker,
): Node | string {
	if (typeof document === 'undefined') {
		return Link(props, registry, hydrate);
	}
	// Always prefer the walker when it is available, regardless of the global
	// __isHydrating flag. The flag is only a hint for the querySelector
	// fallback; relying on it to gate walker claims leaves SSR markers
	// unconsumed when the flag is stale (layout-chain hydration) and
	// produces duplicate anchor text.
	if (hydrate && hydrate.nextElement) {
		// See Link: preserve direct text children on self-claimed anchors so
		// mixed content (`<Icon /> Sales`) keeps its SSR label after hydration.
		let a = (hydrate.claimOnly ? hydrate.claimOnly('a') : hydrate.nextElement('a')) as HTMLAnchorElement;
		if (a && !a.parentNode && hydrate.root) {
			const existing = hydrate.root.querySelector('a');
			if (existing) a = existing as HTMLAnchorElement;
		}
		const claimed = a ? a.parentNode !== null : false;
		if (!a) a = document.createElement('a');
		applyLinkDom(a, props, props.href);
		if (a.childNodes.length === 0 && props.children != null) {
			if (typeof props.children === 'string' || typeof props.children === 'number') {
				a.textContent = String(props.children);
			} else {
				mountLinkChildren(a, props.children);
			}
		}
		a.addEventListener('click', (e) => {
			if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
			if (props.target === '_blank') return;
			if (!isRouteHref(props.href)) return;
			e.preventDefault();
			e.stopPropagation();
			const nav = useNavigate();
			nav(props.href, { scrollBehavior: props.scrollBehavior });
		});
		const path = usePathname();
		const routeHref = routeHrefOf(props.href);
		const isActive = routeHref === path || (routeHref !== '/' && path.startsWith(routeHref) && (path.length === routeHref.length || path[routeHref.length] === '/' || path[routeHref.length] === '?'));
		if (isActive) {
			addActiveClass(a, props.activeClass);
			if (props.ariaCurrent !== false) a.setAttribute('aria-current', 'page');
		}
		return claimed ? document.createDocumentFragment() : a;
	}
	if (__isHydrating) {
		const q = document.querySelector(`a[href="${props.href}"]`) as HTMLAnchorElement;
		if (q) {
			applyLinkDom(q, props, props.href);
			// Same claim-don't-replace rule as the walker path: `q` came from the
			// document, so its SSR interior is authoritative on first hydration.
			if (q.childNodes.length === 0 && props.children != null) {
				if (typeof props.children === 'string' || typeof props.children === 'number') {
					q.textContent = String(props.children);
				} else {
					mountLinkChildren(q, props.children);
				}
			}
			q.addEventListener('click', (e) => {
				if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
				if (props.target === '_blank') return;
				if (!isRouteHref(props.href)) return;
				e.preventDefault();
				e.stopPropagation();
				const nav = useNavigate();
				nav(props.href, { scrollBehavior: props.scrollBehavior });
			});
			const path = usePathname();
			const routeHref = routeHrefOf(props.href);
			const isActive = routeHref === path || (routeHref !== '/' && path.startsWith(routeHref) && (path.length === routeHref.length || path[routeHref.length] === '/' || path[routeHref.length] === '?'));
			if (isActive) {
				addActiveClass(q, props.activeClass);
				if (props.ariaCurrent !== false) q.setAttribute('aria-current', 'page');
			}
			const claimed = q.parentNode !== null;
			return claimed ? document.createDocumentFragment() : q;
		}
	}
	const a = Link(props, registry, hydrate) as HTMLAnchorElement;
	const path = usePathname();
	const routeHref = routeHrefOf(props.href);
	const isActive = routeHref === path || (routeHref !== '/' && path.startsWith(routeHref) && (path.length === routeHref.length || path[routeHref.length] === '/' || path[routeHref.length] === '?'));
	if (isActive) {
		addActiveClass(a, props.activeClass);
		if (props.ariaCurrent !== false) a.setAttribute('aria-current', 'page');
	}
	return a;
}

export function useNavigate(): (path: string, opts?: { replace?: boolean; scrollBehavior?: ScrollBehavior }) => void {
	const router = RouterCtx.get() || _currentRouter;
	return (path: string, opts: { replace?: boolean; scrollBehavior?: ScrollBehavior } = {}) => {
		if (router && router.navigate) {
			router.navigate(path, opts);
		} else {
			window.history.pushState({}, '', path);
			(_state as unknown as Record<string, { value: string }>).path.value = path;
		}
	};
}

export function useParams(): Record<string, string> {
	return get(_state.params) as Record<string, string>;
}

export function usePathname(): string {
	return get(_state.path) as string;
}

export function useSearchParams(): [URLSearchParams, (next: Record<string, string> | string) => void] {
	// Hydration can invoke a page before the router has copied the current URL
	// into `_state.search`. Falling back to the live location keeps the query
	// available on the first render, including OAuth error redirects, instead
	// of making pages read `window.location` themselves.
	const routed = get(_state.search) as string;
	const s =
		routed ||
		(typeof window !== 'undefined' && window.location?.search
			? (window.location.search.startsWith('?') ? window.location.search.slice(1) : window.location.search)
			: '');
	const sp = new URLSearchParams(s || '');
	const setter = (next: Record<string, string> | string) => {
		const q = typeof next === 'string' ? next : new URLSearchParams(next).toString();
		(_state as unknown as Record<string, { value: string }>).search.value = q;
		const nav = useNavigate();
		const path = get(_state.path) as string;
		nav(path + (q ? '?' + q : ''), { replace: true });
	};
	return [sp, setter];
}

export function useRouter(): {
	push: (href: string) => void;
	replace: (href: string) => void;
	navigate: (href: string, opts?: { replace?: boolean }) => void;
	back: () => void;
	forward: () => void;
	go: (n: number) => void;
	refresh: () => void;
	prefetch: (href: string) => void;
	beforeEach: (fn: (to: string, from: string) => false | string | void | Promise<false | string | void>) => () => void;
	readonly isLoading: boolean;
	/** 0–100 progress of the in-flight navigation (0 when idle). */
	readonly progress: number;
	/** True when the last navigation finished with an error. */
	readonly error: boolean;
	/** Reactive current pathname. */
	readonly pathname: string;
	/** Reactive dynamic-segment params for the current route. */
	readonly params: Record<string, string>;
	/** Reactive query string (without '?'; empty when none). */
	readonly search: string;
	setSearch: (next: Record<string, string> | string) => void;
	/** Snapshot of the matched route — null before the first navigation. */
	readonly route: { pathname: string; params: Record<string, string>; pattern: string } | null;
	readonly canGoBack: boolean;
} {
	const router = RouterCtx.get() || _currentRouter;
	return {
		push: (href: string) => router?.navigate?.(href),
		replace: (href: string) => router?.navigate?.(href, { replace: true }),
		navigate: (href: string, opts?: { replace?: boolean }) => router?.navigate?.(href, opts as Record<string, unknown>),
		back: () => window.history.back(),
		forward: () => window.history.forward(),
		go: (n: number) => window.history.go(n),
		refresh: () => {
			const mode = routerMode();
			const p = mode && typeof window !== 'undefined' && window.location.hash && window.location.hash.length > 1 ? window.location.hash.slice(1) : (typeof window !== 'undefined' ? window.location.pathname : '');
			router?.navigate?.(p, { replace: true });
		},
		prefetch: (href: string) => router?.prefetch?.(href),
		beforeEach: (fn) => {
			const r = router as { beforeEach?: (f: typeof fn) => () => void } | null | undefined;
			if (r?.beforeEach) return r.beforeEach(fn);
			// no active router yet — no-op subscription
			return () => {};
		},
		// All state getters are reactive when read inside an effect():
		// they read tracked cells the router updates during navigations.
		get isLoading() {
			return isLoadingActive();
		},
		get progress() {
			const s = getLoadingState();
			return Number(get(s.progress)) || 0;
		},
		get error() {
			const s = getLoadingState();
			return get(s.error) === true;
		},
		get pathname() {
			return get(_state.path) as string;
		},
		get params() {
			return (get(_state.params) as Record<string, string>) || {};
		},
		get search() {
			return get(_state.search) as string;
		},
		setSearch: (next) => {
			const q = typeof next === 'string' ? next : new URLSearchParams(next).toString();
			(_state as unknown as Record<string, { value: string }>).search.value = q;
			const nav = useNavigate();
			const path = get(_state.path) as string;
			nav(path + (q ? '?' + q : ''), { replace: true });
		},
		get route() {
			const m = (router as Record<string, unknown> | undefined)?._currentMatch as
				| { pathname?: string; params: Record<string, string>; matchChain?: Array<{ fullPath?: string }> }
				| null | undefined;
			if (!m) return null;
			const chain = m.matchChain ?? [];
			const deepest = chain[chain.length - 1];
			return {
				pathname: m.pathname || '',
				params: m.params,
				pattern: deepest?.fullPath || '/',
			};
		},
		get canGoBack() {
			try { return window.history.length > 1; } catch { return false; }
		},
	};
}
