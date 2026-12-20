import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import type { CompileFileResult } from '@vesk/compiler/src/types';
import {
  Expression,
  IRRoot,
  ComponentIR,
  StaticNode,
  TextNode,
  DynamicBinding,
  OpaqueDynamicRegion,
  MapRegion,
  ComponentRef,
  ComponentCall,
  SlotNode,
  WhileLoop,
  SwitchCase,
  SwitchBlock,
  TryCatch,
  TrackDecl,
  RuntimeStatement,
  ForLoop,
  ServerBlock,
  ClientBlock,
  HeadBlock,
} from '@vesk/compiler/src/ir';
import { loadRuntimeImports, evalTopLevelCode, getRuntimeModule } from '@vesk/compiler/src/server-utils';
import { applyVskRegistryAliases, vskRegistryAliases } from '@vesk/compiler/src/vsk-imports';
import type { ModuleBindingData, ModuleEntry, ModuleRef } from '@vesk/compiler/src/module-imports';

type ScopedFn = Function & { __veskScope?: Record<string, unknown> };

// ---------------------------------------------------------------------------
// AOT precompile plan shapes.
//
// A plan is the JSON-safe, fully precompiled description of ONE `.vsk` file:
// its compiled-component functional sources, its top-level `defineAction`-
// transformed statements, the module bundle behind its value imports, and
// (for the file a server function renders) its full IR. `.vsk` imports are
// carried as nested `subFiles` plans; hydrate mirrors today's recursive
// `compileFileInternal` merge exactly, keeping per-file scopes intact.
// ---------------------------------------------------------------------------

export interface PrecompiledComponentEntry {
  name: string;
  /** Compiled component body source (`buildComponentMap`-style function code). */
  source: string;
  isAsync: boolean;
}

export type PrecompileBundledModule = ModuleRef;

export type PrecompileBinding = ModuleBindingData;

/** Reference to a plan stored once in the shared `__veskPlans` registry. */
export interface VskPlanRef {
  __vskPlanRef: number;
}

export interface PrecompileSubFilePlan {
  importPath: string;
  plan: PrecompileFilePlan | VskPlanRef;
}

export function isPlanRef(plan: PrecompileFilePlan | VskPlanRef): plan is VskPlanRef {
  return typeof (plan as VskPlanRef).__vskPlanRef === 'number';
}

export interface PrecompileFilePlan {
  /** Class-tagged JSON of this file's IRRoot. `null` on non-rendered sub files. */
  ir: unknown | null;
  /** The file's own import lines (for `loadRuntimeImports`). */
  runtimeImports: string[];
  /** This file's own compiled components. */
  components: PrecompiledComponentEntry[];
  /** The module bundle backing this file's local value imports (keys into the shared __veskModules registry). */
  modules: ModuleRef[];
  /** local name -> bundled module export. */
  bindings: PrecompileBinding[];
  /** Top-level statements, already `defineAction`-transformed for `server`. */
  topLevelCode: string[];
  /** The file's `.vsk` imports, precompiled recursively. */
  subFiles: PrecompileSubFilePlan[];
  /**
   * Source of a static `export const metadata = defineMetadata({...})`.
   *
   * Carried as SOURCE, not as a value, so the plan stays pure JSON (it is
   * embedded in a generated function and can be cached to disk). Evaluation
   * happens in a sealed sandbox with only `defineMetadata` in scope.
   */
  metadataSource?: string;
}

// ---------------------------------------------------------------------------
// IR serialization.
// ---------------------------------------------------------------------------

const IR_CLASSES: Array<[string, unknown]> = [
  ['Expression', Expression.prototype],
  ['IRRoot', IRRoot.prototype],
  ['ComponentIR', ComponentIR.prototype],
  ['StaticNode', StaticNode.prototype],
  ['TextNode', TextNode.prototype],
  ['DynamicBinding', DynamicBinding.prototype],
  ['OpaqueDynamicRegion', OpaqueDynamicRegion.prototype],
  ['MapRegion', MapRegion.prototype],
  ['ComponentRef', ComponentRef.prototype],
  ['ComponentCall', ComponentCall.prototype],
  ['SlotNode', SlotNode.prototype],
  ['WhileLoop', WhileLoop.prototype],
  ['SwitchCase', SwitchCase.prototype],
  ['SwitchBlock', SwitchBlock.prototype],
  ['TryCatch', TryCatch.prototype],
  ['TrackDecl', TrackDecl.prototype],
  ['RuntimeStatement', RuntimeStatement.prototype],
  ['ForLoop', ForLoop.prototype],
  ['ServerBlock', ServerBlock.prototype],
  ['ClientBlock', ClientBlock.prototype],
  ['HeadBlock', HeadBlock.prototype],
];

const CLASS_PROTOS = new Map(IR_CLASSES) as Map<string, unknown>;
const CLASS_BY_CTOR = new Map<unknown, string>();
for (const [name, proto] of IR_CLASSES) {
  const ctor = (proto as { constructor?: unknown }).constructor;
  if (ctor) CLASS_BY_CTOR.set(ctor, name);
}

/**
 * Key holding the file source ONCE at the top of a serialized IR root, and the
 * in-node marker meaning "restore this node's `source` from that key".
 *
 * `Expression.source` / `RuntimeStatement.source` carry the WHOLE `.vsk` file
 * source (it is what `server-head.ts` slices top-level initializers out of).
 * Serializing it on every node duplicated the file hundreds of times per plan
 * — measured at ~80% of a large SSR function's bytes (23 MB of a 29 MB
 * function) — which blew the memory budget of the serverless platform build.
 * The value is identical on every node of a file, so it rides once at the root
 * and is re-applied to the marked nodes on revive.
 */
const FILE_SOURCE_KEY = '__vskFileSource';
const SOURCE_MARKER = true;

interface IrJsonCtx {
  fileSource: string | null;
}

/**
 * Recursively JSON-serializes an IR root. IR class instances are tagged with
 * their class name so `irFromJSON` can revive them with their prototypes;
 * `Set` values (IRRoot.importedNames) are tagged too. ESTree node subtrees
 * (Expression.ast / RuntimeStatement.ast) are plain objects and serialize
 * generically — `start`/`end` and `loc` arrays are plain JSON.
 */
export function irToJSON(value: unknown): unknown {
  const ctx: IrJsonCtx = { fileSource: null };
  const root = irToJSONValue(value, ctx);
  if (ctx.fileSource !== null && root !== null && typeof root === 'object' && !Array.isArray(root)) {
    (root as Record<string, unknown>)[FILE_SOURCE_KEY] = ctx.fileSource;
  }
  return root;
}

function irToJSONValue(value: unknown, ctx: IrJsonCtx): unknown {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    const out: unknown[] = [];
    for (const item of value) out.push(irToJSONValue(item, ctx));
    return out;
  }
  if (value instanceof Set) {
    return { __vskIrType: 'set', items: irToJSONValue([...value], ctx) };
  }
  const clsName = CLASS_BY_CTOR.get(value.constructor);
  const data: Record<string, unknown> = {};
  for (const key of Object.keys(value)) {
    const prop = (value as Record<string, unknown>)[key];
    if (key === 'source' && typeof prop === 'string') {
      if (ctx.fileSource === null) ctx.fileSource = prop;
      data[key] = SOURCE_MARKER;
      continue;
    }
    data[key] = irToJSONValue(prop, ctx);
  }
  if (clsName) return { __vskIrType: 'class', name: clsName, data };
  return data;
}

export function irFromJSON(value: unknown): unknown {
  const src =
    value !== null && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)[FILE_SOURCE_KEY]
      : undefined;
  return irFromJSONValue(value, typeof src === 'string' ? src : null);
}

function irFromJSONValue(value: unknown, fileSource: string | null): unknown {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    const out: unknown[] = [];
    for (const item of value) out.push(irFromJSONValue(item, fileSource));
    return out;
  }
  const asRecord = value as Record<string, unknown>;
  if (typeof asRecord.__vskIrType === 'string') {
    if (asRecord.__vskIrType === 'set') {
      const items = irFromJSONValue(asRecord.items, fileSource) as unknown[];
      return new Set(items);
    }
    if (asRecord.__vskIrType === 'class') {
      const proto = CLASS_PROTOS.get(asRecord.name as string);
      const revived = proto ? Object.create(proto) : {};
      const data = irFromJSONValue(asRecord.data, fileSource) as Record<string, unknown>;
      for (const key of Object.keys(data)) revived[key] = data[key];
      if (fileSource !== null && (revived as Record<string, unknown>).source === SOURCE_MARKER) {
        (revived as Record<string, unknown>).source = fileSource;
      }
      return revived;
    }
  }
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(asRecord)) {
    if (key === FILE_SOURCE_KEY) continue;
    out[key] = irFromJSONValue(asRecord[key], fileSource);
  }
  if (fileSource !== null && out.source === SOURCE_MARKER) out.source = fileSource;
  return out;
}

// ---------------------------------------------------------------------------
// Hydration.
// ---------------------------------------------------------------------------

function hydrateModuleScope(
  scope: Record<string, unknown>,
  plan: PrecompileFilePlan,
  modules: Record<string, ModuleEntry>,
): void {
  if (!plan.modules || plan.modules.length === 0) return;

  const exportsByKey = new Map<string, Record<string, unknown>>();

  const evaluateModule = (key: string): Record<string, unknown> | null => {
    const existing = exportsByKey.get(key);
    if (existing) return existing;
    const entry = modules[key];
    if (!entry) return null;
    const exportsObj: Record<string, unknown> = {};
    exportsByKey.set(key, exportsObj);
    const moduleObj = { exports: exportsObj };
    const requireShim = (spec: string): unknown => {
      const depKey = entry.deps[spec];
      if (depKey) return evaluateModule(depKey) || {};
      // Framework runtime imports resolve to the instance the SSR bundle
      // already loaded. Leaving them to the real loader broke every
      // serverless deployment: `entry.dir` is the BUILD-time absolute path
      // (/vercel/path0/src/_lib), which does not exist at runtime, so
      // `require('@vesk/runtime')` walked a market that was not there.
      if (
        spec === '@vesk/runtime' ||
        spec === '@vesk/reactivity' ||
        spec.startsWith('@vesk/runtime/') ||
        spec.startsWith('@vesk/reactivity/')
      ) {
        const runtime = getRuntimeModule();
        if (runtime) return runtime;
      }
      // Bare specifier, builtin, or node_modules dependency — hand it to the
      // real loader. Anchor at the module's own dir first (dev/local), then at
      // the process cwd, which is the deployment root on serverless hosts.
      let lastErr: unknown;
      for (const anchor of [entry.dir, process.cwd()]) {
        try {
          return createRequire(join(anchor, '__vesk__.js'))(spec);
        } catch (err) {
          lastErr = err;
        }
      }
      throw new Error(
        `Cannot resolve '${spec}' required by ${key} during SSR hydrate: ${(lastErr as Error)?.message}`
      );
    };
    try {
      const body = entry.code ? `'use strict';\n${entry.code}` : "'use strict';";
      const fn = new Function('require', 'module', 'exports', '__dirname', '__filename', body);
      fn(requireShim, moduleObj, moduleObj.exports, entry.dir, join(entry.dir, '__vesk__.js'));
    } catch (err) {
      exportsByKey.delete(key);
      console.warn(
        `[vesk] SSR: failed to evaluate bundled module ${key} (${entry.dir}): ` +
          `${(err as Error)?.message ?? String(err)}`
      );
      return null;
    }
    const finalized =
      moduleObj.exports && moduleObj.exports !== exportsObj
        ? (moduleObj.exports as Record<string, unknown>)
        : exportsObj;
    exportsByKey.set(key, finalized);
    return finalized;
  };

  // Evaluate every bundled module so side-effect imports (`import './x'`)
  // run even when no binding references them. Cycles resolve through the
  // pre-seeded partial exports objects. Dependencies pull themselves in via
  // the require shim, so order across the array does not matter.
  for (const m of plan.modules) {
    if (!exportsByKey.has(m.key)) evaluateModule(m.key);
  }

  for (const binding of plan.bindings) {
    const mod = exportsByKey.get(binding.key);
    if (!mod) continue;
    if (binding.kind === '*') {
      scope[binding.local] = mod;
    } else if (binding.kind === 'default') {
      scope[binding.local] = binding.kind in mod ? mod[binding.kind] : mod;
    } else if (binding.kind in mod) {
      scope[binding.local] = mod[binding.kind];
    }
  }
}

function hydrateFile(
  plan: PrecompileFilePlan,
  seen: Set<string>,
  modules: Record<string, ModuleEntry>,
  plans?: Record<number, PrecompileFilePlan>,
): CompileFileResult {
  const ir = plan.ir ? (irFromJSON(plan.ir) as IRRoot) : new IRRoot([], [], new Set(), null, null, []);
  const __vesk = loadRuntimeImports(plan.runtimeImports || []);
  hydrateModuleScope(__vesk, plan, modules);
  evalTopLevelCode(plan.topLevelCode || [], __vesk);

  const componentMap = new Map<string, Function>();
  for (const entry of plan.components || []) {
    let fn: Function;
    if (entry.isAsync) {
      fn = new Function('props', '__registry', '__vesk', `return (async () => {\n${entry.source}\n})()`);
    } else {
      fn = new Function('props', '__registry', '__vesk', entry.source);
    }
    (fn as ScopedFn).__veskScope = __vesk;
    componentMap.set(entry.name, fn);
  }

  for (const sub of plan.subFiles || []) {
    if (seen.has(sub.importPath)) continue;
    const subPlan = isPlanRef(sub.plan) ? plans?.[sub.plan.__vskPlanRef] : sub.plan;
    if (!subPlan) continue;
    seen.add(sub.importPath);
    const subResult = hydrateFile(subPlan, seen, modules, plans);
    for (const [name, fn] of subResult.componentMap) {
      if (!componentMap.has(name)) componentMap.set(name, fn);
    }
    for (const key of Object.keys(subResult.__vesk)) {
      if (key in __vesk) continue;
      __vesk[key] = subResult.__vesk[key];
    }
  }

  // `export { A as B }` / `import { A as B } from './x.vsk'` are registry
  // aliases, not emitted JS — register them once every sub-file has merged in.
  applyVskRegistryAliases(componentMap, vskRegistryAliases(plan.runtimeImports || [], ir.exportAliases));

  return { ir, componentMap, __vesk };
}

/**
 * Rebuilds a `CompileFileResult` (ir + componentMap + __vesk) from a
 * `precompile.ts` plan at SSR function load time. No source, no disk, no
 * syntax analysis — the plan is fully compiled at build time.
 */
export function hydratePrecompile(
  plan: PrecompileFilePlan,
  modules: Record<string, ModuleEntry>,
  plans?: Record<number, PrecompileFilePlan>,
): CompileFileResult {
  return hydrateFile(plan, new Set(), modules, plans);
}