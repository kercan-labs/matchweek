import { ES } from './es';

/**
 * Two interface languages. English is the source: every message is written in the code as
 * t`…`, and the English text is the key the Spanish catalogue (es.ts) is looked up by.
 * A message with no translation falls back to English; a test fails the build before that happens.
 *
 * The language in use is one module-level value. In the browser there is one visitor. On the
 * server it is set at the start of each synchronous piece of work that produces text (a page
 * render, a week being built, an answer being written): never read after an `await` without
 * setting it again.
 */
export const LOCALES = ['en', 'es'] as const;
export type Locale = (typeof LOCALES)[number];
export const LOCALE_NAME: Record<Locale, string> = { en: 'English', es: 'Español' };
export const LOCALE_COOKIE = 'mw_lang';

let current: Locale = 'en';

export const isLocale = (value: unknown): value is Locale => value === 'en' || value === 'es';
export const setLocale = (locale: Locale | undefined): void => {
	current = locale ?? 'en';
};
export const getLocale = (): Locale => current;

/** The language a browser asks for, from its Accept-Language header: the first of ours it lists. */
export function pickLocale(header: string | null | undefined): Locale {
	const wanted = (header ?? '')
		.split(',')
		.map((part) => {
			const [tag, q] = part.trim().split(';q=');
			return { tag: tag.toLowerCase().split('-')[0], q: q === undefined ? 1 : Number(q) || 0 };
		})
		.sort((a, b) => b.q - a.q);
	return wanted.map((w) => w.tag).find(isLocale) ?? 'en';
}

const keys = new WeakMap<TemplateStringsArray, string>();
/** The catalogue key of a template: its text with {0}, {1}… where the values go. */
export const keyOf = (strings: readonly string[]): string => strings.reduce((key, part, i) => `${key}{${i - 1}}${part}`);

/** A message. English reads exactly as written; Spanish comes from the catalogue. */
export function t(strings: TemplateStringsArray, ...values: unknown[]): string {
	if (current !== 'en') {
		let key = keys.get(strings);
		if (key === undefined) keys.set(strings, (key = keyOf(strings)));
		const found = ES[key];
		if (found !== undefined) return found.replace(/\{(\d+)\}/g, (_, i: string) => String(values[Number(i)] ?? ''));
	}
	return strings.reduce((out, part, i) => `${out}${String(values[i - 1] ?? '')}${part}`);
}

/** "Monday, Saturday and Sunday" / "lunes, sábado y domingo". */
export const listOf = (items: readonly string[]): string => new Intl.ListFormat(current === 'es' ? 'es-ES' : 'en-GB', { style: 'long', type: 'conjunction' }).format(items);

const DAYS: Record<Locale, { long: readonly string[]; short: readonly string[] }> = {
	en: {
		long: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
		short: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
	},
	es: {
		long: ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'],
		short: ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
	}
};
/** A weekday inside a sentence: "Friday", "viernes" (Spanish days take no capital). */
export const dayLong = (weekday: number): string => DAYS[current].long[weekday];
/** A weekday as a heading: "Friday", "Viernes". */
export const dayTitle = (weekday: number): string => dayLong(weekday).replace(/^./, (c) => c.toUpperCase());
export const dayShort = (weekday: number): string => DAYS[current].short[weekday];

/** "3 Jan" / "3 ene", with the year when asked. */
export const dateShort = (iso: string, withYear = false): string =>
	new Intl.DateTimeFormat(current === 'es' ? 'es-ES' : 'en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC', ...(withYear ? { year: 'numeric' } : {}) }).format(new Date(`${iso}T00:00:00Z`));
/** A weekday that repeats: "Mondays" / "los lunes". */
export const dayEvery = (weekday: number): string => (current === 'es' ? `los ${DAYS.es.long[weekday]}${weekday >= 5 ? 's' : ''}` : `${DAYS.en.long[weekday]}s`);

/** For an answer written on the server after an `await`: sets the language, then gives the message function. */
export const say = (locale: Locale | undefined): typeof t => {
	setLocale(locale);
	return t;
};
