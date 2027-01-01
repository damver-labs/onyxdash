// Klok, weer en zoeken: werken zonder koppeling.
import { useEffect, useState } from 'react';
import { kaal } from '../kaal.ts';
import { AlarmClock, Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, Droplet, Droplets, Gauge, House, Moon, Search as SearchIcon, Sun, Sunrise, Sunset, Thermometer, Wind, type LucideIcon } from 'lucide-react';
import { api, op, usePoll } from '../api.ts';
import { STATE_NL, weatherText, type Entity } from './homeassistant.tsx';
import { Empty, Updated } from '../ui/controls.tsx';
import type { WidgetProps } from '../registry.tsx';

function greeting(h: number) {
  if (h < 6) return 'Goedenacht';
  if (h < 12) return 'Goedemorgen';
  if (h < 18) return 'Goedemiddag';
  return 'Goedenavond';
}

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

export function ClockWidget({ widget }: WidgetProps) {
  const [now, setNow] = useState(new Date());
  const s = widget.settings;
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), s.seconds ? 1000 : 10_000);
    return () => clearInterval(t);
  }, [s.seconds]);
  const time = now.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit', ...(s.seconds ? { second: '2-digit' } : {}) });
  return (
    <div style={{ display: 'grid', alignContent: 'center', height: '100%', gap: 4 }}>
      {s.greet !== false && <div className="muted" style={{ fontWeight: 600 }}>{greeting(now.getHours())}{s.name ? `, ${s.name}` : ''}</div>}
      <div className="num klok-tijd" style={{ fontSize: 'clamp(40px, 6vw, 72px)', fontWeight: 700, letterSpacing: '-0.04em', lineHeight: 1 }}>{time}</div>
      {s.date !== false && <div className="muted">{cap(now.toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' }))}</div>}
      {s.integration && (s.entities ?? []).length > 0 && <ClockChips integration={s.integration} ids={s.entities} names={s.names ?? {}} />}
    </div>
  );
}

// Waarden uit Home Assistant als rij pillen onder de klok (temperatuur, vocht, licht, thuis, wekker).
function ClockChips({ integration, ids, names }: { integration: string; ids: string[]; names: Record<string, string> }) {
  const { data } = usePoll<Entity[]>(() => op(integration, 'states', { ids }), 30, [integration, ids.join()]);
  if (!data) return null;
  const byId = new Map(data.map((e) => [e.id, e]));
  return (
    <div className="row wrap" style={{ gap: 8, marginTop: 10 }}>
      {ids.map((id) => {
        const e = byId.get(id);
        if (!e) return null;
        const { Icon, color } = chipLook(e);
        return (
          <span key={id} className="chip num" title={names[id] || e.name} style={{ gap: 7, padding: '6px 12px', fontSize: 14, fontWeight: 650 }}>
            <Icon size={16} style={{ color }} />{names[id] ? `${names[id]} ` : ''}{chipValue(e)}
          </span>
        );
      })}
    </div>
  );
}

export function chipLook(e: Entity): { Icon: LucideIcon; color: string } {
  const dc = e.attrs.device_class;
  if (e.domain === 'weather') return { Icon: CloudSun, color: 'var(--warn)' };
  if (dc === 'temperature') return { Icon: Thermometer, color: 'var(--warn)' };
  if (dc === 'humidity') return { Icon: Droplet, color: 'var(--accent)' };
  if (dc === 'illuminance') return { Icon: Sun, color: 'var(--warn)' };
  if (e.domain === 'person' || e.domain === 'device_tracker') return { Icon: House, color: 'var(--ok)' };
  if (dc === 'timestamp' || e.domain === 'input_datetime') return { Icon: AlarmClock, color: 'var(--err)' };
  return { Icon: Gauge, color: 'var(--muted)' };
}

export function chipValue(e: Entity) {
  const st = e.state;
  if (st === 'unavailable' || st === 'unknown') return '–';
  if (e.domain === 'weather') return weatherText(e);
  if (e.domain === 'person' || e.domain === 'device_tracker') return st === 'home' ? 'Thuis' : st === 'not_home' ? 'Weg' : st;
  if (e.attrs.device_class === 'timestamp' || e.domain === 'input_datetime') {
    const d = new Date(/^\d{2}:\d{2}/.test(st) ? `1970-01-01T${st}` : st.replace(' ', 'T'));
    if (Number.isNaN(d.getTime())) return st;
    const time = d.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
    return /^\d{2}:\d{2}/.test(st) ? time : `${d.toLocaleDateString('nl-NL', { weekday: 'short' })} ${time}`;
  }
  const n = Number(st);
  if (st !== '' && Number.isFinite(n)) {
    const v = n.toLocaleString('nl-NL', { maximumFractionDigits: Math.abs(n) >= 100 ? 0 : 1 });
    return e.unit ? `${v}${e.unit === '%' ? '' : ' '}${e.unit}` : v;
  }
  return STATE_NL[st] ?? st;
}

// WMO-weercodes van Open-Meteo naar een icoon en tekst.
export function weatherInfo(code: number, day = true) {
  if (code === 0) return { Icon: day ? Sun : Moon, text: 'Helder' };
  if (code <= 2) return { Icon: CloudSun, text: 'Licht bewolkt' };
  if (code === 3) return { Icon: Cloud, text: 'Bewolkt' };
  if (code <= 48) return { Icon: CloudFog, text: 'Mist' };
  if (code <= 57) return { Icon: CloudDrizzle, text: 'Motregen' };
  if (code <= 67 || (code >= 80 && code <= 82)) return { Icon: CloudRain, text: 'Regen' };
  if (code <= 77 || code === 85 || code === 86) return { Icon: CloudSnow, text: 'Sneeuw' };
  return { Icon: CloudLightning, text: 'Onweer' };
}

export function WeatherWidget({ widget, compact }: WidgetProps) {
  const s = widget.settings;
  const has = typeof s.lat === 'number' && typeof s.lon === 'number';
  const { data, error, at } = usePoll(has ? () => api(`/weather?lat=${s.lat}&lon=${s.lon}`) : null, 600, [s.lat, s.lon]);
  if (!has) return <Empty>Kies een plaats in de instellingen van deze tegel.</Empty>;
  if (!data) return <Empty>{error ?? 'Weer ophalen…'}</Empty>;
  const c = data.current;
  const { Icon, text } = weatherInfo(c.weather_code, c.is_day === 1);
  const big = s.detail !== false;
  const hourStart = data.hourly.time.findIndex((t: string) => new Date(t) >= new Date(Date.now() - 3_600_000));
  const hours = data.hourly.time.slice(hourStart, hourStart + 8).map((t: string, i: number) => ({
    t, temp: data.hourly.temperature_2m[hourStart + i], rain: data.hourly.precipitation_probability[hourStart + i], code: data.hourly.weather_code[hourStart + i],
  }));
  const hm = (iso: string) => iso.slice(11, 16);
  if (compact) {
    const lo = Math.round(data.daily.temperature_2m_min[0]), hi = Math.round(data.daily.temperature_2m_max[0]);
    return (
      <div className="row num" style={{ gap: 12 }}>
        <Icon size={28} strokeWidth={1.6} color="var(--accent)" />
        <b style={{ fontSize: 26, letterSpacing: '-0.02em' }}>{Math.round(c.temperature_2m)}°</b>
        <span className="muted" style={{ fontSize: 13, flex: 1, minWidth: 0 }}>{text} · {s.place}</span>
        <span className="faint" style={{ fontSize: 13 }}>{lo}° / {hi}°</span>
      </div>
    );
  }
  // Zonder tegel (bovenaan Home): groot nu, daaronder de komende dagen op een rij.
  if (kaal(widget)) {
    return (
      <div className="wx-held">
        <div className="row" style={{ gap: 16, justifyContent: 'flex-end' }}>
          <Icon size={52} strokeWidth={1.4} color="var(--acc)" />
          <b className="num wx-temp">{Math.round(c.temperature_2m)}°</b>
          <div className="stack muted num" style={{ gap: 1, fontSize: 14 }}>
            <b style={{ color: 'var(--inkt)', fontSize: 15 }}>{text} · {s.place}</b>
            <span>voelt {Math.round(c.apparent_temperature)}° · {Math.round(c.wind_speed_10m)} km/u · {c.relative_humidity_2m}%</span>
          </div>
        </div>
        <div className="wx-dagen">
          {data.daily.time.slice(0, 6).map((d: string, i: number) => {
            const { Icon: I } = weatherInfo(data.daily.weather_code[i]);
            return (
              <div key={d} className="num">
                <span>{i === 0 ? 'Vandaag' : cap(new Date(d).toLocaleDateString('nl-NL', { weekday: 'short' }))}</span>
                <I size={18} />
                <b>{Math.round(data.daily.temperature_2m_max[i])}°</b>
                <span>{Math.round(data.daily.temperature_2m_min[i])}°</span>
              </div>
            );
          })}
        </div>
      </div>
    );
  }
  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="row" style={{ gap: 14 }}>
        <Icon size={44} strokeWidth={1.5} color="var(--accent)" />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="num" style={{ fontSize: 40, fontWeight: 700, lineHeight: 1, letterSpacing: '-0.03em' }}>{Math.round(c.temperature_2m)}°</div>
          <div className="muted" style={{ fontSize: 13 }}>{text} · {s.place}</div>
        </div>
        <div className="stack muted num" style={{ gap: 2, fontSize: 12.5, justifyItems: 'end' }}>
          <span>voelt {Math.round(c.apparent_temperature)}°</span>
          <span className="row" style={{ gap: 4 }}><Wind size={13} /> {Math.round(c.wind_speed_10m)} km/u</span>
          <span className="row" style={{ gap: 4 }}><Droplets size={13} /> {c.relative_humidity_2m}%</span>
        </div>
      </div>
      {big && (
        <div className="row" style={{ gap: 6, overflowX: 'auto' }}>
          {hours.map((h: any) => {
            const { Icon: I } = weatherInfo(h.code);
            return (
              <div key={h.t} className="card num" style={{ padding: '8px 6px', minWidth: 52, textAlign: 'center', fontSize: 12 }}>
                <div className="faint">{hm(h.t)}</div>
                <I size={16} style={{ margin: '4px auto' }} />
                <div style={{ fontWeight: 700 }}>{Math.round(h.temp)}°</div>
                <div className="faint">{h.rain}%</div>
              </div>
            );
          })}
        </div>
      )}
      <div className="list" style={{ gap: 4 }}>
        {data.daily.time.slice(0, big ? 6 : 3).map((d: string, i: number) => {
          const { Icon: I } = weatherInfo(data.daily.weather_code[i]);
          const lo = Math.round(data.daily.temperature_2m_min[i]), hi = Math.round(data.daily.temperature_2m_max[i]);
          return (
            <div key={d} className="row num" style={{ fontSize: 13.5, gap: 10 }}>
              <span style={{ width: 52 }} className="muted">{i === 0 ? 'Vandaag' : cap(new Date(d).toLocaleDateString('nl-NL', { weekday: 'short' }))}</span>
              <I size={16} />
              <span className="faint" style={{ width: 36 }}>{data.daily.precipitation_probability_max[i]}%</span>
              <span style={{ flex: 1 }} />
              <span className="faint">{lo}°</span>
              <span style={{ fontWeight: 700, width: 30, textAlign: 'right' }}>{hi}°</span>
            </div>
          );
        })}
      </div>
      {big && (
        <div className="row muted num" style={{ fontSize: 12.5, gap: 14 }}>
          <span className="row" style={{ gap: 5 }}><Sunrise size={14} /> {hm(data.daily.sunrise[0])}</span>
          <span className="row" style={{ gap: 5 }}><Sunset size={14} /> {hm(data.daily.sunset[0])}</span>
          <span style={{ flex: 1 }} />
          <Updated at={at} error={error} />
        </div>
      )}
    </div>
  );
}

const ENGINES: Record<string, string> = {
  google: 'https://www.google.com/search?q=',
  duckduckgo: 'https://duckduckgo.com/?q=',
  bing: 'https://www.bing.com/search?q=',
  youtube: 'https://www.youtube.com/results?search_query=',
};

export function SearchWidget({ widget }: WidgetProps) {
  const [q, setQ] = useState('');
  return (
    <form
      style={{ display: 'grid', alignContent: 'center', height: '100%' }}
      onSubmit={(e) => {
        e.preventDefault();
        if (q.trim()) window.open((ENGINES[widget.settings.engine] ?? ENGINES.google) + encodeURIComponent(q.trim()), '_blank', 'noopener');
        setQ('');
      }}
    >
      <div className="row" style={{ position: 'relative' }}>
        <SearchIcon size={18} style={{ position: 'absolute', left: 14 }} className="muted" />
        <input className="input" style={{ paddingLeft: 42, borderRadius: 999, minHeight: 48 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Zoeken op het web…" aria-label="Zoeken" />
      </div>
    </form>
  );
}
