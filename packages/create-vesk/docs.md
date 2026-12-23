# create-vesk — Documentation

> Zero-dependency scaffolding CLI. `npx create-vesk@latest <project-name>` creates a new Vesk
> project with all required config, demo pages, API routes, and a Tailwind entrypoint.

- **Language:** JavaScript (ESM, no TS/transpile step)
- **Dependencies:** none
- **Binary:** `create-vesk` → `src/index.js`

## What it creates

```
<project-name>/
  package.json          # scripts: dev/build/start/typecheck; includes @vesk/docs
  vesk.config.ts        # defineConfig + tailwind + security preset + docs (JWT bearer session) + logs
  tsconfig.json         # strict TS, jsxImportSource '@vesk/compiler', path aliases (@/* → root, @app/* → ./app/*)
  .env.example          # env var examples
  .gitignore            # node_modules, dist, .vesk, .env
  README.md             # getting started + project structure
  AGENTS.md             # mandatory Vesk contract + compact reference for AI agents
  public/
    favicon.svg         # inline SVG favicon
  app/
    global.css          # @import 'tailwindcss' + base layer
    layout.vsk          # root layout with NavLink
    page.vsk            # / — tracked counter demo
    about/page.vsk      # /about
    blog/page.vsk       # /blog
    blog/[slug]/page.vsk # /blog/:slug dynamic
    posts/page.vsk      # /posts — useFetch
    statements/page.vsk # /statements — every JS construct
    not-found.vsk       # custom 404
    error.vsk           # custom error boundary
    loading.vsk         # route loading state
    offline.vsk         # offline connectivity boundary
    network.vsk         # network-aware boundary
    middleware.ts       # onion-model middleware
    api/posts/route.ts  # /api/posts
    api/hello/route.ts  # /api/hello
    api/echo/[msg]/route.ts # /api/echo/:msg dynamic
```

## Generated AGENTS.md

Every scaffolded app gets a compact, mandatory `AGENTS.md` contract. The first
section is a hard gate for agent harnesses: `STOP`, `BLOCKING RULES`,
`REJECT ON SIGHT`, required `&[...]` TrackDecl syntax, and verification before
completion. The rest is a tight reference covering components and both body
modes, `track()`, routing, `useFetch()`, forms/actions, islands, bindings, API
routes with `VeskRequest` / `VeskResponse`, uploads, middleware, security,
docs, TypeScript, a rejection table, and a completion checklist. The tests
enforce the top-level gate and keep the file under 200 lines.

## Usage

```bash
npx create-vesk@latest my-app
cd my-app
npm install
npm run dev
```

## Common mistakes + fixes

| Mistake | Fix |
|---|---|
| Directory already exists | The CLI exits with `Error: directory "X" already exists`. Remove or rename the existing directory. |
| Forgetting `npm install` | The scaffold does not run `npm install` automatically. |
| Port 3000 already in use | `vesk dev` defaults to `-p 3000`; pass `-p 3001` etc. |

## Testing

Run `npx tsx packages/create-vesk/src/index.test.ts` from the repo root. It
scaffolds a temp project and verifies generated config, dependency pins, docs
settings, README, and the `AGENTS.md` contract: top-level gate, rejected
patterns, section headings, canonical APIs, and line-count budget. The scaffold
is also exercised by the full test suite (`node scripts/test.js`).
