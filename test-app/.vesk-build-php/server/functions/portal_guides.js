import { __veskModules } from '../__vesk-modules.mjs';
import { __veskPlans } from '../__vesk-plans.mjs';
import { renderFullPage, renderPageStream, renderPage, hydratePrecompile, parseCookies, toHeadersMap, getAction, validateActionInput, issuesToFieldMap, storeDataScriptGlobal, withSsrStore, assertSameOrigin, VeskRequest, VeskResponse, toVeskResponse, installPersistedStoreServerHooks, persistedStoreCookieName, getPersistedStoreKeys, resetPersistedStoreKeys, buildStorePrePaintPayload, storeInitScriptGlobal, storeInitScriptTag } from '../runtime.js';
// ── Middleware chain (inline) ──

async function mw_0(ctx, next) {
ctx.set('user', { id: 1, name: 'Alice' });
	ctx.set('db', { query: () => 'db-result' });
	ctx.set('startTime', Date.now());
	console.log("user: ", ctx.get("user"));

	const session = ctx.cookies?.get ? ctx.cookies.get('session') : ctx.cookie?.('session');

	if (session) ctx.header?.('x-session-seen', session);

	const eventSession = ctx.get('eventSession');

	if (eventSession) ctx.header?.('x-event-session-seen', String(eventSession));

	const eventSessionDirect = ctx.get('eventSessionDirect');

	if (eventSessionDirect) ctx.header?.('x-event-session-direct', String(eventSessionDirect));

	ctx.header?.('x-header-map', ctx.headers instanceof Map ? '1' : '0');
	ctx.header?.('x-header-size', String(ctx.headers.size));

	const probeHeader = ctx.headers.get('x-probe');

	if (probeHeader) ctx.header?.('x-header-probe', probeHeader);

	const eventHeader = ctx.get('eventHeader');

	if (eventHeader) ctx.header?.('x-event-header-seen', String(eventHeader));

	ctx.header?.('x-event-header-map', ctx.get('eventHeaderIsMap') ? '1' : '0');

	const previousRouteFromContext = ctx.previousRoute;
	const previousRouteSource = ctx.previousRouteInfo.source;

	if (previousRouteFromContext) ctx.header?.('x-previous-route-ctx', previousRouteFromContext);
	if (previousRouteSource) ctx.header?.('x-previous-route-source', previousRouteSource);

	if (ctx.url.pathname === '/api/previous-route' && ctx.url.searchParams.get('set') === '1') {
		ctx.previousRoute = '/set-by-middleware';
	}

	if (ctx.url.pathname === '/api/mw-rewrite') {
		return next(ctx.url.searchParams.get('to') || '/api/mw-rewrite-target');
	}

	if (ctx.url.pathname === '/mw-rewrite') {
		return next('/mw-rewrite-target');
	}

	if (ctx.url.pathname === '/mw-page-to-api') {
		return next('/api/mw-rewrite-target');
	}

	if (ctx.url.pathname === '/mw-cookie' || ctx.url.pathname === '/api/mw-cookie') {
		const res = await next();

		if (res) {
			res.setCookie('mw_seen', '1', { path: '/', httpOnly: false, secure: false });
			res.setCookie('mw_clear', 'x', { path: '/' });
			res.clearCookie('mw_clear', { path: '/' });
			res.headers.set('x-mw', 'ok');
		}

		return res;
	}

	return next();
}

const __mwChain = [mw_0];


const __mwVeskResponse = (typeof VeskResponse !== "undefined" && VeskResponse) ? VeskResponse : (globalThis.VeskResponse || null);

function __mwMakeResponse(body, init) {
  try { if (__mwVeskResponse) return new __mwVeskResponse(body, init); } catch {}
  return new Response(body, init);
}

function __mwCloneResponse(res) {
  if (!res || !(res instanceof Response)) return res;
  const init = { status: res.status, statusText: res.statusText, headers: new Headers(res.headers) };
  let out;
  try { out = __mwVeskResponse ? new __mwVeskResponse(res.body, init) : new Response(res.body, init); } catch { out = new Response(res.body, init); }
  try {
    if (Array.isArray(res._cookieHeaders)) {
      if (Array.isArray(out._cookieHeaders)) out._cookieHeaders.push(...res._cookieHeaders);
      else out._cookieHeaders = [...res._cookieHeaders];
    }
    if (res._secHeaders && typeof res._secHeaders === "object") out._secHeaders = { ...(out._secHeaders && typeof out._secHeaders === "object" ? out._secHeaders : {}), ...res._secHeaders };
    if (res._finalStatus != null && out._finalStatus == null) out._finalStatus = res._finalStatus;
  } catch {}
  if (typeof out.build === "function") try { out.build(); } catch {}
  return out;
}

function __mwBindResult(data, schema) {
  if (schema && typeof schema.safeParse === "function") {
    try {
      const r = schema.safeParse(data);
      if (r && typeof r === "object" && "success" in r) return r.success ? { data: r.data } : { error: r.error };
    } catch (e) { return { error: e }; }
  }
  return { data };
}

const __PREVIOUS_ROUTE_HEADER = "x-vesk-previous-route";
const __RETURN_TO_HEADER = "x-return-to";
const __REFERRER_HEADER = "referer";

function __mwReadHeader(headers, name) {
  if (!headers) return null;
  try {
    if (typeof headers.get === "function") {
      const value = headers.get(name);
      return value == null || value === "" ? null : String(value);
    }
  } catch {}
  const value = headers[name];
  if (value == null) return null;
  return Array.isArray(value) ? value.join(", ") : String(value);
}

function __mwRelevantHeaders(headers) {
  const out = new Map();
  for (const name of [__PREVIOUS_ROUTE_HEADER, __RETURN_TO_HEADER, __REFERRER_HEADER]) {
    const value = __mwReadHeader(headers, name);
    if (value != null) out.set(name, value);
  }
  return out;
}

function __mwPreviousOrigin(url) {
  const raw = String((url && url.href) || url || "http://vesk.local");
  try { return new URL(raw, "http://vesk.local").origin; } catch { return "http://vesk.local"; }
}

function __mwSameRouteOrigin(value, base) {
  if (value.protocol !== base.protocol) return false;
  const host = (name) => {
    const lower = String(name).toLowerCase();
    return lower === "localhost" || lower === "127.0.0.1" || lower === "::1" || lower === "[::1]" ? "loopback" : lower;
  };
  const port = (url) => url.port || (url.protocol === "https:" ? "443" : "80");
  const valueHost = host(value.hostname);
  if (valueHost !== host(base.hostname)) return false;
  const valuePort = port(value);
  const basePort = port(base);
  if (valuePort === basePort) return true;
  return valueHost === "loopback" && (valuePort === "80" || basePort === "80");
}

function __mwSanitizePreviousRoute(value, origin) {
  if (typeof value !== "string") return null;
  const raw = value.trim();
  const backslash = String.fromCharCode(92);
  if (!raw || raw[0] === backslash) return null;
  if (raw.startsWith("//") || raw.startsWith("/" + backslash)) return null;
  const isPath = raw.charCodeAt(0) === 47;
  if (!isPath && raw.indexOf(":") === -1) return null;
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    if (code < 32 || code === 127) return null;
  }
  try {
    const base = new URL(origin);
    const parsed = new URL(raw, base);
    if (!__mwSameRouteOrigin(parsed, base)) return null;
    if (parsed.pathname.startsWith("//") || parsed.pathname.startsWith("/" + backslash)) return null;
    return parsed.pathname + parsed.search + parsed.hash;
  } catch { return null; }
}

function __mwResolvePreviousRoute(headers, url, origin) {
  const relevant = __mwRelevantHeaders(headers);
  const query = { next: null, returnTo: null };
  try {
    const parsed = new URL(String((url && url.href) || url || "http://vesk.local"), origin);
    query.next = parsed.searchParams.get("next");
    query.returnTo = parsed.searchParams.get("returnTo");
  } catch {}
  const candidates = [
    [__PREVIOUS_ROUTE_HEADER, relevant.get(__PREVIOUS_ROUTE_HEADER)],
    [__RETURN_TO_HEADER, relevant.get(__RETURN_TO_HEADER)],
    ["query", query.next || query.returnTo],
    [__REFERRER_HEADER, relevant.get(__REFERRER_HEADER)],
  ];
  for (const [source, value] of candidates) {
    const route = __mwSanitizePreviousRoute(value, origin);
    if (route) return { route, source, headers: relevant };
  }
  return { route: null, source: null, headers: relevant };
}

function __mwAttachCtx(ctx) {
  let __mwCookieValues = null;
  if (!(ctx.headers instanceof Map)) {
    const __hSource = ctx.headers || (ctx.request && ctx.request.headers);
    const __hMap = new Map();
    if (__hSource) {
      try {
        if (typeof __hSource.forEach === "function" && typeof __hSource.get === "function") {
          __hSource.forEach((value, name) => __hMap.set(String(name).toLowerCase(), String(value)));
        } else if (typeof __hSource.entries === "function") {
          for (const [name, value] of __hSource.entries()) __hMap.set(String(name).toLowerCase(), Array.isArray(value) ? value.join(", ") : String(value));
        } else {
          for (const name of Object.keys(__hSource)) {
            const value = __hSource[name];
            if (value !== undefined && value !== null) __hMap.set(name.toLowerCase(), Array.isArray(value) ? value.join(", ") : String(value));
          }
        }
      } catch {}
    }
    ctx.headers = __hMap;
  }
  if (!Array.isArray(ctx.errors)) ctx.errors = [];
  if (typeof ctx.error !== "function") ctx.error = (err) => { ctx.errors.push({ error: err }); return err; };
  if (!ctx.__pendingHeaders) ctx.__pendingHeaders = {};
  if (ctx.cookies && typeof ctx.cookies.get !== "function") {
    try {
      __mwCookieValues = Object.assign({}, ctx.cookies);
      Object.defineProperty(ctx.cookies, "get", { value: (name) => {
        const value = ctx.cookies[name];
        return typeof value === "function" && Object.prototype.hasOwnProperty.call(__mwCookieValues, name) ? __mwCookieValues[name] : value;
      }, enumerable: false, configurable: true });
    } catch {}
  }
  if (typeof ctx.cookie !== "function") ctx.cookie = (name) => {
    if (ctx.cookies && typeof ctx.cookies.get === "function") return ctx.cookies.get(name);
    const value = ctx.cookies ? ctx.cookies[name] : undefined;
    return __mwCookieValues && typeof value === "function" && Object.prototype.hasOwnProperty.call(__mwCookieValues, name) ? __mwCookieValues[name] : value;
  };
  if (typeof ctx.getHeader !== "function") ctx.getHeader = (name) => (ctx.request && ctx.request.headers ? ctx.request.headers.get(String(name)) : null);
  if (typeof ctx.header !== "function") ctx.header = (name, value) => {
    const key = String(name).toLowerCase();
    if (value == null) delete ctx.__pendingHeaders[key];
    else ctx.__pendingHeaders[key] = String(value);
  };
  const __mwPreviousOriginValue = __mwPreviousOrigin(ctx.url);
  const __mwPreviousUrlValue = ctx.url;
  let __mwPreviousRouteOverride = null;
  const __mwPreviousInfo = () => __mwResolvePreviousRoute(ctx.headers, __mwPreviousUrlValue, __mwPreviousOriginValue);
  try {
    Object.defineProperty(ctx, "previousRoute", {
      configurable: true,
      enumerable: true,
      get: () => __mwPreviousRouteOverride !== null ? __mwPreviousRouteOverride : __mwPreviousInfo().route,
      set: (value) => {
        const safe = __mwSanitizePreviousRoute(value, __mwPreviousOriginValue);
        __mwPreviousRouteOverride = safe;
        ctx.header(__PREVIOUS_ROUTE_HEADER, safe);
      },
    });
    Object.defineProperty(ctx, "previousRouteInfo", {
      configurable: true,
      enumerable: true,
      get: () => {
        const info = __mwPreviousInfo();
        if (__mwPreviousRouteOverride === null) return info;
        return { route: __mwPreviousRouteOverride, source: __PREVIOUS_ROUTE_HEADER, headers: info.headers };
      },
    });
    Object.defineProperty(ctx, "previousRouteHeaders", {
      configurable: true,
      enumerable: true,
      get: () => __mwPreviousInfo().headers,
    });
  } catch {}
  if (typeof ctx.status !== "function") ctx.status = (code) => __mwCloneResponse(__mwMakeResponse(null, { status: code }));
  if (typeof ctx.json !== "function") ctx.json = (body, init) => {
    const headers = Object.assign({ "Content-Type": "application/json" }, (init && init.headers) || {});
    try {
      if (__mwVeskResponse && typeof __mwVeskResponse.json === "function") {
        return __mwCloneResponse(__mwVeskResponse.json(body, Object.assign({}, init, { headers })));
      }
    } catch {}
    return __mwCloneResponse(new Response(JSON.stringify(body), Object.assign({}, init, { headers })));
  };
  if (typeof ctx.text !== "function") ctx.text = (body, init) => __mwCloneResponse(__mwMakeResponse(body, init));
  if (typeof ctx.html !== "function") ctx.html = (body, init) => {
    const headers = Object.assign({ "Content-Type": "text/html; charset=utf-8" }, (init && init.headers) || {});
    return __mwCloneResponse(__mwMakeResponse(body, Object.assign({}, init, { headers })));
  };
  if (typeof ctx.redirect !== "function") ctx.redirect = (url, status) => __mwCloneResponse(__mwMakeResponse(null, { status: status || 302, headers: { Location: url } }));
  if (typeof ctx.shouldBindQuery !== "function") ctx.shouldBindQuery = (schema) => {
    try {
      const data = ctx.url ? Object.fromEntries(ctx.url.searchParams.entries()) : {};
      return __mwBindResult(data, schema);
    } catch (e) { return { error: e }; }
  };
  if (typeof ctx.bindQuery !== "function") ctx.bindQuery = (schema) => {
    const r = ctx.shouldBindQuery(schema);
    if (r && r.error) throw r.error;
    return r.data;
  };
  if (typeof ctx.shouldBindJSON !== "function") ctx.shouldBindJSON = async (schema) => {
    try {
      const req = ctx.request;
      const clone = req && typeof req.clone === "function" ? req.clone() : req;
      const data = clone ? await clone.json() : {};
      return __mwBindResult(data, schema);
    } catch (e) { return { error: e }; }
  };
  if (typeof ctx.bindJSON !== "function") ctx.bindJSON = async (schema) => {
    const r = await ctx.shouldBindJSON(schema);
    if (r && r.error) throw r.error;
    return r.data;
  };
  return ctx;
}

function __mwApplyPending(ctx, res) {
  if (!res || !(res instanceof Response)) return res;
  const pending = ctx && ctx.__pendingHeaders;
  if (!pending) return res;
  const keys = Object.keys(pending);
  if (!keys.length) return res;
  const out = __mwCloneResponse(res);
  try { for (const k of keys) out.headers.set(k, pending[k]); } catch {}
  return out;
}

async function __executeMw(ctx, onLast) {
  __mwAttachCtx(ctx);
  let rewriteUrl = null;
  let __aborted = false;
  let __abortResponse = null;
  let __lastRan = false;
  if (typeof ctx.abort !== "function") ctx.abort = () => { __aborted = true; };
  if (typeof ctx.isAborted !== "function") ctx.isAborted = () => __aborted;
  if (typeof ctx.abortWithStatus !== "function") ctx.abortWithStatus = (status) => { __aborted = true; __abortResponse = __mwCloneResponse(__mwMakeResponse(null, { status })); return __abortResponse; };
  if (typeof ctx.abortWithStatusJSON !== "function") ctx.abortWithStatusJSON = (status, body) => { __aborted = true; __abortResponse = __mwCloneResponse(__mwMakeResponse(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })); return __abortResponse; };
  async function run(index) {
    if (__aborted) return __abortResponse;
    if (index >= __mwChain.length) {
      if (typeof onLast === "function") { __lastRan = true; return __mwCloneResponse(await onLast(rewriteUrl, ctx)); }
      return null;
    }
    const fn = __mwChain[index];
    let nextCalled = false;
    let nextResult = null;
    async function next(rewrite) {
      if (__aborted) return __abortResponse;
      if (nextCalled) return null;
      nextCalled = true;
      if (rewrite) {
        rewriteUrl = rewrite;
        try { ctx.url = new URL(rewrite, (ctx.url && ctx.url.href) || "http://localhost"); } catch {}
      }
      nextResult = await run(index + 1);
      return nextResult;
    }
    try {
      const result = await fn(ctx, next);
      if (__aborted) return __mwApplyPending(ctx, __abortResponse || __mwCloneResponse(nextResult) || __mwCloneResponse(result));
      if (result instanceof Response) return __mwApplyPending(ctx, __mwCloneResponse(result));
      if (nextResult instanceof Response) return __mwApplyPending(ctx, __mwCloneResponse(nextResult));
      if (!nextCalled) return __mwApplyPending(ctx, await run(index + 1));
      return __mwApplyPending(ctx, null);
    } catch (e) {
      try { ctx.errors.push({ error: e }); } catch {}
      if (e && typeof e === "object" && e.name === "Redirect") {
        return __mwApplyPending(ctx, __mwCloneResponse(new Response(null, {
          status: Number(e.status) || 302,
          headers: { Location: String(e.url || "") },
        })));
      }
      // undici's Response.redirect() rejects relative URLs with a TypeError.
      // Normalize it into a redirect instead of surfacing a 500.
      if (e instanceof TypeError && /Failed to parse URL from/.test(String(e.message))) {
        const msg = String(e.message);
        const prefix = "Failed to parse URL from ";
        const start = msg.indexOf(prefix);
        const target = start === -1 ? "" : msg.slice(start + prefix.length).trim().split(" ")[0];
        return __mwApplyPending(ctx, __mwCloneResponse(new Response(null, { status: 302, headers: { Location: target } })));
      }
      // Any other TypeError from middleware must not crash the server. On
      // serverless platforms an uncaught throw surfaces as
      // FUNCTION_INVOCATION_FAILED; return a 500 instead.
      if (e instanceof TypeError) {
        return __mwApplyPending(ctx, __mwCloneResponse(new Response(null, { status: 500 })));
      }
      throw e;
    }
  }
  let response = null;
  try {
    response = await run(0);
  } catch (e) {
    try { ctx.errors.push({ error: e }); } catch {}
    response = __mwCloneResponse(new Response(null, { status: 500 }));
  }
  return { response: __mwApplyPending(ctx, __mwCloneResponse(response)), rewriteUrl, lastRan: __lastRan };
}

const __componentRegistry = new Map();
const __regPlans = new Map();
const __regCompiled = new Map();
{
    __regPlans.set("SharedCounter", "__veskPlans[4]");
    __componentRegistry.set("SharedCounter", async (props, __registry, __vesk) => {
      let _compiled = __regCompiled.get("SharedCounter");
      if (!_compiled) { _compiled = hydratePrecompile(__regPlans.get("SharedCounter"), __veskModules, __veskPlans); __regCompiled.set("SharedCounter", _compiled); }
      const result = await renderPage('', "SharedCounter", props, __registry, { hydrate: true, cached: _compiled });
      return result.body;
    });
}

const _errorComp = "ErrorPage";
const _notFoundComp = "NotFound404";
const _pageComp = "GuidesPage";
let _pageCompiled = null;
function __getPageCompiled() { if (!_pageCompiled) _pageCompiled = (() => { try { return hydratePrecompile(__veskPlans[43], __veskModules, __veskPlans); } catch { return null; } })(); return _pageCompiled; }
const _layoutCompList = ["Layout", "PortalLayout", "GuidesLayout"];
let _layoutCompiledList = null;
function __getLayoutCompiledList() { if (!_layoutCompiledList) { _layoutCompiledList = [
  (() => { try { return hydratePrecompile(__veskPlans[0], __veskModules, __veskPlans); } catch { return null; } })(),
  (() => { try { return hydratePrecompile(__veskPlans[40], __veskModules, __veskPlans); } catch { return null; } })(),
  (() => { try { return hydratePrecompile(__veskPlans[42], __veskModules, __veskPlans); } catch { return null; } })(),
]; } return _layoutCompiledList; }
let _errorCompiled = null;
function __getErrorCompiled() { if (!_errorCompiled) _errorCompiled = (() => { try { return hydratePrecompile(__veskPlans[2], __veskModules, __veskPlans); } catch { return null; } })(); return _errorCompiled; }
let _notFoundCompiled = null;
function __getNotFoundCompiled() { if (!_notFoundCompiled) _notFoundCompiled = (() => { try { return hydratePrecompile(__veskPlans[3], __veskModules, __veskPlans); } catch { return null; } })(); return _notFoundCompiled; }

function __paramsFor(pathname) {
  const urlParts = pathname.split('/').filter(Boolean);
  return {  };
}

async function __renderErrorBody(props) {
  if (!_errorComp) throw props.error || new Error("Internal Server Error");
  try {
    const result = await renderPage('', _errorComp, props, __componentRegistry, { hydrate: true, cached: __getErrorCompiled() });
    return result.body;
  } catch {
    return "<div data-vesk-default-error-fragment=\"500\" style=\"display:flex;align-items:center;justify-content:center;min-height:60vh;padding:32px\"><div style=\"display:flex;flex-direction:column;align-items:center;gap:10px;text-align:center;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace\"><div style=\"display:flex;align-items:center\"><span style=\"font-size:24px;font-weight:500;line-height:49px;padding-right:23px;margin-right:20px;border-right:1px solid currentColor;opacity:.85\">500</span><span style=\"font-size:14px;line-height:49px;opacity:.7\">Internal Server Error</span></div></div></div>";
  }
}

async function __renderNotFoundBody(props) {
  if (!_notFoundComp) return null;
  try {
    const result = await renderPage('', _notFoundComp, props, __componentRegistry, { hydrate: true, cached: __getNotFoundCompiled() });
    return result.body;
  } catch {
    return null;
  }
}

async function __wrapLayouts(params, body, head) {
  let _b = body;
  let _h = head || "";
  for (let _i = _layoutCompList.length - 1; _i > 0; _i--) {
    const _inner = await renderPage('', _layoutCompList[_i], { params, children: _b }, __componentRegistry, { hydrate: true, cached: __getLayoutCompiledList()[_i] });
    _b = _inner.body;
    if (_inner.head) _h = _inner.head + _h;
  }
  return renderFullPage('', _layoutCompList[0], { params, children: _b }, __componentRegistry, { hydrate: true, cached: __getLayoutCompiledList()[0], cssUrls: ["/_vesk/static/global.css"], headExtra: "\n<link rel=\"manifest\" href=\"/manifest.webmanifest\" />\n<meta name=\"theme-color\" content=\"#4f46e5\" />\n<meta name=\"application-name\" content=\"Test App\" />\n<meta name=\"apple-mobile-web-app-title\" content=\"VeskTest\" />\n<link rel=\"apple-touch-icon\" href=\"/icon-192.png\" />\n<link rel=\"apple-touch-icon\" href=\"/icon-512.png\" />\n<script src=\"/pwa-init.js\" defer></script>", streaming: true, clientScriptUrl: "/_vesk/static/client.96107d6222.js", clientScriptIntegrity: "sha384-QAcz9dwJ75bGnT9W4IPKgxKSaSA3Av0Si+yTQAfqdbxhKEuclmUjCB6ipPvnBCv+", externalDataScript: storeDataScriptGlobal, pageHead: _h });
}

async function __renderHtml(params, requestUrl) {
  return withSsrStore(async () => {
  resetPersistedStoreKeys();
  let page;
  let caughtError = null;
  let notFound = false;
  const __expose = process.env.NODE_ENV !== 'production';
  try {
    page = await renderPage('', _pageComp, { params }, __componentRegistry, { hydrate: true, cached: __getPageCompiled() });
  } catch (err) {
    if (err && err.name === 'Redirect') throw err;
    if (err && err.name === 'NotFoundError') {
      const nfBody = await __renderNotFoundBody({ params, url: requestUrl || '' });
      if (nfBody !== null) {
        notFound = true;
        page = { body: nfBody, head: '' };
      } else {
        throw err;
      }
    } else {
      caughtError = err;
      const message = err && typeof err === 'object' && 'message' in err ? String(err.message) : String(err);
      const stack = err && typeof err === 'object' && 'stack' in err ? String(err.stack) : '';
      page = { body: await __renderErrorBody({ params, statusCode: 500, error: __expose ? message : 'Internal Server Error', stack: __expose ? stack : '', url: requestUrl || '' }), head: '' };
    }
  }
  let _body = (caughtError ? '<!--vesk-ssr-error:' + (caughtError && typeof caughtError === 'object' && 'message' in caughtError ? encodeURIComponent(__expose ? String(caughtError.message) : 'Internal Server Error') : '') + '-->' : '') + page.body;
  const html = await __wrapLayouts(params, _body, page.head || '');
  return new Response(__injectStoreInit(html), { headers: { 'Content-Type': 'text/html' }, status: notFound ? 404 : (caughtError ? 500 : 200) });
  });
}

// ── Persisted-store SSR continuity (createStore / createPathStore persist) ──
// Reads a persisted store's cookie value through the adapter request context.
// Client writes mirror URL-encoded; decode on the way back (best effort).
function __persistRead(key) {
  const cookieName = persistedStoreCookieName(key);
  const req = globalThis.__vesk_request;
  if (!req) return null;
  const c = req.cookies || {};
  const v = typeof c.get === 'function' ? c.get(cookieName) : c[cookieName];
  if (v == null) return null;
  try { return decodeURIComponent(String(v)); } catch { return String(v); }
}

// Drain this request's registered persisted keys into a served pre-paint
// script (/store-init.js?t=...) then forget them. `token` selects the
// render's bucket for callers outside the ALS scope (the no-layout stream
// path captures its token at the renderPageStream call site); the layout
// path runs this inside the scope and relies on the ambient token.
function __storeInitTag(token) {
  const keys = getPersistedStoreKeys(token);
  if (keys.length === 0) { resetPersistedStoreKeys(token); return ''; }
  const values = {};
  for (let __i = 0; __i < keys.length; __i++) values[keys[__i]] = __persistRead(keys[__i]);
  resetPersistedStoreKeys(token);
  const payload = buildStorePrePaintPayload(values);
  const url = storeInitScriptGlobal(payload);
  return url ? storeInitScriptTag(url) : '';
}

// Inject the blocking store-init <script src> into a full HTML string
// (before </head>; append if the document has no head).
function __injectStoreInit(html) {
  const tag = __storeInitTag();
  if (tag === '') return html;
  const idx = html.lastIndexOf('</head>');
  if (idx === -1) return html + tag;
  return html.slice(0, idx) + tag + html.slice(idx);
}

installPersistedStoreServerHooks({ read: __persistRead });

export async function handle(request) {
  const url = new URL(request.url);
  const params = __paramsFor(url.pathname);
  Object.defineProperty(request, 'query', {
    get: () => Object.fromEntries(url.searchParams.entries()),
    enumerable: true,
  });
  // ── Middleware context ──
  const __rootLocals = (globalThis.__vesk_request && globalThis.__vesk_request.locals) || {};
  const __ctx = {
    request,
    params,
    url,
    locals: Object.assign({}, __rootLocals),
    headers: toHeadersMap(request.headers),
    cookies: parseCookies(request.headers.get('cookie') || ''),
    resolveUrl(u) { return new URL(u, request.url).href; },
    set(key, value) { this.locals[key] = value; },
    get(key) { return this.locals[key]; },
  };
  const prev = globalThis.__vesk_request;
  globalThis.__vesk_request = __ctx;
  try {
    const __runRoute = async () => {
      const url = __ctx.url;
      if (request && request[Symbol.for("vesk.prerenderStatic")]) {
        const __serve = globalThis.__vesk_serve_prerendered;
        if (typeof __serve === "function") {
          const __served = await __serve(url.pathname, request.headers.get("accept-encoding") || undefined);
          if (__served) return __served;
        }
      }
      if (request.headers.get('x-vesk-data') === '1') {
      return await withSsrStore(async () => {
          try {
            let dataPage;
            try {
              dataPage = await renderPage('', _pageComp, { params }, __componentRegistry, { hydrate: true, cached: __getPageCompiled() });
            } catch (err) {
              if (err && (err.name === 'NotFoundError' || err.name === 'Redirect')) throw err;
              const message = err && typeof err === 'object' && 'message' in err ? String(err.message) : String(err);
              return new Response(JSON.stringify({ error: process.env.NODE_ENV !== 'production' ? message : 'Internal Server Error' }), { status: 500, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', Vary: 'x-vesk-data' } });
            }
            let _dataHead = dataPage.head || '';
            for (let _i = _layoutCompList.length - 1; _i >= 0; _i--) {
              const _dl = await renderPage('', _layoutCompList[_i], { params, children: '' }, __componentRegistry, { hydrate: true, cached: __getLayoutCompiledList()[_i] });
              _dataHead = (_dl.head || '') + _dataHead;
            }
            return new Response(JSON.stringify({ path: url.pathname, params, props: dataPage.props || { params }, head: _dataHead }), {
              headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', Vary: 'x-vesk-data' },
            });
          } finally {
            const __dnToken = globalThis.__vsk_ssr_token;
            delete globalThis.__vsk_ssr;
            if (__dnToken) delete globalThis[`__vsk_ssr_data_${__dnToken}`];
            delete globalThis.__vsk_ssr_data;
            resetPersistedStoreKeys();
          }
      });
      }
      return await __renderHtml(params, url.href);
    };
    if (request && request.__veskSkipMiddleware) return await __runRoute();
    const __runRewrite = async (rewrite) => {
      const dispatch = globalThis.__vesk_dispatch_rewrite;
      if (typeof dispatch !== "function") {
        return new Response("Rewrite target unavailable", { status: 500, headers: { "Content-Type": "text/plain" } });
      }
      return await dispatch(String(rewrite), request);
    };
    const __mwResult = await __executeMw(__ctx, (rewrite) => rewrite ? __runRewrite(rewrite) : __runRoute());
    if (__mwResult.response) return __mwResult.response;
    if (__mwResult.lastRan) return new Response(null, { status: 204 });
    return await __runRoute();
  } finally {
    globalThis.__vesk_request = prev;
  }
}
let __actionsRegistered = false;
async function __registerActions() {
  if (__actionsRegistered) return;
  __actionsRegistered = true;
  if (typeof __getPageCompiled === "function") __getPageCompiled();
  else if (typeof __getCompiled === "function") __getCompiled();
}

async function __vesk_handleAction(request, id) {
  // CSRF defense: cross-site browser POSTs always carry an Origin header.
  try {
    assertSameOrigin(request);
  } catch (e) {
    return new Response(JSON.stringify({ ok: false, error: 'Cross-origin request blocked' }), { status: (e && e.status) || 403, headers: { 'Content-Type': 'application/json' } });
  }
  await __registerActions();
  const action = getAction(id);
  if (!action) {
    return new Response(JSON.stringify({ ok: false, error: 'Action not found' }), { status: 404, headers: { 'Content-Type': 'application/json' } });
  }
  let input = {};
  const ct = request.headers.get('content-type') || '';
  if (ct.includes('json')) {
    input = await request.json().catch(() => ({}));
  } else if (ct.includes('multipart/form-data') || ct.includes('x-www-form-urlencoded')) {
    const fd = await request.formData().catch(() => null);
    if (fd) input = Object.fromEntries(fd.entries());
  } else {
    const text = await request.text().catch(() => '');
    if (text) { try { input = JSON.parse(text); } catch {} }
  }
  const issues = validateActionInput(action, input);
  const referer = request.headers.get('referer') || '';
  const isFetch = !(request.headers.get('accept') || '').includes('text/html');
  const base = referer || request.url;
  const pageUrl = new URL(base);
  const params = __paramsFor(pageUrl.pathname);
  if (issues.length > 0) {
    if (isFetch) {
      return new Response(JSON.stringify({ ok: false, issues }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    const prevReq = globalThis.__vesk_request;
    globalThis.__vesk_action_errors = issuesToFieldMap(issues);
    try {
      return await __renderHtml(params, pageUrl.href);
    } finally {
      globalThis.__vesk_action_errors = undefined;
      globalThis.__vesk_request = prevReq;
    }
  }
  const prevReq = globalThis.__vesk_request;
  globalThis.__vesk_request = {
    request,
    params,
    url: pageUrl,
    locals: {},
    headers: toHeadersMap(request.headers),
    cookies: parseCookies(request.headers.get('cookie') || ''),
    resolveUrl(u) { return new URL(u, pageUrl.href).href; },
  };
  try {
    const result = await action.execute(input, {
      request,
      params,
      url: pageUrl.href,
      headers: () => toHeadersMap(request.headers),
      cookies: () => parseCookies(request.headers.get('cookie') || ''),
      locals: () => (globalThis.__vesk_request ? globalThis.__vesk_request.locals : {}),
      redirect: (u, status) => new Response(null, { status: status || 303, headers: { Location: u } }),
    });
    if (isFetch) {
      return new Response(JSON.stringify({ ok: true, data: result ?? null }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    const location = referer ? new URL(referer).pathname + new URL(referer).search : '/';
    return new Response(null, { status: 303, headers: { Location: location } });
  } catch (err) {
    const message = err && typeof err === 'object' && 'message' in err ? String(err.message) : 'Action failed';
    const safeMessage = process.env.NODE_ENV !== 'production' ? message : 'Action failed';
    if (isFetch) {
      return new Response(JSON.stringify({ ok: false, error: safeMessage }), { status: 500, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response(safeMessage, { status: 500, headers: { 'Content-Type': 'text/plain' } });
  } finally {
    globalThis.__vesk_request = prevReq;
  }
}

export { __vesk_handleAction as handleAction };
