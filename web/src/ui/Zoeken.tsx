// Zoekvenster (Ctrl K): je links, pagina's en tegels.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowUpRight, Search } from 'lucide-react';
import type { Layout } from '../api.ts';
import { widgetDef } from '../registry.tsx';
import { ServiceIcon } from '../ui/controls.tsx';
import type { LinkItem } from '../widgets/links.tsx';

type Rij = { naam: string; sub: string; ico: ReactNode; doe: () => void; soort: 'Openen' | 'Pagina’s' | 'Tegels'; zoek: string };

export function Zoeken({ layout, naarPagina, onClose }: { layout: Layout; naarPagina: (id: string) => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const [nu, setNu] = useState(0);
  const dlg = useRef<HTMLDialogElement>(null);
  useEffect(() => { dlg.current?.showModal(); }, []);

  const alles = useMemo<Rij[]>(() => {
    const links = layout.pages.flatMap((p) => p.widgets.filter((w) => w.type === 'links').flatMap((w) => (w.settings.items ?? []) as LinkItem[]));
    const host = (u: string) => { try { return new URL(u).host; } catch { return u; } };
    return [
      ...layout.pages.map((p): Rij => ({ soort: 'Pagina’s', naam: p.name, sub: `${p.widgets.length} tegels`, ico: null, zoek: p.name, doe: () => naarPagina(p.id) })),
      ...links.map((l): Rij => ({ soort: 'Openen', naam: l.name, sub: host(l.href), ico: <span className="logo"><ServiceIcon icon={l.icon} size={22} /></span>, zoek: `${l.name} ${l.description ?? ''} ${l.href}`, doe: () => window.open(l.href, '_blank', 'noopener') })),
      ...layout.pages.flatMap((p) => p.widgets.filter((w) => w.type !== 'links').map((w): Rij => {
        const naam = w.title ?? widgetDef(w.type)?.label ?? w.type;
        return { soort: 'Tegels', naam, sub: p.name, ico: null, zoek: naam, doe: () => naarPagina(p.id) };
      })),
    ];
  }, [layout, naarPagina]);

  const v = q.trim().toLowerCase();
  const uit = (v ? alles.filter((r) => r.zoek.toLowerCase().includes(v)) : alles.filter((r) => r.soort !== 'Tegels'))
    .sort((a, b) => Number(b.naam.toLowerCase().startsWith(v)) - Number(a.naam.toLowerCase().startsWith(v)));
  const soorten = (v && !uit.some((r) => r.soort === 'Pagina’s' && r.naam.toLowerCase().startsWith(v)) ? ['Openen', 'Pagina’s', 'Tegels'] : v ? ['Pagina’s', 'Openen', 'Tegels'] : ['Pagina’s', 'Openen']) as Rij['soort'][];
  const rijen = soorten.flatMap((s) => uit.filter((r) => r.soort === s).slice(0, 12));
  const kies = (r?: Rij) => { if (!r) return; onClose(); r.doe(); };

  return (
    <dialog ref={dlg} className="venster" aria-label="Zoeken" onClose={onClose} onClick={(e) => e.target === dlg.current && onClose()}>
      <div className="zoekveld">
        <Search size={20} />
        <input type="search" autoFocus autoComplete="off" placeholder="App, pagina of tegel" aria-label="Zoeken" value={q}
          onChange={(e) => { setQ(e.target.value); setNu(0); }}
          onKeyDown={(e) => {
            const n = rijen.length;
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (n) setNu((nu + (e.key === 'ArrowDown' ? 1 : n - 1)) % n); }
            else if (e.key === 'Enter') { e.preventDefault(); kies(rijen[nu]); }
            else if (e.key === 'Escape') { e.preventDefault(); onClose(); } // anders wist de eerste Esc alleen de tekst
          }} />
      </div>
      <div className="uitkomst">
        {rijen.map((r, i) => (
          <div key={`${r.soort}${r.naam}${i}`}>
            {r.soort !== rijen[i - 1]?.soort && <h3>{r.soort}</h3>}
            <button className={`rij${i === nu ? ' aan' : ''}`} ref={(el) => { if (el && i === nu) el.scrollIntoView({ block: 'nearest' }); }} onClick={() => kies(r)}>
              {r.ico}<span className="tekst"><b>{r.naam}</b><small>{r.sub}</small></span>{r.soort === 'Openen' && <ArrowUpRight size={17} />}
            </button>
          </div>
        ))}
        {!rijen.length && <p className="niets">Niets gevonden voor “{q.trim()}”</p>}
      </div>
    </dialog>
  );
}
