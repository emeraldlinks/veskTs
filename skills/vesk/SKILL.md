---
name: vesk
description: >-
  Build, extend, and debug applications with Vesk, a compiler-first framework
  for the post-VDOM web. Use when writing or editing components in .vsk files
  (component keyword, track() reactivity, statement/expression body modes,
  islands, styles, Head), when working with file-based routing (app/ pages,
  layouts, dynamic [param]/catch-all [...path] segments, route groups,
  loading/error/not-found/offline files), when fetching data (useFetch,
  createResource, mutate), when building forms and server actions
  (Form/Field/defineAction/validators), when writing API routes
  (app/api/**/route.ts, VeskRequest/VeskResponse, cookies, validation,
  webhooks, CORS), when configuring middleware, security, SSG, or ISR in
  vesk.config.ts, deployment targets (node/edge/static/php — `vesk build
  --target`, `vesk deploy`, shared-hosting PHP packages), SlintORM database
  wiring (`slintorm.config.js`, `app/_events.ts` db seeding, DATABASE_URL /
  DB_DRIVER, typed `req.get('db')` locals), and when running Vesk CLI
  commands (dev/build/start/deploy/typecheck/seo/init). Prefers statement
  mode; never invents APIs not documented here. Use ONLY for Vesk/.vsk
  work, not generic web/react code.
---

# Vesk — Compiler-First Framework

Vesk is a full-stack framework that compiles `.vsk` (a TypeScript superset)
to HTML on the server, hydrates it in the browser, and keeps client bundles
tiny. **No virtual DOM**: the compiler emits per-cell DOM updates, and
static subtrees need no hydration runtime at all. Reactivity is fine-grained
via `track()` cells.

Everything below is grounded in the current Vesk framework source,
declarations, tests, and the documentation content in this repository.
Do not invent APIs, options, or behaviors not present here. When in doubt,
follow the documented surface exactly.

## Quick start

```sh
npx create-vesk@latest my-app
cd my-app
npm install
npm run dev          # http://localhost:3000
```

- `create-vesk` fails if the directory exists or the name is missing.
- Node.js **>= 20** required.

### The dev loop

- `app/` edits hot-reload over WebSocket (~90–150 ms), no full reload.
- `public/` is watched; CSS rebuilds automatically.
- API routes, middleware, server actions and SSR all run in dev.

## CLI (`@vesk/vesk-cli`)

```
vesk build [--target node|edge|static|php] [--platform <name>] [--seo] [--strict] [--skip-split]
vesk deploy --target static|php [--zip] [--out <file>] [--skip-build]
vesk seo [--strict]
vesk typecheck [--no-strict]      # tsc-in-.vsk, strict by default
vesk start [-p 3000] [--target php]  # node prod server for .vesk/; php -S for dist-php/
vesk dev [-p 3000] [-H <host>] [port]
vesk init                         # create src/global.css if missing
vesk migrate [--dry-run] [--list] [--from <v>] [--to <v>] [--<codemod-id>]
```

`--target` chooses the runtime/package (node|edge|static|php); `--platform`
selects a provider artifact shape for node/edge builds — separate options.
`vesk deploy` builds the selected target then packages the output directory;
`--skip-build` packages what already exists (useful when the build already
ran and created a database). Zip creation requires `python3`.

- `dev`: loads `.env` then `.env.local`; serves SSR pages, `/api/*`, server
  actions (`/_vesk/action/:id`), client bundle (`/_vesk/client.js`), static
  assets, global CSS/Tailwind, hydration-data script. Honors prod security
  features in dev (body cap, headers, CORS, rate limit, trust proxy).
- `build`: outputs `.vesk/` (or `outDir`): `config.json` manifest,
  `server/runtime.js`, `server/middleware.js`,
  `server/functions/<name>.js` (one SSR function per page),
  `server/api/<name>.js`, `static/client.js` (+ per-route chunks),
  `static/global.css` (single compiled stylesheet), `static/public/`
  (public/ + sitemap.xml + robots.txt), `static/images/`, `prerendered/`.
  Platforms: `node` \| `vercel` \| `netlify` \| `cloudflare` \| `deno` \|
  `aws` \| `edge` \| `coxmos` (auto-detected from CI, else `node`).
  `--target edge` promotes node build to generic edge.
  **Production assets are content-hashed** (`client.2ed3cbebcc.js`) and served
  `immutable`; the same bytes' sha384 rides on the tag as `integrity` **with
  `crossorigin="anonymous"`** (without it a browser silently skips the check).
  Dev keeps the stable names — HMR rewrites them. `config.json` carries an
  `assets` map (`file`, `url`, `hash`, `bytes`, `integrity` per chunk) plus a
  `buildId`; never hardcode `client.js`, resolve names from the manifest.
  `/_vesk/runtime.js` stays a stable alias for the runtime.
- `migrate`: applies the codemods a project needs, resolved from the
  **project's installed `@vesk/*`** (not the running CLI); `--from`/`--to`
  override so a migration can be rehearsed. Codemods are AST transforms
  through the compiler's own parser — offsets are edited in place, so the diff
  shows only the migration. Two ship:
  - `track-destructuring` — rewrites `const [c, setC] = track(0)` (which
    parses but is **not reactive** — no TrackDecl, so the binding is not a
    cell and `<b>{c}</b>` compiles to a one-time read) into the documented
    `const &[c, setC] = track(0)`.
  - `import-type-source` — repoints app-facing type imports at `@vesk/types`,
    **gated on the name actually being exported** by the installed
    `@vesk/types`; anything unprovable is reported, never guessed.

  Scans `.vsk/.ts/.tsx/.mjs/.js`, skipping `node_modules`, `.vesk`, `dist`,
  `build`, `.git`, `.next`, `coverage`. Unparsable files are reported, not
  rewritten. Always prints a report: what would change, what changed, and what
  a human still has to do.
- `start`: request pipeline = static files → hydration-data → runtime →
  static assets → prerendered pages → middleware chain → server actions →
  API routes → SSR pages (with ISR) → custom 404. Sets `NODE_ENV=production`.
- Servers bind **0.0.0.0** (all interfaces) by default — Next.js/Vite parity,
  reachable from other devices on the network (dev and prod). Opt back to
  local-only with `-H 127.0.0.1`. The HMR origin check is Host-based, so LAN
  access works without extra flags.
- `PORT` (default 8000) is only for deno/coxmos bootstrap; node uses `-p`.

## Components

Declare with the `component` keyword. `component` is a **reserved keyword** —
using it as an identifier is a compile error.

```vsk
component Name(params) { }              // params optional
component Island(params) client { }     // island
export component Exported(params) { }
export default component App(params) { }
export async component Loader() { }     // async BEFORE component
export default async component App() { }
component List<T>(…) { … }              // generic type params supported
```

- `async` goes before `component`; `component X() async` is invalid.
- `client` island modifier goes after params (or right after `component`);
  composes with `export`/`async`.
- Props = first parameter, plain TypeScript. Destructure with defaults:
  `component Card({ title, body = '', featured }: { title: string; body?: string; featured?: boolean })`.
- `{props.children}` is the ONLY children channel — **no `<slot/>`**.
- Layouts receive `{ children, params }`.
- The props parameter may have **any name** (`component Card(p)`, `(props)`,
  `(ctx)`, or a destructuring pattern) — a single identifier is bound to the
  whole props object, a pattern destructures it.

### Cross-file components & namespaces

```vsk
import { Card } from './card.vsk'
import { Card as Post } from './card.vsk'
import * as UI from './card.vsk'

<Card /><Post /><UI.Card />
```

- Components resolve through **one global registry keyed by declared name**,
  not per-module bindings — a component is importable whether or not its file
  writes `export`. `export` matters for renaming (`export { A as B }`) and
  barrels (`export * from './x.vsk'`), not for hiding.
- A namespace import is a **compile-time shorthand only** — `<UI.Card />` looks
  `Card` up in the same registry as `<Card />`; no module object is built.
  Two forms are `V0410`: a nested tag `<UI.Sub.Card />` (a `.vsk` namespace is
  flat) and reading a namespace member as a **value** (`{UI.max}`) — import
  values by name, or keep them in a `.ts` module. A namespace import from a
  `.ts`/`.js` module is a real module object, so `<NS.Icon />` there is an
  ordinary member expression.
- **Duplicate component names across files are legal but warn.** The client
  registry keeps the *last* registration while SSR keeps the *first*, so a
  collision can render a different component in the browser than in the SSR
  HTML — rename one of them. The warning fires identically on client and SSR so
  hydration can never disagree with the server.

### Attributes / events

- Dynamic values `class={expr}`: text is escaped on SSR.
- Boolean attributes render when truthy; **spread** `<button {...rest}>` works.
- Form element values (`value`, `checked`, `selected`, `indeterminate`) are
  **property bindings**, not attributes: they compile to `el.value = x`.
- `on*` event handlers are **excluded from SSR HTML entirely**; they attach
  during hydration. Bubbling events delegate; non-bubbling bind directly —
  both automatic. Handlers receive the native DOM event.
- `ref={fn}` invokes `fn(element)` on the client after creation and is stripped
  from SSR. It is a generic DOM callback attachment point; binding helpers
  return callbacks that may be passed through it.

### Auto-imported identifiers (no import needed inside components)

`useFetch`, `createResource`, `useRouter`, `useParams`, `usePathname`,
`useSearchParams`, `useNavigate`, `defineAction`, `getAction`,
`validateActionInput`, `issuesToFieldMap`, `isFormAction`, `Form`, `Field`,
`required`, `email`, `minLength`, `maxLength`, `pattern`, `custom`, `Link`,
`NavLink`, `Outlet`, `Redirect`, `redirect`, `permanentRedirect`, `notFound`,
`NotFoundError`, `Image`, `Portal`, `Experiment`, `LoadingIndicator`,
`useLoadingIndicator`, `JsonLd`, all SEO schema helpers (`ArticleSchema`,
`ProductSchema`, `FAQPageSchema`, `BreadcrumbListSchema`,
`OrganizationSchema`, `LocalBusinessSchema`, `VideoSchema`), plus reactivity
core: `effect`, `derived`, `untrack`, `peek`, `tick`, `flushSync`,
`on_destroy`, `createContext`.

Everything else needs an explicit import from `@vesk/runtime` or
`@vesk/runtime/router` / `@vesk/runtime/server`. `track`, `get`, `set`,
`Md`, `pre_effect`, and `bindValue`/`bindChecked`/`bindGroup` are runtime APIs
but are **not** compiler-auto-imported. `Show`/`For`/`Switch`/`Match` *are*
auto-imported by the compiler.

## Body Modes (both first-class, identical output)

Pick per-component. If more than one conditional/loop → statement mode.

### Expression mode — "function returning UI" (React/Solid style)

```vsk
component Greeting(props: { name: string }) {
	return <div>Hello, {props.name}!</div>;
}
```

JSX allowed: after `return`; ternary branches; `.map()` callbacks; component
children. **Not** allowed: after `=` assignment, or inside object/array
literals (`{ el: <p/> }`). For config maps, store strings/data and branch, or
move markup into small child components. Two loose top-level elements need a
fragment `<>…</>`. Angle-bracket type assertion `<T>expr` is unavailable —
use `expr as T`; generic arrows need trailing comma `<T,>(x) => …`.

### Statement mode — "template with superpowers" (preferred for pages)

Bare JSX sits in the body next to real control flow — no `return`, no
wrapping. Each JSX line renders where it appears.

```vsk
component Profile(props: { user: User }) {
	const initials = props.user.name.split(' ').map((p) => p[0]).join('');
	<h1>{props.user.name}</h1>
	<p class="avatar">{initials}</p>
}
```

Statements the compiler understands:

| Statement (exact syntax) | Becomes |
| --- | --- |
| Bare JSX / fragment | rendered markup, tracked for hydration |
| `{expr}` container | dynamic region (`.map()` → list region) |
| `if (cond) { … } else if (other) { … } else { … }` | conditional region |
| `for (const item of items) { … }` | loop region |
| `for (const key in obj) { … }` | loop region |
| `for (let i = 0; i < n; i++) { … }` | loop region |
| `while (cond) { … }` / `do { … } while (cond)` | loop region |
| `switch (value) { … }` (+ `break`/`default`) | switch region |
| `try { … } catch (e) { … }` | error region; catch variable usable inside |
| `return (<jsx>)` | guard-clause early exit (see below) |
| `let &[x] = track(v)` | reactive state declaration |
| other declarations/calls | preserved as-is |

Each row above is one distinct supported form, written in its exact syntax.
**Loop clauses are separated by semicolons, never commas** — the extended
form is `for (const item of items; key item.id; index i) { … }`. Writing
`for (const item of items, key item.id)` (a comma before `key`) is a syntax
error; do not mix the table's list rows into one loop header.

**Cannot** declare a `class` inside a component body.

Loops gain extra clauses and an empty state — two equivalent spellings:
the `} empty {` clause, or a `#empty { … }` block (hash-first, statement
level; a standalone `#empty` with no preceding loop is dropped):

```vsk
for (const item of items; key item.id; index i) {
	<Row data={item} index={i} />
} empty {
	<p>Nothing here</p>
}

for (const item of items) {
	<Row data={item} />
}
#empty {
	<p>Nothing here</p>
}
```

Guard clause (brace + parenthesize the return so parsing continues):

```vsk
component Page(props: { user: User | null }) {
	if (!props.user) {
		return (<a href="/login">Login</a>);
	}
	<h1>Welcome, {props.user.name}</h1>
}
```

Local error boundary (only the region is affected):

```vsk
try {
	<RiskyWidget />
}
catch (e) {
	<p>Widget failed: {String(e?.message ?? e)}</p>
}
```

## Reactivity

Tracked cells, created with `track()`. Reading subscribes (in body/effect);
writing schedules an update. Vesk uses compiler-generated reactive regions
and fine-grained DOM updates rather than a React-style component VDOM.

```vsk
let &[count] = track(0)            // reactive binding; count auto-unwraps
const &[count] = track(0)          // const works too
let &[count, rawCell] = track(0)   // also bind the raw cell for APIs
```

### Core API (runtime APIs; auto-import status is listed explicitly)

- `track(initial)` — cell; `track(() => expr)` → derived; transform hooks
  via `track(v, get?, set?)`. Passing an existing tracked/derived returns it.
  `track` is a runtime export and is not compiler-auto-imported.
- `get(cell)` — read, subscribing inside effects/derived. Non-tracked pass
  through. It is a runtime export, not compiler-auto-imported.
- `set(cell, v)` — write; no-op if `Object.is(next, prev)`; schedules one
  microtask flush. It is a runtime export, not compiler-auto-imported.
- `derived(fn)` — lazy, memoized computed; re-runs only when dep clocks move.
  **Writing to tracked state during derived evaluation throws.**
- `effect(fn)` — run now + on dep change; return cleanup fn from `fn`.
- `pre_effect(fn)` — same, flushed before ordinary effects (advanced;
  **not auto-imported**).
- `untrack(fn)` — run without subscribing.
- `peek(cell)` — read without subscribing.
- `flushSync(fn?)` — flush pending, run fn synchronously, restore batching.
- `tick()` — Promise resolving on next animation frame (after paint).
- `on_destroy(fn)` — teardown for current block/component.

> **`batch` does NOT exist.** For synchronous multi-write flushing use
> `flushSync(fn)`. Never import `batch`.

### Scheduler semantics

- `set()` is **microtask-batched**: N writes in one turn → one flush. Reads
  right after `set()` see fresh cell values but stale DOM — use `flushSync`
  when you need immediate application.
- Flush order: `pre_effect`s → render blocks → `effect`s last.
- Effects created during initial setup are deferred until setup completes.
- Infinite loops guarded (~1001 rounds): *"Maximum update depth exceeded…"*.

### Deriveds chain

```vsk
let &[a] = track(1)
let &[b] = derived(() => a + 1)
let &[c] = derived(() => b + 1)
```

### untrack / peek

```vsk
component Notifier() {
	let &[count] = track(0)
	let &[loud] = track(false)
	effect(() => {
		const msg = untrack(() => loud ? "!!!" : "!")
		console.log(count + msg)   // re-runs ONLY when count changes
	})
	return <button onClick={() => peek(loud) ? count++ : loud = true}>go</button>
}
```

### Cleanup

```vsk
component Timer() client {
	let &[ms] = track(0)
	effect(() => {
		const id = setInterval(() => ms.set(Date.now()), 1000)
		return () => clearInterval(id)   // or on_destroy(() => clearInterval(id))
	})
	return <time>{new Date(ms).toISOString()}</time>
}
```

### Context

```vsk
import { createContext } from '@vesk/runtime';
const Theme = createContext('light');
// provider (in a component body):
Theme.set('dark');
// consumer (any descendant):
const theme = Theme.get();   // 'light' default if no ancestor set it
```

`createContext<T>(value): Context<T>`; `Context.get()` walks the parent chain
falling back to default; `set()` stores on nearest active component
(throws outside a component context).

## File-Based Routing

Vesk scans `app/` (configurable `appDir`) → route tree.

Exact filenames per directory: `page.vsk`, `layout.vsk`, `loading.vsk`,
`error.vsk`, `not-found.vsk`, `offline.vsk`, `network.vsk`, `middleware.ts`.
A directory becomes a route if it has a `page.vsk`, `layout.vsk`, or children.
Directories starting with `_` (e.g. `_components/`, `_lib/`) are skipped.

### Segment syntax

| Directory | URL | Notes |
| --- | --- | --- |
| `about/` | `/about` | static |
| `[slug]/` | `/:slug` | dynamic; decoded into params |
| `[...path]/` | `/:path` | catch-all; remaining segments joined with `/` |
| `(group)/` | *(nothing)* | route group: nesting without URL impact |
| `_private/` | — | skipped entirely |

Params are URI-decoded before passed as props.

### Props per file

- `page.vsk`: `{ params, …data }` — decoded params + server-fetched data
  spread at top level.
- `layout.vsk`: `{ children, params }`
- `loading.vsk`: `{ params }`
- `error.vsk`: `{ error, retry, params, statusCode, stack, url }` (500 default)
- `not-found.vsk`: `{ params, url }`
- `offline.vsk` / `network.vsk`: `{ url, params, retry, online, effectiveType, downlink, rtt, saveData }`

Search params are NOT props — use `useSearchParams()` or
`useRouter().search`.

### Matching semantics

- SSR matcher backtracks (a later static sibling can still match if a
  dynamic sibling fails deeper). On the client, first structural match wins —
  sibling order matters; put more specific routes first. Catch-all matches
  whatever remains.

### Layouts

```vsk
// app/blog/layout.vsk
component BlogLayout(props) {
	<section class="blog">
		<aside>…blog nav…</aside>
		<main>{props.children}</main>
	</section>
}
```

Group layouts wrap subsets without URL parts:
`(marketing)/layout.vsk` wraps `/` and `/pricing`, `(app)/layout.vsk` wraps
`/dashboard`, etc.

### Route manifest

Build emits per-route `{ path, isGroup, isDynamic, isCatchAll, page, layout,
loading, error, notFound, offline, network, children, chunk }`.

## Router API (`@vesk/runtime/router`)

`createRouter(routes, options)` (programmatic) and
`createFileRouter(tree, options)` (build route tree; adds chunk loading,
middleware, not-found handling).

```ts
const router = createFileRouter(tree, { container: document.getElementById('root')! });
router.start();
```

```ts
const router = createRouter({
	'/': () => import('./pages/Home'),
	'/blog/:slug': () => import('./pages/Post'),
}, { container: root });
router.start();
```

### RouterOptions

```ts
{
	container?: HTMLElement;       // default #root
	prefetch?: boolean;            // default true — hover-prefetch links
	viewTransitions?: boolean;     // default false (startViewTransition)
	hydrate?: 'full' | 'viewport' | 'idle' | 'interaction';  // default 'full'
	routeDataCache?: number;       // ms TTL; 0 = always refetch
	offline?: Function | string;
}
// FileRouterOptions adds: middleware?, render?
```

### Navigation pipeline

`navigate(path)` / `<Link>` clicks: `beforeEach` guards → save scroll →
loading indicator start (`loading.vsk` renders sync if present) → URL update
(+ tracked path/search) → optional view transition → render → hash scroll →
route data `fetch(path, { headers: { 'X-Vesk-Data': '1' } })` unless fresh →
loading finish. `navigate()` is sync when guards are sync, else a Promise.

**Navigation policy:** SPA navigation happens only via
`<Link>`/`<NavLink>`/`navigate()` and **opt-in** plain anchors bearing
`no-reload` or `data-no-reload`. Plain `<a href>` without the attribute always
does native navigation (incl. markdown-rendered links). The delegated click
listener respects modifier keys, non-left clicks, `target="_blank"`,
`download`, `rel="external"`, external origins, and `hash`/`mailto:`/`tel:`/
`javascript:` schemes.

### Guards

```ts
const unsub = router.beforeEach((to, from) => {
	if (!isAuthed() && to.startsWith('/admin')) return '/login'; // redirect
	if (hasUnsavedChanges()) return false;                        // block
	// return nothing → continue
});
unsub();
```

Async guards return Promises. Redirect loops capped at depth 5. Guards apply
to programmatic/Link navs only — browser back/forward cannot be blocked.

### Prefetch & view transitions

- Prefetch on by default: `start()` installs passive document `mouseenter`
  listener; hovering `a[href]` prefetches. Combine with `routeDataCache`.
- `viewTransitions: true` wraps each DOM swap in `startViewTransition`.

### Link / NavLink / Outlet / hooks

```vsk
import { Link, NavLink } from '@vesk/runtime/router';
<nav>
	<NavLink href="/" activeClass="active">Home</NavLink>
	<Link href="/about" class="cta">About</Link>
</nav>
```

- `Link`: SPA nav on plain left-clicks; passes through extra attrs; SSR
  renders normal `<a>`.
- `NavLink`: active when path equals `href` or (non-root) starts with it
  followed by end/`/`/`?`. `activeClass` default `'active'`; sets
  `aria-current="page"` unless `ariaCurrent: false`.
- `Outlet`: layout placeholder (display:contents div, `data-vesk-outlet`);
  comment node outside router context.
- `Redirect` (throw to redirect; status default 302), `redirect(url)`,
  `permanentRedirect(url)` (308), `NotFoundError` (throw → nearest
  not-found / 404), `notFound()`.

Hooks (all getters reactive): `useRouter()` (push/replace/back/forward/go/
refresh/prefetch/beforeEach/isLoading/progress/error/pathname/params/search/
setSearch/route/canGoBack), `useNavigate()`, `useParams()`, `usePathname()`,
`useSearchParams()` → `[URLSearchParams, setter]` (setter replace-navs).

> `@vesk/runtime/server` re-exports the router's `useParams` as `routerParams`
> to avoid clashing with the request-side `useParams`.

## SSR & Hydration

- `render()` → HTML string; dynamic text escaped; `on*` handlers excluded;
  `<style>` hoisted; `<Head>` merged with dedup; async components awaited.
- Streaming: `renderPageStream()` AsyncGenerator (prod server pipes chunks).
- Per-request SSR state isolated via `AsyncLocalStorage` — concurrent
  requests never mix data.
- **SSR HTML is plain HTML — hydration is markerless (the default).** The
  server emits **no** `<!--vsk:…-->` comments, no generated ids/classes, and no
  `data-*` hydration attributes (including `data-vsk-key`) — not even in dev.
  User-authored attributes are untouched. All hydration information lives in
  the compiler-generated client program (JS), and the client claims the server
  DOM **structurally** with a tree of per-parent walkers:
  `nextElement(tag, skipK)` walks the element children of an adopted parent,
  resolving each claim positionally (with static residue skipped).
  - Fully static trees ship **no hydration runtime and no JS** at all; pages
    without interactivity ship no JS.
  - Region fences (`if`/`for`/`map`/keyed lists) are runtime-created
    `document.createComment(...)` nodes only; SSR regions are inline.
  - Keyed lists carry identity in JS only.
  - Pass `markerless: false` to `renderPage`/`render()`/`compileClient` to get
    the legacy marker mode back (it is still supported and tested, but it is
    NOT what a normal build emits — do not assert on `<!--vsk-->` in output, and
    do not assert on `data-vsk-key` in SSR HTML).
- Strategies (router `hydrate` option or direct fns):
  - `'full'` (default) — hydrate immediately.
  - `'viewport'` — in-viewport now, rest via IntersectionObserver (rootMargin
    500px default).
  - `'idle'` — waits for the first requestIdleCallback window (timeout 3000),
    then hydrates the whole container in one run. `chunkSize` is accepted
    but has no effect.
  - `'interaction'` — on first click/touchstart/focus/mouseenter.
- Islands: `client` components render both sides + always in client bundle;
  `{#client}` blocks are SSR-stripped but present client-side.
- Error isolation: a throwing page errors itself only; SSR renders nearest
  `error.vsk` with status 500 (partial output never leaks); on the client the
  broken route's region shows its error UI while nav/footer/islands keep
  working.
- Keyed lists diff keys (`reconcile`); classic `for`/`while`/`switch`/`try`
  get flip-effect re-render.

## Client Boundary & Islands

- A plain component renders on the server; handlers/state hydrate on client.
- **Island** — `client` keyword renders on BOTH sides, always in client
  bundle: `component Clock() client { … }`. Position: after params or right
  after `component`. Composes: `export default async component X() client`.

### `{#client}` / `{#server}` blocks (SSR-stripped / rendered, scoped)

| Block | Server SSR | Client bundle |
| --- | --- | --- |
| `{#server}…{/server}` | rendered | stripped |
| `{#client}…{/client}` | stripped (SSR emits nothing) | rendered |

Validation: server components (default) may use `{#server}` (using
`{#client}` is an **error**); `client` islands may use `{#client}` (using
`{#server}` is an **error**). Blocks accept full statement-mode bodies.

```vsk
component ThemeToggle() client {
	let &[dark] = track(false)
	effect(() => dark.set(document.documentElement.classList.contains('dark')))
	<button onClick={() => {
		document.documentElement.classList.toggle('dark')
		dark.set(!dark.get())
	}}>Toggle theme</button>
}
```

## Styles

Per-component CSS in a `<style>` element anywhere in the body (either mode).
An unclosed `<style>` is a parse error. The compiler extracts it, emits a
literal `<style>` in SSR output, and on the client creates a `<style>` keyed
by the component id appended to `document.head` (SPA navs bring styles).

```vsk
component Card(props: { title: string }) {
	<div class="card"><h2>{props.title}</h2></div>
	<style>.card { border: 1px solid #ccc; padding: 8px; }</style>
}
```

Global CSS: `src/global.css` (created by `vesk init`) → copied to build as
`static/global.css`, linked from SSR HTML, watched in dev.

### Tailwind v4

```ts
import tailwindcss from '@vesk/plugin-tailwind';
export default defineConfig({ plugins: [tailwindcss({ entry: 'src/global.css', appDir: 'app' })] });
```

```css
@import 'tailwindcss';
```

Dynamic class bindings (`class={expr}`) are **not scanned** — keep a static
occurrence of any conditionally-used class in source, or use Tailwind's
`safelist`.

## Head & Metadata

`<Head>` works in both modes, anywhere in the body. Dedup by tag identity:
later `<title>` replaces earlier, repeated `meta[name=…]` collapse, page tags
override layout defaults. Managed elements: `title`, `meta`, `link`, `style`,
`script`, `base`.

```vsk
component AboutPage() {
	<Head>
		<title>About — My App</title>
		<meta name="description" content="All about us" />
	</Head>
	<h1>About</h1>
}
```

During SPA navigation the router applies the target route's head via the
`X-Vesk-Data` phase; head-only payloads don't re-render the body.

## TypeScript in `.vsk`

Full TS support; the component parser and syntax transformations are
AST-based rather than regex-based. Everything: interfaces/aliases, typed
props/destructuring,
generics on components, `let &[posts] = track<Post[]>([])`, casts/assertions/
non-null (`count as number`, `value satisfies Config`, `el!`), enums, mapped/
conditional/utility types, `keyof typeof`, template literals, optional
chaining.

- Type-only imports (`import type`, inline `{ type A }`) dropped from both
  bundles, never treated as component imports.
- Stripping removes annotations, `as`/`satisfies`/`!` (recursively), type
  args, and drops type-only statements (interfaces, aliases, enums,
  `declare`).

### Typechecking

```sh
npx vesk typecheck        # tsc-in-.vsk, strict by default; exit 1 on errors
npx vesk typecheck --no-strict
```

`vskToTsx`: `component` → functions, TrackDecls → typed aliases, `<style>`
and island modifier stripped; `generateVskDts` preserves props/types/imports;
check runs in memory (like vue-tsc/Volar). Diagnostics print as
`file(line,col): TSCODE: message`.

tsconfig essentials: `"jsx":"preserve"`, `"jsxImportSource":"@vesk/compiler"`,
`strict:true`, `noEmit:true`, moduleResolution `bundler`.

## Data Fetching

`useFetch` (auto-imported) — data loads on server, travels with HTML,
hydrates instantly, exposes reactive `loading`/`error`/`data`. `createResource`
is the underlying primitive for non-URL sources.

```vsk
component Posts() {
	const &[posts, postsCell] = track<Post[]>([])
	useFetch('/api/posts', { key: 'posts', into: postsCell, staleTime: 30_000 })
	if (loading) {
		<p>Loading…</p>
	}
	for (const p of posts; key p.id) {
		<article>{p.title}</article>
	} empty {
		<p>No posts.</p>
	}
}
```

### Options

`key` (default URL), `into` (cell), `body` (objects auto-JSON.stringify +
Content-Type, FormData/URLSearchParams/Blob/ArrayBuffer/strings pass raw),
`staleTime`, `keepPreviousData`, `retry` (extra attempts, default 0; GET only,
never retries 4xx), `retryDelay`, `timeout` (0 = off), `enabled: false`,
`dedupe` (default true). Typed variants: `useFetch.text/json/arrayBuffer`.

### Resource

`{ loading, error, data, refresh(), abort(), then/catch/finally }`; also
PromiseLike. `HttpError` (has `status`), `TimeoutError`.

### Mutations & shared state

```ts
import { mutate } from '@vesk/runtime/src/resource';
mutate('posts', newList);  // write cache + push into every live resource
mutate('posts');           // invalidate + refetch every live resource
```

Multiple components sharing a `key` share one cache entry and update
together. Resources deregister + abort via `on_destroy`.

### SSR behavior

Server dedupes per key; results record into per-request SSR store; promises
awaited before response flushes (`resolveSsrResources()`). Payload serializes
as a JSON-escaped data script; hydration reads it without refetching. Failed
SSR fetches memoize per render token; explicit `refresh()` bypasses. Relative
URLs resolve against the current request URL.

The PHP target embeds the same handoff: every server-resolved `useFetch` value
is recorded under its resource key (`options.key ?? url`) and `ssr_document`
writes `globalThis.__vsk_ssr_data = {...}` into the head — client resources
with a matching key settle from the payload instead of refetching. Keys must
match between the server call and the client `useFetch` (same `key` option).

## Forms & Server Actions

Progressive-enhancement: work without JS (native POST + server-rendered
validation errors), upgrade to JSON fetch when hydrated.

- Actions defined at **module top level** of the `.vsk` file. Compiler
  rewrites per bundle: server keeps `execute`; client gets a stub
  `{ id, url }` (execute never ships to browser).

```vsk
import { Form, Field, required, email, minLength, defineAction } from '@vesk/runtime'

const signup = defineAction({
	input: {
		name: required('Name is required'),
		email: [required('Email is required'), email('Enter a valid email')],
		password: minLength(6, 'Password must be at least 6 characters'),
	},
	execute: async (input) => { await createUser(input); return { ok: true }; },
})

component Signup() {
	<Form action={signup} onSuccess={() => console.log('done')}>
		<Field name="name" label="Name"><input name="name" /></Field>
		<Field name="email" label="Email"><input name="email" type="email" /></Field>
		<button type="submit">Sign up</button>
	</Form>
}
```

- `Form`: `action` = URL string (FormData POST) OR a `defineAction()` result/
  stub (JSON POST). Submit priority: `onSubmit` > object action > string URL.
  Events on the form element: `vsk-loading`, `vsk-success`, `vsk-error`.
  While submitting: `vsk-submitting` class + submit button disabled.
  `onSubmit(data, form)`, `onError(err)`, `onSuccess(res)`.
- `Field`: `name` (required), `label`, `rules?`, `errorClass?`; SSR marks
  `data-vsk-field="{name}"`; client writes first failing rule message into
  `data-vsk-error`. No-JS post-back failure re-renders referer with
  `__vesk_action_errors`.

### Validators (`{ validate(v): boolean, message }`)

`required(msg?)`, `email(msg?)`, `minLength(n, msg?)`, `maxLength(n, msg?)`,
`pattern(re, msg?)`, `custom(fn, msg?)`. All except `required`/`custom` pass
on empty values (optional fields).

### defineAction

- `defineAction(id, { input?, execute })` (explicit id) or
  `defineAction({ input?, execute })` (id from source hash). Returns
  `{ id, url: '/_vesk/action/<id>', input, execute }`. `execute(input, ctx)`
  runs ONLY on server. Endpoint `POST /_vesk/action/:id`.
- `getAction(id)`, `clearActions()`, `isFormAction(action)`,
  `validateActionInput(def, input)` → `[{ field, message }]`,
  `issuesToFieldMap(issues)`.
- `ActionContext`: `{ request, params, url, headers(), cookies(), locals(), redirect(url, status=303) }`.

### Round-trip

| Client | Server response |
| --- | --- |
| JS fetch (object action) | `200 { ok,data }` or `200 { ok:false, issues }` |
| No-JS native POST | failure re-renders referer with errors; success 303-redirects back |
| Cross-site browser submit | **403** (same-origin CSRF) |
| Unknown action id | **404** |

Body parsing: JSON, multipart/form-data, urlencoded, text→JSON; capped
(default 1 MiB → 413).

Plain forms: `<Form action="/api/contact">` POSTs raw FormData to the URL —
pair with an API route calling `req.formData()`.

## DOM Refs

`ref={callback}` is a generic client-side DOM attachment callback. The
compiler invokes the callback with the created element on the client and
removes `ref` from SSR HTML. It is not a value-binding attribute, a React
`useRef` object, or a `forwardRef` API.

Use a tracked cell when the element must be consumed elsewhere:

```vsk
component FocusInput() {
	let &[input, inputCell] = track<HTMLInputElement | null>(null)
	<input ref={(element) => inputCell.set(element)} />
	<button onClick={() => inputCell.get()?.focus()}>Focus</button>
}
```

`ref` callbacks are for DOM access and attachment. Do not assume React's
`ref.current` API, `forwardRef`, or callback behavior of receiving `null` on
unmount. The current compiler invokes the callback when creating the element;
use `effect()`/`on_destroy()` for explicit lifecycle cleanup.

## Two-Way Bindings

`bindValue`, `bindChecked`, and `bindGroup` are runtime helper factories, not
special JSX attributes. They return callbacks that are attached through the
generic `ref` attribute. **Import them explicitly** (they are not
compiler-auto-imported). Always destructure the raw cell (`&[v, cell]`) and
pass the cell itself — passing a plain value throws a "not a tracked object"
TypeError.

```vsk
import { bindValue, bindChecked, bindGroup } from '@vesk/runtime';

component NameField() {
	let &[name, nameCell] = track("")
	<input ref={bindValue(nameCell)} />
	<p>Hello, {name}</p>
}

component Toggle() {
	let &[dark, darkCell] = track(false)
	<input type="checkbox" ref={bindChecked(darkCell)} />
}
```

- `bindValue`: `input` event (or `change` on select; multi-select → array of
  checked option values); number/range coerce `'' → null`, else numeric;
  skips redundant state→DOM writes (avoids cursor fights).
- `bindChecked`: checkbox boolean, `change` event.
- `bindGroup`: radio (selected string) + checkbox group (array membership).

The valid relationship is:

```vsk
<input ref={bindValue(nameCell)} />
```

It is **not**:

```vsk
<input bindValue={nameCell} />
```

The second form is an ordinary attribute named `bindValue`; it does not
install a Vesk binding. The helper functions return callbacks, and `ref` is
the generic callback attachment point. The binding helpers return cleanup
functions internally, but the current generated ref invocation does not expose
React-style callback-ref lifecycle semantics; use `effect()` or `on_destroy()`
for explicit cleanup.

## API Routes (`app/api/**/route.ts` or `.js`)

```ts
import { VeskRequest, VeskResponse } from '@vesk/runtime/server';

export async function GET(req: VeskRequest) {
	return VeskResponse.json({ message: 'Hello!' })
		.setCookie('session', 'abc', { httpOnly: true, secure: true, maxAge: 3600 })
		.setStatus(201)
		.cors({ origin: 'https://app.example.com', methods: 'GET,POST' });
}

export async function POST(req: VeskRequest) {
	type HelloBody = { message: string };
	const body = await req.json<HelloBody>();
	return VeskResponse.json<{ received: HelloBody }>({ received: body });
}
```

- Verbs: `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `HEAD`, `OPTIONS`.
  Unimplemented → `405 { error }` + `Allow`; `OPTIONS` auto-answers 204.
- Non-`Response` returns JSON-serialized with 200. Thrown `redirect(url)` →
  HTTP redirect (status || 302); `notFound()` → 404 JSON.
- Dynamic/catch-all segments match pages; `params` is a Promise
  (Next-compatible): `const { msg } = await params`.

### Route config & hooks

```ts
export const config = { csrf: false, maxDuration: 10 };   // opt out CSRF; AbortController timeout
export async function beforeRequest(req, ctx) { /* return Response to short-circuit */ }
export async function afterRequest(res, ctx) { return res; }
```

- `config.csrf !== false` enforces same-origin check on mutating verbs →
  cross-site browser calls get **403**.
- `maxDuration` (seconds) wraps execution in AbortController.
- Global hooks via `runHooks('beforeRequest' | 'onError' | 'afterRequest')`.

### Ambient request helpers (`@vesk/runtime/server`)

`useParams()`, `useBody()`, `useRequest()`, `cookies()`, `headers()`,
`locals()`, `withValidation(req, schema, opts?)`.

### VeskRequest extras

`parsedUrl`, `query` (flattened searchParams), `ip` ('unknown' unless
trustProxy), `protocol`, `hostname`, `await req.body` (lazy parse),
`setTrustProxy(true)`.

### VeskResponse builders

`VeskResponse.json<Type>()/html/redirect(url, status=307)/rewrite(url)/next()`.
Chain: `.setStatus(n).setCookie(name,val,opts).clearCookie(name).redirect(url, status=302)
.setCsp(policy|false).setSecurityHeader(name,val|false).cache(ttlSeconds).noCache()
.cors({origin,methods,headers,credentials}).build()`. The instance `redirect()`
mutates status + `Location` and preserves the body, queued cookies and security
headers; the static default stays 307.
`await res.text()/json()` flush pending headers. Cookie defaults are
safe-by-default: **httpOnly + secure ON** unless explicit `false`,
`sameSite='Lax'`, `path='/'`.

### Validation (zod-compatible safeParse)

```ts
const data = await withValidation(req, LoginSchema);
if (data instanceof Response) return data;
return VeskResponse.json({ ok: true, data });
```

Failure → 400 `{ error:'Validation failed', issues:[{path,message}] }`.

### CORS / webhooks

```ts
const c = cors({ origin: 'https://app.example.com' });
export async function GET(req) {
	const pre = c(req);                 // OPTIONS → 204 preflight
	if (pre) return pre;
	return c.applyCors(VeskResponse.json({ ok: true }));
}

const stripeHook = webhook({ secret: process.env.STRIPE_SECRET!, handler: (event) => fulfill(event) });
export const POST = stripeHook;        // invalid sig → 401
```

Providers sign differently, so the signature details are options:

| Option | Default | Notes |
|---|---|---|
| `headerName` | `'x-webhook-signature'` | signature header to read |
| `signaturePrefix` | `'sha256='` | pass `''` for unprefixed hex |
| `algorithm` | `'SHA-256'` | `'SHA-512'` for Paystack |
| `signedPayload` | raw body | sign a field subset, not the raw body |

```ts
// Paystack signs `${amount}${reference}` — kobo amount then reference — with
// HMAC-SHA512 hex, unprefixed. The raw body never matches, so an algorithm
// override alone is not enough: both `algorithm` and `signedPayload` are needed.
type PaystackEvent = { event: string; data: { amount: number; reference: string } };
const paystackHook = webhook<PaystackEvent>({
	secret: process.env.PAYSTACK_SECRET!,
	headerName: 'x-paystack-signature',
	signaturePrefix: '',
	algorithm: 'SHA-512',
	signedPayload: (event) => `${event.data.amount}${event.data.reference}`,
	handler: (event) => fulfill(event),
});
export const POST = paystackHook;
```

`webhook()` is POST-only, compares signatures without early return, and treats a
`signedPayload` that throws (event missing the signed fields) as a bad signature
— 401, not a 500 — without running the handler. `signedPayload` runs *before* verification (the payload must be derived before it can be checked), so it receives unauthenticated data — keep it pure: read fields off the event and return a string.

- Config-level `security.cors` applies automatically in prod server; helper
  only for custom servers. `cors.credentials` opt-in, never with wildcard origin.

### Signed cookies

`signCookie(name, value, host?)` → "value.signature" (HMAC-SHA256);
`unsignCookie(name, signed, host?)` → original or null;
`setSignedCookie` / `readSignedCookie`. Sites to a deployment host optionally.

## Typed request locals and global augmentation

`MiddlewareContext<L>` and `locals<L>()` support explicit per-call typing.
Applications that want the same shape available everywhere can augment the
public `VeskLocals` registry once:

```ts
// app/types.d.ts
import type { User } from './types'

declare module '@vesk/types' {
  interface VeskLocals {
    user: User | null
    requestId: string
  }
}
```

After augmentation, unparameterized `MiddlewareContext`, `ServerEventContext`,
`locals()`, and `ctx.get('user')` use the declared types. Unaugmented projects
retain the historical arbitrary-key `unknown` behavior. For an isolated call,
the context also supports `ctx.set<MyLocals>('user', value)` as a
compile-time escape hatch; it does not change runtime behavior. A later
`ctx.get('user')` is typed from the globally augmented `VeskLocals`, not from
the previous call's type argument. The registry is a compile-time type contract; it does not
validate runtime values.

`createLocals<T>()` is a separate standalone typed store. It is not the same
object as the framework request locals returned by `locals()`.

## Middleware (onion model)

`app/middleware.ts` applies globally; a `middleware.ts` in any route dir
applies to that subtree and to API routes below it; files chain root → leaf.
Middleware runs for SSR pages and API handlers in dev, Node production and
inline platform/serverless builds. Static assets and prerendered output are
served before it.

```ts
import type { MiddlewareContext, MiddlewareNext } from '@vesk/types';

export async function middleware(ctx: MiddlewareContext, next: MiddlewareNext) {
	const start = Date.now();
	const res = await next();

	if (res) {
		res.headers.set('server-timing', 'app;dur=' + (Date.now() - start));
	}

	return res;
}
```

Rules:
- `MiddlewareNext` is `(rewrite?: string) => Promise<VeskResponse | null>`.
  Return the downstream response when post-processing it. The framework also
  preserves the response when middleware does `await next()` without returning
  it.
- A middleware that neither calls `next()` nor returns a response **continues**
  to the next middleware/route. Return `ctx.status(...)`, `ctx.json(...)`,
  `ctx.abortWithStatus(...)`, or another `Response` to stop.
- Returning a `Response` without `next()` short-circuits; the page/API handler
  never runs.
- `next('/new-path')` rewrites the URL for the rest of the chain and re-matches
  it: API→API, API→page, page→page and page→API rewrites are supported, in dev
  and production. The target's own middleware does not run twice; the source
  chain owns the onion and post-processes the response. Return `next(target)` or
  its downstream response. The browser URL stays unchanged; use `ctx.redirect()`
  to change it.
- Locals set via `ctx.set()` are visible during SSR (`locals()`) and in API
  handlers.
- Helpers are optional in the public type for backward compatibility but are
  always installed at runtime. Under strict TS, guard them or use a non-null
  assertion (`ctx.json!(...)`).

### MiddlewareContext

`MiddlewareContext<L>` has `request`, `params`, `url`, `locals`, `cookies`
(cookie jar; read with `cookies.get(name)` or direct record access),
`set`/`get`, and an optional property fallback into locals
(`ctx.user === ctx.locals.user`). Typed helpers:

| Member | Behavior |
|---|---|
| `cookies.get(name)` | Read one request cookie (canonical; `ctx.cookies[name]` is also supported). |
| `cookie(name)` | Legacy alias for `cookies.get(name)`. |
| `getHeader(name)` | Read a request header. |
| `header(name, value)` | Queue a header on the final response; applies to SSR, API and short-circuit responses. |
| `status(code)` / `json(body)` / `text(body)` / `html(body)` | Build a response. |
| `redirect(url, status?)` | Build a redirect response (`302` default). |
| `shouldBindQuery(schema?)` / `bindQuery(schema?)` | Parse/validate `ctx.url.searchParams`; schema uses `safeParse`; `bind*` throws. |
| `shouldBindJSON(schema?)` / `bindJSON(schema?)` | Parse/validate a clone of the JSON body; `bind*` throws. |
| `abort()` / `isAborted()` | Mark/check the chain aborted. `abort()` alone creates no response. |
| `abortWithStatus(code)` / `abortWithStatusJSON(code, body)` | Abort and build the response. |
| `errors` / `error(err)` | Collected `{ error }` records; `error()` records without throwing. |

`VeskResponse` from `next()` extends `Response` with `setCookie`, `clearCookie`,
`setStatus`, `statusCode`, `getHeader`, `setCsp`, `setSecurityHeader`, `cache`,
`noCache`, `cors`, and `build`. `next()` results are normalized for both SSR
and API responses, so this works across dev/prod/edge:

```ts
import type { MiddlewareContext, MiddlewareNext } from '@vesk/types';

export async function middleware(ctx: MiddlewareContext, next: MiddlewareNext) {
	const res = await next();

	if (res) {
		res.setCookie('visited', '1', { path: '/', httpOnly: false, secure: false });
		res.headers.set('x-request-id', crypto.randomUUID());
	}

	return res;
}
```

Cookie helpers queue values and flush on `build()` (the executor calls it).
Return the same response; rebuilding it with `new Response(...)` loses queued
cookies. Upgrade a plain `Response` with `toVeskResponse()` from
`@vesk/runtime/server` before calling cookie helpers. `clearCookie(name, opts?)`
expires a cookie; no name clears every queued cookie on that response.

### Redirects / rewrites / short-circuits

```ts
export async function middleware(ctx: MiddlewareContext, next: MiddlewareNext) {
	if (!ctx.cookie!('session')) {
		return ctx.abortWithStatusJSON!(401, { error: 'Unauthorized' });
	}

	if (ctx.url.pathname === '/health') {
		return ctx.json!({ ok: true });
	}

	if (ctx.url.pathname.startsWith('/old')) {
		return next('/new');
	}

	if (ctx.url.hostname === 'www.example.com') {
		return ctx.redirect!('https://example.com' + ctx.url.pathname, 308);
	}

	return next();
}
```

Bare `ctx.abort()` only sets the flag; use `abortWithStatus*` (or return a
response) for deterministic early exits. Thrown `redirect()` errors and
`Response.redirect()` relative URLs are normalized. `TypeError` from middleware
becomes a 500 rather than crashing a serverless/edge invocation.

`createFileRouter(tree, { middleware: [async (ctx, next) => …] })` — client
ctx `{ url, params, router, locals }`; throwing `redirect()`/`notFound()` →
replace-nav / not-found UI.

Middleware edits hot-reload in dev. Middleware responses are honored on API
routes in dev exactly as production. Keep middleware edge-portable: use Web
APIs (`Request`, `Response`, `Headers`, `URL`, `crypto`), not `fs`/`path`/`http`.

## Cookies

- Read: `cookies()` (CookieStore → `get/getAll/toString`). Server reads
  `Cookie` header via ambient context; browser falls back to `document.cookie`.
  Middleware: use `ctx.cookies.get('sid')`; direct `ctx.cookies['sid']` and
  the legacy `ctx.cookie('sid')` alias also work.
- Write: `VeskResponse.setCookie(name, value, opts)` — defaults httpOnly+secure
  ON, sameSite Lax, path `/`. `.clearCookie(name)` → maxAge 0.
- Signed: HMAC-SHA256 helpers above.

## Server Events & Error Reporting (`app/_events.ts`)

```ts
import type { ServerEventContext } from '@vesk/types'

export async function onStart(ctx: ServerEventContext) { ctx.set('booted', true) }
export async function onRequest(ctx: ServerEventContext) { /* per request */ }
export async function onError(err: unknown, ctx: ServerErrorContext) { /* report */ }
export async function onStop(ctx: ServerEventContext) { /* shutdown / HMR */ }
```

`ServerEventContext` is a superset of `MiddlewareContext` (`set`/`get`/`locals`
plus the Node `http.Server`, `null` on serverless/edge). Lifecycle timing:
`onStart` once at boot (or lazily once per isolate on serverless/edge),
`onRequest` per request, `onStop` on graceful shutdown (Node servers only).
Values `set()` during `onStart` land in the **server-wide** context and are
pre-seeded into every request's `locals`.

- **`onError` is the production error-reporting seam.** Production never leaks
  a stack trace to the client (the right default), which otherwise left an
  adopter two bad options. `ServerErrorContext` carries `url`, `routePath`,
  `target` (`'node' | 'edge' | 'dev'`), `status`, `durationMs`, and `version` +
  **`buildId`** from the build manifest, so a report can be tied to a deploy.
- Two registration paths, deliberately: a **plugin's** `onError(err, ctx)` and
  `_events.ts`'s. The `_events.ts` one is the one that matters in production —
  production has no plugin objects — while a plugin's hook is available in dev.
- A hook that throws is caught and logged, never escalated into a second
  failure (a reporting outage must not take down a page that was already
  failing); one failing hook does not stop the others; and one request is
  never reported twice.
- `_events.ts` may import local modules (e.g. `../src/schema/generated`):
  dev bundles the file with esbuild before importing it, so extensionless
  relative imports resolve; the PHP build compiles the whole import graph to
  standalone PHP (circular imports fail loudly). Keep the file free of
  `globalThis` and Node built-ins — `process.env` is supported on both.

## Testing components (`@vesk/testing`)

```bash
npm i -D @vesk/testing
```

```ts
import { mount, renderComponent } from '@vesk/testing'

const { html, head, props } = renderComponent(source, 'Counter', { start: 1 })
const view = mount(source, 'Counter', { start: 1 })
view.text('.label'); view.attr('button', 'class'); view.has('.bump')
await view.click('.bump'); view.input('.field', 'hi')
view.flush(); await view.waitFor(() => …); view.unmount()
```

- `renderComponent(source, name?, props?, opts?)` compiles + SSRs a `.vsk`
  source in-process. It throws the compiler's own code-frame diagnostic when the
  source does not compile, so a broken fixture reads like a compile error
  rather than an empty string (a test helper that silently returns `''` is
  worse than none). `opts.hydrate: false` renders the non-hydrate emitter,
  which is a different assertion.
- `mount(...)` puts that output in a real DOM (linkedom) and returns a driver:
  `text`, `attr`, `has`, `all`, `click`, `input`, `flush`, `waitFor`, `unmount`.
  Ambient `document`/`window`/`Event`/`Node` are installed for the mount and
  **restored on `unmount()`**, so mounts do not leak into each other.
- `attrOf(html, selector, attribute)` reads a head/attribute out of a fragment,
  decoded the way a browser would.
- Deliberately **not a browser**: no layout, no network, no service worker.
  Anything that needs a real one (hydration against a live page, click-through
  navigation, viewport behaviour) still belongs in `tests/hydration-test.mjs`
  against a running server.

## Configuration (`vesk.config.ts` / `.js`)

Everything optional, validated at CLI start. Every key + default:

```ts
import { defineConfig, preset } from '@vesk/compiler';
import tailwindcss from '@vesk/plugin-tailwind';

export default defineConfig({
	appDir: './app',            // default './app'
	outDir: '.vesk',            // default '.vesk' (resolved relative to appDir parent)
	publicDir: './public',      // default './public'

	security: preset('production', { trustProxy: true }),  // see below
	// security: false                                    // ambient protections off; autoEscape remains on

	plugins: [ tailwindcss({ entry: 'src/global.css', appDir: 'app' }) ],

	ssg: {},                    // prerender pages exporting getStaticPaths/Props

	routeDataCache: 0,          // ms SPA route-data TTL; 0 = always refetch

	md: { html: 'escape' },     // 'escape' | 'allow' | 'allowlist'
});
```

### VeskSecurity (strict preset)

`autoEscape:true`, `csrf:true`, `xFrameOptions:'DENY'`,
`contentSecurityPolicy` (self-only + style-src 'unsafe-inline' for component
styles), `hsts:'max-age=31536000; includeSubDomains'`,
`referrerPolicy:'strict-origin-when-cross-origin'`, and `redactLogs:true`.
`cors`, `trustProxy`, and `rateLimit` (`{ windowMs, max }`) are optional
`VeskSecurity` fields — opt-in, not in the strict preset; compose them via
`preset('production', { rateLimit: { windowMs: 60000, max: 100 } })`.

Presets: `preset('production')` (the strict security defaults),
`preset('development')` (strict minus CSP), `preset('minimal')`
(autoEscape only; SAMEORIGIN framing; no CSRF/HSTS/CSP), or `security: false`.
`security: false` disables ambient protections but keeps `autoEscape: true`.
Compose: `preset('production', { trustProxy: true })`.

Normalization: unknown preset names throw; `md.html` ∈
escape|allow|allowlist; plugins must have name + ≥1 recognized hook
(`onCSS`, `onFileWatch`, `onTransformJS`, `onBuildStart`, `onBuildEnd`,
`onRequest`, `onStart`, `onStop`, `onHead`, `onHtml`, `php` — object or
function) or a non-empty `provides` record, otherwise the plugin "will never
be called" and the config fails. (`onError` also runs at request time but is
not part of the recognized-hook check.) A broken prod config **fails closed** (secure
defaults + loud warning). Config load order: `.env` → `.env.local` →
`vesk.config.js` (preferred over `.ts`, transpiled, `@vesk/compiler` globals
injected) → `defineConfig()` → `validateConfig()`.

API: `defineConfig`, `preset(name, overrides)`, `definePlugin`, `validateConfig`,
`MD_DEFAULT_ALLOW_TAGS`.

## Security (on by default)

- **CSRF**: mutating requests (POST/PUT/PATCH/DELETE) from browsers need
  `Origin`/`Referer` authority equal to request `Host`; cross-site browser
  submissions → 403. Applies to server actions + API routes (opt out per-route
  with `export const config = { csrf: false }`).
- **Rate limiting**: server protection is available and can be configured in
  the server/security layer; it is not a field in the compiler's strict
  security preset. Proxy headers are honored only when `trustProxy` is enabled.
- **Body limit**: `maxBodyBytes` default 1 MiB → 413.
- **Error exposure**: detailed errors render only outside production
  (`vesk start` sets `NODE_ENV=production`).
- **Serialization safety**: inline data scripts through `safeJsonForScript()`
  (escapes `<` and U+2028/2029, blocking `</script>` breakout).
- HMR WebSocket origin-checked against loopback; HMR eval hook nonce-gated.
- Static/prerendered paths resolved through a containment helper.

## SSG

```ts
export default defineConfig({ ssg: {} });
```

- `getStaticProps` (sync or async) on `page.vsk`: returned `props` spread into
  page props + serialize into the page data script.
- `getStaticPaths` (for dynamic routes): `paths: [{ params: { slug } }]` — one
  HTML per path. Paths are containment-checked (can't write outside
  `prerendered/`).
- Output under `prerendered/` (`index.html`, `about.html`, `blog/hello.html`).
  Prerendered pages ship **no client JS** when fully static. XML sitemap
  prioritizes them (0.80/weekly).
- Unlisted dynamic paths fall through to SSR. Pair with ISR.

## ISR (stale-while-revalidate)

- `revalidate` in **seconds**; `revalidate <= 0` (default) disables caching.
- Fresh hit → cached, `stale:false`. Expired → stale value returned
  immediately + background refresh; failed refresh keeps stale entry.
- Page-level:

```vsk
// in any page.vsk
export const revalidate = 60
export const isrTags = ['posts']
```

- Direct `@vesk/runtime/server` API: `isr(key, fetcher, {tags,revalidate})` →
  `{data, stale}`; `pageIsr(path, renderFn, opts)`; `componentIsr(key, renderFn,
  opts)` (tag index `comp:<key>`); `revalidatePath(path)` (prefix-inclusive;
  trailing slashes collapse); `revalidateTag(tag)`; `revalidateComponent(key)`;
  `clearIsrCache()`; `isrConfigToRevalidate(config)`.

## Built-In Headless Primitives (`Show`/`For`/`Switch`/`Match`)

These are compiler-auto-imported inside component bodies. They may also be
imported explicitly from `@vesk/runtime` in ordinary modules. **Call as
expressions** inside `{…}` — a bare statement call compiles but renders
nothing. Object-literal
props can't contain literal JSX — pass strings/numbers/nested arrays or
precomputed values.

```vsk
import { Show, For, Switch, Match } from '@vesk/runtime';

<div>{Show({ when: user, children: 'Signed in', fallback: 'Guest' })}</div>
<ul>{For({ each: tags, children: (t, i) => <li>{t}</li>, fallback: 'untagged' })}</ul>
```

- `Show({ when, children, fallback })`
- `For({ each, children: (item, index) => …, fallback })`
- `Switch({ children, fallback })` + `Match({ when, children })`

> Prefer native statement-mode `if`/`for` (live reactive regions); these
> primitives are for JSX expressions and shared render helpers.

## Other Built-Ins (auto-imported)

- `<Portal target>` — teleport DOM nodes to another target.
- `<Md>` — markdown component; GFM tool; configurable raw-HTML policy via
  `vesk.config.ts` `md.html` (`escape`/`allow`/`allowlist` with default
  allowTags list); `<Image>` responsive images + sharp pipeline;
  `<Experiment>` A/B testing.
- Consider importing `Md`/`Image`/`Portal`/`Experiment` explicitly if not on
  the auto-import list (check the Components auto-import section above).

## Deployment Targets

`vesk build --target <node|edge|static|php>` chooses the runtime/package;
`--platform <name>` selects a provider artifact shape for node/edge builds —
they are separate options. `vesk deploy --target static|php [--zip] [--out <file>]
[--skip-build]` builds the selected target then packages the output directory
(`--skip-build` packages what already exists; zip creation requires `python3`).

```ts
export default defineConfig({
  deployment: {
    target: 'php',        // node | edge | static | php
    basePath: '/',        // '/subdir' when hosted under a subpath
    output: 'dist-php',   // optional output directory
    trailingSlash: 'ignore',
    php: { minimumVersion: '8.2' },
    static: { spaFallback: true },
  },
});
```

CLI `--target` overrides config.

| Capability | node | edge | static | php |
|---|---|---|---|---|
| Vesk SSR runtime | yes | yes | prerendered only | yes |
| Client hydration/assets | yes | yes | yes | yes |
| TS API routes (`app/api`) | yes | yes | no runtime API | yes (compiled to PHP) |
| Dynamic SSR without prerender | yes | yes | no | yes |
| Middleware / server actions | yes | yes | no | yes |
| DB access | Node drivers | edge-compatible | n/a | PDO + SlintORM transports |

Static output (`dist-static/`): prerendered route HTML, `assets/`, public
files, `vesk-static-manifest.json`, `.htaccess`/`_redirects`/`nginx.conf.example`.
Build forces SSG for routable pages; dynamic routes ship only when prerendered
(`getStaticPaths`).

## PHP Shared Hosting (`--target php`)

Output `dist-php/` (configurable) — upload its contents to the document root
(`public_html` on cPanel; keep `.htaccess`; nginx needs
`try_files $uri $uri/ /index.php?$query_string;`):

- `index.php` front controller + `.htaccess` rewrite
- `vesk/runtime/bootstrap.php` — request parsing, headers/cookies, JSON/form
  bodies, routing, dispatch
- compiled SSR pages (`vesk/ssr/`), API routes, route middleware, server
  actions (`vesk/actions.php`), and `_events.ts` lifecycle hooks
- `vesk/manifest.php`, config/route manifests, prerendered HTML
- `vesk/slintorm/runtime.php` + generated schema when the `slintorm-php`
  plugin is enabled; hashed client assets + public files

Health check: HTTP `/__vesk/health` or `php vesk/runtime/bootstrap.php --check`.

Rules:

- PHP 8.2+; the host needs the PDO extension for the chosen database (plus
  `curl` for outbound `fetch`, `ext-mongodb` for MongoDB).
- **Node built-ins cannot run at request time.** API routes, middleware,
  server actions, and `_events.ts` are compiled to PHP by Vesk — use Web
  APIs and Vesk server helpers, never `node:fs`/`node:path`/other Node-only
  code. `process.env` is supported: it compiles to the PHP runtime equivalent.
- Keep SQLite/cache directories writable and outside the public document root.
- `vesk build --target php` **recreates `dist-php/storage/database.sqlite`** —
  live SQLite data must use an absolute `DATABASE_URL` outside `dist-php/`
  (or be backed up/restored across deploys). MySQL/PostgreSQL avoid this.
- **SSR→client data transfer:** server-resolved `useFetch` values are embedded
  as `globalThis.__vsk_ssr_data` (keyed by `options.key ?? url`), so client
  resources settle from the payload on hydration instead of refetching — the
  server and client calls must use the same `key`.

## SlintORM & Database Wiring

The shared PHP + SlintORM stack (create-vesk `shared-php` / `shared-php-node`
templates) keeps one `_events.ts` that works on both Node and PHP:

```
src/models.ts                 annotated interfaces (@auto, @length, @unique,
                              @json, @softDelete, not null, nullable…)
src/register.ts               orm.defineModel<User>("user", "User") — the schema
                              generator reads these calls
src/schema/generated.ts|json  generated by `slintorm generate`
slintorm.config.js            CLI (generate/migrate) DB resolution
app/_events.ts                runtime DB seeding for both targets
```

```bash
npm run db:setup   # slintorm generate + slintorm migrate (local SQLite)
```

`slintorm.config.js` resolves the CLI database — mirror the same logic in
`_events.ts`, because the ORM runtime does **not** read the config file:

```js
const env = globalThis.process?.env ?? {};
const url = env.DATABASE_URL || 'sqlite:./storage/database.sqlite';
// scheme → driver map (postgres/mysql/mariadb/sqlite/mongodb/http/https);
// DB_DRIVER overrides; strip the `sqlite:` scheme — the Node adapter treats
// databaseUrl as a bare filename, the PHP runtime accepts both forms
export default { driver, databaseUrl, dir: './src', logs: false };
```

`app/_events.ts` canonical pattern (PHP-compilable — no `globalThis`, no Node
built-ins; `process.env` is fine):

```ts
import type { ServerEventContext } from '@vesk/types';
import ORMManager from 'slintorm';
import { schema, type ModelMap } from '../src/schema/generated';
import { registerModels } from '../src/register';

export async function onStart(ctx: ServerEventContext) {
  const env = process.env;
  const url = env.DATABASE_URL || env.VESK_DB_DSN || 'sqlite:./storage/database.sqlite';
  // …resolve driver (DB_DRIVER override + scheme map), strip the sqlite: scheme…
  const runtimeSchema = JSON.parse(JSON.stringify(schema));
  const orm = new ORMManager<ModelMap>({ schema: runtimeSchema, driver, databaseUrl });
  await registerModels(orm);
  ctx.set('db', orm.DB);   // server-wide locals, pre-seeded into every request
}
```

Without `driver`/`databaseUrl`, SlintORM falls back to `:memory:` — writes
vanish and reset on every `_events.ts` HMR reload (onStart re-fires).

Typed access — augment `VeskLocals` once (`src/vesk-locals.d.ts`):

```ts
import type ORMManager from 'slintorm';
import type { ModelMap } from './src/schema/generated';

declare module '@vesk/types' {
  interface VeskLocals { db: ORMManager<ModelMap>['DB']; }
}
```

Then handlers read `const db = req.get('db')` — no ORM imports in routes.

Environment variables (Node + PHP): `DATABASE_URL` is canonical; `DB_DRIVER`
only when the scheme is ambiguous; legacy `VESK_DB_DSN`, `VESK_DB_USER`,
`VESK_DB_PASS`, `VESK_SQLITE_PATH`/`SLINTORM_SQLITE_PATH`, `VESK_MONGO_URI`,
`VESK_POSTGREST_URL`/`VESK_POSTGREST_KEY`/`VESK_POSTGREST_SCHEMA` remain
supported. The PHP bootstrap defaults to `sqlite:./storage/database.sqlite`
(relative to `dist-php/`) when nothing is configured; host env values and
`dist-php/.env` override the plugin default.

Pitfalls:

- **`@unique` columns are NOT NULL** — SlintORM's migrator makes unique
  columns NOT NULL even with `@nullable`; a missing value fails the insert
  with an ORMError. Validate in the route (400) or drop `@unique`.
- Keep `slintorm.config.js`, `src/models.ts`, and `src/schema/generated.*` in
  sync — re-run `npm run db:setup` after model changes.
- `_events.ts` relative imports must be compilable for PHP: the build
  resolves and inlines the module graph (extensionless imports OK); circular
  imports and unsupported syntax fail the PHP build loudly.

## Conventions & Pitfalls (checklist)

- **Statement mode is first-class & preferred for pages.** Cover both modes;
  don't write only expression-mode.
- **Never import `batch`** — use `flushSync`.
- **TrackDecl syntax** is `let &[x] = track(0)`; bind the raw cell as the
  second name when passing to `bindValue`/`untrack`/`peek`/isr `into`.
- **`on*` handlers never appear in SSR HTML.** Don't rely on them server-side.
- **Form values are property bindings**, not attributes.
- **No `<slot/>`** — only `{props.children}`.
- **Search params are not props** — use `useSearchParams()`/`useRouter().search`.
- **Middleware:** `next()` resolves to `VeskResponse | null`; return it when
  post-processing. `await next()` without returning is also supported. Calling
  neither `next()` nor returning a response continues to the route; return a
  response or `abortWithStatus*` to short-circuit.
- **Islands capture browser-only APIs** (`window`/`document`) inside
  `client` components or effects/`{#client}` blocks — never at top level of a
  server-rendered body.
- **API route `params` is a Promise** — `await params`.
- **Angle-bracket `<T>expr` assertions don't work** — use `as`. Generic arrows
  need `<T,>`.
- **Tailwind doesn't scan dynamic class bindings** — keep classes static.
- **Island/`#server`/`#client` validation** is enforced by the compiler —
  server components can't use `{#client}`, islands can't use `{#server}`.
- **SSR HTML carries no hydration markers and no `data-vsk-*`.** Markerless is
  the default. Never assert on `<!--vsk-->`/`data-vsk-key` in server output,
  and never hand-write one to "fix" a mismatch.
- **Never hardcode `client.js`** in a production context — assets are
  content-hashed; read the name from the build manifest (`config.json` `assets`).
- **Two components with the same name in different files silently diverge**
  (client keeps the last, SSR keeps the first) — the build warns; rename one.
- **Namespace member-expressions are not values.** `{UI.max}` and
  `<UI.Sub.Card />` are `V0410`; only `<UI.Card />` resolves.
- **PHP target: no Node built-ins at request time** — Web APIs / Vesk server
  helpers only in API routes, middleware, server actions, and `_events.ts`
  (`process.env` is the supported exception).
- **SlintORM: `@unique` columns are NOT NULL** — even with `@nullable`;
  validate the value in the route or drop `@unique`.
- **`vesk build --target php` recreates `dist-php/storage/database.sqlite`** —
  live SQLite data needs an absolute `DATABASE_URL` outside `dist-php/`.
- After editing `packages/compiler/src`, run
  `npx tsx packages/cli/src/build-packages.ts` before probing.
