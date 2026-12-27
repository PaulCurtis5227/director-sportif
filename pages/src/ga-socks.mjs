/*
 * Director Sportif — a Sauce for Zwift mod.
 * Copyright (C) 2026 Paul Curtis
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * Aero socks from the Garage Attendant (the user, 2026-12-25: "We need to tell the DS when we are wearing the aero
 * socks"). The Garage Attendant publishes the clothing you wear (Sauce setting gaClothes, wearing.SOCKS: the name read
 * off Zwift's garage). Two lightning socks look alike: Lightning Socks (Factory Tour Challenge part 1) are for show,
 * Aero Lightning Socks (part 2, replacing them) cut CdA (zwiftinsider.com/lightning-socks: ~12 s an hour faster on the
 * flat; the model's AERO_SOCKS_FACTOR). The name tells them apart.
 *
 *   aeroSocksOf(gaClothes) -> true (Aero Lightning Socks on) | false (other socks, or none) | null (not read)
 *   aeroSocksNow(gaClothes, checkbox) -> the Garage Attendant's answer when it has one, else your You tab checkbox
 */
export const AERO_SOCKS_RE = /\baero\s*lightning\b/i;

export function aeroSocksOf(gaClothes) {
    const w = gaClothes && typeof gaClothes === 'object' ? gaClothes.wearing : null;
    if (!w || typeof w !== 'object' || !Object.prototype.hasOwnProperty.call(w, 'SOCKS')) return null;
    const s = w.SOCKS;
    if (s === '') return false;                  // none
    if (typeof s !== 'string') return null;      // not read
    return AERO_SOCKS_RE.test(s);
}

export function aeroSocksNow(gaClothes, checkbox) {
    const ga = aeroSocksOf(gaClothes);
    return ga == null ? !!checkbox : ga;
}
