// TeslaMate via MQTT: TeslaMate zet de laatste waarden van de auto als "retained" berichten
// op teslamate/cars/<id>/<naam>. We verbinden kort, lezen die en sluiten weer. Alleen lezen.
import mqtt from 'mqtt';
import { str, type Ctx, type IntegrationDef, type Settings } from './types.ts';
import type { Store } from '../store.ts';

export const NUM = new Set(['battery_level', 'usable_battery_level', 'est_battery_range_km', 'rated_battery_range_km', 'ideal_battery_range_km', 'charge_limit_soc', 'time_to_full_charge',
  'charger_power', 'charger_voltage', 'charger_actual_current', 'charger_phases', 'charge_current_request', 'charge_current_request_max', 'inside_temp', 'outside_temp',
  'odometer', 'charge_energy_added', 'speed', 'power', 'heading', 'elevation', 'latitude', 'longitude',
  'tpms_pressure_fl', 'tpms_pressure_fr', 'tpms_pressure_rl', 'tpms_pressure_rr']);
export const BOOL = new Set(['plugged_in', 'locked', 'sentry_mode', 'is_climate_on', 'update_available', 'healthy', 'doors_open', 'windows_open', 'trunk_open', 'frunk_open',
  'driver_front_door_open', 'driver_rear_door_open', 'passenger_front_door_open', 'passenger_rear_door_open', 'is_user_present', 'is_preconditioning', 'charge_port_door_open',
  'tpms_soft_warning_fl', 'tpms_soft_warning_fr', 'tpms_soft_warning_rl', 'tpms_soft_warning_rr']);
const JSONK = new Set(['active_route', 'location']);

function read(ctx: Ctx): Promise<Record<string, unknown>> {
  const s = ctx.settings;
  const url = str(s.url).trim() || 'mqtt://127.0.0.1:1883';
  if (!/^mqtts?:\/\/[^/\s]+/i.test(url)) throw new Error('Het adres moet beginnen met mqtt:// (bijv. mqtt://192.168.1.100:1883)');
  const car = str(s.carId).trim() || '1';
  if (!/^\d+$/.test(car)) throw new Error('Auto-nummer moet een getal zijn (meestal 1)');
  const prefix = `${str(s.namespace).trim() ? `teslamate/${str(s.namespace).trim()}` : 'teslamate'}/cars/${car}/`;
  return new Promise((resolve, reject) => {
    const c = mqtt.connect(url, { username: str(s.username) || undefined, password: str(s.password) || undefined, connectTimeout: 6000, reconnectPeriod: 0, clientId: `onyxdash-${ctx.id.slice(0, 8)}-${Date.now() % 1e6}` });
    const out: Record<string, unknown> = {};
    let timer: ReturnType<typeof setTimeout>;
    const end = (err?: Error) => { clearTimeout(timer); c.end(true); err ? reject(err) : resolve(out); };
    timer = setTimeout(() => end(c.connected ? undefined : new Error('Geen antwoord van de MQTT-server (time-out)')), 7000);
    c.on('connect', () => c.subscribe(`${prefix}#`, (e) => {
      if (e) return end(new Error('Abonneren geweigerd: mag dit account teslamate/# lezen?'));
      clearTimeout(timer);
      timer = setTimeout(() => end(), 1500); // retained berichten komen meteen; even wachten en klaar
    }));
    c.on('message', (topic, buf) => {
      const k = topic.slice(prefix.length);
      if (k.includes('/')) return;
      const v = buf.toString();
      if (JSONK.has(k)) { try { out[k] = v ? JSON.parse(v) : null; } catch { out[k] = null; } return; }
      out[k] = NUM.has(k) ? (v === '' ? null : Number(v)) : BOOL.has(k) ? v === 'true' : v;
    });
    c.on('error', (e) => end(/not authorized|bad user|5/i.test(e.message) ? new Error('Gebruikersnaam of wachtwoord geweigerd door de MQTT-server') : e));
  });
}

export function makeTeslamate(store: Store) {
  const db = store.db;
  db.exec(`create table if not exists tesla_log (int text not null, at integer not null, battery real, range real, charging integer not null, power real, energy real, state text);
    create index if not exists tesla_log_at on tesla_log (int, at);`);
  // Elke minuut lezen; opslaan elke minuut tijdens laden, anders elke 15 minuten of bij een verandering van toestand.
  async function tick(list: { id: string; settings: Settings }[]) {
    for (const ctx of list) {
      const d = await read(ctx).catch(() => null);
      if (!d || d.battery_level == null) continue;
      const charging = d.state === 'charging' || d.charging_state === 'Charging';
      const prev = db.prepare('select at, state from tesla_log where int = ? order by at desc limit 1').get(ctx.id) as any;
      const now = Date.now();
      if (prev && !charging && prev.state === d.state && now - prev.at < 15 * 60_000) continue;
      db.prepare('insert into tesla_log values (?, ?, ?, ?, ?, ?, ?, ?)').run(ctx.id, now, d.battery_level as number, (d.est_battery_range_km as number) ?? null, charging ? 1 : 0,
        (d.charger_power as number) ?? null, (d.charge_energy_added as number) ?? null, String(d.state ?? ''));
    }
    db.prepare('delete from tesla_log where at < ?').run(Date.now() - 90 * 86400_000);
  }
  const def: IntegrationDef = {
    type: 'teslamate',
    label: 'TeslaMate',
    description: 'Accu, actieradius, laden, plek en slot van je Tesla, via MQTT.',
    fields: [
      { key: 'url', label: 'MQTT-server', type: 'text', placeholder: 'bijv. mqtt://192.168.1.100:1883' },
      { key: 'username', label: 'Gebruikersnaam', type: 'text' },
      { key: 'password', label: 'Wachtwoord', type: 'password', secret: true },
      { key: 'carId', label: 'Auto-nummer', type: 'text', placeholder: '1', help: 'Meestal 1; bij meer auto’s in TeslaMate 2, 3 enzovoort.' },
      { key: 'namespace', label: 'MQTT-namespace (als ingesteld)', type: 'text', help: 'Leeg laten tenzij je in TeslaMate MQTT_NAMESPACE hebt gezet.' },
    ],
    async test(ctx) {
      const d = await read(ctx);
      if (!Object.keys(d).length) return 'Verbonden, maar nog geen gegevens van de auto. Is de auto gekoppeld in TeslaMate?';
      return `Verbonden met ${d.display_name ?? 'je Tesla'}${d.battery_level != null ? ` (${d.battery_level}%)` : ''}`;
    },
    ops: {
      async car(ctx) { return read(ctx); },
      // Wat het dashboard zelf heeft bijgehouden: accuverloop en laadsessies.
      async history(ctx, args) {
        const days = Math.min(60, Math.max(1, Number(args.days) || 7));
        const rows = db.prepare('select at, battery, range, charging, power, energy from tesla_log where int = ? and at > ? order by at').all(ctx.id, Date.now() - days * 86400_000) as any[];
        const sessions: any[] = [];
        let cur: any = null;
        for (const r of rows) {
          if (r.charging) {
            if (!cur) cur = { start: r.at, from: r.battery, max: 0, kwh: 0 };
            cur.end = r.at; cur.to = r.battery; cur.max = Math.max(cur.max, r.power ?? 0); cur.kwh = Math.max(cur.kwh, r.energy ?? 0);
          } else if (cur) { sessions.push(cur); cur = null; }
        }
        if (cur) sessions.push({ ...cur, open: true });
        return { points: rows.map((r) => ({ t: r.at, battery: r.battery, range: r.range })), sessions: sessions.reverse(), since: rows[0]?.at ?? null };
      },
    },
  };
  return { def, tick };
}
