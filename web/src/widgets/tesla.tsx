// Tesla-tegels op basis van TeslaMate (MQTT). Elke tegel leest dezelfde 'car'-gegevens; de server cachet die kort.
import { BatteryCharging, Car, DoorOpen, Eye, Flag, Lock, LockOpen, MapPin, Navigation, Package, Plug, Shield, Snowflake, Thermometer, User, Wind, Zap } from 'lucide-react';
import { op, usePoll } from '../api.ts';
import { Empty, Updated } from '../ui/controls.tsx';
import { Spark } from './services.tsx';
import type { WidgetProps } from '../registry.tsx';

const STATE: Record<string, string> = { online: 'Wakker', asleep: 'Slaapt', offline: 'Offline', charging: 'Laadt', driving: 'Rijdt', suspended: 'Gaat slapen', updating: 'Update' };
const ellipsis = { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } as const;
const hm = (min: number) => (min < 60 ? `${Math.round(min)} min` : `${Math.floor(min / 60)}u ${Math.round(min % 60)}m`);
const clock = (t: number) => new Date(t).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });

function useCar(widget: WidgetProps['widget'], every = 30) {
  const s = widget.settings;
  const r = usePoll<any>(s.integration ? () => op(s.integration, 'car') : null, s.refresh ?? every, [s.integration, s.refresh]);
  const gate = !s.integration ? <Empty>Kies een TeslaMate-koppeling in de instellingen.</Empty>
    : !r.data ? <Empty>{r.error ?? 'Auto ophalen…'}</Empty>
    : !Object.keys(r.data).length ? <Empty>Nog geen gegevens van TeslaMate. Komt TeslaMate al op de MQTT-server binnen?</Empty> : null;
  return { d: r.data ?? {}, gate, foot: <div className="row" style={{ justifyContent: 'flex-end' }}><Updated at={r.at} error={r.error} /></div> };
}

function Head({ d, extra }: { d: any; extra?: React.ReactNode }) {
  const charging = d.state === 'charging';
  return (
    <div className="row" style={{ gap: 8 }}>
      <b style={{ ...ellipsis, fontSize: 14 }}>{d.display_name ?? 'Tesla'}</b>
      {extra}
      <span className={`chip ${charging || d.state === 'driving' ? 'ok' : ''}`}>{STATE[d.state] ?? d.state ?? '?'}</span>
    </div>
  );
}

/* ---------- Accu & laden ---------- */

export function TeslaChargeWidget({ widget }: WidgetProps) {
  const { d, gate, foot } = useCar(widget, 30);
  if (gate) return gate;
  const pct = d.battery_level ?? 0, limit = d.charge_limit_soc ?? null;
  const charging = d.state === 'charging';
  const r = 52, c = 2 * Math.PI * r;
  const tone = pct < 20 ? 'var(--err)' : charging ? 'var(--ok)' : 'var(--accent)';
  const facts: [string, string][] = charging ? [
    ['Vermogen', d.charger_power != null ? `${d.charger_power} kW` : '–'],
    ['Spanning', d.charger_voltage ? `${d.charger_voltage} V · ${d.charger_actual_current ?? '?'} A${d.charger_phases ? ` · ${d.charger_phases} fase${d.charger_phases > 1 ? 'n' : ''}` : ''}` : '–'],
    ['Toegevoegd', d.charge_energy_added != null ? `${d.charge_energy_added.toLocaleString('nl-NL')} kWh` : '–'],
    ['Vol over', d.time_to_full_charge ? hm(d.time_to_full_charge * 60) : '–'],
  ] : [
    ['Stekker', d.plugged_in ? 'erin' : 'eruit'],
    ['Laadklep', d.charge_port_door_open ? 'open' : 'dicht'],
    ['Gepland laden', d.scheduled_charging_start_time ? clock(Date.parse(d.scheduled_charging_start_time)) : 'nee'],
    ['Bruikbaar', d.usable_battery_level != null ? `${d.usable_battery_level}%` : '–'],
  ];
  return (
    <div className="stack" style={{ gap: 12 }}>
      <Head d={d} />
      <div className="row wrap" style={{ gap: 16, alignItems: 'center' }}>
        <svg width={128} height={128} viewBox="0 0 128 128" role="img" aria-label={`Accu ${pct}%`} style={{ flex: 'none' }}>
          <circle cx="64" cy="64" r={r} fill="none" stroke="var(--vlak, rgba(255,255,255,.08))" strokeWidth="10" />
          <circle cx="64" cy="64" r={r} fill="none" stroke={tone} strokeWidth="10" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)} transform="rotate(-90 64 64)" style={{ transition: 'stroke-dashoffset .8s' }} />
          {limit != null && <line x1="64" y1="6" x2="64" y2="20" stroke="var(--fg)" strokeWidth="2" transform={`rotate(${limit * 3.6} 64 64)`} opacity=".7" />}
          <text x="64" y="62" textAnchor="middle" fill="var(--fg)" style={{ fontSize: 28, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{pct}%</text>
          <text x="64" y="82" textAnchor="middle" fill="var(--muted)" style={{ fontSize: 12 }}>{d.est_battery_range_km != null ? `${Math.round(d.est_battery_range_km)} km` : ''}</text>
        </svg>
        <div className="stack" style={{ gap: 6, flex: '1 1 170px', minWidth: 0 }}>
          <div className="row" style={{ gap: 6, fontSize: 13.5, fontWeight: 600, color: charging ? 'var(--ok)' : undefined }}>
            {charging ? <BatteryCharging size={16} /> : <Plug size={16} className="muted" />}
            {charging ? 'Aan het laden' : d.plugged_in ? 'Aangesloten' : 'Niet aangesloten'}
          </div>
          {limit != null && <div className="muted num" style={{ fontSize: 12.5 }}>Laadlimiet {limit}%</div>}
          {facts.map(([k, v]) => <div key={k} className="row num" style={{ fontSize: 12.5, gap: 8 }}><span className="muted" style={{ flex: 1 }}>{k}</span><span>{v}</span></div>)}
        </div>
      </div>
      {foot}
    </div>
  );
}

/* ---------- Beveiliging ---------- */

export function TeslaSecurityWidget({ widget }: WidgetProps) {
  const { d, gate, foot } = useCar(widget, 30);
  if (gate) return gate;
  const doors = d.doors_open ?? [d.driver_front_door_open, d.driver_rear_door_open, d.passenger_front_door_open, d.passenger_rear_door_open].some(Boolean);
  const items: { icon: typeof Lock; label: string; value: string; bad: boolean; known: boolean }[] = [
    { icon: d.locked ? Lock : LockOpen, label: 'Slot', value: d.locked ? 'op slot' : 'open', bad: d.locked === false, known: d.locked != null },
    { icon: Eye, label: 'Sentry-modus', value: d.sentry_mode ? 'aan' : 'uit', bad: false, known: d.sentry_mode != null },
    { icon: DoorOpen, label: 'Deuren', value: doors ? 'open' : 'dicht', bad: !!doors, known: doors != null },
    { icon: Wind, label: 'Ramen', value: d.windows_open ? 'open' : 'dicht', bad: !!d.windows_open, known: d.windows_open != null },
    { icon: Package, label: 'Kofferbak', value: d.trunk_open ? 'open' : 'dicht', bad: !!d.trunk_open, known: d.trunk_open != null },
    { icon: Package, label: 'Frunk', value: d.frunk_open ? 'open' : 'dicht', bad: !!d.frunk_open, known: d.frunk_open != null },
    { icon: Plug, label: 'Laadklep', value: d.charge_port_door_open ? 'open' : 'dicht', bad: false, known: d.charge_port_door_open != null },
    { icon: User, label: 'In de auto', value: d.is_user_present ? 'iemand' : 'niemand', bad: false, known: d.is_user_present != null },
  ];
  const bad = items.filter((i) => i.bad).length;
  return (
    <div className="stack" style={{ gap: 12 }}>
      <Head d={d} extra={<span className={`chip ${bad ? 'warn' : 'ok'}`}><Shield size={12} /> {bad ? `${bad} open` : 'Alles dicht'}</span>} />
      <div className="ts-grid">
        {items.filter((i) => i.known).map((i) => (
          <div key={i.label} className={`ts-cell${i.bad ? ' bad' : ''}`}>
            <i.icon size={16} />
            <div className="stack" style={{ gap: 0, minWidth: 0 }}><span className="faint" style={{ fontSize: 11.5 }}>{i.label}</span><b style={{ fontSize: 13 }}>{i.value}</b></div>
          </div>
        ))}
      </div>
      {foot}
    </div>
  );
}

/* ---------- Klimaat ---------- */

const KEEPER: Record<string, string> = { dog: 'Hondmodus', camp: 'Kampeermodus', on: 'Klimaat vasthouden', off: '' };

export function TeslaClimateWidget({ widget }: WidgetProps) {
  const { d, gate, foot } = useCar(widget, 60);
  if (gate) return gate;
  const t = (v: number | null | undefined) => (v == null ? '–' : `${Math.round(v * 10) / 10}°`);
  return (
    <div className="stack" style={{ gap: 12 }}>
      <Head d={d} />
      <div className="row" style={{ gap: 12 }}>
        <div className="ts-temp"><span className="faint">Binnen</span><b className="num">{t(d.inside_temp)}</b></div>
        <div className="ts-temp"><span className="faint">Buiten</span><b className="num">{t(d.outside_temp)}</b></div>
      </div>
      <div className="row wrap" style={{ gap: 8 }}>
        <span className={`chip ${d.is_climate_on ? 'ok' : ''}`}><Snowflake size={12} /> Klimaat {d.is_climate_on ? 'aan' : 'uit'}</span>
        {d.is_preconditioning && <span className="chip ok"><Thermometer size={12} /> Voorverwarmen</span>}
        {KEEPER[d.climate_keeper_mode] && <span className="chip">{KEEPER[d.climate_keeper_mode]}</span>}
      </div>
      {foot}
    </div>
  );
}

/* ---------- Locatie ---------- */

// OpenStreetMap-tegels rond de auto; 3×3 tegels van 256 px met de auto in het midden.
function MapView({ lat, lon, zoom, dark, heading }: { lat: number; lon: number; zoom: number; dark: boolean; heading?: number | null }) {
  const n = 2 ** zoom;
  const fx = ((lon + 180) / 360) * n;
  const fy = ((1 - Math.log(Math.tan((lat * Math.PI) / 180) + 1 / Math.cos((lat * Math.PI) / 180)) / Math.PI) / 2) * n;
  const tx = Math.floor(fx), ty = Math.floor(fy);
  const ox = (fx - tx + 1) * 256, oy = (fy - ty + 1) * 256; // positie van de auto binnen het 3×3-blok
  const tiles = [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++)
    tiles.push(<img key={`${dx}${dy}`} alt="" src={`https://tile.openstreetmap.org/${zoom}/${(tx + dx + n) % n}/${ty + dy}.png`} style={{ position: 'absolute', left: (dx + 1) * 256, top: (dy + 1) * 256, width: 256, height: 256 }} />);
  return (
    <div className="ts-map">
      <div style={{ position: 'absolute', left: `calc(50% - ${ox}px)`, top: `calc(50% - ${oy}px)`, width: 768, height: 768, filter: dark ? 'invert(.92) hue-rotate(180deg) brightness(.95) contrast(.9)' : undefined }}>{tiles}</div>
      <span className="ts-pin" style={{ transform: `translate(-50%, -50%) rotate(${heading ?? 0}deg)` }}>{heading != null ? <Navigation size={16} /> : <Car size={16} />}</span>
      <a className="ts-osm" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap</a>
    </div>
  );
}

export function TeslaLocationWidget({ widget }: WidgetProps) {
  const s = widget.settings;
  const { d, gate, foot } = useCar(widget, 30);
  if (gate) return gate;
  const lat = d.latitude ?? d.location?.latitude, lon = d.longitude ?? d.location?.longitude;
  const driving = d.state === 'driving';
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="row" style={{ gap: 8 }}>
        <MapPin size={15} className="muted" />
        <b style={{ ...ellipsis, fontSize: 14 }}>{d.geofence || (driving ? 'Onderweg' : 'Onbekende plek')}</b>
        {driving && d.speed != null && <span className="chip ok num">{Math.round(d.speed)} km/u</span>}
      </div>
      {lat != null && lon != null ? <MapView lat={lat} lon={lon} zoom={Number(s.zoom) || 15} dark={s.darkMap !== false} heading={driving ? d.heading : null} /> : <Empty>Geen positie bekend.</Empty>}
      <div className="row wrap faint num" style={{ gap: 12, fontSize: 12 }}>
        {d.elevation != null && <span>{Math.round(d.elevation)} m hoogte</span>}
        {d.odometer != null && <span>{Math.round(d.odometer).toLocaleString('nl-NL')} km gereden</span>}
        {d.since && <span>{STATE[d.state] ?? d.state} sinds {new Date(d.since).toLocaleString('nl-NL', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}</span>}
      </div>
      {foot}
    </div>
  );
}

/* ---------- Banden ---------- */

export function TeslaTiresWidget({ widget }: WidgetProps) {
  const s = widget.settings;
  const { d, gate, foot } = useCar(widget, 120);
  if (gate) return gate;
  const min = Number(s.minBar) || 2.7;
  const tire = (k: string) => {
    const v = d[`tpms_pressure_${k}`] as number | null | undefined;
    const bad = d[`tpms_soft_warning_${k}`] || (v != null && v < min);
    return <div className={`ts-tire${bad ? ' bad' : ''}`}><b className="num">{v != null ? v.toFixed(1) : '–'}</b><span>bar</span></div>;
  };
  const any = ['fl', 'fr', 'rl', 'rr'].some((k) => d[`tpms_pressure_${k}`] != null);
  return (
    <div className="stack" style={{ gap: 12 }}>
      <Head d={d} />
      {any ? (
        <div className="ts-car">
          {tire('fl')}{tire('fr')}
          <svg viewBox="0 0 80 160" className="ts-body" aria-hidden>
            <rect x="8" y="4" width="64" height="152" rx="26" fill="var(--vlak, rgba(255,255,255,.06))" stroke="var(--line)" />
            <rect x="16" y="38" width="48" height="30" rx="8" fill="var(--vlak, rgba(255,255,255,.08))" />
            <rect x="16" y="98" width="48" height="24" rx="8" fill="var(--vlak, rgba(255,255,255,.08))" />
          </svg>
          {tire('rl')}{tire('rr')}
        </div>
      ) : <Empty>Geen bandenspanning bekend; de auto stuurt die pas na een rit.</Empty>}
      <div className="faint" style={{ fontSize: 12 }}>Oranje onder {min.toLocaleString('nl-NL')} bar of bij een waarschuwing van de auto.</div>
      {foot}
    </div>
  );
}

/* ---------- Navigatie ---------- */

export function TeslaRouteWidget({ widget }: WidgetProps) {
  const { d, gate, foot } = useCar(widget, 30);
  if (gate) return gate;
  const r = d.active_route;
  if (!r || r.error || !r.destination) {
    return <div className="stack" style={{ gap: 12 }}><Head d={d} /><Empty>Geen route actief in de navigatie.</Empty>{foot}</div>;
  }
  const eta = r.minutes_to_arrival != null ? Date.now() + r.minutes_to_arrival * 60_000 : null;
  return (
    <div className="stack" style={{ gap: 12 }}>
      <Head d={d} />
      <div className="row" style={{ gap: 10 }}>
        <Flag size={18} style={{ color: 'var(--accent)', flex: 'none' }} />
        <b style={{ ...ellipsis, fontSize: 15 }} title={r.destination}>{r.destination}</b>
      </div>
      <div className="ts-grid">
        <div className="ts-cell"><div className="stack" style={{ gap: 0 }}><span className="faint" style={{ fontSize: 11.5 }}>Aankomst</span><b className="num">{eta ? clock(eta) : '–'}</b></div></div>
        <div className="ts-cell"><div className="stack" style={{ gap: 0 }}><span className="faint" style={{ fontSize: 11.5 }}>Nog</span><b className="num">{r.minutes_to_arrival != null ? hm(r.minutes_to_arrival) : '–'}</b></div></div>
        <div className="ts-cell"><div className="stack" style={{ gap: 0 }}><span className="faint" style={{ fontSize: 11.5 }}>Afstand</span><b className="num">{r.miles_to_arrival != null ? `${Math.round(r.miles_to_arrival * 1.609)} km` : '–'}</b></div></div>
        <div className={`ts-cell${r.energy_at_arrival != null && r.energy_at_arrival < 15 ? ' bad' : ''}`}><div className="stack" style={{ gap: 0 }}><span className="faint" style={{ fontSize: 11.5 }}>Accu bij aankomst</span><b className="num">{r.energy_at_arrival != null ? `${Math.round(r.energy_at_arrival)}%` : '–'}</b></div></div>
      </div>
      {r.traffic_minutes_delay > 1 && <span className="chip warn">{Math.round(r.traffic_minutes_delay)} min vertraging door verkeer</span>}
      {foot}
    </div>
  );
}

/* ---------- Software & auto ---------- */

export function TeslaSoftwareWidget({ widget }: WidgetProps) {
  const { d, gate, foot } = useCar(widget, 300);
  if (gate) return gate;
  const rows: [string, string][] = [
    ['Software', d.version || '–'],
    ['Model', [d.model && `Model ${d.model}`, d.trim_badging].filter(Boolean).join(' · ') || '–'],
    ['Kleur', d.exterior_color || '–'],
    ['Velgen', d.wheel_type || '–'],
    ['Kilometerstand', d.odometer != null ? `${Math.round(d.odometer).toLocaleString('nl-NL')} km` : '–'],
    ['TeslaMate', d.healthy === false ? 'problemen' : 'gezond'],
  ];
  return (
    <div className="stack" style={{ gap: 12 }}>
      <Head d={d} />
      {d.update_available
        ? <span className="chip ok" style={{ justifySelf: 'start' }}><Zap size={12} /> Update klaar{d.update_version ? `: ${d.update_version}` : ''}</span>
        : <span className="chip" style={{ justifySelf: 'start' }}>Software is bijgewerkt</span>}
      <div className="stack" style={{ gap: 5 }}>
        {rows.map(([k, v]) => <div key={k} className="row num" style={{ fontSize: 13, gap: 8 }}><span className="muted" style={{ flex: 1 }}>{k}</span><span style={{ textAlign: 'right' }}>{v}</span></div>)}
      </div>
      {foot}
    </div>
  );
}

/* ---------- Geschiedenis (zelf bijgehouden) ---------- */

export function TeslaHistoryWidget({ widget }: WidgetProps) {
  const s = widget.settings;
  const days = Number(s.days) || 7;
  const { data, error, at } = usePoll<any>(s.integration ? () => op(s.integration, 'history', { days }) : null, 300, [s.integration, days]);
  if (!s.integration) return <Empty>Kies een TeslaMate-koppeling in de instellingen.</Empty>;
  if (!data) return <Empty>{error ?? 'Geschiedenis ophalen…'}</Empty>;
  if (!data.points.length) return <Empty>Nog niets bijgehouden. Het dashboard schrijft mee zodra TeslaMate gegevens stuurt.</Empty>;
  const pts = data.points as { t: number; battery: number }[];
  // Gelijke tijdstappen voor de grafiek: per uur de laatste waarde.
  const start = pts[0].t, hours = Math.max(2, Math.ceil((Date.now() - start) / 3600_000));
  const vals: (number | null)[] = Array.from({ length: hours }, () => null);
  for (const p of pts) vals[Math.min(hours - 1, Math.floor((p.t - start) / 3600_000))] = p.battery;
  for (let i = 1; i < vals.length; i++) if (vals[i] == null) vals[i] = vals[i - 1];
  const day = (t: number) => new Date(t).toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'short' });
  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="stack" style={{ gap: 4 }}>
        <div className="row num" style={{ fontSize: 12.5, gap: 8 }}><span className="muted">Accu</span><span style={{ flex: 1 }} /><span className="faint">sinds {day(start)}</span></div>
        <Spark height={70} max={100} series={[{ values: vals, color: 'var(--ok)' }]} />
      </div>
      <div className="stack" style={{ gap: 6 }}>
        <span className="muted" style={{ fontSize: 12.5 }}>Laadsessies</span>
        {(data.sessions as any[]).slice(0, Number(s.rows) || 6).map((x) => (
          <div key={x.start} className="row num" style={{ gap: 8, fontSize: 13 }}>
            <BatteryCharging size={14} style={{ color: x.open ? 'var(--ok)' : 'var(--muted)', flex: 'none' }} />
            <span style={ellipsis}>{day(x.start)} {clock(x.start)}{x.open ? ' · bezig' : ''}</span>
            <span>{x.from}% → {x.to}%</span>
            <span className="faint" style={{ width: 62, textAlign: 'right' }}>{x.kwh ? `${x.kwh.toLocaleString('nl-NL')} kWh` : hm((x.end - x.start) / 60_000)}</span>
          </div>
        ))}
        {!data.sessions.length && <div className="faint" style={{ fontSize: 13 }}>Nog geen laadsessie gezien.</div>}
      </div>
      <div className="row" style={{ justifyContent: 'flex-end' }}><Updated at={at} error={error} /></div>
    </div>
  );
}
