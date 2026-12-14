import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..', '..', '..');

export function isMonorepoRoot(rootDir: string): boolean {
  return existsSync(join(rootDir, 'packages', 'compiler', 'src'))
    && existsSync(join(rootDir, 'packages', 'docs', 'src'))
    && existsSync(join(rootDir, 'packages', 'docs', 'scripts', 'copy-swagger-ui.mjs'));
}

export function isBuildPackagesSource(importPath: string): boolean {
  return importPath.endsWith('build-packages.ts');
}

interface PackageBuild {
  name: string;
  entry: string;
  serverEntry?: string;
  copy?: Array<{ from: string; to: string }>;
  extraExports?: Record<string, { types: string; default: string }>;
}

const PACKAGES: Record<string, PackageBuild> = {
  // types first — it is a dependency-free leaf that compiler and adapter
  // import for their shared type definitions.
  types: { name: '@vesk/types', entry: 'index' },
  runtime: { name: '@vesk/runtime', entry: 'index-client', serverEntry: 'index-server' },
  compiler: {
    name: '@vesk/compiler',
    entry: 'index',
    copy: [{ from: 'src/acorn-ts-plugin', to: 'acorn-ts-plugin' }],
  },
  docs: { name: '@vesk/docs', entry: 'index' },
  // php-api before adapter — the adapter's PHP target dynamically imports it.
  'php-api': {
    name: '@vesk/php-api',
    entry: 'index',
    extraExports: {
      './compiler': { types: './compiler.d.ts', default: './compiler.js' },
      './runtime': { types: './runtime.d.ts', default: './runtime.js' },
    },
  },
  // agentic before adapter — adapter's dev-server imports @vesk/agentic,
  // so agentic's dist types must exist first on fresh checkouts (CI).
  agentic: { name: '@vesk/agentic', entry: 'index' },
  adapter: { name: '@vesk/adapter', entry: 'index' },
  'lucide-vesk': { name: 'lucide-vesk', entry: 'index' },
  // plugins after types — they only import @vesk/types, and test-app's
  // vesk.config.ts imports them, so their dist must exist for e2e/dev
  // servers on fresh checkouts (CI).
  'plugin-pwa': { name: '@vesk/plugin-pwa', entry: 'index' },
  'plugin-tailwind': { name: '@vesk/plugin-tailwind', entry: 'index' },
  // The multipart plugin ships as a real published package: an app route imports
  // it by name, so its dist must exist for the API-function bundler to resolve it
  // on a fresh checkout (CI).
  'plugin-multipart': { name: '@vesk/plugin-multipart', entry: 'index' },
  // testing last — it depends on the compiler.
  testing: { name: '@vesk/testing', entry: 'index' },
};

function newestSourceMtime(srcDir: string): number {
  let newest = 0;
  for (const name of readdirSync(srcDir)) {
    const p = join(srcDir, name);
    const st = statSync(p);
    if (st.isDirectory()) {
      newest = Math.max(newest, newestSourceMtime(p));
    } else if (st.isFile() && name.endsWith('.ts') && !name.endsWith('.test.ts')) {
      newest = Math.max(newest, st.mtimeMs);
    }
  }
  return newest;
}

function distStale(pkgDir: string, entry: string): boolean {
  const distIndex = join(pkgDir, 'dist', `${entry}.js`);
  if (!existsSync(distIndex)) return true;
  const distPkg = join(pkgDir, 'dist', 'package.json');
  const distStamp = Math.max(statSync(distIndex).mtimeMs, existsSync(distPkg) ? statSync(distPkg).mtimeMs : 0);
  return newestSourceMtime(join(pkgDir, 'src')) > distStamp;
}

function distPackageJson(pkgName: string, entry: string, serverEntry: string | undefined, version: string, extraExports?: Record<string, { types: string; default: string }>): string {
  const exports: Record<string, unknown> = {
    '.': { types: `./${entry}.d.ts`, default: `./${entry}.js` },
  };
  if (serverEntry) {
    exports['./client'] = { types: `./${entry}.d.ts`, default: `./${entry}.js` };
    exports['./server'] = { types: `./${serverEntry}.d.ts`, default: `./${serverEntry}.js` };
  }
  for (const [key, value] of Object.entries(extraExports || {})) {
    exports[key] = value;
  }
  exports['./src/*'] = './*.js';
  exports['./package.json'] = './package.json';
  return JSON.stringify({
    name: pkgName,
    version,
    type: 'module',
    main: `./${entry}.js`,
    types: `./${entry}.d.ts`,
    exports,
  }, null, 2) + '\n';
}

export function buildPackages(force = false, rootDir = root): void {
  if (!isMonorepoRoot(rootDir)) return;
  const swaggerAssets = spawnSync(process.execPath, [resolve(rootDir, 'packages', 'docs', 'scripts', 'copy-swagger-ui.mjs')], { stdio: 'inherit' });
  if (swaggerAssets.status !== 0) throw new Error('failed to copy Swagger UI assets for @vesk/docs');
  for (const [pkg, cfg] of Object.entries(PACKAGES)) {
    const pkgDir = resolve(rootDir, 'packages', pkg);
    if (!existsSync(join(pkgDir, 'src'))) continue;
    if (!force && !distStale(pkgDir, cfg.entry)) continue;

    console.log(`[build] ${cfg.name} -> tsc`);
    const tscBin = require.resolve('typescript/bin/tsc');
    const result = spawnSync(process.execPath, [tscBin, '-p', join(pkgDir, 'tsconfig.build.json')], {
      stdio: 'inherit',
    });
    if (result.status !== 0) {
      throw new Error(`tsc failed for ${cfg.name}`);
    }

    const distDir = join(pkgDir, 'dist');
    for (const c of cfg.copy || []) {
      const to = join(distDir, c.to);
      mkdirSync(dirname(to), { recursive: true });
      cpSync(join(pkgDir, c.from), to, { recursive: true });
    }

    const srcPkg = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf-8'));
    if (pkg === 'lucide-vesk') {
      // lucide-vesk has custom icons/* subpath — dist is package root for published files
      const lucideDistPkg = {
        name: srcPkg.name,
        version: srcPkg.version || '1.0.0',
        type: 'module' as const,
        main: './index.js',
        types: './index.d.ts',
        exports: {
          '.': { types: './index.d.ts', default: './index.js' },
          './icons/*': { types: './icons/*.d.ts', default: './icons/*.js' },
          './package.json': './package.json',
        },
      };
      writeFileSync(join(distDir, 'package.json'), JSON.stringify(lucideDistPkg, null, 2) + '\n');
    } else {
      writeFileSync(join(distDir, 'package.json'), distPackageJson(cfg.name, cfg.entry, cfg.serverEntry, srcPkg.version || '1.0.0', cfg.extraExports));
    }
    console.log(`[build] ${cfg.name} -> dist`);
  }
}

export function ensurePackagesBuilt(rootDir = root): void {
  buildPackages(false, rootDir);
}

const selfPath = fileURLToPath(import.meta.url);
if (isBuildPackagesSource(selfPath) && process.argv[1] && resolve(process.argv[1]) === selfPath) {
  buildPackages(process.argv.includes('--force'));
  // The CLI (`dist/cli.js`) is a single esbuild bundle that INLINES
  // `@vesk/compiler` and `@vesk/adapter`. Rebuilding only `packages/*/dist`
  // therefore leaves `vesk build` running a stale compiler — the exact reason
  // a bare-specifier SSR bundling fix did nothing on Vercel. When this script
  // is run directly (the documented post-compiler-edit command), re-bundle the
  // CLI too. The non-literal dynamic import keeps esbuild out of the CLI bundle
  // graph.
  if (isBuildPackagesSource(selfPath)) {
    const { bundleCli } = await import(new URL('./bundle-cli.ts', import.meta.url).href);
    await bundleCli();
  }
}
