import { useCallback, useEffect, useRef, useState } from 'react';

export type Field = { key: string; label: string; type: 'text' | 'url' | 'password' | 'checkbox'; secret?: boolean; placeholder?: string; help?: string };
export type IntegrationType = { type: string; label: string; description: string; fields: Field[] };
export type Integration = { id: string; type: string; name: string; settings: Record<string, string | boolean>; secretsSet: string[] };

export type Widget = { id: string; type: string; title?: string; x: number; y: number; w: number; h: number; settings: Record<string, any> };
// mobile: volgorde van tegel-id's op de telefoon; mobileHidden: tegels die op de telefoon niet getoond worden.
export type Pil = { id: string; soort: 'online' | 'server' | 'ha'; integration?: string; entity?: string; naam?: string; kant?: 'links' | 'midden' | 'rechts' };
// De kop bovenaan de pagina: wat er groot staat en welke pillen ernaast.
export type Kop = { titel: 'klok' | 'stand' | 'naam'; weer?: boolean; place?: string; lat?: number; lon?: number; pillen: Pil[] };
export type Page = { id: string; name: string; widgets: Widget[]; mobile?: string[]; mobileHidden?: string[]; kop?: Kop };
export type Theme = { accent: string; background: string; blur: number; glass: number; radius: number; wallpaper: string; name: string };
export type Layout = { version: 1; theme: Theme; pages: Page[] };

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method: opts.method ?? (opts.body === undefined ? 'GET' : 'POST'),
    headers: opts.body === undefined ? {} : { 'content-type': 'application/json' },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    credentials: 'same-origin',
  });
  const data = res.headers.get('content-type')?.includes('json') ? await res.json() : null;
  if (res.status === 401 && !path.startsWith('/auth/')) window.dispatchEvent(new Event('dd-logout'));
  if (!res.ok) throw new ApiError(res.status, data?.error ?? `Fout ${res.status}`);
  return data as T;
}

export const op = <T = any>(integration: string, name: string, args: Record<string, unknown> = {}) =>
  api<T>('/op', { body: { integration, op: name, args } });

// Haalt gegevens op en ververst ze; stopt als het tabblad niet zichtbaar is.
// Een tegel die al gegevens heeft, toont pas "offline" als het verversen een minuut lang blijft mislukken;
// tot die tijd probeert hij het elke 5 s opnieuw. Een herstart of een korte hapering zie je dus niet.
const STALE_AFTER = 60_000, RETRY = 5_000;

export function usePoll<T>(fn: (() => Promise<T>) | null, seconds: number, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [at, setAt] = useState<number | null>(null);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const has = useRef(false), firstFail = useRef<number | null>(null), retry = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const load = useCallback(async () => {
    if (!fnRef.current) return;
    clearTimeout(retry.current);
    try {
      setData(await fnRef.current());
      has.current = true; firstFail.current = null;
      setError(null);
      setAt(Date.now());
    } catch (e) {
      const now = Date.now();
      firstFail.current ??= now;
      if (!has.current || now - firstFail.current >= STALE_AFTER) setError((e as Error).message);
      else retry.current = setTimeout(() => { if (!document.hidden) void load(); }, RETRY);
    }
  }, []);

  useEffect(() => {
    setData(null);
    setError(null);
    has.current = false; firstFail.current = null;
    if (!fn) return;
    void load();
    const t = setInterval(() => { if (!document.hidden) void load(); }, Math.max(2, seconds) * 1000);
    const vis = () => { if (!document.hidden) void load(); };
    document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(t); clearTimeout(retry.current); document.removeEventListener('visibilitychange', vis); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return { data, error, at, reload: load };
}

export const uid = () => Math.random().toString(36).slice(2, 10);

export const fmtBytes = (b: number) => {
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (b >= 1024 && i < u.length - 1) { b /= 1024; i++; }
  return `${b < 10 && i ? b.toFixed(1) : Math.round(b)} ${u[i]}`;
};

export const fmtRate = (bytesPerSec: number) => {
  const mbit = (bytesPerSec * 8) / 1e6;
  return mbit >= 10 ? `${Math.round(mbit)} Mbit/s` : `${mbit.toFixed(1)} Mbit/s`;
};

export const fmtDuration = (sec: number) => {
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60);
  if (d) return `${d}d ${h}u`;
  if (h) return `${h}u ${m}m`;
  return `${m}m`;
};
