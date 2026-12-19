/**
 * Vesk Runtime Tests — useFetch / createResource
 *
 * Covers: fetch-compatible options (method, headers, JSON body), dedup,
 * staleTime caching, keepPreviousData, retry + backoff, timeout, enabled,
 * mutate(), abort-on-destroy, and the SSR pass-loop integration.
 */
import { useFetch, createResource, mutate, clearSsrData, setSsrData, setSsrSink, getSsrData, HttpError, TimeoutError } from '@vesk/runtime/src/resource';
import type { SsrDataSink } from '@vesk/runtime/src/resource';
import { root, destroy_block } from '@vesk/runtime/src/ripple-blocks';
import { track, get, run_block } from '@vesk/runtime/src/ripple-runtime';
import type { Tracked } from '@vesk/runtime/src/ripple-runtime';

let passed = 0;
let failed = 0;
const errors: Error[] = [];
let asyncChain: Promise<void> = Promise.resolve();

function it(name: string, fn: () => Promise<void> | void): void {
  asyncChain = asyncChain.then(async () => {
    try {
      await fn();
      passed++;
      console.log(`  ✓ ${name}`);
    } catch (e) {
      failed++;
      errors.push(e as Error);
      console.log(`  ✗ ${name}`);
      console.log(`    ${(e as Error).message}`);
    }
  });
}

function expect(value: unknown) {
  return {
    toBe(expected: unknown) {
      if (value !== expected) throw new Error(`Expected ${JSON.stringify(expected)}, got ${JSON.stringify(value)}`);
    },
    toEqual(expected: unknown) {
      if (JSON.stringify(value) !== JSON.stringify(expected))
        throw new Error(`Expected ${JSON.stringify(expected)}, got ${JSON.stringify(value)}`);
    },
  };
}

async function waitFor(cond: () => boolean, timeoutMs = 3000): Promise<void> {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > timeoutMs) throw new Error('waitFor timed out');
    await new Promise(r => setTimeout(r, 5));
  }
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

const originalFetch = globalThis.fetch;
interface FetchCall {
  url: RequestInfo | URL;
  init?: RequestInit;
}

function mockFetch(handler: (call: FetchCall) => Promise<Response>) {
  const calls: FetchCall[] = [];
  (globalThis as any).fetch = (url: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url, init });
    return handler({ url, init: init ?? {} });
  };
  return {
    calls,
    restore: () => {
      (globalThis as any).fetch = originalFetch;
    },
  };
}

function jsonResponse(data: unknown, status = 200): Promise<Response> {
  return Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    statusText: String(status),
    json: () => Promise.resolve(data),
  } as Response);
}

function cleanupGlobals(): void {
  delete (globalThis as any).__vsk_ssr;
  delete (globalThis as any).__vsk_ssr_token;
  delete (globalThis as any).__vsk_ssr_promises;
  delete (globalThis as any).__vsk_ssr_promises_test;
  delete (globalThis as any).__vsk_fetch_inflight;
  delete (globalThis as any).__vsk_fetch_registry;
  delete (globalThis as any).__vsk_fetch_cache;
  delete (globalThis as any).__vsk_ssr_failure_cache;
  delete (globalThis as any).__vesk_ssr_base_url;
  delete (globalThis as any).__vesk_ssr_fetch;
  delete (globalThis as any).__vesk_request;
  clearSsrData();
}

// ============================================================
// Fetch-compatible options (fetch/axios-like usage)
// ============================================================
console.log('\n=== useFetch — fetch/axios-like options ===');

it('passes method, headers, JSON body, credentials to fetch', async () => {
  cleanupGlobals();
  const mock = mockFetch(() => jsonResponse({ ok: true }));
  const res = useFetch<{ ok: boolean }>('/api/echo', {
    method: 'POST',
    headers: { 'X-Custom': 'yes' },
    body: { name: 'vesk' },
    credentials: 'include',
  });
  await waitFor(() => !res.loading);
  expect(mock.calls.length).toBe(1);
  const init = mock.calls[0].init;
  expect(init?.method).toBe('POST');
  expect(init?.credentials).toBe('include');
  expect((init?.headers as Record<string, string>)['Content-Type']).toBe('application/json');
  expect((init?.headers as Record<string, string>)['X-Custom']).toBe('yes');
  expect(init?.body).toBe(JSON.stringify({ name: 'vesk' }));
  expect(res.data).toEqual({ ok: true });
  mock.restore();
});

it('does not JSON-stringify string or FormData-like bodies', async () => {
  cleanupGlobals();
  const mock = mockFetch(() => jsonResponse(null));
  useFetch('/api/raw', { method: 'PUT', body: 'plain text' });
  await waitFor(() => mock.calls.length === 1);
  expect(mock.calls[0].init?.body).toBe('plain text');
  mock.restore();
});

it('forwards the incoming request cookies on same-origin SSR fetches', async () => {
  cleanupGlobals();
  (globalThis as any).__vsk_ssr = true;
  (globalThis as any).__vesk_request = { url: 'http://localhost:3000/dashboard', cookies: { session: 'abc', theme: 'dark' } };
  const mock = mockFetch(() => jsonResponse({ ok: true }));
  useFetch('/api/admin/stats');
  await waitFor(() => mock.calls.length === 1);
  const headers = new Headers((mock.calls[0].init ?? {}).headers as HeadersInit);
  expect(headers.get('cookie')).toBe('session=abc; theme=dark');
  mock.restore();
  delete (globalThis as any).__vesk_request;
});

it('reads the cookie header from a Map-shaped request context', async () => {
  cleanupGlobals();
  (globalThis as any).__vsk_ssr = true;
  (globalThis as any).__vesk_request = {
    url: 'http://localhost:3000/x',
    headers: new Map([['cookie', 'a=1'], ['content-type', 'text/plain']]),
  };
  const mock = mockFetch(() => jsonResponse({ ok: true }));
  useFetch('/api/y');
  await waitFor(() => mock.calls.length === 1);
  const headers = new Headers((mock.calls[0].init ?? {}).headers as HeadersInit);
  expect(headers.get('cookie')).toBe('a=1');
  mock.restore();
  delete (globalThis as any).__vesk_request;
});

it('does not forward cookies to cross-origin SSR fetches', async () => {
  cleanupGlobals();
  (globalThis as any).__vsk_ssr = true;
  (globalThis as any).__vesk_request = { url: 'http://localhost:3000/dashboard', cookies: { session: 'abc' } };
  const mock = mockFetch(() => jsonResponse({ ok: true }));
  useFetch('https://other.example.com/api/x');
  await waitFor(() => mock.calls.length === 1);
  const headers = new Headers((mock.calls[0].init ?? {}).headers as HeadersInit);
  expect(headers.get('cookie')).toBe(null);
  mock.restore();
  delete (globalThis as any).__vesk_request;
});

it('surfaces HTTP errors as HttpError with status', async () => {
  cleanupGlobals();
  const mock = mockFetch(() => jsonResponse({}, 404));
  const res = useFetch('/api/missing');
  await waitFor(() => res.error !== null);
  expect(res.error instanceof HttpError).toBe(true);
  expect((res.error as HttpError).status).toBe(404);
  expect((res.error as HttpError).statusCode).toBe(404);
  mock.restore();
  cleanupGlobals();
});

it('does not retry 4xx errors', async () => {
  cleanupGlobals();
  const mock = mockFetch(() => jsonResponse({}, 403));
  const res = useFetch('/api/forbidden', { retry: 3, retryDelay: 5 });
  await waitFor(() => res.error !== null);
  expect(mock.calls.length).toBe(1);
  mock.restore();
});

// ============================================================
// Retry + timeout
// ============================================================
console.log('\n=== useFetch — retry + timeout ===');

it('retries transient failures with backoff, then succeeds', async () => {
  cleanupGlobals();
  let attempts = 0;
  const mock = mockFetch(() => {
    attempts++;
    if (attempts <= 2) return jsonResponse({}, 500);
    return jsonResponse({ healed: true });
  });
  const res = useFetch<{ healed: boolean }>('/api/flaky', { retry: 2, retryDelay: 10 });
  await waitFor(() => !res.loading);
  expect(mock.calls.length).toBe(3);
  expect(res.data).toEqual({ healed: true });
  mock.restore();
});

it('does not retry non-GET requests', async () => {
  cleanupGlobals();
  let attempts = 0;
  const mock = mockFetch(() => {
    attempts++;
    return jsonResponse({}, 500);
  });
  const res = useFetch('/api/post', { method: 'POST', body: { a: 1 }, retry: 3, retryDelay: 5 });
  await waitFor(() => res.error !== null);
  expect(mock.calls.length).toBe(1);
  mock.restore();
});

it('fails with TimeoutError when the request hangs', async () => {
  cleanupGlobals();
  const mock = mockFetch(() => new Promise<Response>(() => {}));
  const res = useFetch('/api/hang', { timeout: 50 });
  await waitFor(() => res.error !== null, 3000);
  expect(res.error instanceof TimeoutError).toBe(true);
  expect(mock.calls.length).toBe(1);
  mock.restore();
});

// ============================================================
// Dedup
// ============================================================
console.log('\n=== useFetch — dedup ===');

it('shares one in-flight request for the same key', async () => {
  cleanupGlobals();
  const mock = mockFetch(() => jsonResponse({ shared: true }));
  const a = useFetch('/api/shared');
  const b = useFetch('/api/shared');
  await waitFor(() => !a.loading && !b.loading);
  expect(mock.calls.length).toBe(1);
  expect(a.data).toEqual({ shared: true });
  expect(b.data).toEqual({ shared: true });
  mock.restore();
});

it('dedupe: false issues separate requests', async () => {
  cleanupGlobals();
  const mock = mockFetch(() => jsonResponse({ n: 1 }));
  const a = useFetch('/api/sep', { dedupe: false });
  const b = useFetch('/api/sep', { dedupe: false });
  await waitFor(() => !a.loading && !b.loading);
  expect(mock.calls.length).toBe(2);
  mock.restore();
});

// ============================================================
// staleTime caching + keepPreviousData
// ============================================================
console.log('\n=== useFetch — caching ===');

it('reuses cached data within staleTime without refetching', async () => {
  cleanupGlobals();
  const mock = mockFetch(() => jsonResponse({ cached: true }));
  const a = useFetch('/api/cache1', { staleTime: 60000 });
  await waitFor(() => !a.loading);
  expect(mock.calls.length).toBe(1);
  const b = useFetch('/api/cache1', { staleTime: 60000 });
  expect(mock.calls.length).toBe(1);
  expect(b.data).toEqual({ cached: true });
  expect(b.loading).toBe(false);
  mock.restore();
});

it('refetches after staleTime expires', async () => {
  cleanupGlobals();
  const mock = mockFetch(() => jsonResponse({ v: 1 }));
  const a = useFetch('/api/cache2', { staleTime: 30 });
  await waitFor(() => !a.loading);
  await sleep(60);
  const b = useFetch('/api/cache2', { staleTime: 30 });
  expect(mock.calls.length).toBe(2);
  await waitFor(() => !b.loading);
  mock.restore();
});

it('keepPreviousData keeps old data while revalidating', async () => {
  cleanupGlobals();
  let value = 'v1';
  const mock = mockFetch(() => jsonResponse(value));
  const res = useFetch<string>('/api/kpd', { staleTime: 30000, keepPreviousData: true });
  await waitFor(() => !res.loading && res.data === 'v1');
  value = 'v2';
  res.refresh?.();
  expect(res.loading).toBe(true);
  expect(res.data).toBe('v1');
  await waitFor(() => !res.loading);
  expect(res.data).toBe('v2');
  mock.restore();
});

// ============================================================
// mutate + enabled + refresh
// ============================================================
console.log('\n=== useFetch — mutate / enabled / refresh ===');

it('mutate(key, data) updates live resources immediately', async () => {
  cleanupGlobals();
  const mock = mockFetch(() => jsonResponse({ initial: true }));
  const res = useFetch('/api/mut1', { key: 'mut1' });
  await waitFor(() => !res.loading);
  mutate('mut1', { patched: true });
  expect(res.data).toEqual({ patched: true });
  expect(mock.calls.length).toBe(1);
  mock.restore();
});

it('mutate(key) revalidates with a fresh request', async () => {
  cleanupGlobals();
  let value = 'first';
  const mock = mockFetch(() => jsonResponse(value));
  const res = useFetch<string>('/api/mut2', { key: 'mut2' });
  await waitFor(() => !res.loading);
  value = 'second';
  mutate('mut2');
  await waitFor(() => res.data === 'second');
  expect(mock.calls.length).toBe(2);
  mock.restore();
});

it('refresh() bypasses stale cache', async () => {
  cleanupGlobals();
  let value = 'a';
  const mock = mockFetch(() => jsonResponse(value));
  const res = useFetch<string>('/api/ref', { staleTime: 60000 });
  await waitFor(() => !res.loading);
  value = 'b';
  res.refresh?.();
  await waitFor(() => res.data === 'b');
  expect(mock.calls.length).toBe(2);
  mock.restore();
});

it('enabled: false skips the fetch entirely', async () => {
  cleanupGlobals();
  const mock = mockFetch(() => jsonResponse({}));
  const res = useFetch('/api/disabled', { enabled: false });
  expect(mock.calls.length).toBe(0);
  expect(res.loading).toBe(false);
  expect(res.data).toBe(undefined);
  mock.restore();
});

// ============================================================
// Abort on destroy
// ============================================================
console.log('\n=== useFetch — abort on destroy ===');

it('aborts the in-flight request when its block is destroyed', async () => {
  cleanupGlobals();
  let aborted = false;
  const mock = mockFetch(({ init }) =>
    new Promise<Response>((_, reject) => {
      init?.signal?.addEventListener('abort', () => {
        aborted = true;
        reject(new DOMException('aborted', 'AbortError'));
      });
    }),
  );
  const block = root(() => {
    useFetch('/api/abort');
  });
  await sleep(10);
  expect(mock.calls.length).toBe(1);
  expect(aborted).toBe(false);
  destroy_block(block);
  await waitFor(() => aborted);
  mock.restore();
});

it('does not abort when the block re-runs (not destroyed)', async () => {
  cleanupGlobals();
  let resolveFetch: (r: Response) => void = () => {};
  const mock = mockFetch(() => new Promise<Response>(r => { resolveFetch = r; }));
  let res: ReturnType<typeof useFetch>;
  const block = root(() => {
    res = useFetch('/api/rerun');
  });
  await waitFor(() => mock.calls.length === 1);
  run_block(block);
  await sleep(10);
  expect(mock.calls.length).toBe(1);
  resolveFetch(jsonResponse({ ok: 1 }));
  await waitFor(() => !res.loading);
  expect(mock.calls.length).toBe(1);
  expect(res.data).toEqual({ ok: 1 });
  mock.restore();
});

// ============================================================
// SSR integration
// ============================================================
console.log('\n=== useFetch — SSR pass loop ===');

it('tracks promises token-scoped and writes __vsk_ssr_data', async () => {
  cleanupGlobals();
  (globalThis as any).__vsk_ssr = true;
  (globalThis as any).__vsk_ssr_token = 'test-token';
  const mock = mockFetch(() => jsonResponse({ fromServer: true }));
  const res = useFetch('/api/ssr');
  expect(res.loading).toBe(true);
  const key = '__vsk_ssr_promises_test-token';
  const promises = (globalThis as any)[key] as Promise<unknown>[];
  expect(promises.length).toBe(1);
  await Promise.allSettled(promises);
  expect((globalThis as any).__vsk_ssr_data['/api/ssr']).toEqual({ fromServer: true });
  const res2 = useFetch('/api/ssr');
  expect(res2.loading).toBe(false);
  expect(res2.data).toEqual({ fromServer: true });
  expect(mock.calls.length).toBe(1);
  mock.restore();
  cleanupGlobals();
});

it('dedups concurrent SSR requests across components', async () => {
  cleanupGlobals();
  (globalThis as any).__vsk_ssr = true;
  (globalThis as any).__vsk_ssr_token = 'test-token';
  const mock = mockFetch(() => jsonResponse({ x: 1 }));
  useFetch('/api/ssr-dedup');
  useFetch('/api/ssr-dedup');
  const promises = (globalThis as any)['__vsk_ssr_promises_test-token'] as Promise<unknown>[];
  await Promise.allSettled(promises);
  expect(mock.calls.length).toBe(1);
  mock.restore();
  cleanupGlobals();
});

it('setSsrData mirrors into globalThis even when a sink is registered (fork-safe handoff)', async () => {
  cleanupGlobals();
  let sinkWrites: Array<[string, unknown]> = [];
  const fakeSink: SsrDataSink = {
    set: (k, v) => { sinkWrites.push([k, v]); },
    get: () => undefined,
    snapshot: () => Object.fromEntries(sinkWrites),
    clear: () => { sinkWrites = []; },
  };
  setSsrSink(fakeSink);
  try {
    (globalThis as any).__vsk_ssr = true;
    setSsrData('fork-key', { via: 'global' });
    expect(sinkWrites.length).toBe(1);
    expect((globalThis as any).__vsk_ssr_data['fork-key']).toEqual({ via: 'global' });
    // Sink miss falls back to the global mirror
    expect(getSsrData('fork-key')).toEqual({ via: 'global' });
    // getSsrData prefers the sink when it hits
    const answeringSink: SsrDataSink = {
      set: (k, v) => { sinkWrites.push([k, v]); },
      get: () => ({ via: 'sink' }),
      snapshot: () => Object.fromEntries(sinkWrites),
      clear: () => {},
    };
    setSsrSink(answeringSink);
    expect(getSsrData('fork-key')).toEqual({ via: 'sink' });
    setSsrSink(fakeSink);
    clearSsrData();
    expect((globalThis as any).__vsk_ssr_data).toBe(undefined);
    expect(sinkWrites.length).toBe(0);
  } finally {
    setSsrSink(null);
    cleanupGlobals();
  }
});

it('re-emits stale global mirror data into the CURRENT render so the handoff keeps the ssr-data script', async () => {
  // Regression: the dev server keeps `__vsk_ssr_data` warm across requests
  // (the flat channel is never cleared between renders). On request two, a
  // useFetch hits that stale global mirror and settles without re-writing the
  // per-request sink — which left the next render's snapshot() empty and the
  // page without its `/_vesk/ssr-data.js` script.
  cleanupGlobals();
  let requestOneWrites: Array<[string, unknown]> = [];
  const sinkA: SsrDataSink = {
    set: (k, v) => { requestOneWrites.push([k, v]); },
    get: () => undefined,
    snapshot: () => Object.fromEntries(requestOneWrites),
    clear: () => { requestOneWrites = []; },
  };
  setSsrSink(sinkA);
  try {
    (globalThis as any).__vsk_ssr = true;
    // Request one: data lands in the request-one sink + the flat global mirror.
    (globalThis as any).__vsk_ssr_token = 'req-1';
    setSsrData('/api/posts', { id: 1, name: 'Alice' });
    expect(requestOneWrites.length).toBe(1);
    expect((globalThis as any).__vsk_ssr_data['/api/posts']).toEqual({ id: 1, name: 'Alice' });

    // Request two: fresh sink (empty), same stale flat mirror. No fetch should
    // fire — the resource settles from the shared mirror — but the hit MUST be
    // re-emitted into the request-two sink so buildDataScripts finds it.
    let requestTwoWrites: Array<[string, unknown]> = [];
    const sinkB: SsrDataSink = {
      set: (k, v) => { requestTwoWrites.push([k, v]); },
      get: () => undefined,
      snapshot: () => Object.fromEntries(requestTwoWrites),
      clear: () => { requestTwoWrites = []; },
    };
    setSsrSink(sinkB);
    (globalThis as any).__vsk_ssr_token = 'req-2';
    const mock = mockFetch(() => jsonResponse({ shouldNotRun: true }));
    const res = useFetch('/api/posts');
    expect(mock.calls.length).toBe(0);
    expect(res.loading).toBe(false);
    expect(res.data).toEqual({ id: 1, name: 'Alice' });
    expect(requestTwoWrites.some(([k]) => k === '/api/posts')).toBe(true);
    expect(requestTwoWrites[0]).toEqual(['/api/posts', { id: 1, name: 'Alice' }]);
    mock.restore();
  } finally {
    setSsrSink(null);
    cleanupGlobals();
  }
});

it('routes SSR fetches through the __vesk_ssr_fetch hook, not global fetch', async () => {
  cleanupGlobals();
  (globalThis as any).__vsk_ssr = true;
  (globalThis as any).__vesk_ssr_base_url = 'http://localhost:4173';
  const hookCalls: Array<{ url: string; init?: RequestInit }> = [];
  (globalThis as any).__vesk_ssr_fetch = (url: string, init?: RequestInit) => {
    hookCalls.push({ url, init: init ?? {} });
    return Promise.resolve({ ok: true, status: 200, statusText: 'OK', json: () => Promise.resolve({ hooked: true }) } as Response);
  };
  const mock = mockFetch(() => jsonResponse({ wrong: true }));
  const res = useFetch<{ hooked: boolean }>('/api/hooked');
  await waitFor(() => !res.loading);
  expect(hookCalls.length).toBe(1);
  expect(hookCalls[0].url).toBe('http://localhost:4173/api/hooked');
  expect(mock.calls.length).toBe(0);
  expect(res.data).toEqual({ hooked: true });
  mock.restore();
  cleanupGlobals();
});

it('adds the current route as x-vesk-previous-route on same-origin SSR fetches', async () => {
  cleanupGlobals();
  (globalThis as any).__vsk_ssr = true;
  (globalThis as any).__vesk_request = {
    url: new URL('http://localhost/posts?page=2'),
  };
  (globalThis as any).__vesk_ssr_base_url = 'http://127.0.0.1:4173';
  let seen: RequestInit | undefined;
  (globalThis as any).__vesk_ssr_fetch = (url: string, init?: RequestInit) => {
    seen = init;
    return Promise.resolve({ ok: true, status: 200, statusText: 'OK', json: () => Promise.resolve({ ok: true }) } as Response);
  };
  const res = useFetch<{ ok: boolean }>('/api/prev-ssr');
  await waitFor(() => !res.loading);
  expect((seen?.headers as Record<string, string>)['x-vesk-previous-route']).toBe('/posts?page=2');
  cleanupGlobals();
});

it('keeps explicit previous-route headers on SSR fetches', async () => {
  cleanupGlobals();
  (globalThis as any).__vsk_ssr = true;
  (globalThis as any).__vesk_request = {
    url: new URL('http://localhost:4173/posts'),
    resolveUrl(u: string) { return new URL(u, this.url).href; },
  };
  let seen: RequestInit | undefined;
  (globalThis as any).__vesk_ssr_fetch = (url: string, init?: RequestInit) => {
    seen = init;
    return Promise.resolve({ ok: true, status: 200, statusText: 'OK', json: () => Promise.resolve({ ok: true }) } as Response);
  };
  const res = useFetch<{ ok: boolean }>('/api/prev-explicit', {
    headers: { 'x-return-to': '/explicit' },
  });
  await waitFor(() => !res.loading);
  const headers = seen?.headers as Record<string, string>;
  expect(headers['x-return-to']).toBe('/explicit');
  expect(headers['x-vesk-previous-route']).toBe(undefined);
  cleanupGlobals();
});

it('does not add previous-route to cross-origin SSR fetches', async () => {
  cleanupGlobals();
  (globalThis as any).__vsk_ssr = true;
  (globalThis as any).__vesk_request = {
    url: new URL('http://localhost:4173/posts'),
    resolveUrl(u: string) { return new URL(u, this.url).href; },
  };
  let seen: RequestInit | undefined;
  (globalThis as any).__vesk_ssr_fetch = (url: string, init?: RequestInit) => {
    seen = init;
    return Promise.resolve({ ok: true, status: 200, statusText: 'OK', json: () => Promise.resolve({ ok: true }) } as Response);
  };
  const res = useFetch<{ ok: boolean }>('http://other.test/api/prev-cross');
  await waitFor(() => !res.loading);
  expect((seen?.headers as Record<string, string>)['x-vesk-previous-route']).toBe(undefined);
  cleanupGlobals();
});

it('adds the browser path as x-vesk-previous-route on client fetches', async () => {
  cleanupGlobals();
  Object.defineProperty(globalThis, 'location', {
    configurable: true,
    value: {
      href: 'http://localhost:3000/posts?tab=all',
      origin: 'http://localhost:3000',
      pathname: '/posts',
      search: '?tab=all',
      hash: '',
    },
  });
  const mock = mockFetch(() => jsonResponse({ ok: true }));
  const res = useFetch<{ ok: boolean }>('/api/prev-client');
  await waitFor(() => !res.loading);
  expect((mock.calls[0].init?.headers as Record<string, string>)['x-vesk-previous-route']).toBe('/posts?tab=all');
  mock.restore();
  delete (globalThis as any).location;
  cleanupGlobals();
});

it('SSR retries use a fixed delay, not exponential backoff', async () => {
  cleanupGlobals();
  (globalThis as any).__vsk_ssr = true;
  let attempts = 0;
  const mock = mockFetch(() => {
    attempts++;
    if (attempts <= 2) return jsonResponse({}, 500);
    return jsonResponse({ healed: true });
  });
  const started = Date.now();
  const res = useFetch<{ healed: boolean }>('/api/ssr-flaky', { retry: 2, retryDelay: 300 });
  await waitFor(() => !res.loading);
  const elapsed = Date.now() - started;
  expect(mock.calls.length).toBe(3);
  expect(res.data).toEqual({ healed: true });
  // Fixed: 300 + 300 = 600ms. Exponential would be 300 + 600 = 900ms.
  expect(elapsed >= 450).toBe(true);
  expect(elapsed < 850).toBe(true);
  mock.restore();
  cleanupGlobals();
});

it('memoizes failed SSR fetches per render token: re-render passes settle from the recorded error without re-fetching', async () => {
  cleanupGlobals();
  (globalThis as any).__vsk_ssr = true;
  (globalThis as any).__vsk_ssr_token = 'fail-token';
  const promKey = '__vsk_ssr_promises_fail-token';
  const failKey = '__vsk_ssr_failures_fail-token';
  const mock = mockFetch(() => jsonResponse({}, 401));
  const res1 = useFetch('/api/failing');
  expect(res1.loading).toBe(true);
  await Promise.allSettled((globalThis as any)[promKey]);
  await waitFor(() => res1.error !== null);
  expect((res1.error as HttpError).status).toBe(401);
  expect(mock.calls.length).toBe(1);
  // codegen resets the tracked list between re-render passes
  (globalThis as any)[promKey] = [];
  const res2 = useFetch('/api/failing');
  expect(res2.loading).toBe(false);
  expect(res2.error).toBe(res1.error);
  expect((res2.error as HttpError).status).toBe(401);
  // no new promise tracked, no new fetch fired
  expect((globalThis as any)[promKey].length).toBe(0);
  expect(mock.calls.length).toBe(1);
  // the recorded failure is keyed per render token
  expect((globalThis as any)[failKey].get('/api/failing')).toBe(res1.error);
  mock.restore();
  cleanupGlobals();
});

it('negative-caches a failed SSR fetch across render tokens within the failure TTL, then re-attempts', async () => {
  cleanupGlobals();
  (globalThis as any).__vsk_ssr = true;
  (globalThis as any).__vsk_ssr_token = 'token-a';
  const mock = mockFetch(() => jsonResponse({}, 500));
  useFetch('/api/token-scoped', { failureTtl: 60 });
  await waitFor(() => (globalThis as any).__vsk_ssr_failure_cache?.has('/api/token-scoped') === true);
  // per-render memo keyed by render token, cross-request cache keyed by resource key
  expect((globalThis as any)['__vsk_ssr_failures_token-a'].get('/api/token-scoped') !== undefined).toBe(true);
  expect((globalThis as any).__vsk_ssr_failure_cache.has('/api/token-scoped')).toBe(true);
  // next render: fresh token but WITHIN the failure TTL — the previous failure
  // settles from the cross-request negative cache; no new fetch
  (globalThis as any).__vsk_ssr_token = 'token-b';
  (globalThis as any)['__vsk_ssr_promises_token-b'] = [];
  const res = useFetch('/api/token-scoped');
  expect(res.loading).toBe(false);
  expect((res.error as HttpError).status).toBe(500);
  expect(mock.calls.length).toBe(1);
  // once the TTL lapses a new render re-attempts the real fetch
  await sleep(80);
  (globalThis as any).__vsk_ssr_token = 'token-c';
  (globalThis as any)['__vsk_ssr_promises_token-c'] = [];
  const res3 = useFetch('/api/token-scoped');
  expect(res3.loading).toBe(true);
  await Promise.allSettled((globalThis as any)['__vsk_ssr_promises_token-c']);
  await waitFor(() => res3.error !== null);
  expect(mock.calls.length).toBe(2);
  mock.restore();
  cleanupGlobals();
});

it('untokenized SSR settles do not record failures into a shared map', async () => {
  cleanupGlobals();
  (globalThis as any).__vsk_ssr = true;
  delete (globalThis as any).__vsk_ssr_token;
  const mock = mockFetch(() => jsonResponse({}, 500));
  const res = useFetch('/api/untokened');
  await waitFor(() => res.error !== null);
  expect((globalThis as any).__vsk_ssr_failures).toBe(undefined);
  mock.restore();
  cleanupGlobals();
});

it('refresh() (skipCache) bypasses the recorded SSR failure and re-attempts', async () => {
  cleanupGlobals();
  (globalThis as any).__vsk_ssr = true;
  (globalThis as any).__vsk_ssr_token = 'recover-token';
  let attempts = 0;
  const mock = mockFetch(() => {
    attempts++;
    if (attempts === 1) return jsonResponse({}, 500);
    return jsonResponse({ healed: true });
  });
  const res = useFetch<{ healed: boolean }>('/api/recovers');
  await Promise.allSettled((globalThis as any)['__vsk_ssr_promises_recover-token']);
  await waitFor(() => res.error !== null);
  expect(attempts).toBe(1);
  // a fresh render pass (same token) would settle from the memoized error...
  const res2 = useFetch('/api/recovers');
  expect(res2.error).toBe(res.error);
  expect(attempts).toBe(1);
  // ...but an explicit refresh() re-attempts and can recover
  await res.refresh();
  await waitFor(() => res.error === null && res.data !== undefined);
  expect(res.data).toEqual({ healed: true });
  expect(attempts).toBe(2);
  // success clears the cross-request negative cache entry
  expect((globalThis as any).__vsk_ssr_failure_cache.has('/api/recovers')).toBe(false);
  mock.restore();
  cleanupGlobals();
});

it('failureTtl: 0 disables the cross-request negative cache', async () => {
  cleanupGlobals();
  (globalThis as any).__vsk_ssr = true;
  (globalThis as any).__vsk_ssr_token = 'nt-a';
  const mock = mockFetch(() => jsonResponse({}, 500));
  useFetch('/api/nt0', { failureTtl: 0 });
  await waitFor(() => (globalThis as any)['__vsk_ssr_failures_nt-a']?.get('/api/nt0') !== undefined);
  expect((globalThis as any).__vsk_ssr_failure_cache).toBe(undefined);
  (globalThis as any).__vsk_ssr_token = 'nt-b';
  (globalThis as any)['__vsk_ssr_promises_nt-b'] = [];
  const res = useFetch('/api/nt0', { failureTtl: 0 });
  expect(res.loading).toBe(true);
  await Promise.allSettled((globalThis as any)['__vsk_ssr_promises_nt-b']);
  await waitFor(() => res.error !== null);
  expect(mock.calls.length).toBe(2);
  mock.restore();
  cleanupGlobals();
});

it('does not negative-cache aborted SSR requests', async () => {
  cleanupGlobals();
  (globalThis as any).__vsk_ssr = true;
  (globalThis as any).__vsk_ssr_token = 'abort-token';
  const abortErr = Object.assign(new Error('aborted'), { name: 'AbortError' });
  const mock = mockFetch(() => Promise.reject(abortErr));
  const res = useFetch('/api/never-abort', { failureTtl: 60_000 });
  // aborts clear loading without surfacing an error (abortThrow: false default)
  await waitFor(() => !res.loading);
  expect(res.error).toBe(null);
  // an empty or absent failure cache either way records nothing for aborts
  expect((globalThis as any).__vsk_ssr_failure_cache?.has('/api/never-abort')).toBe(false);
  mock.restore();
  cleanupGlobals();
});

// ============================================================
// Awaitable API (await useFetch() resolves to the data)
// ============================================================
console.log('\n=== useFetch — awaitable API ===');

it('await useFetch() resolves to the raw response data', async () => {
  cleanupGlobals();
  const mock = mockFetch(() => jsonResponse({ hello: 'world' }));
  const posts = await useFetch<{ hello: string }>('/api/await-json');
  expect(posts).toEqual({ hello: 'world' });
  expect(mock.calls.length).toBe(1);
  mock.restore();
});

it('returns a real Promise with catch, finally, and Promise.all support', async () => {
  cleanupGlobals();
  const mock = mockFetch(() => jsonResponse({ real: true }));
  const res = useFetch<{ real: boolean }>('/api/real-promise');
  expect(res instanceof Promise).toBe(true);
  const caught = await res.catch(() => null);
  expect(caught).toEqual({ real: true });
  let finalized = false;
  const data = await res.finally(() => { finalized = true; });
  expect(data).toEqual({ real: true });
  expect(finalized).toBe(true);
  const all = await Promise.all([res]);
  expect(all).toEqual([{ real: true }]);
  mock.restore();
});

it('rejects through the real Promise API on HTTP failure', async () => {
  cleanupGlobals();
  const mock = mockFetch(() => jsonResponse({}, 500));
  const res = useFetch('/api/real-promise-500');
  let thrown: unknown;
  try {
    await res.finally(() => {});
  } catch (e) {
    thrown = e;
  }
  expect(thrown instanceof HttpError).toBe(true);
  expect((thrown as HttpError).status).toBe(500);
  mock.restore();
});

it('await useFetch() rejects with HttpError on HTTP failure', async () => {
  cleanupGlobals();
  const mock = mockFetch(() => jsonResponse({}, 500));
  let thrown: unknown;
  try {
    await useFetch('/api/await-500');
  } catch (e) {
    thrown = e;
  }
  expect(thrown instanceof HttpError).toBe(true);
  expect((thrown as HttpError).status).toBe(500);
  mock.restore();
});

it('await useFetch() rejects with the settle error when already failed', async () => {
  cleanupGlobals();
  const mock = mockFetch(() => jsonResponse({}, 404));
  const res = useFetch('/api/await-404');
  await waitFor(() => res.error !== null);
  let thrown: unknown;
  try {
    await res;
  } catch (e) {
    thrown = e;
  }
  expect(thrown instanceof HttpError).toBe(true);
  mock.restore();
});

it('useFetch.json rejects with HttpError on non-ok response', async () => {
  cleanupGlobals();
  const mock = mockFetch(() => jsonResponse({ error: 'upstream' }, 502));
  const res = useFetch.json<{ version: string }>('/api/registry');
  await waitFor(() => res.error !== null);
  expect(res.error instanceof HttpError).toBe(true);
  expect((res.error as HttpError).status).toBe(502);
  expect(res.data).toBe(undefined);
  mock.restore();
});

it('useFetch.text rejects with HttpError on non-ok response', async () => {
  cleanupGlobals();
  const mock = mockFetch(() => jsonResponse('denied', 403));
  const res = useFetch.text('/api/secret');
  await waitFor(() => res.error !== null);
  expect(res.error instanceof HttpError).toBe(true);
  expect((res.error as HttpError).status).toBe(403);
  expect(res.data).toBe(undefined);
  mock.restore();
});

it('exposes sync data/loading/error getters and is not callable', async () => {
  cleanupGlobals();
  const mock = mockFetch(() => jsonResponse({ live: true }));
  const res = useFetch<{ live: boolean }>('/api/await-live');
  expect(res.loading).toBe(true);
  expect(res.data).toBe(undefined);
  expect(typeof (res as unknown as () => unknown)).toBe('object');
  const data = await res;
  expect(data).toEqual({ live: true });
  expect(res.loading).toBe(false);
  expect(res.data).toEqual({ live: true });
  expect(res.error).toBe(null);
  mock.restore();
});

it('await useFetch() waits for a slow request', async () => {
  cleanupGlobals();
  let resolveFetch: (r: Response) => void = () => {};
  const mock = mockFetch(() => new Promise<Response>(r => { resolveFetch = r; }));
  const pending = useFetch<string>('/api/await-slow');
  let settled = false;
  const awaited = (async () => { const d = await pending; settled = true; return d; })();
  await sleep(30);
  expect(settled).toBe(false);
  expect(pending.loading).toBe(true);
  resolveFetch(jsonResponse('finally'));
  expect(await awaited).toBe('finally');
  expect(pending.loading).toBe(false);
  expect(pending.data).toBe('finally');
  mock.restore();
});

it('useFetch.json resolves relative URLs and awaits cleanly', async () => {
  cleanupGlobals();
  (globalThis as any).__vesk_ssr_base_url = 'http://localhost:4173';
  const mock = mockFetch(() => jsonResponse({ rel: true }));
  const data = await useFetch.json<{ rel: boolean }>('/api/rel');
  expect(mock.calls[0].url).toBe('http://localhost:4173/api/rel');
  expect(data).toEqual({ rel: true });
  delete (globalThis as any).__vesk_ssr_base_url;
  mock.restore();
});

it('useFetch resolves relative URLs against __vesk_ssr_base_url on SSR without resolveUrl', async () => {
  cleanupGlobals();
  (globalThis as any).__vsk_ssr = true;
  (globalThis as any).__vesk_ssr_base_url = 'http://localhost:4173';
  const mock = mockFetch(() => jsonResponse({ base: true }));
  const res = useFetch<{ base: boolean }>('/api/base');
  await waitFor(() => !res.loading);
  expect(mock.calls.length).toBe(1);
  expect(mock.calls[0].url).toBe('http://localhost:4173/api/base');
  expect(res.data).toEqual({ base: true });
  mock.restore();
  cleanupGlobals();
});

it('useFetch does not fall back to http://localhost when no request context exists on SSR', async () => {
  cleanupGlobals();
  (globalThis as any).__vsk_ssr = true;
  // deliberately no __vesk_request and no __vesk_ssr_base_url
  const seen: string[] = [];
  const mock = mockFetch(async ({ url }) => {
    seen.push(String(url));
    return jsonResponse({ ok: true });
  });
  const res = useFetch<{ ok: boolean }>('/api/no-context');
  await waitFor(() => !res.loading);
  // the bare relative URL must be passed through, never rewritten to localhost
  expect(seen.length).toBe(1);
  expect(seen[0]).toBe('/api/no-context');
  expect(String(seen[0]).includes('localhost')).toBe(false);
  expect(res.data).toEqual({ ok: true });
  mock.restore();
  cleanupGlobals();
});

// ============================================================
// createResource (fn form) + into
// ============================================================
console.log('\n=== createResource — fn form + into ===');

it('writes resolved data into a tracked cell via createResource', async () => {
  cleanupGlobals();
  const cell = track<unknown[]>([]);
  createResource(async () => [{ id: 1 }], 'posts', cell);
  await waitFor(() => (get(cell as Tracked) as unknown[]).length === 1);
  expect(get(cell as Tracked)).toEqual([{ id: 1 }]);
});

// ============================================================
// useFetch.stream — progressive chunks into a cell
// ============================================================
console.log('\n=== useFetch.stream — progressive stream chunks ===');

function streamBody(chunks: string[], delayMs = 4): ReadableStream {
  const encoder = new TextEncoder();
  return new ReadableStream({
    async start(controller) {
      for (const c of chunks) {
        controller.enqueue(encoder.encode(c));
        await sleep(delayMs);
      }
      controller.close();
    },
  });
}

function streamingResponse(chunks: string[], status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: String(status),
    body: streamBody(chunks),
    text: () => Promise.resolve(chunks.join('')),
  } as unknown as Response;
}

it('streams chunks into the tracked `into` cell progressively', async () => {
  cleanupGlobals();
  const cell = track('');
  const chunks = ['# Hello', '\n\nworld', '!'];
  const totals: string[] = [];
  const mock = mockFetch(() => Promise.resolve(streamingResponse(chunks)));
  useFetch.stream('/api/doc', { into: cell, onChunk: (_c, total) => { totals.push(total); } });
  await waitFor(() => (get(cell) as string).length === '# Hello\n\nworld!'.length, 5000);
  expect(get(cell)).toBe('# Hello\n\nworld!');
  expect(mock.calls.length).toBe(1);
  expect(mock.calls[0].url).toBe('/api/doc');
  // progressive delivery: at least one intermediate total before the last
  if (totals.length < 2) throw new Error(`expected intermediate chunks, got ${totals.length} total(s)`);
  expect(totals[totals.length - 1]).toBe('# Hello\n\nworld!');
  mock.restore();
});

it('re-evaluates URL-provider functions on refresh (stale-URL fix)', async () => {
  cleanupGlobals();
  const cell = track('');
  let path = '/a.md';
  const mock = mockFetch(({ url }) => Promise.resolve(streamingResponse([`# ${url}`])));
  const res = useFetch.stream(() => path, { key: 'doc', into: cell });
  await waitFor(() => (get(cell) as string).includes('/a.md', 0), 5000);
  expect(mock.calls[0].url).toBe('/a.md');
  path = '/b.md';
  res.refresh();
  await waitFor(() => (get(cell) as string).includes('/b.md', 0), 5000);
  expect(mock.calls[mock.calls.length - 1].url).toBe('/b.md');
  expect((res as any).into).toBe(cell);
  mock.restore();
});

it('streams through the SSR fetch hook with base-url resolution', async () => {
  cleanupGlobals();
  (globalThis as any).__vsk_ssr = true;
  (globalThis as any).__vesk_ssr_base_url = 'http://localhost:4173';
  const seen: string[] = [];
  (globalThis as any).__vesk_ssr_fetch = (url: string) => {
    seen.push(url);
    return Promise.resolve(streamingResponse(['p1', 'p2']));
  };
  const cell = track('');
  const res = useFetch.stream('/api/docs/stream', { into: cell });
  await waitFor(() => !res.loading, 5000);
  expect(seen.length).toBe(1);
  expect(seen[0]).toBe('http://localhost:4173/api/docs/stream');
  expect(get(cell)).toBe('p1p2');
  expect((globalThis as any).__vsk_ssr_data?.['/api/docs/stream']).toBe('p1p2');
  cleanupGlobals();
});

it('accepts a URL provider and re-evaluates it on refresh', async () => {
  cleanupGlobals();
  let path = '/api/provider/a';
  const mock = mockFetch((call) => jsonResponse({ url: call.url }));
  const res = useFetch<{ url: string }>(() => path);
  await waitFor(() => !res.loading);
  expect(mock.calls[0].url).toBe('/api/provider/a');
  path = '/api/provider/b';
  res.refresh();
  await waitFor(() => mock.calls.length === 2 && !res.loading);
  expect(mock.calls[1].url).toBe('/api/provider/b');
  expect(res.data).toEqual({ url: '/api/provider/b' });
  mock.restore();
  cleanupGlobals();
});

// Summary
await asyncChain;
console.log(`\n${'='.repeat(50)}`);
console.log(`Results: ${passed} passed, ${failed} failed, ${passed + failed} total`);
if (failed > 0) {
  for (const e of errors) {
    console.log(`  FAIL: ${e.name} — ${e.message}`);
  }
  process.exit(1);
} else {
  console.log('All resource tests passed!');
}
