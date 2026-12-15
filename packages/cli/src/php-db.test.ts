import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveSlintormConfigPath } from './php-db.js';

const root = mkdtempSync(join(tmpdir(), 'vesk-slintorm-config-'));
try {
  writeFileSync(join(root, 'slintorm.config.ts'), 'export default {}');
  assert.equal(resolveSlintormConfigPath(root), join(root, 'slintorm.config.ts'));
  writeFileSync(join(root, 'slintorm.config.js'), 'export default {}');
  assert.equal(resolveSlintormConfigPath(root), join(root, 'slintorm.config.js'));
  console.log('slintorm.config discovery: ok');
} finally {
  rmSync(root, { recursive: true, force: true });
}
