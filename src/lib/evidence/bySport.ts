import { RULES } from './data';

/**
 * Some rules cover several sports at once, each with its own studies. On a plan card only the
 * part for the athlete's own sports is shown: a marathoner does not need the handball papers.
 * `general` sources are behind the rule for every sport. The full rule is on the evidence page.
 */
interface Part {
	/** What the rule says for this sport. Omitted where the general text already says it. */
	text?: string;
	strength?: string;
	sources: readonly string[];
}

const BY_SPORT: Record<string, { general: readonly string[]; sports: Record<string, Part> }> = {
	R23: {
		general: [],
		sports: {
			running: {
				text: 'After a race, hard leg work waits by distance: 5K 24 h, 10K 48 h, half marathon 72 h, marathon 7 days and then a second week with at most a moderate leg session, ultra 14 days. In the first 72 h after a marathon or an ultra no leg work is planned at all. Before a half marathon or longer, the last hard leg session is at least 72 h out. Loaded calf work counts as leg work. Easy runs carry no restriction.',
				strength: 'Moderate for a half marathon and the first week after a marathon; Limited for a 5K, an ultra and calf work; Expert consensus for a 10K and the second week after a marathon',
				sources: ['Petersen2007', 'Kwiecien2021', 'Kobayashi2005', 'MartinezNavarro2021', 'Wang2025', 'Wang2025b', 'Zhou2026', 'Millet2011', 'Pons2023', 'Nahan2026', 'Dorn2012', 'Saldanha2008']
			},
			tennis: {
				text: 'After doubles, or a singles match up to about 2.5 h, hard leg work waits 24 h; after a longer singles match, 48 h.',
				strength: 'Limited',
				sources: ['Ojala2013', 'Gescheit2015', 'Gomes2014', 'GalloSalazar2017', 'Colomar2022', 'Armstrong2023']
			},
			handball: { text: 'After a handball match, hard leg work waits 48 h.', strength: 'Limited: no study measures one to three days after a single match, so the 48 h is judgement', sources: ['Ronglan2006'] },
			grappling: { text: 'After a grappling competition, hard leg work waits 48 h.', strength: 'Limited', sources: ['BTC2025', 'Detanico2017'] },
			cycling: {
				text: 'After a road race, a time trial or a sportive, hard leg work waits 24 h; after a sprint-heavy race (criterium, track, mountain bike) or more than 4 h at race effort, 48 h. Cycling damages muscle far less than running, which is why the wait is shorter than after a running race of the same length.',
				strength: 'Limited (laboratory rides, not races); Expert consensus for the 4 h line',
				sources: ['Almquist2021', 'LloriaVarella2023', 'Green2011', 'Milioni2021', 'Protzen2026', 'Klaris2024', 'RodriguezMarroyo2017', 'Nieman2014', 'Brownstein2022', 'Millet2004']
			},
			swimming: { text: 'After a swimming race there is no leg rule. Before one, the day before and the race day are kept free of hard leg work.', strength: 'Limited', sources: ['GonzalezRave2026'] }
		}
	},
	R25: {
		general: ['Refalo2023', 'ParejaBlanco2017', 'ParejaBlanco2020', 'Belcher2019', 'Margoni2025', 'Harrison2023'],
		sports: {
			tennis: { sources: ['TerrazaRebollo2021'] },
			swimming: { sources: ['Arsoniadis2024', 'McGowan2017', 'Tsoltos2023'] },
			grappling: { sources: ['Fagundes2025', 'Andreato2015b'] }
		}
	},
	R26: {
		general: [],
		sports: {
			tennis: { sources: ['GalloSalazar2017', 'MooreReed2016', 'Ojala2013', 'Armstrong2023'] },
			swimming: { sources: ['Wu2023', 'McKinlay2020', 'Yoma2021'] },
			grappling: { sources: ['BTC2025', 'Detanico2017', 'Barbas2011'] }
		}
	},
	R15: {
		general: ['Andersson2017'],
		sports: {
			volleyball: { sources: ['Reeser2010'] },
			padel: { sources: ['Dahmen2023'] },
			swimming: { sources: ['Tavares2025', 'Manske2015', 'Batalha2018', 'Yoma2022'] },
			tennis: { sources: ['Treiber1998', 'Deng2024', 'Johansson2026'] }
		}
	}
};

export interface RuleView {
	text: string;
	strength: string;
	caveat: string;
	sources: readonly string[];
	/** True when only part of the rule is shown. */
	narrowed: boolean;
}

/** The rule as shown on a plan card: for a multi-sport rule, only what concerns these sports. */
export function ruleFor(rule: string, sports: readonly string[] = []): RuleView | undefined {
	const full = RULES[rule as keyof typeof RULES];
	if (!full) return undefined;
	const all = { text: full.text, strength: full.strength, caveat: full.caveat, sources: full.sources as readonly string[], narrowed: false };
	const split = BY_SPORT[rule];
	const mine = split ? sports.filter((s) => split.sports[s]) : [];
	// "Other sport" and anything unlisted: nothing to narrow by, so the whole rule is shown.
	if (!split || mine.length === 0) return all;
	const parts = mine.map((s) => split.sports[s]);
	const texts = parts.map((p) => p.text).filter(Boolean);
	const strengths = parts.map((p) => p.strength).filter(Boolean);
	const wanted = new Set([...split.general, ...parts.flatMap((p) => p.sources)]);
	const sources = full.sources.filter((k) => wanted.has(k));
	return {
		text: texts.length ? `${texts.join(' ')} These hours are app defaults.` : full.text,
		strength: strengths.length ? strengths.join('. ') : full.strength,
		caveat: full.caveat,
		sources: sources.length ? sources : full.sources,
		narrowed: true
	};
}

export const SPLIT_RULES = BY_SPORT;
