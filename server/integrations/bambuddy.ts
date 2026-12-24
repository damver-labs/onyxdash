import { base, json, req, str, type Ctx, type IntegrationDef } from './types.ts';

const STATE_NL: Record<string, string> = {
  RUNNING: 'Bezig met printen', PAUSE: 'Gepauzeerd', FINISH: 'Klaar', FAILED: 'Mislukt', IDLE: 'Klaar voor gebruik', PREPARE: 'Voorbereiden',
};

const auth = (ctx: Ctx) => ({ authorization: `Bearer ${str(ctx.settings.token)}` });
const api = <T = any>(ctx: Ctx, path: string) =>
  json<T>(`${base(ctx.settings.url)}/api/v1${path}`, { headers: auth(ctx), insecure: !ctx.settings.verifyTls });

const fan = (v: unknown) => { const n = Number(v); return v == null || !Number.isFinite(n) ? null : n <= 15 ? Math.round((n / 15) * 100) : Math.round(n); };
const CONTROL: Record<string, string> = { pause: 'print/pause', resume: 'print/resume', stop: 'print/stop' };

export const bambuddy: IntegrationDef = {
  type: 'bambuddy',
  label: 'Bambu Lab (Bambuddy)',
  description: 'Live printstatus, resterende tijd en camerabeeld via Bambuddy.',
  fields: [
    { key: 'url', label: 'Adres van Bambuddy', type: 'url', placeholder: 'bijv. http://192.168.1.54:8000' },
    { key: 'token', label: 'API-token', type: 'password', secret: true, help: 'Maak je aan in Bambuddy onder Instellingen, API-tokens.' },
    { key: 'verifyTls', label: 'Certificaat controleren', type: 'checkbox' },
  ],
  async test(ctx) {
    const printers = await api<any[]>(ctx, '/printers/');
    return `Verbonden, ${printers.length} printer${printers.length === 1 ? '' : 's'}`;
  },
  ops: {
    async printers(ctx) {
      const printers = await api<any[]>(ctx, '/printers/');
      return printers.map((p) => ({ id: p.id, name: p.name, model: p.model }));
    },
    // Laatste prints uit het Bambuddy-archief.
    async history(ctx, args) {
      const limit = Math.min(50, Math.max(1, Number(args.limit) || 15));
      const l = await api<any[]>(ctx, `/archives/?limit=${limit}`);
      return l.map((a) => ({
        id: a.id, name: a.print_name || a.filename || 'Print', status: a.status ?? '', at: a.completed_at ?? a.started_at ?? null, // lokale tijd zonder zone; de browser leest hem als lokaal
       
        printer: a.printer_id ?? null, objects: a.object_count ?? null, layers: a.total_layers ?? null, layerHeight: a.layer_height ?? null,
        cost: a.cost ?? null, runs: a.run_count ?? null, model: a.sliced_for_model ?? '', thumb: !!a.thumbnail_path,
        seconds: a.actual_time_seconds ?? a.print_time_seconds ?? null, grams: a.filament_used_grams ?? null, type: a.filament_type ?? '', color: /^#[0-9a-f]{6}/i.test(a.filament_color ?? '') ? a.filament_color.slice(0, 7) : null,
      }));
    },
    // Bediening vanuit de grote tegel: pauzeren, hervatten, stoppen, licht en snelheid.
    async action(ctx, args) {
      const id = Number(args.printer), a = str(args.action);
      if (!Number.isInteger(id)) throw new Error('Kies een printer');
      const q = a === 'light' ? `chamber-light?on=${args.on ? 'true' : 'false'}`
        : a === 'speed' && [1, 2, 3, 4].includes(Number(args.mode)) ? `print-speed?mode=${Number(args.mode)}` : CONTROL[a];
      if (!q) throw new Error('Ongeldige actie');
      await json(`${base(ctx.settings.url)}/api/v1/printers/${id}/${q}`, { method: 'POST', headers: auth(ctx), insecure: !ctx.settings.verifyTls });
      return { ok: true };
    },
    async status(ctx, args) {
      const id = Number(args.printer);
      if (!Number.isInteger(id)) throw new Error('Kies een printer');
      const s = await api(ctx, `/printers/${id}/status`);
      const t = s.temperatures ?? {};
      return {
        name: s.name, connected: s.connected, state: STATE_NL[s.state] ?? s.state, raw: s.state, file: s.subtask_name || s.gcode_file || '',
        // ponytail: Bambuddy geeft de printerwaarde door (minuten); controleren zodra er een token is
        progress: s.progress ?? 0, remaining: s.remaining_time != null ? s.remaining_time * 60 : null, layer: s.layer_num ?? null, layers: s.total_layers ?? null,
        stage: s.stg_cur_name ?? '', nozzle: t.nozzle ?? null, nozzleTarget: t.nozzle_target ?? null,
        bed: t.bed ?? null, bedTarget: t.bed_target ?? null, chamber: t.chamber ?? null,
        hasCover: !!s.cover_url, errors: (s.hms_errors ?? []).length, light: s.chamber_light ?? null,
        // Extra voor de grote tegel. ponytail: ventilatoren komen als 0-15 (Bambu) of al als %; boven 15 = %
        fans: { part: fan(s.cooling_fan_speed), aux: fan(s.big_fan1_speed), chamber: fan(s.big_fan2_speed) },
        speed: s.speed_level ?? null, wifi: s.wifi_signal ?? null, door: s.door_open ?? null, timelapse: !!s.timelapse,
        firmware: s.firmware_version ?? s.sw_ver ?? '', nozzleType: s.nozzles?.[0]?.nozzle_type ?? '', nozzleSize: s.nozzles?.[0]?.nozzle_diameter ?? '',
        trayNow: s.tray_now ?? 255, plateClear: !!s.awaiting_plate_clear,
        ams: (s.ams ?? []).map((a: any) => ({
          id: a.id, humidity: a.humidity ?? null, temp: a.temp ?? null,
          trays: (a.tray ?? []).map((t: any) => ({ id: Number(a.id) * 4 + Number(t.id), type: t.tray_type || '', color: t.tray_color ? `#${String(t.tray_color).slice(0, 6)}` : null, remain: typeof t.remain === 'number' && t.remain >= 0 ? t.remain : null })),
        })),
      };
    },
  },
};

// Afbeelding (camerabeeld of miniatuur) doorgeven zonder het token aan de browser te geven.
// Bij 'archive' is het nummer een archief-id: de miniatuur van het model.
export async function bambuImage(ctx: Ctx, printer: number, kind: 'snapshot' | 'cover' | 'archive') {
  if (!Number.isInteger(printer)) throw new Error('Ongeldig nummer');
  const path = kind === 'snapshot' ? `/printers/${printer}/camera/snapshot` : kind === 'archive' ? `/archives/${printer}/thumbnail` : `/printers/${printer}/cover`;
  return req(`${base(ctx.settings.url)}/api/v1${path}`, { headers: auth(ctx), insecure: !ctx.settings.verifyTls, timeout: 15_000 });
}
