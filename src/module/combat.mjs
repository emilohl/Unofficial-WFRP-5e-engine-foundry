/**
 * Combat integration: initiative (p161) and end-of-Round Condition effects (pp. 185–187).
 */
import { SYSTEM_ID } from "./config.mjs";
import { INITIATIVE_FORMULA, compareInitiative } from "./rules/combat.mjs";
import { buttonHTML } from "./chat/handlers.mjs";

export function configureCombat() {
  CONFIG.Combat.initiative = { formula: INITIATIVE_FORMULA, decimals: 0 };
  CONFIG.Combat.documentClass = WFRPCombat;
}

/** Ties in Combat Initiative go to the higher Initiative characteristic (p161). */
export class WFRPCombat extends Combat {
  _sortCombatants(a, b) {
    const view = (c) => ({ initiative: c.initiative, i: c.actor?.system.characteristics?.i?.value, name: c.name });
    return compareInitiative(view(a), view(b));
  }
}

/** Conditions that act at the end of every Round, with the Test that removes them. */
const ROUND_EFFECTS = [
  { id: "bleeding", action: "roundBleed" },
  { id: "poisoned", action: "roundPoison", test: "Endurance" },
  { id: "ablaze", action: "roundAblaze", test: "Athletics" },
  { id: "stunned", test: "Endurance" },
  { id: "broken", test: "Cool" }
];

export function registerCombatHooks() {
  Hooks.on("updateCombat", async (combat, changes) => {
    if (!game.user.isActiveGM || !("round" in changes) || changes.round < 2) return;
    const lines = [];
    for (const combatant of combat.combatants) {
      const actor = combatant.actor;
      if (!actor) continue;
      if (actor.conditionCount("surprised")) await actor.removeCondition("surprised", 99);
      const parts = [];
      for (const fx of ROUND_EFFECTS) {
        const n = actor.conditionCount(fx.id);
        if (!n) continue;
        const name = `${game.i18n.localize(`WFRP5E.Condition.${fx.id}`)} ×${n}`;
        const buttons = [];
        if (fx.action) buttons.push(buttonHTML({ action: fx.action, label: name, icon: "fa-droplet", data: { actor: actor.uuid } }));
        if (fx.test) {
          buttons.push(buttonHTML({ action: "conditionTest", label: `${fx.test}`, icon: "fa-dice-d10",
            data: { actor: actor.uuid, condition: fx.id, skill: fx.test } }));
        }
        parts.push(`<div class="wfrp5e-round-row"><span>${name}</span>${buttons.join("")}</div>`);
      }
      if (parts.length) lines.push(`<h4>${combatant.name}</h4>${parts.join("")}`);
    }
    if (!lines.length) return;
    await ChatMessage.create({
      content: `<div class="wfrp5e chat-card round-end"><h3>${game.i18n.format("WFRP5E.Chat.RoundEnd", { round: changes.round - 1 })}</h3>${lines.join("")}</div>`,
      whisper: [],
      flags: { [SYSTEM_ID]: { roundEnd: true } }
    });
  });

  // Combat ending ends Momentum (p168).
  Hooks.on("deleteCombat", async (combat) => {
    if (!game.user.isActiveGM) return;
    for (const c of combat.combatants) if (c.actor?.system.momentum) await c.actor.update({ "system.momentum": false });
  });
}
