import { createServer } from 'node:http';
import { adguard } from './integrations/services.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { decrypt, encrypt, loadKey } from './secret.ts';
import { checkPassword, hashPassword, makeAuth } from './auth.ts';
import { autoDicht } from './auto.ts';
import { vzdumpParams } from './integrations/proxmox.ts';
import { maakQr } from './qr.ts';
import { totp } from './tweefa.ts';
import { openStore } from './store.ts';
import { defaultLayout, validLayout } from './layout.ts';
import { SERVICES } from './integrations/homeassistant.ts';

const dir = mkdtempSync(join(tmpdir(), 'dd-'));

test('geheimen gaan heen en terug, en zijn niet leesbaar', () => {
  const key = loadKey(dir);
  const box = encrypt(key, 'mijn-token');
  assert.notEqual(box, 'mijn-token');
  assert.ok(!box.includes('mijn-token'));
  assert.equal(decrypt(key, box), 'mijn-token');
  assert.equal(loadKey(dir).equals(key), true, 'sleutel blijft dezelfde');
  const [iv, tag, data] = box.split('.');
  const flipped = Buffer.from(data, 'base64');
  flipped[0] ^= 1;
  assert.throws(() => decrypt(key, [iv, tag, flipped.toString('base64')].join('.')), 'gewijzigde data wordt geweigerd');
});

test('wachtwoorden en sessies', () => {
  assert.ok(checkPassword('lang-wachtwoord', hashPassword('lang-wachtwoord')));
  assert.ok(!checkPassword('fout', hashPassword('lang-wachtwoord')));
  const store = openStore(join(dir, 'a')), auth = makeAuth(store, loadKey(dir));
  assert.equal(auth.hasAdmin(), false);
  auth.setAdmin('lang-wachtwoord');
  const t = auth.login('1.2.3.4', 'lang-wachtwoord');
  assert.ok(t && auth.valid(t));
  assert.equal(auth.verleng(t!), false, 'net ingelogd: nog niet nodig');
  store.db.prepare('update sessions set expires = ?').run(Date.now() + 5 * 86_400_000);
  assert.equal(auth.verleng(t!), true);
  assert.ok((store.db.prepare('select expires from sessions').get() as { expires: number }).expires > Date.now() + 29 * 86_400_000);
  auth.logout(t!);
  assert.equal(auth.valid(t!), false);
  for (let i = 0; i < 5; i++) auth.login('6.6.6.6', 'fout');
  assert.equal(auth.blocked('6.6.6.6'), true);
  assert.equal(auth.blocked('1.2.3.4'), false);
});

test('2FA: code, backupcode en rem', (t) => {
  assert.equal(totp('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 1), '287082', 'voorbeeld uit RFC 6238');
  t.mock.timers.enable({ apis: ['Date'], now: 1_800_000_000_000 });
  const map = join(dir, 'twee'), store = openStore(map), auth = makeAuth(store, loadKey(dir)), ip = '1.1.1.1', pw = 'lang-wachtwoord';
  const nu = () => Math.floor(Date.now() / 30_000);
  auth.setAdmin(pw);
  const g = auth.nieuw2fa();
  assert.ok(auth.login(ip, pw)!.length > 20, 'nog niet actief zolang de eerste code niet klopt');
  assert.equal(auth.zet2faAan(ip, '000000x'), null);
  const codes = auth.zet2faAan(ip, totp(g, nu()))!;
  assert.equal(codes.length, 10);
  const bewaard = JSON.stringify(store.get('tweefa', null));
  assert.ok(!bewaard.includes(g) && !codes.some((c) => bewaard.includes(c.replace('-', ''))), 'niets leesbaar bewaard');
  assert.equal(auth.login(ip, pw), 'code');
  assert.equal(auth.login(ip, pw, totp(g, nu())), 'code', 'dezelfde code niet twee keer');
  t.mock.timers.tick(30_000);
  assert.ok(auth.valid(auth.login(ip, pw, totp(g, nu()))!));
  assert.ok(auth.valid(auth.login(ip, pw, codes[0].toUpperCase())!));
  assert.equal(auth.login(ip, pw, codes[0]), 'code', 'backupcode werkt één keer');
  assert.equal(auth.tweefa().over, 9);
  assert.equal(auth.login(ip, 'fout', codes[1]), null);
  for (let i = 0; i < 4; i++) auth.login('9.9.9.9', pw, '123');
  auth.login('9.9.9.9', pw);
  auth.login('9.9.9.9', pw, '123');
  assert.equal(auth.blocked('9.9.9.9'), true, 'het goede wachtwoord zet de teller niet terug');
  auth.nieuweBackup();
  assert.equal(auth.login(ip, pw, codes[2]), 'code', 'oude backupcodes vervallen');
});

test('back-up nu: instellingen van de taak zoals Proxmox ze wil', () => {
  assert.deepEqual(vzdumpParams({ id: 'x', type: 'vzdump', schedule: 'mon 12:00', node: 'pve', all: 1, mode: 'snapshot', storage: 'nas', fleecing: { enabled: 0 }, 'prune-backups': { 'keep-last': '3' } }),
    { all: 1, mode: 'snapshot', storage: 'nas', fleecing: 'enabled=0' });
});

test('de auto kan niet open via het dashboard', () => {
  const mag = (e: string, s: string) => autoDicht(e.replace('%', 'model_y'), s);
  for (const [e, s] of [['lock.%_doors', 'unlock'], ['lock.%_lock', 'unlock'], ['cover.%_charge_port_door', 'open_cover'], ['cover.auto_frunk', 'open_cover'], ['lock.%_doors', 'open'], ['lock.%_charge_port_latch', 'unlock'], ['cover.%_frunk', 'open_cover'], ['cover.%_trunk', 'close_cover'], ['cover.%_trunk', 'toggle'], ['cover.%_charger_door', 'open_cover'], ['cover.%_windows', 'open_cover'], ['cover.%_windows', 'toggle']]) assert.equal(mag(e, s), false, `${e} ${s}`);
  for (const [e, s] of [['lock.%_doors', 'lock'], ['cover.%_windows', 'close_cover'], ['switch.%_sentry_mode', 'turn_off'], ['button.%_horn', 'press'], ['button.%_flash_lights', 'press'], ['climate.%_hvac_climate_system', 'set_hvac_mode'], ['lock.voordeur', 'unlock'], ['cover.gordijn', 'open_cover']]) assert.equal(mag(e, s), true, `${e} ${s}`);
});

test('QR: alleen het scherm zelf krijgt de sessie, één keer', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_800_000_000_000 });
  const qr = maakQr(), v = qr.nieuw('1.1.1.1')!;
  assert.equal(qr.wacht(v.id, v.geheim), 'wacht');
  assert.equal(qr.kijk(v.id, false), v.code);
  assert.equal(qr.wacht(v.id, v.geheim), 'wacht', 'kijken is nog geen goedkeuren');
  qr.kijk(v.id, true);
  assert.equal(qr.wacht(v.id, 'ander geheim'), 'weg');
  assert.equal(qr.wacht(v.id, v.geheim), 'goed');
  assert.equal(qr.wacht(v.id, v.geheim), 'weg');
  const oud = qr.nieuw('1.1.1.1')!;
  t.mock.timers.tick(181_000);
  assert.equal(qr.kijk(oud.id, true), null, 'verlopen');
  for (let i = 0; i < 10; i++) assert.ok(qr.nieuw('2.2.2.2'));
  assert.equal(qr.nieuw('2.2.2.2'), null);
});

test('indeling wordt gecontroleerd', () => {
  const l = defaultLayout();
  assert.ok(validLayout(l));
  assert.ok(!validLayout({ ...l, theme: { ...l.theme, accent: 'red' } }));
  const dup = structuredClone(l);
  dup.pages[0].widgets.push({ ...dup.pages[0].widgets[0] });
  assert.ok(!validLayout(dup), 'dubbele tegel-id');
  const big = structuredClone(l);
  big.pages[0].widgets[0].w = 13;
  assert.ok(!validLayout(big));
  const kop = (k: unknown) => validLayout({ ...l, pages: [{ ...l.pages[0], kop: k }] });
  assert.ok(kop({ titel: 'klok', lat: 52, lon: 5, pillen: [{ id: 'a', soort: 'server', integration: 'pve' }] }));
  assert.ok(!kop({ titel: 'iets', pillen: [] }));
  assert.ok(!kop({ titel: 'klok', pillen: [{ id: 'a', soort: 'vreemd' }] }));
  assert.ok(kop({ titel: 'klok', pillen: [{ id: 'a', soort: 'online', kant: 'midden' }] }));
  assert.ok(!kop({ titel: 'klok', pillen: [{ id: 'a', soort: 'online', kant: 'boven' }] }));
});

test('Home Assistant: alleen veilige acties', () => {
  assert.ok(SERVICES.light.includes('toggle'));
  assert.equal(SERVICES.homeassistant, undefined);
  assert.equal(SERVICES.shell_command, undefined);
});

test('discover: host en poort uit de instellingen', async () => {
  const { hostOf, portOf } = await import('./discover.ts');
  assert.equal(hostOf({ url: 'https://192.168.1.140:8006/' }), '192.168.1.140');
  assert.equal(hostOf({ host: '192.168.1.88' }), '192.168.1.88');
  assert.equal(hostOf({}), '');
  assert.equal(portOf('proxmox', { url: 'https://192.168.1.140:8006' }), 8006);
  assert.equal(portOf('unifi', { url: 'https://192.168.1.1' }), 443);
  assert.equal(portOf('bambulan', { host: '192.168.1.88' }), 8883);
  assert.equal(portOf('telegram', {}), null);
});

test('gepland-uit-venster over middernacht', async () => {
  const { inWindow } = await import('./discover.ts');
  const at = (h: number, m = 0) => h * 60 + m;
  assert.ok(inWindow(at(23, 30), '22:55', '05:45'));
  assert.ok(inWindow(at(3), '22:55', '05:45'));
  assert.ok(!inWindow(at(5, 45), '22:55', '05:45'));
  assert.ok(!inWindow(at(12), '22:55', '05:45'));
  assert.ok(inWindow(at(10), '09:00', '17:00') && !inWindow(at(17), '09:00', '17:00'));
  // Venster dat vrijdag (5) begint: zaterdag 03:00 hoort erbij, zondag 03:00 niet.
  assert.ok(inWindow(at(3), '22:55', '08:15', 6, [5]) && !inWindow(at(3), '22:55', '08:15', 0, [5]));
  assert.ok(inWindow(at(23), '22:55', '05:45', 1, [1, 2]) && !inWindow(at(23), '22:55', '05:45', 3, [1, 2]));
});

test('AdGuard pauzeren: het antwoord is de tekst OK, geen JSON', async () => {
  let kreeg = '', code = 200;
  const s = createServer((r, a) => { let b = ''; r.on('data', (d) => { b += d; }).on('end', () => { kreeg = `${r.url} ${b}`; a.writeHead(code, { 'content-type': 'text/plain' }).end('OK\n'); }); });
  await new Promise<void>((k) => { s.listen(0, '127.0.0.1', k); });
  const ctx = { id: 'a', settings: { url: `http://127.0.0.1:${(s.address() as { port: number }).port}`, username: 'u', password: 'p' } };
  try {
    assert.deepEqual(await adguard.ops.action(ctx, { action: 'pause', minutes: 5 }), { ok: true });
    assert.equal(kreeg, '/control/protection {"enabled":false,"duration":300000}');
    code = 403;
    await assert.rejects(adguard.ops.action(ctx, { action: 'resume' }), /^Error: 403/);
  } finally { s.close(); s.closeAllConnections(); }
});
