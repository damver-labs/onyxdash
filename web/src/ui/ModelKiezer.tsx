import { useRef, useState } from 'react';
import { Trash2, Upload } from 'lucide-react';
import { api } from '../api.ts';
import { modelGewijzigd, useEigen, type Soort } from '../widgets/drie/EigenModel.tsx';
import { Field } from './controls.tsx';

export function ModelKiezer({ soort, label, help }: { soort: Soort; label: string; help?: string }) {
  const info = useEigen(soort), vak = useRef<HTMLInputElement>(null);
  const [bezig, setBezig] = useState(false), [fout, setFout] = useState('');
  const doe = async (werk: () => Promise<unknown>) => {
    setBezig(true); setFout('');
    try { await werk(); modelGewijzigd(); } catch (e) { setFout((e as Error).message); } finally { setBezig(false); }
  };
  const stuur = (f: File) => doe(async () => {
    if (!/\.glb$/i.test(f.name)) throw new Error('Kies een bestand dat eindigt op .glb');
    const r = await fetch(`/api/modellen/${soort}`, { method: 'PUT', headers: { 'content-type': 'model/gltf-binary' }, body: f, credentials: 'same-origin' });
    if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? 'Uploaden is niet gelukt');
  });
  return (
    <Field label={label} help={help}>
      <div className="row wrap" style={{ gap: 8 }}>
        <input ref={vak} type="file" accept=".glb" hidden aria-label={label} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void stuur(f); }} />
        <button type="button" className="btn" disabled={bezig} onClick={() => vak.current?.click()}><Upload size={15} /> {bezig ? 'Bezig…' : info ? 'Ander model kiezen' : 'Model kiezen (.glb)'}</button>
        {info && <button type="button" className="btn" disabled={bezig} onClick={() => doe(() => api(`/modellen/${soort}`, { method: 'DELETE' }))}><Trash2 size={15} /> Weghalen</button>}
        <span className="muted" style={{ fontSize: 13 }} role="status">{info ? `Eigen model, ${(info.grootte / 1e6).toFixed(1).replace('.', ',')} MB` : 'Nog geen eigen model'}</span>
      </div>
      {fout && <div role="alert" style={{ color: 'var(--err)', fontSize: 13, marginTop: 6 }}>{fout}</div>}
    </Field>
  );
}
