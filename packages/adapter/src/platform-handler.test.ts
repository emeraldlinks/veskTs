/**
 * Platform-handler compiler resolution (`@vesk/adapter/src/platform-handler`):
 * the universal edge handler source must resolve `@vesk/compiler/dist/*` from
 * `node_modules` (published-package installs on Vercel/Netlify/etc.) just like
 * the runtime/client bundlers do — not only from a monorepo checkout.
 *
 * The built dist is copied into a temp registry-style layout (so `__dirname`
 * no longer sits inside the monorepo) and invoked from there, exactly like a
 * published install.
 *
 * Run: npx tsx packages/adapter/src/platform-handler.test.ts
 */

import { mkdirSync, writeFileSync, readFileSync, rmSync, cpSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';

let passed = 0;
let failed = 0;

function describe(name: string, fn: () => Promise<void>) {
  console.log(`\n${name}`);
  return fn();
}
async function it(name: string, fn: () => Promise<void>) {
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failed++; console.log(`  ✗ ${name}\n    ${(e as Error).message}`); }
}
function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(msg);
}
process.on('exit', () => {
  console.log(`\nResults: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
});

const __dirname = dirname(fileURLToPath(import.meta.url));

interface TestInput {
  ssrRoutes: Array<{ fullPath: string; _hasMiddlewareChain?: boolean }>;
  apiRoutes: Array<{ fullPath: string }>;
  prerenderedPaths: string[];
  hasMiddleware: boolean;
  hasEvents?: boolean;
  appDir: string;
}

async function main() {
  const tmpRoot = join(tmpdir(), `vesk-plat-test-${process.pid}`);
  rmSync(tmpRoot, { recursive: true, force: true });
  mkdirSync(tmpRoot, { recursive: true });

  // Lay out node_modules like a published install: adapter dist + compiler dist.
  const adapterDir = () => join(tmpRoot, 'node_modules', '@vesk', 'adapter');
  const compilerDist = () => join(tmpRoot, 'node_modules', '@vesk', 'compiler', 'dist');
  function stageAdapter() {
    mkdirSync(adapterDir(), { recursive: true });
    cpSync(resolve(__dirname, '..', 'dist', 'platform-handler.js'), join(adapterDir(), 'platform-handler.js'));
    // platform-handler imports the branded fallback pages; stage the sibling too.
    cpSync(resolve(__dirname, '..', 'dist', 'default-pages.js'), join(adapterDir(), 'default-pages.js'));
    cpSync(resolve(__dirname, '..', 'dist', 'route-match.js'), join(adapterDir(), 'route-match.js'));
    cpSync(resolve(__dirname, '..', 'dist', 'ssr-data.js'), join(adapterDir(), 'ssr-data.js'));
  }
  function stageCompiler() {
    mkdirSync(compilerDist(), { recursive: true });
    writeFileSync(join(compilerDist(), 'server-cookies.js'), 'export const parseCookies = () => ({});\n');
  }
  function importStaged() {
    return import(pathToFileURL(join(adapterDir(), 'platform-handler.js')).href) as Promise<{
      generatePlatformHandlerSource: (input: TestInput) => string;
    }>;
  }

  await describe('generatePlatformHandlerSource compiler resolution (registry install)', async () => {
    await it('resolves @vesk/compiler/dist/server-cookies.js from node_modules via appDir', async () => {
      stageAdapter();
      stageCompiler();
      const { generatePlatformHandlerSource } = await importStaged();
      const src = generatePlatformHandlerSource({
        ssrRoutes: [{ fullPath: '/' }],
        apiRoutes: [],
        prerenderedPaths: [],
        hasMiddleware: true,
        appDir: tmpRoot,
      });
      const importLine = src.split('\n').find((l) => l.includes('server-cookies.js'));
      assert(!!importLine, 'expected a parseCookies import from server-cookies.js');
      assert(importLine!.includes(compilerDist()), `import must resolve to the appDir node_modules copy (got: ${importLine})`);
    });

    await it('throws the guarded error when compiler dist is absent anywhere', async () => {
      rmSync(join(tmpRoot, 'node_modules'), { recursive: true, force: true });
      stageAdapter();
      const { generatePlatformHandlerSource } = await importStaged();
      let threw = false;
      try {
        generatePlatformHandlerSource({
          ssrRoutes: [],
          apiRoutes: [],
          prerenderedPaths: [],
          hasMiddleware: true,
          appDir: tmpRoot,
        });
      } catch (e) {
        threw = true;
        assert((e as Error).message.includes('@vesk/compiler/dist not found'), 'error message should mention the missing compiler dist');
      }
      assert(threw, 'expected a throw when @vesk/compiler/dist is unreachable');
    });

    await it('emits middleware wiring when hasMiddleware is set', async () => {
      rmSync(join(tmpRoot, 'node_modules'), { recursive: true, force: true });
      stageAdapter();
      stageCompiler();
      const { generatePlatformHandlerSource } = await importStaged();
      const src = generatePlatformHandlerSource({
        ssrRoutes: [],
        apiRoutes: [],
        prerenderedPaths: [],
        hasMiddleware: true,
        appDir: tmpRoot,
      });
      assert(src.includes('__executeMw'), 'expected middleware executor in handler source');
      assert(src.includes('server-cookies.js'), 'expected parseCookies import for middleware');
    });

    await it('parses cookies for onRequest events even without middleware', async () => {
      rmSync(join(tmpRoot, 'node_modules'), { recursive: true, force: true });
      stageAdapter();
      stageCompiler();
      const { generatePlatformHandlerSource } = await importStaged();
      const src = generatePlatformHandlerSource({
        ssrRoutes: [],
        apiRoutes: [],
        prerenderedPaths: [],
        hasMiddleware: false,
        hasEvents: true,
        appDir: tmpRoot,
      });
      assert(src.includes('server-cookies.js'), 'expected parseCookies import for events');
      assert(src.includes("cookies: parseCookies(request.headers.get('cookie') || '')"), 'event context should expose a cookie jar');
      assert(!src.includes('cookies: {},'), 'event context should not start with an empty cookie object');
    });
  });

  await describe('route ordering: static routes match before catch-all', async () => {
    stageAdapter();
    stageCompiler();
    const { generatePlatformHandlerSource } = await importStaged();

    await it('static /api/auth/login is declared before catch-all /api/auth/:path', async () => {
      const src = generatePlatformHandlerSource({
        ssrRoutes: [],
        apiRoutes: [
          { fullPath: '/auth/:path' },
          { fullPath: '/auth/login' },
        ],
        prerenderedPaths: [],
        hasMiddleware: false,
        appDir: tmpRoot,
      });
      const routesBlock = src.split('const __routes = [', 2)[1]?.split('];', 2)[0] ?? '';
      const loginIdx = routesBlock.indexOf('path: "/api/auth/login"');
      const catchAllIdx = routesBlock.indexOf('path: "/api/auth/:path"');
      assert(loginIdx !== -1, 'expected static login api route in __routes');
      assert(catchAllIdx !== -1, 'expected catch-all api route in __routes');
      assert(loginIdx < catchAllIdx, `static login route (${loginIdx}) must precede catch-all (${catchAllIdx})`);
    });
  });

  await describe('generated handleRequest error mapping (edge parity)', async () => {
    const appDir = join(tmpRoot, 'app');
    mkdirSync(appDir, { recursive: true });
    const fnsDir = join(tmpRoot, 'server', 'functions');
    mkdirSync(fnsDir, { recursive: true });

    writeFileSync(join(fnsDir, 'docs_slug.js'), `
export async function handle(request) {
  const slug = new URL(request.url).pathname.split('/').pop();
  if (slug === 'nope') {
    const e = new Error('doc slug missing: ' + slug);
    e.name = 'NotFoundError';
    throw e;
  }
  return new Response('<h1>doc ' + slug + '</h1>', { headers: { 'Content-Type': 'text/html' } });
}
`);

    writeFileSync(join(fnsDir, 'legacy.js'), `
export async function handle(request) {
  const e = new Error('moved');
  e.name = 'Redirect';
  e.url = '/new';
  e.status = 302;
  throw e;
}
`);

    const { generatePlatformHandlerSource } = await importStaged();
    const src = generatePlatformHandlerSource({
      ssrRoutes: [{ fullPath: '/docs/:slug' }, { fullPath: '/legacy' }],
      apiRoutes: [],
      prerenderedPaths: [],
      hasMiddleware: false,
      appDir,
    });
    assert(src.includes('__invokeRoute'), 'expected an __invokeRoute guard in the generated handler');
    const entry = join(tmpRoot, 'handler-entry.js');
    writeFileSync(entry, src);
    const { handleRequest } = await import(pathToFileURL(entry).href);

    await it('renders a matched SSR route (200)', async () => {
      const res = await handleRequest(new Request('http://test.local/docs/hello'));
      assert(res.status === 200, `expected 200, got ${res.status}`);
    });

    await it('maps NotFoundError from the SSR function to 404 (no edge crash)', async () => {
      const res = await handleRequest(new Request('http://test.local/docs/nope'));
      assert(res.status === 404, `expected 404, got ${res.status}`);
    });

    await it('maps Redirect from the SSR function to a 3xx with Location', async () => {
      const res = await handleRequest(new Request('http://test.local/legacy'));
      assert(res.status === 302, `expected 302, got ${res.status}`);
      assert(res.headers.get('location') === '/new', `expected Location /new, got ${res.headers.get('location')}`);
    });

    await it('falls back to 404 for unmatched paths', async () => {
      const res = await handleRequest(new Request('http://test.local/zzz'));
      assert(res.status === 404, `expected 404, got ${res.status}`);
    });

    await it('serves the SSR-data handoff for /ssr-data.js?t=<token> (edge hydration parity)', async () => {
      const g = globalThis as Record<string, unknown>;
      const store = (g.__vsk_ssr_payload_store || (g.__vsk_ssr_payload_store = {})) as Record<string, Record<string, unknown>> ;
      store['tok123'] = {
        ssrData: {
          'vesk-compiler-latest': { version: '0.2.36' },
          hostile: '</script><script>alert(1)</script>',
        },
        props: { a: 1 },
      };
      const res = await handleRequest(new Request('http://test.local/ssr-data.js?t=tok123'));
      assert(res.status === 200, `expected 200, got ${res.status}`);
      assert((res.headers.get('content-type') || '').includes('javascript'), `expected application/javascript, got ${res.headers.get('content-type')}`);
      assert(res.headers.get('cache-control') === 'no-store', `expected no-store, got ${res.headers.get('cache-control')}`);
      const body = await res.text();
      assert(body.includes('globalThis.__vsk_ssr_data'), 'expected __vsk_ssr_data global in body');
      assert(body.includes('"version":"0.2.36"') || body.includes('0.2.36'), 'expected serialized payload in body');
      assert(body.includes('globalThis.__vesk_props'), 'expected __vesk_props global in body');
      assert(!body.includes('</script>'), 'expected SSR-data script to escape closing script tags');
      assert(body.includes('\\u003c/script>'), 'expected < to be emitted as \\u003c');
      assert(store['tok123'] === undefined, 'expected store entry to be consumed on read');
    });

    await it('serves a no-op script for an unknown ssr-data token (never a 404)', async () => {
      const res = await handleRequest(new Request('http://test.local/ssr-data.js?t=zzznope'));
      assert(res.status === 200, `expected 200, got ${res.status}`);
      const body = await res.text();
      assert(body.includes('// no ssr data'), `expected no-op script body, got: ${body}`);
    });
  });

  await describe('prerendered pages run middleware before the static redirect', async () => {
    stageAdapter();
    stageCompiler();
    const appDir = join(tmpRoot, 'prerender-app');
    const fnsDir = join(tmpRoot, 'server', 'functions');
    mkdirSync(fnsDir, { recursive: true });
    writeFileSync(join(fnsDir, 'index.js'), `
export async function handle() {
  return new Response('<h1>home</h1>', { headers: { 'Content-Type': 'text/html' } });
}
`);
    // Simulates the generated SSR wrapper: when the platform handler marks the
    // request, the route's middleware has already run and the static target is
    // returned through the shared serve hook.
    writeFileSync(join(fnsDir, 'pre.js'), `
export async function handle(request) {
  if (request[Symbol.for('vesk.prerenderStatic')]) {
    const res = globalThis.__vesk_serve_prerendered(new URL(request.url).pathname);
    res.headers.set('x-pre-static', 'yes');
    return res;
  }
  return new Response('dynamic /pre', { status: 200, headers: { 'Content-Type': 'text/plain' } });
}
`);
    writeFileSync(join(fnsDir, 'plain.js'), `
export async function handle() {
  return new Response('dynamic /plain', { status: 200, headers: { 'Content-Type': 'text/plain' } });
}
`);
    const { generatePlatformHandlerSource } = await importStaged();
    const src = generatePlatformHandlerSource({
      ssrRoutes: [
        { fullPath: '/' },
        { fullPath: '/pre', _hasMiddlewareChain: true },
        { fullPath: '/plain' },
      ],
      apiRoutes: [],
      prerenderedPaths: ['/pre', '/plain'],
      hasMiddleware: false,
      appDir,
    });
    assert(src.includes('middleware: true'), 'expected middleware flag on the prerendered SSR route entry');
    assert(src.includes("Symbol.for('vesk.prerenderStatic')"), 'expected the prerender marker in dispatch');
    const entry = join(tmpRoot, 'prerender-handler-entry.js');
    writeFileSync(entry, src);
    const { handleRequest } = await import(pathToFileURL(entry).href);

    await it('dispatches a middleware-backed prerendered page through its route function', async () => {
      const res = await handleRequest(new Request('http://test.local/pre'));
      assert(res.status === 308, `expected 308, got ${res.status}`);
      assert(res.headers.get('location') === '/_vesk/static/public/pre.html', `unexpected Location: ${res.headers.get('location')}`);
      assert(res.headers.get('x-pre-static') === 'yes', 'expected the route middleware/response headers to survive');
    });

    await it('still serves a chain-less prerendered page as a static redirect', async () => {
      const res = await handleRequest(new Request('http://test.local/plain'));
      assert(res.status === 308, `expected 308, got ${res.status}`);
      assert(res.headers.get('location') === '/_vesk/static/public/plain.html', `unexpected Location: ${res.headers.get('location')}`);
    });

    await it('keeps prerendered SPA data navigation dynamic (JSON/route render)', async () => {
      const res = await handleRequest(new Request('http://test.local/pre', { headers: { 'x-vesk-data': '1' } }));
      assert(res.status === 200, `expected 200, got ${res.status}`);
      assert((await res.text()) === 'dynamic /pre', 'expected the route function to render instead of redirecting');
    });
  });

  await describe('bundlePlatformHandler dependency handling', async () => {
    const appDir = join(tmpRoot, 'bundle-app');
    const pkgDir = join(appDir, 'node_modules', 'fake-native-driver');
    mkdirSync(pkgDir, { recursive: true });
    writeFileSync(join(pkgDir, 'package.json'), JSON.stringify({
      name: 'fake-native-driver',
      version: '1.0.0',
      type: 'module',
      exports: './index.js',
    }));
    writeFileSync(join(pkgDir, 'index.js'), [
      'export const marker = "FAKE_PKG_INLINED";',
      'export const load = () => import("./cjs-driver.cjs");',
      '',
    ].join('\n'));
    writeFileSync(join(pkgDir, 'cjs-driver.cjs'), [
      'const { EventEmitter } = require("events");',
      'module.exports = { EventEmitter };',
      '',
    ].join('\n'));
    const entry = join(appDir, 'entry.js');
    writeFileSync(entry, 'import { marker } from "fake-native-driver";\nexport const handle = () => marker;\n');

    const { bundlePlatformHandler } = await import(
      pathToFileURL(join(__dirname, 'platform-handler.ts')).href
    ) as typeof import('./platform-handler.js');

    await it('bundles node packages for node targets (self-contained handler)', async () => {
      const outfile = join(appDir, 'bundle-node.mjs');
      await bundlePlatformHandler({ entry, outfile, nodeBuiltins: true });
      const out = readFileSync(outfile, 'utf8');
      assert(out.includes('FAKE_PKG_INLINED'), 'expected the package body to be inlined for node targets');
      assert(!out.includes('"fake-native-driver"') && !out.includes("'fake-native-driver'"), 'expected no bare package specifier left unresolved');
    });

    await it('still bundles packages for edge targets (no node_modules at runtime)', async () => {
      const outfile = join(appDir, 'bundle-edge.mjs');
      await bundlePlatformHandler({ entry, outfile, nodeBuiltins: false });
      const out = readFileSync(outfile, 'utf8');
      assert(out.includes('FAKE_PKG_INLINED'), 'expected the package body to be inlined for edge targets');
    });
  });

  await describe('QR encoder deps: bundled for node, stubbed for edge', async () => {
    const appDir = join(tmpRoot, 'qr-app');
    const qrPkg = join(appDir, 'node_modules', 'vesk-qr');
    const encPkg = join(appDir, 'node_modules', 'qrcode-generator');
    mkdirSync(qrPkg, { recursive: true });
    mkdirSync(encPkg, { recursive: true });
    writeFileSync(join(qrPkg, 'package.json'), JSON.stringify({
      name: 'vesk-qr', version: '1.0.0', type: 'module', exports: './index.js',
    }));
    writeFileSync(join(qrPkg, 'index.js'), [
      'export const QR_REAL_MARKER = "VESK_QR_REAL";',
      'export const CofoundrMatrix = { marker: QR_REAL_MARKER, generate: () => import("qrcode-generator") };',
      '',
    ].join('\n'));
    writeFileSync(join(encPkg, 'package.json'), JSON.stringify({
      name: 'qrcode-generator', version: '1.0.0', main: 'index.js',
    }));
    writeFileSync(join(encPkg, 'index.js'), 'module.exports = function encode() { return "ENCODER_BODY"; };\n');
    const entry = join(appDir, 'entry.js');
    writeFileSync(entry, 'import { CofoundrMatrix } from "vesk-qr";\nexport const handle = () => CofoundrMatrix;\n');

    const { bundlePlatformHandler } = await import(
      pathToFileURL(join(__dirname, 'platform-handler.ts')).href
    ) as typeof import('./platform-handler.js');

    await it('bundles vesk-qr and its CJS encoder for node targets', async () => {
      const outfile = join(appDir, 'qr-node.mjs');
      await bundlePlatformHandler({ entry, outfile, nodeBuiltins: true });
      const out = readFileSync(outfile, 'utf8');
      assert(out.includes('VESK_QR_REAL'), 'expected vesk-qr to be bundled for node targets');
      assert(out.includes('ENCODER_BODY'), 'expected qrcode-generator to be bundled for node targets');
      assert(!out.includes('import("qrcode-generator")'), 'encoder must not be left as a bare runtime import');
    });

    await it('stubs vesk-qr and its encoder for edge targets', async () => {
      const outfile = join(appDir, 'qr-edge.mjs');
      await bundlePlatformHandler({ entry, outfile, nodeBuiltins: false });
      const out = readFileSync(outfile, 'utf8');
      assert(!out.includes('VESK_QR_REAL'), 'edge targets must not bundle vesk-qr');
      assert(!out.includes('ENCODER_BODY'), 'edge targets must not bundle qrcode-generator');
    });
  });

  rmSync(tmpRoot, { recursive: true, force: true });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});