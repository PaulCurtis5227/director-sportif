/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * What the numbers depend on that you haven't set (v0.97.0; the user, 2026-12-13, after a finish called from a guessed
 * FRC: "If our number depend on setting something some where that isn't set, we need to warn the user that it is
 * needed. I had no idea it was missing"). Each missing setting: what we use instead and what it changes. Shown in the
 * window until set (Later hides it until the window opens again) and on the settings page by the field.
 *
 * v0.97.1 (the user, 2026-12-13: a Stream Deck swap there and back on 12-12 traded nothing, no swap bike was set): the
 * swap bike, missing while the Swap button is on, or once a Stream Deck swap came in (deckSwap: the signal needs no
 * setting, so only its arrival says you use one). It lives on the Calls tab: each item names its tab.
 * v0.98.0: soft (gray, not yellow): since bike-kind.mjs the DS finds road / TT itself after a swap, so an unset swap
 * bike only delays the switch by about a minute; the pick sets Swap to, which clears the note.
 *
 *   missingSetup(settings, {zwiftFtpW, deckSwap}) -> [{key, what, tab, text}]   (empty: nothing missing)
 *   guessesOf(settings, opts) -> ['frc', …]                                     (for the recording's meta)
 *   setupText(missing) -> the window's note; setupTab(missing) -> the tab "Set it" opens ('you' / 'calls')
 */
export const FRC_GUESS_KJ = 15;
export const PMAX_GUESS_X = 4.5;

const set = v => v != null && v !== '' && Number(v) > 0;

export function missingSetup(s = {}, {zwiftFtpW = null, deckSwap = false, bikeIds = null} = {}) {
    const out = [];
    if (!set(s.myFtpW) && !(zwiftFtpW > 0)) {
        out.push({key: 'myFtpW', what: 'ftp', text: 'FTP: not set here and not in your Zwift profile; the FRC meter, finish and bridge calls have no FTP'});
    }
    if (!set(s.myFrcKJ)) {
        out.push({key: 'myFrcKJ', what: 'frc', text: `FRC: not set, so we guess ${FRC_GUESS_KJ} kJ; when to jump in the finish and the bridge plan depend on it`});
    }
    if (!set(s.myPmaxW)) {
        out.push({key: 'myPmaxW', what: 'pmax', text: `Max power: not set, so we guess ${PMAX_GUESS_X} × FTP; the bridge plan and the Power level's "jump" depend on it`});
    }
    const swapOk = s.swapBike && (!bikeIds || bikeIds.includes(s.swapBike));
    if (!swapOk && deckSwap) {
        out.push({key: 'swapBike', what: 'swapBike', tab: 'calls', soft: true, text: 'Swap to: not set, so after your Stream Deck swap the DS tells road from TT by your riding (about a minute without draft); set it to switch at once'});
    } else if (!swapOk && s.swapButton) {
        out.push({key: 'swapBike', what: 'swapBike', tab: 'calls', soft: true, text: 'Swap to: not set, so after a swap the DS tells road from TT by your riding (about a minute without draft); set it to switch at once'});
    }
    return out;
}

export const guessesOf = (s, opts) => missingSetup(s, opts).map(m => m.what);

const TAB_NAMES = {you: 'You', calls: 'Calls'};
const tabOf = m => m.tab || 'you';

/* The window's note: one line per missing setting, grouped by the tab it's set on. */
export function setupText(missing) {
    const tabs = [...new Set(missing.map(tabOf))];
    return tabs.map(t => `Set in the ${TAB_NAMES[t] || t} tab: ${missing.filter(m => tabOf(m) === t).map(m => m.text).join('. ')}.`).join(' ');
}

/* The tab "Set it" opens: the first missing setting's. */
/* Every missing setting is soft (a delay, not a guess): the note shows gray. */
export const setupSoft = missing => missing.length > 0 && missing.every(m => m.soft);

export const setupTab = missing => (missing.length ? tabOf(missing[0]) : 'you');
