import type { IRRoot } from '@vesk/compiler/src/ir';

// Canonical shared types live in @vesk/types — re-exported here so existing
// `@vesk/compiler/src/types` imports keep working.
export type {
  RouteNode,
  ApiRouteNode,
  MiddlewareContext,
  MiddlewareCookies,
  ServerEventContext,
  VeskEventHandlers,
  VeskPlugin,
  PhpModuleBinding,
  PhpModuleMap,
  PhpPluginContext,
  PhpPluginOutput,
  PhpPluginContribution,
  VeskCors,
  VeskRateLimit,
  VeskSecurityPreset,
  VeskSecurity,
  VeskConfig,
  VeskLogsConfig,
  VeskDocsAuthConfig,
  VeskDocsSecuritySchemeConfig,
  MdConfig,
  MdHtmlMode,
  MdProps,
  MarkdownOptions,
  MdHtmlWarning,
  VeskLeafComponent,
  VeskPrimitiveComponent,
  VeskTaggedLeafComponent,
  VeskComponentRegistry,
  VeskScope,
  MiddlewareEntry,
  MiddlewareChainOptions,
  RenderPageResult,
  SSGResult,
  DataScriptPayload,
  ExternalDataScript,
  Tracked,
  Resource,
  UseFetchOptions,
  UseFetchStreamOptions,
  SsrDataSink,
  VeskResponse,
  VeskHeaders,
  PreviousRouteInfo,
  PreviousRouteSource,
  SetCookieOptions,
  FormDataRecord,
  TypedFormHelpers,
  TypedQueryHelpers,
  TypedParamHelpers,
  TypedRequestHelpers,
  IntelligenceCertainty,
  IntelligenceSourceLocation,
  IntelligenceProvenance,
  VeskIntelligenceConfig,
  VeskDocsConfig,
  VeskDocsOpenApiConfig,
  ManifestIntelligenceInfo,
  GeneratedDocsAsset,
} from '@vesk/types';

export interface CompileFileResult {
  ir: IRRoot;
  componentMap: Map<string, Function>;
  __vesk: Record<string, unknown>;
  /**
   * Source of a static `export const metadata`, hoisted from the IR so a
   * precompiled (source-less) render can still serialize the head.
   */
  metadataSource?: string | null;
}

export interface FullPageOptions {
  cssUrl?: string;
  cssUrls?: string[];
  clientScriptUrl?: string;
  /**
   * SRI digest for `clientScriptUrl` (`sha384-<base64>`). A production build
   * passes the digest of the exact bundle it emitted, so the tag cannot execute
   * anything but the built bytes. Omitted in dev, where the URL is rewritten on
   * every edit and a digest would block it.
   */
  clientScriptIntegrity?: string;
  pageHead?: string;
  security?: import('@vesk/types').VeskSecurity;
  __vesk?: Record<string, unknown>;
  hydrate?: boolean;
  /**
   * Markerless (structural) hydration: SSR emits ordinary application HTML
   * with no hydration comments and no `data-vsk-*` attributes; the client
   * walks plain elements positionally. This is the DEFAULT. Pass
   * `markerless: false` to restore legacy marker emission. Only takes effect
   * when `hydrate` is true.
   */
  markerless?: boolean;
  streaming?: boolean;
  sourcePath?: string;
  externalDataScript?: import('@vesk/types').ExternalDataScript;
  cached?: CompileFileResult;
  /**
   * Active plugins whose `onHead`/`onHtml` hooks run live against this
   * document. Used by dev servers and build/SSG, where plugin objects exist
   * in-process. Prod SSR uses the build-time-baked {@link headExtra} instead.
   */
  plugins?: import('@vesk/types').VeskPlugin[];
  /**
   * Build-time-baked head snippet produced by active `onHead` plugins. Merged
   * into the rendered head (page wins over extras) when no live `plugins` are
   * available — the prod SSR path.
   */
  headExtra?: string;
}

export const VESK_BUILTINS = [
  'useFetch', 'useRouter', 'useParams', 'usePathname', 'useSearchParams',
  'useNavigate', 'useHead', 'useTitle',
  'Form', 'Field', 'Link', 'NavLink', 'Outlet',
  'Image', 'Portal',
  'Experiment',
  'LoadingIndicator', 'useLoadingIndicator',
  'defineAction',
  'required', 'email', 'minLength', 'maxLength', 'pattern', 'custom',
  'track', 'get', 'set', 'derived', 'effect', 'batch', 'untrack',
  'cookies', 'headers', 'locals',
  'VeskResponse', 'VeskRequest', 'ServerRequest', 'ServerResponse',
  'redirect', 'permanentRedirect', 'notFound',
] as const;

export type VeskBuiltin = typeof VESK_BUILTINS[number];
