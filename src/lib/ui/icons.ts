import { t } from '../i18n';
import type { LiftCard } from '../week';
import { badgeWord } from '../words';

/** The colour family of a session's badge: what happened to it this week. */
export const badgeOf = (lift: Pick<LiftCard, 'badge' | 'stillTooClose'>): { tone: 'ok' | 'lighter' | 'moved' | 'warn'; text: string } =>
	lift.stillTooClose
		? { tone: 'warn', text: t`too close` }
		: lift.badge === 'unchanged'
			? { tone: 'ok', text: badgeWord(lift.badge) }
			: { tone: lift.badge === 'moved' ? 'moved' : 'lighter', text: badgeWord(lift.badge) };

export { plainDay } from '../words';
