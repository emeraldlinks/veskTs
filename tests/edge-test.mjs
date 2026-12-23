/**
 * Vesk Edge Runtime Test.
 * Builds the test-app for the 'edge' platform and drives the generated
 * `handleEdgeRequest(request)` handler directly with Node's Request/Response —
 * no browser, no HTTP server. Asserts SSR HTML, markerless output, embedded
 * static serving, API routes and 404 handling.
 * Usage: node edge-test.mjs  (run by scripts/test.js after prod hydration)
 */
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { rmSync } from 'fs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');
const appDir = resolve(root, 'test-app', 'app');
const publicDir = resolve(root, 'test-app', 'public');
const baseOut = resolve(root, 'test-app', '.vesk');
const edgeOut = resolve(root, 'test-app', '.vesk', 'edge');

let passed = 0;
let failed = 0;

function assert(cond, msg) {
  if (cond) { passed++; console.log(`  \u2713 ${msg}`); }
  else { failed++; console.log(`  \u2717 ${msg}`); }
}

async function main() {
  const { build } = await import(resolve(root, 'packages/adapter/src/index.ts'));

  // The tailwind plugin resolves its entry/candidates from process.cwd() (the
  // CLI runs from the project root). Mirror that here so utilities compile.
  const testAppDir = resolve(root, 'test-app');
  process.chdir(testAppDir);

  const configModule = await import(resolve(testAppDir, 'vesk.config.ts'));
  const config = configModule.default || configModule;
  const plugins = (config && config.plugins) || [];

  console.error('Building for edge platform...');
  rmSync(baseOut, { recursive: true, force: true });
  rmSync(edgeOut, { recursive: true, force: true });
  await build(appDir, { outDir: baseOut, publicDir, platform: 'edge', plugins });

  const handlerModule = await import(resolve(edgeOut, 'index.js'));
  const handleEdgeRequest = handlerModule.default || handlerModule.handleEdgeRequest;
  assert(typeof handleEdgeRequest === 'function', 'edge bundle exports handleEdgeRequest');

  const GET = (path, init = {}) => handleEdgeRequest(new Request('http://localhost' + path, init));

  // Production builds content-hash the stylesheet (`global.<hash>.css`), so
  // discover the emitted URL from the page's stylesheet link rather than
  // assuming the stable dev name.
  let cssHref = '';
  console.log('\n=== SSR pages ===');
  {
    const res = await GET('/');
    assert(res.status === 200, 'GET / → 200');
    assert((res.headers.get('content-type') || '').includes('text/html'), 'content-type text/html');
    const html = await res.text();
    const flat = html.replace(/\n\s*/g, '');

    assert(flat.includes('>Welcome to Vesk</h1>'), 'h1: Welcome to Vesk');
    assert(flat.includes('<p>10</p>'), 'count track cell renders 10');
    assert(html.includes('Hurray 3 people won'), 'hurray message rendered');
    assert(html.includes('Powered by Vesk'), 'footer rendered');

    const navOk = flat.includes('>Home<') && flat.includes('>About<') && flat.includes('>Blog<');
    assert(navOk, 'nav links present');

    const linkTags = html.match(/<link\b[^>]*>/gi) || [];
    const cssTag = linkTags.find(t => /\brel=["']stylesheet["']/i.test(t)) || '';
    const hrefMatch = cssTag.match(/\bhref=["']([^"']+)["']/i);
    cssHref = hrefMatch ? hrefMatch[1].replace(/&amp;/g, '&') : '';
    assert(cssHref.length > 0, `stylesheet link present (saw: ${cssTag || 'none'})`);

    // Markerless is the default: SSR emits plain HTML and the client claims it
    // structurally, so no `<!--vsk:…-->` markers should be present.
    const markers = (html.match(/<!--vsk(--|:)/g) || []).length;
    assert(markers === 0, `SSR output is markerless (found ${markers} markers)`);
    // The tag carries a content-hashed URL and, in production, an SRI digest.
    const scriptTag = (flat.match(/<script type="module" src="\/_vesk\/static\/client[^"]*"[^>]*>/) || [])[0] || '';
    assert(scriptTag.length > 0, `client runtime script tag present (saw: ${flat.match(/<script type="module"[^>]*>/g)?.join(' ') || 'no module script'})`);
    assert(/integrity="sha384-[A-Za-z0-9+/=]+"/.test(scriptTag), `script tag carries an SRI digest: ${scriptTag}`);
  }

  console.log('\n=== Dynamic routes ===');
  {
    const res = await GET('/blog/hello-world');
    const html = await res.text();
    assert(res.status === 200, 'GET /blog/hello-world → 200');
    assert(html.includes('Post: hello-world'), 'dynamic h1: Post: hello-world');

    const res2 = await GET('/about');
    const html2 = await res2.text();
    assert(res2.status === 200, 'GET /about → 200');
    assert(html2.includes('About Vesk'), 'h1: About Vesk');
  }

  console.log('\n=== API routes ===');
  {
    const res = await GET('/api/hello');
    assert(res.status === 201, 'GET /api/hello → 201 (setStatus)');
    const body = await res.json();
    assert(body.message === 'Hello from Vesk!', 'api json body message');
    const setCookie = res.headers.get('set-cookie') || '';
    assert(setCookie.includes('session=abc123'), 'api sets session cookie');

    const post = await GET('/api/hello', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'edge' }),
    });
    assert(post.status === 201, 'POST /api/hello → 201');
    const postBody = await post.json();
    assert(postBody.received?.name === 'edge' && postBody.ok === true, 'api echoes POST body');
  }

  console.log('\n=== Embedded static ===');
  {
    assert(cssHref.length > 0, 'stylesheet URL discovered from SSR HTML');
    const css = await GET(cssHref);
    assert(css.status === 200, `GET ${cssHref} → 200`);
    assert((css.headers.get('content-type') || '').includes('text/css'), 'css content-type');
    const cssText = await css.text();
    assert(!cssText.includes("@import 'tailwindcss'"), 'global.css tailwind import processed');
    assert(cssText.includes('text-4xl'), `global.css contains compiled tailwind utilities (${cssText.length} bytes)`);
    assert(cssText.length > 1000, `global.css non-empty compiled output (${cssText.length} bytes)`);
  }

  console.log('\n=== 404 handling ===');
  {
    const res = await GET('/no-such-page');
    assert(res.status === 404, 'GET /no-such-page → 404');
    assert((await res.text()).includes('404'), '404 body mentions 404');
  }

  console.log('\n=== Edge-compat bundle ===');
  {
    const bundle = (await import('fs')).readFileSync(resolve(edgeOut, 'index.js'), 'utf-8');
    assert(!/from ['"]node:/.test(bundle), 'no node: imports in edge bundle');
    // The edge shell inlines static assets (including the browser client bundle)
    // as JSON strings; a legitimately bundled CJS dep carries esbuild's benign
    // `__commonJS` helper (whose inner function is named `__require`) inside
    // that string. What must never appear is esbuild's THROWING shim, which is
    // only emitted for an unresolved dynamic require and panics at runtime.
    assert(!bundle.includes('Dynamic require of'), 'no throwing cjs require shim in edge bundle');
    assert(bundle.includes('handleEdgeRequest'), 'edge bootstrap exported');
  }

  console.log(`\n\u2550\u2550\u2550 Results: ${passed} passed, ${failed} failed, ${passed + failed} total \u2550\u2550\u2550`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(e => {
  console.error('Test error:', e);
  process.exit(1);
});
