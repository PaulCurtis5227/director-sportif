/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * The two level tiles (docs/PLAN.md §31 step 4; the drawing decided in step 2): graphic Grid tiles, silent.
 *   Position level: a square level, forward = up (alone too: the seat is where you are, or a bend's inside). The wheel's back end at the top, the best seat at the center
 *   cross; sideways drawn LEVEL_SIDE_X × the scale along (±2 m by ~10 m). Inner ring green while you're in it; outer
 *   ring wider level with the seat; its dashed edge the danger line. Gray, no dot, with no wheel; past the edge an
 *   arrow. (Drawn the other way round since v0.75.0: below.)
 *   Power level: an upright tube. The dot shows what to do (v0.75.0, the user: "the dot should be on top when it needs
 *   more power"): up = more power, down = less. The difference under it (+30 / −40, nothing under the noise), "jump"
 *   (dot pinned at the top: far short), "coast" (pinned at the bottom). Square-root scale, ±POWER_FULL_W at the ends.
 * Each ~1 s update slides in (SLIDE_TAU_S); nothing moves between updates otherwise.
 * v0.75.0 (PLAN §34, the user, 2026-11-29: "slamming the dot to the back would be the first step. The tail would also
 * help with the urgency. Colors are good, hold off on the blinking. Be mindful of color blindness"):
 *   split (the bunch leaving you): the seat is the back of the bunch ahead, so the dot snaps there (to the bottom edge,
 *   the arrow), no slide; as you close it climbs back as usual. A tail from the dot up toward the bunch, its length how
 *   fast they leave (TAIL_FULL_MPS = full), easing in and out slowly (TAIL_TAU_S).
 *   the dot's color = what to do with power (the Power level): hold white, more orange, jump a brighter orange, ease /
 *   coast blue (Okabe–Ito orange / sky blue, apart in brightness too; every meaning has a second sign: position, tail,
 *   the Power level's word). In the box: a square dot (was red). The seat's ring on: brighter (was green).
 * v0.75.0, steer to the dot (the user, 2026-11-30, after the first ride: "I couldn't tell which direction it wanted me to
 * steer", "Lets try steer to the dot … Arrow to the right steer to the right"): you are the mark at the center, fixed;
 * the dot is the seat, where to go: up = move up, left = move left. The rings are around you (the dot in the inner ring:
 * on the seat), the danger line at the top (the seat that far ahead: half the draft gone). Past an edge the dot becomes
 * an arrow on that edge pointing out, the way to steer (an arrow never points away from the dot). A split's tail trails
 * below the dot, the bunch pulling it away up the road. Each update slides in over LEVEL_TAU_S (0.8 s; it bounced with
 * 0.25 s: "like a pinball machine").
 * v0.78.0, one tile: where to go and how hard to pedal (the user, 2026-12-03, after the 12-03 ride: "I had no idea what it
 * wanted me to do", "Seems like a lot to convey go in this direction, pedal this hard"): the dot (steer to it), its color
 * (the power: white hold, orange more, brighter orange jump, blue ease), one ring lit when you're there, and the Power
 * level's number under it (+30 / −40, "jump" / "coast", nothing under the noise). Gone: the outer ring, the danger line,
 * the box square, the split tail, the edge arrows (the dot stays pinned at the edge instead).
 * levelView / powerView are pure (tested headless); LevelDrawing / PowerDrawing are the DOM.
 */

import {tr} from './i18n.mjs';

export const LEVEL_SIDE_X = 2.5;    // sideways drawn this much bigger than along
export const POWER_FULL_W = 200;    // the tube's ends
export const SLIDE_TAU_S = 0.25;
export const LEVEL_TAU_S = 0.8;
const TONES = ['hold', 'more', 'jump', 'ease'];
const BOX = {left: -5, top: -6, right: 5, bottom: 4};   // the level's viewBox (m along, m × LEVEL_SIDE_X aside)
const PIN = {x: 4.4, top: -5.35, bottom: 3.4};          // the dot's center stays inside these: pinned at the edge past them

/*
 * the position level as drawn, from the data object's `level` meter: {gray, x, y, inner, tone, split, text, kind}.
 * x, y: the seat from you (you at 0, 0; up = ahead), pinned at the edges. sideM is you right of the seat, so the seat is
 * left of you; alongM + = you closer than the seat, so the seat is behind you (down). text / kind: the Power level's
 * number under it (powerText), from the meter's diffW / word.
 */
export function levelView(m) {
    if (!m || !m.ring || !Number.isFinite(m.alongM)) return {gray: true, text: '', kind: ''};
    const x = 0 - (Number.isFinite(m.sideM) ? m.sideM : 0) * LEVEL_SIDE_X + 0, y = m.alongM + 0;
    return {gray: false, x: clamp(x, -PIN.x, PIN.x), y: clamp(y, PIN.top, PIN.bottom), inner: m.ring === 'inner',
            tone: TONES.includes(m.tone) ? m.tone : 'hold', split: !!m.split, ...powerText(m.diffW, m.word)};
}

/* the power to add or take off as words: {text: '+30' | '−40' | 'jump' | 'coast' | '', kind: 'jump' | 'coast' | ''} */
export function powerText(diffW, word = null) {
    if (word === 'jump' || word === 'coast') return {text: tr(word), kind: word};   // the word in your language (v0.81.0)
    const d = Number.isFinite(diffW) ? diffW : 0;
    return {text: d === 0 ? '' : `${d > 0 ? '+' : '−'}${Math.abs(d)}`, kind: ''};
}

/* the power level as drawn, from the `powerLevel` meter: {gray, y (−4 top .. 4 bottom), text, kind} */
export function powerView(m) {
    if (!m || !['ok', 'jump', 'coast'].includes(m.state)) return {gray: true, y: 0, text: '', kind: ''};
    if (m.state === 'jump') return {gray: false, y: -4, text: tr('jump'), kind: 'jump'};
    if (m.state === 'coast') return {gray: false, y: 4, text: tr('coast'), kind: 'coast'};
    const d = Number.isFinite(m.diffW) ? m.diffW : 0;
    // short of the target (d > 0): the dot rises, asking for more; over it: it sinks
    const y = d === 0 ? 0 : -Math.sign(d) * Math.min(1, Math.sqrt(Math.abs(d) / POWER_FULL_W)) * 4;
    return {gray: false, y, text: powerText(d).text, kind: ''};
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const NS = 'http://www.w3.org/2000/svg';
function svgEl(tag, attrs = {}, parent = null) {
    const el = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    if (parent) parent.append(el);
    return el;
}

/* eases shown values toward targets, one requestAnimationFrame loop while anything still moves */
class Slider {
    constructor(apply, tauS = SLIDE_TAU_S) {
        this.apply = apply;
        this.tauS = tauS;
        this.shown = null;
        this.target = null;
        this.raf = null;
        this.last = null;
    }

    set(target, {jump = false} = {}) {
        this.target = target;
        if (jump || !this.shown) {
            this.shown = {...target};
            this.apply(this.shown);
            return;
        }
        if (this.raf == null) {
            this.last = null;
            this.raf = requestAnimationFrame(t => this.step(t));
        }
    }

    step(t) {
        const dt = this.last == null ? 1 / 60 : Math.min(0.2, (t - this.last) / 1000);
        this.last = t;
        const k = 1 - Math.exp(-dt / this.tauS);
        let moving = false;
        for (const key of Object.keys(this.target)) {
            const d = this.target[key] - this.shown[key];
            this.shown[key] = Math.abs(d) < 0.005 ? this.target[key] : this.shown[key] + d * k;
            if (this.shown[key] !== this.target[key]) moving = true;
        }
        this.apply(this.shown);
        this.raf = moving ? requestAnimationFrame(x => this.step(x)) : null;
    }
}

export class LevelDrawing {
    constructor(host) {
        const svg = svgEl('svg', {class: 'level-pos', viewBox: `${BOX.left} ${BOX.top} ${BOX.right - BOX.left} ${BOX.bottom - BOX.top}`,
                                  role: 'img', 'aria-label': 'Position level: you are the center mark, the dot is where to go; steer to the dot, forward is up; its color and the number under it: how hard to pedal'});
        svgEl('rect', {class: 'lv-frame', x: BOX.left, y: BOX.top, width: BOX.right - BOX.left, height: BOX.bottom - BOX.top, rx: 0.6}, svg);
        // the one ring: lit while you're on the seat (wheel gap 2–4 m, in its line)
        this.inner = svgEl('rect', {class: 'lv-inner', x: -1.5, y: -1, width: 3, height: 2, rx: 0.7}, svg);
        // you: a chevron riding up, fixed
        svgEl('path', {class: 'lv-you', d: 'M -0.5 0.35 L 0 -0.4 L 0.5 0.35'}, svg);
        this.bubble = svgEl('circle', {class: 'lv-bubble', cx: 0, cy: 0, r: 0.55}, svg);
        this.svg = svg;
        this.text = document.createElement('div');
        this.text.className = 'level-diff';
        host.append(svg, this.text);
        this.view = {gray: true};
        this.slider = new Slider(p => this.place(p), LEVEL_TAU_S);
        this.set(null);
    }

    place({x, y}) {
        this.bubble.setAttribute('cx', x.toFixed(3));
        this.bubble.setAttribute('cy', y.toFixed(3));
    }

    /* m: the data object's `level` meter, or null (no data) */
    set(m) {
        const v = levelView(m);
        const was = this.view;
        this.view = v;
        this.svg.classList.toggle('gray', v.gray);
        this.inner.classList.toggle('on', !v.gray && v.inner);
        this.bubble.classList.toggle('hidden', v.gray);
        for (const t of TONES) this.bubble.classList.toggle(`tone-${t}`, !v.gray && v.tone === t);
        // the number in the dot's color: orange add, blue take off (jump / coast keep the Power level's)
        const cls = `level-diff${v.kind ? ` ${v.kind}` : !v.gray && v.text ? ` tone-${v.tone}` : ''}`;
        if (this.text.className !== cls) this.text.className = cls;
        if (this.text.textContent !== v.text) this.text.textContent = v.text;
        // back from gray, or a split just on (the seat jumps to the bunch's back): straight there, no slide
        if (!v.gray) this.slider.set({x: v.x, y: v.y}, {jump: was.gray || (v.split && !was.split)});
    }
}

export class PowerDrawing {
    constructor(host) {
        const svg = svgEl('svg', {class: 'level-tube', viewBox: '-1 -5 2 10', role: 'img',
                                  'aria-label': 'Power level: the dot shows what to do; up for more power, down for less'});
        svgEl('rect', {class: 'lv-tube', x: -0.62, y: -4.7, width: 1.24, height: 9.4, rx: 0.62}, svg);
        svgEl('rect', {class: 'lv-tube-mid', x: -0.62, y: -0.55, width: 1.24, height: 1.1, rx: 0.2}, svg);
        this.dot = svgEl('circle', {class: 'lv-dot', cx: 0, cy: 0, r: 0.5}, svg);
        this.svg = svg;
        this.text = document.createElement('div');
        this.text.className = 'level-diff';
        host.append(svg, this.text);
        this.gray = true;
        this.slider = new Slider(({y}) => this.dot.setAttribute('cy', y.toFixed(3)));
        this.set(null);
    }

    /* m: the data object's `powerLevel` meter, or null */
    set(m) {
        const v = powerView(m);
        this.svg.classList.toggle('gray', v.gray);
        this.dot.classList.toggle('hidden', v.gray);
        this.dot.classList.toggle('jump', v.kind === 'jump');
        this.dot.classList.toggle('coast', v.kind === 'coast');
        this.text.className = `level-diff${v.kind ? ` ${v.kind}` : ''}`;
        if (this.text.textContent !== v.text) this.text.textContent = v.text;
        if (!v.gray) this.slider.set({y: v.y}, {jump: this.gray});
        this.gray = v.gray;
    }
}

/*
 * The Draft bar (v0.79.0; asked for 2026-12-04, to lay over Zwift's blue draft bar): a sideways bar filled from the
 * middle out. v0.79.1 (the user, 2026-12-05: "extended by the penalty box in red at both ends ... a very thin blue line"):
 * its whole length is Zwift's own draft (gross, as Zwift's bar shows it), the middle in blue is what you really get (net:
 * Zwift's draft less the box's cut), the red at both ends is what the box takes. Shares of the most draft you can get at
 * your size and speed: 10% fills the middle tenth. Nothing else is drawn.
 *   draftBarView(meter) -> {gray, share (net, 0..1), gross (0..1, >= share)}
 */
export function draftBarView(m) {
    if (!m || !Number.isFinite(m.value)) return {gray: true, share: 0, gross: 0};
    const share = clamp(m.value, 0, 1);
    return {gray: false, share, gross: Math.max(share, clamp(Number.isFinite(m.gross) ? m.gross : m.value, 0, 1))};
}

export class DraftBarDrawing {
    constructor(host) {
        const svg = svgEl('svg', {class: 'level-draft', viewBox: '0 0 100 10', preserveAspectRatio: 'none', role: 'img',
                                  'aria-label': 'Draft bar: Zwift’s draft from the middle out, blue what you get, red what the box takes'});
        svgEl('rect', {class: 'lv-draft-track', x: 0, y: 0, width: 100, height: 10}, svg);
        this.box = svgEl('rect', {class: 'lv-draft-box', x: 50, y: 0, width: 0, height: 10}, svg);
        this.fill = svgEl('rect', {class: 'lv-draft-fill', x: 50, y: 0, width: 0, height: 10}, svg);
        this.svg = svg;
        host.append(svg);
        this.slider = new Slider(({share, gross}) => {
            this.box.setAttribute('x', (50 - gross * 50).toFixed(2));
            this.box.setAttribute('width', (gross * 100).toFixed(2));
            this.fill.setAttribute('x', (50 - share * 50).toFixed(2));
            this.fill.setAttribute('width', (share * 100).toFixed(2));
        });
        this.gray = true;
        this.set(null);
    }

    /* m: the data object's `draftBar` meter, or null */
    set(m) {
        const v = draftBarView(m);
        this.svg.classList.toggle('gray', v.gray);
        this.slider.set({share: v.gray ? 0 : v.share, gross: v.gray ? 0 : v.gross}, {jump: this.gray});
        this.gray = v.gray;
    }
}

/* The Grid fields (grid-fields.mjs gridGroups): graphic, so the slot draws instead of printing a value. */
export function levelFields() {
    return [
        {id: 'ds-level', shortName: 'Position', longName: 'Position level', meter: 'level', graphic: 'level', format: () => null, suffix: '',
         tooltip: 'Where to go and how hard to pedal. You are the mark in the middle; steer to the dot, the best seat: ' +
                  'behind your wheel (wheel gap 3–4 m, in its line), or toward the inside of a bend ahead. Forward is up: dot ' +
                  'up, move up; dot left, move left. The ring lights up when you are there: do nothing. The color of the dot and ' +
                  'the number under it are the power: white / nothing hold, orange / +30 add 30 W, blue / −40 take off 40 W, ' +
                  '"jump", "coast".'},
        {id: 'ds-power-level', shortName: 'Power', longName: 'Power level', meter: 'powerLevel', graphic: 'power', format: () => null, suffix: '',
         tooltip: 'The power that gets you to the best seat: the dot shows what to do, up for more power, down for less. The ' +
                  'number is what to add or take off; "jump" when the gap grows past the danger line, "coast" to drift back.'},
        {id: 'ds-draft-bar', shortName: 'Draft', longName: 'Draft bar', meter: 'draftBar', graphic: 'draftbar', format: () => null, suffix: '',
         tooltip: 'Zwift’s draft as a share of the most you can get at your size and speed, filled from the middle out: ' +
                  'blue in the middle is what you really get, red at both ends is what the box takes. Lay it over Zwift’s ' +
                  'blue draft bar. Alone in a Grid it fills the whole window (a thin strip works).'},
    ];
}
