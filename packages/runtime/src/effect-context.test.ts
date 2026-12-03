/**
 * Effect creation context.
 *
 * `user_effect()` must be created while a reactive block is active. Outside it
 * the old error named no owner, no source, and no likely cause, which made a
 * one-line mistake look like a framework failure. The build-time check in
 * @vesk/compiler catches the statically visible positions; this pins the
 * runtime fallback for anything the compiler cannot see.
 *
 * Run with: npx tsx packages/runtime/src/effect-context.test.ts
 */
import { user_effect, root } from '@vesk/runtime/src/ripple-blocks';

let passed = 0;
let failed = 0;

function it(name: string, fn: () => void): void {
  try {
    fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    failed++;
    console.log(`  ✗ ${name}`);
    console.log(`    ${(e as Error).message}`);
  }
}

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(msg);
}

console.log('\n=== effect context ===');

it('outside a block: throws EffectContextError with the effect body and a hint', () => {
  let caught: (Error & { effectSource?: string }) | null = null;
  try {
    user_effect(() => {
      const marker = 'unique-body-marker';
      void marker;
    });
  } catch (e) {
    caught = e as Error & { effectSource?: string };
  }
  assert(caught !== null, 'expected user_effect to throw outside a block');
  assert(caught!.name === 'EffectContextError', `expected EffectContextError, got ${caught!.name}`);
  assert(/active reactive context/.test(caught!.message), `missing context hint: ${caught!.message}`);
  assert(/timer, promise callback, event handler, or module-scope/.test(caught!.message), 'missing likely-cause hint');
  assert(/unique-body-marker/.test(caught!.message), 'missing effect body snippet in message');
  assert(/unique-body-marker/.test(caught!.effectSource || ''), 'missing effectSource field');
});

it('inside a block: registers the effect without throwing', () => {
  root(() => {
    user_effect(() => {});
  });
});

console.log(`\nResults: ${passed} passed, ${failed} failed, ${passed + failed} total`);
if (failed > 0) process.exit(1);
console.log('All effect-context tests passed!');
