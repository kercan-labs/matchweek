/**
 * Finds every t`…` message in a source text and returns its catalogue key: the same key the
 * running app computes (index.ts, keyOf). Used by the test that keeps the Spanish catalogue complete.
 */
export function messageKeys(source: string): string[] {
	const keys: string[] = [];
	let i = 0;
	while (i < source.length) {
		// say(locale)`…` is the same message function, used on the server.
		const said = /\bsay\([^()]*\)`/g;
		said.lastIndex = i;
		const viaSay = said.exec(source);
		const direct = source.indexOf('t`', i);
		const fromSay = Boolean(viaSay && (direct === -1 || viaSay.index < direct));
		const at = fromSay && viaSay ? viaSay.index + viaSay[0].length - 2 : direct;
		if (at === -1) break;
		// `t` must be the whole name: not the end of another identifier ("split`").
		const before = at === 0 ? ' ' : source[at - 1];
		if (!fromSay && /[\w$.]/.test(before)) {
			i = at + 2;
			continue;
		}
		const read = readTemplate(source, at + 2);
		keys.push(read.key);
		// Messages nested inside ${…} are found on the next rounds: only step past the opening.
		i = at + 2;
	}
	return keys;
}

/** Reads a template literal's text from just after its opening backtick; ${…} becomes {n}. */
function readTemplate(source: string, start: number): { key: string; end: number } {
	let key = '';
	let n = 0;
	let i = start;
	while (i < source.length && source[i] !== '`') {
		if (source[i] === '$' && source[i + 1] === '{') {
			i = skipExpression(source, i + 2);
			key += `{${n++}}`;
		} else {
			key += source[i];
			i++;
		}
	}
	return { key, end: i + 1 };
}

/** Steps over a ${…} expression, including strings and templates nested in it; returns the index after its closing brace. */
function skipExpression(source: string, start: number): number {
	let depth = 1;
	let i = start;
	while (i < source.length && depth > 0) {
		const c = source[i];
		if (c === '`') i = readTemplate(source, i + 1).end;
		else if (c === "'" || c === '"') {
			i++;
			while (i < source.length && source[i] !== c) i += source[i] === '\\' ? 2 : 1;
			i++;
		} else {
			if (c === '{') depth++;
			if (c === '}') depth--;
			i++;
		}
	}
	return i;
}
