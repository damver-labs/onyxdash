// Van de TeslaMate-gegevens naar wat het model laat zien, plus de lakkleuren en de bediening via Home Assistant.
export const DELEN = ['slot', 'voorlinks', 'voorrechts', 'achterlinks', 'achterrechts', 'frunk', 'koffer', 'laadklep', 'ramen'] as const;
export type Deel = Exclude<(typeof DELEN)[number], 'slot'>;
export type AutoStand = { kleur: string; wrap: string; open: Record<Deel, boolean>; lampen: boolean; laadt: boolean };

export const KLEUR: Record<string, [naam: string, hex: string]> = {
  stealthgrey: ['Stealth Grey', '#4b4e53'], pearlwhite: ['Pearl White', '#eef0f2'], diamondblack: ['Diamond Black', '#0c0d0f'], deepblue: ['Deep Blue', '#123a78'],
  glacierblue: ['Glacier Blue', '#8fa9bb'], marineblue: ['Marine Blue', '#1c3f5e'], ultrared: ['Ultra Red', '#9c1420'], quicksilver: ['Quicksilver', '#a4a7ab'],
};
const plat = (s: unknown) => String(s ?? '').toLowerCase().replace(/[^a-z]/g, '').replace('gray', 'grey');
// Tesla schrijft kleuren als "StealthGrey" of "PearlWhiteMultiCoat"; een eigen keuze in de tegel gaat voor.
export function lak(keuze: unknown, auto: unknown): string {
  const zoek = (k: string) => Object.keys(KLEUR).find((n) => k.startsWith(n) || k.includes(n));
  return KLEUR[zoek(plat(keuze)) ?? zoek(plat(auto)) ?? 'stealthgrey'][1];
}

export function naarStand(d: Record<string, any>, keuze?: unknown, wrap?: unknown): AutoStand {
  const rijdt = d.state === 'driving';
  return {
    kleur: lak(keuze, d.exterior_color), wrap: /^(\/(?!\/)|https:\/\/)/.test(String(wrap ?? '')) ? String(wrap) : '',
    open: {
      voorlinks: !!d.driver_front_door_open, voorrechts: !!d.passenger_front_door_open, achterlinks: !!d.driver_rear_door_open, achterrechts: !!d.passenger_rear_door_open,
      frunk: !!d.frunk_open, koffer: !!d.trunk_open, laadklep: !!d.charge_port_door_open, ramen: !!d.windows_open,
    },
    lampen: rijdt || d.locked === false, laadt: d.state === 'charging',
  };
}

// De entiteiten die Home Assistant voor een Tesla maakt (Tesla Fleet, Teslemetry en Tessie gebruiken deze namen).
export const ENTITEIT = { slot: 'lock.%_lock', klimaat: 'climate.%_climate', frunk: 'cover.%_frunk', koffer: 'cover.%_trunk', laadklep: 'cover.%_charge_port_door', ramen: 'cover.%_windows', sentry: 'switch.%_sentry_mode', knipper: 'button.%_flash_lights', claxon: 'button.%_honk_horn' } as const;
export type Knop = keyof typeof ENTITEIT;
export const entiteiten = (naam: string) => Object.fromEntries(Object.entries(ENTITEIT).map(([k, v]) => [k, v.replace('%', naam.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_'))])) as Record<Knop, string>;
