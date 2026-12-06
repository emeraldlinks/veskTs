import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { VeskConfig } from '@vesk/types';
import { validateConfig } from '@vesk/compiler/src/config';
import { analyzeProject } from '@vesk/docs/src/analyzer';
import { buildIntelligenceArtifacts, formatDocsUrl, isIntelligenceEnabled, resolveDocsConfig } from '@vesk/docs/src/artifacts';
import { formatInspection, inspect } from '@vesk/docs/src/inspect';
import { generateDocsHtml } from '@vesk/docs/src/docs-html';
import { generateOpenApiJson } from '@vesk/docs/src/openapi';
import { generateOpenApiYaml } from '@vesk/docs/src/yaml';

const root = mkdirSync(join(tmpdir(), `vesk-docs-${Date.now()}-${Math.random()}`), { recursive: true });
const routeDir = join(root, 'app', 'api', 'users', '[id]');
mkdirSync(routeDir, { recursive: true });
writeFileSync(join(root, 'package.json'), `${JSON.stringify({ name: 'docs-fixture', version: '1.0.0' }, null, 2)}\n`);
writeFileSync(join(root, 'tsconfig.json'), `${JSON.stringify({
  compilerOptions: {
    target: 'ES2022',
    module: 'ESNext',
    moduleResolution: 'Bundler',
    strict: true,
    skipLibCheck: true,
    noEmit: true,
  },
}, null, 2)}\n`);
writeFileSync(join(routeDir, 'route.ts'), `
interface RequestLike {
  json<T>(): Promise<T>;
  query: Record<string, string>;
  headers: { get(name: string): string | null };
  cookies?: { get(name: string): string | null };
  params: Record<string, string>;
}

interface ResponseBuilder {
  setStatus(status: number): ResponseBuilder;
  setCookie(name: string, value: string, options: Record<string, unknown>): ResponseBuilder;
}

declare const VeskResponse: { json<T>(value: T): ResponseBuilder };

export interface CreateUser {
  name: string;
  email?: string;
}

export interface User {
  id: string;
  name: string;
  email?: string;
}

/**
 * @summary Create a user
 * @description Creates a typed user from a JSON body.
 * @tag Accounts / Creation
 * @security bearerAuth
 */
export async function POST(req: RequestLike) {
  const body = await req.json<CreateUser>();
  const verbose = req.query.verbose;
  const auth = req.headers.get('authorization');
  const user = { id: '1', name: body.name } as User;
  return VeskResponse.json<User>(user).setStatus(201).setCookie('session', 'super-secret', { httpOnly: true });
}

/**
 * @tag Accounts
 * @subgroup Lookup
 */
export async function GET(req: RequestLike) {
  const id = Number(req.params.id);
  const token = req.headers.get('authorization');
  const session = req.cookies?.get('session');
  const users = [{ id: String(id), name: 'Ada' }] as User[];
  return VeskResponse.json<User[]>(users);
}
`);
const sessionDir = join(root, 'app', 'api', 'session');
mkdirSync(sessionDir, { recursive: true });
writeFileSync(join(sessionDir, 'middleware.ts'), `
interface ContextLike {
  cookies?: { get(name: string): string | null };
  set(name: string, value: unknown): void;
}

type Next = () => unknown;

export async function middleware(ctx: ContextLike, next: Next) {
  const session = ctx.cookies?.get('session');
  if (session) ctx.set('user', { id: '1' });
  return next();
}
`);
writeFileSync(join(sessionDir, 'route.ts'), `
interface SessionRequest {
  locals?: { user?: { id: string } | null };
}

declare const VeskResponse: { json<T>(value: T): unknown };

/** @status 202 */
export async function GET(req: SessionRequest) {
  return VeskResponse.json({ user: req.locals?.user ?? null });
}

/** @public */
export async function POST() {
  return VeskResponse.json({ ok: true });
}
`);
writeFileSync(join(root, 'app', 'middleware.ts'), `
interface ContextLike {
  cookies?: { get(name: string): string | null };
  header(name: string, value: string): void;
}

type Next = () => unknown;

export async function middleware(ctx: ContextLike, next: Next) {
  const session = ctx.cookies?.get('session');
  if (session) ctx.header('x-session-seen', session);
  return next();
}
`);
const statusDir = join(root, 'app', 'api', 'status');
mkdirSync(statusDir, { recursive: true });
writeFileSync(join(statusDir, 'route.ts'), `
declare function notFound(): never;
declare function permanentRedirect(url: string): never;

declare const VeskResponse: {
  json<T>(value: T): unknown;
  redirect(url: string, status?: number): unknown;
};

/** @public */
export async function GET(req: Request) {
  const url = new URL(req.url);
  if (url.searchParams.get('missing') === '1') notFound();
  if (url.searchParams.get('moved') === '1') return Response.redirect('https://example.com/', 301);
  if (url.searchParams.get('gone') === '1') permanentRedirect('https://example.com/');
  if (url.searchParams.get('vesk') === '1') return VeskResponse.redirect('/target');
  return VeskResponse.json({ ok: true });
}
`);
const adminDir = join(root, 'app', 'api', 'admin', 'users');
mkdirSync(adminDir, { recursive: true });
writeFileSync(join(adminDir, 'route.ts'), `
declare const VeskResponse: { json<T>(value: T): unknown };

export async function GET() {
  return VeskResponse.json({ ok: true });
}

/** @group Administration / Reports */
export async function POST() {
  return VeskResponse.json({ ok: true });
}
`);
const loginDir = join(root, 'app', 'api', 'login');
mkdirSync(loginDir, { recursive: true });
writeFileSync(join(loginDir, 'route.ts'), `
interface FormRequestLike {
  formDataAs<T>(): Promise<T>;
}

interface LoginForm {
  username: string;
  password: string;
  remember?: boolean;
}

export async function POST(req: FormRequestLike) {
  const form = await req.formDataAs<LoginForm>();
  return Response.json({ ok: form.username });
}
`);
const uploadsDir = join(root, 'app', 'api', 'uploads');
mkdirSync(uploadsDir, { recursive: true });
writeFileSync(join(uploadsDir, 'route.ts'), `
interface UploadForm {
  title: string;
  avatar: File;
  tags?: string[];
}

interface TextUploadForm {
  title: string;
  tags?: string[];
}

declare function parseForm<T>(request: Request, options?: Record<string, unknown>): Promise<T | Response>;

export async function POST(req: Request) {
  const upload = await parseForm<UploadForm>(req, { maxFileSize: 1024 });
  if (upload instanceof Response) return upload;
  return Response.json({ ok: upload.title });
}

export async function PUT(req: Request) {
  const upload = await parseForm<TextUploadForm>(req);
  if (upload instanceof Response) return upload;
  return Response.json({ ok: upload.title });
}
`);
const directUploadsDir = join(root, 'app', 'api', 'direct-uploads');
mkdirSync(directUploadsDir, { recursive: true });
writeFileSync(join(directUploadsDir, 'route.ts'), `
interface FileRequestLike {
  file(name: string, options?: Record<string, unknown>): Promise<File | Response>;
  files(name?: string, options?: Record<string, unknown>): Promise<File[] | Response>;
}

export async function POST(req: FileRequestLike) {
  const avatar = await req.file('avatar');
  if (avatar instanceof Response) return avatar;
  return Response.json({ ok: true });
}

export async function PUT(req: FileRequestLike) {
  const photos = await req.files('photos', { maxFiles: 3, required: false });
  if (photos instanceof Response) return photos;
  return Response.json({ ok: true });
}

export async function PATCH(webReq: FileRequestLike) {
  const field = 'dynamic';
  const uploads = await webReq.files(field, { maxFiles: 2 });
  if (uploads instanceof Response) return uploads;
  return Response.json({ ok: true });
}
`);
const searchDir = join(root, 'app', 'api', 'search');
mkdirSync(searchDir, { recursive: true });
writeFileSync(join(searchDir, 'route.ts'), `
interface SearchRequest {
  queryAs<T = any>(): T;
  headersAs<T>(): T;
  cookiesAs<T>(): T;
}

interface SearchQuery {
  page?: number;
  sort?: 'asc' | 'desc';
}

interface ResolvedSearchQuery {
  limit?: number;
}

interface CastSearchQuery {
  castPage?: number;
}

interface SearchHeaders {
  'x-trace': string;
}

interface SearchCookies {
  theme?: string;
}

export async function GET(req: SearchRequest) {
  const query = req.queryAs<SearchQuery>();
  const resolved: ResolvedSearchQuery = req.queryAs();
  const casted = req.queryAs() as CastSearchQuery;
  const headers = req.headersAs<SearchHeaders>();
  const cookies = req.cookiesAs<SearchCookies>();
  return Response.json({ page: query.page, limit: resolved.limit ?? casted.castPage, trace: headers['x-trace'], theme: cookies.theme });
}
`);
const nestedFormDir = join(root, 'app', 'api', 'nested-form');
mkdirSync(nestedFormDir, { recursive: true });
writeFileSync(join(nestedFormDir, 'route.ts'), `
interface FormRequestLike {
  formDataAs<T>(): Promise<T>;
}

interface RecursiveForm {
  title: string;
  child?: RecursiveForm;
}

interface NestedForm {
  profile: { displayName: string };
  recursive?: RecursiveForm;
}

export async function POST(req: FormRequestLike) {
  const form = await req.formDataAs<NestedForm>();
  return Response.json({ ok: form.profile.displayName });
}
`);
const pageDir = join(root, 'app', 'dashboard');
mkdirSync(pageDir, { recursive: true });
writeFileSync(join(pageDir, 'page.tsx'), `export async function GET() {
  return new Response('dashboard');
}

export default function Page() {
  return <main>Dashboard</main>;
}
`);

const intelligence = analyzeProject({ projectRoot: root, appDir: join(root, 'app'), disableCache: true });
const cached = analyzeProject({ projectRoot: root, appDir: join(root, 'app'), cacheDir: '.test-intelligence-cache' });
assert.equal(cached.routes.length, 9);
assert.ok(existsSync(join(root, '.test-intelligence-cache', 'analysis.json')));
const cacheFile = JSON.parse(readFileSync(join(root, '.test-intelligence-cache', 'analysis.json'), 'utf8')) as {
  sourceHash?: string;
  intelligence?: { routes: unknown[]; sourceHash: string };
};
assert.equal(cacheFile.intelligence?.routes.length, 9);
assert.equal(cacheFile.intelligence?.sourceHash, cacheFile.sourceHash);
assert.equal(cacheFile.intelligence?.sourceHash, cached.sourceHash);
assert.equal(intelligence.routes.length, 9);
assert.ok(intelligence.routes.every((item) => item.sourceFile.split('\\').join('/').includes('/api/')));
assert.ok(!intelligence.routes.some((item) => item.path.includes('dashboard')));
assert.ok(intelligence.securitySchemes.some((scheme) => scheme.id === 'bearerAuth'));
assert.ok(intelligence.securitySchemes.some((scheme) => scheme.id === 'sessionCookie'));
const sessionRoute = intelligence.routes.find((item) => item.path === '/session');
assert.ok(sessionRoute, 'expected /session route');
const sessionGet = sessionRoute.operations.find((operation) => operation.method === 'GET');
const sessionPost = sessionRoute.operations.find((operation) => operation.method === 'POST');
assert.ok(sessionGet, 'expected GET /session operation');
assert.ok(sessionPost, 'expected POST /session operation');
assert.ok(sessionGet.security.some((requirement) => requirement.scheme === 'sessionCookie'));
assert.equal(sessionPost.securityExempt, true);
assert.equal(sessionPost.security.length, 0);
const route = intelligence.routes.find((item) => item.path === '/users/:id');
assert.ok(route, 'expected /users/:id route');
assert.equal(route.openApiPath, '/api/users/{id}');
assert.equal(route.operations.length, 2);

const post = route.operations.find((operation) => operation.method === 'POST');
assert.ok(post, 'expected POST operation');
assert.equal(post.summary, 'Create a user');
assert.equal(post.requestBody?.contentType, 'application/json');
assert.ok(post.requestBody?.schemaRef, 'expected typed request body schema reference');
assert.ok(post.parameters.some((parameter) => parameter.name === 'id' && parameter.location === 'path'));
assert.ok(post.parameters.some((parameter) => parameter.name === 'verbose' && parameter.location === 'query'));
assert.ok(post.parameters.some((parameter) => parameter.name === 'authorization' && parameter.location === 'header'));
assert.ok(post.responses.some((response) => response.status === 201));
assert.ok(post.responses.some((response) => response.cookies.some((cookie) => cookie.name === 'session' && cookie.options.httpOnly === true)));
assert.ok(!JSON.stringify(post).includes('super-secret'), 'cookie value must not be emitted');
assert.ok(post.security.some((requirement) => requirement.scheme === 'bearerAuth'));

const get = route.operations.find((operation) => operation.method === 'GET');
assert.ok(get, 'expected GET operation');
assert.ok(get.parameters.some((parameter) => parameter.name === 'id' && parameter.location === 'path' && parameter.schema.type === 'number'));
const statusRoute = intelligence.routes.find((item) => item.path === '/status');
assert.ok(statusRoute, 'expected /status route');
const statusGet = statusRoute.operations.find((operation) => operation.method === 'GET');
assert.ok(statusGet, 'expected GET /status operation');
assert.deepEqual(statusGet.responses.map((response) => response.status).sort((a, b) => Number(a) - Number(b)), [200, 301, 307, 308, 404]);
assert.ok(!statusGet.requestBody, 'VeskResponse.json() must not be inferred as a request body');
assert.deepEqual(sessionGet.tags, ['Session']);
assert.deepEqual(statusGet.tags, ['Status']);
assert.deepEqual(post.tags, ['Accounts / Creation']);
assert.deepEqual(get.tags, ['Accounts / Lookup']);
const adminRoute = intelligence.routes.find((item) => item.path === '/admin/users');
assert.ok(adminRoute, 'expected /admin/users route');
assert.deepEqual(adminRoute.operations.find((operation) => operation.method === 'GET')?.tags, ['Admin / Users']);
assert.deepEqual(adminRoute.operations.find((operation) => operation.method === 'POST')?.tags, ['Administration / Reports']);

const loginRoute = intelligence.routes.find((item) => item.path === '/login');
assert.ok(loginRoute, 'expected /login route');
const loginPost = loginRoute.operations.find((operation) => operation.method === 'POST');
assert.ok(loginPost, 'expected POST /login operation');
assert.equal(loginPost.requestBody?.contentType, 'application/x-www-form-urlencoded');
assert.deepEqual(loginPost.requestBody?.schema.properties, {
  username: { type: 'string' },
  password: { type: 'string' },
  remember: { anyOf: [{ type: 'boolean' }, { type: 'null' }] },
});
assert.deepEqual(loginPost.requestBody?.schema.required, ['username', 'password']);

const uploadsRoute = intelligence.routes.find((item) => item.path === '/uploads');
assert.ok(uploadsRoute, 'expected /uploads route');
const uploadsPost = uploadsRoute.operations.find((operation) => operation.method === 'POST');
assert.ok(uploadsPost, 'expected POST /uploads operation');
assert.equal(uploadsPost.requestBody?.contentType, 'multipart/form-data');
assert.equal((uploadsPost.requestBody?.schema.properties as Record<string, { format?: string }> | undefined)?.avatar.format, 'binary');
assert.ok(uploadsPost.requestBody?.encoding?.avatar);
const uploadsPut = uploadsRoute.operations.find((operation) => operation.method === 'PUT');
assert.ok(uploadsPut, 'expected PUT /uploads operation');
assert.equal(uploadsPut.requestBody?.contentType, 'multipart/form-data');

const directUploadsRoute = intelligence.routes.find((item) => item.path === '/direct-uploads');
assert.ok(directUploadsRoute, 'expected /direct-uploads route');
const directFilePost = directUploadsRoute.operations.find((operation) => operation.method === 'POST');
assert.ok(directFilePost, 'expected POST /direct-uploads operation');
assert.equal(directFilePost.requestBody?.contentType, 'multipart/form-data');
assert.equal((directFilePost.requestBody?.schema.properties as Record<string, { format?: string }> | undefined)?.avatar.format, 'binary');
const directFilesPut = directUploadsRoute.operations.find((operation) => operation.method === 'PUT');
assert.ok(directFilesPut, 'expected PUT /direct-uploads operation');
const photosSchema = (directFilesPut.requestBody?.schema.properties as Record<string, { items?: { format?: string }; maxItems?: number }> | undefined)?.photos;
assert.equal(photosSchema?.items?.format, 'binary');
assert.equal(photosSchema?.maxItems, 3);
assert.deepEqual(directFilesPut.requestBody?.schema.required, []);
const directFilesPatch = directUploadsRoute.operations.find((operation) => operation.method === 'PATCH');
assert.ok(directFilesPatch, 'expected PATCH /direct-uploads operation');
assert.equal(directFilesPatch.requestBody?.contentType, 'multipart/form-data');
const dynamicUploadSchema = directFilesPatch.requestBody?.schema.additionalProperties as { items?: { format?: string }; maxItems?: number } | undefined;
assert.equal(dynamicUploadSchema?.items?.format, 'binary');
assert.equal(dynamicUploadSchema?.maxItems, 2);

const searchRoute = intelligence.routes.find((item) => item.path === '/search');
assert.ok(searchRoute, 'expected /search route');
const searchGet = searchRoute.operations.find((operation) => operation.method === 'GET');
assert.ok(searchGet, 'expected GET /search operation');
assert.ok(searchGet.parameters.some((parameter) => parameter.name === 'page' && parameter.location === 'query' && parameter.schema.type === 'number' && parameter.required === false));
assert.ok(searchGet.parameters.some((parameter) => parameter.name === 'sort' && parameter.location === 'query'));
assert.ok(searchGet.parameters.some((parameter) => parameter.name === 'limit' && parameter.location === 'query' && parameter.provenance.certainty === 'resolved'));
assert.ok(searchGet.parameters.some((parameter) => parameter.name === 'castPage' && parameter.location === 'query' && parameter.provenance.certainty === 'explicit'));
assert.ok(searchGet.parameters.some((parameter) => parameter.name === 'x-trace' && parameter.location === 'header' && parameter.schema.type === 'string'));
assert.ok(searchGet.parameters.some((parameter) => parameter.name === 'theme' && parameter.location === 'cookie' && parameter.required === false));

assert.ok(intelligence.diagnostics.some((diagnostic) => diagnostic.code === 'VESK-DOCS-004'), 'expected nested form diagnostic');
assert.ok(!intelligence.diagnostics.some((diagnostic) => diagnostic.code === 'VESK-DOCS-001'), 'typed form bodies must not warn as unresolved');

assert.deepEqual(get.security, [], 'root middleware cookie reads must not secure unrelated routes');

assert.ok(intelligence.schemas.some((schema) => schema.name === 'CreateUser'));
assert.ok(intelligence.schemas.some((schema) => schema.name === 'User'));

const openApiJson = generateOpenApiJson(intelligence, { title: 'Fixture API', version: '2.0.0' });
interface ParsedSchema {
  type?: string;
  format?: string;
  enum?: unknown[];
  required?: string[];
  properties?: Record<string, ParsedSchema>;
  additionalProperties?: ParsedSchema;
  items?: ParsedSchema;
}

interface ParsedOperation {
  tags?: string[];
  security?: Array<Record<string, string[]>>;
  responses: Record<string, unknown>;
  parameters?: Array<{ name: string; in: string; required?: boolean; schema: ParsedSchema }>;
  requestBody?: {
    content: Record<string, {
      schema: ParsedSchema;
      encoding?: Record<string, { contentType?: string; style?: string; explode?: boolean }>;
    }>;
  };
}
const parsed = JSON.parse(openApiJson) as {
  openapi: string;
  tags?: Array<{ name: string }>;
  paths: Record<string, Record<string, ParsedOperation>>;
  components: { schemas?: Record<string, unknown>; securitySchemes?: Record<string, unknown> };
};
assert.equal(parsed.openapi, '3.1.0');
assert.deepEqual(parsed.tags?.map((tag) => tag.name), [
  'Accounts / Creation',
  'Accounts / Lookup',
  'Admin / Users',
  'Administration / Reports',
  'Direct Uploads',
  'Login',
  'Nested Form',
  'Search',
  'Session',
  'Status',
  'Uploads',
]);
assert.deepEqual(parsed.paths['/api/users/{id}'].post.tags, ['Accounts / Creation']);
assert.deepEqual(parsed.paths['/api/users/{id}'].get.tags, ['Accounts / Lookup']);
assert.deepEqual(parsed.paths['/api/admin/users'].get.tags, ['Admin / Users']);
assert.ok(parsed.paths['/api/users/{id}']);
assert.ok(!parsed.paths['/dashboard']);
assert.ok(parsed.components.schemas && Object.keys(parsed.components.schemas).length > 0);
assert.ok(parsed.components.securitySchemes?.bearerAuth);
assert.ok(parsed.components.securitySchemes?.sessionCookie);
assert.ok(parsed.paths['/api/session'].get.security?.some((entry) => entry.sessionCookie));
assert.ok(parsed.paths['/api/session'].get.responses['202']);
assert.ok(parsed.paths['/api/session'].get.responses['401']);
assert.ok(parsed.paths['/api/session'].get.responses['403']);
assert.deepEqual(parsed.paths['/api/session'].post.security, []);
assert.ok(!parsed.paths['/api/session'].post.responses['401']);
assert.equal(parsed.paths['/api/users/{id}'].get.security, undefined);
assert.ok(!parsed.paths['/api/users/{id}'].get.responses['401']);
assert.ok(!parsed.paths['/api/users/{id}'].get.responses['403']);
assert.deepEqual(Object.keys(parsed.paths['/api/status'].get.responses).sort(), ['200', '301', '307', '308', '404']);
assert.equal(parsed.paths['/api/login'].post.requestBody?.content['application/x-www-form-urlencoded']?.schema.properties?.username.type, 'string');
assert.equal(parsed.paths['/api/uploads'].post.requestBody?.content['multipart/form-data']?.schema.properties?.avatar.format, 'binary');
assert.equal(parsed.paths['/api/uploads'].post.requestBody?.content['multipart/form-data']?.encoding?.avatar.contentType, 'application/octet-stream');
assert.ok(parsed.paths['/api/uploads'].put.requestBody?.content['multipart/form-data']?.schema.properties?.title);
assert.deepEqual(parsed.paths['/api/direct-uploads'].post.requestBody?.content['multipart/form-data']?.schema.required, ['avatar']);
assert.deepEqual(parsed.paths['/api/direct-uploads'].put.requestBody?.content['multipart/form-data']?.schema.required, []);
assert.equal(parsed.paths['/api/direct-uploads'].patch.requestBody?.content['multipart/form-data']?.schema.additionalProperties?.items?.format, 'binary');
assert.ok(parsed.paths['/api/search'].get.parameters?.some((parameter) => parameter.in === 'query' && parameter.name === 'page' && parameter.schema.type === 'number'));

const openApiYaml = generateOpenApiYaml(intelligence);
assert.ok(openApiYaml.includes('"info":'));
assert.ok(openApiYaml.includes('"openapi": "3.1.0"'));
assert.ok(openApiYaml.includes('"Accounts / Creation"'));
assert.ok(openApiYaml.includes('"application/x-www-form-urlencoded"'));
assert.ok(openApiYaml.includes('"multipart/form-data"'));
assert.ok(openApiYaml.includes('"binary"'));

const docsHtml = generateDocsHtml(intelligence, {
  title: 'Fixture API',
  docsPath: '/docs',
  openApiJsonPath: '/openapi.json',
  openApiYamlPath: '/openapi.yaml',
});
assert.ok(docsHtml.includes('window.__VESK_DOCS__'));
assert.ok(docsHtml.includes('SwaggerUIBundle'));
assert.ok(docsHtml.includes('/docs/swagger-ui/swagger-ui-bundle.js'));
assert.ok(docsHtml.includes('/docs/swagger-ui/swagger-ui.css'));
assert.ok(docsHtml.includes('url: "/openapi.json"'));
assert.ok(docsHtml.includes('tryItOutEnabled: true'));
assert.ok(docsHtml.includes('requestInterceptor'));
assert.ok(docsHtml.includes('request.credentials = "same-origin"'));
assert.ok(docsHtml.includes('persistAuthorization: true'));
assert.ok(docsHtml.includes('/api/users/{id}'));
assert.ok(docsHtml.includes('/api/uploads'));
assert.ok(docsHtml.includes('"Accounts / Creation"'));
assert.ok(!docsHtml.includes('/dashboard'));
assert.ok(!docsHtml.includes('cdn.'));

const offlineDocsHtml = generateDocsHtml(intelligence, {
  title: 'Fixture API',
  docsPath: '/docs',
  openApiJsonPath: null,
  openApiYamlPath: null,
  playground: false,
});
assert.ok(offlineDocsHtml.includes('spec: window.__VESK_SPEC__'));
assert.ok(offlineDocsHtml.includes('tryItOutEnabled: false'));
assert.ok(offlineDocsHtml.includes('"Admin / Users"'));

const escapedDocsHtml = generateDocsHtml(intelligence, {
  title: 'Fixture API',
  docsPath: '/docs"><script>alert(1)</script>',
  openApiJsonPath: null,
  openApiYamlPath: null,
});
assert.ok(!escapedDocsHtml.includes('<script>alert(1)</script>'));
assert.ok(escapedDocsHtml.includes('&quot;&gt;&lt;script&gt;'));

const summary = formatInspection(inspect(intelligence), false);
assert.ok(summary.includes('Routes: 9'));
assert.ok(summary.includes('Operations: 15'));
assert.ok(formatInspection(inspect(intelligence, 'Creation'), false).includes('tags=Accounts / Creation'));
const jsonInspect = formatInspection(inspect(intelligence, 'POST'), true);
assert.ok(JSON.parse(jsonInspect).length >= 1);

const devDocs = resolveDocsConfig(undefined, 'dev');
assert.ok(devDocs);
assert.equal(devDocs.docsPath, '/docs');
assert.equal(devDocs.openApiJsonPath, '/openapi.json');
const prodDocs = resolveDocsConfig(undefined, 'prod');
assert.ok(prodDocs);
assert.equal(prodDocs.docsPath, null);
assert.equal(prodDocs.openApiJsonPath, '/openapi.json');
const customConfig: VeskConfig = {
  docs: { prod: true, path: '/reference', openapi: { jsonPath: '/spec.json', yamlPath: '/spec.yaml' } },
};
const customDocs = resolveDocsConfig(customConfig, 'prod');
assert.ok(customDocs);
assert.equal(customDocs.docsPath, '/reference');
assert.equal(customDocs.openApiYamlPath, '/spec.yaml');
assert.equal(resolveDocsConfig({ docs: false }, 'dev'), null);
assert.equal(isIntelligenceEnabled({ intelligence: { enabled: false } }), false);
assert.equal(resolveDocsConfig({ intelligence: { enabled: false }, docs: { prod: true } }, 'prod'), null);
assert.doesNotThrow(() => validateConfig(customConfig));
assert.throws(() => validateConfig({ docs: { path: 'docs' } }));
assert.throws(() => validateConfig({ docs: { openapi: { yamlPath: '/spec.json' } } }));

const authConfig: VeskConfig = {
  docs: {
    securitySchemes: {
      sessionCookie: { type: 'apiKey', in: 'cookie', name: 'session' },
      adminKey: { type: 'apiKey', in: 'header', name: 'X-Admin-Key' },
    },
    security: [{ sessionCookie: [] }],
    auth: { credentials: 'include', persistAuthorization: false, loginPath: '/api/hello' },
  },
};
assert.doesNotThrow(() => validateConfig(authConfig));
assert.throws(() => validateConfig({ docs: { securitySchemes: { bad: { type: 'oauth2' } } } } as VeskConfig));
assert.throws(() => validateConfig({ docs: { auth: { credentials: 'never' } } } as VeskConfig));

const authArtifacts = buildIntelligenceArtifacts({
  intelligence,
  config: authConfig,
  outDir: join(root, '.vesk-auth'),
  projectRoot: root,
  environment: 'dev',
  appPaths: [],
  publicDir: join(root, 'public'),
});
const authSpec = JSON.parse(authArtifacts.openApiJson) as {
  security?: Array<Record<string, string[]>>;
  info: { description?: string };
  components: { securitySchemes?: Record<string, unknown> };
};
assert.deepEqual(authSpec.security, [{ sessionCookie: [] }]);
assert.ok(authSpec.components.securitySchemes?.adminKey);
assert.ok(authSpec.info.description?.includes('/api/hello'));
assert.ok(authArtifacts.docsHtml);
assert.ok(authArtifacts.docsHtml.includes('request.credentials = "include"'));
assert.ok(authArtifacts.docsHtml.includes('persistAuthorization: false'));

assert.equal(formatDocsUrl('http://localhost:3000', '/reference'), 'http://localhost:3000/reference');
assert.equal(formatDocsUrl('http://localhost:3000/', 'reference'), 'http://localhost:3000/reference');
assert.equal(formatDocsUrl('http://localhost:3000', null), null);

const bearerSessionConfig: VeskConfig = {
  docs: {
    dev: true,
    prod: true,
    auth: {
      credentials: 'omit',
      session: { source: 'localStorage', key: 'accessToken', scheme: 'bearerAuth' },
    },
  },
};
assert.doesNotThrow(() => validateConfig(bearerSessionConfig));
assert.throws(() => validateConfig({ docs: { auth: { session: { source: 'indexedDB', key: 'token' } } } } as VeskConfig));
assert.throws(() => validateConfig({ docs: { auth: { session: { source: 'localStorage', key: '' } } } } as VeskConfig));

const bearerArtifacts = buildIntelligenceArtifacts({
  intelligence,
  config: bearerSessionConfig,
  outDir: join(root, '.vesk-bearer'),
  projectRoot: root,
  environment: 'prod',
  appPaths: [],
  publicDir: join(root, 'public'),
});
const bearerSpec = JSON.parse(bearerArtifacts.openApiJson) as {
  components: { securitySchemes?: Record<string, { type?: string; scheme?: string; bearerFormat?: string }> };
};
assert.deepEqual(bearerSpec.components.securitySchemes?.bearerAuth, { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' });
assert.ok(bearerArtifacts.docsHtml);
assert.ok(bearerArtifacts.docsHtml.includes('"source":"localStorage"'));
assert.ok(bearerArtifacts.docsHtml.includes('"key":"accessToken"'));
assert.ok(bearerArtifacts.docsHtml.includes('window.localStorage'));
assert.ok(bearerArtifacts.docsHtml.includes('preauthorizeApiKey("bearerAuth", veskSessionToken)'));
assert.ok(!bearerArtifacts.docsHtml.includes('actual-jwt-value'));

const cookieSessionConfig: VeskConfig = {
  docs: {
    auth: {
      credentials: 'same-origin',
      session: { source: 'cookie', key: 'session', scheme: 'sessionCookie' },
    },
  },
};
assert.doesNotThrow(() => validateConfig(cookieSessionConfig));
const cookieArtifacts = buildIntelligenceArtifacts({
  intelligence,
  config: cookieSessionConfig,
  outDir: join(root, '.vesk-cookie'),
  projectRoot: root,
  environment: 'dev',
  appPaths: [],
  publicDir: join(root, 'public'),
});
const cookieSpec = JSON.parse(cookieArtifacts.openApiJson) as {
  components: { securitySchemes?: Record<string, { type?: string; in?: string; name?: string }> };
};
assert.deepEqual(cookieSpec.components.securitySchemes?.sessionCookie, { type: 'apiKey', in: 'cookie', name: 'session' });
assert.ok(cookieArtifacts.docsHtml);
assert.ok(cookieArtifacts.docsHtml.includes('document.cookie'));
assert.ok(cookieArtifacts.docsHtml.includes('preauthorizeApiKey("sessionCookie", veskSessionToken)'));

const artifacts = buildIntelligenceArtifacts({
  intelligence,
  config: customConfig,
  outDir: join(root, '.vesk'),
  projectRoot: root,
  environment: 'prod',
  appPaths: [],
  publicDir: join(root, 'public'),
});
assert.equal(artifacts.docsPath, '/reference');
assert.ok(artifacts.docsHtml);
assert.equal(artifacts.docsAssets.length, 3);
assert.ok(artifacts.docsAssets.some((asset) => asset.path === '/reference/swagger-ui/swagger-ui-bundle.js'));
assert.ok(artifacts.docsAssets.every((asset) => asset.content.length > 0));

const colliding = buildIntelligenceArtifacts({
  intelligence,
  config: customConfig,
  outDir: join(root, '.vesk'),
  projectRoot: root,
  environment: 'prod',
  appPaths: ['/reference'],
  publicDir: join(root, 'public'),
});
assert.equal(colliding.docsPath, null);
assert.equal(colliding.docsHtml, null);

const assetCollision = buildIntelligenceArtifacts({
  intelligence,
  config: customConfig,
  outDir: join(root, '.vesk'),
  projectRoot: root,
  environment: 'prod',
  appPaths: ['/reference/swagger-ui/swagger-ui-bundle.js'],
  publicDir: join(root, 'public'),
});
assert.equal(assetCollision.docsPath, null);
assert.equal(assetCollision.docsAssets.length, 0);

// Windows route discovery: absolute directory paths must never reach OpenAPI.
const winRoot = mkdirSync(join(tmpdir(), `vesk-docs-win-${Date.now()}-${Math.random()}`), { recursive: true });
const winFixtureRoutes = ['app/api/echo/[msg]/route.ts', 'app/api/health/db/route.ts', 'app/api/hello/route.ts', 'app/api/posts/route.ts', 'app/api/user-profiles/route.ts'];
for (const relativePath of winFixtureRoutes) {
	const target = join(winRoot, ...relativePath.split('/'));
	mkdirSync(join(target, '..'), { recursive: true });
	writeFileSync(target, `export async function GET() {\n  return new Response('ok');\n}\n`);
}
const winIntelligence = analyzeProject({ projectRoot: winRoot, appDir: join(winRoot, 'app'), disableCache: true });
assert.deepEqual(winIntelligence.routes.map((item) => item.openApiPath).sort(), [
	'/api/echo/{msg}',
	'/api/health/db',
	'/api/hello',
	'/api/posts',
	'/api/user-profiles',
]);
assert.ok(winIntelligence.routes.every((item) => !item.openApiPath.includes('\\') && !item.openApiPath.includes(':')));
assert.deepEqual(
	winIntelligence.routes.map((item) => item.operations[0].tags[0]).sort(),
	['Echo', 'Health / Db', 'Hello', 'Posts', 'User Profiles'],
);
const winEcho = winIntelligence.routes.find((item) => item.openApiPath === '/api/echo/{msg}');
assert.ok(winEcho, 'expected /api/echo/{msg} route');
assert.ok(winEcho.operations.some((operation) => operation.parameters.some((parameter) => parameter.name === 'msg' && parameter.location === 'path')));
const winSpec = JSON.parse(generateOpenApiJson(winIntelligence)) as { paths: Record<string, unknown> };
assert.deepEqual(Object.keys(winSpec.paths).sort(), ['/api/echo/{msg}', '/api/health/db', '/api/hello', '/api/posts', '/api/user-profiles']);

rmSync(root, { recursive: true, force: true });
rmSync(winRoot, { recursive: true, force: true });
console.log('docs intelligence: all checks passed');
