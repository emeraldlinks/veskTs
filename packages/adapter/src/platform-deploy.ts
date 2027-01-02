import { writeFileSync, mkdirSync, rmSync, cpSync, readFileSync, existsSync } from 'node:fs';
import { resolve, dirname, relative } from 'node:path';
import { generatePlatformHandlerSource, bundlePlatformHandler, type PlatformBuildContext } from '@vesk/adapter/src/platform-handler';
import { ensureCleanDir, writePlatformStatic, writePrerenderedStatic, listStaticDir, mimeFor } from '@vesk/adapter/src/platform-output';
import { tcpDriverPackages } from '@vesk/adapter/src/server-only';
import type { SsgRouteResult } from '@vesk/adapter/src/types';
import type { Platform } from '@vesk/adapter/src/platform';
import { escapeRegExpText } from './text-utils.js';

function hasPathSegment(path: string, segment: string): boolean {
  let start = 0;
  for (let i = 0; i <= path.length; i++) {
    if (i === path.length || path[i] === '/' || path[i] === '\\') {
      if (path.slice(start, i) === segment) return true;
      start = i + 1;
    }
  }
  return false;
}

function endsWithAny(path: string, suffixes: string[]): boolean {
  const lower = path.toLowerCase();
  return suffixes.some((suffix) => lower.endsWith(suffix));
}

export interface DeployContext extends PlatformBuildContext {
  prerenderedRoutes: SsgRouteResult[];
}

/**
 * Resolve an installed package directory the way Node does: walk up from the
 * project root looking for `node_modules/<name>` (handles npm hoisting and
 * monorepo workspaces). Returns null when the package is not installed.
 */
function resolveInstalledPackage(projectRoot: string, name: string): string | null {
  let dir = projectRoot;
  while (true) {
    const candidate = resolve(dir, 'node_modules', name);
    if (existsSync(resolve(candidate, 'package.json'))) return candidate;
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

/**
 * Ship the installed TCP driver packages (and their transitive dependency
 * closures) into a Node function's `node_modules`.
 *
 * A serverless function built by Vesk is otherwise self-contained — esbuild
 * inlines everything. But a driver loaded through a variable `import(spec)`
 * (e.g. `slintorm`'s `importDriver("pg")`) is invisible to esbuild *and* to the
 * host's dependency tracer, and Build Output API functions do not install
 * package.json dependencies. Without this the Postgres driver fails at runtime
 * with `Cannot find module 'pg'` even though it is installed at build time.
 *
 * Only `dependencies`/`optionalDependencies` are followed (never dev deps), and
 * nested `node_modules` are skipped because every dependency is flattened into
 * the function's `node_modules` by name.
 */
export function shipNodeDriverClosures(projectRoot: string, funcDir: string): void {
  const destModules = resolve(funcDir, 'node_modules');
  const seen = new Set<string>();
  const queue = tcpDriverPackages();
  while (queue.length > 0) {
    const name = queue.shift() as string;
    if (seen.has(name)) continue;
    seen.add(name);
    const pkgDir = resolveInstalledPackage(projectRoot, name);
    if (!pkgDir) continue;
    const dest = resolve(destModules, name);
    mkdirSync(dirname(dest), { recursive: true });
    cpSync(pkgDir, dest, {
      recursive: true,
      filter: (src) => !hasPathSegment(relative(pkgDir, src), 'node_modules'),
    });
    let pkg: Record<string, unknown> = {};
    try {
      pkg = JSON.parse(readFileSync(resolve(pkgDir, 'package.json'), 'utf-8')) as Record<string, unknown>;
    } catch { /* unreadable package.json: copy the package as-is */ }
    const deps = {
      ...((pkg.dependencies as Record<string, string> | undefined) || {}),
      ...((pkg.optionalDependencies as Record<string, string> | undefined) || {}),
    };
    for (const dep of Object.keys(deps)) queue.push(dep);
  }
}

interface Shell {
  /** Artifact root, relative to the project root. */
  root: string;
  /** Keep real node builtins (fs/path) — needed when the target runtime is Node. */
  nodeBuiltins: boolean;
  /** Static files: null/omitted = served by the platform CDN, 'embedded' = served by the handler. */
  staticMode: 'platform' | 'embedded';
  /** Where the static layout lives inside the artifact root ('' = artifact root, 'static' = static/). */
  staticSubdir?: string;
  /** How an embedded handler reads static: Deno file reads, Node fs, or inlined into the bundle. */
  staticServe?: 'disk-deno' | 'disk-node' | 'inline';
  /** Bundle output file (default index.js), or the function file when functionFile is set. */
  outfile?: string;
  /** Extra module imports prepended to the entry (e.g. node:fs for disk-node). */
  imports?: string;
  /** Platform function file (dir relative to artifact root) with an optional runtime config. */
  functionFile?: { dir: string; file: string };
  functionConfig?: Record<string, unknown>;
  /** Bootstrap appended after the universal handler. */
  bootstrap: string;
  /** Extra static files written into the artifact root after bundling. */
  extraFiles?: Array<{ path: string; content: string }>;
}

/**
 * Universal deployment emit. The handler, the bundle and the static layout are
 * shared across every platform — only the ~10-line shell each runtime mandates
 * differs (artifact directory, bootstrap, function config). Deno-based platforms
 * (Coxmos, Deno Deploy) share the exact same shell.
 *
 * Every artifact is written under `.vesk/<platform>/`; Vercel additionally gets
 * a gitignored `.vercel/output` mirror because the Build Output API is keyed on
 * that literal directory (and its runner rmdirs it — so it is a real directory,
 * not a symlink).
 */
export async function emitPlatformOutput(platform: Platform, ctx: DeployContext): Promise<string | null> {
  if (platform === 'node') return null;

  const prerenderedPaths = ctx.prerenderedRoutes.map(r => r.path);
  const handler = generatePlatformHandlerSource({
    ssrRoutes: ctx.ssrRoutes,
    apiRoutes: ctx.apiRoutes,
    prerenderedPaths,
    hasMiddleware: ctx.hasMiddleware,
    hasEvents: ctx.hasEvents,
    appDir: resolve(ctx.outDir, '..'),
  });

  const shell = shellFor(platform);
  const projectRoot = resolve(ctx.outDir, '..');
  const outRoot = resolve(projectRoot, shell.root);
  ensureCleanDir(outRoot);

  const staticDir = shell.staticSubdir === '' ? outRoot : resolve(outRoot, shell.staticSubdir || 'static');
  writePlatformStatic(resolve(ctx.outDir, 'static'), staticDir);
  writePrerenderedStatic(ctx.prerenderedRoutes, staticDir);

  const entry = resolve(ctx.outDir, '.platform-entry.mjs');
  let source = handler;
  if (shell.imports) source = `${shell.imports}\n${source}`;
  if (shell.staticMode === 'embedded') {
    if (shell.staticServe === 'disk-deno') source += `\n${denoStaticSource()}`;
    else if (shell.staticServe === 'disk-node') source += `\n${nodeStaticSource()}`;
    else if (shell.staticServe === 'inline') source += `\n${inlineStaticSource(staticDir)}`;
  }
  source += `\n${shell.bootstrap}\n`;
  writeFileSync(entry, source, 'utf-8');

  let handlerRel: string;
  if (shell.functionFile) {
    const funcDir = resolve(outRoot, shell.functionFile.dir);
    mkdirSync(funcDir, { recursive: true });
    if (shell.functionConfig) {
      writeFileSync(resolve(funcDir, '.vc-config.json'), JSON.stringify(shell.functionConfig, null, 2), 'utf-8');
      // The Build Output API loader keys module format off the nearest
      // package.json `type` field. Without a `type: module` marker the ESM
      // handler bundle is treated as CommonJS and every invocation fails to
      // load (Vercel: FUNCTION_INVOCATION_FAILED).
      writeFileSync(resolve(funcDir, 'package.json'), JSON.stringify({ type: 'module' }, null, 2) + '\n', 'utf-8');
    }
    handlerRel = `${shell.functionFile.dir}/${shell.functionFile.file}`;
    await bundlePlatformHandler({ entry, outfile: resolve(funcDir, shell.functionFile.file), nodeBuiltins: shell.nodeBuiltins });
    if (shell.nodeBuiltins) shipNodeDriverClosures(projectRoot, funcDir);
  } else {
    handlerRel = shell.outfile || 'index.js';
    await bundlePlatformHandler({ entry, outfile: resolve(outRoot, handlerRel), nodeBuiltins: shell.nodeBuiltins });
  }

  for (const file of shell.extraFiles || []) {
    writeFileSync(resolve(outRoot, file.path), file.content, 'utf-8');
  }

  if (platform === 'vercel') {
    writeFileSync(resolve(outRoot, 'config.json'), vercelConfigJson(prerenderedPaths), 'utf-8');
  }

  writeFileSync(resolve(outRoot, 'manifest.json'), JSON.stringify({
    platform,
    runtime: shell.nodeBuiltins ? 'node' : 'edge',
    static: shell.staticMode,
    handler: handlerRel,
    routes: ctx.ssrRoutes.map(r => r.fullPath),
    apiRoutes: ctx.apiRoutes.map(r => '/api' + r.fullPath),
    prerendered: prerenderedPaths,
  }, null, 2), 'utf-8');

  if (platform === 'vercel') {
    const vercelDir = resolve(projectRoot, '.vercel');
    const outputPath = resolve(vercelDir, 'output');
    // The Vercel build runner keys the Build Output API on the literal
    // `.vercel/output` directory and rmdir()s it after ingesting. A symlink
    // breaks that (rmdir on a symlink → ENOTDIR), so mirror the artifact root
    // into a real directory. `.vesk/vercel` stays the canonical artifact tree.
    rmSync(outputPath, { recursive: true, force: true });
    cpSync(outRoot, outputPath, { recursive: true });
  }

  rmSync(entry, { force: true });
  return outRoot;
}

function vercelConfigJson(prerenderedPaths: string[]): string {
  const prerenderRoutes = prerenderedPaths.map(p => {
    const withoutSlash = p !== '/' && p.endsWith('/') ? p.slice(0, -1) : p;
    const htmlRel = p === '/' ? '/index.html' : `${withoutSlash}.html`;
    return { src: `^${escapeRegExpText(p === '/' ? '/' : p)}/?$`, dest: `/_vesk/static/public${htmlRel}` };
  });
  return JSON.stringify({
    version: 3,
    routes: [
      ...prerenderRoutes,
      { handle: 'filesystem' },
      { src: '/(.*)', dest: '/__index' },
    ],
  }, null, 2);
}

function __relsSource(): string {
  return `function __rels(p) {
  if (p === '/' || p === '') return ['index.html'];
  if (p.startsWith('/_vesk/static/') || p === '/_vesk/runtime.js') return [p === '/_vesk/runtime.js' ? '_vesk/runtime.js' : p.slice(1)];
  if (p.endsWith('/')) return [p.slice(1) + 'index.html', p.slice(1, -1) + '.html'];
  return [p.slice(1), p.slice(1) + '.html', p.slice(1) + '/index.html'];
}`;
}

function __mimeSource(): string {
  return `function __mime(rel) {
  const i = rel.lastIndexOf('.');
  const ext = i === -1 ? '' : rel.slice(i).toLowerCase();
  const m = {
    '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8', '.mjs': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
    '.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif', '.ico': 'image/x-icon',
    '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml',
    '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf',
    '.wasm': 'application/wasm', '.map': 'application/json', '.webmanifest': 'application/manifest+json',
    '.yaml': 'application/yaml; charset=utf-8', '.yml': 'application/yaml; charset=utf-8',
  };
  return m[ext] || 'application/octet-stream';
}`;
}

function denoStaticSource(): string {
  return `${__relsSource()}
${__mimeSource()}
const __staticUrl = new URL('./static/', import.meta.url);
async function serveEmbeddedStatic(request) {
  const __url = new URL(request.url);
  for (const rel of __rels(__url.pathname)) {
    try {
      const data = await Deno.readFile(new URL(rel, __staticUrl));
      return new Response(data, { headers: { 'Content-Type': __mime(rel) } });
    } catch {}
  }
  return null;
}`;
}

function nodeStaticSource(): string {
  return `${__relsSource()}
${__mimeSource()}
const __staticUrl = new URL('./static/', import.meta.url);
function serveEmbeddedStatic(request) {
  const __url = new URL(request.url);
  for (const rel of __rels(__url.pathname)) {
    try {
      return new Response(readFileSync(new URL(rel, __staticUrl)), { headers: { 'Content-Type': __mime(rel) } });
    } catch {}
  }
  return null;
}`;
}

function inlineStaticSource(staticDir: string): string {
  const files = listStaticDir(staticDir);
  const entries = files.map(f => {
    const t = mimeFor(f.rel);
    const isText = endsWithAny(f.rel, ['.html', '.htm', '.js', '.mjs', '.css', '.json', '.svg', '.txt', '.xml', '.map', '.webmanifest', '.yaml', '.yml']);
    return isText
      ? `${JSON.stringify(f.rel)}: { t: ${JSON.stringify(t)}, s: ${JSON.stringify(f.buffer.toString('utf8'))} }`
      : `${JSON.stringify(f.rel)}: { t: ${JSON.stringify(t)}, b: ${JSON.stringify(f.buffer.toString('base64'))} }`;
  });
  return `${__relsSource()}
const __STATIC = { ${entries.join(', ')} };
function __decode(e) {
  if (e.s !== undefined) return new TextEncoder().encode(e.s);
  return new Uint8Array(atob(e.b).split('').map(function (c) { return c.charCodeAt(0); }));
}
function serveEmbeddedStatic(request) {
  const __url = new URL(request.url);
  for (const rel of __rels(__url.pathname)) {
    const entry = __STATIC[rel];
    if (entry) return new Response(__decode(entry), { headers: { 'Content-Type': entry.t } });
  }
  return null;
}`;
}

/**
 * Vercel Node entry source.
 *
 * The request URL is the base that SSR helpers resolve relative
 * `useFetch('/api/…')` calls against. On Vercel, `req.headers.host` can be the
 * deployment-specific host, which sits behind deployment protection, while
 * `x-forwarded-host` carries the public alias the browser used. Preferring the
 * forwarded host/proto keeps internal SSR fetches on the public origin; hitting
 * the protected host follows a redirect to Vercel's auth HTML, which then fails
 * `res.json()` with `Unexpected token '<'`.
 */
export function vercelBootstrapSource(): string {
  return [
    'export default async function veskNodeEntry(req, res) {',
    "  const __fwdHost = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim();",
    "  const __host = __fwdHost || req.headers.host || 'localhost';",
    "  const __fwdProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();",
    "  const __local = __host === 'localhost' || __host.startsWith('127.') || __host === '[::1]';",
    "  const __proto = __fwdProto || (__local ? 'http' : 'https');",
    '  const url = new URL(req.url, `${__proto}://${__host}`);',
    "  const method = req.method || 'GET';",
    '  let body;',
    "  if (method !== 'GET' && method !== 'HEAD') {",
    '    body = await new Promise((resolveBody, reject) => {',
    '      const chunks = [];',
    "      req.on('data', (c) => chunks.push(c));",
    '      req.on("error", reject);',
    '      req.on("end", () => resolveBody(Buffer.concat(chunks)));',
    '    });',
    '  }',
    '  const headers = {};',
    '  for (const key in req.headers) headers[key] = req.headers[key];',
    '  const request = new Request(url, { method, headers, body });',
    '  const response = await handleRequest(request);',
    '  res.writeHead(response.status, Object.fromEntries(response.headers));',
    '  res.end(await response.text());',
    '}',
  ].join('\n');
}

function shellFor(platform: Platform): Shell {
  switch (platform) {
    case 'vercel':
      return {
        root: '.vesk/vercel',
        nodeBuiltins: true,
        staticMode: 'platform',
        staticSubdir: 'static',
        functionFile: {
          dir: 'functions/__index.func',
          file: 'index.js',
        },
        functionConfig: {
          runtime: 'nodejs22.x',
          handler: 'index.js',
          launcherType: 'Nodejs',
          shouldAddHelpers: false,
          shouldAddSourcemapSupport: false,
          supportsResponseStreaming: true,
        },
        bootstrap: vercelBootstrapSource(),
      };

    case 'netlify':
      return {
        root: '.vesk/netlify',
        nodeBuiltins: true,
        staticMode: 'platform',
        staticSubdir: '',
        functionFile: {
          dir: 'functions',
          file: '__index.js',
        },
        bootstrap: [
          'export default { fetch: handleRequest };',
          "export const config = { path: '/*', preferStatic: true };",
        ].join('\n'),
      };

    case 'cloudflare':
      return {
        root: '.vesk/cloudflare',
        nodeBuiltins: false,
        staticMode: 'platform',
        staticSubdir: '',
        outfile: '_worker.js',
        bootstrap: [
          'export default {',
          '  async fetch(request, env) {',
          '    const response = await handleRequest(request);',
          '    if (response.status !== 404) return response;',
          '    if (env && env.ASSETS) {',
          '      try {',
          '        const asset = await env.ASSETS.fetch(request);',
          '        if (asset.status !== 404) return asset;',
          '      } catch {}',
          '    }',
          '    return response;',
          '  }',
          '};',
        ].join('\n'),
      };

    case 'deno':
    case 'coxmos':
      return {
        root: platform === 'coxmos' ? '.vesk/coxmos' : '.vesk/deno',
        nodeBuiltins: false,
        staticMode: 'embedded',
        staticSubdir: 'static',
        staticServe: 'disk-deno',
        bootstrap: [
          'if (typeof Deno !== "undefined" && typeof Deno.serve === "function") {',
          '  const __veskPort = Number(Deno.env.get("PORT") || 8000);',
          '  Deno.serve({ port: __veskPort }, async (request) => {',
          '    const staticResponse = await serveEmbeddedStatic(request);',
          '    if (staticResponse) return staticResponse;',
          '    return handleRequest(request);',
          '  });',
          '}',
          'export default handleRequest;',
        ].join('\n'),
      };

    case 'aws':
      return {
        root: '.vesk/aws',
        nodeBuiltins: true,
        staticMode: 'embedded',
        staticSubdir: 'static',
        staticServe: 'disk-node',
        imports: "import { readFileSync } from 'node:fs';",
        outfile: 'index.mjs',
        extraFiles: [
          {
            path: 'package.json',
            content: JSON.stringify({ name: 'vesk-aws-app', type: 'module', private: true }, null, 2),
          },
          {
            path: 'template.yaml',
            content: [
              "AWSTemplateFormatVersion: '2010-09-09'",
              'Transform: AWS::Serverless-2016-10-31',
              'Description: Vesk application deployed to AWS Lambda via SAM',
              '',
              'Resources:',
              '  VeskFunction:',
              '    Type: AWS::Serverless::Function',
              '    Properties:',
              '      CodeUri: ./',
              '      Handler: index.handler',
              '      Runtime: nodejs22.x',
              '      MemorySize: 512',
              '      Timeout: 30',
              '      Events:',
              '        HttpApiEvent:',
              '          Type: HttpApi',
              '          Properties:',
              '            Auth:',
              '              Authorizer: NONE',
              '            Path: $default',
              '            Method: ANY',
              '',
            ].join('\n'),
          },
        ],
        bootstrap: [
          'export async function handler(event) {',
          "  const url = new URL(event.rawPath || '/', 'http://' + (event.headers?.host || 'lambda.local'));",
          "  if (event.rawQueryString) url.search = event.rawQueryString;",
          '  const headers = {};',
          '  for (const [k, v] of Object.entries(event.headers || {})) headers[k.toLowerCase()] = String(v);',
          '  let body;',
          '  if (event.body) {',
          "    body = event.isBase64Encoded ? Buffer.from(event.body, 'base64') : event.body;",
          '  }',
          "  const request = new Request(url, { method: event.requestContext?.http?.method || event.httpMethod || 'GET', headers, body });",
          '  const response = await handleRequest(request);',
          "  return { statusCode: response.status, headers: Object.fromEntries(response.headers), body: Buffer.from(await response.text()).toString('base64'), isBase64Encoded: true };",
          '}',
        ].join('\n'),
      };

    case 'edge':
      return {
        root: '.vesk/edge',
        nodeBuiltins: false,
        staticMode: 'embedded',
        staticSubdir: 'static',
        staticServe: 'inline',
        bootstrap: [
          'export async function handleEdgeRequest(request) {',
          '  const staticResponse = await serveEmbeddedStatic(request);',
          '  if (staticResponse) return staticResponse;',
          '  return handleRequest(request);',
          '}',
          'export default handleEdgeRequest;',
        ].join('\n'),
      };

    default:
      throw new Error(`Unsupported platform: ${platform}`);
  }
}
