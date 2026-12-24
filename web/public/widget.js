// OnyxDash: echte iPhone-widgets (Scriptable). Instellen en kopiëren op dash.example.com/widgets.
// 1. Start dit script één keer in Scriptable en kies een widget: het id gaat naar je klembord.
// 2. Zet een Scriptable-widget neer, houd hem ingedrukt › Wijzig widget: Script = dit script, Parameter = het id.
// De opmaak (kleur, raster, balken…) stel je in op de widgetpagina; het script tekent wat het dashboard zegt.
const BASE = 'https://dash.example.com';
const KC = 'onyxdash-widget';
// Het dashboard vult dit in bij "Script kopiëren" (sleutel + Cloudflare-token), zodat je niets hoeft te typen.
const PRESET = null;

function creds() {
  const c = Keychain.contains(KC) ? JSON.parse(Keychain.get(KC)) : null;
  if (PRESET && (!c || c.key !== PRESET.key)) { Keychain.set(KC, JSON.stringify(PRESET)); return PRESET; }
  return c;
}

async function getJSON(path, c) {
  const r = new Request(BASE + path);
  // in één keer zetten: r.headers geeft in Scriptable een kopie terug, dus erin schrijven doet niets
  const h = { 'x-widget-key': c.key };
  if (c.id) { h['CF-Access-Client-Id'] = c.id; h['CF-Access-Client-Secret'] = c.secret; }
  r.headers = h;
  r.timeoutInterval = 30;
  const txt = await r.loadString();
  let d;
  try { d = JSON.parse(txt); } catch { throw new Error(`Geen antwoord van het dashboard (${r.response?.statusCode ?? '?'}). Kopieer het script opnieuw op dash.example.com/widgets.`); }
  if (d && d.error) throw new Error(d.error);
  return d;
}

// Widgetmaten in punten per schermbreedte; zelfde getallen als het voorbeeld op de widgetpagina.
function size(family) {
  const sw = Device.screenSize().width;
  const t = sw >= 428 ? [170, 364, 382] : sw >= 390 ? [158, 338, 354] : sw >= 375 ? [148, 321, 324] : [141, 292, 311];
  return { small: [t[0], t[0]], medium: [t[1], t[0]], large: [t[1], t[2]], extraLarge: [t[1] * 2 + 16, t[2]],
    accessoryRectangular: [160, 72], accessoryCircular: [72, 72], accessoryInline: [220, 20] }[family] || [t[1], t[0]];
}

// ---- kleuren (zelfde regels als het voorbeeld)
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => '#' + hex(a).map((x, i) => Math.round(x + (hex(b)[i] - x) * t).toString(16).padStart(2, '0')).join('');
const light = (h) => { const [r, g, b] = hex(h); return 0.299 * r + 0.587 * g + 0.114 * b > 150; };
function palette(d) {
  const a = d.accent || '#D7FFE0';
  if (d.bg === 'solid') {
    const bg = d.bgColor || '#101010', l = light(bg);
    return { bg: [new Color(bg), new Color(bg)], fg: new Color(l ? '#111111' : '#F2F5F3'), muted: new Color(l ? '#55595a' : '#9aa29e'), accent: new Color(l ? mix(a, '#000000', 0.5) : a), bar: a };
  }
  const dyn = (l, dk) => Color.dynamic(new Color(l), new Color(dk));
  const bg = d.bg === 'tint' ? [dyn(mix(a, '#ffffff', 0.6), mix(a, '#050505', 0.75)), dyn(mix(a, '#ffffff', 0.8), '#050505')] : [dyn('#F4F6F5', '#10161B'), dyn('#E6EAE8', '#050505')];
  return { bg, fg: dyn('#111111', '#F2F5F3'), muted: dyn('#6b6f6d', '#8b938f'), accent: dyn(mix(a, '#000000', 0.5), a), bar: a };
}

function txt(stack, s, font, color, lines = 1) {
  const t = stack.addText(String(s));
  t.font = font; t.textColor = color; t.lineLimit = lines; t.minimumScaleFactor = 0.6;
  return t;
}
function barImg(pct, w, h, color) {
  const c = new DrawContext(); c.size = new Size(w, h); c.opaque = false; c.respectScreenScale = true;
  const p = (x) => { const r = new Path(); r.addRoundedRect(new Rect(0, 0, Math.max(h, x), h), h / 2, h / 2); return r; };
  c.addPath(p(w)); c.setFillColor(new Color('#888888', 0.25)); c.fillPath();
  if (pct > 0) { c.addPath(p(w * pct)); c.setFillColor(new Color(color)); c.fillPath(); }
  return c.getImage();
}
function bar(stack, pct, w, h, color) { const i = stack.addImage(barImg(pct, w, h, color)); i.imageSize = new Size(w, h); }
function ring(pct) {
  const s = 72, c = new DrawContext(); c.size = new Size(s, s); c.opaque = false; c.respectScreenScale = true;
  const arc = (to) => { const p = new Path(); const pts = []; for (let i = 0; i <= 60 * to; i++) { const a = -Math.PI / 2 + (i / 60) * 2 * Math.PI; pts.push(new Point(s / 2 + 31 * Math.cos(a), s / 2 + 31 * Math.sin(a))); } p.addLines(pts); return p; };
  c.setLineWidth(6);
  c.addPath(arc(1)); c.setStrokeColor(new Color('#ffffff', 0.25)); c.strokePath();
  if (pct > 0) { c.addPath(arc(pct)); c.setStrokeColor(new Color('#ffffff')); c.strokePath(); }
  return c.getImage();
}
function row(stack, r, p, w, fs = 13) {
  const v = stack.addStack(); v.layoutVertically(); v.spacing = 2;
  const h = v.addStack(); h.centerAlignContent(); h.size = new Size(w, 0);
  txt(h, r.label, Font.mediumSystemFont(fs), p.muted); h.addSpacer();
  txt(h, r.value, Font.semiboldRoundedSystemFont(fs), p.fg);
  if (r.pct != null) bar(v, r.pct, w, 3, p.bar);
}

function nativeWidget(d, family) {
  const w = new ListWidget();
  const p = palette(d);
  const rows = d.rows || [];
  const [first, ...rest] = rows;
  const hm = new Date(d.at || Date.now()).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });

  if (family === 'accessoryInline') { txt(w, `${d.header === false ? '' : d.name + ': '}${first ? first.value : '–'}`, Font.systemFont(12), Color.white()); return w; }
  if (family === 'accessoryCircular') {
    w.addAccessoryWidgetBackground = true;
    if (first && first.pct != null) w.backgroundImage = ring(first.pct);
    const s = w.addStack(); s.layoutVertically();
    const a = s.addStack(); a.addSpacer(); txt(a, first ? first.value : '–', Font.boldRoundedSystemFont(14), Color.white()); a.addSpacer();
    const b = s.addStack(); b.addSpacer(); txt(b, first ? first.label : d.name, Font.systemFont(9), Color.white()); b.addSpacer();
    return w;
  }
  if (family === 'accessoryRectangular') {
    if (d.header !== false) txt(w, d.name, Font.boldSystemFont(13), Color.white());
    for (const r of rows.slice(0, d.header !== false ? 2 : 3)) row(w, r, { fg: Color.white(), muted: new Color('#ffffff', 0.7), bar: '#ffffff' }, 156, 12);
    return w;
  }

  const [W] = size(family);
  const inner = W - 32;
  const g = new LinearGradient(); g.colors = p.bg; g.locations = [0, 1]; w.backgroundGradient = g;
  w.setPadding(14, 16, 14, 16);
  if (d.header !== false) { txt(w, d.name.toUpperCase(), Font.boldSystemFont(11), p.muted); w.addSpacer(family === 'small' ? 6 : 8); }
  const style = d.style || 'hero';

  if (style === 'grid') {
    const cols = family === 'small' ? 2 : 3;
    const max = family === 'small' ? 4 : family === 'medium' ? 6 : 12;
    const cw = (inner - (cols - 1) * 10) / cols;
    const list = w.addStack(); list.layoutVertically(); list.spacing = 10;
    const cells = rows.slice(0, max);
    for (let i = 0; i < cells.length; i += cols) {
      const line = list.addStack(); line.spacing = 10;
      for (const r of cells.slice(i, i + cols)) {
        const c = line.addStack(); c.layoutVertically(); c.size = new Size(cw, 0); c.spacing = 1;
        txt(c, r.value, Font.semiboldRoundedSystemFont(family === 'small' ? 17 : 19), p.accent);
        txt(c, r.label, Font.mediumSystemFont(11), p.muted);
        if (r.pct != null) { c.addSpacer(2); bar(c, r.pct, cw, 3, p.bar); }
      }
    }
  } else if (style === 'list') {
    const list = w.addStack(); list.layoutVertically(); list.spacing = 5;
    for (const r of rows.slice(0, family === 'large' ? 12 : 4)) row(list, r, p, inner);
  } else {
    const big = (stack, bw) => {
      if (!first) return;
      txt(stack, first.value, Font.boldRoundedSystemFont(family === 'small' ? 30 : 36), p.accent);
      txt(stack, first.label, Font.mediumSystemFont(12), p.muted);
      if (first.pct != null) { stack.addSpacer(4); bar(stack, first.pct, bw, 5, p.bar); }
    };
    if (family === 'medium') {
      const lw = Math.round(inner * 0.42), rw = inner - lw - 16;
      const h = w.addStack(); h.topAlignContent();
      const l = h.addStack(); l.layoutVertically(); l.size = new Size(lw, 0); big(l, lw);
      h.addSpacer(16);
      const r = h.addStack(); r.layoutVertically(); r.spacing = 5;
      for (const x of rest.slice(0, 4)) row(r, x, p, rw);
    } else {
      big(w, inner);
      w.addSpacer(8);
      const list = w.addStack(); list.layoutVertically(); list.spacing = 5;
      for (const x of rest.slice(0, family === 'small' ? 2 : 10)) row(list, x, p, inner);
    }
  }
  w.addSpacer();
  if (d.updated) txt(w, `bijgewerkt ${hm}`, Font.systemFont(10), p.muted);
  return w;
}

function errorWidget(text) {
  const w = new ListWidget();
  w.backgroundColor = new Color('#050505');
  txt(w, text, Font.mediumSystemFont(12), new Color('#D7FFE0'), 0);
  return w;
}

const c = creds();
if (config.runsInWidget || config.runsInAccessoryWidget) {
  let w, refresh = 15;
  try {
    if (!c) throw new Error('Kopieer het script op dash.example.com/widgets en plak het hier opnieuw.');
    const id = String(args.widgetParameter || '').trim().replace(/^n:/, '').split(/\s+/)[0];
    if (!id) throw new Error('Kies een widget: start het script in Scriptable en plak het id bij Parameter.');
    const d = await getJSON(`/api/widget/native/${encodeURIComponent(id)}`, c);
    w = nativeWidget(d, config.widgetFamily);
    w.url = d.url || `${BASE}/widgets`;
    refresh = d.refresh || 15;
  } catch (e) {
    w = errorWidget(String(e.message || e));
  }
  w.refreshAfterDate = new Date(Date.now() + refresh * 60_000);
  Script.setWidget(w);
} else {
  try {
    if (!c) throw new Error('Kopieer het script op dash.example.com/widgets: dan zitten de sleutels erin.');
    const list = await getJSON('/api/widget/native', c);
    if (!list.length) throw new Error('Nog geen widgets. Maak er een op dash.example.com/widgets.');
    const m = new Alert();
    m.title = 'Kies een widget';
    m.message = 'Het id gaat naar je klembord: plak het bij Parameter van de widget.';
    for (const n of list) m.addAction(n.name);
    m.addCancelAction('Klaar');
    const i = await m.presentSheet();
    if (i >= 0) {
      Pasteboard.copy(list[i].id);
      await nativeWidget(await getJSON(`/api/widget/native/${encodeURIComponent(list[i].id)}`, c), 'medium').presentMedium();
    }
  } catch (e) {
    const a = new Alert();
    a.title = 'Lukt niet';
    a.message = String(e.message || e);
    a.addCancelAction('OK');
    await a.present();
  }
}
Script.complete();
