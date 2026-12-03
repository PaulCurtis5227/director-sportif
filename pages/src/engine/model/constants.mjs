/*
 * The Zwift model — Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * One model of Zwift's physics and rules for every product (docs/PLAN.md §35): the Data Tap, the Director Sportif,
 * caffecter's server and its pages. Every number about Zwift lives in this folder, once, with where it came from.
 * Plain ES modules, no Sauce, no DOM, no Node-only imports, and imports only from this folder.
 */

export const G = 9.80665;               // m/s²
export const RHO = 1.225;               // air density, kg/m³ (sea-level standard; Zwift shows no altitude effect within
                                        // a world: docs/FINDINGS.md 2026-11-21)
export const BIKE_KG = 5;               // frame + wheels when the bike is unknown: 3-parameter fits of 43 riders on the front
                                        // of a group ride, fitted mass − profile weight = +5.0 kg (median, 2026-09-27)
export const ROAD_CRR = 0.0042;         // a road tyre on pavement when the bike is unknown: Zwift Insider's fixed-power speed
                                        // tests, flat at 150 + 300 W, rolling force ≈ 3.5 N at 84 kg
export const FALLBACK_HEIGHT_CM = 178;  // when a profile hides height (minors have none)
export const FALLBACK_WEIGHT_KG = 75;   // when a profile hides weight
export const BIKE_LENGTH_M = 1.5;       // center to center − wheel gap
export const UNIT_PER_M = 113513;       // Zwift's roadPosition units per meter sideways
