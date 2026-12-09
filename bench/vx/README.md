# vx

Created with [create-vesk](https://www.npmjs.com/package/create-vesk) — a new [Vesk](https://vesk.dev) project.

## Getting started

```bash
npm install
npm run dev
```

## Scripts

- `npm run dev` — dev server with HMR at http://localhost:3000 and API docs at /docs
- `npm run dev --force` — same, after clearing the dev caches
- `npm run build` — production build (SSG + SSR) into `.vesk/`
- `npm run build --force` — same, after clearing build/dev caches
- `npm run start` — run the production server
- `npm run typecheck` — typecheck `app/`

## Vesk essentials

This is a Vesk app, not a React/Next.js app. See `AGENTS.md` for the full
agent guide; the short version is:

- UI uses `component` declarations in `.vsk`; both bare-JSX statement bodies
  and `return <jsx>` expression bodies are supported.
- State uses `track()` with `&[...]` destructuring: `const &[count] = track(0)`
  then assign `count += 1`. There is no `setCount` pair.
- Data uses `useFetch()` with SSR payloads, not `useEffect` fetch loops.
- API routes live in `app/api/**/route.ts` and export HTTP verb handlers.
  Use `VeskRequest` / `VeskResponse` from `@vesk/runtime/server`; typed view
  helpers include `json<T>()`, `queryAs<T>()`, `formDataAs<T>()`, `file()`,
  and `files()`. Upload helpers may resolve to a `Response` on failure.
- Interactive API docs are served at `/docs` and configured under `docs` in
  `vesk.config.ts`.
- Client islands use the `client` modifier; `{#client}` and `{#server}` blocks
  control SSR/client-only markup.

## Project structure

```
app/
  layout.vsk           # root layout (nav + {props.children})
  page.vsk             # / — tracked counter
  about/page.vsk       # /about
  blog/page.vsk        # /blog
  blog/[slug]/page.vsk # /blog/:slug (dynamic)
  posts/page.vsk       # /posts — useFetch + tracked cell
  statements/page.vsk  # /statements — every JS construct
  not-found.vsk        # custom 404
  error.vsk            # custom error page
  middleware.ts        # request middleware (onion model)
  api/posts/route.ts   # /api/posts
  api/hello/route.ts   # /api/hello
app/global.css        # tailwind entry
public/               # static assets
vesk.config.ts        # framework config
```
