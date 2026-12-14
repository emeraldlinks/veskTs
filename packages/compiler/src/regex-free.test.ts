/**
 * Guard: production source under packages must not use regex literals or
 * `new RegExp(...)` for source-text analysis.
 *
 * The only permitted exception is the esbuild plugin API, whose
 * `onResolve`/`onLoad` hooks REQUIRE a `RegExp` filter. Those are allowed only
 * when the regex is the value of a `filter:` property or the `builtins` /
 * `qrStubPattern` declarations that feed one, and only in the four files that
 * build esbuild plugins.
 *
 * Run: npx tsx packages/compiler/src/regex-free.test.ts
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

const ALLOWED_FILES = new Set([
  'packages/adapter/src/client-bundle.ts',
  'packages/adapter/src/platform-handler.ts',
  'packages/adapter/src/server-only-plugin.ts',
  'packages/cli/src/bundle-cli.ts',
]);

const ALLOWED_VARIABLES = new Set(['builtins', 'qrStubPattern']);

const SKIP_DIRS = new Set(['node_modules', 'dist', 'acorn-ts-plugin', '.git', '.vesk', 'tarballs']);
const EXTENSIONS = ['.ts', '.tsx', '.js', '.mjs', '.cjs'];

interface Hit {
  file: string;
  line: number;
  column: number;
  kind: string;
  allowed: boolean;
}

function isTestFile(file: string): boolean {
  return file.endsWith('.test.ts') || file.endsWith('.test.tsx') || file.endsWith('.test.js') || file.endsWith('.spec.ts') || file.endsWith('.spec.tsx');
}

function isSourceFile(file: string): boolean {
  const normalized = file.split(sep).join('/');
  if (!normalized.includes('/src/')) return false;
  if (normalized.includes('/tests/') || normalized.includes('/test/')) return false;
  return EXTENSIONS.some((ext) => normalized.endsWith(ext));
}

function scriptKind(file: string): ts.ScriptKind {
  if (file.endsWith('.tsx')) return ts.ScriptKind.TSX;
  if (file.endsWith('.js') || file.endsWith('.mjs') || file.endsWith('.cjs')) return ts.ScriptKind.JS;
  return ts.ScriptKind.TS;
}

function walk(dir: string, out: string[]): void {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const path = join(dir, name);
    const stats = statSync(path);
    if (stats.isDirectory()) {
      walk(path, out);
      continue;
    }
    if (isTestFile(path) || !isSourceFile(path)) continue;
    out.push(path);
  }
}

function propertyName(node: ts.PropertyAssignment): string | null {
  if (node.name && ts.isIdentifier(node.name)) return node.name.text;
  return null;
}

function isAllowedNode(node: ts.Node, file: string): boolean {
  const normalized = file.split(sep).join('/');
  if (!ALLOWED_FILES.has(normalized)) return false;
  let current: ts.Node | undefined = node.parent;
  while (current) {
    if (ts.isPropertyAssignment(current) && propertyName(current) === 'filter') return true;
    if (ts.isVariableDeclaration(current) && ts.isIdentifier(current.name) && ALLOWED_VARIABLES.has(current.name.text)) return true;
    current = current.parent;
  }
  return false;
}

function collect(file: string, hits: Hit[]): void {
  const text = readFileSync(file, 'utf8');
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, scriptKind(file));
  const relativeFile = relative(root, file).split(sep).join('/');

  const record = (node: ts.Node, kind: string) => {
    const pos = source.getLineAndCharacterOfPosition(node.getStart(source));
    hits.push({
      file: relativeFile,
      line: pos.line + 1,
      column: pos.character + 1,
      kind,
      allowed: isAllowedNode(node, relativeFile),
    });
  };

  const visit = (node: ts.Node) => {
    if (ts.isRegularExpressionLiteral(node)) record(node, 'regex literal');
    if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'RegExp') record(node, 'new RegExp');
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'RegExp') record(node, 'RegExp()');
    ts.forEachChild(node, visit);
  };
  visit(source);
}

const files: string[] = [];
walk(resolve(root, 'packages'), files);

const hits: Hit[] = [];
for (const file of files) collect(file, hits);

const unexpected = hits.filter((hit) => !hit.allowed);
const allowed = hits.filter((hit) => hit.allowed);

let failed = 0;
if (unexpected.length > 0) {
  failed = 1;
  console.log('\n✗ unexpected regex usage in production source:');
  for (const hit of unexpected) {
    console.log(`  ${hit.file}:${hit.line}:${hit.column}  ${hit.kind}`);
  }
  console.log('\nUse the tokenizer/AST parser instead (scan.ts, tokens.ts, parse(), parseGeneratedJs()).');
}

console.log(`\nscanned ${files.length} source files`);
console.log(`allowed esbuild-filter regexes: ${allowed.length}`);
console.log(`unexpected regexes: ${unexpected.length}`);
console.log(`\nResults: ${failed === 0 ? 1 : 0} passed, ${failed} failed, 1 total`);

if (failed !== 0) process.exit(1);
