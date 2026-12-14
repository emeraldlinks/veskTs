# Vesk deployment targets

Vesk supports a unified build/deploy model with these runtime targets:

- `node` (default): Node server output in `.vesk/`.
- `edge`: socketless/edge platform output and platform-specific artifacts.
- `static`: static hosting package (HTML/CSS/JS/assets).
- `php`: native PHP package for shared hosting/cPanel (`public_html`).

`--target` chooses the runtime/package. `--platform` selects a provider artifact
shape for Node/edge builds; they are separate options.

## Commands

```bash
vesk build --target node
vesk build --target edge
vesk build --target static
vesk build --target php

vesk deploy --target static --zip
vesk deploy --target php --zip --out my-site.zip
npm run build:php && vesk deploy --target php --zip --skip-build
```

`vesk deploy` builds the selected target by default, then packages the output
directory. `--skip-build` packages the existing directory (useful when the build
already ran and created a database). Zip creation requires `python3`.

## Config (`vesk.config.ts`)

```ts
export default defineConfig({
  deployment: {
    target: 'php',         // node | edge | static | php
    basePath: '/',         // use '/subdir' when hosted under a subpath
    output: 'dist-php',    // optional output directory
    trailingSlash: 'ignore',
    php: { minimumVersion: '8.2' },
    static: { spaFallback: true },
  },
});
```

CLI `--target` overrides config.

## Static target

Output: `dist-static/` (configurable)

Contains:

- prerendered route HTML (`index.html`, `<route>/index.html`)
- `assets/` (Vesk client/runtime chunks)
- public assets copied to root
- `vesk-static-manifest.json`
- `.htaccess`, `_redirects`, `nginx.conf.example`, `README-DEPLOY.txt`

Notes:

- Build forces SSG/prerendering for routable pages.
- Dynamic routes are included only when prerendered (e.g. via `getStaticPaths`).
- No Node/PHP runtime is required.

## PHP target

Output: `dist-php/` (configurable)

Contains:

- `index.php` front controller + `.htaccess` rewrite
- `vesk/runtime/bootstrap.php` for request parsing, headers/cookies, JSON/form
  bodies, routing and dispatch
- compiled SSR pages (`vesk/ssr/`), API routes and route middleware
- `vesk/actions.php` for server actions
- `vesk/manifest.php`, route/config manifests and prerendered HTML
- `vesk/slintorm/runtime.php` + generated schema when `slintorm-php` is enabled
- hashed client assets and public files

Health check:

- HTTP: `/__vesk/health`
- CLI: `php vesk/runtime/bootstrap.php --check`

PHP serves dynamic SSR routes, API routes, page middleware and server actions at
request time. TypeScript route modules are compiled by Vesk; they are not
executed by Node. Use Web APIs and Vesk server helpers rather than Node
built-ins in code that runs on PHP.

Configure database access with `DATABASE_URL`; `DB_DRIVER` is optional and only
needed when the URL scheme is ambiguous. Host environment values and
`dist-php/.env` override the plugin default.

- SQLite: `DATABASE_URL=sqlite:storage/database.sqlite` (relative to
  `dist-php/`) or an absolute `DATABASE_URL=sqlite:/var/lib/app/database.sqlite`.
  Legacy: `VESK_SQLITE_PATH`, `SLINTORM_SQLITE_PATH`, `VESK_DB_DSN=sqlite:...`
- MySQL/MariaDB: `DATABASE_URL=mysql://user:pass@host:3306/app`.
  Legacy: `VESK_DB_DSN`, `VESK_DB_USER`, `VESK_DB_PASS`
- PostgreSQL: `DATABASE_URL=postgres://user:pass@host:5432/app`.
  Legacy: `VESK_DB_DSN`, `VESK_DB_USER`/`VESK_DB_PASS`, `VESK_PG_*`
- MongoDB: `DATABASE_URL=mongodb://host:27017/app` or legacy `VESK_MONGO_URI`,
  `VESK_MONGO_DB` (requires `ext-mongodb`)
- PostgREST: `DATABASE_URL=https://project.supabase.co/rest/v1` or legacy
  `VESK_POSTGREST_URL`, `VESK_POSTGREST_KEY`, `VESK_POSTGREST_SCHEMA`

`build:php` recreates `dist-php/storage/database.sqlite`, so live SQLite data
must use an absolute path outside `dist-php/` or be backed up and restored
during deployment. MySQL/PostgreSQL avoid this replacement problem.

See the Vesk docs page “PHP Shared Hosting” and the `slintorm-php` package README
for cPanel/Nginx setup and the full SlintORM runtime matrix.

## Compatibility matrix

| Capability | node | edge | static | php |
|---|---:|---:|---:|---:|
| Vesk SSR runtime | yes | yes | prerendered HTML only | yes |
| Static/prerendered pages | yes | yes | yes | yes |
| Vesk client hydration/assets | yes | yes | yes | yes |
| TS API routes (`app/api`) | yes | yes | no runtime API | yes (compiled to PHP) |
| Dynamic SSR without prerender | yes | yes | no | yes |
| Page middleware / server actions | yes | yes | no | yes |
| Forms/cookies/sessions/JSON/file upload | yes | yes | n/a | PHP runtime |
| DB access | Node drivers | edge-compatible driver | n/a | PDO + SlintORM transports |
| Rewrite requirement | app server | platform | static SPA rewrites | `index.php` rewrite |

## Current PHP limits

- PHP 8.2+ is required; the host must enable the PDO extension for the chosen
  database (plus `curl` for outbound `fetch` and `ext-mongodb` for MongoDB).
- Node built-ins (`node:fs`, `node:path`, `process`, etc.) cannot run at request
  time. Use Web APIs, Vesk server helpers, or keep that code on Node.
- SQLite files and caches need a writable directory outside the public document
  root where possible.
- Existing Node/edge behavior is unchanged; PHP and static are additive targets.
