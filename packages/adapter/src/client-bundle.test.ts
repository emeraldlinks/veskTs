/**
 * Regression test: the code-split main bundle must only emit
 * `globalThis.<name> = <name>` for runtime names that are actually imported.
 *
 * The globals block used to reference `reconcile` unconditionally while the
 * import line only included it when some page's compiled code imported it
 * (keyed maps). Any app without a keyed map (e.g. a freshly scaffolded one)
 * then threw `reconcile is not defined` at module load and never hydrated.
 *
 * Asserts:
 *   - simple app (no keyed map) => NO `globalThis.reconcile = reconcile;`
 *   - app with an inline `.map()` keyed loop => reconcile IS imported AND the
 *     global IS emitted (still works when actually needed).
 */
import { generateClientBundle, isLocalOrAbsoluteImport } from '@vesk/adapter/src/client-bundle';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..', '..', '..');

let passed = 0;
let failed = 0;

async function assert(condition: boolean, msg: string) {
  if (condition) { passed++; console.log(`  ✓ ${msg}`); }
  else { failed++; console.log(`  ✗ ${msg}`); }
}

function routeNode(sourceDir: string, path: string, fullPath: string, segmentCount: number, page = 'Page_Index') {
  return {
    path,
    fullPath,
    isGroup: false,
    isDynamic: false,
    isCatchAll: false,
    page,
    layout: null,
    loading: null,
    error: null,
    notFound: null,
    hasMiddleware: false,
    children: [],
    sourceDir,
    segmentCount,
  };
}

async function main() {
  console.log('\n=== Code-split main bundle globals (reconcile regression) ===');

  const dir = mkdtempSync(join(tmpdir(), 'vesk-cb-'));
  const appDir = join(dir, 'app');
  mkdirSync(join(appDir, 'list'), { recursive: true });

  writeFileSync(join(appDir, 'page.vsk'), `component Home {
	let &[count] = track(0)
	<h1>Welcome</h1>
	<p>{count}</p>
	<button onClick={() => count++}>+</button>
}
`);

  writeFileSync(join(appDir, 'list', 'page.vsk'), `const numbers: number[] = [1, 2, 3]

component List {
	<div class="flex gap-2">
		{numbers.map(n => <span key={n} class="bg-blue-600 text-white text-sm px-3 py-1 rounded-full">{n}</span>)}
	</div>
}
`);

  writeFileSync(join(appDir, 'error.vsk'), `interface ErrorProps { message: string }
component ErrorPage(props: ErrorProps) {
	<div>{props.message}</div>
}
`);
  writeFileSync(join(appDir, 'not-found.vsk'), `component NotFound404 {
	<h1>Not found</h1>
}
`);

  // Case A: no keyed map anywhere => reconcile must NOT be referenced.
  const simpleTree = [routeNode(appDir, '', '/', 0)];
  const { main: simpleMain, chunks: simpleChunks } = await generateClientBundle(simpleTree, appDir, new Map(), {
    importRuntime: true,
    codeSplit: true,
  });

  await assert(
    !simpleMain.includes('globalThis.reconcile = reconcile;'),
    'simple app: no unconditional `globalThis.reconcile = reconcile`',
  );
  await assert(
    !/import\s*\{[^}]*reconcile[^}]*\}\s*from/.test(simpleMain),
    'simple app: reconcile not imported',
  );
  await assert(
    simpleMain.includes('globalThis.track = track;'),
    'simple app: imported names still globalized',
  );
  await assert(
    simpleMain.includes('globalThis.__vesk_dispatch_after_hydration = function(dispatch, event, target)'),
    'simple app: event-defer helper is defined in the main bundle',
  );
  await assert(
    simpleChunks.every(c => !c.code.includes('globalThis.__vesk_dispatch_after_hydration = function(dispatch, event, target)')),
    'simple app: event-defer helper is not duplicated into route chunks',
  );
  await assert(
    simpleMain.includes('globalThis.__vesk_component = __vesk_component;'),
    'simple app: component activation helper is globalized once',
  );
  await assert(
    simpleMain.includes('globalThis.__vesk_ensure_delegate = __vesk_ensure_delegate;'),
    'simple app: delegated-event helper is globalized once',
  );
  await assert(
    simpleChunks.every(c => !c.code.includes('function __vesk_component') && !c.code.includes('function __vesk_ensure_delegate')),
    'simple app: component/delegate helpers are not duplicated into route chunks',
  );
  await assert(
    simpleChunks.every(c => c.code.includes('const __components = globalThis.__components;') && c.code.includes('const __hydrators = globalThis.__hydrators;')),
    'simple app: route chunks alias registries without recreating them',
  );
  await assert(
    simpleChunks.every(c => !c.code.includes('globalThis.__components || (globalThis.__components = {})')),
    'simple app: route chunks do not re-create the component registry',
  );
  await assert(
    !simpleMain.includes('reconcile is not defined'),
    'simple app: no dead reconcile reference',
  );

  // Case B: keyed map present => reconcile is imported AND globalized.
  const keyedTree = [
    routeNode(appDir, '', '/', 0),
    routeNode(join(appDir, 'list'), 'list', '/list', 1, 'Page_List'),
  ];
  const { main: keyedMain } = await generateClientBundle(keyedTree, appDir, new Map(), {
    importRuntime: true,
    codeSplit: true,
  });

  await assert(
    /import\s*\{[^}]*reconcile[^}]*\}\s*from/.test(keyedMain),
    'keyed app: reconcile imported',
  );
  await assert(
    keyedMain.includes('globalThis.reconcile = reconcile;'),
    'keyed app: reconcile global emitted when imported',
  );

  // Case C: the non-code-split resolver must preserve boundary names. The
  // router picks hydrate variants by `_errorName` / `_notFoundName`; dropping
  // them left boundary <Link> handlers on detached DOM.
  const boundaryTree = [{
    ...routeNode(appDir, '', '/', 0),
    error: 'Error_Index',
    notFound: 'NotFound_Index',
  }];
  const { main: boundaryMain } = await generateClientBundle(boundaryTree, appDir, new Map(), {
    importRuntime: false,
    codeSplit: false,
  });
  await assert(
    boundaryMain.includes('n._errorName = n.error'),
    'non-code-split bundle preserves _errorName for hydrator lookup',
  );
  await assert(
    boundaryMain.includes('n._notFoundName = n.notFound'),
    'non-code-split bundle preserves _notFoundName for hydrator lookup',
  );

  console.log('\n=== Alias source classification ===');
  await assert(isLocalOrAbsoluteImport('/app/x.js'), 'POSIX absolute path is skipped');
  await assert(isLocalOrAbsoluteImport('C:\\app\\x.js'), 'Windows drive path is skipped');
  await assert(isLocalOrAbsoluteImport('C:/app/x.js'), 'Windows drive path with forward slashes is skipped');
  await assert(isLocalOrAbsoluteImport('\\\\server\\share\\x.js'), 'Windows UNC path is skipped');
  await assert(isLocalOrAbsoluteImport('./x.js'), 'relative ./ path is skipped');
  await assert(isLocalOrAbsoluteImport('../x.js'), 'relative ../ path is skipped');
  await assert(!isLocalOrAbsoluteImport('react'), 'bare package specifier is aliased');
  await assert(!isLocalOrAbsoluteImport('@vesk/runtime'), 'scoped bare specifier is aliased');

  console.log('\n=== Native-library chunk degradation (vesk-native web preview) ===');
  {
    const { scanRoutes } = await import('@vesk/compiler/src/router');
    const dir2 = mkdtempSync(join(tmpdir(), 'vesk-cb-degrade-'));
    const appDir2 = join(dir2, 'app');
    mkdirSync(join(appDir2, 'lib'), { recursive: true });
    writeFileSync(join(appDir2, 'page.vsk'), `component Home {
	<h1>Home</h1>
}
`);
    // A VALUE import (not component-only — the compiler resolves component
    // imports through the registry and drops them): values survive compilation
    // and reach esbuild, exactly like test-app's @vesk/* library usage.
    writeFileSync(join(appDir2, 'lib', 'page.vsk'), `import { PlotType } from '@vesk/ycharts'

component LibPage {
	<h1>type: {String(PlotType.Line)}</h1>
}
`);
    const tree2 = scanRoutes(appDir2);
    // Non-strict (vesk dev, vesk-native `dev --web`): an unresolvable
    // native-only @vesk/* import degrades to a readable throwing stub instead
    // of killing the whole bundle — the chunk still builds.
    const degraded = await generateClientBundle(tree2, appDir2, new Map(), {
      importRuntime: false,
      codeSplit: true,
    });
    const libChunk = degraded.chunks.find((c) => c.name.includes('page-lib'));
    await assert(Boolean(libChunk), 'non-strict: native-library chunk still builds (no throw)');
    await assert(
      Boolean(libChunk) && libChunk.code.includes('__veskPreviewMissing'),
      'non-strict: native-library bindings get readable throwing stubs',
    );
    // Strict (vesk build default): the same failure must fail loudly.
    let strictThrew = false;
    try {
      await generateClientBundle(tree2, appDir2, new Map(), {
        importRuntime: false,
        codeSplit: true,
        strict: true,
      });
    } catch (e) {
      strictThrew = String((e as Error).message).includes('chunk bundle failed');
    }
    await assert(strictThrew, 'strict: unresolvable chunk import fails the build loudly');
    rmSync(dir2, { recursive: true });
  }

  rmSync(dir, { recursive: true });

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
}

main();
