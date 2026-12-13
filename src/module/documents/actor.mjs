/**
 * Actor document: Tests, damage, Conditions, Momentum, advancement.
 */
import { SYSTEM_ID, getPack } from "../config.mjs";
import { resolveDamage } from "../rules/combat.mjs";
import { nextAdvanceCost, TALENT_XP_COST, corruptionGained } from "../rules/character.mjs";
import { rollTest, postTestCard } from "../dice/test-roll.mjs";

/** Basic Skills every character starts with (character sheet p24). */
const STARTING_SKILLS = [
  "Athletics", "Bribery", "Charm", "Charm Animal", "Climb", "Consume Alcohol", "Cool", "Dodge", "Drive",
  "Endurance", "Gamble", "Gossip", "Haggle", "Intimidate", "Intuition", "Leadership", "Navigation",
  "Outdoor Survival", "Perception", "Row", "Melee (Basic)", "Stealth (Rural)", "Stealth (Urban)", "Stealth (Underground)"
];

export class WFRPActor extends Actor {
  /* ---------------------------------------- */
  /*  Creation                                */
  /* ---------------------------------------- */

  async _preCreate(data, options, user) {
    if ((await super._preCreate(data, options, user)) === false) return false;
    const updates = {};
    if (this.type === "character") {
      updates["prototypeToken.actorLink"] = true;
      updates["prototypeToken.disposition"] = CONST.TOKEN_DISPOSITIONS.FRIENDLY;
      if (!data.items?.length) updates.items = await WFRPActor.startingSkills();
    }
    updates["prototypeToken.bar1.attribute"] = "wounds";
    this.updateSource(updates);
  }

  /** Skill item data for the starting Basic Skills, taken from the Skills compendium. */
  static async startingSkills() {
    const pack = getPack("skills");
    if (!pack) return [];
    const docs = await pack.getDocuments();
    const byName = new Map(docs.map((d) => [d.name, d]));
    return STARTING_SKILLS.map((full) => {
      const [, base, spec] = full.match(/^(.*?)(?:\s*\((.*)\))?$/);
      const doc = byName.get(base);
      if (!doc) return null;
      const obj = doc.toObject();
      obj._id = foundry.utils.randomID();
      obj.name = full;
      obj.system.specialisation = spec ?? "";
      return obj;
    }).filter(Boolean);
  }

  /* ---------------------------------------- */
  /*  Lookups                                 */
  /* ---------------------------------------- */

  /** Find an owned skill by full name, e.g. "Melee (Basic)" or "Dodge" (case-insensitive). */
  getSkill(name) {
    const n = name.toLowerCase();
    return this.items.find((i) => i.type === "skill" && i.name.toLowerCase() === n);
  }

  /** Talent count by name prefix (e.g. "Hardy"). */
  talentCount(name) {
    const n = name.toLowerCase();
    return this.items.filter((i) => i.type === "talent" && i.name.toLowerCase().startsWith(n))
      .reduce((sum, t) => sum + (t.system.taken ?? 1), 0);
  }

  /* ---------------------------------------- */
  /*  Tests                                   */
  /* ---------------------------------------- */

  /** Characteristic Test. */
  rollCharacteristic(key, options = {}) {
    const c = this.system.characteristics[key];
    const label = game.i18n.localize(CONFIG.WFRP5E.characteristics[key].label);
    return rollTest(this, { target: c.value, label, kind: "characteristic", characteristic: key, ...options });
  }

  /** Skill Test by item or by name. Untrained Advanced Skills cannot be tested (p110). */
  rollSkill(skillOrName, options = {}) {
    const skill = typeof skillOrName === "string" ? this.getSkill(skillOrName) : skillOrName;
    if (!skill) {
      ui.notifications.warn(game.i18n.format("WFRP5E.Warn.NoSkill", { skill: skillOrName }));
      return null;
    }
    if (!skill.system.usable) {
      ui.notifications.warn(game.i18n.format("WFRP5E.Warn.AdvancedUntrained", { skill: skill.name }));
      return null;
    }
    return rollTest(this, { target: skill.system.value, label: skill.name, kind: "skill", skillId: skill.id, ...options });
  }

  /* ---------------------------------------- */
  /*  Damage                                  */
  /* ---------------------------------------- */

  /**
   * Apply Damage to a Hit Location (p164) and report the outcome in chat.
   * @param {number} damage
   * @param {object} [opts]  location, ap (override), undamaging, ignoreTB, ignoreAP, minimumOne, source
   */
  async applyDamage(damage, { location = "body", ap = null, undamaging = false, ignoreTB = false, ignoreAP = false, minimumOne = true, source = "" } = {}) {
    const sys = this.system;
    const result = resolveDamage({
      damage, tb: sys.characteristics.t.bonus, ap: ap ?? sys.armour?.[location] ?? 0, wounds: sys.wounds.value,
      undamaging, ignoreTB, ignoreAP, minimumOne
    });
    await this.update({ "system.wounds.value": result.remaining, "system.momentum": result.woundsLost > 0 ? false : sys.momentum });
    const { renderTemplate } = foundry.applications.handlebars;
    const content = await renderTemplate(`systems/${SYSTEM_ID}/templates/chat/damage-card.hbs`, {
      actor: this, damage, result, source, undamaging,
      location: game.i18n.localize(`WFRP5E.Location.${location}`),
      critTable: CONFIG.WFRP5E.critTableForLocation[location], locationKey: location,
      critPayload: { location, modifier: result.critModifier }
    });
    await ChatMessage.create({
      content, speaker: ChatMessage.getSpeaker({ actor: this }),
      flags: { [SYSTEM_ID]: { damage: { actorUuid: this.uuid, location, critModifier: result.critModifier, critical: result.critical, undamaging } } }
    });
    return result;
  }

  /** Heal Wounds; each Wound recovered removes one Bleeding Condition (p170). */
  async heal(amount) {
    const max = this.system.wounds.max;
    const value = Math.min(max, this.system.wounds.value + amount);
    const healed = value - this.system.wounds.value;
    await this.update({ "system.wounds.value": value });
    if (healed > 0) await this.removeCondition("bleeding", healed);
    return healed;
  }

  /* ---------------------------------------- */
  /*  Conditions                              */
  /* ---------------------------------------- */

  conditionEffect(id) {
    return this.effects.find((e) => e.getFlag(SYSTEM_ID, "condition") === id);
  }

  conditionCount(id) {
    return this.system.conditions?.[id] ?? 0;
  }

  /**
   * Add `count` instances of a Condition (p184). Gaining a Condition loses Momentum, except when a
   * Fortune reroll restores Conditions it had removed (`keepMomentum`).
   */
  async addCondition(id, count = 1, { keepMomentum = false } = {}) {
    const def = CONFIG.WFRP5E.conditions[id];
    if (!def) return;
    const existing = this.conditionEffect(id);
    const label = game.i18n.localize(`WFRP5E.Condition.${id}`);
    if (existing) {
      if (!def.stacks) return existing;
      const n = (existing.getFlag(SYSTEM_ID, "count") ?? 1) + count;
      await existing.update({ name: `${label} (${n})`, [`flags.${SYSTEM_ID}.count`]: n });
    } else {
      const n = def.stacks ? count : 1;
      const effect = await ActiveEffect.implementation.fromStatusEffect(id);
      const data = effect.toObject();
      data.name = def.stacks && n > 1 ? `${label} (${n})` : label;
      foundry.utils.setProperty(data, `flags.${SYSTEM_ID}`, { condition: id, count: n });
      await this.createEmbeddedDocuments("ActiveEffect", [data], { keepId: true });
    }
    if (this.system.momentum && !keepMomentum) await this.update({ "system.momentum": false });
    if (id === "unconscious" && this.conditionCount("stunned")) await this.removeCondition("stunned", 99);
    return this.conditionEffect(id);
  }

  /** Remove `count` instances (default one) of a Condition. */
  async removeCondition(id, count = 1) {
    const existing = this.conditionEffect(id);
    if (!existing) return;
    const n = (existing.getFlag(SYSTEM_ID, "count") ?? 1) - count;
    if (n <= 0) return existing.delete();
    const label = game.i18n.localize(`WFRP5E.Condition.${id}`);
    return existing.update({ name: n > 1 ? `${label} (${n})` : label, [`flags.${SYSTEM_ID}.count`]: n });
  }

  /**
   * Token HUD: left-click adds one instance of a Condition, right-click (overlay) removes one.
   * Scripts should call addCondition/removeCondition. Non-WFRP statuses keep core behaviour.
   */
  async toggleStatusEffect(statusId, { active, overlay = false } = {}) {
    if (!(statusId in CONFIG.WFRP5E.conditions)) return super.toggleStatusEffect(statusId, { active, overlay });
    return overlay ? this.removeCondition(statusId) : this.addCondition(statusId);
  }

  /* ---------------------------------------- */
  /*  Fortune, Corruption, Advancement        */
  /* ---------------------------------------- */

  async spendFortune() {
    const v = this.system.fortune?.value ?? 0;
    if (v < 1) {
      ui.notifications.warn(game.i18n.localize("WFRP5E.Warn.NoFortune"));
      return false;
    }
    await this.update({ "system.fortune.value": v - 1 });
    return true;
  }

  /** Corruption Test (p187): Endurance or Cool, gaining points by SL. */
  async corruptionTest(strength, skillName = "Endurance", replay = null) {
    const result = await this.rollSkill(skillName, {
      label: `${skillName} — ${game.i18n.localize(`WFRP5E.Corruption.${strength}`)}`, post: false, ...(replay ?? {})
    });
    if (!result) return;
    const { roll, test, data } = result;
    const gained = corruptionGained(strength, test);
    // A Fortune reroll replaces the previous result, so undo what that one gave.
    const value = Math.max(0, this.system.corruption.value - (replay?.gained ?? 0)) + gained;
    await this.update({ "system.corruption.value": value });
    data.notes.push(game.i18n.format("WFRP5E.Chat.CorruptionGained", { name: this.name, n: gained, total: value }));
    if (value > this.system.corruption.threshold) data.notes.push(`<strong>${game.i18n.localize("WFRP5E.Chat.CorruptionThreshold")}</strong>`);
    Object.assign(data.replay, { flow: "corruption", strength, skill: skillName, gained });
    return postTestCard(this, roll, data);
  }

  /**
   * Buy one Advance with XP (p191). `target` is "char:<key>" or "skill:<itemId>" or "talent:<itemId>".
   */
  async buyAdvance(target) {
    const [kind, key] = target.split(":");
    let cost;
    let update;
    let label;
    if (kind === "char") {
      const c = this.system.characteristics[key];
      cost = nextAdvanceCost("characteristic", c.advances);
      update = () => this.update({ [`system.characteristics.${key}.advances`]: c.advances + 1, "system.xp.spent": this.system.xp.spent + cost });
      label = game.i18n.localize(CONFIG.WFRP5E.characteristics[key].label);
    } else if (kind === "skill") {
      const skill = this.items.get(key);
      cost = nextAdvanceCost("skill", skill.system.advances);
      update = async () => {
        await skill.update({ "system.advances": skill.system.advances + 1 });
        await this.update({ "system.xp.spent": this.system.xp.spent + cost });
      };
      label = skill.name;
    } else if (kind === "talent") {
      const talent = this.items.get(key);
      cost = TALENT_XP_COST;
      update = async () => {
        await talent.update({ "system.taken": talent.system.taken + 1 });
        await this.update({ "system.xp.spent": this.system.xp.spent + cost });
      };
      label = talent.name;
    }
    if (cost == null) return ui.notifications.warn(game.i18n.localize("WFRP5E.Warn.NoCost"));
    if (cost > this.system.xp.current) return ui.notifications.warn(game.i18n.format("WFRP5E.Warn.NotEnoughXP", { cost }));
    const ok = await foundry.applications.api.DialogV2.confirm({
      window: { title: game.i18n.localize("WFRP5E.Advance.Title") },
      content: `<p>${game.i18n.format("WFRP5E.Advance.Confirm", { label, cost })}</p>`
    });
    if (ok) await update();
  }

  /* ---------------------------------------- */
  /*  Lifecycle                               */
  /* ---------------------------------------- */

  /** Losing Wounds loses Momentum (p168). */
  async _preUpdate(changes, options, user) {
    if ((await super._preUpdate(changes, options, user)) === false) return false;
    const newWounds = foundry.utils.getProperty(changes, "system.wounds.value");
    if (newWounds !== undefined && newWounds < this.system.wounds.value && this.system.momentum) {
      foundry.utils.setProperty(changes, "system.momentum", false);
    }
  }
}
