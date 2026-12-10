/*
 * The Zwift model — Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * One model of Zwift's physics and rules for every product (docs/PLAN.md §35). Import from here, or from a file in this
 * folder. MODEL_VERSION moves with every change to a number; CHANGES.md says what moved and by how much.
 */
export const MODEL_VERSION = '1.5.0';

export * from './constants.mjs';
export * from './rider.mjs';
export * from './physics.mjs';
export * from './draft.mjs';
export * from './box.mjs';
export * from './powerups.mjs';
export * from './supertuck.mjs';
export * from './surfaces.mjs';
export * from './escalators.mjs';
