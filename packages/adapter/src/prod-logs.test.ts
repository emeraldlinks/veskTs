import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
import type { Server } from 'node:http';
import { startProdServer } from '@vesk/adapter/src/prod-server';
import {
	createProdLogger,
	formatProdRequestLog,
	resolveProdLogSettings,
} from '@vesk/adapter/src/prod-logs';

let passed = 0;
let failed = 0;

function it(name: string, fn: () => void | Promise<void>) {
	return Promise.resolve()
		.then(fn)
		.then(() => { passed++; console.log(`  ✓ ${name}`); })
		.catch((e: unknown) => { failed++; console.log(`  ✗ ${name}\n    ${(e as Error).message}`); });
}

function assert(cond: unknown, msg: string): void {
	if (!cond) throw new Error(msg);
}

function eq(actual: unknown, expected: unknown, msg: string): void {
	if (actual !== expected) {
		throw new Error(`${msg}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
	}
}

async function helperTests(): Promise<void> {
	console.log('\n=== log settings ===');

	await it('defaults to every log category including request logs', () => {
		const settings = resolveProdLogSettings(undefined);
		eq(Object.values(settings).every(Boolean), true, 'all enabled');
	});

	await it('false disables every production log category', () => {
		const settings = resolveProdLogSettings(false);
		eq(Object.values(settings).some(Boolean), false, 'all disabled');
	});

	await it('true enables every category including request logs', () => {
		const settings = resolveProdLogSettings(true);
		eq(Object.values(settings).every(Boolean), true, 'all enabled');
	});

	await it('an object merges over the defaults', () => {
		const settings = resolveProdLogSettings({ info: false, requests: true });
		eq(settings.info, false, 'info override');
		eq(settings.error, true, 'error default kept');
		eq(settings.requests, true, 'requests enabled');
	});

	await it('an explicit server override wins over config', () => {
		const settings = resolveProdLogSettings({ requests: true }, false);
		eq(settings.requests, false, 'override');
	});

	await it('request logs have a stable one-line shape', () => {
		eq(formatProdRequestLog('GET', '/healthz', 200, 4), 'vesk: GET /healthz 200 4ms', 'format');
	});

	console.log('\n=== logger sink ===');

	await it('routes info/warn/error to stderr and requests to stdout', () => {
		const out: string[] = [];
		const err: string[] = [];
		const log = createProdLogger(resolveProdLogSettings(true), {
			log: (...args) => out.push(args.join(' ')),
			error: (...args) => err.push(args.join(' ')),
		});
		log.info('started', 1);
		log.warn('careful');
		log.error('broken');
		log.request('POST', '/api/x', 201, 8);
		eq(err.join('\n'), 'vesk: started 1\nvesk warn: careful\nvesk error: broken', 'stderr');
		eq(out.join('\n'), 'vesk: POST /api/x 201 8ms', 'stdout');
	});

	await it('disabled settings write nothing', () => {
		const out: string[] = [];
		const err: string[] = [];
		const log = createProdLogger(resolveProdLogSettings(false), {
			log: (...args) => out.push(args.join(' ')),
			error: (...args) => err.push(args.join(' ')),
		});
		log.info('no');
		log.warn('no');
		log.error('no');
		log.request('GET', '/', 200, 1);
		eq(out.length, 0, 'stdout');
		eq(err.length, 0, 'stderr');
	});
}

let server: Server | null = null;
let port = 3180;

function writeFixture(logs?: unknown): { root: string; outDir: string } {
	const root = mkdtempSync(resolve(tmpdir(), 'vesk-prod-logs-'));
	const outDir = resolve(root, 'build');
	mkdirSync(resolve(outDir, 'static', 'public'), { recursive: true });
	writeFileSync(resolve(outDir, 'config.json'), JSON.stringify({
		version: 1,
		middleware: false,
		routes: [],
		static: { prefix: '/_vesk/static', dir: 'static' },
	}, null, 2));
	if (logs !== undefined) {
		writeFileSync(resolve(root, 'vesk.config.js'), `export default ${JSON.stringify({ logs })};\n`);
	}
	return { root, outDir };
}

async function runFixture(logs: unknown): Promise<string[]> {
	const { root, outDir } = writeFixture(logs);
	const lines: string[] = [];
	const originalLog = console.log;
	const originalError = console.error;
	console.log = (...args: unknown[]) => { lines.push(args.join(' ')); };
	console.error = (...args: unknown[]) => { lines.push(args.join(' ')); };
	const actualPort = port++;
	try {
		server = await startProdServer(outDir, { port: actualPort });
		await new Promise((r) => setTimeout(r, 80));
		await fetch(`http://127.0.0.1:${actualPort}/healthz`);
		await new Promise((r) => setTimeout(r, 30));
	} finally {
		console.log = originalLog;
		console.error = originalError;
		if (server) {
			await new Promise<void>((r) => { server!.close(() => r()); });
			server = null;
		}
		rmSync(root, { recursive: true, force: true });
	}
	return lines;
}

async function liveTests(): Promise<void> {
	console.log('\n=== production server ===');

	await it('default config emits startup and request access logs', async () => {
		const lines = await runFixture(undefined);
		assert(lines.some((line) => line.includes('production server at')), 'startup log');
		assert(lines.some((line) => /^vesk: GET \/healthz 200 \d+ms$/.test(line)), 'access log');
	});

	await it('logs: true emits startup and request access logs', async () => {
		const lines = await runFixture(true);
		assert(lines.some((line) => line.includes('production server at')), 'startup log');
		assert(lines.some((line) => /^vesk: GET \/healthz 200 \d+ms$/.test(line)), 'access log');
	});

	await it('logs.requests: false disables access logs only', async () => {
		const lines = await runFixture({ requests: false });
		assert(lines.some((line) => line.includes('production server at')), 'startup log');
		assert(!lines.some((line) => line.includes('GET /healthz')), 'no access log');
	});

	await it('logs: false silences startup and access logs', async () => {
		const lines = await runFixture(false);
		assert(!lines.some((line) => line.includes('vesk:')), 'no Vesk output');
	});

	await it('logs.info: false keeps request logs without startup chatter', async () => {
		const lines = await runFixture({ info: false, requests: true });
		assert(lines.some((line) => /^vesk: GET \/healthz 200 \d+ms$/.test(line)), 'access log');
		assert(!lines.some((line) => line.includes('production server at')), 'no startup log');
	});
}

async function prerenderCacheTests(): Promise<void> {
	console.log('\n=== prerender cache ===');
	let server: Server | null = null;
	const root = mkdtempSync(resolve(tmpdir(), 'vesk-prod-prerender-cache-'));
	const outDir = resolve(root, 'build');
	mkdirSync(resolve(outDir, 'prerendered'), { recursive: true });
	mkdirSync(resolve(outDir, 'static', 'public'), { recursive: true });
	const html = '<!doctype html><html><body><main id="root">cached-static</main></body></html>';
	writeFileSync(resolve(outDir, 'prerendered', 'about.html'), html);
	writeFileSync(resolve(outDir, 'config.json'), JSON.stringify({
		version: 1,
		middleware: false,
		routes: [{ path: '/about', type: 'ssr', function: 'server/functions/about.js', middleware: false }],
		prerendered: [{ path: '/about', file: 'prerendered/about.html' }],
		static: { prefix: '/_vesk/static', dir: 'static' },
	}, null, 2));
	const actualPort = port++;
	try {
		server = await startProdServer(outDir, { port: actualPort, logs: false });
		await it('cached prerender is returned with exact build bytes', async () => {
			const first = await fetch(`http://127.0.0.1:${actualPort}/about`);
			const firstText = await first.text();
			eq(first.status, 200, 'first static status');
			eq(firstText, html, 'exact static HTML');
			writeFileSync(resolve(outDir, 'prerendered', 'about.html'), '<!doctype html><body>changed-on-disk</body>');
			const second = await fetch(`http://127.0.0.1:${actualPort}/about`);
			const secondText = await second.text();
			eq(second.status, 200, 'second static status');
			eq(secondText, html, 'startup cache preserved build bytes');
		});
	} finally {
		if (server) await new Promise<void>((resolveClose) => server!.close(() => resolveClose()));
		rmSync(root, { recursive: true, force: true });
	}
}

async function main(): Promise<void> {
	await helperTests();
	await liveTests();
	await prerenderCacheTests();
	console.log(`\n=== Results: ${passed} passed, ${failed} failed, ${passed + failed} total ===\n`);
	process.exit(failed > 0 ? 1 : 0);
}

void main();
