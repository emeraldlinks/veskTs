#!/usr/bin/env node

import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync } from 'fs';
import { resolve, join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { spawn, spawnSync } from 'child_process';
import { loadVeskConfig } from '@vesk/adapter/src/load-config';
import type { VeskSecurity } from '@vesk/compiler/src/types';
import { setRedactLogging, setRuntimeModule } from '@vesk/compiler/src/server-utils';
import { build, startProdServer } from '@vesk/adapter/src/index';
import { networkIPv4Addresses } from '@vesk/adapter/src/paths';
import { loadEnvFiles } from '@vesk/adapter/src/env-files';
import { runSeoAudit } from '@vesk/adapter/src/seo-audit';
import { startDevServer } from './dev-server';
import { clearVeskCaches, wantsForce } from './cache-clear';
import * as __veskRuntime from '@vesk/runtime/src/index-server';

const __filename = fileURLToPath(import.meta.url);
const __dirname = resolve(__filename, '..');
const requireFromCli = createRequire(import.meta.url);

const args = process.argv.slice(2);
const cmd = args[0];

function usage(code = 0) {
  console.error('Vesk CLI — Compiler-First Framework for the Post-VDOM Web');
  console.error('');
  console.error('Usage:');
  console.error('  vesk build [--force] [--target <node|edge|static|php>] [--platform <name>] [--seo] [--no-strict] [--skip-split]  Build app/ for production');
  console.error('  vesk build                       Auto-detect platform from CI env (vercel/netlify/cf/deno/aws/coxmos). --target edge.i is accepted as edge alias.');
  console.error('  vesk deploy --target <static|php> [--zip] [--out <file>] [--skip-build]  Package a deployable archive');
  console.error('  vesk seo [--strict]           Run SEO analysis on app/');
  console.error('  vesk typecheck [--no-strict]  Typecheck .vsk/.ts files via tsc-in-.vsk (strict by default)');
  console.error('  vesk inspect [query] [--json] Inspect API routes, schemas and diagnostics');
  console.error('  vesk start [-p 3000] [--target php]  Start production server (Node build) or PHP built-in server for a PHP build');
  console.error('  vesk dev [-p 3000] [--force]  Start dev server with HMR');
  console.error('  vesk init                     Create app/global.css (Tailwind entrypoint) if missing');
  console.error('  vesk migrate [--dry-run]       Apply the codemods this project\'s version needs');
  console.error('  vesk migrate --list            List available codemods');
  console.error('  vesk --help                   Show this help');
  console.error('');
  console.error('  --force                       Clear dev/build caches before running (also works as npm run <script> --force)');
  console.error('');
  console.error('Scaffolding:  npx create-vesk@latest <project-name>');
  process.exit(code);
}

function parsePortArg(args: string[], def = 3000): number {
  for (let i = 1; i < args.length; i++) {
    const a = args[i];
    const eq = a.startsWith('--port=') ? a.slice('--port='.length)
      : (a === '-p' || a === '--port') && args[i + 1] ? args[i + 1] : null;
    if (eq !== null) {
      const n = parseInt(eq, 10);
      if (Number.isFinite(n) && n > 0) return n;
    }
  }
  const takesValue = new Set(['--target', '--platform', '--out', '--from', '--to', '--host', '-H']);
  for (let i = 1; i < args.length; i++) {
    const a = args[i];
    if (a.startsWith('-')) {
      if (!a.includes('=') && takesValue.has(a)) i++;
      continue;
    }
    let numeric = a.length > 0;
    for (let j = 0; j < a.length; j++) {
      const c = a.charCodeAt(j);
      if (c < 48 || c > 57) { numeric = false; break; }
    }
    if (numeric) {
      const n = parseInt(a, 10);
      if (Number.isFinite(n) && n > 0 && n <= 65535) return n;
    }
  }
  return def;
}

// Bind address for dev/start servers. Loopback by default — exposing a dev
// server on all interfaces must be an explicit opt-in (`--host 0.0.0.0`).
function parseHostArg(args: string[]): string | undefined {
  for (let i = 1; i < args.length; i++) {
    const a = args[i];
    if (a.startsWith('--host=')) return a.slice('--host='.length);
    if ((a === '-H' || a === '--host') && args[i + 1]) return args[i + 1];
  }
  return undefined;
}

if (args.length === 0 || args.includes('--help') || args.includes('-h')) {
  usage(args.length === 0 ? 1 : 0);
}

async function loadConfig(projectDir: string) {
  loadEnvFiles(projectDir);
  const config = await loadVeskConfig(projectDir);
  if (!config) return {};

  const sec = config.security;
  if (sec !== undefined && sec !== false && typeof sec === 'object' && (sec as VeskSecurity).redactLogs !== false) {    try { setRedactLogging(true); } catch {}
  }

  return config;
}

/**
 * Resolves the project's `appDir` / `publicDir` / `outDir` from config, with
 * the documented defaults. Every command must use this — they used to
 * hardcode `app/`, `.vesk` and `public/` independently, so a configured
 * `appDir`/`outDir` was honored by neither (build ignored it, and a build that
 * DID honor it produced output `start` could not find).
 */
function resolveProjectDirs(projectDir: string, config: Record<string, unknown> | null | undefined) {
  const cfg = config || {};
  return {
    appDir: resolve(projectDir, typeof cfg.appDir === 'string' ? cfg.appDir : './app'),
    publicDir: resolve(projectDir, typeof cfg.publicDir === 'string' ? cfg.publicDir : './public'),
    outDir: resolve(projectDir, typeof cfg.outDir === 'string' ? cfg.outDir : '.vesk'),
  };
}

/**
 * Next.js-style build gate: a project must pass Vesk-aware typechecking before
 * the compiler starts producing output. A failed check stops the build rather
 * than shipping a bundle whose types were already known to be broken.
 */
async function typecheckBeforeBuild(projectDir: string, strict: boolean): Promise<void> {
  let typecheckProject: typeof import('@vesk/compiler/src/typecheck').typecheckProject;
  let formatTypecheckErrors: typeof import('@vesk/compiler/src/typecheck').formatTypecheckErrors;
  let formatTypecheckWarnings: typeof import('@vesk/compiler/src/typecheck').formatTypecheckWarnings;
  try {
    ({ typecheckProject, formatTypecheckErrors, formatTypecheckWarnings } = await import('@vesk/compiler/src/typecheck'));
  } catch {
    console.error('vesk build: typecheck skipped — TypeScript is not installed in this project.');
    return;
  }

  console.error('vesk build: typechecking...');
  const result = typecheckProject(projectDir, { strict });

  if (result.warnings.length > 0) {
    console.error(`vesk build: ${result.warnings.length} warning(s):`);
    console.error(formatTypecheckWarnings(result.warnings));
    console.error('');
  }
  if (result.errors.length > 0) {
    console.error(`vesk build: ${result.errors.length} error(s):`);
    console.error(formatTypecheckErrors(result.errors));
    console.error('vesk build: typecheck failed — fix the errors above and build again.');
    process.exit(1);
  }
}

async function cmdDeploy(args: string[]): Promise<void> {
  const projectDir = process.cwd();
  const rawConfig = (await loadConfig(projectDir) || {}) as Record<string, unknown>;
  const rest = args.slice(1);
  const targetIdx = rest.indexOf('--target');
  const requestedTarget = targetIdx !== -1
    ? String(rest[targetIdx + 1] || '')
    : (typeof (rawConfig as Record<string, unknown>).deployment === 'object' && (rawConfig as Record<string, unknown>).deployment && typeof ((rawConfig as Record<string, unknown>).deployment as Record<string, unknown>).target === 'string'
      ? String(((rawConfig as Record<string, unknown>).deployment as Record<string, unknown>).target)
      : '');
  if (requestedTarget !== 'static' && requestedTarget !== 'php') {
    console.error('vesk deploy: --target must be static or php');
    process.exit(1);
  }
  const outIdx = rest.indexOf('--out');
  const zipOut = outIdx !== -1 ? String(rest[outIdx + 1] || '') : '';
  const wantZip = rest.includes('--zip') || !!zipOut;
  const skipBuild = rest.includes('--skip-build');

  if (!skipBuild) {
    const { spawnSync } = await import('node:child_process');
    const cliEntry = process.argv[1] || '';
    const isTs = cliEntry.endsWith('.ts') || cliEntry.endsWith('.mts');
    const r = isTs
      ? spawnSync('npx', ['tsx', cliEntry, 'build', '--target', requestedTarget], { stdio: 'inherit', cwd: projectDir, env: process.env })
      : spawnSync(process.execPath, [cliEntry, 'build', '--target', requestedTarget], { stdio: 'inherit', cwd: projectDir, env: process.env });
    if (r.status !== 0) process.exit(r.status || 1);
  }

  const deployment = (((rawConfig as Record<string, unknown>).deployment || {}) as Record<string, unknown>);
  const distDir = resolve(projectDir, String(deployment.output || (requestedTarget === 'php' ? 'dist-php' : 'dist-static')));
  if (!existsSync(distDir)) {
    console.error(`vesk deploy: expected output directory not found: ${distDir}`);
    process.exit(1);
  }

  if (wantZip) {
    const zipPath = resolve(projectDir, zipOut || (requestedTarget === 'php' ? 'vesk-php-deploy.zip' : 'vesk-static-deploy.zip'));
    if (existsSync(zipPath)) rmSync(zipPath);
    const script = `import os,zipfile,sys
root=sys.argv[1]; out=sys.argv[2]
with zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED) as z:
  for base,_,files in os.walk(root):
    for f in files:
      p=os.path.join(base,f)
      z.write(p, os.path.relpath(p, root))
print(out)`;
    const py = spawnSync('python3', ['-c', script, distDir, zipPath], { stdio: 'inherit' });
    if (py.status !== 0) {
      console.error('vesk deploy: failed to create zip (python3 required)');
      process.exit(py.status || 1);
    }
    console.error(`vesk deploy: zip → ${zipPath}`);
  } else {
    console.error(`vesk deploy: package ready → ${distDir}`);
  }
}

if (cmd === 'deploy') {
  await cmdDeploy(process.argv.slice(2));
  process.exit(0);
}

if (cmd === 'build') {
  const projectDir = process.cwd();
  const rawConfig = (await loadConfig(projectDir) || {}) as Record<string, unknown>;
  const { appDir: appDirPath, publicDir, outDir } = resolveProjectDirs(projectDir, rawConfig);

  if (!existsSync(appDirPath)) {
    console.error(`vesk build: no app directory found in ${projectDir} (config appDir: ${rawConfig.appDir ?? './app'})`);
    process.exit(1);
  }

  const restArgs = process.argv.slice(3);
  const force = wantsForce(restArgs);
  const seo = restArgs.includes('--seo');
  const strict = !restArgs.includes('--no-strict');

  const platformIdx = restArgs.indexOf('--platform');
  const platform = platformIdx !== -1 ? restArgs[platformIdx + 1] : undefined;

  const targetIdx = restArgs.indexOf('--target');
  const requestedTargetRaw = targetIdx !== -1
    ? String(restArgs[targetIdx + 1] || '')
    : (typeof (rawConfig as Record<string, unknown>).deployment === 'object' && (rawConfig as Record<string, unknown>).deployment && typeof (((rawConfig as Record<string, unknown>).deployment as Record<string, unknown>).target) === 'string'
      ? String((((rawConfig as Record<string, unknown>).deployment as Record<string, unknown>).target))
      : 'node');
  const requestedTarget = requestedTargetRaw === 'edge.i' ? 'edge' : requestedTargetRaw;
  const allowedTargets = new Set(['node', 'edge', 'static', 'php']);
  if (!allowedTargets.has(requestedTarget)) {
    console.error(`vesk build: unknown --target "${requestedTargetRaw}" (expected node|edge|edge.i|static|php)`);
    process.exit(1);
  }
  const target = requestedTarget as 'node' | 'edge' | 'static' | 'php';

  const config = rawConfig;
  const plugins = config.plugins || [];
  const mdCfg = config.md;
  const deployment = (rawConfig as Record<string, unknown>).deployment && typeof (rawConfig as Record<string, unknown>).deployment === 'object'
    ? ((rawConfig as Record<string, unknown>).deployment as Record<string, unknown>)
    : {};
  const deployOutDirDefault = target === 'php' ? 'dist-php' : 'dist-static';
  const buildOutDirDefault = target === 'php' ? '.vesk-build-php' : '.vesk-build-static';
  const outDirForBuild = (target === 'static' || target === 'php')
    ? resolve(projectDir, buildOutDirDefault)
    : outDir;
  const opts: Record<string, unknown> = { outDir: outDirForBuild, publicDir, plugins, seo, strictSeo: strict, strict, codeSplit: !restArgs.includes('--skip-split'), target };
  if (mdCfg) opts.md = mdCfg;
  if (config.routeDataCache !== undefined) opts.routeDataCache = config.routeDataCache;
  if (platform) opts.platform = platform;
  opts.config = config;
  if (Object.keys(deployment).length > 0) opts.deployment = deployment;
  if (typeof deployment.basePath === 'string') opts.basePath = deployment.basePath;
  if (target === 'static' || target === 'php') {
    const configuredOutput = typeof deployment.output === 'string' ? deployment.output : '';
    const configuredTarget = typeof deployment.target === 'string' ? deployment.target : '';
    const useConfiguredOutput = configuredOutput && (!configuredTarget || configuredTarget === target);
    opts.deployOutDir = resolve(projectDir, useConfiguredOutput ? configuredOutput : deployOutDirDefault);
  }
  // `ssg: {}` in the config turns on prerendering (the option is boolean).
  if (config.ssg !== undefined && config.ssg !== false) opts.ssg = true;

  try {
    await typecheckBeforeBuild(projectDir, strict);
    if (force) {
      const intelligenceCacheDir = (rawConfig.intelligence as { cacheDir?: string } | undefined)?.cacheDir;
      const cleared = clearVeskCaches({ projectDir, outDir, intelligenceCacheDir, includeBuildOutput: true });
      console.error(`vesk build: --force cleared ${cleared.length > 0 ? cleared.join(', ') : 'no caches'}`);
    }
    await build(appDirPath, opts);
    if (target === 'php') {
      const { preparePhpDatabase } = await import('./php-db');
      const deployOutDir = typeof opts.deployOutDir === 'string'
        ? opts.deployOutDir
        : resolve(projectDir, 'dist-php');
      const database = await preparePhpDatabase(projectDir, deployOutDir);
      if (database) console.error(`vesk build: PHP database ready (${database.driver}): ${database.databaseUrl}`);
    }
    const { drainMdHtmlWarnings } = await import('@vesk/runtime/src/md') as { drainMdHtmlWarnings: () => Array<{ tag: string }> };
    const drained = drainMdHtmlWarnings();
    if (drained.length > 0) {
      const byTag = new Map<string, number>();
      for (const w of drained) byTag.set(w.tag, (byTag.get(w.tag) || 0) + 1);
      const tags = [...byTag.entries()].map(([t, n]) => `<${t}>×${n}`).join(', ');
      console.error(`vesk build: markdown raw-HTML passthrough — ${drained.length} occurrence(s): ${tags}`);
      console.error('vesk build: only render trusted markdown as HTML. Policy: md.html in vesk.config.ts.');
    }
    console.error('vesk build: done');
  } catch (e) {
    const err = e as Error & { name?: string; file?: string; line?: number; column?: number; code?: string; toString?: () => string };
    // VeskError already formats file + line + code frame in its toString()
    if (err && err.name === 'VeskError' && typeof err.toString === 'function') {
      const vesErr = err as unknown as { toString: () => string };
      // Use VeskError's rich formatting which includes file, line/col and 5 lines before/after
      try {
        const { VeskError: VE } = await import('@vesk/compiler/src/errors') as { VeskError: new (...args: unknown[]) => Error };
        if (err instanceof (VE as unknown as { new(): Error })) {
          console.error((err as unknown as { toString(): string }).toString());
        } else {
          console.error((err as unknown as { toString(): string }).toString());
        }
      } catch {
        console.error((err as unknown as { toString(): string }).toString());
      }
    } else if (err && (err as unknown as { file?: string }).file) {
      const f = (err as unknown as { file: string; line?: number; column?: number; code?: string }).file;
      const l = (err as unknown as { line?: number }).line;
      const c = (err as unknown as { column?: number }).column;
      const code = (err as unknown as { code?: string }).code;
      const frame = (err as unknown as { frame?: string }).frame;
      let out = `vesk build: error — ${err.message}`;
      if (code) out = `vesk build: [${code}] ${err.message}`;
      if (f) out += `\n  File: ${f}${l ? `:${l}${c ? `:${c}` : ''}` : ''}`;
      if (frame) out += `\n\n${frame}`;
      console.error(out);
      if (err.stack) console.error(err.stack);
    } else {
      console.error(`vesk build: error — ${(e as Error).message}`);
      if ((e as Error).stack) console.error((e as Error).stack);
    }
    process.exit(1);
  }
  process.exit(0);
}

if (cmd === 'seo') {
  const projectDir = process.cwd();
  const { appDir: appDirPath } = resolveProjectDirs(projectDir, (await loadConfig(projectDir) || {}) as Record<string, unknown>);
  if (!existsSync(appDirPath)) {
    console.error(`vesk seo: no app directory found in ${projectDir}`);
    process.exit(1);
  }

  const strict = args.includes('--strict');
  const audit = runSeoAudit(appDirPath);
  if (strict && audit.errors > 0) {
    console.error(`vesk seo: failed with ${audit.errors} error(s)`);
    process.exit(1);
  }
  process.exit(0);
}

if (cmd === 'typecheck') {
  const projectDir = process.cwd();
  const { appDir: appDirPath } = resolveProjectDirs(projectDir, (await loadConfig(projectDir) || {}) as Record<string, unknown>);
  if (!existsSync(appDirPath)) {
    console.error(`vesk typecheck: no app directory found in ${projectDir}`);
    process.exit(1);
  }

  const { typecheckProject, formatTypecheckErrors, formatTypecheckWarnings } = await import('@vesk/compiler/src/typecheck');
  const strict = !args.includes('--no-strict');
  const result = typecheckProject(projectDir, { strict });

  if (result.warnings.length > 0) {
    console.error(`vesk typecheck: ${result.warnings.length} warning(s):`);
    console.error(formatTypecheckWarnings(result.warnings));
    console.error('');
  }
  if (result.errors.length > 0) {
    console.error(`vesk typecheck: ${result.errors.length} error(s):`);
    console.error(formatTypecheckErrors(result.errors));
    process.exit(1);
  }
  console.error(
    `vesk typecheck: no type errors found${result.warnings.length > 0 ? ` (${result.warnings.length} warning(s))` : ''}`
  );
  process.exit(0);
}

if (cmd === 'start') {
  const projectDir = process.cwd();
  const config = (await loadConfig(projectDir) || {}) as Record<string, unknown>;
  const { outDir } = resolveProjectDirs(projectDir, config);
  const port = parsePortArg(args);
  const host = parseHostArg(args);
  const targetArg = (() => {
    const eq = args.find((a) => a.startsWith('--target='));
    if (eq) return eq.slice('--target='.length);
    const i = args.indexOf('--target');
    if (i >= 0 && args[i + 1] && !args[i + 1]!.startsWith('-')) return args[i + 1];
    return undefined;
  })();
  const deployment = (config as { deployment?: { output?: { dir?: string }; target?: string } }).deployment;
  const phpDir = resolve(
    projectDir,
    (targetArg === 'php' || deployment?.target === 'php') ? (deployment?.output?.dir || 'dist-php') : 'dist-php',
  );
  const hasNodeBuild = existsSync(outDir);
  const hasPhpBuild = existsSync(join(phpDir, 'index.php'));

  if (targetArg === 'php' || (!hasNodeBuild && hasPhpBuild)) {
    if (!hasPhpBuild) {
      console.error(`vesk start: no PHP build found at ${phpDir} — run "vesk build --target php" first.`);
      process.exit(1);
    }
    const phpBin = process.env.VESK_PHP_BIN || 'php';
    // All interfaces by default (dev/prod parity); `-H 127.0.0.1` for local-only.
    const bindHost = host || '0.0.0.0';
    console.error(`vesk start: serving PHP build at \x1b[36mhttp://${bindHost}:${port}\x1b[0m \x1b[2m(dir: ${phpDir})\x1b[0m`);
    if (bindHost === '0.0.0.0' || bindHost === '::') {
      for (const ip of networkIPv4Addresses()) {
        console.error(`vesk start: network:   \x1b[36mhttp://${ip}:${port}\x1b[0m`);
      }
    }
    const child = spawn(phpBin, ['-d', 'enable_post_data_reading=0', '-S', `${bindHost}:${port}`, 'index.php'], {
      cwd: phpDir,
      stdio: 'inherit',
      env: process.env,
    });
    child.on('error', (err) => {
      console.error(`vesk start: failed to launch PHP (${phpBin}): ${err.message}`);
      process.exit(1);
    });
    child.on('exit', (code, signal) => {
      process.exit(code ?? (signal ? 1 : 0));
    });
    await new Promise(() => {});
  }

  if (!hasNodeBuild) {
    console.error(`vesk start: no build found at ${outDir} — run "vesk build" first.`);
    process.exit(1);
  }

  startProdServer(outDir, { port, host });
  await new Promise(() => {});
}

if (cmd === 'init') {
  const projectDir = process.cwd();
  const { appDir: appDirPath } = resolveProjectDirs(projectDir, (await loadConfig(projectDir) || {}) as Record<string, unknown>);
  const target = join(appDirPath, 'global.css');
  if (existsSync(target)) {
    console.error(`vesk init: ${target} already exists — skipping`);
    process.exit(0);
  }
  mkdirSync(appDirPath, { recursive: true });
  writeFileSync(target, [
    `@import 'tailwindcss';`,
    ``,
    `@layer base {`,
    `\thtml { scroll-behavior: smooth; }`,
    `}`,
    ``,
  ].join('\n'));
  console.error(`vesk init: created ${target}`);
  process.exit(0);
}

if (cmd === 'migrate') {
  const projectDir = process.cwd();
  const { runMigrate } = await import('./migrate.js') as typeof import('./migrate.js');
  const { CODEMODS } = await import('./codemods.js') as typeof import('./codemods.js');
  const { version: cliVersion } = JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf-8')) as { version: string };

  if (args.includes('--list')) {
    console.error('vesk migrate: available codemods');
    for (const c of CODEMODS) {
      console.error(`  ${c.id.padEnd(22)} ${c.from} -> ${c.to}`);
      console.error(`  ${' '.repeat(22)} ${c.describe}`);
    }
    process.exit(0);
  }

  const flag = (name: string): string | undefined => {
    const i = args.indexOf(`--${name}`);
    if (i >= 0 && args[i + 1] && !args[i + 1].startsWith('-')) return args[i + 1];
    const inline = args.find((a) => a.startsWith(`--${name}=`));
    return inline ? inline.slice(name.length + 3) : undefined;
  };
  const only = args.filter((a) => a.startsWith('--') && !a.includes('=') && CODEMODS.some((c) => c.id === a.slice(2))).map((a) => a.slice(2));

  const report = runMigrate({
    projectDir,
    cliVersion,
    from: flag('from'),
    to: flag('to'),
    only,
    dryRun: args.includes('--dry-run'),
  });

  console.error(`vesk migrate: ${report.from} (${report.fromSource}) -> ${report.to}`);
  console.error(`  codemods: ${report.codemods.length > 0 ? report.codemods.join(', ') : 'none'}`);
  for (const n of report.notes) console.error(`  ${n}`);
  for (const s of report.skipped) console.error(`  skipped ${s}`);
  if (report.filesChanged.length === 0) {
    console.error('  nothing to change');
    process.exit(0);
  }
  const verb = report.dryRun ? 'would change' : 'changed';
  console.error(`  ${verb} ${report.filesChanged.length} file(s): ${report.filesChanged.join(', ')}`);
  if (report.dryRun) console.error('  (dry run — re-run without --dry-run to apply)');
  process.exit(0);
}

if (cmd === 'inspect') {
  const projectDir = process.cwd();
  const config = (await loadVeskConfig(projectDir) || {}) as Record<string, unknown>;
  const { appDir: appDirPath } = resolveProjectDirs(projectDir, config);
  const intelligenceConfig = (config.intelligence ?? {}) as { cacheDir?: string; exclude?: string[] };
  const docsConfig = config.docs && typeof config.docs === 'object' ? (config.docs as { auth?: { defaultScheme?: string } }) : null;
  const { analyzeProject, inspect, formatInspection } = await import('@vesk/docs') as {
    analyzeProject: (options: { projectRoot: string; appDir: string; cacheDir?: string; exclude?: string[]; defaultSecurityScheme?: string }) => import('@vesk/docs').ProjectIntelligence;
    inspect: (intelligence: import('@vesk/docs').ProjectIntelligence, query: string | null) => import('@vesk/docs').InspectResult;
    formatInspection: (result: import('@vesk/docs').InspectResult, json: boolean) => string;
  };
  const intelligence = analyzeProject({
    projectRoot: projectDir,
    appDir: appDirPath,
    cacheDir: intelligenceConfig.cacheDir,
    exclude: intelligenceConfig.exclude,
    defaultSecurityScheme: docsConfig?.auth?.defaultScheme,
  });
  const query = args.slice(1).filter((arg) => !arg.startsWith('--')).join(' ').trim() || null;
  process.stdout.write(formatInspection(inspect(intelligence, query), args.includes('--json')));
  process.exit(0);
}

if (cmd === 'dev') {
  const projectDir = process.cwd();
  const { appDir: appDirPath, publicDir } = resolveProjectDirs(projectDir, (await loadConfig(projectDir) || {}) as Record<string, unknown>);
  const port = parsePortArg(args);
  const host = parseHostArg(args);
  const force = wantsForce(args);

  if (!existsSync(appDirPath)) {
    console.error(`vesk: no app/ directory found in ${projectDir}`);
    console.error('Run "npx create-vesk@latest <project-name>" first');
    process.exit(1);
  }

  const config = (await loadConfig(projectDir)) as Record<string, unknown>;
  setRuntimeModule(__veskRuntime);
  try {
    const { configureMd } = await import('@vesk/runtime/src/md') as { configureMd: (p?: unknown) => void };
    configureMd(config.md as Record<string, unknown> | undefined);
  } catch {}
  await startDevServer(port, projectDir, config, host, force);
}
