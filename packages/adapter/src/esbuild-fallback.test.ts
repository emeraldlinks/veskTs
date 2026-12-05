/**
 * esbuild fallback module normalization.
 *
 * A long-lived dev process caches the first dynamic import of esbuild. If that
 * import is a wrapped/default shape and we cache it blindly, every later chunk
 * fails with `m.build is not a function`. Normalize both shapes once and
 * reject unusable modules so the wasm path can take over.
 */
import { esbuildApiOf } from './esbuild-fallback';

let passed = 0;
let failed = 0;
function assert(cond: boolean, msg: string): void {
  if (cond) { passed++; console.log(`  ✓ ${msg}`); }
  else { failed++; console.log(`  ✗ ${msg}`); }
}

console.log('\n=== esbuild fallback module shape ===\n');

{
  const calls: string[] = [];
  const api = esbuildApiOf({
    build: async (o: unknown) => { calls.push(`build:${JSON.stringify(o)}`); return 'built'; },
    transform: async (s: string, o: unknown) => { calls.push(`transform:${s}:${JSON.stringify(o)}`); return 'transformed'; },
  });
  assert(!!api, 'named exports are accepted');
  const built = await api!.build({ entryPoints: ['a'] });
  const transformed = await api!.transform('let x: number', { loader: 'ts' });
  assert(built === 'built', 'named build is forwarded');
  assert(transformed === 'transformed', 'named transform is forwarded');
  assert(calls[0] === 'build:{"entryPoints":["a"]}', 'build receives the original options');
  assert(calls[1] === 'transform:let x: number:{"loader":"ts"}', 'transform receives input and options');
}

{
  const api = esbuildApiOf({
    default: {
      build: async () => 'default-built',
      transform: async () => 'default-transformed',
    },
  });
  assert(!!api, 'a default-wrapped esbuild module is accepted');
  assert(await api!.build({}) === 'default-built', 'default build is forwarded');
  assert(await api!.transform('x') === 'default-transformed', 'default transform is forwarded');
}

{
  const mixed = esbuildApiOf({
    build: async () => 'top-build',
    default: { transform: async () => 'default-transform' },
  });
  assert(!!mixed, 'mixed top-level/default exports are accepted');
  assert(await mixed!.build({}) === 'top-build', 'mixed build resolves top-level');
  assert(await mixed!.transform('x') === 'default-transform', 'mixed transform resolves default');
}

assert(esbuildApiOf(null) === null, 'null module is rejected');
assert(esbuildApiOf({}) === null, 'module without build/transform is rejected');
assert(esbuildApiOf({ build: async () => 'only-build' }) === null, 'build without transform is rejected');
assert(esbuildApiOf({ transform: async () => 'only-transform' }) === null, 'transform without build is rejected');
assert(esbuildApiOf({ default: {} }) === null, 'empty default is rejected');

console.log(`\nResults: ${passed} passed, ${failed} failed, ${passed + failed} total\n`);
process.exit(failed > 0 ? 1 : 0);
