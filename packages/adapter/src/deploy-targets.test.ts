/**
 * Deployment target emitters (static + php).
 * Run: npx tsx packages/adapter/src/deploy-targets.test.ts
 */
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { emitStaticTarget, emitPhpTarget } from '@vesk/adapter/src/deploy-targets';
import { build } from '@vesk/adapter/src/index';
import type { Manifest } from '@vesk/adapter/src/types';

let passed = 0;
let failed = 0;

function assert(cond: boolean, msg: string) {
	if (!cond) throw new Error(msg);
}
const pending: Promise<void>[] = [];
function it(name: string, fn: () => void | Promise<void>) {
	pending.push((async () => {
		try { await fn(); passed++; console.log(`  ✓ ${name}`); }
		catch (e) { failed++; console.log(`  ✗ ${name}\n    ${(e as Error).message}`); }
	})());
}

function makeManifest(): Manifest {
	return {
		version: 1,
		routes: [
			{ type: 'page', path: '/', pattern: '/', function: '/server/ssr-index.js', chunk: '/static/page-index.js', static: false, client: false, cache: false, stream: false, middleware: false },
			{ type: 'page', path: '/about', pattern: '/about', function: '/server/ssr-about.js', chunk: '/static/page-about.js', static: true, client: false, cache: false, stream: false, middleware: false },
			{ type: 'api', path: '/api/hello', pattern: '/api/hello', function: '/server/api/hello.js', method: 'GET' },
		],
		prerendered: ['/about'],
		middleware: false,
		events: false,
		staticDir: '/static',
		publicDir: '/static/public',
		assets: {
			hashed: false,
			client: { file: 'client.js', url: '/assets/client.js', hash: 'test', bytes: 21, integrity: '' },
			chunks: [],
		},
	};
}

function setupBuildOut(): { root: string; buildOut: string; appDir: string; publicDir: string } {
	const root = mkdtempSync(join(tmpdir(), 'vesk-deploy-'));
	const buildOut = resolve(root, '.vesk');
	const appDir = resolve(root, 'app');
	const publicDir = resolve(root, 'public');
	mkdirSync(resolve(buildOut, 'static'), { recursive: true });
	mkdirSync(resolve(buildOut, 'prerendered', 'about'), { recursive: true });
	mkdirSync(resolve(buildOut, 'server', 'api'), { recursive: true });
	mkdirSync(resolve(publicDir, 'images'), { recursive: true });
	mkdirSync(appDir, { recursive: true });
	mkdirSync(resolve(appDir, 'api', 'hello'), { recursive: true });
	writeFileSync(resolve(appDir, 'api', 'hello', 'route.ts'), [
		"import { VeskResponse } from '@vesk/runtime/server';",
		"export async function GET(req: { query: Record<string, string> }) {",
		"  return VeskResponse.json({ ok: true, q: (req.query.q as string) || 'none' });",
		"}",
		"",
	].join('\n'), 'utf-8');
	writeFileSync(resolve(buildOut, 'static', 'client.js'), 'console.log("client");', 'utf-8');
	writeFileSync(resolve(buildOut, 'static', 'page-index.js'), 'export default {};', 'utf-8');
	writeFileSync(resolve(buildOut, 'prerendered', 'index.html'), '<html><head><script src="/_vesk/runtime.js"></script></head><body><a href="/about">About</a></body></html>', 'utf-8');
	writeFileSync(resolve(buildOut, 'prerendered', 'about', 'index.html'), '<html><head><script src="/_vesk/static/page-about.js"></script></head><body>About</body></html>', 'utf-8');
	writeFileSync(resolve(buildOut, 'server', 'api', 'hello.js'), 'export function GET(){ return new Response("ok"); }', 'utf-8');
	writeFileSync(resolve(publicDir, 'images', 'logo.txt'), 'logo', 'utf-8');
	return { root, buildOut, appDir, publicDir };
}

console.log('\n=== deploy target emitters ===');

it('emits static dist with rewritten assets and deploy files', () => {
	const { root, buildOut, appDir, publicDir } = setupBuildOut();
	const out = resolve(root, 'dist-static');
	const manifest = makeManifest();
	emitStaticTarget(buildOut, manifest, { outDir: out, appDir, publicDir, target: 'static', basePath: '/' }, [
		{ path: '/', html: resolve(buildOut, 'prerendered', 'index.html'), static: false },
		{ path: '/about', html: resolve(buildOut, 'prerendered', 'about', 'index.html'), static: true },
	]);

	assert(existsSync(resolve(out, 'index.html')), 'index.html missing');
	assert(existsSync(resolve(out, 'about', 'index.html')), 'about/index.html missing');
	assert(existsSync(resolve(out, 'assets', 'client.js')), 'assets/client.js missing');
	assert(existsSync(resolve(out, 'images', 'logo.txt')), 'public asset missing');
	assert(existsSync(resolve(out, '.htaccess')), '.htaccess missing');
	assert(existsSync(resolve(out, '_redirects')), '_redirects missing');
	assert(existsSync(resolve(out, 'nginx.conf.example')), 'nginx example missing');
	assert(existsSync(resolve(out, 'vesk-static-manifest.json')), 'static manifest missing');

	const home = readFileSync(resolve(out, 'index.html'), 'utf-8');
	assert(home.includes('/assets/client.js'), 'runtime path not rewritten');
	assert(!home.includes('/_vesk/runtime.js'), 'old runtime path remains');
	const about = readFileSync(resolve(out, 'about', 'index.html'), 'utf-8');
	assert(about.includes('/assets/page-about.js'), 'static page asset not rewritten');

	const staticManifest = JSON.parse(readFileSync(resolve(out, 'vesk-static-manifest.json'), 'utf-8')) as { target: string; prerendered: string[] };
	assert(staticManifest.target === 'static', 'manifest target wrong');
	assert(staticManifest.prerendered.includes('/about'), 'prerendered route missing');
	rmSync(root, { recursive: true, force: true });
});

it('applies basePath to static HTML rewrites', () => {
	const { root, buildOut, appDir, publicDir } = setupBuildOut();
	const out = resolve(root, 'dist-static-base');
	emitStaticTarget(buildOut, makeManifest(), { outDir: out, appDir, publicDir, target: 'static', basePath: '/myapp' }, [
		{ path: '/', html: resolve(buildOut, 'prerendered', 'index.html'), static: false },
	]);
	const home = readFileSync(resolve(out, 'index.html'), 'utf-8');
	assert(home.includes('/myapp/assets/client.js'), 'basePath not applied to asset');
	assert(home.includes('href="/myapp/about"'), 'basePath not applied to link');
	rmSync(root, { recursive: true, force: true });
});

it('emits php package with front controller and runtime', async () => {
	const { root, buildOut, appDir, publicDir } = setupBuildOut();
	const out = resolve(root, 'dist-php');
	const manifest = makeManifest();
	await emitPhpTarget(buildOut, manifest, { outDir: out, appDir, publicDir, target: 'php', basePath: '/' }, [
		{ path: '/', html: resolve(buildOut, 'prerendered', 'index.html'), static: false },
		{ path: '/about', html: resolve(buildOut, 'prerendered', 'about', 'index.html'), static: true },
	], [{ path: 'hello', fullPath: '/hello', isDynamic: false, isCatchAll: false, filePath: resolve(appDir, 'api', 'hello', 'route.ts'), children: [] }]);

	assert(existsSync(resolve(out, 'index.php')), 'index.php missing');
	assert(existsSync(resolve(out, '.htaccess')), '.htaccess missing');
	const htaccess = readFileSync(resolve(out, '.htaccess'), 'utf-8');
	assert(htaccess.includes('\\.(sqlite|sqlite3|db)'), '.htaccess must deny database files');
	assert(htaccess.includes('max-age=0, must-revalidate') && htaccess.includes('immutable'), '.htaccess must set revalidation for unhashed assets and immutable caching for hashed assets');
	assert(existsSync(resolve(out, 'vesk', 'runtime', 'bootstrap.php')), 'bootstrap missing');
	assert(existsSync(resolve(out, 'vesk', 'manifest.php')), 'manifest.php missing');
	assert(existsSync(resolve(out, 'vesk', 'routes.php')), 'routes.php missing');
	assert(existsSync(resolve(out, 'vesk', 'prerendered.php')), 'prerendered.php missing');
	assert(existsSync(resolve(out, 'vesk', 'compatibility.json')), 'compatibility.json missing');
	assert(existsSync(resolve(out, 'vesk', 'deploy-report.json')), 'deploy report missing');
	assert(existsSync(resolve(out, 'public', 'assets', 'client.js')), 'public asset missing');
	assert(existsSync(resolve(out, 'public', '_vesk', 'runtime.js')), 'stable runtime alias missing');
	assert(readFileSync(resolve(out, 'public', '_vesk', 'runtime.js'), 'utf-8') === 'console.log("client");', 'runtime alias not copied from hashed client');
	assert(readFileSync(resolve(out, 'public', 'ssr-data.js'), 'utf-8').startsWith('// no ssr data'), 'ssr-data fallback missing');
	assert(existsSync(resolve(out, 'vesk', 'prerendered', 'index.html')), 'prerendered html missing');
	assert(existsSync(resolve(out, 'vesk', 'node-api-reference', 'hello.js')), 'node api reference missing');
	assert(existsSync(resolve(out, 'vesk', 'api', 'hello.php')), 'compiled php api handler missing');
	assert(existsSync(resolve(out, 'vesk', 'runtime', 'php-api.php')), 'php api runtime missing');
	assert(existsSync(resolve(out, '.env.example')), '.env.example missing');
	const envExample = readFileSync(resolve(out, '.env.example'), 'utf-8');
	assert(envExample.includes('DATABASE_URL=mysql://'), '.env.example must use canonical DATABASE_URL');
	assert(envExample.includes('DB_DRIVER=mysql'), '.env.example must expose DB_DRIVER');
	assert(envExample.includes('Legacy database aliases'), '.env.example must label legacy aliases');

	const handler = readFileSync(resolve(out, 'vesk', 'api', 'hello.php'), 'utf-8');
	assert(handler.includes("'handle' =>"), 'php handler has no handle closure');
	assert(handler.includes("'GET' =>"), 'php handler has no GET method');
	assert(handler.includes('VeskResponse'), 'php handler does not reference runtime');

	const bootstrap = readFileSync(resolve(out, 'vesk', 'runtime', 'bootstrap.php'), 'utf-8');
	assert(bootstrap.includes('vesk_handle_request'), 'bootstrap function missing');
	assert(bootstrap.includes('/__vesk/health'), 'health path missing');
	assert(bootstrap.includes("'method' => $method"), 'request context missing');
	assert(bootstrap.includes("'query' => $_GET"), 'query parsing missing');
	assert(bootstrap.includes('501'), '501 unsupported path missing');
	assert(bootstrap.includes('previousRouteInfo = $outer->previousRouteInfo'), 'API handlers do not inherit previousRouteInfo');
	assert(bootstrap.includes('vesk-ssr-error:Internal%20Server%20Error'), 'error boundary missing sanitized SSR error marker');

	const probe = resolve(root, 'db-probe.php');
	writeFileSync(probe, `<?php
require $argv[1] . '/vesk/runtime/bootstrap.php';
$cfg = ['_root' => $argv[1]];
putenv('DB_DRIVER=postgres');
$pg = vesk_database_dsn('postgres://ada:secret@db.example.com:5433/app?sslmode=require', $cfg);
putenv('DB_DRIVER=');
putenv('DATABASE_URL=sqlite:storage/canonical.sqlite');
$dsn = vesk_database_dsn((string)getenv('DATABASE_URL'), $cfg);
$pdo = vesk_db($cfg);
$pdo->exec('CREATE TABLE canonical (id INTEGER PRIMARY KEY, name TEXT)');
$pdo->exec("INSERT INTO canonical (name) VALUES ('ok')");
echo $pg . '|' . $dsn . '|' . $pdo->query('SELECT name FROM canonical')->fetchColumn();
`, 'utf-8');
	const database = resolve(out, 'storage', 'canonical.sqlite');
	const probeOut = execFileSync('php', [probe, out], { encoding: 'utf-8' });
	assert(probeOut === `pgsql:host=db.example.com;port=5433;dbname=app;sslmode=require|sqlite:${database}|ok`, `native PHP DB env mismatch: ${probeOut}`);
	assert(existsSync(database), 'relative SQLite DATABASE_URL must resolve under the app root');

	const front = readFileSync(resolve(out, 'index.php'), 'utf-8');
	assert(front.includes('vesk/runtime/bootstrap.php'), 'front controller not wired');
	assert(front.includes('vesk_handle_request(__DIR__)'), 'front controller not wired');

	const report = JSON.parse(readFileSync(resolve(out, 'vesk', 'deploy-report.json'), 'utf-8')) as { target: string; supported: Record<string, boolean>; apiRoutes: { nodeApiReference: boolean }[] };
	assert(report.target === 'php', 'report target wrong');
	assert(report.supported.staticPages === true, 'static pages support missing');
	assert(report.supported.phpApiHandlers === true, 'php api support missing');
	assert(report.supported.ssrNode === false, 'ssr should be unsupported');
	assert(report.apiRoutes[0].nodeApiReference === true, 'api reference flag missing');
	rmSync(root, { recursive: true, force: true });
});

it('compiles each api route file once when flat nodes still carry children', async () => {
	const { root, buildOut, appDir, publicDir } = setupBuildOut();
	const out = resolve(root, 'dist-php-nested');
	const newsDir = resolve(appDir, 'api', 'news');
	mkdirSync(resolve(newsDir, '[slug]'), { recursive: true });
	const routeSrc = [
		"import { VeskResponse } from '@vesk/runtime/server';",
		"export async function GET() { return VeskResponse.json({ ok: true }); }",
		'',
	].join('\n');
	writeFileSync(resolve(newsDir, 'route.ts'), routeSrc, 'utf-8');
	writeFileSync(resolve(newsDir, '[slug]', 'route.ts'), routeSrc, 'utf-8');
	const slugNode = { path: ':slug', fullPath: '/news/:slug', isDynamic: true, isCatchAll: false, filePath: resolve(newsDir, '[slug]', 'route.ts'), children: [] };
	// build() collects a FLAT list of route nodes that still carry their
	// original `.children`. Walking it as a tree visited the nested node twice
	// (once under /news, once top-level) and the PHP compiler rejected the
	// valid app with a duplicate-handler-name error.
	await emitPhpTarget(buildOut, makeManifest(), { outDir: out, appDir, publicDir, target: 'php', basePath: '/' }, [], [
		{ path: 'news', fullPath: '/news', isDynamic: false, isCatchAll: false, filePath: resolve(newsDir, 'route.ts'), children: [slugNode] },
		slugNode,
	]);
	assert(existsSync(resolve(out, 'vesk', 'api', 'news.php')), 'news handler missing');
	assert(existsSync(resolve(out, 'vesk', 'api', 'news__slug.php')), 'nested slug handler missing');
	rmSync(root, { recursive: true, force: true });
});

it('generated PHP router matches static, dynamic and catch-all routes without regex', async () => {
	let phpAvailable = true;
	try { execFileSync('php', ['-v'], { stdio: 'ignore' }); } catch { phpAvailable = false; }
	if (!phpAvailable) { console.log('    (skipped: php binary not available)'); return; }

	const { root, buildOut, appDir, publicDir } = setupBuildOut();
	const out = resolve(root, 'dist-php-router');
	const manifest = makeManifest();
	manifest.routes.push(
		{ type: 'api', path: '/api/users/:id', pattern: '/api/users/:id', function: '/server/api/users.js', method: 'GET' },
		{ type: 'api', path: '/api/files/*rest', pattern: '/api/files/*rest', function: '/server/api/files.js', method: 'GET' },
	);
	await emitPhpTarget(buildOut, manifest, { outDir: out, appDir, publicDir, target: 'php', basePath: '/' }, [], []);

	const probe = resolve(out, 'router-probe.php');
	writeFileSync(probe, [
		'<?php',
		"require __DIR__ . '/vesk/runtime/bootstrap.php';",
		"$routes = require __DIR__ . '/vesk/manifest.php';",
		'$cases = json_decode($argv[1], true);',
		'$out = [];',
		'foreach ($cases as $path) {',
		'  $hit = null;',
		'  foreach ($routes as $r) {',
		'    $m = vesk_match_route($r, $path);',
		"    if ($m !== null) { $hit = ['path' => $r['path'], 'params' => $m]; break; }",
		'  }',
		'  $out[$path] = $hit;',
		'}',
		'echo json_encode($out);',
		'',
	].join('\n'), 'utf-8');

	const paths = ['/api/hello', '/api/users/42', '/api/users/42/extra', '/api/files/a/b/c.txt'];
	const raw = execFileSync('php', [probe, JSON.stringify(paths)], { encoding: 'utf-8' });
	const result = JSON.parse(raw) as Record<string, { path: string; params: Record<string, string> } | null>;
	assert(result['/api/hello']?.path === '/api/hello', 'static api route did not match');
	assert(result['/api/users/42']?.params.id === '42', 'dynamic :id route did not capture its param');
	assert(result['/api/users/42/extra'] === null, 'an extra segment must not match a :param route');
	assert(result['/api/files/a/b/c.txt']?.params.rest === 'a/b/c.txt', 'catch-all *rest did not capture the tail');
	rmSync(root, { recursive: true, force: true });
});

it('bundles JS-only Node sidecar handlers into the PHP deployment', async () => {
	const { root, buildOut, appDir, publicDir } = setupBuildOut();
	const dep = resolve(root, 'node_modules', 'fake-qr');
	mkdirSync(dep, { recursive: true });
	writeFileSync(resolve(dep, 'package.json'), JSON.stringify({ name: 'fake-qr', version: '1.0.0', type: 'module', main: 'index.js' }), 'utf-8');
	writeFileSync(resolve(dep, 'index.js'), 'export function svg() { return "FAKE_QR_BUNDLED"; }\n', 'utf-8');
	mkdirSync(resolve(appDir, 'api', 'qr'), { recursive: true });
	const routeSource = "import { svg } from 'fake-qr';\nexport function GET() { return new Response(svg(), { headers: { 'content-type': 'image/svg+xml' } }); }\n";
	writeFileSync(resolve(appDir, 'api', 'qr', 'route.ts'), routeSource, 'utf-8');
	writeFileSync(resolve(buildOut, 'server', 'api', 'qr.js'), routeSource, 'utf-8');

	const out = resolve(root, 'dist-php-sidecar');
	const manifest = makeManifest();
	manifest.routes.push({ type: 'api', path: '/api/qr', pattern: '/api/qr', function: '/server/api/qr.js', method: 'GET' });
	await emitPhpTarget(buildOut, manifest, { outDir: out, appDir, publicDir, target: 'php', basePath: '/' }, [
		{ path: '/', html: resolve(buildOut, 'prerendered', 'index.html'), static: false },
	], [
		{ path: 'hello', fullPath: '/hello', isDynamic: false, isCatchAll: false, filePath: resolve(appDir, 'api', 'hello', 'route.ts'), children: [] },
		{ path: 'qr', fullPath: '/qr', isDynamic: false, isCatchAll: false, filePath: resolve(appDir, 'api', 'qr', 'route.ts'), children: [] },
	]);

	assert(existsSync(resolve(out, 'vesk', 'api', 'qr.php')), 'sidecar php handler missing');
	const bundled = readFileSync(resolve(out, 'vesk', 'node-api-reference', 'qr.js'), 'utf-8');
	assert(bundled.includes('FAKE_QR_BUNDLED'), 'sidecar dependency was not bundled');
	assert(!/from\s+["']fake-qr["']/.test(bundled), 'sidecar still imports the missing package');
	rmSync(root, { recursive: true, force: true });
});

it('writes plugin PHP files, extensions and import maps for --target php', async () => {
	const { root, buildOut, appDir, publicDir } = setupBuildOut();
	mkdirSync(resolve(appDir, 'api', 'orm'), { recursive: true });
	writeFileSync(resolve(appDir, 'api', 'orm', 'route.ts'), [
		"import { VeskResponse } from '@vesk/runtime/server';",
		"import { ping } from 'fake-orm';",
		'export function GET() { return VeskResponse.json({ ok: ping() }); }',
	].join('\n'), 'utf-8');

	const out = resolve(root, 'dist-php-plugin');
	const manifest = makeManifest();
	manifest.routes.push({ type: 'api', path: '/api/orm', pattern: '/api/orm', function: '/server/api/orm.js', method: 'GET' });
	await emitPhpTarget(buildOut, manifest, {
		outDir: out,
		appDir,
		publicDir,
		target: 'php',
		basePath: '/',
		phpRuntime: {
			modules: { 'fake-orm': { named: { ping: '\\FakeOrm\\ping' } } },
			files: { 'vesk/fake/runtime.php': "<?php namespace FakeOrm; function ping() { return 'pong'; }\n" },
			extensions: ['vesk/fake/runtime.php'],
		},
	}, [
		{ path: '/', html: resolve(buildOut, 'prerendered', 'index.html'), static: false },
	], [
		{ path: 'hello', fullPath: '/hello', isDynamic: false, isCatchAll: false, filePath: resolve(appDir, 'api', 'hello', 'route.ts'), children: [] },
		{ path: 'orm', fullPath: '/orm', isDynamic: false, isCatchAll: false, filePath: resolve(appDir, 'api', 'orm', 'route.ts'), children: [] },
	]);

	assert(existsSync(resolve(out, 'vesk', 'fake', 'runtime.php')), 'plugin file missing');
	const handler = readFileSync(resolve(out, 'vesk', 'api', 'orm.php'), 'utf-8');
	assert(handler.includes('\\FakeOrm\\ping'), 'plugin bare import was not mapped');
	const config = readFileSync(resolve(out, 'vesk', 'config.php'), 'utf-8');
	assert(config.includes("'extensions' =>"), 'extensions config missing');
	assert(config.includes('vesk/fake/runtime.php'), 'extension path missing');
	const front = readFileSync(resolve(out, 'index.php'), 'utf-8');
	assert(front.includes("['extensions']"), 'front controller does not load extensions');
	assert(front.includes('require_once $__veskFile'), 'extension not required');
	rmSync(root, { recursive: true, force: true });
});

it('applies plugin PHP modules, files and extensions during build --target php', async () => {
	const root = mkdtempSync(join(tmpdir(), 'vesk-php-plugin-build-'));
	const appDir = resolve(root, 'app');
	const out = resolve(root, 'dist-php-build');
	const pluginDir = resolve(root, 'node_modules', 'fake-php');
	mkdirSync(pluginDir, { recursive: true });
	writeFileSync(resolve(pluginDir, 'package.json'), JSON.stringify({ name: 'fake-php', version: '1.0.0', main: 'index.js' }), 'utf-8');
	writeFileSync(resolve(pluginDir, 'index.js'), 'export default {};\n', 'utf-8');
	mkdirSync(resolve(appDir, 'api', 'orm'), { recursive: true });
	writeFileSync(resolve(appDir, 'page.vsk'), 'component Home() {\n  <h1>Home</h1>\n}\n', 'utf-8');
	writeFileSync(resolve(appDir, 'api', 'orm', 'route.ts'), [
		"import { VeskResponse } from '@vesk/runtime/server';",
		"import { ping } from 'fake-orm';",
		'export function GET() { return VeskResponse.json({ ok: ping() }); }',
	].join('\n'), 'utf-8');

	await build(appDir, {
		outDir: out,
		target: 'php',
		plugins: [{
			name: 'fake-php',
			php: {
				modules: { 'fake-orm': { named: { ping: '\\FakeOrm\\ping' } } },
				files: { 'vesk/fake/runtime.php': "<?php namespace FakeOrm; function ping() { return 'pong'; }\n" },
				extensions: ['vesk/fake/runtime.php'],
			},
		}],
	});

	const phpOut = resolve(out, 'dist-php');
	assert(existsSync(resolve(phpOut, 'vesk', 'fake', 'runtime.php')), 'build did not copy the plugin PHP file');
	const handler = readFileSync(resolve(phpOut, 'vesk', 'api', 'orm.php'), 'utf-8');
	assert(handler.includes('\\FakeOrm\\ping'), 'build did not apply the plugin PHP module map');
	const config = readFileSync(resolve(phpOut, 'vesk', 'config.php'), 'utf-8');
	assert(config.includes('vesk/fake/runtime.php'), 'build did not record the plugin PHP extension');
	rmSync(root, { recursive: true, force: true });
});

it('writes basePath-aware PHP config', async () => {
	const { root, buildOut, appDir, publicDir } = setupBuildOut();
	const out = resolve(root, 'dist-php-base');
	await emitPhpTarget(buildOut, makeManifest(), { outDir: out, appDir, publicDir, target: 'php', basePath: '/vesk' }, [
		{ path: '/', html: resolve(buildOut, 'prerendered', 'index.html'), static: false },
	]);
	const config = readFileSync(resolve(out, 'vesk', 'config.php'), 'utf-8');
	assert(config.includes("'basePath' => '/vesk'"), 'basePath not written');
	rmSync(root, { recursive: true, force: true });
});

await Promise.all(pending);
console.log(`\n=== Results: ${passed} passed, ${failed} failed ===`);
if (failed > 0) process.exit(1);
