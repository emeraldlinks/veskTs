import type { VeskConfig } from '@vesk/compiler/src/types';

export interface DevIntelligencePaths {
  docsPath: string | null;
  openApiJsonPath: string | null;
  openApiYamlPath: string | null;
}

export function intelligenceEnabled(config: VeskConfig | undefined): boolean {
  if (config?.intelligence?.enabled === false) return false;
  const docs = config?.docs;
  if (docs === false) return false;
  if (docs && typeof docs === 'object' && docs.enabled === false) return false;
  return true;
}

export function resolveDevIntelligencePaths(config: VeskConfig | undefined): DevIntelligencePaths {
  if (!intelligenceEnabled(config)) return { docsPath: null, openApiJsonPath: null, openApiYamlPath: null };
  const docs = config?.docs;
  const docsObject = docs && typeof docs === 'object' ? docs : undefined;
  const openapi = docsObject?.openapi === false ? false : docsObject?.openapi;
  return {
    docsPath: docsObject?.dev === false ? null : docsObject?.path ?? '/docs',
    openApiJsonPath: openapi === false ? null : openapi?.jsonPath ?? '/openapi.json',
    openApiYamlPath: openapi === false ? null : openapi?.yamlPath ?? '/openapi.yaml',
  };
}

export function intelligenceUrlRequested(config: VeskConfig | undefined, pathname: string): boolean {
  const paths = resolveDevIntelligencePaths(config);
  const candidates = [paths.docsPath, paths.openApiJsonPath, paths.openApiYamlPath].filter((p): p is string => !!p);
  return candidates.some((p) => {
    const normalized = p.length > 1 && p.endsWith('/') ? p.slice(0, -1) : p;
    return pathname === normalized || pathname.startsWith(`${normalized}/`);
  });
}
