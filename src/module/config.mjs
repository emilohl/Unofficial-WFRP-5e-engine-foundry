/**
 * Static configuration for the WFRP 5e system. Labels are i18n keys (lang/en.json).
 */
import { DIFFICULTIES } from "./rules/test.mjs";
import { HIT_LOCATIONS, CRIT_TABLE_FOR_LOCATION } from "./rules/combat.mjs";

export const SYSTEM_ID = "wfrp5e-local";
/** The private content module that carries the rulebook compendiums (installed separately). */
export const CONTENT_ID = "wfrp5e-local-content";

/** A compendium by short name ("skills", "tables" …) from the system or the content module. */
export function getPack(name) {
  return game.packs.get(`${SYSTEM_ID}.${name}`) ?? game.packs.get(`${CONTENT_ID}.${name}`) ?? null;
}

export const WFRP5E = {
  characteristics: {
    ws: { label: "WFRP5E.Char.ws", abbr: "WFRP5E.CharAbbr.ws" },
    bs: { label: "WFRP5E.Char.bs", abbr: "WFRP5E.CharAbbr.bs" },
    s: { label: "WFRP5E.Char.s", abbr: "WFRP5E.CharAbbr.s" },
    t: { label: "WFRP5E.Char.t", abbr: "WFRP5E.CharAbbr.t" },
    i: { label: "WFRP5E.Char.i", abbr: "WFRP5E.CharAbbr.i" },
    ag: { label: "WFRP5E.Char.ag", abbr: "WFRP5E.CharAbbr.ag" },
    dex: { label: "WFRP5E.Char.dex", abbr: "WFRP5E.CharAbbr.dex" },
    int: { label: "WFRP5E.Char.int", abbr: "WFRP5E.CharAbbr.int" },
    wp: { label: "WFRP5E.Char.wp", abbr: "WFRP5E.CharAbbr.wp" },
    fel: { label: "WFRP5E.Char.fel", abbr: "WFRP5E.CharAbbr.fel" }
  },

  difficulties: Object.fromEntries(
    Object.entries(DIFFICULTIES).map(([k, sl]) => [k, { label: `WFRP5E.Difficulty.${k}`, sl }])
  ),

  hitLocations: Object.fromEntries(HIT_LOCATIONS.map((l) => [l.key, { label: `WFRP5E.Location.${l.key}`, min: l.min, max: l.max }])),
  critTableForLocation: CRIT_TABLE_FOR_LOCATION,
  /** Armour locations as printed on armour items → actor hit locations. */
  armourLocations: {
    head: ["head"],
    arms: ["lArm", "rArm"],
    body: ["body"],
    legs: ["lLeg", "rLeg"]
  },

  statusTiers: { brass: "WFRP5E.Status.brass", silver: "WFRP5E.Status.silver", gold: "WFRP5E.Status.gold" },

  classes: ["Academics", "Burghers", "Courtiers", "Peasants", "Rangers", "Riverfolk", "Rogues", "Warriors"],

  meleeGroups: ["Basic", "Brawling", "Cavalry", "Fencing", "Flail", "Parry", "Polearm", "Two-handed"],
  rangedGroups: ["Blackpowder", "Bow", "Crossbow", "Engineering", "Entangling", "Explosives", "Sling", "Throwing"],
  reaches: ["Personal", "Very Short", "Short", "Average", "Long", "Very Long", "Massive"],

  sizes: ["Tiny", "Little", "Small", "Average", "Large", "Enormous", "Monstrous"],

  /** Winds of Magic (p236) — Channelling specialisations. */
  winds: ["Aqshy", "Azyr", "Chamon", "Dhar", "Ghur", "Ghyran", "Hysh", "Magick", "Qhaysh", "Shyish", "Ulgu", "Waaagh!", "Skaven"],
  loreWinds: {
    Beasts: "Ghur", Death: "Shyish", Fire: "Aqshy", Heavens: "Azyr", Life: "Ghyran", Light: "Hysh",
    Metal: "Chamon", Shadows: "Ulgu", Hedgecraft: "Magick", Witchcraft: "Magick",
    Daemonology: "Dhar", Necromancy: "Dhar", Nurgle: "Dhar", Slaanesh: "Dhar", Tzeentch: "Dhar"
  },

  gods: ["Manann", "Morr", "Myrmidia", "Ranald", "Rhya", "Shallya", "Sigmar", "Taal", "Ulric", "Verena"],

  corruptionStrengths: { minor: "WFRP5E.Corruption.minor", moderate: "WFRP5E.Corruption.moderate", major: "WFRP5E.Corruption.major" },

  /**
   * Conditions (pp. 184–187). `stacks`: whether multiple instances accumulate.
   * `penalty`: contributes −1 SL per instance to all Tests (worst Condition applies).
   */
  conditions: {
    ablaze: { stacks: true, img: "icons/svg/fire.svg" },
    besmirched: { stacks: false, img: "icons/svg/acid.svg" },
    bleeding: { stacks: true, img: "icons/svg/blood.svg" },
    blinded: { stacks: true, img: "icons/svg/blind.svg" },
    broken: { stacks: true, penalty: true, img: "icons/svg/terror.svg" },
    deafened: { stacks: true, img: "icons/svg/deaf.svg" },
    entangled: { stacks: true, img: "icons/svg/net.svg" },
    fatigued: { stacks: true, penalty: true, img: "icons/svg/sleep.svg" },
    poisoned: { stacks: true, penalty: true, img: "icons/svg/poison.svg" },
    prone: { stacks: false, img: "icons/svg/falling.svg" },
    stunned: { stacks: true, penalty: true, img: "icons/svg/daze.svg" },
    surprised: { stacks: false, img: "icons/svg/hazard.svg" },
    unconscious: { stacks: false, img: "icons/svg/unconscious.svg" }
  },

  /** Compendium pack ids (system packs are "<system>.<name>"). */
  packs: {
    skills: "skills",
    talents: "talents",
    tables: "tables"
  },

  /** Roll table ids from tables.json → RollTable names in the tables pack. */
  rollTables: {
    critHead: "Head Critical Wounds",
    critArm: "Arm Critical Wounds",
    critBody: "Body Critical Wounds",
    critLeg: "Leg Critical Wounds",
    oops: "Oops! Table",
    misfire: "Misfire Table",
    minorMiscast: "Minor Miscast Table",
    majorMiscast: "Major Miscast Table",
    wrath: "Wrath of the Gods"
  }
};
