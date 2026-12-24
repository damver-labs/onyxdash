import { useEffect, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';

export function Sheet({ title, onClose, children, foot }: { title: string; onClose: () => void; children: ReactNode; foot?: ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="sheet glass" role="dialog" aria-modal="true" aria-label={title}>
        <div className="sheet-head">
          <h2>{title}</h2>
          <button className="icon-btn sm" onClick={onClose} aria-label="Sluiten"><X size={16} /></button>
        </div>
        <div className="sheet-body">{children}</div>
        {foot && <div className="sheet-foot">{foot}</div>}
      </aside>
    </>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} className="switch" onClick={() => onChange(!checked)} />;
}

export function Field({ label, help, children }: { label: string; help?: string; children: ReactNode }) {
  return (
    <label className="field">
      {label}
      {children}
      {help && <span className="help">{help}</span>}
    </label>
  );
}

export function SwitchRow({ label, help, checked, onChange }: { label: string; help?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="row" style={{ justifyContent: 'space-between', gap: 16 }}>
      <div>
        <div style={{ fontWeight: 600, fontSize: 14 }}>{label}</div>
        {help && <div className="faint" style={{ fontSize: 12 }}>{help}</div>}
      </div>
      <Switch checked={checked} onChange={onChange} label={label} />
    </div>
  );
}

export function Range({ value, min, max, step = 1, onChange, onCommit, label }: {
  value: number; min: number; max: number; step?: number; label: string;
  onChange?: (v: number) => void; onCommit?: (v: number) => void;
}) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const pct = ((v - min) / (max - min || 1)) * 100;
  return (
    <input
      type="range" aria-label={label} min={min} max={max} step={step} value={v}
      style={{ ['--v' as string]: `${pct}%` }}
      onChange={(e) => { const n = Number(e.target.value); setV(n); onChange?.(n); }}
      onPointerUp={() => onCommit?.(v)}
      onKeyUp={() => onCommit?.(v)}
    />
  );
}

// Iconen: een naam zoals "proxmox.svg" komt uit dashboard-icons, anders een eigen adres.
export function ServiceIcon({ icon, size = 34 }: { icon?: string; size?: number }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [icon]);
  if (!icon || broken) return <span style={{ width: size, height: size, borderRadius: 10, background: 'var(--accent-soft)', display: 'inline-block', flex: 'none' }} />;
  const src = /^(https?:)?\/\//.test(icon) || icon.startsWith('/')
    ? icon
    : `https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/${icon.endsWith('.png') ? 'png' : 'svg'}/${icon.includes('.') ? icon : `${icon}.svg`}`;
  return <img src={src} alt="" width={size} height={size} loading="lazy" style={{ objectFit: 'contain', flex: 'none' }} onError={() => setBroken(true)} />;
}

// Alleen zichtbaar als er iets mis is: de dienst antwoordt niet, met hoe oud de getoonde stand is.
export function Updated({ at, error }: { at: number | null; error: string | null }) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!error) return;
    const t = setInterval(() => tick((n) => n + 1), 15_000);
    return () => clearInterval(t);
  }, [error]);
  if (!error) return null;
  const s = at ? Math.round((Date.now() - at) / 1000) : 0;
  const age = !at ? '' : s < 120 ? ` · stand van ${s}s geleden` : ` · stand van ${Math.round(s / 60)} min geleden`;
  return <span className="stale" style={{ color: 'var(--err)' }} title={error}>offline{age}</span>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}
