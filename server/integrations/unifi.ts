import { base, req, str, type Ctx, type IntegrationDef } from './types.ts';

// Eén sessie per koppeling; bij een 401 opnieuw inloggen.
const sessions = new Map<string, { cookie: string; csrf: string }>();

// Na een geweigerde login een kwartier niet opnieuw proberen: UniFi blokkeert een
// account na een paar mislukte pogingen, en elke nieuwe poging houdt dat in stand.
const refused = new Map<string, { at: number; msg: string }>();
const WAIT = 15 * 60_000;

// Nieuwe gegevens opgeslagen: meteen weer mogen proberen.
export function resetUnifi(id: string) {
  refused.delete(id);
  sessions.delete(id);
}

async function login(ctx: Ctx) {
  const s = ctx.settings;
  const prev = refused.get(ctx.id);
  if (prev && Date.now() - prev.at < WAIT) throw new Error(prev.msg);
  const res = await req(`${base(s.url)}/api/auth/login`, {
    body: { username: str(s.username), password: str(s.password) },
    insecure: !s.verifyTls,
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    const msg = /ACCOUNT_LOCKED/.test(body) ? 'Dit Ubiquiti-account is geblokkeerd. Gebruik een lokaal account of een API-sleutel. (Volgende poging over 15 min.)'
      : /LIMIT_REACHED/.test(body) ? 'Te veel inlogpogingen. Volgende poging over 15 min.'
      : res.status === 401 || res.status === 403 ? 'Inloggen geweigerd: klopt de gebruikersnaam en het wachtwoord? (Volgende poging over 15 min.)'
      : `Inloggen mislukt (${res.status})`;
    if (res.status === 401 || res.status === 403 || res.status === 429) refused.set(ctx.id, { at: Date.now(), msg });
    throw new Error(msg);
  }
  refused.delete(ctx.id);
  const cookie = res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  const sess = { cookie, csrf: res.headers.get('x-csrf-token') ?? '' };
  sessions.set(ctx.id, sess);
  return sess;
}

const useKey = (ctx: Ctx) => !!str(ctx.settings.apiKey);

async function get(ctx: Ctx, path: string, retry = true): Promise<any[]> {
  const site = encodeURIComponent(str(ctx.settings.site) || 'default');
  let headers: Record<string, string>;
  if (useKey(ctx)) headers = { 'x-api-key': str(ctx.settings.apiKey) };
  else {
    const sess = sessions.get(ctx.id) ?? (await login(ctx));
    headers = { cookie: sess.cookie, 'x-csrf-token': sess.csrf };
  }
  const res = await req(`${base(ctx.settings.url)}/proxy/network/api/s/${site}/${path}`, { insecure: !ctx.settings.verifyTls, headers });
  if (res.status === 401 && useKey(ctx)) throw new KeyOnlyIntegration();
  if (res.status === 401 && retry && !useKey(ctx)) {
    sessions.delete(ctx.id);
    return get(ctx, path, false);
  }
  if (!res.ok) throw new Error(`UniFi gaf ${res.status}`);
  return ((await res.json()) as { data: any[] }).data;
}

// Met een API-sleutel werken de klassieke statistieken soms niet; dan de officiële integratie-API.
class KeyOnlyIntegration extends Error {}

async function integ(ctx: Ctx, path: string): Promise<any> {
  const res = await req(`${base(ctx.settings.url)}/proxy/network/integration/v1${path}`, {
    insecure: !ctx.settings.verifyTls, headers: { 'x-api-key': str(ctx.settings.apiKey) },
  });
  if (res.status === 401 || res.status === 403) throw new Error('API-sleutel geweigerd');
  if (!res.ok) throw new Error(`UniFi gaf ${res.status}`);
  return res.json();
}

async function viaIntegration(ctx: Ctx) {
  const sites = (await integ(ctx, '/sites')).data as any[];
  const want = str(ctx.settings.site) || 'default';
  const site = sites.find((x) => x.internalReference === want || x.name === want) ?? sites[0];
  if (!site) throw new Error('Geen site gevonden');
  const [devices, clients] = await Promise.all([integ(ctx, `/sites/${site.id}/devices?limit=200`), integ(ctx, `/sites/${site.id}/clients?limit=200`)]);
  const cl = (clients.data ?? []) as any[];
  return {
    status: 'ok', isp: '', latency: null, uptime: null, down: null, up: null, speedtest: null, limited: true,
    wifiClients: cl.filter((c) => c.type === 'WIRELESS').length,
    lanClients: cl.filter((c) => c.type === 'WIRED').length,
    guests: 0,
    devices: ((devices.data ?? []) as any[]).map((d) => ({ name: d.name || d.model, type: '', model: d.model, online: d.state === 'ONLINE' })),
  };
}

export const unifi: IntegrationDef = {
  type: 'unifi',
  label: 'UniFi',
  description: 'Internet, wifi, clients en apparaten van je UniFi-console.',
  fields: [
    { key: 'url', label: 'Adres van de console', type: 'url', placeholder: 'bijv. https://192.168.1.1' },
    { key: 'apiKey', label: 'API-sleutel (aanbevolen)', type: 'password', secret: true, help: 'Maak je in UniFi Network onder Instellingen, Control Plane, Integraties. Dan zijn gebruikersnaam en wachtwoord niet nodig.' },
    { key: 'username', label: 'Of: gebruikersnaam (lokaal account, geen Ubiquiti-cloudaccount)', type: 'text' },
    { key: 'password', label: 'Wachtwoord', type: 'password', secret: true },
    { key: 'site', label: 'Site', type: 'text', placeholder: 'bijv. default' },
    { key: 'verifyTls', label: 'Certificaat controleren', type: 'checkbox' },
  ],
  async test(ctx) {
    sessions.delete(ctx.id);
    refused.delete(ctx.id);
    try {
      const devices = await get(ctx, 'stat/device-basic');
      return `Verbonden, ${devices.length} apparaten gevonden`;
    } catch (e) {
      if (!(e instanceof KeyOnlyIntegration)) throw e;
      const r = await viaIntegration(ctx);
      return `Verbonden via de integratie-API, ${r.devices.length} apparaten (internetsnelheid is zo niet beschikbaar)`;
    }
  },
  ops: {
    // Internetverbinding: provider, latency, beschikbaarheid, speedtest en verkeer nu. Geen IP-adressen.
    async internet(ctx) {
      const h = await get(ctx, 'stat/health');
      const wan = h.find((x) => x.subsystem === 'wan') ?? {}, www = h.find((x) => x.subsystem === 'www') ?? {};
      const up = wan.uptime_stats?.WAN ?? {};
      const IP = /^[\d.:]+$/;
      return {
        status: wan.status ?? 'unknown', online: www.status === 'ok', isp: str(wan.isp_name), gw: str(wan.gw_name),
        gwCpu: Number(wan['gw_system-stats']?.cpu) || null, gwMem: Number(wan['gw_system-stats']?.mem) || null, gwUptime: Number(wan['gw_system-stats']?.uptime) || null,
        latency: www.latency ?? up.latency_average ?? null, availability: up.availability ?? null, uptime: www.uptime ?? up.uptime ?? null, drops: www.drops ?? null,
        rx: wan['rx_bytes-r'] ?? 0, tx: wan['tx_bytes-r'] ?? 0, clients: wan.num_sta ?? null,
        speedtest: www.speedtest_lastrun ? { at: www.speedtest_lastrun, down: www.xput_down, up: www.xput_up, ping: www.speedtest_ping, ok: www.speedtest_status === 'Success' } : null,
        monitors: [...(up.monitors ?? []), ...(up.alerting_monitors ?? [])].map((m: any) => ({
          target: IP.test(str(m.target)) ? (m.type === 'dns' ? 'DNS van je provider' : 'gateway van je provider') : str(m.target), type: m.type, latency: m.latency_average, availability: m.availability,
        })),
      };
    },
    // Access points met hun radio's, en per wifinetwerk hoeveel apparaten er op zitten.
    async wifi(ctx) {
      const [dev, wlans] = await Promise.all([get(ctx, 'stat/device'), get(ctx, 'rest/wlanconf').catch(() => [] as any[])]);
      const BAND: Record<string, string> = { ng: '2,4 GHz', na: '5 GHz', '6e': '6 GHz', '6g': '6 GHz' };
      const aps = dev.filter((d: any) => (d.radio_table_stats ?? []).length);
      const ssid = new Map<string, { name: string; sta: number; bands: Set<string> }>();
      for (const w of wlans) if (w.enabled !== false) ssid.set(w.name, { name: w.name, sta: 0, bands: new Set(), hidden: !!w.hide_ssid, guest: !!w.is_guest } as any);
      for (const d of aps) for (const v of d.vap_table ?? []) {
        const x: any = ssid.get(v.essid) ?? { name: v.essid, sta: 0, bands: new Set() };
        x.sta += v.num_sta ?? 0; x.bands.add(BAND[v.radio] ?? v.radio); ssid.set(v.essid, x);
      }
      return {
        aps: aps.map((d: any) => ({
          id: d._id, name: d.name || d.model, model: d.model, online: d.state === 1, uptime: d.uptime ?? null,
          sta: (d.radio_table_stats as any[]).reduce((a, r) => a + (r.num_sta ?? 0), 0),
          radios: (d.radio_table_stats as any[]).map((r) => ({ band: BAND[r.radio] ?? r.radio, channel: r.channel, sta: r.num_sta ?? 0, busy: r.cu_total ?? null, satisfaction: r.satisfaction ?? null, power: r.tx_power ?? null })),
        })).sort((a: any, b: any) => a.name.localeCompare(b.name)),
        ssids: [...ssid.values()].map((x: any) => ({ name: x.name, sta: x.sta, bands: [...x.bands], hidden: !!x.hidden, guest: !!x.guest })).sort((a, b) => b.sta - a.sta),
      };
    },
    // Poorten van switches en gateway met wat erop zit. MAC-adressen blijven op de server.
    async ports(ctx) {
      const [dev, sta] = await Promise.all([get(ctx, 'stat/device'), get(ctx, 'stat/sta')]);
      const on = new Map<string, { name: string; kind: string }[]>();
      const add = (mac: string, port: number, x: { name: string; kind: string }) => { const k = `${mac}#${port}`; on.set(k, [...(on.get(k) ?? []), x]); };
      for (const d of dev) if (d.uplink?.uplink_mac && d.uplink.uplink_remote_port) add(d.uplink.uplink_mac, d.uplink.uplink_remote_port, { name: d.name || d.model, kind: d.type });
      for (const c of sta) if (c.is_wired && c.sw_mac && c.sw_port != null && !dev.some((d: any) => d.mac === c.mac)) add(c.sw_mac, c.sw_port, { name: c.name || c.hostname || c.oui || 'Onbekend', kind: 'client' });
      return dev.filter((d: any) => (d.port_table ?? []).length > 2).map((d: any) => ({
        id: d._id, name: d.name || d.model, model: d.model, type: d.type, online: d.state === 1,
        ports: (d.port_table as any[]).filter((p) => p.port_idx != null).sort((a, b) => a.port_idx - b.port_idx).map((p) => {
          const who = on.get(`${d.mac}#${p.port_idx}`) ?? [];
          return {
            idx: p.port_idx, name: p.name ?? '', up: !!p.up, speed: p.speed ?? 0, uplink: !!p.is_uplink, enabled: p.enable !== false,
            poe: !!p.port_poe, poeOn: !!p.port_poe && p.poe_mode !== 'off', poeW: p.poe_power != null ? Number(p.poe_power) : null,
            rate: (p['rx_bytes-r'] ?? 0) + (p['tx_bytes-r'] ?? 0), who: who.map((w) => w.name), whoKind: who[0]?.kind ?? null,
          };
        }),
      }));
    },
    // Alle verbonden clients: alleen naam, verbruik en uptime (bewust geen IP- of MAC-adressen).
    async clients(ctx) {
      const sta = await get(ctx, 'stat/sta');
      return sta.map((c) => ({
        name: c.name || c.hostname || c.oui || 'Onbekend',
        wired: !!c.is_wired,
        bytes: (c.tx_bytes ?? c['wired-tx_bytes'] ?? 0) + (c.rx_bytes ?? c['wired-rx_bytes'] ?? 0),
        rate: (c['tx_bytes-r'] ?? c['wired-tx_bytes-r'] ?? 0) + (c['rx_bytes-r'] ?? c['wired-rx_bytes-r'] ?? 0),
        uptime: c.uptime ?? 0,
      }));
    },
    async overview(ctx) {
      let health: any[], devices: any[];
      try {
        [health, devices] = await Promise.all([get(ctx, 'stat/health'), get(ctx, 'stat/device-basic')]);
      } catch (e) {
        if (e instanceof KeyOnlyIntegration) return viaIntegration(ctx);
        throw e;
      }
      const by = Object.fromEntries(health.map((h) => [h.subsystem, h]));
      const wan = by.wan ?? {};
      return {
        status: wan.status ?? 'unknown',
        isp: wan.isp_name ?? '',
        latency: by.www?.latency ?? null,
        uptime: by.www?.uptime ?? null,
        // ponytail: op de WAN-poort is tx de richting naar binnen (zo telt UniFi het); klopt met de LAN-cijfers
        down: wan['tx_bytes-r'] ?? 0,
        up: wan['rx_bytes-r'] ?? 0,
        speedtest: by.www?.xput_down ? { down: by.www.xput_down, up: by.www.xput_up, ping: by.www.speedtest_ping } : null,
        wifiClients: by.wlan?.num_user ?? 0,
        lanClients: by.lan?.num_user ?? 0,
        guests: (by.wlan?.num_guest ?? 0) + (by.lan?.num_guest ?? 0),
        devices: devices.map((d) => ({ name: d.name || d.model, type: d.type, model: d.model, online: d.state === 1 })),
      };
    },
  },
};
