import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { generateSsgRoutes } from '@vesk/adapter/src/static';
import type { RouteNode } from '@vesk/types';

function route(fullPath: string, sourceDir: string, overrides: Partial<RouteNode> = {}): RouteNode {
  return {
    path: fullPath === '/' ? '/' : fullPath.split('/').at(-1)!,
    fullPath,
    isGroup: false,
    isDynamic: false,
    isCatchAll: false,
    page: 'page.vsk',
    layout: null,
    loading: null,
    error: null,
    notFound: null,
    offline: null,
    network: null,
    hasMiddleware: false,
    children: [],
    sourceDir,
    segmentCount: fullPath === '/' ? 0 : fullPath.split('/').filter(Boolean).length,
    ...overrides,
  };
}

const root = mkdtempSync(join(tmpdir(), 'vesk-static-test-'));
const appDir = resolve(root, 'app');
const outDir = resolve(root, '.vesk');
mkdirSync(join(appDir, 'about'), { recursive: true });
mkdirSync(join(appDir, 'blog', '[slug]'), { recursive: true });
mkdirSync(outDir, { recursive: true });

writeFileSync(join(appDir, 'page.vsk'), 'export component Home {\n\t<h1>Home</h1>\n}\n');
writeFileSync(join(appDir, 'about', 'page.vsk'), 'export component About {\n\t<h1>About</h1>\n}\n');
writeFileSync(join(appDir, 'blog', '[slug]', 'page.vsk'), 'export component Post(props: { params: { slug: string } }) {\n\t<h1>{props.params.slug}</h1>\n}\n');

const tree: RouteNode[] = [
  route('/', ''),
  route('/about', 'about'),
  route('/blog/:slug', 'blog/[slug]', { isDynamic: true, sourceDir: 'blog/[slug]' }),
];

let failed = 0;
try {
  const results = await generateSsgRoutes(tree, appDir, outDir);
  if (!results.some((entry) => entry.path === '/')) throw new Error('root route was not prerendered');
  if (!results.some((entry) => entry.path === '/about')) throw new Error('literal route was not prerendered');
  if (results.some((entry) => entry.path === '/blog/:slug')) throw new Error('dynamic route was prerendered');

  const home = results.find((entry) => entry.path === '/')!;
  const about = results.find((entry) => entry.path === '/about')!;
  if (!readFileSync(home.html, 'utf-8').includes('Home')) throw new Error('root prerender content missing');
  if (!readFileSync(about.html, 'utf-8').includes('About')) throw new Error('about prerender content missing');
  console.log('  ✓ automatic SSG prerenders literal routes');
  console.log('  ✓ automatic SSG skips dynamic routes');
} catch (error) {
  failed++;
  console.error(`  ✗ ${error instanceof Error ? error.message : String(error)}`);
} finally {
  rmSync(root, { recursive: true, force: true });
}

process.exit(failed > 0 ? 1 : 0);
