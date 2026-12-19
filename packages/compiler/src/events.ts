import { existsSync, mkdtempSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { builtinModules } from 'module';
import { pathToFileURL } from 'url';
import type { VeskEventHandlers } from '@vesk/compiler/src/types';
import { fileImportUrl } from '@vesk/compiler/src/module-url';

/**
 * App lifecycle + per-request events.
 *
 * Convention file: `app/_events.ts` (or `.js`), exporting `onStart`,
 * `onRequest` and/or `onStop` handlers:
 *
 * ```ts
 * // app/_events.ts
 * import type { ServerEventContext } from '@vesk/types';
 * export async function onStart(ctx: ServerEventContext) {
 *   await ctx.set('db', await connect());
 * }
 * export async function onRequest(ctx: ServerEventContext) { }
 * export async function onStop(ctx: ServerEventContext) { }
 * ```
 *
 * The `_` prefix marks the file private — it is never routed. Values `set()`
 * in `onStart` land in the server-wide context (`serverLocals()`) and are
 * pre-seeded into every request's `locals()`.
 */

export const EVENTS_FILE_NAMES = ['_events.ts', '_events.js'];

/** Resolve the app-level events file, if present. */
export function collectEventsFile(appDir: string): string | null {
  for (const name of EVENTS_FILE_NAMES) {
    const candidate = join(appDir, name);
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

export function isEventsFile(path: string): boolean {
  for (const name of EVENTS_FILE_NAMES) {
    if (path.endsWith('/' + name)) return true;
  }
  return false;
}

type EsbuildBuildApi = { build(options: unknown): Promise<unknown> };

/** Normalize the shapes a dynamic `import('esbuild')` can hand back (see adapter/esbuild-fallback). */
function esbuildBuildApiOf(module: unknown): EsbuildBuildApi | null {
  const mod = module as { build?: unknown; default?: { build?: unknown } } | null;
  if (!mod) return null;
  const direct = mod.build;
  const owner: { build?: unknown } = typeof direct === 'function' ? mod : (mod.default ?? {});
  const fn = owner.build;
  if (typeof fn !== 'function') return null;
  return { build: (options: unknown) => (fn as (o: unknown) => Promise<unknown>).call(owner, options) };
}

// Node builtins stay external so the bundle runs in Node (dev server) without
// inlining fs/path/etc. — same externals list the build-time events compile uses.
const NODE_EXTERNALS = [...new Set([...builtinModules, ...builtinModules.map((name) => `node:${name}`)])];

let _bundleDir: string | null = null;

async function getEsbuildBuild(): Promise<EsbuildBuildApi | null> {
  try {
    const api = esbuildBuildApiOf(await import('esbuild'));
    if (api) return api;
  } catch {
    // native esbuild not installed — wasm may still work
  }
  try {
    return esbuildBuildApiOf(await import('esbuild-wasm'));
  } catch {
    return null;
  }
}

/**
 * Bundle an events file into a standalone ESM module and return its path.
 *
 * A raw `import()` of `app/_events.ts` leans on Node's type stripping, which
 * cannot resolve extensionless relative imports (`../src/schema/generated`)
 * and fails — the failure used to be swallowed, so `onStart` silently never
 * ran and request locals stayed empty in dev. Bundling resolves and strips
 * the whole import graph first (the same approach the build-time events
 * compile takes), leaving only Node builtins to resolve at runtime.
 * Returns null when no esbuild is available, so callers can fall back.
 */
async function bundleEventsFile(sourcePath: string): Promise<string | null> {
  const esbuild = await getEsbuildBuild();
  if (!esbuild) return null;
  try {
    // One bundle dir at a time; a previous import is already loaded into
    // memory, so removing its file is safe.
    if (_bundleDir) {
      try { rmSync(_bundleDir, { recursive: true, force: true }); } catch { /* best effort */ }
    }
    _bundleDir = mkdtempSync(join(tmpdir(), 'vesk-events-'));
    const outfile = join(_bundleDir, 'events.mjs');
    const result = (await esbuild.build({
      entryPoints: [sourcePath],
      bundle: true,
      platform: 'neutral',
      format: 'esm',
      outfile,
      external: NODE_EXTERNALS,
      target: ['es2022'],
      logLevel: 'silent',
      // Pin import.meta.url to the ORIGINAL events file. The bundle lives
      // in a temp dir, so `new URL('../lib/worker.ts', import.meta.url)`
      // would otherwise resolve against the temp dir and dynamic imports
      // of sibling source files would fail at runtime.
      define: { 'import.meta.url': JSON.stringify(pathToFileURL(sourcePath).href) },
    })) as { errors?: unknown[] } | undefined;
    if (result && Array.isArray(result.errors) && result.errors.length > 0) return null;
    return outfile;
  } catch {
    return null;
  }
}

/** Load an events file (cache-busted so dev edits reload without restart). */
export async function loadEvents(sourcePath: string): Promise<VeskEventHandlers> {
  if (!existsSync(sourcePath)) return {};
  const bundled = await bundleEventsFile(sourcePath);
  const importTarget = bundled ?? sourcePath;
  try {
    const mod = (await import(fileImportUrl(importTarget, String(Date.now()) + Math.random().toString(36).slice(2)))) as Record<string, unknown>;
    const handlers: VeskEventHandlers = {};
    if (typeof mod.onStart === 'function') handlers.onStart = mod.onStart as VeskEventHandlers['onStart'];
    if (typeof mod.onRequest === 'function') handlers.onRequest = mod.onRequest as VeskEventHandlers['onRequest'];
    if (typeof mod.onStop === 'function') handlers.onStop = mod.onStop as VeskEventHandlers['onStop'];
    return handlers;
  } catch (e) {
    // Never swallow: a silently-empty handlers object makes every lifecycle
    // local (db, boot flags) vanish with no trace in the server log.
    console.error(`vesk: failed to load events file ${sourcePath}: ${e instanceof Error ? e.message : String(e)}`);
    return {};
  }
}

/** Run the handlers registered for one event, serially, in export order. */
export async function runEventHandlers(
  handlers: VeskEventHandlers,
  name: 'onStart' | 'onRequest' | 'onStop',
  ctx: Record<string, unknown>,
): Promise<void> {
  const fn = handlers[name];
  if (typeof fn !== 'function') return;
  await fn(ctx as never);
}