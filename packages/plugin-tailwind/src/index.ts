/**
 * Vesk Tailwind CSS plugin.
 * Scans .vsk files for class attributes, builds a purge-able content list,
 * runs the Tailwind CLI to generate the final CSS, and handles HMR rebuilds.
 * @module plugin-tailwind
 */

import { readFileSync, existsSync, readdirSync, statSync } from 'fs'
import { resolve, join, dirname, extname } from 'path'
import { tokenizeCode } from '@vesk/compiler/src/tokens'

interface GlobScanOptions {
  cwd?: string
  nodir?: boolean
}

function splitClasses(value: string): string[] {
  const out: string[] = []
  let word = ''
  for (let i = 0; i <= value.length; i++) {
    const c = value[i]
    if (i === value.length || c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '\v' || c === '\f') {
      if (word) out.push(word)
      word = ''
    } else {
      word += c
    }
  }
  return out
}

function addCandidates(target: Set<string>, value: string): void {
  for (const cls of splitClasses(value)) {
    if (cls && cls.length > 1 && !cls.startsWith('{') && !cls.startsWith('}')) {
      target.add(cls)
    }
  }
}

function isIdentChar(ch: string | undefined): boolean {
  if (!ch) return false
  return (
    (ch >= 'a' && ch <= 'z') ||
    (ch >= 'A' && ch <= 'Z') ||
    (ch >= '0' && ch <= '9') ||
    ch === '_' ||
    ch === '$'
  )
}

/**
 * Characters that may appear inside a Tailwind class candidate. Values that
 * contain anything else (sentence punctuation, template `${`, etc.) are prose
 * or code, not a class list.
 */
function isCandidateChar(ch: string): boolean {
  return (
    (ch >= 'a' && ch <= 'z') ||
    (ch >= 'A' && ch <= 'Z') ||
    (ch >= '0' && ch <= '9') ||
    ch === '_' || ch === '-' || ch === ':' || ch === '.' ||
    ch === '/' || ch === '[' || ch === ']' || ch === '%' ||
    ch === '#' || ch === '!' || ch === '(' || ch === ')' ||
    ch === ',' || ch === '@' || ch === '&' || ch === '*' ||
    ch === '+' || ch === '~' || ch === '>' || ch === "'" || ch === '"'
  )
}

/**
 * Heuristic gate for string literals outside `class` attributes: a real class
 * list is whitespace-separated tokens of candidate characters, at least one of
 * which carries a variant/utility marker (`-`, `:`, `.`, `/`, `[`, `%`, `#`, `(`)
 * — e.g. `'text-xs font-medium px-2.5 py-1.5 rounded border '`. Prose strings
 * (error messages, labels) fail the character test or carry no marker.
 */
function looksLikeClassList(value: string): boolean {
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > 400) return false
  let marker = false
  let i = 0
  while (i < trimmed.length) {
    while (i < trimmed.length && (trimmed[i] === ' ' || trimmed[i] === '\t' || trimmed[i] === '\n' || trimmed[i] === '\r' || trimmed[i] === '\v' || trimmed[i] === '\f')) i++
    if (i >= trimmed.length) break
    const start = i
    while (i < trimmed.length) {
      const c = trimmed[i]
      if (c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '\v' || c === '\f') break
      if (!isCandidateChar(c)) return false
      if (c === '-' || c === ':' || c === '.' || c === '/' || c === '[' || c === '%' || c === '#' || c === '(' || c === ')') marker = true
      i++
    }
    const length = i - start
    if (length <= 1) return false
    const last = trimmed[i - 1]
    if (last === '.' || last === ',' || last === ';') return false
  }
  return marker
}

function addLiteralCandidates(target: Set<string>, value: string, broad: boolean): void {
  if (broad || looksLikeClassList(value)) addCandidates(target, value)
}

/**
 * Index just past the quoted literal opening at `start`. Understands escapes,
 * line-terminated single/double quotes and `${ ... }` expressions inside
 * template literals (which may themselves contain nested literals).
 */
function skipStringLiteral(content: string, start: number): number {
  const quote = content[start]
  let i = start + 1
  while (i < content.length) {
    const c = content[i]
    if (c === '\\' && i + 1 < content.length) {
      i += 2
      continue
    }
    if (c === quote) return i + 1
    if (quote !== '`' && (c === '\n' || c === '\r')) return i
    if (quote === '`' && c === '$' && content[i + 1] === '{') {
      let depth = 1
      i += 2
      while (i < content.length && depth > 0) {
        const e = content[i]
        if (e === '\\') {
          i += 2
          continue
        }
        if (e === '"' || e === "'" || e === '`') {
          i = skipStringLiteral(content, i)
          continue
        }
        if (e === '{') depth++
        else if (e === '}') depth--
        i++
      }
      continue
    }
    i++
  }
  return i
}

function findMatchingBrace(content: string, open: number): number {
  let depth = 0
  let i = open
  while (i < content.length) {
    const c = content[i]
    if (c === '"' || c === "'" || c === '`') {
      i = skipStringLiteral(content, i)
      continue
    }
    if (c === '/' && content[i + 1] === '/') {
      i += 2
      while (i < content.length && content[i] !== '\n') i++
      continue
    }
    if (c === '/' && content[i + 1] === '*') {
      i += 2
      while (i < content.length && !(content[i] === '*' && content[i + 1] === '/')) i++
      i += 2
      continue
    }
    if (c === '{') depth++
    else if (c === '}') {
      depth--
      if (depth === 0) return i
    }
    i++
  }
  return content.length - 1
}

/** Adds candidates from a quoted literal, returning the index after it. */
function collectLiteralAt(content: string, start: number, target: Set<string>, broad: boolean): number {
  const quote = content[start]
  let i = start + 1
  let chunk = ''
  const flush = (): void => {
    if (chunk) {
      addLiteralCandidates(target, chunk, broad)
      chunk = ''
    }
  }
  while (i < content.length) {
    const c = content[i]
    if (c === '\\' && i + 1 < content.length) {
      chunk += content[i + 1]
      i += 2
      continue
    }
    if (c === quote) {
      flush()
      return i + 1
    }
    if (quote !== '`' && (c === '\n' || c === '\r')) {
      flush()
      return i
    }
    if (quote === '`' && c === '$' && content[i + 1] === '{') {
      flush()
      const end = skipStringLiteral(content, i)
      collectLiteralsInRange(content, i + 2, Math.max(i + 2, end - 1), target, broad)
      i = end
      continue
    }
    chunk += c
    i++
  }
  flush()
  return i
}

function collectLiteralsInRange(content: string, start: number, end: number, target: Set<string>, broad: boolean): void {
  let i = start
  while (i < end) {
    const c = content[i]
    if (c === '/' && content[i + 1] === '/') {
      i += 2
      while (i < end && content[i] !== '\n') i++
      continue
    }
    if (c === '/' && content[i + 1] === '*') {
      i += 2
      while (i < end && !(content[i] === '*' && content[i + 1] === '/')) i++
      i += 2
      continue
    }
    if (c === '"' || c === "'" || c === '`') {
      const next = collectLiteralAt(content, i, target, broad)
      i = next > i ? next : i + 1
      continue
    }
    i++
  }
}

/**
 * Character-level fallback for files the TS/JSX tokenizer cannot scan (e.g.
 * statement-mode `.vsk` files where a bare markup block follows `if (...) {`).
 * `class`/`class={...}` values are taken verbatim; every other string literal
 * goes through `looksLikeClassList` so helper constants like
 * `const base = 'text-xs px-2.5 py-1.5 rounded border '` still yield candidates.
 */
function collectLexicalCandidates(content: string, target: Set<string>): void {
  let i = 0
  const n = content.length
  while (i < n) {
    const c = content[i]
    if (c === '/' && content[i + 1] === '/') {
      i += 2
      while (i < n && content[i] !== '\n') i++
      continue
    }
    if (c === '/' && content[i + 1] === '*') {
      i += 2
      while (i < n && !(content[i] === '*' && content[i + 1] === '/')) i++
      i += 2
      continue
    }
    if (c === 'c' && !isIdentChar(content[i - 1])) {
      let nameEnd = -1
      if (content.startsWith('class', i) && !isIdentChar(content[i + 5])) nameEnd = i + 5
      else if (content.startsWith('className', i) && !isIdentChar(content[i + 9])) nameEnd = i + 9
      if (nameEnd > 0) {
        let k = nameEnd
        while (k < n && (content[k] === ' ' || content[k] === '\t' || content[k] === '\n' || content[k] === '\r')) k++
        if (content[k] === '=') {
          k++
          while (k < n && (content[k] === ' ' || content[k] === '\t' || content[k] === '\n' || content[k] === '\r')) k++
          if (content[k] === '"' || content[k] === "'" || content[k] === '`') {
            i = collectLiteralAt(content, k, target, true)
            continue
          }
          if (content[k] === '{') {
            const close = findMatchingBrace(content, k)
            collectLiteralsInRange(content, k + 1, close, target, true)
            i = close + 1
            continue
          }
        }
      }
    }
    if (c === '"' || c === "'" || c === '`') {
      const next = collectLiteralAt(content, i, target, false)
      i = next > i ? next : i + 1
      continue
    }
    i++
  }
}

function collectSourceCandidates(content: string, target: Set<string>): void {
  const tokens = tokenizeCode(content)
  if (!tokens) {
    collectLexicalCandidates(content, target)
    return
  }
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]
    if (token.label !== 'jsxName' || !token.value.startsWith('class')) continue
    if (tokens[i + 1]?.label !== '=') continue
    let j = i + 2
    if (tokens[j]?.label === 'string') {
      addCandidates(target, tokens[j].value)
      continue
    }
    if (tokens[j]?.label !== '{') continue
    let depth = 1
    j++
    while (j < tokens.length && depth > 0) {
      const current = tokens[j]
      if (current.label === '{' || current.label === '${') depth++
      else if (current.label === '}') depth--
      else if (depth === 1 && (current.label === 'string' || current.label === 'template')) {
        addCandidates(target, current.value)
      }
      j++
    }
  }
  // String literals outside class attributes: class lists composed in helper
  // functions / constants (e.g. `const base = 'text-xs px-2.5 ...'`).
  for (const token of tokens) {
    if (token.label === 'string' || token.label === 'template') {
      addLiteralCandidates(target, token.value, false)
    }
  }
}

const SCAN_EXTENSIONS = new Set(['.vsk', '.js', '.ts', '.jsx', '.tsx'])

export interface TailwindOptions {
  entry?: string
  appDir?: string
}

function walkFiles(dir: string): string[] {
  const out: string[] = []
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (name === 'node_modules' || name === 'dist' || name === '.vesk' || name === '.vercel' || name === '.git' || name.startsWith('.vesk-') || name.startsWith('dist-')) continue
    let st
    try {
      st = statSync(p)
    } catch {
      continue
    }
    if (st.isDirectory()) {
      out.push(...walkFiles(p))
    } else if (SCAN_EXTENSIONS.has(extname(name))) {
      out.push(p)
    }
  }
  return out
}

export function scanCandidates(dir: string): string[] {
  const candidates = new Set<string>()
  const base = resolve(dir)
  if (!existsSync(base)) return []
  for (const file of walkFiles(base)) {
    try {
      collectSourceCandidates(readFileSync(file, 'utf-8'), candidates)
    } catch {}
  }
  return [...candidates]
}

async function loadFallbackStylesheet(id: string, base: string): Promise<{ content: string; base: string }> {
  const { readFile } = await import('fs/promises')
  const path = await import('path')
  const { createRequire } = await import('module')
  if (id.startsWith('.')) {
    const p = path.resolve(base, id)
    const content = await readFile(p, 'utf-8')
    return { content, base: path.dirname(p) }
  }
  const req = createRequire(path.join(base, 'noop.mjs'))
  const pkgJson = req.resolve(id + '/package.json')
  const pkgDir = path.dirname(pkgJson)
  const pkg = JSON.parse(await readFile(pkgJson, 'utf-8'))
  let cssPath: string | null = null
  if (pkg.style) {
    cssPath = path.resolve(pkgDir, pkg.style)
  } else if (pkg.exports?.['.']?.style) {
    cssPath = path.resolve(pkgDir, pkg.exports['.'].style)
  }
  if (cssPath === null) cssPath = path.resolve(pkgDir, 'index.css')
  if (!existsSync(cssPath)) throw new Error(`Cannot resolve stylesheet for package '${id}'`)
  const content = await readFile(cssPath, 'utf-8')
  return { content, base: path.dirname(cssPath) }
}

async function loadFallbackModule(id: string, base: string): Promise<{ module: unknown; base: string }> {
  const path = await import('path')
  const { createRequire } = await import('module')
  if (id.startsWith('.')) {
    const p = path.resolve(base, id)
    const mod = await import(p)
    return { module: mod.default ?? mod, base: path.dirname(p) }
  }
  const req = createRequire(path.join(base, 'noop.mjs'))
  const pkgPath = req.resolve(id)
  const mod = await import(pkgPath)
  return { module: mod.default ?? mod, base: path.dirname(pkgPath) }
}

function isSpaceChar(c: string | undefined): boolean {
  return c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '\v' || c === '\f'
}

function isWordChar(c: string | undefined): boolean {
  // At-rule names include hyphens and dots (e.g. `@utility tab-4`, escaped
  // decimal utility names) — stopping at `-`/`.` truncated the name and made
  // `isTailwindBlockStart` reject the block.
  return !!c && ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c === '_' || c === '-' || c === '.')
}

function wordAfter(text: string, start: number): { word: string; end: number } {
  let i = start
  while (isSpaceChar(text[i])) i++
  const begin = i
  while (isWordChar(text[i])) i++
  return { word: text.slice(begin, i), end: i }
}

function isTailwindBlockStart(text: string): boolean {
  const trimmed = text.trimStart()
  if (trimmed.startsWith('@theme')) {
    const first = wordAfter(trimmed, 6)
    let i = first.end
    if (first.word) {
      if (first.word !== 'inline' && first.word !== 'static' && first.word !== 'reference') return false
    } else {
      i = 6
    }
    while (isSpaceChar(trimmed[i])) i++
    return trimmed[i] === '{'
  }
  if (trimmed.startsWith('@layer')) {
    const first = wordAfter(trimmed, 6)
    if (first.word !== 'base' && first.word !== 'components' && first.word !== 'utilities') return false
    let i = first.end
    while (isSpaceChar(trimmed[i])) i++
    return trimmed[i] === '{'
  }
  if (trimmed.startsWith('@utility')) {
    const first = wordAfter(trimmed, 8)
    if (!first.word) return false
    let i = first.end
    while (isSpaceChar(trimmed[i])) i++
    return trimmed[i] === '{'
  }
  return false
}

/**
 * Scans a CSS block starting at `start` (an opening `{`) and returns the
 * index just past its matching `}`. Quoted strings and `/* ... *​/`
 * comments are skipped so braces inside them (e.g. `url("data:...{}")`)
 * do not confuse the nesting count. (Mirrors `cssBlockEnd` in
 * `@vesk/compiler/src/scan.ts` — kept local so this package stays
 * independent of the compiler.)
 */
function cssBlockEnd(css: string, start: number): number {
  let depth = 0
  let i = start
  while (i < css.length) {
    const c = css[i]
    if (c === '"' || c === "'") {
      i++
      while (i < css.length && css[i] !== c) i++
      i++
      continue
    }
    if (c === '/' && css[i + 1] === '*') {
      i += 2
      while (i < css.length && !(css[i] === '*' && css[i + 1] === '/')) i++
      i += 2
      continue
    }
    if (c === '{') depth++
    else if (c === '}') {
      depth--
      if (depth === 0) return i + 1
    }
    i++
  }
  return css.length
}

function extractTailwindDirectives(css: string): { directives: string; userCSS: string } {
  const tailwindChunks: string[] = []
  const userChunks: string[] = []
  let pos = 0

  while (pos < css.length) {
    const lineStart = pos
    const nl = css.indexOf('\n', pos)
    const lineEnd = nl === -1 ? css.length : nl + 1
    const line = css.slice(lineStart, lineEnd)
    const trimmed = line.trim()

    const isImport = trimmed.startsWith('@import') && trimmed.includes('tailwindcss')
    const isSource = trimmed.startsWith('@source ')
    const isBlockStart = isTailwindBlockStart(trimmed)

    if (isImport || isSource) {
      tailwindChunks.push(line)
      pos = lineEnd
      continue
    }
    if (isBlockStart) {
      const end = cssBlockEnd(css, lineStart)
      tailwindChunks.push(css.slice(lineStart, end))
      pos = end
      continue
    }

    userChunks.push(line)
    pos = lineEnd
  }

  return {
    directives: tailwindChunks.join('').trim(),
    userCSS: userChunks.join('').trim(),
  }
}

export { extractTailwindDirectives }

interface CompileOptions {
  base: string
  from: string
  onDependency: (path: string) => void
  loadStylesheet?: (id: string, base: string) => Promise<{ content: string; base: string }>
  loadModule?: (id: string, base: string) => Promise<{ module: unknown; base: string }>
}

interface CompileResult {
  build(candidates: string[]): string
}

interface TailwindCompile {
  (css: string, options: CompileOptions): Promise<CompileResult>
}

// Type alias (not interface) so the object literal is assignable to
// VeskPlugin's `[k: string]: unknown` index signature in user configs.
type TailwindPlugin = {
  name: string
  dependencies: Set<string>
  onBuildStart: () => Promise<void>
  onCSS: (content: string, filePath: string) => Promise<string | null>
  onFileWatch: (filePath: string) => Promise<{ handled: boolean }>
}

export default function tailwindcss(options: TailwindOptions = {}): TailwindPlugin {
  const entry = options.entry || 'app/global.css'
  const appDir = options.appDir || 'app'
  let compileReady: { compile: TailwindCompile; node: boolean } | null = null

  async function getCompile(): Promise<{ compile: TailwindCompile; node: boolean }> {
    if (compileReady) return compileReady
    try {
      const tw = await import('@tailwindcss/node')
      compileReady = { compile: tw.compile, node: true }
    } catch {
      const tw = await import('tailwindcss')
      compileReady = { compile: tw.compile as TailwindCompile, node: false }
    }
    return compileReady
  }

  return {
    name: '@vesk/plugin-tailwind',
    dependencies: new Set<string>(),

    async onBuildStart(): Promise<void> {
      this.dependencies = new Set<string>()
    },

    async onCSS(content: string, filePath: string): Promise<string | null> {
      const baseDir = process.cwd()
      const entryPath = resolve(baseDir, entry)
      const resolvedFilePath = filePath ? resolve(baseDir, filePath) : ''
      if (resolvedFilePath !== entryPath && !(filePath && filePath.endsWith(entry.startsWith('./') ? entry.slice(2) : entry))) {
        return null
      }

      const { directives, userCSS } = extractTailwindDirectives(content)
      if (!directives) return content

      try {
        const { compile, node } = await getCompile()
        const compileOpts: CompileOptions = {
          base: dirname(entryPath),
          from: entryPath,
          onDependency: (path: string) => {
            if (path) this.dependencies.add(path)
          },
        }
        if (!node) {
          compileOpts.loadStylesheet = (id, base) => loadFallbackStylesheet(id, base)
          compileOpts.loadModule = (id, base) => loadFallbackModule(id, base)
        }
        const result = await compile(content, compileOpts)

        const candidates = scanCandidates(baseDir)
        const finalCss = result.build(candidates)
        return finalCss
      } catch (err) {
        console.error(`[vesk/plugin-tailwind] Compile error:`, err instanceof Error ? err.message : String(err))
        return userCSS || content
      }
    },

    async onFileWatch(filePath: string): Promise<{ handled: boolean }> {
      if (this.dependencies.has(filePath)) {
        return { handled: true }
      }
      return { handled: false }
    },
  }
}
