/**
 * IR → native PHP SSR compiler.
 *
 * This is the PHP mirror of `@vesk/compiler/src/server-jsgen.ts`: it walks the
 * Vesk component IR (produced by the shared Vesk parser/AST generator) and
 * emits PHP closures. There is no source-text rewriting and no regex; any
 * construct the PHP runtime cannot execute throws a located PhpCompileError.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, extname, resolve } from 'node:path';
import { parse } from '@vesk/compiler/src/parser';
import { generateIR } from '@vesk/compiler/src/ir-generator';
import { escapeAttrValue, escapeHtml, VOID_ELEMENTS } from '@vesk/compiler/src/server-utils';
import { hashString } from '@vesk/compiler/src/actions';
import * as IR from '@vesk/compiler/src/ir';
import { Emitter, phpString, PhpCompileError } from './emitter.js';

const RT = '\\Vesk\\Rt\\';

function trimTrailingNewlines(value: string): string {
  let end = value.length;
  while (end > 0 && value[end - 1] === '\n') end -= 1;
  return value.slice(0, end);
}

export interface PhpSsrPageInput {
  routePath: string;
  pageFile: string;
  /** Layout files ordered root → leaf. */
  layoutFiles: string[];
  appDir: string;
  name: string;
  cssUrls?: string[];
  headExtra?: string;
  clientScriptUrl?: string;
  clientScriptIntegrity?: string;
}

export interface PhpSsrPageOutput {
  name: string;
  routePath: string;
  php: string;
}

interface Unit {
  file: string;
  source: string;
  program: any;
  ir: IR.IRRoot;
  componentName: string | null;
}

const RUNTIME_BINDINGS: Record<string, string> = {
  track: RT + 'ssr_track',
  tracked: RT + 'ssr_track',
  derived: RT + 'ssr_derived',
  untrack: RT + 'ssr_untrack',
  get: RT + 'ssr_get',
  set: RT + 'ssr_set',
  effect: RT + 'ssr_effect',
  tick: RT + 'ssr_tick',
  flushSync: RT + 'ssr_flush_sync',
  on_destroy: RT + 'ssr_on_destroy',
  createContext: RT + 'ssr_create_context',
  raw: RT + 'ssr_raw',
};

const BUILD_EXPORTS = new Set(['metadata', 'revalidate', 'isrTags', 'load', 'config']);

function isSafeIdentHead(code: number): boolean {
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122) || code === 95;
}

function isSafeIdentChar(code: number): boolean {
  return isSafeIdentHead(code) || (code >= 48 && code <= 57);
}

function phpVar(name: string): string {
  let out = '';
  for (let i = 0; i < name.length; i++) {
    const code = name.charCodeAt(i);
    out += isSafeIdentChar(code) ? name[i] : '_';
  }
  if (out.length === 0) out = 'v';
  if (!isSafeIdentHead(out.charCodeAt(0))) out = '_' + out;
  return '$' + out;
}

function isEvent(name: string | null): boolean {
  return !!name && name.startsWith('on') && name.length > 2;
}

function isRawCall(node: any): any | null {
  if (!node || node.type !== 'CallExpression') return null;
  if (!node.callee || node.callee.type !== 'Identifier' || node.callee.name !== 'raw') return null;
  return node.arguments && node.arguments.length === 1 ? node.arguments[0] : null;
}

function importValueName(node: any, exported: string): string | null {
  if (!node) return null;
  if (node.type === 'Identifier') return node.name === exported ? exported : node.name;
  return null;
}

function unwrapStatement(node: any): any {
  if (!node) return null;
  if (node.type === 'ExportNamedDeclaration') return node.declaration;
  return node;
}

function collectTopNames(program: any): string[] {
  const names: string[] = [];
  const seen = new Set<string>();
  const add = (name: string): void => {
    if (!name || seen.has(name)) return;
    seen.add(name);
    names.push(name);
  };
  const addPattern = (pattern: any): void => {
    if (!pattern) return;
    if (pattern.type === 'Identifier') { add(pattern.name); return; }
    if (pattern.type === 'ObjectPattern') {
      for (const prop of pattern.properties) {
        if (prop.type === 'RestElement') addPattern(prop.argument);
        else addPattern(prop.value?.type === 'AssignmentPattern' ? prop.value.left : prop.value);
      }
      return;
    }
    if (pattern.type === 'ArrayPattern') {
      for (const el of pattern.elements) {
        if (!el) continue;
        addPattern(el.type === 'RestElement' ? el.argument : el.type === 'AssignmentPattern' ? el.left : el);
      }
    }
  };
  for (const raw of program.body || []) {
    const stmt = unwrapStatement(raw);
    if (!stmt || stmt.type === 'ComponentDeclaration') continue;
    if (stmt.type === 'VariableDeclaration') {
      for (const decl of stmt.declarations) {
        if (decl.id?.type === 'Identifier' && BUILD_EXPORTS.has(decl.id.name)) continue;
        addPattern(decl.id);
      }
    } else if (stmt.type === 'FunctionDeclaration' && stmt.id) {
      add(stmt.id.name);
    }
  }
  return names;
}

function injectActionIds(program: any, source: string): void {
  for (const raw of program.body || []) {
    const stmt = raw?.type === 'ExportNamedDeclaration' ? raw.declaration : raw;
    if (!stmt || stmt.type !== 'VariableDeclaration') continue;
    for (const decl of stmt.declarations || []) {
      const init = decl?.init;
      if (!init || init.type !== 'CallExpression') continue;
      if (init.callee?.type !== 'Identifier' || init.callee.name !== 'defineAction') continue;
      const first = init.arguments?.[0];
      if (first?.type === 'Literal' && typeof first.value === 'string') continue;
      const id = hashString(source.slice(init.start ?? 0, init.end ?? source.length));
      init.arguments.unshift({ type: 'Literal', value: id, raw: JSON.stringify(id) });
    }
  }
}

function visibleStatements(program: any): any[] {
  const out: any[] = [];
  for (const raw of program.body || []) {
    if (!raw) continue;
    if (raw.type === 'ImportDeclaration') continue;
    if (raw.type === 'ExportNamedDeclaration') {
      if (!raw.declaration || raw.declaration.type === 'ComponentDeclaration') continue;
      const decl = raw.declaration;
      if (decl.type === 'VariableDeclaration') {
        const kept = decl.declarations.filter((d: any) => !(d.id?.type === 'Identifier' && BUILD_EXPORTS.has(d.id.name)));
        if (kept.length === 0) continue;
        out.push({ ...decl, declarations: kept });
      } else {
        out.push(decl);
      }
      continue;
    }
    if (raw.type === 'ExportDefaultDeclaration' || raw.type === 'ExportAllDeclaration') continue;
    if (raw.type === 'ComponentDeclaration') continue;
    out.push(raw);
  }
  return out;
}

function parseExpression(raw: string, file: string): any {
  const program = parse(`const __vsk_expr = (${raw});`, { filename: file }) as any;
  const decl = program.body?.[0]?.declarations?.[0];
  if (!decl || !decl.init) {
    throw new PhpCompileError('SSR_UNSUPPORTED_EXPRESSION', `Could not parse SSR expression: ${raw}`, file, 0, 0);
  }
  return decl.init;
}

function parseStatement(raw: string, file: string): any {
  const program = parse(raw, { filename: file }) as any;
  const first = program.body?.[0];
  if (!first) {
    throw new PhpCompileError('SSR_UNSUPPORTED_STATEMENT', `Could not parse SSR statement: ${raw}`, file, 0, 0);
  }
  return first;
}

function resolveSpecifier(spec: string, fromFile: string, appDir: string): string | null {
  let base: string;
  if (spec.startsWith('@/')) base = resolve(appDir, spec.slice(2));
  else if (spec.startsWith('~/')) base = resolve(appDir, spec.slice(2));
  else if (spec.startsWith('./') || spec.startsWith('../')) base = resolve(dirname(fromFile), spec);
  else return null;
  const candidates = [base];
  if (extname(base) === '') candidates.push(base + '.vsk');
  for (const candidate of candidates) {
    if (candidate.endsWith('.vsk') && existsSync(candidate)) return candidate;
  }
  return null;
}

class SsrCompiler {
  private units: Unit[] = [];
  private byFile = new Map<string, Unit>();
  private emitter: Emitter;
  private tempCounter = 0;
  private fileCounter = 0;
  private activeSource = '';
  private activeFile = '';

  constructor(private readonly file: string, private readonly appDir: string) {
    this.emitter = new Emitter(file);
  }

  private temp(prefix = '__v'): string {
    this.tempCounter += 1;
    return `$${prefix}${this.tempCounter}`;
  }

  private loadUnit(file: string): Unit {
    const abs = resolve(file);
    const cached = this.byFile.get(abs);
    if (cached) return cached;
    const source = readFileSync(abs, 'utf-8');
    const program = parse(source, { filename: abs }) as any;
    const ir = generateIR(program, source, abs) as IR.IRRoot;
    const defaultComp = ir.components.find((c) => c.defaultExport);
    const componentName: string | null = defaultComp?.name ?? (ir.components.length === 1 ? ir.components[0].name : null);
    const unit: Unit = { file: abs, source, program, ir, componentName };
    this.byFile.set(abs, unit);
    this.units.push(unit);

    const specs: string[] = [];
    for (const statement of program.body || []) {
      if (statement?.type === 'ImportDeclaration' && typeof statement.source?.value === 'string') {
        specs.push(statement.source.value);
      }
      if (statement?.type === 'ExportAllDeclaration' && typeof statement.source?.value === 'string') {
        specs.push(statement.source.value);
      }
      if (statement?.type === 'ExportNamedDeclaration' && typeof statement.source?.value === 'string') {
        specs.push(statement.source.value);
      }
    }
    for (const spec of ir.reexportSources || []) specs.push(spec);
    for (const spec of specs) {
      const dep = resolveSpecifier(spec, abs, this.appDir);
      if (dep) this.loadUnit(dep);
    }
    return unit;
  }

  private baseScope(): Map<string, string> {
    const scope = this.emitter.newScope();
    for (const [name, php] of Object.entries(RUNTIME_BINDINGS)) scope.set(name, php);
    return scope;
  }

  private emitExpression(expression: IR.Expression, scope: Map<string, string>): string {
    const ast = expression.ast ?? parseExpression(expression.raw, this.file);
    return this.emitter.compileExpression(ast, scope);
  }

  private emitCondition(expression: IR.Expression, scope: Map<string, string>): string {
    const ast = expression.ast ?? parseExpression(expression.raw, this.file);
    return this.emitter.compileCondition(ast, scope);
  }

  private emitFile(unit: Unit): string {
    injectActionIds(unit.program, unit.source);
    const topNames = collectTopNames(unit.program);
    const topScope = this.baseScope();
    const prevSource = this.activeSource;
    const prevFile = this.activeFile;
    this.activeSource = unit.source;
    this.activeFile = unit.file;
    try {
      const topCode = this.emitter.compileStatements(visibleStatements(unit.program), topScope, '  ');
      const fileId = this.fileCounter++;
      const lines: string[] = [];
      lines.push(`$__file${fileId} = (function () {`);
      if (topCode) lines.push(topCode.trimEnd());
      lines.push('  $__c = [];');
      for (const comp of unit.ir.components) {
        lines.push(this.emitComponent(unit, comp, topNames));
      }
      lines.push('  return $__c;');
      lines.push('})();');
      lines.push(`$__components = array_merge($__components, $__file${fileId});`);
      return lines.join('\n');
    } finally {
      this.activeSource = prevSource;
      this.activeFile = prevFile;
    }
  }

  private emitComponent(unit: Unit, comp: IR.ComponentIR, topNames: string[]): string {
    const scope = this.baseScope();
    const captures: string[] = [];
    const excluded = new Set(['__props', '__registry']);
    const propAlias = comp.propsAlias;
    for (const name of topNames) {
      const bound = this.emitter.bindName(name, scope);
      if (name !== propAlias) captures.push(bound);
    }
    if (propAlias) scope.set(propAlias, '$__props');
    const prelude: string[] = [];
    if (!propAlias) {
      for (const name of comp.paramNames) {
        const bound = this.emitter.bindName(name, scope);
        prelude.push(`  ${bound} = ${RT}prop($__props, ${phpString(name)});`);
      }
    }
    const captureCode = captures.length > 0 ? ` use (${captures.join(', ')})` : '';
    const lines: string[] = [];
    lines.push(`  $__c[${phpString(comp.name)}] = function (array $__props, array $__registry)${captureCode} {`);
    lines.push('    $__out = [];');
    for (const p of prelude) lines.push(p);
    if (comp.style) {
      lines.push(`    $__out[] = ${phpString('<style>')};`);
      lines.push(`    $__out[] = ${phpString(comp.style)};`);
      lines.push(`    $__out[] = ${phpString('</style>')};`);
    }
    lines.push(trimTrailingNewlines(this.emitter.compileFunctionBody(() => this.emitNodes(comp.body, scope, '$__out', '    ', false))));
    lines.push("    return implode('', $__out);");
    lines.push('  };');
    return lines.join('\n');
  }

  private emitNodes(nodes: IR.IRNode[], scope: Map<string, string>, outVar: string, indent: string, foreign: boolean): string {
    const lines: string[] = [];
    for (const node of nodes) {
      const code = this.emitNode(node, scope, outVar, indent, foreign);
      if (code) lines.push(code);
    }
    return lines.join('\n');
  }

  private jsxNodes(ast: any): IR.IRNode[] {
    if (!ast || ast.start == null || ast.end == null) {
      throw new PhpCompileError('SSR_UNSUPPORTED_JSX', 'Could not locate JSX source range.', this.activeFile || this.file, 0, 0);
    }
    const jsx = this.activeSource.slice(ast.start, ast.end);
    const wrapped = `component __VskPhpJsx() {\n${jsx}\n}`;
    const program = parse(wrapped, { filename: this.activeFile || this.file }) as any;
    const ir = generateIR(program, wrapped, this.activeFile || this.file) as IR.IRRoot;
    return ir.components[0]?.body ?? [];
  }

  private emitJsx(ast: any, scope: Map<string, string>, outVar: string, indent: string, foreign: boolean): string {
    return this.emitNodes(this.jsxNodes(ast), scope, outVar, indent, foreign);
  }

  private emitPendingResolved(ast: any, scope: Map<string, string>, outVar: string, indent: string, foreign: boolean): string {
    if (!ast) return '';
    if (ast.type === 'JSXElement' || ast.type === 'JSXFragment') {
      return this.emitJsx(ast, scope, outVar, indent, foreign);
    }
    return this.push(outVar, indent, `${RT}ssr_flat(${this.emitter.compileExpression(ast, scope)})`);
  }

  private emitPendingCall(node: IR.ComponentCall, scope: Map<string, string>, outVar: string, indent: string, foreign: boolean): string {
    const child = node.children.find(
      (c): c is IR.DynamicBinding => c instanceof IR.DynamicBinding && c.kind === 'text' && !!c.expression.ast,
    );
    const fn = child?.expression.ast as any;
    if (!fn || (fn.type !== 'ArrowFunctionExpression' && fn.type !== 'FunctionExpression')) {
      throw new PhpCompileError('SSR_UNSUPPORTED_PENDING', '<Pending> requires a single async function child.', this.activeFile || this.file, 0, 0);
    }
    if (fn.body?.type === 'BlockStatement') {
      const lines: string[] = [];
      for (const statement of fn.body.body) {
        if (statement.type === 'ReturnStatement') {
          const code = this.emitPendingResolved(statement.argument, scope, outVar, indent, foreign);
          if (code) lines.push(code);
          continue;
        }
        const code = this.emitter.compileStatements([statement], scope, indent).trimEnd();
        if (code) lines.push(code);
      }
      return lines.join('\n');
    }
    return this.emitPendingResolved(fn.body, scope, outVar, indent, foreign);
  }

  private push(outVar: string, indent: string, valuePhp: string): string {
    return `${indent}${outVar}[] = ${valuePhp};`;
  }

  private emitNode(node: IR.IRNode, scope: Map<string, string>, outVar: string, indent: string, foreign: boolean): string {
    if (node instanceof IR.StaticNode) return this.emitStatic(node, scope, outVar, indent, foreign);
    if (node instanceof IR.TextNode) {
      if (!node.value) return '';
      return this.push(outVar, indent, phpString(escapeHtml(node.value)));
    }
    if (node instanceof IR.DynamicBinding) {
      if (node.kind === 'attribute') return '';
      const rawInner = isRawCall(node.expression.ast);
      const expr = rawInner
        ? this.emitter.compileExpression(rawInner, scope)
        : this.emitExpression(node.expression, scope);
      return this.push(outVar, indent, `${RT}ssr_text(${expr}, ${rawInner ? 'true' : 'false'})`);
    }
    if (node instanceof IR.OpaqueDynamicRegion) {
      const cond = this.emitCondition(node.condition, scope);
      const lines: string[] = [];
      lines.push(`${indent}if (${cond}) {`);
      lines.push(this.emitNodes(node.consequentNodes, new Map(scope), outVar, indent + '  ', foreign));
      if (node.alternateNodes.length > 0) {
        lines.push(`${indent}} else {`);
        lines.push(this.emitNodes(node.alternateNodes, new Map(scope), outVar, indent + '  ', foreign));
      }
      lines.push(`${indent}}`);
      return lines.join('\n');
    }
    if (node instanceof IR.MapRegion) return this.emitMap(node, scope, outVar, indent, foreign);
    if (node instanceof IR.WhileLoop) {
      const cond = this.emitCondition(node.condition, scope);
      const lines: string[] = [];
      if (node.isDoWhile) {
        lines.push(`${indent}do {`);
        lines.push(this.emitNodes(node.bodyTemplate, new Map(scope), outVar, indent + '  ', foreign));
        lines.push(`${indent}} while (${cond});`);
      } else {
        lines.push(`${indent}while (${cond}) {`);
        lines.push(this.emitNodes(node.bodyTemplate, new Map(scope), outVar, indent + '  ', foreign));
        lines.push(`${indent}}`);
      }
      return lines.join('\n');
    }
    if (node instanceof IR.SwitchBlock) {
      const disc = this.emitExpression(node.discriminant, scope);
      const lines: string[] = [`${indent}switch (${disc}) {`];
      for (const c of node.cases) {
        if (c.test) lines.push(`${indent}  case ${this.emitExpression(c.test, scope)}:`);
        else lines.push(`${indent}  default:`);
        lines.push(this.emitNodes(c.body, new Map(scope), outVar, indent + '    ', foreign));
      }
      lines.push(`${indent}}`);
      return lines.join('\n');
    }
    if (node instanceof IR.TryCatch) {
      const bodyScope = new Map(scope);
      const lines: string[] = [`${indent}try {`];
      lines.push(this.emitNodes(node.bodyTemplate, bodyScope, outVar, indent + '  ', foreign));
      lines.push(`${indent}} catch (\\Throwable ${node.catchParamName ? phpVar(node.catchParamName) : '$__err'}) {`);
      const catchScope = new Map(scope);
      if (node.catchParamName) catchScope.set(node.catchParamName, phpVar(node.catchParamName));
      lines.push(this.emitNodes(node.catchBody, catchScope, outVar, indent + '  ', foreign));
      lines.push(`${indent}}`);
      return lines.join('\n');
    }
    if (node instanceof IR.ForLoop) {
      if (node.kind === 'for-in') {
        const header = parseStatement(`for (${node.init} in ${node.condition.raw}) {}`, this.file) as any;
        let name: string | null = null;
        const left = header.left;
        if (left?.type === 'VariableDeclaration' && left.declarations?.[0]?.id?.type === 'Identifier') {
          name = left.declarations[0].id.name;
        } else if (left?.type === 'Identifier') {
          name = left.name;
        }
        if (!name) {
          throw new PhpCompileError('SSR_UNSUPPORTED_LOOP', `Unsupported for-in loop head: ${node.init}`, this.file, 0, 0);
        }
        const bodyScope = new Map(scope);
        const bound = bodyScope.get(name) || this.emitter.bindName(name, bodyScope);
        const arr = this.emitExpression(node.condition, scope);
        const lines: string[] = [];
        lines.push(`${indent}foreach (${RT}for_in_values(${arr}) as ${bound}) {`);
        lines.push(this.emitNodes(node.bodyTemplate, bodyScope, outVar, indent + '  ', foreign));
        lines.push(`${indent}}`);
        return lines.join('\n');
      }
      const bodyScope = new Map(scope);
      let initSource = node.init.trim();
      while (initSource.endsWith(';')) initSource = initSource.slice(0, -1).trimEnd();
      const init = initSource ? this.emitter.compileStatements([parseStatement(initSource, this.file)], bodyScope, indent + '  ') : '';
      const cond = this.emitCondition(node.condition, bodyScope);
      let updateSource = node.update.trim();
      while (updateSource.endsWith(';')) updateSource = updateSource.slice(0, -1).trimEnd();
      const update = updateSource ? this.emitter.compileExpression(parseExpression(updateSource, this.file), bodyScope) : '';
      const lines: string[] = [];
      if (init) lines.push(trimTrailingNewlines(init));
      lines.push(`${indent}for (; ${cond}; ${update}) {`);
      lines.push(this.emitNodes(node.bodyTemplate, bodyScope, outVar, indent + '  ', foreign));
      lines.push(`${indent}}`);
      return lines.join('\n');
    }
    if (node instanceof IR.TrackDecl) {
      // `let &[value, cell] = track(init)`: node.name is the VALUE binding,
      // node.rawName the explicit CELL binding. Binding only one name (the
      // old `rawName || name`) left the other variable undefined — the
      // into-cell pattern rendered fallbacks and `data` reads were PHP
      // notices. Two bindings: a real cell plus a live reference to its
      // value slot, so useFetch `into` writes are visible to later reads and
      // reactive assignments write through. Single binding: plain value.
      const valueName = node.name;
      const cellName = node.rawName;
      const init = this.emitter.compileExpression(parseExpression(node.init, this.file), scope);
      if (!cellName) {
        let bound = scope.get(valueName);
        if (!bound || bound.startsWith(RT)) bound = this.emitter.bindName(valueName, scope);
        return `${indent}${bound} = ${init};`;
      }
      let cellBound = scope.get(cellName);
      if (!cellBound || cellBound.startsWith(RT)) cellBound = this.emitter.bindName(cellName, scope);
      let valueBound = scope.get(valueName);
      if (!valueBound || valueBound.startsWith(RT)) valueBound = this.emitter.bindName(valueName, scope);
      const lines = [`${indent}${cellBound} = ${RT}ssr_cell(${init});`];
      if (valueBound !== cellBound) lines.push(`${indent}${valueBound} = &${cellBound}->value;`);
      return lines.join('\n');
    }
    if (node instanceof IR.RuntimeStatement) {
      if (!node.ast) {
        throw new PhpCompileError('SSR_UNSUPPORTED_STATEMENT', `SSR statement has no AST: ${node.raw}`, this.file, 0, 0);
      }
      const code = this.emitter.compileStatements([node.ast], scope, indent);
      return trimTrailingNewlines(code);
    }
    if (node instanceof IR.AwaitBoundary) {
      return this.emitNode(node.statement, scope, outVar, indent, foreign);
    }
    if (node instanceof IR.PendingBoundary) {
      return this.emitNodes(node.body, new Map(scope), outVar, indent, foreign);
    }
    if (node instanceof IR.ComponentCall) return this.emitComponentCall(node, scope, outVar, indent, foreign);
    if (node instanceof IR.ComponentRef) return '';
    if (node instanceof IR.ServerBlock) return this.emitNodes(node.children, new Map(scope), outVar, indent, foreign);
    if (node instanceof IR.ClientBlock) return '';
    if (node instanceof IR.HeadBlock) {
      const headVar = this.temp('__head');
      const lines: string[] = [`${indent}${headVar} = [];`];
      lines.push(this.emitNodes(node.children, new Map(scope), headVar, indent, foreign));
      lines.push(`${indent}$GLOBALS['__vesk_head_html'][] = implode('', ${headVar});`);
      return lines.join('\n');
    }
    if (node instanceof IR.SlotNode) {
      return this.push(outVar, indent, `${RT}ssr_flat($__props['children'] ?? '')`);
    }
    if (node instanceof IR.PropSlotRender) {
      return this.push(outVar, indent, `${RT}ssr_flat($__props[${phpString(node.propName)}] ?? '')`);
    }
    if (node instanceof IR.PropSlot) return '';
    if (node instanceof IR.BreakSignal) return `${indent}break;`;
    return '';
  }

  private emitMap(node: IR.MapRegion, scope: Map<string, string>, outVar: string, indent: string, foreign: boolean): string {
    const arr = this.emitExpression(node.expression, scope);
    const arrVar = this.temp('__arr');
    const lines: string[] = [`${indent}${arrVar} = ${arr};`];
    const hasAlt = node.alternateNodes.length > 0;
    if (hasAlt) {
      lines.push(`${indent}if (${RT}len(${arrVar}) === 0) {`);
      lines.push(this.emitNodes(node.alternateNodes, new Map(scope), outVar, indent + '  ', foreign));
      lines.push(`${indent}} else {`);
    }
    const bodyScope = new Map(scope);
    const itemVar = phpVar(node.itemVariable);
    bodyScope.set(node.itemVariable, itemVar);
    lines.push(`${indent}foreach (${RT}iter(${arrVar}) as ${itemVar}) {`);
    if (node.indexVariable) {
      const idxVar = phpVar(node.indexVariable);
      bodyScope.set(node.indexVariable, idxVar);
      lines.push(`${indent}  ${idxVar} = 0;`);
    }
    lines.push(this.emitNodes(node.bodyTemplate, bodyScope, outVar, indent + '  ', foreign));
    if (node.indexVariable) {
      lines.push(`${indent}  ${phpVar(node.indexVariable)}++;`);
    }
    lines.push(`${indent}}`);
    if (hasAlt) lines.push(`${indent}}`);
    return lines.join('\n');
  }

  private emitStatic(node: IR.StaticNode, scope: Map<string, string>, outVar: string, indent: string, foreign: boolean): string {
    const dynAttrs = new Set<string>();
    for (const child of node.children) {
      if (child instanceof IR.DynamicBinding && child.kind === 'attribute' && child.target !== null && child.target !== 'ref' && !isEvent(child.target)) {
        dynAttrs.add(child.target);
      }
    }
    let open = '<' + node.tag;
    for (const attr of node.attributes) {
      if (dynAttrs.has(attr.name)) continue;
      if (isEvent(attr.name) && attr.value === '') continue;
      if (attr.value === '') open += ' ' + attr.name;
      else open += ' ' + attr.name + '="' + escapeAttrValue(attr.value) + '"';
    }
    const lines: string[] = [];
    if (node.selfClosing) {
      const voidOrForeign = VOID_ELEMENTS.has(node.tag) || foreign;
      const tail = voidOrForeign ? ' />' : `></${node.tag}>`;
      let expr = phpString(open);
      for (const child of node.children) {
        if (child instanceof IR.DynamicBinding && child.kind === 'attribute' && child.target !== null && child.target !== 'ref' && !isEvent(child.target)) {
          expr += ` . ${RT}ssr_attr(${phpString(child.target)}, ${this.emitExpression(child.expression, scope)})`;
        }
      }
      expr += ` . ${phpString(tail)}`;
      lines.push(this.push(outVar, indent, expr));
      return lines.join('\n');
    }
    let expr = phpString(open);
    for (const child of node.children) {
      if (child instanceof IR.DynamicBinding && child.kind === 'attribute' && child.target !== null && child.target !== 'ref' && !isEvent(child.target)) {
        expr += ` . ${RT}ssr_attr(${phpString(child.target)}, ${this.emitExpression(child.expression, scope)})`;
      }
    }
    lines.push(this.push(outVar, indent, expr + ` . ${phpString('>')}`));
    const nextForeign = foreign || node.tag === 'svg' || node.tag === 'math';
    const childNodes = node.children.filter(
      (c) => !(c instanceof IR.DynamicBinding && c.kind === 'attribute' && c.target !== 'ref'),
    );
    lines.push(this.emitNodes(childNodes, new Map(scope), outVar, indent, nextForeign));
    lines.push(this.push(outVar, indent, phpString(`</${node.tag}>`)));
    return lines.join('\n');
  }

  private emitComponentCall(node: IR.ComponentCall, scope: Map<string, string>, outVar: string, indent: string, foreign: boolean): string {
    if (node.componentName === 'Pending') {
      return this.emitPendingCall(node, scope, outVar, indent, foreign);
    }
    if (node.calleeExpr) {
      throw new PhpCompileError('SSR_UNSUPPORTED_COMPONENT_CALLEE', `Member-expression component tags are not supported on the PHP target: ${node.calleeExpr}`, this.file, 0, 0);
    }
    const propsVar = this.temp('__props');
    const lines: string[] = [`${indent}${propsVar} = [];`];
    for (const prop of node.props) {
      const value = typeof prop.value === 'string'
        ? phpString(prop.value)
        : this.emitExpression(prop.value, scope);
      lines.push(`${indent}${propsVar}[${phpString(prop.name)}] = ${value};`);
    }
    for (const spread of node.spreadProps) {
      lines.push(`${indent}${propsVar} = ${RT}object_merge(${propsVar}, ${this.emitExpression(spread, scope)});`);
    }
    const slots = node.children.filter((c): c is IR.PropSlot => c instanceof IR.PropSlot);
    const regular = node.children.filter((c) => !(c instanceof IR.PropSlot));
    for (const slot of slots) {
      const slotVar = this.temp('__slot');
      lines.push(`${indent}${slotVar} = [];`);
      lines.push(this.emitNodes(slot.body, new Map(scope), slotVar, indent, foreign));
      lines.push(`${indent}${propsVar}[${phpString(slot.propName)}] = implode('', ${slotVar});`);
    }
    if (regular.length > 0) {
      const singleFn = regular.length === 1 && regular[0] instanceof IR.DynamicBinding && regular[0].kind === 'text'
        ? (regular[0].expression.ast as any)?.type
        : null;
      if (singleFn === 'ArrowFunctionExpression' || singleFn === 'FunctionExpression' || singleFn === 'Identifier' || singleFn === 'MemberExpression') {
        lines.push(`${indent}${propsVar}['children'] = ${this.emitExpression((regular[0] as IR.DynamicBinding).expression, scope)};`);
      } else {
        const childVar = this.temp('__child');
        lines.push(`${indent}${childVar} = [];`);
        lines.push(this.emitNodes(regular, new Map(scope), childVar, indent, foreign));
        lines.push(`${indent}${propsVar}['children'] = implode('', ${childVar});`);
      }
    }
    lines.push(this.push(outVar, indent, `${RT}ssr_component(${propsVar}, $__registry, ${phpString(node.componentName)})`));
    return lines.join('\n');
  }

  compile(pageFile: string, layoutFiles: string[]): string {
    const pageUnit = this.loadUnit(pageFile);
    for (const layout of layoutFiles) this.loadUnit(layout);
    const pageName = pageUnit.componentName || pageUnit.ir.components[0]?.name;
    if (!pageName) {
      throw new PhpCompileError('SSR_NO_COMPONENT', 'No component found in page file.', pageFile, 0, 0);
    }
    const layoutNames: string[] = [];
    for (const layout of layoutFiles) {
      const unit = this.byFile.get(resolve(layout))!;
      const name = unit.componentName || unit.ir.components[0]?.name;
      if (!name) throw new PhpCompileError('SSR_NO_COMPONENT', 'No component found in layout file.', layout, 0, 0);
      layoutNames.push(name);
    }

    const lines: string[] = [];
    lines.push('<?php');
    lines.push('declare(strict_types=1);');
    lines.push(`// @vesk-generated by @vesk/php-api from ${pageFile}`);
    lines.push('// Do not edit. The Vesk source is the source of truth.');
    lines.push(`require_once __DIR__ . '/../runtime/php-api.php';`);
    lines.push('');
    lines.push('$__components = [];');
    for (const unit of this.units) {
      lines.push(this.emitFile(unit));
      lines.push('');
    }
    lines.push('$__page = ' + phpString(pageName) + ';');
    lines.push(`$__layouts = [${layoutNames.map(phpString).join(', ')}];`);
    lines.push(`$__documentOptions = [`);
    lines.push(`  'cssUrls' => ${phpArray(this.cssUrls || [])},`);
    lines.push(`  'headExtra' => ${phpString(this.headExtra || '')},`);
    lines.push(`  'clientScriptUrl' => ${phpString(this.clientScriptUrl || '')},`);
    lines.push(`  'clientScriptIntegrity' => ${phpString(this.clientScriptIntegrity || '')},`);
    lines.push('];');
    lines.push('return [');
    lines.push('  \'components\' => $__components,');
    lines.push('  \'render\' => function (array $props) use ($__components, $__page, $__layouts, $__documentOptions): string {');
    lines.push('    $GLOBALS[\'__vesk_head_html\'] = [];');
    lines.push('    $GLOBALS[\'__vesk_ssr_data_store\'] = [];');
    lines.push(`    $body = ${RT}ssr_component($props, $__components, $__page);`);
    lines.push('    for ($i = count($__layouts) - 1; $i >= 1; $i--) {');
    lines.push('      $body = ' + RT + 'ssr_component([\'params\' => $props[\'params\'] ?? [], \'children\' => $body], $__components, $__layouts[$i]);');
    lines.push('    }');
    lines.push('    if (count($__layouts) > 0) {');
    lines.push('      $body = ' + RT + 'ssr_component([\'params\' => $props[\'params\'] ?? [], \'children\' => $body], $__components, $__layouts[0]);');
    lines.push('    }');
    lines.push('    $head = implode(\'\', $GLOBALS[\'__vesk_head_html\'] ?? []);');
    lines.push('    $GLOBALS[\'__vesk_head_html\'] = [];');
    lines.push('    return ' + RT + 'ssr_document($body, $head, $__documentOptions);');
    lines.push('  },');
    lines.push('];');
    lines.push('');
    return lines.join('\n');
  }

  cssUrls: string[] = [];
  headExtra = '';
  clientScriptUrl = '';
  clientScriptIntegrity = '';
}

function phpArray(values: string[]): string {
  if (values.length === 0) return '[]';
  return '[' + values.map(phpString).join(', ') + ']';
}

export function compilePhpSsrPage(input: PhpSsrPageInput): PhpSsrPageOutput {
  const compiler = new SsrCompiler(input.pageFile, input.appDir);
  compiler.cssUrls = input.cssUrls || [];
  compiler.headExtra = input.headExtra || '';
  compiler.clientScriptUrl = input.clientScriptUrl || '';
  compiler.clientScriptIntegrity = input.clientScriptIntegrity || '';
  const php = compiler.compile(input.pageFile, input.layoutFiles);
  return { name: input.name, routePath: input.routePath, php };
}
