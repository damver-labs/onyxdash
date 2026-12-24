# Je eigen 3D-modellen

Bij drie tegels kun je een eigen 3D-model tonen: **je auto, je 3D-printer en je NAS**. Er worden geen modellen meegeleverd, want die zijn meestal van iemand anders en mogen dan niet zomaar worden doorgegeven.

## Toevoegen

1. Zoek een model in het formaat **GLB**. Op [Sketchfab](https://sketchfab.com) staan er veel. Kies bij het downloaden voor `.glb` en lees de licentie. Zoekwoorden: `Tesla Model Y`, `Bambu Lab P1S`, `Ugreen NAS`.
2. Klik in het dashboard op het potlood en open de instellingen van de tegel:

   | Wat | Tegel |
   | --- | --- |
   | Auto | Tesla in 3D |
   | 3D-printer | Bambu Lab groot |
   | NAS | UGREEN NAS, met "NAS als 3D-model tonen" aan |

3. Klik op **Model kiezen (.glb)**. Het model staat er meteen, op maat en in het midden. Een model geldt voor alle tegels van dat soort.
4. Staat hij achterstevoren? Kies bij **Model draaien** een andere kant en sla op.

Sleep op het model om het te draaien. Met **Weghalen** krijg je de gewone weergave terug.

## Goed om te weten

- Het maximum is 100 MB. Een kleiner model laadt sneller; onder de 10 MB is prettig op een telefoon.
- De modellen staan in je eigen gegevensmap (`/data/modellen`) en gaan dus mee in je back-up. Alleen wie is ingelogd kan ze ophalen.
- Modellen met Draco-compressie werken niet. Is je model te groot of werkt het niet, zet het dan om op [gltf.report](https://gltf.report) of met `npx @gltf-transform/cli optimize in.glb uit.glb --compress meshopt --texture-compress webp`.
- Heb je een bestand in een ander formaat, zoals OBJ, STL of FBX? Open het in het gratis [Blender](https://www.blender.org) en kies Bestand, Exporteren, glTF 2.0 (.glb).

## Een auto die echt beweegt

Met het model "Tesla Model Y Standard (2025)" van geyges op Sketchfab doet de tegel meer: deuren, kofferbak, frunk en ramen gaan open als dat bij je auto ook zo is, en je kunt de kleur en een wrap kiezen. Het dashboard herkent dat model aan de namen van de onderdelen. Verklein het eerst met [tools/tesla-model.mjs](../tools/tesla-model.mjs); bovenin dat bestand staat hoe.
