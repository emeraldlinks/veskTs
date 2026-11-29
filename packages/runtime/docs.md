# @vesk/runtime — Documentation

> Source root: `/root/vesk/packages/runtime/src`
> Package: `@vesk/runtime` (version `0.1.6`), ESM + TypeScript.
> This document is code-grounded — every export and signature was verified by
> reading the actual source. Anything not verifiable is explicitly marked
> `[UNVERIFIED]`.

---

## 1. Purpose / Overview

`@vesk/runtime` is the reactive, signals-based runtime that executes compiled
Vesk code. It provides:

- **Reactives** — the fine-grained signal system (`track` / `get` / `set` /
  `derived` / `untrack` / `peek`) and the reaction machinery that schedules
  re-runs.
- **Blocks** — the unit of reactive DOM/render work (`block`, `effect`,
  `render`, `root`, `branch`, `pre_effect`), with a bidirectional linked list
  tree used for scoped flushing, pausing, and teardown.
- **Hydration** — claiming SSR-issued DOM by scanning keyed `<!--vsk:…-->` marker
  comments (`c:Name` components, `t:tag` static subtrees; no bare markers), with several strategies (full, viewport, idle, interaction).
- **Server APIs** — resource handoff, ISR caching, the request abstraction
  (`ServerRequest`/`VeskRequest`/`ServerResponse`/`VeskResponse`), cookies,
  headers, hooks, validation, webhooks, signed cookies, and CORS.
- **Client APIs** — form bindings, reconcile, reactive DOM helpers.
- **Component libraries** — Router (`createRouter` / `createFileRouter`),
  resources (`createResource` / `useFetch`), SEO schema, `Image`, `Md`,
  `Portal`, `Experiment`, `Form` / `Field`, and server actions.

### Dual entry points

The package exposes **two** entry points:

| Subpath                | Resolves to            | Exports |
|------------------------|------------------------|---------|
| `@vesk/runtime` (`.`)  | `dist/index-client.js` | Client bundle (incl. hydrators, bindings, reconcile) |
| `@vesk/runtime/client` | `dist/index-client.js` | same as `.` |
| `@vesk/runtime/server` | `dist/index-server.js` | Server bundle (incl. request + ISR + resources) |

See `package.json` → `exports`. Because `"."` and `"./client"` are identical,
a bare `import '@vesk/runtime'` in SSR code will pull in client-only modules
(hydrators, bindings, reconcile) — use `@vesk/runtime/server` on the server
(see "Common mistakes").

---

## 2. Module layout (file-by-file)

All under `packages/runtime/src/`:

| File | One-line responsibility |
|------|-------------------------|
| `index-client.ts` | Client barrel: re-exports runtime + blocks + hydrate + router + bindings + context + resource + portal + reconcile + seo + image + experiment + form + md + action. |
| `index-server.ts` | Server barrel: re-exports runtime + blocks + context + resource + portal + router (+ `useParams as routerParams`) + request + isr + seo + image + experiment + form + md + action. |
| `ripple-runtime.ts` | Core signal engine: tracked cells, derived values, dependency tracking, scheduler (microtask/sync), scoped flush, teardown, block tree utilities, prop proxies. |
| `ripple-blocks.ts` | Block constructors and lifecycle: `block`, `effect`, `pre_effect`, `render`, `root`, `branch`, `create_try_block`, `pause`/`resume`, `destroy_block`. |
| `ripple-constants.ts` | Bit-flag constants for block/tracked flags and symbols (`ROOT_BLOCK`, `DERIVED`, `UNINITIALIZED`, `NAMESPACE_URI`, suspense symbols …). |
| `ripple-utils.ts` | Tiny helpers (`is_ripple_object`, `define_property`, array/keys shims). |
| `track.ts` | **[Legacy / unused, not in any barrel]** — a separate, older reactivity module with its own `Cell`, `Effect`, `track`, `effect`, `derived`, and a **`batch`** function. It is compiled into `dist/` but is not re-exported and is not imported by the runtime, compiler, or CLI. **Do not import it.** The active runtime is `ripple-runtime.ts` + `ripple-blocks.ts`. |
| `hydrate.ts` | SSR DOM claiming via keyed markers (`c:Name`/`t:tag`, no bare); walker with identity asserts + skew checks; full/viewport/idle/interaction strategies; `reactiveProps`; `auditHydration`; strict mode. |
| `context.ts` | `createContext` / `Context<T>` provider-consumer with active-component lookup. |
| `router.ts` | Router factory (`createRouter`, `createFileRouter`), route-data fetching, chunk loading, navigation. |
| `router-components.ts` | `Outlet`, `Link`, `NavLink`, router hooks (`useNavigate`/`useParams`/`usePathname`/`useSearchParams`/`useRouter`), `Redirect`/`notFound`, head/scroll handling. |
| `router-match.ts` | Route tree matching: `matchRoute`, `flattenLayoutChain`, `compileRoutePattern`, `buildTreeFromMap`. |
| `resource.ts` | `createResource` / `useFetch` (`.json`/`.text`/`.arrayBuffer`/`.stream`), `streamText`, SSR data handoff, client cache, dedupe, retry/timeout/abort, `resolveFetchUrl` (prefers `ctx.resolveUrl` → `ctx.url` string → `__vesk_ssr_base_url`), `HttpError`/`TimeoutError`. `useFetch.stream` consumes `ReadableStream` chunk-by-chunk into an `into` cell (`onChunk` callback), `urlOrFn` may be a provider `() => string` re-evaluated on every fetch/`refresh()` so a tracked path change propagates without recreating the resource. |
| `request.ts` | Server HTTP abstraction: `ServerRequest` (`json<T>()` typed body, typed request views), `VeskRequest` (`resolveUrl`, `from`, `host`/`origin`, `previousRoute`/`previousRouteInfo`, locals `get`/`set`, cookie parsing, body-cap guard), `installTypedRequestHelpers()` (idempotent typed surface for bare platform `Request`s), `ServerResponse`, `VeskResponse` (`json`/`redirect`/`rewrite`/`next`/`html`/`stream(ReadableStream)`), `cookies`/`headers`/`locals`, `withValidation`, `cors`, hooks, webhooks (`webhook()` — POST-only, non-short-circuiting signature compare; `algorithm` `'SHA-256'`/`'SHA-512'`, `signaturePrefix`, `headerName`, `signedPayload` for providers that sign a field subset such as Paystack), signed cookies, `VeskResponse.stream`, `PayloadTooLargeError`, `DEFAULT_MAX_BODY_BYTES`. |
| `previous-route.ts` | Sanitized previous-route resolution from `x-vesk-previous-route`, `x-return-to`, `next`/`returnTo` query params, and same-origin `Referer`; exports `PREVIOUS_ROUTE_HEADER`, `RETURN_TO_HEADER`, `PREVIOUS_ROUTE_QUERY_KEYS`, `sanitizePreviousRoute`, `resolvePreviousRoute`. |
| `isr.ts` | Incremental Static Regeneration: `isr`, `pageIsr`, `componentIsr`, `revalidatePath`/`revalidateTag`, cache clearing. |
| `form.ts` | `Form` / `Field` components + validation rules (`required`, `email`, `minLength`, `maxLength`, `pattern`, `custom`). |
| `action.ts` | Server actions: `defineAction`, registry lookup, input validation, form-action detection. |
| `md.ts` | Tokenizer-based (no-regex) Markdown → HTML for `<Md>`: GFM tables, task lists, syntax-highlighted code (ts/js/json/css/html/py/go/rust/sql/bash/diff) with lang badge + copy button + optional line numbers, heading anchors, autolinks, hard breaks, safe URL schemes; `renderMarkdown(md, opts?)`, `highlightCode`, `sanitizeUrl`, `MD_BASE_CSS`. `Md` `content` is polymorphic: plain `string`, tracked cell (`Tracked<string>` — compiler emits the cell, `effect` re-renders on `set`), streamed resource (`useFetch.stream` → `streamCellFrom` unwraps `into`), or absolute public path (`/…/*.md` — server: `__vsk_md_read_file` hook constrained to `publicDir` + `.md` suffix, `//`/`?`/`#`/`\` rejected, stashed in `__vsk_ssr_data` for hydration; client: `fetch(path)` with `mdPathCache`/`mdPathCells`/`mdPathInflight`, literal fallback when missing). |
| `seo.ts` | `JsonLd` + schema helpers (`ArticleSchema`, `ProductSchema`, `FAQPageSchema`, `BreadcrumbListSchema`, `OrganizationSchema`, `LocalBusinessSchema`, `VideoSchema`). |
| `image.ts` | `Image` component (srcset/widths, responsive, placeholder). |
| `portal.ts` | `Portal` component (render into another target). |
| `reconcile.ts` | Keyed list reconciliation between two anchors. |
| `bindings.ts` | Client form bindings: `bindValue`, `bindChecked`, `bindGroup`. |
| `experiment.ts` | A/B/n `Experiment` component (weighted, sticky via cookie). |
| `suspense.ts` | **[No exports]** — placeholder comments only. Suspense needs compiler-level boundary support; use the `if (loading)` + `createResource` pattern. |
| `hmr-client.ts` | Dev HMR WebSocket client (IIFE, no module exports; injected by tooling). |

---

## 3. Core concepts

### 3.1 Signals (reactives)

A **tracked cell** holds a value; a **derived** (computed) is a lazy function
of tracked values. Both are "ripple objects" (they carry a `f: number` flags
field — see `is_ripple_object` in `ripple-utils.ts`).

- `track(v)` — create a cell (or wrap an existing ripple object).
- `derived(fn)` — create a lazy computed.
- `get(t)` — read a value *and register a dependency* while inside a reactive
  context; throws if the read resolves to a pending/rejected suspense value.
- `set(t, v)` — write a cell (no-ops when the value is unchanged) and
  `schedule_update` on its owning block for a later flush.
- `untrack(fn)` — run `fn` without registering dependencies.
- `peek(t)` (alias of `peek_tracked`) — read `.__v` directly without
  dependency registration (does not throw on suspense).
- `flushSync(fn?)` (alias of `flush_sync`) — run `fn` with the scheduler in
  **sync mode** so all queued updates flush immediately.

The scheduler is microtask-based by default (`FLUSH_MICROTASK`), batching
updates; `flush_sync` switches to `FLUSH_SYNC`.

### 3.2 Effects and blocks

An **effect** re-runs whenever its tracked dependencies change. Vesk's
internal term is a **block** — a node in a doubly-linked tree. The compiler
(not user code) emits most blocks; user-facing helpers are auto-imported
when used inside components (`effect`, `derived`, `untrack`, `peek`, `tick`,
`flushSync`, `on_destroy`, `createContext`). `batch` does **not** exist in the
active runtime — never import it (see mistakes). *(A deprecated, unused
`track.ts` module declares its own `batch`; it is not part of the API.)*

- `effect(fn)` — create a reactive effect block.
- `user_effect(fn)` — like `effect` but defers to the component-creation
  queue when the component is not yet mounted (`!component.m`), returning
  `void` in that case.
- `pre_effect(fn)` — an effect that runs before render/update effects in the
  flush (see `flush_updates`: `pre_effects` run first, then `other_blocks`,
  then `effects`).
- `on_destroy(fn)` — register a cleanup callback on the current scope's
  block (`block.tc`).
- `tick()` — `await` a `requestAnimationFrame`.
- `root(fn)` — create a root block with a fresh component context.

### 3.3 Scoped flushing

`schedule_update` marks a block AND all its ancestors with `UPDATE_SOURCE` /
`CONTAINS_UPDATE` and walks up to the root; `flush_updates` then walks the
root block's tree. When `scope_root` is set (the nearest `UPDATE_SOURCE`),
only on-path blocks run — this is **scoped flushing**. If a dependency is
registered that doesn't belong to the current subtree, `disable_scoped_flush`
is set to `true`, falling back to full-root flushing (correctness over
granularity).

### 3.4 Hydration

SSR emits `<!--vsk-->` marker comments; `hydrate` re-runs the component
function with a `HydrateWalker` that, on each `nextElement(tag?)`, advances
to the next marker's `nextElementSibling`, removes text-only whitespace, and
**returns the existing DOM node** so the reactive machinery claims it instead
of recreating it. Strategies:

- `hydrate(container, fn, props?)` — hydrate everything synchronously.
- `hydrateViewport(container, fn, props?, rootMargin?)` — hydrate in-viewport
  first, hold the rest (`<!--vsk-hold-->`), and hydrate off-screen via
  `IntersectionObserver`.
- `hydrateIdle(...)` — hydrate in chunks via `requestIdleCallback`.
- `hydrateOnInteraction(...)` — hydrate on first matching event; returns
  `{ cancel, hydrateNow }`.

`needsHydration(container)` / `hydrationCount(container)` inspect whether
markers remain. `reactiveProps(props)` returns a Proxy that unwraps ripple
objects to their values on property access.

### 3.5 Router

- `createRouter(routes, options)` builds a client router rendering into
  `#root` (or `options.container`). `options.hydrate` ∈ `'full' |
  'viewport' | 'idle' | 'interaction'`; `options.prefetch` defaults true.
- `createFileRouter(routeTree, options)` adds `_hydrateStrategy`, optional
  middleware, and a custom `render`.
- **Offline navigation**: when an SPA navigation fails due to loss of
  connectivity (data fetch or chunk load), the router renders an offline
  experience instead of the not-found page. Customize via
  `options.offline`: a component `(props, registry, walker) => Node | string`
  receiving `{ url, params, retry }`, or a raw HTML string. When omitted, a
  built-in panel with a Retry button is shown; the router listens for the
  browser `online` event and re-navigates automatically to recover.
- **Connectivity boundaries**: route directories may export `offline.vsk`
  (dedicated offline UI, shown while offline) and `network.vsk`
  (state-aware UI). Both compile into the route's client chunk. Props:
  `{ url, params, retry, online, effectiveType, downlink, rtt, saveData }`.
  Precedence: `offline.vsk` → `network.vsk` → router `offline` option →
  nearest `error.vsk` (which receives `offline: true` +
  `networkState`) → built-in default panel. Displayed boundaries re-render
  live on connectivity changes.
- **`getNetworkState()` / `watchNetwork(cb)`**: snapshot of
  `{ online, effectiveType, downlink, rtt, saveData }` (Network Information
  API fields degrade to nulls/`'unknown'` where unsupported) plus a
  subscription returning an unsubscribe function.
- Bridge primitives: `Link`, `NavLink`, `Outlet`, `useNavigate`,
  `useParams`, `usePathname`, `useSearchParams`, `useRouter`.
- Guards: `Redirect`, `redirect(url, status?)`, `permanentRedirect(url)`,
  `NotFoundError`, `notFound()` (thrown during loads causes a 404 response).
- `defineRoute(path, config)` / `buildRouteTree(defs)` build route trees;
  `matchRoute(tree, pathname)` returns `{ matchChain, params }`.
- `ensureChunk(url)` loads a JS chunk (for code-split pages).


### 3.6 Resources

`createResource(fn, key?, into?, options?)` and `useFetch(urlOrFn, options?)`
return a `Resource<T>` (a thenable with `loading`, `error`, `data`,
`refresh()`, `abort()`, `into?`). On the **server** fetches are deduped by key, tagged
into `__vsk_ssr_promises`, and resolved into `__vsk_ssr_data` via
`setSsrData`; `resolveSsrResources()` is awaited after render to collect the
handoff object. On the **client** the injected SSR data settles the resource
immediately without refetching.

Options in `UseFetchOptions<T>`: `key`, `into` (a tracked cell to write
into), `staleTime` (client cache TTL), `failureTtl` (server-only negative
cache TTL in ms for a FAILED fetch by key — default `10000`, `0` disables;
a flaky upstream can't stall every SSR render while it is down), `keepPreviousData`, `retry`,
`retryDelay` (GET retries with exponential backoff), `timeout`, `enabled`,
`dedupe`, plus any `RequestInit` (`method`/`headers`/`credentials`/`cache`/…,
except `body` which is `unknown` — objects become JSON).

`useFetch` helpers: `.json(url, opts?)` / `.text(url, opts?)` /
`.arrayBuffer(url, opts?)` build a `createFetcher` for the typed body, and
`.stream(urlOrFn, opts?)` streams a text response chunk-by-chunk.

#### useFetch.stream (progressive streaming)

```ts
useFetch.stream(
  urlOrFn: string | (() => string),
  options?: Omit<UseFetchOptions<string>, 'body'> & {
    into?: Tracked<string>;               // cumulative text is set here after each chunk
    onChunk?: (chunk: string, total: string) => void;
  }
): Resource<string>  // + .into === options.into
```

* Reads `res.body.getReader()` → `TextDecoder` loop → `set(into, total)` after
  every chunk so subscribers (e.g. `<Md content={doc} />`) re-render progressively.
  Falls back to `res.text()` when `getReader` is unavailable.
* `urlOrFn` may be a *provider* `() => string`. It is **re-evaluated on every
  fetch**, including `refresh()`, so switching a tracked `docPath` propagates
  without recreating the resource (fixes the stale-URL bug where the closure
  captured the initial value). When `urlOrFn` is a function, callers should
  supply `key` so handles that share a logical resource co-locate in
  `__vsk_fetch_registry`.
* URL resolution is `resolveFetchUrl(url)`: `ctx.resolveUrl` (from
  `VeskRequest`, `__vesk_request`) → string `ctx.url` → `__vesk_ssr_base_url`
  (`__vesk_ssr_base_url`, never the misspelled `__vsk_…`) → `new URL(url, base).href`.
  Absolute URLs (`scheme:` / `//`) pass through untouched. SSR hooks may
  intercept via `__vesk_ssr_fetch`.
* Throws `HttpError` on `!res.ok` and `TimeoutError` on `options.timeout`.

### 3.6b Markdown — Md polymorphic content

`<Md>` renders `content` after unwrapping cells/resources, with four source kinds:

* **Plain string** — `content="## hi"` → `renderMarkdown` with tokenizer pipeline.
* **Tracked cell** — `content={live}` where `let &[live] = track('# hi')` (compiler
  emits the cell; `live` is auto-tracked). The component unwraps the underlying
  cell and subscribes with `effect` so `live = next` re-renders; `live` itself is
  read as `live` (no `get`), the raw cell is `&[live, raw] = track(...)` → `get(raw)`/`set(raw, v)` outside `&`.
* **Streamed resource** — `content={doc}` where `let &[doc] = track('')` and
  `useFetch.stream(() => '/api/docs/' + docPath, { into: doc })`. Unwrapped via
  `streamCellFrom` (prefers `into` when `Resource` has `.into`); the effect
  subscribes to `doc` so each chunk (`set(doc, total)` internally) arrives
  progressively. With `&` you write `docPath = 'guide'` and `res.refresh()`; outside `&` use `get`/`set`.
* **Public path** — `content="/docs/guide.md"` (absolute, `.md`/`.markdown`
  suffix, no `//`/`?`/`#`/`\`). Server: `readServerMdPath` calls
  `globalThis.__vsk_md_read_file` (installed by `installMdReadHook([publicDir])`
  in both the CLI `vesk dev` server and the adapter dev/prod servers) which is
  constrained to `publicDir` + `.md` suffix; result is stashed in
  `__vsk_ssr_data['md:'+path]` for hydration. Client: `fetch(path)` with
  `mdPathCache`/`mdPathCells`/`mdPathInflight`; while loading or when the file
  is missing (`null` cache) the **path string itself** is rendered as literal
  markdown so the missing state is visible, never blank.

### 3.7 Server actions

`defineAction(config)` / `defineAction(id, config)` registers an
`{ input, execute }` action and returns `{ id, url: '/_vesk/action/<id>', input, execute }`.
`getAction(id)` reads the registry; `validateActionInput(def, input)` runs the
input schema; `issuesToFieldMap(issues)` maps field issues to a
`Record<field, message>`; `isFormAction(v)` detects action objects.
Forms posted to a server action are validated on the server and re-rendered
with field errors in `<Field>`.

### 3.8 Forms

`Form` / `Field` render SSR HTML with `novalidate` forms and error slots
(`[data-vsk-field]` / `[data-vsk-error]`), then bind client submits
(`vsk-submitting`, `vsk-success`, `vsk-error`, `vsk-loading` custom events).
Validation rules: `required`, `email`, `minLength`, `maxLength`, `pattern`,
`custom` — each returns `{ validate, message }`.

### 3.9 ISR

`isr(key, fetcher, { tags, revalidate })`, `pageIsr(path, renderFn, opts)`
(caches HTML + headers), and `componentIsr(key, renderFn, opts)` (caches a
component snippet). `revalidate <= 0` disables caching. Stale entries are
served while revalidating in the background. `revalidatePath` /
`revalidateTag` / `clearIsrCache` / `revalidateComponent` invalidate the
in-memory caches. `isrConfigToRevalidate(config)` extracts the TTL from a
number or `{ revalidate }` config.

### 3.10 SEO

`JsonLd({ schema | children, key? })` renders a `<script type="application/ld+json">`
tag (server string or client head append). Schema helpers return plain schema
objects: `ArticleSchema`, `ProductSchema`, `FAQPageSchema`,
`BreadcrumbListSchema`, `OrganizationSchema`, `LocalBusinessSchema`,
`VideoSchema`.


---

## 4. Usage patterns (from the source)

### Reactives / effects

```ts
import { track, get, set, derived, untrack, peek, flushSync, on_destroy } from '@vesk/runtime';

const count = track(0);
const doubled = derived(() => get(count) * 2);

set(count, 1);
console.log(get(count), get(doubled)); // 1 2

flushSync(() => set(count, 2));
console.log(peek(count)); // 2 (no dependency tracked)

untrack(() => console.log(get(count))); // read without subscribing
on_destroy(() => console.log('cleanup'));
```

Inside `.vsk` components the compiler auto-imports these, and `track(0)` maps
to the `const &[count] = track(0)` TrackDecl syntax (`&[count, rawCell]` for
the raw cell too).

### Resource (SSR handoff)

```ts
import { createResource, resolveSsrResources } from '@vesk/runtime/server';

// inside a component:
const &[post] = createResource(() => fetch(`/api/posts/${slug}`).then(r => r.json()));

// server bootstrap, after rendering:
const ssrData = await resolveSsrResources(); // { [key]: data, ... }
```

The client receives `ssrData` (injected as `__vsk_ssr_data`) and
`createResource` settles instantly from it.

### Router

```ts
import { createRouter, Link, usePathname, useParams } from '@vesk/runtime';

const router = createRouter({
  '/':          () => import('./pages/home'),
  '/blog/:slug': () => import('./pages/post'),
}, { hydrate: 'viewport', prefetch: true });

router.start();
```

### Form + action

```ts
import { Form, Field, required, email } from '@vesk/runtime';
import { defineAction } from '@vesk/runtime/server';

// action defined server-side
const action = defineAction({ input: { email: [required(), email()] }, execute: async (input, ctx) => { /* ... */ } });

// component
function Contact() {
  return (
    <Form action={action}>
      <Field name="email" rules={[required(), email()]} />
      <button type="submit">Send</button>
    </Form>
  );
}
```

### Server response / cookies

```ts
import { ServerResponse, cookies, withValidation } from '@vesk/runtime/server';

async function handle(request: Request) {
  if (request.method === 'POST') {
    const parsed = await withValidation(request, schema);
    if (parsed instanceof Response) return parsed; // 400 validation error
    return ServerResponse.json({ ok: true });
  }
  return cookies().get('session') ? ServerResponse.redirect('/app') : new ServerResponse('public');
}
```

---

## 5. Public API by area

> Full signatures are in `llms.txt`. This section groups the *public* exports
> as re-exported by `index-client.ts` / `index-server.ts`.

### Reactives & lifecycle — both entries
`track`, `get`, `set`, `untrack`, `peek` (`peek_tracked`), `derived`,
`flushSync` (`flush_sync`), `tick`, `on_destroy`, `active_block`,
`set_active_block`, `set_active_component`, `create_component_ctx`,
`push_component`, `pop_component`, `with_block`, `with_scope`, `scope`,
`safe_scope`.

*Client-only extras:* `schedule_update`, `queue_microtask`,
`is_mutating_allowed`, `tracking`, `teardown`, `run_block`, `run_teardown`,
`set_tracking`, `set_active_reaction`, `is_block_dirty`,
`destroy_non_branch_children`, `disable_scoped_flush`.

### Blocks — both entries
`effect`, `user_effect`, `block`, `branch`, `root`, `render`, `pre_effect`,
`destroy_block`, `destroy_block_children`, `pause_block`, `resume_block`,
`is_destroyed`, `unlink_block`, `create_try_block`,
`boundary_fn_running_block`.

### Hydration — client only
`hydrate`, `hydrateViewport`, `hydrateIdle`, `hydrateOnInteraction`,
`needsHydration`, `hydrationCount`, `createHydrateWalker`,
`collectVskMarkers`, `reactiveProps`.

### Router — both entries
`createRouter`, `createFileRouter`, `Outlet`, `Link`, `NavLink`,
`useNavigate`, `usePathname`, `useSearchParams`, `useRouter`,
`buildRouteTree`, `defineRoute`, `Redirect`, `redirect`, `permanentRedirect`,
`notFound`, `NotFoundError`, `ensureChunk`, `matchRoute`, `useParams`
(**client** = router params; **server** exports it aliased as `routerParams`).

### Context — both entries
`createContext`, `Context`, `getActiveComponent`, `setActiveComponent`.

### Resources — both entries
`createResource`, `setSsrData`, `clearSsrData`, `resolveSsrResources`,
`useFetch` (+ `.json` / `.text` / `.arrayBuffer` / `.stream`), `streamText`,
`HttpError`, `TimeoutError`, `SsrDataSink`. `useFetch.stream(urlOrFn, { into, onChunk, key })`
progressively writes decoded chunks into `into` (`onChunk(chunk,total)` per chunk);
`urlOrFn` may be a provider `() => string` re-evaluated on every fetch/`refresh()` so a
tracked path switch propagates (supply `key` when the URL is dynamic). `into` is a
`Tracked<string>`; the `Resource` also exposes `.into` for `Md`'s `streamCellFrom`.

### Server-only (index-server.ts)
Request: `cookies`, `headers`, `locals`, `ServerRequest` (`json<T = unknown>(): Promise<T>`, `formDataAs<T>()`, `file()`, `files()`, `queryAs<T>()`, `headersAs<T>()`, `cookiesAs<T>()`, `paramsAs<T>()`), `VeskRequest`, `PayloadTooLargeError`, `DEFAULT_MAX_BODY_BYTES`, `installTypedRequestHelpers(request, params?, maxBodyBytes?)`.
`locals<L>()` defaults to the application-augmentable `VeskLocals` interface from
`@vesk/types`; augment it once with `declare module '@vesk/types'` to make
unparameterized `locals()` and `MiddlewareContext` reads globally typed while
retaining `unknown` for undeclared keys.
(`resolveUrl`, `from`, `host`/`origin`, `query`/`parsedUrl`, `getBody`);
`request.json<Type>()` is a compile-time cast over `Request.json()`; use `bindJSON`/`withValidation` when runtime validation is required.
#### Typed request views

`ServerRequest`, `VeskRequest`, adapter `makeWebRequest()` requests, and bare
`Request`s prepared by generated API functions expose typed views. The `As`
methods are compile-time casts with no runtime validation:

| Method | Default type | Runtime source |
| --- | --- | --- |
| `formDataAs<T>()` | `FormDataRecord` | Parsed `application/x-www-form-urlencoded` or `multipart/form-data` fields; repeated names collect into arrays. |
| `file(name, options?)` | `VeskFile \| Response` | Exactly one upload for a field; missing/repeated fields return a JSON `Response`. |
| `files(name?, options?)` | `VeskFile[] \| Response` | All uploads for one field, or every upload when no name is given. |
| `queryAs<T>()` | `Partial<Record<string, string>>` | The request's flattened search params. |
| `headersAs<T>()` | `Record<string, string \| undefined>` | The request headers as a plain object. |
| `cookiesAs<T>()` | `Record<string, string \| undefined>` | The parsed cookie jar, including percent-decoded values. |
| `paramsAs<T>()` | `Record<string, string>` | Matched route params. |

`formData()` parses urlencoded and multipart bodies. For any other content type
it throws `TypeError`, matching the native `Request.formData()` contract; it no
longer returns an empty `FormData`. Route params are cloned from caller-owned
objects, so mutating the object passed to a request shim does not change the
request's params.

`file()` and `files()` read the same parsed form and return `VeskFile` objects with
`field`, `name`, `size`, `type`, `bytes()`, `arrayBuffer()`, and `text()`. They
enforce `maxFileSize`, `maxTotalSize`, `maxFiles`, `allowedMimeTypes`, and
`allowedExtensions` after parsing; `files()` also accepts `required: false`.
`VeskFile.name` is a sanitized basename: directory segments, control characters,
and trailing dots/spaces are removed, and Windows device names become `upload`.
`@vesk/plugin-multipart` enforces those limits while streaming and remains the
choice for uploads over the body cap. Rejections are JSON `Response`s (`400`,
`413`, `415`), except a body-cap breach, which propagates `PayloadTooLargeError`
(`status = 413`), so a handler can `return` response rejections directly:

```ts
const avatar = await req.file('avatar', { maxFileSize: 1024 });
if (avatar instanceof Response) return avatar;
const bytes = await avatar.bytes();

const photos = await req.files('photos', { maxFiles: 5 });
if (photos instanceof Response) return photos;
```

Body-cap behavior depends on the request implementation. For bare platform
`Request`s prepared by `installTypedRequestHelpers()`, buffered readers enforce
`maxBodyBytes` and reject with `PayloadTooLargeError` (`status = 413`);
generated API wrappers also check the declared `content-length` before hooks or
handlers run. Adapter request shims enforce the same 1 MiB cap with a 413
`bodyTooLarge` `Error`. Directly constructed `ServerRequest` / `VeskRequest`
instances use native `Request` readers and are not capped. On framework request
shims, malformed JSON resolves to `null`; a directly constructed `VeskRequest`
retains native `Request.json()` parse-error behavior.

#### Bare platform Requests

`installTypedRequestHelpers<T extends Request>(request, params?, maxBodyBytes?)`
adds the typed surface above, plus `query`, `params`, and `cookies`, to the
platform's own `Request`. The return type is `T & RequestWithTypedHelpers` from
`@vesk/types`. Generated API functions call it automatically before CSRF checks,
hooks, body reads, and handlers, so route authors normally do nothing:

```ts
import { installTypedRequestHelpers } from '@vesk/runtime/server';

const typed = installTypedRequestHelpers(platformRequest, { id: '42' });
const params = typed.paramsAs<{ id: string }>();
const query = typed.queryAs<{ page?: string }>();
const form = await typed.formDataAs<{ title: string }>();
```

The installer is idempotent via a private `Symbol`. It does not replace helpers
already present on `VeskRequest` or adapter request objects. For a bare request,
it clones the body at install time and lazily caches clone bytes for buffered
reads: the original `request.body` stream remains available to streaming
consumers such as `@vesk/plugin-multipart`, while `json()`, `text()`,
`formData()`, and `formDataAs()` read the cached clone. `maxBodyBytes` defaults
to `DEFAULT_MAX_BODY_BYTES` (1 MiB) and is enforced while the clone is read.
`query` and cookies are parsed once; `params` is cloned from the supplied object.
`ServerResponse`, `VeskResponse` (`json<Type>()`/`redirect`/`rewrite`/`next`/`html`/`stream`),
`withValidation`, `useBody`, `useParams` (request), `useRequest`, `cors`,
`defineHook`, `removeHook`, `runHooks`, `webhook`, `WebhookOptions`, `signCookie`, `unsignCookie`,
`setSignedCookie`, `readSignedCookie`, `applyRequestSecurity`. `VeskResponse.stream(readable, init?)`
creates a chunked `ReadableStream` response (`Transfer-Encoding: chunked`,
no `Content-Length`; delivered via `deliverResponse`'s `getReader()` loop on dev/prod servers;
`readable` is coerced `as unknown as BodyInit`).
`VeskResponse.json<Type>(body, init?)` and `await res.json<Type>()` are compile-time annotations over `JSON.stringify`/`Response.json()`; they do not validate the value at runtime.
ISR: `isr`, `revalidatePath`, `revalidateTag`, `clearIsrCache`, `pageIsr`,
`componentIsr`, `revalidateComponent`, `isrConfigToRevalidate`.

### Previous route

`VeskRequest` and middleware `ctx` expose `previousRoute: string | null`,
`previousRouteInfo: { route, source, headers }`, and `previousRouteHeaders`.
Nothing is rewritten automatically. The value is a sanitized local path
(`pathname + search + hash`) resolved in this order: `x-vesk-previous-route`,
`x-return-to`, `next`/`returnTo` query params, same-origin `Referer`.
Cross-origin, protocol-relative, and control-character values are rejected.
Loopback host/port variants (`localhost` vs `127.0.0.1`, with or without `:3000`)
are treated as the same app origin. `useFetch`/`createResource` and SPA route
data fetches automatically add `x-vesk-previous-route` with the origin route to
same-origin requests, including SSR fetches where browsers have no `Referer`.
SPA navigations capture the route at `navigate()` entry, before the URL is
replaced. Explicit `x-vesk-previous-route` or `x-return-to` headers are preserved.

Assigning `ctx.previousRoute` is explicit opt-in for propagating the value to
the next request: it queues an `x-vesk-previous-route` response header on the
middleware result.

```ts
// app/middleware.ts
export function middleware(ctx) {
  ctx.previousRoute = ctx.url.pathname + ctx.url.search;
  return ctx.redirect('/login', 302);
}

// app/api/whoami/route.ts
export const GET = (req) => Response.json({
  previous: req.previousRoute,
  source: req.previousRouteInfo.source,
  headers: Object.fromEntries(req.previousRouteInfo.headers),
});
```

Server events (`@vesk/runtime/server`): `serverLocals`, `getServerContext`,
`setServerContext`, `clearServerContext` (plus `server_locals`,
`get_server_context`, `set_server_context`, `clear_server_context` aliases).
They read/write one process/isolate-wide store
(`globalThis.__vesk_server_ctx`) shared with the `app/_events.ts` handlers
and plugin `onStart`/`onStop` hooks — `setServerContext(k, v)` in an
`onStart` boot is visible to every subsequent request,
`getServerContext(k)` reads it anywhere server-side, and the store is
pre-seeded into each request's middleware `locals`. `clearServerContext`
wipes the store (edge isolates start with an empty store per isolate).

### Client-only bindings / reconcile
`bindValue`, `bindChecked`, `bindGroup` (bindings), `reconcile` (reconcile).

### Components & helpers — both entries
`Portal`, `JsonLd` + 7 schema helpers, `Image`, `Experiment`, `Form`,
`Field`, `required`, `email`, `minLength`, `maxLength`, `pattern`, `custom`,
`Md`, `defineAction`, `getAction`, `clearActions`, `validateActionInput`,
`issuesToFieldMap`, `isFormAction`.



---

## 6. Common mistakes + fixes

| Mistake | Fix |
|---------|-----|
| `import { batch } from '@vesk/runtime'` | **`batch` does not exist in the active runtime.** The barrels (`index-client` / `index-server`) and the active reactivity modules (`ripple-runtime`, `ripple-blocks`) export no `batch` — the repo rule is to never import/emit it. Wrap work in `flushSync(() => { … })` to flush synchronously. *(Caveat: there is a legacy, deprecated `track.ts` module that declares its own `batch`, but it is not part of the public API, is not wired into any barrel, and must not be used.)* |
| Importing `'@vesk/runtime'` (the `.` entry) in server code | It resolves to the **client** bundle. Use `@vesk/runtime/server` for request/ISR APIs. Use `@vesk/runtime` (or `/client`) for hydration in the browser. |
| Treating the returned `track(0)` value as the scalar | In `.vsk` declare `const &[count] = track(0)` — `count` is auto-tracked: read/write `count` directly (`count`, `count = 1`, `count++`), the compiler inserts `get`/`set`. `const &[count, rawCell] = track(0)` also gives the underlying `rawCell: Tracked<number>` for manual `get(rawCell)`/`set(rawCell, v)`. Outside `.vsk` (plain `const count = track(0)`) use `get(count)`/`set(count, v)`/`peek(count)`. |
| Reading a value with `track(...)` directly | In `.vsk` with `&` read `count` directly; outside `.vsk` or with a raw cell use `get(cell)` to subscribe or `peek(cell)` to read without subscribing. |
| Expecting event handler attributes (`on*`) in SSR HTML | Event handlers are **excluded from SSR output entirely**. They exist only after hydration/on the client. |
| Assuming updates flush synchronously after `set()` | The default scheduler is **microtask-batched**. Use `flushSync(fn)` for immediate synchronous work. |
| Mutating state inside a `derived`/`track(() => …)` | `set` throws: *"Assignments or updates to tracked values are not allowed during computed 'track(() => …)' evaluation"* (`is_mutating_allowed` is false during derived evaluation). |
| Writing to a cell while `teardown` is running | Writes are latched through `old_values`; don't rely on them being visible. |
| Importing cross-module internals by path in user code | Prefer the barrel exports; internal paths (`@vesk/runtime/src/*`) are valid but not part of the public API contract. |
| Using `useParams` on the server and expecting router params | On the server `useParams` (from `request.ts`) is the *request* params; router params are exported as `routerParams`. |
| Assuming suspense works out of the box | `suspense.ts` exports nothing; coordinated Suspense boundaries require compiler support. Use `if (loading)` + `createResource`. |
| Calling `effect()` outside an active context | `user_effect` throws *"effect() must be called within an active context…"* when `active_block === null`. |
| SSR output for `Portal`/`Md`/`Image`/`JsonLd` | These return HTML strings on the server (guarded by `typeof document === 'undefined'`) and claim DOM on hydration. |
| Mutating a reactive during derived get | `get`/`set` proxies run with `is_mutating_allowed = false`; guard against writes from custom getters. |

---

## 7. How to run the tests

All tests are self-contained scripts (custom `describe`/`it`/`expect`
harness, no external test runner) run with `tsx` from the **package root**:

```bash
cd /root/vesk/packages/runtime
npx tsx src/track.test.ts      # reactivity (14)
npx tsx src/hydrate.test.ts    # hydration (13)
npx tsx src/router.test.ts     # router matching/nav (32)
npx tsx src/resource.test.ts   # resources (27)
npx tsx src/request.test.ts    # request/server (90)
npx tsx src/form.test.ts       # forms (34)
npx tsx src/isr.test.ts        # ISR (14)
npx tsx src/seo.test.ts        # SEO (14)
npx tsx src/image.test.ts      # Image (12)
npx tsx src/md.test.ts         # Markdown renderer (35)
npx tsx src/experiment.test.ts # Experiment (10)
```

Test files present: `track`, `hydrate`, `router`, `resource`, `request`,
`form`, `isr`, `seo`, `image`, `md`, `experiment` (11 files, ~295 cases).
Action APIs are exercised through `form.test.ts`; there is no standalone
`action.test.ts` [verified by filename inventory].

Type-check the package:

```bash
cd /root/vesk/packages/runtime && npx tsc --noEmit   # npm run typecheck
```

Build (`tsc -p tsconfig.build.json`, outputs `dist/`):

```bash
cd /root/vesk/packages/runtime && npm run build
```

> Note: internal `@vesk/runtime/src/*` imports resolve through the package's
> own `exports` map (`./src/*` → `dist/*.js`), so keep `dist/` fresh with
> `npm run build` (or `npx tsx packages/cli/src/build-packages.ts` at repo
> root) before running dependent code/tests.
