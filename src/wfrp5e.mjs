/**
 * WFRP 5e (local) — Foundry VTT v14 system entry point.
 */
import { WFRP5E, SYSTEM_ID, getPack } from "./module/config.mjs";
import { CharacterModel, NpcModel, CreatureModel } from "./module/data/actor.mjs";
import * as ItemModels from "./module/data/item.mjs";
import { WFRPActor } from "./module/documents/actor.mjs";
import { WFRPItem } from "./module/documents/item.mjs";
import { WFRPCharacterSheet, WFRPNpcSheet } from "./module/apps/actor-sheet.mjs";
import { WFRPItemSheet } from "./module/apps/item-sheet.mjs";
import { registerChatHandlers, drawTable } from "./module/chat/handlers.mjs";
import { configureCombat, registerCombatHooks } from "./module/combat.mjs";
import { rollTest } from "./module/dice/test-roll.mjs";
import * as rules from "./module/rules/test.mjs";

const TPL = `systems/${SYSTEM_ID}/templates`;

/** 16-character status _id required by v14 status effects, e.g. "bleeding00000000". */
const statusId = (id) => (id.replace(/[^A-Za-z0-9]/g, "") + "0000000000000000").slice(0, 16);

Hooks.once("init", async () => {
  console.log(`${SYSTEM_ID} | Initialising WFRP 5e`);
  CONFIG.WFRP5E = { ...WFRP5E, systemId: SYSTEM_ID };
  game.wfrp5e = { rollTest, drawTable, rules };

  CONFIG.Actor.documentClass = WFRPActor;
  CONFIG.Item.documentClass = WFRPItem;
  CONFIG.Actor.dataModels = { character: CharacterModel, npc: NpcModel, creature: CreatureModel };
  CONFIG.Item.dataModels = {
    skill: ItemModels.SkillModel, talent: ItemModels.TalentModel, career: ItemModels.CareerModel,
    species: ItemModels.SpeciesModel, weapon: ItemModels.WeaponModel, armour: ItemModels.ArmourModel,
    trapping: ItemModels.TrappingModel, spell: ItemModels.SpellModel, prayer: ItemModels.PrayerModel,
    trait: ItemModels.TraitModel, quality: ItemModels.QualityModel, critical: ItemModels.CriticalModel,
    injury: ItemModels.InjuryModel, disease: ItemModels.DiseaseModel, mutation: ItemModels.MutationModel
  };
  const trackable = { bar: ["wounds"], value: ["corruption.value", "movement.value", "magic.channelled"] };
  CONFIG.Actor.trackableAttributes = { character: trackable, npc: trackable, creature: trackable };

  // Conditions as status effects (v14: an object keyed by id). "dead" is kept for the combat tracker.
  const statuses = {
    dead: { id: "dead", name: "EFFECT.StatusDead", img: "icons/svg/skull.svg", _id: statusId("dead") }
  };
  for (const [id, def] of Object.entries(WFRP5E.conditions)) {
    statuses[id] = { id, name: `WFRP5E.Condition.${id}`, img: def.img, _id: statusId(id) };
  }
  CONFIG.statusEffects = statuses;
  CONFIG.specialStatusEffects.DEFEATED = "dead";
  CONFIG.specialStatusEffects.BLIND = "blinded";

  configureCombat();
  registerCombatHooks();
  registerChatHandlers();

  const DSC = foundry.applications.apps.DocumentSheetConfig;
  try {
    DSC.unregisterSheet(Actor, "core", foundry.appv1.sheets.ActorSheet);
    DSC.unregisterSheet(Item, "core", foundry.appv1.sheets.ItemSheet);
  } catch (err) {
    console.warn(`${SYSTEM_ID} | Could not unregister core sheets`, err);
  }
  DSC.registerSheet(Actor, SYSTEM_ID, WFRPCharacterSheet, { types: ["character"], makeDefault: true, label: "WFRP5E.SheetCharacter" });
  DSC.registerSheet(Actor, SYSTEM_ID, WFRPNpcSheet, { types: ["npc", "creature"], makeDefault: true, label: "WFRP5E.SheetNpc" });
  DSC.registerSheet(Item, SYSTEM_ID, WFRPItemSheet, { makeDefault: true, label: "WFRP5E.SheetItem" });

  Handlebars.registerHelper("wfrpJson", (value) => JSON.stringify(value ?? {}));
  await foundry.applications.handlebars.loadTemplates({
    "wfrp5e.itemControls": `${TPL}/partials/item-controls.hbs`,
    "wfrp5e.itemList": `${TPL}/partials/item-list.hbs`,
    "wfrp5e.characteristics": `${TPL}/partials/characteristics.hbs`,
    "wfrp5e.conditions": `${TPL}/partials/conditions.hbs`,
    "wfrp5e.weapons": `${TPL}/partials/weapons.hbs`
  });
});

Hooks.once("ready", () => {
  if (game.user.isGM && !getPack("skills")) ui.notifications.warn(game.i18n.localize("WFRP5E.Warn.PacksMissing"));
});
