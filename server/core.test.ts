import { createServer } from 'node:http';
import { adguard } from './integrations/services.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { decrypt, encrypt, loadKey } from './secret.ts';
import { checkPassword, hashPassword, makeAuth } from './auth.ts';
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
  const auth = makeAuth(openStore(join(dir, 'a')));
  assert.equal(auth.hasAdmin(), false);
  auth.setAdmin('lang-wachtwoord');
  const t = auth.login('1.2.3.4', 'lang-wachtwoord');
  assert.ok(t && auth.valid(t));
  auth.logout(t!);
  assert.equal(auth.valid(t!), false);
  for (let i = 0; i < 5; i++) auth.login('6.6.6.6', 'fout');
  assert.equal(auth.blocked('6.6.6.6'), true);
  assert.equal(auth.blocked('1.2.3.4'), false);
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
