import { createHash } from 'crypto';
import { readdirSync, statSync, existsSync } from 'fs';
import { tmpdir } from 'os';
import { join, extname, resolve, dirname } from 'path';
import type { ApiRouteNode } from '@vesk/compiler/src/types';
import { collapseSlashes } from '@vesk/compiler/src/router';
import { assertSameOrigin, DEFAULT_MAX_BODY_BYTES } from '@vesk/compiler/src/server-utils';
import { parseCookies } from '@vesk/compiler/src/server-cookies';
import { formDataToRecord, toHeadersMap } from '@vesk/runtime/src/request';
import { resolvePreviousRoute } from '@vesk/runtime/src/previous-route';
import { fileImportUrl } from '@vesk/compiler/src/module-url';
import { prepareApiRouteGraph } from '@vesk/compiler/src/api-module-prepare';
import type { FormDataRecord, MiddlewareCookies, PreviousRouteInfo, TypedFormHelpers, TypedParamHelpers, TypedQueryHelpers, VeskHeaders } from '@vesk/compiler/src/types';

export { parseCookies };

export function apiRouteSegmentName(p: string): string {
  let end = p.length;
  while (end > 0 && (p[end - 1] === '/' || p[end - 1] === '\\')) end--;
  let start = end;
  while (start > 0 && p[start - 1] !== '/' && p[start - 1] !== '\\') start--;
  return p.slice(start, end);
}


export function scanApiRoutes(apiDir: string): ApiRouteNode[] {
  if (!existsSync(apiDir)) return [];
  return scanApiDir(apiDir, apiDir, '/');
}

function scanApiDir(rootDir: string, dir: string, parentPath: string): ApiRouteNode[] {
  const nodes: ApiRouteNode[] = [];
  let entries: string[];
  try { entries = readdirSync(dir); } catch { return nodes; }

  let hasRoute = false;
  let routeFileName: string | null = null;
  for (const entry of entries) {
    if (entry === 'route.js' || entry === 'route.ts') {
      hasRoute = true;
      routeFileName = entry;
      break;
    }
  }

  const segName = apiRouteSegmentName(dir);
  const isDynamic = segName.startsWith('[') && segName.endsWith(']') && !segName.startsWith('[...');
  const isCatchAll = segName.startsWith('[...') && segName.endsWith(']');
  const isPrivate = segName.startsWith('_');
  const isRouteGroup = segName.startsWith('(') && segName.endsWith(')');

  if (isPrivate && dir !== rootDir) return nodes;

  if (isRouteGroup) {
    for (const entry of entries) {
      const entryPath = join(dir, entry);
      let entryStat;
      try { entryStat = statSync(entryPath); } catch { continue; }
      if (entryStat.isDirectory()) {
        const childNodes = scanApiDir(rootDir, entryPath, parentPath);
        nodes.push(...childNodes);
      }
    }
    return nodes;
  }

  let seg = '';
  if (dir === rootDir) {
    seg = '';
  } else if (isDynamic) {
    seg = ':' + segName.slice(1, -1);
  } else if (isCatchAll) {
    seg = ':' + segName.slice(4, -1);
  } else {
    seg = segName;
  }

  const fullPath = seg
    ? (parentPath === '/' ? '/' : parentPath + '/') + seg
    : (parentPath || '/');

  const node: ApiRouteNode = {
    path: seg,
    fullPath: collapseSlashes(fullPath) || '/',
    isDynamic,
    isCatchAll,
    filePath: hasRoute && routeFileName ? join(dir, routeFileName) : null,
    children: [],
  };

  for (const entry of entries) {
    const entryPath = join(dir, entry);
    let entryStat;
    try { entryStat = statSync(entryPath); } catch { continue; }
    if (entryStat.isDirectory()) {
      const childNodes = scanApiDir(rootDir, entryPath, fullPath);
      node.children.push(...childNodes);
    }
  }

  if (node.filePath || node.children.length > 0) {
    nodes.push(node);
  }

  return nodes;
}

/**
 * Sibling precedence: root > static > dynamic > catch-all. A literal segment
 * must win over a `[param]` that would otherwise swallow it, so `/users/me`
 * resolves to the static `me` route and not to `/users/:id`. Children arrive
 * in `readdirSync` order (alphabetical, which puts `[id]` before `me`), so the
 * precedence has to be stated here instead of being left to the filesystem.
 * Ties keep their original order.
 */
function specificityRank(node: ApiRouteNode): number {
  if (node.fullPath === '/') return 0;
  if (node.isCatchAll) return 3;
  if (node.isDynamic) return 2;
  return 1;
}

function bySpecificity(nodes: ApiRouteNode[]): ApiRouteNode[] {
  if (nodes.length < 2) return nodes;
  return nodes
    .map((node, index) => ({ node, index, rank: specificityRank(node) }))
    .sort((a, b) => (a.rank - b.rank) || (a.index - b.index))
    .map(entry => entry.node);
}

export function matchApiUrl(tree: ApiRouteNode[], pathname: string): { node: ApiRouteNode; params: Record<string, string> } | null {
  let normalized = pathname.split('?')[0].split('#')[0];
  // strip a leading /api segment (exact or followed by /) without regex
  if (normalized === '/api') {
    normalized = '/';
  } else if (normalized.startsWith('/api/') && !normalized.startsWith('//')) {
    normalized = normalized.slice(4);
  }
  const parts = normalized.split('/').filter(Boolean);
  const params: Record<string, string> = {};

  /** Undo params captured by a branch that matched nothing downstream. */
  function restoreParams(snapshot: Record<string, string>): void {
    for (const key of Object.keys(params)) {
      if (!(key in snapshot)) delete params[key];
    }
    for (const key of Object.keys(snapshot)) params[key] = snapshot[key];
  }

  function matchNodes(nodes: ApiRouteNode[], partIndex: number): ApiRouteNode | null {
    for (const node of bySpecificity(nodes)) {
      // The root node owns no segment of its own, so it is transparent: the
      // same position is matched against its children.
      if (node.fullPath === '/') {
        if (partIndex >= parts.length && node.filePath) return node;
        return matchNodes(node.children, partIndex);
      }

      const part = partIndex < parts.length ? parts[partIndex] : undefined;

      if (node.isCatchAll) {
        // `[...rest]` absorbs every remaining segment, including none at all.
        // It only counts as a match when it has a handler to run.
        if (!node.filePath) continue;
        const paramName = node.path.startsWith(':') ? node.path.slice(1) : node.path;
        params[paramName] = parts.slice(partIndex).map(decodeURIComponent).join('/');
        return node;
      }

      // Every other node owns exactly one segment, which has to be consumed by
      // the URL. Once the URL is exhausted the node's own segment never
      // matched, so it cannot be the handler — keep looking. Matching here
      // anyway is what let `/api/users` resolve to `/api/users/:id`, handing a
      // directory's collection URL to its dynamic child with no params at all.
      if (part === undefined) continue;

      if (node.isDynamic) {
        const paramName = node.path.startsWith(':') ? node.path.slice(1) : node.path;
        params[paramName] = decodeURIComponent(part);
        if (node.children.length > 0) {
          const snapshot = { ...params };
          const result = matchNodes(node.children, partIndex + 1);
          if (result) return result;
          restoreParams(snapshot);
        }
        if (node.filePath) return node;
        delete params[paramName];
        continue;
      }

      if (node.path === part) {
        // The URL ends here, so this node is the match: return its own handler
        // instead of descending. Descending first let a `[param]` child swallow
        // a directory's collection URL even though that directory had a
        // `route.ts` of its own.
        if (partIndex + 1 >= parts.length && node.filePath) return node;
        if (node.children.length > 0) {
          const snapshot = { ...params };
          const result = matchNodes(node.children, partIndex + 1);
          if (result) return result;
          restoreParams(snapshot);
        }
        if (node.filePath) return node;
        continue;
      }
    }
    return null;
  }

  const matched = matchNodes(tree, 0);
  if (!matched) return null;
  return { node: matched, params: { ...params } };
}

export interface DevCache extends Map<string, number> {}

export type BuildWebRequestInput = {
  method?: string;
  headers?: Record<string, string | string[] | number | undefined>;
  socket?: { remoteAddress?: string };
  [Symbol.asyncIterator](): AsyncIterableIterator<Buffer | Uint8Array | string>;
};

/**
 * Build a standard Web API Request from a Node.js IncomingMessage.
 *
 * When `body` is omitted, the body is read lazily from the Node stream and
 * `json()`/`text()` are patched accordingly. A `cookies` getter is attached
 * with both direct record access and `cookies.get(name)`.
 */
export function buildWebRequest(
  nodeReq: BuildWebRequestInput,
  url: string,
  body?: BodyInit | null,
  options?: { maxBodyBytes?: number; params?: Record<string, string> }
): Request & TypedFormHelpers & TypedQueryHelpers & TypedParamHelpers & {
  cookies: MiddlewareCookies;
  query: Record<string, string>;
  params: Record<string, string>;
  readonly previousRoute: string | null;
  readonly previousRouteInfo: PreviousRouteInfo;
  readonly previousRouteHeaders: VeskHeaders;
} {
  const parsedUrl = new URL(url, `http://${nodeReq.headers?.host || 'localhost'}`);
  const method = nodeReq.method || 'GET';
  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries(nodeReq.headers || {})) {
    headers[k] = Array.isArray(v) ? v.join(', ') : v === undefined ? '' : String(v);
  }

  const webRequest = new Request(parsedUrl, { method, headers, body: body ?? null });

  let _bodyBuffer: Buffer | null = null;
  let _bodyBufferPromise: Promise<Buffer> | null = null;
  const max = options?.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES;
  const getBody = async (): Promise<Buffer> => {
    if (_bodyBuffer) return _bodyBuffer;
    if (!_bodyBufferPromise) {
      _bodyBufferPromise = (async () => {
        let bytes: Buffer;
        if (body === undefined) {
          const chunks: Uint8Array[] = [];
          let total = 0;
          for await (const chunk of nodeReq) {
            const part = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
            total += part.byteLength;
            if (total > max) throw tooLargeError(max);
            chunks.push(part as Uint8Array);
          }
          bytes = Buffer.concat(chunks as Buffer[]);
        } else if (body === null) {
          bytes = Buffer.alloc(0);
        } else {
          bytes = Buffer.from(await webRequest.clone().arrayBuffer());
        }
        if (bytes.byteLength > max) throw tooLargeError(max);
        return bytes;
      })();
    }
    _bodyBuffer = await _bodyBufferPromise;
    return _bodyBuffer;
  };

  let _formDataPromise: Promise<FormData> | null = null;
  const getFormData = (): Promise<FormData> => {
    if (!_formDataPromise) {
      _formDataPromise = (async () => {
        const bytes = await getBody();
        const ct = String(headers['content-type'] || '');
        if (ct.includes('multipart/form-data')) {
          const temp = new Request('http://localhost', { method: 'POST', headers, body: bytes as unknown as BodyInit });
          return temp.formData();
        }
        if (!ct.includes('x-www-form-urlencoded')) {
          throw new TypeError('Could not parse content as FormData');
        }
        const fd = new FormData();
        for (const [k, v] of new URLSearchParams(bytes.toString()).entries()) fd.append(k, v);
        return fd;
      })();
    }
    return _formDataPromise;
  };

  Object.defineProperties(webRequest, {
    getBody: { value: getBody, configurable: true },
    json: {
      value: async () => {
        const bytes = await getBody();
        try {
          return JSON.parse(bytes.toString());
        } catch {
          return null;
        }
      },
      configurable: true,
    },
    text: { value: async () => (await getBody()).toString('utf-8'), configurable: true },
    formData: { value: getFormData, configurable: true },
  });

  const rawCookies = parseCookies(String(nodeReq.headers?.cookie || ''));
  Object.defineProperty(webRequest, 'cookies', { get: () => rawCookies, enumerable: true });

  const query: Record<string, string> = {};
  for (const [k, v] of parsedUrl.searchParams.entries()) query[k] = v;
  Object.defineProperty(webRequest, 'query', { get: () => query, enumerable: true });

  let routeParams = { ...(options?.params ?? {}) };
  Object.defineProperty(webRequest, 'params', {
    get: () => routeParams,
    set: (value: Record<string, string>) => { routeParams = value; },
    enumerable: true,
    configurable: true,
  });

  const typed = webRequest as Request & TypedFormHelpers & TypedQueryHelpers & TypedParamHelpers;
  typed.formDataAs = async <T extends object = FormDataRecord>(): Promise<T> =>
    formDataToRecord(await typed.formData()) as T;
  typed.paramsAs = <T extends object = Record<string, string>>(): T => routeParams as T;
  typed.queryAs = <T extends object = Partial<Record<string, string>>>(): T => query as T;
  typed.headersAs = <T extends object = Record<string, string | undefined>>(): T => {
    const out: Record<string, string> = {};
    webRequest.headers.forEach((value, key) => { out[key] = value; });
    return out as T;
  };
  typed.cookiesAs = <T extends object = Record<string, string | undefined>>(): T =>
    ({ ...rawCookies }) as unknown as T;

  let previousRouteInfo: PreviousRouteInfo | null = null;
  const getPreviousRouteInfo = () => {
    if (!previousRouteInfo) {
      previousRouteInfo = resolvePreviousRoute({
        headers: webRequest.headers,
        query,
        origin: parsedUrl.origin,
      });
    }
    return previousRouteInfo;
  };
  Object.defineProperties(webRequest, {
    previousRouteInfo: { get: getPreviousRouteInfo, enumerable: true },
    previousRouteHeaders: { get: () => getPreviousRouteInfo().headers, enumerable: true },
    previousRoute: { get: () => getPreviousRouteInfo().route, enumerable: true },
  });

  return webRequest as Request & TypedFormHelpers & TypedQueryHelpers & TypedParamHelpers & {
    cookies: MiddlewareCookies;
    query: Record<string, string>;
    params: Record<string, string>;
    readonly previousRoute: string | null;
    readonly previousRouteInfo: PreviousRouteInfo;
    readonly previousRouteHeaders: VeskHeaders;
  };
}

export function tooLargeError(max: number): Error & { status: number } {
  const err = new Error(`Request body exceeds limit (${max} bytes)`) as Error & { status: number };
  err.status = 413;
  return err;
}

export function devApiModuleDir(filePath: string): string {
  const systemTmp = resolve(tmpdir());
  let projectRoot = dirname(filePath);
  while (true) {
    if (projectRoot === systemTmp || dirname(projectRoot) === projectRoot) {
      projectRoot = process.cwd();
      break;
    }
    if (existsSync(join(projectRoot, 'package.json'))) break;
    projectRoot = dirname(projectRoot);
  }
  const key = createHash('sha256').update(filePath).digest('hex').slice(0, 16);
  return resolve(projectRoot, '.vesk', 'api-modules', key);
}

export async function executeApiRoute(
  filePath: string,
  method: string,
  request: Request,
  params: Record<string, string> = {},
  locals: Record<string, unknown> = {},
  devCache?: DevCache,
  envCacheKey?: string | number
): Promise<Response | null> {
  let mod: Record<string, unknown>;
  try {
    let importPath = filePath;
    let cacheKey: string | number | undefined = devCache?.get(filePath);
    if (devCache) {
      const outputDir = devApiModuleDir(filePath);
      const prepared = await prepareApiRouteGraph(filePath, outputDir, outputDir);
      importPath = prepared.modulePath;
      cacheKey = envCacheKey === undefined ? prepared.cacheKey : `${prepared.cacheKey}-${String(envCacheKey)}`;
    }
    mod = await import(fileImportUrl(importPath, cacheKey)) as Record<string, unknown>;
  } catch (e: unknown) {
    const err = e as Error & { cause?: unknown };
    const details = err?.stack || err?.message || String(e);
    if (devCache) {
      console.error(`[vesk] API route failed to load: ${filePath}\n${details}`);
    }
    const body = devCache
      ? { error: 'Failed to load route module', route: filePath, details, message: err?.message || String(e) }
      : { error: 'Failed to load route module' };
    return new Response(JSON.stringify(body), {
      status: 500, headers: { 'Content-Type': 'application/json' },
    });
  }

  const routeConfig = (mod.config || {}) as Record<string, unknown>;

  // Default CSRF defense for mutating API calls: same-origin check unless the
  // route opts out via `config.csrf = false`.
  {
    const methodUpper = method.toUpperCase();
    if (routeConfig.csrf !== false && methodUpper !== 'GET' && methodUpper !== 'HEAD' && methodUpper !== 'OPTIONS') {
      try {
        assertSameOrigin({
          method: methodUpper,
          headers: Object.fromEntries([...request.headers.entries()].map(([k, v]) => [k, Array.isArray(v) ? v.join(', ') : v])),
        });
      } catch {
        return new Response(JSON.stringify({ error: 'Cross-origin request blocked' }), {
          status: 403, headers: { 'Content-Type': 'application/json' },
        });
      }
    }
  }

  const handler = mod[method] as ((req: Request, ctx: { params: Promise<Record<string, string>> }) => Response | Promise<Response>) | undefined;
  if (!handler) {
    if (method === 'OPTIONS') {
      const allowed = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']
        .filter(m => mod[m]);
      return new Response(null, {
        status: 204,
        headers: { Allow: allowed.join(', ') },
      });
    }
    return new Response(JSON.stringify({ error: `Method ${method} not allowed` }), {
      status: 405, headers: { 'Content-Type': 'application/json', Allow: ['GET','POST','PUT','PATCH','DELETE','HEAD','OPTIONS'].filter(m => mod[m]).join(', ') },
    });
  }

  const ctx: Record<string, unknown> = {
    headers: toHeadersMap(request.headers),
    url: request.url,
    method: request.method,
    cookies: parseCookies(request.headers.get('cookie') || ''),
    locals,
    _request: request,
    params,
  };

  Object.defineProperty(request, 'locals', {
    get: () => locals,
    enumerable: true,
  });
  Object.defineProperty(request, 'get', {
    value: (key: string) => locals[key],
    writable: true,
    configurable: true,
  });
  Object.defineProperty(request, 'set', {
    value: (key: string, value: unknown) => {
      locals[key] = value;
    },
    writable: true,
    configurable: true,
  });

  const prev = (globalThis as Record<string, unknown>).__vesk_request;
  (globalThis as Record<string, unknown>).__vesk_request = ctx;
  try {
    let signal = request.signal;
    if (routeConfig.maxDuration) {
      const controller = new AbortController();
      const timeout = setTimeout(
        () => controller.abort(new Error(`Request timed out after ${routeConfig.maxDuration}s`)),
        (routeConfig.maxDuration as number) * 1000
      );
      signal = controller.signal;
      Object.defineProperty(request, 'signal', { value: signal, writable: false });
    }

    // A route hook may be exported as a single function (the documented form)
    // or as an array of them. Normalize both instead of assuming an array.
    const toHookList = <T,>(v: unknown): Array<(req: Request, arg: T) => Response | Promise<Response>> => {
      if (v == null) return [];
      return (Array.isArray(v) ? v : [v]) as Array<(req: Request, arg: T) => Response | Promise<Response>>;
    };
    for (const hook of toHookList<Record<string, unknown>>(mod.beforeRequest)) {
      const hookResult = await hook(request, { params, locals });
      if (hookResult instanceof Response) return hookResult;
    }

    const { runHooks: execHooks } = await import('@vesk/runtime/server') as { runHooks: (name: string, ...args: unknown[]) => Promise<Response | undefined> };
    let globalHookResult = await execHooks('beforeRequest', request, { params, locals });
    if (globalHookResult instanceof Response) return globalHookResult;

    let response: unknown;
    try {
      response = await handler(request, { params: Promise.resolve(params) });
    } catch (e: unknown) {
      let errorResult = await execHooks('onError', e, request);
      if (errorResult instanceof Response) return errorResult;
      const err = e as Error & { cause?: unknown };
      const details = err?.stack || err?.message || String(e);
      if (devCache) {
        console.error(`[vesk] API route handler failed: ${filePath}\n${details}`);
        return new Response(JSON.stringify({ error: 'API route handler failed', route: filePath, details, message: err?.message || String(e) }), {
          status: 500, headers: { 'Content-Type': 'application/json' },
        });
      }
      throw e;
    }

    for (const hook of toHookList<unknown>(mod.afterRequest)) {
      const hookResult = await hook(request, response);
      if (hookResult instanceof Response) response = hookResult;
    }

    let globalAfterResult = await execHooks('afterRequest', request, response);
    if (globalAfterResult instanceof Response) response = globalAfterResult;

    const respObj = response as { build?: () => void };
    if (typeof respObj?.build === 'function') {
      respObj.build();
    }

    if (response instanceof Response) {
      const rewriteUrl = response.headers.get('x-vesk-rewrite');
      if (rewriteUrl) {
        return executeRewrite(rewriteUrl, request) as unknown as Response;
      }
      if (response.headers.get('x-vesk-next')) {
        return null;
      }
      return response;
    }
    return new Response(JSON.stringify(response), {
      status: 200, headers: { 'Content-Type': 'application/json' },
    });
  } catch (e: unknown) {
    const err = e as Error & { name: string; status?: number; url?: string };
    if (err.name === 'Redirect') {
      return new Response(null, {
        status: err.status || 302,
        headers: { Location: err.url || '' },
      });
    }
    if (err.name === 'NotFoundError') {
      return new Response(JSON.stringify({ error: 'Not Found' }), {
        status: 404, headers: { 'Content-Type': 'application/json' },
      });
    }
    // never leak internal error messages in production responses
    const body = devCache ? { error: err.message } : { error: 'Internal Server Error' };
    return new Response(JSON.stringify(body), {
      status: 500, headers: { 'Content-Type': 'application/json' },
    });
  } finally {
    (globalThis as Record<string, unknown>).__vesk_request = prev;
  }
}

async function executeRewrite(url: string, originalRequest: Request): Promise<Request> {
  const rewriteReq = new Request(url, {
    method: originalRequest.method,
    headers: originalRequest.headers,
    body: originalRequest.body,
  });
  if ((originalRequest as unknown as Record<string, unknown>).locals) {
    Object.defineProperty(rewriteReq, 'locals', {
      get: () => (originalRequest as unknown as Record<string, unknown>).locals,
      enumerable: true,
    });
  }
  return rewriteReq;
}
