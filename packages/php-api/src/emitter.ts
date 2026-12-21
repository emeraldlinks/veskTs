/**
 * AST-based TypeScript→PHP emitter.
 *
 * The PHP backend never rewrites source text. It walks the same acorn AST the
 * Vesk compiler already produces (via the TypeScript acorn plugin) and emits
 * native PHP. Any construct it cannot translate with correct semantics throws
 * a PhpCompileError with a source location instead of producing a placeholder.
 */
import { PhpCompileError, unsupported } from './errors.js';
import type { PhpModuleMap } from '@vesk/types';

export const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'] as const;
export type HttpMethod = (typeof HTTP_METHODS)[number];

const RT = '\\Vesk\\Rt\\';

export interface EmitterOptions {
  /** Bare import specifier → native PHP symbol mapping from a Vesk plugin. */
  modules?: PhpModuleMap;
}

export interface ModuleSource {
  file: string;
  program: any;
}

export interface CompiledModule {
  php: string;
  handlers: HttpMethod[];
  hasConfig: boolean;
}

type Scope = Map<string, string>;

const STRING_METHODS = new Set([
  'toUpperCase', 'toLowerCase', 'trim', 'trimStart', 'trimEnd', 'split', 'slice',
  'substring', 'substr', 'startsWith', 'endsWith', 'includes', 'indexOf',
  'replace', 'replaceAll', 'charAt', 'charCodeAt', 'padStart', 'padEnd',
  'repeat', 'toString',
]);

const NUMBER_METHODS = new Set(['toFixed', 'toPrecision']);

const DATE_METHODS = new Set([
  'toISOString', 'toJSON', 'getTime', 'valueOf', 'getFullYear', 'getUTCFullYear',
  'getMonth', 'getUTCMonth', 'getDate', 'getUTCDate', 'getDay', 'getUTCDay',
  'getHours', 'getUTCHours', 'getMinutes', 'getUTCMinutes', 'getSeconds',
  'getUTCSeconds', 'getMilliseconds', 'getUTCMilliseconds',
]);

const ARRAY_METHODS = new Set([
  'map', 'filter', 'forEach', 'reduce', 'some', 'every', 'find', 'findIndex',
  'sort', 'reverse', 'join', 'includes', 'indexOf', 'concat', 'slice', 'push',
  'pop', 'shift', 'unshift', 'length',
]);

const RESPONSE_METHODS = new Set([
  'setStatus', 'setCookie', 'clearCookie', 'setCsp', 'setSecurityHeader',
  'cache', 'noCache', 'cors', 'redirect', 'build', 'getHeader',
]);

function isSimplePhpVar(value: string): boolean {
  if (!value.startsWith('$')) return false;
  if (value.length < 2) return false;
  const head = value.charCodeAt(1);
  const headOk = (head >= 65 && head <= 90) || (head >= 97 && head <= 122) || head === 95;
  if (!headOk) return false;
  for (let i = 2; i < value.length; i++) {
    const c = value.charCodeAt(i);
    const ok = (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || (c >= 48 && c <= 57) || c === 95;
    if (!ok) return false;
  }
  return true;
}

function sanitizeIdent(name: string): string {
  let out = '';
  for (let i = 0; i < name.length; i++) {
    const ch = name[i];
    const code = name.charCodeAt(i);
    const ok = (code >= 65 && code <= 90) || (code >= 97 && code <= 122) || (code >= 48 && code <= 57) || ch === '_';
    out += ok ? ch : '_';
  }
  if (out.length === 0) out = 'v';
  const head = out.charCodeAt(0);
  if (head >= 48 && head <= 57) out = '_' + out;
  return out;
}

export function phpString(value: string): string {
  let out = "'";
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (ch === '\\') out += '\\\\';
    else if (ch === "'") out += "\\'";
    else out += ch;
  }
  return out + "'";
}

function phpKey(name: string): string {
  return phpString(name);
}

function isIdentifier(node: any, name?: string): boolean {
  return node && node.type === 'Identifier' && (name === undefined || node.name === name);
}

/** Names that denote a request/middleware context rather than a response. */
function isContextLike(node: any): boolean {
  return isIdentifier(node) && (node.name === 'ctx' || node.name === 'context' || node.name === 'req' || node.name === 'request');
}

function unwrapChain(node: any): any {
  return node && node.type === 'ChainExpression' ? node.expression : node;
}

function isMethodName(name: string): name is HttpMethod {
  return (HTTP_METHODS as readonly string[]).includes(name);
}

export class Emitter {
  private tempCounter = 0;
  /**
   * Nesting depth of compiled function bodies: 0 = module top level,
   * 1 = component/handler body, 2+ = nested closures (event handlers,
   * callbacks). Browser globals are only tolerated at depth 2+, where they
   * are usually dead code during PHP SSR.
   */
  private fnDepth = 0;
  private moduleVars: string[] = [];
  private readonly moduleMap: PhpModuleMap;
  private readonly importValues = new Map<string, string>();
  private readonly namespaceImports = new Map<string, Record<string, string>>();
  private readonly pluginVars = new Set<string>();

  constructor(private readonly file: string, options: EmitterOptions = {}) {
    this.moduleMap = options.modules || {};
  }

  /** Create an empty expression scope for callers outside this module. */
  newScope(): Scope {
    return new Map();
  }

  /** Bind a name in a caller-owned scope, matching `$identifier` naming. */
  bindName(name: string, scope: Scope): string {
    return this.bind(name, scope);
  }

  /** Public params emitter for standalone module compilation. */
  emitParamsPublic(params: any[], scope: Scope, prelude: string[]): string[] {
    return this.emitParams(params, scope, prelude);
  }

  /** Compile a single expression node to PHP. */
  compileExpression(node: any, scope: Scope): string {
    return this.expr(node, scope);
  }

  /** Compile a truthiness test with JS semantics. */
  compileCondition(node: any, scope: Scope): string {
    return this.cond(node, scope);
  }

  /** Compile statements into one PHP block. */
  compileStatements(nodes: any[], scope: Scope, indent = ''): string {
    const out: string[] = [];
    this.stmts(nodes, scope, out, indent);
    return out.join('');
  }

  /**
   * Compile a component body as the body of a function (depth 1). The
   * browser-global gate distinguishes code that runs during SSR (component
   * / module top level) from dead code in nested closures (event handlers,
   * `effect()` callbacks — depth 2+). Without this, an SSR component body
   * compiles at depth 0 and its handler/effect arrows land at depth 1, so
   * `document`/`window` inside them hard-failed the build even though they
   * never execute on the server.
   */
  compileFunctionBody<T>(fn: () => T): T {
    this.fnDepth++;
    try {
      return fn();
    } finally {
      this.fnDepth--;
    }
  }

  /** Build a `use (...)` capture list for an already-populated scope. */
  compileCaptures(scope: Scope, exclude: Set<string> = new Set(), byRef = false): string {
    return this.captureList(scope, exclude, byRef);
  }

  private temp(prefix = '__t'): string {
    this.tempCounter += 1;
    return `$${prefix}${this.tempCounter}`;
  }

  private fail(message: string, node: any): never {
    throw unsupported(message, this.file, node);
  }

  private varFor(name: string, scope: Scope): string {
    const existing = scope.get(name);
    if (existing) return existing;
    return '$' + sanitizeIdent(name);
  }

  private bind(name: string, scope: Scope): string {
    const v = '$' + sanitizeIdent(name);
    scope.set(name, v);
    return v;
  }

  private isRequest(node: any, scope: Scope): boolean {
    const n = unwrapChain(node);
    if (!isIdentifier(n)) return false;
    const resolved = scope.get(n.name);
    if (resolved === '$req') return true;
    return n.name === 'req' || n.name === 'request';
  }

  /**
   * True when an expression evaluates to a plugin-provided PHP object (for
   * example an ORM manager or model). Those objects own methods that may share
   * names with JS array/string helpers (`find`, `get`, `includes`, ...), so the
   * emitter must prefer the instance call instead of the collection helper.
   */
  private isPluginValue(input: any, scope: Scope): boolean {
    let node = unwrapChain(input);
    while (node) {
      if (node.type === 'AwaitExpression') {
        node = unwrapChain(node.argument);
        continue;
      }
      if (isIdentifier(node)) {
        return this.pluginVars.has(node.name)
          || this.importValues.has(node.name)
          || this.namespaceImports.has(node.name);
      }
      if (node.type === 'MemberExpression') {
        node = unwrapChain(node.object);
        continue;
      }
      if (node.type === 'CallExpression') {
        const callee = unwrapChain(node.callee);
        if (isIdentifier(callee)) {
          return this.importValues.has(callee.name) || this.namespaceImports.has(callee.name);
        }
        if (callee && callee.type === 'MemberExpression') {
          node = unwrapChain(callee.object);
          continue;
        }
        return false;
      }
      if (node.type === 'NewExpression') {
        const callee = unwrapChain(node.callee);
        return isIdentifier(callee) && (this.importValues.has(callee.name) || this.namespaceImports.has(callee.name));
      }
      return false;
    }
    return false;
  }

  private captureList(scope: Scope, exclude: Set<string>, byRef = false): string {
    const names: string[] = [];
    const seen = new Set<string>();
    for (const value of scope.values()) {
      if (!isSimplePhpVar(value)) continue;
      const bare = value.slice(1);
      if (exclude.has(bare) || seen.has(bare)) continue;
      seen.add(bare);
      names.push((byRef ? '&' : '') + value);
    }
    return names.length > 0 ? ` use (${names.join(', ')})` : '';
  }

  // ── Expressions ────────────────────────────────────────────────────────

  expr(input: any, scope: Scope): string {
    const node = unwrapChain(input);
    if (!node) return 'null';
    switch (node.type) {
      case 'Identifier':
        return this.identifier(node, scope);
      case 'Literal': {
        if (node.regex) return this.fail('Regular expression literals are not supported on the PHP target.', node);
        if (node.bigint !== undefined) return this.fail('BigInt literals are not supported on the PHP target.', node);
        if (typeof node.value === 'string') return phpString(node.value);
        if (node.value === null) return 'null';
        if (typeof node.value === 'boolean') return node.value ? 'true' : 'false';
        return String(node.value);
      }
      case 'TemplateLiteral':
        return this.templateLiteral(node, scope);
      case 'ArrayExpression':
        return this.arrayExpression(node, scope);
      case 'ObjectExpression':
        return this.objectExpression(node, scope);
      case 'MemberExpression':
        return this.member(node, scope);
      case 'CallExpression':
        return this.call(node, scope);
      case 'NewExpression':
        return this.newExpression(node, scope);
      case 'BinaryExpression':
        return this.binary(node, scope);
      case 'LogicalExpression':
        return this.logical(node, scope);
      case 'UnaryExpression':
        return this.unary(node, scope);
      case 'UpdateExpression': {
        const target = this.lvalue(node.argument, scope);
        return `(${node.prefix ? node.operator + target : target + node.operator})`;
      }
      case 'AssignmentExpression':
        return this.assignment(node, scope);
      case 'ConditionalExpression':
        return `(${this.cond(node.test, scope)} ? ${this.expr(node.consequent, scope)} : ${this.expr(node.alternate, scope)})`;
      case 'SequenceExpression': {
        const parts = node.expressions.map((e: any) => this.expr(e, scope));
        return `(${parts.join(', ')})`;
      }
      case 'ArrowFunctionExpression':
      case 'FunctionExpression':
        return this.closure(node, scope, false);
      case 'AwaitExpression':
        return this.await(node, scope);
      case 'ParenthesizedExpression':
        return `(${this.expr(node.expression, scope)})`;
      case 'TSAsExpression':
      case 'TSTypeAssertion':
      case 'TSNonNullExpression':
      case 'TSSatisfiesExpression':
        return this.expr(node.expression, scope);
      case 'TSInstantiationExpression':
        return this.expr(node.expression, scope);
      case 'ThisExpression':
        return this.fail('`this` is not supported in API route handlers compiled to PHP.', node);
      default:
        return this.fail(`Unsupported expression \`${node.type}\` in PHP target.`, node);
    }
  }

  private identifier(node: any, scope: Scope): string {
    const name = node.name;
    const bound = scope.get(name);
    if (bound) return bound;
    const imported = this.importValues.get(name);
    if (imported) return imported;
    if (name === 'undefined') return 'null';
    if (name === 'NaN') return 'NAN';
    if (name === 'Infinity') return 'INF';
    if (name === 'req' || name === 'request') return '$req';
    if (name === 'params') return '$params';
    if (name === 'VeskResponse' || name === 'Response') return RT + 'VeskResponse';
    if (name === 'VeskRequest' || name === 'Request') return RT + 'VeskRequest';
    if (name === 'process') return RT + 'process()';
    if (name === 'globalThis' || name === 'window' || name === 'document') {
      // Nested closures (depth 2+: event handlers, callbacks) never run
      // during PHP SSR — compile them to a stub that throws a descriptive
      // error if the server ever does execute them. Top-level and
      // component-body occurrences run on the server and stay compile
      // errors.
      if (this.fnDepth >= 2) return `${RT}browser_missing(${phpString(name)})`;
      this.fail(`\`${name}\` is not available in the PHP runtime.`, node);
    }
    return '$' + sanitizeIdent(name);
  }

  private templateLiteral(node: any, scope: Scope): string {
    if (node.expressions.length === 0) {
      return phpString(node.quasis.map((q: any) => q.value.cooked ?? q.value.raw).join(''));
    }
    const parts: string[] = [];
    for (let i = 0; i < node.quasis.length; i++) {
      const text = node.quasis[i].value.cooked ?? node.quasis[i].value.raw;
      if (text.length > 0) parts.push(phpString(text));
      if (i < node.expressions.length) parts.push(RT + `to_str(${this.expr(node.expressions[i], scope)})`);
    }
    return '(' + parts.join(' . ') + ')';
  }

  private arrayExpression(node: any, scope: Scope): string {
    const hasSpread = node.elements.some((e: any) => e && e.type === 'SpreadElement');
    if (!hasSpread) {
      const items = node.elements.map((e: any) => (e ? this.expr(e, scope) : 'null'));
      return '[' + items.join(', ') + ']';
    }
    const parts: string[] = [];
    for (const el of node.elements) {
      if (!el) { parts.push('null'); continue; }
      if (el.type === 'SpreadElement') parts.push(this.expr(el.argument, scope));
      else parts.push(this.expr(el, scope));
    }
    return RT + `array_concat(${parts.join(', ')})`;
  }

  private objectExpression(node: any, scope: Scope): string {
    const hasSpread = node.properties.some((p: any) => p.type === 'SpreadElement');
    const entries: string[] = [];
    const spreads: string[] = [];
    for (const prop of node.properties) {
      if (prop.type === 'SpreadElement') {
        spreads.push(this.expr(prop.argument, scope));
        continue;
      }
      if (prop.type !== 'Property' || prop.kind !== 'init') {
        this.fail('Getters, setters and methods in object literals are not supported on the PHP target.', prop);
      }
      const key = prop.computed ? this.expr(prop.key, scope) : phpKey(prop.key.name ?? prop.key.value);
      const value = prop.shorthand ? this.expr(prop.key, scope) : this.expr(prop.value, scope);
      entries.push(`${key} => ${value}`);
    }
    const obj = RT + `PhpObject::from([${entries.join(', ')}])`;
    if (!hasSpread) return obj;
    return RT + `object_merge(${[...spreads, obj].join(', ')})`;
  }

  private member(node: any, scope: Scope): string {
    if (node.computed) {
      return RT + `prop(${this.expr(node.object, scope)}, ${this.expr(node.property, scope)})`;
    }
    const propName = node.property.name;
    if (isIdentifier(node.object) && this.namespaceImports.has(node.object.name)) {
      const ns = this.namespaceImports.get(node.object.name)!;
      const symbol = ns[propName];
      if (!symbol) this.fail(`"${propName}" is not available from the PHP module namespace "${node.object.name}".`, node);
      return symbol;
    }
    if (this.isRequest(node.object, scope)) {
      return `$req->${propName}`;
    }
    if (isIdentifier(node.object, 'Response') || isIdentifier(node.object, 'VeskResponse')) {
      return RT + `VeskResponse::${propName}`;
    }
    if (isIdentifier(node.object, 'process') && propName === 'env') {
      return RT + 'process()->env';
    }
    if (propName === 'length') {
      return RT + `len(${this.expr(node.object, scope)})`;
    }
    if (propName === 'env' && isIdentifier(node.object, 'process')) {
      return RT + 'process()->env';
    }
    return RT + `prop(${this.expr(node.object, scope)}, ${phpKey(propName)})`;
  }

  private call(node: any, scope: Scope): string {
    const callee = unwrapChain(node.callee);
    const args = node.arguments.map((a: any) => (a.type === 'SpreadElement' ? this.expr(a.argument, scope) : this.expr(a, scope)));
    if (callee.type === 'Identifier') {
      return this.identifierCall(callee.name, args, node, scope);
    }
    if (callee.type === 'MemberExpression') {
      return this.memberCall(callee, node, args, scope);
    }
    return `${this.expr(callee, scope)}(${args.join(', ')})`;
  }

  private identifierCall(name: string, args: string[], node: any, scope: Scope): string {
    switch (name) {
      case 'parseInt': return RT + `parse_int(${args.join(', ')})`;
      case 'parseFloat': return RT + `parse_float(${args.join(', ')})`;
      case 'Number': return RT + `to_num(${args[0] ?? 'null'})`;
      case 'String': return RT + `to_str(${args[0] ?? 'null'})`;
      case 'Boolean': return `(bool)(${args[0] ?? 'null'})`;
      case 'isNaN': return `is_nan(${RT}to_num(${args[0] ?? 'null'}))`;
      case 'isFinite': return `is_finite(${RT}to_num(${args[0] ?? 'null'}))`;
      case 'encodeURIComponent': return `rawurlencode(${RT}to_str(${args[0] ?? "''"}))`;
      case 'decodeURIComponent': return `rawurldecode(${RT}to_str(${args[0] ?? "''"}))`;
      case 'structuredClone': return RT + `clone_value(${args[0] ?? 'null'})`;
      case 'snapshot': return RT + `snapshot(${args[0] ?? 'null'})`;
      case 'useParams': return '$params';
      // Client-side router hooks. These have server-side meanings during SSR
      // (the value hooks read the current request), so they map to runtime
      // helpers that return the request's values / no-op the navigation
      // actions — instead of falling through to an undefined `$usePathname(...)`
      // variable-function call that fataled the route during PHP SSR.
      case 'usePathname': return RT + 'vesk_usePathname()';
      case 'useSearchParams': return RT + 'vesk_useSearchParams()';
      case 'useNavigate': return RT + 'vesk_useNavigate()';
      case 'useRouter': return RT + 'vesk_useRouter()';
      case 'useLoadingIndicator': return RT + 'vesk_useLoadingIndicator()';
      case 'useFetch': return RT + `useFetch(${args.join(', ')})`;
      case 'defineAction':
      case 'required':
      case 'email':
      case 'minLength':
      case 'maxLength':
      case 'custom':
        return RT + `${name}(${args.join(', ')})`;
      case 'useRequest': return RT + 'useRequest()';
      case 'useBody': return RT + 'useBody()';
      case 'headers': return RT + 'headers()';
      case 'getServerContext': return RT + `getServerContext(${args.join(', ')})`;
      case 'setServerContext': return RT + `setServerContext(${args.join(', ')})`;
      case 'notFound': return RT + `throwNotFound(${args.join(', ')})`;
      case 'redirect': return RT + `VeskResponse::redirect(${args.join(', ')})`;
      case 'signCookie':
      case 'sign':
        return RT + `signCookie(${args.join(', ')})`;
      case 'cors':
        return RT + `cors(${args.join(', ')})`;
      case 'withValidation':
        return RT + `withValidation(${args.join(', ')})`;
      case 'fetch':
        return RT + `fetch_request(${args.join(', ')})`;
      case 'setTimeout':
      case 'setInterval':
      case 'clearTimeout':
      case 'clearInterval':
        // Browser timers are client behavior: handler/callback bodies are
        // dead code during SSR, so compile them to no-op stubs instead of
        // failing the whole page's SSR compilation (a named helper using
        // setTimeout used to take the entire route down with a warning).
        // The stub returns 0 so timer-id plumbing (clearTimeout(id)) stays
        // valid; the callback never fires on the server.
        return RT + (name === 'clearTimeout' || name === 'clearInterval' ? 'browser_timer_clear' : 'browser_timer') + `(${args.join(', ')})`;
    }
    const imported = this.importValues.get(name);
    if (imported) return `${imported}(${args.join(', ')})`;
    const bound = scope.get(name);
    if (bound) return `${bound}(${args.join(', ')})`;
    return `$${sanitizeIdent(name)}(${args.join(', ')})`;
  }

  private memberCall(callee: any, node: any, args: string[], scope: Scope): string {
    const objNode = unwrapChain(callee.object);
    const propName = callee.computed ? null : callee.property.name;

    // new URL(req.url).searchParams.get('x')
    if (propName === 'get' && objNode && objNode.type === 'MemberExpression' && !objNode.computed && isIdentifier(objNode.property, 'searchParams')) {
      return `${this.instanceTarget(objNode.object, scope)}->getQuery(${args.join(', ')})`;
    }

    // req.headers.get / req.cookies.get
    if (propName === 'get' && objNode && objNode.type === 'MemberExpression' && !objNode.computed) {
      if (isIdentifier(objNode.property, 'headers') && this.isRequest(objNode.object, scope)) {
        return `$req->header(${args[0] ?? "''"})`;
      }
      if (isIdentifier(objNode.property, 'cookies') && this.isRequest(objNode.object, scope)) {
        return `$req->cookie(${args[0] ?? "''"})`;
      }
      if (isIdentifier(objNode.property, 'query') && this.isRequest(objNode.object, scope)) {
        return RT + `prop($req->query, ${args[0] ?? "''"})`;
      }
      if (isIdentifier(objNode.property, 'params') && this.isRequest(objNode.object, scope)) {
        return RT + `prop($req->params, ${args[0] ?? "''"})`;
      }
    }

    // Request methods.
    if (this.isRequest(objNode, scope) && propName) {
      if (propName === 'json') return '$req->json()';
      if (propName === 'text') return '$req->text()';
      if (propName === 'getBody') return '$req->getBody()';
      if (propName === 'formData' || propName === 'form') return '$req->form()';
      if (propName === 'formDataAs') return `$req->formDataAs()`;
      if (propName === 'file') return `$req->file(${args.join(', ')})`;
      if (propName === 'files') return `$req->files(${args.join(', ')})`;
      if (propName === 'arrayBuffer' || propName === 'blob') {
        this.fail(`\`request.${propName}()\` is not supported on the PHP target.`, node);
      }
    }

    // Response headers are a Map on the JS side; the PHP response exposes
    // setHeader/getHeader instead of a mutable header object.
    if (propName && objNode && objNode.type === 'MemberExpression' && !objNode.computed && isIdentifier(objNode.property, 'headers') && !this.isRequest(objNode.object, scope) && !isContextLike(objNode.object)) {
      if (propName === 'set') return `${this.expr(objNode.object, scope)}->setHeader(${args.join(', ')})`;
      if (propName === 'get') return `${this.expr(objNode.object, scope)}->getHeader(${args[0] ?? "''"})`;
      if (propName === 'has') return `(${this.expr(objNode.object, scope)}->getHeader(${args[0] ?? "''"}) !== null)`;
    }

    // Header maps (`ctx.headers`, `headers()`).
    if (propName === 'get' && objNode && objNode.type === 'MemberExpression' && !objNode.computed && isIdentifier(objNode.property, 'headers')) {
      return RT + `header_get(${this.expr(objNode.object, scope)}->headers, ${args[0] ?? "''"})`;
    }

    // Plugin-mapped namespace imports (`import * as orm from "slintorm"`).
    if (isIdentifier(objNode) && this.namespaceImports.has(objNode.name)) {
      const ns = this.namespaceImports.get(objNode.name)!;
      const symbol = propName ? ns[propName] : undefined;
      if (!symbol) this.fail(`"${String(propName)}" is not available from the PHP module namespace "${objNode.name}".`, node);
      return `${symbol}(${args.join(', ')})`;
    }

    // Static namespaces.
    if (isIdentifier(objNode)) {
      if (objNode.name === 'Response' || objNode.name === 'VeskResponse') {
        return this.responseStatic(propName, args, node);
      }
      if (objNode.name === 'JSON') {
        if (propName === 'stringify') return RT + `json_encode_value(${args[0] ?? 'null'})`;
        if (propName === 'parse') return RT + `json_decode_value(${args[0] ?? "''"})`;
      }
      if (objNode.name === 'Object') {
        if (propName === 'keys') return `array_keys(${RT}to_array(${args[0] ?? 'null'}))`;
        if (propName === 'values') return `array_values(${RT}to_array(${args[0] ?? 'null'}))`;
        if (propName === 'entries') return RT + `object_entries(${args[0] ?? 'null'})`;
        if (propName === 'assign') return RT + `object_assign(${args.join(', ')})`;
        if (propName === 'freeze') return `(${args[0] ?? 'null'})`;
        if (propName === 'fromEntries') return RT + `object_from_entries(${args[0] ?? '[]'})`;
      }
      if (objNode.name === 'Array') {
        if (propName === 'isArray') return `is_array(${args[0] ?? 'null'})`;
        if (propName === 'from') return RT + `array_from(${args[0] ?? 'null'})`;
      }
      if (objNode.name === 'Math') {
        return this.mathCall(propName, args, node);
      }
      if (objNode.name === 'Number') {
        if (propName === 'parseInt') return RT + `parse_int(${args.join(', ')})`;
        if (propName === 'parseFloat') return RT + `parse_float(${args.join(', ')})`;
        if (propName === 'isFinite') return `is_finite(${RT}to_num(${args[0] ?? 'null'}))`;
        if (propName === 'isInteger') return `is_int(${RT}to_num(${args[0] ?? 'null'}))`;
        if (propName === 'isNaN') return `is_nan(${RT}to_num(${args[0] ?? 'null'}))`;
      }
      if (objNode.name === 'Date') {
        if (propName === 'now') return RT + 'now_ms()';
        this.fail(`\`Date.${propName}\` is not supported on the PHP target.`, node);
      }
      if (objNode.name === 'console') {
        if (propName === 'log' || propName === 'info' || propName === 'warn' || propName === 'error' || propName === 'debug') {
          return `error_log(${RT}join_logs([${args.join(', ')}]))`;
        }
      }
    }

    if (!propName) this.fail('Computed method calls are not supported on the PHP target.', node);

    if (this.isPluginValue(objNode, scope)) {
      return `${this.instanceTarget(objNode, scope)}->${propName}(${args.join(', ')})`;
    }

    if (DATE_METHODS.has(propName)) {
      return RT + `date_${propName}(${this.expr(objNode, scope)})`;
    }

    if (NUMBER_METHODS.has(propName)) {
      return RT + `number_${propName}(${this.expr(objNode, scope)}${args.length ? ', ' + args.join(', ') : ''})`;
    }

    if (STRING_METHODS.has(propName)) {
      return this.stringMethod(propName, objNode, args, node, scope);
    }

    if (ARRAY_METHODS.has(propName)) {
      return this.arrayMethod(propName, objNode, args, node, scope);
    }

    if (RESPONSE_METHODS.has(propName)) {
      const target = this.instanceTarget(objNode, scope);
      // PHP forbids a static and an instance method sharing a name, so the
      // chainable `.redirect()` maps to `redirectTo()` while the static
      // `VeskResponse.redirect()` keeps its JS name.
      const method = propName === 'redirect' ? 'redirectTo' : propName;
      return `${target}->${method}(${args.join(', ')})`;
    }

    // Fallback: instance methods on user/runtime objects (files, form data,
    // middleware context, third-party objects). The PHP runtime classes
    // implement the matching methods.
    return `${this.instanceTarget(objNode, scope)}->${propName}(${args.join(', ')})`;
  }

  /** PHP needs `(new Foo(...))->bar()`; bare `new Foo(...)->bar()` is a parse error. */
  private instanceTarget(node: any, scope: Scope): string {
    const target = this.expr(node, scope);
    return node && node.type === 'NewExpression' ? `(${target})` : target;
  }

  private responseStatic(propName: string | null, args: string[], node: any): string {
    switch (propName) {
      case 'json': return RT + `VeskResponse::json(${args.join(', ')})`;
      case 'html': return RT + `VeskResponse::html(${args.join(', ')})`;
      case 'text': return RT + `VeskResponse::text(${args.join(', ')})`;
      case 'redirect': return RT + `VeskResponse::redirect(${args.join(', ')})`;
      case 'make': return RT + `VeskResponse::make(${args.join(', ')})`;
      case 'rewrite':
      case 'next':
      case 'stream':
        this.fail(`\`Response.${propName}()\` is not supported on the PHP target.`, node);
        break;
    }
    this.fail(`Unknown Response helper \`${String(propName)}\`.`, node);
  }

  private mathCall(propName: string | null, args: string[], node: any): string {
    switch (propName) {
      case 'floor': return `floor(${RT}to_num(${args[0] ?? '0'}))`;
      case 'ceil': return `ceil(${RT}to_num(${args[0] ?? '0'}))`;
      case 'round': return `round(${RT}to_num(${args[0] ?? '0'}))`;
      case 'abs': return `abs(${RT}to_num(${args[0] ?? '0'}))`;
      case 'trunc': return `intval(${RT}to_num(${args[0] ?? '0'}))`;
      case 'pow': return `pow(${RT}to_num(${args[0] ?? '0'}), ${RT}to_num(${args[1] ?? '0'}))`;
      case 'sqrt': return `sqrt(${RT}to_num(${args[0] ?? '0'}))`;
      case 'min': return `min(${args.join(', ')})`;
      case 'max': return `max(${args.join(', ')})`;
      case 'sign': return RT + `sign(${RT}to_num(${args[0] ?? '0'}))`;
      case 'random': return RT + 'random()';
      default:
        this.fail(`\`Math.${String(propName)}\` is not supported on the PHP target.`, node);
    }
  }

  private stringMethod(propName: string, objNode: any, args: string[], node: any, scope: Scope): string {
    const recv = this.expr(objNode, scope);
    switch (propName) {
      case 'toUpperCase': return `strtoupper(${RT}to_str(${recv}))`;
      case 'toLowerCase': return `strtolower(${RT}to_str(${recv}))`;
      case 'trim': return `trim(${RT}to_str(${recv}))`;
      case 'trimStart': return `ltrim(${RT}to_str(${recv}))`;
      case 'trimEnd': return `rtrim(${RT}to_str(${recv}))`;
      case 'split': return `explode(${RT}to_str(${args[0] ?? "','"}), ${RT}to_str(${recv}))`;
      case 'slice':
      case 'substring':
      case 'substr': return RT + `slice(${recv}${args.length ? ', ' + args.join(', ') : ''})`;
      case 'startsWith': return RT + `starts_with(${recv}, ${args[0] ?? "''"})`;
      case 'endsWith': return RT + `ends_with(${recv}, ${args[0] ?? "''"})`;
      case 'includes': return RT + `contains(${recv}, ${args[0] ?? "''"})`;
      case 'indexOf': return RT + `index_of(${recv}, ${args[0] ?? "''"})`;
      case 'replace': return RT + `replace_first(${recv}, ${args[0] ?? "''"}, ${args[1] ?? "''"})`;
      case 'replaceAll': return `str_replace(${RT}to_str(${args[0] ?? "''"}), ${RT}to_str(${args[1] ?? "''"}), ${RT}to_str(${recv}))`;
      case 'charAt': return RT + `char_at(${recv}, ${args[0] ?? '0'})`;
      case 'charCodeAt': return RT + `char_code_at(${recv}, ${args[0] ?? '0'})`;
      case 'padStart': return RT + `pad_start(${recv}, ${args[0] ?? '0'}, ${args[1] ?? "' '"})`;
      case 'padEnd': return RT + `pad_end(${recv}, ${args[0] ?? '0'}, ${args[1] ?? "' '"})`;
      case 'repeat': return `str_repeat(${RT}to_str(${recv}), ${RT}to_int(${args[0] ?? '0'}))`;
      case 'toString': return RT + `to_str(${recv})`;
    }
    this.fail(`String method \`${propName}\` is not supported on the PHP target.`, node);
  }

  private arrayMethod(propName: string, objNode: any, args: string[], node: any, scope: Scope): string {
    const recv = this.expr(objNode, scope);
    switch (propName) {
      case 'map': return `array_map(${args[0] ?? 'null'}, ${RT}to_array(${recv}))`;
      case 'filter': return `array_values(array_filter(${RT}to_array(${recv}), ${args[0] ?? 'null'}))`;
      case 'forEach': return RT + `for_each_value(${RT}to_array(${recv}), ${args[0] ?? 'null'})`;
      case 'reduce': return `array_reduce(${RT}to_array(${recv}), ${args[0] ?? 'null'}, ${args[1] ?? 'null'})`;
      case 'some': return RT + `some(${RT}to_array(${recv}), ${args[0] ?? 'null'})`;
      case 'every': return RT + `every(${RT}to_array(${recv}), ${args[0] ?? 'null'})`;
      case 'find': return RT + `find_value(${RT}to_array(${recv}), ${args[0] ?? 'null'})`;
      case 'findIndex': return RT + `find_index(${RT}to_array(${recv}), ${args[0] ?? 'null'})`;
      case 'sort': return RT + `sort_values(${recv}${args.length ? ', ' + args.join(', ') : ''})`;
      case 'reverse': return `array_reverse(${RT}to_array(${recv}))`;
      case 'join': return `implode(${RT}to_str(${args[0] ?? "','"}), ${RT}to_array(${recv}))`;
      case 'includes': return RT + `contains(${recv}, ${args[0] ?? 'null'})`;
      case 'indexOf': return RT + `index_of(${recv}, ${args[0] ?? 'null'})`;
      case 'concat': return RT + `array_concat(${RT}to_array(${recv})${args.length ? ', ' + args.join(', ') : ''})`;
      case 'slice': return RT + `slice(${recv}${args.length ? ', ' + args.join(', ') : ''})`;
      case 'push':
      case 'pop':
      case 'shift':
      case 'unshift':
        this.fail(`\`array.${propName}()\` must be used as a statement (mutating call) and cannot be composed in an expression on the PHP target.`, node);
        break;
    }
    this.fail(`Array method \`${propName}\` is not supported on the PHP target.`, node);
  }

  private newExpression(node: any, scope: Scope): string {
    const callee = unwrapChain(node.callee);
    if (isIdentifier(callee, 'Date')) {
      const arg = node.arguments?.[0];
      return RT + `date_from_ms(${arg ? this.expr(arg, scope) : RT + 'now_ms()'})`;
    }
    if (callee && callee.type === 'Identifier' && this.importValues.has(callee.name)) {
      const args = node.arguments.map((a: any) => this.expr(a, scope));
      return `new ${this.importValues.get(callee.name)}(${args.join(', ')})`;
    }
    if (callee && callee.type === 'MemberExpression' && !callee.computed && isIdentifier(callee.object) && this.namespaceImports.has(callee.object.name)) {
      const ns = this.namespaceImports.get(callee.object.name)!;
      const symbol = ns[callee.property.name];
      if (!symbol) this.fail(`"${callee.property.name}" is not available from the PHP module namespace "${callee.object.name}".`, node);
      const args = node.arguments.map((a: any) => this.expr(a, scope));
      return `new ${symbol}(${args.join(', ')})`;
    }
    if (isIdentifier(callee, 'Response') || isIdentifier(callee, 'VeskResponse')) {
      const args = node.arguments.map((a: any) => this.expr(a, scope));
      return RT + `VeskResponse::make(${args.join(', ')})`;
    }
    if (isIdentifier(callee, 'Error') || isIdentifier(callee, 'TypeError') || isIdentifier(callee, 'RangeError')) {
      const args = node.arguments.map((a: any) => this.expr(a, scope));
      return `new \\RuntimeException(${args.join(', ')})`;
    }
    if (isIdentifier(callee, 'NotFoundError')) {
      const args = node.arguments.map((a: any) => this.expr(a, scope));
      return `new ${RT}NotFoundException(${args.join(', ')})`;
    }
    if (isIdentifier(callee, 'URL')) {
      const args = node.arguments.map((a: any) => this.expr(a, scope));
      return `new ${RT}Url(${args.join(', ')})`;
    }
    if (isIdentifier(callee, 'Response') || isIdentifier(callee, 'VeskResponse')) {
      const args = node.arguments.map((a: any) => this.expr(a, scope));
      return `${RT}VeskResponse::make(${args.join(', ')})`;
    }
    // SlintORM (PHP target): schema-driven manager, no ctor args needed.
    if (isIdentifier(callee, 'ORMManager') || isIdentifier(callee, 'OrmManager')) {
      return `new \\Slintorm\\OrmManager()`;
    }
    const collections: Record<string, string> = {
      TrackedArray: 'tracked_array',
      TrackedObject: 'tracked_object',
      TrackedMap: 'tracked_map',
      TrackedSet: 'tracked_set',
      Map: 'tracked_map',
      Set: 'tracked_set',
    };
    if (callee.type === 'Identifier' && collections[callee.name]) {
      const args = node.arguments.map((a: any) => this.expr(a, scope));
      return RT + `${collections[callee.name]}(${args.join(', ')})`;
    }
    // Unsupported constructors inside client-only closures (depth 2+: event
    // handlers, effect/callback bodies) are dead code during SSR. Stub them
    // with the same throwing placeholder the window/document identifier gate
    // uses, instead of hard-failing the whole route — they run fine on the
    // client, and only a genuinely server-reachable use is a compile error.
    if (this.fnDepth >= 2) {
      const ctorName = callee.type === 'Identifier'
        ? callee.name
        : (callee.type === 'MemberExpression' ? String(callee.property?.name ?? 'member') : 'expression');
      return `${RT}browser_missing(${phpString('new ' + ctorName)})`;
    }
    if (isIdentifier(callee, 'WeakMap') || isIdentifier(callee, 'WeakSet')) {
      this.fail(`\`${callee.name}\` is not supported on the PHP target. Use plain objects or arrays.`, node);
    }
    this.fail(`\`new ${callee.name ?? callee.type}\` is not supported on the PHP target.`, node);
  }

  private binary(node: any, scope: Scope): string {
    const left = this.expr(node.left, scope);
    const right = this.expr(node.right, scope);
    switch (node.operator) {
      case '+': return RT + `add(${left}, ${right})`;
      case '===':
      case '!==':
      case '==':
      case '!=':
      case '<':
      case '>':
      case '<=':
      case '>=':
      case '-':
      case '*':
      case '/':
      case '%':
      case '**':
      case '&':
      case '|':
      case '^':
      case '<<':
      case '>>':
      case '>>>':
        return `(${left} ${node.operator === '>>>' ? '>>' : node.operator} ${right})`;
      case 'in':
        return RT + `has_key(${right}, ${left})`;
      case 'instanceof': {
        const rightNode = unwrapChain(node.right);
        const name = rightNode && rightNode.type === 'Identifier' ? rightNode.name : '';
        const classes: Record<string, string> = {
          VeskRequest: '\\Vesk\\Rt\\VeskRequest',
          Request: '\\Vesk\\Rt\\VeskRequest',
          VeskResponse: '\\Vesk\\Rt\\VeskResponse',
          Response: '\\Vesk\\Rt\\VeskResponse',
          File: '\\Vesk\\Rt\\VeskFile',
          Blob: '\\Vesk\\Rt\\VeskFile',
          Error: '\\Throwable',
          TypeError: '\\Throwable',
          RangeError: '\\Throwable',
          NotFoundError: '\\Vesk\\Rt\\NotFoundException',
        };
        if (name === 'Map' || name === 'Set' || name === 'WeakMap' || name === 'WeakSet') return 'true';
        const imported = name ? this.importValues.get(name) : undefined;
        const cls = imported ?? classes[name] ?? `\\${name || 'stdClass'}`;
        return `(${left} instanceof ${cls})`;
      }
    }
    this.fail(`Unsupported binary operator \`${node.operator}\`.`, node);
  }

  private logical(node: any, scope: Scope): string {
    const left = this.expr(node.left, scope);
    const right = this.expr(node.right, scope);
    switch (node.operator) {
      // JS `||`/`&&` return an operand, PHP's return a bool; the helpers keep
      // value semantics (with JS truthiness) for the common side-effect-free case.
      case '||': return `${RT}or_value(${left}, ${right})`;
      case '&&': return `${RT}and_value(${left}, ${right})`;
      case '??': return `(${left} ?? ${right})`;
    }
    this.fail(`Unsupported logical operator \`${node.operator}\`.`, node);
  }

  private cond(node: any, scope: Scope): string {
    return `${RT}truthy(${this.expr(node, scope)})`;
  }

  private unary(node: any, scope: Scope): string {
    if (node.operator === 'typeof') {
      const a = node.argument;
      if (a && a.type === 'Identifier' && (a.name === 'window' || a.name === 'document' || a.name === 'globalThis')) {
        // Browser globals are undefined during PHP SSR, so the classic
        // `typeof window !== 'undefined'` guard keeps working.
        return `'undefined'`;
      }
    }
    const arg = this.expr(node.argument, scope);
    switch (node.operator) {
      case '!': return `(!${RT}truthy(${arg}))`;
      case '-': return `(-${arg})`;
      case '+': return RT + `to_num(${arg})`;
      case '~': return `(~${arg})`;
      case 'typeof': return RT + `type_of(${arg})`;
      case 'void': return `(null)`;
      case 'delete':
        this.fail('`delete` is not supported on the PHP target.', node);
        break;
    }
    this.fail(`Unsupported unary operator \`${node.operator}\`.`, node);
  }

  private assignment(node: any, scope: Scope): string {
    const target = this.lvalue(node.left, scope);
    const value = this.expr(node.right, scope);
    switch (node.operator) {
      case '=': return `(${target} = ${value})`;
      case '+=': return `(${target} = ${RT}add(${target}, ${value}))`;
      case '-=': return `(${target} = (${target} - ${value}))`;
      case '*=': return `(${target} = (${target} * ${value}))`;
      case '/=': return `(${target} = (${target} / ${value}))`;
      case '%=': return `(${target} = (${target} % ${value}))`;
      case '??=': return `(${target} = ${target} ?? ${value})`;
      case '||=': return `(${target} = ${target} || ${value})`;
      case '&&=': return `(${target} = ${target} && ${value})`;
      case '|=': return `(${target} = (${target} | ${value}))`;
      case '&=': return `(${target} = (${target} & ${value}))`;
      case '^=': return `(${target} = (${target} ^ ${value}))`;
    }
    this.fail(`Unsupported assignment operator \`${node.operator}\`.`, node);
  }

  /**
   * Emit an assignable PHP lvalue. JS property writes become PHP array access;
   * PhpObject (an ArrayObject) accepts the same `[key] = value` form.
   */
  private lvalue(input: any, scope: Scope): string {
    const node = unwrapChain(input);
    if (!node) this.fail('Invalid assignment target.', input);
    switch (node.type) {
      case 'Identifier':
        return this.identifier(node, scope);
      case 'MemberExpression': {
        if (node.computed) {
          return `${this.lvalue(node.object, scope)}[${this.expr(node.property, scope)}]`;
        }
        const propName = node.property.name;
        if (this.isRequest(node.object, scope)) return `$req->${propName}`;
        if (isIdentifier(node.object, 'process')) {
          this.fail('Assigning to `process.env` is not supported on the PHP target.', node);
        }
        return `${this.lvalue(node.object, scope)}[${phpKey(propName)}]`;
      }
      case 'TSAsExpression':
      case 'TSTypeAssertion':
      case 'TSNonNullExpression':
      case 'TSSatisfiesExpression':
        return this.lvalue(node.expression, scope);
    }
    this.fail(`Unsupported assignment target \`${node.type}\`.`, node);
  }

  private await(node: any, scope: Scope): string {
    const arg = node.argument;
    if (isIdentifier(arg, 'params')) return '$params';
    if (isSleepPromise(arg)) {
      return RT + `sleep_ms(${this.sleepDelay(arg, scope)})`;
    }
    return this.expr(arg, scope);
  }

  private sleepDelay(node: any, scope: Scope): string {
    const call = node.arguments && node.arguments[0];
    if (!call || call.type !== 'CallExpression') return '0';
    const target = unwrapChain(call.callee);
    if (target && target.type === 'Identifier' && isIdentifier(target, 'setTimeout')) {
      return this.expr(call.arguments[1] ?? { type: 'Literal', value: 0 }, scope);
    }
    if (target && target.type === 'MemberExpression' && !target.computed && isIdentifier(target.property, 'setTimeout')) {
      return this.expr(call.arguments[1] ?? { type: 'Literal', value: 0 }, scope);
    }
    return '0';
  }

  private closure(fn: any, scope: Scope, byRef: boolean): string {
    const local = new Map(scope);
    const bodyLines: string[] = [];
    const params = this.emitParams(fn.params, local, bodyLines);
    const declared = new Set<string>();
    for (const param of fn.params ?? []) this.bindingNames(param, declared);
    const captures = this.captureList(scope, declared, byRef);
    this.fnDepth++;
    let inner: string;
    try {
      inner = this.emitFunctionBody(fn, local, bodyLines);
    } finally {
      this.fnDepth--;
    }
    return `function (${params.join(', ')})${captures} {\n${inner}}`;
  }

  private bindingNames(node: any, out: Set<string>): void {
    if (!node) return;
    switch (node.type) {
      case 'Identifier':
        out.add(node.name);
        return;
      case 'AssignmentPattern':
        this.bindingNames(node.left, out);
        return;
      case 'RestElement':
        this.bindingNames(node.argument, out);
        return;
      case 'ObjectPattern':
        for (const prop of node.properties ?? []) {
          if (prop.type === 'RestElement') this.bindingNames(prop.argument, out);
          else this.bindingNames(prop.value, out);
        }
        return;
      case 'ArrayPattern':
        for (const element of node.elements ?? []) this.bindingNames(element, out);
        return;
      case 'TSParameterProperty':
        this.bindingNames(node.parameter, out);
        return;
    }
  }

  private emitParams(params: any[], scope: Scope, prelude: string[]): string[] {
    const out: string[] = [];
    for (const p of params) {
      const param = p.type === 'AssignmentPattern' ? p.left : p;
      if (param.type === 'RestElement') {
        const name = '$' + sanitizeIdent(param.argument.name);
        scope.set(param.argument.name, name);
        out.push('...' + name);
        continue;
      }
      if (isIdentifier(param)) {
        const v = this.bind(param.name, scope);
        if (p.type === 'AssignmentPattern') {
          out.push(`${v} = ${this.expr(p.right, scope)}`);
        } else if (p.optional) {
          // TS optional parameter (`b?: T`) without a default: PHP keeps a
          // parameter required unless it has an explicit default, so a call
          // with fewer arguments would fatal with ArgumentCountError even
          // though the TypeScript call site type-checks. `null` mirrors the
          // JS `undefined` semantics closely enough for PHP-side code.
          out.push(`${v} = null`);
        } else {
          out.push(v);
        }
        continue;
      }
      const temp = this.temp('__p');
      out.push(temp);
      this.emitPattern(param, temp, scope, prelude);
    }
    return out;
  }

  private emitFunctionBody(fn: any, scope: Scope, prelude: string[]): string {
    const body = fn.body;
    if (body.type !== 'BlockStatement') {
      return `${prelude.join('')}  return ${this.expr(body, scope)};\n`;
    }
    const inner: string[] = [...prelude];
    this.stmts(body.body, scope, inner, '  ');
    return inner.join('');
  }

  // ── Statements ─────────────────────────────────────────────────────────

  stmts(nodes: any[], scope: Scope, out: string[], indent: string): void {
    for (const node of nodes) this.stmt(node, scope, out, indent);
  }

  private line(out: string[], indent: string, text: string): void {
    out.push(`${indent}${text}\n`);
  }

  private stmt(node: any, scope: Scope, out: string[], indent: string): void {
    if (!node) return;
    switch (node.type) {
      case 'ExpressionStatement':
        this.line(out, indent, this.expressionStatement(node.expression, scope) + ';');
        return;
      case 'VariableDeclaration':
        this.variableDeclaration(node, scope, out, indent);
        return;
      case 'ReturnStatement':
        this.line(out, indent, node.argument ? `return ${this.expr(node.argument, scope)};` : 'return null;');
        return;
      case 'IfStatement':
        this.line(out, indent, `if (${this.cond(node.test, scope)}) {`);
        this.stmts(node.consequent.type === 'BlockStatement' ? node.consequent.body : [node.consequent], scope, out, indent + '  ');
        if (node.alternate) {
          if (node.alternate.type === 'IfStatement') {
            const nested: string[] = [];
            this.stmt(node.alternate, scope, nested, indent);
            out.push(indent + '} else {\n' + nested.join('') + indent + '}\n');
            return;
          }
          this.line(out, indent, '} else {');
          this.stmts(node.alternate.type === 'BlockStatement' ? node.alternate.body : [node.alternate], scope, out, indent + '  ');
        }
        this.line(out, indent, '}');
        return;
      case 'BlockStatement':
        this.line(out, indent, '{');
        this.stmts(node.body, scope, out, indent + '  ');
        this.line(out, indent, '}');
        return;
      case 'ForOfStatement':
        this.forOf(node, scope, out, indent);
        return;
      case 'ForStatement':
        this.forStatement(node, scope, out, indent);
        return;
      case 'WhileStatement':
        this.line(out, indent, `while (${this.cond(node.test, scope)}) {`);
        this.stmts(node.body.type === 'BlockStatement' ? node.body.body : [node.body], scope, out, indent + '  ');
        this.line(out, indent, '}');
        return;
      case 'DoWhileStatement':
        this.line(out, indent, 'do {');
        this.stmts(node.body.type === 'BlockStatement' ? node.body.body : [node.body], scope, out, indent + '  ');
        this.line(out, indent, `} while (${this.cond(node.test, scope)});`);
        return;
      case 'TryStatement':
        this.tryStatement(node, scope, out, indent);
        return;
      case 'ThrowStatement':
        this.line(out, indent, `throw ${this.expr(node.argument, scope)};`);
        return;
      case 'BreakStatement':
        this.line(out, indent, node.label ? `break ${node.label.name};` : 'break;');
        return;
      case 'ContinueStatement':
        this.line(out, indent, node.label ? `continue ${node.label.name};` : 'continue;');
        return;
      case 'EmptyStatement':
        return;
      case 'SwitchStatement':
        this.switchStatement(node, scope, out, indent);
        return;
      case 'LabeledStatement':
        this.stmt(node.body, scope, out, indent);
        return;
      case 'FunctionDeclaration':
        this.moduleFunction(node, scope, out, indent);
        return;
      case 'TSInterfaceDeclaration':
      case 'TSTypeAliasDeclaration':
      case 'TSDeclareFunction':
      case 'TSModuleDeclaration':
      case 'TSImportEqualsDeclaration':
        return;
      case 'ClassDeclaration':
      case 'ClassExpression':
        this.fail('Classes are not supported in API route modules compiled to PHP. Use plain functions and objects.', node);
        break;
      case 'ImportDeclaration':
        return;
      default:
        this.fail(`Unsupported statement \`${node.type}\` in PHP target.`, node);
    }
  }

  private expressionStatement(expr: any, scope: Scope): string {
    // array.push(x) mutates the array; compile to an append statement.
    if (expr.type === 'CallExpression' && expr.callee.type === 'MemberExpression' && !expr.callee.computed) {
      const propName = expr.callee.property.name;
      if (propName === 'push') {
        const target = this.lvalue(expr.callee.object, scope);
        const args = expr.arguments.map((a: any) => this.expr(a, scope));
        return `${target} = ${RT}array_concat(${target}, [${args.join(', ')}])`;
      }
      if (propName === 'unshift') {
        const target = this.lvalue(expr.callee.object, scope);
        const args = expr.arguments.map((a: any) => this.expr(a, scope));
        return `${target} = ${RT}array_concat([${args.join(', ')}], ${target})`;
      }
    }
    return this.expr(expr, scope);
  }

  private variableDeclaration(node: any, scope: Scope, out: string[], indent: string): void {
    for (const decl of node.declarations) {
      const init = decl.init ? this.expr(decl.init, scope) : 'null';
      const pluginInit = decl.init ? this.isPluginValue(decl.init, scope) : false;
      if (isIdentifier(decl.id)) {
        if (pluginInit) this.pluginVars.add(decl.id.name);
        const v = this.bind(decl.id.name, scope);
        this.line(out, indent, `${v} = ${init};`);
        continue;
      }
      const temp = this.temp();
      this.line(out, indent, `${temp} = ${init};`);
      this.emitPattern(decl.id, temp, scope, out, indent);
    }
  }

  private emitPattern(pattern: any, source: string, scope: Scope, out: string[], indent = ''): void {
    if (pattern.type === 'ObjectPattern') {
      const keys: string[] = [];
      for (const prop of pattern.properties) {
        if (prop.type === 'RestElement') {
          const name = this.bind(prop.argument.name, scope);
          this.line(out, indent, `${name} = ${RT}object_rest(${source}, [${keys.map((k) => phpKey(k)).join(', ')}]);`);
          continue;
        }
        const keyName = prop.computed ? null : (prop.key.name ?? prop.key.value);
        if (prop.computed) this.fail('Computed destructuring keys are not supported on the PHP target.', prop);
        keys.push(String(keyName));
        const value = prop.value;
        if (isIdentifier(value)) {
          const name = this.bind(value.name, scope);
          this.line(out, indent, `${name} = ${RT}prop(${source}, ${phpKey(String(keyName))});`);
        } else if (value.type === 'AssignmentPattern' && isIdentifier(value.left)) {
          const name = this.bind(value.left.name, scope);
          this.line(out, indent, `${name} = ${RT}prop(${source}, ${phpKey(String(keyName))}) ?? ${this.expr(value.right, scope)};`);
        } else {
          const temp = this.temp();
          this.line(out, indent, `${temp} = ${RT}prop(${source}, ${phpKey(String(keyName))});`);
          this.emitPattern(value, temp, scope, out, indent);
        }
      }
      return;
    }
    if (pattern.type === 'ArrayPattern') {
      for (let i = 0; i < pattern.elements.length; i++) {
        const el = pattern.elements[i];
        if (!el) continue;
        if (el.type === 'RestElement') {
          const name = this.bind(el.argument.name, scope);
          this.line(out, indent, `${name} = ${RT}slice(${source}, ${i});`);
          continue;
        }
        const value = el.type === 'AssignmentPattern' ? el.left : el;
        if (isIdentifier(value)) {
          const name = this.bind(value.name, scope);
          this.line(out, indent, `${name} = ${RT}prop(${source}, ${i});`);
        } else {
          const temp = this.temp();
          this.line(out, indent, `${temp} = ${RT}prop(${source}, ${i});`);
          this.emitPattern(value, temp, scope, out, indent);
        }
      }
      return;
    }
    if (isIdentifier(pattern)) {
      const name = this.bind(pattern.name, scope);
      this.line(out, indent, `${name} = ${source};`);
      return;
    }
    this.fail(`Unsupported binding pattern \`${pattern.type}\`.`, pattern);
  }

  private forOf(node: any, scope: Scope, out: string[], indent: string): void {
    const right = this.expr(node.right, scope);
    const left = node.left.type === 'VariableDeclaration' ? node.left.declarations[0].id : node.left;
    if (isIdentifier(left)) {
      const v = this.bind(left.name, scope);
      this.line(out, indent, `foreach (${RT}iter(${right}) as ${v}) {`);
      this.stmts(node.body.type === 'BlockStatement' ? node.body.body : [node.body], scope, out, indent + '  ');
      this.line(out, indent, '}');
      return;
    }
    const temp = this.temp('__e');
    this.line(out, indent, `foreach (${RT}iter(${right}) as ${temp}) {`);
    const prelude: string[] = [];
    this.emitPattern(left, temp, scope, prelude, '');
    for (const l of prelude) out.push(indent + '  ' + l);
    this.stmts(node.body.type === 'BlockStatement' ? node.body.body : [node.body], scope, out, indent + '  ');
    this.line(out, indent, '}');
  }

  private forStatement(node: any, scope: Scope, out: string[], indent: string): void {
    // PHP has no comma-list of statements in a for-init; emit the init
    // statements on their own lines before the loop instead.
    if (node.init) {
      if (node.init.type === 'VariableDeclaration') {
        this.variableDeclaration(node.init, scope, out, indent);
      } else {
        this.line(out, indent, this.expressionStatement(node.init, scope) + ';');
      }
    }
    const test = node.test ? this.cond(node.test, scope) : 'true';
    const update = node.update ? this.expr(node.update, scope) : '';
    this.line(out, indent, `for (; ${test}; ${update}) {`);
    this.stmts(node.body.type === 'BlockStatement' ? node.body.body : [node.body], scope, out, indent + '  ');
    this.line(out, indent, '}');
  }

  private tryStatement(node: any, scope: Scope, out: string[], indent: string): void {
    this.line(out, indent, 'try {');
    this.stmts(node.block.body, scope, out, indent + '  ');
    if (node.handler) {
      const param = node.handler.param;
      const catchVar = param && isIdentifier(param) ? this.bind(param.name, scope) : this.temp('__err');
      this.line(out, indent, `} catch (\\Throwable ${catchVar}) {`);
      this.stmts(node.handler.body.body, scope, out, indent + '  ');
      this.line(out, indent, '}');
    } else {
      this.line(out, indent, '} catch (\\Throwable $__err) {');
      this.line(out, indent, '  throw $__err;');
      this.line(out, indent, '}');
    }
    if (node.finalizer) {
      this.line(out, indent, 'finally {');
      this.stmts(node.finalizer.body, scope, out, indent + '  ');
      this.line(out, indent, '}');
    }
  }

  private switchStatement(node: any, scope: Scope, out: string[], indent: string): void {
    this.line(out, indent, `switch (${this.expr(node.discriminant, scope)}) {`);
    for (const c of node.cases) {
      if (c.test) this.line(out, indent, `  case ${this.expr(c.test, scope)}:`);
      else this.line(out, indent, '  default:');
      this.stmts(c.consequent, scope, out, indent + '    ');
    }
    this.line(out, indent, '}');
  }

  // ── Module emission ────────────────────────────────────────────────────

  private moduleFunction(node: any, scope: Scope, out: string[], indent: string): void {
    if (!node.id) {
      this.fail('Anonymous module-level function declarations are not supported.', node);
    }
    const name = node.id.name;
    const v = scope.get(name) ?? this.bind(name, scope);
    const local = new Map(scope);
    const prelude: string[] = [];
    const params = this.emitParams(node.params, local, prelude);
    const captures = this.captureList(scope, new Set(), true);
    const body: string[] = prelude;
    this.fnDepth++;
    try {
      if (node.body.type === 'BlockStatement') this.stmts(node.body.body, local, body, indent + '  ');
      else body.push(`${indent}  return ${this.expr(node.body, local)};\n`);
    } finally {
      this.fnDepth--;
    }
    this.line(out, indent, `${v} = function (${params.join(', ')})${captures} {`);
    for (const b of body) out.push(b);
    this.line(out, indent, '};');
  }

  collectImports(modules: ModuleSource[]): void {
    for (const mod of modules) {
      for (const statement of mod.program.body) {
        if (!statement || statement.type !== 'ImportDeclaration' || statement.importKind === 'type') continue;
        const spec = statement.source.value;
        const binding = this.moduleMap[spec];
        if (!binding) continue;
        for (const specifier of statement.specifiers || []) {
          if (specifier.type === 'ImportDefaultSpecifier') {
            if (!binding.default) this.fail(`Default import from "${spec}" has no PHP mapping.`, specifier);
            this.importValues.set(specifier.local.name, binding.default);
            continue;
          }
          if (specifier.type === 'ImportNamespaceSpecifier') {
            const ns = binding.namespace || binding.named;
            if (!ns || Object.keys(ns).length === 0) this.fail(`Namespace import from "${spec}" has no PHP mapping.`, specifier);
            this.namespaceImports.set(specifier.local.name, ns);
            continue;
          }
          if (specifier.importKind === 'type') continue;
          const imported = specifier.imported && (specifier.imported.name ?? specifier.imported.value);
          const symbol = imported ? binding.named?.[String(imported)] : undefined;
          if (!symbol) this.fail(`Import "${String(imported)}" from "${spec}" has no PHP mapping.`, specifier);
          this.importValues.set(specifier.local.name, symbol);
        }
      }
    }
  }

  emitModule(modules: ModuleSource[]): CompiledModule {
    this.collectImports(modules);
    const scope: Scope = new Map();
    const routeModule = modules[modules.length - 1];
    const dependencyModules = modules.slice(0, -1);

    const handlers = new Map<HttpMethod, any>();
    let configNode: any = null;
    let beforeNode: any = null;
    let afterNode: any = null;

    const declaredVars: string[] = [];
    const declaredSet = new Set<string>();
    const collectNames = (statements: any[]): void => {
      for (const raw of statements) {
        const stmt = raw && raw.type === 'ExportNamedDeclaration' ? raw.declaration : raw;
        if (!stmt) continue;
        if (stmt.type === 'VariableDeclaration') {
          for (const d of stmt.declarations) collectPatternNames(d.id);
        } else if (stmt.type === 'FunctionDeclaration' && stmt.id) {
          addName(stmt.id.name);
        }
      }
    };
    const addName = (name: string): void => {
      if (declaredSet.has(name)) return;
      declaredSet.add(name);
      declaredVars.push(name);
    };
    const collectPatternNames = (pattern: any): void => {
      if (isIdentifier(pattern)) return addName(pattern.name);
      if (pattern.type === 'ObjectPattern') {
        for (const p of pattern.properties) {
          if (p.type === 'RestElement') collectPatternNames(p.argument);
          else collectPatternNames(p.value.type === 'AssignmentPattern' ? p.value.left : p.value);
        }
      } else if (pattern.type === 'ArrayPattern') {
        for (const el of pattern.elements) if (el) collectPatternNames(el.type === 'RestElement' ? el.argument : el.type === 'AssignmentPattern' ? el.left : el);
      }
    };

    const routeStatements = this.visibleStatements(routeModule.program.body);
    for (const statement of routeStatements) {
      const name = this.exportedName(statement);
      if (name && isMethodName(name)) handlers.set(name, this.handlerNode(statement));
      else if (name === 'config') configNode = this.exportedValue(statement);
      else if (name === 'beforeRequest') beforeNode = this.handlerNode(statement);
      else if (name === 'afterRequest') afterNode = this.handlerNode(statement);
    }

    for (const mod of dependencyModules) collectNames(this.visibleStatements(mod.program.body));
    for (const statement of routeStatements) {
      const name = this.exportedName(statement);
      if (name && (isMethodName(name) || name === 'beforeRequest' || name === 'afterRequest')) continue;
      if (name === 'config') continue;
      collectNames([statement]);
    }

    for (const name of declaredVars) scope.set(name, '$' + sanitizeIdent(name));

    const lines: string[] = [];
    lines.push('<?php');
    lines.push('declare(strict_types=1);');
    lines.push(`// @vesk-generated by @vesk/php-api from ${this.file}`);
    lines.push('// Do not edit. The TypeScript route is the source of truth.');
    lines.push('');

    for (const name of declaredVars) lines.push(`$${sanitizeIdent(name)} = null;`);
    if (declaredVars.length > 0) lines.push('');

    for (const mod of dependencyModules) {
      this.emitModuleStatements(mod.program.body, scope, lines);
    }
    this.emitModuleStatements(routeModule.program.body, scope, lines);

    const moduleScope = new Map<string, string>();
    for (const name of declaredVars) moduleScope.set(name, '$' + sanitizeIdent(name));
    const handlerCode: string[] = [];
    const available: HttpMethod[] = [];
    for (const method of HTTP_METHODS) {
      const handler = handlers.get(method);
      if (!handler) continue;
      available.push(method);
      handlerCode.push(this.emitHandler(method, handler, new Map(moduleScope), moduleScope));
    }

    const config: any = configNode ? this.literalObject(configNode) : null;
    const configPhp = config ? RT + `export_config(${this.expr(configNode, new Map())})` : '[]';

    lines.push('');
    lines.push('return [');
    lines.push(`  'config' => ${configPhp},`);
    lines.push(`  'methods' => [${available.map((m) => phpString(m)).join(', ')}],`);
    lines.push("  'handle' => " + this.emitDispatcher(available, beforeNode, afterNode, moduleScope, handlerCode));
    lines.push('];');
    lines.push('');

    return { php: lines.join('\n'), handlers: available, hasConfig: !!configNode };
  }

  private visibleStatements(body: any[]): any[] {
    return body.filter((s) => {
      if (!s) return false;
      if (s.type === 'ImportDeclaration') return false;
      if (s.type === 'TSInterfaceDeclaration' || s.type === 'TSTypeAliasDeclaration') return false;
      return true;
    });
  }

  private exportedName(statement: any): string | null {
    if (!statement) return null;
    if (statement.type === 'ExportNamedDeclaration') {
      const decl = statement.declaration;
      if (!decl) return null;
      if (decl.type === 'FunctionDeclaration' && decl.id) return decl.id.name;
      if (decl.type === 'VariableDeclaration' && decl.declarations.length === 1 && isIdentifier(decl.declarations[0].id)) {
        return decl.declarations[0].id.name;
      }
      return null;
    }
    if (statement.type === 'FunctionDeclaration' && statement.id) return statement.id.name;
    if (statement.type === 'VariableDeclaration' && statement.declarations.length === 1 && isIdentifier(statement.declarations[0].id)) {
      return statement.declarations[0].id.name;
    }
    return null;
  }

  private exportedValue(statement: any): any {
    const decl = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement;
    return decl.declarations[0].init;
  }

  private handlerNode(statement: any): any {
    const decl = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement;
    if (decl.type === 'FunctionDeclaration') return decl;
    return decl.declarations[0].init;
  }

  private literalObject(node: any): any {
    if (!node || node.type !== 'ObjectExpression') return null;
    const out: any = {};
    for (const prop of node.properties) {
      if (prop.type !== 'Property' || prop.computed) continue;
      const key = prop.key.name ?? String(prop.key.value);
      const v = prop.value;
      if (v.type === 'Literal') out[key] = v.value;
      else if (v.type === 'ObjectExpression') out[key] = this.literalObject(v);
    }
    return out;
  }

  private emitModuleStatements(body: any[], scope: Scope, lines: string[]): void {
    for (const statement of body) {
      if (!statement) continue;
      if (statement.type === 'ImportDeclaration') continue;
      let target = statement;
      if (statement.type === 'ExportNamedDeclaration') {
        if (!statement.declaration) continue;
        target = statement.declaration;
      }
      if (target.type === 'ExportDefaultDeclaration') continue;
      const name = this.exportedName(statement);
      if (name && (isMethodName(name) || name === 'beforeRequest' || name === 'afterRequest' || name === 'config')) continue;
      const out: string[] = [];
      this.stmt(target, scope, out, '');
      let text = out.join('');
      if (text.endsWith('\n')) text = text.slice(0, -1);
      lines.push(text);
    }
  }

  standaloneFunction(fn: any, phpName: string, moduleScope: Scope = new Map()): string {
    const scope = new Map(moduleScope);
    const prelude: string[] = [];
    const params = this.emitParams(fn.params || [], scope, prelude);
    const body: string[] = prelude;
    this.fnDepth++;
    try {
      if (fn.body && fn.body.type === 'BlockStatement') this.stmts(fn.body.body, scope, body, '    ');
      else if (fn.body) body.push(`    return ${this.expr(fn.body, scope)};\n`);
    } finally {
      this.fnDepth--;
    }
    return `function ${phpName}(${params.join(', ')}) {\n${body.join('')}}\n`;
  }

  private emitHandler(method: HttpMethod, fn: any, scope: Scope, moduleScope: Scope = new Map()) {
    const prelude: string[] = [];
    const params = this.emitHandlerParams(fn.params || [], scope, prelude);
    const captures = this.captureList(moduleScope, new Set(), false);
    const body: string[] = prelude;
    this.fnDepth++;
    try {
      if (fn.body && fn.body.type === 'BlockStatement') this.stmts(fn.body.body, scope, body, '    ');
      else if (fn.body) body.push(`    return ${this.expr(fn.body, scope)};\n`);
    } finally {
      this.fnDepth--;
    }
    return [
      `    ${phpString(method)} => function (\\Vesk\\Rt\\VeskRequest $req, array $params)${captures} {`,
      body.join(''),
      '    },',
    ].join('\n');
  }

  private emitHandlerParams(params: any[], scope: Scope, prelude: string[]): string[] {
    const out: string[] = ['\\Vesk\\Rt\\VeskRequest $req', 'array $params'];
    for (let i = 0; i < params.length; i++) {
      const p = params[i];
      const param = p.type === 'AssignmentPattern' ? p.left : p;
      if (i === 0 && isIdentifier(param)) {
        scope.set(param.name, '$req');
        continue;
      }
      if (i === 1 && param.type === 'ObjectPattern') {
        for (const prop of param.properties) {
          if (prop.type === 'RestElement') continue;
          const key = prop.computed ? null : (prop.key.name ?? prop.key.value);
          if (key === null) this.fail('Computed context destructuring is not supported.', prop);
          if (isIdentifier(prop.value)) {
            const mapped = key === 'params' ? '$params' : key === 'locals' ? '$req->locals' : RT + `prop($__ctx, ${phpKey(String(key))})`;
            scope.set(prop.value.name, mapped);
          }
        }
        prelude.push(`    $__ctx = ['params' => $params, 'locals' => $req->locals];\n`);
        continue;
      }
      if (i === 1 && isIdentifier(param)) {
        scope.set(param.name, '$__ctx');
        prelude.push(`    $__ctx = ['params' => $params, 'locals' => $req->locals];\n`);
        continue;
      }
    }
    return out;
  }

  private emitDispatcher(
    available: HttpMethod[],
    beforeNode: any,
    afterNode: any,
    moduleScope: Scope,
    handlerCode: string[],
  ): string {
    const map = handlerCode.length > 0 ? `[\n${handlerCode.join('\n')}\n  ]` : '[]';
    const before = beforeNode ? this.emitHookClosure('beforeRequest', beforeNode, moduleScope) : 'null';
    const after = afterNode ? this.emitHookClosure('afterRequest', afterNode, moduleScope) : 'null';
    // The dispatcher is the outer closure; the per-method handlers are defined
    // inside it, so module state has to be captured at this level for their
    // own `use (...)` clauses to resolve.
    const captures = this.captureList(moduleScope, new Set(), false);
    return `static function (\\Vesk\\Rt\\VeskRequest $req, array $params)${captures} {
  $__methods = ${map};
  $__allowed = array_keys($__methods);
  $__implicitHead = !in_array('HEAD', $__allowed, true) && in_array('GET', $__allowed, true);
  if ($__implicitHead) { $__allowed[] = 'HEAD'; }
  if ($req->method === 'OPTIONS') {
    return \\Vesk\\Rt\\VeskResponse::make(null, ['status' => 204, 'headers' => ['Allow' => implode(', ', $__allowed)]]);
  }
  $__before = ${before};
  if (is_callable($__before)) {
    $__short = $__before($req, ['params' => $params, 'locals' => []]);
    if ($__short instanceof \\Vesk\\Rt\\VeskResponse) { return $__short; }
  }
  $__fn = $__methods[$req->method] ?? ($req->method === 'HEAD' && $__implicitHead ? $__methods['GET'] : null);
  if (!is_callable($__fn)) {
    return \\Vesk\\Rt\\VeskResponse::json(['error' => 'Method ' . $req->method . ' not allowed'], ['status' => 405, 'headers' => ['Allow' => implode(', ', $__allowed)]]);
  }
  // Handlers receive the raw named params as their second argument; the
  // emitter maps a destructured params field onto it (await is identity).
  $__result = $__fn($req, $params);
  $__response = \\Vesk\\Rt\\VeskResponse::fromValue($__result);
  $__after = ${after};
  if (is_callable($__after)) {
    $__next = $__after($req, $__response);
    if ($__next instanceof \\Vesk\\Rt\\VeskResponse) { $__response = $__next; }
    elseif (is_array($__next)) { $__response = \\Vesk\\Rt\\VeskResponse::fromValue($__next); }
  }
  if ($req->method === 'HEAD') { return $__response->withoutBody(); }
  return $__response;
}`;
  }

  private emitHookClosure(name: string, fn: any, moduleScope: Scope): string {
    const scope = new Map(moduleScope);
    const prelude: string[] = [];
    const paramNames: string[] = [];
    const params = fn.params || [];
    for (let i = 0; i < params.length; i++) {
      const p = params[i].type === 'AssignmentPattern' ? params[i].left : params[i];
      if (isIdentifier(p)) {
        const v = i === 0 ? '$req' : i === 1 ? '$__res' : this.bind(p.name, scope);
        if (i === 0) scope.set(p.name, '$req');
        if (i === 1) scope.set(p.name, '$__res');
        paramNames.push(v);
      } else {
        const temp = this.temp('__hp');
        paramNames.push(temp);
        if (i === 1) this.emitPattern(p, temp, scope, prelude, '  ');
      }
    }
    const captures = this.captureList(moduleScope, new Set(), false);
    const body: string[] = prelude;
    if (fn.body && fn.body.type === 'BlockStatement') this.stmts(fn.body.body, scope, body, '  ');
    else if (fn.body) body.push(`  return ${this.expr(fn.body, scope)};\n`);
    return `static function (${paramNames.join(', ')})${captures} {\n${body.join('')}}`;
  }
}

function isSleepPromise(node: any): boolean {
  if (!node || node.type !== 'NewExpression') return false;
  if (!isIdentifier(node.callee, 'Promise')) return false;
  const ex = node.arguments && node.arguments[0];
  if (!ex) return false;
    const body = ex.type === 'ArrowFunctionExpression' || ex.type === 'FunctionExpression' ? ex.body : ex;
  if (body.type !== 'CallExpression') return false;
  const callee = unwrapChain(body.callee);
  if (!callee) return false;
  if (callee.type === 'Identifier' && isIdentifier(callee, 'setTimeout')) return true;
  return callee.type === 'MemberExpression' && !callee.computed && isIdentifier(callee.property, 'setTimeout');
}

/** Compile one route module (dependencies first, route last) to a PHP handler file. */
export function compileModule(modules: ModuleSource[], options: EmitterOptions = {}): CompiledModule {
  const emitter = new Emitter(modules[modules.length - 1].file, options);
  return emitter.emitModule(modules);
}

/** Compile one exported function from a parsed module to a plain PHP function. */
export function compileStandaloneFunction(program: any, file: string, exportName: string, phpName: string, options: EmitterOptions = {}): string | null {
  const emitter = new Emitter(file, options);
  emitter.collectImports([{ file, program }]);
  for (const statement of program.body || []) {
    const decl = statement && statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement;
    if (!decl) continue;
    let fn: any = null;
    let name: string | null = null;
    if (decl.type === 'FunctionDeclaration' && decl.id) {
      name = decl.id.name;
      fn = decl;
    } else if (decl.type === 'VariableDeclaration' && decl.declarations.length === 1 && isIdentifier(decl.declarations[0].id)) {
      name = decl.declarations[0].id.name;
      fn = decl.declarations[0].init;
    }
    if (name !== exportName || !fn) continue;
    return emitter.standaloneFunction(fn, phpName);
  }
  return null;
}

export { PhpCompileError };
