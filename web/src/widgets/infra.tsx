// Proxmox en UniFi.
import { useState } from 'react';
import { ArrowDown, ArrowUp, Box, ChevronDown, Gauge, Monitor, Power, RotateCcw, Square, Users, Wifi } from 'lucide-react';
import { fmtBytes, fmtDuration, fmtRate, op, usePoll } from '../api.ts';
import { Empty, Updated } from '../ui/controls.tsx';
import type { WidgetProps } from '../registry.tsx';

const pctClass = (p: number) => (p > 0.9 ? 'err' : p > 0.75 ? 'warn' : '');

export function Meter({ label, used, total, text }: { label: string; used: number; total: number; text?: string }) {
  const p = total ? used / total : 0;
  return (
    <div style={{ display: 'grid', gap: 5 }}>
      <div className="row num" style={{ fontSize: 12.5, justifyContent: 'space-between' }}>
        <span className="muted">{label}</span>
        <span>{text ?? `${fmtBytes(used)} / ${fmtBytes(total)}`}</span>
      </div>
      <div className={`bar ${pctClass(p)}`}><i style={{ width: `${Math.min(100, p * 100)}%` }} /></div>
    </div>
  );
}

const ACTIONS = [
  { a: 'start', label: 'Starten', Icon: Power, when: 'stopped' },
  { a: 'shutdown', label: 'Afsluiten', Icon: Square, when: 'running' },
  { a: 'reboot', label: 'Herstarten', Icon: RotateCcw, when: 'running' },
];

export function ProxmoxWidget({ widget }: WidgetProps) {
  const s = widget.settings;
  const { data, error, at, reload } = usePoll<any>(s.integration ? () => op(s.integration, 'overview') : null, s.refresh ?? 10, [s.integration, s.refresh]);
  const [open, setOpen] = useState<number | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const foldKey = `dd-pve-fold-${widget.id}`;
  const [shut, setShut] = useState(() => { try { return localStorage.getItem(foldKey) === '1'; } catch { return false; } });
  const toggle = () => setShut((v) => { try { localStorage.setItem(foldKey, v ? '0' : '1'); } catch { /* geen opslag */ } return !v; });
  if (!s.integration) return <Empty>Kies een Proxmox-koppeling in de instellingen.</Empty>;
  if (!data) return <Empty>{error ?? 'Proxmox ophalen…'}</Empty>;

  const guests = (data.guests as any[]).filter((g) => !s.runningOnly || g.status === 'running');
  const running = (data.guests as any[]).filter((g) => g.status === 'running').length;

  async function act(g: any, a: string) {
    setBusy(`${g.vmid}:${a}`);
    try {
      await op(s.integration, 'action', { node: g.node, type: g.type, vmid: g.vmid, action: a });
      setTimeout(reload, 2500);
    } catch (e) {
      alertMsg((e as Error).message);
    } finally {
      setBusy(null);
      setConfirm(null);
    }
  }

  return (
    <div className="stack" style={{ gap: 14 }}>
      {(data.nodes as any[]).map((n) => (
        <div key={n.node} className="stack" style={{ gap: 9 }}>
          <div className="row" style={{ gap: 8 }}>
            <span className={`dot ${n.status === 'online' ? 'ok' : 'err'}`} />
            <b style={{ fontSize: 15 }}>{n.node}</b>
            <span className="faint num" style={{ fontSize: 12 }}>up {fmtDuration(n.uptime)}</span>
            <span style={{ flex: 1 }} />
            <span className="chip ok num">{running}/{data.guests.length} actief</span>
          </div>
          <Meter label="CPU" used={n.cpu} total={1} text={`${Math.round(n.cpu * 100)}%`} />
          <Meter label="Geheugen" used={n.mem} total={n.maxmem} />
        </div>
      ))}
      {s.showStorage !== false && (
        <div className="stack" style={{ gap: 9 }}>
          {(data.storage as any[]).map((st) => <Meter key={`${st.node}${st.name}`} label={st.name} used={st.disk} total={st.maxdisk} />)}
        </div>
      )}
      {s.showGuests !== false && (
        <button className="row faint" onClick={toggle} aria-expanded={!shut}
          style={{ background: 'none', border: 0, padding: 0, gap: 6, fontSize: 12, textTransform: 'uppercase', letterSpacing: '.06em', fontWeight: 600 }}>
          <ChevronDown size={14} style={{ transform: shut ? 'rotate(-90deg)' : undefined, transition: 'transform .2s' }} />
          {s.runningOnly ? 'Draaiende gasten' : 'Gasten'} <span className="num">({guests.length})</span>
        </button>
      )}
      {s.showGuests !== false && !shut && (
        <div className="list scroll-y" style={{ gap: 4, maxHeight: (s.guestRows ?? 8) * 46 }}>
          {guests.map((g) => {
            const isOpen = open === g.vmid;
            return (
              <div key={g.vmid} className="card" style={{ padding: '8px 10px', background: isOpen ? 'var(--vlak, rgba(255,255,255,.06))' : undefined }}>
                <button
                  className="row num"
                  style={{ width: '100%', background: 'none', border: 0, padding: 0, gap: 9, fontSize: 13.5, textAlign: 'left' }}
                  onClick={() => { setOpen(isOpen ? null : g.vmid); setConfirm(null); }}
                  aria-expanded={isOpen}
                >
                  <span className={`dot ${g.status === 'running' ? 'ok' : ''}`} />
                  {g.type === 'qemu' ? <Monitor size={14} className="faint" /> : <Box size={14} className="faint" />}
                  <span className="faint" style={{ width: 30 }}>{g.vmid}</span>
                  <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 600 }}>{g.name}</span>
                  {g.status === 'running' && <span className="faint" style={{ fontSize: 12 }}>{Math.round(g.cpu * 100)}% · {fmtBytes(g.mem)}</span>}
                </button>
                {isOpen && (
                  <div className="stack" style={{ gap: 8, marginTop: 10 }}>
                    <div className="row faint num" style={{ fontSize: 12, gap: 12 }}>
                      <span>{g.type === 'qemu' ? 'VM' : 'LXC'}</span>
                      <span>{g.status === 'running' ? `up ${fmtDuration(g.uptime)}` : 'gestopt'}</span>
                      {g.maxmem ? <span>{fmtBytes(g.maxmem)} RAM</span> : null}
                      {g.type === 'lxc' && g.maxdisk ? <span>schijf {fmtBytes(g.disk)} / {fmtBytes(g.maxdisk)}</span> : null}
                    </div>
                    {s.allowActions && (
                      <div className="row wrap">
                        {ACTIONS.filter((x) => x.when === g.status).map(({ a, label, Icon }) =>
                          confirm === a ? (
                            <button key={a} className="btn small danger" disabled={!!busy} onClick={() => act(g, a)}>Zeker? {label}</button>
                          ) : (
                            <button key={a} className="btn small" disabled={!!busy} onClick={() => setConfirm(a)}><Icon size={14} /> {label}</button>
                          ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      <div className="row" style={{ justifyContent: 'flex-end' }}><Updated at={at} error={error} /></div>
    </div>
  );
}

export function alertMsg(text: string) {
  window.dispatchEvent(new CustomEvent('dd-toast', { detail: text }));
}

export function UnifiWidget({ widget }: WidgetProps) {
  const s = widget.settings;
  const { data, error, at } = usePoll<any>(s.integration ? () => op(s.integration, 'overview') : null, s.refresh ?? 10, [s.integration, s.refresh]);
  if (!s.integration) return <Empty>Kies een UniFi-koppeling in de instellingen.</Empty>;
  if (!data) return <Empty>{error ?? 'UniFi ophalen…'}</Empty>;
  const ok = data.status === 'ok';
  const online = (data.devices as any[]).filter((d) => d.online).length;
  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="row" style={{ gap: 8 }}>
        <span className={`chip ${ok ? 'ok' : 'err'}`}><span className={`dot ${ok ? 'ok' : 'err'}`} /> {data.limited ? 'Verbonden' : ok ? 'Internet ok' : 'Internet storing'}</span>
        <span className="muted" style={{ fontSize: 13, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{data.isp}</span>
        {data.latency != null && <span className="chip num"><Gauge size={12} /> {data.latency} ms</span>}
      </div>
      {data.down != null && <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        {[
          { Icon: ArrowDown, label: 'Download', v: data.down },
          { Icon: ArrowUp, label: 'Upload', v: data.up },
        ].map(({ Icon, label, v }) => (
          <div key={label} className="card">
            <div className="row muted" style={{ fontSize: 12, gap: 5 }}><Icon size={13} /> {label}</div>
            <div className="num" style={{ fontSize: 22, fontWeight: 700, letterSpacing: '-0.02em' }}>{fmtRate(v)}</div>
          </div>
        ))}
      </div>}
      <div className="row num" style={{ gap: 16, fontSize: 13.5 }}>
        <span className="row" style={{ gap: 6 }}><Wifi size={15} className="muted" /> {data.wifiClients} wifi</span>
        <span className="row" style={{ gap: 6 }}><Users size={15} className="muted" /> {data.lanClients} kabel</span>
        {data.speedtest && <span className="faint" style={{ fontSize: 12 }}>speedtest {Math.round(data.speedtest.down)}/{Math.round(data.speedtest.up)}</span>}
      </div>
      {s.showDevices !== false && (
        <div className="list" style={{ gap: 4 }}>
          <div className="faint" style={{ fontSize: 12 }}>{online}/{data.devices.length} apparaten online</div>
          {(data.devices as any[]).map((d, i) => (
            <div key={i} className="row" style={{ gap: 9, fontSize: 13.5 }}>
              <span className={`dot ${d.online ? 'ok' : 'err'}`} />
              <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.name}</span>
              <span className="faint" style={{ fontSize: 12 }}>{d.model}</span>
            </div>
          ))}
        </div>
      )}
      <div className="row" style={{ justifyContent: 'flex-end' }}><Updated at={at} error={error} /></div>
    </div>
  );
}
