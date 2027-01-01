import { useEffect, useState } from 'react';
import { EigenModel, useEigen } from './drie/EigenModel.tsx';
import { AlertTriangle, Clock, Fan, Gauge, Layers, Lightbulb, Pause, Play, Printer, Square, Thermometer, Video, Wifi, Wind, Zap } from 'lucide-react';
import { alertMsg } from './infra.tsx';
import { op, usePoll } from '../api.ts';
import { Empty, Updated } from '../ui/controls.tsx';
import { Stuk } from './drie/Stuk.tsx';
import type { WidgetProps } from '../registry.tsx';

function Ring({ pct, size = 112 }: { pct: number; size?: number }) {
  const r = size / 2 - 8;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${pct}% klaar`} style={{ flex: 'none' }}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--vlak, rgba(255,255,255,.08))" strokeWidth={8} />
      <circle
        cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--ok)" strokeWidth={8} strokeLinecap="round"
        strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)} transform={`rotate(-90 ${size / 2} ${size / 2})`}
        style={{ transition: 'stroke-dashoffset .8s var(--ease)', filter: 'drop-shadow(0 0 8px color-mix(in oklab, var(--ok) 45%, transparent))' }}
      />
      <text x="50%" y="50%" dy="0.35em" textAnchor="middle" fill="var(--fg)" style={{ font: '700 26px var(--font, inherit)', fontVariantNumeric: 'tabular-nums' }}>{Math.round(pct)}%</text>
    </svg>
  );
}

const hm = (sec: number) => {
  const h = Math.floor(sec / 3600), m = Math.round((sec % 3600) / 60);
  return h ? `${h}u ${m}m` : `${m} min`;
};

export function BambuWidget({ widget }: WidgetProps) {
  const s = widget.settings;
  const direct = s.source !== 'bambuddy';
  const ready = s.integration && (direct || s.printer != null);
  const { data, error, at } = usePoll<any>(ready ? () => op(s.integration, 'status', { printer: s.printer }) : null, s.refresh ?? 5, [s.integration, s.printer]);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!s.camera || direct) return;
    const t = setInterval(() => !document.hidden && setTick((n) => n + 1), Math.max(3, s.cameraEvery ?? 5) * 1000);
    return () => clearInterval(t);
  }, [s.camera, s.cameraEvery, direct]);

  if (!s.integration) return <Empty>Kies een Bambu-koppeling in de instellingen.</Empty>;
  if (!direct && s.printer == null) return <Empty>Kies een printer in de instellingen.</Empty>;
  if (!data) return <Empty>{error ?? 'Printer ophalen…'}</Empty>;

  const printing = ['RUNNING', 'PAUSE', 'PREPARE'].includes(data.raw);
  const eta = data.remaining ? new Date(Date.now() + data.remaining * 1000) : null;
  const tone = data.raw === 'FAILED' || data.errors ? 'err' : data.raw === 'PAUSE' ? 'warn' : printing ? 'ok' : '';
  const img = !direct && (s.camera ? `/api/bambu/${s.integration}/${s.printer}/snapshot?t=${tick}` : data.hasCover ? `/api/bambu/${s.integration}/${s.printer}/cover?f=${encodeURIComponent(data.file)}` : null);

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="row" style={{ gap: 8 }}>
        <span className={`chip ${tone}`}><span className={`dot ${tone}`} /> {data.state}</span>
        {data.errors > 0 && <span className="chip err"><AlertTriangle size={12} /> {data.errors} melding{data.errors > 1 ? 'en' : ''}</span>}
        <span style={{ flex: 1 }} />
        <Updated at={at} error={error} />
      </div>
      <div className="row" style={{ gap: 16, alignItems: 'center' }}>
        <Ring pct={printing || data.raw === 'FINISH' ? data.progress : 0} />
        <div className="stack" style={{ gap: 6, minWidth: 0, flex: 1 }}>
          <div style={{ fontWeight: 700, fontSize: 15, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={data.file}>{data.file || (printing ? 'Printen' : 'Geen print bezig')}</div>
          {printing && data.remaining != null && (
            <div className="row num" style={{ gap: 6, fontSize: 13.5 }}>
              <Clock size={14} className="muted" /> nog {hm(data.remaining)}
              {eta && <span className="faint">· klaar {eta.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' })}</span>}
            </div>
          )}
          {data.layers ? (
            <div className="row num muted" style={{ gap: 6, fontSize: 13 }}><Layers size={14} /> laag {data.layer ?? 0} / {data.layers}</div>
          ) : null}
          <div className="row num muted wrap" style={{ gap: 12, fontSize: 12.5 }}>
            {data.nozzle != null && <span className="row" style={{ gap: 4 }}><Thermometer size={13} /> spuitmond {Math.round(data.nozzle)}°{data.nozzleTarget ? `/${Math.round(data.nozzleTarget)}°` : ''}</span>}
            {data.bed != null && <span>bed {Math.round(data.bed)}°{data.bedTarget ? `/${Math.round(data.bedTarget)}°` : ''}</span>}
            {data.chamber ? <span>kamer {Math.round(data.chamber)}°</span> : null}
          </div>
        </div>
      </div>
      {img && (
        <img src={img} alt={s.camera ? 'Camerabeeld van de printer' : 'Voorbeeld van het printbestand'}
          style={{ width: '100%', borderRadius: 14, border: '1px solid var(--line)', maxHeight: 320, objectFit: s.camera ? 'cover' : 'contain', background: 'var(--vlak, rgba(0,0,0,.3))' }}
          onError={(e) => (e.currentTarget.style.display = 'none')} onLoad={(e) => (e.currentTarget.style.display = '')} />
      )}
    </div>
  );
}

/* ---------- Grote printertegel (via Bambuddy) ---------- */

const SPEED = ['', 'Stil', 'Standaard', 'Sport', 'Ludicrous'];

function Spool({ t, active }: { t: any; active: boolean }) {
  const empty = !t.type;
  return (
    <div className={`bb-slot${active ? ' on' : ''}`}>
      <svg viewBox="0 0 64 64" width="100%" style={{ maxWidth: 76 }} aria-hidden>
        <circle cx="32" cy="32" r="30" fill="var(--bb-well)" />
        {!empty && <circle cx="32" cy="32" r="22" fill={t.color ?? '#888'} stroke="rgba(0,0,0,.25)" strokeWidth="1" />}
        {!empty && <circle cx="32" cy="32" r="22" fill="url(#bb-ridge)" opacity=".35" />}
        <circle cx="32" cy="32" r="7" fill="var(--bb-hub)" />
        <defs><radialGradient id="bb-ridge"><stop offset="40%" stopColor="#000" stopOpacity="0" /><stop offset="100%" stopColor="#000" stopOpacity=".6" /></radialGradient></defs>
      </svg>
      {!empty && t.remain != null && <span className="bb-pct num">{t.remain}%</span>}
      <b>{empty ? 'Leeg' : t.type}</b>
      <span className="faint num">{empty ? '–' : (t.color ?? '').toUpperCase()}</span>
    </div>
  );
}

function Pill({ value, sub, icon: Icon, tone }: { value: string; sub: string; icon: typeof Fan; tone?: string }) {
  return (
    <div className="bb-pill">
      <Icon size={15} style={{ color: tone ? `var(--${tone})` : undefined }} />
      <div className="stack" style={{ gap: 0 }}><b className="num">{value}</b><span>{sub}</span></div>
    </div>
  );
}


export function BambuBigWidget({ widget }: WidgetProps) {
  const eigen = useEigen('printer');
  const s = widget.settings;
  const ready = !!s.integration && s.printer != null;
  const { data, error, at, reload } = usePoll<any>(ready ? () => op(s.integration, 'status', { printer: s.printer }) : null, s.refresh ?? 5, [s.integration, s.printer]);
  const { data: printers } = usePoll<any[]>(ready ? () => op(s.integration, 'printers') : null, 3600, [s.integration]);
  const [cam, setCam] = useState(false);
  const [tick, setTick] = useState(0);
  const [ask, setAsk] = useState<'' | 'stop' | 'speed'>('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!cam) return;
    const t = setInterval(() => !document.hidden && setTick((n) => n + 1), 5000);
    return () => clearInterval(t);
  }, [cam]);

  if (!s.integration) return <Empty>Kies een Bambuddy-koppeling in de instellingen.</Empty>;
  if (s.printer == null) return <Empty>Kies een printer in de instellingen.</Empty>;
  if (!data) return <Empty>{error ?? 'Printer ophalen…'}</Empty>;

  const model = printers?.find((p) => p.id === Number(s.printer))?.model ?? '';
  const printing = ['RUNNING', 'PAUSE', 'PREPARE'].includes(data.raw);
  const paused = data.raw === 'PAUSE';
  const tone = data.raw === 'FAILED' || data.errors ? 'err' : paused ? 'warn' : printing ? 'ok' : data.raw === 'FINISH' ? 'ok' : '';
  const pct = printing || data.raw === 'FINISH' ? data.progress : 0;
  const eta = printing && data.remaining ? new Date(Date.now() + data.remaining * 1000) : null;
  const controls = s.allowActions !== false;
  const img = cam ? `/api/bambu/${s.integration}/${s.printer}/snapshot?t=${tick}` : '';

  async function act(args: Record<string, unknown>) {
    setBusy(true);
    try { await op(s.integration, 'action', { printer: s.printer, ...args }); setTimeout(reload, 1500); }
    catch (e) { alertMsg((e as Error).message); }
    finally { setBusy(false); setAsk(''); }
  }

  const trays = (data.ams ?? []).flatMap((a: any) => a.trays);
  const ams0 = data.ams?.[0];
  const deg = (v: number | null, t?: number | null) => (v == null ? '–' : `${Math.round(v)}°`) + (t ? '' : '');
  const info: [string, string][] = [
    ['Spuitmond', [data.nozzleSize && `${data.nozzleSize} mm`, ({ stainless_steel: 'RVS', hardened_steel: 'gehard staal' } as Record<string, string>)[data.nozzleType] ?? data.nozzleType].filter(Boolean).join(' · ') || '–'],
    ['AMS', ams0 ? `${ams0.humidity ?? '–'}% vocht · ${ams0.temp != null ? `${Math.round(ams0.temp)}°` : '–'}` : 'geen'],
    ['Wifi', data.wifi != null ? `${data.wifi} dBm${data.wifi > -60 ? ' · goed' : data.wifi > -75 ? ' · redelijk' : ' · zwak'}` : '–'],
    ['Firmware', data.firmware || '–'],
    ['Deur', data.door == null ? '–' : data.door ? 'open' : 'dicht'],
    ['Timelapse', data.timelapse ? 'aan' : 'uit'],
  ];

  const titel = data.connected === false ? 'Niet verbonden' : printing ? (data.file || 'Bezig met printen') : data.raw === 'FINISH' ? 'Print klaar' : data.raw === 'FAILED' ? 'Print mislukt' : 'Staat klaar';
  const regel = data.connected === false ? '' : paused ? 'gepauzeerd' : printing ? `${Math.round(pct)}% klaar` : data.raw === 'FINISH' && data.plateClear ? 'haal hem van de plaat' : '';
  const klok = eta?.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
  const uitleg = data.connected === false ? 'Bambuddy krijgt geen gegevens van de printer. Staat hij aan?'
    : printing ? `Nog ${data.remaining != null ? hm(data.remaining) : '–'}${klok ? `, klaar om ${klok}` : ''}. Laag ${data.layer ?? 0} van ${data.layers ?? '–'}.${data.stage ? ` ${data.stage}.` : ''}`
    : `Spuitmond ${deg(data.nozzle)}, bed ${deg(data.bed)}.`;

  if (s.kort) return (
    <Stuk naam={model ? `Bambu Lab ${model}` : data.name} chip={data.state} toon={tone} at={at} error={error}
      kop={<><span className="bb-titel" title={titel}>{titel}</span>{regel && <span>{regel}</span>}</>}
      uitleg={uitleg} pct={printing || data.raw === 'FINISH' ? pct : null} pctNaam="Voortgang van de print">
      {eigen ? <EigenModel soort="printer" versie={eigen.versie} draai={s.draai} label="Je 3D-printer in 3D" anders={<Printer size={90} className="faint" />} /> : <Printer size={90} className="faint" />}
    </Stuk>
  );

  return (
    <div className="bb bb-groot">
      <div className="bb-links">
        <div className="row wrap" style={{ gap: 8 }}>
          <b>{model ? `Bambu Lab ${model}` : data.name}</b>
          <span className={`chip ${tone}`}><span className={`dot ${tone}`} /> {data.state}</span>
          {data.speed ? <span className="chip num"><Zap size={12} /> {SPEED[data.speed] ?? data.speed}</span> : null}
          <span style={{ flex: 1 }} /><Updated at={at} error={error} />
        </div>
        <h2 className="held-t"><span className="bb-titel" title={titel}>{titel}</span>{regel && <span className="bb-regel">{regel}</span>}</h2>
        <p className="held-p">{uitleg}</p>
        <div className="ta-blokken" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
          {Array.from({ length: 10 }, (_, i) => <i key={i}><u style={{ width: `${Math.max(0, Math.min(1, (pct - i * 10) / 10)) * 100}%` }} /></i>)}
        </div>
        {data.errors > 0 && <div className="chip err"><AlertTriangle size={12} /> {data.errors} melding{data.errors > 1 ? 'en' : ''} op de printer</div>}
        {data.raw === 'FINISH' && data.plateClear && <div className="chip warn">Haal de print van de plaat voor de volgende</div>}
        {trays.length > 0 && <div className="bb-ams">{trays.map((t: any) => <Spool key={t.id} t={t} active={printing && t.id === data.trayNow} />)}</div>}
        <div className="bb-info">{info.map(([k, v]) => <div key={k}><span>{k}</span><b className="num">{v}</b></div>)}</div>

      {controls && (ask === 'speed' ? (
        <div className="bb-ctl">
          {[1, 2, 3, 4].map((m) => <button key={m} className={`btn${data.speed === m ? ' primary' : ''}`} disabled={busy} onClick={() => act({ action: 'speed', mode: m })}>{SPEED[m]}</button>)}
        </div>
      ) : (
        <div className="bb-ctl">
          <button className="btn" disabled={!printing || busy} aria-label="Snelheid" onClick={() => setAsk('speed')}><Gauge size={18} /></button>
          {ask === 'stop'
            ? <button className="btn danger" disabled={busy} onClick={() => act({ action: 'stop' })}>Zeker stoppen?</button>
            : <button className="btn" disabled={!printing || busy} aria-label="Print stoppen" onClick={() => setAsk('stop')}><Square size={16} /></button>}
          <button className="btn bb-go" disabled={!printing || busy} onClick={() => act({ action: paused ? 'resume' : 'pause' })}>
            {paused ? <><Play size={17} /> Hervatten</> : <><Pause size={17} /> Pauzeren</>}
          </button>
        </div>
      ))}
      </div>
      <div className="bb-stage">
        <button className="bb-round" style={{ left: 10, color: data.light ? 'var(--warn)' : undefined }} aria-label={data.light ? 'Licht uit' : 'Licht aan'}
          disabled={!controls || busy} onClick={() => act({ action: 'light', on: !data.light })}><Lightbulb size={16} /></button>
        <button className={`bb-round${cam ? ' on' : ''}`} style={{ right: 10 }} aria-label={cam ? 'Printerfoto tonen' : 'Camerabeeld tonen'} title="Camerabeeld (kan een melding in Bambu Handy geven)"
          onClick={() => setCam((v) => !v)}><Video size={16} /></button>
        {eigen && !cam ? <EigenModel soort="printer" versie={eigen.versie} draai={s.draai} label="Je 3D-printer in 3D" anders={<Printer size={90} className="faint" />} />
          : img ? <img src={img} alt={cam ? 'Camerabeeld' : `Bambu Lab ${model}`} className={cam ? 'cam' : ''} onError={(e) => (e.currentTarget.style.visibility = 'hidden')} onLoad={(e) => (e.currentTarget.style.visibility = '')} />
          : <Printer size={90} className="faint" />}
        <div className="bb-side" style={{ left: 10 }}>
          <Pill icon={Fan} value={data.fans?.part != null ? `${data.fans.part}%` : '–'} sub="ONDERDEEL" />
          <Pill icon={Wind} value={data.fans?.aux != null ? `${data.fans.aux}%` : '–'} sub="AUX" />
          <Pill icon={Fan} value={data.fans?.chamber != null ? `${data.fans.chamber}%` : '–'} sub="KAMER" />
        </div>
        <div className="bb-side" style={{ right: 10 }}>
          <Pill icon={Thermometer} tone="err" value={deg(data.nozzle)} sub={data.nozzleTarget ? `/${Math.round(data.nozzleTarget)}°` : 'SPUITMOND'} />
          <Pill icon={Square} tone="warn" value={deg(data.bed)} sub={data.bedTarget ? `/${Math.round(data.bedTarget)}°` : 'BED'} />
          {data.chamber ? <Pill icon={Thermometer} tone="ok" value={deg(data.chamber)} sub="KAMER" />
            : <Pill icon={Wifi} tone="ok" value={data.wifi != null ? `${data.wifi}` : '–'} sub="WIFI dBm" />}
        </div>
      </div>

    </div>
  );
}
