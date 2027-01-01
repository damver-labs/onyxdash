// De smalle randen van een deur hebben geen plek op het wrap-sjabloon en bleven wit: een lichte lijn in de naad.
// Ze krijgen de kleur van het plaatwerk ernaast, op dezelfde hoogte. Werkt met elke wrap.
import { BufferAttribute, Vector3, type BufferGeometry, type Mesh } from 'three';

type Punt = { z: number; y: number; u: number; v: number; vlak: number; du: number; dv: number }; // du en dv: hoeveel het sjabloon verschuift per meter omhoog

// Plekken op de auto zelf; het model bewaart ze ingepakt.
function maten(m: Mesh) {
  m.updateWorldMatrix(true, false);
  const p = m.geometry.attributes.position, uit = new Float32Array(p.count * 3), v = new Vector3();
  for (let i = 0; i < p.count; i++) v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).toArray(uit, i * 3);
  return uit;
}

// Alle hoekpunten van het plaatwerk die wel een plek op het sjabloon hebben.
function plaatwerk(m: Mesh) {
  const u = m.geometry.attributes.uv1, I = m.geometry.index, uit = new Map<number, Punt>();
  if (!u || !I) return uit;
  const w = maten(m);
  for (let i = 0; i < I.count; i += 3) {
    const [a, b, c] = [I.getX(i), I.getX(i + 1), I.getX(i + 2)], ub = u.getX(b) - u.getX(a), vb = u.getY(b) - u.getY(a), uc = u.getX(c) - u.getX(a), vc = u.getY(c) - u.getY(a);
    if (Math.abs(ub * vc - uc * vb) < 1e-9) continue;
    const bz = w[b * 3 + 2] - w[a * 3 + 2], by = w[b * 3 + 1] - w[a * 3 + 1], cz = w[c * 3 + 2] - w[a * 3 + 2], cy = w[c * 3 + 1] - w[a * 3 + 1], det = bz * cy - cz * by, vlak = Math.abs(det);
    for (const k of [a, b, c]) if (vlak >= (uit.get(k)?.vlak ?? 0)) uit.set(k, { z: w[k * 3 + 2], y: w[k * 3 + 1], u: u.getX(k), v: u.getY(k), vlak, du: vlak < 1e-9 ? 0 : (bz * uc - cz * ub) / det, dv: vlak < 1e-9 ? 0 : (bz * vc - cz * vb) / det });
  }
  return uit;
}

// delen: alle gelakte stukken van één deur. Vervangt hun geometrie en geeft de nieuwe terug, om later op te ruimen.
export function deurrand(delen: { mesh: Mesh; plaat: boolean }[]): BufferGeometry[] {
  const goed = new Map(delen.filter((d) => d.plaat).map((d) => [d.mesh, plaatwerk(d.mesh)])), alle = [...goed.values()].flatMap((g) => [...g.values()]);
  if (!alle.length) return [];
  return delen.map(({ mesh }) => {
    const eigen = goed.get(mesh), oud = mesh.geometry.attributes.uv1, w = maten(mesh), n = w.length / 3, uv = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      if (eigen?.has(i)) { uv[i * 2] = oud.getX(i); uv[i * 2 + 1] = oud.getY(i); continue; }
      const z = w[i * 3 + 2], y = w[i * 3 + 1]; let p = alle[0], d = Infinity;
      for (const k of alle) { const q = (k.z - z) ** 2 + 4 * (k.y - y) ** 2; if (q < d) { d = q; p = k; } }
      const op = Math.max(-0.05, Math.min(0.05, y - p.y)); uv[i * 2] = p.u + p.du * op; uv[i * 2 + 1] = p.v + p.dv * op;
    }
    const g = mesh.geometry.clone(); g.setAttribute('uv1', new BufferAttribute(uv, 2)); return (mesh.geometry = g);
  });
}
