/**
 * Character maths: bonuses, derived attributes, corruption, advancement (rulebook pp. 38–40, 187–188, 191).
 * Pure functions.
 */

export const CHARACTERISTICS = Object.freeze(["ws", "bs", "s", "t", "i", "ag", "dex", "int", "wp", "fel"]);

/** Characteristic Bonus = tens digit (p38). */
export function bonus(value) {
  return Math.max(0, Math.floor(value / 10));
}

/** Wounds = SB + WPB + 2×TB, Hardy adds TB once more (p40). */
export function maxWounds({ sb, tb, wpb, hardy = false }) {
  return sb + wpb + 2 * tb + (hardy ? tb : 0);
}

/** Maximum Encumbrance = SB + TB; Sturdy doubles SB (p40). */
export function maxEncumbrance({ sb, tb, sturdy = false }) {
  return (sturdy ? 2 * sb : sb) + tb;
}

/** Advancement XP Costs (p191): cost of the n-th +5 Advance (index 0 = first Advance). */
export const XP_COSTS = Object.freeze({
  characteristic: Object.freeze([125, 175, 250, 350, 500, 700, 950, 1300, 1800, 2550, 3600, 5025, 6950, 9000, 11250]),
  skill: Object.freeze([50, 75, 100, 150, 250, 400, 600, 850, 1200, 1700, 2500, 3500, 4750, 6500, 8500])
});
export const TALENT_XP_COST = 100;

/** XP for the next Advance when `current` Advances are already owned; null beyond the table. */
export function nextAdvanceCost(type, current) {
  return XP_COSTS[type][current] ?? null;
}

/** XP to go from `from` to `to` Advances. */
export function advanceCost(type, from, to) {
  let total = 0;
  for (let n = from; n < to; n++) {
    const c = XP_COSTS[type][n];
    if (c === undefined) return null;
    total += c;
  }
  return total;
}

/**
 * Corruption Test result (p187–188).
 * @param {"minor"|"moderate"|"major"} strength
 * @param {{sl:number, success:boolean}} test
 * @returns {number} Corruption Points gained
 */
export function corruptionGained(strength, test) {
  if (!test.success) return { minor: 1, moderate: 2, major: 3 }[strength];
  if (strength === "minor") return 0;
  if (strength === "moderate") return test.sl === 0 ? 1 : 0;
  if (test.sl === 0) return 2;
  return test.sl >= 4 ? 0 : 1;
}

/** More Corruption Points than WPB + TB forces an Endurance Test (p188). */
export function corruptionThreshold({ wpb, tb }) {
  return wpb + tb;
}

/** Starting wealth by Status (p39), as a Roll formula and coin. */
export function startingWealth(tier, standing) {
  if (tier === "brass") return { formula: `${2 * standing}d10 + 20`, coin: "d" };
  if (tier === "silver") return { formula: `${standing}d10 + 10`, coin: "ss" };
  return { formula: `${2 + standing}`, coin: "gc" };
}

/** 1 GC = 20 SS = 240 d (p25). */
export function toPennies({ gc = 0, ss = 0, d = 0 } = {}) {
  return gc * 240 + ss * 12 + d;
}
