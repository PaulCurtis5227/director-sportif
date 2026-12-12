/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * What the Grid can show (docs/DS-DISPLAY.md step 3), all read from the data object (ds-data.mjs) and nothing else:
 * - the meters: meter-fields.mjs, the same formatting as the meter window (one source);
 * - a word field per meter: the word big, in a slot of its own ("Position word" -> "back off");
 * - All words: the call and every meter's word at once, one line like the old messages to yourself;
 * - the basics the object passes through (power, speed, draft, cadence, your heart rate, grade), so a grid can mix
 *   them in without asking Sauce.
 * slotView() turns a slot + the latest object into what the slot shows, with its color: the slot's own thresholds
 * if set, else the meter's own level from the object. Pure (no Sauce imports): tested headless.
 */

import {meterFields, KMH_PER_MPH} from './meter-fields.mjs';
import {VOCAB, wordOf} from './ds-data.mjs';
import {rangeLevel, shownNumber, tileName} from './tiles.mjs';
import {callWords} from './calls.mjs';
import {levelFields} from './level-tiles.mjs';
import {tr, trName, localNumber} from './i18n.mjs';
import {intentView} from './intent.mjs';

/* Field id -> the meter in the data object it reads (for the meter's own level). */
export const METER_OF = {
    'ds-position': 'position', 'ds-holding': 'holding', 'ds-pack': 'pack', 'ds-net': 'net', 'ds-bump': 'bump', 'ds-alt': 'alt', 'ds-totop': 'totop', 'ds-blocked': 'blocked',
    'ds-pass': 'passing', 'ds-gap': 'gap', 'ds-side': 'side', 'ds-tuck': 'tuck', 'ds-group': 'group', 'ds-cda': 'cda',
    'ds-surface': 'surface', 'ds-frc': 'frc', 'ds-demand': 'demand', 'ds-burrito': 'burrito'
};

const NAMES = {
    position: 'Position', holding: 'Holding', pack: 'Pack cost', blocked: 'Blocked', passing: 'Passing', gap: 'Wheel gap',
    side: 'L/R', tuck: 'Tuck', surface: 'Surface', frc: 'FRC', demand: 'Demand', burrito: 'Burritos',
};

/* The words fields: one per meter that has words to say. */
function wordFields() {
    return Object.keys(NAMES).filter(k => Object.values(VOCAB[k]).some(w => w.word)).map(k => ({
        id: `ds-word-${k}`,
        shortName: NAMES[k],
        longName: `${NAMES[k]} word`,
        tooltip: `What ${NAMES[k]} says to do, big (the same word as under its number, and the voice).`,
        format: x => {
            const e = x && x.dsData && x.dsData.meters ? x.dsData.meters[k] : null;
            return e ? tr(wordOf(k, e.state)) || null : null;
        },
        suffix: '',
        meter: k,
        isWord: true,
    }));
}

/*
 * All words is advice only: the meter states that tell you to do something, in this order (legs and line first).
 * Descriptions stay out (Pack's "boxed" / "crowded", Gap's and L/R's "beside", surfaces, "stay", "hold", "drifting"):
 * replayed over the 2026-10-22 group ride they were most of the words and changed the text every ~4 s.
 * "hold a wheel" went too (v0.54.0): in 49% of any 10 s in a group, so it buried the rest (research/2026-11-01/intent-gate.mjs).
 */
export const ADVICE = {
    blocked: ['blocked', 'blocked-left', 'blocked-right'],
    passing: ['too-slow', 'go-wide', 'drop-back', 'rider-left', 'rider-right'],
    position: ['split', 'gapping', 'dropping', 'off-back', 'too-close', 'boxed', 'close-up', 'find-wheel', 'no-draft', 'sit-in'],
    holding: ['easy', 'blocked'],
    tuck: ['soon', 'stop'],
    frc: ['low', 'empty'],
    burrito: ['cone'],
};
export const WORDS_HOLD_S = 3;   // a word stays up at least this long after its meter stops saying it
const NO_HOLD = new Set(['passing']);   // PassWatch steadies these itself; held on, "go wide" outlived the pass

/*
 * Which way a word sends you (1 forward, -1 back, 0 neither): the meters and coaches each read their own part of the
 * race, so without this the line said "close up · ease off" (the user, 2026-11-02: "Code that told me to ease off didn't
 * know about code that told me to move up"). Sideways words ("step left", "use edge") go with either.
 */
const FORWARD = /^(split|gap|close up|gap opening|group shattering|shattering|find a wheel|go wide|go harder|move up|get a wheel|bridge.*|last chance to bridge|attack|jump( now)?|wheel, jump.*|you can go|keep going|dig in)$/;
const BACK = /^(ease off|ease to FTP|easy|back off|drift back|drop back|sit in|give room)$/;
export const wayOf = word => (FORWARD.test(word) ? 1 : BACK.test(word) ? -1 : 0);

/*
 * The advice showing now: the call (with its seconds, as the voice says it) and each meter's advice word, a word
 * said twice only once ("ease off" from Blocked and Holding). {text, level}: level = the worst of the meters speaking.
 * One way at a time: the first word that sends you somewhere (the call, then ADVICE's order) sets it, and what pulls
 * the other way is left out. hold (optional Map, kept between ticks): a word stays WORDS_HOLD_S after it goes, so the
 * tile doesn't flicker; a new word from the same meter replaces it at once, a word the other way ends it.
 */
export function allWords(data, hold = null) {
    if (!data) return {text: null, level: ''};
    const now = Number.isFinite(data.ts) ? data.ts : 0;
    const all = [];
    if (data.call) all.push({src: 'call', word: callWords(data.call), way: wayOf(data.call.word), level: '', call: data.call, at: now});
    // after your jump only the director's call; past the line nothing (v0.72.2; 2026-11-26 replay: "sit in · empty",
    // "back off", "close up" through the sprint, "losing group" and "shattering" after the line)
    const quietMeters = data.finale === 'sprint' || data.finale === 'done';
    for (const [k, states] of Object.entries(quietMeters ? {} : ADVICE)) {
        const e = data.meters?.[k];
        const w = e && states.includes(e.state) ? e.word || wordOf(k, e.state) : '';   // e.word: a word with a number
        if (w) all.push({src: k, word: w, shown: tr(w), way: wayOf(w), level: e.level || ''});   // shown: in your language
    }
    const way = all.find(x => x.way)?.way || 0;
    const said = all.filter(x => x.way !== -way || !way);
    let shown = said;
    if (hold) {
        if (quietMeters) for (const src of [...hold.keys()]) if (src !== 'call') hold.delete(src);
        if (way) for (const [src, x] of hold) if (x.way === -way) hold.delete(src);
        for (const x of said) hold.set(x.src, {...x, until: now + (NO_HOLD.has(x.src) ? 0 : WORDS_HOLD_S * 1000)});
        for (const [src, x] of hold) if (x.until < now) hold.delete(src);
        // a held countdown keeps counting (v0.67.2; 2026-11-15 video: "move right in 4" stood 4 s after the call ended,
        // read as the bend's 0): its seconds less the time since it was last said, gone once they run out
        for (const [src, x] of hold) {
            if (!x.call || x.at === now || !Number.isFinite(x.call.in)) continue;
            const left = x.call.in - (now - x.at) / 1000;
            if (left < 0.5) hold.delete(src);
            else hold.set(src, {...x, word: callWords({...x.call, in: left})});
        }
        const order = ['call', ...Object.keys(ADVICE)];
        shown = order.filter(src => hold.has(src)).map(src => hold.get(src));
    }
    const words = [];
    let level = '';
    for (const x of shown) {
        const w = x.shown ?? x.word;
        if (!words.includes(w)) words.push(w);
        if (x.level === 'alarm' || (x.level === 'warn' && !level)) level = x.level;
    }
    return {text: words.length ? words.join(' · ') : null, level};
}

function allWordsField() {
    const hold = new Map();
    let last = null, view = {text: null, level: ''};
    const get = data => {
        if (data !== last) { last = data; view = allWords(data, hold); }
        return view;
    };
    return {
        id: 'ds-words',
        shortName: 'Words',
        longName: 'All words',
        tooltip: 'Everything the director and the meters tell you to do now, in one line: the call first, then each meter\'s advice.',
        format: x => get(x && x.dsData).text,
        suffix: '',
        isWord: true,
        wrap: true,
        level: x => get(x && x.dsData).level,
    };
}

/* The Intent tile (v0.86.0): the hidden intent buttons' state, so it's seen before it goes stale. */
function intentField() {
    const view = x => intentView(x && x.dsData ? x.dsData.intent : null);
    return {
        id: 'ds-intent',
        shortName: 'Intent',
        longName: 'Intent',
        tooltip: `What the intent buttons say you're doing: the kind of ride, your plan, and an action while lit. "off" when Intent buttons is off (settings, Experimental). A plan with "?" (yellow) was picked over 4 hours ago: is it still yours? Change it with the buttons under the Director Sportif's line (move the mouse over its window).`,
        format: x => view(x).text,
        suffix: '',
        isWord: true,
        wrap: true,
        level: x => view(x).level,
    };
}

/* The basics the object passes through. */
function basicFields({imperial}) {
    const b = (key, x) => {
        const v = x && x.dsData && x.dsData.basics ? x.dsData.basics[key] : null;
        return Number.isFinite(v) ? v : null;
    };
    const fmt = (v, d = 0) => (v == null ? null : v.toFixed(d));
    return [
        {id: 'ds-power', shortName: 'Power', longName: 'Power', format: x => fmt(b('power', x)), suffix: 'W'},
        {id: 'ds-speed', shortName: 'Speed', longName: 'Speed',
         format: x => { const v = b('speed', x); return fmt(v == null ? null : imperial ? v / KMH_PER_MPH : v, 1); },
         suffix: imperial ? 'mph' : 'km/h'},
        {id: 'ds-draft', shortName: 'Draft', longName: "Draft (Zwift's)", format: x => fmt(b('draft', x)), suffix: 'W'},
        {id: 'ds-cadence', shortName: 'Cadence', longName: 'Cadence', format: x => fmt(b('cadence', x)), suffix: 'rpm'},
        {id: 'ds-hr', shortName: 'HR', longName: 'Heart rate (yours)', format: x => fmt(b('heartrate', x)), suffix: 'bpm'},
        {id: 'ds-grade', shortName: 'Grade', longName: 'Grade',
         format: x => { const v = b('grade', x); return fmt(v == null ? null : v * 100, 1); }, suffix: '%'},
    ];
}

/* Every field the Grid offers, grouped for the settings window's picker (tiles.mjs fieldCatalog input). */
export function gridGroups(opts = {}) {
    const meters = meterFields(opts).map(f => ({...f, meter: METER_OF[f.id] || null}));
    return [
        {title: 'Director Sportif', fields: [...meters, ...levelFields()]},
        {title: 'Words', fields: [allWordsField(), ...wordFields(), intentField()]},
        {title: 'Basics', fields: basicFields(opts)},
    ];
}

/* The Grid's starting slots (a new install; the rider changes them in the settings window). */
/*
 * A fresh Grid (v0.44.0, the user): the five that matter, numbers only. The words are in one place, the Director
 * Sportif window's All words line ("spread over a lot of meters they aren't where you are looking"); a slot shows its
 * meter's word only when you switch it on (note).
 * v0.67.0 (the user, 2026-11-12: Holding is "like telling me my feet are wet when I am standing in a pond"; L/R, Blocked
 * and Wheel gap "all have direct meaning"): Pack cost in Holding's slot: its box / room says whether your spot costs.
 * Holding stays a meter you can add, and in the report.
 */
export const GRID_DEFAULT_TILES = [
    {id: 'grid-position', field: 'ds-position', size: 'large', note: false},
    {id: 'grid-pack', field: 'ds-pack', size: 'large', note: false},
    {id: 'grid-blocked', field: 'ds-blocked', size: 'normal', note: false},
    {id: 'grid-gap', field: 'ds-gap', size: 'normal', note: false},
    {id: 'grid-side', field: 'ds-side', size: 'normal', note: false},
].map(t => ({...t, warn: null, alarm: null}));   // null: the meter's own level from the data object

const fget = (v, x) => (typeof v === 'function' ? v(x) : v);

/*
 * What one slot shows now: {key, value, unit, word, level ('' | 'warn' | 'alarm')}. field: one of gridGroups'
 * fields; slot: {note (show the word), warn, alarm}; data: the latest object, or null (no data: all blank).
 */
export function slotView(field, slot, data) {
    const x = {dsData: data};
    let value = null, word = '', unit = '';
    if (data) {
        try { value = fget(field.format, x); } catch (e) { value = null; }
        try { word = slot.note && field.label ? fget(field.label, x) || '' : ''; } catch (e) { word = ''; }
        try { unit = value == null || value === '' ? '' : fget(field.suffix, x) || ''; } catch (e) { unit = ''; }
    }
    let level = '';
    const own = slot.warn != null || slot.alarm != null;
    if (value != null && own) {
        level = rangeLevel(shownNumber(value), slot.warn, slot.alarm);
    } else if (value != null && field.meter && !field.isWord) {
        level = data.meters?.[field.meter]?.level || '';
    } else if (value != null && field.level) {
        try { level = fget(field.level, x) || ''; } catch (e) { level = ''; }
    }
    // in your language (v0.81.0): the meter's name (never a name you typed for the tile), its word, a number's decimal comma
    const shownValue = value == null ? '' : field.isWord ? String(value) : localNumber(value);
    return {key: tileName(slot, trName(fget(field.shortName, x) || '')), value: shownValue, unit, word: tr(word), level};
}

/* The window's title (v0.74.3; the user, 2026-11-29: OBS mixed up two Grids with the same title). Each Grid window keeps
 * its own settings, so a second one can be named (e.g. "DS Grid 2"); unnamed keeps the old title, so an existing OBS
 * capture still finds it. */
export const GRID_TITLE = 'Director Sportif - Grid';
export function gridTitle(name) {
    const n = typeof name === 'string' ? name.replace(/\s+/g, ' ').trim().slice(0, 60) : '';
    return n || GRID_TITLE;
}
