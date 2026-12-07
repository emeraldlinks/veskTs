# Handoff: Automatic SSG + Production Hydration Verification

## Objective

Complete the Vesk performance improvements, especially automatic static generation, without breaking hydration, layouts, islands, or Vesk's compiler-first philosophy.

## Work Completed

### Automatic SSG

- Updated `packages/adapter/src/static.ts`.
- Literal, non-dynamic, non-catch-all routes are now automatically prerendered when `ssg: {}` is enabled.
- Dynamic/catch-all routes remain SSR/ISR candidates.
- Explicit `getStaticProps` and `getStaticPaths` behavior remains supported.
- Added `packages/adapter/src/static.test.ts`.
- Focused test passes:
  - literal routes prerender;
  - dynamic routes do not prerender.

### Test app dependency workflow

- Rebuilt framework packages with `npx tsx packages/cli/src/build-packages.ts`.
- Repacked framework packages and placed them in `test-app/tarballs/`.
- Reinstalled test-app dependencies from the tarballs.
- Test-app production build now completes and reports 29 prerendered pages.

### Test-app build fixes

- Exported `BrokenComp` in `test-app/app/broken/broken-comp.vsk`.
- Exported `Badge` in `test-app/app/components/Badge.vsk`.
- Exported `SharedCounter` in `test-app/components/SharedCounter.vsk`.
- Added explicit primitive/leaf props interfaces in `test-app/app/components/primitives.vsk`.
- Avoided nested module-level TrackDecl rewriting in `PrimCounter` and used a plain raw `Tracked` cell with `.get()`.
- Updated `packages/runtime/src/form.ts` so `FieldProps.children` and `FormProps.children` accept compiler-generated child arrays.
- Rebuilt/repacked runtime and performed clean test-app installs.

### Benchmark app

- Packed and installed source framework packages into `/home/joechristophers/Desktop/main/vx`.
- `vx` now builds successfully with `vesk build: ssg -> prerendered/ (5 pages)`.
- `/`, `/about`, `/blog`, `/posts`, and `/statements` are registered in `.vesk/config.json` and generated under `.vesk/prerendered/`.

## Current Production Build State

Test app build succeeds with:

- 29 prerendered routes.
- Dynamic routes remain SSR.
- 1 external component found.
- Layout, API, middleware, events, static assets, docs, SEO, and client chunks generated.

Automatic SSG intentionally skips or fails pages when they cannot be rendered without live request/data context. The build currently reports failures for routes that use:

- relative `useFetch()` calls at build time;
- route-specific unavailable data layers;
- unresolved local component registrations in build-only SSG rendering;
- QR or other runtime-only module values.

These failures are logged but do not fail the build. They should become route opt-out decisions or explicit build-time SSR context, not silent skips.

## Hydration State / Known Risk

Production hydration is not yet fully confirmed. A browser attempt was made with the test app on port 3012, but the process/browser portion was interrupted and no final pass/fail summary is available.

The remaining risk is that automatic SSG can produce HTML correctly but hydrate it against a different layout/page path or omit a client bootstrap.

Before treating SSG as complete, verify:

- root layout remains intact;
- page markers are claimed exactly once;
- full reload hydrates static and interactive routes;
- SPA navigation hydrates into the same layout slot;
- no fresh-node/twin SSR elements appear;
- prerendered route scripts and chunks exist and load;
- dynamic route fallback remains SSR;
- static routes do not execute unnecessary SSR/request logic;
- hydration tests pass in production mode.

## Required Next Commands

Run from `/home/joechristophers/Desktop/vesk`:

```bash
npx tsx packages/cli/src/build-packages.ts
npm run typecheck
npx tsx packages/adapter/src/static.test.ts
```

Run the test-app build:

```bash
cd test-app
npm run build
npm run start -- --port 3012
```

From another terminal, find Chromium and run:

```bash
cd /home/joechristophers/Desktop/vesk
CHROMIUM_PATH=/path/to/chromium \
VESK_TEST_TARGET=production \
BASE=http://localhost:3012 \
node tests/hydration-test.mjs
```

If Chromium is unavailable at a standard location, the repository probe has a default Termux path:

```text
/data/data/com.termux/files/usr/bin/chromium-browser
```

## Files to Inspect First

- `packages/adapter/src/static.ts`
- `packages/adapter/src/static.test.ts`
- `packages/runtime/src/form.ts`
- `packages/compiler/src/server-render.ts`
- `packages/adapter/src/prod-server.ts`
- `packages/adapter/src/ssr-function.ts`
- `test-app/app/components/primitives.vsk`
- `test-app/app/actions/page.vsk`
- `test-app/app/broken/broken-comp.vsk`
- `test-app/app/comp-test/page.vsk`
- `test-app/components/SharedCounter.vsk`
- `test-app/dist/config.json`
- `test-app/dist/prerendered/`

## Critical Remaining Fixes

1. Automatic SSG must preserve imports/component registry.
   - Build-only SSG currently loses some imported components despite a successful normal SSR build.
   - `broken`, `comp-test`, and `root-components` are known examples.

2. Build-time `useFetch()` needs a safe SSG policy.
   - Relative URLs fail outside a running server.
   - Add build-time origin/data dispatch or explicit route opt-out.

3. `dataerror` and QR routes need explicit opt-out/dynamic classification.
   - They should not appear as silently failed SSG candidates if their behavior requires runtime data or browser-only libraries.

4. Static route classification must be AST-based and explicit.
   - Do not infer all literal routes as static from source text alone.
   - Add route metadata/opt-out support so middleware, data fetching, browser-only behavior, and runtime parameters are classified reliably.

5. SSG output must be tested with layout chains and hydration.
   - Verify root layout, standalone layout, nested layout, dynamic layout, marker identity, and SPA navigation.

6. Fix the Posts resource warning.
   - `const postsResource = useFetch(...)` is computed once in the affected test app and benchmark; bindings should inline or use `derived()` if required.

7. Do not stop at green build output.
   - The final gate is:
     - clean typecheck/build;
     - 29 test-app prerendered pages or explicit expected exclusions;
     - browser hydration pass;
     - no layout/footer order drift;
     - no twins or orphaned SSR nodes;
     - `vx` production server still hydrates and serves all prerendered routes;
     - benchmark rerun shows SSG improvement while retaining hydration.

## Optimization Roadmap to Exceed Next.js

These targets are for future implementation and benchmark validation; they are not all
currently true in v0.8.13. Treat percentage claims as goals until reproducible runs pass.

### 1. Compiler-determined static delivery

- Automatically classify literal routes as SSG only when the page/layout data graph is
  proven build-time-safe.
- Prerender HTML and metadata once, then serve files directly before middleware, route
  module loading, SSR store setup, or compression work.
- Emit immutable, content-hashed static assets and a short static-route manifest.
- Cache prerendered HTML in memory for zero-disk-file lookups on repeated requests.
- Add a production static fast path before middleware unless middleware is configured.
- Expected gain: sub-millisecond route dispatch on warm local production requests and
  roughly 2–20 ms warm page TTFB over loopback, matching or beating Next.js static output.

### 2. Zero-JS static subtrees

- Detect fully static components in the compiler IR and emit no hydration markers, effect
  registration, or client bundle code for them.
- Keep hydration only around tracked state, event handlers, islands, and dynamic lists.
- Split route chunks so static pages load no shared reactive runtime unless it is actually
  required.
- Vesk advantage: compiled static-DOM IR can statically prove that a subtree is inert.
  Next.js usually ships React runtime/hydration machinery around client boundaries; Vesk
  can require even less JavaScript for zero-interactive pages.
- Weakness: incorrect static analysis may leave stale HTML or under-hydrate interactive
  regions. Mitigate with compiler provenance, strict tree tests, hydration audits, and
  production browser probes.

### 3. Fine-grained hydration instead of component/VDOM reconciliation

- Adopt existing SSR nodes through keyed markers and update only tracked text/attributes.
- Hydrate only islands in the initial viewport.
- Hydrate offscreen islands on idle or viewport intersection with cancellation on SPA nav.
- Retain the layout shell while replacing only route-owned regions.
- Vesk advantage: no virtual-DOM reconciliation pass and no full React tree hydration.
- Weakness: hydration ownership and marker correctness are structurally harder.
  Mitigate with ownership transfer, audit/strict mode, twin detection, and nested-layout
  tests already planned in `Hydrate-Todo.md`.

### 4. Layout and route fragment caching

- Cache compiled layout/page plans by source hash and build ID.
- Cache layout HTML for static layouts and route fragments for partially static pages.
- Compose cached layout fragments with route output instead of rerendering the full layout
  chain on every ISR/SSR request.
- Use keyed invalidation for file, dependency, plugin, CSS, and config changes.
- Vesk advantage: layouts are compiler IR and can be reused as fragments, unlike a runtime
  reconciliation model.

### 5. Streaming with a fast shell

- Send navigation chrome, CSS metadata, and static page sections before slow resources.
- Preserve a markerless shell and stream island/async boundaries in DOM order.
- Await or defer resources based on `useFetch({ ssr: 'wait' | 'defer' })`.
- Cancel deferred rendering after navigation or disconnect.
- Weakness: streaming markers and layout slot ownership can duplicate or misplace nodes.
  Mitigate with yielded boundaries, per-request ownership, liveness guards, and browser
  navigation probes.

### 6. In-process relative API dispatch

- Resolve `/api/...` fetches inside the SSR process instead of loopback HTTP.
- Deduplicate identical SSR/API keys within one request and across the in-flight window.
- Reuse prepared route modules and validated typed request objects.
- Propagate abort signals and request context without escaping security boundaries.
- Vesk advantage: API and page graph awareness is available to the compiler/adapter,
  enabling route-level dispatch with less network and parsing overhead.
- Weakness: incorrect context or cookie leakage between nested requests.
  Mitigate with request-scoped AsyncLocalStorage, a private dispatch bridge, and tests for
  cookies, rewrites, middleware, params, and mutations.

### 7. Route-aware bundle analysis and budgets

- Report static, interactive, and hydration bytes separately for every route.
- Compare first-load JS, route chunk JS, CSS, SSR HTML, and prerendered HTML.
- Enforce `perf-budget.json` per route instead of only for the whole app.
- Detect accidental runtime imports, duplicate chunks, and hydration work in static pages.
- Vesk advantage: one compiler/IR can identify exact client dependencies before bundling.

### 8. SSR and ISR cache tiers

- Add build/static cache, memory cache, disk cache, and optional distributed cache.
- Use stale-while-revalidate for expired ISR pages; coalesce in-flight revalidation.
- Index pages by path and tags, and invalidate by exact path, prefix, or tag.
- Keep stale content on revalidation failure rather than serving a 500.
- Persist cache state where supported by the deployment platform.
- Weakness: stale/distributed semantics add cache consistency and memory problems.
  Mitigate with explicit revalidate values, tag registries, single-flight locks, and
  cache observability.

### 9. Edge/static platform specialization

- Emit platform-native static outputs for Node, Vercel, Netlify, Cloudflare, Deno, and
  AWS instead of running a generic SSR shim.
- Serve prerendered files through each platform's CDN/cache layer.
- Split server runtime, route functions, and API functions minimally.
- Vesk advantage: the build manifest already describes routes, prerendered files, APIs,
  middleware, and assets, permitting stronger deployment specialization.

### 10. Build-time dead-code and dependency elimination

- Tree-shake hydration helpers, router code, and runtime modules by route capability.
- Inline tiny static islands and avoid framework runtime where a DOM effect is unnecessary.
- Drop development diagnostics, HMR clients, docs, and debug strings from production.
- Eliminate duplicate runtime copies between route chunks and shared chunks.
- Weakness: aggressive tree-shaking can miss dynamic registry or string-generated component
  dependencies. Mitigate with registry-aware closure analysis and strict-build mode.

## Vesk Advantages Over Next.js

- **Fine-grained direct DOM updates:** no virtual-DOM reconciliation pass for tracked values.
- **Compiler-visible static DOM:** static subtrees can contain markers/code only when the IR
  proves they need hydration.
- **Explicit islands:** interactivity is opt-in instead of inferred by React client boundaries.
- **No framework state setter pair:** `const &[value] = track(initial)` preserves direct,
  typed writes and can be analyzed in the compiler.
- **Typed file routes and APIs:** route/API SSR behavior originates from the same build graph.
- **Smaller conceptual runtime:** Vesk can exclude reconciliation, hook dispatch, fiber-like
  scheduling, and virtual-node construction from the delivered runtime.
- **Hydration byte/runtimes are route-aware:** a route can ship only the runtime operations
  it actually uses.
- **Real DOM callbacks:** `ref={callback}` and direct tracked updates avoid effect/ref
  indirection for DOM ownership.
- **Server/client shared IR:** SSR and hydration code come from the same component analysis,
  enabling stronger static guarantees and fewer duplicated implementations.

## Potential Vesk Weaknesses and Solutions

| Weakness | Risk | Solution |
|---|---|---|
| Smaller ecosystem | More libraries lack native `.vsk` integrations | Provide React-agnostic web-component/DOM adapters, clear JS module support, and migration tooling |
| Compiler complexity | Source syntax bugs or false positives can break apps | Keep parser/compiler tests for both body modes, add diagnostics with source frames, and enforce strict mode |
| Hydration ownership | Marker mismatch can cause twin/orphan nodes | Complete marker typed identity, ownership transfer, audit strict mode, and browser navigation probes |
| SSG classification | Incorrect static inference may execute stale/failing code | Require explicit opt-out for browser/data-only routes; add AST/dynamic-dependency analysis |
| Build-time imports | `.vsk` imports and external components may disappear in isolated SSG | Reuse normal SSR component registry/precompile plans for SSG |
| Relative `useFetch()` | SSR/SSG lacks browser origin and live loopback server | Build-time in-process API dispatch plus explicit build-time origin/provider APIs |
| Streaming fallback | Async markers can be placed or claimed incorrectly | Per-boundary ownership, cancellation, liveness guards, and end-to-end stream tests |
| Edge portability | Runtime APIs must work across Node/Deno/edge runtimes | Standard Web APIs only, platform-specific adapters, and no accidental Node globals in shared runtime |
| Tooling maturity | Debugging, editor, and framework observability are less mature than Next.js | Invest in HMR, traces, dev overlay, source maps, route analysis, IDE diagnostics, and performance reports |
| Ecosystem knowledge | Teams may misunderstand state or import semantics | Strong docs, codemods, starter templates, LSP diagnostics, and compile-time migration hints |
| Cache complexity | ISR/stale/dedup may become inconsistent | Single-flight cache, tag/path invalidation, stale fallback, and deployment observability |

## Expected Performance Targets

These are targets for the v0.8.13+ implementation on the existing benchmark hardware,
not measured release guarantees.

| Metric | Current benchmark | Target after optimization | Success criterion |
|---|---:|---:|---|
| Static page median TTFB, warm loopback | Previously 100–185 ms dynamically SSR; 2.7–7.4 ms after static files | 0.5–3 ms | Beat Next.js static routes consistently in 30-request and 10-run medians |
| `/api/posts` median TTFB | ~4–5 ms | 0.5–2 ms | In-process or cached dispatch with no loopback/serialization regressions |
| Initial static JS | Varies by route | 20–70% smaller than the equivalent Next.js route | Route-level first-load JS and TTI budgets pass |
| Route chunk size | QR route may be unusually large | < 100 KB gzip for ordinary routes | Zero unintentional runtime bundles; QR/portal exceptions documented |
| Zero-JS routes | Not guaranteed | 0 framework KB | Static-only route has no hydration/runtime script |
| Hydration TTI | Needs browser verification | <= Next.js equivalent; 20–40% target improvement | Real Chromium runs on cold/warm navigation and full reload |
| Layout navigation | Needs browser verification | 10–30 ms route-fragment median locally | Layout shell remains mounted; only route fragment updates |
| Hydration DOM operations | Not benchmarked | 50–90% fewer reconciliation operations | Tracked text/attribute/list updates prove direct-node counts |
| Concurrent SSR | Not benchmarked | Single-flight/30–60% faster warm dynamic pages | Same hardware, same route/data source, standard load generator |

The first release gate must be correctness, not the maximum number:

1. Next.js is measured on a clean, warm, identical route set and hardware.
2. Vesk uses the same SSG/SSR/ISR mode for every route.
3. Browser benchmarks include cold load, warm load, SPA navigation, TTI, memory, and JS bytes.
4. Vesk never passes by silently excluding hydration, nested layouts, errors, or dynamic routes.
5. A route only counts as static if it has matching build output, preserved layout,
   working client interactivity, and a browser hydration pass.

## Benchmark Methodology for Final Comparison

- Run 10 independent server processes per framework.
- Warm 100 requests, then collect 1,000 requests in short controlled bursts.
- Measure median/p95/p99 TTFB, throughput, memory, CPU, cold start, and total response bytes.
- Add gzip/brotli and cache-header variants; do not compare compressed HTML only against
  uncompressed HTML.
- Use Lighthouse and Chromium tracing for TTI, LCP, CLS, hydration time, and JS execution.
- Compare static, dynamic SSR, ISR, streaming, API, and SPA navigation separately.
- Publish machine, Node version, framework versions, cache state, CPU count, and network loopback assumptions.

## Newly Scaffolded App Typing Findings

A fresh app generated with `create-vesk` was built with its real dependencies and initially
failed 7 typechecks:

- implicit `props: any` in `app/error.vsk`;
- implicit `props: any` in `app/not-found.vsk`;
- implicit `props: any` in `app/posts/page.vsk`;
- `postsResource.error.message` without guarding unknown `{}`;
- switch `case 1` compared against literal `score: 7`;
- dynamic `obj[key]` lookup without a typed key;
- unknown catch variable `e.message`.

The `create-vesk` templates now include explicit boundary/card props, unknown-error guards,
type-safe object lookup, a type-safe switch display value, and cast catch values.

Validation:

- `npx tsx packages/create-vesk/src/index.test.ts` passes 11 checks.
- A fresh generated app passes `npx vesk typecheck` and `npm run build`.
- The scaffold still warns for the Posts `useFetch()` binding; this is a reactivity warning,
  not a type failure, and remains a follow-up optimization/diagnostic improvement.

Future create-vesk release verification must:

1. Generate a temporary app.
2. Run `npm install`.
3. Run `npx vesk typecheck`.
4. Run `npm run build`.
5. Assert generated route pages, API route, layout, and boundary files exist.
6. Start the app and run a smoke browser/hydration pass.
