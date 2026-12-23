import { error, fail, redirect } from '@sveltejs/kit';
import { getSender, getStore } from '#lib/server/context.ts';
import { clearTeamCookie } from '#lib/server/cookies.ts';
import { say, setLocale, type Locale } from '#lib/i18n/index.ts';
import { fixtureLine, mergeFixtures, readFixtures, TEAM_TOKEN, type Fixtures } from '#lib/team.ts';
import type { Actions, PageServerLoad } from './$types';

/** One answer for a link that never existed, was switched off, or is malformed. */
function find(token: string, locale: Locale): { fixtures: Fixtures; tag: string } {
	const found = TEAM_TOKEN.test(token) ? getStore().teamFixtures(token) : undefined;
	if (!found) error(404, say(locale)`This team link does not exist or has been switched off.`);
	try {
		return { fixtures: readFixtures(found.body), tag: found.tag };
	} catch {
		error(404, say(locale)`This team link does not exist or has been switched off.`);
	}
}

/** Shows a team's fixtures to whoever holds the link. Reading it changes nothing. */
export const load: PageServerLoad = ({ params, locals, cookies }) => {
	const { fixtures } = find(params.token, locals.locale);
	setLocale(locals.locale);
	// Opening a link sets nothing. It is remembered only when the visitor presses "Connect" on this page.
	if (locals.user) clearTeamCookie(cookies);
	return { name: fixtures.name, lines: fixtures.events.map(fixtureLine), connected: Boolean(locals.user), token: params.token };
};

export const actions: Actions = {
	/** Adds the fixtures to the signed-in visitor's own week, when they press the button. */
	add: ({ params, locals, cookies }) => {
		if (!locals.user) redirect(303, '/');
		const { fixtures, tag } = find(params.token, locals.locale);
		clearTeamCookie(cookies);
		const merged = mergeFixtures(getSender().schedule(locals.user.id), fixtures, tag);
		if (!merged.ok) {
			return fail(409, { error: say(locals.locale)`Your week holds up to 14 matches and practices, and there is room for ${Math.max(merged.room, 0)} more. Remove some under "Edit my week", then open this link again.` });
		}
		getStore().setSchedule(locals.user.id, JSON.stringify(merged.schedule));
		redirect(303, '/app?team=added');
	}
};
