import { fail, redirect } from '@sveltejs/kit';
import { getSender, getStore, getSync } from '#lib/server/context.ts';
import { clearSessionCookie, clearTeamCookie, TEAM_COOKIE } from '#lib/server/cookies.ts';
import { primaryOrigin } from '#lib/server/env.ts';
import { fixtureLine, fixturesOf, readFixtures, storeFixtures, TEAM_TOKEN } from '#lib/team.ts';
import { HevyRefused, HevyUnavailable, ReconnectRequired, WriteOutsideFolder } from '#lib/server/hevy/client.ts';
import { PreviewStale, SendInProgress, type WeekView } from '#lib/server/send.ts';
import { say, setLocale, type Locale } from '#lib/i18n/index.ts';
import type { PastSession } from '#lib/lookback.ts';
import type { Actions, PageServerLoad } from './$types';

/** "this" or "next" when the visitor asked for a week; otherwise the planner chooses. */
/** Titles and lines start with the day ("Tue · …", "Tuesday: …"): list them Monday first. */
const DAYS3 = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const DIAS3 = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const dayIndex = (line: string) => Math.max(DAYS3.indexOf(line.slice(0, 3)), DIAS3.indexOf(line.slice(0, 3)));
const inWeekOrder = (lines: string[]): string[] => [...lines].sort((a, b) => dayIndex(a) - dayIndex(b));
const count = (value: string | null): number => Math.min(99, Math.max(0, Math.trunc(Number(value)) || 0));
const whichWeek = (value: unknown): 'this' | 'next' | undefined => (value === 'this' || value === 'next' ? value : undefined);

export const load: PageServerLoad = async ({ locals, cookies, url }) => {
	const user = locals.user;
	if (!user) redirect(303, '/');
	getStore().touch(user.id);

	// Came here from a team link and has just connected: back to the link, where they confirm adding it.
	const invited = cookies.get(TEAM_COOKIE());
	if (invited) {
		clearTeamCookie(cookies);
		// A link switched off in the meantime is simply forgotten.
		if (TEAM_TOKEN.test(invited) && getStore().teamFixtures(invited)) redirect(303, `/team/${invited}`);
	}
	const sender = getSender();

	let week: WeekView | null = null;
	let sessions: PastSession[] = [];
	try {
		week = await sender.preview(user.id, whichWeek(url.searchParams.get('week')), locals.locale);
		sessions = await getSync().pastSessions(user.id);
	} catch (error) {
		if (error instanceof ReconnectRequired) {
			clearSessionCookie(cookies);
			redirect(303, '/?connect=expired');
		}
		if (!(error instanceof HevyUnavailable)) throw error;
	}

	return {
		username: user.username,
		schedule: sender.schedule(user.id),
		week,
		// Times and set counts only; which routine a workout came from and the weights lifted stay on the server.
		sessions: sessions.map(({ routineId: _routineId, best: _best, ...rest }) => rest),
		now: Date.now(),
		asked: whichWeek(url.searchParams.get('week')),
		fresh: url.searchParams.has('fresh'),
		// What the refresh found. Only small counts are shown, whatever the address says.
		found: url.searchParams.has('new') ? { added: count(url.searchParams.get('new')), gone: count(url.searchParams.get('gone')) } : null,
		teamAdded: url.searchParams.get('team') === 'added',
		team: teamLink(user.id, locals.locale)
	};
};

/** The user's own team link, if they made one. */
function teamLink(userId: number, locale: Locale) {
	const link = getStore().getTeamLink(userId);
	if (!link) return null;
	try {
		const fixtures = readFixtures(link.body);
		setLocale(locale);
		return { url: `${primaryOrigin()}/team/${link.token}`, name: fixtures.name, lines: fixtures.events.map(fixtureLine) };
	} catch {
		return null;
	}
}

export const actions: Actions = {
	/**
	 * Makes or updates the team link. Only which sessions to share and the team's name come from the
	 * form; the sessions themselves are read from the user's saved week.
	 */
	share: async ({ request, locals }) => {
		if (!locals.user) redirect(303, '/');
		const form = await request.formData();
		const ids = form.getAll('event').filter((v): v is string => typeof v === 'string' && v.length <= 40).slice(0, 14);
		const fixtures = fixturesOf(getSender().schedule(locals.user.id).events, ids, String(form.get('name') ?? ''));
		if (fixtures.events.length === 0) return fail(400, { teamError: say(locals.locale)`Choose at least one match or practice to share.` });
		getStore().setTeamLink(locals.user.id, storeFixtures(fixtures));
		return { shared: true };
	},

	/** Switches the team link off. */
	unshare: async ({ locals }) => {
		if (!locals.user) redirect(303, '/');
		getStore().revokeTeamLink(locals.user.id);
		return { unshared: true };
	},

	/** Writes the week shown on the page into the Matchweek folder. The fingerprints tie the confirmation to what was shown. */
	send: async ({ request, locals, cookies }) => {
		if (!locals.user) redirect(303, '/');
		const form = await request.formData();
		const confirmed = form
			.getAll('routine')
			.filter((v): v is string => typeof v === 'string' && v.length <= 160 && v.includes('|'))
			.slice(0, 8)
			.map((v) => ({ routineId: v.slice(0, v.lastIndexOf('|')), digest: v.slice(v.lastIndexOf('|') + 1) }));
		if (confirmed.length === 0) return fail(400, { error: say(locals.locale)`There is nothing to send.` });

		try {
			// The week that was on the page, so that what is written is what was shown.
			const result = await getSender().send(locals.user.id, confirmed, whichWeek(form.get('week')), locals.locale);
			console.info(JSON.stringify({ event: 'send_done', created: result.created.length, updated: result.updated.length, retired: result.retired, kept: result.kept }));
			return { done: true, created: result.created.length, updated: result.updated.length, retired: result.retired, kept: result.kept, sent: inWeekOrder([...result.updated, ...result.created]), own: inWeekOrder(result.own) };
		} catch (error) {
			// What went wrong, for the operator: the kind of failure and Hevy's status and code. Never tokens or routine content.
			console.error(
				JSON.stringify({
					event: 'send_failed',
					kind: error instanceof Error ? error.name || error.constructor.name : 'unknown',
					...(error instanceof HevyRefused ? { status: error.status, code: error.code } : {})
				})
			);
			if (error instanceof ReconnectRequired) {
				clearSessionCookie(cookies);
				redirect(303, '/?connect=expired');
			}
			if (error instanceof PreviewStale) {
				return fail(409, { error: say(locals.locale)`Your week or your routines changed after this plan was shown, so nothing was created. Check the plan and confirm again.` });
			}
			if (error instanceof WriteOutsideFolder) {
				return fail(409, { error: say(locals.locale)`A routine in your Matchweek folder was moved or renamed in Hevy, so it was left alone and the send stopped there. Tap Refresh from Hevy, then send again.` });
			}
			if (error instanceof SendInProgress) {
				return fail(409, { error: say(locals.locale)`A send is already running. Wait a moment, then reload this page.` });
			}
			if (error instanceof HevyRefused && error.code === 'routine-limit-exceeded') {
				return fail(409, { error: say(locals.locale)`Hevy did not create the routine: your account has reached its routine limit (free Hevy accounts hold four routines). Your own routines were not changed. Follow the plan on this page, or free up space in Hevy.` });
			}
			if (error instanceof HevyRefused || error instanceof HevyUnavailable) {
				return fail(502, { error: say(locals.locale)`Hevy did not accept the request, so the Matchweek folder may be incomplete. Your own routines were not changed. Try again in a moment.` });
			}
			throw error;
		}
	}
};
