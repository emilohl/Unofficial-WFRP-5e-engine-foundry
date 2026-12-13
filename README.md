# WFRP 5e (local): Foundry VTT system

Inofficiellt spelsystem för **Warhammer Fantasy Roleplay 5th edition** i Foundry VTT **v14** (verifierat mot 14.371).
Gränssnittet är på engelska med regelbokens termer.

Detta repo innehåller bara **regelmotorn**: test med SL, fördel/nackdel, motståndsstrid med Momentum, sår och kritiska sår,
tillstånd, magi, böner, korruption och XP. Inga compendium och ingen text ur regelboken ingår. Innehållet (arter, yrken,
färdigheter, talanger, utrustning, besvärjelser, tabeller och bestiarium) är upphovsrättsskyddat och måste läggas in
separat från din egen bok, se [Vad som saknas](#vad-som-saknas-och-vad-du-behöver).

*Warhammer Fantasy Roleplay is a trademark of Games Workshop; the 5th edition is published by Cubicle 7.
This project is not affiliated with or endorsed by them.*

Koden är licensierad under [MIT](LICENSE). Licensen gäller bara koden i detta repo, inte regelbokens text eller varumärken.

## Vad som saknas, och vad du behöver
Repot är **bara motorn**. Inget innehåll ur regelboken följer med: inga compendium, inga färdigheter, talanger, yrken,
arter, vapen, rustningar, besvärjelser, böner, sjukdomar, varelser eller slumptabeller. För att spela behöver du:

1. **Foundry VTT v14** (testat mot build 14.371) och en egen licens.
2. **Ett eget exemplar av WFRP 5th Edition** (Cubicle 7). Allt innehåll matas in därifrån.
3. **Innehållet i Foundry**, på ett av två sätt:
   - *Manuellt:* skapa Items (Skill, Talent, Career, Weapon …), aktörer och RollTables själv i världen. Formulären
     har fält för allt som motorn räknar med.
   - *Som innehållsmodul:* en egen privat modul med id `wfrp5e-local-content` och compendium enligt tabellen nedan.
     Motorn letar automatiskt efter dem. En sådan modul får inte publiceras, eftersom den innehåller bokens text.

| Compendium (namn) | Typ | Används till |
|---|---|---|
| `skills` | Item (skill) | Grundfärdigheterna som läggs in på nya rollpersoner, och yrkets färdigheter när ett yrke dras in. Matchas på namn, t.ex. `Athletics`, `Melee`, `Stealth`. |
| `tables` | RollTable | Knapparna för kritiska sår, Oops!, Misfire, miscast och Wrath. Varje tabell behöver flaggan `flags.wfrp5e-local.tableId` med ett av id:na `critHead`, `critArm`, `critBody`, `critLeg`, `oops`, `misfire`, `minorMiscast`, `majorMiscast`, `wrath`. |
| övriga | valfritt | Talanger, yrken, utrustning, besvärjelser osv. dras från valfritt compendium eller från världens Items. |

**Det här fungerar utan innehåll:** egenskaper, test med SL, fördel/nackdel, Fortune-omslag, initiativ,
motståndsstrid med vapen du skapar själv, träffområde, skada, Momentum, tillstånd, kanalisering och kastning av
besvärjelser du skapar, böner med Sin, korruption och XP-köp.

**Det här fungerar inte utan innehåll:** nya rollpersoner får inga grundfärdigheter automatiskt, yrken lägger inte
in färdigheter, och tabellknapparna (kritiska sår, Oops!, miscast, Wrath) visar en varning i stället för att slå.
Spelledaren får en varning när världen startas om `skills` saknas.

## Installera
1. Hämta den senaste releasen (**Game Systems → Install System**) med manifest-URL:en:
   ```
   https://github.com/emilohl/WHRP-5e-engine-foundry/releases/latest/download/system.json
   ```
   Eller bygg själv med `npm run zip` och packa upp `dist/wfrp5e-local.zip` i `Data/systems/` (stoppa Foundry först).
2. Installera ditt innehåll, t.ex. en egen innehållsmodul i `Data/modules/`.
3. Skapa en värld med **WFRP 5e (local)** och aktivera innehållsmodulen under **Manage Modules**.

Uppdateringar hämtas som för andra system: **Game Systems → Update**.

## Repo-struktur (som foundryvtt/pf2e)
```
system.json            manifest (id, version, url, manifest, download)
src/                   JavaScript: wfrp5e.mjs + module/ (rules/, data/, documents/, apps/, chat/, dice/)
static/                lang/, templates/, styles/  (kopieras oförändrade till bygget)
build/                 build-system.mjs (→ dist/), check.mjs (statiska kontroller)
tests/                 node:test för regelmotorn (bokens exempel och kantfall)
.github/workflows/     ci.yml (test vid push), release.yml (bygger och släpper system.zip + system.json)
```

## Utveckling
```
npm test          # regeltester
npm run check     # syntax, importer, mallar, partials, i18n-nycklar och manifest
npm run build     # dist/system/ + dist/system.zip + dist/system.json
```
Inga beroenden behövs, bara Node 20 eller senare.

## Släppa en ny version
1. Höj `version` i `system.json` (t.ex. 0.1.0 → 0.1.1) och pusha.
2. Under GitHub **Actions → System Release → Run workflow**. Arbetsflödet testar och bygger, och skapar releasen
   `v<version>` med `system.json` och `system.zip`. URL:erna sätts automatiskt från repots namn.
3. I Foundry: **Update** på systemet.

## Så används systemet
- **Slag:** klicka på en egenskap eller färdighet. Dialogen har svårighet (SL), modifierare, fördel/nackdel,
  tillståndsavdrag och Fortune. Shift-klick hoppar över dialogen. *Reroll (Fortune)* finns på varje kort.
- **Närstrid:** markera målet och klicka på vapnet. Försvararen klickar **Defend**. Kortet räknar ut vinnaren,
  träffområdet, skadan och Momentum. **Apply Damage** drar TB och AP och föreslår ett kritiskt sår vid överskjutande skada.
- **Tillstånd:** +/− på formuläret eller tokenens HUD (vänsterklick +1, högerklick −1). Rundslutet hanterar
  Bleeding, Poisoned, Ablaze, Stunned och Broken.
- **Magi och böner:** kanalisering, CN, överkastning, rustningsavdrag, miscast, Sin och Wrath sköts automatiskt.
- **Rollperson:** grundfärdigheterna läggs in automatiskt (kräver compendiet `skills`). Dra in en art (frågar om 2d10-slag) och ett yrke
  (sätter status och lägger in yrkets färdigheter). ⊕ köper Advances med XP.
