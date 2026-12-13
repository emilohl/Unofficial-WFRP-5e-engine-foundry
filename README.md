# WFRP 5e (local): Foundry VTT system

An unofficial game system for **Warhammer Fantasy Roleplay 5th Edition** in Foundry VTT **v14** (verified on 14.371).
The interface is in English and uses the rulebook's terms.

This repository contains only the **rules engine**: Tests with SL, Advantage/Disadvantage, opposed combat with Momentum,
Wounds and Critical Wounds, Conditions, magic, prayers, corruption and XP. It includes no compendiums and no text from the
rulebook. The content (species, careers, skills, talents, equipment, spells, tables and bestiary) is copyrighted and must
be added separately from your own copy of the book; see [What is missing](#what-is-missing-and-what-you-need).

*Warhammer Fantasy Roleplay is a trademark of Games Workshop; the 5th edition is published by Cubicle 7.
This project is not affiliated with or endorsed by them.*

The code is licensed under [MIT](LICENSE). The licence covers only the code in this repository, not the rulebook's text
or trademarks.

## What is missing, and what you need
This repository is **the engine only**. No rulebook content is included: no compendiums, skills, talents, careers,
species, weapons, armour, spells, prayers, diseases, creatures or roll tables. To play you need:

1. **Foundry VTT v14** (tested on build 14.371) and your own licence.
2. **Your own copy of WFRP 5th Edition** (Cubicle 7). All content is entered from it.
3. **The content in Foundry**, in one of two ways:
   - *By hand:* create Items (Skill, Talent, Career, Weapon …), Actors and RollTables yourself in your world. The sheets
     have fields for everything the engine uses.
   - *As a content module:* your own private module with the id `wfrp5e-local-content` and compendiums as in the table
     below. The engine finds them automatically. Do not publish such a module, since it contains the book's text.

| Compendium (name) | Type | Used for |
|---|---|---|
| `skills` | Item (skill) | The Basic Skills added to new characters, and a career's skills when a career is dropped on a sheet. Matched by name, e.g. `Athletics`, `Melee`, `Stealth`. |
| `tables` | RollTable | The buttons for Critical Wounds, Oops!, Misfire, miscasts and Wrath. Each table needs the flag `flags.wfrp5e-local.tableId` set to one of `critHead`, `critArm`, `critBody`, `critLeg`, `oops`, `misfire`, `minorMiscast`, `majorMiscast`, `wrath`. |
| others | optional | Talents, careers, equipment, spells etc. can be dragged from any compendium or from the world's Items. |

**Works without content:** characteristics, Tests with SL, Advantage/Disadvantage, Fortune rerolls, initiative, opposed
combat with weapons you create, hit locations, damage, Momentum, Conditions, channelling and casting spells you create,
prayers with Sin, corruption and buying advances with XP.

**Does not work without content:** new characters get no Basic Skills automatically, careers do not add their skills, and
the table buttons (Critical Wounds, Oops!, miscasts, Wrath) show a warning instead of rolling. The GM gets a warning when
the world starts if `skills` is missing.

## Installation
1. Install the latest release (**Game Systems → Install System**) with the manifest URL:
   ```
   https://github.com/emilohl/WHRP-5e-engine-foundry/releases/latest/download/system.json
   ```
   Or build it yourself with `npm run zip` and unzip `dist/wfrp5e-local.zip` into `Data/systems/` (stop Foundry first).
2. Install your content, e.g. your own content module in `Data/modules/`.
3. Create a world with **WFRP 5e (local)** and enable the content module under **Manage Modules**.

Updates work as for any other system: **Game Systems → Update**.

## Repository layout (as in foundryvtt/pf2e)
```
system.json            manifest (id, version, url, manifest, download)
src/                   JavaScript: wfrp5e.mjs + module/ (rules/, data/, documents/, apps/, chat/, dice/)
static/                lang/, templates/, styles/  (copied unchanged into the build)
build/                 build-system.mjs (→ dist/), check.mjs (static checks)
tests/                 node:test for the rules engine (rulebook examples and edge cases)
.github/workflows/     ci.yml (tests on push), release.yml (builds and releases system.zip + system.json)
```

## Development
Requires Node 20 or later. Run `npm ci` once to install the development dependency (Handlebars, used by the checks).
```
npm test          # rules tests
npm run check     # syntax, imports, templates, partials, i18n keys and manifest
npm run build     # dist/system/ + dist/system.zip + dist/system.json
npm run zip       # tests + checks + dist/wfrp5e-local.zip for manual install
```

## Releasing a new version
1. Bump `version` in `system.json` (e.g. 0.1.0 → 0.1.1) and push.
2. On GitHub, go to **Actions → System Release → Run workflow**. The workflow tests and builds, then creates the release
   `v<version>` with `system.json` and `system.zip`. The URLs are set automatically from the repository name.
3. In Foundry: **Update** the system.

## Using the system
- **Tests:** click a characteristic or skill. The dialog has difficulty (SL), modifiers, Advantage/Disadvantage,
  Condition penalties and Fortune. Shift-click skips the dialog. *Reroll (Fortune)* is available on every card.
- **Melee:** target the opponent and click the weapon. The defender clicks **Defend**. The card works out the winner,
  hit location, damage and Momentum. **Apply Damage** subtracts TB and AP and offers a Critical Wound on excess damage.
- **Conditions:** +/− on the sheet or the token HUD (left-click +1, right-click −1). The end of the round handles
  Bleeding, Poisoned, Ablaze, Stunned and Broken.
- **Magic and prayers:** channelling, CN, overcasting, armour penalties, miscasts, Sin and Wrath are handled automatically.
- **Characters:** Basic Skills are added automatically (requires the `skills` compendium). Drop a species on the sheet
  (offers to roll 2d10 for characteristics) and a career (sets status and adds the career's skills). ⊕ buys Advances
  with XP.
