# Language glossary: English → Spanish (es-ES)

Matchweek's interface is written in English and translated to Spanish as it is spoken in Spain by
people who play amateur sport and lift. This file is the reference for anyone who touches
`src/lib/i18n/es.ts` or the `Es.svelte` pages. A term is translated the same way everywhere.

## How it works

- English is the source. A message is written in the code as ``t`Send to Hevy` `` and the English
  text is the key of its Spanish text in `src/lib/i18n/es.ts`.
- The language is chosen from the browser (`Accept-Language`); the EN/ES link in the header
  overrides it and is remembered in the `mw_lang` cookie.
- Long prose pages (How it works, Privacy, Terms) have one file per language: `En.svelte`, `Es.svelte`.
- **Kept in English on purpose:** the `/evidence` page, the rule text and the source citations shown
  under "Why?". They quote studies and the checked evidence document; a note says so in Spanish.
- Tests (`src/lib/i18n/i18n.test.ts`) fail when a message has no Spanish text, when the catalogue
  holds a text the code no longer uses, when a page has words outside a message, and when a
  demo week built in Spanish still contains English.

## Voice

- **Tú**, never usted. Short sentences, the way a teammate or a club coach talks.
- Plain statements; no exclamation marks, no marketing tone, no promises about injuries.
- Spanish quotation marks «…» for names of buttons and folders.
- Days and months in lower case inside a sentence (`el miércoles`, `3 ene`); a capital only at the
  start of a heading or a routine name (`Mié · Pierna`).
- Ranges: "2 o 3 repeticiones", "48-72 horas" (hyphen, not a dash).
- Legal page name: "política de privacidad", not "aviso".
- Decimal comma (`2,5 h`), a space before `%` (`5 %`), 24-hour times.
- Brand and product names are not translated: Matchweek, Hevy.

## Sport

| English | Spanish | Note |
| --- | --- | --- |
| match | partido | |
| race | carrera | |
| competition | competición | short form "compe" only where space is very tight |
| practice (team training) | entreno | colloquial and universal in Spain; "entrenamiento" for a logged gym workout |
| fixtures (team) | calendario / partidos y entrenos | "jornada" is one league round, so it is not used for a team's whole list |
| match day | día de partido | |
| day before | víspera | "la víspera de tu partido" |
| football (11-a-side) | fútbol (11) | |
| 5-a-side / futsal | fútbol sala / fútbol 7 | |
| basketball | baloncesto | not "básquet" |
| handball | balonmano | |
| volleyball | voleibol | |
| padel | pádel | with accent |
| running | running | as used by Spanish runners; a session is "salida a correr", an easy run "rodaje suave"; a race distance is "un 5K", "un 10K" |
| sprint | esprint | the RAE spelling, used throughout |
| intervals | series | runner's word; context separates it from gym sets |
| cycling / ride | ciclismo / salida en bici | |
| criterium, sportive | critérium, marcha cicloturista | |
| grappling | lucha (judo, BJJ, grappling) | "sparring" stays |
| singles / doubles | individuales / dobles | |
| tournament | torneo | |
| court (padel, tennis) | pista | not "cancha" |
| low-key (match) | sin importancia | "un partido sin importancia" |
| main race / match | carrera / partido importante | |
| taper | puesta a punto | for a team match: "aflojar el gimnasio antes" (an action, not a promised result) |
| hitter, blocker, setter, libero | atacante, central, colocador, líbero | |

## Gym

| English | Spanish | Note |
| --- | --- | --- |
| to lift / lifting | hacer pesas | lifting days are "días de pesas", wherever they happen; "día de gimnasio" is only a day at the gym as opposed to a day at home |
| routine | rutina | Hevy's own word in Spanish |
| workout (logged) | entrenamiento | |
| session | sesión | |
| set / working set | serie / serie efectiva | |
| rep | repetición | |
| to failure | al fallo | "a 2–3 repeticiones del fallo" |
| legs / leg work | pierna | singular, gym usage: "día de pierna", "pierna fuerte" |
| hard / light legs | pierna fuerte / pierna suave | |
| upper body / lower body | tren superior / tren inferior | |
| trunk | core | "zona lumbar" for lower back |
| push / pull / legs | empuje / tracción / pierna | not "tirón": to a footballer "un tirón" is a muscle strain |
| full body | cuerpo completo | |
| overhead press | press por encima de la cabeza | |
| hamstrings, groin (injury) | isquios, aductores | |
| Nordic hamstring curl | curl nórdico de isquios | |
| Copenhagen plank | plancha Copenhague | |
| rotator cuff, shoulder blades | manguito, escápulas | |
| band | goma | |
| soreness | agujetas | |
| lighter week (deload) | semana ligera (descarga) | |
| equipment | material | |
| bodyweight | peso corporal | |

## The plan

| English | Spanish | Note |
| --- | --- | --- |
| moved from Friday: Friday was… | movida del viernes: el viernes te tocaba… | a reason is said about the day the session left, never counted from today ("faltan", "hace") |
| unchanged | sin cambios | |
| moved | movida | feminine: agrees with "sesión / rutina" |
| lighter | más ligera | |
| too close | muy justa | too close to the match |
| left out (exercise) | fuera | |
| left for next week | para la semana que viene | |
| MD, MD-1, MD+1 | MD, MD-1, MD+1 | kept: the code coaches in Spain use too; the landing page explains it once |
| race day -1 | día de carrera -1 | |
| copy (of a routine) | copia | |
| folder | carpeta | |
| evidence (strong, moderate, limited) | evidencia (sólida, moderada, limitada) | |
| rule | regla | |
| suggestion | sugerencia | |
| team link | enlace del equipo | |
| teammates | compañeros de equipo | |
| sign out | cerrar sesión | |
| delete (data) | eliminar | the typed confirmation word stays `DELETE` |

## Names written to Hevy

Routine copies are named in the reader's language: `Mié · MD-1 · Pierna (más ligera)`,
`Vie · MD-2 · Tracción (movida)`. The athlete's own routine name is never translated. A copy from an
earlier week is marked `Antigua · …` (`Old · …` in English); both marks are recognised whatever
language the reader uses later.
