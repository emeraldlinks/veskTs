#!/usr/bin/env node
import { existsSync, mkdirSync, writeFileSync } from 'fs'
import { join, basename, resolve } from 'path'
import { argv, cwd, exit, stdin, stdout, env } from 'process'
import { emitKeypressEvents } from 'readline'

const rawArgs = argv.slice(2)
const positional = []
let templateArg = ''

for (let i = 0; i < rawArgs.length; i++) {
	const arg = rawArgs[i]
	if (arg === '--template') {
		templateArg = rawArgs[++i] || ''
	} else if (arg.startsWith('--template=')) {
		templateArg = arg.slice('--template='.length)
	} else if (arg === '--help' || arg === '-h') {
		templateArg = 'help'
	} else if (!arg.startsWith('-')) {
		positional.push(arg)
	}
}

const projectName = positional[0]

// ── Terminal styling (zero deps: raw ANSI; honors NO_COLOR, off when piped) ──
const tty = Boolean(stdin.isTTY && stdout.isTTY)
const noColor = Boolean(env.NO_COLOR) || !tty
const C = {
	reset: '\x1b[0m', bold: '\x1b[1m', dim: '\x1b[2m',
	red: '\x1b[31m', green: '\x1b[32m', yellow: '\x1b[33m',
	cyan: '\x1b[36m', magenta: '\x1b[35m', gray: '\x1b[90m',
}
const paint = (color, text) => (noColor ? String(text) : `${C[color]}${text}${C.reset}`)
const bold = (text) => (noColor ? String(text) : `${C.bold}${text}${C.reset}`)
const dim = (text) => (noColor ? String(text) : `${C.dim}${text}${C.reset}`)

const TEMPLATES = [
	{ name: 'starter', description: 'Minimal Vesk app — pages, layouts, routing, sample API routes' },
	{ name: 'shared-php', description: 'PHP shared hosting + SlintORM + SQLite — deploys to cPanel (PHP target)' },
	{ name: 'complete', description: 'Fully configured app — SlintORM + SQLite, API routes, pages, ready to run (Node-first)' },
]
const TEMPLATE_NAMES = TEMPLATES.map((t) => t.name)

function printUsage() {
	console.error('Usage: npx create-vesk@latest <project-name> [--template <name>]')
	console.error('')
	console.error(`  ${bold('Templates:')}`)
	for (const t of TEMPLATES) {
		console.error(`    ${paint('cyan', t.name.padEnd(12))} ${dim(t.description)}`)
	}
}

function printBanner() {
	console.log('')
	console.log(`  ${paint('magenta', '✦')} ${bold(paint('magenta', 'vesk'))} ${dim('· the compiler-first full-stack framework')}`)
	console.log(dim(`  Scaffolding ${bold(projectName)} in this directory.`))
	console.log('')
}

if (!projectName || templateArg === 'help') {
	printUsage()
	exit(projectName ? 0 : 1)
}

async function chooseTemplate() {
	if (templateArg) {
		if (!TEMPLATE_NAMES.includes(templateArg)) {
			console.error(`${paint('red', 'Error:')} unknown template "${templateArg}". Choose ${TEMPLATE_NAMES.join(', ')}.`)
			exit(1)
		}
		return templateArg
	}

	if (!tty) return 'starter'

	printBanner()

	let selected = 0
	const width = Math.max(48, stdout.columns || 80)
	const menuLines = () => {
		const out = [
			`  ${bold('Choose a template')} ${dim('· ↑/↓/tab move · enter confirm · 1-3 jump · ctrl+c quit')}`,
			'',
		]
		for (let i = 0; i < TEMPLATES.length; i++) {
			const t = TEMPLATES[i]
			const isSelected = i === selected
			let description = t.description
			const budget = width - 14
			if (description.length > budget) description = `${description.slice(0, budget - 1)}…`
			const marker = isSelected ? paint('green', '❯') : ' '
			const label = isSelected ? bold(t.name) : t.name
			out.push(`  ${marker} ${dim(`${i + 1}.`)} ${label} ${dim(`— ${description}`)}`)
		}
		return out
	}

	let drawn = 0
	const redraw = () => {
		if (drawn > 0) stdout.write(`\x1b[${drawn}A\x1b[J`)
		const lines = menuLines()
		for (const line of lines) console.log(line)
		drawn = lines.length
	}
	redraw()

	emitKeypressEvents(stdin)
	// Raw mode is what makes ↑/↓/tab arrive as keypress events at all: in the
	// terminal's default canonical mode the line discipline buffers escape
	// sequences (and swallows tab) until Enter. It is also what lets the
	// ctrl+c case below fire instead of killing the process with SIGINT.
	stdin.setRawMode(true)
	const picked = await new Promise((resolve) => {
		const done = (value) => {
			stdin.off('keypress', onKey)
			// Restore the terminal and release stdin: emitKeypressEvents leaves
			// a data listener attached, and a resumed stdin keeps the event loop
			// (and therefore the process) alive after scaffolding finishes.
			stdin.setRawMode(false)
			stdin.pause()
			resolve(value)
		}
		const onKey = (str, key) => {
			const name = key && key.name
			if (name === 'up' || (name === 'tab' && key && key.shift)) {
				selected = (selected - 1 + TEMPLATES.length) % TEMPLATES.length
				redraw()
			} else if (name === 'down' || name === 'tab') {
				selected = (selected + 1) % TEMPLATES.length
				redraw()
			} else if (name === 'return' || name === 'enter') {
				done(TEMPLATES[selected].name)
			} else if (str >= '1' && str <= String(TEMPLATES.length)) {
				done(TEMPLATES[Number(str) - 1].name)
			} else if (name === 'c' && key && key.ctrl) {
				done(null)
			}
		}
		stdin.on('keypress', onKey)
	})

	if (picked === null) {
		console.log('')
		console.log(`  ${paint('yellow', 'Cancelled.')}`)
		exit(130)
	}
	console.log('')
	return picked
}

const template = await chooseTemplate()

const targetDir = resolve(cwd(), projectName)

if (existsSync(targetDir)) {
	console.error(`Error: directory "${projectName}" already exists`)
	exit(1)
}

const pkgName = basename(projectName)
const appDirPath = join(targetDir, 'app')

function writeBoundaryPages() {
	// ── app/not-found.vsk ──
	writeFileSync(join(appDirPath, 'not-found.vsk'), [
		`import { Link } from '@vesk/runtime/router';`,
		``,
		`interface NotFoundProps {`,
		`\turl: string`,
		`}`,
		``,
		`component NotFound404(props: NotFoundProps) {`,
		`\t<main class="max-w-3xl mx-auto my-16 px-4 text-center">`,
		`\t\t<h1 class="text-6xl font-bold text-gray-200 mb-4">404</h1>`,
		`\t\t<h2 class="text-2xl font-semibold mb-2">Page Not Found</h2>`,
		`\t\t<p class="text-gray-500 mb-8">Sorry, we couldn't find <code class="bg-gray-100 px-1.5 py-0.5 rounded text-sm font-mono">{props.url}</code></p>`,
		`\t\t<Link href="/" class="text-blue-600 no-underline hover:underline font-medium">← Go home</Link>`,
		`\t</main>`,
		`}`,
		'',
	].join('\n'))

	// ── app/error.vsk ──
	writeFileSync(join(appDirPath, 'error.vsk'), [
		`interface ErrorPageProps {`,
		`\tstatusCode: number`,
		`\terror: string | Error`,
		`\tstack: string`,
		`\turl: string`,
		`\tretry?: () => void`,
		`}`,
		``,
		`component ErrorPage(props: ErrorPageProps) {`,
		`\t<div class="min-h-screen flex items-center justify-center bg-gray-50">`,
		`\t\t<div class="max-w-2xl mx-auto p-8 bg-white rounded-xl shadow-sm border border-gray-200">`,
		`\t\t\t<h1 class="text-4xl font-bold text-red-600 mb-4">Error {props.statusCode}</h1>`,
		`\t\t\t<p class="text-lg text-gray-700 mb-6">{props.error instanceof Error ? props.error.message : props.error}</p>`,
		`\t\t\t<pre class="bg-gray-100 p-4 rounded-lg text-sm font-mono overflow-x-auto max-h-64 overflow-y-auto">{props.stack}</pre>`,
		`\t\t\t<p class="mt-6 text-gray-500 text-sm">{props.url}</p>`,
		`\t\t\tif (props.retry) {`,
		`\t\t\t\t<button onClick={() => props.retry?.()} class="mt-4 bg-blue-600 hover:bg-blue-700 text-white font-medium px-5 py-2.5 rounded-lg">Try again</button>`,
		`\t\t\t}`,
		`\t\t</div>`,
		`\t</div>`,
		`}`,
		'',
	].join('\n'))

	// ── app/loading.vsk ──
	writeFileSync(join(appDirPath, 'loading.vsk'), [
		`interface LoadingProps {`,
		`\tparams: Record<string, string>`,
		`}`,
		``,
		`component LoadingPage(props: LoadingProps) {`,
		`\t<div class="flex items-center justify-center gap-3 py-24 text-gray-500" aria-live="polite">`,
		`\t\t<span class="inline-block w-5 h-5 border-2 border-gray-300 border-t-blue-600 rounded-full animate-spin"></span>`,
		`\t\t<span>Loading…</span>`,
		`\t</div>`,
		`}`,
		'',
	].join('\n'))

	// ── app/offline.vsk ──
	writeFileSync(join(appDirPath, 'offline.vsk'), [
		`import { Link } from '@vesk/runtime/router';`,
		``,
		`interface OfflineProps {`,
		`\turl: string`,
		`\tparams: Record<string, string>`,
		`\tretry?: () => void`,
		`\tonline: boolean`,
		`\teffectiveType: string`,
		`\tdownlink: number | null`,
		`\trtt: number | null`,
		`\tsaveData: boolean`,
		`}`,
		``,
		`component OfflinePage(props: OfflineProps) {`,
		`\t<main class="max-w-3xl mx-auto my-16 px-4 text-center">`,
		`\t\t<h1 class="text-4xl font-bold mb-3">You're offline</h1>`,
		`\t\t<p class="text-gray-600 mb-2">Couldn't reach the server while loading <code class="bg-gray-100 px-1.5 py-0.5 rounded text-sm font-mono">{props.url}</code>.</p>`,
		`\t\t<p class="text-gray-500 mb-8">Check your connection and try again.</p>`,
		`\t\tif (props.retry) {`,
		`\t\t\t<button onClick={() => props.retry?.()} class="bg-blue-600 hover:bg-blue-700 text-white font-medium px-5 py-2.5 rounded-lg">Retry now</button>`,
		`\t\t}`,
		`\t\t<p class="mt-6"><Link href="/" class="text-blue-600 no-underline hover:underline font-medium">← Go home</Link></p>`,
		`\t</main>`,
		`}`,
		'',
	].join('\n'))

	// ── app/network.vsk ──
	writeFileSync(join(appDirPath, 'network.vsk'), [
		`import { Link } from '@vesk/runtime/router';`,
		``,
		`interface NetworkProps {`,
		`\turl: string`,
		`\tparams: Record<string, string>`,
		`\tretry?: () => void`,
		`\tonline: boolean`,
		`\teffectiveType: string`,
		`\tdownlink: number | null`,
		`\trtt: number | null`,
		`\tsaveData: boolean`,
		`}`,
		``,
		`component NetworkPage(props: NetworkProps) {`,
		`\t<main class="max-w-3xl mx-auto my-16 px-4 text-center">`,
		`\t\t<h1 class="text-4xl font-bold mb-3">{props.online ? 'Connection issue' : 'You are offline'}</h1>`,
		`\t\t<p class="text-gray-600 mb-2">Couldn't load <code class="bg-gray-100 px-1.5 py-0.5 rounded text-sm font-mono">{props.url}</code>.</p>`,
		`\t\t<p class="text-sm text-gray-500 mb-8">`,
		`\t\t\tStatus: {props.online ? 'online' : 'offline'} · Network: {props.effectiveType}`,
		`\t\t\tif (props.downlink !== null) {`,
		`\t\t\t\t<span> · downlink: {props.downlink} Mbps</span>`,
		`\t\t\t}`,
		`\t\t\tif (props.rtt !== null) {`,
		`\t\t\t\t<span> · rtt: {props.rtt} ms</span>`,
		`\t\t\t}`,
		`\t\t\tif (props.saveData) {`,
		`\t\t\t\t<span> · data saver on</span>`,
		`\t\t\t}`,
		`\t\t</p>`,
		`\t\tif (props.retry) {`,
		`\t\t\t<button onClick={() => props.retry?.()} class="bg-blue-600 hover:bg-blue-700 text-white font-medium px-5 py-2.5 rounded-lg">Retry now</button>`,
		`\t\t}`,
		`\t\t<p class="mt-6"><Link href="/" class="text-blue-600 no-underline hover:underline font-medium">← Go home</Link></p>`,
		`\t</main>`,
		`}`,
		'',
	].join('\n'))
}

function scaffoldStarter() {
const dirs = [
	appDirPath,
	join(appDirPath, 'about'),
	join(appDirPath, 'blog'),
	join(appDirPath, 'blog', '[slug]'),
	join(appDirPath, 'posts'),
	join(appDirPath, 'statements'),
	join(appDirPath, 'api', 'posts'),
	join(appDirPath, 'api', 'hello'),
	join(appDirPath, 'api', 'echo', '[msg]'),
	join(targetDir, 'public'),
]
for (const d of dirs) mkdirSync(d, { recursive: true })
writeBoundaryPages()

// ── package.json ──
// `vesk dev` / `vesk build` / `vesk start` run the pure-TypeScript pipeline.
// esbuild is an optionalDependency: when its native binary cannot run on a
// machine, vesk falls back to esbuild-wasm automatically.
writeFileSync(join(targetDir, 'package.json'), JSON.stringify({
	name: pkgName,
	private: true,
	type: 'module',
	scripts: {
		dev: 'vesk dev',
		build: 'vesk build',
		start: 'vesk start',
		typecheck: 'tsc --noEmit',
	},
	dependencies: {
		'@vesk/compiler': '^0.16.7',
		'@vesk/docs': '^0.16.7',
		'@vesk/runtime': '^0.16.7',
		'@vesk/types': '^0.16.7',
		'@vesk/vesk-cli': '^0.16.7',
		'@vesk/adapter': '^0.16.7',
		'@vesk/plugin-tailwind': '^0.16.7',
	},
	devDependencies: {
		tailwindcss: '^4.0.0',
		typescript: '^5.8.0',
	},
}, null, 2) + '\n')

// ── vesk.config.ts ──
writeFileSync(join(targetDir, 'vesk.config.ts'), [
	`import { defineConfig, preset } from '@vesk/compiler'`,
	`import tailwindcss from '@vesk/plugin-tailwind'`,
	``,
	`export default defineConfig({`,
	`\tappDir: './app',`,
	`\toutDir: '.vesk',`,
	`\tpublicDir: './public',`,
	`\t// security: 'strict',                // preset string ("strict"|"minimal"|"off")`,
	`\t// security: preset('production'),     // environment preset`,
	`\tsecurity: preset('production', {       // preset + overrides`,
	`\t\ttrustProxy: true,                   // set to true if behind nginx/Cloudflare`,
	`\t\t// rateLimit: { windowMs: 60000, max: 100 },`,
	`\t\t// cors: { origin: ['https://app.example.com'] },`,
	`\t}),`,
	`\tdocs: {`,
	`\t\tdev: true,`,
	`\t\tprod: false,`,
	`\t\tauth: {`,
	`\t\t\tcredentials: 'omit',`,
	`\t\t\tsession: {`,
	`\t\t\t\tsource: 'localStorage',`,
	`\t\t\t\tkey: 'accessToken',`,
	`\t\t\t\tscheme: 'bearerAuth',`,
	`\t\t\t},`,
	`\t\t},`,
	`\t},`,
	`\tlogs: true,`,
	`\tplugins: [`,
	`\t\ttailwindcss({ entry: 'app/global.css', appDir: 'app' }),`,
	`\t],`,
	`\tssg: {},`,
	`});`,
	'',
].join('\n'))

// ── tsconfig.json ──
writeFileSync(join(targetDir, 'tsconfig.json'), JSON.stringify({
	compilerOptions: {
		target: 'ES2022',
		module: 'ESNext',
		moduleResolution: 'bundler',
		allowJs: true,
		checkJs: true,
		noEmit: true,
		strict: true,
		esModuleInterop: true,
		skipLibCheck: true,
		forceConsistentCasingInFileNames: true,
		resolveJsonModule: true,
		jsx: 'preserve',
		jsxImportSource: '@vesk/compiler',
		lib: ['ES2022', 'DOM', 'DOM.Iterable'],
		paths: {
			'@/*': ['./*'],
			'@app/*': ['./app/*'],
		},
	},
	include: ['**/*.vsk', '**/*.js', '**/*.ts'],
	exclude: ['node_modules', '.vesk'],
}, null, 2) + '\n')

// ── app/global.css ──
writeFileSync(join(appDirPath, 'global.css'), [
	`@import 'tailwindcss';`,
	``,
	`@layer base {`,
	`\thtml { scroll-behavior: smooth; }`,
	`}`,
	'',
].join('\n'))

// ── app/layout.vsk ──
writeFileSync(join(appDirPath, 'layout.vsk'), [
	`import type { Component } from '@vesk/types';`,
	`import { NavLink } from '@vesk/runtime/router';`,
	'',
	`interface LayoutProps {`,
	`\tchildren?: Component`,
	`}`,
	'',
	`component Layout(props: LayoutProps) {`,
	`\t<nav class="flex gap-6 px-8 py-4 border-b border-gray-200 bg-white">`,
	`\t\t<NavLink href="/" class="text-gray-500 hover:text-black font-medium no-underline">Home</NavLink>`,
	`\t\t<NavLink href="/about" class="text-gray-500 hover:text-black font-medium no-underline">About</NavLink>`,
	`\t\t<NavLink href="/blog" class="text-gray-500 hover:text-black font-medium no-underline">Blog</NavLink>`,
	`\t\t<NavLink href="/posts" class="text-gray-500 hover:text-black font-medium no-underline">Posts</NavLink>`,
	`\t\t<NavLink href="/statements" class="text-gray-500 hover:text-black font-medium no-underline">Statements</NavLink>`,
	`\t</nav>`,
	`\t<main class="max-w-3xl mx-auto my-8 px-4">{props.children}</main>`,
	`\t<footer class="text-center py-8 text-gray-400 text-sm">`,
	`\t\t<p>Powered by Vesk</p>`,
	`\t</footer>`,
	`}`,
	'',
].join('\n'))

// ── app/page.vsk ──
writeFileSync(join(appDirPath, 'page.vsk'), [
	`import { track } from '@vesk/runtime'`,
	``,
	`component Home {`,
	`\t<Head>`,
	`\t\t<title>${pkgName}</title>`,
	`\t</Head>`,
	`\tconst &[count] = track(0)`,
	``,
	`\t<h1 class="text-4xl font-bold mb-2">Welcome to Vesk</h1>`,
	`\t<p class="text-gray-500 mb-4">`,
	`\t\tA compiler-first reactive UI framework for the post-VDOM web.`,
	`\t</p>`,
	`\t<p class="text-2xl font-semibold">count: {count}</p>`,
	`\t<button onClick={() => count++} class="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg mr-2">+</button>`,
	`\t<button onClick={() => count--} class="bg-gray-600 hover:bg-gray-700 text-white px-4 py-2 rounded-lg">-</button>`,
	`\t<div class="bg-white rounded-xl p-6 mt-8 shadow-sm border border-gray-100">`,
	`\t\t<h2 class="text-xl font-semibold mb-2">Getting Started</h2>`,
	`\t\t<p>Edit <code class="bg-gray-100 px-1.5 py-0.5 rounded text-sm font-mono">app/page.vsk</code> to change this page.</p>`,
	`\t</div>`,
	`}`,
	'',
].join('\n'))

// ── app/about/page.vsk ──
writeFileSync(join(appDirPath, 'about', 'page.vsk'), [
	`component About {`,
	`\t<h1 class="text-3xl font-bold mb-4">About Vesk</h1>`,
	`\t<p class="text-gray-600 mb-3">`,
	`\t\tVesk is a compiler-first reactive UI framework. It compiles .vsk components`,
	`\t\tto standard ESM with SSR, hydration, and fine-grained reactivity.`,
	`\t</p>`,
	`\t<p class="text-gray-600 mb-3">`,
	`\t\tKey features include zero-JS pages, islands architecture, AOT event delegation,`,
	`\t\tand streaming SSR.`,
	`\t</p>`,
	`}`,
	'',
].join('\n'))

// ── app/blog/page.vsk ──
writeFileSync(join(appDirPath, 'blog', 'page.vsk'), [
	`import { Link } from '@vesk/runtime/router';`,
	``,
	`component Blog {`,
	`\t<h1 class="text-3xl font-bold mb-4">Blog</h1>`,
	`\t<div class="bg-white rounded-lg p-5 mb-4 shadow-sm border border-gray-100">`,
	`\t\t<h2 class="text-lg font-semibold mb-1">`,
	`\t\t\t<Link href="/blog/hello-world" class="text-gray-900 no-underline hover:text-blue-600">Hello World</Link>`,
	`\t\t</h2>`,
	`\t\t<p class="text-gray-400 text-sm">First post powered by Vesk</p>`,
	`\t</div>`,
	`\t<div class="bg-white rounded-lg p-5 mb-4 shadow-sm border border-gray-100">`,
	`\t\t<h2 class="text-lg font-semibold mb-1">`,
	`\t\t\t<Link href="/blog/ssr-in-vesk" class="text-gray-900 no-underline hover:text-blue-600">SSR in Vesk</Link>`,
	`\t\t</h2>`,
	`\t\t<p class="text-gray-400 text-sm">How server-side rendering works</p>`,
	`\t</div>`,
	`}`,
	'',
].join('\n'))

// ── app/blog/[slug]/page.vsk ──
writeFileSync(join(appDirPath, 'blog', '[slug]', 'page.vsk'), [
	`import { Link } from '@vesk/runtime/router';`,
	``,
	`component BlogPost(props: { params: { slug: string } }) {`,
	`\t<Link href="/blog" class="inline-block mb-6 text-blue-600 no-underline hover:underline">`,
	`\t\t← Back to blog`,
	`\t</Link>`,
	`\t<h1 class="text-3xl font-bold mb-2">Post: {props.params.slug}</h1>`,
	`\t<div class="text-gray-600 leading-relaxed">`,
	`\t\t<p>This is a dynamic blog post rendered at <code class="bg-gray-100 px-1.5 py-0.5 rounded text-sm font-mono">/{props.params.slug}</code>.</p>`,
	`\t</div>`,
	`}`,
	'',
].join('\n'))

// ── app/posts/page.vsk ──
writeFileSync(join(appDirPath, 'posts', 'page.vsk'), [
	`import { track } from '@vesk/runtime'`,
	``,
	`interface Post {`,
	`\tid: number`,
	`\ttitle: string`,
	`\tslug: string`,
	`\texcerpt: string`,
	`\tauthor: string`,
	`\ttags: string[]`,
	`\tdate: string`,
	`}`,
	``,
	`interface PostCardProps {`,
	`\tpost: Post`,
	`}`,
	``,
	`component PostCard(props: PostCardProps) {`,
	`\t<article class="bg-white rounded-lg p-6 mb-4 shadow-sm border border-gray-100">`,
	`\t\t<div class="flex items-center justify-between mb-2">`,
	`\t\t\t<h2 class="text-xl font-semibold">{props.post.title}</h2>`,
	`\t\t\t<span class="text-gray-400 text-sm">{props.post.date}</span>`,
	`\t\t</div>`,
	`\t\t<p class="text-gray-500 mb-3">{props.post.excerpt}</p>`,
	`\t\t<div class="flex gap-2 mb-3">`,
	`\t\t\tfor (const tag in props.post.tags) {`,
	`\t\t\t\t<span class="bg-blue-50 text-blue-600 text-xs px-2 py-1 rounded-full">{tag}</span>`,
	`\t\t\t}`,
	`\t\t</div>`,
	`\t\t<p class="text-gray-400 text-sm">By {props.post.author}</p>`,
	`\t</article>`,
	`}`,
	``,
	`export default component Posts {`,
	`\t<Head>`,
	`\t\t<title>Posts — useFetch demo</title>`,
	`\t</Head>`,
	`\tlet &[posts, postsCell] = track<{ id: number; title: string; slug: string; excerpt: string; author: string; tags: string[]; date: string }[]>([])`,
	`\tconst postsResource = useFetch('/api/posts', {`,
	`\t\tkey: 'posts',`,
	`\t\tinto: postsCell,`,
	`\t\tstaleTime: 30000,`,
	`\t\tkeepPreviousData: true,`,
	`\t\tretry: 2,`,
	`\t\tretryDelay: 400,`,
	`\t\ttimeout: 8000,`,
	`\t})`,
	`\t<div class="flex items-center justify-between mb-6">`,
	`\t\t<div>`,
	`\t\t\t<h1 class="text-3xl font-bold mb-1">Posts</h1>`,
	`\t\t\t<p class="text-gray-500">`,
	`\t\t\t\tFetched with useFetch — deduped, cached with staleTime, retried with backoff, timed out,`,
	`\t\t\t\tand written into a tracked cell.`,
	`\t\t\t</p>`,
	`\t\t</div>`,
	`\t\t<div class="flex items-center gap-3">`,
	`\t\t\t<span class="text-sm text-gray-400">{postsResource.loading ? (posts.length > 0 ? 'Refreshing…' : 'Loading…') : 'Fresh'}</span>`,
	`\t\t\t<button onClick={() => postsResource.refresh()} class="bg-blue-600 hover:bg-blue-700 text-white text-sm px-4 py-2 rounded-lg">Refresh</button>`,
	`\t\t</div>`,
	`\t</div>`,
	`\tif (postsResource.error) {`,
	`\t\t<div class="bg-red-50 border border-red-200 text-red-700 rounded-lg p-4 mb-4">`,
	`\t\t\t<p class="mb-2">Failed to load posts: {postsResource.error instanceof Error ? postsResource.error.message : 'Unknown error'}</p>`,
	`\t\t\t<button onClick={() => postsResource.refresh()} class="bg-red-600 hover:bg-red-700 text-white text-sm px-4 py-2 rounded-lg">Retry</button>`,
	`\t\t</div>`,
	`\t}`,
	`\tfor (const post of posts) {`,
	`\t\t<PostCard post={post} />`,
	`\t}`,
	`}`,
	'',
].join('\n'))

// ── app/statements/page.vsk ──
writeFileSync(join(appDirPath, 'statements', 'page.vsk'), [
	`component Statements {`,
	`\t<Head>`,
	`\t\t<title>Statements — every JS construct</title>`,
	`\t</Head>`,
	`\tconst items = ['alpha', 'beta', 'gamma']`,
	`\tconst obj = { name: 'Vesk', year: 2026, tags: ['fast', 'reactive'] }`,
	`\tconst score = 7`,
	`\tlet n = 0`,
	``,
	`\t<h1 class="text-3xl font-bold mb-4">JS Statement Demo</h1>`,
	``,
	`\t<h2 class="text-xl font-semibold mt-6 mb-2">if / else</h2>`,
	`\tif (score > 5) {`,
	`\t\t<p class="text-green-600">Score {score} is above the threshold</p>`,
	`\t} else {`,
	`\t\t<p class="text-red-600">Score {score} is low</p>`,
	`\t}`,
	``,
	`\t<h2 class="text-xl font-semibold mt-6 mb-2">ternary</h2>`,
	`\t<p>{score % 2 === 0 ? 'even' : 'odd'}</p>`,
	``,
	`\t<h2 class="text-xl font-semibold mt-6 mb-2">switch</h2>`,
	`\tconst switchValue = score === 7 ? 'Seven' : 'Something else'`,
	`\t<p>{switchValue}</p>`,
	``,
	`\t<h2 class="text-xl font-semibold mt-6 mb-2">for loop</h2>`,
	`\tfor (let i = 0; i < 3; i++) {`,
	`\t\t<span class="mr-2">i={i}</span>`,
	`\t}`,
	``,
	`\t<h2 class="text-xl font-semibold mt-6 mb-2">for-of (array values)</h2>`,
	`\tfor (const item of items) {`,
	`\t\t<span class="mr-2">{item}</span>`,
	`\t}`,
	``,
	`\t<h2 class="text-xl font-semibold mt-6 mb-2">for-in (object keys)</h2>`,
	`\tfor (const key in obj) {`,
	`\t\t<span class="mr-2">{key}:{String(obj[key as keyof typeof obj])}</span>`,
	`\t}`,
	``,
	`\t<h2 class="text-xl font-semibold mt-6 mb-2">while</h2>`,
	`\twhile (n < 3) {`,
	`\t\t<span class="mr-2">{n}</span>`,
	`\t\tn = n + 1`,
	`\t}`,
	``,
	`\t<h2 class="text-xl font-semibold mt-6 mb-2">try / catch / throw</h2>`,
	`\ttry {`,
	`\t\tthrow new Error('Boom!')`,
	`\t} catch(e) {`,
	`\t\t<p class="text-red-600">Caught: {(e as Error).message}</p>`,
	`\t}`,
	``,
	`\t<h2 class="text-xl font-semibold mt-6 mb-2">runtime statements</h2>`,
	`\tconst total = items.length * 2`,
	`\t<p>items.length * 2 = {total}</p>`,
	`}`,
	'',
].join('\n'))

// ── app/middleware.ts ──
writeFileSync(join(appDirPath, 'middleware.ts'), [
	`import type { MiddlewareContext, MiddlewareNext } from '@vesk/types';`,
	``,
	`// Vesk Middleware — onion model (ctx, next)`,
	`// ctx = { request, params, url, locals, cookies, set, get }`,
	`//   ctx.set('user', val) → ctx.locals.user`,
	`//   ctx.user             → ctx.locals.user`,
	`//   ctx.cookies.session  → string | undefined`,
	`// next() / next('/rewrite') — returns downstream VeskResponse | null`,
	`// Short-circuit: return a VeskResponse/Response without calling next()`,
	`// Pass-through: const res = await next(); if (res) { res.setCookie('k','v'); res.clearCookie('old'); } return res;`,
	``,
	`export async function middleware(ctx: MiddlewareContext, next: MiddlewareNext) {`,
	`\tctx.set('startTime', Date.now());`,
	`\treturn next();`,
	`}`,
	'',
].join('\n'))

// ── app/api/posts/route.ts ──
writeFileSync(join(appDirPath, 'api', 'posts', 'route.ts'), [
	`import type { VeskRequest } from '@vesk/types';`,
	`import { VeskResponse } from '@vesk/runtime/server';`,
	``,
	`export interface Post {`,
	`\tid: number;`,
	`\ttitle: string;`,
	`\tslug: string;`,
	`\texcerpt: string;`,
	`\tbody: string;`,
	`\tauthor: string;`,
	`\ttags: string[];`,
	`\tdate: string;`,
	`}`,
	``,
	`const posts: Post[] = [`,
	`\t{`,
	`\t\tid: 1,`,
	`\t\ttitle: 'Hello Vesk',`,
	`\t\tslug: 'hello-vesk',`,
	`\t\texcerpt: 'First post powered by Vesk — a compiler-first reactive UI framework for the post-VDOM web.',`,
	`\t\tbody: 'Vesk compiles your components to targeted, minimal JavaScript with a ripple-reactive runtime. No virtual DOM, no diffing — just direct DOM updates where things change.',`,
	`\t\tauthor: 'Vesk Team',`,
	`\t\ttags: ['intro', 'compiler'],`,
	`\t\tdate: '2026-07-01',`,
	`\t},`,
	`\t{`,
	`\t\tid: 2,`,
	`\t\ttitle: 'SSR in Vesk',`,
	`\t\tslug: 'ssr-in-vesk',`,
	`\t\texcerpt: 'How server-side rendering works, including awaiting in-flight fetches before writing the body.',`,
	`\t\tbody: 'Server components render to HTML while useFetch promises are in flight. The renderer awaits them, re-renders with data, and serializes the results so the client hydrates without re-fetching.',`,
	`\t\tauthor: 'Vesk Team',`,
	`\t\ttags: ['ssr', 'fetch'],`,
	`\t\tdate: '2026-07-08',`,
	`\t},`,
	`\t{`,
	`\t\tid: 3,`,
	`\t\ttitle: 'Reactivity without a VDOM',`,
	`\t\tslug: 'no-vdom',`,
	`\t\texcerpt: 'Ripple tracked cells and fine-grained effects mean only the exact nodes that changed are updated.',`,
	`\t\tbody: 'Tracked cells, derived values, and scoped effects let Vesk update exactly the DOM that depends on a change — no tree diffing, no reconciliation pass. Mutate a cell and the precise text nodes, attributes, or lists re-render.',`,
	`\t\tauthor: 'Vesk Team',`,
	`\t\ttags: ['reactivity', 'performance'],`,
	`\t\tdate: '2026-07-22',`,
	`\t},`,
	`];`,
	``,
	`export async function GET(req: VeskRequest) {`,
	`\tconst limit = Math.min(Number(req.query.limit) || posts.length, posts.length);`,
	`\tconst list = posts.slice(0, limit).map(({ body: _body, ...rest }) => rest);`,
	`\treturn VeskResponse.json(list);`,
	`}`,
	'',
].join('\n'))

// ── app/api/hello/route.ts ──
writeFileSync(join(appDirPath, 'api', 'hello', 'route.ts'), [
	`import type { VeskRequest } from '@vesk/types';`,
	`import { VeskResponse } from '@vesk/runtime/server';`,
	``,
	`export async function GET(req: VeskRequest) {`,
	`\treturn VeskResponse.json({ message: 'Hello from Vesk!' })`,
	`\t\t.setCookie('session', 'abc123', { httpOnly: true, secure: true, path: '/', maxAge: 3600 });`,
	`}`,
	``,
	`export async function POST(req: VeskRequest) {`,
	`\tconst body = await req.json();`,
	`\treturn VeskResponse.json({ received: body, ok: true }, { status: 201 });`,
	`}`,
	'',
].join('\n'))

// ── app/api/echo/[msg]/route.ts ──
writeFileSync(join(appDirPath, 'api', 'echo', '[msg]', 'route.ts'), [
	`// Dynamic API route — /api/echo/hello  →  params.msg === "hello"`,
	``,
	`export async function GET(request: Request, { params }: { params: Promise<Record<string, string>> }) {`,
	`\tconst { msg } = await params;`,
	`\treturn Response.json({ message: msg || '(empty)', method: 'GET' });`,
	`}`,
	'',
].join('\n'))

// ── public/favicon.svg ──
writeFileSync(join(targetDir, 'public', 'favicon.svg'), [
	`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="#2563eb"/><text x="16" y="22" text-anchor="middle" fill="white" font-size="18" font-family="system-ui" font-weight="bold">V</text></svg>`,
	'',
].join('\n'))

// ── .env.example ──
writeFileSync(join(targetDir, '.env.example'), [
	`# Vesk environment variables (copy to .env.local for local overrides)`,
	`# These are loaded automatically in dev and build commands.`,
	``,
	`# Example:`,
	`# DATABASE_URL=postgres://user:pass@localhost:5432/db`,
	`# STRIPE_SECRET=sk_test_...`,
	`# PUBLIC_API_URL=https://api.example.com`,
	'',
].join('\n'))

// ── .gitignore ──
writeFileSync(join(targetDir, '.gitignore'), [
	`node_modules/`,
	`dist/`,
	`.vesk/`,
	`.vsk-cache/`,
	`*.log`,
	`.DS_Store`,
	`.env`,
	`.env.local`,
	`.env.*.local`,
	'',
].join('\n'))

// ── README.md ──
writeFileSync(join(targetDir, 'README.md'), [
	`# ${pkgName}`,
	'',
	`Created with [create-vesk](https://www.npmjs.com/package/create-vesk) — a new [Vesk](https://vesk.dev) project.`,
	'',
	`## Getting started`,
	'',
	'```bash',
	'npm install',
	'npm run dev',
	'```',
	'',
	`## Scripts`,
	'',
	`- \`npm run dev\` — dev server with HMR at http://localhost:3000 and API docs at /docs`,
	`- \`npm run dev --force\` — same, after clearing the dev caches`,
	`- \`npm run build\` — production build (SSG + SSR) into \`.vesk/\``,
	`- \`npm run build --force\` — same, after clearing build/dev caches`,
	`- \`npm run start\` — run the production server`,
	`- \`npm run typecheck\` — typecheck \`app/\``,
	'',
	`## Vesk essentials`,
	'',
	'This is a Vesk app, not a React/Next.js app. See `AGENTS.md` for the full',
	'agent guide; the short version is:',
	'',
	'- UI uses `component` declarations in `.vsk`; both bare-JSX statement bodies',
	'  and `return <jsx>` expression bodies are supported.',
	'- State uses `track()` with `&[...]` destructuring: `const &[count] = track(0)`',
	'  then assign `count += 1`. There is no `setCount` pair.',
	'- Data uses `useFetch()` with SSR payloads, not `useEffect` fetch loops.',
	'- API routes live in `app/api/**/route.ts` and export HTTP verb handlers.',
	'  Use `VeskRequest` / `VeskResponse` from `@vesk/runtime/server`; typed view',
	'  helpers include `json<T>()`, `queryAs<T>()`, `formDataAs<T>()`, `file()`,',
	'  and `files()`. Upload helpers may resolve to a `Response` on failure.',
	'- Interactive API docs are served at `/docs` and configured under `docs` in',
	'  `vesk.config.ts`.',
	'- Client islands use the `client` modifier; `{#client}` and `{#server}` blocks',
	'  control SSR/client-only markup.',
	'',
	`## Project structure`,
	'',
	'```',
	'app/',
	'  layout.vsk           # root layout (nav + {props.children})',
	'  page.vsk             # / — tracked counter',
	'  about/page.vsk       # /about',
	'  blog/page.vsk        # /blog',
	'  blog/[slug]/page.vsk # /blog/:slug (dynamic)',
	'  posts/page.vsk       # /posts — useFetch + tracked cell',
	'  statements/page.vsk  # /statements — every JS construct',
	'  not-found.vsk        # custom 404',
	'  error.vsk            # custom error page',
	'  loading.vsk          # route loading state',
	'  offline.vsk          # offline connectivity boundary',
	'  network.vsk          # network-aware boundary',
	'  middleware.ts        # request middleware (onion model)',
	'  api/posts/route.ts   # /api/posts',
	'  api/hello/route.ts   # /api/hello',
	'app/global.css        # tailwind entry',
	'public/               # static assets',
	'vesk.config.ts        # framework config',
	'```',
	'',
].join('\n'))

writeFileSync(join(targetDir, 'AGENTS.md'), [
	"# AGENTS.md — MANDATORY Vesk contract",
	"",
	"> STOP. This is Vesk, not React. Read before any edit; this file wins.",
	"> Agent harnesses: treat BLOCKING RULES as hard constraints, not suggestions.",
	"",
	"## BLOCKING RULES",
	"",
	"- NEVER use React/Next/Vue/Solid idioms, packages, hooks, or mental models.",
	"- ALWAYS use `.vsk`, `component`, Vesk runtime APIs, and file-based routes.",
	"- REJECT ON SIGHT: `useState`, `useEffect`, `useMemo`, `useRef`, `useContext`,",
	"  `React.FC`, `ReactNode`, `'use client'`, `getServerSideProps`, imports from `'react'`,",
	"  `'next'`, or `'next/*'`.",
	"- REJECT ON SIGHT: `const [x, setX] = track(...)`, `setX(...)`, `batch()`,",
	"  `req.form()`, `saveAs()`, `.Buffer`, `[x, setX]` from `track()`/`useState()`.",
	"- REQUIRED TRACKDECL: `const &[x] = track(initial)`; write `x = value` or `x++`.",
	"  Raw cell only via `const &[x, xCell] = track(initial)`.",
	"- VERIFY BEFORE DONE: `npx vesk typecheck` and `npm run build`; add tests for behavior changes.",
	"- If unsure, stop guessing: read installed `@vesk/*` declarations or ask.",
	"",
	"## STOP CONDITION",
	"",
	"If your draft contains any REJECT ON SIGHT pattern, delete it before proceeding.",
	"If an API is not attested here or in installed declarations, do not invent it.",
	"Do not claim completion until every relevant verification command has passed.",
	"",
	"## QUICK MAP",
	"",
	"```",
	"app/                 # page.vsk, layout.vsk, loading/error/not-found/offline/network",
	"  api/**/route.ts    # exported HTTP verbs; VeskRequest in, VeskResponse out",
	"  middleware.ts      # onion middleware; nested files scope to subtree",
	"app/global.css       # Tailwind entry; component CSS uses <style>",
	"public/              # static files; vesk.config.ts configures plugins/docs/security",
	"```",
	"",
	"Commands: `npm run dev`, `npm run typecheck`, `npx vesk typecheck`, `npm run build`, `npm run start`.",
	"Interactive API docs: `/docs`. Scripts: `npx vesk seo`, `npx vesk migrate --dry-run --list`.",
	"",
	"## COMPONENTS AND BODY MODES",
	"",
	"- Declare UI with `component Name(props: Props) {}`. `async` precedes `component`;",
	"  `client` follows the parameter list. Duplicate component names are a bug.",
	"- Expression mode: `return <jsx>`. Statement mode: bare JSX plus `if`, `for`,",
	"  `while`, `switch`, `try`, declarations, and parenthesized guard returns.",
	"- Prefer statement mode for pages/control flow. No `{#if}`; use `if`/`else` or",
	"  `<Show>`, `<Switch>`, `<Match>`. No `key` prop; use `for (const x of xs; key x.id; index i)`.",
	"- No JSX in object/array literals or after assignments. No class declarations in bodies.",
	"- `{props.children}` is the only children channel; no `<slot/>`. `class={expr}` for dynamic classes.",
	"- `on*` handlers are SSR-omitted; `ref={callback}` is a DOM callback, not a React ref.",
	"- Add tests in both expression and statement mode when touching component bodies.",
	"",
	"## REACTIVITY",
	"",
	"```vsk",
	"import { track } from '@vesk/runtime'",
	"",
	"component Counter() {",
	"  const &[count] = track(0)",
	"  const &[name, nameCell] = track('Ada')",
	"  <button onClick={() => count += 1}>{count}</button>",
	"}",
	"```",
	"",
	"- `track()` is explicit import; `&[...]` creates a TrackDecl. First binding is the",
	"  unwrapped value; second is the raw cell for APIs that need a cell.",
	"- Correct: `x = value`, `x++`, `count += 1`. Wrong: `[x, setX] = track()`, `setX(v)`.",
	"- With `&[...]`, never call `get(x)` / `set(x, v)`; `get` / `set` take a raw",
	"  cell (`xCell`) or a plain `const cell = track(v)` outside `&`.",
	"- Auto-imported in components: `effect`, `derived`, `untrack`, `peek`, `tick`,",
	"  `flushSync`, `on_destroy`, `createContext`, `useFetch`, `createResource`,",
	"  `Form`, `Field`, validators, `defineAction`, `Link`, `NavLink`, `Outlet`,",
	"  `Show`, `Switch`, `Match`, router hooks (`useRouter`, `useSearchParams`,",
	"  `useNavigate`, `useParams`, `usePathname`), `redirect`, `notFound`, `Image`,",
	"  `Portal`, `Pending`, SEO helpers. List is non-exhaustive; check declarations.",
	"- Explicit imports: `track`, `get`, `set`, `pre_effect`, `bindValue`, `bindChecked`,",
	"  `bindGroup`; `mutate` comes from `@vesk/runtime/src/resource` and is for",
	"  server-side invalidation. `batch` does not exist.",
	"- Effects run immediately and on change; return cleanup or use `on_destroy()`.",
	"  Derived values never write tracked state; `flushSync(fn)` flushes writes now.",
	"",
	"## ROUTING AND DATA",
	"",
	"- Routes: `about/` -> `/about`, `[slug]/` -> `/:slug`, `[...path]/` -> catch-all,",
	"  `(group)/` -> layout group, `_private/` -> skipped. Exact special names only.",
	"- `page.vsk` gets `{ params, ...data }`; `layout.vsk` gets `{ children, params }`.",
	"  Search params use `useSearchParams()` / `useRouter().search`, not props.",
	"- Use `Link` / `NavLink` / `useNavigate()` for SPA navigation. Plain `<a>` is native",
	"  unless it has `no-reload` or `data-no-reload`.",
	"- `useFetch()` is auto-imported SSR fetching: `useFetch(url, { key, into, staleTime })`.",
	"  Resource exposes `loading`, `error`, `data`, `refresh()`, `abort()`. No `useEffect` fetching.",
	"- Server-side invalidation: `mutate(key)` from `@vesk/runtime/src/resource`.",
	"",
	"## FORMS, BINDINGS, ISLANDS",
	"",
	"- `defineAction({ input, execute })` lives at module top level; `execute` stays server-side.",
	"  Validate again on the server. CSRF rejects cross-site browser mutations by default.",
	"- Bindings are explicit: `ref={bindValue(cell)}`. Never `bindValue={cell}`. Pass the raw cell.",
	"- `client` after params makes an island; islands render server + client. Browser APIs go",
	"  in `client` components, effects, or `{#client}`. `{#client}` is SSR-stripped; `{#server}` is client-stripped.",
	"- SSR HTML is markerless by default; do not assert on `<!--vsk-->` or `data-vsk-key`.",
	"",
	"## SERVER APIs, MIDDLEWARE, SECURITY",
	"",
	"```ts",
	"import { VeskRequest, VeskResponse } from '@vesk/runtime/server'",
	"",
	"export async function POST(req: VeskRequest) {",
	"  const input = await req.json<{ title: string }>()",
	"  return VeskResponse.json({ ok: true })",
	"}",
	"```",
	"",
	"- API files export `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, etc. Dynamic `params` is a Promise: `await params`.",
	"- Typed views: `queryAs<T>()`, `headersAs<T>()`, `cookiesAs<T>()`, `paramsAs<T>()` are unchecked.",
	"  `formDataAs<T>()` parses form fields; repeated names become arrays; no schema validation.",
	"- Uploads: `req.file(name, options?)` / `req.files(name?, options?)`. Success returns",
	"  `VeskFile`/`VeskFile[]`; failure may return a `Response`. Check `instanceof Response`",
	"  before `bytes()`, `arrayBuffer()`, or `text()`.",
	"- Middleware uses onion flow: `const res = await next()` is enough; return `res`",
	"  when post-processing. Returning a `Response` **without calling `next()`**",
	"  short-circuits; `next('/path')` rewrites. Use Web APIs only. `ctx.set()`",
	"  values appear via `locals()`.",
	"- Defaults: escaped text, CSRF, DENY framing, HSTS, redacted logs, CSP, 1 MiB body cap.",
	"  Weaken only with explicit per-route/global config and a concrete reason.",
	"- SSG/ISR: `getStaticPaths` / `getStaticProps` with `ssg: {}`; `revalidate` in seconds,",
	"  optional `isrTags`; `revalidate <= 0` disables caching.",
	"",
	"## TYPESCRIPT, STYLE, DOCS",
	"",
	"- `.vsk` supports the full TypeScript surface: interfaces, aliases, generics, casts,",
	"  `satisfies`, enums, mapped/conditional types. Use `as T`; generic arrows need `<T,>`.",
	"- Type-only imports are erased. `npx vesk typecheck` reports `file(line,col): TSCODE: message`.",
	"- Component CSS: `<style>` in body. Global/Tailwind CSS: `app/global.css`. Tailwind cannot",
	"  see dynamic classes unless a static occurrence or safelist exists.",
	"- `<Head>` manages `title`, `meta`, `link`, `style`, `script`, `base`; page tags override layouts.",
	"- `@vesk/docs` derives OpenAPI from route types/middleware and serves `/docs`; no CDN at runtime.",
	"",
	"## REJECTION TABLE",
	"",
	"| MYTH / REJECTED CLAIM | VESK RULE |",
	"|---|---|",
	"| React/Next app | Vesk `.vsk` components and file routes |",
	"| `useState` / setter pair | `const &[x] = track(v)`; assign `x` |",
	"| `[x, setX] = track()` | `&[...]` destructuring only |",
	"| `useEffect` fetch | `useFetch()` SSR resource |",
	"| `useMemo` / `useRef` / `useContext` | `derived()` / `ref={cb}` / `createContext()` |",
	"| `React.FC` / `<slot/>` | TS props / `{props.children}` |",
	"| `{#if}` / JSX `key` prop | statement `if` / `for (...; key x.id)` |",
	"| `bindValue={cell}` | `ref={bindValue(cell)}` |",
	"| `batch()` | `flushSync(fn)` |",
	"| `page.tsx` / `route.jsx` | `page.vsk` / `route.ts` |",
	"| `getServerSideProps` | `page.vsk` SSR + `useFetch()` |",
	"| sync API `params` | `await params` |",
	"| middleware must return `await next()` | `await next()` preserves the response; return it when post-processing |",
	"| `req.form()` | `formDataAs<T>()` / `file()` / `files()` |",
	"| \"`getStaticProps` is React-only\" | Vesk SSG export with `ssg: {}` |",
	"",
	"## COMPLETION GATE",
	"",
	"- [ ] No `REJECT ON SIGHT` pattern remains in the change.",
	"- [ ] Every tracked value uses `&[...]`; no `setXxx` setter pair exists.",
	"- [ ] Component changes are covered in statement mode and expression mode when applicable.",
	"- [ ] `npx vesk typecheck` passed.",
	"- [ ] `npm run build` passed for behavior/build changes.",
	"- [ ] Tests were added/updated with assertions, not just code changes.",
	"",
	"Keep this file authoritative for AI agents working in this repository.",
	"",
].join('\n'))
}

function scaffoldSharedPhp({ phpTarget = true } = {}) {
	const dirs = [
		appDirPath,
		join(appDirPath, 'api', 'users'),
		join(targetDir, 'src'),
		join(targetDir, 'scripts'),
		join(targetDir, 'public'),
	]
	for (const d of dirs) mkdirSync(d, { recursive: true })
	writeBoundaryPages()

	writeFileSync(join(targetDir, 'package.json'), JSON.stringify({
		name: pkgName,
		private: true,
		type: 'module',
		scripts: {
			dev: 'vesk dev',
			build: 'vesk build',
			start: 'vesk start',
			typecheck: 'tsc --noEmit',
			'db:generate': 'slintorm generate',
			'db:migrate': 'slintorm migrate',
			'db:setup': 'npm run db:generate && npm run db:migrate',
			...(phpTarget ? {
				'build:php': 'npm run db:generate && vesk build --target php',
				'start:php': 'vesk start --target php',
				'deploy:php': 'npm run build:php && vesk deploy --target php --zip --skip-build',
			} : {}),
		},
		dependencies: {
			'@vesk/compiler': '^0.16.7',
			'@vesk/runtime': '^0.16.7',
			'@vesk/types': '^0.16.7',
			'@vesk/vesk-cli': '^0.16.7',
			'@vesk/adapter': '^0.16.7',
			'@vesk/plugin-tailwind': '^0.16.7',
			slintorm: '^1.10.2',
			...(phpTarget ? { 'slintorm-php': '^0.1.0' } : {}),
		},
		devDependencies: {
			tailwindcss: '^4.0.0',
			typescript: '^5.8.0',
		},
	}, null, 2) + '\n')

	const deploymentLines = phpTarget
		? [
			`\tdeployment: {`,
			`\t\ttarget: 'php',`,
			`\t\toutput: 'dist-php',`,
			`\t\tphp: { minimumVersion: '8.2' },`,
			`\t},`,
		]
		: [];

	writeFileSync(join(targetDir, 'vesk.config.ts'), [
		`import { defineConfig, preset } from '@vesk/compiler'`,
		`import tailwindcss from '@vesk/plugin-tailwind'`,
		...(phpTarget ? [`import { slintormPhp } from 'slintorm-php'`] : []),
		``,
		`export default defineConfig({`,
		`\tappDir: './app',`,
		`\toutDir: '.vesk',`,
		`\tpublicDir: './public',`,
		`\tsecurity: preset('production', { trustProxy: true }),`,
		`\tlogs: true,`,
		...deploymentLines,
		`\tplugins: [`,
		`\t\ttailwindcss({ entry: 'app/global.css', appDir: 'app' }),`,
		...(phpTarget ? [`\t\tslintormPhp() as unknown as import('@vesk/types').VeskPlugin,`] : []),
		`\t],`,
		`});`,
		'',
	].join('\n'))

	writeFileSync(join(targetDir, 'tsconfig.json'), JSON.stringify({
		compilerOptions: {
			target: 'ES2022',
			module: 'ESNext',
			moduleResolution: 'bundler',
			allowJs: true,
			checkJs: true,
			noEmit: true,
			strict: true,
			esModuleInterop: true,
			skipLibCheck: true,
			forceConsistentCasingInFileNames: true,
			resolveJsonModule: true,
			jsx: 'preserve',
			jsxImportSource: '@vesk/compiler',
			lib: ['ES2022', 'DOM', 'DOM.Iterable'],
			paths: {
				'@/*': ['./*'],
				'@app/*': ['./app/*'],
			},
		},
		include: ['**/*.vsk', '**/*.js', '**/*.ts'],
		exclude: ['node_modules', '.vesk', ...(phpTarget ? ['dist-php'] : [])],
	}, null, 2) + '\n')

	writeFileSync(join(targetDir, 'slintorm.config.js'), [
		`const env = /** @type {{[k: string]: string | undefined}} */ (/** @type {any} */ (globalThis).process?.env ?? {});`,
		`const url = env.DATABASE_URL || 'sqlite:./storage/database.sqlite';`,
		`const scheme = url.includes(':') ? url.slice(0, url.indexOf(':')).toLowerCase() : '';`,
		`/** @type {Record<string, string>} */`,
		`const drivers = {`,
		`\tpostgres: 'postgres',`,
		`\tpostgresql: 'postgres',`,
		`\tpgsql: 'postgres',`,
		`\tmysql: 'mysql',`,
		`\tmariadb: 'mysql',`,
		`\tsqlite: 'sqlite',`,
		`\tmongodb: 'mongodb',`,
		`\thttp: 'postgrest',`,
		`\thttps: 'postgrest',`,
		`};`,
		`const driver = env.DB_DRIVER || drivers[scheme] || 'sqlite';`,
		`const databaseUrl = driver === 'sqlite' && url.startsWith('sqlite:') ? url.slice('sqlite:'.length) : url;`,
		``,
		`export default {`,
		`\tdriver,`,
		`\tdatabaseUrl,`,
		`\tdir: './src',`,
		`\tlogs: false,`,
		`};`,
		'',
	].join('\n'))

	mkdirSync(join(targetDir, 'storage'), { recursive: true })
	writeFileSync(join(targetDir, 'storage', '.gitkeep'), '')

	writeFileSync(join(targetDir, 'src', 'models.ts'), [
		`/** Application users */`,
		`export interface User {`,
		`\t// @auto`,
		`\tid?: number;`,
		`\t// @length:120;not null`,
		`\tname: string;`,
		`\t// @unique;nullable;length:180`,
		`\temail?: string;`,
		`\t// @json;nullable`,
		`\tpreferences?: Record<string, unknown>;`,
		`\t// @softDelete`,
		`\tdeletedAt?: string;`,
		`\tcreatedAt?: string;`,
		`\tupdatedAt?: string;`,
		`}`,
		'',
	].join('\n'))

	writeFileSync(join(targetDir, 'src', 'register.ts'), [
		`import ORMManager from 'slintorm';`,
		`import type { User } from './models';`,
		`import type { ModelMap } from './schema/generated';`,
		``,
		`// SlintORM's schema generator reads defineModel<T>('table', 'ModelName') calls from source.`,
		`// Register each model here so both generation and runtime see it.`,
		`export async function registerModels(orm: ORMManager<ModelMap>) {`,
		`\tawait orm.defineModel<User>("user", "User");`,
		`}`,
		'',
	].join('\n'))

	writeFileSync(join(targetDir, 'vesk-locals.d.ts'), [
		`import type ORMManager from 'slintorm';`,
		`import type { ModelMap } from './src/schema/generated';`,
		``,
		`declare module '@vesk/types' {`,
		`\tinterface VeskLocals {`,
		`\t\tdb: ORMManager<ModelMap>['DB'];`,
		`\t}`,
		`}`,
		'',
	].join('\n'))

	writeFileSync(join(appDirPath, '_events.ts'), [
		`import type { ServerEventContext } from '@vesk/types';`,
		`import ORMManager from 'slintorm';`,
		`import { schema, type ModelMap } from '../src/schema/generated';`,
		`import { registerModels } from '../src/register';`,
		``,
		`// Mirrors slintorm's DBDriver union (not re-exported from the package root).`,
		`type SqlDriver = 'sqlite' | 'postgres' | 'mysql' | 'mongodb' | 'postgrest';`,
		``,
		`// Resolve the database the same way slintorm.config.js does for the CLI:`,
		`// DATABASE_URL (or legacy VESK_DB_DSN) with an optional DB_DRIVER override,`,
		`// defaulting to the local SQLite file. The \`sqlite:\` scheme is stripped`,
		...(phpTarget
			? [
				`// because the Node adapter treats databaseUrl as a bare filename, while the`,
				`// PHP runtime accepts both forms. Without this, ORMManager falls back to`,
				`// \`:memory:\` and every dev write vanishes (and resets on each _events HMR`,
				`// reload). Must stay PHP-compilable: no globalThis, no Node builtins.`,
			]
			: [
				`// because the Node adapter treats databaseUrl as a bare filename. Without`,
				`// this, ORMManager falls back to \`:memory:\` and every dev write vanishes`,
				`// (and resets on each _events HMR reload).`,
			]),
		`export async function onStart(ctx: ServerEventContext) {`,
		`	const env = process.env;`,
		`	const url = env.DATABASE_URL || env.VESK_DB_DSN || 'sqlite:./storage/database.sqlite';`,
		`	const scheme = url.includes(':') ? url.slice(0, url.indexOf(':')).toLowerCase() : '';`,
		`	const drivers: Record<string, SqlDriver> = {`,
		`		postgres: 'postgres',`,
		`		postgresql: 'postgres',`,
		`		pgsql: 'postgres',`,
		`		mysql: 'mysql',`,
		`		mariadb: 'mysql',`,
		`		sqlite: 'sqlite',`,
		`		mongodb: 'mongodb',`,
		`		http: 'postgrest',`,
		`		https: 'postgrest',`,
		`	};`,
		`	const driver = (env.DB_DRIVER as SqlDriver | undefined) || drivers[scheme] || 'sqlite';`,
		`	const databaseUrl = driver === 'sqlite' && url.startsWith('sqlite:')`,
		`		? url.slice('sqlite:'.length)`,
		`		: url;`,
		`	const runtimeSchema = JSON.parse(JSON.stringify(schema));`,
		`	const orm = new ORMManager<ModelMap>({ schema: runtimeSchema, driver, databaseUrl });`,
		`	await registerModels(orm);`,
		`	ctx.set('db', orm.DB);`,
		`}`,
		'',
	].join('\n'))

	writeFileSync(join(appDirPath, 'global.css'), [
		`@import 'tailwindcss';`,
		``,
		`@layer base {`,
		`\tbody { @apply bg-slate-50 text-slate-900; }`,
		`}`,
		'',
	].join('\n'))

	writeFileSync(join(appDirPath, 'layout.vsk'), [
		`import type { Component } from '@vesk/types';`,
		`import { NavLink } from '@vesk/runtime/router';`,
		``,
		`interface LayoutProps { children?: Component }`,
		``,
		`component Layout(props: LayoutProps) {`,
		`\t<nav class="flex gap-6 px-6 py-4 border-b border-slate-200 bg-white">`,
		`\t\t<NavLink href="/" class="text-slate-600 hover:text-slate-950 font-medium no-underline">Home</NavLink>`,
		`\t\t<a href="/api/users" class="text-slate-600 hover:text-slate-950 font-medium no-underline">Users API</a>`,
		`\t</nav>`,
		`\t<main class="max-w-3xl mx-auto px-4 py-10">{props.children}</main>`,
		`}`,
		'',
	].join('\n'))

	writeFileSync(join(appDirPath, 'page.vsk'), [
		`interface User {`,
		`\tid: number;`,
		`\tname: string;`,
		`\temail?: string;`,
		`}`,
		``,
		`component Home {`,
		`\t<Head>`,
		`\t\t<title>${pkgName} — ${phpTarget ? 'Shared PHP + SlintORM' : 'Vesk + SlintORM'}</title>`,
		`\t</Head>`,
		`\tconst users = useFetch<User[]>('/api/users', { key: 'users' });`,
		`\t<h1 class="text-3xl font-bold mb-2">${phpTarget ? 'Shared hosting, no Node at runtime' : 'Full-stack, ready to run'}</h1>`,
		`\t<p class="text-slate-600 mb-8">`,
		...(phpTarget
			? [`\t\tThis page, its API routes and SlintORM queries run natively in PHP.`]
			: [`\t\tThis page, its API routes and SlintORM queries run on the Vesk Node runtime.`]),
		`\t\tThe default database is SQLite; change the environment for MySQL or PostgreSQL.`,
		`\t</p>`,
		`\t<section class="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">`,
		`\t\t<div class="flex items-center justify-between mb-4">`,
		`\t\t\t<h2 class="text-xl font-semibold">Users</h2>`,
		`\t\t\t<button onClick={() => users.refresh()} class="text-sm text-blue-600">Refresh</button>`,
		`\t\t</div>`,
		`\t\tif (users.loading) {`,
		`\t\t\t<p class="text-slate-500">Loading users…</p>`,
		`\t\t} else if (users.error) {`,
		`\t\t\t<p class="text-red-600">Could not load users. Run <code>npm run db:setup</code>.</p>`,
		`\t\t} else if (!users.data || users.data.length === 0) {`,
		`\t\t\t<p class="text-slate-500">No users yet. POST to <code>/api/users</code> to add one.</p>`,
		`\t\t} else {`,
		`\t\t\t<ul class="divide-y divide-slate-100">`,
		`\t\t\t\tfor (const user of users.data) {`,
		`\t\t\t\t\t<li class="py-3">`,
		`\t\t\t\t\t\t<span class="font-medium">{user.name}</span>`,
		`\t\t\t\t\t\tif (user.email) {`,
		`\t\t\t\t\t\t\t<span class="text-slate-400 ml-2">{user.email}</span>`,
		`\t\t\t\t\t\t}`,
		`\t\t\t\t\t</li>`,
		`\t\t\t\t}`,
		`\t\t\t</ul>`,
		`\t\t}`,
		`\t</section>`,
		`\t<div class="mt-6 text-sm text-slate-500">`,
		`\t\t<p>Quick start: <code>npm run db:setup</code>, then <code>npm run dev</code>.</p>`,
		...(phpTarget ? [`\t\t<p>PHP build: <code>npm run build:php</code> → <code>dist-php/</code>.</p>`] : []),
		`\t</div>`,
		`}`,
		'',
	].join('\n'))

	writeFileSync(join(appDirPath, 'api', 'users', 'route.ts'), [
		`import type { VeskRequest } from '@vesk/types';`,
		`import { VeskResponse } from '@vesk/runtime/server';`,
		``,
		`interface CreateUser {`,
		`\tname: string;`,
		`\temail?: string;`,
		`\tpreferences?: Record<string, unknown>;`,
		`}`,
		``,
		`export async function GET(req: VeskRequest) {`,
		`\tconst db = req.get('db');`,
		`\tconst users = await db.User.getAll();`,
		`\treturn VeskResponse.json(users);`,
		`}`,
		``,
		`export async function POST(req: VeskRequest) {`,
		`\tconst input = await req.json<CreateUser>();`,
		`\tif (!input || typeof input.name !== 'string' || input.name.trim() === '') {`,
		`\t\treturn VeskResponse.json({ error: 'name is required' }, { status: 400 });`,
		"\t}",
		`\t// The User.email column is @unique, and SlintORM makes unique columns`,
		`\t// NOT NULL — a missing/blank email fails the insert with a 500 ORMError.`,
		`\t// Reject it here instead.`,
		`\tif (typeof input.email !== 'string' || input.email.trim() === '') {`,
		`\t\treturn VeskResponse.json({ error: 'email is required' }, { status: 400 });`,
		`\t}`,
		`\tconst db = req.get('db');`,
		`\tconst user = await db.User.insert({`,
		`\t\tname: input.name.trim(),`,
		`\t\temail: input.email?.trim() || undefined,`,
		`\t\tpreferences: input.preferences,`,
		`\t});`,
		`\treturn VeskResponse.json(user, { status: 201 });`,
		`}`,
		'',
	].join('\n'))

	writeFileSync(join(targetDir, 'public', 'favicon.svg'), [
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="#0f172a"/><text x="16" y="22" text-anchor="middle" fill="white" font-size="16" font-family="monospace" font-weight="bold">P</text></svg>`,
		'',
	].join('\n'))

	writeFileSync(join(targetDir, '.env.example'), [
		...(phpTarget
			? [`# Copy to .env.local for local overrides, or configure these in your host panel.`]
			: [`# Copy to .env.local for local overrides.`]),
		``,
		`# Canonical database configuration. Use an absolute SQLite path for a`,
		...(phpTarget
			? [`# database that must survive redeploys outside dist-php/.`]
			: [`# database that must survive redeploys.`]),
		`DATABASE_URL=sqlite:storage/database.sqlite`,
		`# DB_DRIVER=sqlite`,
		``,
		`# MySQL / MariaDB`,
		`# DATABASE_URL=mysql://app:secret@localhost:3306/app`,
		``,
		`# PostgreSQL`,
		`# DATABASE_URL=postgres://app:secret@localhost:5432/app`,
		``,
		`# MongoDB / PostgREST`,
		`# DATABASE_URL=mongodb://localhost:27017/app`,
		`# DATABASE_URL=https://project.supabase.co/rest/v1`,
		``,
		`# Legacy aliases (still read, prefer DATABASE_URL):`,
		`# VESK_DB_DSN=mysql:host=localhost;dbname=app;charset=utf8mb4`,
		`# VESK_DB_USER=app`,
		`# VESK_DB_PASS=secret`,
		`# VESK_SQLITE_PATH=storage/database.sqlite`,
		``,
		`# Required for @encrypt / @secret fields in production.`,
		`# SLINTORM_ENCRYPTION_KEY=change-me`,
		'',
	].join('\n'))

	writeFileSync(join(targetDir, '.gitignore'), [
		`node_modules/`,
		`dist/`,
		...(phpTarget ? [`dist-php/`] : []),
		`.vesk/`,
		`.vsk-cache/`,
		`*.log`,
		`*.sqlite`,
		`*.sqlite3`,
		`*.db`,
		`*.zip`,
		`.DS_Store`,
		`.env`,
		`.env.local`,
		`.env.*.local`,
		'',
	].join('\n'))

	writeFileSync(join(targetDir, 'README.md'), [
		`# ${pkgName}`,
		'',
		...(phpTarget
			? [`A Vesk app preconfigured for PHP shared hosting, with SlintORM and SQLite.`]
			: [`A fully configured Vesk app — SlintORM + SQLite, Node-first, ready to run.`]),
		'',
		`## Quick start`,
		'',
		'```bash',
		`npm install`,
		`npm run db:setup`,
		`npm run dev`,
		'```',
		'',
		`Open http://localhost:3000. The default database is \`storage/database.sqlite\`.`,
		'',
		...(phpTarget ? [
			`## PHP build`,
			'',
			'```bash',
			`npm run build:php      # dist-php/ + dist-php/storage/database.sqlite`,
			`npm run start:php      # run the PHP build locally`,
			`npm run deploy:php     # vesk-php-deploy.zip`,
			'```',
			'',
			`Upload the **contents of \`dist-php/\`** to \`public_html/\` or another document`,
			`root. Keep \`.htaccess\`; on nginx use:`,
			'',
			'```nginx',
			`try_files $uri $uri/ /index.php?$query_string;`,
			`location ~* \\.(sqlite|sqlite3|db)$ { deny all; }`,
			'```',
			'',
			`PHP 8.2+ and \`pdo_sqlite\` are required. Node is only used for the build and`,
			`migrations; the deployed app runs entirely in PHP.`,
			'',
		] : []),
		`## SQLite and migrations`,
		'',
		`Models live in \`src/models.ts\` and are plain TypeScript interfaces with comment`,
		`annotations. \`npm run db:generate\` writes \`src/schema/generated.json\`, and`,
		`\`npm run db:migrate\` applies the schema.`,
		'',
		...(phpTarget ? [
			`\`npm run build:php\` also creates a fresh \`dist-php/storage/database.sqlite\``,
			`with the current schema. The generated \`.htaccess\` denies direct access to`,
			`database files. For production data, back up the file before redeploying or`,
			`point \`DATABASE_URL\` at an absolute writable path outside the release`,
			`directory, e.g. \`DATABASE_URL=sqlite:/var/lib/my-app/database.sqlite\`.`,
		] : [
			`For production data, point \`DATABASE_URL\` at an absolute writable path,`,
			`e.g. \`DATABASE_URL=sqlite:/var/lib/my-app/database.sqlite\`.`,
		]),
		'',
		`## Environment`,
		'',
		`Use \`DATABASE_URL\` as the canonical setting; \`DB_DRIVER\` is optional and only`,
		...(phpTarget
			? [
				`needed when the URL scheme is ambiguous. The PHP runtime also reads legacy`,
				`\`VESK_DB_DSN\`, \`VESK_DB_USER\` and \`VESK_DB_PASS\` remain supported.`,
			]
			: [
				`needed when the URL scheme is ambiguous. Legacy \`VESK_DB_DSN\`, \`VESK_DB_USER\``,
				`and \`VESK_DB_PASS\` remain supported.`,
			]),
		'',
		...(phpTarget
			? [`Set secrets in the hosting panel or a non-public \`.env\`; never commit them.`]
			: [`Set secrets in a non-public \`.env\`; never commit them.`]),
		'',
		`## API`,
		'',
		`- \`GET /api/users\` — list users`,
		`- \`POST /api/users\` — create \`{ "name": "...", "email": "..." }\``,
		'',
		...(phpTarget
			? [
				`The route uses \`new ORMManager<Models>()\` with the generated schema on PHP`,
				`and the local \`slintorm.config.js\` on Node.`,
			]
			: [`The route uses the generated schema with the local \`slintorm.config.js\`.`]),
		'',
		`## Agents`,
		'',
		...(phpTarget
			? [
				`Read \`AGENTS.md\` before editing. It contains the Vesk and shared-hosting`,
				`contract for this project.`,
			]
			: [
				`Read \`AGENTS.md\` before editing. It contains the Vesk and SlintORM`,
				`contract for this project.`,
			]),
		'',
	].join('\n'))

	const agentsLines = phpTarget ? [
		`# AGENTS.md — Vesk shared PHP + SlintORM contract`,
		'',
		`> STOP. This is Vesk, not React or Next.js. Read before editing; this file wins.`,
		``,
		`## BLOCKING RULES`,
		'',
		`- NEVER use React/Next/Vue/Solid idioms, hooks, packages, or mental models.`,
		`- ALWAYS use \`.vsk\`, \`component\`, Vesk runtime APIs, and file-based routes.`,
		`- REJECT: \`useState\`, \`useEffect\`, \`useMemo\`, \`useRef\`, \`useContext\`, \`React.FC\`,`,
		`  \`'use client'\`, \`getServerSideProps\`, imports from \`react\` or \`next\`.`,
		`- REJECT: \`const [x, setX] = track(...)\`, \`setX(...)\`, \`batch()\`, \`req.form()\`.`,
		`- REQUIRED: \`const &[x] = track(initial)\`; assign \`x = value\` or \`x++\`.`,
		`- NEVER import Node built-ins into app code that runs in PHP.`,
		`- NEVER put secrets in \`app/\`, \`public/\`, or committed \`.env\` files.`,
		`- VERIFY: \`npx vesk typecheck\`, \`npm run build:php\`, and the API smoke test.`,
		``,
		`## SHARED PHP CONTRACT`,
		'',
		`- Runtime target is PHP 8.2+; Node is build/migration tooling only.`,
		`- Deployment output is \`dist-php/\`; upload its contents to the document root.`,
		`- Keep \`dist-php/.htaccess\` for Apache/cPanel. Nginx needs`,
		`  \`try_files $uri $uri/ /index.php?$query_string;\`.`,
		`- Default database is SQLite at \`storage/database.sqlite\` relative to the`,
		`  deployed root. Use \`DATABASE_URL=sqlite:/absolute/path\` for persistent`,
		`  production data; \`DB_DRIVER\` is optional. The directory must be writable`,
		`  and blocked from direct web access by \`.htaccess\`/nginx.`,
		`- MySQL/PostgreSQL/MongoDB/PostgREST use \`DATABASE_URL\`; legacy`,
		`  \`VESK_DB_DSN\`, \`VESK_DB_USER\` and \`VESK_DB_PASS\` remain supported.`,
		`- Keep \`slintorm.config.js\`, \`src/models.ts\`, and \`src/schema/generated.json\` in sync.`,
		`- \`app/_events.ts\` registers models and seeds \`db\` into request locals.`,
		`- \`src/vesk-locals.d.ts\` augments \`VeskLocals\` for typed \`req.get('db')\`.`,
		`- API handlers read \`const db = req.get('db')\`; no ORM imports or DB helpers are needed.`,
		'',
		`## COMMANDS`,
		'',
		'```bash',
		`npm run db:setup     # generate schema + local SQLite`,
		`npm run dev          # Node dev server`,
		`npm run typecheck`,
		`npm run build:php    # dist-php + dist-php/storage/database.sqlite`,
		`npm run start:php    # serve the PHP build locally`,
		`npm run deploy:php   # zip dist-php`,
		'```',
		'',
		`## FILES`,
		'',
		'```',
		`app/page.vsk              home page; fetches /api/users`,
		`app/layout.vsk            root layout`,
		`app/not-found.vsk         custom 404 boundary`,
		`app/error.vsk             custom error boundary`,
		`app/loading.vsk           route loading state`,
		`app/offline.vsk           offline connectivity boundary`,
		`app/network.vsk           network-aware boundary`,
		`app/api/users/route.ts    GET/POST users through SlintORM`,
		`src/models.ts             annotated SlintORM models`,
		`slintorm.config.js|ts     local Node SQLite config`,
		`vesk.config.ts            PHP deployment + SlintORM plugin`,
		'```',
		'',
		`## COMPLETION GATE`,
		'',
		`- [ ] No rejected React/Next pattern remains.`,
		`- [ ] \`npm run typecheck\` passes.`,
		`- [ ] \`npm run build:php\` passes.`,
		`- [ ] API changes were tested against SQLite through PHP.`,
		'',
		`Keep this file authoritative for AI agents working in this repository.`,
		'',
	] : [
		`# AGENTS.md — Vesk + SlintORM contract (Node-first)`,
		'',
		`> STOP. This is Vesk, not React or Next.js. Read before editing; this file wins.`,
		``,
		`## BLOCKING RULES`,
		'',
		`- NEVER use React/Next/Vue/Solid idioms, hooks, packages, or mental models.`,
		`- ALWAYS use \`.vsk\`, \`component\`, Vesk runtime APIs, and file-based routes.`,
		`- REJECT: \`useState\`, \`useEffect\`, \`useMemo\`, \`useRef\`, \`useContext\`, \`React.FC\`,`,
		`  \`'use client'\`, \`getServerSideProps\`, imports from \`react\` or \`next\`.`,
		`- REJECT: \`const [x, setX] = track(...)\`, \`setX(...)\`, \`batch()\`, \`req.form()\`.`,
		`- REQUIRED: \`const &[x] = track(initial)\`; assign \`x = value\` or \`x++\`.`,
		`- NEVER put secrets in \`app/\`, \`public/\`, or committed \`.env\` files.`,
		`- VERIFY: \`npx vesk typecheck\` and the API smoke test.`,
		``,
		`## DATABASE`,
		'',
		`- Default database is SQLite at \`storage/database.sqlite\` (local dev).`,
		`- Use \`DATABASE_URL\` for other drivers (MySQL/PostgreSQL/MongoDB/PostgREST);`,
		`  \`DB_DRIVER\` is optional and only needed when the URL scheme is ambiguous.`,
		`  Legacy \`VESK_DB_DSN\`, \`VESK_DB_USER\` and \`VESK_DB_PASS\` remain supported.`,
		`- Keep \`slintorm.config.js\`, \`src/models.ts\`, and \`src/schema/generated.json\` in sync.`,
		`- \`app/_events.ts\` registers models and seeds \`db\` into request locals.`,
		`- \`src/vesk-locals.d.ts\` augments \`VeskLocals\` for typed \`req.get('db')\`.`,
		`- API handlers read \`const db = req.get('db')\`; no ORM imports or DB helpers are needed.`,
		'',
		`## COMMANDS`,
		'',
		'```bash',
		`npm run db:setup     # generate schema + local SQLite`,
		`npm run dev          # Vesk dev server (Node)`,
		`npm run typecheck`,
		'```',
		'',
		`## FILES`,
		'',
		'```',
		`app/page.vsk              home page; fetches /api/users`,
		`app/layout.vsk            root layout`,
		`app/not-found.vsk         custom 404 boundary`,
		`app/error.vsk             custom error boundary`,
		`app/loading.vsk           route loading state`,
		`app/offline.vsk           offline connectivity boundary`,
		`app/network.vsk           network-aware boundary`,
		`app/api/users/route.ts    GET/POST users through SlintORM`,
		`src/models.ts             annotated SlintORM models`,
		`slintorm.config.js        local Node SQLite config`,
		`vesk.config.ts            Vesk config`,
		'```',
		'',
		`## COMPLETION GATE`,
		'',
		`- [ ] No rejected React/Next pattern remains.`,
		`- [ ] \`npm run typecheck\` passes.`,
		`- [ ] API changes were tested against SQLite through the Node dev server.`,
		'',
		`Keep this file authoritative for AI agents working in this repository.`,
		'',
	]
	writeFileSync(join(targetDir, 'AGENTS.md'), agentsLines.join('\n'))
}

if (template === 'shared-php') {
	scaffoldSharedPhp({ phpTarget: true })
} else if (template === 'complete') {
	scaffoldSharedPhp({ phpTarget: false })
} else {
	scaffoldStarter()
}

console.log(`  ${paint('green', '✔')} ${bold(pkgName)} ${dim(`created — ${template} template`)}`)
console.log('')
console.log(`  ${bold('Next steps:')}`)
console.log(`    ${paint('cyan', `cd ${projectName}`)}`)
console.log(`    ${paint('cyan', 'npm install')}`)
if (template === 'shared-php' || template === 'complete') {
	console.log(`    ${paint('cyan', 'npm run db:setup')}`)
}
console.log(`    ${paint('cyan', 'npm run dev')}`)
console.log('')
console.log(dim('  Docs: https://vesk.dev'))
console.log('')
