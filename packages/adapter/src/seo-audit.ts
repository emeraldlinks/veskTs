import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { tokenizeCode } from '@vesk/compiler/src/tokens';
import { collectJsxTags, type JsxTag } from '@vesk/adapter/src/jsx-scan';
import type { SeoCheckIssue, SeoAuditResult, CombinedPageInfo } from '@vesk/adapter/src/types';

const SEVERITY = { WARN: 'warn' as const, ERROR: 'error' as const };

function walkFiles(dir: string): string[] {
  const results: string[] = [];
  let entries: string[];
  try { entries = readdirSync(dir); } catch { return results; }
  for (const entry of entries) {
    const full = resolve(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      if (!entry.startsWith('.')) results.push(...walkFiles(full));
    } else if (entry === 'page.vsk' || entry === 'layout.vsk') results.push(full);
  }
  return results;
}

function collectCombinedSource(appDir: string): CombinedPageInfo[] {
  const files = walkFiles(appDir);
  const pages = files.filter(f => f.endsWith('/page.vsk') || f.endsWith('\\page.vsk'));
  const combined: CombinedPageInfo[] = [];
  for (const pagePath of pages) {
    const dir = resolve(pagePath, '..');
    const layoutPath = resolve(dir, 'layout.vsk');
    const pageSrc = readFileSync(pagePath, 'utf-8');
    const layoutSrc = existsSync(layoutPath) ? readFileSync(layoutPath, 'utf-8') : '';
    const combinedSrc = layoutSrc ? layoutSrc + '\n' + pageSrc : pageSrc;
    combined.push({
      path: pagePath,
      src: combinedSrc,
      hasLayout: !!layoutSrc,
    });
  }
  return combined;
}

interface SeoFacts {
  tags: JsxTag[] | null;
  hasMetadata: boolean;
  metadataKeys: Set<string>;
}

interface SeoCheckFn {
  (facts: SeoFacts): SeoCheckIssue[];
}

function hasTokenSequence(source: string, first: string, second?: string): boolean {
  const tokens = tokenizeCode(source);
  if (!tokens) return false;
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].value !== first && tokens[i].label !== first) continue;
    if (second === undefined) return true;
    const next = tokens[i + 1];
    if (next && (next.value === second || next.label === second)) return true;
  }
  return false;
}

function hasMetadataDeclaration(source: string): boolean {
  const tokens = tokenizeCode(source);
  if (!tokens) return false;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.value === 'defineMetadata' && tokens[i + 1]?.label === '(') return true;
    if (
      t.label === 'export'
      && tokens[i + 1]?.label === 'const'
      && tokens[i + 2]?.value === 'metadata'
    ) return true;
  }
  return false;
}

function metadataKeysOf(source: string, declared: boolean): Set<string> {
  const keys = new Set<string>();
  if (!declared) return keys;
  const tokens = tokenizeCode(source);
  if (!tokens) return keys;
  for (let i = 0; i < tokens.length - 1; i++) {
    if (tokens[i].label === 'name' && tokens[i + 1].label === ':') keys.add(tokens[i].value);
  }
  return keys;
}

function factsOf(source: string): SeoFacts {
  const declared = hasMetadataDeclaration(source);
  return {
    tags: collectJsxTags(source),
    hasMetadata: declared,
    metadataKeys: metadataKeysOf(source, declared),
  };
}

const SEO_CHECKS: Record<string, SeoCheckFn> = {
  h1: ({ tags }) => {
    const count = (tags ?? []).filter((t) => !t.closing && t.name === 'h1').length;
    const issues: SeoCheckIssue[] = [];
    if (count === 0) issues.push({ severity: SEVERITY.ERROR, message: 'Missing <h1> — each page needs exactly one' });
    if (count > 1) issues.push({ severity: SEVERITY.WARN, message: `Multiple <h1> (${count}) — should have exactly one` });
    return issues;
  },

  altText: ({ tags }) => {
    const issues: SeoCheckIssue[] = [];
    for (const tag of tags ?? []) {
      if (tag.closing || tag.name !== 'img') continue;
      const src = tag.attrs.get('src');
      if (src && !tag.attrs.has('alt')) {
        issues.push({ severity: SEVERITY.ERROR, message: `Image missing alt text: ${src}` });
      }
    }
    return issues;
  },

  imageAlt: ({ tags }) => {
    const issues: SeoCheckIssue[] = [];
    for (const tag of tags ?? []) {
      if (tag.closing || tag.name !== 'Image') continue;
      if (!tag.attrs.has('alt')) {
        issues.push({ severity: SEVERITY.ERROR, message: `<Image> missing alt text: ${tag.attrs.get('src') ?? 'unknown'}` });
      }
    }
    return issues;
  },

  metaDescription: (facts) => {
    if (facts.hasMetadata) {
      if (!facts.metadataKeys.has('description')) {
        return [{ severity: SEVERITY.WARN, message: 'No `description` in the metadata declaration' }];
      }
      return [];
    }
    const hasMeta = (facts.tags ?? []).some(
      (t) => !t.closing && t.name === 'meta' && t.attrs.get('name') === 'description',
    );
    return hasMeta ? [] : [{ severity: SEVERITY.WARN, message: 'Missing meta description' }];
  },

  ogTags: (facts) => {
    if (facts.hasMetadata) return [];
    const issues: SeoCheckIssue[] = [];
    for (const tagName of ['og:title', 'og:description', 'og:image']) {
      const present = (facts.tags ?? []).some(
        (t) => !t.closing && t.name === 'meta' && t.attrs.get('property') === tagName,
      );
      if (!present) issues.push({ severity: SEVERITY.WARN, message: `Missing Open Graph tag: ${tagName}` });
    }
    return issues;
  },

  langAttr: ({ tags }) => {
    const hasLang = (tags ?? []).some(
      (t) => !t.closing && t.name.toLowerCase() === 'html' && t.attrs.has('lang'),
    );
    return hasLang ? [] : [{ severity: SEVERITY.WARN, message: 'Missing lang attribute on <html>' }];
  },

  title: (facts) => {
    if (facts.hasMetadata) {
      if (!facts.metadataKeys.has('title')) {
        return [{ severity: SEVERITY.WARN, message: 'No `title` in the metadata declaration — it will render no <title>' }];
      }
      return [];
    }
    const hasTitle = (facts.tags ?? []).some(
      (t) => !t.closing && (t.name === 'title' || t.name === 'Head'),
    );
    return hasTitle ? [] : [{ severity: SEVERITY.ERROR, message: 'Missing <title>, <Head>, or `export const metadata` — page title is critical for SEO' }];
  },

  headingOrder: ({ tags }) => {
    const headings: number[] = [];
    for (const tag of tags ?? []) {
      if (tag.closing) continue;
      if (tag.name.length !== 2 || tag.name[0] !== 'h') continue;
      const code = tag.name.charCodeAt(1) - 48;
      if (code >= 1 && code <= 6) headings.push(code);
    }
    const issues: SeoCheckIssue[] = [];
    let expected = 1;
    for (const level of headings) {
      if (level > expected + 1) {
        issues.push({ severity: SEVERITY.WARN, message: `Heading order skip: h${expected} → h${level}` });
      }
      expected = Math.max(expected, level);
    }
    return issues;
  },
};

export function runSeoAudit(appDir: string, _options?: Record<string, unknown>): SeoAuditResult {
  const combined = collectCombinedSource(appDir);
  if (combined.length === 0) {
    console.error('vesk seo-audit: no page.vsk files found');
    return { passed: 0, errors: 0, warnings: 0, issues: [] };
  }

  let errors = 0;
  let warnings = 0;
  const allIssues: Array<SeoCheckIssue & { page: string }> = [];

  for (const { path, src } of combined) {
    let relPath = path.startsWith(appDir) ? path.slice(appDir.length) : path;
    while (relPath.startsWith('/') || relPath.startsWith('\\')) relPath = relPath.slice(1);
    const pageSuffix = relPath.endsWith('/page.vsk') || relPath.endsWith('\\page.vsk');
    const routeDir = relPath === 'page.vsk' ? '' : pageSuffix ? relPath.slice(0, -'/page.vsk'.length) : '';
    const route = routeDir ? '/' + routeDir.split('\\').join('/') : '/';
    const label = relPath + (route === '/' ? ' (index)' : ` (route: ${route})`);
    let fileErrors = 0;
    let fileWarnings = 0;
    const fileIssues: SeoCheckIssue[] = [];

    const facts = factsOf(src);
    for (const check of Object.values(SEO_CHECKS)) {
      const issues = check(facts);
      for (const issue of issues) {
        allIssues.push({ ...issue, page: relPath || 'page.vsk' });
        if (issue.severity === SEVERITY.ERROR) { fileErrors++; }
        else { fileWarnings++; }
        fileIssues.push(issue);
      }
    }

    errors += fileErrors;
    warnings += fileWarnings;

    if (fileIssues.length === 0) {
      console.error(`  ✓ ${label}`);
    } else {
      console.error(`  ${fileErrors > 0 ? '✗' : '⚠'} ${label} (${fileErrors} errors, ${fileWarnings} warnings)`);
      for (const issue of fileIssues) {
        const prefix = issue.severity === SEVERITY.ERROR ? '    ✗' : '    ⚠';
        console.error(`  ${prefix} ${issue.message}`);
      }
    }
  }

  const total = combined.length;
  const status: string = errors > 0 ? 'FAIL' : (warnings > 0 ? 'PASS_WARN' : 'PASS');
  console.error(`vesk seo-audit: ${total} pages — ${errors} errors, ${warnings} warnings [${status}]`);
  return { passed: total, errors, warnings, issues: allIssues };
}
