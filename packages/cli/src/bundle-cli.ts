import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cpSync, existsSync, mkdirSync } from 'node:fs';
import * as esbuild from 'esbuild';

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * Bundles `src/index.ts` → `dist/cli.js`.
 *
 * The CLI is a single esbuild bundle that INLINES `@vesk/compiler` and
 * `@vesk/adapter`. That is why a compiler source edit is not visible to
 * `vesk build` until this step re-runs — patching `packages/compiler/dist`
 * alone leaves the CLI's inlined copy stale (a bare-specifier SSR bundling fix
 * shipped exactly this way once and silently did nothing on Vercel).
 *
 * Kept in its own module so both `build.ts` (npm run build) and
 * `build-packages.ts` (the incremental post-compiler-edit rebuild) can invoke
 * it without an import cycle.
 */
export async function bundleCli(): Promise<void> {
  const tsPreferPlugin = {
    name: 'ts-prefer',
    setup(build: import('esbuild').PluginBuild) {
      build.onResolve({ filter: /\.js$/ }, args => {
        const absPath = resolve(dirname(args.importer), args.path);
        if (!absPath.includes('/packages/compiler/') && !absPath.includes('/packages/adapter/')) return;
        const tsPath = absPath.endsWith('.js') ? absPath.slice(0, -'.js'.length) + '.ts' : absPath;
        if (existsSync(tsPath)) {
          return { path: tsPath };
        }
      });
    },
  };
  const external = ['typescript', 'ws', 'esbuild', 'sharp', 'zimmerframe', 'esrap', 'puppeteer', 'puppeteer-core'];
  await esbuild.build({
    entryPoints: [resolve(__dirname, 'index.ts')],
    bundle: true,
    platform: 'node',
    target: 'node20',
    outfile: resolve(__dirname, '../dist/cli.js'),
    format: 'esm',
    sourcemap: false,
    external,
    logOverride: { 'direct-eval': 'silent' },
    plugins: [tsPreferPlugin],
  });

  // Heavy intelligence/docs analysis runs in this worker so a cold `/docs`
  // analysis can never block the dev server's event loop. It is a separate
  // bundle because `new Worker(new URL(...))` resolves relative to dist/cli.js.
  await esbuild.build({
    entryPoints: [resolve(__dirname, 'intelligence-worker.ts')],
    bundle: true,
    platform: 'node',
    target: 'node20',
    outfile: resolve(__dirname, '../dist/intelligence-worker.js'),
    format: 'esm',
    sourcemap: false,
    external,
    logOverride: { 'direct-eval': 'silent' },
    plugins: [tsPreferPlugin],
  });

  const swaggerSource = resolve(__dirname, '..', '..', 'docs', 'dist', 'swagger-ui');
  const swaggerTarget = resolve(__dirname, '../dist/swagger-ui');
  mkdirSync(swaggerTarget, { recursive: true });
  cpSync(swaggerSource, swaggerTarget, { recursive: true });
}
