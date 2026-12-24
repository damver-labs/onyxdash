import { useState } from 'react';
import {
  Blinds, ChevronDown, CloudSun, ChevronUp, CirclePause, Fan, Gauge, Lamp, Lightbulb, Lock, Minus, Music, Plus, Power,
  Sparkles, Thermometer, ToggleLeft, Zap, type LucideIcon,
} from 'lucide-react';
import { op, usePoll } from '../api.ts';
import { Empty, Range, Updated } from '../ui/controls.tsx';
import { alertMsg } from './infra.tsx';
import { ago } from './services.tsx';
import type { WidgetProps } from '../registry.tsx';

export type Entity = { id: string; name: string; domain: string; state: string; area: string; unit: string; attrs: Record<string, any> };

const ICONS: Record<string, LucideIcon> = {
  light: Lightbulb, switch: Power, input_boolean: ToggleLeft, fan: Fan, cover: Blinds, climate: Thermometer,
  media_player: Music, scene: Sparkles, script: Zap, button: Zap, lock: Lock, sensor: Gauge, binary_sensor: Gauge, vacuum: Lamp, weather: CloudSun,
};
const TOGGLES = new Set(['light', 'switch', 'input_boolean', 'fan', 'media_player']);
export const STATE_NL: Record<string, string> = {
  on: 'Aan', off: 'Uit', open: 'Open', closed: 'Dicht', opening: 'Gaat open', closing: 'Gaat dicht', playing: 'Speelt', paused: 'Pauze',
  idle: 'Inactief', locked: 'Op slot', unlocked: 'Open', unavailable: 'Niet bereikbaar', heat: 'Verwarmen', cool: 'Koelen', auto: 'Auto',
  standby: 'Stand-by', docked: 'In dock', cleaning: 'Bezig',
  // Weer
  sunny: 'Zonnig', 'clear-night': 'Helder', partlycloudy: 'Half bewolkt', cloudy: 'Bewolkt', fog: 'Mist', rainy: 'Regen', pouring: 'Stortregen',
  snowy: 'Sneeuw', 'snowy-rainy': 'Natte sneeuw', hail: 'Hagel', lightning: 'Onweer', 'lightning-rainy': 'Onweer en regen', windy: 'Winderig',
  'windy-variant': 'Winderig', exceptional: 'Uitzonderlijk',
};
export const weatherText = (e: Entity) => `${e.attrs.temperature != null ? `${Number(e.attrs.temperature).toLocaleString('nl-NL', { maximumFractionDigits: 1 })}${e.attrs.temperature_unit ?? '°'} · ` : ''}${STATE_NL[e.state] ?? e.state}`;

export function shortName(e: Entity) {
  // "Slaapkamer Lamp" in de ruimte Slaapkamer wordt gewoon "Lamp".
  return e.area && e.name.toLowerCase().startsWith(`${e.area.toLowerCase()} `) ? e.name.slice(e.area.length + 1) : e.name;
}

export function HomeAssistantWidget({ widget }: WidgetProps) {
  const s = widget.settings;
  const ids: string[] = s.entities ?? [];
  const { data, error, at, reload } = usePoll<Entity[]>(s.integration && ids.length ? () => op(s.integration, 'states', { ids }) : null, s.refresh ?? 5, [s.integration, ids.join()]);
  const [pending, setPending] = useState<Record<string, string>>({});
  if (!s.integration) return <Empty>Kies een Home Assistant-koppeling in de instellingen.</Empty>;
  if (!ids.length) return <Empty>Kies in de instellingen welke apparaten je hier wilt bedienen.</Empty>;
  if (!data) return <Empty>{error ?? 'Apparaten ophalen…'}</Empty>;

  const byId = new Map(data.map((e) => [e.id, e]));
  async function call(e: Entity, service: string, extra?: Record<string, unknown>, optimistic?: string) {
    if (optimistic) setPending((p) => ({ ...p, [e.id]: optimistic }));
    try {
      await op(s.integration, 'call', { entity: e.id, service, data: extra });
      setTimeout(reload, 600);
      setTimeout(() => setPending((p) => { const n = { ...p }; delete n[e.id]; return n; }), 1500);
    } catch (err) {
      setPending((p) => { const n = { ...p }; delete n[e.id]; return n; });
      alertMsg((err as Error).message);
    }
  }

  return (
    <div className="stack" style={{ gap: 10 }}>
      <div style={{ display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))' }}>
        {ids.map((id) => {
          const e = byId.get(id);
          if (!e) return <div key={id} className="card faint" style={{ fontSize: 12.5 }}>{id} niet gevonden</div>;
          const state = pending[id] ?? e.state;
          const on = ['on', 'open', 'playing', 'unlocked', 'heat', 'cool', 'auto', 'cleaning'].includes(state);
          const Icon = ICONS[e.domain] ?? Gauge;
          const unavailable = state === 'unavailable';
          const toggle = TOGGLES.has(e.domain) && !unavailable;
          const label = s.names?.[id]?.trim() || shortName(e);
          const dim = e.domain === 'light' && on && (e.attrs.supported_color_modes ?? []).some((m: string) => m !== 'onoff');
          // Bedieningen (schuif, knoppen) staan met een muis pas in beeld bij aanwijzen, op de plek van de status.
          const ctl = dim || e.domain === 'cover' || e.domain === 'lock' || (e.domain === 'climate' && e.attrs.temperature != null) || (e.domain === 'media_player' && e.attrs.volume_level != null);
          return (
            <div
              key={id}
              className="card ha-card"
              style={{
                display: 'grid', gap: 8, padding: 12, transition: 'background .25s, border-color .25s',
                background: on ? 'var(--accent-soft)' : undefined, borderColor: on ? 'color-mix(in oklab, var(--accent) 35%, transparent)' : undefined,
                opacity: unavailable ? 0.5 : 1,
              }}
            >
              <button
                className="row"
                style={{ background: 'none', border: 0, padding: 0, gap: 10, textAlign: 'left', cursor: toggle || e.domain === 'scene' || e.domain === 'script' || e.domain === 'button' ? 'pointer' : 'default' }}
                disabled={unavailable}
                onClick={() => {
                  if (toggle) call(e, e.domain === 'media_player' ? 'media_play_pause' : 'toggle', undefined, e.domain === 'media_player' ? undefined : on ? 'off' : 'on');
                  else if (e.domain === 'scene' || e.domain === 'script') call(e, 'turn_on');
                  else if (e.domain === 'button') call(e, 'press');
                }}
                aria-label={`${label}: ${STATE_NL[state] ?? state}`}
              >
                <span style={{ width: 36, height: 36, borderRadius: 12, display: 'grid', placeItems: 'center', background: on ? 'var(--accent)' : 'var(--vlak, rgba(255,255,255,.07))', color: on ? 'var(--on-accent)' : 'var(--fg)', transition: 'background .25s', flex: 'none' }}>
                  <Icon size={18} />
                </span>
                <span style={{ minWidth: 0 }}>
                  <span style={{ display: 'block', fontWeight: 650, fontSize: 13.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={e.name}>{label}</span>
                  <span className={`muted num${ctl ? ' ha-sub' : ''}`} style={{ fontSize: 12 }}>
                    {e.domain === 'scene' || e.domain === 'button' ? lastUsed(e.state)
                      : e.domain === 'weather' ? weatherText(e)
                      : e.domain === 'sensor' ? `${e.state} ${e.unit}` : e.domain === 'climate' ? `${e.attrs.current_temperature ?? '–'}° → ${e.attrs.temperature ?? '–'}°`
                      : e.domain === 'light' && on && e.attrs.brightness ? `${Math.round((e.attrs.brightness / 255) * 100)}%`
                      : e.domain === 'cover' && e.attrs.current_position != null ? `${STATE_NL[state] ?? state} · ${e.attrs.current_position}%`
                      : e.domain === 'media_player' && e.attrs.media_title ? e.attrs.media_title : STATE_NL[state] ?? state}
                  </span>
                </span>
              </button>
              {dim && (
                <div className="ha-dim">
                  <Range label={`Helderheid ${label}`} min={1} max={100} value={Math.round(((e.attrs.brightness ?? 255) / 255) * 100)}
                    onCommit={(v) => call(e, 'turn_on', { brightness_pct: v })} />
                </div>
              )}
              {e.domain === 'cover' && (
                <div className="row ha-dim" style={{ gap: 6 }}>
                  <button className="icon-btn sm" aria-label="Open" onClick={() => call(e, 'open_cover')}><ChevronUp size={16} /></button>
                  <button className="icon-btn sm" aria-label="Stop" onClick={() => call(e, 'stop_cover')}><CirclePause size={16} /></button>
                  <button className="icon-btn sm" aria-label="Dicht" onClick={() => call(e, 'close_cover')}><ChevronDown size={16} /></button>
                </div>
              )}
              {e.domain === 'climate' && e.attrs.temperature != null && (
                <div className="row ha-dim" style={{ gap: 6 }}>
                  <button className="icon-btn sm" aria-label="Kouder" onClick={() => call(e, 'set_temperature', { temperature: e.attrs.temperature - (e.attrs.target_temp_step ?? 0.5) })}><Minus size={16} /></button>
                  <b className="num" style={{ flex: 1, textAlign: 'center' }}>{e.attrs.temperature}°</b>
                  <button className="icon-btn sm" aria-label="Warmer" onClick={() => call(e, 'set_temperature', { temperature: e.attrs.temperature + (e.attrs.target_temp_step ?? 0.5) })}><Plus size={16} /></button>
                </div>
              )}
              {e.domain === 'media_player' && e.attrs.volume_level != null && (
                <div className="ha-dim"><Range label={`Volume ${label}`} min={0} max={100} value={Math.round(e.attrs.volume_level * 100)} onCommit={(v) => call(e, 'volume_set', { volume_level: v / 100 })} /></div>
              )}
              {e.domain === 'lock' && (
                <div className="ha-dim"><button className="btn small" onClick={() => call(e, state === 'locked' ? 'unlock' : 'lock')}>{state === 'locked' ? 'Openen' : 'Op slot'}</button></div>
              )}
            </div>
          );
        })}
      </div>
      <div className="row" style={{ justifyContent: 'flex-end' }}><Updated at={at} error={error} /></div>
    </div>
  );
}

// Scènes en knoppen hebben als status het tijdstip van de laatste keer; toon dat leesbaar.
function lastUsed(state: string) {
  const t = Date.parse(state);
  if (Number.isNaN(t)) return 'Tik om te starten';
  const a = ago((Date.now() - t) / 1000);
  return a === 'net' ? 'Net gestart' : `${a} geleden gestart`;
}
