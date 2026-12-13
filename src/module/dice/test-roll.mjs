/**
 * The Test pipeline: dialog → d100 → Advantage → SL → chat card.
 * Specialised flows (attacks, casting, prayers) call rollTest({post:false}), add notes/buttons, then postTestCard().
 */
import { SYSTEM_ID } from "../config.mjs";
import { applyAdvantage, evaluateTest, formatSL, DIFFICULTIES } from "../rules/test.mjs";

const { renderTemplate } = foundry.applications.handlebars;

/**
 * @param {Actor} actor
 * @param {object} o
 * @param {number} o.target                Skill or Characteristic value (ignored if o.choices is given)
 * @param {string} o.label                 Card title
 * @param {string} [o.kind]                characteristic | skill | attack | defence | cast | channel | pray | other
 * @param {"standard"|"combat"} [o.mode]
 * @param {string} [o.difficulty]          key of DIFFICULTIES
 * @param {number} [o.slModifier]          extra SL (character modifiers)
 * @param {number} [o.advantage]
 * @param {number} [o.disadvantage]
 * @param {string[]} [o.notes]             shown in the dialog and on the card
 * @param {{id:string,label:string,target:number,melee?:boolean}[]} [o.choices]  pick which Skill to test
 * @param {boolean} [o.skipDialog]
 * @param {boolean} [o.post]               false → return data without posting
 * @param {object} [o.flags]               extra data stored with the card
 */
export async function rollTest(actor, o) {
  const opts = {
    kind: "other", mode: "standard", difficulty: "challenging", slModifier: 0, advantage: 0, disadvantage: 0,
    notes: [], post: true, flags: {}, ...o
  };
  const penalty = actor.system.conditionPenalty ?? 0;
  let input = {
    difficulty: opts.difficulty, slModifier: opts.slModifier, advantage: opts.advantage,
    disadvantage: opts.disadvantage, fortune: false, conditions: opts.conditions ?? penalty !== 0, choice: opts.choice ?? opts.choices?.[0]?.id
  };
  if (!opts.skipDialog) {
    input = await testDialog(actor, opts, input, penalty);
    if (!input) return null;
  }

  let target = opts.target;
  let label = opts.label;
  let mode = opts.mode;
  let advantage = Number(input.advantage) || 0;
  const notes = [...opts.notes];
  if (opts.choices?.length) {
    const choice = opts.choices.find((c) => c.id === input.choice) ?? opts.choices[0];
    target = choice.target;
    label = `${opts.label}: ${choice.label}`;
    opts.flags.choice = choice;
    if (choice.mode) mode = choice.mode;
    if (choice.melee && actor.system.momentum) {
      advantage += 1;
      notes.push(game.i18n.localize("WFRP5E.Note.MomentumAdvantage"));
    }
  }
  if (input.fortune) {
    if (await actor.spendFortune()) {
      advantage += 1;
      notes.push(game.i18n.localize("WFRP5E.Note.FortuneAdvantage"));
    }
  }

  const difficultySL = DIFFICULTIES[input.difficulty] ?? 0;
  const conditionSL = input.conditions ? penalty : 0;
  const roll = await new Roll("1d100").evaluate();
  const adv = applyAdvantage(roll.total, advantage, Number(input.disadvantage) || 0);
  const slModifier = difficultySL + (Number(input.slModifier) || 0) + conditionSL + adv.slModifier;
  const test = evaluateTest({ target, roll: adv.roll, slModifier, mode });

  const data = {
    actorUuid: actor.uuid, actorName: actor.name, kind: opts.kind, mode, label, target,
    roll: roll.total, final: adv.roll, reversed: adv.reversed,
    difficulty: input.difficulty, difficultySL, slModifierInput: Number(input.slModifier) || 0, conditionSL,
    advantage, disadvantage: Number(input.disadvantage) || 0, extraAdvantageSL: adv.slModifier,
    slModifier, test, notes, buttons: [],
    // Kept so a Fortune reroll can repeat the Test with identical settings.
    replay: {
      target: opts.target, label: opts.label, kind: opts.kind, mode: opts.mode, difficulty: input.difficulty,
      slModifier: Number(input.slModifier) || 0, advantage: Number(input.advantage) || 0,
      disadvantage: Number(input.disadvantage) || 0, conditions: input.conditions, choice: input.choice
    },
    ...opts.flags
  };
  const result = { roll, test, data, actor };
  if (opts.post) result.message = await postTestCard(actor, roll, data);
  return result;
}

/** Render the generic test card and post it with the d100 roll attached (applies the user's chat mode). */
export async function postTestCard(actor, roll, data) {
  const t = data.test;
  const ctx = {
    ...data,
    slText: formatSL(t.sl, t.success),
    outcomeLabel: game.i18n.localize(`WFRP5E.Outcome.${t.outcome}`),
    difficultyLabel: game.i18n.localize(`WFRP5E.Difficulty.${data.difficulty}`),
    modifierParts: modifierParts(data)
  };
  const content = await renderTemplate(`systems/${SYSTEM_ID}/templates/chat/test-card.hbs`, ctx);
  return roll.toMessage({
    speaker: ChatMessage.getSpeaker({ actor }),
    flavor: data.label,
    content,
    flags: { [SYSTEM_ID]: { test: data } }
  });
}

function modifierParts(d) {
  const parts = [];
  const fmt = (n) => (n > 0 ? `+${n}` : `${n}`);
  if (d.difficultySL) parts.push(`${game.i18n.localize(`WFRP5E.Difficulty.${d.difficulty}`)} ${fmt(d.difficultySL)}`);
  if (d.slModifierInput) parts.push(`${game.i18n.localize("WFRP5E.Dialog.SLModifier")} ${fmt(d.slModifierInput)}`);
  if (d.conditionSL) parts.push(`${game.i18n.localize("WFRP5E.Dialog.Conditions")} ${fmt(d.conditionSL)}`);
  if (d.extraAdvantageSL) parts.push(`${game.i18n.localize("WFRP5E.Dialog.ExtraAdvantage")} ${fmt(d.extraAdvantageSL)}`);
  return parts;
}

async function testDialog(actor, opts, input, penalty) {
  const difficulties = Object.entries(CONFIG.WFRP5E.difficulties).map(([key, d]) => ({
    key, label: `${game.i18n.localize(d.label)} (${d.sl > 0 ? "+" : ""}${d.sl} SL)`, selected: key === input.difficulty
  }));
  const content = await renderTemplate(`systems/${SYSTEM_ID}/templates/dialog/test-dialog.hbs`, {
    ...input, difficulties, penalty, notes: opts.notes, choices: opts.choices,
    hasFortune: (actor.system.fortune?.value ?? 0) > 0, fortune: actor.system.fortune?.value ?? 0,
    target: opts.target, momentum: actor.system.momentum
  });
  return foundry.applications.api.DialogV2.prompt({
    window: { title: opts.label },
    classes: ["wfrp5e", "wfrp5e-dialog"],
    content,
    ok: {
      label: game.i18n.localize("WFRP5E.Dialog.Roll"),
      icon: "fa-solid fa-dice-d10",
      callback: (event, button) => new foundry.applications.ux.FormDataExtended(button.form).object
    },
    rejectClose: false
  });
}
