import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { generateSsgRoutes, readRouteModuleFlags } from '@vesk/adapter/src/static';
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
const funcDir = resolve(outDir, 'server', 'functions');
mkdirSync(join(appDir, 'about'), { recursive: true });
mkdirSync(join(appDir, 'blog', '[slug]'), { recursive: true });
mkdirSync(join(appDir, 'opted'), { recursive: true });
mkdirSync(join(appDir, 'ssr'), { recursive: true });
mkdirSync(join(appDir, 'ssrfetch'), { recursive: true });
mkdirSync(join(appDir, 'ssr500'), { recursive: true });
mkdirSync(join(appDir, 'skipmw'), { recursive: true });
mkdirSync(funcDir, { recursive: true });
mkdirSync(outDir, { recursive: true });

writeFileSync(join(appDir, 'page.vsk'), 'export component Home {\n\t<h1>Home</h1>\n}\n');
writeFileSync(join(appDir, 'about', 'page.vsk'), 'export component About {\n\t<h1>About</h1>\n}\n');
writeFileSync(join(appDir, 'blog', '[slug]', 'page.vsk'), 'export component Post(props: { params: { slug: string } }) {\n\t<h1>{props.params.slug}</h1>\n}\n');
writeFileSync(join(appDir, 'opted', 'page.vsk'), '// getStaticProps in this comment must not force a static build\nexport const prerender = false;\nexport component Opted {\n\t<h1>Opted out</h1>\n}\n');
writeFileSync(join(appDir, 'ssr', 'page.vsk'), 'export component Ssr {\n\t<h1>From SSR function</h1>\n}\n');
writeFileSync(join(appDir, 'ssrfetch', 'page.vsk'), 'export component SsrFetch {\n\t<h1>Fetches</h1>\n}\n');
writeFileSync(join(appDir, 'ssr500', 'page.vsk'), 'export component Ssr500 {\n\t<h1>Errors</h1>\n}\n');
writeFileSync(join(appDir, 'skipmw', 'page.vsk'), 'export component SkipMw {\n\t<h1>Skips middleware</h1>\n}\n');

writeFileSync(join(funcDir, 'ssr.mjs'), `export async function handle() {\n  return new Response('<!DOCTYPE html><html><body><div id="root"><h1>From SSR function</h1></div><script type="module" src="/_vesk/static/client.js"></script></body></html>', { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });\n}\n`);
writeFileSync(join(funcDir, 'ssrfetch.mjs'), `export async function handle() {\n  await fetch('http://localhost/api/items').catch(() => undefined);\n  return new Response('<html><body><div id="root"><h1>Fetches</h1></div></body></html>', { status: 200, headers: { 'content-type': 'text/html' } });\n}\n`);
writeFileSync(join(funcDir, 'ssr500.mjs'), `export async function handle() {\n  return new Response('boom', { status: 500, headers: { 'content-type': 'text/html' } });\n}\n`);
// Mirrors a route whose middleware rewrites elsewhere: at build time the SSR
// function must be told to render the route itself, not follow middleware.
writeFileSync(join(funcDir, 'skipmw.mjs'), `export async function handle(request) {\n  if (request.__veskSkipMiddleware !== true) {\n    return new Response('middleware ran during prerender', { status: 500, headers: { 'content-type': 'text/html' } });\n  }\n  return new Response('<html><body><div id="root"><h1>Skips middleware</h1></div></body></html>', { status: 200, headers: { 'content-type': 'text/html' } });\n}\n`);

const tree: RouteNode[] = [
  route('/', ''),
  route('/about', 'about'),
  route('/blog/:slug', 'blog/[slug]', { isDynamic: true, sourceDir: 'blog/[slug]' }),
  route('/opted', 'opted'),
  route('/ssr', 'ssr'),
  route('/ssrfetch', 'ssrfetch'),
  route('/ssr500', 'ssr500'),
  route('/skipmw', 'skipmw', { hasMiddleware: true }),
];

const skips: string[] = [];
const ssrFunctions = new Map<string, string>([
  ['/ssr', join(funcDir, 'ssr.mjs')],
  ['/ssrfetch', join(funcDir, 'ssrfetch.mjs')],
  ['/ssr500', join(funcDir, 'ssr500.mjs')],
  ['/skipmw', join(funcDir, 'skipmw.mjs')],
]);

let failed = 0;
function check(fn: () => void, label: string): void {
  try {
    fn();
    console.log(`  \u2713 ${label}`);
  } catch (error) {
    failed++;
    console.error(`  \u2717 ${error instanceof Error ? error.message : String(error)}`);
  }
}

try {
  const results = await generateSsgRoutes(tree, appDir, outDir, undefined, undefined, undefined, {
    ssrFunctions,
    onSkip: (path, reason) => skips.push(`${path}: ${reason}`),
  });

  check(() => {
    if (!results.some((entry) => entry.path === '/')) throw new Error('root route was not prerendered');
    if (!results.some((entry) => entry.path === '/about')) throw new Error('literal route was not prerendered');
    if (results.some((entry) => entry.path === '/blog/:slug')) throw new Error('dynamic route was prerendered');
    const home = results.find((entry) => entry.path === '/')!;
    const about = results.find((entry) => entry.path === '/about')!;
    if (!readFileSync(home.html, 'utf-8').includes('Home')) throw new Error('root prerender content missing');
    if (!readFileSync(about.html, 'utf-8').includes('About')) throw new Error('about prerender content missing');
  }, 'automatic SSG prerenders literal routes via the compiler fallback');
  check(() => {
    if (results.some((entry) => entry.path === '/blog/:slug')) throw new Error('dynamic route was prerendered');
  }, 'automatic SSG skips dynamic routes');

  check(() => {
    if (results.some((entry) => entry.path === '/opted')) throw new Error('opted-out route was prerendered');
    if (!skips.some((s) => s.startsWith('/opted: opted out'))) throw new Error(`missing opt-out skip (${skips.join(' | ')})`);
  }, 'automatic SSG honors `export const prerender = false`');

  check(() => {
    const entry = results.find((r) => r.path === '/ssr');
    if (!entry) throw new Error('SSR-function route was not prerendered');
    const html = readFileSync(entry.html, 'utf-8');
    if (!html.includes('id="root"')) throw new Error('SSR-function output is missing the root container');
    if (!html.includes('/_vesk/static/client.js')) throw new Error('SSR-function output is missing the client bootstrap');
    if (/__vesk_props/.test(html)) throw new Error('SSR-function output was replaced by the compiler fallback');
  }, 'automatic SSG renders through the generated SSR function');

  check(() => {
    if (results.some((r) => r.path === '/ssrfetch')) throw new Error('fetching route was prerendered');
    if (!skips.some((s) => s === '/ssrfetch: route fetches data at build time')) {
      throw new Error(`missing fetch skip (${skips.join(' | ')})`);
    }
  }, 'automatic SSG skips routes that fetch at build time');

  check(() => {
    if (results.some((r) => r.path === '/ssr500')) throw new Error('500 route was prerendered');
    if (!skips.some((s) => s === '/ssr500: render returned 500')) throw new Error(`missing 500 skip (${skips.join(' | ')})`);
  }, 'automatic SSG skips non-200 renders');

  check(() => {
    const entry = results.find((r) => r.path === '/skipmw');
    if (!entry) throw new Error(`middleware route was not prerendered (${skips.join(' | ')})`);
    if (!readFileSync(entry.html, 'utf-8').includes('Skips middleware')) throw new Error('prerender content missing');
  }, 'automatic SSG renders middleware routes with middleware skipped');

  check(() => {
    const flags = readRouteModuleFlags('// getStaticProps\nexport component X {\n\t<h1>hi</h1>\n}\n');
    if (flags.hasStaticProps) throw new Error('comment text was treated as getStaticProps');
    if (flags.optOut) throw new Error('comment text was treated as an opt-out');
  }, 'route flags ignore comments and strings');

  check(() => {
    const flags = readRouteModuleFlags('export async function getStaticPaths() { return [] }\nexport const ssg = false;\n');
    if (!flags.hasStaticPaths) throw new Error('getStaticPaths declaration not detected');
    if (!flags.optOut) throw new Error('`export const ssg = false` not detected as opt-out');
  }, 'route flags detect declarations from the AST');

  check(() => {
    const flags = readRouteModuleFlags('export const prerender = true;\n');
    if (flags.optOut) throw new Error('`prerender = true` was treated as an opt-out');
  }, 'route flags do not treat opt-in as opt-out');
} catch (error) {
  failed++;
  console.error(`  \u2717 ${error instanceof Error ? error.message : String(error)}`);
} finally {
  rmSync(root, { recursive: true, force: true });
}

process.exit(failed > 0 ? 1 : 0);
