import { api, usePoll } from '../api.ts';
import { Empty, ServiceIcon } from '../ui/controls.tsx';
import type { WidgetProps } from '../registry.tsx';

export type LinkItem = { name: string; href: string; icon?: string; description?: string; check?: boolean; ping?: string };

export function LinksWidget({ widget, editing }: WidgetProps) {
  const items: LinkItem[] = widget.settings.items ?? [];
  const anyCheck = items.some((i) => i.check);
  const { data } = usePoll<({ up: boolean; ms: number } | null)[]>(anyCheck ? () => api(`/ping/${widget.id}`) : null, 60, [widget.id, JSON.stringify(items)]);
  if (!items.length) return <Empty>Nog geen links. Voeg ze toe via het tandwiel.</Empty>;
  const compact = widget.settings.style === 'compact';
  return (
    <div className={`lnk-grid${compact ? ' compact' : ''}`} style={{ display: 'grid', gap: 8, gridTemplateColumns: compact ? 'repeat(auto-fill, minmax(120px, 1fr))' : 'repeat(auto-fill, minmax(210px, 1fr))' }}>
      {items.map((it, i) => {
        const st = data?.[i];
        return (
          <a
            key={i}
            href={it.href}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => editing && e.preventDefault()}
            className="card lnk"
            style={{ display: 'flex', alignItems: 'center', gap: 12, padding: compact ? '9px 11px' : '11px 13px', transition: 'border-color .2s, background .2s' }}
            onMouseEnter={(e) => (e.currentTarget.style.borderColor = 'var(--line-strong)')}
            onMouseLeave={(e) => (e.currentTarget.style.borderColor = '')}
          >
            <ServiceIcon icon={it.icon} size={compact ? 24 : 34} />
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontWeight: 650, fontSize: 14, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{it.name}</div>
              {!compact && it.description && <div className="faint" style={{ fontSize: 12.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{it.description}</div>}
            </div>
            {it.check && (
              <span title={st ? (st.up ? `Online, ${st.ms} ms` : 'Niet bereikbaar') : 'Controleren…'} className={`dot ${st ? (st.up ? 'ok' : 'err') : ''}`} />
            )}
          </a>
        );
      })}
    </div>
  );
}
