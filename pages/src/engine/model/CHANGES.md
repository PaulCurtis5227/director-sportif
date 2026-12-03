# The Zwift model: changes

One line per change to a number: what moved, by how much, and the finding behind it.

## 1.2.0 (2026-12-02)

- The draft by place, measured (research/2026-12-02/draft-places.mjs, 910 riders): draft.mjs PLACE_SHARE (the average
  second) and PLACE_SHARE_TYPICAL (the median) for one rider ahead (2nd wheel), two (3rd), three or more (deep) and all
  places pooled, against each rider's own CdA. placeOf: 1 'one', 2 'two', 3+ 'deep' (was 'wheel23' for 1–2).
  The all-places row was scaled to the cap (0.49 near the wheel), really the deep row: now 0.46 average. 2nd wheel
  0.38–0.39 near the wheel (was 0.44 with 3rd); deep 0.48 (was 0.50). Past 5 m center to center the draft holds up more
  (deep at 6–7 m 0.40, was 0.31).

## 1.1.0 (2026-12-02)

- Road tyres on snow / ice roll as pavement: Crr 0.004, was Zwift Insider's 0.0055 (measured 2026-11-21, two descents:
  extra ~0.0003 ± 0.0004). The DS's surface meter on ice reads ~18 W less at 60 km/h; the "ice" call stays.
- The race supertuck's drag: CdA × 0.75 in race events, × 1 elsewhere (supertuck.mjs RACE_TUCK_CDA_X, tuckCdaX;
  measured 2026-10-27 and 10-16/17). Was only in caffecter's descend page.

## 1.0.0 (2026-12-02)

The model gathered into one folder from the Data Tap's and the Director Sportif's own copies. Settled where they
disagreed:

- Bike mass when the bike is unknown: 5 kg everywhere (the group-ride fit of 43 riders). The flyer check and Blocked
  used 8 kg.
- CdA when the bike is unknown: the rider model's (a road bike on stock wheels, × height^0.65 × weight^0.44). Was
  Bassett's frontal area × 0.90 in physics.mjs `cdaPrior` (0.311 at 183 cm / 75 kg either way; they part with size),
  and a fixed 0.28 for other riders in pack-cost.mjs and bend-live.mjs (now 0.306 at the 178 cm / 75 kg fallback).
- Rolling resistance when the bike is unknown: 0.0042. The director's fallbacks used 0.004.
- The box's shape along a TTT line (BOX_ALONG_TTT, 2026-11-17) is kept beside the pack's (BOX_ALONG, 2026-11-16): two
  measurements, two situations.
