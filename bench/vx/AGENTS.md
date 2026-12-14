# AGENTS.md — MANDATORY Vesk contract

> STOP. This is Vesk, not React. Read before any edit; this file wins.
> Agent harnesses: treat BLOCKING RULES as hard constraints, not suggestions.

## BLOCKING RULES

- NEVER use React/Next/Vue/Solid idioms, packages, hooks, or mental models.
- ALWAYS use `.vsk`, `component`, Vesk runtime APIs, and file-based routes.
- REJECT ON SIGHT: `useState`, `useEffect`, `useMemo`, `useRef`, `useContext`,
  `React.FC`, `ReactNode`, `'use client'`, `getServerSideProps`, imports from `'react'`,
  `'next'`, or `'next/*'`.
- REJECT ON SIGHT: `const [x, setX] = track(...)`, `setX(...)`, `batch()`,
  `req.form()`, `saveAs()`, `.Buffer`, `[x, setX]` from `track()`/`useState()`.
- REQUIRED TRACKDECL: `const &[x] = track(initial)`; write `x = value` or `x++`.
  Raw cell only via `const &[x, xCell] = track(initial)`.
- VERIFY BEFORE DONE: `npx vesk typecheck` and `npm run build`; add tests for behavior changes.
- If unsure, stop guessing: read installed `@vesk/*` declarations or ask.

## STOP CONDITION

If your draft contains any REJECT ON SIGHT pattern, delete it before proceeding.
If an API is not attested here or in installed declarations, do not invent it.
Do not claim completion until every relevant verification command has passed.

## QUICK MAP

```
app/                 # page.vsk, layout.vsk, loading/error/not-found/offline/network
  api/**/route.ts    # exported HTTP verbs; VeskRequest in, VeskResponse out
  middleware.ts      # onion middleware; nested files scope to subtree
app/global.css       # Tailwind entry; component CSS uses <style>
public/              # static files; vesk.config.ts configures plugins/docs/security
```

Commands: `npm run dev`, `npm run typecheck`, `npx vesk typecheck`, `npm run build`, `npm run start`.
Interactive API docs: `/docs`. Scripts: `npx vesk seo`, `npx vesk migrate --dry-run --list`.

## COMPONENTS AND BODY MODES

- Declare UI with `component Name(props: Props) {}`. `async` precedes `component`;
  `client` follows the parameter list. Duplicate component names are a bug.
- Expression mode: `return <jsx>`. Statement mode: bare JSX plus `if`, `for`,
  `while`, `switch`, `try`, declarations, and parenthesized guard returns.
- Prefer statement mode for pages/control flow. No `{#if}`; use `if`/`else` or
  `<Show>`, `<Switch>`, `<Match>`. No `key` prop; use `for (const x of xs; key x.id; index i)`.
- No JSX in object/array literals or after assignments. No class declarations in bodies.
- `{props.children}` is the only children channel; no `<slot/>`. `class={expr}` for dynamic classes.
- `on*` handlers are SSR-omitted; `ref={callback}` is a DOM callback, not a React ref.
- Add tests in both expression and statement mode when touching component bodies.

## REACTIVITY

```vsk
import { track } from '@vesk/runtime'

component Counter() {
  const &[count] = track(0)
  const &[name, nameCell] = track('Ada')
  <button onClick={() => count += 1}>{count}</button>
}
```

- `track()` is explicit import; `&[...]` creates a TrackDecl. First binding is the
  unwrapped value; second is the raw cell for APIs that need a cell.
- Correct: `x = value`, `x++`, `count += 1`. Wrong: `[x, setX] = track()`, `setX(v)`.
- With `&[...]`, never call `get(x)` / `set(x, v)`; `get` / `set` take a raw
  cell (`xCell`) or a plain `const cell = track(v)` outside `&`.
- Auto-imported in components: `effect`, `derived`, `untrack`, `peek`, `tick`,
  `flushSync`, `on_destroy`, `createContext`, `useFetch`, `createResource`,
  `Form`, `Field`, validators, `defineAction`, `Link`, `NavLink`, `Outlet`,
  `Show`, `Switch`, `Match`, router hooks (`useRouter`, `useSearchParams`,
  `useNavigate`, `useParams`, `usePathname`), `redirect`, `notFound`, `Image`,
  `Portal`, `Pending`, SEO helpers. List is non-exhaustive; check declarations.
- Explicit imports: `track`, `get`, `set`, `pre_effect`, `bindValue`, `bindChecked`,
  `bindGroup`; `mutate` comes from `@vesk/runtime/src/resource` and is for
  server-side invalidation. `batch` does not exist.
- Effects run immediately and on change; return cleanup or use `on_destroy()`.
  Derived values never write tracked state; `flushSync(fn)` flushes writes now.

## ROUTING AND DATA

- Routes: `about/` -> `/about`, `[slug]/` -> `/:slug`, `[...path]/` -> catch-all,
  `(group)/` -> layout group, `_private/` -> skipped. Exact special names only.
- `page.vsk` gets `{ params, ...data }`; `layout.vsk` gets `{ children, params }`.
  Search params use `useSearchParams()` / `useRouter().search`, not props.
- Use `Link` / `NavLink` / `useNavigate()` for SPA navigation. Plain `<a>` is native
  unless it has `no-reload` or `data-no-reload`.
- `useFetch()` is auto-imported SSR fetching: `useFetch(url, { key, into, staleTime })`.
  Resource exposes `loading`, `error`, `data`, `refresh()`, `abort()`. No `useEffect` fetching.
- Server-side invalidation: `mutate(key)` from `@vesk/runtime/src/resource`.

## FORMS, BINDINGS, ISLANDS

- `defineAction({ input, execute })` lives at module top level; `execute` stays server-side.
  Validate again on the server. CSRF rejects cross-site browser mutations by default.
- Bindings are explicit: `ref={bindValue(cell)}`. Never `bindValue={cell}`. Pass the raw cell.
- `client` after params makes an island; islands render server + client. Browser APIs go
  in `client` components, effects, or `{#client}`. `{#client}` is SSR-stripped; `{#server}` is client-stripped.
- SSR HTML is markerless by default; do not assert on `<!--vsk-->` or `data-vsk-key`.

## SERVER APIs, MIDDLEWARE, SECURITY

```ts
import { VeskRequest, VeskResponse } from '@vesk/runtime/server'

export async function POST(req: VeskRequest) {
  const input = await req.json<{ title: string }>()
  return VeskResponse.json({ ok: true })
}
```

- API files export `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, etc. Dynamic `params` is a Promise: `await params`.
- Typed views: `queryAs<T>()`, `headersAs<T>()`, `cookiesAs<T>()`, `paramsAs<T>()` are unchecked.
  `formDataAs<T>()` parses form fields; repeated names become arrays; no schema validation.
- Uploads: `req.file(name, options?)` / `req.files(name?, options?)`. Success returns
  `VeskFile`/`VeskFile[]`; failure may return a `Response`. Check `instanceof Response`
  before `bytes()`, `arrayBuffer()`, or `text()`.
- Middleware uses onion flow: `const res = await next()` is enough; return `res`
  when post-processing. Returning a `Response` **without calling `next()`**
  short-circuits; `next('/path')` rewrites. Use Web APIs only. `ctx.set()`
  values appear via `locals()`.
- Defaults: escaped text, CSRF, DENY framing, HSTS, redacted logs, CSP, 1 MiB body cap.
  Weaken only with explicit per-route/global config and a concrete reason.
- SSG/ISR: `getStaticPaths` / `getStaticProps` with `ssg: {}`; `revalidate` in seconds,
  optional `isrTags`; `revalidate <= 0` disables caching.

## TYPESCRIPT, STYLE, DOCS

- `.vsk` supports the full TypeScript surface: interfaces, aliases, generics, casts,
  `satisfies`, enums, mapped/conditional types. Use `as T`; generic arrows need `<T,>`.
- Type-only imports are erased. `npx vesk typecheck` reports `file(line,col): TSCODE: message`.
- Component CSS: `<style>` in body. Global/Tailwind CSS: `app/global.css`. Tailwind cannot
  see dynamic classes unless a static occurrence or safelist exists.
- `<Head>` manages `title`, `meta`, `link`, `style`, `script`, `base`; page tags override layouts.
- `@vesk/docs` derives OpenAPI from route types/middleware and serves `/docs`; no CDN at runtime.

## REJECTION TABLE

| MYTH / REJECTED CLAIM | VESK RULE |
|---|---|
| React/Next app | Vesk `.vsk` components and file routes |
| `useState` / setter pair | `const &[x] = track(v)`; assign `x` |
| `[x, setX] = track()` | `&[...]` destructuring only |
| `useEffect` fetch | `useFetch()` SSR resource |
| `useMemo` / `useRef` / `useContext` | `derived()` / `ref={cb}` / `createContext()` |
| `React.FC` / `<slot/>` | TS props / `{props.children}` |
| `{#if}` / JSX `key` prop | statement `if` / `for (...; key x.id)` |
| `bindValue={cell}` | `ref={bindValue(cell)}` |
| `batch()` | `flushSync(fn)` |
| `page.tsx` / `route.jsx` | `page.vsk` / `route.ts` |
| `getServerSideProps` | `page.vsk` SSR + `useFetch()` |
| sync API `params` | `await params` |
| middleware must return `await next()` | `await next()` preserves the response; return it when post-processing |
| `req.form()` | `formDataAs<T>()` / `file()` / `files()` |
| "`getStaticProps` is React-only" | Vesk SSG export with `ssg: {}` |

## COMPLETION GATE

- [ ] No `REJECT ON SIGHT` pattern remains in the change.
- [ ] Every tracked value uses `&[...]`; no `setXxx` setter pair exists.
- [ ] Component changes are covered in statement mode and expression mode when applicable.
- [ ] `npx vesk typecheck` passed.
- [ ] `npm run build` passed for behavior/build changes.
- [ ] Tests were added/updated with assertions, not just code changes.

Keep this file authoritative for AI agents working in this repository.
