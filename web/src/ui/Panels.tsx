import { useEffect, useState } from 'react';
import { ArrowLeft, Check, LogOut, Pencil, Plus, Radar, RefreshCw, Trash2 } from 'lucide-react';
import { api, op, type Integration, type IntegrationType, type Theme } from '../api.ts';
import { useApp } from '../app-context.tsx';
import { Field, Sheet, SwitchRow } from './controls.tsx';
import { TweefaBlok } from './Tweefa.tsx';

/* ---------- Koppelingen ---------- */

export function IntegrationsPanel({ onClose, startType }: { onClose: () => void; startType?: string }) {
  const { integrations, meta, reloadIntegrations } = useApp();
  const [edit, setEdit] = useState<{ type: IntegrationType; item?: Integration } | null>(() => {
    const t = startType && meta.find((m) => m.type === startType);
    return t ? { type: t } : null;
  });
  const [picking, setPicking] = useState(false);
  const [status, setStatus] = useState<Record<string, { ok: boolean; message: string }> | null>(null);
  const check = (fresh = false) => { setStatus(null); api(`/integrations/status${fresh ? '?fresh=1' : ''}`).then(setStatus).catch(() => setStatus({})); };
  useEffect(() => { if (!edit) check(); }, [edit, integrations]);
  const bad = status ? integrations.filter((i) => status[i.id] && !status[i.id].ok).length : 0;

  if (edit) return <IntegrationForm type={edit.type} item={edit.item} onBack={() => setEdit(null)} onClose={onClose} onSaved={async () => { await reloadIntegrations(); setEdit(null); }} />;

  return (
    <Sheet title="Koppelingen" onClose={onClose}>
      <div className="stack">
        <p className="muted" style={{ margin: 0, fontSize: 13.5 }}>Hier verbind je het dashboard met je apparaten en diensten. Wachtwoorden en tokens worden versleuteld bewaard en zijn hierna niet meer zichtbaar.</p>
        {integrations.length > 0 && (
          <div className="row" style={{ gap: 8, fontSize: 13 }}>
            <span style={{ flex: 1 }}>{!status ? <span className="faint">Controleren…</span>
              : bad ? <><b style={{ color: 'var(--warn)' }}>{bad} {bad === 1 ? 'heeft' : 'hebben'} actie nodig</b> <span className="faint">· {integrations.length - bad} werken</span></>
              : <span style={{ color: 'var(--ok)' }}>Alle {integrations.length} werken</span>}</span>
            <button className="icon-btn sm" aria-label="Opnieuw controleren" onClick={() => check(true)} disabled={!status}><RefreshCw size={14} /></button>
          </div>
        )}
        {integrations.map((i) => {
          const t = meta.find((m) => m.type === i.type);
          const st = status?.[i.id];
          return (
            <div key={i.id} className="card row" style={{ gap: 10 }}>
              <span className={`dot ${!st ? '' : st.ok ? 'ok' : 'warn'}`} title={st?.message} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <b style={{ fontSize: 14 }}>{i.name}</b>
                <div className="faint" style={{ fontSize: 12 }}>{t?.label ?? i.type}</div>
                {st && !st.ok && <div style={{ fontSize: 12, color: 'var(--warn)' }}>{st.message}</div>}
              </div>
              <button className="icon-btn sm" aria-label={`${i.name} bewerken`} onClick={() => t && setEdit({ type: t, item: i })}><Pencil size={14} /></button>
            </div>
          );
        })}
        {!integrations.length && <div className="faint">Nog geen koppelingen.</div>}
        <Discover onDone={reloadIntegrations} />
        <AlertsCard bots={integrations.filter((i) => i.type === 'telegram')} />
        {picking ? (
          <div className="gallery">
            {meta.map((m) => (
              <button key={m.type} onClick={() => setEdit({ type: m })}><b>{m.label}</b><span>{m.description}</span></button>
            ))}
          </div>
        ) : (
          <button className="btn primary" onClick={() => setPicking(true)}><Plus size={15} /> Koppeling toevoegen</button>
        )}
      </div>
    </Sheet>
  );
}

// Meldingen via Telegram als een dienst uitvalt of terugkomt, of als een back-up mislukt.
function AlertsCard({ bots }: { bots: Integration[] }) {
  const [a, setA] = useState<{ enabled: boolean; bot?: string; chat?: number; backups?: boolean } | null>(null);
  const [chats, setChats] = useState<{ bot: string; chat: number; chat_name: string }[]>([]);
  const [msg, setMsg] = useState('');
  useEffect(() => { api('/alerts').then(setA).catch(() => setA({ enabled: false })); }, []);
  useEffect(() => {
    if (!bots.length) return;
    op(bots[0].id, 'chats', { bots: bots.map((b) => b.id) }).then((r: any) => setChats(r.chats ?? [])).catch(() => setChats([]));
  }, [bots.map((b) => b.id).join()]);
  if (!a) return null;
  const save = async (n: typeof a) => {
    setMsg('');
    try { await api('/alerts', { method: 'PUT', body: n }); setA(n); setMsg('Opgeslagen.'); } catch (e) { setMsg((e as Error).message); }
  };
  const bot = a.bot ?? bots[0]?.id;
  const mine = chats.filter((c) => c.bot === bot);
  return (
    <div className="card stack" style={{ gap: 10 }}>
      <div>
        <b style={{ fontSize: 14 }}>Meldingen via Telegram</b>
        <div className="faint" style={{ fontSize: 12 }}>Een bericht als een koppeling of gecontroleerde link 5 minuten onbereikbaar is, als hij terugkomt, en als een Proxmox-back-up mislukt. Alleen de naam, geen adressen.</div>
      </div>
      {!bots.length ? <div className="faint" style={{ fontSize: 13 }}>Voeg eerst een Telegram-bot toe als koppeling.</div> : (
        <>
          <div className="row" style={{ gap: 8 }}>
            <select className="input" value={bot ?? ''} onChange={(e) => setA({ ...a, bot: e.target.value, chat: undefined })} aria-label="Bot">
              {bots.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
            <select className="input" value={a.chat ?? ''} onChange={(e) => setA({ ...a, bot, chat: Number(e.target.value) || undefined })} aria-label="Gesprek">
              <option value="">{mine.length ? 'Kies een gesprek…' : 'Stuur de bot eerst een bericht'}</option>
              {mine.map((c) => <option key={c.chat} value={c.chat}>{c.chat_name}</option>)}
            </select>
          </div>
          <SwitchRow label="Meldingen aan" checked={a.enabled} onChange={(v) => save({ ...a, bot, enabled: v })} />
          <SwitchRow label="Ook mislukte back-ups melden" checked={a.backups !== false} onChange={(v) => save({ ...a, bot, backups: v })} />
          <div className="row" style={{ gap: 8 }}>
            <button className="btn small" onClick={() => save({ ...a, bot })}>Opslaan</button>
            <button className="btn small" disabled={!a.enabled} onClick={async () => { setMsg(''); try { await api('/alerts/test', { body: {} }); setMsg('Testmelding verstuurd.'); } catch (e) { setMsg((e as Error).message); } }}>Testmelding</button>
          </div>
        </>
      )}
      {msg && <div className="faint" style={{ fontSize: 12.5 }}>{msg}</div>}
    </div>
  );
}

type Found = { type: string; host: string; label: string; status: 'bekend' | 'nieuw' | 'verplaatst'; id?: string; name?: string; from?: string };

// Zoekt bekende diensten in het netwerk en voegt ze toe of zet een veranderd adres goed.
function Discover({ onDone }: { onDone: () => Promise<void> }) {
  const [res, setRes] = useState<{ results: Found[]; subnets: string[]; log: { at: number; name: string; from: string; to: string }[] } | null>(null);
  const [pick, setPick] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const key = (f: Found) => `${f.type}|${f.host}`;

  const run = async () => {
    setBusy('zoeken'); setMsg('');
    try {
      const r = await api('/discover', { body: { fresh: true } });
      setRes(r);
      setPick(new Set(r.results.filter((f: Found) => f.status !== 'bekend').map(key)));
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(''); }
  };
  const applyPicked = async () => {
    if (!res) return;
    setBusy('toevoegen');
    try {
      const items = res.results.filter((f) => pick.has(key(f))).map((f) => ({ type: f.type, host: f.host, id: f.status === 'verplaatst' ? f.id : undefined }));
      const r = await api('/discover/apply', { body: { items } });
      setMsg(`${r.added} toegevoegd, ${r.moved} adres${r.moved === 1 ? '' : 'sen'} bijgewerkt. Vul bij nieuwe koppelingen nog de sleutel of het wachtwoord in.`);
      setRes(null);
      await onDone();
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(''); }
  };

  const todo = res?.results.filter((f) => f.status !== 'bekend') ?? [];
  return (
    <div className="card stack" style={{ gap: 10 }}>
      <div className="row" style={{ gap: 10 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <b style={{ fontSize: 14 }}>Zoeken in je netwerk</b>
          <div className="faint" style={{ fontSize: 12 }}>Vindt je diensten en hun IP-adres. Verandert een adres, dan zet het dashboard dat elk uur zelf goed.</div>
        </div>
        <button className="btn small" onClick={run} disabled={!!busy}><Radar size={14} /> {busy === 'zoeken' ? 'Zoeken… (±20 s)' : 'Zoeken'}</button>
      </div>
      {res && (
        <div className="stack" style={{ gap: 6 }}>
          {res.results.map((f) => (
            <label key={key(f)} className="row" style={{ gap: 9, fontSize: 13.5, opacity: f.status === 'bekend' ? 0.6 : 1 }}>
              <input type="checkbox" disabled={f.status === 'bekend'} checked={pick.has(key(f))}
                onChange={(e) => setPick((s) => { const n = new Set(s); e.target.checked ? n.add(key(f)) : n.delete(key(f)); return n; })} />
              <span style={{ flex: 1, minWidth: 0 }}><b>{f.label}</b> <span className="faint num">{f.host}</span></span>
              <span className={`chip ${f.status === 'nieuw' ? 'ok' : f.status === 'verplaatst' ? 'warn' : ''}`}>
                {f.status === 'bekend' ? 'al gekoppeld' : f.status === 'nieuw' ? 'nieuw' : `was ${f.from}`}
              </span>
            </label>
          ))}
          {!res.results.length && <div className="faint" style={{ fontSize: 13 }}>Niets gevonden in {res.subnets.map((s) => `${s}.x`).join(', ') || 'je netwerk'}.</div>}
          {todo.length > 0 && <button className="btn primary small" onClick={applyPicked} disabled={!!busy || !pick.size}><Plus size={14} /> {pick.size} toevoegen of bijwerken</button>}
        </div>
      )}
      {res && res.log.length > 0 && (
        <div className="faint" style={{ fontSize: 12 }}>
          Zelf bijgewerkt: {res.log.slice(0, 3).map((l) => `${l.name} ${l.from} → ${l.to}`).join(' · ')}
        </div>
      )}
      {msg && <div className="muted" style={{ fontSize: 13 }}>{msg}</div>}
    </div>
  );
}

function IntegrationForm({ type, item, onBack, onClose, onSaved }: { type: IntegrationType; item?: Integration; onBack: () => void; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(item?.name ?? type.label);
  const [s, setS] = useState<Record<string, string | boolean>>(() => {
    const init: Record<string, string | boolean> = {};
    for (const f of type.fields) init[f.key] = f.secret ? '' : (item?.settings[f.key] ?? (f.type === 'checkbox' ? false : ''));
    return init;
  });
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);

  const test = async () => {
    setBusy(true);
    setResult(null);
    try {
      setResult(await api('/integrations/test', { body: { id: item?.id, type: type.type, settings: s } }));
    } catch (e) {
      setResult({ ok: false, message: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  const save = async () => {
    setBusy(true);
    try {
      if (item) await api(`/integrations/${item.id}`, { method: 'PUT', body: { name, settings: s } });
      else await api('/integrations', { body: { type: type.type, name, settings: s } });
      onSaved();
    } catch (e) {
      setResult({ ok: false, message: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  const del = async () => {
    await api(`/integrations/${item!.id}`, { method: 'DELETE' });
    onSaved();
  };

  return (
    <Sheet
      title={item ? item.name : type.label}
      onClose={onClose}
      foot={
        <>
          {item && (confirmDel ? <button className="btn danger" onClick={del}>Ja, verwijderen</button> : <button className="btn danger" onClick={() => setConfirmDel(true)}><Trash2 size={15} /></button>)}
          <span style={{ flex: 1 }} />
          <button className="btn" onClick={test} disabled={busy}>Testen</button>
          <button className="btn primary" onClick={save} disabled={busy}>Opslaan</button>
        </>
      }
    >
      <div className="stack">
        <button className="btn small" style={{ justifySelf: 'start' }} onClick={onBack}><ArrowLeft size={14} /> Terug</button>
        <p className="muted" style={{ margin: 0, fontSize: 13.5 }}>{type.description}</p>
        <Field label="Naam"><input className="input" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /></Field>
        {type.fields.map((f) =>
          f.type === 'checkbox' ? (
            <SwitchRow key={f.key} label={f.label} help={f.help} checked={!!s[f.key]} onChange={(v) => setS({ ...s, [f.key]: v })} />
          ) : (
            <Field key={f.key} label={f.label} help={f.secret && item?.secretsSet.includes(f.key) ? 'Opgeslagen. Laat leeg om zo te houden.' : f.help}>
              <input
                className="input"
                type={f.type === 'password' ? 'password' : f.type === 'url' ? 'url' : 'text'}
                autoComplete={f.secret ? 'new-password' : 'off'}
                placeholder={f.secret && item?.secretsSet.includes(f.key) ? '••••••••' : f.placeholder}
                value={String(s[f.key] ?? '')}
                onChange={(e) => setS({ ...s, [f.key]: e.target.value })}
              />
            </Field>
          ),
        )}
        {result && <div className={result.ok ? 'chip ok' : 'errbox'} style={{ justifySelf: 'start' }}>{result.ok && <Check size={13} />} {result.message}</div>}
      </div>
    </Sheet>
  );
}

/* ---------- Naam en account ---------- */

export function AppearancePanel({ theme, onChange, onClose }: { theme: Theme; onChange: (t: Theme) => void; onClose: () => void }) {
  const set = <K extends keyof Theme>(k: K, v: Theme[K]) => onChange({ ...theme, [k]: v });
  const [pw, setPw] = useState({ current: '', next: '' });
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);

  return (
    <Sheet title="Instellingen" onClose={onClose}>
      <div className="stack">
        <Field label="Naam van het dashboard"><input className="input" value={theme.name} maxLength={40} placeholder="OnyxDash" onChange={(e) => set('name', e.target.value)} /></Field>
        <div className="section-t">Wachtwoord wijzigen</div>
        <form className="stack" style={{ gap: 10 }} onSubmit={async (e) => {
          e.preventDefault();
          try {
            await api('/password', { body: pw });
            setPwMsg({ ok: true, text: 'Wachtwoord gewijzigd' });
            setPw({ current: '', next: '' });
          } catch (x) {
            setPwMsg({ ok: false, text: (x as Error).message });
          }
        }}>
          <input className="input" type="password" autoComplete="current-password" placeholder="Huidig wachtwoord" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} />
          <input className="input" type="password" autoComplete="new-password" placeholder="Nieuw wachtwoord (minstens 10 tekens)" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} />
          {pwMsg && <div className={pwMsg.ok ? 'chip ok' : 'errbox'} style={{ justifySelf: 'start' }}>{pwMsg.text}</div>}
          <button className="btn small" style={{ justifySelf: 'start' }} disabled={!pw.current || pw.next.length < 10}>Wijzigen</button>
        </form>
        <div className="section-t">Inloggen in twee stappen (2FA)</div>
        <TweefaBlok />
        <button className="btn small" style={{ justifySelf: 'start', marginTop: 8 }} onClick={async () => { await api('/auth/logout', { body: {} }); location.reload(); }}>
          <LogOut size={14} /> Uitloggen
        </button>
      </div>
    </Sheet>
  );
}
