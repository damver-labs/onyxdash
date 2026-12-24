// Eenmalig overzetten (bijvoorbeeld vanuit een ander dashboard), zonder in te loggen:
//   docker exec -i onyxdash node server/import.ts < import.json
// import.json: { "layout": {...}, "integrations": [{ "ref": "@proxmox", "type": "proxmox", "name": "...", "settings": {...} }] }
// In de layout mag "@ref" staan waar een koppeling-id hoort; dat wordt het echte id.
// Bestaande koppelingen met dezelfde naam en soort worden bijgewerkt, niet verdubbeld.
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { encrypt, loadKey } from './secret.ts';
import { openStore } from './store.ts';
import { validLayout } from './layout.ts';

const SECRET_KEYS: Record<string, string[]> = {
  proxmox: ['tokenSecret'], unifi: ['password'], homeassistant: ['token'], bambuddy: ['token'], bambulan: ['accessCode'], telegram: ['token'],
};

const DATA = process.env.DATA_DIR ?? './data';
const store = openStore(DATA);
const key = loadKey(DATA);
const input = JSON.parse(readFileSync(0, 'utf8'));

type Stored = { id: string; type: string; name: string; settings: Record<string, unknown>; secrets: Record<string, string> };
const list = store.get<Stored[]>('integrations', []);
const refs = new Map<string, string>();

for (const it of input.integrations ?? []) {
  const secretKeys = SECRET_KEYS[it.type];
  if (!secretKeys) throw new Error(`Onbekende soort: ${it.type}`);
  const settings: Record<string, unknown> = {};
  const secrets: Record<string, string> = {};
  for (const [k, v] of Object.entries(it.settings ?? {})) {
    if (secretKeys.includes(k)) secrets[k] = encrypt(key, String(v));
    else settings[k] = v;
  }
  const prev = list.find((x) => x.type === it.type && x.name === it.name);
  if (prev) Object.assign(prev, { settings, secrets: { ...prev.secrets, ...secrets } });
  else list.push({ id: randomUUID(), type: it.type, name: it.name, settings, secrets });
  refs.set(it.ref, (prev ?? list[list.length - 1]).id);
}
store.set('integrations', list);

if (input.layout) {
  const text = JSON.stringify(input.layout).replace(/"@[a-z0-9_-]+"/gi, (m) => JSON.stringify(refs.get(m.slice(1, -1)) ?? ''));
  const layout = JSON.parse(text);
  if (!validLayout(layout)) throw new Error('Indeling klopt niet');
  store.set('layout', layout);
}
console.log(`Klaar: ${refs.size} koppeling(en), indeling ${input.layout ? 'overgezet' : 'ongewijzigd'}. Herstart de app om verbindingen te starten.`);
