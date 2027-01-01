// Tegels die zonder kader groot op de pagina staan: de 3D-modellen altijd, de klok en het weer alleen als ze minstens half zo breed staan (bovenaan Home).
// De korte NAS-kaart brengt zijn eigen vlak mee (.stuk).
import type { Widget } from './api.ts';
export const kaal = (w: Pick<Widget, 'type' | 'w'> & Partial<Pick<Widget, 'settings'>>) => ['teslacar', 'pvemap', 'bambubig'].includes(w.type) || (w.type === 'ugreen' && !!w.settings?.kort) || (['clock', 'weather'].includes(w.type) && w.w >= 6);
