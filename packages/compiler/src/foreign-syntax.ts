/**
 * Foreign-framework syntax and unsupported JSX positions.
 *
 * AI-generated Vesk code routinely arrives wearing another framework's
 * clothes: React hooks and `className`, Vue directives, Svelte labels, and JSX
 * assigned to variables. The parser and IR happily carry most of it through,
 * so the failure moves to SSR or to a client chunk that no longer parses.
 *
 * These checks run on the AST (scope-aware) and on the finished IR (where the
 * compiler knows whether an expression will be emitted as markup or as plain
 * JavaScript). They are deliberately name-based only for syntax the compiler
 * cannot honor; they never rewrite user code.
 */
import type { Node as ESTreeNode } from 'estree';
import {
  AwaitBoundary,
  ClientBlock,
  ComponentCall,
  DynamicBinding,
  ForLoop,
  HeadBlock,
  MapRegion,
  OpaqueDynamicRegion,
  PendingBoundary,
  PropSlot,
  RuntimeStatement,
  ServerBlock,
  StaticNode,
  SwitchBlock,
  TrackDecl,
  TryCatch,
  WhileLoop,
  type ComponentIR,
} from '@vesk/compiler/src/ir';
import { VeskError, codeFrame } from '@vesk/compiler/src/errors';
import { parse } from '@vesk/compiler/src/parser';

function offsetToLineCol(source: string, offset: number): { line: number; column: number } {
  let line = 1;
  let lineStart = 0;
  for (let i = 0; i < offset && i < source.length; i++) {
    if (source[i] === '\n') {
      line++;
      lineStart = i + 1;
    }
  }
  return { line, column: offset - lineStart + 1 };
}

interface Ctx {
  compName: string;
  file?: string;
  source?: string;
  /** CallExpression nodes inside an `on*` handler value. */
  eventHandlerNodes?: WeakSet<object>;
}

function at(node: { start?: number }, ctx: Ctx): Record<string, unknown> {
  const opts: Record<string, unknown> = { inComponent: ctx.compName };
  if (ctx.file) opts.file = ctx.file;
  if (ctx.source && typeof node.start === 'number') {
    const { line, column } = offsetToLineCol(ctx.source, node.start);
    opts.line = line;
    opts.column = column;
    opts.frame = codeFrame(ctx.source, line, column);
  }
  return opts;
}

type BindingKind = 'value' | 'cell' | 'raw' | 'other';
interface Scope {
  names: Map<string, BindingKind>;
}

function pushScope(scopes: Scope[], scope: Scope): void {
  scopes.push(scope);
}

function lookUp(scopes: Scope[], name: string): BindingKind | undefined {
  for (let i = scopes.length - 1; i >= 0; i--) {
    const found = scopes[i].names.get(name);
    if (found !== undefined) return found;
  }
  return undefined;
}

function addPattern(scope: Scope, pattern: any, kind: BindingKind): void {
  if (!pattern || typeof pattern !== 'object') return;
  switch (pattern.type) {
    case 'Identifier':
      scope.names.set(String(pattern.name), kind);
      return;
    case 'ArrayPattern':
      for (const el of pattern.elements || []) addPattern(scope, el, 'other');
      return;
    case 'ObjectPattern':
      for (const prop of pattern.properties || []) {
        if (!prop) continue;
        if (prop.type === 'RestElement') addPattern(scope, prop.argument, 'other');
        else addPattern(scope, prop.value, 'other');
      }
      return;
    case 'AssignmentPattern':
      addPattern(scope, pattern.left, kind);
      return;
    case 'RestElement':
      addPattern(scope, pattern.argument, kind);
      return;
    case 'TSParameterProperty':
      addPattern(scope, pattern.parameter, kind);
      return;
    default:
      return;
  }
}

function isTrackCall(node: any): boolean {
  return (
    node?.type === 'CallExpression' &&
    node.callee?.type === 'Identifier' &&
    String(node.callee.name) === 'track'
  );
}

/**
 * Register the names a variable declaration introduces. Track() patterns get
 * special treatment: the first binding is the unwrapped value, the second is
 * the raw cell. Plain destructuring of track() has the same runtime shape even
 * without the `&`, so it is treated the same.
 */
function addDeclaration(scope: Scope, decl: any): void {
  if (!decl || decl.type !== 'VariableDeclarator') return;
  const id = decl.id;
  if (id?.type === 'ArrayPattern' && isTrackCall(decl.init)) {
    const elements = id.elements || [];
    const first = elements[0];
    const second = elements[1];
    if (first?.type === 'Identifier') scope.names.set(String(first.name), 'value');
    else addPattern(scope, first, 'other');
    if (second?.type === 'Identifier') scope.names.set(String(second.name), 'cell');
    else addPattern(scope, second, 'other');
    for (let i = 2; i < elements.length; i++) addPattern(scope, elements[i], 'other');
    return;
  }
  if (id?.type === 'Identifier') {
    scope.names.set(String(id.name), isTrackCall(decl.init) ? 'raw' : 'other');
    return;
  }
  addPattern(scope, id, 'other');
}

function specifierName(spec: any): string | null {
  if (!spec) return null;
  if (spec.type === 'ImportDefaultSpecifier') return String(spec.local?.name ?? '');
  if (spec.type === 'ImportNamespaceSpecifier') return String(spec.local?.name ?? '');
  if (spec.type === 'ImportSpecifier') return String(spec.local?.name ?? '');
  return null;
}

function declarationNames(node: any): string[] {
  if (!node) return [];
  if (node.type === 'FunctionDeclaration' || node.type === 'ClassDeclaration') {
    return node.id?.name ? [String(node.id.name)] : [];
  }
  if (node.type === 'VariableDeclaration') {
    const names: string[] = [];
    for (const decl of node.declarations || []) {
      if (decl.id?.type === 'Identifier') names.push(String(decl.id.name));
      else {
        const tmp: Scope = { names: new Map() };
        addPattern(tmp, decl.id, 'other');
        names.push(...tmp.names.keys());
      }
    }
    return names;
  }
  return [];
}

function collectBlock(scope: Scope, statements: any[]): void {
  for (const stmt of statements || []) collectStatement(scope, stmt);
}

function collectStatement(scope: Scope, stmt: any): void {
  if (!stmt || typeof stmt !== 'object') return;
  switch (stmt.type) {
    case 'ImportDeclaration':
      for (const spec of stmt.specifiers || []) {
        const name = specifierName(spec);
        if (name) scope.names.set(name, 'other');
      }
      return;
    case 'VariableDeclaration':
      for (const decl of stmt.declarations || []) addDeclaration(scope, decl);
      return;
    case 'FunctionDeclaration':
    case 'ClassDeclaration':
      for (const name of declarationNames(stmt)) scope.names.set(name, 'other');
      return;
    case 'ExportNamedDeclaration':
    case 'ExportDefaultDeclaration':
      if (stmt.declaration) collectStatement(scope, stmt.declaration);
      return;
    default:
      return;
  }
}

const FOREIGN_CALLS = new Map<string, string>([
  ['useState', 'Use a track() cell: `const &[value] = track(initial)`'],
  ['useEffect', 'Use `effect(() => { ... })` for reactive work, or `on_destroy(() => { ... })` for teardown'],
  ['useMemo', 'Use `derived(() => ...)` or compute the value directly during render'],
  ['useRef', 'Use a track() cell for mutable state, or pass `ref={...}` to a DOM element'],
  ['useContext', 'Use `createContext()` / `Context` from the Vesk runtime'],
  ['useReducer', 'Use `track()` cells and plain state transitions'],
  ['useCallback', 'Define the function during render; Vesk has no hook dependency arrays'],
  ['useLayoutEffect', 'Use `effect(() => { ... })`'],
  ['useId', 'Use a deterministic id from props or a module counter'],
  ['useTransition', 'Use `pending()` boundaries or a `track()` boolean'],
  ['useDeferredValue', 'Use `track()` plus `flushSync()` only where a synchronous flush is required'],
  ['useSyncExternalStore', 'Use `track()` / `derived()`'],
  ['useImperativeHandle', 'Expose props or a track() cell instead of an imperative handle'],
  ['useDebugValue', 'No equivalent is needed'],
  ['useOptimistic', 'Use a `track()` cell and reconcile it after the request settles'],
  ['useActionState', 'Use `defineAction()` and `useFetch()`'],
  ['useFormStatus', 'Use the pending/submitting state returned by `useFetch()` or your action'],
  ['forwardRef', 'Pass a DOM `ref` prop instead of wrapping the component'],
  ['memo', 'Components are fine-grained; no memo wrapper is needed'],
  ['lazy', 'Use a lazy import or a island/route boundary instead'],
  ['ref', 'Use a `track()` cell for state, or `ref={...}` for a DOM node'],
  ['reactive', 'Use `track()` / `tracked_object()`'],
  ['computed', 'Use `derived(() => ...)`'],
  ['watch', 'Use `effect(() => { ... })`'],
  ['watchEffect', 'Use `effect(() => { ... })`'],
  ['onMounted', 'Use `effect(() => { ... })`'],
  ['onUnmounted', 'Use `on_destroy(() => { ... })`'],
  ['onBeforeMount', 'Use `effect(() => { ... })`'],
  ['onBeforeUnmount', 'Use `on_destroy(() => { ... })`'],
  ['nextTick', 'Use `tick()` or `flushSync()`'],
  ['defineProps', 'Declare props in the component signature: `component App(props: Props)`'],
  ['defineEmits', 'Pass callbacks as props'],
  ['defineExpose', 'Expose values through props/callbacks'],
  ['provide', 'Use `createContext()` and pass the context explicitly'],
  ['inject', 'Use `createContext()` and read it from props/scope'],
  ['onMount', 'Use `effect(() => { ... })`'],
  ['onDestroy', 'Use `on_destroy(() => { ... })`'],
  ['createEventDispatcher', 'Pass callbacks as props'],
  ['writable', 'Use `track()` for local state or a module-level track() store'],
  ['readable', 'Use `derived(() => ...)`'],
  ['getContext', 'Use `createContext()` from the Vesk runtime'],
  ['setContext', 'Use `createContext()` from the Vesk runtime'],
  ['$state', 'Use `track()`'],
  ['$derived', 'Use `derived(() => ...)`'],
  ['$effect', 'Use `effect(() => { ... })`'],
  ['$props', 'Declare props in the component signature'],
  ['$bindable', 'Use `bindValue()` / a controlled prop'],
  ['$inspect', 'Use a normal log/effect'],
  ['$host', 'Use props instead of Svelte host access'],
  ['batch', 'Vesk has no batch(); updates flush automatically. Use `flushSync()` if you must force a synchronous flush'],
]);

const FOREIGN_MODULES: Array<{ prefix: string; hint: string }> = [
  { prefix: 'react', hint: 'Vesk has no React hooks or React components; use track(), effect(), and Vesk components' },
  { prefix: 'react-dom', hint: 'Vesk hydrates through @vesk/runtime; do not import React DOM' },
  { prefix: 'next', hint: 'Vesk has its own file router and server APIs; remove the Next.js import' },
  { prefix: 'vue', hint: 'Vesk uses track()/derived() instead of Vue refs/reactives' },
  { prefix: '@vue/', hint: 'Vesk does not use Vue packages; use the Vesk runtime primitives' },
  { prefix: 'svelte', hint: 'Vesk uses track()/effect() instead of Svelte stores and lifecycle hooks' },
  { prefix: '@angular/', hint: 'Vesk does not use Angular; use statement-mode components' },
];

function foreignModuleHint(source: string): string | null {
  for (const entry of FOREIGN_MODULES) {
    if (source === entry.prefix || source.startsWith(`${entry.prefix}/`)) return entry.hint;
  }
  return null;
}

function importIsTypeOnly(node: any): boolean {
  if (node.importKind === 'type') return true;
  const specs = node.specifiers || [];
  return specs.length > 0 && specs.every((spec: any) => spec.importKind === 'type');
}

function checkImport(node: any, ctx: Ctx): void {
  const source = String(node.source?.value ?? '');
  const hint = foreignModuleHint(source);
  if (!hint || importIsTypeOnly(node)) return;
  throw VeskError.foreignSyntax(
    source,
    `Imports from '${source}' do not work in Vesk.`,
    [hint + '.', 'Remove the import and use the Vesk equivalent.'],
    at(node as never, ctx) as never,
  );
}

const FOREIGN_JSX_COMPONENTS = new Map<string, string>([
  ['Suspense', 'Use a `pending()` boundary or `AwaitBoundary`'],
  ['StrictMode', 'Vesk has no StrictMode wrapper; remove it'],
  ['Fragment', 'Use a bare `<>...</>` fragment'],
]);

function jsxName(name: any): string | null {
  if (!name || typeof name !== 'object') return null;
  if (name.type === 'JSXIdentifier') return String(name.name);
  return null;
}

function isIntrinsicElement(name: any): boolean {
  const text = jsxName(name);
  if (!text) return false;
  const first = text[0] ?? '';
  return (first >= 'a' && first <= 'z') || text.includes('-');
}

function capitalize(text: string): string {
  return text.length === 0 ? text : text[0].toUpperCase() + text.slice(1);
}

function checkJsxAttribute(attr: any, intrinsic: boolean, ctx: Ctx): void {
  if (!intrinsic) return;
  const name = attr?.name;
  if (!name) return;

  if (name.type === 'JSXNamespacedName') {
    const ns = String(name.namespace?.name ?? '');
    const local = String(name.name?.name ?? '');
    if (ns === 'on') {
      throw VeskError.foreignSyntax(
        `on:${local}`,
        `\`on:${local}\` is Svelte event syntax; Vesk uses camelCase event props.`,
        [`Use \`on${capitalize(local)}={handler}\` instead.`, 'Event handler attributes are client-only and never rendered into SSR HTML.'],
        at(attr as never, ctx) as never,
      );
    }
    if (ns === 'bind') {
      throw VeskError.foreignSyntax(
        `bind:${local}`,
        `\`bind:${local}\` is Svelte binding syntax; Vesk has no implicit two-way bindings.`,
        [`Use \`ref={bindValue(cell)}\` for an input value.`, `Or use a controlled \`value={...}\` plus an \`onInput\` handler.`],
        at(attr as never, ctx) as never,
      );
    }
    if (ns === 'class' || ns === 'style' || ns === 'use') {
      throw VeskError.foreignSyntax(
        `${ns}:${local}`,
        `\`${ns}:${local}\` is Svelte directive syntax; Vesk has no attribute directives.`,
        [`Use a normal \`class={...}\` or \`style={...}\` expression instead.`],
        at(attr as never, ctx) as never,
      );
    }
    // xlink:* / xml:* / xmlns:* are real namespaced SVG attributes.
    return;
  }

  if (name.type !== 'JSXIdentifier') return;
  const attrName = String(name.name);

  if (attrName === 'className') {
    throw VeskError.foreignSyntax(
      attrName,
      '`className` is a React prop; Vesk uses `class`.',
      ['Use `class="..."` or `class={expr}`.', 'Dynamic class values are supported; the compiler keeps them reactive.'],
      at(attr as never, ctx) as never,
    );
  }
  if (attrName === 'htmlFor') {
    throw VeskError.foreignSyntax(
      attrName,
      '`htmlFor` is a React prop; Vesk uses `for`.',
      ['Use `for="field-id"` on a `<label>`.'],
      at(attr as never, ctx) as never,
    );
  }
  if (attrName === 'dangerouslySetInnerHTML') {
    throw VeskError.foreignSyntax(
      attrName,
      '`dangerouslySetInnerHTML` is not supported in Vesk JSX.',
      [
        'Vesk escapes text children by default; render the text as a normal child.',
        'For trusted Markdown/HTML, use `<Md source={...} />` so the raw-HTML policy is explicit.',
      ],
      at(attr as never, ctx) as never,
    );
  }
  if (attrName === 'defaultValue' || attrName === 'defaultChecked' || attrName === 'suppressHydrationWarning' || attrName === 'suppressContentEditableWarning') {
    throw VeskError.foreignSyntax(
      attrName,
      `\`${attrName}\` is a React-only prop and has no Vesk meaning.`,
      ['Use a `track()` cell plus `ref={bindValue(cell)}` / `ref={bindChecked(cell)}`.', 'Remove hydration-suppression props; Vesk reconciles hydration mismatches itself.'],
      at(attr as never, ctx) as never,
    );
  }
  if (attrName.startsWith('v-')) {
    const directive = attrName.slice(2);
    const hints: Record<string, string[]> = {
      if: ['Use statement-mode `if (cond) { <p>...</p> }`.'],
      'else-if': ['Use `else if (cond) { ... }` in statement mode.'],
      else: ['Use `else { ... }` in statement mode.'],
      for: ['Use statement-mode `for (const item of items) { <li>{item}</li> }` or `items.map(...)` inside JSX.'],
      model: ['Use `ref={bindValue(cell)}` for two-way input binding.'],
      show: ['Use `class={cond ? "" : "hidden"}` or an `if` branch.'],
      html: ['Use `<Md source={...} />` for trusted HTML; text is escaped by default.'],
      text: ['Render the value as a child: `{value}`.'],
      bind: ['Use `ref={bindValue(cell)}` / `ref={bindChecked(cell)}`.'],
      on: ['Use camelCase event props such as `onClick={handler}`.'],
      slot: ['Pass JSX as children instead of named slots.'],
    };
    throw VeskError.foreignSyntax(
      attrName,
      `\`${attrName}\` is Vue syntax; Vesk does not translate directives.`,
      hints[directive] ?? ['Remove the directive and use Vesk JSX/statement-mode constructs.'],
      at(attr as never, ctx) as never,
    );
  }
}

function checkCall(node: any, scopes: Scope[], ctx: Ctx): void {
  const callee = node?.callee;
  if (!callee) return;
  const inHandler = ctx.eventHandlerNodes?.has(node) === true;

  if (callee.type === 'Identifier') {
    const name = String(callee.name);
    const kind = lookUp(scopes, name);
    if (kind === 'cell' || kind === 'raw') {
      if (inHandler) return;
      throw VeskError.cellCalledAsFunction(name, at(node as never, ctx) as never);
    }
    if (kind === 'value') {
      if (inHandler) return;
      throw VeskError.foreignSyntax(
        name,
        `\`${name}()\` calls the unwrapped value of track(), not a setter.`,
        ['Use the raw cell to write: `const &[value, cell] = track(0)` then `cell.set(...)` or `set(cell, ...)`.', `Or write the TrackDecl value directly inside an event handler: \`${name} = next\`.`],
        at(node as never, ctx) as never,
      );
    }
    if (kind === undefined) {
      const hint = FOREIGN_CALLS.get(name);
      if (hint) {
        throw VeskError.foreignSyntax(
          `${name}()`,
          `\`${name}()\` is not a Vesk API.`,
          [hint + '.', 'Remove the framework import or hook call.'],
          at(node as never, ctx) as never,
        );
      }
    }
    if (name === 'set' && node.arguments?.length > 0) {
      // `set(value, …)` is valid inside JSX, handlers, and effect callbacks —
      // the compiler rewrites it there. Only the bare body-statement form is
      // wrong, and abuse-checks owns that narrower diagnostic (V0503).
      return;
    }
    return;
  }

  if (callee.type === 'MemberExpression' && !callee.computed && callee.property?.type === 'Identifier') {
    const object = callee.object;
    const prop = String(callee.property.name);
    if (object?.type === 'Identifier') {
      const objectName = String(object.name);
      if (lookUp(scopes, objectName) === 'value' && prop === 'value') {
        throw VeskError.trackedValueDotValue(objectName, at(node as never, ctx) as never);
      }
      if (objectName === 'React' && lookUp(scopes, objectName) === undefined) {
        throw VeskError.foreignSyntax(
          'React',
          '`React` is not available in Vesk components.',
          ['Use Vesk components, `track()` for state, and `effect()` for effects.', 'Remove the React import.'],
          at(node as never, ctx) as never,
        );
      }
      if (objectName === 'Vue' && lookUp(scopes, objectName) === undefined) {
        throw VeskError.foreignSyntax(
          'Vue',
          '`Vue` is not available in Vesk components.',
          ['Use `track()`/`derived()` and statement-mode JSX.', 'Remove the Vue import.'],
          at(node as never, ctx) as never,
        );
      }
    }
  }
}

function checkMember(node: any, scopes: Scope[], ctx: Ctx): void {
  if (node.computed || node.property?.type !== 'Identifier') return;
  if (node.object?.type !== 'Identifier') return;
  const objectName = String(node.object.name);
  if (lookUp(scopes, objectName) !== 'value') return;
  if (String(node.property.name) === 'value') {
    throw VeskError.trackedValueDotValue(objectName, at(node as never, ctx) as never);
  }
}

function checkJsxComponent(name: any, ctx: Ctx, scopes: Scope[]): void {
  const text = jsxName(name);
  if (!text) return;
  const hint = FOREIGN_JSX_COMPONENTS.get(text);
  if (!hint || lookUp(scopes, text) !== undefined) return;
  throw VeskError.foreignSyntax(
    `<${text}>`,
    `\`<${text}>\` is a React component; Vesk does not provide it.`,
    [hint + '.', 'Remove the React import and use Vesk boundaries/components.'],
    at(name as never, ctx) as never,
  );
}

function visit(node: any, scopes: Scope[], ctx: Ctx): void {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const child of node) visit(child, scopes, ctx);
    return;
  }

  switch (node.type) {
    case 'Program': {
      const scope: Scope = { names: new Map() };
      collectBlock(scope, node.body || []);
      for (const stmt of node.body || []) {
        if (stmt?.type === 'ImportDeclaration') checkImport(stmt, ctx);
      }
      pushScope(scopes, scope);
      for (const stmt of node.body || []) visit(stmt, scopes, ctx);
      scopes.pop();
      return;
    }
    case 'BlockStatement': {
      const scope: Scope = { names: new Map() };
      collectBlock(scope, node.body || []);
      pushScope(scopes, scope);
      for (const stmt of node.body || []) visit(stmt, scopes, ctx);
      scopes.pop();
      return;
    }
    case 'FunctionDeclaration':
    case 'FunctionExpression':
    case 'ArrowFunctionExpression': {
      const scope: Scope = { names: new Map() };
      if (node.id?.name) scope.names.set(String(node.id.name), 'other');
      for (const param of node.params || []) addPattern(scope, param, 'other');
      pushScope(scopes, scope);
      visit(node.body, scopes, ctx);
      scopes.pop();
      return;
    }
    case 'ComponentDeclaration': {
      const scope: Scope = { names: new Map() };
      for (const param of node.params || []) addPattern(scope, param, 'other');
      pushScope(scopes, scope);
      visit(node.body, scopes, ctx);
      scopes.pop();
      return;
    }
    case 'ForStatement': {
      const scope: Scope = { names: new Map() };
      if (node.init?.type === 'VariableDeclaration') collectStatement(scope, node.init);
      pushScope(scopes, scope);
      visit(node.init, scopes, ctx);
      visit(node.test, scopes, ctx);
      visit(node.update, scopes, ctx);
      visit(node.body, scopes, ctx);
      scopes.pop();
      return;
    }
    case 'ForInStatement':
    case 'ForOfStatement': {
      const scope: Scope = { names: new Map() };
      if (node.left?.type === 'VariableDeclaration') collectStatement(scope, node.left);
      pushScope(scopes, scope);
      visit(node.left, scopes, ctx);
      visit(node.right, scopes, ctx);
      visit(node.body, scopes, ctx);
      scopes.pop();
      return;
    }
    case 'CatchClause': {
      const scope: Scope = { names: new Map() };
      addPattern(scope, node.param, 'other');
      pushScope(scopes, scope);
      visit(node.body, scopes, ctx);
      scopes.pop();
      return;
    }
    case 'SwitchStatement': {
      const scope: Scope = { names: new Map() };
      for (const branch of node.cases || []) collectBlock(scope, branch.consequent || []);
      pushScope(scopes, scope);
      visit(node.discriminant, scopes, ctx);
      for (const branch of node.cases || []) {
        visit(branch.test, scopes, ctx);
        for (const stmt of branch.consequent || []) visit(stmt, scopes, ctx);
      }
      scopes.pop();
      return;
    }
    case 'LabeledStatement': {
      if (String(node.label?.name ?? '') === '$') {
        throw VeskError.foreignSyntax(
          '$:',
          '`$:` is Svelte reactive-label syntax; Vesk does not re-run labeled statements.',
          ['Use `const doubled = derived(() => count * 2)` for a computed value.', 'Or derive the value directly in JSX: `{count * 2}`.'],
          at(node as never, ctx) as never,
        );
      }
      visit(node.body, scopes, ctx);
      return;
    }
    case 'ImportDeclaration':
      return;
    case 'ExportNamedDeclaration':
    case 'ExportDefaultDeclaration': {
      if (node.declaration) {
        const names = declarationNames(node.declaration);
        if (names.includes('getServerSideProps')) {
          throw VeskError.foreignSyntax(
            'getServerSideProps',
            '`getServerSideProps` is a Next.js API; Vesk does not call it.',
            ['Use the `load()` export for server-side data.', 'Or fetch in `useFetch()` inside the component.'],
            at(node as never, ctx) as never,
          );
        }
        visit(node.declaration, scopes, ctx);
      }
      return;
    }
    case 'VariableDeclaration': {
      for (const decl of node.declarations || []) {
        visit(decl?.init, scopes, ctx);
        visitPatternDefaults(decl?.id, scopes, ctx);
      }
      return;
    }
    case 'CallExpression': {
      checkCall(node, scopes, ctx);
      visit(node.callee, scopes, ctx);
      for (const arg of node.arguments || []) visit(arg, scopes, ctx);
      return;
    }
    case 'MemberExpression': {
      checkMember(node, scopes, ctx);
      visit(node.object, scopes, ctx);
      if (node.computed) visit(node.property, scopes, ctx);
      return;
    }
    case 'JSXElement': {
      const intrinsic = isIntrinsicElement(node.openingElement?.name);
      checkJsxComponent(node.openingElement?.name, ctx, scopes);
      for (const attr of node.openingElement?.attributes || []) {
        if (attr?.type === 'JSXAttribute') checkJsxAttribute(attr, intrinsic, ctx);
        visit(attr, scopes, ctx);
      }
      for (const child of node.children || []) visit(child, scopes, ctx);
      return;
    }
    case 'JSXFragment': {
      for (const child of node.children || []) visit(child, scopes, ctx);
      return;
    }
    default: {
      for (const key of Object.keys(node)) {
        if (key === 'loc' || key === 'range' || key === 'start' || key === 'end' || key === 'raw' || key === 'source') continue;
        visit(node[key], scopes, ctx);
      }
    }
  }
}

function visitPatternDefaults(pattern: any, scopes: Scope[], ctx: Ctx): void {
  if (!pattern || typeof pattern !== 'object') return;
  switch (pattern.type) {
    case 'AssignmentPattern':
      visit(pattern.right, scopes, ctx);
      visitPatternDefaults(pattern.left, scopes, ctx);
      return;
    case 'ArrayPattern':
      for (const el of pattern.elements || []) visitPatternDefaults(el, scopes, ctx);
      return;
    case 'ObjectPattern':
      for (const prop of pattern.properties || []) {
        if (prop?.type === 'RestElement') visitPatternDefaults(prop.argument, scopes, ctx);
        else if (prop) visitPatternDefaults(prop.value, scopes, ctx);
      }
      return;
    case 'RestElement':
      visitPatternDefaults(pattern.argument, scopes, ctx);
      return;
    default:
      return;
  }
}

/** Mark every AST node under a JSX `on*` attribute value. */
function collectEventHandlerNodes(ast: unknown): WeakSet<object> {
  const nodes = new WeakSet<object>();
  const visitNode = (node: any, insideHandler: boolean): void => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const child of node) visitNode(child, insideHandler);
      return;
    }
    if (insideHandler) nodes.add(node);
    if (node.type === 'JSXAttribute') {
      const raw = node.name?.type === 'JSXNamespacedName'
        ? `${node.name.namespace?.name}:${node.name.name?.name}`
        : String(node.name?.name ?? '');
      const isHandler = raw.length > 2 && raw.startsWith('on') && (raw[2] === ':' || (raw[2] >= 'A' && raw[2] <= 'Z'));
      visitNode(node.value, insideHandler || isHandler);
      return;
    }
    for (const key of Object.keys(node)) {
      if (key === 'loc' || key === 'range' || key === 'start' || key === 'end' || key === 'raw' || key === 'source') continue;
      visitNode(node[key], insideHandler);
    }
  };
  visitNode(ast, false);
  return nodes;
}

/** Scope-aware foreign-framework syntax check over a parsed program. */
export function validateForeignSyntax(ast: unknown, source?: string, file?: string): void {
  const ctx: Ctx = {
    compName: '<module>',
    file,
    source,
    eventHandlerNodes: collectEventHandlerNodes(ast),
  };
  visit(ast, [], ctx);
}

/** Find the first JSX node anywhere in an AST subtree. */
function findJsx(node: unknown): any | null {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findJsx(child);
      if (found) return found;
    }
    return null;
  }
  const record = node as Record<string, unknown>;
  if (record.type === 'JSXElement' || record.type === 'JSXFragment') return node;
  // A function returning JSX is markup, not a value: `<For>{(x) => <li/>}</For>`
  // and `const renderRow = (x) => <li/>` are supported render callbacks.
  if (
    record.type === 'ArrowFunctionExpression' ||
    record.type === 'FunctionExpression' ||
    record.type === 'FunctionDeclaration'
  ) {
    return null;
  }
  for (const key of Object.keys(record)) {
    if (key === 'loc' || key === 'range' || key === 'start' || key === 'end' || key === 'raw' || key === 'source') continue;
    const found = findJsx(record[key]);
    if (found) return found;
  }
  return null;
}

function throwIfJsx(ast: unknown, ctx: Ctx): void {
  const found = findJsx(ast);
  if (!found) return;
  throw VeskError.jsxOutsideRenderPosition(at(found as never, ctx) as never);
}

function walkUnsupportedJsx(node: unknown, ctx: Ctx): void {
  if (!node || typeof node !== 'object') return;

  if (node instanceof RuntimeStatement) {
    throwIfJsx(node.ast, ctx);
    return;
  }
  if (node instanceof DynamicBinding) {
    throwIfJsx(node.expression.ast, ctx);
    return;
  }
  if (node instanceof TrackDecl) {
    let ast: unknown = null;
    try {
      ast = parseExpression(node.init);
    } catch {
      return;
    }
    throwIfJsx(ast, ctx);
    return;
  }
  if (node instanceof OpaqueDynamicRegion) {
    throwIfJsx(node.condition?.ast ?? null, ctx);
    for (const child of node.consequentNodes || []) walkUnsupportedJsx(child, ctx);
    for (const child of node.alternateNodes || []) walkUnsupportedJsx(child, ctx);
    return;
  }
  if (node instanceof MapRegion) {
    throwIfJsx(node.expression?.ast ?? null, ctx);
    throwIfJsx(node.keyExpr?.ast ?? null, ctx);
    for (const child of node.bodyTemplate || []) walkUnsupportedJsx(child, ctx);
    for (const child of node.alternateNodes || []) walkUnsupportedJsx(child, ctx);
    return;
  }
  if (node instanceof ForLoop) {
    throwIfJsx(node.condition?.ast ?? null, ctx);
    for (const child of node.bodyTemplate || []) walkUnsupportedJsx(child, ctx);
    return;
  }
  if (node instanceof WhileLoop) {
    throwIfJsx(node.condition?.ast ?? null, ctx);
    for (const child of node.bodyTemplate || []) walkUnsupportedJsx(child, ctx);
    return;
  }
  if (node instanceof SwitchBlock) {
    throwIfJsx(node.discriminant?.ast ?? null, ctx);
    for (const branch of node.cases || []) {
      throwIfJsx(branch.test?.ast ?? null, ctx);
      for (const child of branch.body || []) walkUnsupportedJsx(child, ctx);
    }
    return;
  }
  if (node instanceof TryCatch) {
    for (const child of node.bodyTemplate || []) walkUnsupportedJsx(child, ctx);
    for (const child of node.catchBody || []) walkUnsupportedJsx(child, ctx);
    return;
  }
  if (node instanceof ComponentCall) {
    // Component props carry markup (slots, `<Pending fallback={<p/>}>`, render
    // callbacks) and are threaded as IR nodes, unlike a JSX value assigned to a
    // local or passed to a plain function.
    for (const child of node.children || []) walkUnsupportedJsx(child, ctx);
    return;
  }
  if (node instanceof PropSlot) {
    for (const child of node.body || []) walkUnsupportedJsx(child, ctx);
    return;
  }
  if (node instanceof PendingBoundary) {
    for (const child of node.body || []) walkUnsupportedJsx(child, ctx);
    for (const child of node.fallback || []) walkUnsupportedJsx(child, ctx);
    return;
  }
  if (node instanceof AwaitBoundary) {
    walkUnsupportedJsx(node.statement, ctx);
    return;
  }
  if (node instanceof StaticNode) {
    throwIfJsx(node.keyExpr?.ast ?? null, ctx);
    for (const child of node.children || []) walkUnsupportedJsx(child, ctx);
    return;
  }
  if (node instanceof ClientBlock || node instanceof ServerBlock || node instanceof HeadBlock) {
    for (const child of node.children || []) walkUnsupportedJsx(child, ctx);
    return;
  }

  const record = node as Record<string, unknown>;
  if (record.expression && typeof record.expression === 'object') {
    throwIfJsx((record.expression as { ast?: unknown }).ast ?? null, ctx);
  }
  for (const key of Object.keys(record)) {
    const value = record[key];
    if (Array.isArray(value)) for (const item of value) walkUnsupportedJsx(item, ctx);
    else if (value && typeof value === 'object' && (value as { constructor?: { name?: string } }).constructor?.name?.endsWith('Node')) {
      walkUnsupportedJsx(value, ctx);
    }
  }
}

/** Parse a track() initializer for JSX-position inspection. */
function parseExpression(text: string): unknown {
  return parse(`(${text})`);
}

/** Reject JSX that the IR would emit as a plain JavaScript value. */
export function validateUnsupportedJsx(comp: ComponentIR, file?: string, source?: string): void {
  const ctx: Ctx = { compName: comp.name, file, source };
  for (const node of comp.body) walkUnsupportedJsx(node, ctx);
}
