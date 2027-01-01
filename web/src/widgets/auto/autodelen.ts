// Binnenverlichting en inklappende spiegels van de Model Y.
import { BoxGeometry, Color, Group, Mesh, MeshStandardMaterial, PointLight, Quaternion, Vector3, type Object3D } from 'three';

// Twee leeslampjes voorin en een lamp achterin, met het licht dat ze geven. De lampen blijven altijd bestaan en gaan alleen op nul, anders moeten alle materialen opnieuw gemaakt worden.
export class Binnenlicht {
  groep = new Group(); sterkte = 0; private glas = new MeshStandardMaterial({ color: 0xd8d4cc, roughness: 0.4, emissive: new Color(0xffe2b8), emissiveIntensity: 0 }); private lampen: PointLight[] = [];
  constructor(private kracht = 1) {
    this.groep.name = 'Binnenlicht';
    for (const [x, y, z, hel, br] of [[-0.055, 1.512, -0.1, -0.43, 0.062], [0.055, 1.512, -0.1, -0.43, 0.062], [0, 1.563, 0.75, 0.09, 0.15]]) { const m = new Mesh(new BoxGeometry(br, 0.008, 0.045), this.glas); m.position.set(x, y, z); m.rotation.x = hel; m.raycast = () => {}; this.groep.add(m); }
    for (const [y, z] of [[1.36, -0.08], [1.4, 0.75]]) { const l = new PointLight(0xffdfb4, 0, 1.3, 1.5); l.position.set(0, y, z); this.lampen.push(l); this.groep.add(l); }
  }
  zet(v: number) { this.sterkte = v; this.glas.emissiveIntensity = 1.6 * v; for (const l of this.lampen) l.intensity = this.kracht * v; }
}

const INKLAP = 1.12, OP = new Vector3(0, 1, 0); // radialen
// 0 is uitgeklapt, 1 is ingeklapt. De scharnieren staan als Spiegel_L en Spiegel_R in het model.
export function spiegels(auto: Object3D) {
  const d = ([['Spiegel_L', 1], ['Spiegel_R', -1]] as const).flatMap(([n, k]) => { const o = auto.getObjectByName(n); return o ? [{ o, k, rust: o.quaternion.clone() }] : []; }), q = new Quaternion();
  return (v: number) => { for (const { o, k, rust } of d) o.quaternion.copy(rust).multiply(q.setFromAxisAngle(OP, k * INKLAP * v)); };
}
