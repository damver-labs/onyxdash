// Isometrisch tekenen (blokken op een vloer), zoals de plattegrond op de wiki. x naar rechtsonder, y naar linksonder, z omhoog.
export type Punt = [number, number];
const E = 37;
export const C = Math.cos(Math.PI / 6);
export const iso = (x: number, y: number, z = 0): Punt => [(x - y) * E * C, (x + y) * E * 0.5 - z];
export const pt = (...l: Punt[]) => l.map((p) => p.map((n) => n.toFixed(1)).join()).join(' ');

export type Gast = { vmid: number; name: string; type: string; status: string; mem: number; maxmem: number; cpu: number; disk: number; maxdisk: number; uptime: number };
export const GROEP: Record<string, string> = { Media: '#8a5cf0', Huis: '#f08a24', Auto: '#e23d50', Netwerk: '#1f86f0', Beheer: '#1fa28a', Websites: '#d24a9a', Overig: '#7d889e' };
// Welke container bij welke groep hoort, gelijk aan de wiki. Onbekende namen komen bij Overig.
const BIJ: Record<string, string> = {
  'nodecast-tv': 'Media', slskd: 'Media', snapotter: 'Media', zipline: 'Media', bookorbit: 'Media', hassio: 'Huis', zigbee2mqtt: 'Huis', emqx: 'Huis', bambuddy: 'Huis', mealie: 'Huis',
  teslamate: 'Auto', adguard: 'Netwerk', cloudflare: 'Netwerk', myspeed: 'Netwerk', docker: 'Beheer', termix: 'Beheer', wiki: 'Beheer', dashboard: 'Beheer',
  website: 'Websites', nextcloud: 'Media', homeassistant: 'Huis', nginx: 'Websites',
};
const MOOI: Record<string, string> = {
  hassio: 'Home Assistant', adguard: 'AdGuard Home', emqx: 'EMQX', zigbee2mqtt: 'Zigbee2MQTT', snapotter: 'SnapOtter', 'nodecast-tv': 'Live TV', teslamate: 'TeslaMate',
  bookorbit: 'BookOrbit', myspeed: 'MySpeed', homeassistant: 'Home Assistant',
};
export const groepVan = (naam: string) => BIJ[naam.toLowerCase()] ?? 'Overig';
export const mooi = (naam: string) => MOOI[naam.toLowerCase()] ?? naam.charAt(0).toUpperCase() + naam.slice(1);

export type Vak = { groep: string; x: number; y: number; b: number; d: number; perRij: number; gasten: Gast[] };
export const STAP = 2.05, TUSSEN = 1;
// Verdeelt de groepen over twee rijen platen, zo gelijk mogelijk; een plaat is zo breed als zijn groep nodig heeft.
export function vloer(gasten: Gast[]): Vak[] {
  const g: Record<string, Gast[]> = {};
  for (const x of gasten) (g[groepVan(x.name)] ??= []).push(x);
  const namen = Object.keys(g).sort((a, b) => g[b].length - g[a].length);
  const perRij = (n: string) => Math.max(1, Math.ceil(g[n].length / 2)), breed = (n: string) => perRij(n) * STAP + 0.55;
  const rijen: string[][] = [[], []], som = [0, 0];
  for (const n of namen) { const k = namen.length < 3 || som[0] <= som[1] ? 0 : 1; rijen[k].push(n); som[k] += breed(n) + TUSSEN; }
  const diep = rijen.map((l) => (l.some((n) => g[n].length > 1) ? 2 : 1) * STAP + 0.95);
  return rijen.flatMap((l, k) => {
    let x = 0;
    return l.map((n) => {
      const v: Vak = { groep: n, x, y: k * (diep[0] + TUSSEN), b: breed(n), d: diep[k], perRij: perRij(n), gasten: [...g[n]].sort((a, b) => b.mem - a.mem) };
      x += v.b + TUSSEN;
      return v;
    });
  });
}
