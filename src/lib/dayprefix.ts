import type { Weekday } from './engine/types';

/**
 * People name routines after the day they do them: "Sal · Üst A", "Wed - Legs".
 * That prefix is the owner's plan for the week, so the planner starts from it.
 */

type Lang = 'tr' | 'en' | 'es';

const NAMES: Record<Lang, { short: string[]; all: string[][] }> = {
	tr: {
		short: ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'],
		all: [
			['pazartesi', 'pzt', 'pts'],
			['salı', 'sali', 'sal'],
			['çarşamba', 'carsamba', 'çrş', 'çar', 'car'],
			['perşembe', 'persembe', 'prş', 'per'],
			['cuma', 'cum'],
			['cumartesi', 'cmt', 'cts'],
			['pazar', 'paz']
		]
	},
	es: {
		short: ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'],
		all: [
			['lunes', 'lun'],
			['martes', 'mar'],
			['miércoles', 'miercoles', 'mié', 'mie'],
			['jueves', 'jue'],
			['viernes', 'vie'],
			['sábado', 'sabado', 'sáb', 'sab'],
			['domingo', 'dom']
		]
	},
	en: {
		short: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
		all: [
			['monday', 'mon'],
			['tuesday', 'tues', 'tue'],
			['wednesday', 'weds', 'wed'],
			['thursday', 'thurs', 'thur', 'thu'],
			['friday', 'fri'],
			['saturday', 'sat'],
			['sunday', 'sun']
		]
	}
};

// Longest first, so "pazartesi" is not read as "paz" and "cumartesi" not as "cum".
const TOKENS = (Object.keys(NAMES) as Lang[])
	.flatMap((lang) => NAMES[lang].all.flatMap((tokens, weekday) => tokens.map((token) => ({ token, lang, weekday: weekday as Weekday }))))
	.sort((a, b) => b.token.length - a.token.length);

const LETTER = /[\p{L}\p{N}]/u;
const SEPARATOR = /^(\s*[·•\-–—:|/.,)]+\s*|\s+)/u;

export interface DayPrefix {
	weekday: Weekday;
	lang: Lang;
	/** The separator the owner used, kept so a renamed copy looks like theirs. */
	separator: string;
	/** The title without the day. */
	rest: string;
}

export function parseDayPrefix(title: string): DayPrefix | undefined {
	const lead = title.trimStart();
	// Turkish and English lower-case "I" differently; accept either reading.
	for (const lower of [lead.toLowerCase(), lead.toLocaleLowerCase('tr')]) {
		for (const { token, lang, weekday } of TOKENS) {
			if (!lower.startsWith(token)) continue;
			const next = lead[token.length];
			if (next !== undefined && LETTER.test(next)) continue;
			const tail = lead.slice(token.length);
			if (tail.trim() === '') return { weekday, lang, separator: ' · ', rest: lead.trim() };
			const separator = SEPARATOR.exec(tail);
			if (!separator) continue;
			return { weekday, lang, separator: separator[0], rest: tail.slice(separator[0].length).trim() };
		}
	}
	return undefined;
}

/** The title with its day set to `weekday`, in the owner's own style when they used one. */
export function withDay(title: string, weekday: Weekday): string {
	const prefix = parseDayPrefix(title);
	if (!prefix) return `${NAMES.en.short[weekday]} · ${title.trim()}`;
	return `${NAMES[prefix.lang].short[weekday]}${prefix.separator}${prefix.rest}`;
}
