/**
 * PHP SSR integration tests: compile real test-app pages to PHP, execute the
 * generated module with the PHP CLI, and assert rendered HTML / thrown errors.
 *
 * Run: npx tsx packages/php-api/src/ssr.test.ts
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compilePhpSsrPage } from './ssr.js';
import { PHP_API_RUNTIME } from './runtime.js';

let passed = 0;
let failed = 0;
let skipped = 0;

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(msg);
}

function it(name: string, fn: () => void) {
  try { fn(); passed++; console.log(`  ok ${name}`); }
  catch (e) { failed++; console.log(`  FAIL ${name}\n    ${(e as Error).message}`); }
}

function hasPhp(): boolean {
  try {
    execFileSync('php', ['-v'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

const repoRoot = resolve(fileURLToPath(new URL('../../../', import.meta.url)));
const appDir = resolve(repoRoot, 'test-app/app');
const blogPage = resolve(appDir, 'blog/[slug]/page.vsk');
const actionsPage = resolve(appDir, 'actions/page.vsk');
const storePage = resolve(appDir, 'store/[item]/page.vsk');
const rootLayout = resolve(appDir, 'layout.vsk');
const storeLayout = resolve(appDir, 'store/layout.vsk');

function runPhp(source: string, prelude = ''): string {
  const dir = mkdtempSync(join(tmpdir(), 'vesk-php-ssr-'));
  try {
    const runtimeFile = resolve(dir, 'vesk/runtime/php-api.php');
    const moduleFile = resolve(dir, 'vesk/ssr/page.php');
    mkdirSync(dirname(runtimeFile), { recursive: true });
    mkdirSync(dirname(moduleFile), { recursive: true });
    writeFileSync(runtimeFile, PHP_API_RUNTIME, 'utf-8');
    writeFileSync(moduleFile, source, 'utf-8');
    const script = [
      prelude,
      '$m = require ' + JSON.stringify(moduleFile) + ';',
      'echo $m["render"](["params" => ["slug" => "hello", "item" => "widget"], "url" => "/dynamic"]);',
    ].join('\n');
    return execFileSync('php', ['-d', 'display_errors=1', '-d', 'error_reporting=E_ALL', '-r', script], { encoding: 'utf-8' });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

console.log('\n=== php-api SSR ===');

if (!hasPhp()) {
  skipped++;
  console.log('  skip PHP CLI not available');
} else {
  it('compiles a dynamic page with its root layout to native PHP', () => {
    const out = compilePhpSsrPage({
      routePath: '/blog/:slug',
      pageFile: blogPage,
      layoutFiles: [rootLayout],
      appDir,
      name: 'blog__slug',
      cssUrls: ['/_vesk/static/global.css'],
    });
    assert(out.php.startsWith('<?php'), 'emits PHP module');
    assert(out.php.includes("$__page = 'BlogPost';"), 'binds the default page component');
    assert(out.php.includes("$__layouts = ['Layout'];"), 'binds root layout');
    assert(out.php.includes('\\Vesk\\Rt\\ssr_document'), 'renders a full document');
    const html = runPhp(out.php);
    assert(html.includes('Post: hello'), `dynamic slug rendered\n${html.slice(0, 400)}`);
    assert(html.includes('Back to blog'), 'runtime Link component rendered');
    assert(html.includes('Powered by Vesk'), 'root layout rendered');
    assert(html.includes('id="root"'), 'full document shell rendered');
    assert(html.includes('/_vesk/static/global.css'), 'css url included');
    assert(!html.includes('<b>Warning</b>') && !html.includes('Fatal error'), 'no PHP warnings');
  });

  it('wraps nested layouts page → leaf → root and renders params', () => {
    const out = compilePhpSsrPage({
      routePath: '/store/:item',
      pageFile: storePage,
      layoutFiles: [rootLayout, storeLayout],
      appDir,
      name: 'store__item',
    });
    const html = runPhp(out.php);
    assert(html.includes('Item: widget'), 'store item rendered');
    assert(html.includes('Store layout'), 'nested store layout rendered');
    assert(html.indexOf('Store layout') < html.indexOf('Powered by Vesk'), 'nested layout is inside root layout');
  });

  it('resolves awaited useFetch through the in-process PHP dispatcher', () => {
    const dir = mkdtempSync(join(tmpdir(), 'vesk-php-fetch-'));
    try {
      const pageFile = resolve(dir, 'page.vsk');
      writeFileSync(pageFile, [
        'async component FetchedPage() {',
        "  const data = await useFetch('/api/value')",
        '  <p>{data.value}</p>',
        '}',
      ].join('\n'), 'utf-8');
      const out = compilePhpSsrPage({ routePath: '/', pageFile, layoutFiles: [], appDir: dir, name: 'index' });
      assert(out.php.includes("\\Vesk\\Rt\\useFetch('/api/value')"), 'awaited useFetch is mapped to the runtime helper');
      const html = runPhp(out.php, [
        "$GLOBALS['__vesk_ssr_internal_fetch'] = function (string $url, array $options = []): array {",
        "  return ['status' => 200, 'body' => '{\"value\":\"Fetched\"}', 'contentType' => 'application/json'];",
        '};',
      ].join('\n'));
      assert(html.includes('<p>Fetched</p>'), `fetched value rendered\n${html.slice(0, 300)}`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('writes useFetch into-cell results into the TrackDecl value binding', () => {
    const dir = mkdtempSync(join(tmpdir(), 'vesk-php-into-'));
    try {
      const pageFile = resolve(dir, 'page.vsk');
      writeFileSync(pageFile, [
        'component IntoPage() {',
        '	let &[data, dataCell] = track(null)',
        "	useFetch('/api/value', { key: 'v', into: dataCell })",
        "	<p>{data ? data.title : 'fallback'}</p>",
        '}',
      ].join('\n'), 'utf-8');
      const out = compilePhpSsrPage({ routePath: '/', pageFile, layoutFiles: [], appDir: dir, name: 'index' });
      assert(out.php.includes('ssr_cell('), 'TrackDecl emits a real cell');
      assert(out.php.includes('= &$dataCell->value;'), 'value binding references the cell value slot');
      const html = runPhp(out.php, [
        "$GLOBALS['__vesk_ssr_internal_fetch'] = function (string $url, array $options = []): array {",
        "  return ['status' => 200, 'body' => '{\"title\":\"Fetched\"}', 'contentType' => 'application/json'];",
        '};',
      ].join('\n'));
      assert(html.includes('<p>Fetched</p>'), `into-cell value rendered (not the fallback)\n${html.slice(0, 300)}`);
      assert(!html.includes('fallback'), 'fallback must not render when the into-cell received data');
      // Hydration handoff: the resolved value is embedded so client resources
      // with the same key settle from the payload instead of refetching.
      assert(html.includes('globalThis.__vsk_ssr_data'), 'hydration data script embedded in the head');
      assert(html.includes('"v":{"title":"Fetched"}'), `keyed payload recorded (key 'v')\n${html.slice(0, 500)}`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('compiles browser globals inside effect/handler callbacks of SSR components', () => {
    // MotionLayer-style: `document` inside an effect() callback and `window`
    // inside a named handler — both are dead code during PHP SSR (ssr_effect
    // is a no-op; handlers never run server-side) and must compile to the
    // browser_missing stub, not fail the whole page's SSR compilation.
    const dir = mkdtempSync(join(tmpdir(), 'vesk-php-bg-'));
    try {
      const pageFile = resolve(dir, 'page.vsk');
      writeFileSync(pageFile, [
        'component MotionPage() {',
        '\tconst go = () => { window.location.assign("/done"); };',
        '\teffect(() => { document.body.classList.add("motion"); });',
        '\t<form onSubmit={go}>',
        '\t\t<button type="submit">go</button>',
        '\t</form>',
        '}',
      ].join('\n'), 'utf-8');
      const out = compilePhpSsrPage({ routePath: '/', pageFile, layoutFiles: [], appDir: dir, name: 'index' });
      assert(out.php.includes('browser_missing'), 'effect/handler browser globals compile to the stub');
      assert(!out.php.includes('document.body.classList'), 'raw document reference is not emitted');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('still rejects browser globals at the top level of an SSR component body', () => {
    const dir = mkdtempSync(join(tmpdir(), 'vesk-php-bg2-'));
    try {
      const pageFile = resolve(dir, 'page.vsk');
      writeFileSync(pageFile, [
        'component BadPage() {',
        '\tconst w = document.title',
        '\t<p>{w}</p>',
        '}',
      ].join('\n'), 'utf-8');
      let threw = false;
      try {
        compilePhpSsrPage({ routePath: '/', pageFile, layoutFiles: [], appDir: dir, name: 'index' });
      } catch {
        threw = true;
      }
      assert(threw, 'top-level document in a component body must fail the build');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('registers a compiled defineAction and validates input like Node', () => {
    const out = compilePhpSsrPage({
      routePath: '/actions',
      pageFile: actionsPage,
      layoutFiles: [rootLayout],
      appDir,
      name: 'actions',
    });
    assert(out.php.includes("\\Vesk\\Rt\\defineAction('-sickcy'"), 'injects the stable Node-compatible action id');
    const dir = mkdtempSync(join(tmpdir(), 'vesk-php-action-'));
    try {
      const runtimeFile = resolve(dir, 'vesk/runtime/php-api.php');
      const moduleFile = resolve(dir, 'vesk/ssr/page.php');
      mkdirSync(dirname(runtimeFile), { recursive: true });
      mkdirSync(dirname(moduleFile), { recursive: true });
      writeFileSync(runtimeFile, PHP_API_RUNTIME, 'utf-8');
      writeFileSync(moduleFile, out.php, 'utf-8');
      const script = [
        '$m = require ' + JSON.stringify(moduleFile) + ';',
        '$action = \\Vesk\\Rt\\getAction("-sickcy");',
        'if (!is_array($action)) { echo "missing-action"; exit; }',
        '$bad = \\Vesk\\Rt\\validateActionInput($action, ["name" => "", "email" => "x", "password" => "1"]);',
        'echo implode("|", array_map(fn($i) => $i["field"] . ":" . $i["message"], $bad));',
        'echo "\\n";',
        '$result = $action["execute"](["name" => "Alice", "email" => "alice@example.com", "password" => "secret1"]);',
        'echo $result["received"];',
      ].join('\n');
      const result = execFileSync('php', ['-d', 'display_errors=1', '-d', 'error_reporting=E_ALL', '-r', script], { encoding: 'utf-8' });
      assert(result.includes('name:Name is required'), `missing name issue\n${result}`);
      assert(result.includes('email:Enter a valid email'), `missing email issue\n${result}`);
      assert(result.includes('password:Password must be at least 6 characters'), `missing password issue\n${result}`);
      assert(result.includes('Alice <alice@example.com>'), `action execute result\n${result}`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('resolves Pending boundaries synchronously during PHP SSR', () => {
    for (const name of ['pending', 'pending-sugar']) {
      const prefix = name === 'pending' ? 'pending' : 'sugar';
      const pageFile = resolve(appDir, name, 'page.vsk');
      const out = compilePhpSsrPage({ routePath: `/${name}`, pageFile, layoutFiles: [rootLayout], appDir, name });
      const html = runPhp(out.php);
      assert(html.includes(`id="${prefix}-shell"`), `${name} shell rendered\n${html.slice(0, 400)}`);
      assert(html.includes(`id="${prefix}-done"`), `${name} resolved content rendered\n${html.slice(0, 400)}`);
      assert(!html.includes('Fatal error') && !html.includes('<b>Warning</b>'), `${name} rendered without PHP errors`);
    }
  });

  it('compiles reactive collections to PHP-native arrays and objects', () => {
    const pageFile = resolve(appDir, 'collections/page.vsk');
    const out = compilePhpSsrPage({ routePath: '/collections', pageFile, layoutFiles: [rootLayout], appDir, name: 'collections' });
    assert(out.php.includes('\\Vesk\\Rt\\tracked_array('), 'TrackedArray maps to the runtime helper');
    assert(out.php.includes('\\Vesk\\Rt\\tracked_map('), 'TrackedMap maps to the runtime helper');
    const html = runPhp(out.php);
    assert(html.includes('SSR notes: alpha, beta'), 'array join rendered');
    assert(html.includes('Snapshot: [&quot;alpha&quot;,&quot;beta&quot;]'), 'snapshot JSON rendered');
    assert(html.includes('Notes: alpha, beta'), 'initial collection text rendered');
    assert(!html.includes('Fatal error') && !html.includes('<b>Warning</b>'), 'collections rendered without PHP errors');
  });

  it('throws Vesk\\Rt\\NotFoundException for a missing dynamic item', () => {
    const out = compilePhpSsrPage({
      routePath: '/store/:item',
      pageFile: storePage,
      layoutFiles: [rootLayout, storeLayout],
      appDir,
      name: 'store__item',
    });
    const dir = mkdtempSync(join(tmpdir(), 'vesk-php-ssr-nf-'));
    try {
      const runtimeFile = resolve(dir, 'vesk/runtime/php-api.php');
      const moduleFile = resolve(dir, 'vesk/ssr/page.php');
      mkdirSync(dirname(runtimeFile), { recursive: true });
      mkdirSync(dirname(moduleFile), { recursive: true });
      writeFileSync(runtimeFile, PHP_API_RUNTIME, 'utf-8');
      writeFileSync(moduleFile, out.php, 'utf-8');
      const script = [
        '$m = require ' + JSON.stringify(moduleFile) + ';',
        'try { $m["render"](["params" => ["item" => "missing"]]); echo "no-throw"; }',
        'catch (\\Vesk\\Rt\\NotFoundException $e) { echo "not-found"; }',
      ].join('\n');
      const result = execFileSync('php', ['-d', 'display_errors=1', '-r', script], { encoding: 'utf-8' });
      assert(result === 'not-found', `expected NotFoundException, got ${JSON.stringify(result)}`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
}

if (skipped > 0) console.log(`  ${skipped} skipped`);
console.log(`\n=== Results: ${passed} passed, ${failed} failed ===`);
if (failed > 0) process.exit(1);
