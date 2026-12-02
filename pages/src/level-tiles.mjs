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
 * levelView / powerView are pure (tested headless); LevelDrawing / PowerDrawing are the DOM.
 */

export const LEVEL_SIDE_X = 2.5;    // sideways drawn this much bigger than along
export const POWER_FULL_W = 200;    // the tube's ends
export const SLIDE_TAU_S = 0.25;
export const LEVEL_TAU_S = 0.8;
export const TAIL_FULL_MPS = 1.5;   // the tail's full length (the bunch leaving at this, m/s)
export const TAIL_TAU_S = 1.5;
const TAIL_MAX = 3.2;               // its full length, in the level's units
const TONES = ['hold', 'more', 'jump', 'ease'];
const BOX = {left: -5, top: -6, right: 5, bottom: 4};   // the level's viewBox (m along, m × LEVEL_SIDE_X aside)
const PIN = {x: 4.4, top: -5.35, bottom: 3.4};          // the dot's center stays inside these; past them, an arrow

/*
 * the position level as drawn, from the data object's `level` meter: {gray, x, y, arrow, boxed, inner, tone, split, tail}.
 * x, y: the seat from you (you at 0, 0; up = ahead). sideM is you right of the seat, so the seat is left of you; alongM + = you
 * closer than the seat, so the seat is behind you (down).
 */
export function levelView(m) {
    if (!m || !m.ring || !Number.isFinite(m.alongM)) return {gray: true};
    const x = 0 - (Number.isFinite(m.sideM) ? m.sideM : 0) * LEVEL_SIDE_X + 0, y = m.alongM + 0;
    const arrow = y > PIN.bottom ? 'down' : y < PIN.top ? 'up' : Math.abs(x) > PIN.x ? (x > 0 ? 'right' : 'left') : null;
    const split = !!m.split;
    const rate = split && Number.isFinite(m.split.rateMps) ? m.split.rateMps : 0;
    return {gray: false, x: clamp(x, -PIN.x, PIN.x), y: clamp(y, PIN.top, PIN.bottom), arrow, boxed: !!m.boxed, inner: m.ring === 'inner',
            tone: TONES.includes(m.tone) ? m.tone : 'hold', split, tail: split ? Math.min(1, Math.max(0, rate) / TAIL_FULL_MPS) * TAIL_MAX : 0};
}

/* the power level as drawn, from the `powerLevel` meter: {gray, y (−4 top .. 4 bottom), text, kind} */
export function powerView(m) {
    if (!m || !['ok', 'jump', 'coast'].includes(m.state)) return {gray: true, y: 0, text: '', kind: ''};
    if (m.state === 'jump') return {gray: false, y: -4, text: 'jump', kind: 'jump'};
    if (m.state === 'coast') return {gray: false, y: 4, text: 'coast', kind: 'coast'};
    const d = Number.isFinite(m.diffW) ? m.diffW : 0;
    // short of the target (d > 0): the dot rises, asking for more; over it: it sinks
    const y = d === 0 ? 0 : -Math.sign(d) * Math.min(1, Math.sqrt(Math.abs(d) / POWER_FULL_W)) * 4;
    return {gray: false, y, text: d === 0 ? '' : `${d > 0 ? '+' : '−'}${Math.abs(d)}`, kind: ''};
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
                                  role: 'img', 'aria-label': 'Position level: you are the center mark, the dot is the seat; steer to the dot, forward is up'});
        svgEl('rect', {class: 'lv-frame', x: BOX.left, y: BOX.top, width: BOX.right - BOX.left, height: BOX.bottom - BOX.top, rx: 0.6}, svg);
        // the rings around you: the seat (dot) inside the outer one still drafts; far ahead of you, the danger line
        svgEl('path', {class: 'lv-outer', d: 'M -2 2.6 H 2 V 1.6 C 2 1.2 4 1.4 4 0.8 V -0.8 C 4 -1.4 2 -1.2 2 -1.6 V -5.5 H -2 V -1.6 ' +
                       'C -2 -1.2 -4 -1.4 -4 -0.8 V 0.8 C -4 1.4 -2 1.2 -2 1.6 Z'}, svg);
        svgEl('line', {class: 'lv-danger', x1: -2, y1: -5.5, x2: 2, y2: -5.5}, svg);
        this.inner = svgEl('rect', {class: 'lv-inner', x: -1.5, y: -1, width: 3, height: 2, rx: 0.7}, svg);
        // you: a chevron riding up, fixed
        svgEl('path', {class: 'lv-you', d: 'M -0.5 0.35 L 0 -0.4 L 0.5 0.35'}, svg);
        this.tail = svgEl('path', {class: 'lv-tail hidden', d: 'M 0 0'}, svg);
        // a rect so the box can square it (rx): round = you, square = in the wheel's box
        this.bubble = svgEl('rect', {class: 'lv-bubble', x: -0.55, y: -0.55, width: 1.1, height: 1.1, rx: 0.55}, svg);
        this.arrow = svgEl('polygon', {class: 'lv-arrow', points: '0,0'}, svg);
        this.svg = svg;
        this.view = {gray: true};
        this.at = {x: 0, y: 0};
        this.tailLen = 0;
        this.slider = new Slider(p => this.place(p), LEVEL_TAU_S);
        this.tailSlider = new Slider(({len}) => { this.tailLen = len; this.drawTail(); }, TAIL_TAU_S);
        host.append(svg);
        this.set(null);
    }

    place({x, y}) {
        const v = this.view;
        this.at = {x, y};
        this.bubble.setAttribute('x', (x - 0.55).toFixed(3));
        this.bubble.setAttribute('y', (y - 0.55).toFixed(3));
        this.drawTail();
        if (v.arrow) {
            const pts = {down: [[x - 0.6, 3.1], [x + 0.6, 3.1], [x, 3.8]], up: [[x - 0.6, -5.1], [x + 0.6, -5.1], [x, -5.8]],
                         right: [[4.1, y - 0.6], [4.1, y + 0.6], [4.8, y]], left: [[-4.1, y - 0.6], [-4.1, y + 0.6], [-4.8, y]]}[v.arrow];
            this.arrow.setAttribute('points', pts.map(p => p.map(n => n.toFixed(3)).join(',')).join(' '));
        }
    }

    /* the tail: trailing below the dot (or the arrow), the bunch pulling the seat away up the road; a tapering wedge */
    drawTail() {
        const len = this.tailLen, {x, y} = this.at;
        if (!(len > 0.05) || this.view.gray) { this.tail.classList.add('hidden'); return; }
        this.tail.classList.remove('hidden');
        const y0 = y + 0.45, y1 = y0 + len, w = 0.32;
        this.tail.setAttribute('d', `M ${(x - w).toFixed(3)} ${y0.toFixed(3)} L ${x.toFixed(3)} ${y1.toFixed(3)} L ${(x + w).toFixed(3)} ${y0.toFixed(3)} Z`);
    }

    /* m: the data object's `level` meter, or null (no data) */
    set(m) {
        const v = levelView(m);
        const was = this.view;
        this.view = v;
        this.svg.classList.toggle('gray', v.gray);
        this.svg.classList.toggle('split', !v.gray && v.split);
        this.inner.classList.toggle('on', !v.gray && v.inner);
        this.bubble.classList.toggle('hidden', v.gray || !!v.arrow);
        this.bubble.setAttribute('rx', v.boxed ? '0.12' : '0.55');
        for (const el of [this.bubble, this.arrow, this.tail]) {
            el.classList.toggle('boxed', !!v.boxed);
            for (const t of TONES) el.classList.toggle(`tone-${t}`, !v.gray && v.tone === t);
        }
        this.arrow.classList.toggle('hidden', v.gray || !v.arrow);
        // back from gray, or a split just on (the seat jumps to the bunch's back): straight there, no slide
        if (!v.gray) this.slider.set({x: v.x, y: v.y}, {jump: was.gray || (v.split && !was.split)});
        this.tailSlider.set({len: v.gray ? 0 : v.tail || 0}, {jump: was.gray && !v.tail});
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

/* The Grid fields (grid-fields.mjs gridGroups): graphic, so the slot draws instead of printing a value. */
export function levelFields() {
    return [
        {id: 'ds-level', shortName: 'Position', longName: 'Position level', meter: 'level', graphic: 'level', format: () => null, suffix: '',
         tooltip: 'Steer to the dot: you are the mark in the middle, the dot is the best seat: behind your wheel (wheel gap 3–4 m, ' +
                  'in its line), or toward the inside of a bend ahead when the road saved beats the draft lost (alone it always ' +
                  'does). Forward is up: dot up, move up; dot left, move left. Past an edge it is an arrow pointing the way. ' +
                  'Bright ring: on the seat; outer ring: still drafting; the dashed top edge: the danger line (half the draft). ' +
                  'Square: you are in a wheel\'s box. Split (the bunch leaving you): the dot jumps up to the back of the bunch, a ' +
                  'tail trailing it, longer the faster they leave. Its color is what to do with power: white hold, orange more ' +
                  '(brighter: jump), blue ease.'},
        {id: 'ds-power-level', shortName: 'Power', longName: 'Power level', meter: 'powerLevel', graphic: 'power', format: () => null, suffix: '',
         tooltip: 'The power that gets you to the best seat: the dot shows what to do, up for more power, down for less. The ' +
                  'number is what to add or take off; "jump" when the gap grows past the danger line, "coast" to drift back.'},
    ];
}
