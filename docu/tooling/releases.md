# Releases

How Vesk ships. The short version: **`latest` only moves when a human says so.**

## The contract: a green run on `main` ships

| channel | published | npm dist-tag | version in the repo | when |
|---|---|---|---|---|
| `stable` | **every** push to `main` that touches `packages/**` | `latest` | bumped | automatic, after all four test jobs pass |
| `beta` / `canary` | manual | `beta` / `canary` | unchanged | `workflow_dispatch` with the channel picked |

```bash
npm i @vesk/runtime            # stable — the last green build on main
```

A merge that does not ship is a merge that lied, so **every successful CI run
publishes `latest`**, writes `CHANGELOG.md`, tags the release, and bumps the
committed version. The prerelease channels exist for rehearsing a change before it
becomes `latest`; they are opt-in, never automatic.

What this keeps from the old pipeline: one version per green run, `latest` moving
on every merge. What it adds: a generated `CHANGELOG.md` per release, so what
changed between two versions is readable rather than inferred from git log.

A stable release **promotes a base that canaries already tested**: if canaries
for `0.2.48` are out, `stable` ships `0.2.48`, not a freshly cut `0.2.49`.

## Semver promises

- **patch** — bug fixes only. No behaviour change, no new API surface. This is
  the channel most adopters should take.
- **minor** — additive. New components, runtime APIs, compiler capabilities,
  deploy targets, config options. Anything already working keeps working, and
  generated output for the same input is byte-comparable except where a bug fix
  requires a change (those are listed in the changelog).
- **major** — only for changes that cannot be made compatible. In practice:
  removing a public export, changing the meaning of a language construct, or
  changing the SSR/hydration contract. Every major ships codemods (see
  `vesk migrate`).

**0.x note.** While the framework is pre-1.0, minor bumps may contain breaking
changes — that is the semver convention for `0.y.z`. The practical guarantee
for adopters today: pin an exact version, read the changelog section for it, and
expect patch releases to be safe.

## Deprecations

A public API is deprecated for **at least two minor releases** before it is
removed:

1. the release notes mark it `deprecated:` with the replacement,
2. the runtime prints a named deprecation warning (once per process, with the
   call site),
3. it keeps working, unchanged, for two more minors,
4. it is removed only in a major, with a codemod.

Nothing is removed silently. If a codemod cannot automate a change, the
migration guide says so explicitly.

## What a release does

`workflow_dispatch` → `stable`:

1. `scripts/next-version.mjs` computes the next version from the repo **and** the
   registry, so a published-but-uncommitted version is never recomputed;
2. `scripts/release.mjs <version> --channel stable` bumps every `package.json`,
   the inter-package dependency ranges and the `create-vesk` scaffold, builds
   every package in dependency order, and publishes with `--tag latest`;
3. `scripts/changelog.mjs <version>` writes `CHANGELOG.md` from the commits since
   the previous release tag, grouped by conventional-commit type, breaking
   changes first;
4. the version bump and changelog are committed as `release: vX.Y.Z [skip ci]`,
   tagged `vX.Y.Z`, and a GitHub release is created with the commit list.

The version rules and changelog renderer live in `scripts/release-plan.mjs` and
are covered by `packages/cli/src/release-plan.test.ts` — they decide what an
installer resolves, so they are asserted rather than trusted.

## Size budget

`npm run budget` (also run by `scripts/test.js`, so it gates CI) measures the
client JavaScript a production build emits and fails when it grows:

```
asset-budget: client runtime : 274.0 KB  (client.5ebf20b1ee.js)
asset-budget: route chunks   : 29 files, 453.8 KB total
asset-budget: largest chunk  : 55.1 KB  (page-portal.5beb2adfe7.js)
asset-budget: TOTAL client JS: 727.8 KB
```

The numbers live in `perf-budget.json` and the gate is a **ratchet**: a smaller
build tightens the budget automatically, so an improvement cannot be given back
by accident. Growing it needs `npm run budget -- <buildDir> --update` and a
sentence in the commit message explaining why the client now carries more.

Point it at any build output: `npm run budget -- path/to/.vesk`.

## Support matrix

| | supported |
|---|---|
| Node | 20, 22, 24 (ESM only) |
| Deploy targets | Node, Vercel (Node + edge), Netlify, Cloudflare Workers, Deno, AWS, static, PHP shared hosting |
| Bundler | esbuild (native, with a WASM fallback on CPUs the native binary cannot run) |
| Package managers | npm, pnpm, yarn |

A Node version that leaves the support window gets a final patch, then the
matrix is updated here in the same release.

## Error reporting in production

Production never sends a stack trace to the client. To see failures, use the
seam rather than replacing the adapter's error handling:

```ts
// app/_events.ts — the production path (no plugin objects exist in prod)
export async function onError(err: unknown, ctx) {
  Sentry.captureException(err, { tags: { route: ctx.routePath, build: ctx.buildId } })
}
```

A plugin's `onError(err, ctx)` hook does the same in dev. Both receive the
route pattern, the URL, the target, the status, the Vesk version and the
`buildId` from the build manifest — so a report is tied to an exact deploy. A
hook that throws is logged and ignored: a reporting outage never becomes a
second failure, and one error object is reported once no matter how many layers
catch it.

## Reporting a regression

Include the Vesk version (`vesk --version`), the Node version, the deploy
target, and the smallest `.vsk` file that reproduces it. A failing case in that
file, as a unit test, is worth more than any description.
