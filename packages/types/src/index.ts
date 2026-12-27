/**
 * @vesk/types — single source of truth for every public Vesk framework type.
 *
 * This package is a pure leaf: no imports from other framework packages, no
 * runtime values. Framework packages re-export these types for backward
 * compatibility, but new code should import from '@vesk/types' directly.
 */

// ────────────────────────────────────────────────────────────────────────────
// Routing
// ────────────────────────────────────────────────────────────────────────────

export interface RouteNode {
  path: string;
  fullPath: string;
  isGroup: boolean;
  isDynamic: boolean;
  isCatchAll: boolean;
  page: string | null;
  layout: string | null;
  loading: string | null;
  error: string | null;
  notFound: string | null;
  offline: string | null;
  network: string | null;
  hasMiddleware: boolean;
  children: RouteNode[];
  sourceDir: string;
  segmentCount: number;
  /** When true, this layout does not nest inside parent layouts (opt-out of root layout). */
  standalone?: boolean;
  /** ISR: seconds after which the cached page may be revalidated. */
  _revalidate?: number;
  _isrTags?: string[];
  /** True when this route has any middleware in its ancestry (root or nested). */
  _hasMiddlewareChain?: boolean;
  _pageName?: string;
  _layoutName?: string;
  _errorName?: string;
  _notFoundName?: string;
  /** Client-bundle chunk URL for this node (code-split dev/prod builds). */
  chunk?: string;
  chunkError?: string;
  /** Static props for this route's page component (from config.screens[path].props merged over the page's own pageProps defaults). */
  props?: Record<string, unknown>;
}

export interface ApiRouteNode {
  path: string;
  fullPath: string;
  isDynamic: boolean;
  isCatchAll: boolean;
  filePath: string | null;
  children: ApiRouteNode[];
}

// ────────────────────────────────────────────────────────────────────────────
// Middleware
// ────────────────────────────────────────────────────────────────────────────

/**
 * Application-wide request/server locals registry.
 *
 * Augment this interface from an application to make the default context
 * types globally aware of its locals while preserving the historical
 * arbitrary-key `unknown` behavior for keys that are not declared.
 *
 * ```ts
 * declare module '@vesk/types' {
 *   interface VeskLocals {
 *     user: User | null
 *     requestId: string
 *   }
 * }
 * ```
 */
export interface VeskLocals extends Record<string, unknown> {}
export type StoreMiddleware<S> = (state: S, action?: string, payload?: any) => void;

/**
 * A typed key/value store for request-scoped values. Keys and values are
 * linked through the shape `T`, so `set('user', u)` is only allowed when `u`
 * matches `T['user']` and `get('user')` returns exactly that type.
 */
export interface Locals<T extends object> {
  set<K extends keyof T>(key: K, value: T[K]): void;
  get<K extends keyof T>(key: K): T[K];
  has<K extends keyof T>(key: K): boolean;
  delete<K extends keyof T>(key: K): void;
  all(): T;
}

/** Middleware `next()` — call downstream; optionally rewrite the URL. Resolves to the downstream response (or `null`). Typed as `VeskResponse` so cookie/header helpers like `setCookie`/`clearCookie` are available. */
export type MiddlewareNext = (rewrite?: string) => Promise<VeskResponse | null>;

export interface MiddlewareError {
  error: unknown;
  [key: string]: unknown;
}

/**
 * Middleware context. Parameterize it with your locals shape to get end-to-end
 * typing across the chain:
 *
 * ```ts
 * type AppLocals = { user: User; requestId: string };
 * export async function middleware(ctx: MiddlewareContext<AppLocals>, next: MiddlewareNext) {
 *   ctx.set('user', await findUser(ctx));   // typed
 *   const res = await next();
 *   if (res) res.setCookie('seen', '1', { path: '/' });
 *   return res;
 * }
 * ```
 */
export type MiddlewareCookies = Record<string, string | undefined> & {
  get(name: string): string | undefined;
};

/**
 * Request headers as a real `Map<string, string>`. Header names are
 * lower-cased. Use `.get(name)` for a typed lookup, and the standard `Map`
 * surface (`has`, `entries`, `keys`, `values`, `forEach`, `size`) for the rest.
 */
export type VeskHeaders = Map<string, string>;

export type PreviousRouteSource =
  | 'x-vesk-previous-route'
  | 'x-return-to'
  | 'query'
  | 'referer'
  | null;

export interface PreviousRouteInfo {
  /** Sanitized local path (pathname + query + hash), or null when unavailable. */
  route: string | null;
  /** Which candidate produced {@link route}. */
  source: PreviousRouteSource;
  /** Previous-route-related request headers, lower-cased. */
  headers: VeskHeaders;
}

export interface MiddlewareContext<L extends Record<string, unknown> = VeskLocals> {
  request: Request;
  params: Record<string, string>;
  url: URL;
  locals: L;
  headers: VeskHeaders;
  cookies: MiddlewareCookies;
  /** Sanitized local previous route. Assigning emits `x-vesk-previous-route` on the response. */
  previousRoute: string | null;
  /** Previous route plus the headers/query source it came from. */
  readonly previousRouteInfo: PreviousRouteInfo;
  /** Previous-route-related request headers, lower-cased. */
  readonly previousRouteHeaders: VeskHeaders;
  /** Explicit per-call shape escape hatch: ctx.set<MyLocals>('user', value). */
  set<T extends Record<string, unknown> = L, K extends keyof T & string = keyof T & string>(key: K, value: T[K]): void;
  set<K extends keyof L & string>(key: K, value: L[K]): void;
  get<K extends keyof L & string>(key: K): L[K];
  /** Additive (opt-in): collected middleware/handler errors. */
  errors?: MiddlewareError[];
  error?: (err: unknown) => unknown;
  /** Additive (opt-in): chain control helpers. */
  abort?: () => void;
  isAborted?: () => boolean;
  abortWithStatus?: (status: number) => VeskResponse | Response;
  abortWithStatusJSON?: (status: number, body: unknown) => VeskResponse | Response;
  /** Additive (opt-in): convenience helpers. */
  cookie?: (name: string) => string | undefined;
  status?: (code: number) => VeskResponse | Response;
  json?: <T = unknown>(body: T, init?: ResponseInit) => VeskResponse | Response;
  text?: (body: string, init?: ResponseInit) => VeskResponse | Response;
  html?: (body: string, init?: ResponseInit) => VeskResponse | Response;
  redirect?: (url: string, status?: number) => VeskResponse | Response;
  header?: (name: string, value: string) => void;
  getHeader?: (name: string) => string | null | undefined;
  shouldBindJSON?: <T = unknown>(schema?: unknown) => Promise<{ data?: T; error?: unknown }>;
  bindJSON?: <T = unknown>(schema?: unknown) => Promise<T>;
  shouldBindQuery?: <T = Record<string, string>>(schema?: unknown) => { data?: T; error?: unknown };
  bindQuery?: <T = Record<string, string>>(schema?: unknown) => T;
  [key: string]: unknown;
}

export interface MiddlewareEntry {
  sourcePath: string;
  node: RouteNode;
}

export interface MiddlewareChainOptions {
  onLast?: (rewriteUrl: string | null, ctx?: MiddlewareContext) => VeskResponse | Response | Promise<VeskResponse | Response | null> | null;
  plugins?: VeskPlugin[];
}

export interface MiddlewareChainItem {
  sourcePath: string;
  node: RouteNode;
}

// ────────────────────────────────────────────────────────────────────────────
// Lifecycle events (`app/_events.ts`) + plugin lifecycle hooks
// ────────────────────────────────────────────────────────────────────────────
//
// `app/_events.ts` is the app-level convention: export `onStart` / `onRequest`
// / `onStop` handlers and Vesk runs them per event. `onStart` runs once at
// server boot (or lazily once per isolate on serverless/edge targets),
// `onRequest` runs for every request, and `onStop` runs on graceful shutdown
// (Node servers only). Values `set()` during `onStart` land in the server-wide
// context and are pre-seeded into every request's `locals`.

/**
 * Context passed to lifecycle event handlers and plugin `onStart`/`onStop`
 * hooks. A superset of {@link MiddlewareContext}: everything on the per-request
 * ctx is available to `onRequest`, and `onStart`/`onStop` additionally see the
 * server object on long-running Node servers.
 */
export interface ServerEventContext<L extends Record<string, unknown> = VeskLocals> {
  /**
   * The running Node `http.Server`. `null` on serverless/edge targets and at
   * build time — those platforms have no persistent server process.
   */
  server?: unknown;
  /** The port the server listens on (0 when no persistent server exists). */
  port?: number;
  /** The host address the server binds (undefined when no persistent server). */
  host?: string;
  request?: Request;
  params?: Record<string, string>;
  url?: URL;
  locals: L;
  headers: VeskHeaders;
  cookies: MiddlewareCookies;
  /**
   * Process/isolate-wide context shared across every request. Sets performed
   * here are visible via `locals()` on every subsequent request.
   */
  serverLocals: L;
  set<T extends Record<string, unknown> = L, K extends keyof T & string = keyof T & string>(key: K, value: T[K]): void;
  set<K extends keyof L & string>(key: K, value: L[K]): void;
  get<K extends keyof L & string>(key: K): L[K];
  [key: string]: unknown;
}

export interface VeskEventHandlers {
  onStart?: (ctx: ServerEventContext) => void | Promise<void>;
  onRequest?: (ctx: ServerEventContext) => void | Promise<void>;
  onStop?: (ctx: ServerEventContext) => void | Promise<void>;
}

export interface MiddlewareExtractResult {
  params: string;
  body: string;
  imports: string[];
}

// ────────────────────────────────────────────────────────────────────────────
// Plugins
// ────────────────────────────────────────────────────────────────────────────

/**
 * Context passed to document-integrating plugin hooks (`onHead` / `onHtml`).
 * Carries enough route info for a plugin to vary its output per request/page.
 */
export interface RenderPluginContext {
  /** Request pathname when rendering for a live request (unset at build/SSG time). */
  url?: string;
  /** Absolute path of the page/layout `.vsk` driving this render (when known). */
  sourcePath?: string;
  /** Route path pattern, e.g. `/blog/[slug]` (when known). */
  routePath?: string;
  [key: string]: unknown;
}

/** One TS import specifier mapped onto native PHP symbols. */
export interface PhpModuleBinding {
  /** PHP class/function for `import X from "specifier"`. */
  default?: string;
  /** PHP symbols for named imports: `{ createORM: "\\Slintorm\\createORM" }`. */
  named?: Record<string, string>;
  /** Allowed named exports for `import * as ns from "specifier"`. */
  namespace?: Record<string, string>;
}

/** `import specifier → PHP symbol` map contributed by a plugin for `--target php`. */
export type PhpModuleMap = Record<string, PhpModuleBinding>;

/** Build-time context passed to a plugin's `php` contribution. */
export interface PhpPluginContext {
  projectRoot: string;
  appDir: string;
  publicDir: string;
  /** Resolved PHP deployment directory, e.g. `<project>/dist-php`. */
  distDir: string;
  config: VeskConfig;
}

/** Files and compiler bindings a plugin contributes to the PHP target. */
export interface PhpPluginOutput {
  /** Bare imports the PHP compiler may accept, with their PHP symbols. */
  modules?: PhpModuleMap;
  /** Deployment-relative files to write, e.g. `{"vesk/orm/runtime.php": "<?php ..."}`. */
  files?: Record<string, string>;
  /** Deployment-relative PHP files to `require_once` before request dispatch. */
  extensions?: string[];
}

/**
 * Static PHP contribution, or a build-time factory that can inspect the project
 * and existing schema/config before emitting runtime files.
 */
export type PhpPluginContribution = PhpPluginOutput | ((ctx: PhpPluginContext) => PhpPluginOutput | Promise<PhpPluginOutput>);

export interface VeskPlugin {
  name: string;
  provides?: Record<string, (() => unknown | Promise<unknown>) | unknown>;
  onRequest?: (ctx: MiddlewareContext) => void | Promise<void>;
  onCSS?: (content: string, filePath: string) => string | null | Promise<string | null>;
  onFileWatch?: (filePath: string) => { handled: boolean } | Promise<{ handled: boolean }>;
  onTransformJS?: (code: string, filePath: string) => string | null | Promise<string | null>;
  onBuildStart?: () => void | Promise<void>;
  onBuildEnd?: () => void | Promise<void>;
  /** Native PHP deployment contribution (`--target php` only). */
  php?: PhpPluginContribution;
  /**
   * Runs once when a dev/start server boots, before it begins listening (and,
   * on serverless/edge targets, once per isolate before the first request).
   * Receives the server object on Node servers (`null` elsewhere) plus the
   * per-process `serverLocals` store — values `set()` here are pre-seeded into
   * every request's `locals()`. Dev servers run the live hook; production
   * servers run the baked `app/_events.ts` handlers instead (plugin objects
   * don't exist in the prod process — see the `onHead`/`headExtra` precedent).
   */
  onStart?: (ctx: ServerEventContext) => void | Promise<void>;
  /**
   * Runs on graceful shutdown (SIGINT/SIGTERM) on Node dev/start servers.
   * No-op on serverless/edge targets, which have no shutdown lifecycle.
   */
  onStop?: (ctx: ServerEventContext) => void | Promise<void>;
  /**
   * Inject or rewrite the assembled `<head>` content. Receives the full head
   * string (charset, viewport, CSS links, security metas, page `<Head>` tags)
   * and must return the new head, or `null` to leave it unchanged. Run in
   * config order on every rendered document — dev (live), build/SSG (live) and
   * prod (baked at build via `headExtra`).
   */
  onHead?: (headHtml: string, ctx?: RenderPluginContext) => string | null | Promise<string | null>;
  /**
   * Inject or rewrite the finalized full HTML document (`<!DOCTYPE html>…`).
   * Runs on non-streamed documents only (SSG prerender + buffered renderFullPage
   * pages incl. not-found/error). Streaming paths and the bake-for-prod path
   * apply `onHead` only — see plugin-api docs.
   */
  onHtml?: (html: string, ctx?: RenderPluginContext) => string | null | Promise<string | null>;
  /**
   * Called when a request fails in production, with the error, the route it was
   * rendering, and whether the client saw the message (production never leaks
   * stacks, so a reporter gets the details here and the user gets "Internal
   * Server Error").
   *
   * This is the seam an error-reporting service plugs into. Without it,
   * adopting Vesk means either shipping stack traces to users or replacing the
   * adapter's error handling — there was no supported way in between. A hook
   * that throws is caught and logged, never turned into a second failure.
   */
  onError?: (err: unknown, ctx: ServerErrorContext) => void | Promise<void>;
  [key: string]: unknown;
}

/** Context for `onError`. Mirrors {@link RenderPluginContext} plus timing. */
export interface ServerErrorContext {
  /** Request URL when the failure came from a live request. */
  url?: string;
  /** Route path pattern, e.g. `/blog/[slug]`. */
  routePath?: string;
  /** Which server produced it. */
  target: 'node' | 'edge' | 'dev';
  /** HTTP status the client was given (500 unless the error carried one). */
  status: number;
  /** Milliseconds from request start to the failure, when known. */
  durationMs?: number;
  /** Vesk version, from the build manifest. */
  version?: string;
  /** Build id, from the build manifest — ties a report to an exact deploy. */
  buildId?: string;
  [key: string]: unknown;
}

// ────────────────────────────────────────────────────────────────────────────
// Security
// ────────────────────────────────────────────────────────────────────────────

export interface VeskCors {
  origin: string | string[];
  methods?: string;
  headers?: string;
  credentials?: boolean;
  maxAge?: number;
}

export interface VeskRateLimit {
  windowMs?: number;
  max?: number;
}

export type VeskSecurityPreset = 'strict' | 'default' | 'minimal' | 'off';

export interface VeskSecurity {
  xFrameOptions?: string | false;
  hsts?: string | false;
  referrerPolicy?: string | false;
  contentSecurityPolicy?: boolean | string;
  autoEscape?: boolean;
  csrf?: boolean;
  cors?: VeskCors;
  trustProxy?: boolean | string;
  rateLimit?: VeskRateLimit;
  redactLogs?: boolean;
  [key: string]: unknown;
}

/** Adapter-side alias kept for the prod server / platform handlers. */
export interface SecurityConfig {
  security?: VeskSecurity;
  trustProxy?: boolean;
  rateLimit?: VeskRateLimit;
}

// ────────────────────────────────────────────────────────────────────────────
// Config
// ────────────────────────────────────────────────────────────────────────────

/** Raw-HTML handling policy for the `<Md>` renderer.
 * - `'escape'` (default): every HTML-ish construct renders as visible text.
 * - `'allow'`: raw HTML passes through verbatim — only use with trusted content.
 * - `'allowlist'`: only `allowTags` pass through; event-handler attributes are
 *   dropped and `href`/`src` go through URL sanitization. */
export type MdHtmlMode = 'escape' | 'allow' | 'allowlist';

export interface MdConfig {
  /** Raw-HTML policy for Markdown rendering. Default 'escape'. */
  html?: MdHtmlMode;
  /** Tag allowlist when `html: 'allowlist'`. Lowercased during validation. */
  allowTags?: string[];
}

/**
 * Transport-level response handling for `vesk start`.
 *
 * Both halves are on by default and are the reason a production build behaves
 * like a production HTTP server rather than a file reader: JS/HTML/JSON go out
 * encoded (brotli when the client offers it, otherwise gzip), and every
 * buffered GET carries an `ETag` so a repeat visit is a `304` with no body.
 * Responses are revalidated on the *unencoded* bytes and `Vary:
 * Accept-Encoding` is always sent, so a cache keyed by encoding still hits.
 */
export interface CompressionConfig {
  /** Negotiate br/gzip. Default true. Set false to serve every body as-is. */
  enabled?: boolean;
  /** Smallest body worth encoding, in bytes. Default 1024. */
  threshold?: number;
  /** brotli quality 0-11. Default 5; 11 costs seconds per megabyte. */
  brotliQuality?: number;
  /** gzip level 1-9. Default 6. */
  gzipLevel?: number;
  /** Emit `ETag` and answer `If-None-Match` with `304`. Default true. */
  etag?: boolean;
}

export type IntelligenceCertainty = 'explicit' | 'resolved' | 'inferred' | 'unknown' | 'contradictory';

export interface IntelligenceSourceLocation {
  file: string;
  line: number;
  column: number;
}

export interface IntelligenceProvenance<T = unknown> {
  certainty: IntelligenceCertainty;
  value?: T;
  source?: IntelligenceSourceLocation;
  reason?: string;
}

export interface VeskIntelligenceConfig {
  enabled?: boolean;
  cacheDir?: string;
  exclude?: string[];
}

export interface VeskDocsOpenApiConfig {
  jsonPath?: string;
  yamlPath?: string;
}

export type VeskDocsSecuritySchemeConfig =
  | { type: 'apiKey'; in: 'header' | 'query' | 'cookie'; name: string; description?: string }
  | { type: 'http'; scheme: 'bearer' | 'basic'; bearerFormat?: string; description?: string };

export type VeskDocsAuthSessionSource = 'cookie' | 'localStorage' | 'sessionStorage';

export interface VeskDocsAuthSessionConfig {
  source: VeskDocsAuthSessionSource;
  key: string;
  scheme?: string;
  header?: string;
  prefix?: string;
}

export interface VeskDocsAuthConfig {
  credentials?: 'omit' | 'same-origin' | 'include';
  persistAuthorization?: boolean;
  defaultScheme?: string;
  loginPath?: string;
  session?: VeskDocsAuthSessionConfig;
}

export interface VeskDocsConfig {
  enabled?: boolean;
  dev?: boolean;
  prod?: boolean;
  path?: string;
  playground?: boolean;
  openapi?: false | VeskDocsOpenApiConfig;
  securitySchemes?: Record<string, VeskDocsSecuritySchemeConfig>;
  security?: Array<Record<string, string[]>>;
  auth?: VeskDocsAuthConfig;
}

export interface ManifestIntelligenceInfo {
  projectFile: string;
  hash: string;
  docsPath: string | null;
  openapiPaths: string[];
}

export interface GeneratedDocsAsset {
  path: string;
  contentType: string;
  content: string;
}

export interface PendingProps<T = unknown> {
  fallback?: unknown;
  children?: (() => T | Promise<T>) | unknown;
}

export interface VeskLogsConfig {
  log?: boolean;
  warn?: boolean;
  error?: boolean;
  info?: boolean;
  debug?: boolean;
  /** Emit one access-log line per production request. */
  requests?: boolean;
}

export interface VeskConfig {
  appDir?: string;
  outDir?: string;
  publicDir?: string;
  ssg?: { getStaticPaths?: () => Promise<{ paths: Array<{ params: Record<string, string> }> }> };
  plugins?: VeskPlugin[];
  security?: VeskSecurity | VeskSecurityPreset | false | ((preset: (name: string, overrides?: VeskSecurity) => VeskSecurity) => VeskSecurity);
  /** Client router route-data freshness TTL in milliseconds. The SPA router
   * refetches a route's server data when it is older than this. Default 0 =
   * always fetch fresh data on every SPA visit. */
  routeDataCache?: number;
  /** Markdown (`<Md>`) rendering options. */
  md?: MdConfig;
  compression?: CompressionConfig | false;
  streaming?: boolean;
  /**
   * Serve a liveness probe at `/healthz` (`200 {"status":"ok"}`).
   * Default true. Set `false` to leave the endpoint off the public surface.
   */
  healthCheck?: boolean;
  /** Control Vesk logs in development and production.
   *  - Dev: which console.* output is streamed to the devtool log tab.
   *  - Prod: startup/error logs plus optional per-request access logs.
   *  - Default `true`: all levels plus production request logs.
   *  - `false` disables all Vesk logging.
   *  - Per-type object to selectively enable levels: `{ log, warn, error, info, debug, requests }`. */
  logs?: boolean | VeskLogsConfig;
  intelligence?: VeskIntelligenceConfig;
  docs?: false | VeskDocsConfig;
  deployment?: VeskDeploymentConfig;
}

// ────────────────────────────────────────────────────────────────────────────
// Build pipeline
// ────────────────────────────────────────────────────────────────────────────

export interface AncestorLayout {
  sourceDir: string;
  layoutCompName: string;
}

export type VeskBuildTarget = 'node' | 'edge' | 'static' | 'php';

export interface VeskDeploymentConfig {
  target?: VeskBuildTarget;
  basePath?: string;
  output?: string;
  trailingSlash?: 'always' | 'never' | 'ignore';
  php?: {
    minimumVersion?: string;
    database?: 'mysql' | 'mariadb';
    documentRoot?: string;
    /** Health endpoint path (default: /__vesk/health). */
    healthPath?: string;
  };
  static?: {
    /** Emit SPA fallback rewrites (index.html). Default: true. */
    spaFallback?: boolean;
    /** Optional fallback file name/path for hosts that need an explicit file. */
    fallback?: string;
  };
}

export interface BuildOptions {
  outDir?: string;
  publicDir?: string;
  plugins?: VeskPlugin[];
  seo?: boolean;
  strictSeo?: boolean;
  /**
   * `vesk build --strict`: fail the build on a degraded client chunk instead
   * of logging and shipping a chunk with dangling bindings.
   */
  strict?: boolean;
  siteUrl?: string;
  ssg?: boolean;
  codeSplit?: boolean;
  hmr?: boolean;
  target?: VeskBuildTarget;
  platform?: 'node' | 'vercel' | 'netlify' | 'cloudflare' | 'deno' | 'aws' | 'edge' | 'coxmos';
  /** Client router route-data freshness TTL (ms). Default 0 = always refetch. */
  routeDataCache?: number;
  /** Markdown policy applied for the build (SSG prerender warnings). */
  md?: MdConfig;
  config?: VeskConfig;
  basePath?: string;
  deployment?: VeskDeploymentConfig;
}

export interface DevServerOptions {
  port?: number;
  /** Bind address. Defaults to 127.0.0.1 (loopback) — pass '0.0.0.0' to expose. */
  host?: string;
  publicDir?: string;
  block?: boolean;
  /** Request body size cap in bytes. Default 1 MiB. */
  maxBodyBytes?: number;
  /** Dev plugin / module config — names feed the dev panel plugin list. */
  plugins?: VeskPlugin[];
  config?: VeskConfig;
}

export interface ProdServerOptions {
  port?: number;
  /** Bind address. Defaults to 127.0.0.1 (loopback) — pass '0.0.0.0' to expose. */
  host?: string;
  /** Request body size cap in bytes. Default 1 MiB. */
  maxBodyBytes?: number;
  /**
   * Transport-level encoding + conditional GET. Defaults to `vesk.config`'s
   * `compression`, or on when neither is set. Pass `false` to serve every body
   * as-is.
   */
  compression?: CompressionConfig | false;
  /**
   * Serve `GET /healthz`. Defaults to `vesk.config`'s `healthCheck`, or on when
   * neither is set. The probe is answered ahead of the rate limiter, middleware
   * and encoding.
   */
  healthCheck?: boolean;
  /**
   * Override `vesk.config`'s `logs` setting for this server instance.
   * Defaults to `true`; `false` disables startup/error and request logs.
   */
  logs?: boolean | VeskLogsConfig;
}

export interface SsrFunctionOptions {
  ancestorLayouts?: AncestorLayout[];
  middlewareCode?: string | null;
  /**
   * Build-time-baked head snippet produced by active `onHead` plugins. Merged
   * into every rendered head (page wins over baked extras) by the generated
   * SSR function at request time.
   */
  headExtra?: string;
  /**
   * URL of the emitted client bundle, content-hashed in production
   * (`/_vesk/static/client.a1b2c3d4e5.js`) and a stable `client.js` in dev.
   * The client bundle is generated BEFORE the SSR functions so the hash is
   * known here rather than patched in afterwards.
   */
  clientScriptUrl?: string;
  /** SRI digest for `clientScriptUrl`; omitted in dev. */
  clientScriptIntegrity?: string;
  streaming?: boolean;
}

export interface ApiFunctionOptions {
  middlewareCode?: string | null;
}

/**
 * One folded import specifier extracted from a compiled file's contribution
 * (see `ChunkImports` in `@vesk/adapter/src/client-bundle`). Stored on the
 * cache entry so a warm rebuild can re-fold a file's imports into a fresh
 * chunk accumulator without re-parsing its code.
 */
export interface ClientBundleChunkSpec {
  /** Resolved import source (relative `.ts`/`.vsk` specifiers are absolute paths). */
  source: string;
  kind: 'default' | 'namespace' | 'named';
  local: string;
  imported?: string;
}

export interface ClientBundleFileEntry {
  mtimeMs: number;
  size: number;
  /** Import-carrying comp code (imports are folded into the chunk head on replay). */
  compCode: string;
  /** Import-carrying hyd code. */
  hydCode: string;
  actualName: string | null;
  runtimeNames: string[];
  /** Absolute paths of this file's .vsk imports, in emission order. */
  imports: string[];
  /** Import-stripped comp body (post `ChunkImports.add`) — warm replay is parse-free. */
  compBody?: string;
  /** Import-stripped hyd body, `__hydrators` registry rename applied. */
  hydBody?: string;
  /** Final `scopeFileContribution` output for this file (comp+hyd joined). */
  scoped?: string;
  /** Folded import specifiers of comp+hyd, in emission order (comp first). */
  importSpecs?: ClientBundleChunkSpec[];
}

export interface ClientBundleCache {
  files: Map<string, ClientBundleFileEntry>;
  mainBundle?: { key: string; code: string };
}

export interface ClientBundleOptions {
  codeSplit?: boolean;
  hmr?: boolean;
  importRuntime?: boolean;
  /**
   * Minify whitespace and syntax in the emitted entry and route chunks.
   * Production builds enable this; dev leaves it off so source locations in
   * stack traces and HMR output stay readable. Identifier renaming is
   * deliberately NOT used — see `bundleRuntimeNames` for the esbuild bug that
   * makes renamed runtime identifiers unsafe.
   */
  minify?: boolean;
  /**
   * Dev only: build the entry bundle and the shared chunk, but DEFER each
   * per-route chunk BODY. Route chunks are the bulk of dev startup (one
   * self-contained compile + esbuild pass per route) while a dev session visits
   * a handful of them, so eager building made startup scale with app size
   * rather than with what is being looked at.
   *
   * The chunk URL is still assigned to every route up front, which is what
   * makes this safe: the route tree is baked into the ENTRY bundle
   * (`const __routeTree = …`) and the client router fetches `node.chunk`
   * before any server round-trip, so a route whose chunk had no URL would
   * never be fetched and the page would hydrate with no components. Dev chunk
   * URLs are not content-hashed, so they are a pure function of the route and
   * can be known before the body exists. The dev server builds the body on
   * first request. Must stay off for production builds.
   */
  skipRouteChunks?: boolean;
  /**
   * Build chunk bodies ONLY for these route `fullPath`s (plus the shared
   * chunk). `only` is a FILE-level filter — it keeps recompiles cheap but still
   * walks every route and emits every chunk, so it cannot make a cold build
   * lazy. This is the ROUTE-level filter the on-demand build needs.
   *
   * `undefined` builds every route. An empty array builds no route chunks
   * (the shared chunk is still built), which the HMR path uses when an edit
   * affects no route chunk.
   */
  onlyRoutes?: string[];
  routeDataCache?: number;
  /**
   * Incremental compile cache for dev rebuilds. Pass the same object across
   * calls; unchanged files (matched by mtime + size) reuse their previously
   * compiled output instead of re-running compileClient, and the main bundle
   * is reused when its inputs (route tree + runtime import names) are
   * unchanged.
   */
  cache?: ClientBundleCache;
  /**
   * Hot-path restriction for dev rebuilds: only these absolute paths are
   * checked against the filesystem; every other cached file is reused
   * WITHOUT a stat call.
   */
  only?: string[];
  /**
   * When set together with `only`, the result carries the raw compiled
   * component source for each restricted path (imports/wrappers stripped),
   * so callers building HMR fnSources don't need a second compileClient
   * pass.
   */
  returnEditedSources?: boolean;
  /**
   * Active plugins whose `onTransformJS` hook runs over the emitted client
   * bundle (`main`) and any code-split `chunk` sources.
   */
  plugins?: VeskPlugin[];
  /**
   * Fail instead of degrading when a chunk cannot be bundled (see
   * `BuildOptions.strict`). Without it the fallback below keeps a typo'd
   * import from breaking CI, which is exactly how `lucide-vesk/icons/terminal`
   * (wrong case) shipped: a `console.error` nobody reads, exit code 0, and a
   * chunk whose every icon binding was dangling.
   */
  strict?: boolean;
}

export interface ChunkEntry {
  name: string;
  code: string;
}

export interface MonolithicBundleParts {
  componentLines: string[];
  hydratorLines: string[];
  aliasLines: string[];
  hydratorAliasLines: string[];
}

export interface ClientBundleResult {
  main: string;
  chunks: ChunkEntry[];
  /** Present when a cache was passed: files served from the incremental cache. */
  cachedFileHits?: number;
  /** Present when a cache was passed: files actually recompiled this call. */
  compiledFiles?: number;
  /** Present when a cache was passed: true when the main bundle was reused. */
  mainFromCache?: boolean;
  /** Present when returnEditedSources was set: path → stripped component source. */
  editedSources?: Map<string, string>;
  /** Present when returnEditedSources was set: path → resolved component name. */
  editedNames?: Map<string, string | null>;
}

export interface ManifestRouteEntry {
  path: string;
  type: 'ssr' | 'api';
  function: string;
  revalidate?: number;
  tags?: string[];
  /** SSR only: true when the generated function wraps the page in middleware. */
  middleware?: boolean;
}

export interface ManifestActionEntry {
  id: string;
  function: string;
}

export interface ManifestPrerenderedEntry {
  path: string;
  file: string;
}

export interface Manifest {
  version: number;
  middleware: boolean;
  routes: ManifestRouteEntry[];
  prerendered: ManifestPrerenderedEntry[];
  static: {
    prefix: string;
    dir: string;
  };
  actions?: ManifestActionEntry[];
  /**
   * Build-time-baked head snippet produced by active `onHead` plugins. Merged
   * into not-found/error pages rendered directly by the prod server (which has
   * no in-process plugin objects).
   */
  headExtra?: string;
  /** True when the app declares a server-events file (`_events.ts`). */
  events?: boolean;
  /**
   * Emitted browser assets with their content hashes and SRI digests. Present
   * on every production build; `hashed` is false for a dev build, where names
   * stay stable so HMR can rewrite them.
   */
  /**
   * Identifier of this build, derived from the emitted asset hashes. A server
   * error report carries it, so "which deploy was this?" is answerable.
   */
  buildId?: string;
  /** The Vesk version that produced this build. */
  veskVersion?: string;
  assets?: {
    hashed: boolean;
    client: { file: string; url: string; hash: string; bytes: number; integrity: string };
    chunks: Array<{ file: string; hash: string; bytes: number; integrity: string }>;
  };
  intelligence?: ManifestIntelligenceInfo;
}

export interface SsgRouteResult {
  path: string;
  html: string;
  static: boolean;
  params?: Record<string, string>;
}

export interface BuildResult {
  routeTree: RouteNode[];
  apiTree: ApiRouteNode[];
  ssrRoutes: RouteNode[];
  apiRoutes: ApiRouteNode[];
  manifest: Manifest;
}

export interface ImageRef {
  source: string;
  src: string;
}

export interface ImageResult {
  src: string;
  baseName: string;
  files: string[];
  widths: number[];
}

export interface SeoCheckIssue {
  severity: 'warn' | 'error';
  message: string;
}

export interface SeoAuditResult {
  passed: number;
  errors: number;
  warnings: number;
  /**
   * Every issue found, with the page it came from. The counts are for humans
   * reading a terminal; this is for anything that wants to assert on the audit
   * instead of scraping its output.
   */
  issues: Array<SeoCheckIssue & { page: string }>;
}

export interface CombinedPageInfo {
  path: string;
  src: string;
  hasLayout: boolean;
}

// ────────────────────────────────────────────────────────────────────────────
// Server rendering
// ────────────────────────────────────────────────────────────────────────────

export interface RenderPageResult {
  body: string;
  head: string;
  props: Record<string, unknown>;
}

export interface SSGResult {
  html: string;
  body: string;
  head: string;
  props: string;
  clientCode: string;
  static: boolean;
  staticLists: boolean;
}

export interface DataScriptPayload {
  props?: Record<string, unknown>;
  ssrData?: Record<string, unknown>;
}

/**
 * When provided, hydration data (serialized props + useFetch SSR data) is
 * served as an external classic script (`<script src="...">`) instead of an
 * inline `<script>globalThis.__vsk_ssr_data = ...</script>`. Inline data
 * scripts are blocked by strict Content-Security-Policy headers
 * (`script-src 'self'` without `'unsafe-inline'`), so servers must deliver
 * the payload through an origin-served file. The callback stores the payload
 * server-side and returns the script src URL (or null to fall back to inline).
 */
export type ExternalDataScript = (payload: DataScriptPayload) => string | null;

// ────────────────────────────────────────────────────────────────────────────
// Rendering
// ────────────────────────────────────────────────────────────────────────────

/**
 * Renderable component content. Text values, arrays of them (what `{list.map(...)}`
 * produces), or nothing — this is the type of `children` and of any JSX-expression
 * container's value.
 */
export type Component = string | number | boolean | null | undefined | void | Component[];

/**
 * Props shape for layouts: they receive their child tree as `children`.
 */
export interface LayoutProps {
	children?: Component;
}

// ────────────────────────────────────────────────────────────────────────────
// Component ABI — primitive vs leaf
// ────────────────────────────────────────────────────────────────────────────
//
// Every component call in Vesk — including a bare `<Badge/>` with no
// attributes — is invoked through the same three-argument signature:
//
//     callee(props, __registry, __veskScope)
//
// `props` is a plain object (the compiler always emits an object literal, `{}`
// when there are no attributes — see `server-jsgen.ts` / `client-codegen.ts`).
// `__registry` is the component-name → component map, and the third argument is
// the caller's reactive scope, preferred from the callee's own `__veskScope`
// when it has one.
//
// Two authoring styles target that one ABI:
//
//  - **primitive** — presentational, stateless, no hooks: a direct function
//    from props to markup. `primitive()` wraps it so it is also safe to call
//    with zero arguments (`Badge()` as well as `<Badge/>`), and tags the
//    result so `isPrimitive()` can tell the two kinds apart at runtime.
//  - **leaf** — behavioural: owns tracked state, attaches its own event
//    handlers, and may return a `Promise` (async components are awaited by
//    both the server renderer and the client). These implement
//    {@link VeskLeafComponent} directly and are tagged with `leaf()`.
//
// `props` is *not* optional in {@link VeskLeafComponent}: the framework always
// passes an object. Only the primitive wrapper relaxes that, because primitives
// are also called directly as plain functions.

/** A `__veskScope` carrier: the reactive scope a component call runs under. */
export type VeskScope = Record<string, unknown> | undefined;

/** The component-name → component map threaded through every component call. */
export type VeskComponentRegistry = Map<string, VeskLeafComponent | VeskPrimitiveComponent>;

/**
 * The full Vesk component ABI, as implemented by `component` declarations in
 * `.vsk` and by any stateful/async widget.
 *
 * `props` is required: the compiler always passes an object literal at every
 * call site, so a leaf component can read `props.children` without a guard.
 */
export interface VeskLeafComponent<P extends object = Record<string, unknown>> {
	(props: P, registry: VeskComponentRegistry, scope?: VeskScope): unknown | Promise<unknown>;
	/** Own-file scope, preferred over the caller's when set (see `server-render.ts`). */
	__veskScope?: VeskScope;
}

/**
 * A presentational component produced by `primitive()`.
 *
 * Callable with no arguments at all — `Badge()` and `<Badge/>` are both legal —
 * and always receives an object as `props`, so `props.children` reads
 * `undefined` instead of throwing. Marked by `__veskPrimitive` for runtime
 * introspection via `isPrimitive()`.
 */
export interface VeskPrimitiveComponent<P extends object = Record<string, unknown>> {
	(props?: P, registry?: VeskComponentRegistry, scope?: VeskScope): unknown | Promise<unknown>;
	/** Always `true` — the runtime marker `primitive()` stamps on its result. */
	readonly __veskPrimitive: true;
	/** Own-file scope, when the primitive is also a compiled component. */
	__veskScope?: VeskScope;
}

/** A behavioural component produced by `leaf()` — the `VeskLeafComponent` ABI, tagged. */
export interface VeskTaggedLeafComponent<P extends object = Record<string, unknown>>
	extends VeskLeafComponent<P> {
	/** Always `true` — the runtime marker `leaf()` stamps on its result. */
	readonly __veskLeaf: true;
}

// ────────────────────────────────────────────────────────────────────────────
// Requests & responses (structural shapes — @vesk/runtime provides classes)
// ────────────────────────────────────────────────────────────────────────────

export interface CookieStore {
  get(name: string): string | undefined;
  getAll(): Array<{ name: string; value: string }>;
  toString(): string;
  [name: string]: unknown;
}

export type FormDataRecord = Record<string, string | File | Array<string | File>>;

export interface VeskFile {
  readonly field: string;
  readonly name: string;
  readonly size: number;
  readonly type: string;
  bytes(): Promise<Uint8Array>;
  arrayBuffer(): Promise<ArrayBuffer>;
  text(): Promise<string>;
}

export interface VeskUploadOptions {
  maxFileSize?: number;
  maxTotalSize?: number;
  maxFiles?: number;
  allowedMimeTypes?: string[];
  allowedExtensions?: string[];
  required?: boolean;
}

export type VeskSingleUploadOptions = Omit<VeskUploadOptions, 'required'>;

export interface VeskFileHelpers {
  file(name: string, options?: VeskSingleUploadOptions): Promise<VeskFile | Response>;
  files(name?: string, options?: VeskUploadOptions): Promise<VeskFile[] | Response>;
}

export interface TypedFormHelpers extends VeskFileHelpers {
  /** Typed view of parsed urlencoded/multipart fields. Native `formData()` is unchanged. */
  formDataAs<T extends object = FormDataRecord>(): Promise<T>;
}

export interface TypedQueryHelpers {
  queryAs<T extends object = Partial<Record<string, string>>>(): T;
  headersAs<T extends object = Record<string, string | undefined>>(): T;
  cookiesAs<T extends object = Record<string, string | undefined>>(): T;
}

export interface TypedParamHelpers {
  paramsAs<T extends object = Record<string, string>>(): T;
}

export interface TypedRequestHelpers extends TypedFormHelpers, TypedQueryHelpers, TypedParamHelpers {}

export interface RequestWithTypedHelpers extends Request, TypedRequestHelpers {
  query: Record<string, string>;
  params: Record<string, string>;
  cookies: CookieStore;
  /**
   * Lazily parsed `request.url`. Production API handlers receive a bare
   * platform Request (helpers installed, not a full VeskRequest), so this
   * must exist on the typed surface too — routes typed as VeskRequest may
   * read `parsedUrl`, and the installer guarantees it at runtime.
   */
  parsedUrl: URL;
}

export interface ServerRequest<L extends Record<string, unknown> = VeskLocals> extends Request, TypedRequestHelpers {
  cookies: CookieStore | Record<string, string>;
  params: Record<string, string>;
  locals: L;
  json<T = unknown>(): Promise<T>;
}

export interface VeskRequest<L extends Record<string, unknown> = VeskLocals> extends ServerRequest<L> {
  query: Record<string, string>;
  ip: string;
  protocol: string;
  hostname: string;
  parsedUrl: URL;
  /** Sanitized local previous route from header, query, or same-origin referer. */
  readonly previousRoute: string | null;
  /** Previous route plus the headers/query source it came from. */
  readonly previousRouteInfo: PreviousRouteInfo;
  /** Previous-route-related request headers, lower-cased. */
  readonly previousRouteHeaders: VeskHeaders;
  /** Host header (honors `x-forwarded-host` only when `trustProxy` is set). */
  readonly host: string;
  /** `protocol://host` — the base for resolving relative URLs. */
  readonly origin: string;
  /** Resolve a relative URL against {@link origin}; absolute URLs pass through. */
  resolveUrl(url: string): string;
  /** Cached parsed body (`json`/`form`/`text`, selected by content type). */
  getBody(): Promise<unknown>;
  /** locals map accessors — `VeskRequest` doubles as the middleware ctx. */
  set<K extends keyof L & string>(key: K, value: L[K]): void;
  get<K extends keyof L & string>(key: K): L[K];
  /** Additive helpers. */
  cookie?: (name: string) => string | undefined;
  shouldBindQuery?: <T = Record<string, string>>(schema?: unknown) => { data?: T; error?: unknown };
  bindQuery?: <T = Record<string, string>>(schema?: unknown) => T;
  shouldBindJSON?: <T = unknown>(schema?: unknown) => Promise<{ data?: T; error?: unknown }>;
  bindJSON?: <T = unknown>(schema?: unknown) => Promise<T>;
  /** Per-request security overrides. */
  setCsp(policy: string | false): void;
  setRateLimit(options: { windowMs?: number; max?: number } | false): void;
  setCsrf(enable: boolean): void;
  setSecurityHeader(name: string, value: string | false): void;
  setTrustProxy(enable: boolean | string): void;
  getSecurityOverrides(): Record<string, unknown>;
}

export declare namespace VeskRequest {
  /** Wrap an inbound platform `Request`, optionally seeding params/locals. */
  export function from(
    request: Request,
    init?: { params?: Record<string, string>; locals?: Record<string, unknown> },
  ): VeskRequest;
}

export interface SetCookieOptions {
  maxAge?: number;
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: 'Lax' | 'Strict' | 'None';
  path?: string;
  domain?: string;
}

export interface VeskResponse extends Response {
  json<T = unknown>(): Promise<T>;
  setStatus(code: number): VeskResponse;
  build(): VeskResponse;
  setCookie(name: string, value: string, opts?: SetCookieOptions): VeskResponse;
  clearCookie(name?: string, opts?: { path?: string; domain?: string }): VeskResponse;
  /**
   * Mutate this response into a redirect by setting its status and `Location`
   * header. Unlike the static `VeskResponse.redirect()`, this keeps the body
   * and any queued cookies/security headers already attached to the response.
   *
   * @param url - Absolute or relative redirect target.
   * @param status - Redirect status. Defaults to `302`.
   */
  redirect(url: string, status?: number): VeskResponse;
  setCsp(policy: string | false): VeskResponse;
  setSecurityHeader(name: string, value: string | false): VeskResponse;
  cache(ttlSeconds: number): VeskResponse;
  noCache(): VeskResponse;
  cors(opts?: { origin?: string; methods?: string; headers?: string; credentials?: boolean }): VeskResponse;
  /** Additive introspection helpers. */
  statusCode?: number;
  getHeader?(name: string): string | null;
}

/** Callable form of {@link VeskResponse}; `new VeskResponse(...)` also works at runtime. */
export declare function VeskResponse(body?: BodyInit | null, init?: ResponseInit): VeskResponse;

export declare namespace VeskResponse {
  /** Create a JSON response with `Content-Type: application/json`. */
  export function json<T = unknown>(body: T, init?: ResponseInit): VeskResponse;
  /** Create an HTML response with `Content-Type: text/html; charset=utf-8`. */
  export function html(html: string, init?: ResponseInit): VeskResponse;
  /** Create an internal rewrite response (`x-vesk-rewrite`). */
  export function rewrite(url: string): VeskResponse;
  /** Create a pass-through response (`x-vesk-next`). */
  export function next(): VeskResponse;
  /**
   * Create a redirect response with an empty body.
   *
   * @param url - Absolute or relative redirect target.
   * @param status - Redirect status. Defaults to `307` (preserve method/body).
   */
  export function redirect(url: string, status?: number): VeskResponse;

  /**
   * Create a chunked streaming response from a `ReadableStream` body.
   *
   * The stream is piped verbatim to the client with `Transfer-Encoding: chunked`
   * and no `Content-Length`, so the browser can start rendering before the
   * producer has finished. On the dev/prod servers the response is delivered
   * via `deliverResponse` (async `getReader()` loop → `res.write()`), with a
   * text fallback when no `body.getReader` is present.
   *
   * @param readable - Source stream (e.g. from `fs.createReadStream`, an API
   *   route's `ReadableStream`, or an SSE generator). The runtime coerces it to
   *   `BodyInit` (`as unknown as BodyInit`).
   * @param init - Standard `ResponseInit` (`status`, `statusText`, `headers`).
   *   Defaults to `200` + `Content-Type` from the producer; callers typically
   *   set `Content-Type: text/markdown; charset=utf-8` or `text/event-stream`.
   * @returns A `VeskResponse` whose `body` is the supplied stream.
   * @example
   * ```ts
   * // app/api/docs/[...path]/route.ts
   * export async function GET(req: Request) {
   *   const md = await readFile(join(publicDir, path), 'utf8');
   *   const stream = new ReadableStream({
   *     start(c) { c.enqueue(new TextEncoder().encode(md.slice(0, 400))); c.close(); }
   *   });
   *   return VeskResponse.stream(stream, { headers: { 'Content-Type': 'text/markdown' } });
   * }
   * ```
   */
  export function stream(readable: ReadableStream, init?: ResponseInit): VeskResponse;
}

// ────────────────────────────────────────────────────────────────────────────
// Resources — useFetch / createResource (canonical shapes for @vesk/runtime)
// ────────────────────────────────────────────────────────────────────────────

/**
 * Opaque reactive cell — structural shape of `Tracked<T>` from
 * `@vesk/runtime/src/ripple-runtime.ts`.
 *
 * A `Tracked` is the primitive of Vesk's fine-grained reactivity: a container
 * that holds a value (`__v`), carries ripple flags (`f`), and notifies its
 * owning `Block` on `set`. Component code never constructs one directly;
 * `track(v)` / `const &[x] = track(0)` does. Resource `into` targets and
 * `Md`'s `content` cell both use this shape.
 *
 * **Two call-sites:**
 * - Plain JS: `const count = track(0)` → `get(count)` / `set(count, 1)` / `peek(count)`.
 * - `.vsk` TrackDecl: `const &[count] = track(0)` → read/write `count` directly
 *   (`count`, `count = 1`, `count++`); the compiler inserts `get`/`set`. With
 *   `const &[count, rawCell] = track(0)` you get both the auto-tracked `count`
 *   and the underlying `rawCell: Tracked<number>`.
 *
 * @typeParam T - Cell value type.
 * @example
 * ```ts
 * // plain JS
 * const count = track(0);          // Tracked<number>
 * get(count); // 0  (subscribes)
 * set(count, 1);
 * peek(count); // 1 (read without subscribing)
 * ```
 * @example
 * ```vsk
 * component Counter {
 *   const &[count] = track(0)
 *   <button onClick={() => count++}>{count}</button>
 * }
 * ```
 */
export interface Tracked<T = unknown> {
  /** Read the value and register a dependency when inside a reactive context. */
  get(): T;
  /** Write a new value; no-ops when `===` the old value, otherwise schedules an update. */
  set(value: T): void;
  /** Internal ripple flags — present on every ripple object (`Tracked` | `Derived`). */
  f?: number;
  /** Internal current value (raw). `peek` reads this without subscribing. */
  __v?: T;
}

// ────────────────────────────────────────────────────────────────────────────
// Reactive collections — TrackedArray / TrackedObject / TrackedMap / TrackedSet
// ────────────────────────────────────────────────────────────────────────────
//
// Drop-in replacements for the built-ins whose reads subscribe the surrounding
// reactive context and whose writes schedule its update. On the client they are
// Proxy-backed (`tracked-array.ts` / `tracked-object.ts` / `tracked-map.ts` /
// `tracked-set.ts`); on the server the barrels alias the native constructors,
// so the same component code renders without reactive bookkeeping.
//
// Construction must happen inside a component, effect, or other reactive
// context — that context is the update target. Outside one, mutations fall
// back to the shared orphan root (same rule as `track()`).

/**
 * Reactive array. Behaves like `Array<T>`: every element read (including
 * `length`, iteration and `Array.prototype` methods) subscribes, every
 * indexed write, `push`/`splice`/`length` change schedules.
 *
 * @example
 * ```ts
 * const items = new TrackedArray('a', 'b');
 * items.push('c');           // schedules
 * items.map((x) => x);       // subscribes to each element + length
 * ```
 */
export interface TrackedArray<T = unknown> extends Array<T> {}

/**
 * Constructor shape of {@link TrackedArray}, mirroring `Array`'s statics.
 * `fromAsync` exists even where the native `Array.fromAsync` does not.
 */
export interface TrackedArrayConstructor {
  new <T = unknown>(...elements: T[]): TrackedArray<T>;
  from<U>(
    arrayLike: ArrayLike<U> | Iterable<U>,
    mapFn?: (v: U, k: number) => unknown,
    thisArg?: unknown
  ): TrackedArray<U>;
  of<U>(...items: U[]): TrackedArray<U>;
  fromAsync<U>(
    arrayLike: ArrayLike<U> | Iterable<U> | AsyncIterable<U>,
    mapFn?: (v: U, k: number) => unknown,
    thisArg?: unknown
  ): Promise<TrackedArray<U>>;
}

/**
 * Reactive plain object. Property reads subscribe, property writes and
 * `delete` schedule. Arrays/objects with non-standard prototypes pass through
 * unproxied.
 */
export type TrackedObject<T extends object = Record<PropertyKey, unknown>> = T;

/** Constructor shape of {@link TrackedObject}. */
export interface TrackedObjectConstructor {
  new <T extends object>(obj: T): TrackedObject<T>;
}

/**
 * Reactive `Map`. `size`, `get`/`has` and any iteration subscribe; `set`,
 * `delete` and `clear` schedule. `toJSON()` returns a plain array of entries.
 */
export interface TrackedMap<K, V> extends Map<K, V> {
  toJSON(): Array<[K, V]>;
}

/** Constructor shape of {@link TrackedMap}. */
export interface TrackedMapConstructor {
  new <K, V>(iterable?: Iterable<readonly [K, V]>): TrackedMap<K, V>;
}

/**
 * Reactive `Set`. `size`, `has` and iteration subscribe; `add`, `delete` and
 * `clear` schedule. Includes the ES2025 set-algebra methods on every runtime,
 * with the same reactivity (comparisons read both operands).
 */
export interface TrackedSet<T> extends Set<T> {
  union<U>(other: ReadonlySet<U>): TrackedSet<T | U>;
  intersection<U>(other: ReadonlySet<U>): TrackedSet<T & U>;
  difference<U>(other: ReadonlySet<U>): TrackedSet<T>;
  symmetricDifference<U>(other: ReadonlySet<U>): TrackedSet<T | U>;
  isSubsetOf(other: ReadonlySet<unknown>): boolean;
  isSupersetOf(other: ReadonlySet<unknown>): boolean;
  isDisjointFrom(other: ReadonlySet<unknown>): boolean;
  toJSON(): T[];
}

/** Constructor shape of {@link TrackedSet}. */
export interface TrackedSetConstructor {
  new <T>(iterable?: Iterable<T>): TrackedSet<T>;
}

/**
 * Shallow, detached plain copy of a tracked array or object. Reads do not
 * subscribe, so it is safe to hand to logging, `JSON.stringify`, or an
 * untracked snapshot comparison.
 */
export declare function snapshot<T>(value: T): T;

/**
 * Reactive resource returned by `createResource` / `useFetch` and its
 * variants. It is a real `Promise` (`await resource` resolves to `data`) and
 * exposes live `loading` / `error` / `data` state that the compiler can read
 * in `if (res.loading)` branches.
 *
 * On the **server** the fetcher is deduped by `key`, run through
 * `runFetcher` (retry + timeout), and stashed via `setSsrData(key, data)` into
 * `globalThis.__vsk_ssr_data`; the HTML ships with that payload. On the
 * **client** `getSsrData(key)` settles instantly (no refetch); otherwise the
 * client honours `staleTime`, `dedupe`, and the `__vsk_fetch_inflight` map.
 *
 * @typeParam T - Unwrapped payload type (e.g. `string` for `.text()` / `.stream()`).
 * @example
 * ```ts
 * const posts = useFetch<Post[]>('/api/posts'); // Resource<Post[]>
 * if (posts.loading) return <p>Loading…</p>;
 * if (posts.error) return <p>{String(posts.error)}</p>;
 * return <ul>{posts.data!.map(p => <li>{p.title}</li>)}</ul>;
 * await posts; // resolves to the payload
 * posts.refresh(); // revalidate all handles for the key
 * ```
 */
export interface Resource<T> extends Promise<T> {
  /** `true` while the fetcher (or a `refresh()`) is in flight. */
  loading: boolean;
  /** Last fetch error (an `HttpError`, `TimeoutError`, `AbortError`, or thrown value). */
  error: unknown;
  /** Last successfully fetched payload, or `undefined` before the first success. */
  data: T | undefined;
  /** Reactive cell that mirrors `{ loading, error, data }` for `if (res.loading)` compiler patterns. */
  _state?: Tracked<{ loading: boolean; error: unknown; data: T | undefined }>;
  /** Re-run the fetcher for every handle registered under the same `key` (aborts inflight first). */
  refresh(): void;
  /** Abort the in-flight request (client only; no-op on the server). */
  abort(): void;
  /** When `into` was supplied, the target cell — progressive writes go here for `.stream`. */
  into?: Tracked<T>;
}

/**
 * Options for `useFetch` / `createResource`. Extends `RequestInit` (`method`,
 * `headers`, `credentials`, `cache`, `mode`, `redirect`, `referrer`,
 * `integrity`, `keepalive`, `signal`, …) with Vesk-specific resource controls.
 * `body` is `unknown` (objects are auto-`JSON.stringify`'d with
 * `Content-Type: application/json` unless already a `BodyInit`).
 *
 * @typeParam T - Payload type.
 */
export interface UseFetchOptions<T> extends Omit<RequestInit, 'body'> {
  /**
   * Dedupe / SSR-handoff key. Defaults to the URL string (or the fetcher's
   * `toString().slice(0,64)` for function fetchers). Handles sharing a key are
   * co-located in `__vsk_fetch_registry` and all refresh together.
   */
  key?: string;
  /**
   * Target tracked cell — the fetched payload is written into it via `set(into, data)`.
   * When present the component can render `get(into)` / `{into}` directly without
   * awaiting the resource. Required for `useFetch.stream` progressive rendering.
   */
  into?: Tracked<T>;
  /** Request body. Plain objects become JSON; `string`/`FormData`/`Blob`/`ArrayBuffer` pass through. */
  body?: unknown;
  /**
   * Client cache TTL in ms. While `Date.now() - fetchedAt < staleTime` the
   * cached `data` is reused and no network request is issued. Default `0`
   * (always fetch).
   */
  staleTime?: number;
  /**
   * Server-only TTL in ms for caching a FAILED fetch per `key`. While
   * `Date.now() - failedAt < failureTtl` a failing resource settles with the
   * cached error instead of re-hitting the upstream on every SSR render —
   * a flaky API cannot stall every request until it recovers. Default
   * `10000`; `0` disables. Bypassed by `refresh()`; success clears it.
   */
  failureTtl?: number;
  /** Keep the previous `data` visible while `loading` is `true` on refresh. Default `false`. */
  keepPreviousData?: boolean;
  /** Number of retries for `GET` (only) on failure. Default `0`. */
  retry?: number;
  /** Base delay in ms for exponential backoff (`delay * 2^attempt`). Default `1000`. */
  retryDelay?: number;
  /**
   * Abort-escalating timeout in ms. `0` disables it. Implemented as
   * `Promise.race(fetcher, setTimeout(..., TimeoutError))` with an
   * `AbortController` linked to any user `signal`.
   */
  timeout?: number;
  /** When `false` the resource is created in `loading:false` idle state and no fetch is issued until `refresh()`. */
  enabled?: boolean;
  /** Deduplicate inflight requests sharing the same `key` (`__vsk_fetch_inflight`). Default `true`. */
  dedupe?: boolean;
  /**
   * How SSR treats this resource. `'wait'` (default) holds the document until
   * it settles so the data is in the SSR handoff. `'defer'` starts the fetch
   * but excludes it from the settle barrier, so the document flushes without it
   * (the right choice for a resource inside a `{#client}` island).
   */
  ssr?: 'wait' | 'defer';
}

/**
 * Options for `useFetch.stream` — a text-streaming fetch whose decoded chunks
 * are written progressively into `into`.
 *
 * `urlOrFn` may be a provider `() => string` that is re-evaluated on every
 * fetch (including `refresh()`), so switching a tracked path propagates without
 * recreating the resource. `key` should be set when the URL is dynamic so
 * handles co-locate correctly.
 *
 * **`.vsk` TrackDecl is auto-tracked — do not use `get()` / `set()` with `&`:**
 * `const &[docPath] = track('welcome')` → read/write `docPath` directly. `get`/`set`
 * are only for plain `const x = track(0)` outside `&`.
 *
 * Note the two path kinds:
 * - API route param for `useFetch.stream` has **no file extension** — e.g.
 *   `'/api/docs/' + docPath` where `docPath = 'welcome'` (the API handler
 *   decides the file). 
 * - `<Md>` public file path **must have `.md` / `.markdown` + leading `/`** —
 *   e.g. `'/game.md'`, `'/welcome.md'`, `'/docs/guide.md'` under `public/`.
 *   `'/welcome'` or `'game.md'` without `/` render as literal markdown, not a file.
 *
 * @example
 * ```vsk
 * component Docs {
 *   const &[docPath] = track('welcome')   // API param — no .md needed
 *   const &[doc] = track('')
 *   const res = useFetch.stream(() => '/api/docs/' + docPath, { into: doc, key: 'doc' })
 *   // later: docPath = 'guide/getting-started'; res.refresh() // provider re-reads without recreating
 *   <Md content={doc} />
 *
 *   const &[pubPath] = track('/game.md')  // Md public file — needs .md + leading /
 *   <Md content={pubPath} css />
 *   <Md content="/welcome.md" css />
 * }
 * ```
 * @example
 * ```ts
 * // plain JS (no &): use get/set
 * const docPath = track('welcome');
 * const doc = track('');
 * const res = useFetch.stream(() => '/api/docs/' + get(docPath), { into: doc, key: 'doc' });
 * // later: set(docPath, 'guide'); res.refresh();
 * ```
 */
export interface UseFetchStreamOptions extends Omit<UseFetchOptions<string>, 'body'> {
  /** Target cell that receives the cumulative text after each chunk (`set(into, total)`). */
  into?: Tracked<string>;
  /**
   * Per-chunk callback invoked as `(chunk, total)` after each `set(into, total)`.
   * Useful for progress logging or custom chunk handling without adding another effect.
   */
  onChunk?: (chunk: string, total: string) => void;
}

/**
 * Thrown when `fetch` receives a non-2xx response. Mirrors the runtime's
 * `HttpError` in `@vesk/runtime/src/resource.ts`.
 */
export declare class HttpError extends Error {
  /** HTTP status code (e.g. `404`). Alias of `statusCode`. */
  status: number;
  /** HTTP status code — same as `status`. */
  statusCode: number;
  /**
   * @param status - HTTP status code.
   * @param statusText - HTTP status text (e.g. `"Not Found"`).
   */
  constructor(status: number, statusText: string);
}

/**
 * Thrown when a fetch exceeds `UseFetchOptions.timeout`. The underlying
 * `AbortController` is aborted at the same time.
 */
export declare class TimeoutError extends Error {
  /**
   * @param timeout - Configured timeout in ms.
   */
  constructor(timeout: number);
}

/**
 * SSR data sink that the server renderer and the client handoff share.
 * The server writes via `setSsrData` / `setSsrSink`; the client reads via
 * `getSsrData`; `resolveSsrResources` snapshots and clears it.
 */
export interface SsrDataSink {
  /** Persist `value` under `key` (server: `globalThis.__vsk_ssr_data[key] = value`). */
  set(key: string, value: unknown): void;
  /** Read a previously stashed entry, or `undefined` when absent. */
  get(key: string): unknown | undefined;
  /** Shallow copy of the entire sink (what `resolveSsrResources` returns). */
  snapshot(): Record<string, unknown>;
  /** Clear the sink (called after snapshotting). */
  clear(): void;
}

// ────────────────────────────────────────────────────────────────────────────
// Markdown — Md (canonical props for @vesk/runtime/src/md.ts)
// ────────────────────────────────────────────────────────────────────────────

/**
 * Props for `<Md>` (`@vesk/runtime/src/md.ts`). The renderer is
 * tokenizer-based (no regex) and safe-by-default (raw HTML escaped).
 *
 * `content` is polymorphic:
 * - `string` — literal markdown, e.g. `"# Hello"`.
 * - `Tracked<string>` — a reactive cell (compiler emits the cell itself for
 *   `<Md content={live} />`); the component unwraps with `get` and subscribes
 *   via `effect`, so keystrokes re-render live.
 * - `Resource<string>` / `useFetch.stream` handle — unwrapped to its `into`
 *   cell via `streamCellFrom` when present, otherwise to the string itself.
 * - Absolute public path with extension (`"/…/*.md"` or `"/…/*.markdown"`) —
 *   runtime-loaded: server reads through the adapter-installed
 *   `__vsk_md_read_file` hook (constrained to the app's `publicDir` +
 *   `.md`/`.markdown` suffixes, `//`/`?`/`#`/`\` rejected) and stashes the file
 *   in `__vsk_ssr_data` for hydration; client `fetch(path)` with a per-path
 *   cache cell (`mdPathCache`/`mdPathCells`/`mdPathInflight`); while loading or
 *   when the file is missing the path itself is rendered as literal markdown
 *   (so `/missing.md` is visible, never a blank).
 *
 * Public-path examples (note the required `.md` extension):
 * `"/welcome.md"`, `"/notes.md"`, `"/game.md"`, `"/docs/guide.md"` — all
 * resolved under the app's `public/` dir. `"/welcome"` (no extension) or
 * `"welcome.md"` (no leading `/`) are **not** treated as paths and render as
 * literal markdown text.
 *
 * @example
 * ```vsk
 * component Page {
 *   const &[live] = track('# Live')
 *   const &[doc] = track('')
 *   const &[pubPath] = track('/game.md')   // ← public file, needs .md + leading /
 *   // streaming API route (param has no extension — route decides)
 *   const res = useFetch.stream(() => '/api/docs/' + docPath, { into: doc })
 *   <Md content="# Hello" />
 *   <Md content={live} css />
 *   <Md content={doc} css />                // streams chunk-by-chunk
 *   <Md content={pubPath} css />            // loads /public/game.md at runtime
 *   <Md content="/welcome.md" css />        // static public file
 *   <Md content="/missing.md" css />        // not found → renders "/missing.md" literally
 * }
 * ```
 */
export interface MdProps {
  /** Markdown source — plain string, tracked cell, streamed resource, or absolute public path (`/…/*.md`). */
  content?: string | Tracked<string> | Resource<string>;
  /** Default background for all code blocks (CSS color or `'none'`). Fence-level `bg=` wins. */
  codeBg?: string;
  /** Default code text color. Fence-level `fg=` wins. */
  codeFg?: string;
  /** Code theme preset: `'light'` (default) or `'dark'`. Per-fence `bg=`/`fg=` still win. */
  theme?: 'light' | 'dark';
  /** Extra class for the outer `<div class="vesk-md …">` wrapper. */
  class?: string;
  /** Alias of `class`. */
  className?: string;
  /** Inline style for the outer wrapper. */
  style?: string;
  /**
   * Inject `MD_BASE_CSS` (`true`), a custom stylesheet string, or nothing
   * (`false`/default). The CSS is emitted as `<style data-vesk-md-css>` before
   * the rendered HTML and covers code chrome, tables, task lists, anchors, etc.
   */
  css?: boolean | string;
  /** Per-line spans for CSS-counter line numbers in code chrome. Default `false`. */
  lineNumbers?: boolean;
  /** Copy buttons on code blocks (client-wide). Default `false`. */
  copy?: boolean;
  /** Syntax-highlight code blocks. Default `true`. */
  highlight?: boolean;
  /** Emit `id` anchors on headings (slugified). Default `true`. */
  ids?: boolean;
  /** Autolink bare URLs / emails and `<https://…>` angle links. Default `true`. */
  autolink?: boolean;
  /** Render single line breaks as `<br>` (GFM hard breaks). Default `false`. */
  hardBreaks?: boolean;
  /** Per-instance raw-HTML policy — overrides the global `md.html` config. */
  html?: MdHtmlMode | string;
  /** Per-instance tag allowlist — overrides the global `md.allowTags` config. */
  allowTags?: string[];
  [k: string]: unknown;
}

/**
 * Options for `renderMarkdown(md, opts?)` / `renderMarkdownEx`.
 * Mirrors the global `MdConfig` plus per-render toggles.
 */
export interface MarkdownOptions {
  /** Raw-HTML policy. Default `'escape'` (every HTML-ish construct as visible text). */
  html?: MdHtmlMode;
  /** Tag allowlist for `html: 'allowlist'`. Lowercased during validation. */
  allowTags?: string[];
  /** Autolink bare URLs / emails. Default `true`. */
  autolink?: boolean;
  /** Emit heading `id` anchors. Default `true`. */
  ids?: boolean;
  /** Syntax-highlight fenced code. Default `true`. */
  highlight?: boolean;
  /** GFM hard breaks. Default `false`. */
  hardBreaks?: boolean;
}

/**
 * One passthrough warning produced when `html` is `'allow'` / `'allowlist'`
 * and a raw tag was emitted. Collected per-render and drained via
 * `drainMdHtmlWarnings()` (printed once per `vesk build`) and surfaced by
 * the LSP (`vesk-md-html` diagnostics + hover).
 */
export interface MdHtmlWarning {
  /** Lowercased tag name that passed through (e.g. `"div"`). */
  tag: string;
  /** Up-to-60-char sample of the raw source that was emitted. */
  sample: string;
}
