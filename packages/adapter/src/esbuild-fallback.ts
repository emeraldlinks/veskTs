// esbuild access with a WASM fallback for machines where the native binary
// cannot run (older CPUs raise SIGILL, unsupported platforms skip install).
// `build()` and `transform()` are routed here. Synchronous compiler AST-strip
// paths still use the dependency-free `stripCodeTypes` (acorn-based), but file-
// level module preparation/SSR loading use this async transform for robust TS.
type EsbuildLike = {
  build(options: any): Promise<any>;
  transform(input: string, options?: any): Promise<any>;
};

type EsbuildModule = {
  build?: unknown;
  transform?: unknown;
  default?: { build?: unknown; transform?: unknown };
};

/**
 * Normalize the many shapes a dynamic `import()` can hand back.
 *
 * In a long-lived dev process `import('esbuild')` normally resolves to a
 * namespace whose `build`/`transform` are direct properties. Under load (or a
 * loader/interop change) the same module can arrive wrapped as `default`, and
 * the old code blindly cached it — every later chunk then failed with
 * `m.build is not a function`. Resolve either shape once, validate it, and let
 * an unusable native module fall through to wasm instead of poisoning the
 * cached module.
 */
export function esbuildApiOf(module: unknown): EsbuildLike | null {
  const mod = module as EsbuildModule | null | undefined;
  if (!mod) return null;
  type EsbuildFn = (...args: any[]) => Promise<any>;
  const pick = (key: 'build' | 'transform'): { fn: EsbuildFn; owner: unknown } | null => {
    const direct = mod[key];
    if (typeof direct === 'function') return { fn: direct as EsbuildFn, owner: mod };
    const fallback = mod.default?.[key];
    return typeof fallback === 'function' ? { fn: fallback as EsbuildFn, owner: mod.default } : null;
  };
  const build = pick('build');
  const transform = pick('transform');
  if (!build || !transform) return null;
  return {
    build: (options: any) => build.fn.call(build.owner, options),
    transform: (input: string, options?: any) => transform.fn.call(transform.owner, input, options),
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
    const api = esbuildApiOf(await import('esbuild'));
    if (api) {
      _native = api;
    } else {
      // Imported but not an esbuild API. Do not retry the same broken shape on
      // every chunk; wasm is the only usable path for this process.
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
      const api = esbuildApiOf(m);
      if (!api) {
        _wasmReady = null;
        throw new Error('esbuild-wasm did not expose build()/transform()');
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
          timer.unref?.();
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

export async function build(options: any): Promise<any> {
  return withNativeFallback((m) => m.build(options));
}

export async function transform(input: string, options?: any): Promise<any> {
  return withNativeFallback((m) => m.transform(input, options));
}
