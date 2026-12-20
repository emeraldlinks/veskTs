export { track, get, set, untrack, peek_tracked as peek, derived, flush_sync as flushSync, tick, schedule_update, queue_microtask, active_block, set_active_block, set_active_component, is_mutating_allowed, tracking, teardown, run_block, run_teardown, create_component_ctx, push_component, pop_component, with_block, with_scope, scope, safe_scope, set_tracking, set_active_reaction, is_block_dirty, destroy_non_branch_children, disable_scoped_flush, on_destroy } from '@vesk/runtime/src/ripple-runtime';
export { TrackedArray, tracked_array, tracked_array_from, tracked_array_of, tracked_array_from_async } from '@vesk/runtime/src/tracked-array';
export { TrackedObject, tracked_object } from '@vesk/runtime/src/tracked-object';
export { TrackedMap, tracked_map } from '@vesk/runtime/src/tracked-map';
export { TrackedSet, tracked_set } from '@vesk/runtime/src/tracked-set';
export { snapshot } from '@vesk/runtime/src/tracked-proxy';
export { effect, user_effect, region_effect, block, branch, root, render, pre_effect, destroy_block, destroy_block_children, pause_block, resume_block, is_destroyed, unlink_block, create_try_block, boundary_fn_running_block } from '@vesk/runtime/src/ripple-blocks';
export { hydrate, hydrateViewport, hydrateIdle, hydrateOnInteraction, needsHydration, hydrationCount, createHydrateWalker, collectVskMarkers, reactiveProps, __vesk_component, __vesk_ensure_delegate, hydrateInitial, assertFullyHydrated, auditHydration, setHydrateDevMode, setHydrateStrict, isHydrateStrict, onHydrationMismatch, reportHydrationIssue, bumpNavEpoch, isVskMarkerText, parseVskMarker } from '@vesk/runtime/src/hydrate';
export { createLayoutSlot, trackSlotContent, auditLayoutSlots, LAYOUT_SLOT_OPEN, LAYOUT_SLOT_CLOSE } from '@vesk/runtime/src/layout';
export type { LayoutSlot, LayoutSlotAudit, SlotIdentity } from '@vesk/runtime/src/layout';
export type { HydrationReport, HydrationIssue, HydrationIssueKind, HydrationMismatchHandler, DeferredHydrationOptions, IdleHydrationOptions, InteractionHydrationOptions, ViewportHydrationHandle } from '@vesk/runtime/src/hydrate';
export { createRouter, createFileRouter, Outlet, Link, NavLink, useNavigate, useParams, usePathname, useSearchParams, useRouter, buildRouteTree, defineRoute, Redirect, redirect, permanentRedirect, notFound, NotFoundError, ensureChunk, matchRoute } from '@vesk/runtime/src/router';
export { PREVIOUS_ROUTE_HEADER, RETURN_TO_HEADER, PREVIOUS_ROUTE_QUERY_KEYS, sanitizePreviousRoute, resolvePreviousRoute } from '@vesk/runtime/src/previous-route';
export type { PreviousRouteInfo, PreviousRouteSource } from '@vesk/types';
export { getNetworkState, watchNetwork } from '@vesk/runtime/src/network';
export type { NetworkState, EffectiveType } from '@vesk/runtime/src/network';
export { bindValue, bindChecked, bindGroup } from '@vesk/runtime/src/bindings';
export { applyStyle, styleText } from '@vesk/runtime/src/style';
export type { StyleInput } from '@vesk/runtime/src/style';
export { createContext, createLocals, Context, getActiveComponent, setActiveComponent, type Locals } from '@vesk/runtime/src/context';
export { createResource, setSsrData, clearSsrData, resolveSsrResources, useFetch, HttpError, TimeoutError, mutate } from '@vesk/runtime/src/resource';
export { Portal } from '@vesk/runtime/src/portal';
export { reconcile, reconcileHydrated } from '@vesk/runtime/src/reconcile';
export { JsonLd, ArticleSchema, ProductSchema, FAQPageSchema, BreadcrumbListSchema, OrganizationSchema, LocalBusinessSchema, VideoSchema } from '@vesk/runtime/src/seo';
export { Image } from '@vesk/runtime/src/image';
export { Experiment } from '@vesk/runtime/src/experiment';
export { Form, Field, required, email, minLength, maxLength, pattern, custom } from '@vesk/runtime/src/form';
export { Md } from '@vesk/runtime/src/md';
export { Show, For, Switch, Match, Pending } from '@vesk/runtime/src/headless';
export { primitive, leaf, isPrimitive, isLeaf, isVeskComponent, toDomNode, rerenderNode } from '@vesk/runtime/src/primitive';
export type { VeskLeafComponent, VeskPrimitiveComponent, VeskTaggedLeafComponent, VeskComponentRegistry, VeskScope } from '@vesk/types';

/**
 * Request-scoped locals for the current request. On the client there is no
 * request context, so this always returns an empty object. Use
 * `locals<{ user: User }>()` to read typed locals in server-rendered
 * components; on the client it returns `{}`.
 */
export function locals<L extends object = Record<string, unknown>>(): L {
	return {} as L;
}
export { LoadingIndicator, useLoadingIndicator, configureLoadingIndicator, getLoadingProgress, isLoadingActive, getLoadingError, LOADING_INDICATOR_DEFAULT_COLOR, LOADING_INDICATOR_DEFAULT_ERROR_COLOR } from '@vesk/runtime/src/loading-indicator';
export type { LoadingIndicatorHandle, LoadingIndicatorOptions, LoadingIndicatorProps } from '@vesk/runtime/src/loading-indicator';
export { defineAction, getAction, clearActions, validateActionInput, issuesToFieldMap, isFormAction } from '@vesk/runtime/src/action';

export { defineMetadata, mergeMetadata, resolveTitle, metadataToHtml } from '@vesk/runtime/src/metadata';
export type { VeskMetadata, MetadataTitle, OpenGraphMetadata } from '@vesk/runtime/src/metadata';

export { setIn, updateIn, getIn } from '@vesk/runtime/src/nested-update';
export type { Path } from '@vesk/runtime/src/nested-update';

// createStore/createPathStore used to be reachable ONLY through the
// `@vesk/runtime/store` and `@vesk/runtime/path-store` subpaths. The client
// tree-shake decides what it can emit from `runtimeExportNames()`, which reads
// the export names of index-client.js alone, so any page using a store made
// `createStore` look "not exported" — which sent the build down the legacy
// concatenation fallback, where hydrate.js and router.js both declare a
// top-level `hydrateInitial` and the whole page failed to evaluate
// (`Identifier 'hydrateInitial' has already been declared`).
//
// Both modules are client-safe: store-persistence guards every `window`/
// `document`/`localStorage` access behind a `typeof` check, so re-exporting
// them here keeps the tree-shaken runtime the default path instead of a
// guaranteed-broken fallback.
export { createStore } from '@vesk/runtime/src/store';
export { createPathStore } from '@vesk/runtime/src/path-store';
export type { StoreMiddleware } from '@vesk/types';
export type { PathStore, PathStoreOptions, PathHandle, PathStoreChange } from '@vesk/runtime/src/path-store';
