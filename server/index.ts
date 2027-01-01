import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import cookie from '@fastify/cookie';
import fstatic from '@fastify/static';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { isIP } from 'node:net';
import { join } from 'node:path';
import { makeAuth } from './auth.ts';
import { autoDicht } from './auto.ts';
import { maakQr } from './qr.ts';
import { decrypt, encrypt, loadKey } from './secret.ts';
import { openStore } from './store.ts';
import { registerModellen } from './modellen.ts';
import { defaultLayout, validLayout, type Layout } from './layout.ts';
import { req, type IntegrationDef, type Settings } from './integrations/types.ts';
import { proxmox } from './integrations/proxmox.ts';
import { resetUnifi, unifi } from './integrations/unifi.ts';
import { homeassistant, haPersonPicture } from './integrations/homeassistant.ts';
import { bambuddy, bambuImage } from './integrations/bambuddy.ts';
import { makeTelegram } from './integrations/telegram.ts';
import { makeBambuLan } from './integrations/bambulan.ts';
import { discover, hostOf, inWindow, pool, portOf, tcpOpen, type Found } from './discover.ts';
import { ugreen } from './integrations/ugreen.ts';
import { crafty, plex, plexThumb } from './integrations/media.ts';
import { makeTeslamate, NUM as TESLA_NUM, BOOL as TESLA_BOOL } from './integrations/teslamate.ts';
import { derive, duration, flatten, format, fraction, pick, SKIP_OPS, validWidget, validWidgets, WRITE_OPS, type NativeWidget } from './native.ts';
import { adguard, metube, myspeed, portainer, zigbee, zipline, ziplineUpload } from './integrations/services.ts';
import { fetchText, ical, parseFeed, type NewsItem } from './integrations/feeds.ts';

const DATA = process.env.DATA_DIR ?? './data';
const VERSION = process.env.APP_VERSION ?? 'dev';
const store = openStore(DATA);
const key = loadKey(DATA);
const auth = makeAuth(store, key);
const telegram = makeTelegram(store);
const bambulan = makeBambuLan();
const teslamate = makeTeslamate(store);

const DEFS: Record<string, IntegrationDef> = Object.fromEntries(
  [proxmox, unifi, homeassistant, bambulan.def, bambuddy, telegram.def, adguard, metube, myspeed, portainer, zipline, zigbee, ugreen, plex, crafty, teslamate.def, ical].map((d) => [d.type, d]),
);

/* ---------- koppelingen: geheimen versleuteld, nooit terug naar de browser ---------- */

type Stored = { id: string; type: string; name: string; settings: Settings; secrets: Record<string, string> };

const loadInts = () => store.get<Stored[]>('integrations', []);
let statusCache: { at: number; data: Promise<Record<string, { ok: boolean; message: string }>> } | null = null;
const saveInts = (list: Stored[]) => {
  store.set('integrations', list);
  statusCache = null;
  syncLive();
};

function full(i: Stored): Settings {
  const out: Settings = { ...i.settings };
  for (const [k, box] of Object.entries(i.secrets)) out[k] = decrypt(key, box);
  return out;
}

function redact(i: Stored) {
  return { id: i.id, type: i.type, name: i.name, settings: i.settings, secretsSet: Object.keys(i.secrets) };
}

// Zet invoer uit het formulier om; een leeg geheim veld betekent "laten zoals het is".
function apply(def: IntegrationDef, input: Settings, prev?: Stored): Pick<Stored, 'settings' | 'secrets'> {
  const settings: Settings = {};
  const secrets: Record<string, string> = { ...(prev?.secrets ?? {}) };
  for (const f of def.fields) {
    const v = input[f.key];
    if (f.secret) {
      if (typeof v === 'string' && v !== '') secrets[f.key] = encrypt(key, v);
    } else if (f.type === 'checkbox') settings[f.key] = v === true;
    else settings[f.key] = typeof v === 'string' ? v.trim().slice(0, 500) : '';
  }
  return { settings, secrets };
}

// Koppelingen met een vaste verbinding (Telegram-bots, Bambu direct) bijwerken.
function syncLive() {
  const list = loadInts();
  const of = (type: string) => list.filter((i) => i.type === type).map((i) => ({ id: i.id, settings: full(i) }));
  telegram.sync(of('telegram'));
  bambulan.sync(of('bambulan'));
}

/* ---------- kleine cache zodat meerdere tegels niet dubbel ophalen ---------- */

const cache = new Map<string, { at: number; p: Promise<unknown> }>();
function cached<T>(k: string, ms: number, fn: () => Promise<T>): Promise<T> {
  const hit = cache.get(k);
  if (hit && Date.now() - hit.at < ms) return hit.p as Promise<T>;
  const p = fn();
  cache.set(k, { at: Date.now(), p });
  p.catch(() => cache.delete(k));
  if (cache.size > 500) for (const [ck, v] of cache) if (Date.now() - v.at > 600_000) cache.delete(ck);
  return p;
}

/* ---------- app ---------- */

const app = Fastify({ logger: { level: 'warn' }, bodyLimit: 1_000_000 });
await app.register(cookie);

const clientIp = (r: FastifyRequest) => String(r.headers['cf-connecting-ip'] ?? r.ip);
const isLocal = (r: FastifyRequest) => {
  if (r.headers['cf-connecting-ip'] || r.headers['x-forwarded-for']) return false;
  const ip = r.ip.replace(/^::ffff:/, '');
  return isIP(ip) === 4 ? /^(10\.|127\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip) : ip === '::1' || /^f[cd]/i.test(ip);
};

function setSession(r: FastifyRequest, reply: FastifyReply, token: string) {
  reply.setCookie('dd_sess', token, {
    path: '/', httpOnly: true, sameSite: 'lax', maxAge: auth.maxAge,
    secure: r.headers['x-forwarded-proto'] === 'https' || !!r.headers['cf-connecting-ip'],
  });
}

app.addHook('onRequest', async (r, reply) => {
  reply.header('x-content-type-options', 'nosniff');
  reply.header('referrer-policy', 'same-origin');
  reply.header('x-frame-options', 'DENY');
  // De gevonden route, niet het getypte adres: /%61pi/layout komt ook bij /api/layout uit.
  const url = r.routeOptions.url ?? '';
  if (!url.startsWith('/api/') || url === '/api/health' || url.startsWith('/api/auth/')) return;
  // iPhone-widgets loggen in met hun eigen sleutel, alleen voor /api/widget/
  if (url.startsWith('/api/widget/')) {
    const ip = clientIp(r);
    if (auth.blocked(ip)) return reply.code(429).send({ error: 'Te veel pogingen, probeer het over een kwartier opnieuw' });
    if (auth.widgetKey(ip, String(r.headers['x-widget-key'] ?? ''))) return;
    return reply.code(401).send({ error: 'Widget-sleutel klopt niet' });
  }
  if (!auth.valid(r.cookies.dd_sess)) return reply.code(401).send({ error: 'Niet ingelogd' });
  if (auth.verleng(r.cookies.dd_sess!)) setSession(r, reply, r.cookies.dd_sess!);
});

app.get('/api/health', async () => ({ ok: true, version: VERSION }));

app.get('/api/auth/state', async (r) => ({ setup: !auth.hasAdmin(), loggedIn: auth.valid(r.cookies.dd_sess), local: isLocal(r), tweefa: auth.valid(r.cookies.dd_sess) ? auth.tweefa() : null }));

app.post<{ Body: { password?: string } }>('/api/auth/setup', async (r, reply) => {
  if (auth.hasAdmin()) return reply.code(409).send({ error: 'Er is al een wachtwoord' });
  if (!isLocal(r)) return reply.code(403).send({ error: 'Stel het wachtwoord in vanaf je eigen netwerk' });
  const pw = String(r.body?.password ?? '');
  if (pw.length < 10) return reply.code(400).send({ error: 'Kies minstens 10 tekens' });
  auth.setAdmin(pw);
  setSession(r, reply, auth.login(clientIp(r), pw)!);
  return { ok: true };
});

app.post<{ Body: { password?: string; code?: string } }>('/api/auth/login', async (r, reply) => {
  const ip = clientIp(r);
  if (auth.blocked(ip)) return reply.code(429).send({ error: 'Te veel pogingen, probeer het over een kwartier opnieuw' });
  const code = String(r.body?.code ?? '').trim();
  const token = auth.login(ip, String(r.body?.password ?? ''), code);
  if (!token) return reply.code(401).send({ error: 'Wachtwoord klopt niet' });
  if (token === 'code') return code ? reply.code(401).send({ error: CODE_FOUT }) : { code: true };
  setSession(r, reply, token);
  return { ok: true };
});

/* ---------- inloggen met je telefoon (QR) ---------- */

const qr = maakQr();
app.post('/api/auth/qr', async (r, reply) => (auth.hasAdmin() && qr.nieuw(clientIp(r))) || reply.code(429).send({ error: 'Even wachten en opnieuw proberen.' }));
app.post<{ Body: { id?: string; geheim?: string } }>('/api/auth/qr/wacht', async (r, reply) => {
  const staat = qr.wacht(String(r.body?.id ?? ''), String(r.body?.geheim ?? ''));
  if (staat === 'goed') setSession(r, reply, auth.sessie());
  return { staat };
});
app.post<{ Body: { id?: string; goed?: boolean } }>('/api/qr/kijk', async (r, reply) => {
  const code = qr.kijk(String(r.body?.id ?? ''), r.body?.goed === true);
  return code ? { code } : reply.code(410).send({ error: 'Deze QR-code is verlopen. Scan de nieuwe op het scherm.' });
});

/* ---------- 2FA: eerst wachtwoord, bij vervangen ook een geldige code ---------- */

const CODE_FOUT = 'Deze code klopt niet. Wacht op de volgende code in je app, of gebruik een backupcode die je nog niet gebruikt hebt.';
const TE_VEEL = 'Te veel pogingen, probeer het over een kwartier opnieuw';

app.post<{ Body: { password?: string; code?: string } }>('/api/2fa/nieuw', async (r, reply) => {
  const ip = clientIp(r);
  if (auth.blocked(ip)) return reply.code(429).send({ error: TE_VEEL });
  if (!auth.verify(ip, String(r.body?.password ?? ''))) return reply.code(400).send({ error: 'Wachtwoord klopt niet' });
  if (auth.tweefa().aan && !auth.code(ip, String(r.body?.code ?? ''))) return reply.code(400).send({ error: CODE_FOUT });
  const geheim = auth.nieuw2fa();
  return { geheim, uri: `otpauth://totp/${encodeURIComponent('OnyxDash')}?secret=${geheim}&issuer=${encodeURIComponent('OnyxDash')}` };
});

app.post<{ Body: { code?: string } }>('/api/2fa/aan', async (r, reply) => {
  const ip = clientIp(r);
  if (auth.blocked(ip)) return reply.code(429).send({ error: TE_VEEL });
  const codes = auth.zet2faAan(ip, String(r.body?.code ?? ''));
  return codes ? { codes } : reply.code(400).send({ error: 'Deze code klopt niet. Kijk of de tijd op je telefoon goed staat en probeer de volgende code.' });
});

app.post<{ Body: { code?: string } }>('/api/2fa/backup', async (r, reply) => {
  const ip = clientIp(r);
  if (auth.blocked(ip)) return reply.code(429).send({ error: TE_VEEL });
  if (!auth.code(ip, String(r.body?.code ?? ''))) return reply.code(400).send({ error: CODE_FOUT });
  return { codes: auth.nieuweBackup() };
});

app.post('/api/auth/logout', async (r, reply) => {
  auth.logout(r.cookies.dd_sess);
  reply.clearCookie('dd_sess', { path: '/' });
  return { ok: true };
});

app.post<{ Body: { current?: string; next?: string } }>('/api/password', async (r, reply) => {
  const ip = clientIp(r);
  if (auth.blocked(ip) || !auth.verify(ip, String(r.body?.current ?? ''))) return reply.code(401).send({ error: 'Huidig wachtwoord klopt niet' });
  const next = String(r.body?.next ?? '');
  if (next.length < 10) return reply.code(400).send({ error: 'Kies minstens 10 tekens' });
  auth.setAdmin(next);
  return { ok: true };
});

/* ---------- iPhone-widgets ---------- */

app.get('/api/widgetkey', async () => ({ set: auth.hasWidgetKey() }));
// cf = Cloudflare service token (alleen voor buiten de deur), gaat mee in het gekopieerde script
app.post('/api/widgetkey', async () => ({ key: auth.newWidgetKey(), cf: store.get<{ id: string; secret: string } | null>('widgetCf', null) }));

/* ---------- echte iPhone-widgets: losse waarden uit koppelingen ---------- */

// Velden die een koppeling kan leveren ook als er nu niets is (TeslaMate zonder gekoppelde auto).
const HINTS: Record<string, string[]> = {
  teslamate: ['display_name', 'state', 'charging_state', 'shift_state', 'version', ...TESLA_NUM, ...TESLA_BOOL],
};
const TESLA_STATE: Record<string, string> = { online: 'Wakker', asleep: 'Slaapt', offline: 'Offline', charging: 'Laadt', driving: 'Rijdt', suspended: 'Gaat slapen', updating: 'Update' };
const GUEST_STATE: Record<string, string> = { running: 'Draait', stopped: 'Uit', paused: 'Gepauzeerd', online: 'Online', offline: 'Offline' };
const readOps = (type: string) => Object.keys(DEFS[type]?.ops ?? {}).filter((o) => !WRITE_OPS.has(o) && !SKIP_OPS.has(`${type}.${o}`));
// Printerstatus kan alleen per printer: biedt "status:<id>" aan per printer in Bambuddy.
async function opsOf(i: Stored): Promise<{ op: string; label: string }[]> {
  const ops = readOps(i.type).map((op) => ({ op, label: op }));
  if (i.type === 'bambuddy') {
    const printers = await readOp(i.id, 'printers').catch(() => []) as { id: number; name: string }[];
    for (const p of printers) ops.unshift({ op: `status:${p.id}`, label: `status ${p.name}` });
  }
  return ops;
}
const loadNative = () => store.get<NativeWidget[]>('nativeWidgets', []);

async function readOp(integration: string, op: string): Promise<unknown> {
  const item = loadInts().find((x) => x.id === integration);
  if (!item) throw new Error('Koppeling bestaat niet meer');
  const [name, arg] = op.split(':');
  const fn = DEFS[item.type]?.ops[name];
  if (!fn || WRITE_OPS.has(name) || (SKIP_OPS.has(`${item.type}.${name}`) && !(item.type === 'bambuddy' && name === 'status' && arg))) throw new Error('Onbekende opdracht');
  const args = arg ? { printer: Number(arg) } : {};
  return cached(`${item.id}:${name}:${JSON.stringify(args)}`, 30_000, () => fn({ id: item.id, settings: full(item) }, args));
}

app.get('/api/nativewidgets', async () => ({
  widgets: loadNative(),
  sources: (await Promise.all(loadInts().map(async (i) => ({ id: i.id, name: i.name, type: i.type, ops: await opsOf(i) })))).filter((x) => x.ops.length),
}));
app.put<{ Body: unknown }>('/api/nativewidgets', async (r, reply) => {
  if (!validWidgets(r.body)) return reply.code(400).send({ error: 'Ongeldige widgets' });
  store.set('nativeWidgets', r.body);
  return { ok: true };
});
app.post<{ Body: { integration?: string; op?: string; q?: string } }>('/api/nativewidgets/sample', async (r) => {
  const item = loadInts().find((x) => x.id === r.body?.integration);
  let fields: { path: string; value: string }[] = [];
  let error: string | undefined;
  try { fields = flatten(await readOp(String(r.body?.integration), String(r.body?.op))); } catch (e) { error = friendly(e); }
  const have = new Set(fields.map((f) => f.path));
  for (const h of HINTS[item?.type ?? ''] ?? []) if (!have.has(h)) fields.push({ path: h, value: '–' });
  // zoeken op pad of waarde; maximaal 300 terug, de rest via een preciezere zoekterm
  const q = String(r.body?.q ?? '').trim().toLowerCase().slice(0, 100);
  const hits = q ? fields.filter((f) => f.path.toLowerCase().includes(q) || f.value.toLowerCase().includes(q)) : fields;
  return { fields: hits.slice(0, 300), total: hits.length, error };
});

app.get('/api/widget/native', async () => loadNative().map(({ id, name }) => ({ id, name })));
// Waarden van een widget ophalen en opmaken; per koppeling+op één keer.
async function resolveWidget(w: NativeWidget) {
  const data = new Map<string, Promise<unknown>>();
  const rows = await Promise.all(w.items.map(async (i) => {
    const k = `${i.integration}:${i.op}`;
    if (!data.has(k)) data.set(k, readOp(i.integration, i.op).catch(() => undefined));
    let raw = derive(await data.get(k), i);
    if (i.path === 'state' && typeof raw === 'string' && loadInts().find((x) => x.id === i.integration)?.type === 'teslamate') raw = TESLA_STATE[raw] ?? raw;
    if (/(^|\/)status$/.test(i.path) && typeof raw === 'string') raw = GUEST_STATE[raw] ?? raw;
    const up = /(uptime|run_?time|remaining)$/i.test(i.path) && !i.unit && !i.of && !i.mul;
    return { label: i.label, value: up && typeof raw === 'number' ? duration(raw) : format(raw, i.unit), pct: i.bar ? fraction(raw, i.max) : null };
  }));
  const { items: _items, ...look } = w;
  return { ...look, accent: w.accent ?? store.get<Layout>('layout', defaultLayout()).theme.accent, rows, at: Date.now() };
}

app.get<{ Params: { id: string } }>('/api/widget/native/:id', async (r, reply) => {
  const w = loadNative().find((x) => x.id === r.params.id);
  if (!w) return reply.code(404).send({ error: 'Onbekende widget' });
  return resolveWidget(w);
});
// Voorbeeld op de widgetpagina, ook van een widget die nog niet is opgeslagen.
app.post<{ Body: NativeWidget }>('/api/nativewidgets/preview', async (r, reply) => {
  if (!validWidget(r.body)) return reply.code(400).send({ error: 'Ongeldige widget' });
  return resolveWidget(r.body);
});

/* ---------- layout ---------- */

app.get('/api/layout', async () => store.get<Layout>('layout', defaultLayout()));

app.put<{ Body: unknown }>('/api/layout', async (r, reply) => {
  if (!validLayout(r.body)) return reply.code(400).send({ error: 'Ongeldige indeling' });
  store.set('layout', r.body);
  return { ok: true };
});

/* ---------- koppelingen ---------- */

app.get('/api/meta', async () => Object.values(DEFS).map(({ type, label, description, fields }) => ({ type, label, description, fields })));

app.get('/api/integrations', async () => loadInts().map(redact));

app.post<{ Body: { type?: string; name?: string; settings?: Settings } }>('/api/integrations', async (r, reply) => {
  const def = DEFS[String(r.body?.type)];
  if (!def) return reply.code(400).send({ error: 'Onbekende koppeling' });
  const item: Stored = { id: randomUUID(), type: def.type, name: String(r.body?.name || def.label).slice(0, 60), ...apply(def, r.body?.settings ?? {}) };
  saveInts([...loadInts(), item]);
  return redact(item);
});

app.put<{ Params: { id: string }; Body: { name?: string; settings?: Settings } }>('/api/integrations/:id', async (r, reply) => {
  const list = loadInts();
  const i = list.findIndex((x) => x.id === r.params.id);
  if (i < 0) return reply.code(404).send({ error: 'Niet gevonden' });
  const def = DEFS[list[i].type];
  list[i] = { ...list[i], name: String(r.body?.name || list[i].name).slice(0, 60), ...apply(def, r.body?.settings ?? {}, list[i]) };
  saveInts(list);
  for (const k of cache.keys()) if (k.startsWith(r.params.id)) cache.delete(k);
  resetUnifi(r.params.id);
  return redact(list[i]);
});

app.delete<{ Params: { id: string } }>('/api/integrations/:id', async (r) => {
  saveInts(loadInts().filter((x) => x.id !== r.params.id));
  store.db.prepare('delete from tg where bot = ?').run(r.params.id);
  return { ok: true };
});

// Test zonder op te slaan; met id worden opgeslagen geheimen gebruikt als het veld leeg is.
app.post<{ Body: { id?: string; type?: string; settings?: Settings } }>('/api/integrations/test', async (r, reply) => {
  const prev = r.body?.id ? loadInts().find((x) => x.id === r.body!.id) : undefined;
  const def = DEFS[String(prev?.type ?? r.body?.type)];
  if (!def) return reply.code(400).send({ error: 'Onbekende koppeling' });
  const draft = { id: prev?.id ?? 'test', type: def.type, name: '', ...apply(def, r.body?.settings ?? {}, prev) };
  try {
    return { ok: true, message: await def.test({ id: `test-${draft.id}`, settings: full(draft) }) };
  } catch (e) {
    return { ok: false, message: friendly(e) };
  }
});

// Per koppeling: werkt hij, of moet er nog iets gebeuren? Zelfde test als de knop "Testen", 60 s bewaard.
app.get<{ Querystring: { fresh?: string } }>('/api/integrations/status', async (r) => {
  if (!statusCache || r.query.fresh || Date.now() - statusCache.at > 60_000) {
    statusCache = { at: Date.now(), data: (async () => Object.fromEntries(await Promise.all(loadInts().map(async (i) => {
      const def = DEFS[i.type];
      const empty = def.fields.filter((f) => f.secret && !i.secrets[f.key]).map((f) => f.label.toLowerCase());
      try {
        const message = await Promise.race([def.test({ id: `test-${i.id}`, settings: full(i) }),
          new Promise<never>((_, no) => setTimeout(() => no(new Error('timeout')), 15_000))]);
        return [i.id, { ok: true, message }];
      } catch (e) {
        return [i.id, { ok: false, message: empty.length ? `Nog invullen: ${empty.join(', ')}` : friendly(e) }];
      }
    }))))() };
  }
  return statusCache.data;
});

function friendly(e: unknown): string {
  const code = String((e as { cause?: { code?: string } })?.cause?.code ?? '');
  if (code === 'ERR_SSL_WRONG_VERSION_NUMBER' || code === 'ERR_SSL_PACKET_LENGTH_TOO_LONG') return 'Dit adres gebruikt geen https: probeer http:// aan het begin';
  if (code === 'ECONNREFUSED') return 'Niet bereikbaar: niets luistert op dat adres en die poort';
  if (code === 'EHOSTUNREACH' || code === 'ENETUNREACH') return 'Niet bereikbaar: dat IP-adres antwoordt niet';
  if (code === 'ENOTFOUND') return 'Niet bereikbaar: die naam is onbekend';
  if (code.startsWith('ERR_TLS') || code.includes('CERT')) return 'Certificaat klopt niet: zet "Certificaat controleren" uit';
  const m = String((e as Error)?.message ?? e);
  if (/timeout|aborted/i.test(m)) return 'Geen antwoord (time-out)';
  if (/ECONNREFUSED|fetch failed|ENOTFOUND|EHOSTUNREACH/i.test(m)) return 'Niet bereikbaar';
  if (/^401|^403/.test(m)) return 'Toegang geweigerd: klopt het token of wachtwoord?';
  return m.slice(0, 200);
}

// Home Assistant: alleen apparaten die in een tegel staan mogen bediend worden.
// Van de auto alleen de knoppen die op de Tesla-tegel staan (zie ENTITEIT in web/src/widgets/auto/stand.ts).
const autoEntiteit = (naam: string, e: string) => ['lock.%_doors', 'climate.%_hvac_climate_system', 'cover.%_windows', 'switch.%_sentry_mode', 'button.%_flash_lights', 'button.%_horn'].some((v) => v.replace('%', naam.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_')) === e);
function haAllowed(intId: string, entity: string) {
  const layout = store.get<Layout>('layout', defaultLayout());
  return layout.pages.some((p) => p.widgets.some((w) =>
    w.settings.integration === intId && (
      (w.type === 'homeassistant' && Array.isArray(w.settings.entities) && (w.settings.entities as string[]).includes(entity))
      || (w.type === 'haclimate' && w.settings.entity === entity)))
    || p.widgets.some((w) => w.type === 'teslacar' && w.settings.ha === intId && autoEntiteit(String(w.settings.naam || 'model_y'), entity)));
}

app.post<{ Body: { integration?: string; op?: string; args?: Record<string, unknown> } }>('/api/op', async (r, reply) => {
  const { integration = '', op = '', args = {} } = r.body ?? {};
  const item = loadInts().find((x) => x.id === integration);
  if (!item) return reply.code(404).send({ error: 'Deze koppeling bestaat niet meer. Kies een andere in de instellingen van de tegel.' });
  const ctx = { id: item.id, settings: full(item) };
  try {
    if (item.type === 'telegram' && op === 'send') return await telegram.send(item.id, ctx.settings, Number(args.chat), String(args.text ?? ''));
    if (item.type === 'homeassistant' && op === 'call' && !haAllowed(item.id, String(args.entity))) return reply.code(403).send({ error: 'Dit apparaat staat niet in een tegel' });
    if (item.type === 'homeassistant' && op === 'call' && !autoDicht(String(args.entity), String(args.service))) return reply.code(403).send({ error: 'De auto openen kan niet via het dashboard.' });
    const fn = DEFS[item.type].ops[op];
    if (!fn) return reply.code(400).send({ error: 'Onbekende opdracht' });
    const readOnly = !['call', 'action', 'send'].includes(op);
    return readOnly ? await cached(`${item.id}:${op}:${JSON.stringify(args)}`, 3_000, () => fn(ctx, args)) : await fn(ctx, args);
  } catch (e) {
    return reply.code(500).send({ error: friendly(e) }); // geen 502: Cloudflare vervangt dan de uitleg door een eigen foutpagina
  }
});

app.get<{ Params: { id: string; printer: string; kind: string } }>('/api/bambu/:id/:printer/:kind', async (r, reply) => {
  const item = loadInts().find((x) => x.id === r.params.id && x.type === 'bambuddy');
  const kind = r.params.kind === 'cover' ? 'cover' : r.params.kind === 'archive' ? 'archive' : 'snapshot';
  if (!item) return reply.code(404).send();
  try {
    const res = await bambuImage({ id: item.id, settings: full(item) }, Number(r.params.printer), kind);
    const type = res.headers.get('content-type') ?? '';
    if (!res.ok || !type.startsWith('image/')) return reply.code(502).send();
    reply.header('content-type', type).header('cache-control', kind === 'archive' ? 'private, max-age=86400' : 'no-store');
    return reply.send(Buffer.from(await res.arrayBuffer()));
  } catch {
    return reply.code(502).send();
  }
});

app.get<{ Params: { id: string; entity: string } }>('/api/ha/:id/person/:entity', async (r, reply) => {
  const item = loadInts().find((x) => x.id === r.params.id && x.type === 'homeassistant');
  if (!item) return reply.code(404).send();
  try {
    const res = await haPersonPicture({ id: item.id, settings: full(item) }, r.params.entity);
    const type = res.headers.get('content-type') ?? '';
    if (!res.ok || !type.startsWith('image/')) return reply.code(502).send();
    reply.header('content-type', type).header('cache-control', 'private, max-age=3600');
    return reply.send(Buffer.from(await res.arrayBuffer()));
  } catch {
    return reply.code(502).send();
  }
});

app.get<{ Params: { id: string }; Querystring: { p?: string } }>('/api/plex/:id/thumb', async (r, reply) => {
  const item = loadInts().find((x) => x.id === r.params.id && x.type === 'plex');
  if (!item) return reply.code(404).send();
  try {
    const res = await plexThumb({ id: item.id, settings: full(item) }, String(r.query.p ?? ''));
    const type = res.headers.get('content-type') ?? '';
    if (!res.ok || !type.startsWith('image/')) return reply.code(502).send();
    reply.header('content-type', type).header('cache-control', 'private, max-age=86400');
    return reply.send(Buffer.from(await res.arrayBuffer()));
  } catch {
    return reply.code(502).send();
  }
});

/* ---------- diensten zoeken in het netwerk ---------- */

// Welke /24-netwerken: die van de bestaande koppelingen, plus DISCOVER_SUBNETS (bijv. "192.168.1,10.0.0").
function subnets() {
  const s = new Set((process.env.DISCOVER_SUBNETS ?? '').split(',').map((x) => x.trim()).filter(Boolean));
  for (const i of loadInts()) {
    const h = hostOf(i.settings);
    if (/^(10|192\.168|172\.(1[6-9]|2\d|3[01]))\.\d+\.\d+$/.test(h) || /^10\.\d+\.\d+\.\d+$/.test(h)) s.add(h.split('.').slice(0, 3).join('.'));
  }
  return [...s];
}

let scan: { at: number; p: Promise<Found[]> } | null = null;
const scanNow = (fresh = false) => {
  if (fresh || !scan || Date.now() - scan.at > 60_000) scan = { at: Date.now(), p: discover(subnets()) };
  return scan.p;
};

// Nieuw adres in de instellingen zetten; poort en pad komen van de gevonden dienst.
function moveTo(i: Stored, f: Found): Stored {
  const settings = { ...i.settings };
  if ('host' in settings || i.type === 'bambulan') settings.host = f.host;
  else settings.url = f.url;
  return { ...i, settings };
}

type Plan = Found & { label: string; status: 'bekend' | 'nieuw' | 'verplaatst'; id?: string; name?: string; from?: string };
function plan(found: Found[]): Plan[] {
  const ints = loadInts();
  const used = new Set(ints.map((i) => `${i.type}|${hostOf(i.settings)}`));
  return found.map((f) => {
    const label = DEFS[f.type]?.label ?? f.type;
    const same = ints.find((i) => i.type === f.type && hostOf(i.settings) === f.host);
    if (same) return { ...f, label, status: 'bekend' as const, id: same.id, name: same.name };
    // Een koppeling van dit soort waarvan het oude adres niet meer als deze dienst antwoordt.
    const lost = ints.find((i) => i.type === f.type && !found.some((g) => g.type === i.type && g.host === hostOf(i.settings)));
    if (lost && found.filter((g) => g.type === f.type && !used.has(`${g.type}|${g.host}`)).length === 1)
      return { ...f, label, status: 'verplaatst' as const, id: lost.id, name: lost.name, from: hostOf(lost.settings) };
    return { ...f, label, status: 'nieuw' as const };
  });
}

app.post<{ Body: { fresh?: boolean } }>('/api/discover', async (r) => ({
  subnets: subnets(),
  results: plan(await scanNow(!!r.body?.fresh)),
  log: store.get<unknown[]>('discover-log', []).slice(-10).reverse(),
}));

app.post<{ Body: { items?: { type: string; host: string; id?: string }[] } }>('/api/discover/apply', async (r, reply) => {
  const found = await scanNow();
  const list = loadInts();
  let added = 0, moved = 0;
  for (const it of r.body?.items ?? []) {
    const f = found.find((x) => x.type === it.type && x.host === it.host);
    const def = DEFS[it.type];
    if (!f || !def) continue;
    if (it.id) {
      const i = list.findIndex((x) => x.id === it.id && x.type === f.type);
      if (i >= 0) { list[i] = moveTo(list[i], f); resetUnifi(list[i].id); moved++; }
    } else if (!list.some((x) => x.type === f.type && hostOf(x.settings) === f.host)) {
      const input: Settings = f.type === 'bambulan' ? { host: f.host } : { url: f.url };
      list.push({ id: randomUUID(), type: f.type, name: `${def.label} (${f.host.split('.').pop()})`, ...apply(def, input) });
      added++;
    }
  }
  if (!added && !moved) return reply.code(400).send({ error: 'Niets om toe te voegen' });
  saveInts(list);
  cache.clear();
  return { added, moved };
});

// Elk uur: is een koppeling niet meer bereikbaar, zoek dan of de dienst een ander adres kreeg.
async function autoMove() {
  const list = loadInts();
  const down: Stored[] = [];
  for (const i of list) {
    const port = portOf(i.type, i.settings), h = hostOf(i.settings);
    if (port && h && !(await tcpOpen(h, port, 2000))) down.push(i);
  }
  if (!down.length) return;
  const p = plan(await scanNow(true));
  const log = store.get<unknown[]>('discover-log', []);
  for (const d of down) {
    const m = p.find((x) => x.status === 'verplaatst' && x.id === d.id);
    if (!m) continue;
    const i = list.findIndex((x) => x.id === d.id);
    list[i] = moveTo(list[i], m);
    resetUnifi(d.id);
    log.push({ at: Date.now(), name: d.name, from: m.from, to: m.host });
  }
  saveInts(list);
  store.set('discover-log', log.slice(-50));
  cache.clear();
}
setInterval(() => void autoMove().catch(() => {}), 60 * 60_000).unref();

/* ---------- Zipline: bestand als ruwe body, de server stuurt het door ---------- */

app.register(async (f) => {
  f.addContentTypeParser('*', { parseAs: 'buffer', bodyLimit: 100 * 1024 * 1024 }, (_r, body, done) => done(null, body));
  f.post<{ Params: { id: string }; Querystring: { name?: string } }>('/api/zipline/:id/upload', async (r, reply) => {
    const item = loadInts().find((x) => x.id === r.params.id && x.type === 'zipline');
    if (!item) return reply.code(404).send({ error: 'Deze koppeling bestaat niet meer' });
    const name = String(r.query.name ?? 'bestand').replace(/[\\/\0]/g, '_').slice(0, 200) || 'bestand';
    try {
      return await ziplineUpload({ id: item.id, settings: full(item) }, name, String(r.headers['content-type'] ?? ''), r.body as Buffer);
    } catch (e) {
      return reply.code(500).send({ error: friendly(e) }); // geen 502: Cloudflare vervangt dan de uitleg door een eigen foutpagina
    }
  });
});

/* ---------- weer (Open-Meteo, geen sleutel nodig) ---------- */

const num = (v: unknown, lo: number, hi: number) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= lo && n <= hi ? Math.round(n * 100) / 100 : null;
};

app.get<{ Querystring: { lat?: string; lon?: string } }>('/api/weather', async (r, reply) => {
  const lat = num(r.query.lat, -90, 90);
  const lon = num(r.query.lon, -180, 180);
  if (lat === null || lon === null) return reply.code(400).send({ error: 'Ongeldige locatie' });
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&timezone=auto&forecast_days=6`
    + '&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m,relative_humidity_2m,is_day'
    + '&hourly=temperature_2m,precipitation_probability,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset';
  try {
    return await cached(`weather:${lat}:${lon}`, 600_000, async () => {
      const res = await req(url);
      if (!res.ok) throw new Error(String(res.status));
      return res.json();
    });
  } catch (e) {
    return reply.code(500).send({ error: friendly(e) }); // geen 502: Cloudflare vervangt dan de uitleg door een eigen foutpagina
  }
});

app.get<{ Querystring: { q?: string } }>('/api/geocode', async (r) => {
  const q = String(r.query.q ?? '').trim().slice(0, 80);
  if (q.length < 2) return [];
  const res = await req(`https://geocoding-api.open-meteo.com/v1/search?count=6&language=nl&name=${encodeURIComponent(q)}`);
  const data = (await res.json()) as { results?: any[] };
  return (data.results ?? []).map((x) => ({ name: x.name, region: [x.admin1, x.country].filter(Boolean).join(', '), lat: x.latitude, lon: x.longitude }));
});

/* ---------- bereikbaarheid van links (alleen adressen die in een tegel staan) ---------- */

// Een antwoord onder 500 telt als online (ook een inlogpagina of doorverwijzing).
// Mislukt het, dan na 2 s nog één keer, zodat één trage of gemiste reactie geen rood bolletje geeft.
function pingUrl(url: string) {
  const once = async () => {
    const t = Date.now();
    try {
      const res = await req(url, { insecure: true, timeout: 6_000 });
      await res.body?.cancel();
      return { up: res.status < 500, code: res.status, ms: Date.now() - t };
    } catch {
      return { up: false, code: 0, ms: Date.now() - t };
    }
  };
  return cached(`ping:${url}`, 8_000, async () => {
    const r = await once();
    if (r.up) return r;
    await new Promise((ok) => setTimeout(ok, 2_000));
    return once();
  });
}

/* ---------- bewaking: alles wat het dashboard kent, elke minuut; meldingen via Telegram ---------- */

type Quiet = { label: string; from: string; to: string; days?: number[]; hosts?: string[]; names?: string[] };
type Alerts = { enabled: boolean; bot?: string; chat?: number; backups?: boolean; quiet?: Quiet[] };
type Watch = { key: string; name: string; kind: 'koppeling' | 'link'; where: string; up: boolean | null; since: number; fails: number; alerted: boolean; quiet?: boolean; ms?: number; host?: string; planned?: string | null };
const watch = new Map<string, Watch>();
// Elke 10 s meten; pas melden als iets 5 minuten aan één stuk onbereikbaar is, zodat een korte hapering of herstart geen melding geeft.
const DOWN_MS = 5 * 60_000;
const isDown = (w: Watch, now = Date.now()) => w.up === false && w.fails >= 2 && now - w.since >= DOWN_MS;

// Meldingen die niet weg konden (bijv. omdat het internet zelf weg is) gaan mee met de volgende.
// ponytail: alleen in het geheugen; na een herstart van het dashboard zijn ze weg.
const unsent: string[] = [];
async function alert(text: string) {
  const a = store.get<Alerts>('alerts', { enabled: false });
  if (!a.enabled || !a.bot || !a.chat) return;
  const bot = loadInts().find((i) => i.id === a.bot && i.type === 'telegram');
  if (!bot) return;
  for (const t of [...unsent.splice(0), text]) {
    try {
      await telegram.send(bot.id, full(bot), a.chat, t);
    } catch (e) {
      console.log('melding niet verstuurd:', (e as Error).message);
      if (unsent.length < 20) unsent.push(t.endsWith('(later verstuurd)') ? t : `${t} (later verstuurd)`);
    }
  }
}

function targets() {
  const out: { key: string; name: string; kind: Watch['kind']; where: string; host?: string; check: () => Promise<{ up: boolean; ms?: number }> }[] = [];
  for (const i of loadInts()) {
    const port = portOf(i.type, i.settings), h = hostOf(i.settings);
    if (!port || !h) continue;
    out.push({ key: `int:${i.id}`, name: i.name, kind: 'koppeling', where: 'Koppelingen', host: h, check: async () => { const t = Date.now(); const up = await tcpOpen(h, port, 3000); return { up, ms: Date.now() - t }; } });
  }
  const seen = new Set<string>();
  for (const pg of store.get<Layout>('layout', defaultLayout()).pages) for (const w of pg.widgets) {
    if (w.type !== 'links' || !Array.isArray(w.settings.items)) continue;
    for (const it of w.settings.items as { name?: string; ping?: string; href?: string; check?: boolean }[]) {
      const url = it.check ? String(it.ping || it.href || '') : '';
      if (!/^https?:\/\//.test(url) || seen.has(url)) continue;
      seen.add(url);
      out.push({ key: `link:${url}`, name: String(it.name || url).slice(0, 60), kind: 'link', where: `${pg.name}${w.title ? ` › ${w.title}` : ''}`, check: () => pingUrl(url) });
    }
  }
  return out;
}

const hhmm = (t: number) => new Date(t).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit', timeZone: process.env.TZ || 'Europe/Amsterdam' });
const mins = (ms: number) => (ms < 90_000 ? `${Math.max(10, Math.round(ms / 1000))} s` : ms < 90 * 60_000 ? `${Math.round(ms / 60_000)} min` : `${Math.round(ms / 3_600_000)} uur`);

// Geplande uit-tijden (bijv. de NAS 's nachts): binnen dat venster is weg zijn geen storing.
const localNow = () => { const d = new Date(new Date().toLocaleString('en-US', { timeZone: process.env.TZ || 'Europe/Amsterdam' })); return { min: d.getHours() * 60 + d.getMinutes(), day: d.getDay() }; };
function plannedOff(w: { name: string; host?: string }) {
  const now = localNow();
  for (const q of store.get<Alerts>('alerts', { enabled: false }).quiet ?? []) {
    const hit = (w.host && q.hosts?.includes(w.host)) || q.names?.some((n) => n.toLowerCase() === w.name.toLowerCase());
    if (hit && inWindow(now.min, q.from, q.to, now.day, q.days)) return q.label;
  }
  return null;
}

let watching = false;
async function watchTick() {
  if (watching) return;
  watching = true;
  try {
    const list = targets();
    // Wat in dezelfde ronde uitvalt of terugkomt, gaat samen in één bericht.
    const downNow: Watch[] = [], upNow: { w: Watch; was: number }[] = [];
    const keys = new Set(list.map((t) => t.key));
    for (const k of watch.keys()) if (!keys.has(k)) watch.delete(k);
    await pool(list, 12, async (t) => {
      const r: { up: boolean; ms?: number } = await t.check().catch(() => ({ up: false }));
      const now = Date.now();
      const w = watch.get(t.key) ?? { key: t.key, name: t.name, kind: t.kind, where: t.where, up: null, since: now, fails: 0, alerted: false };
      w.name = t.name; w.where = t.where; w.ms = r.ms; w.host = t.host; w.planned = plannedOff(w);
      if (r.up) {
        if (w.alerted && !w.quiet) upNow.push({ w, was: now - w.since });
        if (w.up !== true) w.since = now;
        w.up = true; w.fails = 0; w.alerted = false; w.quiet = false;
      } else {
        w.fails++;
        // Bij de eerste meting na een herstart niet melden: dan weten we niet sinds wanneer.
        if (w.up !== false) { if (w.up === true) w.since = now; w.up = false; if (w.fails === 1 && !watch.has(t.key)) { w.alerted = true; w.quiet = true; } }
        if (!w.alerted && !w.planned && isDown(w, now)) { w.alerted = true; downNow.push(w); }
      }
      watch.set(t.key, w);
    });
    if (downNow.length) void alert(downNow.length === 1 ? `⚠️ ${downNow[0].name} is niet bereikbaar (sinds ${hhmm(downNow[0].since)}).`
      : `⚠️ Niet bereikbaar sinds ${hhmm(Math.min(...downNow.map((w) => w.since)))}: ${downNow.map((w) => w.name).join(', ')}.`);
    if (upNow.length) void alert(upNow.length === 1 ? `✅ ${upNow[0].w.name} is weer bereikbaar (was ${mins(upNow[0].was)} weg).`
      : `✅ Weer bereikbaar (was ${mins(Math.max(...upNow.map((u) => u.was)))} weg): ${upNow.map((u) => u.w.name).join(', ')}.`);
  } finally {
    watching = false;
  }
}
setInterval(() => void watchTick().catch(() => {}), 10_000).unref();
setTimeout(() => void watchTick().catch(() => {}), 5_000).unref();

// Mislukte Proxmox-back-ups: elk kwartier kijken, één melding per mislukte taak.
async function backupTick() {
  const a = store.get<Alerts>('alerts', { enabled: false });
  if (!a.enabled || a.backups === false) return;
  const seen = store.get<number[]>('alerts-backup-seen', []);
  for (const i of loadInts().filter((x) => x.type === 'proxmox')) {
    const r = await (proxmox.ops.backups({ id: i.id, settings: full(i) }, {}) as Promise<any>).catch(() => null);
    if (!r) continue;
    for (const t of r.tasks as { at: number; ok: boolean; running: boolean }[]) {
      if (t.running || t.ok || seen.includes(t.at) || Date.now() / 1000 - t.at > 2 * 86400) continue;
      seen.push(t.at);
      const bad = (r.guests as { name: string; failed: boolean }[]).filter((g) => g.failed).map((g) => g.name);
      void alert(`⚠️ Proxmox-back-up van ${hhmm(t.at * 1000)} is mislukt${bad.length ? `: ${bad.slice(0, 8).join(', ')}` : ''}.`);
    }
  }
  store.set('alerts-backup-seen', seen.slice(-50));
}
setInterval(() => void backupTick().catch(() => {}), 15 * 60_000).unref();

// TeslaMate: accu en laden zelf bijhouden voor de geschiedenis-tegel.
setInterval(() => void teslamate.tick(loadInts().filter((i) => i.type === 'teslamate').map((i) => ({ id: i.id, settings: full(i) }))).catch(() => {}), 60_000).unref();

app.get('/api/watch', async () => [...watch.values()].map(({ key, name, kind, where, up, since, ms, fails, planned }) => ({ key, name, kind, where, up, since, ms, planned: up === false ? planned ?? null : null, confirmed: !planned && isDown({ up, fails, since } as Watch) }))
  .sort((a, b) => Number(a.up) - Number(b.up) || a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name)));

app.get('/api/alerts', async () => store.get<Alerts>('alerts', { enabled: false }));
app.put<{ Body: Alerts }>('/api/alerts', async (r, reply) => {
  const b = r.body ?? ({} as Alerts);
  const bot = typeof b.bot === 'string' && loadInts().some((i) => i.id === b.bot && i.type === 'telegram') ? b.bot : undefined;
  const chat = Number.isSafeInteger(Number(b.chat)) && Number(b.chat) !== 0 ? Number(b.chat) : undefined;
  if (b.enabled && (!bot || !chat)) return reply.code(400).send({ error: 'Kies een bot en een gesprek' });
  store.set('alerts', { enabled: !!b.enabled, bot, chat, backups: b.backups !== false, quiet: store.get<Alerts>('alerts', { enabled: false }).quiet });
  return { ok: true };
});
app.post('/api/alerts/test', async (_r, reply) => {
  const a = store.get<Alerts>('alerts', { enabled: false });
  const bot = loadInts().find((i) => i.id === a.bot && i.type === 'telegram');
  if (!bot || !a.chat) return reply.code(400).send({ error: 'Kies eerst een bot en een gesprek en sla op' });
  await telegram.send(bot.id, full(bot), a.chat, '🔔 Testmelding van het OnyxDash. Zo ziet een melding eruit.');
  return { ok: true };
});

app.get<{ Params: { widget: string } }>('/api/ping/:widget', async (r, reply) => {
  const layout = store.get<Layout>('layout', defaultLayout());
  const w = layout.pages.flatMap((p) => p.widgets).find((x) => x.id === r.params.widget);
  if (!w || w.type !== 'links') return reply.code(404).send();
  const items = (Array.isArray(w.settings.items) ? w.settings.items : []) as { ping?: string; href?: string; check?: boolean }[];
  const out = await Promise.all(items.map(async (it) => {
    const url = it.check ? String(it.ping || it.href || '') : '';
    if (!/^https?:\/\//.test(url)) return null;
    return pingUrl(url);
  }));
  return out;
});

/* ---------- nieuws: alleen de feeds die in die tegel staan ---------- */

const NEWS_PRESETS: Record<string, string> = {
  nos: 'https://feeds.nos.nl/nosnieuwsalgemeen',
  nostech: 'https://feeds.nos.nl/nosnieuwstech',
  nu: 'https://www.nu.nl/rss/Algemeen',
  tweakers: 'https://tweakers.net/feeds/nieuws.xml',
};

app.get<{ Params: { widget: string } }>('/api/news/:widget', async (r, reply) => {
  const layout = store.get<Layout>('layout', defaultLayout());
  const w = layout.pages.flatMap((p) => p.widgets).find((x) => x.id === r.params.widget);
  if (!w || w.type !== 'news') return reply.code(404).send();
  const own = String(w.settings.custom ?? '').split(/[\s,]+/).filter((u) => /^https?:\/\//i.test(u)).slice(0, 8);
  const urls = [...Object.keys(NEWS_PRESETS).filter((k) => w.settings[k]).map((k) => NEWS_PRESETS[k]), ...own];
  const errors: string[] = [];
  const lists = await Promise.all(urls.map((u) => cached(`news:${u}`, 600_000, async () => parseFeed(await fetchText(u, 'application/rss+xml, application/atom+xml, text/xml')).slice(0, 25))
    .catch((e) => { errors.push(`${new URL(u).hostname}: ${friendly(e)}`); return [] as NewsItem[]; })));
  const items = lists.flat().sort((a, b) => b.date - a.date).slice(0, 60);
  return { items, errors };
});

/* ---------- eigen 3D-modellen ---------- */

registerModellen(app, DATA);

/* ---------- de webapp zelf ---------- */

const web = join(import.meta.dirname, '..', 'dist', 'web');
if (existsSync(web)) {
  await app.register(fstatic, {
    root: web,
    wildcard: false,
    setHeaders: (reply, path) => reply.header('cache-control', path.includes('/assets/') ? 'public, max-age=31536000, immutable' : 'no-store'),
  });
  app.setNotFoundHandler((r, reply) =>
    r.url.startsWith('/api/') ? reply.code(404).send({ error: 'Niet gevonden' }) : reply.header('cache-control', 'no-store').sendFile('index.html'));
}

syncLive();
await app.listen({ port: Number(process.env.PORT ?? 3000), host: '0.0.0.0' });
console.log(`OnyxDash ${VERSION} luistert op ${process.env.PORT ?? 3000}`);
