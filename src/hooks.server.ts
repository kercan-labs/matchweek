import type { Handle, HandleServerError } from '@sveltejs/kit/hooks';
import { getStore, limits } from '#lib/server/context.ts';
import { SESSION_COOKIE } from '#lib/server/cookies.ts';
import { env, isSecureOrigin } from '#lib/server/env.ts';
import { clientKey } from '#lib/server/ratelimit.ts';
import { isLocale, LOCALE_COOKIE, pickLocale, say, setLocale, t } from '#lib/i18n/index.ts';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

const text = (status: number, body: string) =>
	new Response(body, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } });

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

	// CSRF: every state-changing request must come from this origin, whatever its content type.
	if (!safe && request.headers.get('origin') !== env().APP_ORIGIN) {
		return text(403, 'Cross-site request refused.');
	}

	// The waiting tab asks every few seconds whether its connection is finished: that counts as reading.
	const bucket = url.pathname === '/connect/status' ? limits.read : url.pathname.startsWith('/auth/') ? limits.auth : safe ? limits.read : limits.write;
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
		return new Response(null, { status: 303, headers: { location: `${back.pathname}${back.search}`, 'set-cookie': event.cookies.serialize(LOCALE_COOKIE, asked, { path: '/', httpOnly: true, sameSite: 'lax', secure: isSecureOrigin(), maxAge: 365 * 24 * 60 * 60 }) } });
	}
	const kept = event.cookies.get(LOCALE_COOKIE);
	event.locals.locale = isLocale(kept) ? kept : pickLocale(request.headers.get('accept-language'));
	setLocale(event.locals.locale);

	const sessionId = event.cookies.get(SESSION_COOKIE());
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
	const teamLink = url.pathname.startsWith('/team/');
	if (event.locals.user || url.pathname.startsWith('/auth/') || url.pathname.startsWith('/app') || url.pathname.startsWith('/connect/') || teamLink) {
		h.set('Cache-Control', 'no-store');
	}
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
