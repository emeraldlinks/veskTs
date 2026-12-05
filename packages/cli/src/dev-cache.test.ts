/**
 * Dev bundle cache keys and persistence.
 *
 * The entry bundle must survive component edits (the route shape did not
 * change); otherwise every restart after a save pays the full-app route walk
 * again. The separate source key is what invalidates route chunk BODIES.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ClientBundleCache, ClientBundleFileEntry, RouteNode } from '@vesk/types';
import {
  collectFreshChunks,
  computeDevCacheKeys,
  DEV_CACHE_VERSION,
  hydrateBundleCache,
  readDevBundleCache,
  writeDevBundleCache,
  type DevBundleCacheData,
} from './dev-cache';

let passed = 0;
let failed = 0;
function assert(cond: boolean, msg: string): void {
  if (cond) { passed++; console.log(`  ✓ ${msg}`); }
  else { failed++; console.log(`  ✗ ${msg}`); }
}
function eq(actual: unknown, expected: unknown, msg: string): void {
  assert(JSON.stringify(actual) === JSON.stringify(expected), `${msg}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

function node(sourceDir: string, fullPath: string, extra: Partial<RouteNode> = {}): RouteNode {
  return {
    path: fullPath,
    fullPath,
    isGroup: false,
    isDynamic: false,
    isCatchAll: false,
    page: 'Page',
    layout: null,
    loading: null,
    error: null,
    notFound: null,
    offline: null,
    network: null,
    hasMiddleware: false,
    children: [],
    sourceDir,
    segmentCount: 0,
    ...extra,
  };
}

const root = mkdtempSync(join(tmpdir(), 'vesk-dev-cache-'));
const projectDir = join(root, 'project');
const appDir = join(projectDir, 'app');
mkdirSync(appDir, { recursive: true });
const page = join(appDir, 'page.vsk');
writeFileSync(join(projectDir, 'package.json'), '{"name":"cache-test"}\n');
writeFileSync(join(projectDir, 'package-lock.json'), '{"lockfileVersion":3}\n');
writeFileSync(page, 'component Home { <h1>one</h1> }');

const tree = (): RouteNode[] => [node(appDir, '/')];
const input = () => ({ projectDir, appDir, routeTree: tree(), routeDataCache: false });

console.log('\n=== Dev cache keys + persistence ===\n');

const initial = computeDevCacheKeys(input());
assert(initial.key.length > 0, 'infra key is a stable digest');
assert(initial.sourceKey.length > 0, 'source key is a stable digest');

const stable = computeDevCacheKeys(input());
eq(stable.key, initial.key, 'unchanged project keeps the entry key');
eq(stable.sourceKey, initial.sourceKey, 'unchanged project keeps the source key');

writeFileSync(page, 'component Home { <h1>two - a longer body</h1> }');
const editedSource = computeDevCacheKeys(input());
eq(editedSource.key, initial.key, 'component edit does NOT invalidate the entry key');
assert(editedSource.sourceKey !== initial.sourceKey, 'component edit invalidates the source key');

writeFileSync(join(projectDir, 'package-lock.json'), '{"lockfileVersion":3,"packages":{}}\n');
const editedLock = computeDevCacheKeys(input());
assert(editedLock.key !== initial.key, 'lockfile edit invalidates the entry key');

const routeChanged = computeDevCacheKeys({ ...input(), routeTree: [node(appDir, '/'), node(join(appDir, 'about'), '/about', { page: 'About' })] });
assert(routeChanged.key !== editedLock.key, 'route structure edit invalidates the entry key');

const routeDataCacheChanged = computeDevCacheKeys({ ...input(), routeDataCache: 10 });
assert(routeDataCacheChanged.key !== editedLock.key, 'route-data-cache flag invalidates the entry key');

const files: Array<[string, ClientBundleFileEntry]> = [[page, {
  mtimeMs: 1,
  size: 2,
  compCode: '',
  hydCode: '',
  actualName: 'Home',
  runtimeNames: [],
  imports: [],
}]];
const data: DevBundleCacheData = {
  version: DEV_CACHE_VERSION,
  key: editedLock.key,
  sourceKey: editedLock.sourceKey,
  main: 'const __routeTree = [];\n',
  chunks: [{ name: 'main.js', code: 'console.log(1)' }],
  files,
};
const cacheFile = join(root, 'client-bundle.json');
writeDevBundleCache(cacheFile, data);

const read = readDevBundleCache(cacheFile, editedLock.key, () => true);
assert(!!read, 'cache round-trips under the same key');
eq(read?.sourceKey, editedLock.sourceKey, 'cache keeps its source fingerprint');
eq(read?.chunks.length, 1, 'cache keeps chunks');

assert(!readDevBundleCache(cacheFile, 'different-key', () => true), 'wrong entry key misses');
assert(!readDevBundleCache(cacheFile, editedLock.key, () => false), 'invalid route tree misses');
assert(!readDevBundleCache(join(root, 'missing.json'), editedLock.key, () => true), 'missing cache misses');

writeFileSync(cacheFile, JSON.stringify({ ...data, version: 1 }));
assert(!readDevBundleCache(cacheFile, editedLock.key, () => true), 'old cache version misses');

const bundleCache: ClientBundleCache = { files: new Map() };
hydrateBundleCache(bundleCache, read);
assert(bundleCache.files.has(page), 'file cache is hydrated for incremental route builds');

const fresh = collectFreshChunks(
  [
    ['/_vesk/static/shared.js', 'shared'],
    ['/_vesk/static/page-index.js', 'fresh'],
    ['/_vesk/static/page-about.js', 'stale'],
  ],
  'shared.js',
  (name) => name === 'page-index.js' ? '/' : name === 'page-about.js' ? '/about' : null,
  new Set(['/']),
);
eq(fresh.map((c) => c.name), ['shared.js', 'page-index.js'], 'persist keeps shared + fresh route chunks only');

rmSync(root, { recursive: true, force: true });

console.log(`\n${passed} passed, ${failed} failed\n`);
if (failed > 0) process.exit(1);
