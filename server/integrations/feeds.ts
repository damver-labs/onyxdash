// Agenda (iCal-link, ook voor de afvalkalender) en nieuws (RSS/Atom).
// Geen extra pakketten: een kleine iCal-lezer met herhalingen (RRULE) en een RSS-lezer.
import { req, str, type IntegrationDef } from './types.ts';

const TZ = process.env.TZ || 'Europe/Amsterdam';

// Haalt tekst op, volgt een paar doorverwijzingen en kapt af bij 5 MB.
export async function fetchText(url: string, accept = '*/*'): Promise<string> {
  let u = url;
  for (let hop = 0; hop < 5; hop++) {
    if (!/^https?:\/\//i.test(u)) throw new Error('Het adres moet beginnen met http:// of https://');
    const res = await req(u, { timeout: 15_000, headers: { accept, 'user-agent': 'OnyxDash/1.0' } });
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      await res.body?.cancel();
      u = new URL(res.headers.get('location')!, u).toString();
      continue;
    }
    if (!res.ok) throw new Error(res.status === 404 ? 'Adres niet gevonden (404)' : `${res.status} ${res.statusText}`.trim());
    const text = await res.text();
    if (text.length > 5_000_000) throw new Error('Bestand is te groot');
    return text;
  }
  throw new Error('Te veel doorverwijzingen');
}

/* ---------- iCal ---------- */

type Wall = { y: number; m: number; d: number; h: number; mi: number; s: number };
type Stamp = { wall: Wall; tz: string | null; utc: boolean; date: boolean };
export type CalEvent = { title: string; start: number; end: number; allDay: boolean; location: string };

const unesc = (v: string) => v.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1').trim();

// Verschil tussen UTC en de wandklok in een tijdzone, in ms.
function offset(tz: string, t: number) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })
    .formatToParts(new Date(t)).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - t;
}
function zoned(w: Wall, tz: string) {
  const guess = Date.UTC(w.y, w.m - 1, w.d, w.h, w.mi, w.s);
  let zone = tz;
  try { new Intl.DateTimeFormat('en-US', { timeZone: zone }); } catch { zone = TZ; }
  const t = guess - offset(zone, guess);
  return guess - offset(zone, t);
}
const toMs = (st: Stamp, w = st.wall) => (st.utc ? Date.UTC(w.y, w.m - 1, w.d, w.h, w.mi, w.s) : zoned(w, st.date ? TZ : st.tz ?? TZ));

function stamp(params: string, value: string): Stamp | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(value.trim());
  if (!m) return null;
  const tz = /TZID=("?)([^;:"]+)\1/i.exec(params)?.[2] ?? null;
  return { wall: { y: +m[1], m: +m[2], d: +m[3], h: +(m[4] ?? 0), mi: +(m[5] ?? 0), s: +(m[6] ?? 0) }, tz, utc: !!m[7], date: !m[4] };
}

// Wandklok verschuiven via UTC-rekenen (geen tijdzone nodig voor dagen en maanden).
const wallOf = (t: number): Wall => { const d = new Date(t); return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes(), s: d.getUTCSeconds() }; };
const wallMs = (w: Wall) => Date.UTC(w.y, w.m - 1, w.d, w.h, w.mi, w.s);
const DAY = 86_400_000;
const WD = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

// n-de weekdag van een maand (n < 0 telt van achteren), of null.
function nthWeekday(y: number, m: number, wd: number, n: number) {
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const all: number[] = [];
  for (let d = 1; d <= days; d++) if (new Date(Date.UTC(y, m - 1, d)).getUTCDay() === wd) all.push(d);
  return all[n > 0 ? n - 1 : all.length + n] ?? null;
}

// Alle starttijden (wandklok) van een herhaling, tot `until` (wandklok-ms).
export function expand(start: Wall, rule: string, until: number): Wall[] {
  const r = Object.fromEntries(rule.split(';').map((kv) => kv.split('=') as [string, string]).map(([k, v]) => [k.toUpperCase(), v ?? '']));
  const freq = r.FREQ, interval = Math.max(1, Number(r.INTERVAL) || 1);
  const count = r.COUNT ? Number(r.COUNT) : Infinity;
  const end = r.UNTIL ? Math.min(until, wallMs(stamp('', r.UNTIL)?.wall ?? wallOf(until)) + (r.UNTIL.length === 8 ? DAY - 1 : 0)) : until;
  const byday = r.BYDAY ? r.BYDAY.split(',').map((x) => { const m = /^([+-]?\d+)?([A-Z]{2})$/.exec(x.trim())!; return m ? { n: m[1] ? Number(m[1]) : 0, wd: WD.indexOf(m[2]) } : null; }).filter((x): x is { n: number; wd: number } => !!x && x.wd >= 0) : [];
  const bymd = r.BYMONTHDAY ? r.BYMONTHDAY.split(',').map(Number).filter(Boolean) : [];
  const bymonth = r.BYMONTH ? r.BYMONTH.split(',').map(Number) : [];
  const t0 = wallMs(start), out: Wall[] = [];
  const at = (y: number, m: number, d: number) => ({ ...start, y, m, d });
  const push = (w: Wall) => { const t = wallMs(w); if (t < t0 || t > end || out.length >= count) return; out.push(w); };
  // ponytail: tot 3000 perioden vanaf de start (dagelijks ruim 8 jaar terug); daarna stoppen.
  for (let k = 0; k < 3000 && out.length < count; k++) {
    if (freq === 'DAILY') {
      const w = wallOf(t0 + k * interval * DAY);
      if (wallMs(w) > end) break;
      if ((!bymonth.length || bymonth.includes(w.m)) && (!byday.length || byday.some((b) => b.wd === new Date(wallMs(w)).getUTCDay()))) push(w);
    } else if (freq === 'WEEKLY') {
      const monday = t0 - ((new Date(t0).getUTCDay() + 6) % 7) * DAY + k * interval * 7 * DAY;
      if (monday > end) break;
      const days = byday.length ? byday.map((b) => b.wd) : [new Date(t0).getUTCDay()];
      for (const wd of [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))) push(wallOf(monday + ((wd + 6) % 7) * DAY));
    } else if (freq === 'MONTHLY') {
      const mi = start.m - 1 + k * interval, y = start.y + Math.floor(mi / 12), m = (mi % 12) + 1;
      if (Date.UTC(y, m - 1, 1) > end) break;
      const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
      const ds = byday.length ? byday.flatMap((b) => (b.n ? [nthWeekday(y, m, b.wd, b.n)] : Array.from({ length: days }, (_, i) => i + 1).filter((d) => new Date(Date.UTC(y, m - 1, d)).getUTCDay() === b.wd)))
        : bymd.length ? bymd.map((d) => (d < 0 ? days + d + 1 : d)) : [start.d];
      for (const d of [...new Set(ds)].filter((d): d is number => !!d && d <= days).sort((a, b) => a - b)) push(at(y, m, d));
    } else if (freq === 'YEARLY') {
      const y = start.y + k * interval;
      if (Date.UTC(y, 0, 1) > end) break;
      const months = bymonth.length ? bymonth : [start.m];
      for (const m of months) {
        const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
        const ds = byday.length && byday[0].n ? byday.map((b) => nthWeekday(y, m, b.wd, b.n)) : [start.d];
        for (const d of ds) if (d && d <= days) push(at(y, m, d));
      }
    } else break;
  }
  return out;
}

// Alle afspraken die (deels) tussen from en to vallen.
export function parseIcs(text: string, from: number, to: number): CalEvent[] {
  const lines = text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
  type Raw = { props: Record<string, { p: string; v: string }>; exdates: string[] };
  const raws: Raw[] = [];
  let cur: Raw | null = null;
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') { cur = { props: {}, exdates: [] }; continue; }
    if (line === 'END:VEVENT') { if (cur) raws.push(cur); cur = null; continue; }
    if (!cur) continue;
    const m = /^([A-Z-]+)((?:;[^:]*)?):(.*)$/i.exec(line);
    if (!m) continue;
    const name = m[1].toUpperCase();
    if (name === 'EXDATE') cur.exdates.push(...m[3].split(',').map((v) => m[2] + '|' + v));
    else cur.props[name] = { p: m[2], v: m[3] };
  }
  // Losse wijzigingen van één keer uit een reeks (RECURRENCE-ID) vervangen die keer.
  const overrides = new Map<string, Set<number>>();
  for (const r of raws) {
    const rid = r.props['RECURRENCE-ID'], uid = r.props.UID?.v;
    const st = rid && stamp(rid.p, rid.v);
    if (uid && st) (overrides.get(uid) ?? overrides.set(uid, new Set()).get(uid)!).add(toMs(st));
  }
  const out: CalEvent[] = [];
  for (const r of raws) {
    const ds = r.props.DTSTART && stamp(r.props.DTSTART.p, r.props.DTSTART.v);
    if (!ds || r.props.STATUS?.v.toUpperCase() === 'CANCELLED') continue;
    const de = r.props.DTEND && stamp(r.props.DTEND.p, r.props.DTEND.v);
    const dur = /^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(r.props.DURATION?.v ?? '');
    const s0 = toMs(ds);
    const len = de ? toMs(de) - s0 : dur ? ((+(dur[1] ?? 0) * 7 + +(dur[2] ?? 0)) * DAY + (+(dur[3] ?? 0) * 3600 + +(dur[4] ?? 0) * 60 + +(dur[5] ?? 0)) * 1000) : ds.date ? DAY : 0;
    const base = { title: unesc(r.props.SUMMARY?.v ?? '(zonder titel)'), allDay: ds.date, location: unesc(r.props.LOCATION?.v ?? '') };
    const rule = r.props.RRULE?.v;
    if (!rule || r.props['RECURRENCE-ID']) {
      if (s0 < to && s0 + Math.max(len, 1) > from) out.push({ ...base, start: s0, end: s0 + len });
      continue;
    }
    const ex = new Set(r.exdates.map((x) => { const [p, v] = x.split('|'); const st = stamp(p, v); return st ? toMs(st) : 0; }));
    const skip = overrides.get(r.props.UID?.v ?? '');
    for (const w of expand(ds.wall, rule, wallMs(wallOf(to)) + 14 * 3_600_000)) {
      const s = toMs(ds, w);
      if (ex.has(s) || skip?.has(s) || s >= to || s + Math.max(len, 1) <= from) continue;
      out.push({ ...base, start: s, end: s + len });
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

// ponytail: per link 10 min in het geheugen; een agenda verandert zelden sneller.
const icsCache = new Map<string, { at: number; text: Promise<string> }>();
function ics(url: string) {
  const hit = icsCache.get(url);
  if (hit && Date.now() - hit.at < 600_000) return hit.text;
  const text = fetchText(url.replace(/^webcal:\/\//i, 'https://'), 'text/calendar');
  icsCache.set(url, { at: Date.now(), text });
  text.catch(() => icsCache.delete(url));
  return text;
}

export const ical: IntegrationDef = {
  type: 'ical',
  label: 'Agenda (iCal)',
  description: 'Een agenda via een iCal-link: Google, iCloud, Outlook of je afvalkalender.',
  fields: [
    { key: 'url', label: 'iCal-link', type: 'password', secret: true, placeholder: 'https://… of webcal://…', help: 'Google: Instellingen › je agenda › "Geheim adres in iCal-indeling". Afval: de abonneerlink van je gemeente of mijnafvalwijzer.' },
  ],
  async test(ctx) {
    const text = await ics(str(ctx.settings.url));
    if (!text.includes('BEGIN:VCALENDAR')) throw new Error('Dit is geen iCal-agenda');
    const n = parseIcs(text, Date.now(), Date.now() + 30 * DAY).length;
    return `${n} afspraken in de komende 30 dagen`;
  },
  ops: {
    async events(ctx, args) {
      const days = Math.min(Math.max(Number(args.days) || 7, 1), 366);
      const from = Number(args.from) || Date.now();
      const text = await ics(str(ctx.settings.url));
      return parseIcs(text, from, from + days * DAY).slice(0, 300);
    },
  },
};

/* ---------- nieuws (RSS en Atom) ---------- */

export type NewsItem = { title: string; link: string; date: number; image: string; source: string };

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENT[e.toLowerCase()] ?? m)
  .replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const tag = (xml: string, name: string) => new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i').exec(xml)?.[1] ?? '';
const attr = (xml: string, name: string, a: string) => new RegExp(`<${name}\\b[^>]*\\b${a}="([^"]+)"`, 'i').exec(xml)?.[1] ?? '';
const safe = (u: string) => (/^https?:\/\//i.test(u) ? u : '');

export function parseFeed(xml: string): NewsItem[] {
  const head = xml.split(/<(?:item|entry)[\s>]/i)[0];
  const source = decode(tag(head, 'title'));
  const blocks = xml.match(/<(item|entry)[\s>][\s\S]*?<\/\1>/gi) ?? [];
  return blocks.map((b) => {
    const link = decode(tag(b, 'link')) || attr(b, 'link', 'href') || decode(tag(b, 'guid'));
    const when = Date.parse(decode(tag(b, 'pubDate') || tag(b, 'published') || tag(b, 'updated') || tag(b, 'dc:date')));
    // Plaatje: media-tags, een afbeelding als bijlage, of de eerste <img> in de omschrijving.
    const desc = tag(b, 'description').replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');
    const img = attr(b, 'media:thumbnail', 'url') || attr(b, 'media:content', 'url')
      || (/<enclosure\b[^>]*type="image/i.test(b) ? attr(b, 'enclosure', 'url') : '') || (/<img[^>]+src="([^"]+)"/i.exec(desc)?.[1] ?? '');
    return { title: decode(tag(b, 'title')), link: safe(link.replace(/&amp;/g, '&')), date: Number.isFinite(when) ? when : 0, image: safe(img.replace(/&amp;/g, '&')), source };
  }).filter((x) => x.title);
}
