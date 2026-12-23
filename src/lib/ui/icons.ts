import type { LiftCard } from '../week';

/** One picture per sport, for cards and pickers. Decoration only: the name is always written next to it. */
export const SPORT_ICON: Record<string, string> = {
	football: '⚽',
	fiveaside: '⚽',
	basketball: '🏀',
	volleyball: '🏐',
	handball: '🤾',
	tennis: '🎾',
	padel: '🎾',
	running: '🏃',
	cycling: '🚴',
	swimming: '🏊',
	grappling: '🤼',
	other: '🏅'
};

/** The colour family of a session's badge: what happened to it this week. */
export const badgeOf = (lift: Pick<LiftCard, 'badge' | 'stillTooClose'>): { tone: 'ok' | 'lighter' | 'moved' | 'warn'; text: string } =>
	lift.stillTooClose
		? { tone: 'warn', text: 'too close' }
		: lift.badge === 'unchanged'
			? { tone: 'ok', text: lift.badge }
			: { tone: lift.badge === 'moved' ? 'moved' : 'lighter', text: lift.badge };
