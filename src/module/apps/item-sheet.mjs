/**
 * One ItemSheetV2 for every Item type; the details part switches on type in the template.
 */
import { SYSTEM_ID } from "../config.mjs";

const { api, sheets } = foundry.applications;

/** Array fields edited as comma-separated text. */
const LIST_FIELDS = ["qualities", "species", "gods", "talents", "symptoms", "strictures", "specialisations"];

export class WFRPItemSheet extends api.HandlebarsApplicationMixin(sheets.ItemSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ["wfrp5e", "sheet", "item"],
    position: { width: 560, height: 640 },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: {
      toChat: WFRPItemSheet.#onToChat
    }
  };

  static PARTS = {
    header: { template: `systems/${SYSTEM_ID}/templates/item/header.hbs` },
    details: { template: `systems/${SYSTEM_ID}/templates/item/details.hbs`, scrollable: [""] }
  };

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const item = this.document;
    const sys = item.system;
    const TextEditor = foundry.applications.ux.TextEditor.implementation;
    const lists = {};
    for (const f of LIST_FIELDS) if (Array.isArray(sys[f])) lists[f] = sys[f].join(", ");
    const opts = (arr) => Object.fromEntries(arr.map((v) => [v, v]));
    Object.assign(context, {
      item, system: sys, type: item.type, config: CONFIG.WFRP5E, lists,
      isType: Object.fromEntries([item.type].map((t) => [t, true])),
      descriptionHTML: await TextEditor.enrichHTML(sys.description ?? "", { relativeTo: item, secrets: item.isOwner }),
      charOptions: Object.fromEntries(Object.entries(CONFIG.WFRP5E.characteristics).map(([k, c]) => [k, c.label])),
      kindOptions: { melee: "WFRP5E.Weapon.melee", ranged: "WFRP5E.Weapon.ranged", ammunition: "WFRP5E.Weapon.ammunition" },
      groupOptions: opts([...CONFIG.WFRP5E.meleeGroups, ...CONFIG.WFRP5E.rangedGroups]),
      reachOptions: opts(["", ...CONFIG.WFRP5E.reaches]),
      spellTypeOptions: opts(["petty", "arcane", "lore", "chaos", "witch", "dark", "loreInfo"]),
      prayerTypeOptions: opts(["blessing", "miracle", "cult", "info"]),
      mutationOptions: { physical: "WFRP5E.Mutation.physical", mental: "WFRP5E.Mutation.mental" },
      tierOptions: CONFIG.WFRP5E.statusTiers,
      locationChoices: ["head", "arms", "body", "legs"].map((l) => ({
        key: l, label: `WFRP5E.ArmourLocation.${l}`, checked: sys.locations?.includes(l)
      })),
      hitLocationOptions: Object.fromEntries(Object.keys(CONFIG.WFRP5E.hitLocations).map((k) => [k, `WFRP5E.Location.${k}`])),
      careerLevels: item.type === "career" ? sys.levels.map((l, n) => ({ ...l, n: n + 1,
        scheme: n === 0 ? sys.scheme.l1.map((k) => k.toUpperCase()).join(", ") : (sys.scheme[`l${n + 1}`] ?? "").toUpperCase(),
        current: n + 1 === sys.level })) : []
    });
    return context;
  }

  /** Turn comma-separated list inputs and armour location checkboxes back into arrays. */
  _processFormData(event, form, formData) {
    const data = super._processFormData(event, form, formData);
    const sys = data.system ?? {};
    for (const f of LIST_FIELDS) {
      if (typeof sys[f] === "string") sys[f] = sys[f].split(",").map((s) => s.trim()).filter(Boolean);
    }
    if (sys.locationFlags) {
      sys.locations = Object.entries(sys.locationFlags).filter(([, v]) => v).map(([k]) => k);
      delete sys.locationFlags;
    }
    return data;
  }

  static #onToChat() {
    this.document.toChat();
  }
}
