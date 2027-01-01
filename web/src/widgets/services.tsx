// Tegels voor de kleinere diensten: AdGuard, MeTube, MySpeed, Docker, Zipline, Zigbee
// en de extra Proxmox-tegels (back-ups en grafiek).
import { useRef, useState } from 'react';
import { BatteryCharging, HardDrive, Lock, LockOpen, MapPin, BatteryLow, Check, Copy, Download, Pause, Play, Shield, ShieldOff, Signal, Upload, Wifi, WifiOff, Cable, Clock, Box, Coins, Layers, Printer, Zap, ChevronUp, ChevronDown, Network, Router, MonitorSmartphone } from 'lucide-react';
import { api, fmtBytes, fmtDuration, fmtRate, op, usePoll } from '../api.ts';
import { Empty, Updated } from '../ui/controls.tsx';
import { alertMsg, Meter } from './infra.tsx';
import { Model } from './drie/Model.tsx';
import { EigenModel, useEigen } from './drie/EigenModel.tsx';
import { Stuk } from './drie/Stuk.tsx';
import type { WidgetProps } from '../registry.tsx';

const ellipsis = { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } as const;
const fmtNum = (n: number) => n.toLocaleString('nl-NL');

export function ago(sec: number) {
  if (sec < 90) return 'net';
  if (sec < 3600) return `${Math.round(sec / 60)} min`;
  if (sec < 86400 * 2) return `${Math.round(sec / 3600)} uur`;
  return `${Math.round(sec / 86400)} dagen`;
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="card" style={{ minWidth: 0 }}>
      <div className="muted" style={{ fontSize: 12 }}>{label}</div>
      <div className="num" style={{ fontSize: 22, fontWeight: 700, letterSpacing: '-0.02em', color: tone ? `var(--${tone})` : undefined }}>{value}</div>
    </div>
  );
}

// Kleine lijngrafiek; waarden 0..max, zonder assen.
export function Spark({ series, max, height = 64 }: { series: { values: (number | null)[]; color: string }[]; max: number; height?: number }) {
  const n = Math.max(...series.map((s) => s.values.length), 2);
  const path = (vals: (number | null)[]) => vals.map((v, i) => v == null ? '' : `${i ? 'L' : 'M'}${(i / (n - 1)) * 100},${height - (Math.min(v, max) / (max || 1)) * (height - 4) - 2}`).join(' ');
  return (
    <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" width="100%" height={height} aria-hidden="true" style={{ display: 'block' }}>
      {series.map((s, i) => <path key={i} d={path(s.values)} fill="none" stroke={s.color} strokeWidth={1.6} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />)}
    </svg>
  );
}

export function useAct(integration: string, reload: () => void) {
  const [busy, setBusy] = useState(false);
  const act = async (args: Record<string, unknown>, ok?: string) => {
    setBusy(true);
    try {
      await op(integration, 'action', args);
      if (ok) alertMsg(ok);
      setTimeout(reload, 1200);
      return true;
    } catch (e) {
      alertMsg((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, act };
}

/* ---------- AdGuard ---------- */

export function AdGuardWidget({ widget }: WidgetProps) {
  const s = widget.settings;
  const { data, error, at, reload } = usePoll<any>(s.integration ? () => op(s.integration, 'stats') : null, s.refresh ?? 30, [s.integration, s.refresh]);
  const { busy, act } = useAct(s.integration, reload);
  if (!s.integration) return <Empty>Kies een AdGuard-koppeling in de instellingen.</Empty>;
  if (!data) return <Empty>{error ?? 'AdGuard ophalen…'}</Empty>;
  const pct = data.queries ? Math.round((data.blocked / data.queries) * 1000) / 10 : 0;
  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="row" style={{ gap: 8 }}>
        <span className={`chip ${data.enabled ? 'ok' : 'warn'}`}>
          {data.enabled ? <Shield size={12} /> : <ShieldOff size={12} />} {data.enabled ? 'Blokkeert' : data.pausedFor ? `Gepauzeerd, nog ${Math.ceil(data.pausedFor / 60_000)} min` : 'Uit'}
        </span>
        <span style={{ flex: 1 }} />
        <span className="faint num" style={{ fontSize: 12 }}>{data.ms} ms</span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <Stat label="Verzoeken (24 u)" value={fmtNum(data.queries)} />
        <Stat label={`Geblokkeerd · ${pct}%`} value={fmtNum(data.blocked)} tone="err" />
      </div>
      {s.showTop !== false && data.top.length > 0 && (
        <div className="list" style={{ gap: 4 }}>
          {data.top.map((t: any) => (
            <div key={t.domain} className="row num" style={{ gap: 8, fontSize: 13 }}>
              <span style={ellipsis}>{t.domain}</span>
              <span className="faint">{fmtNum(t.count)}</span>
            </div>
          ))}
        </div>
      )}
      {s.allowActions && (
        <div className="row wrap" style={{ gap: 6 }}>
          {data.enabled
            ? [5, 15, 60].map((m) => <button key={m} className="btn small" disabled={busy} onClick={() => act({ action: 'pause', minutes: m })}><Pause size={13} /> {m} min</button>)
            : <button className="btn small" disabled={busy} onClick={() => act({ action: 'resume' })}><Play size={13} /> Weer aan</button>}
        </div>
      )}
      <div className="row" style={{ justifyContent: 'flex-end' }}><Updated at={at} error={error} /></div>
    </div>
  );
}

/* ---------- MeTube ---------- */

export function MeTubeWidget({ widget }: WidgetProps) {
  const s = widget.settings;
  const { data, error, at, reload } = usePoll<any>(s.integration ? () => op(s.integration, 'overview') : null, s.refresh ?? 5, [s.integration, s.refresh]);
  const { busy, act } = useAct(s.integration, reload);
  const [url, setUrl] = useState('');
  const [preset, setPreset] = useState<string>(s.preset ?? '');
  if (!s.integration) return <Empty>Kies een MeTube-koppeling in de instellingen.</Empty>;
  if (!data) return <Empty>{error ?? 'MeTube ophalen…'}</Empty>;
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (await act({ url, preset, kind: s.kind ?? 'audio' }, 'Toegevoegd aan MeTube')) setUrl('');
  };
  return (
    <div className="stack" style={{ gap: 12 }}>
      {s.allowAdd !== false && (
        <form className="stack" style={{ gap: 8 }} onSubmit={add}>
          <input className="input" type="url" required placeholder="Plak een YouTube-link" value={url} onChange={(e) => setUrl(e.target.value)} aria-label="Link om te downloaden" />
          <div className="row" style={{ gap: 8 }}>
            <select className="input" value={preset} onChange={(e) => setPreset(e.target.value)} aria-label="Preset" style={{ flex: 1, minWidth: 0 }}>
              <option value="">Standaard ({(s.kind ?? 'audio') === 'audio' ? 'mp3' : 'video'})</option>
              {(data.presets as string[]).map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
            <button className="btn primary" disabled={busy || !url}><Download size={15} /> Download</button>
          </div>
        </form>
      )}
      {data.queue.length === 0 && <div className="faint" style={{ fontSize: 13 }}>Niets in de wachtrij.</div>}
      {data.queue.map((d: any) => (
        <div key={d.id} className="stack" style={{ gap: 5 }}>
          <div className="row num" style={{ gap: 8, fontSize: 13 }}>
            <span style={{ ...ellipsis, fontWeight: 600 }} title={d.title}>{d.title}</span>
            <span className="faint">{d.percent != null ? `${Math.round(d.percent)}%` : d.status === 'pending' ? 'wacht' : d.status}</span>
          </div>
          <div className="bar"><i style={{ width: `${Math.round(d.percent ?? 0)}%` }} /></div>
        </div>
      ))}
      {s.showDone !== false && data.done.length > 0 && (
        <div className="list" style={{ gap: 4 }}>
          <div className="faint" style={{ fontSize: 12 }}>Laatst klaar</div>
          {data.done.map((d: any) => (
            <div key={d.id} className="row" style={{ gap: 8, fontSize: 13 }}>
              <span className={`dot ${d.status === 'error' ? 'err' : 'ok'}`} />
              <span style={ellipsis} title={d.msg ?? d.title}>{d.title}</span>
            </div>
          ))}
        </div>
      )}
      <div className="row" style={{ justifyContent: 'flex-end' }}><Updated at={at} error={error} /></div>
    </div>
  );
}

/* ---------- MySpeed ---------- */

export function MySpeedWidget({ widget }: WidgetProps) {
  const s = widget.settings;
  const hours = (s.days ?? 3) * 24;
  const { data, error, at, reload } = usePoll<any[]>(s.integration ? () => op(s.integration, 'tests', { limit: hours }) : null, s.refresh ?? 300, [s.integration, s.refresh, hours]);
  const { busy, act } = useAct(s.integration, reload);
  if (!s.integration) return <Empty>Kies een MySpeed-koppeling in de instellingen.</Empty>;
  if (!data) return <Empty>{error ?? 'MySpeed ophalen…'}</Empty>;
  if (!data.length) return <Empty>Nog geen snelheidstests.</Empty>;
  const last = data[data.length - 1];
  const max = Math.max(...data.map((t) => Math.max(t.down, t.up)));
  return (
    <div className="stack" style={{ gap: 12 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
        <Stat label="Download" value={`${Math.round(last.down)}`} />
        <Stat label="Upload" value={`${Math.round(last.up)}`} />
        <Stat label="Ping" value={`${last.ping} ms`} />
      </div>
      <div className="stack" style={{ gap: 4 }}>
        <Spark max={max} series={[{ values: data.map((t) => t.down), color: 'var(--ok)' }, { values: data.map((t) => t.up), color: 'var(--accent)' }]} />
        <div className="row faint num" style={{ fontSize: 11.5, gap: 12 }}>
          <span className="row" style={{ gap: 5 }}><span className="dot ok" /> download</span>
          <span className="row" style={{ gap: 5 }}><span className="dot" style={{ background: 'var(--accent)' }} /> upload</span>
          <span style={{ flex: 1 }} />
          <span>Mbit/s · {s.days ?? 3} dagen</span>
        </div>
      </div>
      <div className="row" style={{ gap: 8 }}>
        {s.allowActions && <button className="btn small" disabled={busy} onClick={() => act({}, 'Snelheidstest gestart, duurt ongeveer een halve minuut')}><Play size={13} /> Nu testen</button>}
        <span style={{ flex: 1 }} />
        <span className="faint" style={{ fontSize: 12 }}>laatste {ago((Date.now() - new Date(last.at).getTime()) / 1000)} geleden</span>
        <Updated at={at} error={error} />
      </div>
    </div>
  );
}

/* ---------- Docker (Portainer) ---------- */

export function DockerWidget({ widget }: WidgetProps) {
  const s = widget.settings;
  const { data, error, at } = usePoll<any[]>(s.integration ? () => op(s.integration, 'containers') : null, s.refresh ?? 30, [s.integration, s.refresh]);
  if (!s.integration) return <Empty>Kies een Portainer-koppeling in de instellingen.</Empty>;
  if (!data) return <Empty>{error ?? 'Containers ophalen…'}</Empty>;
  return (
    <div className="stack" style={{ gap: 14 }}>
      {data.map((h) => {
        const list = (h.containers as any[]).filter((c) => !s.stoppedOnly || c.state !== 'running');
        const up = (h.containers as any[]).filter((c) => c.state === 'running').length;
        return (
          <div key={h.name} className="stack" style={{ gap: 6 }}>
            <div className="row" style={{ gap: 8 }}>
              <span className={`dot ${h.online ? 'ok' : 'err'}`} />
              <b style={{ fontSize: 14 }}>{h.name}</b>
              <span style={{ flex: 1 }} />
              <span className={`chip num ${up === h.containers.length ? 'ok' : 'warn'}`}>{up}/{h.containers.length} draaien</span>
            </div>
            {list.map((c) => (
              <div key={c.name} className="row num" style={{ gap: 9, fontSize: 13 }}>
                <span className={`dot ${c.state === 'running' ? 'ok' : c.state === 'restarting' ? 'warn' : 'err'}`} />
                <span style={{ ...ellipsis, fontWeight: 600 }} title={c.image}>{c.name}</span>
                <span className="faint" style={{ fontSize: 12 }}>{c.status}</span>
              </div>
            ))}
          </div>
        );
      })}
      <div className="row" style={{ justifyContent: 'flex-end' }}><Updated at={at} error={error} /></div>
    </div>
  );
}

/* ---------- Zipline ---------- */

export function ZiplineWidget({ widget }: WidgetProps) {
  const s = widget.settings;
  const { data, error, at, reload } = usePoll<any[]>(s.integration ? () => op(s.integration, 'recent') : null, s.refresh ?? 60, [s.integration, s.refresh]);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState('');
  const [last, setLast] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  if (!s.integration) return <Empty>Kies een Zipline-koppeling in de instellingen.</Empty>;

  const copy = async (url: string) => {
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* geen klembord: link staat er nog */ }
  };
  const upload = async (file: File) => {
    setBusy(file.name);
    try {
      const res = await fetch(`/api/zipline/${s.integration}/upload?name=${encodeURIComponent(file.name)}`, { method: 'POST', body: file, headers: { 'content-type': file.type || 'application/octet-stream' }, credentials: 'same-origin' });
      const r = await res.json();
      if (!res.ok) throw new Error(r.error ?? `Fout ${res.status}`);
      setLast(r.url);
      await copy(r.url);
      reload();
    } catch (e) {
      alertMsg(`Uploaden mislukt: ${(e as Error).message}`);
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="stack" style={{ gap: 12 }}>
      <button
        type="button" className={`drop ${drag ? 'over' : ''}`} onClick={() => input.current?.click()} disabled={!!busy}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) void upload(f); }}
      >
        <Upload size={20} />
        <span>{busy ? `Uploaden: ${busy}…` : 'Sleep een bestand hierheen of klik'}</span>
      </button>
      <input ref={input} type="file" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ''; }} />
      {last && (
        <div className="row card" style={{ gap: 8, padding: '8px 10px' }}>
          <a href={last} target="_blank" rel="noreferrer" style={{ ...ellipsis, fontSize: 13 }}>{last}</a>
          <button className="icon-btn sm" onClick={() => copy(last)} aria-label="Link kopiëren">{copied ? <Check size={14} /> : <Copy size={14} />}</button>
        </div>
      )}
      {data && data.length > 0 && (
        <div className="list" style={{ gap: 4 }}>
          <div className="faint" style={{ fontSize: 12 }}>Recent</div>
          {data.map((f) => (
            <div key={f.url} className="row num" style={{ gap: 8, fontSize: 13 }}>
              <a href={f.url} target="_blank" rel="noreferrer" style={ellipsis}>{f.name}</a>
              <span className="faint" style={{ fontSize: 12 }}>{fmtBytes(f.size)}</span>
              <button className="icon-btn sm" onClick={() => copy(f.url)} aria-label={`Link van ${f.name} kopiëren`}><Copy size={13} /></button>
            </div>
          ))}
        </div>
      )}
      <div className="row" style={{ justifyContent: 'flex-end' }}><Updated at={at} error={error} /></div>
    </div>
  );
}

/* ---------- Zigbee2MQTT ---------- */

export function ZigbeeWidget({ widget }: WidgetProps) {
  const s = widget.settings;
  const { data, error, at } = usePoll<any[]>(s.integration ? () => op(s.integration, 'devices') : null, s.refresh ?? 120, [s.integration, s.refresh]);
  if (!s.integration) return <Empty>Kies een Zigbee2MQTT-koppeling in de instellingen.</Empty>;
  if (!data) return <Empty>{error ?? 'Zigbee ophalen…'}</Empty>;
  const minBat = s.battery ?? 20, minLqi = s.lqi ?? 30;
  const issues = data.flatMap((d) => [
    !d.online && { d, kind: 'off', Icon: WifiOff, text: 'offline', tone: 'err' },
    d.online && d.battery != null && d.battery <= minBat && { d, kind: 'bat', Icon: BatteryLow, text: `${d.battery}%`, tone: d.battery <= 5 ? 'err' : 'warn' },
    d.online && d.lqi != null && d.lqi < minLqi && { d, kind: 'lqi', Icon: Signal, text: `signaal ${d.lqi}`, tone: 'warn' },
  ].filter(Boolean) as any[]);
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="row" style={{ gap: 8 }}>
        <span className={`chip ${issues.length ? 'warn' : 'ok'}`}>{issues.length ? `${issues.length} aandachtspunt${issues.length > 1 ? 'en' : ''}` : 'Alles in orde'}</span>
        <span style={{ flex: 1 }} />
        <span className="faint num" style={{ fontSize: 12 }}>{data.filter((d) => d.online).length}/{data.length} online</span>
      </div>
      {issues.map(({ d, kind, Icon, text, tone }) => (
        <div key={d.name + kind} className="row" style={{ gap: 9, fontSize: 13.5 }}>
          <Icon size={15} style={{ color: `var(--${tone})`, flex: 'none' }} />
          <span style={ellipsis} title={d.model}>{d.name}</span>
          <span className="num" style={{ color: `var(--${tone})`, fontSize: 12.5 }}>{text}</span>
        </div>
      ))}
      <div className="row" style={{ justifyContent: 'flex-end' }}><Updated at={at} error={error} /></div>
    </div>
  );
}

/* ---------- Proxmox: gasten ---------- */

export function PveGuestsWidget({ widget }: WidgetProps) {
  const s = widget.settings;
  const { data, error, at } = usePoll<any>(s.integration ? () => op(s.integration, 'overview') : null, s.refresh ?? 15, [s.integration, s.refresh]);
  if (!s.integration) return <Empty>Kies een Proxmox-koppeling in de instellingen.</Empty>;
  if (!data) return <Empty>{error ?? 'Gasten ophalen…'}</Empty>;
  const sort = s.sort ?? 'vmid';
  const guests = (data.guests as any[]).filter((g) => !s.runningOnly || g.status === 'running')
    .sort((a, b) => sort === 'cpu' ? b.cpu - a.cpu : sort === 'mem' ? b.mem - a.mem : sort === 'name' ? a.name.localeCompare(b.name) : a.vmid - b.vmid);
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '–');
  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="row num faint" style={{ gap: 9, fontSize: 11.5 }}>
        <span style={{ width: 8 }} /><span style={{ width: 30 }}>ID</span><span style={{ flex: 1 }}>Naam</span>
        <span style={{ width: 40, textAlign: 'right' }}>CPU</span><span style={{ width: 62, textAlign: 'right' }}>Geheugen</span><span style={{ width: 40, textAlign: 'right' }}>Schijf</span>
      </div>
      <div className="list scroll-y" style={{ gap: 3, maxHeight: (s.rows ?? 12) * 26 }}>
        {guests.map((g) => (
          <div key={g.vmid} className="row num" style={{ gap: 9, fontSize: 13 }} title={`${g.type === 'lxc' ? 'LXC' : 'VM'} · up ${fmtDuration(g.uptime ?? 0)}`}>
            <span className={`dot ${g.status === 'running' ? 'ok' : ''}`} />
            <span className="faint" style={{ width: 30 }}>{g.vmid}</span>
            <span style={{ ...ellipsis, fontWeight: 600 }}>{g.name}</span>
            <span style={{ width: 40, textAlign: 'right', fontSize: 12 }}>{g.status === 'running' ? `${Math.round(g.cpu * 100)}%` : '–'}</span>
            <span style={{ width: 62, textAlign: 'right', fontSize: 12 }}>{g.status === 'running' ? fmtBytes(g.mem) : '–'}</span>
            <span className="faint" style={{ width: 40, textAlign: 'right', fontSize: 12 }}>{g.maxdisk && g.disk ? pct(g.disk, g.maxdisk) : '–'}</span>
          </div>
        ))}
      </div>
      <div className="row" style={{ justifyContent: 'flex-end' }}><Updated at={at} error={error} /></div>
    </div>
  );
}

/* ---------- UGREEN: schijven ---------- */

export function NasDisksWidget({ widget }: WidgetProps) {
  const s = widget.settings;
  const { data, error, at } = usePoll<any[]>(s.integration ? () => op(s.integration, 'disks') : null, s.refresh ?? 300, [s.integration, s.refresh]);
  if (!s.integration) return <Empty>Kies een UGREEN NAS-koppeling in de instellingen.</Empty>;
  if (!data) return <Empty>{error ?? 'Schijven ophalen…'}</Empty>;
  const hot = s.hot ?? 50;
  return (
    <div className="stack" style={{ gap: 10 }}>
      {data.map((d) => {
        const bad = d.state !== 'ok', warm = d.temp != null && d.temp >= hot;
        return (
          <div key={d.name} className="stack" style={{ gap: 2 }}>
            <div className="row num" style={{ gap: 9, fontSize: 13.5 }}>
              <span className={`dot ${bad ? 'err' : warm ? 'warn' : 'ok'}`} />
              <b style={ellipsis}>{d.name}</b>
              <span style={{ fontSize: 12.5, color: warm ? 'var(--warn)' : undefined }}>{d.temp != null ? `${Math.round(d.temp)}°` : d.standby ? 'slaapt' : '–'}</span>
              <span className={`chip ${bad ? 'err' : 'ok'}`}>{d.state}</span>
            </div>
            <div className="faint num" style={{ fontSize: 12, paddingLeft: 17, ...ellipsis }}>
              {[d.model, d.size && fmtBytes(d.size), d.hours != null && `${fmtNum(d.hours)} uur (${(d.hours / 8766).toFixed(1)} jaar)`, d.use].filter(Boolean).join(' · ')}
            </div>
          </div>
        );
      })}
      <div className="row" style={{ justifyContent: 'flex-end' }}><Updated at={at} error={error} /></div>
    </div>
  );
}

/* ---------- AdGuard: top-lijst ---------- */

export function AdGuardTopWidget({ widget }: WidgetProps) {
  const s = widget.settings;
  const { data, error, at } = usePoll<any>(s.integration ? () => op(s.integration, 'top') : null, s.refresh ?? 300, [s.integration, s.refresh]);
  const [tab, setTab] = useState<'blocked' | 'queried'>('blocked');
  if (!s.integration) return <Empty>Kies een AdGuard-koppeling in de instellingen.</Empty>;
  if (!data) return <Empty>{error ?? 'Statistieken ophalen…'}</Empty>;
  const list = data[tab] as { domain: string; count: number }[];
  const max = Math.max(1, ...list.map((x) => x.count));
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="row" style={{ gap: 6 }}>
        <button className={`btn small${tab === 'blocked' ? ' primary' : ''}`} onClick={() => setTab('blocked')}>Geblokkeerd</button>
        <button className={`btn small${tab === 'queried' ? ' primary' : ''}`} onClick={() => setTab('queried')}>Opgevraagd</button>
      </div>
      <div className="list scroll-y" style={{ gap: 4, maxHeight: (s.rows ?? 10) * 26 }}>
        {list.map((x) => (
          <div key={x.domain} className="row num" style={{ gap: 9, fontSize: 13, position: 'relative' }}>
            <span style={{ position: 'absolute', inset: '1px auto 1px 0', width: `${(x.count / max) * 100}%`, background: tab === 'blocked' ? 'var(--err)' : 'var(--accent)', opacity: 0.35, borderRadius: 4 }} />
            <span style={{ ...ellipsis, paddingLeft: 4 }}>{x.domain}</span>
            <span className="faint" style={{ fontSize: 12, paddingRight: 4 }}>{fmtNum(x.count)}</span>
          </div>
        ))}
        {!list.length && <div className="faint" style={{ fontSize: 13 }}>Nog niets.</div>}
      </div>
      <div className="row" style={{ justifyContent: 'flex-end' }}><Updated at={at} error={error} /></div>
    </div>
  );
}

/* ---------- Bambuddy: printgeschiedenis ---------- */

const PRINT_NL: Record<string, [string, string]> = { completed: ['gelukt', 'ok'], failed: ['mislukt', 'err'], cancelled: ['gestopt', 'warn'], aborted: ['gestopt', 'warn'], printing: ['bezig', ''] };

export function PrintHistoryWidget({ widget }: WidgetProps) {
  const s = widget.settings;
  const { data, error, at } = usePoll<any[]>(s.integration ? () => op(s.integration, 'history', { limit: 30 }) : null, s.refresh ?? 300, [s.integration, s.refresh]);
  if (!s.integration) return <Empty>Kies een Bambuddy-koppeling in de instellingen.</Empty>;
  if (!data) return <Empty>{error ?? 'Prints ophalen…'}</Empty>;
  const now = Date.now();
  const grams = data.reduce((a, p) => a + (p.grams ?? 0), 0);
  const thumbs = s.thumbs !== false;
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="row wrap" style={{ gap: 8 }}>
        <span className="chip num">{data.length} print{data.length === 1 ? '' : 's'}</span>
        <span className="chip num">{grams >= 1000 ? `${(grams / 1000).toFixed(2)} kg` : `${Math.round(grams)} g`} filament</span>
      </div>
      <div className="list scroll-y" style={{ gap: 10, maxHeight: (s.rows ?? (thumbs ? 2 : 6)) * (thumbs ? 330 : 44) }}>
        {data.map((p) => {
          const [label, tone] = PRINT_NL[p.status] ?? [p.status, ''];
          const t = p.at ? Date.parse(p.at) : NaN;
          const facts = [
            p.seconds && [Clock, fmtDuration(p.seconds)], p.grams != null && [Box, `${Math.round(p.grams * 10) / 10} g`],
            p.cost != null && [Coins, `kosten ${p.cost.toLocaleString('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`],
            p.layers && [Layers, `${p.layers} lagen${p.layerHeight ? ` · ${p.layerHeight} mm` : ''}`],
            p.objects && [Box, `${p.objects} object${p.objects > 1 ? 'en' : ''}`], p.model && [Printer, p.model],
          ].filter(Boolean) as [typeof Clock, string][];
          return (
            <div key={p.id} className={thumbs ? 'ph-card' : 'stack'} style={thumbs ? undefined : { gap: 1 }}>
              {thumbs && p.thumb && <img className="ph-img" src={`/api/bambu/${s.integration}/${p.id}/archive`} alt="" loading="lazy" onError={(e) => (e.currentTarget.style.display = 'none')} />}
              <div className="stack" style={{ gap: 6, padding: thumbs ? '10px 12px 12px' : 0 }}>
                {thumbs && <span className="faint num" style={{ fontSize: 11.5 }}>#{p.id}{!isNaN(t) ? ` · ${ago((now - t) / 1000)} geleden` : ''}</span>}
                <div className="row" style={{ gap: 8, fontSize: thumbs ? 14.5 : 13 }}>
                  {!thumbs && <span className="dot" style={{ background: p.color ?? 'var(--faint)', flex: 'none' }} />}
                  <b style={thumbs ? { flex: 1, minWidth: 0 } : ellipsis} title={p.name}>{p.name}</b>
                  <span className={`chip ${tone}`}>{label}</span>
                </div>
                {thumbs ? (
                  <div className="ph-facts num">
                    {facts.map(([I, v], i) => <span key={i}><I size={13} /> {v}</span>)}
                    {p.type && <span><span className="dot" style={{ background: p.color ?? 'var(--faint)', width: 10, height: 10, boxShadow: '0 0 0 1px var(--line)' }} /> {p.type}</span>}
                    {p.runs > 1 && <span>{p.runs}× geprint</span>}
                  </div>
                ) : (
                  <div className="faint num" style={{ fontSize: 12, paddingLeft: 16 }}>
                    {[!isNaN(t) && `${ago((now - t) / 1000)} geleden`, p.seconds && fmtDuration(p.seconds), p.grams != null && `${Math.round(p.grams)} g ${p.type}`.trim()].filter(Boolean).join(' · ')}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <div className="row" style={{ justifyContent: 'flex-end' }}><Updated at={at} error={error} /></div>
    </div>
  );
}

/* ---------- Zigbee: alle apparaten ---------- */

export function ZigbeeListWidget({ widget }: WidgetProps) {
  const s = widget.settings;
  const { data, error, at } = usePoll<any[]>(s.integration ? () => op(s.integration, 'devices') : null, s.refresh ?? 120, [s.integration, s.refresh]);
  if (!s.integration) return <Empty>Kies een Zigbee2MQTT-koppeling in de instellingen.</Empty>;
  if (!data) return <Empty>{error ?? 'Zigbee ophalen…'}</Empty>;
  const now = Date.now();
  const sort = s.sort ?? 'name';
  const list = [...data].sort((a, b) => sort === 'battery' ? (a.battery ?? 999) - (b.battery ?? 999) : sort === 'lqi' ? (a.lqi ?? 999) - (b.lqi ?? 999)
    : sort === 'seen' ? (a.lastSeen ?? 0) - (b.lastSeen ?? 0) : a.name.localeCompare(b.name));
  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="row num faint" style={{ gap: 9, fontSize: 11.5 }}>
        <span style={{ width: 8 }} /><span style={{ flex: 1 }}>Apparaat</span>
        <span style={{ width: 44, textAlign: 'right' }}>Batterij</span><span style={{ width: 40, textAlign: 'right' }}>Signaal</span><span style={{ width: 58, textAlign: 'right' }}>Gezien</span>
      </div>
      <div className="list scroll-y" style={{ gap: 3, maxHeight: (s.rows ?? 12) * 26 }}>
        {list.map((d) => (
          <div key={d.name} className="row num" style={{ gap: 9, fontSize: 13 }} title={d.model}>
            <span className={`dot ${d.online ? 'ok' : 'err'}`} />
            <span style={{ ...ellipsis, fontWeight: 600 }}>{d.name}</span>
            <span style={{ width: 44, textAlign: 'right', fontSize: 12, color: d.battery != null && d.battery <= 20 ? 'var(--warn)' : undefined }}>{d.battery != null ? `${d.battery}%` : '–'}</span>
            <span style={{ width: 40, textAlign: 'right', fontSize: 12, color: d.lqi != null && d.lqi < 30 ? 'var(--warn)' : undefined }}>{d.lqi ?? '–'}</span>
            <span className="faint" style={{ width: 58, textAlign: 'right', fontSize: 12 }}>{d.lastSeen ? ago((now - d.lastSeen) / 1000) : '–'}</span>
          </div>
        ))}
      </div>
      <div className="row" style={{ justifyContent: 'flex-end' }}><Updated at={at} error={error} /></div>
    </div>
  );
}

/* ---------- UniFi: poorten ---------- */

const KIND_ICON: Record<string, typeof Wifi> = { uap: Wifi, usw: Network, udm: Router, ugw: Router, client: MonitorSmartphone };
const speedTone = (p: any) => (!p.enabled ? 'off' : !p.up ? 'down' : p.speed >= 1000 ? 'g' : p.speed >= 100 ? 'm' : 'l');
const speedTxt = (sp: number) => (sp >= 1000 ? `${sp / 1000} Gbit/s` : `${sp} Mbit/s`);

export function UnifiPortsWidget({ widget, editing, update }: WidgetProps) {
  const s = widget.settings;
  const { data, error, at } = usePoll<any[]>(s.integration ? () => op(s.integration, 'ports') : null, s.refresh ?? 30, [s.integration, s.refresh]);
  const [sel, setSel] = useState<string | null>(null);
  if (!s.integration) return <Empty>Kies een UniFi-koppeling in de instellingen.</Empty>;
  if (!data) return <Empty>{error ?? 'Poorten ophalen…'}</Empty>;
  const want = String(s.devices ?? '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
  // Volgorde: eigen volgorde (s.order, met de pijltjes in de bewerkmodus), anders gateway eerst.
  const order: string[] = Array.isArray(s.order) ? s.order : [];
  const rank = (d: any) => { const i = order.indexOf(d.name); return i >= 0 ? i : 100 + (d.type === 'udm' || d.type === 'ugw' ? 0 : 1); };
  const devs = (want.length ? data.filter((d) => want.includes(d.name.toLowerCase())) : data).slice().sort((a, b) => rank(a) - rank(b));
  const move = (i: number, dir: number) => {
    const names = devs.map((d) => d.name), j = i + dir;
    if (j < 0 || j >= names.length) return;
    [names[i], names[j]] = [names[j], names[i]];
    update({ ...s, order: names });
  };
  return (
    <div className="pm-wrap" style={{ gap: 16 }}>
      {devs.map((d, di) => {
        const up = d.ports.filter((p: any) => p.up).length;
        const watts = d.ports.reduce((a: number, p: any) => a + (p.poeW ?? 0), 0);
        return (
          <div key={d.id} className="pm-wrap" style={{ gap: 10 }}>
            <div className="row" style={{ gap: 8, minWidth: 0 }}>
              <span className={`dot ${d.online ? 'ok' : 'err'}`} />
              <b style={ellipsis}>{d.name}</b>
              <span className="faint" style={{ fontSize: 12 }}>{d.model}</span>
              {watts > 0 && <span className="chip num"><Zap size={12} /> {watts.toFixed(1)} W</span>}
              <span className="chip ok num">{up}/{d.ports.length}</span>
              {editing && <>
                <button className="icon-btn sm" aria-label="Omhoog" disabled={di === 0} onClick={() => move(di, -1)}><ChevronUp size={14} /></button>
                <button className="icon-btn sm" aria-label="Omlaag" disabled={di === devs.length - 1} onClick={() => move(di, 1)}><ChevronDown size={14} /></button>
              </>}
            </div>
            <div className="pm-row" style={{ gridTemplateColumns: `repeat(${d.ports.length}, minmax(0, 1fr))` }}>
              {d.ports.map((p: any) => {
                const Icon = p.whoKind ? KIND_ICON[p.whoKind] ?? MonitorSmartphone : null;
                const who = p.who.length > 1 ? `${p.who.length} apparaten` : p.who[0] ?? '';
                const tip = [`Poort ${p.idx}${p.name && p.name !== `Port ${p.idx}` ? ` (${p.name})` : ''}`, p.up ? speedTxt(p.speed) : p.enabled ? 'niet verbonden' : 'uitgeschakeld',
                  p.uplink && 'uplink', p.poeW ? `PoE ${p.poeW.toFixed(2)} W` : p.poe && 'PoE', ...p.who].filter(Boolean).join('\n');
                return (
                  <div key={p.idx} className={`pm-port${sel === `${d.id}#${p.idx}` ? ' on' : ''}`} tabIndex={0} aria-label={tip}
                    onMouseEnter={() => setSel(`${d.id}#${p.idx}`)} onMouseLeave={() => setSel(null)}
                    onClick={() => setSel((v) => (v === `${d.id}#${p.idx}` ? null : `${d.id}#${p.idx}`))}>
                    <span className="pm-w num">{p.poeW ? `${p.poeW.toFixed(1)}W` : ' '}</span>
                    <span className="pm-who">{who || ' '}</span>
                    <span className={`pm-dev${Icon ? '' : ' none'}`}>{Icon && <Icon size={16} />}</span>
                    <span className={`pm-line${Icon ? '' : ' none'}`} />
                    <span className={`pm-box ${speedTone(p)}`}>
                      {p.uplink ? <ChevronUp size={16} /> : p.poeOn ? <Zap size={14} /> : null}
                      <i className="num">{p.idx}</i>
                    </span>
                  </div>
                );
              })}
            </div>
            {(() => {
              const p = d.ports.find((x: any) => sel === `${d.id}#${x.idx}`);
              if (!p) return null;
              return (
                <div className="pm-info num">
                  <div className="row" style={{ gap: 8 }}>
                    <span className={`pm-sq ${speedTone(p)}`}>{p.idx}</span>
                    <b style={ellipsis}>{p.name && p.name !== `Port ${p.idx}` ? p.name : `Poort ${p.idx}`}</b>
                    <span className="faint">{p.up ? speedTxt(p.speed) : p.enabled ? 'vrij' : 'uitgeschakeld'}</span>
                  </div>
                  <div className="faint" style={{ fontSize: 12 }}>
                    {[p.uplink && 'uplink', p.up && p.rate > 12_500 && `verkeer ${fmtRate(p.rate)}`, p.poeW ? `PoE ${p.poeW.toFixed(2)} W` : p.poe && (p.poeOn ? 'PoE aan' : 'PoE uit')].filter(Boolean).join(' · ') || '\u00a0'}
                  </div>
                  {p.up && <div style={{ fontSize: 12.5 }}>{p.who.length ? p.who.join(', ') : p.uplink ? 'Verbinding naar boven in het netwerk' : 'Onbekend apparaat'}</div>}
                </div>
              );
            })()}
          </div>
        );
      })}
      {!devs.length && <Empty>Geen switches gevonden{want.length ? ' met die namen' : ''}.</Empty>}
      <div className="row wrap pm-legend" style={{ gap: 10 }}>
        <span><i className="pm-sq g" /> 1 Gbit/s+</span><span><i className="pm-sq m" /> 100 Mbit/s</span><span><i className="pm-sq l" /> 10 Mbit/s</span><span><i className="pm-sq down" /> vrij</span>
        <span style={{ flex: 1 }} /><Updated at={at} error={error} />
      </div>
    </div>
  );
}

/* ---------- UniFi: clients ---------- */

export function UnifiClientsWidget({ widget }: WidgetProps) {
  const s = widget.settings;
  const { data, error, at } = usePoll<any[]>(s.integration ? () => op(s.integration, 'clients') : null, s.refresh ?? 30, [s.integration, s.refresh]);
  if (!s.integration) return <Empty>Kies een UniFi-koppeling in de instellingen.</Empty>;
  if (!data) return <Empty>{error ?? 'Clients ophalen…'}</Empty>;
  const sort = s.sort ?? 'bytes';
  const list = [...data].sort((a, b) => sort === 'name' ? a.name.localeCompare(b.name) : sort === 'uptime' ? a.uptime - b.uptime : b[sort] - a[sort]);
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="row wrap" style={{ gap: 8 }}>
        <span className="chip ok num">{data.length} verbonden</span>
        <span className="chip num"><Wifi size={13} /> {data.filter((c) => !c.wired).length}</span>
        <span className="chip num"><Cable size={13} /> {data.filter((c) => c.wired).length}</span>
      </div>
      <div className="list scroll-y" style={{ gap: 3, maxHeight: (s.rows ?? 10) * 26 }}>
        {list.map((c, i) => (
          <div key={i} className="row num" style={{ gap: 9, fontSize: 13 }}>
            {c.wired ? <Cable size={14} className="faint" /> : <Wifi size={14} className="faint" />}
            <span style={{ ...ellipsis, fontWeight: 600 }}>{c.name}</span>
            {c.rate > 1000 && <span className="faint" style={{ fontSize: 12 }}>{fmtRate(c.rate)}</span>}
            <span style={{ fontSize: 12, width: 62, textAlign: 'right' }}>{fmtBytes(c.bytes)}</span>
            <span className="faint" style={{ fontSize: 12, width: 52, textAlign: 'right' }}>{fmtDuration(c.uptime)}</span>
          </div>
        ))}
      </div>
      <div className="row" style={{ justifyContent: 'flex-end' }}><Updated at={at} error={error} /></div>
    </div>
  );
}

/* ---------- Proxmox: back-ups ---------- */

export function PveBackupWidget({ widget }: WidgetProps) {
  const s = widget.settings;
  const { data, error, at, reload } = usePoll<any>(s.integration ? () => op(s.integration, 'backups') : null, s.refresh ?? 300, [s.integration, s.refresh]);
  const { data: jobs } = usePoll<any[]>(s.integration ? () => op(s.integration, 'jobs') : null, 600, [s.integration]);
  const [job, setJob] = useState('');
  const [sure, setSure] = useState(false);
  const [mis, setMis] = useState(false);
  const { busy, act } = useAct(s.integration, reload);
  if (!s.integration) return <Empty>Kies een Proxmox-koppeling in de instellingen.</Empty>;
  if (!data) return <Empty>{error ?? 'Back-ups ophalen…'}</Empty>;
  const now = Date.now() / 1000, maxAge = (s.maxDays ?? 8) * 86400;
  const rows = (data.guests as any[]).map((g) => ({ ...g, old: g.failed || !g.last || now - g.last > maxAge }));
  const bad = rows.filter((g) => g.old);
  const shown = s.problemsOnly ? bad : rows;
  const task = data.tasks[0];
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="row wrap" style={{ gap: 8 }}>
        <span className={`chip ${bad.length ? 'err' : 'ok'}`}>{bad.length ? `${bad.length} zonder recente back-up` : 'Alles geback-upt'}</span>
        {task && <span className={`chip ${task.running ? '' : task.ok ? 'ok' : 'err'}`}>laatste taak: {task.running ? 'bezig' : task.ok ? 'gelukt' : 'mislukt'} · {ago(now - task.at)} geleden</span>}
      </div>
      {!!jobs?.length && (() => {
        const j = jobs.find((x) => x.id === job) ?? jobs[0];
        const label = (x: any) => `${x.comment || (x.all ? 'Alle gasten' : `Gasten ${x.vmid}`)}${x.storage ? ` → ${x.storage}` : ''}`;
        return (
          <div className="row wrap" style={{ gap: 8 }}>
            {jobs.length > 1 ? (
              <select className="input" style={{ flex: 1, minWidth: 0 }} value={j.id} onChange={(e) => { setJob(e.target.value); setSure(false); }}>
                {jobs.map((x) => <option key={x.id} value={x.id}>{label(x)}</option>)}
              </select>
            ) : <span className="muted" style={{ ...ellipsis, fontSize: 13 }}>{label(j)}</span>}
            {sure
              ? <button className="btn small danger" disabled={busy} onClick={async () => { setMis(!(await act({ action: 'backup', job: j.id }, 'Back-up gestart'))); setSure(false); }}>Zeker? Nu starten</button>
              : <button className="btn small" disabled={busy || task?.running} onClick={() => setSure(true)}><Play size={14} /> {task?.running ? 'Back-up bezig' : 'Back-up nu'}</button>}
            {mis && <span className="chip err">Niet gestart</span>}
          </div>
        );
      })()}
      <div className="list scroll-y" style={{ gap: 3, maxHeight: (s.rows ?? 10) * 26 }}>
        {shown.map((g) => (
          <div key={g.vmid} className="row num" style={{ gap: 9, fontSize: 13 }}>
            <span className={`dot ${g.old ? 'err' : 'ok'}`} />
            <span className="faint" style={{ width: 30 }}>{g.vmid}</span>
            <span style={{ ...ellipsis, fontWeight: 600 }}>{g.name}</span>
            <span className="faint" style={{ fontSize: 12, color: g.old ? 'var(--err)' : undefined }}>{g.failed ? 'mislukt' : g.last ? `${ago(now - g.last)} geleden` : 'geen'}</span>
          </div>
        ))}
        {!shown.length && <div className="faint" style={{ fontSize: 13 }}>Geen problemen.</div>}
      </div>
      <div className="row" style={{ justifyContent: 'flex-end' }}><Updated at={at} error={error} /></div>
    </div>
  );
}

/* ---------- Proxmox: grafiek ---------- */

export function PveGraphWidget({ widget }: WidgetProps) {
  const s = widget.settings;
  const frame = s.frame === 'week' ? 'week' : 'day';
  const { data, error, at } = usePoll<any[]>(s.integration ? () => op(s.integration, 'rrd', { frame }) : null, s.refresh ?? 120, [s.integration, s.refresh, frame]);
  if (!s.integration) return <Empty>Kies een Proxmox-koppeling in de instellingen.</Empty>;
  if (!data) return <Empty>{error ?? 'Grafiek ophalen…'}</Empty>;
  const last = data[data.length - 1] ?? {};
  const avg = (k: string) => Math.round((data.reduce((a, p) => a + (p[k] ?? 0), 0) / (data.length || 1)) * 100);
  return (
    <div className="stack" style={{ gap: 10 }}>
      {[
        { k: 'cpu', label: 'CPU', color: 'var(--ok)' },
        { k: 'mem', label: 'Geheugen', color: 'var(--accent)' },
      ].map(({ k, label, color }) => (
        <div key={k} className="stack" style={{ gap: 4 }}>
          <div className="row num" style={{ fontSize: 12.5, gap: 8 }}>
            <span className="muted">{label}</span>
            <span style={{ flex: 1 }} />
            <span>{Math.round((last[k] ?? 0) * 100)}%</span>
            <span className="faint">gem. {avg(k)}%</span>
          </div>
          <Spark height={48} max={1} series={[{ values: data.map((p) => p[k]), color }]} />
        </div>
      ))}
      <div className="row" style={{ gap: 8 }}>
        <span className="faint" style={{ fontSize: 12 }}>{frame === 'week' ? 'afgelopen week' : 'afgelopen 24 uur'}</span>
        <span style={{ flex: 1 }} />
        <Updated at={at} error={error} />
      </div>
    </div>
  );
}


/* ---------- UGREEN NAS ---------- */

const laadNas = () => import('./drie/nas.ts').then((m) => m.maakNas);
const nasStand = (disks: any[] | null | undefined) => ({ schijven: (disks ?? []).filter((k) => !/m\.?2|nvme/i.test(k.name)).map((k) => ({ naam: k.name, model: k.model ?? '', maat: k.size ? fmtBytes(k.size) : '', temp: k.temp ?? null, goed: k.state === 'ok' })) });

// Compact voor Home. Blijft staan als de NAS uit is ('s nachts), want dan wil je juist zien dat hij uit is.
function NasKaart({ d, at, error, draai }: { draai?: unknown; d: any; at: number | null; error: string | null }) {
  const lijst = [...(d?.volumes ?? []), ...(d?.disks ?? [])], fout = lijst.filter((x: any) => x.state !== 'ok' && x.state !== 'onbekend');
  const vol = (d?.volumes ?? []).filter((v: any) => v.total), totaal = vol.reduce((n: number, v: any) => n + v.total, 0), gebruikt = vol.reduce((n: number, v: any) => n + (v.used ?? 0), 0);
  const eigen = useEigen('nas');
  const uit = !d && !!error, warm = Math.max(0, ...(d?.disks ?? []).map((k: any) => k.temp ?? 0));
  const uitleg = !d ? (uit ? 'Zodra hij weer aan is, zie je hier de vrije ruimte.' : '')
    : [d.cpu != null && `Processor ${Math.round(d.cpu)}%`, d.mem != null && `geheugen ${Math.round(d.mem)}%`, warm && `schijven tot ${Math.round(warm)}°`].filter(Boolean).join(', ');
  return (
    <Stuk naam={d?.name ?? 'NAS'} chip={uit ? 'Offline' : !d ? 'Ophalen' : fout.length ? 'Let op' : 'Online'} toon={fout.length ? 'err' : d ? 'ok' : ''} at={at} error={d ? error : null}
      kop={!d ? (uit ? 'Staat uit of is niet bereikbaar' : 'NAS uitlezen…') : <>{fout.length ? `${fout[0].name}: ${fout[0].state}` : totaal ? `${fmtBytes(totaal - gebruikt)} vrij` : 'Alles gezond'}{totaal > 0 && <span>van {fmtBytes(totaal)}</span>}</>}
      uitleg={uitleg} pct={totaal ? (gebruikt / totaal) * 100 : null} pctNaam="Opslag in gebruik">
      {eigen ? <EigenModel soort="nas" versie={eigen.versie} draai={draai} label={`${d?.name ?? 'NAS'} in 3D`} /> : /^$|DXP2800/i.test(d?.model ?? '') ? <Model laad={laadNas} titel="Sleep om te draaien, tik op een lade om hem te openen" label={`${d?.name ?? 'NAS'} in 3D. Lade openen of sluiten`} stand={nasStand(d?.disks)} /> : <HardDrive size={90} className="faint" />}
    </Stuk>
  );
}

export function UgreenWidget({ widget }: WidgetProps) {
  const eigen = useEigen('nas');
  const s = widget.settings;
  const { data: d, error, at } = usePoll<any>(s.integration ? () => op(s.integration, 'overview') : null, s.refresh ?? 60, [s.integration, s.refresh]);
  if (!s.integration) return <Empty>Kies een UGREEN NAS-koppeling in de instellingen.</Empty>;
  if (s.kort) return <NasKaart draai={s.draai} d={d} at={at} error={error} />;
  if (!d) return <Empty>{error ?? 'NAS uitlezen…'}</Empty>;
  const bad = [...(d.volumes ?? []), ...(d.disks ?? [])].filter((x: any) => x.state !== 'ok' && x.state !== 'onbekend');
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="row wrap" style={{ gap: 8 }}>
        <span className="dot ok" />
        <b style={{ fontSize: 14 }}>{d.name ?? 'NAS'}</b>
        <span className="faint num" style={{ fontSize: 12, flex: 1 }}>{[d.model, d.version && `UGOS ${d.version}`, d.uptime != null && `up ${fmtDuration(d.uptime)}`].filter(Boolean).join(' · ')}</span>
        <span className={`chip ${bad.length ? 'err' : 'ok'}`}>{bad.length ? `${bad.length} met een probleem` : 'Gezond'}</span>
      </div>
      {s.model3d && eigen && <div className="nas3d"><EigenModel soort="nas" versie={eigen.versie} draai={s.draai} label={`${d.name ?? 'NAS'} in 3D`} /></div>}
      {s.model3d && !eigen && /DXP2800/i.test(d.model ?? '') && (
        <div className="nas3d"><Model laad={laadNas} titel="Sleep om te draaien, tik op een lade om hem te openen" label={`${d.name ?? 'NAS'} in 3D. Lade openen of sluiten`}
          stand={nasStand(d.disks)} /></div>
      )}
      {d.cpu != null && <Meter label={`CPU${d.cpuTemp ? ` · ${Math.round(d.cpuTemp)}°` : ''}`} used={d.cpu} total={100} text={`${Math.round(d.cpu)}%`} />}
      {d.mem != null && <Meter label="Geheugen" used={d.mem} total={100} text={`${Math.round(d.mem)}%`} />}
      {(d.volumes ?? []).map((v: any) => v.total ? <Meter key={v.name} label={`${v.name}${v.state !== 'ok' ? ` · ${v.state}` : ''}`} used={v.used ?? 0} total={v.total} /> : null)}
      {d.volumes === null && <div className="faint" style={{ fontSize: 12.5 }}>Volumes niet leesbaar met dit account; maak het beheerder.</div>}
      {(d.disks ?? []).length > 0 && (
        <div className="list" style={{ gap: 3 }}>
          {d.disks.map((k: any) => (
            <div key={k.name} className="row num" style={{ gap: 9, fontSize: 13 }}>
              <span className={`dot ${k.state === 'ok' ? 'ok' : k.state === 'onbekend' || k.state === 'niet gevonden' ? '' : 'err'}`} />
              <span style={{ ...ellipsis, fontWeight: 600 }}>{k.name} <span className="faint" style={{ fontWeight: 400 }}>{k.model}{k.size ? ` · ${fmtBytes(k.size)}` : ''}</span></span>
              <span className="faint" style={{ fontSize: 12, color: k.state !== 'ok' ? 'var(--err)' : undefined }}>{k.state !== 'ok' ? k.state : k.temp ? `${Math.round(k.temp)}°` : ''}</span>
            </div>
          ))}
        </div>
      )}
      {d.rx != null && <div className="row faint num" style={{ gap: 14, fontSize: 12.5 }}><span>↓ {fmtRate(d.rx)}</span><span>↑ {fmtRate(d.tx ?? 0)}</span></div>}
      <div className="row" style={{ justifyContent: 'flex-end' }}><Updated at={at} error={error} /></div>
    </div>
  );
}

/* ---------- Plex ---------- */

export function PlexWidget({ widget }: WidgetProps) {
  const s = widget.settings;
  const { data: d, error, at } = usePoll<any>(s.integration ? () => op(s.integration, 'overview') : null, s.refresh ?? 30, [s.integration, s.refresh]);
  if (!s.integration) return <Empty>Kies een Plex-koppeling in de instellingen.</Empty>;
  if (!d) return <Empty>{error ?? 'Plex ophalen…'}</Empty>;
  const now = Date.now() / 1000;
  return (
    <div className="stack" style={{ gap: 10 }}>
      {d.playing.length ? d.playing.map((p: any, i: number) => (
        <div key={i} style={{ display: 'grid', gap: 5 }}>
          <div className="row" style={{ gap: 8, fontSize: 13.5 }}>
            {p.state === 'paused' ? <Pause size={14} /> : <Play size={14} style={{ color: 'var(--ok)' }} />}
            <b style={ellipsis}>{p.title}</b>
            <span className="faint" style={{ fontSize: 12 }}>{[p.user, p.player].filter(Boolean).join(' · ')}</span>
          </div>
          {p.progress != null && <div className="bar"><i style={{ width: `${Math.round(p.progress * 100)}%` }} /></div>}
        </div>
      )) : <div className="faint" style={{ fontSize: 13 }}>Er speelt nu niets.</div>}
      {s.recent !== false && d.recent.length > 0 && (
        <>
          <div className="section-t" style={{ margin: 0 }}>Laatst toegevoegd</div>
          <div className="list" style={{ gap: 3 }}>
            {d.recent.map((r: any, i: number) => (
              <div key={i} className="row" style={{ gap: 9, fontSize: 13 }}>
                <span style={ellipsis}>{r.title}</span>
                <span className="faint" style={{ fontSize: 12 }}>{r.at ? `${ago(now - r.at)} geleden` : ''}</span>
              </div>
            ))}
          </div>
        </>
      )}
      <div className="row" style={{ justifyContent: 'flex-end' }}><Updated at={at} error={error} /></div>
    </div>
  );
}

/* ---------- Minecraft (Crafty) ---------- */

export function CraftyWidget({ widget }: WidgetProps) {
  const s = widget.settings;
  const { data, error, at } = usePoll<any[]>(s.integration ? () => op(s.integration, 'servers') : null, s.refresh ?? 30, [s.integration, s.refresh]);
  if (!s.integration) return <Empty>Kies een Crafty-koppeling in de instellingen.</Empty>;
  if (!data) return <Empty>{error ?? 'Servers ophalen…'}</Empty>;
  if (!data.length) return <Empty>Nog geen servers in Crafty.</Empty>;
  return (
    <div className="stack" style={{ gap: 10 }}>
      {data.map((sv) => (
        <div key={sv.id} style={{ display: 'grid', gap: 4 }}>
          <div className="row num" style={{ gap: 9, fontSize: 13.5 }}>
            <span className={`dot ${sv.running ? 'ok' : 'err'}`} />
            <b style={ellipsis}>{sv.name}</b>
            <span className={`chip ${sv.running && sv.online ? 'ok' : ''}`}>{sv.running ? `${sv.online}/${sv.max} online` : 'uit'}</span>
          </div>
          {sv.running && (
            <div className="faint num" style={{ fontSize: 12, paddingLeft: 17 }}>
              {[sv.version, `CPU ${Math.round(sv.cpu)}%`, sv.mem && `geheugen ${/^\d+$/.test(sv.mem) ? fmtBytes(Number(sv.mem)) : sv.mem}`].filter(Boolean).join(' · ')}
              {sv.players.length > 0 && <div style={{ color: 'var(--fg)' }}>{sv.players.join(', ')}</div>}
            </div>
          )}
        </div>
      ))}
      <div className="row" style={{ justifyContent: 'flex-end' }}><Updated at={at} error={error} /></div>
    </div>
  );
}

/* ---------- Tesla (TeslaMate) ---------- */

const TESLA_STATE: Record<string, string> = { online: 'Wakker', asleep: 'Slaapt', offline: 'Offline', charging: 'Laadt', driving: 'Rijdt', suspended: 'Gaat slapen', updating: 'Update' };

export function TeslaWidget({ widget }: WidgetProps) {
  const s = widget.settings;
  const { data: d, error, at } = usePoll<any>(s.integration ? () => op(s.integration, 'car') : null, s.refresh ?? 60, [s.integration, s.refresh]);
  if (!s.integration) return <Empty>Kies een TeslaMate-koppeling in de instellingen.</Empty>;
  if (!d) return <Empty>{error ?? 'Auto ophalen…'}</Empty>;
  if (!Object.keys(d).length) return <Empty>Nog geen gegevens. Koppel eerst de auto in TeslaMate.</Empty>;
  const charging = d.charging_state === 'Charging';
  const pct = d.battery_level ?? d.usable_battery_level;
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="row" style={{ gap: 8 }}>
        <b style={{ ...ellipsis, fontSize: 14 }}>{d.display_name ?? 'Tesla'}</b>
        <span className={`chip ${charging ? 'ok' : ''}`}>{charging ? 'Laadt' : TESLA_STATE[d.state] ?? d.state ?? '?'}</span>
      </div>
      {pct != null && (
        <div style={{ display: 'grid', gap: 5 }}>
          <div className="row num" style={{ justifyContent: 'space-between', fontSize: 13 }}>
            <span style={{ fontSize: 22, fontWeight: 700 }}>{pct}%</span>
            <span className="muted">{d.est_battery_range_km != null ? `${Math.round(d.est_battery_range_km)} km` : ''}{d.charge_limit_soc ? ` · limiet ${d.charge_limit_soc}%` : ''}</span>
          </div>
          <div className={`bar ${pct < 20 ? 'err' : ''}`}><i style={{ width: `${pct}%` }} /></div>
        </div>
      )}
      {charging && (
        <div className="row num" style={{ gap: 8, fontSize: 13 }}>
          <BatteryCharging size={15} style={{ color: 'var(--ok)' }} />
          <span>{d.charger_power ? `${d.charger_power} kW` : 'Laden'}{d.time_to_full_charge ? ` · vol over ${fmtHours(d.time_to_full_charge)}` : ''}</span>
        </div>
      )}
      <div className="row wrap faint num" style={{ gap: 12, fontSize: 12.5 }}>
        {d.geofence !== undefined && <span className="row" style={{ gap: 4 }}><MapPin size={13} />{d.geofence || 'Onderweg'}</span>}
        {d.locked !== undefined && <span className="row" style={{ gap: 4, color: d.locked ? undefined : 'var(--warn)' }}>{d.locked ? <Lock size={13} /> : <LockOpen size={13} />}{d.locked ? 'Op slot' : 'Open'}</span>}
        {d.sentry_mode && <span>Sentry-modus aan</span>}
        {d.inside_temp != null && <span>binnen {Math.round(d.inside_temp)}°</span>}
        {d.outside_temp != null && <span>buiten {Math.round(d.outside_temp)}°</span>}
        {d.update_available && <span style={{ color: 'var(--accent)' }}>Update beschikbaar</span>}
      </div>
      <div className="row" style={{ justifyContent: 'flex-end' }}><Updated at={at} error={error} /></div>
    </div>
  );
}

const fmtHours = (h: number) => (h < 1 ? `${Math.round(h * 60)} min` : `${Math.floor(h)}u ${Math.round((h % 1) * 60)}m`);

/* ---------- Online-overzicht: alles wat het dashboard bewaakt ---------- */

export function StatusWidget({ widget }: WidgetProps) {
  const s = widget.settings;
  const [all, setAll] = useState(false);
  const { data, error, at } = usePoll<{ key: string; name: string; kind: string; up: boolean | null; since: number; ms?: number; planned?: string | null }[]>(() => api('/watch'), 10, []);
  if (!data) return <Empty>{error ?? 'Controleren…'}</Empty>;
  const rows = data.filter((d) => (s.show === 'links' ? d.kind === 'link' : s.show === 'koppelingen' ? d.kind === 'koppeling' : true));
  const down = rows.filter((d) => d.up === false && !d.planned);
  const fold = !!s.fold && !s.problemsOnly;
  const shown = s.problemsOnly ? down : fold && !all ? rows.filter((d) => !d.up || d.planned) : rows;
  const time = (t: number) => new Date(t).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="row wrap" style={{ gap: 8 }}>
        <span className={`chip ${down.length ? 'err' : 'ok'}`}>{down.length ? `${down.length} offline` : `Alles in orde`}</span>
        {fold && <><span className="muted num" style={{ flex: 1, fontSize: 13 }}>{rows.filter((d) => d.up).length} van {rows.length} online</span>
          <button className="btn small" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Minder' : 'Toon alles'}</button></>}
      </div>
      <div className="st-grid" style={{ display: 'grid', gap: '4px 14px', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))' }}>
        {shown.map((d) => (
          <div key={d.key} className={`row num${d.up && !d.planned ? ' st-ok' : ''}`} style={{ gap: 8, fontSize: 13, minWidth: 0 }} title={d.up === false ? `Offline sinds ${time(d.since)}` : d.ms != null ? `${d.ms} ms` : ''}>
            <span className={`dot ${d.up == null || d.planned ? '' : d.up ? 'ok' : 'err'}`} />
            <span style={ellipsis}>{d.name}</span>
            {d.up === false && (d.planned ? <span className="faint" style={{ fontSize: 11.5 }}>{d.planned}</span> : <span style={{ fontSize: 11.5, color: 'var(--err)' }}>sinds {time(d.since)}</span>)}
          </div>
        ))}
      </div>
      {!shown.length && !fold && <div className="faint" style={{ fontSize: 13 }}>{s.problemsOnly ? 'Alles online.' : 'Nog niets om te bewaken.'}</div>}
      <div className="row" style={{ justifyContent: 'flex-end' }}><Updated at={at} error={error} /></div>
    </div>
  );
}
