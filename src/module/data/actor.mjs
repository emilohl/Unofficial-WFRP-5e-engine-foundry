/**
 * Actor data models. All derived numbers are computed by the pure functions in rules/.
 */
import { CHARACTERISTICS, bonus, maxWounds, maxEncumbrance, corruptionThreshold } from "../rules/character.mjs";
import { conditionPenalty } from "../rules/test.mjs";
import { movementYards } from "../rules/combat.mjs";

const { fields } = foundry.data;

const int = (initial = 0, opts = {}) => new fields.NumberField({ required: true, nullable: false, integer: true, initial, ...opts });

function characteristicField() {
  return new fields.SchemaField({
    initial: int(20, { min: 0 }),
    advances: int(0, { min: 0 }),
    modifier: int(0)
  });
}

class BaseActorModel extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      characteristics: new fields.SchemaField(
        Object.fromEntries(CHARACTERISTICS.map((c) => [c, characteristicField()]))
      ),
      wounds: new fields.SchemaField({ value: int(10, { min: 0 }), bonus: int(0) }),
      movement: new fields.SchemaField({ value: int(4, { min: 0 }) }),
      momentum: new fields.BooleanField({ initial: false }),
      corruption: new fields.SchemaField({ value: int(0, { min: 0 }) }),
      magic: new fields.SchemaField({
        channelled: int(0, { min: 0 }),
        wind: new fields.StringField({ initial: "" })
      }),
      details: new fields.SchemaField({
        species: new fields.StringField({ initial: "" }),
        size: new fields.StringField({ initial: "Average" }),
        biography: new fields.HTMLField({ initial: "" }),
        gmNotes: new fields.HTMLField({ initial: "" })
      })
    };
  }

  prepareDerivedData() {
    const ch = this.characteristics;
    for (const key of CHARACTERISTICS) {
      const c = ch[key];
      c.value = c.initial + 5 * c.advances + c.modifier;
      c.bonus = bonus(c.value);
    }
    const items = this.parent.items;
    for (const skill of items) if (skill.type === "skill") skill.system.computeValue(ch);
    const hasTalent = (name) => items.some((i) => i.type === "talent" && i.name.toLowerCase().startsWith(name));

    this.wounds.max = maxWounds({
      sb: ch.s.bonus, tb: ch.t.bonus, wpb: ch.wp.bonus, hardy: hasTalent("hardy")
    }) + this.wounds.bonus;
    this.movement.yards = movementYards(this.movement.value);
    this.corruption.threshold = corruptionThreshold({ wpb: ch.wp.bonus, tb: ch.t.bonus });

    // Armour Points per Hit Location from worn armour (minus damage taken).
    const ap = { head: 0, lArm: 0, rArm: 0, body: 0, lLeg: 0, rLeg: 0 };
    const map = CONFIG.WFRP5E.armourLocations;
    for (const item of items) {
      if (item.type !== "armour" || !item.system.worn) continue;
      for (const loc of item.system.locations) {
        for (const hit of map[loc] ?? []) ap[hit] += Math.max(0, item.system.ap - (item.system.damage?.[hit] ?? 0));
      }
    }
    // Worn armour repels the Winds of Magic; a creature's own hide (Armour trait) does not (p237).
    const maxWorn = Math.max(...Object.values(ap));
    for (const t of items.filter((i) => i.type === "trait" && /^armour\b/i.test(i.name))) {
      const n = parseInt(t.system.rating) || 0;
      for (const k of Object.keys(ap)) ap[k] += n;
    }
    this.armour = { ...ap, max: Math.max(...Object.values(ap)), maxWorn };

    // Conditions: counts from Active Effects with a WFRP5E condition status.
    const counts = Object.fromEntries(Object.keys(CONFIG.WFRP5E.conditions).map((k) => [k, 0]));
    for (const effect of this.parent.effects) {
      const id = effect.getFlag?.(CONFIG.WFRP5E.systemId, "condition");
      if (id && id in counts) counts[id] += effect.getFlag(CONFIG.WFRP5E.systemId, "count") ?? 1;
    }
    this.conditions = counts;
    this.conditionPenalty = conditionPenalty(counts);

    // Encumbrance (p299): worn items count 1 less.
    let enc = 0;
    for (const i of items) {
      const e = i.system.enc;
      if (typeof e !== "number") continue;
      const qty = i.system.quantity ?? 1;
      enc += Math.max(0, e * qty - (i.system.worn ? 1 : 0));
    }
    this.encumbrance = {
      value: enc,
      max: maxEncumbrance({ sb: ch.s.bonus, tb: ch.t.bonus, sturdy: hasTalent("sturdy") })
    };
  }
}

export class CharacterModel extends BaseActorModel {
  static defineSchema() {
    return {
      ...super.defineSchema(),
      fate: new fields.SchemaField({ value: int(0, { min: 0 }) }),
      fortune: new fields.SchemaField({ value: int(0, { min: 0 }), max: int(0, { min: 0 }) }),
      sin: new fields.SchemaField({ value: int(0, { min: 0 }) }),
      xp: new fields.SchemaField({ total: int(0, { min: 0 }), spent: int(0, { min: 0 }) }),
      money: new fields.SchemaField({ gc: int(0, { min: 0 }), ss: int(0, { min: 0 }), d: int(0, { min: 0 }) }),
      status: new fields.SchemaField({
        tier: new fields.StringField({ initial: "brass", choices: ["brass", "silver", "gold"] }),
        standing: int(1, { min: 0 })
      }),
      ambitions: new fields.SchemaField({
        personal: new fields.StringField({ initial: "" }),
        party: new fields.StringField({ initial: "" })
      }),
      appearance: new fields.SchemaField({
        age: new fields.StringField({ initial: "" }),
        height: new fields.StringField({ initial: "" }),
        eyes: new fields.StringField({ initial: "" }),
        hair: new fields.StringField({ initial: "" }),
        other: new fields.StringField({ initial: "" })
      })
    };
  }

  prepareDerivedData() {
    super.prepareDerivedData();
    this.xp.current = this.xp.total - this.xp.spent;
    const career = this.parent.items.find((i) => i.type === "career" && i.system.current);
    this.career = career ? { id: career.id, name: career.name, ...career.system.currentLevelData } : null;
  }
}

export class NpcModel extends BaseActorModel {
  static defineSchema() {
    return {
      ...super.defineSchema(),
      category: new fields.StringField({ initial: "" }),
      page: new fields.NumberField({ nullable: true, initial: null, integer: true })
    };
  }
}

export class CreatureModel extends NpcModel {}
