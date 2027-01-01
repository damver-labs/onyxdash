// Inloggen met je telefoon: het scherm (QrInlog) en de telefoon die goedkeurt (Goedkeuren).
import { useEffect, useState } from 'react';
import { renderSVG } from 'uqr';
import { api } from '../api.ts';

export const telefoonId = () => /^#telefoon=([\w-]{10,40})$/.exec(location.hash)?.[1];

export function QrInlog({ klaar }: { klaar: () => void }) {
  const [q, setQ] = useState<{ id: string; code: string } | null>(null);
  const [stil, setStil] = useState('');
  const [beurt, setBeurt] = useState(0);
  useEffect(() => {
    let weg = false;
    const slaap = (ms: number) => new Promise((r) => setTimeout(r, ms));
    void (async () => {
      setStil('');
      for (let n = 0; n < 6 && !weg; n++) {
        let v: { id: string; geheim: string; code: string };
        try { v = await api('/auth/qr', { body: {} }); } catch (e) { if (!weg) setStil((e as Error).message); return; }
        if (weg) return;
        setQ(v);
        for (const tot = Date.now() + 170_000; Date.now() < tot && !weg;) {
          await slaap(2000);
          if (weg) return;
          const r = await api<{ staat: string }>('/auth/qr/wacht', { body: { id: v.id, geheim: v.geheim } }).catch(() => null);
          if (r?.staat === 'goed') { klaar(); return; }
          if (r?.staat === 'weg') break;
        }
      }
      if (!weg) setStil('Deze QR-code is verlopen.');
    })();
    return () => { weg = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beurt]);
  return (
    <section className="glass qrinlog" aria-label="Inloggen met je telefoon">
      <h2>Met je telefoon</h2>
      {stil ? <><p className="muted">{stil}</p><button type="button" className="btn" onClick={() => setBeurt(beurt + 1)}>Nieuwe code maken</button></>
        : q && <>
          <div className="qr" role="img" aria-label="QR-code om in te loggen" dangerouslySetInnerHTML={{ __html: renderSVG(`${location.origin}/#telefoon=${q.id}`, { border: 2 }) }} />
          <strong className="getal">{q.code}</strong>
          <p className="muted">Scan met de camera van je telefoon en controleer het getal.</p>
        </>}
    </section>
  );
}

export function Goedkeuren({ id, klaar }: { id: string; klaar: () => void }) {
  const [code, setCode] = useState('');
  const [uit, setUit] = useState('');
  const vraag = async (goed: boolean) => {
    try { const r = await api<{ code: string }>('/qr/kijk', { body: { id, goed } }); setCode(r.code); if (goed) setUit('Gelukt. Kijk op het scherm.'); } catch (e) { setUit((e as Error).message); }
  };
  useEffect(() => { void vraag(false); }, []);
  return (
    <>
      <h1>{uit || 'Dit scherm inloggen?'}</h1>
      {!uit && code && <>
        <p className="muted" style={{ margin: 0 }}>Doe dit alleen als hetzelfde getal op het scherm voor je staat.</p>
        <strong className="getal">{code}</strong>
        <button type="button" className="btn primary" onClick={() => void vraag(true)}>Ja, inloggen</button>
        <button type="button" className="btn" onClick={() => setUit('Niet ingelogd.')}>Nee</button>
      </>}
      {uit && <button type="button" className="btn" onClick={klaar}>Naar het dashboard</button>}
    </>
  );
}
