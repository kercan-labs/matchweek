import type { LayoutServerLoad } from './$types';

/** Whether this browser is signed in: the header then leads to the visitor's own week. */
export const load: LayoutServerLoad = ({ locals }) => ({ signedIn: Boolean(locals.user), locale: locals.locale });
