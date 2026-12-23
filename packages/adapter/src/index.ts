import { mkdirSync, writeFileSync, copyFileSync, existsSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { resolve, dirname, relative, basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundleRuntime } from '@vesk/adapter/src/runtime-bundle';
import { createHydratePlanRegistry, generateSsrFunction, hydratePlanModuleSource } from '@vesk/adapter/src/ssr-function';
import { resolveUserCssPath, isTailwindPlugin, resolveCssUrls, hasBuiltGlobalCss } from '@vesk/adapter/src/css';
import { collectActionIds } from '@vesk/compiler/src/actions';
import { parse } from '@vesk/compiler/src/parser';
import { fileImportUrl } from '@vesk/compiler/src/module-url';
import { ModuleRegistry, assertServerImportsLoadable } from '@vesk/compiler/src/module-imports';
import { generateApiFunction } from '@vesk/adapter/src/api-function';
import { describeAsset, hashedName, type AssetDigest } from '@vesk/adapter/src/asset-hash';

// The adapter's own package.json, for the version stamped into the manifest.
function PACKAGES_DIR_SELF(): string {
  return resolve(dirname(fileURLToPath(import.meta.url)), '..');
}

import { compileMiddleware, compileMiddlewareCode } from '@vesk/adapter/src/middleware';
import { compileEvents } from '@vesk/adapter/src/events';
import { collectEventsFile } from '@vesk/compiler/src/events';
import { securityHeaders } from '@vesk/compiler/src/server-utils';
import { generateClientBundle } from '@vesk/adapter/src/client-bundle';
import { generateManifest } from '@vesk/adapter/src/manifest';
import { isSocketlessTarget, tcpDriverViolations, edgeDriverBuildError } from '@vesk/adapter/src/server-only';
import { copyStaticAssets } from '@vesk/adapter/src/static';
import type {
  RouteNode, ApiRouteNode, BuildOptions, BuildResult, AncestorLayout,
  MiddlewareChainItem, VeskPlugin, Manifest, ManifestIntelligenceInfo,
  PhpPluginContext, PhpPluginOutput,
} from '@vesk/adapter/src/types';
import type { PluginRecord } from '@vesk/adapter/src/plugins';

function readIsrConfig(source: string): { revalidate?: number; isrTags?: string[] } {
  let ast: unknown;
  try {
    ast = parse(source);
  } catch {
    return {};
  }
  const out: { revalidate?: number; isrTags?: string[] } = {};
  const body = (ast as { body?: unknown[] }).body ?? [];
  for (const raw of body) {
    const node = raw as Record<string, unknown>;
    if (node.type !== 'ExportNamedDeclaration') continue;
    const decl = node.declaration as Record<string, unknown> | undefined;
    if (!decl || decl.type !== 'VariableDeclaration') continue;
    for (const d of (decl.declarations as unknown as Record<string, unknown>[] | undefined) ?? []) {
      const id = d.id as Record<string, unknown> | undefined;
      if (!id || id.type !== 'Identifier' || typeof id.name !== 'string') continue;
      const init = d.init as Record<string, unknown> | undefined;
      if (!init) continue;
      if (id.name === 'revalidate' && init.type === 'Literal' && typeof init.value === 'number') {
        out.revalidate = init.value;
      } else if (id.name === 'isrTags' && init.type === 'ArrayExpression') {
        const tags: string[] = [];
        for (const el of (init.elements as unknown as Record<string, unknown>[] | undefined) ?? []) {
          if (el && el.type === 'Literal' && typeof el.value === 'string') tags.push(el.value);
        }
        out.isrTags = tags;
      }
    }
  }
  return out;
}

const __dirname = dirname(fileURLToPath(import.meta.url));

function collectAppPaths(nodes: RouteNode[]): string[] {
  const paths: string[] = [];
  const visit = (node: RouteNode): void => {
    if (node.page) paths.push(node.fullPath);
    for (const child of node.children ?? []) visit(child);
  };
  for (const node of nodes) visit(node);
  return paths;
}

async function resolveCompilerApi<T = Record<string, unknown>>(name: string): Promise<T> {
  const monorepoSrc = resolve(__dirname, '..', '..', 'compiler', 'src');
  const withoutJs = name.endsWith('.js') ? name.slice(0, -'.js'.length) : name;
  if (existsSync(monorepoSrc)) {
    const tsFile = resolve(monorepoSrc, withoutJs + '.ts');
    if (existsSync(tsFile)) {
      return import(fileImportUrl(tsFile)) as Promise<T>;
    }
    return import(fileImportUrl(resolve(monorepoSrc, name))) as Promise<T>;
  }
  return import(`@vesk/compiler/src/${withoutJs}`) as Promise<T>;
}

/**
 * Build gate against two page files claiming one URL.
 *
 * SSR routes are keyed by URL pattern (fullPath) — last write wins in the
 * path->file map — while the client router walks the manifest tree first-match
 * wins, so a group page and a root page both claiming `/` ship a document for
 * one of them and hydrate the other. Both respond 200; the only symptom is a
 * page whose claims land on the layout's elements. Refuse the build instead.
 */
function findRouteConflicts(
  routeTree: RouteNode[],
  appDir: string,
): Array<{ fullPath: string; files: string[] }> {
  const projectRoot = resolve(appDir, '..');
  const byPath = new Map<string, string[]>();
  const walk = (nodes: RouteNode[]): void => {
    for (const node of nodes) {
      if (node.page) {
        const pageFile = join(node.sourceDir, 'page.vsk');
        const files = byPath.get(node.fullPath) ?? [];
        files.push(relative(projectRoot, pageFile));
        byPath.set(node.fullPath, files);
      }
      if (node.children && node.children.length > 0) walk(node.children);
    }
  };
  walk(routeTree);

  const conflicts: Array<{ fullPath: string; files: string[] }> = [];
  for (const [fullPath, files] of byPath) {
    if (files.length > 1) conflicts.push({ fullPath, files });
  }
  return conflicts;
}

/**
 * Plugin activation record as consumed by the build gate. At runtime these come
 * from the plugin-manager module (`@vesk/adapter/src/plugins`): either
 * `getPluginRecords` (full `PluginRecord[]` — only `name` + `active` are used
 * here) or `readPluginState` (`.vesk/plugins.json` entries). This local shape is
 * the minimal dual-view of those two sources.
 */
export interface PluginStateRecord {
  name: string;
  active: boolean;
}
export interface PluginStateFile {
  version: number;
  plugins: PluginStateRecord[];
}

/**
 * Defensive local mirror of the plugin-manager's `filterActivePlugins`
 * (`@vesk/adapter/src/plugins`): keep when there is no matching record, or the
 * record's `active` is true; drop when a name-matched record is explicitly
 * inactive. Names match CASE-INSENSITIVELY to stay aligned with the manager —
 * it reads/writes state via `eqIgnoreCase`. Only used as the fallback when the
 * plugin-manager module is unavailable during a build; the live build gate in
 * `build()` calls the module's own filter.
 */
export function filterActivePlugins(
  plugins: VeskPlugin[],
  records: PluginStateRecord[] | null | undefined
): VeskPlugin[] {
  if (!records || records.length === 0) return plugins;
  return plugins.filter(p => {
    const record = records.find(r =>
      String(r.name || '').toLowerCase() === String(p.name || '').toLowerCase(),
    );
    return record ? record.active : true;
  });
}

/**
 * Build-time enforcement gate (fallback): an INACTIVE plugin must NEVER ship —
 * it must not have any hook invoked and must not appear in CSS / transformed
 * JS / platform output. Returns the actives-only list. A null/absent state
 * degrades to "all config plugins stay active" (defensive). The live gate in
 * `build()` prefers `@vesk/adapter/src/plugins#filterActivePlugins`; this
 * helper exists for the no-module fallback and for direct unit testing.
 */
export function filterPluginsForBuild(
  plugins: VeskPlugin[],
  state: PluginStateFile | null | undefined
): VeskPlugin[] {
  if (!state || !Array.isArray(state.plugins)) return plugins;
  return filterActivePlugins(plugins, state.plugins);
}

/** Resolve the `.vesk` dir that owns plugin activation state. `outDir` is
 * `.vesk` itself (versioned builds) or `.vesk/{dev|build}`; in both cases the
 * `.vesk` parent holds `plugins.json`. */
function veskDirFromOutDir(outDir: string): string {
  const base = basename(outDir);
  if (base === 'dev' || base === 'build') return dirname(outDir);
  return outDir;
}

/**
 * Invoke every active plugin's `onHead` once with an empty head to capture its
 * static head contribution. The result is baked into generated SSR functions
 * and `config.json` (`headExtra`) for the prod path, where plugin objects are
 * not available at request time.
 */
async function collectPluginHeadExtra(pluginsPipelines: VeskPlugin[]): Promise<string> {
  const parts: string[] = [];
  for (const plugin of pluginsPipelines) {
    if (typeof plugin.onHead !== 'function') continue;
    try {
      const result = await plugin.onHead('', { sourcePath: 'build' });
      if (typeof result === 'string' && result.trim()) parts.push(result);
    } catch {
      // a failing onHead at bake time must not break the build
    }
  }
  return parts.join('\n');
}

/**
 * `VESK_BUILD_PROFILE=1 vesk build` prints a per-phase millisecond breakdown.
 *
 * Builds are parse-bound and used to be hard to reason about: a 28-route app
 * spent its time in a sharp capability probe, in per-route recompiles of the
 * same shared files, and in re-parsing generated JS through the `.vsk` parser,
 * and none of that is visible in the phase log lines. This makes it visible.
 */
const profileEnabled = (): boolean => process.env.VESK_BUILD_PROFILE === '1';
let phaseMarks: Array<[string, number]> = [];
let phaseStarted = 0;
let buildStarted = 0;
function markPhase(name: string): void {
  if (!profileEnabled()) return;
  const now = performance.now();
  if (phaseStarted > 0) phaseMarks.push([name, now - phaseStarted]);
  phaseStarted = now;
}

export async function build(appDir: string, options?: BuildOptions): Promise<BuildResult | undefined> {
  if (profileEnabled()) {
    buildStarted = Date.now();
    phaseMarks = [];
    phaseStarted = performance.now();
  }
  appDir = resolve(appDir);
  const outDir = resolve(options?.outDir || resolve(appDir, '..', '.vesk'));
  const publicDir = options?.publicDir || resolve(appDir, '..', 'public');
  const plugins: VeskPlugin[] = options?.plugins || [];

  // Apply the Markdown policy for this build so SSG prerendering renders
  // (and warns about) raw HTML exactly like the running server will.
  if (options?.md) {
    const { configureMd } = await import('@vesk/runtime/src/md') as { configureMd: (p?: unknown) => void };
    configureMd(options.md);
  }

  // Build-time plugin activation gate. Read plugin activation from the
  // plugin-manager module (`@vesk/adapter/src/plugins`): `getPluginRecords`
  // returns full `PluginRecord[]` (name + active are the fields we consume);
  // `readPluginState` is the `.vesk/plugins.json` fallback. An INACTIVE plugin
  // must never ship — drop it from `pluginsPipelines`, which is the ONLY list
  // every plugin hook / CSS pipeline iterates. If the module is missing
  // (pre-rebuild) or throws, degrade to all-active.
  const veskDir = veskDirFromOutDir(outDir);
  let pluginsPipelines: VeskPlugin[] = plugins;
  try {
    const pluginApi = await import('@vesk/adapter/src/plugins') as {
      getPluginRecords?: (appDir: string, veskDir: string, names: string[]) => PluginRecord[];
      readPluginState?: (veskDir: string) => PluginStateFile;
      filterActivePlugins?: (configPlugins: VeskPlugin[], records: PluginRecord[]) => VeskPlugin[];
    };
    let records: PluginRecord[] = [];
    if (typeof pluginApi.getPluginRecords === 'function') {
      records = pluginApi.getPluginRecords(appDir, veskDir, plugins.map(p => p.name));
    } else if (typeof pluginApi.readPluginState === 'function') {
      const st = pluginApi.readPluginState(veskDir);
      records = (st && Array.isArray(st.plugins) ? st.plugins : []) as PluginRecord[];
    }
    if (typeof pluginApi.filterActivePlugins === 'function') {
      pluginsPipelines = pluginApi.filterActivePlugins(plugins, records);
    } else {
      pluginsPipelines = filterPluginsForBuild(plugins, { version: 1, plugins: records });
    }
  } catch {
    pluginsPipelines = plugins;
  }
  for (const plugin of plugins) {
    if (!pluginsPipelines.includes(plugin)) {
      console.error(`vesk build: skipping inactive plugin "${plugin.name}"`);
    }
  }

  for (const plugin of pluginsPipelines) {
    if (typeof plugin.onBuildStart === 'function') {
      await plugin.onBuildStart();
    }
  }

  // Bake the active `onHead` plugins' static head contribution for the prod
  // SSR path (generated SSR functions + prod-server not-found/error pages have
  // no in-process plugin objects, so their head snippets ship build-time).
  // Live hooks still run in dev / build / SSG where plugin objects exist.
  const pluginHeadExtra = await collectPluginHeadExtra(pluginsPipelines);
  if (pluginHeadExtra) console.error('vesk build: baked plugin head → config.json + SSR functions');

  console.error(`vesk build: output → ${outDir}`);

  // Socketless-target gate, before anything is compiled or bundled. An edge
  // runtime has no TCP socket, so a build that imports a socket driver produces
  // a function that fails on its first query — in production, from a log. Fail
  // here instead, naming the file, the line and the driver.
  if (isSocketlessTarget(options?.platform, options?.target)) {
    const driverHits = tcpDriverViolations(appDir);
    if (driverHits.length > 0) throw edgeDriverBuildError(driverHits);
  }

  // A production build is a full replacement, not an incremental one. Chunk
  // filenames are content-hashed and the emitted set can shrink between builds,
  // so leaving the previous output in place orphans every file the new build
  // does not rewrite — `static/` alone grows without bound across rebuilds.
  // Wipe the generated trees before emitting. Plugin activation state
  // (`plugins.json`, read above) lives at the outDir root and is preserved.
  for (const stale of ['static', 'server', 'prerendered']) {
    rmSync(resolve(outDir, stale), { recursive: true, force: true });
  }
  rmSync(resolve(outDir, 'config.json'), { force: true });

  // Chunk scratch dirs are removed in a per-chunk `finally`, but a build killed
  // mid-bundle skips it and leaks `tmp-vesk-chunk-*` next to the app dir. They
  // are gitignored and never reused, so sweep them up front.
  try {
    const scratchRoot = resolve(appDir, '..');
    for (const name of readdirSync(scratchRoot)) {
      if (name.startsWith('tmp-vesk-chunk-') || name.startsWith('tmp-vesk-shared-')) {
        rmSync(resolve(scratchRoot, name), { recursive: true, force: true });
      }
    }
  } catch {
    // A missing/uncataloguable scratch root must never fail a build.
  }

  const dirs = [
    resolve(outDir, 'server', 'functions'),
    resolve(outDir, 'server', 'api'),
    resolve(outDir, 'static', 'public'),
    resolve(outDir, 'prerendered'),
  ];
  for (const d of dirs) mkdirSync(d, { recursive: true });

  markPhase('config+dirs');
  const cssSourcePath = resolveUserCssPath(appDir);
  if (cssSourcePath !== null) {
    const cssContent = readFileSync(cssSourcePath, 'utf-8');
    const tailwindActive = isTailwindPlugin(pluginsPipelines);
    let finalCss = cssContent;
    if (tailwindActive) {
      for (const plugin of pluginsPipelines) {
        if (typeof plugin.onCSS === 'function') {
          const result = await plugin.onCSS(finalCss, cssSourcePath);
          if (result !== null && typeof result === 'string') {
            finalCss = result;
          }
        }
      }
    }
    // Production content-hashes the stylesheet (static/global.css →
    // static/global.<hash>.css) like JS chunks, so an HTML document always
    // references the exact CSS build and never a stale cached unhashed
    // `/assets/global.css`. Dev keeps the stable name for HMR.
    const cssFileName = options?.hmr ? 'global.css' : hashedName('global.css', finalCss);
    writeFileSync(resolve(outDir, 'static', cssFileName), finalCss, 'utf-8');
    if (tailwindActive) {
      console.error(`vesk build: css  → static/${cssFileName}  (${finalCss.length} bytes)`);
    } else {
      console.error(`vesk build: css  → static/${cssFileName}  (${finalCss.length} bytes, tailwind plugin inactive)`);
    }
  }

  markPhase('css/tailwind');
  const { scanRoutes, scanComponents } = await resolveCompilerApi<{
    scanRoutes: (appDir: string, options?: Record<string, unknown>) => RouteNode[];
    scanComponents: (componentsDir: string) => Map<string, string>;
  }>('router.js');
  const { scanApiRoutes } = await resolveCompilerApi<{
    scanApiRoutes: (apiDir: string) => ApiRouteNode[];
  }>('api-routes.js');
  const { collectMiddlewareChain } = await resolveCompilerApi<{
    collectMiddlewareChain: (routeTree: RouteNode[], url: string, appDir: string) => MiddlewareChainItem[];
  }>('middleware.js');

  const routeTree = scanRoutes(appDir);
  if (routeTree.length === 0) {
    console.error('vesk build: no routes found in', appDir);
    return;
  }
  const rootMiddlewareCount = collectMiddlewareChain(routeTree, '/', appDir).length;

  const routeConflicts = findRouteConflicts(routeTree, appDir);
  if (routeConflicts.length > 0) {
    for (const conflict of routeConflicts) {
      console.error(`vesk build: conflicting routes for ${conflict.fullPath}: ${conflict.files.join(', ')}`);
    }
    const first = routeConflicts[0];
    throw new Error(
      `conflicting routes: ${first.fullPath} is claimed by both ${first.files.join(' and ')}`,
    );
  }

  const projectRoot = resolve(appDir, '..');
  const componentsDir = resolve(projectRoot, 'components');
  const componentMap = scanComponents(componentsDir);
  if (componentMap.size > 0) {
    console.error(`vesk build: ${componentMap.size} external components found in ${componentsDir}`);
  }

  const apiDir = resolve(appDir, 'api');
  const apiTree = existsSync(apiDir) ? scanApiRoutes(apiDir) : [];

  console.error(`vesk build: ${routeTree.length} root routes, ${apiTree.length} API routes`);

  markPhase('scan routes');
  console.error('vesk build: bundling client runtime...');
  const bundleOpts: { codeSplit?: boolean; hmr?: boolean; minify?: boolean; routeDataCache?: number; plugins?: import('@vesk/types').VeskPlugin[]; strict?: boolean } = {};
  if (options?.codeSplit) bundleOpts.codeSplit = true;
  if (options?.hmr) bundleOpts.hmr = true;
  // Dev serves readable output; any real build (production, SSG, e2e) ships
  // whitespace/syntax-minified chunks. Renaming stays off (safe-minify).
  if (!options?.hmr) bundleOpts.minify = true;
  if (options?.strict) bundleOpts.strict = true;
  if (options?.routeDataCache !== undefined) bundleOpts.routeDataCache = options.routeDataCache;
  if (pluginsPipelines.length > 0) bundleOpts.plugins = pluginsPipelines;
  const { main, chunks } = await generateClientBundle(routeTree, appDir, componentMap, bundleOpts);
  markPhase('client runtime + chunks');

  // Content-hash every emitted browser asset. A hashed name can be served
  // immutable and can never be stale in a CDN; the digest rides along as the
  // SRI attribute, so a tag can only execute the bytes this build produced.
  // Dev keeps the plain name — the dev server rewrites it on every edit and HMR
  // needs a stable URL.
  const staticDir = resolve(outDir, 'static');
  const hashed = !options?.hmr;
  const clientAsset = describeAsset('client.js', main);
  const clientFileName = hashed ? clientAsset.fileName : 'client.js';
  writeFileSync(resolve(staticDir, clientFileName), main, 'utf-8');
  const clientUrl = `/_vesk/static/${clientFileName}`;
  const mode = chunks.length > 0 ? 'code-split' : 'monolithic';
  console.error(`vesk build: client → static/${clientFileName}  (${main.length} bytes, ${mode}${hashed ? `, ${clientAsset.hash}` : ''})`);

  const emittedAssets: AssetDigest[] = [clientAsset];
  for (const chunk of chunks) {
    const asset = describeAsset(chunk.name, chunk.code);
    emittedAssets.push(asset);
    writeFileSync(resolve(staticDir, hashed ? asset.fileName : chunk.name), chunk.code, 'utf-8');
    console.error(`vesk build: chunk → static/${hashed ? asset.fileName : chunk.name}  (${chunk.code.length} bytes${hashed ? `, ${asset.hash}` : ''})`);
  }
  const clientIntegrity = hashed ? clientAsset.integrity : undefined;

  console.error('vesk build: bundling server runtime...');
  await bundleRuntime(appDir, outDir);

  const ssrRoutes: RouteNode[] = [];
  const phpPageRoutes: Array<{
    routePath: string;
    pageFile: string;
    layoutFiles: string[];
    middleware?: Array<{ file: string; source: string }>;
    actionIds?: string[];
  }> = [];
  const actionMap: Record<string, string> = {};
  const serverImportEntries: string[] = [];
  // `route.fullPath` -> built SSR function file. Automatic SSG renders each
  // candidate through this function so the prerendered HTML matches production
  // exactly (root layout, `#root`, hydration markers, content-hashed client).
  const ssrFunctions = new Map<string, string>();
  function walk(nodes: RouteNode[], ancestorLayouts: AncestorLayout[] = []): void {
    for (const node of nodes) {
      // Standalone layouts drop the entire ancestor chain — they replace
      // the root layout nesting, so only their own layout (if any) remains.
      const isStandalone = (node as { standalone?: boolean }).standalone === true;
      let childAncestorLayouts = isStandalone ? [] : ancestorLayouts;
      if (node.layout) {
        childAncestorLayouts = [...childAncestorLayouts, { sourceDir: node.sourceDir, layoutCompName: node.layout }];
      }

      if (node.page) {
        const mwChain = collectMiddlewareChain(routeTree, node.fullPath, appDir);
        let mwCode: string | null = null;
        if (mwChain.length > 0) {
          const mwSources = mwChain.map((m: MiddlewareChainItem) => readFileSync(m.sourcePath, 'utf-8'));
          mwCode = compileMiddlewareCode(mwSources, { dedupeVeskResponse: true });
        }
        // For standalone routes the layout chain is cleared — only the
        // standalone node's own layout (if any) applies, no root ancestors.
        const ssrAncestorLayouts = isStandalone ? [] : ancestorLayouts;
        const phpLayoutFiles: string[] = [];
        for (const ancestor of ssrAncestorLayouts) {
          phpLayoutFiles.push(resolve(appDir, ancestor.sourceDir, 'layout.vsk'));
        }
        if (node.layout) phpLayoutFiles.push(resolve(appDir, node.sourceDir, 'layout.vsk'));
        const phpPageFile = resolve(appDir, node.sourceDir, 'page.vsk');
        if (existsSync(phpPageFile)) {
          const routeLocalMiddleware = mwChain.slice(rootMiddlewareCount).map((m: MiddlewareChainItem) => ({
            file: m.sourcePath,
            source: readFileSync(m.sourcePath, 'utf-8'),
          }));
          const phpActionIds = collectActionIds(readFileSync(phpPageFile, 'utf-8'));
          for (const layoutFile of phpLayoutFiles) {
            if (existsSync(layoutFile)) phpActionIds.push(...collectActionIds(readFileSync(layoutFile, 'utf-8')));
          }
          phpPageRoutes.push({
            routePath: node.fullPath,
            pageFile: phpPageFile,
            layoutFiles: phpLayoutFiles,
            ...(routeLocalMiddleware.length > 0 ? { middleware: routeLocalMiddleware } : {}),
            ...(phpActionIds.length > 0 ? { actionIds: phpActionIds } : {}),
          });
        }
        const { funcPath, funcCode, name } = generateSsrFunction(
          node,
          appDir,
          outDir,
          componentMap,
          { ancestorLayouts: ssrAncestorLayouts, middlewareCode: mwCode, headExtra: pluginHeadExtra, clientScriptUrl: clientUrl, clientScriptIntegrity: clientIntegrity, streaming: options?.config?.streaming === true },
          registry,
          hydratePlans,
        );
        writeFileSync(funcPath, funcCode, 'utf-8');
        serverImportEntries.push(funcPath);
        ssrFunctions.set(node.fullPath, funcPath);
        node._hasMiddlewareChain = mwCode !== null;
        const pagePath = resolve(appDir, node.sourceDir, 'page.vsk');
        if (existsSync(pagePath)) {
          const src = readFileSync(pagePath, 'utf-8');
          const actionIds = collectActionIds(src);
          if (node.layout) {
            const layoutSrc = readFileSync(resolve(appDir, node.sourceDir, 'layout.vsk'), 'utf-8');
            actionIds.push(...collectActionIds(layoutSrc));
          }
          for (const a of ssrAncestorLayouts) {
            const ancestorSrc = readFileSync(resolve(appDir, a.sourceDir, 'layout.vsk'), 'utf-8');
            actionIds.push(...collectActionIds(ancestorSrc));
          }
          for (const id of actionIds) {
            if (!actionMap[id]) actionMap[id] = `server/functions/${name}.js`;
          }
          const isr = readIsrConfig(src);
          if (typeof isr.revalidate === 'number') node._revalidate = isr.revalidate;
          if (isr.isrTags) node._isrTags = isr.isrTags;
        }
        ssrRoutes.push(node);
        console.error(`vesk build: ssr  → server/functions/${name}.js  (${node.fullPath})${mwCode ? ' [mw]' : ''}`);
      }
      walk(node.children || [], childAncestorLayouts);
    }
  }

  const registry = new ModuleRegistry();
  const hydratePlans = createHydratePlanRegistry();
  walk(routeTree);

  // Every SSR function imports these shared registries: module source code and
  // nested `.vsk` plans are stored here ONCE instead of being re-embedded in
  // every function, which keeps the serverless bundle small enough to build.
  writeFileSync(resolve(outDir, 'server', '__vesk-modules.mjs'), registry.toModuleSource(), 'utf-8');
  writeFileSync(resolve(outDir, 'server', '__vesk-plans.mjs'), hydratePlanModuleSource(hydratePlans), 'utf-8');
  serverImportEntries.push(resolve(outDir, 'server', '__vesk-modules.mjs'), resolve(outDir, 'server', '__vesk-plans.mjs'));

  markPhase('server runtime + ssr functions');
  const apiRoutes: ApiRouteNode[] = [];
  const apiFunctions = new Map<string, string>();
  async function walkApi(nodes: ApiRouteNode[]): Promise<void> {
    for (const node of nodes) {
      if (node.filePath) {
        // API node.fullPath is mount-relative (`/admin`), while middleware
        // lives under `app/api/admin`. Collect with the real request path so
        // route-local API middleware is not silently dropped from the build.
        const mwChain = collectMiddlewareChain(routeTree, `/api${node.fullPath}`, appDir);
        let mwCode: string | null = null;
        if (mwChain.length > 0) {
          const mwSources = mwChain.map((m: MiddlewareChainItem) => readFileSync(m.sourcePath, 'utf-8'));
          mwCode = compileMiddlewareCode(mwSources, { dedupeVeskResponse: true });
        }
        const { funcPath, funcCode, name } = await generateApiFunction(node, apiDir, outDir, { middlewareCode: mwCode });
        writeFileSync(funcPath, funcCode, 'utf-8');
        serverImportEntries.push(funcPath);
        const apiPath = node.fullPath === '/' ? '/api' : `/api${node.fullPath}`;
        apiFunctions.set(apiPath, funcPath);
        apiRoutes.push(node);
        console.error(`vesk build: api  → server/api/${name}.js  (${node.fullPath})${mwCode ? ' [mw]' : ''}`);
      }
      await walkApi(node.children || []);
    }
  }
  await walkApi(apiTree);

  let middlewareEnabled = false;
  const mwChain = collectMiddlewareChain(routeTree, '/', appDir);
  if (mwChain.length > 0) {
    const mwCode = compileMiddleware(mwChain, appDir);
    if (mwCode) {
      writeFileSync(resolve(outDir, 'server', 'middleware.js'), mwCode, 'utf-8');
      serverImportEntries.push(resolve(outDir, 'server', 'middleware.js'));
      middlewareEnabled = true;
      console.error(`vesk build: mw   → server/middleware.js  (${mwChain.length} middlewares)`);
    }
  }

  const hasEvents = await compileEvents(appDir, outDir);
  if (hasEvents) {
    serverImportEntries.push(resolve(outDir, 'server', 'events.js'));
    console.error('vesk build: evt  → server/events.js (onStart/onRequest/onStop)');
  }

  assertServerImportsLoadable(serverImportEntries);

  copyStaticAssets(publicDir, outDir);
  markPhase('client runtime + chunks');
  console.error('vesk build: static → static/public/');

  let prerenderedRoutes: Array<{ path: string; html: string; static: boolean; params?: Record<string, string> }> = [];
  const forceSsg = !!options?.ssg || options?.target === 'static' || options?.target === 'php';
  if (forceSsg) {
    const { generateSsgRoutes } = await import('./static.js') as { generateSsgRoutes: typeof import('./static.js').generateSsgRoutes };
    const cssUrls = resolveCssUrls({
      enabled: hasBuiltGlobalCss(outDir),
      outDir,
    });
    prerenderedRoutes = await generateSsgRoutes(routeTree, appDir, outDir, pluginsPipelines, pluginHeadExtra, cssUrls, { ssrFunctions, apiFunctions });
    console.error(`vesk build: ssg   → prerendered/  (${prerenderedRoutes.length} pages)`);
    if (options?.target === 'static' || options?.target === 'php') {
      const prerenderedSet = new Set(prerenderedRoutes.map((r) => r.path));
      const dynamicUnprerendered = ssrRoutes
        .map((r) => r.fullPath)
        .filter((p) => (p.includes(':') || p.includes('*')) && !prerenderedSet.has(p));
      if (dynamicUnprerendered.length > 0) {
        console.error(`vesk build: warn  → ${dynamicUnprerendered.length} dynamic SSR route(s) not prerendered for ${options.target} target: ${dynamicUnprerendered.join(', ')}`);
      }
      if (options?.target === 'static' && apiRoutes.length > 0) {
        console.error(`vesk build: warn  → ${apiRoutes.length} API route(s) are not executable on static target`);
      }
      if (options?.target === 'php' && apiRoutes.length > 0) {
        console.error(`vesk build: php-api → compiling ${apiRoutes.length} API route(s) to vesk/api/*.php`);
      }
    }
  }

  {
    const { optimizeImages } = await import('./image-pipeline.js') as { optimizeImages: typeof import('./image-pipeline.js').optimizeImages };
    await optimizeImages(appDir, outDir);
  }

  if (options?.seo) {
    const { runSeoAudit } = await import('./seo-audit.js') as { runSeoAudit: typeof import('./seo-audit.js').runSeoAudit };
    const audit = runSeoAudit(appDir);
    if (options?.strictSeo && audit.errors > 0) {
      throw new Error(`SEO audit failed with ${audit.errors} error(s) — fix them before deploying`);
    }
  }

  {
    const { generateSitemap, generateRobotsTxt } = await import('./static.js') as {
      generateSitemap: typeof import('./static.js').generateSitemap;
      generateRobotsTxt: typeof import('./static.js').generateRobotsTxt;
    };
    const publicDirResolved = resolve(outDir, 'static', 'public');
    const siteUrl = options?.siteUrl || 'http://localhost:3000';

    const sitemapOverride = resolve(publicDirResolved, 'sitemap.xml');
    if (!existsSync(sitemapOverride)) {
      const sitemap = generateSitemap(routeTree, ssrRoutes, prerenderedRoutes, { siteUrl });
      writeFileSync(sitemapOverride, sitemap, 'utf-8');
      console.error(`vesk build: seo   → static/public/sitemap.xml (${sitemap.length} bytes)`);
    }

    const robotsOverride = resolve(publicDirResolved, 'robots.txt');
    if (!existsSync(robotsOverride)) {
      const robots = generateRobotsTxt(siteUrl);
      writeFileSync(robotsOverride, robots, 'utf-8');
      console.error(`vesk build: seo   → static/public/robots.txt (${robots.length} bytes)`);
    }
  }

  let intelligenceInfo: ManifestIntelligenceInfo | undefined;
  {
    const { analyzeProject, writeIntelligenceArtifacts } = await import('@vesk/docs') as {
      analyzeProject: (options: { projectRoot: string; appDir: string; cacheDir?: string; exclude?: string[]; defaultSecurityScheme?: string }) => import('@vesk/docs').ProjectIntelligence;
      writeIntelligenceArtifacts: (options: {
        intelligence: import('@vesk/docs').ProjectIntelligence;
        config: import('@vesk/adapter/src/types').BuildOptions['config'];
        outDir: string;
        projectRoot: string;
        environment: 'prod';
        appPaths: string[];
        publicDir: string;
      }) => ManifestIntelligenceInfo;
    };
    const projectRoot = resolve(appDir, '..');
    if (options?.config?.intelligence?.enabled !== false) {
      const intelligence = analyzeProject({
        projectRoot,
        appDir,
        cacheDir: options?.config?.intelligence?.cacheDir,
        exclude: options?.config?.intelligence?.exclude,
        defaultSecurityScheme:
          options?.config?.docs && typeof options.config.docs === 'object'
            ? options.config.docs.auth?.defaultScheme
            : undefined,
      });
      intelligenceInfo = writeIntelligenceArtifacts({
        intelligence,
        config: options?.config,
        outDir,
        projectRoot,
        environment: 'prod',
        appPaths: [...collectAppPaths(routeTree), ...prerenderedRoutes.map((route) => route.path)],
        publicDir,
      });
      console.error(`vesk build: intel  → intelligence/project.json (${intelligence.routes.length} routes, ${intelligence.schemas.length} schemas)`);
      if (intelligenceInfo.docsPath) console.error(`vesk build: docs  → ${intelligenceInfo.docsPath}`);
    }
  }

  markPhase('ssg+images+seo');
  const manifest = generateManifest(routeTree, ssrRoutes, apiRoutes, prerenderedRoutes, middlewareEnabled, actionMap, pluginHeadExtra, hasEvents);
  if (intelligenceInfo) manifest.intelligence = intelligenceInfo;
  // The asset map is what makes a deploy auditable: sizes, content hashes and
  // the SRI digests a page can carry.
  // The build id is the asset map's own fingerprint: same assets, same id.
  const buildId = emittedAssets.map((a) => a.hash).join('-');
  manifest.buildId = buildId.slice(0, 32);
  manifest.veskVersion = JSON.parse(readFileSync(join(PACKAGES_DIR_SELF(), 'package.json'), 'utf-8')).version;
  manifest.assets = {
    hashed,
    client: { file: clientFileName, url: clientUrl, hash: clientAsset.hash, bytes: clientAsset.bytes, integrity: clientAsset.integrity },
    chunks: emittedAssets.slice(1).map((a) => ({ file: a.fileName, hash: a.hash, bytes: a.bytes, integrity: a.integrity })),
  };
  writeFileSync(resolve(outDir, 'config.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf-8');
  console.error('vesk build: config → config.json');

  {
    const { detectPlatform } = await import('@vesk/adapter/src/platform') as { detectPlatform: typeof import('@vesk/adapter/src/platform').detectPlatform };
    const { emitPlatformOutput } = await import('@vesk/adapter/src/platform-deploy') as { emitPlatformOutput: typeof import('@vesk/adapter/src/platform-deploy').emitPlatformOutput };
    let platform = detectPlatform(options?.platform ? ['--platform', options.platform] : [], process.env);
    if (platform === 'node' && options?.target === 'edge') platform = 'edge';
    const skipPlatformEmit = options?.target === 'static' || options?.target === 'php';
    if (!skipPlatformEmit && platform !== 'node') {
      const outRoot = await emitPlatformOutput(platform, {
        outDir,
        ssrRoutes,
        apiRoutes,
        prerenderedPaths: prerenderedRoutes.map(r => r.path),
        prerenderedRoutes,
        hasMiddleware: middlewareEnabled,
        hasEvents,
      });
      if (outRoot) {
        console.error(`vesk build: ${platform} → ${relative(projectRoot, outRoot)}`);
        if (platform === 'vercel') {
          console.error('vesk build: vercel → .vercel/output (symlink)');
        }
      }
    }
  }

  const deployTarget = options?.target;
  if (deployTarget === 'static' || deployTarget === 'php') {
    const { emitStaticTarget, emitPhpTarget } = await import('@vesk/adapter/src/deploy-targets') as typeof import('@vesk/adapter/src/deploy-targets');
    const deployOut = resolve(options?.outDir || projectRoot, options?.target === 'php' ? 'dist-php' : 'dist-static');
    const optRec = (options || {}) as unknown as Record<string, unknown>;
    const depRec = (optRec.deployment && typeof optRec.deployment === 'object') ? (optRec.deployment as Record<string, unknown>) : {};
    const trailingSlash: 'always' | 'never' | 'ignore' | undefined =
      depRec.trailingSlash === 'always' || depRec.trailingSlash === 'never' || depRec.trailingSlash === 'ignore'
        ? depRec.trailingSlash
        : undefined;
    const deployOpts = {
      outDir: typeof optRec.deployOutDir === 'string' ? optRec.deployOutDir : deployOut,
      appDir,
      publicDir,
      target: deployTarget,
      basePath: typeof optRec.basePath === 'string' ? optRec.basePath : (typeof depRec.basePath === 'string' ? depRec.basePath : '/'),
      ...(trailingSlash ? { trailingSlash } : {}),
      ...((depRec.php && typeof depRec.php === 'object') ? { php: (depRec.php as { documentRoot?: string; healthPath?: string }) } : {}),
      ...((depRec.static && typeof depRec.static === 'object') ? { static: (depRec.static as { spaFallback?: boolean }) } : {}),
    };
    if (deployTarget === 'static') {
      const staticOut = emitStaticTarget(outDir, manifest, deployOpts, prerenderedRoutes);
      console.error(`vesk build: static → ${relative(projectRoot, staticOut)}`);
      (manifest as unknown as Record<string, unknown>).staticOutput = relative(projectRoot, staticOut);
      writeFileSync(resolve(outDir, 'config.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf-8');
    } else {
      const phpNameForRoute = (routePath: string): string => {
        let trimmed = routePath.startsWith('/api') ? routePath.slice('/api'.length) : routePath;
        if (trimmed.startsWith('/')) trimmed = trimmed.slice(1);
        let out = '';
        for (let i = 0; i < trimmed.length; i++) {
          const c = trimmed[i];
          const ok = (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c === '_' || c === '-';
          out += ok ? c : '_';
        }
        return out || 'index';
      };
      const phpRuntime: Record<string, unknown> = {};
      const phpModules: NonNullable<PhpPluginOutput['modules']> = {};
      const phpFiles: Record<string, string> = {};
      const phpExtensions: string[] = [];
      if (mwChain.length > 0) {
        phpRuntime.middleware = {
          file: mwChain[0].sourcePath,
          source: readFileSync(mwChain[0].sourcePath, 'utf-8'),
        };
      }
      const routeMiddleware: Record<string, Array<{ file: string; source: string }>> = {};
      const visitApi = (nodes: ApiRouteNode[]): void => {
        for (const node of nodes) {
          if (node.filePath) {
            const requestPath = `/api${node.fullPath === '/' ? '' : node.fullPath}`;
            const chain = collectMiddlewareChain(routeTree, requestPath, appDir);
            if (chain.length > mwChain.length) {
              routeMiddleware[phpNameForRoute(requestPath)] = chain.slice(mwChain.length).map((m: MiddlewareChainItem) => ({
                file: m.sourcePath,
                source: readFileSync(m.sourcePath, 'utf-8'),
              }));
            }
          }
          visitApi(node.children || []);
        }
      };
      visitApi(apiTree);
      if (Object.keys(routeMiddleware).length > 0) phpRuntime.routeMiddleware = routeMiddleware;
      const eventsFile = collectEventsFile(appDir);
      if (eventsFile) phpRuntime.events = { file: eventsFile, source: readFileSync(eventsFile, 'utf-8') };
      const sec = (options?.config?.security || {}) as Record<string, unknown>;
      phpRuntime.security = securityHeaders({ security: sec });
      const pluginLocals: Record<string, unknown> = {};
      const pluginHeaders: Record<string, string> = {};
      for (const plugin of pluginsPipelines) {
        const provides = (plugin as { provides?: Record<string, () => unknown> }).provides;
        if (provides) {
          for (const [key, factory] of Object.entries(provides)) {
            try { pluginLocals[key] = typeof factory === 'function' ? factory() : factory; } catch { /* ignore */ }
          }
        }
        const contribution = plugin.php;
        if (contribution) {
          let output: PhpPluginOutput;
          try {
            output = typeof contribution === 'function'
              ? await contribution({
                  projectRoot,
                  appDir,
                  publicDir,
                  distDir: resolve(String(deployOpts.outDir)),
                  config: (options?.config || {}) as PhpPluginContext['config'],
                })
              : contribution;
          } catch (err) {
            throw new Error(`vesk build: PHP plugin "${plugin.name}" failed: ${(err as Error).message}`);
          }
          if (output.modules) Object.assign(phpModules, output.modules);
          if (output.files) Object.assign(phpFiles, output.files);
          for (const ext of output.extensions || []) if (!phpExtensions.includes(ext)) phpExtensions.push(ext);
        }
        const hook = (plugin as { onRequest?: (ctx: unknown) => unknown }).onRequest;
        if (typeof hook === 'function') {
          const ctx = {
            locals: {} as Record<string, unknown>,
            headers: new Map<string, string>(),
            cookies: { get: () => null },
            url: (() => { try { return new URL('http://localhost/'); } catch { return null; } })(),
            set(key: string, value: unknown) { pluginLocals[key] = value; ctx.locals[key] = value; return value; },
            get(key: string) { return pluginLocals[key]; },
            header(name: string, value?: unknown) { if (value !== undefined) pluginHeaders[name] = String(value); },
          };
          try { await hook(ctx); } catch { /* build-time recorder is best-effort */ }
        }
      }
      if (Object.keys(phpModules).length > 0) phpRuntime.modules = phpModules;
      if (Object.keys(phpFiles).length > 0) phpRuntime.files = phpFiles;
      if (phpExtensions.length > 0) phpRuntime.extensions = phpExtensions;
      if (Object.keys(pluginLocals).length > 0) phpRuntime.pluginLocals = pluginLocals;
      if (Object.keys(pluginHeaders).length > 0) phpRuntime.pluginHeaders = pluginHeaders;
      const phpOut = await emitPhpTarget(outDir, manifest, { ...deployOpts, phpRuntime } as typeof deployOpts, prerenderedRoutes, apiRoutes, phpPageRoutes);
      console.error(`vesk build: php → ${relative(projectRoot, phpOut)}`);
      (manifest as unknown as Record<string, unknown>).phpOutput = relative(projectRoot, phpOut);
      writeFileSync(resolve(outDir, 'config.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf-8');
    }
  }

  for (const plugin of pluginsPipelines) {
    if (typeof plugin.onBuildEnd === 'function') {
      await plugin.onBuildEnd();
    }
  }

  markPhase('manifest+platform');
  markPhase('tail');
  if (profileEnabled()) {
    for (const [name, ms] of phaseMarks) {
      console.error(`  phase ${name.padEnd(30)} ${ms.toFixed(0).padStart(6)}ms`);
    }
    console.error(`  TOTAL ${(Date.now() - buildStarted).toFixed(0)}ms`);
  }
  console.error(`\nvesk build: done (${outDir})`);
  return { routeTree, apiTree, ssrRoutes, apiRoutes, manifest };
}

export { startProdServer } from '@vesk/adapter/src/prod-server';

// DevTools unified API surface — the shared, exportable connector both the
// adapter and CLI dev servers route their `/__vesk/*` panel through.
export {
  createDevApiRouter,
  DEFAULT_CAPABILITIES,
  DEFAULT_COMMAND_ALLOWLIST,
  CapabilityTable,
} from '@vesk/adapter/src/dev-api';
export type {
  DevApiRouterOptions,
  DevApiRouter,
  DevApiCapabilities,
  CapabilityName,
  DiagnosticFinding,
  DevPanelResponse,
  RebuildResult,
  CommandResult,
} from '@vesk/adapter/src/dev-api';
