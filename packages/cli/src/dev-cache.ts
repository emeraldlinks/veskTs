import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { ChunkEntry, ClientBundleCache, ClientBundleFileEntry } from '@vesk/adapter/src/types';
import type { RouteNode } from '@vesk/compiler/src/types';

export const DEV_CACHE_VERSION = 2;

const INFRA_FILES = [
  'package.json',
  'package-lock.json',
  'npm-shrinkwrap.json',
  'pnpm-lock.yaml',
  'yarn.lock',
  'bun.lockb',
  'bun.lock',
  'vesk.config.ts',
  'vesk.config.js',
  'vesk.config.mjs',
  'vesk.config.cjs',
  'tsconfig.json',
  'jsconfig.json',
];

const SOURCE_DIRS = [
  'components',
  'mock',
  'lib',
  'hooks',
  'types',
  'plugins',
  'src/components',
  'src/mock',
  'src/lib',
  'src/hooks',
  'src/types',
];

const SOURCE_EXTENSIONS = ['.vsk', '.ts', '.tsx', '.js', '.jsx', '.vue', '.svelte', '.md'];

const COMPILER_DIST_FILES = ['client-codegen.js', 'server-jsgen.js', 'server-utils.js'];

export interface DevBundleCacheData {
  version: typeof DEV_CACHE_VERSION;
  key: string;
  sourceKey: string;
  main: string;
  chunks: ChunkEntry[];
  files?: Array<[string, ClientBundleFileEntry]>;
}

export interface DevCacheKeyInput {
  projectDir: string;
  appDir: string;
  routeTree: RouteNode[];
  routeDataCache?: number | boolean;
}

function isSourceFile(name: string): boolean {
  return SOURCE_EXTENSIONS.some((ext) => name.endsWith(ext));
}

function sourceDirectories(projectDir: string, appDir: string): string[] {
  const dirs = [appDir];
  for (const dir of SOURCE_DIRS) {
    const full = join(projectDir, dir);
    if (full !== appDir && !dirs.includes(full)) dirs.push(full);
  }
  return dirs;
}

function routeTreeSignature(nodes: RouteNode[]): string {
  const parts: string[] = [];
  const visit = (node: RouteNode): void => {
    const { chunk: _chunk, chunkError: _chunkError, children, ...stable } = node;
    parts.push(JSON.stringify(stable));
    for (const child of children ?? []) visit(child);
  };
  for (const node of nodes) visit(node);
  return parts.join('\n');
}

function compilerFingerprint(projectDir: string): string {
  const roots = [projectDir, process.cwd()].filter((root, i, all) => all.indexOf(root) === i);
  for (const root of roots) {
    const pkg = join(root, 'node_modules', '@vesk', 'compiler', 'package.json');
    if (!existsSync(pkg)) continue;
    const parts = [`package:${readFileSync(pkg, 'utf8')}`];
    for (const name of COMPILER_DIST_FILES) {
      const file = join(root, 'node_modules', '@vesk', 'compiler', 'dist', name);
      try {
        const st = statSync(file);
        parts.push(`${name}:${st.mtimeMs}:${st.size}`);
      } catch {
        /* best effort */
      }
    }
    return parts.join('\n');
  }
  return 'compiler:unknown';
}

/**
 * Source fingerprint used only to decide whether emitted chunks in the cache
 * are still byte-fresh. The bundle ENTRY key deliberately does not include
 * source mtimes: an edit changes a route chunk, not the route tree, and making
 * every save invalidate the whole entry is what turned the next restart into a
 * full-app rebuild.
 */
export function computeDevSourceKey(projectDir: string, appDir: string): string {
  const parts: string[] = [];
  const walk = (dir: string): void => {
    let entries: string[] = [];
    try {
      entries = readdirSync(dir);
    } catch {
      return;
    }
    for (const name of entries.sort()) {
      if (name === 'node_modules' || name.startsWith('.')) continue;
      const p = join(dir, name);
      let st;
      try {
        st = statSync(p);
      } catch {
        continue;
      }
      if (st.isDirectory()) {
        walk(p);
        continue;
      }
      if (!isSourceFile(name)) continue;
      parts.push(`${p}:${st.mtimeMs}:${st.size}`);
    }
  };
  for (const dir of sourceDirectories(projectDir, appDir)) walk(dir);
  return createHash('sha256').update(parts.join('\n')).digest('hex').slice(0, 32);
}

/**
 * Infrastructure key: package/lock/config/compiler/route structure. These are
 * the inputs that determine the entry bundle's shape and chunk URLs. Source
 * contents are validated separately (per chunk/file) so editing a component
 * does not force a cold full-app walk on the next `vesk dev`.
 */
export function computeDevInfraKey(input: DevCacheKeyInput): string {
  const { projectDir, appDir, routeTree, routeDataCache } = input;
  const parts: string[] = [
    `version:${DEV_CACHE_VERSION}`,
    `flags:routeDataCache=${String(routeDataCache)}`,
    `routes:${routeTreeSignature(routeTree)}`,
    compilerFingerprint(projectDir),
  ];
  for (const name of INFRA_FILES) {
    const file = join(projectDir, name);
    try {
      parts.push(`${name}:${readFileSync(file, 'utf8')}`);
    } catch {
      /* absent */
    }
  }
  return createHash('sha256').update(parts.join('\n')).digest('hex').slice(0, 32);
}

export function computeDevCacheKeys(input: DevCacheKeyInput): { key: string; sourceKey: string } {
  return {
    key: computeDevInfraKey(input),
    sourceKey: computeDevSourceKey(input.projectDir, input.appDir),
  };
}

export function readDevBundleCache(
  file: string,
  expectedKey: string,
  validateMain: (main: string) => boolean,
): DevBundleCacheData | null {
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8')) as Partial<DevBundleCacheData>;
    if (parsed.version !== DEV_CACHE_VERSION) return null;
    if (parsed.key !== expectedKey) return null;
    if (typeof parsed.main !== 'string' || !validateMain(parsed.main)) return null;
    if (typeof parsed.sourceKey !== 'string' || !Array.isArray(parsed.chunks)) return null;
    const files = Array.isArray(parsed.files) ? parsed.files.filter(isCacheFilePair) : undefined;
    return {
      version: DEV_CACHE_VERSION,
      key: parsed.key,
      sourceKey: parsed.sourceKey,
      main: parsed.main,
      chunks: parsed.chunks,
      ...(files ? { files } : {}),
    };
  } catch {
    return null;
  }
}

function isCacheFilePair(value: unknown): value is [string, ClientBundleFileEntry] {
  if (!Array.isArray(value) || value.length !== 2) return false;
  const [file, entry] = value as [unknown, unknown];
  if (typeof file !== 'string' || !entry || typeof entry !== 'object') return false;
  const e = entry as ClientBundleFileEntry;
  return typeof e.mtimeMs === 'number' && typeof e.size === 'number' && Array.isArray(e.imports);
}

export function hydrateBundleCache(cache: ClientBundleCache, data: DevBundleCacheData | null): void {
  if (!data?.files) return;
  for (const [file, entry] of data.files) cache.files.set(file, entry);
}

/**
 * Persist only chunks this session knows are fresh. After a source edit a
 * restored cache still holds the old body for unvisited routes; writing those
 * back under the current source key would make the next restart label stale
 * code as current.
 */
export function collectFreshChunks(
  chunks: Iterable<[string, string]>,
  sharedName: string,
  routeForChunk: (name: string) => string | null,
  built: Set<string>,
): ChunkEntry[] {
  const out: ChunkEntry[] = [];
  for (const [url, code] of chunks) {
    const name = url.slice(url.lastIndexOf('/') + 1);
    if (name !== sharedName) {
      const fullPath = routeForChunk(name);
      if (!fullPath || !built.has(fullPath)) continue;
    }
    out.push({ name, code });
  }
  return out;
}

export function writeDevBundleCache(file: string, data: DevBundleCacheData): void {
  try {
    mkdirSync(dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(data), 'utf8');
    renameSync(tmp, file);
  } catch {
    /* cache is an optimization; a failure must never break the dev server */
  }
}
