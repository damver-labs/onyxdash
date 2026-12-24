import { base, json, req, str, type Ctx, type IntegrationDef } from './types.ts';

// Alleen deze acties mogen vanuit het dashboard, per soort apparaat.
export const SERVICES: Record<string, string[]> = {
  light: ['toggle', 'turn_on', 'turn_off'],
  switch: ['toggle', 'turn_on', 'turn_off'],
  input_boolean: ['toggle', 'turn_on', 'turn_off'],
  fan: ['toggle', 'turn_on', 'turn_off', 'set_percentage'],
  cover: ['open_cover', 'close_cover', 'stop_cover', 'set_cover_position'],
  climate: ['set_temperature', 'set_hvac_mode', 'set_preset_mode'],
  media_player: ['media_play_pause', 'media_next_track', 'media_previous_track', 'volume_set', 'toggle'],
  scene: ['turn_on'],
  script: ['turn_on'],
  button: ['press'],
  lock: ['lock', 'unlock'],
  vacuum: ['start', 'return_to_base', 'pause'],
};

// Velden die een actie mag meesturen (geen vrije service-data).
const DATA_KEYS = new Set(['brightness_pct', 'percentage', 'position', 'temperature', 'hvac_mode', 'preset_mode', 'volume_level', 'color_temp_kelvin', 'rgb_color']);

const api = <T = any>(ctx: Ctx, path: string, body?: unknown) =>
  json<T>(`${base(ctx.settings.url)}/api${path}`, {
    body,
    insecure: !ctx.settings.verifyTls,
    headers: { authorization: `Bearer ${str(ctx.settings.token)}` },
  });

const AREAS_TEMPLATE =
  "{% for a in areas() %}{{ a }}\t{{ area_name(a) }}\t{{ area_entities(a) | join(',') }}\n{% endfor %}";

function slim(e: any, areaOf: Map<string, string>) {
  const a = e.attributes ?? {};
  return {
    id: e.entity_id,
    name: a.friendly_name ?? e.entity_id,
    domain: e.entity_id.split('.')[0],
    state: e.state,
    area: areaOf.get(e.entity_id) ?? '',
    unit: a.unit_of_measurement ?? '',
    attrs: {
      brightness: a.brightness, current_position: a.current_position, temperature: a.temperature,
      current_temperature: a.current_temperature, hvac_mode: a.hvac_mode, hvac_modes: a.hvac_modes, hvac_action: a.hvac_action,
      preset_mode: a.preset_mode, preset_modes: a.preset_modes, current_humidity: a.current_humidity,
      min_temp: a.min_temp, max_temp: a.max_temp, target_temp_step: a.target_temp_step,
      percentage: a.percentage, volume_level: a.volume_level, media_title: a.media_title, media_artist: a.media_artist,
      device_class: a.device_class, temperature_unit: a.temperature_unit, humidity: a.humidity, supported_color_modes: a.supported_color_modes,
    },
  };
}

async function areaMap(ctx: Ctx) {
  const map = new Map<string, string>();
  try {
    const res = await fetch(`${base(ctx.settings.url)}/api/template`, {
      method: 'POST',
      headers: { authorization: `Bearer ${str(ctx.settings.token)}`, 'content-type': 'application/json' },
      body: JSON.stringify({ template: AREAS_TEMPLATE }),
      signal: AbortSignal.timeout(10_000),
    });
    for (const line of (await res.text()).split('\n')) {
      const [, name, ents] = line.split('\t');
      for (const id of (ents ?? '').split(',')) if (id) map.set(id, name);
    }
  } catch {
    // Zonder ruimtes werkt de rest gewoon.
  }
  return map;
}

// Foto van een persoon, via het dashboard zodat het token op de server blijft.
export async function haPersonPicture(ctx: Ctx, entity: string) {
  if (!/^person\.[a-z0-9_]+$/.test(entity)) throw new Error('Ongeldig');
  const e = await api<any>(ctx, `/states/${entity}`);
  const pic = str(e.attributes?.entity_picture);
  if (!pic.startsWith('/') || pic.startsWith('//') || pic.includes('..')) throw new Error('Geen foto');
  return req(`${base(ctx.settings.url)}${pic}`, { insecure: !ctx.settings.verifyTls, headers: { authorization: `Bearer ${str(ctx.settings.token)}` }, timeout: 15_000 });
}

export const homeassistant: IntegrationDef = {
  type: 'homeassistant',
  label: 'Home Assistant',
  description: 'Lampen, schakelaars, klimaat en meer bedienen.',
  fields: [
    { key: 'url', label: 'Adres', type: 'url', placeholder: 'bijv. http://192.168.1.174:8123' },
    { key: 'token', label: 'Long-lived access token', type: 'password', secret: true, help: 'Maak je aan in Home Assistant: Profiel, Beveiliging, Long-lived access tokens.' },
    { key: 'verifyTls', label: 'Certificaat controleren', type: 'checkbox' },
  ],
  async test(ctx) {
    const r = await api<{ message: string }>(ctx, '/');
    return r.message === 'API running.' ? 'Verbonden met Home Assistant' : str(r.message);
  },
  ops: {
    async entities(ctx) {
      const [states, areas] = await Promise.all([api<any[]>(ctx, '/states'), areaMap(ctx)]);
      return states.filter((e) => e.entity_id.split('.')[0] in SERVICES || /^(sensor|binary_sensor|person|device_tracker|input_datetime|weather)\./.test(e.entity_id))
        .map((e) => slim(e, areas));
    },
    async states(ctx, args) {
      const want = new Set((args.ids as string[]) ?? []);
      const states = await api<any[]>(ctx, '/states');
      const none = new Map<string, string>();
      return states.filter((e) => want.has(e.entity_id)).map((e) => slim(e, none));
    },
    // Stroom nu, verbruik vandaag (meterstanden nu min middernacht) en een grafiek per kwartier.
    // Standaard de namen van de DSMR-integratie (slimme meter); per tegel aan te passen.
    async energy(ctx, args) {
      const ids = (v: unknown, d: string) => (str(v).trim() || d).split(/[\s,]+/).filter((x) => /^[a-z_]+\.[a-z0-9_]+$/.test(x));
      const sets = {
        power: ids(args.power, 'sensor.power_consumed'),
        produced: ids(args.produced, 'sensor.power_produced'),
        use: ids(args.use, 'sensor.energy_consumed_tariff_1,sensor.energy_consumed_tariff_2'),
        ret: ids(args.ret, 'sensor.energy_produced_tariff_1,sensor.energy_produced_tariff_2'),
        gas: ids(args.gas, 'sensor.gas_consumed'),
      };
      const since = new Date(Number(args.since) || Date.now() - 86_400_000);
      const all = [...new Set(Object.values(sets).flat())];
      const hist = await api<any[][]>(ctx, `/history/period/${since.toISOString()}?filter_entity_id=${all.join(',')}&minimal_response`);
      const byId = new Map<string, { unit: string; pts: [number, number][] }>();
      for (const list of hist) {
        const id = list[0]?.entity_id;
        if (!id) continue;
        const pts = list.map((x) => [Date.parse(x.last_changed), parseFloat(x.state)] as [number, number]).filter((x) => Number.isFinite(x[1]));
        byId.set(id, { unit: list[0].attributes?.unit_of_measurement ?? '', pts });
      }
      const watt = (id: string, v: number) => (byId.get(id)?.unit === 'kW' ? v * 1000 : v);
      const now = (list: string[]) => {
        const v = list.flatMap((id) => { const p = byId.get(id)?.pts.at(-1); return p ? [watt(id, p[1])] : []; });
        return v.length ? v.reduce((a, b) => a + b, 0) : null;
      };
      const today = (list: string[]) => {
        const d = list.map((id) => byId.get(id)?.pts).filter((p) => p && p.length).map((p) => p!.at(-1)![1] - p![0][1]);
        return d.length ? d.reduce((a, b) => a + b, 0) : null;
      };
      // Kwartierwaarden: gemiddelde van de metingen, anders de laatste bekende waarde.
      const SLOT = 900_000, n = Math.max(1, Math.ceil((Date.now() - since.getTime()) / SLOT));
      const series = (list: string[]) => {
        const sum = new Array<number>(n).fill(0);
        for (const id of list) {
          const pts = byId.get(id)?.pts ?? [];
          let j = 0, last = pts[0]?.[1] ?? 0;
          for (let i = 0; i < n; i++) {
            const end = since.getTime() + (i + 1) * SLOT;
            let t = 0, c = 0;
            while (j < pts.length && pts[j][0] < end) { t += pts[j][1]; c++; last = pts[j][1]; j++; }
            sum[i] += watt(id, c ? t / c : last);
          }
        }
        return sum.map((v) => Math.round(v));
      };
      return {
        power: now(sets.power), produced: now(sets.produced),
        use: today(sets.use), ret: today(sets.ret), gas: today(sets.gas),
        series: { power: series(sets.power), produced: series(sets.produced) },
        missing: all.filter((id) => !byId.has(id)),
      };
    },
    // Personen: thuis, weg of in een zone, en sinds wanneer. De foto gaat via /api/ha/:id/person/:entity.
    async persons(ctx) {
      const states = await api<any[]>(ctx, '/states');
      const zones = new Map(states.filter((e) => e.entity_id.startsWith('zone.')).map((e) => [e.attributes.friendly_name, e.attributes.icon ?? '']));
      return states.filter((e) => e.entity_id.startsWith('person.')).map((e) => ({
        id: e.entity_id, name: e.attributes.friendly_name ?? e.entity_id.slice(7), state: e.state, since: e.last_changed,
        zone: e.state !== 'home' && e.state !== 'not_home' && zones.has(e.state), picture: !!e.attributes.entity_picture,
      }));
    },
    async call(ctx, args) {
      const entity = str(args.entity);
      const domain = entity.split('.')[0];
      const service = str(args.service);
      if (!SERVICES[domain]?.includes(service)) throw new Error('Deze actie is niet toegestaan');
      const data: Record<string, unknown> = { entity_id: entity };
      for (const [k, v] of Object.entries((args.data as object) ?? {})) if (DATA_KEYS.has(k)) data[k] = v;
      await api(ctx, `/services/${domain}/${service}`, data);
      return { ok: true };
    },
  },
};
