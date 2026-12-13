/**
 * Chat card buttons and the opposed-combat resolution (pp. 164–171).
 */
import { SYSTEM_ID, getPack } from "../config.mjs";
import { rollTest, postTestCard } from "../dice/test-roll.mjs";
import { resolveOpposed } from "../rules/test.mjs";
import { hitLocation, locationFor } from "../rules/combat.mjs";
import { addCritButtons, channel } from "../documents/item.mjs";
import { setMomentum, registerMomentumSocket } from "./momentum.mjs";

/* ---------------------------------------- */
/*  Hook wiring                             */
/* ---------------------------------------- */

export function registerChatHandlers() {
  Hooks.on("renderChatMessageHTML", (message, html) => {
    for (const button of html.querySelectorAll("[data-wfrp-action]")) {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        onAction(message, button.dataset.wfrpAction, JSON.parse(button.dataset.payload || "{}"))
          .catch((err) => {
            console.error(err);
            ui.notifications.error(err.message);
          });
      });
    }
  });

  registerMomentumSocket();
}

async function onAction(message, action, payload) {
  const data = message.getFlag(SYSTEM_ID, "test");
  switch (action) {
    case "reroll": return reroll(message, data);
    case "defend": return defend(message, data);
    case "noDefence": return noDefence(message, data);
    case "applyDamage":
      // A ranged hit's own damage button is void once the target has opposed it (the defence card replaces it).
      if (data?.attack && !data.defence && isResolved(message.id)) {
        return ui.notifications.warn(game.i18n.localize("WFRP5E.Warn.AlreadyResolved"));
      }
      return applyDamage(payload);
    case "critRandom": return critRandom();
    case "rollCrit": return drawTable(CONFIG.WFRP5E.critTableForLocation[payload.location], payload.modifier ?? 0);
    case "drawTable": return drawTable(payload.table, payload.modifier ?? 0);
    case "wrath": return wrath(data, payload);
    case "roundBleed": return roundLoss(payload, "bleeding");
    case "roundPoison": return roundLoss(payload, "poisoned");
    case "roundAblaze": return roundAblaze(payload);
    case "conditionTest": return conditionTest(payload);
  }
}

async function ownedActor(uuid) {
  const actor = await fromUuid(uuid);
  if (!actor) throw new Error(game.i18n.localize("WFRP5E.Warn.ActorMissing"));
  if (!actor.isOwner) throw new Error(game.i18n.format("WFRP5E.Warn.NotOwner", { name: actor.name }));
  return actor;
}

/* ---------------------------------------- */
/*  Fortune reroll (p133)                   */
/* ---------------------------------------- */

async function reroll(message, data) {
  const actor = await ownedActor(data.actorUuid);
  if (!(await actor.spendFortune())) return;
  const replay = { ...data.replay, skipDialog: true };
  switch (replay.flow) {
    case "channel": return channel(actor, replay.wind, replay);
    case "corruption": return actor.corruptionTest(replay.strength, replay.skill, replay);
    case "conditionTest": return conditionTest({ actor: actor.uuid, condition: replay.condition, skill: replay.skill }, replay);
  }
  if (data.defence) {
    const attackMessage = game.messages.get(data.defence.attackMessageId);
    return defend(attackMessage, attackMessage.getFlag(SYSTEM_ID, "test"), replay);
  }
  if (data.itemUuid) {
    const item = await fromUuid(data.itemUuid);
    return item.use(replay);
  }
  return rollTest(actor, replay);
}

/* ---------------------------------------- */
/*  Opposed combat                          */
/* ---------------------------------------- */

/** The target of an attack card rolls its defence; the result card resolves the Opposed Test. */
async function defend(attackMessage, attack, replay = null) {
  const defender = await ownedActor(attack.attack.targetUuid);
  if (!replay && isResolved(attackMessage.id)) return ui.notifications.warn(game.i18n.localize("WFRP5E.Warn.AlreadyResolved"));
  const melee = attack.attack.melee;
  const choices = [];
  for (const s of defender.items) {
    if (s.type !== "skill" || !s.system.usable) continue;
    // Melee Tests ignore the ±5 SL double rule (p130); Dodge is an ordinary Test.
    if (/^melee/i.test(s.name)) choices.push({ id: s.id, label: s.name, target: s.system.value, melee: true, mode: "combat" });
    else if (/^dodge$/i.test(s.name)) choices.unshift({ id: s.id, label: s.name, target: s.system.value, mode: "standard" });
  }
  for (const w of defender.items.filter((i) => i.type === "weapon" && i.system.skillOverride != null && i.system.kind === "melee")) {
    choices.push({ id: w.id, label: w.name, target: w.system.skillOverride, melee: true, mode: "combat" });
  }
  if (!choices.length) {
    choices.push({ id: "ag", label: game.i18n.localize("WFRP5E.Char.ag"), target: defender.system.characteristics.ag.value, mode: "standard" });
  }
  const result = await rollTest(defender, {
    label: game.i18n.format("WFRP5E.Chat.DefenceAgainst", { name: attack.actorName }), kind: "defence", mode: "combat",
    choices, post: false, ...(replay ?? {})
  });
  if (!result) return;
  const { roll, test, data } = result;
  data.defence = { attackMessageId: attackMessage.id };
  const usedMelee = !!data.choice?.melee;

  const outcome = resolveOpposed(attack.test, test);
  const attackerWins = outcome.winner === "initiator";
  data.opposed = {
    attacker: attack.actorName, attackerSL: attack.test.sl, defenderSL: test.sl, sl: outcome.sl,
    winner: attackerWins ? attack.actorName : defender.name
  };
  data.notes.push(game.i18n.format("WFRP5E.Chat.OpposedResult", {
    winner: data.opposed.winner, sl: outcome.sl, a: attack.test.sl, d: test.sl
  }));

  if (attackerWins) addHit(data, attack, outcome.sl, defender);
  // A Critical on a successful defending Melee Test inflicts a Critical Wound on the attacker (p165).
  if (usedMelee) addCritButtons(data, test, test.critical);

  if (melee) {
    const attacker = await fromUuid(attack.actorUuid);
    await setMomentum(attacker, attackerWins);
    if (usedMelee) await setMomentum(defender, !attackerWins);
    data.notes.push(game.i18n.format("WFRP5E.Chat.MomentumTo", { name: attackerWins ? attack.actorName : (usedMelee ? defender.name : "—") }));
  }
  return postTestCard(defender, roll, data);
}

/** Target does not oppose: the attack's own SL decides (p167, Helpless rules left to the GM). */
async function noDefence(message, attack) {
  const defender = await ownedActor(attack.attack.targetUuid);
  if (isResolved(message.id)) return ui.notifications.warn(game.i18n.localize("WFRP5E.Warn.AlreadyResolved"));
  const attacker = await fromUuid(attack.actorUuid);
  const flags = { [SYSTEM_ID]: { resolves: message.id } };
  if (!attack.test.success) {
    if (attack.attack.melee) await setMomentum(attacker, false);
    return ChatMessage.create({ flags, content: `<p>${game.i18n.format("WFRP5E.Chat.Missed", { name: attack.actorName })}</p>` });
  }
  const data = { notes: [], buttons: [] };
  addHit(data, attack, Math.max(0, attack.test.sl), defender);
  if (attack.attack.melee) await setMomentum(attacker, true);
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: attacker }), flags,
    content: `<div class="wfrp5e chat-card"><p>${data.notes.join("</p><p>")}</p>${data.buttons.map(buttonHTML).join("")}</div>`
  });
}

/** An attack card is resolved once a defence card or a "no defence" card refers to it. */
function isResolved(attackMessageId) {
  return game.messages.some((m) => m.getFlag(SYSTEM_ID, "resolves") === attackMessageId
    || m.getFlag(SYSTEM_ID, "test")?.defence?.attackMessageId === attackMessageId);
}

function addHit(data, attack, sl, defender) {
  const location = hitLocation(attack.final);
  const damage = attack.attack.damage + sl;
  data.hit = { location, locationLabel: game.i18n.localize(`WFRP5E.Location.${location}`), damage };
  data.notes.push(game.i18n.format("WFRP5E.Chat.Hit", { location: data.hit.locationLabel, damage }));
  data.buttons.push({
    action: "applyDamage", icon: "fa-heart-crack",
    label: game.i18n.format("WFRP5E.Chat.ApplyDamageTo", { name: defender?.name ?? "?", n: damage }),
    data: { target: defender?.uuid, damage, location, undamaging: attack.attack.undamaging }
  });
  if (attack.attack.critical) data.notes.push(game.i18n.localize("WFRP5E.Chat.AttackerCritical"));
}

const escapeAttr = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function buttonHTML(b) {
  const payload = escapeAttr(JSON.stringify(b.data ?? {}));
  return `<button type="button" data-wfrp-action="${b.action}" data-payload="${payload}"><i class="fa-solid ${b.icon ?? "fa-dice"}"></i> ${b.label}</button>`;
}

/* ---------------------------------------- */
/*  Damage, Criticals, Tables               */
/* ---------------------------------------- */

async function applyDamage({ target, damage, location, undamaging }) {
  const actor = await ownedActor(target);
  return actor.applyDamage(damage, { location, undamaging, source: "" });
}

/** Critical Hit: roll a fresh d100 for the location, then the location's Critical Wounds table (p171). */
async function critRandom() {
  const roll = await new Roll("1d100").evaluate();
  const location = locationFor(roll.total);
  await roll.toMessage({ flavor: game.i18n.format("WFRP5E.Chat.CritLocation", { location: game.i18n.localize(`WFRP5E.Location.${location}`) }) });
  return drawTable(CONFIG.WFRP5E.critTableForLocation[location], 0);
}

/** Draw from one of the system's roll tables by its id (tables.json key), adding a modifier to the roll. */
export async function drawTable(tableId, modifier = 0, fixedTotal = null) {
  const pack = getPack("tables");
  if (!pack) throw new Error(game.i18n.localize("WFRP5E.Warn.PacksMissing"));
  const index = await pack.getIndex({ fields: [`flags.${SYSTEM_ID}.tableId`] });
  const entry = index.find((e) => foundry.utils.getProperty(e, `flags.${SYSTEM_ID}.tableId`) === tableId);
  if (!entry) throw new Error(game.i18n.format("WFRP5E.Warn.TableMissing", { table: tableId }));
  const table = await pack.getDocument(entry._id);
  const formula = fixedTotal != null ? String(fixedTotal) : modifier ? `${table.formula} + ${modifier}` : table.formula;
  const roll = await new Roll(formula).evaluate();
  if (tableId === "minorMiscast" && roll.total > 100) {
    await roll.toMessage({ flavor: game.i18n.localize("WFRP5E.Magic.MiscastOverflow") });
    return drawTable("majorMiscast", 0, roll.total - 100);
  }
  return table.draw({ roll, displayChat: true });
}

/** Wrath of the Gods (p218): +10 per Sin Point, then Sin drops by 1. */
async function wrath(data, { modifier }) {
  const actor = await ownedActor(data.actorUuid);
  await drawTable("wrath", modifier);
  const sin = actor.system.sin?.value ?? 0;
  if (sin > 0) await actor.update({ "system.sin.value": sin - 1 });
}

/* ---------------------------------------- */
/*  End of Round (Conditions, pp. 185–186)  */
/* ---------------------------------------- */

/** Bleeding / Poisoned: lose 1 Wound per Condition, ignoring TB and AP; no Wounds lost at 0. */
async function roundLoss({ actor: uuid }, id) {
  const actor = await ownedActor(uuid);
  const n = actor.conditionCount(id);
  const before = actor.system.wounds.value;
  const after = Math.max(0, before - n);
  await actor.update({ "system.wounds.value": after });
  const key = after === 0 ? "WFRP5E.Chat.RoundLossZero" : "WFRP5E.Chat.RoundLoss";
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p>${game.i18n.format(key, { name: actor.name, n: before - after, condition: game.i18n.localize(`WFRP5E.Condition.${id}`) })}</p>`
  });
}

/** Ablaze: 1d10 + (Ablaze − 1) Damage, reduced by TB and the least protected location's AP. */
async function roundAblaze({ actor: uuid }) {
  const actor = await ownedActor(uuid);
  const n = actor.conditionCount("ablaze");
  const roll = await new Roll(`1d10 + ${Math.max(0, n - 1)}`).evaluate();
  await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: game.i18n.localize("WFRP5E.Condition.ablaze") });
  const ap = actor.system.armour;
  const leastAP = Math.min(...["head", "lArm", "rArm", "body", "lLeg", "rLeg"].map((k) => ap[k]));
  return actor.applyDamage(roll.total, {
    location: "body", ap: leastAP, minimumOne: false, source: game.i18n.localize("WFRP5E.Condition.ablaze")
  });
}

/**
 * Removal Test for a Condition: success removes 1, plus 1 per SL after the first.
 * Stunned/Poisoned/Ablaze/Deafened → Endurance or Athletics, Broken → Cool.
 */
async function conditionTest({ actor: uuid, condition, skill }, replay = null) {
  const actor = await ownedActor(uuid);
  if (replay?.removed) await actor.addCondition(condition, replay.removed, { keepMomentum: true });
  if (replay?.fatigueAdded) await actor.removeCondition("fatigued");
  const result = await actor.rollSkill(skill, {
    label: `${skill} — ${game.i18n.localize(`WFRP5E.Condition.${condition}`)}`, post: false, ...(replay ?? {})
  });
  if (!result) return;
  const { roll, test, data } = result;
  let removed = 0;
  let fatigueAdded = false;
  if (test.success) {
    removed = Math.min(Math.max(1, test.sl), actor.conditionCount(condition));
    await actor.removeCondition(condition, removed);
    // p186: Poisoned → gain 1 Fatigued; Stunned → gain 1 Fatigued unless you already have one.
    if (!actor.conditionCount(condition)
      && (condition === "poisoned" || (condition === "stunned" && !actor.conditionCount("fatigued")))) {
      await actor.addCondition("fatigued");
      fatigueAdded = true;
    }
    data.notes.push(game.i18n.format("WFRP5E.Chat.ConditionRemoved", { n: removed, condition: game.i18n.localize(`WFRP5E.Condition.${condition}`) }));
  }
  Object.assign(data.replay, { flow: "conditionTest", condition, skill, removed, fatigueAdded });
  return postTestCard(actor, roll, data);
}
