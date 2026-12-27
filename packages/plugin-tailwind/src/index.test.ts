/**
 * Tailwind plugin tests — focused on extractTailwindDirectives, whose
 * brace counting must survive braces inside strings and comments.
 */
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import tailwindcss, { extractTailwindDirectives, scanCandidates } from './index';

let passed = 0;
let failed = 0;
const asyncQueue: Promise<void>[] = [];

function describe(name: string, fn: () => void) { console.log(`\n${name}`); fn(); }

function it(name: string, fn: () => void | Promise<void>) {
  const result = fn();
  if (result && typeof (result as Promise<void>).then === 'function') {
    asyncQueue.push(
      (result as Promise<void>)
        .then(() => { passed++; console.log(`  ✓ ${name} (async)`); })
        .catch(e => { failed++; console.log(`  ✗ ${name} (async)`); console.log(`    ${e.message}`); }),
    );
  } else {
    try { passed++; console.log(`  ✓ ${name}`); } catch {}
  }
}

function expect(actual: unknown) {
  return {
    toBe(expected: unknown) {
      if (actual !== expected) throw new Error(`Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
    },
    toContain(sub: string) {
      if (typeof actual !== 'string' || !actual.includes(sub)) throw new Error(`Expected to contain ${JSON.stringify(sub)} in ${JSON.stringify(actual)}`);
    },
    notToContain(sub: string) {
      if (typeof actual === 'string' && actual.includes(sub)) throw new Error(`Expected not to contain ${JSON.stringify(sub)} in ${JSON.stringify(actual)}`);
    },
  };
}

describe('extractTailwindDirectives', () => {
  it('keeps @import tailwindcss and @source lines in directives', () => {
    const css = `@import 'tailwindcss';\n@source "./components";\nbody { color: red }`;
    const r = extractTailwindDirectives(css);
    expect(r.directives).toContain("@import 'tailwindcss'");
    expect(r.directives).toContain('@source "./components"');
    expect(r.userCSS).toContain('body { color: red }');
  });

  it('extracts a full @theme block', () => {
    const css = `@theme {\n  --color-brand: #0ea5e9;\n}\np { margin: 0 }`;
    const r = extractTailwindDirectives(css);
    expect(r.directives).toContain('--color-brand');
    expect(r.userCSS).notToContain('--color-brand');
    expect(r.userCSS).toContain('p { margin: 0 }');
  });

  it('extracts an @theme inline block and emits its variables', async () => {
    const css = `@theme inline {\n  --color-background: var(--background);\n  --font-display: "Space Grotesk", sans-serif;\n}\nbody { color: red }`;
    const r = extractTailwindDirectives(css);
    expect(r.directives).toContain('--color-background');
    expect(r.directives).toContain('--font-display');
    expect(r.userCSS).notToContain('--color-background');
    expect(r.userCSS).toContain('body { color: red }');
    const { compile } = await import('@tailwindcss/node');
    const res = await compile(
      `@import 'tailwindcss';\n${r.directives}\n@layer base {\n  body { background-color: var(--color-background); font-family: var(--font-display); }\n}`,
      {
        base: process.cwd(),
        from: `${process.cwd()}/global.css`,
        onDependency: () => {},
      },
    );
    const out = res.build([]);
    expect(out).toContain('--color-background: var(--background)');
    expect(out).toContain('--font-display: "Space Grotesk"');
  });

  it('extracts @theme static and @theme reference as tailwind directives', () => {
    const css = `@theme static {\n  --color-a: #111;\n}\n@theme reference {\n  --color-b: #222;\n}\n.x { color: red }`;
    const r = extractTailwindDirectives(css);
    expect(r.directives).toContain('--color-a');
    expect(r.directives).toContain('--color-b');
    expect(r.userCSS).toContain('.x { color: red }');
    expect(r.userCSS).notToContain('--color-a');
  });

  it('does not get confused by braces inside strings', () => {
    const css = `@theme {\n  --svg: url("data:image/svg+xml,<svg>{x}</svg>");\n}\nbody { background: var(--svg) }`;
    const r = extractTailwindDirectives(css);
    expect(r.directives).toContain('--svg');
    expect(r.directives).toContain('data:image/svg+xml');
    expect(r.userCSS).toContain('body { background: var(--svg) }');
  });

  it('does not get confused by braces inside comments', () => {
    const css = `@layer base {\n  /* } { not real braces */\n  h1 { font-size: 2rem }\n}\n.foo { color: blue }`;
    const r = extractTailwindDirectives(css);
    expect(r.directives).toContain('h1 { font-size: 2rem }');
    expect(r.directives).toContain('/* } { not real braces */');
    expect(r.userCSS).toContain('.foo { color: blue }');
  });

  it('extracts nested @utility blocks', () => {
    const css = `@utility flex {\n  display: flex;\n}\nmain { padding: 1rem }`;
    const r = extractTailwindDirectives(css);
    expect(r.directives).toContain('display: flex');
    expect(r.userCSS).toContain('main { padding: 1rem }');
  });

  it('extracts @utility blocks whose name has hyphens or dots', () => {
    const css = `@utility tab-4 { tab-size: 4; }\n@utility scrollbar-hidden { scrollbar-width: none }\nmain { padding: 1rem }`;
    const r = extractTailwindDirectives(css);
    expect(r.directives).toContain('tab-size: 4');
    expect(r.directives).toContain('scrollbar-width: none');
    expect(r.userCSS).toContain('main { padding: 1rem }');
    expect(r.userCSS).notToContain('tab-size: 4');
  });

  it('handles a one-line block', () => {
    const css = `@theme { --x: 1 } .keep { a: b }`;
    const r = extractTailwindDirectives(css);
    expect(r.directives).toContain('--x: 1');
    expect(r.userCSS).toContain('.keep { a: b }');
  });

  it('keeps user CSS that contains braces intact', () => {
    const css = `.card { color: red }`;
    const r = extractTailwindDirectives(css);
    expect(r.directives).toBe('');
    expect(r.userCSS).toBe('.card { color: red }');
  });
});

describe('scanCandidates', () => {
  it('finds class names inside dynamic class expressions', () => {
    const dir = mkdtempSync(join(tmpdir(), 'vesk-tailwind-'));
    try {
      mkdirSync(join(dir, 'nested', 'deep'), { recursive: true });
      writeFileSync(join(dir, 'nested', 'deep', 'component.vsk'), `<div class={"flex w-[248px] " + (open ? '-translate-x-full' : 'translate-x-0')}></div>`);
      const found = scanCandidates(dir);
      if (!found.includes('w-[248px]')) throw new Error('Expected w-[248px] in candidates');
      if (!found.includes('-translate-x-full')) throw new Error('Expected -translate-x-full in candidates');
      if (!found.includes('translate-x-0')) throw new Error('Expected translate-x-0 in candidates');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('finds decimal-scale utilities in class attributes', () => {
    const dir = mkdtempSync(join(tmpdir(), 'vesk-tailwind-decimals-'));
    try {
      writeFileSync(join(dir, 'page.vsk'), `<div class="px-2.5 py-1.5 gap-1.5"></div>`);
      const found = scanCandidates(dir);
      if (!found.includes('px-2.5')) throw new Error('Expected px-2.5 in candidates');
      if (!found.includes('py-1.5')) throw new Error('Expected py-1.5 in candidates');
      if (!found.includes('gap-1.5')) throw new Error('Expected gap-1.5 in candidates');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('finds class lists held in JS string constants', () => {
    const dir = mkdtempSync(join(tmpdir(), 'vesk-tailwind-const-'));
    try {
      writeFileSync(
        join(dir, 'helper.ts'),
        `const base = 'text-xs font-medium px-2.5 py-1.5 rounded border '\nconst plain = 'hidden'\nexport const pick = (on: boolean): string => on ? base + 'opacity-60' : base\n`,
      );
      const found = scanCandidates(dir);
      if (!found.includes('px-2.5')) throw new Error('Expected px-2.5 in candidates');
      if (!found.includes('py-1.5')) throw new Error('Expected py-1.5 in candidates');
      if (!found.includes('rounded')) throw new Error('Expected rounded in candidates');
      if (!found.includes('opacity-60')) throw new Error('Expected opacity-60 in candidates');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('falls back to lexical scanning for statement-mode .vsk files the tokenizer rejects', () => {
    const dir = mkdtempSync(join(tmpdir(), 'vesk-tailwind-lexical-'));
    try {
      // Statement-mode markup inside a `for`/`if` chain is not tokenizable by
      // `tokenizeCode` (returns null) — scanning must still pick up classes.
      writeFileSync(
        join(dir, 'page.vsk'),
        `component X() {\n  const base = 'text-xs font-medium px-2.5 py-1.5 rounded border '\n  if (loading) {\n    <div>\n      for (let i = 0; i < 4; i++) {\n        <div class="adm-skeleton"></div>\n      }\n    </div>\n  } else if (rows.length === 0) {\n    <p class="adm-muted">none</p>\n  }\n  <button class={base}>ok</button>\n}\n`,
      );
      const found = scanCandidates(dir);
      if (!found.includes('adm-skeleton')) throw new Error('Expected adm-skeleton in candidates');
      if (!found.includes('adm-muted')) throw new Error('Expected adm-muted in candidates');
      if (!found.includes('px-2.5')) throw new Error('Expected px-2.5 in candidates');
      if (!found.includes('py-1.5')) throw new Error('Expected py-1.5 in candidates');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('local @import resolution', () => {
  it('resolves a local @import relative to the entry file', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'vesk-tailwind-import-'));
    const appDir = join(dir, 'app');
    mkdirSync(appDir, { recursive: true });
    const entry = join(appDir, 'global.css');
    writeFileSync(join(appDir, 'part.css'), '.part { color: blue }\n');
    writeFileSync(entry, `@import "./part.css";\n@theme { --color-x: #fff; }\n.entry { color: red }\n`);
    try {
      const plugin = tailwindcss({ entry, appDir: 'app' });
      const out = await plugin.onCSS(readFileSync(entry, 'utf8'), entry);
      expect(out).toContain('.part');
      expect(out).toContain('.entry');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

(async () => {
  for (const p of asyncQueue) await p;
  console.log(`\nResults: ${passed} passed, ${failed} failed, ${passed + failed} total`);
  if (failed > 0) process.exit(1);
})();
