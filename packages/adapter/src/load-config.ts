/**
 * Shared `vesk.config.{ts,js}` loader for the CLI and the production server.
 *
 * TS configs are transpiled to ESM and evaluated from a temp module rooted
 * inside the project (`.vesk/`) so bare package imports (`@vesk/plugin-*`)
 * resolve against the project's own `node_modules`. `@vesk/compiler` imports
 * are stripped and the helpers injected via `globalThis.__vesk_inject` so the
 * running CLI/adapter's own compiler build is used regardless of which version
 * the project has installed.
 */
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import * as compilerConfig from '@vesk/compiler/src/config';
import { defineConfig, definePlugin, preset, validateConfig } from '@vesk/compiler/src/config';
import { parseGeneratedJs } from '@vesk/compiler/src/parser';
import type { VeskConfig } from '@vesk/compiler/src/types';

export async function loadVeskConfig(projectDir: string): Promise<VeskConfig | undefined> {
  const jsPath = join(projectDir, 'vesk.config.js');
  const tsPath = join(projectDir, 'vesk.config.ts');
  let configPath: string | null = null;
  if (existsSync(jsPath)) configPath = jsPath;
  else if (existsSync(tsPath)) configPath = tsPath;
  if (!configPath) return undefined;

  let raw: unknown;
  if (configPath.endsWith('.ts')) {
    const { transpile } = await import('typescript');
    const src = readFileSync(configPath, 'utf-8');
    let js = transpile(src, { module: 99, target: 99 });

    const inject: Record<string, unknown> = { defineConfig, definePlugin, preset };
    const projectRequire = createRequire(join(projectDir, 'package.json'));
    const ast = parseGeneratedJs(js);
    if (ast) {
      const ranges: Array<[number, number]> = [];
      for (const raw of ast.body) {
        const node = raw as unknown as Record<string, unknown>;
        if (node.type !== 'ImportDeclaration') continue;
        if (typeof node.start !== 'number' || typeof node.end !== 'number') continue;
        const source = node.source as { value?: unknown } | undefined;
        const specifier = typeof source?.value === 'string' ? source.value : '';
        const specs = (node.specifiers as unknown as Record<string, unknown>[] | undefined) ?? [];
        if (specs.length === 0) continue;
        if (node.importKind !== 'type' && specs.some((s) => s.importKind !== 'type')) {
          const mod = specifier === '@vesk/compiler'
            ? compilerConfig as unknown as Record<string, unknown>
            : await import(pathToFileURL(projectRequire.resolve(specifier)).href) as Record<string, unknown>;
          for (const spec of specs) {
            if (spec.importKind === 'type') continue;
            const local = (spec.local as { name?: unknown } | undefined)?.name;
            if (typeof local !== 'string') continue;
            if (spec.type === 'ImportNamespaceSpecifier') {
              inject[local] = mod;
            } else if (spec.type === 'ImportDefaultSpecifier') {
              inject[local] = mod.default ?? mod;
            } else {
              const imported = (spec.imported as { name?: unknown; value?: unknown } | undefined);
              const name = typeof imported?.name === 'string' ? imported.name : imported?.value;
              if (typeof name === 'string') inject[local] = mod[name];
            }
          }
        }
        let cut = node.end;
        if (js[cut] === ';') cut++;
        if (js.startsWith('\r\n', cut)) cut += 2;
        else if (js[cut] === '\n' || js[cut] === '\r') cut++;
        ranges.push([node.start, cut]);
      }
      ranges.sort((a, b) => b[0] - a[0]);
      for (const [start, end] of ranges) js = js.slice(0, start) + js.slice(end);
    }

    const injectKeys = Object.keys(inject);
    js = `const {${injectKeys.join(',')}} = globalThis.__vesk_inject;\n` + js;

    const tmpFile = join(projectDir, '.vesk', 'config.loader.tmp.mjs');
    mkdirSync(dirname(tmpFile), { recursive: true });
    writeFileSync(tmpFile, js, 'utf-8');
    (globalThis as Record<string, unknown>).__vesk_inject = inject;
    try {
      const mod = await import(`${pathToFileURL(tmpFile).href}?t=${Date.now()}`);
      raw = (mod as { default?: unknown }).default;
    } finally {
      delete (globalThis as Record<string, unknown>).__vesk_inject;
    }
  } else {
    const mod = await import(`${pathToFileURL(configPath).href}?t=${Date.now()}`);
    raw = (mod as { default?: unknown }).default;
  }

  if (typeof raw === 'function') raw = (raw as () => unknown)();
  const config = (typeof defineConfig === 'function' ? defineConfig(raw as VeskConfig) : raw) as VeskConfig;
  if (typeof validateConfig === 'function') validateConfig(config);
  return config;
}