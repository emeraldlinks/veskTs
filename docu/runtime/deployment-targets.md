# Deployment Targets

Vesk builds one SSR function and one client bundle; how they are served depends
on the target. The default is a standard Node.js server. `vesk build --platform
<name>` selects a provider artifact shape, while `vesk build --target
<node|edge|static|php>` selects the runtime/package.

## Supported platforms

`packages/adapter/src/platform.ts` defines:

```
type Platform = 'node' | 'vercel' | 'netlify' | 'cloudflare' | 'deno' | 'aws' | 'edge' | 'coxmos'
```

Platform detection order (during `vesk build`):

1. Explicit `--platform <name>` CLI override
2. Well-known platform environment variables (e.g. `DENO_DEPLOYMENT_ID`,
   `DENO_REGION`, `DENO_DEPLOY_URL` → `deno`)
3. Default: `node`

## Node server (default)

- `vesk build` emits an SSR function (`ssr-function.ts` — `handle(request)`
  entry, server actions via `handleAction(request, id)`) plus static assets.
- `vesk start` serves the build with `startProdServer(outDir, { port })`
  (`prod-server.ts`, default port 3000).
- Server-only runtime APIs (`cookies`, `headers`, `locals`, ISR, request
  security) run in this environment.

## Deno

`--platform deno` switches the build to Deno-shaped output (platform
deploy/handler paths in the adapter).

## PHP target

`vesk build --target php` emits a self-contained PHP application in `dist-php/`:

- `index.php` front controller and `.htaccess`
- `vesk/runtime/bootstrap.php` request parsing, routing and dispatch
- compiled SSR pages, API routes, page middleware and server actions
- the manifest, prerendered HTML and hashed client assets
- `vesk/slintorm/runtime.php` and the generated schema when `slintorm-php` is
  enabled

PHP serves requests; Node is only used for building and schema/migration
generation. Dynamic SSR, TS API routes, middleware and actions are supported
without prerendering. Use Web APIs instead of Node built-ins in code that runs
on PHP. Database access uses PDO/SlintORM transports, configured through
`DATABASE_URL` (optionally `DB_DRIVER`); legacy `VESK_DB_DSN`,
`VESK_SQLITE_PATH`, `VESK_MONGO_URI` and `VESK_POSTGREST_URL` remain supported.
`build:php` recreates `dist-php/storage/database.sqlite`, so persistent SQLite
data needs an absolute URL outside `dist-php/` or a backup/restore step.

`vesk start --target php` starts PHP's built-in server for local checks.
`vesk deploy --target php --zip` packages an existing build; add `--skip-build`
when the build already ran (for example after creating a SQLite database). See
the “PHP Shared Hosting” docs page for cPanel/Nginx setup and the runtime matrix.

## Static target

`vesk build --target static` emits prerendered HTML, client assets and static
host rewrite files. There is no request-time SSR, API, middleware or action
runtime; dynamic routes must be prerendered.

## Server rendering

The server render path is `packages/compiler/src/server-render.ts` +
`server-jsgen.ts`:

- **Rendered:** static HTML, dynamic interpolation `{expr}`, conditionals,
  `.map()` / `for` lists, child component HTML, `{#server}` blocks, styles.
- **Not rendered:** event-handler attributes (`on*` — client-only), and
  `{#client}` blocks (stripped). Tracked state renders its initial value;
  reactivity is client-side.
- **Escaping:** all dynamic text content is escaped with `escapeHtml()`
  (XSS-safe); static attribute values from source are trusted.

## Browser

The client bundle is built from the compiled client codegen plus the runtime's
`index-client.ts` barrel, tree-shaken to the exports actually used, with
hydration entry points (`hydrate`, `hydrateViewport`, `hydrateIdle`,
`hydrateOnInteraction`, `needsHydration`, `createHydrateWalker`,
`collectVskMarkers`, `reactiveProps`). See [hydration.md](hydration.md).

## Verified against

- `packages/adapter/src/platform.ts` — platform list + detection
- `packages/adapter/src/ssr-function.ts`, `prod-server.ts` — Node outputs
- `packages/compiler/src/server-jsgen.ts`, `server-render.ts` — SSR behavior
- `packages/php-api`, `packages/cli/src/index.ts` — PHP build/start/deploy
