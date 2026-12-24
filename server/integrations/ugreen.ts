// UGREEN NAS (UGOS Pro): de ongedocumenteerde API van de webinterface op poort 9999.
// Inloggen: POST verify/check geeft een RSA-sleutel in de header x-rsa-token, het wachtwoord gaat
// daarmee versleuteld naar verify/login, dat een token teruggeeft. Daarna alleen GET's om te lezen.
// De SMART-endpoints laten we met rust: die maken slapende schijven wakker.
import { constants, createPublicKey, publicEncrypt, randomUUID } from 'node:crypto';
import { base, req, str, type Ctx, type IntegrationDef } from './types.ts';

const tokens = new Map<string, { token: string; header: boolean }>();
const clientId = randomUUID();
const H = { 'UG-Agent': 'PC/WEB', 'Client-Id': clientId, 'X-Specify-Language': 'nl-NL', accept: 'application/json' };

function rsaKey(raw: string) {
  const buf = raw.includes('BEGIN') ? Buffer.from(raw) : Buffer.from(raw.trim(), 'base64');
  const pem = buf.toString('utf8');
  if (pem.includes('BEGIN')) {
    try { return createPublicKey(pem); } catch { return createPublicKey(pem.replace(/RSA PUBLIC KEY/g, 'PUBLIC KEY')); }
  }
  try { return createPublicKey({ key: buf, format: 'der', type: 'spki' }); } catch { return createPublicKey({ key: buf, format: 'der', type: 'pkcs1' }); }
}

async function login(ctx: Ctx) {
  const url = base(ctx.settings.url), username = str(ctx.settings.username);
  const check = await req(`${url}/ugreen/v1/verify/check`, { body: { username }, headers: H, insecure: true });
  const rsa = check.headers.get('x-rsa-token');
  if (!rsa) {
    const b: any = await check.json().catch(() => null);
    throw new Error(b?.code ? 'Gebruikersnaam geweigerd door de NAS' : 'Geen UGOS Pro-API op dit adres (poort 9999?)');
  }
  const password = publicEncrypt({ key: rsaKey(rsa), padding: constants.RSA_PKCS1_PADDING }, Buffer.from(str(ctx.settings.password))).toString('base64');
  const r: any = await (await req(`${url}/ugreen/v1/verify/login`, { body: { username, password, keepalive: true, otp: false, is_simple: false }, headers: H, insecure: true })).json();
  if (r?.code === 200 && r.data?.token) {
    const t = { token: String(r.data.token), header: !!r.data.auth_type && r.data.auth_type !== 'url' };
    tokens.set(ctx.id, t);
    return t;
  }
  if (r?.data?.enable_otp || r?.data?.token_id) throw new Error('Dit account vraagt een tweestapscode; gebruik een account zonder');
  throw new Error('Gebruikersnaam of wachtwoord geweigerd');
}

async function get(ctx: Ctx, path: string, retried = false): Promise<any> {
  const t = tokens.get(ctx.id) ?? await login(ctx);
  const res = await req(`${base(ctx.settings.url)}${path}?token=${encodeURIComponent(t.token)}`, { headers: t.header ? { ...H, 'X-Ugreen-Token': t.token } : H, insecure: true, timeout: 15_000 });
  const b: any = res.status === 401 ? { code: 1024 } : await res.json();
  if (b.code === 1024 && !retried) { tokens.delete(ctx.id); return get(ctx, path, true); }
  if (b.code !== 200) throw new Error(`NAS gaf code ${b.code}${b.msg ? `: ${b.msg}` : ''}`);
  return b.data ?? null;
}

const n = (v: unknown) => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));
const temp = (v: unknown) => { const x = n(v); return x && x > 0 && x < 200 ? x : null; };
const lastOf = (v: unknown) => (Array.isArray(v) && v.length ? v[v.length - 1] : {}) as any;
const list = (v: any): any[] => (Array.isArray(v?.result) ? v.result : Array.isArray(v) ? v : []);
// Statuscodes zoals de webinterface ze gebruikt.
const POOL = ['ok', 'herstellen', 'gedegradeerd', 'defect'];
const VOL = ['ok', 'waarschuwing', 'gedegradeerd', 'defect'];
const DISK = ['niet gevonden', 'ok', 'waarschuwing', 'kritiek', 'falend', 'vergrendeld'];

export const ugreen: IntegrationDef = {
  type: 'ugreen',
  label: 'UGREEN NAS',
  description: 'CPU, geheugen, temperatuur, volumes en schijven van je NAS, alleen lezen.',
  fields: [
    { key: 'url', label: 'Adres', type: 'url', placeholder: 'bijv. http://192.168.1.107:9999' },
    { key: 'username', label: 'Gebruikersnaam', type: 'text', help: 'Een eigen NAS-account zonder tweestapsverificatie. Zie je geen volumes, dan moet het account beheerder zijn.' },
    { key: 'password', label: 'Wachtwoord', type: 'password', secret: true },
  ],
  async test(ctx) {
    tokens.delete(ctx.id);
    const m = await get(ctx, '/ugreen/v1/sysinfo/machine/common');
    return `Verbonden met ${m?.common?.nas_name ?? 'de NAS'} (${m?.common?.model ?? 'UGREEN'}, UGOS ${m?.common?.system_version ?? '?'})`;
  },
  ops: {
    // Alle schijven met temperatuur, gezondheid en uren in gebruik (uit de schijvenlijst, zonder SMART-opvraag).
    async disks(ctx) {
      return list(await get(ctx, '/ugreen/v2/storage/disk/list')).map((d: any) => ({
        name: d.label || d.name || `Slot ${d.slot}`, model: [d.brand, d.model].filter(Boolean).join(' '), size: n(d.size), temp: temp(d.temperature),
        hours: n(d.power_on_hours), state: DISK[Number(d.status)] ?? 'onbekend', standby: !!d.is_standby, use: str(d.used_for),
      }));
    },
    async overview(ctx) {
      const m = await get(ctx, '/ugreen/v1/sysinfo/machine/common');
      // Na elkaar, niet tegelijk: een kleine NAS bedient ook de webinterface.
      const opt = async (p: string) => get(ctx, p).catch(() => null);
      const st = (await opt('/ugreen/v1/taskmgr/stat/get_all')) ?? (await opt('/ugreen/v1/taskmgr/stat/overview'));
      const pools = await opt('/ugreen/v1/storage/pool/list');
      const disks = await opt('/ugreen/v2/storage/disk/list');
      const ov = st?.overview ?? st ?? {};
      const cpu = lastOf(ov.cpu), mem = lastOf(ov.mem), net = lastOf(ov.net);
      const worst = (a: string[], i: unknown, b: string[], j: unknown) => {
        const x = POOL.indexOf(a[Number(i)] ?? ''), y = VOL.indexOf(b[Number(j)] ?? '');
        return x > 0 ? a[Number(i)] : y > 0 ? b[Number(j)] : x === 0 || y === 0 ? 'ok' : 'onbekend';
      };
      return {
        name: m?.common?.nas_name ?? null, model: m?.common?.model ?? null, version: m?.common?.system_version ?? null,
        uptime: n(m?.common?.run_time),
        cpu: n(cpu.used_percent), mem: n(mem.used_percent),
        cpuTemp: temp(cpu.temp) ?? temp(m?.hardware?.cpu?.[0]?.temperature),
        rx: Array.isArray(ov.net) && ov.net.length ? n(net.recv_rate) : null, tx: Array.isArray(ov.net) && ov.net.length ? n(net.send_rate) : null,
        volumes: pools == null ? null : list(pools).flatMap((p: any) => (p.volumes ?? []).map((v: any) => ({
          name: v.label || v.name || p.label || p.name, total: n(v.total), used: n(v.used), state: worst(POOL, p.status, VOL, v.status),
        }))),
        disks: disks == null ? null : list(disks).map((d: any) => ({
          name: d.label || d.name || d.dev_name || `Slot ${d.slot}`, model: d.model ?? '', size: n(d.size), temp: temp(d.temperature), state: DISK[Number(d.status)] ?? 'onbekend',
        })),
      };
    },
  },
};
