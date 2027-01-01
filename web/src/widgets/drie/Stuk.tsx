// Kleine 3D-kaart voor op Home: links de stand in woorden, rechts het model. Twee onder elkaar zijn samen zo hoog als de autotegel.
import type { ReactNode } from 'react';
import { Updated } from '../../ui/controls.tsx';

type Props = { naam: string; chip: string; toon?: string; kop: ReactNode; uitleg: ReactNode; pct?: number | null; pctNaam?: string; at: number | null; error: string | null; children: ReactNode };

export function Stuk({ naam, chip, toon = '', kop, uitleg, pct, pctNaam, at, error, children }: Props) {
  return (
    <section className="stuk" aria-label={naam}>
      <div className="stuk-beeld">{children}</div>
      <div className="stuk-tekst">
        <div className="row wrap" style={{ gap: 8 }}><b>{naam}</b><span className={`chip ${toon}`}><span className={`dot ${toon}`} /> {chip}</span></div>
        <h2>{kop}</h2>
        <p>{uitleg}</p>
        {pct != null && (
          <div className="ta-blokken" role="progressbar" aria-label={pctNaam} aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
            {Array.from({ length: 10 }, (_, i) => <i key={i}><u style={{ width: `${Math.max(0, Math.min(1, (pct - i * 10) / 10)) * 100}%` }} /></i>)}
          </div>
        )}
        <Updated at={at} error={error} />
      </div>
    </section>
  );
}
