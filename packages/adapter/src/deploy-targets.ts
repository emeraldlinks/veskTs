import { mkdirSync, readFileSync, writeFileSync, existsSync, rmSync, cpSync, readdirSync, statSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { resolveComponentName } from '@vesk/compiler/src/server-codegen';
import { hasBuiltGlobalCss, resolveCssUrls } from '@vesk/adapter/src/css';
import * as esbuild from '@vesk/adapter/src/esbuild-fallback';
import type { ApiRouteNode, Manifest, SsgRouteResult } from '@vesk/adapter/src/types';

export interface DeployTargetOptions {
  outDir: string;
  appDir: string;
  publicDir: string;
  target: 'static' | 'php';
  basePath?: string;
  trailingSlash?: 'always' | 'never' | 'ignore';
  php?: { minimumVersion?: string; database?: 'mysql' | 'mariadb'; documentRoot?: string; healthPath?: string };
  static?: { spaFallback?: boolean };
  /** Pre-collected PHP middleware/event sources and baked runtime values. */
  phpRuntime?: {
    middleware?: { file: string; source: string };
    routeMiddleware?: Record<string, Array<{ file: string; source: string }>>;
    events?: { file: string; source: string };
    security?: Record<string, string>;
    pluginLocals?: Record<string, unknown>;
    pluginHeaders?: Record<string, string>;
    /** Plugin-provided PHP import map for API compilation. */
    modules?: Record<string, { default?: string; named?: Record<string, string>; namespace?: Record<string, string> }>;
    /** Deployment-relative files emitted by PHP plugins. */
    files?: Record<string, string>;
    /** Deployment-relative PHP files loaded before request dispatch. */
    extensions?: string[];
  };
}

interface RouteManifestEntry {
  path: string;
  file: string;
  kind: 'page' | 'api' | 'asset';
  dynamic: boolean;
}

export interface PhpPageRoute {
  routePath: string;
  pageFile: string;
  /** Layout files ordered root → leaf. */
  layoutFiles: string[];
  /** Route-local middleware sources (the root chain is applied globally). */
  middleware?: Array<{ file: string; source: string }>;
  /** Stable server-action ids defined by the page. */
  actionIds?: string[];
}

function normBasePath(basePath: string | undefined): string {
  if (!basePath || basePath === '/') return '';
  return basePath.endsWith('/') ? basePath.slice(0, -1) : basePath;
}

function ensureDir(path: string): void {
  mkdirSync(path, { recursive: true });
}

function cleanDir(path: string): void {
  rmSync(path, { recursive: true, force: true });
  mkdirSync(path, { recursive: true });
}

function writeText(path: string, content: string): void {
  ensureDir(dirname(path));
  writeFileSync(path, content, 'utf-8');
}

function copyDir(src: string, dest: string): void {
  if (!existsSync(src)) return;
  ensureDir(dest);
  for (const entry of readdirSync(src)) {
    const s = join(src, entry);
    const d = join(dest, entry);
    const st = statSync(s);
    if (st.isDirectory()) copyDir(s, d);
    else { ensureDir(dirname(d)); cpSync(s, d); }
  }
}

function prefixRootRelativeUrls(html: string, basePath: string): string {
  if (!basePath) return html;
  const attrs = ['href=', 'src=', 'action=', 'content='];
  let out = '';
  let i = 0;
  while (i < html.length) {
    let matched = false;
    for (const attr of attrs) {
      if (html.startsWith(attr, i)) {
        const quote = html[i + attr.length];
        if (quote === '"' || quote === "'") {
          const valueStart = i + attr.length + 1;
          const valueEnd = html.indexOf(quote, valueStart);
          if (valueEnd !== -1) {
            const value = html.slice(valueStart, valueEnd);
            const shouldPrefix = value.startsWith('/') && !value.startsWith('//') && !value.startsWith(basePath + '/') && value !== basePath;
            out += attr + quote + (shouldPrefix ? (basePath + value) : value) + quote;
            i = valueEnd + 1;
            matched = true;
            break;
          }
        }
      }
    }
    if (!matched) {
      out += html[i];
      i += 1;
    }
  }
  return out;
}

function rewriteVeskAssetUrls(text: string, basePath: string): string {
  let next = text.split('/_vesk/static/').join(`${basePath}/assets/`);
  next = next.split('/_vesk/runtime.js').join(`${basePath}/assets/client.js`);
  return next;
}

function rewriteAssetRefsInDir(dir: string, basePath: string): void {
  if (!existsSync(dir)) return;
  for (const file of listFiles(dir)) {
    if (!file.endsWith('.js') && !file.endsWith('.mjs') && !file.endsWith('.css') && !file.endsWith('.html')) continue;
    const src = readFileSync(file, 'utf-8');
    if (!src.includes('/_vesk/')) continue;
    const next = rewriteVeskAssetUrls(src, basePath);
    if (next !== src) writeFileSync(file, next, 'utf-8');
  }
}

function listFiles(root: string): string[] {
  if (!existsSync(root)) return [];
  const out: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      const st = statSync(full);
      if (st.isDirectory()) walk(full);
      else out.push(full);
    }
  };
  walk(root);
  return out;
}

function trimSlashes(value: string): string {
  let start = 0;
  let end = value.length;
  while (start < end && value.charCodeAt(start) === 47) start++;
  while (end > start && value.charCodeAt(end - 1) === 47) end--;
  return value.slice(start, end);
}

function routeToStaticHtmlPath(routePath: string): string {
  if (routePath === '/') return 'index.html';
  const clean = trimSlashes(routePath);
  return join(clean, 'index.html');
}

function escapePhpString(value: string): string {
  let out = '';
  for (let i = 0; i < value.length; i++) {
    const ch = value[i]!;
    if (ch === '\\') out += '\\\\';
    else if (ch === "'") out += "\\'";
    else out += ch;
  }
  return out;
}

export function emitStaticTarget(
  buildOutDir: string,
  manifest: Manifest,
  opts: DeployTargetOptions,
  prerenderedRoutes: SsgRouteResult[],
): string {
  const distDir = resolve(opts.outDir);
  cleanDir(distDir);
  for (const [rel, content] of Object.entries(opts.phpRuntime?.files || {})) {
    const target = resolve(distDir, rel);
    const prefix = distDir.endsWith('/') ? distDir : distDir + '/';
    if (!target.startsWith(prefix)) throw new Error(`vesk build: PHP plugin file escapes deploy dir: ${rel}`);
    writeText(target, content);
  }

  const basePath = normBasePath(opts.basePath);
  const assetPrefix = `${basePath}/assets`;
  const staticSrc = resolve(buildOutDir, 'static');
  copyDir(staticSrc, resolve(distDir, 'assets'));
  // keep public files also at root for conventional hosting
  copyDir(resolve(staticSrc, 'public'), distDir);
  copyDir(opts.publicDir, distDir);

  // Compatibility for baked client/runtime URLs (/_vesk/static/*, /_vesk/runtime.js).
  copyDir(staticSrc, resolve(distDir, '_vesk', 'static'));
  const runtimeSrc = resolve(staticSrc, 'client.js');
  if (existsSync(runtimeSrc)) writeText(resolve(distDir, '_vesk', 'runtime.js'), readFileSync(runtimeSrc, 'utf-8'));
  rewriteAssetRefsInDir(resolve(distDir, 'assets'), basePath);
  rewriteAssetRefsInDir(resolve(distDir, '_vesk', 'static'), basePath);

  const rewrittenPages: string[] = [];
  for (const route of prerenderedRoutes) {
    const src = resolve(buildOutDir, trimSlashes(route.html));
    const srcAlt = existsSync(src) ? src : route.html;
    if (!existsSync(srcAlt)) continue;
    let html = readFileSync(srcAlt, 'utf-8');
    html = rewriteVeskAssetUrls(html, basePath);
    html = prefixRootRelativeUrls(html, basePath);
    const outFile = resolve(distDir, routeToStaticHtmlPath(route.path));
    writeText(outFile, html);
    rewrittenPages.push(route.path);
  }

  // SPA fallback is index.html by default; can be disabled via deployment.static.spaFallback=false.
  const fallback = opts.static?.spaFallback === false ? null : '/index.html';
  const notFound = prerenderedRoutes.find((r) => r.path === '/404');
  if (notFound) {
    const src404 = existsSync(notFound.html) ? notFound.html : resolve(buildOutDir, trimSlashes(notFound.html));
    if (existsSync(src404)) {
      let html404 = readFileSync(src404, 'utf-8');
      html404 = rewriteVeskAssetUrls(html404, basePath);
      html404 = prefixRootRelativeUrls(html404, basePath);
      writeText(resolve(distDir, '404.html'), html404);
    }
  }

  const routeMap: RouteManifestEntry[] = manifest.routes.map((r) => ({
    path: r.path,
    file: r.type === 'api' ? r.function : (r.path === '/' ? '/index.html' : `${r.path}/index.html`),
    kind: r.type === 'api' ? 'api' : 'page',
    dynamic: r.path.includes(':') || r.path.includes('*'),
  }));

  writeText(resolve(distDir, 'vesk-static-manifest.json'), JSON.stringify({
    version: 1,
    target: 'static',
    basePath: basePath || '/',
    trailingSlash: opts.trailingSlash || 'ignore',
    routes: routeMap,
    prerendered: rewrittenPages,
    assets: manifest.assets || null,
  }, null, 2));

  const htaccessLines = [
    'Options -MultiViews',
    'RewriteEngine On',
    basePath ? `RewriteBase ${basePath}/` : 'RewriteBase /',
    'RewriteCond %{REQUEST_FILENAME} -f [OR]',
    'RewriteCond %{REQUEST_FILENAME} -d',
    'RewriteRule ^ - [L]',
  ];
  if (opts.static?.spaFallback !== false) htaccessLines.push('RewriteRule ^ index.html [L]');
  htaccessLines.push('');
  writeText(resolve(distDir, '.htaccess'), htaccessLines.join('\n'));

  if (opts.static?.spaFallback !== false) {
    const prefix = basePath || '';
    writeText(resolve(distDir, '_redirects'), `${prefix}/* ${prefix}/index.html 200\n`);
  } else {
    writeText(resolve(distDir, '_redirects'), '');
  }
  writeText(resolve(distDir, 'nginx.conf.example'), [
    'server {',
    '  # Example only; adapt to your host.',
    `  location ${basePath || '/'} {`,
    `    try_files $uri $uri/ ${basePath || ''}/index.html;`,
    '  }',
    '}',
    '',
  ].join('\n'));
  writeText(resolve(distDir, 'robots.txt'), existsSync(resolve(opts.publicDir, 'robots.txt')) ? readFileSync(resolve(opts.publicDir, 'robots.txt'), 'utf-8') : 'User-agent: *\nAllow: /\n');
  writeText(resolve(distDir, 'README-DEPLOY.txt'), [
    'Vesk static deployment',
    '',
    'Upload the contents of this folder to any static host or public_html.',
    'No Node.js or PHP runtime is required.',
    '',
    `Base path: ${basePath || '/'}`,
    `Prerendered routes: ${rewrittenPages.length}`,
    'Dynamic routes are only included when they were prerendered at build time.',
    '',
  ].join('\n'));

  return distDir;
}

function phpNameSafe(value: string): string {
  let out = '';
  for (let i = 0; i < value.length; i++) {
    const ch = value[i]!;
    const code = ch.charCodeAt(0);
    const isAlphaNum = (code >= 48 && code <= 57) || (code >= 65 && code <= 90) || (code >= 97 && code <= 122) || ch === '_';
    out += isAlphaNum ? ch : '_';
  }
  return out || 'param';
}

function phpRouteSegments(routePath: string): Array<{ kind: string; value: string }> {
  const parts = routePath.split('/').filter(Boolean);
  return parts.map((p) => {
    if (p.startsWith('*')) return { kind: 'wildcard', value: phpNameSafe(p.slice(1)) };
    if (p.startsWith(':')) return { kind: 'param', value: phpNameSafe(p.slice(1)) };
    return { kind: 'static', value: p };
  });
}

/** Append the source position of a PhpCompileError so build warnings are actionable. */
function phpErrDetail(err: unknown): string {
  const e = err as { message?: unknown; file?: unknown; line?: unknown; column?: unknown };
  const msg = typeof e?.message === 'string' ? e.message : String(err);
  if (e && typeof e.file === 'string' && e.file !== '') {
    const line = typeof e.line === 'number' ? e.line : 0;
    const col = typeof e.column === 'number' ? e.column : 0;
    const where = line ? `${e.file}:${line}${col ? `:${col}` : ''}` : e.file;
    return `${msg} at ${where}`;
  }
  return msg;
}

export async function emitPhpTarget(
  buildOutDir: string,
  manifest: Manifest,
  opts: DeployTargetOptions,
  prerenderedRoutes: SsgRouteResult[],
  apiRouteNodes: ApiRouteNode[] = [],
  pageRoutes: PhpPageRoute[] = [],
): Promise<string> {
  const distDir = resolve(opts.outDir);
  cleanDir(distDir);
  for (const [rel, content] of Object.entries(opts.phpRuntime?.files || {})) {
    const target = resolve(distDir, rel);
    const prefix = distDir.endsWith('/') ? distDir : distDir + '/';
    if (!target.startsWith(prefix)) throw new Error(`vesk build: PHP plugin file escapes deploy dir: ${rel}`);
    writeText(target, content);
  }

  const basePath = normBasePath(opts.basePath);
  const minPhp = opts.php?.minimumVersion || '8.2';
  const db = opts.php?.database || 'mysql';

  // public assets: serve /assets/* and keep /_vesk/static/* compatibility.
  const publicDir = resolve(distDir, 'public');
  const builtStatic = resolve(buildOutDir, 'static');
  copyDir(builtStatic, resolve(publicDir, 'assets'));
  copyDir(resolve(builtStatic, 'public'), publicDir);
  copyDir(opts.publicDir, publicDir);
  copyDir(resolve(publicDir, 'assets'), resolve(publicDir, '_vesk', 'static'));

  // Stable alias for the hashed client bundle, matching the Node production
  // server's GET /_vesk/runtime.js. The hashed file is the runtime ES module.
  const clientFile = manifest.assets?.client?.file || '';
  const clientSource = clientFile ? resolve(publicDir, 'assets', clientFile) : '';
  if (clientSource && existsSync(clientSource)) {
    writeText(resolve(publicDir, '_vesk', 'runtime.js'), readFileSync(clientSource, 'utf-8'));
  }
  // Legacy handoff endpoint: production pages reference their own hashed
  // /assets/ssr-data/*.js, but tooling still probes the stable name.
  if (!existsSync(resolve(publicDir, 'ssr-data.js'))) {
    writeText(resolve(publicDir, 'ssr-data.js'), '// no ssr data\n');
  }

  // prerendered html served by PHP (keeps one runtime model)
  const prerenderedDir = resolve(distDir, 'vesk', 'prerendered');
  ensureDir(prerenderedDir);
  const prerendered: Array<{ path: string; file: string }> = [];
  for (const route of prerenderedRoutes) {
    const src = existsSync(route.html) ? route.html : resolve(buildOutDir, trimSlashes(route.html));
    if (!existsSync(src)) continue;
    let html = readFileSync(src, 'utf-8');
    html = rewriteVeskAssetUrls(html, basePath);
    html = prefixRootRelativeUrls(html, basePath);
    const clean = route.path === '/' ? 'index' : trimSlashes(route.path);
    const rel = clean === 'index' ? 'index.html' : clean + '.html';
    const out = resolve(prerenderedDir, rel);
    writeText(out, html);
    prerendered.push({ path: route.path, file: 'vesk/prerendered/' + rel.split('\\').join('/') });
  }

  // Custom not-found/error boundaries are rendered at build time for PHP.
  // Runtime values (URL, error text/stack) are token-substituted per request.
  const boundaries: Record<'not-found' | 'error', Array<{ prefix: string; file: string }>> = {
    'not-found': [],
    error: [],
  };
  const boundaryFiles = listFiles(opts.appDir).filter((file) => file.endsWith('/not-found.vsk') || file.endsWith('/error.vsk'));
  if (boundaryFiles.length > 0 && existsSync(resolve(buildOutDir, 'server', 'runtime.js'))) {
    try {
      const runtime = await import(pathToFileURL(resolve(buildOutDir, 'server', 'runtime.js')).href) as {
        renderFullPage: (source: string, component: string, props: Record<string, unknown>, registry: Map<string, Function>, options: Record<string, unknown>) => Promise<string>;
      };
      let buildConfig: Record<string, any> = {};
      try {
        buildConfig = JSON.parse(readFileSync(resolve(buildOutDir, 'config.json'), 'utf-8')) as Record<string, any>;
      } catch {}
      const assets = buildConfig.assets && typeof buildConfig.assets === 'object' ? buildConfig.assets as Record<string, any> : {};
      const pageCssUrls = resolveCssUrls({ enabled: hasBuiltGlobalCss(buildOutDir), outDir: buildOutDir });
      const renderOptions = {
        hydrate: true,
        cssUrls: pageCssUrls,
        clientScriptUrl: (assets.client && assets.client.url) || '/_vesk/static/client.js',
        clientScriptIntegrity: assets.client && assets.client.integrity,
        headExtra: buildConfig.headExtra,
      };
      for (const file of boundaryFiles) {
        const kind = file.endsWith('/error.vsk') ? 'error' : 'not-found';
        const dir = relative(opts.appDir, dirname(file)).split('\\').join('/');
        const prefix = dir ? `/${dir}` : '';
        const source = readFileSync(file, 'utf-8');
        const component = resolveComponentName(source) || (kind === 'error' ? 'Error' : 'NotFound');
        const props: Record<string, unknown> = kind === 'error'
          ? { statusCode: 500, error: '__VESK_BOUNDARY_ERROR__', stack: '__VESK_BOUNDARY_STACK__', url: '__VESK_BOUNDARY_URL__' }
          : { params: {}, url: '__VESK_BOUNDARY_URL__' };
        try {
          let html = await runtime.renderFullPage(source, component, props, new Map(), { ...renderOptions, sourcePath: file });
          html = prefixRootRelativeUrls(rewriteVeskAssetUrls(html, basePath), basePath);
          const rel = `vesk/prerendered/boundaries/${kind}/${dir ? dir + '/' : ''}index.html`;
          writeText(resolve(distDir, rel), html);
          boundaries[kind].push({ prefix, file: rel });
        } catch (err) {
          console.error(`vesk build: ${kind} boundary ${file} could not be prerendered (${(err as Error).message})`);
        }
      }
    } catch (err) {
      console.error(`vesk build: boundary prerender skipped (${(err as Error).message})`);
    }
  }

  // copy built server api functions as reference artifacts (Node-built) - not executed by PHP.
  const apiRefDir = resolve(distDir, 'vesk', 'node-api-reference');
  copyDir(resolve(buildOutDir, 'server', 'api'), apiRefDir);
  const nodeRuntime = resolve(buildOutDir, 'server', 'runtime.js');
  if (existsSync(nodeRuntime)) cpSync(nodeRuntime, resolve(distDir, 'vesk', 'runtime.js'));

  // Emit native PHP handlers for API routes. Each `api/route.ts` is compiled
  // to a handler that returns its config and a `handle($req, $params)` closure.
  const apiStubDir = resolve(distDir, 'vesk', 'api');
  ensureDir(apiStubDir);
  const apiCompileInputs: Array<{ routePath: string; filePath: string }> = [];
  // The caller may pass a flat list of route nodes that still carry their
  // original `.children` (build() collects exactly this shape). Walking it
  // as a tree would visit every non-root node twice — once as a child of its
  // parent and once as a top-level entry — which made the PHP compiler reject
  // valid apps with "routes ... both map to ..." duplicate-name errors.
  // Dedupe by file path so flat and tree inputs both yield each route once.
  const seenApiFiles = new Set<string>();
  const collectApiNodes = (nodes: ApiRouteNode[]): void => {
    for (const node of nodes) {
      if (node.filePath && !seenApiFiles.has(node.filePath)) {
        seenApiFiles.add(node.filePath);
        const mountPath = node.fullPath === '/' ? '/api' : `/api${node.fullPath}`;
        apiCompileInputs.push({ routePath: mountPath, filePath: node.filePath });
      }
      collectApiNodes(node.children || []);
    }
  };
  collectApiNodes(apiRouteNodes);
  const phpExtras = opts.phpRuntime;
  const pageSsrFiles = new Map<string, string>();
  const pageSsrMiddleware = new Map<string, string>();
  const pageActionFiles = new Map<string, string>();
  const ssrUnsupported: Array<{ routePath: string; filePath: string; message: string }> = [];
  const needsPhpApi = apiCompileInputs.length > 0 || pageRoutes.length > 0 || !!phpExtras?.middleware || !!phpExtras?.events
    || Object.keys(phpExtras?.routeMiddleware || {}).length > 0;
  if (needsPhpApi) {
    let phpApi: typeof import('@vesk/php-api');
    try {
      phpApi = await import('@vesk/php-api');
    } catch {
      throw new Error(
        'vesk build: --target php needs @vesk/php-api to compile API routes. ' +
        'Install it (or run `vesk build --target php` after `npm install`).',
      );
    }
    writeText(resolve(distDir, 'vesk', 'runtime', 'php-api.php'), phpApi.PHP_API_RUNTIME);
    if (apiCompileInputs.length > 0) {
      let compiled: ReturnType<typeof phpApi.compilePhpApi>;
      try {
        compiled = phpApi.compilePhpApi(apiCompileInputs, { modules: phpExtras?.modules });
      } catch (err) {
        throw new Error(`vesk build: PHP API compilation failed: ${(err as Error).message}`);
      }
      for (const handler of compiled.handlers) {
        writeText(resolve(apiStubDir, `${handler.name}.php`), handler.php);
        console.error(`vesk build: php-api → vesk/api/${handler.name}.php (${handler.routePath})`);
      }
      if (compiled.unsupported.length > 0) {
        writeText(resolve(distDir, 'vesk', 'php-unsupported.json'), JSON.stringify(compiled.unsupported, null, 2));
        const sidecarDir = resolve(distDir, 'vesk', 'node-api-reference');
        ensureDir(sidecarDir);
        writeText(resolve(sidecarDir, 'package.json'), '{"type":"module"}\n');
        writeText(resolve(sidecarDir, 'run.mjs'), phpNodeFallbackRunner());
        for (const item of compiled.unsupported) {
          const name = phpApi.phpHandlerName(item.routePath);
          writeText(resolve(apiStubDir, `${name}.php`), phpNodeFallbackHandler(name));
          console.error(`vesk build: php-api ⚠ ${item.routePath} needs Node fallback (${item.message} at ${item.filePath})`);
          const bundled = await bundleSidecarHandler(sidecarDir, name);
          console.error(`vesk build: php-api → vesk/api/${name}.php (node sidecar${bundled ? ', bundled' : ''})`);
        }
      }
    }
    // Middleware chains (root + route-local) compiled to PHP callables.
    if (phpExtras?.middleware) {
      const chain = phpApi.compilePhpMiddleware([phpExtras.middleware], { modules: phpExtras?.modules });
      if (chain) {
        writeText(resolve(distDir, 'vesk', 'middleware.php'), chain);
        console.error('vesk build: php-mw → vesk/middleware.php');
      }
    }
    for (const [handlerName, sources] of Object.entries(phpExtras?.routeMiddleware || {})) {
      const chain = phpApi.compilePhpMiddleware(sources, { modules: phpExtras?.modules });
      if (!chain) continue;
      writeText(resolve(distDir, 'vesk', 'middleware', `${handlerName}.php`), chain);
      console.error(`vesk build: php-mw → vesk/middleware/${handlerName}.php (route-local)`);
    }
    if (phpExtras?.events) {
      const events = phpApi.compilePhpEvents(phpExtras.events.file, phpExtras.events.source, { modules: phpExtras?.modules });
      if (events) {
        writeText(resolve(distDir, 'vesk', 'events.php'), events);
        console.error('vesk build: php-evt → vesk/events.php');
      }
    }

    if (pageRoutes.length > 0) {
      let buildConfig: Record<string, any> = {};
      try {
        buildConfig = JSON.parse(readFileSync(resolve(buildOutDir, 'config.json'), 'utf-8')) as Record<string, any>;
      } catch {}
      const assets = buildConfig.assets && typeof buildConfig.assets === 'object' ? buildConfig.assets as Record<string, any> : {};
      const pageCssUrls = resolveCssUrls({ enabled: hasBuiltGlobalCss(buildOutDir), outDir: buildOutDir });
      const clientScriptUrl = (assets.client && assets.client.url) || '/_vesk/static/client.js';
      const clientScriptIntegrity = assets.client && assets.client.integrity;
      const headExtra = typeof buildConfig.headExtra === 'string' ? buildConfig.headExtra : '';
      const usedNames = new Set<string>();
      for (const page of pageRoutes) {
        let name = phpApi.phpHandlerName(page.routePath);
        let suffix = 2;
        const base = name;
        while (usedNames.has(name)) name = `${base}_${suffix++}`;
        usedNames.add(name);
        if (page.middleware && page.middleware.length > 0) {
          try {
            const chain = phpApi.compilePhpMiddleware(page.middleware, { modules: phpExtras?.modules });
            if (chain) {
              const rel = `vesk/middleware/ssr_${name}.php`;
              writeText(resolve(distDir, rel), chain);
              pageSsrMiddleware.set(page.routePath, rel);
              console.error(`vesk build: php-mw → ${rel} (${page.routePath})`);
            }
          } catch (err) {
            console.error(`vesk build: php-mw ⚠ ${page.routePath} (${phpErrDetail(err)})`);
          }
        }
        try {
          const compiled = phpApi.compilePhpSsrPage({
            routePath: page.routePath,
            pageFile: page.pageFile,
            layoutFiles: page.layoutFiles,
            appDir: opts.appDir,
            name,
            cssUrls: pageCssUrls,
            headExtra,
            clientScriptUrl,
            clientScriptIntegrity,
          });
          const rel = `vesk/ssr/${name}.php`;
          writeText(resolve(distDir, rel), compiled.php);
          pageSsrFiles.set(page.routePath, rel);
          for (const actionId of page.actionIds || []) pageActionFiles.set(actionId, rel);
          console.error(`vesk build: php-ssr → ${rel} (${page.routePath})`);
        } catch (err) {
          const message = (err as Error).message;
          ssrUnsupported.push({ routePath: page.routePath, filePath: page.pageFile, message });
          console.error(`vesk build: php-ssr ⚠ ${page.routePath} (${phpErrDetail(err)})`);
        }
      }
      if (ssrUnsupported.length > 0) {
        writeText(resolve(distDir, 'vesk', 'php-ssr-unsupported.json'), JSON.stringify(ssrUnsupported, null, 2));
      }
    }
    if (pageActionFiles.size > 0) {
      writeText(resolve(distDir, 'vesk', 'actions.php'), `<?php
return ${phpArray(Object.fromEntries(pageActionFiles))};
`);
      console.error(`vesk build: php-action → vesk/actions.php (${pageActionFiles.size})`);
    }
  }

  const routeEntries = manifest.routes.map((r) => ({
    path: r.path,
    type: r.type,
    function: r.function,
    dynamic: r.path.includes(':') || r.path.includes('*'),
    segments: phpRouteSegments(r.path),
    ...(r.type === 'ssr' && pageSsrFiles.has(r.path) ? { phpSsr: pageSsrFiles.get(r.path)! } : {}),
    ...(r.type === 'ssr' && pageSsrMiddleware.has(r.path) ? { phpSsrMiddleware: pageSsrMiddleware.get(r.path)! } : {}),
  }));

  writeText(resolve(distDir, 'vesk', 'manifest.php'), `<?php
return ${phpArray(routeEntries)};
`);
  writeText(resolve(distDir, 'vesk', 'prerendered.php'), `<?php
return ${phpArray(prerendered)};
`);
  const healthPath = opts.php?.healthPath && opts.php.healthPath.startsWith('/') ? opts.php.healthPath : '/__vesk/health';
  writeText(resolve(distDir, 'vesk', 'config.php'), `<?php
return [
  'version' => 1,
  'target' => 'php',
  'basePath' => '${escapePhpString(basePath || '/')}',
  'minimumPhp' => '${escapePhpString(minPhp)}',
  'database' => '${escapePhpString(db)}',
  'trailingSlash' => '${escapePhpString(opts.trailingSlash || 'ignore')}',
  'healthPath' => '${escapePhpString(healthPath)}',
  'maxBodyBytes' => 1048576,
  'publicDir' => 'public',
  'storageDir' => 'storage',
  'appEnv' => getenv('VESK_APP_ENV') ?: 'production',
  'security' => ${phpArray(phpExtras?.security || {})},
  'pluginLocals' => ${phpArray(phpExtras?.pluginLocals || {})},
  'pluginHeaders' => ${phpArray(phpExtras?.pluginHeaders || {})},
  'hasMiddleware' => ${phpExtras?.middleware ? 'true' : 'false'},
  'hasEvents' => ${phpExtras?.events ? 'true' : 'false'},
  'extensions' => ${phpArray(phpExtras?.extensions || [])},
];
`);
  writeText(resolve(distDir, 'vesk', 'routes.php'), `<?php
return [
  'routes' => require __DIR__ . '/manifest.php',
  'prerendered' => require __DIR__ . '/prerendered.php',
  'boundaries' => ${phpArray(boundaries)},
];
`);
  writeText(resolve(distDir, '.user.ini'), `; Vesk reads php://input directly so repeated form fields survive.
enable_post_data_reading = 0
`);

  writeText(resolve(distDir, 'vesk', 'runtime', 'bootstrap.php'), phpRuntime());
  writeText(resolve(distDir, 'index.php'), `<?php
$bootstrap = __DIR__ . '/vesk/runtime/bootstrap.php';
if (!is_file($bootstrap)) {
  http_response_code(500);
  header('Content-Type: text/plain; charset=utf-8');
  echo 'Vesk PHP runtime is missing.';
  exit;
}
require $bootstrap;
$__veskCfg = require __DIR__ . '/vesk/config.php';
foreach (($__veskCfg['extensions'] ?? []) as $__veskExt) {
  if (!is_string($__veskExt) || $__veskExt === '') continue;
  $__veskFile = __DIR__ . '/' . ltrim($__veskExt, '/');
  if (is_file($__veskFile)) require_once $__veskFile;
}
vesk_handle_request(__DIR__);
`);

  writeText(resolve(distDir, '.htaccess'), [
    'Options -Indexes -MultiViews',
    '<IfModule mod_rewrite.c>',
    'RewriteEngine On',
    basePath ? `RewriteBase ${basePath}/` : 'RewriteBase /',
    '# Serve existing files from public/',
    'RewriteCond %{REQUEST_FILENAME} -f [OR]',
    'RewriteCond %{REQUEST_FILENAME} -d',
    'RewriteRule ^ - [L]',
    `RewriteCond %{DOCUMENT_ROOT}${basePath}/public/$1 -f`,
    'RewriteRule ^(.+)$ public/$1 [L]',
    '# Front controller',
    'RewriteRule ^ index.php [L]',
    '</IfModule>',
    '<FilesMatch "^(\\.env|.*\\.php\\.inc)$">',
    '  Require all denied',
    '</FilesMatch>',
    '<FilesMatch "(?i)\\.(sqlite|sqlite3|db)$">',
    '  Require all denied',
    '</FilesMatch>',
    '<IfModule mod_headers.c>',
    '  Header always set X-Content-Type-Options "nosniff"',
    '  Header always set X-Frame-Options "SAMEORIGIN"',
    '  Header always set Referrer-Policy "strict-origin-when-cross-origin"',
    '  # Content-hashed JS/CSS is immutable; unhashed assets must revalidate so a',
    '  # deploy that changes them is picked up instead of served stale from cache.',
    '  <FilesMatch "\\.(js|css)$">',
    '    Header set Cache-Control "public, max-age=0, must-revalidate"',
    '  </FilesMatch>',
    '  <FilesMatch "\\.[0-9a-f]{10}\\.(js|css)$">',
    '    Header set Cache-Control "public, max-age=31536000, immutable"',
    '  </FilesMatch>',
    '</IfModule>',
    '',
  ].join('\n'));

  writeText(resolve(distDir, 'public', '.htaccess'), [
    'Options -Indexes',
    '<IfModule mod_php.c>',
    '  php_flag engine off',
    '</IfModule>',
    '',
  ].join('\n'));

  // storage
  ensureDir(resolve(distDir, 'storage', 'cache'));
  ensureDir(resolve(distDir, 'storage', 'logs'));
  ensureDir(resolve(distDir, 'storage', 'uploads'));
  writeText(resolve(distDir, 'storage', '.htaccess'), "Require all denied\n");
  writeText(resolve(distDir, 'vesk', '.htaccess'), "Require all denied\n");

  writeText(resolve(distDir, '.env.example'), [
    'VESK_APP_ENV=production',
    'VESK_APP_DEBUG=false',
    'VESK_BASE_PATH=' + (basePath || '/'),
    'DB_DRIVER=mysql',
    'DATABASE_URL=mysql://vesk:vesk@127.0.0.1:3306/vesk',
    '# Legacy database aliases (prefer DATABASE_URL):',
    'VESK_DB_DSN=mysql:host=127.0.0.1;dbname=vesk;charset=utf8mb4',
    'VESK_DB_USER=',
    'VESK_DB_PASS=',
    'VESK_SESSION_NAME=vesk_session',
    'VESK_TRUST_PROXY=false',
    '',
  ].join('\n'));

  writeText(resolve(distDir, 'README-DEPLOY-PHP.txt'), phpReadme(minPhp, basePath || '/'));
  writeText(resolve(distDir, 'vesk', 'compatibility.json'), JSON.stringify(phpCompatibility(manifest), null, 2));
  const apiRouteEntries = routeEntries.filter((r) => r.type === 'api');
  const nodeApiRefFiles = listFiles(apiRefDir);
  writeText(resolve(distDir, 'vesk', 'deploy-report.json'), JSON.stringify({
    target: 'php',
    generatedAt: new Date().toISOString(),
    minPhp,
    basePath: basePath || '/',
    prerendered: prerendered.length,
    routes: routeEntries.length,
    apiRouteCount: apiRouteEntries.length,
    ssrRouteCount: routeEntries.filter((r) => r.type === 'ssr').length,
    apiRoutes: apiRouteEntries.map((r) => ({ path: r.path, function: r.function, nodeApiReference: nodeApiRefFiles.length > 0 })),
    supported: {
      staticPages: true,
      phpApiHandlers: true,
      ssrNode: false,
      ssrPhpPrerendered: true,
    },
    notes: [
      'PHP target serves prerendered/static Vesk pages and provides a PHP runtime for routing, headers, cookies, sessions, uploads and JSON/form APIs.',
      'Arbitrary TypeScript server modules are not auto-translated to PHP. Node-generated API handlers are included as reference artifacts under vesk/node-api-reference.',
      'For dynamic SSR pages, pre-render (SSG) or use Node/Edge target where full TS server runtime is required.',
    ],
  }, null, 2));

  return distDir;
}

function phpArray(value: unknown): string {
  if (value === null) return 'null';
  if (typeof value === 'string') return `'${escapePhpString(value)}'`;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return '[' + value.map(phpArray).join(', ') + ']';
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>);
    return '[' + entries.map(([k, v]) => `'${escapePhpString(k)}' => ${phpArray(v)}`).join(', ') + ']';
  }
  return 'null';
}

function phpCompatibility(manifest: Manifest): Record<string, unknown> {
  const ssr = manifest.routes.filter((r) => r.type === 'ssr');
  const api = manifest.routes.filter((r) => r.type === 'api');
  const dynamicSsr = ssr.filter((r) => r.path.includes(':') || r.path.includes('*'));
  return {
    target: 'php',
    supported: {
      prerenderedSsrPages: true,
      staticAssets: true,
      requestParsing: true,
      cookies: true,
      sessions: true,
      jsonResponses: true,
      formData: true,
      fileUploads: true,
      pdoMysql: true,
      headRequests: true,
      methodRouting: true,
      corsPreflight: 'app/handler dependent',
    },
    unsupported: {
      arbitraryNodeTsServerModules: 'not auto-translated; use Node/Edge target or PHP-native handlers',
      dynamicSsrWithoutPrerender: dynamicSsr.map((r) => r.path),
      nodeOnlyApis: ['filesystem-bound Node APIs', 'native Node addons', 'TCP-only drivers on socketless edge/PHP runtime'],
    },
    routes: { ssr: ssr.map((r) => r.path), api: api.map((r) => r.path) },
  };
}

function phpNodeFallbackRunner(): string {
  return [
    "import { pathToFileURL } from 'node:url';",
    "import { Buffer } from 'node:buffer';",
    '',
    "let input = '';",
    'for await (const chunk of process.stdin) input += chunk;',
    "const job = JSON.parse(input || '{}');",
    'const mod = await import(pathToFileURL(String(job.handler)).href);',
    'const method = String(job.method || "GET").toUpperCase();',
    'const init = { method, headers: job.headers || {} };',
    'if (method !== "GET" && method !== "HEAD") init.body = Buffer.from(String(job.body || ""), "base64");',
    'const request = new Request(String(job.url || "http://localhost/"), init);',
    'const fn = mod[method] || mod.default || mod.GET;',
    'try {',
    '  if (typeof fn !== "function") {',
    '    process.stdout.write(JSON.stringify({ status: 405, headers: { allow: Object.keys(mod).join(", ") }, body: "" }));',
    '  } else {',
    '    const result = await fn(request);',
    '    const response = result instanceof Response ? result : new Response(JSON.stringify(result), { headers: { "content-type": "application/json" } });',
    '    const buffer = Buffer.from(await response.arrayBuffer());',
    '    const headers = {};',
    '    response.headers.forEach((value, key) => { headers[key] = value; });',
    '    process.stdout.write(JSON.stringify({ status: response.status, headers, body: buffer.toString("base64") }));',
    '  }',
    '} catch (error) {',
    '  process.stdout.write(JSON.stringify({ status: 500, headers: { "content-type": "application/json" }, body: Buffer.from(JSON.stringify({ error: "Internal Server Error" })).toString("base64") }));',
    '}',
    '',
  ].join('\n');
}

const SIDECAR_EXTERNALS = [
  'fs',
  'path',
  'module',
  'async_hooks',
  ...builtinModules,
  ...builtinModules.map(name => `node:${name}`),
  '../runtime.js',
];

/**
 * Bundle a Node-fallback handler with its JS-only dependencies so the PHP
 * deployment stays self-contained. The server build intentionally leaves bare
 * imports external for `vesk start`; without this pass a copied handler such as
 * `/api/qr` still imports `vesk-qr` from a `node_modules` directory that is not
 * part of the deploy archive.
 */
async function bundleSidecarHandler(sidecarDir: string, name: string): Promise<boolean> {
  const entry = resolve(sidecarDir, `${name}.js`);
  if (!existsSync(entry)) return false;
  const outfile = resolve(sidecarDir, `.${name}.bundle.js`);
  try {
    await esbuild.build({
      entryPoints: [entry],
      bundle: true,
      platform: 'node',
      format: 'esm',
      target: ['es2022'],
      outfile,
      external: SIDECAR_EXTERNALS,
      treeShaking: true,
      logLevel: 'silent',
    });
    cpSync(outfile, entry);
    return true;
  } catch (err) {
    console.error(`vesk build: node sidecar bundling failed for ${name}: ${(err as Error).message}`);
    return false;
  } finally {
    rmSync(outfile, { force: true });
  }
}

function phpNodeFallbackHandler(name: string): string {
  const file = escapePhpString(`${name}.js`);
  return `<?php
declare(strict_types=1);
// @vesk-generated Node sidecar fallback — the route imports JS-only modules.

return [
  'config' => [],
  'methods' => [],
  'handle' => static function (\\Vesk\\Rt\\VeskRequest $req, array $params) {
    $base = dirname(__DIR__) . '/node-api-reference';
    $runner = $base . '/run.mjs';
    $handler = $base . '/${file}';
    if (!is_file($runner) || !is_file($handler)) {
      return \\Vesk\\Rt\\VeskResponse::json(['error' => 'Node fallback is not deployed'], ['status' => 501]);
    }
    $headers = [];
    foreach ($req->headers as $key => $value) {
      $headers[(string)$key] = is_array($value) ? implode(', ', array_map('strval', $value)) : (string)$value;
    }
    $payload = json_encode([
      'handler' => $handler,
      'method' => $req->method,
      'url' => $req->url,
      'headers' => $headers,
      'body' => base64_encode($req->text()),
    ]);
    $node = getenv('VESK_NODE_BIN') ?: 'node';
    $process = @proc_open([$node, $runner], [0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes);
    if (!is_resource($process)) {
      return \\Vesk\\Rt\\VeskResponse::json(['error' => 'Unable to start Node fallback'], ['status' => 501]);
    }
    fwrite($pipes[0], (string)$payload);
    fclose($pipes[0]);
    $out = stream_get_contents($pipes[1]);
    fclose($pipes[1]);
    $err = stream_get_contents($pipes[2]);
    fclose($pipes[2]);
    proc_close($process);
    $data = json_decode((string)$out, true);
    if (!is_array($data)) {
      return \\Vesk\\Rt\\VeskResponse::json(['error' => 'Node fallback failed', 'detail' => trim((string)($err ?: $out))], ['status' => 502]);
    }
    $responseHeaders = is_array($data['headers'] ?? null) ? $data['headers'] : [];
    return \\Vesk\\Rt\\VeskResponse::make(base64_decode((string)($data['body'] ?? '')), [
      'status' => (int)($data['status'] ?? 200),
      'headers' => $responseHeaders,
    ]);
  },
];
`;
}

function phpReadme(minPhp: string, basePath: string): string {
  return `Vesk PHP deployment

Requirements
- PHP ${minPhp}+ (PHP-FPM/Apache/LiteSpeed)
- ext-json, ext-mbstring recommended
- ext-pdo_mysql / ext-pdo for MySQL/MariaDB (optional)
- Node.js 18+ only when the build reports 'node sidecar' API routes
- Apache mod_rewrite or equivalent rewrites

Install (cPanel / shared hosting, no SSH required)
1. Build locally: npx vesk build --target php
2. Zip the dist folder contents (or use: npx vesk deploy --target php --zip)
3. Upload the zip in cPanel File Manager.
4. Extract into public_html (or your domain document root).
5. Copy .env.example to .env and set values if needed.
6. Visit your domain.

Notes
- public/ contains static assets. index.php is the front controller.
- vesk/ and storage/ must not be publicly writable/exposed beyond what .htaccess allows.
- If your host ignores .htaccess, configure equivalent rewrites so non-file requests go to index.php.
- .env.example uses DATABASE_URL, optionally DB_DRIVER; legacy VESK_DB_DSN and VESK_DB_USER/VESK_DB_PASS remain supported.
- SQLite stored inside dist/ is recreated on rebuild. Use DATABASE_URL=sqlite:/absolute/path outside dist/ for live data, or back up and restore it.
- Dynamic SSR pages must be prerendered at build time for PHP hosting. Most API routes compile to native PHP. Routes that import JS-only packages are bundled into vesk/node-api-reference and run through Node per request; set VESK_NODE_BIN if 'node' is not on PATH.
- For full server runtime support use: npx vesk build --target node

Validation
Run locally: php vesk/runtime/bootstrap.php --check ${basePath}
`;
}

function phpRuntime(): string {
  return `<?php
declare(strict_types=1);

function vesk_cfg(string $root): array {
  $cfg = require $root . '/vesk/config.php';
  if (!is_array($cfg)) $cfg = [];
  return $cfg;
}

function vesk_env(string $root, string $key, ?string $default = null): ?string {
  static $loaded = false;
  static $env = [];
  if (!$loaded) {
    $loaded = true;
    $file = $root . '/.env';
    if (is_file($file) && is_readable($file)) {
      $lines = file($file, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) ?: [];
      foreach ($lines as $line) {
        $line = trim($line);
        if ($line === '' || str_starts_with($line, '#')) continue;
        $pos = strpos($line, '=');
        if ($pos === false) continue;
        $k = trim(substr($line, 0, $pos));
        $v = trim(substr($line, $pos + 1));
        if (strlen($v) >= 2) {
          $first = $v[0];
          $last = $v[strlen($v) - 1];
          if (($first === '"' && $last === '"') || ($first === "'" && $last === "'")) $v = substr($v, 1, -1);
        }
        $env[$k] = $v;
      }
    }
  }
  if (array_key_exists($key, $env)) return $env[$key];
  $v = getenv($key);
  if ($v !== false) return (string)$v;
  return $default;
}

function vesk_headers_lower(): array {
  $out = [];
  foreach ($_SERVER as $k => $v) {
    if (str_starts_with($k, 'HTTP_')) {
      $name = strtolower(str_replace('_', '-', substr($k, 5)));
      $out[$name] = is_array($v) ? implode(',', $v) : (string)$v;
    }
  }
  if (isset($_SERVER['CONTENT_TYPE'])) $out['content-type'] = (string)$_SERVER['CONTENT_TYPE'];
  if (isset($_SERVER['CONTENT_LENGTH'])) $out['content-length'] = (string)$_SERVER['CONTENT_LENGTH'];
  return $out;
}

function vesk_base_path(array $cfg): string {
  $bp = (string)($cfg['basePath'] ?? '/');
  if ($bp === '' || $bp === '/') return '';
  return '/' . trim($bp, '/');
}

function vesk_request_path(array $cfg): string {
  $uri = (string)($_SERVER['REQUEST_URI'] ?? '/');
  $q = strpos($uri, '?');
  $path = $q === false ? $uri : substr($uri, 0, $q);
  $path = '/' . ltrim($path, '/');
  $base = vesk_base_path($cfg);
  if ($base !== '' && str_starts_with($path, $base)) {
    $path = substr($path, strlen($base));
    if ($path === '' || $path === false) $path = '/';
  }
  $path = rawurldecode($path);
  $path = vesk_collapse_slashes($path);
  if ($path !== '/' && str_ends_with($path, '/')) $path = rtrim($path, '/');
  return $path === '' ? '/' : $path;
}

function vesk_json(array $data, int $status = 200, array $headers = []): void {
  http_response_code($status);
  header('Content-Type: application/json; charset=utf-8');
  foreach ($headers as $k => $v) header($k . ': ' . $v);
  echo json_encode($data, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
}

function vesk_html(string $html, int $status = 200, array $headers = []): void {
  http_response_code($status);
  header('Content-Type: text/html; charset=utf-8');
  foreach ($headers as $k => $v) header($k . ': ' . $v);
  echo $html;
}

function vesk_send_file(string $file, array $headers = []): void {
  $ext = strtolower(pathinfo($file, PATHINFO_EXTENSION));
  $mime = [
    'html' => 'text/html; charset=utf-8', 'css' => 'text/css; charset=utf-8', 'js' => 'application/javascript; charset=utf-8',
    'mjs' => 'application/javascript; charset=utf-8', 'json' => 'application/json; charset=utf-8', 'svg' => 'image/svg+xml',
    'png' => 'image/png', 'jpg' => 'image/jpeg', 'jpeg' => 'image/jpeg', 'gif' => 'image/gif', 'webp' => 'image/webp',
    'ico' => 'image/x-icon', 'txt' => 'text/plain; charset=utf-8', 'woff' => 'font/woff', 'woff2' => 'font/woff2',
    'wasm' => 'application/wasm', 'map' => 'application/json',
  ][$ext] ?? 'application/octet-stream';
  header('Content-Type: ' . $mime);
  header('Content-Length: ' . (string)filesize($file));
  foreach ($headers as $k => $v) header($k . ': ' . $v);
  readfile($file);
}

function vesk_collapse_slashes(string $path): string {
  $out = '';
  $prevSlash = false;
  $len = strlen($path);
  for ($i = 0; $i < $len; $i++) {
    $ch = $path[$i];
    if ($ch === '/') {
      if (!$prevSlash) $out .= '/';
      $prevSlash = true;
    } else {
      $out .= $ch;
      $prevSlash = false;
    }
  }
  return $out === '' ? '/' : $out;
}

function vesk_safe_name(string $value): string {
  $out = '';
  $len = strlen($value);
  for ($i = 0; $i < $len; $i++) {
    $ch = $value[$i];
    $ord = ord($ch);
    $alnum = ($ord >= 48 && $ord <= 57) || ($ord >= 65 && $ord <= 90) || ($ord >= 97 && $ord <= 122);
    $out .= ($alnum || $ch === '_' || $ch === '-') ? $ch : '_';
  }
  return $out;
}

function vesk_match_route(array $route, string $path): ?array {
  $segments = is_array($route['segments'] ?? null) ? $route['segments'] : [];
  $trimmed = trim($path, '/');
  $pathParts = $trimmed === '' ? [] : explode('/', $trimmed);
  $params = [];
  $i = 0;
  foreach ($segments as $segment) {
    if (!is_array($segment)) return null;
    $kind = (string)($segment['kind'] ?? 'static');
    $value = (string)($segment['value'] ?? '');
    if ($kind === 'wildcard') {
      $rest = implode('/', array_slice($pathParts, $i));
      if ($rest === '') return null;
      $params[$value] = $rest;
      return $params;
    }
    if (!array_key_exists($i, $pathParts)) return null;
    if ($kind === 'param') {
      $params[$value] = $pathParts[$i];
    } elseif ($pathParts[$i] !== $value) {
      return null;
    }
    $i += 1;
  }
  return count($pathParts) === $i ? $params : null;
}

function vesk_load_routes(string $root): array {
  $data = require $root . '/vesk/routes.php';
  return is_array($data) ? $data : ['routes' => [], 'prerendered' => []];
}

function vesk_parse_body(array $headers): array {
  $ct = strtolower((string)($headers['content-type'] ?? ''));
  $method = strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET'));
  $raw = file_get_contents('php://input') ?: '';
  $json = null;
  $form = $_POST;
  if (str_contains($ct, 'application/json')) {
    $decoded = json_decode($raw, true);
    if (is_array($decoded)) $json = $decoded;
  } elseif (str_contains($ct, 'application/x-www-form-urlencoded')) {
    parse_str($raw, $parsed);
    if (is_array($parsed)) $form = $parsed;
  }
  return ['raw' => $raw, 'json' => $json, 'form' => $form, 'files' => $_FILES];
}

function vesk_session_start_safe(array $cfg): void {
  if (session_status() === PHP_SESSION_ACTIVE) return;
  $name = (string)($cfg['sessionName'] ?? 'vesk_session');
  session_name($name);
  $secure = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off');
  session_set_cookie_params([
    'lifetime' => 0,
    'path' => '/',
    'httponly' => true,
    'secure' => $secure,
    'samesite' => 'Lax',
  ]);
  @session_start();
}

function vesk_csrf_token(array $cfg): string {
  vesk_session_start_safe($cfg);
  if (empty($_SESSION['_vesk_csrf'])) $_SESSION['_vesk_csrf'] = bin2hex(random_bytes(16));
  return (string)$_SESSION['_vesk_csrf'];
}

function vesk_csrf_check(array $cfg, array $headers): bool {
  $method = strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET'));
  if (in_array($method, ['GET', 'HEAD', 'OPTIONS'], true)) return true;
  $origin = (string)($headers['origin'] ?? '');
  if ($origin === '') return true;
  $originHost = parse_url($origin, PHP_URL_HOST) ?: '';
  $requestHost = explode(':', (string)($_SERVER['HTTP_HOST'] ?? ''))[0];
  if ($originHost !== '' && $requestHost !== '' && strcasecmp((string)$originHost, $requestHost) === 0) return true;
  $token = (string)($headers['x-vesk-csrf'] ?? ($_POST['_csrf'] ?? ''));
  $session = (string)($_SESSION['_vesk_csrf'] ?? '');
  return $token !== '' && $session !== '' && hash_equals($session, $token);
}

function vesk_database_url(array $cfg): string {
  $root = (string)($cfg['_root'] ?? '');
  $url = (string)(vesk_env($root, 'DATABASE_URL', '') ?? '');
  if ($url !== '') return $url;
  return (string)(vesk_env($root, 'VESK_DB_DSN', '') ?? '');
}

function vesk_url_credentials(string $url): array {
  if (!str_contains($url, '://')) return ['', ''];
  $parts = parse_url($url);
  if ($parts === false) return ['', ''];
  $user = isset($parts['user']) ? rawurldecode((string)$parts['user']) : '';
  $pass = isset($parts['pass']) ? rawurldecode((string)$parts['pass']) : '';
  return [$user, $pass];
}

function vesk_database_dsn(string $url, array $cfg): string {
  $lower = strtolower($url);
  if (str_starts_with($lower, 'sqlite:')) {
    $path = substr($url, 7);
    if (str_starts_with($path, '///')) $path = substr($path, 2);
    elseif (str_starts_with($path, '//')) $path = substr($path, 2);
    if ($path === '' || $path === ':memory:') return 'sqlite:' . ($path === '' ? 'database.sqlite' : $path);
    $root = (string)($cfg['_root'] ?? '');
    $absolute = str_starts_with($path, '/') || str_starts_with($path, '\\\\')
      || (strlen($path) > 2 && ctype_alpha($path[0]) && $path[1] === ':');
    if (!$absolute && $root !== '') $path = rtrim($root, '/\\\\') . '/' . $path;
    return 'sqlite:' . $path;
  }
  if (!str_contains($url, '://')) return $url;
  $root = (string)($cfg['_root'] ?? '');
  $driver = strtolower(trim((string)(vesk_env($root, 'DB_DRIVER', '') ?? '')));
  if ($driver === 'pgsql' || $driver === 'postgresql') $driver = 'postgres';
  if ($driver === 'mariadb') $driver = 'mysql';
  $parts = parse_url($url);
  if ($parts === false) return $url;
  $scheme = strtolower((string)($parts['scheme'] ?? ''));
  if ($driver === '') {
    if ($scheme === 'postgres' || $scheme === 'postgresql' || $scheme === 'pgsql') $driver = 'postgres';
    elseif ($scheme === 'mysql' || $scheme === 'mariadb') $driver = 'mysql';
  }
  if ($driver !== 'postgres' && $driver !== 'mysql') return $url;
  $query = [];
  parse_str((string)($parts['query'] ?? ''), $query);
  $host = (string)($parts['host'] ?? '');
  $port = isset($parts['port']) ? (string)$parts['port'] : '';
  $name = ltrim(rawurldecode((string)($parts['path'] ?? '')), '/');
  $segments = [];
  if ($driver === 'postgres') {
    if ($host !== '') $segments[] = 'host=' . $host;
    if ($port !== '') $segments[] = 'port=' . $port;
    if ($name !== '') $segments[] = 'dbname=' . $name;
    foreach (['sslmode', 'connect_timeout', 'application_name', 'options', 'service'] as $key) {
      if (isset($query[$key]) && is_scalar($query[$key])) $segments[] = $key . '=' . (string)$query[$key];
    }
    return 'pgsql:' . implode(';', $segments);
  }
  if ($host !== '') $segments[] = 'host=' . $host;
  if ($port !== '') $segments[] = 'port=' . $port;
  if ($name !== '') $segments[] = 'dbname=' . $name;
  $charset = isset($query['charset']) && is_scalar($query['charset']) ? (string)$query['charset'] : 'utf8mb4';
  if ($charset !== '') $segments[] = 'charset=' . $charset;
  return 'mysql:' . implode(';', $segments);
}

function vesk_db(array $cfg): ?PDO {
  $url = vesk_database_url($cfg);
  if (!$url) return null;
  $dsn = vesk_database_dsn($url, $cfg);
  [$urlUser, $urlPass] = vesk_url_credentials($url);
  $root = (string)($cfg['_root'] ?? '');
  $user = (string)(vesk_env($root, 'VESK_DB_USER', '') ?? '');
  $pass = (string)(vesk_env($root, 'VESK_DB_PASS', '') ?? '');
  if ($user === '') $user = $urlUser;
  if ($pass === '') $pass = $urlPass;
  return new PDO($dsn, $user, $pass, [
    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    PDO::ATTR_EMULATE_PREPARES => false,
  ]);
}

function vesk_health(string $root, array $cfg): void {
  $checks = [
    'php' => PHP_VERSION,
    'php_satisfies' => version_compare(PHP_VERSION, (string)($cfg['minimumPhp'] ?? '8.2.0'), '>='),
    'ext_json' => extension_loaded('json'),
    'ext_pdo' => extension_loaded('pdo'),
    'ext_pdo_mysql' => extension_loaded('pdo_mysql'),
    'root_readable' => is_readable($root . '/index.php'),
    'storage_writable' => is_writable($root . '/storage'),
    'manifest' => is_file($root . '/vesk/routes.php'),
  ];
  $ok = !in_array(false, $checks, true);
  vesk_json(['ok' => $ok, 'checks' => $checks], $ok ? 200 : 500);
}

function vesk_security_defaults(array $cfg): array {
  $sec = is_array($cfg['security'] ?? null) ? $cfg['security'] : [];
  $out = [];
  foreach ($sec as $name => $value) {
    if ($value === false || $value === null || $value === '') continue;
    $out[(string)$name] = (string)$value;
  }
  return $out;
}

function vesk_normalize_path(string $path): string {
  if ($path === '') return '/';
  $q = strpos($path, '?');
  if ($q !== false) $path = substr($path, 0, $q);
  $path = '/' . ltrim($path, '/');
  $path = rawurldecode($path);
  $path = vesk_collapse_slashes($path);
  if ($path !== '/' && str_ends_with($path, '/')) $path = rtrim($path, '/');
  return $path === '' ? '/' : $path;
}

function vesk_handle_request(string $root): void {
  $cfg = vesk_cfg($root);
  $cfg['_root'] = $root;
  $path = vesk_request_path($cfg);
  $method = strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET'));
  $headers = vesk_headers_lower();
  $debug = vesk_env($root, 'VESK_APP_DEBUG', 'false') === 'true';
  $secDefaults = vesk_security_defaults($cfg);
  foreach ($secDefaults as $name => $value) header($name . ': ' . $value);

  $healthPath = (string)($cfg['healthPath'] ?? '/__vesk/health');
  if ($healthPath === '' || $healthPath[0] !== '/') $healthPath = '/__vesk/health';
  if ($path === $healthPath) {
    vesk_health($root, $cfg);
    return;
  }

  if ($method === 'OPTIONS' && !($path === '/api' || str_starts_with($path, '/api/'))) {
    header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS, HEAD');
    header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Vesk-CSRF, X-Requested-With');
    http_response_code(204);
    return;
  }

  $publicFile = $root . '/public' . $path;
  if ($path !== '/' && is_file($publicFile)) {
    vesk_send_file($publicFile);
    return;
  }
  if (str_starts_with($path, '/_vesk/static/')) {
    $alt = $root . '/public/assets/' . substr($path, strlen('/_vesk/static/'));
    if (is_file($alt)) {
      vesk_send_file($alt);
      return;
    }
  }

  $runtimeFile = $root . '/vesk/runtime/php-api.php';
  if (!is_file($runtimeFile)) {
    vesk_handle_request_legacy($root);
    return;
  }
  require_once $runtimeFile;
  // Load SlintORM/schema extension before lifecycle events so onStart can
  // use the DB/ORM runtime. (index.php loads extensions earlier, but the
  // bootstrap may also be invoked directly.)
  foreach ((array)($cfg['extensions'] ?? []) as $__veskExt) {
    if (!is_string($__veskExt) || $__veskExt === '') continue;
    $__veskExtFile = $root . '/' . ltrim($__veskExt, '/');
    if (is_file($__veskExtFile)) require_once $__veskExtFile;
  }

  $__maxBody = (int)($cfg['maxBodyBytes'] ?? 1048576);
  if ($__maxBody > 0 && (int)($_SERVER['CONTENT_LENGTH'] ?? 0) > $__maxBody) {
    $__tooLarge = \\Vesk\\Rt\\VeskResponse::json(
      ['error' => 'Request body exceeds limit (' . $__maxBody . ' bytes)'],
      ['status' => 413]
    );
    $__tooLarge->applySecurityDefaults(is_array($cfg['security'] ?? null) ? $cfg['security'] : []);
    \\Vesk\\Rt\\VeskResponse::send($__tooLarge);
    return;
  }

  $routes = vesk_load_routes($root);
  $prerendered = is_array($routes['prerendered'] ?? null) ? $routes['prerendered'] : [];
  $actionMap = [];
  $actionMapFile = $root . '/vesk/actions.php';
  if (is_file($actionMapFile)) {
    try { $loadedActions = require $actionMapFile; if (is_array($loadedActions)) $actionMap = $loadedActions; } catch (\\Throwable $e) { $actionMap = []; }
  }

  $renderBoundary = function (string $kind, string $path) use ($root, $routes): ?\\Vesk\\Rt\\VeskResponse {
    $list = is_array($routes['boundaries'][$kind] ?? null) ? $routes['boundaries'][$kind] : [];
    $best = null;
    $bestLen = -1;
    foreach ($list as $entry) {
      if (!is_array($entry)) continue;
      $prefix = (string)($entry['prefix'] ?? '');
      if ($prefix !== '' && $path !== $prefix && !str_starts_with($path, $prefix . '/')) continue;
      $len = strlen($prefix);
      if ($len > $bestLen) { $best = $entry; $bestLen = $len; }
    }
    if ($best === null) return null;
    $file = (string)($best['file'] ?? '');
    $full = $file === '' ? '' : (str_starts_with($file, '/') ? $file : $root . '/' . $file);
    if ($full === '' || !is_file($full)) return null;
    $html = file_get_contents($full);
    if (!is_string($html)) return null;
    $html = str_replace('__VESK_BOUNDARY_URL__', htmlspecialchars($path, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'), $html);
    if ($kind === 'error') {
      $html = str_replace(
        ['__VESK_BOUNDARY_ERROR__', '__VESK_BOUNDARY_STACK__'],
        ['Internal Server Error', ''],
        $html
      );
      // Match the Node SSR marker so hydration keeps the sanitized payload
      // instead of re-throwing the original message on the client.
      $html = str_replace(
        '<div id="root">',
        '<div id="root"><!--vesk-ssr-error:Internal%20Server%20Error-->',
        $html
      );
    }
    return \\Vesk\\Rt\\VeskResponse::html($html, ['status' => $kind === 'error' ? 500 : 404]);
  };

  $req = \\Vesk\\Rt\\VeskRequest::fromGlobals([], []);
  $previous = \\Vesk\\Rt\\resolve_previous_route($req->headers, $req->url);
  $req->previousRoute = $previous['route'];
  $req->previousRouteInfo = [
    'route' => $previous['route'],
    'source' => $previous['source'],
    'headers' => new \\Vesk\\Rt\\HeaderMap($req->headers),
  ];
  $GLOBALS['__vesk_request'] = $req;

  $events = [];
  $eventsFile = $root . '/vesk/events.php';
  if (is_file($eventsFile)) {
    try { $loaded = require $eventsFile; if (is_array($loaded)) $events = $loaded; } catch (\\Throwable $e) { $events = []; }
  }
  if (isset($events['onStart']) && empty($GLOBALS['__vesk_events_started'])) {
    $GLOBALS['__vesk_events_started'] = true;
    try {
      \\Vesk\\Rt\\run_event_handler($events['onStart'], new \\Vesk\\Rt\\ServerEventContext($req));
    } catch (\\Throwable $e) {
      error_log('[vesk] onStart failed: ' . $e->getMessage() . ' at ' . $e->getFile() . ':' . $e->getLine());
    }
  }
  if (isset($events['onRequest'])) {
    try {
      \\Vesk\\Rt\\run_event_handler($events['onRequest'], new \\Vesk\\Rt\\ServerEventContext($req));
    } catch (\\Throwable $e) {
      error_log('[vesk] onRequest failed: ' . $e->getMessage() . ' at ' . $e->getFile() . ':' . $e->getLine());
    }
  }

  $serverLocals = \\Vesk\\Rt\\server_store_all();
  $pluginLocals = is_array($cfg['pluginLocals'] ?? null) ? $cfg['pluginLocals'] : [];
  $locals = array_merge($serverLocals, $pluginLocals);
  $ctx = new \\Vesk\\Rt\\MiddlewareContext($req, $locals);
  foreach ((array)($cfg['pluginHeaders'] ?? []) as $name => $value) $ctx->header($name, $value);

  $dispatchDepth = 0;
  $runHandler = function (array $route, array $params, string $path) use ($root, $cfg, $req, $ctx, $method, $headers): \\Vesk\\Rt\\VeskResponse {
    $routePath = (string)($route['path'] ?? $path);
    if (str_starts_with($routePath, '/api')) $routePath = substr($routePath, 4);
    $nameSource = trim($routePath, '/');
    $apiName = vesk_safe_name($nameSource);
    if ($apiName === '') $apiName = 'index';
    $handler = $root . '/vesk/api/' . $apiName . '.php';
    if (!is_file($handler)) {
      return \\Vesk\\Rt\\VeskResponse::json([
        'error' => 'API route not compiled for PHP target',
        'path' => $path,
        'route' => $routePath,
      ], ['status' => 501]);
    }
    $req->params = $params;
    $req->locals = $ctx->locals;
    vesk_session_start_safe($cfg);
    try {
      $module = require $handler;
    } catch (\\Throwable $e) {
      return \\Vesk\\Rt\\VeskResponse::fromThrowable($e);
    }
    if (is_array($module) && isset($module['handle']) && is_callable($module['handle'])) {
      $moduleConfig = is_array($module['config'] ?? null) ? $module['config'] : [];
      if (($moduleConfig['csrf'] ?? true) !== false && !vesk_csrf_check($cfg, $headers)) {
        return \\Vesk\\Rt\\VeskResponse::json(['error' => 'CSRF validation failed'], ['status' => 403]);
      }
      try {
        $response = $module['handle']($req, $params);
      } catch (\\Throwable $e) {
        $response = \\Vesk\\Rt\\VeskResponse::fromThrowable($e);
      }
      if (!$response instanceof \\Vesk\\Rt\\VeskResponse) $response = \\Vesk\\Rt\\VeskResponse::fromValue($response);
      return $ctx->applyTo($response);
    }
    return \\Vesk\\Rt\\VeskResponse::json(['error' => 'Invalid PHP API handler', 'route' => $routePath], ['status' => 500]);
  };

  $dispatch = null;
  $executeApi = function (string $path) use (&$dispatch, &$runHandler, $routes, $req, $ctx, $root): ?\\Vesk\\Rt\\VeskResponse {
    $match = null;
    $params = [];
    foreach ((array)($routes['routes'] ?? []) as $route) {
      if (!is_array($route) || ($route['type'] ?? '') !== 'api') continue;
      $m = vesk_match_route($route, $path);
      if ($m === null) continue;
      $match = $route;
      $params = $m;
      break;
    }
    if ($match === null) return null;
    $routePath = (string)($match['path'] ?? $path);
    if (str_starts_with($routePath, '/api')) $routePath = substr($routePath, 4);
    $nameSource = trim($routePath, '/');
    $apiName = vesk_safe_name($nameSource);
    if ($apiName === '') $apiName = 'index';
    $req->params = $params;
    $req->locals = $ctx->locals;
    $mwFile = $root . '/vesk/middleware/' . $apiName . '.php';
    if (is_file($mwFile)) {
      try { $chain = require $mwFile; } catch (\\Throwable $e) { $chain = []; }
      if (is_array($chain) && count($chain) > 0) {
        $result = \\Vesk\\Rt\\run_middleware($chain, $ctx, function (mixed $rewrite, mixed $c) use (&$dispatch, &$runHandler, $match, $params, $path) {
          if (is_string($rewrite) && $rewrite !== '') {
            return $dispatch ? $dispatch($rewrite) : null;
          }
          return $runHandler($match, $params, $path);
        });
        return $result['response'] ?? null;
      }
    }
    return $runHandler($match, $params, $path);
  };

  $GLOBALS['__vesk_ssr_internal_fetch'] = function (string $url, array $options = []) use (&$executeApi): array {
    $parts = parse_url($url);
    $target = is_array($parts) && isset($parts['path']) && $parts['path'] !== '' ? (string)$parts['path'] : $url;
    if (!str_starts_with($target, '/')) $target = '/' . $target;
    if (is_array($parts) && isset($parts['query']) && $parts['query'] !== '') $_SERVER['QUERY_STRING'] = (string)$parts['query'];
    $resp = $executeApi($target);
    if (!$resp instanceof \\Vesk\\Rt\\VeskResponse) return ['status' => 404, 'body' => '', 'contentType' => ''];
    $contentType = '';
    foreach ($resp->headers as $name => $value) {
      if (strcasecmp((string)$name, 'content-type') === 0) $contentType = (string)$value;
    }
    return ['status' => $resp->status, 'body' => $resp->body, 'contentType' => $contentType];
  };

  $renderSsrPage = function (array $route, array $params, string $path) use ($root, $renderBoundary, $method, $debug): \\Vesk\\Rt\\VeskResponse {
    $ssrFile = $root . '/' . ltrim((string)$route['phpSsr'], '/');
    if (!is_file($ssrFile)) {
      return \\Vesk\\Rt\\VeskResponse::html('Internal Server Error', ['status' => 500]);
    }
    try {
      $module = require $ssrFile;
      if (!is_array($module) || !isset($module['render']) || !is_callable($module['render'])) {
        throw new \\RuntimeException('Invalid PHP SSR module: ' . (string)$route['path']);
      }
      $html = $module['render'](['params' => $params, 'url' => $path]);
      $response = \\Vesk\\Rt\\VeskResponse::html((string)$html, ['status' => 200]);
      return $method === 'HEAD' ? $response->withoutBody() : $response;
    } catch (\\Vesk\\Rt\\NotFoundException $e) {
      $notFoundBoundary = $renderBoundary('not-found', $path);
      if ($notFoundBoundary instanceof \\Vesk\\Rt\\VeskResponse) {
        return $method === 'HEAD' ? $notFoundBoundary->withoutBody() : $notFoundBoundary;
      }
      return \\Vesk\\Rt\\VeskResponse::html('<!doctype html><html><head><meta charset="utf-8"><title>Not Found</title></head><body><h1>404 Not Found</h1></body></html>', ['status' => 404]);
    } catch (\\Throwable $e) {
      $errorBoundary = $renderBoundary('error', $path);
      if ($errorBoundary instanceof \\Vesk\\Rt\\VeskResponse) {
        return $method === 'HEAD' ? $errorBoundary->withoutBody() : $errorBoundary;
      }
      $detail = $debug ? htmlspecialchars($e->getMessage(), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8') : 'Internal Server Error';
      return \\Vesk\\Rt\\VeskResponse::html('<!doctype html><html><head><meta charset="utf-8"><title>Internal Server Error</title></head><body><h1>500 Internal Server Error</h1><p>' . $detail . '</p></body></html>', ['status' => 500]);
    }
  };

  $dispatch = function (string $path) use (&$dispatch, &$executeApi, $renderBoundary, $renderSsrPage, $ctx, $routes, $prerendered, $method, $debug, $root, $headers, $actionMap) {
    $path = vesk_normalize_path($path);
    if (str_starts_with($path, '/_vesk/action/')) {
      $actionId = rawurldecode(substr($path, strlen('/_vesk/action/')));
      $isFetch = !str_contains(strtolower((string)($headers['accept'] ?? '')), 'text/html');
      $referer = (string)($headers['referer'] ?? '/');
      $refererParts = parse_url($referer);
      $returnTo = is_array($refererParts) ? (string)($refererParts['path'] ?? '/') : '/';
      if ($returnTo === '' || $returnTo[0] !== '/') $returnTo = '/';
      $rel = is_string($actionMap[$actionId] ?? null) ? $actionMap[$actionId] : '';
      $ssrFile = $rel === '' ? '' : $root . '/' . ltrim($rel, '/');
      $action = null;
      if ($ssrFile !== '' && is_file($ssrFile)) {
        try { require $ssrFile; } catch (\\Throwable $e) { $action = null; }
        $action = \\Vesk\\Rt\\getAction($actionId);
      }
      if (!is_array($action)) {
        return $isFetch
          ? \\Vesk\\Rt\\VeskResponse::json(['error' => 'Action not found'], ['status' => 404])
          : \\Vesk\\Rt\\VeskResponse::html('Action not found', ['status' => 404]);
      }
      $body = vesk_parse_body($headers);
      $input = is_array($body['json'] ?? null) ? $body['json'] : (is_array($body['form'] ?? null) ? $body['form'] : []);
      $issues = \\Vesk\\Rt\\validateActionInput($action, $input);
      if (count($issues) > 0) {
        if ($isFetch) return \\Vesk\\Rt\\VeskResponse::json(['ok' => false, 'issues' => $issues], ['status' => 200]);
        $GLOBALS['__vesk_action_errors'] = \\Vesk\\Rt\\issuesToFieldMap($issues);
        try { $response = $dispatch($returnTo); } finally { unset($GLOBALS['__vesk_action_errors']); }
        return $response instanceof \\Vesk\\Rt\\VeskResponse ? $response : \\Vesk\\Rt\\VeskResponse::html('Validation failed', ['status' => 500]);
      }
      try {
        $result = is_callable($action['execute'] ?? null) ? $action['execute']($input) : null;
        if ($isFetch) {
          $data = $result === null ? null : json_decode(\\Vesk\\Rt\\json_encode_value($result), true);
          return \\Vesk\\Rt\\VeskResponse::json(['ok' => true, 'data' => $data], ['status' => 200]);
        }
        return \\Vesk\\Rt\\VeskResponse::redirect($returnTo, 303);
      } catch (\\Throwable $e) {
        $message = $debug ? $e->getMessage() : 'Action failed';
        if ($isFetch) return \\Vesk\\Rt\\VeskResponse::json(['ok' => false, 'error' => $message], ['status' => 500]);
        return \\Vesk\\Rt\\VeskResponse::html($message, ['status' => 500]);
      }
    }
    foreach ($prerendered as $entry) {
      if (!is_array($entry) || ($entry['path'] ?? null) !== $path) continue;
      $file = (string)($entry['file'] ?? '');
      $full = $file === '' ? '' : (str_starts_with($file, '/') ? $file : dirname(__DIR__, 2) . '/' . $file);
      if ($full === '' || !is_file($full)) break;
      $html = file_get_contents($full);
      $response = \\Vesk\\Rt\\VeskResponse::html(is_string($html) ? $html : '', ['status' => 200]);
      return $method === 'HEAD' ? $response->withoutBody() : $response;
    }
    $api = $executeApi($path);
    if ($api instanceof \\Vesk\\Rt\\VeskResponse) return $api;
    foreach ((array)($routes['routes'] ?? []) as $route) {
      if (!is_array($route) || ($route['type'] ?? '') !== 'ssr') continue;
      $m = vesk_match_route($route, $path);
      if ($m === null) continue;
      if (!empty($route['phpSsr'])) {
        $ssrFile = $root . '/' . ltrim((string)$route['phpSsr'], '/');
        if (is_file($ssrFile)) {
          if (!empty($route['phpSsrMiddleware'])) {
            $mwFile = $root . '/' . ltrim((string)$route['phpSsrMiddleware'], '/');
            if (is_file($mwFile)) {
              try { $chain = require $mwFile; } catch (\\Throwable $e) { $chain = []; }
              if (is_array($chain) && count($chain) > 0) {
                $result = \\Vesk\\Rt\\run_middleware($chain, $ctx, function (mixed $rewrite, mixed $c) use (&$dispatch, $renderSsrPage, $route, $m, $path) {
                  if (is_string($rewrite) && $rewrite !== '') {
                    return $dispatch ? $dispatch($rewrite) : null;
                  }
                  return $renderSsrPage($route, $m, $path);
                });
                if (isset($result['response']) && $result['response'] instanceof \\Vesk\\Rt\\VeskResponse) {
                  return $result['response'];
                }
              }
            }
          }
          return $renderSsrPage($route, $m, $path);
        }
      }
      $isDynamic = !empty($route['dynamic']);
      $status = $isDynamic ? 501 : 500;
      $msg = $isDynamic ? 'This dynamic SSR route is not available on the PHP target without prerendering.' : 'This page could not be rendered during the PHP build.';
      if ($debug) return \\Vesk\\Rt\\VeskResponse::json(['error' => $msg, 'path' => $path, 'route' => $route['path'] ?? null], ['status' => $status]);
      if (!$isDynamic) {
        $errorBoundary = $renderBoundary('error', $path);
        if ($errorBoundary instanceof \\Vesk\\Rt\\VeskResponse) {
          return $method === 'HEAD' ? $errorBoundary->withoutBody() : $errorBoundary;
        }
      }
      return \\Vesk\\Rt\\VeskResponse::html('<!doctype html><html><head><meta charset="utf-8"><title>' . ($status === 501 ? 'Not Implemented' : 'Internal Server Error') . '</title></head><body><h1>' . ($status === 501 ? '501 Not Implemented' : '500 Internal Server Error') . '</h1><p>' . htmlspecialchars($msg, ENT_QUOTES, 'UTF-8') . '</p></body></html>', ['status' => $status]);
    }
    $boundary = $renderBoundary('not-found', $path);
    if ($boundary instanceof \\Vesk\\Rt\\VeskResponse) {
      return $method === 'HEAD' ? $boundary->withoutBody() : $boundary;
    }
    $notFound = __DIR__ . '/../prerendered/404.html';
    if (is_file($notFound)) {
      $html = file_get_contents($notFound);
      return \\Vesk\\Rt\\VeskResponse::html(is_string($html) ? $html : '', ['status' => 404]);
    }
    return \\Vesk\\Rt\\VeskResponse::html('<!doctype html><html><head><meta charset="utf-8"><title>Not Found</title></head><body><h1>404 Not Found</h1></body></html>', ['status' => 404]);
  };

  $response = null;
  $rootMwFile = $root . '/vesk/middleware.php';
  if (is_file($rootMwFile)) {
    try { $rootChain = require $rootMwFile; } catch (\\Throwable $e) { $rootChain = []; }
    if (is_array($rootChain) && count($rootChain) > 0) {
      $result = \\Vesk\\Rt\\run_middleware($rootChain, $ctx, function (mixed $rewrite, mixed $c) use (&$dispatch, $path) {
        return $dispatch ? $dispatch(is_string($rewrite) && $rewrite !== '' ? $rewrite : $path) : null;
      });
      $response = $result['response'] ?? null;
    }
  }
  if (!$response instanceof \\Vesk\\Rt\\VeskResponse) $response = $dispatch($path);
  $response->applySecurityDefaults($secDefaults);
  \\Vesk\\Rt\\VeskResponse::send($response);
}

function vesk_handle_request_legacy(string $root): void {
  $cfg = vesk_cfg($root);
  $cfg['_root'] = $root;
  $path = vesk_request_path($cfg);
  $method = strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET'));
  $headers = vesk_headers_lower();
  $debug = vesk_env($root, 'VESK_APP_DEBUG', 'false') === 'true';

  header('X-Content-Type-Options: nosniff');
  header('X-Frame-Options: SAMEORIGIN');
  header('Referrer-Policy: strict-origin-when-cross-origin');

  $healthPath = (string)($cfg['healthPath'] ?? '/__vesk/health');
  if ($healthPath === '' || $healthPath[0] !== '/') $healthPath = '/__vesk/health';
  if ($path === $healthPath) {
    vesk_health($root, $cfg);
    return;
  }

  if ($method === 'OPTIONS' && !($path === '/api' || str_starts_with($path, '/api/'))) {
    header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS, HEAD');
    header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Vesk-CSRF, X-Requested-With');
    http_response_code(204);
    return;
  }

  // Serve existing public file directly when fronted by PHP built-in server.
  $publicFile = $root . '/public' . $path;
  if ($path !== '/' && is_file($publicFile)) {
    vesk_send_file($publicFile);
    return;
  }
  // Compat: built client/runtime may request /_vesk/static/* while PHP package stores assets under /public/assets/*.
  if (str_starts_with($path, '/_vesk/static/')) {
    $alt = $root . '/public/assets/' . substr($path, strlen('/_vesk/static/'));
    if (is_file($alt)) {
      vesk_send_file($alt);
      return;
    }
  }

  $routes = vesk_load_routes($root);
  $prerendered = is_array($routes['prerendered'] ?? null) ? $routes['prerendered'] : [];

  // HEAD maps to GET for static/prerendered.
  $effectiveMethod = $method === 'HEAD' ? 'GET' : $method;

  foreach ($prerendered as $entry) {
    if (!is_array($entry)) continue;
    if (($entry['path'] ?? null) !== $path) continue;
    $file = $root . '/' . ltrim((string)($entry['file'] ?? ''), '/');
    if (!is_file($file)) break;
    if ($method === 'HEAD') {
      header('Content-Type: text/html; charset=utf-8');
      header('Content-Length: ' . (string)filesize($file));
      http_response_code(200);
      return;
    }
    vesk_send_file($file);
    return;
  }

  // API route: dispatch to a compiled PHP handler if present.
  if ($path === '/api' || str_starts_with($path, '/api/')) {
    $apiRoute = null;
    $params = [];
    foreach ((array)($routes['routes'] ?? []) as $route) {
      if (!is_array($route) || ($route['type'] ?? '') !== 'api') continue;
      $m = vesk_match_route($route, $path);
      if ($m === null) continue;
      $apiRoute = $route;
      $params = $m;
      break;
    }
    $routePath = is_array($apiRoute) ? (string)($apiRoute['path'] ?? $path) : $path;
    if ($routePath === '/api' || str_starts_with($routePath, '/api/')) $routePath = substr($routePath, 4);
    $nameSource = trim($routePath, '/');
    // Mirrors phpHandlerName() in @vesk/php-api so the file written at build
    // time is the one looked up here.
    $apiName = vesk_safe_name($nameSource);
    if ($apiName === '') $apiName = 'index';
    $handler = $root . '/vesk/api/' . $apiName . '.php';
    if (!is_file($handler)) {
      vesk_json([
        'error' => 'API route not compiled for PHP target',
        'path' => $path,
        'route' => $routePath,
        'hint' => 'Rebuild with: vesk build --target php (the handler is generated from the TypeScript route).'
      ], 501);
      return;
    }
    vesk_session_start_safe($cfg);
    // The handler evaluates \\Vesk\\Rt\\export_config() at include time, so the
    // runtime must be loaded first.
    $runtimeFile = $root . '/vesk/runtime/php-api.php';
    if (is_file($runtimeFile)) require_once $runtimeFile;
    try {
      $module = require $handler;
    } catch (\\Throwable $e) {
      if (class_exists(\\Vesk\\Rt\\VeskResponse::class)) {
        \\Vesk\\Rt\\VeskResponse::send(\\Vesk\\Rt\\VeskResponse::fromThrowable($e));
      } else {
        vesk_json(['error' => 'Internal Server Error'], 500);
      }
      return;
    }
    if (is_array($module) && isset($module['handle']) && is_callable($module['handle'])) {
      $moduleConfig = is_array($module['config'] ?? null) ? $module['config'] : [];
      if (($moduleConfig['csrf'] ?? true) !== false && !vesk_csrf_check($cfg, $headers)) {
        vesk_json(['error' => 'CSRF validation failed'], 403);
        return;
      }
      if (!class_exists(\\Vesk\\Rt\\VeskResponse::class)) {
        vesk_json(['error' => 'PHP API runtime is missing', 'hint' => 'vesk/runtime/php-api.php was not generated.'], 500);
        return;
      }
      try {
        $req = \\Vesk\\Rt\\VeskRequest::fromGlobals($params, []);
        $outer = $GLOBALS['__vesk_request'] ?? null;
        if ($outer instanceof \\Vesk\\Rt\\VeskRequest) {
          $req->previousRoute = $outer->previousRoute;
          $req->previousRouteInfo = $outer->previousRouteInfo;
        }
        $response = $module['handle']($req, $params);
        if (!$response instanceof \\Vesk\\Rt\\VeskResponse) {
          $response = \\Vesk\\Rt\\VeskResponse::fromValue($response);
        }
      } catch (\\Throwable $e) {
        $response = \\Vesk\\Rt\\VeskResponse::fromThrowable($e);
      }
      \\Vesk\\Rt\\VeskResponse::send($response);
      return;
    }
    if (is_callable($module)) {
      if (!vesk_csrf_check($cfg, $headers)) {
        vesk_json(['error' => 'CSRF validation failed'], 403);
        return;
      }
      $ctx = [
        'root' => $root,
        'config' => $cfg,
        'path' => $path,
        'method' => $method,
        'headers' => $headers,
        'query' => $_GET,
        'cookies' => $_COOKIE,
        'params' => $params,
        'route' => $apiRoute,
        'body' => vesk_parse_body($headers),
        'csrfToken' => vesk_csrf_token($cfg),
        'db' => function () use ($cfg) { return vesk_db($cfg); },
        'json' => function (array $data, int $status = 200, array $headers = []) { vesk_json($data, $status, $headers); },
      ];
      $module($ctx);
      return;
    }
    vesk_json(['error' => 'Invalid PHP API handler', 'route' => $routePath], 500);
    return;
  }

  // SSR route manifest match (prerendered or unsupported dynamic)
  foreach ((array)($routes['routes'] ?? []) as $route) {
    if (!is_array($route) || ($route['type'] ?? '') !== 'ssr') continue;
    $params = vesk_match_route($route, $path);
    if ($params === null) continue;
    // If prerendered exists we would have served it above; dynamic SSR cannot be executed in PHP.
    $isDynamic = !empty($route['dynamic']);
    $status = $isDynamic ? 501 : 404;
    $msg = $isDynamic
      ? 'This dynamic SSR route is not available on the PHP target without prerendering.'
      : 'Page not found.';
    if ($debug) {
      vesk_json(['error' => $msg, 'path' => $path, 'route' => $route['path'] ?? null, 'target' => 'php'], $status);
    } else {
      vesk_html('<!doctype html><html><head><meta charset="utf-8"><title>' . ($status === 501 ? 'Not Implemented' : 'Not Found') . '</title></head><body><h1>' . ($status === 501 ? '501 Not Implemented' : '404 Not Found') . '</h1><p>' . htmlspecialchars($msg, ENT_QUOTES, 'UTF-8') . '</p></body></html>', $status);
    }
    return;
  }

  // 404
  $notFound = $root . '/vesk/prerendered/404.html';
  if (is_file($notFound)) { vesk_send_file($notFound, []); return; }
  if ($debug) vesk_json(['error' => 'Not Found', 'path' => $path], 404);
  else vesk_html('<!doctype html><html><head><meta charset="utf-8"><title>Not Found</title></head><body><h1>404 Not Found</h1></body></html>', 404);
}

if (PHP_SAPI === 'cli' && realpath($_SERVER['argv'][0] ?? '') === realpath(__FILE__)) {
  $argv = $_SERVER['argv'] ?? [];
  if (in_array('--check', $argv, true)) {
    $root = dirname(__DIR__, 2);
    $cfg = vesk_cfg($root);
    $checks = [
      'php_version' => PHP_VERSION,
      'php_ok' => version_compare(PHP_VERSION, (string)($cfg['minimumPhp'] ?? '8.2.0'), '>='),
      'ext_json' => extension_loaded('json'),
      'ext_mbstring' => extension_loaded('mbstring'),
      'ext_pdo' => extension_loaded('pdo'),
      'storage_writable' => is_writable($root . '/storage'),
      'manifest' => is_file($root . '/vesk/routes.php'),
      'index' => is_file($root . '/index.php'),
    ];
    echo json_encode(['ok' => !in_array(false, $checks, true), 'checks' => $checks], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES) . PHP_EOL;
    exit(in_array(false, $checks, true) ? 1 : 0);
  }
}
`;
}
