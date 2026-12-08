import { mkdirSync, copyFileSync, readdirSync, statSync, existsSync, writeFileSync, readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { resolveWithin } from '@vesk/adapter/src/paths';
import { fileImportUrl } from '@vesk/compiler/src/module-url';
import { parse } from '@vesk/compiler/src/parser';
import type { RouteNode, SsgRouteResult } from '@vesk/adapter/src/types';

export function copyStaticAssets(publicDir: string, outDir: string): void {
  const targetDir = resolve(outDir, 'static', 'public');
  mkdirSync(targetDir, { recursive: true });

  if (!existsSync(publicDir)) return;

  function copyDir(src: string, dest: string): void {
    mkdirSync(dest, { recursive: true });
    const entries = readdirSync(src);
    for (const entry of entries) {
      const srcPath = join(src, entry);
      const destPath = join(dest, entry);
      const st = statSync(srcPath);
      if (st.isDirectory()) {
        copyDir(srcPath, destPath);
      } else {
        copyFileSync(srcPath, destPath);
      }
    }
  }

  copyDir(publicDir, targetDir);
}

interface RouteModuleFlags {
  hasStaticProps: boolean;
  hasStaticPaths: boolean;
  /** `export const ssg = false` / `export const prerender = false`. */
  optOut: boolean;
}

function isBooleanLiteral(node: unknown, value: boolean): boolean {
  if (!node || typeof node !== 'object') return false;
  const n = node as { type?: string; value?: unknown };
  return n.type === 'Literal' && n.value === value;
}

/**
 * Classify a route module from its AST instead of source text.
 *
 * Automatic SSG must never infer static-ness from a substring match: a
 * comment or string containing `getStaticProps` would silently flip the
 * classification. Reading the top-level export declarations is exact and also
 * lets a page opt out of automatic prerendering with
 * `export const prerender = false` (or `export const ssg = false`).
 */
export function readRouteModuleFlags(source: string, sourcePath?: string): RouteModuleFlags {
  const flags: RouteModuleFlags = { hasStaticProps: false, hasStaticPaths: false, optOut: false };
  let program: unknown;
  try {
    program = parse(source, sourcePath ? { filename: sourcePath } : {});
  } catch {
    return flags;
  }
  const body = (program as { body?: unknown[] }).body;
  if (!Array.isArray(body)) return flags;
  for (const node of body) {
    if (!node || typeof node !== 'object') continue;
    const n = node as { type?: string; declaration?: unknown };
    if (n.type !== 'ExportNamedDeclaration' || !n.declaration) continue;
    const decl = n.declaration as {
      type?: string;
      id?: { type?: string; name?: string };
      declarations?: Array<{ id?: { type?: string; name?: string }; init?: unknown }>;
    };
    if (decl.type === 'FunctionDeclaration' && decl.id?.name) {
      if (decl.id.name === 'getStaticProps') flags.hasStaticProps = true;
      else if (decl.id.name === 'getStaticPaths') flags.hasStaticPaths = true;
    }
    if (decl.type === 'VariableDeclaration' && Array.isArray(decl.declarations)) {
      for (const d of decl.declarations) {
        const name = d.id && d.id.type === 'Identifier' ? d.id.name : undefined;
        if (!name) continue;
        if (name === 'getStaticProps') flags.hasStaticProps = true;
        else if (name === 'getStaticPaths') flags.hasStaticPaths = true;
        else if ((name === 'ssg' || name === 'prerender') && isBooleanLiteral(d.init, false)) {
          flags.optOut = true;
        }
      }
    }
  }
  return flags;
}

export interface SsgRenderContext {
  /**
   * `route.fullPath` -> built `server/functions/<name>.js`. Rendering a page
   * through its SSR function produces byte-identical output to production
   * (root layout, `#root`, hydration markers, content-hashed client bundle),
   * which is what makes prerendered pages hydrate correctly. Reusing the
   * compiler's standalone `ssg()` here would drop imports, layouts and the
   * client bootstrap.
   */
  ssrFunctions?: Map<string, string>;
  /**
   * `route.fullPath` -> built `server/api/<name>.js` for local API routes.
   * During build-time rendering, relative `/api/...` fetches are dispatched
   * in-process to these handlers so data pages can be prerendered without a
   * live server.
   */
  apiFunctions?: Map<string, string>;
  /** Informational skip log (defaults to stderr). */
  onSkip?: (routePath: string, reason: string) => void;
}

interface SsrFunctionModule {
  handle?: (request: Request) => Promise<Response>;
}

interface ApiFunctionModule {
  handle?: (request: Request) => Promise<Response>;
}

interface RenderedRoute {
  html: string;
}

function skipReason(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message || 'render failed';
}

function toUrl(input: RequestInfo | URL): URL | null {
  try {
    if (typeof input === 'string') return new URL(input, 'http://localhost');
    if (input instanceof URL) return new URL(input.toString());
    if (input && typeof input === 'object' && 'url' in input && typeof (input as Request).url === 'string') {
      return new URL((input as Request).url, 'http://localhost');
    }
  } catch {
    return null;
  }
  return null;
}

async function renderWithSsrFunction(
  funcPath: string,
  routePath: string,
  apiFunctions?: Map<string, string>,
  ssrDataAssetDir?: string,
): Promise<RenderedRoute | { skip: string }> {
  let mod: SsrFunctionModule;
  try {
    mod = (await import(fileImportUrl(funcPath, Date.now()))) as SsrFunctionModule;
  } catch (error) {
    return { skip: `cannot load SSR function: ${skipReason(error)}` };
  }
  if (typeof mod.handle !== 'function') return { skip: 'SSR function has no handle export' };

  const request = new Request(new URL(routePath, 'http://localhost'), {
    headers: { accept: 'text/html' },
  });
  // Build-time rendering captures the route's own output, exactly like
  // Next.js: middleware runs per request (it can read cookies/auth headers and
  // rewrite or short-circuit), so baking its build-time result into the HTML
  // would freeze one request's decision. Skipping the inline chain also means
  // a route whose middleware rewrites elsewhere still gets a valid prerender;
  // the rewrite is applied at request time by the prod server.
  Object.defineProperty(request, '__veskSkipMiddleware', { value: true });

  // Build-time renders dispatch local /api/* fetches in-process so data pages
  // can prerender without a live server. External or unmatched requests are
  // treated as runtime-only and keep the route out of SSG.
  const probe = { fetched: false };
  const realFetch = globalThis.fetch;
  const apiMods = new Map<string, ApiFunctionModule>();
  (globalThis as Record<string, unknown>).__vesk_ssr_inline_data = true;
  if (ssrDataAssetDir) (globalThis as Record<string, unknown>).__vesk_ssr_data_asset_dir = ssrDataAssetDir;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = toUrl(input);
    if (url && url.origin === 'http://localhost' && url.pathname.startsWith('/api/')) {
      const func = apiFunctions?.get(url.pathname);
      if (func) {
        let apiMod = apiMods.get(func);
        if (!apiMod) {
          apiMod = (await import(fileImportUrl(func, Date.now()))) as ApiFunctionModule;
          apiMods.set(func, apiMod);
        }
        if (typeof apiMod.handle === 'function') {
          const req = input instanceof Request
            ? new Request(url, input)
            : new Request(url, init);
          return await apiMod.handle(req);
        }
      }
    }
    probe.fetched = true;
    return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;

  let status: number;
  let contentType: string;
  let html: string;
  try {
    let response: Response;
    try {
      response = await mod.handle(request);
    } catch (error) {
      return { skip: `render threw: ${skipReason(error)}` };
    }
    status = response.status;
    contentType = response.headers.get('content-type') || '';
    html = await response.text();
  } finally {
    globalThis.fetch = realFetch;
    delete (globalThis as Record<string, unknown>).__vesk_ssr_inline_data;
    delete (globalThis as Record<string, unknown>).__vesk_ssr_data_asset_dir;
  }

  if (status !== 200) return { skip: `render returned ${status}` };
  if (probe.fetched) return { skip: 'route fetches data at build time' };
  if (!contentType.includes('text/html')) return { skip: `unexpected content-type ${contentType || '(none)'}` };
  if (html.includes('<!--vesk-ssr-error:')) return { skip: 'route errored during build render' };
  // These handoff scripts are minted per render in the server process. A
  // prerendered file cannot serve the build-time token later, so such a route
  // depends on request-time state and must stay SSR.
  if (html.includes('/ssr-data.js?t=')) return { skip: 'route serializes request-time SSR data' };
  if (html.includes('/store-init.js?t=')) return { skip: 'route reads a persisted per-user store' };

  return { html };
}

function prerenderRelName(routePath: string): string {
  return routePath === '/' ? 'index.html' : `${routePath.startsWith('/') ? routePath.slice(1) : routePath}.html`;
}

export async function generateSsgRoutes(
  routeTree: RouteNode[],
  appDir: string,
  outDir: string,
  plugins?: import('@vesk/types').VeskPlugin[],
  headExtra?: string,
  cssUrls?: string[],
  context: SsgRenderContext = {}
): Promise<SsgRouteResult[]> {
  const { ssg } = await import('@vesk/compiler/src/server-render') as { ssg: (source: string, componentName: string | null, customProps: Record<string, unknown> | undefined, options: Record<string, unknown>) => Promise<{ html: string; body: string; head: string; props: string; clientCode: string; static: boolean; staticLists: boolean }> };
  const prerenderDir = resolve(outDir, 'prerendered');
  mkdirSync(prerenderDir, { recursive: true });

  const ssgOptions: Record<string, unknown> = { plugins, headExtra, cssUrls };
  const ssrFunctions = context.ssrFunctions;
  const apiFunctions = context.apiFunctions;
  const onSkip = context.onSkip || ((routePath: string, reason: string) => {
    console.error(`vesk: ssg skip ${routePath} — ${reason}`);
  });

  const results: SsgRouteResult[] = [];

  async function evaluateExport(src: string, exportName: string, filename?: string): Promise<unknown> {
    try {
      const program = parse(src, filename ? { filename } : {}) as {
        body?: Array<{
          type?: string;
          declaration?: {
            type?: string;
            id?: { name?: string };
            params?: Array<{ start: number; end: number }>;
            body?: { start: number; end: number };
          };
        }>;
      };
      const body = Array.isArray(program.body) ? program.body : [];
      for (const node of body) {
        const decl = node.declaration;
        if (
          node.type === 'ExportNamedDeclaration' &&
          decl?.type === 'FunctionDeclaration' &&
          decl.id?.name === exportName &&
          Array.isArray(decl.params) &&
          decl.body
        ) {
          // Slice the declaration from the AST node ranges — never from a
          // source-text pattern — so nested braces/comments cannot truncate it.
          const params = decl.params.map((p) => src.slice(p.start, p.end));
          const fnBody = src.slice(decl.body.start + 1, decl.body.end - 1);
          const fn = new Function(...params, `return (async () => { ${fnBody} })()`) as (...args: unknown[]) => Promise<unknown>;
          return await fn();
        }
      }
      return null;
    } catch {
      return null;
    }
  }

  function writePrerendered(routePath: string, html: string, params?: Record<string, string>): SsgRouteResult | null {
    const htmlPath = resolveWithin(prerenderDir, prerenderRelName(routePath));
    if (!htmlPath) {
      onSkip(routePath, 'path escaped the prerender output directory');
      return null;
    }
    mkdirSync(resolve(htmlPath, '..'), { recursive: true });
    writeFileSync(htmlPath, html);
    const entry: SsgRouteResult = { path: routePath, html: htmlPath, static: true };
    if (params) entry.params = params;
    results.push(entry);
    return entry;
  }

  async function renderAutomatic(node: RouteNode, pagePath: string, src: string): Promise<void> {
    const funcPath = ssrFunctions?.get(node.fullPath);
    if (funcPath) {
      const rendered = await renderWithSsrFunction(funcPath, node.fullPath, apiFunctions, resolve(outDir, "static", "ssr-data"));
      if ('skip' in rendered) {
        onSkip(node.fullPath, rendered.skip);
        return;
      }
      writePrerendered(node.fullPath, rendered.html);
      return;
    }
    // No built SSR function (unit/direct callers): fall back to the compiler
    // renderer. It cannot reproduce layouts/client bootstrap, so this path is
    // only for callers that have not done a full adapter build.
    try {
      const result = await ssg(src, null, undefined, { ...ssgOptions, sourcePath: pagePath });
      writePrerendered(node.fullPath, result.html);
    } catch (error) {
      onSkip(node.fullPath, skipReason(error));
    }
  }

  async function renderStaticPaths(node: RouteNode, pagePath: string, src: string): Promise<void> {
    const paths = await evaluateExport(src, 'getStaticPaths', pagePath);
    if (!paths || !Array.isArray(paths)) return;
    for (const entry of paths) {
      try {
        const params: Record<string, string> = (entry as Record<string, unknown>).params as Record<string, string> || {};
        const urlPath = (entry as Record<string, unknown>).path as string || node.fullPath;
        const funcPath = ssrFunctions?.get(node.fullPath);
        if (funcPath) {
          const rendered = await renderWithSsrFunction(funcPath, urlPath, apiFunctions, resolve(outDir, "static", "ssr-data"));
          if ('skip' in rendered) {
            onSkip(urlPath, rendered.skip);
            continue;
          }
          writePrerendered(urlPath, rendered.html, params);
          continue;
        }
        const result = await ssg(src, null, params, { ...ssgOptions, sourcePath: pagePath });
        writePrerendered(urlPath, result.html, params);
      } catch (error) {
        const urlPath = (entry as Record<string, unknown>).path || node.fullPath;
        onSkip(String(urlPath), skipReason(error));
      }
    }
  }

  async function renderStaticProps(node: RouteNode, pagePath: string, src: string): Promise<void> {
    try {
      const result = await ssg(src, null, undefined, { ...ssgOptions, sourcePath: pagePath });
      writePrerendered(node.fullPath, result.html);
    } catch (error) {
      onSkip(node.fullPath, skipReason(error));
    }
  }

  async function walk(nodes: RouteNode[]): Promise<void> {
    for (const node of nodes) {
      if (node.page) {
        const pagePath = resolve(appDir, node.sourceDir, 'page.vsk');
        const src = readFileSync(pagePath, 'utf-8');
        const flags = readRouteModuleFlags(src, pagePath);

        if (flags.hasStaticPaths) {
          await renderStaticPaths(node, pagePath, src);
        } else if (flags.hasStaticProps) {
          await renderStaticProps(node, pagePath, src);
        } else {
          // Automatic SSG: literal routes with no ISR revalidation may be
          // prerendered. Dynamic/catch-all routes and explicit opt-outs stay
          // SSR/ISR. Every candidate is verified through the generated SSR
          // function; anything that needs request-time data is classified SSR
          // with an explicit skip reason rather than silently writing stale
          // or empty HTML.
          const isLiteralRoute = !node.isDynamic && !node.isCatchAll;
          const isIsrRoute = (node._revalidate ?? 0) > 0;
          if (!isLiteralRoute) continue;
          if (isIsrRoute) continue;
          if (flags.optOut) {
            onSkip(node.fullPath, 'opted out (export const prerender/ssg = false)');
            continue;
          }
          await renderAutomatic(node, pagePath, src);
        }
      }
      await walk(node.children || []);
    }
  }

  await walk(routeTree);
  return results;
}

export function generateSitemap(
  _routeTree: RouteNode[],
  ssrRoutes: RouteNode[],
  prerenderedRoutes: SsgRouteResult[],
  { siteUrl = 'http://localhost:3000' }: { siteUrl?: string } = {},
): string {
  const urls: Array<{ loc: string; priority: string; changefreq: string }> = [];
  const seen = new Set<string>();

  function addUrl(path: string, priority: string, changefreq: string): void {
    if (seen.has(path)) return;
    seen.add(path);
    const cleanPath = path.endsWith('/') && path !== '/' ? path.slice(0, -1) : path;
    urls.push({ loc: `${siteUrl}${cleanPath}`, priority, changefreq });
  }

  for (const r of prerenderedRoutes) {
    addUrl(r.path, '0.80', 'weekly');
  }

  function walk(nodes: RouteNode[]): void {
    for (const node of nodes) {
      if (node.page && !node.fullPath.includes(':')) {
        addUrl(node.fullPath, '0.64', 'daily');
      }
      walk(node.children || []);
    }
  }
  walk(ssrRoutes);

  let xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
  xml += '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n';
  for (const u of urls) {
    xml += '  <url>\n';
    xml += `    <loc>${u.loc}</loc>\n`;
    xml += `    <changefreq>${u.changefreq}</changefreq>\n`;
    xml += `    <priority>${u.priority}</priority>\n`;
    xml += '  </url>\n';
  }
  xml += '</urlset>\n';
  return xml;
}

export function generateRobotsTxt(siteUrl = 'http://localhost:3000'): string {
  return `User-agent: *
Allow: /
Sitemap: ${siteUrl}/sitemap.xml
`;
}
