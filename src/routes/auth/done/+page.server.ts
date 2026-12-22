import { redirect } from '@sveltejs/kit';
import { getStore } from '#lib/server/context.ts';
import { CLAIM_COOKIE, clearClaimCookie, setSessionCookie, setTeamCookie } from '#lib/server/cookies.ts';
import { safeEqual } from '#lib/server/crypto.ts';
import { TEAM_TOKEN } from '#lib/team.ts';
import type { Actions, PageServerLoad, RequestEvent } from './$types';

const claimOf = (raw: string | undefined) => (raw && raw.length <= 200 ? raw : undefined);

/**
 * Shown in the browser the return from Hevy arrived in, when that is not the browser that started.
 * It says which account was connected. Nobody is signed in, here or in the browser that started,
 * until a button on this page is pressed.
 */
export const load: PageServerLoad = ({ cookies, locals }) => {
	const claim = claimOf(cookies.get(CLAIM_COOKIE()));
	const found = claim ? getStore().peekClaim(claim) : undefined;
	const user = found ? getStore().getUser(found.userId) : undefined;
	if (!found || !user) {
		clearClaimCookie(cookies);
		redirect(303, '/');
	}
	return {
		username: user.username,
		tag: found.tag,
		// Already signed in here as someone else: say so before anything switches.
		current: locals.user && locals.user.id !== user.id ? locals.user.username : null
	};
};

/** The claim in the cookie, if it is the one the page that was shown belongs to. */
async function shownClaim({ cookies, request }: RequestEvent): Promise<string | undefined> {
	const claim = claimOf(cookies.get(CLAIM_COOKIE()));
	const tag = (await request.formData()).get('tag');
	const found = claim ? getStore().peekClaim(claim) : undefined;
	return claim && found && typeof tag === 'string' && safeEqual(tag, found.tag) ? claim : undefined;
}

const refused = (reason: string): never => {
	console.error(JSON.stringify({ event: 'oauth_failed', step: 'continue', reason }));
	redirect(303, '/?connect=failed');
};

export const actions: Actions = {
	/** "Continue here": signs this browser in, once, and lets the browser that started sign in too. */
	here: async (event) => {
		const { cookies, locals } = event;
		const claim = await shownClaim(event);
		clearClaimCookie(cookies);
		const store = getStore();
		const used = claim ? store.useClaim(claim, true) : undefined;
		if (!used || !store.getUser(used.userId)) return refused('claim-unknown-used-or-expired');
		if (locals.sessionId) store.destroySession(locals.sessionId);
		setSessionCookie(cookies, store.createSession(used.userId));
		// A team link the connection started from is offered again here; /app sends the visitor to it.
		if (used.team && TEAM_TOKEN.test(used.team)) setTeamCookie(cookies, used.team);
		redirect(303, '/app');
	},

	/** "Continue in the browser where I started": confirms, and signs nobody in here. */
	there: async (event) => {
		const claim = await shownClaim(event);
		const used = claim ? getStore().useClaim(claim, false) : undefined;
		if (!used) {
			clearClaimCookie(event.cookies);
			return refused('claim-unknown-used-or-expired');
		}
		return { confirmed: true };
	}

};
