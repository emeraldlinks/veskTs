/**
 * Lazy intelligence/docs gating.
 *
 * The docs analyzer builds a full TypeScript program over the project, which is
 * minutes on a large app. It must only run when a docs/OpenAPI URL is actually
 * requested, and disabled/custom config must be honored.
 */
import type { VeskConfig } from '@vesk/compiler/src/types';
import { intelligenceEnabled, intelligenceUrlRequested, resolveDevIntelligencePaths } from './dev-intelligence';

let passed = 0;
let failed = 0;
function assert(cond: boolean, msg: string): void {
  if (cond) { passed++; console.log(`  ✓ ${msg}`); }
  else { failed++; console.log(`  ✗ ${msg}`); }
}
function eq(actual: unknown, expected: unknown, msg: string): void {
  assert(JSON.stringify(actual) === JSON.stringify(expected), `${msg}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

function config(value: VeskConfig): VeskConfig {
  return value;
}

console.log('\n=== Lazy intelligence gating ===\n');

eq(resolveDevIntelligencePaths(config({})), { docsPath: '/docs', openApiJsonPath: '/openapi.json', openApiYamlPath: '/openapi.yaml' }, 'defaults match docs package defaults');
assert(intelligenceUrlRequested(config({}), '/docs'), 'docs path triggers analysis');
assert(intelligenceUrlRequested(config({}), '/docs/guides/getting-started'), 'docs asset path triggers analysis');
assert(intelligenceUrlRequested(config({}), '/openapi.json'), 'openapi json triggers analysis');
assert(intelligenceUrlRequested(config({}), '/openapi.yaml'), 'openapi yaml triggers analysis');
assert(!intelligenceUrlRequested(config({}), '/'), 'home page does not trigger analysis');
assert(!intelligenceUrlRequested(config({}), '/dashboard/docs'), 'unrelated nested docs segment does not trigger analysis');

const custom = config({ docs: { path: '/api-docs', openapi: { jsonPath: '/schema.json', yamlPath: '/schema.yaml' } } });
eq(resolveDevIntelligencePaths(custom), { docsPath: '/api-docs', openApiJsonPath: '/schema.json', openApiYamlPath: '/schema.yaml' }, 'custom docs/openapi paths resolve');
assert(intelligenceUrlRequested(custom, '/api-docs'), 'custom docs path triggers analysis');
assert(intelligenceUrlRequested(custom, '/schema.json'), 'custom openapi json triggers analysis');
assert(!intelligenceUrlRequested(custom, '/docs'), 'default docs path no longer triggers with custom path');

const devOff = config({ docs: { dev: false } });
eq(resolveDevIntelligencePaths(devOff).docsPath, null, 'docs.dev=false disables the dev UI');
assert(intelligenceUrlRequested(devOff, '/openapi.json'), 'openapi still works when dev docs UI is off');
assert(!intelligenceUrlRequested(devOff, '/docs'), 'disabled docs path does not trigger');

const docsOff = config({ docs: false });
assert(!intelligenceEnabled(docsOff), 'docs:false disables intelligence');
eq(resolveDevIntelligencePaths(docsOff), { docsPath: null, openApiJsonPath: null, openApiYamlPath: null }, 'docs:false disables every path');
assert(!intelligenceUrlRequested(docsOff, '/openapi.json'), 'docs:false does not trigger for openapi');

const noOpenApi = config({ docs: { openapi: false } });
eq(resolveDevIntelligencePaths(noOpenApi).openApiJsonPath, null, 'openapi:false disables json');
eq(resolveDevIntelligencePaths(noOpenApi).openApiYamlPath, null, 'openapi:false disables yaml');

const intelligenceOff = config({ intelligence: { enabled: false } });
assert(!intelligenceEnabled(intelligenceOff), 'intelligence.enabled=false disables analysis');
assert(!intelligenceUrlRequested(intelligenceOff, '/docs'), 'disabled intelligence does not trigger');

console.log(`\n${passed} passed, ${failed} failed\n`);
if (failed > 0) process.exit(1);
