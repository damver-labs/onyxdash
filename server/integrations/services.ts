// Kleinere homelab-diensten: AdGuard, MeTube, MySpeed, Portainer, Zipline en Zigbee2MQTT.
import { FormData, fetch } from 'undici';
import { base, json, req, str, type Ctx, type IntegrationDef } from './types.ts';

/* ---------- AdGuard Home ---------- */

const agKop = (ctx: Ctx) => ({ authorization: `Basic ${Buffer.from(`${str(ctx.settings.username)}:${str(ctx.settings.password)}`).toString('base64')}` });
const ag = <T = any>(ctx: Ctx, path: string) => json<T>(`${base(ctx.settings.url)}/control${path}`, { headers: agKop(ctx) });
// Op een opdracht antwoordt AdGuard met de tekst "OK", geen JSON.
const agZet = async (ctx: Ctx, path: string, body: unknown) => {
  const res = await req(`${base(ctx.settings.url)}/control${path}`, { body, headers: agKop(ctx) });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`.trim());
};

export const adguard: IntegrationDef = {
  type: 'adguard',
  label: 'AdGuard Home',
  description: 'Geblokkeerde verzoeken en de blokkade even pauzeren.',
  fields: [
    { key: 'url', label: 'Adres', type: 'url', placeholder: 'bijv. http://192.168.1.115' },
    { key: 'username', label: 'Gebruikersnaam', type: 'text' },
    { key: 'password', label: 'Wachtwoord', type: 'password', secret: true },
  ],
  async test(ctx) {
    const s = await ag(ctx, '/status');
    return `Verbonden met AdGuard Home ${s.version ?? ''}`.trim();
  },
  ops: {
    async stats(ctx) {
      const [st, s] = await Promise.all([ag(ctx, '/stats'), ag(ctx, '/status')]);
      const top = (st.top_blocked_domains as Record<string, number>[] ?? []).slice(0, 5).map((o) => { const [k, v] = Object.entries(o)[0]; return { domain: k, count: v }; });
      return {
        queries: st.num_dns_queries, blocked: st.num_blocked_filtering, ms: Math.round((st.avg_processing_time ?? 0) * 1000),
        top, enabled: s.protection_enabled, pausedFor: s.protection_disabled_duration ?? 0,
      };
    },
    // Meest opgevraagde en geblokkeerde domeinen over de statistiekperiode van AdGuard (geen clients/IP's).
    async top(ctx) {
      const st = await ag(ctx, '/stats');
      const pairs = (l: Record<string, number>[] = []) => l.slice(0, 15).map((o) => { const [domain, count] = Object.entries(o)[0]; return { domain, count }; });
      return { queried: pairs(st.top_queried_domains), blocked: pairs(st.top_blocked_domains), queries: st.num_dns_queries, blockedTotal: st.num_blocked_filtering };
    },
    async action(ctx, args) {
      const minutes = Number(args.minutes);
      if (args.action === 'resume') await agZet(ctx, '/protection', { enabled: true });
      else if (args.action === 'pause' && [1, 5, 15, 60].includes(minutes)) await agZet(ctx, '/protection', { enabled: false, duration: minutes * 60_000 });
      else throw new Error('Ongeldige actie');
      return { ok: true };
    },
  },
};

/* ---------- MeTube ---------- */

const mt = <T = any>(ctx: Ctx, path: string, body?: unknown) => json<T>(`${base(ctx.settings.url)}/${path}`, { body, timeout: 15_000 });
const unpair = (x: any) => (Array.isArray(x) ? x[1] : x);

export const metube: IntegrationDef = {
  type: 'metube',
  label: 'MeTube',
  description: 'Downloads volgen en een link toevoegen.',
  fields: [{ key: 'url', label: 'Adres', type: 'url', placeholder: 'bijv. http://192.168.1.220:8081' }],
  async test(ctx) {
    await mt(ctx, 'history');
    return 'Verbonden met MeTube';
  },
  ops: {
    async overview(ctx) {
      const [h, p] = await Promise.all([mt(ctx, 'history'), mt(ctx, 'presets').catch(() => ({ presets: [] }))]);
      const slim = (d: any) => ({ id: d.id, title: d.title, status: d.status, percent: d.percent, speed: d.speed, eta: d.eta, msg: d.msg, type: d.download_type });
      return {
        queue: [...(h.queue ?? []), ...(h.pending ?? [])].map(unpair).map(slim),
        done: (h.done ?? []).map(unpair).map(slim).reverse().slice(0, 5),
        presets: p.presets ?? [],
      };
    },
    async action(ctx, args) {
      const url = str(args.url).trim();
      if (!/^https?:\/\//i.test(url)) throw new Error('Plak een volledige link (https://…)');
      const audio = args.kind === 'audio';
      const presets = args.preset ? [str(args.preset)] : [];
      const r = await mt(ctx, 'add', { url, download_type: audio ? 'audio' : 'video', format: audio ? 'mp3' : 'any', quality: 'best', ytdl_options_presets: presets });
      if (r?.status === 'error') throw new Error(str(r.msg) || 'MeTube weigerde de link');
      return { ok: true };
    },
  },
};

/* ---------- MySpeed ---------- */

const ms = <T = any>(ctx: Ctx, path: string, method = 'GET') =>
  json<T>(`${base(ctx.settings.url)}/api${path}`, { method, headers: ctx.settings.password ? { password: str(ctx.settings.password) } : {} });

export const myspeed: IntegrationDef = {
  type: 'myspeed',
  label: 'MySpeed',
  description: 'Snelheidstests van je internet.',
  fields: [
    { key: 'url', label: 'Adres', type: 'url', placeholder: 'bijv. http://192.168.1.143:5216' },
    { key: 'password', label: 'Wachtwoord (als ingesteld)', type: 'password', secret: true },
  ],
  async test(ctx) {
    await ms(ctx, '/speedtests?limit=1');
    return 'Verbonden met MySpeed';
  },
  ops: {
    async tests(ctx, args) {
      const n = Math.min(500, Math.max(1, Number(args.limit) || 72));
      const list = await ms<any[]>(ctx, `/speedtests?limit=${n}`);
      return list.filter((t) => !t.error).map((t) => ({ at: t.created, down: t.download, up: t.upload, ping: t.ping })).reverse();
    },
    async action(ctx) {
      await ms(ctx, '/speedtests/run', 'POST');
      return { ok: true };
    },
  },
};

/* ---------- Portainer ---------- */

const pt = <T = any>(ctx: Ctx, path: string) =>
  json<T>(`${base(ctx.settings.url)}/api${path}`, { insecure: !ctx.settings.verifyTls, headers: { 'x-api-key': str(ctx.settings.apiKey) }, timeout: 20_000 });

// Herstarten geeft 204 zonder inhoud; json() zou daarop vallen.
async function ptPost(ctx: Ctx, path: string) {
  const res = await req(`${base(ctx.settings.url)}/api${path}`, { method: 'POST', insecure: !ctx.settings.verifyTls, headers: { 'x-api-key': str(ctx.settings.apiKey) }, timeout: 60_000 });
  if (!res.ok) throw new Error(res.status === 403 ? 'De API-sleutel mag dit niet' : `${res.status} ${res.statusText}`);
}

export const portainer: IntegrationDef = {
  type: 'portainer',
  label: 'Portainer',
  description: 'Docker-containers per host: status, CPU en geheugen, en herstarten.',
  fields: [
    { key: 'url', label: 'Adres', type: 'url', placeholder: 'bijv. https://192.168.1.196:9443' },
    { key: 'apiKey', label: 'API-sleutel', type: 'password', secret: true, help: 'In Portainer: je profiel (rechtsboven), Access tokens, Add access token.' },
    { key: 'verifyTls', label: 'Certificaat controleren', type: 'checkbox' },
  ],
  async test(ctx) {
    const e = await pt<any[]>(ctx, '/endpoints');
    return `Verbonden met Portainer (${e.length} host${e.length === 1 ? '' : 's'})`;
  },
  ops: {
    async containers(ctx) {
      const eps = await pt<any[]>(ctx, '/endpoints');
      return Promise.all(eps.map(async (e) => {
        const list = await pt<any[]>(ctx, `/endpoints/${e.Id}/docker/containers/json?all=1`).catch(() => null);
        return {
          name: e.Name, online: e.Status === 1 && !!list,
          containers: (list ?? []).map((c) => ({ name: str(c.Names?.[0]).replace(/^\//, ''), state: c.State, status: c.Status, image: c.Image })).sort((a, b) => a.name.localeCompare(b.name)),
        };
      }));
    },
    // CPU en geheugen per draaiende container. Docker meet hiervoor zelf twee keer (ongeveer 1 s).
    async stats(ctx) {
      const eps = await pt<any[]>(ctx, '/endpoints');
      const hosts = await Promise.all(eps.map(async (e) => {
        const list = await pt<any[]>(ctx, `/endpoints/${e.Id}/docker/containers/json`).catch(() => [] as any[]);
        return Promise.all(list.map(async (c) => {
          const st = await pt<any>(ctx, `/endpoints/${e.Id}/docker/containers/${c.Id}/stats?stream=false`).catch(() => null);
          const cpuD = (st?.cpu_stats?.cpu_usage?.total_usage ?? 0) - (st?.precpu_stats?.cpu_usage?.total_usage ?? 0);
          const sysD = (st?.cpu_stats?.system_cpu_usage ?? 0) - (st?.precpu_stats?.system_cpu_usage ?? 0);
          const cpus = st?.cpu_stats?.online_cpus ?? 1;
          const m = st?.memory_stats ?? {};
          const mem = Math.max(0, (m.usage ?? 0) - (m.stats?.inactive_file ?? m.stats?.total_inactive_file ?? 0));
          return {
            host: e.Name, endpoint: e.Id, id: c.Id, name: str(c.Names?.[0]).replace(/^\//, ''), status: c.Status,
            cpu: st && sysD > 0 ? (cpuD / sysD) * cpus * 100 : null, cpus, mem: st ? mem : null, limit: m.limit ?? null,
          };
        }));
      }));
      return hosts.flat();
    },
    async action(ctx, args) {
      if (args.action !== 'restart') throw new Error('Onbekende actie');
      const ep = Number(args.endpoint), id = str(args.id);
      if (!Number.isInteger(ep) || !/^[a-f0-9]{12,64}$/.test(id)) throw new Error('Onbekende container');
      await ptPost(ctx, `/endpoints/${ep}/docker/containers/${id}/restart`);
      return { ok: true };
    },
  },
};

/* ---------- Zipline ---------- */

export const zipline: IntegrationDef = {
  type: 'zipline',
  label: 'Zipline',
  description: 'Bestanden uploaden en de deel-link krijgen.',
  fields: [
    { key: 'url', label: 'Adres', type: 'url', placeholder: 'bijv. http://192.168.1.253:3000' },
    { key: 'publicUrl', label: 'Publiek adres voor links', type: 'url', placeholder: 'bijv. https://zip.example.com', help: 'Leeg: het adres hierboven.' },
    { key: 'token', label: 'API-token', type: 'password', secret: true, help: 'In Zipline: je profiel, Copy token.' },
  ],
  async test(ctx) {
    const u = await json(`${base(ctx.settings.url)}/api/user`, { headers: { authorization: str(ctx.settings.token) } });
    return `Verbonden met Zipline als ${u.user?.username ?? u.username ?? 'gebruiker'}`;
  },
  ops: {
    async files(ctx, args) {
      const take = Math.min(48, Math.max(1, Number(args.take) || 12));
      const r = await json<any>(`${base(ctx.settings.url)}/api/user/files?page=1&perpage=${take}`, { headers: { authorization: str(ctx.settings.token) } });
      return (r.page ?? []).slice(0, take).map((f: any) => ({
        name: f.originalName ?? f.name, type: str(f.type), size: Number(f.size), at: f.createdAt, views: Number(f.views) || 0, locked: !!f.password,
        url: publicLink(ctx, f.url ?? `/u/${f.name}`),
        // Plaatje: het bestand zelf; video: de thumbnail van Zipline als die er is.
        img: f.password ? null : /^image\//.test(f.type) ? publicLink(ctx, `/raw/${encodeURIComponent(f.name)}`) : f.thumbnail?.path ? publicLink(ctx, `/raw/${encodeURIComponent(f.thumbnail.path)}`) : null,
      }));
    },
    async recent(ctx) {
      const r = await json<any>(`${base(ctx.settings.url)}/api/user/recent?take=5`, { headers: { authorization: str(ctx.settings.token) } });
      return (Array.isArray(r) ? r : r.page ?? []).map((f: any) => ({ name: f.originalName ?? f.name, url: publicLink(ctx, f.url ?? `/u/${f.name}`), at: f.createdAt, size: Number(f.size) }));
    },
  },
};

// Links van Zipline wijzen soms naar het interne adres; zet ze om naar het publieke.
function publicLink(ctx: Ctx, link: string) {
  const pub = ctx.settings.publicUrl ? base(ctx.settings.publicUrl) : base(ctx.settings.url);
  if (!/^https?:/.test(link)) return `${pub}${link}`;
  return ctx.settings.publicUrl ? link.replace(/^https?:\/\/[^/]+/, pub) : link;
}

export async function ziplineUpload(ctx: Ctx, name: string, type: string, data: Buffer) {
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(data)], { type: type || 'application/octet-stream' }), name);
  const res = await fetch(`${base(ctx.settings.url)}/api/upload`, {
    method: 'POST', body: form, headers: { authorization: str(ctx.settings.token) }, signal: AbortSignal.timeout(120_000),
  });
  const r: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(str(r.error ?? r.message ?? `${res.status} ${res.statusText}`));
  const url = str(r.files?.[0]?.url);
  if (!url) throw new Error('Zipline gaf geen link terug');
  return { url: publicLink(ctx, url) };
}

/* ---------- Zigbee2MQTT (via de websocket van de frontend, alleen lezen) ---------- */

function z2mSnapshot(url: string): Promise<{ devices: any[]; state: Map<string, any>; avail: Map<string, string> }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${url.replace(/^http/, 'ws')}/api`);
    const state = new Map<string, any>(), avail = new Map<string, string>();
    let devices: any[] | null = null;
    const done = () => { clearTimeout(t); try { ws.close(); } catch { /* al dicht */ } devices ? resolve({ devices, state, avail }) : reject(new Error('Geen apparatenlijst van Zigbee2MQTT')); };
    const t = setTimeout(done, 6_000);
    ws.onmessage = (e) => {
      try {
        const m = JSON.parse(String(e.data));
        if (m.topic === 'bridge/devices') { devices = m.payload; setTimeout(done, 1_500); }
        else if (m.topic.endsWith('/availability')) avail.set(m.topic.slice(0, -13), m.payload?.state ?? m.payload);
        else if (!m.topic.startsWith('bridge/')) state.set(m.topic, m.payload);
      } catch { /* overslaan */ }
    };
    ws.onerror = () => { clearTimeout(t); reject(new Error('Zigbee2MQTT niet bereikbaar')); };
  });
}

export const zigbee: IntegrationDef = {
  type: 'zigbee2mqtt',
  label: 'Zigbee2MQTT',
  description: 'Batterijen, signaal en offline apparaten.',
  fields: [{ key: 'url', label: 'Adres van de frontend', type: 'url', placeholder: 'bijv. http://192.168.1.197:8080' }],
  async test(ctx) {
    const s = await z2mSnapshot(base(ctx.settings.url));
    return `Verbonden met Zigbee2MQTT (${s.devices.filter((d) => d.type !== 'Coordinator').length} apparaten)`;
  },
  ops: {
    async devices(ctx) {
      const s = await z2mSnapshot(base(ctx.settings.url));
      return s.devices.filter((d) => d.type !== 'Coordinator').map((d) => {
        const st = s.state.get(d.friendly_name) ?? {};
        return {
          name: d.friendly_name, model: d.definition?.model ?? '', battery: typeof st.battery === 'number' ? st.battery : null,
          lqi: typeof st.linkquality === 'number' ? st.linkquality : null, online: s.avail.get(d.friendly_name) !== 'offline',
          lastSeen: st.last_seen ? new Date(st.last_seen).getTime() || null : null, power: d.power_source ?? '',
        };
      }).sort((a, b) => a.name.localeCompare(b.name));
    },
  },
};

