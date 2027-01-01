// De indeling: pagina's met tegels, plus het uiterlijk. Alles wordt in de browser
// aangepast; de server controleert alleen of de vorm klopt.
export type Widget = {
  id: string;
  type: string;
  title?: string;
  x: number; y: number; w: number; h: number;
  settings: Record<string, unknown>;
};
export type Page = { id: string; name: string; widgets: Widget[]; kop?: Record<string, unknown> };
export type Theme = { accent: string; background: string; blur: number; glass: number; radius: number; wallpaper: string; name: string };
export type Layout = { version: 1; theme: Theme; pages: Page[] };

export const defaultTheme = (): Theme => ({
  accent: '#D7FFE0', background: '#050505', blur: 24, glass: 6, radius: 22, wallpaper: 'aurora', name: '',
});

export function defaultLayout(): Layout {
  return {
    version: 1,
    theme: defaultTheme(),
    pages: [{
      id: 'thuis',
      name: 'Thuis',
      widgets: [
        { id: 'klok', type: 'clock', x: 0, y: 0, w: 4, h: 4, settings: {} },
        { id: 'weer', type: 'weather', x: 4, y: 0, w: 4, h: 4, settings: { place: 'Amsterdam', lat: 52.37, lon: 4.9 } },
        { id: 'zoek', type: 'search', x: 8, y: 0, w: 4, h: 2, settings: { engine: 'google' } },
      ],
    }],
  };
}

const isNum = (v: unknown, lo: number, hi: number) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const isStr = (v: unknown, max: number) => typeof v === 'string' && v.length <= max;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

// De kop bovenaan een pagina: wat er groot staat en welke pillen ernaast.
function validKop(k: unknown) {
  if (!isObj(k) || !['klok', 'stand', 'naam'].includes(k.titel as string) || !Array.isArray(k.pillen) || k.pillen.length > 12) return false;
  if ((k.place !== undefined && !isStr(k.place, 100)) || (k.lat !== undefined && !isNum(k.lat, -90, 90)) || (k.lon !== undefined && !isNum(k.lon, -180, 180))) return false;
  return k.pillen.every((p) => isObj(p) && isStr(p.id, 40) && (p.kant === undefined || ['links', 'midden', 'rechts'].includes(p.kant as string)) && ['online', 'server', 'ha'].includes(p.soort as string)
    && [p.integration, p.entity, p.naam].every((v) => v === undefined || isStr(v, 200)));
}

export function validLayout(v: unknown): v is Layout {
  if (!isObj(v) || v.version !== 1 || !isObj(v.theme) || !Array.isArray(v.pages)) return false;
  const t = v.theme;
  if (!/^#[0-9a-f]{6}$/i.test(String(t.accent)) || !/^#[0-9a-f]{6}$/i.test(String(t.background))) return false;
  if (!isNum(t.blur, 0, 60) || !isNum(t.glass, 0, 30) || !isNum(t.radius, 0, 40) || !isStr(t.wallpaper, 500) || !isStr(t.name, 40)) return false;
  if (v.pages.length < 1 || v.pages.length > 20) return false;
  const ids = new Set<string>();
  for (const p of v.pages) {
    if (!isObj(p) || !isStr(p.id, 40) || !isStr(p.name, 40) || !Array.isArray(p.widgets) || p.widgets.length > 100) return false;
    for (const k of ['mobile', 'mobileHidden']) {
      const a = p[k];
      if (a !== undefined && (!Array.isArray(a) || a.length > 100 || !a.every((x) => isStr(x, 40)))) return false;
    }
    if (p.kop !== undefined && !validKop(p.kop)) return false;
    for (const w of p.widgets) {
      if (!isObj(w) || !isStr(w.id, 40) || !w.id || ids.has(w.id as string) || !isStr(w.type, 30) || !isObj(w.settings)) return false;
      if (w.title !== undefined && !isStr(w.title, 60)) return false;
      if (!isNum(w.x, 0, 11) || !isNum(w.y, 0, 1000) || !isNum(w.w, 1, 12) || !isNum(w.h, 1, 40)) return false;
      ids.add(w.id as string);
    }
  }
  return true;
}
