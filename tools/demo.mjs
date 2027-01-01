// Dashboard met verzonnen gegevens, voor foto's en om rond te kijken: npm run demo -> http://localhost:3300
// Er wordt niets opgehaald en niets bewaard; er staat niets echts in. Met --fotos maakt hij docs/fotos opnieuw (Playwright nodig).
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const WEB = join(import.meta.dirname, '../dist/web'), G = 1024 ** 3, nu = Date.now(), uur = 3600_000, dag = 24 * uur;
const golf = (i, a, b, s = 0) => a + (b - a) * (0.5 + 0.35 * Math.sin(i / 7 + s) + 0.15 * Math.sin(i / 2.3 + s * 2));
const vandaag = new Date().setHours(0, 0, 0, 0), iso = (t) => new Date(t).toLocaleString('sv').replace(' ', 'T').slice(0, 16);

const INTS = [['pve', 'proxmox', 'Proxmox'], ['cloud', 'proxmox', 'Hetzner'], ['net', 'unifi', 'UniFi'], ['ha', 'homeassistant', 'Home Assistant'], ['bam', 'bambuddy', 'Bambuddy'], ['ag', 'adguard', 'AdGuard Home'], ['spd', 'myspeed', 'MySpeed'], ['nas', 'ugreen', 'NAS'], ['car', 'teslamate', 'TeslaMate'], ['cal', 'ical', 'Afvalkalender']]
  .map(([id, type, name]) => ({ id, type, name, settings: {}, secretsSet: [] }));

const w = (type, x, y, b, h, settings = {}, title) => ({ id: `${type}${x}${y}`, type, x, y, w: b, h, settings, ...(title && { title }) });
const L = (title, x, y, b, items) => w('links', x, y, b, 3, { style: 'cards', items: items.map(([name, icon, description]) => ({ name, icon: `${icon}.svg`, description, href: 'https://example.com', check: true })) }, title);
const layout = { version: 1, theme: { accent: '#507b95', background: '#020d19', blur: 30, glass: 0, radius: 20, wallpaper: 'none', name: 'OnyxDash' }, pages: [
  { id: 'home', name: 'Home', kop: { titel: 'klok', pillen: [{ id: 'k1', soort: 'online' }, { id: 'k2', soort: 'server', integration: 'pve' }, { id: 'k3', soort: 'server', integration: 'cloud' }, { id: 'k4', soort: 'ha', integration: 'ha', entity: 'sensor.temp_woonkamer', naam: 'Binnen' }] }, widgets: [w('clock', 0, 0, 6, 4, { greet: true, date: true }), w('weather', 6, 0, 6, 4, { place: 'Utrecht', lat: 52.09, lon: 5.12 }), w('haclimate', 0, 4, 4, 5, { integration: 'ha', entity: 'climate.woonkamer' }), w('unifiinternet', 8, 4, 4, 7, { integration: 'net' }), w('haenergy', 4, 4, 4, 6, { integration: 'ha' }), w('bambu', 8, 11, 4, 4, { source: 'bambuddy', integration: 'bam', printer: 1 }), w('afval', 0, 9, 4, 5, { count: 5, integration: 'cal' }), w('news', 4, 11, 4, 6, { nos: true, rows: 5 }), w('status', 8, 11, 4, 8, { show: 'alles', fold: true })] },
  { id: 'servers', name: 'Servers', widgets: [w('pvemap', 0, 0, 12, 6, {}, 'Servers'), w('proxmox', 0, 6, 4, 7, { integration: 'pve', showGuests: false, showStorage: true }), w('pveguests', 4, 6, 4, 8, { integration: 'pve', rows: 23 }), w('ugreen', 8, 6, 4, 7, { integration: 'nas', model3d: true }), w('pvegraph', 0, 13, 4, 5, { frame: 'day', integration: 'pve' }), w('pvebackup', 4, 14, 4, 8, { maxDays: 8, integration: 'pve', rows: 8 }), w('nasdisks', 8, 13, 4, 4, { integration: 'nas', hot: 50 })] },
  { id: 'netwerk', name: 'Netwerk', widgets: [w('unifi', 0, 0, 4, 7, { showDevices: true, integration: 'net' }), w('myspeed', 4, 0, 4, 5, { days: 3, integration: 'spd' }), w('adguard', 8, 0, 4, 7, { showTop: true, integration: 'ag' }), w('unificlients', 0, 7, 4, 7, { integration: 'net', sort: 'uptime' }), w('unifiports', 4, 5, 4, 12, { integration: 'net' }), w('adguardtop', 8, 7, 4, 7, { integration: 'ag' })] },
  { id: 'auto', name: 'Auto', widgets: [w('teslacar', 0, 0, 12, 6, { integration: 'car', kleur: 'pearlwhite', wrap: '' }, 'Mijn auto'), w('teslacharge', 0, 6, 4, 3, { integration: 'car' }), w('teslatires', 4, 6, 4, 3, { integration: 'car' }), w('teslaclimate', 8, 6, 4, 3, { integration: 'car' }), w('teslahistory', 0, 9, 4, 3, { integration: 'car' }), w('teslasecurity', 4, 9, 4, 3, { integration: 'car' }), w('teslasoftware', 8, 9, 4, 3, { integration: 'car' })] },
  { id: 'printer', name: '3D-printer', widgets: [w('bambubig', 0, 0, 9, 18, { source: 'bambuddy', integration: 'bam', printer: 1 }), w('printhistory', 9, 0, 3, 14, { integration: 'bam' })] },
  { id: 'diensten', name: 'Diensten', widgets: [L('Smart home', 0, 0, 6, [['Home Assistant', 'home-assistant', 'Domotica'], ['Zigbee2MQTT', 'zigbee2mqtt', 'Zigbee-apparaten'], ['Mealie', 'mealie', 'Recepten']]), L('Media', 6, 0, 6, [['Plex', 'plex', 'Films en series'], ['Jellyfin', 'jellyfin', 'Mediaserver'], ['Immich', 'immich', 'Foto\'s']]), L('Beheer', 0, 3, 6, [['Proxmox', 'proxmox', 'Virtualisatie'], ['Portainer', 'portainer', 'Containers'], ['AdGuard Home', 'adguard-home', 'DNS-filter']]), L('Tools', 6, 3, 6, [['Uptime Kuma', 'uptime-kuma', 'Bewaking'], ['Grafana', 'grafana', 'Grafieken'], ['Gitea', 'gitea', 'Code']])] },
] };

const gast = (node, vmid, name, mem, max, type = 'lxc') => ({ vmid, name, type, node, status: mem ? 'running' : 'stopped', cpu: mem / max / 12, mem: mem * G, maxmem: max * G, uptime: mem ? 23 * 86400 + vmid * 91 : 0, disk: 4 * G, maxdisk: 20 * G });
const THUIS = [[100, 'mediaserver', 1.3, 4], [101, 'homeassistant', 4.1, 6, 'qemu'], [102, 'bestanden', 0.8, 2], [104, 'adguard', 0.3, 1], [105, 'docker', 3.2, 8], [106, 'tunnel', 0.2, 1], [107, 'terminal', 0.7, 2], [109, 'printserver', 1, 2], [115, 'recepten', 0.9, 2], [118, 'minecraft', 0, 6], [121, 'wiki', 0.2, 1], [123, 'dashboard', 0.6, 2]].map(([a, b, c, d, t]) => gast('thuis', a, b, c, d, t));
const CLOUD = [[201, 'website', 0.8, 2], [202, 'nginx', 0.3, 1]].map(([a, b, c, d]) => gast('cloud', a, b, c, d));
const DISKS = [['Harde schijf 1', 'NAS-schijf 4 TB', 41], ['Harde schijf 2', 'NAS-schijf 4 TB', 40], ['M.2 1', 'SSD 1 TB', 44]].map(([name, model, temp], i) => ({ name, model, size: i < 2 ? 4e12 : 1e12, temp, hours: 8200 - i * 900, state: 'ok', standby: false, use: i < 2 ? 'Opslagpool 1' : 'Cache' }));
const KLANTEN = ['Televisie', 'Laptop', 'Telefoon', 'Tablet', 'NAS', 'Keukenspeaker', 'Deurbel', 'Thermostaat', '3D-printer', 'Werkplek', 'Spelcomputer', 'Weerstation'];
const poort = (idx, up, who = [], x = {}) => ({ idx, name: `Port ${idx}`, up, speed: up ? 1000 : 0, uplink: idx === 1, enabled: true, poe: false, poeOn: false, poeW: null, rate: up ? 2e5 * idx : 0, who, whoKind: who.length ? 'client' : null, ...x });
const PRINT = { name: 'P1S', connected: true, state: 'Printen', raw: 'RUNNING', file: 'Kabelhouder', progress: 64, remaining: 47, layer: 122, layers: 190, stage: '', nozzle: 219.8, nozzleTarget: 220, bed: 60.1, bedTarget: 60, chamber: null, hasCover: false, errors: 0, light: true, fans: { part: 80, aux: 30, chamber: 20 }, speed: 2, wifi: -48, door: false, timelapse: false, firmware: '01.11.00.00', nozzleType: 'stainless_steel', nozzleSize: '0.4', trayNow: 1, plateClear: false, ams: [{ id: 0, humidity: 24, temp: 26, trays: ['#FEC600', '#1F86F0', '#F4F6FB', '#E5383B'].map((color, id) => ({ id, type: 'PLA', color, remain: 80 - id * 17 })) }] };
const AUTO = { display_name: 'Model Y', state: 'online', battery_level: 72, usable_battery_level: 72, est_battery_range_km: 371, rated_battery_range_km: 384, charge_limit_soc: 80, charging_state: 'Disconnected', plugged_in: false, locked: true, sentry_mode: true, is_climate_on: false, inside_temp: 19.5, outside_temp: 8, odometer: 12345, version: '2026.44.3', update_available: false, healthy: true, doors_open: false, windows_open: false, trunk_open: false, frunk_open: false, charge_energy_added: 31.4, tpms_pressure_fl: 2.9, tpms_pressure_fr: 2.9, tpms_pressure_rl: 2.9, tpms_pressure_rr: 2.8, latitude: 52.0907, longitude: 5.1214, geofence: 'Thuis' };
const TOP = [['ads.example.com', 1204], ['telemetry.example.net', 911], ['tracking.example.org', 640], ['metrics.example.com', 402], ['pixel.example.net', 318]].map(([domain, count]) => ({ domain, count }));

const OPS = {
  pve: { overview: { nodes: [{ node: 'thuis', status: 'online', cpu: 0.09, mem: 16.4 * G, maxmem: 31 * G, uptime: 41 * 86400 }], guests: THUIS, storage: [{ name: 'local', node: 'thuis', disk: 22 * G, maxdisk: 94 * G }, { name: 'local-lvm', node: 'thuis', disk: 210 * G, maxdisk: 460 * G }, { name: 'nas', node: 'thuis', disk: 1400 * G, maxdisk: 3650 * G }] },
    jobs: [{ id: 'backup-1', schedule: '02:00', storage: 'nas', all: true, vmid: '', comment: '', enabled: true }], rrd: Array.from({ length: 240 }, (_, i) => ({ t: Math.round((nu - (240 - i) * 360_000) / 1000), cpu: golf(i, 0.04, 0.24), mem: golf(i, 0.48, 0.57, 2), netin: golf(i, 4e4, 9e5, 4), netout: golf(i, 2e4, 4e5, 1) })),
    backups: { guests: THUIS.map((g) => ({ vmid: g.vmid, name: g.name, type: g.type, last: Math.round((nu - 14 * uur) / 1000), failed: false })), tasks: [0, 1, 2, 3, 4].map((i) => ({ at: Math.round((nu - 14 * uur - i * dag) / 1000), end: Math.round((nu - 13.4 * uur - i * dag) / 1000), ok: true, running: false, status: 'OK' })) } },
  cloud: { overview: { nodes: [{ node: 'cloud', status: 'online', cpu: 0.05, mem: 2.1 * G, maxmem: 7.6 * G, uptime: 12 * 86400 }], guests: CLOUD, storage: [{ name: 'local-lvm', node: 'cloud', disk: 9 * G, maxdisk: 49 * G }] }, jobs: [], rrd: [], backups: { guests: [], tasks: [] } },
  net: { internet: { status: 'ok', online: true, isp: 'Provider', gw: 'Gateway', gwCpu: 6, gwMem: 53, gwUptime: 36 * 86400, latency: 5, availability: 100, uptime: 36 * 86400, drops: 0, rx: 4.1e5, tx: 3.6e6, clients: 24, speedtest: null, monitors: [{ target: '1.1.1.1', type: 'icmp', latency: 5, availability: 100 }, { target: '8.8.8.8', type: 'icmp', latency: 7, availability: 100 }] },
    overview: { status: 'ok', isp: 'Provider', latency: 5, uptime: 36 * 86400, down: 3.6e6, up: 4.1e5, speedtest: null, wifiClients: 15, lanClients: 9, guests: 0, devices: [['Gateway', 'udm'], ['Switch woonkamer', 'usw'], ['Switch studeerkamer', 'usw'], ['Wifi beneden', 'uap'], ['Wifi boven', 'uap']].map(([name, type]) => ({ name, type, model: '', online: true })) },
    clients: KLANTEN.map((name, i) => ({ name, wired: i % 3 === 0, bytes: 4e9 / (i + 1), rate: 9e5 / (i + 1), uptime: (i + 1) * 40000 })),
    ports: [['Switch woonkamer', ['', 'Televisie', 'Spelcomputer', 'Wifi beneden']], ['Switch studeerkamer', ['', 'Werkplek', 'NAS', 'Wifi boven', 'Hue-bridge']]].map(([name, l], s) => ({ id: `s${s}`, name, model: 'US8', type: 'usw', online: true, ports: Array.from({ length: 8 }, (_, i) => poort(i + 1, i < l.length, l[i] ? [l[i]] : [])) })) },
  ha: { states: [{ id: 'climate.woonkamer', name: 'Woonkamer', domain: 'climate', state: 'heat', area: '', unit: '', attrs: { temperature: 20.5, current_temperature: 20.1, hvac_modes: ['off', 'heat', 'auto'], hvac_action: 'heating', preset_mode: 'home', preset_modes: ['away', 'home', 'sleep'], current_humidity: 52, min_temp: 5, max_temp: 25, target_temp_step: 0.5, temperature_unit: '°C' } }, { id: 'sensor.temp_woonkamer', name: 'Temperatuur woonkamer', domain: 'sensor', state: '20.6', area: 'Woonkamer', unit: '°C', attrs: { device_class: 'temperature' } }, { id: 'sensor.vocht', name: 'Vocht badkamer', domain: 'sensor', state: '58', area: 'Badkamer', unit: '%', attrs: { device_class: 'humidity' } }], entities: [{ id: 'sensor.temp_woonkamer', name: 'Temperatuur woonkamer', domain: 'sensor', state: '20.6', area: 'Woonkamer', unit: '°C', attrs: { device_class: 'temperature' } }, { id: 'sensor.vocht', name: 'Vocht badkamer', domain: 'sensor', state: '58', area: 'Badkamer', unit: '%', attrs: { device_class: 'humidity' } }],
    energy: { power: 412, produced: 0, use: 6.4, ret: 0, gas: 1.2, series: { power: Array.from({ length: 67 }, (_, i) => Math.round(golf(i, 180, 900))), produced: [] }, missing: [] } },
  bam: { printers: [{ id: 1, name: 'P1S', model: 'P1S' }], status: PRINT, history: ['Kabelhouder', 'Plantenpot', 'Telefoonstandaard', 'Haakje', 'Lampenkap', 'Doosje', 'Boekensteun', 'Sleutelhanger'].map((name, i) => ({ id: i, name, status: i === 5 ? 'failed' : 'completed', at: new Date(nu - (i + 1) * 1.3 * dag).toISOString(), printer: 1, objects: null, layers: 120, layerHeight: 0.2, cost: null, runs: 1, model: '', thumb: false, seconds: 3600 * (2 + (i % 4)), grams: 40 + i * 12, type: 'PLA', color: null })) },
  ag: { stats: { queries: 24810, blocked: 5210, ms: 4, top: TOP, enabled: true, pausedFor: 0 }, top: { queried: TOP.map((t, i) => ({ domain: ['nieuws', 'video', 'muziek', 'kaarten', 'mail'][i] + '.example.com', count: t.count })), blocked: TOP, queries: 24810, blockedTotal: 5210 } },
  spd: { tests: Array.from({ length: 24 }, (_, i) => ({ at: new Date(nu - i * 3 * uur).toISOString(), down: golf(i, 860, 940), up: golf(i, 88, 104, 2), ping: 5 + (i % 3) })) },
  nas: { overview: { name: 'NAS', model: 'DXP2800', version: '1.22', uptime: 9 * 86400, cpu: 8, mem: 22, cpuTemp: 52, rx: 1.2e6, tx: 4.1e6, volumes: [{ name: 'Volume 1', total: 3.9e12, used: 1.45e12, state: 'ok' }], disks: DISKS }, disks: DISKS },
  car: { car: AUTO, history: { points: Array.from({ length: 60 }, (_, i) => ({ t: nu - (60 - i) * 2.8 * uur, battery: Math.round(golf(i, 38, 80)), range: 300 })), sessions: [{ start: nu - 20 * uur, end: nu - 17 * uur, from: 41, to: 80, max: 11, kwh: 31.4 }], since: nu - 7 * dag } },
  cal: { events: ['Papier', 'Groente en fruit', 'Plastic', 'Restafval', 'Papier'].map((title, i) => ({ title, allDay: true, location: '', start: vandaag + (i * 4 + 1) * dag, end: vandaag + (i * 4 + 2) * dag })) },
};
const uren = Array.from({ length: 144 }, (_, i) => i), dagen = [0, 1, 2, 3, 4, 5];
const weer = { latitude: 52.09, longitude: 5.12, utc_offset_seconds: 3600, timezone: 'Europe/Amsterdam', current: { time: iso(nu), temperature_2m: 14, apparent_temperature: 13, weather_code: 2, wind_speed_10m: 12, relative_humidity_2m: 68, is_day: 1 }, hourly: { time: uren.map((i) => iso(vandaag + i * uur)), temperature_2m: uren.map((i) => Math.round(golf(i, 9, 17))), precipitation_probability: uren.map((i) => (i * 7) % 50), weather_code: uren.map((i) => [1, 2, 3, 61][(i >> 3) % 4]) },
  daily: { time: dagen.map((i) => iso(vandaag + i * dag).slice(0, 10)), weather_code: [2, 1, 61, 3, 0, 2], temperature_2m_max: [16, 18, 14, 15, 19, 17], temperature_2m_min: [8, 9, 10, 7, 8, 9], precipitation_probability_max: [10, 5, 80, 30, 0, 15], sunrise: dagen.map((i) => iso(vandaag + i * dag + 7 * uur)), sunset: dagen.map((i) => iso(vandaag + i * dag + 19 * uur)) } };
const nieuws = { errors: [], items: ['Nieuw fietspad geopend langs het kanaal', 'Museum breidt collectie uit met honderd werken', 'Weer: zachte dagen met af en toe zon', 'Vrijwilligers planten duizend bomen in het park', 'Bibliotheek voortaan ook op zondag open'].map((title, i) => ({ title, link: 'https://example.com', date: nu - (i + 1) * 0.7 * uur, image: null, source: 'Nieuws' })) };

function api(url, body) {
  const p = url.pathname.slice(5);
  if (p === 'auth/state') return { setup: false, loggedIn: true, local: true, tweefa: { aan: true, over: 10 } };
  if (p === 'layout') return layout;
  if (p === 'integrations') return INTS;
  if (p === 'integrations/status') return Object.fromEntries(INTS.map((i) => [i.id, { ok: true, message: 'Verbonden' }]));
  if (p === 'watch') return INTS.map((i) => ({ key: `int:${i.id}`, name: i.name, kind: 'koppeling', where: 'Koppelingen', up: true, since: nu - 9 * dag, ms: 8, planned: null, confirmed: false }));
  if (p === 'op') return OPS[body.integration]?.[body.op];
  if (p.startsWith('weather')) return weer;
  if (p.startsWith('news')) return nieuws;
  if (p.startsWith('ping')) return layout.pages.at(-1).widgets.find((x) => p.endsWith(x.id))?.settings.items.map((_, i) => ({ up: true, code: 200, ms: 20 + i * 9 }));
  if (p === 'meta') return [];
}
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.json': 'application/json' };
const PORT = Number(process.env.PORT ?? 3300), HOST = process.env.HOST ?? '127.0.0.1';
const modellen = new Map();
const srv = createServer(async (q, r) => {
  const url = new URL(q.url, 'http://x');
  const eigen = /^\/api\/modellen(?:\/(auto|printer|nas))?$/.exec(url.pathname); // eigen 3D-modellen uitproberen: alleen in het geheugen
  if (eigen) {
    const s = eigen[1];
    if (q.method === 'PUT') { const l = []; for await (const d of q) l.push(d); modellen.set(s, { versie: Date.now(), d: Buffer.concat(l) }); }
    if (q.method === 'DELETE') modellen.delete(s);
    if (s && q.method === 'GET') return void r.writeHead(modellen.has(s) ? 200 : 404).end(modellen.get(s)?.d);
    return void r.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(Object.fromEntries([...modellen].map(([k, v]) => [k, { versie: v.versie, grootte: v.d.length }]))));
  }
  if (url.pathname.startsWith('/api/')) {
    let b = ''; for await (const d of q) b += d;
    const uit = q.method === 'PUT' ? { ok: true } : api(url, b ? JSON.parse(b) : {});
    if (uit === undefined) console.log('geen demo-antwoord:', q.method, url.pathname, b.slice(0, 100));
    r.writeHead(uit === undefined ? 404 : 200, { 'content-type': 'application/json' }).end(JSON.stringify(uit ?? { error: 'Niet in de demo' })); return;
  }
  const f = normalize(join(WEB, decodeURIComponent(url.pathname)));
  const lees = f.startsWith(WEB) && extname(f) ? f : join(WEB, 'index.html');
  try { const d = await readFile(lees); r.writeHead(200, { 'content-type': MIME[extname(lees)] ?? 'application/octet-stream' }).end(d); } catch { r.writeHead(404).end(); }
}).listen(PORT, HOST, () => console.log(`Demo op http://${HOST}:${PORT}`));

if (process.argv.includes('--fotos')) {
  const { createRequire } = await import('node:module'), { chromium } = createRequire(process.env.PLAYWRIGHT ?? import.meta.url)('playwright');
  const b = await chromium.launch({ args: ['--no-sandbox'] }), UIT = join(import.meta.dirname, '../docs/fotos');
  for (const [colorScheme, width, height, lijst] of [['dark', 1440, 1000, layout.pages.map((p) => [p.id, p.name])], ['light', 1440, 1000, [['home-licht', 'Home']]], ['dark', 390, 844, [['telefoon', 'Home']]]]) {
    const p = await (await b.newContext({ viewport: { width, height }, colorScheme, locale: 'nl-NL', timezoneId: 'Europe/Amsterdam', isMobile: width < 800, hasTouch: width < 800, deviceScaleFactor: width < 800 ? 2 : 1 })).newPage();
    p.on('pageerror', (e) => console.log('fout:', e.message));
    await p.goto(`http://127.0.0.1:${PORT}`); await p.waitForTimeout(4000);
    for (const [bestand, tab] of lijst) { if (width > 800) { await p.locator('.tabs .tab, #balk .kies', { hasText: tab }).first().click(); await p.waitForTimeout(7000); } await p.screenshot({ path: join(UIT, `${bestand}.jpg`), type: 'jpeg', quality: 86 }); }
  }
  await b.close(); srv.close(); process.exit();
}
