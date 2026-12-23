import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DEMO_ATHLETES, DEMO_MUSCLES, DEMO_NOW, demoRoutines, demoSessions } from '../demo';
import { parseDayPrefix } from '../dayprefix';
import { buildWeek } from '../week';
import { ES } from './es';
import { messageKeys } from './extract';
import { dayEvery, dayLong, dayTitle, keyOf, listOf, pickLocale, setLocale, t } from './index';

const walk = (dir: string): string[] =>
	readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		return statSync(path).isDirectory() ? walk(path) : [path];
	});
const SOURCES = walk('src').filter((f) => /\.(ts|svelte)$/.test(f) && !/\.test\.ts$/.test(f) && !f.includes('/i18n/') && !f.includes('evidence/data'));
const read = (file: string) => readFileSync(file, 'utf8');
const placeholders = (text: string) => [...text.matchAll(/\{(\d+)\}/g)].map((m) => m[1]).sort().join(',');

afterEach(() => setLocale('en'));

describe('the Spanish catalogue', () => {
	const used = new Map<string, string>();
	for (const file of SOURCES) for (const key of messageKeys(read(file))) if (!used.has(key)) used.set(key, file);

	it('finds the messages in the code', () => {
		expect(used.size).toBeGreaterThan(600);
		expect(used.has('Confirm and send to Hevy')).toBe(true);
		// A message on the server is written say(locale)`…`: found the same way.
		expect(used.has('There is nothing to send.')).toBe(true);
	});

	it('has a Spanish text for every message', () => {
		const missing = [...used].filter(([key]) => !(key in ES)).map(([key, file]) => `${file}: ${key}`);
		expect(missing).toEqual([]);
	});

	it('holds nothing the code no longer uses', () => {
		expect(Object.keys(ES).filter((key) => !used.has(key))).toEqual([]);
	});

	it('keeps every value of a message, and adds none', () => {
		const wrong = Object.entries(ES).filter(([key, es]) => placeholders(key) !== placeholders(es)).map(([key]) => key);
		expect(wrong).toEqual([]);
	});

	it('has no empty text, no English quotation marks and no stray space', () => {
		const odd = Object.entries(ES)
			.filter(([key, es]) => es === '' || es.includes('"') || es.includes('\\') || (es !== es.trim() && key === key.trim()) || /\s\s/.test(es))
			.map(([key]) => key);
		expect(odd).toEqual([]);
	});

	it('keeps the leading and trailing shape of fragments joined to other text', () => {
		const pieces = Object.entries(ES).filter(([key]) => key !== key.trim());
		for (const [key, es] of pieces) {
			expect(/^\s/.test(es), key).toBe(/^\s/.test(key));
			expect(/\s$/.test(es), key).toBe(/\s$/.test(key));
		}
	});

	it('does not leave a long sentence in English by accident', () => {
		const same = Object.entries(ES).filter(([key, es]) => key === es && key.split(' ').length > 2).map(([key]) => key);
		expect(same).toEqual([]);
	});

	it('keeps "Lighter: …." a prefix and a full stop, which the plan cuts apart', () => {
		expect(ES['Lighter: {0}.']).toMatch(/^[^{]+: \{0\}\.$/);
	});
});

describe('no text in a page escapes translation', () => {
	// Prose pages have one file per language; the evidence page stays in English on purpose.
	const pages = SOURCES.filter((f) => f.endsWith('.svelte') && !/\/(En|Es)\.svelte$/.test(f) && !f.includes('routes/evidence/'));
	const BRAND = /\b(Matchweek|Match|week|Hevy|MD|DELETE|EN|ES)\b/g;

	/** The markup with scripts, styles, comments and every {expression} taken out. */
	function markup(source: string): string {
		let html = source.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '').replace(/<!--[\s\S]*?-->/g, '');
		let out = '';
		let depth = 0;
		for (const ch of html) {
			if (ch === '{') depth++;
			else if (ch === '}') depth--;
			else if (depth === 0) out += ch;
		}
		return out;
	}

	it('finds the pages', () => expect(pages.length).toBeGreaterThan(12));

	it.each(pages)('%s has no hardcoded words between its tags', (file) => {
		const text = markup(read(file))
			.replace(/<[^>]*>/g, '\n')
			.replace(BRAND, '')
			.split('\n')
			.map((line) => line.trim())
			.filter((line) => /\p{L}{2,}/u.test(line));
		expect(text).toEqual([]);
	});

	it.each(pages)('%s has no hardcoded label, placeholder or title', (file) => {
		const found = [...markup(read(file)).matchAll(/\s(aria-label|placeholder|title|alt|content)="([^"]*\p{L}{2,}[^"]*)"/gu)].map((m) => m[0].trim()).filter((a) => !/^content="(width=|#|noindex)/.test(a));
		expect(found).toEqual([]);
	});
});

describe('the pages written once per language', () => {
	const shape = (file: string) => [...read(file).matchAll(/<(h1|h2|h3|p|li|ul|ol|section|table|tr|a)\b/g)].map((m) => m[1]).join(' ');
	it.each(['how-it-works', 'privacy', 'terms'])('%s has the same structure in both', (page) => {
		expect(shape(`src/routes/${page}/Es.svelte`)).toBe(shape(`src/routes/${page}/En.svelte`));
	});
	it.each(['how-it-works', 'privacy', 'terms'])('%s links to the same places in both', (page) => {
		const links = (file: string) => [...read(file).matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
		expect(links(`src/routes/${page}/Es.svelte`)).toEqual(links(`src/routes/${page}/En.svelte`));
	});
});

describe('choosing the language', () => {
	it('takes the first of ours the browser lists', () => {
		expect(pickLocale('es-ES,es;q=0.9,en;q=0.8')).toBe('es');
		expect(pickLocale('en-GB,en;q=0.9,es;q=0.5')).toBe('en');
		expect(pickLocale('ca-ES,ca;q=0.9,es;q=0.8,en;q=0.7')).toBe('es');
		expect(pickLocale('en;q=0.3, es-MX;q=0.9')).toBe('es');
	});
	it('falls back to English', () => {
		expect(pickLocale('de-DE,de;q=0.9')).toBe('en');
		expect(pickLocale('')).toBe('en');
		expect(pickLocale(null)).toBe('en');
		expect(pickLocale('*')).toBe('en');
	});
});

describe('messages', () => {
	it('reads as written in English', () => {
		expect(t`${3} of ${5}`).toBe('3 of 5');
	});
	it('comes from the catalogue in Spanish, with its values', () => {
		setLocale('es');
		expect(t`${3} of ${5}`).toBe('3 de 5');
		expect(t`Confirm and send to Hevy`).toBe('Confirmar y enviar a Hevy');
	});
	it('makes the key the extractor makes', () => {
		expect(keyOf(['', ' of ', ''])).toBe('{0} of {1}');
	});
	it('names days and lists the Spanish way', () => {
		setLocale('es');
		expect(dayLong(2)).toBe('miércoles');
		expect(dayTitle(5)).toBe('Sábado');
		expect(dayEvery(0)).toBe('los lunes');
		expect(dayEvery(5)).toBe('los sábados');
		expect(listOf(['lunes', 'sábado', 'domingo'])).toBe('lunes, sábado y domingo');
	});
});

describe('a week planned in Spanish', () => {
	const build = (id: string, locale: 'en' | 'es') => buildWeek({ routines: demoRoutines(id), muscles: DEMO_MUSCLES, schedule: DEMO_ATHLETES.find((a) => a.id === id)!.schedule, sessions: demoSessions(id), now: DEMO_NOW, locale });
	// Everything a visitor reads from a week, leaving out what goes to Hevy as data.
	const words = (value: unknown, out: string[] = []): string[] => {
		if (typeof value === 'string') out.push(value);
		else if (Array.isArray(value)) value.forEach((v) => words(v, out));
		else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) if (!['body', 'routineId', 'id', 'sport', 'rule', 'badge', 'place', 'originalTitle', 'auto', 'needs', 'kind', 'labels', 'change', 'dayWord'].includes(k)) words(v, out);
		return out;
	};
	const ENGLISH = /\b(the|and|your|you|before|after|sets|set|week|weeks|match|race|practice|lighter|moved|unchanged|legs|leg|day|days|from|with|this|is|are|on|of|to failure|keep|left|rest)\b/i;

	it.each(DEMO_ATHLETES.map((a) => a.id))('%s: no English sentence is left in it', (id) => {
		setLocale('es');
		const names = new Set(demoRoutines(id).flatMap((r) => [r.title, ...r.exercises.map((e) => String((e as { title?: unknown }).title ?? ''))]));
		const week = build(id, 'es');
		const english = words(week).filter((text) => ENGLISH.test([...names].reduce((s, name) => (name ? s.split(name).join('') : s), text)));
		expect(english).toEqual([]);
	});

	it('plans the same week in both languages', () => {
		for (const { id } of DEMO_ATHLETES) {
			const en = build(id, 'en');
			const es = build(id, 'es');
			expect(es.changes, id).toBe(en.changes);
			expect(es.days.map((d) => [d.lift?.routineId, d.lift?.badge, d.lift?.minute]), id).toEqual(en.days.map((d) => [d.lift?.routineId, d.lift?.badge, d.lift?.minute]));
		}
	});

	it('names the copies for Hevy in Spanish', () => {
		setLocale('es');
		const titles = build('footballer', 'es').sends.map((s) => s.newTitle);
		expect(titles).toEqual(['Lun · MD+1 · Empuje', 'Mié · MD-4 · Pierna (movida)', 'Vie · MD-2 · Tracción (movida)']);
		setLocale('en');
		expect(build('footballer', 'en').sends.map((s) => s.newTitle)).toEqual(['Mon · MD+1 · Push', 'Wed · MD-4 · Legs (moved)', 'Fri · MD-2 · Pull (moved)']);
	});

	it('leaves the language as the caller asked, whatever was set before', () => {
		setLocale('es');
		expect(build('footballer', 'en').days[0].name).toBe('Monday');
		setLocale('en');
		expect(build('footballer', 'es').days[0].name).toBe('Lunes');
	});

	it('reads a Spanish day at the front of a routine name as a day, like an English one', () => {
		expect(parseDayPrefix('Mié · Pierna')).toMatchObject({ weekday: 2, rest: 'Pierna' });
		expect(parseDayPrefix('Sáb · Tracción')?.weekday).toBe(5);
	});
});
