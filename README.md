# OnyxDash

**Een startpagina voor je homelab, met live tegels van al je diensten.** Je servers, netwerk, huis, 3D-printer en auto op één scherm. Alles pas je aan in de browser, zonder configuratiebestanden.

*A self-hosted homelab dashboard with live tiles. The interface and docs are in Dutch.*

![De startpagina](docs/fotos/home.jpg)

<sub>Alle foto's komen uit de ingebouwde demo. Namen, adressen en waarden zijn verzonnen.</sub>

| | |
| --- | --- |
| ![Servers als plattegrond](docs/fotos/servers.jpg) **Servers.** Hoe hoger het blok, hoe meer geheugen in gebruik. | ![Netwerk](docs/fotos/netwerk.jpg) **Netwerk.** Snelheid, apparaten en elke poort van je switches. |
| ![3D-printer](docs/fotos/printer.jpg) **3D-printer.** Voortgang, temperaturen en filament. | ![Diensten](docs/fotos/diensten.jpg) **Diensten.** Snelkoppelingen met een bolletje: online of niet. |

| | |
| --- | --- |
| ![Licht thema](docs/fotos/home-licht.jpg) **Licht en donker.** Volgt je apparaat, of kies zelf. | <img src="docs/fotos/telefoon.jpg" width="220" alt="OnyxDash op een telefoon"> **Ook op je telefoon.** |

## Zelf draaien

```bash
git clone https://github.com/damver-labs/onyxdash.git
cd onyxdash
docker compose up -d --build
```

Open daarna `http://<ip-van-je-server>:3000` en kies een wachtwoord. De volledige uitleg, met bijwerken en back-ups, staat in **[docs/zelf-hosten.md](docs/zelf-hosten.md)**.

Eerst rondkijken? Met Node 24 start `npm ci && npm run demo` een demo met verzonnen gegevens op http://localhost:3300.

## Wat erin zit

- **Tegels die je zelf neerzet:** verslepen, groter en kleiner maken, meerdere pagina's.
- **Proxmox:** de node, de opslag en al je VM's en LXC's live. Starten en afsluiten kan als je dat aanzet.
- **UniFi:** de internetstatus, live download en upload, clients en apparaten.
- **Home Assistant:** lampen (met helderheid), schakelaars, rolluiken, klimaat, media en scènes bedienen. Je kiest de apparaten per ruimte, bijvoorbeeld alles uit de slaapkamer in één klik.
- **Bambu Lab:**
  - de voortgang, resterende tijd, lagen en temperaturen;
  - rechtstreeks van de printer, **alleen lezen**: het dashboard stuurt nooit een opdracht naar de printer, dus geen "MQTT Command verification failed" en geen LAN-only nodig;
  - of via Bambuddy.
- **Telegram:** lees en beantwoord de berichten die bij je bots binnenkomen. Je voegt zelf bots toe vanuit de tegel.
- **Weer, klok, zoeken en links:** links krijgen een online-bolletje.
- **Tesla:** accu, laden, klimaat en banden via TeslaMate, bedienen via Home Assistant. De auto openen kan bewust niet via het dashboard.
- **Bovenbalk naar keuze:** per pagina de tijd met het weer, en kleine pillen links, midden of rechts.
- **Veilig inloggen:** wachtwoord met 2FA en backupcodes, of een QR-code scannen met je telefoon.
- **Eigen 3D-modellen:** upload een `.glb` van je auto, 3D-printer of NAS in de instellingen van de tegel ([uitleg](docs/3d-modellen.md)).

## Hoe het werkt

```
browser ──> OnyxDash (Node 24, één container)
              ├─ SQLite in /data (indeling, koppelingen, Telegram-berichten)
              ├─ geheimen AES-256-GCM versleuteld; sleutel in /data/secret.key
              └─ praat zelf met Proxmox, UniFi, Home Assistant, Bambu, Telegram, Open-Meteo
```

- De browser krijgt **nooit** een token of wachtwoord van een koppeling te zien. De server doet de verzoeken.
- Het dashboard heeft één beheerder. Het wachtwoord kies je bij de eerste keer openen, en dat kan alleen vanaf je eigen netwerk.
- Home Assistant: alleen apparaten die in een tegel staan, kun je bedienen, en alleen met veilige acties zoals aan, uit en helderheid.

Meer uitleg staat in [docs/](docs/):

- [docs/zelf-hosten.md](docs/zelf-hosten.md): installeren, bijwerken en back-ups;
- [docs/gebruik.md](docs/gebruik.md): tegels, pagina's, koppelingen en uiterlijk;
- [docs/koppelingen.md](docs/koppelingen.md): per dienst wat je nodig hebt en waar je het vindt;
- [docs/3d-modellen.md](docs/3d-modellen.md): je eigen 3D-modellen toevoegen.

## Ontwikkelen

```bash
npm ci
npm run dev:server   # API op :3000 (Node 24 draait de TypeScript direct)
npm run dev:web      # Vite op :5173, stuurt /api door naar :3000
npm run typecheck && npm test && npm run build
```

## Licentie

© 2026 damver-labs, onder [CC BY-NC-ND 4.0](LICENSE). Je mag het gratis gebruiken, zelf draaien en onveranderd delen met naamsvermelding, maar niet verkopen en geen aangepaste versie verspreiden.

Het lettertype Inter valt onder de SIL Open Font License en de iconen van Lucide onder de ISC-licentie. Logo's en merknamen zijn van hun eigenaren en staan er alleen om diensten herkenbaar te maken. Dit project hoort niet bij een van die merken.
