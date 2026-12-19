import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, normalize, relative, resolve, sep } from 'node:path';
import * as ts from 'typescript';
import { parse } from '@vesk/compiler/src/parser';
import { compileVskCodegen, generateVskDts } from '@vesk/compiler/src/vsk-tsx';
import { resolveAliasModule } from '@vesk/compiler/src/module-imports';

export interface TypecheckOptions {
  strict?: boolean;
  appDir?: string;
  types?: string[];
}

export interface TypecheckError {
  file: string;
  line: number;
  column: number;
  code: string;
  message: string;
}

const SKIP_DIRS = new Set(['node_modules', '.vesk', '.git', 'dist', 'tarballs', '.next']);
const SKIP_FILES = new Set(['__vesk_ambient.d.ts', '__vesk_runtime_override.d.ts']);

export const AMBIENT = `
declare namespace JSX {
  interface ElementChildrenAttribute {
    children: {};
  }
  type VeskEventHandler<E extends Event = Event> = ((event: E) => void) | string;
  interface VeskCommonAttributes {
    key?: string | number;
    class?: string;
    id?: string;
    style?: string;
    title?: string;
    hidden?: boolean | string;
    lang?: string;
    dir?: 'ltr' | 'rtl' | 'auto';
    tabIndex?: number;
    tabindex?: number | string;
    role?: string;
    // Generic DOM callback attachment point: the compiler invokes the function
    // with the created element. The return value is ignored at runtime, but
    // cleanup-style returns type-check (TS lets any return value assign to a
    // void-returning function type).
    ref?: (el: any) => void;
  }
  interface VeskEventAttributes {
    onClick?: VeskEventHandler<MouseEvent>;
    onDblClick?: VeskEventHandler<MouseEvent>;
    onMouseDown?: VeskEventHandler<MouseEvent>;
    onMouseUp?: VeskEventHandler<MouseEvent>;
    onMouseEnter?: VeskEventHandler<MouseEvent>;
    onMouseLeave?: VeskEventHandler<MouseEvent>;
    onMouseMove?: VeskEventHandler<MouseEvent>;
    onKeyDown?: VeskEventHandler<KeyboardEvent>;
    onKeyUp?: VeskEventHandler<KeyboardEvent>;
    onFocus?: VeskEventHandler<FocusEvent>;
    onBlur?: VeskEventHandler<FocusEvent>;
    onInput?: VeskEventHandler<InputEvent>;
    onChange?: VeskEventHandler<Event>;
    onSubmit?: VeskEventHandler<SubmitEvent>;
    onScroll?: VeskEventHandler<UIEvent>;
    onWheel?: VeskEventHandler<WheelEvent>;
    // Lowercase aliases — HTML attribute names are case-insensitive and real
    // code writes onclick=/oninput=. Keep in sync with the camelCase members.
    onclick?: VeskEventHandler<MouseEvent>;
    ondblclick?: VeskEventHandler<MouseEvent>;
    onmousedown?: VeskEventHandler<MouseEvent>;
    onmouseup?: VeskEventHandler<MouseEvent>;
    onmouseenter?: VeskEventHandler<MouseEvent>;
    onmouseleave?: VeskEventHandler<MouseEvent>;
    onmousemove?: VeskEventHandler<MouseEvent>;
    onkeydown?: VeskEventHandler<KeyboardEvent>;
    onkeyup?: VeskEventHandler<KeyboardEvent>;
    onfocus?: VeskEventHandler<FocusEvent>;
    onblur?: VeskEventHandler<FocusEvent>;
    oninput?: VeskEventHandler<InputEvent>;
    onchange?: VeskEventHandler<Event>;
    onsubmit?: VeskEventHandler<SubmitEvent>;
  }
  type Component = string | number | boolean | null | undefined | void | Component[];
  interface VeskGlobalAttributes extends VeskCommonAttributes, VeskEventAttributes {
    children?: Component;
  }
  interface VeskAnchorAttributes extends VeskGlobalAttributes {
    href?: string;
    target?: string;
    rel?: string;
    download?: string | boolean;
    type?: string;
    hreflang?: string;
  }
  interface VeskMediaAttributes extends VeskGlobalAttributes {
    src?: string;
    width?: string | number;
    height?: string | number;
  }
  interface VeskInputAttributes extends VeskGlobalAttributes {
    type?: string;
    name?: string;
    value?: string | number | readonly string[];
    placeholder?: string;
    checked?: boolean | string;
    disabled?: boolean | string;
    readOnly?: boolean | string;
    readonly?: boolean | string;
    required?: boolean | string;
    min?: string | number;
    max?: string | number;
    step?: string | number;
    pattern?: string;
    autoComplete?: string;
    autocomplete?: string;
    autoFocus?: boolean | string;
    autofocus?: boolean | string;
    maxLength?: number | string;
    maxlength?: number | string;
    minLength?: number | string;
    minlength?: number | string;
    multiple?: boolean | string;
    accept?: string;
    size?: number;
    list?: string;
  }
  interface IntrinsicElements {
    html?: VeskGlobalAttributes & { manifest?: string };
    head?: VeskGlobalAttributes;
    body?: VeskGlobalAttributes;
    div?: VeskGlobalAttributes;
    span?: VeskGlobalAttributes;
    p?: VeskGlobalAttributes;
    h1?: VeskGlobalAttributes;
    h2?: VeskGlobalAttributes;
    h3?: VeskGlobalAttributes;
    h4?: VeskGlobalAttributes;
    h5?: VeskGlobalAttributes;
    h6?: VeskGlobalAttributes;
    a?: VeskAnchorAttributes;
    nav?: VeskGlobalAttributes;
    header?: VeskGlobalAttributes;
    footer?: VeskGlobalAttributes;
    main?: VeskGlobalAttributes;
    section?: VeskGlobalAttributes;
    article?: VeskGlobalAttributes;
    aside?: VeskGlobalAttributes;
    button?: VeskGlobalAttributes & {
      type?: 'button' | 'submit' | 'reset';
      disabled?: boolean | string;
      name?: string;
      value?: string | number;
    };
    form?: VeskGlobalAttributes & {
      action?: string;
      method?: 'get' | 'post';
      target?: string;
      encType?: string;
      enctype?: string;
      noValidate?: boolean | string;
      novalidate?: boolean | string;
      name?: string;
      autoComplete?: string;
      autocomplete?: string;
    };
    input?: VeskInputAttributes;
    textarea?: VeskGlobalAttributes & {
      rows?: number;
      cols?: number;
      placeholder?: string;
      value?: string | number;
      disabled?: boolean | string;
      readOnly?: boolean | string;
      readonly?: boolean | string;
      required?: boolean | string;
      name?: string;
      autoComplete?: string;
      autocomplete?: string;
      maxLength?: number | string;
      maxlength?: number | string;
      minLength?: number | string;
      minlength?: number | string;
    };
    select?: VeskGlobalAttributes & {
      name?: string;
      value?: string | number | readonly string[];
      disabled?: boolean | string;
      required?: boolean | string;
      multiple?: boolean | string;
      size?: number;
      autoComplete?: string;
      autocomplete?: string;
    };
    option?: VeskGlobalAttributes & {
      value?: string | number;
      selected?: boolean | string;
      disabled?: boolean | string;
      label?: string;
    };
    optgroup?: VeskGlobalAttributes & { label?: string; disabled?: boolean | string };
    label?: VeskGlobalAttributes & { htmlFor?: string; for?: string };
    fieldset?: VeskGlobalAttributes & { disabled?: boolean | string; name?: string; form?: string };
    legend?: VeskGlobalAttributes;
    datalist?: VeskGlobalAttributes;
    img?: VeskGlobalAttributes & {
      src?: string;
      alt?: string;
      width?: string | number;
      height?: string | number;
      srcSet?: string;
      srcset?: string;
      sizes?: string;
      loading?: 'eager' | 'lazy';
      decoding?: 'sync' | 'async' | 'auto';
    };
    picture?: VeskGlobalAttributes;
    source?: VeskGlobalAttributes & {
      src?: string;
      srcSet?: string;
      srcset?: string;
      sizes?: string;
      media?: string;
      type?: string;
    };
    video?: VeskMediaAttributes & {
      controls?: boolean | string;
      autoPlay?: boolean | string;
      autoplay?: boolean | string;
      loop?: boolean | string;
      muted?: boolean | string;
      preload?: 'none' | 'metadata' | 'auto' | '';
      poster?: string;
      playsInline?: boolean | string;
      playsinline?: boolean | string;
    };
    audio?: VeskGlobalAttributes & {
      src?: string;
      controls?: boolean | string;
      autoPlay?: boolean | string;
      autoplay?: boolean | string;
      loop?: boolean | string;
      muted?: boolean | string;
      preload?: 'none' | 'metadata' | 'auto' | '';
    };
    track?: VeskGlobalAttributes & {
      src?: string;
      kind?: string;
      srclang?: string;
      label?: string;
      default?: boolean | string;
    };
    canvas?: VeskGlobalAttributes & { width?: number; height?: number };
    iframe?: VeskGlobalAttributes & {
      src?: string;
      srcDoc?: string;
      srcdoc?: string;
      width?: string | number;
      height?: string | number;
      allow?: string;
      loading?: 'eager' | 'lazy';
      sandbox?: string;
      allowFullScreen?: boolean | string;
      allowfullscreen?: boolean | string;
      referrerPolicy?: string;
      referrerpolicy?: string;
    };
    embed?: VeskGlobalAttributes & { src?: string; type?: string; width?: string | number; height?: string | number };
    object?: VeskGlobalAttributes & { data?: string; type?: string; name?: string; width?: string | number; height?: string | number };
    table?: VeskGlobalAttributes;
    caption?: VeskGlobalAttributes;
    thead?: VeskGlobalAttributes;
    tbody?: VeskGlobalAttributes;
    tfoot?: VeskGlobalAttributes;
    tr?: VeskGlobalAttributes;
    th?: VeskGlobalAttributes & {
      colSpan?: number | string;
      colspan?: number | string;
      rowSpan?: number | string;
      rowspan?: number | string;
      scope?: string;
      headers?: string;
    };
    td?: VeskGlobalAttributes & {
      colSpan?: number | string;
      colspan?: number | string;
      rowSpan?: number | string;
      rowspan?: number | string;
      headers?: string;
    };
    col?: VeskGlobalAttributes & { span?: number };
    colgroup?: VeskGlobalAttributes & { span?: number };
    ul?: VeskGlobalAttributes;
    ol?: VeskGlobalAttributes & { start?: number; reversed?: boolean | string; type?: string };
    li?: VeskGlobalAttributes & { value?: number };
    dl?: VeskGlobalAttributes;
    dt?: VeskGlobalAttributes;
    dd?: VeskGlobalAttributes;
    br?: VeskGlobalAttributes;
    hr?: VeskGlobalAttributes;
    pre?: VeskGlobalAttributes;
    code?: VeskGlobalAttributes;
    blockquote?: VeskGlobalAttributes & { cite?: string };
    q?: VeskGlobalAttributes & { cite?: string };
    strong?: VeskGlobalAttributes;
    em?: VeskGlobalAttributes;
    small?: VeskGlobalAttributes;
    s?: VeskGlobalAttributes;
    cite?: VeskGlobalAttributes;
    dfn?: VeskGlobalAttributes;
    abbr?: VeskGlobalAttributes & { title?: string };
    time?: VeskGlobalAttributes & { dateTime?: string };
    data?: VeskGlobalAttributes & { value?: string | number };
    mark?: VeskGlobalAttributes;
    del?: VeskGlobalAttributes & { cite?: string; dateTime?: string };
    ins?: VeskGlobalAttributes & { cite?: string; dateTime?: string };
    sub?: VeskGlobalAttributes;
    sup?: VeskGlobalAttributes;
    u?: VeskGlobalAttributes;
    kbd?: VeskGlobalAttributes;
    samp?: VeskGlobalAttributes;
    var?: VeskGlobalAttributes;
    figure?: VeskGlobalAttributes;
    figcaption?: VeskGlobalAttributes;
    details?: VeskGlobalAttributes & { open?: boolean | string };
    summary?: VeskGlobalAttributes;
    dialog?: VeskGlobalAttributes & { open?: boolean | string };
    menu?: VeskGlobalAttributes;
    address?: VeskGlobalAttributes;
    b?: VeskGlobalAttributes;
    i?: VeskGlobalAttributes;
    ruby?: VeskGlobalAttributes;
    rt?: VeskGlobalAttributes;
    rp?: VeskGlobalAttributes;
    bdi?: VeskGlobalAttributes;
    bdo?: VeskGlobalAttributes;
    wbr?: VeskGlobalAttributes;
    area?: VeskGlobalAttributes & {
      coords?: string;
      shape?: string;
      href?: string;
      target?: string;
      alt?: string;
    };
    map?: VeskGlobalAttributes & { name?: string };
    noscript?: VeskGlobalAttributes;
    template?: VeskGlobalAttributes;
    slot?: VeskGlobalAttributes & { name?: string };
    meta?: VeskGlobalAttributes & {
      name?: string;
      content?: string;
      charSet?: string;
      httpEquiv?: string;
      // Lowercase aliases — HTML attribute names are case-insensitive and
      // real code (and SSR output) writes charset. Keep in sync with the
      // camelCase members.
      charset?: string;
    };
    title?: VeskGlobalAttributes;
    base?: VeskGlobalAttributes & { href?: string; target?: string };
    link?: VeskGlobalAttributes & {
      rel?: string;
      href?: string;
      sizes?: string;
      media?: string;
      as?: string;
      crossOrigin?: string;
      integrity?: string;
      type?: string;
      // Lowercase alias — see the meta note above.
      crossorigin?: string | boolean;
    };
    style?: VeskGlobalAttributes & { media?: string };
    script?: VeskGlobalAttributes & {
      src?: string;
      async?: boolean | string;
      defer?: boolean | string;
      type?: string;
      crossOrigin?: string;
      integrity?: string;
      nonce?: string;
      noModule?: boolean | string;
      // Lowercase aliases — see the meta note above.
      crossorigin?: boolean | string;
    };
    svg?: VeskGlobalAttributes & {
      viewBox?: string;
      xmlns?: string;
      width?: string | number;
      height?: string | number;
      fill?: string;
      stroke?: string;
      strokeWidth?: string | number;
    };
    g?: VeskGlobalAttributes & { transform?: string; fill?: string; stroke?: string; strokeWidth?: string | number };
    path?: VeskGlobalAttributes & {
      d?: string;
      fill?: string;
      stroke?: string;
      strokeWidth?: string | number;
      fillRule?: string;
      clipRule?: string;
    };
    circle?: VeskGlobalAttributes & {
      cx?: string | number;
      cy?: string | number;
      r?: string | number;
      fill?: string;
      stroke?: string;
      strokeWidth?: string | number;
    };
    ellipse?: VeskGlobalAttributes & {
      cx?: string | number;
      cy?: string | number;
      rx?: string | number;
      ry?: string | number;
      fill?: string;
    };
    rect?: VeskGlobalAttributes & {
      x?: string | number;
      y?: string | number;
      width?: string | number;
      height?: string | number;
      rx?: string | number;
      ry?: string | number;
      fill?: string;
    };
    line?: VeskGlobalAttributes & {
      x1?: string | number;
      y1?: string | number;
      x2?: string | number;
      y2?: string | number;
      stroke?: string;
      strokeWidth?: string | number;
    };
    polyline?: VeskGlobalAttributes & { points?: string; fill?: string; stroke?: string };
    polygon?: VeskGlobalAttributes & { points?: string; fill?: string; stroke?: string };
    text?: VeskGlobalAttributes & { x?: string | number; y?: string | number; fill?: string; fontSize?: string | number };
    defs?: VeskGlobalAttributes;
    linearGradient?: VeskGlobalAttributes;
    radialGradient?: VeskGlobalAttributes;
    stop?: VeskGlobalAttributes & { offset?: string | number; stopColor?: string; stopOpacity?: string | number };

    // Unknown/custom tags stay permissive — components and web components
    // resolve through the index signature, known tags get the typed members.
    [elemName: string]: unknown;
  }
  type Component = string | number | boolean | null | undefined | void | Component[];
}
declare type Component = string | number | boolean | null | undefined | void | Component[];
declare const Head: (props: { children?: Component }) => Component;
// Server-side .vsk code reads process.env (NODE_ENV, feature flags, secrets).
// @types/node is not installed for browser targets, so declare the slice the
// framework documents rather than failing every project that branches on env.
declare const process: {
  env: Record<string, string | undefined>;
  argv: string[];
  platform: string;
  cwd(): string;
  exit(code?: number): never;
};
interface Tracked<T> {
  get(): T;
  set(value: T): void;
}
interface Derived<T> {
  get(): T;
  set(value: T): void;
}
declare function track<T>(initialValue: T): Tracked<T>;
declare function track<T>(fn: () => T): Derived<T>;
declare function derived<T>(fn: () => T): Derived<T>;
declare function effect(fn: () => void): unknown;
declare function untrack<T>(fn: () => T): T;
declare function peek<T>(fn: () => T): T;
declare function tick(): Promise<void>;
declare function flushSync(fn: () => void): void;
declare function on_destroy(fn: () => void): void;
/**
 * A context created by createContext. The value type flows from the default
 * (or an explicit type argument) through set() and every get().
 */
interface VeskContext<T> {
  readonly id: symbol;
  get(): T;
  set(value: T): void;
}
declare function createContext<const T>(defaultValue: T): VeskContext<T>;
// Typed request-scoped store (middleware locals, event payloads). Declare the
// shape once and every set/get is checked against it.
interface VeskLocals<T extends object> {
  set<K extends keyof T>(key: K, value: T[K]): void;
  get<K extends keyof T>(key: K): T[K];
  has<K extends keyof T>(key: K): boolean;
  delete<K extends keyof T>(key: K): void;
  all(): T;
}
declare function createLocals<T extends object = Record<string, unknown>>(): VeskLocals<T>;
// useFetch returns a real Promise carrying resource state. In async components
// you must \`await\` it before reading/iterating the payload; passing
// \`into: <tracked cell>\` writes the payload into the cell and makes awaiting
// unnecessary (the return value can be ignored).
interface VeskResource<T> extends Promise<T> {
  loading: boolean;
  error: unknown;
  data: T | undefined;
  refresh(): void;
  abort(): void;
}
interface VeskUseFetchOptions<T> {
  /** Cache/SSR key — defaults to the URL string. */
  key?: string;
  /** Target tracked cell (from track<T>()) — the payload is written into it, so awaiting is unnecessary. */
  into?: Tracked<T>;
  staleTime?: number;
  keepPreviousData?: boolean;
  retry?: number;
  retryDelay?: number;
  timeout?: number;
  enabled?: boolean;
  dedupe?: boolean;
  /** Server-only TTL in ms for caching a failed fetch per key. Default 10000; 0 disables. */
  failureTtl?: number;
  /**
   * How SSR treats this resource. 'wait' (default) holds the document until it
   * settles; 'defer' flushes the document without waiting for it.
   */
  ssr?: 'wait' | 'defer';
  method?: string;
  headers?: Record<string, string>;
  body?: unknown;
  credentials?: 'omit' | 'same-origin' | 'include';
  signal?: { readonly aborted: boolean };
}
declare function useFetch<T = unknown>(
  urlOrFn: string | (() => string) | (() => Promise<T>),
  options?: VeskUseFetchOptions<T>,
): VeskResource<T>;
declare namespace useFetch {
  function text<T = string>(url: string, options?: Omit<VeskUseFetchOptions<T>, 'body'>): VeskResource<T>;
  function json<T = unknown>(url: string, options?: Omit<VeskUseFetchOptions<T>, 'body'>): VeskResource<T>;
  function arrayBuffer<T = ArrayBuffer>(url: string, options?: Omit<VeskUseFetchOptions<T>, 'body'>): VeskResource<T>;
}
declare function useRouter(): unknown;
declare function useParams(): Record<string, string>;
declare function usePathname(): string;
declare function useSearchParams(): URLSearchParams;
declare function useNavigate(): (to: string) => void;
declare function defineAction(...args: unknown[]): unknown;
declare const Form: (props: { [k: string]: unknown; children?: Component }) => Component;
declare const Field: (props: { [k: string]: unknown; children?: Component }) => Component;
declare function required(...args: unknown[]): unknown;
declare function email(...args: unknown[]): unknown;
declare function minLength(...args: unknown[]): unknown;
declare function maxLength(...args: unknown[]): unknown;
declare function pattern(...args: unknown[]): unknown;
declare function custom(...args: unknown[]): unknown;
declare const Link: (props: { [k: string]: unknown; children?: Component }) => Component;
declare const NavLink: (props: { [k: string]: unknown; children?: Component }) => Component;
declare const Outlet: (props: { [k: string]: unknown; children?: Component }) => Component;
declare const Image: (props: { [k: string]: unknown; children?: Component }) => Component;
declare const Portal: (props: { [k: string]: unknown; children?: Component }) => Component;
declare const Experiment: (props: { [k: string]: unknown; children?: Component }) => Component;
declare function useLoadingIndicator(options?: {
  duration?: number;
  throttle?: number;
  hideDelay?: number;
  resetDelay?: number;
  estimatedProgress?: (duration: number, elapsed: number) => number;
}): {
  progress: Tracked<number>;
  isLoading: Tracked<boolean>;
  error: Tracked<boolean>;
  start(opts?: { force?: boolean }): void;
  set(value: number, opts?: { force?: boolean }): void;
  finish(opts?: { force?: boolean; error?: boolean }): void;
  clear(): void;
};
declare const LoadingIndicator: (props: {
  color?: string | false;
  errorColor?: string;
  height?: number | string;
  position?: 'top' | 'bottom';
  zIndex?: number;
  duration?: number;
  throttle?: number;
  hideDelay?: number;
  resetDelay?: number;
  estimatedProgress?: (duration: number, elapsed: number) => number;
  class?: string;
  className?: string;
  style?: string;
  children?: Component;
  [k: string]: unknown;
}) => Component;
declare const JsonLd: (props: { [k: string]: unknown; children?: Component }) => Component;
declare const ArticleSchema: (props: { [k: string]: unknown; children?: Component }) => Component;
declare const ProductSchema: (props: { [k: string]: unknown; children?: Component }) => Component;
declare const FAQPageSchema: (props: { [k: string]: unknown; children?: Component }) => Component;
declare const BreadcrumbListSchema: (props: { [k: string]: unknown; children?: Component }) => Component;
declare const OrganizationSchema: (props: { [k: string]: unknown; children?: Component }) => Component;
declare const LocalBusinessSchema: (props: { [k: string]: unknown; children?: Component }) => Component;
declare const VideoSchema: (props: { [k: string]: unknown; children?: Component }) => Component;
declare function redirect(...args: unknown[]): unknown;
declare function permanentRedirect(...args: unknown[]): unknown;
declare function notFound(...args: unknown[]): never;
declare class NotFoundError extends Error {}
declare function createResource(...args: unknown[]): unknown;
declare function getAction(...args: unknown[]): unknown;
declare function validateActionInput(...args: unknown[]): unknown;
declare function issuesToFieldMap(...args: unknown[]): unknown;
declare function isFormAction(...args: unknown[]): unknown;
declare const Show: (props: { when: unknown; children?: Component; fallback?: Component }) => Component;
declare const For: <T>(props: { each: readonly T[] | null | undefined; children: (item: T, index: number) => Component; fallback?: Component }) => Component;
declare const Switch: (props: { children?: Component; fallback?: Component }) => Component;
declare const Match: (props: { when: unknown; children?: Component }) => Component;
declare const Pending: <T = unknown>(props: { children?: Component | (() => T | Promise<T>); fallback?: Component }) => Component;
declare const Md: (props: { content?: string | Component; [key: string]: unknown }) => Component;
declare const Redirect: (props: { to?: string; href?: string; [key: string]: unknown }) => Component;
declare function primitive<P = Record<string, unknown>>(fn: (props: P, ...args: unknown[]) => Component): (props?: P, ...args: unknown[]) => Component;
declare function leaf<T extends (...args: any[]) => any>(fn: T): T;
`;

export const RUNTIME_OVERRIDE = `
import '@vesk/runtime';
declare module '@vesk/runtime' {
  export function track<T>(initialValue: T): Tracked<T>;
  export function track<T>(fn: () => T): Derived<T>;
  export function derived<T>(fn: () => T): Derived<T>;
  export function createContext<const T>(defaultValue: T): VeskContext<T>;
  export function createLocals<T extends object = Record<string, unknown>>(): VeskLocals<T>;
}
`;

function walkProjectFiles(projectRoot: string): { code: string[]; js: string[] } {
  const code: string[] = [];
  const js: string[] = [];
  const walk = (dir: string): void => {
    let entries: string[] = [];
    try {
      entries = readdirSync(dir);
    } catch {
      return;
    }
    for (const e of entries) {
      const p = join(dir, e);
      let st;
      try {
        st = statSync(p);
      } catch {
        continue;
      }
      if (st.isDirectory()) {
        if (SKIP_DIRS.has(e)) continue;
        walk(p);
      } else if (e.endsWith('.vsk')) {
        code.push(p);
      } else if (e.endsWith('.ts') || e.endsWith('.tsx')) {
        if (SKIP_FILES.has(e) || e.endsWith('.vsk.d.ts')) continue;
        code.push(p);
      } else if (e.endsWith('.js')) {
        if (e.endsWith('.vsk.js')) continue;
        js.push(p);
      }
    }
  };
  walk(projectRoot);
  return { code, js };
}

function isUnder(dir: string, file: string): boolean {
  const base = resolve(dir);
  const abs = resolve(file);
  return abs === base || abs.startsWith(base + sep);
}

function structureWarning(rel: string, message: string): TypecheckError {
  return { file: rel, line: 1, column: 1, code: 'vesk-structure', message };
}

function checkStructureFile(appDir: string, file: string): TypecheckError | null {
  const rel = relative(appDir, file);
  const parts = rel.split('\\').join('/').split('/');
  const name = parts[parts.length - 1] ?? '';
  const isApi = parts.includes('api');
  if (name === 'middleware.vsk') {
    return structureWarning(
      rel,
      'middleware must live in a TypeScript file and was skipped: rename middleware.vsk to middleware.ts.'
    );
  }
  if (name === 'middleware.js') {
    return structureWarning(
      rel,
      'middleware must live in a TypeScript file: rename middleware.js to middleware.ts.'
    );
  }
  if (isApi && name === 'route.vsk') {
    return structureWarning(
      rel,
      'API routes must live in a TypeScript file and was skipped: rename route.vsk to route.ts.'
    );
  }
  if (isApi && name === 'route.js') {
    return structureWarning(
      rel,
      'API routes must be TypeScript (.ts): convert route.js to route.ts for typed request/response handling. Route was ignored.'
    );
  }
  return null;
}

function createTypecheckHost(projectRoot: string, appDir: string, vskFiles: Map<string, string>): ts.CompilerHost {
  const ambientPath = join(appDir, '__vesk_ambient.d.ts');
  const overridePath = join(appDir, '__vesk_runtime_override.d.ts');
  const cached = new Map<string, ts.SourceFile>();
  const scriptKindFor = (file: string): ts.ScriptKind =>
    file.endsWith('.vsk') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;

  const host: ts.CompilerHost = {
    getSourceFile(file, langVersion, onError, shouldCreateNewSourceFile) {
      if (!shouldCreateNewSourceFile && cached.has(file)) return cached.get(file)!;
      let content: string | undefined;
      if (file === ambientPath) {
        content = AMBIENT;
      } else if (file === overridePath) {
        content = RUNTIME_OVERRIDE;
      } else if (file.endsWith('.vsk.d.ts')) {
        const vskPath = file.slice(0, -'.d.ts'.length);
        const src = vskFiles.get(vskPath) ?? (ts.sys.fileExists(vskPath) ? ts.sys.readFile(vskPath) : undefined);
        content = src !== undefined ? generateVskDts(src) : undefined;
      } else if (file.endsWith('.css.d.ts')) {
        content = '';
      } else if (vskFiles.has(file)) {
        content = compileVskCodegen(vskFiles.get(file)!).code;
      } else if (ts.sys.fileExists(file)) {
        content = ts.sys.readFile(file);
      }
      if (content === undefined) {
        if (onError) onError(`File not found: ${file}`);
        return undefined;
      }
      const sf = ts.createSourceFile(file, content, langVersion, true, scriptKindFor(file));
      cached.set(file, sf);
      return sf;
    },
    fileExists(file) {
      if (file === ambientPath) return true;
      if (file === overridePath) return true;
      if (file.endsWith('.vsk.d.ts')) {
        const vskPath = file.slice(0, -'.d.ts'.length);
        return vskFiles.has(vskPath) || ts.sys.fileExists(vskPath);
      }
      if (file.endsWith('.css.d.ts')) return true;
      if (vskFiles.has(file)) return true;
      return ts.sys.fileExists(file);
    },
    readFile(file) {
      if (file === ambientPath) return AMBIENT;
      if (file === overridePath) return RUNTIME_OVERRIDE;
      if (file.endsWith('.vsk.d.ts')) {
        const vskPath = file.slice(0, -'.d.ts'.length);
        const src = vskFiles.get(vskPath) ?? (ts.sys.fileExists(vskPath) ? ts.sys.readFile(vskPath) : undefined);
        return src !== undefined ? generateVskDts(src) : undefined;
      }
      if (file.endsWith('.css.d.ts')) return '';
      if (vskFiles.has(file)) return compileVskCodegen(vskFiles.get(file)!).code;
      return ts.sys.readFile(file);
    },
    writeFile: () => {},
    getCurrentDirectory: () => projectRoot,
    getDefaultLibFileName: (o) => ts.getDefaultLibFilePath(o),
    directoryExists: (dir) => ts.sys.directoryExists(dir),
    getDirectories: (dir) => {
      try {
        return readdirSync(dir, { withFileTypes: true })
          .filter((d) => d.isDirectory())
          .map((d) => join(dir, d.name));
      } catch {
        return [];
      }
    },
    getCanonicalFileName: (f) => normalize(f),
    useCaseSensitiveFileNames: () => ts.sys.useCaseSensitiveFileNames,
    getNewLine: () => '\n',
    resolveModuleNameLiterals(moduleLiterals, containingFile, redirectedReference, options) {
      return moduleLiterals.map(({ text }) => {
        if (text.endsWith('.vsk')) {
          // Honor tsconfig `paths` aliases (`@/components/X.vsk`) the same way
          // the build does, instead of treating the specifier as a relative
          // path under the importing file's directory.
          const aliased = text.startsWith('.') ? null : resolveAliasModule(text, dirname(containingFile));
          const abs = normalize(aliased ?? join(dirname(containingFile), text));
          return {
            resolvedModule: {
              resolvedFileName: abs,
              extension: ts.Extension.Tsx,
              isExternalLibraryImport: false,
            },
            failedLookupLocations: [],
          };
        }
        if (text.endsWith('.css')) {
          const abs = normalize(join(dirname(containingFile), text));
          return {
            resolvedModule: {
              resolvedFileName: abs + '.d.ts',
              extension: ts.Extension.Dts,
              isExternalLibraryImport: false,
            },
            failedLookupLocations: [],
          };
        }
        const res = ts.resolveModuleName(text, containingFile, options, host);
        return { resolvedModule: res.resolvedModule, failedLookupLocations: [] };
      });
    },
  };
  return host;
}

export interface TypecheckResult {
  errors: TypecheckError[];
  warnings: TypecheckError[];
}

type GeneratedMapping = {
  sourceOffsets: number[];
  generatedOffsets: number[];
  lengths: number[];
};

function mapGeneratedOffset(mappings: GeneratedMapping[], generatedOffset: number): number | null {
  let nearest: { source: number; generated: number; length: number } | null = null;
  for (const mapping of mappings) {
    for (let i = 0; i < mapping.generatedOffsets.length; i++) {
      const generated = mapping.generatedOffsets[i];
      const length = mapping.lengths[i] ?? 0;
      const source = mapping.sourceOffsets[i];
      if (generated <= generatedOffset && generated + length >= generatedOffset) {
        return source + (generatedOffset - generated);
      }
      if (generated <= generatedOffset && (!nearest || generated > nearest.generated)) {
        nearest = { source, generated, length };
      }
    }
  }
  return nearest ? nearest.source + Math.min(nearest.length, Math.max(0, generatedOffset - nearest.generated)) : null;
}

function sourcePosition(source: string, offset: number): { line: number; character: number } {
  const bounded = Math.max(0, Math.min(offset, source.length));
  let line = 1;
  let lineStart = 0;
  for (let i = 0; i < bounded; i++) {
    if (source.charCodeAt(i) === 10) {
      line++;
      lineStart = i + 1;
    }
  }
  return { line, character: bounded - lineStart + 1 };
}

function readProjectCompilerOptions(projectRoot: string): ts.CompilerOptions {
  const configPath = join(projectRoot, 'tsconfig.json');
  if (!ts.sys.fileExists(configPath)) return {};
  const read = ts.readConfigFile(configPath, ts.sys.readFile);
  if (read.error || !read.config) return {};
  const parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, projectRoot, undefined, configPath);
  const options = { ...parsed.options };
  // The typechecker feeds every .vsk file through the Vesk JSX transform and
  // supplies its own virtual JSX namespace. Project JSX runtime settings point
  // TypeScript at e.g. `@vesk/compiler/jsx-runtime`, which does not exist and
  // produces TS2875 before any user code is checked.
  delete options.jsxImportSource;
  delete options.jsxFactory;
  delete options.jsxFragmentFactory;
  delete options.jsxNamespace;
  return options;
}

function vskHasDefaultExport(ast: any): boolean {
  for (const stmt of ast?.body ?? []) {
    if (stmt.type === 'ExportDefaultDeclaration') return true;
    // `export { X as default } from './x.vsk'` re-exports a default.
    if (stmt.type === 'ExportNamedDeclaration' && stmt.source) {
      for (const spec of stmt.specifiers ?? []) {
        const exported = spec.exported?.name ?? spec.exported?.value;
        if (exported === 'default') return true;
      }
    }
  }
  // `export { X as default }` for a component is stripped by the parser and
  // carried on the AST as a specifier export.
  for (const spec of (ast as { __vskSpecifierExports?: Array<{ local: string; exported: string }> }).__vskSpecifierExports ?? []) {
    if (spec.exported === 'default') return true;
  }
  return false;
}

function resolveVskImportFile(spec: string, fromFile: string, vskFiles: Map<string, string>): string | null {
  const candidates: string[] = [];
  if (spec.endsWith('.vsk')) {
    if (spec.startsWith('.')) {
      candidates.push(normalize(join(dirname(fromFile), spec)));
    } else {
      const aliased = resolveAliasModule(spec, dirname(fromFile));
      candidates.push(normalize(aliased ?? join(dirname(fromFile), spec)));
    }
  } else if (spec.startsWith('.')) {
    candidates.push(normalize(join(dirname(fromFile), spec + '.vsk')));
    candidates.push(normalize(join(dirname(fromFile), spec, 'index.vsk')));
  } else {
    const aliased = resolveAliasModule(spec, dirname(fromFile));
    if (aliased && aliased !== spec) {
      candidates.push(normalize(aliased + '.vsk'));
      candidates.push(normalize(join(aliased, 'index.vsk')));
    }
  }
  for (const candidate of candidates) {
    if (vskFiles.has(candidate) || ts.sys.fileExists(candidate)) return candidate;
  }
  return null;
}

export function typecheckProject(projectRoot: string, opts: TypecheckOptions = {}): TypecheckResult {
  const appDir = opts.appDir ?? join(projectRoot, 'app');
  const vskFiles = new Map<string, string>();
  const vskAsts = new Map<string, any>();
  const parseErrors: TypecheckError[] = [];
  const warnings: TypecheckError[] = [];
  const walked = walkProjectFiles(projectRoot);
  const rootNames: string[] = [];
  for (const f of walked.js) {
    if (!isUnder(appDir, f)) continue;
    const warn = checkStructureFile(appDir, f);
    if (warn) warnings.push(warn);
  }
  for (const f of walked.code) {
    if (isUnder(appDir, f)) {
      const warn = checkStructureFile(appDir, f);
      if (warn) {
        warnings.push(warn);
        continue;
      }
    }
    if (f.endsWith('.vsk')) {
      const src = readFileSync(f, 'utf-8');
      try {
        const ast = parse(src);
        vskFiles.set(f, src);
        vskAsts.set(f, ast);
      } catch (e) {
        // VeskError carries the real position and a code frame; falling back
        // to (1,1) with a bare acorn message hid the actual cause of the
        // failure (e.g. an HTML comment deep in the file).
        const veskErr = e as { line?: number; column?: number; frame?: string; nextSteps?: string[]; suggestions?: string[] };
        const line = typeof veskErr.line === 'number' && veskErr.line > 0 ? veskErr.line : 1;
        const column = typeof veskErr.column === 'number' && veskErr.column > 0 ? veskErr.column : 1;
        const steps = Array.isArray(veskErr.nextSteps) && veskErr.nextSteps.length > 0
          ? veskErr.nextSteps
          : (Array.isArray(veskErr.suggestions) ? veskErr.suggestions : []);
        const hints = steps.length > 0 ? `\n  → ${steps.join('\n  → ')}` : '';
        parseErrors.push({
          file: relative(projectRoot, f),
          line,
          column,
          code: 'vesk-parse',
          message: `could not parse .vsk file: ${(e as Error).message}${hints}${veskErr.frame ? `\n${veskErr.frame}` : ''}`,
        });
        continue;
      }
    }
    rootNames.push(f);
  }

  // tsc resolves a `.vsk` import through its generated `.d.ts`, and a default
  // import from a declaration file is always accepted (synthetic default) even
  // when the `.vsk` has no default export. Validate that ourselves from the AST.
  for (const [file, source] of vskFiles) {
    const ast = vskAsts.get(file);
    if (!ast) continue;
    for (const stmt of ast.body ?? []) {
      if (stmt.type !== 'ImportDeclaration') continue;
      if (stmt.importKind === 'type') continue;
      const defaultSpec = (stmt.specifiers ?? []).find(
        (s: any) => s.type === 'ImportDefaultSpecifier'
      );
      if (!defaultSpec || defaultSpec.importKind === 'type') continue;
      const spec = stmt.source?.value;
      if (typeof spec !== 'string') continue;
      const target = resolveVskImportFile(spec, file, vskFiles);
      if (!target) continue;
      let targetAst = vskAsts.get(target);
      if (!targetAst) {
        const targetSrc =
          vskFiles.get(target) ?? (ts.sys.fileExists(target) ? ts.sys.readFile(target) : undefined);
        if (targetSrc === undefined) continue;
        try {
          targetAst = parse(targetSrc, { filename: target });
        } catch {
          continue;
        }
        vskAsts.set(target, targetAst);
      }
      if (vskHasDefaultExport(targetAst)) continue;
      const pos = sourcePosition(source, stmt.start ?? 0);
      parseErrors.push({
        file: relative(projectRoot, file),
        line: pos.line,
        column: pos.character,
        code: 'vesk-import',
        message: `Module '${spec}' has no default export.`,
      });
    }
  }

  const ambientPath = join(appDir, '__vesk_ambient.d.ts');
  const overridePath = join(appDir, '__vesk_runtime_override.d.ts');
  rootNames.push(ambientPath);
  rootNames.push(overridePath);

  const projectOptions = readProjectCompilerOptions(projectRoot);
  const options: ts.CompilerOptions = {
    ...projectOptions,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    strict: opts.strict !== false,
    jsx: ts.JsxEmit.Preserve,
    noEmit: true,
    skipLibCheck: true,
    esModuleInterop: true,
    allowSyntheticDefaultImports: true,
    allowImportingTsExtensions: true,
    // Required so the virtual `.vsk` files are actually pulled into the
    // program (without it tsc silently excludes them and reports nothing).
    allowNonTsExtensions: true,
    resolveJsonModule: true,
    lib: ['lib.es2022.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'],
    types: opts.types ?? projectOptions.types ?? [],
    allowJs: false,
    incremental: false,
    composite: false,
    declaration: false,
    declarationMap: false,
    emitDeclarationOnly: false,
    sourceMap: false,
  };

  const host = createTypecheckHost(projectRoot, appDir, vskFiles);
  const program = ts.createProgram({ rootNames, options, host });

  const rootSet = new Set(rootNames.map(normalize));
  const vskSet = new Set<string>();
  for (const p of vskFiles.keys()) vskSet.add(normalize(p));

  const errors: TypecheckError[] = [...parseErrors];
  for (const diag of ts.getPreEmitDiagnostics(program)) {
    const file = diag.file;
    if (!file) continue;
    let filePath = normalize(file.fileName);
    if (filePath.endsWith('.vsk.d.ts')) {
      filePath = filePath.slice(0, -'.d.ts'.length);
    }
    if (!rootSet.has(filePath) && !vskSet.has(filePath)) continue;
    let sourceOffset = diag.start ?? 0;
    let line: number;
    let column: number;
    if (vskFiles.has(filePath)) {
      const source = vskFiles.get(filePath)!;
      const generated = compileVskCodegen(source);
      const mapped = mapGeneratedOffset(generated.mappings, sourceOffset);
      if (mapped !== null) sourceOffset = mapped;
      const pos = sourcePosition(source, sourceOffset);
      line = pos.line;
      column = pos.character;
    } else {
      const pos = file.getLineAndCharacterOfPosition(diag.start ?? 0);
      line = pos.line + 1;
      column = pos.character + 1;
    }
    const code = typeof diag.code === 'number' ? `TS${diag.code}` : String(diag.code);
    errors.push({
      file: relative(projectRoot, filePath),
      line,
      column,
      code,
      message: ts.flattenDiagnosticMessageText(diag.messageText, '\n'),
    });
  }

  return { errors, warnings };
}

export function formatTypecheckErrors(errors: TypecheckError[]): string {
  return errors
    .map((e) => `${e.file}(${e.line},${e.column}): ${e.code}: ${e.message}`)
    .join('\n');
}

export function formatTypecheckWarnings(warnings: TypecheckError[]): string {
  return warnings
    .map((w) => `${w.file}: ${w.code}: ${w.message}`)
    .join('\n');
}
