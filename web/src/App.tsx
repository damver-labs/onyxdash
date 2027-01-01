import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { kaal as isKaal } from './kaal.ts';
import ReactGridLayout, { useContainerWidth, verticalCompactor, type Layout as GridLayout } from 'react-grid-layout';
import { ArrowDown, ArrowUp, Car, Check, ChevronDown, ChevronLeft, ChevronRight, Contrast, Eye, EyeOff, House, Layers, LayoutGrid, Moon, Network, Pencil, Plus, Plug, Printer, Search, Settings2, SlidersHorizontal, Smartphone, Sun, X, type LucideIcon } from 'lucide-react';
import { api, op, uid, usePoll, type Integration, type IntegrationType, type Layout, type Page, type Widget } from './api.ts';
import { AppContext } from './app-context.tsx';
import { WIDGETS, isAuto, isAutoWidth, widgetDef } from './registry.tsx';
import { COLS, pack } from './pack.ts';
import { Sheet } from './ui/controls.tsx';
import { WidgetSettings } from './ui/WidgetSettings.tsx';
import { AppearancePanel, IntegrationsPanel } from './ui/Panels.tsx';
import { WidgetsPage } from './ui/WidgetsPage.tsx';
import { Kop, KopPanel, kopVan, type Wacht } from './ui/Kop.tsx';
import { Goedkeuren, QrInlog, telefoonId } from './ui/Qr.tsx';
import { CodeVeld, Instellen } from './ui/Tweefa.tsx';
import { Zoeken } from './ui/Zoeken.tsx';

const meld = (detail: string) => window.dispatchEvent(new CustomEvent('dd-toast', { detail }));
const Wall = () => <div id="behang" aria-hidden="true" />;

const ICOON: [RegExp, LucideIcon][] = [[/home|start/i, House], [/prox|nas|server/i, Layers], [/netw/i, Network], [/tesla|auto/i, Car], [/bambu|3d|print/i, Printer]];
const icoonVan = (naam: string) => ICOON.find(([r]) => r.test(naam))?.[1] ?? LayoutGrid;

const MERK = (
  <svg viewBox="0 0 34 34" aria-hidden="true">
    <defs><linearGradient id="mk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#6fb0ff" /><stop offset="1" stopColor="#0a56d0" /></linearGradient></defs>
    <rect x="1" y="1" width="32" height="32" rx="10" fill="url(#mk)" />
    <path d="M1.6 11A10 10 0 0 1 11 1.6h12A10 10 0 0 1 32.4 11" fill="none" stroke="#fff" strokeOpacity=".7" strokeWidth="1.2" />
    <rect x="8" y="8" width="8" height="18" rx="2.6" fill="#fff" /><rect x="18" y="8" width="8" height="8" rx="2.6" fill="#fff" fillOpacity=".82" /><rect x="18" y="18" width="8" height="8" rx="2.6" fill="#fff" fillOpacity=".62" />
  </svg>
);

// Licht, donker of wat het apparaat zegt; per apparaat onthouden.
type Weergave = 'licht' | 'donker' | undefined;
function useWeergave(): [Weergave, () => void] {
  const [w, zet] = useState<Weergave>(() => document.documentElement.dataset.w as Weergave);
  return [w, () => {
    const n: Weergave = w === 'licht' ? 'donker' : w === 'donker' ? undefined : 'licht';
    if (n) document.documentElement.dataset.w = n; else delete document.documentElement.dataset.w;
    try { if (n) localStorage.setItem('dd-weergave', n); else localStorage.removeItem('dd-weergave'); } catch { /* geen opslag */ }
    zet(n);
    meld(n ? `Altijd ${n}` : 'Weergave volgt je apparaat');
  }];
}

type Auth = 'loading' | 'setup' | 'login' | 'tweefa' | 'ok';

export function App() {
  const [auth, setAuth] = useState<Auth>('loading');
  const [local, setLocal] = useState(true);
  const [telefoon, setTelefoon] = useState(telefoonId); // deze telefoon keurt een scherm goed
  const check = useCallback(async () => {
    const st = await api<{ setup: boolean; loggedIn: boolean; local: boolean; tweefa: { aan: boolean } | null }>('/auth/state');
    setLocal(st.local);
    setAuth(st.setup ? 'setup' : !st.loggedIn ? 'login' : st.tweefa?.aan ? 'ok' : 'tweefa');
  }, []);
  useEffect(() => {
    void check();
    const out = () => setAuth('login');
    window.addEventListener('dd-logout', out);
    return () => window.removeEventListener('dd-logout', out);
  }, [check]);

  if (auth === 'loading') return <Wall />;
  if (telefoon && (auth === 'tweefa' || auth === 'ok')) return (
    <div className="gate"><Wall /><div className="glass"><span className="merk">{MERK}</span><Goedkeuren id={telefoon} klaar={() => { history.replaceState(null, '', '/'); setTelefoon(undefined); }} /></div></div>
  );
  if (auth === 'tweefa') return (
    <div className="gate">
      <Wall />
      <div className="glass">
        <span className="merk">{MERK}</span>
        <h1>Zet 2FA aan</h1>
        <Instellen aan={false} klaar={() => setAuth('ok')} later={() => setAuth('ok')} />
      </div>
    </div>
  );
  if (auth !== 'ok') return <Gate mode={auth} local={local} telefoon={!!telefoon} onDone={() => void check()} />;
  return location.pathname.startsWith('/widgets') ? <WidgetsPage /> : <Dashboard />;
}

function Gate({ mode, local, telefoon, onDone }: { mode: 'setup' | 'login'; local: boolean; telefoon: boolean; onDone: () => void }) {
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const setup = mode === 'setup';
  const [code, setCode] = useState<string | null>(null); // null: nog niet om gevraagd
  const metQr = !setup && !telefoon && matchMedia('(min-width: 760px)').matches;
  return (
    <div className={metQr ? 'gate naast' : 'gate'}>
      <Wall />
      <form className="glass" onSubmit={async (e) => {
        e.preventDefault();
        if (setup && pw !== pw2) { setErr('De wachtwoorden zijn niet gelijk'); return; }
        setBusy(true);
        setErr('');
        try {
          const r = await api<{ code?: boolean }>(setup ? '/auth/setup' : '/auth/login', { body: { password: pw, code: code ?? '' } });
          if (r.code) setCode(''); else onDone();
        } catch (x) {
          setErr((x as Error).message);
        } finally {
          setBusy(false);
        }
      }}>
        <span className="merk">{MERK}</span>
        <h1>{setup ? 'Welkom bij je dashboard' : 'Inloggen'}</h1>
        <p className="muted" style={{ margin: 0 }}>
          {setup ? 'Kies een wachtwoord. Dat heb je straks nodig om in te loggen, ook van buitenaf.' : code === null ? (telefoon ? 'Log eerst in op je telefoon. Daarna keur je het scherm goed.' : 'Vul je wachtwoord in.') : 'Vul de code uit je app in. Telefoon kwijt? Gebruik een backupcode.'}
        </p>
        {setup && !local && <div className="errbox">Stel het wachtwoord in vanaf je eigen netwerk, niet via internet.</div>}
        {code !== null && <CodeVeld value={code} onChange={setCode} />}
        <input hidden={code !== null} className="input" type="password" autoFocus autoComplete={setup ? 'new-password' : 'current-password'} placeholder="Wachtwoord" value={pw} onChange={(e) => setPw(e.target.value)} aria-label="Wachtwoord" />
        {setup && <input className="input" type="password" autoComplete="new-password" placeholder="Nog een keer" value={pw2} onChange={(e) => setPw2(e.target.value)} aria-label="Wachtwoord herhalen" />}
        {setup && <span className="faint" style={{ fontSize: 12 }}>Minstens 10 tekens.</span>}
        {err && <div className="errbox">{err}</div>}
        <button className="btn primary" disabled={busy || !pw || code === ''}>{setup ? 'Wachtwoord instellen' : 'Inloggen'}</button>
      </form>
      {metQr && <QrInlog klaar={onDone} />}
    </div>
  );
}

const FixedInner = ({ children }: { id: string; on: unknown; children: ReactNode }) => <div className="tile-inner">{children}</div>;

// Meet de breedte pas als het raster echt op het scherm staat.
function Measured({ children }: { children: (width: number) => ReactNode }) {
  const { width, containerRef, mounted } = useContainerWidth();
  return <main ref={containerRef} className="grid-wrap">{mounted && children(width)}</main>;
}

// Meet hoe hoog de inhoud van een tegel is en meldt het aantal rasterrijen.
function AutoHeight({ id, on, children }: { id: string; on: (id: string, rows: number) => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => on(id, Math.ceil((el.offsetHeight + GAP) / RIJ)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [id, on]);
  return <div ref={ref} className="tile-inner">{children}</div>;
}



// Opgeslagen hoogte en y zijn in rijen van 60 px. Getoond wordt in rijtjes van 4 px (zonder tussenruimte;
// die zit in de tegelhoogte zelf), zodat elke tegel precies om zijn inhoud past.
const FINE = 15;
const RIJ = 4;
const GAP = 20;

function Dashboard() {
  const [layout, setLayout] = useState<Layout | null>(null);
  const [integrations, setIntegrations] = useState<Integration[]>([]);
  const [meta, setMeta] = useState<IntegrationType[]>([]);
  const [pageId, setPageId] = useState<string>(() => { try { return localStorage.getItem('dd-page') ?? ''; } catch { return ''; } });
  const [editing, setEditing] = useState(false);
  const [panel, setPanel] = useState<null | 'add' | 'appearance' | 'kop' | { widget: string }>(null);
  // Koppelingen liggen als los paneel erbovenop, zodat open tegelinstellingen blijven staan.
  const [intPanel, setIntPanel] = useState<{ type?: string } | null>(null);
  const [zoek, setZoek] = useState(false);
  const [weergave, wissel] = useWeergave();
  const [toast, setToast] = useState('');
  // Gemeten hoogte (in rijen) van tegels die meegroeien; niet opgeslagen, alleen getoond.
  const [autoH, setAutoH] = useState<Record<string, number>>({});
  // Tijdens slepen of groter/kleiner maken wachten met meten: een nieuwe hoogte halverwege laat
  // react-grid-layout de oude indeling terugzetten, en dan springt de tegel terug.
  const busy = useRef(false);
  // react-grid-layout houdt de stop-callbacks van een eerdere render vast; via deze ref
  // gebruiken ze altijd de huidige pagina en bewerkstand.
  const saveGrid = useRef<(l: GridLayout) => void>(() => {});
  const heldH = useRef<Record<string, number>>({});
  const onAutoH = useCallback((id: string, rows: number) => {
    if (busy.current) { heldH.current[id] = rows; return; }
    setAutoH((m) => (m[id] === rows ? m : { ...m, [id]: rows }));
  }, []);
  const hold = () => { busy.current = true; };
  const release = () => {
    busy.current = false;
    const h = heldH.current; heldH.current = {};
    if (Object.keys(h).length) setAutoH((m) => ({ ...m, ...h }));
  };
  // Op de telefoon ingeklapte tegels; per apparaat onthouden.
  const [folded, setFolded] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem('dd-folded') ?? '[]'); } catch { return []; } });
  const fold = (id: string) => setFolded((f) => {
    const n = f.includes(id) ? f.filter((x) => x !== id) : [...f, id];
    try { localStorage.setItem('dd-folded', JSON.stringify(n)); } catch { /* geen opslag */ }
    return n;
  });
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const reloadIntegrations = useCallback(async () => setIntegrations(await api('/integrations')), []);
  useEffect(() => {
    void (async () => {
      const [l, m, koppelingen] = await Promise.all([api<Layout>('/layout'), api<IntegrationType[]>('/meta'), api<Integration[]>('/integrations')]);
      setIntegrations(koppelingen);
      setMeta(m);
      setLayout(l);
    })();
  }, [reloadIntegrations]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setZoek(true); } };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  const { data: wacht } = usePoll<Wacht[]>(() => api('/watch'), 10, []);

  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const show = (e: Event) => { setToast((e as CustomEvent).detail); clearTimeout(t); t = setTimeout(() => setToast(''), 3500); };
    window.addEventListener('dd-toast', show);
    return () => window.removeEventListener('dd-toast', show);
  }, []);

  const page: Page | undefined = layout?.pages.find((p) => p.id === pageId) ?? layout?.pages[0];
  useEffect(() => { if (page) try { localStorage.setItem('dd-page', page.id); } catch { /* geen opslag */ } }, [page?.id]);

  // Alleen Tesla-tegels en nog niets van de auto binnen: dan een melding in plaats van overal dezelfde lege tegel.
  const autoVan = page?.widgets.length && page.widgets.every((w) => w.type.startsWith('tesla')) ? page.widgets.find((w) => w.settings.integration)?.settings.integration as string : undefined;
  const { data: auto } = usePoll<object>(autoVan ? () => op(autoVan, 'car') : null, 30, [autoVan]);
  const geenAuto = !!autoVan && !!auto && !Object.keys(auto).length && !editing;

  // Zonder auto blijft alleen de grote autotegel over.
  const zicht = geenAuto && page!.widgets.some((w) => w.type === 'teslacar') ? page!.widgets.filter((w) => w.type === 'teslacar') : page?.widgets ?? [];

  // Elke wijziging na een halve seconde opslaan.
  const commit = useCallback((next: Layout) => {
    setLayout(next);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      api('/layout', { method: 'PUT', body: next }).catch((e) => meld(`Opslaan mislukt: ${e.message}`));
    }, 500);
  }, []);

  const putPage = (p: Page) => layout && commit({ ...layout, pages: layout.pages.map((x) => (x.id === p.id ? p : x)) });
  const putWidget = (w: Widget) => page && putPage({ ...page, widgets: page.widgets.map((x) => (x.id === w.id ? w : x)) });

  // Plaats en maat zoals getoond: automatische hoogte en breedte toegepast.
  const gridLayout = (width: number) => {
    const colPx = (width - (COLS - 1) * GAP) / COLS;
    const items = zicht.map((w) => {
      const d = widgetDef(w.type);
      const autoW = isAutoWidth(w);
      const w2 = autoW ? Math.max(d?.min.w ?? 2, Math.min(COLS, Math.ceil((d!.contentWidth!(w) + GAP) / (colPx + GAP)))) : w.w;
      return { i: w.id, x: w.x, y: w.y * FINE, w: w2, h: isAuto(w) ? autoH[w.id] ?? w.h * FINE : w.h * FINE };
    });
    // Altijd in elkaar schuiven: geen gaten, ook als een tegel meegroeit.
    const packed = pack(items);
    return packed.map((b) => {
      const w = page!.widgets.find((x) => x.id === b.i)!;
      const d = widgetDef(w.type);
      const autoH2 = isAuto(w), autoW = isAutoWidth(w);
      const handles = autoW && autoH2 ? [] : autoW ? ['s' as const] : autoH2 ? ['e' as const] : ['se' as const];
      return { ...b, minW: d?.min.w ?? 2, minH: autoH2 ? 1 : (d?.min.h ?? 2) * FINE, isResizable: editing && handles.length > 0, resizeHandles: handles };
    });
  };

  const onLayoutChange = (l: GridLayout) => {
    if (!page || !editing) return;
    const pos = new Map(l.map((it) => [it.i, it]));
    let changed = false;
    const widgets = page.widgets.map((w) => {
      const p = pos.get(w.id);
      const auto = isAuto(w);
      const autoW = isAutoWidth(w);
      if (!p) return w;
      const y = Math.round(p.y / FINE), h = auto ? Math.ceil((autoH[w.id] ?? w.h * FINE) / FINE) : Math.max(1, Math.round(p.h / FINE));
      if (p.x === w.x && y === w.y && (autoW || p.w === w.w) && h === w.h) return w;
      changed = true;
      return { ...w, x: p.x, y, w: autoW ? w.w : p.w, h };
    });
    if (changed) putPage({ ...page, widgets });
  };
  saveGrid.current = onLayoutChange;

  const links = useMemo(() => (layout?.pages ?? []).flatMap((p) => p.widgets.filter((w) => w.type === 'links').flatMap((w) => w.settings.items ?? [])), [layout]);

  if (!layout || !page) return <Wall />;
  // Zonder eigen plaats neemt de kop die van de eerste weertegel.
  const plek = layout.pages.flatMap((p) => p.widgets).find((w) => w.type === 'weather' && w.settings.lat != null)?.settings ?? {};

  const addWidget = (type: string) => {
    const d = widgetDef(type)!;
    const bottom = page.widgets.reduce((m, w) => Math.max(m, w.y + w.h), 0);
    const w: Widget = { id: uid(), type, x: 0, y: bottom, w: d.size.w, h: d.size.h, settings: { ...d.defaults } };
    putPage({ ...page, widgets: [...page.widgets, w] });
    setPanel({ widget: w.id });
  };

  const addPage = () => {
    const p: Page = { id: uid(), name: 'Nieuw', widgets: [] };
    commit({ ...layout, pages: [...layout.pages, p] });
    setPageId(p.id);
  };
  const movePage = (id: string, d: number) => {
    const ps = [...layout.pages], i = ps.findIndex((p) => p.id === id), j = i + d;
    if (i < 0 || j < 0 || j >= ps.length) return;
    [ps[i], ps[j]] = [ps[j], ps[i]];
    commit({ ...layout, pages: ps });
  };
  const deletePage = (id: string) => {
    if (layout.pages.length < 2) return;
    commit({ ...layout, pages: layout.pages.filter((p) => p.id !== id) });
    setPageId(layout.pages.find((p) => p.id !== id)!.id);
  };

  const openWidget = panel && typeof panel === 'object' ? page.widgets.find((w) => w.id === panel.widget) : undefined;

  // Telefoon: eigen volgorde (page.mobile), daarna de rest van boven naar beneden zoals op de desktop.
  const mobileOrder = () => {
    const rank = new Map((page.mobile ?? []).map((id, i) => [id, i]));
    return [...page.widgets].sort((a, b) => (rank.get(a.id) ?? 1e3 + a.y * 12 + a.x) - (rank.get(b.id) ?? 1e3 + b.y * 12 + b.x));
  };
  const moveMobile = (id: string, d: number) => {
    const ids = mobileOrder().map((w) => w.id), i = ids.indexOf(id), j = i + d;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    putPage({ ...page, mobile: ids });
  };
  const hiddenMobile = new Set(page.mobileHidden ?? []);
  const toggleMobile = (id: string) => putPage({ ...page, mobileHidden: hiddenMobile.has(id) ? [...hiddenMobile].filter((x) => x !== id) : [...hiddenMobile, id] });

  const tiles = (narrow: boolean) => zicht.map((w) => {
    const d = widgetDef(w.type);
    if (!d) return <div key={w.id} className="glass tile"><div className="tile-body faint">Onbekende tegel</div></div>;
    const C = d.Component;
    const kaal = isKaal(w);
    const hasHead = editing || (!kaal && (!!w.title || !['clock', 'search'].includes(w.type)));
    const isFolded = narrow && hasHead && !editing && folded.includes(w.id);
    const auto = isAuto(w);
    const Inner = auto ? AutoHeight : FixedInner;
    const tegel = (
      <div key={w.id} className={`glass tile${editing ? ' editing' : ''}${auto ? ' auto' : ''}${kaal ? ' kaal' : ''}${narrow && hiddenMobile.has(w.id) ? ' m-hidden' : ''}`}>
        <Inner id={w.id} on={onAutoH}>
        {hasHead && (
          <div className="tile-head" onClick={narrow && !editing ? () => fold(w.id) : undefined} style={narrow && !editing ? { cursor: 'pointer' } : undefined}>
            <h2 className="t">{w.title ?? d.label}</h2>
            {narrow && !editing && (
              <button className="icon-btn sm" style={{ border: 0, background: 'transparent' }} aria-expanded={!isFolded} aria-label={isFolded ? 'Uitklappen' : 'Inklappen'}>
                <ChevronDown size={16} style={{ transform: isFolded ? 'rotate(-90deg)' : 'none', transition: 'transform .2s var(--ease)' }} />
              </button>
            )}
            {editing && (
              <span className="tile-tools">
                {narrow && <>
                  <button className="icon-btn sm" aria-label="Omhoog" onClick={() => moveMobile(w.id, -1)}><ArrowUp size={14} /></button>
                  <button className="icon-btn sm" aria-label="Omlaag" onClick={() => moveMobile(w.id, 1)}><ArrowDown size={14} /></button>
                  <button className="icon-btn sm" aria-label={hiddenMobile.has(w.id) ? 'Tonen op telefoon' : 'Verbergen op telefoon'} onClick={() => toggleMobile(w.id)}>
                    {hiddenMobile.has(w.id) ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </>}
                <button className="icon-btn sm" aria-label={`${w.title ?? d.label} instellen`} onClick={() => setPanel({ widget: w.id })}><Settings2 size={14} /></button>
              </span>
            )}
          </div>
        )}
        {(!isFolded || w.type === 'weather') && (
          <div className="tile-body" style={['clock', 'search'].includes(w.type) || isFolded ? { overflow: 'hidden' } : undefined}>
            <C widget={w} editing={editing} compact={isFolded} update={(settings) => putWidget({ ...w, settings })} />
          </div>
        )}
        </Inner>
      </div>
    );
    return narrow ? tegel : <div key={w.id} className="plek">{tegel}</div>;
  });

  return (
    <AppContext.Provider value={{ links, integrations, meta, reloadIntegrations, openIntegrations: (type) => setIntPanel({ type }) }}>
      <Wall />
      <header id="balk">
        <button className="merk" onClick={() => setPageId(layout.pages[0].id)} aria-label={`${layout.theme.name || 'OnyxDash'}, naar de eerste pagina`}>{MERK}<span className="woord">{layout.theme.name || 'OnyxDash'}</span></button>
        <nav className="glas" aria-label="Pagina's">
          {layout.pages.map((p) => {
            const I = icoonVan(p.name);
            return <button key={p.id} className="kies" aria-current={p.id === page.id ? 'page' : undefined} onClick={() => { setPageId(p.id); scrollTo(0, 0); }}><I size={19} strokeWidth={1.7} /><span>{p.name}</span><i aria-hidden="true">{p.name.split(' ')[0]}</i></button>;
          })}
        </nav>
        <div className="rechts">
          <button className="btn" onClick={() => setZoek(true)} aria-label="Zoeken"><Search size={18} /><span className="woord">Zoeken</span><kbd>{/Mac|iP/.test(navigator.platform) ? '⌘K' : 'Ctrl K'}</kbd></button>
          <button className="icon-btn" onClick={wissel} aria-label={`Weergave: ${weergave ?? 'volgt je apparaat'}`} title="Licht of donker">{weergave === 'licht' ? <Sun size={18} /> : weergave === 'donker' ? <Moon size={18} /> : <Contrast size={18} />}</button>
          <button className={`icon-btn${editing ? ' on' : ''}`} aria-label={editing ? 'Klaar met bewerken' : 'Dashboard bewerken'} title={editing ? 'Klaar' : 'Bewerken'} onClick={() => setEditing(!editing)}>{editing ? <Check size={18} /> : <Pencil size={18} />}</button>
        </div>
      </header>
      <div className="shell">
        <Kop page={page} eerste={page.id === layout.pages[0].id} wacht={wacht} plek={plek} editing={editing} onEdit={() => setPanel('kop')} />
        {editing && (
          <div className="glass bewerk">
            <button className="icon-btn sm" aria-label="Pagina naar links" disabled={layout.pages[0].id === page.id} onClick={() => movePage(page.id, -1)}><ChevronLeft size={16} /></button>
            <input className="input" aria-label="Paginanaam" value={page.name} maxLength={40} onChange={(e) => putPage({ ...page, name: e.target.value })} />
            <button className="icon-btn sm" aria-label="Pagina naar rechts" disabled={layout.pages[layout.pages.length - 1].id === page.id} onClick={() => movePage(page.id, 1)}><ChevronRight size={16} /></button>
            {layout.pages.length > 1 && <button className="icon-btn sm" aria-label="Pagina verwijderen" onClick={() => deletePage(page.id)}><X size={15} /></button>}
            <span className="spacer" />
            <button className="btn" onClick={() => setIntPanel({})}><Plug size={15} /> Koppelingen</button>
            <button className="btn" onClick={() => setPanel('appearance')}><SlidersHorizontal size={15} /> Instellingen</button>
            <a className="btn" href="/widgets"><Smartphone size={15} /> iPhone-widgets</a>
            <button className="btn" onClick={addPage}><Plus size={15} /> Pagina</button>
            <button className="btn primary" onClick={() => setPanel('add')}><Plus size={15} /> Tegel</button>
          </div>
        )}
        <ProblemBar data={wacht} onGo={(name) => { const pg = layout.pages.find((x) => x.name === name); if (pg) setPageId(pg.id); else if (name === 'Koppelingen') setIntPanel({}); }} />

        <Measured>{(width) => {
          const narrow = width < 760;
          return (<>
          {!page.widgets.length && (
            <div className="glass empty" style={{ padding: 40 }}>
              <div>Deze pagina is nog leeg.</div>
              <button className="btn primary" onClick={() => { setEditing(true); setPanel('add'); }}><Plus size={15} /> Tegel toevoegen</button>
            </div>
          )}
          {geenAuto && zicht.length > 1 ? (
            <div className="glas leeg"><Car size={34} strokeWidth={1.5} /><h2>Nog geen gegevens van de auto</h2><p>Zodra TeslaMate iets doorgeeft, verschijnen hier accu, klimaat, locatie, banden en de rest.</p></div>
          ) : narrow ? (
            <div className="stackgrid">
              {(() => { const t = tiles(true); return mobileOrder().filter((w) => zicht.includes(w) && (editing || !hiddenMobile.has(w.id))).map((w) => t[zicht.indexOf(w)]); })()}
            </div>
          ) : (
            <ReactGridLayout
              width={width}
              layout={gridLayout(width)}
              gridConfig={{ cols: COLS, rowHeight: RIJ, margin: [GAP, 0], containerPadding: [0, 0] }}
              dragConfig={{ enabled: editing, handle: '.tile-head', cancel: '.tile-tools' }}
              resizeConfig={{ enabled: editing, handles: ['se'] }}
              compactor={verticalCompactor}
              onDragStart={hold}
              onResizeStart={hold}
              onDragStop={(l) => { saveGrid.current(l); release(); }}
              onResizeStop={(l) => { saveGrid.current(l); release(); }}
            >
              {tiles(false)}
            </ReactGridLayout>
          )}
          {narrow && editing && <p className="faint" style={{ fontSize: 12.5, textAlign: 'center' }}>Met de pijltjes zet je de volgorde op je telefoon, met het oog verberg je een tegel alleen hier. De desktop blijft zoals hij is.</p>}
          </>);
        }}</Measured>
      </div>

      {panel === 'add' && (
        <Sheet title="Tegel toevoegen" onClose={() => setPanel(null)}>
          <TileSearch>{(q) => <div className="gallery">
            {WIDGETS.filter((d) => `${d.label} ${d.description} ${d.type}`.toLowerCase().includes(q)).map((d) => (
              <button key={d.type} onClick={() => addWidget(d.type)}>
                <d.icon size={20} color="var(--accent)" />
                <b>{d.label}</b>
                <span>{d.description}</span>
              </button>
            ))}
          </div>}</TileSearch>
        </Sheet>
      )}
            {openWidget && (
        <WidgetSettings
          key={openWidget.id}
          widget={openWidget}
          onClose={() => setPanel(null)}
          onSave={(w) => { putWidget(w); setPanel(null); }}
          onDelete={() => { putPage({ ...page, widgets: page.widgets.filter((x) => x.id !== openWidget.id) }); setPanel(null); }}
        />
      )}
      {panel === 'kop' && <KopPanel kop={kopVan(page, page.id === layout.pages[0].id)} plek={plek} onChange={(kop) => putPage({ ...page, kop })} onClose={() => setPanel(null)} />}
      {panel === 'appearance' && <AppearancePanel theme={layout.theme} onChange={(t) => commit({ ...layout, theme: t })} onClose={() => setPanel(null)} />}
      {intPanel && <IntegrationsPanel startType={intPanel.type} onClose={() => setIntPanel(null)} />}
      {zoek && <Zoeken layout={layout} naarPagina={setPageId} onClose={() => setZoek(false)} />}
      {toast && <div className="toast glass" role="status">{toast}</div>}
    </AppContext.Provider>
  );
}

// Rode balk bovenaan zolang iets 5 minuten of langer onbereikbaar is: wat, sinds wanneer en waar het staat.
function ProblemBar({ data, onGo }: { data: Wacht[] | null; onGo: (where: string) => void }) {
  const down = (data ?? []).filter((d) => d.confirmed);
  if (!down.length) return null;
  const time = (t: number) => new Date(t).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
  return (
    <div className="problem-bar" role="alert">
      <b>{down.length === 1 ? '1 probleem' : `${down.length} problemen`}</b>
      {down.map((d) => (
        <button key={d.key} type="button" onClick={() => onGo(d.where.split(' › ')[0])} title="Ga erheen">
          {d.name} is niet bereikbaar sinds {time(d.since)} <span>· {d.where}</span>
        </button>
      ))}
    </div>
  );
}

// Zoekveld boven de tegelkeuze; filtert op naam en omschrijving.
function TileSearch({ children }: { children: (q: string) => ReactNode }) {
  const [q, setQ] = useState('');
  return (
    <>
      <input className="input" autoFocus type="search" placeholder="Zoek een tegel…" aria-label="Zoek een tegel" value={q} onChange={(e) => setQ(e.target.value)} style={{ marginBottom: 12 }} />
      {children(q.trim().toLowerCase())}
    </>
  );
}
