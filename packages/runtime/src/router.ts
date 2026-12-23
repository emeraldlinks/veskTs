import { track, get, set, scope, set_active_block } from '@vesk/runtime/src/ripple-runtime';
import { root } from '@vesk/runtime/src/ripple-blocks';
import { createHydrateWalker, hydrateViewport, hydrateIdle, hydrateOnInteraction, bumpNavEpoch } from '@vesk/runtime/src/hydrate';
import type { HydrateWalker } from '@vesk/runtime/src/hydrate';
import { auditLayoutSlots } from '@vesk/runtime/src/layout';
import { matchRoute, flattenLayoutChain, buildTreeFromMap } from '@vesk/runtime/src/router-match';
import type { RouteNode, RouteMatch } from '@vesk/runtime/src/router-match';
import { collapseSlashes, escapeHtml } from './text-utils.js';
import {
	__isHydrating, setIsHydrating, _state, _scrollPositions,
	_isPopStateNavigation, setIsPopStateNavigation, setCurrentRouter,
	showLoadingInContainer, handleScroll, applyHead, findLoadingComponent,
	findErrorComponent, findNotFoundComponent, findOfflineComponent,
	findNetworkComponent, RouterCtx, getCurrentRouter,
	Outlet, Link, NavLink, useNavigate, useParams, usePathname,
	useSearchParams, useRouter, Redirect, redirect, permanentRedirect,
	NotFoundError, notFound,
} from '@vesk/runtime/src/router-components';
import { getNetworkState, watchNetwork } from '@vesk/runtime/src/network';
import { loadingStart, loadingFinish, getLoadingState } from '@vesk/runtime/src/loading-indicator';
import { currentRouteValue, withPreviousRouteHeader } from '@vesk/runtime/src/previous-route';

export {
	Outlet, Link, NavLink,
	useNavigate, useParams, usePathname, useSearchParams, useRouter,
	Redirect, redirect, permanentRedirect, NotFoundError, notFound,
	ensureChunk,
};

export { matchRoute } from '@vesk/runtime/src/router-match';

interface RouterInstance {
	routeTree: RouteNode[];
	container: HTMLElement;
	_currentMatch: RouteMatch | null;
	_outletPlaceholders: HTMLElement[];
	_currentSegments: { rendered: Node }[] | null;
	_depth: number;
	start(): RouterInstance;
	navigate(path: string, opts?: { replace?: boolean; scrollBehavior?: 'auto' | 'instant' | 'smooth' }): Promise<void> | void;
	navigateNow(path: string, opts?: { replace?: boolean; scrollBehavior?: 'auto' | 'instant' | 'smooth' }): Promise<void> | void;
	prefetch(path: string): void;
	readonly currentPath: string;
	/** True while an SPA navigation is in flight (shared with LoadingIndicator). */
	readonly isLoading: boolean;
	/** Registers a navigation guard (programmatic/Link navigations only — the
	 * browser's own back/forward cannot be blocked). Return `false` to block
	 * or a path to redirect. Returns an unsubscribe function. */
	beforeEach(fn: (to: string, from: string) => false | string | void | Promise<false | string | void>): () => void;
	go(n: number): void;
	readonly route: { pathname: string; params: Record<string, string>; pattern: string } | null;
	_beforeGuards?: GuardFn[];
	_viewTransitions?: boolean;
	_hashMode?: boolean;
	_guardDepth?: number;
	_runGuards(to: string): false | string | void | Promise<false | string | void>;
	hmrUpdate(): void;
	__hydrators?: Record<string, Function>;
	__componentInstances?: Map<string, { root: Element; props: Record<string, unknown>; node: RouteNode; type: string }[]>;
	__updateComponents?: (tree: RouteNode[] | RouteMatch['matchChain']) => void;
	_prefetched?: Map<string, RouteMatch>;
	_navToken?: number;
	/** Client route-data freshness TTL (ms). 0 = always fetch fresh data. */
	_routeDataCache?: number;
	[k: string]: unknown;
}

interface RouterOptions {
	container?: HTMLElement;
	prefetch?: boolean;
	/** Wrap SPA DOM swaps in document.startViewTransition when supported. Default false. */
	viewTransitions?: boolean;
	hydrate?: 'full' | 'viewport' | 'idle' | 'interaction';
	/** Route-data freshness TTL in ms. Default 0 = always refetch on SPA nav. */
	routeDataCache?: number;
	/**
	 * Hash-mode routing: the route is read from and written to
	 * `window.location.hash` (`#/path`) instead of the pathname. Use it when
	 * the app is served from a static host that rewrites every path to one
	 * index.html. In hash mode `<Link href="/about">` renders `#/about` and
	 * `#/...` hrefs are SPA-navigated. Plain `#anchor` in-page links stay
	 * native. Default false.
	 */
	hash?: boolean;
	/**
	 * Offline experience for SPA navigations that fail due to loss of
	 * connectivity: a component `(props, registry, walker) => Node | string`
	 * receiving `{ url, params, retry }`, or a raw HTML string. When omitted,
	 * a built-in default panel with automatic recovery is shown. Network
	 * failures never render the not-found page.
	 */
	offline?: Function | string;
	[k: string]: unknown;
}

const loadedChunks = new Set<string>();
const failedChunks = new Map<string, Error>();
const inFlightChunks = new Map<string, Promise<void>>();

function chunkLoadError(chunkUrl: string): Error | undefined {
	return failedChunks.get(chunkUrl);
}

function ensureChunk(chunkUrl: string): Promise<void> {
	if (!chunkUrl || loadedChunks.has(chunkUrl)) return Promise.resolve();
	const inFlight = inFlightChunks.get(chunkUrl);
	if (inFlight) return inFlight;
	if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
		return Promise.resolve();
	}
	const promise = new Promise<void>((resolve, reject) => {
		const s = document.createElement('script');
		s.src = chunkUrl;
		let settled = false;
		const fail = (err: Error) => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			inFlightChunks.delete(chunkUrl);
			failedChunks.set(chunkUrl, err);
			reject(err);
		};
		s.onload = () => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			loadedChunks.add(chunkUrl);
			inFlightChunks.delete(chunkUrl);
			failedChunks.delete(chunkUrl);
			resolve();
		};
		s.onerror = () => {
			fail(new Error(`Failed to load chunk: ${chunkUrl}`));
		};
		const timer = setTimeout(() => {
			fail(new Error(`Timed out loading chunk: ${chunkUrl}`));
		}, CHUNK_LOAD_TIMEOUT_MS);
		document.head.appendChild(s);
	});
	inFlightChunks.set(chunkUrl, promise);
	return promise;
}

// A chunk script that never fires load/error (dev server slow to respond,
// throttled connection) must not strand the navigation forever — the URL is
// already updated before chunks load, so a silent stall would leave the new
// URL showing the old page. After this timeout the load rejects and the
// navigation renders its error fallback instead. Dev servers hold the chunk
// request until a cold route compiles and may raise the ceiling through
// `globalThis.__vesk_chunk_timeout_ms` set by their injected boot scripts; the
// prod build keeps the 10s default.
const CHUNK_LOAD_TIMEOUT_MS =
	(typeof window !== 'undefined' &&
		Number((window as unknown as Record<string, unknown>).__vesk_chunk_timeout_ms)) ||
	10000;

/** Loads pending chunks without letting a single failed chunk abort the flow. */
function loadChunksQuietly(urls: string[]): Promise<void> {
	navDebug('loadChunks start', urls);
	return Promise.all(urls.map((u) => ensureChunk(u).catch(() => undefined))).then(() => {
		navDebug('loadChunks done', urls);
	});
}

// Set window.__veskNavDebug = [] in the page to capture router breadcrumbs.
function navDebug(...parts: unknown[]): void {
	if (typeof window === 'undefined') return;
	const log = (window as unknown as { __veskNavDebug?: unknown[] }).__veskNavDebug;
	if (log) log.push(parts.map(p => Array.isArray(p) ? p.join(',') : String(p)).join(' '));
}

function hasPendingChunks(nodes: RouteNode[]): string[] {
	const urls: string[] = [];
	const seen = new Set<string>();
	// Only the chunks backing this navigation's match chain (layouts + page
	// node) are needed. Recursing into a node's children would pull in every
	// sibling route's chunk — e.g. one nav from the root layout would inject
	// all 27 page bundles — stalling the navigation while unrelated chunks
	// load and marking routes that never loaded as "pending".
	for (const n of nodes) {
		if (n._chunk && !seen.has(n._chunk as string)) {
			seen.add(n._chunk as string);
			if (!loadedChunks.has(n._chunk as string)) {
				urls.push(n._chunk as string);
			}
		}
	}
	return urls;
}

/**
 * Delegated route-chunk preloading for code-split routes.
 *
 * Uses bubbling events (`pointerover`/`focusin`) instead of `mouseenter` —
 * `mouseenter` does NOT bubble, so a listener on `document` only fires once
 * when the pointer enters the page and never for a specific link. That made
 * the historic hover-prefetch dead code: the first click on a route always
 * paid the chunk download (the paint gate) and only later visits were warm.
 *
 * Warming loads route chunks early so the chunk roundtrip never blocks first
 * paint. Route DATA is deliberately left untouched here — it is fetched at
 * navigation time exactly as before (once per visit), so SSR/initial-load and
 * data-freshness semantics are unchanged.
 *
 * Also warms links already in the DOM: as a link scrolls near the viewport
 * (IntersectionObserver, 300px margin) its chunk is preloaded for the
 * first click. Falls back to warming the first 16 links at idle when
 * IntersectionObserver is unavailable.
 */
function installLinkPrefetch(warmChunks: (href: string) => void): void {
	if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return;

	const recent = new Map<string, number>();
	const over = (e: Event) => {
		const target = e.target as Element | null;
		if (!target || target.nodeType !== 1) return;
		const link = (target as Element).closest ? (target as Element).closest('a[href]') as HTMLAnchorElement | null : null;
		if (!link) return;
		const href = link.getAttribute('href');
		if (!href) return;
		const now = Date.now();
		if (now - (recent.get(href) || 0) < 500) return;
		recent.set(href, now);
		warmChunks(href);
	};
	document.addEventListener('pointerover', over, { passive: true });
	document.addEventListener('focusin', over, { passive: true });

	const schedule = (cb: () => void) => {
		const ric = typeof window !== 'undefined' && typeof (window as unknown as { requestIdleCallback?: (fn: () => void, opts?: { timeout: number }) => number }).requestIdleCallback === 'function'
			? (window as unknown as { requestIdleCallback: (fn: () => void, opts?: { timeout: number }) => number }).requestIdleCallback.bind(window)
			: (fn: () => void) => setTimeout(fn, 250);
		ric(() => { try { cb(); } catch { /* best-effort warmup */ } }, { timeout: 2000 });
	};
	schedule(() => {
		if (typeof document.querySelectorAll !== 'function') return;
		const anchors = Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href]'));
		if (anchors.length === 0) return;
		const seen = new Set<string>();
		let budget = 16;
		const warm = (a: HTMLAnchorElement) => {
			const href = a.getAttribute('href');
			if (!href || seen.has(href) || budget-- <= 0) return;
			seen.add(href);
			warmChunks(href);
		};
		if (typeof IntersectionObserver === 'function') {
			const io = new IntersectionObserver((entries) => {
				for (const entry of entries) {
					if (!entry.isIntersecting) continue;
					warm(entry.target as HTMLAnchorElement);
					io.unobserve(entry.target);
				}
				if (budget <= 0) io.disconnect();
			}, { rootMargin: '300px' });
			for (const a of anchors) io.observe(a);
		} else {
			for (const a of anchors) warm(a);
		}
	});
}

/**
 * Warms the chunks backing a route link without touching route data — the
 * data fetch stays at navigation time (once per visit), preserving SSR
 * initial-load and freshness semantics.
 */
function warmRouteChunks(routeTree: RouteNode[], href: string): void {
	if (!href) return;
	let url: URL;
	try {
		url = new URL(href, typeof window !== 'undefined' ? window.location.origin : 'http://localhost');
	} catch {
		return;
	}
	const pathname = url.pathname;
	if (typeof window !== 'undefined' && pathname === window.location.pathname && !url.search && !url.hash) return;
	const match = matchRoute(routeTree, pathname);
	if (!match) return;
	const urls = hasPendingChunks(match.matchChain);
	if (urls.length === 0) return;
	for (const u of urls) ensureChunk(u).catch(() => {});
}

interface RouteDataResult {
	props?: Record<string, unknown>;
	head?: string;
	notFound?: boolean;
	redirect?: string;
	error?: string;
	statusCode?: number;
	/** True when the request failed because the client has no network. */
	offline?: boolean;
}

/**
 * Classifies a data-fetch failure as a connectivity problem rather than a
 * server problem: fetch rejects with TypeError on network failure, and
 * `navigator.onLine === false` confirms it even where the error shape is
 * environment-specific.
 */
function isConnectivityFailure(err: unknown): boolean {
	if (typeof navigator !== 'undefined' && navigator && navigator.onLine === false) return true;
	return err instanceof TypeError;
}

/**
 * Pull the page-owned head tags out of a 200 HTML response. The PHP target
 * ignores `X-Vesk-Data` and returns the prerendered document instead; without
 * this, SPA navigation there never reconciled <head> (the previous route's
 * `robots=noindex` / description leaked onto the next page).
 */
function extractMarkedHead(html: string): string {
	if (typeof DOMParser !== 'undefined') {
		try {
			const doc = new DOMParser().parseFromString(html, 'text/html');
			const head = doc.head;
			if (!head) return '';
			const parts: string[] = [];
			for (const el of Array.from(head.querySelectorAll('[data-vesk-head]'))) {
				parts.push(el.outerHTML);
			}
			return parts.join('');
		} catch {
			/* fall through to the tag scan */
		}
	}
	// No DOMParser (tests / non-browser hosts): scan head tags for the marker.
	const out: string[] = [];
	const lower = html.toLowerCase();
	for (const tag of ['title', 'meta', 'link', 'base', 'style']) {
		const needle = '<' + tag;
		let i = 0;
		while (i < lower.length) {
			const open = lower.indexOf(needle, i);
			if (open === -1) break;
			const after = open + needle.length;
			const next = lower[after];
			if (next && next !== ' ' && next !== '\t' && next !== '\n' && next !== '\r' && next !== '>' && next !== '/') {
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
			let stop = end + 1;
			if (tag === 'title' || tag === 'style') {
				const close = lower.indexOf('</' + tag, end + 1);
				if (close !== -1) stop = lower.indexOf('>', close) + 1 || end + 1;
			}
			const raw = html.slice(open, stop);
			if (raw.includes('data-vesk-head')) out.push(raw);
			i = stop;
		}
	}
	return out.join('');
}

const _dataPromises = new Map<string, Promise<RouteDataResult | null>>();

async function fetchRouteData(path: string, previousRoute?: string | null): Promise<RouteDataResult | null> {
	try {
		const init = withPreviousRouteHeader(path, { headers: { 'X-Vesk-Data': '1' }, credentials: 'same-origin' }, previousRoute);
		const res = await fetch(path, init);
		if (res.redirected && res.url) {
			const finalUrl = new URL(res.url);
			const requested = new URL(path, window.location.origin);
			if (finalUrl.pathname !== requested.pathname || finalUrl.search !== requested.search) {
				return { redirect: finalUrl.pathname + finalUrl.search };
			}
		}
		if (res.status === 404) return { notFound: true };
		const ct = res.headers.get('content-type') || '';
		if (!res.ok) {
			// The server's x-vesk-data error payload is `{ error: message }`.
			// Surface it so the route's error component can render instead of
			// silently falling back to an HTML fetch.
			if (ct.includes('application/json')) {
				try {
					const body = await res.json() as Record<string, unknown>;
					if (body && typeof body === 'object' && typeof body.error === 'string') {
						return { error: body.error, statusCode: res.status };
					}
				} catch {
					/* fall through to null */
				}
			}
			return null;
		}
		if (!ct.includes('application/json')) {
			// A 200 HTML document (the PHP target serves prerendered pages and
			// ignores X-Vesk-Data): reconcile head from the marked tags it ships.
			if (res.ok && ct.includes('text/html')) {
				try {
					return { head: extractMarkedHead(await res.text()) };
				} catch {
					return null;
				}
			}
			return null;
		}
		return (await res.json()) as RouteDataResult;
	} catch (err) {
		if (isConnectivityFailure(err)) return { offline: true };
		// Passive signals can miss (proxies, emulation) — actively probe
		// before classifying as a plain failure.
		if (await looksOffline()) return { offline: true };
		return null;
	}
}

function getRouteData(path: string, scope?: string, previousRoute?: string | null): Promise<RouteDataResult | null> {
	const key = scope === undefined ? path : path + '\u0000' + scope;
	const existing = _dataPromises.get(key);
	if (existing) return existing;
	const p = fetchRouteData(path, previousRoute).finally(() => { _dataPromises.delete(key); });
	_dataPromises.set(key, p);
	return p;
}

function findPageNode(match: RouteMatch): RouteNode | null {
	const chain = match.matchChain;
	for (let i = chain.length - 1; i >= 0; i--) {
		if (chain[i].page) return chain[i];
	}
	return null;
}

/**
 * A route whose component chunk failed to load (or failed to compile) must
 * surface as an error page for that route only — never as a 404, and never
 * as a thrown exception that breaks the rest of the app.
 */
function findPageNodeOrFailed(match: RouteMatch): RouteNode | null {
	const chain = match.matchChain;
	for (let i = chain.length - 1; i >= 0; i--) {
		if (chain[i].page || chain[i]._pageName) return chain[i];
	}
	return null;
}

function chunkErrorForNode(node: RouteNode | null): Error | undefined {
	if (!node) return undefined;
	if (node._chunk) {
		const err = chunkLoadError(node._chunk as string);
		if (err) return err;
	}
	if (node._chunkError) return new Error(String(node._chunkError));
	return undefined;
}

/**
 * Code splitting can keep the not-found component in the owning route chunk.
 * An unmatched URL has no page node, so the normal navigation chunk loader
 * never sees that chunk — load the boundary chain explicitly before looking up
 * the function, otherwise the router falls back to the built-in 404 and wipes
 * the SSR boundary.
 */
async function resolveNotFoundComponent(
	router: RouterInstance,
	chain: RouteNode[],
): Promise<Function | null> {
	let fn = findNotFoundComponent(chain as Record<string, unknown>[]);
	if (fn) return fn;
	const pending = hasPendingChunks(chain);
	if (pending.length === 0) return null;
	await loadChunksQuietly(pending);
	if (typeof router.__updateComponents === 'function') router.__updateComponents(chain);
	fn = findNotFoundComponent(chain as Record<string, unknown>[]);
	return fn;
}

/**
 * Boundary chunks register a plain component in `__components` AND a hydrate
 * variant in `__hydrators`, but the route node only carries the unresolved
 * boundary NAME (`_notFoundName` / `_errorName`). Reusing the plain component to
 * hydrate server markup builds a detached DOM and discards it — event handlers
 * (notably `<Link>`) end up on nodes nobody sees. Pick the hydrator by name so
 * the real SSR nodes are claimed in place.
 */
export function resolveBoundaryHydrator(
	router: { __hydrators?: Record<string, Function> } | null | undefined,
	chain: RouteNode[],
	kind: 'notFound' | 'error',
): Function | null {
	const hydrators = router?.__hydrators;
	if (!hydrators) return null;
	const nameKey = '_' + kind + 'Name';
	for (let i = chain.length - 1; i >= 0; i--) {
		const node = chain[i] as Record<string, unknown>;
		const name = node[nameKey] ?? (typeof node[kind] === 'string' ? node[kind] : null);
		if (typeof name === 'string' && typeof hydrators[name] === 'function') return hydrators[name]!;
	}
	return null;
}

/**
 * Active connectivity check for failure paths where passive signals
 * (`navigator.onLine`) are unreliable (proxies, CDP emulation, some
 * browsers lag the flag). Any HTTP response — even 404/500 — proves the
 * origin is reachable; only a fetch-level rejection counts as offline.
 */
async function looksOffline(): Promise<boolean> {
	if (typeof navigator !== 'undefined' && navigator && navigator.onLine === false) return true;
	if (typeof fetch !== 'function') return false;
	try {
		await fetch('/__vesk_connectivity_' + Date.now(), { method: 'HEAD', cache: 'no-store' });
		return false;
	} catch (err) {
		return err instanceof TypeError;
	}
}

async function renderNotFound(
	router: RouterInstance,
	match: RouteMatch,
	container: HTMLElement,
	navToken?: number,
): Promise<void> {
	// Sweep the previous page's marked head tags before mounting the boundary:
	// the not-found page is client-rendered here (no X-Vesk-Data head) and its
	// own <Head> only re-declares what it needs, so without this the old page's
	// description / icons / canonical stayed behind on the 404.
	applyHead('');
	clearOfflineFlag(router, container);
	const chain = match.matchChain;
	const paramValues = match.params;
	const notFoundFn = await resolveNotFoundComponent(router, chain);
	if (!navIsCurrent(router, navToken)) return;
	if (notFoundFn) {
		const tempRoot = document.createDocumentFragment();
		const walker = createHydrateWalker(tempRoot as unknown as HTMLElement, []);
		const nfProps = { params: paramValues, url: match.pathname || window.location.pathname };
		const nfDom = await runInBlockWindow(() => notFoundFn(nfProps, new Map(), walker));
		if (nfDom && typeof nfDom === 'object' && (nfDom as Node).nodeType) {
			if (container.replaceChildren) container.replaceChildren(nfDom as Node);
			else { container.innerHTML = ''; container.appendChild(nfDom as Node); }
		} else if (typeof nfDom === 'string') {
			container.innerHTML = nfDom;
		}
		// The not-found boundary still represents the current URL: without
		// this the match stayed at the previous page and a later back/forward
		// or `router.route` read reported a route whose DOM was long gone.
		router._currentMatch = match;
		return;
	}
	if (container.replaceChildren) container.replaceChildren();
	else container.innerHTML = '';
	container.innerHTML = defaultErrorHtml(404, 'Not Found');
	router._currentMatch = match;
}

type OfflineEntry = Function | string;

function defaultOfflineHtml(url: string): string {
	return '<div data-vesk-offline style="all:initial;display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:60vh;font-family:system-ui,-apple-system,sans-serif;color:#1f2937;text-align:center;padding:24px">' +
		'<div style="font-size:40px;line-height:1;margin-bottom:16px" aria-hidden="true">📡</div>' +
		'<h1 style="font-size:22px;font-weight:700;margin:0 0 8px">You\u2019re offline</h1>' +
		'<p style="margin:0 0 20px;color:#6b7280;max-width:34em">Check your connection. <span style="color:#9ca3af">' + escapeOfflineUrl(url) + '</span> will load automatically once you\u2019re back online.</p>' +
		'<button type="button" data-vesk-offline-retry style="all:unset;cursor:pointer;background:#2563eb;color:#fff;padding:10px 22px;border-radius:8px;font-size:14px;font-weight:600">Retry now</button>' +
	'</div>';
}

function escapeOfflineUrl(url: string): string {
	return escapeHtml(String(url));
}

/**
 * The last-resort fallback the client shows when a route has no
 * `not-found.vsk` / `error.vsk` (or rendering one failed). Mirrors the shape of
 * the server-side built-in pages in `@vesk/adapter/src/default-pages` (big
 * status code, hairline divider, message) but deliberately uses
 * `color:inherit` / `currentColor` so it adopts whatever theme the app has set
 * on `<body>` rather than imposing the Vesk palette.
 */
function defaultErrorHtml(status: number, message: string): string {
	return '<div data-vesk-default-error="' + status + '" style="display:flex;align-items:center;justify-content:center;min-height:50vh;padding:32px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:inherit">' +
		'<div style="display:flex;align-items:center">' +
		'<span style="font-size:24px;font-weight:500;line-height:49px;padding-right:23px;margin-right:20px;border-right:1px solid currentColor;opacity:.85">' + status + '</span>' +
		'<span style="font-size:14px;line-height:49px;opacity:.7">' + message + '</span>' +
		'</div></div>';
}

/**
 * Renders the connectivity experience for a navigation that failed due to
 * loss of (or degraded) network. Precedence:
 *   1. nearest route `offline.vsk` — dedicated offline UI (when offline)
 *   2. nearest route `network.vsk` — state-aware UI receiving
 *      `{ url, params, retry, online, effectiveType, downlink, rtt, saveData }`
 *   3. router `offline` option (component or HTML string)
 *   4. nearest route `error.vsk`, invoked with an `offline: true` error so
 *      existing error boundaries can style the offline case themselves
 *   5. built-in default panel
 *
 * A network failure never renders the not-found page. While a boundary from
 * steps 1–3 or 5 is displayed it re-renders on connectivity changes
 * (3g→4g→offline…), and the router re-navigates automatically when the
 * browser comes back online.
 */
async function renderOfflinePage(
	router: RouterInstance,
	match: RouteMatch,
	container: HTMLElement,
	navToken?: number,
): Promise<void> {
	const url = match.pathname || (typeof window !== 'undefined' ? window.location.pathname : '');
	const chain = match.matchChain as unknown as Record<string, unknown>[];
	const navTokenAtRender = navToken ?? (router as RouterInstance & { _navToken?: number })._navToken;

	// Debounced retry: a component that calls retry() while rendering must
	// not trigger a navigate→fail→render→retry microtask loop.
	const safeRetry = () => {
		const r = router as RouterInstance & { _lastOfflineRetry?: number };
		const now = Date.now();
		if (now - (r._lastOfflineRetry || 0) < 300) return;
		r._lastOfflineRetry = now;
		router.navigate(url, { replace: true });
	};

	const mountComponent = async (entry: Function | string): Promise<boolean> => {
		if (!navIsCurrent(router, navTokenAtRender)) return false;
		if (typeof entry === 'string') {
			container.innerHTML = entry;
			return true;
		}
		const tempRoot = document.createDocumentFragment();
		const walker = createHydrateWalker(tempRoot as unknown as HTMLElement, []);
		const props = { url, params: match.params, retry: safeRetry, ...getNetworkState() };
		const dom = await runInBlockWindow(() => entry(props, new Map(), walker));
		if (!navIsCurrent(router, navTokenAtRender)) return false;
		if (dom && typeof dom === 'object' && (dom as Node).nodeType) {
			if (container.replaceChildren) container.replaceChildren(dom as Node);
			else { container.innerHTML = ''; container.appendChild(dom as Node); }
			return true;
		}
		if (typeof dom === 'string') {
			container.innerHTML = dom;
			return true;
		}
		return false;
	};

	let mounted = false;
	let reactive = false; // re-render on connectivity change

	const offlineEntry = findOfflineComponent(chain);
	if (!mounted && offlineEntry && !(getNetworkState().online)) {
		mounted = await mountComponent(offlineEntry as Function | string);
		reactive = mounted;
	}

	const networkEntry = findNetworkComponent(chain);
	if (!mounted && networkEntry) {
		mounted = await mountComponent(networkEntry as Function | string);
		reactive = mounted;
	}

	const optionUI = router._offlineUI as OfflineEntry | undefined;
	if (!mounted && optionUI !== undefined && optionUI !== null) {
		mounted = typeof optionUI === 'function'
			? await mountComponent(optionUI)
			: ((container.innerHTML = String(optionUI)), true);
		reactive = typeof optionUI === 'function';
	}

	const errorFn = findErrorComponent(chain);
	if (!mounted && errorFn) {
		// Existing error boundary opts in via `props.offline` /
		// `props.networkState`.
		const err = new Error('You are offline');
		(err as Error & { statusCode?: number }).statusCode = 0;
		(err as Error & { offline?: boolean }).offline = true;
		await renderErrorPage(router, match, container, err, navTokenAtRender);
		mounted = true;
	}

	if (!navIsCurrent(router, navTokenAtRender)) return;
	if (!mounted) {
		container.innerHTML = defaultOfflineHtml(url);
		const retryBtn = (container.querySelector ? container.querySelector('[data-vesk-offline-retry]') : null) as HTMLElement | null;
		if (retryBtn) retryBtn.addEventListener('click', safeRetry);
		reactive = true;
	}

	(router as RouterInstance & { _showingOffline?: boolean })._showingOffline = true;
	registerOnlineRecovery(router);

	// Live-swap the displayed boundary when connectivity changes (e.g.
	// offline → 3g → 4g), but stop as soon as a newer navigation takes over.
	if (reactive && typeof window !== 'undefined') {
		(container as HTMLElement & { __veskNetworkUI?: boolean }).__veskNetworkUI = true;
		const unsubscribe = watchNetwork(() => {
			const stillCurrent =
				(router as RouterInstance & { _navToken?: number })._navToken === navTokenAtRender &&
				(container as HTMLElement & { __veskNetworkUI?: boolean }).__veskNetworkUI === true &&
				(router as RouterInstance & { _showingOffline?: boolean })._showingOffline === true;
			if (!stillCurrent) {
				unsubscribe();
				return;
			}
			void renderOfflinePage(router, match, container, navTokenAtRender);
		});
	}
}

function registerOnlineRecovery(router: RouterInstance): void {
	const r = router as RouterInstance & { _onlineHandler?: EventListener };
	if (r._onlineHandler || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
	r._onlineHandler = () => {
		if (!r._showingOffline) return;
		r._showingOffline = false;
		router.navigate(routeFromLocation(hashModeOf(r)), { replace: true });
	};
	window.addEventListener('online', r._onlineHandler);
}

async function applyRouteData(
	router: RouterInstance,
	match: RouteMatch,
	data: RouteDataResult,
	container: HTMLElement,
	render: (router: RouterInstance, match: RouteMatch, container: HTMLElement) => Promise<void> | void = renderMatch,
): Promise<void> {
	if (data.offline) {
		await renderOfflinePage(router, match, container);
		return;
	}
	if (data.notFound) {
		await renderNotFound(router, match, container);
		return;
	}
	if (data.error) {
		const err = new Error(data.error);
		(err as Error & { statusCode?: number }).statusCode = data.statusCode || 500;
		await renderErrorPage(router, match, container, err);
		router._currentMatch = match;
		return;
	}
	const pathname = match.pathname || window.location.pathname;
	const pageNode = findPageNodeOrFailed(match);
	if (pageNode && data.props) {
		pageNode.props = data.props;
		pageNode._dataPath = pathname;
		pageNode._dataFetchedAt = Date.now();
	}
	if (data && 'head' in data) {
		applyHead(data.head || '');
		if (pageNode) pageNode._head = data.head || '';
	}
	const hasRealProps = data.props
		? Object.keys(data.props as Record<string, unknown>).some(k => k !== 'params')
		: false;
	if (!hasRealProps) {
		// Head-only/params-only payload: the page is already rendered by the
		// initial renderMatch. Cache the fresh marker (_dataPath) so revisits
		// skip the fetch, but don't re-render — an async page's pending render
		// continuation could otherwise land after a later navigation and
		// clobber the newly mounted DOM.
		router._currentMatch = match;
		return;
	}
	let swapped = false;
	try {
		const fresh = await renderPageOnly(router, match);
		if (fresh !== undefined) {
			swapped = replacePageContent(container, fresh);
		}
	} catch {
		swapped = false;
	}
	if (!swapped) {
		await render(router, match, container);
	}
	router._currentMatch = match;
}

function shouldFetchData(router: RouterInstance, match: RouteMatch): boolean {
	// Use findPageNodeOrFailed: on lazy/chunked routes the page component is
	// wired only after its chunk finishes loading, but the route node exists
	// from the start (via _pageName). Requiring an already-loaded `.page`
	// (findPageNode) makes shouldFetchData return false for a first visit to a
	// chunked route — fetchData runs before the chunk resolves — silently
	// dropping the X-Vesk-Data fetch for that visit.
	const pageNode = findPageNodeOrFailed(match);
	if (!pageNode) return false;
	const pathname = match.pathname || window.location.pathname;
	if ((pageNode._dataPath as string | undefined) !== pathname) return true;
	const ttl = (router._routeDataCache as number | undefined) ?? 0;
	if (ttl <= 0) return true;
	const fetchedAt = (pageNode._dataFetchedAt as number | undefined) ?? 0;
	return Date.now() - fetchedAt >= ttl;
}

function hasRealPageData(data: RouteDataResult): boolean {
	if (data.offline || data.notFound || data.redirect || data.error) return true;
	// Any `head` field (even empty) means head reconciliation must run — an
	// empty head clears the previous route's page-owned tags.
	if (typeof data.head === 'string') return true;
	const props = data.props as Record<string, unknown> | undefined;
	if (!props) return false;
	return Object.keys(props).some(k => k !== 'params');
}

function storePrefetchedData(match: RouteMatch, data: RouteDataResult): void {
	if (!data || data.notFound || data.redirect) return;
	const pathname = match.pathname || window.location.pathname;
	const pageNode = findPageNodeOrFailed(match);
	if (pageNode && data.props) {
		pageNode.props = data.props;
		pageNode._dataPath = pathname;
		pageNode._dataFetchedAt = Date.now();
	}
	if (data.head && pageNode) pageNode._head = data.head;
}

const PAGE_START_MARKER = 'vesk:page';
const PAGE_END_MARKER = '/vesk:page';

function wrapPageContent(result: Node | string | undefined): Node {
	const frag = document.createDocumentFragment();
	frag.appendChild(document.createComment(PAGE_START_MARKER));
	if (result && typeof result === 'object' && (result as Node).nodeType) {
		frag.appendChild(result as Node);
	} else if (typeof result === 'string') {
		frag.appendChild(document.createTextNode(result));
	}
	frag.appendChild(document.createComment(PAGE_END_MARKER));
	return frag;
}

async function renderPageOnly(router: RouterInstance, match: RouteMatch): Promise<Node | string | undefined> {
	const pageNode = findPageNodeOrFailed(match);
	if (!pageNode || !pageNode.page) return undefined;
	const tempRoot = document.createDocumentFragment();
	const walker = createHydrateWalker(tempRoot as unknown as HTMLElement, []);
	const pageProps = { params: match.params, ...(pageNode.props as Record<string, unknown>) };
	const result = await runInBlockWindow(() => pageNode!.page!(pageProps, new Map(), walker) as Node | string | undefined);
	if (result && pageNode._pageName && router.__componentInstances) {
		const list = router.__componentInstances.get(pageNode._pageName as string);
		const rootEl = firstElementChildOf(result as Node);
		if (list && list.length > 0 && rootEl) list[list.length - 1].root = rootEl;
	}
	return result;
}

/**
 * Runs a render call with an active root block that stays active across
 * `await` suspensions. Async components suspend at `await useFetch(...)` and
 * resume in a microtask continuation; without a persistent active block every
 * `track()`/`effect()` created after the await would be orphaned (a null owner
 * block) and its updates silently dropped by `schedule_update`.
 *
 * Fully synchronous renders return synchronously (so `navigate()` keeps its
 * synchronous behavior for plain pages); only thenable results suspend.
 */
function runInBlockWindow<T>(fn: () => T): T | Promise<T> {
	const previous = scope();
	const block = root(() => {});
	set_active_block(block);
	let result: T;
	try {
		result = fn();
	} catch (error) {
		set_active_block(previous);
		throw error;
	}
	if (result && typeof (result as { then?: unknown }).then === 'function') {
		return (result as unknown as Promise<T>).then(
			(value) => { set_active_block(previous); return value; },
			(error) => { set_active_block(previous); throw error; },
		);
	}
	set_active_block(previous);
	return result;
}

function replacePageContent(container: HTMLElement, newContent: Node | string | undefined): boolean {
	if (newContent === undefined || newContent === null) return false;
	let start: Node | null = null;
	let end: Node | null = null;
	const walker = document.createTreeWalker(container, NodeFilter.SHOW_COMMENT);
	while (walker.nextNode()) {
		const n = walker.currentNode;
		if (!start && n.nodeValue === PAGE_START_MARKER) start = n;
		else if (start && n.nodeValue === PAGE_END_MARKER) { end = n; break; }
	}
	if (!start || !end || !end.parentNode) return false;
	let cur = start.nextSibling;
	while (cur && cur !== end) {
		const next = cur.nextSibling;
		cur.remove();
		cur = next;
	}
	if (typeof newContent === 'string') {
		end.parentNode.insertBefore(document.createTextNode(newContent), end);
	} else {
		end.parentNode.insertBefore(newContent, end);
	}
	return true;
}

/** Extracts the first element child from a Node (Element or DocumentFragment). */
function firstElementChildOf(node: Node): Element | null {
	if (node.nodeType === 1) return node as Element;
	if (node.nodeType === 11) {
		// DocumentFragment: return first element child
		for (let i = 0; i < (node as DocumentFragment).childNodes.length; i++) {
			const child = (node as DocumentFragment).childNodes[i];
			if (child.nodeType === 1) return child as Element;
		}
	}
	return null;
}

function storePageInstance(router: RouterInstance, pageNode: RouteNode, pageProps: Record<string, unknown>, result: unknown): void {
	if (!router || !pageNode._pageName || !result) return;
	const rootEl = firstElementChildOf(result as Node);
	if (!rootEl) return;
	if (!router.__componentInstances) router.__componentInstances = new Map();
	const name = pageNode._pageName as string;
	if (!router.__componentInstances.has(name)) router.__componentInstances.set(name, []);
	router.__componentInstances.get(name)!.push({ root: rootEl, props: pageProps as Record<string, unknown>, node: pageNode, type: 'page' });
}

function storeLayoutInstance(router: RouterInstance, node: RouteNode, layoutProps: Record<string, unknown>, result: unknown): void {
	if (!router || !node._layoutName || !result) return;
	const rootEl = firstElementChildOf(result as Node);
	if (!rootEl) return;
	if (!router.__componentInstances) router.__componentInstances = new Map();
	const name = node._layoutName as string;
	if (!router.__componentInstances.has(name)) router.__componentInstances.set(name, []);
	router.__componentInstances.get(name)!.push({ root: rootEl, props: layoutProps as Record<string, unknown>, node, type: 'layout' });
}

function renderMatch(router: RouterInstance, match: RouteMatch, container: HTMLElement, navToken?: number): void | Promise<void> {
	const chain = match.matchChain;
	const paramValues = match.params;

	let pageNode: RouteNode | null = findPageNodeOrFailed(match);

	const mountNotFound = (nfDom: unknown): void => {
		if (!navIsCurrent(router, navToken)) return;
		if (nfDom && typeof nfDom === 'object' && (nfDom as Node).nodeType) {
			if (container.replaceChildren) container.replaceChildren(nfDom as Node);
			else { container.innerHTML = ''; container.appendChild(nfDom as Node); }
		} else if (typeof nfDom === 'string') {
			container.innerHTML = nfDom;
		}
	};

	if (!pageNode) {
		const notFoundFn = findNotFoundComponent(chain as Record<string, unknown>[]);
		if (notFoundFn) {
			applyHead('');
			const tempRoot = document.createDocumentFragment();
			const walker = createHydrateWalker(tempRoot as unknown as HTMLElement, []);
			const nfProps = { params: paramValues, url: match.pathname || window.location.pathname };
			const nfDom = runInBlockWindow(() => notFoundFn(nfProps, new Map(), walker));
			if (nfDom && typeof (nfDom as { then?: unknown }).then === 'function') {
				return (nfDom as Promise<unknown>).then(mountNotFound);
			}
			mountNotFound(nfDom);
			return;
		}
		if (container.replaceChildren) {
			container.replaceChildren();
		} else {
			container.innerHTML = '';
		}
		container.innerHTML = defaultErrorHtml(404, 'Not Found');
		return;
	}

	// The route matched and has a page name, but its component chunk failed
	// to load or compile (or its component ref is still an unwired name).
	// While offline that is a connectivity problem, not a broken route —
	// show the offline experience instead of an error page. The connectivity
	// probe only runs when a chunk actually failed or the browser reports
	// offline, so ordinary lazy-loading never pays for it.
	if (pageNode._pageName && (!pageNode.page || typeof pageNode.page === 'string')) {
		const suspectOffline = failedChunks.has(pageNode._chunk as string)
			|| (typeof navigator !== 'undefined' && !!navigator && navigator.onLine === false);
		navDebug('unresolved page guard', String(pageNode._pageName), 'suspect=', String(suspectOffline));
		if (!suspectOffline) {
			const chunkErr0 = chunkErrorForNode(pageNode);
			return renderErrorPage(
				router,
				match,
				container,
				chunkErr0 || new Error(`Component "${pageNode._pageName}" is unavailable`),
				navToken,
			);
		}
		return looksOffline().then((offline) => {
			if (!navIsCurrent(router, navToken)) return;
			if (offline) return renderOfflinePage(router, match, container, navToken);
			const chunkErr = chunkErrorForNode(pageNode);
			return renderErrorPage(
				router,
				match,
				container,
				chunkErr || new Error(`Component "${pageNode._pageName}" is unavailable`),
				navToken,
			);
		});
	}

	const layoutNodes = chain.filter(n => n.layout);
	const tempRoot = document.createDocumentFragment();
	const clientWalker = createHydrateWalker(tempRoot as unknown as HTMLElement, []);

	// Renders the layout+page chain. Returns the DOM node synchronously when
	// every component is synchronous; returns a Promise when any component
	// suspends (async page / `await useFetch`). Sync throws propagate to the
	// caller so `navigate()` keeps throwing synchronously for plain pages.
	function renderLayoutChain(index: number): unknown {
		return renderLayoutWith(index, pageStep);
	}

	// Renders the chain of `layoutNodes` from `index` down, calling `renderPage`
	// at the innermost step. The real page step and the error step (see
	// `renderErrorInLayout`) both go through here so an error page keeps the
	// layout/nav instead of replacing the whole container.
	function renderLayoutWith(index: number, renderPage: () => unknown): unknown {
		if (index >= layoutNodes.length) {
			return renderPage();
		}
		const node = layoutNodes[index]!;
		const childDom = renderLayoutWith(index + 1, renderPage);
		if (childDom && typeof (childDom as { then?: unknown }).then === 'function') {
			return (childDom as Promise<unknown>).then((resolved) => {
				const layoutProps = { children: resolved, params: paramValues };
				const result = node.layout!(layoutProps, new Map(), clientWalker) as unknown;
				if (result && typeof (result as { then?: unknown }).then === 'function') {
					return (result as Promise<unknown>).then((res) => {
						storeLayoutInstance(router, node, layoutProps, res);
						return res;
					});
				}
				storeLayoutInstance(router, node, layoutProps, result);
				return result;
			});
		}
		const layoutProps = { children: childDom, params: paramValues };
		const result = node.layout!(layoutProps, new Map(), clientWalker) as unknown;
		if (result && typeof (result as { then?: unknown }).then === 'function') {
			return (result as Promise<unknown>).then((res) => {
				storeLayoutInstance(router, node, layoutProps, res);
				return res;
			});
		}
		storeLayoutInstance(router, node, layoutProps, result);
		return result;
	}

	// The real page step: sets router state and invokes the page component.
	const pageStep = (): unknown => {
		set(_state.params, paramValues);
		set(_state.path, match.pathname || window.location.pathname);
		{
			const s = window.location.search || '';
			set(_state.search, s.startsWith('?') ? s.slice(1) : s);
		}
		const pageProps = { params: paramValues, ...(pageNode!.props as Record<string, unknown>) };
		const result = pageNode!.page!(pageProps, new Map(), clientWalker) as unknown;
		if (result && typeof (result as { then?: unknown }).then === 'function') {
			return (result as Promise<unknown>).then((res) => {
				storePageInstance(router, pageNode!, pageProps, res);
				return wrapPageContent(res as Node | string | undefined);
			});
		}
		storePageInstance(router, pageNode!, pageProps, result);
		return wrapPageContent(result as Node | string | undefined);
	};

	// Renders the route's error component inside the layout chain so the error
	// page keeps the site nav. Throws when no error component exists.
	function renderErrorInLayout(error: unknown): unknown {
		const errorFn = resolveBoundaryHydrator(router, chain, 'error') || findErrorComponent(chain as Record<string, unknown>[]);
		if (!errorFn) throw error;
		const retry = () => {
			if (router && router.navigate) {
				router.navigate(routeFromLocation(hashModeOf(router)), { replace: true });
			}
		};
		const errorProps = { error, retry, params: paramValues, statusCode: (error as Error & { statusCode?: number })?.statusCode ?? 500, stack: error instanceof Error ? error.stack : String(error), url: typeof window !== 'undefined' ? routeFromLocation(hashModeOf(router)) : '', offline: (error as Error & { offline?: boolean })?.offline === true, networkState: getNetworkState() };
		return runInBlockWindow(() => renderLayoutWith(0, () => {
			const result = errorFn(errorProps, new Map(), clientWalker) as unknown;
			if (result && typeof (result as { then?: unknown }).then === 'function') {
				return (result as Promise<unknown>).then((res) => wrapPageContent(res as Node | string | undefined));
			}
			return wrapPageContent(result as Node | string | undefined);
		}));
	}

	// Renders the error component into the container directly (used only when
	// re-rendering through the layout also throws, e.g. the layout is the
	// component that failed).
	function mountStandaloneError(error: unknown): void {
		const errorFn = resolveBoundaryHydrator(router, chain, 'error') || findErrorComponent(chain as Record<string, unknown>[]);
		if (!errorFn) throw error;
		const retry = () => {
			if (router && router.navigate) {
				router.navigate(routeFromLocation(hashModeOf(router)), { replace: true });
			}
		};
		const errorProps = { error, retry, params: paramValues, statusCode: (error as Error & { statusCode?: number })?.statusCode ?? 500, stack: error instanceof Error ? error.stack : String(error), url: typeof window !== 'undefined' ? routeFromLocation(hashModeOf(router)) : '', offline: (error as Error & { offline?: boolean })?.offline === true, networkState: getNetworkState() };
		const errDom = runInBlockWindow(() => errorFn(errorProps, new Map(), clientWalker));
		if (errDom && typeof (errDom as { then?: unknown }).then === 'function') {
			(errDom as Promise<unknown>).then(mountDom);
		} else {
			mountDom(errDom);
		}
	}


	const mountDom = (dom: unknown): void => {
		// Staleness guard: a suspended (async) page whose render resolves after
		// a NEWER navigation must not clobber the newer page's DOM. The file
		// router stamps the container with the latest nav token per navigation.
		if (
			navToken !== undefined &&
			(container as HTMLElement & { __veskMountToken?: number }).__veskMountToken !== navToken
		) {
			return;
		}
		if (dom && typeof dom === 'object' && (dom as Node).nodeType) {
			if (container.replaceChildren) container.replaceChildren(dom as Node);
			else { container.innerHTML = ''; container.appendChild(dom as Node); }
		} else if (typeof dom === 'string') {
			container.innerHTML = dom;
		}
	};

	let rootDom: unknown;
	try {
		rootDom = runInBlockWindow(() => renderLayoutChain(0));
	} catch (error: unknown) {
		if (error instanceof NotFoundError) {
			if (typeof console !== 'undefined') console.error('[vesk-debug] NotFoundError in renderLayoutChain:', error);
			return renderNotFound(router, match, container, navToken);
		}
		let errDom: unknown;
		try {
			errDom = renderErrorInLayout(error);
		} catch (err2: unknown) {
			mountStandaloneError(err2);
			return;
		}
		if (errDom && typeof (errDom as { then?: unknown }).then === 'function') {
			return (errDom as Promise<unknown>).then(mountDom, (e: unknown) => { mountStandaloneError(e); });
		}
		mountDom(errDom);
		return;
	}
	if (rootDom && typeof (rootDom as { then?: unknown }).then === 'function') {
		return (rootDom as Promise<unknown>).then(
			(resolved) => { mountDom(resolved); },
			(error: unknown) => {
				if (error instanceof NotFoundError) {
					return renderNotFound(router, match, container, navToken);
				}
				return Promise.resolve(renderErrorInLayout(error)).then(
					mountDom,
					(e: unknown) => { mountStandaloneError(e); },
				);
			},
		);
	}
	mountDom(rootDom);
}

// Constructs the error object used when the server already rendered an error
// page for this route (the DOM carries the `vesk-ssr-error` marker). The
// marker optionally carries the URI-encoded server error message so the
// client-side error boundary can render the real reason instead of a generic
// one.
function makeSsrError(message?: string): Error {
	const e = new Error(message || 'Internal Server Error');
	(e as Error & { statusCode?: number }).statusCode = 500;
	return e;
}

// Client-side render of the route's error component (used after a hydration
// failure or when the SSR output is already an error page). The error
// component renders in place of the page inside the layout chain so the error
// page keeps the site nav.
function clearOfflineFlag(router: RouterInstance, container?: HTMLElement): void {
	(router as RouterInstance & { _showingOffline?: boolean })._showingOffline = false;
	if (container) (container as HTMLElement & { __veskNetworkUI?: boolean }).__veskNetworkUI = false;
}

async function renderErrorPage(
	router: RouterInstance,
	match: RouteMatch,
	container: HTMLElement,
	error: unknown,
	navToken?: number,
): Promise<void> {
	// Staleness guard: this render can be awaited across microtasks (layout /
	// error components may suspend). When the caller supplies the navigation
	// token it started under, abort the paint if a newer navigation landed
	// meanwhile — otherwise the late error DOM clobbers the newer page while
	// the URL already points at it ("URL changes but the component stays").
	const stale = () => navToken !== undefined && (router._navToken || 0) !== navToken;
	clearOfflineFlag(router, container);
	applyHead('');
	const chain = match.matchChain;
	const paramValues = match.params;
	const errorFn = resolveBoundaryHydrator(router, chain, 'error') || findErrorComponent(chain as Record<string, unknown>[]);
	if (!errorFn) {
		if (stale()) return;
		if (container.replaceChildren) container.replaceChildren();
		else container.innerHTML = '';
		container.innerHTML = defaultErrorHtml(500, 'Internal Server Error');
		return;
	}
	const layoutNodes = chain.filter(n => n.layout);
	const tempRoot = document.createDocumentFragment();
	const walker = createHydrateWalker(tempRoot as unknown as HTMLElement, []);
	const retry = () => {
		if (router && router.navigate) {
			router.navigate(routeFromLocation(hashModeOf(router)), { replace: true });
		}
	};
	const errorProps = { error, retry, params: paramValues, statusCode: (error as Error & { statusCode?: number })?.statusCode ?? 500, stack: error instanceof Error ? error.stack : String(error), url: typeof window !== 'undefined' ? routeFromLocation(hashModeOf(router)) : '', offline: (error as Error & { offline?: boolean })?.offline === true, networkState: getNetworkState() };

	const renderErrorChain = (index: number): unknown => {
		if (index >= layoutNodes.length) {
			const result = errorFn(errorProps, new Map(), walker) as unknown;
			if (result && typeof (result as { then?: unknown }).then === 'function') {
				return (result as Promise<unknown>).then((res) => wrapPageContent(res as Node | string | undefined));
			}
			return wrapPageContent(result as Node | string | undefined);
		}
		const node = layoutNodes[index]!;
		const childDom = renderErrorChain(index + 1);
		if (childDom && typeof (childDom as { then?: unknown }).then === 'function') {
			return (childDom as Promise<unknown>).then((resolved) => {
				const layoutProps = { children: resolved, params: paramValues };
				const result = node.layout!(layoutProps, new Map(), walker) as unknown;
				if (result && typeof (result as { then?: unknown }).then === 'function') {
					return (result as Promise<unknown>).then((res) => res);
				}
				return result;
			});
		}
		const layoutProps = { children: childDom, params: paramValues };
		const result = node.layout!(layoutProps, new Map(), walker) as unknown;
		if (result && typeof (result as { then?: unknown }).then === 'function') {
			return (result as Promise<unknown>).then((res) => res);
		}
		return result;
	};

	const dom = await runInBlockWindow(() => renderErrorChain(0));
	if (stale()) return;
	if (dom && typeof dom === 'object' && (dom as Node).nodeType) {
		if (container.replaceChildren) container.replaceChildren(dom as Node);
		else { container.innerHTML = ''; container.appendChild(dom as Node); }
	} else if (typeof dom === 'string') {
		container.innerHTML = dom;
	}
}

type HydrationTracker = {
	__vesk_hydrated?: boolean;
	__vesk_hydration_promise?: Promise<void> | null;
};

function hydrationTracker(): HydrationTracker {
	return globalThis as HydrationTracker;
}

function markHydrationSettled(): void {
	const g = hydrationTracker();
	g.__vesk_hydrated = true;
	g.__vesk_hydration_promise = null;
}

/**
 * Marks the initial-hydration lifecycle on `globalThis.__vesk_hydrated`.
 * `window.__vesk_router` is assigned before the layout/page hydration runs, and
 * claiming a large layout chain can take seconds on low-end devices — so tools
 * (e2e harnesses, boot scripts) that need "handlers are attached and the SSR
 * DOM is claimed" must wait for this flag, not the router. Set false while the
 * hydration promise is in flight, true once it settles (resolved or rejected —
 * the error path still renders an interactive error component).
 */
function trackHydration(promise: Promise<void>): Promise<void> {
	const g = hydrationTracker();
	g.__vesk_hydrated = false;
	const tracked = promise.then(
		() => { if (g.__vesk_hydration_promise === tracked) markHydrationSettled(); },
		() => { if (g.__vesk_hydration_promise === tracked) markHydrationSettled(); },
	);
	g.__vesk_hydration_promise = tracked;
	return tracked;
}

function whenHydrationSettled(run: () => Promise<void> | void): Promise<void> | void {
	const g = hydrationTracker();
	if (g.__vesk_hydrated !== false || !g.__vesk_hydration_promise) return run();
	const pending = g.__vesk_hydration_promise;
	return pending.then(run, run);
}

function navIsCurrent(router: RouterInstance, navToken?: number): boolean {
	return navToken === undefined || (router._navToken || 0) === navToken;
}

async function hydrateInitial(
	router: RouterInstance,
	match: RouteMatch,
	container: HTMLElement,
	strategy: string,
): Promise<void> {
	// Token at hydration start (usually 0 — before any client navigation).
	// Every container paint below passes it to its async renderer so a
	// navigation that happens mid-hydration (slow first paint, heavy SSR
	// error render) is not clobbered when the hydration render finally
	// resolves.
	const hydrationNavToken = router._navToken || 0;
	const chain = match.matchChain;
	const paramValues = match.params;

	let pageNode: RouteNode | null = findPageNodeOrFailed(match);
	if (!pageNode) {
		const notFoundFn = await resolveNotFoundComponent(router, chain);
		if (!navIsCurrent(router, hydrationNavToken)) return;
		if (notFoundFn) {
			const nfProps = { params: paramValues, url: match.pathname || window.location.pathname };
			const walker2 = createHydrateWalker(container);
			// The plain component builds a detached tree; only the hydrate
			// variant claims the SSR boundary and attaches <Link> handlers.
			const boundaryFn = resolveBoundaryHydrator(router, chain, 'notFound') || notFoundFn;
			root(() => {
				boundaryFn(nfProps, new Map(), walker2);
			});
			return;
		}
		// Keep server markup when the boundary chunk could not resolve; wiping
		// it produces the blank 404 that looks like hydration never ran.
		if (!container.firstChild) container.innerHTML = defaultErrorHtml(404, 'Not Found');
		return;
	}

	// When SSR rendered an error page for this route (the page component threw
	// on the server) the DOM holds error-component markup, not page markup.
	// Rendering the error component client-side instead of hydrating the page
	// against mismatched markers keeps the initial load from exploding.
	const ssrErrorMarker = ((): string | null => {
		// The adapter prepends the marker to the rendered body, which lands it
		// BEFORE #root in the final document. Scanning only `container` missed
		// it, so the SSR error boundary was never re-rendered and its <Link>
		// handlers were never attached. Cover both scopes and consume the
		// marker so a later re-hydration cannot replay a stale 500.
		const scopes: Node[] = [container];
		if (document.body && document.body !== container) scopes.push(document.body);
		for (const scope of scopes) {
			const walker = document.createTreeWalker(scope, NodeFilter.SHOW_COMMENT);
			while (walker.nextNode()) {
				const comment = walker.currentNode as Comment;
				const v = comment.nodeValue;
				if (v && v.startsWith('vesk-ssr-error')) {
					comment.parentNode?.removeChild(comment);
					return v.slice('vesk-ssr-error'.length);
				}
			}
		}
		return null;
	})();
	set(_state.params, paramValues);
	set(_state.path, match.pathname || window.location.pathname);
	{
		const s = window.location.search || '';
		set(_state.search, s.startsWith('?') ? s.slice(1) : s);
	}
	if (ssrErrorMarker !== null) {
		let message = 'Internal Server Error';
		if (ssrErrorMarker.startsWith(':')) {
			try {
				message = decodeURIComponent(ssrErrorMarker.slice(1));
			} catch {
				// malformed payload — keep the generic message
			}
		}
		await renderErrorPage(router, match, container, makeSsrError(message), hydrationNavToken);
		return;
	}

	const layoutNodes = chain.filter(n => n.layout);

	if ((globalThis as { __vesk_hydrate_debug?: boolean }).__vesk_hydrate_debug) {
		// eslint-disable-next-line no-console
		console.error('[hyd-dbg] hydrateInitial', {
			pageName: pageNode._pageName,
			pageType: typeof pageNode.page,
			layoutNames: layoutNodes.map(n => n._layoutName),
			hydratorKeys: router.__hydrators ? Object.keys(router.__hydrators) : null,
			containerKids: container.children.length,
		});
	}

	const hydrators = router.__hydrators;
	if (!pageNode.page && !(hydrators && pageNode._pageName && hydrators[pageNode._pageName as string])) {
		// The route's component chunk failed to load or compile. While
		// offline that is a connectivity problem — show the offline
		// experience; otherwise render the error boundary for this route.
		if (await looksOffline()) {
			if (!navIsCurrent(router, hydrationNavToken)) return;
			await renderOfflinePage(router, match, container, hydrationNavToken);
			return;
		}
		const chunkErr = chunkErrorForNode(pageNode);
		await renderErrorPage(
			router,
			match,
			container,
			chunkErr || new Error(`Component "${pageNode._pageName}" is unavailable`),
			hydrationNavToken,
		);
		return;
	}

	const hydPage: (props: Record<string, unknown>, registry: Map<string, unknown>, walker: HydrateWalker) => unknown = hydrators && pageNode._pageName
		? (hydrators[pageNode._pageName as string] || pageNode.page)! as (props: Record<string, unknown>, registry: Map<string, unknown>, walker: HydrateWalker) => unknown
		: pageNode.page! as (props: Record<string, unknown>, registry: Map<string, unknown>, walker: HydrateWalker) => unknown;
	const hydLayouts = layoutNodes.map(n => {
		if (hydrators && n._layoutName) {
			return hydrators[n._layoutName as string] || n.layout;
		}
		return n.layout;
	});

	try {
		if (layoutNodes.length === 0) {
			const pageProps = { params: paramValues, ...(pageNode!.props as Record<string, unknown>) };
			if (!strategy || strategy === 'full') {
				const walker = createHydrateWalker(container);
				setIsHydrating(true);
				await runInBlockWindow(() => {
					const result = hydPage(pageProps, new Map(), walker);
					storePageInstance(router, pageNode!, pageProps, result);
				});
				setIsHydrating(false);
			} else if (strategy === 'viewport') {
				root(() => { hydrateViewport(container, hydPage, pageProps); });
			} else if (strategy === 'idle') {
				root(() => { hydrateIdle(container, hydPage, pageProps); });
			} else if (strategy === 'interaction') {
				root(() => { hydrateOnInteraction(container, hydPage, pageProps); });
			}
			return;
		}

		setIsHydrating(true);

		// Keep the hydration chain synchronous so every track()/effect() created by
		// the layout and page hydrators runs inside the active block below. Unlike a
		// bare root() block, runInBlockWindow keeps that block active across `await`
		// suspensions, so an async page resuming from `await useFetch(...)` still
		// attaches its track()/effect() blocks to the root instead of orphaning them
		// (orphaned effects never flush — async pages would hydrate with empty lists).
		//
		// renderLayoutChain(i) returns a hydrator FUNCTION rather than rendering
		// eagerly. The layout/page chain must CLAIM SSR markers in DOM order —
		// outermost layout first, then each inner layout, then the page — but the
		// DOM wrapping happens inside-out. Returning a function defers each inner
		// layout's claim until its enclosing layout's `{children}` slot invokes it,
		// so claims run outermost→innermost (matching document order) while the
		// outer layout still wraps the inner result. Rendering a layout eagerly (as
		// a plain call) would claim the OUTER markers with the INNER component and
		// cascade a marker-count mismatch across the whole `#root`, wiping the SSR
		// content through the error/fallback path.
		function renderLayoutChain(index: number): (walker: HydrateWalker) => unknown {
			if (index >= layoutNodes.length) {
				return (subWalker: HydrateWalker) => {
					if (!strategy || strategy === 'full') {
						const pageProps = { params: paramValues, ...(pageNode!.props as Record<string, unknown>) };
						const result = hydPage(pageProps, new Map(), subWalker);
						storePageInstance(router, pageNode!, pageProps, result);
						return result;
					} else if (strategy === 'viewport') {
						hydrateViewport(subWalker.root!, hydPage, { params: paramValues, ...(pageNode!.props as Record<string, unknown>) });
					} else if (strategy === 'idle') {
						hydrateIdle(subWalker.root!, hydPage, { params: paramValues, ...(pageNode!.props as Record<string, unknown>) });
					} else if (strategy === 'interaction') {
						hydrateOnInteraction(subWalker.root!, hydPage, { params: paramValues, ...(pageNode!.props as Record<string, unknown>) });
					}
					return undefined;
				};
			}
			const node = layoutNodes[index]!;
			const hydLayout = hydLayouts[index]!;
			const childHydrator = renderLayoutChain(index + 1);
			return (walker: HydrateWalker) => {
				const layoutProps = { children: childHydrator, params: paramValues };
				if ((globalThis as { __vesk_hydrate_debug?: boolean }).__vesk_hydrate_debug && index === 0) {
					// eslint-disable-next-line no-console
					console.error('[hyd-dbg] invoking outer layout', node._layoutName, typeof hydLayout, 'pageChild=', typeof childHydrator);
				}
				const result = hydLayout(layoutProps, new Map(), walker);
				storeLayoutInstance(router, node, layoutProps, result);
				return result;
			};
		}

		const walker = createHydrateWalker(container);
		await runInBlockWindow(() => renderLayoutChain(0)(walker));
		// Strict slot audit: with boundary-delimited slot walkers, any marker
		// surviving inside a slot region (or an unbalanced boundary pair) is a
		// page/layout divergence — the duplication surface. Deferred strategies
		// hydrate the slot later by design, so only the full strategy audits.
		if (!strategy || strategy === 'full') {
			try {
				auditLayoutSlots(container);
			} catch {
				// Audit must never break rendering.
			}
		}
		setIsHydrating(false);
	} catch (error: unknown) {
		setIsHydrating(false);
		if (!navIsCurrent(router, hydrationNavToken)) return;
		if ((globalThis as { __vesk_hydrate_debug?: boolean }).__vesk_hydrate_debug) {
			// eslint-disable-next-line no-console
			console.error('[hyd-dbg] hydrateInitial FAILED:', error);
			if (error instanceof Error && error.stack) {
				// eslint-disable-next-line no-console
				console.error('[hyd-dbg] hydrateInitial stack:', error.stack.split('\n').slice(0, 12).join('\n'));
			}
		}
		// Hydration failed — most often the page component throwing on the
		// client after a clean SSR. Re-render through renderMatch so the error
		// component replaces just the page slot and the layout/nav survives.
		if (error instanceof NotFoundError) {
			if (typeof console !== 'undefined') console.error('[vesk-debug] NotFoundError during hydration:', error);
			await renderNotFound(router, match, container, hydrationNavToken);
			return;
		}
		try {
			(container as HTMLElement & { __veskMountToken?: number }).__veskMountToken = hydrationNavToken;
			await renderMatch(router, match, container, hydrationNavToken);
		} catch (err2: unknown) {
			await renderErrorPage(router, match, container, err2, hydrationNavToken);
		}
	}
}

/** True when a router was created with `hash: true` (route lives in the URL fragment). */
function hashModeOf(r: { _hashMode?: boolean } | null | undefined): boolean {
	return !!r && r._hashMode === true;
}

/** Returns the current route path from the browser location, honoring the mode. */
function routeFromLocation(mode: boolean): string {
	if (mode) {
		const h = typeof window !== 'undefined' ? window.location.hash : '';
		// Only `#/path` is a route in hash mode; plain `#anchor` in-page
		// links are never treated as routes.
		if (h.length > 1 && h[1] === '/') return h.slice(1);
		return '/';
	}
	return window.location.pathname + window.location.search;
}

/** Current route used as a scroll-position / navigation key (mode aware). */
function routeKey(mode: boolean): string {
	return (get(_state.path) as string) || routeFromLocation(mode);
}

function scrollToHash(): void {
	// In hash mode the fragment IS the route — never treat it as an in-page
	// anchor target.
	const r = getCurrentRouter();
	if (hashModeOf(r)) return;
	const h = typeof window !== 'undefined' ? window.location.hash : '';
	if (!h || h === '#') return;
	const id = h.slice(1);
	setTimeout(() => {
		try {
			const el = document.getElementById(id);
			if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ behavior: 'smooth', block: 'start' });
		} catch { /* element may not exist */ }
	}, 80);
}

type GuardDecision = false | string | void | Promise<false | string | void>;
type GuardFn = (to: string, from: string) => false | string | void | Promise<false | string | void>;

/**
 * Resolve the mount container. A response without the app shell (bare error
 * page, auth redirect served without the layout) leaves #root missing; the
 * old `getElementById('root')!` assertion crashed the router on its first
 * DOM access with a cryptic "reading 'children' of null". Create the mount
 * point instead so the router can render (usually the route's error/not-found
 * boundary or a client-side page) and say why in the console.
 */
function resolveRootContainer(explicit?: HTMLElement | null): HTMLElement {
	if (explicit) return explicit;
	const existing = typeof document !== 'undefined' ? document.getElementById('root') : null;
	if (existing) return existing as HTMLElement;
	if (typeof document === 'undefined' || !document.body) {
		throw new Error('Vesk router: no #root container and no document.body to create one in.');
	}
	console.error(
		'[vesk] no #root container in this page — the response has no app shell '
		+ '(commonly a server error page or an auth redirect served without the layout). '
		+ 'A #root mount point was created so client rendering can continue.',
	);
	const created = document.createElement('div');
	created.id = 'root';
	document.body.appendChild(created);
	return created;
}

export function createRouter(
	routes: RouteNode[] | Record<string, Function>,
	options: RouterOptions = {},
): RouterInstance {
	const container = resolveRootContainer(options.container);
	const prefetch = options.prefetch !== false;
	const hydrateStrategy = options.hydrate || 'full';

	const routeTree = Array.isArray(routes) ? routes as RouteNode[] : buildTreeFromMap(routes as Record<string, Function>, options);
	const hashMode = options.hash === true;

	const router: RouterInstance = {
		routeTree,
		container,
		_currentMatch: null,
		_outletPlaceholders: [],
		_currentSegments: null,
		_depth: 0,
		_routeDataCache: options.routeDataCache ?? 0,
		_offlineUI: (options.offline ?? null) as OfflineEntry | null,
		_beforeGuards: [],
		_viewTransitions: options.viewTransitions === true,
		_hashMode: hashMode,

		beforeEach(fn: GuardFn): () => void {
			(this._beforeGuards as GuardFn[]).push(fn);
			let active = true;
			return () => {
				if (!active) return;
				active = false;
				const guards = this._beforeGuards as GuardFn[];
				const i = guards.indexOf(fn);
				if (i > -1) guards.splice(i, 1);
			};
		},

		_runGuards(to: string): false | string | void | Promise<false | string | void> {
			const from = (get(_state.path) as string) || window.location.pathname;
			for (const g of (this._beforeGuards as GuardFn[]) ?? []) {
				const d = g(to, from);
				if (d instanceof Promise) {
					return d.then((r) => {
						if (r === false || typeof r === 'string') return r;
					});
				}
				if (d === false || typeof d === 'string') return d;
			}
		},

		go(n: number) {
			window.history.go(n);
		},

		get route() {
			const m = this._currentMatch as RouteMatch | null;
			if (!m) return null;
			const chain = m.matchChain ?? [];
			const deepest = chain[chain.length - 1] as RouteNode | undefined;
			return {
				pathname: m.pathname || '',
				params: m.params,
				pattern: deepest?.fullPath || '/',
			};
		},

		start() {
			setCurrentRouter(this);

			if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
				let _scrollTimer: ReturnType<typeof setTimeout> | null = null;
				window.addEventListener('scroll', () => {
					if (_scrollTimer) return;
					_scrollTimer = setTimeout(() => {
						if (window.scrollY !== undefined) {
							_scrollPositions.set(routeKey(hashMode), window.scrollY);
						}
						_scrollTimer = null;
					}, 100);
				}, { passive: true });
			}

			// Navigation policy: SPA navigation happens through <Link>/
			// <NavLink>/navigate() and opt-in plain anchors
			// `<a href="..." no-reload>`. Plain <a href> without `no-reload`
			// (or `data-no-reload`) always does native browser navigation.
			// `no-reload` anchors are intercepted via a delegated document
			// click listener that respects modifier keys, target="_blank",
			// download, external origins, hash/mailto/tel schemes.

			window.addEventListener('popstate', () => {
				const p = routeFromLocation(hashMode);
				// Browser order of popstate/hashchange differs by engine; if the
				// route is already current the sibling handler navigated first.
				if ((get(_state.path) as string) === p) return;
				setIsPopStateNavigation(true);
				this.navigate(p, { replace: true });
			});

			if (hashMode) {
				window.addEventListener('hashchange', () => {
					const p = routeFromLocation(true);
					// Back/forward fires popstate (and often hashchange). If the
					// route is already current, popstate handled it — skip the
					// duplicate navigation.
					if ((get(_state.path) as string) === p) return;
					setIsPopStateNavigation(true);
					this.navigate(p, { replace: true });
				});
			}

			document.addEventListener('click', (e) => {
				const target = e.target as Element | null;
				if (!target || target.nodeType !== 1) return;
				const anchor = (target as Element).closest('a[href]') as HTMLAnchorElement | null;
				if (!anchor) return;
				if (!anchor.hasAttribute('no-reload') && !anchor.hasAttribute('data-no-reload')) return;
				if ((e as MouseEvent).defaultPrevented) return;
				const me = e as MouseEvent;
				if (me.metaKey || me.ctrlKey || me.shiftKey || me.altKey || me.button !== 0) return;
				if (anchor.target === '_blank') return;
				if (anchor.hasAttribute('download')) return;
				if (anchor.getAttribute('rel') === 'external') return;
				const href = anchor.getAttribute('href');
				if (!href || href.startsWith('mailto:') || href.startsWith('tel:') || href.startsWith('javascript:')) return;
				// In hash mode `#/path` is a SPA route and gets intercepted;
				// plain `#anchor` in-page links always stay native.
				if (href.startsWith('#') && (!hashMode || !href.startsWith('#/'))) return;
				try {
					const url = new URL(href, window.location.origin);
					if (url.origin !== window.location.origin) return;
				} catch { return; }
				e.preventDefault();
				e.stopPropagation();
				this.navigate(href);
			});

			if (prefetch) {
				installLinkPrefetch((href) => warmRouteChunks(this.routeTree, href));
			}

			const path = routeFromLocation(hashMode);
			if (container.children.length > 0 && !hashMode) {
				const url = new URL(path, window.location.origin);
				const match = matchRoute(this.routeTree, url.pathname);
				if (match) {
					match.pathname = url.pathname;
					trackHydration(hydrateInitial(this, match, container, hydrateStrategy));
					this._currentMatch = match;
				} else {
					this.navigate(path, { replace: true });
					markHydrationSettled();
				}
			} else {
				this.navigate(path, { replace: true });
				markHydrationSettled();
			}

			return this;
		},

		navigate(path: string, opts = {}) {
			const self = this;
			return whenHydrationSettled(() => self.navigateNow(path, opts));
		},

		navigateNow(path: string, opts = {}) {
			const previousRoute = currentRouteValue();
			const mode = hashModeOf(this);
			const raw = mode && typeof path === 'string' && path.startsWith('#/') ? path.slice(1) : path;
			const url = new URL(raw, window.location.origin);
			const match = matchRoute(this.routeTree, url.pathname);

			if (!match) {
				window.location.href = path;
				return;
			}

			match.pathname = url.pathname;

			// Navigation guards (programmatic/Link navigations only).
			const self = this as RouterInstance;
			const guardResult = self._runGuards(url.pathname);
			const proceedNav = () => {
				// Never re-render, re-fetch, or push a duplicate history entry
				// when the target equals the live window location. This runs
				// AFTER guards so a beforeEach guard still executes (and can
				// redirect/block) on a same-URL navigation. Compare against the
				// live location (pushState/replaceState update it
				// synchronously), not the batched _state signal. `replace`
				// navigations (popstate, redirects) always proceed.
				if (!opts.replace) {
					const targetFull = (mode && typeof raw === 'string' && raw.startsWith('#/') ? '#' : '') + url.pathname + url.search;
					const currentFull = window.location.pathname + window.location.search + window.location.hash;
					if (targetFull === currentFull) return;
				}
				if (!_isPopStateNavigation) {
					_scrollPositions.set(routeKey(mode), window.scrollY);
				}

				const loadingFn = findLoadingComponent(match.matchChain as Record<string, unknown>[]);
				this._navToken = (this._navToken || 0) + 1;
				// Same deferred-hydration invalidation as the file-router path
				// below (Hydrate-Todo A3).
				bumpNavEpoch();
				const navToken = this._navToken;
				loadingStart();

				let firstRenderFailed = false;

				const updateUrl = () => {
					const fullPath = url.pathname + url.search;
					const target = mode ? (fullPath.startsWith('/') ? '#' + fullPath : '#' + fullPath) : fullPath;
					// Re-check the live location here, not just at navigate()
					// entry: an async middleware/guard chain defers this push, so
					// a second navigation started before the first one lands
					// would otherwise push the same URL twice.
					const liveFull = window.location.pathname + window.location.search + window.location.hash;
					if (!opts.replace && target === liveFull) {
						// already current — do not duplicate the history entry
					} else if (!opts.replace) {
						window.history.pushState({ path: url.pathname }, '', target);
					} else {
						window.history.replaceState({ path: url.pathname }, '', target);
					}
					set(_state.path, url.pathname);
					set(_state.search, url.search.startsWith('?') ? url.search.slice(1) : url.search);
				};

				const renderContent = () => {
					try {
						renderMatch(this, match!, this.container);
					} catch (e) {
						firstRenderFailed = true;
						throw e;
					}
					this._currentMatch = match!;
					clearOfflineFlag(this, container);
					handleScroll(url.pathname, opts.replace, opts.scrollBehavior);
				};

				const swapView = (fn: () => void | Promise<void>) => {
					const d = document as Document & { startViewTransition?: (cb: () => void | Promise<void>) => unknown };
					if ((this as RouterInstance)._viewTransitions && typeof d.startViewTransition === 'function') d.startViewTransition(fn);
					else fn();
				};

				const doRender = () => {
					updateUrl();
					swapView(() => renderContent());
					scrollToHash();
				};

				const fetchData = () => {
					if (firstRenderFailed) return;
					if (!shouldFetchData(this, match!)) { loadingFinish(); scrollToHash(); return; }
					getRouteData(url.pathname + url.search, 'nav' + navToken, previousRoute).then(async (data) => {
						if (navToken !== this._navToken) return;
					if (!data) { loadingFinish(); return; }
					if (data.redirect) {
						loadingFinish();
						this.navigate(data.redirect, { replace: true });
						return;
					}
					if (!hasRealPageData(data)) { loadingFinish(); scrollToHash(); return; }
					await swapView(() => applyRouteData(this, match!, data, this.container));
					scrollToHash();
					loadingFinish({ error: !!data.error });
				}).catch(() => loadingFinish({ error: true }));
				};

				if (loadingFn) {
					showLoadingInContainer(this.container, loadingFn, match.params);
					Promise.resolve().then(() => { try { doRender(); } finally { fetchData(); } });
				} else {
					try { doRender(); } finally { fetchData(); }
				}
			};

			// If guards return a Promise, chain the rest asynchronously.
			// If sync (the common case), the navigation completes synchronously,
			// preserving backward compatibility with callers that don't await.
			if (guardResult instanceof Promise) {
				return guardResult.then((decision) => {
					if (decision === false) return;
					if (typeof decision === 'string' && decision !== url.pathname && (self._guardDepth ?? 0) < 5) {
						self._guardDepth = (self._guardDepth ?? 0) + 1;
						// Reset only once the redirect chain settles. A
						// synchronous reset happens before an async guard's
						// nested navigate() runs, so the counter never
						// accumulated and the loop cap never engaged.
						const hop = self.navigate(decision, { replace: true });
						if (hop && typeof (hop as Promise<void>).then === 'function') {
							return (hop as Promise<void>).then(
								() => { self._guardDepth = 0; },
								() => { self._guardDepth = 0; },
							);
						}
						self._guardDepth = 0;
						return;
					}
					proceedNav();
				});
			}
			if (guardResult === false) return;
			if (typeof guardResult === 'string' && guardResult !== url.pathname && (self._guardDepth ?? 0) < 5) {
				self._guardDepth = (self._guardDepth ?? 0) + 1;
				try { self.navigate(guardResult, { replace: true }); }
				finally { self._guardDepth = 0; }
				return;
			}
			proceedNav();
		},

		prefetch(path: string) {
			const mode = hashModeOf(this);
			const raw = mode && typeof path === 'string' && path.startsWith('#/') ? path.slice(1) : path;
			const url = new URL(raw, window.location.origin);
			const match = matchRoute(this.routeTree, url.pathname);
			if (!match) return;
			match.pathname = url.pathname;
			this._prefetched = this._prefetched || new Map();
			this._prefetched.set(url.pathname, match);
			if (typeof document === 'undefined') return;
			getRouteData(url.pathname + url.search, 'prefetch').then((data) => {
				if (data) storePrefetchedData(match!, data);
			}).catch(() => {});
		},

		get currentPath() {
			return get(_state.path) as string;
		},

		get isLoading() {
			const cells = getLoadingState();
			return Boolean(get(cells.isLoading));
		},

		hmrUpdate() {
			const updated = (globalThis as Record<string, unknown>).__updatedComponents as Set<string> | undefined;
			if (!updated || updated.size === 0) return;
			(globalThis as Record<string, unknown>).__updatedComponents = new Set();
			if (typeof this.__updateComponents === 'function') {
				this.__updateComponents(this.routeTree);
			}
			const instances = this.__componentInstances;
			if (instances && instances.size > 0) {
				let didUpdate = false;
				for (const [name, nameInstances] of instances) {
					if (updated.has(name)) {
						for (const inst of nameInstances) {
							try {
								const isPage = inst.type === 'page';
								const newFn = isPage ? inst.node.page : inst.node.layout;
								if (!newFn) continue;
								const walker = createHydrateWalker(document.createDocumentFragment() as unknown as HTMLElement, []);
								let newDom: unknown;
								root(() => {
									newDom = newFn!(inst.props, new Map(), walker);
								});
								if (newDom && typeof (newDom as Promise<unknown>).then === 'function') {
									const promise = newDom as Promise<Node>;
									promise.then((resolvedDom) => {
										if (resolvedDom && inst.root && inst.root.parentNode) {
											const rootEl = firstElementChildOf(resolvedDom as Node);
											if (rootEl) {
												inst.root.parentNode.replaceChild(rootEl, inst.root);
												inst.root = rootEl;
												didUpdate = true;
											}
										}
									}).catch((e) => console.error('HMR update error:', e));
								} else if (newDom && inst.root && inst.root.parentNode) {
									const rootEl = firstElementChildOf(newDom as Node);
									if (rootEl) {
										inst.root.parentNode.replaceChild(rootEl, inst.root);
										inst.root = rootEl;
										didUpdate = true;
									}
								}
							} catch (e) {
								console.error('HMR update error:', e);
							}
						}
					}
				}
				if (!didUpdate) {
					const path = routeFromLocation(hashMode);
					this.navigate(path, { replace: true });
				}
			} else {
				const path = routeFromLocation(hashMode);
				this.navigate(path, { replace: true });
			}
		},
	};

	return router;
}

interface FileRouterOptions extends RouterOptions {
	middleware?: Function | Function[];
	serverMiddleware?: boolean;
	render?: (router: RouterInstance, match: RouteMatch, container: HTMLElement) => void;
}

interface FileRouterInstance extends RouterInstance {
	_hydrateStrategy: string;
	[k: string]: unknown;
}

export function createFileRouter(routeTree: RouteNode[], options: FileRouterOptions = {}): FileRouterInstance {
	const container = resolveRootContainer(options.container);
	const middleware = options.middleware || null;
	const renderFn = options.render || renderMatch;
	const hydrateStrategy = options.hydrate || 'full';
	const hashMode = options.hash === true;
	const serverMiddlewareCache = new Map<string, { at: number; body: { redirect?: unknown; rewrite?: unknown } | null }>();
	let serverMiddlewareDisabled = false;

	const runServerMiddleware = async (ctx: Record<string, unknown>, next: (rewrite?: string) => Promise<void>): Promise<void> => {
		if (options.serverMiddleware !== true || typeof window === 'undefined' || serverMiddlewareDisabled) return next();
		const url = ctx.url;
		const path = url instanceof URL ? url.pathname + url.search : String(url || '/');
		const cached = serverMiddlewareCache.get(path);
		if (cached && Date.now() - cached.at < 2500) {
			if (cached.body && typeof cached.body.redirect === 'string' && cached.body.redirect) {
				return { redirect: cached.body.redirect } as unknown as void;
			}
			if (cached.body && typeof cached.body.rewrite === 'string' && cached.body.rewrite) return next(cached.body.rewrite);
			return next();
		}
		const endpoint = (globalThis as { __veskServerMiddlewareEndpoint?: string }).__veskServerMiddlewareEndpoint ?? '/_vesk/middleware';
		try {
			const middlewareUrl = `${endpoint}?path=${encodeURIComponent(path)}`;
			const res = await fetch(middlewareUrl, withPreviousRouteHeader(middlewareUrl, {
				credentials: 'include',
				headers: { Accept: 'application/json' },
				cache: 'no-store',
			}));
			if (res.status === 404) {
				serverMiddlewareDisabled = true;
				return next();
			}
			const body = await res.json().catch(() => null) as { redirect?: unknown; rewrite?: unknown } | null;
			serverMiddlewareCache.set(path, { at: Date.now(), body });
			if (body && typeof body.redirect === 'string' && body.redirect) {
				// Returning this object is honored by the router's middleware chain.
				return { redirect: body.redirect } as unknown as void;
			}
			if (body && typeof body.rewrite === 'string' && body.rewrite) return next(body.rewrite);
			return next();
		} catch {
			return next();
		}
	};

	const router: FileRouterInstance = {
		_hydrateStrategy: hydrateStrategy,
		routeTree,
		container,
		_currentMatch: null,
		_outletPlaceholders: [],
		_currentSegments: null,
		_depth: 0,
		_routeDataCache: options.routeDataCache ?? 0,
		_offlineUI: (options.offline ?? null) as OfflineEntry | null,
		_beforeGuards: [],
		_viewTransitions: options.viewTransitions === true,
		_hashMode: hashMode,

		beforeEach(fn: GuardFn): () => void {
			(this._beforeGuards as GuardFn[]).push(fn);
			let active = true;
			return () => {
				if (!active) return;
				active = false;
				const guards = this._beforeGuards as GuardFn[];
				const i = guards.indexOf(fn);
				if (i > -1) guards.splice(i, 1);
			};
		},

		_runGuards(to: string): false | string | void | Promise<false | string | void> {
			const from = (get(_state.path) as string) || window.location.pathname;
			for (const g of (this._beforeGuards as GuardFn[]) ?? []) {
				const d = g(to, from);
				if (d instanceof Promise) {
					return d.then((r) => {
						if (r === false || typeof r === 'string') return r;
					});
				}
				if (d === false || typeof d === 'string') return d;
			}
		},

		go(n: number) {
			window.history.go(n);
		},

		get route() {
			const m = router._currentMatch as RouteMatch | null;
			if (!m) return null;
			const chain = m.matchChain ?? [];
			const deepest = chain[chain.length - 1] as RouteNode | undefined;
			return {
				pathname: m.pathname || '',
				params: m.params,
				pattern: deepest?.fullPath || '/',
			};
		},

		start() {
			setCurrentRouter(this);

			if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
				let _scrollTimer: ReturnType<typeof setTimeout> | null = null;
				const _onScroll = () => {
					if (_scrollTimer) return;
					_scrollTimer = setTimeout(() => {
						if (window.scrollY !== undefined) {
							_scrollPositions.set(routeKey(hashMode), window.scrollY);
						}
						_scrollTimer = null;
					}, 100);
				};
				window.addEventListener('scroll', _onScroll, { passive: true });
			}

			window.addEventListener('popstate', () => {
				const p = routeFromLocation(hashMode);
				// Browser order of popstate/hashchange differs by engine; if the
				// route is already current the sibling handler navigated first.
				if ((get(_state.path) as string) === p) return;
				setIsPopStateNavigation(true);
				router.navigate(p, { replace: true });
			});

			if (hashMode) {
				window.addEventListener('hashchange', () => {
					const p = routeFromLocation(true);
					// Back/forward fires popstate (and often hashchange). If the
					// route is already current, popstate handled it — skip the
					// duplicate navigation.
					if ((get(_state.path) as string) === p) return;
					setIsPopStateNavigation(true);
					router.navigate(p, { replace: true });
				});
			}

			document.addEventListener('click', (e) => {
				const target = e.target as Element | null;
				if (!target || target.nodeType !== 1) return;
				const anchor = (target as Element).closest('a[href]') as HTMLAnchorElement | null;
				if (!anchor) return;
				if (!anchor.hasAttribute('no-reload') && !anchor.hasAttribute('data-no-reload')) return;
				if ((e as MouseEvent).defaultPrevented) return;
				const me = e as MouseEvent;
				if (me.metaKey || me.ctrlKey || me.shiftKey || me.altKey || me.button !== 0) return;
				if (anchor.target === '_blank') return;
				if (anchor.hasAttribute('download')) return;
				if (anchor.getAttribute('rel') === 'external') return;
				const href = anchor.getAttribute('href');
				if (!href || href.startsWith('mailto:') || href.startsWith('tel:') || href.startsWith('javascript:')) return;
				if (href.startsWith('#') && (!hashMode || !href.startsWith('#/'))) return;
				try {
					const url = new URL(href, window.location.origin);
					if (url.origin !== window.location.origin) return;
				} catch { return; }
				e.preventDefault();
				e.stopPropagation();
				router.navigate(href);
			});

			if (options.prefetch !== false) {
				installLinkPrefetch((href) => warmRouteChunks(router.routeTree, href));
			}

			const path = routeFromLocation(hashMode).split('?')[0];
			if (container.children.length > 0 && !hashMode) {
				const match = matchRoute(routeTree, path);
				if (match) {
					match.pathname = path;
					trackHydration(hydrateInitial(router, match, container, hydrateStrategy));
					router._currentMatch = match;
				} else {
					// The server already rendered the boundary. Hydrate it in
					// place instead of navigating to (and re-matching) the same
					// URL, which cleared #root before the async boundary chunk
					// could paint.
					const boundaryMatch: RouteMatch = {
						// Keep the owning layouts/boundaries, but drop page
						// functions: the root page otherwise looks like the route
						// that produced this SSR boundary and gets hydrated against
						// not-found markup (which falls through to a 500).
						matchChain: flattenLayoutChain(routeTree, path.split('/').filter(Boolean))
							.map((node) => ({ ...node, page: null, _pageName: undefined })),
						params: {},
						pathname: path,
					};
					trackHydration(hydrateInitial(router, boundaryMatch, container, hydrateStrategy));
					router._currentMatch = boundaryMatch;
				}
			} else {
				router.navigate(path, { replace: true });
				markHydrationSettled();
			}
			return router;
		},

		navigate(pathname: string, opts = {}) {
			return whenHydrationSettled(() => router.navigateNow(pathname, opts));
		},

		navigateNow(pathname: string, opts = {}) {
			const previousRoute = currentRouteValue();
			const mode = hashModeOf(router);
			const raw = mode && typeof pathname === 'string' && pathname.startsWith('#/') ? pathname.slice(1) : pathname;
			const url = (raw as unknown) instanceof URL ? (raw as unknown as URL) : new URL(raw, window.location.origin);
			const match = matchRoute(routeTree, url.pathname);
			if (!match) {
				const boundaryMatch: RouteMatch = {
					matchChain: flattenLayoutChain(routeTree, url.pathname.split('/').filter(Boolean)),
					params: {},
					pathname: url.pathname,
				};
				// An unmatched URL never reaches afterGuards(), which is where the
				// middleware chain normally runs. Run it here so a root auth /
				// session middleware can redirect before the 404 is painted.
				const runNoMatchNavigation = async () => {
					const noMatchUrl = `${url.pathname}${url.search}`;
					const mwFns: Function[] = [
						...(options.serverMiddleware === true ? [runServerMiddleware] : []),
						...(Array.isArray(middleware) ? middleware : (middleware ? [middleware] : [])),
					];
					let rewriteTarget: string | null = null;
					for (const fn of mwFns) {
						let calledNext = false;
						let result: unknown;
						const noMatchNext = async (rewrite?: string) => {
							calledNext = true;
							if (rewrite) rewriteTarget = rewrite;
							return null;
						};
						try {
							// Middleware is called as `fn(ctx, next)`, so the
							// server proxy must receive `next` as its second
							// argument rather than only via `ctx.next`.
							result = await fn({
								path: noMatchUrl,
								url,
								params: {},
								router,
								locals: {},
								request: new Request(url.href, { method: 'GET' }),
								next: noMatchNext,
							}, noMatchNext);
						} catch (err) {
							if (!calledNext) {
								container.innerHTML = defaultErrorHtml(500, 'Internal Server Error');
								return;
							}
							throw err;
						}
						if (result && typeof result === 'object') {
							const mwResult = result as { redirect?: unknown; rewrite?: unknown };
							if (typeof mwResult.redirect === 'string' && mwResult.redirect) {
								router.navigate(mwResult.redirect, { replace: true });
								return;
							}
							if (typeof mwResult.rewrite === 'string' && mwResult.rewrite) rewriteTarget = mwResult.rewrite;
						}
						if (calledNext && result == null) continue;
						if (result instanceof Response) {
							const location = result.headers.get('location');
							if (location && result.status >= 300 && result.status < 400) {
								router.navigate(location, { replace: true });
								return;
							}
							if (result.status >= 400) {
								const body = await result.text();
								container.innerHTML = body || defaultErrorHtml(result.status, 'Request Failed');
								return;
							}
						}
						if (typeof result === 'string') container.innerHTML = result;
						return;
					}

					if (rewriteTarget && rewriteTarget !== noMatchUrl) {
						router.navigate(rewriteTarget, { replace: true });
						return;
					}

					const fullUrl = url.pathname + url.search;
					const target = mode ? '#' + fullUrl : fullUrl;
					const liveFull = window.location.pathname + window.location.search + window.location.hash;
					if (opts.replace) {
						window.history.replaceState({ path: fullUrl }, '', target);
					} else if (target !== liveFull) {
						window.history.pushState({ path: fullUrl }, '', target);
					}
					set(_state.path, url.pathname);
					set(_state.search, url.search.startsWith('?') ? url.search.slice(1) : url.search);
					await renderNotFound(router, boundaryMatch, container);
					handleScroll(url.pathname, opts.replace, opts.scrollBehavior);
				};
				trackHydration(runNoMatchNavigation());
				return;
			}

			// Never re-render, re-fetch, or push a duplicate history entry when
			// the target equals the live window location. This runs after the
			// guards below so a beforeEach guard still executes (and can
			// redirect/block) on a same-URL navigation. `replace` navigations
			// (popstate, redirects) always proceed.
			match.pathname = url.pathname;

			const afterGuards = () => {
				if (!opts.replace) {
					const targetFull = (mode && typeof pathname === 'string' && pathname.startsWith('#/') ? '#' : '') + url.pathname + url.search;
					const currentFull = window.location.pathname + window.location.search + window.location.hash;
					if (targetFull === currentFull) return;
				}
				if (!_isPopStateNavigation) {
					_scrollPositions.set(routeKey(mode), window.scrollY);
				}

				const swapView = (fn: () => void | Promise<void>) => {
					const d = document as Document & { startViewTransition?: (cb: () => void | Promise<void>) => unknown };
					if (router._viewTransitions && typeof d.startViewTransition === 'function') d.startViewTransition(fn);
					else fn();
				};

				const loadingFn = findLoadingComponent(match.matchChain as Record<string, unknown>[]);
				router._navToken = (router._navToken || 0) + 1;
				// Invalidate outstanding deferred hydration batches (viewport /
				// idle / interaction) started for the previous page: their next
				// batch sees the epoch change and stands down instead of
				// claiming replaced DOM. See Hydrate-Todo A3.
				bumpNavEpoch();
				navDebug('navigate', url.pathname, 'token=' + router._navToken, 'pendingChunks', hasPendingChunks(match.matchChain));
				const navToken = router._navToken;
				loadingStart();

				const middlewareFns: Function[] = [
					...(options.serverMiddleware === true ? [runServerMiddleware] : []),
					...(Array.isArray(middleware) ? middleware : (middleware ? [middleware] : [])),
				];

				let firstRenderFailed = false;

				const updateUrl = () => {
					const fullUrl = url.pathname + url.search;
					const target = mode ? (fullUrl.startsWith('/') ? '#' + fullUrl : '#' + fullUrl) : fullUrl;
					// Re-check the live location here, not just at navigate()
					// entry: an async middleware/guard chain defers this push, so
					// a second navigation started before the first one lands
					// would otherwise push the same URL twice.
					const liveFull = window.location.pathname + window.location.search + window.location.hash;
					if (!opts.replace && target === liveFull) {
						// already current — do not duplicate the history entry
					} else if (!opts.replace) {
						window.history.pushState({ path: fullUrl }, '', target);
					} else {
						window.history.replaceState({ path: fullUrl }, '', target);
					}
					set(_state.path, url.pathname);
					set(_state.search, url.search.startsWith('?') ? url.search.slice(1) : url.search);
				};

				const renderContent = () => {
					const propsNode = findPageNode(match!);
					if (propsNode && propsNode._dataPath && propsNode._dataPath !== url.pathname) {
						propsNode.props = undefined;
					}
					try {
						(container as HTMLElement & { __veskMountToken?: number }).__veskMountToken = navToken;
						renderFn(router, match!, container, navToken);
					} catch (e) {
						firstRenderFailed = true;
						throw e;
					}
				router._currentMatch = match!;
				clearOfflineFlag(router, container);
				handleScroll(url.pathname, opts.replace, opts.scrollBehavior);
				};

				const doRender = () => {
					navDebug('doRender', url.pathname, 'token=' + navToken);
					updateUrl();
					swapView(() => renderContent());
					scrollToHash();
					navDebug('painted', url.pathname);
				};

				const fetchData = () => {
					if (firstRenderFailed) return;
					navDebug('fetchData?', url.pathname, String(shouldFetchData(router, match!)));
					if (!shouldFetchData(router, match!)) { loadingFinish(); scrollToHash(); return; }
					getRouteData(url.pathname + url.search, 'nav' + navToken, previousRoute).then(async (data) => {
						navDebug('data arrived', url.pathname, 'token=' + navToken, 'current=' + router._navToken, 'realProps', JSON.stringify(data && hasRealPageData(data)));
						if (navToken !== router._navToken) return;
						if (!data) { loadingFinish(); return; }
						if (data.redirect) {
							loadingFinish();
							router.navigate(data.redirect, { replace: true });
							return;
						}
						if (!hasRealPageData(data)) { loadingFinish(); return; }
						const pending = hasPendingChunks(match!.matchChain);
						if (pending.length > 0) {
							await loadChunksQuietly(pending);
							if (navToken !== router._navToken) return;
							if (typeof router.__updateComponents === 'function') {
								router.__updateComponents(match!.matchChain);
							}
						}
						await swapView(() => applyRouteData(router, match!, data, container, renderFn));
						scrollToHash();
						loadingFinish({ error: !!data.error });
					}).catch(() => loadingFinish({ error: true }));
				};

				const pendingChunks = hasPendingChunks(match.matchChain);

				const handleNavFailure = (err: unknown) => {
					navDebug('handleNavFailure', String((err as Error)?.message || err).slice(0, 80));
					if (navToken !== router._navToken) return;
					loadingFinish({ error: true });
					looksOffline().then((offline) => {
						navDebug('handleNavFailure verdict', offline ? 'offline' : 'online');
						if (offline) return void renderOfflinePage(router, match!, container, navToken);
						return void renderErrorPage(router, match!, container, err, navToken);
					}).catch(() => {});
				};

				const doRenderWithChunks = pendingChunks.length > 0
					? () => {
						updateUrl();
						return loadChunksQuietly(pendingChunks).then(() => {
							if (navToken !== router._navToken) return;
						if (typeof router.__updateComponents === 'function') {
							router.__updateComponents(match!.matchChain);
						}
						try {
							renderContent();
							loadingFinish();
						} catch (e) {
							handleNavFailure(e);
						}
						}, (e) => {
							handleNavFailure(e);
						});
					}
					: (() => {
						if (typeof router.__updateComponents === 'function') {
							router.__updateComponents(match!.matchChain);
						}
						doRender();
					}) as (() => Promise<void>) | (() => void);

				async function runMwChain(index: number): Promise<void> {
					if (index >= middlewareFns.length) {
						await (doRenderWithChunks as () => Promise<void>)();
						return;
					}

					const fn = middlewareFns[index];
					const ctx = { url: url.pathname, params: match!.params, router, locals: {} };

					async function next(rewrite?: string) {
						if (rewrite) {
							match!.pathname = rewrite;
							url.pathname = rewrite;
						}
						return runMwChain(index + 1);
					}

					try {
						const result = await fn(ctx, next);
						if (result && result.redirect) {
							router.navigate(result.redirect, { replace: true });
							return;
						}
					} catch (e: unknown) {
						if (e && (e as Error).name === 'Redirect') {
							router.navigate((e as Redirect).url, { replace: true });
							return;
						}
						handleNavFailure(e);
					}
				}

				if (middlewareFns.length > 0 || loadingFn) {
					if (loadingFn) {
						showLoadingInContainer(container, loadingFn, match.params);
					}
					Promise.resolve().then(() => {
						try {
							if (middlewareFns.length > 0) {
								runMwChain(0);
							} else {
								(doRenderWithChunks as () => void)();
							}
						} finally {
							fetchData();
						}
					});
				} else {
					try { (doRenderWithChunks as () => void)(); } finally { fetchData(); }
				}
			};

			// Navigation guards — sync fast path for sync guard functions.
			const guardResult = router._runGuards(url.pathname);
			if (guardResult instanceof Promise) {
				return guardResult.then((decision) => {
					if (decision === false) return;
					if (typeof decision === 'string' && decision !== url.pathname && (router._guardDepth || 0) < 5) {
						router._guardDepth = (router._guardDepth || 0) + 1;
						// See the sibling navigate(): reset once the chain
						// settles, not synchronously, or an async guard's
						// nested navigate() runs after the counter is zeroed.
						const hop = router.navigate(decision, { replace: true });
						if (hop && typeof (hop as Promise<void>).then === 'function') {
							return (hop as Promise<void>).then(
								() => { router._guardDepth = 0; },
								() => { router._guardDepth = 0; },
							);
						}
						router._guardDepth = 0;
						return;
					}
					afterGuards();
				});
			}
			if (guardResult === false) return;
			if (typeof guardResult === 'string' && guardResult !== url.pathname && (router._guardDepth || 0) < 5) {
				router._guardDepth = (router._guardDepth || 0) + 1;
				try { router.navigate(guardResult, { replace: true }); }
				finally { router._guardDepth = 0; }
				return;
			}
			afterGuards();
		},

		prefetch(path: string) {
			const mode = hashModeOf(router);
			const raw = mode && typeof path === 'string' && path.startsWith('#/') ? path.slice(1) : path;
			const url = new URL(raw, window.location.origin);
			const match = matchRoute(routeTree, url.pathname);
			if (!match) return;
			match.pathname = url.pathname;
			router._prefetched = router._prefetched || new Map();
			router._prefetched.set(url.pathname, match);
			const preloadUrls = hasPendingChunks(match.matchChain);
			preloadUrls.forEach((u) => ensureChunk(u).catch(() => {}));
			if (typeof document === 'undefined') return;
			getRouteData(url.pathname + url.search, 'prefetch').then((data) => {
				if (data) storePrefetchedData(match!, data);
			}).catch(() => {});
		},

		get currentPath() {
			return get(_state.path) as string;
		},

		get isLoading() {
			const cells = getLoadingState();
			return Boolean(get(cells.isLoading));
		},

		hmrUpdate() {
			const updated = (globalThis as Record<string, unknown>).__updatedComponents as Set<string> | undefined;
			if (!updated || updated.size === 0) return;
			(globalThis as Record<string, unknown>).__updatedComponents = new Set();
			if (typeof router.__updateComponents === 'function') {
				router.__updateComponents(router.routeTree);
			}
			const path = routeFromLocation(hashModeOf(router)).split('?')[0];
			const match = matchRoute(router.routeTree, path);
			if (match) {
				match.pathname = path;
				const result = renderMatch(router, match, container);
				if (result && typeof (result as { then?: unknown }).then === 'function') {
					(result as Promise<unknown>).catch((e: unknown) => console.error('HMR renderMatch error:', e));
				}
			}
		},
	};

	return router;
}

export function defineRoute(path: string, config: Record<string, unknown>): RouteNode {
	return { path, ...config } as unknown as RouteNode;
}

export function buildRouteTree(definitions: RouteNode[]): RouteNode[] {
	const tree: RouteNode[] = [];
	for (const def of definitions) {
		const parts = (def.path || '').split('/').filter(Boolean);
		const isDynamic = parts.some(p => p.startsWith(':'));
		const isCatchAll = parts.some(p => p === '*');

		const node: RouteNode = {
			path: parts[parts.length - 1] || '',
			fullPath: def.fullPath || def.path,
			isGroup: false,
			isDynamic,
			isCatchAll,
			page: def.page || null,
			layout: def.layout || null,
			loading: def.loading || null,
			error: def.error || null,
			notFound: def.notFound || null,
			offline: (def as RouteNode & { offline?: Function | string | null }).offline ?? null,
			network: (def as RouteNode & { network?: Function | string | null }).network ?? null,
			standalone: (def as any).standalone ? true : undefined,
			children: ((def.children || []) as RouteNode[]).map(c => {
				const cParts = (c.path || '').split('/').filter(Boolean);
				return {
					...c,
					path: cParts[cParts.length - 1] || '',
					fullPath: collapseSlashes(((def.path || '') + (c.path ? '/' + c.path : ''))),
					isDynamic: cParts.some(p => p.startsWith(':')),
					isCatchAll: cParts.some(p => p === '*'),
					isGroup: false,
					loading: null,
					error: null,
					notFound: null,
					standalone: (c as any).standalone ? true : undefined,
					segmentCount: cParts.length || 1,
					children: [],
				};
			}),
			segmentCount: parts.length,
		};
		tree.push(node);
	}
	return tree;
}
