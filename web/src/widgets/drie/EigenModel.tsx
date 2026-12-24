import { useEffect, useState, type ReactNode } from 'react';
import { api } from '../../api.ts';
import { Model } from './Model.tsx';

export type Soort = 'auto' | 'printer' | 'nas';
type Lijst = Record<Soort, { versie: number; grootte: number } | null>;
let lijst: Promise<Lijst> | null = null;
export const modelGewijzigd = () => { lijst = null; window.dispatchEvent(new Event('eigen-model')); };

// Heeft iemand voor dit soort tegel een eigen model toegevoegd?
export function useEigen(soort: Soort) {
  const [info, setInfo] = useState<Lijst[Soort]>(null);
  useEffect(() => {
    let leeft = true;
    const lees = () => (lijst ??= api<Lijst>('/modellen')).then((l) => leeft && setInfo(l[soort] ?? null)).catch(() => { lijst = null; });
    void lees();
    window.addEventListener('eigen-model', lees);
    return () => { leeft = false; window.removeEventListener('eigen-model', lees); };
  }, [soort]);
  return info;
}
export const modelUrl = (soort: Soort, versie: number) => `/api/modellen/${soort}?v=${versie}`;

export function EigenModel({ soort, versie, draai, label, anders }: { soort: Soort; versie: number; draai?: unknown; label: string; anders?: ReactNode }) {
  return (
    <Model<{ draai: number }> key={versie} laad={() => import('./eigen.ts').then((m) => async (vak: HTMLElement, s: { draai: number }) => m.toonModel(vak, await m.haal(modelUrl(soort, versie)), s))}
      stand={{ draai: Number(draai) || 0 }} titel="Sleep om te draaien" label={label} anders={anders} />
  );
}
