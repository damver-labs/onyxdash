// De UGREEN DXP2800 nagebouwd (109 x 178 x 231 mm). Tik op een lade en hij schuift open, met de schijf en temperatuur erin.
import { BoxGeometry, CanvasTexture, CylinderGeometry, ExtrudeGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Shape, SRGBColorSpace, Vector3, type BufferGeometry, type Material } from 'three';
import { maakToneel } from './toneel.ts';

export type NasStand = { schijven: { naam: string; maat: string; model: string; temp: number | null; goed: boolean }[] };
const B = 109, H = 178, D = 231;

function rond(b: number, h: number, r: number) {
  const s = new Shape(), x = -b / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + b - r, y); s.absarc(x + b - r, y + r, r, -Math.PI / 2, 0, false); s.lineTo(x + b, y + h - r); s.absarc(x + b - r, y + h - r, r, 0, Math.PI / 2, false);
  s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false); s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

export async function maakNas(vak: HTMLElement, eerst: NasStand) {
  const t = maakToneel(vak, { midden: new Vector3(0, 0, -D * 0.18), hoog: 116, breed: 128, ruimte: 150, kant: [0.62, 0.3, 1], maat: 500, licht: 0.7 });
  const grijs = new MeshStandardMaterial({ color: 0x63656d, roughness: 0.45, metalness: 0.55 }), plaat = new MeshStandardMaterial({ color: 0x7c7f89, roughness: 0.42, metalness: 0.5 });
  const licht = new MeshStandardMaterial({ color: 0x9a9da8, roughness: 0.38, metalness: 0.5 }), zwart = new MeshStandardMaterial({ color: 0x17181b, roughness: 0.6 }), greep = new MeshStandardMaterial({ color: 0x292a2e, roughness: 0.5 });
  const zilver = new MeshStandardMaterial({ color: 0xb9bdc4, roughness: 0.35, metalness: 0.75 }), blauw = new MeshStandardMaterial({ color: 0x2c66d8, roughness: 0.5 }), wit = new MeshBasicMaterial({ color: 0xf2f6ff });
  t.opruimen.push(grijs, plaat, licht, zwart, greep, zilver, blauw, wit);
  const zet = (g: BufferGeometry, m: Material, x: number, y: number, z: number, bij: Group) => { const o = new Mesh(g, m); o.position.set(x, y, z); bij.add(o); t.opruimen.push(g); return o; };
  // Blok met ronde hoeken; z is de voorkant.
  const kast = (b: number, h: number, r: number, d: number, m: Material, x: number, y: number, z: number, bij: Group, rand = 0.6) =>
    zet(new ExtrudeGeometry(rond(b - rand * 2, h - rand * 2, Math.max(0.5, r - rand)), { depth: d - rand * 2, bevelEnabled: true, bevelSize: rand, bevelThickness: rand, bevelSegments: 2, curveSegments: 10 }), m, x, y, z - d + rand, bij);
  const tekst = (px: number, py: number, b: number, h: number, teken: (c: CanvasRenderingContext2D) => void, x: number, y: number, z: number, bij: Group, ry = 0) => {
    const doek = document.createElement('canvas'); doek.width = px; doek.height = py;
    const kaart = new CanvasTexture(doek); kaart.colorSpace = SRGBColorSpace; kaart.anisotropy = 8;
    const m = new MeshStandardMaterial({ map: kaart, transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 });
    const o = zet(new PlaneGeometry(b, h), m, x, y, z, bij); o.rotation.y = ry; t.opruimen.push(kaart, m);
    const opnieuw = (doe = teken) => { const c = doek.getContext('2d')!; c.clearRect(0, 0, px, py); doe(c); kaart.needsUpdate = true; };
    opnieuw();
    return opnieuw;
  };

  const nas = new Group();
  t.scene.add(nas);
  // Mantel als ring, met de uitgespaarde voorkant erin.
  const mantel = rond(B, H, 13); mantel.holes.push(rond(B - 6, H - 6, 10.5));
  zet(new ExtrudeGeometry(mantel, { depth: D - 2, bevelEnabled: true, bevelSize: 0.5, bevelThickness: 0.8, bevelSegments: 2, curveSegments: 12 }), grijs, 0, 0, -D, nas);
  kast(B - 5, H - 5, 10.5, 4, zwart, 0, 0, -D + 5, nas);
  const RY = 13, RH = 118; // de uitsparing met de lades
  const front = rond(B - 17, H - 25, 6); const gat = rond(74, RH, 5); gat.getPoints(8); 
  const gatV = new Shape(gat.getPoints(8).map((p) => p.clone().setY(p.y + RY - 4))); front.holes.push(gatV);
  zet(new ExtrudeGeometry(front, { depth: 5, bevelEnabled: false, curveSegments: 10 }), plaat, 0, 4, -11, nas);
  const randje = rond(B - 6, H - 6, 10.5); randje.holes.push(rond(B - 18, H - 26, 6)); // zwarte rand rond de plaat
  const rg = zet(new ExtrudeGeometry(randje, { depth: 4, bevelEnabled: false, curveSegments: 10 }), zwart, 0, 0, -11, nas); rg.position.z = -12;
  kast(76, RH + 2, 5, 3, zwart, 0, RY, -150, nas);
  for (const x of [-37.4, 0, 37.4]) zet(new BoxGeometry(1.6, RH, 140), zwart, x, RY, -81, nas);
  for (const y of [-RH / 2, RH / 2]) zet(new BoxGeometry(76, 1.6, 140), zwart, 0, RY + y, -81, nas);

  // Onder de lades: aanknop, lampjes en poorten.
  const VY = -62, VZ = -5.6;
  kast(15, 7.5, 2.4, 2, licht, -34, VY, VZ + 1.2, nas); zet(new BoxGeometry(4, 1.2, 0.4), wit, -34, VY, VZ + 1.5, nas);
  const lampjes = [0, 1, 2].map((i) => { const m = new MeshBasicMaterial({ color: 0xf2f6ff }); t.opruimen.push(m); const o = zet(new CylinderGeometry(1.1, 1.1, 0.6, 14), m, -17 + i * 7, VY, VZ, nas); o.rotation.x = Math.PI / 2; return m; });
  kast(9.5, 3.8, 1.8, 1, zwart, 13, VY, VZ + 0.6, nas, 0.2); kast(14, 6.4, 0.8, 1, zwart, 31, VY, VZ + 0.6, nas, 0.2); zet(new BoxGeometry(11.5, 2, 0.6), blauw, 31, VY + 1, VZ + 0.7, nas);
  tekst(512, 128, 62, 15.5, (c) => { c.fillStyle = 'rgba(12,13,16,.85)'; c.font = '800 104px "Arial Narrow", Inter, sans-serif'; c.textAlign = 'center'; c.fillText('UGREEN', 256, 100, 480); }, B / 2 + 0.75, -52, -172, nas, Math.PI / 2);
  for (const [x, z] of [[-38, -20], [38, -20], [-38, -208], [38, -208]]) zet(new CylinderGeometry(6, 6, 4, 18), zwart, x, -H / 2 - 1.5, z, nas);

  // ---------- lades ----------
  const lades = [0, 1].map((i) => {
    const g = new Group(); g.position.set(i ? 18.7 : -18.7, RY, 0); nas.add(g);
    kast(31, 82, 2.5, 5, licht, 0, 15, -6, g); kast(31, 29, 2.5, 5, greep, 0, -42, -6, g);
    const slot = zet(new CylinderGeometry(5.6, 5.6, 1, 26), zwart, 0, -42, -5.8, g); slot.rotation.x = Math.PI / 2; zet(new BoxGeometry(6.5, 1.8, 0.6), greep, 0, -42, -5.1, g);
    tekst(128, 96, 17, 12.75, (c) => { c.fillStyle = '#121316'; c.font = '800 84px "Arial Narrow", Inter, sans-serif'; c.textAlign = 'center'; c.fillText(`0${i + 1}`, 64, 78, 108); }, 0, 32, -5.35, g);
    const schijf = new Group(); g.add(schijf);
    zet(new BoxGeometry(26, 101, 132), zilver, 0, 2, -78, schijf);
    zet(new BoxGeometry(28.5, 106, 2), greep, 0, 0, -11, g);
    const etiket = [1, -1].map((k) => tekst(640, 448, 116, 81, () => {}, 13.2 * k, 2, -78, schijf, (Math.PI / 2) * k));
    return { g, schijf, etiket, open: false };
  });
  const tik = (i: number) => { const l = lades[i]; l.open = !l.open; t.beweeg(`l${i}`, l.g.position.z, l.open ? 112 : 0, (v) => { l.g.position.z = v; }); };
  t.opTik((e) => {
    const eerste = t.raak(e, [nas])[0]; if (!eerste) return;
    const i = lades.findIndex((l) => { let o: typeof eerste.object | null = eerste.object; while (o && o !== l.g) o = o.parent; return !!o; });
    if (i >= 0) tik(i);
  });

  const stand = (s: NasStand) => {
    lades.forEach((l, i) => {
      const d = s.schijven[i];
      l.schijf.visible = !!d;
      lampjes[i + 1].color.set(!d ? 0x3a3c42 : !d.goed ? 0xff4757 : (d.temp ?? 0) >= 55 ? 0xffb02e : 0x43e08c);
      if (d) l.etiket.forEach((doe) => doe((c) => {
        c.fillStyle = '#f7f8fb'; c.beginPath(); c.roundRect(8, 8, 624, 432, 26); c.fill();
        c.fillStyle = d.goed ? '#0f8a4a' : '#d02a3a'; c.fillRect(8, 60, 14, 328);
        c.fillStyle = '#10151f'; c.font = '700 54px Inter, sans-serif'; c.fillText(d.naam, 52, 92, 560);
        c.fillStyle = '#5a6478'; c.font = '500 36px Inter, sans-serif'; c.fillText(d.model, 52, 148, 560); c.fillText(`${d.maat} · ${d.goed ? 'gezond' : 'let op'}`, 52, 398, 560);
        c.fillStyle = '#10151f'; c.font = '750 170px Inter, sans-serif'; c.fillText(d.temp == null ? '–' : `${Math.round(d.temp)}°`, 46, 322, 560);
      }));
    });
    t.teken();
  };
  stand(eerst);
  t.start();
  let volgende = 0;
  return { zet: stand, toets: () => { tik(volgende); volgende = 1 - volgende; }, weg: t.weg };
}
