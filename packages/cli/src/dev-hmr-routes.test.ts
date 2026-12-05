/**
 * HMR route scoping.
 *
 * A file edit used to rebuild every route chunk through esbuild. On a large
 * app a burst of saves queued one full chunk pass per edit and timed out, so
 * the dev server appeared wedged until restart. These tests pin the route-level
 * scope: page edits stay on their route, shared components expand through the
 * incremental import graph, and an incomplete cache falls back to all routes
 * rather than silently serving stale chunks.
 */
import { join, resolve } from 'node:path';
import type { ClientBundleCache, RouteNode } from '@vesk/types';
import { routePathsForEditedFiles } from './dev-hmr-routes';

let passed = 0;
let failed = 0;
function assert(cond: boolean, msg: string): void {
  if (cond) { passed++; console.log(`  ✓ ${msg}`); }
  else { failed++; console.log(`  ✗ ${msg}`); }
}
function eq(actual: unknown, expected: unknown, msg: string): void {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  assert(a === e, `${msg}: expected ${e}, got ${a}`);
}

const appDir = resolve('/virtual/app');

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

function cacheOf(files: Record<string, string[]>): Pick<ClientBundleCache, 'files'> {
  const map = new Map();
  for (const [file, imports] of Object.entries(files)) {
    map.set(file, { imports });
  }
  return { files: map as ClientBundleCache['files'] };
}

const home = node(appDir, '/');
const aboutDir = join(appDir, 'about');
const about = node(aboutDir, '/about', { page: 'AboutPage' });
const docsDir = join(appDir, 'docs');
const docs = node(docsDir, '/docs', { page: 'DocsPage' });
const tree = [home, about, docs];

const homePage = resolve(appDir, 'page.vsk');
const aboutPage = resolve(aboutDir, 'page.vsk');
const docsPage = resolve(docsDir, 'page.vsk');
const shell = resolve(appDir, 'components', 'Shell.vsk');
const onlyAbout = resolve(appDir, 'components', 'OnlyAbout.vsk');
const lib = resolve(appDir, 'lib', 'shared.ts');

console.log('\n=== HMR route scoping ===\n');

// Page edits are self-identifying even with a cold cache.
eq(routePathsForEditedFiles(tree, appDir, [aboutPage]), ['/about'], 'page edit scopes to its route');
eq(routePathsForEditedFiles(tree, appDir, [homePage, docsPage]), ['/', '/docs'], 'multiple page edits scope to both routes');

// A component imported by one page only scopes that page.
const complete = cacheOf({
  [homePage]: [shell],
  [aboutPage]: [shell, onlyAbout],
  [docsPage]: [shell],
  [shell]: [],
  [onlyAbout]: [],
  [lib]: [],
});
eq(routePathsForEditedFiles(tree, appDir, [onlyAbout], complete), ['/about'], 'single-consumer component scopes to its page');

// A component reached through another module still expands to its consumers.
eq(routePathsForEditedFiles(tree, appDir, [shell], complete), ['/', '/about', '/docs'], 'shared component expands to every importing route');

// A module no route imports affects no route chunk (shared chunk may still be rebuilt).
eq(routePathsForEditedFiles(tree, appDir, [lib], complete), [], 'unimported module scope is empty');

// Cold/incomplete cache cannot prove a non-route edit's consumers.
const incomplete = cacheOf({ [aboutPage]: [shell] });
eq(routePathsForEditedFiles(tree, appDir, [shell], incomplete), null, 'incomplete cache falls back to every route');
eq(routePathsForEditedFiles(tree, appDir, [aboutPage], incomplete), ['/about'], 'page edit stays scoped even with incomplete cache');

// A layout/error file is a route root too.
const layout = node(aboutDir, '/about', { page: 'AboutPage', layout: 'AboutLayout' });
const layoutPath = resolve(aboutDir, 'layout.vsk');
eq(routePathsForEditedFiles([layout], appDir, [layoutPath]), ['/about'], 'layout edit scopes to its route');

eq(routePathsForEditedFiles(tree, appDir, []), [], 'no edited files scopes to nothing');

console.log(`\nResults: ${passed} passed, ${failed} failed, ${passed + failed} total\n`);
process.exit(failed > 0 ? 1 : 0);
