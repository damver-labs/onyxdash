# Koppelingen: wat je nodig hebt

## Proxmox

- **Adres:** bijvoorbeeld `https://192.168.1.140:8006`.
- **API-token:** maak je in Proxmox onder Datacenter, Permissions, API Tokens.
  - Alleen kijken: geef het token de rol **PVEAuditor** op `/`.
  - Ook starten en afsluiten: geef het token daarnaast **VM.PowerMgmt**, en zet in de tegel "Starten en afsluiten toestaan" aan.
- **Token ID** is in de vorm `gebruiker@pam!naam`.
- **Certificaat controleren:** laat dit uit bij het standaardcertificaat van Proxmox.

## UniFi

- **Adres van de console:** bijvoorbeeld `https://192.168.1.202`.
- **API-sleutel (aanbevolen):** maak je in UniFi Network onder Instellingen, Control Plane, Integraties. Lukt de volledige statistiek daarmee niet, dan toont de tegel apparaten en clients via de officiële integratie-API, maar zonder internetsnelheid.
- **Of een account:** gebruik een **lokaal** account met alleen kijkrechten. Maak het in UniFi aan onder Instellingen, Beheerders, met de optie "Alleen lokale toegang" en de rol Viewer. Gebruik geen Ubiquiti-cloudaccount (SSO): dat raakt geblokkeerd na een paar mislukte pogingen, en het oude dashboard deed precies dat.

## Home Assistant

- **Adres:** bijvoorbeeld `http://192.168.1.174:8123`.
- **Long-lived access token:** in Home Assistant klik je linksonder op je naam, dan op Beveiliging. Helemaal onderaan staat "Long-lived access tokens", Token aanmaken.
- **Bediening:** het dashboard bedient alleen de apparaten die in een tegel staan, en alleen met veilige acties: aan, uit, helderheid, positie, temperatuur, volume, scène en script starten.

## Bambu Lab, direct (aanbevolen)

- **IP-adres, serienummer en toegangscode** staan op het scherm van de printer, onder Netwerk en Apparaat.
- De printer hoeft **niet** in LAN-only of developer mode.
- Het dashboard luistert alleen naar de status die de printer zelf uitzendt en stuurt nooit iets terug. Daardoor komt er geen HMS 0500-0500-0001-0007 "MQTT Command verification failed" in Bambu Handy.
- De printer stuurt tijdens het printen vaak updates. Na een herstart van het dashboard kan het even duren tot alle waarden er zijn.

## Bambu Lab via Bambuddy

- **Adres van Bambuddy:** bijvoorbeeld `http://192.168.1.54:8000`.
- **API-token:** maak je aan in Bambuddy.
- **Camerabeeld:** kan alleen via Bambuddy. Let op: een camerabeeld starten is een opdracht aan de printer, en zonder developer mode kan dat de melding in Handy geven. Daarom staat de camera standaard uit.

## Telegram-bot

- **Bot-token:** krijg je van [@BotFather](https://t.me/BotFather).
- Het dashboard leest de berichten die bij de bot binnenkomen en kan antwoorden.
- **Let op:** een bot kan maar door één programma tegelijk worden uitgelezen. Leest iets anders dezelfde bot ook, dan zegt de tegel "Deze bot wordt al door een ander programma uitgelezen".
- Het dashboard bewaart per bot de laatste 2000 berichten.
