/**
 * Combat maths for WFRP 5e (rulebook pp. 161–172). Pure functions.
 */
import { reverseDigits } from "./test.mjs";

/** Hit Locations table (p164). Keys match actor armour/critical locations. */
export const HIT_LOCATIONS = Object.freeze([
  { min: 1, max: 9, key: "head" },
  { min: 10, max: 24, key: "lArm" },
  { min: 25, max: 44, key: "rArm" },
  { min: 45, max: 79, key: "body" },
  { min: 80, max: 89, key: "lLeg" },
  { min: 90, max: 100, key: "rLeg" }
]);

/** Critical Wound table id for each Hit Location (pp. 173–176). */
export const CRIT_TABLE_FOR_LOCATION = Object.freeze({
  head: "critHead",
  lArm: "critArm",
  rArm: "critArm",
  body: "critBody",
  lLeg: "critLeg",
  rLeg: "critLeg"
});

/** Location for a d100 value (no reversal). */
export function locationFor(value) {
  return HIT_LOCATIONS.find((l) => value >= l.min && value <= l.max).key;
}

/** Hit Location of a successful attack: reverse the final hit roll (p164). */
export function hitLocation(hitRoll) {
  return locationFor(reverseDigits(hitRoll));
}

/** Weapon Damage: "+SB + 4" style. */
export function weaponDamage({ addSB, value }, sb) {
  return (addSB ? sb : 0) + (value ?? 0);
}

/**
 * Damage → Wounds lost (p164, p167, p171).
 * @param {object} p
 * @param {number} p.damage         Weapon Damage + SL (+ any extra)
 * @param {number} p.tb             target's Toughness Bonus
 * @param {number} p.ap             Armour Points at the struck location
 * @param {number} p.wounds         target's current Wounds
 * @param {boolean} [p.undamaging]  Undamaging attack: AP doubled, no minimum of 1
 * @param {boolean} [p.ignoreTB]
 * @param {boolean} [p.ignoreAP]
 * @param {boolean} [p.minimumOne]  false for effects that are not attacks
 * @returns {{woundsLost:number, remaining:number, critical:boolean, critModifier:number, reduction:number}}
 */
export function resolveDamage({ damage, tb, ap, wounds, undamaging = false, ignoreTB = false, ignoreAP = false, minimumOne = true }) {
  const armour = ignoreAP ? 0 : undamaging ? ap * 2 : ap;
  const reduction = (ignoreTB ? 0 : tb) + armour;
  let lost = damage - reduction;
  if (minimumOne && !undamaging && damage > 0) lost = Math.max(1, lost);
  lost = Math.max(0, lost);

  if (lost > wounds) {
    const excess = lost - wounds;
    return { woundsLost: lost, remaining: 0, critical: true, critModifier: 10 * excess, reduction };
  }
  return { woundsLost: lost, remaining: wounds - lost, critical: false, critModifier: 0, reduction };
}

/** Combat Initiative (p161): d10 + Initiative Bonus. */
export const INITIATIVE_FORMULA = "1d10 + @characteristics.i.bonus";

/**
 * Turn order (p161): higher Combat Initiative first; on a tie the higher Initiative characteristic acts
 * first. (A remaining tie is an Opposed Initiative Test at the table; the tracker falls back to name.)
 * Unrolled combatants go last. Returns a negative number if `a` acts before `b`.
 */
export function compareInitiative(a, b) {
  const ia = Number.isFinite(a.initiative) ? a.initiative : -Infinity;
  const ib = Number.isFinite(b.initiative) ? b.initiative : -Infinity;
  if (ia !== ib) return ib - ia;
  if ((a.i ?? 0) !== (b.i ?? 0)) return (b.i ?? 0) - (a.i ?? 0);
  return (a.name ?? "").localeCompare(b.name ?? "");
}

/** Movement Table (p163): Walk = M×2 yards, Run = M×4 yards. */
export function movementYards(m) {
  return { walk: m * 2, run: m * 4 };
}

/** Sprint (p163): Run + SL yards, in addition to the Move. */
export function sprintYards(m, sl) {
  return Math.max(0, m * 4 + sl);
}

/** Falling (p169): 3 Damage per yard, reduced by TB only. */
export function fallingDamage(yards) {
  return 3 * yards;
}

/** Ranged attack modifiers that can be computed from range band (p166). */
export const RANGE_BANDS = Object.freeze({
  pointBlank: 2,
  short: 1,
  normal: 0,
  long: -1,
  extreme: -2
});
