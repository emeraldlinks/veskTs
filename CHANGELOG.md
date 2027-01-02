# Changelog

All notable changes to Vesk. Versions follow [semver](https://semver.org/); `latest` only moves on a stable release, and `canary` tracks `main`.

## 0.16.7 — 2027-01-02

_No breaking changes._

_No user-visible changes._

## 0.16.6 — 2027-01-02

_No breaking changes._

### Fixes

- **adapter:** restore strict-gated native-library chunk degradation

## 0.16.5 — 2027-01-02

_No breaking changes._

### Fixes

- **adapter:** make dist importable from plain Node ESM

## 0.16.4 — 2027-01-02

_No breaking changes._

### Fixes

- **create-vesk:** raw-mode keys + clean exit in the template picker

### CI

- drop vestigial NODE_AUTH_TOKEN from the stable release step

## 0.16.3 — 2027-01-02

_No breaking changes._

### Fixes

- **testing:** add repository field for npm provenance verification

### CI

- npm trusted publishing via GitHub OIDC

## 0.16.2 — 2026-12-28

_No breaking changes._

### Fixes

- **compiler,runtime:** keyed-list in-place item updates

## 0.16.1 — 2026-12-27

_No breaking changes._

### Fixes

- **runtime:** preserve direct text children when Link/NavLink claim SSR anchors

## 0.16.0 — 2026-12-27

_No breaking changes._

### Features

- **plugin-tailwind:** detect Tailwind class lists inside string literals

## 0.15.8 — 2026-12-27

_No breaking changes._

### Fixes

- **runtime,types:** guarantee parsedUrl on typed requests in both helper branches
- **compiler:** inline top-level function/class declarations into middleware chains

## 0.15.7 — 2026-12-23

_No breaking changes._

### Features

- **create-vesk:** scaffold full boundary page set in every template

### Fixes

- **adapter:** keep CSS hash detection regex-free and test hashed URLs
- **adapter:** content-hash production CSS and revalidate unhashed assets
- **php-api:** avoid PHP 8.2-only nullable return type on sleep_ms
- **head:** reconcile head across boundaries and PHP HTML responses

## 0.15.6 — 2026-12-21

_No breaking changes._

### Fixes

- **php-api:** support client-side router hooks in PHP SSR

## 0.15.5 — 2026-12-20

_No breaking changes._

### Fixes

- **dev-server:** skip Vesk build-output dirs in the HMR watcher

## 0.15.4 — 2026-12-20

_No breaking changes._

### Fixes

- **dev-server:** ignore build-output dirs in the recursive project watcher
- **runtime:** destroy-only teardown so nested region effects aren't orphaned

## 0.15.3 — 2026-12-20

_No breaking changes._

### Fixes

- **runtime:** region effects run before other effects in a flush

## 0.15.2 — 2026-12-20

_No breaking changes._

### Features

- **cli:** print network URLs at startup, colorize the startup block

### Fixes

- **adapter:** char-scan the docker range check in networkIPv4Addresses
- **compiler:** region effects are managed — nested regions survive no-flip reruns

## 0.15.1 — 2026-12-20

_No breaking changes._

### Fixes

- **compiler:** if/else branch flip compares truthiness, not identity

## 0.15.0 — 2026-12-20

_No breaking changes._

### Features

- bind dev and prod servers to 0.0.0.0 by default

## 0.14.2 — 2026-12-20

_No breaking changes._

### Fixes

- **compiler:** createElementNS for svg/math elements in client re-renders

## 0.14.1 — 2026-12-20

_No breaking changes._

### Fixes

- **php-api:** SSR component bodies compile at function depth 1

## 0.14.0 — 2026-12-20

_No breaking changes._

### Features

- **create-vesk:** rename shared-php-node → complete, Node-first scaffold, colorful CLI

## 0.13.4 — 2026-12-20

_No breaking changes._

### Fixes

- **compiler:** mark components calling async components as ssrAwait

## 0.13.3 — 2026-12-20

_No breaking changes._

### Fixes

- **php-api:** compile browser timers to no-op stubs instead of failing SSR

### Docs

- **skill:** exact-syntax loop/if rows + semicolon-vs-comma warning

### Chores

- sync project-scoped skill copies with skills/ source

## 0.13.2 — 2026-12-20

_No breaking changes._

### Fixes

- **compiler:** pin import.meta.url in the events bundle to the source file
- **runtime:** forward request cookies in SSR fetches; survive shell-less pages

### Chores

- **release:** scope nested package glob to packages/adapters [skip ci]
- sync nested vite adapter to 0.13.0; release glob covers nested packages [skip ci]

## 0.13.0 — 2026-12-19

_No breaking changes._

### Features

- **php-api:** SSR→client data transfer for useFetch (bug #9)

### Chores

- sync nested vite adapter to published 0.12.2 [skip ci]

## 0.12.2 — 2026-12-19

_No breaking changes._

### Fixes

- **runtime:** export VeskResponseInstance

## 0.12.1 — 2026-12-19

_No breaking changes._

### Fixes

- PHP SSR into-cells, emitter gaps, middleware inlining, route double-count, parse diagnostics

### Docs

- **skill:** PHP target has no SSR→client data transfer (refetch on hydration)
- **skill:** cover deployment targets, PHP shared hosting, SlintORM wiring

## 0.12.0 — 2026-12-18

_No breaking changes._

### Features

- PHP standalone module compilation; harden events bootstrap

### Fixes

- bundle _events.ts before import; wire DB config in scaffold

## 0.11.3 — 2026-12-16

_No breaking changes._

### Features

- add node-first shared template and bare port arg

### Fixes

- avoid regex in cli port parsing

## 0.11.2 — 2026-12-16

_No breaking changes._

### Fixes

- register shared-php scaffold models by name
- type shared-php scaffold model registration
- scaffold slintorm register for schema generation

## 0.11.1 — 2026-12-16

_No breaking changes._

### Features

- support TS slintorm config for PHP builds

### Fixes

- avoid capturing handler locals in PHP API closures
- align generated PHP app locals with Anchor
- deduplicate shared PHP locals template
- pass generated schema to shared PHP ORM
- complete PHP event and database migration support

## 0.11.0 — 2026-12-15

_No breaking changes._

### Features

- centralize PHP database migration in CLI

### Fixes

- centralize app db locals and typed request access

## 0.10.4 — 2026-12-14

_No breaking changes._

### Fixes

- **adapter:** use token labels in dts export parsing

### Chores

- land pending worktree fixes

## 0.10.3 — 2026-12-14

_No breaking changes._

### Fixes

- **php:** apply plugin modules after collecting them

## 0.10.2 — 2026-12-14

_No breaking changes._

### Fixes

- **php:** re-export PHP plugin types from adapter and compiler
- **php:** apply PHP plugin contributions during build
- **config:** accept the php plugin hook

### Refactors

- **php:** record PHP plugin output in the existing plugin loop

## 0.10.1 — 2026-12-14

_No breaking changes._

### Features

- **php:** canonical database env and shared-hosting docs

### Fixes

- **php-api:** keep PHP warnings out of runtime test stdout
- **php:** ship plugin module mappings with the PHP emitter

### Chores

- **docs:** pin vesk-doc to the 0.10.0 package tarballs

## 0.10.0 — 2026-12-11

_No breaking changes._

### Features

- **php:** complete pending/collections SSR and self-contained node sidecar

## 0.9.6 — 2026-12-11

_No breaking changes._

### Features

- add native PHP API/SSR deployment target

### Fixes

- **adapter:** only record active plugins for PHP runtime

## 0.9.5 — 2026-12-09

_No breaking changes._

### Performance

- minify client bundle, fix HEAD semantics, cache prerendered encodings

## 0.9.4 — 2026-12-08

_No breaking changes._

### Fixes

- prerender local api data routes for ssg

## 0.9.3 — 2026-12-08

_No breaking changes._

### Performance

- add prerender cache and vanilla benchmark

## 0.9.2 — 2026-12-07

_No breaking changes._

### Fixes

- **adapter:** run middleware for prerendered pages

## 0.9.1 — 2026-12-07

_No breaking changes._

### Fixes

- **adapter,compiler:** make automatic SSG hydrate via the real SSR pipeline

## 0.9.0 — 2026-12-07

_No breaking changes._

### Features

- add automatic SSG and fix scaffold typings

## 0.8.13 — 2026-12-06

_No breaking changes._

### Fixes

- **cli:** restore dev chunk timeout config injection

## 0.8.12 — 2026-12-06

_No breaking changes._

### Fixes

- **runtime,cli,compiler,docs:** keep dev responsive and restore hydration order

## 0.8.11 — 2026-12-06

_No breaking changes._

### Fixes

- **compiler:** hydrate component children and skipped regions on scoped walkers

## 0.8.10 — 2026-12-05

_No breaking changes._

### Fixes

- **cli:** harden dev HMR/startup and add production logging

## 0.8.9 — 2026-12-05

_No breaking changes._

### Fixes

- **typecheck:** accept canonical HTML attributes and void children

## 0.8.8 — 2026-12-04

_No breaking changes._

### Fixes

- **cli:** use Vesk typechecker in build gate

## 0.8.7 — 2026-12-04

_No breaking changes._

### Fixes

- **typecheck:** respect tsconfig unused rules and resolve .vsk named exports

## 0.8.6 — 2026-12-04

_No breaking changes._

### Fixes

- **adapter,plugin-tailwind:** resolve local CSS imports and Windows aliases
- **compiler:** enforce .vsk exports and type useFetch SSR options

## 0.8.5 — 2026-12-03

_No breaking changes._

### Features

- **compiler:** reject foreign-framework syntax and unsupported JSX

### Fixes

- **compiler:** treat lowercase on* attributes as client handlers
- **tests:** isolate API prepare cache-key fixture
- reject effect() outside a reactive context at build time

## 0.8.4 — 2026-12-03

_No breaking changes._

### Features

- polish Vesk VS Code extension packaging

### Other

- Update llms.txt with package version and exports
- Delete joe/.vesk/dev directory

## 0.8.3 — 2026-12-03

_No breaking changes._

### Other

- Improve Vesk TypeScript editor support

## 0.8.2 — 2026-12-02

_No breaking changes._

### Performance

- dedupe route chunk hydration helpers

## 0.8.1 — 2026-12-01

_No breaking changes._

### Fixes

- **runtime:** harden initial hydration
- **tests:** wait for hydration before guardtest click
- **lsp:** resolve false editor diagnostics

### Performance

- **adapter:** emit hydration event helper once

## 0.8.0 — 2026-11-29

_No breaking changes._

### Features

- **create-vesk:** generate mandatory Vesk agent contract

## 0.7.0 — 2026-11-29

_No breaking changes._

### Features

- **runtime:** add direct upload helpers

## 0.6.0 — 2026-11-29

_No breaking changes._

### Features

- **docs:** infer typed forms and uploads

## 0.5.0 — 2026-11-28

_No breaking changes._

### Features

- **docs:** group Swagger operations by directory and JSDoc

### Fixes

- **runtime:** add generic JSON request and response types

## 0.4.5 — 2026-11-27

_No breaking changes._

### Fixes

- **compiler:** clear esbuild fallback timer and pin API route TS regression
- **compiler:** harden TS module loading and pending hydration
- **runtime:** harden async boundaries and pending streaming

### Chores

- **perf:** ratchet budget for async boundaries

## 0.4.4 — 2026-11-26

_No breaking changes._

### Fixes

- **dev:** reload env files and resolve dotted API imports

## 0.4.3 — 2026-11-25

_No breaking changes._

### Fixes

- **compiler:** keep dev API modules in writable project root
- **compiler:** make API route imports portable

## 0.4.2 — 2026-11-24

_No breaking changes._

### Fixes

- **compiler:** normalize Windows API route segments
- **cli:** invalidate dev cache for shared sources
- **compiler:** preserve static markup through hydration

## 0.4.1 — 2026-11-24

_No breaking changes._

### Fixes

- **router:** preserve props without data path
- **tailwind:** scan dynamic class literals
- **adapter:** externalize all node builtins
- **compiler:** honor tsconfig types in typecheck
- **compiler:** preserve static inline event handlers

## 0.4.0 — 2026-11-23

_No breaking changes._

### Features

- **cli:** add dev tailwind docs page

## 0.3.2 — 2026-11-22

_No breaking changes._

### Fixes

- **cli:** stop package bootstrap in installed CLIs

## 0.3.1 — 2026-11-21

_No breaking changes._

### Refactors

- **server:** dedupe transport helpers and expand API docs

### Tests

- **create-vesk:** derive scaffold docs version

## 0.3.0 — 2026-11-20

_No breaking changes._

### Features

- **docs:** publish docs and bump minor on features

## 0.2.109 — 2026-11-19

_No breaking changes._

### Fixes

- **build:** gate server imports and propagate previous route

### Chores

- **vscode:** set publisher and extension icon

## 0.2.108 — 2026-11-18

_No breaking changes._

### Fixes

- **build:** share hydrate plans and dedupe middleware imports
- **adapter:** dedupe middleware VeskResponse import

## 0.2.107 — 2026-11-18

_No breaking changes._

### Features

- **server:** expose previous route to requests and middleware

## 0.2.106 — 2026-11-18

_No breaking changes._

### Fixes

- **runtime:** hydrate boundary links on hard loads

## 0.2.105 — 2026-11-17

_No breaking changes._

### Fixes

- **server:** canonical cookies.get and typed header maps

### Tests

- await guard icon repaint and stub toHeadersMap

## 0.2.104 — 2026-11-17

_No breaking changes._

### Fixes

- **compiler:** make parsing regex-free and repair cookie/dts edges

## 0.2.103 — 2026-11-17

_No breaking changes._

### Fixes

- **adapter:** run middleware for unmatched dev requests
- run middleware on unmatched routes and hydrate 404 boundaries

## 0.2.102 — 2026-11-16

_No breaking changes._

### Features

- **middleware:** complete rewrite matrix and add VeskResponse.redirect

### Fixes

- **runtime:** align VeskRequest and VeskResponse helpers with public types

### Tests

- **adapter:** update middleware assertions for rewrite-aware onLast

## 0.2.101 — 2026-11-16

_No breaking changes._

### Features

- **adapter:** support middleware response mutation on SSR and API routes

## 0.2.100 — 2026-11-15

_No breaking changes._

### Fixes

- **runtime:** keep failed prefetch work from surfacing as unhandled rejections

### Refactors

- **runtime:** use explicit .js specifiers in relative imports

## 0.2.99 — 2026-11-15

_No breaking changes._

### Fixes

- **lucide-vesk:** accept scratch-relative esbuild banners in tree-shake test
- **adapter:** make client chunk hashes deterministic across rebuilds

## 0.2.98 — 2026-11-15

_No breaking changes._

### Features

- **runtime:** add reactive TrackedArray/Object/Map/Set collections

### Fixes

- **cli,adapter:** serve the CLI-matched runtime in dev and survive build-tree teardown

## 0.2.97 — 2026-11-15

_No breaking changes._

### Fixes

- **runtime:** create SVG-namespaced elements in hydration fallbacks
- **compiler:** report key-clause diagnostics with V0411 code frames

## 0.2.96 — 2026-11-12

_No breaking changes._

### Fixes

- **runtime:** match static siblings before dynamic segments

## 0.2.95 — 2026-11-12

_No breaking changes._

### Features

- **middleware:** run server middleware on SPA navigation

### Fixes

- **adapter,runtime:** stop loading the dev client twice and duplicating history
- **adapter,runtime:** isolate the SSR request context across self-fetch
- **hydration:** claim keyed #empty branches and expose a hydration-ready flag
- **hydration:** preserve middleware imports
- **hydration:** discard skipped markerless SSR branches

### Performance

- **router:** gate server middleware matching and cache SPA checks

### Tests

- **hydration:** stabilize back-nav wait; re-baseline client budget

### Docs

- **todo:** record the CI unblock for the SSR isolation session

## 0.2.94 — 2026-11-06

_No breaking changes._

### Fixes

- **compiler,runtime:** stabilize hydration control flow
- **compiler:** resolve nested dynamic imports through the SSR registry
- **adapter:** bundle vesk-qr encoder for node SSR targets
- **adapter:** ship qrcode-generator in the client bundle
- **compiler:** replay precompiled plan modules into fresh registries
- **adapter:** build SSR base URL from forwarded host on Vercel
- **adapter:** ship TCP driver closures into Node functions

### Tests

- **edge:** ignore inlined client bytes in require-shim assertion

## 0.2.93 — 2026-11-06

_No breaking changes._

### Features

- vesk-qr SSR integration + esbuild timeout guards

### Fixes

- **router:** run guards on same-URL nav, skip duplicate render/fetch
- **cli:** rebuild CLI bundle from build-packages
- **compiler:** skip compiler-owned and builtin targets in SSR closure
- **compiler:** bundle bare npm specifiers into SSR module closure
- **router:** never push duplicate history entries on same-URL navigation
- **runtime:** remove http://localhost fallback from resolveFetchUrl
- **test-app:** rebuild vesk-qr tarball with package root files
- **test-app:** update vesk-qr lockfile integrity for rebuilt tarball
- dev hydration, edge bundle SSR shims, and back/forward history
- **adapter:** renderFullPage adopts ambient store token for SSR handoff
- **compiler:** renderFullPage isolated store per call + slot-only ssrData read
- inject /_vesk/client.js in adapter dev-server HTML
- HMR updates and client.js serving in adapter dev server
- dedupe external-package imports in mono client bundle
- **adapter,runtime:** forward shared default exports and claim Link children in place
- rebuild test-app CI tarballs with latest package changes
- remove TernaryTest from test-app page.vsk
- allow test-app tarballs in git
- include test-app tarballs in git
- install test-app deps with --legacy-peer-deps
- install vesk-qr in test-app during CI
- ternaries in JSX work correctly; fix esbuild-wasm loading; fix refresh script version scheme
- resolve vsk build/dev silently shipping broken hydration
- convert regex-based export/import parsing to AST-based
- build and dev fail loudly when hydration cannot work
- export locals from client runtime
- resolve Vesk via package main field
- edge bundle externalize vesk-qr and CJS deps
- CI edge test failures
- three pre-existing CI failures
- rustc-style diagnostics, backtick JSX attrs, nested if/for, block-statement error
- SSR module loading for CJS packages and esbuild bare specifier resolution
- **adapter:** add timeout to native esbuild builds with wasm fallback
- **client:** emit hydrate registry per call site and strip hydrate exports

## 0.2.92 — 2026-10-31

_No breaking changes._

### Fixes

- dev-script pair count mismatch — remove dev-config.js from DEV_SCRIPTS

## 0.2.91 — 2026-10-31

_No breaking changes._

### Fixes

- SSR relative fetch URLs + middleware top-level const declarations

## 0.2.90 — 2026-10-30

_No breaking changes._

### Fixes

- ensure redirect/permanentRedirect/notFound are always available in SSR component scope

### Other

- remove accidentally committed build output from test-app/.vesk2/

## 0.2.89 — 2026-10-30

_No breaking changes._

### Fixes

- catch middleware TypeErrors (ctx.cookies undefined) instead of crashing server

## 0.2.88 — 2026-10-30

_No breaking changes._

### Fixes

- prevent middleware redirect/throws from becoming 500/FUNCTION_INVOCATION_FAILED

## 0.2.87 — 2026-10-28

_No breaking changes._

### Fixes

- **adapter:** generated handler syntax + route specificity + param alignment
- **adapter:** static routes match before catch-all in generated handler

## 0.2.86 — 2026-10-28

_No breaking changes._

### Fixes

- **adapter:** align API param extraction with /api mount prefix

## 0.2.85 — 2026-10-28

_No breaking changes._

### Fixes

- **compiler:** include dir and deps in emitted module registry

## 0.2.84 — 2026-10-28

_No breaking changes._

### Fixes

- **adapter:** pass __veskModules registry to every hydratePrecompile call site
- **adapter:** deduplicate module source across SSR functions to fix cold-start OOM

### Tests

- **compiler:** update bundle-cache and workspace-resolution tests for module registry API

## 0.2.83 — 2026-10-28

_No breaking changes._

### Fixes

- **adapter:** only add createRequire banner for node targets
- **adapter:** bundle node packages, fix CJS require shim for builtins

### Tests

- **adapter:** assert packages are bundled, not externalized

## 0.2.82 — 2026-10-28

_No breaking changes._

### Fixes

- **adapter:** externalize packages in node platform bundles so CJS drivers load

## 0.2.81 — 2026-10-28

_No breaking changes._

### Fixes

- **compiler:** resolve @vesk/runtime imports during SSR hydrate from the loaded runtime, not the build-time path

## 0.2.80 — 2026-10-28

_No breaking changes._

### Other

- defer hydratePrecompile to first request to fix Vercel SSR cold-start OOM

## 0.2.78 — 2026-10-27

_No breaking changes._

### Other

- restore inline precompiled plans in SSR functions

## 0.2.77 — 2026-10-27

_No breaking changes._

### Fixes

- **adapter:** use relative file paths for SSR plan module imports
- **adapter:** import SSR plan modules instead of fetch()
- **adapter:** correct SSR plan URL path to /_vesk/static/ssr-plans/
- **adapter:** make SSR plan getters pure expressions via IIFE
- **adapter:** use const arrow functions for SSR plan getters
- **adapter:** scope SSR plan keys per route to prevent collisions
- **adapter:** externalize SSR precompiled plans to static files

## 0.2.76 — 2026-10-27

_No breaking changes._

### Fixes

- **adapter:** add VESK_CHUNK_CONCURRENCY env override for memory-constrained builds

## 0.2.74 — 2026-10-27

_No breaking changes._

### Features

- **cli:** typecheck before build

### Fixes

- **compiler,adapter,runtime:** package .vsk imports, shared runtime, API catch-all params
- **adapter:** load production API and SSR functions with project imports
- **cli,runtime:** non-blocking dev chunks and scoped file watcher
- **cli,runtime:** nearest-boundary dev 404s and stale-render guards
- **compiler,runtime,adapter:** hydration correctness and dev-server reliability
- **compiler:** build pure-static children when a fresh parent has no SSR residue

### Chores

- **perf:** re-baseline client budget after chunk reallocation

### Other

- prepare v0.2.73

## Unreleased

_No breaking changes._

### Features

- **compiler:** resolve bare `.vsk` component imports through package exports, so a library can ship `vesk-lib/components/Button.vsk` and an app can import it by name.

### Fixes

- **compiler:** a top-level `if` containing only statements no longer clears the markerless first-claim skip budget, which could make an island claim the preceding server element and leave its own SSR node stranded.
- **runtime:** `on_destroy()` no longer crashes cleanup code when `scope()` returns `undefined`.
- **adapter:** hoist non-`.vsk` modules that import `@vesk/runtime` into the shared client bundle instead of inlining a second runtime per chunk. Function exports work through the shared shim; value exports do not and must stay server-side.
- **adapter:** catch-all API routes now capture the whole remaining path (for example `signin/google`) instead of only the first segment.
- **adapter:** the production server builds request URLs from the `Host` header and, when `trustProxy` is enabled, `x-forwarded-host`/`x-forwarded-proto`. OAuth error redirects and same-origin checks no longer fall back to `localhost`.
- **runtime:** `useSearchParams()` reads the live location while hydration is still populating router state, so query parameters are available on the first render.

## 0.2.72 — 2026-10-17

_No breaking changes._

### Docs

- **adapter:** document the new transport/request-shim/server-only shapes

## 0.2.71 — 2026-10-17

_No breaking changes._

### Fixes

- **adapter:** uploads were inoperable — request.body was always null

## 0.2.70 — 2026-10-17

_No breaking changes._

### Fixes

- **adapter:** make nested error.vsk / not-found.vsk actually resolve in prod

## 0.2.69 — 2026-10-17

_No breaking changes._

### Features

- **adapter:** keep a database driver out of the browser bundle

## 0.2.68 — 2026-10-16

_No breaking changes._

### Features

- **adapter:** brotli/gzip, ETag/304 and /healthz in production

## 0.2.67 — 2026-10-16

_No breaking changes._

### Features

- **plugin-multipart:** streaming multipart/form-data with real File values

### Fixes

- **adapter:** make every <Image> srcset URL actually resolve

## 0.2.66 — 2026-10-16

_No breaking changes._

### Fixes

- **runtime,adapter:** make VeskRequest security overrides actually apply

## 0.2.65 — 2026-10-16

_No breaking changes._

### Fixes

- **adapter:** stop decapitating static API route function names
- **compiler,adapter:** alias-safe SSR imports, safe fallback, catch-all in prod
- **compiler,runtime,adapter:** store tree-shake/hydration, array seed, route matchers

### Chores

- add poc-ssr-fetch.ts (untracked since 2026-10-14)
- **perf:** adopt client budget for the store fix (+15.7 KB runtime)
- **test-app:** repin @vesk/* deps to freshly built CI tarballs

## 0.2.64 — 2026-10-14

_No breaking changes._

### Performance

- **dev:** persist the client bundle so restarts skip unchanged work

## 0.2.63 — 2026-10-14

_No breaking changes._

### Performance

- **dev:** parallelize chunk builds, defer route chunk bodies, memoize parse()

### Other

- parse() memoization (measured neutral, regressed the HMR hot path)

## 0.2.62 — 2026-10-13

_No breaking changes._

### Fixes

- **compiler:** don't hoist a TrackDecl above the binding its init reads

## 0.2.61 — 2026-10-13

_No breaking changes._

### Features

- **adapter,runtime:** styled built-in 404/error pages

### Fixes

- **compiler:** sibling indexed loops, loop control, guard-scoped track() + diagnostics

## 0.2.60 — 2026-10-12

_No breaking changes._

### Features

- **runtime:** SSR-persisted stores + path-store, fix cell imprint & derived recompute

### Fixes

- **parser:** handle JSX quotes in for clauses
- **ssr/orphan-root:** prevent effects from running during server rendering

### Other

- added tests files

## 0.2.59 — 2026-10-10

_No breaking changes._

### Fixes

- **hydration,codegen,bundler:** three bugs that made store-driven UI dead

## 0.2.58 — 2026-10-09

_No breaking changes._

### Fixes

- **codegen:** a claim-less component left its SSR root ownerless, and the next claim detached it

### Docs

- handoff for the app-driven bug hunt

## 0.2.57 — 2026-10-08

_No breaking changes._

### Fixes

- **router:** restore resolveComponentName lookup order; warn on ambiguity instead
- **codegen:** a route file with several components silently resolved to the wrong one

### Docs

- **todo:** record the app-driven bug hunt and the two corrections

## 0.2.56 — 2026-10-08

_No breaking changes._

### Fixes

- **router:** multi-token activeClass threw DOMException; warn on stale const bindings

## 0.2.55 — 2026-10-08

_No breaking changes._

### Tests

- **codegen:** correct a wrong claim about dropped siblings next to a bare slot

## 0.2.54 — 2026-10-08

_No breaking changes._

### Fixes

- **router:** chain order must be root -> group -> page, or dev SSR renders the wrong page

## 0.2.53 — 2026-10-08

_No breaking changes._

### Fixes

- **codegen:** a top-level {props.children} in a layout was silently dropped

## 0.2.52 — 2026-10-08

_No breaking changes._

### Fixes

- **router:** group layouts in the client chain, and the missing match pathname

## 0.2.51 — 2026-10-05

_No breaking changes._

### Other

- Icon patterns, lucide tree-shaking, TS-parsing and SSR/route bugs found converting a real app

## 0.2.50 — 2026-10-04

_No breaking changes._

### Features

- **runtime:** webhook() gains algorithm + signedPayload, so Paystack verifies
- **runtime:** a typed metadata API, and island data that stops holding the document
- **extension:** ship Vesk logo as .vsk file icon, package 0.3.15 VSIX
- **testing:** @vesk/testing — a component harness (no server, no browser)
- **compiler:** resolve workspace packages through their exports map
- **server:** an onError seam for production error reporting, with a build id
- **build:** content-hashed assets with SRI
- **cli:** vesk migrate — codemods, so breaking changes can fix your code

### Fixes

- **ci:** every green run on main publishes `latest` again
- **ssr:** For renders its rows on the server
- **compiler:** plain `const x = track()` took the whole page down on the server
- **seo:** vesk seo must accept the head style the docs recommend

### Tests

- A5 + A8 abuse matrices — 22 tests, and a diagnostic built then switched off
- **docs:** verify every docs example — and fix the 24 that were broken

### Docs

- **todo:** close 48 items that were already done, with evidence
- two stale bug reports closed by measurement, one namespace page added
- **todo:** correct the For/SSR diagnosis after the obvious fix failed
- **vesk-doc:** one page per concept, with every example verified
- **vesk-doc:** a /docs/metadata page for the metadata API and ssr: 'defer'
- record #6 and #9 as planned-not-shipped, with the shape each needs

### CI

- give the size budget a 2% drift allowance
- ratchet a client-bundle size budget

### Chores

- refresh test-app/vesk-doc CI tarball pins, collapse a duplicated TODO entry

### Other

- rebuild stale bundle, fix knowledge.ts hallucinations, remove dead semantic.ts
- remove hallucinated {#if} sigil, fix idle-hydration and security-field claims
- a train, so `latest` only moves when a human says so

## 0.2.48 — 2026-09-28

_No breaking changes._

### Fixes

- **router:** decode the head's HTML escaping when re-applying it
- **head:** give the SSR head pass the component's real frame
- **images:** make the image test backend-agnostic; memo actually memoizes
- **test-harness:** read every suite's summary line, and fix the image test
- **ssr:** one request-scope store per server bundle

### Performance

- **build:** cache the module bundle per file — vesk-doc 210s -> 37s
- **build:** 126.8s -> 16.4s on the 28-route test-app

### Docs

- record the SSR head-frame fix in TODO
- record the module-bundle caching and the final build numbers
- record the build-duration postmortem and the CI silent-pass hazards

### Other

- v0.2.47 [skip ci]
- v0.2.46 [skip ci]
- v0.2.45 [skip ci]
