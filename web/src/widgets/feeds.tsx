// Agenda en afvalkalender (iCal-koppelingen) en nieuws (RSS).
import { MapPin, Trash2 } from 'lucide-react';
import { api, op, usePoll, type Integration } from '../api.ts';
import { Empty, Updated } from '../ui/controls.tsx';
import type { WidgetProps } from '../registry.tsx';

const ellipsis = { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } as const;
type Ev = { title: string; start: number; end: number; allDay: boolean; location: string; cal?: string };

const DAY = 86_400_000;
const midnight = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
// Hele-dag-afspraken van meerdere dagen eindigen om 00:00 van de dag erna.
const lastDay = (e: Ev) => midnight(e.allDay ? e.end - 1 : e.end);
function dayName(t: number) {
  const diff = Math.round((midnight(t) - midnight(Date.now())) / DAY);
  if (diff === 0) return 'Vandaag';
  if (diff === 1) return 'Morgen';
  const s = new Date(t).toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' });
  return s[0].toUpperCase() + s.slice(1);
}
const hhmm = (t: number) => new Date(t).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });

/* ---------- agenda ---------- */

const CAL_COLORS = ['var(--accent)', '#7cb7ff', '#ffb86b', '#d79bff', '#ff8fa3', '#7ee0c3'];

export function AgendaWidget({ widget }: WidgetProps) {
  const s = widget.settings;
  const cals: string[] = s.calendars ?? [];
  const days = s.days ?? 7;
  const { data, error, at } = usePoll<{ events: Ev[]; failed: string[] }>(cals.length ? async () => {
    const names = new Map((await api<Integration[]>('/integrations')).map((i) => [i.id, i.name]));
    const from = midnight(Date.now());
    const failed: string[] = [];
    const lists = await Promise.all(cals.map((id) => op<Ev[]>(id, 'events', { days: days + 1, from })
      .then((l) => l.map((e) => ({ ...e, cal: id })))
      .catch(() => { failed.push(names.get(id) ?? 'agenda'); return [] as Ev[]; })));
    return { events: lists.flat().sort((a, b) => a.start - b.start), failed };
  } : null, s.refresh ?? 300, [cals.join(), days, s.refresh]);
  if (!cals.length) return <Empty>Kies een of meer agenda's in de instellingen.</Empty>;
  if (!data) return <Empty>{error ?? 'Agenda ophalen…'}</Empty>;

  const now = Date.now(), today = midnight(now);
  const upcoming = data.events.filter((e) => (e.allDay ? lastDay(e) >= today : e.end > now));
  // Per dag; een afspraak van meerdere dagen staat op elke dag die in het venster valt.
  const groups = new Map<number, Ev[]>();
  for (const e of upcoming) {
    for (let d = Math.max(midnight(e.start), today); d <= lastDay(e) && d < today + days * DAY; d += DAY) {
      (groups.get(d) ?? groups.set(d, []).get(d)!).push(e);
      if (!e.allDay && e.end - e.start <= DAY) break;
    }
  }
  const color = (id?: string) => CAL_COLORS[Math.max(0, cals.indexOf(id ?? '')) % CAL_COLORS.length];

  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="scroll-y stack" style={{ gap: 10, maxHeight: (s.rows ?? 12) * 30 + 40 }}>
        {[...groups].map(([d, list]) => (
          <div key={d} style={{ display: 'grid', gap: 4, gridTemplateColumns: 'minmax(0, 1fr)' }}>
            <div className="faint" style={{ fontSize: 12, fontWeight: 600 }}>{dayName(d)}</div>
            {list.map((e, i) => (
              <div key={i} className="row" style={{ gap: 8, fontSize: 13 }}>
                <span style={{ width: 3, alignSelf: 'stretch', minHeight: 16, borderRadius: 2, background: color(e.cal), flex: 'none' }} />
                <span className="num muted" style={{ width: 54, flex: 'none', fontSize: 12, whiteSpace: 'nowrap' }}>{e.allDay ? 'Hele dag' : hhmm(e.start)}</span>
                <span style={ellipsis} title={e.location ? `${e.title} · ${e.location}` : e.title}>
                  {e.title}
                  {e.location && s.location !== false && <span className="faint" style={{ fontSize: 12 }}> <MapPin size={10} style={{ verticalAlign: -1 }} /> {e.location}</span>}
                </span>
              </div>
            ))}
          </div>
        ))}
        {!groups.size && <div className="faint" style={{ fontSize: 13 }}>Niets gepland de komende {days === 1 ? 'dag' : `${days} dagen`}.</div>}
      </div>
      <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
        {data.failed.length > 0 && <span style={{ fontSize: 12, color: 'var(--warn)' }}>Niet gelukt: {data.failed.join(', ')}</span>}
        <Updated at={at} error={error} />
      </div>
    </div>
  );
}

/* ---------- afvalkalender ---------- */

// Soort afval uit de titel van de afspraak halen, met een herkenbare kleur.
const BINS: [RegExp, string, string][] = [
  [/gft|groente|tuin|groen/i, 'GFT', '#5cc26b'],
  [/pmd|plastic|pbd|verpakking|blik/i, 'PMD', '#ff9f43'],
  [/papier|karton/i, 'Papier', '#5aa9ff'],
  [/kerst/i, 'Kerstbomen', '#2e8b57'],
  [/glas/i, 'Glas', '#4fd1c5'],
  [/textiel|kleding/i, 'Textiel', '#c792ea'],
  [/grof|snoei/i, 'Grofvuil', '#c8a27a'],
  [/rest|huisvuil|grijs|zwart/i, 'Restafval', '#a0a4a8'],
];
const bin = (title: string) => {
  const hit = BINS.find(([re]) => re.test(title));
  return hit ? { name: hit[1], color: hit[2] } : { name: title, color: 'var(--muted)' };
};

export function AfvalWidget({ widget }: WidgetProps) {
  const s = widget.settings;
  const { data, error, at } = usePoll<Ev[]>(s.integration ? () => op(s.integration, 'events', { days: 62, from: midnight(Date.now()) }) : null, s.refresh ?? 3600, [s.integration, s.refresh]);
  if (!s.integration) return <Empty>Kies je afvalkalender (een iCal-koppeling) in de instellingen.</Empty>;
  if (!data) return <Empty>{error ?? 'Afvalkalender ophalen…'}</Empty>;
  const today = midnight(Date.now());
  const list = data.filter((e) => midnight(e.start) >= today).slice(0, s.count ?? 5);
  if (!list.length) return <Empty>Geen ophaaldagen in de komende twee maanden.</Empty>;
  const [first, ...rest] = list;
  const b = bin(first.title);
  const inDays = Math.round((midnight(first.start) - today) / DAY);
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="card row" style={{ gap: 12, padding: '10px 12px', borderColor: inDays <= 1 ? b.color : undefined }}>
        <span style={{ width: 38, height: 38, borderRadius: 10, display: 'grid', placeItems: 'center', background: `color-mix(in oklab, ${b.color} 22%, transparent)`, color: b.color, flex: 'none' }}><Trash2 size={20} /></span>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontSize: 18, fontWeight: 700 }}>{b.name}</div>
          <div className="muted" style={{ fontSize: 13 }}>
            {dayName(first.start)}{inDays > 1 ? ` · over ${inDays} dagen` : ''}
          </div>
        </div>
      </div>
      {inDays === 1 && <div style={{ fontSize: 12.5, color: b.color }}>Zet de container vanavond aan de straat.</div>}
      {rest.length > 0 && (
        <div className="list" style={{ gap: 6 }}>
          {rest.map((e, i) => {
            const x = bin(e.title);
            return (
              <div key={i} className="row" style={{ gap: 8, fontSize: 13 }}>
                <span className="dot" style={{ background: x.color }} />
                <span style={ellipsis}>{x.name}</span>
                <span className="faint">{dayName(e.start)}</span>
              </div>
            );
          })}
        </div>
      )}
      <div className="row" style={{ justifyContent: 'flex-end' }}><Updated at={at} error={error} /></div>
    </div>
  );
}

/* ---------- nieuws ---------- */

type News = { title: string; link: string; date: number; image: string; source: string };

function since(t: number) {
  const m = Math.round((Date.now() - t) / 60_000);
  if (!t) return '';
  if (m < 60) return `${Math.max(m, 1)} min`;
  if (m < 48 * 60) return `${Math.round(m / 60)} uur`;
  return new Date(t).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' });
}

export function NewsWidget({ widget }: WidgetProps) {
  const s = widget.settings;
  const { data, error, at } = usePoll<{ items: News[]; errors: string[] }>(() => api(`/news/${widget.id}`), s.refresh ?? 600, [widget.id, s.refresh, s.nos, s.nostech, s.nu, s.tweakers, s.custom]);
  if (!data) return <Empty>{error ?? 'Nieuws ophalen…'}</Empty>;
  if (!data.items.length && !data.errors.length) return <Empty>Kies een of meer nieuwsbronnen in de instellingen.</Empty>;
  const images = s.images !== false;
  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="list scroll-y" style={{ gap: 8, maxHeight: (s.rows ?? 8) * (images ? 52 : 40), gridTemplateColumns: 'minmax(0, 1fr)' }}>
        {data.items.map((n, i) => (
          <a key={n.link || i} href={n.link || undefined} target="_blank" rel="noopener noreferrer" className="row" style={{ gap: 10, color: 'inherit', textDecoration: 'none', alignItems: 'flex-start' }}>
            {images && (n.image
              ? <img src={n.image} alt="" loading="lazy" referrerPolicy="no-referrer" style={{ width: 64, height: 42, objectFit: 'cover', borderRadius: 6, flex: 'none', background: 'var(--vlak, rgba(255,255,255,.05))' }} />
              : <span className="faint" style={{ width: 64, height: 42, borderRadius: 6, flex: 'none', background: 'var(--vlak, rgba(255,255,255,.05))', display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: 16 }}>{n.source.slice(0, 1)}</span>)}
            <span style={{ minWidth: 0, flex: 1 }}>
              <span style={{ fontSize: 13, fontWeight: 600, lineHeight: 1.3, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{n.title}</span>
              <span className="faint" style={{ fontSize: 11.5, display: 'block', ...ellipsis }}>{n.source}{n.date ? ` · ${since(n.date)}` : ''}</span>
            </span>
          </a>
        ))}
      </div>
      <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
        {data.errors.length > 0 && <span style={{ fontSize: 12, color: 'var(--warn)', ...ellipsis }} title={data.errors.join('\n')}>Niet gelukt: {data.errors.join(', ')}</span>}
        <Updated at={at} error={error} />
      </div>
    </div>
  );
}
