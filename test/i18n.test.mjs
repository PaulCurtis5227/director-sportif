/*
 * Director Sportif — other languages (docs/PLAN.md §40 step 1, v0.81.0): the phrase table and the translator.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {PHRASES, translate, tr, callText, spoken, inTable, tableProblems, tooLong, localNumber, setLanguage, language,
        languageFrom, LANGUAGE_KEY, ACCEPT_KEY, CUSTOM_NAME_KEY, CUSTOM_CODE_KEY, languageCode, setCustomLanguage, slotsOf, pigLatin, pigLatinWord, LANGS, setOverrides, sampleOf, shippedText, phraseProblem, exportOverrides,
        mergePhrases, syllables} from '../pages/src/i18n.mjs';
import {VOCAB, CALL_WORDS, BRIDGE_WORDS, POWERUP_NAMES} from '../pages/src/ds-data.mjs';
import {SWAP_WORDS} from '../pages/src/swap.mjs';
import {joinWord} from '../pages/src/join-watch.mjs';
import {flyerWord} from '../pages/src/flyer.mjs';
import {teamHrWord} from '../pages/src/team-hr.mjs';
import {gridGroups, slotView} from '../pages/src/grid-fields.mjs';
import {callWords, spokenWords, Announcer} from '../pages/src/calls.mjs';

/* A small Spanish table for the tests (its own phrases, apart from the shipped draft). */
const T = [
    {id: 'w.close-up', en: 'close up', es: 'cierra'},
    {id: 'w.ease-off', en: 'ease off', es: {screen: 'suelta', say: 'suelta un poco'}},
    {id: 'c.hold-w', en: 'hold {n}', es: 'mantén {n}'},
    {id: 'c.pu-now', en: '{pu} now', es: '{pu} ya'},
    {id: 'c.hr-missing', en: '{names}: no heart rate', es: '{names}: sin pulso'},
    {id: 'c.join-min', en: 'join in {n} minutes', es: 'entra en {n|minuto|minutos}'},
    {id: 'c.steep', en: 'steep', es: 'duro'},
    {id: 'side.left', en: 'left', es: 'izquierda'},
    {id: 'w.step', en: 'step {side}', es: 'sal a la {side}'},
    {id: 'note.ftp', en: '{n}% FTP', es: '{n} % FTP'},
    {id: 'frame.in', en: '{word} in {n}', es: '{word} en {n}'},
    {id: 'frame.for', en: '{word} for {n}', es: '{word} durante {n}'},
    {id: 'frame.in-for', en: '{word} in {n} for {m}', es: '{word} en {n}, {m} s'},
    {id: 'say.kmh', en: '{n} kilometers an hour', es: '{n} kilómetros por hora'},
    {id: 'say.seconds', en: '{n} seconds', es: '{n} segundos'},
];
const es = {lang: 'es', table: T};

test('the shipped table: no duplicate ids or English, every translation keeps the English slots', () => {
    assert.deepEqual(tableProblems(), []);
    assert.ok(PHRASES.length > 140);
    assert.deepEqual(tableProblems([...T, {id: 'bad', en: 'hold {n} for {m}', es: 'mantén {n}'}]),
                     ['bad (es): slots {n} where the English has {m,n}', 'bad (es): slots {n} where the English has {m,n}']);
    assert.match(tableProblems([{id: 'a', en: 'x'}, {id: 'a', en: 'y'}])[0], /duplicate id/);
});

test('every word the Director Sportif shows or says is in the table (a new word must be added there)', () => {
    const words = new Set();
    for (const meter of Object.values(VOCAB)) for (const s of Object.values(meter)) if (s.word) words.add(s.word);
    for (const group of Object.values(CALL_WORDS)) for (const w of Object.values(group)) words.add(w);
    for (const f of Object.values(BRIDGE_WORDS)) {
        for (const b of [{climb: true}, {climb: false}, {powerW: 350}]) { const w = f(b); if (w) words.add(w); }
    }
    for (const w of Object.values(SWAP_WORDS)) words.add(w);
    for (const S of [180, 120, 60, 30, 10]) { words.add(joinWord(S)); words.add(joinWord(S, true)); }
    words.add(flyerWord({riders: 1}));
    words.add(flyerWord({riders: 2}));
    words.add(teamHrWord({names: ['A. Rider', 'B. Rider'], state: 'missing'}));
    words.add(teamHrWord({names: ['A. Rider'], state: 'back'}));
    for (const name of Object.values(POWERUP_NAMES)) {
        for (const w of [`${name} now`, `${name} at jump`, name, `use ${name}`, `keep ${name}`]) words.add(w);
    }
    for (const w of ['skip it', 'position', 'KOM', 'sprint', 'KOM line', 'sprint line', 'burrito, move over', 'burritos done',
                     'steep', 'over top', 'left', 'right', 'FEATHER now', 'ANVIL now',
                     'supertuck in 6', 'jump', 'coast', '85% FTP', '3 of 12 fired', 'move over']) words.add(w);
    const missing = [...words].filter(w => !inTable(w));
    assert.deepEqual(missing, []);
    // the tile names
    const names = new Set();
    for (const g of gridGroups()) for (const f of g.fields) {
        names.add(typeof f.shortName === 'function' ? f.shortName({dsData: null}) : f.shortName);
    }
    names.add('Est. wheel gap');
    assert.deepEqual([...names].filter(n => !inTable(n)), []);
});

test('translate: exact phrases, slots, power-up names and riders\' names kept, plural forms, side words', () => {
    assert.deepEqual(translate('close up', es), {text: 'cierra', translated: true});
    assert.equal(tr('ease off', es), 'suelta');
    assert.equal(tr('ease off', {...es, spoken: true}), 'suelta un poco', 'the voice\'s own words');
    assert.equal(tr('hold 350', es), 'mantén 350');
    assert.equal(tr('AERO now', es), 'AERO ya', 'Zwift\'s power-up name as it is');
    assert.equal(tr('A. Rider, B. Rider: no heart rate', es), 'A. Rider, B. Rider: sin pulso');
    assert.equal(tr('join in 3 minutes', es), 'entra en 3 minutos');
    assert.equal(tr('join in 1 minutes', es), 'entra en 1 minuto');
    assert.equal(tr('step left', es), 'sal a la izquierda');
    assert.equal(tr('step right', es), 'sal a la right', 'a side word with no translation stays English');
    assert.equal(tr('85% FTP', es), '85 % FTP');
});

test('fallback: English back, untranslated, for anything not in the table or not translated', () => {
    assert.deepEqual(translate('my own note: watch the left turn', es), {text: 'my own note: watch the left turn', translated: false});
    assert.deepEqual(translate('go harder', es), {text: 'go harder', translated: false});
    assert.deepEqual(translate('close up', {table: T, lang: 'en'}), {text: 'close up', translated: false});
    assert.deepEqual(translate('close up', {lang: 'es'}), {text: 'cierra hueco', translated: true}, 'the shipped draft');
    assert.equal(tr('', es), '');
    assert.equal(tr(null, es), '');
});

test('numbers: a decimal comma in Spanish, English as before', () => {
    assert.equal(localNumber('1.5', 'es'), '1,5');
    assert.equal(localNumber('−40', 'es'), '−40');
    assert.equal(localNumber('L 1.2', 'es'), 'L 1.2', 'not a plain number: left alone');
    assert.equal(localNumber('1.5', 'en'), '1.5');
});

test('callText: the word and its seconds in the language; an untranslated word keeps the English frame', () => {
    assert.equal(callText({word: 'steep', in: 25, for: 10}, es).text, 'duro en 25, 10 s');
    assert.equal(callText({word: 'steep', in: 25}, es).text, 'duro en 25');
    assert.equal(callText({word: 'steep', for: 10}, es).text, 'duro durante 10');
    assert.deepEqual(callText({word: 'go harder', in: 5}, es), {text: 'go harder in 5', translated: false});
    assert.equal(callText({word: 'steep', in: 25, for: 10}).text, 'steep in 25 for 10', 'English as before');
});

test('English stays exactly as before: call words, spoken seconds, the announcer', () => {
    setLanguage('en');
    assert.equal(callWords({word: 'steep', in: 25.2, for: 9.6}), 'steep in 25 for 10');
    assert.equal(callWords({word: 'close up', in: null, for: null}), 'close up');
    assert.equal(spokenWords({word: 'jump', in: 10}, {chime: true}), 'jump in 9');
    const a = new Announcer();
    const s = a.offer({id: 'pacing', state: 'steep', word: 'steep', in: 30, for: 10, priority: 35}, {voice: true, chime: false}, 0);
    assert.deepEqual(s, {tones: null, say: 'steep in 30 for 10'});
});

test('spoken: English through speechText; a translated line says its units from the table, for a voice in its language', () => {
    assert.deepEqual(spoken('move up 3 km/h', {lang: 'en'}), {text: 'move up 3 kilometers an hour', lang: null});
    assert.deepEqual(spoken('sube 3 km/h, 20 s', es), {text: 'sube 3 kilómetros por hora, 20 segundos', lang: 'es'});
    assert.deepEqual(spoken('go harder', {...es, translated: false}), {text: 'go harder', lang: null}, 'English words: English voice');
});

test('the spoken length check flags a translation far longer than the English', () => {
    const t = [{id: 'a', en: 'close up', es: 'cierra'}, {id: 'b', en: 'jump', es: 'acelera con todo ahora mismo'}];
    assert.deepEqual(tooLong(t).map(x => x.id), ['b']);
    assert.deepEqual(tooLong(T), []);
});

test('the language choice: the Experimental tab\'s global key; the Grid keeps a name you typed', () => {
    const ok = {[ACCEPT_KEY]: true};
    assert.equal(languageFrom(k => ({...ok, [LANGUAGE_KEY]: 'es'})[k]), 'es');
    assert.equal(languageFrom(k => ({[LANGUAGE_KEY]: 'es'})[k]), 'en', 'not accepted yet: English');
    assert.equal(languageFrom(k => ({[ACCEPT_KEY]: 'yes', [LANGUAGE_KEY]: 'es'})[k]), 'en', 'only a ticked box accepts');
    assert.equal(languageFrom(k => ({...ok, [LANGUAGE_KEY]: 'xx'})[k]), 'en', 'not a language: English');
    assert.equal(languageFrom(() => undefined), 'en');
    assert.equal(languageFrom(() => { throw new Error('no store'); }), 'en');
    assert.equal(setLanguage('xx'), 'en');
    const html = fs.readFileSync(new URL('../pages/meters-settings.html', import.meta.url), 'utf8');
    assert.match(html, /we may not get them right/);
    // v0.93.0: the tick (with the terms) switches the feature on in the Experimental tab; the choice is in the Language
    // tab, hidden until then (meters.mjs showExperimental)
    const exp = html.slice(html.indexOf('class="section tab experimental"'));
    const langTab = html.slice(html.indexOf('<div class="section tab" data-id="language">'), html.indexOf('class="section tab experimental"'));
    assert.ok(exp.includes(`name="${ACCEPT_KEY}"`) && /we may not get them right/.test(exp), 'the terms and the tick in Experimental');
    assert.ok(langTab.includes(`name="${LANGUAGE_KEY}"`) && !exp.includes(`name="${LANGUAGE_KEY}"`), 'the choice in the Language tab');
    assert.match(html, /data-id="language" hidden>Language</, 'the Language tab hidden until switched on');
    for (const k of [ACCEPT_KEY, LANGUAGE_KEY, CUSTOM_NAME_KEY, CUSTOM_CODE_KEY]) assert.ok(html.includes(`name="${k}"`), `the settings page binds ${k}`);
    for (const v of ['en', 'es', 'pig', 'custom']) assert.ok(html.includes(`<option value="${v}">`));
    assert.match(html, /data-id="experimental">Experimental</);
    assert.match(html, /Spanish, French, German, Italian, Portuguese, Dutch and Catalan are first/, 'the invitation names the drafts');
    setLanguage('es');
    try {
        assert.equal(language(), 'es');
        const field = {id: 'ds-gap', shortName: 'Wheel gap', format: () => 1.5, suffix: 'm'};
        assert.equal(slotView(field, {label: 'Hueco'}, {meters: {}}).key, 'Hueco', 'your own name, never translated');
        const v = slotView(field, {}, {meters: {}});
        assert.equal(v.key, 'Hueco a rueda', "the meter's own name, in Spanish");
        assert.equal(v.value, '1,5', 'the number with a decimal comma');
    } finally {
        setLanguage('en');
    }
});

test('slots: read from a phrase', () => {
    assert.deepEqual(slotsOf('entra en {n|minuto|minutos}'), ['n']);
    assert.deepEqual(slotsOf('{word} in {n} for {m}'), ['word', 'n', 'm']);
});

/* A reviewer's wording kept although it takes longer to say than SAY_EXTRA_MAX_S over the English, while the reviewer is
 * asked for a short spoken form ({screen, say}). German, 2026-12-16 (the user: "go with the reviewer's changes, we will
 * ask him about the ones that are too long"). Empty the list as the short forms come in. */
const SAY_LONG_ASKED = {de: ['w.stay', 'w.split', 'w.drift-back', 'w.change-wheel', 'w.coast', 'w.low', 'c.hold-spot', 'c.last-wheel',
    'c.safe-coast', 'c.wheel-jump', 'c.wheel-jump-light', 'c.wheel-jump-medium', 'c.wheel-jump-hard', 'c.flyer', 'c.two-flyers']};

test('the shipped languages: a reviewer\'s wording waiting for a short spoken form is listed, nothing else', () => {
    for (const [k, ids] of Object.entries(SAY_LONG_ASKED)) {
        const long = tooLong(PHRASES, k).map(x => x.id);
        assert.deepEqual(ids.filter(id => !long.includes(id)), [], `${k}: listed but no longer too long: take it off the list`);
    }
});

test('the shipped languages: a reviewed one has every phrase, a draft may miss new ones (English); slots kept, nothing much longer to say', () => {
    const shipped = Object.entries(LANGS).filter(([k, L]) => k !== 'en' && k !== 'pig' && !L.custom);
    assert.deepEqual(shipped.map(([k]) => k).sort(), ['ca', 'de', 'es', 'fr', 'it', 'nl', 'pt']);
    const html = fs.readFileSync(new URL('../pages/meters-settings.html', import.meta.url), 'utf8');
    for (const [k, L] of shipped) {
        assert.ok(['draft', 'reviewed'].includes(L.status), k);
        if (L.status === 'reviewed') assert.deepEqual(PHRASES.filter(e => !L.phrases[e.id]).map(e => e.id), [], `${k}: reviewed = complete`);
        assert.deepEqual(Object.keys(L.phrases).filter(id => !PHRASES.some(e => e.id === id)), [], `${k}: no phrase the table lacks`);
        for (const e of PHRASES) {
            const v = L.phrases[e.id];
            if (v == null) continue;
            for (const s of typeof v === 'string' ? [v] : [v.screen, v.say]) {
                assert.deepEqual(slotsOf(s).sort(), slotsOf(e.en).sort(), `${k} ${e.id}`);
            }
        }
        assert.deepEqual(tooLong(PHRASES, k).map(x => x.id).filter(id => !(SAY_LONG_ASKED[k] || []).includes(id)), [], `${k}: too long to say`);
        assert.ok(html.includes(`<option value="${k}">`), `${k} in the Language choice`);
    }
    assert.deepEqual(tableProblems(), []);
    assert.equal(LANGS.es.status, 'draft');
    assert.equal(syllables('kilómetros'), 4, 'accents count as their vowel');
    assert.equal(tr('hold 350', {lang: 'es'}), 'mantén 350');
    assert.equal(callText({word: 'steep', in: 25, for: 10}, {lang: 'es'}).text, 'rampa en 25 durante 10');
    assert.equal(tr('join in 1 minute', {lang: 'es'}), 'entra en 1 minuto');
});

test("a rider's fixes win over the draft; one that drops a slot is ignored", () => {
    try {
        setOverrides({es: {'w.close-up': 'cierra el hueco', 'c.hold-w': 'mantén', 'nope': 'x', 'c.steep': '  '}, xx: {'w.close-up': 'y'}});
        assert.equal(tr('close up', {lang: 'es'}), 'cierra el hueco');
        assert.equal(tr('hold 350', {lang: 'es'}), 'mantén 350', 'the fix lost {n}: the draft stays');
        assert.equal(tr('steep', {lang: 'es'}), 'rampa', 'an empty fix: the draft stays');
        assert.equal(tr('close up', {lang: 'en'}), 'close up');
        const out = exportOverrides('es', {dsVersion: '0.81.0', at: new Date('2026-12-07T12:00:00Z')});
        assert.deepEqual(out, {kind: 'director-sportif-phrases', v: 1, lang: 'es', name: 'Español', ds: '0.81.0', status: 'draft',
                               at: '2026-12-07T12:00:00.000Z', changes: [{id: 'w.close-up', en: 'close up', was: 'cierra hueco', yours: 'cierra el hueco'}]});
        // the file back into the phrases (scripts/lang-merge.mjs)
        const m = mergePhrases(LANGS.es.phrases, {...out, changes: [...out.changes, {id: 'c.hold-w', en: 'hold {n}', yours: 'mantén'},
                                                                   {id: 'w.gap', en: 'a gap', yours: 'hueco'}, {id: 'gone', en: 'x', yours: 'y'}]});
        assert.equal(m.phrases['w.close-up'], 'cierra el hueco');
        assert.deepEqual(m.applied, [{id: 'w.close-up', was: 'cierra hueco', now: 'cierra el hueco'}]);
        assert.deepEqual(m.skipped.map(s => s.id), ['c.hold-w', 'w.gap', 'gone']);
        assert.match(m.skipped[1].why, /English changed/);
        assert.equal(LANGS.es.phrases['w.close-up'], 'cierra hueco', 'the shipped phrases left alone');
        assert.deepEqual(mergePhrases({}, {kind: 'something else'}).skipped[0].why, 'not a Director Sportif phrases file');
    } finally {
        setOverrides({});
    }
    assert.equal(tr('close up', {lang: 'es'}), 'cierra hueco');
});

test("the review list's helpers: shipped text, problems, a sample as a call says it", () => {
    assert.equal(shippedText('w.close-up', 'es'), 'cierra hueco');
    assert.equal(shippedText('w.close-up', 'en'), 'close up');
    assert.equal(shippedText('nope', 'es'), null);
    assert.equal(phraseProblem('c.hold-w', 'aguanta {n}'), null);
    assert.equal(phraseProblem('c.hold-w', 'aguanta'), 'keep {n}');
    assert.equal(phraseProblem('c.hold-w', 'aguanta {n} {pu}'), '{pu} is not filled in here');
    assert.equal(phraseProblem('c.hold-w', ' '), 'empty');
    assert.deepEqual(sampleOf('c.hold-w', 'es'), {screen: 'mantén 20', say: {text: 'mantén 20', lang: 'es'}});
    assert.deepEqual(sampleOf('say.kmh', 'es').say, {text: '20 kilómetros por hora', lang: 'es'});
    assert.equal(sampleOf('frame.in-for', 'es').screen, 'rampa en 20 durante 10');
    assert.equal(sampleOf('c.hr-missing', 'es').screen, 'Ana: sin señal de pulso');
    assert.equal(sampleOf('nope', 'es'), null);
    const html = fs.readFileSync(new URL('../pages/meters-settings.html', import.meta.url), 'utf8');
    const form = html.slice(html.indexOf('<form id="experimental">'), html.indexOf('</form>', html.indexOf('<form id="experimental">')));
    assert.ok(!form.includes('lang-list'), 'the review list sits outside the settings form (Sauce binds every input in it)');
});

test("your own language: named and coded by you, started from English, translated in the review list, exported", () => {
    const store = {[ACCEPT_KEY]: true, [LANGUAGE_KEY]: 'custom', [CUSTOM_NAME_KEY]: ' Euskara ', [CUSTOM_CODE_KEY]: 'EU'};
    try {
        assert.equal(languageFrom(k => store[k]), 'eu');
        assert.deepEqual(LANGS.eu, {label: 'Euskara', voice: 'eu', custom: true, phrases: {}, status: 'custom'});
        assert.deepEqual(translate('close up', {lang: 'eu'}), {text: 'close up', translated: false}, 'nothing yet: English');
        setOverrides({eu: {'w.close-up': 'tanca', 'c.hold-w': 'mantén {n}'}});
        assert.equal(tr('close up', {lang: 'eu'}), 'tanca');
        assert.equal(tr('hold 350', {lang: 'eu'}), 'mantén 350');
        assert.equal(callText({word: 'close up', in: 5}, {lang: 'eu'}).text, 'close up in 5', 'no frame translated yet: English frame');
        assert.deepEqual(spoken('tanca', {lang: 'eu'}), {text: 'tanca', lang: 'eu'}, 'a Basque voice');
        const out = exportOverrides('eu', {at: new Date('2026-12-07T12:00:00Z')});
        assert.equal(out.lang, 'eu');
        assert.equal(out.name, 'Euskara');
        assert.equal(out.status, 'custom');
        assert.deepEqual(out.changes.map(c => [c.id, c.was, c.yours]), [['w.close-up', null, 'tanca'], ['c.hold-w', null, 'mantén {n}']]);
        // no code yet, or a bad one: English, and nothing added
        assert.equal(languageFrom(k => ({...store, [CUSTOM_CODE_KEY]: ''})[k]), 'en');
        assert.equal(LANGS.eu, undefined, 'the language you left is gone');
        assert.equal(languageFrom(k => ({...store, [CUSTOM_CODE_KEY]: 'not a code'})[k]), 'en');
        // a shipped language's code picks it
        assert.equal(languageFrom(k => ({...store, [CUSTOM_CODE_KEY]: 'es'})[k]), 'es');
        assert.equal(LANGS.es.custom, undefined);
        assert.equal(setCustomLanguage({code: 'en'}), null);
    } finally {
        setOverrides({});
        setCustomLanguage({});
    }
    assert.equal(languageCode('pt_BR'), 'pt-br');
    assert.equal(languageCode('x'), null);
    assert.equal(languageCode(null), null);
});

test("Pig Latin: made from the English by rule, every phrase, slots and capitals kept, an English voice", () => {
    assert.deepEqual(['close', 'up', 'jump', 'queen', 'squeal', 'yellow', 'style', 'rhythm', 'Wheel', 'FTP', 'AERO', 'CdA']
        .map(pigLatinWord), ['oseclay', 'upway', 'umpjay', 'eenquay', 'ealsquay', 'ellowyay', 'ylestay', 'ythmrhay', 'Eelwhay',
                             'FTP', 'AERO', 'CdA']);
    assert.equal(pigLatin('use {pu} in {n}'), 'useway {pu} inway {n}');
    for (const e of PHRASES) {
        assert.ok(LANGS.pig.phrases[e.id], e.id);
        assert.deepEqual(slotsOf(LANGS.pig.phrases[e.id]).sort(), slotsOf(e.en).sort(), e.id);
    }
    const ok = k => ({[ACCEPT_KEY]: true, [LANGUAGE_KEY]: 'pig'})[k];
    assert.equal(languageFrom(ok), 'pig');
    assert.equal(tr('hold 350', {lang: 'pig'}), 'oldhay 350');
    assert.equal(callText({word: 'steep', in: 25}, {lang: 'pig'}).text, 'eepstay inway 25');
    assert.equal(spoken('oseclay upway', {lang: 'pig', translated: true}).lang, 'en', 'said by an English voice');
});
