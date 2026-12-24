// Telegram-bots: het dashboard leest de berichten die bij een bot binnenkomen
// (long polling) en kan terugsturen. Eén bot kan maar door één programma tegelijk
// worden uitgelezen; Telegram geeft dan 409 en dat tonen we in de tegel.
import { createHash } from 'node:crypto';
import type { Store } from '../store.ts';
import { json, str, type Ctx, type IntegrationDef, type Settings } from './types.ts';

const api = <T = any>(token: string, method: string, body?: unknown, timeout = 15_000) =>
  json<{ ok: boolean; result: T }>(`https://api.telegram.org/bot${token}/${method}`, { body, timeout }).then((r) => r.result);

function textOf(m: any): string {
  if (m.text) return m.text;
  if (m.caption) return m.caption;
  if (m.photo) return '[foto]';
  if (m.sticker) return `[sticker ${m.sticker.emoji ?? ''}]`.replace(' ]', ']');
  if (m.voice) return '[spraakbericht]';
  if (m.video) return '[video]';
  if (m.document) return `[bestand ${m.document.file_name ?? ''}]`.replace(' ]', ']');
  if (m.location) return '[locatie]';
  return '[bericht]';
}

const chatName = (c: any) => c.title ?? ([c.first_name, c.last_name].filter(Boolean).join(' ') || c.username || String(c.id));

export function makeTelegram(store: Store) {
  const db = store.db;
  const insert = db.prepare('insert into tg (bot, chat, chat_name, sender, text, date, out) values (?, ?, ?, ?, ?, ?, ?)');
  const prune = db.prepare('delete from tg where bot = ? and id < (select coalesce(min(id), 0) from (select id from tg where bot = ? order by id desc limit 2000))');
  const loops = new Map<string, { key: string; stop: AbortController }>();
  const status = new Map<string, string>();

  async function loop(id: string, token: string, signal: AbortSignal) {
    let offset = store.get<number>(`tg-offset-${id}`, 0);
    while (!signal.aborted) {
      try {
        const updates = await api<any[]>(token, 'getUpdates', { offset, timeout: 25, allowed_updates: ['message', 'channel_post'] }, 35_000);
        status.set(id, 'ok');
        for (const u of updates) {
          offset = u.update_id + 1;
          const m = u.message ?? u.channel_post;
          if (!m) continue;
          const sender = m.from ? [m.from.first_name, m.from.last_name].filter(Boolean).join(' ') : chatName(m.chat);
          insert.run(id, m.chat.id, chatName(m.chat), sender, textOf(m), m.date, 0);
        }
        if (updates.length) {
          store.set(`tg-offset-${id}`, offset);
          prune.run(id, id);
        }
      } catch (e) {
        const msg = String((e as Error).message);
        status.set(id, msg.startsWith('409') ? 'Deze bot wordt al door een ander programma uitgelezen' : msg.startsWith('401') ? 'Token klopt niet' : `Fout: ${msg}`);
        await new Promise((r) => setTimeout(r, 30_000));
      }
    }
  }

  // Start of stop pollers zodat ze passen bij de huidige koppelingen.
  function sync(list: { id: string; settings: Settings }[]) {
    const want = new Map(list.map((i) => [i.id, str(i.settings.token)]));
    for (const [id, l] of loops) {
      const token = want.get(id);
      if (!token || createHash('sha256').update(token).digest('hex') !== l.key) {
        l.stop.abort();
        loops.delete(id);
      }
    }
    for (const [id, token] of want) {
      if (!token || loops.has(id)) continue;
      const stop = new AbortController();
      loops.set(id, { key: createHash('sha256').update(token).digest('hex'), stop });
      void loop(id, token, stop.signal);
    }
  }

  const def: IntegrationDef = {
    type: 'telegram',
    label: 'Telegram-bot',
    description: 'Berichten die bij een bot binnenkomen lezen en beantwoorden.',
    fields: [
      { key: 'token', label: 'Bot-token', type: 'password', secret: true, help: 'Krijg je van @BotFather. Eén bot kan maar op één plek tegelijk worden uitgelezen.' },
    ],
    async test(ctx: Ctx) {
      const me = await api<any>(str(ctx.settings.token), 'getMe');
      return `Verbonden met @${me.username}`;
    },
    ops: {
      async chats(_ctx, args) {
        const bots = ((args.bots as string[]) ?? []).filter((b) => typeof b === 'string');
        if (!bots.length) return [];
        const marks = bots.map(() => '?').join(',');
        const rows = db.prepare(`
          select t.bot, t.chat, t.chat_name, t.text, t.date, t.out from tg t
          join (select bot, chat, max(id) id from tg where bot in (${marks}) group by bot, chat) l on l.id = t.id
          order by t.id desc`).all(...bots);
        return { chats: rows, status: Object.fromEntries(bots.map((b) => [b, status.get(b) ?? 'starten…'])) };
      },
      async messages(_ctx, args) {
        return db.prepare('select id, sender, text, date, out from tg where bot = ? and chat = ? order by id desc limit 100')
          .all(str(args.bot), Number(args.chat)).reverse();
      },
    },
  };

  async function send(id: string, settings: Settings, chat: number, text: string) {
    const clean = text.trim().slice(0, 4000);
    if (!clean) throw new Error('Leeg bericht');
    const m = await api<any>(str(settings.token), 'sendMessage', { chat_id: chat, text: clean });
    insert.run(id, chat, chatName(m.chat), 'Jij', clean, m.date, 1);
    return { ok: true };
  }

  return { def, sync, send };
}
