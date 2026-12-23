import { setLocale, t } from '#lib/i18n/index.ts';
import type { PageServerLoad } from './$types';

const MESSAGES: Record<string, () => string> = {
	declined: () => t`You declined the connection in Hevy. Nothing was stored.`,
	failed: () => t`The connection could not be completed. Please try again.`,
	unavailable: () => t`Hevy did not respond. Please try again in a few minutes.`,
	expired: () => t`Your Hevy connection has ended, so your data here was deleted. Connect again to continue.`
};

export const load: PageServerLoad = ({ url, locals }) => ({
	connected: Boolean(locals.user),
	// Only fixed strings chosen by a known code are shown; nothing from the URL is echoed.
	message: (setLocale(locals.locale), MESSAGES[url.searchParams.get('connect') ?? '']?.() ?? null),
	deleted: url.searchParams.get('deleted') === '1'
});
