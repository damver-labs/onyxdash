import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { api, op, type Widget } from '../api.ts';
import { useApp } from '../app-context.tsx';
import { widgetDef, type SettingField } from '../registry.tsx';
import type { LinkItem } from '../widgets/links.tsx';
import { shortName, type Entity } from '../widgets/homeassistant.tsx';
import { ModelKiezer } from './ModelKiezer.tsx';
import { Field, ServiceIcon, Sheet, Switch, SwitchRow } from './controls.tsx';

type S = Record<string, any>;

export function WidgetSettings({ widget, onSave, onDelete, onClose }: {
  widget: Widget; onSave: (w: Widget) => void; onDelete: () => void; onClose: () => void;
}) {
  const def = widgetDef(widget.type)!;
  const [title, setTitle] = useState(widget.title ?? '');
  const [s, setS] = useState<S>({ ...def.defaults, ...widget.settings });
  const [confirmDel, setConfirmDel] = useState(false);
  const set = (k: string, v: unknown) => setS((p) => ({ ...p, [k]: v }));

  return (
    <Sheet
      title={`${def.label} instellen`}
      onClose={onClose}
      foot={
        <>
          {confirmDel
            ? <button className="btn danger" onClick={onDelete}>Ja, verwijderen</button>
            : <button className="btn danger" onClick={() => setConfirmDel(true)}><Trash2 size={15} /> Tegel verwijderen</button>}
          <span style={{ flex: 1 }} />
          <button className="btn" onClick={onClose}>Annuleren</button>
          <button className="btn primary" onClick={() => onSave({ ...widget, title: title.trim() || undefined, settings: s })}>Opslaan</button>
        </>
      }
    >
      <div className="stack">
        <Field label="Titel" help="Leeg laten voor de standaardnaam.">
          <input className="input" value={title} placeholder={def.label} maxLength={60} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        {def.contentWidth && (
          <SwitchRow label="Breedte automatisch" help="Zo breed als de inhoud nodig heeft; tegels schuiven dan vanzelf in elkaar."
            checked={s.autoWidth !== false} onChange={(v) => set('autoWidth', v)} />
        )}
        <SwitchRow label="Hoogte automatisch" help="De tegel wordt precies zo hoog als zijn inhoud en groeit mee. Uit: zelf de hoogte bepalen, met scrollen."
          checked={s.autoHeight ?? !def.fixedHeight} onChange={(v) => set('autoHeight', v)} />
        {def.fields.filter((f) => !def.show?.[f.key] || def.show[f.key](s)).map((f) => (
          <SettingInput key={f.key} field={f} s={s} set={set} widgetType={widget.type} />
        ))}
      </div>
    </Sheet>
  );
}

function SettingInput({ field: f, s, set, widgetType }: { field: SettingField; s: S; set: (k: string, v: unknown) => void; widgetType: string }) {
  const { integrations, openIntegrations } = useApp();
  switch (f.type) {
    case 'text':
      return <Field label={f.label} help={f.help}><input className="input" value={s[f.key] ?? ''} placeholder={f.placeholder} onChange={(e) => set(f.key, e.target.value)} /></Field>;
    case 'number':
      return (
        <Field label={f.label} help={f.help}>
          <input className="input" type="number" min={f.min} max={f.max} value={s[f.key] ?? ''}
            onChange={(e) => set(f.key, e.target.value === '' ? undefined : Number(e.target.value))}
            onBlur={() => s[f.key] != null && set(f.key, Math.min(f.max, Math.max(f.min, Number(s[f.key]))))} />
        </Field>
      );
    case 'checkbox':
      return <SwitchRow label={f.label} help={f.help} checked={s[f.key] ?? f.default ?? false} onChange={(v) => set(f.key, v)} />;
    case 'select':
      return (
        <Field label={f.label} help={f.help}>
          <select className="input" value={s[f.key] ?? f.options[0].value} onChange={(e) => set(f.key, e.target.value)}>
            {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </Field>
      );
    case 'integration': {
      const kinds = widgetType === 'bambu' ? [s.source === 'bambuddy' ? 'bambuddy' : 'bambulan'] : f.kinds;
      const opts = integrations.filter((i) => kinds.includes(i.type));
      return (
        <Field label={f.label} help={f.help}>
          <div className="row">
            <select className="input" value={opts.some((o) => o.id === s[f.key]) ? s[f.key] : ''} onChange={(e) => set(f.key, e.target.value || undefined)}>
              <option value="">{opts.length ? 'Kies…' : 'Nog geen koppeling'}</option>
              {opts.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
            <button type="button" className="btn small" onClick={() => openIntegrations(kinds[0])}><Plus size={14} /> Nieuw</button>
          </div>
        </Field>
      );
    }
    case 'integrations': {
      const opts = integrations.filter((i) => f.kinds.includes(i.type));
      const chosen: string[] = s[f.key] ?? [];
      return (
        <div className="stack" style={{ gap: 8 }}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <span style={{ fontSize: 13, fontWeight: 600 }} className="muted">{f.label}</span>
            <button type="button" className="btn small" onClick={() => openIntegrations(f.kinds[0])}><Plus size={14} /> Nieuw</button>
          </div>
          {!opts.length && <div className="faint" style={{ fontSize: 13 }}>Nog geen koppelingen. Voeg er een toe met Nieuw.</div>}
          {opts.map((o) => (
            <SwitchRow key={o.id} label={o.name} checked={chosen.includes(o.id)}
              onChange={(v) => set(f.key, v ? [...chosen, o.id] : chosen.filter((x) => x !== o.id))} />
          ))}
        </div>
      );
    }
    case 'model':
      return <ModelKiezer soort={f.soort} label={f.label} help={f.help} />;
    case 'links':
      return <LinksEditor items={s.items ?? []} onChange={(v) => set('items', v)} />;
    case 'entities':
      return <EntityPicker integration={s.integration} chosen={s.entities ?? []} onChange={(v) => set('entities', v)} names={s.names ?? {}} onNames={(v) => set('names', v)} />;
    case 'location':
      return <LocationPicker place={s.place} onPick={(p) => { set('place', p.name); set('lat', p.lat); set('lon', p.lon); }} />;
    case 'printer':
      return <PrinterPicker integration={s.integration} value={s.printer} onChange={(v) => set('printer', v)} />;
  }
}

function LinksEditor({ items, onChange }: { items: LinkItem[]; onChange: (v: LinkItem[]) => void }) {
  const [open, setOpen] = useState<number | null>(null);
  const put = (i: number, patch: Partial<LinkItem>) => onChange(items.map((it, j) => (j === i ? { ...it, ...patch } : it)));
  const move = (i: number, d: number) => {
    const n = [...items];
    [n[i], n[i + d]] = [n[i + d], n[i]];
    onChange(n);
    setOpen(open === i ? i + d : open);
  };
  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="section-t" style={{ margin: 0 }}>Links</div>
      {items.map((it, i) => (
        <div key={i} className="card" style={{ padding: 10 }}>
          <div className="row" style={{ gap: 10 }}>
            <ServiceIcon icon={it.icon} size={26} />
            <button type="button" style={{ flex: 1, textAlign: 'left', background: 'none', border: 0, padding: 0, fontWeight: 600 }} onClick={() => setOpen(open === i ? null : i)}>
              {it.name || 'Nieuwe link'}
            </button>
            <button type="button" className="icon-btn sm" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Omhoog"><ArrowUp size={14} /></button>
            <button type="button" className="icon-btn sm" disabled={i === items.length - 1} onClick={() => move(i, 1)} aria-label="Omlaag"><ArrowDown size={14} /></button>
            <button type="button" className="icon-btn sm" onClick={() => onChange(items.filter((_, j) => j !== i))} aria-label="Verwijderen"><Trash2 size={14} /></button>
          </div>
          {open === i && (
            <div className="stack" style={{ gap: 10, marginTop: 12 }}>
              <Field label="Naam"><input className="input" value={it.name} onChange={(e) => put(i, { name: e.target.value })} /></Field>
              <Field label="Adres"><input className="input" value={it.href} placeholder="https://…" onChange={(e) => put(i, { href: e.target.value })} /></Field>
              <Field label="Omschrijving"><input className="input" value={it.description ?? ''} onChange={(e) => put(i, { description: e.target.value })} /></Field>
              <Field label="Icoon" help="Een naam van dashboardicons.com (bijvoorbeeld plex of proxmox) of een eigen adres naar een plaatje.">
                <input className="input" value={it.icon ?? ''} placeholder="plex" onChange={(e) => put(i, { icon: e.target.value })} />
              </Field>
              <SwitchRow label="Online-controle" help="Laat met een bolletje zien of de dienst bereikbaar is." checked={!!it.check} onChange={(v) => put(i, { check: v })} />
              {it.check && (
                <Field label="Controleren op ander adres (mag leeg)" help="Handig als de link via internet gaat maar je de dienst lokaal wilt controleren.">
                  <input className="input" value={it.ping ?? ''} placeholder={it.href} onChange={(e) => put(i, { ping: e.target.value })} />
                </Field>
              )}
            </div>
          )}
        </div>
      ))}
      <button type="button" className="btn" onClick={() => { onChange([...items, { name: '', href: 'https://', check: true }]); setOpen(items.length); }}>
        <Plus size={15} /> Link toevoegen
      </button>
    </div>
  );
}

function EntityPicker({ integration, chosen, onChange, names, onNames }: { integration?: string; chosen: string[]; onChange: (v: string[]) => void; names: Record<string, string>; onNames: (v: Record<string, string>) => void }) {
  const [all, setAll] = useState<Entity[] | null>(null);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  const [area, setArea] = useState('');
  useEffect(() => {
    setAll(null);
    setErr('');
    if (integration) op<Entity[]>(integration, 'entities').then(setAll, (e) => setErr(e.message));
  }, [integration]);
  const areas = useMemo(() => [...new Set((all ?? []).map((e) => e.area).filter(Boolean))].sort(), [all]);
  if (!integration) return <div className="faint" style={{ fontSize: 13 }}>Kies eerst een koppeling.</div>;
  if (err) return <div className="errbox">{err}</div>;
  if (!all) return <div className="faint" style={{ fontSize: 13 }}>Apparaten ophalen…</div>;
  const ql = q.toLowerCase();
  const list = all.filter((e) => (!area || e.area === area) && (!ql || e.name.toLowerCase().includes(ql) || e.id.includes(ql)));
  const byId = new Map(all.map((e) => [e.id, e]));
  const toggle = (id: string) => onChange(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]);
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="section-t" style={{ margin: 0 }}>Gekozen apparaten ({chosen.length})</div>
      {chosen.length > 0 && <div className="faint" style={{ fontSize: 12, marginTop: -4 }}>Tik op een naam om hem in deze tegel anders te noemen. Leeg: de naam uit Home Assistant.</div>}
      {chosen.map((id, i) => (
        <div key={id} className="row" style={{ gap: 8, fontSize: 13.5 }}>
          <input className="input" style={{ flex: 1, minWidth: 0, padding: '6px 10px' }} value={names[id] ?? ''} maxLength={40}
            placeholder={byId.get(id) ? shortName(byId.get(id)!) : id} aria-label={`Naam voor ${byId.get(id)?.name ?? id}`}
            onChange={(e) => { const n = { ...names }; if (e.target.value.trim()) n[id] = e.target.value; else delete n[id]; onNames(n); }} />
          <button type="button" className="icon-btn sm" disabled={i === 0} aria-label="Omhoog" onClick={() => { const n = [...chosen]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; onChange(n); }}><ArrowUp size={14} /></button>
          <button type="button" className="icon-btn sm" aria-label="Verwijderen" onClick={() => { toggle(id); if (names[id]) { const n = { ...names }; delete n[id]; onNames(n); } }}><Trash2 size={14} /></button>
        </div>
      ))}
      <div className="section-t" style={{ marginBottom: 0 }}>Toevoegen</div>
      <div className="row">
        <select className="input" value={area} onChange={(e) => setArea(e.target.value)} aria-label="Ruimte" style={{ maxWidth: 170 }}>
          <option value="">Alle ruimtes</option>
          {areas.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Zoeken…" aria-label="Apparaat zoeken" />
      </div>
      {area && (
        <button type="button" className="btn small" style={{ justifySelf: 'start' }}
          onClick={() => onChange([...chosen, ...list.filter((e) => !chosen.includes(e.id) && e.domain !== 'sensor' && e.domain !== 'binary_sensor').map((e) => e.id)])}>
          Alle bedienbare apparaten uit {area} toevoegen
        </button>
      )}
      <div className="list" style={{ gap: 4, maxHeight: 320, overflow: 'auto' }}>
        {list.slice(0, 200).map((e) => (
          <div key={e.id} className="row" style={{ gap: 10, fontSize: 13.5 }}>
            <Switch checked={chosen.includes(e.id)} onChange={() => toggle(e.id)} label={e.name} />
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.name}</span>
              <span className="faint" style={{ fontSize: 11.5 }}>{e.area || 'geen ruimte'} · {e.domain}</span>
            </span>
          </div>
        ))}
        {!list.length && <div className="faint" style={{ fontSize: 13 }}>Niets gevonden.</div>}
      </div>
    </div>
  );
}

export function LocationPicker({ place, onPick }: { place?: string; onPick: (p: { name: string; lat: number; lon: number }) => void }) {
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<{ name: string; region: string; lat: number; lon: number }[]>([]);
  useEffect(() => {
    if (q.trim().length < 2) { setHits([]); return; }
    const t = setTimeout(() => api(`/geocode?q=${encodeURIComponent(q)}`).then(setHits, () => setHits([])), 300);
    return () => clearTimeout(t);
  }, [q]);
  return (
    <Field label={`Plaats${place ? `: nu ${place}` : ''}`}>
      <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Zoek een plaats…" />
      {hits.length > 0 && (
        <div className="list" style={{ gap: 4 }}>
          {hits.map((h) => (
            <button key={`${h.lat},${h.lon}`} type="button" className="card" style={{ textAlign: 'left', padding: '8px 10px' }} onClick={() => { onPick(h); setQ(''); setHits([]); }}>
              <b style={{ fontSize: 13.5 }}>{h.name}</b> <span className="faint" style={{ fontSize: 12 }}>{h.region}</span>
            </button>
          ))}
        </div>
      )}
    </Field>
  );
}

function PrinterPicker({ integration, value, onChange }: { integration?: string; value?: number; onChange: (v: number) => void }) {
  const [list, setList] = useState<{ id: number; name: string }[] | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    setList(null);
    setErr('');
    if (integration) op(integration, 'printers').then((l) => { setList(l); if (l.length === 1 && value == null) onChange(l[0].id); }, (e) => setErr(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [integration]);
  if (!integration) return null;
  if (err) return <div className="errbox">{err}</div>;
  return (
    <Field label="Printer">
      <select className="input" value={value ?? ''} onChange={(e) => onChange(Number(e.target.value))}>
        <option value="" disabled>{list ? 'Kies…' : 'Ophalen…'}</option>
        {list?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
    </Field>
  );
}
