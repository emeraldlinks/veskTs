import { createRequire } from 'node:module';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export interface PhpDatabaseResult {
  driver: string;
  databaseUrl: string;
}

export async function preparePhpDatabase(projectDir: string, deployOutDir: string): Promise<PhpDatabaseResult | null> {
  const configPath = resolve(projectDir, 'slintorm.config.js');
  if (!existsSync(configPath)) return null;

  const projectRequire = createRequire(resolve(projectDir, 'package.json'));
  let slintormEntry: string;
  try {
    slintormEntry = projectRequire.resolve('slintorm');
  } catch {
    return null;
  }

  const slintorm = await import(pathToFileURL(slintormEntry).href) as {
    default: new (config?: Record<string, unknown>) => { migrate(): Promise<void> };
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

  const orm = new slintorm.default({
    ...config,
    driver,
    databaseUrl,
    dir: String(config.dir || resolve(projectDir, 'src')),
  });
  await orm.migrate();

  return { driver, databaseUrl };
}
