import type { Handle, HandleServerError } from '@sveltejs/kit/hooks';
import { getStore, limits } from '#lib/server/context.ts';
import { SESSION_COOKIE } from '#lib/server/cookies.ts';
import { env, isSecureOrigin, primaryOrigin } from '#lib/server/env.ts';
import { clientKey, viaTunnel } from '#lib/server/ratelimit.ts';
import { isLocale, LOCALE_COOKIE, pickLocale, say, setLocale, t } from '#lib/i18n/index.ts';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
/** Everything that needs a sign-in. On the second address these lead to the address registered with Hevy. */
const PERSONAL = ['/auth/', '/app', '/connect/', '/team/', '/account/'];

const PRIVATE = { 'cache-control': 'no-store', 'cdn-cache-control': 'no-store' };

const text = (status: number, body: string) =>
	new Response(body, { status, headers: { 'content-type': 'text/plain; charset=utf-8', ...PRIVATE } });

/**
 * Which part of the site is asked for: the route the router chose. The address as typed is not
 * enough, because it may spell the same page another way (/%61pp is /app).
 */
function placeOf(event: { route: { id: string | null }; url: URL }): string {
	if (event.route.id) return event.route.id;
	try {
		return decodeURIComponent(event.url.pathname);
	} catch {
		return event.url.pathname;
	}
}

let lastPurge = 0;
function purgeOccasionally(): void {
	const now = Date.now();
	if (now - lastPurge < 60 * 60 * 1000) return;
	lastPurge = now;
	getStore().purge(now);
}

/** Fail at start-up, not on the first visitor, if the configuration is incomplete. */
export const init = (): void => {
	env();
};

export const handle: Handle = async ({ event, resolve }) => {
	const { request, url } = event;
	const safe = SAFE_METHODS.has(request.method);
	const place = placeOf(event);

	// CSRF: every state-changing request must come from this origin, whatever its content type.
	if (!safe && request.headers.get('origin') !== env().APP_ORIGIN) {
		return text(403, 'Cross-site request refused.');
	}

	// The second address shows the public pages. Nobody is signed in there: signing in and all
	// that follows happen at the address registered with Hevy, so those paths lead to it.
	const second = viaTunnel(event);
	if (second) {
		// Cloudflare states how the visitor arrived; it answers plain http too unless told not to.
		if (safe && request.headers.get('x-forwarded-proto') === 'http') {
			return new Response(null, { status: 308, headers: { location: `${primaryOrigin()}${url.pathname}${url.search}`, ...PRIVATE } });
		}
		if (!safe) return text(403, 'Cross-site request refused.');
		if (PERSONAL.some((p) => place.startsWith(p))) {
			return new Response(null, { status: 307, headers: { location: `${env().APP_ORIGIN}${url.pathname}${url.search}`, ...PRIVATE } });
		}
	}

	// The waiting tab asks every few seconds whether its connection is finished: that counts as reading.
	const bucket = place === '/connect/status' ? limits.read : place.startsWith('/auth/') ? limits.auth : safe ? limits.read : limits.write;
	if (!bucket.take(clientKey(event))) {
		const asks = pickLocale(request.headers.get('accept-language'));
		return text(429, say(asks)`Too many requests. Please wait a few minutes and try again.`);
	}

	purgeOccasionally();

	// The language: the header link sets it (?lang=es), a cookie keeps it, otherwise the browser's own.
	const asked = url.searchParams.get('lang');
	if (safe && isLocale(asked)) {
		const back = new URL(url);
		back.searchParams.delete('lang');
		// One leading slash only: a browser reads "//name" as another site.
		const path = back.pathname.replace(/^\/{2,}/, '/');
		return new Response(null, { status: 303, headers: { ...PRIVATE, location: `${path}${back.search}`, 'set-cookie': event.cookies.serialize(LOCALE_COOKIE, asked, { path: '/', httpOnly: true, sameSite: 'lax', secure: isSecureOrigin(), maxAge: 365 * 24 * 60 * 60 }) } });
	}
	const kept = event.cookies.get(LOCALE_COOKIE);
	event.locals.locale = isLocale(kept) ? kept : pickLocale(request.headers.get('accept-language'));
	setLocale(event.locals.locale);

	const sessionId = second ? undefined : event.cookies.get(SESSION_COOKIE());
	if (sessionId) {
		const user = getStore().userForSession(sessionId);
		if (user) {
			event.locals.user = user;
			event.locals.sessionId = sessionId;
		}
	}

	const response = await resolve(event, {
		transformPageChunk: ({ html }) => html.replace('<html lang="en">', `<html lang="${event.locals.locale}">`)
	});

	const h = response.headers;
	h.set('X-Content-Type-Options', 'nosniff');
	// same-origin, not no-referrer: with no-referrer browsers send `Origin: null` on form posts,
	// which the CSRF check rightly refuses. Nothing is sent to other sites either way.
	h.set('Referrer-Policy', 'same-origin');
	h.set('X-Frame-Options', 'DENY');
	h.set('Cross-Origin-Opener-Policy', 'same-origin');
	h.set('Cross-Origin-Resource-Policy', 'same-origin');
	h.set(
		'Permissions-Policy',
		'accelerometer=(), camera=(), geolocation=(), gyroscope=(), microphone=(), payment=(), usb=(), browsing-topics=()'
	);
	if (isSecureOrigin()) h.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
	const teamLink = place.startsWith('/team/');
	if (event.locals.user || place.startsWith('/auth/') || place.startsWith('/app') || place.startsWith('/connect/') || teamLink) {
		h.set('Cache-Control', 'no-store');
	} else if (!h.has('Cache-Control')) {
		// Pages are made per visitor (language, sign-in): a browser may keep one, checking each time.
		h.set('Cache-Control', 'private, no-cache');
	}
	// Nothing this server renders is for a shared cache in front of it.
	h.set('CDN-Cache-Control', 'no-store');
	// Nor may the tunnel's operator change a page: Cloudflare would add its visitor-measuring script,
	// nonce and all, and this site promises none.
	if (second) h.set('Cache-Control', `${h.get('Cache-Control')}, no-transform`);
	// A team link is for the people it was sent to, not for search engines.
	if (teamLink) h.set('X-Robots-Tag', 'noindex, nofollow');
	return response;
};

export const handleError: HandleServerError = (input) => {
	const { error, event } = input;
	const status =
		typeof error === 'object' && error !== null && 'status' in error && typeof error.status === 'number'
			? error.status
			: 500;
	// Log the route and error class only: no query string, cookies, headers or user data.
	const name = error instanceof Error ? error.name : input.kind;
	const detail = error instanceof Error ? error.message : '';
	console.error(
		JSON.stringify({
			level: 'error',
			status,
			route: event.route.id,
			method: event.request.method,
			name,
			detail: redact(detail)
		})
	);
	setLocale(event.locals.locale);
	return { message: status === 404 ? t`Page not found.` : t`Something went wrong on our side. Please try again.` };
};

/** Strips anything that looks like a credential before a message reaches the log. */
export function redact(message: string): string {
	return message
		.replace(/(Bearer\s+)[\w.~+/=-]+/gi, '$1[redacted]')
		.replace(/((?:code|state|token|secret|refresh_token|access_token|client_secret)=)[^&\s"']+/gi, '$1[redacted]')
		.slice(0, 300);
}
