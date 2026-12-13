# WFRP 5e (local): Foundry VTT system

Inofficiellt spelsystem för **Warhammer Fantasy Roleplay 5th edition** i Foundry VTT **v14** (verifierat mot 14.371).
Gränssnittet är på engelska med regelbokens termer.

Detta repo innehåller bara **regelmotorn**: test med SL, fördel/nackdel, motståndsstrid med Momentum, sår och kritiska sår,
tillstånd, magi, böner, korruption och XP. Inga compendium och ingen text ur regelboken ingår. Innehållet (arter, yrken,
färdigheter, talanger, utrustning, besvärjelser, tabeller och bestiarium) är upphovsrättsskyddat och installeras separat
som en privat modul, `wfrp5e-local-content`, som du bygger från din egen bok.

*Warhammer Fantasy Roleplay is a trademark of Games Workshop; the 5th edition is published by Cubicle 7.
This project is not affiliated with or endorsed by them.*

Koden är licensierad under [MIT](LICENSE). Licensen gäller bara koden i detta repo, inte regelbokens text eller varumärken.

## Installera med zip-filer (rekommenderas)
1. Bygg filerna: `npm run zip` här, och `npm run build` i `foundry-wfrp5e-content/`.
2. Stoppa Foundry. Packa upp `dist/wfrp5e-local.zip` i `Data/systems/` och
   `wfrp5e-local-content.zip` i `Data/modules/`.
3. Starta Foundry, skapa en värld med **WFRP 5e (local)** och aktivera modulen under **Manage Modules**.
4. För en ny version packar du upp den nya zip-filen över den gamla mappen (stoppa Foundry först).

## Installera via GitHub (alternativ)
1. **Game Systems → Install System**, och klistra in manifest-URL:en längst ner:
   ```
   https://github.com/emilohl/WHRP-5e-engine-foundry/releases/latest/download/system.json
   ```
2. Installera innehållsmodulen: packa upp `wfrp5e-local-content.zip` i `Data/modules/`.
3. Skapa en värld med **WFRP 5e (local)** och aktivera modulen under **Manage Modules**.

Uppdateringar hämtas på samma sätt som för pf2e: **Game Systems → Update**. Foundry läser `manifest` ur den
senaste releasen.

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
- **Rollperson:** grundfärdigheterna läggs in automatiskt. Dra in en art (frågar om 2d10-slag) och ett yrke
  (sätter status och lägger in yrkets färdigheter). ⊕ köper Advances med XP.
