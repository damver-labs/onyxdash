// Eén beheerder. Het wachtwoord kies je zelf bij de eerste start in de browser.
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { decrypt, encrypt } from './secret.ts';
import type { Store } from './store.ts';
import { maakBackup, neemBackup, nieuwGeheim, stapVan } from './tweefa.ts';

type TweeFa = { geheim: string; stap: number; backup: string[] };

const DAY = 86_400_000;
const SESSION_DAYS = 30;

export function hashPassword(pw: string): string {
  const salt = randomBytes(16);
  return `${salt.toString('base64')}.${scryptSync(pw, salt, 32).toString('base64')}`;
}

export function checkPassword(pw: string, stored: string): boolean {
  const [salt, hash] = stored.split('.').map((s) => Buffer.from(s, 'base64'));
  return timingSafeEqual(scryptSync(pw, salt, 32), hash);
}

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

export function makeAuth(store: Store, key: Buffer) {
  const ins = store.db.prepare('insert into sessions (hash, expires) values (?, ?)');
  const find = store.db.prepare('select expires from sessions where hash = ?');
  const del = store.db.prepare('delete from sessions where hash = ?');
  const purge = store.db.prepare('delete from sessions where expires < ?');

  // Mislukte inlogpogingen per IP: na 5 in 15 minuten even dicht.
  const fails = new Map<string, number[]>();
  const mis = (ip: string) => { fails.set(ip, [...(fails.get(ip) ?? []), Date.now()]); };
  // Een code heeft maar 6 cijfers: daarom ook een grens over alle adressen samen.
  const ALLE = 'codes samen';
  const twee = () => store.get<TweeFa | null>('tweefa', null);

  return {
    hasAdmin: () => store.get<string | null>('admin', null) !== null,
    setAdmin: (pw: string) => store.set('admin', hashPassword(pw)),
    blocked(ip: string) {
      const recent = (fails.get(ip) ?? []).filter((t) => t > Date.now() - 15 * 60_000);
      fails.set(ip, recent);
      return recent.length >= (ip === ALLE ? 30 : 5);
    },
    verify(ip: string, pw: string): boolean {
      const stored = store.get<string | null>('admin', null);
      if (!stored || !checkPassword(pw, stored)) {
        mis(ip);
        return false;
      }
      if (!twee()) fails.delete(ip); // met 2FA pas na de code, anders is die eindeloos te raden
      return true;
    },
    /** Klopt de code uit de app of een backupcode? Elke code werkt één keer. */
    code(ip: string, code: string): boolean {
      const t = twee();
      if (!t || this.blocked(ALLE)) return false;
      const stap = stapVan(decrypt(key, t.geheim), code, t.stap), rest = stap ? undefined : neemBackup(t.backup, code);
      if (!stap && !rest) { mis(ip); mis(ALLE); return false; }
      store.set('tweefa', { ...t, stap: stap ?? t.stap, backup: rest ?? t.backup });
      fails.delete(ip);
      return true;
    },
    tweefa: () => { const t = twee(); return { aan: !!t, over: t?.backup.length ?? 0 }; },
    /** Nieuwe sleutel klaarzetten; gaat pas in als de eerste code klopt. */
    nieuw2fa(): string {
      const geheim = nieuwGeheim();
      store.set('tweefaNieuw', encrypt(key, geheim));
      return geheim;
    },
    zet2faAan(ip: string, code: string): string[] | null {
      const klaar = store.get<string | null>('tweefaNieuw', null);
      const stap = klaar && stapVan(decrypt(key, klaar), code);
      if (!stap) { mis(ip); return null; }
      const { codes, hashes } = maakBackup();
      store.set('tweefa', { geheim: klaar, stap, backup: hashes });
      store.set('tweefaNieuw', null);
      fails.delete(ip);
      return codes;
    },
    nieuweBackup(): string[] {
      const { codes, hashes } = maakBackup();
      store.set('tweefa', { ...twee()!, backup: hashes });
      return codes;
    },
    login(ip: string, pw: string, code = ''): string | 'code' | null {
      if (!this.verify(ip, pw)) return null;
      if (twee() && (!code || !this.code(ip, code))) return 'code';
      return this.sessie();
    },
    /** Nieuwe sessie: alleen na een goede inlog of een goedgekeurde QR-code. */
    sessie(): string {
      const token = randomBytes(32).toString('base64url');
      purge.run(Date.now());
      ins.run(sha(token), Date.now() + SESSION_DAYS * DAY);
      return token;
    },
    valid(token: string | undefined): boolean {
      if (!token) return false;
      const row = find.get(sha(token)) as { expires: number } | undefined;
      return !!row && row.expires > Date.now();
    },
    /** Wie het dashboard gebruikt, blijft ingelogd: hooguit een keer per dag gaan de 30 dagen opnieuw in. */
    verleng(token: string): boolean {
      const tot = Date.now() + SESSION_DAYS * DAY;
      return store.db.prepare('update sessions set expires = ? where hash = ? and expires < ?').run(tot, sha(token), tot - DAY).changes > 0;
    },
    logout(token: string | undefined) {
      if (token) del.run(sha(token));
    },
    // Widget-sleutel: alleen de hash staat opgeslagen; een nieuwe maken maakt de oude ongeldig.
    newWidgetKey(): string {
      const key = randomBytes(24).toString('base64url');
      store.set('widgetKey', sha(key));
      return key;
    },
    hasWidgetKey: () => store.get<string | null>('widgetKey', null) !== null,
    widgetKey(ip: string, key: string | undefined): boolean {
      const stored = store.get<string | null>('widgetKey', null);
      if (stored && key && timingSafeEqual(Buffer.from(sha(key)), Buffer.from(stored))) return true;
      mis(ip);
      return false;
    },
    maxAge: SESSION_DAYS * 86_400,
  };
}
