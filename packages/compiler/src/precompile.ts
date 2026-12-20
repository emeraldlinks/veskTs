import { readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { parse } from '@vesk/compiler/src/parser';
import { generateIR, componentUsesAsyncHelpers, markAwaitBoundaries } from '@vesk/compiler/src/ir-generator';
import { setVskHydrate } from '@vesk/compiler/src/server-utils';
import { buildComponentEntries } from '@vesk/compiler/src/server-jsgen';
import { transformTopLevelForActions } from '@vesk/compiler/src/actions';
import { collectVskImportPaths, collectVskReexportPaths } from '@vesk/compiler/src/vsk-imports';
import { inlineMdImportsFrom, guessProjectRoots } from '@vesk/compiler/src/md-inline';
import {
  collectModuleBundle,
  type ModuleCollector,
  type ModuleEntry,
  ModuleRegistry,
} from '@vesk/compiler/src/module-imports';
import type {
  PrecompileFilePlan,
  PrecompileSubFilePlan,
  PrecompiledComponentEntry,
} from '@vesk/compiler/src/precompile-runtime';
import { irToJSON, isPlanRef } from '@vesk/compiler/src/precompile-runtime';

/**
 * Precompiles one `.vsk` file into a `PrecompileFilePlan` at BUILD time.
 *
 * This is the AOT counterpart of `compileFileInternal`: it fully compiles the
 * file — component function sources, top-level statements (`defineAction`
 * ids baked in), module bundle (closures preserved by bundling, not source
 * paths), full IR — so a serverless function can rebuild the exact
 * `CompileFileResult` at load time with `hydratePrecompile`, with no disk
 * access and no `.vsk` source embedded in the deployment.
 */
export function precompileFile(
  source: string,
  sourcePath?: string,
  registry?: ModuleRegistry,
): PrecompileFilePlan {
  const reg = registry ?? new ModuleRegistry();
  if (sourcePath === undefined) return precompileFileInternal(source, sourcePath, new Set(), reg);
  const hit = precompileCache.get(sourcePath);
  // Compare the source, not just the path: the dev server rebuilds in-process
  // and a stale plan would silently ship yesterday's component.
  if (hit !== undefined && hit.source === source) {
    // A plan is only half of the output: it references module keys that live
    // in the caller's registry. A second build in the same process (prod then
    // dev under `e2e-setup`) starts with a fresh registry, so replaying the
    // memoized plan without its modules left `__veskModules` empty and every
    // bare-package import (`vesk-qr`, …) resolved to `undefined`. Keys are
    // path-derived, so registering the same absPaths here is idempotent.
    for (const { absPath, entry } of hit.modules) reg.register(absPath, entry);
    return hit.plan;
  }
  const plan = precompileFileInternal(source, sourcePath, new Set(), reg);
  // Bound it: plans are sizeable on a large app, and a watch session can
  // outlive many builds.
  if (precompileCache.size >= 512) precompileCache.clear();
  precompileCache.set(sourcePath, { source, plan, modules: collectPlanModules(plan, reg) });
  return plan;
}

/**
 * Every module entry a plan (and its nested `.vsk` sub-plans) resolves
 * against, including transitive deps. The shared `__veskModules` registry
 * must contain the whole closure, not just the keys named by `plan.modules`,
 * or `evaluateModule` cannot walk `deps` at hydrate time.
 */
function collectPlanModules(
  plan: PrecompileFilePlan,
  registry: ModuleRegistry,
): Array<{ absPath: string; entry: ModuleEntry }> {
  const out: Array<{ absPath: string; entry: ModuleEntry }> = [];
  const seen = new Set<string>();
  const visitKey = (key: string): void => {
    if (seen.has(key)) return;
    seen.add(key);
    const entry = registry.getModule(key);
    if (!entry || !entry.absPath) return;
    out.push({ absPath: entry.absPath, entry });
    for (const depKey of Object.values(entry.deps)) visitKey(depKey);
  };
  const visitPlan = (p: PrecompileFilePlan): void => {
    for (const mod of p.modules) visitKey(mod.key);
    for (const sub of p.subFiles) {
      const child = sub.plan;
      if (!('__vskPlanRef' in child)) visitPlan(child);
    }
  };
  visitPlan(plan);
  return out;
}

/**
 * Compiled plans, keyed by absolute path.
 *
 * Every generated SSR function precompiles its own page, its layout chain, its
 * error boundary and every shared component it pulls in, so a build compiled
 * the same `layout.vsk` once per route and each shared `components/*.vsk` once
 * per route that used it — 25x the root layout and 28x a shared counter on the
 * 28-route test-app, i.e. work growing as routes x shared files. The plan is a
 * pure function of (source, path) and callers only JSON.stringify it into the
 * generated function, so one compile per file per build is enough.
 */
const precompileCache = new Map<
  string,
  { source: string; plan: PrecompileFilePlan; modules: Array<{ absPath: string; entry: ModuleEntry }> }
>();

/** Drop the plan cache (tests, and any caller that compiles outside a build). */
export function clearPrecompileCache(): void {
  precompileCache.clear();
}

function precompileFileInternal(
  source: string,
  sourcePath: string | undefined,
  seenImportFiles: Set<string>,
  registry: ModuleRegistry,
): PrecompileFilePlan {
  if (sourcePath) {
    const dir = dirname(sourcePath);
    source = inlineMdImportsFrom(source, sourcePath, guessProjectRoots(dir));
  }
  const ast = parse(source, sourcePath ? { filename: sourcePath } : {});
  const ir = generateIR(ast, source, sourcePath);

  // Compile .vsk subFiles FIRST: their component entries carry async-ness,
  // which this file's own detection cannot see (componentUsesAsyncHelpers
  // only walks this file's bodies). A sync page rendering an async component
  // (deferred SSR fetch, `async component`) would otherwise stringify the
  // callee's Promise into the SSR body — the "[object Promise]" failure.
  const subFiles: PrecompileSubFilePlan[] = [];
  if (sourcePath !== undefined) {
    const vskPaths = [
      ...collectVskImportPaths(ir.imports, sourcePath),
      ...collectVskReexportPaths(ir.reexportSources, sourcePath),
    ];
    for (const importPath of vskPaths) {
      if (seenImportFiles.has(importPath)) continue;
      seenImportFiles.add(importPath);
      try {
        const importedSrc = readFileSync(importPath, 'utf-8');
        const subPlan = precompileFileInternal(importedSrc, importPath, seenImportFiles, registry);
        subFiles.push({ importPath, plan: subPlan });
      } catch {
        // skip unresolvable imports — identical to compileFileInternal
      }
    }
  }

  // Mark components that call an async component (imported via subFiles or
  // declared locally) as ssrAwait, transitively: a marked component's entry
  // is async, which can mark ITS callers in the next round.
  const asyncCallees = new Set<string>();
  for (const sub of subFiles) {
    if (isPlanRef(sub.plan)) continue;
    for (const entry of sub.plan.components || []) {
      if (entry.isAsync) asyncCallees.add(entry.name);
    }
  }
  for (const c of ir.components) {
    if (c.isAsync || c.ssrAwait) asyncCallees.add(c.name);
  }
  let marked = true;
  while (marked) {
    marked = false;
    for (const c of ir.components) {
      if (c.isAsync || c.ssrAwait) continue;
      if (componentUsesAsyncHelpers(c.body, asyncCallees)) {
        c.ssrAwait = true;
        asyncCallees.add(c.name);
        markAwaitBoundaries(c.body);
        marked = true;
      }
    }
  }

  // `buildComponentEntries` consults `__vskHydrate` while generating the
  // server component bodies; today's request-time `compileFile` ran under
  // `setVskHydrate(true)`, so the build-time compile must match.
  setVskHydrate(true);
  let components: PrecompiledComponentEntry[] = [];
  try {
    components = buildComponentEntries(ir).map((e) => ({
      name: e.name,
      source: e.source,
      isAsync: e.isAsync,
    }));
  } finally {
    setVskHydrate(false);
  }

  const topLevelCode = transformTopLevelForActions(ir.topLevelCode, 'server');
  const metadataSource = (ir as { metadataSource?: string | null }).metadataSource || null;
  const runtimeImports = ir.imports.slice();

  const collector: ModuleCollector = { modules: [] };
  const bindings =
    sourcePath !== undefined ? collectModuleBundle(ir.imports, dirname(sourcePath), registry, collector) : [];

  return {
    ir: irToJSON(ir),
    runtimeImports,
    components,
    modules: collector.modules,
    bindings,
    topLevelCode,
    subFiles,
    // A static `export const metadata` rides along so a serverless function can
    // serialize the head without the `.vsk` source being present at all.
    ...(metadataSource ? { metadataSource } : {}),
  };
}