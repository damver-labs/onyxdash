// Gedeeld podium voor de 3D-modellen (printer, NAS, auto): licht, camera, draaien met je vinger en tikken op een onderdeel.
// Tekent alleen als er iets verandert, dus kost stil niets.
import {
  DirectionalLight, NeutralToneMapping, PerspectiveCamera, PMREMGenerator, Raycaster, Scene, Vector2, Vector3, WebGLRenderer, type Intersection, type Object3D,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export type Beeld = {
  midden: Vector3; hoog: number; breed: number;   // wat er in beeld moet passen, vanaf het midden
  ruimte?: number;                                // extra afstand, voor diepe modellen
  kant: [number, number, number];                 // vanwaar je kijkt
  maat: number;                                   // ongeveer de grootste afmeting; bepaalt de plek van het licht
  laagste?: number; licht?: number;
};

export function maakToneel(vak: HTMLElement, b: Beeld) {
  const renderer = new WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = NeutralToneMapping;
  const doek = renderer.domElement;
  vak.append(doek);
  const scene = new Scene();
  const pm = new PMREMGenerator(renderer), kamer = pm.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = kamer.texture;
  scene.environmentIntensity = b.licht ?? 0.55;
  const zon = new DirectionalLight(0xffffff, 1.7), rand = new DirectionalLight(0xa9c8ff, 1.5);
  zon.position.set(-0.6, 1, 1).multiplyScalar(b.maat);
  rand.position.set(1, 0.55, -0.6).multiplyScalar(b.maat);
  scene.add(zon, rand);

  const cam = new PerspectiveCamera(24, 1, b.maat / 10, b.maat * 12);
  const knop = new OrbitControls(cam, doek);
  knop.target.copy(b.midden);
  knop.enableZoom = false; knop.enablePan = false; knop.rotateSpeed = 0.45;
  knop.minPolarAngle = 0.7; knop.maxPolarAngle = b.laagste ?? 1.6;
  doek.style.touchAction = 'pan-y'; // verticaal vegen blijft de pagina scrollen
  let kant = new Vector3(...b.kant).normalize(), dicht = false;
  const teken = () => { if (!dicht) renderer.render(scene, cam); };
  const pas = () => {
    const w = vak.clientWidth, h = vak.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    cam.aspect = w / h;
    if (cam.position.lengthSq()) kant = cam.position.clone().sub(b.midden).normalize();
    const t = Math.tan((cam.fov * Math.PI) / 360);
    cam.position.copy(b.midden).addScaledVector(kant, Math.max(b.hoog / t, b.breed / (t * cam.aspect)) + (b.ruimte ?? 0));
    cam.updateProjectionMatrix();
    knop.update();
    teken();
  };
  knop.addEventListener('change', teken);
  const ro = new ResizeObserver(pas);

  // Laat een waarde in een halve seconde (of langer, dan rustig op gang en rustig uit) naar zijn doel lopen; een nieuwe beweging met dezelfde sleutel neemt het over.
  const bezig = new Map<string, number>();
  const beweeg = (sleutel: string, van: number, tot: number, zet: (v: number) => void, meteen = false, duur = 500) => {
    cancelAnimationFrame(bezig.get(sleutel) ?? 0);
    if (meteen || van === tot || matchMedia('(prefers-reduced-motion: reduce)').matches) { zet(tot); teken(); return; }
    const begin = performance.now();
    const stap = (t: number) => {
      const p = Math.min(1, Math.max(0, (t - begin) / duur));
      zet(van + (tot - van) * (duur > 1000 ? p * p * (3 - 2 * p) : 1 - (1 - p) ** 3));
      teken();
      if (p < 1 && !dicht) bezig.set(sleutel, requestAnimationFrame(stap));
    };
    bezig.set(sleutel, requestAnimationFrame(stap));
  };

  // Een tik is los komen zonder te slepen; geeft wat er onder je vinger zit.
  const straal = new Raycaster();
  const raak = (e: PointerEvent, wat: Object3D[], ver = Infinity): Intersection[] => {
    const r = doek.getBoundingClientRect();
    straal.setFromCamera(new Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), cam);
    straal.far = ver;
    return straal.intersectObjects(wat);
  };
  let neer: { x: number; y: number } | null = null;
  const opTik = (doe: (e: PointerEvent) => void) => {
    doek.addEventListener('pointerdown', (e) => { neer = { x: e.clientX, y: e.clientY }; });
    doek.addEventListener('pointerup', (e) => { if (neer && Math.hypot(e.clientX - neer.x, e.clientY - neer.y) < 6) doe(e); neer = null; });
  };

  const opruimen: { dispose(): void }[] = [];
  return {
    scene, renderer, teken, beweeg, raak, opTik, opruimen,
    start() { pas(); ro.observe(vak); },
    weg() {
      dicht = true;
      bezig.forEach((n) => cancelAnimationFrame(n));
      ro.disconnect(); knop.dispose(); kamer.dispose(); pm.dispose();
      opruimen.forEach((o) => o.dispose());
      renderer.dispose(); renderer.forceContextLoss(); doek.remove();
    },
  };
}
