import { spawn } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Dev server non-blocking intelligence test.
 *
 * Spawns the real `vesk dev` and requests `/docs` while the intelligence
 * analysis worker is deliberately delayed. A warm page must still answer
 * immediately: heavy docs/OpenAPI analysis runs in a worker, never on the
 * request event loop.
 *
 * Run: npx tsx packages/cli/src/dev-intelligence-worker.test.ts
 * (requires a fresh packages/cli/dist/cli.js — run the build first.)
 */

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..', '..', '..');
const CLI = resolve(root, 'packages', 'cli', 'dist', 'cli.js');
const APP = resolve(root, 'test-app');

let passed = 0;
let failed = 0;
const assert = (cond: boolean, msg: string) => {
  if (cond) { passed++; console.log(`  \u2713 ${msg}`); }
  else { failed++; console.log(`  \u2717 ${msg}`); }
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function fetchStatus(url: string, timeoutMs = 60_000): Promise<{ status: number; text: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { signal: controller.signal });
    return { status: response.status, text: await response.text() };
  } catch {
    return { status: 0, text: '' };
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  const port = 3103;
  const proc = spawn('node', [CLI, 'dev', '-p', String(port)], {
    cwd: APP,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, VESK_INTELLIGENCE_ANALYZE_DELAY_MS: '3000' },
  });
  const output: string[] = [];
  proc.stdout?.on('data', (chunk) => output.push(String(chunk)));
  proc.stderr?.on('data', (chunk) => output.push(String(chunk)));
  try {
    let warm = false;
    for (let i = 0; i < 120 && !warm; i++) {
      const probe = await fetchStatus(`http://127.0.0.1:${port}/about`, 5_000);
      if (probe.status === 200) warm = true;
      else await sleep(500);
    }
    assert(warm, 'dev server serves a warm page before docs analysis starts');

    const docsRequest = fetchStatus(`http://127.0.0.1:${port}/docs`, 90_000);
    await sleep(500);
    const started = Date.now();
    const pageWhileDocs = await fetchStatus(`http://127.0.0.1:${port}/about`, 10_000);
    const pageMs = Date.now() - started;
    assert(pageWhileDocs.status === 200, 'a normal page still responds while /docs is being analyzed');
    assert(pageMs < 3_000, `normal page is not blocked by docs analysis (${pageMs}ms)`);

    const docs = await docsRequest;
    assert(docs.status === 200, 'docs request completes after the worker analysis');
    assert(/swagger|openapi|api/i.test(docs.text), 'docs response contains generated API documentation');

    try { proc.kill('SIGTERM'); } catch {}
    await sleep(700);
    if (proc.exitCode === null) { try { proc.kill('SIGKILL'); } catch {} }

    const timeoutProc = spawn('node', [CLI, 'dev', '-p', '3104'], {
      cwd: APP,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, VESK_INTELLIGENCE_ANALYZE_DELAY_MS: '5000', VESK_INTELLIGENCE_TIMEOUT_MS: '1500' },
    });
    try {
      let warmAfterTimeout = false;
      for (let i = 0; i < 120 && !warmAfterTimeout; i++) {
        const probe = await fetchStatus('http://127.0.0.1:3104/about', 5_000);
        if (probe.status === 200) warmAfterTimeout = true;
        else await sleep(500);
      }
      assert(warmAfterTimeout, 'second dev server is warm before the timeout scenario');
      const timeoutStarted = Date.now();
      const timedDocs = await fetchStatus('http://127.0.0.1:3104/docs', 15_000);
      const timeoutMs = Date.now() - timeoutStarted;
      assert(timedDocs.status !== 0, 'over-budget docs analysis returns an error instead of hanging forever');
      assert(timeoutMs < 8_000, `docs request is bounded by the analysis deadline (${timeoutMs}ms)`);
      const pageAfterTimeout = await fetchStatus('http://127.0.0.1:3104/about', 10_000);
      assert(pageAfterTimeout.status === 200, 'normal pages still work after an intelligence timeout');
    } finally {
      try { timeoutProc.kill('SIGTERM'); } catch {}
      await sleep(500);
      if (timeoutProc.exitCode === null) { try { timeoutProc.kill('SIGKILL'); } catch {} }
    }
  } finally {
    try { proc.kill('SIGTERM'); } catch {}
    await sleep(500);
    if (proc.exitCode === null) { try { proc.kill('SIGKILL'); } catch {} }
  }

  if (failed > 0) {
    console.log('\n--- dev server output ---');
    console.log(output.join('').split('\n').slice(-30).join('\n'));
  }
  console.log(`\n\u2550\u2550\u2550 Results: ${passed} passed, ${failed} failed \u2550\u2550\u2550`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((error) => { console.error('test error:', error); process.exit(1); });