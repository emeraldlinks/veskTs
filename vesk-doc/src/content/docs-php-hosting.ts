import type { DocPage } from "./docs";

export const pages: DocPage[] = [
  {
    slug: "php-hosting",
    title: "PHP Shared Hosting",
    description:
      "Deploy Vesk with the native PHP target: build dist-php/, upload it to cPanel or Nginx, and run routes, SSR and SlintORM without Node at request time.",
    group: "Runtime",
    blocks: [
      {
        kind: "p",
        text: "Vesk can compile an application to native PHP instead of a Node server. The PHP target emits renderable pages, API routes, middleware and SlintORM queries into `dist-php/`; the host only needs PHP 8.2+ and PDO. Node is used at build time and for schema generation, never to answer requests.",
      },
      {
        kind: "note",
        tone: "warn",
        text: "`--target php` is a runtime target, not a `--platform` artifact. Keep `deployment.target: 'php'` in `vesk.config.ts`, or pass `--target php` on build/deploy/start.",
      },
      { kind: "h2", text: "Start from the shared template" },
      {
        kind: "code",
        filename: "terminal",
        code: `npx create-vesk@latest my-app --template shared-php
cd my-app
npm install
npm run db:generate
npm run build:php
npm run start:php`,
      },
      {
        kind: "p",
        text: "`shared-php` scaffolds a SQLite-backed app with SlintORM, a users API route, Tailwind, PHP deployment config and helper scripts. The starter template remains the default for Node hosting.",
      },
      { kind: "h2", text: "Configure the target" },
      {
        kind: "code",
        filename: "vesk.config.ts",
        code: `import { defineConfig, preset } from '@vesk/compiler'
import tailwindcss from '@vesk/plugin-tailwind'
import { slintormPhp } from 'slintorm-php'

export default defineConfig({
  appDir: './app',
  outDir: '.vesk',
  publicDir: './public',
  security: preset('production', { trustProxy: true }),
  logs: true,
  deployment: {
    target: 'php',
    output: 'dist-php',
    php: { minimumVersion: '8.2' },
  },
  plugins: [
    tailwindcss({ entry: 'app/global.css', appDir: 'app' }),
    slintormPhp(),
  ],
})`,
      },
      {
        kind: "p",
        text: "The build writes `dist-php/index.php`, the `.htaccess` rewrite, compiled SSR modules, API dispatchers, the generated SlintORM schema and a self-contained PHP runtime. Upload the contents of `dist-php/` to the document root.",
      },
      { kind: "h2", text: "Build and deploy" },
      {
        kind: "code",
        filename: "package.json",
        code: `{
  "scripts": {
    "db:generate": "slintorm generate",
    "db:migrate": "slintorm migrate",
    "db:setup": "npm run db:generate && npm run db:migrate",
    "build:php": "npm run db:generate && vesk build --target php && node scripts/php-db.mjs",
    "start:php": "vesk start --target php",
    "deploy:php": "npm run build:php && vesk deploy --target php --zip --skip-build"
  }
}`,
      },
      {
        kind: "list",
        items: [
          "cPanel: upload the contents of `dist-php/` into `public_html/`, or point the domain document root at `dist-php/`.",
          "Apache: keep the generated `.htaccess`; it routes missing files to `index.php`.",
          "Nginx: use `try_files $uri $uri/ /index.php?$query_string;`, add `location ~* \\.(sqlite|sqlite3|db)$ { deny all; }`, and execute PHP through php-fpm.",
          "SQLite: the template stores `storage/database.sqlite`; the generated `.htaccess` denies `*.sqlite`/`*.db` downloads, and Nginx needs an equivalent deny rule. The storage directory must be writable by PHP.",
          "`npm run deploy:php` runs the build, then packages the existing output as `vesk-php-deploy.zip`; `--skip-build` avoids compiling twice.",
        ],
      },
      { kind: "h2", text: "Database configuration" },
      {
        kind: "p",
        text: "Configure the PHP runtime with `DATABASE_URL`; `DB_DRIVER` is optional and only needed when the URL scheme is ambiguous. The plugin emits a SQLite `DATABASE_URL` only when no database URL/path is set and `DB_DRIVER` is unset or SQLite; an optional `dist-php/.env` or host-panel value wins. Legacy `VESK_*` and `SLINTORM_*` names remain accepted as deprecated aliases.",
      },
      {
        kind: "table",
        head: ["Backend", "Required configuration"],
        rows: [
          ["SQLite", "`DATABASE_URL=sqlite:storage/database.sqlite` (relative to `dist-php/`) or `DATABASE_URL=sqlite:/var/lib/app/database.sqlite`; `DB_DRIVER=sqlite` is optional. Legacy: `VESK_SQLITE_PATH`, `SLINTORM_SQLITE_PATH`, `VESK_DB_DSN=sqlite:...`."],
          ["PostgreSQL", "`DATABASE_URL=postgres://user:pass@host:5432/app`; `DB_DRIVER=postgres` is optional. Legacy: `VESK_DB_DSN`, `VESK_DB_USER` / `VESK_DB_PASS`, `VESK_PG_*`."],
          ["MySQL / MariaDB", "`DATABASE_URL=mysql://user:pass@host:3306/app`; `DB_DRIVER=mysql` is optional. Legacy: `VESK_DB_DSN`, `VESK_DB_USER` / `VESK_DB_PASS`."],
          ["MongoDB", "`DATABASE_URL=mongodb://host:27017/app` or legacy `VESK_MONGO_URI` / `VESK_MONGO_DB`; requires the `ext-mongodb` PHP extension."],
          ["PostgREST", "`DATABASE_URL=https://project.supabase.co/rest/v1` or legacy `VESK_POSTGREST_URL`; add `VESK_POSTGREST_KEY` and optional `VESK_POSTGREST_SCHEMA`."],
        ],
      },
      {
        kind: "note",
        tone: "warn",
        text: "`build:php` recreates `dist-php/storage/database.sqlite`. Live SQLite data must use an absolute `DATABASE_URL` outside `dist-php/`, or be backed up and restored on each deploy. MySQL/PostgreSQL avoid this replacement problem. Never place the database inside `public/`.",
      },
      {
        kind: "note",
        tone: "info",
        text: "`VESK_PG_*` variables are legacy fallbacks. New projects should use a single `DATABASE_URL`; `VESK_DB_USER` / `VESK_DB_PASS` still override URL credentials when set.",
      },
      { kind: "h2", text: "Models and API routes" },
      {
        kind: "p",
        text: "Write models as annotated TypeScript interfaces, then call `npx slintorm generate` after changing them. The generator reads `defineModel()` calls from your source, so keep one registration per model.",
      },
      {
        kind: "code",
        filename: "src/models.ts",
        code: `export interface User {
  // @auto
  id?: number;
  // @length:120;not null
  name: string;
  // @unique;nullable;length:180
  email?: string;
}`,
      },
      {
        kind: "code",
        filename: "src/register.ts",
        code: `import ORMManager from 'slintorm';
import { User } from './models';

export function registerModels(orm: ORMManager) {
  return orm.defineModel<User>('users', 'User');
}`,
      },
      {
        kind: "code",
        filename: "app/api/users/route.ts",
        code: `import type { VeskRequest } from '@vesk/types';
import { VeskResponse } from '@vesk/runtime/server';
import ORMManager from 'slintorm';
import type { User } from '../../../src/models';

interface Models {
  [name: string]: object;
  User: User;
}

export async function GET() {
  const orm = new ORMManager<Models>();
  return VeskResponse.json(await orm.DB.User.getAll());
}

export async function POST(req: VeskRequest) {
  const input = await req.json<{ name?: string; email?: string }>();
  if (!input?.name?.trim()) {
    return VeskResponse.json({ error: 'name is required' }, { status: 400 });
  }
  const orm = new ORMManager<Models>();
  const user = await orm.DB.User.insert({
    name: input.name.trim(),
    email: input.email?.trim() || undefined,
  });
  return VeskResponse.json(user, { status: 201 });
}`,
      },
      {
        kind: "note",
        tone: "warn",
        text: "Do not import `node:fs`, `node:path`, `process` or other Node built-ins into pages, layouts, middleware or routes that run on PHP. Use the Web APIs and Vesk server helpers instead.",
      },
      { kind: "h2", text: "Request-time behaviour" },
      {
        kind: "list",
        items: [
          "`vesk start --target php` runs the generated app with PHP's built-in server for local verification.",
          "SSR pages, route params, layouts, middleware, not-found/error boundaries and server actions compile to PHP.",
          "Event handler attributes and `{#client}` blocks stay client-side; `{#server}` blocks are server-rendered.",
          "API routes run through PHP; SlintORM's generated schema is bundled so no Node schema loader is used.",
          "Keep secrets in host environment variables. Never commit `.env` files or connection strings with inline credentials.",
        ],
      },
      { kind: "h2", text: "Requirements" },
      {
        kind: "list",
        items: [
          "PHP 8.2 or newer.",
          "Database extension: `pdo_sqlite`, `pdo_mysql`, or `pgsql`. `curl` is needed for `fetch`-based routes; `mbstring` is recommended.",
          "Writable storage for SQLite and application caches.",
          "Apache with `mod_rewrite`, or Nginx with a front-controller `try_files` rule.",
        ],
      },
    ],
  },
];
