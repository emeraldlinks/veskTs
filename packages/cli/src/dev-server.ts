import { readFileSync, watch, statSync, existsSync, readdirSync } from 'node:fs';
import { resolve, join, dirname, relative } from 'node:path';
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Worker } from 'node:worker_threads';
import { WebSocketServer } from 'ws';
import type { Server } from 'node:http';
import { stripCodeTypes } from '@vesk/compiler/src/strip-ts';
import { parse } from '@vesk/compiler/src/parser';
import { renderPage, renderFullPage, renderPageStream, buildDataScripts, securityHeaders, corsHeaders, corsPreflight, createRateLimiter, applyTrustProxy, prettifyHtml, resolveComponentName, getClientProtocol, randomToken, DEFAULT_MAX_BODY_BYTES, applyHeadInjects, applyHtmlPlugins, compileFile, resetVskState } from '@vesk/compiler/src/server-codegen';
import { withSsrStore, withSsrStoreOf, createSsrStore, resetSsrToken, dropSsrSlot, ssrSink } from '@vesk/compiler/src/ssr-store';
import { compileClient, compileClientBoth } from '@vesk/compiler/src/client-codegen';
import { scanRoutes, matchUrl, collectSources, scanComponents } from '@vesk/compiler/src/router';
import { scanApiRoutes, matchApiUrl, buildWebRequest, executeApiRoute } from '@vesk/compiler/src/api-routes';
import { parseCookies } from '@vesk/compiler/src/server-cookies';
import type { GeneratedDocsAsset, MiddlewareCookies, VeskConfig } from '@vesk/compiler/src/types';
import { collectMiddlewareChain, executeMiddlewareChain } from '@vesk/compiler/src/middleware';
import { VeskResponse, toHeadersMap } from '@vesk/runtime/src/request';

// Compiler middleware helpers resolve the response class through this global so
// cookie/header helpers work for dev-compiled chains without importing runtime.
(globalThis as Record<string, unknown>).VeskResponse = VeskResponse;
import { collectEventsFile, loadEvents, runEventHandlers } from '@vesk/compiler/src/events';
import { inlineMdContentAttrs, guessProjectRoots } from '@vesk/compiler/src/md-inline';
import { generateClientBundle, buildTreeShakenRuntime, runtimeExportNames, buildHmrEvalSnippet, buildChunkName, SHARED_CHUNK_NAME } from '@vesk/adapter/src/client-bundle';
import { resolveWithin, isAllowedWsUpgrade, installMdReadHook, networkIPv4Addresses } from '@vesk/adapter/src/paths';
import { isEnvWatchFile, loadEnvFiles } from '@vesk/adapter/src/env-files';
import { mimeFor } from '@vesk/adapter/src/platform-output';
import { createDevApiRouter } from '@vesk/adapter/src/dev-api';
import {
  buildSsrDataScript,
  deliverMiddlewareResponse,
  deliverResponse,
  errorStatus as errorStatusCode,
  readBody,
  readBodyJson,
  type SsrDataPayload,
} from '@vesk/adapter/src/server-core';
import type { DevPanelResponse, DiagnosticFinding } from '@vesk/adapter/src/dev-api';
import type { DevHmrState } from '@vesk/adapter/src/dev-server';
import { produceDiagnostics } from './dev-diagnostics';
import { collectFreshChunks, computeDevCacheKeys, DEV_CACHE_VERSION, hydrateBundleCache, readDevBundleCache as readDevCacheFile, writeDevBundleCache as writeDevCacheFile, type DevBundleCacheData } from './dev-cache';
import { clearVeskCaches } from './cache-clear';
import { intelligenceEnabled, intelligenceUrlRequested, resolveDevIntelligencePaths } from './dev-intelligence';
import { routePathsForEditedFiles } from './dev-hmr-routes';
import { generateTailwindDocs, renderTailwindViewerHtml } from './dev-tailwind-docs';
// @vesk/agentic — optional AI plugin; gated by active state if installed
import { createAgentRouter } from '@vesk/agentic/src/dev-api';
import { CheckpointManager } from '@vesk/agentic/src/checkpoints';
import { AgentCapabilityTable } from '@vesk/agentic/src/permissions';
import { openAiProvider } from '@vesk/agentic/src/providers/openai';
import { anthropicProvider } from '@vesk/agentic/src/providers/anthropic';
import { Agent } from '@vesk/agentic/src/loop';
import { getApiKey, loadAgenticConfig, SUPPORTED_PROVIDERS } from '@vesk/agentic/src/config';
import { createVeskTools } from '@vesk/agentic/src/tools/vesk';
import { createWebTools } from '@vesk/agentic/src/tools/web';
import { createBrowserTools } from '@vesk/agentic/src/tools/browser';
import type { ChunkEntry, ClientBundleCache } from '@vesk/adapter/src/types';
import type { RouteNode, VeskPlugin, VeskEventHandlers, ServerEventContext, CompileFileResult } from '@vesk/compiler/src/types';
import { getPluginRecords, filterActivePlugins } from '@vesk/adapter/src/plugins';
import { renderDefaultNotFoundPage } from '@vesk/adapter/src/default-pages';
import { resolveBoundaryFileForUrl } from '@vesk/adapter/src/ssr-function';
import { resolveCssUrls, hasUserCss, isTailwindPlugin } from '@vesk/adapter/src/css';
import { buildErrorPayload } from '@vesk/adapter/src/hmr';
import { resolveClientErrorReport, resolveRuntimeErrorPayload, renderDevErrorPage, formatErrorLocation } from '@vesk/adapter/src/ssr-error';
import type { ClientErrorReport, RuntimeErrorContext } from '@vesk/adapter/src/ssr-error';
import { buildCodeframe } from '@vesk/adapter/src/error-codeframe';
import type { HmrErrorPayload } from '@vesk/adapter/src/hmr';
import { ensurePackagesBuilt } from './build-packages';
import { handleActionRequest } from './action-handler';

// Shared @vesk/agentic checkpoint manager — module singleton so history persists across requests
const agenticCheckpointManager = new CheckpointManager();

export interface BuildDevErrorInput {
  err: unknown;
  errorMessage: string;
  filename: string;
  fullPath: string;
  appDir: string;
  fileExists: boolean;
}

// Canonical HMR error payload for the CLI dev server — same wire contract the
// adapter's HMR server broadcasts: a structured codeframe (5 lines above /
// error line / 5 lines below, isError highlight + caret column),
// tips/suggestions/nextSteps, and the file + line/column header. Compiler
// VeskErrors contribute their richer suggestions/next-steps/tip; foreign
// shapes (esbuild, etc.) fall back to a keyword-scan of the message for a
// location and rebuild the codeframe from disk.
export function buildDevErrorPayload(input: BuildDevErrorInput): HmrErrorPayload {
  const { err, errorMessage, filename, fullPath, appDir, fileExists } = input;
  const payload = buildErrorPayload(err ?? new Error(errorMessage), filename, { appDir });

  const errDetails = err && typeof err === 'object' ? (err as Record<string, unknown>) : undefined;
  if (errDetails?.name === 'VeskError') {
    if (Array.isArray(errDetails.suggestions) && (errDetails.suggestions as string[]).length) {
      payload.suggestions = errDetails.suggestions as string[];
    }
    if (Array.isArray(errDetails.nextSteps) && (errDetails.nextSteps as string[]).length) {
      payload.nextSteps = errDetails.nextSteps as string[];
    }
    if (typeof errDetails.tip === 'string' && errDetails.tip) {
      payload.tips = [errDetails.tip, ...(payload.tips || [])];
    }
  }

function findLabeledNumber(message: string, labels: string[]): number | null {
  const lower = message.toLowerCase();
  for (const label of labels) {
    let idx = lower.indexOf(label);
    while (idx !== -1) {
      let i = idx + label.length;
      while (i < message.length && (message[i] === ' ' || message[i] === '\t')) i++;
      const start = i;
      while (i < message.length && message[i] >= '0' && message[i] <= '9') i++;
      if (i > start) {
        const n = parseInt(message.slice(start, i), 10);
        if (Number.isFinite(n)) return n;
      }
      idx = lower.indexOf(label, idx + 1);
    }
  }
  return null;
}

function errorLocationFromMessage(message: string): { line: number; column: number } | null {
  const line = findLabeledNumber(message, ['line']);
  const column = findLabeledNumber(message, ['column', 'col']);
  if (line === null) return null;
  return { line, column: column ?? 1 };
}

  // Fallback for error shapes without a recoverable location: scan the message
  // for line/column and rebuild the codeframe from the on-disk source.
  if (payload.line === null && payload.column === null) {
    const loc = errorLocationFromMessage(errorMessage);
    if (loc) {
      payload.line = loc.line;
      payload.column = loc.column;
      if (fileExists && payload.line > 0) {
        try {
          const src = readFileSync(fullPath, 'utf-8');
          const cf = buildCodeframe(src, payload.line, payload.column);
          if (cf) {
            cf.file = payload.file || filename;
            payload.codeframe = cf;
          }
        } catch {
          // no codeframe available
        }
      }
    }
  }

  if (!payload.message) payload.message = errorMessage || 'Unknown error';
  return payload;
}

export interface DevErrorReportContext {
  projectDir: string;
  appDir: string;
  routeTree: RouteNode[];
}

/**
 * Resolve a client-side runtime failure (`{ message, stack }` from the
 * dev overlay's `reportRuntimeErrors`, carrying compiled-bundle coordinates)
 * to the canonical HMR error payload (`.vsk` file + line/column + codeframe +
 * tips). Pure except for guarded source reads — backs `POST
 * /__vesk/error-resolve` and is unit-testable with a temp project dir.
 */
export function resolveDevErrorReport(report: unknown, ctx: DevErrorReportContext): HmrErrorPayload {
  let componentMap: Map<string, string> | undefined;
  let routeSources: Map<string, string> | undefined;
  try {
    componentMap = scanComponents(resolve(ctx.projectDir, 'components'));
  } catch {
    componentMap = undefined;
  }
  try {
    routeSources = new Map<string, string>();
    for (const [name, rel] of collectSources(ctx.routeTree || [])) {
      routeSources.set(name, resolve(ctx.appDir, rel));
    }
  } catch {
    routeSources = undefined;
  }
  try {
    return resolveClientErrorReport((report || {}) as ClientErrorReport, {
      appDir: ctx.appDir,
      projectDir: ctx.projectDir,
      componentMap,
      routeSources,
    });
  } catch {
    const rec = (report || {}) as Record<string, unknown>;
    const out: HmrErrorPayload = {
      file: '',
      line: null,
      column: null,
      message: typeof rec.message === 'string' && rec.message ? rec.message : 'Unknown error',
    };
    if (typeof rec.stack === 'string') out.stack = rec.stack;
    return out;
  }
}

/**
 * Resolver context for an SSR render failure on a matched route: the route's
 * own `.vsk` files (page, layouts, error pages — deepest node first) plus the
 * app-wide shared-component and route-source maps, so `X is not defined`
 * resolves to the exact use site.
 */
export function devErrorContextForMatch(
  match: { nodes?: Array<{ sourceDir?: string }> } | null,
  appDir: string,
  projectDir: string,
  routeTree: RouteNode[],
): RuntimeErrorContext {
  const routeFiles: string[] = [];
  try {
    const nodes = Array.isArray(match?.nodes) ? [...(match as { nodes: Array<{ sourceDir?: string }> }).nodes].reverse() : [];
    for (const kind of ['page.vsk', 'layout.vsk', 'error.vsk']) {
      for (const node of nodes) {
        if (!node || typeof node.sourceDir !== 'string') continue;
        const p = resolve(appDir, node.sourceDir, kind);
        try {
          if (existsSync(p) && !routeFiles.includes(p)) routeFiles.push(p);
        } catch {
          /* ignore unreadable entries */
        }
      }
    }
  } catch {
    /* route files are best-effort */
  }
  let componentMap: Map<string, string> | undefined;
  let routeSources: Map<string, string> | undefined;
  try {
    componentMap = scanComponents(resolve(projectDir, 'components'));
  } catch {
    componentMap = undefined;
  }
  try {
    routeSources = new Map<string, string>();
    for (const [name, rel] of collectSources(routeTree || [])) {
      routeSources.set(name, resolve(appDir, rel));
    }
  } catch {
    routeSources = undefined;
  }
  return { appDir, projectDir, routeFiles, componentMap, routeSources };
}

export function resolveRuntimeDir(projectDir: string): string | null {
  const candidates = [
    // Runtime shipped next to the running CLI. In a monorepo checkout that is
    // `packages/runtime/dist` (the same build the compiler imports); for an
    // installed CLI it is `node_modules/@vesk/runtime`. This wins over the
    // app's own copy so the served runtime always matches the CLI that
    // compiled the page — a pinned app tarball must not shadow new exports.
    resolve(import.meta.dirname ?? '.', '..', '..', 'runtime', 'dist'),
    // installed app layout (fallback when the CLI is installed without a
    // sibling runtime, e.g. a global npm install with a separate app)
    resolve(projectDir, 'node_modules', '@vesk', 'runtime'),
  ];
  for (const dir of candidates) {
    if (existsSync(join(dir, 'ripple-runtime.js'))) return dir;
    const distDir = join(dir, 'dist');
    if (existsSync(join(distDir, 'ripple-runtime.js'))) return distDir;
  }
  return null;
}

const LOG = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  cyan: '\x1b[36m',
  blue: '\x1b[34m',
  yellow: '\x1b[33m',
  red: '\x1b[31m',
  gray: '\x1b[90m',
  dim: '\x1b[2m',
  method(m: string) {
    const colors: Record<string, string> = { GET: '\x1b[32m', POST: '\x1b[34m', PUT: '\x1b[33m', PATCH: '\x1b[33m', DELETE: '\x1b[31m', HEAD: '\x1b[90m', OPTIONS: '\x1b[36m' };
    return (colors[m] || '\x1b[37m') + m + '\x1b[0m';
  },
  status(s: number) {
    if (s < 300) return '\x1b[32m' + s + '\x1b[0m';
    if (s < 400) return '\x1b[36m' + s + '\x1b[0m';
    if (s < 500) return '\x1b[33m' + s + '\x1b[0m';
    return '\x1b[31m' + s + '\x1b[0m';
  },
  info(...args: unknown[]) { console.log('\x1b[2mvesk:\x1b[0m', ...args); },
  ok(...args: unknown[]) { console.log('\x1b[32mvesk:\x1b[0m', ...args); },
  warn(...args: unknown[]) { console.log('\x1b[33mvesk:\x1b[0m', ...args); },
  err(...args: unknown[]) { console.log('\x1b[31mvesk:\x1b[0m', ...args); },
  request(method: string, pathname: string, status: number, ms?: number) {
    const m = LOG.method(method);
    const s = LOG.status(status);
    const t = ms !== undefined ? ` \x1b[2m${ms}ms\x1b[0m` : '';
    console.log(`  ${m} ${pathname} ${s}${t}`);
  },
};

/**
 * Dev scripts injected before `</body>` in every served dev page shape
 * (layout, minimal, not-found, error). Parts are exact and order-sensitive:
 * the timeout flag must precede the client bundle (which reads it at boot),
 * and the client bundle mounts/runs before the HMR client attaches listeners.
 *
 * The raised chunk timeout covers route chunks still compiling on first
 * request: the dev server HOLDS the chunk response until the build finishes
 * (see the /_vesk/static handler), so the browser never sees a bodiless 404
 * and the only cost is a longer in-flight request. Without this script the
 * router falls back to its 10s production timeout and a cold chunk compile
 * (especially on a large app) rejects with "Timed out loading chunk".
 */
export const DEV_SCRIPTS =
  '\t<script src="/_vesk/dev-config.js"></script>\n\t<script type="module" src="/_vesk/client.js"></script>\n\t<script type="module" src="/_vesk/hmr.js"></script>';

/** Inject the dev scripts at the first `</body>`. No-op when absent. */
export function injectDevScripts(html: string): string {
  if (!html.includes('</body>')) return html;
  return html.replace('</body>', DEV_SCRIPTS + '\n</body>');
}

/**
 * DevTools panel HTTP handler — delegates every `/__vesk/*` request to the
 * shared adapter `createDevApiRouter` and writes the resulting response.
 * Pure-ish (no socket/listener): callers pass a URL + body reader.
 */
export async function routeDevPanel(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  deps: {
    projectDir: string;
    veskDir: string;
    appDir?: string;
    configNames: () => string[];
    getHmrState: () => Record<string, unknown>;
    maxBodyBytes?: number;
    rebuild?: () => Promise<{ ok: boolean; error?: string; ms?: number }>;
    getDiagnostics?: () => { severity: 'error' | 'warning' | 'info'; code: string; message: string }[];
  },
): Promise<void> {
  if (!url.pathname.startsWith('/__vesk/')) return;

  const maxBodyBytes = deps.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES;
  let body: unknown;
  try {
    body = await readBodyJson(req, maxBodyBytes);
  } catch (e) {
    if (errorStatusCode(e) === 413) {
      res.writeHead(413, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: `Request body exceeds limit (${maxBodyBytes} bytes)` }));
      return;
    }
    throw e;
  }

  const veskDir = deps.veskDir;
  const appDir = deps.appDir || resolve(deps.projectDir, 'app');
  const configPluginNames = deps.configNames();
  // ── @vesk/agentic — chain createAgentRouter BEFORE createDevApiRouter ─────
  // Uses CheckpointManager + AgentCapabilityTable + Provider via
  // openAiProvider/anthropicProvider; API keys per-provider from .env.local
  // VK_{PROVIDER}_KEY.
  // Gate: expose /__vesk/agent/* when @vesk/agentic is installed+active OR any
  // provider key (VK_*_KEY) is configured in .env.local.
  try {
    const records = getPluginRecords(appDir, veskDir, configPluginNames);
    const rec = records.find((r) => r.name === '@vesk/agentic' || r.package === '@vesk/agentic');
    const hasProviderKey = SUPPORTED_PROVIDERS.some((p) => !!getApiKey(deps.projectDir, p));
    // Gate: plugin active OR any provider key present
    const isAgenticActive = (!!rec && rec.active) || hasProviderKey;
    if (isAgenticActive) {
      const getPermissions = (): AgentCapabilityTable => {
        const rawMode = (process.env.VESK_AGENTIC_MODE as string) || 'explore';
        const valid = ['explore', 'debug', 'agent'];
        const mode = (valid.includes(rawMode) ? rawMode : 'explore') as 'explore' | 'debug' | 'agent';
        return new AgentCapabilityTable(mode);
      };
      const runAgent = async (prompt: string, mode: string, providerConfig: unknown): Promise<import('@vesk/agentic/src/loop').AgentResult> => {
        const { provider, providerName } = await buildAgenticProvider(deps.projectDir, (providerConfig ?? {}) as Record<string, unknown>);
        const veskTools = createVeskTools({ projectDir: deps.projectDir, appDir, veskDir });
        const webTools = createWebTools();
        const browserTools = createBrowserTools();
        const allTools = [...veskTools, ...webTools, ...browserTools];
        // Filter by permissions table for the requested mode (server-enforced)
        const modeTable = new (await import('@vesk/agentic/src/permissions')).AgentCapabilityTable(providerName === 'opencode' || providerName === 'opencode-go' ? 'agent' : (mode as 'explore' | 'debug' | 'agent') || 'explore');
        const filtered = allTools.filter(t => {
          // web and browser are read-only, allow for explore+
          if (t.name.startsWith('web.') || t.name.startsWith('browser.')) return modeTable.allows('readFiles');
          return true;
        });
        const budget = resolveAgenticStepBudget(deps.projectDir, (providerConfig ?? {}) as Record<string, unknown>);
        const agent = new Agent({ provider, tools: filtered, maxSteps: budget.maxSteps, autoExtend: budget.autoExtend, hardMaxSteps: budget.hardMaxSteps });
        return agent.run(prompt);
      };
      const runAgentStream = async function* (prompt: string, mode: string, providerConfig: unknown): AsyncGenerator<import('@vesk/agentic/src/loop').AgentStreamEvent> {
        const { provider, providerName } = await buildAgenticProvider(deps.projectDir, (providerConfig ?? {}) as Record<string, unknown>);
        const veskTools = createVeskTools({ projectDir: deps.projectDir, appDir, veskDir });
        const webTools = createWebTools();
        const browserTools = createBrowserTools();
        const allTools = [...veskTools, ...webTools, ...browserTools];
        const modeTable = new (await import('@vesk/agentic/src/permissions')).AgentCapabilityTable(providerName === 'opencode' || providerName === 'opencode-go' ? 'agent' : (mode as 'explore' | 'debug' | 'agent') || 'explore');
        const filtered = allTools.filter(t => {
          if (t.name.startsWith('web.') || t.name.startsWith('browser.')) return modeTable.allows('readFiles');
          return true;
        });
        const budget = resolveAgenticStepBudget(deps.projectDir, (providerConfig ?? {}) as Record<string, unknown>);
        const agent = new Agent({ provider, tools: filtered, maxSteps: budget.maxSteps, autoExtend: budget.autoExtend, hardMaxSteps: budget.hardMaxSteps });
        yield* agent.runStream(prompt);
      };
      const agentRouter = createAgentRouter({
        projectDir: deps.projectDir,
        appDir,
        veskDir,
        getPermissions: getPermissions as unknown as () => import('@vesk/agentic/src/permissions').AgentCapabilityTable,
        runAgent: runAgent as unknown as (prompt: string, mode: import('@vesk/agentic/src/permissions').AgentMode, providerConfig?: unknown) => Promise<import('@vesk/agentic/src/loop').AgentResult>,
        runAgentStream: runAgentStream as unknown as (prompt: string, mode: import('@vesk/agentic/src/permissions').AgentMode, providerConfig?: unknown) => AsyncIterable<import('@vesk/agentic/src/loop').AgentStreamEvent>,
        listCheckpoints: () => agenticCheckpointManager.listNewestFirst(),
        rollback: (id: string) => agenticCheckpointManager.get(id) ?? null,
        createCheckpoint: (...args: unknown[]) => {
          const first = args[0] as Record<string, unknown> | string | undefined;
          if (first && typeof first === 'object' && ('label' in first || 'message' in first)) {
            return agenticCheckpointManager.create(first as unknown as import('@vesk/agentic/src/checkpoints').CreateCheckpointOptions);
          }
          const msg = typeof first === 'string' ? first : 'checkpoint';
          return agenticCheckpointManager.create({ label: msg, message: msg });
        },
      });
      const agentRes = await agentRouter.route(req.method || 'GET', url.pathname, body, url.search);
      if (agentRes) {
        writeDevPanelResponse(res, agentRes);
        return;
      }
    }
  } catch {
    // agentic wiring is best-effort; fall through to core dev API
  }
  const router = createDevApiRouter({
    appDir,
    veskDir,
    configPluginNames,
    projectDir: deps.projectDir,
    getHmrState: deps.getHmrState as unknown as () => DevHmrState,
    rebuild: deps.rebuild,
    getDiagnostics: deps.getDiagnostics,
  });

  const response = await router.route(req.method || 'GET', url.pathname, body, url.search);
  if (!response) return;
  writeDevPanelResponse(res, response);
}

function defaultAgenticModel(_providerName: string): string {
  return '';
}

/** Build the agentic provider from a request providerConfig (request wins),
    falling back to the project's agentic config file. Shared by run + stream. */
async function buildAgenticProvider(projectDir: string, providerConfig: Record<string, unknown> | null | undefined): Promise<{ provider: import('@vesk/agentic/src/loop').Provider; providerName: string }> {
  const cfg = (providerConfig || {}) as Record<string, unknown>;
  const providerName = String((cfg.provider as string) || loadAgenticConfig(projectDir).provider || 'openai');
  const apiKey = (cfg.apiKey as string) || getApiKey(projectDir, providerName) || '';
  const model = (cfg.model as string) || (loadAgenticConfig(projectDir).model as string) || defaultAgenticModel(providerName);
  if (!model) {
    throw new Error('no model configured — open Settings → Agentic and pick a model');
  }
  const baseUrl = (cfg.baseUrl as string) || (loadAgenticConfig(projectDir).baseUrl as string) || undefined;
  const maxTokens = typeof cfg.maxTokens === 'number' ? (cfg.maxTokens as number) : undefined;
  let provider: import('@vesk/agentic/src/loop').Provider;
  if (providerName === 'anthropic') provider = anthropicProvider({ apiKey, model, baseUrl, maxTokens });
  else if (providerName === 'google') { const { googleProvider } = await import('@vesk/agentic/src/providers/google'); provider = googleProvider({ apiKey, model, baseUrl }); }
  else if (providerName === 'ollama') { const { ollamaProvider } = await import('@vesk/agentic/src/providers/ollama'); provider = ollamaProvider({ model, baseUrl }); }
  else if (providerName === 'opencode') provider = openAiProvider({ apiKey, model, baseUrl: baseUrl || 'https://opencode.ai/zen/v1' });
  else if (providerName === 'opencode-go') provider = openAiProvider({ apiKey, model, baseUrl: baseUrl || 'https://opencode.ai/zen/go/v1' });
  else if (providerName === 'openrouter') provider = openAiProvider({ apiKey, model, baseUrl: baseUrl || 'https://openrouter.ai/api/v1' });
  else if (providerName === 'loopers') provider = openAiProvider({ apiKey, model, baseUrl: baseUrl || 'http://localhost:8080' });
  else provider = openAiProvider({ apiKey, model, baseUrl });
  return { provider, providerName };
}

/** Step budget for an agent run. Request `maxSteps` wins; then the project's
    agentic config; else 25. Auto-extension is on so multi-step tasks aren't cut
    off before the model reaches a final answer, with a 200-step hard ceiling. */
function resolveAgenticStepBudget(projectDir: string, providerConfig: Record<string, unknown> | null | undefined): { maxSteps: number; autoExtend: boolean; hardMaxSteps: number } {
  const cfg = (providerConfig || {}) as Record<string, unknown>;
  const fileCfg = loadAgenticConfig(projectDir);
  const requestVal = typeof cfg.maxSteps === 'number' && Number.isFinite(cfg.maxSteps as number) ? (cfg.maxSteps as number) : NaN;
  const fileVal = typeof fileCfg.maxSteps === 'number' && fileCfg.maxSteps > 0 ? fileCfg.maxSteps : NaN;
  const maxSteps = Number.isFinite(requestVal) ? Math.max(1, Math.floor(requestVal)) : Number.isFinite(fileVal) ? Math.floor(fileVal) : 25;
  return { maxSteps, autoExtend: true, hardMaxSteps: 200 };
}

function writeDevPanelResponse(res: ServerResponse, response: DevPanelResponse): void {
  const headers: Record<string, string | number> = { ...response.headers };
  if (response.stream) {
    // Streaming response (e.g. SSE agent progress): no Content-Length, pipe the
    // already-framed chunks through until the generator finishes.
    res.writeHead(response.status, headers);
    res.flushHeaders?.();
    void (async () => {
      try {
        for await (const chunk of response.stream!) {
          if (!res.writableEnded) res.write(chunk);
        }
      } catch {
        /* stream aborted — nothing to relay */
      } finally {
        if (!res.writableEnded) res.end();
      }
    })();
    return;
  }
  if (response.encoding === 'base64') {
    res.writeHead(response.status, { ...headers, 'Content-Length': Buffer.byteLength(response.body, 'base64') });
    res.end(Buffer.from(response.body, 'base64'));
  } else {
    res.writeHead(response.status, { ...headers, 'Content-Length': Buffer.byteLength(response.body) });
    res.end(response.body);
  }
}

const ssrDataStore = new Map<string, SsrDataPayload>();

// HMR settle window: small enough to feel instant, large enough to coalesce
// editor multi-write bursts (write + chmod, atomic-save renames).
const HMR_DEBOUNCE_MS = 12;

// Routers whose file name (not content) defines the route tree. A content-only
// edit of any other `.vsk`/`.md` never changes routing, so the dev watcher can
// skip the full disk rescan and hot-swap straight from the edited file.
export const ROUTE_STRUCTURAL_VSK = new Set([
  'page.vsk', 'layout.vsk', 'loading.vsk', 'error.vsk', 'not-found.vsk', 'offline.vsk', 'network.vsk',
]);

// The watch root is the project dir, so the dev server covers the WHOLE
// project — every `.ts`/`.js`/`.vsk`/`.md`/`.css` file anywhere in it, not
// just `app/`. Excluded are `node_modules`, VCS internals and generated
// output. Generated output matters as much as node_modules: a `.js` file in
// `dist/` classifies as `script`, so a `vesk build` running alongside
// `vesk dev` would write `dist/server.js`, the watcher would see it, and each
// write would kick off another full rebuild.
const HMR_SKIP_DIRS = new Set([
  'node_modules', '.vesk', '.vesk-build-php', 'dist-php', 'dist-static', 'tarballs', '.git',
  'dist', 'build', 'coverage', 'out', '.next', '.nuxt', '.output',
  '.svelte-kit', '.turbo', '.cache', '.vercel', '.netlify',
]);
// First-segment matching only catches these at the project root. A nested
// `packages/foo/dist/index.js` is the same hazard, so the directory names are
// also matched as path segments.
const HMR_SKIP_MARKERS = [
  'node_modules/', '.vesk/', '.vesk-build-php/', 'dist-php/', 'dist-static/',
  'tmp-vesk-chunk-', 'tmp-vesk-shared-', 'tmp-vesk-mono-',
  '/dist/', '/build/', '/coverage/', '/out/', '/.next/', '/.nuxt/', '/.output/',
  '/.svelte-kit/', '/.turbo/', '/.cache/', '/.vercel/', '/.netlify/',
];
const HMR_SCRIPT_EXTS = ['.mts', '.ts', '.tsx', '.mjs', '.js', '.cjs'];
const HMR_CONFIG_NAMES = new Set([
  'vesk.config.ts', 'vesk.config.js', 'vesk.config.mjs', 'vesk.config.mts',
  'postcss.config.js', 'postcss.config.ts', 'tailwind.config.js', 'tailwind.config.ts',
  'tsconfig.json', 'package.json',
]);

export type HmrWatchKind = 'vsk' | 'css' | 'script' | 'events' | 'config' | 'env' | 'ignored';

/**
 * Classifies a watch-relative path into the HMR pipeline it belongs to. The
 * dev watcher serves every `.ts`/`.js`/`.vsk`/`.css`/config file in a vesk
 * project regardless of location — only `node_modules`, build outputs and VCS
 * internals are excluded.
 */
/**
 * Normalizes a watch-relative path to forward slashes. Node's recursive
 * `fs.watch` reports Windows paths with backslashes
 * (`node_modules\@vesk\runtime\dist\.runtime-tree-entry.mjs`), which would
 * slip past every `split('/')` / `includes('node_modules/')` check below and
 * be classified as a watched source file — the runtime tree-shake writes that
 * entry on each build, so the rebuild retriggered itself forever.
 */
function normalizeWatchPath(relPath: string): string {
  return relPath.includes('\\') ? relPath.split('\\').join('/') : relPath;
}

export function classifyHmrWatchPath(relPathRaw: string): HmrWatchKind {
  const relPath = normalizeWatchPath(relPathRaw);
  const first = relPath.split('/')[0];
  if (HMR_SKIP_DIRS.has(first) || HMR_SKIP_MARKERS.some((m) => relPath.includes(m))) return 'ignored';
  if (isEnvWatchFile(relPath)) return 'env';
  const name = relPath.slice(relPath.lastIndexOf('/') + 1);
  if (relPath.endsWith('.vsk') || relPath.endsWith('.md') || relPath.endsWith('.markdown')) return 'vsk';
  if (relPath.endsWith('.css')) return 'css';
  if (name === '_events.ts' || name === '_events.js') return 'events';
  if (HMR_CONFIG_NAMES.has(name)) return 'config';
  if (HMR_SCRIPT_EXTS.some((ext) => relPath.endsWith(ext))) return 'script';
  return 'ignored';
}

/**
 * Decides whether a watched change forces the full route-tree disk rescan.
 * Creates/deletes (rename) can restructure routes anywhere; content-only
 * edits can only restructure routes when the file name itself is a route
 * marker (page/layout/loading/error/not-found/offline/network.vsk).
 */
export function shouldRescanRoutes(relPathRaw: string, eventType: string): boolean {
  if (eventType === 'rename') return true;
  const relPath = normalizeWatchPath(relPathRaw);
  const name = relPath.slice(relPath.lastIndexOf('/') + 1);
  return relPath.endsWith('.vsk') && ROUTE_STRUCTURAL_VSK.has(name);
}

function storeDataScript(payload: SsrDataPayload): string | null {
  if (!payload.props && !payload.ssrData) return null;
  if (ssrDataStore.size >= 100) {
    const oldest = ssrDataStore.keys().next().value as string | undefined;
    if (oldest) ssrDataStore.delete(oldest);
  }
  // CSPRNG token — this URL gates access to the page's hydration payload
  const token = randomToken(12);
  ssrDataStore.set(token, payload);
  return '/_vesk/ssr-data.js?t=' + token;
}

// The buffered/streamed dev render loops render page + layouts through
// renderPage (not renderFullPage), so they must rebuild the hydration payload
// the same way renderFullPage does: merge the AsyncLocalStorage sink snapshot
// with the request's per-token data slot. Resource callbacks (native fetch) write
// the slot, but can land in a forked store that the sink snapshot misses — the
// sink alone then serializes empty, the client refetches over correct SSR markup
// and hydration drifts (claim misses, blank #root).
function currentSsrData(): Record<string, unknown> {
  const g = globalThis as Record<string, unknown>;
  const token = g.__vsk_ssr_token as string | undefined;
  const slot = (token ? (g[`__vsk_ssr_data_${token}`] as Record<string, unknown> | undefined) : undefined) || {};
  return { ...((ssrSink.snapshot() as Record<string, unknown>) || {}), ...slot };
}

function countPages(nodes: RouteNode[]): number {
  let n = 0;
  for (const node of nodes) {
    if (node.page) n++;
    if (node.children.length > 0) n += countPages(node.children);
  }
  return n;
}

function collectRoutePaths(nodes: RouteNode[], out: string[] = []): string[] {
  for (const node of nodes) {
    if (node.page && node.fullPath) out.push(node.fullPath);
    if (node.children.length > 0) collectRoutePaths(node.children, out);
  }
  return out;
}

function routeTreeSignature(nodes: RouteNode[]): string {
  const entries: string[] = [];
  const walk = (list: RouteNode[]): void => {
    for (const node of list) {
      entries.push(`${node.fullPath || ''}\u0000${typeof node.page === 'string' ? node.page : ''}\u0000${typeof node.layout === 'string' ? node.layout : ''}`);
      if (node.children && node.children.length > 0) walk(node.children);
    }
  };
  walk(nodes);
  return entries.sort().join('\u0001');
}

export function clientBundleMatchesRouteTree(main: string, routeTree: RouteNode[]): boolean {
  const marker = 'const __routeTree = ';
  const start = main.indexOf(marker);
  if (start < 0) return false;
  const jsonStart = start + marker.length;
  const end = main.indexOf(';\n', jsonStart);
  if (end < 0) return false;
  try {
    const emitted = JSON.parse(main.slice(jsonStart, end)) as RouteNode[];
    return routeTreeSignature(emitted) === routeTreeSignature(routeTree);
  } catch {
    return false;
  }
}

function countFilesNamed(dir: string, name: string): number {
  if (!existsSync(dir)) return 0;
  let n = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) n += countFilesNamed(p, name);
    else if (entry.name === name) n++;
  }
  return n;
}

export interface SsrCompileEntry { mtimeMs: number; size: number; result: CompileFileResult }
export type SsrCompileCache = Map<string, SsrCompileEntry>;

/**
 * SSR page/layout compile cache lookup. Dev servers used to compile every
 * page+layout from source on every request — content-heavy apps (vesk-doc
 * `/docs` does page + layout + ~9 sub-.vsk imports) spent 0.3–4s in
 * compileFile per request before a byte of HTML was produced. This mirrors
 * prod AOT: compile once per file edit, then hand the cached
 * CompileFileResult to renderPage/renderFullPage/renderPageStream via
 * `cached:` so request-time cost drops to render-only (~10ms). Entries are
 * self-invalidating (mtime+size stat per request); the dev server's watcher
 * also drops them eagerly on edit. A missing file falls back to plain
 * request-time compile semantics (compile errors still throw through so the
 * error page renders instead of stale HTML).
 *
 * The cached compile MUST run in hydrate mode (`resetVskState(true)`,
 * mirroring renderPage's own preamble): server codegen emits hydration
 * claim markers (`<!--vsk-->` etc.) only when `__vskHydrate` is set at
 * compile time. Dev SSR always renders with `hydrate: true`, so a
 * non-hydrate plan would silently ship marker-less HTML that hydration
 * cannot claim. (This is exactly the prod precompile-under-hydrate
 * contract; see the server-codegen non-hydrate-cached regression guard.)
 */
export function cachedSsrCompile(cache: SsrCompileCache, src: string, filePath: string): CompileFileResult {
  const compileHydrate = (source: string): CompileFileResult => {
    resetVskState(true);
    return compileFile(source, { sourcePath: filePath });
  };
  const st = statSync(filePath, { throwIfNoEntry: false });
  if (st) {
    const cur = cache.get(filePath);
    if (cur && cur.mtimeMs === st.mtimeMs && cur.size === st.size) return cur.result;
    const result = compileHydrate(src);
    cache.set(filePath, { mtimeMs: st.mtimeMs, size: st.size, result });
    return result;
  }
  return compileHydrate(src);
}

export function invalidateSsrCompile(cache: SsrCompileCache, filePath: string): void {
  cache.delete(filePath);
}

export async function startDevServer(port: number, projectDir: string, config: Record<string, unknown>, host?: string, force?: boolean): Promise<void> {

  // Bind all interfaces by default (Next.js/Vite parity): the dev server is
  // reachable from other devices on the network. `-H 127.0.0.1` opts back to
  // local-only. HMR's origin check is Host-based, so LAN access works.
  const bindHost = host || '0.0.0.0';
  if (!process.env.NODE_ENV) process.env.NODE_ENV = 'development';
  if (force) {
    const outDir = resolve(projectDir, typeof config.outDir === 'string' ? config.outDir : '.vesk');
    const intelligenceCacheDir = (config.intelligence as { cacheDir?: string } | undefined)?.cacheDir;
    const cleared = clearVeskCaches({ projectDir, outDir, intelligenceCacheDir });
    LOG.info(`--force cleared ${cleared.length > 0 ? cleared.join(', ') : 'no caches'}`);
  }
  const secCfg = (config.security || {}) as Record<string, unknown>;
  const maxBodyBytes = (typeof secCfg.maxBodyBytes === 'number' ? secCfg.maxBodyBytes : undefined) || DEFAULT_MAX_BODY_BYTES;
  // Honor configured appDir/publicDir (same defaults as the CLI resolver), so
  // dev serves the same tree `build` compiles.
  const appDirPath = resolve(projectDir, typeof config.appDir === 'string' ? config.appDir : './app');
  const publicDir = resolve(projectDir, typeof config.publicDir === 'string' ? config.publicDir : './public');
  installMdReadHook([publicDir]);

  try {
    ensurePackagesBuilt();
  } catch (e) {
    LOG.warn('package auto-build failed:', (e as Error).message);
  }
  const runtimeDirUnchecked = resolveRuntimeDir(projectDir);
  if (!runtimeDirUnchecked) {
    console.error('vesk dev: @vesk/runtime not found — run "npm install" in the project (or build packages/runtime in the monorepo)');
    process.exit(1);
  }
  const runtimeDir: string = runtimeDirUnchecked;
  const veskStateDir = join(projectDir, '.vesk');
  const configPluginsRaw = (config.plugins || []) as Array<unknown>;
  const configPluginNames = configPluginsRaw
    .map((p) => (typeof p === 'string' ? p : (p as { name?: string } | null)?.name))
    .filter((n): n is string => !!n);
  const rawDevPlugins = (config.plugins || []) as (VeskPlugin & { onBuildStart?: () => Promise<void>; onCSS?: (css: string, path: string) => Promise<string | null> })[];

  function getActiveDevPlugins(): typeof rawDevPlugins {
    try {
      const records = getPluginRecords(appDirPath, veskStateDir, configPluginNames);
      return filterActivePlugins(rawDevPlugins as unknown[], records) as typeof rawDevPlugins;
    } catch {
      return rawDevPlugins;
    }
  }

  // ── Server events (`app/_events.ts`) — live dev path ─────────────────────
  // Modules can't be re-imported in-place, so dev keeps the handlers as values
  // and re-runs them on HMR instead of reloading a module. Shipped via the
  // synthetic event lifecycle below: onStart at boot, onRequest per request,
  // onStop on shutdown/HMR.
  let eventsFile: string | null = collectEventsFile(appDirPath);
  let appEventsHandlers: VeskEventHandlers = {};
  async function reloadAppEvents(): Promise<void> {
    eventsFile = collectEventsFile(appDirPath);
    if (eventsFile) {
      try {
        appEventsHandlers = await loadEvents(eventsFile);
      } catch (e) {
        LOG.err(`events load error: ${(e as Error).message}`);
        appEventsHandlers = {};
      }
    } else {
      appEventsHandlers = {};
    }
  }
  function eventsStore(): Record<string, unknown> {
    const g = globalThis as Record<string, unknown>;
    if (!g.__vesk_server_ctx) g.__vesk_server_ctx = {};
    return g.__vesk_server_ctx as Record<string, unknown>;
  }
  function makeEventCtx(overrides: Record<string, unknown>): ServerEventContext {
    const store = eventsStore();
    const request = overrides.request as Request | undefined;
    return {
      server: null,
      port,
      host: bindHost,
      locals: { ...store },
      serverLocals: store,
      headers: toHeadersMap(request?.headers),
      set(key: string, value: unknown) { store[key] = value; return value; },
      get(key: string) { return store[key]; },
      ...overrides,
    } as ServerEventContext;
  }
  let devServerRef: Server | null = null;
  async function runAppStart(includePlugins: boolean): Promise<void> {
    const bootCtx = makeEventCtx({ server: devServerRef });
    try {
      await runEventHandlers(appEventsHandlers, 'onStart', bootCtx);
    } catch (e) {
      LOG.err(`onStart error: ${(e as Error).message}`);
    }
    if (includePlugins) {
      for (const plugin of getActiveDevPlugins()) {
        if (typeof plugin.onStart === 'function') {
          try { await (plugin.onStart as (ctx: ServerEventContext) => Promise<void>)(bootCtx); }
          catch (e) { LOG.err(`plugin onStart error: ${(e as Error).message}`); }
        }
      }
    }
  }
  async function runAppStop(includePlugins: boolean): Promise<void> {
    const stopCtx = makeEventCtx({ server: devServerRef });
    try {
      await runEventHandlers(appEventsHandlers, 'onStop', stopCtx);
    } catch (e) {
      LOG.err(`onStop error: ${(e as Error).message}`);
    }
    if (includePlugins) {
      for (const plugin of getActiveDevPlugins()) {
        if (typeof plugin.onStop === 'function') {
          try { await (plugin.onStop as (ctx: ServerEventContext) => Promise<void>)(stopCtx); }
          catch (e) { LOG.err(`plugin onStop error: ${(e as Error).message}`); }
        }
      }
    }
  }
  function activeCssUrls(): string[] {
    return resolveCssUrls({
      enabled: hasUserCss(appDirPath),
    });
  }
  function cssLinkTags(): string {
    return activeCssUrls().map((u) => `\t<link rel="stylesheet" href="${u}" />`).join('\n') + '\n';
  }
  function isTailwindActiveDev(): boolean {
    return isTailwindPlugin(getActiveDevPlugins() as VeskPlugin[]);
  }
  function invalidateTailwindDocs(): void {
    devTailwindDocsHtml = null;
    devTailwindDocsKey = '';
  }
  async function getTailwindDocsHtml(): Promise<string | null> {
    if (!isTailwindActiveDev()) return null;
    const key = `${devCssSource}\u0000${lastServedCssGlobal.length}\u0000${devGlobalCssContent.length}`;
    if (devTailwindDocsHtml && devTailwindDocsKey === key) return devTailwindDocsHtml;
    const result = await generateTailwindDocs({ baseDir: projectDir, cssSource: devCssSource || undefined });
    devTailwindDocsHtml = result.html;
    devTailwindDocsKey = key;
    return devTailwindDocsHtml;
  }

  let devGlobalCssContent = '';
  let lastServedCssGlobal = '';
  let devTailwindDocsHtml: string | null = null;
  let devTailwindDocsKey = '';
  const appCssPath = join(appDirPath, 'global.css');
  const srcDir = join(projectDir, 'src');
  const cssPath = join(srcDir, 'global.css');
  const altCssPath = join(srcDir, 'app.css');
  let rawCss = '';
  let devCssSource = '';
  if (existsSync(appCssPath)) {
    devCssSource = appCssPath;
    rawCss = readFileSync(appCssPath, 'utf-8');
  } else if (existsSync(cssPath)) {
    devCssSource = cssPath;
    rawCss = readFileSync(cssPath, 'utf-8');
  } else if (existsSync(altCssPath)) {
    devCssSource = altCssPath;
    rawCss = readFileSync(altCssPath, 'utf-8');
  }
  if (rawCss) {
    const activeAtStart = getActiveDevPlugins();
    for (const plugin of activeAtStart) {
      if (typeof plugin.onBuildStart === 'function') {
        await plugin.onBuildStart();
      }
    }
    devGlobalCssContent = rawCss;
    for (const plugin of activeAtStart) {
      if (typeof plugin.onCSS === 'function') {
        const result = await plugin.onCSS(rawCss, devCssSource);
        if (result !== null && typeof result === 'string') {
          devGlobalCssContent = result;
        }
      }
    }
    lastServedCssGlobal = devGlobalCssContent;
  }

  let routeTree: RouteNode[] = scanRoutes(appDirPath);

  interface DevDocsArtifacts {
    docsPath: string | null;
    docsHtml: string | null;
    docsAssets: GeneratedDocsAsset[];
    openApiJson: string;
    openApiJsonPath: string | null;
    openApiYaml: string;
    openApiYamlPath: string | null;
  }
  let devDocsArtifacts: DevDocsArtifacts | null = null;

  function collectAppPaths(nodes: RouteNode[]): string[] {
    const paths: string[] = [];
    const visit = (node: RouteNode): void => {
      if (node.page) paths.push(node.fullPath);
      for (const child of node.children ?? []) visit(child);
    };
    for (const node of nodes) visit(node);
    return paths;
  }

  /**
   * Intelligence/docs analysis builds a full TypeScript program over the whole
   * project. That is minutes on a large app and none of it is needed to serve
   * the first page, so it must never gate `listen()`. Keep the artifacts lazy:
   * the first request for a docs/OpenAPI URL runs the analysis (once, shared by
   * concurrent requests); edits invalidate the result without starting a
   * background rebuild.
   */
  let intelligenceEpoch = 0;
  let intelligenceRefresh: Promise<void> | null = null;
  let intelligenceWorker: Worker | null = null;
  const intelligenceTimeoutMs = (() => {
    const raw = Number(process.env.VESK_INTELLIGENCE_TIMEOUT_MS);
    return Number.isFinite(raw) && raw > 0 ? raw : 5 * 60_000;
  })();

  function intelligenceConfig(): VeskConfig | undefined {
    return config as unknown as VeskConfig | undefined;
  }

  function workerConfig(veskConfig: VeskConfig | undefined): VeskConfig | undefined {
    if (!veskConfig) return undefined;
    return {
      ...(veskConfig.docs !== undefined ? { docs: veskConfig.docs } : {}),
      ...(veskConfig.intelligence !== undefined ? { intelligence: veskConfig.intelligence } : {}),
    } as VeskConfig;
  }

  function runIntelligenceWorker(veskConfig: VeskConfig | undefined): Promise<DevDocsArtifacts> {
    const worker = new Worker(new URL('./intelligence-worker.js', import.meta.url), {
      workerData: {
        projectRoot: projectDir,
        appDir: appDirPath,
        cacheDir: veskConfig?.intelligence?.cacheDir,
        exclude: veskConfig?.intelligence?.exclude,
        defaultSecurityScheme:
          veskConfig?.docs && typeof veskConfig.docs === 'object'
            ? veskConfig.docs.auth?.defaultScheme
            : undefined,
        config: workerConfig(veskConfig),
        outDir: resolve(projectDir, '.vesk'),
        publicDir,
        appPaths: collectAppPaths(routeTree),
      },
    });
    intelligenceWorker = worker;
    return new Promise<DevDocsArtifacts>((resolveArtifacts, rejectArtifacts) => {
      let settled = false;
      const finish = (): void => {
        settled = true;
        clearTimeout(timer);
        if (intelligenceWorker === worker) intelligenceWorker = null;
        void worker.terminate();
      };
      const timer = setTimeout(() => {
        if (settled) return;
        finish();
        rejectArtifacts(new Error(`intelligence analysis exceeded ${Math.round(intelligenceTimeoutMs / 1000)}s`));
      }, intelligenceTimeoutMs);
      worker.once('message', (message: { ok?: boolean; artifacts?: DevDocsArtifacts; error?: string }) => {
        if (settled) return;
        finish();
        if (message?.ok && message.artifacts) resolveArtifacts(message.artifacts);
        else rejectArtifacts(new Error(message?.error || 'intelligence worker failed'));
      });
      worker.once('error', (error) => {
        if (settled) return;
        finish();
        rejectArtifacts(error);
      });
      worker.once('exit', (code) => {
        if (settled) return;
        finish();
        rejectArtifacts(new Error(`intelligence worker exited with code ${code}`));
      });
    });
  }

  async function refreshIntelligenceArtifacts(epoch: number): Promise<void> {
    const veskConfig = intelligenceConfig();
    if (!intelligenceEnabled(veskConfig)) {
      if (epoch === intelligenceEpoch) devDocsArtifacts = null;
      return;
    }
    try {
      const artifacts = await runIntelligenceWorker(veskConfig);
      if (epoch === intelligenceEpoch) devDocsArtifacts = artifacts;
    } catch (error) {
      if (epoch === intelligenceEpoch) devDocsArtifacts = null;
      LOG.warn(`intelligence analysis skipped: ${String(error)}`);
    }
  }

  function invalidateIntelligenceArtifacts(): void {
    intelligenceEpoch++;
    devDocsArtifacts = null;
    intelligenceRefresh = null;
    if (intelligenceWorker) {
      const worker = intelligenceWorker;
      intelligenceWorker = null;
      void worker.terminate();
    }
  }

  async function ensureIntelligenceArtifacts(): Promise<void> {
    if (devDocsArtifacts || !intelligenceEnabled(intelligenceConfig())) return;
    if (!intelligenceRefresh) {
      const epoch = intelligenceEpoch;
      const run = refreshIntelligenceArtifacts(epoch);
      intelligenceRefresh = run;
      void run.finally(() => {
        if (intelligenceRefresh === run) intelligenceRefresh = null;
      });
    }
    await intelligenceRefresh;
  }

  let clientBundle = '';
  let clientChunks = new Map<string, string>();
  let runtimeBundle = '';
  let devBundleBytes = 0;
  const bundleCache: ClientBundleCache = { files: new Map() };
  const ssrCompileCache: SsrCompileCache = new Map();


  function runtimeImportNamesFrom(clientJs: string): string[] | null {
    const ast = parse(clientJs, { filename: 'client-bundle.js' });
    const names: string[] = [];
    for (const node of ast.body) {
      const n = node as unknown as Record<string, unknown>;
      if (n.type === 'ImportDeclaration') {
        const src = (n.source as unknown as Record<string, unknown>).value;
        if (src !== '/_vesk/runtime.js') continue;
        for (const spec of (n.specifiers as unknown as Record<string, unknown>[])) {
          if (spec.type === 'ImportSpecifier') {
            const local = (spec.local as unknown as Record<string, unknown>).name;
            if (local) names.push(String(local));
          } else if (spec.type === 'ImportDefaultSpecifier') {
            const local = (spec.local as unknown as Record<string, unknown>).name;
            if (local) names.push(String(local));
          } else if (spec.type === 'ImportNamespaceSpecifier') {
            const local = (spec.local as unknown as Record<string, unknown>).name;
            if (local) names.push(String(local));
          }
        }
      }
    }
    return names.length > 0 ? names : null;
  }

  async function bundleRuntime() {
    try {
      const used = runtimeImportNamesFrom(clientBundle) ?? [...runtimeExportNames(runtimeDir)].filter((n): n is string => !!n);
      runtimeBundle = await buildTreeShakenRuntime(runtimeDir, used);
    } catch (e) {
      LOG.err(`runtime bundle error:`, (e as Error).message);
    }
  }

  function storeChunks(chunks: ChunkEntry[]): void {
    const next = new Map<string, string>();
    for (const c of chunks) next.set(`/_vesk/static/${c.name}`, c.code);
    clientChunks = next;
  }

  /** Routes whose chunk body has been built this session. */
  const routeChunksBuilt = new Set<string>();
  /** In-flight route chunk builds, so concurrent callers await one build. */
  const routeChunkBuilds = new Map<string, Promise<boolean>>();
  /**
   * Bumped whenever an edit invalidates built chunks. An in-flight on-demand
   * build that started before the bump finishes against the PRE-edit file
   * cache; without this it would write stale code into the map after
   * `routeChunksBuilt.clear()` had already run, and nothing would invalidate it
   * again — a silently stale bundle that still hydrates.
   */
  let clientGeneration = 0;

  /**
   * Persistent client-bundle cache.
   *
   * `vesk dev` spends most of startup in generateClientBundle, and the ENTRY
   * bundle only depends on the package/lock/config/compiler/route shape — not
   * on the contents of a component. Keying the whole emitted bundle on every
   * source mtime made one edit invalidate the next restart, which then paid the
   * full-app route walk again. The entry key is now infrastructure-only and a
   * separate source key says whether cached chunk bodies are still fresh.
   *
   * Unchanged chunks restore as built; after an edit the entry still restores,
   * route chunks are rebuilt on first visit, and the per-file compile cache is
   * persisted so that rebuild is incremental rather than a cold parse.
   */
  const devCacheFile = () => join(projectDir, 'node_modules', '.vesk', 'dev-cache', 'client-bundle.json');

  function currentDevCacheKeys(): { key: string; sourceKey: string } {
    return computeDevCacheKeys({
      projectDir,
      appDir: appDirPath,
      routeTree,
      routeDataCache: config.routeDataCache as number | boolean | undefined,
    });
  }

  function readDevBundleCache(): { data: DevBundleCacheData; fresh: boolean } | null {
    const keys = currentDevCacheKeys();
    const cached = readDevCacheFile(devCacheFile(), keys.key, (main) => clientBundleMatchesRouteTree(main, routeTree));
    if (!cached) return null;
    hydrateBundleCache(bundleCache, cached);
    return { data: cached, fresh: cached.sourceKey === keys.sourceKey };
  }

  /**
   * Persist route chunks built on demand, throttled and off the request path.
   * Without this a restart would restore the entry bundle but rebuild every
   * route chunk, which is exactly the cold-start cost the cache exists to
   * remove. Debounced (not awaited) so a burst of first visits writes once.
   *
   * Only chunks known fresh in this session are written. A restored cache can
   * contain stale route bodies after a source edit; those routes are not in
   * `routeChunksBuilt`, so they are omitted rather than re-labelled current.
   */
  let persistChunksTimer: ReturnType<typeof setTimeout> | null = null;
  function persistDevChunksSoon(): void {
    if (persistChunksTimer) return;
    persistChunksTimer = setTimeout(() => {
      persistChunksTimer = null;
      const chunks = collectFreshChunks(clientChunks, SHARED_CHUNK_NAME, routeFullPathForChunk, routeChunksBuilt);
      writeDevBundleCache(clientBundle, chunks);
    }, 2000);
    persistChunksTimer.unref?.();
  }

  function writeDevBundleCache(main: string, chunks: ChunkEntry[]): void {
    const keys = currentDevCacheKeys();
    writeDevCacheFile(devCacheFile(), {
      version: DEV_CACHE_VERSION,
      key: keys.key,
      sourceKey: keys.sourceKey,
      main,
      chunks,
      files: [...bundleCache.files],
    });
  }

  /**
   * Build this route's chunk body on demand.
   *
   * Startup defers route bodies (see ClientBundleOptions.skipRouteChunks); the
   * URLs are published up front, so the client already asks for this chunk and
   * a missing body would be a 404 that the SPA fallback answers with text/html
   * — the browser refuses the script and the page never hydrates. This runs
   * before the HTML is rendered so the body exists by the time it is requested.
   */
  async function ensureRouteChunk(fullPath: string): Promise<void> {
    if (routeChunksBuilt.has(fullPath)) return;
    // Concurrent callers (warm-up walk, chunk requests, parallel loads) must
    // WAIT for the in-flight build, not skip it: a skipped caller reads the
    // chunk map before the body lands and would answer with a 404/SPA
    // fallback. Sharing the promise dedupes the work and preserves the wait.
    const inFlight = routeChunkBuilds.get(fullPath);
    if (inFlight) {
      await inFlight;
      return;
    }
    const build = (async (): Promise<boolean> => {
      const generation = clientGeneration;
      const { chunks } = await generateClientBundle(routeTree, appDirPath, new Map(), {
        importRuntime: true,
        hmr: true,
        codeSplit: true,
        cache: bundleCache,
        onlyRoutes: [fullPath],
        ...(config.routeDataCache !== undefined ? { routeDataCache: config.routeDataCache as number } : {}),
      });
      // An edit landed while this build was in flight: its output is built
      // from the pre-edit cache, so it must not be published. No mark either,
      // so the next request rebuilds against the new source.
      if (generation !== clientGeneration) return false;
      // MERGE: a route-level build returns only the bodies it built, and
      // replacing would drop every body built for an earlier route.
      const next = new Map(clientChunks);
      for (const c of chunks) next.set(`/_vesk/static/${c.name}`, c.code);
      clientChunks = next;
      return true;
    })();
    routeChunkBuilds.set(fullPath, build);
    try {
      // A build that throws is retried on the next request rather than
      // wedging the route: the mark is only set once a body actually landed.
      if (await build) {
        routeChunksBuilt.add(fullPath);
        persistDevChunksSoon();
      }
    } finally {
      routeChunkBuilds.delete(fullPath);
    }
  }

  /** Reverse lookup: the route whose chunk has this file name, if any. */
function routeFullPathForChunk(chunkName: string): string | null {
    let found: string | null = null;
    const walk = (nodes: RouteNode[]): void => {
      for (const node of nodes) {
        if (found) return;
        if (`page-${buildChunkName(appDirPath, node)}.js` === chunkName) {
          found = node.fullPath;
          return;
        }
        walk(node.children || []);
      }
    };
    walk(routeTree);
    return found;
  }

  async function buildClientBundle() {
    try {
      // The entry only depends on infrastructure, so a source edit must not
      // force a restart to redo the full-app walk. Chunks are a separate
      // freshness question: restore them only when the source fingerprint
      // still matches, otherwise each route rebuilds on first visit from the
      // persisted per-file compile cache.
      const restored = readDevBundleCache();
      if (restored) {
        const { data, fresh } = restored;
        clientBundle = data.main;
        devBundleBytes = Buffer.byteLength(data.main, 'utf8');
        storeChunks(data.chunks);
        routeChunksBuilt.clear();
        if (fresh) {
          for (const c of data.chunks) {
            const fullPath = c.name === SHARED_CHUNK_NAME ? null : routeFullPathForChunk(c.name);
            if (fullPath) routeChunksBuilt.add(fullPath);
          }
        }
        LOG.info?.(`client bundle restored from cache (${data.chunks.length} chunks${fresh ? '' : '; source changed, route chunks will rebuild on demand'})`);
        return;
      }
      const { main, chunks } = await generateClientBundle(routeTree, appDirPath, new Map(), {
        importRuntime: true,
        hmr: true,
        codeSplit: true,
        cache: bundleCache,
        // Startup cost otherwise scales with app size: one self-contained
        // compile + esbuild pass per route. A dev session visits a handful of
        // routes, so each route's chunk is built on first request instead
        // (see ensureRouteChunk).
        skipRouteChunks: true,
        ...(config.routeDataCache !== undefined ? { routeDataCache: config.routeDataCache as number } : {}),
      });
      clientBundle = main;
      devBundleBytes = Buffer.byteLength(main, 'utf8');
      storeChunks(chunks);
      // `storeChunks` REPLACES the chunk map. The routes marked built belong
      // to the previous map, so without this reset a full rebuild triggered by
      // a source edit leaves every previously-visited route looking built but
      // absent from the map: its chunk 404s forever and the dev overlay turns
      // every page into "500 Failed to load chunk". Mirror the cache-restore
      // path: only chunks that actually came back count as built.
      routeChunksBuilt.clear();
      for (const c of chunks) {
        const fullPath = c.name === SHARED_CHUNK_NAME ? null : routeFullPathForChunk(c.name);
        if (fullPath) routeChunksBuilt.add(fullPath);
      }
      clientGeneration++;
      // The startup build owns the entry bundle and the shared chunk; route
      // bodies are added by the on-demand persistence path. Writing here
      // records the new entry/route shape immediately, with the per-file
      // compile cache so the first route visit after restart is incremental.
      writeDevBundleCache(main, chunks);
    } catch (e) {
      LOG.err(`client build error:`, (e as Error).message);
      throw e;
    }
  }

  /**
   * Targeted hot-path rebuild: regenerates route chunks with the incremental
   * cache, stat-checking ONLY the edited file and reusing every other cached
   * file without filesystem access. Also returns the compiled component
   * source for the edited file so callers can build HMR fnSources without a
   * second compileClient pass.
   */
  async function buildClientChunks(
    fullPaths: string[],
    onlyRoutes: string[] | null,
  ): Promise<{ err: Error | null; editedSource: string | null; actualName: string | null }> {
    try {
      const { chunks, editedSources, editedNames } = await generateClientBundle(routeTree, appDirPath, new Map(), {
        importRuntime: true,
        hmr: true,
        codeSplit: true,
        cache: bundleCache,
        only: fullPaths,
        returnEditedSources: true,
        ...(onlyRoutes !== null ? { onlyRoutes } : {}),
        ...(config.routeDataCache !== undefined ? { routeDataCache: config.routeDataCache as number } : {}),
      });
      // `chunks` carries only the routes the edited files can reach (see
      // routePathsForEditedFiles). A chunk kept in the map is one that was NOT
      // rebuilt — serving it would hand the browser a stale bundle and fail
      // hydration silently. Drop every per-route chunk and let each route
      // rebuild on its next request; the file cache is warm, so that is cheap.
      // The shared chunk has no route dependencies and survives.
      const keepShared = (name: string) => name === SHARED_CHUNK_NAME;
      clientChunks = new Map([...clientChunks].filter(([url]) => keepShared(url.slice(url.lastIndexOf('/') + 1))));
      routeChunksBuilt.clear();
      clientGeneration++;
      storeChunks(chunks);
      const firstPath = fullPaths[0] ?? '';
      return { err: null, editedSource: editedSources?.get(firstPath) ?? null, actualName: editedNames?.get(firstPath) ?? null };
    } catch (e) {
      LOG.err(`client chunks build error:`, (e as Error).message);
      return { err: e as Error, editedSource: null, actualName: null };
    }
  }

  let devLastBuildMs: number | null = null;
  let devLastError: HmrErrorPayload | null = null;
  let envEpoch = 0;
  const devDiagnostics: DiagnosticFinding[] = [];

  function recordDiagnostic(finding: DiagnosticFinding): void {
    devDiagnostics.unshift(finding);
    if (devDiagnostics.length > 50) devDiagnostics.length = 50;
  }

  try {
    await buildClientBundle();
  } catch (e) {
    // A broken app must not kill the dev server: surface the error via the
    // overlay (replayed on ws connect + /__vesk/hmr/state) and keep serving
    // the error page until the first successful hot edit.
    devLastError = { file: '', line: null, column: null, message: (e as Error).message };
    LOG.warn(`dev server started with an app compile error: ${(e as Error).message}`);
  }
  await bundleRuntime();

  const sourceToComponents = new Map<string, string[]>();

  function updateSourceMapping() {
    sourceToComponents.clear();
    for (const [compName, sourcePath] of collectSources(routeTree)) {
      const existing = sourceToComponents.get(sourcePath) || [];
      existing.push(compName);
      sourceToComponents.set(sourcePath, existing);
    }
  }
  updateSourceMapping();

  // DevTools panel router — the single `/__vesk/*` surface shared with the
  // adapter. `onPluginChange`/`rebuild` reuse the dev loop, and
  // `getDiagnostics` surfaces the newest build findings.
  // veskStateDir, configPluginsRaw and configPluginNames are defined at the top
  // of startDevServer for the active-plugin helpers (getActiveDevPlugins).

  async function fullRebuild(): Promise<{ ok: boolean; error?: string; ms?: number }> {
    const t0 = Date.now();
    try {
      loadEnvFiles(projectDir);
      envEpoch++;
      routeTree = scanRoutes(appDirPath);
      updateSourceMapping();
      invalidateIntelligenceArtifacts();
      await buildClientBundle();
      await bundleRuntime();
      invalidateTailwindDocs();
      await rebuildTailwindCss();
      devLastBuildMs = Date.now() - t0;
      devLastError = null;
      if (typeof (globalThis as Record<string, unknown>).__vesk_broadcastHmr === 'function') {
        ((globalThis as Record<string, unknown>).__vesk_broadcastHmr as (m: Record<string, unknown>) => void)({ type: 'reload' });
      }
      return { ok: true, ms: devLastBuildMs ?? 0 };
    } catch (e) {
      const err = e instanceof Error ? e : new Error(String(e));
      devLastError = { file: '', line: null, column: null, message: err.message };
      recordDiagnostic({ severity: 'error', code: 'BUILD', file: null, message: err.message, hint: 'Fix the failing file; HMR will reload on save.' });
      return { ok: false, error: err.message, ms: Date.now() - t0 };
    }
  }

  const devRouter = createDevApiRouter({
    appDir: appDirPath,
    veskDir: veskStateDir,
    configPluginNames,
    projectDir,
    getHmrState: () => ({
      status: devLastError ? ('error' as const) : ('up' as const),
      lastCompileMs: devLastBuildMs,
      error: devLastError,
      hasError: !!devLastError,
      componentCount: countPages(routeTree),
      nonce: (globalThis as Record<string, unknown>).__vesk_hmr_nonce as string | undefined,
      agenticAvailable: isAgenticActiveMain(),
    }),
    getDiagnostics: () => produceDiagnostics({ bundleBytes: devBundleBytes, configPluginNames, findings: devDiagnostics }),
    rebuild: () => fullRebuild(),
    onPluginChange: async () => {
      invalidateTailwindDocs();
      try { await rebuildTailwindCss(); } catch {}
      if (typeof (globalThis as Record<string, unknown>).__vesk_broadcastHmr === 'function') {
        ((globalThis as Record<string, unknown>).__vesk_broadcastHmr as (m: Record<string, unknown>) => void)({ type: 'reload' });
      }
    },
  });

  // ── @vesk/agentic — agent router for startDevServer (per-provider .env.local keys)
  const agenticCheckpointManagerMain = new CheckpointManager();
  function isAgenticActiveMain(): boolean {
    try {
      if (SUPPORTED_PROVIDERS.some((p) => !!getApiKey(projectDir, p))) return true;
    } catch {}
    try {
      const recs = getPluginRecords(appDirPath, veskStateDir, configPluginNames);
      const rec = recs.find((r) => r.name === '@vesk/agentic' || r.package === '@vesk/agentic');
      return !!rec && rec.active;
    } catch { return false; }
  }
  function getAgenticPermissionsMain(): AgentCapabilityTable {
    const rawMode = (process.env.VESK_AGENTIC_MODE as string) || 'explore';
    const valid = ['explore', 'debug', 'agent'];
    const mode = (valid.includes(rawMode) ? rawMode : 'explore') as 'explore' | 'debug' | 'agent';
    return new AgentCapabilityTable(mode);
  }
  async function runAgenticAgentMain(prompt: string, _mode: string, providerConfig: unknown): Promise<import('@vesk/agentic/src/loop').AgentResult> {
    const { provider } = await buildAgenticProvider(projectDir, (providerConfig || {}) as Record<string, unknown>);
    const tools = createVeskTools({ projectDir, appDir: appDirPath, veskDir: veskStateDir });
    const budget = resolveAgenticStepBudget(projectDir, (providerConfig || {}) as Record<string, unknown>);
    const agent = new Agent({ provider, tools, maxSteps: budget.maxSteps, autoExtend: budget.autoExtend, hardMaxSteps: budget.hardMaxSteps });
    return agent.run(prompt);
  }
  const runAgentStreamMain = async function* (prompt: string, _mode: string, providerConfig: unknown): AsyncGenerator<import('@vesk/agentic/src/loop').AgentStreamEvent> {
    const { provider } = await buildAgenticProvider(projectDir, (providerConfig || {}) as Record<string, unknown>);
    const tools = createVeskTools({ projectDir, appDir: appDirPath, veskDir: veskStateDir });
    const budget = resolveAgenticStepBudget(projectDir, (providerConfig || {}) as Record<string, unknown>);
    const agent = new Agent({ provider, tools, maxSteps: budget.maxSteps, autoExtend: budget.autoExtend, hardMaxSteps: budget.hardMaxSteps });
    yield* agent.runStream(prompt);
  }
  let agentRouterMain: ReturnType<typeof createAgentRouter> | null = null;
  if (isAgenticActiveMain()) {
    try {
      agentRouterMain = createAgentRouter({
        projectDir,
        appDir: appDirPath,
        veskDir: veskStateDir,
        getPermissions: getAgenticPermissionsMain as unknown as () => import('@vesk/agentic/src/permissions').AgentCapabilityTable,
        runAgent: runAgenticAgentMain as unknown as (prompt: string, mode: import('@vesk/agentic/src/permissions').AgentMode, providerConfig?: unknown) => Promise<import('@vesk/agentic/src/loop').AgentResult>,
        runAgentStream: runAgentStreamMain as unknown as (prompt: string, mode: import('@vesk/agentic/src/permissions').AgentMode, providerConfig?: unknown) => AsyncIterable<import('@vesk/agentic/src/loop').AgentStreamEvent>,
        listCheckpoints: () => agenticCheckpointManagerMain.listNewestFirst(),
        rollback: (id: string) => agenticCheckpointManagerMain.get(id) ?? null,
        createCheckpoint: (...args: unknown[]) => {
          const first = args[0] as Record<string, unknown> | string | undefined;
          if (first && typeof first === 'object' && ('label' in first || 'message' in first)) return agenticCheckpointManagerMain.create(first as unknown as import('@vesk/agentic/src/checkpoints').CreateCheckpointOptions);
          const msg = typeof first === 'string' ? first : 'checkpoint';
          return agenticCheckpointManagerMain.create({ label: msg, message: msg });
        },
      });
    } catch { agentRouterMain = null; }
  }

  async function rebuildTailwindCss(): Promise<boolean> {
    if (!rawCss) return false;
    try {
      let nextGlobal = rawCss;
      const active = getActiveDevPlugins();
      for (const plugin of active) {
        if (typeof plugin.onCSS === 'function') {
          const result = await plugin.onCSS(rawCss, devCssSource);
          if (result !== null && typeof result === 'string') {
            nextGlobal = result;
          }
        }
      }
      const changed = nextGlobal !== lastServedCssGlobal;
      devGlobalCssContent = nextGlobal;
      lastServedCssGlobal = nextGlobal;
      if (changed) invalidateTailwindDocs();
      return changed;
    } catch (e) {
      LOG.err(`CSS rebuild error:`, (e as Error).message);
      return false;
    }
  }

  const apiWatchCache = new Map<string, number>();
  // Last seen file content per watch path: identical rewrites (touch,
  // in-place formatter runs, atomic-save doubles) skip the pipeline entirely.
  const lastSeenContent = new Map<string, string | null>();
  // Serialized background chunk rebuilds. The in-memory chunk map must never
  // regress to an older edit while a newer one is still queued, so refreshes
  // chain onto one promise. The eval snippet is compiled synchronously on the
  // hot path; esbuild chunk re-creation is paid in the background between
  // edits so the update broadcast never waits on the bundler.
  let chunkRefresh: Promise<void> = Promise.resolve();
  // A burst of saves is one user action. Coalesce every edit that lands before
  // the background build starts into a single scoped rebuild instead of
  // queueing one full chunk pass per file.
  const pendingChunkRefreshes = new Map<string, { filename: string; fileExists: boolean }>();
  let chunkRefreshScheduled = false;
  const queueClientChunksRefresh = (fullPath: string, filename: string, fileExists: boolean): void => {
    // Invalidate the SSR compile cache for the edited file so the next page
    // request recompiles (defense in depth on top of the mtime+size check —
    // covers coarse-mtime filesystems and atomic-save swaps).
    invalidateSsrCompile(ssrCompileCache, fullPath);
    pendingChunkRefreshes.set(fullPath, { filename, fileExists });
    if (chunkRefreshScheduled) return;
    chunkRefreshScheduled = true;
    chunkRefresh = chunkRefresh.then(async () => {
      // Let the current save burst finish before taking the batch. This is a
      // macrotask, not a timer, so it does not delay an isolated edit.
      await new Promise<void>((resolve) => setImmediate(resolve));
      const batch = [...pendingChunkRefreshes.entries()];
      pendingChunkRefreshes.clear();
      chunkRefreshScheduled = false;
      if (batch.length === 0) return;
      const paths = batch.map(([path]) => path);
      const onlyRoutes = routePathsForEditedFiles(routeTree, appDirPath, paths, bundleCache);
      try {
        const hot = await buildClientChunks(paths, onlyRoutes);
        if (hot.err) {
          const [firstPath, first] = batch[0]!;
          const payload = buildDevErrorPayload({
            err: hot.err,
            errorMessage: hot.err.message,
            filename: first.filename,
            fullPath: firstPath,
            appDir: appDirPath,
            fileExists: first.fileExists,
          });
          const displayFile = payload.file || first.filename || '';
          LOG.err(`[vsk:error] ${displayFile}${payload.line ? `:${payload.line}:${payload.column || 1}` : ''} — ${payload.message}`);
          devLastError = payload;
          recordDiagnostic({
            severity: 'error',
            code: 'HMR_CHUNK',
            file: displayFile || null,
            line: payload.line,
            column: payload.column,
            message: payload.message,
            hint: (payload.tips && payload.tips[0]) || null,
          });
          const broadcast = (globalThis as Record<string, unknown>).__vesk_broadcastHmr as (msg: Record<string, unknown>) => void;
          if (typeof broadcast === 'function') broadcast({ type: 'error', ...payload });
        }
      } catch (e) {
        LOG.err(`chunk refresh error:`, (e as Error).message);
      }
    });
  };

  try {
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    let cssDebounceTimer: ReturnType<typeof setTimeout> | null = null;
    const watchDir = projectDir;
    // A recursive watch over the project root attaches an inotify handle per
    // watched path — in this environment that is one per FILE (17k+ including
    // generated trees), which starves the event loop and stalls every request.
    // Watch directories instead (one handle each, skipping ignored trees) and
    // re-arm watches when new directories appear.
    const dirWatchers = new Map<string, ReturnType<typeof watch>>();
    const watchDirTree = (dir: string): void => {
      if (dirWatchers.has(dir)) return;
      let entries: import('node:fs').Dirent[];
      try {
        entries = readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      try {
        const watcher = watch(dir, (eventType, changed) => {
          if (!changed) return;
          const abs = join(dir, String(changed));
          const rel = relative(projectDir, abs);
          if (!rel || rel.startsWith('..')) return;
          if (eventType === 'rename') {
            try {
              if (statSync(abs).isDirectory()) {
                watchDirTree(abs);
                return;
              }
            } catch {
              // deleted — the parent watcher still reports its own events
            }
          }
          onWatchEvent(eventType, normalizeWatchPath(rel));
        });
        watcher.on('error', () => {
          try { watcher.close(); } catch { /* already closed */ }
          dirWatchers.delete(dir);
        });
        dirWatchers.set(dir, watcher);
      } catch {
        return;
      }
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        if (HMR_SKIP_DIRS.has(entry.name) || entry.name.startsWith('tmp-vesk-')) continue;
        watchDirTree(join(dir, entry.name));
      }
    };
    const onWatchEvent = (eventType: string, filename: string) => {
        const kind = classifyHmrWatchPath(filename);
        if (kind === 'ignored') return;

        const fullPath = filename.startsWith('/') ? filename : join(watchDir, filename);
        const fileExists = existsSync(fullPath);
        const bcast = (msg: Record<string, unknown>): void => {
          const f = (globalThis as Record<string, unknown>).__vesk_broadcastHmr;
          if (typeof f === 'function') (f as (m: Record<string, unknown>) => void)(msg);
        };

        if (kind === 'events') {
          if (debounceTimer) clearTimeout(debounceTimer);
          debounceTimer = setTimeout(async () => {
            try {
              await runAppStop(false);
              await reloadAppEvents();
              await runAppStart(false);
              const bcastLocal = (globalThis as Record<string, unknown>).__vesk_broadcastHmr as (msg: Record<string, unknown>) => void;
              if (typeof bcastLocal === 'function') bcastLocal({ type: 'reload' });
              LOG.info(`events reloaded (${filename})`);
            } catch (e) {
              LOG.err(`events reload error: ${(e as Error).message}`);
            }
          }, HMR_DEBOUNCE_MS);
        } else if (kind === 'vsk') {
          if (debounceTimer) clearTimeout(debounceTimer);
          debounceTimer = setTimeout(async () => {
            const t0 = Date.now();
            try {
              // Identical-content rewrites (touch, in-place formatters, atomic
              // save doubles) change nothing — skip the compile, build and
              // broadcast entirely. `rename` is never skipped so the route tree
              // stays consistent after create/delete/move.
              const current = fileExists ? readFileSync(fullPath, 'utf-8') : null;
              if (eventType !== 'rename' && current !== null && lastSeenContent.get(fullPath) === current) {
                LOG.info(`skipped unchanged (${filename})`);
                return;
              }
              lastSeenContent.set(fullPath, current);

              if (typeof (globalThis as Record<string, unknown>).__vesk_broadcastHmr === 'function') {
                ((globalThis as Record<string, unknown>).__vesk_broadcastHmr as (msg: Record<string, unknown>) => void)({ type: 'compiling' });
              }

              const stripAnnots = (t: unknown): string =>
                JSON.stringify(t, (k, v) => (k === 'chunk' || k === 'chunkError') ? undefined : v);
              // Only structural changes (route-marker files or any create/
              // delete) force the full disk rescan; a content-only component
              // or MD edit is hot-swapped straight off the edited file,
              // skipping the 15-60ms scanRoutes walk entirely.
              const needsRescan = shouldRescanRoutes(filename, eventType);
              const prevTree = stripAnnots(routeTree);
              if (needsRescan) {
                routeTree = scanRoutes(appDirPath);
                updateSourceMapping();
              }
              if (fullPath.startsWith(join(appDirPath, 'api') + '/') || fullPath.endsWith('vesk.config.ts')) {
                invalidateIntelligenceArtifacts();
              }
              const changedComponents = sourceToComponents.get(fullPath) || [];
              const treeChanged = needsRescan && prevTree !== stripAnnots(routeTree);
              const isOutsideApp = !fullPath.startsWith(appDirPath + '/') && fullPath !== appDirPath;
              const fileDeleted = eventType === 'rename' && !fileExists;

              // The SSR compile cache is keyed on the mtime+size of the PAGE
              // file (see cachedSsrCompile), so a page that renders stale data
              // imported from a file outside `app/` keeps its cached result
              // even though the client bundle was just rebuilt — the browser
              // then rehydrates against HTML that no longer matches the
              // source. The dependents of an outside-app file are unknown
              // without a module graph, so drop the whole cache. For an
              // in-app `.vsk` edit the edited file IS the cache key and
              // queueClientChunksRefresh invalidates it precisely.
              if (isOutsideApp) ssrCompileCache.clear();

              // CSS rescan runs concurrently with the JS build (a .vsk edit
              // cannot change app/global.css) so the hot-swap broadcast is
              // not queued behind a second compile pass.
              const cssPromise = rebuildTailwindCss();

              let bundleError: Error | null = null;
              let hotEditedSource: string | null = null;
              let hotActualName: string | null = null;
              try {
                if (treeChanged || isOutsideApp || fileDeleted) {
                  await buildClientBundle();
                  await bundleRuntime();
                } else if (fileExists && current !== null) {
                  // Fast path: compile the edited file directly (one shared
                  // acorn+TS parse, comp-only — hydration is refreshed by the
                  // background chunk pass) and build the eval snippet here.
                  // The synchronous esbuild chunk rebuild is deferred so the
                  // update broadcast is never queued behind the bundler.
                  // Inline markdown content attributes (e.g. `content="../x.md"`) so
                  // the compiled component reflects the file's dynamic imports,
                  // matching the path used by `buildClientChunks`.
                  const source = inlineMdContentAttrs(current, dirname(fullPath), guessProjectRoots(appDirPath));
                  const { comp, name } = compileClientBoth(source, null, fullPath, { skipHyd: true });
                  hotEditedSource = buildHmrEvalSnippet(comp);
                  hotActualName = name;
                }
              } catch (e) {
                bundleError = e as Error;
                LOG.err(`client build error:`, (e as Error).message);
              }

              if (typeof (globalThis as Record<string, unknown>).__vesk_broadcastHmr === 'function') {
                const hadErrorState = devLastError !== null;
                if (changedComponents.length > 0) {
                  let fnSources: Record<string, string> | undefined;
                  let errorMessage = bundleError ? bundleError.message : '';
                  if (!treeChanged && !bundleError && hotEditedSource !== null) {
                    // Fast path: the direct shared-parse compile produced the
                    // stripped component source — just add route-name aliases.
                    let compCode = hotEditedSource;
                    for (const cname of changedComponents) {
                      if (hotActualName && hotActualName !== cname) {
                        compCode += `\nObject.defineProperty(__components, ${JSON.stringify(cname)}, { get: () => __components[${JSON.stringify(hotActualName)}], configurable: true });\n`;
                      }
                    }
                    if (compCode.trim()) fnSources = { _raw: compCode };
                  } else if (fileExists && !bundleError) {
                    try {
                      const src = readFileSync(fullPath, 'utf-8');
                      // Eval-safe snippet (same builder as the adapter path):
                      // full file scope without imports/exports or the
                      // registry preamble, block-wrapped so repeated evals
                      // cannot redeclare the file's top-level consts.
                      let compCode = buildHmrEvalSnippet(
                        compileClient(src, null, { forceClient: true, sourcePath: fullPath, mdRoots: [projectDir] }),
                      );
                      const actualName = extractCompName(src);
                      for (const cname of changedComponents) {
                        if (actualName && actualName !== cname) {
                          compCode += `\nObject.defineProperty(__components, ${JSON.stringify(cname)}, { get: () => __components[${JSON.stringify(actualName)}], configurable: true });\n`;
                        }
                      }
                      if (compCode.trim()) fnSources = { _raw: compCode };
                    } catch (e) {
                      errorMessage = (e as Error).message;
                      bundleError = e as Error;
                    }
                  } else if (!fileExists) {
                    LOG.warn(`HMR source not found: ${fullPath}`);
                  }
                  if (fnSources) {
                    devLastError = null;
                    const bcast = (globalThis as Record<string, unknown>).__vesk_broadcastHmr as (msg: Record<string, unknown>) => void;
                    if (hadErrorState) {
                      // Recovering from a compile error: the open page may be
                      // an SSR error page, carry failed chunks, or hold a
                      // stale client bundle — reload so the fixed app renders
                      // consistently instead of trusting in-place HMR.
                      bcast({ type: 'reload' });
                    } else {
                      bcast({
                        type: 'update',
                        time: Date.now() - t0,
                        components: Object.fromEntries(changedComponents.map(name => [name, true])),
                        fnSources
                      });
                    }
                  } else if (errorMessage) {
                    const payload = buildDevErrorPayload({
                      err: bundleError,
                      errorMessage,
                      filename,
                      fullPath,
                      appDir: appDirPath,
                      fileExists,
                    });
                    const displayFile = payload.file || filename || '';
                    LOG.err(`[vsk:error] ${displayFile}${payload.line ? `:${payload.line}:${payload.column || 1}` : ''} — ${payload.message}`);
                    devLastError = payload;
                    recordDiagnostic({
                      severity: 'error',
                      code: 'HMR_COMPILE',
                      file: displayFile || null,
                      line: payload.line,
                      column: payload.column,
                      message: payload.message,
                      hint: (payload.tips && payload.tips[0]) || null,
                    });
                    ((globalThis as Record<string, unknown>).__vesk_broadcastHmr as (msg: Record<string, unknown>) => void)({
                      type: 'error',
                      ...payload,
                    });
                  } else {
                    devLastError = null;
                    ((globalThis as Record<string, unknown>).__vesk_broadcastHmr as (msg: Record<string, unknown>) => void)({ type: 'reload' });
                  }
                } else {
                  devLastError = null;
                  ((globalThis as Record<string, unknown>).__vesk_broadcastHmr as (msg: Record<string, unknown>) => void)({ type: 'reload' });
                }
              }
              // Refresh the in-memory chunk map in the background so future
              // navigations serve the freshly compiled component without the
              // browser ever waiting on esbuild. Skipped for the full-rebuild
              // paths, which already regenerated every chunk synchronously.
              if (!treeChanged && !isOutsideApp && !fileDeleted && fileExists && !bundleError) {
                queueClientChunksRefresh(fullPath, filename, fileExists);
              }
              const cssChanged = await cssPromise;
              if (cssChanged && typeof (globalThis as Record<string, unknown>).__vesk_broadcastHmr === 'function') {
                ((globalThis as Record<string, unknown>).__vesk_broadcastHmr as (msg: Record<string, unknown>) => void)({ type: 'css-update' });
              }
              LOG.info(`rebuilt (${filename}) — ${Date.now() - t0}ms`);
            } catch (e) {
              LOG.err(`rebuild error:`, (e as Error).message);
            }
          }, HMR_DEBOUNCE_MS);
        } else if (kind === 'css') {
          if (cssDebounceTimer) clearTimeout(cssDebounceTimer);
          cssDebounceTimer = setTimeout(async () => {
            try {
              if (fileExists) {
                rawCss = readFileSync(fullPath, 'utf-8');
              }
              const cssChanged = await rebuildTailwindCss();
              if (cssChanged && typeof (globalThis as Record<string, unknown>).__vesk_broadcastHmr === 'function') {
                ((globalThis as Record<string, unknown>).__vesk_broadcastHmr as (msg: Record<string, unknown>) => void)({ type: 'css-update' });
              }
              LOG.info('CSS rebuilt');
            } catch (e) {
              LOG.err(`CSS rebuild error:`, (e as Error).message);
            }
          }, HMR_DEBOUNCE_MS);
        } else if (kind === 'env') {
          if (debounceTimer) clearTimeout(debounceTimer);
          debounceTimer = setTimeout(async () => {
            const t0 = Date.now();
            try {
              bcast({ type: 'compiling' });
              ssrCompileCache.clear();
              apiWatchCache.clear();
              await fullRebuild();
              LOG.info(`env changed, full rebuild + reload (${filename}) — ${Date.now() - t0}ms`);
            } catch (e) {
              LOG.err(`env reload error:`, (e as Error).message);
            }
          }, HMR_DEBOUNCE_MS);
        } else if (kind === 'config' || kind === 'script') {
          // API routes compile per-request with an mtime-busted cache — no
          // rebuild needed, just invalidate. Everything else (non-API .ts/.js
          // helpers anywhere in the project, root scripts, middleware,
          // vesk.config/tsconfig/package.json) is read indirectly — by the
          // per-request SSR/API compile or the next client build — so the fix
          // is a warm full rebuild + reload. Cache-backed, so the watcher only
          // pays for the edited file.
          const isInApi = fullPath.includes('/api/');
          if (isInApi) {
            if (fileExists) apiWatchCache.set(fullPath, Date.now());
            return;
          }
          if (debounceTimer) clearTimeout(debounceTimer);
          debounceTimer = setTimeout(async () => {
            const t0 = Date.now();
            try {
              bcast({ type: 'compiling' });
              // A `.ts`/`.js`/config file is read indirectly — bundled into the
              // page module — so the SSR cache holds a result derived from it
              // under the PAGE's mtime. Nothing about the page changed, so the
              // cache must be dropped wholesale or SSR keeps serving the old
              // module. invalidateSsrCompile(fullPath) is a no-op here: this
              // path is not a key in the cache.
              ssrCompileCache.clear();
              await fullRebuild();
              LOG.info(`${kind === 'config' ? 'config' : 'script'} changed, full rebuild + reload (${filename}) — ${Date.now() - t0}ms`);
            } catch (e) {
              LOG.err(`rebuild error:`, (e as Error).message);
            }
          }, HMR_DEBOUNCE_MS);
        }
    };
    watchDirTree(watchDir);
  } catch (e) {
    LOG.warn('file watching unavailable, serving without auto-rebuild');
  }

  const hmrJsPath = join(runtimeDir, 'hmr-client.js');
  const hmrTsPath = join(runtimeDir, 'hmr-client.ts');
  const hmrClientPath = existsSync(hmrJsPath) ? hmrJsPath : (existsSync(hmrTsPath) ? hmrTsPath : null);

  function extractCompName(src: string): string | null {
    return resolveComponentName(src);
  }

  function relaxCspForDev(sec: Record<string, unknown> | undefined): Record<string, unknown> | undefined {
    if (!sec || sec.contentSecurityPolicy === false || sec.contentSecurityPolicy === 'off') return sec;
    let csp = sec.contentSecurityPolicy;
    if (csp === true) {
      csp = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; frame-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'";
    }
    if (typeof csp === 'string' && csp.includes("script-src 'self'")) {
      csp = csp.replace("script-src 'self'", "script-src 'self' 'unsafe-eval'");
    }
    return { ...sec, contentSecurityPolicy: csp };
  }

  let rateLimiter: { check: (ip: string) => boolean } | null = null;
  const security = relaxCspForDev(config.security as Record<string, unknown> | undefined);
  if (security?.rateLimit) {
    const rlConfig = security.rateLimit as Record<string, unknown>;
    rateLimiter = createRateLimiter({ windowMs: (rlConfig.windowMs as number) || 60000, max: (rlConfig.max as number) || 100 });
  }

  const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url || '/', `http://localhost:${port}`);
    const reqStart = Date.now();
    const reqHost = req.headers.host || `localhost:${port}`;
    (globalThis as Record<string, unknown>).__vesk_ssr_base_url = `http://127.0.0.1:${port}`;

    const logRequest = (status: number) => {
      if (url.pathname.startsWith('/_vesk')) return;
      LOG.request(req.method || 'GET', url.pathname, status, Date.now() - reqStart);
    };
    const rawCtx = buildRequestContext(req);
    if (security?.trustProxy) {
      applyTrustProxy(rawCtx, security.trustProxy as boolean | string);
    }

    if (rateLimiter) {
      const clientIp = (rawCtx.ip as string) || req.socket?.remoteAddress || 'unknown';
      if (!rateLimiter.check(clientIp)) {
        res.writeHead(429, {
          'Content-Type': 'application/json',
          'Retry-After': String(Math.ceil(((security?.rateLimit as Record<string, unknown>)?.windowMs as number || 60000) / 1000)),
        });
        res.end(JSON.stringify({ error: 'Too Many Requests', retryAfter: Math.ceil(((security?.rateLimit as Record<string, unknown>)?.windowMs as number || 60000) / 1000) }));
        return;
      }
    }

    const reqOrigin = req.headers['origin'] || '';
    const corsAllowed = corsHeaders(security || {}, reqOrigin, reqHost);
    if (corsAllowed['Access-Control-Allow-Origin'] && req.method === 'OPTIONS') {
      res.writeHead(204, { ...corsAllowed, 'Content-Length': '0' });
      res.end();
      return;
    }
    const origWriteHead = res.writeHead.bind(res);
    res.writeHead = ((statusCode: number, headers?: Record<string, string | number | string[]>) => {
      return origWriteHead(statusCode, { ...headers, ...corsAllowed } as Record<string, string | number | string[]>);
    }) as typeof res.writeHead;

    if (url.pathname === '/_vesk/runtime' || url.pathname === '/_vesk/runtime.js') {
      res.writeHead(200, { 'Content-Type': 'application/javascript' });
      res.end(runtimeBundle);
      return;
    }
    if (url.pathname === '/_vesk/dev-config.js') {
      res.writeHead(200, { 'Content-Type': 'application/javascript', 'Cache-Control': 'no-store' });
      res.end('globalThis.__vesk_chunk_timeout_ms = 120000;');
      return;
    }
    if (url.pathname === '/_vesk/client' || url.pathname === '/_vesk/client.js') {
      res.writeHead(200, { 'Content-Type': 'application/javascript' });
      res.end(clientBundle);
      return;
    }
    if (url.pathname.startsWith('/_vesk/static/') && url.pathname.endsWith('.js')) {
      let code = clientChunks.get(url.pathname);
      if (code === undefined) {
        // The client router preloads route chunks EAGERLY at boot, not just for
        // the route being visited, so a deferred body can be requested before
        // any page render has asked for it. Building on the request itself
        // closes that gap: 404 here would be logged by the browser as
        // "Failed to load chunk" and the route would never hydrate.
        const name = url.pathname.slice(url.pathname.lastIndexOf('/') + 1);
        const fullPath = routeFullPathForChunk(name);
        if (fullPath) {
          try {
            await ensureRouteChunk(fullPath);
          } catch (e) {
            LOG.err(`client chunk build failed for ${name}:`, (e as Error).message);
          }
          code = clientChunks.get(url.pathname);
        }
      }
      if (code !== undefined) {
        res.writeHead(200, { 'Content-Type': 'application/javascript', 'Cache-Control': 'no-store' });
        res.end(code);
        return;
      }
    }
    if (url.pathname === '/_vesk/ssr-data.js') {
      const token = url.searchParams.get('t') || '';
      const payload = ssrDataStore.get(token);
      if (payload) ssrDataStore.delete(token);
      res.writeHead(200, { 'Content-Type': 'application/javascript', 'Cache-Control': 'no-store' });
      res.end(buildSsrDataScript(payload));
      return;
    }
    if (url.pathname === '/_vesk/static/global.css') {
      res.writeHead(200, { 'Content-Type': 'text/css' });
      res.end(devGlobalCssContent);
      return;
    }
    if (url.pathname === '/_vesk/hmr' || url.pathname === '/_vesk/hmr.js') {
      if (hmrClientPath) {
        let hmrContent = readFileSync(hmrClientPath, 'utf-8');
        if (hmrClientPath.endsWith('.ts')) {
          hmrContent = stripCodeTypes(hmrContent);
        }
        res.writeHead(200, { 'Content-Type': 'application/javascript' });
        res.end(hmrContent);
        return;
      }
    }

    if (url.pathname.startsWith('/__vesk/')) {
      let body: unknown;
      try {
        body = await readBodyJson(req, maxBodyBytes);
      } catch (e) {
        if (errorStatusCode(e) === 413) {
          res.writeHead(413, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: e instanceof Error ? e.message : String(e) }));
          return;
        }
        throw e;
      }
      if (agentRouterMain) {
        const agentRes = await agentRouterMain.route(req.method || 'GET', url.pathname, body, url.search);
        if (agentRes) { writeDevPanelResponse(res, agentRes); return; }
      }
      // Resolve a client-side runtime failure (compiled-bundle coordinates from
      // the dev overlay) to the canonical HMR payload — same file/line +
      // codeframe + tips reporting as HMR compile errors.
      if (url.pathname === '/__vesk/error-resolve') {
        if ((req.method || 'GET') !== 'POST') {
          res.writeHead(405, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Method Not Allowed' }));
          return;
        }
        const payload = resolveDevErrorReport(body, { projectDir, appDir: appDirPath, routeTree });
        const secHeaders = security ? securityHeaders({ security }) : {};
        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...secHeaders });
        res.end(JSON.stringify(payload));
        return;
      }
      const devResponse = await devRouter.route(req.method || 'GET', url.pathname, body, url.search);
      if (devResponse) {
        writeDevPanelResponse(res, devResponse);
        return;
      }
    }

    if (url.pathname === '/_tailwind.html' || url.pathname === '/_tailwind' || url.pathname === '/_tailwind/') {
      if (!isTailwindActiveDev()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end('Tailwind docs are available in dev only when @vesk/plugin-tailwind is active.');
        return;
      }
      try {
        const html = await getTailwindDocsHtml();
        if (html) {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
          res.end(html);
          return;
        }
      } catch (e) {
        LOG.err(`tailwind docs error: ${(e as Error).message}`);
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(`Tailwind docs error: ${(e as Error).message}`);
        return;
      }
    }

    if (!devDocsArtifacts && intelligenceUrlRequested(intelligenceConfig(), url.pathname)) {
      await ensureIntelligenceArtifacts();
    }

    if (devDocsArtifacts) {
      const artifacts = devDocsArtifacts;
      const docsAsset = artifacts.docsAssets.find((asset) => asset.path === url.pathname);
      if (docsAsset && !matchUrl(routeTree, docsAsset.path)) {
        const publicAsset = resolveWithin(publicDir, docsAsset.path.slice(1));
        if (!publicAsset || !existsSync(publicAsset)) {
          res.writeHead(200, { 'Content-Type': docsAsset.contentType, 'Cache-Control': 'no-store' });
          res.end(docsAsset.content);
          return;
        }
      }
      if (artifacts.docsPath && artifacts.docsHtml && url.pathname === artifacts.docsPath && !matchUrl(routeTree, url.pathname)) {
        const docsFile = resolveWithin(publicDir, `${artifacts.docsPath.slice(1)}/index.html`);
        const directDocsFile = resolveWithin(publicDir, artifacts.docsPath.slice(1));
        if (!docsFile || !existsSync(docsFile)) if (!directDocsFile || !existsSync(directDocsFile)) {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
          res.end(artifacts.docsHtml);
          return;
        }
      }
      if (artifacts.openApiJsonPath && url.pathname === artifacts.openApiJsonPath) {
        res.writeHead(200, { 'Content-Type': mimeFor('openapi.json'), 'Cache-Control': 'no-store' });
        res.end(artifacts.openApiJson);
        return;
      }
      if (artifacts.openApiYamlPath && url.pathname === artifacts.openApiYamlPath) {
        res.writeHead(200, { 'Content-Type': mimeFor('openapi.yaml'), 'Cache-Control': 'no-store' });
        res.end(artifacts.openApiYaml);
        return;
      }
    }

    if (url.pathname !== '/') {
      const staticPath = url.pathname.length > 1 ? resolveWithin(publicDir, url.pathname.slice(1)) : null;
      if (staticPath && existsSync(staticPath) && statSync(staticPath).isFile()) {
        res.writeHead(200, { 'Content-Type': mimeFor(staticPath) });
        res.end(readFileSync(staticPath));
        return;
      }
    }

    const eventsCtx = makeEventCtx({
      request: new Request(`http://localhost:${port}${req.url || '/'}`, {
        headers: Object.fromEntries(toHeadersMap(req.headers)),
        method: req.method || 'GET',
      }),
      params: {},
      url,
      cookies: rawCtx.cookies,
    });
    // Seed the shared per-request context so pages rendered without a
    // middleware chain still see server-event locals.
    rawCtx.locals = eventsCtx.locals;
    (globalThis as Record<string, unknown>).__vesk_request = eventsCtx;
    try {
      await runEventHandlers(appEventsHandlers, 'onRequest', eventsCtx);
    } catch (e) {
      LOG.err(`onRequest error: ${(e as Error).message}`);
    }

    if (await handleActionRequest(req, res, { url, appDirPath, routeTree, security, maxBodyBytes: maxBodyBytes, plugins: getActiveDevPlugins() as VeskPlugin[] })) {
      return;
    }

    if (url.pathname === '/_vesk/middleware') {
      const targetPath = url.searchParams.get('path') || '/';
      const targetUrl = new URL(targetPath, 'http://localhost');
      const targetChain = collectMiddlewareChain(routeTree, targetUrl.pathname, appDirPath);
      const mwReq = new Request(targetUrl.href, { headers: Object.fromEntries(toHeadersMap(req.headers)), method: 'GET' });
      const mwResult = await executeMiddlewareChain(targetChain, mwReq, {}, {
        plugins: getActiveDevPlugins() as VeskPlugin[],
        onLast: async () => null,
      });
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      if (mwResult.response) {
        const location = mwResult.response.headers.get('location') || mwResult.response.headers.get('Location');
        res.end(JSON.stringify(location ? { redirect: location } : { allow: true }));
        return;
      }
      res.end(JSON.stringify(mwResult.rewriteUrl ? { rewrite: mwResult.rewriteUrl } : { allow: true }));
      return;
    }

    const mwChain = collectMiddlewareChain(routeTree, url.pathname, appDirPath);
    // A rewrite from middleware on an API path can target a page. The API
    // branch runs first, so record that middleware already ran and hand the
    // rewritten request to the page renderer below instead of re-running the
    // chain (and instead of returning the original API route's response).
    let mwRanForRewrite = false;
    let mwRewriteCtx: any = null;

    const apiDirPath = join(appDirPath, 'api');
    let devApiRoutes: ReturnType<typeof scanApiRoutes> | null = null;
    const getDevApiRoutes = (): ReturnType<typeof scanApiRoutes> => {
      if (!devApiRoutes) devApiRoutes = scanApiRoutes(apiDirPath);
      return devApiRoutes;
    };
    const isApiPathname = (pathname: string): boolean =>
      pathname === '/api' || pathname.startsWith('/api/');

    // Read a request body once for an API rewrite. The page renderer never
    // touches the socket first, so a page middleware that rewrites to an API
    // route still has to hand the target the original bytes.
    async function readDevApiBody(): Promise<{ buffer: Buffer | null; tooLarge: boolean }> {
      if (req.method === 'GET' || req.method === 'HEAD') return { buffer: null, tooLarge: false };
      try {
        const buffer = await readBody(req, maxBodyBytes);
        return { buffer: buffer.byteLength > 0 ? buffer : null, tooLarge: false };
      } catch (e) {
        if (errorStatusCode(e) === 413) return { buffer: null, tooLarge: true };
        throw e;
      }
    }

    async function dispatchDevApi(
      target: NonNullable<ReturnType<typeof matchApiUrl>>,
      locals: Record<string, unknown>,
      bodyBuffer?: Buffer | null,
    ): Promise<Response | null> {
      let body = bodyBuffer;
      if (body === undefined) {
        const read = await readDevApiBody();
        if (read.tooLarge) {
          return new Response(JSON.stringify({ error: `Request body exceeds limit (${maxBodyBytes} bytes)` }), {
            status: 413,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        body = read.buffer;
      }
      const targetUrl = `${url.origin}${url.pathname}${url.search}`;
      const webRequest = buildWebRequest(req, targetUrl, body && body.length ? new Uint8Array(body) : null, { params: target.params });
      return await executeApiRoute(
        target.node.filePath!,
        (req.method || 'GET').toUpperCase(),
        webRequest,
        target.params,
        locals,
        apiWatchCache,
        envEpoch,
      );
    }

    if (isApiPathname(url.pathname) && existsSync(apiDirPath)) {
      const apiRoutes = getDevApiRoutes();
      const apiMatch = matchApiUrl(apiRoutes, req.url || url.pathname);
      if (apiMatch) {
        let bodyBuffer: Buffer;
        try {
          bodyBuffer = await readBody(req, maxBodyBytes);
        } catch (e) {
          if (errorStatusCode(e) === 413) {
            logRequest(413);
            res.writeHead(413, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: `Request body exceeds limit (${maxBodyBytes} bytes)` }));
            return;
          }
          throw e;
        }
        const requestUrl = req.url ? `http://localhost:${port}${req.url.startsWith('/') ? req.url : '/' + req.url}` : url.href;
        let apiLocals: Record<string, unknown> = Object.assign({}, eventsCtx?.locals || (globalThis as Record<string, unknown>).__vesk_server_ctx || {});
        const dispatchApi = async (
          locals: Record<string, unknown>,
          target: { node: { filePath: string | null }; params: Record<string, string> } = apiMatch
        ): Promise<Response | null> => {
          const targetUrl = `${url.origin}${url.pathname}${url.search}`;
          const webRequest = buildWebRequest(req, targetUrl, bodyBuffer.length ? new Uint8Array(bodyBuffer) : null, { params: target.params });
          return await executeApiRoute(target.node.filePath!, (req.method || 'GET').toUpperCase(), webRequest, target.params, locals, apiWatchCache, envEpoch);
        };
        if (mwChain.length > 0) {
          const mwReq = new Request(requestUrl, { headers: Object.fromEntries(toHeadersMap(req.headers)), method: req.method || 'GET' });
          try {
            const mwResult = await executeMiddlewareChain(mwChain, mwReq, apiMatch.params, {
              plugins: getActiveDevPlugins() as VeskPlugin[],
              onLast: async (rewrite, mwCtx) => {
                const locals = Object.assign({}, apiLocals, mwCtx?.locals || {});
                if (rewrite) {
                  // Re-match against the rewritten URL: the original apiMatch
                  // was computed before middleware ran, so dispatching it here
                  // made next('/target') return the source route's response.
                  const targetUrl = new URL(rewrite, requestUrl);
                  url.pathname = targetUrl.pathname;
                  url.search = targetUrl.search;
                  const isApiTarget = isApiPathname(targetUrl.pathname);
                  const targetMatch = isApiTarget ? matchApiUrl(apiRoutes, targetUrl.pathname + targetUrl.search) : null;
                  if (targetMatch) {
                    return (await dispatchApi(locals, targetMatch)) ?? new Response(null, { status: 500 });
                  }
                  // Target is a page: leave response null so the API branch
                  // falls through to the page renderer below.
                  mwRanForRewrite = true;
                  mwRewriteCtx = mwCtx;
                  return null;
                }
                return (await dispatchApi(locals)) ?? new Response(null, { status: 500 });
              },
            });
            if (mwResult.response) {
              logRequest((mwResult.response as Response).status);
              await deliverMiddlewareResponse(res, mwResult.response);
              return;
            }
            apiLocals = mwResult.locals || apiLocals;
            // Propagate rewrite if any. The page renderer matches routes from
            // `url`, so this must happen before falling through.
            if (mwResult.rewriteUrl) {
              const targetUrl = new URL(mwResult.rewriteUrl, requestUrl);
              url.pathname = targetUrl.pathname;
              url.search = targetUrl.search;
            }
          } catch (e) {
            const err = e as Error & { name: string };
            if (err.name === 'NotFoundError') {
              res.writeHead(404, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ error: 'Not Found' }));
              return;
            }
            throw e;
          }
        }

        if (!mwRanForRewrite) {
          const response = mwChain.length > 0 ? null : await dispatchApi(apiLocals);
          if (!response) {
            res.writeHead(500, { 'Content-Type': 'text/plain' });
            res.end('API route returned no response');
            return;
          }
          logRequest(response.status);
          await deliverResponse(res, response);
          return;
        }
        // Fall through: the rewrite target is a page.
      }
    }

    const ctx = rawCtx;

    let match = matchUrl(routeTree, url.pathname);

    // Development used to return the 404 before touching the middleware chain,
    // unlike production (which runs it for every request). A root auth/session
    // middleware therefore silently stopped running the moment the URL did not
    // map to a page. Run the same onion here before choosing the boundary; a
    // rewrite may still turn this into a real page or API hit.
    if (!match && mwChain.length > 0 && req.method !== 'HEAD') {
      const noMatchReq = new Request(`http://localhost${url.pathname}${url.search}`, {
        headers: Object.fromEntries(toHeadersMap(req.headers)),
        method: req.method || 'GET',
      });
      let rewriteTarget: string | null = null;
      try {
        const mwResult = await executeMiddlewareChain(mwChain, noMatchReq, {}, {
          plugins: getActiveDevPlugins() as VeskPlugin[],
          onLast: async (rewrite: string | null) => {
            if (rewrite) rewriteTarget = rewrite;
            return null;
          },
        });
        if (mwResult.response) {
          logRequest((mwResult.response as Response).status);
          await deliverMiddlewareResponse(res, mwResult.response);
          return;
        }
        if (rewriteTarget) {
          const target = new URL(rewriteTarget, `http://localhost${url.pathname}${url.search}`);
          url.pathname = target.pathname;
          url.search = target.search;
          if (isApiPathname(target.pathname)) {
            const targetMatch = matchApiUrl(getDevApiRoutes(), target.pathname + target.search);
            const response = targetMatch
              ? await dispatchDevApi(targetMatch, Object.assign({}, mwResult.locals || {}))
              : new Response(null, { status: 404 });
            const finalResponse = response ?? new Response(null, { status: 500 });
            logRequest(finalResponse.status);
            await deliverResponse(res, finalResponse);
            return;
          }
          match = matchUrl(routeTree, url.pathname);
          if (match) mwRanForRewrite = true;
        }
      } catch (e) {
        const err = e as Error & { name: string };
        if (err.name === 'NotFoundError') {
          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Not Found' }));
          return;
        }
        throw e;
      }
    }

    if (!match) {
      // Nearest-boundary walk over the URL's directories, the same rule the
      // client router and prod server use: `app/admin/not-found.vsk` owns
      // `/admin/*`, the root file is only the fallback. Reading the root file
      // unconditionally made a hard load of `/admin/<unknown>` show the ROOT
      // page (or the framework's internal 404 when no root file existed)
      // while the SPA for the same URL showed the nested one.
      let notFoundHtml: string | null = null;
      const nfPath = resolveBoundaryFileForUrl(url.pathname, appDirPath, 'not-found.vsk');
      if (nfPath) {
        try {
          const nfSrc = readFileSync(nfPath, 'utf-8');
          const nfCompName = extractCompName(nfSrc) || 'NotFound';
          notFoundHtml = await renderFullPage(nfSrc, nfCompName, { params: {}, url: url.pathname }, new Map(), { hydrate: true, cssUrls: activeCssUrls(), security, externalDataScript: storeDataScript, sourcePath: nfPath, cached: cachedSsrCompile(ssrCompileCache, nfSrc, nfPath), plugins: getActiveDevPlugins() as VeskPlugin[] });
        } catch {}
      }
      logRequest(404);
      res.writeHead(404, { 'Content-Type': 'text/html' });
      // Boundary pages must boot the client router like every other SSR page.
      // Without the dev scripts the reloaded 404 page had no `window.
      // __vesk_router` at all: SPA navigation and back/forward then did
      // nothing (the URL moved, the DOM never did). Same injection the
      // NotFoundError branch below applies.
      res.end(notFoundHtml ? injectDevScripts(notFoundHtml) : renderDefaultNotFoundPage({ url: url.pathname }));
      return;
    }

    const urlParts = url.pathname.split('/').filter(Boolean);
    const cleanChain: RouteNode[] = [];
    let segIdx = 0;
    for (const node of match.nodes) {
      if (node.fullPath === '/') {
        cleanChain.push(node);
      } else if (!node.isGroup && (node.segmentCount as number) > 0) {
        if (segIdx < urlParts.length) {
          cleanChain.push(node);
          segIdx++;
        }
      } else {
        cleanChain.push(node);
      }
    }
    const matched = match;
    const forData = req.headers['x-vesk-data'] === '1';

    // Recompute the matched page chain after `next('/target')`. Middleware
    // runs after the original match was computed, so without this the renderer
    // kept serving the source page while the browser URL (and ctx.url) moved.
    function applyPageRewrite(rewrite: string): boolean {
      if (!match) return false;
      const target = new URL(rewrite, `http://localhost${url.pathname}${url.search}`);
      url.pathname = target.pathname;
      url.search = target.search;
      const nextMatch = matchUrl(routeTree, url.pathname);
      if (!nextMatch) return false;
      match.nodes = nextMatch.nodes;
      match.params = nextMatch.params;
      const parts = url.pathname.split('/').filter(Boolean);
      cleanChain.length = 0;
      let nextSeg = 0;
      for (const node of match.nodes) {
        if (node.fullPath === '/') {
          cleanChain.push(node);
        } else if (!node.isGroup && (node.segmentCount as number) > 0) {
          if (nextSeg < parts.length) {
            cleanChain.push(node);
            nextSeg++;
          }
        } else {
          cleanChain.push(node);
        }
      }
      return true;
    }

    // Route chunks are built on demand (see ensureRouteChunk) — but NOT here.
    // The chunk URL is published up front by the route tree, so the HTML can
    // render immediately; a browser request for a not-yet-built chunk builds
    // it on that request (see the /_vesk/static handler), which holds the
    // response instead of 404ing. Awaiting the build before rendering made
    // every first hard load wait on a compile before sending any HTML.

    async function renderSSR() {
      // Per-request SSR handoff isolation. renderPage (used for the
      // page+layout chain below) reuses a live __vsk_ssr_token/slot but never
      // cleans it up — only renderFullPage/renderPageStream own that cleanup.
      // Without a reset here, the previous request's slot survives in
      // currentSsrData() and every non-data route serializes a stale
      // ssr-data script (Test 18 leak: /about, /blog, ... all carried the
      // previous data route's payload). Fresh token + empty flat store per
      // request; deleted below so the next request starts clean. Mirrors the
      // adapter ssr-function.ts dataNavCleanup contract.
      const ssg = globalThis as Record<string, unknown>;
      ssg.__vsk_ssr_data = {};
      // During SSR, fetch() with a relative URL (e.g. '/api/student') throws
      // because undici requires an absolute URL and there is no browser
      // origin to resolve against. Wrap globalThis.fetch for the duration
      // of the SSR render so relative API calls resolve against the
      // request's origin — matching what the client does automatically.
      const origin = url.origin;
      const origFetch = globalThis.fetch;
      globalThis.fetch = async (input, init) => {
        if (typeof input === 'string' && input.startsWith('/')) {
          input = origin + input;
        }
        return origFetch(input, init);
      };
      // Fresh token per request, minted INSIDE the render scope: the token is
      // request-scoped (ssr-store.ts backs the global with AsyncLocalStorage),
      // so minting it out here would be dropped.
      let freshToken: string | undefined;
      try {
      return await withSsrStore(async () => {
      freshToken = resetSsrToken();
      const chain = cleanChain;
      let body = '';
      let head = '';
      let props: Record<string, unknown> | undefined;

      for (let i = chain.length - 1; i >= 0; i--) {
        const node = chain[i];
        const pageFilePath = resolve(appDirPath, node.sourceDir as string, 'page.vsk');
        const layoutFilePath = resolve(appDirPath, node.sourceDir as string, 'layout.vsk');

        if (i === chain.length - 1 && node.page && existsSync(pageFilePath)) {
          const src = readFileSync(pageFilePath, 'utf-8');
          const compName = extractCompName(src) || (node.page as string);
          const result = await renderPage(src, compName, { params: matched.params }, new Map(), { hydrate: true, sourcePath: pageFilePath, cached: cachedSsrCompile(ssrCompileCache, src, pageFilePath) });
          body = result.body;
          head = result.head || '';
          props = result.props;
        }

        if (node.layout && existsSync(layoutFilePath)) {
          const src = readFileSync(layoutFilePath, 'utf-8');
          const compName = extractCompName(src) || (node.layout as string);
          const result = await renderPage(src, compName, { children: body }, new Map(), { hydrate: true, sourcePath: layoutFilePath, cached: cachedSsrCompile(ssrCompileCache, src, layoutFilePath) });
          body = result.body;
          head = (result.head || '') + head;
        }
      }

      if (forData) {
        return { html: '', props: props || { params: matched.params }, head };
      }

      const hasLayout = chain.some(n => n.layout && existsSync(resolve(appDirPath, n.sourceDir as string, 'layout.vsk')));
      let html: string;
      if (hasLayout) {
        const ssrData = currentSsrData();
        const dataScripts = buildDataScripts(props, ssrData || {}, storeDataScript);
        const dataScriptBlock = dataScripts.length > 0 ? '\n' + dataScripts.join('\n') + '\n' : '';
        let secMeta = '';
        if (security) {
          if (security.referrerPolicy !== false) secMeta += `\t<meta name="referrer" content="${(security.referrerPolicy as string) || 'strict-origin-when-cross-origin'}" />\n`;
          if (security.contentSecurityPolicy !== false) secMeta += `\t<meta http-equiv="Content-Security-Policy" content="${((security.contentSecurityPolicy as string) || "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; frame-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'").split('"').join('&quot;')}" />\n`;
          if (security.autoEscape !== false) secMeta += '\t<!-- vesk: auto-escape enabled -->\n';
        }
        const lowerHeadBlock = (head || '').toLowerCase();
        const baseHeadBlock: string[] = [];
        if (!lowerHeadBlock.includes('charset')) baseHeadBlock.push('\t<meta charset="utf-8" />');
        if (!lowerHeadBlock.includes('viewport')) baseHeadBlock.push('\t<meta name="viewport" content="width=device-width, initial-scale=1" />');
        let headBlock = baseHeadBlock.join('\n') + (baseHeadBlock.length ? '\n' : '') + cssLinkTags() + secMeta + (head ? '\t' + head.split('\n').join('\n\t') + '\n' : '');
        headBlock = await applyHeadInjects(headBlock, { plugins: getActiveDevPlugins() as VeskPlugin[] }, { sourcePath: url.pathname });
        const streamingEnabled = (config as VeskConfig).streaming === true;
        html = `<!DOCTYPE html>\n<html>\n<head>\n${headBlock}${streamingEnabled ? '<script>globalThis.__vskResolveBoundary = function(id, html) { var t = document.querySelector(\'template[data-vsk-boundary="\' + id + \'"]\'); if (!t) return; var x = document.createElement(\'template\'); x.innerHTML = html; t.replaceWith(x.content); };</script>\n' : ''}</head>\n<body>\n<div id="root">\n${prettifyHtml(body)}\n</div>${dataScriptBlock}\n</body>\n</html>`;
        html = injectDevScripts(html);
        html = await applyHtmlPlugins(html, getActiveDevPlugins() as VeskPlugin[], { sourcePath: url.pathname });
      } else {
        const leaf = chain.find(n => n.page);
        if (leaf) {
          const src = readFileSync(resolve(appDirPath, leaf.sourceDir as string, 'page.vsk'), 'utf-8');
          const compName = extractCompName(src) || (leaf.page as string);
          html = await renderFullPage(src, compName, { params: matched.params }, new Map(), { hydrate: true, clientScriptUrl: '/_vesk/client.js', cssUrls: activeCssUrls(), security, externalDataScript: storeDataScript, sourcePath: resolve(appDirPath, leaf.sourceDir as string, 'page.vsk'), cached: cachedSsrCompile(ssrCompileCache, src, resolve(appDirPath, leaf.sourceDir as string, 'page.vsk')), plugins: getActiveDevPlugins() as VeskPlugin[] });
          html = html.replace('</body>', '\t<script type="module" src="/_vesk/hmr.js"></script>\n</body>');
          html = await applyHtmlPlugins(html, getActiveDevPlugins() as VeskPlugin[], { sourcePath: url.pathname });
        } else {
          throw new Error('No page or layout matched');
        }
      }
      return { html, props: props || { params: matched.params }, head };
      });
      } finally {
        const token = freshToken;
        globalThis.fetch = origFetch;
        dropSsrSlot(token);
        delete ssg[`__vsk_ssr_data_${token}`];
        delete ssg[`__vsk_ssr_promises_${token}`];
        delete ssg[`__vsk_ssr_failures_${token}`];
        // No token cleanup: the store is request-scoped and dies with the
        // scope, and deleting the global would drop its accessor.
        // Flat store is this request's scratch space (setSsrData mirrors here
        // because ALS writes can land forked). Drop it so the next request
        // can never settle from it via getSsrData's flat-mirror fallback.
        // renderFullPage already deleted it in its own finally — harmless.
        delete ssg.__vsk_ssr_data;
      }
    }

    function renderSSRStream() {
      // Same per-request isolation as renderSSR: the streamed layout path
      // renders via renderPage (no renderFullPage cleanup), so without a
      // fresh token/slot the previous request's data leaks into
      // currentSsrData() and every streamed non-data route carries a stale
      // ssr-data script. Token lives across the stream's yields; scoped()
      // below deletes it once iteration ends.
      const sst = globalThis as Record<string, unknown>;
      sst.__vsk_ssr_data = {};
      // During SSR, fetch() with a relative URL throws because undici requires
      // an absolute URL. Wrap globalThis.fetch for the duration of the stream.
      const origin = url.origin;
      const origFetchStream = globalThis.fetch;
      globalThis.fetch = async (input, init) => {
        if (typeof input === 'string' && input.startsWith('/')) {
          input = origin + input;
        }
        return origFetchStream(input, init);
      };
      async function* raw() {
      const chain = cleanChain;
      const hasLayout = chain.some(n => n.layout && existsSync(resolve(appDirPath, n.sourceDir as string, 'layout.vsk')));

      if (!hasLayout) {
        const leaf = chain.find(n => n.page);
        if (leaf) {
          const src = readFileSync(resolve(appDirPath, leaf.sourceDir as string, 'page.vsk'), 'utf-8');
          const compName = extractCompName(src) || (leaf.page as string);
          yield* renderPageStream(src, compName, { params: matched.params }, new Map(), { hydrate: true, streaming: (config as VeskConfig).streaming === true, clientScriptUrl: '/_vesk/client.js', cssUrls: activeCssUrls(), security, externalDataScript: storeDataScript, sourcePath: resolve(appDirPath, leaf.sourceDir as string, 'page.vsk'), cached: cachedSsrCompile(ssrCompileCache, src, resolve(appDirPath, leaf.sourceDir as string, 'page.vsk')), plugins: getActiveDevPlugins() as VeskPlugin[] });
        } else {
          throw new Error('No page or layout matched');
        }
        return;
      }

      let body = '';
      let head = '';
      let props: Record<string, unknown> | undefined;

      for (let i = chain.length - 1; i >= 0; i--) {
        const node = chain[i];
        const pageFilePath = resolve(appDirPath, node.sourceDir as string, 'page.vsk');
        const layoutFilePath = resolve(appDirPath, node.sourceDir as string, 'layout.vsk');

        if (i === chain.length - 1 && node.page && existsSync(pageFilePath)) {
          const src = readFileSync(pageFilePath, 'utf-8');
          const compName = extractCompName(src) || (node.page as string);
          const result = await renderPage(src, compName, { params: matched.params }, new Map(), { hydrate: true, sourcePath: pageFilePath, cached: cachedSsrCompile(ssrCompileCache, src, pageFilePath) });
          body = result.body;
          head = result.head || '';
          props = result.props;
        }

        if (node.layout && existsSync(layoutFilePath)) {
          const src = readFileSync(layoutFilePath, 'utf-8');
          const compName = extractCompName(src) || (node.layout as string);
          const result = await renderPage(src, compName, { children: body }, new Map(), { hydrate: true, sourcePath: layoutFilePath, cached: cachedSsrCompile(ssrCompileCache, src, layoutFilePath) });
          body = result.body;
          head = (result.head || '') + head;
        }
      }

      const headParts: string[] = [];
      const cssTags = cssLinkTags();
      if (cssTags) headParts.push(cssTags.trimEnd());
      if (security) {
        if (security.referrerPolicy !== false) headParts.push(`\t<meta name="referrer" content="${(security.referrerPolicy as string) || 'strict-origin-when-cross-origin'}" />`);
        if (security.contentSecurityPolicy !== false) headParts.push(`\t<meta http-equiv="Content-Security-Policy" content="${((security.contentSecurityPolicy as string) || "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; frame-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'").split('"').join('&quot;')}" />`);
        if (security.autoEscape !== false) headParts.push('\t<!-- vesk: auto-escape enabled -->');
      }
      if (head) headParts.push('\t' + head.split('\n').join('\n\t'));
      const lowerStream = (head || '').toLowerCase();
      const baseStream: string[] = [];
      if (!lowerStream.includes('charset')) baseStream.push('\t<meta charset="utf-8" />');
      if (!lowerStream.includes('viewport')) baseStream.push('\t<meta name="viewport" content="width=device-width, initial-scale=1" />');
      headParts.unshift(...baseStream);
      yield '<!DOCTYPE html>\n<html>\n<head>\n';
      yield (await applyHeadInjects(headParts.join('\n'), { plugins: getActiveDevPlugins() as VeskPlugin[] }, { sourcePath: url.pathname })) + '\n';
      yield '</head>\n<body>\n<div id="root">\n';
      yield prettifyHtml(body);
      yield '\n</div>\n';
      const ssrData = currentSsrData();
      const dataScripts = buildDataScripts(props, ssrData || {}, storeDataScript);
      if (dataScripts.length > 0) yield dataScripts.join('\n') + '\n';
      // The streamed document must carry the client bundle (mirrors the
      // buffered renderSSR path via injectDevScripts) or the page can never
      // hydrate — the sender below only appends hmr.js.
      yield '\t<script type="module" src="/_vesk/client.js"></script>\n</body>\n</html>';
      }

      const gen = raw();
      // One store for the whole stream, not one per chunk: `next()` is driven by
      // the consumer, so a fresh withSsrStore per pull would mint a new token
      // each time, orphan the slots written by earlier chunks, and make the
      // currentSsrData() merge above read an untouched slot — the page would
      // stream with an empty ssr-data script.
      const streamStore = createSsrStore();
      async function* scoped() {
        try {
        let result: IteratorResult<string, void>;
        do {
          result = (await withSsrStoreOf(streamStore, () => gen.next())) as IteratorResult<string, void>;
          if (!result.done) yield result.value;
        } while (!result.done);
        } finally {
          const token = streamStore.token;
          globalThis.fetch = origFetchStream;
          dropSsrSlot(token);
          if (token) {
            delete sst[`__vsk_ssr_data_${token}`];
            delete sst[`__vsk_ssr_promises_${token}`];
            delete sst[`__vsk_ssr_failures_${token}`];
          }
          // No token cleanup: it lives in the stream's store, and deleting the
          // global would drop the request-scoped accessor.
          delete sst.__vsk_ssr_data;
        }
      }
      return scoped();
    }

    let mwLocals: Record<string, unknown> = {};
    try {
      if (mwChain.length > 0 && !mwRanForRewrite) {
        const mwReq = new Request(`http://localhost${url.pathname}${url.search}`, {
          headers: Object.fromEntries(toHeadersMap(req.headers)),
          method: req.method || 'GET',
        });
        const mwResult = await executeMiddlewareChain(mwChain, mwReq, match.params, {
          plugins: getActiveDevPlugins() as VeskPlugin[],
          onLast: async (rewrite: string | null, mwCtx: any) => {
            if (rewrite) {
              const target = new URL(rewrite, `http://localhost${url.pathname}${url.search}`);
              url.pathname = target.pathname;
              url.search = target.search;
              // A page middleware can rewrite into the API namespace. The page
              // renderer has no API branch, so dispatch the target handler here
              // instead of turning a valid rewrite into a 404.
              if (isApiPathname(target.pathname)) {
                const targetMatch = matchApiUrl(getDevApiRoutes(), target.pathname + target.search);
                if (!targetMatch) {
                  return new VeskResponse(renderDefaultNotFoundPage({ url: url.pathname }), {
                    status: 404,
                    headers: { 'Content-Type': 'text/html; charset=utf-8' },
                  });
                }
                const locals = Object.assign({}, eventsCtx?.locals || {}, mwCtx?.locals || {});
                return (await dispatchDevApi(targetMatch, locals)) ?? new Response(null, { status: 500 });
              }
              if (!applyPageRewrite(rewrite)) {
                return new VeskResponse(renderDefaultNotFoundPage({ url: url.pathname }), {
                  status: 404,
                  headers: { 'Content-Type': 'text/html; charset=utf-8' },
                });
              }
            }
            // mwCtx is the middleware context with correct locals/cookies/url.
            // executeMiddlewareChain already sets globalThis.__vesk_request to mwCtx
            // during the call, so we just render without overriding it.
            // Fall back to ctx only if mwCtx is missing (backward compat).
            const prev = (globalThis as Record<string, unknown>).__vesk_request;
            if (mwCtx && !(prev as any)?.locals) {
              (globalThis as Record<string, unknown>).__vesk_request = mwCtx;
            }
            try {
              try {
                const rendered = await renderSSR();
                const secHeaders = security ? securityHeaders({ security }) : {};
                if (forData) {
                  return new VeskResponse(JSON.stringify({ path: url.pathname, params: match.params, props: rendered.props, head: rendered.head }), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', Vary: 'x-vesk-data', ...secHeaders } });
                }
                return new VeskResponse(rendered.html, { headers: { 'Content-Type': 'text/html', ...secHeaders } });
              } catch (e) {
                const msg = e instanceof Error ? e.message : String(e);
                if (forData) {
                  const code = errorStatusCode(e);
                  return new VeskResponse(JSON.stringify({ error: msg, statusCode: code }), { status: code, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', Vary: 'x-vesk-data' } });
                }
                throw e;
              }
            } finally {
              (globalThis as Record<string, unknown>).__vesk_request = prev;
            }
          },
        });
        mwLocals = mwResult.locals;
        if (mwResult.response) {
          logRequest((mwResult.response as Response).status);
          await deliverMiddlewareResponse(res, mwResult.response);
          return;
        }
      } else {
        const prev = (globalThis as Record<string, unknown>).__vesk_request;
        (globalThis as Record<string, unknown>).__vesk_request = mwRewriteCtx || ctx;
        try {
          const secHeaders = security ? securityHeaders({ security }) : {};
          if (forData) {
            try {
              const rendered = await renderSSR();
              logRequest(200);
              res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', Vary: 'x-vesk-data', ...secHeaders });
              res.end(JSON.stringify({ path: url.pathname, params: match.params, props: rendered.props, head: rendered.head }));
            } catch (e) {
              const msg = e instanceof Error ? e.message : String(e);
              logRequest(500);
              res.writeHead(500, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', Vary: 'x-vesk-data', ...secHeaders });
              res.end(JSON.stringify({ error: msg }));
            }
            return;
          }
          // Buffer the stream before touching the socket: a mid-render throw
          // (e.g. `X is not defined`) must land in the catch below as a
          // unified 500 dev page, not as a truncated 200 + ERR_HTTP_HEADERS_SENT
          // crash. Dev favors the overlay over TTFB; prod streams untouched.
          const chunks: string[] = [];
          for await (const chunk of renderSSRStream()) chunks.push(chunk);
          const html = injectDevScripts(chunks.join(''));
          logRequest(200);
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', ...secHeaders });
          res.end(html);
        } finally {
          (globalThis as Record<string, unknown>).__vesk_request = prev;
        }
        return;
      }
    } catch (e) {
      const err = e as Error & { name: string; status?: number; url?: string; stack?: string };
      if (err.name === 'Redirect') {
        const status = err.status || 302;
        logRequest(status);
        res.writeHead(status, { Location: err.url });
        res.end(`<!DOCTYPE html><html><body><a href="${err.url}">Redirect</a></body></html>`);
      } else if (err.name === 'NotFoundError') {
        let notFoundHtml: string | null = null;
        if (match && match.nodes) {
          for (let i = match.nodes.length - 1; i >= 0; i--) {
            const node = match.nodes[i];
            if (node.notFound) {
              const nfPath = resolve(appDirPath, node.sourceDir as string, 'not-found.vsk');
              if (existsSync(nfPath)) {
                try {
                  const nfSrc = readFileSync(nfPath, 'utf-8');
                  const nfCompName = extractCompName(nfSrc) || (node.notFound as string);
                  const html = await renderFullPage(nfSrc, nfCompName, { params: match.params, url: url.pathname }, new Map(), { hydrate: true, cssUrls: activeCssUrls(), security, externalDataScript: storeDataScript, sourcePath: nfPath, cached: cachedSsrCompile(ssrCompileCache, nfSrc, nfPath), plugins: getActiveDevPlugins() as VeskPlugin[] });
                  notFoundHtml = injectDevScripts(html);
                } catch {}
              }
              break;
            }
          }
        }
        logRequest(404);
        res.writeHead(404, { 'Content-Type': 'text/html' });
        res.end(notFoundHtml || renderDefaultNotFoundPage({ url: url.pathname }));
      } else {
        // SSR runtime failure — report it exactly like an HMR compile error:
        // resolve the throw to its `.vsk` file/line + codeframe + tips, replay
        // it over the HMR socket (overlay + Errors panel + state endpoint),
        // and hand the same detail to `error.vsk` instead of a bare message +
        // compiled-bundle stack.
        let devPayload: HmrErrorPayload | null = null;
        try {
          devPayload = resolveRuntimeErrorPayload(err, devErrorContextForMatch(match, appDirPath, projectDir, routeTree));
        } catch {
          devPayload = null;
        }
        if (devPayload) {
          // NOTE: intentionally NOT persisted to devLastError. That slot is
          // the compile-error state machine (set on bundle failure, cleared
          // on successful rebuild, replayed to new WS connections + the state
          // endpoint). An SSR throw is route-specific: persisting it made
          // every later page (e.g. / after /store/boom) poll the stale
          // payload via /__vesk/hmr/state and show its overlay on the wrong
          // route. The failing request still surfaces live: WS broadcast
          // below (open tabs), the rendered error.vsk page, and the
          // vesk-ssr-error marker (boot overlay via error-resolve).
          recordDiagnostic({
            severity: 'error',
            code: 'SSR_RUNTIME',
            file: devPayload.file || null,
            line: devPayload.line,
            column: devPayload.column,
            message: devPayload.code ? `[${devPayload.code}] ${devPayload.message}` : devPayload.message,
            hint: (devPayload.tips && devPayload.tips[0]) || null,
          });
          if (typeof (globalThis as Record<string, unknown>).__vesk_broadcastHmr === 'function') {
            ((globalThis as Record<string, unknown>).__vesk_broadcastHmr as (msg: Record<string, unknown>) => void)({
              type: 'error',
              ...devPayload,
            });
          }
        }
        let errorHtml: string | null = null;
        if (match && match.nodes) {
          for (let i = match.nodes.length - 1; i >= 0; i--) {
            const node = match.nodes[i];
            if (node.error) {
              const errPath = resolve(appDirPath, node.sourceDir as string, 'error.vsk');
              if (existsSync(errPath)) {
                try {
                  const errSrc = readFileSync(errPath, 'utf-8');
                  const errCompName = extractCompName(errSrc) || (node.error as string);
                  const errProps = {
                    error: err.message,
                    stack: err.stack,
                    statusCode: errorStatusCode(err),
                    url: url.pathname,
                    ...(devPayload
                      ? {
                          code: devPayload.code,
                          file: devPayload.file,
                          line: devPayload.line,
                          column: devPayload.column,
                          tips: devPayload.tips,
                          suggestions: devPayload.suggestions,
                          nextSteps: devPayload.nextSteps,
                        }
                      : {}),
                  };
                  const html = await renderFullPage(errSrc, errCompName, errProps, new Map(), { hydrate: true, cssUrls: activeCssUrls(), security, externalDataScript: storeDataScript, sourcePath: errPath, plugins: getActiveDevPlugins() as VeskPlugin[] });
                  errorHtml = injectDevScripts(html);
                } catch (e2) {
                  LOG.err(`error page render failed:`, (e2 as Error).message);
                }
              }
              break;
            }
          }
        }
        const errCode = errorStatusCode(err);
        // The fallback error page must carry the dev script pair too — without
        // it a refresh of a broken page gets no overlay and no HMR socket, so
        // the fix never reaches the tab (full refresh required). Bake the SSR
        // marker in so hmr-client pops the overlay on load.
        const fallbackHtml = errorHtml || injectDevScripts(renderDevErrorPage(
          devPayload || { file: '', line: null, column: null, message: err.message, stack: err.stack },
          { status: errCode, url: url.pathname },
        ));
        logRequest(errCode);
        if (devPayload && devPayload.file) {
          LOG.err(`[vsk:error] ${url.pathname} — ${formatErrorLocation(devPayload)} — ${devPayload.message}`);
        } else {
          LOG.err(`[vsk:error] ${url.pathname} — ${err.message}`);
        }
        // Headers may already be on the wire if an earlier branch started the
        // response (streaming, middleware). A second writeHead throws
        // ERR_HTTP_HEADERS_SENT and kills the dev server — never do that.
        if (res.headersSent || res.writableEnded) {
          try { res.end(); } catch { /* socket already gone */ }
          return;
        }
        res.writeHead(errCode, { 'Content-Type': 'text/html' });
        res.end(injectSsrErrorMarker(fallbackHtml, err));
      }
    }
  });

  devServerRef = server;

  try {
    await reloadAppEvents();
  } catch (e) {
    LOG.err(`events load error: ${(e as Error).message}`);
  }

  try {
    await runAppStart(true);
  } catch (e) {
    LOG.err(`boot onStart error: ${(e as Error).message}`);
  }

  server.on('error', (e: NodeJS.ErrnoException) => {
    if (e.code === 'EADDRINUSE') {
      LOG.err(`port ${port} is already in use — is another vesk dev server running?`);
      process.exit(1);
    }
    throw e;
  });

  server.listen(port, bindHost, () => {
    LOG.ok(`dev server at ${LOG.cyan}http://localhost:${port}${LOG.reset} ${LOG.dim}(listening on ${bindHost})${LOG.reset}`);
    if (bindHost === '0.0.0.0' || bindHost === '::') {
      for (const ip of networkIPv4Addresses()) {
        LOG.ok(`network:   ${LOG.cyan}http://${ip}:${port}${LOG.reset}`);
      }
    }
    const docsPath = resolveDevIntelligencePaths(intelligenceConfig()).docsPath;
    if (docsPath) {
      LOG.ok(`api docs live at ${LOG.cyan}http://localhost:${port}${docsPath}${LOG.reset}`);
    }
    const routes = collectRoutePaths(routeTree);
    const pageCount = countPages(routeTree);
    const apiCount = countFilesNamed(join(appDirPath, 'api'), 'route.ts');
    LOG.info(`${projectDir}`);
    LOG.info(`${pageCount} page${pageCount === 1 ? '' : 's'}: ${routes.join(', ') || '(none)'}`);
    if (apiCount > 0) LOG.info(`${apiCount} api route${apiCount === 1 ? '' : 's'} (app/api)`);
  });

  /**
   * Startup defers route chunks (see ensureRouteChunk), so a first visit to a
   * route waits on a cold compile. Building every route eagerly here was worse
   * than the problem: each build runs the whole compiler and blocks the event
   * loop, so a warm-up walk over a large app starves the very requests it is
   * meant to speed up (and can wedge startup on a dead toolchain service).
   * Chunks are therefore built only on demand; the client holds the chunk
   * request open with a generous timeout, and each successful build is
   * persisted so a restart restores a warm session.
   */

  updateSourceMapping();

  const hmrClients = new Set<import('ws').WebSocket>();
  const wss = new WebSocketServer({ noServer: true });
  wss.on('connection', (ws) => {
    hmrClients.add(ws);
    ws.on('close', () => hmrClients.delete(ws));
    // Replay the last compile error to every connected page. A refresh drops
    // the in-memory overlay state, so without this the error (and its red
    // codeframe) would silently vanish until the next rebuild.
    if (devLastError) {
      const msg = JSON.stringify({ type: 'error', ...devLastError, nonce: hmrNonce });
      if (ws.readyState === 1) ws.send(msg);
    }
  });
  server.on('upgrade', (req, socket, head) => {
    // Origin-checked: cross-site pages always attach Origin to WS handshakes
    if (req.url === '/_vesk/hmr' && isAllowedWsUpgrade(req.headers as Record<string, unknown>)) {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    } else {
      socket.destroy();
    }
  });

  // Nonce gating the client-side HMR eval hook (see appendHmrGlobals) — the
  // nonce is broadcast with every update and checked before eval runs.
  const hmrNonce = randomToken(16);
  (globalThis as Record<string, unknown>).__vesk_hmr_nonce = hmrNonce;

  (globalThis as Record<string, unknown>).__vesk_broadcastHmr = (update: Record<string, unknown>) => {
    const msg = JSON.stringify({ ...update, nonce: hmrNonce });
    for (const ws of hmrClients) {
      if (ws.readyState === 1) ws.send(msg);
    }
  };

  // ── Console streaming to devtool ────────────────────────────────────────
  // Intercept server-side console.log/warn/error/info/debug and forward them
  // to connected devtool clients over the HMR WebSocket so they appear in
  // the devtool Log tab. Gated by `logs` in vesk.config.
  const logsCfg = (config as Record<string, unknown>)?.logs;
  const logsEnabled = logsCfg !== false;
  const logsLevels: Record<string, boolean> =
    typeof logsCfg === 'object' && logsCfg !== null
      ? { log: true, warn: true, error: true, info: true, debug: true, ...logsCfg as Record<string, boolean> }
      : { log: true, warn: true, error: true, info: true, debug: true };

  if (logsEnabled) {
    const origFns: Record<string, (...args: unknown[]) => void> = {};
    for (const lvl of ['log', 'warn', 'error', 'info', 'debug'] as const) {
      origFns[lvl] = console[lvl].bind(console);
      console[lvl] = (...args: unknown[]) => {
        origFns[lvl](...args);
        if (!logsLevels[lvl]) return;
        const msg = JSON.stringify({ type: 'console', level: lvl, message: args.map(String).join(' '), nonce: hmrNonce });
        for (const ws of hmrClients) {
          if (ws.readyState === 1) ws.send(msg);
        }
      };
    }
  }

  let stopping = false;
  const shutdown = (signal: string) => {
    if (stopping) return;
    stopping = true;
    LOG.info(`dev server: ${signal} — stopping`);
    if (intelligenceWorker) {
      const worker = intelligenceWorker;
      intelligenceWorker = null;
      void worker.terminate();
    }
    void (async () => {
      try {
        await runAppStop(true);
      } catch (e) {
        LOG.err(`shutdown onStop error: ${(e as Error).message}`);
      }
      server.close(() => process.exit(0));
    })();
    setTimeout(() => process.exit(0), 3000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  await new Promise(() => {});
}

/**
 * Bake the `vesk-ssr-error` marker into a dev error page so hmr-client can
 * pop the error overlay on load (the HMR channel only reports compile
 * errors — an SSR failure served as a page would otherwise stay silent).
 * Mirrors the marker convention in adapter hmr/ssr-function SSR paths.
 */
export function injectSsrErrorMarker(html: string, err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  const marker = `<!--vesk-ssr-error:${encodeURIComponent(msg || 'Internal Server Error')}-->`;
  const bodyIdx = html.indexOf('<body');
  if (bodyIdx >= 0) {
    const end = html.indexOf('>', bodyIdx);
    if (end >= 0) return html.slice(0, end + 1) + marker + html.slice(end + 1);
  }
  return marker + html;
}

function buildRequestContext(req: IncomingMessage): {
  headers: Record<string, string>;
  url: string | undefined;
  method: string;
  cookies: MiddlewareCookies;
  locals: Record<string, unknown>;
  ip?: string;
} {
  const headers = Object.fromEntries(toHeadersMap(req.headers));
  const cookies = parseCookies(req.headers.cookie || '');
  return { headers, url: req.url, method: req.method || 'GET', cookies, locals: {}, ip: undefined };
}
