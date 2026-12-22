import type { Cookies } from '@sveltejs/kit';
import { isSecureOrigin } from './env';
import { SESSION_TTL_MS } from './store';

/** `__Host-` pins the cookie to this exact host over HTTPS; plain HTTP is only ever localhost. */
const name = (base: string) => (isSecureOrigin() ? `__Host-${base}` : base);

export const SESSION_COOKIE = () => name('mw_session');
export const OAUTH_COOKIE = () => name('mw_oauth');

const base = () => ({ path: '/', httpOnly: true, secure: isSecureOrigin(), sameSite: 'lax' as const });

export function setSessionCookie(cookies: Cookies, sessionId: string): void {
	cookies.set(SESSION_COOKIE(), sessionId, { ...base(), maxAge: Math.floor(SESSION_TTL_MS / 1000) });
}

export function clearSessionCookie(cookies: Cookies): void {
	cookies.delete(SESSION_COOKIE(), base());
}

export function setOauthCookie(cookies: Cookies, value: string): void {
	cookies.set(OAUTH_COOKIE(), value, { ...base(), maxAge: 600 });
}

export const TEAM_COOKIE = () => name('mw_team');

/** Remembers, while a visitor connects to Hevy, which team link they came from. Half an hour. */
export function setTeamCookie(cookies: Cookies, token: string): void {
	cookies.set(TEAM_COOKIE(), token, { ...base(), maxAge: 1800 });
}

export function clearTeamCookie(cookies: Cookies): void {
	cookies.delete(TEAM_COOKIE(), base());
}

export const CLAIM_COOKIE = () => name('mw_claim');

/** In the browser the return from Hevy arrived in: lets it continue, once, within ten minutes. */
export function setClaimCookie(cookies: Cookies, claim: string): void {
	cookies.set(CLAIM_COOKIE(), claim, { ...base(), maxAge: 600 });
}

export function clearClaimCookie(cookies: Cookies): void {
	cookies.delete(CLAIM_COOKIE(), base());
}

export function clearOauthCookie(cookies: Cookies): void {
	cookies.delete(OAUTH_COOKIE(), base());
}
