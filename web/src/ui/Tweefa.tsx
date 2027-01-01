// 2FA instellen, een nieuwe telefoon koppelen en backupcodes maken. Gebruikt na het inloggen en bij Instellingen.
import { useEffect, useState, type ReactNode } from 'react';
import { Copy, Download } from 'lucide-react';
import { renderSVG } from 'uqr';
import { api } from '../api.ts';

const code = { autoComplete: 'one-time-code', autoCapitalize: 'off', autoCorrect: 'off', spellCheck: false, maxLength: 12, required: true, className: 'input' } as const;

export function CodeVeld({ value, onChange, focus = true }: { value: string; onChange: (v: string) => void; focus?: boolean }) {
  return <input {...code} autoFocus={focus} placeholder="Code uit je app, of een backupcode" aria-label="Code" value={value} onChange={(e) => onChange(e.target.value)} />;
}

export function Codes({ codes, klaar }: { codes: string[]; klaar: () => void }) {
  const [gekopieerd, setGekopieerd] = useState(false);
  const tekst = `Backupcodes voor ${location.host}\r\nGemaakt op ${new Date().toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' })}\r\n\r\n${codes.join('\r\n')}\r\n\r\nElke code werkt één keer, in plaats van de code uit je app.\r\nBewaar dit bestand op een veilige plek, niet alleen op je telefoon.\r\n`;
  const download = () => {
    const url = URL.createObjectURL(new Blob([tekst], { type: 'text/plain;charset=utf-8' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `backupcodes-${location.hostname}.txt` });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  return (
    <div className="stack">
      <p className="muted" style={{ margin: 0 }}>Ben je je telefoon kwijt, dan log je hiermee in. Elke code werkt één keer. Je ziet ze alleen nu.</p>
      <ul className="codes">{codes.map((c) => <li key={c}>{c}</li>)}</ul>
      <button type="button" className="btn primary" onClick={download}><Download size={15} /> Downloaden als txt</button>
      <button type="button" className="btn" onClick={() => void navigator.clipboard.writeText(codes.join('\n')).then(() => setGekopieerd(true))}><Copy size={15} /> {gekopieerd ? 'Gekopieerd' : 'Kopiëren'}</button>
      <button type="button" className="btn" onClick={klaar}>Ik heb ze bewaard</button>
    </div>
  );
}

function Formulier({ doe, knop, uit, children }: { doe: () => Promise<void>; knop: string; uit?: boolean; children: ReactNode }) {
  const [fout, setFout] = useState('');
  const [bezig, setBezig] = useState(false);
  return (
    <form className="stack" onSubmit={async (e) => {
      e.preventDefault();
      setBezig(true); setFout('');
      try { await doe(); } catch (x) { setFout((x as Error).message); } finally { setBezig(false); }
    }}>
      {children}
      {fout && <div className="errbox" role="alert">{fout}</div>}
      <button className="btn primary" disabled={bezig || uit}>{knop}</button>
    </form>
  );
}

/** aan: 2FA staat al aan; dan is ook een geldige code nodig om een andere telefoon te koppelen. */
export function Instellen({ aan, klaar, later }: { aan: boolean; klaar: () => void; later?: () => void }) {
  const straks = later && <button type="button" className="btn" onClick={later}>Later</button>;
  const [pw, setPw] = useState('');
  const [c, setC] = useState('');
  const [sleutel, setSleutel] = useState<{ geheim: string; uri: string } | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  if (codes) return <Codes codes={codes} klaar={klaar} />;
  if (!sleutel) return (
    <><Formulier key="ww" knop="Verder" uit={!pw || (aan && !c)} doe={async () => { setSleutel(await api('/2fa/nieuw', { body: { password: pw, code: c } })); setC(''); setPw(''); }}>
      <p className="muted" style={{ margin: 0 }}>Vul eerst je wachtwoord in. Daarna koppel je een app die codes maakt, zoals 1Password.</p>
      <input className="input" type="password" autoFocus autoComplete="current-password" placeholder="Wachtwoord" aria-label="Wachtwoord" value={pw} onChange={(e) => setPw(e.target.value)} />
      {aan && <CodeVeld value={c} onChange={setC} focus={false} />}
    </Formulier>{straks}</>
  );
  return (
    <><Formulier key="qr" knop="2FA aanzetten" uit={c.trim().length < 6} doe={async () => setCodes((await api<{ codes: string[] }>('/2fa/aan', { body: { code: c } })).codes)}>
      <p className="muted" style={{ margin: 0 }}>Scan deze code met je app en vul de 6 cijfers in die je dan ziet.</p>
      <div className="qr" role="img" aria-label="QR-code voor je app" dangerouslySetInnerHTML={{ __html: renderSVG(sleutel.uri, { border: 2 }) }} />
      <a className="btn" href={sleutel.uri}>Openen in de app op dit toestel</a>
      <details><summary>Scannen lukt niet</summary><p className="muted">Typ deze sleutel over in je app:</p><code className="sleutel">{sleutel.geheim.match(/.{4}/g)!.join(' ')}</code></details>
      <input {...code} autoFocus inputMode="numeric" placeholder="6 cijfers" aria-label="Code uit je app" value={c} onChange={(e) => setC(e.target.value)} />
    </Formulier>{straks}</>
  );
}

/** Blok bij Instellingen. */
export function TweefaBlok() {
  const [st, setSt] = useState<{ aan: boolean; over: number } | null>(null);
  const [wat, setWat] = useState<'' | 'telefoon' | 'backup'>('');
  const [c, setC] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);
  const laad = () => { setWat(''); setCodes(null); setC(''); void api<{ tweefa: { aan: boolean; over: number } }>('/auth/state').then((s) => setSt(s.tweefa)); };
  useEffect(laad, []);
  if (!st) return null;
  if (codes) return <Codes codes={codes} klaar={laad} />;
  if (wat === 'telefoon') return <Instellen aan={st.aan} klaar={laad} />;
  if (wat === 'backup') return (
    <Formulier knop="Nieuwe codes maken" uit={!c} doe={async () => setCodes((await api<{ codes: string[] }>('/2fa/backup', { body: { code: c } })).codes)}>
      <p className="muted" style={{ margin: 0 }}>Je oude backupcodes werken daarna niet meer.</p>
      <CodeVeld value={c} onChange={setC} />
    </Formulier>
  );
  return (
    <div className="stack">
      <p className="muted" style={{ margin: 0 }}>{st.aan ? `Staat aan. Je hebt nog ${st.over} van de 10 backupcodes.` : 'Staat nog uit.'}</p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="btn small" onClick={() => setWat('telefoon')}>{st.aan ? 'Andere telefoon koppelen' : '2FA aanzetten'}</button>
        {st.aan && <button type="button" className="btn small" onClick={() => setWat('backup')}>Nieuwe backupcodes</button>}
      </div>
    </div>
  );
}
