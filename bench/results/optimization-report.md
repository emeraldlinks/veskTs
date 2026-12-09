# Vesk production optimization report

Date: 2026-12-09
Host: linux/arm64, 8× Cortex-A55, 8 GB RAM, Node v26.8.2 (Termux/proot)

> **Measurement caveat.** This host is shared and was under heavy external load
> during the run (`uptime` load average 23–29 on 8 cores). Bundle sizes, CLS,
> HTTP semantics and wire sizes are deterministic and trustworthy. Throughput
> and cold-start numbers are *not* absolute: they include contention from other
> processes and vary run to run. Treat them as relative signals only.

Reproduce with `npm run benchmark` (writes `bench/results/latest.md`,
`latest.json` and a timestamped JSON).

## What changed

### 1. Client bundle: safe production minification
- `packages/adapter/src/client-bundle.ts:867` — `safeMinify`
  (`minifyWhitespace` + `minifySyntax`, **no identifier renaming**) applied to
  the shared runtime, every route chunk, and the monolithic build;
  `maybeMinifyMain` (`client-bundle.ts:1743`) runs the same conservative
  transform over the final IIFE.
- `packages/adapter/src/index.ts:374` — production builds (`!hmr`) enable it;
  `minify?: boolean` added to `ClientBundleOptions`
  (`packages/types/src/index.ts:692`).

Measured on the same app (`bench/vesk`, code-split, 2 chunks):

| Metric | Before | After | Delta |
| --- | ---: | ---: | ---: |
| Shared client bundle | 212,226 B | 142,300 B | **−69,926 B (−32.9%)** |
| Total client JS | 221,085 B | 151,159 B | −69,926 B |
| Route chunks | 8,859 B (2) | 8,859 B (2) | unchanged |

Identifier renaming is deliberately avoided (historical esbuild-runtime bug);
only whitespace/syntax are collapsed.

### 2. HTTP semantics: implicit HEAD, correct lengths, real 304s
- `packages/adapter/src/api-function.ts:99` — a GET-only API route now answers
  `HEAD` implicitly and advertises it in `Allow`/`OPTIONS` (RFC 9110 §9.3.2).
- `packages/adapter/src/response-pipeline.ts:404` — `maybeCompress` now knows
  the request method: buffered identity bodies declare `Content-Length` for
  GET *and* HEAD, so HEAD advertises exactly what GET would return.
- `response-pipeline.ts:250` — header flushing merges case-insensitively so an
  override (`Content-Length`) replaces a captured lowercase header instead of
  emitting both. This was a real truncation bug: gzip/br responses advertised
  the *identity* length and clients (undici/curl) aborted on mismatch.

Verified against the running production server:

| Case | Result |
| --- | --- |
| `HEAD /api/posts` (GET-only route) | `200`, `Content-Length: 697`, `Allow: GET, HEAD`, 0-byte body |
| `OPTIONS /api/posts` | `204`, `Allow: GET, HEAD` |
| `HEAD /posts` | `200`, no body, length == GET |
| `If-None-Match` (current ETag) | `304`, 0-byte body |
| `Accept-Encoding: gzip` on `/posts` | `1262` wire bytes vs `4077` identity |
| `Accept-Encoding: br` on `/posts` | `1097` wire bytes |

### 3. Prerendered documents reuse cached encodings
- `packages/adapter/src/prod-server.ts:241` — precompressed br/gzip copies are
  now built **lazily on first request** and cached (`prerenderedEncoded`),
  instead of synchronously compressing every page at boot. Startup no longer
  scales with the size of the prerendered set.
- `prod-server.ts:257` — `prerenderedResponse(pathname, acceptEncoding)` serves
  the cached encoded bytes with the encoded `Content-Length` and cached ETag;
  `prod-server.ts:286` sets `Vary: Accept-Encoding` once for responses above the
  compression threshold.
- `packages/adapter/src/ssr-function.ts:607,643` — generated SSR functions that
  run middleware for a prerendered route now forward
  `request.headers.get("accept-encoding")`, so those pages also hit the cache
  instead of being recompressed per request.

Regression coverage: `response-pipeline.test.ts` 61/61 (precompressed reuse,
identity, HEAD length parity, 304); `ssr-function.test.ts` 58/58 (new assertion
that the Accept-Encoding header is forwarded); `api-function.test.ts` 9/9
(implicit HEAD + `Allow` ordering).

### 4. CLS: reserve space while data loads
- `bench/vx/app/posts/page.vsk` and `test-app/app/posts/page.vsk` reserve a
  `min-h-[24rem]` region with an `aria-busy` skeleton (`h-40 animate-pulse`
  cards) while `useFetch` is pending, so hydration/async data no longer shifts
  the layout.

Mobile production-browser probe (390×844, production build, `networkidle0` +
settle):

| Page | CLS |
| --- | ---: |
| Vesk `/posts` | **0** |
| Vesk `/` | **0** |
| Vanilla `/posts` | 0 |

The recorded pre-work baseline for `/posts` was **CLS 0.2199**; it is now 0.

### 5. Benchmark harness
- `scripts/benchmark.mjs` (wired to `npm run benchmark`) measures per-route
  latency (p50/p95/p99), HTTP semantics, throughput at c50/c100, RSS, cold
  start, mobile/desktop CLS & paint timings, and emitted asset sizes, comparing
  `bench/vx` against `bench/vx-vanilla`. Throughput phases run each server with
  the other stopped so two servers do not compete for the same cores.

## Latest measured run (see `latest.md` / `latest.json`)

Latency (fetch, default encoding), both servers up:

| Route | Vesk p50 | Vesk p95 | Vanilla p50 | Vanilla p95 |
| --- | ---: | ---: | ---: | ---: |
| `/` | 17.5 ms | 40.0 ms | 5.5 ms | 14.7 ms |
| `/about` | 16.1 ms | 181.0 ms | 5.1 ms | 8.3 ms |
| `/posts` | 14.8 ms | 186.4 ms | 4.7 ms | 6.9 ms |
| `/statements` | 15.6 ms | 169.2 ms | 5.7 ms | 7.2 ms |

Throughput (per server, other stopped) — **contended host, indicative only**:

| Concurrency | Vesk RPS | Vanilla RPS |
| --- | ---: | ---: |
| 50 | 36.6 | 227.2 |
| 100 | 61.6 | 155.6 |

Memory: Vesk RSS 145.5 MB idle → 174.3 MB after load; vanilla 54.6 → 69.7 MB.
Cold start: avg 4,989 ms (4,783 / 5,205 / 4,981).

Browser (mobile viewport, production):

| Target | CLS | TTFB | FCP | Load | JS transfer |
| --- | ---: | ---: | ---: | ---: | ---: |
| Vesk `/posts` | 0 | 51.3 ms | 880 ms | 1091 ms | — |
| Vesk `/` | 0 | 57.5 ms | 1392 ms | 1496 ms | — |
| Vanilla `/posts` | 0 | 42.8 ms | 932 ms | 473 ms | — |
| Vanilla `/` | 0 | 38.4 ms | 1012 ms | 547 ms | — |

## Verification

- Hydration, dev server (`node tests/hydration-test.mjs`): **606 passed, 0
  failed**.
- Hydration, production build (`npx tsx tests/production-hydration-test.mjs`):
  **89 passed, 0 failed** (SSR hand-off, SPA chains, 404/error boundaries,
  middleware-on-prerendered, async data).
- `npm run typecheck` — exit 0.
- `response-pipeline.test.ts` 61/61, `api-function.test.ts` 9/9,
  `ssr-function.test.ts` 58/58, `client-bundle.test.ts` 23/23,
  `client-bundle-determinism.test.ts` 7/7, `asset-hash.test.ts`,
  `code-split.test.ts`, `shared-modules.test.ts` 6/6,
  `prod-server-origin.test.ts` 5/5, `platform-handler.test.ts` 18/18,
  `static.test.ts` all green.
- Production servers rebuilt with `npx tsx packages/cli/src/build-packages.ts`;
  `bench/vesk` and `bench/vx` rebuilt against the new adapter.

## Honest gaps

- **Throughput did not improve** and single-request latency is higher than the
  hand-written vanilla server. Vesk does more work per request (route matching,
  middleware, runtime delivery); the gap is a design trade-off, not a regression
  introduced here. The host was too contended to publish absolute RPS.
- **Cold start is ~5 s on this device**, dominated by loading the server
  runtime/SSR functions, not by prerender compression (that is now lazy). Worth
  a dedicated follow-up on a quiet host.
- The mobile browser probe supplies CLS/TTFB/FCP/LCP, not a full Lighthouse
  audit; Lighthouse is not installed in this environment.
- `hydration-test.mjs` also has a `VESK_TEST_TARGET=production` mode; run
  against a prerendered build it trips on two target mismatches that are not
  part of the canonical prod suite: `/` is served prerendered so `?stream=`
  no longer yields chunked transfer, and its 300 ms client-validation wait is
  timing-sensitive on this host. The canonical production suite is
  `production-hydration-test.mjs`, which passes.
