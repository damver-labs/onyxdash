// Echte iPhone-widgets: losse waarden uit de gegevens van een koppeling, die het Scriptable-script zelf tekent.
// Hier alleen de pure stukjes (plat slaan, waarde opzoeken, opmaken), zodat ze los te testen zijn.

// bar: voortgangsbalk (op het vergrendelscherm een ring), van 0 tot max (standaard 100)
// of: toon als % van een ander pad uit dezelfde gegevens (gebruikt/totaal); mul: vermenigvuldigen (fractie 0.1 → 10)
export type NativeItem = { integration: string; op: string; path: string; label: string; unit?: string; bar?: boolean; max?: number; of?: string; mul?: number };
export type NativeWidget = {
  id: string; name: string; items: NativeItem[];
  style?: 'hero' | 'grid' | 'list';          // groot getal + lijst, raster, of alleen een lijst
  accent?: string;                           // eigen kleur, anders de accentkleur van het dashboard
  bg?: 'dark' | 'tint' | 'solid'; bgColor?: string;
  header?: boolean; updated?: boolean;       // naam bovenin, tijd van bijwerken onderin
  refresh?: number;                          // minuten
  url?: string;                              // wat er opent bij tikken
};

// Ops die iets doen in plaats van lezen; die mag een widget nooit aanroepen.
export const WRITE_OPS = new Set(['call', 'action', 'send']);
// Lees-ops die zonder vooraf gekozen lijst niets opleveren (of in een widget geen zin hebben).
export const SKIP_OPS = new Set(['homeassistant.states', 'telegram.chats', 'telegram.feed', 'telegram.messages', 'bambuddy.status']);

// Lijst-items op naam aanspreken i.p.v. op plek, zodat een widget niet verspringt als de volgorde verandert.
// Paden gebruiken "/" omdat namen als sensor.woonkamer zelf punten bevatten.
const keyOf = (y: unknown): string | undefined => {
  if (!y || typeof y !== 'object' || Array.isArray(y)) return undefined;
  const o = y as Record<string, unknown>;
  for (const k of ['entity_id', 'id', 'name']) if ((typeof o[k] === 'string' || typeof o[k] === 'number') && !String(o[k]).includes('/')) return String(o[k]);
  return undefined;
};

// Alle waarden in een stuk JSON als pad → waarde, voor de keuzelijst in de bouwer.
export function flatten(v: unknown, max = 100_000): { path: string; value: string }[] {
  const out: { path: string; value: string }[] = [];
  const walk = (x: unknown, p: string, depth: number) => {
    if (out.length >= max || depth > 6) return;
    if (x === null || typeof x !== 'object') {
      if (p) out.push({ path: p, value: format(x) });
      return;
    }
    const entries = Array.isArray(x) ? x.slice(0, 5000).map((y, i) => [keyOf(y) ?? String(i), y] as const) : Object.entries(x);
    for (const [k, y] of entries) walk(y, p ? `${p}/${k}` : k, depth + 1);
  };
  walk(v, '', 0);
  return out;
}

export function pick(v: unknown, path: string): unknown {
  let x = v;
  for (const k of path.split('/')) {
    if (x === null || typeof x !== 'object') return undefined;
    x = Array.isArray(x) ? (x.find((y) => keyOf(y) === k) ?? x[Number(k)]) : (x as Record<string, unknown>)[k];
  }
  return x;
}

export function format(x: unknown, unit = ''): string {
  if (x === undefined || x === null || x === '') return '–';
  let s: string;
  if (typeof x === 'boolean') s = x ? 'ja' : 'nee';
  else if (typeof x === 'number') s = Number.isInteger(x) ? String(x) : x.toFixed(Math.abs(x) < 10 ? 1 : 0);
  else if (typeof x === 'object') s = Array.isArray(x) ? `${x.length}` : '…';
  else s = String(x).slice(0, 60);
  if (unit === 'B' && typeof x === 'number') return bytes(x);
  return unit ? `${s}${/^[%°]/.test(unit) ? '' : ' '}${unit}` : s;
}

export function bytes(n: number): string {
  const u = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  let i = 0;
  while (Math.abs(n) >= 1000 && i < u.length - 1) { n /= 1000; i++; }
  return `${n.toFixed(n < 10 && i ? 1 : 0)} ${u[i]}`;
}

// Ruwe waarde → wat de widget toont: eventueel als % van een totaal, en/of vermenigvuldigd.
export function derive(data: unknown, i: Pick<NativeItem, 'path' | 'of' | 'mul'>): unknown {
  let raw = pick(data, i.path);
  if (i.of) {
    const total = pick(data, i.of);
    raw = typeof raw === 'number' && typeof total === 'number' && total > 0 ? (raw / total) * 100 : undefined;
  }
  if (i.mul && typeof raw === 'number') raw *= i.mul;
  return raw;
}

// Looptijd in seconden leesbaar maken: 389137 → "4d 12u".
export function duration(sec: number): string {
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60);
  return d ? `${d}d ${h}u` : h ? `${h}u ${m}m` : `${m}m`;
}

const HEX = /^#[0-9a-f]{6}$/i;
const opt = <T,>(v: T | undefined, test: (x: T) => boolean) => v === undefined || test(v);

export function validWidget(w: NativeWidget): boolean {
  const ok = (s: unknown, n: number) => typeof s === 'string' && s.length <= n;
  return !!w && ok(w.id, 40) && ok(w.name, 60) && Array.isArray(w.items) && w.items.length <= 12
    && w.items.every((i) => i && ok(i.integration, 60) && ok(i.op, 40) && !WRITE_OPS.has(i.op.split(':')[0]) && ok(i.path, 200) && i.path !== '' && ok(i.label, 40)
      && opt(i.unit, (u) => ok(u, 10)) && opt(i.bar, (b) => typeof b === 'boolean') && opt(i.max, (m) => typeof m === 'number' && m > 0 && m < 1e9)
      && opt(i.of, (x) => ok(x, 200) && x !== '') && opt(i.mul, (m) => typeof m === 'number' && Number.isFinite(m) && m !== 0 && Math.abs(m) < 1e9))
    && opt(w.style, (x) => ['hero', 'grid', 'list'].includes(x)) && opt(w.accent, (x) => HEX.test(x))
    && opt(w.bg, (x) => ['dark', 'tint', 'solid'].includes(x)) && opt(w.bgColor, (x) => HEX.test(x))
    && opt(w.header, (x) => typeof x === 'boolean') && opt(w.updated, (x) => typeof x === 'boolean')
    && opt(w.refresh, (x) => [5, 10, 15, 30, 60].includes(x)) && opt(w.url, (x) => ok(x, 300) && /^(https?:\/\/|scriptable:\/\/|shortcuts:\/\/|$)/.test(x));
}

export function validWidgets(v: unknown): v is NativeWidget[] {
  return Array.isArray(v) && v.length <= 50 && v.every((w) => validWidget(w));
}

// Fractie 0..1 voor een balk/ring, of null als het geen getal is.
export function fraction(raw: unknown, max = 100): number | null {
  return typeof raw === 'number' && Number.isFinite(raw) ? Math.min(1, Math.max(0, raw / max)) : null;
}
