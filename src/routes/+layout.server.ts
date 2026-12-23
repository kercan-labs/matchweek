import { primaryOrigin } from '#lib/server/env.ts';
import { viaTunnel } from '#lib/server/ratelimit.ts';
import type { LayoutServerLoad } from './$types';

/** Whether this browser is signed in: the header then leads to the visitor's own week. */
export const load: LayoutServerLoad = (event) => ({
	signedIn: Boolean(event.locals.user),
	locale: event.locals.locale,
	/** The address the site is known by, for shared links. */
	site: primaryOrigin(),
	/** This is the second address: signing in happens at the other one, so this tab cannot wait for it. */
	second: viaTunnel(event)
});
