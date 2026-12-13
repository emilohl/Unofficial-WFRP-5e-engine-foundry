/**
 * Item data models (one per Item type in system.json).
 */
const { fields } = foundry.data;

const int = (initial = 0, opts = {}) => new fields.NumberField({ required: true, nullable: false, integer: true, initial, ...opts });
const str = (initial = "", opts = {}) => new fields.StringField({ required: true, initial, ...opts });
const strList = () => new fields.ArrayField(new fields.StringField());
const html = () => new fields.HTMLField({ initial: "" });
const price = () => new fields.SchemaField({ gc: int(0, { min: 0 }), ss: int(0, { min: 0 }), d: int(0, { min: 0 }) });
const CHAR_CHOICES = ["ws", "bs", "s", "t", "i", "ag", "dex", "int", "wp", "fel"];

class BaseItemModel extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      description: html(),
      page: new fields.NumberField({ nullable: true, initial: null, integer: true })
    };
  }
}

/** Physical items share price, encumbrance and quantity. */
class PhysicalItemModel extends BaseItemModel {
  static defineSchema() {
    return {
      ...super.defineSchema(),
      quantity: int(1, { min: 0 }),
      enc: new fields.NumberField({ nullable: true, initial: 0, min: 0 }),
      price: price(),
      availability: str("Common"),
      worn: new fields.BooleanField({ initial: false })
    };
  }
}

export class SkillModel extends BaseItemModel {
  static defineSchema() {
    return {
      ...super.defineSchema(),
      characteristic: str("ag", { choices: CHAR_CHOICES }),
      advanced: new fields.BooleanField({ initial: false }),
      grouped: new fields.BooleanField({ initial: false }),
      specialisation: str(""),
      specialisations: strList(),
      advances: int(0, { min: 0 }),
      modifier: int(0)
    };
  }

  prepareDerivedData() {
    this.value = 5 * this.advances + this.modifier;
    this.usable = !this.advanced || this.advances > 0 || this.modifier > 0;
  }

  /**
   * Called by the owning actor once its Characteristics are derived (embedded items are prepared
   * before the actor's own derived data, so the value cannot be computed in prepareDerivedData).
   */
  computeValue(characteristics) {
    const c = characteristics[this.characteristic];
    this.value = (c?.value ?? 0) + 5 * this.advances + this.modifier;
  }

  /** Full name with specialisation, e.g. "Melee (Basic)". */
  get fullName() {
    const base = this.parent.name;
    return this.specialisation && !base.includes("(") ? `${base} (${this.specialisation})` : base;
  }
}

export class TalentModel extends BaseItemModel {
  static defineSchema() {
    return {
      ...super.defineSchema(),
      specialisation: str(""),
      taken: int(1, { min: 1 }),
      multiple: new fields.BooleanField({ initial: false }),
      max: new fields.NumberField({ nullable: true, initial: null, integer: true }),
      tests: str("")
    };
  }
}

const careerLevel = () => new fields.SchemaField({
  title: str(""),
  status: new fields.SchemaField({
    tier: str("brass", { choices: ["brass", "silver", "gold"] }),
    standing: int(1, { min: 0 })
  }),
  skills: strList(),
  talents: strList(),
  trappings: strList()
});

export class CareerModel extends BaseItemModel {
  static defineSchema() {
    return {
      ...super.defineSchema(),
      class: str(""),
      species: strList(),
      summary: str(""),
      /** Advance Scheme: three Characteristics at level 1, one more at each later level (p191). */
      scheme: new fields.SchemaField({
        l1: new fields.ArrayField(new fields.StringField({ choices: CHAR_CHOICES })),
        l2: str("", { blank: true }),
        l3: str("", { blank: true }),
        l4: str("", { blank: true })
      }),
      levels: new fields.ArrayField(careerLevel(), { initial: [] }),
      level: int(1, { min: 1, max: 4 }),
      current: new fields.BooleanField({ initial: false })
    };
  }

  prepareDerivedData() {
    const lvl = this.levels[this.level - 1];
    const upTo = this.levels.slice(0, this.level);
    const chars = new Set(this.scheme.l1);
    for (let n = 2; n <= this.level; n++) if (this.scheme[`l${n}`]) chars.add(this.scheme[`l${n}`]);
    this.currentLevelData = {
      level: this.level,
      title: lvl?.title ?? "",
      status: lvl?.status ?? { tier: "brass", standing: 0 },
      characteristics: [...chars],
      skills: upTo.flatMap((l) => l.skills),
      talents: upTo.flatMap((l) => l.talents)
    };
  }
}

export class SpeciesModel extends BaseItemModel {
  static defineSchema() {
    return {
      ...super.defineSchema(),
      characteristics: new fields.SchemaField(Object.fromEntries(CHAR_CHOICES.map((c) => [c, int(20)]))),
      movement: int(4),
      fate: int(0),
      fortune: int(0),
      size: str("Average"),
      skills: html(),
      talents: strList(),
      extra: html()
    };
  }
}

export class WeaponModel extends PhysicalItemModel {
  static defineSchema() {
    return {
      ...super.defineSchema(),
      kind: str("melee", { choices: ["melee", "ranged", "ammunition"] }),
      group: str("Basic"),
      twoHanded: new fields.BooleanField({ initial: false }),
      reach: str(""),
      range: str(""),
      damage: new fields.SchemaField({
        addSB: new fields.BooleanField({ initial: true }),
        value: int(0)
      }),
      qualities: strList(),
      ammunition: str(""),
      equipped: new fields.BooleanField({ initial: false }),
      offhand: new fields.BooleanField({ initial: false }),
      /** Weapon damage points (p164): −1 Damage each. */
      damaged: int(0, { min: 0 }),
      /** NPC stat blocks print a fixed attack value, e.g. "Dagger (55/+6)". */
      skillOverride: new fields.NumberField({ nullable: true, initial: null, integer: true })
    };
  }

  get isRanged() {
    return this.kind === "ranged";
  }

  get skillName() {
    return `${this.kind === "ranged" ? "Ranged" : "Melee"} (${this.group})`;
  }

  hasQuality(name) {
    const n = name.toLowerCase();
    return this.qualities.some((q) => q.toLowerCase().startsWith(n));
  }
}

export class ArmourModel extends PhysicalItemModel {
  static defineSchema() {
    return {
      ...super.defineSchema(),
      group: str(""),
      locations: new fields.ArrayField(new fields.StringField({ choices: ["head", "arms", "body", "legs"] })),
      ap: int(0, { min: 0 }),
      qualities: strList(),
      penalty: str(""),
      /** AP lost per hit location (p164 Damaged Armour). */
      damage: new fields.SchemaField(Object.fromEntries(["head", "lArm", "rArm", "body", "lLeg", "rLeg"].map((k) => [k, int(0, { min: 0 })])))
    };
  }
}

export class TrappingModel extends PhysicalItemModel {
  static defineSchema() {
    return {
      ...super.defineSchema(),
      category: str(""),
      carries: new fields.NumberField({ nullable: true, initial: null, integer: true })
    };
  }
}

export class SpellModel extends BaseItemModel {
  static defineSchema() {
    return {
      ...super.defineSchema(),
      lore: str("Petty"),
      type: str("petty", { choices: ["petty", "arcane", "lore", "chaos", "witch", "dark", "loreInfo"] }),
      cn: int(0, { min: 0 }),
      range: str(""),
      target: str(""),
      duration: str(""),
      magicMissile: new fields.BooleanField({ initial: false }),
      damage: new fields.NumberField({ nullable: true, initial: null, integer: true }),
      memorised: new fields.BooleanField({ initial: true })
    };
  }
}

export class PrayerModel extends BaseItemModel {
  static defineSchema() {
    return {
      ...super.defineSchema(),
      type: str("blessing", { choices: ["blessing", "miracle", "cult", "info"] }),
      gods: strList(),
      range: str(""),
      target: str(""),
      duration: str(""),
      strictures: strList()
    };
  }
}

export class TraitModel extends BaseItemModel {
  static defineSchema() {
    return { ...super.defineSchema(), rating: str("") };
  }
}

export class QualityModel extends BaseItemModel {
  static defineSchema() {
    return {
      ...super.defineSchema(),
      kind: str("weapon", { choices: ["weapon", "armour", "item"] }),
      type: str("quality", { choices: ["quality", "flaw"] }),
      rating: new fields.BooleanField({ initial: false })
    };
  }
}

export class CriticalModel extends BaseItemModel {
  static defineSchema() {
    return {
      ...super.defineSchema(),
      location: str("body"),
      wounds: int(0),
      healed: new fields.BooleanField({ initial: false })
    };
  }
}

export class InjuryModel extends BaseItemModel {
  static defineSchema() {
    return { ...super.defineSchema(), location: str(""), permanent: new fields.BooleanField({ initial: false }) };
  }
}

export class DiseaseModel extends BaseItemModel {
  static defineSchema() {
    return {
      ...super.defineSchema(),
      type: str("disease", { choices: ["disease", "symptom", "info"] }),
      contraction: str(""),
      incubation: str(""),
      duration: str(""),
      symptoms: strList()
    };
  }
}

export class MutationModel extends BaseItemModel {
  static defineSchema() {
    return { ...super.defineSchema(), kind: str("physical", { choices: ["physical", "mental"] }) };
  }
}
