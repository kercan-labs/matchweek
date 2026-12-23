import type { LiftCard } from '../week';

/** The colour family of a session's badge: what happened to it this week. */
export const badgeOf = (lift: Pick<LiftCard, 'badge' | 'stillTooClose'>): { tone: 'ok' | 'lighter' | 'moved' | 'warn'; text: string } =>
	lift.stillTooClose
		? { tone: 'warn', text: 'too close' }
		: lift.badge === 'unchanged'
			? { tone: 'ok', text: lift.badge }
			: { tone: lift.badge === 'moved' ? 'moved' : 'lighter', text: lift.badge };

/**
 * A day's place next to a competition, in plain words: "MD-1 volleyball" is "day before volleyball",
 * "race day -2" is "2 days before race". The short codes stay in routine titles sent to Hevy, where space is tight.
 */
export function plainDay(label: string): string {
	const m = /^(MD|race day|comp day) ?([+-])?(\d)?(?: (.+))?$/.exec(label);
	if (!m) return label;
	const [, word, sign, n, sport] = m;
	const what = sport ?? (word === 'MD' ? 'match' : word === 'race day' ? 'race' : 'comp');
	if (!sign) return sport ? `${sport} ${word === 'MD' ? 'match' : word === 'race day' ? 'race' : 'comp'} day` : word === 'MD' ? 'match day' : word;
	const days = n === '1' ? 'day' : `${n} days`;
	return `${days} ${sign === '-' ? 'before' : 'after'} ${what}`;
}
