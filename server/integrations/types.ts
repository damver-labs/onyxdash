import { Agent, fetch, type Response } from 'undici';

export type Field = {
  key: string;
  label: string;
  type: 'text' | 'url' | 'password' | 'checkbox';
  secret?: boolean;
  placeholder?: string;
  help?: string;
};

export type Settings = Record<string, string | boolean | undefined>;

export type Ctx = { settings: Settings; id: string };

export type IntegrationDef = {
  type: string;
  label: string;
  description: string;
  fields: Field[];
  test(ctx: Ctx): Promise<string>;
  ops: Record<string, (ctx: Ctx, args: Record<string, unknown>) => Promise<unknown>>;
};

// Homelab-apparaten hebben vaak een eigen (self-signed) certificaat.
const insecure = new Agent({ connect: { rejectUnauthorized: false } });

export async function req(
  url: string,
  opts: { method?: string; headers?: Record<string, string>; body?: unknown; insecure?: boolean; timeout?: number } = {},
): Promise<Response> {
  const res = await fetch(url, {
    method: opts.method ?? (opts.body === undefined ? 'GET' : 'POST'),
    headers: { ...(opts.body === undefined ? {} : { 'content-type': 'application/json' }), ...opts.headers },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    signal: AbortSignal.timeout(opts.timeout ?? 10_000),
    dispatcher: opts.insecure ? insecure : undefined,
    redirect: 'manual',
  });
  return res;
}

export async function json<T = any>(url: string, opts: Parameters<typeof req>[1] = {}): Promise<T> {
  const res = await req(url, opts);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`.trim());
  return (await res.json()) as T;
}

export const base = (u: unknown) => {
  const v = String(u ?? '').trim().replace(/\/+$/, '');
  if (!v) throw new Error('Vul het adres in (bijvoorbeeld https://192.168.1.1)');
  if (!/^https?:\/\/[^/\s]+/i.test(v)) throw new Error('Het adres moet beginnen met http:// of https://');
  return v;
};
export const str = (v: unknown) => String(v ?? '');
