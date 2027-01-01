// De kop bovenaan een pagina: groot de tijd met het weer (of de stand, of de paginanaam) en daarnaast kleine pillen.
// Alles is in de bewerkstand te kiezen en hoort bij de pagina (page.kop).
import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Server, SlidersHorizontal, Trash2 } from 'lucide-react';
import { api, fmtDuration, op, uid, usePoll, type Kop as KopSoort, type Page, type Pil } from '../api.ts';
import { useApp } from '../app-context.tsx';
import { chipLook, chipValue, weatherInfo } from '../widgets/basic.tsx';
import type { Entity } from '../widgets/homeassistant.tsx';
import { Field, Sheet, SwitchRow } from './controls.tsx';
import { LocationPicker } from './WidgetSettings.tsx';

export type Wacht = { key: string; name: string; where: string; since: number; up: boolean | null; planned?: string | null; confirmed: boolean };
type Plek = { place?: string; lat?: number; lon?: number };
type Overzicht = { nodes: { status: string; uptime?: number }[]; guests: { status: string }[] };

type Kant = 'links' | 'midden' | 'rechts';
const KANTEN: Kant[] = ['links', 'midden', 'rechts'];
const kantVan = (p: Pil): Kant => p.kant ?? 'rechts';

// Zonder eigen keuze blijft de kop zoals hij was.
export const kopVan = (page: Page, eerste: boolean): KopSoort => page.kop ?? { titel: eerste ? 'stand' : 'naam', pillen: [{ id: 'online', soort: 'online' }] };

export function Kop({ page, eerste, wacht, plek, editing, onEdit }: { page: Page; eerste: boolean; wacht: Wacht[] | null; plek: Plek; editing: boolean; onEdit: () => void }) {
  const kop = kopVan(page, eerste);
  const uit = (wacht ?? []).filter((d) => d.confirmed);
  useEffect(() => { document.title = `${page.name} · Dashboard`; }, [page.name]);
  const stand = !wacht ? 'Welkom terug' : !uit.length ? 'Alles draait' : uit.length === 1 ? `${uit[0].name} is offline` : `${uit.length} diensten offline`;
  const rij = (kant: Kant) => kop.pillen.filter((p) => kantVan(p) === kant).map((p) => <PilView key={p.id} p={p} wacht={wacht} />);
  const midden = rij('midden');
  return (
    <div className={`kop${editing ? ' editing' : ''}${midden.length ? ' drie' : ''}`}>
      <div className="kop-links">
      {kop.titel === 'klok' ? <KlokWeer plek={kop.lat != null ? kop : plek} weer={kop.weer !== false} /> : <h1>{kop.titel === 'stand' ? stand : page.name}</h1>}
        {rij('links')}
      </div>
      {midden.length > 0 && <div className="pillen">{midden}</div>}
      <div className="pillen rechts">
        {rij('rechts')}
        {editing && <button className="btn" onClick={onEdit}><SlidersHorizontal size={15} /> Bovenbalk aanpassen</button>}
      </div>
    </div>
  );
}

function KlokWeer({ plek, weer }: { plek: Plek; weer: boolean }) {
  const [nu, zet] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => zet(new Date()), 5_000); return () => clearInterval(t); }, []);
  const { data } = usePoll(weer && plek.lat != null && plek.lon != null ? () => api(`/weather?lat=${plek.lat}&lon=${plek.lon}`) : null, 600, [weer, plek.lat, plek.lon]);
  const w = data && weatherInfo(data.current.weather_code, data.current.is_day === 1);
  return (
    <h1 className="kop-klok num">
      <time>{nu.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' })}</time>
      {w && <span title={plek.place}><w.Icon size={30} strokeWidth={1.6} aria-hidden="true" /><b>{Math.round(data.current.temperature_2m)}°</b> {w.text}</span>}
    </h1>
  );
}

function PilView({ p, wacht }: { p: Pil; wacht: Wacht[] | null }) {
  if (p.soort === 'server') return <ServerPil p={p} />;
  if (p.soort === 'ha') return <HaPil p={p} />;
  if (!wacht) return null;
  return <span className="pil num"><i className={`dot ${wacht.some((d) => d.confirmed) ? 'err' : 'ok'}`} />{wacht.filter((d) => d.up).length} van {wacht.length} online</span>;
}

function ServerPil({ p }: { p: Pil }) {
  const { integrations } = useApp();
  const { data, error } = usePoll<Overzicht>(p.integration ? () => op(p.integration!, 'overview') : null, 30, [p.integration]);
  const naam = p.naam || integrations.find((i) => i.id === p.integration)?.name || 'Server';
  const node = data?.nodes.find((n) => n.status === 'online');
  const uit = !!error || (!!data && !node);
  return (
    <span className="pil num" title={node ? `${naam}: ${data!.guests.filter((g) => g.status === 'running').length} van ${data!.guests.length} actief` : naam}>
      {uit ? <i className="dot err" /> : <Server size={15} />}<b>{naam}</b>
      {uit ? 'offline' : !node ? '…' : <>{data!.guests.filter((g) => g.status === 'running').length} actief <i className="op">{fmtDuration(node.uptime ?? 0)}</i></>}
    </span>
  );
}

function HaPil({ p }: { p: Pil }) {
  const { data } = usePoll<Entity[]>(p.integration && p.entity ? () => op(p.integration!, 'states', { ids: [p.entity] }) : null, 30, [p.integration, p.entity]);
  const e = data?.find((x) => x.id === p.entity);
  if (!e) return null;
  const { Icon, color } = chipLook(e);
  return <span className="pil num" title={p.naam || e.name}><Icon size={15} style={{ color }} />{p.naam && <b>{p.naam}</b>}{chipValue(e)}</span>;
}

/* ---------- instellen ---------- */

export function KopPanel({ kop, plek, onChange, onClose }: { kop: KopSoort; plek: Plek; onChange: (k: KopSoort) => void; onClose: () => void }) {
  const { integrations } = useApp();
  const zet = (d: Partial<KopSoort>) => onChange({ ...kop, ...d });
  const zetPil = (id: string, d: Partial<Pil>) => zet({ pillen: kop.pillen.map((p) => (p.id === id ? { ...p, ...d } : p)) });
  const erbij = (p: Omit<Pil, 'id'>) => zet({ pillen: [...kop.pillen, { id: uid(), ...p }] });
  // De lijst staat op volgorde van de balk; schuiven wisselt met de buurman aan dezelfde kant.
  const lijst = KANTEN.flatMap((k) => kop.pillen.filter((p) => kantVan(p) === k));
  const buur = (i: number, d: number) => !!lijst[i + d] && kantVan(lijst[i + d]) === kantVan(lijst[i]);
  const schuif = (i: number, d: number) => { const n = [...lijst]; [n[i], n[i + d]] = [n[i + d], n[i]]; zet({ pillen: n }); };
  const servers = integrations.filter((i) => i.type === 'proxmox'), ha = integrations.filter((i) => i.type === 'homeassistant');
  const vol = kop.pillen.length >= 12;
  const naamVan = (p: Pil) => (p.soort === 'online' ? 'Aantal online' : p.soort === 'server' ? integrations.find((i) => i.id === p.integration)?.name ?? 'Server' : p.entity ?? '');
  return (
    <Sheet title="Bovenbalk aanpassen" onClose={onClose} foot={<><span style={{ flex: 1 }} /><button className="btn primary" onClick={onClose}>Klaar</button></>}>
      <div className="stack">
        <Field label="Groot in beeld">
          <select className="input" value={kop.titel} onChange={(e) => zet({ titel: e.target.value as KopSoort['titel'] })}>
            <option value="klok">Tijd en weer</option>
            <option value="stand">Hoe alles ervoor staat</option>
            <option value="naam">Naam van de pagina</option>
          </select>
        </Field>
        {kop.titel === 'klok' && <SwitchRow label="Weer naast de tijd" checked={kop.weer !== false} onChange={(weer) => zet({ weer })} />}
        {kop.titel === 'klok' && kop.weer !== false && <LocationPicker place={kop.place ?? plek.place} onPick={(p) => zet({ place: p.name, lat: p.lat, lon: p.lon })} />}

        <div className="section-t" style={{ marginBottom: 0 }}>Pillen ({kop.pillen.length})</div>
        {lijst.map((p, i) => (
          <div key={p.id} className="row" style={{ gap: 8, fontSize: 13.5 }}>
            {p.soort === 'online'
              ? <span style={{ flex: 1 }}>{naamVan(p)}</span>
              : <input className="input" style={{ flex: 1, minWidth: 0, padding: '6px 10px' }} value={p.naam ?? ''} maxLength={40} placeholder={naamVan(p)} aria-label={`Naam voor ${naamVan(p)}`} onChange={(e) => zetPil(p.id, { naam: e.target.value })} />}
            <select className="input" style={{ width: 'auto', padding: '6px 8px' }} value={kantVan(p)} aria-label={`Plek van ${p.naam || naamVan(p)}`} onChange={(e) => zetPil(p.id, { kant: e.target.value as Kant })}>
              <option value="links">Links</option>
              <option value="midden">Midden</option>
              <option value="rechts">Rechts</option>
            </select>
            <button type="button" className="icon-btn sm" disabled={!buur(i, -1)} aria-label={`${naamVan(p)} naar voren`} onClick={() => schuif(i, -1)}><ArrowUp size={14} /></button>
            <button type="button" className="icon-btn sm" disabled={!buur(i, 1)} aria-label={`${naamVan(p)} naar achteren`} onClick={() => schuif(i, 1)}><ArrowDown size={14} /></button>
            <button type="button" className="icon-btn sm" aria-label={`${naamVan(p)} weghalen`} onClick={() => zet({ pillen: kop.pillen.filter((x) => x.id !== p.id) })}><Trash2 size={14} /></button>
          </div>
        ))}

        <div className="section-t" style={{ marginBottom: 0 }}>Pil toevoegen</div>
        {vol ? <div className="faint" style={{ fontSize: 13 }}>Er passen er 12 in de balk. Haal er eerst een weg.</div> : <>
          <div className="row wrap" style={{ gap: 8 }}>
            {!kop.pillen.some((p) => p.soort === 'online') && <button type="button" className="btn small" onClick={() => erbij({ soort: 'online' })}><Plus size={14} /> Aantal online</button>}
            {servers.filter((s) => !kop.pillen.some((p) => p.soort === 'server' && p.integration === s.id)).map((s) => <button key={s.id} type="button" className="btn small" onClick={() => erbij({ soort: 'server', integration: s.id })}><Plus size={14} /> {s.name}</button>)}
          </div>
          {ha.map((h) => <HaKiezer key={h.id} id={h.id} naam={h.name} al={kop.pillen} onKies={(entity, naam) => erbij({ soort: 'ha', integration: h.id, entity, naam })} />)}
        </>}
      </div>
    </Sheet>
  );
}

function HaKiezer({ id, naam, al, onKies }: { id: string; naam: string; al: Pil[]; onKies: (entity: string, naam: string) => void }) {
  const [q, setQ] = useState('');
  const [alles, setAlles] = useState<Entity[] | null>(null);
  const [fout, setFout] = useState('');
  useEffect(() => { op<Entity[]>(id, 'entities').then(setAlles, (e) => setFout(e.message)); }, [id]);
  const zoek = q.trim().toLowerCase();
  // Zonder zoekwoord eerst de temperaturen: dat is waar je hem meestal voor gebruikt.
  const lijst = (alles ?? []).filter((e) => !al.some((p) => p.entity === e.id) && (zoek ? `${e.name} ${e.area ?? ''} ${e.id}`.toLowerCase().includes(zoek) : e.attrs?.device_class === 'temperature' || e.unit === '°C'));
  return (
    <Field label={`Uit ${naam}`} help={zoek ? undefined : 'Je ziet nu de temperaturen. Zoek voor al het andere, zoals vocht, stroom of wie er thuis is.'}>
      <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Zoeken…" />
      {fout ? <div className="errbox">{fout}</div> : !alles ? <span className="help">Ophalen…</span> : (
        <div className="list" style={{ gap: 4, maxHeight: 300, overflow: 'auto' }}>
          {lijst.slice(0, 60).map((e) => (
            <button key={e.id} type="button" className="card" style={{ textAlign: 'left', padding: '8px 10px' }} onClick={() => onKies(e.id, (e.area || e.name).slice(0, 40))}>
              <b style={{ fontSize: 13.5 }}>{e.name}</b> <span className="faint" style={{ fontSize: 12 }}>{[e.area, e.state && chipValue(e)].filter(Boolean).join(' · ')}</span>
            </button>
          ))}
          {!lijst.length && <span className="help">Niets gevonden.</span>}
        </div>
      )}
    </Field>
  );
}
