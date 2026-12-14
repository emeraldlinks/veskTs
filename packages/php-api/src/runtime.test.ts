/**
 * PHP runtime helper integration tests (Date, fetch).
 * Run: npx tsx packages/php-api/src/runtime.test.ts
 */
import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { PHP_API_RUNTIME } from './runtime.js';

const run = promisify(execFile);

let passed = 0;
let failed = 0;
function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}
async function it(name: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log(`  ok ${name}`); }
  catch (e) { failed++; console.log(`  FAIL ${name}\n    ${(e as Error).message}`); }
}

async function runPhp(source: string): Promise<string> {
  const dir = mkdtempSync(join(tmpdir(), 'vesk-php-runtime-'));
  try {
    const runtime = join(dir, 'php-api.php');
    const script = join(dir, 'run.php');
    writeFileSync(runtime, PHP_API_RUNTIME, 'utf-8');
    writeFileSync(script, `<?php\nrequire ${JSON.stringify(runtime)};\n${source}\n`, 'utf-8');
    try {
      const result = await run('php', ['-d', 'display_errors=stderr', '-d', 'error_reporting=E_ALL', script], { encoding: 'utf-8' }) as unknown as { stdout: string };
      return result.stdout;
    } catch (e) {
      const err = e as { stdout?: string; stderr?: string };
      throw new Error(`${err.stdout ?? ''}${err.stderr ?? ''}` || String(e));
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

console.log('\n=== php-api runtime ===');

await it('formats JS epoch dates as ISO strings', async () => {
  const out = await runPhp(`
    echo json_encode([
      'epoch' => \\Vesk\\Rt\\date_toISOString(\\Vesk\\Rt\\date_from_ms(0)),
      'ms' => \\Vesk\\Rt\\date_getTime(\\Vesk\\Rt\\date_from_ms(1500)),
      'year' => \\Vesk\\Rt\\date_getUTCFullYear(\\Vesk\\Rt\\date_from_ms(0)),
      'json' => \\Vesk\\Rt\\json_encode_value(['d' => \\Vesk\\Rt\\date_from_ms(0)]),
    ]);
  `);
  assert(out === '{"epoch":"1970-01-01T00:00:00.000Z","ms":1500,"year":1970,"json":"{\\"d\\":\\"1970-01-01T00:00:00.000Z\\"}"}', out);
});

await it('performs fetch through curl with method, headers and JSON body', async () => {
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      res.writeHead(201, { 'Content-Type': 'application/json', 'X-Echo': req.headers['x-test'] ?? '' });
      res.end(JSON.stringify({ method: req.method, body: Buffer.concat(chunks).toString(), header: req.headers['x-test'] ?? '' }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    const out = await runPhp(`
      $res = \\Vesk\\Rt\\fetch_request('http://127.0.0.1:${port}/echo', [
        'method' => 'POST',
        'headers' => ['X-Test' => 'yes'],
        'body' => '{"a":1}',
      ]);
      echo json_encode([
        'status' => $res->status,
        'ok' => $res->ok,
        'header' => $res->headers->get('x-echo'),
        'json' => $res->json(),
      ]);
    `);
    const result = JSON.parse(out) as Record<string, unknown>;
    assert(result.status === 201 && result.ok === true, out);
    assert(result.header === 'yes', out);
    const json = result.json as Record<string, unknown>;
    assert(json.method === 'POST' && json.body === '{"a":1}' && json.header === 'yes', out);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

console.log(`\n=== Results: ${passed} passed, ${failed} failed ===`);
if (failed > 0) process.exit(1);
