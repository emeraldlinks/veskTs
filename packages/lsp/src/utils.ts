/**
 * Shared helpers for the vesk Volar language-server plugins.
 */

import { URI } from 'vscode-uri';
import type {
  LanguageServiceContext,
  Mapper,
  SourceScript,
} from '@volar/language-service';
import type { VirtualCode } from '@volar/language-core';

/** Master switch for verbose server-side logging. */
export const DEBUG = process.env.VESK_LSP_DEBUG === '1';

export function createLogging(label: string) {
  const prefix = label;
  const stamp = () => `[${new Date().toISOString().slice(11, 23)}]`;
  const log = (...args: unknown[]) => {
    // stderr only: stdout carries the LSP protocol.
    if (DEBUG) console.error(stamp(), prefix, ...args);
  };
  const logWarning = (...args: unknown[]) => {
    if (DEBUG) console.error(stamp(), prefix, ...args);
  };
  const logError = (...args: unknown[]) => {
    console.error(stamp(), prefix, ...args);
  };
  return { log, logWarning, logError };
}

export const VESK_EXTENSIONS = ['.vsk'];

export function isVeskDocument(documentUri: string): boolean {
  return VESK_EXTENSIONS.some((extension) => documentUri.endsWith(extension));
}

/**
 * Get the root virtual code of the source script behind a (possibly embedded)
 * document URI, plus the mapper back to the source.
 */
export function getVirtualCode(
  document: { uri: string },
  context: LanguageServiceContext,
): {
  virtualCode: VirtualCode | undefined;
  sourceUri: URI;
  sourceScript: SourceScript<URI> | undefined;
  sourceMap: Mapper | undefined;
} {
  const uri = URI.parse(document.uri);
  const decoded = context.decodeEmbeddedDocumentUri(uri);
  if (!decoded) {
    // Root document request (the common case): the `.vsk` file itself IS the
    // source script, and its virtual code is the generated root.
    const sourceScript = context.language.scripts.get(uri);
    const virtualCode = sourceScript?.generated?.root;
    const sourceMap =
      sourceScript && virtualCode ? context.language.maps.get(virtualCode, sourceScript) : undefined;
    return { virtualCode, sourceUri: uri, sourceScript, sourceMap };
  }
  const [sourceUri, virtualCodeId] = decoded;
  const sourceScript = context.language.scripts.get(sourceUri);
  // The root virtual code is presented under an embedded-document URI with
  // id 'root' in some dispatch rounds, but lives at generated.root.
  let virtualCode = sourceScript?.generated?.embeddedCodes.get(virtualCodeId);
  if (!virtualCode && virtualCodeId === 'root') {
    virtualCode = sourceScript?.generated?.root;
  }

  const sourceMap =
    sourceScript && virtualCode ? context.language.maps.get(virtualCode, sourceScript) : undefined;

  return { virtualCode, sourceUri, sourceScript, sourceMap };
}

function isSpace(c: string | undefined): boolean {
  return c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '\v' || c === '\f';
}

function isIdentChar(c: string | undefined): boolean {
  return !!c && ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c === '_' || c === '$');
}

function findKeyword(text: string, keyword: 'import' | 'export', before: number): number {
  let i = before - keyword.length;
  while (i >= 0) {
    const idx = text.lastIndexOf(keyword, i);
    if (idx === -1) return -1;
    const prev = text[idx - 1];
    const next = text[idx + keyword.length];
    if ((prev && isIdentChar(prev)) || (next && isIdentChar(next))) {
      i = idx - 1;
      continue;
    }
    if (isSpace(next)) return idx;
    i = idx - 1;
  }
  return -1;
}

function isInsideImportOrExport(
  type: 'import' | 'export',
  text: string,
  start: number,
): boolean {
  const importStart = findKeyword(text, type, start);
  if (importStart === -1) return false;

  let i = importStart + type.length;
  while (i < text.length) {
    const idx = text.indexOf('from', i);
    if (idx === -1) return true;
    const prev = text[idx - 1];
    const next = text[idx + 4];
    if ((prev && isIdentChar(prev)) || (next && isIdentChar(next))) {
      i = idx + 4;
      continue;
    }
    let p = idx + 4;
    while (isSpace(text[p])) p++;
    const quote = text[p];
    if (quote !== '"' && quote !== "'") return true;
    p++;
    while (p < text.length && text[p] !== quote) p++;
    if (p >= text.length) return true;
    p++;
    while (isSpace(text[p])) p++;
    if (text[p] === ';') p++;
    return start < p;
  }
  return true;
}

export function isInsideImport(text: string, start: number): boolean {
  return isInsideImportOrExport('import', text, start);
}

export function isInsideExport(text: string, start: number): boolean {
  return isInsideImportOrExport('export', text, start);
}

function isWordChar(c: string | undefined): boolean {
  return !!c && ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c === '_' || c === '-' || c === '$' || c === '#');
}

/**
 * Find the word around a character offset in a text.
 */
export function getWordFromPosition(
  text: string,
  start: number,
): { word: string; start: number; end: number } {
  let s = start;
  while (s > 0 && isWordChar(text[s - 1])) s--;
  let e = start;
  while (e < text.length && isWordChar(text[e])) e++;
  return { word: text.slice(s, e), start: s, end: e };
}

export function concatMarkdownContents(...contents: string[]): string {
  return contents.join('\n\n<br>\n\n---\n\n<br><br>\n\n');
}
