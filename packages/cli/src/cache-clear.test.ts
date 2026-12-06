import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { clearVeskCaches, wantsForce } from './cache-clear';

let passed = 0;
let failed = 0;
function assert(cond: boolean, msg: string): void {
  if (cond) { passed++; console.log(`  ✓ ${msg}`); }
  else { failed++; console.log(`  ✗ ${msg}`); }
}
function eq(actual: unknown, expected: unknown, msg: string): void {
  assert(JSON.stringify(actual) === JSON.stringify(expected), `${msg}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

function write(file: string): void {
  mkdirSync(join(file, '..'), { recursive: true });
  writeFileSync(file, 'x');
}

const root = mkdtempSync(join(tmpdir(), 'vesk-cache-clear-'));
const projectDir = join(root, 'project');
const outDir = join(projectDir, '.vesk');

console.log('\n=== --force cache clearing ===\n');

write(join(projectDir, 'node_modules', '.vesk', 'dev-cache', 'client-bundle.json'));
write(join(projectDir, '.vesk', 'api-modules', 'route.js'));
write(join(projectDir, '.vesk', 'intelligence', 'analysis.json'));
write(join(projectDir, '.vesk', 'dev', 'static', 'client.js'));
write(join(projectDir, '.vesk', 'plugins.json'));
write(join(projectDir, '.vesk', 'agentic', 'keys', 'provider.key'));
write(join(projectDir, '.vesk', 'static', 'old.js'));
write(join(projectDir, '.vesk', 'server', 'functions', 'page.js'));
write(join(projectDir, '.vesk', 'prerendered', 'index.html'));
write(join(projectDir, '.vesk', 'config.json'));
write(join(projectDir, 'src', 'keep.txt'));
write(join(projectDir, '.cache', 'intel', 'analysis.json'));

const devCleared = clearVeskCaches({ projectDir, outDir });
assert(devCleared.includes(join('node_modules', '.vesk', 'dev-cache')), 'dev bundle cache is listed as cleared');
assert(devCleared.includes(join('.vesk', 'api-modules')), 'dev API module cache is cleared');
assert(devCleared.includes(join('.vesk', 'intelligence')), 'default intelligence cache is cleared');
assert(devCleared.includes(join('.vesk', 'dev')), 'adapter dev output is cleared');
assert(!existsSync(join(projectDir, 'node_modules', '.vesk', 'dev-cache')), 'dev bundle cache is gone');
assert(!existsSync(join(projectDir, '.vesk', 'api-modules')), 'dev API module cache is gone');
assert(!existsSync(join(projectDir, '.vesk', 'intelligence')), 'default intelligence cache is gone');
assert(!existsSync(join(projectDir, '.vesk', 'dev')), 'adapter dev output is gone');
assert(existsSync(join(projectDir, '.vesk', 'plugins.json')), 'plugin activation state is preserved');
assert(existsSync(join(projectDir, '.vesk', 'agentic', 'keys', 'provider.key')), 'agentic provider keys are preserved');
assert(existsSync(join(projectDir, 'src', 'keep.txt')), 'user files are preserved');

assert(existsSync(join(projectDir, '.vesk', 'static', 'old.js')), 'dev force leaves build output alone');
assert(existsSync(join(projectDir, '.vesk', 'server', 'functions', 'page.js')), 'dev force leaves server output alone');
assert(existsSync(join(projectDir, '.vesk', 'config.json')), 'dev force leaves built config.json alone');

const buildCleared = clearVeskCaches({ projectDir, outDir, includeBuildOutput: true });
assert(buildCleared.includes(join('.vesk', 'static')), 'build force clears static output');
assert(buildCleared.includes(join('.vesk', 'server')), 'build force clears server output');
assert(buildCleared.includes(join('.vesk', 'prerendered')), 'build force clears prerendered output');
assert(buildCleared.includes(join('.vesk', 'config.json')), 'build force clears generated config.json');
assert(!existsSync(join(projectDir, '.vesk', 'static')), 'static output is gone');
assert(!existsSync(join(projectDir, '.vesk', 'server')), 'server output is gone');
assert(!existsSync(join(projectDir, '.vesk', 'prerendered')), 'prerendered output is gone');
assert(!existsSync(join(projectDir, '.vesk', 'config.json')), 'generated config.json is gone');
assert(existsSync(join(projectDir, '.vesk', 'plugins.json')), 'build force still preserves plugin state');
assert(existsSync(join(projectDir, '.vesk', 'agentic', 'keys', 'provider.key')), 'build force still preserves agentic keys');

const custom = clearVeskCaches({ projectDir, outDir, intelligenceCacheDir: '.cache/intel' });
assert(custom.includes(join('.cache', 'intel')), 'configured intelligence cache dir is cleared');
assert(!existsSync(join(projectDir, '.cache', 'intel')), 'configured intelligence cache dir is gone');

const again = clearVeskCaches({ projectDir, outDir, includeBuildOutput: true });
eq(again, [], 'a second force on a clean project clears nothing');

eq(
  [wantsForce(['dev']), wantsForce(['dev', '--force']), wantsForce(['build'], { npm_config_force: 'true' }), wantsForce(['build'], { npm_config_force: '1' }), wantsForce(['build'], { npm_config_force: 'false' })],
  [false, true, true, true, false],
  'force is read from argv or npm_config_force',
);

rmSync(root, { recursive: true, force: true });

console.log(`\n${passed} passed, ${failed} failed\n`);
if (failed > 0) process.exit(1);
