# Een 3D-auto bij de Tesla-tegel

De tegel "Tesla in 3D" werkt meteen, maar toont dan een getekend icoon in plaats van een 3D-auto. Het model is van iemand anders en mag niet met dit project worden meegeleverd. Je kunt het zelf ophalen:

1. Download op [Sketchfab](https://sketchfab.com) het gratis model "Tesla Model Y Standard (2025)" van geyges, als `.glb`. Een account is nodig. Lees de licentie daar.
2. Verklein het in een losse map:

   ```bash
   mkdir model && cd model
   npm i @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions meshoptimizer sharp
   cp ../tools/tesla-model.mjs .
   node tesla-model.mjs Tesla_Model_Y_Standard_2025.glb modely.glb
   ```

3. Zet het resultaat in `web/public/modellen/modely.glb` en bouw opnieuw met `docker compose up -d --build`.

Alleen dit model werkt: het dashboard zoekt de deuren en kleppen op naam. De map `web/public/modellen` gaat nooit mee naar GitHub.

**Eigen wrap:** zet een vierkante PNG op Tesla's wrap-sjabloon voor de Model Y in `web/public/modellen/` en vul in de tegel bij Wrap het adres in, bijvoorbeeld `/modellen/mijn-wrap.png`.
