/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * The two level tiles (docs/PLAN.md §31 step 4; the drawing decided in step 2): graphic Grid tiles, silent.
 *   Position level: a square level, forward = up (alone too: the seat is where you are, or a bend's inside). The wheel's back end at the top, the best seat at the center
 *   cross; sideways drawn LEVEL_SIDE_X × the scale along (±2 m by ~10 m). Inner ring green while you're in it; outer
 *   ring wider level with the seat; its dashed bottom edge the danger line. Red bubble in the box; gray, no bubble,
 *   with no wheel; past the edge an arrow.
 *   Power level: an upright tube. The dot is your power against the target: more power drives it forward, up. The
 *   difference under it (+30 / −40, nothing under the noise), "jump" (dot pinned at the bottom: far short), "coast"
 *   (pinned at the top). Square-root scale, ±POWER_FULL_W at the ends.
 * Each ~1 s update slides in (SLIDE_TAU_S); nothing moves between updates otherwise.
 * levelView / powerView are pure (tested headless); LevelDrawing / PowerDrawing are the DOM.
 */

export const LEVEL_SIDE_X = 2.5;    // sideways drawn this much bigger than along
export const POWER_FULL_W = 200;    // the tube's ends
export const SLIDE_TAU_S = 0.25;
const BOX = {left: -5, top: -4, right: 5, bottom: 6};   // the level's viewBox (m along, m × LEVEL_SIDE_X aside)
const PIN = {x: 4.4, top: -3.4, bottom: 5.35};          // the bubble's center stays inside these; past them, an arrow

/* the position level as drawn, from the data object's `level` meter: {gray, x, y, pinned, arrow, boxed, inner} */
export function levelView(m) {
    if (!m || !m.ring || !Number.isFinite(m.alongM)) return {gray: true};
    const x = (Number.isFinite(m.sideM) ? m.sideM : 0) * LEVEL_SIDE_X, y = 0 - m.alongM;
    const arrow = y > PIN.bottom ? 'down' : y < PIN.top ? 'up' : Math.abs(x) > PIN.x ? (x > 0 ? 'right' : 'left') : null;
    return {gray: false, x: clamp(x, -PIN.x, PIN.x), y: clamp(y, PIN.top, PIN.bottom), arrow, boxed: !!m.boxed, inner: m.ring === 'inner'};
}

/* the power level as drawn, from the `powerLevel` meter: {gray, y (−4 top .. 4 bottom), text, kind} */
export function powerView(m) {
    if (!m || !['ok', 'jump', 'coast'].includes(m.state)) return {gray: true, y: 0, text: '', kind: ''};
    if (m.state === 'jump') return {gray: false, y: 4, text: 'jump', kind: 'jump'};
    if (m.state === 'coast') return {gray: false, y: -4, text: 'coast', kind: 'coast'};
    const d = Number.isFinite(m.diffW) ? m.diffW : 0;
    // short of the target (d > 0): the dot sits low; over it: high
    const y = d === 0 ? 0 : Math.sign(d) * Math.min(1, Math.sqrt(Math.abs(d) / POWER_FULL_W)) * 4;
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
    constructor(apply) {
        this.apply = apply;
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
        const k = 1 - Math.exp(-dt / SLIDE_TAU_S);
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
                                  role: 'img', 'aria-label': 'Position level: the bubble is you, the center the best seat; forward is up'});
        svgEl('rect', {class: 'lv-frame', x: BOX.left, y: BOX.top, width: BOX.right - BOX.left, height: BOX.bottom - BOX.top, rx: 0.6}, svg);
        svgEl('line', {class: 'lv-wheel', x1: 0, y1: -3.15, x2: 0, y2: -3.75}, svg);
        svgEl('path', {class: 'lv-outer', d: 'M -2 -2.6 H 2 V -1.6 C 2 -1.2 4 -1.4 4 -0.8 V 0.8 C 4 1.4 2 1.2 2 1.6 V 5.5 H -2 V 1.6 ' +
                       'C -2 1.2 -4 1.4 -4 0.8 V -0.8 C -4 -1.4 -2 -1.2 -2 -1.6 Z'}, svg);
        svgEl('line', {class: 'lv-danger', x1: -2, y1: 5.5, x2: 2, y2: 5.5}, svg);
        this.inner = svgEl('rect', {class: 'lv-inner', x: -1.5, y: -1, width: 3, height: 2, rx: 0.7}, svg);
        svgEl('line', {class: 'lv-cross', x1: -0.4, y1: 0, x2: 0.4, y2: 0}, svg);
        svgEl('line', {class: 'lv-cross', x1: 0, y1: -0.4, x2: 0, y2: 0.4}, svg);
        this.bubble = svgEl('circle', {class: 'lv-bubble', cx: 0, cy: 0, r: 0.55}, svg);
        this.arrow = svgEl('polygon', {class: 'lv-arrow', points: '0,0'}, svg);
        this.svg = svg;
        this.view = {gray: true};
        this.slider = new Slider(p => this.place(p));
        host.append(svg);
        this.set(null);
    }

    place({x, y}) {
        const v = this.view;
        this.bubble.setAttribute('cx', x.toFixed(3));
        this.bubble.setAttribute('cy', y.toFixed(3));
        if (v.arrow) {
            const pts = {down: [[x - 0.6, 5.1], [x + 0.6, 5.1], [x, 5.8]], up: [[x - 0.6, -3.1], [x + 0.6, -3.1], [x, -3.8]],
                         right: [[4.1, y - 0.6], [4.1, y + 0.6], [4.8, y]], left: [[-4.1, y - 0.6], [-4.1, y + 0.6], [-4.8, y]]}[v.arrow];
            this.arrow.setAttribute('points', pts.map(p => p.map(n => n.toFixed(3)).join(',')).join(' '));
        }
    }

    /* m: the data object's `level` meter, or null (no data) */
    set(m) {
        const v = levelView(m);
        const wasGray = this.view.gray;
        this.view = v;
        this.svg.classList.toggle('gray', v.gray);
        this.inner.classList.toggle('on', !v.gray && v.inner);
        this.bubble.classList.toggle('hidden', v.gray || !!v.arrow);
        this.bubble.classList.toggle('boxed', !!v.boxed);
        this.arrow.classList.toggle('hidden', v.gray || !v.arrow);
        this.arrow.classList.toggle('boxed', !!v.boxed);
        if (!v.gray) this.slider.set({x: v.x, y: v.y}, {jump: wasGray});   // back from gray: straight there
    }
}

export class PowerDrawing {
    constructor(host) {
        const svg = svgEl('svg', {class: 'level-tube', viewBox: '-1 -5 2 10', role: 'img',
                                  'aria-label': 'Power level: the dot is your power against the target; more power drives it up'});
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
         tooltip: 'Where to sit: the bubble is you, the cross the best seat: behind your wheel (wheel gap 3–4 m, in its line), ' +
                  'or toward the inside of a bend ahead when the road saved beats the draft lost (alone it always does). ' +
                  'Forward is up. Green ring: on the seat; outer ring: still drafting; the dashed edge: the danger line (half ' +
                  'the draft). Red: in the wheel\'s box.'},
        {id: 'ds-power-level', shortName: 'Power', longName: 'Power level', meter: 'powerLevel', graphic: 'power', format: () => null, suffix: '',
         tooltip: 'The power that gets you to the best seat: the dot is your power against it, more power drives it up. The ' +
                  'number is what to add or take off; "jump" when the gap grows past the danger line, "coast" to drift back.'},
    ];
}
