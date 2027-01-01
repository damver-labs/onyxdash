// Alle soorten tegels: wat ze heten, hoe groot ze beginnen en welke instellingen
// ze hebben. Het instellingenpaneel wordt hieruit opgebouwd, zonder code.
import type { ComponentType } from 'react';
import { Activity, Archive, Bot, Clock, CloudSun, Container, Download, Gauge, House, Link2, Network, Printer, Radio, Search, Server, Users, BatteryCharging, Shield, Thermometer, MapPin, Navigation, Cpu, History, HardDrive, Film, Pickaxe, Car, HeartPulse, ShieldCheck, UploadCloud, Zap, Flame, Library, Images, Gamepad2, UserRound, Globe, Wifi, ListChecks, Database, CalendarDays, Trash2, Newspaper, type LucideIcon } from 'lucide-react';
import type { Widget } from './api.ts';
import { ClockWidget, SearchWidget, WeatherWidget } from './widgets/basic.tsx';
import { AutoWidget } from './widgets/auto/AutoWidget.tsx';
import { KLEUR } from './widgets/auto/stand.ts';
import { PveMapWidget } from './widgets/plattegrond.tsx';
import { LinksWidget } from './widgets/links.tsx';
import { AfvalWidget, AgendaWidget, NewsWidget } from './widgets/feeds.tsx';
import { ProxmoxWidget, UnifiWidget } from './widgets/infra.tsx';
import { HomeAssistantWidget } from './widgets/homeassistant.tsx';
import { BambuBigWidget, BambuWidget } from './widgets/bambu.tsx';
import { TeslaChargeWidget, TeslaClimateWidget, TeslaHistoryWidget, TeslaLocationWidget, TeslaRouteWidget, TeslaSecurityWidget, TeslaSoftwareWidget, TeslaTiresWidget } from './widgets/tesla.tsx';
import { TelegramWidget } from './widgets/telegram.tsx';
import { CraftyPlayersWidget, DockerStatsWidget, HaClimateWidget, HaEnergyWidget, HaPersonsWidget, PlexLibrariesWidget, PveStorageWidget, PveTasksWidget, UnifiInternetWidget, UnifiWifiWidget, ZiplineGalleryWidget } from './widgets/extra.tsx';
import { AdGuardWidget, DockerWidget, MeTubeWidget, MySpeedWidget, PveBackupWidget, PveGraphWidget, UnifiClientsWidget, UnifiPortsWidget, PveGuestsWidget, NasDisksWidget, AdGuardTopWidget, PrintHistoryWidget, ZigbeeListWidget, UgreenWidget, PlexWidget, CraftyWidget, TeslaWidget, StatusWidget, ZigbeeWidget, ZiplineWidget } from './widgets/services.tsx';

export type WidgetProps = { widget: Widget; editing: boolean; update: (settings: Record<string, any>) => void; compact?: boolean };

export type SettingField =
  | { key: string; label: string; type: 'model'; soort: 'auto' | 'printer' | 'nas'; help?: string }
  | { key: string; label: string; type: 'text'; placeholder?: string; help?: string }
  | { key: string; label: string; type: 'number'; min: number; max: number; help?: string }
  | { key: string; label: string; type: 'checkbox'; help?: string; default?: boolean }
  | { key: string; label: string; type: 'select'; options: { value: string; label: string }[]; help?: string }
  | { key: string; label: string; type: 'integration'; kinds: string[]; help?: string }
  | { key: string; label: string; type: 'integrations'; kinds: string[]; help?: string }
  | { key: string; label: string; type: 'links' }
  | { key: string; label: string; type: 'entities' }
  | { key: string; label: string; type: 'location' }
  | { key: string; label: string; type: 'printer' };

export type WidgetDef = {
  type: string;
  label: string;
  description: string;
  icon: LucideIcon;
  size: { w: number; h: number };
  min: { w: number; h: number };
  defaults: Record<string, any>;
  fields: SettingField[];
  // Vaste hoogte in plaats van meegroeien met de inhoud (bijvoorbeeld een gesprek dat scrolt).
  fixedHeight?: boolean;
  // Benodigde breedte in pixels voor de inhoud; dan kan de breedte automatisch.
  contentWidth?: (w: Widget) => number;
  // Een veld alleen tonen als dit klopt (bijvoorbeeld camera alleen bij Bambuddy).
  show?: Record<string, (s: Record<string, any>) => boolean>;
  Component: ComponentType<WidgetProps>;
};

const refresh = (def: number) => ({ key: 'refresh', label: `Verversen (seconden, standaard ${def})`, type: 'number' as const, min: 2, max: 3600 });

export const WIDGETS: WidgetDef[] = [
  {
    type: 'clock', label: 'Klok', description: 'Tijd, datum en een begroeting.', icon: Clock,
    size: { w: 4, h: 3 }, min: { w: 2, h: 2 }, defaults: { greet: true, date: true },
    fields: [
      { key: 'name', label: 'Je naam voor de begroeting', type: 'text', placeholder: 'Sam' },
      { key: 'greet', label: 'Begroeting tonen', type: 'checkbox', default: true },
      { key: 'date', label: 'Datum tonen', type: 'checkbox', default: true },
      { key: 'seconds', label: 'Seconden tonen', type: 'checkbox' },
      { key: 'integration', label: 'Home Assistant (optioneel)', type: 'integration', kinds: ['homeassistant'], help: 'Waarden als pillen onder de klok, zoals temperatuur, vocht, licht, wie er thuis is of je wekker.' },
      { key: 'entities', label: 'Waarden onder de klok', type: 'entities' },
    ],
    Component: ClockWidget,
  },
  {
    type: 'weather', label: 'Weer', description: 'Nu, per uur en de komende dagen.', icon: CloudSun,
    size: { w: 4, h: 5 }, min: { w: 3, h: 3 }, defaults: {},
    fields: [
      { key: 'location', label: 'Plaats', type: 'location' },
      { key: 'detail', label: 'Per uur, 6 dagen en zon tonen', type: 'checkbox', default: true, help: 'Uit: alleen nu en 3 dagen.' },
    ],
    Component: WeatherWidget,
  },
  {
    type: 'agenda', label: 'Agenda', description: 'Je afspraken van de komende dagen, uit een of meer iCal-agenda\'s.', icon: CalendarDays,
    size: { w: 4, h: 6 }, min: { w: 3, h: 3 }, defaults: { calendars: [], days: 7 },
    fields: [
      { key: 'calendars', label: 'Agenda\'s', type: 'integrations', kinds: ['ical'] },
      { key: 'days', label: 'Aantal dagen vooruit', type: 'number', min: 1, max: 60 },
      { key: 'location', label: 'Locatie tonen', type: 'checkbox', default: true },
      { key: 'rows', label: 'Regels zichtbaar voor scrollen', type: 'number', min: 3, max: 40 },
    ],
    Component: AgendaWidget,
  },
  {
    type: 'afval', label: 'Afvalkalender', description: 'Welke container er wanneer aan de straat moet.', icon: Trash2,
    size: { w: 4, h: 4 }, min: { w: 3, h: 3 }, defaults: { count: 5 },
    fields: [
      { key: 'integration', label: 'Afvalkalender', type: 'integration', kinds: ['ical'], help: 'Een iCal-koppeling met de abonneerlink van je gemeente of mijnafvalwijzer.' },
      { key: 'count', label: 'Aantal ophaaldagen', type: 'number', min: 1, max: 12 },
    ],
    Component: AfvalWidget,
  },
  {
    type: 'news', label: 'Nieuws', description: 'De laatste koppen uit NOS, NU.nl, Tweakers of je eigen RSS-feeds.', icon: Newspaper,
    size: { w: 4, h: 7 }, min: { w: 3, h: 3 }, defaults: { nos: true },
    fields: [
      { key: 'nos', label: 'NOS Nieuws', type: 'checkbox' },
      { key: 'nostech', label: 'NOS Tech', type: 'checkbox' },
      { key: 'nu', label: 'NU.nl', type: 'checkbox' },
      { key: 'tweakers', label: 'Tweakers', type: 'checkbox' },
      { key: 'custom', label: 'Eigen feeds', type: 'text', placeholder: 'https://…/rss', help: 'Meerdere adressen met een spatie ertussen (RSS of Atom).' },
      { key: 'images', label: 'Plaatjes tonen', type: 'checkbox', default: true },
      { key: 'rows', label: 'Berichten zichtbaar voor scrollen', type: 'number', min: 3, max: 30 },
    ],
    Component: NewsWidget,
  },
  {
    type: 'search', label: 'Zoeken', description: 'Snel zoeken op het web.', icon: Search,
    size: { w: 4, h: 2 }, min: { w: 2, h: 2 }, defaults: { engine: 'google' },
    fields: [{
      key: 'engine', label: 'Zoekmachine', type: 'select',
      options: [{ value: 'google', label: 'Google' }, { value: 'duckduckgo', label: 'DuckDuckGo' }, { value: 'bing', label: 'Bing' }, { value: 'youtube', label: 'YouTube' }],
    }],
    Component: SearchWidget,
  },
  {
    type: 'links', label: 'Links', description: 'Je diensten en bladwijzers, met online-controle.', icon: Link2,
    size: { w: 6, h: 5 }, min: { w: 2, h: 2 }, defaults: { items: [], style: 'cards' },
    // Kaartjes naast elkaar, hoogstens 4 per rij (compact: 10).
    contentWidth: (w) => {
      const n = Math.max(1, (w.settings.items ?? []).length);
      const compact = w.settings.style === 'compact';
      const per = Math.min(n, compact ? 10 : 4);
      return per * (compact ? 128 : 218) - 8 + 32;
    },
    fields: [
      { key: 'style', label: 'Weergave', type: 'select', options: [{ value: 'cards', label: 'Kaarten met omschrijving' }, { value: 'compact', label: 'Compact' }] },
      { key: 'items', label: 'Links', type: 'links' },
    ],
    Component: LinksWidget,
  },
  {
    type: 'proxmox', label: 'Proxmox', description: 'Node, opslag en al je VM’s en LXC’s.', icon: Server,
    size: { w: 4, h: 9 }, min: { w: 3, h: 4 }, defaults: { showGuests: true, showStorage: true },
    fields: [
      { key: 'integration', label: 'Koppeling', type: 'integration', kinds: ['proxmox'] },
      { key: 'showStorage', label: 'Opslag tonen', type: 'checkbox', default: true },
      { key: 'showGuests', label: 'VM’s en LXC’s tonen', type: 'checkbox', default: true },
      { key: 'runningOnly', label: 'Alleen draaiende tonen', type: 'checkbox' },
      { key: 'guestRows', label: 'Gasten zichtbaar voor scrollen', type: 'number', min: 3, max: 40, help: 'Standaard 8. Daarna kun je in de lijst scrollen.' },
      { key: 'allowActions', label: 'Starten en afsluiten toestaan', type: 'checkbox', help: 'Het API-token moet dan ook het recht VM.PowerMgmt hebben.' },
      refresh(10),
    ],
    Component: ProxmoxWidget,
  },
  {
    type: 'pvemap', label: 'Serverplattegrond', description: 'Je servers in 3D: elke container een blok, hoger bij meer geheugen.', icon: Server,
    size: { w: 12, h: 10 }, min: { w: 6, h: 5 }, defaults: {},
    fields: [
      { key: 'servers', label: 'Servers (leeg is allemaal)', type: 'integrations', kinds: ['proxmox'] },
      refresh(15),
    ],
    Component: PveMapWidget,
  },
  {
    type: 'unifi', label: 'UniFi', description: 'Internet, snelheid, clients en apparaten.', icon: Network,
    size: { w: 4, h: 7 }, min: { w: 3, h: 4 }, defaults: { showDevices: true },
    fields: [
      { key: 'integration', label: 'Koppeling', type: 'integration', kinds: ['unifi'] },
      { key: 'showDevices', label: 'Apparaten tonen', type: 'checkbox', default: true },
      refresh(10),
    ],
    Component: UnifiWidget,
  },
  {
    type: 'pvetasks', label: 'Proxmox taken', description: 'De laatste taken, zoals back-ups, starten en updates; mislukte in rood.', icon: ListChecks,
    size: { w: 4, h: 7 }, min: { w: 3, h: 3 }, defaults: {},
    fields: [
      { key: 'integration', label: 'Koppeling', type: 'integration', kinds: ['proxmox'] },
      { key: 'failedOnly', label: 'Alleen mislukte taken', type: 'checkbox' },
      { key: 'consoles', label: 'Ook consoles en shells tonen', type: 'checkbox' },
      { key: 'rows', label: 'Regels zichtbaar voor scrollen', type: 'number', min: 3, max: 50, help: 'Standaard 10.' },
      refresh(30),
    ],
    Component: PveTasksWidget,
  },
  {
    type: 'pvestorage', label: 'Proxmox opslag', description: 'Alle opslag met hoe vol ze zijn, ook als een share weg is.', icon: Database,
    size: { w: 4, h: 6 }, min: { w: 3, h: 3 }, defaults: {},
    fields: [
      { key: 'integration', label: 'Koppeling', type: 'integration', kinds: ['proxmox'] },
      refresh(60),
    ],
    Component: PveStorageWidget,
  },
  {
    type: 'pveguests', label: 'Proxmox gasten', description: 'Alle VM’s en LXC’s met CPU, geheugen en schijf.', icon: Server,
    size: { w: 4, h: 8 }, min: { w: 3, h: 3 }, defaults: {},
    fields: [
      { key: 'integration', label: 'Koppeling', type: 'integration', kinds: ['proxmox'] },
      { key: 'sort', label: 'Sorteren op', type: 'select', options: [{ value: 'vmid', label: 'ID' }, { value: 'name', label: 'Naam' }, { value: 'cpu', label: 'CPU' }, { value: 'mem', label: 'Geheugen' }] },
      { key: 'runningOnly', label: 'Alleen actieve gasten', type: 'checkbox' },
      { key: 'rows', label: 'Regels zichtbaar voor scrollen', type: 'number', min: 3, max: 60, help: 'Standaard 12.' },
      refresh(15),
    ],
    Component: PveGuestsWidget,
  },
  {
    type: 'nasdisks', label: 'NAS schijven', description: 'Per schijf temperatuur, gezondheid en uren in gebruik.', icon: HardDrive,
    size: { w: 4, h: 5 }, min: { w: 3, h: 3 }, defaults: {},
    fields: [
      { key: 'integration', label: 'Koppeling', type: 'integration', kinds: ['ugreen'] },
      { key: 'hot', label: 'Oranje vanaf (°C)', type: 'number', min: 30, max: 80 },
      refresh(300),
    ],
    Component: NasDisksWidget,
  },
  {
    type: 'adguardtop', label: 'AdGuard top-lijst', description: 'Meest geblokkeerde en opgevraagde domeinen.', icon: ShieldCheck,
    size: { w: 4, h: 7 }, min: { w: 3, h: 3 }, defaults: {},
    fields: [
      { key: 'integration', label: 'Koppeling', type: 'integration', kinds: ['adguard'] },
      { key: 'rows', label: 'Regels zichtbaar voor scrollen', type: 'number', min: 3, max: 15, help: 'Standaard 10.' },
      refresh(300),
    ],
    Component: AdGuardTopWidget,
  },
  {
    type: 'printhistory', label: '3D-print geschiedenis', description: 'Laatste prints met duur, uitkomst en filament.', icon: Printer,
    size: { w: 4, h: 7 }, min: { w: 3, h: 3 }, defaults: {},
    fields: [
      { key: 'integration', label: 'Koppeling', type: 'integration', kinds: ['bambuddy'] },
      { key: 'thumbs', label: 'Afbeelding van het model tonen', type: 'checkbox', default: true },
      { key: 'rows', label: 'Prints zichtbaar voor scrollen', type: 'number', min: 1, max: 30, help: 'Standaard 2 met afbeelding, 6 zonder.' },
      refresh(300),
    ],
    Component: PrintHistoryWidget,
  },
  {
    type: 'zigbeelist', label: 'Zigbee apparaten', description: 'Alle Zigbee-apparaten met batterij, signaal en laatst gezien.', icon: Radio,
    size: { w: 4, h: 8 }, min: { w: 3, h: 3 }, defaults: {},
    fields: [
      { key: 'integration', label: 'Koppeling', type: 'integration', kinds: ['zigbee2mqtt'] },
      { key: 'sort', label: 'Sorteren op', type: 'select', options: [{ value: 'name', label: 'Naam' }, { value: 'battery', label: 'Batterij (laagste eerst)' }, { value: 'lqi', label: 'Signaal (zwakste eerst)' }, { value: 'seen', label: 'Langst niet gezien' }] },
      { key: 'rows', label: 'Regels zichtbaar voor scrollen', type: 'number', min: 3, max: 60, help: 'Standaard 12.' },
      refresh(120),
    ],
    Component: ZigbeeListWidget,
  },
  {
    type: 'unifiports', label: 'UniFi poorten', description: 'Poortbeheer: per switch welke poort wat doet, snelheid, PoE en uplink.', icon: Network,
    size: { w: 4, h: 9 }, min: { w: 3, h: 4 }, defaults: {},
    fields: [
      { key: 'integration', label: 'Koppeling', type: 'integration', kinds: ['unifi'] },
      { key: 'devices', label: 'Alleen deze apparaten', type: 'text', placeholder: 'bijv. US 8, Switch woonkamer', help: 'Namen zoals in UniFi, met komma’s. Leeg = alle switches en de gateway.' },
      refresh(30),
    ],
    Component: UnifiPortsWidget,
  },
  {
    type: 'unificlients', label: 'UniFi clients', description: 'Alle verbonden apparaten met verbruik en uptime, zonder adressen.', icon: Users,
    size: { w: 4, h: 7 }, min: { w: 3, h: 3 }, defaults: {},
    fields: [
      { key: 'integration', label: 'Koppeling', type: 'integration', kinds: ['unifi'] },
      { key: 'sort', label: 'Sorteren op', type: 'select', options: [{ value: 'bytes', label: 'Verbruik' }, { value: 'rate', label: 'Nu actief' }, { value: 'uptime', label: 'Uptime (kortste eerst)' }, { value: 'name', label: 'Naam' }] },
      { key: 'rows', label: 'Regels zichtbaar voor scrollen', type: 'number', min: 3, max: 60, help: 'Standaard 10.' },
      refresh(30),
    ],
    Component: UnifiClientsWidget,
  },
  {
    type: 'unifiinternet', label: 'UniFi internet', description: 'Je internetverbinding: provider, latency, beschikbaarheid, speedtest en verkeer nu.', icon: Globe,
    size: { w: 4, h: 7 }, min: { w: 3, h: 4 }, defaults: {},
    fields: [
      { key: 'integration', label: 'Koppeling', type: 'integration', kinds: ['unifi'] },
      { key: 'monitors', label: 'Metingen naar internetadressen tonen', type: 'checkbox', default: true },
      refresh(15),
    ],
    Component: UnifiInternetWidget,
  },
  {
    type: 'unifiwifi', label: 'UniFi wifi', description: 'Access points per band: kanaal, drukte en clients, plus apparaten per wifinetwerk.', icon: Wifi,
    size: { w: 4, h: 7 }, min: { w: 3, h: 3 }, defaults: {},
    fields: [
      { key: 'integration', label: 'Koppeling', type: 'integration', kinds: ['unifi'] },
      refresh(30),
    ],
    Component: UnifiWifiWidget,
  },
  {
    type: 'homeassistant', label: 'Home Assistant', description: 'Lampen, schakelaars en meer bedienen.', icon: House,
    size: { w: 4, h: 5 }, min: { w: 2, h: 2 }, defaults: { entities: [] },
    fields: [
      { key: 'integration', label: 'Koppeling', type: 'integration', kinds: ['homeassistant'] },
      { key: 'entities', label: 'Apparaten', type: 'entities' },
      refresh(5),
    ],
    Component: HomeAssistantWidget,
  },
  {
    type: 'hapersons', label: 'Wie is thuis', description: 'Personen uit Home Assistant: thuis, weg of in een zone, en sinds wanneer.', icon: UserRound,
    size: { w: 4, h: 3 }, min: { w: 2, h: 2 }, defaults: {},
    fields: [
      { key: 'integration', label: 'Koppeling', type: 'integration', kinds: ['homeassistant'] },
      { key: 'hideUnknown', label: 'Personen zonder locatie verbergen', type: 'checkbox' },
      refresh(30),
    ],
    Component: HaPersonsWidget,
  },
  {
    type: 'haenergy', label: 'Energie', description: 'Stroom nu, verbruik en teruglevering vandaag, gas, en een grafiek van de dag. Via Home Assistant.', icon: Zap,
    size: { w: 4, h: 7 }, min: { w: 3, h: 4 }, defaults: {},
    fields: [
      { key: 'integration', label: 'Koppeling', type: 'integration', kinds: ['homeassistant'] },
      { key: 'power', label: 'Sensor stroom nu (afname)', type: 'text', placeholder: 'sensor.power_consumed', help: 'Leeg: de naam van de DSMR-integratie (slimme meter). Meerdere mag, met komma.' },
      { key: 'produced', label: 'Sensor stroom nu (teruglevering)', type: 'text', placeholder: 'sensor.power_produced' },
      { key: 'use', label: 'Meterstanden afname (kWh)', type: 'text', placeholder: 'sensor.energy_consumed_tariff_1, sensor.energy_consumed_tariff_2' },
      { key: 'ret', label: 'Meterstanden teruglevering (kWh)', type: 'text', placeholder: 'sensor.energy_produced_tariff_1, sensor.energy_produced_tariff_2' },
      { key: 'gas', label: 'Meterstand gas (m³)', type: 'text', placeholder: 'sensor.gas_consumed' },
      refresh(30),
    ],
    Component: HaEnergyWidget,
  },
  {
    type: 'haclimate', label: 'Thermostaat', description: 'Grote thermostaat: temperatuur nu en ingesteld, modus en programma. Via Home Assistant.', icon: Flame,
    size: { w: 4, h: 6 }, min: { w: 3, h: 4 }, defaults: {},
    fields: [
      { key: 'integration', label: 'Koppeling', type: 'integration', kinds: ['homeassistant'] },
      { key: 'entity', label: 'Thermostaat', type: 'text', placeholder: 'climate.woonkamer', help: 'Leeg: kies hem in de tegel.' },
      refresh(15),
    ],
    Component: HaClimateWidget,
  },
  {
    type: 'bambubig', label: 'Bambu Lab groot', description: 'Grote printertegel: AMS-spoelen, temperaturen, ventilatoren, camera en bediening.', icon: Printer,
    size: { w: 4, h: 18 }, min: { w: 3, h: 8 }, defaults: { source: 'bambuddy', allowActions: true },
    fields: [
      { key: 'integration', label: 'Koppeling', type: 'integration', kinds: ['bambuddy'] },
      { key: 'printer', label: 'Printer', type: 'printer' },
      { key: 'model', label: 'Eigen 3D-model', type: 'model', soort: 'printer', help: 'Een .glb-bestand, maximaal 100 MB. Wordt meteen bewaard en geldt voor alle tegels van dit soort.' },
      { key: 'draai', label: 'Model draaien', type: 'select', options: ['0', '90', '180', '270'].map((value) => ({ value, label: value === '0' ? 'Niet' : `${value} graden` })) },
      { key: 'allowActions', label: 'Bediening tonen (pauzeren, stoppen, snelheid, licht)', type: 'checkbox', default: true },
      { key: 'kort', label: 'Compacte kaart met 3D-model', type: 'checkbox', help: 'Voor op Home: alleen de voortgang en het model.' },
      refresh(5),
    ],
    Component: BambuBigWidget,
  },
  {
    type: 'bambu', label: 'Bambu Lab', description: 'Live printvoortgang en resterende tijd.', icon: Printer,
    size: { w: 4, h: 5 }, min: { w: 3, h: 4 }, defaults: { source: 'direct' },
    fields: [
      { key: 'source', label: 'Bron', type: 'select', options: [{ value: 'direct', label: 'Rechtstreeks van de printer (alleen lezen)' }, { value: 'bambuddy', label: 'Via Bambuddy' }] },
      { key: 'integration', label: 'Koppeling', type: 'integration', kinds: ['bambulan', 'bambuddy'] },
      { key: 'printer', label: 'Printer', type: 'printer' },
      { key: 'camera', label: 'Camerabeeld tonen', type: 'checkbox', help: 'Via Bambuddy. Het camerabeeld starten is een opdracht aan de printer: zonder developer mode kan dat de melding in Handy geven.' },
      { key: 'cameraEvery', label: 'Camerabeeld verversen (seconden)', type: 'number', min: 3, max: 120 },
      refresh(5),
    ],
    show: {
      integration: () => true,
      printer: (s) => s.source === 'bambuddy',
      camera: (s) => s.source === 'bambuddy',
      cameraEvery: (s) => s.source === 'bambuddy' && !!s.camera,
    },
    Component: BambuWidget,
  },
  {
    type: 'telegram', label: 'Telegram', description: 'Berichten van je bots lezen en beantwoorden.', icon: Bot,
    size: { w: 8, h: 7 }, min: { w: 3, h: 4 }, defaults: {},
    fixedHeight: true,
    fields: [
      { key: 'bot', label: 'Bot in deze tegel', type: 'integration', kinds: ['telegram'] },
    ],
    Component: TelegramWidget,
  },
  {
    type: 'pvebackup', label: 'Proxmox back-ups', description: 'Laatste back-up per VM en LXC; te oud is rood.', icon: Archive,
    size: { w: 4, h: 5 }, min: { w: 3, h: 3 }, defaults: { maxDays: 8 },
    fields: [
      { key: 'integration', label: 'Koppeling', type: 'integration', kinds: ['proxmox'] },
      { key: 'maxDays', label: 'Rood na zoveel dagen zonder back-up', type: 'number', min: 1, max: 90 },
      { key: 'problemsOnly', label: 'Alleen problemen tonen', type: 'checkbox' },
      { key: 'fold', label: 'Wat online is inklappen', type: 'checkbox', help: 'Toont alleen wat aandacht nodig heeft, met een knop voor de hele lijst.' },
      { key: 'rows', label: 'Regels zichtbaar voor scrollen', type: 'number', min: 3, max: 40, help: 'Standaard 10.' },
      refresh(300),
    ],
    Component: PveBackupWidget,
  },
  {
    type: 'pvegraph', label: 'Proxmox grafiek', description: 'CPU en geheugen van de node over 24 uur of een week.', icon: Activity,
    size: { w: 4, h: 4 }, min: { w: 3, h: 3 }, defaults: { frame: 'day' },
    fields: [
      { key: 'integration', label: 'Koppeling', type: 'integration', kinds: ['proxmox'] },
      { key: 'frame', label: 'Periode', type: 'select', options: [{ value: 'day', label: '24 uur' }, { value: 'week', label: 'Week' }] },
      refresh(120),
    ],
    Component: PveGraphWidget,
  },
  {
    type: 'adguard', label: 'AdGuard', description: 'Geblokkeerde verzoeken en de blokkade even pauzeren.', icon: ShieldCheck,
    size: { w: 4, h: 5 }, min: { w: 3, h: 3 }, defaults: { showTop: true },
    fields: [
      { key: 'integration', label: 'Koppeling', type: 'integration', kinds: ['adguard'] },
      { key: 'showTop', label: 'Meest geblokkeerde domeinen tonen', type: 'checkbox', default: true },
      { key: 'allowActions', label: 'Pauzeerknoppen tonen', type: 'checkbox' },
      refresh(30),
    ],
    Component: AdGuardWidget,
  },
  {
    type: 'metube', label: 'MeTube', description: 'Downloads volgen en een link plakken.', icon: Download,
    size: { w: 4, h: 5 }, min: { w: 3, h: 3 }, defaults: { kind: 'audio', allowAdd: true, showDone: true },
    fields: [
      { key: 'integration', label: 'Koppeling', type: 'integration', kinds: ['metube'] },
      { key: 'allowAdd', label: 'Link plakken om te downloaden', type: 'checkbox', default: true },
      { key: 'kind', label: 'Standaard downloaden als', type: 'select', options: [{ value: 'audio', label: 'Audio (mp3)' }, { value: 'video', label: 'Video' }] },
      { key: 'preset', label: 'Standaard preset', type: 'text', placeholder: 'bijv. MP3 voor Plex', help: 'Precies zoals in MeTube. Leeg: geen preset.' },
      { key: 'showDone', label: 'Laatst klaar tonen', type: 'checkbox', default: true },
      refresh(5),
    ],
    Component: MeTubeWidget,
  },
  {
    type: 'myspeed', label: 'MySpeed', description: 'Snelheidsgrafiek en de laatste test.', icon: Gauge,
    size: { w: 4, h: 4 }, min: { w: 3, h: 3 }, defaults: { days: 3 },
    fields: [
      { key: 'integration', label: 'Koppeling', type: 'integration', kinds: ['myspeed'] },
      { key: 'days', label: 'Dagen in de grafiek', type: 'number', min: 1, max: 20 },
      { key: 'allowActions', label: 'Knop "Nu testen" tonen', type: 'checkbox' },
      refresh(300),
    ],
    Component: MySpeedWidget,
  },
  {
    type: 'docker', label: 'Docker', description: 'Containers per host via Portainer.', icon: Container,
    size: { w: 4, h: 5 }, min: { w: 3, h: 3 }, defaults: {},
    fields: [
      { key: 'integration', label: 'Koppeling', type: 'integration', kinds: ['portainer'] },
      { key: 'stoppedOnly', label: 'Alleen gestopte containers tonen', type: 'checkbox' },
      refresh(30),
    ],
    Component: DockerWidget,
  },
  {
    type: 'dockerstats', label: 'Docker resources', description: 'CPU en geheugen per container, zwaarste bovenaan, met herstartknop.', icon: Cpu,
    size: { w: 4, h: 8 }, min: { w: 3, h: 3 }, defaults: { allowActions: true },
    fields: [
      { key: 'integration', label: 'Koppeling', type: 'integration', kinds: ['portainer'] },
      { key: 'sort', label: 'Sorteren op', type: 'select', options: [{ value: 'cpu', label: 'CPU' }, { value: 'mem', label: 'Geheugen' }, { value: 'name', label: 'Naam' }] },
      { key: 'rows', label: 'Regels zichtbaar voor scrollen', type: 'number', min: 3, max: 60, help: 'Standaard 10.' },
      { key: 'allowActions', label: 'Herstartknop tonen', type: 'checkbox', default: true },
      refresh(30),
    ],
    Component: DockerStatsWidget,
  },
  {
    type: 'ziplinegallery', label: 'Zipline galerij', description: 'Je laatste uploads als plaatjes; klik om de link te kopiëren.', icon: Images,
    size: { w: 4, h: 7 }, min: { w: 2, h: 3 }, defaults: {},
    fields: [
      { key: 'integration', label: 'Koppeling', type: 'integration', kinds: ['zipline'] },
      { key: 'take', label: 'Aantal bestanden', type: 'number', min: 1, max: 48, help: 'Standaard 12.' },
      { key: 'size', label: 'Grootte van een vakje (pixels)', type: 'number', min: 60, max: 240, help: 'Standaard 96.' },
      refresh(120),
    ],
    Component: ZiplineGalleryWidget,
  },
  {
    type: 'zipline', label: 'Zipline', description: 'Bestand slepen, uploaden en de link kopiëren.', icon: UploadCloud,
    size: { w: 4, h: 4 }, min: { w: 3, h: 3 }, defaults: {},
    fields: [{ key: 'integration', label: 'Koppeling', type: 'integration', kinds: ['zipline'] }],
    Component: ZiplineWidget,
  },
  {
    type: 'zigbee', label: 'Zigbee', description: 'Bijna lege batterijen, zwak signaal en offline apparaten.', icon: Radio,
    size: { w: 4, h: 4 }, min: { w: 3, h: 2 }, defaults: { battery: 20, lqi: 30 },
    fields: [
      { key: 'integration', label: 'Koppeling', type: 'integration', kinds: ['zigbee2mqtt'] },
      { key: 'battery', label: 'Melden onder batterij (%)', type: 'number', min: 1, max: 100 },
      { key: 'lqi', label: 'Melden onder signaal (0-255)', type: 'number', min: 1, max: 255 },
      refresh(120),
    ],
    Component: ZigbeeWidget,
  },
  {
    type: 'ugreen', label: 'UGREEN NAS', description: 'CPU, geheugen, temperatuur, volumes en schijven van je NAS.', icon: HardDrive,
    size: { w: 4, h: 5 }, min: { w: 3, h: 3 }, defaults: {},
    fields: [
      { key: 'integration', label: 'Koppeling', type: 'integration', kinds: ['ugreen'] },
      { key: 'model3d', label: 'NAS als 3D-model tonen', type: 'checkbox', help: 'De DXP2800 zit erin: tik op een lade om hem te openen. Heb je een andere, voeg dan hieronder een eigen model toe.' },
      { key: 'model', label: 'Eigen 3D-model', type: 'model', soort: 'nas', help: 'Een .glb-bestand, maximaal 100 MB. Wordt meteen bewaard en geldt voor alle tegels van dit soort.' },
      { key: 'draai', label: 'Model draaien', type: 'select', options: ['0', '90', '180', '270'].map((value) => ({ value, label: value === '0' ? 'Niet' : `${value} graden` })) },
      { key: 'kort', label: 'Compacte kaart met 3D-model', type: 'checkbox', help: 'Voor op Home: alleen de stand, de vrije ruimte en het model.' },
      refresh(60),
    ],
    Component: UgreenWidget,
  },
  {
    type: 'plexlibs', label: 'Plex bibliotheken', description: 'Aantallen films, series en muziek, en posters van wat er laatst bij kwam.', icon: Library,
    size: { w: 4, h: 9 }, min: { w: 3, h: 3 }, defaults: {},
    fields: [
      { key: 'integration', label: 'Koppeling', type: 'integration', kinds: ['plex'] },
      { key: 'posters', label: 'Aantal posters', type: 'number', min: 0, max: 24, help: 'Standaard 8; 0 is geen posters.' },
      refresh(300),
    ],
    Component: PlexLibrariesWidget,
  },
  {
    type: 'craftyplayers', label: 'Minecraft spelers', description: 'Wie er online is, CPU en geheugen, en starten, stoppen of herstarten.', icon: Gamepad2,
    size: { w: 4, h: 7 }, min: { w: 3, h: 4 }, defaults: { allowActions: true },
    fields: [
      { key: 'integration', label: 'Koppeling', type: 'integration', kinds: ['crafty'] },
      { key: 'allowActions', label: 'Knoppen starten, stoppen en herstarten tonen', type: 'checkbox', default: true },
      refresh(15),
    ],
    Component: CraftyPlayersWidget,
  },
  {
    type: 'plex', label: 'Plex', description: 'Wie er nu kijkt of luistert, en wat er laatst is toegevoegd.', icon: Film,
    size: { w: 4, h: 4 }, min: { w: 3, h: 2 }, defaults: {},
    fields: [
      { key: 'integration', label: 'Koppeling', type: 'integration', kinds: ['plex'] },
      { key: 'recent', label: 'Laatst toegevoegd tonen', type: 'checkbox', default: true },
      refresh(30),
    ],
    Component: PlexWidget,
  },
  {
    type: 'crafty', label: 'Minecraft', description: 'Je Minecraft-servers: aan of uit, spelers online, CPU en geheugen.', icon: Pickaxe,
    size: { w: 4, h: 3 }, min: { w: 3, h: 2 }, defaults: {},
    fields: [
      { key: 'integration', label: 'Koppeling', type: 'integration', kinds: ['crafty'] },
      refresh(30),
    ],
    Component: CraftyWidget,
  },
  {
    type: 'teslacar', label: 'Tesla in 3D', description: 'Je Model Y met accu, klimaat, slot en knoppen. Je eigen 3D-model voeg je zelf toe.', icon: Car,
    size: { w: 12, h: 12 }, min: { w: 5, h: 8 }, defaults: {},
    fields: [
      { key: 'integration', label: 'Gegevens (TeslaMate)', type: 'integration', kinds: ['teslamate'] },
      { key: 'kleur', label: 'Kleur', type: 'select', options: [{ value: '', label: 'Zoals de auto doorgeeft' }, ...Object.entries(KLEUR).map(([value, [label]]) => ({ value, label }))] },
      { key: 'model', label: 'Eigen 3D-model', type: 'model', soort: 'auto', help: 'Een .glb-bestand, maximaal 100 MB. Wordt meteen bewaard en geldt voor alle tegels van dit soort.' },
      { key: 'draai', label: 'Model draaien', type: 'select', options: ['0', '90', '180', '270'].map((value) => ({ value, label: value === '0' ? 'Niet' : `${value} graden` })) },
      { key: 'wrap', label: 'Wrap (adres van de afbeelding)', type: 'text', placeholder: 'https://…/mijn-wrap.png', help: 'Werkt alleen bij het bewegende Model Y-model (zie docs/3d-modellen.md). Een vierkante PNG op Tesla\'s wrap-sjabloon voor de Model Y. Leeg is alleen lak.' },
      { key: 'kenteken', label: 'Kenteken (adres van de afbeelding)', type: 'text', placeholder: 'https://…/mijn-kenteken.png', help: 'Werkt alleen bij het bewegende Model Y-model. Een foto van je plaat, 52 bij 11 cm. Leeg is geen plaat.' },
      { key: 'ha', label: 'Bediening (Home Assistant)', type: 'integration', kinds: ['homeassistant'], help: 'Alleen nodig voor de knoppen. De auto moet in Home Assistant staan.' },
      { key: 'naam', label: 'Naam van de auto in Home Assistant', type: 'text', placeholder: 'model_y' },
      refresh(15),
    ],
    Component: AutoWidget,
  },
  {
    type: 'tesla', label: 'Tesla', description: 'Accu, actieradius, laden, plek en slot, via TeslaMate.', icon: Car,
    size: { w: 4, h: 3 }, min: { w: 3, h: 2 }, defaults: {},
    fields: [
      { key: 'integration', label: 'Koppeling', type: 'integration', kinds: ['teslamate'] },
      refresh(60),
    ],
    Component: TeslaWidget,
  },
  {
    type: 'teslacharge', label: 'Tesla accu & laden', description: 'Accu-ring, actieradius, laadlimiet en laadvermogen.', icon: BatteryCharging,
    size: { w: 4, h: 6 }, min: { w: 2, h: 3 }, defaults: {},
    fields: [
      { key: 'integration', label: 'Koppeling', type: 'integration', kinds: ['teslamate'] },
      refresh(30),
    ],
    Component: TeslaChargeWidget,
  },
  {
    type: 'teslasecurity', label: 'Tesla beveiliging', description: 'Slot, Sentry-modus, deuren, ramen, kofferbak en frunk.', icon: Shield,
    size: { w: 4, h: 6 }, min: { w: 2, h: 3 }, defaults: {},
    fields: [
      { key: 'integration', label: 'Koppeling', type: 'integration', kinds: ['teslamate'] },
      refresh(30),
    ],
    Component: TeslaSecurityWidget,
  },
  {
    type: 'teslaclimate', label: 'Tesla klimaat', description: 'Binnen- en buitentemperatuur, airco en voorverwarmen.', icon: Thermometer,
    size: { w: 4, h: 4 }, min: { w: 2, h: 3 }, defaults: {},
    fields: [
      { key: 'integration', label: 'Koppeling', type: 'integration', kinds: ['teslamate'] },
      refresh(60),
    ],
    Component: TeslaClimateWidget,
  },
  {
    type: 'teslalocation', label: 'Tesla locatie', description: 'Kaartje met waar de auto staat of rijdt.', icon: MapPin,
    size: { w: 4, h: 8 }, min: { w: 2, h: 3 }, defaults: {},
    fields: [
      { key: 'integration', label: 'Koppeling', type: 'integration', kinds: ['teslamate'] },
      { key: 'zoom', label: 'Inzoomen (12-18)', type: 'number', min: 12, max: 18 },
      { key: 'darkMap', label: 'Donkere kaart', type: 'checkbox', default: true },
      refresh(30),
    ],
    Component: TeslaLocationWidget,
  },
  {
    type: 'teslatires', label: 'Tesla banden', description: 'Bandenspanning van alle vier de wielen.', icon: Car,
    size: { w: 4, h: 6 }, min: { w: 2, h: 3 }, defaults: {},
    fields: [
      { key: 'integration', label: 'Koppeling', type: 'integration', kinds: ['teslamate'] },
      { key: 'minBar', label: 'Oranje onder (bar)', type: 'text', placeholder: '2.7' },
      refresh(120),
    ],
    Component: TeslaTiresWidget,
  },
  {
    type: 'teslaroute', label: 'Tesla navigatie', description: 'Bestemming, aankomsttijd en accu bij aankomst.', icon: Navigation,
    size: { w: 4, h: 5 }, min: { w: 2, h: 3 }, defaults: {},
    fields: [
      { key: 'integration', label: 'Koppeling', type: 'integration', kinds: ['teslamate'] },
      refresh(30),
    ],
    Component: TeslaRouteWidget,
  },
  {
    type: 'teslasoftware', label: 'Tesla software', description: 'Softwareversie, update en gegevens van de auto.', icon: Cpu,
    size: { w: 4, h: 5 }, min: { w: 2, h: 3 }, defaults: {},
    fields: [
      { key: 'integration', label: 'Koppeling', type: 'integration', kinds: ['teslamate'] },
      refresh(300),
    ],
    Component: TeslaSoftwareWidget,
  },
  {
    type: 'teslahistory', label: 'Tesla geschiedenis', description: 'Accuverloop en laadsessies, door het dashboard zelf bijgehouden.', icon: History,
    size: { w: 4, h: 7 }, min: { w: 2, h: 3 }, defaults: {},
    fields: [
      { key: 'integration', label: 'Koppeling', type: 'integration', kinds: ['teslamate'] },
      { key: 'days', label: 'Dagen in de grafiek', type: 'number', min: 1, max: 60 },
      { key: 'rows', label: 'Laadsessies tonen', type: 'number', min: 1, max: 30 },
      refresh(300),
    ],
    Component: TeslaHistoryWidget,
  },
  {
    type: 'status', label: 'Online', description: 'Alle koppelingen en gecontroleerde links in één overzicht: groen of rood.', icon: HeartPulse,
    size: { w: 4, h: 4 }, min: { w: 2, h: 2 }, defaults: {},
    fields: [
      { key: 'show', label: 'Tonen', type: 'select', options: [{ value: 'alles', label: 'Alles' }, { value: 'koppelingen', label: 'Alleen koppelingen' }, { value: 'links', label: 'Alleen links' }] },
      { key: 'problemsOnly', label: 'Alleen wat offline is', type: 'checkbox' },
    ],
    Component: StatusWidget,
  },
];

export const widgetDef = (type: string) => WIDGETS.find((w) => w.type === type);

// Groeit de tegel mee met zijn inhoud? Standaard ja, behalve tegels met een vaste hoogte.
export const isAuto = (w: Widget) => (w.settings.autoHeight ?? !widgetDef(w.type)?.fixedHeight) !== false;
export const isAutoWidth = (w: Widget) => !!widgetDef(w.type)?.contentWidth && w.settings.autoWidth !== false;
