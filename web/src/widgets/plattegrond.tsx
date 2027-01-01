// Servers als 3D-plattegrond: elke container een glazen blok.
import { useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { fmtBytes, fmtDuration, op, usePoll } from '../api.ts';
import { useApp } from '../app-context.tsx';
import { Empty, ServiceIcon, Updated } from '../ui/controls.tsx';
import { Meter } from './infra.tsx';
import { C, GROEP, groepVan, iso, mooi, pt, STAP, vloer, type Gast, type Punt } from './iso.ts';
import type { WidgetProps } from '../registry.tsx';

const mix = (k: string, p: number, met: string) => `color-mix(in srgb, ${k} ${p}%, ${met})`;

function Verloop({ id, k }: { id: string; k: string }) {
  const kleur = (o: number, c: string) => <stop offset={o} style={{ stopColor: c }} />;
  return <>
    <linearGradient id={`t${id}`} x1={0} y1={0} x2={1} y2={1}>{kleur(0, mix(k, 36, '#fff'))}{kleur(1, mix(k, 72, '#fff'))}</linearGradient>
    <linearGradient id={`l${id}`} x1={0} y1={0} x2={0} y2={1}>{kleur(0, mix(k, 84, '#fff'))}{kleur(1, k)}</linearGradient>
    <linearGradient id={`r${id}`} x1={0} y1={0} x2={0} y2={1}>{kleur(0, mix(k, 88, '#000'))}{kleur(1, mix(k, 62, '#000'))}</linearGradient>
  </>;
}

function Blok({ x, y, z = 0, b, d, h, id, dekking = 0.9, rand = 0.85 }: { x: number; y: number; z?: number; b: number; d: number; h: number; id: string; dekking?: number; rand?: number }) {
  const p = (a: number, c: number, q: number) => iso(x + a, y + c, z + q);
  const [r1, r2] = [p(b, d, h), p(b, d, 0)];
  return <>
    <polygon points={pt(p(0, d, 0), p(b, d, 0), p(b, d, h), p(0, d, h))} fill={`url(#l${id})`} fillOpacity={dekking} />
    <polygon points={pt(p(b, 0, 0), p(b, d, 0), p(b, d, h), p(b, 0, h))} fill={`url(#r${id})`} fillOpacity={dekking} />
    <polygon className="top" points={pt(p(0, 0, h), p(b, 0, h), p(b, d, h), p(0, d, h))} fill={`url(#t${id})`} fillOpacity={Math.min(1, dekking + 0.04)} />
    <polyline points={pt(p(0, d, h), p(b, d, h), p(b, 0, h))} fill="none" stroke="#fff" strokeOpacity={rand} strokeWidth={1.3} strokeLinejoin="round" />
    <line x1={r1[0]} y1={r1[1]} x2={r2[0]} y2={r2[1]} stroke="#fff" strokeOpacity={rand * 0.6} strokeWidth={1.1} />
  </>;
}

function Vloer({ gasten, naam, gekozen, kies }: { gasten: Gast[]; naam: string; gekozen?: number; kies: (id: number) => void }) {
  const vakken = vloer(gasten), grootste = Math.max(...gasten.map((g) => g.mem), 1);
  const punten: Punt[] = [];
  const platen = vakken.map((v) => {
    const q = (a: number, c: number, z: number) => iso(v.x + a, v.y + c, z);
    punten.push(q(0, 0, 0), q(v.b, 0, 0), q(0, v.d, 0), q(v.b, v.d, 0));
    const [nx, ny] = q(0.32, v.d - 0.22, 0);
    return (
      <g key={v.groep}>
        <polygon points={pt(q(0.1, 0.3, -16), q(v.b + 0.1, 0.3, -16), q(v.b + 0.1, v.d + 0.3, -16), q(0.1, v.d + 0.3, -16))} fill="#0b1636" fillOpacity={0.3} filter="url(#pg-zacht)" />
        <polygon points={pt(q(0, v.d, 0), q(v.b, v.d, 0), q(v.b, v.d, -10), q(0, v.d, -10))} fill="var(--p2, #334266)" />
        <polygon points={pt(q(v.b, 0, 0), q(v.b, v.d, 0), q(v.b, v.d, -10), q(v.b, 0, -10))} fill="var(--p3, #222d4a)" />
        <polygon points={pt(q(0, 0, 0), q(v.b, 0, 0), q(v.b, v.d, 0), q(0, v.d, 0))} fill="var(--p1, rgba(255,255,255,.075))" />
        <polyline points={pt(q(0, v.d, 0), q(v.b, v.d, 0), q(v.b, 0, 0))} fill="none" stroke="#fff" strokeOpacity="var(--pr, .28)" strokeWidth={1.4} />
        <text className="pg-vloer" transform={`matrix(${C} .5 ${-C} .5 ${nx} ${ny})`} style={{ fill: mix(GROEP[v.groep], 68, 'var(--fg)') }}>{v.groep}</text>
      </g>
    );
  });
  const blokken = vakken.flatMap((v) => v.gasten.map((g, i) => {
    const cx = v.x + 0.38 + (i % v.perRij) * STAP, cy = v.y + 0.32 + Math.floor(i / v.perRij) * STAP;
    const aan = g.status === 'running', h = aan ? 16 + 118 * Math.sqrt(g.mem / grootste) : 7;
    const [sx, sy] = iso(cx + 0.6, cy + 0.6, h);
    punten.push([sx - 40, sy - 34], [sx + 40, sy - 34]);
    return { g, cx, cy, h, aan, sx, sy, id: aan ? v.groep : 'uit', diepte: cx + cy };
  }));
  const xs = punten.map((p) => p[0]), ys = punten.map((p) => p[1]);
  // Bij een kleine server blijft er lucht omheen, anders worden twee blokjes reusachtig.
  const echtB = Math.max(...xs) - Math.min(...xs) + 24, echtH = Math.max(...ys) - Math.min(...ys) + 40, w = Math.max(echtB, 760), hh = Math.max(echtH, 460);
  const x0 = Math.min(...xs) - 12 - (w - echtB) / 2, y0 = Math.min(...ys) - 6 - (hh - echtH) / 2;
  return (
    <svg className="pg" viewBox={`${x0} ${y0} ${w} ${hh}`} role="group" aria-label={`Plattegrond van ${naam}`} style={{ minWidth: Math.min(w * 0.72, 640) }}>
      <defs>
        {[...new Set(vakken.map((v) => v.groep))].map((n) => <Verloop key={n} id={n} k={GROEP[n]} />)}
        <Verloop id="uit" k="#8f99ad" />
        <filter id="pg-zacht" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation={7} /></filter>
      </defs>
      {platen}
      {[...blokken].sort((a, b) => a.diepte - b.diepte).map(({ g, cx, cy, h, aan, id }) => (
        <g key={g.vmid} className="pg-gast" tabIndex={0} role="button" aria-pressed={g.vmid === gekozen} aria-label={`${mooi(g.name)}, ${aan ? `${fmtBytes(g.mem)} geheugen` : 'staat uit'}`}
          onClick={() => kies(g.vmid)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); kies(g.vmid); } }}>
          <polygon points={pt(iso(cx + 0.12, cy + 0.16), iso(cx + 1.5, cy + 0.16), iso(cx + 1.5, cy + 1.42), iso(cx + 0.12, cy + 1.42))} fill="#0b1636" fillOpacity={0.2} />
          <Blok x={cx} y={cy} b={1.2} d={1.2} h={h} id={id} dekking={aan ? 0.9 : 0.5} />
          {g.vmid === gekozen && <polygon points={pt(iso(cx - 0.12, cy - 0.12, h), iso(cx + 1.32, cy - 0.12, h), iso(cx + 1.32, cy + 1.32, h), iso(cx - 0.12, cy + 1.32, h))} fill="none" stroke="var(--acc, var(--accent))" strokeWidth={3} strokeLinejoin="round" />}
        </g>
      ))}
      {blokken.map(({ g, sx, sy }) => { const n = mooi(g.name); return <text key={g.vmid} className="pg-naam" aria-hidden="true" x={sx} y={sy - 24} onClick={() => kies(g.vmid)}>{n.length > 15 ? `${n.slice(0, 14)}…` : n}</text>; })}
    </svg>
  );
}

export function PveMapWidget({ widget }: WidgetProps) {
  const s = widget.settings;
  const { integrations, links } = useApp();
  const servers = integrations.filter((i) => i.type === 'proxmox' && (!(s.servers ?? []).length || s.servers.includes(i.id)));
  const [kies, setKies] = useState<string | null>(null);
  const [gast, setGast] = useState<Record<string, number>>({});
  const nu = servers.find((i) => i.id === kies) ?? servers[0];
  const { data, error, at } = usePoll<any>(nu ? () => op(nu.id, 'overview') : null, s.refresh ?? 15, [nu?.id, s.refresh]);
  if (!servers.length) return <Empty>Voeg eerst een Proxmox-koppeling toe.</Empty>;
  const gasten = (data?.guests ?? []) as Gast[];
  const g = nu && (gasten.find((x) => x.vmid === gast[nu.id]) ?? [...gasten].sort((a, b) => b.mem - a.mem)[0]);
  const plat = (t: string) => t.toLowerCase().replace(/[^a-z0-9]/g, '');
  const link = g && links?.find((l) => plat(l.name) === plat(mooi(g.name)));
  const node = data?.nodes?.[0];
  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="row wrap" style={{ gap: 10 }}>
        {servers.length > 1 && (
          <div className="pg-keuze" role="group" aria-label="Server">
            {servers.map((i) => <button key={i.id} className="kies" aria-pressed={i.id === nu.id} onClick={() => setKies(i.id)}>{i.name === 'Proxmox' ? 'Thuis' : i.name}</button>)}
          </div>
        )}
        <span style={{ flex: 1 }} /><Updated at={at} error={error} />
      </div>
      {!data ? <Empty>{error ?? 'Server ophalen…'}</Empty> : (
        <div className="pg-vlak">
          {node && (() => {
            const uit = gasten.filter((x) => x.status !== 'running'), aan = gasten.length - uit.length;
            return <div className="pg-kop">
              <h2 className="held-t">{uit.length ? <>{aan} van {gasten.length} aan,<br /><span>{uit.length === 1 ? `${mooi(uit[0].name)} staat uit` : `${uit.length} staan uit`}</span></> : <>Alles draait,<br /><span>{gasten.length} {gasten.length === 1 ? 'machine' : 'machines'} aan</span></>}</h2>
              <p className="held-p num">Processor op {Math.round(node.cpu * 100)}%.</p>
            </div>;
          })()}
          {node?.maxmem > 0 && (() => {
            const pct = Math.round((node.mem / node.maxmem) * 100);
            return <div className="pg-stroom ta-stroom">
              <div className="ta-groot"><b className="num">{pct}<small>%</small></b><span>geheugen<br /><b>{fmtBytes(node.mem)} van {fmtBytes(node.maxmem)}</b></span></div>
              <div className={`ta-blokken${pct > 90 ? ' laag' : ''}`} role="img" aria-label={`Geheugen ${pct}%`}>
                {Array.from({ length: 10 }, (_, i) => <i key={i}><u style={{ width: `${Math.max(0, Math.min(1, (pct - i * 10) / 10)) * 100}%` }} /></i>)}
              </div>
            </div>;
          })()}
          <div className="pg-toneel"><Vloer gasten={gasten} naam={nu.name} gekozen={g?.vmid} kies={(id) => setGast({ ...gast, [nu.id]: id })} /></div>
          {g && (
            <aside className="card pg-zij">
              <div className="row" style={{ gap: 12 }}>
                {link?.icon && <span className="logo"><ServiceIcon icon={link.icon} size={26} /></span>}
                <div style={{ minWidth: 0 }}>
                  <b style={{ fontSize: 17, display: 'block' }}>{mooi(g.name)}</b>
                  <span className="muted" style={{ fontSize: 12.5 }}>{g.status === 'running' ? `aan sinds ${fmtDuration(g.uptime)}` : 'staat uit'}</span>
                </div>
              </div>
              {g.status === 'running' && <>
                <Meter label="Geheugen" used={g.mem} total={g.maxmem} />
                <Meter label="Processor" used={g.cpu} total={1} text={`${Math.round(g.cpu * 100)}%`} />
                {g.disk > 0 && <Meter label="Schijf" used={g.disk} total={g.maxdisk} />}
              </>}
              <div className="muted num" style={{ fontSize: 12.5 }}>{g.type === 'lxc' ? 'Container' : 'Virtuele machine'} {g.vmid} · {groepVan(g.name)}</div>
              {link && <a className="btn small" href={link.href} target="_blank" rel="noopener noreferrer" style={{ justifySelf: 'start' }}>Openen <ArrowUpRight size={14} /></a>}
            </aside>
          )}
        </div>
      )}
      <div className="faint" style={{ fontSize: 12 }}>Hoe hoger het blok, hoe meer geheugen in gebruik. Tik op een blok voor de details.</div>
    </div>
  );
}
