import { useEffect, useRef, useState, type ReactNode } from 'react';

export type Drie<S> = { zet: (s: S) => void; toets?: () => void; weg: () => void };

// Zet een 3D-model in de tegel. Tot het geladen is, of als dat niet lukt (geen WebGL), staat `anders` er.
export function Model<S>({ laad, stand, label, titel, anders }: { laad: () => Promise<(vak: HTMLElement, s: S) => Promise<Drie<S>>>; stand: S; label: string; titel?: string; anders?: ReactNode }) {
  const vak = useRef<HTMLDivElement>(null);
  const model = useRef<Drie<S> | null>(null);
  const nu = useRef(stand);
  nu.current = stand;
  const [klaar, setKlaar] = useState(false);
  useEffect(() => {
    let leeft = true;
    laad().then((maak) => (leeft && vak.current ? maak(vak.current, nu.current) : null)).then((p) => {
      if (!p) return;
      if (!leeft) return p.weg();
      model.current = p;
      p.zet(nu.current);
      setKlaar(true);
    }).catch((e) => console.warn('3D-model niet geladen', e));
    return () => { leeft = false; model.current?.weg(); model.current = null; setKlaar(false); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const sleutel = JSON.stringify(stand);
  useEffect(() => { model.current?.zet(nu.current); }, [sleutel]);
  return (
    <>
      {!klaar && anders}
      <div ref={vak} className="bb-3d" role="button" tabIndex={0} title={titel} aria-label={label}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); model.current?.toets?.(); } }} />
    </>
  );
}
