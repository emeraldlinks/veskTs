/**
 * Shareable HMR source-text helpers factored out of `hmr.ts` so the .vsk hot
 * path can be reused (and benchmarked) independently of the WebSocket server.
 * Component assignments are located through the AST, never a text scan.
 */
import { parseGeneratedJs } from '@vesk/compiler/src/parser';
import { escapeJsTemplate } from './text-utils.js';

export interface ComponentAssignment {
  name: string;
  raw: string;
}

export function extractComponentAssignments(code: string): ComponentAssignment[] {
  const ast = parseGeneratedJs(code);
  if (!ast) return [];
  const assignments: ComponentAssignment[] = [];
  for (const raw of ast.body) {
    const node = raw as unknown as Record<string, unknown>;
    if (node.type !== 'ExpressionStatement') continue;
    const expr = node.expression as Record<string, unknown> | undefined;
    if (!expr || expr.type !== 'AssignmentExpression' || expr.operator !== '=') continue;
    const left = expr.left as Record<string, unknown> | undefined;
    if (!left || left.type !== 'MemberExpression') continue;
    const object = left.object as Record<string, unknown> | undefined;
    const property = left.property as Record<string, unknown> | undefined;
    if (!object || object.type !== 'Identifier' || object.name !== '__components') continue;
    if (!property || property.type !== 'Literal' || typeof property.value !== 'string') continue;
    if (typeof node.start !== 'number' || typeof node.end !== 'number') continue;
    assignments.push({ name: property.value, raw: code.slice(node.start, node.end) });
  }
  return assignments;
}

export function extractSourceDir(filename: string): string | null {
  if (filename === 'page.vsk') return '';
  if (filename.endsWith('/page.vsk')) return filename.slice(0, -'/page.vsk'.length);
  if (filename === 'layout.vsk') return '';
  if (filename.endsWith('/layout.vsk')) return filename.slice(0, -'/layout.vsk'.length);
  return null;
}

export function escapeSource(src: string): string {
  return escapeJsTemplate(src);
}