/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * The meters as Sauce field definitions (pages/src/fields.mjs Renderer): the Grid shows any of them in any slot, and
 * a long press on a slot picks another. Each reads only `x.dsData`, the data object (ds-data.mjs, docs/DS-DATA.md):
 * the number as the value, the meter's word under it, the word's help in the tooltip. Watt meters read 0 with nothing
 * to read, the others blank. Pure (no Sauce imports) so the formatting is tested headless.
 */

import {wordOf, helpOf} from './ds-data.mjs';
import {tr} from './i18n.mjs';

export const FT_PER_M = 3.28084;
export const KMH_PER_MPH = 1.609344;

const num = (v, digits = 0) => (Number.isFinite(v) ? v.toFixed(digits) : null);

/*
 * A number at a glance (the user, 2026-11-01): the decimal only where it says something, 1.5 but 20 (was 20.3). Under
 * 9.95 one decimal, else whole: 9.96 reads 10, not 10.0. Never "-0.0".
 */
export function fmtShort(v) {
    if (!Number.isFinite(v)) return null;
    const s = v.toFixed(Math.abs(v) < 9.95 ? 1 : 0);
    return Number(s) === 0 ? s.replace('-', '') : s;
}

/* Sideways offset in the chosen unit: "L 1.2" / "R 0.4" / "0.0" right behind the wheel; under 1 m in meters, 2 decimals. */
export function fmtSide(sideM, unit = 'ft') {
    if (!Number.isFinite(sideM)) return null;
    const k = unit === 'm' ? 1 : FT_PER_M;
    const d = Math.abs(sideM) * k;
    const text = unit === 'm' && d < 0.995 ? d.toFixed(2) : fmtShort(d);
    if (Number(text) === 0) return text;
    return `${sideM < 0 ? 'L' : 'R'} ${text}`;
}

/*
 * The meter field group. options.sideUnit: 'ft' (default) or 'm'; options.imperial: Sauce's imperial switch (the gap
 * in ft, speeds in mph); options.current: () => the latest data object, for tooltips (Sauce calls a tooltip function
 * with the field, not the data).
 */
export function meterFields({sideUnit = 'ft', imperial = false, current = () => null} = {}) {
    const dist = m => (imperial ? m * FT_PER_M : m);
    const speed = kmh => (imperial ? kmh / KMH_PER_MPH : kmh);
    const m = (x, key) => (x && x.dsData && x.dsData.meters ? x.dsData.meters[key] || null : null);
    const word = key => x => {
        const e = m(x, key);
        return e ? e.word || wordOf(key, e.state) : '';
    };
    // the meter's description, then what its word means right now
    const tip = (key, about) => () => {
        const d = current();
        const e = d && d.meters ? d.meters[key] : null;
        const h = e ? helpOf(key, e.state) : '';
        return h ? `${about}\n\nNow: ${h}` : about;
    };
    const watts = (key, sign = false) => x => {
        const e = m(x, key);
        if (!e || !Number.isFinite(e.value)) return null;
        const v = Math.round(e.value);
        return `${sign && v > 0 ? '+' : ''}${v}`;
    };
    return [{
        id: 'ds-gap',
        // estimated (read from positions): the name says so, not a "~" that widens the number (the user, 2026-10-30)
        shortName: x => (m(x, 'gap')?.approx ? 'Est. wheel gap' : 'Wheel gap'),
        longName: 'Gap to the wheel in front',
        tooltip: tip('gap', 'From your front wheel to the back wheel of the rider in line in front of you (blank ' +
            'beyond 25 m). Below 0 your wheels overlap, and Zwift cuts your draft for it. ' +
            '"Est. wheel gap" = read from positions, which can be meters off.'),
        format: x => {
            const e = m(x, 'gap');
            return e && Number.isFinite(e.value) ? fmtShort(dist(e.value)) : null;
        },
        label: word('gap'),
        suffix: imperial ? 'ft' : 'm',
    }, {
        id: 'ds-side',
        shortName: 'L/R',
        longName: 'Left / right of the wheel in front',
        tooltip: tip('side', 'Where you sit sideways against the wheel in front (the one in line, else the nearest ' +
            'beside you).'),
        format: x => fmtSide(m(x, 'side')?.value, sideUnit),
        label: word('side'),
        suffix: sideUnit === 'm' ? 'm' : 'ft',
    }, {
        id: 'ds-pack',
        shortName: 'Pack cost',
        longName: "Pack cost: what your spot costs beyond Zwift's draft",
        tooltip: tip('pack', "Watts of Zwift's draft your spot in the bunch doesn't really give you, read from where " +
            "you are now: the wheel's box (in line within about a bike length of it, holding its speed or closing). " +
            "There Zwift shows the full draft but keeps back most of what one wheel gives: about 60–70 W at 40 km/h, " +
            'more at speed and for bigger riders and bikes. Draft from riders further ahead, and a van, still gets ' +
            'through. Drop back a meter, move half a lane over, or come by 3+ km/h faster to leave the box.'),
        format: watts('pack'),
        label: word('pack'),
        suffix: 'W',
    }, {
        id: 'ds-net',
        shortName: 'Net draft',
        longName: "Net draft: the draft you really get, Zwift's draft less the box",
        tooltip: tip('net', "The watts the draft really saves you now: Zwift's draft (with a van's boost) less what " +
            "the wheel's box keeps back (Pack cost). Out of the box it matches Zwift's draft meter; close on a wheel " +
            'it drops well below it. Highest at about 3–4 m of wheel gap. 0 alone.'),
        format: watts('net'),
        label: () => '',
        suffix: 'W',
    }, {
        // v0.96.0 (the user, 2026-12-11: "both, current altitude and m to the top")
        id: 'ds-alt',
        shortName: 'Altitude',
        longName: 'Altitude: where you are, as Zwift has it',
        tooltip: tip('alt', "Your altitude, Zwift's own (in feet with Sauce's imperial units)."),
        format: x => {
            const e = m(x, 'alt');
            return e && Number.isFinite(e.value) ? String(Math.round(dist(e.value))) : null;
        },
        label: () => '',
        suffix: imperial ? 'ft' : 'm',
    }, {
        id: 'ds-totop',
        shortName: 'To the top',
        longName: 'To the top: climbing left to the top of this climb',
        tooltip: tip('totop', 'The meters you still have to climb to the top of the climb you are on, and under it ' +
            'the road to the top. From your route (looked up to 25 km ahead) or Zwift\'s map; a pause on the way up is ' +
            'not the top. Blank off a climb or on rollers under 5 m.'),
        format: x => {
            const e = m(x, 'totop');
            return e && Number.isFinite(e.value) ? String(Math.round(dist(e.value))) : null;
        },
        label: x => {
            const e = m(x, 'totop');
            if (!e || !Number.isFinite(e.inM)) return '';
            const far = imperial ? e.inM / 1609.344 : e.inM / 1000;
            return `${fmtShort(far)} ${imperial ? 'mi' : 'km'}`;
        },
        suffix: imperial ? 'ft' : 'm',
    }, {
        id: 'ds-bump',
        shortName: 'Contact',
        longName: 'Contact: watts lost steering into the rail or a rider',
        tooltip: tip('bump', "Watts you lose pushing into the rail or another rider (Zwift's red shield): you steer but " +
            "don't move across the road. Measured from your own power and speed, over the last 3 s. Steering with " +
            'nothing to push against costs nothing and reads 0. 2026-12-08 race: 80–220 W while the shield was up.'),
        format: watts('bump'),
        label: () => '',
        suffix: 'W',
    }, {
        id: 'ds-position',
        shortName: 'Position',
        longName: 'Position: what your spot costs against the best spot at your speed',
        tooltip: tip('position', 'Watts of draft your spot misses against the best spot at your speed and place in ' +
            'the group, over 10 s: about 3–4 m between wheels, past the box (2nd–3rd wheel gets less draft than ' +
            'deeper in the bunch). 0 alone or coasting.'),
        format: watts('position', true),
        label: word('position'),
        suffix: 'W',
    }, {
        id: 'ds-holding',
        shortName: 'Holding',
        longName: 'Holding: watts beyond what keeping your place needs',
        tooltip: tip('holding', "Your power minus what keeping your place needed (air, rolling, Zwift's draft, the " +
            'pack, matching your group, speed and height changes), over 10 s with one rider and 12 s in a group. ' +
            '± 20 W is holding.'),
        format: watts('holding', true),
        label: word('holding'),
        suffix: 'W',
    }, {
        id: 'ds-blocked',
        shortName: 'Blocked',
        longName: 'Blocked: watts lost pushing into the wheel ahead',
        tooltip: tip('blocked', "Watts the wheel's box is taking from you now (5 s): in line within about a bike " +
            "length of the rider ahead, holding their speed or closing. Its word comes before you reach the box: ease " +
            'off, or step left / right out of its line. Part of Pack cost and Holding.'),
        format: watts('blocked'),
        label: word('blocked'),
        suffix: 'W',
    }, {
        id: 'ds-pass',
        shortName: 'Passing',
        longName: 'Passing: closing on a rider at the speed that gets you held',
        tooltip: tip('passing', "Closing on a rider 1–3 km/h faster gets you held in their box (about 40 W at 40 " +
            'km/h); a pass at 3+ km/h goes through. ' +
            'The closing speed when you creep up on a rider (↑) or one creeps up on you (↓).'),
        format: x => {
            const e = m(x, 'passing');
            if (!e || !Number.isFinite(e.value)) return null;
            const defend = /^rider-/.test(e.state);
            return e.value > 0 ? `${defend ? '↓' : '↑'}${fmtShort(speed(e.value))}` : '0';
        },
        label: word('passing'),
        suffix: imperial ? 'mph' : 'km/h',
    }, {
        id: 'ds-tuck',
        shortName: 'Tuck',
        longName: 'Supertuck: speed to go, or stop pedaling',
        tooltip: tip('tuck', 'Zwift tucks you at ~58 km/h (36 mph) or more, on −3% or steeper, under 11 W, out of ' +
            'the draft; not on a TT or MTB frame (Zwift Insider). On a descent: the speed still to go, 0 when you are ' +
            'fast enough. Your drag in the tuck vs coasting is in the data (this session).'),
        format: x => {
            const e = m(x, 'tuck');
            if (!e || !Number.isFinite(e.value)) return null;
            return e.value > 0 ? `+${fmtShort(speed(e.value))}` : '0';
        },
        label: word('tuck'),
        suffix: imperial ? 'mph' : 'km/h',
    }, {
        id: 'ds-tuck-drag',
        shortName: 'Tuck drag',
        longName: 'Supertuck drag: your CdA in the tuck vs coasting, this session',
        // Advantage or bug (the user, 2026-10-16): a clearly negative % = the tuck cuts drag; ~0 over several tucks =
        // Zwift shows the tuck but the drag doesn't change (2026-10-16: −1% in one 7 s tuck).
        tooltip: () => {
            const d = current()?.meters?.tuck?.drag;
            const about = 'Your drag (CdA) in the supertuck against coasting at 40–58 km/h, measured from speed, ' +
                'height and power this session. Clearly below 0% = the tuck helps; about 0% = it doesn\'t.';
            return d && Number.isFinite(d.coast) ? `${about}\n\nTuck CdA ${d.tuck.toFixed(3)} (${Math.round(d.tuckS)} s) vs ` +
                `coasting ${d.coast.toFixed(3)} (${Math.round(d.coastS)} s).` : about;
        },
        format: x => {
            const d = m(x, 'tuck')?.drag;
            if (!d || !Number.isFinite(d.tuck) || !Number.isFinite(d.coast) || !(d.coast > 0)) return null;
            const pct = (d.tuck / d.coast - 1) * 100;
            return `${pct > 0.5 ? '+' : pct < -0.5 ? '−' : ''}${Math.abs(pct).toFixed(0)}`;
        },
        suffix: '%',
    }, {
        id: 'ds-cda',
        shortName: 'CdA',
        longName: 'CdA the meters use',
        tooltip: tip('cda', 'Air drag area the meters use: your bike type × your size from the Zwift profile, or the ' +
            'CdA you entered in settings.'),
        format: x => num(m(x, 'cda')?.value, 3),
        suffix: 'm²',
    }, {
        id: 'ds-surface',
        shortName: 'Surface',
        longName: 'Surface: what the road under you costs your tyres beyond pavement',
        tooltip: tip('surface', 'Watts the surface under you costs at your speed beyond pavement, on your tyres (road, ' +
            'gravel): Zwift\'s map and Zwift Insider\'s rolling resistance table. 0 on pavement.'),
        format: watts('surface'),
        label: word('surface'),
        suffix: 'W',
    }, {
        id: 'ds-frc',
        shortName: 'FRC',
        longName: 'FRC: your reserve above FTP',
        tooltip: tip('frc', 'kJ of your reserve above FTP left (FRC, W′), from your power: it drains above FTP and ' +
            'refills below it. Set your FTP and FRC in settings (WKO or similar).'),
        format: x => {
            const e = m(x, 'frc');
            return e && Number.isFinite(e.value) ? e.value.toFixed(1) : null;
        },
        label: word('frc'),
        suffix: 'kJ',
    }, {
        id: 'ds-demand',
        shortName: 'Demand',
        longName: 'Demand: the power the pack asks for',
        tooltip: tip('demand', 'The power the ideal spot needs to stay with your group, over 30 s (climbing and speeding up ' +
            'included): what the pack asks of anyone. Your power = this + Position (what your spot costs on top) + Holding ' +
            '(what you spent beyond that). % of your FTP in the note.'),
        format: x => {
            const e = m(x, 'demand');
            return e && Number.isFinite(e.value) ? e.value.toFixed(0) : null;
        },
        label: x => {
            const e = m(x, 'demand');
            return e && Number.isFinite(e.pctFtp) ? `${e.pctFtp}% FTP` : '';
        },
        suffix: 'W',
    }, {
        id: 'ds-burrito',
        shortName: 'Burritos',
        longName: 'Burritos still to come from riders ahead of you',
        tooltip: tip('burrito', 'Riders ahead of you in your race who haven\'t fired their burrito yet, when everyone got ' +
            'one (you hold one too) or once someone fires one: each can take your draft for 20 s. Fired / riders in the note. ' +
            'Blank with no burritos in play.'),
        format: x => num(m(x, 'burrito')?.value),
        label: x => {
            const e = m(x, 'burrito');
            if (!e || !Number.isFinite(e.othersN)) return '';
            return e.state === 'cone' ? 'move over' : `${e.firedN} of ${e.othersN} fired`;
        },
        suffix: '',
    }, {
        id: 'ds-group',
        shortName: 'Group',
        longName: 'Riders in your group',
        tooltip: 'Riders in your group (chained no more than 1 s apart), you included.',
        format: x => num(m(x, 'group')?.value),
        suffix: '',
    }, {
        id: 'ds-director',
        shortName: 'Director',
        longName: 'Director: the one thing to do now',
        tooltip: 'The most important call right now, the same words the voice says (blank when there is nothing).',
        format: x => {
            const c = x && x.dsData && x.dsData.call;
            if (!c) return null;
            const t = Number.isFinite(c.in) ? ` ${Math.round(c.in)} s` : '';
            const f = Number.isFinite(c.for) ? ` · ${Math.round(c.for)} s` : '';
            return `${tr(c.word)}${t}${f}`;   // the word in your language (v0.81.0)
        },
        suffix: '',
    }];
}
