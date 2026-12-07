import puppeteer from 'puppeteer-core';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');
const CHROMIUM_PATH = process.env.CHROMIUM_PATH || '/data/data/com.termux/files/usr/bin/chromium-browser';
const PORT = parseInt(process.env.VESK_E2E_PROD_PORT || '3099');
const BASE = `http://localhost:${PORT}`;

let passed = 0;
let failed = 0;
let browser;

function assert(cond, msg) {
  if (cond) { passed++; console.log(`  \u2713 ${msg}`); }
  else { failed++; console.log(`  \u2717 ${msg}`); }
}

async function main() {
  let httpServer;
  const staticHtml = new Map();
  if (!process.env.VESK_E2E) {
    const outDir = resolve(root, 'test-app', '.vesk', 'prod-test');

    const { build } = await import(resolve(root, 'packages/adapter/src/index.ts'));
    const { startProdServer } = await import(resolve(root, 'packages/adapter/src/prod-server.ts'));
    const appDir = resolve(root, 'test-app', 'app');
    const publicDir = resolve(root, 'test-app', 'public');

    console.error('Building...');
    const configMod = await import(resolve(root, 'test-app/vesk.config.ts'));
    const config = configMod.default || {};
    const plugins = config.plugins || [];
    // Mirror the CLI: `ssg: {}` (or any non-false value) turns on prerendering.
    // The middleware/static tests below are only meaningful when the build
    // actually produced prerendered pages.
    const ssg = config.ssg !== undefined && config.ssg !== false;
    await build(appDir, { outDir, publicDir, codeSplit: true, plugins, ssg });
    const manifestConfig = JSON.parse(readFileSync(resolve(outDir, 'config.json'), 'utf-8'));
    const prerenderedPaths = (manifestConfig.prerendered || []).map((entry) => entry.path);
    for (const path of ['/about', '/blog', '/mw-rewrite', '/mw-rewrite-target', '/mw-page-to-api']) {
      if (!prerenderedPaths.includes(path)) {
        throw new Error(`production-hydration-test expects ${path} to be prerendered (got ${prerenderedPaths.join(', ')})`);
      }
    }
    // Keep the on-disk HTML so the assertions below prove the *static* file is
    // what the middleware chain returns, not a fresh dynamic render that
    // happens to look the same.
    for (const path of ['/about', '/blog', '/mw-rewrite-target']) {
      const entry = manifestConfig.prerendered.find((r) => r.path === path);
      staticHtml.set(path, readFileSync(resolve(outDir, entry.file), 'utf-8'));
    }
    httpServer = await startProdServer(outDir, { port: PORT });
    await new Promise(r => setTimeout(r, 1000));
  }

  // Middleware contexts must see request cookies in production, both as the
  // plain record and through the documented ctx.cookies.get(name) helper.
  {
    const res = await fetch(BASE + '/', {
      headers: { cookie: 'session=prod-cookie', 'x-probe': 'prod-page-header' },
    });
    assert(res.headers.get('x-session-seen') === 'prod-cookie', 'prod middleware reads ctx.cookies.get');
    assert(res.headers.get('x-event-session-seen') === 'prod-cookie', 'prod onRequest reads ctx.cookies.get');
    assert(res.headers.get('x-event-session-direct') === 'prod-cookie', 'prod onRequest reads ctx.cookies record');
    assert(res.headers.get('x-header-map') === '1', 'prod middleware ctx.headers is a Map');
    assert(res.headers.get('x-header-probe') === 'prod-page-header', 'prod middleware ctx.headers.get');
    assert(res.headers.get('x-event-header-map') === '1', 'prod onRequest ctx.headers is a Map');
    assert(res.headers.get('x-event-header-seen') === 'prod-page-header', 'prod onRequest ctx.headers.get');
  }

  {
    const res = await fetch(BASE + '/api/cookie-probe', {
      headers: { cookie: 'session=prod-api-cookie', 'x-probe': 'prod-header' },
    });
    const body = await res.json();
    assert(body.get === 'prod-api-cookie', 'prod API req.cookies.get');
    assert(body.direct === 'prod-api-cookie', 'prod API req.cookies record');
    assert(body.header === 'prod-header', 'prod API req.headers.get');
    assert(body.headerMap === true, 'prod API headers() returns a Map');
    assert(body.headerAmbient === 'prod-header', 'prod API headers().get');
    assert(body.headerSize >= 2, 'prod API headers() includes request headers');
  }

  // Prerendered pages still run request-time middleware (Next.js parity):
  // static HTML is served *through* the middleware chain, so cookies, rewrites
  // and response headers apply per request instead of being baked at build.
  {
    const res = await fetch(BASE + '/about', {
      headers: { cookie: 'session=prod-static-cookie', 'x-probe': 'prod-static-header' },
    });
    assert(res.headers.get('x-session-seen') === 'prod-static-cookie', 'prod middleware runs for prerendered page (cookie)');
    assert(res.headers.get('x-header-probe') === 'prod-static-header', 'prod middleware runs for prerendered page (header)');
    assert(res.headers.get('x-header-map') === '1', 'prod middleware ctx.headers is a Map on prerendered page');
    const html = await res.text();
    assert(html.includes('About Vesk'), 'prerendered page still serves its static HTML');
    if (staticHtml.size > 0) assert(html === staticHtml.get('/about'), 'prerendered /about is served byte-for-byte from disk');
  }

  {
    const res = await fetch(BASE + '/blog');
    const html = await res.text();
    assert(res.headers.get('x-blog-mw') === 'active', 'nested middleware runs for prerendered /blog');
    if (staticHtml.size > 0) assert(html === staticHtml.get('/blog'), 'prerendered /blog is served byte-for-byte from disk');
  }

  // SPA data navigation to a prerendered page must stay dynamic (JSON payload),
  // not receive the static document.
  {
    const res = await fetch(BASE + '/about', { headers: { 'x-vesk-data': '1' } });
    const type = res.headers.get('content-type') || '';
    assert(type.includes('application/json'), 'data navigation to prerendered page returns JSON');
  }

  // A page rewrite whose target is prerendered serves the target's static HTML
  // after the middleware rewrite (and never the source page).
  {
    const res = await fetch(BASE + '/mw-rewrite');
    const html = await res.text();
    assert(res.status === 200, 'rewrite to prerendered target returns 200');
    assert(html.includes('Middleware rewrite target'), 'rewrite serves the prerendered target');
    assert(!html.includes('Middleware rewrite source'), 'rewrite does not serve the source page');
    if (staticHtml.size > 0) assert(html === staticHtml.get('/mw-rewrite-target'), 'rewrite serves the target static file byte-for-byte');
  }

  browser = await puppeteer.launch({
    // Chrome's own 30s default is the tightest step in the suite on a loaded
    // machine (measured 16s to launch on a 2-core box), which turned slow
    // hardware into a red suite. The budget is for STARTUP only.
    timeout: 120000,
    executablePath: CHROMIUM_PATH,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
  });

  // ── 0. Check JS errors on each page ──
  console.log('\n=== JS error inspection ===');
  for (const path of ['/', '/about', '/blog', '/blog/hello-world', '/root-components']) {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    page.on('console', msg => {
      if (msg.type() === 'error') errors.push('console.error: ' + msg.text());
    });
    await page.goto(BASE + path, { waitUntil: 'networkidle0' });
    if (errors.length > 0) {
      console.log(`  ${path} errors:`);
      for (const e of errors) console.log(`    - ${e}`);
    } else {
      console.log(`  ${path}: no errors`);
    }
    await page.close();
  }

  // ── 1. Direct SSR navigation to each page ──
  console.log('\n=== Direct SSR navigation (full page reload) ===');
  for (const [path, expectedH1] of [
    ['/', 'Welcome to Vesk'],
    ['/about', 'About Vesk'],
    ['/blog', 'Blog'],
    ['/blog/hello-world', 'Post: hello-world'],
    ['/blog/ssr-in-vesk', 'Post: ssr-in-vesk'],
    ['/root-components', 'Root components via @/ alias'],
  ]) {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    page.on('console', msg => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto(BASE + path, { waitUntil: 'networkidle0' });
    const h1 = await page.evaluate(() => document.querySelector('h1')?.textContent?.trim() || '');
    assert(h1 === expectedH1, `${path} — h1: ${h1}`);
    assert(errors.length === 0, `${path} — zero JS errors`);
    await page.close();
  }

  // ── 1b. Not-found boundaries hydrate in place ──
  console.log('\n=== Not-found hydration ===');
  {
    const page = await browser.newPage();
    const errors = [];
    let navigations = 0;
    const mainFrame = page.mainFrame();
    page.on('framenavigated', frame => { if (frame === mainFrame) navigations++; });
    page.on('pageerror', err => errors.push(err.message));

    await page.goto(BASE + '/does-not-exist', { waitUntil: 'networkidle0' });
    await new Promise(r => setTimeout(r, 400));
    let state = await page.evaluate(() => ({
      body: document.body.textContent.replace(/\s+/g, ' ').trim(),
      root: (document.getElementById('root') || document.body).textContent.trim(),
      hydrated: window.__vesk_hydrated === true,
    }));
    assert(state.body.includes('Page Not Found'), 'direct 404 keeps the SSR boundary');
    assert(state.root.length > 0, 'direct 404 does not blank #root');
    assert(state.hydrated, 'direct 404 hydrates');
    assert(navigations === 1, `direct 404 does not reload (navigations=${navigations})`);
    assert(errors.length === 0, 'direct 404 has zero JS errors');

    await page.goto(BASE + '/', { waitUntil: 'networkidle0' });
    await page.evaluate(() => { window.__spaFlag = true; });
    await page.evaluate(() => window.__vesk_router.navigate('/does-not-exist'));
    await page.waitForFunction(
      () => document.body.textContent.includes('Page Not Found'),
      { timeout: 15000 },
    );
    state = await page.evaluate(() => ({
      body: document.body.textContent.replace(/\s+/g, ' ').trim(),
      root: (document.getElementById('root') || document.body).textContent.trim(),
      path: location.pathname,
      spa: window.__spaFlag === true,
    }));
    assert(state.path === '/does-not-exist', 'SPA 404 updates the URL');
    assert(state.body.includes('Page Not Found'), 'SPA 404 renders the boundary');
    assert(state.root.length > 0, 'SPA 404 does not blank #root');
    assert(state.spa, 'SPA 404 does not reload the page');
    assert(errors.length === 0, 'SPA 404 has zero JS errors');
    await page.close();
  }

  // ── 2. SPA navigation chain ──
  console.log('\n=== SPA navigation chain ===');
  {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));

    await page.goto(BASE + '/', { waitUntil: 'networkidle0' });
    let h1 = await page.evaluate(() => document.querySelector('h1')?.textContent?.trim() || '');
    assert(h1 === 'Welcome to Vesk', 'Start at /');

    // SPA / → /about
    await page.evaluate(() => { window.__spaFlag = true; });
    await page.click('a[href="/about"]');
    await new Promise(r => setTimeout(r, 800));
    let flagAlive = await page.evaluate(() => window.__spaFlag === true);
    assert(flagAlive, '/ → /about (SPA, no reload)');
    h1 = await page.evaluate(() => document.querySelector('h1')?.textContent?.trim() || '');
    assert(h1 === 'About Vesk', 'h1: About Vesk');

    // SPA /about → /blog
    await page.evaluate(() => { window.__spaFlag = true; });
    await page.click('a[href="/blog"]');
    await new Promise(r => setTimeout(r, 800));
    flagAlive = await page.evaluate(() => window.__spaFlag === true);
    assert(flagAlive, '/about → /blog (SPA, no reload)');
    h1 = await page.evaluate(() => document.querySelector('h1')?.textContent?.trim() || '');
    assert(h1 === 'Blog', 'h1: Blog');

    // SPA /blog → /blog/hello-world
    await page.evaluate(() => { window.__spaFlag = true; });
    await page.click('a[href="/blog/hello-world"]');
    await new Promise(r => setTimeout(r, 800));
    flagAlive = await page.evaluate(() => window.__spaFlag === true);
    assert(flagAlive, '/blog → /blog/hello-world (SPA, no reload)');
    h1 = await page.evaluate(() => document.querySelector('h1')?.textContent?.trim() || '');
    assert(h1 === 'Post: hello-world', 'h1: Post: hello-world');

    // SPA /blog/hello-world → /blog → /blog/ssr-in-vesk
    await page.evaluate(() => { window.__spaFlag = true; });
    await page.click('a[href="/blog"]');
    await new Promise(r => setTimeout(r, 800));
    flagAlive = await page.evaluate(() => window.__spaFlag === true);
    assert(flagAlive, '/blog/hello-world → /blog (SPA, no reload)');
    h1 = await page.evaluate(() => document.querySelector('h1')?.textContent?.trim() || '');
    assert(h1 === 'Blog', 'h1: Blog');

    await page.evaluate(() => { window.__spaFlag = true; });
    await page.click('a[href="/blog/ssr-in-vesk"]');
    await new Promise(r => setTimeout(r, 800));
    flagAlive = await page.evaluate(() => window.__spaFlag === true);
    assert(flagAlive, '/blog → /blog/ssr-in-vesk (SPA, no reload)');
    h1 = await page.evaluate(() => document.querySelector('h1')?.textContent?.trim() || '');
    assert(h1 === 'Post: ssr-in-vesk', 'h1: Post: ssr-in-vesk');

    // SPA /blog/ssr-in-vesk → /about
    await page.evaluate(() => { window.__spaFlag = true; });
    await page.click('a[href="/about"]');
    await new Promise(r => setTimeout(r, 800));
    flagAlive = await page.evaluate(() => window.__spaFlag === true);
    assert(flagAlive, '/blog/ssr-in-vesk → /about (SPA, no reload)');
    h1 = await page.evaluate(() => document.querySelector('h1')?.textContent?.trim() || '');
    assert(h1 === 'About Vesk', 'h1: About Vesk');

    assert(errors.length === 0, 'Zero JS errors during SPA nav chain');
    await page.close();
  }

  // ── 3. Browser back/forward ──
  console.log('\n=== Browser back/forward ===');
  {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));

    await page.goto(BASE + '/blog/hello-world', { waitUntil: 'networkidle0' });

    // navigate to /blog via SPA click so both history entries are same-document
    await page.evaluate(() => { window.__spaFlag = true; });
    await page.click('a[href="/blog"]');
    await new Promise(r => setTimeout(r, 800));
    let h1 = await page.evaluate(() => document.querySelector('h1')?.textContent?.trim() || '');
    assert(h1 === 'Blog', 'SPA /blog → h1: Blog');
    assert(await page.evaluate(() => window.__spaFlag === true), '/blog reached without reload');

    // back (SPA)
    await page.evaluate(() => { window.__spaFlag = true; });
    await page.evaluate(() => window.history.back());
    await new Promise(r => setTimeout(r, 800));
    let flagAlive = await page.evaluate(() => window.__spaFlag === true);
    assert(flagAlive, 'back → /blog/hello-world (SPA)');
    h1 = await page.evaluate(() => document.querySelector('h1')?.textContent?.trim() || '');
    assert(h1 === 'Post: hello-world', 'h1: Post: hello-world');

    // forward (SPA)
    await page.evaluate(() => { window.__spaFlag = true; });
    await page.evaluate(() => window.history.forward());
    await new Promise(r => setTimeout(r, 800));
    flagAlive = await page.evaluate(() => window.__spaFlag === true);
    assert(flagAlive, 'forward → /blog (SPA)');
    h1 = await page.evaluate(() => document.querySelector('h1')?.textContent?.trim() || '');
    assert(h1 === 'Blog', 'h1: Blog');

    assert(errors.length === 0, 'Zero JS errors during back/forward');
    await page.close();
  }

  // ── 4. Hydration: verify markers consumed and DOM intact ──
  console.log('\n=== Hydration + DOM structure ===');
  {
    const page = await browser.newPage();
    await page.goto(BASE + '/', { waitUntil: 'networkidle0' });

    // No hydration markers should remain
    const markers = await page.evaluate(() => document.body.innerHTML.match(/<!--vsk(--|:)/g) || []);
    assert(markers.length === 0, 'All hydration markers consumed');

    // nav links present
    const navLinks = await page.evaluate(() =>
      Array.from(document.querySelectorAll('nav a')).map(a => a.textContent.trim())
    );
    assert(navLinks.includes('Home') && navLinks.includes('About') && navLinks.includes('Blog'), 'Nav links present: ' + navLinks.join(', '));

    // footer present
    const footer = await page.evaluate(() => document.querySelector('footer p')?.textContent?.trim() || '');
    assert(footer.includes('Powered by Vesk'), 'Footer: ' + footer);

    await page.close();
  }

  // ── 5. Fresh server data on SPA navigation (X-Vesk-Data) ──
  console.log('\n=== Fresh server data on SPA navigation (TEST 12) ===');
  {
    const page = await browser.newPage();
    const errors = [];
    const dataRequests = [];
    page.on('pageerror', err => errors.push(err.message));
    page.on('request', req => {
      if (req.headers()['x-vesk-data'] === '1') dataRequests.push(req.url());
    });

    await page.goto(BASE + '/', { waitUntil: 'networkidle0' });

    // No data request should fire for the initial SSR'd page
    assert(dataRequests.length === 0, `no X-Vesk-Data request on initial load (got ${dataRequests.length})`);

    const titleBefore = await page.evaluate(() => document.title);
    assert(titleBefore !== 'Async — async components', 'title is not the async one yet: "' + titleBefore + '"');

    // SPA nav to /async: optimistic render first, then fresh head + props land
    await page.evaluate(() => { window.__spaFlag = true; });
    await page.click('a[href="/async"]');
    await page.waitForFunction(() => document.title.includes('Async'), { timeout: 8000 });
    await new Promise(r => setTimeout(r, 200));

    const url = page.url();
    assert(url.includes('/async'), 'URL changed to /async');
    assert(await page.evaluate(() => window.__spaFlag === true), '/async reached via SPA (no reload)');
    const finalTitle = await page.evaluate(() => document.title);
    assert(finalTitle === 'Async — async components', 'title swapped to fresh head: "' + finalTitle + '"');

    const bodyText = await page.evaluate(() => document.body.textContent);
    assert(bodyText.includes('Posts fetched during SSR'), 'async page content rendered');
    assert(bodyText.includes('Hello Vesk'), 'posts from useFetch SSR rendered: ' + (bodyText.match(/Hello Vesk/) ? 'yes' : 'no'));

    const dataForAsync = dataRequests.filter(u => u.includes('/async'));
    assert(dataForAsync.length === 1, `exactly one X-Vesk-Data request for /async (got ${dataForAsync.length})`);
    assert(errors.length === 0, 'zero JS errors during data-fetch nav (got ' + errors.length + ': ' + errors.join(', ') + ')');

    // SPA back to root still works after data fetch
    await page.evaluate(() => { window.__spaFlag = true; });
    await page.evaluate(() => window.history.back());
    await new Promise(r => setTimeout(r, 400));
    const h1 = await page.evaluate(() => document.querySelector('h1')?.textContent?.trim() || '');
    assert(h1 === 'Welcome to Vesk', 'back to / after async data nav (h1: ' + h1 + ')');
    assert(await page.evaluate(() => window.__spaFlag === true), 'back is SPA (no reload)');

    await page.close();
  }

  // ── 6. Fresh data on repeated SPA navigation (prefetch reuse) (TEST 13) ──
  console.log('\n=== Fresh data on repeated SPA navigation (TEST 13) ===');
  {
    const page = await browser.newPage();
    const errors = [];
    let asyncDataRequests = 0;
    page.on('pageerror', err => errors.push(err.message));
    page.on('request', req => {
      if (req.headers()['x-vesk-data'] === '1' && req.url().includes('/async')) asyncDataRequests++;
    });
    await page.goto(BASE + '/', { waitUntil: 'networkidle0' });

    // navigate away and back to /async twice
    for (let i = 0; i < 2; i++) {
      await page.evaluate(() => { window.__spaFlag = true; });
      await page.click('a[href="/async"]');
      await page.waitForFunction(() => document.body.textContent.includes('Hello Vesk'), { timeout: 15000 });
      assert(true, `async fresh props render on visit ${i + 1}`);
      await new Promise(r => setTimeout(r, 150));

      await page.evaluate(() => { window.__spaFlag = true; });
      await page.click('a[href="/about"]');
      await page.waitForFunction(() => document.querySelector('h1')?.textContent?.trim() === 'About Vesk', { timeout: 15000 });
      assert(await page.evaluate(() => window.__spaFlag === true), `navigated to /about on visit ${i + 1} (SPA)`);
    }

    // Third SPA nav to /async: routeDataCache defaults to 0, so every visit
    // issues a fresh X-Vesk-Data request and renders the fresh props.
    await page.evaluate(() => { window.__spaFlag = true; });
    await page.click('a[href="/async"]');
    await page.waitForFunction(() => document.body.textContent.includes('Hello Vesk'), { timeout: 15000 });
    const bodyText = await page.evaluate(() => document.body.textContent);
    assert(bodyText.includes('Hello Vesk'), 'async renders fresh props on third visit');

    // Default routeDataCache = 0: one fresh data request per visit, never a
    // stale session cache hit.
    assert(asyncDataRequests === 3, `async fresh data fetched on every visit (got ${asyncDataRequests})`);
    assert(errors.length === 0, 'zero JS errors during repeated data navs (got ' + errors.length + ')');

    await page.close();
  }

  console.log(`\n\u2550\u2550\u2550 Results: ${passed} passed, ${failed} failed, ${passed + failed} total \u2550\u2550\u2550`);

  await browser.close();
  if (httpServer) httpServer.close();
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(e => {
  console.error('Test error:', e);
  process.exit(1);
});
