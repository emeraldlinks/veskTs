import type { MiddlewareContext, MiddlewareNext } from '@vesk/types';

// Vesk Middleware — onion model (ctx, next)
// ctx = { request, params, url, locals, cookies, set, get }
//   ctx.set('user', val) → ctx.locals.user
//   ctx.user             → ctx.locals.user
//   ctx.cookies.session  → string | undefined
// next() / next('/rewrite') — returns downstream VeskResponse | null
// Short-circuit: return a VeskResponse/Response without calling next()
// Pass-through: const res = await next(); if (res) { res.setCookie('k','v'); res.clearCookie('old'); } return res;

export async function middleware(ctx: MiddlewareContext, next: MiddlewareNext) {
	ctx.set('startTime', Date.now());
	return next();
}
