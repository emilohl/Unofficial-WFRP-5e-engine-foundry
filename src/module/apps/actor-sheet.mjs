/**
 * Actor sheets (ApplicationV2). Character sheet with tabs; a single-page sheet for NPCs and creatures.
 */
import { SYSTEM_ID, getPack } from "../config.mjs";
import { nextAdvanceCost } from "../rules/character.mjs";
import { formatSL } from "../rules/test.mjs";
import { channel } from "../documents/item.mjs";

const { api, sheets } = foundry.applications;
const TPL = `systems/${SYSTEM_ID}/templates/actor`;

class BaseActorSheet extends api.HandlebarsApplicationMixin(sheets.ActorSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ["wfrp5e", "sheet", "actor"],
    position: { width: 760, height: 820 },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: {
      rollChar: BaseActorSheet.#onRollChar,
      rollSkill: BaseActorSheet.#onRollSkill,
      useItem: BaseActorSheet.#onUseItem,
      itemEdit: BaseActorSheet.#onItemEdit,
      itemDelete: BaseActorSheet.#onItemDelete,
      itemCreate: BaseActorSheet.#onItemCreate,
      itemToggle: BaseActorSheet.#onItemToggle,
      itemChat: BaseActorSheet.#onItemChat,
      conditionAdd: BaseActorSheet.#onConditionAdd,
      conditionRemove: BaseActorSheet.#onConditionRemove,
      buyAdvance: BaseActorSheet.#onBuyAdvance,
      channel: BaseActorSheet.#onChannel,
      corruptionTest: BaseActorSheet.#onCorruptionTest,
      careerLevel: BaseActorSheet.#onCareerLevel,
      careerCurrent: BaseActorSheet.#onCareerCurrent,
      momentum: BaseActorSheet.#onMomentum
    }
  };

  get actor() {
    return this.document;
  }

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const actor = this.actor;
    const sys = actor.system;
    const TextEditor = foundry.applications.ux.TextEditor.implementation;
    const byType = (type) => actor.items.filter((i) => i.type === type).sort((a, b) => a.name.localeCompare(b.name));
    const career = actor.items.find((i) => i.type === "career" && i.system.current);
    const careerChars = new Set(career?.system.currentLevelData.characteristics ?? []);
    const careerSkills = (career?.system.currentLevelData.skills ?? []).map((s) => s.toLowerCase());
    const isCareerSkill = (name) => careerSkills.some((c) => c === name.toLowerCase()
      || (c.includes("(any") && name.toLowerCase().startsWith(c.split("(")[0].trim())));

    Object.assign(context, {
      actor, system: sys, config: CONFIG.WFRP5E, isCharacter: actor.type === "character",
      characteristics: Object.entries(sys.characteristics).map(([key, c]) => ({
        key, ...c, label: CONFIG.WFRP5E.characteristics[key].abbr, career: careerChars.has(key),
        cost: nextAdvanceCost("characteristic", c.advances)
      })),
      skills: byType("skill").map((s) => ({
        item: s, value: s.system.value, advances: s.system.advances, usable: s.system.usable,
        char: game.i18n.localize(CONFIG.WFRP5E.characteristics[s.system.characteristic].abbr),
        career: isCareerSkill(s.name), cost: nextAdvanceCost("skill", s.system.advances),
        basic: !s.system.advanced
      })),
      talents: byType("talent"),
      traits: byType("trait"),
      weapons: byType("weapon").map((w) => ({
        item: w, damage: w.system.damage.addSB ? `+SB+${w.system.damage.value}` : `+${w.system.damage.value}`,
        total: w.baseDamage(), skill: w.weaponSkill()?.target ?? "—"
      })),
      armour: byType("armour"),
      trappings: byType("trapping"),
      spells: byType("spell"),
      prayers: byType("prayer"),
      careers: byType("career"),
      species: byType("species")[0] ?? null,
      criticals: byType("critical"),
      injuries: byType("injury"),
      diseases: byType("disease"),
      mutations: byType("mutation"),
      career: career ? { item: career, ...career.system.currentLevelData, levels: career.system.levels.map((l, n) => ({ ...l, n: n + 1, reached: n < career.system.level })) } : null,
      conditions: Object.entries(CONFIG.WFRP5E.conditions).map(([id, def]) => ({
        id, img: def.img, count: sys.conditions?.[id] ?? 0, label: game.i18n.localize(`WFRP5E.Condition.${id}`)
      })),
      hitLocations: Object.keys(CONFIG.WFRP5E.hitLocations).map((k) => ({
        key: k, label: game.i18n.localize(`WFRP5E.Location.${k}`), ap: sys.armour?.[k] ?? 0
      })),
      channelSkills: byType("skill").filter((s) => /^channelling\s*\(/i.test(s.name) && s.system.usable)
        .map((s) => ({ id: s.id, name: s.name, wind: s.name.match(/\((.*)\)/)[1] })),
      penaltyText: sys.conditionPenalty ? formatSL(sys.conditionPenalty, false) : "",
      biographyHTML: await TextEditor.enrichHTML(sys.details.biography, { relativeTo: actor, secrets: actor.isOwner }),
      gmNotesHTML: await TextEditor.enrichHTML(sys.details.gmNotes, { relativeTo: actor, secrets: actor.isOwner }),
      isGM: game.user.isGM
    });
    return context;
  }

  /* -------- Drops -------- */

  async _onDropItem(event, item) {
    if (!this.actor.isOwner) return null;
    if (item.parent?.uuid === this.actor.uuid) return super._onDropItem(event, item);
    if (item.type === "species" && this.actor.type === "character") return this.#dropSpecies(item);
    if (item.type === "career" && this.actor.type === "character") return this.#dropCareer(item);
    return super._onDropItem(event, item);
  }

  async #dropSpecies(item) {
    const actor = this.actor;
    const old = actor.items.filter((i) => i.type === "species").map((i) => i.id);
    if (old.length) await actor.deleteEmbeddedDocuments("Item", old);
    const [created] = await actor.createEmbeddedDocuments("Item", [item.toObject()]);
    const s = item.system;
    const update = {
      "system.details.species": item.name, "system.details.size": s.size, "system.movement.value": s.movement,
      "system.fate.value": s.fate, "system.fortune.value": s.fortune, "system.fortune.max": s.fortune
    };
    const roll = await api.DialogV2.confirm({
      window: { title: item.name },
      content: `<p>${game.i18n.localize("WFRP5E.Species.RollPrompt")}</p>`
    });
    if (roll) {
      const r = await new Roll(Array(10).fill("2d10").join(" + ")).evaluate();
      const dice = r.dice.map((d) => d.total);
      const keys = Object.keys(s.characteristics);
      keys.forEach((k, n) => { update[`system.characteristics.${k}.initial`] = s.characteristics[k] + dice[n]; });
      await r.toMessage({
        speaker: ChatMessage.getSpeaker({ actor }), flavor: game.i18n.localize("WFRP5E.Species.Rolled"),
        content: `<p>${keys.map((k, n) => `${game.i18n.localize(CONFIG.WFRP5E.characteristics[k].abbr)} ${s.characteristics[k]}+${dice[n]}`).join(", ")}</p>`
      });
    }
    await actor.update(update);
    return created;
  }

  async #dropCareer(item) {
    const actor = this.actor;
    const others = actor.items.filter((i) => i.type === "career" && i.system.current);
    if (others.length) await actor.updateEmbeddedDocuments("Item", others.map((o) => ({ _id: o.id, "system.current": false })));
    const data = item.toObject();
    data.system.current = true;
    data.system.level = 1;
    const [created] = await actor.createEmbeddedDocuments("Item", [data]);
    const lvl = created.system.levels[0];
    await actor.update({ "system.status.tier": lvl.status.tier, "system.status.standing": lvl.status.standing });
    await this.#addCareerSkills(created, 1);
    return created;
  }

  /** Add the Skills of a Career Level that the character does not have yet (from the Skills compendium). */
  async #addCareerSkills(career, level) {
    const actor = this.actor;
    const wanted = career.system.levels[level - 1]?.skills ?? [];
    const missing = wanted.filter((n) => !/\(any|\bor\b/i.test(n) && !actor.getSkill(n));
    if (!missing.length) return;
    const ok = await api.DialogV2.confirm({
      window: { title: career.name },
      content: `<p>${game.i18n.localize("WFRP5E.Career.AddSkills")}</p><p>${missing.join(", ")}</p>`
    });
    if (!ok) return;
    const pack = getPack("skills");
    if (!pack) return ui.notifications.warn(game.i18n.localize("WFRP5E.Warn.PacksMissing"));
    const docs = await pack.getDocuments();
    const out = [];
    for (const full of missing) {
      const [, base, spec] = full.match(/^(.*?)(?:\s*\((.*)\))?$/);
      const doc = docs.find((d) => d.name.toLowerCase() === base.toLowerCase());
      if (!doc) continue;
      const obj = doc.toObject();
      delete obj._id;
      obj.name = full;
      obj.system.specialisation = spec ?? "";
      out.push(obj);
    }
    if (out.length) await actor.createEmbeddedDocuments("Item", out);
  }

  /* -------- Actions (this = sheet) -------- */

  static #itemFrom(target) {
    const id = target.closest("[data-item-id]")?.dataset.itemId;
    return this.actor.items.get(id);
  }

  static #onRollChar(event, target) {
    this.actor.rollCharacteristic(target.dataset.key, { skipDialog: event.shiftKey });
  }

  static #onRollSkill(event, target) {
    const item = BaseActorSheet.#itemFrom.call(this, target);
    if (item) this.actor.rollSkill(item, { skipDialog: event.shiftKey });
  }

  static #onUseItem(event, target) {
    BaseActorSheet.#itemFrom.call(this, target)?.use({ skipDialog: event.shiftKey });
  }

  static #onItemChat(event, target) {
    BaseActorSheet.#itemFrom.call(this, target)?.toChat();
  }

  static #onItemEdit(event, target) {
    BaseActorSheet.#itemFrom.call(this, target)?.sheet.render(true);
  }

  static async #onItemDelete(event, target) {
    const item = BaseActorSheet.#itemFrom.call(this, target);
    if (!item) return;
    const ok = await api.DialogV2.confirm({
      window: { title: game.i18n.localize("WFRP5E.Sheet.Delete") },
      content: `<p>${game.i18n.format("WFRP5E.Sheet.DeleteConfirm", { name: item.name })}</p>`
    });
    if (ok) await item.delete();
  }

  static async #onItemCreate(event, target) {
    const type = target.dataset.type;
    const name = game.i18n.format("WFRP5E.Sheet.NewItem", { type: game.i18n.localize(`TYPES.Item.${type}`) });
    const [item] = await this.actor.createEmbeddedDocuments("Item", [{ name, type }]);
    item?.sheet.render(true);
  }

  static async #onItemToggle(event, target) {
    const item = BaseActorSheet.#itemFrom.call(this, target);
    const field = target.dataset.field;
    if (item) await item.update({ [`system.${field}`]: !foundry.utils.getProperty(item.system, field) });
  }

  static async #onConditionAdd(event, target) {
    await this.actor.addCondition(target.dataset.condition);
  }

  static async #onConditionRemove(event, target) {
    await this.actor.removeCondition(target.dataset.condition);
  }

  static async #onBuyAdvance(event, target) {
    await this.actor.buyAdvance(target.dataset.target);
  }

  static async #onChannel(event, target) {
    await channel(this.actor, target.dataset.wind);
  }

  static async #onCorruptionTest(event, target) {
    const skill = await api.DialogV2.wait({
      window: { title: game.i18n.localize(`WFRP5E.Corruption.${target.dataset.strength}`) },
      content: `<p>${game.i18n.localize("WFRP5E.Corruption.Which")}</p>`,
      buttons: [
        { action: "Endurance", label: "Endurance", default: true },
        { action: "Cool", label: "Cool" }
      ],
      rejectClose: false
    });
    if (skill) await this.actor.corruptionTest(target.dataset.strength, skill);
  }

  static async #onCareerLevel(event, target) {
    const career = this.actor.items.find((i) => i.type === "career" && i.system.current);
    if (!career) return;
    const level = Math.clamp(career.system.level + Number(target.dataset.delta), 1, 4);
    await career.update({ "system.level": level });
    const lvl = career.system.levels[level - 1];
    if (lvl) await this.actor.update({ "system.status.tier": lvl.status.tier, "system.status.standing": lvl.status.standing });
    if (Number(target.dataset.delta) > 0) await this.#addCareerSkills(career, level);
  }

  static async #onCareerCurrent(event, target) {
    const item = BaseActorSheet.#itemFrom.call(this, target);
    if (!item) return;
    const updates = this.actor.items.filter((i) => i.type === "career").map((i) => ({ _id: i.id, "system.current": i.id === item.id }));
    await this.actor.updateEmbeddedDocuments("Item", updates);
  }

  static async #onMomentum() {
    await this.actor.update({ "system.momentum": !this.actor.system.momentum });
  }
}

export class WFRPCharacterSheet extends BaseActorSheet {
  static DEFAULT_OPTIONS = { classes: ["character"] };

  static PARTS = {
    header: { template: `${TPL}/header.hbs` },
    tabs: { template: `${TPL}/tabs.hbs` },
    main: { template: `${TPL}/tab-main.hbs`, scrollable: [""] },
    skills: { template: `${TPL}/tab-skills.hbs`, scrollable: [""] },
    talents: { template: `${TPL}/tab-talents.hbs`, scrollable: [""] },
    combat: { template: `${TPL}/tab-combat.hbs`, scrollable: [""] },
    trappings: { template: `${TPL}/tab-trappings.hbs`, scrollable: [""] },
    magic: { template: `${TPL}/tab-magic.hbs`, scrollable: [""] },
    career: { template: `${TPL}/tab-career.hbs`, scrollable: [""] },
    notes: { template: `${TPL}/tab-notes.hbs`, scrollable: [""] }
  };

  static TABS = {
    primary: {
      tabs: [{ id: "main" }, { id: "skills" }, { id: "talents" }, { id: "combat" }, { id: "trappings" },
        { id: "magic" }, { id: "career" }, { id: "notes" }],
      initial: "main",
      labelPrefix: "WFRP5E.Tab"
    }
  };

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    context.tabs = this._prepareTabs("primary");
    return context;
  }

  async _preparePartContext(partId, context, options) {
    context = await super._preparePartContext(partId, context, options);
    if (context.tabs?.[partId]) context.tab = context.tabs[partId];
    return context;
  }
}

export class WFRPNpcSheet extends BaseActorSheet {
  static DEFAULT_OPTIONS = { classes: ["npc"], position: { width: 700, height: 760 } };

  static PARTS = {
    header: { template: `${TPL}/header.hbs` },
    body: { template: `${TPL}/npc-body.hbs`, scrollable: [""] }
  };
}
