import { extname } from 'node:path';
import { createRequire } from 'node:module';

type TransformResult = { code: string; map?: string; warnings?: unknown[] };
type EsbuildLike = {
  transform(input: string, options?: any): Promise<TransformResult>;
  transformSync?(input: string, options?: any): TransformResult;
};

type EsbuildModule = {
  transform?: unknown;
  transformSync?: unknown;
  default?: { transform?: unknown; transformSync?: unknown };
};

/**
 * Dynamic `import('esbuild')` can hand back a namespace with `transform` on the
 * object or wrapped under `default`, depending on loader/interop state. Cache a
 * validated, normalized API instead of whichever shape arrived first — a
 * stale wrapped module otherwise makes every later transform fail with
 * `m.transform is not a function`.
 */
export function esbuildTransformApiOf(module: unknown): EsbuildLike | null {
  const mod = module as EsbuildModule | null | undefined;
  if (!mod) return null;
  type EsbuildFn = (...args: any[]) => Promise<TransformResult>;
  type SyncFn = (...args: any[]) => TransformResult;
  const pick = (key: 'transform' | 'transformSync'): { fn: EsbuildFn | SyncFn; owner: unknown } | null => {
    const direct = mod[key];
    if (typeof direct === 'function') return { fn: direct as EsbuildFn | SyncFn, owner: mod };
    const fallback = mod.default?.[key];
    return typeof fallback === 'function' ? { fn: fallback as EsbuildFn | SyncFn, owner: mod.default } : null;
  };
  const transform = pick('transform');
  if (!transform) return null;
  const sync = pick('transformSync');
  return {
    transform: (input: string, options?: any) => (transform.fn as EsbuildFn).call(transform.owner, input, options),
    transformSync: sync
      ? (input: string, options?: any) => (sync.fn as SyncFn).call(sync.owner, input, options)
      : undefined,
  };
}

let _native: EsbuildLike | null = null;
let _nativeDead = process.env.VESK_NO_NATIVE_ESBUILD === 'true';
let _wasm: EsbuildLike | null = null;
let _wasmReady: Promise<EsbuildLike> | null = null;

function isNativeUnavailable(msg: string): boolean {
  return msg.includes('SIGILL') || msg.includes('illegal hardware instruction') || msg.includes('cannot execute binary file') || msg.includes('esbuild native timeout');
}

async function loadNative() {
  if (_native || _nativeDead) return;
  try {
    const api = esbuildTransformApiOf(await import('esbuild'));
    if (api) {
      _native = api;
    } else {
      _nativeDead = true;
    }
  } catch {
    // native esbuild not installed — wasm handles it
  }
}

async function getWasm(): Promise<EsbuildLike> {
  if (_wasm) return _wasm;
  if (!_wasmReady) {
    _wasmReady = import('esbuild-wasm').then((m) => {
      const api = esbuildTransformApiOf(m);
      if (!api) {
        _wasmReady = null;
        throw new Error('esbuild-wasm did not expose transform()');
      }
      _wasm = api;
      return _wasm;
    }).catch((e) => {
      _wasmReady = null;
      throw new Error(`esbuild-wasm not available — install it with: npm install esbuild-wasm (underlying: ${e instanceof Error ? e.message : String(e)})`);
    });
  }
  return _wasmReady;
}

async function withNativeFallback<T>(op: (m: EsbuildLike) => Promise<T>): Promise<T> {
  await loadNative();
  if (_native && !_nativeDead) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        op(_native),
        new Promise<T>((_, reject) => {
          timer = setTimeout(() => reject(new Error('esbuild native timeout')), 120000);
          timer.unref();
        }),
      ]);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (isNativeUnavailable(msg)) {
        console.warn('vesk: native esbuild failed, falling back to esbuild-wasm:', msg);
        _nativeDead = true;
      } else {
        throw e;
      }
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
  const wasm = await getWasm();
  return op(wasm);
}

export type TsLoader = 'ts' | 'tsx' | 'js' | 'jsx' | 'mts' | 'cts';

export function loaderForPath(filename: string): TsLoader {
  const ext = extname(filename).toLowerCase();
  if (ext === '.tsx') return 'tsx';
  if (ext === '.jsx') return 'jsx';
  if (ext === '.mts') return 'mts';
  if (ext === '.cts') return 'cts';
  if (ext === '.js' || ext === '.mjs' || ext === '.cjs') return 'js';
  return 'ts';
}

export interface TransformTsOptions {
  filename?: string;
  loader?: TsLoader;
  target?: string;
  sourcemap?: boolean | 'inline' | 'external';
  format?: 'esm' | 'cjs' | 'iife';
}

export async function transformTsModule(code: string, options: TransformTsOptions = {}): Promise<string> {
  const loader = options.loader ?? loaderForPath(options.filename ?? 'module.ts');
  const result = await withNativeFallback((m) => m.transform(code, {
    loader,
    format: options.format ?? 'esm',
    target: options.target ?? 'node20',
    sourcemap: options.sourcemap ?? false,
    sourcefile: options.filename,
    legalComments: 'none',
  }));
  return result.code;
}

export function transformTsModuleSync(code: string, options: TransformTsOptions = {}): string {
  const loader = options.loader ?? loaderForPath(options.filename ?? 'module.ts');
  if (_nativeDead) {
    throw new Error(`Synchronous TypeScript transform unavailable (native esbuild disabled). Preload this module through async SSR loading: ${options.filename || '<unknown>'}`);
  }
  if (!_native) {
    try {
      const req = createRequire(import.meta.url);
      const api = esbuildTransformApiOf(req('esbuild'));
      if (!api) throw new Error('esbuild.transform missing');
      _native = api;
    } catch (e) {
      throw new Error(`Synchronous TypeScript transform unavailable. Preload this module through async SSR loading: ${options.filename || '<unknown>'} (${e instanceof Error ? e.message : String(e)})`);
    }
  }
  if (typeof _native.transformSync !== 'function') {
    throw new Error(`Synchronous TypeScript transform unavailable: esbuild.transformSync missing for ${options.filename || '<unknown>'}`);
  }
  const result = _native.transformSync(code, {
    loader,
    format: options.format ?? 'esm',
    target: options.target ?? 'node20',
    sourcemap: options.sourcemap ?? false,
    sourcefile: options.filename,
    legalComments: 'none',
  });
  return result.code as string;
}
