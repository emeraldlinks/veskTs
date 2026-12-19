import { tracked, get, set, scope, on_destroy } from '@vesk/runtime/src/ripple-runtime';
import { is_destroyed } from '@vesk/runtime/src/ripple-blocks';
import { withPreviousRouteHeader } from '@vesk/runtime/src/previous-route';
import type { Tracked } from '@vesk/runtime/src/ripple-runtime';
import { hasUrlScheme, isHttpUrl } from './text-utils.js';

interface ResourceState<T> {
	loading: boolean;
	error: unknown;
	data: T | undefined;
}

export interface Resource<T> extends Promise<T> {
	loading: boolean;
	error: unknown;
	data: T | undefined;
	_state?: Tracked;
	refresh: () => void;
	abort: () => void;
}

export interface UseFetchOptions<T> extends Omit<RequestInit, 'body'> {
	key?: string;
	/** Target tracked cell — the fetched payload is written into it, so awaiting is unnecessary. */
	into?: Tracked<T>;
	body?: unknown;
	staleTime?: number;
	/** Server-only TTL in ms for caching a FAILED fetch per key. Default `10000`. `0` disables. */
	failureTtl?: number;
	keepPreviousData?: boolean;
	retry?: number;
	retryDelay?: number;
	timeout?: number;
	enabled?: boolean;
	dedupe?: boolean;
	/**
	 * How SSR treats this resource. `'wait'` (default) holds the document
	 * until it settles, so the data is in the SSR handoff. `'defer'` starts the
	 * fetch but excludes it from the settle barrier, so the document flushes
	 * without it.
	 *
	 * The right choice for a resource inside a `{#client}` island: the island's
	 * server output is a placeholder the client fills on hydration, so making
	 * the document wait for that fetch delays every other byte on the page to
	 * buy data the client was going to fetch anyway. The cost is one extra
	 * client-side request for that island; the saving is the whole page's
	 * time-to-first-byte.
	 */
	ssr?: 'wait' | 'defer';
}

export class HttpError extends Error {
	status: number;
	statusCode: number;
	constructor(status: number, statusText: string) {
		super(`HTTP ${status}: ${statusText}`);
		this.status = status;
		this.statusCode = status;
		this.name = 'HttpError';
	}
}

export class TimeoutError extends Error {
	constructor(timeout: number) {
		super(`Request timed out after ${timeout}ms`);
		this.name = 'TimeoutError';
	}
}

const g = (): Record<string, unknown> => globalThis as Record<string, unknown>;
const isServer = (): boolean => !!g().__vsk_ssr;

export interface SsrDataSink {
	set(key: string, value: unknown): void;
	get(key: string): unknown | undefined;
	snapshot(): Record<string, unknown>;
	clear(): void;
}

let ssrSink: SsrDataSink | null = null;

export function setSsrSink(sink: SsrDataSink | null): void {
	ssrSink = sink;
}

interface CacheEntry {
	data: unknown;
	fetchedAt: number;
}

interface ResourceHandle<T> {
	key: string;
	state: Tracked;
	into: Tracked | undefined;
	fetcher: (signal?: AbortSignal) => Promise<T>;
	options: UseFetchOptions<T>;
	block: ReturnType<typeof scope>;
	controller: AbortController | null;
	settled: Promise<void>;
	settleNotify: () => void;
}

function getClientCache(): Map<string, CacheEntry> {
	const value = g().__vsk_fetch_cache as Map<string, CacheEntry> | undefined;
	if (value) return value;
	const map = new Map<string, CacheEntry>();
	g().__vsk_fetch_cache = map;
	return map;
}

function getInflight(): Map<string, Promise<unknown>> {
	const value = g().__vsk_fetch_inflight as Map<string, Promise<unknown>> | undefined;
	if (value) return value;
	const map = new Map<string, Promise<unknown>>();
	g().__vsk_fetch_inflight = map;
	return map;
}

// Cross-request negative cache, keyed by resource `key` exactly like the SSR
// success store. A FAILED server fetch is recorded here so separate SSR
// requests (dev hot reloads, or any component sharing the key at any call
// site) settle from the cached error within the TTL instead of re-hitting a
// flaky/failing upstream on every render. Successes and explicit
// refresh()/skipCache clear or bypass it; aborts are never recorded.
const DEFAULT_FAILURE_TTL = 10_000;

interface FailureEntry {
	error: unknown;
	failedAt: number;
	ttl: number;
}

function getServerFailureCache(): Map<string, FailureEntry> {
	const value = g().__vsk_ssr_failure_cache as Map<string, FailureEntry> | undefined;
	if (value) return value;
	const map = new Map<string, FailureEntry>();
	g().__vsk_ssr_failure_cache = map;
	return map;
}

function clearFailureCache(key: string): void {
	if (!isServer()) return;
	(g().__vsk_ssr_failure_cache as Map<string, FailureEntry> | undefined)?.delete(key);
}

function getRegistry(): Map<string, Set<ResourceHandle<unknown>>> {
	const value = g().__vsk_fetch_registry as Map<string, Set<ResourceHandle<unknown>>> | undefined;
	if (value) return value;
	const map = new Map<string, Set<ResourceHandle<unknown>>>();
	g().__vsk_fetch_registry = map;
	return map;
}

// Per-render data attributed to a specific render token. The resource promise
// callbacks that call setSsrData run outside AsyncLocalStorage scope (native
// fetch async contexts) so they cannot be attributed via the sink/store; a
// token captured synchronously at fetch start (startRequest) or read from the
// live global token for synchronous writes (md hook) gives renderFullPage /
// renderPageStream an isolated, deterministic channel that still never mixes
// concurrent requests.
function ssrSlotFor(token: string | undefined): Record<string, unknown> | undefined {
	if (!token) return undefined;
	return (g()[`__vsk_ssr_data_${token}`] as Record<string, unknown> | undefined) || undefined;
}

function writeSsrSlot(token: string | undefined, key: string, value: unknown): void {
	if (!token) return;
	const slot = (g()[`__vsk_ssr_data_${token}`] as Record<string, unknown> | undefined) || (g()[`__vsk_ssr_data_${token}`] = {});
	slot[key] = value;
}

export function getSsrData(key: string): unknown {
	const sink = ssrSink;
	if (sink) {
		const value = sink.get(key);
		if (value !== undefined) return value;
	}
	const slot = ssrSlotFor((g().__vsk_ssr_token as string) || undefined);
	if (slot && slot[key] !== undefined) return slot[key];
	const store = g().__vsk_ssr_data as Record<string, unknown> | undefined;
	if (!store) return undefined;
	return store[key];
}

// Failed SSR fetches are memoized per render token so the codegen re-render
// passes (up to 3) settle from the recorded error instead of re-fetching the
// failing key every pass — an always-failing key (e.g. an API returning 401)
// would otherwise keep the passes from converging and the page would render
// empty. Successes already converge via `__vsk_ssr_data`; failures need the
// same treatment. Cleared by the compiler's `clearSsrCells(token)`.
// Untokenized calls (settle handlers that outlive a render) get no memo —
// writing into a shared map there would leak the failure into other renders.
function getSsrFailures(): Map<string, unknown> | undefined {
	const tk = g().__vsk_ssr_token as string;
	if (!tk) return undefined;
	const key = `__vsk_ssr_failures_${tk}`;
	let store = g()[key] as Map<string, unknown> | undefined;
	if (!store) {
		store = new Map<string, unknown>();
		g()[key] = store;
	}
	return store;
}

export function setSsrData(key: string, value: unknown, ownerToken?: string): void {
	const sink = ssrSink;
	if (sink) sink.set(key, value);
	// Also mirror into globalThis: the sink is AsyncLocalStorage-scoped and in
	// some server bundles the write lands in a different store than the one
	// renderFullPage/renderPageStream snapshots (duplicated ssr-store copies /
	// native fetch async contexts). globalThis is the deterministic channel.
	if (!g().__vsk_ssr_data) g().__vsk_ssr_data = {};
	(g().__vsk_ssr_data as Record<string, unknown>)[key] = value;
	// Per-render slot (see ssrSlotFor): resolved resource callbacks and the md
	// hook must be attributed to the render that started them. A stale token can
	// not leak into later requests — renderFullPage/renderPageStream delete the
	// slot after merging and start fresh alongside the flat store.
	if (ownerToken) writeSsrSlot(ownerToken, key, value);
	else writeSsrSlot((g().__vsk_ssr_token as string) || undefined, key, value);
}

export function clearSsrData(): void {
	const sink = ssrSink;
	if (sink) sink.clear();
	delete g().__vsk_ssr_data;
	const tk = g().__vsk_ssr_token as string;
	if (tk) delete g()[`__vsk_ssr_data_${tk}`];
}

function setInto(into: Tracked, data: unknown): void {
	if (into && typeof into === 'object' && typeof (into as unknown as { f: unknown }).f === 'number') {
		set(into, data);
	}
}

function isAbortError(error: unknown): boolean {
	if (typeof DOMException !== 'undefined' && error instanceof DOMException && error.name === 'AbortError') {
		return true;
	}
	return error instanceof Error && error.name === 'AbortError';
}

function makeAbortError(): Error {
	if (typeof DOMException !== 'undefined') return new DOMException('aborted', 'AbortError');
	const error = new Error('aborted');
	error.name = 'AbortError';
	return error;
}

function normalizeHeaders(headers: HeadersInit | undefined): Record<string, string> {
	const out: Record<string, string> = {};
	if (!headers) return out;
	if (typeof Headers !== 'undefined' && headers instanceof Headers) {
		headers.forEach((value, key) => (out[key] = value));
	} else if (Array.isArray(headers)) {
		for (const [key, value] of headers) out[key] = value;
	} else {
		Object.assign(out, headers);
	}
	return out;
}

function prepareBody(body: unknown, headers: Record<string, string>): { body?: BodyInit; headers: Record<string, string> } {
	if (body === undefined || body === null) return { headers };
	if (
		typeof body === 'string' ||
		typeof body === 'boolean' ||
		typeof body === 'number' ||
		(typeof FormData !== 'undefined' && body instanceof FormData) ||
		(typeof URLSearchParams !== 'undefined' && body instanceof URLSearchParams) ||
		(typeof Blob !== 'undefined' && body instanceof Blob) ||
		(typeof ArrayBuffer !== 'undefined' && (body instanceof ArrayBuffer || ArrayBuffer.isView(body)))
	) {
		return { body: body as BodyInit, headers };
	}
	if (!headers['content-type'] && !headers['Content-Type']) {
		headers['Content-Type'] = 'application/json';
	}
	return { body: JSON.stringify(body), headers };
}

function buildRequestInit<T>(options: UseFetchOptions<T>): RequestInit {
	const {
		method, credentials, cache, mode, redirect, referrer, referrerPolicy, integrity, keepalive,
	} = options;
	const init: RequestInit = { method, credentials, cache, mode, redirect, referrer, referrerPolicy, integrity, keepalive };
	const prepared = prepareBody(options.body, normalizeHeaders(options.headers));
	init.headers = prepared.headers;
	if (prepared.body !== undefined) init.body = prepared.body;
	return init;
}

function resolveFetchUrl(url: string): string {
	if (hasUrlScheme(url) || url.startsWith('//')) return url;
	const ctx = g().__vesk_request as Record<string, unknown> | undefined;
	// Bind the resolver: on the server the request context is often a
	// `VeskRequest`, whose `resolveUrl` is a prototype method that reads
	// `this.origin`. Calling it unbound throws "reading 'origin' of undefined".
	const resolver = ctx && typeof (ctx as { resolveUrl?: unknown }).resolveUrl === 'function'
		? (ctx as { resolveUrl: (u: string) => string }).resolveUrl.bind(ctx)
		: null;
	if (resolver) return resolver(url);
	const reqUrl = ctx?.url;
	let base = typeof reqUrl === 'string' && isHttpUrl(reqUrl)
		? reqUrl
		: (globalThis as Record<string, unknown>).__vesk_ssr_base_url as string || '';
	if (base) return new URL(url, base).href;
	return url;
}

function doFetch(url: string, init?: RequestInit): Promise<Response> {
	const nextInit = withPreviousRouteHeader(url, init);
	const hook = (g() as Record<string, unknown>).__vesk_ssr_fetch;
	if (isServer() && typeof hook === 'function') {
		return (hook as (u: string, i?: RequestInit) => Promise<Response>)(url, nextInit);
	}
	return fetch(url, nextInit);
}

/** Serialize the current incoming request's cookie header (server-side only). */
function currentRequestCookieHeader(): string {
	const ctx = g().__vesk_request as Record<string, unknown> | undefined;
	if (!ctx) return '';
	// VeskRequest/ServerRequest expose a CookieStore — its toString() is the
	// "name=value; ..." header form.
	const store = ctx['cookies'];
	if (store && typeof store === 'object') {
		if (typeof (store as { getAll?: unknown }).getAll === 'function'
			&& typeof (store as { toString?: unknown }).toString === 'function') {
			const s = String((store as { toString(): string }).toString());
			if (s !== '' && s !== '[object Object]') return s;
		} else if (!('nodeType' in (store as Record<string, unknown>))) {
			// Plain {name: value} record (the parseCookies shape request contexts
			// use in dev/API dispatch).
			const parts: string[] = [];
			for (const [k, v] of Object.entries(store as Record<string, unknown>)) {
				if (v == null) continue;
				parts.push(`${k}=${String(v)}`);
			}
			if (parts.length > 0) return parts.join('; ');
		}
	}
	// Contexts without a cookie jar: read the raw cookie header instead.
	const headers = ctx['headers'] as unknown;
	if (headers && typeof headers === 'object') {
		const h = headers as Record<string, unknown>;
		if (typeof h['get'] === 'function') {
			const v = (h['get'] as (name: string) => unknown)('cookie');
			if (v != null && String(v) !== '') return String(v);
		} else if (headers instanceof Map) {
			for (const [k, v] of headers as Map<unknown, unknown>) {
				if (typeof k === 'string' && k.toLowerCase() === 'cookie' && v != null) return String(v);
			}
		} else {
			for (const [k, v] of Object.entries(h)) {
				if (k.toLowerCase() === 'cookie' && v != null) {
					return Array.isArray(v) ? v.join('; ') : String(v);
				}
			}
		}
	}
	return '';
}

/**
 * SSR fetches to the app's own origin are NEW requests — the browser's
 * session cookies do not travel with them, so authenticated API routes 401
 * mid-render (and the error response can take the whole app shell down with
 * it). Forward the incoming request's cookie header for relative
 * (same-origin) fetches only: forwarding a viewer's session to a third-party
 * origin would leak it. The PHP bootstrap already dispatches in-process with
 * the incoming request; this brings Node dev/prod to parity.
 */
function withSsrSessionCookies(originalUrl: string, init: RequestInit): RequestInit {
	if (hasUrlScheme(originalUrl) || originalUrl.startsWith('//')) return init;
	const cookie = currentRequestCookieHeader();
	if (cookie === '') return init;
	const headers = new Headers(init.headers);
	if (!headers.has('cookie')) headers.set('cookie', cookie);
	return { ...init, headers };
}

function createFetcher<T>(url: string, options: UseFetchOptions<T>): (signal?: AbortSignal) => Promise<T> {
	const init = buildRequestInit(options);
	return async (signal?: AbortSignal) => {
		const base = isServer() ? withSsrSessionCookies(url, init) : init;
		const res = await doFetch(resolveFetchUrl(url), signal ? { ...base, signal } : base);
		if (!res.ok) throw new HttpError(res.status, res.statusText);
		return res.json() as Promise<T>;
	};
}

function linkSignal(userSignal: AbortSignal | null | undefined, controller: AbortController): void {
	if (!userSignal) return;
	if (userSignal.aborted) controller.abort();
	else userSignal.addEventListener('abort', () => controller.abort(), { once: true });
}

async function runFetcher<T>(handle: ResourceHandle<T>, timeout: number): Promise<T> {
	const { retry = 0, retryDelay = 1000, method, signal } = handle.options;
	const maxAttempts = retry + 1;
	const canRetry = !method || method.toUpperCase() === 'GET';
	let attempt = 0;
	let lastError: unknown;

	while (true) {
		if (handle.block !== null && is_destroyed(handle.block)) throw makeAbortError();

		const controller = new AbortController();
		handle.controller = controller;
		linkSignal(signal, controller);

		let timer: ReturnType<typeof setTimeout> | null = null;
		const timeoutPromise = new Promise<T>((_, reject) => {
			if (timeout <= 0) return;
			timer = setTimeout(() => {
				controller.abort();
				reject(new TimeoutError(timeout));
			}, timeout);
		});

		try {
			const result = await Promise.race<T>([handle.fetcher(controller.signal), timeoutPromise]);
			return result;
		} catch (error) {
			if (isAbortError(error)) throw error;
			lastError = error;
			const retriable =
				canRetry &&
				attempt < maxAttempts - 1 &&
				!(error instanceof HttpError && error.status >= 400 && error.status < 500);
			if (!retriable) throw error;
			if (retryDelay > 0) await sleep(retryDelay * (isServer() ? 1 : Math.pow(2, attempt)));
			attempt++;
		} finally {
			if (timer !== null) clearTimeout(timer);
			if (handle.controller === controller) handle.controller = null;
		}
	}
}

function sleep(ms: number): Promise<void> {
	return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Reads a streaming `Response` body chunk by chunk (TextDecoder) and
 * progressively fans the running total into a tracked cell via `into`.
 * Falls back to `res.text()` when the body has no readable stream.
 * Returns the fully consumed string so `settle` records the final value.
 */
function streamText(
	res: Response,
	into: Tracked<string> | undefined,
	onChunk?: (chunk: string, total: string) => void,
): Promise<string> {
	const decoder = new TextDecoder();
	let total = '';
	const emit = (text: string): void => {
		if (!text) return;
		total += text;
		if (into) setInto(into, total);
		if (onChunk) onChunk(text, total);
	};
	const body = res.body;
	if (body && typeof body.getReader === 'function') {
		const reader = body.getReader();
		return (async () => {
			for (;;) {
				const { done, value } = await reader.read();
				if (done) break;
				emit(decoder.decode(value, { stream: true }));
			}
			emit(decoder.decode());
			return total;
		})();
	}
	return res.text().then((text) => {
		emit(text);
		return total;
	});
}

function settle<T>(handle: ResourceHandle<T>, data: T): void {
	if (handle.block !== null && is_destroyed(handle.block)) return;
	if (handle.into) setInto(handle.into, data);
	const current = get(handle.state) as ResourceState<unknown>;
	if (!(current.data === data && !current.loading && current.error === null)) {
		set(handle.state, { loading: false, error: null, data });
	}
	handle.settleNotify();
}

function settleError<T>(handle: ResourceHandle<T>, error: unknown): void {
	if (handle.block !== null && is_destroyed(handle.block)) return;
	if (isAbortError(error)) {
		if (handle.controller !== null) return;
		const current = get(handle.state) as ResourceState<unknown>;
		if (current.loading) set(handle.state, { loading: false, error: null, data: current.data });
		handle.settleNotify();
		return;
	}
	const current = get(handle.state) as ResourceState<unknown>;
	set(handle.state, { loading: false, error, data: current.data });
	handle.settleNotify();
}

function markRefetching<T>(handle: ResourceHandle<T>): void {
	const current = get(handle.state) as ResourceState<unknown>;
	if (current.loading) return;
	set(handle.state, {
		loading: true,
		error: null,
		data: handle.options.keepPreviousData ? current.data : undefined,
	});
}

function attachSettle<T>(handle: ResourceHandle<T>, promise: Promise<unknown>): void {
	promise.then(
		data => settle(handle, data as T),
		error => settleError(handle, error),
	);
}

function writeCache(key: string, data: unknown): void {
	if (isServer()) return;
	const entry = getClientCache().get(key);
	if (!entry || entry.data !== data) getClientCache().set(key, { data, fetchedAt: Date.now() });
}

function trackSsrPromise(promise: Promise<unknown>, defer = false): void {
	const tk = (g().__vsk_ssr_token as string) || '';
	if (defer) {
		// Deliberately NOT in the settle barrier's array. It is still tracked so
		// nothing waits on it, and the data still lands in the token's slot if
		// it happens to arrive before serialization (a race we take for free).
		// Late data is simply absent from the handoff, which is correct: the
		// consumer is an island that fetches on hydration anyway.
		const deferredKey = tk ? `__vsk_ssr_deferred_${tk}` : '__vsk_ssr_deferred';
		if (!g()[deferredKey]) g()[deferredKey] = [];
		(g()[deferredKey] as Promise<unknown>[]).push(promise);
		// Never leave a rejection unobserved on a promise nobody awaits.
		promise.then(undefined, () => {});
		return;
	}
	const promisesKey = tk ? `__vsk_ssr_promises_${tk}` : '__vsk_ssr_promises';
	if (!g()[promisesKey]) g()[promisesKey] = [];
	(g()[promisesKey] as Promise<unknown>[]).push(promise);
}

function registerDestroyAbort(handle: ResourceHandle<unknown>): void {
	if (isServer() || handle.block === null) return;
	on_destroy(() => {
		if (is_destroyed(handle.block as never)) {
			handle.controller?.abort();
			const registry = getRegistry().get(handle.key);
			if (registry) registry.delete(handle as ResourceHandle<unknown>);
		}
	});
}

function startRequest<T>(handle: ResourceHandle<T>, skipCache: boolean): Promise<T> {
	const key = handle.key;
	const options = handle.options;

	if (isServer()) {
		const failureTtl = options.failureTtl ?? DEFAULT_FAILURE_TTL;
		if (!skipCache && failureTtl > 0) {
			// Cross-request negative cache: a fetch that failed on an earlier
			// render is still failing — settle from the recorded error instead of
			// re-hitting the upstream on every render until the TTL lapses.
			const failed = getServerFailureCache().get(key);
			if (failed && failed.ttl > 0 && Date.now() - failed.failedAt < failed.ttl) {
				getSsrFailures()?.set(key, failed.error);
				settleError(handle, failed.error);
				const settled = handle.settled.then(() => {
					throw failed.error;
				});
				settled.catch(() => {});
				return settled;
			}
		}
		const recorded = !skipCache ? getSsrFailures()?.get(key) : undefined;
		if (recorded !== undefined) {
			settleError(handle, recorded);
			const settled = handle.settled.then(() => {
				throw recorded;
			});
			settled.catch(() => {});
			return settled;
		}
		const existing = getInflight().get(key);
		// Capture the render token at fetch start: the resolution callback below
		// runs outside AsyncLocalStorage scope, so setSsrData cannot read the
		// token from the live render context anymore. An explicit owner token
		// keeps the data attributed to this request's render slot even when the
		// token has been torn down by the time the fetch resolves.
		const startToken = (g().__vsk_ssr_token as string) || undefined;
		const prom = existing ?? runFetcher(handle, options.timeout || 0);
		if (!existing) {
			getInflight().set(key, prom);
			prom.then(
				data => {
					setSsrData(key, data, startToken);
					clearFailureCache(key);
					settle(handle, data as T);
				},
				error => {
					getSsrFailures()?.set(key, error);
					if (isServer() && !isAbortError(error) && failureTtl > 0) {
						getServerFailureCache().set(key, { error, failedAt: Date.now(), ttl: failureTtl });
					}
					settleError(handle, error);
				},
			).finally(() => {
				if (getInflight().get(key) === prom) getInflight().delete(key);
			});
		} else {
			// Deduped onto another request's in-flight fetch. The winner's
			// callback writes the shared result, and `useResource`'s SSR cache
			// hit re-emits it into THIS render's token (see the getSsrData
			// branch below), so the deduping document still serializes its own
			// handoff. Only the resource state needs wiring up here.
			attachSettle(handle, prom);
		}
		trackSsrPromise(prom, options.ssr === 'defer');
		return prom as Promise<T>;
	}

	if (!skipCache && options.staleTime && options.staleTime > 0) {
		const entry = getClientCache().get(key);
		if (entry && Date.now() - entry.fetchedAt < options.staleTime) {
			settle(handle, entry.data as T);
			return Promise.resolve(entry.data as T);
		}
	}

	if (options.dedupe !== false) {
		const existing = getInflight().get(key);
		if (existing) {
			attachSettle(handle, existing);
			return existing as Promise<T>;
		}
	}

	markRefetching(handle);

	const controller = new AbortController();
	handle.controller = controller;
	linkSignal(options.signal, controller);

	const prom = runFetcher(handle, options.timeout || 0);
	prom.then(
		data => {
			writeCache(key, data);
			settle(handle, data as T);
		},
		error => settleError(handle, error),
	).finally(() => {
		if (options.dedupe !== false && getInflight().get(key) === prom) getInflight().delete(key);
	});
	if (options.dedupe !== false) getInflight().set(key, prom);
	registerDestroyAbort(handle);
	return prom as Promise<T>;
}

function revalidate(handle: ResourceHandle<unknown>): void {
	if (!isServer()) {
		const registry = getRegistry().get(handle.key);
		if (registry && registry.size > 0) {
			const prev = getInflight().get(handle.key);
			if (prev) {
				getInflight().delete(handle.key);
				registry.forEach(h => h.controller?.abort());
			}
			registry.forEach(h => startRequest(h as ResourceHandle<unknown>, true));
			return;
		}
	}
	const prev = getInflight().get(handle.key);
	if (prev) getInflight().delete(handle.key);
	handle.controller?.abort();
	startRequest(handle, true);
}

export function mutate(key: string, data?: unknown): void {
	if (isServer()) return;
	const registry = getRegistry().get(key);
	const prev = getInflight().get(key);
	if (data !== undefined) {
		getClientCache().set(key, { data, fetchedAt: Date.now() });
		if (prev) {
			getInflight().delete(key);
			if (registry) registry.forEach(h => h.controller?.abort());
		}
		if (registry) {
			registry.forEach(h => {
				if (h.into) setInto(h.into, data);
				set(h.state, { loading: false, error: null, data });
			});
		}
		return;
	}
	if (registry && registry.size > 0) {
		if (prev) {
			getInflight().delete(key);
			registry.forEach(h => h.controller?.abort());
		}
		registry.forEach(h => startRequest(h as ResourceHandle<unknown>, true));
	}
}

class ResourcePromise<T> extends Promise<T> {
	declare loading: boolean;
	declare error: unknown;
	declare data: T | undefined;
	declare _state?: Tracked;
	declare refresh: () => void;
	declare abort: () => void;
	private readonly read: () => Promise<T>;

	constructor(read: () => Promise<T>) {
		super(() => {});
		this.read = read;
	}

	then<TResult1 = T, TResult2 = never>(
		onfulfilled?: ((value: T) => TResult1 | PromiseLike<TResult1>) | undefined | null,
		onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | undefined | null,
	): Promise<TResult1 | TResult2> {
		return this.read().then(onfulfilled, onrejected);
	}

	catch<TResult = never>(
		onrejected?: ((reason: unknown) => TResult | PromiseLike<TResult>) | undefined | null,
	): Promise<T | TResult> {
		return this.read().catch(onrejected);
	}

	finally(onfinally?: (() => void) | undefined | null): Promise<T> {
		return this.read().finally(onfinally);
	}
}

function createResourceAccessor<T>(handle: ResourceHandle<T>): Resource<T> {
	const state = handle.state;

	const read = async (): Promise<T> => {
		for (;;) {
			const s = get(state) as ResourceState<T>;
			if (!s.loading) {
				if (s.error) throw s.error;
				return s.data as T;
			}
			await handle.settled;
		}
	};

	const accessor = new ResourcePromise<T>(read);

	Object.defineProperty(accessor, 'loading', {
		get() { return (get(state) as ResourceState<T>).loading; },
	});
	Object.defineProperty(accessor, 'error', {
		get() { return (get(state) as ResourceState<T>).error; },
	});
	Object.defineProperty(accessor, 'data', {
		get() { return (get(state) as ResourceState<T>).data; },
	});
	accessor._state = state;
	accessor.refresh = () => revalidate(handle);
	accessor.abort = () => {
		if (!isServer()) handle.controller?.abort();
	};

	return accessor;
}

export function createResource<T>(
	fn: () => Promise<T>,
	key?: string,
	into?: Tracked,
	options: UseFetchOptions<T> = {},
): Resource<T> {
	const resourceKey = key || options.key || (fn as unknown as Record<string, string>)._ssrKey || fn.toString().slice(0, 64);
	let notify = () => {};
	const handle: ResourceHandle<T> = {
		key: resourceKey,
		state: tracked({ loading: true, error: null, data: undefined }),
		into,
		fetcher: fn,
		options,
		block: scope(),
		controller: null,
		settled: new Promise<void>((res) => { notify = res; }),
		settleNotify: () => {
			notify();
			handle.settled = new Promise<void>((res) => { notify = res; });
		},
	};

	const accessor = createResourceAccessor<T>(handle);
	accessor.refresh = () => revalidate(handle);
	accessor.abort = () => {
		if (!isServer()) handle.controller?.abort();
	};

	if (options.enabled === false) {
		set(handle.state, { loading: false, error: null, data: undefined });
		return accessor;
	}

	if (!isServer()) {
		const registry = getRegistry();
		const set = registry.get(resourceKey) ?? new Set<ResourceHandle<unknown>>();
		set.add(handle as ResourceHandle<unknown>);
		registry.set(resourceKey, set);
		if (handle.block !== null) {
			on_destroy(() => {
				if (is_destroyed(handle.block as never)) {
					handle.controller?.abort();
					const current = getRegistry().get(resourceKey);
					if (current) current.delete(handle as ResourceHandle<unknown>);
				}
			});
		}
	}

	const ssrData = getSsrData(resourceKey);
	if (ssrData !== undefined) {
		// The hit may come from the flat globalThis store a PREVIOUS request left
		// behind (dev-server keeps it warm across requests). The handoff for THIS
		// render is a different channel (per-request sink / per-token slot), so
		// re-emit the value into the current render — otherwise snapshot() comes
		// back empty and the page ships without its ssr-data script.
		if (isServer()) {
			setSsrData(resourceKey, ssrData);
			clearFailureCache(resourceKey);
		}
		settle(handle, ssrData as T);
		writeCache(resourceKey, ssrData);
		return accessor;
	}

	startRequest(handle, false);
	return accessor;
}

export function useFetch<T = unknown>(
	urlOrFn: string | (() => string) | (() => Promise<T>),
	options: UseFetchOptions<T> = {},
): Resource<T> {
	const fetcher = typeof urlOrFn === 'function'
		? async (signal?: AbortSignal): Promise<T> => {
			// A function may be either a URL provider (`() => selectedId`) or a
			// custom fetcher (`async () => data`). Resolve providers through the
			// normal fetch path so SSR URL rewriting and options still apply.
			const result = (urlOrFn as (signal?: AbortSignal) => string | Promise<T>)(signal);
			return typeof result === 'string'
				? createFetcher<T>(result, options)(signal)
				: result;
		}
		: createFetcher<T>(urlOrFn, options);
	const key = options.key || (typeof urlOrFn === 'string' ? urlOrFn : undefined);
	const resource = createResource<T>(fetcher, key, options.into, options);
	return resource;
}

useFetch.text = <T = string>(url: string, options?: Omit<UseFetchOptions<T>, 'body'>): Resource<T> =>
	useFetch<T>(async () => {
		const res = await doFetch(resolveFetchUrl(url), buildRequestInit(options ?? {}));
		if (!res.ok) throw new HttpError(res.status, res.statusText);
		return res.text() as Promise<T>;
	}, {
		...options,
		key: options?.key ?? url,
	});
useFetch.json = <T = unknown>(url: string, options?: Omit<UseFetchOptions<T>, 'body'>): Resource<T> =>
	useFetch<T>(async () => {
		const res = await doFetch(resolveFetchUrl(url), buildRequestInit(options ?? {}));
		if (!res.ok) throw new HttpError(res.status, res.statusText);
		return res.json() as Promise<T>;
	}, {
		...options,
		key: options?.key ?? url,
	});
useFetch.arrayBuffer = <T = ArrayBuffer>(url: string, options?: Omit<UseFetchOptions<T>, 'body'>): Resource<T> =>
	useFetch<T>(async () => {
		const res = await doFetch(resolveFetchUrl(url), buildRequestInit(options ?? {}));
		if (!res.ok) throw new HttpError(res.status, res.statusText);
		return res.arrayBuffer() as Promise<T>;
	}, {
		...options,
		key: options?.key ?? url,
	});

/**
 * Streaming fetch: consumes the response body chunk by chunk and reacts
 * progressively. Each decoded chunk updates the target tracked cell (`into`),
 * so anything subscribed to that cell (e.g. `<Md content={doc} />` or a
 * plain `{doc}` interpolation) re-renders as data arrives. `url` may be a
 * provider function — it is re-evaluated on every fetch (including `refresh`),
 * so switching a tracked path propagates without recreating the resource.
 */
useFetch.stream = (
	urlOrFn: string | (() => string),
	options?: Omit<UseFetchOptions<string>, 'body'> & { into?: Tracked<string>; onChunk?: (chunk: string, total: string) => void },
): Resource<string> => {
	const streamInto = options?.into;
	const streamOnChunk = options?.onChunk;
	const fetcher = (signal?: AbortSignal): Promise<string> => {
		const url = typeof urlOrFn === 'function' ? urlOrFn() : urlOrFn;
		const init = buildRequestInit(options ?? {});
		return doFetch(resolveFetchUrl(url), signal ? { ...init, signal } : init).then(async (res) => {
			if (!res.ok) throw new HttpError(res.status, res.statusText);
			return streamText(res, streamInto, streamOnChunk);
		});
	};
	const key = options?.key ?? (typeof urlOrFn === 'string' ? urlOrFn : undefined);
	const resource = useFetch<string>(fetcher, { ...options, key });
	(resource as Resource<string> & { into?: Tracked<string> }).into = streamInto;
	return resource;
};

export async function resolveSsrResources(): Promise<Record<string, unknown>> {
	const sink = ssrSink;
	if (sink) return { ...sink.snapshot() };
	const promises = (g().__vsk_ssr_promises || []) as Promise<unknown>[];
	if (promises.length === 0) return {};
	await Promise.allSettled(promises);
	const data = (g().__vsk_ssr_data || {}) as Record<string, unknown>;
	delete g().__vsk_ssr_promises;
	delete g().__vsk_ssr_failures;
	return data;
}
