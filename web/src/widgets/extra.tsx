// Extra tegels: energie en klimaat (Home Assistant), Docker-resources (Portainer),
// Plex-bibliotheken, Minecraft-spelers (Crafty), de Zipline-galerij, wie er thuis is,
// UniFi internet en wifi, en Proxmox-taken en -opslag.
import { useEffect, useState } from 'react';
import { Check, Clapperboard, Copy, EyeOff, File, Film, Flame, Globe, House, Minus, Music, Play, Plus, RotateCcw, Share2, Square, Tv, Wifi, Zap } from 'lucide-react';
import { fmtBytes, fmtDuration, fmtRate, op, usePoll } from '../api.ts';
import { Empty, Updated } from '../ui/controls.tsx';
import { alertMsg, Meter } from './infra.tsx';
import { ago, Spark, useAct } from './services.tsx';
import type { WidgetProps } from '../registry.tsx';

const ellipsis = { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } as const;
const fmtNum = (n: number, d = 0) => n.toLocaleString('nl-NL', { minimumFractionDigits: d, maximumFractionDigits: d });
const fmtW = (w: number) => (Math.abs(w) >= 1000 ? `${fmtNum(w / 1000, 2)} kW` : `${fmtNum(w)} W`);

function Big({ label, value, unit, tone }: { label: string; value: string; unit?: string; tone?: string }) {
  return (
    <div className="card" style={{ minWidth: 0, padding: '8px 10px' }}>
      <div className="muted" style={{ fontSize: 12 }}>{label}</div>
      <div className="num" style={{ fontSize: 19, fontWeight: 700, color: tone ? `var(--${tone})` : undefined }}>{value}<span className="faint" style={{ fontSize: 12, fontWeight: 500 }}> {unit}</span></div>
    </div>
  );
}

// Knop die eerst om bevestiging vraagt.
function Sure({ label, sure = 'Zeker?', busy, onGo, icon, danger }: { label: string; sure?: string; busy: boolean; onGo: () => Promise<unknown>; icon?: React.ReactNode; danger?: boolean }) {
  const [ask, setAsk] = useState(false);
  useEffect(() => { if (!ask) return; const t = setTimeout(() => setAsk(false), 4000); return () => clearTimeout(t); }, [ask]);
  return (
    <button className={`btn small${ask ? ' danger' : ''}`} disabled={busy} onClick={async () => { if (!ask && danger !== false) return setAsk(true); setAsk(false); await onGo(); }}>
      {icon}{ask ? sure : label}
    </button>
  );
}

/* ---------- Energie (Home Assistant) ---------- */

export function HaEnergyWidget({ widget }: WidgetProps) {
  const s = widget.settings;
  const since = new Date().setHours(0, 0, 0, 0);
  const { data: d, error, at } = usePoll<any>(
    s.integration ? () => op(s.integration, 'energy', { since, power: s.power, produced: s.produced, use: s.use, ret: s.ret, gas: s.gas }) : null,
    s.refresh ?? 30, [s.integration, s.refresh, since, s.power, s.produced, s.use, s.ret, s.gas],
  );
  if (!s.integration) return <Empty>Kies een Home Assistant-koppeling in de instellingen.</Empty>;
  if (!d) return <Empty>{error ?? 'Energie ophalen…'}</Empty>;
  const net = d.power == null ? null : d.power - (d.produced ?? 0);
  const prod = d.series.produced.some((v: number) => v > 0);
  const max = Math.max(100, ...d.series.power, ...d.series.produced);
  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="row" style={{ gap: 10, alignItems: 'baseline' }}>
        <Zap size={18} style={{ color: net != null && net < 0 ? 'var(--ok)' : 'var(--warn)', alignSelf: 'center' }} />
        <span className="num" style={{ fontSize: 30, fontWeight: 750, letterSpacing: '-0.02em' }}>{net == null ? '–' : fmtW(Math.abs(net))}</span>
        <span className="muted" style={{ fontSize: 13 }}>{net == null ? '' : net < 0 ? 'terug aan het net' : 'van het net'}</span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(96px, 1fr))', gap: 8 }}>
        {d.use != null && <Big label="Verbruikt vandaag" value={fmtNum(d.use, 2)} unit="kWh" />}
        {d.ret != null && (d.ret > 0 || prod) && <Big label="Teruggeleverd" value={fmtNum(d.ret, 2)} unit="kWh" tone="ok" />}
        {d.gas != null && <Big label="Gas vandaag" value={fmtNum(d.gas, 2)} unit="m³" />}
      </div>
      <div style={{ display: 'grid', gap: 4 }}>
        <Spark max={max} height={70} series={[{ values: d.series.power, color: 'var(--warn)' }, ...(prod ? [{ values: d.series.produced, color: 'var(--ok)' }] : [])]} />
        <div className="row faint num" style={{ fontSize: 11, justifyContent: 'space-between' }}><span>00:00</span><span>piek {fmtW(Math.max(...d.series.power))}</span><span>nu</span></div>
      </div>
      {d.missing.length > 0 && <div className="faint" style={{ fontSize: 12 }}>Niet gevonden in Home Assistant: {d.missing.join(', ')}. Pas de sensoren aan in de instellingen.</div>}
      <div className="row" style={{ justifyContent: 'flex-end' }}><Updated at={at} error={error} /></div>
    </div>
  );
}

/* ---------- Klimaat (Home Assistant) ---------- */

const HVAC: Record<string, string> = { off: 'Uit', heat: 'Verwarmen', cool: 'Koelen', auto: 'Auto', heat_cool: 'Auto', dry: 'Drogen', fan_only: 'Ventilator' };
const PRESET: Record<string, string> = { away: 'Weg', home: 'Thuis', auto: 'Schema', eco: 'Eco', comfort: 'Comfort', sleep: 'Slapen', boost: 'Boost', none: 'Geen' };
const ACTION: Record<string, string> = { heating: 'Verwarmt', cooling: 'Koelt', idle: 'Stand-by', off: 'Uit', drying: 'Droogt', fan: 'Ventileert' };

export function HaClimateWidget({ widget, update }: WidgetProps) {
  const s = widget.settings;
  const { data, error, at, reload } = usePoll<any[]>(s.integration && s.entity ? () => op(s.integration, 'states', { ids: [s.entity] }) : null, s.refresh ?? 15, [s.integration, s.entity, s.refresh]);
  const { data: all } = usePoll<any[]>(s.integration && !s.entity ? () => op(s.integration, 'entities') : null, 3600, [s.integration, s.entity]);
  const [target, setTarget] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const e = data?.[0];
  useEffect(() => setTarget(null), [e?.attrs.temperature]);
  if (!s.integration) return <Empty>Kies een Home Assistant-koppeling in de instellingen.</Empty>;
  if (!s.entity) {
    const list = (all ?? []).filter((x) => x.domain === 'climate');
    return (
      <div className="stack" style={{ gap: 8 }}>
        <div className="muted" style={{ fontSize: 13 }}>Kies een thermostaat:</div>
        {list.map((x) => <button key={x.id} className="btn small" onClick={() => update({ ...s, entity: x.id })}>{x.name}</button>)}
        {all && !list.length && <div className="faint" style={{ fontSize: 13 }}>Geen thermostaat gevonden in Home Assistant.</div>}
      </div>
    );
  }
  if (!e) return <Empty>{error ?? (data ? `${s.entity} niet gevonden.` : 'Thermostaat ophalen…')}</Empty>;
  const a = e.attrs;
  // Sommige thermostaten melden stappen van 0,1°; per klik een halve graad is prettiger.
  const step = Math.max(a.target_temp_step ?? 0.5, 0.5);
  const t = target ?? a.temperature;
  const call = async (service: string, extra: Record<string, unknown>) => {
    setBusy(true);
    try { await op(s.integration, 'call', { entity: e.id, service, data: extra }); setTimeout(reload, 800); } catch (err) { alertMsg((err as Error).message); setTarget(null); } finally { setBusy(false); }
  };
  const bump = (d: number) => {
    const v = Math.min(a.max_temp ?? 30, Math.max(a.min_temp ?? 5, Math.round(((t ?? 20) + d) / step) * step));
    setTarget(v);
    void call('set_temperature', { temperature: v });
  };
  const heating = a.hvac_action === 'heating';
  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="row" style={{ gap: 8 }}>
        <b style={{ ...ellipsis, fontSize: 14 }}>{e.name}</b>
        {a.hvac_action && <span className={`chip ${heating ? 'warn' : ''}`}>{heating && <Flame size={12} />} {ACTION[a.hvac_action] ?? a.hvac_action}</span>}
      </div>
      <div className="row" style={{ gap: 14, justifyContent: 'center' }}>
        <button className="icon-btn" aria-label="Kouder" disabled={busy || t == null} onClick={() => bump(-step)}><Minus size={20} /></button>
        <div style={{ textAlign: 'center', minWidth: 120 }}>
          <div className="num" style={{ fontSize: 44, fontWeight: 750, letterSpacing: '-0.03em', lineHeight: 1.05, color: heating ? 'var(--warn)' : undefined }}>{t == null ? '–' : fmtNum(t, 1)}°</div>
          <div className="muted num" style={{ fontSize: 13 }}>nu {a.current_temperature == null ? '–' : `${fmtNum(a.current_temperature, 1)}°`}{a.current_humidity != null ? ` · ${fmtNum(a.current_humidity)}%` : ''}</div>
        </div>
        <button className="icon-btn" aria-label="Warmer" disabled={busy || t == null} onClick={() => bump(step)}><Plus size={20} /></button>
      </div>
      {(a.hvac_modes ?? []).length > 1 && (
        <div className="row wrap" style={{ gap: 6, justifyContent: 'center' }}>
          {a.hvac_modes.map((m: string) => <button key={m} className={`btn small${e.state === m ? ' primary' : ''}`} disabled={busy} onClick={() => call('set_hvac_mode', { hvac_mode: m })}>{HVAC[m] ?? m}</button>)}
        </div>
      )}
      {(a.preset_modes ?? []).length > 0 && (
        <div className="row wrap" style={{ gap: 6, justifyContent: 'center' }}>
          {a.preset_modes.map((m: string) => <button key={m} className={`btn small${a.preset_mode === m ? ' primary' : ''}`} disabled={busy} onClick={() => call('set_preset_mode', { preset_mode: m })}>{PRESET[m] ?? m}</button>)}
        </div>
      )}
      <div className="row" style={{ justifyContent: 'flex-end' }}><Updated at={at} error={error} /></div>
    </div>
  );
}

/* ---------- Docker-resources (Portainer) ---------- */

export function DockerStatsWidget({ widget }: WidgetProps) {
  const s = widget.settings;
  const { data, error, at, reload } = usePoll<any[]>(s.integration ? () => op(s.integration, 'stats') : null, s.refresh ?? 30, [s.integration, s.refresh]);
  const { busy, act } = useAct(s.integration, reload);
  if (!s.integration) return <Empty>Kies een Portainer-koppeling in de instellingen.</Empty>;
  if (!data) return <Empty>{error ?? 'Containers meten…'}</Empty>;
  const sort = s.sort ?? 'cpu';
  const list = [...data].sort((a, b) => sort === 'name' ? a.name.localeCompare(b.name) : (b[sort] ?? -1) - (a[sort] ?? -1));
  const hosts = new Set(data.map((c) => c.host)).size;
  const maxMem = Math.max(1, ...data.map((c) => c.mem ?? 0));
  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="list scroll-y" style={{ gap: 8, maxHeight: (s.rows ?? 10) * 40, gridTemplateColumns: 'minmax(0, 1fr)' }}>
        {list.map((c) => (
          <div key={c.id} style={{ display: 'grid', gap: 3, gridTemplateColumns: 'minmax(0, 1fr)' }}>
            <div className="row num" style={{ gap: 8, fontSize: 13 }}>
              <b style={ellipsis} title={c.status}>{c.name}</b>
              {hosts > 1 && <span className="faint" style={{ fontSize: 11.5, whiteSpace: 'nowrap' }}>{c.host}</span>}
              <span className="num" style={{ fontSize: 12, width: 52, textAlign: 'right' }}>{c.cpu == null ? '–' : `${fmtNum(c.cpu, 1)}%`}</span>
              <span className="muted num" style={{ fontSize: 12, width: 64, textAlign: 'right' }}>{c.mem == null ? '–' : fmtBytes(c.mem)}</span>
              {s.allowActions !== false && <RestartBtn busy={busy} onGo={() => act({ action: 'restart', endpoint: c.endpoint, id: c.id }, `${c.name} herstart`)} />}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
              <div className={`bar ${(c.cpu ?? 0) / c.cpus > 80 ? 'err' : (c.cpu ?? 0) / c.cpus > 50 ? 'warn' : ''}`} style={{ height: 4 }} title="CPU"><i style={{ width: `${Math.min(100, (c.cpu ?? 0) / c.cpus)}%` }} /></div>
              <div className="bar" style={{ height: 4 }} title="Geheugen"><i style={{ width: `${((c.mem ?? 0) / maxMem) * 100}%`, opacity: 0.6 }} /></div>
            </div>
          </div>
        ))}
        {!list.length && <div className="faint" style={{ fontSize: 13 }}>Geen draaiende containers.</div>}
      </div>
      <div className="row faint" style={{ fontSize: 11.5, gap: 10 }}>
        <span>links CPU (van alle kernen), rechts geheugen</span>
        <span style={{ flex: 1 }} />
        <Updated at={at} error={error} />
      </div>
    </div>
  );
}

function RestartBtn({ busy, onGo }: { busy: boolean; onGo: () => Promise<unknown> }) {
  const [ask, setAsk] = useState(false);
  useEffect(() => { if (!ask) return; const t = setTimeout(() => setAsk(false), 4000); return () => clearTimeout(t); }, [ask]);
  return ask
    ? <button className="btn small danger" style={{ padding: '2px 8px', minHeight: 0 }} disabled={busy} onClick={async () => { setAsk(false); await onGo(); }}>Herstart?</button>
    : <button className="icon-btn sm" aria-label="Herstarten" disabled={busy} onClick={() => setAsk(true)}><RotateCcw size={13} /></button>;
}

/* ---------- Plex-bibliotheken ---------- */

const LIB_ICON: Record<string, typeof Film> = { movie: Film, show: Tv, artist: Music };
const LIB_UNIT: Record<string, [string, string]> = { movie: ['film', 'films'], show: ['serie', 'series'], artist: ['artiest', 'artiesten'], photo: ['foto', "foto's"] };

export function PlexLibrariesWidget({ widget }: WidgetProps) {
  const s = widget.settings;
  const { data: d, error, at } = usePoll<any>(s.integration ? () => op(s.integration, 'libraries', { take: s.posters ?? 8 }) : null, s.refresh ?? 300, [s.integration, s.refresh, s.posters]);
  if (!s.integration) return <Empty>Kies een Plex-koppeling in de instellingen.</Empty>;
  if (!d) return <Empty>{error ?? 'Plex ophalen…'}</Empty>;
  const now = Date.now() / 1000;
  return (
    <div className="stack" style={{ gap: 12 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 8 }}>
        {d.libs.map((l: any) => {
          const Icon = LIB_ICON[l.type] ?? Clapperboard;
          const u = LIB_UNIT[l.type];
          return (
            <div key={l.key} className="card" style={{ minWidth: 0, padding: '8px 10px' }}>
              <div className="row muted" style={{ gap: 6, fontSize: 12 }}><Icon size={13} /><span style={ellipsis}>{l.title}</span></div>
              <div className="num" style={{ fontSize: 20, fontWeight: 700 }}>{fmtNum(l.count)}<span className="faint" style={{ fontSize: 12, fontWeight: 500 }}> {u ? u[l.count === 1 ? 0 : 1] : ''}</span></div>
              {l.sub != null && <div className="faint num" style={{ fontSize: 11.5 }}>{fmtNum(l.sub)} {l.type === 'show' ? 'afleveringen' : 'albums'}</div>}
            </div>
          );
        })}
      </div>
      {s.posters !== 0 && d.recent.length > 0 && (
        <>
          <div className="section-t" style={{ margin: 0 }}>Laatst toegevoegd</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(84px, 1fr))', gap: 10 }}>
            {d.recent.map((r: any, i: number) => (
              <div key={i} style={{ minWidth: 0, display: 'grid', gap: 4 }} title={`${r.title}${r.sub ? ` · ${r.sub}` : ''}`}>
                <div style={{ aspectRatio: '2 / 3', borderRadius: 8, overflow: 'hidden', background: 'var(--glass-2, rgba(127,127,127,.15))' }}>
                  {r.thumb && <img src={`/api/plex/${s.integration}/thumb?p=${encodeURIComponent(r.thumb)}`} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} onError={(e) => { e.currentTarget.style.display = 'none'; }} />}
                </div>
                <div style={{ ...ellipsis, flex: 'none', fontSize: 12, fontWeight: 600 }}>{r.title}</div>
                <div className="faint" style={{ ...ellipsis, flex: 'none', fontSize: 11 }}>{r.at ? `${ago(now - r.at)} geleden` : r.sub}</div>
              </div>
            ))}
          </div>
        </>
      )}
      <div className="row" style={{ justifyContent: 'flex-end' }}><Updated at={at} error={error} /></div>
    </div>
  );
}

/* ---------- Minecraft-spelers (Crafty) ---------- */

export function CraftyPlayersWidget({ widget }: WidgetProps) {
  const s = widget.settings;
  const { data, error, at, reload } = usePoll<any[]>(s.integration ? () => op(s.integration, 'servers') : null, s.refresh ?? 15, [s.integration, s.refresh]);
  const { busy, act } = useAct(s.integration, reload);
  if (!s.integration) return <Empty>Kies een Crafty-koppeling in de instellingen.</Empty>;
  if (!data) return <Empty>{error ?? 'Servers ophalen…'}</Empty>;
  if (!data.length) return <Empty>Nog geen servers in Crafty.</Empty>;
  const now = Date.now() / 1000;
  return (
    <div className="stack" style={{ gap: 16 }}>
      {data.map((sv) => {
        const up = sv.started && sv.running ? now - Date.parse(sv.started.replace(' ', 'T')) / 1000 : null;
        const mem = /^\d+$/.test(sv.mem) ? fmtBytes(Number(sv.mem)) : sv.mem;
        return (
          <div key={sv.id} className="stack" style={{ gap: 10 }}>
            <div className="row" style={{ gap: 8 }}>
              <span className={`dot ${sv.crashed ? 'err' : sv.running ? 'ok' : ''}`} />
              <b style={{ ...ellipsis, fontSize: 14 }}>{sv.name}</b>
              <span className={`chip ${sv.crashed ? 'err' : sv.running ? 'ok' : ''}`}>{sv.crashed ? 'Gecrasht' : sv.busy ? 'Bezig…' : sv.running ? 'Online' : 'Uit'}</span>
            </div>
            <div className="row" style={{ gap: 10, alignItems: 'baseline' }}>
              <span className="num" style={{ fontSize: 30, fontWeight: 750 }}>{sv.running ? sv.online : '–'}</span>
              <span className="muted num" style={{ fontSize: 13 }}>/ {sv.max} spelers</span>
              <span style={{ flex: 1 }} />
              <span className="faint num" style={{ fontSize: 12, textAlign: 'right' }}>{[sv.version, up != null && up > 0 ? `${ago(up)} aan` : ''].filter(Boolean).join(' · ')}</span>
            </div>
            {sv.players.length > 0 && (
              <div className="row wrap" style={{ gap: 6 }}>
                {sv.players.map((p: string) => (
                  <span key={p} className="chip" style={{ gap: 6, paddingLeft: 4 }}>
                    <img src={`https://mc-heads.net/avatar/${encodeURIComponent(p)}/20`} width={18} height={18} alt="" style={{ borderRadius: 4, imageRendering: 'pixelated' }} onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                    {p}
                  </span>
                ))}
              </div>
            )}
            {sv.running && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <Meter label="CPU" used={sv.cpu} total={100} text={`${fmtNum(sv.cpu, 1)}%`} />
                <Meter label="Geheugen" used={sv.memPct} total={100} text={mem || `${sv.memPct}%`} />
              </div>
            )}
            {(sv.world || sv.worldSize) && <div className="faint" style={{ fontSize: 12 }}>Wereld {sv.world}{sv.worldSize ? ` · ${sv.worldSize}` : ''}</div>}
            {s.allowActions !== false && (
              <div className="row wrap" style={{ gap: 6 }}>
                {sv.running
                  ? <>
                    <Sure label=" Herstarten" sure=" Zeker? Herstarten" icon={<RotateCcw size={13} />} busy={busy || sv.busy} onGo={() => act({ action: 'restart', id: sv.id }, 'Server herstart')} />
                    <Sure label=" Stoppen" sure=" Zeker? Stoppen" icon={<Square size={13} />} busy={busy || sv.busy} onGo={() => act({ action: 'stop', id: sv.id }, 'Server stopt')} />
                  </>
                  : <Sure label=" Starten" icon={<Play size={13} />} danger={false} busy={busy || sv.busy} onGo={() => act({ action: 'start', id: sv.id }, 'Server start')} />}
              </div>
            )}
          </div>
        );
      })}
      <div className="row" style={{ justifyContent: 'flex-end' }}><Updated at={at} error={error} /></div>
    </div>
  );
}

/* ---------- Zipline-galerij ---------- */

export function ZiplineGalleryWidget({ widget }: WidgetProps) {
  const s = widget.settings;
  const { data, error, at } = usePoll<any[]>(s.integration ? () => op(s.integration, 'files', { take: s.take ?? 12 }) : null, s.refresh ?? 120, [s.integration, s.refresh, s.take]);
  const [copied, setCopied] = useState('');
  if (!s.integration) return <Empty>Kies een Zipline-koppeling in de instellingen.</Empty>;
  if (!data) return <Empty>{error ?? 'Bestanden ophalen…'}</Empty>;
  if (!data.length) return <Empty>Nog niets geüpload.</Empty>;
  const copy = async (url: string) => {
    try { await navigator.clipboard.writeText(url); setCopied(url); setTimeout(() => setCopied(''), 1500); } catch { window.open(url, '_blank', 'noopener'); }
  };
  const now = Date.now() / 1000;
  return (
    <div className="stack" style={{ gap: 8 }}>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${s.size ?? 96}px, 1fr))`, gap: 8 }}>
        {data.map((f) => (
          <button key={f.url} type="button" onClick={() => copy(f.url)} title={`${f.name} · ${fmtBytes(f.size)} · ${f.views}× bekeken\nKlik: link kopiëren`}
            style={{ position: 'relative', aspectRatio: '1', padding: 0, border: 0, borderRadius: 10, overflow: 'hidden', cursor: 'pointer', background: 'var(--glass-2, rgba(127,127,127,.15))', color: 'inherit' }}>
            {f.img
              ? <img src={f.img} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
              : <div className="stack" style={{ height: '100%', alignItems: 'center', justifyContent: 'center', gap: 4 }}><File size={22} /><span className="faint" style={{ fontSize: 11 }}>{(f.name.split('.').pop() ?? '').toUpperCase()}</span></div>}
            <span style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: '14px 6px 4px', fontSize: 10.5, textAlign: 'left', color: '#fff', background: 'linear-gradient(transparent, rgba(0,0,0,.65))', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {f.at ? `${ago(now - Date.parse(f.at) / 1000)} geleden` : f.name}
            </span>
            {copied === f.url && <span className="row" style={{ position: 'absolute', inset: 0, justifyContent: 'center', background: 'rgba(0,0,0,.5)', color: '#fff', gap: 4, fontSize: 12 }}><Check size={16} /> Gekopieerd</span>}
          </button>
        ))}
      </div>
      <div className="row faint" style={{ fontSize: 11.5 }}><Copy size={11} />&nbsp;klik op een bestand om de link te kopiëren<span style={{ flex: 1 }} /><Updated at={at} error={error} /></div>
    </div>
  );
}


/* ---------- Wie is thuis (Home Assistant) ---------- */

export function HaPersonsWidget({ widget }: WidgetProps) {
  const s = widget.settings;
  const { data, error, at } = usePoll<any[]>(s.integration ? () => op(s.integration, 'persons') : null, s.refresh ?? 30, [s.integration, s.refresh]);
  if (!s.integration) return <Empty>Kies een Home Assistant-koppeling in de instellingen.</Empty>;
  if (!data) return <Empty>{error ?? 'Personen ophalen…'}</Empty>;
  const list = data.filter((p) => !s.hideUnknown || p.state !== 'unknown');
  if (!list.length) return <Empty>Geen personen in Home Assistant.</Empty>;
  const now = Date.now() / 1000;
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 10 }}>
        {list.map((p) => {
          const home = p.state === 'home', unknown = p.state === 'unknown' || p.state === 'unavailable';
          const label = home ? 'Thuis' : p.state === 'not_home' ? 'Weg' : unknown ? 'Onbekend' : p.state;
          return (
            <div key={p.id} className="row" style={{ gap: 10, minWidth: 0 }}>
              <div style={{ position: 'relative', flex: 'none' }}>
                <div style={{ width: 44, height: 44, borderRadius: '50%', overflow: 'hidden', display: 'grid', placeItems: 'center', background: 'var(--glass-2, rgba(127,127,127,.15))', fontWeight: 700, fontSize: 17, opacity: home ? 1 : 0.55, filter: home ? undefined : 'grayscale(.7)' }}>
                  {p.picture
                    ? <img src={`/api/ha/${s.integration}/person/${p.id}`} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                    : p.name.slice(0, 1).toUpperCase()}
                </div>
                <span className={`dot ${home ? 'ok' : unknown ? '' : 'warn'}`} style={{ position: 'absolute', right: 0, bottom: 1, boxShadow: '0 0 0 2px var(--bg, #000)' }} />
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ ...ellipsis, display: 'block', fontWeight: 650, fontSize: 14, textTransform: 'capitalize' }}>{p.name}</div>
                <div className="row" style={{ gap: 5, fontSize: 12 }}>
                  {home && <House size={12} style={{ color: 'var(--ok)' }} />}
                  <span style={{ color: home ? 'var(--ok)' : undefined }} className={home ? '' : 'muted'}>{label}</span>
                </div>
                {!unknown && p.since && <div className="faint" style={{ fontSize: 11.5 }}>sinds {ago(now - Date.parse(p.since) / 1000)}{ago(now - Date.parse(p.since) / 1000) === 'net' ? '' : ' geleden'}</div>}
              </div>
            </div>
          );
        })}
      </div>
      <div className="row" style={{ justifyContent: 'flex-end' }}><Updated at={at} error={error} /></div>
    </div>
  );
}

/* ---------- UniFi internet ---------- */

export function UnifiInternetWidget({ widget }: WidgetProps) {
  const s = widget.settings;
  const { data: d, error, at } = usePoll<any>(s.integration ? () => op(s.integration, 'internet') : null, s.refresh ?? 15, [s.integration, s.refresh]);
  if (!s.integration) return <Empty>Kies een UniFi-koppeling in de instellingen.</Empty>;
  if (!d) return <Empty>{error ?? 'Internet ophalen…'}</Empty>;
  const now = Date.now() / 1000;
  const st = d.speedtest;
  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="row" style={{ gap: 8 }}>
        <Globe size={16} style={{ color: d.online ? 'var(--ok)' : 'var(--err)' }} />
        <b style={{ ...ellipsis, fontSize: 14 }}>{d.isp || 'Internet'}</b>
        <span className={`chip ${d.online ? 'ok' : 'err'}`}>{d.online ? 'Online' : 'Offline'}</span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(90px, 1fr))', gap: 8 }}>
        <Big label="Latency" value={d.latency == null ? '–' : fmtNum(d.latency)} unit="ms" tone={d.latency > 50 ? 'warn' : undefined} />
        <Big label="Beschikbaar (24 u)" value={d.availability == null ? '–' : fmtNum(d.availability, d.availability < 100 ? 2 : 0)} unit="%" tone={d.availability != null && d.availability < 99.5 ? 'warn' : undefined} />
        <Big label="Uptime" value={d.uptime == null ? '–' : fmtDuration(d.uptime)} />
      </div>
      <div className="row num" style={{ gap: 14, fontSize: 13 }}>
        <span>↓ {fmtRate(d.rx)}</span><span>↑ {fmtRate(d.tx)}</span>
        <span style={{ flex: 1 }} />
        {d.drops != null && <span className={d.drops ? 'muted' : 'faint'} style={{ fontSize: 12 }}>{d.drops}× weggevallen</span>}
      </div>
      {st && (
        <div className="card" style={{ padding: '8px 10px', display: 'grid', gap: 2 }}>
          <div className="row" style={{ fontSize: 12 }}><span className="muted">Speedtest</span><span style={{ flex: 1 }} /><span className="faint">{ago(now - st.at)}{ago(now - st.at) === 'net' ? '' : ' geleden'}</span></div>
          <div className="row num" style={{ gap: 14, fontSize: 15, fontWeight: 650 }}>
            <span>↓ {fmtNum(st.down)} <span className="faint" style={{ fontSize: 11, fontWeight: 500 }}>Mbit/s</span></span>
            <span>↑ {fmtNum(st.up)} <span className="faint" style={{ fontSize: 11, fontWeight: 500 }}>Mbit/s</span></span>
            <span className="muted" style={{ fontSize: 13, fontWeight: 500 }}>{st.ping} ms</span>
          </div>
        </div>
      )}
      {s.monitors !== false && d.monitors.length > 0 && (
        <div className="list" style={{ gap: 3 }}>
          {d.monitors.map((m: any, i: number) => (
            <div key={i} className="row num" style={{ gap: 8, fontSize: 12.5 }}>
              <span className={`dot ${m.availability >= 99.5 ? 'ok' : m.availability >= 95 ? 'warn' : 'err'}`} />
              <span style={ellipsis}>{m.target}</span>
              <span className="faint">{m.type === 'dns' ? 'DNS' : 'ping'}</span>
              <span style={{ width: 46, textAlign: 'right' }}>{m.latency} ms</span>
            </div>
          ))}
        </div>
      )}
      <div className="row faint num" style={{ fontSize: 11.5, gap: 8 }}>
        {d.gw && <span style={ellipsis}>{d.gw}{d.gwCpu != null ? ` · CPU ${fmtNum(d.gwCpu)}%` : ''}{d.gwMem != null ? ` · geheugen ${fmtNum(d.gwMem)}%` : ''}</span>}
        <Updated at={at} error={error} />
      </div>
    </div>
  );
}

/* ---------- UniFi wifi ---------- */

export function UnifiWifiWidget({ widget }: WidgetProps) {
  const s = widget.settings;
  const { data: d, error, at } = usePoll<any>(s.integration ? () => op(s.integration, 'wifi') : null, s.refresh ?? 30, [s.integration, s.refresh]);
  if (!s.integration) return <Empty>Kies een UniFi-koppeling in de instellingen.</Empty>;
  if (!d) return <Empty>{error ?? 'Wifi ophalen…'}</Empty>;
  if (!d.aps.length) return <Empty>Geen access points gevonden.</Empty>;
  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="row wrap" style={{ gap: 6 }}>
        {d.ssids.map((w: any) => (
          <span key={w.name} className={`chip ${w.sta ? 'ok' : ''}`} title={w.bands.join(' + ')}>
            {w.hidden ? <EyeOff size={11} /> : <Wifi size={11} />} {w.name} <b className="num">{w.sta}</b>
          </span>
        ))}
      </div>
      {d.aps.map((ap: any) => (
        <div key={ap.id} className="stack" style={{ gap: 6 }}>
          <div className="row" style={{ gap: 8 }}>
            <span className={`dot ${ap.online ? 'ok' : 'err'}`} />
            <b style={{ ...ellipsis, fontSize: 13.5 }}>{ap.name}</b>
            <span className="muted num" style={{ fontSize: 12 }}>{ap.sta} {ap.sta === 1 ? 'apparaat' : 'apparaten'}</span>
          </div>
          {ap.radios.map((r: any) => (
            <div key={r.band} style={{ display: 'grid', gridTemplateColumns: '64px minmax(0, 1fr) 70px', gap: 8, alignItems: 'center', fontSize: 12, paddingLeft: 17 }} className="num">
              <span className="muted">{r.band}</span>
              <div title={`Kanaal ${r.channel}: ${r.busy ?? '?'}% bezet${r.satisfaction != null ? `, tevredenheid ${r.satisfaction}%` : ''}`} style={{ display: 'grid', gap: 2 }}>
                <div className={`bar ${r.busy > 70 ? 'err' : r.busy > 45 ? 'warn' : ''}`} style={{ height: 5 }}><i style={{ width: `${r.busy ?? 0}%` }} /></div>
                <span className="faint" style={{ fontSize: 11 }}>kanaal {r.channel} · {r.busy ?? '?'}% bezet{r.satisfaction != null ? ` · ${r.satisfaction}% tevreden` : ''}</span>
              </div>
              <span style={{ textAlign: 'right' }}>{r.sta} {r.sta === 1 ? 'client' : 'clients'}</span>
            </div>
          ))}
        </div>
      ))}
      <div className="row" style={{ justifyContent: 'flex-end' }}><Updated at={at} error={error} /></div>
    </div>
  );
}

/* ---------- Proxmox-taken ---------- */

const TASK: Record<string, string> = {
  vzdump: 'Back-up', qmstart: 'Start VM', vzstart: 'Start LXC', qmstop: 'Stop VM', vzstop: 'Stop LXC', qmshutdown: 'Afsluiten VM', vzshutdown: 'Afsluiten LXC',
  qmreboot: 'Herstart VM', vzreboot: 'Herstart LXC', qmcreate: 'Nieuwe VM', vzcreate: 'Nieuwe LXC', qmdestroy: 'VM verwijderd', vzdestroy: 'LXC verwijderd',
  qmclone: 'VM klonen', vzclone: 'LXC klonen', qmsnapshot: 'Snapshot VM', vzsnapshot: 'Snapshot LXC', qmrollback: 'Snapshot terug VM', vzrollback: 'Snapshot terug LXC',
  qmigrate: 'Migratie VM', vzmigrate: 'Migratie LXC', qmrestore: 'Herstel VM', vzrestore: 'Herstel LXC', aptupdate: 'Updates zoeken', startall: 'Alles starten', stopall: 'Alles stoppen',
  push_file: 'Bestand naar gast', vncproxy: 'Console', vncshell: 'Shell', termproxy: 'Shell', spiceproxy: 'Console', imgcopy: 'Schijf kopiëren', resize: 'Schijf vergroten',
  qmmove: 'Schijf verplaatsen', move_volume: 'Schijf verplaatsen', srvreload: 'Dienst herladen', srvrestart: 'Dienst herstarten', download: 'Downloaden', imgdel: 'Schijf verwijderd',
};

export function PveTasksWidget({ widget }: WidgetProps) {
  const s = widget.settings;
  const { data, error, at } = usePoll<any[]>(s.integration ? () => op(s.integration, 'tasks', { consoles: !!s.consoles }) : null, s.refresh ?? 30, [s.integration, s.refresh, s.consoles]);
  if (!s.integration) return <Empty>Kies een Proxmox-koppeling in de instellingen.</Empty>;
  if (!data) return <Empty>{error ?? 'Taken ophalen…'}</Empty>;
  const list = s.failedOnly ? data.filter((t) => !t.running && !t.ok) : data;
  const now = Date.now() / 1000;
  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="list scroll-y" style={{ gap: 6, maxHeight: (s.rows ?? 10) * 34, gridTemplateColumns: 'minmax(0, 1fr)' }}>
        {list.map((t) => (
          <div key={t.upid} style={{ display: 'grid', gap: 1 }}>
            <div className="row num" style={{ gap: 8, fontSize: 13 }}>
              <span className={`dot ${t.running ? 'warn' : t.ok ? 'ok' : t.warn ? 'warn' : 'err'}`} />
              <b style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{TASK[t.type] ?? t.type}</b>
              <span className="muted" style={ellipsis}>{t.id ? `${t.id}${t.name ? ` ${t.name}` : ''}` : ''}</span>
              <span className="faint" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{t.running ? 'bezig' : `${ago(now - t.start)}${ago(now - t.start) === 'net' ? '' : ' geleden'}`}</span>
            </div>
            {!t.running && !t.ok && <div style={{ fontSize: 11.5, paddingLeft: 17, color: t.warn ? 'var(--warn)' : 'var(--err)', ...ellipsis, display: 'block' }}>{t.status}</div>}
          </div>
        ))}
        {!list.length && <div className="faint" style={{ fontSize: 13 }}>{s.failedOnly ? 'Niets mislukt.' : 'Geen taken.'}</div>}
      </div>
      <div className="row" style={{ justifyContent: 'flex-end' }}><Updated at={at} error={error} /></div>
    </div>
  );
}

/* ---------- Proxmox-opslag ---------- */

const CONTENT: Record<string, string> = { images: 'schijven', rootdir: 'LXC', backup: 'back-ups', iso: 'ISO', vztmpl: 'sjablonen', snippets: 'snippets', import: 'import' };

export function PveStorageWidget({ widget }: WidgetProps) {
  const s = widget.settings;
  const { data, error, at } = usePoll<any[]>(s.integration ? () => op(s.integration, 'storage') : null, s.refresh ?? 60, [s.integration, s.refresh]);
  if (!s.integration) return <Empty>Kies een Proxmox-koppeling in de instellingen.</Empty>;
  if (!data) return <Empty>{error ?? 'Opslag ophalen…'}</Empty>;
  const nodes = new Set(data.map((x) => x.node)).size;
  return (
    <div className="stack" style={{ gap: 12 }}>
      {data.map((x) => (
        <div key={`${x.node}/${x.name}`} style={{ display: 'grid', gap: 4 }}>
          <div className="row" style={{ gap: 7, fontSize: 13 }}>
            <b style={ellipsis}>{x.name}{nodes > 1 ? <span className="faint" style={{ fontWeight: 400 }}> · {x.node}</span> : null}</b>
            {x.shared && <Share2 size={12} className="faint" aria-label="Gedeeld" />}
            <span className="chip" style={{ fontSize: 11 }}>{x.type}</span>
            {!x.ok && <span className="chip err" style={{ fontSize: 11 }}>Niet bereikbaar</span>}
          </div>
          {x.ok && x.maxdisk > 0 && <Meter label={`${Math.round((x.disk / x.maxdisk) * 100)}% vol`} used={x.disk} total={x.maxdisk} />}
          <div className="faint" style={{ fontSize: 11.5 }}>{x.content.map((c: string) => CONTENT[c] ?? c).join(' · ')}</div>
        </div>
      ))}
      <div className="row" style={{ justifyContent: 'flex-end' }}><Updated at={at} error={error} /></div>
    </div>
  );
}
