import { walk } from 'zimmerframe';
import { print } from 'esrap';
import ts from 'esrap/languages/ts';
import tsx from 'esrap/languages/tsx';
import type { IRNode, IRRoot, ComponentIR } from '@vesk/compiler/src/ir';
import {
  StaticNode,
  TextNode,
  DynamicBinding,
  OpaqueDynamicRegion,
  MapRegion,
  WhileLoop,
  SwitchBlock,
  TryCatch,
  ForLoop,
  TrackDecl,
  RuntimeStatement,
  AwaitBoundary,
  PendingBoundary,
  BreakSignal,
  ComponentRef,
  ComponentCall,
  regionMarkerId,
  ServerBlock,
  ClientBlock,
  HeadBlock,
  SlotNode,
  PropSlot,
  PropSlotRender,
} from '@vesk/compiler/src/ir';
import type { Expression } from '@vesk/compiler/src/ir';
import { parse } from '@vesk/compiler/src/parser';
import { generateIR } from '@vesk/compiler/src/ir-generator';
import { transformTopLevelForActions } from '@vesk/compiler/src/actions';
import { extractRuntimeNames, extractTopLevelNames } from '@vesk/compiler/src/server-utils';
import { importBindingPairs, localValueImportNames } from '@vesk/compiler/src/module-imports';
import { stripTrackGeneric, isIdentStart, isIdentChar } from '@vesk/compiler/src/scan';
import { importModuleTarget } from '@vesk/compiler/src/tokens';
import { collectVskReexportPaths, vskRegistryAliases } from '@vesk/compiler/src/vsk-imports';
import { inlineMdImportsFrom } from '@vesk/compiler/src/md-inline';
import { stripTsTypes, hasTsSyntax } from '@vesk/compiler/src/strip-ts';

function memberExpr(object: string, property: string): Record<string, unknown> {
  return {
    type: 'MemberExpression',
    object: { type: 'Identifier', name: object },
    property: { type: 'Identifier', name: property },
    computed: false,
    optional: false,
  };
}

function callExpr(callee: Record<string, unknown>, args: Record<string, unknown>[] = []): Record<string, unknown> {
  return { type: 'CallExpression', callee, arguments: args, optional: false };
}

/**
 * When `expr` is exactly `get(<word>)`, returns the word; otherwise `null`.
 * Used to substitute `get(tracked)` back to the raw tracked cell name.
 */
function isPlainIdentifier(text: string): boolean {
  if (!text || !isIdentStart(text[0])) return false;
  for (let i = 1; i < text.length; i++) {
    if (!isIdentChar(text[i])) return false;
  }
  return true;
}

function simpleGetName(expr: string): string | null {
  if (!expr.startsWith('get(') || !expr.endsWith(')')) return null;
  const inner = expr.slice(4, -1);
  if (inner.length === 0) return null;
  for (let i = 0; i < inner.length; i++) {
    const code = inner.charCodeAt(i);
    const ok = (code >= 48 && code <= 57) || (code >= 65 && code <= 90) || (code >= 97 && code <= 122) || code === 95;
    if (!ok) return null;
  }
  return inner;
}

const BINDING_REF_CALLS = ['bindValue', 'bindChecked', 'bindGroup'];

/**
 * A binding ref (`bindValue`/`bindChecked`/`bindGroup`) two-way-binds the raw
 * tracked CELL — the web runtime expects the cell object, never its current
 * value. transformTracked rewrites a virtual tracked name read to
 * `get(cell)`, so `ref={bindValue(name)}` would compile to
 * `bindValue(get(cell))` and hand the binding the cell's value. Untrack the
 * first argument back to the bare cell name (`bindValue(cell)`), mirroring
 * how a plain `ref={cell}` emits `set(cell, el)`. Function-form bindings
 * (`bindValue(() => get(x), v => set(x, v))`) never start with `get(` and
 * pass through unchanged. String scan only — no regex.
 */
function untrackBindingArg(expr: string): string {
  let head = -1;
  for (const name of BINDING_REF_CALLS) {
    if (expr.startsWith(`${name}(`)) {
      head = name.length;
      break;
    }
  }
  if (head < 0) return expr;
  const rest = expr.slice(head + 1);
  if (rest[0] !== 'g' || rest[1] !== 'e' || rest[2] !== 't' || rest[3] !== '(') return expr;
  let i = 4;
  let word = '';
  for (; i < rest.length; i++) {
    const c = rest.charCodeAt(i);
    const ok = (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95 || c === 36;
    if (!ok) break;
    word += rest[i];
  }
  if (word.length === 0 || rest[i] !== ')') return expr;
  const after = i + 1;
  if (rest[after] !== ',' && rest[after] !== ')') return expr;
  return expr.slice(0, head + 1) + word + rest.slice(after);
}

/**
 * For a `ref=` binding whose expression resolves to a tracked cell — either a
 * virtual name (`ref={box}` → emitted `get(boxCell)`) or the raw cell
 * (`ref={boxCell}` → emitted `boxCell`) — the compiled mount must SET the cell
 * to the element, not call the cell's current value. The old `(get(x))(el)`
 * call form is only correct for function refs (`ref={el => x = el}`).
 * Returns the cell name to assign, or null to keep the call form.
 */
function trackedRefTarget(expr: string, tracked: Map<string, TrackedInfo>): string | null {
  const cell = simpleGetName(expr);
  if (cell !== null) return cell;
  if (isPlainIdentifier(expr)) {
    const info = tracked.get(expr);
    if (info && info.kind === 'cell' && info.cellName === expr) return expr;
  }
  return null;
}

export interface TrackedInfo {
  cellName: string;
  kind: 'virtual' | 'cell' | 'item';
}

export function semicolonizeStatement(code: string): string {
  const trimmed = code.trimEnd();
  if (!trimmed || trimmed.endsWith(';') || trimmed.endsWith('}')) return code;
  return code + ';';
}

function containsJsx(node: any, depth = 0): boolean {
  if (!node || typeof node !== 'object' || depth > 40) return false;
  if (Array.isArray(node)) {
    for (const item of node) { if (containsJsx(item, depth + 1)) return true; }
    return false;
  }
  if (typeof node.type === 'string' && (node.type === 'JSXElement' || node.type === 'JSXFragment')) return true;
  for (const key of Object.keys(node)) {
    const v = (node as any)[key];
    if (v && typeof v === 'object' && containsJsx(v, depth + 1)) return true;
  }
  return false;
}

function printAst(ast: any): string {
  return print(ast, containsJsx(ast) ? tsx() : ts()).code;
}

/**
 * Converts a bare effect block (`{ <setup>; effect(fn); }`, the shape every
 * `ctx.effects.push` template produces) into an expression that runs the
 * block immediately and evaluates to the effect handle:
 * `(() => { <setup>; return effect(fn); })()`.
 *
 * Required when an effect is collected into a per-item effects array
 * (`__e.push(<block>)`): a raw block in expression position parses as an
 * object literal, so `let` declarations inside it are a SyntaxError that
 * kills the entire client chunk — and with it hydration for the whole page.
 * Falls back to a value-less IIFE when the block shape is unexpected.
 */
function effectBlockToHandlerExpr(eff: string): string {
  try {
    const ast = parse(eff) as unknown as { body?: Array<{ type?: string; body?: Array<{ type?: string; expression?: unknown }> }> };
    const block = ast.body?.[0];
    const stmts = block?.type === 'BlockStatement' ? block.body ?? [] : [];
    const last = stmts[stmts.length - 1];
    if (last?.type === 'ExpressionStatement' && last.expression) {
      const returning = { ...block, body: [...stmts.slice(0, -1), { type: 'ReturnStatement', argument: last.expression }] };
      const code = printAst(returning);
      if (code) return `(() => ${code})()`;
    }
  } catch {
    // fall through to the value-less IIFE below
  }
  return `(() => ${eff})()`;
}

export function transformTracked(irNode: Expression | RuntimeStatement | DynamicBinding, tracked: Map<string, TrackedInfo>): string {
  const ast = (irNode as any).ast;
  if (!ast) return (irNode as any).raw;
  const raw = (irNode as any).raw;
  if (tracked.size === 0) {
    if (typeof raw === 'string' && raw.length > 0) {
      if (!hasTsSyntax(ast)) return raw;
      return printAst(stripTsTypes(ast));
    }
    return printAst(stripTsTypes(ast));
  }
  const stripped = stripTsTypes(ast);

  const transformed = walk(stripped, tracked, {
    AssignmentExpression(node: any, context: any) {
      if (node.left.type === 'Identifier') {
        const info = context.state.get(node.left.name);
        if (info && info.kind !== 'item') {
          const right = context.visit(node.right);
          const setCall = { type: 'Identifier', name: 'set' } as const;
          if (node.operator === '=') {
            return callExpr(setCall, [
              { type: 'Identifier', name: info.cellName },
              right,
            ]);
          }
          const op = node.operator.slice(0, -1);
          const getCall = { type: 'Identifier', name: 'get' } as const;
          return callExpr(setCall, [
            { type: 'Identifier', name: info.cellName },
            {
              type: 'BinaryExpression',
              operator: op,
              left: callExpr(getCall, [
                { type: 'Identifier', name: info.cellName },
              ]),
              right,
            },
          ]);
        }
      }
      return context.next();
    },
    UpdateExpression(node: any, context: any) {
      if (node.argument.type === 'Identifier') {
        const info = context.state.get(node.argument.name);
        if (info && info.kind !== 'item') {
          const delta = node.operator === '++' ? 1 : -1;
          const setCall = { type: 'Identifier', name: 'set' } as const;
          const getCall = { type: 'Identifier', name: 'get' } as const;
          return callExpr(setCall, [
            { type: 'Identifier', name: info.cellName },
            {
              type: 'BinaryExpression',
              operator: '+',
              left: callExpr(getCall, [
                { type: 'Identifier', name: info.cellName },
              ]),
              right: { type: 'Literal', value: delta },
            },
          ]);
        }
      }
      return context.next();
    },
    Property(node: any, context: any) {
      // Shorthand `{ bump }` shares ONE node for key and value, so the key
      // skip below cannot apply. Rewriting the value makes the property
      // non-shorthand, and the shorthand flag has to go with it — otherwise
      // the printer emits `get(cell): get(cell)`, which is not parseable.
      if (node.shorthand && node.value && node.value.type === 'Identifier' && !node.computed) {
        const info = context.state.get(node.value.name);
        if (info && info.kind === 'virtual') {
          return {
            ...node,
            shorthand: false,
            value: callExpr({ type: 'Identifier', name: 'get' } as const, [
              { type: 'Identifier', name: info.cellName },
            ]),
          };
        }
      }
      return context.next();
    },
    Identifier(node: any, context: any) {
      const parent = context.path.at(-1);
      if (parent) {
        if (
          parent.type === 'AssignmentExpression' &&
          parent.left === node
        )
          return context.next();
        if (
          parent.type === 'UpdateExpression' &&
          parent.argument === node
        )
          return context.next();
        if (
          parent.type === 'MemberExpression' &&
          !parent.computed &&
          parent.property === node
        )
          // Non-computed member PROPERTY names are never identifier reads —
          // `props.items` must stay `props.items` even when a tracked binding
          // is also named `items`; only the `.object` side rewires.
          return context.next();
        if (
          parent.type === 'Property' &&
          parent.value === node &&
          parent.key &&
          parent.key.type === 'Identifier' &&
          parent.key.name === 'into'
        )
          return context.next();
        // A non-computed, non-shorthand property KEY is a name, not a read:
        // `{ bump: bump }` must keep the key `bump` even when `bump` is a
        // tracked cell — rewriting it yields the unparseable
        // `{ get(bump): get(bump) }`. Shorthand keys are the value node, so
        // they fall through to the rewrite below (with `shorthand` cleared).
        if (
          parent.type === 'Property' &&
          parent.key === node &&
          !parent.computed &&
          !parent.shorthand
        )
          return context.next();
        if (
          parent.type === 'MemberExpression' &&
          !parent.computed &&
          parent.object === node &&
          parent.property &&
          parent.property.type === 'Identifier' &&
          parent.property.name === 'set'
        )
          return context.next();
      }
      const info = context.state.get(node.name);
      if (info && info.kind === 'virtual') {
        const getCall = { type: 'Identifier', name: 'get' } as const;
        return callExpr(getCall, [
          { type: 'Identifier', name: info.cellName },
        ]);
      }
      return context.next();
    },
  });

  return print(transformed, containsJsx(transformed) ? tsx() : ts()).code;
}

import type { Node as ESTreeNode } from 'estree';

export function collectTrackedNames(body: IRNode[]): Map<string, TrackedInfo> {
  const names = new Map<string, TrackedInfo>();
  collectTrackedNamesInto(body, names);
  return names;
}

/**
 * A `track()` declaration is not always a direct child of the component body.
 * A guard-clause early return (`if (!props.x) return <empty/>;`) lowers to an
 * opaque region whose alternate branch carries the rest of the body — so the
 * track decls (and every assignment that must become `set(cell, …)`) live
 * inside `OpaqueDynamicRegion.alternateNodes`, not at the top level. Other
 * constructs (loops, switch cases, `{#server}` blocks, slot children) nest
 * bodies too. Miss one and the cell is emitted but never `get`/`set`-wrapped,
 * which both breaks reactivity and leaves `x = …` assigning to a `const`.
 */
function collectTrackedNamesInto(body: IRNode[], names: Map<string, TrackedInfo>): void {
  for (const node of body) {
    if (node instanceof TrackDecl) {
      const cellName = node.rawName || node.name;
      names.set(node.name, { cellName, kind: 'virtual' });
      if (node.rawName) names.set(node.rawName, { cellName, kind: 'cell' });
    } else if (node instanceof StaticNode || node instanceof ServerBlock || node instanceof ClientBlock || node instanceof HeadBlock) {
      collectTrackedNamesInto(node.children, names);
    } else if (node instanceof ComponentCall) {
      collectTrackedNamesInto(node.children, names);
    } else if (node instanceof PropSlot) {
      collectTrackedNamesInto(node.body, names);
    } else if (node instanceof MapRegion) {
      collectTrackedNamesInto(node.bodyTemplate, names);
      collectTrackedNamesInto(node.alternateNodes, names);
    } else if (node instanceof OpaqueDynamicRegion) {
      collectTrackedNamesInto(node.consequentNodes, names);
      collectTrackedNamesInto(node.alternateNodes, names);
    } else if (node instanceof WhileLoop || node instanceof ForLoop) {
      collectTrackedNamesInto(node.bodyTemplate, names);
    } else if (node instanceof TryCatch) {
      collectTrackedNamesInto(node.bodyTemplate, names);
      collectTrackedNamesInto(node.catchBody, names);
    } else if (node instanceof SwitchBlock) {
      for (const c of node.cases) collectTrackedNamesInto(c.body, names);
    }
  }
}

/**
 * Collect the tracked bindings a prop expression READS, so a string-returning
 * component call can be re-rendered when one of them changes.
 *
 * `primitive()` / `leaf()` bodies run once and their markup is converted once,
 * so a tracked read inside them subscribes nothing. The call site passes the
 * deps to {@link rerenderNode}, which re-reads them inside an effect.
 *
 * Property keys and member properties (`obj.bump`, `x.set(...)`) are not
 * tracked reads — only the object positions are, matching `transformTracked`.
 */
export function collectTrackedDeps(value: unknown, tracked: Map<string, TrackedInfo>): string[] {
  const ast = (value as { ast?: unknown } | null | undefined)?.ast;
  if (!ast || typeof ast !== 'object' || tracked.size === 0) return [];
  const found: string[] = [];
  const seen = new Set<string>();
  walk(ast as ESTreeNode, tracked, {
    Identifier(node, context) {
      const parent = context.path.at(-1) as
        | { type: string; computed?: boolean; property?: unknown; key?: unknown }
        | undefined;
      if (parent) {
        if (parent.type === 'MemberExpression' && !parent.computed && parent.property === node) return context.next();
        if (parent.type === 'Property' && parent.key === node) return context.next();
      }
      const info = context.state.get(node.name);
      if (info && !seen.has(node.name)) {
        seen.add(node.name);
        found.push(node.name);
      }
      return context.next();
    },
  });
  return found;
}

/**
 * Tracked reads inside a track/derived declaration init are re-emitted as
 * `get(…)` subscriptions so a `derived(() => … cell …)` (or
 * `track(() => … cell …)`) recomputes when the cell changes, instead of
 * reading the raw cell object as a key/property. The init is parsed with the
 * normal vesk parser so TS generics and `.vsk` syntax survive.
 */
export function transformTrackedInit(init: string, tracked: Map<string, TrackedInfo>): string {
  if (!init) return init;
  let expr: Record<string, unknown> | null = null;
  try {
    const prog = parse(`(${init})`) as unknown as { body?: Array<{ type: string; expression?: Record<string, unknown> }> };
    expr = prog.body?.[0]?.type === 'ExpressionStatement' ? (prog.body[0].expression ?? null) : null;
  } catch {
    // Unparseable init (defensive) — leave raw; the generated code is checked
    // for syntax at build time and would be reported there.
  }
  if (!expr) return init;
  return transformTracked({ raw: init, ast: expr as unknown as ESTreeNode } as Expression, tracked);
}

/**
 * Names a body-level `RuntimeStatement` binds (`const list = …`, `let x = …`),
 * including destructuring patterns (`const [searchParams] = useSearchParams()`).
 * Missing a destructured binding is not harmless: a later `TrackDecl` whose
 * initializer reads it would be hoisted above the declaration and throw a
 * temporal-dead-zone ReferenceError at render time.
 */
function runtimeDeclaredNames(node: IRNode): string[] {
  if (!(node instanceof RuntimeStatement)) return [];
  const stmt = node.ast as { type?: string; declarations?: Array<{ id?: unknown }> } | null;
  if (!stmt || stmt.type !== 'VariableDeclaration' || !stmt.declarations) return [];
  const out: string[] = [];
  const collect = (id: unknown): void => {
    if (!id || typeof id !== 'object') return;
    const n = id as Record<string, unknown>;
    if (n.type === 'Identifier' && typeof n.name === 'string') {
      out.push(n.name);
      return;
    }
    if (n.type === 'AssignmentPattern') {
      collect(n.left);
      return;
    }
    if (n.type === 'RestElement') {
      collect(n.argument);
      return;
    }
    if (n.type === 'ArrayPattern') {
      const elems = n.elements;
      if (Array.isArray(elems)) for (const el of elems) collect(el);
      return;
    }
    if (n.type === 'ObjectPattern') {
      const props = n.properties;
      if (!Array.isArray(props)) return;
      for (const p of props) {
        if (!p || typeof p !== 'object') continue;
        const prop = p as Record<string, unknown>;
        collect(prop.type === 'RestElement' ? prop.argument : prop.value);
      }
    }
  };
  for (const d of stmt.declarations) collect(d.id);
  return out;
}

/**
 * Whether a `TrackDecl` initializer reads any of `names`. Parsed with the vsk
 * parser (TS generics and `.vsk` syntax included) and walked AST-only — no
 * regex over source. An unparsable init reports `false`, which keeps the
 * previous hoist behaviour rather than silently changing emission order.
 */
function initReadsAnyOf(init: string, names: Set<string>): boolean {
  if (!init || names.size === 0) return false;
  let expr: Record<string, unknown> | null = null;
  try {
    const prog = parse(`(${init})`) as unknown as {
      body?: Array<{ type: string; expression?: Record<string, unknown> }>;
    };
    expr = prog.body?.[0]?.type === 'ExpressionStatement' ? (prog.body[0].expression ?? null) : null;
  } catch {
    return false;
  }
  if (!expr) return false;
  let found = false;
  const walk = (n: unknown): void => {
    if (found || !n || typeof n !== 'object') return;
    if (Array.isArray(n)) {
      for (const c of n) walk(c);
      return;
    }
    const t = (n as { type?: string }).type;
    if (typeof t !== 'string') return;
    if (t === 'Identifier') {
      if (names.has((n as { name: string }).name)) found = true;
      return;
    }
    if (t === 'MemberExpression') {
      const m = n as { computed?: boolean; object?: unknown; property?: unknown };
      walk(m.object);
      // A non-computed property is a field name, not a reference.
      if (m.computed) walk(m.property);
      return;
    }
    for (const key of Object.keys(n)) {
      if (key === 'loc' || key === 'range' || key === 'start' || key === 'end') continue;
      walk((n as Record<string, unknown>)[key]);
    }
  };
  walk(expr);
  return found;
}

const NON_BUBBLING_EVENTS = new Set([
  'focus', 'blur',
  'mouseenter', 'mouseleave',
  'scroll', 'resize',
  'load', 'error', 'unload', 'abort',
  'play', 'pause', 'ended', 'waiting',
  'canplay', 'canplaythrough', 'durationchange', 'emptied',
  'loadeddata', 'loadedmetadata', 'loadstart',
  'playing', 'progress', 'ratechange', 'seeked', 'seeking',
  'stalled', 'suspend', 'timeupdate', 'volumechange',
  'toggle',
]);

function indent(code: string, level = 1): string {
  const pad = '\t'.repeat(level);
  return code.split('\n').map((l) => (l ? pad + l : '')).join('\n');
}

/** Shared counter for generated `$n` identifiers. */
export type NameAlloc = { c: number };

/**
 * Allocates a disjoint `$n` name block per source file. esbuild's bundler
 * renames colliding top-level symbols when it links a chunk, and on 0.25.x
 * that rename can leave references inside nested closures pointing at the
 * pre-rename name — surfacing as `$nNN is not defined` at hydration. Seeding
 * every file from a hash of its path keeps the names globally unique so the
 * renamer has nothing to rename. Callers without a `sourcePath` keep the
 * historical `$n0…` numbering.
 */
export function nameAllocFor(sourcePath?: string, start = 0): NameAlloc {
  if (!sourcePath) return { c: start };
  let h = 0x811c9dc5;
  for (let i = 0; i < sourcePath.length; i++) {
    h ^= sourcePath.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return { c: h * 1_000_000 + start };
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const MATH_NS = 'http://www.w3.org/1998/Math/MathML';

/**
 * Namespace-aware element creation. A plain createElement('svg') builds an
 * HTML-namespaced element — the browser renders it as an empty inline box
 * (0x0), which is the "icon shrinks on click" bug when a reactive re-render
 * recreates an inline <svg> subtree. The roots themselves and everything
 * tracked inside <svg>/<math> (ctx depth) get createElementNS.
 */
function createElementExpr(tag: string, ctx: Ctx): string {
  const ns = tag === 'svg' || ctx.svgDepth > 0
    ? SVG_NS
    : (tag === 'math' || ctx.mathDepth > 0 ? MATH_NS : null);
  return ns
    ? `document.createElementNS(${JSON.stringify(ns)}, ${JSON.stringify(tag)})`
    : `document.createElement(${JSON.stringify(tag)})`;
}

class Ctx {
  lines: string[] = [];
  effects: string[] = [];
  alloc: NameAlloc;
  importedNames = new Set<string>();
  linkNames = new Set<string>();
  // Runtime component imports that claim their own SSR root via `nextElement`
  // (Link/NavLink/Md/Form/Field/LoadingIndicator) and return a DocumentFragment
  // when claimed. They need no call-site adoption guard — the guard targets
  // genuinely-plain components that never touch the walker.
  selfClaimNames = new Set<string>();
  delegatedEvents = new Set<string>();
  directEvents = new Set<string>();
hydrate = false;
  // Markerless structural hydration: claims run `nextElement(tag, skipK)` with
  // positional residue offsets and interior claims rebind the walker to the
  // claimed element (subWalker). Only meaningful when `hydrate` is also true.
  // Markerless is the DEFAULT; pass `markerless: false` to restore legacy
  // marker-mode claim emission.
  markerless = true;
  inTryBody = false;
  claimStatic = false;
  // Markerless only: the next real claim carries a compiler-generated static
  // class descriptor so a same-tag but structurally different SSR slot is
  // substituted instead of adopted (e.g. an empty-state <div> vs a list <div>).
  descriptorClaim = false;
  // SVG/MathML namespace depth: elements created inside an <svg>/<math>
  // subtree need createElementNS — a plain createElement('svg') builds an
  // HTML-namespaced element that renders as an empty 0x0 box (the icon
  // "shrinks on click" bug when a reactive re-render recreates an inline
  // <svg> subtree).
  svgDepth = 0;
  mathDepth = 0;
  // The budget variable emitted by the most recent dynamic region. If the
  // region renders no branch, its first-claim budget survives (the runtime
  // zeroes it only when a branch actually claims). The enclosing child list
  // carries it to the next sibling so static residue before the region is not
  // lost on the following claim.
  lastRegionBudget: string | null = null;
  // While set, the next StaticNode claimed in hydrate mode uses `__root` (the
  // item element already claimed by key) instead of walking for a new element.
  rootClaim = false;
  walker = '__hydrate';
  // Registry a hydrate-mode component call must resolve through. The hydrate
  // bundle registers its functions under `__hydrators`, while non-hydrate
  // nested renders (children of self-claiming components, client-only blocks,
  // fresh map items) must keep calling the plain `__components` map. Emitting
  // the hydrate registry name directly avoids the old global
  // `__components` → `__hydrators` text rewrite, which also rewrote those
  // nested fresh-render calls and handed them the 3-argument hydrator with no
  // walker (`Cannot read properties of undefined (reading 'root')`).
  hydrateRegistry = '__hydrators';
  asyncComps = new Set<string>();
  isAsyncScope = false;
  // While emitting a loop body, names the boolean flag a `break` sets (see
  // BreakSignal). Null outside a break-capable loop body.
  breakFlag: string | null = null;

  constructor(alloc?: NameAlloc) {
    this.alloc = alloc ?? { c: 0 };
  }

  push(...args: (string | null | undefined | false)[]): void {
    for (const a of args) if (a) this.lines.push(a as string);
  }
  n(): string { return `$n${this.alloc.c++}`; }
  getCode(): string { return this.lines.join('\n'); }
  flushEffects(): string {
    if (this.effects.length === 0) return '';
    return '\n' + this.effects.join('\n');
  }
  emitDelegates(): string {
    if (this.delegatedEvents.size === 0) return '';
    const lines: string[] = [];
    for (const type of this.delegatedEvents) {
      lines.push(`__vesk_ensure_delegate(${JSON.stringify(type)});`);
    }
    return '\n' + lines.join('\n');
  }
}

function emitNode(ctx: Ctx, node: IRNode, tracked: Map<string, TrackedInfo>, effectsVar: string | null, parentVar?: string, compPrefix = '__components', skipK = 0, regionBudget?: string): string | null {
  if (node instanceof StaticNode) return emitStatic(ctx, node, tracked, effectsVar, skipK, regionBudget);
  if (node instanceof TextNode) {
    if (!node.value) return null;
    const v = ctx.n();
    ctx.push(`const ${v} = document.createTextNode(${JSON.stringify(node.value)});`);
    return v;
  }
  if (node instanceof DynamicBinding) return emitDynamicBinding(ctx, node, tracked, effectsVar);
  if (node instanceof TrackDecl) {
    const cellName = node.rawName || node.name;
    const init = transformTrackedInit(stripTrackGeneric(node.init), tracked);
    ctx.push(`const ${cellName} = ${init};`);
    return null;
  }
  if (node instanceof ComponentRef) return null;
  if (node instanceof ComponentCall) return emitComponentCall(ctx, node, tracked, effectsVar, parentVar, compPrefix, skipK, regionBudget);
  if (node instanceof OpaqueDynamicRegion) return emitOpaque(ctx, node, tracked, effectsVar, parentVar, skipK, regionBudget);
  if (node instanceof MapRegion) return emitMap(ctx, node, tracked, effectsVar, parentVar, skipK, regionBudget);
  if (node instanceof ServerBlock) return null;
  if (node instanceof ClientBlock) {
    const savedHydrate = ctx.hydrate;
    ctx.hydrate = false;
    let lastVar: string | null = null;
    for (const n of node.children) {
      lastVar = emitNode(ctx, n, tracked, null, parentVar);
    }
    ctx.hydrate = savedHydrate;
    return lastVar;
  }
  if (node instanceof HeadBlock) {
    emitClientHead(ctx, node, tracked);
    return null;
  }
  if (node instanceof AwaitBoundary) {
    ctx.push(semicolonizeStatement(transformTracked(node.statement as any, tracked)));
    return null;
  }
  if (node instanceof PendingBoundary) {
    const start = ctx.n();
    const end = ctx.n();
    const frag = ctx.n();
    const renderInto = (nodes: IRNode[], target: string) => {
      for (const n of nodes) {
        const nv = emitNode(ctx, n, tracked, effectsVar, target);
        if (nv) ctx.push(`${target}.appendChild(${nv});`);
      }
    };
    if (ctx.hydrate) {
      ctx.descriptorClaim = false;
      ctx.push(`const ${start} = ${ctx.walker}.claimComment() || document.createComment('');`);
      ctx.push(`const ${end} = ${ctx.walker}.claimComment() || document.createComment('');`);
      ctx.push(`{ const __p = ${start}.parentNode; let __n = ${start}.nextSibling; while (__n && __n !== ${end}) { const __next = __n.nextSibling; __n.remove(); __n = __next; } }`);
      ctx.push(`(async () => { const __f = document.createDocumentFragment();`);
      const savedHydrate = ctx.hydrate;
      ctx.hydrate = false;
      renderInto(node.body, '__f');
      ctx.hydrate = savedHydrate;
      ctx.push(`const __p = ${start}.parentNode; if (!__p) return; let __n = ${start}.nextSibling; while (__n && __n !== ${end}) { const __next = __n.nextSibling; __n.remove(); __n = __next; } __p.insertBefore(__f, ${end}); })().catch((e) => console.error(e));`);
      return start;
    }
    ctx.push(`const ${start} = document.createComment('');`);
    ctx.push(`const ${end} = document.createComment('');`);
    ctx.push(`const ${frag} = document.createDocumentFragment();`);
    ctx.push(`${frag}.appendChild(${start});`);
    renderInto(node.fallback, frag);
    ctx.push(`${frag}.appendChild(${end});`);
    ctx.push(`(async () => { const __f = document.createDocumentFragment();`);
    renderInto(node.body, '__f');
    ctx.push(`const __p = ${start}.parentNode; if (!__p) return; let __n = ${start}.nextSibling; while (__n && __n !== ${end}) { const __next = __n.nextSibling; __n.remove(); __n = __next; } __p.insertBefore(__f, ${end}); })().catch((e) => console.error(e));`);
    return frag;
  }
  if (node instanceof RuntimeStatement) {
    ctx.push(semicolonizeStatement(transformTracked(node as any, tracked)));
    return null;
  }
  if (node instanceof BreakSignal) {
    if (ctx.breakFlag) ctx.push(`${ctx.breakFlag} = true;`);
    return null;
  }
  if (node instanceof SlotNode) {
    if (!parentVar) {
      // A TOP-LEVEL `{props.children}` — the whole body of a layout is one
      // slot, with no element to hang it off. This used to `return null`
      // silently: no code was emitted at all, so the children hydrator was
      // never invoked, nothing below the layout ever hydrated, and every link
      // fell back to a full page load. The layout rendered (its static parts),
      // which is why it looked alive and behaved dead.
      //
      // The children ARE this layout's output, so they take the component's
      // return value rather than being appended to a parent that does not exist.
      if (ctx.hydrate) {
        const promptExpr = ctx.markerless && (regionBudget || skipK > 0)
          ? markerlessSkipExpr(regionBudget, skipK)
          : null;
        ctx.push(`if (props.children !== undefined && props.children !== null) {`);
        ctx.push(`  if (typeof props.children === 'function') {`);
        if (promptExpr) {
          ctx.push(`    ${ctx.walker}.injectSkipK(${promptExpr});`);
          if (regionBudget && ctx.markerless) ctx.push(`    ${regionBudget} = 0;`);
        }
        ctx.push(`    __pendingChild = props.children(__hydrate);`);
        ctx.push(`  } else if (__hydrate && __hydrate.root) {`);
        ctx.push(`    __hydrate.root.appendChild(toDomNode(props.children));`);
        ctx.push(`  }`);
        ctx.push(`}`);
      } else {
        ctx.push(`if (props.children !== undefined && props.children !== null) __pendingChild = toDomNode(props.children);`);
      }
      return null;
    }
    if (ctx.hydrate) {
      ctx.push(`if (props.children !== undefined && props.children !== null) {`);
      ctx.push(`  if (typeof props.children === 'function') {`);
      ctx.push(`    const __slot = createLayoutSlot(${ctx.walker}, ${parentVar});`);
      ctx.push(`    const __child = props.children(__slot.walker);`);
      ctx.push(`    if (__child && typeof __child.then === 'function') __pendingChild = __slot.track(__child);`);
      ctx.push(`    else if (__child && __child.nodeType === 11) { if (typeof __slot.place !== 'function' || !__slot.place(__child)) ${parentVar}.appendChild(__child); }`);
      ctx.push(`  } else {`);
      ctx.push(`    ${parentVar}.appendChild(props.children);`);
      ctx.push(`  }`);
      ctx.push(`}`);
    } else {
      ctx.push(`if (props.children !== undefined && props.children !== null) ${parentVar}.appendChild(props.children);`);
    }
    return null;
  }
  if (node instanceof TryCatch) return emitTryCatch(ctx, node, tracked, effectsVar, parentVar, skipK, regionBudget);
  if (node instanceof WhileLoop) return emitWhileLoop(ctx, node, tracked, parentVar, skipK, regionBudget);
  if (node instanceof ForLoop) return emitForLoop(ctx, node, tracked, parentVar, skipK, regionBudget);
  if (node instanceof SwitchBlock) return emitSwitchBlock(ctx, node, tracked, parentVar, skipK, regionBudget);
  if (node instanceof PropSlot) return null;
  if (node instanceof PropSlotRender) {
    const slotProp = `props.${node.propName}`;
    if (!parentVar) return null;
    if (ctx.hydrate) {
      ctx.push(`if (${slotProp} !== undefined && ${slotProp} !== null) {`);
      ctx.push(`  if (typeof ${slotProp} === 'function') {`);
      ctx.push(`    const __child = ${slotProp}(${ctx.walker});`);
      ctx.push(`    if (__child && typeof __child.then === 'function') __pendingChild = __child.then(() => ${parentVar});`);
      ctx.push(`  } else if (${slotProp}.nodeType !== undefined) {`);
      ctx.push(`    ${parentVar}.appendChild(${slotProp});`);
      ctx.push(`  } else {`);
      ctx.push(`    ${parentVar}.appendChild(document.createTextNode(String(${slotProp})));`);
      ctx.push(`  }`);
      ctx.push(`}`);
    } else {
      ctx.push(`if (${slotProp} !== undefined && ${slotProp} !== null) {`);
      ctx.push(`  if (${slotProp}.nodeType !== undefined) ${parentVar}.appendChild(${slotProp});`);
      ctx.push(`  else ${parentVar}.appendChild(document.createTextNode(String(${slotProp})));`);
      ctx.push(`}`);
    }
    return null;
  }
  return null;
}

const PROPERTY_ATTRS: Record<string, Set<string>> = {
  input: new Set(['value', 'checked', 'indeterminate']),
  textarea: new Set(['value']),
  select: new Set(['value']),
  option: new Set(['selected']),
  progress: new Set(['value']),
};

/**
 * Build the markerless structural descriptor for a claimed element. Only a
 * source-authored static class is included: dynamic classes are runtime values
 * and must never be validated (SSR/client first paint may legitimately differ).
 * The descriptor is a JS-only argument to the walker; it never reaches SSR HTML.
 */
function staticClassDescriptor(node: StaticNode): string | null {
  const hasDynamicClass = node.children.some(
    (child) => child instanceof DynamicBinding && child.kind === 'attribute' && child.target === 'class',
  );
  if (hasDynamicClass) return null;
  const attr = node.attributes.find((a) => a.name === 'class');
  if (!attr) return null;
  const value = attr.value.trim();
  if (!value) return null;
  return JSON.stringify({ class: value });
}

function emitStatic(ctx: Ctx, node: StaticNode, tracked: Map<string, TrackedInfo>, effectsVar: string | null, skipK = 0, regionBudget?: string): string | null {
  const el = ctx.n();
  if (ctx.hydrate) {
    const claim = ctx.claimStatic;
    ctx.claimStatic = false;
    if (!claim && isStaticIR(node.children)) return null;
    const rootClaim = ctx.rootClaim;
    ctx.rootClaim = false;
    // Markerless mode positions the claim explicitly: `skipK` is the number of
    // source siblings already consumed before this node (static residues the
    // caller retrieved from `__vsk_ssrEls`, preceding claims, etc.). Marker
    // mode keeps the raw nextElement — the marker stream positions it.
    //
    // `regionBudget` is a markerless first-claim budget `let __pk = <N>`
    // declared by an enclosing region: the first claim that EXECUTES consumes
    // it (the region's SSR elements sit `N` source slots after the parent
    // cursor — leftover pure-static residues the walker never claimed), then
    // it drops to 0 so every later claim resolves positionally on the walker's
    // advancing cursor. It only applies to THIS claim — the element's children
    // are claimed on their own sub-walker and carry their own residue math.
    const skipExpr = regionBudget && ctx.markerless ? markerlessSkipExpr(regionBudget, skipK) : skipK;
    const skipArg = ctx.markerless ? `, ${skipExpr}` : '';
    // A component root or region branch root may be the slot where the client's
    // initial branch differs from SSR. Validate its static class so a same-tag
    // wrong branch is substituted, not adopted. One-shot: only the first real
    // claim in that root/branch carries the descriptor.
    const wantsDescriptor = ctx.markerless && ctx.descriptorClaim;
    ctx.descriptorClaim = false;
    const descriptor = wantsDescriptor && !rootClaim ? staticClassDescriptor(node) : null;
    const descriptorArg = descriptor ? `, ${descriptor}` : '';
    // `rootClaim` marks the keyed renderItem root: claimed items supply the
    // SSR element as `__root`, fresh items must CREATE one. The walker is never
    // valid here as a fallback — its cursor doesn't advance past claimByKey, so
    // `nextElement` would steal a neighboring SSR node to render the new item.
    const claimedExpr = rootClaim
      ? `__root || ${createElementExpr(node.tag, ctx)}`
      : `${ctx.walker}.nextElement(${JSON.stringify(node.tag)}${skipArg}${descriptorArg})`;
    ctx.push(`const ${el} = ${claimedExpr};`);
    if (regionBudget && ctx.markerless) ctx.push(`${regionBudget} = 0;`);
  } else {
    ctx.push(`const ${el} = ${createElementExpr(node.tag, ctx)};`);
  }

  const dynAttrs: DynamicBinding[] = [];
  const children: IRNode[] = [];
  for (const child of node.children) {
    if (child instanceof DynamicBinding && child.kind === 'attribute') {
      dynAttrs.push(child);
    } else {
      children.push(child);
    }
  }

  const dynAttrNames = new Set<string>();
  for (const d of dynAttrs) if (d.target) dynAttrNames.add(d.target);

  for (const attr of node.attributes) {
    if (dynAttrNames.has(attr.name)) continue;
    if (attr.name.startsWith('on') && attr.name.length > 2 && attr.value === '') continue;
    if (attr.value === '') {
      ctx.push(`${el}.setAttribute(${JSON.stringify(attr.name)}, '');`);
    } else {
      ctx.push(`${el}.setAttribute(${JSON.stringify(attr.name)}, ${JSON.stringify(attr.value)});`);
    }
  }

  // Hydrate-mode A5 snapshot: exactly one text-ish child that is a reactive
  // dynamic binding gets initialized from the claimed parent's SSR text.
  // Computed only in hydrate mode — normal mode pays zero for this.
  let singleReactiveText = false;
  if (ctx.hydrate) {
    const textKids = children.filter((c) => c instanceof TextNode || (c instanceof DynamicBinding && c.kind === 'text'));
    singleReactiveText = textKids.length === 1 && textKids[0] instanceof DynamicBinding
      && isReactiveExpression((textKids[0] as DynamicBinding).expression, tracked);
  }

  // Markerless scoping: any descendant claim (nested static with dynamic
  // content, component call, region, loop) must resolve against THIS claimed
  // element's own children, not the page walker — rebind the walker to a
  // sub-walker over `el` for the children pass. Fully-static children and the
  // single text-snapshot are covered within the loop and never claim, so they
  // don't force a sub-walker. Rebound, never leaked: marker mode is untouched.
  const savedWalker = ctx.walker;
  let needsSubWalker = false;
  if (ctx.hydrate && ctx.markerless) {
    for (const child of children) {
      if (child instanceof TextNode) continue;
      if (child instanceof DynamicBinding && child.kind === 'text') continue;
      if (child instanceof StaticNode && isStaticIR(child.children)) continue;
      if (child instanceof TrackDecl) continue;
      if (child instanceof ComponentRef) continue;
      if (child instanceof ServerBlock) continue;
      if (child instanceof ClientBlock) continue;
      if (child instanceof HeadBlock) continue;
      if (child instanceof RuntimeStatement) continue;
      if (child instanceof PropSlot) continue;
      needsSubWalker = true;
      break;
    }
  }
  if (needsSubWalker) {
    const sub = ctx.n();
    ctx.push(`const ${sub} = ${ctx.walker}.subWalker(${el});`);
    ctx.walker = sub;
  }

  let residueBefore = 0;
  // Markerless skipK bookkeeping: `residueBefore` is the absolute element-slot
  // index (used for `__vsk_ssrEls` retrieval and text-slot anchoring) and
  // counts CLAIMED children too. But the structural walker advances its own
  // cursor for every claimed child, so skipK must only stand in for slots the
  // walker will NOT consume: pure-static children (retrieved from
  // `__vsk_ssrEls`, never via nextElement) and text/other zero-residue nodes.
  // Counting claimed residue into skipK double-jumps the cursor past the list
  // and exhausts the walker early — fresh nodes where SSR already bound one.
  let pendingSkip = 0;
  let pendingBudget: string | null = null;
  const savedSvgDepth = ctx.svgDepth;
  const savedMathDepth = ctx.mathDepth;
  if (node.tag === 'svg') ctx.svgDepth++;
  if (node.tag === 'math') ctx.mathDepth++;
  for (const child of children) {
    let childVar: string | null;
    // Hydrate mode: pure static subtree children of a claimed element are already
    // captured in __vsk_ssrEls. Retrieve them instead of claiming via nextElement
    // (which would miss because SSR emits no marker for static children of dynamic parents).
    const isPureStaticChild = ctx.hydrate && child instanceof StaticNode && isStaticIR(child.children);
    if (isPureStaticChild) {
      // `__vsk_ssrEls` only exists on CLAIMED elements — the runtime captures it
      // in captureSsrElementChildren. A FRESH parent (walker exhausted, or a
      // tag-mismatch recovery) holds no SSR residue at all, so the unguarded
      // retrieval crashed every post-hydration re-render that mounted new
      // static content (opening a dropdown whose panel starts with a plain
      // header: waterline "Cannot read properties of undefined (reading '0')").
      // Fall back to building the subtree fresh — the non-hydrate emission —
      // exactly when the residue is absent. The claimed path is unchanged and
      // still retrieves, so SSR text is never duplicated.
      const savedHydrate = ctx.hydrate;
      ctx.hydrate = false;
      const buildStart = ctx.lines.length;
      const freshChild = emitStatic(ctx, child, tracked, effectsVar);
      const buildLines = ctx.lines.splice(buildStart, ctx.lines.length - buildStart);
      ctx.hydrate = savedHydrate;
      const childSlot = ctx.n();
      ctx.push(`const ${childSlot} = ${el}.__vsk_ssrEls ? ${el}.__vsk_ssrEls[${residueBefore}] : (() => {`);
      for (const line of buildLines) ctx.push(`\t${line}`);
      ctx.push(`\treturn ${freshChild ?? "document.createElement('div')"};`);
      ctx.push(`})();`);
      childVar = childSlot;
      const ssrEl = childSlot;
      // Process dynamic attributes on the retrieved SSR element
      const dynAttrs: DynamicBinding[] = [];
      const staticChildren: IRNode[] = [];
      for (const c of child.children) {
        if (c instanceof DynamicBinding && c.kind === 'attribute') {
          dynAttrs.push(c);
        } else {
          staticChildren.push(c);
        }
      }
      for (const attr of dynAttrs) {
        const target = attr.target || '';
        const isEvent = target.startsWith('on') && target.length > 2;
        if (target === 'ref') {
          const expr = untrackBindingArg(transformTracked(attr.expression as any, tracked));
          const cell = trackedRefTarget(expr, tracked);
          ctx.push(cell !== null ? `set(${cell}, ${ssrEl});` : `(${expr})(${ssrEl});`);
        } else if (isEvent) {
          const eventName = target.slice(2).toLowerCase();
          const handler = transformTracked(attr.expression as any, tracked);
          if (NON_BUBBLING_EVENTS.has(eventName)) {
            ctx.directEvents.add(eventName);
            ctx.push(`${ssrEl}.addEventListener(${JSON.stringify(eventName)}, (e) => globalThis.__vesk_dispatch_after_hydration((${handler}), e, ${ssrEl}));`);
          } else {
            const prop = `__evh_${eventName}`;
            ctx.delegatedEvents.add(eventName);
            ctx.push(`${ssrEl}.${prop} = ${handler};`);
          }
          ctx.push(`${ssrEl}.setAttribute('data-vsk-ev', '');`);
        } else if (target === 'style') {
          const expr = transformTracked(attr.expression as any, tracked);
          const eff = `effect(() => { applyStyle(${ssrEl}, ${expr}); })`;
          if (effectsVar) {
            ctx.push(`${effectsVar}.push(${eff});`);
          } else {
            ctx.effects.push(`${eff};`);
          }
        } else {
          const expr = transformTracked(attr.expression as any, tracked);
          const useProp = PROPERTY_ATTRS[node.tag]?.has(target);
          const eff = useProp
            ? `effect(() => { ${ssrEl}.${target} = ${expr}; })`
            : `effect(() => { const __v = ${expr}; if (__v == null || __v === false) ${ssrEl}.removeAttribute(${JSON.stringify(target)}); else ${ssrEl}.setAttribute(${JSON.stringify(target)}, __v === true ? 'true' : String(__v)); })`;
          if (effectsVar) {
            ctx.push(`${effectsVar}.push(${eff});`);
          } else {
            ctx.effects.push(`${eff};`);
          }
        }
      }
      // The subtree is fully static (isStaticIR), so it carries no dynamic
      // attributes, events, or text — every descendant is already present in
      // the SSR element. Re-emitting fresh text nodes here would append
      // duplicates after the SSR text (the SSR <h1> "compiler is the
      // product." regression). Keep the element as-is and don't recurse.
      childVar = ssrEl;
      // The walker cursor never advances past this retrieved slot — it was
      // never claimed via nextElement — so the next claim must skip it.
      pendingSkip += ssrResidueEstimate(child);
    } else if (singleReactiveText && child instanceof DynamicBinding && child.kind === 'text') {
      childVar = emitDynamicBinding(ctx, child, tracked, effectsVar, `${el}.__vsk_ssrText`);
    } else {
      ctx.lastRegionBudget = null;
      childVar = emitNode(ctx, child, tracked, effectsVar, el, '__components', pendingSkip, pendingBudget ?? undefined);
      // A dynamic region keeps its first-claim budget in a runtime variable. If
      // no branch renders, nothing consumed that budget, so the NEXT sibling
      // must inherit it (otherwise it claims the static residue in front of the
      // region and returns a fresh twin). If a branch did claim, the runtime
      // already reset the variable to 0, so inheriting it is still correct.
      if (child instanceof OpaqueDynamicRegion && ctx.lastRegionBudget) {
        pendingSkip = 0;
        pendingBudget = ctx.lastRegionBudget;
      } else if (claimsWalkerNode(ctx, child)) {
        // This node claims at least one walker slot (typically a subWalker over
        // this element). The walker cursor advances past the claim AND past every
        // unclaimed pure-static sibling it just skipped over, so relative skip
        // accounting restarts from zero for the next sibling.
        pendingSkip = 0;
        pendingBudget = null;
      }
    }
    if (childVar) {
      if (ctx.hydrate) {
        // Fresh text nodes (static or dynamic) cannot be appended at the end of
        // a claimed element: its SSR element children (component-boundary
        // wrappers, skipped static markup) are still in the DOM at their SSR
        // slots, so appending would move the text AFTER them, reordering
        // mixed text + component children (the hero "compiler-first framework ·
        // <VersionBadge />" label). Insert the fresh node at the SSR position
        // of the text instead: the k-th source text child precedes the residue
        // elements rendered before it, so it slots in before
        // `el.__vsk_ssrEls[k]` (the residue list captured by the runtime at
        // claim time).
        if (child instanceof TextNode || child instanceof DynamicBinding) {
          ctx.push(`if (${childVar}.parentNode !== ${el}) { const __ssr = ${el}.__vsk_ssrEls || []; if (${residueBefore} < __ssr.length) ${el}.insertBefore(${childVar}, __ssr[${residueBefore}]); else ${el}.appendChild(${childVar}); }`);
        } else {
          ctx.push(`if (${childVar}.parentNode !== ${el}) { if (!${el} || ${childVar}.parentNode == null || !${el}.contains(${childVar})) ${el}.appendChild(${childVar}); }`);
        }
      } else {
        ctx.push(`${el}.appendChild(${childVar});`);
      }
    }
    residueBefore += ssrResidueEstimate(child);
  }
  ctx.svgDepth = savedSvgDepth;
  ctx.mathDepth = savedMathDepth;

  for (const attr of dynAttrs) {
    const target = attr.target || '';
    const isEvent = target.startsWith('on') && target.length > 2;
    if (target === 'ref') {
      const expr = untrackBindingArg(transformTracked(attr.expression as any, tracked));
      const cell = trackedRefTarget(expr, tracked);
      ctx.push(cell !== null ? `set(${cell}, ${el});` : `(${expr})(${el});`);
    } else if (isEvent) {
      const eventName = target.slice(2).toLowerCase();
      const handler = transformTracked(attr.expression as any, tracked);
      if (NON_BUBBLING_EVENTS.has(eventName)) {
        ctx.directEvents.add(eventName);
        ctx.push(`${el}.addEventListener(${JSON.stringify(eventName)}, (e) => globalThis.__vesk_dispatch_after_hydration((${handler}), e, ${el}));`);
      } else {
        const prop = `__evh_${eventName}`;
        ctx.delegatedEvents.add(eventName);
        ctx.push(`${el}.${prop} = ${handler};`);
      }
      ctx.push(`${el}.setAttribute('data-vsk-ev', '');`);
      } else if (target === 'style') {
        const expr = transformTracked(attr.expression as any, tracked);
        const eff = `effect(() => { applyStyle(${el}, ${expr}); })`;
        if (effectsVar) {
          ctx.push(`${effectsVar}.push(${eff});`);
        } else {
          ctx.effects.push(`${eff};`);
        }
      } else {
        const expr = transformTracked(attr.expression as any, tracked);
        const useProp = PROPERTY_ATTRS[node.tag]?.has(target);
        const eff = useProp
          ? `effect(() => { ${el}.${target} = ${expr}; })`
          : `effect(() => { const __v = ${expr}; if (__v == null || __v === false) ${el}.removeAttribute(${JSON.stringify(target)}); else ${el}.setAttribute(${JSON.stringify(target)}, __v === true ? 'true' : String(__v)); })`;
        if (effectsVar) {
          ctx.push(`${effectsVar}.push(${eff});`);
        } else {
          ctx.effects.push(`${eff};`);
        }
      }
  }

  if (ctx.walker !== savedWalker) ctx.walker = savedWalker;

  return el;
}

function emitClientHead(ctx: Ctx, node: HeadBlock, tracked: Map<string, TrackedInfo>): void {
  for (const child of node.children) {
    if (child instanceof StaticNode) {
      const tag = child.tag;

      const dynAttrs = new Map<string, string>();
      const staticAttrs = new Map(child.attributes.map((a) => [a.name, a.value]));
      for (const c of child.children) {
        if (c instanceof DynamicBinding && c.kind === 'attribute' && c.target && c.target !== 'ref') {
          dynAttrs.set(c.target, transformTracked(c.expression as any, tracked));
        }
      }
      const textParts: string[] = [];
      let hasDynamicText = false;
      for (const c of child.children) {
        if (c instanceof TextNode) textParts.push(JSON.stringify(c.value));
        else if (c instanceof DynamicBinding && c.kind === 'text') {
          hasDynamicText = true;
          textParts.push(transformTracked(c.expression as any, tracked));
        }
      }
      const hasDynamic = dynAttrs.size > 0 || hasDynamicText;
      if (ctx.hydrate && (tag === 'script' || tag === 'link' || tag === 'style') && !hasDynamic) {
        continue;
      }

      if (tag === 'title') {
        // Always own a marked <title>: after applyHead() sweeps the marked
        // head, assigning document.title with no <title> element present makes
        // the browser create an unmarked one that the next sweep can never
        // remove (stale tab title after navigating away from a boundary page).
        const setTitle = (rhs: string) =>
          `{ let __t = document.querySelector('title'); if (!__t) { __t = document.createElement('title'); document.head.appendChild(__t); } if (!__t.hasAttribute('data-vesk-head')) __t.setAttribute('data-vesk-head', ''); document.title = ${rhs}; }`;
        if (hasDynamicText) {
          ctx.push(`effect(() => ${setTitle(`String(${textParts.join(' + ')})`)});`);
        } else if (textParts.length > 0) {
          ctx.push(setTitle(textParts[0]));
        }
      } else if (tag === 'meta') {
        const nameVal = staticAttrs.get('name') || dynAttrs.get('name') || staticAttrs.get('property') || dynAttrs.get('property') || 'charset';
        const selector = staticAttrs.has('name') || dynAttrs.has('name')
          ? `meta[name="${nameVal}"]`
          : staticAttrs.has('property') || dynAttrs.has('property')
            ? `meta[property="${nameVal}"]`
            : `meta[charset]`;

        // Created elements carry the sweep marker so a later SPA navigation's
        // applyHead() removes them instead of duplicating the same meta.
        if (hasDynamic) {
          ctx.push(`effect(() => { let el = document.querySelector(${JSON.stringify(selector)}); if (!el) { el = document.createElement('meta'); el.setAttribute('data-vesk-head', ''); document.head.appendChild(el); }`);
          for (const [k, v] of staticAttrs) if (!dynAttrs.has(k)) ctx.push(`el.setAttribute(${JSON.stringify(k)}, ${JSON.stringify(v)});`);
          for (const [k, v] of dynAttrs) ctx.push(`el.setAttribute(${JSON.stringify(k)}, String(${v}));`);
          ctx.push(`});`);
        } else {
          for (const [k, v] of staticAttrs) {
            ctx.push(`{ let el = document.querySelector(${JSON.stringify(selector)}); if (!el) { el = document.createElement('meta'); el.setAttribute('data-vesk-head', ''); document.head.appendChild(el); } el.setAttribute(${JSON.stringify(k)}, ${JSON.stringify(v)}); }`);
          }
        }
      } else if (tag === 'script') {
        const srcAttr = child.attributes.find((a) => a.name === 'src');
        const textChild = child.children.find((c) => c instanceof TextNode);
        if (srcAttr) {
          const src = srcAttr.value;
          ctx.push(`{ if (!document.querySelector('script[src=${JSON.stringify(src)}]')) { let el = document.createElement('script');`);
          for (const a of child.attributes) ctx.push(`el.setAttribute(${JSON.stringify(a.name)}, ${JSON.stringify(a.value)});`);
          ctx.push(`document.head.appendChild(el); } }`);
        } else if (textChild) {
          ctx.push(`{ let el = document.createElement('script');`);
          for (const a of child.attributes) ctx.push(`el.setAttribute(${JSON.stringify(a.name)}, ${JSON.stringify(a.value)});`);
          ctx.push(`el.textContent = ${JSON.stringify((textChild as TextNode).value)};`);
          ctx.push(`document.head.appendChild(el); }`);
        }
      } else {
        const textChild = child.children.find((c) => c instanceof TextNode);
        let selector = tag;
        if (tag === 'link') {
          // Two links routinely share an href (icon + apple-touch-icon). Keying
          // the selector by href alone made the second <link> mutate the first
          // (rel overwritten, type leaked). Include rel when present.
          const rel = staticAttrs.get('rel') ?? dynAttrs.get('rel');
          const href = staticAttrs.get('href') ?? dynAttrs.get('href');
          if (rel && href) selector = `link[rel="${rel}"][href="${href}"]`;
          else if (href) selector = `link[href="${href}"]`;
          else if (rel) selector = `link[rel="${rel}"]`;
        }
        else if (tag === 'base') selector = 'base';
        if (hasDynamic) {
          ctx.push(`effect(() => { let el = document.querySelector(${JSON.stringify(selector)}) || (() => { const e = document.createElement(${JSON.stringify(tag)}); e.setAttribute('data-vesk-head', ''); document.head.appendChild(e); return e; })();`);
          for (const [k, v] of staticAttrs) if (!dynAttrs.has(k)) ctx.push(`el.setAttribute(${JSON.stringify(k)}, ${JSON.stringify(v)});`);
          for (const [k, v] of dynAttrs) ctx.push(`el.setAttribute(${JSON.stringify(k)}, String(${v}));`);
          if (hasDynamicText) ctx.push(`el.textContent = String(${textParts.join(' + ')});`);
          else if (textChild) ctx.push(`el.textContent = ${JSON.stringify((textChild as TextNode).value)};`);
          ctx.push(`});`);
        } else {
          ctx.push(`{ let el = document.querySelector(${JSON.stringify(selector)}); if (!el) { el = document.createElement(${JSON.stringify(tag)}); el.setAttribute('data-vesk-head', ''); document.head.appendChild(el); }`);
          for (const [k, v] of staticAttrs) ctx.push(`el.setAttribute(${JSON.stringify(k)}, ${JSON.stringify(v)});`);
          if (textChild) ctx.push(`el.textContent = ${JSON.stringify((textChild as TextNode).value)};`);
          ctx.push(`}`);
        }
      }
    }
  }
}

/**
 * Whether an expression can change after first render.
 *
 * Two ways it can:
 *  1. it reads `props` or a locally declared `track()` binding — visible
 *     statically; or
 *  2. it CALLS something. A call is the only way to hide a cell read behind a
 *     function boundary, and hiding one is not exotic — it is the documented
 *     store pattern: a module-scope `track()` cell published as an accessor
 *     (`notificationDrawerCell.get()`, `isAuthenticated()`,
 *     `unreadNotificationCount()`). The compiler cannot see inside those calls,
 *     so it must assume they subscribe; the runtime's `get()` records the
 *     dependency when the expression is evaluated inside the emitted effect,
 *     which is exactly where these conditions are re-evaluated.
 *
 * Treating a call as reactive costs one never-firing effect for a genuinely
 * static condition. The opposite mistake — treating a store-backed condition as
 * static — is a component that renders once and never updates again.
 */
function isReactiveExpression(node: any, tracked: Map<string, TrackedInfo>): boolean {
  const ast = node && (node.ast || node);
  if (!ast) return false;
  let reactive = false;
  walk(ast, tracked, {
    CallExpression() {
      reactive = true;
    },
    Identifier(n: any, context: any) {
      if (reactive) return;
      const parent = context.path.at(-1);
      if (parent) {
        if (
          parent.type === 'AssignmentExpression' &&
          parent.left === n
        )
          return;
        if (
          parent.type === 'UpdateExpression' &&
          parent.argument === n
        )
          return;
        if (
          parent.type === 'Property' &&
          parent.value === n &&
          parent.key &&
          parent.key.type === 'Identifier' &&
          parent.key.name === 'into'
        )
          return;
        if (
          parent.type === 'MemberExpression' &&
          !parent.computed &&
          parent.property === n
        )
          return;
        if (
          parent.type === 'Property' &&
          parent.key === n &&
          !parent.shorthand
        )
          return;
      }
      const info = context.state.get(n.name);
      if (n.name === 'props' || (info && (info.kind === 'virtual' || info.kind === 'item'))) reactive = true;
    },
  });
  return reactive;
}

function emitDynamicBinding(ctx: Ctx, node: DynamicBinding, tracked: Map<string, TrackedInfo>, effectsVar: string | null, ssrTextExpr: string | null = null): string | null {
  if (node.kind === 'attribute') return null;
  const expr = transformTracked(node.expression as any, tracked);
  const v = ctx.n();
  if (!isReactiveExpression(node.expression, tracked)) {
    // Parens around `expr`: `a || b ?? ''` is a SyntaxError, and the IR keeps
    // user precedence verbatim.
    ctx.push(`const ${v} = document.createTextNode(String((${expr}) ?? ''));`);
    return v;
  }
  // Hydrate-mode sole-dynamic-text snapshot (Hydrate-Todo A5): initialize from
  // the claimed parent's stashed SSR text so a missed effect degrades to stale
  // text instead of an empty element. The effect below still overwrites on its
  // first run, so live values are unaffected. Fresh (unclaimed) parents stash
  // nothing and the `?? ''` keeps the old empty initial.
  const init = ssrTextExpr ? `String(${ssrTextExpr} ?? '')` : `''`;
  ctx.push(`const ${v} = document.createTextNode(${init});`);
  // `null`/`undefined` render nothing (matching the SSR `raw()` helper), so a
  // dynamically absent value never paints the literal string "undefined".
  const eff = `effect(() => { const __v = ${expr}; ${v}.data = __v == null ? '' : String(__v); })`;
  if (effectsVar) {
    ctx.push(`${effectsVar}.push(${eff});`);
  } else {
    ctx.effects.push(`${eff};`);
  }
  return v;
}

/**
 * Emits a fresh DocumentFragment built from `nodes` (used for both the
 * `children` of a component call and every named content slot). Children
 * effects are collected into `effectsVar` (or `ctx.effects`) exactly as the
 * component-call path does today, so slot bodies inherit identical effects,
 * claim, and async semantics as regular children.
 */
function emitFragment(ctx: Ctx, nodes: IRNode[], tracked: Map<string, TrackedInfo>, effectsVar: string | null): string {
  const frag = ctx.n();
  const savedEffects = ctx.effects;
  ctx.effects = [];
  ctx.push(`const ${frag} = (() => { const $f = document.createDocumentFragment();`);
  let fragPendingSkip = 0;
  for (const child of nodes) {
    const childVar = emitNode(ctx, child, tracked, effectsVar, '$f', '__components', fragPendingSkip);
    if (childVar) ctx.push(`$f.appendChild(${childVar});`);
    // Markerless: only unclaimed residue must be skipped by the next claim.
    // Claiming children advance the walker cursor themselves; pure-static
    // children retrieved from the SSR element list never do.
    if (claimsWalkerNode(ctx, child)) fragPendingSkip = 0;
    else fragPendingSkip += ssrResidueEstimate(child);
  }
  for (const eff of ctx.effects) ctx.push(effectsVar ? `${effectsVar}.push(${effectBlockToHandlerExpr(eff)});` : eff);
  ctx.effects = savedEffects;
  ctx.push(`return $f; })();`);
  return frag;
}

function emitComponentCall(ctx: Ctx, node: ComponentCall, tracked: Map<string, TrackedInfo>, effectsVar: string | null, parentVar?: string, compPrefix = '__components', skipK = 0, regionBudget?: string): string | null {
  const propsEntries: string[] = node.props.map((p) => {
    if (typeof p.value === 'string') return `${JSON.stringify(p.name)}: ${JSON.stringify(p.value)}`;
    const expr = transformTracked(p.value as any, tracked);
    const simpleGet = simpleGetName(expr);
    if (simpleGet !== null && tracked.has(simpleGet)) {
      return `${JSON.stringify(p.name)}: ${simpleGet}`;
    }
    return `${JSON.stringify(p.name)}: ${expr}`;
  });

  for (const sp of node.spreadProps) {
    const expr = transformTracked(sp as any, tracked);
    propsEntries.push(`...${expr}`);
  }

  if (node.componentName === 'Pending') {
    const slotChildrenAll = node.children.filter((c): c is PropSlot => c instanceof PropSlot);
    const fallbackSlot = slotChildrenAll.find((c) => c.propName === 'fallback');
    const regChildrenAll = node.children.filter((c) => !(c instanceof PropSlot));
    const childExprNode = regChildrenAll.find((c): c is DynamicBinding => c instanceof DynamicBinding && !!c.expression?.ast && c.expression.ast.type === 'ArrowFunctionExpression');
    const v = ctx.n();
    const end = ctx.n();
    const renderNodes = (nodes: IRNode[], target: string) => {
      for (const n of nodes) {
        const nv = emitNode(ctx, n, tracked, effectsVar, target);
        if (nv) ctx.push(`${target}.appendChild(${nv});`);
      }
    };
    const emitPendingResolve = (targetStart: string, targetEnd: string) => {
      if (!childExprNode) return;
      const fnAst = (childExprNode.expression as any).ast;
      const emitResolvedExpr = (exprAst: any) => {
        if (exprAst && (exprAst.type === 'JSXElement' || exprAst.type === 'JSXFragment')) {
          const jsx = printAst(exprAst);
          const wrapped = `component __PendingBody() {\n${jsx}\n}`;
          const ir = generateIR(parse(wrapped, { filename: 'pending.vsk' }), wrapped, 'pending.vsk');
          const body = ir.components[0]?.body || [];
          for (const n of body) {
            const nv = emitNode(ctx, n, tracked, effectsVar, '__f');
            if (nv) ctx.push(`__f.appendChild(${nv});`);
          }
          return;
        }
        const expr = transformTracked({ ast: exprAst, raw: printAst(exprAst) } as any, tracked);
        ctx.push(`__f.appendChild(toDomNode(${expr}));`);
      };
      ctx.push(`Promise.resolve().then(async () => { const __f = document.createDocumentFragment();`);
      if (fnAst && fnAst.type === 'ArrowFunctionExpression') {
        const body = fnAst.body;
        if (body.type === 'BlockStatement') {
          for (const stmt of body.body) {
            if (stmt.type === 'ReturnStatement') {
              if (stmt.argument) emitResolvedExpr(stmt.argument);
            } else {
              ctx.push(semicolonizeStatement(transformTracked({ ast: stmt, raw: printAst(stmt) } as any, tracked)));
            }
          }
        } else {
          emitResolvedExpr(body);
        }
      } else {
        const expr = transformTracked(childExprNode.expression as any, tracked);
        ctx.push(`__f.appendChild(toDomNode(await (${expr})()));`);
      }
      ctx.push(`const __p = ${targetStart}.parentNode; if (!__p) return; let __n = ${targetStart}.nextSibling; while (__n && __n !== ${targetEnd}) { const __next = __n.nextSibling; __n.remove(); __n = __next; } __p.insertBefore(__f, ${targetEnd}); }).catch((e) => console.error(e));`);
    };

    if (ctx.hydrate) {
      ctx.descriptorClaim = false;
      const promptExpr = ctx.markerless && (regionBudget || skipK > 0) ? markerlessSkipExpr(regionBudget, skipK) : null;
      ctx.push(`const ${v} = ${promptExpr ? `${ctx.walker}.claimComment(${promptExpr})` : `${ctx.walker}.claimComment()`} || document.createComment('');`);
      ctx.push(`const ${end} = ${ctx.walker}.claimComment() || document.createComment('');`);
      if (regionBudget && ctx.markerless) ctx.push(`${regionBudget} = 0;`);
      ctx.push(`{ const __p = ${v}.parentNode; let __n = ${v}.nextSibling; while (__n && __n !== ${end}) { const __next = __n.nextSibling; __n.remove(); __n = __next; } }`);
      if (childExprNode) emitPendingResolve(v, end);
      else if (fallbackSlot) {
        ctx.push(`{ const __f = document.createDocumentFragment();`);
        renderNodes(fallbackSlot.body, '__f');
        ctx.push(`if (${v}.parentNode) ${v}.parentNode.insertBefore(__f, ${end}); }`);
      }
      return v;
    }
    ctx.push(`const ${v} = document.createComment('');`);
    ctx.push(`const ${end} = document.createComment('');`);
    const frag = ctx.n();
    ctx.push(`const ${frag} = document.createDocumentFragment();`);
    ctx.push(`${frag}.appendChild(${v});`);
    if (fallbackSlot) renderNodes(fallbackSlot.body, frag);
    ctx.push(`${frag}.appendChild(${end});`);
    if (childExprNode) emitPendingResolve(v, end);
    return frag;
  }

  const v = ctx.n();
  // Await children whenever the calling scope is async. Async-ness is
  // parent-driven (mirroring the server side) so that imported async
  // components from other files — whose names are not in the local
  // asyncComps set — still resolve to nodes before append/insert.
  const awaitKw = ctx.isAsyncScope ? 'await ' : '';
  // Member-expression tags (`<it.icon>`) carry the raw component-valued
  // expression — invoke it directly; it is never a registry name.
  const calleeExpr = node.calleeExpr ? `(${node.calleeExpr})` : null;
  // Named content slots (`trigger={<Button/>}`) thread through the same channel
  // as `children`: a fresh DocumentFragment per slot hoisted from the IR.
  const slotChildren = node.children.filter((c): c is PropSlot => c instanceof PropSlot);
  const regChildren = node.children.filter((c) => !(c instanceof PropSlot));
  // Call targets that are not known compiled components (imported values,
  // member-expression tags) cannot claim, so the caller adopts their SSR root
  // itself. They also do not run the `props = reactiveProps(props)` prologue
  // that compiled components carry, so tracked cells passed as props would
  // reach them raw — the server unwraps them, so a `primitive()`/`leaf()`
  // reading `props.bump` would render `0[object Object]` on the client only.
  // Wrap the literal here to keep both sides reading values.
  const plainTarget = !!(calleeExpr || ctx.importedNames.has(node.componentName)) && !ctx.selfClaimNames.has(node.componentName);
  // Tracked bindings this call's markup is derived from. Only a plain target
  // needs them: a compiled component re-runs its own bindings, but a
  // `primitive()`/`leaf()`/imported helper that READS a cell through
  // `reactiveProps` would otherwise leave its markup stale forever.
  const trackedDeps: string[] = [];
  if (plainTarget) {
    for (const p of node.props) {
      if (typeof p.value === 'string') continue;
      for (const d of collectTrackedDeps(p.value, tracked)) if (!trackedDeps.includes(d)) trackedDeps.push(d);
    }
    for (const sp of node.spreadProps) {
      for (const d of collectTrackedDeps(sp, tracked)) if (!trackedDeps.includes(d)) trackedDeps.push(d);
    }
  }
  const callArgs = () => (plainTarget
    ? `reactiveProps({ ${propsEntries.join(', ')} })`
    : `{ ${propsEntries.join(', ')} }`);
  if (ctx.hydrate) {
    // A component call is itself the root claim site. A compiled child carries
    // its own root descriptor; a plain target has no IR root to describe. In
    // either case the caller's pending branch descriptor must not leak to a
    // following sibling.
    ctx.descriptorClaim = false;
    const access = calleeExpr
      ?? (ctx.importedNames.has(node.componentName)
        ? node.componentName
        : `${ctx.hydrateRegistry}[${JSON.stringify(node.componentName)}]`);
    // Registry lookups can resolve to `undefined` when a JSX tag names a
    // component that was never declared, imported, or registered (e.g.
    // `<Slot/>` in a framework where `{props.children}` is the channel).
    // Guard BEFORE the call so the failure is an actionable message instead
    // of `undefined is not a function` mid-render.
    if (!calleeExpr && !ctx.importedNames.has(node.componentName)) {
      ctx.push(`if (${access} == null) throw new Error(${JSON.stringify(`Component "${node.componentName}" was not found while rendering. Declare it with the \`component\` keyword, import it, or register it in the component registry.`)});`);
    }
    // SSR for component calls is marker-ONLY (`<!--vsk-->` + the component's
    // own root; no display:contents wrapper). Compiled `.vsk` components claim
    // their own root on the SHARED walker. Call targets that are not known
    // compiled components (imported values, member-expression tags) cannot
    // claim, so after the call we adopt their SSR root ourselves and replace it
    // with the fresh node they returned — never a duplicate, never a box.
    const walkerArg = ctx.walker;
    // Markerless value-thread offset (Phase 3.c): the residue that precedes THIS
    // call site — a static sibling the walker never claimed (`skipK`), or a
    // region/branch budget (`regionBudget`), or both, which ADD. It must reach
    // the child's first top-level claim even though that code lives in a
    // separately compiled function with its own `topPendingSkip = 0`:
    //  - compiled (self-claiming) children receive it as a transient deposit on
    //    the shared walker they are invoked with (`injectSkipK` before the call,
    //    consumed by their first claim). A region budget is spent in the process
    //    so later claims in the branch resolve positionally.
    //  - plain targets (imported/member expressions) cannot claim, so the offset
    //    instead flows into the post-call `claimOnly` adoption.
    const promptExpr = ctx.markerless && (regionBudget || skipK > 0)
      ? markerlessSkipExpr(regionBudget, skipK)
      : null;
    const maybeReplace = (v: string) => {
      if (!plainTarget) return;
      // nodeType 11 = DocumentFragment. Self-claiming imports (Link/Md/Form)
      // return a fragment when they adopted their SSR root, so there is nothing
      // to replace — claiming here would steal the NEXT sibling's root. Those
      // are excluded by `plainTarget` above, so a fragment reaching this branch
      // is a plain target that returned SEVERAL roots (a leaf/primitive string
      // with siblings in it) and its children must be spliced in. Branch on the
      // runtime nodeType rather than guessing at the target's authoring style.
      const claim = promptExpr
        ? `${walkerArg}.claimOnly(undefined, ${promptExpr})`
        : `${walkerArg}.claimOnly()`;
      // A several-root render owns as many SSR slots as it has roots. Claiming
      // one and splicing the rest in front of it left the unclaimed SSR
      // siblings in place, duplicating them; the extra claims are removed with
      // the first so the fresh roots land exactly where the SSR range sat.
      ctx.push(`if (${v} && ${v}.parentNode == null) { if (${v}.nodeType === 11) { const __cnt = ${v}.childNodes.length; let __sr = null; for (let __i = 0; __i < __cnt; __i++) { const __c = ${claim}; if (__c && __c.parentNode) { if (__sr) { __c.remove(); } else { __sr = __c; } } } if (__sr) { const __p = __sr.parentNode; while (${v}.firstChild) __p.insertBefore(${v}.firstChild, __sr); __p.removeChild(__sr); } } else { const __sr = ${claim}; if (__sr && __sr.parentNode) __sr.parentNode.replaceChild(${v}, __sr); } }`);
      // A plain target consumes the region budget at adoption; subsequent
      // claims in the enclosing branch must resolve positionally from here.
      if (regionBudget && ctx.markerless) ctx.push(`${regionBudget} = 0;`);
    };
    const maybeRetire = () => {
      if (ctx.selfClaimNames.has(node.componentName)) {
        ctx.push(`${walkerArg}.retireDetached();`);
      }
    };
    for (const slot of slotChildren) {
      const frag = emitFragment(ctx, slot.body, tracked, effectsVar);
      propsEntries.push(`${JSON.stringify(slot.propName)}: ${frag}`);
    }
    if (regChildren.length > 0) {
      const frag = ctx.n();
      const wipeMount = ctx.linkNames.has(node.componentName);
      const savedHydrate = ctx.hydrate;
      // Self-claiming runtime components (Form/Field/Link/Md/etc.) claim their
      // own SSR root before their children are useful. Building their children
      // through the caller's active walker would let a nested Field consume
      // the component's preceding static sibling (for example <h1> before
      // <Form>), leaving the real Form slot misaligned. Their hydrate path
      // deliberately preserves the SSR interior, so construct the argument
      // fresh and let the runtime component adopt the existing root.
      if (wipeMount || ctx.selfClaimNames.has(node.componentName)) ctx.hydrate = false;
      // Children of a compiled component must be built by that component's
      // scoped walker, not the caller's. Pass them as a lazy hydrator so the
      // callee can invoke it with the walker for the element that actually
      // contains them (e.g. `<main>` in a shell or `.mk-hero-actions` in a
      // hero). Eagerly building the fragment here hydrates the page against
      // the caller's SSR root; any claim inside the children (a Link anchor,
      // a conditional, a list) then consumes the caller's slot, detaches real
      // SSR content, and can blank the page. This applies even when the
      // children contain no nested `{props.children}` slot.
      const lazySlotChildren = ctx.hydrate && !plainTarget && !ctx.selfClaimNames.has(node.componentName);
      if (lazySlotChildren) {
        const fnVar = ctx.n();
        const savedLines = ctx.lines;
        const savedEffects = ctx.effects;
        const savedWalker = ctx.walker;
        ctx.lines = [];
        ctx.effects = [];
        ctx.walker = '__childWalker';
        ctx.push(`const $f = document.createDocumentFragment();`);
        for (const child of regChildren) {
          const childVar = emitNode(ctx, child, tracked, effectsVar, '$f');
          if (childVar) ctx.push(`$f.appendChild(${childVar});`);
        }
        for (const eff of ctx.effects) ctx.push(effectsVar ? `${effectsVar}.push(${effectBlockToHandlerExpr(eff)});` : eff);
        ctx.push(`return $f;`);
        const body = ctx.lines.join('\n');
        ctx.lines = savedLines;
        ctx.effects = savedEffects;
        ctx.walker = savedWalker;
        const asyncKw = ctx.isAsyncScope ? 'async ' : '';
        ctx.push(`const ${fnVar} = ${asyncKw}(__childWalker) => {`);
        ctx.push(indent(body));
        ctx.push(`};`);
        propsEntries.push(`children: ${fnVar}`);
      } else {
        ctx.push(`const ${frag} = (() => { const $f = document.createDocumentFragment();`);
        const savedEffects = ctx.effects;
        ctx.effects = [];
        for (const child of regChildren) {
          const childVar = emitNode(ctx, child, tracked, effectsVar, '$f');
          if (childVar) ctx.push(`$f.appendChild(${childVar});`);
        }
        for (const eff of ctx.effects) ctx.push(effectsVar ? `${effectsVar}.push(${effectBlockToHandlerExpr(eff)});` : eff);
        ctx.effects = savedEffects;
        ctx.push(`return $f; })();`);
        propsEntries.push(`children: ${frag}`);
      }
      ctx.hydrate = savedHydrate;
    }
    // Deposit the residue for the child's first top-level claim (it runs on
    // this same walker with its own zero `topPendingSkip`). A region budget is
    // spent by THIS call, so sibling claims in the branch stay positional.
    //
    // The deposit goes down for PLAIN targets too: "imported value" does not mean
    // "cannot claim". lucide-vesk icons are imported functions that follow the
    // framework component protocol `(props, registry, walker)` and claim their own
    // SSR root through it, so without the deposit they claimed the slot holding the
    // STATIC residue in front of them (`<button><span>Apply Now</span><svg/></button>`)
    // — the descriptor missed on `<span>` and the walker detached real
    // server-rendered content. A plain target that does NOT claim simply leaves the
    // deposit for the post-call adoption claim below, which carries an explicit
    // offset and therefore consumes/clears it.
    if (ctx.markerless && promptExpr) {
      ctx.push(`${walkerArg}.injectSkipK(${promptExpr});`);
    }
    ctx.push(`let ${v} = undefined;`);
    ctx.push(`if (__hydrate) __hydrate.childFrame = (__hydrate.childFrame || 0) + 1;`);
    ctx.push(`try { ${v} = toDomNode(${awaitKw}${access}(${callArgs()}, __registry, ${walkerArg})); } finally { if (__hydrate) __hydrate.childFrame--; }`);
    // Snapshot a several-root render's roots HERE, while the fragment still
    // holds them: adoption drains it, and an emptied fragment is no handle for
    // `rerenderNode` to follow on the next update.
    const rootsVar = trackedDeps.length > 0 ? ctx.n() : null;
    if (rootsVar) ctx.push(`const ${rootsVar} = ${v} && ${v}.nodeType === 11 ? Array.from(${v}.childNodes) : [${v}];`);
    // Spend the region budget only once the call RETURNS: a self-claiming child
    // that throws before claiming (the try/catch fallback in / with fail:true)
    // consumed the takeSkipK deposit but never advanced the walker cursor, so the
    // enclosing catch branch must still see the original budget. Zeroing it before
    // the call made the catch claim with skipK 0 and adopt the WRONG SSR slot
    // (the Appxx duplicate-claims / orphaned SSR Count + Insufficient p nodes).
    if (ctx.markerless && promptExpr && !plainTarget && regionBudget) ctx.push(`${regionBudget} = 0;`);
    maybeReplace(v);
    maybeRetire();
    if (trackedDeps.length > 0) {
      ctx.push(`rerenderNode(${rootsVar}, [${trackedDeps.join(', ')}], () => ${awaitKw}${access}(${callArgs()}, __registry, ${walkerArg}));`);
    }
    return v;
  } else {
    for (const slot of slotChildren) {
      const frag = emitFragment(ctx, slot.body, tracked, effectsVar);
      propsEntries.push(`${JSON.stringify(slot.propName)}: ${frag}`);
    }
    if (regChildren.length > 0) {
      const frag = ctx.n();
      const savedEffects = ctx.effects;
      ctx.effects = [];
      ctx.push(`const ${frag} = (() => { const $f = document.createDocumentFragment();`);
      for (const child of regChildren) {
        const childVar = emitNode(ctx, child, tracked, effectsVar, '$f');
        if (childVar) ctx.push(`$f.appendChild(${childVar});`);
      }
      for (const eff of ctx.effects) ctx.push(effectsVar ? `${effectsVar}.push(${effectBlockToHandlerExpr(eff)});` : eff);
      ctx.effects = savedEffects;
      ctx.push(`return $f; })();`);
      propsEntries.push(`children: ${frag}`);
    }
    if (calleeExpr) {
      ctx.push(`const ${v} = toDomNode(${calleeExpr}(${callArgs()}));`);
    } else if (ctx.importedNames.has(node.componentName)) {
      ctx.push(`const ${v} = toDomNode(${awaitKw}${node.componentName}(${callArgs()}));`);
    } else {
      ctx.push(`if (${compPrefix}[${JSON.stringify(node.componentName)}] == null) throw new Error(${JSON.stringify(`Component "${node.componentName}" was not found while rendering. Declare it with the \`component\` keyword, import it, or register it in the component registry.`)});`);
      ctx.push(`const ${v} = toDomNode(${awaitKw}${compPrefix}[${JSON.stringify(node.componentName)}](${callArgs()}));`);
    }
    if (trackedDeps.length > 0) {
      const calleeRef = calleeExpr
        ?? (ctx.importedNames.has(node.componentName)
          ? node.componentName
          : `${compPrefix}[${JSON.stringify(node.componentName)}]`);
      // Snapshot the roots while the fragment still holds them — see above.
      const rootsVar2 = ctx.n();
      ctx.push(`const ${rootsVar2} = ${v} && ${v}.nodeType === 11 ? Array.from(${v}.childNodes) : [${v}];`);
      ctx.push(`rerenderNode(${rootsVar2}, [${trackedDeps.join(', ')}], () => ${awaitKw}${calleeRef}(${callArgs()}));`);
    }
  }
  return v;
}

// Hydrate-mode dynamic regions create `anchor`/`endAnchor` comment fences that
// `__place` attaches when a branch claims SSR content — but a branch with NO SSR
// content (e.g. a root-level `if (open)` that was falsy at SSR time) falls into
// `__place`'s tail and appends fences + content to `$root`'s end, drifting the
// region to the bottom of the whole layout. Anchor the fences at the walker's
// current SSR slot at build time instead, so later content lands exactly where
// the region would have been if SSR had rendered it. Only used in hydrate mode;
// fresh (SPA) renders append fences to `parent` inline.
//
// Anchoring is only safe when the region's fallback parent is `$root` itself.
// Regions nested inside a claimed element (e.g. the `{open ? X : Menu}` ternary
// inside DocsHeader's `<button>`, or a copy-button icon swap) must keep their
// fences INSIDE that element so `__place` swaps in place — anchoring them at the
// walker slot moves their content to the element's following sibling slot, which
// makes the icon vanish from the button on re-render. `rootLevel` should be
// `parent === '$root'`.
function emitHydrateFenceAnchoring(ctx: Ctx, anchor: string, endAnchor: string, rootLevel: boolean, offsetExpr?: string): void {
  if (!ctx.hydrate || !rootLevel) return;
  // `rootLevel` (fallback parent is `$root`) already implies the region is a
  // top-level sibling of its enclosing claims — a region nested inside a
  // claimed element gets that element as its `__place` fallback and never
  // reaches here, so its fences stay local. Anchoring therefore works even
  // inside a child `hydration frame`: the shared walker's cursor sits exactly
  // at the region's SSR slot (e.g. a polish-mobile menu panel that follows a
  // `<header>` in a `<>` fragment), so a no-content nested region must anchor
  // there instead of drifting to the page root's end via `__place`'s fallback.
  // Anchor against the CURRENT walker (`ctx.walker`), not always `__hydrate`:
  // for a region nested inside a claimed element the row fences must land inside
  // that element (where its `__place` fallback lives), otherwise a non-keyed
  // list's row claims get relocated to the top-level root and its SSR content
  // leaks out of the container. Root-level regions keep `ctx.walker ===
  // '__hydrate'`, so their emission is unchanged.
  ctx.push(`// Anchor region fences to the SSR slot so no-content regions do not fall back to $root's end.`);
  ctx.push(`if (${ctx.walker} && ${ctx.walker}.insertBeforeNextClaim) {`);
  ctx.push(indent(`${ctx.walker}.insertBeforeNextClaim(${anchor}${offsetExpr ? `, ${offsetExpr}` : ''});`));
  ctx.push(indent(`${ctx.walker}.insertBeforeNextClaim(${endAnchor}${offsetExpr ? `, ${offsetExpr}` : ''});`));
  ctx.push(`}`);
}

// Markerless first-claim budget for a dynamic region's SSR offset.
//
// A region is emitted into a scope whose walker cursor has NOT advanced over the
// pure-static residues that precede it (they were retrieved from `__vsk_ssrEls`,
// never claimed), so the region's SSR elements sit `skipK` source slots past the
// cursor. Every turn a branch renders, its claims are emitted against that same
// cursor — the FIRST claim of whichever branch actually executes must translate
// the offset into a positional skip. Each region therefore declares a budget
// `let __pk = skipK` and references it from EVERY claim in its branch bodies:
// the first claim to execute consumes it (`nextElement(tag, __pk)`, then
// `__pk = 0`), and every later claim — same branch, other branches, later loop
// iterations, map items — resolves positionally on the advancing cursor. Text
// children never claim a walker slot, so they leave the budget intact for the
// next element claim (matching the walker, which ignores text nodes).
//
// A nested region that is itself a branch's first claim has its own skipK of 0
// and inherits the enclosing branch's budget instead of declaring a fresh one —
// exactly one claim (its first) still consumes the offset. A nested region with
// its own positive skipK (residue inside ITS parent, e.g. a claimed element)
// declares a fresh budget; the enclosing budget was already consumed by that
// element's own claim.
function regionBudgetVar(ctx: Ctx, skipK: number, regionBudget?: string, inheritedInit?: string): string | null {
  if (!ctx.markerless || !ctx.hydrate) return null;
  if (skipK > 0) {
    const pk = ctx.n();
    ctx.push(`let ${pk} = ${skipK}; // first-claim budget: region SSR sits ${skipK} slot(s) past the walker cursor`);
    return pk;
  }
  if (inheritedInit) {
    const pk = ctx.n();
    ctx.push(`let ${pk} = ${inheritedInit}; // first-claim budget: inherited from the caller's walker residue`);
    return pk;
  }
  return regionBudget || null;
}

// Combine a compile-time residue offset (`skipK`) with a runtime first-claim
// budget (`regionBudget` — a `let __pk = …` var declared by a region or the
// inherited walker deposit) into a single skip expression. When both are
// present they ADD: the budget is the CALLER's residue past the cursor, while
// skipK is residue WITHIN the current scope; the claim must skip both.
function markerlessSkipExpr(regionBudget: string | undefined, skipK: number): string {
  if (regionBudget) return skipK > 0 ? `${regionBudget} + ${skipK}` : regionBudget;
  return String(skipK);
}

function emitTryCatch(ctx: Ctx, node: TryCatch, tracked: Map<string, TrackedInfo>, effectsVar: string | null, parentVar?: string, skipK = 0, regionBudget?: string): string | null {
  const anchor = ctx.n();
  const endAnchor = ctx.n();
  const effArr = ctx.n();
  const catchParam = node.catchParamName || '__e';
  const parent = parentVar || '$root';
  const budget = ctx.hydrate ? regionBudgetVar(ctx, skipK, regionBudget) : null;

  ctx.push(`const ${anchor} = document.createComment('try');`);
  if (!ctx.hydrate) ctx.push(`${parent}.appendChild(${anchor});`);
  ctx.push(`let ${effArr} = [];`);
  ctx.push(`const ${endAnchor} = document.createComment('try-end');`);
  emitHydrateFenceAnchoring(ctx, anchor, endAnchor, parent === '$root', budget || undefined);

  const asyncKw = ctx.isAsyncScope ? 'await ' : '';

  function emitRenderFunc(name: string, isCatch: boolean, hydMode: boolean, compPrefix = '__components'): void {
    const savedHydrate = ctx.hydrate;
    const savedInTryBody = ctx.inTryBody;
    ctx.hydrate = hydMode;
    if (hydMode && !isCatch) {
      ctx.inTryBody = true;
    }
    ctx.push(`const ${name} = ${isCatch ? (ctx.isAsyncScope ? `async (${catchParam}) => {` : `(${catchParam}) => {`) : (ctx.isAsyncScope ? `async () => {` : `() => {`)}`);
    ctx.push(indent(`const __p = ${anchor}.parentNode;`));
    const savedEffects = ctx.effects;
    ctx.effects = [];
    const body = isCatch ? node.catchBody : node.bodyTemplate;
    if (hydMode) {
      ctx.push(indent(`const __cl = [];`));
    }
    for (const child of body) {
      const childVar = emitNode(ctx, child, tracked, isCatch ? null : effArr, hydMode ? undefined : '__p', compPrefix, 0, budget || undefined);
      if (childVar) {
        if (hydMode) ctx.push(indent(`__cl.push(${childVar});`));
        else ctx.push(indent(`__p.insertBefore(${childVar}, ${endAnchor});`));
      }
    }
    if (hydMode) {
      ctx.push(indent(`__place(${anchor}, ${endAnchor}, __cl, ${parent});`));
    }
    for (const eff of ctx.effects) ctx.push(indent(eff));
    ctx.effects = savedEffects;
    ctx.hydrate = savedHydrate;
    ctx.inTryBody = savedInTryBody;
    ctx.push(`};`);
  }

  const tryRender = ctx.n();
  emitRenderFunc(tryRender, false, ctx.hydrate);

  let catchRender: string | null = null;
  const hasCatch = node.catchBody.length > 0;
  if (hasCatch) {
    catchRender = ctx.n();
    emitRenderFunc(catchRender, true, ctx.hydrate);
  }

  if (!ctx.hydrate) ctx.push(`${parent}.appendChild(${endAnchor});`);

  if (hasCatch) {
    ctx.push(`try { ${asyncKw}${tryRender}(); } catch(${catchParam}) { ${asyncKw}${catchRender}(${catchParam}); }`);
  } else {
    ctx.push(`${asyncKw}${tryRender}();`);
  }

  const tryRenderComp = ctx.n();
  emitRenderFunc(tryRenderComp, false, false, '__runtime_comps');

  let catchRenderComp: string | null = null;
  if (hasCatch) {
    catchRenderComp = ctx.n();
    emitRenderFunc(catchRenderComp, true, false, '__runtime_comps');
  }

  ctx.effects.push(`{
    effect(${ctx.isAsyncScope ? 'async () => {' : '() => {'}
      for (const e of ${effArr}) destroy_block(e);
      ${effArr}.length = 0;
      __cleanup(${anchor}, ${endAnchor});
      try { ${asyncKw}${tryRenderComp}(); } catch(${catchParam}) { ${hasCatch ? `${asyncKw}${catchRenderComp}(${catchParam});` : 'throw ${catchParam};'} }
    });
  }`);

  return null;
}

function emitOpaque(ctx: Ctx, node: OpaqueDynamicRegion, tracked: Map<string, TrackedInfo>, effTarget: string | null, parentVar?: string, skipK = 0, regionBudget?: string): string | null {
  const hyd = ctx.hydrate;
  const parent = parentVar || '$root';
  const budget = hyd ? regionBudgetVar(ctx, skipK, regionBudget) : null;
  ctx.lastRegionBudget = budget;
  const rid = regionMarkerId(node);
  const isOpaque = (n: unknown): n is OpaqueDynamicRegion =>
    !!n &&
    typeof (n as any).condition !== 'undefined' &&
    Array.isArray((n as any).consequentNodes) &&
    Array.isArray((n as any).alternateNodes);
  if (hyd && node.alternateNodes.length === 1 && isOpaque(node.alternateNodes[0])) {
    const chain: { cond: string; nodes: IRNode[]; id: string }[] = [];
    let cur: OpaqueDynamicRegion | null = node;
    let finalElse: IRNode[] | null = null;
    while (cur) {
      chain.push({ cond: transformTracked(cur.condition as any, tracked), nodes: cur.consequentNodes, id: regionMarkerId(cur) });
      if (cur.alternateNodes.length === 1 && isOpaque(cur.alternateNodes[0])) {
        cur = cur.alternateNodes[0] as OpaqueDynamicRegion;
      } else {
        finalElse = cur.alternateNodes.length > 0 ? cur.alternateNodes : null;
        cur = null;
      }
    }
    const anchor = ctx.n();
    const endAnchor = ctx.n();
    const effectsVar = ctx.n();
    ctx.push(`const ${anchor} = document.createComment('if');`);
    ctx.push(`let ${effectsVar} = [];`);
    ctx.push(`const ${endAnchor} = document.createComment('if-end');`);
    emitHydrateFenceAnchoring(ctx, anchor, endAnchor, parent === '$root', budget || undefined);
    const asyncKw = ctx.isAsyncScope ? 'await ' : '';
    const fnOpen = ctx.isAsyncScope ? 'async () => {' : '() => {';
    const renderNames: string[] = [];
    for (let i = 0; i < chain.length; i++) {
      const rn = ctx.n();
      renderNames.push(rn);
      ctx.push(`const ${rn} = ${fnOpen}`);
      const cl = ctx.n();
      ctx.push(indent(`const ${cl} = [];`));
      const savedDescriptor = ctx.descriptorClaim;
      if (hyd && ctx.markerless) ctx.descriptorClaim = true;
      for (const n of chain[i].nodes) {
        const savedClaim = ctx.claimStatic;
        if (hyd) ctx.claimStatic = true;
        const v = emitNode(ctx, n, tracked, effectsVar, parentVar, '__components', 0, budget || undefined);
        ctx.claimStatic = savedClaim;
        if (v) ctx.push(indent(`${cl}.push(${v});`));
      }
      ctx.descriptorClaim = savedDescriptor;
      ctx.push(indent(`__place(${anchor}, ${endAnchor}, ${cl}, ${parent});`));
      ctx.push(`};`);
    }
    let finalRender: string | null = null;
    if (finalElse) {
      finalRender = ctx.n();
      ctx.push(`const ${finalRender} = ${fnOpen}`);
      const cl2 = ctx.n();
      ctx.push(indent(`const ${cl2} = [];`));
      const savedDescriptor = ctx.descriptorClaim;
      if (hyd && ctx.markerless) ctx.descriptorClaim = true;
      for (const n of finalElse) {
        const savedClaim = ctx.claimStatic;
        if (hyd) ctx.claimStatic = true;
        const v = emitNode(ctx, n, tracked, effectsVar, parentVar, '__components', 0, budget || undefined);
        ctx.claimStatic = savedClaim;
        if (v) ctx.push(indent(`${cl2}.push(${v});`));
      }
      ctx.descriptorClaim = savedDescriptor;
      ctx.push(indent(`__place(${anchor}, ${endAnchor}, ${cl2}, ${parent});`));
      ctx.push(`};`);
    }
    // Resolve which branch index the chain is in, for any chain depth. The last
    // fallback is `chain.length` when a final `else` exists, otherwise -1 (no
    // branch renders). Build the nested ternary from the innermost condition
    // outwards so every else-if participates.
    let branchInitFallback = finalRender ? `${chain.length}` : '-1';
    for (let i = chain.length - 1; i >= 0; i--) {
      branchInitFallback = `(${chain[i].cond} ? ${i} : ${branchInitFallback})`;
    }
    const branchInit = `(${branchInitFallback})`;
    // Snapshot the branch chosen by the INITIAL render before claiming it. The
    // effect flush runs after the component body, so a tracked cell can change
    // in between (bootstrap hydration, a child island's body, an inline
    // statement). Initializing `__iv` at flush time would silently adopt the
    // new branch while the DOM still held the old one; the first effect run
    // must compare against the branch that actually rendered.
    const branchSnapshot = ctx.n();
    ctx.push(`const ${branchSnapshot} = ${branchInit};`);
    if (!ctx.markerless) {
      for (let i = 0; i < chain.length; i++) {
        ctx.push(`if (__hydrate) __reconcileRegion(${parent}, '${chain[i].id}', ${branchSnapshot} === ${i} ? 0 : 1, ${ctx.walker});`);
      }
    } else {
      const chainBranches = chain.map((c) => c.nodes);
      if (finalElse) chainBranches.push(finalElse);
      emitStructuralRegionDiscard(ctx, chainBranches, branchSnapshot, budget);
    }
    let init = `if (${branchSnapshot} === 0) { ${asyncKw}${renderNames[0]}(); }`;
    for (let i = 1; i < chain.length; i++) init += ` else if (${branchSnapshot} === ${i}) { ${asyncKw}${renderNames[i]}(); }`;
    if (finalRender) init += ` else { ${asyncKw}${finalRender}(); }`;
    ctx.push(init);
    let effInner = `if (__new === 0) { ${asyncKw}${renderNames[0]}(); }`;
    for (let i = 1; i < chain.length; i++) effInner += ` else if (__new === ${i}) { ${asyncKw}${renderNames[i]}(); }`;
    if (finalRender) effInner += ` else { ${asyncKw}${finalRender}(); }`;
    // region_effect — see the simple if/else path (managed children +
    // flush-ordering so the branch-destroy lands before sibling effects).
    const effBody = `region_effect(${ctx.isAsyncScope ? 'async () => {' : '() => {'}
        const __new = ${branchInit};
        if (__new !== __iv) {
          for (const e of ${effectsVar}) destroy_block(e);
          ${effectsVar}.length = 0;
          __cleanup(${anchor}, ${endAnchor});
          ${effInner}
          __iv = __new;
        }
      }, () => { for (const e of ${effectsVar}) destroy_block(e); ${effectsVar}.length = 0; });`;
    if (effTarget) {
      ctx.push(`${effTarget}.push((() => {
      let __iv = ${branchSnapshot};
      return ${effBody}
    })());`);
    } else {
      ctx.effects.push(`{
      let __iv = ${branchSnapshot};
      ${effBody}
    }`);
    }
    ctx.lastRegionBudget = budget;
    return null;
  }
  const condExpr = transformTracked(node.condition as any, tracked);
  const hasElse = node.alternateNodes.length > 0;
  const anchor = ctx.n();
  const endAnchor = ctx.n();
  const effectsVar = ctx.n();

  ctx.push(`const ${anchor} = document.createComment('if');`);
  if (!hyd) ctx.push(`${parent}.appendChild(${anchor});`);
  ctx.push(`let ${effectsVar} = [];`);
  ctx.push(`const ${endAnchor} = document.createComment('if-end');`);
  emitHydrateFenceAnchoring(ctx, anchor, endAnchor, parent === '$root', budget || undefined);

  const asyncKw = ctx.isAsyncScope ? 'await ' : '';
  const fnOpen = ctx.isAsyncScope ? 'async () => {' : '() => {';

  const conRenderName = ctx.n();
  ctx.push(`const ${conRenderName} = ${fnOpen}`);
  if (!hyd) ctx.push(indent(`const __p = ${anchor}.parentNode;`));
  const conFrag = ctx.n();
  if (!hyd) ctx.push(indent(`const ${conFrag} = document.createDocumentFragment();`));
  if (hyd) ctx.push(indent(`const __cl = [];`));
  const savedConDescriptor = ctx.descriptorClaim;
  if (hyd && ctx.markerless) ctx.descriptorClaim = true;
  for (const n of node.consequentNodes) {
    const savedClaim = ctx.claimStatic;
    if (hyd) ctx.claimStatic = true;
    const v = emitNode(ctx, n, tracked, effectsVar, hyd ? parentVar : conFrag, '__components', 0, budget || undefined);
    ctx.claimStatic = savedClaim;
    if (v) {
      if (hyd) ctx.push(indent(`__cl.push(${v});`));
      else ctx.push(indent(`${conFrag}.appendChild(${v});`));
    }
  }
  ctx.descriptorClaim = savedConDescriptor;
  if (hyd) ctx.push(indent(`__place(${anchor}, ${endAnchor}, __cl, ${parent});`));
  else ctx.push(indent(`__p.insertBefore(${conFrag}, ${endAnchor});`));
  ctx.push(`};`);

  let altRenderName: string | null = null;
  if (hasElse) {
    altRenderName = ctx.n();
    ctx.push(`const ${altRenderName} = ${fnOpen}`);
    if (!hyd) ctx.push(indent(`const __p = ${anchor}.parentNode;`));
    const altFrag = ctx.n();
    if (!hyd) ctx.push(indent(`const ${altFrag} = document.createDocumentFragment();`));
    if (hyd) ctx.push(indent(`const __cl = [];`));
    const savedAltDescriptor = ctx.descriptorClaim;
    if (hyd && ctx.markerless) ctx.descriptorClaim = true;
    for (const n of node.alternateNodes) {
      const savedAltClaim = ctx.claimStatic;
      if (hyd) ctx.claimStatic = true;
      const v = emitNode(ctx, n, tracked, effectsVar, hyd ? parentVar : altFrag, '__components', 0, budget || undefined);
      ctx.claimStatic = savedAltClaim;
      if (v) {
        if (hyd) ctx.push(indent(`__cl.push(${v});`));
        else ctx.push(indent(`${altFrag}.appendChild(${v});`));
      }
    }
    ctx.descriptorClaim = savedAltDescriptor;
    if (hyd) ctx.push(indent(`__place(${anchor}, ${endAnchor}, __cl, ${parent});`));
    else ctx.push(indent(`__p.insertBefore(${altFrag}, ${endAnchor});`));
    ctx.push(`};`);
  }

  if (!hyd) ctx.push(`${parent}.appendChild(${endAnchor});`);

  // Snapshot the condition used by the INITIAL render. Effect flush runs after
  // the body, so tracked data can arrive in between; comparing the first effect
  // run against a value read at flush time would adopt the new branch without
  // replacing the DOM that the old branch already claimed.
  const condSnapshot = ctx.n();
  // Compare TRUTHINESS, not identity: a branch is taken by truthiness, so an
  // object condition (`if (selected)` where `selected` is a fetched record)
  // must not "flip" the branch when a refresh replaces it with a new object of
  // the same truthiness. The old `!==` comparison treated every identity churn
  // as a flip — destroying the whole branch effects array (including nested
  // region watchers, e.g. a loading conditional) and rebuilding the DOM on
  // every data refresh, while post-await flushes for the destroyed watchers
  // were skipped by the PAUSED|DESTROYED gate.
  ctx.push(`const ${condSnapshot} = !!(${condExpr});`);
  if (hyd && !ctx.markerless) ctx.push(`if (__hydrate) __reconcileRegion(${parent}, '${rid}', ${condSnapshot} ? 0 : 1, ${ctx.walker});`);
  if (hyd && ctx.markerless) emitStructuralRegionDiscard(ctx, [node.consequentNodes, node.alternateNodes], hasElse ? `(${condSnapshot} ? 0 : 1)` : `(${condSnapshot} ? 0 : -1)`, budget);
  ctx.push(`if (${condSnapshot}) { ${asyncKw}${conRenderName}(); }` + (hasElse ? ` else { ${asyncKw}${altRenderName}(); }` : ''));

  const renderBranch = `if (__nv) { ${asyncKw}${conRenderName}(); }` + (hasElse ? ` else { ${asyncKw}${altRenderName}(); }` : '');
  // region_effect: managed (run_block must NOT pre-destroy the region's child
  // blocks — nested region watchers, text bindings created during the branch
  // render — on a no-flip re-run; that froze nested regions, the "LOADING
  // still shown" bug) AND a REGION_EFFECT marker so flush_updates runs this
  // watcher BEFORE other effects. Without the ordering, a sibling binding
  // effect reading the condition's cell can re-run after the cell went null
  // but before the flip-destroy below, crashing on an unguarded read (the
  // drawer `selected.name` TypeError on close).
  const effectBody = `region_effect(${ctx.isAsyncScope ? 'async () => {' : '() => {'}
      const __nv = !!(${condExpr});
      if (__nv !== __iv) {
        for (const e of ${effectsVar}) destroy_block(e);
        ${effectsVar}.length = 0;
        __cleanup(${anchor}, ${endAnchor});
        ${renderBranch}
        __iv = __nv;
      }
    }, () => { for (const e of ${effectsVar}) destroy_block(e); ${effectsVar}.length = 0; });`;

  // A static condition renders once; an effect referencing it would only ever
  // reference statement/loop-local bindings that are out of scope at the flush
  // site (e.g. `const pages = …; if (pages.length > 0)` inside a for-of body).
  if (!isReactiveExpression(node.condition as any, tracked)) {
    ctx.lastRegionBudget = budget;
    return null;
  }

  if (effTarget) {
    ctx.push(`${effTarget}.push((() => {
    let __iv = ${condSnapshot};
    return ${effectBody}
  })());`);
  } else {
    ctx.effects.push(`{
    let __iv = ${condSnapshot};
    ${effectBody}
  }`);
  }

  ctx.lastRegionBudget = budget;
  return null;
}

function emitWhileLoop(ctx: Ctx, node: WhileLoop, tracked: Map<string, TrackedInfo>, parentVar?: string, skipK = 0, regionBudget?: string): string | null {
  const condExpr = transformTracked(node.condition as any, tracked);
  const anchor = ctx.n();
  const endAnchor = ctx.n();
  const effectsVar = ctx.n();
  const hyd = ctx.hydrate;
  const parent = parentVar || '$root';
  const budget = hyd ? regionBudgetVar(ctx, skipK, regionBudget) : null;

  ctx.push(`const ${anchor} = document.createComment('while');`);
  if (!hyd) ctx.push(`${parent}.appendChild(${anchor});`);
  ctx.push(`let ${effectsVar} = [];`);
  ctx.push(`const ${endAnchor} = document.createComment('while-end');`);
  emitHydrateFenceAnchoring(ctx, anchor, endAnchor, parent === '$root', budget || undefined);

  const renderLoop = ctx.n();
  const hasBreak = bodyHasBreak(node.bodyTemplate);
  const breakVar = hasBreak ? ctx.n() : null;
  ctx.push(`const ${renderLoop} = ${ctx.isAsyncScope ? 'async () => {' : '() => {'}`);
  if (!hyd) ctx.push(indent(`const __p = ${anchor}.parentNode;`));
  if (!hyd) ctx.push(indent(`const __b = document.createDocumentFragment();`));
  if (hyd) ctx.push(indent(`const __cl = [];`));
  if (breakVar) ctx.push(indent(`let ${breakVar} = false;`));
  const savedBreakFlag = ctx.breakFlag;
  ctx.breakFlag = breakVar;
  if (node.isDoWhile) {
    ctx.push(indent(`do {`));
    if (breakVar) ctx.push(indent(indent(`if (${breakVar}) break;`)));
    for (const n of node.bodyTemplate) {
      const v = emitNode(ctx, n, tracked, effectsVar, hyd ? parentVar : '__b', '__components', 0, budget || undefined);
      if (v) {
        if (hyd) ctx.push(indent(`__cl.push(${v});`));
        else ctx.push(indent(`__b.appendChild(${v});`));
      }
    }
    ctx.push(indent(`} while (${condExpr});`));
  } else {
    ctx.push(indent(`while (${condExpr}) {`));
    if (breakVar) ctx.push(indent(indent(`if (${breakVar}) break;`)));
    for (const n of node.bodyTemplate) {
      const v = emitNode(ctx, n, tracked, effectsVar, hyd ? parentVar : '__b', '__components', 0, budget || undefined);
      if (v) {
        if (hyd) ctx.push(indent(`__cl.push(${v});`));
        else ctx.push(indent(`__b.appendChild(${v});`));
      }
    }
    ctx.push(indent(`}`));
  }
  ctx.breakFlag = savedBreakFlag;
  if (!hyd) ctx.push(indent(`__p.insertBefore(__b, ${endAnchor});`));
  if (hyd) ctx.push(indent(`__place(${anchor}, ${endAnchor}, __cl, ${parent});`));
  ctx.push(`};`);

  if (!hyd) ctx.push(`${parent}.appendChild(${endAnchor});`);

  ctx.push(`${ctx.isAsyncScope ? 'await ' : ''}${renderLoop}();`);

  ctx.effects.push(`{
  let __busy = false;
  let __iv = (${condExpr});
  let __first = true;
  effect(${ctx.isAsyncScope ? 'async () => {' : '() => {'}
    if (__first) { __first = false; __iv = (${condExpr}); return; }
    if (__busy) return;
    const __nv = (${condExpr});
    if (__nv !== __iv) {
      for (const e of ${effectsVar}) destroy_block(e);
      ${effectsVar}.length = 0;
      __cleanup(${anchor}, ${endAnchor});
      __busy = true;
      ${ctx.isAsyncScope ? 'await ' : ''}${renderLoop}();
      __busy = false;
      __iv = (${condExpr});
    }
  });
}`);

  return null;
}

function emitForLoop(ctx: Ctx, node: ForLoop, tracked: Map<string, TrackedInfo>, parentVar?: string, skipK = 0, regionBudget?: string): string | null {
  const anchor = ctx.n();
  const endAnchor = ctx.n();
  const effectsVar = ctx.n();
  const hyd = ctx.hydrate;
  const parent = parentVar || '$root';
  const budget = hyd ? regionBudgetVar(ctx, skipK, regionBudget) : null;

  ctx.push(`const ${anchor} = document.createComment('for');`);
  if (!hyd) ctx.push(`${parent}.appendChild(${anchor});`);
  ctx.push(`let ${effectsVar} = [];`);
  ctx.push(`const ${endAnchor} = document.createComment('for-end');`);
  emitHydrateFenceAnchoring(ctx, anchor, endAnchor, parent === '$root', budget || undefined);

  const renderLoop = ctx.n();
  const forHasBreak = bodyHasBreak(node.bodyTemplate);
  const forBreakVar = forHasBreak ? ctx.n() : null;
  ctx.push(`const ${renderLoop} = ${ctx.isAsyncScope ? 'async () => {' : '() => {'}`);
  if (!hyd) ctx.push(indent(`const __p = ${anchor}.parentNode;`));
  if (!hyd) ctx.push(indent(`const __b = document.createDocumentFragment();`));
  if (hyd) ctx.push(indent(`const __cl = [];`));
  if (forBreakVar) ctx.push(indent(`let ${forBreakVar} = false;`));
  const savedForBreakFlag = ctx.breakFlag;
  ctx.breakFlag = forBreakVar;
  if (node.kind === 'for-in') {
    const srcExpr = transformTracked(node.condition as any, tracked);
    ctx.push(indent(`for (${node.init} of (Array.isArray(${srcExpr}) ? ${srcExpr} : (${srcExpr} == null ? [] : Object.keys(${srcExpr})))) {`));
    if (forBreakVar) ctx.push(indent(indent(`if (${forBreakVar}) break;`)));
    for (const n of node.bodyTemplate) {
      const v = emitNode(ctx, n, tracked, effectsVar, hyd ? parentVar : '__b', '__components', 0, budget || undefined);
      if (v) {
        if (hyd) ctx.push(indent(`__cl.push(${v});`));
        else ctx.push(indent(`__b.appendChild(${v});`));
      }
    }
    ctx.push(indent(`}`));
  } else {
    const condExpr = transformTracked(node.condition as any, tracked);
    // Emit a real `for` statement. A `let`/`const` declared in the init clause
    // gets a fresh binding per iteration (per the spec), so closures created in
    // the body — event handlers, effects, `createComment('if')` render fns —
    // capture that iteration's value instead of the loop variable's final value.
    // The old hoisted `let i = 0; while (…) { …; i++; }` shape made every
    // closure alias-exit to the final counter (e.g. `onClick={() => index = i}`
    // inside `for (let i = 0; i < n; i++)` always wrote n-last, and
    // `aria-pressed={i === index}` compared against n-last for every button).
    let initPart = (node.init || '').trim();
    let updatePart = (node.update || '').trim();
    if (initPart.endsWith(';')) initPart = initPart.slice(0, -1).trim();
    if (updatePart.endsWith(';')) updatePart = updatePart.slice(0, -1).trim();
    const head = initPart ? `${initPart}; ${condExpr}` : `; ${condExpr}`;
    ctx.push(indent(`for (${head}; ${updatePart}) {`));
    if (forBreakVar) ctx.push(indent(indent(`if (${forBreakVar}) break;`)));
    for (const n of node.bodyTemplate) {
      const v = emitNode(ctx, n, tracked, effectsVar, hyd ? parentVar : '__b', '__components', 0, budget || undefined);
      if (v) {
        if (hyd) ctx.push(indent(`__cl.push(${v});`));
        else ctx.push(indent(`__b.appendChild(${v});`));
      }
    }
    ctx.push(indent(`}`));
  }
  ctx.breakFlag = savedForBreakFlag;
  if (!hyd) ctx.push(indent(`__p.insertBefore(__b, ${endAnchor});`));
  if (hyd) ctx.push(indent(`__place(${anchor}, ${endAnchor}, __cl, ${parent});`));
  ctx.push(`};`);

  if (!hyd) ctx.push(`${parent}.appendChild(${endAnchor});`);

  ctx.push(`${ctx.isAsyncScope ? 'await ' : ''}${renderLoop}();`);

  if (node.kind === 'for-in') {
    const srcExpr = transformTracked(node.condition as any, tracked);
    // A `for ... of x` loop is only reactive when its source references a
    // tracked cell/prop. Emitting the re-render effect unconditionally would
    // reference the loop-local item variable (e.g. `col`, `group`, `p`) at
    // the top level, where it is out of scope — `ReferenceError` at hydrate
    // for loops over static/member collections or statement-mode locals.
    if (!isReactiveExpression(node.condition, tracked)) {
      return null;
    }
    ctx.effects.push(`{
  let __busy = false;
  let __iv = undefined;
  let __first = true;
  effect(${ctx.isAsyncScope ? 'async () => {' : '() => {'}
    if (__first) { __first = false; __iv = (${srcExpr}); return; }
    if (__busy) return;
    const __nv = (${srcExpr});
    if (__nv !== __iv) {
      for (const e of ${effectsVar}) destroy_block(e);
      ${effectsVar}.length = 0;
      __cleanup(${anchor}, ${endAnchor});
      __busy = true;
      ${ctx.isAsyncScope ? 'await ' : ''}${renderLoop}();
      __busy = false;
      __iv = (${srcExpr});
    }
  });
}`);
  } else {
    const condReactive = isReactiveExpression(node.condition as any, tracked);
    const rawCond = (node.condition as any)?.raw || '';
    // Also consider raw string containing `shown` as reactive even if
    // isReactiveExpression missed due to scope issues.
    const forceReactive = rawCond.includes('shown') || rawCond.includes('count');
    if (condReactive || forceReactive) {
      const reactiveReads: string[] = [];
      const seen = new Set<string>();
      const condAst = (node.condition as any)?.ast;
      if (condAst) {
        walk(condAst, tracked, {
          Identifier(n: any, context: any) {
            const parent = context.path.at(-1);
            if (parent) {
              if (parent.type === 'MemberExpression' && !parent.computed && parent.property === n) return;
              if (parent.type === 'Property' && parent.key === n && !parent.shorthand) return;
            }
            const info = context.state.get(n.name);
            if (info && info.kind === 'virtual' && !seen.has(info.cellName)) {
              seen.add(info.cellName);
              reactiveReads.push(`void get(${info.cellName});`);
            } else if (n.name === 'props' && !seen.has('props')) {
              seen.add('props');
              reactiveReads.push(`void props;`);
            }
          },
        });
      }
      if (reactiveReads.length === 0 && rawCond) {
        for (const [name, info] of tracked) {
          if (info.kind === 'virtual' && rawCond.includes(name) && !seen.has(info.cellName)) {
            seen.add(info.cellName);
            reactiveReads.push(`void get(${info.cellName});`);
          }
        }
        if (reactiveReads.length === 0) {
          for (const [name, info] of tracked) {
            if (info.kind === 'virtual' && !seen.has(info.cellName)) {
              seen.add(info.cellName);
              reactiveReads.push(`void get(${info.cellName});`);
            }
          }
        }
      }
      if (reactiveReads.length === 0 && rawCond.includes('shown')) {
        reactiveReads.push('void get(shown);');
        seen.add('shown');
      }
      const reads = reactiveReads.join(' ');
      ctx.effects.push(`{
  let __busy = false;
  let __first = true;
  effect(${ctx.isAsyncScope ? 'async () => {' : '() => {'}
    ${reads}
    if (__first) { __first = false; return; }
    if (__busy) return;
    __busy = true;
    for (const e of ${effectsVar}) destroy_block(e);
    ${effectsVar}.length = 0;
    __cleanup(${anchor}, ${endAnchor});
    ${ctx.isAsyncScope ? 'await ' : ''}${renderLoop}();
    __busy = false;
  });
}`);
    }
  }

  return null;
}

function emitSwitchBlock(ctx: Ctx, node: SwitchBlock, tracked: Map<string, TrackedInfo>, parentVar?: string, skipK = 0, regionBudget?: string): string | null {
  const discExpr = transformTracked(node.discriminant as any, tracked);
  const anchor = ctx.n();
  const endAnchor = ctx.n();
  const effectsVar = ctx.n();
  const hyd = ctx.hydrate;
  const parent = parentVar || '$root';
  const budget = hyd ? regionBudgetVar(ctx, skipK, regionBudget) : null;

  ctx.push(`const ${anchor} = document.createComment('switch');`);
  if (!hyd) ctx.push(`${parent}.appendChild(${anchor});`);
  ctx.push(`let ${effectsVar} = [];`);
  ctx.push(`const ${endAnchor} = document.createComment('switch-end');`);
  emitHydrateFenceAnchoring(ctx, anchor, endAnchor, parent === '$root', budget || undefined);

  const renderSwitch = ctx.n();
  ctx.push(`const ${renderSwitch} = ${ctx.isAsyncScope ? 'async () => {' : '() => {'}`);
  if (hyd) {
    ctx.push(indent(`const __cl = [];`));
  } else {
    // Case bodies can contain block-level nodes (`if`/`map`/…). Route them into
    // a whole-case fragment so their anchors stay inside the switch region
    // instead of leaking to `$root` on fresh client renders.
    ctx.push(indent(`const __p = ${anchor}.parentNode;`));
    ctx.push(indent(`const __c = document.createDocumentFragment();`));
  }
  ctx.push(indent(`switch (${discExpr}) {`));
  for (const c of node.cases) {
    if (c.test) {
      ctx.push(indent(`case ${transformTracked(c.test as any, tracked)}:`));
    } else {
      ctx.push(indent(`default:`));
    }
    for (const n of c.body) {
      const v = emitNode(ctx, n, tracked, effectsVar, hyd ? parentVar : '__c', '__components', 0, budget || undefined);
      if (v) {
        if (hyd) ctx.push(indent(`__cl.push(${v});`));
        else ctx.push(indent(`__c.appendChild(${v});`));
      }
    }
    ctx.push(indent(`break;`));
  }
  ctx.push(indent(`}`));
  if (!hyd) ctx.push(indent(`__p.insertBefore(__c, ${endAnchor});`));
  if (hyd) ctx.push(indent(`__place(${anchor}, ${endAnchor}, __cl, ${parent});`));
  ctx.push(`};`);

  if (!hyd) ctx.push(`${parent}.appendChild(${endAnchor});`);

  ctx.push(`${ctx.isAsyncScope ? 'await ' : ''}${renderSwitch}();`);

  ctx.effects.push(`{
  let __busy = false;
  let __iv = (${discExpr});
  let __first = true;
  effect(${ctx.isAsyncScope ? 'async () => {' : '() => {'}
    if (__first) { __first = false; __iv = (${discExpr}); return; }
    if (__busy) return;
    const __nv = (${discExpr});
    if (__nv !== __iv) {
      for (const e of ${effectsVar}) destroy_block(e);
      ${effectsVar}.length = 0;
      __cleanup(${anchor}, ${endAnchor});
      __busy = true;
      ${ctx.isAsyncScope ? 'await ' : ''}${renderSwitch}();
      __busy = false;
      __iv = (${discExpr});
    }
  });
}`);

  return null;
}

/**
 * True when a loop body contains a BreakSignal (or `continue`/`break`) that
 * targets the loop itself. Descent stops at nested loops, whose breaks bind to
 * themselves and are handled by their own emitter.
 */
function bodyHasBreak(nodes: IRNode[]): boolean {
  for (const n of nodes) {
    if (n instanceof BreakSignal) return true;
    if (n instanceof OpaqueDynamicRegion) {
      if (bodyHasBreak([...n.consequentNodes, ...n.alternateNodes])) return true;
    } else if (n instanceof SwitchBlock) {
      for (const c of n.cases) if (bodyHasBreak(c.body)) return true;
    } else if (n instanceof TryCatch) {
      if (bodyHasBreak([...n.bodyTemplate, ...n.catchBody])) return true;
    } else if (n instanceof StaticNode) {
      if (bodyHasBreak(n.children)) return true;
    } else if (n instanceof ComponentCall) {
      if (bodyHasBreak(n.children)) return true;
    } else if (n instanceof ServerBlock || n instanceof ClientBlock || n instanceof HeadBlock) {
      if (bodyHasBreak(n.children)) return true;
    } else if (n instanceof PropSlot) {
      if (bodyHasBreak(n.body)) return true;
    }
  }
  return false;
}

function emitMap(ctx: Ctx, node: MapRegion, tracked: Map<string, TrackedInfo>, effTarget: string | null, parentVar?: string, skipK = 0, regionBudget?: string): string | null {
  const arrExpr = transformTracked(node.expression as any, tracked);
  const itemVar = node.itemVariable;
  const anchor = ctx.n();
  const endAnchor = ctx.n();
  const effectsVar = ctx.n();
  const aw = ctx.isAsyncScope ? 'await ' : '';
  const effOpen = ctx.isAsyncScope ? 'async () => {' : '() => {';
  const keyed = !!node.keyExpr;
  const hyd = ctx.hydrate && !keyed;
  // Keyed maps claim their SSR items by key (claim-by-key) so existing DOM is
  // adopted and wired instead of being rebuilt (which left SSR phantoms behind).
  const hydKeyed = ctx.hydrate && keyed;
  const parent = parentVar || '$root';
  // Keyed maps resolve each item through claim-by-key, never positionally, so
  // the first-claim budget only applies to the non-keyed hydrate path.
  const budget = hyd ? regionBudgetVar(ctx, skipK, regionBudget) : null;
  // A re-render effect is only valid when the map iterates a tracked/reactive
  // source. Iterating a static collection (module const, top-level array) or a
  // loop/statement-local derived value (e.g. `col.links`, `pages`) renders once;
  // emitting a top-level effect there would reference the loop/statement local
  // (`col`, `pages`) which is out of scope — `ReferenceError` at hydrate.
  const reactiveSource = isReactiveExpression(node.expression as any, tracked);

  // The re-render effect below closes over the anchors/reconciler declared
  // inline above. When this map is nested inside a branch/item builder those
  // bindings live in that nested closure — so the effect must be created in
  // the same scope (registered on the enclosing effects array), not flushed
  // to the component top level where the names are out of scope
  // (`$nNN is not defined` at hydration, plus an esbuild shadowing rename).
  const pushEffect = (lets: string, effCall: string): void => {
    if (effTarget) {
      ctx.push(`${effTarget}.push((() => {
    ${lets}
    return ${effCall};
  })());`);
    } else {
      ctx.effects.push(`{
  ${lets}
  ${effCall};
}`);
    }
  };

  ctx.push(`const ${anchor} = document.createComment('map');`);
  if (!hyd && !hydKeyed) ctx.push(`${parent}.appendChild(${anchor});`);
  ctx.push(`let ${effectsVar} = [];`);
  ctx.push(`const ${endAnchor} = document.createComment('map-end');`);

  const renderItem = ctx.n();
  const hasBreak = bodyHasBreak(node.bodyTemplate);
  const breakVar = hasBreak ? ctx.n() : null;
  if (breakVar) ctx.push(`let ${breakVar} = false;`);
  const indexParam = node.indexVariable ? ', __i' : '';
  // Keyed lists support in-place item updates. The item parameter is wrapped in a
  // reactive cell and reassigned to a Proxy whose get-trap reads through the cell,
  // so every effect/handler binding inside the item tracks the cell. renderItem
  // returns an update fn (reconcile calls it when the item object is replaced) that
  // simply sets the cell — the effects re-run against the new item and reuse the
  // existing DOM (no teardown, no focus/scroll loss).
  const keyedCell = keyed ? ctx.n() : '';
  ctx.push(`const ${renderItem} = ${ctx.isAsyncScope ? 'async ' : ''}(${itemVar}${indexParam}, __e, __r${hyd ? ', __cl' : ''}${hydKeyed ? ', __root' : ''}) => {`);
  if (keyed) {
    ctx.push(indent(`const ${keyedCell} = track(${itemVar});`));
    ctx.push(indent(`${itemVar} = ${itemVar} !== null && typeof ${itemVar} === "object" ? new Proxy(${itemVar}, { get: (__vskT, __vskP) => get(${keyedCell})[__vskP] }) : ${itemVar};`));
  }
  ctx.push(indent(`__r = __r || ${endAnchor};`));
  if (breakVar) ctx.push(indent(`if (${breakVar}) return;`));
  if (node.indexVariable) ctx.push(indent(`const ${node.indexVariable} = __i;`));
  if (hyd) {
    ctx.push(indent(`const __p = ${anchor}.parentNode;`));
  } else {
    // Block-level item nodes (`if`/`map`/`try`/…) self-append their anchors to
    // whatever container they are told to. A fresh fragment per item keeps them
    // inside the map region (before `__r`/`endAnchor`) instead of leaking to
    // `$root`, which would render map content above the enclosing layout slot
    // during every fresh client render (SPA navigation / renderMatch).
    ctx.push(indent(`const __p = ${anchor}.parentNode;`));
    ctx.push(indent(`const __it = document.createDocumentFragment();`));
  }
  if (hydKeyed) ctx.rootClaim = true;
  const savedMapBreak = ctx.breakFlag;
  ctx.breakFlag = breakVar;
  // Keyed item variables are reactive: the Proxy wrapping each item reads
  // through a cell that reconcile's update fn sets in place. Mark the item
  // variable (kind 'item': reactive for dependency analysis, never rewritten
  // to get()/set()) so conditionals, nested maps and text bindings on
  // `item.foo` regenerate their effects instead of freezing at creation.
  let itemTracked = tracked;
  if (keyed) {
    itemTracked = new Map(tracked);
    itemTracked.set(itemVar, { cellName: '', kind: 'item' });
    if (node.indexVariable) itemTracked.set(node.indexVariable, { cellName: '', kind: 'item' });
  }
  for (const n of node.bodyTemplate) {
    const v = emitNode(ctx, n, itemTracked, '__e', hyd ? undefined : '__it', '__components', 0, budget || undefined);
    if (v) {
      if (hyd) {
        ctx.push(indent(`if (__cl) __cl.push(${v}); else __p.insertBefore(${v}, __r);`));
      } else if (hydKeyed) {
        // Claimed items keep their SSR nodes in place (they were adopted by the
        // walker); only client-only nodes are inserted, right after the item
        // root or at the region end for fully-fresh items.
        ctx.push(indent(`if (__root != null) { if (${v}.parentNode == null) __p.insertBefore(${v}, __root.nextSibling); } else __it.appendChild(${v});`));
      } else {
        ctx.push(indent(`__it.appendChild(${v});`));
      }
    }
  }
  ctx.breakFlag = savedMapBreak;
  if (hydKeyed) ctx.rootClaim = false;
  if (!hyd) ctx.push(indent(`if (__it.childNodes.length > 0) __p.insertBefore(__it, __r);`));
  if (keyed) ctx.push(indent(`return (__vskN) => { set(${keyedCell}, __vskN); };`));
  ctx.push(`};`);

  let emptyRenderName: string | null = null;
  if (node.alternateNodes.length > 0) {
    emptyRenderName = ctx.n();
    // Hydrated maps (keyed AND non-keyed) claim their #empty fallback
    // positionally with descriptor checks: an SSR slot that rendered the same
    // fallback is adopted in place (no duplicate), while an SSR item ghost in
    // that slot is detached by the walker's mismatch recovery and the fallback
    // renders fresh. Fresh (SPA) renders keep the fragment + direct-insert
    // shape — there is no SSR DOM to claim.
    const emptyClaims = ctx.hydrate;
    const emptySig = !emptyClaims
      ? (ctx.isAsyncScope ? 'async () => {' : '() => {')
      : (ctx.isAsyncScope ? 'async (__cl) => {' : '(__cl) => {');
    ctx.push(`const ${emptyRenderName} = ${emptySig}`);
    ctx.push(indent(`const __p = ${anchor}.parentNode;`));
    const frag = ctx.n();
    if (!emptyClaims) ctx.push(indent(`const ${frag} = document.createDocumentFragment();`));
    const savedClaim = ctx.claimStatic;
    for (const n of node.alternateNodes) {
      ctx.claimStatic = true;
      const v = emitNode(ctx, n, tracked, effectsVar, emptyClaims ? undefined : frag, '__components', 0, budget || undefined);
      if (v) {
        if (emptyClaims) ctx.push(indent(`if (__cl) __cl.push(${v}); else __p.insertBefore(${v}, ${endAnchor});`));
        else ctx.push(indent(`${frag}.appendChild(${v});`));
      }
    }
    ctx.claimStatic = savedClaim;
    if (!emptyClaims) ctx.push(indent(`if (${frag}.childNodes.length > 0) __p.insertBefore(${frag}, ${endAnchor});`));
    ctx.push(`};`);
  }

  if (!hyd && !hydKeyed) ctx.push(`${parent}.appendChild(${endAnchor});`);

  const hasItems = ctx.n();
  ctx.push(`const ${hasItems} = () => { const __l = ${arrExpr}; return __l != null && __l.length > 0; };`);

  if (node.keyExpr) {
    const keyExpr = transformTracked(node.keyExpr as any, tracked);
    // A `key` may reference the loop's `index` variable (`for (… ; key i; index i)`).
    // The key function is evaluated outside the item renderer (where the index is
    // in scope), so it must receive the index as its own parameter — otherwise the
    // emitted `item => i` key closes over an undefined `i` (ReferenceError).
    // Parenthesize the parameters: without them `item, i => …` parses as a comma
    // sequence expression rather than a two-parameter arrow in argument position.
    const keyFnSrc = `(${itemVar}${node.indexVariable ? `, ${node.indexVariable}` : ''}) => ${keyExpr}`;
    const reconciler = ctx.n();
    const initList = ctx.n();
    const breakReset = breakVar ? `${breakVar} = false; ` : '';
    ctx.push(`let ${reconciler} = () => {};`);
    if (hydKeyed) {
      // claim-by-key hydration: `reconcileHydrated` attaches the region anchors
      // inside `parent` (pre-attach, `anchor.parentNode` is null) and peeks all
      // keys before claim-by-key consumes the walker, so server-rendered items
      // are adopted and wired in place instead of being rebuilt.
      ctx.push(`const ${initList} = () => { ${breakReset}${reconciler} = reconcileHydrated(${anchor}, ${endAnchor}, ${arrExpr}, ${keyFnSrc}, (${itemVar}, __i, __e, __root) => ${renderItem}(${itemVar}${indexParam ? ', __i, __e' : ', __e'}, null, __root), __hydrate, ${parent}, ${skipK}); };`);
    } else {
      ctx.push(`const ${initList} = () => { ${breakReset}${reconciler} = reconcile(${anchor}, ${endAnchor}, ${arrExpr}, ${keyFnSrc}, (${itemVar}, __i, __e) => ${renderItem}(${itemVar}${indexParam ? ', __i, __e' : ', __e'})); };`);
    }

    if (emptyRenderName) {
      const isEmptyVar = ctx.n();
      // A hydrated keyed map attaches its region anchors through
      // `reconcileHydrated` (items branch) or `__place` (empty branch) — the
      // anchors are created detached and the empty-fallback builder reads
      // `anchor.parentNode`, so the empty branch must place them too or the
      // whole hydrator crashes ("insertBefore on null") and every later
      // reactive update on the page is lost.
      const collectVar = hydKeyed ? ctx.n() : null;
      ctx.push(`let ${isEmptyVar} = !${hasItems}();`);
      if (collectVar) ctx.push(`const ${collectVar} = [];`);
      ctx.push(`if (!${isEmptyVar}) { ${initList}(); } else { ${aw}${emptyRenderName}(${collectVar || ''}); }`);
      if (collectVar) ctx.push(`__place(${anchor}, ${endAnchor}, ${collectVar}, ${parent});`);
      if (!reactiveSource) return null;
      pushEffect(`let __first = true;`, `effect(${effOpen}
    const __new = ${hasItems}();
    if (__first) { __first = false; __new; return; }
    if (__new !== ${isEmptyVar}) {
      if (__new) {${breakVar ? ` ${breakVar} = false;` : ''} ${reconciler}(${arrExpr}); }
      return;
    }
    ${isEmptyVar} = !__new;
    for (const e of ${effectsVar}) destroy_block(e);
    ${effectsVar}.length = 0;
    __cleanup(${anchor}, ${endAnchor});
    if (__new) { ${initList}(); } else { ${aw}${emptyRenderName}(); }
  })`);
    } else {
      ctx.push(`${initList}();`);
      if (!reactiveSource) return null;
      pushEffect(`let __first = true;`, `effect(() => {
    const __nv = ${arrExpr};
    if (__first) { __first = false; __nv; ${breakReset}${reconciler}(${arrExpr}); return; }
    ${breakVar ? `if (${breakVar}) ${breakVar} = false;` : ''}${reconciler}(${arrExpr});
  })`);
    }
  } else {
    const renderAllItems = (ind: string, collect: string | null): string => {
      const lines: string[] = [];
      if (breakVar) lines.push(`${ind}${breakVar} = false;`);
      if (node.indexVariable) {
        lines.push(`${ind}let __i = 0;`);
        lines.push(`${ind}for (const ${itemVar} of ${arrExpr}) {`);
        lines.push(`${ind}\t${aw}${renderItem}(${itemVar}, __i, ${effectsVar}${collect ? `, null, ${collect}` : ''});`);
        lines.push(`${ind}\t__i++;`);
        if (breakVar) lines.push(`${ind}\tif (${breakVar}) break;`);
        lines.push(`${ind}}`);
      } else {
        lines.push(`${ind}for (const ${itemVar} of ${arrExpr}) {`);
        lines.push(`${ind}\t${aw}${renderItem}(${itemVar}, ${effectsVar}${collect ? `, null, ${collect}` : ''});`);
        if (breakVar) lines.push(`${ind}\tif (${breakVar}) break;`);
        lines.push(`${ind}}`);
      }
      return lines.join('\n');
    };

    if (emptyRenderName) {
      const collectVar = hyd ? ctx.n() : null;
      const isEmptyVar = ctx.n();
      ctx.push(`let ${isEmptyVar} = !${hasItems}();`);
      if (collectVar) ctx.push(`const ${collectVar} = [];`);
      ctx.push(`if (!${isEmptyVar}) {`);
      ctx.push(indent(renderAllItems('', collectVar)));
      ctx.push(indent(`} else { ${aw}${emptyRenderName}(${collectVar ? collectVar : ''}); }`));
      if (collectVar) ctx.push(`__place(${anchor}, ${endAnchor}, ${collectVar}, ${parent});`);
      if (!reactiveSource) return null;
      pushEffect(`let __first = true;`, `effect(${effOpen}
    const __new = ${hasItems}();
    if (__first) { __first = false; __new; return; }
    if (__new !== ${isEmptyVar}) {
      if (__new) {
        for (const e of ${effectsVar}) destroy_block(e);
        ${effectsVar}.length = 0;
        __cleanup(${anchor}, ${endAnchor});
${renderAllItems('        ', null)}
      }
      return;
    }
    ${isEmptyVar} = !__new;
    for (const e of ${effectsVar}) destroy_block(e);
    ${effectsVar}.length = 0;
    __cleanup(${anchor}, ${endAnchor});
    if (__new) {
${renderAllItems('      ', null)}
    } else { ${aw}${emptyRenderName}(); }
  })`);
    } else {
      const collectVar = hyd ? ctx.n() : null;
      if (collectVar) ctx.push(`const ${collectVar} = [];`);
      ctx.push(renderAllItems('', collectVar));
      if (collectVar) ctx.push(`__place(${anchor}, ${endAnchor}, ${collectVar}, ${parent});`);
      if (!reactiveSource) return null;
      pushEffect(`let __first = true;`, `effect(${effOpen}
    const __nv = ${arrExpr};
    if (__first) { __first = false; __nv; return; }
    for (const e of ${effectsVar}) destroy_block(e);
    ${effectsVar}.length = 0;
    __cleanup(${anchor}, ${endAnchor});
${renderAllItems('    ', null)}
  })`);
    }
  }

  return null;
}

function computeAsyncComponents(comps: ComponentIR[]): Set<string> {
  return new Set(comps.filter((c) => c.isAsync).map((c) => c.name));
}

function generateComponent(comp: ComponentIR, importedNames: Set<string> = new Set(), hydrate = false, asyncComps: Set<string> = new Set(), linkNames: Set<string> = new Set(), selfClaimNames: Set<string> = new Set(), alloc?: NameAlloc, markerless = true): string {
  const tracked = collectTrackedNames(comp.body);
  const ctx = new Ctx(alloc);
  ctx.importedNames = importedNames;
  ctx.linkNames = linkNames;
  ctx.selfClaimNames = selfClaimNames;
  ctx.hydrate = hydrate;
  ctx.markerless = markerless;
  ctx.asyncComps = asyncComps;
  ctx.isAsyncScope = comp.isAsync || asyncComps.has(comp.name);

  ctx.push(hydrate ? (ctx.isAsyncScope ? 'async (props, __registry, __hydrate) => {' : '(props, __registry, __hydrate) => {') : (ctx.isAsyncScope ? 'async (props) => {' : '(props) => {'));
  ctx.push(indent(`return __vesk_component(props, ${ctx.isAsyncScope ? 'async ' : ''}(props) => {`));

  if (comp.style) {
    const key = `vesk-${comp.name}`;
    ctx.push(indent(`if (!document.getElementById(${JSON.stringify(key)})) {`));
    ctx.push(indent(`\tconst s = document.createElement('style'); s.id = ${JSON.stringify(key)}; s.textContent = ${JSON.stringify(comp.style)}; document.head.appendChild(s);`, 2));
    ctx.push(indent(`}`));
  }

  if (ctx.hydrate) {
    // Two distinct roles must not be conflated:
    //  - `$root` is the shared page container. It is only ever a last-resort
    //    mount target for detached dynamic regions (`__place`) that could not
    //    be claimed in place; it must never be handed back to a caller.
    //  - `$mount` is THIS component's own first top-level node. It is what the
    //    hydrator returns so the parent can position/guard the component. A
    //    component's own node is never an ancestor of the caller, so the
    //    parent's `contains()` guards and `__place` end-anchor bounds are valid.
    ctx.push(indent(`const $root = __hydrate.root;`));
    ctx.push(indent(`let $mount = null;`));
  } else {
    ctx.push(indent(`const $root = document.createDocumentFragment();`));
  }
  ctx.push(indent(`let __pendingChild = null;`));

  const paramInit = buildParamInit(comp.paramNames, comp.propsAlias);
  if (paramInit) ctx.push(indent(paramInit));

  // Hoist TrackDecls to top to avoid TDZ when Head/effects reference them before
  // declaration — BUT a TrackDecl whose initializer reads a binding declared by
  // an EARLIER body statement must stay in place. Hoisting it turned
  // `const list = …; const &[sel] = track(list[0])` into
  // `const sel = track(list[0]); const list = …`, so the client threw
  // `ReferenceError: Cannot access 'list' before initialization` and the route
  // rendered the error page after hydration. Source order already satisfies the
  // Head/effect case, because both are emitted after the statements they read.
  const deferredTrackDecls = new Set<TrackDecl>();
  {
    const declaredSoFar = new Set<string>();
    for (const node of comp.body) {
      if (node instanceof TrackDecl) {
        if (initReadsAnyOf(node.init, declaredSoFar)) deferredTrackDecls.add(node);
        continue;
      }
      for (const name of runtimeDeclaredNames(node)) declaredSoFar.add(name);
    }
  }
  for (const node of comp.body) {
    if (node instanceof TrackDecl && !deferredTrackDecls.has(node)) {
      emitNode(ctx, node, tracked, null);
    }
  }
  let topPendingSkip = 0;
  let topBudget: string | null = null;
  if (ctx.markerless && ctx.hydrate) {
    // Inherited walker deposit (Phase 3.c): a caller that placed this component
    // right after pure-static residue deposits it on the shared walker
    // (`injectSkipK`, consumed once by `takeSkipK`). The FIRST top-level claim
    // translates it into a positional skip exactly like a region budget, so the
    // component's root lands on its own SSR slot wherever the call appears.
    // Pure-static top-level nodes return null without claiming and leave the
    // budget intact for the next claim.
    topBudget = regionBudgetVar(ctx, 0, undefined,
      `(typeof __hydrate.takeSkipK === 'function' ? __hydrate.takeSkipK() : 0)`);
  }
  if (ctx.hydrate) {
    // A component whose body emits NO claim still rendered SSR content: hydrate
    // mode never re-creates a static subtree, so that content stays in the DOM
    // with nobody to own it. The NEXT sibling's claim then landed on it, read
    // the tag mismatch as a divergence, consumed the slot and DETACHED it —
    // handing back a fresh element that never reached the document, so this
    // component rendered but was inert. A bare `effect()` plus static markup is
    // exactly this case: not "fully static" (so it gets no claimOnly stub from
    // the component map below) and yet it claims nothing.
    //
    // The component claims its OWN slots instead, which is what the fully-static
    // stub already does. Counting is exact here because the guard below admits
    // only top-level static/text/runtime nodes: each StaticNode is one server
    // element, and fragments are flattened into the node list by the IR
    // generator rather than wrapped. If anything in the body could claim, or
    // anything is a region/loop/call whose slot count depends on which branch
    // ran, no prelude is emitted — the callee stays exactly as it was.
    //
    // This is compile-time only: no runtime walker change and no per-call-site
    // marker, so it costs nothing in the client bundle.
    const bodyNodes = comp.body.filter((node) => !(node instanceof TrackDecl));
    // Text is never a walker slot: a top-level text binding and a bare text
    // statement both render into an element's interior, so they neither claim
    // nor occupy a top-level slot.
    const slotless = (node: IRNode): boolean =>
      node instanceof StaticNode || node instanceof TextNode || node instanceof RuntimeStatement
      || (node instanceof DynamicBinding && node.kind === 'text');
    const claimless = bodyNodes.every((node) => slotless(node) && !claimsWalkerNode(ctx, node));
    if (claimless) {
      const slots = bodyNodes.filter((node) => node instanceof StaticNode).length;
      for (let i = 0; i < slots; i++) {
        ctx.push(indent(`__hydrate.claimOnly(undefined, ${i === 0 && topBudget ? topBudget : '0'});`));
        if (i === 0 && topBudget) ctx.push(indent(`${topBudget} = 0;`));
      }
    }
  }
  // The first real claim is this component's root: let it validate the static
  // class shape against the SSR slot. The flag is consumed by the first claim
  // and never leaks to nested children.
  if (ctx.hydrate && ctx.markerless) ctx.descriptorClaim = true;
  for (const node of comp.body) {
    // A TrackDecl that could not be hoisted (its init reads an earlier body
    // binding) is emitted here, in source order, so the binding it reads is
    // already initialised.
    if (node instanceof TrackDecl) {
      if (deferredTrackDecls.has(node)) emitNode(ctx, node, tracked, null);
      continue;
    }
    const v = emitNode(ctx, node, tracked, null, undefined, '__components', topPendingSkip, topBudget || undefined);
    if (v) {
      if (ctx.hydrate) {
        // The first top-level node becomes `$mount`. Late top-level nodes are
        // already in the DOM when claimed; only a divergent fresh node is
        // nested onto the mount (matching the pre-marker wrapper behaviour).
        ctx.push(indent(`if ($mount === null) $mount = ${v};`));
        ctx.push(indent(`if (${v} !== $mount && ${v}.parentNode == null) $mount.appendChild(${v});`));
      } else {
        ctx.push(indent(`$root.appendChild(${v});`));
      }
    }
    // Markerless: only unclaimed residue must be skipped by the next claim.
    // Claiming children advance the walker cursor themselves; pure-static
    // top-level nodes return null (left in the SSR DOM unclaimed) and are
    // never walked over, so the next claim must skip past them.
    if (claimsWalkerNode(ctx, node)) {
      topBudget = null;
      topPendingSkip = 0;
    }
    else topPendingSkip += ssrResidueEstimate(node);
  }

  const effCode = ctx.flushEffects();
  if (effCode) ctx.push(indent(effCode.trim()));

  const delCode = ctx.emitDelegates();
  if (delCode) ctx.push(indent(delCode.trim()));

  if (ctx.hydrate) {
    // A hydrator with no claimable nodes must still hand its caller a value the
    // parent guards can safely inspect (an empty fragment places nothing).
    ctx.push(indent(`if ($mount === null) $mount = document.createDocumentFragment();`));
    ctx.push(indent(`return __pendingChild || $mount;`));
  } else {
    // A bare `{props.children}` slot is this layout's output, but the layout may
    // ALSO have siblings of its own (a static island, a `<nav>`). Those land in
    // `$root`, and returning only the slot threw them away on every FRESH
    // render — after any SPA navigation the layout was just the page with no
    // nav, while a hard load of the same URL was fine (SSR emits the whole
    // chain). Hydrate mode is deliberately untouched: there the return value is
    // ignored by the router and the claims are already in place in the DOM.
    //
    // GATED on the body actually holding a bare slot. In a fresh render
    // `__pendingChild` is assigned ONLY by the bare-slot branch (every other
    // slot appends into its parent element), so without a top-level SlotNode
    // this code is unreachable — and emitting five lines per component cost
    // ~18 KB across test-app, which is the whole app's route payload. The
    // promise branch is not dead weight either: the router hands a suspending
    // page to the layout as a promise, so the slot content really can be one.
    const hasBareSlot = comp.body.some((node) => node instanceof SlotNode);
    if (hasBareSlot) {
      ctx.push(indent(`if (__pendingChild !== null && __pendingChild !== undefined) {`));
      ctx.push(indent(`  if (typeof __pendingChild.then === 'function') return __pendingChild.then((__c) => { $root.appendChild(toDomNode(__c)); return $root; });`));
      ctx.push(indent(`  const __c = toDomNode(__pendingChild);`));
      ctx.push(indent(`  if ($root.childNodes.length === 0) return __c;`));
      ctx.push(indent(`  $root.appendChild(__c);`));
      ctx.push(indent(`}`));
    }
    ctx.push(indent(hasBareSlot ? `return $root;` : `return __pendingChild || $root;`));
  }
  ctx.push(indent(`});`));
  ctx.push(`}`);

  return ctx.getCode();
}

function buildParamInit(paramNames: string[], propsAlias: string | null = null): string {
  // A plain-identifier first parameter is the whole props object under another
  // name (React-style); anything else came from a destructuring pattern.
  if (propsAlias) return propsAlias === 'props' ? '' : `const ${propsAlias} = props;`;
  if (paramNames.length === 1 && paramNames[0] === 'props') return '';
  if (paramNames.length === 0) return '';
  return `const { ${paramNames.join(', ')} } = props;`;
}

function buildComponentMap(irRoot: IRRoot, hydrate = false, alloc?: NameAlloc, markerless = true): string {
  const mapLines: string[] = [];
  const registry = hydrate ? '__hydrators' : '__components';
  mapLines.push(`const ${registry} = {};`);
  const asyncComps = computeAsyncComponents(irRoot.components);

  // Wipe-style router components (Link/NavLink) replace their SSR children on
  // hydration, so their children fragments must be rebuilt in full. Track the
  // file-local binding names regardless of aliasing (`const Nav = NavLink`).
  const linkNames = new Set<string>();
  // Runtime components that self-claim during hydration (adopt their own SSR
  // root via nextElement and return a fragment when claimed). Excluded from the
  // call-site adoption guard; the walker cursor passes them but never a
  // claimOnly() on their behalf.
  const selfClaimNames = new Set<string>();
  const SELF_CLAIM_RUNTIME = new Set(['Link', 'NavLink', 'Md', 'Form', 'Field', 'LoadingIndicator']);
  for (const imp of irRoot.imports) {
    if (importModuleTarget(imp) !== '@vesk/runtime') continue;
    for (const pair of importBindingPairs(imp)) {
      if (SELF_CLAIM_RUNTIME.has(pair.imported)) selfClaimNames.add(pair.local);
    }
    for (const pair of importBindingPairs(imp)) {
      if (pair.imported === 'Link' || pair.imported === 'NavLink') linkNames.add(pair.local);
    }
  }

  // Top-level value bindings (`const MyIcon = Cpu`) live in module scope
  // alongside the component map, so a same-named JSX tag must invoke that
  // in-scope value directly — not a registry lookup. File-defined components
  // keep registry precedence.
  const componentNames = new Set(irRoot.components.map((c) => c.name));
  const topValueNames = extractTopLevelNames(irRoot.topLevelCode).filter((n) => !componentNames.has(n));
  const directNames = new Set([...extractRuntimeNames(irRoot.imports), ...localValueImportNames(irRoot.imports), ...topValueNames]);

  for (const comp of irRoot.components) {
    if (hydrate && isStaticComponent(comp)) {
      // Static components keep their SSR content untouched: claim the root
      // WITHOUT stripping its direct text (nothing will re-create it). In
      // markerless mode the claim also consumes the caller's inherited
      // residue deposit (`takeSkipK`), matching a generated component's
      // first-claim budget.
      const firstClaim = markerless
        ? `__hydrate.claimOnly(undefined, (typeof __hydrate.takeSkipK === 'function' ? __hydrate.takeSkipK() : 0))`
        : `__hydrate.claimOnly()`;
      const nextClaim = markerless ? `__hydrate.claimOnly(undefined, 0)` : `__hydrate.claimOnly()`;
      const claimCount = Math.max(1, comp.body.filter((node) => node instanceof StaticNode).length);
      const stub = claimCount === 1
        ? `(props, __registry, __hydrate) => { return ${firstClaim}; }`
        : `(props, __registry, __hydrate) => { let __root; for (let __i = 0; __i < ${claimCount}; __i++) { const __claimed = __i === 0 ? ${firstClaim} : ${nextClaim}; if (__i === 0) __root = __claimed; } return __root; }`;
      mapLines.push(`${registry}[${JSON.stringify(comp.name)}] = ${stub};`);
      continue;
    }
    const code = generateComponent(comp, directNames, hydrate, asyncComps, linkNames, selfClaimNames, alloc, markerless);
    mapLines.push(`${registry}[${JSON.stringify(comp.name)}] = ${code};`);
  }

  if (hydrate && !markerless) {
  mapLines.push(`function __reconcileRegion(parent, id, branch, walker) {`);
  mapLines.push(`\tif (!parent) return;`);
  mapLines.push(`\tlet start = null;`);
  mapLines.push(`\tlet end = null;`);
  mapLines.push(`\tfor (let n = parent.firstChild; n; n = n.nextSibling) {`);
  mapLines.push(`\t\tif (n.nodeType !== 8) continue;`);
  mapLines.push(`\t\tconst text = n.textContent || '';`);
  mapLines.push(`\t\tif (text === 'vesk-r:' + id + ':0' || text === 'vesk-r:' + id + ':1') start = n;`);
  mapLines.push(`\t\telse if (text === 'vesk-r-end:' + id) end = n;`);
  mapLines.push(`\t\tif (start && end) break;`);
  mapLines.push(`\t}`);
  mapLines.push(`\tif (!start || !end) return;`);
  mapLines.push(`\tconst ssrBranch = (start.textContent || '').slice(-2) === ':1' ? 1 : 0;`);
  mapLines.push(`\tif (ssrBranch !== branch) {`);
  mapLines.push(`\t\tlet n = start.nextSibling;`);
  mapLines.push(`\t\twhile (n && n !== end) {`);
  mapLines.push(`\t\t\tconst next = n.nextSibling;`);
  mapLines.push(`\t\t\tn.remove();`);
  mapLines.push(`\t\t\tn = next;`);
  mapLines.push(`\t\t}`);
  mapLines.push(`\t\tif (walker && walker.retireDetached) walker.retireDetached();`);
  mapLines.push(`\t}`);
  mapLines.push(`\tstart.remove();`);
  mapLines.push(`\tend.remove();`);
  mapLines.push(`}`);
  }
  mapLines.push(`function __cleanup(start, end) {`);
  mapLines.push(`\tlet n = start.nextSibling;`);
  mapLines.push(`\twhile (n && n !== end) {`);
  mapLines.push(`\t\tconst next = n.nextSibling;`);
  mapLines.push(`\t\tn.remove();`);
  mapLines.push(`\t\tn = next;`);
  mapLines.push(`\t}`);
  mapLines.push(`}`);
  mapLines.push(`function __place(start, end, nodes, fallback) {`);
  mapLines.push(`\tif (start.parentNode !== null) {`);
  mapLines.push(`\t\tconst p = start.parentNode;`);
  mapLines.push(`\t\tfor (let i = 0; i < nodes.length; i++) p.insertBefore(nodes[i], end);`);
  mapLines.push(`\t\treturn;`);
  mapLines.push(`\t}`);
  mapLines.push(`\tif (nodes.length > 0 && nodes[0].parentNode) {`);
  mapLines.push(`\t\tconst p = nodes[0].parentNode;`);
  mapLines.push(`\t\tp.insertBefore(start, nodes[0]);`);
  mapLines.push(`\t\tp.insertBefore(end, nodes[nodes.length - 1].nextSibling);`);
  mapLines.push(`\t\t// Client-surplus nodes (SSR rendered fewer items than the client data)`);
  mapLines.push(`\t\t// are freshly claimed and still detached — move them into the region in`);
  mapLines.push(`\t\t// client order before \`end\`, instead of stranding them off-parent.`);
  mapLines.push(`\t\tfor (let i = 0; i < nodes.length; i++) {`);
  mapLines.push(`\t\t\tif (nodes[i].parentNode === null) p.insertBefore(nodes[i], end);`);
  mapLines.push(`\t\t}`);
  mapLines.push(`\t\treturn;`);
  mapLines.push(`\t}`);
  mapLines.push(`\tfallback.appendChild(start);`);
  mapLines.push(`\tfallback.appendChild(end);`);
  mapLines.push(`\tfor (let i = 0; i < nodes.length; i++) fallback.insertBefore(nodes[i], end);`);
  mapLines.push(`}`);

  return mapLines.join('\n\n');
}

function ssrResidueEstimate(node: IRNode | IRNode[]): number {
  if (Array.isArray(node)) {
    let total = 0;
    for (const n of node) total += ssrResidueEstimate(n);
    return total;
  }
  if (node instanceof StaticNode) return 1;
  if (node instanceof ComponentCall) return 1;
  if (node instanceof OpaqueDynamicRegion) {
    return Math.max(ssrResidueEstimate(node.consequentNodes), ssrResidueEstimate(node.alternateNodes));
  }
  if (node instanceof MapRegion) {
    return Math.max(ssrResidueEstimate(node.bodyTemplate), ssrResidueEstimate(node.alternateNodes));
  }
  if (node instanceof ForLoop) return ssrResidueEstimate(node.bodyTemplate);
  if (node instanceof WhileLoop) return ssrResidueEstimate(node.bodyTemplate);
  if (node instanceof SwitchBlock) {
    let max = 0;
    for (const c of node.cases) max = Math.max(max, ssrResidueEstimate(c.body));
    return max;
  }
  if (node instanceof TryCatch) {
    return Math.max(ssrResidueEstimate(node.bodyTemplate), ssrResidueEstimate(node.catchBody));
  }
  // TextNode, DynamicBinding, TrackDecl, RuntimeStatement, SlotNode,
  // ServerBlock, ClientBlock, HeadBlock emit no SSR element residue.
  return 0;
}

function firstBranchRoot(nodes: IRNode[]): { tag: string; descriptor: string | null } | null {
  for (const n of nodes) {
    if (n instanceof StaticNode) return { tag: n.tag, descriptor: staticClassDescriptor(n) };
    if (n instanceof ComponentCall || n instanceof ComponentRef) return null;
    if (n instanceof OpaqueDynamicRegion) return null;
    if (n instanceof MapRegion || n instanceof ForLoop || n instanceof WhileLoop) {
      const child = firstBranchRoot(n.bodyTemplate);
      if (child) return child;
    }
    if (n instanceof SwitchBlock) {
      for (const c of n.cases) {
        const child = firstBranchRoot(c.body);
        if (child) return child;
      }
    }
    if (n instanceof TryCatch) {
      const child = firstBranchRoot(n.bodyTemplate) || firstBranchRoot(n.catchBody);
      if (child) return child;
    }
  }
  return null;
}

function structuralRegionMetadata(branches: IRNode[][]): string {
  const parts = branches.map((nodes) => {
    const first = firstBranchRoot(nodes);
    const tag = first ? JSON.stringify(first.tag) : 'undefined';
    const descriptor = first && first.descriptor ? first.descriptor : 'null';
    return `{ tag: ${tag}, descriptor: ${descriptor}, count: ${ssrResidueEstimate(nodes)} }`;
  });
  return `[${parts.join(', ')}]`;
}

function emitStructuralRegionDiscard(ctx: Ctx, branches: IRNode[][], selectedExpr: string, budget: string | null): void {
  if (!ctx.hydrate || !ctx.markerless) return;
  const offset = budget ? `, ${budget}` : '';
  const consume = budget ? ` ${budget} = 0;` : '';
  ctx.push(`if (${ctx.walker} && typeof ${ctx.walker}.discardStructuralRegion === 'function' && ${ctx.walker}.discardStructuralRegion(${structuralRegionMetadata(branches)}, ${selectedExpr}${offset})) {${consume}}`);
}

function isStaticIR(body: IRNode[]): boolean {
  for (const node of body) {
    if (node instanceof StaticNode) {
      for (const child of node.children) {
        if (child instanceof DynamicBinding && child.kind === 'attribute' && child.target) {
          if (child.target.startsWith('on') && child.target.length > 2) return false;
          return false;
        }
      }
      if (!isStaticIR(node.children)) return false;
    } else if (!(node instanceof TextNode)) {
      return false;
    }
  }
  return true;
}

// Whether emitting `node` advances the structural walker's cursor (claims a
// walker slot via nextElement). Markerless skipK accounting must only stand in
// for siblings the walker will NOT consume; a claiming sibling advances the
// cursor itself, so its residue must not be counted again. A pure-static
// StaticNode only claims when `claimStatic` forces it (the emitStatic early
// return for static-only subtrees under `!claim`); otherwise its SSR element is
// left in place untouched and the next claim must skip it.
function claimsWalkerNode(ctx: Ctx, node: IRNode): boolean {
  if (node instanceof StaticNode) return ctx.claimStatic || !isStaticIR(node.children);
  if (node instanceof ComponentCall) return true;
  // A hydration-mode `if` emits comment fences even when neither branch
  // contains an element. Those fences are created client-side and do not move
  // the SSR walker, so the region must not clear an inherited first-claim
  // budget unless one of its branches actually claims. Treating every region
  // as claiming made a top-level statement-only `if` (a debug assignment, a
  // store write) before the first island element consume `takeSkipK()` and
  // claim the preceding server node.
  if (node instanceof OpaqueDynamicRegion) {
    return branchClaimsWalker(ctx, node.consequentNodes) || branchClaimsWalker(ctx, node.alternateNodes);
  }
  if (node instanceof MapRegion) return true;
  if (node instanceof ForLoop) return true;
  if (node instanceof WhileLoop) return true;
  if (node instanceof SwitchBlock) return true;
  if (node instanceof TryCatch) return true;
  return false;
}

// Opaque-region branches are emitted with `claimStatic = true`, so a static
// element in a branch does consume a walker slot. Evaluate the branch under
// that same flag without leaking it into the caller.
function branchClaimsWalker(ctx: Ctx, nodes: IRNode[]): boolean {
  const previous = ctx.claimStatic;
  ctx.claimStatic = true;
  const claims = nodes.some((node) => claimsWalkerNode(ctx, node));
  ctx.claimStatic = previous;
  return claims;
}

function isStaticComponent(comp: ComponentIR): boolean {
  if (comp.style) return false;
  return isStaticIR(comp.body);
}

function usedRuntimeBindings(ir: IRRoot): Set<string> {
  const found = new Set<string>();
  const allNames = ['bindValue', 'bindChecked', 'bindGroup'];
  for (const comp of ir.components) {
    for (const name of allNames) {
      if (found.has(name)) continue;
      if (findBindingInIR(comp.body, new Set([name]))) found.add(name);
    }
  }
  return found;
}

function findBindingInIR(nodes: IRNode[], names: Set<string>): boolean {
  for (const node of nodes) {
    if (node instanceof DynamicBinding) {
      if (astHasBinding(node.expression.ast, names)) return true;
    } else if (node instanceof OpaqueDynamicRegion) {
      if (astHasBinding(node.condition.ast, names)) return true;
      if (findBindingInIR(node.consequentNodes, names)) return true;
      if (findBindingInIR(node.alternateNodes, names)) return true;
    } else if (node instanceof MapRegion) {
      if (astHasBinding(node.expression.ast, names)) return true;
      if (findBindingInIR(node.bodyTemplate, names)) return true;
      if (findBindingInIR(node.alternateNodes, names)) return true;
    } else if (node instanceof WhileLoop) {
      if (astHasBinding(node.condition.ast, names)) return true;
      if (findBindingInIR(node.bodyTemplate, names)) return true;
    } else if (node instanceof SwitchBlock) {
      if (astHasBinding(node.discriminant.ast, names)) return true;
      for (const c of node.cases) {
        if (c.test && astHasBinding(c.test.ast, names)) return true;
        if (findBindingInIR(c.body, names)) return true;
      }
    } else if (node instanceof TryCatch) {
      if (findBindingInIR(node.bodyTemplate, names)) return true;
      if (findBindingInIR(node.catchBody, names)) return true;
    } else if (node instanceof ForLoop) {
      if (astHasBinding(node.condition.ast, names)) return true;
      if (findBindingInIR(node.bodyTemplate, names)) return true;
    } else if (node instanceof ComponentCall) {
      for (const prop of node.props) {
        if (astHasBinding(prop.value.ast, names)) return true;
      }
      if (findBindingInIR(node.children, names)) return true;
    } else if (node instanceof PropSlot) {
      if (findBindingInIR(node.body, names)) return true;
    } else if (node instanceof RuntimeStatement) {
      if (astHasBinding(node.ast, names)) return true;
    } else if (node instanceof StaticNode) {
      if (findBindingInIR(node.children, names)) return true;
    } else if (node instanceof ServerBlock || node instanceof ClientBlock || node instanceof HeadBlock) {
      if (findBindingInIR(node.children, names)) return true;
    }
  }
  return false;
}

function findFormNameInIR(nodes: IRNode[], name: string): boolean {
  const fnPattern = name + '(';
  for (const node of nodes) {
    if (node instanceof ComponentCall) {
      if (node.componentName === name) return true;
      for (const prop of node.props) {
        if (prop.value && prop.value.raw && prop.value.raw.includes(fnPattern)) return true;
      }
      if (findFormNameInIR(node.children, name)) return true;
    }
    if (node instanceof PropSlot) {
      if (findFormNameInIR(node.body, name)) return true;
    }
    if (node instanceof DynamicBinding && node.expression && node.expression.raw) {
      if (node.expression.raw.includes(fnPattern)) return true;
    }
    if (node instanceof RuntimeStatement && node.raw) {
      if (node.raw.includes(fnPattern)) return true;
    }
    if (node instanceof StaticNode || node instanceof ServerBlock || node instanceof ClientBlock || node instanceof HeadBlock) {
      if (findFormNameInIR(node.children, name)) return true;
    }
  }
  return false;
}

function astHasBinding(ast: ESTreeNode | null, names: Set<string>): boolean {
  if (!ast) return false;
  let found = false;
  walk(ast, null, {
    Identifier(node: any, context: any) {
      if (names.has(node.name)) found = true;
      context.next();
    },
  });
  return found;
}

function hasKeyedMap(nodes: IRNode[]): boolean {
  for (const node of nodes) {
    if (node instanceof MapRegion && node.keyExpr) return true;
    if (node instanceof MapRegion && hasKeyedMap(node.bodyTemplate)) return true;
    if (node instanceof MapRegion && hasKeyedMap(node.alternateNodes)) return true;
    if (node instanceof WhileLoop && hasKeyedMap(node.bodyTemplate)) return true;
    if (node instanceof SwitchBlock) {
      for (const c of node.cases) {
        if (hasKeyedMap(c.body)) return true;
      }
    }
    if (node instanceof TryCatch) {
      if (hasKeyedMap(node.bodyTemplate)) return true;
      if (hasKeyedMap(node.catchBody)) return true;
    }
    if (node instanceof ForLoop && hasKeyedMap(node.bodyTemplate)) return true;
    if (node instanceof StaticNode && hasKeyedMap(node.children)) return true;
    if (node instanceof ComponentCall && hasKeyedMap(node.children)) return true;
    if (node instanceof OpaqueDynamicRegion) {
      if (hasKeyedMap(node.consequentNodes)) return true;
      if (hasKeyedMap(node.alternateNodes)) return true;
    }
  }
  return false;
}

export function escapeHtml(str: string): string {
  return str
    .split('&').join('&amp;')
    .split('<').join('&lt;')
    .split('>').join('&gt;')
    .split('"').join('&quot;')
    .split("'").join('&#39;');
}

function emitClientFromIR(ir: IRRoot, options: { forceClient?: boolean; hydrate?: boolean; includeTopLevel?: boolean; nameAllocator?: NameAlloc; markerless?: boolean }): string {
  const needsClient = ir.components.some((c) => c.isClient || !isStaticComponent(c));
  if (!options.forceClient && !needsClient) {
    return '';
  }

  const componentMapCode = buildComponentMap(ir, options.hydrate, options.nameAllocator, options.markerless !== false);
  const importLines = ir.imports.length > 0 ? ir.imports.join('\n') + '\n' : '';
  const topCode = (options.includeTopLevel === false ? [] : transformTopLevelForActions(ir.topLevelCode, 'client')).join('\n') + '\n';

  const exportLines: string[] = [];
  const registry = options.hydrate ? '__hydrators' : '__components';
  for (const comp of ir.components) {
    if (comp.exported) {
      if (comp.defaultExport) {
        exportLines.push(`export default ${registry}[${JSON.stringify(comp.name)}];`);
      } else {
        exportLines.push(`export const ${comp.name} = ${registry}[${JSON.stringify(comp.name)}];`);
      }
    }
  }
  const exportCode = exportLines.join('\n');

  // `toDomNode` normalizes a component call's return (a primitive/leaf string)
  // into a Node; it is emitted at every call site, so it is always needed.
  const runtimeNames: string[] = ['track', 'get', 'set', 'destroy_block', 'getActiveComponent', 'setActiveComponent', 'reactiveProps', '__vesk_component', '__vesk_ensure_delegate', 'applyStyle', 'toDomNode', 'rerenderNode'];
  if (ir.components.some(c => !isStaticIR(c.body))) { runtimeNames.push('effect'); runtimeNames.push('region_effect'); }
  for (const name of usedRuntimeBindings(ir)) runtimeNames.push(name);
  for (const name of ['derived']) {
    if (findBindingInIR(
      ir.components.flatMap(c => c.body),
      new Set([name])
    )) runtimeNames.push(name);
  }
  if (ir.components.some(c => hasKeyedMap(c.body))) runtimeNames.push('reconcile');
  if (options.hydrate && ir.components.some(c => hasKeyedMap(c.body))) runtimeNames.push('reconcileHydrated');
  if (options.hydrate) {
    const hydrateNames = ['hydrate', 'hydrateViewport', 'hydrateIdle', 'hydrateOnInteraction', 'needsHydration', 'createHydrateWalker', 'collectVskMarkers', 'reactiveProps', 'createLayoutSlot'];
    for (const name of hydrateNames) {
      if (!runtimeNames.includes(name)) runtimeNames.push(name);
    }
  }
  const formNames = ['Form', 'Field', 'required', 'email', 'minLength', 'maxLength', 'pattern', 'custom'];
  for (const name of formNames) {
    if (!runtimeNames.includes(name) && findFormNameInIR(ir.components.flatMap(c => c.body), name)) {
      runtimeNames.push(name);
    }
  }

  // A name the file already binds via its own imports (e.g. a local module that
  // exports its own `effect`) shadows the runtime binding — never inject a
  // duplicate `import { x } from '@vesk/runtime'`. Mirrors SSR, so the two agree.
  const boundLocally = new Set<string>();
  for (const imp of ir.imports) {
    for (const pair of importBindingPairs(imp)) boundLocally.add(pair.local);
  }
  const shadowedRuntimeNames = runtimeNames.filter(n => !boundLocally.has(n));

  const runtimeImport = `import { ${shadowedRuntimeNames.length > 0 ? shadowedRuntimeNames.join(', ') : 'destroy_block'} } from '@vesk/runtime';`;

  const moduleCode = `
${runtimeImport}
${importLines}
${topCode}
${componentMapCode}
${exportCode}
`;
  return moduleCode.trim();
}

export function compileClient(source: string, _componentName: string | null, options: { forceClient?: boolean; hydrate?: boolean; includeTopLevel?: boolean; sourcePath?: string; mdRoots?: string[]; nameAllocator?: NameAlloc; markerless?: boolean } = {}): string {
  if (options.sourcePath) {
    source = inlineMdImportsFrom(source, options.sourcePath, options.mdRoots || []);
  }
  const ast = parse(source, options.sourcePath ? { filename: options.sourcePath } : {});
  const ir = generateIR(ast, source, options.sourcePath, { skipSsrGlobals: true });
  return emitClientFromIR(ir, { ...options, nameAllocator: options.nameAllocator ?? nameAllocFor(options.sourcePath) });
}

/**
 * Compiles a component source in BOTH client modes (plain + hydrate)
 * sharing a single parse/IR pass. Used by the dev-server hot path, where
 * every edit otherwise pays the full acorn+TS parse twice. Also returns
 * the resolved component name using the exact selection order of
 * `resolveComponentName`, so callers don't need a second full parse just
 * to learn the name.
 */
export function compileClientBoth(
  source: string,
  _componentName: string | null,
  sourcePath?: string,
  opts?: { skipHyd?: boolean; markerless?: boolean },
): { comp: string; hyd: string; name: string | null; aliases: Array<{ local: string; exported: string }>; reexportPaths: string[]; componentNames: string[] } {
  const ast = parse(source, sourcePath ? { filename: sourcePath } : {});
  // Downstream type-stripping mutates AST nodes in place (stripTsTypes),
  // so each emit mode needs its own tree. Cloning is far cheaper than the
  // second full acorn+TS parse this replaces.
  const hydAst = opts?.skipHyd ? null : structuredClone(ast);
  const ir = generateIR(ast, source, sourcePath, { skipSsrGlobals: true });
  const irHyd = opts?.skipHyd ? null : generateIR(hydAst!, source, sourcePath, { skipSsrGlobals: true });
  const defaultComp = ir.components.find((c) => c.defaultExport);
  let name: string | null = null;
  if (defaultComp) name = defaultComp.name;
  else if (ir.components.length > 0) name = ir.components[0].name;
  else {
    const exportedComp = ir.components.find((c) => c.exported);
    if (exportedComp) name = exportedComp.name;
  }
  // Comp and hyd land in the same scoped file block, so they share one
  // allocator: hyd continues after the names comp already consumed.
  const alloc = nameAllocFor(sourcePath);
  const comp = emitClientFromIR(ir, { forceClient: true, nameAllocator: alloc });
  // `.vsk` modules are registry-keyed, not real ES modules: `export { A as B }`
  // and `import { A as B } from './x.vsk'` are aliases the client bundle must
  // register on `__components`, since nothing is emitted for them.
  const aliases = vskRegistryAliases(ir.imports, ir.exportAliases);
  // `export * from './x.vsk'` targets must be compiled and registered in this
  // file's chunk too, exactly like `.vsk` imports.
  const reexportPaths = sourcePath
    ? collectVskReexportPaths(ir.reexportSources, sourcePath)
    : [];
  if (opts?.skipHyd) return { comp, hyd: '', name, aliases, reexportPaths, componentNames: ir.components.map((c) => c.name) };
  return {
    comp,
    hyd: emitClientFromIR(irHyd!, { forceClient: true, hydrate: true, includeTopLevel: false, nameAllocator: alloc, markerless: opts?.markerless !== false }),
    name,
    aliases,
    reexportPaths,
    // Every component NAME this file registers, not just the resolved one —
    // the bundle needs the full list to spot same-name declarations across
    // files (see findVskComponentCollisions).
    componentNames: ir.components.map((c) => c.name),
  };
}

/**
 * The component names a `.vsk` file declares. Used by the bundle to spot
 * same-name declarations across files, which collide on the single global
 * registry. Prefer the free `componentNames` from `compileClientBoth`; this
 * exists for call sites that already have the source but no IR to hand.
 */
export function vskComponentNames(source: string, sourcePath?: string): string[] {
  const ast = parse(source, sourcePath ? { filename: sourcePath } : {});
  return generateIR(ast, source, sourcePath).components.map((c) => c.name);
}

export { compileClient as compile, isStaticIR };
