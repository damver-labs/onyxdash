// Tesla Model Y Standard in 3D. Deuren, frunk, kofferbak, laadklep, ramen en lampen volgen de auto;
// een tik op een onderdeel opent of sluit het alleen in beeld.
import { CanvasTexture, Color, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, Vector3, type AnimationClip, type KeyframeTrack, type Object3D } from 'three';
import { maakToneel } from '../drie/toneel.ts';
import { haal, toonModel } from '../drie/eigen.ts';
import type { AutoStand, Deel } from './stand.ts';

// Welke bewegende knopen bij welk onderdeel horen. De voorkant van de auto wijst naar -z.
const KNOOP: Record<Deel, RegExp> = {
  voorlinks: /^Door_LF_/, voorrechts: /^Door_RF_/, achterlinks: /^Door_LR_/, achterrechts: /^Door_RR_/, frunk: /^Hood_/, koffer: /^(Trunk_|(Left|Right)_Strut_)/, laadklep: /^Charge_Port_/, ramen: /^Window_/,
};
const OPEN_OP = 4; // seconde in de animatie waarop alles helemaal open staat

// Een eigen model van de auto. Alleen het model met bekende onderdelen (zie docs/3d-modellen.md) beweegt mee; elk ander model staat er gewoon.
export async function maakAuto(vak: HTMLElement, eerst: AutoStand & { url: string; draai: number }) {
  const gltf = await haal(eerst.url);
  let bekend = false; gltf.scene.traverse((o) => { if (KNOOP.voorlinks.test(o.name)) bekend = true; });
  if (!bekend || !gltf.animations.length) { const m = toonModel(vak, gltf, eerst); return { zet: (s: typeof eerst) => m.zet(s), weg: m.weg }; }
  const t = maakToneel(vak, { midden: new Vector3(0, 0.86, 0), hoog: 1.3, breed: 2.3, ruimte: 1.6, kant: [-1.05, 0.28, -0.85], maat: 6, laagste: 1.53, licht: 0.62 });
  const auto = gltf.scene;
  t.scene.add(auto);

  const lak: MeshStandardMaterial[] = [];
  auto.traverse((o) => {
    if (o instanceof Mesh && /^Hidden/.test((o.material as MeshStandardMaterial).name)) o.visible = false; // onderlaag in het originele bestand
    if (/^(Plate_US|Left_Turn|Right_Turn|Rear_Fog|Reverse_US|Brake_Lights_CHMSL_On)/.test(o.name)) o.visible = false;
    if (!(o instanceof Mesh)) return;
    const m = o.material as MeshStandardMaterial;
    t.opruimen.push(o.geometry, m);
    for (const v of Object.values(m)) if (v?.isTexture) t.opruimen.push(v);
    if (/^Stealth Grey/.test(m.name) && !lak.includes(m)) lak.push(m);
  });
  const lampen: Object3D[] = [];
  auto.traverse((o) => { if (/^(DRL|HighBeam)_/.test(o.name)) lampen.push(o); });

  // Zachte schaduw op de grond.
  const doek = document.createElement('canvas'); doek.width = doek.height = 256;
  const c = doek.getContext('2d')!, g = c.createRadialGradient(128, 128, 20, 128, 128, 126);
  g.addColorStop(0, 'rgba(8,14,32,.62)'); g.addColorStop(0.55, 'rgba(8,14,32,.34)'); g.addColorStop(1, 'rgba(8,14,32,0)'); c.fillStyle = g; c.fillRect(0, 0, 256, 256);
  const kaart = new CanvasTexture(doek), vlak = new PlaneGeometry(3.1, 6), stof = new MeshBasicMaterial({ map: kaart, transparent: true, depthWrite: false });
  const schaduw = new Mesh(vlak, stof); schaduw.rotation.x = -Math.PI / 2; schaduw.position.y = 0.004; t.scene.add(schaduw); t.opruimen.push(kaart, vlak, stof);

  // ---------- bewegende delen ----------
  // Elk spoor uit de animatie hoort bij een onderdeel, zodat ze los van elkaar open kunnen.
  type Spoor = { doel: Object3D; soort: string; lees: (s: number) => ArrayLike<number> };
  const sporen = Object.fromEntries(Object.keys(KNOOP).map((k) => [k, [] as Spoor[]])) as Record<Deel, Spoor[]>;
  for (const k of (gltf.animations[0] as AnimationClip).tracks as KeyframeTrack[]) {
    const [naam, soort] = k.name.split('.'), deel = (Object.keys(KNOOP) as Deel[]).find((d) => KNOOP[d].test(naam)), doel = auto.getObjectByName(naam);
    const i = (k as unknown as { createInterpolant(): { evaluate(s: number): ArrayLike<number> } }).createInterpolant();
    if (deel && doel) sporen[deel].push({ doel, soort, lees: (s) => i.evaluate(s) });
  }
  const plek = {} as Record<Deel, number>, open = {} as Record<Deel, boolean>, echt = { ...eerst.open };
  const zetDeel = (d: Deel, v: number) => {
    plek[d] = v;
    for (const s of sporen[d]) (s.doel as unknown as Record<string, { fromArray(a: ArrayLike<number>): void }>)[s.soort].fromArray(s.lees(v * OPEN_OP));
  };
  const beweeg = (d: Deel, naar: boolean, meteen = false) => { open[d] = naar; t.beweeg(d, plek[d] ?? 0, naar ? 1 : 0, (v) => zetDeel(d, v), meteen); };
  t.opTik((e) => {
    let o: Object3D | null = t.raak(e, [auto]).find((r) => r.object.visible)?.object ?? null;
    for (; o; o = o.parent) {
      const d = (Object.keys(KNOOP) as Deel[]).find((k) => k !== 'ramen' && KNOOP[k].test(o!.name));
      if (d) return beweeg(d, !open[d]);
    }
  });

  // ---------- lak en wrap ----------
  // De tweede UV-laag van het model is Tesla's wrap-sjabloon. Lak en wrap komen samen op een vel; wat leeg is, blijft lak.
  const M = innerWidth < 860 ? 2048 : Math.min(4096, t.renderer.capabilities.maxTextureSize);
  const vel = document.createElement('canvas'); vel.width = vel.height = M;
  const velT = new CanvasTexture(vel); velT.colorSpace = SRGBColorSpace; velT.flipY = false; velT.channel = 1; velT.anisotropy = 8; t.opruimen.push(velT);
  let nu = '';
  const spuit = (kleur: string, wrap: string) => {
    if (nu === kleur + wrap) return;
    nu = kleur + wrap;
    const glad = lak.filter((m) => !/Rough/.test(m.name)), licht = new Color(kleur).getHSL({ h: 0, s: 0, l: 0 }).l > 0.6;
    // Witte lak is geen metaal; donkere kleuren hebben wel wat glans nodig.
    lak.forEach((m) => { m.color.set(kleur); m.metalness = licht || wrap ? 0.05 : 0.55; m.roughness = glad.includes(m) ? 0.28 : 0.8; m.map = null; m.needsUpdate = true; });
    if (!wrap) return;
    const b = new Image(); b.crossOrigin = 'anonymous';
    b.onload = () => {
      if (nu !== kleur + wrap) return;
      const v = vel.getContext('2d')!;
      v.fillStyle = kleur; v.fillRect(0, 0, M, M); v.drawImage(b, 0, 0, M, M); velT.needsUpdate = true;
      glad.forEach((m) => { m.color.set('#fff'); m.map = velT; m.needsUpdate = true; });
      t.teken();
    };
    b.src = wrap;
  };

  const zet = (s: AutoStand) => {
    spuit(s.kleur, s.wrap);
    lampen.forEach((l) => { l.visible = s.lampen; });
    (Object.keys(KNOOP) as Deel[]).forEach((d) => { if (s.open[d] !== echt[d]) { echt[d] = s.open[d]; beweeg(d, echt[d]); } });
    t.teken();
  };
  (Object.keys(KNOOP) as Deel[]).forEach((d) => { zetDeel(d, 0); beweeg(d, eerst.open[d], true); });
  zet(eerst);
  t.start();
  return { zet, toets: () => beweeg('koffer', !open.koffer), weg: t.weg };
}
