import { readFileSync, existsSync, statSync } from 'node:fs';
import { resolve, dirname, basename } from 'node:path';
import { createHash } from 'node:crypto';
import { brotliCompressSync, gzipSync, constants as zlibConstants } from 'node:zlib';
import { createServer, type IncomingMessage, type ServerResponse, type Server } from 'node:http';
import { fileURLToPath } from 'node:url';
import { createRateLimiter, getClientIp, resolveComponentName, DEFAULT_MAX_BODY_BYTES } from '@vesk/compiler/src/server-codegen';
import { fileImportUrl } from '@vesk/compiler/src/module-url';
import { parseCookies } from '@vesk/compiler/src/server-cookies';
import { toHeadersMap } from '@vesk/runtime/src/request';
import { securityHeaders } from '@vesk/compiler/src/server-utils';
import { cacheControlFor } from '@vesk/adapter/src/asset-hash';
import { reportServerError } from '@vesk/adapter/src/error-report';
import { executeError } from '@vesk/adapter/src/events';
import { resolveWithin, installMdReadHook } from '@vesk/adapter/src/paths';
import { resolveCssUrls, hasBuiltGlobalCss } from '@vesk/adapter/src/css';
import { loadVeskConfig } from '@vesk/adapter/src/load-config';
import { renderDefaultNotFoundPage, renderDefaultErrorPage } from '@vesk/adapter/src/default-pages';
import { installResponsePipeline, negotiateEncoding } from '@vesk/adapter/src/response-pipeline';
import { resolveBoundaryFileForUrl } from '@vesk/adapter/src/ssr-function';
import { makeWebRequest } from '@vesk/adapter/src/web-request';
import { mimeFor } from '@vesk/adapter/src/platform-output';
import {
  buildSsrDataScript,
  deliverMiddlewareResponse,
  deliverResponse,
  errorStatus,
  matchPath,
  resolveRequestUrl,
  toNodeHeaders,
} from '@vesk/adapter/src/server-core';
import { createProdLogger, resolveProdLogSettings } from '@vesk/adapter/src/prod-logs';
import { networkIPv4Addresses } from '@vesk/adapter/src/paths';
import type { SecurityConfig, CompressionConfig, ProdServerOptions, VeskLogsConfig } from '@vesk/adapter/src/types';

// Re-exported so a host embedding the prod server gets the transport types it
// may need to type its own options without reaching into @vesk/types directly.
export type { CompressionConfig, ProdServerOptions };
export { resolveRequestUrl } from '@vesk/adapter/src/server-core';

const __dirname = dirname(fileURLToPath(import.meta.url));

// Cross-module marker on the `Request` handed to a generated SSR function:
// "serve this route's prerendered file instead of rendering it". Registered so
// the function's generated code (a separate module) can read the same symbol.
const PRERENDER_STATIC = Symbol.for('vesk.prerenderStatic');

interface BuildConfigRoute {
  path: string;
  type: 'ssr' | 'api';
  function: string;
  revalidate?: number;
  tags?: string[];
  /** SSR only: the generated function runs a middleware chain around the page. */
  middleware?: boolean;
}

interface BuildConfig {
  version: number;
  [key: string]: unknown;
  middleware: boolean;
  routes: BuildConfigRoute[];
  prerendered?: Array<{ path: string; file: string }>;
  static: {
    prefix: string;
    dir: string;
  };
  actions?: Array<{ id: string; function: string }>;
  /** Emitted assets with content hashes (see Manifest.assets). */
  assets?: { hashed: boolean; client: { file: string; url: string; hash: string; bytes: number; integrity: string } };
  /** Build-time-baked onHead-plugin head snippet for not-found/error pages. */
  headExtra?: string;
  intelligence?: { docsPath: string | null; openapiPaths?: string[] };
}

export async function startProdServer(outDir: string, options?: ProdServerOptions): Promise<Server> {
  const port = options?.port || 3000;
  // All interfaces by default (dev/prod parity); pass host explicitly
  // (e.g. '127.0.0.1') for local-only.
  const host = options?.host || '0.0.0.0';
  const maxBodyBytes = options?.maxBodyBytes || DEFAULT_MAX_BODY_BYTES;
  // Production default: generated handlers consult this to gate error details.
  if (!process.env.NODE_ENV) process.env.NODE_ENV = 'production';
  const staticDir = resolve(outDir, 'static');
  const configPath = resolve(outDir, 'config.json');
  installMdReadHook([resolve(staticDir, 'public')]);

  if (!existsSync(configPath)) {
    console.error(`vesk start: no build found at ${outDir}`);
    console.error('Run "vesk build" first');
    process.exit(1);
  }

  const buildConfig: BuildConfig = JSON.parse(readFileSync(configPath, 'utf-8'));
  // Baked onHead-plugin head snippet (config.json `headExtra`) — applied to
  // pages that render directly here (not-found / error) where no SSR function
  // and no in-process plugin objects exist.
  const bakedHeadExtra: string = buildConfig.headExtra || '';

  const projectDir = resolve(outDir, '..');
  let securityConfig: SecurityConfig = {};
  let mdConfig: Record<string, unknown> | undefined;
  let compressionConfig: CompressionConfig = {};
  let healthCheckEnabled = true;
  let logsConfig: boolean | VeskLogsConfig | undefined;
  let prodLogSettings = resolveProdLogSettings(undefined);
  let log = createProdLogger(prodLogSettings);
  try {
    const config = await loadVeskConfig(projectDir);
    if (config) {
      securityConfig = { security: config.security as SecurityConfig['security'] };
      mdConfig = config.md as Record<string, unknown> | undefined;
      // `compression: false` disables encoding entirely; an object tunes it.
      compressionConfig = config.compression === false ? { enabled: false } : (config.compression || {});
      healthCheckEnabled = config.healthCheck !== false;
      logsConfig = config.logs;
    }
  } catch (e) {
    // Fail closed: keep the secure defaults above and warn loudly — a broken
    // config must never silently disable the app's chosen security policy.
    log.error('failed to load vesk.config — falling back to secure defaults:', e instanceof Error ? e.message : e);
  }
  // Explicit server options win over vesk.config (the CLI passes nothing here,
  // so this is the programmatic path — how tests and embedders configure it).
  if (options?.compression !== undefined) {
    compressionConfig = options.compression === false ? { enabled: false } : options.compression;
  }
  if (options?.healthCheck !== undefined) healthCheckEnabled = options.healthCheck !== false;
  if (options?.logs !== undefined) logsConfig = options.logs;
  prodLogSettings = resolveProdLogSettings(logsConfig);
  log = createProdLogger(prodLogSettings);
  log.info(`serving from ${outDir}`);
  if (mdConfig) {
    try {
      const { configureMd } = await import('@vesk/runtime/src/md') as { configureMd: (p?: unknown) => void };
      configureMd(mdConfig);
    } catch { /* runtime md module unavailable — keep default escape policy */ }
  }

  let rateLimiter: { check: (ip: string) => boolean } | null = null;
  if (securityConfig?.rateLimit) {
    const rlConfig = securityConfig.rateLimit;
    rateLimiter = createRateLimiter({ windowMs: rlConfig.windowMs || 60000, max: rlConfig.max || 100, trustProxy: !!securityConfig?.trustProxy });
  }

  let securityHeadersFn: ((config: Record<string, unknown>) => Record<string, string>) | null = null;
  try {
    securityHeadersFn = securityHeaders;
  } catch {
    // security headers not available
  }

  let middlewareMod: { execute: (ctx: Record<string, unknown>) => Promise<{ response: Response | null; rewriteUrl: string | null }> } | null = null;
  const mwPath = resolve(outDir, 'server', 'middleware.js');
  if (existsSync(mwPath)) {
    try {
      middlewareMod = await import(fileImportUrl(mwPath, Date.now())) as { execute: (ctx: Record<string, unknown>) => Promise<{ response: Response | null; rewriteUrl: string | null }> };
    } catch {
      // ignore
    }
  }

  interface EventsModule {
    onError?: (err: unknown, base?: Record<string, unknown>) => unknown;
    executeStart?: (base?: Record<string, unknown>) => Promise<void>;
    executeRequest?: (base?: Record<string, unknown>) => Promise<void>;
    executeStop?: (base?: Record<string, unknown>) => Promise<void>;
  }
  let eventsMod: EventsModule | null = null;
  const eventsPath = resolve(outDir, 'server', 'events.js');
  if (existsSync(eventsPath)) {
    try {
      eventsMod = await import(fileImportUrl(eventsPath, Date.now())) as EventsModule;
    } catch {
      // ignore
    }
  }

  interface SsrFunctionModule {
    handle: (req: Request) => Promise<Response>;
    handleAction?: (req: Request, id: string) => Promise<Response>;
  }

  const functionCache = new Map<string, SsrFunctionModule>();
  /** Import failures, kept so the same broken module is not re-imported per request. */
  const functionFailures = new Map<string, unknown>();

  /**
   * Load a generated function module.
   *
   * Returns null both for "no such file" and for "the file exists but could not
   * be imported", and the caller cannot tell them apart — which turned a route
   * with a bad import into a **404 with no diagnostic anywhere**. A missing
   * export or an unresolvable dependency is a build bug, and the only evidence
   * was an empty 404. `functionFailure` records what happened so the request
   * path can answer 500 and log it, which is what a broken route is.
   */
  function functionFailure(funcPath: string): unknown {
    return functionFailures.get(funcPath);
  }

  const prerenderedEntries = buildConfig.prerendered || [];
  const prerenderedByPath = new Map<string, { path: string; file: string }>(
    prerenderedEntries.map((entry) => [entry.path, entry]),
  );
  const prerenderedHtmlCache = new Map<string, Uint8Array>();
  const prerenderedEtags = new Map<string, string>();
  const prerenderedLengths = new Map<string, number>();
  const prerenderedBrCache = new Map<string, Buffer>();
  const prerenderedGzipCache = new Map<string, Buffer>();
  for (const entry of prerenderedEntries) {
    const htmlPath = resolve(outDir, entry.file);
    if (existsSync(htmlPath)) {
      const body = new Uint8Array(readFileSync(htmlPath));
      const raw = Buffer.from(body);
      prerenderedHtmlCache.set(entry.path, body);
      prerenderedLengths.set(entry.path, raw.byteLength);
      prerenderedEtags.set(entry.path, `"${createHash('sha1').update(raw).digest('base64').slice(0, 27)}"`);
      // Precompressed copies are built on first request, not at boot: a large
      // prerendered set would otherwise block startup for seconds, and most
      // documents are only ever requested in one encoding. See
      // `prerenderedEncoded`.
    }
  }

  /**
   * Lazily compress a prerendered document for one coding and cache the result.
   * Build-on-first-use keeps startup independent of how many pages were
   * prerendered while still amortising the cost across every later request.
   */
  function prerenderedEncoded(pathname: string, encoding: 'br' | 'gzip', body: Uint8Array): Buffer | null {
    const cache = encoding === 'br' ? prerenderedBrCache : prerenderedGzipCache;
    const cached = cache.get(pathname);
    if (cached) return cached;
    try {
      const raw = Buffer.from(body.buffer, body.byteOffset, body.byteLength);
      const encoded = encoding === 'br'
        ? brotliCompressSync(raw, { params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 4 } })
        : gzipSync(raw, { level: 6 });
      cache.set(pathname, encoded);
      return encoded;
    } catch {
      return null;
    }
  }

  /**
   * Read a prerendered document once, then serve the exact build bytes from
   * memory. This removes exists/stat/read work from every static request.
   * Missing files remain cache misses and fall through to normal SSR/API
   * dispatch instead of becoming false 404s.
   *
   * Validators and lengths are computed once at boot; encoded copies are built
   * lazily (see `prerenderedEncoded`). Serving the chosen representation here
   * means the response pipeline copies bytes instead of hashing and
   * re-compressing the document on every request. `acceptEncoding` is optional
   * because the generated SSR function can call `__vesk_serve_prerendered`
   * without transport headers — that path still gets the cached bytes and
   * validator.
   */
  function prerenderedResponse(pathname: string, acceptEncoding?: string): Response | null {
    const entry = prerenderedByPath.get(pathname);
    if (!entry) return null;

    let body = prerenderedHtmlCache.get(pathname);
    if (!body) {
      const htmlPath = resolve(outDir, entry.file);
      if (!existsSync(htmlPath)) return null;
      const raw = Buffer.from(readFileSync(htmlPath));
      body = new Uint8Array(raw);
      prerenderedHtmlCache.set(pathname, body);
      prerenderedLengths.set(pathname, raw.byteLength);
      if (!prerenderedEtags.has(pathname)) {
        prerenderedEtags.set(pathname, `"${createHash('sha1').update(raw).digest('base64').slice(0, 27)}"`);
      }
    }

    const rawLength = prerenderedLengths.get(pathname) ?? body.byteLength;
    const etag = prerenderedEtags.get(pathname);
    const headers: Record<string, string> = {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Length': String(rawLength),
    };
    if (etag) headers.ETag = etag;
    // Above the compression threshold the response bytes depend on the client's
    // Accept-Encoding, even when this particular client gets identity. Announce
    // it here rather than relying on the pipeline: once a precompressed copy is
    // chosen the pipeline sees Content-Encoding and (correctly) stops treating
    // the representation as variable, so it would no longer add Vary.
    if (rawLength >= 1024) headers.Vary = 'Accept-Encoding';

    // Serve a cached precompressed copy when the client accepts one. This keeps
    // the response pipeline from re-compressing (and re-hashing) the same
    // document on every request: the bytes are produced once, lazily, and
    // reused. Documents below the compression threshold stay identity.
    if (rawLength >= 1024) {
      const encoding = negotiateEncoding(acceptEncoding);
      if (encoding) {
        const encoded = prerenderedEncoded(pathname, encoding, body);
        if (encoded) {
          headers['Content-Encoding'] = encoding;
          headers['Content-Length'] = String(encoded.byteLength);
          return new Response(encoded as unknown as BodyInit, { status: 200, headers });
        }
      }
    }

    return new Response(body as unknown as BodyInit, { status: 200, headers });
  }

  function hasPrerendered(pathname: string): boolean {
    return prerenderedByPath.has(pathname);
  }

  // Generated SSR functions call this from inside the middleware onion: a
  // prerendered page must still run request-time middleware (cookies, auth,
  // rewrites) before its static HTML is returned.
  (globalThis as Record<string, unknown>).__vesk_serve_prerendered = (pathname: string) => prerenderedResponse(pathname);

  async function loadFunction(funcPath: string): Promise<SsrFunctionModule | null> {
    if (functionCache.has(funcPath)) return functionCache.get(funcPath)!;
    if (functionFailures.has(funcPath)) return null;
    const fullPath = resolve(outDir, funcPath);
    if (!existsSync(fullPath)) return null;
    try {
      const mod = await import(fileImportUrl(fullPath, Date.now())) as SsrFunctionModule;
      functionCache.set(funcPath, mod);
      return mod;
    } catch (e) {
      log.error(`failed to load ${funcPath}:`, e instanceof Error ? e.message : e);
      functionFailures.set(funcPath, e);
      return null;
    }
  }

  /**
   * Dispatch a middleware rewrite from inside a generated API/SSR function.
   *
   * Route-level middleware runs *inside* the generated function, after the
   * server already picked the source route. Returning the source response
   * (the old behaviour) silently ignored `next("/target")`; this re-enters the
   * route table for the rewrite target. The target request carries an internal
   * marker so its generated wrapper skips middleware — root middleware has
   * already wrapped this request, and the source route's middleware owns the
   * onion.
   */
  async function dispatchRewrite(rewrite: string, request: Request): Promise<Response> {
    const target = new URL(rewrite, request.url);
    const method = (request.method || 'GET').toUpperCase();
    const hasBody = method !== 'GET' && method !== 'HEAD';
    const targetRequest = new Request(target.href, hasBody
      ? ({ method, headers: request.headers, body: request.body, duplex: 'half' } as RequestInit & { duplex: 'half' })
      : { method, headers: request.headers });
    Object.defineProperty(targetRequest, '__veskSkipMiddleware', { value: true });
    const wantsPrerenderStatic = (request as unknown as Record<symbol, unknown>)[PRERENDER_STATIC] === true;
    if (wantsPrerenderStatic) {
      Object.defineProperty(targetRequest, PRERENDER_STATIC, { value: true });
    }

    // A rewrite may land on a prerendered page: serve its static file instead
    // of rendering the target again. Data requests (SPA navigation) skip this
    // and go to the target's SSR function so they still receive JSON.
    if (wantsPrerenderStatic) {
      const staticTarget = prerenderedResponse(target.pathname, String(request.headers.get('accept-encoding') || ''));
      if (staticTarget) return staticTarget;
    }

    const notFound = new Response(JSON.stringify({ error: 'Rewrite target not found' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json' },
    });

    if (target.pathname === '/api' || target.pathname.startsWith('/api/')) {
      for (const route of buildConfig.routes) {
        if (route.type !== 'api') continue;
        if (!matchPath(route.path, target.pathname)) continue;
        const mod = await loadFunction(route.function);
        if (!mod) {
          return functionFailure(route.function)
            ? new Response(JSON.stringify({ error: 'Internal Server Error' }), { status: 500, headers: { 'Content-Type': 'application/json' } })
            : notFound;
        }
        return await mod.handle(targetRequest);
      }
      return notFound;
    }

    for (const route of buildConfig.routes) {
      if (route.type !== 'ssr') continue;
      if (!matchPath(route.path, target.pathname)) continue;
      const mod = await loadFunction(route.function);
      if (!mod) {
        return functionFailure(route.function)
          ? new Response('Internal Server Error', { status: 500, headers: { 'Content-Type': 'text/plain' } })
          : notFound;
      }
      return await mod.handle(targetRequest);
    }
    return notFound;
  }
  (globalThis as Record<string, unknown>).__vesk_dispatch_rewrite = dispatchRewrite;

  function getClientIpFromReq(req: IncomingMessage): string {
    const ip = getClientIp({ headers: req.headers } as Record<string, unknown>, securityConfig?.trustProxy || false);
    return ip === 'unknown' ? (req.socket?.remoteAddress || 'unknown') : ip;
  }

  const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const url = resolveRequestUrl(req, port, !!securityConfig?.trustProxy);
    (globalThis as Record<string, unknown>).__vesk_ssr_base_url = url.origin;
    const requestStartedAt = Date.now();
    if (prodLogSettings.requests) {
      res.once('finish', () => {
        log.request(req.method || 'GET', url.pathname, res.statusCode, Date.now() - requestStartedAt);
      });
    }

    // Liveness probe. Deliberately the FIRST thing in the handler, ahead of the
    // rate limiter, middleware and the pipeline below:
    //  - a probe that can be answered 429 is indistinguishable from a dead
    //    server to an orchestrator, which then restarts a healthy pod;
    //  - it must not be rewritten or authed by user middleware;
    //  - it must never be encoded or tagged — a load balancer revalidating a
    //    cached "ok" is testing its own cache, not this process.
    if (healthCheckEnabled && (url.pathname === '/healthz' || url.pathname === '/_vesk/healthz')) {
      const probe = JSON.stringify({ status: 'ok', uptime: Math.floor(process.uptime()) });
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': String(Buffer.byteLength(probe)),
        'Cache-Control': 'no-store',
      });
      res.end(probe);
      return;
    }

    if (rateLimiter) {
      const clientIp = getClientIpFromReq(req);
      if (!rateLimiter.check(clientIp)) {
        const retryAfter = Math.ceil((securityConfig?.rateLimit?.windowMs || 60000) / 1000);
        res.writeHead(429, { 'Content-Type': 'application/json', 'Retry-After': String(retryAfter) });
        res.end(JSON.stringify({ error: 'Too Many Requests' }));
        return;
      }
    }

    const origWriteHead = res.writeHead.bind(res);
    let secHeadersApplied = false;
    res.writeHead = ((statusCode: number, headers?: Record<string, string | number>) => {
      if (!secHeadersApplied && securityHeadersFn) {
        secHeadersApplied = true;
        const sh = securityHeadersFn({ security: (securityConfig?.security as Record<string, unknown>) || {} });
        headers = { ...sh, ...headers };
      }
      return origWriteHead(statusCode, headers as Record<string, string | number>);
    }) as typeof res.writeHead;

    // Per-request security overrides (`request.setCsp()`, `.setSecurityHeader()`,
    // `.setRateLimit()`, `.setCsrf()`) accumulate in the runtime's
    // AsyncLocalStorage bag. The server cannot import the runtime directly (it
    // is injected into generated code as a string), so it reads the bridge it
    // registers on globalThis. Without this every one of those setters was a
    // silent no-op.
    const securityBridge = (globalThis as Record<string, unknown>).__vesk_security as {
      run?: <T>(fn: () => T) => T;
      get?: () => Record<string, unknown> | null;
    } | undefined;
    // Rate limiting is enforced BEFORE the handler runs, so a per-request
    // limit set inside the handler cannot apply to this same request. It is
    // surfaced here for the next request on the connection-independent bag;
    // the global limit configured in vesk.config is what gates this one.
    // Wrap a handler call so overrides it records land in a fresh bag that is
    // still readable when the response is written. Falls back to a pass-through
    // when the runtime has not registered its bridge.
    const securityRun = securityBridge?.run;
    const withSecurityScope = securityRun
      ? (fn: () => Promise<Response>): Promise<Response> => securityRun!(fn)
      : (fn: () => Promise<Response>): Promise<Response> => fn();
    const applyOverrideHeaders = (headers: Record<string, string | number>): Record<string, string | number> => {
      const overrides = securityBridge?.get?.();
      if (!overrides) return headers;
      const next: Record<string, string | number> = { ...headers };
      if (typeof overrides.contentSecurityPolicy === 'string') {
        next['Content-Security-Policy'] = overrides.contentSecurityPolicy;
      }
      const custom = overrides.customHeaders as Record<string, string | false> | undefined;
      if (custom) {
        for (const [name, value] of Object.entries(custom)) {
          if (value === false) delete next[name];
          else next[name] = value;
        }
      }
      return next;
    };
    const origWriteHead2 = res.writeHead.bind(res);
    let overridesApplied = false;
    res.writeHead = ((statusCode: number, headers?: Record<string, string | number>) => {
      if (!overridesApplied) {
        overridesApplied = true;
        headers = applyOverrideHeaders((headers || {}) as Record<string, string | number>);
      }
      return origWriteHead2(statusCode, headers as Record<string, string | number>);
    }) as typeof res.writeHead;

    // Installed LAST so it wraps the two header decorators above: its captured
    // `writeHead` is their wrapper, so security headers and per-request
    // overrides are still merged in — once, at flush time. One install covers
    // every response the handler produces (static files, SSR HTML, API JSON,
    // middleware short-circuits), so no call site can be missed.
    installResponsePipeline(res, req, {
      compress: compressionConfig.enabled !== false,
      compressThreshold: compressionConfig.threshold,
      brotliQuality: compressionConfig.brotliQuality,
      gzipLevel: compressionConfig.gzipLevel,
      etag: compressionConfig.etag !== false,
    });

    const publicDir = resolve(staticDir, 'public');
    const rootFile = url.pathname.length > 1 ? resolveWithin(publicDir, url.pathname.slice(1)) : null;
    if (rootFile && existsSync(rootFile) && statSync(rootFile).isFile()) {
      res.writeHead(200, { 'Content-Type': mimeFor(rootFile) });
      res.end(readFileSync(rootFile));
      return;
    }

    const docsPath = buildConfig.intelligence?.docsPath;
    if (docsPath && url.pathname === docsPath) {
      const docsFile = resolveWithin(publicDir, `${docsPath.slice(1)}/index.html`);
      if (docsFile && existsSync(docsFile) && statSync(docsFile).isFile()) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
        res.end(readFileSync(docsFile));
        return;
      }
    }

    if (url.pathname === '/ssr-data.js') {
      const token = url.searchParams.get('t') || '';
      const store = (globalThis as Record<string, unknown>).__vsk_ssr_payload_store as Record<string, { props?: Record<string, unknown>; ssrData?: Record<string, unknown> }> | undefined;
      const payload = store?.[token];
      if (payload) delete store[token];
      res.writeHead(200, { 'Content-Type': 'application/javascript', 'Cache-Control': 'no-store' });
      res.end(buildSsrDataScript(payload));
      return;
    }

    // Persisted-store pre-paint payload (buildStorePrePaintPayload), stashed by
    // storeInitScriptGlobal under its own token store so consuming one never
    // eats the page's /ssr-data.js handoff. Served once, consumed-and-deleted.
    if (url.pathname === '/store-init.js') {
      const token = url.searchParams.get('t') || '';
      const store = (globalThis as Record<string, unknown>).__vsk_store_init_payload_store as Record<string, string> | undefined;
      const payload = store?.[token];
      if (payload) delete store[token];
      res.writeHead(200, { 'Content-Type': 'application/javascript', 'Cache-Control': 'no-store' });
      res.end(payload ?? '// no store init');
      return;
    }

    // Stable alias for the client runtime: the file on disk is content-hashed in
    // production, so the name is resolved from the manifest rather than assumed.
    if (url.pathname === '/_vesk/runtime.js') {
      const clientFile = buildConfig?.assets?.client?.file || 'client.js';
      const clientPath = resolve(staticDir, clientFile);
      if (existsSync(clientPath)) {
        res.writeHead(200, {
          'Content-Type': 'application/javascript',
          'Cache-Control': cacheControlFor(clientFile, false),
        });
        res.end(readFileSync(clientPath));
        return;
      }
    }

    if (url.pathname.startsWith('/_vesk/static/')) {
      const relPath = url.pathname.slice('/_vesk/static/'.length);
      const staticPath = resolveWithin(staticDir, relPath);
      if (!staticPath) {
        res.writeHead(403); res.end('Forbidden'); return;
      }
      if (existsSync(staticPath) && statSync(staticPath).isFile()) {
        res.writeHead(200, {
          'Content-Type': mimeFor(staticPath),
          // A content-hashed name can never change meaning, so it is immutable
          // for a year; anything unhashed must be revalidated or a deploy would
          // serve stale JS forever.
          'Cache-Control': cacheControlFor(basename(staticPath), false),
        });
        res.end(readFileSync(staticPath));
        return;
      }
    }

    const requestCookies = parseCookies(String(req.headers.cookie || ''));
    if (url.pathname === '/_vesk/middleware' && middlewareMod) {
      const targetPath = url.searchParams.get('path') || '/';
      const targetUrl = new URL(targetPath, url.origin);
      const middlewareRequest = new Request(targetUrl.href, {
        method: 'GET',
        headers: Object.fromEntries(toHeadersMap(req.headers)),
      });
      const mwEndpointCtx = {
        request: middlewareRequest,
        params: {},
        url: targetUrl,
        locals: Object.assign({}, (globalThis as Record<string, unknown>).__vesk_server_ctx || {}),
        headers: toHeadersMap(req.headers),
        cookies: requestCookies,
        set(key: string, value: unknown) { (this.locals as Record<string, unknown>)[key] = value; },
        get(key: string) { return (this.locals as Record<string, unknown>)[key]; },
      };
      const mwResult = await middlewareMod.execute(mwEndpointCtx);
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      if (mwResult.response) {
        const location = mwResult.response.headers.get('location') || mwResult.response.headers.get('Location');
        if (location) {
          res.end(JSON.stringify({ redirect: location }));
          return;
        }
      }
      res.end(JSON.stringify(mwResult.rewriteUrl ? { rewrite: mwResult.rewriteUrl } : { allow: true }));
      return;
    }

    let mwCtx: Record<string, unknown>;
    const serverStore = (globalThis as Record<string, unknown>).__vesk_server_ctx as Record<string, unknown> | undefined;
    if (middlewareMod) {
      mwCtx = {
        request: new Request(url.href, { headers: Object.fromEntries(toHeadersMap(req.headers)), method: req.method || 'GET' }),
        params: {},
        url,
        locals: Object.assign({}, serverStore || {}),
        headers: toHeadersMap(req.headers),
        cookies: requestCookies,
        set(key: string, value: unknown) { (this.locals as Record<string, unknown>)[key] = value; },
        get(key: string) { return (this.locals as Record<string, unknown>)[key]; },
      };
    } else {
      mwCtx = {
        params: {},
        url,
        locals: Object.assign({}, serverStore || {}),
        headers: toHeadersMap(req.headers),
        cookies: requestCookies,
        request: null,
        set() {},
        get() { return undefined; },
      };
    }
    if (eventsMod) {
      try {
        await eventsMod.executeRequest?.(mwCtx);
      } catch (e) {
        log.error('request: onRequest error:', e instanceof Error ? e.message : e);
      }
    }

    // Prerendered documents run their route's middleware chain and then return
    // the static file, matching Next.js: middleware executes on every request,
    // even for statically generated pages. This happens before the root-only
    // `server/middleware.js` so the root middleware is not executed twice (the
    // generated function's chain already contains it). SPA data requests
    // (`x-vesk-data`) stay dynamic: they need JSON, not HTML.
    const isDataRequest = req.headers['x-vesk-data'] === '1';
    if (!isDataRequest && hasPrerendered(url.pathname)) {
      const route = buildConfig.routes.find(r => r.type === 'ssr' && r.middleware && matchPath(r.path, url.pathname));
      if (route) {
        const mod = await loadFunction(route.function);
        if (!mod) {
          res.writeHead(500, { 'Content-Type': 'text/plain' });
          res.end('Internal Server Error');
          return;
        }
        const params = matchPath(route.path, url.pathname) || {};
        const webRequest = makeWebRequest(req, url.href, maxBodyBytes, params);
        Object.defineProperty(webRequest, PRERENDER_STATIC, { value: true });
        const prevReq = (globalThis as Record<string, unknown>).__vesk_request;
        (globalThis as Record<string, unknown>).__vesk_request = mwCtx;
        try {
          const response = await withSecurityScope(() => mod.handle(webRequest));
          await deliverResponse(res, response);
        } finally {
          (globalThis as Record<string, unknown>).__vesk_request = prevReq;
        }
        return;
      }
      const staticResponse = prerenderedResponse(url.pathname, String(req.headers['accept-encoding'] || ''));
      if (staticResponse) {
        await deliverResponse(res, staticResponse);
        return;
      }
    }

    if (middlewareMod) {
      const mwResult = await middlewareMod.execute(mwCtx);
      if (mwResult.response) {
        await deliverMiddlewareResponse(res, mwResult.response);
        return;
      }
      if (mwResult.rewriteUrl) {
        url.pathname = mwResult.rewriteUrl;
      }
    }

    // A rewrite may land on a prerendered page. If the target has its own
    // middleware chain, dispatch through it so nested middleware runs and the
    // static HTML is still returned (marked prerender-static). If it has no
    // chain, serve the static file directly and merge any headers the root
    // middleware queued.
    if (!isDataRequest && hasPrerendered(url.pathname)) {
      const route = buildConfig.routes.find(r => r.type === 'ssr' && r.middleware && matchPath(r.path, url.pathname));
      if (route) {
        const mod = await loadFunction(route.function);
        if (!mod) {
          res.writeHead(500, { 'Content-Type': 'text/plain' });
          res.end('Internal Server Error');
          return;
        }
        const params = matchPath(route.path, url.pathname) || {};
        const webRequest = makeWebRequest(req, url.href, maxBodyBytes, params);
        Object.defineProperty(webRequest, PRERENDER_STATIC, { value: true });
        const prevReq = (globalThis as Record<string, unknown>).__vesk_request;
        (globalThis as Record<string, unknown>).__vesk_request = mwCtx;
        try {
          const response = await withSecurityScope(() => mod.handle(webRequest));
          await deliverResponse(res, response);
        } finally {
          (globalThis as Record<string, unknown>).__vesk_request = prevReq;
        }
        return;
      }
      const staticTarget = prerenderedResponse(url.pathname, String(req.headers['accept-encoding'] || ''));
      if (staticTarget) {
        const pending = mwCtx.__pendingHeaders as Record<string, string> | undefined;
        if (pending) {
          for (const [name, value] of Object.entries(pending)) staticTarget.headers.set(name, value);
        }
        await deliverResponse(res, staticTarget);
        return;
      }
    }
    // Expose root middleware locals to API/SSR handlers (which seed their own
    // ctx.locals from this before running route-level middleware).
    //
    // Scoped to this request: an SSR render can `fetch()` its own API route,
    // which re-enters this handler. Without restoring, that nested request's
    // context (params: {}) stays installed and every later pass of the outer
    // render reads the wrong params.
    const __outerRequest = (globalThis as Record<string, unknown>).__vesk_request;
    (globalThis as Record<string, unknown>).__vesk_request = mwCtx;
    try {

    if (url.pathname.startsWith('/_vesk/action/')) {
      const actionId = url.pathname.replace('/_vesk/action/', '');
      const actionEntry = buildConfig.actions && buildConfig.actions.find(a => a.id === actionId);
      if (!actionEntry) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'Action not found' }));
        return;
      }
      const mod = await loadFunction(actionEntry.function);
      if (!mod || !mod.handleAction) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'Action not found' }));
        return;
      }
      try {
        const webRequest = makeWebRequest(req, url.href, maxBodyBytes);
        const handleAction = mod.handleAction!.bind(mod);
        const response = await withSecurityScope(() => handleAction(webRequest, actionId));
        await deliverResponse(res, response);      } catch (e) {
        const status = errorStatus(e, 500);
        const message = status === 500 && process.env.NODE_ENV === 'production'
          ? 'Internal Server Error'
          : e instanceof Error ? e.message : String(e);
        res.writeHead(status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: message }));
      }
      return;
    }

    if (url.pathname.startsWith('/api')) {
      for (const route of buildConfig.routes) {
        if (route.type === 'api') {
          const params = matchPath(route.path, url.pathname);
          if (params) {
            const mod = await loadFunction(route.function);
            if (!mod) {
              // The route matched, so a 404 would be a lie: the handler is
              // there and could not be loaded.
              if (functionFailure(route.function)) {
                res.writeHead(500, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'Internal Server Error' }));
                return;
              }
              continue;
            }
            try {
              const webRequest = makeWebRequest(req, url.href, maxBodyBytes, params);
              const response = await withSecurityScope(() => mod.handle(webRequest));
              await deliverResponse(res, response);
              return;
            } catch (e) {
              const status = errorStatus(e, 500);
              res.writeHead(status, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ error: status === 500 ? 'Internal Server Error' : e instanceof Error ? e.message : String(e) }));
              return;
            }
          }
        }
      }
    }

    // `startProdServer` is often pointed at a nested build directory such as
    // `.vesk/prod-test`. In that case `projectDir` is `.vesk`, but the boundary
    // source still lives at `<repo>/app` — without the parent fallback every
    // hard-load 404 silently used the built-in page instead of `not-found.vsk`.
    const localAppDir = resolve(projectDir, 'app');
    const appDir = existsSync(localAppDir) ? localAppDir : resolve(projectDir, '..', 'app');
    const pageCssUrls = resolveCssUrls({
      enabled: hasBuiltGlobalCss(outDir),
      outDir,
    });

    /**
     * Render the boundary that owns `url.pathname`.
     *
     * Deepest-match over the URL's directories, not a hard read of the root
     * file: `app/admin/not-found.vsk` is the boundary for `/admin/*`, and the
     * root one is the fallback. The generated SSR function does the same walk at
     * build time (`resolveNotFoundFile`) and renders the boundary itself inside
     * the layout stack; this path is what remains for an unmatched URL, for a
     * route with no layout (which streams, so its status is already committed),
     * and for an error thrown outside a page's own try block.
     */
    const boundaryCache = new Map<string, string | null>();
    async function renderBoundaryFile(file: 'not-found.vsk' | 'error.vsk', pathname: string, props: Record<string, unknown>): Promise<string | null> {
      const boundaryPath = resolveBoundaryFileForUrl(pathname, appDir, file);
      if (!boundaryPath) return null;
      const key = `${file}:${boundaryPath}`;
      let html = boundaryCache.has(key) ? boundaryCache.get(key)! : null;
      if (html === null) {
        try {
          const runtimePath = resolve(outDir, 'server', 'runtime.js');
          const { renderFullPage, storeDataScriptGlobal } = await import(fileImportUrl(runtimePath)) as { renderFullPage: (source: string, componentName: string, props: Record<string, unknown>, registry: Map<string, Function>, options: Record<string, unknown>) => Promise<string>; storeDataScriptGlobal: (payload: unknown) => string | null };
          const src = readFileSync(boundaryPath, 'utf-8');
          const compName = resolveComponentName(src) || (file === 'error.vsk' ? 'Error' : 'NotFound');
          html = await renderFullPage(src, compName, props, new Map(), { hydrate: true, cssUrls: pageCssUrls, clientScriptUrl: buildConfig?.assets?.client?.url || '/_vesk/static/client.js', clientScriptIntegrity: buildConfig?.assets?.client?.integrity, security: securityConfig?.security || {}, externalDataScript: storeDataScriptGlobal, sourcePath: boundaryPath, headExtra: bakedHeadExtra });
        } catch {
          return null;
        }
      }
      return html;
    }

    let notFoundHtml: string | null = null;
    {
      const rendered = await renderBoundaryFile('not-found.vsk', url.pathname, { params: {}, url: url.pathname });
      notFoundHtml = rendered;
    }

    for (const route of buildConfig.routes) {
      if (route.type === 'ssr') {
        const params = matchPath(route.path, url.pathname);
        if (params) {
          const mod = await loadFunction(route.function);
            if (mod) {
              const webRequest = makeWebRequest(req, url.href, maxBodyBytes, params);
              // During SSR, fetch() with a relative URL (e.g. '/api/student') throws
              // because undici requires an absolute URL and there is no browser
              // origin to resolve against. Wrap globalThis.fetch for the duration
              // of the SSR render so relative API calls resolve against the
              // request's origin — matching what the client does automatically.
              const origin = new URL(url.href).origin;
              const origFetch = globalThis.fetch;
              globalThis.fetch = async (input, init) => {
                if (typeof input === 'string' && input.startsWith('/')) {
                  input = origin + input;
                }
                return origFetch(input as any, init);
              };
              try {
                let cachedResult: { html: string; headers: Record<string, string> } | null = null;
              if (route.revalidate && route.revalidate > 0) {
                const { pageIsr } = await import('@vesk/runtime/src/index-server') as unknown as { pageIsr: (path: string, fn: () => Promise<{ html: string; headers: Record<string, string> }>, opts: { revalidate: number; tags: string[] }) => Promise<{ html: string; headers: Record<string, string> } | null> };
                cachedResult = await pageIsr(url.pathname, async () => {
                  const response = await withSecurityScope(() => mod.handle(webRequest));
                  return { html: await response.text(), headers: Object.fromEntries(response.headers) };
                }, { revalidate: route.revalidate, tags: route.tags || [] });
              }

              if (cachedResult) {
                res.writeHead(200, cachedResult.headers || { 'Content-Type': 'text/html' });
                res.end(cachedResult.html);
                return;
              }

              const response = await withSecurityScope(() => mod.handle(webRequest));
              const headers = toNodeHeaders(response);
              if (!headers['content-type'] && !headers['Content-Type']) headers['Content-Type'] = 'text/html';
              await deliverResponse(res, response, headers);
              return;
            } catch (e) {
              const err = e instanceof Error ? e : new Error(String(e));
              if (err.name === 'Redirect') {
                const redirect = err as Error & { url?: unknown; status?: unknown };
                res.writeHead(Number(redirect.status) || 302, { Location: typeof redirect.url === 'string' ? redirect.url : '/' });
                res.end();
                return;
              }
              if (err.name === 'NotFoundError') {
                res.writeHead(404, { 'Content-Type': 'text/html' });
                res.end(notFoundHtml || renderDefaultNotFoundPage({ url: url.pathname, headExtra: bakedHeadExtra }));
                return;
              }
              log.error('ssr error:', err.message);
              // Two seams, both best-effort: a plugin's `onError` (dev-style
              // plugin objects don't exist here) and `_events.ts`'s, which IS
              // baked into the production build.
              await reportServerError(err, {
                url: url.pathname + url.search,
                routePath: route.path,
                target: 'node',
                status: 500,
                buildConfig,
              });
              if (eventsMod) {
                await executeError(err, { url: url.href, routePath: route.path, target: 'node', status: 500 }, eventsMod);
              }
              // Same nearest-boundary walk as not-found above. This is the last resort for a
              // throw the generated function could not absorb — a layout render
              // failure, or the error boundary itself failing — and it must pick
              // the boundary that owns the URL, not the root one.
              const expose = process.env.NODE_ENV !== 'production';
              const errorHtml = await renderBoundaryFile('error.vsk', url.pathname, {
                error: expose ? err.message : 'Internal Server Error',
                stack: expose ? err.stack : '',
                statusCode: 500,
                url: url.pathname,
              });
              res.writeHead(500, { 'Content-Type': 'text/html' });
              res.end(errorHtml || renderDefaultErrorPage({ message: process.env.NODE_ENV !== 'production' ? err.message : undefined, url: url.pathname, headExtra: bakedHeadExtra }));
              return;
            } finally {
              globalThis.fetch = origFetch;
            }
          }
        }
      }
    }

    res.writeHead(404, { 'Content-Type': 'text/html' });
    res.end(notFoundHtml || renderDefaultNotFoundPage({ url: url.pathname, headExtra: bakedHeadExtra }));
    } finally {
      (globalThis as Record<string, unknown>).__vesk_request = __outerRequest;
    }
  });

  try {
    await eventsMod?.executeStart?.({ server, port, host });
  } catch (e) {
    log.error('onStart error:', e instanceof Error ? e.message : e);
  }

  server.on('close', () => {
    void (async () => {
      try {
        await eventsMod?.executeStop?.({ server, port, host });
      } catch (e) {
        log.error('stop: onStop error:', e instanceof Error ? e.message : e);
      }
    })();
  });

  let shuttingDown = false;
  function shutdown(signal: string): void {
    if (shuttingDown) return;
    shuttingDown = true;
    log.info(`stop: received ${signal}, closing…`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  }
  // Named handlers so they can be detached on close. Without this every
  // start/stop cycle leaks two process listeners, which is a hard crash
  // (MaxListenersExceededWarning → throw) once a host restarts the server more
  // than five times — the shape every test harness and hot-restarting dev
  // wrapper uses.
  const onSigint = () => shutdown('SIGINT');
  const onSigterm = () => shutdown('SIGTERM');
  process.on('SIGINT', onSigint);
  process.on('SIGTERM', onSigterm);
  server.once('close', () => {
    process.off('SIGINT', onSigint);
    process.off('SIGTERM', onSigterm);
  });

  server.listen(port, host, () => {
    log.info(`production server at \x1b[36mhttp://localhost:${port}\x1b[0m \x1b[2m(listening on ${host})\x1b[0m`);
    if (host === '0.0.0.0' || host === '::') {
      for (const ip of networkIPv4Addresses()) {
        log.info(`network:   \x1b[36mhttp://${ip}:${port}\x1b[0m`);
      }
    }
    if (buildConfig.intelligence?.docsPath) {
      log.info(`api docs live at \x1b[36mhttp://localhost:${port}${buildConfig.intelligence.docsPath}\x1b[0m`);
    }
  });

  return server;
}
