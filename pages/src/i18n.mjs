/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * Other languages (docs/PLAN.md §40 step 1, DS 0.81.0). The engine, the data object, the recordings and every rule that
 * reads a word stay in English: a word is a code there ("jump", "ease off"). Translation happens only where a word
 * reaches you: the Grid and this window (tr, trName, callText) and the voice (spoken). English is the source and the
 * fallback: a phrase with no translation, or text that isn't in the table (your own race card notes, a segment plan's
 * words), shows and is said in English, by an English voice.
 *
 * The table: one entry per English phrase, {id (stable), en, es?, ...}. en may hold slots: {n} a number, {pu} a power-up
 * name (as Zwift shows it), {names} free text (riders' names, never translated), {side} left / right (translated through
 * the table's side.* entries). A translation is a string, or {screen, say} when the voice wants other words than the
 * tile (shorter, or said out). Numbers in a translation may take plural forms: {n|minuto|minutos} (Intl.PluralRules).
 * Pure: no Sauce imports; the language is set by the window (setLanguage) from the Experimental tab's switch.
 */

import {speechText} from './engine/speech.mjs';
import {ES, STATUS as ES_STATUS} from './lang/es.mjs';
import {FR, STATUS as FR_STATUS} from './lang/fr.mjs';
import {DE, STATUS as DE_STATUS} from './lang/de.mjs';
import {IT, STATUS as IT_STATUS} from './lang/it.mjs';
import {PT, STATUS as PT_STATUS} from './lang/pt.mjs';
import {NL, STATUS as NL_STATUS} from './lang/nl.mjs';
import {CA, STATUS as CA_STATUS} from './lang/ca.mjs';

/*
 * The languages and each one's phrases by id (lang/<code>.mjs; status 'draft' = not yet reviewed by a racer who speaks
 * it). The Experimental tab's Language choice picks one (LANGUAGE_KEY, a global key, so the Grid follows): 'en', a
 * shipped language, or 'custom' = your own (CUSTOM_NAME_KEY, CUSTOM_CODE_KEY: a name and the code that picks the voice),
 * which starts from English and is translated in the review list (the user, 2026-12-07: "have the user name the
 * language and make their own").
 */
export const LANGS = {
    en: {label: 'English', voice: 'en'},
    es: {label: 'Español', voice: 'es', phrases: ES, status: ES_STATUS},
    fr: {label: 'Français', voice: 'fr', phrases: FR, status: FR_STATUS},
    de: {label: 'Deutsch', voice: 'de', phrases: DE, status: DE_STATUS},
    it: {label: 'Italiano', voice: 'it', phrases: IT, status: IT_STATUS},
    pt: {label: 'Português (Brasil)', voice: 'pt-BR', phrases: PT, status: PT_STATUS},
    nl: {label: 'Nederlands', voice: 'nl', phrases: NL, status: NL_STATUS},
    ca: {label: 'Català', voice: 'ca', phrases: CA, status: CA_STATUS},
};
export const LANGUAGE_KEY = '/directorSportifLanguage';
export const CUSTOM_NAME_KEY = '/directorSportifLanguageName';
export const CUSTOM_CODE_KEY = '/directorSportifLanguageCode';
/*
 * The rider's "I understand and accept" (the user, 2026-12-07: "the languages may or may not be translated correctly
 * ... we are trying our best to help you, but we may not get it right"): until it's ticked, English whatever is chosen.
 */
export const ACCEPT_KEY = '/directorSportifLanguageAccepted';
export const LANGUAGE_KEYS = [LANGUAGE_KEY, CUSTOM_NAME_KEY, CUSTOM_CODE_KEY, ACCEPT_KEY];

/* A language code as typed ("CA", " pt-BR ") -> 'ca', 'pt-br'; null if it isn't one. */
export function languageCode(x) {
    const s = String(x ?? '').trim().toLowerCase().replace('_', '-');
    if (!/^[a-z]{2,3}(-[a-z0-9]{2,4})?$/.test(s)) return null;
    try {
        return Intl.getCanonicalLocales(s)[0] ? s : null;
    } catch (e) {
        return null;
    }
}

/*
 * Your own language: added to LANGS (custom: true, no shipped phrases), the one added before removed. A shipped
 * language's code ('es') just picks that language. Returns the code, or null.
 */
export function setCustomLanguage({code, name} = {}) {
    const c = languageCode(code);
    for (const [k, v] of Object.entries(LANGS)) if (v.custom && k !== c) delete LANGS[k];
    if (!c || c === 'en') return null;
    if (LANGS[c] && !LANGS[c].custom) return c;
    const label = String(name ?? '').trim().slice(0, 40) || c;
    LANGS[c] = {label, voice: c, custom: true, phrases: {}, status: 'custom'};
    return c;
}

/*
 * A rider's own fixes (the Experimental tab's review list; PLAN §40 step 3): {lang: {id: text}}, kept in the global key
 * OVERRIDES_KEY so the Grid uses them too. They win over the shipped phrases; one that drops or adds a slot is ignored
 * (the shipped phrase stays), so a typo can't break a call.
 */
export const OVERRIDES_KEY = '/directorSportifPhrases';
let overrides = {};
export function setOverrides(o, table = null) {
    overrides = {};
    for (const [lang, m] of Object.entries(o && typeof o === 'object' ? o : {})) {
        if (!LANGS[lang] || !m || typeof m !== 'object') continue;
        for (const [id, text] of Object.entries(m)) {
            const e = (table || PHRASES).find(x => x.id === id);
            if (!e || typeof text !== 'string' || !text.trim()) continue;
            if (slotsOf(text).sort().join(',') !== slotsOf(e.en).sort().join(',')) continue;
            (overrides[lang] ||= {})[id] = text.trim();
        }
    }
    return overrides;
}
export const overridesNow = () => overrides;

/*
 * The language from the settings store's values (get(key)); your own language is added to LANGS on the way. English
 * until the translations' terms are accepted (ACCEPT_KEY).
 */
export function languageFrom(get) {
    try {
        const v = get && get(ACCEPT_KEY) === true ? get(LANGUAGE_KEY) : 'en';
        if (v === 'custom') return setCustomLanguage({code: get(CUSTOM_CODE_KEY), name: get(CUSTOM_NAME_KEY)}) || 'en';
        setCustomLanguage({});
        return LANGS[v] ? v : 'en';
    } catch (e) {
        return 'en';
    }
}

let current = 'en';
export const setLanguage = lang => { current = LANGS[lang] ? lang : 'en'; return current; };
export const language = () => current;

/*
 * The phrases. Every word the Director Sportif shows or says, in English, grouped as the code makes them. Translations
 * come per language, by id, in lang/<code>.mjs (Spanish: Claude's draft, 2026-12-07, for a racer's review).
 */
const P = (id, en, more = {}) => ({id, en, ...more});
export const PHRASES = [
    // tile names (the Grid's and Sauce's field names; a name you typed for a tile is never translated)
    P('tile.position', 'Position'), P('tile.holding', 'Holding'), P('tile.pack', 'Pack cost'), P('tile.net', 'Net draft'), P('tile.bump', 'Contact'),
    P('tile.alt', 'Altitude'), P('tile.totop', 'To the top'),
    P('tile.blocked', 'Blocked'), P('tile.passing', 'Passing'), P('tile.gap', 'Wheel gap'), P('tile.gap-est', 'Est. wheel gap'),
    P('tile.side', 'L/R'), P('tile.tuck', 'Tuck'), P('tile.tuck-drag', 'Tuck drag'), P('tile.cda', 'CdA'), P('tile.surface', 'Surface'),
    P('tile.frc', 'FRC'), P('tile.demand', 'Demand'), P('tile.burrito', 'Burritos'), P('tile.group', 'Group'),
    P('tile.director', 'Director'), P('tile.words', 'Words'), P('tile.power', 'Power'), P('tile.speed', 'Speed'),
    P('tile.draft', 'Draft'), P('tile.cadence', 'Cadence'), P('tile.hr', 'HR'), P('tile.grade', 'Grade'), P('tile.intent', 'Intent'),
    // the meters' words (ds-data.mjs VOCAB)
    P('w.no-map', 'no map'), P('w.stay', 'stay'), P('w.sit-in', 'sit in'), P('w.split', 'split'), P('w.losing-group', 'losing group'),
    P('w.gap', 'gap'), P('w.back-off', 'back off'), P('w.drift-back', 'drift back'), P('w.close-up', 'close up'),
    P('w.find-wheel', 'find a wheel'), P('w.hold-wheel', 'hold a wheel'), P('w.change-wheel', 'change wheel'), P('w.hold', 'hold'),
    P('w.easy', 'easy'), P('w.ease-off', 'ease off'), P('w.moving-up', 'moving up'), P('w.drifting', 'drifting'),
    P('w.front', 'front'), P('w.room', 'room'), P('w.box', 'box'), P('w.edge', 'edge'),
    P('w.drop-back', 'drop back'), P('w.go-harder', 'go harder'), P('w.go-wide', 'go wide'),
    P('w.block-left', 'block left'), P('w.block-right', 'block right'), P('w.beside', 'beside'), P('w.no-draft', 'no draft'),
    P('w.supertuck', 'supertuck'), P('w.supertuck-in', 'supertuck in {n}'), P('w.coast', 'coast'), P('w.tuck', 'tuck'),
    P('w.in-draft', 'in draft'), P('w.no-tuck', 'no tuck'), P('w.move-over', 'move over'), P('w.done', 'done'), P('w.low', 'low'),
    P('w.empty', 'empty'), P('w.jump', 'jump'),
    P('surface.wood', 'wood'), P('surface.brick', 'brick'), P('surface.cobbles', 'cobbles'), P('surface.dirt', 'dirt'),
    P('surface.gravel', 'gravel'), P('surface.grass', 'grass'), P('surface.sand', 'sand'), P('surface.ice', 'ice'),
    // tile notes (meter-fields.mjs)
    P('note.ftp', '{n}% FTP'), P('note.fired', '{n} of {m} fired'),
    // the director's calls (ds-data.mjs CALL_WORDS, directorCalls)
    P('c.climb', 'climb'), P('c.move-up', 'move up'), P('c.hold-spot', 'hold spot'), P('c.stay-in-line', 'stay in line'),
    P('c.top-ten', 'top ten'), P('c.good-spot', 'good spot'), P('c.sprint', 'sprint'), P('c.get-wheel', 'get a wheel'),
    P('c.last-wheel', 'last wheel, be ready'), P('c.jump-now', 'jump now'), P('c.keep-going', 'keep going'),
    P('c.safe-coast', 'safe, coast'), P('c.ease-ftp', 'ease to FTP'), P('c.can-go', 'you can go'), P('c.go-aero', 'go, AERO'),
    P('c.wheel-jump', 'wheel, jump'), P('c.wheel-jump-light', 'wheel, jump light'), P('c.wheel-jump-medium', 'wheel, jump medium'),
    P('c.wheel-jump-hard', 'wheel, jump hard'), P('c.drift-left', 'drift left'), P('c.drift-right', 'drift right'),
    P('c.dig-in', 'dig in'), P('c.get-in-line', 'get in line'), P('c.give-room', 'give room'),
    P('c.skip-it', 'skip it'), P('c.position', 'position'), P('c.kom', 'KOM'), P('c.kom-line', 'KOM line'),
    P('c.sprint-line', 'sprint line'), P('c.use-pu', 'use {pu}'), P('c.keep-pu', 'keep {pu}'), P('c.pu-now', '{pu} now'),
    P('c.pu-at-jump', '{pu} at jump'), P('c.pu', '{pu}'),
    P('c.burrito-move', 'burrito, move over'), P('c.burritos-done', 'burritos done'), P('c.steep', 'steep'), P('c.over-top', 'over top'),
    P('side.left', 'left'), P('side.right', 'right'),
    P('c.flyer', 'flyer, go'), P('c.two-flyers', 'two flyers, go'),
    P('c.hr-missing', '{names}: no heart rate'), P('c.hr-back', '{names}: heart rate back'),
    P('c.bridge-now', 'bridge now'), P('c.bridge-last', 'last chance to bridge'), P('c.bridge-climb', 'bridge on the climb'),
    P('c.bridge', 'bridge'), P('c.bridge-far', 'too far to bridge'), P('c.attack', 'attack'), P('c.hold-w', 'hold {n}'), P('c.front-going', 'front going'), P('c.front-going-w', 'front going {n}'),
    P('c.made-it', 'made it'),
    P('c.togo-min', '{n} minutes to go'), P('c.togo-1min', '1 minute to go'), P('c.togo-s', '{n} seconds to go'),
    P('c.swap-coast', 'coast to a stop'), P('c.swap-now', 'swap now'), P('c.swap-go', 'go go go'),
    // the plan check at an event's start (v0.87.0, intent.mjs ask)
    P('c.plan-pick', 'pick your plan'), P('c.plan-save', 'plan: save energy?'), P('c.plan-cover', 'plan: cover moves?'),
    P('c.plan-front', 'plan: ride at the front?'), P('c.plan-make-group', 'plan: make the group?'),
    // pen reminders (v0.92.0, reminders.mjs reminderText): a name is the bike / wheels / card as set or loaded
    P('r.bike', 'bike: {names}?'), P('r.bike-q', 'bike?'), P('r.wheels', 'wheels: {names}?'), P('r.wheels-q', 'wheels?'),
    P('r.card', 'race card: {names}?'), P('r.no-card', 'no race card?'), P('r.hr', 'heart rate: {n}?'),
    P('r.no-hr', 'no heart rate?'), P('r.jersey', 'jersey?'),
    P('c.start-in', 'start in {n} seconds'),   // v0.92.0: in the pen
    P('c.ramp-up', 'ramp up power'),           // v0.94.0: in the pen, 5 s before the start
    P('r.yes', 'Yes'), P('r.yes-all', 'Yes to all'),   // v0.94.0: the reminder box's buttons
    P('r.pick', 'not it? pick yours'),                 // 2026-12-25: the bike / wheels reminder's list
    // the pen setup (2026-12-25, pen-setup.mjs): what Set up now will do, said as "pen setup?"
    P('p.setup', 'pen setup: {names}'), P('p.setup-check', 'pen setup: check the bike'), P('p.setup-q', 'pen setup?'),
    P('p.go', 'Set up now'), P('p.running', 'setting up…'),
    P('c.join-min', 'join in {n} minutes'), P('c.join-1min', 'join in 1 minute'), P('c.join-now', 'join now: {n} seconds'),
    P('c.next-min', 'next event in {n} minutes'), P('c.next-1min', 'next event in 1 minute'), P('c.next-s', 'next event: {n} seconds'),
    // a call's seconds (calls.mjs callWords): "steep in 25 for 10"
    P('frame.in', '{word} in {n}'), P('frame.for', '{word} for {n}'), P('frame.in-for', '{word} in {n} for {m}'),
    // the voice's units (engine/speech.mjs speechText says them in English)
    P('say.kmh', '{n} kilometers an hour'), P('say.kmh-more', '{n} kilometers an hour faster'), P('say.mph', '{n} miles an hour'),
    P('say.watts', '{n} watts'), P('say.seconds', '{n} seconds'), P('say.meters', '{n} meters'), P('say.km', '{n} kilometers'),
    P('say.feet', '{n} feet'), P('say.percent', '{n} percent'),
];

/*
 * Pig Latin (the user, 2026-12-07: "As a joke, could you support pig latin easily?"): made from the English by rule, not
 * written, so every phrase has it and a new one gets it for free. A word's first consonants go to its end + "ay"
 * ("close" -> "oseclay"), a word starting with a vowel gets "way" ("up" -> "upway"); "qu" moves together, "y" after
 * the first letter is a vowel. Slots ({n}, {pu}…), numbers and capitals-only words (FTP, KOM, AERO) stay as they are;
 * a capital first letter stays first. Said by an English voice. Handy as a test too: any English left on the Grid is a
 * word the table misses.
 */
export function pigLatinWord(w) {
    if (/^[A-Z]{2,}$/.test(w) || /^[A-Z][a-z]?[A-Z]/.test(w)) return w;   // FTP, KOM, AERO, CdA
    const cap = /^[A-Z]/.test(w);
    const lower = w.toLowerCase();
    const m = /^(qu|[^aeiou]*?qu|[^aeiouy]+|y(?=[aeiou])|)(.*)$/.exec(lower);
    const out = m[1] ? `${m[2]}${m[1]}ay` : `${lower}way`;
    return cap ? out[0].toUpperCase() + out.slice(1) : out;
}
export const pigLatin = s => String(s).split(/(\{[^}]*\})/).map(part => (/^\{/.test(part) ? part :
    part.replace(/[A-Za-z]+/g, pigLatinWord))).join('');
LANGS.pig = {label: 'Pig Latin (Igpay Atinlay)', voice: 'en', status: 'generated',
             phrases: Object.fromEntries(PHRASES.map(e => [e.id, pigLatin(e.en)]))};

/* The power-up names as Zwift shows them: a {pu} slot takes one of these. */
export const POWERUP_WORDS = ['AERO', 'VAN', 'GHOST', 'BURRITO', 'ARROWS', 'FEATHER', 'ANVIL'];

const SLOT = {
    n: '-?\\d+(?:[.,]\\d+)?', m: '-?\\d+(?:[.,]\\d+)?', pu: POWERUP_WORDS.join('|'), names: '.+?', side: 'left|right',
};
const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const slotsOf = s => [...String(s).matchAll(/\{(\w+)(?:\|[^}]*)?\}/g)].map(m => m[1]);

/* English phrase -> {entry, re} (whole-text match). Built once; a table passed in (tests) builds its own. */
function compile(table) {
    const exact = new Map(), patterns = [];
    for (const e of table) {
        if (!/\{/.test(e.en)) { exact.set(e.en, e); continue; }
        const re = new RegExp('^' + e.en.split(/(\{\w+\})/).map(part => {
            const m = /^\{(\w+)\}$/.exec(part);
            return m ? `(?<${m[1]}>${SLOT[m[1]] || '.+?'})` : escRe(part);
        }).join('') + '$');
        patterns.push({entry: e, re});
    }
    return {exact, patterns, byId: new Map(table.map(e => [e.id, e]))};
}
const COMPILED = compile(PHRASES);
const compiledFor = table => (table === PHRASES ? COMPILED : compile(table));

/* An entry's text in a language: {screen, say} or null (none). Your fix, then the entry's own, then the language file. */
function textIn(entry, lang) {
    if (!entry) return null;
    const mine = overrides[lang]?.[entry.id];
    if (mine) return {screen: mine, say: mine};
    const t = entry[lang] ?? LANGS[lang]?.phrases?.[entry.id];
    if (t == null || t === '') return null;
    return typeof t === 'string' ? {screen: t, say: t} : {screen: t.screen ?? t.say, say: t.say ?? t.screen};
}

/* Fill a translation's slots: {n}, {n|one|other} plural forms, {side} through the table. */
function fill(text, slots, lang, c) {
    return text.replace(/\{(\w+)(?:\|([^}]*))?\}/g, (all, name, forms) => {
        const v = slots[name];
        if (v == null) return '';
        if (forms) {
            const [one, other = one] = forms.split('|');
            let k = 'other';
            try { k = new Intl.PluralRules(lang).select(Number(String(v).replace(',', '.'))); } catch (e) { /* a code Intl doesn't know */ }
            return `${localNumber(v, lang)} ${k === 'one' ? one : other}`;
        }
        if (name === 'side') {
            const s = c.byId.get(`side.${v}`);
            return (s && textIn(s, lang)?.screen) || v;
        }
        return name === 'n' || name === 'm' ? localNumber(v, lang) : String(v);
    });
}

/* A number as written in the language: "1.5" -> "1,5" in Spanish. Text that isn't a plain number is left alone. */
export function localNumber(v, lang = current) {
    const s = String(v);
    if (lang === 'en' || !/^[-+−]?\d+(\.\d+)?$/.test(s)) return s;
    let sep = '.';
    try { sep = (1.5).toLocaleString(lang).includes(',') ? ',' : '.'; } catch (e) { /* a code Intl doesn't know */ }
    return sep === ',' ? s.replace('.', ',') : s;
}

/*
 * One piece of English text in the language: {text, translated}. Exact phrases first, then the slotted ones. Not in
 * the table, or no translation: the English back, translated false.
 */
export function translate(text, {lang = current, spoken = false, table = PHRASES} = {}) {
    const s = String(text ?? '');
    if (!s || lang === 'en' || !LANGS[lang] && table === PHRASES) return {text: s, translated: false};
    const c = compiledFor(table);
    const hit = c.exact.get(s);
    if (hit) {
        const t = textIn(hit, lang);
        return t ? {text: spoken ? t.say : t.screen, translated: true} : {text: s, translated: false};
    }
    for (const {entry, re} of c.patterns) {
        const m = re.exec(s);
        if (!m) continue;
        const t = textIn(entry, lang);
        return t ? {text: fill(spoken ? t.say : t.screen, m.groups || {}, lang, c), translated: true} : {text: s, translated: false};
    }
    return {text: s, translated: false};
}
export const tr = (text, o) => translate(text, o).text;

/* A tile's name (the meter's own name; a name the rider typed never comes here). */
export const trName = (name, o) => tr(name, o);

/* Is this English text in the table (a phrase the Director Sportif can translate)? For the tests. */
export function inTable(text, table = PHRASES) {
    const c = compiledFor(table);
    return c.exact.has(String(text)) || c.patterns.some(p => p.re.test(String(text)));
}

/*
 * A call as shown or said: its word and its seconds ("steep in 25 for 10"), in the language. The frame is translated
 * only with the word (a rider's own note keeps English all through).
 */
export function callText(c, {lang = current, spoken = false, table = PHRASES} = {}) {
    if (!c) return {text: '', translated: false};
    const w = translate(c.word, {lang, spoken, table});
    const n = Number.isFinite(c.in) ? Math.round(c.in) : null, m = Number.isFinite(c.for) ? Math.round(c.for) : null;
    if (n == null && m == null) return w;
    const english = `${c.word}${n != null ? ` in ${n}` : ''}${m != null ? ` for ${m}` : ''}`;
    if (!w.translated) return {text: english, translated: false};
    const id = n != null && m != null ? 'frame.in-for' : n != null ? 'frame.in' : 'frame.for';
    const f = textIn(compiledFor(table).byId.get(id), lang);
    if (!f) return {text: english, translated: false};
    return {text: fill(spoken ? f.say : f.screen, {word: w.text, n: n ?? m, m}, lang, compiledFor(table)), translated: true};
}

/*
 * Words ready for the voice: {text, lang}. English goes through speechText (units said out) and an English voice; a
 * translated line has its units said out by the table's say.* phrases and is spoken by a voice for its language.
 */
const UNIT_SAYS = [
    [/\+(\d+(?:[.,]\d+)?) km\/h/g, 'say.kmh-more'], [/(\d+(?:[.,]\d+)?)\+? km\/h/g, 'say.kmh'], [/(\d+(?:[.,]\d+)?)\+? mph/g, 'say.mph'],
    [/(\d+) W\b/g, 'say.watts'], [/(\d+) s\b/g, 'say.seconds'], [/(\d+(?:[.,]\d+)?) km\b/g, 'say.km'],
    [/(\d+(?:[.,]\d+)?) m\b/g, 'say.meters'], [/(\d+(?:[.,]\d+)?) ft\b/g, 'say.feet'], [/(\d+(?:[.,]\d+)?)%/g, 'say.percent'],
];
export function spoken(line, {lang = current, translated = true, table = PHRASES} = {}) {
    if (lang === 'en' || !translated) return {text: speechText(line), lang: null};
    const c = compiledFor(table);
    let s = String(line ?? '');
    for (const [re, id] of UNIT_SAYS) {
        const t = textIn(c.byId.get(id), lang);
        if (t) s = s.replace(re, (all, n) => fill(t.say, {n}, lang, c));
    }
    return {text: s.replace(/\s+/g, ' ').trim(), lang: LANGS[lang]?.voice || lang};
}

/*
 * The spoken length check (PLAN §40): the time to say a translation against the English, from syllables (vowel groups:
 * rough, the same rule both sides) at each language's usual rate (English ~6.2 syllables a second, Spanish ~7.8: Spanish
 * has more syllables but says them faster). The countdowns allow for the words said before the number, so a phrase that
 * takes much longer makes them late: SAY_EXTRA_MAX_S more than the English (a short word's extra syllable is nothing).
 * Tile names are never said: left out. A warning for the reviewer, not an error.
 */
export const syllables = s => (String(s).replace(/\{[^}]*\}/g, ' ').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').match(/[aeiouy]+/g) || []).length;
/* Pellegrino et al. 2011 (en, es, fr, de, it); pt, nl, ca estimated from their neighbors. */
export const SYLLABLES_PER_S = {en: 6.2, es: 7.8, fr: 7.2, de: 6.0, it: 7.0, pt: 7.3, nl: 6.0, ca: 7.3};
export const SAY_EXTRA_MAX_S = 0.5;
export const sayTimeS = (s, lang) => syllables(s) / (SYLLABLES_PER_S[lang] || SYLLABLES_PER_S.en);
export function tooLong(table = PHRASES, lang = 'es') {
    return table.filter(e => !/^tile\./.test(e.id) && textIn(e, lang)).map(e => {
        const say = textIn(e, lang).say;
        return {id: e.id, en: e.en, say, extraS: sayTimeS(say, lang) - sayTimeS(e.en, 'en')};
    }).filter(x => x.extraS > SAY_EXTRA_MAX_S);
}

/* Problems in a table: duplicate ids or English, a translation whose slots differ from the English. For the tests. */
export function tableProblems(table = PHRASES) {
    const out = [], ids = new Set(), ens = new Set();
    for (const e of table) {
        if (ids.has(e.id)) out.push(`duplicate id ${e.id}`);
        if (ens.has(e.en)) out.push(`duplicate English "${e.en}"`);
        ids.add(e.id);
        ens.add(e.en);
        const want = slotsOf(e.en).sort().join(',');
        for (const lang of Object.keys(LANGS).filter(l => l !== 'en')) {
            const t = textIn(e, lang);
            if (!t) continue;
            for (const x of [t.screen, t.say]) {
                const got = slotsOf(x).sort().join(',');
                if (got !== want) out.push(`${e.id} (${lang}): slots {${got}} where the English has {${want}}`);
            }
        }
    }
    return out;
}

/*
 * A phrase as it would really appear, for the review list's ▶ (PLAN §40 step 3): its slots filled with sample values
 * and run through the same code as a live call. {screen, say: {text, lang}}.
 */
const SAMPLE_SLOTS = {n: '20', m: '10', pu: 'AERO', names: 'Ana', side: 'left'};
const UNIT_SAMPLES = {'say.kmh': '20 km/h', 'say.kmh-more': '+3 km/h', 'say.mph': '20 mph', 'say.watts': '300 W',
                      'say.seconds': '20 s', 'say.meters': '400 m', 'say.km': '1.2 km', 'say.feet': '30 ft', 'say.percent': '8%'};
export function sampleOf(id, lang = current) {
    const e = COMPILED.byId.get(id);
    if (!e) return null;
    if (UNIT_SAMPLES[id]) {
        const say = spoken(UNIT_SAMPLES[id], {lang, translated: lang !== 'en'});
        return {screen: UNIT_SAMPLES[id], say};
    }
    if (/^frame\./.test(id)) {
        const c = {word: 'steep', in: id === 'frame.for' ? null : 20, for: id === 'frame.in' ? null : 10};
        const t = callText(c, {lang}), s = callText(c, {lang, spoken: true});
        return {screen: t.text, say: spoken(s.text, {lang, translated: s.translated})};
    }
    const english = e.en.replace(/\{(\w+)\}/g, (all, k) => SAMPLE_SLOTS[k] ?? all);
    const t = translate(english, {lang}), s = translate(english, {lang, spoken: true});
    return {screen: t.text, say: spoken(s.text, {lang, translated: s.translated})};
}

/* The rider's fixes as a file to send (the review list's export): only the phrases changed from the shipped ones. */
export function exportOverrides(lang, {dsVersion = null, at = new Date()} = {}) {
    const mine = overrides[lang] || {};
    const changes = PHRASES.filter(e => mine[e.id]).map(e => ({id: e.id, en: e.en,
        was: (() => { const t = e[lang] ?? LANGS[lang]?.phrases?.[e.id]; return t == null ? null : typeof t === 'string' ? t : t.screen; })(),
        yours: mine[e.id]}));
    return {kind: 'director-sportif-phrases', v: 1, lang, name: LANGS[lang]?.label || lang, ds: dsVersion, status: LANGS[lang]?.status || null,
            at: at.toISOString(), changes};
}

/* The shipped text of a phrase in a language (the screen's), or null. */
export function shippedText(id, lang) {
    const e = COMPILED.byId.get(id);
    const t = e ? e[lang] ?? LANGS[lang]?.phrases?.[id] : null;
    return t == null ? null : typeof t === 'string' ? t : t.screen ?? t.say;
}

/* A rider's text for a phrase: null if fine, else what is wrong (a slot dropped or added, empty). */
export function phraseProblem(id, text) {
    const e = COMPILED.byId.get(id);
    if (!e) return 'not a phrase';
    if (!String(text || '').trim()) return 'empty';
    const want = slotsOf(e.en), got = slotsOf(text);
    const lost = want.filter(s => !got.includes(s)), extra = got.filter(s => !want.includes(s));
    if (lost.length) return `keep ${lost.map(s => `{${s}}`).join(' ')}`;
    if (extra.length) return `${extra.map(s => `{${s}}`).join(' ')} is not filled in here`;
    return null;
}

/*
 * A reviewer's file (exportOverrides) merged into a language's phrases (scripts/lang-merge.mjs): {phrases, applied,
 * skipped: [{id, why}]}. A change is taken only for a phrase that exists, whose English hasn't changed since the file
 * was made, and that keeps the English slots.
 */
export function mergePhrases(phrases, file) {
    const out = {...phrases}, applied = [], skipped = [];
    if (!file || file.kind !== 'director-sportif-phrases' || !Array.isArray(file.changes)) {
        return {phrases: out, applied, skipped: [{id: null, why: 'not a Director Sportif phrases file'}]};
    }
    for (const c of file.changes) {
        const e = c && COMPILED.byId.get(c.id);
        if (!e) { skipped.push({id: c && c.id, why: 'no such phrase'}); continue; }
        if (c.en !== e.en) { skipped.push({id: c.id, why: `the English changed ("${c.en}" -> "${e.en}")`}); continue; }
        const bad = phraseProblem(c.id, c.yours);
        if (bad) { skipped.push({id: c.id, why: bad}); continue; }
        out[c.id] = String(c.yours).trim();
        applied.push({id: c.id, was: c.was, now: out[c.id]});
    }
    return {phrases: out, applied, skipped};
}
