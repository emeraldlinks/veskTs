import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const script = join(here, 'index.js');
const temp = mkdtempSync(join(tmpdir(), 'vesk-create-'));
const project = join(temp, 'starter');

interface PackageJson {
  dependencies: Record<string, string>;
}

let passed = 0;
let failed = 0;

function check(name: string, fn: () => void): void {
  try {
    fn();
    passed++;
    console.log(`  ok ${name}`);
  } catch (error) {
    failed++;
    console.error(`  not ok ${name}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

const result = spawnSync(process.execPath, [script, 'starter'], { cwd: temp, encoding: 'utf8' });
assert.equal(result.status, 0, result.stderr || result.stdout);

const packageJson = JSON.parse(readFileSync(join(project, 'package.json'), 'utf8')) as PackageJson;
const config = readFileSync(join(project, 'vesk.config.ts'), 'utf8');
const readme = readFileSync(join(project, 'README.md'), 'utf8');
const agents = readFileSync(join(project, 'AGENTS.md'), 'utf8');
const scaffold = readFileSync(join(here, 'index.js'), 'utf8');
const docsMarker = "'@vesk/docs': '";
const docsMarkerAt = scaffold.indexOf(docsMarker);
const expectedDocsVersion = scaffold.slice(
  docsMarkerAt + docsMarker.length,
  scaffold.indexOf("'", docsMarkerAt + docsMarker.length),
);

check('generated app includes @vesk/docs', () => {
  assert.equal(packageJson.dependencies['@vesk/docs'], expectedDocsVersion);
});

check('generated config enables docs in dev and disables Swagger UI in prod', () => {
  assert.ok(config.includes("docs: {"));
  assert.ok(config.includes("dev: true"));
  assert.ok(config.includes("prod: false"));
});

check('generated config enables production logs', () => {
  assert.ok(config.includes('logs: true'));
});

check('generated config uses jwt bearer session auth', () => {
  assert.ok(config.includes("scheme: 'bearerAuth'"));
  assert.ok(config.includes("key: 'accessToken'"));
  assert.ok(config.includes("source: 'localStorage'"));
});

check('generated readme mentions api docs and server helpers', () => {
  assert.ok(readme.includes('/docs'));
  assert.ok(readme.includes('VeskRequest'));
  assert.ok(readme.includes('VeskResponse'));
  assert.ok(readme.includes('formDataAs<T>()'));
  assert.ok(readme.includes('file()'));
  assert.ok(readme.includes('AGENTS.md'));
});

check('generated AGENTS.md starts with a mandatory blocker contract', () => {
  const lines = agents.split('\n');
  assert.equal(lines[0], '# AGENTS.md — MANDATORY Vesk contract');
  const gate = lines.slice(0, 30).join('\n');
  for (const snippet of [
    'STOP',
    'This is Vesk, not React',
    'BLOCKING RULES',
    'REJECT ON SIGHT',
    'const &[x] = track(initial)',
    'npx vesk typecheck',
  ]) {
    assert.ok(gate.includes(snippet), `missing top-level ${snippet}`);
  }
  assert.ok(lines.length <= 200, `AGENTS.md is ${lines.length} lines; expected <= 200`);
  const indexOf = (heading: string) => lines.indexOf(heading);
  assert.ok(indexOf('## BLOCKING RULES') < indexOf('## STOP CONDITION'));
  assert.ok(indexOf('## STOP CONDITION') < indexOf('## QUICK MAP'));
  assert.ok(indexOf('## REJECTION TABLE') < indexOf('## COMPLETION GATE'));
  assert.equal(lines[lines.length - 2], 'Keep this file authoritative for AI agents working in this repository.');
});

check('generated AGENTS.md rejects React and setter-pair hallucinations', () => {
  assert.ok(agents.includes('REJECT ON SIGHT: `useState`'));
  assert.ok(agents.includes('`const [x, setX] = track(...)`'));
  assert.ok(agents.includes('`[x, setX]` from `track()`/`useState()`'));
  assert.ok(!agents.includes('plain `[x, setX]` destructuring'));
  const lines = agents.split('\n');
  const start = lines.findIndex((line) => line.includes('REJECT ON SIGHT: `useState`'));
  const forbiddenBlock = lines.slice(start, start + 3).join('\n');
  assert.ok(!forbiddenBlock.includes('getStaticProps'));
  assert.ok(forbiddenBlock.includes("imports from `'react'`"));
  assert.ok(forbiddenBlock.includes("`'next/*'`"));
  assert.ok(!forbiddenBlock.includes('`react`, `next`'));
});

check('generated AGENTS.md contains the Vesk guide sections', () => {
  const headings = [
    '## QUICK MAP',
    '## COMPONENTS AND BODY MODES',
    '## REACTIVITY',
    '## ROUTING AND DATA',
    '## FORMS, BINDINGS, ISLANDS',
    '## SERVER APIs, MIDDLEWARE, SECURITY',
    '## TYPESCRIPT, STYLE, DOCS',
    '## REJECTION TABLE',
    '## COMPLETION GATE',
  ];
  for (const heading of headings) {
    assert.ok(agents.includes(heading), `missing ${heading}`);
  }
});

check('generated AGENTS.md documents canonical APIs', () => {
  for (const snippet of [
    'const &[count] = track(0)',
    'never call `get(x)` / `set(x, v)`',
    'useFetch(',
    'ref={bindValue(cell)}',
    'await params',
    'VeskRequest',
    'VeskResponse',
    'req.file(name, options?)',
    'instanceof Response',
    'mutate(key)` from `@vesk/runtime/src/resource`',
    'formDataAs<T>()` parses form fields',
    'without calling `next()`',
    '| MYTH / REJECTED CLAIM | VESK RULE |',
    'getStaticProps',
    'npx vesk typecheck',
  ]) {
    assert.ok(agents.includes(snippet), `missing ${snippet}`);
  }
});

check('generated scaffold has typed boundary and card props', () => {
  const notFound = readFileSync(join(project, 'app', 'not-found.vsk'), 'utf8');
  const errorPage = readFileSync(join(project, 'app', 'error.vsk'), 'utf8');
  const posts = readFileSync(join(project, 'app', 'posts', 'page.vsk'), 'utf8');
  assert.ok(notFound.includes('interface NotFoundProps'));
  assert.ok(notFound.includes('component NotFound404(props: NotFoundProps)'));
  assert.ok(errorPage.includes('interface ErrorPageProps'));
  assert.ok(errorPage.includes('component ErrorPage(props: ErrorPageProps)'));
  assert.ok(posts.includes('interface PostCardProps'));
  assert.ok(posts.includes('component PostCard(props: PostCardProps)'));
});

check('generated scaffold avoids known TypeScript literal and catch pitfalls', () => {
  const posts = readFileSync(join(project, 'app', 'posts', 'page.vsk'), 'utf8');
  const statements = readFileSync(join(project, 'app', 'statements', 'page.vsk'), 'utf8');
  assert.ok(posts.includes('postsResource.error instanceof Error'));
  assert.ok(!statements.includes('switch (score)'));
  assert.ok(statements.includes('String(obj[key as keyof typeof obj])'));
  assert.ok(statements.includes('(e as Error).message'));
});

const shared = join(temp, 'shared');
const sharedResult = spawnSync(process.execPath, [script, shared, '--template', 'shared-php'], {
  cwd: temp,
  encoding: 'utf8',
});
assert.equal(sharedResult.status, 0, sharedResult.stderr || sharedResult.stdout);

const sharedPackage = readFileSync(join(shared, 'package.json'), 'utf8');
const sharedConfig = readFileSync(join(shared, 'vesk.config.ts'), 'utf8');
const sharedAgents = readFileSync(join(shared, 'AGENTS.md'), 'utf8');
const sharedReadme = readFileSync(join(shared, 'README.md'), 'utf8');
const models = readFileSync(join(shared, 'src', 'models.ts'), 'utf8');
const route = readFileSync(join(shared, 'app', 'api', 'users', 'route.ts'), 'utf8');
const sharedEvents = readFileSync(join(shared, 'app', '_events.ts'), 'utf8');
const sharedLocals = readFileSync(join(shared, 'vesk-locals.d.ts'), 'utf8');
const sharedRegister = readFileSync(join(shared, 'src', 'register.ts'), 'utf8');
const sharedEnv = readFileSync(join(shared, '.env.example'), 'utf8');
const sharedSlintormConfig = readFileSync(join(shared, 'slintorm.config.js'), 'utf8');

const completeApp = join(temp, 'complete');
const completeResult = spawnSync(process.execPath, [script, completeApp, '--template', 'complete'], {
  cwd: temp,
  encoding: 'utf8',
});
assert.equal(completeResult.status, 0, completeResult.stderr || completeResult.stdout);
const completeConfig = readFileSync(join(completeApp, 'vesk.config.ts'), 'utf8');
const completePackage = readFileSync(join(completeApp, 'package.json'), 'utf8');
const completeAgents = readFileSync(join(completeApp, 'AGENTS.md'), 'utf8');
const completeReadme = readFileSync(join(completeApp, 'README.md'), 'utf8');
const completeHome = readFileSync(join(completeApp, 'app', 'page.vsk'), 'utf8');

check('every template scaffolds the full typed boundary set', () => {
  const boundaries: Array<[string, string, string]> = [
    ['not-found.vsk', 'NotFoundProps', 'NotFound404'],
    ['error.vsk', 'ErrorPageProps', 'ErrorPage'],
    ['loading.vsk', 'LoadingProps', 'LoadingPage'],
    ['offline.vsk', 'OfflineProps', 'OfflinePage'],
    ['network.vsk', 'NetworkProps', 'NetworkPage'],
  ];
  for (const root of [project, shared, completeApp]) {
    for (const [file, iface, component] of boundaries) {
      const src = readFileSync(join(root, 'app', file), 'utf8');
      assert.ok(src.includes(`interface ${iface}`), `${root} missing ${file} interface`);
      assert.ok(src.includes(`component ${component}(props: ${iface})`), `${root} missing ${file} component`);
      assert.ok(src.includes('class="'), `${root} ${file} should be styled`);
    }
    for (const file of ['not-found.vsk', 'offline.vsk', 'network.vsk']) {
      const src = readFileSync(join(root, 'app', file), 'utf8');
      assert.ok(src.includes("import { Link } from '@vesk/runtime/router'"), `${root} ${file} should use router Link`);
    }
  }
  for (const agentsFile of [sharedAgents, completeAgents]) {
    for (const file of ['not-found.vsk', 'error.vsk', 'loading.vsk', 'offline.vsk', 'network.vsk']) {
      assert.ok(agentsFile.includes(file), `shared/complete AGENTS.md missing ${file}`);
    }
  }
});

check('shared-php template emits SlintORM and PHP scripts', () => {
  for (const snippet of [
    '"slintorm":',
    '"slintorm-php":',
    '"build:php"',
    '"start:php"',
    '"deploy:php"',
    '--target php',
  ]) {
    assert.ok(sharedPackage.includes(snippet), `missing ${snippet} from package.json`);
  }
  assert.ok(!sharedPackage.includes('@vesk/docs'), 'shared template should stay lean');
});

check('shared-php config wires the PHP target and SlintORM plugin', () => {
  assert.ok(sharedConfig.includes("output: 'dist-php'"));
  assert.ok(sharedConfig.includes("minimumVersion: '8.2'"));
  assert.ok(sharedConfig.includes('slintormPhp()'));
  assert.ok(sharedConfig.includes("slintormPhp() as unknown as import('@vesk/types').VeskPlugin"));
});

check('complete template is Node-first: no slintorm-php, no PHP scripts, no PHP contract', () => {
  assert.ok(!completePackage.includes('slintorm-php'), 'complete must not depend on slintorm-php');
  assert.ok(!completePackage.includes('build:php'), 'complete must not carry PHP scripts');
  assert.ok(!completePackage.includes('start:php'), 'complete must not carry PHP scripts');
  assert.ok(!completePackage.includes('deploy:php'), 'complete must not carry PHP scripts');
  assert.ok(!completeConfig.includes('slintormPhp'), 'complete config must not wire the PHP plugin');
  assert.ok(!completeConfig.includes('deployment'), 'complete config must not mention a PHP deployment block');
  assert.ok(!completeAgents.includes('PHP'), 'complete AGENTS.md must be PHP-free');
  assert.ok(!completeAgents.includes('shared hosting'), 'complete AGENTS.md must not mention shared hosting');
  assert.ok(completeAgents.includes('Node-first'), 'complete AGENTS.md is Node-first');
  assert.ok(!completeReadme.includes('shared hosting'), 'complete README must not mention shared hosting');
  assert.ok(!completeReadme.includes('build:php'), 'complete README must not carry PHP commands');
  assert.ok(!completeHome.includes('build:php'), 'complete home page must not promote the PHP build');
  // SlintORM wiring is still present (Node runtime)
  assert.ok(completePackage.includes('"slintorm":'), 'complete keeps the SlintORM dependency');
  assert.ok(existsSync(join(completeApp, 'slintorm.config.js')), 'complete keeps the CLI config');
  assert.ok(existsSync(join(completeApp, 'app', '_events.ts')), 'complete keeps event-based DB seeding');
});

check('the old shared-php-node name is gone (renamed to complete)', () => {
  const old = spawnSync(process.execPath, [script, 'old-name', '--template', 'shared-php-node'], {
    cwd: temp,
    encoding: 'utf8',
  });
  assert.equal(old.status, 1);
  assert.ok((old.stderr + old.stdout).includes('unknown template'));
  assert.ok(!existsSync(join(temp, 'old-name')), 'no directory for a rejected template');
});

check('shared-php model and API use app-level request locals', () => {
  assert.ok(models.includes('interface User'));
  assert.ok(models.includes('// @auto'));
  assert.ok(models.includes('// @softDelete'));
  assert.ok(sharedRegister.includes("import type { User } from './models'"));
  assert.ok(sharedRegister.includes('defineModel<User>("user", "User")'));
  assert.ok(sharedRegister.includes('export async function registerModels'));

  assert.ok(sharedEvents.includes('type SqlDriver ='));
  assert.ok(sharedEvents.includes("env.DATABASE_URL || env.VESK_DB_DSN || 'sqlite:./storage/database.sqlite'"));
  assert.ok(sharedEvents.includes('env.DB_DRIVER'));
  assert.ok(sharedEvents.includes("new ORMManager<ModelMap>({ schema: runtimeSchema, driver, databaseUrl })"));
  assert.ok(!sharedEvents.includes('{ schema: runtimeSchema }'));
  assert.ok(sharedEvents.includes("ctx.set('db', orm.DB)"));
  assert.ok(sharedLocals.includes('interface VeskLocals'));
  assert.ok(sharedLocals.includes("from './src/schema/generated'"));
  assert.ok(sharedLocals.includes("db: ORMManager<ModelMap>['DB']"));
  assert.ok(route.includes('export async function GET(req: VeskRequest)'));
  assert.ok(route.includes("const db = req.get('db')"));
  assert.ok(route.includes('db.User.getAll()'));
  assert.ok(route.includes('db.User.insert('));
  // SlintORM makes @unique columns NOT NULL — the route must 400 on a
  // missing email instead of letting the insert fail with a 500 ORMError.
  assert.ok(route.includes("typeof input.email !== 'string' || input.email.trim() === ''"));
  assert.ok(route.includes("{ error: 'email is required' }, { status: 400 }"));
  assert.ok(!route.includes('new ORMManager'));
  assert.ok(route.includes('await req.json<CreateUser>()'));
});

check('shared-php build creates a SQLite database in dist-php', () => {
  assert.ok(existsSync(join(shared, 'storage', '.gitkeep')));
  assert.ok(!existsSync(join(shared, 'scripts', 'php-db.mjs')));
});

check('shared-php database config uses DATABASE_URL and DB_DRIVER', () => {
  assert.ok(sharedSlintormConfig.includes('(globalThis).process?.env'));
  assert.ok(sharedSlintormConfig.includes('env.DATABASE_URL'));
  assert.ok(sharedSlintormConfig.includes('env.DB_DRIVER'));
  assert.ok(sharedSlintormConfig.includes("url.startsWith('sqlite:')"));
  assert.ok(sharedEnv.includes('DATABASE_URL=sqlite:storage/database.sqlite'));
  assert.ok(sharedEnv.includes('# DB_DRIVER=sqlite'));
  assert.ok(sharedEnv.includes('Legacy aliases'));
});

check('shared-php docs and AGENTS cover deployment and request-time PHP', () => {
  assert.ok(sharedReadme.includes('public_html'));
  assert.ok(sharedReadme.includes('try_files $uri $uri/ /index.php?$query_string;'));
  assert.ok(sharedReadme.includes('DATABASE_URL'));
  assert.ok(sharedReadme.includes('DB_DRIVER'));
  assert.ok(sharedAgents.includes('Vesk shared PHP + SlintORM contract'));
  assert.ok(sharedAgents.includes('NEVER import Node built-ins into app code that runs in PHP'));
  assert.ok(sharedAgents.includes('dist-php/.htaccess'));
  assert.ok(sharedAgents.includes('DATABASE_URL'));
  assert.ok(sharedAgents.includes('npm run build:php'));
});

check('unknown templates fail before creating files', () => {
  const bad = spawnSync(process.execPath, [script, 'bad-template', '--template', 'nope'], {
    cwd: temp,
    encoding: 'utf8',
  });
  assert.notEqual(bad.status, 0);
  assert.ok((bad.stderr + bad.stdout).includes('unknown template'));
});

rmSync(temp, { recursive: true, force: true });
console.log(`\nResults: ${passed} passed, ${failed} failed, ${passed + failed} total`);
process.exit(failed > 0 ? 1 : 0);
