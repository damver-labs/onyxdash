// Plex (wat er nu speelt, bibliotheken, laatst toegevoegd; alleen lezen) en Crafty Controller (Minecraft-servers).
import { base, json, req, str, type Ctx, type IntegrationDef } from './types.ts';

/* ---------- Plex ---------- */

const px = <T = any>(ctx: Ctx, path: string) =>
  json<T>(`${base(ctx.settings.url)}${path}${path.includes('?') ? '&' : '?'}X-Plex-Token=${encodeURIComponent(str(ctx.settings.token))}`, { headers: { accept: 'application/json' } });

export const plex: IntegrationDef = {
  type: 'plex',
  label: 'Plex',
  description: 'Wie er nu kijkt of luistert, en wat er laatst is toegevoegd.',
  fields: [
    { key: 'url', label: 'Adres', type: 'url', placeholder: 'bijv. http://192.168.1.107:32400' },
    { key: 'token', label: 'Plex-token', type: 'password', secret: true, help: 'In Plex Web: bij een film ⋯ → Info opvragen → XML bekijken; het token staat achter X-Plex-Token= in de adresbalk.' },
  ],
  async test(ctx) {
    const r = await px(ctx, '/');
    return `Verbonden met ${r.MediaContainer?.friendlyName ?? 'Plex'} ${r.MediaContainer?.version ?? ''}`.trim();
  },
  ops: {
    async overview(ctx) {
      const [s, r] = await Promise.all([px(ctx, '/status/sessions'), px(ctx, '/library/recentlyAdded?X-Plex-Container-Start=0&X-Plex-Container-Size=6')]);
      const title = (m: any) => (m.type === 'episode' ? `${m.grandparentTitle} · ${m.title}` : m.type === 'track' ? `${m.grandparentTitle} – ${m.title}` : m.title);
      return {
        playing: (s.MediaContainer?.Metadata ?? []).map((m: any) => ({
          title: title(m), type: m.type, user: m.User?.title ?? '', player: m.Player?.title ?? '', state: m.Player?.state ?? '',
          progress: m.duration ? (m.viewOffset ?? 0) / m.duration : null,
        })),
        recent: (r.MediaContainer?.Metadata ?? []).map((m: any) => ({
          title: m.type === 'season' ? `${m.parentTitle} · ${m.title}` : m.type === 'album' ? `${m.parentTitle} – ${m.title}` : m.title, type: m.type, at: m.addedAt,
        })),
      };
    },
    // Aantallen per bibliotheek en de posters van wat er laatst is toegevoegd.
    async libraries(ctx, args) {
      const count = async (key: string, type?: number) =>
        Number((await px(ctx, `/library/sections/${key}/all?${type ? `type=${type}&` : ''}X-Plex-Container-Start=0&X-Plex-Container-Size=0`)).MediaContainer?.totalSize) || 0;
      const [secs, rec] = await Promise.all([px(ctx, '/library/sections'), px(ctx, `/library/recentlyAdded?X-Plex-Container-Start=0&X-Plex-Container-Size=${Math.min(24, Math.max(1, Number(args.take) || 8))}`)]);
      const libs = await Promise.all((secs.MediaContainer?.Directory ?? []).map(async (d: any) => ({
        key: d.key, title: d.title, type: d.type,
        count: await count(d.key),
        sub: d.type === 'show' ? await count(d.key, 4) : d.type === 'artist' ? await count(d.key, 9) : null,
      })));
      return {
        libs,
        recent: (rec.MediaContainer?.Metadata ?? []).map((m: any) => ({
          title: m.type === 'season' ? m.parentTitle : m.type === 'album' ? `${m.parentTitle} – ${m.title}` : m.title,
          sub: m.type === 'season' ? m.title : m.year ? String(m.year) : '', type: m.type, at: m.addedAt,
          thumb: str(m.thumb ?? m.parentThumb ?? m.grandparentThumb),
        })),
      };
    },
  },
};

// Poster via het dashboard, zodat het Plex-token niet in de browser komt.
export const PLEX_THUMB = /^\/library\/metadata\/\d+\/(thumb|art)\/\d+$/;
export function plexThumb(ctx: Ctx, path: string) {
  if (!PLEX_THUMB.test(path)) throw new Error('Ongeldig pad');
  return req(`${base(ctx.settings.url)}/photo/:/transcode?width=240&height=360&minSize=1&upscale=1&url=${encodeURIComponent(path)}&X-Plex-Token=${encodeURIComponent(str(ctx.settings.token))}`, { timeout: 15_000 });
}

/* ---------- Crafty Controller (Minecraft) ---------- */

const cr = <T = any>(ctx: Ctx, path: string) =>
  json<T>(`${base(ctx.settings.url)}/api/v2${path}`, { insecure: !ctx.settings.verifyTls, headers: { authorization: `Bearer ${str(ctx.settings.token)}` } });

export const crafty: IntegrationDef = {
  type: 'crafty',
  label: 'Minecraft (Crafty)',
  description: 'Je Minecraft-servers: aan of uit, spelers online, CPU en geheugen, starten en stoppen.',
  fields: [
    { key: 'url', label: 'Adres', type: 'url', placeholder: 'bijv. https://192.168.1.123:8443' },
    { key: 'token', label: 'API-sleutel', type: 'password', secret: true, help: 'In Crafty: rechtsboven je account → Account Settings → API Keys → nieuwe sleutel, daarna Get Token.' },
    { key: 'verifyTls', label: 'Certificaat controleren', type: 'checkbox', help: 'Uit laten bij het eigen certificaat van Crafty.' },
  ],
  async test(ctx) {
    const r = await cr(ctx, '/servers');
    const n = (r.data ?? []).length;
    return `Verbonden met Crafty (${n} server${n === 1 ? '' : 's'})`;
  },
  ops: {
    async servers(ctx) {
      const r = await cr(ctx, '/servers');
      return Promise.all((r.data ?? []).map(async (sv: any) => {
        const st = (await cr(ctx, `/servers/${encodeURIComponent(sv.server_id)}/stats`).catch(() => null))?.data ?? {};
        let players: string[] = [];
        try { players = Array.isArray(st.players) ? st.players : JSON.parse(st.players || '[]'); } catch { /* geen lijst */ }
        return {
          id: sv.server_id, name: sv.server_name, running: !!st.running, version: st.version ?? '', online: Number(st.online) || 0, max: Number(st.max) || 0,
          players, cpu: Number(st.cpu) || 0, mem: str(st.mem), memPct: Number(st.mem_percent) || 0, port: sv.server_port ?? null,
          world: str(st.world_name), worldSize: str(st.world_size), started: str(st.started), crashed: !!st.crashed, busy: !!(st.updating || st.waiting_start || st.importing),
        };
      }));
    },
    async action(ctx, args) {
      const what = ({ start: 'start_server', stop: 'stop_server', restart: 'restart_server' } as Record<string, string>)[str(args.action)];
      if (!what) throw new Error('Onbekende actie');
      const res = await req(`${base(ctx.settings.url)}/api/v2/servers/${encodeURIComponent(str(args.id))}/action/${what}`, {
        method: 'POST', insecure: !ctx.settings.verifyTls, headers: { authorization: `Bearer ${str(ctx.settings.token)}` },
      });
      if (!res.ok) throw new Error(res.status === 403 ? 'De API-sleutel mag dit niet' : `${res.status} ${res.statusText}`);
      return { ok: true };
    },
  },
};
