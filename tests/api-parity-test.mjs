#!/usr/bin/env node
/**
 * API-route dev/prod parity probe.
 *
 * Every API-route feature must behave identically on the dev dispatcher and
 * on the generated production wrapper. That parity used to be broken in BOTH
 * directions: the prod wrapper ignored `config`, `maxDuration` and the
 * route hooks, and the dev dispatcher assumed hooks were arrays when the
 * documented form is a single function. A feature could therefore pass in
 * dev and silently do nothing (or 500) in a production build.
 *
 * Drives a LIVE server (the app's generated API functions and its
 * `@vesk/runtime/server` imports only differ between targets, so only a real
 * build proves them).
 *
 * Usage:
 *   cd test-app && npm run build && npm run start   # or npm run dev
 *   BASE=http://localhost:3000 TARGET=prod node tests/api-parity-test.mjs
 *
 * Requires test-app/app/api/parity/route.ts (the fixture this probes).
 */
const BASE = process.env.BASE || 'http://localhost:3000';
const TARGET = process.env.TARGET || 'unknown';

let pass = 0;
let fail = 0;

function chk(name, cond, extra = '') {
  if (cond) { pass++; console.log(`  ok   ${name}`); }
  else { fail++; console.log(`  FAIL ${name} ${extra}`); }
}

const MB = 1024 * 1024;

console.log(`\n=== API route parity [${TARGET}] ${BASE} ===`);

// non-Response return is JSON-serialized with 200
{
  const r = await fetch(`${BASE}/api/parity`);
  const t = await r.text();
  chk('non-Response return -> 200 JSON', r.status === 200 && t.includes('"notAResponse":true'), `got ${r.status} ${t.slice(0, 90)}`);
}

// beforeRequest can short-circuit with a Response
{
  const r = await fetch(`${BASE}/api/parity?short=1`);
  const t = await r.text();
  chk('beforeRequest hook short-circuits', r.status === 200 && t.includes('shortCircuited'), `got ${r.status} ${t.slice(0, 90)}`);
}

// afterRequest hook sees and can decorate a real Response
{
  const r = await fetch(`${BASE}/api/parity`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ h: 1 }),
  });
  chk('afterRequest hook ran', r.headers.get('x-after-hook') === 'ran', `got ${r.headers.get('x-after-hook')}`);
}

// thrown notFound() -> 404 JSON
{
  const r = await fetch(`${BASE}/api/parity?gone=1`);
  const t = await r.text();
  chk('thrown notFound() -> 404', r.status === 404 && t.includes('Not Found'), `got ${r.status} ${t.slice(0, 90)}`);
}

// thrown redirect -> 3xx + Location
{
  const r = await fetch(`${BASE}/api/parity?away=1`, { redirect: 'manual' });
  chk('thrown redirect -> 302 + Location', r.status === 302 && !!r.headers.get('location'), `got ${r.status} ${r.headers.get('location')}`);
}

// unimplemented OPTIONS auto-answers 204 with Allow
{
  const r = await fetch(`${BASE}/api/parity`, { method: 'OPTIONS' });
  chk('OPTIONS -> 204 + Allow', r.status === 204 && !!r.headers.get('allow'), `got ${r.status} allow=${r.headers.get('allow')}`);
}

// unimplemented verb -> 405 with Allow
{
  const r = await fetch(`${BASE}/api/parity`, { method: 'DELETE' });
  chk('unimplemented verb -> 405 + Allow', r.status === 405 && !!r.headers.get('allow'), `got ${r.status} allow=${r.headers.get('allow')}`);
}

// @vesk/runtime/server import resolves in a real build (signCookie)
{
  const r = await fetch(`${BASE}/api/parity`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ a: 1 }),
  });
  const t = await r.text();
  chk('POST -> 201 + signCookie() resolves', r.status === 201 && t.includes('"signed":"abc.'), `got ${r.status} ${t.slice(0, 110)}`);
}

// useParams() from @vesk/runtime/server resolves
{
  const r = await fetch(`${BASE}/api/parity`, { method: 'PUT' });
  const t = await r.text();
  chk('PUT -> 200 + useParams() resolves', r.status === 200 && t.includes('"put":true'), `got ${r.status} ${t.slice(0, 110)}`);
}

// body cap -> 413 (not an opaque 500)
{
  const r = await fetch(`${BASE}/api/parity`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pad: 'x'.repeat(MB + 2048) }),
  });
  const t = await r.text();
  chk('body over 1MiB -> 413', r.status === 413, `got ${r.status} ${t.slice(0, 90)}`);
}

// CSRF default enforced on a route that does NOT opt out
{
  const r = await fetch(`${BASE}/api/hello`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' }, body: '{}',
  });
  chk('cross-origin POST -> 403 (csrf default)', r.status === 403, `got ${r.status}`);
}

// an existing route is unaffected (GET /api/hello is 201 by design)
{
  const r = await fetch(`${BASE}/api/hello`);
  chk('GET /api/hello unaffected', r.status === 201, `got ${r.status}`);
}

// instance redirect mutates the API response and preserves its queued cookie
{
  const r = await fetch(`${BASE}/api/mw-redirect`, { redirect: 'manual' });
  chk('VeskResponse.redirect instance -> 302 + Location', r.status === 302 && r.headers.get('location') === '/about', `got ${r.status} ${r.headers.get('location')}`);
  chk('VeskResponse.redirect instance preserves cookies', (r.headers.get('set-cookie') || '').includes('redirect_seen=1'), `got ${r.headers.get('set-cookie')}`);
}

// middleware rewrite replaces the matched API route (not just ctx.url)
{
  const r = await fetch(`${BASE}/api/mw-rewrite`);
  const t = await r.text();
  chk('middleware next(rewrite) targets another API route', r.status === 200 && t.includes('"target":"mw-rewrite-target"'), `got ${r.status} ${t.slice(0, 90)}`);
}

// API route can be rewritten to a page target
{
  const r = await fetch(`${BASE}/api/mw-rewrite?to=/mw-rewrite-target`);
  const t = await r.text();
  chk('middleware next(rewrite) targets a page', r.status === 200 && t.includes('Middleware rewrite target'), `got ${r.status} ${t.slice(0, 90)}`);
}

// page route can be rewritten before rendering
{
  const r = await fetch(`${BASE}/mw-rewrite`);
  const t = await r.text();
  chk('middleware next(rewrite) targets another page', r.status === 200 && t.includes('Middleware rewrite target') && !t.includes('Middleware rewrite source'), `got ${r.status} ${t.slice(0, 90)}`);
}

// page middleware can rewrite into the API namespace
{
  const r = await fetch(`${BASE}/mw-page-to-api`);
  const t = await r.text();
  chk('middleware next(rewrite) targets an API route from a page', r.status === 200 && t.includes('"target":"mw-rewrite-target"'), `got ${r.status} ${t.slice(0, 90)}`);
}

// route-local API middleware rewrite (not just root app/middleware.ts)
{
  const r = await fetch(`${BASE}/api/mw-scope/source`);
  const t = await r.text();
  chk('route middleware next(rewrite) targets a sibling API route', r.status === 200 && t.includes('"target":"mw-scope-target"'), `got ${r.status} ${t.slice(0, 90)}`);
}

// extensionless top-level + nested local imports resolve through the shared
// prepared module graph in both dev and prod
{
  const r = await fetch(`${BASE}/api/module-graph`);
  const t = await r.text();
  chk('extensionless nested imports -> 200 JSON', r.status === 200 && t.includes('"value":"graph:nested"'), `got ${r.status} ${t.slice(0, 90)}`);
}

// JS-only API route: Node target runs it directly; PHP target must bundle the
// dependency into vesk/node-api-reference and answer through the Node sidecar.
{
  const r = await fetch(`${BASE}/api/qr`);
  const t = await r.text();
  chk(
    'JS-only API route answers (bundled PHP sidecar)',
    r.status === 200 && (r.headers.get('content-type') || '').includes('image/svg+xml') && t.includes('<svg'),
    `got ${r.status} ${r.headers.get('content-type')} ${t.slice(0, 90)}`,
  );
}

// page boundaries: custom not-found.vsk/error.vsk must answer non-API URLs too
{
  const r = await fetch(`${BASE}/missing-page`);
  const t = await r.text();
  chk('unmatched page -> custom not-found 404', r.status === 404 && t.includes('Page Not Found') && t.includes('/missing-page'), `got ${r.status} ${t.slice(0, 90)}`);
}
{
  const r = await fetch(`${BASE}/store/missing/deep`);
  const t = await r.text();
  chk('nested route -> nearest not-found boundary', r.status === 404 && t.includes('Store Not Found') && t.includes('/store/missing/deep'), `got ${r.status} ${t.slice(0, 90)}`);
}
{
  const r = await fetch(`${BASE}/dataerror`);
  const t = await r.text();
  chk('SSR phase throw -> custom error 500', r.status === 500 && t.includes('Error 500'), `got ${r.status} ${t.slice(0, 90)}`);
}
{
  const r = await fetch(`${BASE}/apierr`);
  const t = await r.text();
  chk('failed SSR fetch -> custom error 500', r.status === 500 && t.includes('Error 500'), `got ${r.status} ${t.slice(0, 90)}`);
}

// server actions: validation issues and execute run on the same endpoint
{
  const r = await fetch(`${BASE}/_vesk/action/-sickcy`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', Referer: `${BASE}/actions` },
    body: JSON.stringify({ name: '', email: 'x', password: '1' }),
  });
  const t = await r.text();
  chk(
    'action endpoint returns validation issues',
    r.status === 200 && t.includes('"field":"name"') && t.includes('"field":"email"') && t.includes('"field":"password"'),
    `got ${r.status} ${t.slice(0, 160)}`,
  );
}
{
  const r = await fetch(`${BASE}/_vesk/action/-sickcy`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', Referer: `${BASE}/actions` },
    body: JSON.stringify({ name: 'Alice', email: 'alice@example.com', password: 'secret1' }),
  });
  const t = await r.text();
  chk(
    'action endpoint executes valid input',
    r.status === 200 && t.includes('"ok":true') && t.includes('Alice <alice@example.com>'),
    `got ${r.status} ${t.slice(0, 160)}`,
  );
}

// dynamic PHP SSR: route params, nested layouts, route-local middleware
{
  const r = await fetch(`${BASE}/blog/hello-world`);
  const t = await r.text();
  chk(
    'dynamic SSR route renders params + route middleware',
    r.status === 200 && t.includes('Post: hello-world') && r.headers.get('x-blog-mw') === 'active',
    `got ${r.status} mw=${r.headers.get('x-blog-mw')} ${t.slice(0, 90)}`,
  );
}
{
  const r = await fetch(`${BASE}/store/widget`);
  const t = await r.text();
  chk('dynamic SSR route renders nested layout', r.status === 200 && t.includes('Item: widget') && t.includes('Store layout'), `got ${r.status} ${t.slice(0, 90)}`);
}

console.log(`\n  ${pass} passed, ${fail} failed`);
process.exit(fail > 0 ? 1 : 0);
