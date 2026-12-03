/*
 * The Zwift model — Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * Power-ups: what each does to your physics, the anvil's kilos, AERO's drag cut, the van's draft.
 */

/*
 * What each Zwift power-up does to YOUR physics (zwiftinsider.com/powerups/, /updated-feather-burrito/,
 * /update-1-39-0-110983/): AERO cuts CdA 25%; LIGHTNESS (feather) cuts body weight 10%; STEAMROLLER rolls like a road
 * tire on pavement whatever the tires and surface; ANVIL (a push: weight in gravity and rolling only, not mass to speed up,
 * measured 2026-11-22) adds weight only on a descent of 1.5% or more, a share of your
 * body weight that is bigger for lighter riders (since May 2023, zwiftinsider.com/rebalanced-powerups/: 50 kg rider
 * +40 kg, 100 kg rider +22.6 kg; Zwift publishes no formula, so anvilKg runs a line through those two). DRAFTBOOST is in Zwift's reported draft already; the
 * burrito (UNDRAFTABLE), ghost (NINJA) and XP act on others or on nothing. Not listed (coffee stop, a teleport, a new
 * power-up) = unknown: the watch restarts, as before.
 */
export const POWER_UPS = {
    AERO: {cdaX: 0.75},
    LIGHTNESS: {bodyX: 0.9},
    STEAMROLLER: {roadCrr: true},
    ANVIL: {anvil: true, minDescent: 0.015},
    DRAFTBOOST: {}, UNDRAFTABLE: {}, NINJA: {}, BONUS_XP: {}, BONUS_XP_LIGHT: {},
};
export const ANVIL_POINTS = [[50, 40], [100, 22.6]];   // body kg -> anvil kg (ZI's tests)
export const ANVIL_S = 15;
export const AERO_S = 15;

/* The anvil's added weight for a rider of bodyKg: the line through ANVIL_POINTS, never below 0. */
export function anvilKg(bodyKg) {
    const [[w0, a0], [w1, a1]] = ANVIL_POINTS;
    return Math.max(0, a0 + (a1 - a0) * (bodyKg - w0) / (w1 - w0));
}

/*
 * The van (DRAFTBOOST): 40 s; Zwift's reported draft doubled, capped at 1.10 × your normal cap (a hard cap: 12,873
 * boosted seconds piled at 1.08–1.10 of each rider's own cap, 4 above; ×1.7–1.9 far back; nothing with no draft:
 * research/2026-11-16/van-again.mjs). Inside the box its extra gets through (box.mjs BOX_WHEEL_TOP; +5.8 points shown,
 * +5.4 got: research/2026-11-19/van-box.mjs).
 */
export const VAN_S = 40;
export const VAN_X = 2;
export const VAN_CAP_X = 1.1;
export const vanShare = (q, cap) => (q > 0 ? Math.min(VAN_X * q, VAN_CAP_X * cap) : 0);
