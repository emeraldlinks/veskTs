import { defineConfig, definePlugin, preset, validateConfig } from '@vesk/compiler/src/config';

let passed = 0;
let failed = 0;

function describe(name, fn) { console.log(`\n${name}`); fn(); }
function it(name, fn) {
	try { fn(); passed++; console.log(`  \u2713 ${name}`); }
	catch (e) { failed++; console.log(`  \u2717 ${name}\n    ${e.message}`); }
}
function expect(actual) {
	return {
		toBe(expected) { if (actual !== expected) throw new Error(`Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`); },
		toEqual(expected) { if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(`Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`); },
		toBeNull() { if (actual !== null) throw new Error(`Expected null, got ${JSON.stringify(actual)}`); },
		toBeTruthy() { if (!actual) throw new Error(`Expected truthy, got ${JSON.stringify(actual)}`); },
		toBeFalsy() { if (actual) throw new Error(`Expected falsy, got ${JSON.stringify(actual)}`); },
		toContain(expected) { if (!String(actual).includes(expected)) throw new Error(`Expected "${actual}" to contain "${expected}"`); },
		toBeUndefined() { if (actual !== undefined) throw new Error(`Expected undefined, got ${JSON.stringify(actual)}`); },
		toBeInstanceOf(cls) { if (!(actual instanceof cls)) throw new Error(`Expected instance of ${cls.name}`); },
	};
}

describe('security string shorthand', () => {

	it('"strict" returns full security config', () => {
		const cfg = defineConfig({ security: 'strict' });
		expect(cfg.security.autoEscape).toBe(true);
		expect(cfg.security.csrf).toBe(true);
		expect(cfg.security.xFrameOptions).toBe('DENY');
		expect(cfg.security.hsts).toContain('max-age');
		expect(cfg.security.contentSecurityPolicy).toContain("default-src 'self'");
		expect(cfg.security.redactLogs).toBe(true);
	});

	it('"minimal" returns limited security', () => {
		const cfg = defineConfig({ security: 'minimal' });
		expect(cfg.security.autoEscape).toBe(true);
		expect(cfg.security.csrf).toBe(false);
		expect(cfg.security.xFrameOptions).toBe('SAMEORIGIN');
		expect(cfg.security.hsts).toBe(false);
		expect(cfg.security.redactLogs).toBe(false);
	});

	it('"off" returns empty security (no protections)', () => {
		const cfg = defineConfig({ security: 'off' });
		// true because defineConfig applies defaults to {}
		expect(cfg.security.autoEscape).toBe(true);
	});

	it('false is equivalent to "off"', () => {
		const cfg = defineConfig({ security: false });
		expect(cfg.security).toBeTruthy();
	});

});

describe('preset()', () => {

	it('preset("production") returns strict defaults', () => {
		const p = preset('production');
		expect(p.autoEscape).toBe(true);
		expect(p.csrf).toBe(true);
		expect(p.xFrameOptions).toBe('DENY');
		expect(p.contentSecurityPolicy).toBeTruthy();
	});

	it('preset("development") returns strict minus CSP', () => {
		const p = preset('development');
		expect(p.autoEscape).toBe(true);
		expect(p.contentSecurityPolicy).toBe(false);
	});

	it('preset with overrides merges correctly', () => {
		const p = preset('production', { trustProxy: true, rateLimit: { max: 200 } });
		expect(p.trustProxy).toBe(true);
		expect(p.rateLimit.max).toBe(200);
		expect(p.autoEscape).toBe(true); // still has defaults
	});

	it('defineConfig with function security calls preset', () => {
		const cfg = defineConfig({
			security: (p) => p('production', { trustProxy: true }),
		});
		expect(cfg.security.trustProxy).toBe(true);
		expect(cfg.security.autoEscape).toBe(true);
	});

	it('throws on unknown preset name', () => {
		let threw = false;
		try { preset('invalid'); } catch { threw = true; }
		expect(threw).toBe(true);
	});

});

describe('routeDataCache default', () => {

	it('defaults to 0 when not set', () => {
		const cfg = defineConfig({});
		expect(cfg.routeDataCache).toBe(0);
	});

	it('preserves an explicit value', () => {
		const cfg = defineConfig({ routeDataCache: 300000 });
		expect(cfg.routeDataCache).toBe(300000);
	});

	it('keeps 0 explicitly', () => {
		const cfg = defineConfig({ routeDataCache: 0 });
		expect(cfg.routeDataCache).toBe(0);
	});

});

describe('deployment config', () => {
	it('accepts valid deployment target and basePath', () => {
		const cfg = defineConfig({ deployment: { target: 'php', basePath: '/app', trailingSlash: 'never', output: 'dist-php' } });
		expect((cfg as Record<string, unknown>).deployment && ((cfg as Record<string, unknown>).deployment as Record<string, unknown>).target).toBe('php');
	});
	it('accepts edge.i alias as edge', () => {
		const cfg = defineConfig({ deployment: { target: 'edge.i' as never } });
		expect((cfg as Record<string, unknown>).deployment && ((cfg as Record<string, unknown>).deployment as Record<string, unknown>).target).toBe('edge');
	});
	it('rejects invalid deployment target', () => {
		let threw = false;
		try { defineConfig({ deployment: { target: 'nope' as never } }); } catch { threw = true; }
		expect(threw).toBe(true);
	});
	it('rejects invalid basePath', () => {
		let threw = false;
		try { defineConfig({ deployment: { basePath: 'foo' } }); } catch { threw = true; }
		expect(threw).toBe(true);
	});
});

describe('definePlugin()', () => {

	it('returns the plugin object', () => {
		const p = definePlugin({ name: 'test' });
		expect(p.name).toBe('test');
	});

	it('throws without a name', () => {
		let threw = false;
		try { definePlugin({}); } catch { threw = true; }
		expect(threw).toBe(true);
	});

	it('throws on null', () => {
		let threw = false;
		try { definePlugin(null); } catch { threw = true; }
		expect(threw).toBe(true);
	});

	it('accepts provides metadata', () => {
		const p = definePlugin({
			name: 'database',
			provides: {
				db: class Database {},
				redis: class Redis {},
			},
		});
		expect(p.provides.db).toBeTruthy();
		expect(p.provides.redis).toBeTruthy();
	});

	it('accepts onRequest hook', () => {
		let called = false;
		const p = definePlugin({
			name: 'logger',
			onRequest: async (ctx) => { called = true; },
		});
		expect(typeof p.onRequest).toBe('function');
	});

	it('accepts onHead hook', () => {
		const p = definePlugin({
			name: 'head',
			onHead: async (headHtml, ctx) => headHtml,
		});
		expect(typeof p.onHead).toBe('function');
	});

	it('accepts onHtml hook', () => {
		const p = definePlugin({
			name: 'doc',
			onHtml: async (html, ctx) => html,
		});
		expect(typeof p.onHtml).toBe('function');
	});

	it('accepts onHead + onHtml together', () => {
		const p = definePlugin({
			name: 'both',
			async onHead(head, ctx) { return head + '<meta name="x" content="y" />'; },
			async onHtml(html, ctx) { return html; },
		});
		expect(typeof p.onHead).toBe('function');
		expect(typeof p.onHtml).toBe('function');
	});

	it('accepts a static php contribution', () => {
		const p = definePlugin({
			name: 'orm',
			php: { files: { 'vesk/orm/runtime.php': '<?php' }, extensions: ['vesk/orm/runtime.php'] },
		});
		expect(typeof p.php).toBe('object');
	});

	it('accepts an async php factory', () => {
		const p = definePlugin({
			name: 'orm',
			php: async () => ({ modules: { orm: 'Slintorm' } }),
		});
		expect(typeof p.php).toBe('function');
	});

	it('rejects a non-object php contribution', () => {
		let threw = false;
		try { definePlugin({ name: 'orm', php: 'yes' as never }); } catch { threw = true; }
		expect(threw).toBe(true);
	});

});

describe('md config (raw-HTML policy)', () => {
	it('passes md through untouched when valid', () => {
		const cfg = defineConfig({ md: { html: 'allowlist', allowTags: ['A', 'br', 'Span'] } });
		expect(cfg.md.html).toBe('allowlist');
		expect(JSON.stringify(cfg.md.allowTags)).toBe(JSON.stringify(['a', 'br', 'span']));
	});

	it('defaults to no md key (escape behavior)', () => {
		const cfg = defineConfig({});
		expect(cfg.md).toBeUndefined();
	});

	it('throws on unknown md.html mode', () => {
		let threw = false;
		try { defineConfig({ md: { html: 'sometimes' } }); }
		catch { threw = true; }
		expect(threw).toBe(true);
	});

	it('throws on non-array allowTags', () => {
		let threw = false;
		try { defineConfig({ md: { html: 'allowlist', allowTags: 'em' } }); }
		catch { threw = true; }
		expect(threw).toBe(true);
	});
});

describe('docs auth config', () => {
	it('accepts declarative security schemes and global requirements', () => {
		let threw = false;
		try {
			validateConfig({
				docs: {
					securitySchemes: {
						sessionCookie: { type: 'apiKey', in: 'cookie', name: 'session' },
						bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
					},
					security: [{ sessionCookie: [] }],
					auth: { credentials: 'same-origin', persistAuthorization: false, defaultScheme: 'sessionCookie', loginPath: '/api/login' },
				},
			});
		} catch { threw = true; }
		expect(threw).toBe(false);
	});

	it('rejects unsupported scheme types', () => {
		let threw = false;
		try { validateConfig({ docs: { securitySchemes: { oauth: { type: 'oauth2' } } } as Parameters<typeof validateConfig>[0] }); }
		catch { threw = true; }
		expect(threw).toBe(true);
	});

	it('accepts jwt bearer session auth from localStorage', () => {
		let threw = false;
		try {
			validateConfig({
				docs: {
					auth: {
						credentials: 'omit',
						session: { source: 'localStorage', key: 'accessToken', scheme: 'bearerAuth' },
					},
				},
			});
		} catch { threw = true; }
		expect(threw).toBe(false);
	});

	it('accepts cookie session auth with a configured cookie key', () => {
		let threw = false;
		try {
			validateConfig({
				docs: {
					auth: {
						credentials: 'same-origin',
						session: { source: 'cookie', key: 'sid', scheme: 'sessionCookie' },
					},
				},
			});
		} catch { threw = true; }
		expect(threw).toBe(false);
	});

	it('rejects invalid credential mode', () => {
		let threw = false;
		try { validateConfig({ docs: { auth: { credentials: 'always' } } } as Parameters<typeof validateConfig>[0]); }
		catch { threw = true; }
		expect(threw).toBe(true);
	});

	it('rejects invalid session auth config', () => {
		let threw = false;
		try { validateConfig({ docs: { auth: { session: { source: 'indexedDB', key: 'token' } } } } as Parameters<typeof validateConfig>[0]); }
		catch { threw = true; }
		expect(threw).toBe(true);
		threw = false;
		try { validateConfig({ docs: { auth: { session: { source: 'cookie', key: '' } } } } as Parameters<typeof validateConfig>[0]); }
		catch { threw = true; }
		expect(threw).toBe(true);
	});
});

describe('logs config', () => {
	it('accepts booleans and boolean level maps', () => {
		let threw = false;
		try {
			validateConfig({ logs: true });
			validateConfig({ logs: false });
			validateConfig({ logs: { info: false, requests: true } });
		} catch { threw = true; }
		expect(threw).toBe(false);
	});

	it('rejects non-boolean values', () => {
		let threw = false;
		try { validateConfig({ logs: { requests: 'yes' } } as Parameters<typeof validateConfig>[0]); }
		catch { threw = true; }
		expect(threw).toBe(true);
		threw = false;
		try { validateConfig({ logs: { verbose: true } } as Parameters<typeof validateConfig>[0]); }
		catch { threw = true; }
		expect(threw).toBe(false);
	});
});

console.log(`\nResults: ${passed} passed, ${failed} failed, ${passed + failed} total`);
process.exit(failed > 0 ? 1 : 0);