/**
 * A sync page that renders an ASYNC component (deferred SSR fetch,
 * `async component`) must itself compile to async SSR codegen — otherwise
 * the callee's Promise is stringified into the body ("[object Promise]").
 * Async-ness is collected from compiled subFile entries and local
 * components; marking is transitive through sync intermediates.
 *
 * Run with: npx tsx packages/compiler/src/precompile-async-callee.test.ts
 */
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { precompileFile, clearPrecompileCache } from '@vesk/compiler/src/precompile';
import { ModuleRegistry } from '@vesk/compiler/src/module-imports';

let passed = 0;
let failed = 0;

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(msg);
}

function it(name: string, fn: () => void) {
  try {
    fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    failed++;
    console.log(`  ✗ ${name}\n    ${(e as Error).message}`);
  }
}

function compilePage(files: Record<string, string>, pageName = 'page.vsk') {
  const root = mkdtempSync(join(tmpdir(), 'vesk-pre-async-'));
  for (const [rel, src] of Object.entries(files)) {
    writeFileSync(join(root, rel), src);
  }
  const pagePath = join(root, pageName);
  const plan = precompileFile(readFileSync(pagePath, 'utf-8'), pagePath, new ModuleRegistry());
  return { plan, root };
}

function cleanup(root: string) {
  clearPrecompileCache();
  rmSync(root, { recursive: true, force: true });
}

it('marks a sync page that renders an imported async component', () => {
  const { plan, root } = compilePage({
    'shell.vsk': 'export async component Shell { <div>shell</div> }\n',
    'page.vsk': `import { Shell } from './shell.vsk'\n\ncomponent Page {\n\t<Shell />\n}\n`,
  });
  try {
    const subPlan = plan.subFiles[0]?.plan;
    const shell = subPlan && !('__vskPlanRef' in subPlan)
      ? subPlan.components.find((c) => c.name === 'Shell')
      : undefined;
    assert(shell?.isAsync === true, 'subFile async component entry is async');
    const page = plan.components.find((c) => c.name === 'Page');
    assert(page?.isAsync === true, 'sync page rendering an async component is marked async');
  } finally {
    cleanup(root);
  }
});

it('marks transitively through a sync intermediate component', () => {
  // The intermediate is local but its callee is imported — the local
  // same-file guard (sync component rendering a local async component is a
  // compile error) does not apply, and the marking must chain:
  // Helper → imported async, Page → Helper (now async).
  const { plan, root } = compilePage({
    'local-async.vsk': 'export async component AsyncLocal { <div>x</div> }\n',
    'page.vsk': [
      `import { AsyncLocal } from './local-async.vsk'`,
      'component Helper { <AsyncLocal /> }',
      'component Page { <Helper /> }',
      '',
    ].join('\n'),
  });
  try {
    const helper = plan.components.find((c) => c.name === 'Helper');
    const page = plan.components.find((c) => c.name === 'Page');
    assert(helper?.isAsync === true, 'intermediate caller marked');
    assert(page?.isAsync === true, 'transitive caller marked');
  } finally {
    cleanup(root);
  }
});

it('leaves a fully sync page synchronous', () => {
  const { plan, root } = compilePage({
    'page.vsk': 'component Page { <div>hello</div> }\n',
  });
  try {
    const page = plan.components.find((c) => c.name === 'Page');
    assert(page?.isAsync === false, 'sync page stays sync');
  } finally {
    cleanup(root);
  }
});

console.log(`\nResults: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);