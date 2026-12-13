/**
 * Core Test resolution for WFRP 5e (rulebook pp. 130–131).
 * Pure functions: no Foundry globals, so they run under node:test.
 */

/** Difficulty → SL modifier (Difficulty Table, p131). */
export const DIFFICULTIES = Object.freeze({
  veryEasy: 6,
  easy: 4,
  average: 2,
  challenging: 0,
  difficult: -1,
  hard: -2,
  veryHard: -3
});

/** Tens digit used for SL. A roll of 100 ("00") counts as 10. */
export function tens(n) {
  return Math.floor(n / 10);
}

/** Swap the two digits of a d100 result: 71→17, 7 ("07")→70, 100 ("00")→100, 10→1. */
export function reverseDigits(roll) {
  const s = String(roll % 100).padStart(2, "0");
  const r = Number(s[1] + s[0]);
  return r === 0 ? 100 : r;
}

/** Doubles: 11, 22 … 99 and 100 ("00"). */
export function isDouble(roll) {
  return roll === 100 || (roll % 11 === 0 && roll > 0 && roll < 100);
}

/**
 * Apply Advantage/Disadvantage (p130).
 * They cancel one for one. The first remaining source lets (or forces) the digits to be reversed;
 * each further source is worth ±1 SL.
 * @returns {{roll:number, original:number, reversed:boolean, net:number, slModifier:number}}
 */
export function applyAdvantage(roll, advantage = 0, disadvantage = 0) {
  const net = advantage - disadvantage;
  const alt = reverseDigits(roll);
  let final = roll;
  let slModifier = 0;
  if (net > 0) {
    final = Math.min(roll, alt);
    slModifier = net - 1;
  } else if (net < 0) {
    final = Math.max(roll, alt);
    slModifier = net + 1;
  }
  return { roll: final, original: roll, reversed: final !== roll, net, slModifier };
}

/**
 * Evaluate a Test.
 * @param {object} p
 * @param {number} p.target      Skill or Characteristic value
 * @param {number} p.roll        final d100 result (after Advantage)
 * @param {number} [p.slModifier] total SL modifier (difficulty + character + extra Advantage sources)
 * @param {"standard"|"combat"} [p.mode]  combat = Melee/Ranged attack/defence: a double does not change SL (p130, p165)
 * @returns {{sl:number, success:boolean, baseSL:number, rolledUnder:boolean, double:boolean, critical:boolean, fumble:boolean,
 *            autoSuccess:boolean, autoFailure:boolean, outcome:string}}
 */
export function evaluateTest({ target, roll, slModifier = 0, mode = "standard" }) {
  const baseSL = tens(target) - tens(roll);
  const rolledUnder = roll <= target;
  let sl = baseSL + slModifier;
  let success = sl > 0 ? true : sl < 0 ? false : rolledUnder;

  // Automatic success and failure (p130).
  const autoSuccess = roll <= 5;
  const autoFailure = roll >= 96;
  if (autoSuccess && !success) {
    success = true;
    sl = 0;
  }
  if (autoFailure && success) {
    success = false;
    sl = 0;
  }

  const double = isDouble(roll);
  const critical = double && success;
  const fumble = double && !success;
  if (mode !== "combat") {
    if (critical) sl = Math.max(sl, 5);
    if (fumble) sl = Math.min(sl, -5);
  }
  return { sl, success, baseSL, rolledUnder, double, critical, fumble, autoSuccess, autoFailure, outcome: outcomeKey(sl, success) };
}

/** Outcomes Table (p131) → i18n key suffix. */
export function outcomeKey(sl, success) {
  if (success) {
    if (sl >= 5) return "astoundingSuccess";
    if (sl >= 3) return "impressiveSuccess";
    if (sl >= 1) return "success";
    return "marginalSuccess";
  }
  if (sl <= -5) return "astoundingFailure";
  if (sl <= -3) return "impressiveFailure";
  if (sl <= -1) return "failure";
  return "marginalFailure";
}

/** "+2", "+0", "−0", "−3": SL as shown on the table, keeping the sign of a marginal result. */
export function formatSL(sl, success) {
  if (sl === 0) return success ? "+0" : "−0";
  return sl > 0 ? `+${sl}` : `−${Math.abs(sl)}`;
}

/**
 * Opposed Test (p131): higher SL wins; on equal SL (including +0 against −0) the initiator wins.
 * @param {{sl:number, success:boolean}} initiator
 * @param {{sl:number, success:boolean}} responder
 * @returns {{winner:"initiator"|"responder", sl:number}} sl = the winner's margin (≥ 0)
 */
export function resolveOpposed(initiator, responder) {
  const diff = initiator.sl - responder.sl;
  return { winner: diff >= 0 ? "initiator" : "responder", sl: Math.abs(diff) };
}

/** Effective SL penalty from Conditions (p184): same Condition stacks, different ones do not — take the worst. */
export function conditionPenalty({ fatigued = 0, stunned = 0, poisoned = 0, broken = 0 } = {}) {
  const worst = Math.max(fatigued, stunned, poisoned, broken, 0);
  return worst === 0 ? 0 : -worst;
}
