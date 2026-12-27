/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * The Grid (docs/DS-DISPLAY.md step 3): a display and nothing else. It reads the data object the Director Sportif
 * window publishes on BroadcastChannel(CHANNEL) (ds-data.mjs, docs/DS-DATA.md), or through Sauce when that is silent (a
 * phone on Sauce's web server, v0.103.0: ds-data.mjs DS_ATHLETE_KEY on 'athlete/self'), and shows the slots the rider set:
 * name, number, unit, word, colored by the slot's thresholds or the meter's own level. It computes no meter; from
 * Sauce only the basics every mod uses (title bar, settings store, the common look) and that copy of the object.
 * Without the Director Sportif window there is no data: it says so.
 */

import * as Common from '/pages/src/common.mjs';
import {CHANNEL, DATA_VERSION, SauceFeed} from './ds-data.mjs';
import {gridGroups, slotView, GRID_DEFAULT_TILES, GRID_TITLE, gridTitle} from './grid-fields.mjs';
import {MAX_COLUMNS, cleanTiles, fieldCatalog, fitKey, layout} from './tiles.mjs';
import {setStyles, windowFitter, tileEl, initTileEditor} from './window-ui.mjs';
import {LevelDrawing, PowerDrawing, DraftBarDrawing} from './level-tiles.mjs';
import {setLanguage, languageFrom, setOverrides, OVERRIDES_KEY} from './i18n.mjs';

const doc = document.documentElement;
export const STALE_MS = 5000;        // no tick for this long: the Director Sportif window is gone
const WAITING = 'waiting for the Director Sportif window';

export const GRID_DEFAULTS = {
    themeOverride: 'transparent-dark',   // see-through like Sauce's grid; mouse over shows the window
    solidBackground: false,
    backgroundColor: '#00ff00',
    columns: 1,
    maxTiles: 0,
    fitWindow: true,
    textScale: 100,
    sideUnit: 'ft',
    windowName: '',
    tiles: GRID_DEFAULT_TILES,
};

function applyTitle(name) {
    const t = gridTitle(name);
    document.title = t;
    const bar = document.querySelector('#titlebar .title');
    if (bar) bar.textContent = t === GRID_TITLE ? 'DS Grid' : t;
}

/* Missing settings one key at a time (never settingsStore.setDefault: it only fills an empty store). */
function applyDefaults() {
    for (const [k, v] of Object.entries(GRID_DEFAULTS)) {
        Common.settingsStore.get(k, v);
    }
    const s = Common.settingsStore.get();
    if (s.themeOverride) doc.dataset.theme = s.themeOverride;   // Sauce read the theme before the default was written
}

const groupsFor = (settings, current) => gridGroups({sideUnit: settings.sideUnit,
                                                     imperial: !!Common.settingsStore.get('/imperialUnits'), current});

export async function main() {
    Common.initInteractionListeners();
    applyDefaults();
    // the language from the Director Sportif's Experimental tab (a global setting: a change reloads this window, below)
    setLanguage(languageFrom(k => Common.settingsStore.get(k)));
    setOverrides(Common.settingsStore.get(OVERRIDES_KEY));   // your own fixes (the Experimental tab's review list)
    const settings = Common.settingsStore.get();
    applyTitle(settings.windowName);
    let latest = null;
    const groups = groupsFor(settings, () => latest);
    const all = groups.flatMap(g => g.fields);
    const byId = new Map(all.map(f => [f.id, f]));
    const {shown: tiles, columns} = layout(cleanTiles(settings.tiles, new Set(byId.keys()), GRID_DEFAULT_TILES),
                                           {...settings, columns: Math.min(MAX_COLUMNS, settings.columns || 1)});
    setStyles(settings, columns);
    // v0.79.1 (the user, 2026-12-05: "Make it expand to the full width of its window. The window will likely be on the order
    // of 5-10 pixels by ~500"): a Grid holding only the Draft bar is a strip: the bar fills the window, no padding, the
    // window never resized to fit, no waiting line (the bar grays); its name, if any, sits on the bar's left end
    const barWindow = tiles.length === 1 && byId.get(tiles[0].field)?.graphic === 'draftbar';
    doc.classList.toggle('bar-window', barWindow);
    const content = document.querySelector('#content');
    const status = document.querySelector('#status');
    const slots = tiles.map(tile => {
        const el = tileEl(tile, tile.id);
        content.append(el);
        const field = byId.get(tile.field);
        if (field && field.wrap) el.classList.add('wrap');   // All words: several words, wraps instead of widening
        // the two levels (PLAN §31): a drawing in place of the number
        let drawing = null;
        if (field && field.graphic) {
            el.classList.add('graphic', `graphic-${field.graphic}`);
            const reading = el.querySelector('.reading');
            reading.replaceChildren();
            drawing = field.graphic === 'level' ? new LevelDrawing(reading) : field.graphic === 'draftbar' ? new DraftBarDrawing(reading) :
                new PowerDrawing(reading);
        }
        el.addEventListener('mouseenter', () => {
            try {
                el.title = (typeof field.tooltip === 'function' ? field.tooltip() : field.tooltip) || field.longName || '';
            } catch (e) { el.title = field.longName || ''; }
        });
        return {tile, field, el, drawing, key: el.querySelector('.key'), value: el.querySelector('.value'),
                unit: el.querySelector('.unit'), word: el.querySelector('.label'), last: {}};
    });
    if (!slots.length) {
        content.innerHTML = '<div class="empty">No meters: add some with the gear in the title bar ' +
            '(right-click the window to show it).</div>';
    }
    const set = (el, prop, v, s, k) => {
        if (s.last[k] !== v) {
            s.last[k] = v;
            el[prop] = v;
        }
    };
    const render = data => {
        for (const s of slots) {
            const v = slotView(s.field, s.tile, data);
            set(s.key, 'textContent', v.key, s, 'key');
            if (s.drawing) {
                s.drawing.set(data && data.meters ? data.meters[s.field.meter] || null : null);
                continue;
            }
            set(s.value, 'textContent', v.value, s, 'value');
            set(s.unit, 'textContent', v.unit, s, 'unit');
            set(s.word, 'textContent', v.word, s, 'word');
            if (s.last.level !== v.level) {
                s.last.level = v.level;
                s.el.classList.toggle('warn', v.level === 'warn');
                s.el.classList.toggle('alarm', v.level === 'alarm');
                s.el.classList.toggle('good', v.level === 'good');   // v0.57.0: the Wheel gap's good seat
            }
        }
    };
    // Fit once per layout: Sauce restores the window's size, so a size you dragged stands ride to ride (v0.54.1). Fitting
    // on every open and first tick overwrote it, at whatever size the names and the status line had just then.
    const fitter = windowFitter(content);
    const layoutKey = () => fitKey(tiles, columns, Common.settingsStore.get('textScale'));
    const fitWindow = ({done = false, force = false} = {}) => {
        const store = Common.settingsStore;
        if (barWindow || store.get('fitWindow') === false || (!force && store.get('fittedFor') === layoutKey())) return;
        fitter.fit({force});
        if (done) store.set('fittedFor', layoutKey());   // measured with data: this layout is fitted
    };
    render(null);
    status.textContent = WAITING;
    status.hidden = false;
    requestAnimationFrame(() => fitWindow());

    let lastTick = 0, lastChannel = 0;
    const show = data => {
        latest = data;
        lastTick = Date.now();
        if (!status.hidden) {
            status.hidden = true;
            requestAnimationFrame(() => fitWindow({done: true}));
        }
        render(latest);
    };
    // the DS window in this browser (Sauce on the PC): instant
    let channel = null;
    try {
        channel = new BroadcastChannel(CHANNEL);
    } catch (e) { /* none: Sauce's copy below */ }
    if (channel) {
        channel.addEventListener('message', ev => {
            const m = ev.data;
            if (!m || m.type !== 'tick' || !m.data || m.data.v !== DATA_VERSION) return;
            lastChannel = Date.now();
            show(m.data);
        });
        channel.postMessage({type: 'hello'});
    }
    // through Sauce (v0.103.0): a Grid in another browser (a phone on Sauce's web server) hears no channel; the DS also
    // puts the object on your athlete data (ds-data.mjs DS_ATHLETE_KEY). Used only while the channel is silent.
    const sauceFeed = new SauceFeed();
    Common.subscribe('athlete/self', ad => {
        const d = sauceFeed.update(ad);
        if (d && Date.now() - lastChannel > STALE_MS) show(d);
    });
    // no tick for a while: the Director Sportif window is closed (or its rider gone): blank, and say so
    setInterval(() => {
        if (status.hidden && Date.now() - lastTick > STALE_MS) {
            latest = null;
            render(null);
            status.textContent = WAITING;
            status.hidden = false;
        }
    }, 1000);

    Common.settingsStore.addEventListener('set', ev => {
        if (!ev.data.remote) return;
        const key = ev.data.key;
        if (['backgroundColor', 'solidBackground', 'backgroundAlpha', 'textScale'].includes(key)) {
            setStyles(Common.settingsStore.get(), columns);
            requestAnimationFrame(() => fitWindow({done: true}));   // only the text size changes the layout
        } else if (key === 'windowName') {
            applyTitle(Common.settingsStore.get('windowName'));
        } else if (key === 'fitWindow') {
            setStyles(Common.settingsStore.get(), columns);
            requestAnimationFrame(() => fitWindow({done: true, force: true}));   // switched on: fit now, as you asked
        } else if (!['/theme', 'themeOverride', 'fittedFor'].includes(key)) {
            window.location.reload();   // the slots, columns or units changed
        }
    });
}

/* ----- the Grid's settings window ----- */

export async function settingsMain() {
    Common.initInteractionListeners();
    applyDefaults();
    await Common.initSettingsForm('form#look')();
    initTileEditor(fieldCatalog(groupsFor(Common.settingsStore.get(), () => null)),
                   {defaults: GRID_DEFAULT_TILES, addDefault: 'ds-word-position'});
}
