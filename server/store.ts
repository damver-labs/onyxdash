// Alle opslag in één SQLite-bestand (ingebouwd in Node 24, geen extra pakket).
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

export type Store = ReturnType<typeof openStore>;

export function openStore(dir: string) {
  mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(join(dir, 'dashboard.db'));
  db.exec(`
    pragma journal_mode = wal;
    create table if not exists kv (k text primary key, v text not null);
    create table if not exists sessions (hash text primary key, expires integer not null);
    create table if not exists tg (
      id integer primary key autoincrement,
      bot text not null, chat integer not null, chat_name text not null,
      sender text not null, text text not null, date integer not null, out integer not null default 0
    );
    create index if not exists tg_chat on tg (bot, chat, id);
  `);

  const getQ = db.prepare('select v from kv where k = ?');
  const setQ = db.prepare('insert into kv (k, v) values (?, ?) on conflict (k) do update set v = excluded.v');

  return {
    db,
    get<T>(k: string, fallback: T): T {
      const row = getQ.get(k) as { v: string } | undefined;
      return row ? (JSON.parse(row.v) as T) : fallback;
    },
    set(k: string, v: unknown) {
      setQ.run(k, JSON.stringify(v));
    },
  };
}
