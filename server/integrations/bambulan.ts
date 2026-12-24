// Bambu Lab rechtstreeks, alleen lezen: het dashboard luistert naar de status die de
// printer zelf uitzendt en publiceert NOOIT iets. Zo komt er geen
// "MQTT Command verification failed" (HMS 0500-0500-0001-0007) en hoeft de printer
// niet in LAN-only of developer mode.
import mqtt, { type MqttClient } from 'mqtt';
import { createHash } from 'node:crypto';
import { str, type IntegrationDef, type Settings } from './types.ts';

type Live = { client: MqttClient; key: string; print: Record<string, any>; at: number; error: string };

const STATE_NL: Record<string, string> = {
  RUNNING: 'Bezig met printen', PAUSE: 'Gepauzeerd', FINISH: 'Klaar', FAILED: 'Mislukt', IDLE: 'Klaar voor gebruik', PREPARE: 'Voorbereiden', SLICING: 'Voorbereiden',
};

function connect(s: Settings) {
  return mqtt.connect(`mqtts://${str(s.host)}:8883`, {
    username: 'bblp',
    password: str(s.accessCode),
    rejectUnauthorized: false, // de printer heeft een eigen certificaat
    reconnectPeriod: 15_000,
    connectTimeout: 10_000,
    clientId: `onyxdash-${Math.random().toString(16).slice(2, 10)}`,
  });
}

const keyOf = (s: Settings) => createHash('sha256').update(`${str(s.host)}|${str(s.serial)}|${str(s.accessCode)}`).digest('hex');

export function makeBambuLan() {
  const live = new Map<string, Live>();

  function start(id: string, s: Settings) {
    const client = connect(s);
    const l: Live = { client, key: keyOf(s), print: {}, at: 0, error: '' };
    live.set(id, l);
    client.on('connect', () => {
      l.error = '';
      client.subscribe(`device/${str(s.serial)}/report`);
    });
    client.on('message', (_t, buf) => {
      try {
        const msg = JSON.parse(buf.toString());
        if (msg.print) {
          Object.assign(l.print, msg.print);
          l.at = Date.now();
        }
      } catch {
        // onleesbaar bericht overslaan
      }
    });
    client.on('error', (e) => { l.error = /auth|Not authorized|Bad user/i.test(e.message) ? 'Toegangscode klopt niet' : e.message; });
    client.on('offline', () => { l.error ||= 'Printer niet bereikbaar'; });
  }

  function sync(list: { id: string; settings: Settings }[]) {
    const want = new Map(list.map((i) => [i.id, i.settings]));
    for (const [id, l] of live) {
      const s = want.get(id);
      if (!s || keyOf(s) !== l.key) {
        l.client.end(true);
        live.delete(id);
      }
    }
    for (const [id, s] of want) if (!live.has(id) && s.host && s.serial && s.accessCode) start(id, s);
  }

  const def: IntegrationDef = {
    type: 'bambulan',
    label: 'Bambu Lab (direct, alleen lezen)',
    description: 'Printstatus rechtstreeks van de printer, zonder opdrachten te sturen.',
    fields: [
      { key: 'host', label: 'IP-adres van de printer', type: 'text', placeholder: 'bijv. 192.168.1.x', help: 'Staat op het scherm van de printer onder Netwerk.' },
      { key: 'serial', label: 'Serienummer', type: 'text', help: 'Op de printer onder Instellingen, Apparaat.' },
      { key: 'accessCode', label: 'Toegangscode (LAN)', type: 'password', secret: true, help: 'Op de printer onder Netwerk. LAN-only hoeft niet aan.' },
    ],
    async test(ctx) {
      const s = ctx.settings;
      if (!s.host || !s.serial || !s.accessCode) throw new Error('Vul IP-adres, serienummer en toegangscode in');
      const client = connect({ ...s });
      try {
        return await new Promise<string>((resolve, reject) => {
          const t = setTimeout(() => reject(new Error('Geen antwoord van de printer (time-out)')), 12_000);
          client.on('connect', () => client.subscribe(`device/${str(s.serial)}/report`, (err) => {
            clearTimeout(t);
            if (err) reject(new Error('Serienummer klopt niet'));
            else resolve('Verbonden met de printer (alleen lezen)');
          }));
          client.on('error', (e) => { clearTimeout(t); reject(new Error(/auth|Not authorized|Bad user/i.test(e.message) ? 'Toegangscode klopt niet' : e.message)); });
        });
      } finally {
        client.end(true);
      }
    },
    ops: {
      async status(ctx) {
        const l = live.get(ctx.id);
        if (!l) throw new Error('Nog niet verbonden');
        const p = l.print;
        if (!l.at) throw new Error(l.error || 'Wachten op status van de printer…');
        return {
          name: '', connected: !l.error, state: STATE_NL[p.gcode_state] ?? p.gcode_state ?? 'Onbekend', raw: p.gcode_state,
          file: p.subtask_name || p.gcode_file || '', progress: p.mc_percent ?? 0,
          remaining: p.mc_remaining_time != null ? p.mc_remaining_time * 60 : null,
          layer: p.layer_num ?? null, layers: p.total_layer_num ?? null,
          nozzle: p.nozzle_temper ?? null, nozzleTarget: p.nozzle_target_temper ?? null,
          bed: p.bed_temper ?? null, bedTarget: p.bed_target_temper ?? null, chamber: p.chamber_temper ?? null,
          hasCover: false, errors: Array.isArray(p.hms) ? p.hms.length : 0, at: l.at,
        };
      },
    },
  };

  return { def, sync };
}
