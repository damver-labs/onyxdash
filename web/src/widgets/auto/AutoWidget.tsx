// De auto in het groot: 3D-model, live gegevens eromheen en knoppen eronder.
import { useEffect, useState } from 'react';
import { BatteryCharging, Bell, Car, Gauge, Lightbulb, Lock, LockOpen, MapPin, Package, Plug, ShieldCheck, Snowflake, Thermometer, Wind, Zap, type LucideIcon } from 'lucide-react';
import { op, usePoll } from '../../api.ts';
import { Empty, Updated } from '../../ui/controls.tsx';
import { Model } from '../drie/Model.tsx';
import { modelUrl, useEigen } from '../drie/EigenModel.tsx';
import { alertMsg } from '../infra.tsx';
import type { WidgetProps } from '../../registry.tsx';
import { entiteiten, naarStand, type Knop } from './stand.ts';

const laad = () => import('./model.ts').then((m) => m.maakAuto);
const STAAT: Record<string, string> = { online: 'Wakker', asleep: 'Slaapt', offline: 'Offline', charging: 'Laadt', driving: 'Rijdt', suspended: 'Gaat slapen', updating: 'Update' };
// Zolang er nog geen auto in TeslaMate staat; de tegel zegt er duidelijk bij dat dit verzonnen is.
const VOORBEELD: Record<string, any> = { state: 'online', battery_level: 72, est_battery_range_km: 341, charge_limit_soc: 80, inside_temp: 19.5, outside_temp: 8, locked: true, odometer: 12, is_climate_on: false, sentry_mode: false, plugged_in: false };

type Doe = { knop: Knop; naam: string; icon: LucideIcon; aan: boolean; veld?: string; zeker?: boolean; actie: (aan: boolean) => [service: string, data?: Record<string, unknown>] };

function Waarde({ icon: I, waarde, naam, tone }: { icon: LucideIcon; waarde: string; naam: string; tone?: string }) {
  return <div className="bb-pill"><I size={15} style={{ color: tone ? `var(--${tone})` : undefined }} /><div><b className="num">{waarde}</b><span>{naam}</span></div></div>;
}

export function AutoWidget({ widget }: WidgetProps) {
  const eigen = useEigen('auto');
  const s = widget.settings;
  const { data, error, at, reload } = usePoll<any>(s.integration ? () => op(s.integration, 'car') : null, s.refresh ?? 15, [s.integration, s.refresh]);
  const [proef, setProef] = useState(VOORBEELD);
  const [vraag, setVraag] = useState<Knop | null>(null);
  const [bezig, setBezig] = useState<Knop | null>(null);
  const ids = entiteiten(s.naam || 'model_y');
  const { data: ha, reload: haLees } = usePoll<{ id: string; state: string }[]>(s.ha ? () => op(s.ha, 'states', { ids: Object.values(ids) }) : null, 15, [s.ha, s.naam]);
  useEffect(() => { if (!vraag) return; const t = setTimeout(() => setVraag(null), 4000); return () => clearTimeout(t); }, [vraag]);
  if (!s.integration) return <Empty>Kies een TeslaMate-koppeling in de instellingen.</Empty>;
  if (!data) return <Empty>{error ?? 'Auto ophalen…'}</Empty>;
  const nep = !Object.keys(data).length, d = nep ? proef : data;
  const t = (v: number | null | undefined) => (v == null ? '–' : `${(Math.round(v * 10) / 10).toLocaleString('nl-NL')}°`);
  const pct = d.battery_level ?? 0, laadt = d.state === 'charging';

  const knoppen: Doe[] = [
    { knop: 'slot', naam: d.locked ? 'Openen' : 'Op slot', icon: d.locked ? Lock : LockOpen, aan: !d.locked, veld: 'locked', zeker: !!d.locked, actie: () => [d.locked ? 'unlock' : 'lock'] },
    { knop: 'klimaat', naam: 'Klimaat', icon: Snowflake, aan: !!d.is_climate_on, veld: 'is_climate_on', actie: (aan) => ['set_hvac_mode', { hvac_mode: aan ? 'off' : 'heat_cool' }] },
    { knop: 'frunk', naam: 'Frunk', icon: Package, aan: !!d.frunk_open, veld: 'frunk_open', zeker: !d.frunk_open, actie: (aan) => [aan ? 'close_cover' : 'open_cover'] },
    { knop: 'koffer', naam: 'Kofferbak', icon: Package, aan: !!d.trunk_open, veld: 'trunk_open', zeker: !d.trunk_open, actie: (aan) => [aan ? 'close_cover' : 'open_cover'] },
    { knop: 'laadklep', naam: 'Laadklep', icon: Plug, aan: !!d.charge_port_door_open, veld: 'charge_port_door_open', actie: (aan) => [aan ? 'close_cover' : 'open_cover'] },
    { knop: 'ramen', naam: 'Ramen', icon: Wind, aan: !!d.windows_open, veld: 'windows_open', zeker: !d.windows_open, actie: (aan) => [aan ? 'close_cover' : 'open_cover'] },
    { knop: 'sentry', naam: 'Sentry', icon: ShieldCheck, aan: !!d.sentry_mode, veld: 'sentry_mode', actie: (aan) => [aan ? 'turn_off' : 'turn_on'] },
    { knop: 'knipper', naam: 'Lichten', icon: Lightbulb, aan: false, actie: () => ['press'] },
    { knop: 'claxon', naam: 'Claxon', icon: Bell, aan: false, zeker: true, actie: () => ['press'] },
  ];
  const er = new Set((ha ?? []).filter((e) => e.state !== 'unavailable').map((e) => e.id));
  const kan = (k: Doe) => (nep ? !!k.veld : er.has(ids[k.knop]));
  const druk = async (k: Doe) => {
    if (nep) return setProef((p) => ({ ...p, [k.veld!]: !p[k.veld!] }));
    if (k.zeker && vraag !== k.knop) return setVraag(k.knop);
    setVraag(null); setBezig(k.knop);
    const [service, extra] = k.actie(k.aan);
    try { await op(s.ha, 'call', { entity: ids[k.knop], service, data: extra }); setTimeout(() => { reload(); haLees(); }, 2500); }
    catch (e) { alertMsg((e as Error).message); } finally { setBezig(null); }
  };

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="row wrap" style={{ gap: 10 }}>
        <b style={{ fontSize: 17 }}>{d.display_name || 'Model Y'}</b>
        <span className={`chip ${laadt || d.state === 'driving' ? 'ok' : ''}`}>{STAAT[d.state] ?? d.state ?? 'Onbekend'}</span>
        {d.is_climate_on && <span className="chip ok"><Snowflake size={12} /> Klimaat aan</span>}
        {d.sentry_mode && <span className="chip ok"><ShieldCheck size={12} /> Sentry aan</span>}
        {nep && <span className="chip warn">Voorbeeldwaarden, nog geen gegevens van je auto</span>}
        <span style={{ flex: 1 }} />
        {(d.geofence || d.state === 'driving') && <span className="row muted" style={{ gap: 5, fontSize: 13 }}><MapPin size={14} />{d.geofence || 'Onderweg'}</span>}
        <Updated at={at} error={error} />
      </div>
      <div className="ta-toneel">
        {eigen ? <Model key={eigen.versie} laad={laad} stand={{ ...naarStand(d, s.kleur, s.wrap), url: modelUrl("auto", eigen.versie), draai: Number(s.draai) || 0 }} titel="Sleep om te draaien. Bij het bewegende model: tik op een deur of klep om die in beeld te openen" label="Je auto in 3D" anders={<Car size={120} strokeWidth={0.9} className="faint" style={{ position: "absolute", inset: 0, margin: "auto" }} />} /> : <Car size={120} strokeWidth={0.9} className="faint" style={{ position: "absolute", inset: 0, margin: "auto" }} />}
        <div className="bb-side" style={{ left: 10 }}>
          <Waarde icon={laadt ? BatteryCharging : Zap} tone={pct < 20 ? 'err' : 'ok'} waarde={`${pct}%`} naam="Accu" />
          <Waarde icon={Gauge} waarde={d.est_battery_range_km != null ? `${Math.round(d.est_battery_range_km)} km` : '–'} naam="Bereik" />
          {laadt ? <Waarde icon={Plug} tone="ok" waarde={d.charger_power != null ? `${d.charger_power} kW` : '–'} naam="Laadt met" /> : <Waarde icon={Plug} waarde={d.plugged_in ? 'Erin' : 'Eruit'} naam="Stekker" />}
        </div>
        <div className="bb-side" style={{ right: 10 }}>
          <Waarde icon={Thermometer} tone="warn" waarde={t(d.inside_temp)} naam="Binnen" />
          <Waarde icon={Thermometer} waarde={t(d.outside_temp)} naam="Buiten" />
          <Waarde icon={d.locked === false ? LockOpen : Lock} tone={d.locked === false ? 'warn' : 'ok'} waarde={d.locked == null ? '–' : d.locked ? 'Op slot' : 'Open'} naam="Slot" />
        </div>
      </div>
      <div className="ta-accu" role="img" aria-label={`Accu ${pct}%${d.charge_limit_soc ? `, laadlimiet ${d.charge_limit_soc}%` : ''}`}>
        <div className={`bar ${pct < 20 ? 'err' : ''}`}><i style={{ width: `${pct}%` }} /></div>
        {d.charge_limit_soc != null && <span style={{ left: `${d.charge_limit_soc}%` }} title={`Laadlimiet ${d.charge_limit_soc}%`} />}
      </div>
      <div className="ta-knoppen">
        {knoppen.map((k) => (
          <button key={k.knop} className={`btn ta-knop${k.aan ? ' primary' : ''}${vraag === k.knop ? ' danger' : ''}`} aria-pressed={k.veld ? k.aan : undefined} disabled={!kan(k) || bezig === k.knop} onClick={() => druk(k)}>
            <k.icon size={19} strokeWidth={1.8} /><span>{vraag === k.knop ? 'Zeker?' : k.naam}</span>
          </button>
        ))}
      </div>
      {nep ? <div className="faint" style={{ fontSize: 12.5 }}>De knoppen bewegen nu alleen het model. Zodra je auto in TeslaMate en Home Assistant staat, bedienen ze de echte auto.</div>
        : !s.ha ? <div className="faint" style={{ fontSize: 12.5 }}>Bedienen kan zodra je auto in Home Assistant staat. Kies daarna die koppeling in de instellingen van deze tegel.</div>
          : ha && !er.size ? <div className="faint" style={{ fontSize: 12.5 }}>Home Assistant kent “{s.naam || 'model_y'}” nog niet. Pas de naam aan in de instellingen van deze tegel.</div> : null}
    </div>
  );
}
