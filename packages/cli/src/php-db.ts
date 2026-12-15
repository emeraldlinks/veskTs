import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export interface PhpDatabaseResult {
  driver: string;
  databaseUrl: string;
}

export function resolveSlintormConfigPath(projectDir: string): string | null {
  const jsConfigPath = resolve(projectDir, 'slintorm.config.js');
  const tsConfigPath = resolve(projectDir, 'slintorm.config.ts');
  if (existsSync(jsConfigPath)) return jsConfigPath;
  if (existsSync(tsConfigPath)) return tsConfigPath;
  return null;
}

export async function preparePhpDatabase(projectDir: string, deployOutDir: string): Promise<PhpDatabaseResult | null> {
  const configPath = resolveSlintormConfigPath(projectDir);
  if (!configPath) return null;

  const projectRequire = createRequire(resolve(projectDir, 'package.json'));
  let slintormEntry: string;
  try {
    slintormEntry = projectRequire.resolve('slintorm');
  } catch {
    return null;
  }

  const slintorm = await import(pathToFileURL(slintormEntry).href) as {
    default: new (config?: Record<string, unknown>) => {
      migrate(): Promise<void>;
      execRaw(sql: string, params?: unknown[]): Promise<unknown>;
    };
  };
  const configModule = await import(pathToFileURL(configPath).href + `?t=${Date.now()}`) as {
    default?: Record<string, unknown>;
  };
  const config = configModule.default || {};

  const driver = String(config.driver || 'sqlite');
  let databaseUrl = String(config.databaseUrl || process.env.DATABASE_URL || 'storage/database.sqlite');

  if (driver === 'sqlite') {
    const storageDir = resolve(deployOutDir, 'storage');
    mkdirSync(storageDir, { recursive: true });

    let path = databaseUrl;
    if (path.startsWith('sqlite:')) path = path.slice('sqlite:'.length);
    if (path.startsWith('///')) path = path.slice(2);
    else if (path.startsWith('//')) path = path.slice(2);

    databaseUrl = path === ':memory:' || isAbsolute(path)
      ? path
      : resolve(deployOutDir, path);
  }

  const srcDir = resolve(projectDir, String(config.dir || 'src'));
  const generatedJson = resolve(srcDir, 'schema', 'generated.json');
  let schema: Record<string, unknown> | undefined;
  const loadSchema = (file: string): Record<string, unknown> | undefined => {
    if (!existsSync(file)) return undefined;
    const candidate = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
    return Object.keys(candidate).length > 0 ? candidate : undefined;
  };

  schema = loadSchema(generatedJson);
  if (!schema) {
    const migrationsDir = resolve(srcDir, 'schema', 'migrations', '_schema_snapshots');
    if (existsSync(migrationsDir)) {
      const { readdirSync } = await import('node:fs');
      const batches = readdirSync(migrationsDir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
      for (const batch of batches) {
        schema = loadSchema(resolve(migrationsDir, batch, 'generated.json'));
        if (schema) break;
      }
    }
  }

  const orm = new slintorm.default({
    ...config,
    driver,
    databaseUrl,
    dir: srcDir,
    ...(schema ? { schema } : {}),
  });
  await orm.migrate();

  if (schema) {
    const migratorEntry = resolve(dirname(slintormEntry), 'migrator.js');
    if (existsSync(migratorEntry)) {
      const migratorModule = await import(pathToFileURL(migratorEntry).href) as {
        Migrator: new (exec: (sql: string, params?: unknown[]) => Promise<unknown>, driver: string) => {
          ensureTable(table: string, fields: Record<string, unknown>, relations: unknown[], options?: Record<string, unknown>): Promise<void>;
        };
      };
      const migrator = new migratorModule.Migrator(
        (sql: string, params: unknown[] = []) => orm.execRaw(sql, params),
        driver,
      );
      for (const [modelName, modelDefRaw] of Object.entries(schema)) {
        const modelDef = modelDefRaw as {
          table?: string;
          fields?: Record<string, unknown>;
          relations?: unknown[];
        };
        await migrator.ensureTable(modelDef.table || modelName, modelDef.fields || {}, modelDef.relations || [], { safe: true });
      }
    } else {
      await orm.migrate();
    }
  } else {
    await orm.migrate();
  }

  return { driver, databaseUrl };
}
