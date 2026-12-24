# Het dashboard gebruiken

## Eerste keer

1. Open het dashboard vanaf je eigen netwerk.
2. Kies een wachtwoord van minstens 10 tekens. Dat heb je daarna nodig om in te loggen, ook van buitenaf.
3. Je komt op de pagina **Thuis**. De indeling uit je oude dashboard staat er al.

## Bewerken

Klik rechtsboven op het **potlood**. Je bent nu in de bewerkstand:

- **Verslepen:** pak een tegel bij de titelbalk.
- **Groter of kleiner:** sleep het hoekje rechtsonder.
- **Instellen:** het knopje rechtsboven in de tegel opent de instellingen. Daar kun je de tegel ook verwijderen.
- **Tegel toevoegen:** de knop **Tegel** geeft een overzicht van alle soorten.
- **Pagina's:**
  - Klik op de naam van de actieve pagina om hem te hernoemen.
  - Met **×** verwijder je een pagina.
  - Met **+** voeg je er een toe.
- **Koppelingen:** het stekkertje. Zie hieronder.
- **Uiterlijk:** het palet. Hier stel je in:
  - de accentkleur en de achtergrond;
  - hoe sterk het glas vervaagt en hoe doorzichtig het is;
  - de afronding.

  Hier wijzig je ook je wachtwoord.
- Klik op **Klaar** als je tevreden bent.

Alles wordt vanzelf opgeslagen. Op een telefoon staan de tegels onder elkaar. Verslepen gaat op een groter scherm.

## Koppelingen

Een koppeling is de verbinding met een dienst, bijvoorbeeld Proxmox of Home Assistant. Je maakt hem één keer aan en gebruikt hem daarna in zoveel tegels als je wilt.

1. Bewerkstand, **stekkertje**, **Koppeling toevoegen**.
2. Kies de dienst en vul de velden in. Wat je waar vindt, staat in [koppelingen.md](koppelingen.md).
3. **Testen** laat direct zien of het werkt. **Opslaan** bewaart hem.

Tokens en wachtwoorden zie je na het opslaan niet meer terug. Een leeg veld bij het bewerken betekent: laat het zoals het is.

## De tegels

| Tegel | Wat je instelt |
| --- | --- |
| Klok | Je naam voor de begroeting, datum en seconden aan of uit |
| Weer | Plaats (zoeken op naam) |
| Zoeken | Zoekmachine |
| Links | Links met naam, adres, omschrijving, icoon (naam van [dashboardicons.com](https://dashboardicons.com) of een eigen plaatje) en online-controle |
| Proxmox | Koppeling, opslag en gasten tonen, alleen draaiende tonen, starten en afsluiten toestaan |
| UniFi | Koppeling, apparaten tonen |
| Home Assistant | Koppeling en welke apparaten. Kies een ruimte en klik op "Alle bedienbare apparaten uit … toevoegen" |
| Bambu Lab | Bron (direct of via Bambuddy), koppeling, eventueel printer en camerabeeld |
| Telegram | Welke bots. Een nieuwe bot voeg je ook toe vanuit de tegel zelf |

Elke tegel met live gegevens laat rechtsonder zien hoe vers ze zijn ("live", "30s geleden" of "offline").
