# Zelf hosten

In ongeveer tien minuten heb je je eigen dashboard. Je hebt een computer of server nodig die altijd aan staat, met [Docker](https://docs.docker.com/engine/install/). Een kleine is genoeg: 1 core, 1 GB geheugen en 5 GB schijf. Bouwen vraagt eenmalig ongeveer 2 GB geheugen.

## 1. Ophalen en starten

```bash
git clone https://github.com/damver-labs/onyxdash.git
cd onyxdash
docker compose up -d --build
```

Is poort 3000 al bezet, kies dan een andere: `POORT=8080 docker compose up -d --build`.

## 2. Wachtwoord kiezen

Open `http://<ip-van-je-server>:3000` **vanaf je eigen netwerk** en kies een wachtwoord van minstens 10 tekens. Van buitenaf kan dit niet, zodat niemand je voor is.

## 3. Koppelingen toevoegen

Klik rechtsboven op het potlood en open de koppelingen. Vul per dienst het adres en een sleutel in en druk op **Testen**. In [koppelingen.md](koppelingen.md) staat per dienst waar je die sleutel vindt. Je hebt niets verplicht nodig: weer, klok, nieuws en links werken meteen.

Geef het dashboard sleutels die alleen mogen lezen waar dat kan. Dan kan er ook niets misgaan.

## 4. Tegels neerzetten

In dezelfde bewerkstand voeg je pagina's en tegels toe en versleep je ze. Uitleg staat in [gebruik.md](gebruik.md).

## Bijwerken

```bash
cd onyxdash
git pull
docker compose up -d --build
```

Je indeling en koppelingen blijven staan. Die zitten in het Docker-volume `onyxdash_data`.

## Back-up

```bash
docker run --rm -v onyxdash_data:/data -v "$PWD":/b alpine tar czf /b/dashboard-backup.tgz -C /data .
```

Bewaar dit bestand goed: hierin zitten ook je sleutels en het bestand waarmee ze te lezen zijn.

## Van buitenaf bereikbaar

Zet geen poort open in je router. Gebruik een VPN zoals Tailscale of WireGuard, of een Cloudflare Tunnel met Cloudflare Access ervoor. Het eigen wachtwoord is dan de tweede beveiliging.

## Alleen even kijken

Met Node 24 start je een demo met verzonnen gegevens:

```bash
npm ci && npm run demo   # http://localhost:3300
```

## Werkt het niet?

| Wat je ziet | Wat helpt |
| --- | --- |
| Pagina opent niet | `docker compose ps` moet `healthy` tonen; anders `docker compose logs` |
| "Stel het wachtwoord in vanaf je eigen netwerk" | Open het IP-adres direct, niet via een tunnel of proxy |
| "Certificaat klopt niet" bij een koppeling | Zet daar "Certificaat controleren" uit |
| Wachtwoord vergeten | Zie [hieronder](#wachtwoord-vergeten) |

## Wachtwoord vergeten

Het beheerderswachtwoord wissen, zodat je bij de volgende keer openen (vanaf je eigen netwerk) een nieuw kiest:

```bash
docker exec onyxdash node -e "const {DatabaseSync}=require('node:sqlite');const d=new DatabaseSync('/data/dashboard.db');d.prepare(\"delete from kv where k='admin'\").run();d.prepare('delete from sessions').run()"
```

## Veiligheid

- Zet het dashboard van buitenaf achter Cloudflare Access. Het eigen wachtwoord is de tweede laag.
- Het wachtwoord kies je alleen vanaf het eigen netwerk. Een verzoek via Cloudflare (met `CF-Connecting-IP`) wordt geweigerd.
- Na 5 foute pogingen in 15 minuten is inloggen vanaf dat adres even dicht.
- Geheimen staan versleuteld in de database. Zonder `secret.key` zijn ze onleesbaar. Bewaar die dus mee in je back-ups, want hij zit in hetzelfde volume.
