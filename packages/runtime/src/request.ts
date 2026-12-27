import type {
	FormDataRecord,
	PreviousRouteInfo,
	RequestWithTypedHelpers,
	VeskFile,
	VeskHeaders,
	VeskLocals,
	VeskSingleUploadOptions,
	VeskUploadOptions,
} from '@vesk/types';
import { setSecurityOverride, getSecurityOverrides } from './security-overrides.js';
import { resolvePreviousRoute } from './previous-route.js';
import { hasUrlScheme } from './text-utils.js';

interface RequestContext {
	_request?: Request;
	params?: Record<string, string>;
	cookies?: Record<string, string>;
	locals?: VeskLocals;
	_parsedBody?: unknown;
	[k: string]: unknown;
}

function getRequest(): RequestContext | null {
	return (globalThis as Record<string, unknown>).__vesk_request as RequestContext || null;
}

function getHooks(): Record<string, Function[]> {
	if (!(globalThis as Record<string, unknown>).__vesk_hooks) (globalThis as Record<string, unknown>).__vesk_hooks = {};
	return (globalThis as Record<string, unknown>).__vesk_hooks as Record<string, Function[]>;
}

export function formDataToRecord(data: FormData): FormDataRecord {
	const out = Object.create(null) as Record<string, string | File | Array<string | File>>;
	for (const [key, value] of data.entries()) {
		const previous = out[key];
		if (previous === undefined) out[key] = value;
		else if (Array.isArray(previous)) previous.push(value);
		else out[key] = [previous, value];
	}
	return out;
}

function uploadResponse(status: number, code: string, message: string): Response {
	return new Response(JSON.stringify({ error: message, code }), {
		status,
		headers: { 'Content-Type': 'application/json' },
	});
}

const RESERVED_UPLOAD_NAMES = new Set([
	'CON', 'PRN', 'AUX', 'NUL',
	'COM1', 'COM2', 'COM3', 'COM4', 'COM5', 'COM6', 'COM7', 'COM8', 'COM9',
	'LPT1', 'LPT2', 'LPT3', 'LPT4', 'LPT5', 'LPT6', 'LPT7', 'LPT8', 'LPT9',
]);

function safeUploadName(name: string): string {
	let start = 0;
	for (let i = 0; i < name.length; i++) {
		if (name[i] === '/' || name[i] === '\\') start = i + 1;
	}
	let out = '';
	for (let i = start; i < name.length; i++) {
		const char = name[i];
		if (char === '/' || char === '\\' || char === '\0') continue;
		const code = char.charCodeAt(0);
		if (code < 32 || code === 127) continue;
		out += char;
	}
	let end = out.length;
	while (end > 0) {
		const last = out[end - 1];
		if (last === '.' || last === ' ') end--;
		else break;
	}
	out = out.slice(0, end);
	const stem = out.split('.', 1)[0].trim().toUpperCase();
	if (!out || out === '.' || out === '..' || RESERVED_UPLOAD_NAMES.has(stem)) return 'upload';
	return out;
}

function mimeAllowed(type: string, list: string[]): boolean {
	const value = type.toLowerCase();
	for (const raw of list) {
		const entry = raw.trim().toLowerCase();
		if (!entry) continue;
		if (entry.endsWith('/*')) {
			if (value.startsWith(entry.slice(0, entry.length - 1))) return true;
		} else if (entry === value) {
			return true;
		}
	}
	return false;
}

function makeVeskFile(field: string, value: File): VeskFile {
	const name = safeUploadName(value.name);
	return {
		field,
		name,
		size: value.size,
		type: value.type || 'application/octet-stream',
		bytes: async () => new Uint8Array(await value.arrayBuffer()),
		arrayBuffer: () => value.arrayBuffer(),
		text: () => value.text(),
	};
}

function checkUploadLimits(files: VeskFile[], options: VeskUploadOptions): Response | null {
	const maxFiles = options.maxFiles ?? Infinity;
	const maxFileSize = options.maxFileSize ?? Infinity;
	const maxTotalSize = options.maxTotalSize ?? Infinity;
	if (files.length > maxFiles) return uploadResponse(413, 'TOO_MANY_FILES', `Too many files (max ${maxFiles})`);
	let total = 0;
	for (const file of files) {
		total += file.size;
		if (file.size > maxFileSize) {
			return uploadResponse(413, 'FILE_TOO_LARGE', `File "${file.name}" exceeds maxFileSize (${maxFileSize} bytes)`);
		}
		if (options.allowedMimeTypes && !mimeAllowed(file.type, options.allowedMimeTypes)) {
			return uploadResponse(415, 'FILE_TYPE_NOT_ALLOWED', `File type not allowed: ${file.type}`);
		}
		if (options.allowedExtensions?.length) {
			const dot = file.name.lastIndexOf('.');
			const ext = dot === -1 ? '' : file.name.slice(dot).toLowerCase();
			const allowed = options.allowedExtensions.some((entry) => {
				const normalized = entry.trim().toLowerCase();
				return normalized === ext || normalized === ext.slice(1);
			});
			if (!allowed) return uploadResponse(415, 'FILE_TYPE_NOT_ALLOWED', `File extension not allowed: ${ext || '(none)'}`);
		}
	}
	if (total > maxTotalSize) return uploadResponse(413, 'UPLOAD_TOO_LARGE', `Upload exceeds maxTotalSize (${maxTotalSize} bytes)`);
	return null;
}

async function filesFromFormData(
	read: () => Promise<FormData>,
	name?: string,
	options: VeskUploadOptions = {},
): Promise<VeskFile[] | Response> {
	let form: FormData;
	try {
		form = await read();
	} catch (error) {
		if (error instanceof PayloadTooLargeError || (error as { status?: number } | null)?.status === 413) throw error;
		return uploadResponse(415, 'NOT_MULTIPART', 'Request body is not multipart/form-data');
	}
	const files: VeskFile[] = [];
	for (const [field, value] of form.entries()) {
		if (typeof value === 'string') continue;
		if (name !== undefined && field !== name) continue;
		files.push(makeVeskFile(field, value));
	}
	if (options.required && files.length === 0) {
		return uploadResponse(400, 'MISSING_FILE', `Upload field "${name ?? 'files'}" is required`);
	}
	return checkUploadLimits(files, options) ?? files;
}

async function fileFromFormData(
	read: () => Promise<FormData>,
	name: string,
	options: VeskSingleUploadOptions = {},
): Promise<VeskFile | Response> {
	const files = await filesFromFormData(read, name, { ...options, required: true });
	if (files instanceof Response) return files;
	if (files.length > 1) {
		return uploadResponse(400, 'MULTIPLE_FILES', `Upload field "${name}" has ${files.length} files; use req.files("${name}") instead`);
	}
	return files[0];
}

export function defineHook(name: string, fn: Function): void {
	const hooks = getHooks();
	if (!hooks[name]) hooks[name] = [];
	hooks[name].push(fn);
}

export function removeHook(name: string, fn: Function): void {
	const hooks = getHooks();
	if (!hooks[name]) return;
	hooks[name] = hooks[name].filter(h => h !== fn);
}

export async function runHooks(name: string, ...args: unknown[]): Promise<Response | undefined> {
	const hooks = getHooks()[name] || [];
	for (const fn of hooks) {
		const result = await fn(...args);
		if (result instanceof Response) return result;
	}
}

export function useParams(): Record<string, string> {
	const ctx = getRequest();
	return ctx?.params || {};
}

export function useRequest(): RequestContext | null {
	return getRequest();
}

export async function useBody(): Promise<unknown> {
	const ctx = getRequest();
	if (!ctx) {
		const err = new Error('useBody() called outside of a request context (available only in route handlers, middleware, or server actions during a Vesk request)');
		err.name = 'RequestContextError';
		throw err;
	}
	if (ctx._parsedBody !== undefined) return ctx._parsedBody;

	const req = ctx._request;
	if (!req) return null;

	const cached = req as Request & { getBody?: () => Promise<unknown> };
	if (req instanceof VeskRequest && typeof cached.getBody === 'function') {
		ctx._parsedBody = await cached.getBody();
		return ctx._parsedBody;
	}

	const ct = (req.headers.get && req.headers.get('content-type')) || '';
	try {
		if (ct.includes('json')) {
			ctx._parsedBody = await req.json();
		} else if (ct.includes('x-www-form-urlencoded')) {
			const text = await req.text();
			const obj: Record<string, string> = {};
			for (const pair of text.split('&')) {
				const [k, v] = pair.split('=').map(s => decodeURIComponent(s || ''));
				if (k) obj[k] = v;
			}
			ctx._parsedBody = obj;
		} else {
			ctx._parsedBody = await req.text();
		}
	} catch {
		ctx._parsedBody = null;
	}
	return ctx._parsedBody;
}

interface CorsOptions {
	origin?: string;
	methods?: string;
	allowedHeaders?: string;
	credentials?: boolean;
	maxAge?: number;
	exposeHeaders?: string[];
}

interface CorsMiddleware {
	(request: Request): Response | undefined;
	applyCors(response: Response): Response;
	_corsHeaders: Record<string, string>;
	_pending?: Record<string, string>;
}

export function cors(options: CorsOptions = {}): CorsMiddleware {
	const {
		origin = '*',
		methods = 'GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS',
		allowedHeaders = 'Content-Type, Authorization',
		credentials = true,
		maxAge = 86400,
		exposeHeaders,
	} = options;

	const corsHeaders: Record<string, string> = {
		'Access-Control-Allow-Origin': origin,
		'Access-Control-Allow-Methods': methods,
		'Access-Control-Allow-Headers': allowedHeaders,
		'Access-Control-Max-Age': String(maxAge),
	};
	if (credentials) corsHeaders['Access-Control-Allow-Credentials'] = 'true';
	if (exposeHeaders?.length) corsHeaders['Access-Control-Expose-Headers'] = exposeHeaders.join(', ');

	function applyCors(response: Response): Response {
		const headers = new Headers(response.headers);
		for (const [k, v] of Object.entries(corsHeaders)) {
			headers.set(k, v);
		}
		return new Response(response.body, {
			status: response.status,
			statusText: response.statusText,
			headers,
		});
	}

	const middleware: CorsMiddleware = function(request: Request): Response | undefined {
		if (request.method === 'OPTIONS') {
			return new Response(null, {
				status: 204,
				headers: corsHeaders,
			});
		}
		middleware._pending = corsHeaders;
	} as CorsMiddleware;

	middleware.applyCors = applyCors;
	middleware._corsHeaders = corsHeaders;

	return middleware;
}

export interface WebhookOptions<T = unknown> {
	secret: string;
	/**
	 * Receives the verified event. Declare `webhook<YourEvent>({...})` to have
	 * `handler` and `signedPayload` typed as your event instead of `unknown`.
	 */
	handler: (event: T, request: Request) => unknown;
	headerName?: string;
	signaturePrefix?: string;
	/**
	 * HMAC hash. Defaults to `SHA-256` (Stripe, GitHub, Slack). Paystack signs
	 * with `SHA-512`.
	 */
	algorithm?: 'SHA-256' | 'SHA-512';
	/**
	 * Canonicalise the signed payload, for providers that sign a subset of the
	 * event instead of the raw body.
	 *
	 * Paystack computes its signature over `` `${amount}${reference}` `` — the
	 * kobo amount and the transaction reference — so the raw body can never
	 * match. Receives the parsed event; its return value is what gets signed.
	 *
	 * This runs *before* verification — the payload has to be derived before it
	 * can be checked — so it is handed unauthenticated data. Keep it pure: read
	 * fields off the event and return a string, nothing else. Throwing is safe
	 * and yields a `401`.
	 */
	signedPayload?: (event: T) => string;
}

export function webhook<T = unknown>(options: WebhookOptions<T>): (request: Request) => Promise<Response> {
	const {
		secret,
		handler,
		headerName = 'x-webhook-signature',
		signaturePrefix = 'sha256=',
		algorithm = 'SHA-256',
		signedPayload,
	} = options;

	if (!secret) throw new TypeError('webhook(options) requires a `secret` (string or CryptoKey)');
	if (typeof handler !== 'function') throw new TypeError('webhook(options) requires a `handler` function');

	async function computeSignature(payload: string): Promise<string> {
		const key = typeof secret === 'string' ? new TextEncoder().encode(secret) as BufferSource : secret as BufferSource;
		const data = new TextEncoder().encode(payload) as BufferSource;

		const crypto = globalThis.crypto;
		if (!crypto?.subtle) {
			const err = new Error('Web Crypto API (crypto.subtle) is not available; webhook signature verification requires a runtime with Web Crypto support');
			err.name = 'UnsupportedRuntimeError';
			throw err;
		}
		return crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: algorithm }, false, ['sign'])
			.then(k => crypto.subtle.sign('HMAC', k, data))
			.then(sig => {
				const hex = Array.from(new Uint8Array(sig))
					.map(b => b.toString(16).padStart(2, '0'))
					.join('');
				return hex;
			});
	}

	async function webhookHandler(request: Request): Promise<Response> {
		// A webhook receiver is POST-only. Without this a GET/DELETE to the
		// same route ran the signature path (and could invoke `handler`).
		if (request.method !== 'POST') {
			return new Response(JSON.stringify({ error: 'Method not allowed' }), {
				status: 405,
				headers: { 'Content-Type': 'application/json', Allow: 'POST' },
			});
		}
		const signature = request.headers.get(headerName);
		if (!signature) {
			return new Response(JSON.stringify({ error: 'Missing signature header' }), {
				status: 401,
				headers: { 'Content-Type': 'application/json' },
			});
		}

		const body = await request.text();

		let parsed: unknown;
		try {
			parsed = JSON.parse(body);
		} catch {
			parsed = body;
		}
		// The trust boundary. JSON.parse can only give us `unknown`, but the
		// caller's generic is the declaration that this body has the shape they
		// expect — and the signature was already verified above, so the payload
		// is authentic even though it is not statically known to be well-formed.
		const event = parsed as T;

		// A `signedPayload` that throws means the event lacks the fields the
		// provider signs over. That is a malformed or forged delivery, so it
		// fails as a bad signature rather than as a 500 — the handler must not run.
		let payload = body;
		if (signedPayload) {
			try {
				payload = signedPayload(event);
			} catch {
				return new Response(JSON.stringify({ error: 'Invalid signature' }), {
					status: 401,
					headers: { 'Content-Type': 'application/json' },
				});
			}
		}

		const expectedSig = await computeSignature(payload);
		const prefixLen = signaturePrefix.length;
		const providedSig = signature.startsWith(signaturePrefix)
			? signature.slice(prefixLen)
			: signature;

		if (providedSig.length !== expectedSig.length) {
			return new Response(JSON.stringify({ error: 'Invalid signature' }), {
				status: 401,
				headers: { 'Content-Type': 'application/json' },
			});
		}

		let match = true;
		for (let i = 0; i < expectedSig.length; i++) {
			if (providedSig[i] !== expectedSig[i]) match = false;
		}
		if (!match) {
			return new Response(JSON.stringify({ error: 'Invalid signature' }), {
				status: 401,
				headers: { 'Content-Type': 'application/json' },
			});
		}

		return handler(event, request) as Response;
	}

	return webhookHandler;
}

interface CookieStore {
	get(name: string): string | undefined;
	getAll(): { name: string; value: string }[];
	toString(): string;
	[k: string]: string | undefined | Function;
}

export function cookies(): CookieStore {
	const req = getRequest();
	let jar: Record<string, string> = {};

	if (req && req.cookies) {
		jar = { ...req.cookies };
	} else if (typeof document !== 'undefined') {
		for (const pair of document.cookie.split(';')) {
			const eq = pair.indexOf('=');
			if (eq === -1) continue;
			const k = pair.slice(0, eq).trim();
			const v = pair.slice(eq + 1).trim();
			if (k) jar[k] = decodeURIComponent(v);
		}
	}

	return new Proxy(jar, {
		get(target: Record<string, string>, prop: string | symbol) {
			if (prop === 'get') return (name: string) => target[name] || undefined;
			if (prop === 'getAll') return () => Object.entries(target).map(([name, value]) => ({ name, value }));
			if (prop === 'toString') return () => Object.entries(target).map(([k, v]) => `${k}=${v}`).join('; ');
			if (prop in target) return target[prop as string];
			return undefined;
		},
	}) as unknown as CookieStore;
}

/**
 * Request-scoped locals for the current request. Pass your shape to read them
 * back with their declared types: `const { user } = locals<{ user: User }>()`.
 */
export function locals<L extends object = VeskLocals>(): L {
	const req = getRequest();
	if (req && req.locals) return req.locals as L;
	return {} as L;
}

class VeskHeaderMap extends Map<string, string> {
	get(name: string): string | undefined {
		return super.get(String(name).toLowerCase());
	}
	has(name: string): boolean {
		return super.has(String(name).toLowerCase());
	}
	delete(name: string): boolean {
		return super.delete(String(name).toLowerCase());
	}
	set(name: string, value: string): this {
		return super.set(String(name).toLowerCase(), String(value));
	}
}

function setHeader(map: VeskHeaders, name: unknown, value: unknown): void {
	const key = String(name).toLowerCase();
	const text = Array.isArray(value) ? value.join(', ') : String(value);
	map.set(key, text);
	// Keep the historical `headers()['x-name']` access working without
	// shadowing Map members such as `get`, `has`, or `size`.
	if (!(key in map)) {
		try {
			Object.defineProperty(map, key, { value: text, enumerable: false, configurable: true });
		} catch {
			// A header name that cannot be defined as a property is still
			// available through `map.get(name)`.
		}
	}
}

/**
 * Normalize a `Headers` instance, a `Map`, or a plain Node-style header record
 * into the framework's canonical lower-cased header map.
 */
export function toHeadersMap(
	source: Headers | Map<string, string> | Record<string, unknown> | null | undefined,
): VeskHeaders {
	const map: VeskHeaders = new VeskHeaderMap();
	if (!source) return map;
	if (source instanceof Map) {
		for (const [k, v] of source) setHeader(map, k, v);
		return map;
	}
	if (typeof Headers !== 'undefined' && source instanceof Headers) {
		source.forEach((v, k) => setHeader(map, k, v));
		return map;
	}
	for (const [k, v] of Object.entries(source as Record<string, unknown>)) {
		if (v === undefined || v === null) continue;
		setHeader(map, k, v);
	}
	return map;
}

export function headers(): VeskHeaders {
	const req = getRequest();
	return toHeadersMap(
		(req?.headers as Headers | Map<string, string> | Record<string, unknown> | undefined) ?? null,
	);
}

export class ServerRequest extends Request {
	_cookies: Record<string, string>;
	_params: Record<string, string>;
	_locals: Record<string, unknown>;

	constructor(input: string | URL, init?: RequestInit) {
		super(input, init);
		this._cookies = {};
		this._params = {};
		this._locals = {};
	}

	get cookies(): CookieStore {
		const target = this._cookies;
		return new Proxy(target, {
			get(t: Record<string, string>, prop: string | symbol) {
				if (prop === 'get') return (name: string) => t[name] || undefined;
				if (prop === 'getAll') return () => Object.entries(t).map(([name, value]) => ({ name, value }));
				if (prop === 'toString') return () => Object.entries(t).map(([k, v]) => `${k}=${v}`).join('; ');
				if (prop in t) return t[prop as string];
				return undefined;
			},
		}) as unknown as CookieStore;
	}
	set cookies(v: Record<string, string>) { this._cookies = v; }

	get params(): Record<string, string> { return this._params; }
	set params(v: Record<string, string>) { this._params = v; }

	get locals(): Record<string, unknown> { return this._locals; }
	set locals(v: Record<string, unknown>) { this._locals = v; }

	async json<T = unknown>(): Promise<T> {
		return super.json() as Promise<T>;
	}

	_formDataPromise: Promise<FormData> | null = null;

	async formData(): Promise<FormData> {
		if (!this._formDataPromise) this._formDataPromise = super.formData();
		return this._formDataPromise;
	}

	async formDataAs<T extends object = FormDataRecord>(): Promise<T> {
		return formDataToRecord(await this.formData()) as T;
	}

	file(name: string, options: VeskSingleUploadOptions = {}): Promise<VeskFile | Response> {
		return fileFromFormData(() => this.formData(), name, options);
	}

	files(name?: string, options: VeskUploadOptions = {}): Promise<VeskFile[] | Response> {
		return filesFromFormData(() => this.formData(), name, options);
	}

	queryAs<T extends object = Partial<Record<string, string>>>(): T {
		const out: Record<string, string> = {};
		for (const [key, value] of new URL(this.url).searchParams) out[key] = value;
		return out as T;
	}

	headersAs<T extends object = Record<string, string | undefined>>(): T {
		const out: Record<string, string> = {};
		this.headers.forEach((value, key) => { out[key] = value; });
		return out as T;
	}

	cookiesAs<T extends object = Record<string, string | undefined>>(): T {
		const out: Record<string, string> = {};
		const header = this.headers.get('cookie') || '';
		for (const part of header.split(';')) {
			const eq = part.indexOf('=');
			if (eq <= 0) continue;
			const name = part.slice(0, eq).trim();
			const value = part.slice(eq + 1).trim();
			if (!name) continue;
			try { out[name] = decodeURIComponent(value); } catch { out[name] = value; }
		}
		return out as T;
	}

	paramsAs<T extends object = Record<string, string>>(): T {
		return this.params as T;
	}
}

/**
 * The chainable response type produced by `VeskResponse` builder methods
 * (`setStatus`, `setCookie`, `cors`, …) and consumed by `toVeskResponse` /
 * `applyRequestSecurity`. Exported so application code can name the type of
 * the value it receives.
 */
export interface VeskResponseInstance extends Response {
	setStatus(code: number): VeskResponseInstance;
	build(): VeskResponseInstance;
	text(): Promise<string>;
	json<T = unknown>(): Promise<T>;
	setCookie(name: string, value: string, opts?: {
		maxAge?: number; httpOnly?: boolean; secure?: boolean;
		sameSite?: 'Lax' | 'Strict' | 'None'; path?: string; domain?: string;
	}): VeskResponseInstance;
	clearCookie(name?: string, opts?: { path?: string; domain?: string }): VeskResponseInstance;
	redirect(url: string, status?: number): VeskResponseInstance;
	setCsp(policy: string | false): VeskResponseInstance;
	setSecurityHeader(name: string, value: string | false): VeskResponseInstance;
	cache(ttlSeconds: number): VeskResponseInstance;
	noCache(): VeskResponseInstance;
	cors(opts?: { origin?: string; methods?: string; headers?: string; credentials?: boolean }): VeskResponseInstance;
	_flushSecurityHeaders(): void;
	getHeader?(name: string): string | null;
	statusCode?: number;
	readonly status: number;
}

export class ServerResponse extends Response {
	async json<T = unknown>(): Promise<T> {
		return super.json() as Promise<T>;
	}

	static json<T = unknown>(body: T, init?: ResponseInit): ServerResponse {
		return new ServerResponse(JSON.stringify(body), {
			...init,
			headers: { 'Content-Type': 'application/json', ...init?.headers },
		});
	}

	static redirect(url: string, status = 307): ServerResponse {
		return new ServerResponse(null, {
			status,
			headers: { Location: url },
		});
	}

	static rewrite(url: string): ServerResponse {
		return new ServerResponse(null, {
			status: 200,
			headers: { 'x-vesk-rewrite': url },
		});
	}

	static next(): ServerResponse {
		return new ServerResponse(null, {
			status: 200,
			headers: { 'x-vesk-next': '1' },
		});
	}
}

/** Default request-body cap (1 MiB). Mirrors the compiler's DEFAULT_MAX_BODY_BYTES. */
export const DEFAULT_MAX_BODY_BYTES = 1024 * 1024;

/** Thrown when a request body exceeds the cap. Carries `status = 413`. */
export class PayloadTooLargeError extends Error {
  readonly status: number = 413;
  constructor(message = `Request body exceeds limit (${DEFAULT_MAX_BODY_BYTES} bytes)`) {
    super(message);
    this.name = 'PayloadTooLargeError';
  }
}

const TYPED_REQUEST_STATE = Symbol('vesk.typedRequestHelpers');

interface TypedRequestState {
	params: Record<string, string>;
	query: Record<string, string>;
	cookies: Record<string, string>;
	cookieJar?: CookieStore;
}

function cookieJarFrom(values: Record<string, string>): CookieStore {
	const target = { ...values };
	return new Proxy(target, {
		get(object: Record<string, string>, prop: string | symbol) {
			if (prop === 'get') return (name: string) => object[name];
			if (prop === 'getAll') return () => Object.entries(object).map(([name, value]) => ({ name, value }));
			if (prop === 'toString') return () => Object.entries(object).map(([k, v]) => `${k}=${v}`).join('; ');
			if (prop in object) return object[prop as string];
			return undefined;
		},
	}) as unknown as CookieStore;
}

export function installTypedRequestHelpers<T extends Request>(
	request: T,
	params: Record<string, string> = {},
	maxBodyBytes: number = DEFAULT_MAX_BODY_BYTES,
): T & RequestWithTypedHelpers {
	const installed = request as T & RequestWithTypedHelpers & { [TYPED_REQUEST_STATE]?: TypedRequestState };
	if (installed[TYPED_REQUEST_STATE]) return installed;

	if (
		typeof installed.formDataAs === 'function' &&
		typeof installed.queryAs === 'function' &&
		typeof installed.paramsAs === 'function'
	) {
		if (typeof installed.file !== 'function') {
			Object.defineProperty(installed, 'file', {
				value: (name: string, options: VeskSingleUploadOptions = {}): Promise<VeskFile | Response> =>
					fileFromFormData(() => request.formData(), name, options),
				writable: true,
				configurable: true,
			});
		}
		if (typeof installed.files !== 'function') {
			Object.defineProperty(installed, 'files', {
				value: (name?: string, options: VeskUploadOptions = {}): Promise<VeskFile[] | Response> =>
					filesFromFormData(() => request.formData(), name, options),
				writable: true,
				configurable: true,
			});
		}
		// The helpers on this request may have been installed by a DIFFERENT
		// runtime copy (the marker symbol does not match, and the CLI server
		// pre-installs helpers from its own bundled runtime). That copy may
		// predate `parsedUrl`, so backfill it here too — otherwise routes typed
		// as VeskRequest that read `request.parsedUrl` throw a TypeError that
		// surfaces as a 500.
		if (!(installed as { parsedUrl?: unknown }).parsedUrl) {
			let foreignParsedUrl: URL | null = null;
			Object.defineProperty(installed, 'parsedUrl', {
				get: () => {
					if (!foreignParsedUrl) foreignParsedUrl = new URL(request.url);
					return foreignParsedUrl;
				},
				enumerable: true,
				configurable: true,
			});
		}
		Object.defineProperty(request, TYPED_REQUEST_STATE, {
			value: { params: {}, query: {}, cookies: {} } as TypedRequestState,
			configurable: false,
		});
		return installed;
	}

	const state: TypedRequestState = {
		params: { ...params },
		query: Object.fromEntries(new URL(request.url).searchParams.entries()),
		cookies: {},
	};
	const cookieHeader = request.headers.get('cookie') || '';
	for (const part of cookieHeader.split(';')) {
		const eq = part.indexOf('=');
		if (eq <= 0) continue;
		const name = part.slice(0, eq).trim();
		if (!name) continue;
		const value = part.slice(eq + 1).trim();
		try {
			state.cookies[name] = decodeURIComponent(value);
		} catch {
			state.cookies[name] = value;
		}
	}

	let bodyClone: Request | null = null;
	try {
		bodyClone = typeof request.clone === 'function' ? request.clone() : null;
	} catch {
		bodyClone = null;
	}
	let bytesPromise: Promise<Uint8Array> | null = null;
	let bytes: Uint8Array | null = null;
	const getBytes = (): Promise<Uint8Array> => {
		if (bytes) return Promise.resolve(bytes);
		if (!bytesPromise) {
			bytesPromise = (async () => {
				if (!bodyClone) throw new TypeError('Request body is already consumed');
				if (!bodyClone.body) return new Uint8Array(0);
				const reader = bodyClone.body.getReader();
				const chunks: Uint8Array[] = [];
				let total = 0;
				try {
					for (;;) {
						const { done, value } = await reader.read();
						if (done) break;
						total += value.byteLength;
						if (total > maxBodyBytes) throw new PayloadTooLargeError(`Request body exceeds limit (${maxBodyBytes} bytes)`);
						chunks.push(value);
					}
				} catch (error) {
					void reader.cancel().catch(() => undefined);
					throw error;
				}
				bytes = new Uint8Array(total);
				let offset = 0;
				for (const chunk of chunks) {
					bytes.set(chunk, offset);
					offset += chunk.byteLength;
				}
				return bytes;
			})();
		}
		return bytesPromise;
	};

	const originalJson = request.json.bind(request);
	const originalText = request.text.bind(request);
	const originalFormData = request.formData.bind(request);
	const decoder = new TextDecoder();
	let parsedUrlCache: URL | null = null;

	Object.defineProperties(request, {
		[TYPED_REQUEST_STATE]: { value: state, configurable: false },
		query: {
			get: () => state.query,
			enumerable: true,
			configurable: true,
		},
		parsedUrl: {
			// VeskRequest declares `parsedUrl: URL`, and production API handlers
			// are typed as VeskRequest while receiving a bare Request with these
			// helpers installed. Without this getter, `request.parsedUrl` is
			// undefined at runtime and route code that trusts the type contract
			// throws a TypeError (surfacing as a 500). Lazy + cached, like the
			// VeskRequest getter it mirrors.
			get: () => {
				if (!parsedUrlCache) parsedUrlCache = new URL(request.url);
				return parsedUrlCache;
			},
			enumerable: true,
			configurable: true,
		},
		params: {
			get: () => state.params,
			set: (value: Record<string, string>) => { state.params = value; },
			enumerable: true,
			configurable: true,
		},
		cookies: {
			get: () => {
				if (!state.cookieJar) state.cookieJar = cookieJarFrom(state.cookies);
				return state.cookieJar;
			},
			enumerable: true,
			configurable: true,
		},
		json: {
			value: async <T = unknown>(): Promise<T> => {
				if (!bodyClone) return originalJson() as Promise<T>;
				const body = await getBytes();
				try {
					return JSON.parse(decoder.decode(body)) as T;
				} catch {
					return null as T;
				}
			},
			writable: true,
			configurable: true,
		},
		text: {
			value: async (): Promise<string> => {
				if (!bodyClone) return originalText();
				return decoder.decode(await getBytes());
			},
			writable: true,
			configurable: true,
		},
		formData: {
			value: async (): Promise<FormData> => {
				if (!bodyClone) return originalFormData();
				const contentType = request.headers.get('content-type') || '';
				if (!contentType.includes('multipart/form-data') && !contentType.includes('x-www-form-urlencoded')) {
					throw new TypeError('Could not parse content as FormData');
				}
				const body = await getBytes();
				if (contentType.includes('multipart/form-data')) {
					const temp = new Request('http://localhost', {
						method: 'POST',
						headers: { 'content-type': contentType },
						body: body as unknown as BodyInit,
					});
					return temp.formData();
				}
				const form = new FormData();
				for (const [key, value] of new URLSearchParams(decoder.decode(body)).entries()) form.append(key, value);
				return form;
			},
			writable: true,
			configurable: true,
		},
		formDataAs: {
			value: async <T extends object = FormDataRecord>(): Promise<T> =>
				formDataToRecord(await request.formData()) as T,
			writable: true,
			configurable: true,
		},
		file: {
			value: (name: string, options: VeskSingleUploadOptions = {}): Promise<VeskFile | Response> =>
				fileFromFormData(() => request.formData(), name, options),
			writable: true,
			configurable: true,
		},
		files: {
			value: (name?: string, options: VeskUploadOptions = {}): Promise<VeskFile[] | Response> =>
				filesFromFormData(() => request.formData(), name, options),
			writable: true,
			configurable: true,
		},
		queryAs: {
			value: <T extends object = Partial<Record<string, string>>>(): T => state.query as T,
			writable: true,
			configurable: true,
		},
		headersAs: {
			value: <T extends object = Record<string, string | undefined>>(): T => {
				const out: Record<string, string> = {};
				request.headers.forEach((value, key) => { out[key] = value; });
				return out as T;
			},
			writable: true,
			configurable: true,
		},
		cookiesAs: {
			value: <T extends object = Record<string, string | undefined>>(): T => ({ ...state.cookies }) as T,
			writable: true,
			configurable: true,
		},
		paramsAs: {
			value: <T extends object = Record<string, string>>(): T => state.params as T,
			writable: true,
			configurable: true,
		},
	});

	return installed;
}

export class VeskRequest extends ServerRequest {
	_query: Record<string, string> | null;
	_ip: string | null;
	_protocol: string | null;
	_hostname: string | null;
	_body: unknown;
	_bodyPromise: Promise<unknown> | null;
	_parsedUrl: URL | null;
	_previousRouteInfo: PreviousRouteInfo | null;
	__security?: Record<string, unknown>;

	constructor(input: string | URL, init?: RequestInit) {
		super(input, init);
		this._query = null;
		this._ip = null;
		this._protocol = null;
		this._hostname = null;
		this._body = null;
		this._bodyPromise = null;
		this._parsedUrl = null;
		this._previousRouteInfo = null;
		const cookieHeader = this.headers?.get('cookie') || '';
		if (cookieHeader) {
			for (const part of cookieHeader.split(';')) {
				const eq = part.indexOf('=');
				if (eq > 0) {
					const name = part.slice(0, eq).trim();
					const val = part.slice(eq + 1).trim();
					try {
						this._cookies[name] = decodeURIComponent(val);
					} catch {
						this._cookies[name] = val;
					}
				}
			}
		}
		Object.defineProperty(this, 'body', {
			get: () => this._parseBodyOnce(),
			configurable: true,
			enumerable: true,
		});
	}

	/** Parsed body, cached across `req.body`, `getBody()` and repeated awaits. */
	_parseBodyOnce(): Promise<unknown> {
		if (!this._bodyPromise) {
			this._bodyPromise = this._parseBody();
		}
		return this._bodyPromise;
	}

	/** Explicit accessor for the cached parsed body (types expose this name). */
	async getBody(): Promise<unknown> {
		return this._parseBodyOnce();
	}

	/**
	 * The request's host header (honoring `x-forwarded-host` when
	 * setTrustProxy() is enabled). Falls back to the parsed URL host.
	 */
	get host(): string {
		const trust = this._security.trustProxy === true;
		const fwd = trust ? this.headers?.get('x-forwarded-host') : undefined;
		const header = typeof fwd === 'string' && fwd ? fwd : (this.headers?.get('host') || '');
		if (header) return header;
		return this.parsedUrl.host || 'localhost';
	}

	/** Absolute origin (`protocol://host`) — the base for resolving relative URLs. */
	get origin(): string {
		return `${this.protocol}://${this.host}`;
	}

	/**
	 * Resolves a possibly-relative URL against this request's own origin.
	 * Absolute URLs (scheme or protocol-relative `//`) pass through untouched.
	 * Used by the runtime SSR fetcher (`resolveFetchUrl`) to make in-app
	 * fetches (e.g. `/api/...`) work during server rendering.
	 */
	resolveUrl(url: string): string {
		if (hasUrlScheme(url) || url.startsWith('//')) return url;
		return new URL(url, this.origin).href;
	}

	/** locals map accessors so <VeskRequest> can double as the middleware ctx. */
	set(key: string, value: unknown): void {
		this._locals[key] = value;
	}
	get<T = any>(key: string): T | undefined {
		return this._locals[key] as T | undefined;
	}

	/** Read a single cookie by name (additive helper). */
	cookie(name: string): string | undefined {
		return (this._cookies as Record<string, string>)[name];
	}

	queryAs<T extends object = Partial<Record<string, string>>>(): T {
		return this.query as T;
	}

	cookiesAs<T extends object = Record<string, string | undefined>>(): T {
		return { ...(this._cookies as Record<string, string>) } as T;
	}

	/** Schema-agnostic query binding (additive). Supports plain parse or {safeParse/parse}. */
	shouldBindQuery<T = Record<string, string>>(schema?: any): { data?: T; error?: any } {
		try {
			const data = this.query as Record<string, string>;
			if (!schema) return { data: data as T };
			if (typeof schema.safeParse === 'function') {
				const r = schema.safeParse(data);
				return r && r.success ? { data: r.data as T } : { error: r?.error ?? r };
			}
			if (typeof schema.parse === 'function') return { data: schema.parse(data) as T };
			return { data: data as T };
		} catch (error) {
			return { error };
		}
	}

	bindQuery<T = Record<string, string>>(schema?: any): T {
		const r = this.shouldBindQuery<T>(schema);
		if (r.error) throw r.error;
		return r.data as T;
	}

	async shouldBindJSON<T = unknown>(schema?: any): Promise<{ data?: T; error?: any }> {
		try {
			// Reuse the cached body when it was already parsed; otherwise read a
			// clone so the downstream handler can still consume the request.
			const data = this._bodyPromise
				? await this._bodyPromise
				: await (typeof this.clone === 'function' ? this.clone() : this).json();
			if (!schema) return { data: data as T };
			if (typeof schema.safeParse === 'function') {
				const r = schema.safeParse(data);
				return r && r.success ? { data: r.data as T } : { error: r?.error ?? r };
			}
			if (typeof schema.parse === 'function') return { data: schema.parse(data) as T };
			return { data: data as T };
		} catch (error) {
			return { error };
		}
	}

	async bindJSON<T = unknown>(schema?: any): Promise<T> {
		const r = await this.shouldBindJSON<T>(schema);
		if (r.error) throw r.error;
		return r.data as T;
	}

	/**
	 * Wraps an inbound platform `Request` (from dev/prod/platform handlers)
	 * into a VeskRequest carrying the same method, headers and cookie store.
	 * Params/locals can be seeded so useParams()/useRequest() work in renders.
	 */
	static from(request: Request, init?: { params?: Record<string, string>; locals?: Record<string, unknown> }): VeskRequest {
		const vreq = new VeskRequest(request instanceof Request ? request.url : String(request), {
			method: request.method,
			headers: request.headers,
		} as RequestInit);
		if (init?.params) vreq._params = { ...init.params };
		if (init?.locals) vreq._locals = { ...init.locals };
		return vreq;
	}

	get parsedUrl(): URL {
		if (!this._parsedUrl) {
			this._parsedUrl = new URL(this.url);
		}
		return this._parsedUrl;
	}
	set parsedUrl(v: URL) {
		this._parsedUrl = v;
		this._query = null;
		this._previousRouteInfo = null;
	}

	get previousRouteInfo(): PreviousRouteInfo {
		if (!this._previousRouteInfo) {
			this._previousRouteInfo = resolvePreviousRoute({
				headers: this.headers,
				query: this.query,
				origin: this.origin,
			});
		}
		return this._previousRouteInfo;
	}

	get previousRouteHeaders(): VeskHeaders {
		return this.previousRouteInfo.headers;
	}

	get previousRoute(): string | null {
		return this.previousRouteInfo.route;
	}

	get query(): Record<string, string> {
		if (!this._query) {
			const params: Record<string, string> = {};
			for (const [k, v] of this.parsedUrl.searchParams) {
				params[k] = v;
			}
			this._query = params;
		}
		return this._query;
	}
	set query(v: Record<string, string>) {
		this._query = v;
		this._previousRouteInfo = null;
	}

	get ip(): string {
		if (!this._ip) {
			// Proxy headers are only trusted when explicitly enabled via
			// setTrustProxy() — otherwise any client could spoof its IP.
			if (this._security.trustProxy) {
				const fwd = this.headers?.get('x-forwarded-for');
				if (fwd) this._ip = fwd.split(',')[0].trim();
				else this._ip = this.headers?.get('x-real-ip') || 'unknown';
			} else {
				this._ip = 'unknown';
			}
		}
		return this._ip;
	}
	set ip(v: string) { this._ip = v; }

	get protocol(): string {
		if (!this._protocol) {
			if (this._security.trustProxy) {
				const proto = this.headers?.get('x-forwarded-proto');
				this._protocol = proto ? proto.split(',')[0].trim() : (this.parsedUrl.protocol === 'https:' ? 'https' : 'http');
			} else {
				this._protocol = this.parsedUrl.protocol === 'https:' ? 'https' : 'http';
			}
		}
		return this._protocol;
	}
	set protocol(v: string) { this._protocol = v; }

	get hostname(): string {
		if (!this._hostname) {
			this._hostname = this.headers?.get('host')?.split(':')[0] || 'localhost';
		}
		return this._hostname;
	}
	set hostname(v: string) { this._hostname = v; }

	async _parseBody(): Promise<unknown> {
		const ct = this.headers?.get('content-type') || '';
		if (ct.includes('json')) {
			return await this.json();
		} else if (ct.includes('form')) {
			return formDataToRecord(await this.formData());
		} else {
			const text = await this.text();
			try { return JSON.parse(text); } catch { return text; }
		}
	}

	get _security(): Record<string, unknown> {
		if (!this.__security) this.__security = {};
		return this.__security;
	}

	setCsp(policy: string | false): void {
		this._security.contentSecurityPolicy = policy;
		setSecurityOverride('contentSecurityPolicy', policy);
	}

	setRateLimit(options: { windowMs?: number; max?: number } | false): void {
		this._security.rateLimit = options;
		setSecurityOverride('rateLimit', options);
	}

	setCsrf(enable: boolean): void {
		this._security.csrf = enable;
		setSecurityOverride('csrf', enable);
	}

	setSecurityHeader(name: string, value: string | false): void {
		if (!this._security.customHeaders) this._security.customHeaders = {};
		(this._security.customHeaders as Record<string, string | false>)[name] = value;
		const existing = (this._security.customHeaders as Record<string, string | false>);
		setSecurityOverride('customHeaders', { ...existing });
	}

	setTrustProxy(enable: boolean | string): void {
		this._security.trustProxy = enable;
		setSecurityOverride('trustProxy', enable);
	}

	getSecurityOverrides(): Record<string, unknown> {
		return this._security;
	}
}

class _VeskResponse extends ServerResponse {
	_cookieHeaders: string[];
	_secHeaders: Record<string, string | null>;
	_finalStatus: number | null;

	constructor(body?: BodyInit | null, init?: ResponseInit) {
		super(body, init);
		this._cookieHeaders = [];
		this._secHeaders = {};
		this._finalStatus = null;
	}

	setStatus(code: number): _VeskResponse {
		this._finalStatus = code;
		return this;
	}

	get status(): number {
		return this._finalStatus !== null ? this._finalStatus : super.status;
	}

	/** Additive introspection alias. */
	get statusCode(): number {
		return this.status;
	}

	/** Additive header getter. */
	getHeader(name: string): string | null {
		return this.headers?.get(name) ?? null;
	}

	build(): _VeskResponse {
		this._flushSecurityHeaders();
		return this;
	}

	/**
	 * Rejects a body that declares itself over the cap before any bytes are
	 * read. The dev server additionally caps the Node stream itself; this is
	 * the portable guard for platform/serverless builds, so a route that does
	 * `await req.json()` on an oversized payload fails with 413 instead of an
	 * opaque 500.
	 */
	_assertBodyWithinLimit(): void {
		const limit = DEFAULT_MAX_BODY_BYTES;
		const declared = Number(this.headers?.get('content-length') || '0');
		if (Number.isFinite(declared) && declared > limit) {
			throw new PayloadTooLargeError(`Request body exceeds limit (${limit} bytes)`);
		}
	}

	async text(): Promise<string> {
		this._flushSecurityHeaders();
		this._assertBodyWithinLimit();
		return super.text();
	}

	async json<T = unknown>(): Promise<T> {
		this._flushSecurityHeaders();
		this._assertBodyWithinLimit();
		return super.json() as Promise<T>;
	}

	async formData(): Promise<FormData> {
		this._flushSecurityHeaders();
		this._assertBodyWithinLimit();
		return super.formData();
	}

	setCookie(name: string, value: string, opts: {
		maxAge?: number; httpOnly?: boolean; secure?: boolean;
		sameSite?: 'Lax' | 'Strict' | 'None'; path?: string; domain?: string;
	} = {}): _VeskResponse {
		const parts = [`${name}=${encodeURIComponent(value)}`];
		if (opts.httpOnly !== false) parts.push('HttpOnly');
		if (opts.secure !== false) parts.push('Secure');
		parts.push('SameSite=' + (opts.sameSite || 'Lax'));
		parts.push('Path=' + (opts.path || '/'));
		if (opts.maxAge !== undefined) parts.push('Max-Age=' + opts.maxAge);
		if (opts.domain) parts.push('Domain=' + opts.domain);
		this._cookieHeaders.push(parts.join('; '));
		return this;
	}

	clearCookie(name?: string, opts: { path?: string; domain?: string } = {}): _VeskResponse {
		if (name == null || name === '') {
			const names = Array.from(new Set(this._cookieHeaders.map((h) => h.split('=', 1)[0]).filter(Boolean)));
			this._cookieHeaders = [];
			for (const n of names) this.setCookie(n, '', { maxAge: 0 });
			return this;
		}
		this._cookieHeaders = this._cookieHeaders.filter((h) => h.split('=', 1)[0] !== name);
		return this.setCookie(name, '', { ...opts, maxAge: 0 });
	}

	redirect(url: string, status = 302): _VeskResponse {
		this._finalStatus = status;
		this.headers?.set('Location', url);
		return this;
	}

	setCsp(policy: string | false): _VeskResponse {
		this._secHeaders['Content-Security-Policy'] = policy === false ? null : policy;
		return this;
	}

	setSecurityHeader(name: string, value: string | false): _VeskResponse {
		this._secHeaders[name] = value === false ? null : value;
		return this;
	}

	cache(ttlSeconds: number): _VeskResponse {
		this.headers?.set('Cache-Control', `public, max-age=${ttlSeconds}, s-maxage=${ttlSeconds}`);
		return this;
	}

	noCache(): _VeskResponse {
		this.headers?.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
		this.headers?.set('Pragma', 'no-cache');
		this.headers?.set('Expires', '0');
		return this;
	}

	cors(opts: { origin?: string; methods?: string; headers?: string; credentials?: boolean } = {}): _VeskResponse {
		this.headers?.set('Access-Control-Allow-Origin', opts.origin || '*');
		if (opts.methods) this.headers?.set('Access-Control-Allow-Methods', opts.methods);
		if (opts.headers) this.headers?.set('Access-Control-Allow-Headers', opts.headers);
		if (opts.credentials !== false) this.headers?.set('Access-Control-Allow-Credentials', 'true');
		return this;
	}

	_flushSecurityHeaders(): void {
		for (const [name, value] of Object.entries(this._secHeaders)) {
			if (value === null) continue;
			const existing = this.headers?.get(name);
			if (!existing) this.headers?.set(name, value);
		}
		this._secHeaders = {};
		if (this._cookieHeaders.length > 0) {
			const existing = this.headers?.get('Set-Cookie');
			if (existing) {
				this.headers?.set('Set-Cookie', existing + ', ' + this._cookieHeaders.join(', '));
			} else {
				this.headers?.set('Set-Cookie', this._cookieHeaders.join(', '));
			}
		}
		this._cookieHeaders = [];
	}

	static json<T = unknown>(body: T, init?: ResponseInit): _VeskResponse {
		return new _VeskResponse(JSON.stringify(body), {
			...init,
			headers: { 'Content-Type': 'application/json', ...init?.headers },
		});
	}

	static redirect(url: string, status = 307): _VeskResponse {
		return new _VeskResponse(null, { status, headers: { Location: url } });
	}

	static rewrite(url: string): _VeskResponse {
		return new _VeskResponse(null, { status: 200, headers: { 'x-vesk-rewrite': url } });
	}

	static next(): _VeskResponse {
		return new _VeskResponse(null, { status: 200, headers: { 'x-vesk-next': '1' } });
	}

	static html(html: string, init?: ResponseInit): _VeskResponse {
		return new _VeskResponse(html, {
			...init,
			headers: { 'Content-Type': 'text/html; charset=utf-8', ...init?.headers },
		});
	}

	/** Chunked streaming response over a `ReadableStream` body (SSE, file streams, …). */
	static stream(readable: ReadableStream, init?: ResponseInit): _VeskResponse {
		return new _VeskResponse(readable as unknown as BodyInit, init);
	}
}

export const VeskResponse = new Proxy(_VeskResponse, {
	apply(target: Function, _thisArg: unknown, args: unknown[]) {
		return new (target as new (...args: unknown[]) => _VeskResponse)(...args);
	}
}) as typeof _VeskResponse & ((body?: unknown, init?: ResponseInit) => VeskResponseInstance);

/** Normalize any Response into a VeskResponse instance (additive, non-breaking). */
export function toVeskResponse(res: Response | VeskResponseInstance | null | undefined): VeskResponseInstance | null | undefined {
	if (res == null) return res as null | undefined;
	if (res instanceof _VeskResponse) return res as unknown as VeskResponseInstance;
	const init: ResponseInit = { status: res.status, statusText: res.statusText, headers: res.headers };
	const out = new _VeskResponse(res.body, init) as unknown as VeskResponseInstance;
	try {
		const anyRes = res as any;
		if (Array.isArray(anyRes._cookieHeaders)) {
			(out as any)._cookieHeaders = [...anyRes._cookieHeaders, ...((out as any)._cookieHeaders || [])];
		}
		if (anyRes._secHeaders && typeof anyRes._secHeaders === 'object') {
			(out as any)._secHeaders = { ...anyRes._secHeaders, ...((out as any)._secHeaders || {}) };
		}
	} catch {}
	return out;
}

export function applyRequestSecurity(request: VeskRequest, response: VeskResponseInstance): void {
	if (!request || !response) return;
	// Prefer the per-request channel the servers read from; fall back to the
	// request's own bag so direct callers keep working.
	const overrides = getSecurityOverrides() || request.getSecurityOverrides?.() || {};
	if (overrides.contentSecurityPolicy !== undefined) {
		response.setCsp(overrides.contentSecurityPolicy as string | false);
	}
	if (overrides.customHeaders) {
		for (const [name, value] of Object.entries(overrides.customHeaders as Record<string, string | false>)) {
			response.setSecurityHeader(name, value);
		}
	}
	(response as unknown as _VeskResponse)._flushSecurityHeaders();
}

export async function withValidation(
	request: Request,
	schema: { safeParse: (data: unknown) => { success: boolean; error?: { issues: { path: (string | number)[]; message: string }[] }; data?: unknown } },
	opts: { jsonOnly?: boolean } = {},
): Promise<unknown | Response> {
	let data: unknown;
	const contentType = request.headers.get('content-type') || '';

	try {
		if (contentType.includes('json')) {
			data = await request.json();
		} else if (!opts.jsonOnly) {
			const formData = await request.formData();
			if (formData && typeof formData === 'object') {
				data = Object.fromEntries(
					[...formData.entries()].map(([k, v]) => [k, v])
				);
			} else {
				data = await request.text().then(t => t ? JSON.parse(t) : {});
			}
		} else {
			data = await request.json();
		}

		const result = schema.safeParse(data);
		if (!result.success) {
			return ServerResponse.json({
				error: 'Validation failed',
				issues: result.error!.issues.map(i => ({
					path: i.path.join('.'),
					message: i.message,
				})),
			}, { status: 400 });
		}
		return result.data;
	} catch (e: unknown) {
		return ServerResponse.json({
			error: 'Invalid request body',
			details: (e as Error).message,
		}, { status: 400 });
	}
}

let _signImpl: Record<string, Function | null> | null = null;

async function _getImpl(): Promise<Record<string, Function | null>> {
	if (_signImpl) return _signImpl;
	try {
		// Subpath import only — importing the bare '@vesk/compiler' index here
		// would pull typecheck.ts (and its typescript dependency) into every
		// bundled server runtime via the request.ts -> compiler edge.
		_signImpl = await import('@vesk/compiler/src/server-utils') as unknown as Record<string, Function | null>;
	} catch {
		_signImpl = { signCookie: null, unsignCookie: null, setSignedCookie: null, readSignedCookie: null };
	}
	return _signImpl;
}

export async function signCookie(name: string, value: string, host?: string): Promise<string> {
	const impl = await _getImpl();
	if (impl.signCookie) return impl.signCookie(name, value, host) as string;
	const err = new Error('signCookie() is unavailable because @vesk/compiler secure cookie utilities could not be loaded in this runtime');
	err.name = 'MissingDependencyError';
	throw err;
}

export async function unsignCookie(name: string, signedValue: string, host?: string): Promise<string | null> {
	const impl = await _getImpl();
	if (impl.unsignCookie) return impl.unsignCookie(name, signedValue, host) as string | null;
	const err = new Error('unsignCookie() is unavailable because @vesk/compiler secure cookie utilities could not be loaded in this runtime');
	err.name = 'MissingDependencyError';
	throw err;
}

export async function setSignedCookie(name: string, value: string, options: Record<string, unknown> = {}, host?: string): Promise<string> {
	const impl = await _getImpl();
	if (impl.setSignedCookie) return impl.setSignedCookie(name, value, options, host) as string;
	const err = new Error('setSignedCookie() is unavailable because @vesk/compiler secure cookie utilities could not be loaded in this runtime');
	err.name = 'MissingDependencyError';
	throw err;
}

export async function readSignedCookie(name: string, cookieString: string, host?: string): Promise<string | null> {
	const impl = await _getImpl();
	if (impl.readSignedCookie) return impl.readSignedCookie(name, cookieString, host) as string | null;
	const err = new Error('readSignedCookie() is unavailable because @vesk/compiler secure cookie utilities could not be loaded in this runtime');
	err.name = 'MissingDependencyError';
	throw err;
}
