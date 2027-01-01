// De auto in het groot: 3D-model, live gegevens eromheen en knoppen eronder.
import { useEffect, useState } from 'react';
import { BatteryCharging, Bell, Car, Lightbulb, Lock, Plug, ShieldCheck, Snowflake, Wind, type LucideIcon } from 'lucide-react';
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

  // Bewust geen knoppen om iets te openen; de server weigert dat ook (server/auto.ts).
  const knoppen: Doe[] = [
    ...(d.locked === false ? [{ knop: 'slot', naam: 'Op slot', icon: Lock, aan: false, veld: 'locked', actie: () => ['lock'] } as Doe] : []),
    { knop: 'klimaat', naam: 'Klimaat', icon: Snowflake, aan: !!d.is_climate_on, veld: 'is_climate_on', actie: (aan) => ['set_hvac_mode', { hvac_mode: aan ? 'off' : 'heat_cool' }] },
    ...(d.windows_open ? [{ knop: 'ramen', naam: 'Ramen dicht', icon: Wind, aan: false, veld: 'windows_open', actie: () => ['close_cover'] } as Doe] : []),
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

  const open = [d.doors_open && 'deur', d.windows_open && 'raam', d.frunk_open && 'frunk', d.trunk_open && 'kofferbak', d.charge_port_door_open && !laadt && !d.plugged_in && 'laadklep'].filter(Boolean) as string[];
  // Titel kort houden: bij meer dan één ding alleen het aantal, de namen staan in de regel eronder.
  const staat = open.length > 1 ? `${open.length} dingen open` : open.length ? `${open[0]} open` : 'alles dicht';
  const lijst = open.length > 1 || (open.length && (laadt || d.state === 'driving')) ? `Open: ${open.join(', ')}.` : '';
  const kop = laadt ? ['Aan het laden', d.charger_power != null ? `met ${d.charger_power} kW` : '']
    : d.state === 'driving' ? ['Onderweg', d.geofence ? `bij ${d.geofence}` : '']
    : d.locked === false ? ['Niet op slot,', staat]
    : d.locked === true ? ['Op slot,', staat]
    : ['Slot onbekend,', staat];
  const temp = [d.outside_temp != null && `buiten is het ${t(d.outside_temp)}`, d.inside_temp != null && `binnen ${t(d.inside_temp)}`].filter(Boolean).join(', ');
  const sub = [lijst, d.geofence && d.state !== 'driving' ? `Staat bij ${d.geofence}.` : '', temp && `${temp[0].toUpperCase()}${temp.slice(1)}.`].filter(Boolean).join(' ');

  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="ta-toneel">
        <div className="ta-wagen">
          {eigen ? <Model key={eigen.versie} laad={laad} stand={{ ...naarStand(d, s.kleur, s.wrap, s.kenteken), url: modelUrl("auto", eigen.versie), draai: Number(s.draai) || 0 }} titel="Sleep om te draaien. Bij het bewegende model: tik op een deur of klep om die in beeld te openen" label="Je auto in 3D" anders={<Car size={120} strokeWidth={0.9} className="faint" style={{ position: "absolute", inset: 0, margin: "auto" }} />} /> : <Car size={120} strokeWidth={0.9} className="faint" style={{ position: "absolute", inset: 0, margin: "auto" }} />}
        </div>
        <div className="ta-kop">
          <div className="row wrap" style={{ gap: 8 }}>
            <b>{d.display_name || 'Model Y'}</b>
            <span className={`chip ${laadt || d.state === 'driving' ? 'ok' : ''}`}>{STAAT[d.state] ?? d.state ?? 'Onbekend'}</span>
            {d.is_climate_on && <span className="chip ok"><Snowflake size={12} /> Klimaat aan</span>}
            {d.sentry_mode && <span className="chip ok"><ShieldCheck size={12} /> Sentry aan</span>}
            {nep && <span className="chip warn">Voorbeeldwaarden</span>}
          </div>
          <h2>{kop[0]}<br />{kop[1]}</h2>
          {sub && <p>{sub}</p>}
          <Updated at={at} error={error} />
        </div>
        <div className="ta-onder">
          <div className="ta-stroom">
            <div className="ta-groot">
              <b className="num">{pct}<small>%</small></b>
              <span>{laadt ? <><BatteryCharging size={13} /> laadt</> : d.plugged_in ? <><Plug size={13} /> stekker erin</> : 'goed voor'}<br /><b>{d.est_battery_range_km != null ? `${Math.round(d.est_battery_range_km)} km` : '–'}</b></span>
            </div>
            <div className={`ta-blokken${pct < 20 ? ' laag' : ''}`} role="img" aria-label={`Accu ${pct}%${d.charge_limit_soc ? `, laadlimiet ${d.charge_limit_soc}%` : ''}`}>
              {Array.from({ length: 10 }, (_, i) => <i key={i}><u style={{ width: `${Math.max(0, Math.min(1, (pct - i * 10) / 10)) * 100}%` }} /></i>)}
              {d.charge_limit_soc != null && <em style={{ left: `${d.charge_limit_soc}%` }} title={`Laadlimiet ${d.charge_limit_soc}%`} />}
            </div>
          </div>
          <div className="ta-knoppen">
            {knoppen.map((k) => (
              <button key={k.knop} className={`btn ta-knop${k.aan ? ' primary' : ''}${vraag === k.knop ? ' danger' : ''}`} aria-pressed={k.veld ? k.aan : undefined} disabled={!kan(k) || bezig === k.knop} onClick={() => druk(k)}>
                <k.icon size={16} strokeWidth={1.8} /><span>{vraag === k.knop ? 'Zeker?' : k.naam}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
      {widget.w < 12 ? null : nep ? <div className="faint" style={{ fontSize: 12.5 }}>De knoppen bewegen nu alleen het model. Zodra je auto in TeslaMate en Home Assistant staat, bedienen ze de echte auto.</div>
        : !s.ha ? <div className="faint" style={{ fontSize: 12.5 }}>Bedienen kan zodra je auto in Home Assistant staat. Kies daarna die koppeling in de instellingen van deze tegel.</div>
          : ha && !er.size ? <div className="faint" style={{ fontSize: 12.5 }}>Home Assistant kent “{s.naam || 'model_y'}” nog niet. Pas de naam aan in de instellingen van deze tegel.</div> : null}
    </div>
  );
}
