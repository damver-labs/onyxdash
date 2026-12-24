// Pagina /widgets: echte iPhone-widgets maken en instellen, met een voorbeeld dat dezelfde regels volgt
// als het Scriptable-script (web/public/widget.js). Wijzig je de opmaak hier, pas hem daar ook aan.
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { ArrowDown, ArrowLeft, ArrowUp, Copy, Moon, Plus, Sun, Trash2 } from 'lucide-react';
import { api, type Layout } from '../api.ts';
import { Field, SwitchRow } from './controls.tsx';

type Item = { integration: string; op: string; path: string; label: string; unit?: string; bar?: boolean; max?: number; of?: string; mul?: number };
type W = {
  id: string; name: string; items: Item[];
  style?: 'hero' | 'grid' | 'list'; accent?: string; bg?: 'dark' | 'tint' | 'solid'; bgColor?: string;
  header?: boolean; updated?: boolean; refresh?: number; url?: string;
};
type Source = { id: string; name: string; type: string; ops: { op: string; label: string }[] };
type Row = { label: string; value: string; pct: number | null };
type Resolved = Omit<W, 'items'> & { accent: string; rows: Row[]; at: number };
type Family = 'small' | 'medium' | 'large' | 'accessoryRectangular' | 'accessoryCircular' | 'accessoryInline';

const FAMILIES: { f: Family; label: string }[] = [
  { f: 'small', label: 'Klein' }, { f: 'medium', label: 'Middel' }, { f: 'large', label: 'Groot' },
  { f: 'accessoryRectangular', label: 'Slot: blok' }, { f: 'accessoryCircular', label: 'Slot: rond' }, { f: 'accessoryInline', label: 'Slot: regel' },
];
const SIZE: Record<Family, [number, number]> = {
  small: [158, 158], medium: [338, 158], large: [338, 354], accessoryRectangular: [160, 72], accessoryCircular: [72, 72], accessoryInline: [220, 20],
};
const SWATCH = ['#D7FFE0', '#A8F0FF', '#FFE3A8', '#FFC2D4', '#D9C8FF', '#7CFFB2', '#FF8A65', '#FFFFFF'];
const nice = (path: string) => path.split('/').pop()!.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
const guessUnit = (path: string) => /level|soc|percent|_pct$/.test(path) ? '%' : /_km$/.test(path) ? 'km' : /temp/.test(path) ? '°C' : /power$/.test(path) ? 'kW' : undefined;

/* ---------- kleuren: zelfde regels als palette() in widget.js ---------- */
const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a: string, b: string, t: number) => '#' + hex(a).map((x, i) => Math.round(x + (hex(b)[i] - x) * t).toString(16).padStart(2, '0')).join('');
const isLight = (h: string) => { const [r, g, b] = hex(h); return 0.299 * r + 0.587 * g + 0.114 * b > 150; };
function palette(d: Resolved, dark: boolean) {
  const a = d.accent;
  if (d.bg === 'solid') {
    const bg = d.bgColor ?? '#101010', l = isLight(bg);
    return { bg: [bg, bg], fg: l ? '#111111' : '#F2F5F3', muted: l ? '#55595a' : '#9aa29e', accent: l ? mix(a, '#000000', 0.5) : a, bar: a };
  }
  const bg = d.bg === 'tint'
    ? (dark ? [mix(a, '#050505', 0.75), '#050505'] : [mix(a, '#ffffff', 0.6), mix(a, '#ffffff', 0.8)])
    : (dark ? ['#10161B', '#050505'] : ['#F4F6F5', '#E6EAE8']);
  return { bg, fg: dark ? '#F2F5F3' : '#111111', muted: dark ? '#8b938f' : '#6b6f6d', accent: dark ? a : mix(a, '#000000', 0.5), bar: a };
}

/* ---------- voorbeeld ---------- */
const ell: CSSProperties = { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' };
const Bar = ({ pct, h, color }: { pct: number; h: number; color: string }) => (
  <div style={{ height: h, borderRadius: h, background: 'rgba(136,136,136,.25)', marginTop: 2 }}>
    <div style={{ width: `${Math.max(pct * 100, 0)}%`, minWidth: pct > 0 ? h : 0, height: h, borderRadius: h, background: color }} />
  </div>
);
function PRow({ r, p, fs = 13 }: { r: Row; p: ReturnType<typeof palette>; fs?: number }) {
  return (
    <div>
      <div style={{ display: 'flex', gap: 6, fontSize: fs, lineHeight: 1.25 }}>
        <span style={{ ...ell, color: p.muted, fontWeight: 500, flex: 1 }}>{r.label}</span>
        <span style={{ ...ell, color: p.fg, fontWeight: 600 }}>{r.value}</span>
      </div>
      {r.pct != null && <Bar pct={r.pct} h={3} color={p.bar} />}
    </div>
  );
}

export function Preview({ d, family, dark }: { d: Resolved; family: Family; dark: boolean }) {
  const [W, H] = SIZE[family];
  const rows = d.rows;
  const [first, ...rest] = rows;
  const header = d.header !== false;
  const font = '-apple-system, "SF Pro Rounded", "SF Pro Text", system-ui, sans-serif';
  if (family.startsWith('accessory')) {
    const lock: CSSProperties = { width: W, height: H, color: '#fff', fontFamily: font, position: 'relative', textAlign: 'left' };
    const wp = { fg: '#fff', muted: 'rgba(255,255,255,.7)', bar: '#fff', accent: '#fff', bg: [] };
    if (family === 'accessoryInline') return <div style={{ ...lock, ...ell, fontSize: 12 }}>{header ? `${d.name}: ` : ''}{first?.value ?? '–'}</div>;
    if (family === 'accessoryCircular') {
      const pct = first?.pct;
      return (
        <div style={{ ...lock, borderRadius: '50%', background: 'rgba(255,255,255,.18)', display: 'grid', placeItems: 'center', textAlign: 'center' }}>
          {pct != null && <svg width={72} height={72} style={{ position: 'absolute', inset: 0, transform: 'rotate(-90deg)' }}>
            <circle cx={36} cy={36} r={31} fill="none" stroke="rgba(255,255,255,.25)" strokeWidth={6} />
            <circle cx={36} cy={36} r={31} fill="none" stroke="#fff" strokeWidth={6} strokeDasharray={`${2 * Math.PI * 31 * pct} 999`} />
          </svg>}
          <div style={{ lineHeight: 1.1 }}><div style={{ fontSize: 14, fontWeight: 700 }}>{first?.value ?? '–'}</div><div style={{ fontSize: 9 }}>{first?.label ?? d.name}</div></div>
        </div>
      );
    }
    return (
      <div style={{ ...lock, display: 'grid', alignContent: 'start', gap: 2 }}>
        {header && <div style={{ ...ell, fontSize: 13, fontWeight: 700 }}>{d.name}</div>}
        {rows.slice(0, header ? 2 : 3).map((r, i) => <PRow key={i} r={r} p={wp} fs={12} />)}
      </div>
    );
  }

  const p = palette(d, dark);
  const inner = W - 32;
  const style = d.style ?? 'hero';
  const hm = new Date(d.at).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
  const big = (
    first && <div style={{ minWidth: 0 }}>
      <div style={{ ...ell, fontSize: family === 'small' ? 30 : 36, fontWeight: 700, color: p.accent, lineHeight: 1.1, letterSpacing: '-.01em' }}>{first.value}</div>
      <div style={{ ...ell, fontSize: 12, fontWeight: 500, color: p.muted }}>{first.label}</div>
      {first.pct != null && <div style={{ marginTop: 4 }}><Bar pct={first.pct} h={5} color={p.bar} /></div>}
    </div>
  );
  let body;
  if (style === 'grid') {
    const cols = family === 'small' ? 2 : 3;
    const max = family === 'small' ? 4 : family === 'medium' ? 6 : 12;
    body = (
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, 1fr)`, gap: 10 }}>
        {rows.slice(0, max).map((r, i) => (
          <div key={i} style={{ minWidth: 0 }}>
            <div style={{ ...ell, fontSize: family === 'small' ? 17 : 19, fontWeight: 600, color: p.accent, lineHeight: 1.15 }}>{r.value}</div>
            <div style={{ ...ell, fontSize: 11, fontWeight: 500, color: p.muted }}>{r.label}</div>
            {r.pct != null && <Bar pct={r.pct} h={3} color={p.bar} />}
          </div>
        ))}
      </div>
    );
  } else if (style === 'list') {
    body = <div style={{ display: 'grid', gap: 5 }}>{rows.slice(0, family === 'large' ? 12 : 4).map((r, i) => <PRow key={i} r={r} p={p} />)}</div>;
  } else if (family === 'medium') {
    body = (
      <div style={{ display: 'grid', gridTemplateColumns: `${Math.round(inner * 0.42)}px 1fr`, gap: 16, alignItems: 'start' }}>
        {big}
        <div style={{ display: 'grid', gap: 5, minWidth: 0 }}>{rest.slice(0, 4).map((r, i) => <PRow key={i} r={r} p={p} />)}</div>
      </div>
    );
  } else {
    body = (
      <>
        {big}
        <div style={{ display: 'grid', gap: 5, marginTop: 8 }}>{rest.slice(0, family === 'small' ? 2 : 10).map((r, i) => <PRow key={i} r={r} p={p} />)}</div>
      </>
    );
  }
  return (
    <div style={{ width: W, height: H, borderRadius: 22, padding: '14px 16px', overflow: 'hidden', display: 'flex', flexDirection: 'column',
      background: `linear-gradient(${p.bg[0]}, ${p.bg[1]})`, fontFamily: font, textAlign: 'left', boxShadow: '0 8px 30px rgba(0,0,0,.35)' }}>
      {header && <div style={{ ...ell, fontSize: 11, fontWeight: 700, color: p.muted, letterSpacing: '.02em', marginBottom: family === 'small' ? 6 : 8 }}>{d.name.toUpperCase()}</div>}
      {body}
      <div style={{ flex: 1 }} />
      {d.updated && <div style={{ fontSize: 10, color: p.muted }}>bijgewerkt {hm}</div>}
    </div>
  );
}

/* ---------- pagina ---------- */
export function WidgetsPage() {
  const [layout, setLayout] = useState<Layout | null>(null);
  const [list, setList] = useState<W[] | null>(null);
  const [sources, setSources] = useState<Source[]>([]);
  const [edit, setEdit] = useState<W | null>(null);
  const [msg, setMsg] = useState('');
  useEffect(() => {
    void api<Layout>('/layout').then((l) => setLayout(l));
    void api<{ widgets: W[]; sources: Source[] }>('/nativewidgets').then((d) => { setList(d.widgets); setSources(d.sources); });
  }, []);

  const save = async (next: W[]) => {
    try { await api('/nativewidgets', { method: 'PUT', body: next }); setList(next); setMsg('Opgeslagen'); setTimeout(() => setMsg(''), 2500); return true; }
    catch (e) { setMsg((e as Error).message); return false; }
  };

  return (
    <>
      <div id="behang" aria-hidden="true" />
      <div className="shell" style={{ maxWidth: 1180, margin: '26px auto 0' }}>
        <header className="row" style={{ gap: 12, marginBottom: 18 }}>
          <a className="icon-btn" href="/" aria-label="Terug naar het dashboard" title="Dashboard"><ArrowLeft size={17} /></a>
          <h1 style={{ margin: 0, fontSize: 22 }}>iPhone-widgets</h1>
          <span className="spacer" style={{ flex: 1 }} />
          {msg && <span className="chip ok">{msg}</span>}
        </header>
        {!list ? <div className="muted">Laden…</div> : edit ? (
          <Editor w={edit} sources={sources} onCancel={() => setEdit(null)} onSave={async (w) => {
            if (await save(list.some((x) => x.id === w.id) ? list.map((x) => (x.id === w.id ? w : x)) : [...list, w])) setEdit(null);
          }} />
        ) : (
          <div className="stack" style={{ gap: 18 }}>
            <WidgetList list={list} onEdit={setEdit} onDelete={(w) => confirm(`Widget "${w.name}" verwijderen?`) && void save(list.filter((x) => x !== w))} />
            <Setup />
          </div>
        )}
      </div>
    </>
  );
}

function WidgetList({ list, onEdit, onDelete }: { list: W[]; onEdit: (w: W) => void; onDelete: (w: W) => void }) {
  const [previews, setPreviews] = useState<Record<string, Resolved>>({});
  useEffect(() => {
    for (const w of list) void api<Resolved>('/nativewidgets/preview', { body: w }).then((d) => setPreviews((p) => ({ ...p, [w.id]: d }))).catch(() => {});
  }, [list]);
  return (
    <section className="glass" style={{ padding: 18, borderRadius: 'var(--radius)' }}>
      <div className="row" style={{ marginBottom: 12 }}>
        <div className="section-t" style={{ flex: 1 }}>Je widgets</div>
        <button className="btn primary small" onClick={() => onEdit({ id: Math.random().toString(36).slice(2, 10), name: 'Nieuwe widget', items: [], header: true })}><Plus size={14} /> Nieuwe widget</button>
      </div>
      {!list.length && <div className="muted">Nog geen widgets.</div>}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18 }}>
        {list.map((w) => (
          <div key={w.id} style={{ display: 'grid', gap: 8, justifyItems: 'start' }}>
            <button onClick={() => onEdit(w)} style={{ padding: 0, border: 0, background: 'none', cursor: 'pointer' }} aria-label={`${w.name} bewerken`}>
              {previews[w.id] ? <Preview d={previews[w.id]} family="medium" dark /> : <div style={{ width: 338, height: 158, borderRadius: 22, background: 'rgba(255,255,255,.05)' }} />}
            </button>
            <div className="row" style={{ gap: 8, width: '100%' }}>
              <span style={{ flex: 1 }}>{w.name} <span className="muted num" style={{ fontSize: 12 }}>· id {w.id}</span></span>
              <button className="btn small" onClick={() => onEdit(w)}>Wijzigen</button>
              <button className="btn small" aria-label={`${w.name} verwijderen`} onClick={() => onDelete(w)}><Trash2 size={14} /></button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function Setup() {
  const [wkey, setWkey] = useState<{ set: boolean; key?: string; cf?: { id: string; secret: string } | null } | null>(null);
  const [script, setScript] = useState('');
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    void api<{ set: boolean }>('/widgetkey').then(setWkey).catch(() => {});
    // vooraf ophalen: iOS staat kopiëren alleen toe direct in de tik, niet na een fetch
    void fetch('/widget.js').then((r) => r.text()).then((t) => setScript(t.replaceAll("https://dash.example.com", location.origin).replaceAll("dash.example.com", location.host))).catch(() => {});
  }, []);
  return (
    <section className="glass" style={{ padding: 18, borderRadius: 'var(--radius)' }}>
      <div className="section-t" style={{ marginBottom: 8 }}>Op je iPhone zetten</div>
      <ol className="muted" style={{ margin: '0 0 12px', paddingLeft: 20, fontSize: 13.5, lineHeight: 1.6 }}>
        <li>Installeer de gratis app <b>Scriptable</b>.</li>
        <li>Tik hieronder op <b>Script kopiëren</b> (maakt een nieuwe sleutel; de sleutels zitten er dan in).</li>
        <li>In Scriptable: <b>+</b>, tik in het lege scherm › <b>Plak</b>, en tik op <b>▶︎</b>. Kies een widget: het id gaat naar je klembord.</li>
        <li>Zet een Scriptable-widget neer › houd ingedrukt › <b>Wijzig widget</b>: kies het script en plak het id bij <b>Parameter</b>.</li>
      </ol>
      {wkey?.key ? (
        <button className="btn primary small" disabled={!script} onClick={() => {
          const preset = { key: wkey.key, id: wkey.cf?.id ?? '', secret: wkey.cf?.secret ?? '' };
          void navigator.clipboard.writeText(script.replace('const PRESET = null;', `const PRESET = ${JSON.stringify(preset)};`))
            .then(() => { setCopied(true); setTimeout(() => setCopied(false), 2500); });
        }}><Copy size={14} /> {copied ? 'Gekopieerd ✓ — plak het in Scriptable' : 'Script kopiëren'}</button>
      ) : (
        <button className="btn primary small" onClick={async () => {
          if (wkey?.set && !confirm('Er is al een widget-sleutel. Een nieuwe maakt de oude ongeldig: daarna moet je het script op je iPhone vervangen.')) return;
          setWkey({ set: true, ...(await api<{ key: string; cf: { id: string; secret: string } | null }>('/widgetkey', { body: {} })) });
        }}>{wkey?.set ? 'Nieuwe sleutel maken (voor Script kopiëren)' : 'Sleutel maken (voor Script kopiëren)'}</button>
      )}
      <p className="faint" style={{ margin: '10px 0 0', fontSize: 12 }}>
        Werkt thuis en onderweg (via een eigen Cloudflare-token in het script). Wijzig je een widget hier, dan past hij zich vanzelf aan bij de volgende verversing; het script hoeft alleen opnieuw als je een nieuwe sleutel maakt.
      </p>
    </section>
  );
}

function Editor({ w, sources, onSave, onCancel }: { w: W; sources: Source[]; onSave: (w: W) => void; onCancel: () => void }) {
  const [d, setD] = useState(w);
  const [family, setFamily] = useState<Family>('medium');
  const [dark, setDark] = useState(true);
  const [prev, setPrev] = useState<Resolved | null>(null);
  const set = <K extends keyof W>(k: K, v: W[K]) => setD({ ...d, [k]: v });

  // voorbeeld met echte waarden; even wachten met typen
  useEffect(() => {
    let stale = false;
    const t = setTimeout(() => void api<Resolved>('/nativewidgets/preview', { body: d }).then((r) => { if (!stale) setPrev(r); }).catch(() => {}), 350);
    return () => { stale = true; clearTimeout(t); };
  }, [d]);

  const setItem = (i: number, p: Partial<Item>) => setD({ ...d, items: d.items.map((x, j) => (j === i ? { ...x, ...p } : x)) });
  const move = (i: number, by: number) => { const a = [...d.items]; const [x] = a.splice(i, 1); a.splice(i + by, 0, x); setD({ ...d, items: a }); };

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 420px), 1fr))', gap: 18, alignItems: 'start' }}>
      <section className="glass stack" style={{ padding: 18, borderRadius: 'var(--radius)', gap: 12 }}>
        <Field label="Naam"><input className="input" value={d.name} maxLength={60} onChange={(e) => set('name', e.target.value)} /></Field>

        <div className="section-t">Opmaak</div>
        <Seg value={d.style ?? 'hero'} onChange={(v) => set('style', v as W['style'])} options={[['hero', 'Groot getal'], ['grid', 'Raster'], ['list', 'Lijst']]} />
        <Group label="Kleur">
          <div className="row wrap" style={{ gap: 8 }}>
            <button className={`btn small${!d.accent ? ' primary' : ''}`} onClick={() => set('accent', undefined)}>Dashboard</button>
            {SWATCH.map((c) => <button key={c} aria-label={`Kleur ${c}`} onClick={() => set('accent', c)} style={{ width: 30, height: 30, borderRadius: '50%', background: c, border: d.accent?.toLowerCase() === c.toLowerCase() ? '3px solid var(--fg)' : '1px solid var(--line-strong)' }} />)}
            <input type="color" aria-label="Eigen kleur" value={d.accent ?? '#D7FFE0'} onChange={(e) => set('accent', e.target.value)} style={{ width: 40, height: 32, background: 'none', border: 0 }} />
          </div>
        </Group>
        <Group label="Achtergrond">
          <div className="row wrap" style={{ gap: 8 }}>
            <Seg value={d.bg ?? 'dark'} onChange={(v) => set('bg', v as W['bg'])} options={[['dark', 'Neutraal'], ['tint', 'Getint'], ['solid', 'Eigen kleur']]} />
            {d.bg === 'solid' && <input type="color" aria-label="Achtergrondkleur" value={d.bgColor ?? '#101010'} onChange={(e) => set('bgColor', e.target.value)} style={{ width: 40, height: 32, background: 'none', border: 0 }} />}
          </div>
        </Group>
        <SwitchRow label="Naam bovenin tonen" checked={d.header !== false} onChange={(v) => set('header', v)} />
        <SwitchRow label="Tijd van bijwerken tonen" checked={!!d.updated} onChange={(v) => set('updated', v)} />
        <div className="row wrap" style={{ gap: 10 }}>
          <Field label="Verversen">
            <select className="input" value={d.refresh ?? 15} onChange={(e) => set('refresh', Number(e.target.value))}>
              {[5, 10, 15, 30, 60].map((m) => <option key={m} value={m}>elke {m} min</option>)}
            </select>
          </Field>
          <Field label="Bij tikken openen" help="Leeg = deze pagina. Kan ook shortcuts://… of een ander adres.">
            <input className="input" value={d.url ?? ''} maxLength={300} placeholder="https://dash.example.com" onChange={(e) => set('url', e.target.value.trim() || undefined)} />
          </Field>
        </div>

        <div className="section-t">Waarden ({d.items.length}/12)</div>
        <div className="muted" style={{ fontSize: 12 }}>De bovenste is de grote bij "Groot getal" en de ring op je vergrendelscherm. Een balk werkt bij getallen (van 0 tot het maximum). Eenheid <b>B</b> maakt van bytes "823 GB".</div>
        {d.items.map((it, i) => (
          <div key={i} className="stack" style={{ gap: 6, padding: 10, borderRadius: 12, background: 'rgba(255,255,255,.04)' }}>
            <div className="row" style={{ gap: 6 }}>
              <input className="input" style={{ flex: 2, minWidth: 0 }} value={it.label} maxLength={40} aria-label="Naam" onChange={(e) => setItem(i, { label: e.target.value })} />
              <input className="input" style={{ width: 64 }} value={it.unit ?? ''} maxLength={10} placeholder="eenh." aria-label="Eenheid" onChange={(e) => setItem(i, { unit: e.target.value || undefined })} />
              <button className="btn small" aria-label="Omhoog" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={14} /></button>
              <button className="btn small" aria-label="Omlaag" disabled={i === d.items.length - 1} onClick={() => move(i, 1)}><ArrowDown size={14} /></button>
              <button className="btn small" aria-label="Weghalen" onClick={() => setD({ ...d, items: d.items.filter((_, j) => j !== i) })}><Trash2 size={14} /></button>
            </div>
            <div className="row" style={{ gap: 8, fontSize: 12.5 }}>
              <span className="faint num" style={{ flex: 1, minWidth: 0, ...ell }}>{sources.find((s) => s.id === it.integration)?.name ?? '?'} › {it.path}</span>
              <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={!!it.bar} onChange={(e) => setItem(i, { bar: e.target.checked || undefined })} /> balk</label>
              {it.bar && <input className="input" style={{ width: 80, padding: '4px 8px' }} type="number" min={1} value={it.max ?? 100} aria-label="Maximum" title="Maximum van de balk"
                onChange={(e) => setItem(i, { max: Number(e.target.value) > 0 && Number(e.target.value) !== 100 ? Number(e.target.value) : undefined })} />}
            </div>
            <div className="row wrap" style={{ gap: 8, fontSize: 12.5 }}>
              <label className="row" style={{ gap: 6, flex: 1, minWidth: 180 }} title="Bijv. gebruikt als % van totaal: vul het pad van het totaal in">
                <span className="faint">als % van</span>
                <input className="input num" style={{ flex: 1, minWidth: 0, padding: '4px 8px' }} value={it.of ?? ''} placeholder="pad van het totaal" maxLength={200}
                  onChange={(e) => setItem(i, { of: e.target.value.trim() || undefined })} />
              </label>
              <label className="row" style={{ gap: 6 }} title="Vermenigvuldigen, bijv. 100 voor een fractie (0.12 → 12)">
                <span className="faint">×</span>
                <input className="input num" style={{ width: 70, padding: '4px 8px' }} type="number" value={it.mul ?? ''} placeholder="1"
                  onChange={(e) => setItem(i, { mul: Number(e.target.value) && Number(e.target.value) !== 1 ? Number(e.target.value) : undefined })} />
              </label>
            </div>
          </div>
        ))}
        <Picker sources={sources} items={d.items} onAdd={(it) => d.items.length < 12 && setD({ ...d, items: [...d.items, it] })} />

        <div className="row" style={{ gap: 8 }}>
          <button className="btn primary small" disabled={!d.name.trim() || d.items.length === 0} onClick={() => onSave({ ...d, name: d.name.trim() })}>Opslaan</button>
          <button className="btn small" onClick={onCancel}>Annuleren</button>
        </div>
      </section>

      <section className="glass" style={{ padding: 18, borderRadius: 'var(--radius)', position: 'sticky', top: 16 }}>
        <div className="row wrap" style={{ gap: 6, marginBottom: 14 }}>
          {FAMILIES.map((x) => <button key={x.f} className={`btn small${family === x.f ? ' primary' : ''}`} onClick={() => setFamily(x.f)}>{x.label}</button>)}
          <span style={{ flex: 1 }} />
          {!family.startsWith('accessory') && <button className="icon-btn" aria-label={dark ? 'Licht voorbeeld' : 'Donker voorbeeld'} onClick={() => setDark(!dark)}>{dark ? <Sun size={16} /> : <Moon size={16} />}</button>}
        </div>
        <div style={{ display: 'grid', placeItems: 'center', minHeight: 380, borderRadius: 18, overflow: 'auto', padding: 16,
          background: family.startsWith('accessory') ? 'linear-gradient(160deg,#2b3a55,#141a26)' : dark ? 'linear-gradient(160deg,#1d1f24,#0b0c0f)' : 'linear-gradient(160deg,#dfe7ef,#c5d0db)' }}>
          {prev ? <Preview d={prev} family={family} dark={dark} /> : <div className="muted">Voorbeeld laden…</div>}
        </div>
        <p className="faint" style={{ fontSize: 12, margin: '10px 0 0' }}>Met de echte waarden van nu. Op het vergrendelscherm kleurt iOS alles zelf wit.</p>
      </section>
    </div>
  );
}

// Zoals Field, maar zonder <label>: een tik op de kop mag geen knop in de groep indrukken.
function Group({ label, children }: { label: string; children: ReactNode }) {
  return <div className="field" role="group" aria-label={label}>{label}{children}</div>;
}

function Seg({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <div className="row" style={{ gap: 4, padding: 3, borderRadius: 12, background: 'rgba(255,255,255,.05)', width: 'fit-content' }}>
      {options.map(([v, l]) => <button key={v} className={`btn small${value === v ? ' primary' : ''}`} style={value === v ? {} : { background: 'none', border: 0 }} onClick={() => onChange(v)}>{l}</button>)}
    </div>
  );
}

// Waarde kiezen uit een koppeling; de server zoekt mee (Home Assistant heeft tienduizenden waarden).
function Picker({ sources, items, onAdd }: { sources: Source[]; items: Item[]; onAdd: (it: Item) => void }) {
  const [src, setSrc] = useState(sources[0]?.id ?? '');
  const [opSel, setOp] = useState('');
  const [fields, setFields] = useState<{ path: string; value: string }[] | null>(null);
  const [total, setTotal] = useState(0);
  const [err, setErr] = useState('');
  const [filter, setFilter] = useState('');
  const source = sources.find((s) => s.id === src);
  // altijd een op van déze koppeling (na wisselen van koppeling geldt de oude keuze niet meer)
  const op = source?.ops.some((o) => o.op === opSel) ? opSel : source?.ops[0]?.op ?? '';
  useEffect(() => { setFilter(''); }, [src, op]);
  useEffect(() => {
    let stale = false; // een later antwoord van een eerdere keuze mag de lijst niet overschrijven
    setErr('');
    const t = setTimeout(() => {
      if (src && op) void api<{ fields: { path: string; value: string }[]; total: number; error?: string }>('/nativewidgets/sample', { body: { integration: src, op, q: filter } })
        .then((r) => { if (!stale) { setFields(r.fields); setTotal(r.total); setErr(r.error ?? ''); } });
    }, filter ? 300 : 0);
    if (!filter) setFields(null);
    return () => { stale = true; clearTimeout(t); };
  }, [src, op, filter]);

  if (!sources.length) return <div className="muted">Nog geen koppelingen.</div>;
  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="section-t" style={{ marginTop: 6 }}>Waarde toevoegen</div>
      <div className="row wrap" style={{ gap: 6 }}>
        <select className="input" style={{ flex: 1 }} value={src} onChange={(e) => setSrc(e.target.value)}>
          {sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        {source && source.ops.length > 1 && (
          <select className="input" style={{ flex: 1 }} value={op} onChange={(e) => setOp(e.target.value)}>
            {source.ops.map((o) => <option key={o.op} value={o.op}>{o.label}</option>)}
          </select>
        )}
      </div>
      {err && <div className="errbox">{err}</div>}
      {(total > 8 || filter) && <input className="input" placeholder="Zoeken op naam of waarde…" value={filter} onChange={(e) => setFilter(e.target.value)} />}
      {fields === null ? <div className="muted" style={{ fontSize: 12 }}>Gegevens ophalen…</div> : (
        <div style={{ maxHeight: 300, overflow: 'auto', display: 'grid', gap: 2 }}>
          {fields.length === 0 && <div className="muted" style={{ fontSize: 12 }}>Geen gegevens.</div>}
          {total > fields.length && <div className="muted" style={{ fontSize: 12 }}>{total} waarden; de eerste {fields.length} staan hier, zoek om de rest te vinden.</div>}
          {fields.map((f) => {
            const used = items.some((x) => x.integration === src && x.op === op && x.path === f.path);
            return (
              <button key={f.path} className="row" disabled={used} onClick={() => onAdd({ integration: src, op, path: f.path, label: nice(f.path), unit: guessUnit(f.path) })}
                style={{ gap: 8, padding: '6px 8px', borderRadius: 8, background: 'rgba(255,255,255,.03)', border: 0, color: 'inherit', textAlign: 'left', opacity: used ? 0.4 : 1 }}>
                <Plus size={12} /><span className="num" style={{ flex: 1, minWidth: 0, ...ell, fontSize: 12 }}>{f.path}</span>
                <span className="muted num" style={{ fontSize: 12, maxWidth: '40%', ...ell }}>{f.value}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
