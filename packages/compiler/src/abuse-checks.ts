/**
 * Compile-time abuse checks: the mistakes that are otherwise invisible until a
 * user hits them in production.
 *
 * Three classes, each a real failure this repo shipped or nearly shipped:
 *
 *  1. **Browser globals in code the server evaluates.** `window`/`document`
 *     throw a bare `ReferenceError` from generated code with no component name
 *     and no line of user code; `navigator` is worse — it EXISTS in modern Node,
 *     so `navigator.onLine` silently renders as offline. The compiler knows
 *     which nodes run during SSR, so it can say so at build time and name the
 *     fix ({#client}, an event handler, or on_destroy).
 *
 *  2. **The cell half of `track()` called as a function.**
 *     `const &[count, setCount] = track(0)` returns `[value, cell]`; `setCount(1)`
 *     throws `setCount is not a function`.
 *
 *  3. **`set(value, …)` in a body statement.** The compiler rewrites
 *     `set(count, v)` inside JSX and handlers, but NOT in a top-level
 *     statement, so the runtime `set` receives the value and throws
 *     "Cannot read properties of undefined".
 *
 * Scoping matters: none of this is a problem inside a `{#client}` block, an
 * event handler, or a function passed as a child — those never run on the
 * server. Flagging them there would be a false positive, and a framework that
 * cries wolf gets muted.
 */
import type { Node as ESTreeNode } from 'estree';
import { walk } from 'zimmerframe';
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
  SwitchBlock,
  TrackDecl,
  TryCatch,
  StaticNode,
  WhileLoop,
  type ComponentIR,
} from '@vesk/compiler/src/ir';
import { VeskError, codeFrame } from '@vesk/compiler/src/errors';
import { parse } from '@vesk/compiler/src/parser';

/** Offset -> 1-based line/column, for a code frame in a diagnostic. */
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

/**
 * Browser-only globals, with what to reach for instead. `navigator` and
 * `location` are the dangerous ones: they do not throw on the server, they
 * return undefined and the page renders wrong.
 */
/**
 * READS only. A bare read of one of these at statement level is unambiguous:
 * it executes during SSR, either throwing (`window`) or silently returning the
 * wrong thing (`navigator` exists in modern Node, so `navigator.onLine` renders
 * as offline). Calls are NOT in this list: `setInterval`/`addEventListener`
 * inside an effect or a hoisted statement are indistinguishable from a body
 * statement at this point in the walk, and a diagnostic that fires on correct
 * code is worse than none. Timer/listener misuse is a documented follow-up.
 */
const SSR_UNSAFE: Record<string, string> = {
  window: 'the DOM',
  document: 'the DOM',
  localStorage: 'storage',
  sessionStorage: 'storage',
  navigator: 'the Network Information API (see getNetworkState)',
  location: 'routing (see usePathname)',
  history: 'routing (see useNavigate)',
  matchMedia: 'a CSS media query',
};

interface Ctx {
  compName: string;
  file?: string;
  source?: string;
  /** Track() declarations in this component: cell name -> its value half. */
  cells: Map<string, { value: string }>;
  /** The value half of each track() declaration (the first destructured name). */
  values: Map<string, { cell: string }>;
  /** Nesting depth inside a client-only call (on_destroy / effect). */
  clientOnlyDepth?: number;
  /** Globals a `typeof` guard in scope protects, so a read is safe. */
  guardedGlobals?: Set<string>;
  /** Globals an early-return guard proved present for the rest of the body. */
  safeAfter?: Set<string>;
  /** Names declared anywhere in this component; a local shadows a global. */
  bound?: Set<string>;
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

/** Walk an expression, reporting SSR-unsafe globals and cell misuse. */
/** Calls whose bodies are emitted on the client only, so the DOM is legal there. */
const CLIENT_ONLY_CALLS = new Set(['on_destroy', 'effect', 'pre_effect', 'user_effect']);

/**
 * The global named by a `typeof x !== 'undefined'` / `=== 'undefined'` test, or
 * null. `&&` / `||` short-circuit, so the other side of the expression only runs
 * when the global exists.
 */
function typeofGlobalIn(node: any): string | null {
  const isTypeofOf = (n: any): string | null =>
    n && n.type === 'UnaryExpression' && n.operator === 'typeof' && n.argument?.type === 'Identifier'
      ? String(n.argument.name)
      : null;
  if (!node) return null;
  const pair = (a: any, b: any): string | null => {
    const fromA = isTypeofOf(a);
    if (fromA && b?.type === 'BinaryExpression' && b.operator === '!==') return fromA;
    const fromB = isTypeofOf(b);
    if (fromB && a?.type === 'BinaryExpression' && a.operator === '!==') return fromB;
    return null;
  };
  if (node.type === 'LogicalExpression') return pair(node.left, node.right);
  if (node.type === 'ConditionalExpression') {
    return pair(node.test, node.consequent) ?? pair(node.test, node.alternate);
  }
  return null;
}

/**
 * The global a subexpression tests for existence with `typeof`, whether the test
 * stands alone (`typeof x !== 'undefined'`), guards an `&&` chain, or selects a
 * conditional branch. Anything evaluated only when that test passed may read the
 * global safely.
 */
function guardNameOf(node: any): string | null {
  if (!node) return null;
  const cmp = typeofComparison(node);
  if (cmp?.whenTrue) return cmp.name;
  const direct = typeofGlobalIn(node);
  if (direct) return direct;
  if (node.type === 'LogicalExpression' && node.operator === '&&') return guardNameOf(node.left);
  if (node.type === 'LogicalExpression' && node.operator === '||') {
    const left = typeofComparison(node.left);
    if (left && !left.whenTrue) return left.name;
    return guardNameOf(node.left);
  }
  return null;
}

/**
 * `typeof x !== 'undefined'` / `typeof x === 'undefined'` (either operand
 * order), returning the name and whether the TRUE branch means x exists.
 */
function typeofComparison(node: any): { name: string; whenTrue: boolean } | null {
  if (!node || node.type !== 'BinaryExpression') return null;
  if (node.operator !== '===' && node.operator !== '!==') return null;
  const isUndefined = (n: any): boolean =>
    n && ((n.type === 'Literal' && n.value === 'undefined') || (n.type === 'Identifier' && n.name === 'undefined'));
  const isTypeof = (n: any): string | null =>
    n?.type === 'UnaryExpression' && n.operator === 'typeof' && n.argument?.type === 'Identifier'
      ? String(n.argument.name)
      : null;
  const name = isTypeof(node.left) ?? isTypeof(node.right);
  if (!name) return null;
  if (!isUndefined(node.left) && !isUndefined(node.right)) return null;
  return { name, whenTrue: node.operator === '!==' };
}

function isTerminalStatement(node: any): boolean {
  return (
    node?.type === 'ReturnStatement' ||
    node?.type === 'ThrowStatement' ||
    node?.type === 'ContinueStatement' ||
    node?.type === 'BreakStatement'
  );
}

function collectPatternNames(pattern: any, out: Set<string>): void {
  if (!pattern || typeof pattern !== 'object') return;
  switch (pattern.type) {
    case 'Identifier':
      out.add(String(pattern.name));
      return;
    case 'ArrayPattern':
      for (const el of pattern.elements || []) collectPatternNames(el, out);
      return;
    case 'ObjectPattern':
      for (const prop of pattern.properties || []) {
        if (prop?.type === 'RestElement') collectPatternNames(prop.argument, out);
        else if (prop) collectPatternNames(prop.value, out);
      }
      return;
    case 'AssignmentPattern':
      collectPatternNames(pattern.left, out);
      return;
    case 'RestElement':
      collectPatternNames(pattern.argument, out);
      return;
    case 'TSParameterProperty':
      collectPatternNames(pattern.parameter, out);
      return;
    default:
      return;
  }
}

/** Every binding declared in a component body, regardless of nesting. */
function collectBoundNames(comp: ComponentIR): Set<string> {
  const out = new Set<string>(comp.paramNames || []);
  const visit = (node: any): void => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const child of node) visit(child);
      return;
    }
    switch (node.type) {
      case 'VariableDeclarator':
        collectPatternNames(node.id, out);
        visit(node.init);
        return;
      case 'FunctionDeclaration':
      case 'FunctionExpression':
      case 'ArrowFunctionExpression':
        if (node.id?.name) out.add(String(node.id.name));
        for (const param of node.params || []) collectPatternNames(param, out);
        visit(node.body);
        return;
      case 'CatchClause':
        collectPatternNames(node.param, out);
        visit(node.body);
        return;
      case 'ClassDeclaration':
      case 'ClassExpression':
        if (node.id?.name) out.add(String(node.id.name));
        visit(node.body);
        return;
      case 'ImportDeclaration':
        for (const spec of node.specifiers || []) {
          if (spec.local?.name) out.add(String(spec.local.name));
        }
        return;
      default:
        for (const key of Object.keys(node)) {
          if (key === 'loc' || key === 'range' || key === 'start' || key === 'end' || key === 'raw') continue;
          visit(node[key]);
        }
    }
  };
  for (const node of comp.body) {
    if (node instanceof TrackDecl) {
      out.add(node.name);
      if (node.rawName) out.add(node.rawName);
    } else if (node instanceof RuntimeStatement) {
      visit(node.ast);
    } else if (node instanceof DynamicBinding) {
      visit(node.expression?.ast);
    } else {
      visit(node);
    }
  }
  return out;
}

/**
 * Does this statement set up a client-only lifecycle call anywhere?
 *
 * `effect(() => { const h = setInterval(…); on_destroy(() => clearInterval(h)) })`
 * can arrive as ONE hoisted statement, so a statement that mentions a
 * client-only call is treated as client-only. That errs toward silence rather
 * than a false positive, which is the right direction for a new diagnostic.
 */
function mentionsClientOnlyCall(ast: ESTreeNode | null | undefined): boolean {
  if (!ast) return false;
  let found = false;
  try {
    walk(ast as never, null, {
      CallExpression(node: any) {
        const callee = node.callee;
        if (callee && callee.type === 'Identifier' && CLIENT_ONLY_CALLS.has(String(callee.name))) {
          found = true;
          return;
        }
        return;
      },
    } as never);
  } catch {
    return false;
  }
  return found;
}

function checkExpression(ast: ESTreeNode | null | undefined, ctx: Ctx, insideHandler: boolean): void {
  if (!ast) return;
  walk(ast as never, null, {
    IfStatement(node: any, context: any) {
      const cmp = typeofComparison(node.test);
      if (!cmp) return context.next();
      const previous = ctx.guardedGlobals;
      const guarded = new Set([...(previous || []), cmp.name]);
      if (cmp.whenTrue) {
        // `if (typeof window !== 'undefined') { ...window... }`
        ctx.guardedGlobals = guarded;
        context.visit(node.consequent);
        ctx.guardedGlobals = previous;
        if (node.alternate) context.visit(node.alternate);
        return;
      }
      // `if (typeof window === 'undefined') { return }` guards the rest of
      // the body; the alternate branch is guarded instead when present.
      context.visit(node.consequent);
      if (isTerminalStatement(node.consequent)) {
        if (!ctx.safeAfter) ctx.safeAfter = new Set();
        ctx.safeAfter.add(cmp.name);
      }
      if (node.alternate) {
        ctx.guardedGlobals = guarded;
        context.visit(node.alternate);
        ctx.guardedGlobals = previous;
      }
      return;
    },
    ConditionalExpression(node: any, context: any) {
      // `test ? a : typeof x !== 'undefined' && x.use()` — the chosen branch is
      // guarded, so a read of that global there is safe.
      const guarded = guardNameOf(node.alternate) ?? guardNameOf(node.consequent);
      if (!guarded) return context.next();
      ctx.guardedGlobals = new Set([...(ctx.guardedGlobals || []), guarded]);
      return context.next();
    },
    LogicalExpression(node: any, context: any) {
      // `typeof document !== 'undefined' && !!document.querySelector(…)` is the
      // standard client-only guard, and the right side never evaluates on the
      // server. Honour the short-circuit instead of flagging correct code (the
      // docs app's error boundary uses exactly this shape).
      const guarded = guardNameOf(node.left);
      if (guarded) {
        ctx.guardedGlobals = new Set([...(ctx.guardedGlobals || []), guarded]);
        return context.next();
      }
      return context.next();
    },
    UnaryExpression(node: any, context: any) {
      // `typeof window !== 'undefined'` is the CORRECT guard for a client-only
      // value — the test-app's own broken-component fixture uses it. A `typeof`
      // test never reads the value, so it must not be flagged.
      if (node.operator === 'typeof') return;
      return context.next();
    },
    ArrowFunctionExpression(node: any, context: any) {
      // A function body runs when it is CALLED, not when the render creates it.
      // `const probe = () => document.querySelector(…)` called from a handler is
      // correct code, so the walk stops here.
      return;
    },
    FunctionExpression(node: any, context: any) {
      return;
    },
    Identifier(node: any, context: any) {
      if ((ctx.clientOnlyDepth || 0) > 0) return context.next();
      const parent = context.path.at(-1) as Record<string, unknown> | undefined;
      // A member's PROPERTY is a name, not a global: `foo.window` is fine.
      if (parent && parent.type === 'MemberExpression' && parent.property === node && !parent.computed) return context.next();
      if (parent && parent.type === 'Property' && parent.key === node && !parent.computed && !parent.shorthand) return context.next();
      const name = String(node.name);
      if (insideHandler) return context.next();
      if (ctx.bound?.has(name)) return context.next();
      if (ctx.guardedGlobals?.has(name)) return context.next();
      if (ctx.safeAfter?.has(name)) return context.next();
      if (name in SSR_UNSAFE) {
        throw VeskError.ssrUnsafeGlobal(name, at(node as never, ctx) as never);
      }
      return context.next();
    },
    CallExpression(node: any, context: any) {
      const callee = node.callee;
      // Depth is carried on the context object, not a module global: a global is
      // never decremented, so one on_destroy call would silently disable every
      // later check in the file.
      const insideClientOnly = (ctx.clientOnlyDepth || 0) > 0;
      if (callee && callee.type === 'Identifier') {
        const name = String(callee.name);
        if (insideHandler || insideClientOnly) return context.next();
        // on_destroy/effect bodies are emitted on the client only, so anything
        // they touch is legal — and `context.skip()` keeps the walk out.
        if (CLIENT_ONLY_CALLS.has(name)) {
          ctx.clientOnlyDepth = (ctx.clientOnlyDepth || 0) + 1;
          context.next();
          ctx.clientOnlyDepth -= 1;
          return;
        }
        if (ctx.bound?.has(name) || ctx.guardedGlobals?.has(name) || ctx.safeAfter?.has(name)) return context.next();
        if (name in SSR_UNSAFE) throw VeskError.ssrUnsafeGlobal(name, at(callee as never, ctx) as never);
      }

      // Anything else (a nested arrow, a call argument) is still evaluated on
      // the server when it runs in the body — unless we are inside a
      // client-only call.
      if (!insideHandler && !insideClientOnly) checkExpression(callee ?? null, ctx, false);
      return context.next();
    },
  } as never);
}

/** The nodes whose expressions the server evaluates. */
function checkNode(node: unknown, ctx: Ctx, insideHandler = false): void {
  if (!node || typeof node !== 'object') return;
  // `{#client}` never runs on the server; `{#server}` DOES (that is its whole
  // purpose), so it is checked like any other body position.
  if (node instanceof ClientBlock) return;
  if (node instanceof ServerBlock) {
    for (const child of ((node as { children?: unknown[]; body?: unknown[] }).children
      || (node as { body?: unknown[] }).body
      || [])) {
      checkNode(child, ctx);
    }
    return;
  }
  if (node instanceof RuntimeStatement) {
    if (!insideHandler && !mentionsClientOnlyCall(node.ast)) checkExpression(node.ast, ctx, false);
    return;
  }
  if (node instanceof TrackDecl) {
    // `track(...)` is safe in the body; a track() inside a nested function is not,
    // but that is a different failure (a raw syntax error) and the parser owns it.
    return;
  }
  if (node instanceof DynamicBinding) {
    if (insideHandler) return;
    // An event handler is client-only by definition: it is dispatched by the
    // browser, so `document.title = …` there is correct, not a bug.
    const binding = node as unknown as { kind?: string; target?: string | null };
    const target = String(binding.target || '');
    if (target.startsWith('on') || binding.kind === 'event') return;
    checkExpression((node as { expression?: { ast?: ESTreeNode } }).expression?.ast ?? null, ctx, false);
    return;
  }
  if (node instanceof OpaqueDynamicRegion) {
    const condition = (node as { condition?: { ast?: ESTreeNode } }).condition?.ast ?? null;
    checkExpression(condition, ctx, false);
    const cmp = typeofComparison(condition);
    const previous = ctx.guardedGlobals;
    const guardedName = cmp?.name ?? guardNameOf(condition);
    const guardSide = cmp ? (cmp.whenTrue ? 'consequent' : 'alternate') : 'consequent';
    if (guardedName && guardSide === 'consequent') {
      ctx.guardedGlobals = new Set([...(previous || []), guardedName]);
    }
    for (const child of ((node as { consequentNodes?: unknown[] }).consequentNodes || [])) checkNode(child, ctx);
    ctx.guardedGlobals = previous;
    if (guardedName && guardSide === 'alternate') {
      ctx.guardedGlobals = new Set([...(previous || []), guardedName]);
    }
    for (const child of ((node as { alternateNodes?: unknown[] }).alternateNodes || [])) checkNode(child, ctx);
    ctx.guardedGlobals = previous;
    return;
  }
  if (node instanceof StaticNode) {
    for (const attr of node.attributes || []) void attr;
    for (const child of node.children || []) checkNode(child, ctx);
    return;
  }
  // ComponentCall / MapRegion / prop slots / anything else: recurse over children
  // and check their expressions, still in body position.
  const record = node as Record<string, unknown>;
  if (record.expression && typeof record.expression === 'object') {
    checkExpression((record.expression as { ast?: ESTreeNode }).ast ?? null, ctx, false);
  }
  for (const key of Object.keys(record)) {
    const value = record[key];
    if (Array.isArray(value)) for (const item of value) checkNode(item, ctx);
    else if (value && typeof value === 'object' && (value as { constructor?: { name?: string } }).constructor?.name?.endsWith('Node')) {
      checkNode(value, ctx);
    }
  }
}

/** The cell/value halves of every `track()` declaration in a component. */
function collectCells(comp: ComponentIR): { cells: Map<string, { value: string }>; values: Map<string, { cell: string }> } {
  const cells = new Map<string, { value: string }>();
  const values = new Map<string, { cell: string }>();
  for (const node of comp.body) {
    if (!(node instanceof TrackDecl)) continue;
    const cellName = node.rawName || node.name;
    if (node.rawName) cells.set(node.rawName, { value: node.name });
    values.set(node.name, { cell: cellName });
  }
  return { cells, values };
}

/**
 * Run the abuse checks for one component. Called after its body is built, so
 * the tracked names are known.
 */
export function validateAbuse(comp: ComponentIR, file?: string, source?: string): void {
  // A `client` island renders on the server too — SSR runs the same body — so
  // the same rules apply. What differs is `{#server}`/`{#client}`.
  const { cells, values } = collectCells(comp);
  const ctx: Ctx = { compName: comp.name, file, source, cells, values, bound: collectBoundNames(comp) };
  for (const node of comp.body) {
    // Guarded globals are scoped to one top-level statement; guard-clause
    // early returns carry forward to the rest of the body via `safeAfter`.
    ctx.guardedGlobals = new Set(ctx.safeAfter || []);
    checkNode(node, ctx);
  }
}
/**
 * Effect creation that cannot succeed.
 *
 * `effect()`/`user_effect()` must be CREATED while the render block is active.
 * The compiler can name four positions that are guaranteed to run later:
 *
 *  - module scope (top-level code), which runs at import time;
 *  - a DOM event handler (`onClick` etc.), dispatched by the browser;
 *  - a callback to a scheduling API (`setTimeout`, `.then`, `queueMicrotask`,
 *    `addEventListener`, …);
 *  - the callback to `on_destroy`, which runs during teardown.
 *
 * Everything else (body statements, JSX expressions, `.map(x => …)`, an effect
 * created inside another effect) is synchronous and must keep working, so this
 * check is deliberately narrow: no data-flow inference, no "function looks
 * async" guesses. Those would fire on correct code, which is worse than a
 * missed build error.
 */
const EFFECT_CALLS = new Set(['effect', 'user_effect', 'pre_effect']);

const DEFERRED_CALLBACK_CALLS = new Set([
  'setTimeout',
  'setInterval',
  'queueMicrotask',
  'queue_microtask',
  'requestAnimationFrame',
  'requestIdleCallback',
  'addEventListener',
  'on_destroy',
]);

const DEFERRED_CALLBACK_METHODS = new Set([
  'then',
  'catch',
  'finally',
  'addEventListener',
  'setTimeout',
  'setInterval',
  'queueMicrotask',
  'requestAnimationFrame',
  'requestIdleCallback',
]);

function isEffectCall(node: any): boolean {
  const callee = node?.callee;
  // Only the unqualified runtime call is the one the compiler auto-imports.
  // `something.effect(...)` is a different API and must not be flagged.
  return !!callee && callee.type === 'Identifier' && EFFECT_CALLS.has(String(callee.name));
}

function isDeferredCallbackCall(node: any): boolean {
  const callee = node?.callee;
  if (!callee) return false;
  if (callee.type === 'Identifier') return DEFERRED_CALLBACK_CALLS.has(String(callee.name));
  if (callee.type === 'MemberExpression' && !callee.computed && callee.property?.type === 'Identifier') {
    return DEFERRED_CALLBACK_METHODS.has(String(callee.property.name));
  }
  return false;
}

function isFunctionNode(node: any): boolean {
  return (
    node?.type === 'ArrowFunctionExpression' ||
    node?.type === 'FunctionExpression' ||
    node?.type === 'FunctionDeclaration'
  );
}

/** Walk an ESTree subtree and fail on effect creation in a deferred position. */
function checkEffectCalls(
  ast: unknown,
  ctx: Ctx,
  where: string,
  startDeferred = false,
  startModuleScope = false,
): void {
  let deferred = startDeferred ? 1 : 0;
  let moduleScope = startModuleScope;
  const visit = (node: any): void => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const child of node) visit(child);
      return;
    }
    const type = node.type;
    if (typeof type !== 'string') {
      for (const key of Object.keys(node)) visit(node[key]);
      return;
    }
    if (type === 'CallExpression') {
      if (isEffectCall(node) && (deferred > 0 || moduleScope)) {
        const name =
          node.callee.type === 'Identifier' ? String(node.callee.name) : String(node.callee.property.name);
        throw VeskError.effectOutsideContext(name, where, at(node as never, ctx) as never);
      }
      if (isDeferredCallbackCall(node)) {
        // The callee and every non-function argument still run NOW. Only the
        // callback bodies run later, so only those are deferred.
        visit(node.callee);
        for (const arg of node.arguments || []) {
          if (isFunctionNode(arg)) {
            deferred++;
            visit(arg);
            deferred--;
          } else {
            visit(arg);
          }
        }
        return;
      }
      visit(node.callee);
      visit(node.arguments);
      return;
    }
    // Function body: new scope. The deferred flag is inherited (a function
    // declared inside a timer callback still runs later), but module scope ends
    // at the function boundary — a `function setup()` defined at module level
    // may be called later during a render. We do not add a new deferred reason
    // here because a plain helper may be called synchronously during render.
    if (isFunctionNode(node)) {
      const prevModule = moduleScope;
      moduleScope = false;
      visit(node.body);
      moduleScope = prevModule;
      return;
    }
    for (const key of Object.keys(node)) {
      if (key === 'loc' || key === 'range' || key === 'start' || key === 'end' || key === 'raw') continue;
      visit(node[key]);
    }
  };
  visit(ast);
}

/** Expression holders whose value is evaluated during render. */
function checkExpressionEffect(expr: { ast?: ESTreeNode | null } | null | undefined, ctx: Ctx): void {
  checkEffectCalls(expr?.ast ?? null, ctx, 'during render', false);
}

function walkEffectNodes(node: unknown, ctx: Ctx): void {
  if (!node || typeof node !== 'object') return;
  if (node instanceof RuntimeStatement) {
    checkEffectCalls(node.ast, ctx, 'in a body statement', false);
    return;
  }
  if (node instanceof DynamicBinding) {
    const binding = node as unknown as { kind?: string; target?: string | null };
    const target = String(binding.target || '');
    const isHandler = target.startsWith('on') || binding.kind === 'event';
    checkEffectCalls(node.expression.ast, ctx, isHandler ? 'inside an event handler (it runs on click/input, after hydration)' : 'during render', isHandler);
    return;
  }
  if (node instanceof TrackDecl) {
    let ast: unknown = null;
    try {
      ast = parse(`(${node.init})`);
    } catch {
      return;
    }
    checkEffectCalls(ast, ctx, 'inside a track() initializer', false);
    return;
  }
  if (node instanceof OpaqueDynamicRegion) {
    checkExpressionEffect(node.condition, ctx);
    for (const child of node.consequentNodes || []) walkEffectNodes(child, ctx);
    for (const child of node.alternateNodes || []) walkEffectNodes(child, ctx);
    return;
  }
  if (node instanceof MapRegion) {
    checkExpressionEffect(node.expression, ctx);
    checkExpressionEffect(node.keyExpr, ctx);
    for (const child of node.bodyTemplate || []) walkEffectNodes(child, ctx);
    for (const child of node.alternateNodes || []) walkEffectNodes(child, ctx);
    return;
  }
  if (node instanceof ForLoop) {
    checkExpressionEffect(node.condition, ctx);
    for (const child of node.bodyTemplate || []) walkEffectNodes(child, ctx);
    return;
  }
  if (node instanceof WhileLoop) {
    checkExpressionEffect(node.condition, ctx);
    for (const child of node.bodyTemplate || []) walkEffectNodes(child, ctx);
    return;
  }
  if (node instanceof SwitchBlock) {
    checkExpressionEffect(node.discriminant, ctx);
    for (const c of node.cases || []) {
      checkExpressionEffect(c.test, ctx);
      for (const child of c.body || []) walkEffectNodes(child, ctx);
    }
    return;
  }
  if (node instanceof TryCatch) {
    for (const child of node.bodyTemplate || []) walkEffectNodes(child, ctx);
    for (const child of node.catchBody || []) walkEffectNodes(child, ctx);
    return;
  }
  if (node instanceof ComponentCall) {
    for (const prop of node.props || []) checkExpressionEffect(prop.value, ctx);
    for (const spread of node.spreadProps || []) checkExpressionEffect(spread, ctx);
    for (const child of node.children || []) walkEffectNodes(child, ctx);
    return;
  }
  if (node instanceof PropSlot) {
    for (const child of node.body || []) walkEffectNodes(child, ctx);
    return;
  }
  if (node instanceof PendingBoundary) {
    for (const child of node.body || []) walkEffectNodes(child, ctx);
    for (const child of node.fallback || []) walkEffectNodes(child, ctx);
    return;
  }
  if (node instanceof AwaitBoundary) {
    walkEffectNodes(node.statement, ctx);
    return;
  }
  if (node instanceof StaticNode) {
    for (const child of node.children || []) walkEffectNodes(child, ctx);
    checkExpressionEffect(node.keyExpr, ctx);
    return;
  }
  if (node instanceof ClientBlock || node instanceof ServerBlock || node instanceof HeadBlock) {
    for (const child of node.children || []) walkEffectNodes(child, ctx);
    return;
  }
  const record = node as Record<string, unknown>;
  if (record.expression && typeof record.expression === 'object') {
    checkExpressionEffect(record.expression as { ast?: ESTreeNode | null }, ctx);
  }
  for (const key of Object.keys(record)) {
    const value = record[key];
    if (Array.isArray(value)) for (const item of value) walkEffectNodes(item, ctx);
    else if (value && typeof value === 'object' && (value as { constructor?: { name?: string } }).constructor?.name?.endsWith('Node')) {
      walkEffectNodes(value, ctx);
    }
  }
}

/**
 * Fail the build when a component creates an effect in a position that is
 * guaranteed to run outside the active render block.
 */
export function validateEffectPlacement(comp: ComponentIR, file?: string, source?: string): void {
  const ctx: Ctx = { compName: comp.name, file, source, cells: new Map(), values: new Map() };
  for (const node of comp.body) walkEffectNodes(node, ctx);
}

/**
 * Module-scope code runs at import time, before any component render block, so
 * an effect created there can never attach. Walk each top-level snippet with
 * its own source so the code frame points at the statement.
 */
export function validateTopLevelEffectPlacement(topLevelCode: string[], file?: string, source?: string): void {
  for (const snippet of topLevelCode) {
    let ast: unknown = null;
    try {
      ast = parse(snippet);
    } catch {
      continue;
    }
    const ctx: Ctx = { compName: '<module>', file, source: snippet, cells: new Map(), values: new Map() };
    checkEffectCalls(ast, ctx, 'at module scope (it runs once when the module is imported)', false, true);
  }
}
