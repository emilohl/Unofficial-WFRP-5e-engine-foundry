import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DIFFICULTIES, reverseDigits, isDouble, applyAdvantage, evaluateTest, resolveOpposed, formatSL, conditionPenalty
} from "../src/module/rules/test.mjs";
import { hitLocation, resolveDamage, weaponDamage, sprintYards, locationFor, compareInitiative } from "../src/module/rules/combat.mjs";
import { resolveCasting, resolvePrayer, magicMissileDamage, unitsDie } from "../src/module/rules/magic.mjs";
import {
  bonus, maxWounds, maxEncumbrance, nextAdvanceCost, advanceCost, corruptionGained, startingWealth, toPennies
} from "../src/module/rules/character.mjs";

test("SL diagram p130: 48 vs 20 → +2, 48 vs 70 → −3", () => {
  assert.equal(evaluateTest({ target: 48, roll: 20 }).sl, 2);
  const f = evaluateTest({ target: 48, roll: 70 });
  assert.equal(f.sl, -3);
  assert.equal(f.success, false);
});

test("Example p132: Stealth 39, roll 41, Average → +1 success", () => {
  const r = evaluateTest({ target: 39, roll: 41, slModifier: DIFFICULTIES.average });
  assert.equal(r.baseSL, -1);
  assert.equal(r.sl, 1);
  assert.equal(r.success, true);
});

test("Example p132: roll 66 failed double → fumble, Astounding Failure", () => {
  const r = evaluateTest({ target: 39, roll: 66, slModifier: DIFFICULTIES.average });
  assert.equal(r.fumble, true);
  assert.equal(r.sl, -5);
  assert.equal(r.outcome, "astoundingFailure");
});

test("Example p132: Athletics 30, roll 11, Difficult → critical, at least +5", () => {
  const r = evaluateTest({ target: 30, roll: 11, slModifier: DIFFICULTIES.difficult });
  assert.equal(r.critical, true);
  assert.equal(r.sl, 5);
});

test("Example p132: Advantage turns 72 into 27 (Stealth 46 → success)", () => {
  const a = applyAdvantage(72, 1, 0);
  assert.equal(a.roll, 27);
  assert.equal(a.reversed, true);
  assert.equal(a.slModifier, 0);
  assert.equal(evaluateTest({ target: 46, roll: a.roll }).success, true);
});

test("Disadvantage p132: 18 becomes 81", () => {
  assert.equal(applyAdvantage(18, 0, 1).roll, 81);
  assert.equal(applyAdvantage(81, 0, 1).roll, 81);
});

test("Advantage keeps the better roll and extra sources give SL", () => {
  assert.equal(applyAdvantage(17, 1, 0).roll, 17);
  assert.deepEqual(applyAdvantage(40, 3, 0).slModifier, 2);
  assert.deepEqual(applyAdvantage(40, 0, 3).slModifier, -2);
  const cancel = applyAdvantage(91, 2, 2);
  assert.equal(cancel.roll, 91);
  assert.equal(cancel.slModifier, 0);
});

test("Example p132: Strength 53, 61 with Advantage → 16, +4 SL", () => {
  const a = applyAdvantage(61, 1, 0);
  assert.equal(a.roll, 16);
  assert.equal(evaluateTest({ target: 53, roll: a.roll }).sl, 4);
});

// By the p130 rule, Athletics 34 with a roll of 21 is 3 − 2 = +1 base SL, not −1 (p162 example).
// A −1 base (+2 Average → +1) is checked with a roll of 41.
test("Example p162: Athletics 34, base −1 SL, Average → +1", () => {
  assert.equal(evaluateTest({ target: 34, roll: 41, slModifier: 2 }).sl, 1);
  assert.equal(evaluateTest({ target: 34, roll: 21, slModifier: 2 }).sl, 3);
});

test("Opposed p132: A +3 vs B +2 → A by +1; A −2 vs B −4 → A by +2", () => {
  assert.deepEqual(resolveOpposed({ sl: 3, success: true }, { sl: 2, success: true }), { winner: "initiator", sl: 1 });
  assert.deepEqual(resolveOpposed({ sl: -2, success: false }, { sl: -4, success: false }), { winner: "initiator", sl: 2 });
  assert.deepEqual(resolveOpposed({ sl: -1, success: false }, { sl: -4, success: false }), { winner: "initiator", sl: 3 });
});

test("Opposed p131: any tie in SL goes to the initiator (+0 vs −0 included)", () => {
  assert.equal(resolveOpposed({ sl: 2, success: true }, { sl: 2, success: true }).winner, "initiator");
  assert.equal(resolveOpposed({ sl: 0, success: false }, { sl: 0, success: true }).winner, "initiator");
});

test("Marginal results with modifiers (p130 sidebar)", () => {
  const ms = evaluateTest({ target: 45, roll: 32, slModifier: -1 }); // +1 −1 = 0, rolled under
  assert.equal(ms.sl, 0);
  assert.equal(ms.success, true);
  assert.equal(formatSL(ms.sl, ms.success), "+0");
  const mf = evaluateTest({ target: 30, roll: 52, slModifier: 2 }); // −2 +2 = 0, rolled over
  assert.equal(mf.success, false);
  assert.equal(formatSL(mf.sl, mf.success), "−0");
});

test("Automatic success 01–05 and failure 96–00 (p130)", () => {
  const s = evaluateTest({ target: 10, roll: 4, slModifier: -3 });
  assert.equal(s.success, true);
  assert.equal(s.sl, 0);
  const f = evaluateTest({ target: 120, roll: 97 });
  assert.equal(f.success, false);
  assert.equal(f.sl, 0);
  const f100 = evaluateTest({ target: 120, roll: 100 });
  assert.equal(f100.fumble, true);
  assert.equal(f100.sl, -5);
});

test("Doubles and digit reversal edge cases", () => {
  assert.equal(isDouble(100), true);
  assert.equal(isDouble(55), true);
  assert.equal(isDouble(5), false);
  assert.equal(isDouble(10), false);
  assert.equal(reverseDigits(7), 70);
  assert.equal(reverseDigits(10), 1);
  assert.equal(reverseDigits(100), 100);
  assert.equal(reverseDigits(23), 32);
});

test("Combat mode: doubles do not change SL", () => {
  const r = evaluateTest({ target: 55, roll: 33, mode: "combat" });
  assert.equal(r.critical, true);
  assert.equal(r.sl, 2);
  const fumble = evaluateTest({ target: 40, roll: 66, mode: "combat" });
  assert.equal(fumble.fumble, true);
  assert.equal(fumble.sl, -2);
});

test("Hit location p164: 23 → 32 → right arm", () => {
  assert.equal(hitLocation(23), "rArm");
  assert.equal(hitLocation(100), "rLeg");
  assert.equal(hitLocation(10), "head");
  assert.equal(locationFor(45), "body");
});

test("Damage p164: weapon +SB+4 with SB 3 and +1 SL → 8; minus TB 3 and AP 1 → 4 wounds", () => {
  const dmg = weaponDamage({ addSB: true, value: 4 }, 3) + 1;
  assert.equal(dmg, 8);
  const r = resolveDamage({ damage: dmg, tb: 3, ap: 1, wounds: 11 });
  assert.equal(r.woundsLost, 4);
  assert.equal(r.remaining, 7);
  assert.equal(r.critical, false);
});

test("Damage minimum 1, Undamaging doubles AP and has no minimum", () => {
  assert.equal(resolveDamage({ damage: 3, tb: 3, ap: 2, wounds: 10 }).woundsLost, 1);
  assert.equal(resolveDamage({ damage: 3, tb: 3, ap: 2, wounds: 10, undamaging: true }).woundsLost, 0);
  assert.equal(resolveDamage({ damage: 9, tb: 3, ap: 2, wounds: 10, undamaging: true }).woundsLost, 2);
});

test("Critical Wound from excess damage p171: +10 per Wound beyond 0", () => {
  const r = resolveDamage({ damage: 12, tb: 3, ap: 0, wounds: 5 });
  assert.equal(r.woundsLost, 9);
  assert.equal(r.remaining, 0);
  assert.equal(r.critical, true);
  assert.equal(r.critModifier, 40);
  const exact = resolveDamage({ damage: 8, tb: 3, ap: 0, wounds: 5 });
  assert.equal(exact.critical, false);
  assert.equal(exact.remaining, 0);
});

test("Sprint p163: Move 4, −2 SL → 14 yards", () => {
  assert.equal(sprintYards(4, -2), 14);
});

test("Wounds p40: S34 WP27 T38 → 11; Hardy adds TB", () => {
  const sb = bonus(34), wpb = bonus(27), tb = bonus(38);
  assert.equal(maxWounds({ sb, tb, wpb }), 11);
  assert.equal(maxWounds({ sb, tb, wpb, hardy: true }), 14);
});

test("Bonus p38: S 39 → 3, WP 51 → 5; Max Enc with Sturdy", () => {
  assert.equal(bonus(39), 3);
  assert.equal(bonus(51), 5);
  assert.equal(maxEncumbrance({ sb: 3, tb: 4 }), 7);
  assert.equal(maxEncumbrance({ sb: 3, tb: 4, sturdy: true }), 10);
});

test("XP p191: Agility 125 then 175; +30 costs 2,100; skills 50 then 75", () => {
  assert.equal(nextAdvanceCost("characteristic", 0), 125);
  assert.equal(nextAdvanceCost("characteristic", 1), 175);
  assert.equal(advanceCost("characteristic", 0, 6), 2100);
  assert.equal(nextAdvanceCost("skill", 0), 50);
  assert.equal(nextAdvanceCost("skill", 1), 75);
  assert.equal(advanceCost("skill", 0, 15), 31125);
  assert.equal(nextAdvanceCost("skill", 15), null);
});

test("Corruption p187–188", () => {
  const fail = { sl: -1, success: false };
  assert.equal(corruptionGained("minor", fail), 1);
  assert.equal(corruptionGained("moderate", fail), 2);
  assert.equal(corruptionGained("moderate", { sl: 0, success: true }), 1);
  assert.equal(corruptionGained("moderate", { sl: 1, success: true }), 0);
  assert.equal(corruptionGained("major", fail), 3);
  assert.equal(corruptionGained("major", { sl: 0, success: true }), 2);
  assert.equal(corruptionGained("major", { sl: 3, success: true }), 1);
  assert.equal(corruptionGained("major", { sl: 4, success: true }), 0);
});

test("Conditions p184: 2 Fatigued + 1 Stunned → −2, not −3", () => {
  assert.equal(conditionPenalty({ fatigued: 2, stunned: 1 }), -2);
  assert.equal(conditionPenalty({}), 0);
});

test("Casting p235: SL vs CN, channelling, overcast limited to IB+WPB", () => {
  const t = evaluateTest({ target: 50, roll: 21 }); // +3
  const r = resolveCasting({ test: t, cn: 2, ib: 3, wpb: 4 });
  assert.equal(r.cast, true);
  assert.equal(r.overcast, 1);
  const pooled = resolveCasting({ test: t, cn: 8, channelled: 9, ib: 3, wpb: 1 });
  assert.equal(pooled.total, 12);
  assert.equal(pooled.overcast, 4);
  const short = resolveCasting({ test: t, cn: 5, ib: 3, wpb: 4 });
  assert.equal(short.cast, false);
});

test("Casting p235: fumble fails and miscasts (petty too); petty crits do not miscast", () => {
  const fumble = evaluateTest({ target: 40, roll: 77 });
  const r = resolveCasting({ test: fumble, cn: 0, channelled: 10, ib: 3, wpb: 3 });
  assert.equal(r.cast, false);
  assert.equal(r.minorMiscast, true);
  assert.equal(resolveCasting({ test: fumble, cn: 0, ib: 3, wpb: 3, petty: true }).minorMiscast, true);
  const crit = evaluateTest({ target: 40, roll: 22 });
  const pettyCrit = resolveCasting({ test: crit, cn: 0, ib: 3, wpb: 3, petty: true });
  assert.equal(pettyCrit.minorMiscast, false);
  assert.equal(pettyCrit.criticalCasting, false);
});

test("Critical Casting p235: Total Power casts and adds the tens digit for Overcasting", () => {
  const crit = evaluateTest({ target: 40, roll: 22 }); // crit → +5 SL
  const r = resolveCasting({ test: crit, cn: 9, ib: 3, wpb: 3, roll: 22 });
  assert.equal(r.criticalCasting, true);
  assert.equal(r.cast, false); // without Total Power, 5 SL < CN 9
  assert.equal(r.minorMiscast, true);
  assert.equal(r.totalPowerOvercast, 0); // 5 + 2 − 9 < 0
  const r2 = resolveCasting({ test: crit, cn: 4, ib: 3, wpb: 3, roll: 22 });
  assert.equal(r2.cast, true);
  assert.equal(r2.overcast, 1);
  assert.equal(r2.totalPowerOvercast, 3); // 5 + 2 − 4
});

test("Magic missile damage p235", () => {
  assert.equal(magicMissileDamage(0, 4), 4);
});

test("Prayers p218: units die ≤ Sin → Wrath even on success; 0 reads as 10", () => {
  const ok = evaluateTest({ target: 60, roll: 32 });
  assert.equal(resolvePrayer({ roll: 32, test: ok, sin: 2 }).wrath, true);
  assert.equal(resolvePrayer({ roll: 32, test: ok, sin: 1 }).wrath, false);
  assert.equal(unitsDie(40), 10);
  assert.equal(resolvePrayer({ roll: 40, test: ok, sin: 0 }).wrath, false);
  const w = resolvePrayer({ roll: 32, test: ok, sin: 3 });
  assert.equal(w.wrathModifier, 30);
  assert.equal(w.sinAfterWrath, 2);
  assert.equal(resolvePrayer({ roll: 13, test: evaluateTest({ target: 60, roll: 13 }), blessing: true }).blessingBenefits, 2);
});

test("Starting wealth p39 and coin conversion", () => {
  assert.equal(startingWealth("brass", 3).formula, "6d10 + 20");
  assert.equal(startingWealth("silver", 3).formula, "3d10 + 10");
  assert.equal(startingWealth("gold", 3).formula, "5");
  assert.equal(toPennies({ gc: 1 }), 240);
  assert.equal(toPennies({ ss: 1 }), 12);
});

test("Initiative p161: 10 first; I 38 beats I 35 on a tie at 8", () => {
  const order = [
    { name: "C", initiative: 8, i: 35 },
    { name: "B", initiative: 8, i: 38 },
    { name: "A", initiative: 10, i: 43 },
    { name: "Unrolled", initiative: null, i: 60 }
  ].sort(compareInitiative).map((c) => c.name);
  assert.deepEqual(order, ["A", "B", "C", "Unrolled"]);
});
