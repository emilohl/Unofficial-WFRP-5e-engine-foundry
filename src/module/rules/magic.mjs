/**
 * Spellcasting (rulebook pp. 235–237) and Prayers (pp. 217–220). Pure functions.
 */

/**
 * Resolve a Casting Test after the dice are evaluated.
 * Channelled SL is added to the Casting Test's SL but cannot prevent a fumble (p235–236).
 * @param {object} p
 * @param {{sl:number, success:boolean, rolledUnder:boolean, autoSuccess:boolean, critical:boolean, fumble:boolean}} p.test
 *        evaluated test WITHOUT the channelled pool. A fumble always fails the casting.
 * @param {number} p.cn         Casting Number
 * @param {number} [p.channelled] SL in the channelling pool
 * @param {number} p.ib         Intelligence Bonus
 * @param {number} p.wpb        Willpower Bonus
 * @param {boolean} [p.petty]   Petty Spells: no Critical Casting / Overcasting
 * @param {boolean} [p.memorised] unmemorised (grimoire) spells cannot be Overcast
 * @param {number} [p.roll]       final Casting Test roll (its tens digit feeds Total Power)
 */
export function resolveCasting({ test, cn, channelled = 0, ib, wpb, petty = false, memorised = true, roll = null }) {
  const total = test.sl + channelled;
  // A final SL of 0 is a Marginal Success only if the dice were under the target (p130).
  const succeeded = !test.fumble && (total > 0 || (total === 0 && (test.rolledUnder || test.autoSuccess)));
  const cast = succeeded && total >= cn;
  const limit = ib + wpb;
  const canOvercast = !petty && memorised;
  const overcast = cast && canOvercast ? Math.max(0, Math.min(total - cn, limit)) : 0;
  // Critical Casting (p235): the caster picks Critical Damage, Unstoppable Force, or Total Power —
  // "The Spell is cast", adding the Casting Test's tens digit to SL for Overcasting.
  const criticalCasting = !petty && test.critical;
  const tensDigit = roll == null ? 0 : Math.floor((roll % 100) / 10);
  const totalPowerOvercast = criticalCasting && canOvercast ? Math.max(0, Math.min(total + tensDigit - cn, limit)) : 0;
  return {
    total,
    cast,
    overcast,
    overcastLimit: limit,
    criticalCasting,
    totalPowerOvercast,
    // Petty Spells skip the Miscast only on a Critical; a fumble always rolls the Minor Miscast Table.
    minorMiscast: test.fumble || criticalCasting,
    fumble: test.fumble
  };
}

/** Armour Repels the Winds (p237): −1 SL per AP on the most armoured location. */
export function armourCastingPenalty(maxLocationAP) {
  return -Math.max(0, maxLocationAP);
}

/** Magic missile damage (p235): spell Damage + WPB (+ Overcast damage). */
export function magicMissileDamage(spellDamage, wpb, overcastDamage = 0) {
  return spellDamage + wpb + overcastDamage;
}

/** Units die of a d100 result, reading 0 as 10 (a d10 shows 0 for ten). */
export function unitsDie(roll) {
  return roll % 10 === 0 ? 10 : roll % 10;
}

/**
 * Pray Test consequences (p217–218).
 * Wrath of the Gods on a fumble, or when the units die ≤ current Sin Points (even on success).
 * The Wrath roll gets +10 per Sin Point; afterwards Sin drops by 1.
 */
export function resolvePrayer({ roll, test, sin = 0, blessing = false }) {
  const sinWrath = sin > 0 && unitsDie(roll) <= sin;
  const wrath = test.fumble || sinWrath;
  return {
    manifests: test.success,
    wrath,
    wrathModifier: 10 * sin,
    sinAfterWrath: wrath ? Math.max(0, sin - 1) : sin,
    blessingBenefits: blessing && test.success ? Math.max(0, Math.floor(test.sl / 2)) : 0
  };
}
