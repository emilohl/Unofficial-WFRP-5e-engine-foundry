/**
 * Item document: the roll flows that start from an item (weapon attack, casting, prayer).
 */
import { SYSTEM_ID } from "../config.mjs";
import { rollTest, postTestCard } from "../dice/test-roll.mjs";
import { hitLocation, weaponDamage } from "../rules/combat.mjs";
import { resolveCasting, armourCastingPenalty, magicMissileDamage, resolvePrayer } from "../rules/magic.mjs";
import { setMomentum } from "../chat/momentum.mjs";

export class WFRPItem extends Item {
  /** Dispatch the default "use" action for this item. */
  async use(options = {}) {
    switch (this.type) {
      case "weapon": return this.attack(options);
      case "spell": return this.cast(options);
      case "prayer": return this.pray(options);
      case "skill": return this.actor?.rollSkill(this, options);
      default: return this.toChat();
    }
  }

  /** Post the item's description to chat. */
  async toChat() {
    const TextEditor = foundry.applications.ux.TextEditor.implementation;
    const body = await TextEditor.enrichHTML(this.system.description ?? "", { relativeTo: this });
    return ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: this.actor }),
      content: `<div class="wfrp5e chat-item"><h3>${this.name}</h3>${body}</div>`
    });
  }

  /* ---------------------------------------- */
  /*  Weapons (pp. 164–168)                   */
  /* ---------------------------------------- */

  /** Find the Skill value used with this weapon, with the fallbacks of p166. */
  weaponSkill() {
    const actor = this.actor;
    const sys = this.system;
    if (sys.skillOverride != null) return { target: sys.skillOverride, label: "", qualities: true };
    const skill = actor.getSkill(sys.skillName);
    if (skill?.system.usable) return { target: skill.system.value, label: skill.name, qualities: true };
    if (sys.kind === "melee") {
      return { target: actor.system.characteristics.ws.value, label: game.i18n.localize("WFRP5E.Char.ws"), qualities: false,
        note: game.i18n.localize("WFRP5E.Note.UntrainedMelee") };
    }
    if (["Crossbow", "Throwing"].includes(sys.group)) {
      return { target: actor.system.characteristics.bs.value, label: game.i18n.localize("WFRP5E.Char.bs"), qualities: true,
        difficulty: "difficult", note: game.i18n.localize("WFRP5E.Note.UntrainedRanged") };
    }
    if (["Blackpowder", "Explosives"].includes(sys.group)) {
      const eng = actor.getSkill("Ranged (Engineering)");
      if (eng?.system.usable) return { target: eng.system.value, label: eng.name, qualities: true };
    }
    if (sys.group === "Engineering") {
      const bp = actor.getSkill("Ranged (Blackpowder)");
      if (bp?.system.usable) return { target: bp.system.value, label: bp.name, qualities: true, difficulty: "hard" };
    }
    return null;
  }

  /** Damage before SL, including SB and weapon damage points. */
  baseDamage() {
    const sb = this.actor.system.characteristics.s.bonus;
    return Math.max(0, weaponDamage(this.system.damage, sb) - this.system.damaged);
  }

  async attack(options = {}) {
    const actor = this.actor;
    const sys = this.system;
    if (sys.kind === "ammunition") return this.toChat();
    const skill = this.weaponSkill();
    if (!skill) return ui.notifications.warn(game.i18n.format("WFRP5E.Warn.CannotUseRanged", { weapon: this.name }));

    const melee = sys.kind === "melee";
    const targetToken = game.user.targets.first();
    const notes = [];
    if (skill.note) notes.push(skill.note);
    let advantage = 0;
    let slModifier = 0;
    if (melee && actor.system.momentum) {
      advantage += 1;
      notes.push(game.i18n.localize("WFRP5E.Note.MomentumAdvantage"));
    }
    if (sys.offhand && !actor.talentCount("Ambidextrous")) {
      slModifier -= 2;
      notes.push(game.i18n.localize("WFRP5E.Note.Offhand"));
    }
    if (sys.qualities.length) notes.push(`${game.i18n.localize("WFRP5E.Item.Qualities")}: ${sys.qualities.join(", ")}`);

    const result = await rollTest(actor, {
      target: skill.target, label: skill.label ? `${this.name} (${skill.label})` : this.name, kind: "attack", mode: "combat",
      difficulty: skill.difficulty ?? "challenging", advantage, slModifier, notes, post: false, ...options
    });
    if (!result) return null;
    const { roll, test, data } = result;
    data.itemUuid = this.uuid;
    const impale = skill.qualities && sys.qualities.some((q) => /^impale/i.test(q)) && test.success && data.final % 10 === 0;
    const critical = test.critical || impale;
    const damage = this.baseDamage();
    const undamaging = sys.qualities.some((q) => /^undamaging/i.test(q));

    data.attack = {
      itemName: this.name, melee, damage, undamaging, critical, fumble: test.fumble, usesQualities: skill.qualities,
      targetUuid: targetToken?.actor?.uuid ?? null, targetName: targetToken?.name ?? null,
      blackpowder: ["Blackpowder", "Engineering", "Explosives"].includes(sys.group)
    };
    if (impale) data.notes.push(game.i18n.localize("WFRP5E.Note.Impale"));
    if (melee && !targetToken && !test.success) await setMomentum(actor, false);
    addCritButtons(data, test, critical);

    if (melee && targetToken) {
      data.notes.push(game.i18n.format("WFRP5E.Chat.AwaitingDefence", { name: targetToken.name }));
      data.buttons.push({ action: "defend", label: game.i18n.localize("WFRP5E.Chat.Defend"), icon: "fa-shield-halved" });
      data.buttons.push({ action: "noDefence", label: game.i18n.localize("WFRP5E.Chat.NoDefence"), icon: "fa-person-falling" });
    } else if (test.success) {
      const location = hitLocation(data.final);
      const total = damage + Math.max(0, test.sl);
      data.hit = { location, locationLabel: game.i18n.localize(`WFRP5E.Location.${location}`), damage: total };
      if (targetToken) {
        data.buttons.push({ action: "applyDamage", label: game.i18n.format("WFRP5E.Chat.ApplyDamageTo", { name: targetToken.name, n: total }),
          icon: "fa-heart-crack", data: { target: targetToken.actor.uuid, damage: total, location, undamaging } });
      }
    }
    // Ranged attacks are opposed only at Point Blank or when Engaged (p165): let the GM allow it.
    if (!melee && targetToken) {
      data.buttons.push({ action: "defend", label: game.i18n.localize("WFRP5E.Chat.DefendRanged"), icon: "fa-shield-halved" });
    }
    result.message = await postTestCard(actor, roll, data);
    return result;
  }

  /* ---------------------------------------- */
  /*  Magic (pp. 235–237)                     */
  /* ---------------------------------------- */

  async cast(options = {}) {
    const actor = this.actor;
    const sys = this.system;
    if (sys.type === "loreInfo") return this.toChat();
    const lang = actor.getSkill("Language (Magick)");
    if (!lang?.system.usable) return ui.notifications.warn(game.i18n.localize("WFRP5E.Warn.NoMagick"));
    const petty = sys.type === "petty";
    // Channelled power only helps a Spell of the same Wind (p236); a reroll reuses the pool it had.
    const pool = options.channelled ?? actor.system.magic.channelled;
    const wind = CONFIG.WFRP5E.loreWinds[sys.lore];
    const windMatches = !wind || !actor.system.magic.wind || wind === actor.system.magic.wind;
    const channelled = windMatches ? pool : 0;
    const notes = [`CN ${sys.cn}`];
    const armourPenalty = armourCastingPenalty(actor.system.armour?.maxWorn ?? 0);
    if (armourPenalty) notes.push(game.i18n.format("WFRP5E.Note.ArmourCasting", { n: armourPenalty }));
    if (channelled) notes.push(game.i18n.format("WFRP5E.Note.Channelled", { n: channelled }));
    if (pool && !windMatches) notes.push(game.i18n.format("WFRP5E.Magic.WrongWind", { wind: actor.system.magic.wind }));

    const result = await rollTest(actor, {
      target: lang.system.value, label: `${game.i18n.localize("WFRP5E.Magic.Cast")}: ${this.name}`, kind: "cast",
      slModifier: armourPenalty, notes, post: false, ...options
    });
    if (!result) return null;
    const { roll, test, data } = result;
    data.itemUuid = this.uuid;
    const ch = actor.system.characteristics;
    const cast = resolveCasting({
      test, cn: sys.cn, channelled, ib: ch.int.bonus, wpb: ch.wp.bonus, petty, memorised: sys.memorised, roll: data.final
    });
    data.cast = { ...cast, cn: sys.cn, spell: this.name };
    data.replay.channelled = pool;
    data.notes.push(game.i18n.format(cast.cast ? "WFRP5E.Magic.Success" : "WFRP5E.Magic.Failure", { total: cast.total, cn: sys.cn }));
    if (cast.overcast) data.notes.push(game.i18n.format("WFRP5E.Magic.Overcast", { n: cast.overcast }));
    if (cast.criticalCasting) data.notes.push(game.i18n.format("WFRP5E.Magic.CriticalCasting", { n: cast.totalPowerOvercast }));
    if (cast.minorMiscast) {
      data.buttons.push({ action: "drawTable", label: game.i18n.localize("WFRP5E.Table.minorMiscast"), icon: "fa-bolt",
        data: { table: "minorMiscast", modifier: 0 } });
    }
    if ((cast.cast || cast.criticalCasting) && sys.magicMissile && sys.damage != null) {
      const targetToken = game.user.targets.first();
      const location = hitLocation(data.final);
      const total = magicMissileDamage(sys.damage, ch.wp.bonus);
      data.hit = { location, locationLabel: game.i18n.localize(`WFRP5E.Location.${location}`), damage: total };
      if (targetToken) {
        data.buttons.push({ action: "applyDamage", label: game.i18n.format("WFRP5E.Chat.ApplyDamageTo", { name: targetToken.name, n: total }),
          icon: "fa-heart-crack", data: { target: targetToken.actor.uuid, damage: total, location, undamaging: false } });
      }
      if (cast.criticalCasting) data.notes.push(game.i18n.localize("WFRP5E.Magic.CriticalDamageOption"));
    }
    // All gathered power is lost after a Casting Test (p236).
    if (actor.system.magic.channelled) await actor.update({ "system.magic.channelled": 0 });
    result.message = await postTestCard(actor, roll, data);
    return result;
  }

  /* ---------------------------------------- */
  /*  Prayers (pp. 217–220)                   */
  /* ---------------------------------------- */

  async pray(options = {}) {
    const actor = this.actor;
    const sys = this.system;
    if (sys.type === "cult") return this.toChat();
    const skill = actor.getSkill("Pray");
    if (!skill?.system.usable) return ui.notifications.warn(game.i18n.localize("WFRP5E.Warn.NoPray"));
    const sin = actor.system.sin?.value ?? 0;
    const result = await rollTest(actor, {
      target: skill.system.value, label: `${game.i18n.localize("WFRP5E.Religion.Pray")}: ${this.name}`, kind: "pray",
      notes: sin ? [game.i18n.format("WFRP5E.Note.Sin", { n: sin })] : [], post: false, ...options
    });
    if (!result) return null;
    const { roll, test, data } = result;
    data.itemUuid = this.uuid;
    const p = resolvePrayer({ roll: data.final, test, sin, blessing: sys.type === "blessing" });
    data.prayer = p;
    data.notes.push(game.i18n.localize(p.manifests ? "WFRP5E.Religion.Manifests" : "WFRP5E.Religion.Refused"));
    if (p.blessingBenefits) data.notes.push(game.i18n.format("WFRP5E.Religion.BlessingBenefits", { n: p.blessingBenefits }));
    if (p.wrath) {
      data.notes.push(game.i18n.localize("WFRP5E.Religion.Wrath"));
      data.buttons.push({ action: "wrath", label: game.i18n.format("WFRP5E.Religion.RollWrath", { n: p.wrathModifier }),
        icon: "fa-cloud-bolt", data: { modifier: p.wrathModifier } });
    }
    result.message = await postTestCard(actor, roll, data);
    return result;
  }
}

/** Critical Hit / Fumble buttons for Melee and Ranged Tests (p165). */
export function addCritButtons(data, test, critical) {
  if (critical) {
    data.notes.push(game.i18n.localize("WFRP5E.Chat.CriticalHit"));
    data.buttons.push({ action: "critRandom", label: game.i18n.localize("WFRP5E.Chat.RollCritical"), icon: "fa-skull" });
  }
  if (test.fumble) {
    const misfire = data.attack?.blackpowder && data.final >= 99;
    data.notes.push(game.i18n.localize(misfire ? "WFRP5E.Chat.Misfire" : "WFRP5E.Chat.Fumble"));
    data.buttons.push({ action: "drawTable", label: game.i18n.localize(misfire ? "WFRP5E.Table.misfire" : "WFRP5E.Table.oops"),
      icon: "fa-face-dizzy", data: { table: misfire ? "misfire" : "oops", modifier: 0 } });
  }
}

/** Skill Test helpers on the actor for channelling (p236). */
export async function channel(actor, wind, options = {}) {
  const skill = actor.getSkill(`Channelling (${wind})`);
  if (!skill?.system.usable) return ui.notifications.warn(game.i18n.format("WFRP5E.Warn.NoSkill", { skill: `Channelling (${wind})` }));
  // Power of another Wind cannot be added to (p236); a Fortune reroll restarts from the pool it had.
  const current = actor.system.magic.wind === wind ? actor.system.magic.channelled : 0;
  const pool = options.poolBefore ?? current;
  // Armour Repels the Winds (p237): Ghur casters may wear leather, Chamon casters metal — adjust in the dialog.
  const armourPenalty = armourCastingPenalty(actor.system.armour?.maxWorn ?? 0);
  const notes = armourPenalty ? [game.i18n.format("WFRP5E.Note.ArmourCasting", { n: armourPenalty })] : [];
  const result = await rollTest(actor, {
    target: skill.system.value, label: skill.name, kind: "channel", slModifier: armourPenalty, notes, post: false, ...options
  });
  if (!result) return null;
  const { roll, test, data } = result;
  Object.assign(data.replay, { flow: "channel", wind, poolBefore: pool });
  let gained = test.success ? Math.max(0, test.sl) : 0;
  if (test.critical) gained += actor.system.characteristics.wp.bonus;
  let newPool = pool + gained;
  if (test.fumble) {
    const lost = (await new Roll("1d10").evaluate()).total;
    newPool = Math.max(0, pool - lost);
    data.notes.push(game.i18n.format("WFRP5E.Magic.ChannelFumble", { n: lost }));
    data.buttons.push({ action: "drawTable", label: game.i18n.localize("WFRP5E.Table.minorMiscast"), icon: "fa-bolt",
      data: { table: "minorMiscast", modifier: 10 * lost } });
  }
  await actor.update({ "system.magic.channelled": newPool, "system.magic.wind": wind });
  data.notes.push(game.i18n.format("WFRP5E.Magic.Pool", { n: newPool }));
  result.message = await postTestCard(actor, roll, data);
  return result;
}

export { SYSTEM_ID };
