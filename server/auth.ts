// Eén beheerder. Het wachtwoord kies je zelf bij de eerste start in de browser.
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { Store } from './store.ts';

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

export function makeAuth(store: Store) {
  const ins = store.db.prepare('insert into sessions (hash, expires) values (?, ?)');
  const find = store.db.prepare('select expires from sessions where hash = ?');
  const del = store.db.prepare('delete from sessions where hash = ?');
  const purge = store.db.prepare('delete from sessions where expires < ?');

  // Mislukte inlogpogingen per IP: na 5 in 15 minuten even dicht.
  const fails = new Map<string, number[]>();

  return {
    hasAdmin: () => store.get<string | null>('admin', null) !== null,
    setAdmin: (pw: string) => store.set('admin', hashPassword(pw)),
    blocked(ip: string) {
      const recent = (fails.get(ip) ?? []).filter((t) => t > Date.now() - 15 * 60_000);
      fails.set(ip, recent);
      return recent.length >= 5;
    },
    verify(ip: string, pw: string): boolean {
      const stored = store.get<string | null>('admin', null);
      if (!stored || !checkPassword(pw, stored)) {
        fails.set(ip, [...(fails.get(ip) ?? []), Date.now()]);
        return false;
      }
      fails.delete(ip);
      return true;
    },
    login(ip: string, pw: string): string | null {
      if (!this.verify(ip, pw)) return null;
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
      fails.set(ip, [...(fails.get(ip) ?? []), Date.now()]);
      return false;
    },
    maxAge: SESSION_DAYS * 86_400,
  };
}
