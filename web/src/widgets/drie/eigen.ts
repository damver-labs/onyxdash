// Toont elk .glb-model: vanzelf op maat en in het midden, draaien met je vinger. Voor modellen die het dashboard niet van binnen kent.
import { Box3, Group, Mesh, Vector3, type Material, type Texture } from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { maakToneel } from './toneel.ts';

export type EigenStand = { draai: number };
export const haal = (url: string) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);

export function toonModel(vak: HTMLElement, gltf: GLTF, eerst: EigenStand) {
  const model = gltf.scene, draaier = new Group();
  model.updateMatrixWorld(true);
  const b = new Box3().setFromObject(model), m = b.getSize(new Vector3()), groot = Math.max(m.x, m.y, m.z);
  if (b.isEmpty() || !Number.isFinite(groot) || groot <= 0) throw new Error('Dit model is leeg');
  // Alles naar dezelfde maat, want het ene model is in meters en het andere in millimeters.
  const f = 100 / groot, plat = Math.hypot(m.x, m.z) * f;
  model.position.sub(b.getCenter(new Vector3()));
  draaier.scale.setScalar(f); draaier.add(model);
  const t = maakToneel(vak, { midden: new Vector3(), hoog: m.y * f * 0.66, breed: plat * 0.56, ruimte: plat * 0.45, kant: [0.75, 0.32, 1], maat: 130, licht: 0.75 });
  t.scene.add(draaier);
  model.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    t.opruimen.push(o.geometry);
    for (const s of (Array.isArray(o.material) ? o.material : [o.material]) as Material[]) {
      t.opruimen.push(s);
      for (const v of Object.values(s)) if ((v as Texture | null)?.isTexture) t.opruimen.push(v as Texture);
    }
  });
  const zet = (s: EigenStand) => { draaier.rotation.y = (s.draai * Math.PI) / 180; t.teken(); };
  zet(eerst);
  t.start();
  return { zet, weg: t.weg };
}
