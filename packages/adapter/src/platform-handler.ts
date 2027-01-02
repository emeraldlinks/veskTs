import { existsSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { RouteNode, ApiRouteNode } from '@vesk/adapter/src/types';
// Relative (not `@vesk/adapter/src/...`) so the compiled module keeps working
// when the dist is copied into a registry-style node_modules layout — see
// platform-handler.test.ts. All runtime imports in this file are relative, so
// the pack stays standalone.
import { renderDefaultNotFoundPage, renderDefaultErrorPage } from './default-pages.js';
import { matchPath } from './route-match.js';
import { buildSsrDataScript, escapeForScript } from './ssr-data.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

export interface PlatformHandlerInput {
  ssrRoutes: RouteNode[];
  apiRoutes: ApiRouteNode[];
  prerenderedPaths: string[];
  hasMiddleware: boolean;
  hasEvents?: boolean;
  /** Project root (app dir) — used to resolve @vesk/compiler from node_modules. */
  appDir: string;
}

export function routeName(segments: string[]): string {
  const parts = segments.filter(Boolean).map(s => {
    if (s.startsWith(':')) return s.slice(1) || 'param';
    return s;
  });
  return parts.join('_') || 'index';
}

export function apiRouteName(fullPath: string): string {
  const parts = fullPath.split('/').filter(Boolean);
  return parts.map(s => (s.startsWith(':') ? s.slice(1) || 'param' : s)).join('_') || 'index';
}

export function toId(s: string): string {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    const ok = (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c === '_';
    out += ok ? c : '_';
  }
  return out.startsWith('_') ? out.slice(1) : out;
}

function findCompilerSrc(appDir: string): string {
  const candidates = [
    resolve(__dirname, '..', '..', '..', 'packages', 'compiler', 'dist'),
    resolve(appDir, '..', 'node_modules', '@vesk/compiler'),
    resolve(appDir, 'node_modules', '@vesk/compiler'),
  ];
  for (const base of candidates) {
    for (const dir of [base, join(base, 'dist')]) {
      if (existsSync(join(dir, 'server-cookies.js'))) return dir;
    }
  }
  throw new Error('@vesk/compiler/dist not found — run "npm run build" first');
}

/**
 * Generate a self-contained platform handler: a `handleRequest(request: Request)`
 * that routes SSR pages, API routes and middleware for any edge/serverless runtime.
 * The output references server functions via relative imports so it can be bundled
 * with esbuild for each target platform.
 */
export function generatePlatformHandlerSource(input: PlatformHandlerInput): string {
  const { ssrRoutes, apiRoutes, prerenderedPaths, hasMiddleware, appDir } = input;
  const hasEvents = !!input.hasEvents;

  let imports = '';
  // route entry + its routing specificity: static routes must be matched
  // before dynamic/catch-all routes so a catch-all like
  // /api/auth/[...path] never shadows a static sibling such as
  // /api/auth/login. Without this, readdirSync order (ASCII '[' < 'l') can
  // place the catch-all first and every static route under it 404s with
  // the catch-all's "Unknown auth endpoint."
  type RouteEntry = { path: string; entry: string; specificity: number };
  const routeEntries: RouteEntry[] = [];

  const routeSpecificity = (path: string): number => {
    const isCatchAllParam = (name: string): boolean => {
      let idx = path.indexOf(name);
      while (idx !== -1) {
        const after = path[idx + name.length];
        const boundary = after === undefined || !((after >= 'a' && after <= 'z') || (after >= 'A' && after <= 'Z') || (after >= '0' && after <= '9') || after === '_');
        if (boundary) return true;
        idx = path.indexOf(name, idx + 1);
      }
      return false;
    };
    if (isCatchAllParam(':path') || isCatchAllParam(':rest') || path.includes('[...')) return 3; // catch-all
    if (path.includes(':')) return 2; // dynamic param
    return 1; // static
  };

  const pushEntry = (path: string, type: string, handler: string, extra: string) => {
    const entry = `{ path: ${JSON.stringify(path)}, type: '${type}', handler: ${handler}${extra}}`;
    routeEntries.push({ path, entry, specificity: routeSpecificity(path) });
  };

  for (const r of ssrRoutes) {
    const name = routeName(r.fullPath.split('/').filter(Boolean));
    const id = `__ssr_${toId(name)}`;
    const funcPath = `./server/functions/${name}.js`;
    imports += `import { handle as ${id} } from ${JSON.stringify(funcPath)};\n`;
    const revalidate = r._revalidate != null ? `revalidate: ${r._revalidate}, ` : '';
    const tags = r._isrTags ? `tags: ${JSON.stringify(r._isrTags)}, ` : '';
    pushEntry(r.fullPath, 'ssr', id, `, ${revalidate}${tags}middleware: ${r._hasMiddlewareChain === true}, `);
  }

  for (const r of apiRoutes) {
    const name = apiRouteName(r.fullPath);
    const id = `__api_${toId(name)}`;
    const funcPath = `./server/api/${name}.js`;
    imports += `import { handle as ${id} } from ${JSON.stringify(funcPath)};\n`;
    pushEntry('/api' + r.fullPath, 'api', id, '');
  }

  routeEntries.sort((a, b) => a.specificity - b.specificity);

  const mwImport = hasMiddleware ? "import { execute as __executeMw } from './server/middleware.js';" : '';
  const hasMwLiteral = hasMiddleware ? 'true' : 'false';
  const eventsImport = hasEvents ? "import { executeStart as __eventsStart, executeRequest as __eventsRequest } from './server/events.js';" : '';

  const prerenderedList = prerenderedPaths.length > 0
    ? `const __prerendered = new Set(${JSON.stringify(prerenderedPaths)});\n`
    : 'const __prerendered = new Set();\n';

  const isrCache = 'const __isrCache = new Map();';

  const defaultNotFoundLine = `const __defaultNotFoundHtml = ${JSON.stringify(renderDefaultNotFoundPage())};`;

  const sharedFunctions = `
const escapeForScript = ${escapeForScript.toString()};
const buildSsrDataScript = ${buildSsrDataScript.toString()};
const __sharedMatchPath = ${matchPath.toString()};
`;
  const serverStoreLine = hasEvents ? 'const __serverStore = globalThis.__vesk_server_ctx || {};' : '';
  const eventsStartLine = hasEvents ? '  await __eventsStart({ server: null });' : '';
  const eventsRequestLine = hasEvents ? '  await __eventsRequest(mwCtx);' : '';
  const localsSeed = hasEvents ? 'Object.assign({}, __serverStore)' : '{}';

  const compilerSrc = findCompilerSrc(appDir);
  const needsParseCookies = hasMiddleware || hasEvents;
  const parseCookiesImport = needsParseCookies
    ? `import { parseCookies } from ${JSON.stringify(resolve(compilerSrc, 'server-cookies.js'))};`
    : '';
  const cookiesSeed = needsParseCookies
    ? "parseCookies(request.headers.get('cookie') || '')"
    : '{}';

  return `
${imports}
${parseCookiesImport}
${mwImport}
${eventsImport}
${prerenderedList}
 ${isrCache}
 ${defaultNotFoundLine}
 ${sharedFunctions}
 const __routes = [${routeEntries.map((e) => e.entry).join(',\n')}];

async function __invokeRoute(route, request) {
  try {
    return await route.handler(request);
  } catch (e) {
    if (e && typeof e === 'object' && e.name === 'Redirect') {
      return new Response(null, {
        status: Number(e.status) || 302,
        headers: { Location: String(e.url || '/') },
      });
    }
    if (e && typeof e === 'object' && e.name === 'NotFoundError') {
      return new Response(__defaultNotFoundHtml, {
        status: 404,
        headers: { 'Content-Type': 'text/html' },
      });
    }
    throw e;
  }
}

function __servePrerendered(pathname) {
  return new Response(null, {
    status: 308,
    headers: {
      Location: '/_vesk/static/public' + (pathname.endsWith('/') ? pathname + 'index.html' : pathname + '.html'),
    },
  });
}

async function __dispatchRewrite(rewrite, request) {
  const target = new URL(rewrite, request.url);
  const method = (request.method || 'GET').toUpperCase();
  const hasBody = method !== 'GET' && method !== 'HEAD';
  const targetRequest = new Request(target.href, hasBody
    ? { method, headers: request.headers, body: request.body, duplex: 'half' }
    : { method, headers: request.headers });
  // The generated API/SSR wrapper skips its inline middleware for a rewrite:
  // root middleware already ran, and the source route owns the onion.
  Object.defineProperty(targetRequest, '__veskSkipMiddleware', { value: true });
  const wantsPrerenderStatic = request[Symbol.for('vesk.prerenderStatic')] === true;
  if (wantsPrerenderStatic) {
    Object.defineProperty(targetRequest, Symbol.for('vesk.prerenderStatic'), { value: true });
    if (__prerendered.has(target.pathname)) return __servePrerendered(target.pathname);
  }

  for (const route of __routes) {
    if (!__sharedMatchPath(route.path, target.pathname)) continue;
    return await __invokeRoute(route, targetRequest);
  }
  return new Response(JSON.stringify({ error: 'Rewrite target not found' }), {
    status: 404,
    headers: { 'Content-Type': 'application/json' },
  });
}
globalThis.__vesk_dispatch_rewrite = __dispatchRewrite;
globalThis.__vesk_serve_prerendered = __servePrerendered;

export async function handleRequest(request) {
  try {
    const url = new URL(request.url);
    const pathname = url.pathname;
    const isDataRequest = request.headers.get('x-vesk-data') === '1';
${serverStoreLine}
    // During SSR, fetch() with a relative URL (e.g. '/api/student') throws
    // because undici requires an absolute URL and there is no browser
    // origin to resolve against. Wrap globalThis.fetch for the duration
    // of the handler so relative API calls resolve against the request's
    // origin — matching what the client does automatically.
    const origin = url.origin;
    const origFetch = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      if (typeof input === 'string' && input.startsWith('/')) {
        input = origin + input;
      }
      return origFetch(input, init);
    };

  // Serve the SSR-data handoff the page references (script tag /ssr-data.js?t=...).
  // The render stashed the payload in the shared global store — mirror the node
  // prod/dev servers so edge/serverless hydration never re-fetches resources that
  // SSR already resolved. Entry is consumed on read (bound store).
  if (pathname === '/ssr-data.js') {
    const dataToken = url.searchParams.get('t') || '';
    const dataStore = (globalThis.__vsk_ssr_payload_store || {});
    const payload = dataStore[dataToken];
    if (payload) delete dataStore[dataToken];
    return new Response(buildSsrDataScript(payload), {
      status: 200,
      headers: { 'Content-Type': 'application/javascript', 'Cache-Control': 'no-store' },
    });
  }

  // Persisted-store pre-paint payload (buildStorePrePaintPayload) — same
  // token-stash/consume contract as /ssr-data.js, own store so neither handoff
  // can eat the other.
  if (pathname === '/store-init.js') {
    const initToken = url.searchParams.get('t') || '';
    const initStore = (globalThis.__vsk_store_init_payload_store || {});
    const initPayload = initStore[initToken];
    if (initPayload !== undefined) delete initStore[initToken];
    return new Response(initPayload ?? '// no store init', {
      status: 200,
      headers: { 'Content-Type': 'application/javascript', 'Cache-Control': 'no-store' },
    });
  }

${eventsStartLine}
  let mwCtx = { params: {}, url, locals: ${localsSeed}, headers: new Map(request.headers.entries()), cookies: ${cookiesSeed}, request, resolveUrl(u) { return new URL(u, request.url).href; }, set() {}, get() { return undefined; } };
  if (${hasMwLiteral}) {
    mwCtx = {
      request,
      params: {},
      url,
      locals: ${localsSeed},
      headers: new Map(request.headers.entries()),
      cookies: ${cookiesSeed},
      resolveUrl(u) { return new URL(u, request.url).href; },
      set(key, value) { this.locals[key] = value; },
      get(key) { return this.locals[key]; },
    };
  }
${eventsRequestLine}
  // Prerendered pages still run request-time middleware (Next.js parity).
  // Dispatch through the route's generated function, which executes the full
  // inline chain and then returns the static redirect via
  // globalThis.__vesk_serve_prerendered. Chain-less routes redirect directly.
  if (!isDataRequest && __prerendered.has(url.pathname)) {
    for (const route of __routes) {
      if (route.type !== 'ssr' || route.path !== url.pathname || !route.middleware) continue;
      Object.defineProperty(request, Symbol.for('vesk.prerenderStatic'), { value: true });
      return await __invokeRoute(route, request);
    }
    return __servePrerendered(url.pathname);
  }
  if (${hasMwLiteral}) {
    const mwResult = await __executeMw(mwCtx);
    if (mwResult.response) return mwResult.response;
    if (mwResult.rewriteUrl) url.pathname = mwResult.rewriteUrl;
  }
  // A rewrite may land on a prerendered page. If the target has its own
  // middleware chain, dispatch through it so nested middleware runs and the
  // static redirect is still returned. Otherwise serve the static redirect and
  // merge any headers the root middleware queued.
  if (!isDataRequest && __prerendered.has(url.pathname)) {
    for (const route of __routes) {
      if (route.type !== 'ssr' || !route.middleware) continue;
      const params = __sharedMatchPath(route.path, url.pathname);
      if (!params) continue;
      Object.defineProperty(request, Symbol.for('vesk.prerenderStatic'), { value: true });
      return await __invokeRoute(route, request);
    }
    const staticRes = __servePrerendered(url.pathname);
    const pending = mwCtx.__pendingHeaders;
    if (pending) for (const key of Object.keys(pending)) staticRes.headers.set(key, pending[key]);
    return staticRes;
  }
  // Expose root middleware locals to API/SSR handlers (which seed their own
  // ctx.locals from this before running route-level middleware).
  globalThis.__vesk_request = mwCtx;

  for (const route of __routes) {
    const params = __sharedMatchPath(route.path, url.pathname);
    if (!params) continue;

    if (route.type === 'api') {
      return await __invokeRoute(route, request);
    }

    if (route.revalidate && route.revalidate > 0 && !isDataRequest) {
      const cached = __isrCache.get(url.pathname);
      if (cached && Date.now() - cached.ts < route.revalidate * 1000) {
        return new Response(cached.html, {
          status: 200,
          headers: { 'Content-Type': 'text/html', ...cached.headers },
        });
      }
    }

    const response = await __invokeRoute(route, request);

    if (route.revalidate && route.revalidate > 0 && !isDataRequest) {
      const html = await response.clone().text();
      __isrCache.set(url.pathname, { html, headers: Object.fromEntries(response.headers), ts: Date.now() });
    }

    return response;
  }

  return new Response(__defaultNotFoundHtml, {
    status: 404,
    headers: { 'Content-Type': 'text/html' },
  });
  } catch (e) {
    globalThis.fetch = origFetch;
    // Any error that escapes the route (a thrown exception, a bad import, a
    // middleware failure, ...) must not bubble out of handleRequest. On
    // serverless platforms (Vercel, Netlify, Cloudflare) an uncaught throw is
    // surfaced as FUNCTION_INVOCATION_FAILED — Next.js avoids this by wrapping
    // its entry points the same way. Convert it into a proper 500 response.
    return new Response(renderDefaultErrorPage({ url: request.url }), {
      status: 500,
      headers: { 'Content-Type': 'text/html' },
    });
  }
}
`;
}

export interface BundlePlatformOptions {
  /** Keep real node builtins (node:fs, node:path) in the bundle. */
  nodeBuiltins?: boolean;
  outfile: string;
  entry: string;
}

export async function bundlePlatformHandler(options: BundlePlatformOptions): Promise<void> {
  const { nodeBuiltins = false, outfile, entry } = options;
  const { build } = await import('./esbuild-fallback.js');
  const plugins = [];
  if (!nodeBuiltins) {
    plugins.push({
      name: 'empty-node-builtins',
      setup(build: any) {
        const builtins = /^(node:)?(fs|module|path|child_process|os|crypto|net|stream|buffer|events|util|url|querystring|http|https|zlib|tty|async_hooks)$/;
        build.onResolve({ filter: builtins }, (args: any) => {
          return { path: args.path, namespace: 'empty-node' };
        });
        build.onLoad({ filter: /.*/, namespace: 'empty-node' }, (args: any) => {
          // async_hooks needs a usable AsyncLocalStorage shape (constructor +
          // run/getStore), not a callable-Proxy stub — the runtime's
          // per-request SSR data isolation instantiates it.
          if (args.path.endsWith('async_hooks')) {
            return {
              contents: `
export class AsyncLocalStorage {
  run(_store, fn) { return fn(); }
  getStore() { return null; }
  enterWith() {}
  exit(fn) { return fn(); }
}
`,
              loader: 'js',
            };
          }
          const contents = `
const __m = typeof Proxy !== 'undefined' ? new Proxy({}, {
  get(_, key) { return typeof key === 'string' ? () => {} : undefined; },
  has() { return true; },
}) : {};
export default __m;
export const readFileSync = () => {};
export const writeFileSync = () => {};
export const existsSync = () => {};
export const statSync = () => {};
export const realpathSync = () => '';
export const readdirSync = () => {};
export const mkdirSync = () => {};
export const unlinkSync = () => {};
export const rmSync = () => {};
export const copyFileSync = () => {};
export const accessSync = () => {};
// node:module — createRequire is server-only dead code in the browser bundle;
// the stub keeps esbuild from failing on the named import.
export const createRequire = () => () => undefined;
export const join = (...a) => a.join('/');
export const resolve = (...a) => a.join('/');
export const isAbsolute = () => false;
export const dirname = () => '';
export const basename = () => '';
export const extname = () => '';
export const relative = () => '';
export const sep = '/';
export const delimiter = ':';
export const spawnSync = () => ({ status: 0 });
export const execSync = () => '';
`;
          return { contents, loader: 'js' };
        });
      },
    });
  }
  // Edge/neutral targets bundle everything into ESM. CJS dependencies (e.g.
  // qrcode-generator via vesk-qr) can't be bundled as ESM — esbuild rewrites
  // their require() calls into `__require` shims that throw in ESM output.
  // esbuild 0.28's string `external` option does not externalize resolvable
  // bare specifiers (it emits `__require` shims instead), so resolve these
  // packages to empty stub modules. vesk-qr and its optional CJS deps
  // (qrcode-generator, canvas, @zxing/*) are optional at runtime on edge (they
  // fail gracefully), so stubbing them at build time is safe and keeps the
  // bundle valid ESM.
  //
  // Node targets are different: the `createRequire` banner makes the
  // `__require` shim resolve for real, so vesk-qr and its encoder (the CJS
  // `qrcode-generator`) MUST be bundled. A Build Output function ships no
  // package.json deps, and stubbing the encoder makes `buildQrSvg()` throw
  // during SSR (500 on any page that awaits a QR). canvas/@zxing stay
  // stubbed because they are optional and only back raster/scan validation,
  // which degrades gracefully when the decoder is unavailable.
  const qrStubPattern = nodeBuiltins
    ? /^(canvas|@zxing\/(browser|node))(\/|$)/
    : /^(vesk-qr|qrcode-generator|canvas|@zxing\/(browser|node))(\/|$)/;
  plugins.push({
    name: 'stub-optional-qr-packages',
    setup(build: any) {
      build.onResolve(
        { filter: qrStubPattern },
        (args: any) => ({ path: args.path, namespace: 'vesk-edge-stub' }),
      );
      build.onLoad({ filter: /.*/, namespace: 'vesk-edge-stub' }, () => ({
        contents: [
          'export const CofoundrMatrix = undefined;\n',
          'export const generate = undefined;\n',
          'export const Qr = undefined;\n',
          'export const RawHtml = undefined;\n',
          'export const CanvasUnavailableError = undefined;\n',
          'export const InvalidConfigError = undefined;\n',
          'export const QREncodingError = undefined;\n',
          'export const ScanReliabilityError = undefined;\n',
          'export const QRError = undefined;\n',
        ].join(''),
        loader: 'js',
      }));
    },
  });
  const result = await build({
    entryPoints: [entry],
    bundle: true,
    platform: nodeBuiltins ? 'node' : 'neutral',
    format: 'esm',
    target: ['es2022'],
    outfile,
    minify: false,
    sourcemap: false,
    // Edge targets have no node_modules so every package is bundled. Node
    // targets bundle everything too — self-contained functions avoid the
    // "Cannot find package" failures that externalization causes on hosts that
    // don't install dependencies for Build Output API functions.
    // Bundled CJS modules (e.g. pg's internals via slintorm) call
    // require('events') etc. esbuild rewrites those into its `__require`
    // shim, which throws 'Dynamic require of "events" is not supported' in
    // ESM output. Define a real `require` anchored at the bundle URL before
    // the shim initializes so Node loads builtins and node_modules for real.
    // `node:module` stays external (platform: 'node'), so Node resolves it
    // natively at runtime. Edge targets keep the empty-node builtin stubs and
    // must not get this banner (it would collide with their stubbed
    // `createRequire`).
    ...(nodeBuiltins
      ? {
          banner: {
            js:
              'import { createRequire } from "node:module";\n' +
              'const require = createRequire(import.meta.url);\n',
          },
        }
      : {
          // Edge/neutral targets bundle everything into ESM. CJS dependencies
          // (e.g. qrcode-generator via vesk-qr) can't be bundled as ESM —
          // esbuild adds `__require` shims that throw in ESM output. Mark them
          // external so they're left as bare imports instead of `__require`
          // shims. vesk-qr is ESM but internally requires() its CJS deps,
          // which would generate __require shims — externalize it too so its
          // code never enters the bundle. On edge hosts without node_modules
          // these external imports fail at runtime (expected — CJS packages
          // don't run on edge), but the bundle itself is valid ESM.
          external: ['vesk-qr', 'qrcode-generator', 'canvas', '@zxing/browser', '@zxing/node'],
        }),
    logOverride: { 'direct-eval': 'silent' },
    plugins,
  });
  if (result.errors.length > 0) {
    throw new Error(`Platform bundle errors: ${result.errors.map((e: any) => e.text).join(', ')}`);
  }
}

export interface PlatformBuildContext {
  outDir: string;
  ssrRoutes: RouteNode[];
  apiRoutes: ApiRouteNode[];
  prerenderedPaths: string[];
  hasMiddleware: boolean;
  hasEvents?: boolean;
}
