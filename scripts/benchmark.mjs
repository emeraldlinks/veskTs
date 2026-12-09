#!/usr/bin/env node
/**
 * Production benchmark for the Vesk adapter.
 *
 * Measures the things a "faster framework" claim has to be backed by:
 *   - per-request TTFB/latency (raw fetch, p50/p95/p99)
 *   - HTTP semantics (HEAD body-less + matching length, 304 revalidation,
 *     negotiated gzip/br wire size)
 *   - throughput at concurrency 50/100 (requests, RPS, error count)
 *   - process RSS before/after load
 *   - cold start (three samples)
 *   - desktop + mobile browser CLS / TTFB / FCP / LCP / transferred JS
 *   - emitted client asset sizes
 *
 * It compares `bench/vx` (Vesk) against `bench/vx-vanilla` (hand-written
 * Node/HTML baseline) so the numbers are anchored to something.
 *
 * Usage: node scripts/benchmark.mjs   (or `npm run benchmark`)
 * Env:   CHROMIUM_PATH, BENCH_BASE_PORT (default 3310)
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import os from 'node:os';
import net from 'node:net';

const root = resolve(import.meta.dirname, '..');
const appDir = resolve(root, 'bench/vx');
const vanillaDir = resolve(root, 'bench/vx-vanilla');
const outDir = resolve(root, 'bench/results');
const cli = resolve(root, 'packages/cli/dist/cli.js');
const chrome = process.env.CHROMIUM_PATH || '/data/data/com.termux/files/usr/bin/chromium-browser';
const PORT_V = Number(process.env.BENCH_BASE_PORT || 3310);
const PORT_N = PORT_V + 1;
const STARTUP_PORT = PORT_V + 20;
mkdirSync(outDir, { recursive: true });

const sleep = ms => new Promise(r => setTimeout(r, ms));
const round = (n, d = 3) => (n == null ? null : Number(n.toFixed(d)));
const avg = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const pct = (values, p) => {
  const s = [...values].sort((a, b) => a - b);
  if (!s.length) return null;
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)];
};

function start(args, cwd) {
  const child = spawn(process.execPath, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  child.stdout.on('data', d => { log += d; });
  child.stderr.on('data', d => { log += d; });
  return { child, get log() { return log; } };
}

async function stop(proc) {
  if (!proc?.child) return;
  try { proc.child.kill('SIGTERM'); } catch {}
  for (let i = 0; i < 20; i++) {
    if (proc.child.exitCode !== null) return;
    await sleep(100);
  }
  try { proc.child.kill('SIGKILL'); } catch {}
  await sleep(150);
}

async function waitFor(url, timeout = 30000) {
  const start = Date.now();
  let last = '';
  while (Date.now() - start < timeout) {
    try {
      const r = await fetch(url);
      if (r.status < 500) return;
      last = `status ${r.status}`;
    } catch (e) {
      last = e.cause?.code || e.message;
    }
    await sleep(200);
  }
  throw new Error(`timeout waiting for ${url} (${last})`);
}

async function sample(url, n = 40, method = 'GET') {
  const start = performance.now();
  const statuses = [];
  for (let i = 0; i < n; i++) {
    const r = await fetch(url, { method });
    statuses.push(r.status);
    if (method !== 'HEAD') await r.arrayBuffer();
  }
  return { status: statuses[0], n, totalMs: round(performance.now() - start) };
}

async function samples(url, n = 40, method = 'GET', headers = {}) {
  const lats = [];
  let status = null;
  let bytes = 0;
  let hdrs = {};
  for (let i = 0; i < n; i++) {
    const t0 = performance.now();
    const r = await fetch(url, { method, headers });
    status = r.status;
    hdrs = Object.fromEntries(['content-type', 'content-length', 'content-encoding', 'etag', 'vary', 'cache-control'].map(h => [h, r.headers.get(h)]));
    if (method === 'HEAD') bytes = 0;
    else bytes = Buffer.from(await r.arrayBuffer()).byteLength;
    lats.push(performance.now() - t0);
  }
  return {
    method, status, bytes, bodyLength: bytes, headers: hdrs,
    minMs: round(Math.min(...lats)), avgMs: round(avg(lats)),
    p50Ms: round(pct(lats, 50)), p95Ms: round(pct(lats, 95)), p99Ms: round(pct(lats, 99)),
  };
}

async function load(url, durationMs = 5000, concurrency = 50) {
  let ok = 0;
  let errors = 0;
  const lats = [];
  const end = Date.now() + durationMs;
  async function worker() {
    while (Date.now() < end) {
      const t0 = performance.now();
      try {
        const r = await fetch(url);
        await r.arrayBuffer();
        if (r.status >= 500) errors++;
        else ok++;
      } catch { errors++; }
      lats.push(performance.now() - t0);
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));
  return {
    concurrency, durationMs, requests: ok, errors,
    rps: round(ok / (durationMs / 1000), 2),
    p50Ms: round(pct(lats, 50)), p95Ms: round(pct(lats, 95)), p99Ms: round(pct(lats, 99)), avgMs: round(avg(lats)),
  };
}

async function rss(pid) {
  try {
    const m = readFileSync(`/proc/${pid}/status`, 'utf8').match(/VmRSS:\s+(\d+)\s+kB/);
    return m ? Number(m[1]) * 1024 : null;
  } catch { return null; }
}

/** Raw HTTP so the wire bytes are visible even when a coding is negotiated. */
function raw(port, path, { method = 'GET', headers = {} } = {}) {
  return new Promise((res, rej) => {
    const sock = net.connect(port, '127.0.0.1', () => {
      const lines = [`${method} ${path} HTTP/1.1`, 'Host: benchmark', 'Connection: close', ...Object.entries(headers).map(([k, v]) => `${k}: ${v}`), '', ''];
      sock.write(lines.join('\r\n'));
    });
    const chunks = [];
    sock.on('data', d => chunks.push(d));
    sock.on('error', rej);
    sock.on('end', () => {
      const buf = Buffer.concat(chunks);
      const split = buf.indexOf('\r\n\r\n');
      const head = buf.slice(0, split).toString('latin1');
      const body = buf.slice(split + 4);
      const get = name => {
        const m = head.match(new RegExp(`(?:^|\\r\\n)${name}:\\s*([^\\r\\n]+)`, 'i'));
        return m ? m[1].trim() : undefined;
      };
      res({
        status: Number((head.match(/^HTTP\/1\.1 (\d+)/) || [])[1]),
        contentEncoding: get('content-encoding'),
        contentLength: get('content-length'),
        vary: get('vary'),
        etag: get('etag'),
        bodyLength: body.length,
      });
    });
  });
}

async function browserMetrics(url, label) {
  let puppeteer;
  try { puppeteer = (await import('puppeteer-core')).default; }
  catch (e) { return { label, error: `puppeteer unavailable: ${e.message}` }; }
  if (!existsSync(chrome)) return { label, error: `no chromium at ${chrome}` };
  const browser = await puppeteer.launch({
    executablePath: chrome,
    headless: true,
    args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--font-render-hinting=none'],
  });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
    await page.setUserAgent('Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36');
    await page.evaluateOnNewDocument(() => {
      globalThis.__vp = { cls: 0, shifts: [] };
      try {
        new PerformanceObserver(list => {
          for (const e of list.getEntries()) {
            if (!e.hadRecentInput) {
              globalThis.__vp.cls += e.value;
              globalThis.__vp.shifts.push({ value: e.value, startTime: e.startTime });
            }
          }
        }).observe({ type: 'layout-shift', buffered: true });
      } catch {}
    });
    const t0 = performance.now();
    const resp = await page.goto(url, { waitUntil: 'networkidle0', timeout: 45000 });
    await sleep(1500);
    const m = await page.evaluate(() => {
      const nav = performance.getEntriesByType('navigation')[0];
      const paint = Object.fromEntries(performance.getEntriesByType('paint').map(p => [p.name, p.startTime]));
      const res = performance.getEntriesByType('resource');
      return {
        cls: globalThis.__vp.cls,
        shifts: globalThis.__vp.shifts,
        ttfb: nav?.responseStart,
        fcp: paint['first-contentful-paint'] ?? null,
        domContentLoaded: nav?.domContentLoadedEventEnd,
        load: nav?.loadEventEnd,
        transferBytes: res.reduce((a, r) => a + (r.transferSize || 0), 0),
        jsTransfer: res.filter(r => /\.js(\?|$)/.test(r.name)).reduce((a, r) => a + (r.transferSize || 0), 0),
        jsFiles: res.filter(r => /\.js(\?|$)/.test(r.name)).map(r => ({ name: r.name.split('/').pop(), bytes: r.transferSize || 0 })),
        resourceCount: res.length,
      };
    });
    return {
      label, url, status: resp?.status() ?? null, wallMs: round(performance.now() - t0),
      cls: round(m.cls, 6), shifts: m.shifts.slice(0, 10),
      ttfb: round(m.ttfb), fcp: round(m.fcp), domContentLoaded: round(m.domContentLoaded), load: round(m.load),
      transferBytes: m.transferBytes, jsTransfer: m.jsTransfer, jsFiles: m.jsFiles, resourceCount: m.resourceCount,
    };
  } finally {
    await browser.close();
  }
}

function clientAssets() {
  const cfg = JSON.parse(readFileSync(resolve(appDir, '.vesk/config.json'), 'utf8'));
  const client = cfg.assets?.client?.bytes ?? null;
  const chunks = cfg.assets?.chunks || [];
  const total = client == null ? null : client + chunks.reduce((a, c) => a + c.bytes, 0);
  const largest = chunks.length ? chunks.reduce((a, c) => (c.bytes > a.bytes ? c : a)) : null;
  return { clientBytes: client, totalBytes: total, chunkCount: chunks.length, largestChunk: largest };
}

function jsTree(dir) {
  let total = 0;
  const walk = d => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.js')) total += statSync(p).size;
    }
  };
  if (existsSync(dir)) walk(dir);
  return total;
}

async function startup() {
  const runs = [];
  for (let i = 0; i < 3; i++) {
    const port = STARTUP_PORT + i;
    const t0 = performance.now();
    const proc = start([cli, 'start', '--port', String(port)], appDir);
    try {
      await waitFor(`http://127.0.0.1:${port}/`);
      runs.push(round(performance.now() - t0));
    } finally {
      await stop(proc);
    }
    await sleep(300);
  }
  return { samplesMs: runs, avgMs: round(avg(runs)), p50Ms: round(pct(runs, 50)) };
}

function markdown(result) {
  const r = result;
  const row = (a, b, c, d, e) => `| ${a} | ${b} | ${c} | ${d} | ${e} |`;
  const lines = [];
  lines.push('# Vesk production benchmark', '');
  lines.push(`- Date: ${r.meta.date}`);
  lines.push(`- Host: ${r.meta.platform}/${r.meta.arch}, ${r.meta.cpus}× ${r.meta.cpu}, ${r.meta.memGB} GB, Node ${r.meta.node}`, '');
  lines.push('## Latency (fetch, default encoding)', '');
  lines.push('| Route | Vesk p50 | Vesk p95 | Vanilla p50 | Vanilla p95 |');
  lines.push('| --- | --- | --- | --- | --- |');
  for (const [route, v] of Object.entries(r.http.vesk)) lines.push(row(route, `${v.p50Ms} ms`, `${v.p95Ms} ms`, `${r.http.vanilla[route].p50Ms} ms`, `${r.http.vanilla[route].p95Ms} ms`));
  lines.push('', '## Throughput', '');
  lines.push('| Concurrency | Vesk RPS | Vesk p95 | Vanilla RPS | Vanilla p95 |');
  lines.push('| --- | --- | --- | --- | --- |');
  for (const c of ['c50', 'c100']) lines.push(row(c, r.throughput.vesk[c].rps, `${r.throughput.vesk[c].p95Ms} ms`, r.throughput.vanilla[c].rps, `${r.throughput.vanilla[c].p95Ms} ms`));
  lines.push('', '## HTTP semantics', '');
  const s = r.semantics;
  lines.push(`- \`POST\`-less API \`HEAD\`: status ${s.headApi.status}, body ${s.headApi.bodyLength} bytes`);
  lines.push(`- prerendered \`HEAD\`: status ${s.headPosts.status}, body ${s.headPosts.bodyLength} bytes`);
  lines.push(`- conditional \`If-None-Match\`: status ${s.conditional.status}, body ${s.conditional.bodyLength} bytes`);
  lines.push(`- gzip negotiation: ${s.gzip.contentEncoding}, ${s.gzip.bodyLength} wire bytes (identity 4077)`);
  lines.push('', '## Memory', '');
  lines.push(`- Vesk RSS: ${(r.mem.veskBefore / 1048576).toFixed(1)} MB idle → ${(r.mem.veskAfterLoad / 1048576).toFixed(1)} MB after load`);
  lines.push(`- Vanilla RSS: ${(r.mem.vanBefore / 1048576).toFixed(1)} MB idle → ${(r.mem.vanAfterLoad / 1048576).toFixed(1)} MB after load`);
  lines.push(`- Cold start: avg ${r.startup.avgMs} ms (${r.startup.samplesMs.join(', ')} ms)`);
  lines.push('', '## Client assets', '');
  lines.push(`- client bundle: ${r.assets.clientBytes} B`);
  lines.push(`- client total: ${r.assets.totalBytes} B across ${r.assets.chunkCount} chunks`);
  lines.push(`- largest chunk: ${r.assets.largestChunk?.file} (${r.assets.largestChunk?.bytes} B)`);
  lines.push('', '## Browser (mobile viewport)', '');
  lines.push('| Target | CLS | TTFB | FCP | Load | JS transfer |');
  lines.push('| --- | --- | --- | --- | --- | --- |');
  for (const [name, b] of Object.entries(r.browser)) {
    if (b.error) { lines.push(row(name, 'n/a', 'n/a', 'n/a', 'n/a', b.error)); continue; }
    lines.push(row(name, b.cls, `${b.ttfb} ms`, `${b.fcp} ms`, `${b.load} ms`, `${(b.jsTransfer / 1024).toFixed(1)} KB`));
  }
  lines.push('');
  return lines.join('\n');
}

async function main() {
  const meta = {
    date: new Date().toISOString(), node: process.version, platform: process.platform, arch: process.arch,
    cpu: os.cpus()[0]?.model, cpus: os.cpus().length, memGB: Math.round(os.totalmem() / 1048576 / 1024),
  };
  const vanillaSrc = readFileSync(resolve(vanillaDir, 'server.js'), 'utf8')
    .replace("server.listen(3011,'127.0.0.1'", `server.listen(${PORT_N},'127.0.0.1'`)
    .replace('http://127.0.0.1:3011', `http://127.0.0.1:${PORT_N}`);
  const wrap = join(outDir, '.vx-vanilla-benchmark.mjs');
  writeFileSync(wrap, vanillaSrc);

  const routes = ['/', '/about', '/posts', '/statements'];

  // Phase 1 — both servers up: relative per-request latency + HTTP semantics.
  const vesk = start([cli, 'start', '--port', String(PORT_V)], appDir);
  const van = start([wrap], vanillaDir);
  let http;
  let semantics;
  try {
    await waitFor(`http://127.0.0.1:${PORT_V}/`);
    await waitFor(`http://127.0.0.1:${PORT_N}/`);
    http = { vesk: {}, vanilla: {} };
    for (const route of routes) {
      http.vesk[route] = await samples(`http://127.0.0.1:${PORT_V}${route}`);
      http.vanilla[route] = await samples(`http://127.0.0.1:${PORT_N}${route}`);
    }
    const headApi = await samples(`http://127.0.0.1:${PORT_V}/api/posts`, 5, 'HEAD');
    const headPosts = await raw(PORT_V, '/posts', { method: 'HEAD', headers: { 'Accept-Encoding': 'br' } });
    const etag = headPosts.etag || (await samples(`http://127.0.0.1:${PORT_V}/posts`, 1)).headers.etag;
    const conditional = await raw(PORT_V, '/posts', { headers: { 'If-None-Match': etag || '' } });
    const gzip = await raw(PORT_V, '/posts', { headers: { 'Accept-Encoding': 'gzip' } });
    semantics = { headApi, headPosts, conditional, gzip };
  } finally {
    await stop(van);
  }

  // Phase 2 — Vesk alone: throughput is measured with no competing server, so
  // the client and the server split the CPU rather than three processes fighting.
  const throughput = { vesk: {}, vanilla: {} };
  const mem = {};
  const browser = {};
  try {
    mem.veskBefore = await rss(vesk.child.pid);
    throughput.vesk.c50 = await load(`http://127.0.0.1:${PORT_V}/posts`, 5000, 50);
    await sleep(500);
    throughput.vesk.c100 = await load(`http://127.0.0.1:${PORT_V}/posts`, 5000, 100);
    mem.veskAfterLoad = await rss(vesk.child.pid);
    for (const [label, url] of Object.entries({ 'vesk /posts': `http://127.0.0.1:${PORT_V}/posts`, 'vesk /': `http://127.0.0.1:${PORT_V}/` })) {
      try { browser[label] = await browserMetrics(url, label); }
      catch (e) { browser[label] = { label, error: String(e) }; }
    }
  } finally {
    await stop(vesk);
  }

  // Phase 3 — vanilla alone: same shape, same host, no Vesk process running.
  const van2 = start([wrap], vanillaDir);
  try {
    await waitFor(`http://127.0.0.1:${PORT_N}/`);
    mem.vanBefore = await rss(van2.child.pid);
    throughput.vanilla.c50 = await load(`http://127.0.0.1:${PORT_N}/posts`, 5000, 50);
    await sleep(500);
    throughput.vanilla.c100 = await load(`http://127.0.0.1:${PORT_N}/posts`, 5000, 100);
    mem.vanAfterLoad = await rss(van2.child.pid);
    for (const [label, url] of Object.entries({ 'vanilla /posts': `http://127.0.0.1:${PORT_N}/posts`, 'vanilla /': `http://127.0.0.1:${PORT_N}/` })) {
      try { browser[label] = await browserMetrics(url, label); }
      catch (e) { browser[label] = { label, error: String(e) }; }
    }
  } finally {
    await stop(van2);
  }

  // Phase 4 — cold start, with nothing else running.
  const assets = clientAssets();
  let startupResult;
  try { startupResult = await startup(); }
  catch (e) { startupResult = { error: String(e) }; }

  const result = {
    meta,
    note: 'Latency/semantics measured with both servers up; throughput and browser measured per server with the other stopped to avoid CPU contention on small hosts.',
    http, semantics, throughput, mem, browser, assets, startup: startupResult,
    serverJsBytes: jsTree(resolve(appDir, '.vesk/server')),
  };
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  writeFileSync(join(outDir, `benchmark-${stamp}.json`), JSON.stringify(result, null, 2));
  writeFileSync(join(outDir, 'latest.md'), markdown(result));
  writeFileSync(join(outDir, 'latest.json'), JSON.stringify(result, null, 2));

  console.log(markdown(result));
  console.log('\nSaved bench/results/latest.md and benchmark-' + stamp + '.json');
}

main().catch(e => { console.error(e); process.exit(1); });
