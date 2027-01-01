// 2FA volgens RFC 6238 (6 cijfers, elke 30 seconden nieuw) en backupcodes voor als de telefoon weg is.
import { createHash, createHmac, randomBytes } from 'node:crypto';

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const schoon = (c: string) => c.toLowerCase().replace(/[\s-]/g, '');

export const nieuwGeheim = () => [...randomBytes(32)].map((x) => B32[x & 31]).join('');

export function totp(geheim: string, stap: number): string {
  const bits = [...geheim].map((c) => B32.indexOf(c).toString(2).padStart(5, '0')).join('');
  const teller = Buffer.alloc(8);
  teller.writeBigUInt64BE(BigInt(stap));
  const h = createHmac('sha1', Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)))).update(teller).digest();
  return String((h.readUInt32BE(h[19] & 15) & 0x7fffffff) % 1e6).padStart(6, '0');
}

/** De tijdstap waar de code bij hoort (eentje ervoor of erna mag), of undefined. Elke code werkt één keer: alleen stappen na `na`. */
export function stapVan(geheim: string, code: string, na = 0): number | undefined {
  const c = schoon(code), s = Math.floor(Date.now() / 30_000);
  return [s, s - 1, s + 1].find((x) => x > na && totp(geheim, x) === c);
}

/** Tien backupcodes; alleen de hashes worden bewaard. */
export function maakBackup() {
  const codes = Array.from({ length: 10 }, () => randomBytes(5).toString('hex'));
  return { codes: codes.map((c) => `${c.slice(0, 5)}-${c.slice(5)}`), hashes: codes.map(sha) };
}
/** De hashes zonder de gebruikte code, of undefined als hij er niet bij zit. */
export function neemBackup(hashes: string[], code: string): string[] | undefined {
  const h = sha(schoon(code));
  return hashes.includes(h) ? hashes.filter((x) => x !== h) : undefined;
}
