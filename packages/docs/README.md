# @vesk/docs

Vesk Intelligence Compiler — generates OpenAPI 3.1 specs, local Swagger UI
documentation, and terminal inspection from `app/api/**` routes.

`@vesk/docs` reads route modules and middleware with the TypeScript compiler API,
builds a semantic project IR, and emits API documentation from that IR. Page
routes are never included. You do not import `@vesk/docs` inside an API route;
the Vesk CLI, dev server, and production adapter load it when docs or
inspection are enabled.

## Install

```sh
npm install @vesk/docs
```

Apps created with `npx create-vesk@latest` already install and configure it.
Requires Node 20 or newer and TypeScript 5.8 or newer.

## What it generates

| Artifact | Default location | Purpose |
| --- | --- | --- |
| Project IR | `.vesk/intelligence/project.json` | Routes, operations, schemas, middleware, dependencies, diagnostics, provenance, and grouping tags. |
| OpenAPI JSON | `/openapi.json` | Machine-readable OpenAPI 3.1 document. |
| OpenAPI YAML | `/openapi.yaml` | The same document in YAML form. |
| Swagger UI | `/docs` | Interactive documentation with local assets, grouping, filtering, Try it out, and Authorize. |
| Swagger assets | `/docs/swagger-ui/*` | Bundled `swagger-ui-dist` assets; no CDN is used at runtime. |
| Inspection | `vesk inspect` | Terminal views for routes, operations, schemas, diagnostics, and dependencies. |

## Configuration

Configure docs in `vesk.config.ts`:

```ts
import { defineConfig } from '@vesk/compiler';

export default defineConfig({
  intelligence: {
    enabled: true,
    cacheDir: '.vesk/intelligence',
    exclude: ['**/*.test.ts'],
  },
  docs: {
    dev: true,
    prod: true,
    path: '/docs',
    playground: true,
    openapi: {
      jsonPath: '/openapi.json',
      yamlPath: '/openapi.yaml',
    },
  },
});
```

Defaults and rules:

- `docs.dev` defaults to `true`; `docs.prod` must be explicitly `true` to serve
  Swagger UI in production.
- `docs.path` defaults to `/docs`. It must be an absolute static path: no query,
  hash, brackets, wildcards, backslashes, spaces, or trailing slash.
- `docs.playground` defaults to `true` and enables Swagger UI's Try it out controls.
- `openapi: false` suppresses both OpenAPI files. Individual `jsonPath` and
  `yamlPath` values can also be set under `docs.openapi`.
- `docs: false`, `docs.enabled: false`, or `intelligence.enabled: false`
  disables all docs/OpenAPI output.
- App routes and public files win. If a generated docs path or Swagger asset
  collides with an app route or public file, that artifact is skipped. Use a
  different `docs.path` instead of fighting the collision.
- When a docs UI is active, `vesk dev` and `vesk start` print
  `api docs live at <url>` using `docs.path` or `/docs`.

## Documenting API routes

Export HTTP method handlers from `app/api/**/route.ts`. Route folders become
URL paths, exported function names become operations, TypeScript types become
schemas, and JSDoc supplies explicit metadata.

```ts
// app/api/users/[id]/route.ts
import { VeskRequest, VeskResponse } from '@vesk/runtime/server';

export interface UpdateUser {
  name: string;
  email?: string;
}

export interface User {
  id: string;
  name: string;
  email?: string;
}

/**
 * @summary Update a user
 * @description Updates one user by id.
 * @tag Users
 * @subgroup Profiles
 * @security bearerAuth
 */
export async function PATCH(req: VeskRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const input = await req.json<UpdateUser>();
  const user: User = { id, ...input };
  return VeskResponse.json<User>(user).setStatus(200);
}

/** @public */
export async function GET() {
  return VeskResponse.json<User[]>([]);
}
```

### JSDoc annotations

Put JSDoc directly above the exported handler.

| Annotation | Effect |
| --- | --- |
| `@summary <text>` | Sets the operation summary shown in Swagger UI. |
| `@description <text>` | Sets the operation description. |
| `@tag <group[/subgroup]>` | Places the operation in a Swagger UI group; `/` creates a nested-style label. |
| `@group <text>` | Alias for `@tag`. |
| `@subgroup <text>` | Adds a subgroup to the directory tag or to `@tag`/`@group`. |
| `@security <scheme> [scopes...]` | Marks the handler as protected by a named scheme such as `bearerAuth`, `apiKey`, or `sessionCookie`. |
| `@security none` | Explicitly marks the handler public. |
| `@public` | Short form for a public operation; emits `security: []`. |
| `@status <code>` | Overrides the documented success status, for example `@status 202`. |
| `@middleware <text>` | Records middleware context used by the analyzer. |

A plain cookie or header read does not by itself mark a route protected. Vesk
infers auth from explicit security tags, authenticated/guarded user locals, and
middleware scoped to that route.

### Grouping in Swagger UI

Swagger UI groups operations by OpenAPI tag. Vesk assigns tags as follows:

- By default, each operation is tagged from its `app/api` directory chain.
  `app/api/admin/users/route.ts` becomes `Admin / Users`; a root
  `app/api/route.ts` becomes `API`.
- Dynamic folders such as `[id]` and catch-all folders are ignored, so
  `app/api/users/[id]/route.ts` is tagged `Users`, not `Users / Id`.
- `@tag` or `@group` overrides the directory-derived tag. Use `/` in the tag
  text for nested labels, for example `@tag Accounts / Profiles`.
- `@subgroup` appends to the current tag. `@tag Accounts` with
  `@subgroup Lookup` appears under `Accounts / Lookup`; with no `@tag`, it
  appends to the directory-derived tag.
- Repeated `@tag`/`@group` lines build one nested path. They are not separate
  independent tags.

These are OpenAPI tag names rendered as nested-style Swagger UI section labels;
Swagger UI itself displays a flat list of tag sections.

### Schemas, parameters, and statuses

- `await req.json<T>()` produces the JSON request body schema. If the type
  cannot be resolved, the IR records a diagnostic telling you to add the type
  argument.
- `await req.formDataAs<T>()` produces a form request body. A form with no
  `File` field is documented as `application/x-www-form-urlencoded`; a form with
  a `File` or `Blob` field becomes `multipart/form-data` with binary file parts
  and `encoding` metadata. `await parseForm<T>(req, options)` and `toRecord<T>()`
  from `@vesk/plugin-multipart` are always documented as `multipart/form-data`,
  matching the parser's boundary requirement. `req.file('avatar')` documents one
  binary field; `req.files('photos', { maxFiles: 3 })` documents an array of binary
  files with `maxItems: 3`. `required: false` on `files()` removes the field from
  the generated `required` list. A dynamic field name produces a multipart object
  with binary `additionalProperties`, and uploads are inferred for any
  request-like receiver, not only `req` / `request`.
- `req.queryAs<T>()`, `req.headersAs<T>()`, `req.cookiesAs<T>()`, and
  `req.paramsAs<T>()` produce parameter schemas. Optional properties become
  non-required parameters. Raw `req.query.foo`, `req.headers.get(...)`, and
  cookie access are still analyzed.
- Form fields must be flat primitives, enums, arrays of those, or binary files.
  Nested object fields are flagged with a `VESK-DOCS-004` warning because native
  form encoding cannot represent them as ordinary fields.
- `VeskResponse.json<T>(value)` produces typed response schemas. Local
  interfaces, aliases, and inferred object shapes become reusable
  `components.schemas` entries.
- `[id]` folders become path parameters and `[...path]` folders become catch-all
  parameters. `req.paramsAs<T>()` can refine a generated path parameter.
- Typed-source certainty is preserved in the project IR provenance. An explicit
  type argument is `explicit`; a call assigned to an annotated variable, such as
  `const query: SearchQuery = req.queryAs()`, is `resolved`; raw
  query/header/cookie reads are `inferred`; and an unresolvable request-body
  schema is `unknown`. An `as` cast on the call is also `explicit`. Typed parameter
  calls with no resolvable type are skipped instead of emitting an `unknown` parameter. This
  applies to `formDataAs<T>()`, `parseForm<T>()`, and `queryAs<T>()` /
  `headersAs<T>()` / `cookiesAs<T>()` / `paramsAs<T>()`.
- Statuses are inferred from `VeskResponse` status arguments, `.setStatus()`,
  `.status()`, JSDoc `@status`, `notFound()` → 404, `permanentRedirect()` → 308,
  `Response.redirect` → 302, and `VeskResponse.redirect` → 307. Ordinary
  successful returns default to 200.

```ts
import { parseForm } from '@vesk/plugin-multipart';
import { VeskRequest, VeskResponse } from '@vesk/runtime/server';

interface LoginForm {
  username: string;
  password: string;
  remember?: boolean;
}

interface UploadForm {
  title: string;
  avatar: File;
  tags?: string[];
}

interface SearchQuery {
  page?: number;
  sort?: 'asc' | 'desc';
}

export async function POST(req: VeskRequest) {
  const form = await req.formDataAs<LoginForm>();
  return VeskResponse.json({ ok: form.username });
}

export async function PUT(req: VeskRequest) {
  const upload = await parseForm<UploadForm>(req, { maxFileSize: 1024 });
  if (upload instanceof Response) return upload;
  return VeskResponse.json({ ok: upload.title });
}

export async function GET(req: VeskRequest) {
  const query = req.queryAs<SearchQuery>();
  return VeskResponse.json({ page: query.page ?? 1 });
}
```

### Typed-source provenance

The analyzer records where each inferred schema or parameter came from. A type
argument is an explicit source; an `as` cast on the call is also explicit; a
typed variable annotation is a resolved source:

```ts
interface SearchQuery {
  page?: number;
}

export async function GET(req: VeskRequest) {
  const explicit = req.queryAs<SearchQuery>();
  const casted = req.queryAs() as SearchQuery;
  const resolved: SearchQuery = req.queryAs();
  return VeskResponse.json({ explicit, casted, resolved });
}
```

All three calls produce the same parameter schema. Their project IR provenance
certainties are `explicit`, `explicit`, and `resolved`, respectively. This helps
`vesk inspect` explain whether a type was written at the call site or recovered
from the surrounding declaration.

## Authentication in Swagger UI

Configure security schemes, global requirements, and browser credentials under
`docs`:

```ts
export default defineConfig({
  docs: {
    securitySchemes: {
      sessionCookie: { type: 'apiKey', in: 'cookie', name: 'session' },
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
    security: [{ sessionCookie: [] }],
    auth: {
      credentials: 'same-origin',
      persistAuthorization: true,
      loginPath: '/login',
      session: { source: 'cookie', key: 'session', scheme: 'sessionCookie' },
    },
  },
});
```

Supported fields:

- `securitySchemes`: `apiKey` (`header`, `query`, or `cookie`) or `http`
  (`bearer` or `basic`).
- `security`: global OpenAPI security requirements.
- `auth.credentials`: `omit`, `same-origin`, or `include`; forwarded to
  `fetch` as `request.credentials` for Try it out.
- `auth.persistAuthorization`: defaults to `true`.
- `auth.loginPath`: adds a login hint to the generated spec description.
- `auth.session`: reads a token from `cookie`, `localStorage`, or
  `sessionStorage` and applies it to requests. Optional `scheme`, `header`, and
  `prefix` override the generated security scheme and header value.

Use `@security <scheme>` for per-operation requirements and `@public` or
`@security none` to emit `security: []` for a public operation.

## Inspecting the analysis

```sh
vesk inspect
vesk inspect routes
vesk inspect operations --json
vesk inspect users
```

Queries match paths, operation IDs, handlers, tags, parameters, response
statuses, schemas, diagnostics, and dependencies. `formatInspection` renders
plain text or JSON for terminal and programmatic use.

## Programmatic API

```ts
import {
  analyzeProject,
  formatInspection,
  generateDocsHtml,
  generateOpenApiJson,
  generateOpenApiYaml,
  inspect,
  writeIntelligenceArtifacts,
} from '@vesk/docs';

const projectRoot = process.cwd();
const intelligence = analyzeProject({ projectRoot });

const specJson = generateOpenApiJson(intelligence, { title: 'My API' });
const specYaml = generateOpenApiYaml(intelligence, { title: 'My API' });
const html = generateDocsHtml(intelligence, {
  docsPath: '/docs',
  openApiJsonPath: '/openapi.json',
  openApiYamlPath: '/openapi.yaml',
});

console.log(formatInspection(inspect(intelligence), false));
```

`writeIntelligenceArtifacts({ intelligence, config, outDir, projectRoot,
environment })` writes the project IR, OpenAPI files, Swagger UI HTML, and
local Swagger assets into `.vesk/static/public`. It is the same path used by
the CLI and adapter.

The package also exports IR types and lower-level helpers such as
`analyzeApiRoute`, `createIntelligenceProgram`, `SchemaRegistry`,
`resolveDocsConfig`, `buildIntelligenceArtifacts`, `intelligenceRoutePaths`,
and cache utilities.

## Development

```sh
npm install
npx tsx packages/cli/src/build-packages.ts
npx tsx packages/docs/src/intelligence.test.ts
npm run typecheck
```

## License

MIT
