# Vesk deployment targets

Vesk supports a unified build/deploy model with these targets:

- `node` (default): existing Node server output in `.vesk/`.
- `edge`: existing edge/socketless platform output (`.vesk/edge`) and platform-specific artifact emission. This preserves the existing edge infrastructure/behavior. (`edge.i` is accepted as a CLI/config alias for `edge`.)
- `static`: static hosting package (HTML/CSS/JS/assets) for Apache/Nginx/Netlify/Vercel static/CDN.
- `php`: PHP package for shared hosting/cPanel (`public_html`) with a PHP front controller.

## Commands

```bash
vesk build --target node
vesk build --target edge
vesk build --target static
vesk build --target php

vesk deploy --target static --zip
vesk deploy --target php --zip --out my-site.zip
```

`vesk deploy` builds the selected target then packages the output directory (zip requires `python3`).

## Config (`vesk.config.ts`)

```ts
export default defineConfig({
  deployment: {
    target: 'static',      // node | edge | static | php
    basePath: '/',         // use '/subdir' when hosted under a subpath
    output: 'dist-static', // optional output directory
    trailingSlash: 'ignore',
    php: { minimumVersion: '8.2', database: 'mysql' },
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
- No Node/PHP runtime required.

## PHP target

Output: `dist-php/` (configurable)

Contains:
- `index.php` front controller + `.htaccess` rewrite
- `vesk/runtime/bootstrap.php` (request parsing, method routing, headers/cookies/sessions, CSRF check, JSON/form parsing, file uploads, PDO helper, health check)
- `vesk/manifest.php`, `vesk/routes.php`, `vesk/prerendered.php`, `vesk/config.php`
- `public/assets/*` and prerendered HTML
- `vesk/node-api-reference/*` (built Node API artifacts for reference)
- `storage/` dirs, `.env.example`, `vesk/compatibility.json`, `vesk/deploy-report.json`

Health check:
- HTTP: `/__vesk/health`
- CLI: `php vesk/runtime/bootstrap.php --check`

PHP API handlers:
- Add PHP handlers as `vesk/api/<name>.php` (name derived from `/api/<name>` path, non-alnum replaced by `_`).
- Handler may return a callable receiving a context array (`method`, `path`, `query`, `headers`, `cookies`, `params`, `body`, `db()`, `json()`, `csrfToken`).

## Compatibility matrix

| Capability | node | edge | static | php |
|---|---:|---:|---:|---:|
| Existing Vesk SSR runtime | yes | yes (existing) | no (prerendered HTML only) | no (prerendered HTML only) |
| Static/prerendered pages | yes | yes | yes | yes |
| Vesk client hydration/assets | yes | yes | yes | yes |
| TS/Node API routes (`app/api`) | yes | yes (existing edge model) | no runtime API | not auto-translated; use PHP handler or Node/Edge |
| Dynamic SSR without prerender | yes | yes | no | no (501) |
| Forms/cookies/sessions/JSON/file upload (runtime) | Node runtime | edge runtime | n/a | PHP runtime |
| DB access | Node/driver | edge-compatible driver | n/a | PDO (MySQL/MariaDB) |
| Rewrite requirement | app server | platform | static SPA rewrites | `index.php` rewrite |

## Current PHP limits (explicit)

- No arbitrary TypeScript/Node server module translation to PHP.
- TS API routes are not executed by PHP; provide native PHP handlers under `vesk/api/` or deploy APIs on Node/Edge.
- Dynamic SSR routes must be prerendered for PHP/static targets.
- Existing Node/Edge behavior is unchanged; PHP/static are additive targets.