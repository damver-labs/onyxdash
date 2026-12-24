// Netwerk doorzoeken naar bekende diensten: eerst welke poorten open staan, dan per
// open poort kijken of het antwoord bij een dienst past. Alleen lezen (GET en TCP-verbinding).
import { connect } from 'node:net';
import { req } from './integrations/types.ts';

type Probe = {
  type: string;
  port: number;
  url: (h: string) => string;
  path: string;
  match: (status: number, body: string) => boolean;
  also?: { path: string; match: (status: number, body: string) => boolean };
  needPorts?: number[];
};

const title = (b: string, t: string) => new RegExp(`<title>[^<]*${t}`, 'i').test(b);

export const PROBES: Probe[] = [
  { type: 'proxmox', port: 8006, url: (h) => `https://${h}:8006`, path: '/', match: (_s, b) => b.includes('Proxmox Virtual Environment') },
  { type: 'unifi', port: 443, url: (h) => `https://${h}`, path: '/', match: (_s, b) => title(b, 'UniFi') },
  { type: 'homeassistant', port: 8123, url: (h) => `http://${h}:8123`, path: '/manifest.json', match: (_s, b) => b.includes('Home Assistant') },
  { type: 'bambuddy', port: 8000, url: (h) => `http://${h}:8000`, path: '/', match: (_s, b) => title(b, 'Bambuddy') },
  { type: 'adguard', port: 80, url: (h) => `http://${h}`, path: '/login.html', match: (s, b) => s === 200 && b.includes('safari-pinned-tab'), also: { path: '/control/status', match: (s) => s === 401 } },
  { type: 'metube', port: 8081, url: (h) => `http://${h}:8081`, path: '/', match: (_s, b) => title(b, 'MeTube') },
  { type: 'myspeed', port: 5216, url: (h) => `http://${h}:5216`, path: '/', match: (_s, b) => title(b, 'MySpeed') },
  { type: 'portainer', port: 9443, url: (h) => `https://${h}:9443`, path: '/api/status', match: (_s, b) => /"Version":"[\d.]+","InstanceID"/.test(b) },
  { type: 'zipline', port: 3000, url: (h) => `http://${h}:3000`, path: '/auth/login', match: (_s, b) => title(b, 'Zipline') },
  { type: 'zigbee2mqtt', port: 8080, url: (h) => `http://${h}:8080`, path: '/', match: (_s, b) => title(b, 'Zigbee2MQTT') },
  { type: 'ugreen', port: 9999, url: (h) => `http://${h}:9999`, path: '/ugreen/v1/sysinfo/machine/common', match: (_s, b) => b.includes('"code":1010') && b.includes('Token') },
  { type: 'plex', port: 32400, url: (h) => `http://${h}:32400`, path: '/identity', match: (_s, b) => b.includes('machineIdentifier') },
  { type: 'crafty', port: 8443, url: (h) => `https://${h}:8443`, path: '/api/v2', match: (_s, b) => b.includes('craftycontrol') },
  // Bambu-printer: MQTT (8883) én FTPS (990) open; geen http.
  { type: 'bambulan', port: 990, url: (h) => h, path: '', match: () => true, needPorts: [8883] },
];

const PORTS = [...new Set(PROBES.flatMap((p) => [p.port, ...(p.needPorts ?? [])]))];

export function tcpOpen(host: string, port: number, ms = 700): Promise<boolean> {
  return new Promise((resolve) => {
    const s = connect({ host, port });
    const end = (v: boolean) => { s.destroy(); resolve(v); };
    s.setTimeout(ms, () => end(false));
    s.once('connect', () => end(true));
    s.once('error', () => end(false));
  });
}

export async function pool<T>(items: T[], n: number, fn: (t: T) => Promise<void>) {
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) await fn(items[i++]); }));
}

async function get(url: string) {
  try {
    const r = await req(url, { insecure: true, timeout: 3000 });
    return { status: r.status, body: (await r.text()).slice(0, 20_000) };
  } catch {
    return null;
  }
}

export type Found = { type: string; host: string; url: string };

// subnets: bijvoorbeeld ["192.168.1"]; elk wordt .1 t/m .254 doorzocht.
export async function discover(subnets: string[]): Promise<Found[]> {
  const open = new Set<string>();
  const targets = subnets.flatMap((n) => Array.from({ length: 254 }, (_, i) => `${n}.${i + 1}`)).flatMap((h) => PORTS.map((p) => ({ h, p })));
  await pool(targets, 128, async ({ h, p }) => { if (await tcpOpen(h, p)) open.add(`${h}:${p}`); });

  const found: Found[] = [];
  const checks = PROBES.flatMap((pr) => [...open].filter((k) => k.endsWith(`:${pr.port}`)).map((k) => ({ pr, h: k.slice(0, k.lastIndexOf(':')) })));
  await pool(checks, 24, async ({ pr, h }) => {
    if (pr.needPorts?.some((p) => !open.has(`${h}:${p}`))) return;
    if (pr.path) {
      const r = await get(pr.url(h) + pr.path);
      if (!r || !pr.match(r.status, r.body)) return;
      if (pr.also) {
        const a = await get(pr.url(h) + pr.also.path);
        if (!a || !pr.also.match(a.status, a.body)) return;
      }
    }
    found.push({ type: pr.type, host: h, url: pr.url(h) });
  });
  return found.sort((a, b) => a.type.localeCompare(b.type) || a.host.localeCompare(b.host, undefined, { numeric: true }));
}

// Host uit de instellingen van een koppeling (url of host).
export function hostOf(settings: Record<string, unknown>): string {
  const u = String(settings.url ?? settings.host ?? '').trim();
  if (!u) return '';
  try { return new URL(/^[a-z]+:\/\//i.test(u) ? u : `http://${u}`).hostname; } catch { return ''; }
}

// De poort waarop een koppeling bereikbaar hoort te zijn (voor de snelle "staat hij er nog?"-check).
export function portOf(type: string, settings: Record<string, unknown>): number | null {
  const pr = PROBES.find((p) => p.type === type);
  if (!pr) return null;
  if (type === 'bambulan') return 8883;
  try {
    const u = new URL(String(settings.url));
    return Number(u.port) || (u.protocol === 'https:' ? 443 : 80);
  } catch {
    return pr.port;
  }
}

// Valt minuut-van-de-dag `now` op weekdag `day` (0 = zondag) in het venster van "HH:MM" tot "HH:MM"?
// Een venster mag over middernacht lopen; `days` zijn de weekdagen waarop het venster begint (leeg = elke dag).
export function inWindow(now: number, from: string, to: string, day = 0, days?: number[]): boolean {
  const hm = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + (m || 0); };
  const a = hm(from), b = hm(to);
  const start = a <= b ? (now >= a && now < b ? day : null) : now >= a ? day : now < b ? (day + 6) % 7 : null;
  return start !== null && (!days?.length || days.includes(start));
}
