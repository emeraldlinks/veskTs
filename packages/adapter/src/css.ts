/**
 * Shared stylesheet resolution for the adapter build, prod server, generated
 * SSR functions, dev server, and action handler. Each environment feeds its
 * facts (`enabled`: a built global stylesheet exists) into `resolveCssUrls`,
 * so the `/_vesk/static/global.css` link list comes from one place instead of
 * several ad-hoc copies.
 *
 * Vesk follows the single-file CSS convention used by other frameworks
 * (Next.js/Remix/SvelteKit): a single `global.css` in the app directory
 * (`app/global.css`) is the stylesheet source. When the Tailwind plugin is
 * active the whole file is compiled into one `/_vesk/static/global.css`;
 * otherwise the user CSS is served as-is from the same URL. There is no
 * separate `_tailwind.css` anymore — user rules and the compiled Tailwind
 * output live in the same file, in one `<link>`.
 */
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

export const GLOBAL_CSS_URL = '/_vesk/static/global.css';

/**
 * Resolve the project's user stylesheet source. The app-directory convention
 * (`app/global.css`, i.e. `resolve(appDir, 'global.css')`) is checked first;
 * the legacy `src/global.css` and `src/app.css` locations are still honoured
 * so existing projects keep working without a file move.
 */
export function resolveUserCssPath(appDir: string): string | null {
  const appCssSrc = resolve(appDir, 'global.css');
  if (existsSync(appCssSrc)) return appCssSrc;
  const cssSrc = resolve(appDir, '..', 'src', 'global.css');
  if (existsSync(cssSrc)) return cssSrc;
  const altCssSrc = resolve(appDir, '..', 'src', 'app.css');
  if (existsSync(altCssSrc)) return altCssSrc;
  return null;
}

/** True when the project has a user stylesheet source (`app/global.css`, `src/global.css` or `src/app.css`). */
export function hasUserCss(appDir: string): boolean {
  return resolveUserCssPath(appDir) !== null;
}

/** True when `name` is `global.<10 lowercase hex>.css` (no regex: regex-free gate). */
function isHashedGlobalCssName(name: string): boolean {
	const prefix = 'global.';
	const suffix = '.css';
	if (!name.startsWith(prefix) || !name.endsWith(suffix)) return false;
	if (name.length !== prefix.length + 10 + suffix.length) return false;
	const hash = name.slice(prefix.length, prefix.length + 10);
	for (let i = 0; i < hash.length; i++) {
		const code = hash.charCodeAt(i);
		const isDigit = code >= 48 && code <= 57;
		const isLowerHex = code >= 97 && code <= 102;
		if (!isDigit && !isLowerHex) return false;
	}
	return true;
}

/** True when a non-empty `global.css` was produced for the build (prod disk output). */
export function hasBuiltGlobalCss(outDir: string): boolean {
	return builtGlobalCssFileName(outDir) !== null;
}

/**
 * Built stylesheet filename under `<outDir>/static`.
 *
 * Production builds write the stylesheet content-hashed
 * (`global.<10hex>.css`) the same way JS chunks are hashed, so the URL can be
 * cached immutably and a deploy that changes CSS is fetched by every browser
 * instead of hiding behind a stale unhashed `/assets/global.css` cache entry.
 * Unhashed `global.css` (dev/HMR output, legacy builds) is still recognised.
 */
export function builtGlobalCssFileName(outDir: string): string | null {
	const dir = resolve(outDir, 'static');
	if (!existsSync(dir)) return null;
	let names: string[] = [];
	try {
		names = readdirSync(dir);
	} catch {
		return null;
	}
	for (const name of names) {
		if (!isHashedGlobalCssName(name)) continue;
		const p = resolve(dir, name);
		if (readFileSync(p, 'utf-8').trim().length > 0) return name;
	}
	const plain = resolve(dir, 'global.css');
	if (existsSync(plain) && readFileSync(plain, 'utf-8').trim().length > 0) return 'global.css';
	return null;
}

/** True when the active plugin pipeline includes the tailwind plugin. */
export function isTailwindPlugin(plugins: Array<{ name?: string }> | undefined | null): boolean {
  return (plugins || []).some((p) => String(p && p.name).toLowerCase().includes('tailwind'));
}

/**
 * Single source of truth for the `/_vesk/static/*.css` link list. Callers
 * supply environment facts — `enabled`: a global stylesheet output is
 * available (built-file present + non-empty in prod, user stylesheet present
 * in dev) — so build, request, dev, and prod paths share one ordering.
 */
export function resolveCssUrls(opts: { enabled?: boolean; outDir?: string }): string[] {
	if (!opts.enabled) return [];
	if (opts.outDir) {
		const file = builtGlobalCssFileName(opts.outDir);
		if (file) return [`/_vesk/static/${file}`];
	}
	return [GLOBAL_CSS_URL];
}
