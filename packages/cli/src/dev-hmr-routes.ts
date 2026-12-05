import { resolve } from 'node:path';
import type { ClientBundleCache, RouteNode } from '@vesk/types';

/**
 * Which route chunks can contain the edited files?
 *
 * HMR used to hand `generateClientBundle` only a file-level `only` filter. That
 * makes the recompile cheap, but the bundler still walks every route and runs
 * an esbuild pass per chunk, so a burst of edits queued one full-app chunk
 * rebuild per file and timed out on large projects. The route-level filter is
 * the missing half: a page edit only needs that page's chunk.
 *
 * Returns:
 * - `string[]` — route `fullPath`s to rebuild (empty means only the shared
 *   chunk needs rebuilding; no route imports the edited file).
 * - `null` — cannot prove the affected set, so the caller must rebuild every
 *   route (the safe fallback).
 *
 * The reverse-dependency walk uses the incremental bundle cache's `.vsk`
 * import graph. If the cache is incomplete (for example after restoring the
 * persistent dev bundle, where only the emitted chunks survive), a non-route
 * edit cannot be traced to its consumers and returns `null`.
 */
export function routePathsForEditedFiles(
  routeTree: RouteNode[],
  appDir: string,
  editedPaths: string[],
  cache?: Pick<ClientBundleCache, 'files'>,
): string[] | null {
  if (editedPaths.length === 0) return [];

  const edited = new Set(editedPaths.map((p) => resolve(p)));
  const routes: Array<{ fullPath: string; roots: string[] }> = [];

  const walk = (nodes: RouteNode[]): void => {
    for (const node of nodes) {
      const roots: string[] = [];
      if (node.page) roots.push(resolve(appDir, node.sourceDir, 'page.vsk'));
      if (node.layout) roots.push(resolve(appDir, node.sourceDir, 'layout.vsk'));
      if (node.error) roots.push(resolve(appDir, node.sourceDir, 'error.vsk'));
      if (node.notFound) roots.push(resolve(appDir, node.sourceDir, 'not-found.vsk'));
      if (node.offline) roots.push(resolve(appDir, node.sourceDir, 'offline.vsk'));
      if (node.network) roots.push(resolve(appDir, node.sourceDir, 'network.vsk'));
      if (node.loading) roots.push(resolve(appDir, node.sourceDir, 'loading.vsk'));
      routes.push({ fullPath: node.fullPath, roots });
      walk(node.children || []);
    }
  };
  walk(routeTree);

  const allRoots = new Set<string>();
  for (const route of routes) for (const root of route.roots) allRoots.add(root);

  const directlyAffected = routes
    .filter((route) => route.roots.some((root) => edited.has(root)))
    .map((route) => route.fullPath);

  const files = cache?.files;
  const graphComplete =
    !!files &&
    files.size > 0 &&
    routes.every((route) => route.roots.every((root) => files.has(root)));

  // A page/layout/error edit is self-identifying: its route is known even when
  // the file cache is cold. Only non-route files need the import graph.
  const nonRootEdits = [...edited].filter((path) => !allRoots.has(path));
  if (directlyAffected.length > 0 && nonRootEdits.length === 0) {
    return [...new Set(directlyAffected)];
  }

  if (!graphComplete) return null;

  const affected = new Set<string>(edited);
  let grew = true;
  while (grew) {
    grew = false;
    for (const [file, entry] of files) {
      if (affected.has(file)) continue;
      if ((entry.imports || []).some((dep) => affected.has(dep))) {
        affected.add(file);
        grew = true;
      }
    }
  }

  const affectedRoutes = routes
    .filter((route) => route.roots.some((root) => affected.has(root)))
    .map((route) => route.fullPath);

  return [...new Set(affectedRoutes)];
}
