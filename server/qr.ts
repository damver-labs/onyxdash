// Inloggen met je telefoon: het scherm toont een QR-code, een telefoon die al is ingelogd keurt hem goed.
// De QR bevat alleen een openbaar nummer; het scherm houdt een eigen geheim, zodat alleen dat scherm de sessie krijgt.
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

const DUUR = 180_000;
const hash = (s: string) => createHash('sha256').update(s).digest();

export function maakQr() {
  const open = new Map<string, { geheim: Buffer; code: string; tot: number; goed: boolean }>();
  const zoek = (id: string) => { const v = open.get(id); return v && v.tot > Date.now() ? v : undefined; };
  const maakt = new Map<string, number[]>();
  return {
    /** Nieuwe vraag van een scherm; null als er te veel openstaan of dit adres te vaak vraagt. */
    nieuw(ip: string) {
      const nu = Date.now();
      for (const [k, v] of open) if (v.tot <= nu) open.delete(k);
      for (const [k, l] of maakt) if (l.at(-1)! < nu - 60_000) maakt.delete(k);
      const keer = (maakt.get(ip) ?? []).filter((t) => t > nu - 60_000);
      if (open.size >= 200 || keer.length >= 10) return null;
      maakt.set(ip, [...keer, nu]);
      const id = randomBytes(12).toString('base64url'), geheim = randomBytes(32).toString('base64url'), code = String(randomInt(10, 100));
      open.set(id, { geheim: hash(geheim), code, tot: nu + DUUR, goed: false });
      return { id, geheim, code };
    },
    /** Het scherm vraagt of het al mag; 'goed' komt maar één keer. */
    wacht(id: string, geheim: string): 'weg' | 'wacht' | 'goed' {
      const v = zoek(id);
      if (!v || !timingSafeEqual(v.geheim, hash(geheim))) return 'weg';
      if (!v.goed) return 'wacht';
      open.delete(id);
      return 'goed';
    },
    /** De telefoon kijkt welk getal erbij hoort en keurt eventueel goed. */
    kijk(id: string, goed: boolean): string | null {
      const v = zoek(id);
      if (!v) return null;
      if (goed) v.goed = true;
      return v.code;
    },
  };
}
