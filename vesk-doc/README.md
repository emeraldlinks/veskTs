# vesk-doc

Created with [create-vesk](https://www.npmjs.com/package/create-vesk) — a new [Vesk](https://vesk.dev) project.

## Getting started

```bash
npm install
npm run dev
```

## Scripts

- `npm run dev` — dev server with HMR at http://localhost:3000
- `npm run build` — production build (SSG + SSR) into `.vesk/`
- `npm run start` — run the production server
- `npm run typecheck` — typecheck `app/` and `src/`

## Typed request helpers

Generated API route wrappers install a typed view on the platform `Request`
before CSRF checks, hooks, body reads, and handlers. Route handlers should
annotate the request as `VeskRequest` from `@vesk/runtime/server`; the typed
methods are available on that type, and the wrapper performs the runtime
installation.

| Method | Default type | Runtime source |
| --- | --- | --- |
| `formDataAs<T>()` | `FormDataRecord` | Parsed `application/x-www-form-urlencoded` or `multipart/form-data` fields; repeated names collect into arrays. |
| `file(name, options?)` | `VeskFile \| Response` | Exactly one upload for a field; returning the `Response` preserves 400/413/415 rejections. |
| `files(name?, options?)` | `VeskFile[] \| Response` | All uploads for a field, or every upload when no name is passed. |
| `queryAs<T>()` | `Partial<Record<string, string>>` | Flattened search params. |
| `headersAs<T>()` | `Record<string, string \| undefined>` | Headers as a plain object. |
| `cookiesAs<T>()` | `Record<string, string \| undefined>` | Parsed, percent-decoded cookie values. |
| `paramsAs<T>()` | `Record<string, string>` | Matched dynamic or catch-all route segments. |

`file()`/`files()` return `VeskFile` objects with `field`, `name`, `size`, `type`,
`bytes()`, `arrayBuffer()`, and `text()`. Limits are checked after parsing;
`@vesk/plugin-multipart` enforces the same limits while streaming for larger
uploads.

These helpers are casts, not validators. The installed request also exposes
`query`, `params`, and `cookies` directly. `params` is cloned from caller-owned
objects, while `query` and cookies are parsed once per request.

```ts
import { VeskRequest } from '@vesk/runtime/server';

interface NoteInput {
  title: string;
  body: string;
}

interface NoteQuery {
  page?: number;
}

export async function POST(request: VeskRequest) {
  const input = await request.formDataAs<NoteInput>();
  const page = request.queryAs<NoteQuery>().page ?? 1;
  return Response.json({ input, page });
}
```

For custom hosts that invoke route functions without Vesk's generated wrapper,
install the surface explicitly:

```ts
import { installTypedRequestHelpers } from '@vesk/runtime/server';

const request = installTypedRequestHelpers(platformRequest, { id: '42' });
const id = request.paramsAs<{ id: string }>().id;
const query = request.queryAs<{ page?: string }>();
```

`installTypedRequestHelpers<T extends Request>(request, params?, maxBodyBytes?)`
returns `T & RequestWithTypedHelpers`. It is idempotent through a private
`Symbol` and does not replace helpers already present on `VeskRequest` or
adapter request objects. The default cap is `DEFAULT_MAX_BODY_BYTES` (1 MiB).

Installing clones the body once. The original `request.body` stream remains
available to streaming consumers such as `@vesk/plugin-multipart`; `json()`,
`text()`, `formData()`, and `formDataAs()` read cached clone bytes.
`formData()` parses urlencoded and multipart bodies and throws `TypeError` for
other content types. Bare platform `Request`s prepared by the installer reject
over-limit buffered bodies with `PayloadTooLargeError` (`status = 413`). Adapter
request shims enforce the same cap with a 413 `bodyTooLarge` `Error`, and
generated API wrappers check a declared `content-length` before hooks or
handlers run.

### Docs-site type inference

`@vesk/docs` records typed-source provenance in the project IR. An explicit
type argument is `explicit`; a typed variable annotation such as
`const query: SearchQuery = req.queryAs()` is `resolved`; raw query, header,
and cookie reads are `inferred`; and an unresolvable request-body schema is
`unknown`. An `as` cast on the call is also `explicit`, and typed parameter calls
with no resolvable type are skipped. Form fields must be flat primitives, enums,
arrays of those, or binary files; nested objects emit a `VESK-DOCS-004` warning.
`req.file('avatar')` is documented as a single binary multipart field, while
`req.files('photos', { maxFiles: 3 })` becomes a binary array with `maxItems: 3`
and Swagger `encoding` metadata. `required: false` makes the field optional;
dynamic field names become binary `additionalProperties`.

## Project structure

```
app/
  layout.vsk           # root layout (nav + {props.children})
  page.vsk             # / — tracked counter
  about/page.vsk       # /about
  blog/page.vsk        # /blog
  blog/[slug]/page.vsk # /blog/:slug (dynamic)
  posts/page.vsk       # /posts — useFetch + tracked cell
  statements/page.vsk  # /statements — every JS construct
  not-found.vsk        # custom 404
  error.vsk            # custom error page
  middleware.ts        # request middleware (onion model)
  api/posts/route.ts   # /api/posts
  api/hello/route.ts   # /api/hello
src/global.css        # tailwind entry
public/               # static assets
vesk.config.ts        # framework config
```
