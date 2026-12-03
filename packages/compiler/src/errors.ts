export function levenshtein(a: string, b: string): number {
  const an = a.length;
  const bn = b.length;
  const matrix: number[][] = [];
  for (let i = 0; i <= bn; i++) matrix[i] = [i];
  for (let j = 0; j <= an; j++) matrix[0][j] = j;
  for (let i = 1; i <= bn; i++) {
    for (let j = 1; j <= an; j++) {
      if (b[i - 1] === a[j - 1]) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j] + 1,
        );
      }
    }
  }
  return matrix[bn][an];
}

export function didYouMean(name: string, candidates: string[], maxDistance: number = 3): string | null {
  let best: string | null = null;
  let bestDist = Infinity;
  for (const c of candidates) {
    const dist = levenshtein(name.toLowerCase(), c.toLowerCase());
    if (dist < bestDist && dist <= maxDistance) {
      best = c;
      bestDist = dist;
    }
  }
  return best;
}

function extractLineColumn(message: string): { line: number; column: number } {
  return {
    line: findKeywordNumber(message, ['at line', 'line']),
    column: findKeywordNumber(message, ['column', 'col']),
  };
}

/**
 * Finds `<keyword><whitespace>*<digits>` in `message`, trying longer keyword
 * variants first so 'column' is not matched as 'col' + 'umn'. Char-scan only.
 */
function findKeywordNumber(message: string, keywords: string[]): number {
  const lower = message.toLowerCase();
  for (const kw of keywords) {
    let from = 0;
    while (from <= lower.length - kw.length) {
      const idx = lower.indexOf(kw, from);
      if (idx === -1) break;
      // word boundary before the keyword
      const before = idx > 0 ? lower[idx - 1] : ' ';
      if (!(before >= 'a' && before <= 'z')) {
        let j = idx + kw.length;
        while (j < message.length && (message[j] === ' ' || message[j] === '\t')) j++;
        if (message[j] >= '0' && message[j] <= '9') {
          let end = j;
          while (end < message.length && message[end] >= '0' && message[end] <= '9') end++;
          return parseInt(message.slice(j, end));
        }
      }
      from = idx + 1;
    }
  }
  return 0;
}

export function codeFrame(source: string, line: number, column: number, before = 5, after = 5): string {
  if (line <= 0) return '';
  const lines = source.split('\n');
  const start = Math.max(1, line - before);
  const end = Math.min(lines.length, line + after);
  const width = String(end).length;
  let out = '';
  for (let i = start; i <= end; i++) {
    const text = lines[i - 1] ?? '';
    const ln = String(i).padStart(width, ' ');
    out += `${ln} | ${text}\n`;
    if (i === line) {
      const pointerCol = Math.max(0, column - 1);
      const prefix = ' '.repeat(width) + ' | ';
      out += prefix + ' '.repeat(pointerCol) + '^\n';
    }
  }
  return out.trimEnd();
}

export interface VeskErrorOptions {
  file?: string;
  line?: number;
  column?: number;
  suggestions?: string[];
  nextSteps?: string[];
  tip?: string;
  code?: string;
  /** Rendered code frame (see `codeFrame`). Never a V-code. */
  frame?: string;
  [key: string]: unknown;
}

const VESK_BUILTINS = [
  'useFetch', 'useRouter', 'useParams', 'usePathname', 'useSearchParams',
  'useNavigate', 'useHead', 'useTitle',
  'Form', 'Field', 'Link', 'NavLink', 'Outlet',
  'Image', 'Portal',
  'Experiment',
  'LoadingIndicator', 'useLoadingIndicator',
  'required', 'email', 'minLength', 'maxLength', 'pattern', 'custom',
  'track', 'get', 'set', 'derived', 'effect', 'batch', 'untrack',
  'cookies', 'headers', 'locals',
  'VeskResponse', 'VeskRequest', 'ServerRequest', 'ServerResponse',
  'redirect', 'permanentRedirect', 'notFound',
];

export class VeskError extends Error {
  name: string;
  file: string;
  line: number;
  column: number;
  suggestions: string[];
  nextSteps: string[];
  tip: string;
  /** The V-diagnostic code, e.g. `V0501`. */
  code?: string;
  /** The rendered code frame. Used to be written into `code`, which silently replaced the V-code. */
  frame?: string;

  constructor(message: string, opts: VeskErrorOptions = {}) {
    super(message);
    this.name = 'VeskError';
    this.file = opts.file || '';
    this.line = opts.line || 0;
    this.column = opts.column || 0;
    this.suggestions = opts.suggestions || [];
    this.nextSteps = opts.nextSteps || [];
    this.tip = opts.tip || '';
    // The diagnostic code owns `code`. The code frame used to be written there
    // too, which silently replaced `V0501` with a wall of source text — the
    // report lost the one thing that identifies it.
    if (opts.code !== undefined && !opts.code.includes('\n')) this.code = opts.code;
    if (opts.frame !== undefined) this.frame = opts.frame;
  }

  static notFound(name: string, candidates: string[] = [], context: VeskErrorOptions = {}): VeskError {
    const allCandidates = [...new Set([...candidates, ...VESK_BUILTINS])];
    const suggestion = didYouMean(name, allCandidates);
    const isBuiltin = VESK_BUILTINS.includes(name);
    const msg = suggestion
      ? `"${name}" is not defined. Did you mean "${suggestion}"?`
      : `"${name}" is not defined.`;
    const nextSteps: string[] = [];
    if (suggestion && suggestion !== name) {
      nextSteps.push(`Replace "${name}" with "${suggestion}".`);
    }
    if (isBuiltin) {
      nextSteps.push(`"${name}" is a Vesk built-in — it is auto-imported when you use it as a component tag (<${name}>) or call it as a function (${name}()). If you are using it in an unusual way, add an explicit import: import { ${name} } from "@vesk/runtime".`);
    } else {
      nextSteps.push('Check that the name is spelled correctly, imported, or declared in this file.');
      if (suggestion && suggestion !== name) {
        nextSteps.push(`If you meant "${suggestion}", fix the spelling.`);
      }
    }
    return new VeskError(msg, {
      ...context,
      code: context.code || 'V0401',
      suggestions: [name, ...allCandidates.slice(0, 8)],
      nextSteps,
      tip: isBuiltin
        ? `"${name}" is a Vesk built-in. Use it directly — no manual import needed.`
        : '',
    });
  }

  /**
   * A `.vsk` namespace is resolved at the JSX-tag level: `<ns.Icon />` looks
   * the component up in the registry by its exported name, exactly like
   * `import { Icon }`, and no module object is ever built. The two forms that
   * genuinely need a real module object are reported here.
   *
   * - `nested` — `<ns.Sub.Icon />`. A `.vsk` module's exports are flat
   *   component names, so there is no object to walk into.
   * - `value` — `ns.max` read as a value. Component tags resolve; plain value
   *   reads do not, because nothing binds `ns` at runtime.
   */
  /**
   * An imported `.ts`/`.js` module could not be parsed.
   *
   * This used to be silent, and that is the whole point of the diagnostic. A
   * parse failure meant the module's RAW, untranspiled source was substituted,
   * so TypeScript syntax reached `new Function` and the module blew up much
   * later with a bare `Unexpected token ':'` — attributed to no file, at a
   * point in the build far from the code that caused it. It also poisoned the
   * whole shared module graph: one unparseable module left its exports
   * undefined, so unrelated consumers failed with `X is not iterable`.
   *
   * Two real constructs hit this: a parameter annotation that survived the
   * stripper only when the parameter also had a default value, and a generic
   * arrow's type parameter list, which the JSX tokenizer cannot read at all.
   * Both are fixed; this error exists so the NEXT such gap is reported at the
   * right file with the right line instead of surfacing three modules later.
   */
  static moduleParseFailed(context: VeskErrorOptions & { reason?: string } = {}): VeskError {
    return new VeskError(
      `Could not parse an imported module${context.reason ? `: ${context.reason}` : '.'}`,
      {
        ...context,
        code: context.code || 'V0901',
        suggestions: [
          'Check the line the ^ marker points at — it is the construct the parser stopped on.',
          'If it is TypeScript syntax the stripper does not handle, simplifying it here fixes every module that imports this file.',
          'This is a bug in the compiler, not in your code, if the construct is ordinary TypeScript — please report it with the source line.',
        ],
        nextSteps: [
          'A module that fails to parse is substituted with its raw source, so every type annotation it contains becomes a runtime SyntaxError.',
          'The failure is reported here, at the offending file and line, rather than as an `Unexpected token` in whichever module happened to import it.',
        ],
        tip: 'Ordinary TypeScript should parse; if this fires on valid TS, the parser is missing a construct.',
      },
    );
  }

  static vskNamespaceMember(context: VeskErrorOptions & { form?: 'nested' | 'value' } = {}): VeskError {
    const nested = context.form === 'nested';
    return new VeskError(
      nested
        ? 'A `.vsk` namespace is flat, so `<ns.Sub.Icon />` cannot be resolved.'
        : 'A `.vsk` namespace resolves component tags only, so `ns.value` is not available.',
      {
        ...context,
        code: context.code || 'V0410',
        suggestions: nested
          ? [
            "Import the component by name: import { Icon } from './icons.vsk'",
            "Import from the module that owns Sub: import * as Sub from './sub.vsk'",
          ]
          : [
            "Import the value by name: import { MAX } from './constants.vsk'",
            'Move the value into a .ts module and import it from there — those are real ES modules with live bindings.',
          ],
        nextSteps: [
          'A `.vsk` tag resolves by component name in the global registry, not by module exports, so `import * as ns` + `<ns.Icon />` needs no module object.',
          nested
            ? 'Re-export with a flat name (`export { Icon }`) or import the component directly.'
            : 'Re-export the value under a flat name and import it directly, or keep the value in a .ts module.',
        ],
        tip: '`<ns.Icon />` works; only nested paths and value reads need a real module namespace.',
      },
    );
  }

  static classDecl(context: VeskErrorOptions = {}): VeskError {
    return new VeskError(
      'class declarations are not supported inside Vesk components.',
      {
        ...context,
        code: context.code || 'V0402',
        suggestions: [
          'Use a plain object: const obj = { ... };',
          'Use a factory function: function create() { return { ... }; }',
          'Import from an external module: import { Klass } from "./lib.js";',
        ],
        nextSteps: [
          'Replace the class with a plain object, factory function, or import from a .ts/.js file.',
          'Vesk components compile to reactive blocks — classes cannot participate in signal tracking.',
        ],
        tip: 'Use plain objects for data and factory functions for constructors inside .vsk files.',
      },
    );
  }

  /**
   * A browser-only global used in code the SERVER evaluates.
   *
   * On the server these are either absent (`window is not defined`) or, worse,
   * silently present-but-wrong (`navigator` exists in modern Node, so
   * `navigator.onLine` is `undefined` and a page renders as if it were offline).
   * A raw `ReferenceError` at request time is the worst possible report: it
   * names neither the component nor the fix. This points at the line.
   */
  static ssrUnsafeGlobal(
    name: string,
    context: Partial<VeskErrorOptions> & { inComponent?: string } = {},
  ): VeskError {
    return new VeskError(
      `\`${name}\` is browser-only, but ${context.inComponent ? `component ${context.inComponent}` : 'this component'} runs during SSR.`,
      {
        ...context,
        code: context.code || 'V0501',
        suggestions: [
          `Wrap the part that needs the DOM in a {#client} block.`,
          `Move the code into an event handler — handlers never run on the server.`,
          `Do the setup in on_destroy(), which the compiler only emits on the client.`,
          ...(name === 'navigator'
            ? ['Use getNetworkState() from @vesk/runtime for the online/offline state.']
            : []),
        ],
        nextSteps: [
          `component ${context.inComponent ?? 'this component'}: wrap the \`${name}\` access in {#client}...{/client}.`,
          `Or guard it: if (typeof ${name} !== 'undefined') { ... }`,
        ],
        tip:
          'SSR renders this component before the client exists. Reading a browser global here either throws during the request or (for `navigator`) silently returns undefined.',
      },
    );
  }

  /**
   * The second name from `track()` called as a function.
   *
   * `const &[count, setCount] = track(0)` returns a CELL, not a setter function, so
   * `setCount(1)` throws `setCount is not a function` from generated code with
   * no line of user code in the message. The cell is the writer: `.set(v)`.
   */
  static cellCalledAsFunction(
    name: string,
    context: Partial<VeskErrorOptions> & { value?: string; cell?: string } = {},
  ): VeskError {
    return new VeskError(
      `\`${name}\` is a cell, not a function — cells are written with \`.set()\`.`,
      {
        ...context,
        code: context.code || 'V0502',
        suggestions: [
          `Use \`${name}.set(...)\` instead of \`${name}(...)\`.`,
          `Or use the tracked spelling inside an event handler: set(${context.value ?? 'value'}, ...)`,
        ],
        nextSteps: [
          `const &[${context.value ?? 'value'}, ${name}] = track(0) → \`${name}.set(v)\``,
          'The value read in markup is the first name; the second is the cell object.',
        ],
        tip: `\`track()\` returns [value, cell]. \`${name}\` is the cell half.`,
      },
    );
  }

  /**
   * `set(value, …)` used outside a rewritten expression.
   *
   * The compiler rewrites `set(count, v)` to `countCell.set(v)` inside JSX and
   * event handlers — but a bare statement in the component body is NOT
   * rewritten, so the runtime `set` receives the value and throws
   * "Cannot read properties of undefined". Pass the CELL, not the value.
   */
  static setWithValueName(
    name: string,
    context: Partial<VeskErrorOptions> & { cell?: string } = {},
  ): VeskError {
    return new VeskError(
      `\`set(${name}, …)\` needs the CELL, and \`${name}\` is the value half of track().`,
      {
        ...context,
        code: context.code || 'V0503',
        suggestions: [
          `Use \`set(${context.cell ?? 'cell'}, …)\` or \`${context.cell ?? 'cell'}.set(…)\`.`,
          `Or move the set() into an event handler, where the compiler rewrites it for you.`,
        ],
        nextSteps: [
          `const &[${name}, ${context.cell ?? 'cell'}] = track(0) → \`${context.cell ?? 'cell'}.set(v)\``,
        ],
        tip: 'set(cell, value) is only rewritten inside JSX and handlers; in a body statement it reaches the runtime untouched.',
      },
    );
  }

  /**
   * `effect()`/`user_effect()` in a position that runs after the render window.
   *
   * The runtime needs an active reactive block when the effect is CREATED; an
   * effect made from a timer, a promise callback, an event handler, or module
   * scope is orphaned (or, for `user_effect`, throws `EffectContextError` with
   * no file, line, or component). The compiler can see those positions, so it
   * fails the build with the source location instead.
   */
  static effectOutsideContext(
    name: string,
    where: string,
    context: Partial<VeskErrorOptions> & { inComponent?: string } = {},
  ): VeskError {
    return new VeskError(
      `\`${name}()\` is created ${where}, so there is no active reactive block.`,
      {
        ...context,
        code: context.code || 'V0504',
        suggestions: [
          'Create the effect during component render, at the top level of the component body.',
          'Move the effect OUT of the callback and have the callback update a track() cell instead.',
          'If the work belongs to a DOM event, do it directly in the event handler — no effect is needed.',
        ],
        nextSteps: [
          `component ${context.inComponent ?? 'this component'}: hoist \`${name}(...)\` next to the other body-level effects.`,
          'Timers/promise callbacks/event handlers run after hydration; they can read and write cells, but cannot create effects.',
        ],
        tip:
          'An effect must be created while the render block is active. Deferred callbacks execute later, when that block is gone, so the effect is orphaned or throws EffectContextError.',
      },
    );
  }

  /**
   * React/Vue/Svelte syntax that the compiler accepts as plain JSX/JS but that
   * has no Vesk meaning. Left alone, these render literal attributes or fail at
   * hydration with generated code, because the compiler never sees a reason to
   * reject them.
   */
  static foreignSyntax(
    label: string,
    message: string,
    suggestions: string[],
    context: Partial<VeskErrorOptions> = {},
  ): VeskError {
    return new VeskError(message, {
      ...context,
      code: context.code || 'V0505',
      suggestions,
      nextSteps: suggestions,
      tip: `\`${label}\` is foreign template/component syntax. Vesk JSX only runs the names it is given — it does not translate framework directives.`,
    });
  }

  /**
   * JSX in an expression the compiler treats as a plain JS value.
   *
   * `const el = <p/>`, `{ node: <p/> }`, `[<p/>]`, `foo(<p/>)` and
   * `return cond ? <p/> : <b/>` are emitted as raw source into the client
   * chunk. SSR escapes the source text, and the browser then refuses to parse
   * `<p>` inside JavaScript — a build that reported success produces a page
   * that never hydrates.
   */
  static jsxOutsideRenderPosition(context: Partial<VeskErrorOptions> & { inComponent?: string } = {}): VeskError {
    return new VeskError('JSX here is treated as a plain JavaScript value, not rendered markup.', {
      ...context,
      code: context.code || 'V0506',
      suggestions: [
        'Render the JSX directly: put it in the component body, after `return`, inside another JSX element, or in an `if`/`for` branch.',
        'If you need to build elements in code, use a `component` or return the JSX from a render callback instead of assigning it to a variable.',
        'Ternary and `.map()` JSX are supported inside JSX children — not as standalone JavaScript values.',
      ],
      nextSteps: [
        `component ${context.inComponent ?? 'this component'}: replace the assignment/array/object/call-argument JSX with a rendered JSX child.`,
        'Example: `const el = <p/>` → inline `<p/>`; `return cond ? <A/> : <B/>` → `return <div>{cond ? <A/> : <B/>}</div>`.',
      ],
      tip:
        'The client bundle keeps this expression verbatim, so a successful build can still ship a SyntaxError. JSX is only valid where the compiler lowers it to DOM nodes.',
    });
  }

  /**
   * The value half of a TrackDecl read through `.value`.
   *
   * `const &[count] = track(0)` makes `count` already the unwrapped value; the
   * compiler rewrites reads to `get(cell)`. `count.value` therefore reads
   * `.value` off a primitive and renders nothing. The raw cell is the second
   * binding (`const &[count, rawCell] = track(0)`), or a plain
   * `const cell = track(0)`.
   */
  static trackedValueDotValue(
    name: string,
    context: Partial<VeskErrorOptions> & { cell?: string } = {},
  ): VeskError {
    return new VeskError(`\`${name}\` is already the unwrapped track() value — use \`${name}\`, not \`${name}.value\`.`, {
      ...context,
      code: context.code || 'V0502',
      suggestions: [
        `Use \`${name}\` directly in markup: \`{${name}}\`.`,
        `If you need the cell object, use the second binding: \`const &[${name}, ${context.cell ?? 'rawCell'}] = track(...)\`.`,
        'A plain `const cell = track(0)` is also the raw cell; `cell.value` works there.',
      ],
      nextSteps: [
        `component ${context.inComponent ?? 'this component'}: change \`${name}.value\` to \`${name}\`.`,
        `Or bind the raw cell explicitly: \`const &[${name}, ${context.cell ?? 'rawCell'}] = track(0)\` and use \`${context.cell ?? 'rawCell'}.value\`.`,
      ],
      tip: 'TrackDecl auto-unwraps the first name on every read, so the first name is an expression, not a cell.',
    });
  }

  static serverBlockInClient(compName: string, context: VeskErrorOptions = {}): VeskError {
    return new VeskError(
      `{#server} block found in client island "${compName}". Client islands render on both server and client, so {#server} blocks have no effect.`,
      {
        ...context,
        code: context.code || 'V0403',
        suggestions: [
          `Remove the {#server} block from "${compName}".`,
          `Or remove the \`client\` keyword from "${compName}" declaration.`,
        ],
        nextSteps: [
          `Remove {#server}...{/server} from component "${compName}".`,
          `Or change \`component ${compName} client\` to \`component ${compName}\` (no client), then wrap interactive parts in {#client} blocks.`,
        ],
        tip: 'A `client` component renders everywhere — {#server} would never execute. Either drop `client` or drop the {#server} block.',
      },
    );
  }

  static clientBlockInServer(compName: string, context: VeskErrorOptions = {}): VeskError {
    return new VeskError(
      `{#client} block found in component "${compName}", but this component is not a client island. {#client} blocks are only allowed inside components declared with the \`client\` keyword.`,
      {
        ...context,
        code: context.code || 'V0404',
        suggestions: [
          `Add \`client\`: \`component ${compName} client { ... }\``,
          `Or remove the {#client}...{/client} block.`,
        ],
        nextSteps: [
          `Add the \`client\` keyword: \`component ${compName} client { ... }\``,
          `Or remove the {#client} block if the content can be server-rendered.`,
        ],
        tip: '{#client} blocks mark interactive content that needs JavaScript. Without `client`, the component is server-only and {#client} blocks are meaningless.',
      },
    );
  }

  static componentNotFound(name: string, available: string[] = [], context: VeskErrorOptions = {}): VeskError {
    return VeskError.notFound(name, available, {
      ...context,
      tip: `Components in Vesk must be declared with the \`component\` keyword. If "${name}" is defined in another file, import it: \`import { ${name} } from "./path";\``,
    });
  }

  static configError(msg: string, validOptions: string[] = [], context: VeskErrorOptions = {}): VeskError {
    return new VeskError(msg, {
      ...context,
      code: context.code || 'V0405',
      suggestions: validOptions.length ? [`Valid options: ${validOptions.join(', ')}`] : [],
      nextSteps: [
        'Check your vesk.config file for typos.',
        ...(validOptions.length ? [`Use one of: ${validOptions.join(', ')}`] : []),
      ],
    });
  }

  static asyncChildInSyncParent(parentName: string, childName: string, context: VeskErrorOptions = {}): VeskError {
    return new VeskError(
      `Component "${parentName}" renders "<${childName} />", but "<${childName} />" is async and "${parentName}" is not declared async.`,
      {
        ...context,
        code: context.code || 'V0406',
        suggestions: [
          `Declare the parent async: \`async component ${parentName} ...\``,
        ],
        nextSteps: [
          `Change \`component ${parentName} ...\` to \`async component ${parentName} ...\`.`,
          `Every component that renders "<${childName} />" (directly or transitively) must itself be \`async component\`.`,
          `Layouts are exempt — a layout that renders {props.children} does not need \`async\`.`,
        ],
        tip: `A component that renders an async component must itself be async so the renderer can await it before serializing the HTML. Async components also include components that call \`useFetch\`.`,
      },
    );
  }

  static attrJsxElement(context: VeskErrorOptions & { attr?: string } = {}): VeskError {
    return new VeskError(
      `Attribute "${context.attr ?? ''}" on an HTML element is given a JSX element value. DOM attributes hold plain values — JSX elements belong to content or to a component prop (where they become a content slot).`,
      {
        ...context,
        code: context.code || 'V0407',
        suggestions: [
          'Pass the element as a child instead: <div>{ <yourElement /> }</div>',
          'If the component accepts it, pass the element as a component prop instead of an HTML attribute.',
        ],
        nextSteps: [
          'Move the JSX element into the element\'s content so it renders as a child node.',
          'Component props can hold JSX elements — they are threaded as content slots and read back with {props.<name>}.',
        ],
        tip: 'JSX elements are content. They render inside an element or travel as a component prop — never as an attribute value on an HTML tag.',
      },
    );
  }

  /**
   * A `{ ... }` block statement wrapping regular JS in statement mode.
   * Vesk statement mode doesn't need braces around statements —
   * `if (cond) { <jsx/> }` is written without the outer `{ }`.
   */
  static blockStatementInStatementMode(context: VeskErrorOptions = {}): VeskError {
    return new VeskError(
      'Unnecessary `{ ... }` block around statements in statement mode. Vesk statement mode does not use braces around `if`/`for`/`while`/etc. — write the statement directly.',
      {
        ...context,
        code: context.code || 'V0424',
        suggestions: [
          'Remove the outer `{ }` and write the statement directly:',
          '  `{ if (cond) { <div/> } }` → `if (cond) { <div/> }`',
          'Braces are only needed around JSX expression containers `{ expr }` inside JSX, not around statements.',
        ],
        nextSteps: [
          'Delete the opening `{` and closing `}` that wrap the statement.',
          'If you meant to group multiple statements, they can appear directly one after another in statement mode.',
        ],
        tip: 'Vesk statement mode accepts bare JSX, if/for/while/switch/try without wrapping braces — no `{ }` needed around statements.',
      },
    );
  }

  /**
   * An opening JSX tag was never closed, e.g. `<div><span>hello</div>`.
   * Acorn reports this as "Expected corresponding JSX closing tag for <span>"
   * or, when wrapped in a component body, as a generic "Unexpected token".
   */
  static jsxUnclosedTag(
    tagName: string,
    context: VeskErrorOptions & { closingTag?: string; suggestedFix?: string } = {},
  ): VeskError {
    const closing = context.closingTag ?? `</${tagName}>`;
    return new VeskError(
      `Unclosed JSX tag \`<${tagName}>\` — expected \`${closing}\` before the closing tag.`,
      {
        ...context,
        code: context.code || 'V0420',
        suggestions: [
          `Add \`${closing}\` to close the \`<${tagName}>\` tag.`,
          `Every opening JSX tag must have a matching closing tag: \`<${tagName}></${tagName}>\`.`,
        ],
        nextSteps: [
          context.suggestedFix ?? `Insert \`${closing}\` right before the tag that closes the parent element.`,
          `Check that all JSX elements in this component are properly closed and nested.`,
        ],
        tip: `The \`<${tagName}>\` tag on the marked line was opened but never closed.`,
      },
    );
  }

  /**
   * A JSX closing tag doesn't match the most recent opening tag,
   * e.g. `<div></span>`.
   */
  static jsxMismatchedTag(
    openingTag: string,
    closingTag: string,
    context: VeskErrorOptions = {},
  ): VeskError {
    return new VeskError(
      `Expected closing tag \`</${openingTag}>\` to match \`<${openingTag}>\`, but found \`</${closingTag}>\`.`,
      {
        ...context,
        code: context.code || 'V0421',
        suggestions: [
          `Change \`</${closingTag}>\` to \`</${openingTag}>\` to close the \`<${openingTag}>\` tag.`,
          `Or change the opening tag to \`<${closingTag}>\` if that was the intended element.`,
        ],
        nextSteps: [
          `Fix the mismatched tag on the marked line so opening and closing tags agree.`,
        ],
        tip: `JSX closing tags must match their opening tag: \`<${openingTag}></${openingTag}>\`, not \`<${openingTag}></${closingTag}>\`.`,
      },
    );
  }

  /**
   * JSX content was never terminated before end of file, e.g. `<div>` with no `>`.
   */
  static jsxUnterminated(context: VeskErrorOptions = {}): VeskError {
    return new VeskError(
      'Unterminated JSX contents — the JSX block was never closed before the end of the file.',
      {
        ...context,
        code: context.code || 'V0422',
        suggestions: [
          'Close the JSX element with `>` or `/>` before the end of the file.',
          'Make sure every `<` that opens a JSX tag has a matching `>` (or `/>`).',
        ],
        nextSteps: [
          'Add the missing `>` or `/>` to close the JSX tag.',
          'Check that no string or comment is swallowing the closing bracket.',
        ],
        tip: 'The JSX block on the marked line was opened but never terminated.',
      },
    );
  }

  /**
   * An empty JSX expression container `{}`, which is not allowed.
   */
  static jsxEmptyExpression(context: VeskErrorOptions = {}): VeskError {
    return new VeskError(
      'Empty JSX expression container `{}` — JSX expressions must contain a value.',
      {
        ...context,
        code: context.code || 'V0423',
        suggestions: [
          'Fill the braces with an expression: `{ count }`, `{ item.name }`, or `{ true }`.',
          'If you meant literal braces, escape them: `{ \'{\' }` and `{ \'}\' }`.',
        ],
        nextSteps: [
          'Replace `{}` with a real expression, or remove the empty braces.',
        ],
        tip: '`{}` is not valid JSX — put a value inside the braces.',
      },
    );
  }

  toString(): string {
    const lines: string[] = [];
    // Header: `error[V####]: message` — rustc-style error code first.
    lines.push(this.code ? `error[${this.code}]: ${this.message}` : `error: ${this.message}`);

    // Location: `--> file:line:col`
    let loc = '  --> ';
    let hasLoc = false;
    if (this.file) {
      loc += this.file;
      hasLoc = true;
    }
    if (this.line) {
      loc += `:${this.line}`;
      hasLoc = true;
    }
    if (this.column) {
      loc += `:${this.column}`;
      hasLoc = true;
    }
    if (hasLoc) lines.push(loc);

    // Code frame: source context with a `^` caret under the offending column.
    if (this.frame) {
      lines.push('  |');
      for (const frameLine of this.frame.split('\n')) {
        lines.push(`  ${frameLine}`);
      }
    } else if (this.line) {
      lines.push('  |');
    }

    // Help lines, rustc-style `= help:` — tip first, then next steps / suggestions.
    const help: string[] = [];
    if (this.tip) help.push(this.tip);
    for (const s of this.nextSteps) help.push(s);
    for (const s of this.suggestions) help.push(s);
    if (help.length) {
      lines.push('  |');
      for (const h of help) lines.push(`= help: ${h}`);
    }

    return lines.join('\n');
  }

  toJSON(): Record<string, unknown> {
    return {
      name: this.name,
      message: this.message,
      file: this.file,
      line: this.line,
      column: this.column,
      code: this.code,
      suggestions: this.suggestions,
      nextSteps: this.nextSteps,
      tip: this.tip,
      stack: this.stack,
    };
  }
}
