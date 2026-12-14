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

function collectSourceCandidates(content: string, target: Set<string>): void {
  const tokens = tokenizeCode(content)
  if (!tokens) return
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
    if (name === 'node_modules' || name === 'dist' || name === '.vesk' || name === '.vercel' || name === '.git') continue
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
  return !!c && ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c === '_')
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
