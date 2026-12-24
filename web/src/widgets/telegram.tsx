import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, Bot, Plus, Send } from 'lucide-react';
import { api, op, usePoll } from '../api.ts';
import { Empty, Field } from '../ui/controls.tsx';
import { useApp } from '../app-context.tsx';
import type { WidgetProps } from '../registry.tsx';

type Chat = { bot: string; chat: number; chat_name: string; text: string; date: number; out: number };
type Msg = { id: number; sender: string; text: string; date: number; out: number };

const when = (unix: number) => {
  const d = new Date(unix * 1000);
  return d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' });
};

function AddBot({ onDone, onCancel }: { onDone: (id: string) => void; onCancel: () => void }) {
  const [name, setName] = useState('');
  const [token, setToken] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const { reloadIntegrations } = useApp();
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const t = await api<{ ok: boolean; message: string }>('/integrations/test', { body: { type: 'telegram', settings: { token } } });
      if (!t.ok) { setMsg({ ok: false, text: t.message }); return; }
      const created = await api<{ id: string }>('/integrations', { body: { type: 'telegram', name: name || t.message.replace('Verbonden met ', ''), settings: { token } } });
      await reloadIntegrations();
      onDone(created.id);
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="stack" onSubmit={save} style={{ gap: 10 }}>
      <b>Bot toevoegen</b>
      <Field label="Naam (mag leeg)"><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Bijvoorbeeld Huis-bot" /></Field>
      <Field label="Bot-token" help="Krijg je van @BotFather. Eén bot kan maar op één plek tegelijk worden uitgelezen.">
        <input className="input" type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} required />
      </Field>
      {msg && <div className={msg.ok ? 'chip ok' : 'errbox'}>{msg.text}</div>}
      <div className="row">
        <button className="btn primary small" disabled={busy || !token}>{busy ? 'Controleren…' : 'Toevoegen'}</button>
        <button type="button" className="btn small" onClick={onCancel}>Annuleren</button>
      </div>
    </form>
  );
}

export function TelegramWidget({ widget, update }: WidgetProps) {
  // Eén bot per tegel; oudere tegels hadden een lijst (bots), daarvan telt de eerste.
  const bots: string[] = widget.settings.bot ? [widget.settings.bot] : (widget.settings.bots ?? []).slice(0, 1);
  const { integrations } = useApp();
  const first = integrations.find((i) => bots.includes(i.id));
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<{ bot: string; chat: number; name: string } | null>(null);
  const { data } = usePoll<{ chats: Chat[]; status: Record<string, string> }>(first ? () => op(first.id, 'chats', { bots }) : null, 5, [bots.join(), first?.id]);

  const addBot = (id: string) => { const { bots: _old, ...rest } = widget.settings; update({ ...rest, bot: id }); setAdding(false); };
  if (adding) return <AddBot onDone={addBot} onCancel={() => setAdding(false)} />;
  if (!bots.length || !first) {
    return (
      <Empty>
        <Bot size={28} className="muted" />
        <div>Voeg een Telegram-bot toe om zijn berichten hier te zien.</div>
        <button className="btn primary small" onClick={() => setAdding(true)}><Plus size={14} /> Bot toevoegen</button>
      </Empty>
    );
  }

  const botName = (id: string) => integrations.find((i) => i.id === id)?.name ?? 'bot';
  const problems = Object.entries(data?.status ?? {}).filter(([, v]) => v !== 'ok' && v !== 'starten…');
  const wide = widget.w >= 7;

  const list = (
    <div className="list" style={{ gap: 4, alignContent: 'start' }}>
      {problems.map(([b, v]) => <div key={b} className="errbox" style={{ fontSize: 12.5 }}>{botName(b)}: {v}</div>)}
      {!data?.chats.length && <div className="faint" style={{ fontSize: 13 }}>Nog geen berichten. Stuur je bot een bericht om te beginnen.</div>}
      {data?.chats.map((c) => {
        const on = open?.bot === c.bot && open.chat === c.chat;
        return (
          <button key={`${c.bot}:${c.chat}`} className="card" onClick={() => setOpen({ bot: c.bot, chat: c.chat, name: c.chat_name })}
            style={{ textAlign: 'left', display: 'grid', gap: 2, padding: '9px 11px', background: on ? 'var(--accent-soft)' : undefined, borderColor: on ? 'color-mix(in oklab, var(--accent) 35%, transparent)' : undefined }}>
            <div className="row" style={{ gap: 8 }}>
              <b style={{ flex: 1, minWidth: 0, fontSize: 13.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.chat_name}</b>
              <span className="faint num" style={{ fontSize: 11.5 }}>{when(c.date)}</span>
            </div>
            <div className="muted" style={{ fontSize: 12.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.out ? 'Jij: ' : ''}{c.text}</div>
          </button>
        );
      })}
    </div>
  );

  if (!wide) return open ? <Conversation {...open} back={() => setOpen(null)} /> : list;
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(180px, 34%) 1fr', gap: 12, height: '100%', minHeight: 0 }}>
      <div style={{ overflow: 'auto', minHeight: 0 }}>{list}</div>
      {open ? <Conversation {...open} /> : <Empty>Kies een gesprek.</Empty>}
    </div>
  );
}

function Conversation({ bot, chat, name, back }: { bot: string; chat: number; name: string; back?: () => void }) {
  const { data, reload } = usePoll<Msg[]>(() => op(bot, 'messages', { bot, chat }), 4, [bot, chat]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const end = useRef<HTMLDivElement>(null);
  // Accolades: scrollIntoView geeft in nieuwe Chrome een Promise terug, die React anders als opruimfunctie aanroept.
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [data?.length]);
  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    setErr('');
    try {
      await op(bot, 'send', { chat, text });
      setText('');
      await reload();
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div style={{ display: 'grid', gridTemplateRows: 'auto 1fr auto', gap: 8, height: '100%', minHeight: 0 }}>
      <div className="row" style={{ gap: 8 }}>
        {back && <button className="icon-btn sm" onClick={back} aria-label="Terug"><ArrowLeft size={15} /></button>}
        <b style={{ fontSize: 14 }}>{name}</b>
      </div>
      <div style={{ overflow: 'auto', minHeight: 0, display: 'grid', gap: 6, alignContent: 'start', paddingRight: 2 }}>
        {data?.map((m) => (
          <div key={m.id} style={{ justifySelf: m.out ? 'end' : 'start', maxWidth: '82%', padding: '7px 11px', borderRadius: 14, fontSize: 13.5, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere',
            background: m.out ? 'var(--accent)' : 'var(--vlak, rgba(255,255,255,.07))', color: m.out ? 'var(--on-accent)' : 'var(--fg)' }}>
            {m.text}
            <div style={{ fontSize: 10.5, opacity: 0.6, textAlign: 'right' }} className="num">{when(m.date)}</div>
          </div>
        ))}
        <div ref={end} />
      </div>
      <form className="row" onSubmit={send} style={{ gap: 6 }}>
        <input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Typ een antwoord…" aria-label="Antwoord" style={{ borderRadius: 999 }} maxLength={4000} />
        <button className="icon-btn on" disabled={busy || !text.trim()} aria-label="Versturen"><Send size={16} /></button>
      </form>
      {err && <div className="errbox">{err}</div>}
    </div>
  );
}

