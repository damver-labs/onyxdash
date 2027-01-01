// Kentekenplaten voor en achter. De afbeelding komt uit de instellingen van de kaart, niet uit het pakket: een kenteken is persoonlijk.
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, TextureLoader } from 'three';

export const magKenteken = (u: unknown): u is string => typeof u === 'string' && /^(data:image\/(webp|png|jpeg);base64,|\/(?!\/)|https:\/\/)/.test(u);
export function kentekens(adres: string, klaar: () => void) {
  const g = new Group(); g.name = 'Kentekens';
  const t = new TextureLoader().load(adres, klaar); t.colorSpace = SRGBColorSpace; t.anisotropy = 8;
  const plaat = new MeshStandardMaterial({ map: t, color: 0xd6d6d6, roughness: 0.85, metalness: 0, envMapIntensity: 0.5 }), houder = new MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.6 });
  // Nederlandse maat: 52 bij 11 cm, in een smalle zwarte houder die tot in de bolle bumper loopt. [hoogte, diepte, helling]: evenwijdig aan de bumper, nagemeten op het model; een plus leunt de bovenkant naar buiten.
  for (const [y, z, hel, om] of [[0.482, 2.361, -0.055, 0], [0.465, -2.388, 0.176, Math.PI]] as const) {
    const p = new Group(), h = new Mesh(new BoxGeometry(0.535, 0.127, 0.026), houder), v = new Mesh(new PlaneGeometry(0.52, 0.11), plaat); h.position.z = -0.007; v.position.z = 0.0068; h.castShadow = v.receiveShadow = true;
    p.add(h, v); p.position.set(0, y, z); p.rotation.set(0, om, 0); p.rotateX(hel); g.add(p);
  }
  return g;
}
