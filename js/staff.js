// Solfej Lab — js/staff.js
// Perde grafiği (sent grafiği), porte görünümü (canvas çift porte, nota başları) ve ayrı VexFlow porte paneli.

import { CONFIG } from './config.js';
import { loadUiState, saveUiState } from './nav.js';
import { LETTERS, MINUS, S, VIEW_MODES, clamp, isYeniTema, makeStaffMap, melodyNotation, staffStep } from './pure.js';
import { loadScriptGlobal } from './audio.js';
import { exercise, fsm, isNoteRevealed, mode, noteState, practiceTitle, session, setText, ui } from './ui.js';

// ── Perde grafiği (zaman içinde hedefe göre sapma) — canvas ──
//  staffMode = true → porte görünümü (drawStaffContour); false → eski sent grafiği
//  lineMode  = false → "Porte" görünümü: akan çizgi ve olay işaretleri çizilmez (yalnız hedef ve canlı nota başı)
export const contour = {
  pts: [], marks: [], w: 0, h: 0, dpr: 1, ctx: null, colors: null, mono: 'monospace',
  staffMode: false, lineMode: true, G: null, layer: null, map: null, mapNotes: null,
};
export function setupContour() {
  const cv = ui.contour;
  contour.ctx = cv.getContext('2d');
  readContourColors();
  // CSS boyutu (genişlik %100, yükseklik --view-h) ekrandan okunur; iç çözünürlük = CSS boyutu × devicePixelRatio (en fazla 2)
  const measure = () => {
    const r = cv.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (w === contour.w && h === contour.h && dpr === contour.dpr && cv.width === Math.round(w * dpr)) return;   // değişmediyse tuval silinmez
    contour.w = w; contour.h = h; contour.dpr = dpr;
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    drawContour(performance.now());
  };
  let raf = 0;
  const schedule = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; measure(); }); };
  contour.w = 0;
  measure();
  if ('ResizeObserver' in window) new ResizeObserver(schedule).observe(cv);
  window.addEventListener('resize', schedule);
  // Telefon/tablet döndürülünce: tarayıcı yeni boyutu biraz gecikmeyle verir
  window.addEventListener('orientationchange', () => { schedule(); setTimeout(schedule, 300); });
  // Piksel oranı değişince (yakınlaştırma, başka ekrana taşıma) boyut aynı kalsa da iç çözünürlük yenilenir
  const watchDpr = () => {
    const mq = window.matchMedia?.(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    mq?.addEventListener?.('change', () => { schedule(); watchDpr(); }, { once: true });
  };
  watchDpr();
}
/** Tuval renklerini :root'tan okur (açılışta ve tema değişince) */
export function readContourColors() {
  const cs = getComputedStyle(document.documentElement);
  const v = (name, fb) => cs.getPropertyValue(name).trim() || fb;
  // Renkler css/style.css'teki :root değişkenlerinden (palet tek yerden değişir); ikinci değer yedek
  contour.colors = {
    accent: v('--accent', '#8aa4ff'), green: v('--green', '#34d399'), red: v('--red', '#f87171'),
    yellow: v('--yellow', '#fbbf24'),
    muted: v('--muted', '#8894ab'), grid: v('--chart-grid', 'rgba(148,163,184,.14)'), zero: v('--chart-zero', 'rgba(255,255,255,.30)'),
    band: v('--chart-band', 'rgba(52,211,153,.12)'), mark: v('--chart-mark', 'rgba(148,163,184,.40)'),
    staff: v('--staff-line', 'rgba(203,213,225,.42)'), clef: v('--staff-clef', 'rgba(226,232,240,.82)'), c4: v('--staff-c4', 'rgba(203,213,225,.30)'),
    head: v('--staff-head', 'rgba(203,213,225,.78)'), guide: v('--staff-guide', 'rgba(138,164,255,.55)'),
  };
  contour.mono = v('--mono', 'monospace');
}
/** Tuval renkleri değişti (tema ya da açık/koyu mod): renkler yeniden okunur, porte katmanı yeniden çizilir */
export function refreshCanvasColors() {
  readContourColors();
  contour.G = null;                                 // önbellekteki porte katmanı yeni renklerle kurulsun
  drawContour(performance.now());
  scheduleStaffDraw();
}
/** midi: puanlamadaki gibi katlanmış perde (hedef.midi + sent/100) → porte basamağı burada, yazım bağlamıyla hesaplanır */
export function pushContour(t, cents, held, midi = NaN, zone = 'none') {
  contour.pts.push({ t, c: cents, h: held, s: staffMapFor(exercise.notes)(midi), z: zone });
  const cutoff = t - CONFIG.UI.CONTOUR_SECONDS * 1000 - 500;
  while (contour.pts.length && contour.pts[0].t < cutoff) contour.pts.shift();
}
export function markContour(t, label) {
  contour.marks.push({ t, label });
  const cutoff = t - CONFIG.UI.CONTOUR_SECONDS * 1000 - 500;
  while (contour.marks.length && contour.marks[0].t < cutoff) contour.marks.shift();
}
export function drawContour(now) {
  const { ctx, w: W, h: H, dpr, colors: C } = contour;
  if (!ctx || !C) return;
  if (document.hidden || !ui.contour.offsetParent) return;   // görünmeyen bölüm / kapalı porte çizilmez (telefonda pil ve işlemci)
  if (contour.staffMode) { drawStaffContour(now); return; }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const span = CONFIG.UI.CONTOUR_SECONDS * 1000, R = CONFIG.UI.CONTOUR_RANGE_CENTS;
  const L = 42, RM = 10, T = 10, B = 10, pw = Math.max(1, W - L - RM), ph = Math.max(1, H - T - B);
  const X = (t) => L + ((t - (now - span)) / span) * pw;
  const Y = (c) => T + ph / 2 - (clamp(c, -R, R) / R) * (ph / 2);

  const tol = Math.min(CONFIG.TOLERANCE_CENTS, R);              // tolerans bandı (hafif yeşil yıkama)
  ctx.fillStyle = C.band;
  ctx.fillRect(L, Y(tol), pw, Y(-tol) - Y(tol));

  ctx.font = `11px ${contour.mono}`;                             // ızgara: ince, düz çizgiler
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (const c of [R, R / 2, 0, -R / 2, -R]) {
    const y = Math.round(Y(c)) + 0.5;
    ctx.strokeStyle = c === 0 ? C.zero : C.grid;
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(L, y); ctx.lineTo(L + pw, y); ctx.stroke();
    ctx.fillStyle = C.muted;
    ctx.fillText(c === 0 ? '0' : `${c > 0 ? '+' : MINUS}${Math.round(Math.abs(c))}`, L - 6, y);
  }

  ctx.textAlign = 'left';                                        // olay işaretleri (▶ soru, ✓ doğrulama)
  ctx.textBaseline = 'top';
  for (const m of contour.marks) {
    const x = Math.round(X(m.t)) + 0.5;
    if (x < L || x > L + pw) continue;
    ctx.strokeStyle = C.mark;
    ctx.beginPath(); ctx.moveTo(x, T); ctx.lineTo(x, T + ph); ctx.stroke();
    ctx.fillStyle = C.muted;
    ctx.fillText(m.label, x + 3, T + 1);
  }

  const pts = contour.pts;                                       // okunan perde: 2 px çizgi
  const stroke = (pick, color, width) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    let open = false, prevT = -Infinity;
    for (const p of pts) {
      const ok = Number.isFinite(p.c) && pick(p) && p.t - prevT < 120;
      const x = X(p.t), y = Y(p.c);
      if (!Number.isFinite(p.c) || !pick(p)) { open = false; prevT = p.t; continue; }
      if (!open || !ok) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      open = true;
      prevT = p.t;
    }
    ctx.stroke();
  };
  stroke(() => true, C.accent, 2);
  stroke((p) => p.h, C.green, 3);
  ctx.fillStyle = C.red;                                         // aralık dışına taşan kareler: kenarda kırmızı çentik
  for (const p of pts) {
    if (!Number.isFinite(p.c) || Math.abs(p.c) <= R) continue;
    const x = X(p.t);
    if (x < L) continue;
    ctx.fillRect(x - 1, p.c > 0 ? T : T + ph - 3, 2, 3);
  }
}


// ── Porte görünümü: perde grafiği sol + fa anahtarlı çift porte üzerinde (canvas; VexFlow gerekmez) ──
//  Konumlar makeStaffMap() ile (PURE). Değişmeyen katman (çizgiler, anahtarlar, Do4) önbellekte tutulur;
//  her karede yalnızca çizgi, kılavuz ve nota başları çizilir.
export const STAFF_LINES = [18, 20, 22, 24, 26, 30, 32, 34, 36, 38];   // fa: Sol2 Si2 Re3 Fa3 La3 · sol: Mi4 Sol4 Si4 Re5 Fa5
export const C4_STEP = 28;
export const CLEF_FONT = '"Bravura Text", "Noto Music", "Segoe UI Symbol", "Apple Symbols", "Noto Sans Symbols 2", "FreeSerif", serif';
export let musicGlyphs = null;                 // 𝄞 / 𝄢 yazı tipinde var mı? (ilk çizimde bir kez sınanır)

/** Alıştırmanın yazım bağlamına göre perde → basamak (alıştırma değişince yeniden kurulur) */
export function staffMapFor(notes) {
  if (contour.mapNotes !== notes || !contour.map) { contour.map = makeStaffMap(notes); contour.mapNotes = notes; }
  return contour.map;
}

/** Anahtar karakteri gerçekten çiziliyor mu? Eksik karakter kutusuyla (atanmamış U+1D127) karşılaştırılır */
export function musicGlyphsAvailable() {
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 48;
    const g = c.getContext('2d', { willReadFrequently: true });
    const ink = (ch) => {
      g.clearRect(0, 0, 48, 48);
      g.font = `32px ${CLEF_FONT}`;
      g.textBaseline = 'middle';
      g.fillStyle = '#000';
      g.fillText(ch, 8, 24);
      return g.getImageData(0, 0, 48, 48).data;
    };
    const clef = ink('\u{1D11E}'), missing = ink('\u{1D127}');
    let filled = 0, differ = 0;
    for (let i = 3; i < clef.length; i += 4) { if (clef[i] > 40) filled++; if (Math.abs(clef[i] - missing[i]) > 40) differ++; }
    return filled > 30 && differ > 30;
  } catch { return false; }
}

/** Yerleşim: basamak aralığı register'a göre (en az Do2 altı – La5 üstü), yarım aralık = canvas yüksekliğine göre */
export function staffGeometry() {
  const key = `${contour.w}x${contour.h}@${contour.dpr}|${CONFIG.REGISTER.minMidi}-${CONFIG.REGISTER.maxMidi}`;
  if (contour.G && contour.G.key === key && contour.layer) return contour.G;
  const W = contour.w, H = contour.h, base = makeStaffMap();
  const lo = Math.min(16, Math.floor(base(CONFIG.REGISTER.minMidi)) - 2);
  const hi = Math.max(42, Math.ceil(base(CONFIG.REGISTER.maxMidi)) + 3);
  const T = 6, half = Math.max(2, (H - 12) / (hi - lo));
  const G = {
    key, W, H, lo, hi, T, half, x0: 8, L: 52, right: W - 6,
    xNow: W - Math.max(36, half * 4.4),                       // "şimdi": nota başları sütunu
    Y: (p) => T + (hi - clamp(p, lo, hi)) * half,
  };
  contour.G = G;
  buildStaffLayer(G);
  return G;
}

/** Değişmeyen katman: porte çizgileri, sistem çizgisi, anahtarlar, Do4 kılavuzu (önbellek canvas'ı) */
export function buildStaffLayer(G) {
  const cv = contour.layer || (contour.layer = document.createElement('canvas'));
  cv.width = Math.max(1, Math.round(G.W * contour.dpr));
  cv.height = Math.max(1, Math.round(G.H * contour.dpr));
  const g = cv.getContext('2d'), C = contour.colors;
  g.setTransform(contour.dpr, 0, 0, contour.dpr, 0, 0);
  g.clearRect(0, 0, G.W, G.H);
  const hline = (p, x1, x2) => { const y = Math.round(G.Y(p)) + 0.5; g.beginPath(); g.moveTo(x1, y); g.lineTo(x2, y); g.stroke(); };
  g.lineWidth = 1;
  g.strokeStyle = C.c4;                                          // ortada Do4: kesik ek çizgi
  g.setLineDash([3, 5]);
  hline(C4_STEP, G.L, G.right);
  g.setLineDash([]);
  g.strokeStyle = C.staff;
  for (const p of STAFF_LINES) hline(p, G.x0, G.right);
  g.beginPath();                                                 // iki porteyi bağlayan sistem çizgisi
  g.moveTo(G.x0 + 0.5, Math.round(G.Y(38)) + 0.5);
  g.lineTo(G.x0 + 0.5, Math.round(G.Y(18)) + 0.5);
  g.stroke();
  drawClefs(g, G);
  g.fillStyle = C.muted;
  g.font = `10px ${contour.mono}`;
  g.textAlign = 'left';
  g.textBaseline = 'bottom';
  g.fillText('Do4', G.L + 2, G.Y(C4_STEP) - 2);
}

export function drawClefs(g, G) {
  const s = 2 * G.half, x = G.x0 + 6;                            // s = çizgi aralığı
  g.fillStyle = g.strokeStyle = contour.colors.clef;
  if (musicGlyphs === null) musicGlyphs = musicGlyphsAvailable();
  if (musicGlyphs) {
    fitGlyph(g, '\u{1D11E}', x, G.Y(41.2), G.Y(27.3));           // sol anahtarı: kıvrımı Sol4 çizgisinde
    fitGlyph(g, '\u{1D122}', x, G.Y(26.3), G.Y(19.6));           // fa anahtarı: noktaları Fa3 çizgisinin iki yanında
  } else {
    drawTrebleClef(g, x, G.Y(32), s);
    drawBassClef(g, x, G.Y(24), s);
  }
}
/** Karakteri ölçüp verilen üst–alt sınıra sığdırır (yazı tipleri arasındaki boyut farkını giderir) */
export function fitGlyph(g, ch, x, top, bottom) {
  g.font = `100px ${CLEF_FONT}`;
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  const m = g.measureText(ch);
  const asc = m.actualBoundingBoxAscent || 0, desc = m.actualBoundingBoxDescent || 0;
  if (!(asc + desc > 0)) return;
  const k = (bottom - top) / (asc + desc);
  g.font = `${(100 * k).toFixed(2)}px ${CLEF_FONT}`;
  g.fillText(ch, x + (m.actualBoundingBoxLeft || 0) * k, top + asc * k);
}
/** Yedek çizim (müzik yazı tipi yoksa): sol anahtarı — kıvrım Sol çizgisinde (yG), s = çizgi aralığı */
export function drawTrebleClef(g, x, yG, s) {
  const X = (u) => x + u * s, Y = (v) => yG + v * s;
  g.lineWidth = Math.max(1.3, s * 0.14);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(X(0.85), Y(0.05));
  g.bezierCurveTo(X(0.95), Y(-0.35), X(0.8), Y(-0.55), X(0.55), Y(-0.55));
  g.bezierCurveTo(X(0.2), Y(-0.55), X(0), Y(-0.2), X(0), Y(0.2));
  g.bezierCurveTo(X(0), Y(0.75), X(0.35), Y(1.05), X(0.75), Y(1.05));
  g.bezierCurveTo(X(1.2), Y(1.05), X(1.5), Y(0.6), X(1.45), Y(0.1));
  g.bezierCurveTo(X(1.4), Y(-0.45), X(0.95), Y(-0.7), X(0.75), Y(-1.1));
  g.bezierCurveTo(X(0.3), Y(-1.8), X(0.55), Y(-3.4), X(0.95), Y(-3.4));
  g.bezierCurveTo(X(1.35), Y(-3.4), X(1.25), Y(-2.6), X(0.85), Y(-2.2));
  g.lineTo(X(0.6), Y(1.8));
  g.bezierCurveTo(X(0.55), Y(2.3), X(0.1), Y(2.25), X(0.05), Y(1.75));
  g.stroke();
  g.beginPath();
  g.arc(X(0.2), Y(1.72), s * 0.2, 0, Math.PI * 2);
  g.fill();
}
/** Yedek çizim: fa anahtarı — baş noktası Fa çizgisinde (yF), iki nokta Fa çizgisinin üstünde ve altında */
export function drawBassClef(g, x, yF, s) {
  const X = (u) => x + u * s, Y = (v) => yF + v * s;
  g.lineWidth = Math.max(1.3, s * 0.16);
  g.lineCap = 'round';
  g.beginPath();
  g.arc(X(0.25), Y(0), s * 0.24, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.moveTo(X(0.12), Y(-0.05));
  g.bezierCurveTo(X(0.1), Y(-0.75), X(0.45), Y(-0.98), X(0.85), Y(-0.98));
  g.bezierCurveTo(X(1.3), Y(-0.92), X(1.58), Y(-0.55), X(1.55), Y(-0.1));
  g.bezierCurveTo(X(1.5), Y(0.95), X(0.8), Y(1.65), X(0.1), Y(2.0));
  g.stroke();
  for (const v of [-0.5, 0.5]) { g.beginPath(); g.arc(X(1.95), Y(v), s * 0.13, 0, Math.PI * 2); g.fill(); }
}
/** Değiştirici (♯ ♭ × ♭♭) — her tarayıcıda aynı görünsün diye yazı tipiyle değil çizgiyle; xr = sağ kenar */
export function drawAccidental(g, acc, xr, y, half, color) {
  const s = 2 * half;
  g.strokeStyle = color;
  g.lineCap = 'butt';
  const seg = (x1, y1, x2, y2, w) => { g.lineWidth = w; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); };
  if (acc === 1) {
    const thin = Math.max(1, s * 0.09), thick = Math.max(1.6, s * 0.2);
    seg(xr - 0.62 * s, y - 1.25 * s, xr - 0.62 * s, y + 1.35 * s, thin);
    seg(xr - 0.28 * s, y - 1.35 * s, xr - 0.28 * s, y + 1.25 * s, thin);
    for (const d of [-0.36, 0.36]) seg(xr - 0.9 * s, y + (d + 0.12) * s, xr, y + (d - 0.12) * s, thick);
  } else if (acc === -1 || acc === -2) {
    for (let k = 0; k < -acc; k++) {
      const xl = xr - 0.72 * s - k * 0.8 * s;
      seg(xl, y - 1.7 * s, xl, y + 0.5 * s, Math.max(1, s * 0.1));
      g.lineWidth = Math.max(1.2, s * 0.16);
      g.beginPath();
      g.moveTo(xl, y + 0.5 * s);
      g.bezierCurveTo(xl + 0.75 * s, y + 0.05 * s, xl + 0.6 * s, y - 0.6 * s, xl, y - 0.15 * s);
      g.stroke();
    }
  } else if (acc === 2) {
    const w = Math.max(1.4, s * 0.16), c = xr - 0.4 * s, r = 0.32 * s;
    seg(c - r, y - r, c + r, y + r, w);
    seg(c - r, y + r, c + r, y - r, w);
  }
}
export const accWidth = (acc, half) => 2 * half * (acc === -2 ? 1.6 : 0.95);
/** Ek çizgiler: Do4 ve porte dışındaki notalar için, nota başı genişliğinde */
export function drawLedgers(g, G, pos, x, rx, color) {
  const ps = [];
  if (Math.abs(pos - C4_STEP) < 0.5) ps.push(C4_STEP);
  for (let p = 40; p <= pos + 0.5; p += 2) ps.push(p);
  for (let p = 16; p >= pos - 0.5; p -= 2) ps.push(p);
  g.strokeStyle = color;
  g.lineWidth = 1;
  for (const p of ps) {
    const y = Math.round(G.Y(p)) + 0.5;
    g.beginPath(); g.moveTo(x - rx * 1.6, y); g.lineTo(x + rx * 1.6, y); g.stroke();
  }
}
export function drawHead(g, x, y, half, color, filled, width = 1.6) {
  g.save();
  g.translate(x, y);
  g.rotate(-0.32);
  g.beginPath();
  g.ellipse(0, 0, half * 1.3, half * 0.9, 0, 0, Math.PI * 2);
  if (filled) { g.fillStyle = color; g.fill(); }
  else { g.strokeStyle = color; g.lineWidth = width; g.stroke(); }
  g.restore();
}
/** Alıştırma notalarının yerleşimi: 2'li aralıkta üstteki baş sağa kayar, yakın değiştiriciler sola kademelenir */
export function layoutHeads(notes, G) {
  const rx = G.half * 1.3;
  const items = notes.map((n, i) => ({ i, n, pos: staffStep(n), shift: 0 })).sort((a, b) => a.pos - b.pos);
  items.forEach((it, k) => { const p = items[k - 1]; if (p && it.pos - p.pos === 1 && !p.shift) it.shift = 1; });
  const cols = [];                                               // değiştirici sütunları: [son konum, ...]
  for (const it of [...items].sort((a, b) => b.pos - a.pos)) {
    it.x = G.xNow + it.shift * rx * 2.05;
    it.y = G.Y(it.pos);
    if (!it.n.acc) continue;
    let c = 0;
    while (cols[c] !== undefined && cols[c] - it.pos < 6) c++;
    cols[c] = it.pos;
    let xr = G.xNow - rx - 3;
    for (let k = 0; k < c; k++) xr -= accWidth(-2, G.half) + 2;
    it.accX = xr;
  }
  return items;
}

export function drawStaffContour(now) {
  const { ctx, dpr, colors: C } = contour;
  const G = staffGeometry();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ui.contour.width, ui.contour.height);
  ctx.drawImage(contour.layer, 0, 0);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const span = CONFIG.UI.CONTOUR_SECONDS * 1000;
  const X = (t) => G.L + ((t - (now - span)) / span) * (G.xNow - G.L);
  const top = G.Y(G.hi), bottom = G.Y(G.lo);

  ctx.font = `11px ${contour.mono}`;                             // olay işaretleri (▶ soru, ✓ doğrulama)
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.lineWidth = 1;
  for (const m of contour.lineMode ? contour.marks : []) {
    const x = Math.round(X(m.t)) + 0.5;
    if (x < G.L || x > G.xNow) continue;
    ctx.strokeStyle = C.mark;
    ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, bottom); ctx.stroke();
    ctx.fillStyle = C.muted;
    ctx.fillText(m.label, x + 3, top + 1);
  }

  const map = staffMapFor(exercise.notes);
  const cur = exercise.current, st = fsm.state;
  if (cur && isNoteRevealed(exercise.index) && (st === S.LISTENING || st === S.VERIFIED)) {   // hedef kılavuzu
    const y = Math.round(G.Y(map(cur.midi))) + 0.5;
    ctx.strokeStyle = C.guide;
    ctx.beginPath(); ctx.moveTo(G.L, y); ctx.lineTo(G.xNow, y); ctx.stroke();
  }

  // Okunan perde: her parça kendi karesinin rengiyle (tolerans içinde yeşil, dışında kırmızı; isteğe bağlı sarı)
  const pts = contour.pts;
  if (contour.lineMode) drawStaffLine(ctx, G, X, pts, top, bottom);   // "Porte" görünümünde akan çizgi yok

  // "Şimdi" sütunu: alıştırmanın sesleri içi boş nota başı (sınavda yalnızca açılanlar)
  drawStaffHeads(ctx, G, pts, now, st);
}
/** Akan çizgi: her parça kendi karesinin rengiyle; porte aralığı dışına taşan kareler kenarda çentik */
export function drawStaffLine(ctx, G, X, pts, top, bottom) {
  const C = contour.colors;
  ctx.save();
  ctx.beginPath();
  ctx.rect(G.L, 0, G.xNow - G.L + 2, G.H);                       // anahtarların üstüne taşmasın
  ctx.clip();
  ctx.lineWidth = 2.5;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  let prev = null;
  for (const p of pts) {
    if (!Number.isFinite(p.s)) { prev = null; continue; }
    if (prev && p.t - prev.t < 120) {
      ctx.strokeStyle = zoneColor(p.z);
      ctx.beginPath();
      ctx.moveTo(X(prev.t), G.Y(prev.s));
      ctx.lineTo(X(p.t), G.Y(p.s));
      ctx.stroke();
    }
    prev = p;
  }
  ctx.restore();
  ctx.fillStyle = C.red;                                         // porte aralığı dışına taşan kareler: kenarda çentik
  for (const p of pts) {
    if (!Number.isFinite(p.s) || (p.s >= G.lo && p.s <= G.hi)) continue;
    const x = X(p.t);
    if (x < G.L) continue;
    ctx.fillRect(x - 1, p.s > G.hi ? top : bottom - 3, 2, 3);
  }
}
/** Nota başları: alıştırmanın sesleri (içi boş) ve okunan sesin canlı nota başı (dolu) */
export function drawStaffHeads(ctx, G, pts, now, st) {
  const C = contour.colors;
  const states = staffStates();
  const COLOR = { done: C.green, missed: C.red, active: C.accent, pending: C.head };
  const heads = layoutHeads(exercise.notes, G);
  for (const it of heads) {
    if (!isNoteRevealed(it.i)) continue;
    const s = states[it.i], color = COLOR[s] ?? C.head;
    drawLedgers(ctx, G, it.pos, it.x, G.half * 1.3, C.staff);
    if (it.n.acc) drawAccidental(ctx, it.n.acc, it.accX, it.y, G.half, color);
    if (s === 'active') { ctx.shadowColor = color; ctx.shadowBlur = 10; }
    drawHead(ctx, it.x, it.y, G.half, color, false, s === 'active' ? Math.max(2, G.half * 0.36) : Math.max(1.4, G.half * 0.26));
    ctx.shadowBlur = 0;
  }

  // Canlı nota başı: okunan ses, sıradaki notanın sütununda hareket eder; doğru seste hedef başın üstüne biner
  const last = pts[pts.length - 1];
  if (last && Number.isFinite(last.s) && now - last.t < 160 && st === S.LISTENING) {
    const x = heads.find((h) => h.i === exercise.index)?.x ?? G.xNow;
    const color = zoneColor(last.z), pos = clamp(last.s, G.lo, G.hi);
    drawLedgers(ctx, G, pos, x, G.half * 1.3, C.staff);
    ctx.shadowColor = color;
    ctx.shadowBlur = 8;
    drawHead(ctx, x, G.Y(pos), G.half * 0.92, color, true);
    ctx.shadowBlur = 0;
  }
}
/** Bölge rengi: tolerans içinde yeşil; sınırda sarı (UI.STAFF_WARN_YELLOW açıksa) ya da kırmızı; ötesi kırmızı */
export function zoneColor(zone) {
  const C = contour.colors;
  if (zone === 'perfect') return C.green;
  if (zone === 'ok' && CONFIG.UI.STAFF_WARN_YELLOW) return C.yellow;
  return C.red;
}


// ── Porte (VexFlow) ──
//  staffView.on    → "Portede göster": perde grafiği porte üzerinde (canvas)
//  staffView.panel → ayrı VexFlow paneli görünür (on && CONFIG.UI.VEXFLOW_PANEL)
export const staffView = { on: false, panel: false, VF: null, loading: null, error: null, key: '' };
export const VEX_ACC = { '-2': 'bb', '-1': 'b', '1': '#', '2': '##' };
export const vexKey = (n) => `${LETTERS[n.letter].toLowerCase()}${VEX_ACC[n.acc] ?? ''}/${n.octave}`;
export let staffRaf = 0;

// ── Görünüm: 'staff' (yalnız porte) · 'staff+graph' (porte + akan çizgi) · 'graph' (sent grafiği) ──
// Sınav ve Serbest çalışma için ayrı ayrı hatırlanır (solfejlab.ui.v1 → viewMode.exam / viewMode.practice).
export let viewMode = 'staff+graph';
/** Telefon: dokunmatik ve ekranın kısa kenarı ≤ 600 px (dikey ve yatay aynı sonuç) */
export const phoneScreen = () => !!window.matchMedia?.('(pointer: coarse)').matches && Math.min(screen.width, screen.height) <= 600;
/** Görünüm varsayılanı: telefonda CONFIG.UI.VIEW_MODE_MOBILE ('Porte'), masaüstü ve tablette CONFIG.UI.VIEW_MODE */
export const defaultViewMode = () => (phoneScreen() && VIEW_MODES.includes(CONFIG.UI.VIEW_MODE_MOBILE) ? CONFIG.UI.VIEW_MODE_MOBILE : CONFIG.UI.VIEW_MODE);
/** Bir çalışma modunun hatırlanan görünümü (yoksa cihaza göre varsayılan) */
export function viewModeFor(m) {
  const v = loadUiState().viewMode?.[m];
  return VIEW_MODES.includes(v) ? v : defaultViewMode();
}
export function setViewMode(vm, { persist = true } = {}) {
  if (!VIEW_MODES.includes(vm)) vm = defaultViewMode();
  viewMode = vm;
  const staffOn = vm !== 'graph';
  staffView.on = staffOn;
  contour.staffMode = staffOn;
  contour.lineMode = vm !== 'staff';
  for (const b of document.querySelectorAll('#viewSeg [data-view]')) b.setAttribute('aria-pressed', String(b.dataset.view === vm));
  for (const n of document.querySelectorAll('.contour .ch-staff')) n.hidden = !staffOn;
  for (const n of document.querySelectorAll('.contour .ch-cents')) n.hidden = staffOn;
  for (const n of document.querySelectorAll('.contour .ch-time')) n.hidden = vm === 'staff';
  ui.contour.setAttribute('aria-label', staffOn ? 'Okunan perde, nota portesi üzerinde' : 'Okunan perdenin hedefe göre zaman içindeki sapması');
  drawContour(performance.now());
  if (persist) saveUiState({ viewMode: { ...(loadUiState().viewMode || {}), [mode]: vm } });
  updateVexPanel();
}
/** Sıradaki görünüme geç (kısayol için) */
export function cycleViewMode() { setViewMode(VIEW_MODES[(VIEW_MODES.indexOf(viewMode) + 1) % VIEW_MODES.length]); }
/** Eski ad korunur: açık → Porte + grafik, kapalı → Grafik */
export function setStaffEnabled(on, opts) { setViewMode(on ? 'staff+graph' : 'graph', opts); }

// ── Sınavdaki "Porte" anahtarı: kapalıyken porte/grafik alanı gizlenir; dikey gösterge ve yönlendirme kalır ──
export function examStaffOn() { return loadUiState().examStaffOn !== false; }
// Yeni tema: porte iki modda da tek anahtarla ("Porteyi göster", çalışma alanının başlığında); varsayılan kapalı
export function yeniStaffOn() { return loadUiState().yeniStaffOn === true; }
export function setYeniStaff(on) {
  saveUiState({ yeniStaffOn: !!on });
  setExamStaff(examStaffOn(), { persist: false });
}
export function setExamStaff(on, { persist = true } = {}) {
  ui.examStaffToggle.checked = on;
  ui.examStaffSwitch.hidden = mode !== 'exam';
  ui.staffTopToggle.checked = yeniStaffOn();
  ui.tuner.classList.toggle('no-staff', isYeniTema() ? !yeniStaffOn() : mode === 'exam' && !on);
  if (persist) saveUiState({ examStaffOn: on });
  drawContour(performance.now());
}
/** Ayrı VexFlow panelini gösterir/gizler; gerekiyorsa kütüphaneyi yükler */
export function updateVexPanel() {
  const on = staffView.on && !!CONFIG.UI.VEXFLOW_PANEL;
  staffView.panel = on;
  ui.staffPanel.hidden = !on;
  if (!on) return;
  if (!staffView.VF && !staffView.loading) {
    setText(ui.staffMsg, 'Porte kütüphanesi (VexFlow) yükleniyor…');
    staffView.error = null;
    staffView.loading = loadScriptGlobal(
      CONFIG.LIBS.VEXFLOW,
      () => (window.VexFlow?.Renderer ? window.VexFlow : window.Vex?.Flow?.Renderer ? window.Vex.Flow : null),
      'VexFlow',
    )
      .then((VF) => { staffView.VF = VF; })
      .catch((err) => { staffView.error = err; console.warn('[VexFlow]', err); })
      .finally(() => { staffView.loading = null; staffView.key = ''; drawStaff(); });
  }
  staffView.key = '';
  scheduleStaffDraw();
}
export function scheduleStaffDraw() {
  if (!staffView.panel || staffRaf) return;
  staffRaf = requestAnimationFrame(() => { staffRaf = 0; drawStaff(); });
}
export function staffStates() {
  return exercise.notes.map((_, i) => {
    const s = noteState(i);
    return s === 'done' ? 'done' : s === 'missed' ? 'missed' : s === 'active' || s === 'ready' ? 'active' : 'pending';
  });
}
export function drawStaff() {
  if (!staffView.panel) return;
  const host = ui.staff;
  if (staffView.error) {
    host.replaceChildren();
    setText(ui.staffMsg, 'Porte kütüphanesi (VexFlow) yüklenemedi — internet bağlantısını kontrol edin. Uygulamanın geri kalanı etkilenmez.');
    return;
  }
  if (!staffView.VF) return;
  const states = staffStates();
  const width = Math.max(240, Math.floor(host.clientWidth || 320));
  const key = `${exercise.notes.map((n) => n.fullName).join(',')}|${states.join(',')}|${width}`;
  if (key === staffView.key) return;
  staffView.key = key;
  try {
    renderGrandStaff(staffView.VF, host, exercise.notes, states, width);
    const q = session?.current;
    setText(ui.staffMsg, q ? `Soru ${session.index + 1} · ${q.title}` : exercise.notes.length ? practiceTitle : 'Soru başlayınca sesler burada görünür.');
  } catch (err) {
    console.error('[porte]', err);
    host.replaceChildren();
    staffView.key = '';
    setText(ui.staffMsg, `Porte çizilemedi: ${err.message}`);
  }
}
/** Büyük porte (sol + fa anahtarı) üzerinde armonik (aynı anda) nota yığını */
export function renderGrandStaff(VF, host, notes, states, hostW) {
  const { Renderer, Stave, StaveNote, Voice, Formatter, Accidental, StaveConnector, GhostNote } = VF;
  host.replaceChildren();
  const sysW = Math.min(hostW - 28, 300);
  const x0 = Math.round((hostW - sysW) / 2) + 14;               // köşeli parantez (brace) için sol pay
  const renderer = new Renderer(host, Renderer.Backends.SVG);
  renderer.resize(hostW, 236);
  const ctx = renderer.getContext();
  const treble = new Stave(x0, 14, sysW - 14).addClef('treble');
  const bass = new Stave(x0, 120, sysW - 14).addClef('bass');
  treble.setContext(ctx).draw();
  bass.setContext(ctx).draw();
  const TYPE = StaveConnector.type || {};
  for (const [k, s] of [['BRACE', 'brace'], ['SINGLE_LEFT', 'singleLeft'], ['SINGLE_RIGHT', 'singleRight']]) {
    new StaveConnector(treble, bass).setType(TYPE[k] ?? s).setContext(ctx).draw();
  }
  const cs = getComputedStyle(document.documentElement), cv = (n, fb) => cs.getPropertyValue(n).trim() || fb;
  const COLOR = { done: cv('--vex-done', '#047857'), active: cv('--vex-active', '#4338ca'), missed: cv('--vex-missed', '#b91c1c') };
  const items = notes.map((n, i) => ({ n, i }));
  const build = (list, clef) => {
    if (!list.length) return new GhostNote({ duration: 'w' });
    const sn = new StaveNote({ clef, keys: list.map(({ n }) => vexKey(n)), duration: 'w' });
    list.forEach(({ n, i }, k) => {
      const color = COLOR[states[i]];
      const style = color ? { fillStyle: color, strokeStyle: color } : null;
      if (n.acc) {
        const acc = new Accidental(VEX_ACC[n.acc]);
        if (style && acc.setStyle) acc.setStyle(style);
        if (typeof sn.addAccidental === 'function') sn.addAccidental(k, acc);   // VexFlow 3 imzası
        else sn.addModifier(acc, k);                                           // VexFlow 4/5 imzası
      }
      if (style && sn.setKeyStyle) sn.setKeyStyle(k, style);
    });
    return sn;
  };
  const isTreble = ({ n }) => n.octave * 7 + n.letter >= 28;                    // yazılı C4 ve üstü → sol anahtarı
  const voice = (note) => {
    const v = new Voice({ num_beats: 4, beat_value: 4, numBeats: 4, beatValue: 4 });
    if (Voice.Mode && v.setMode) v.setMode(Voice.Mode.SOFT);
    v.addTickables([note]);
    return v;
  };
  const tv = voice(build(items.filter(isTreble), 'treble'));
  const bv = voice(build(items.filter((x) => !isTreble(x)), 'bass'));
  new Formatter().joinVoices([tv]).joinVoices([bv]).format([tv, bv], Math.max(60, sysW - 100));
  tv.draw(ctx, treble);
  bv.draw(ctx, bass);
  const svg = host.querySelector('svg');
  if (svg) {
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', `Porte: ${notes.map((n) => n.fullName).join(', ') || 'boş'}`);
  }
}

// ── Ezgi v2: ritimli porte (istek-5 Aşama 4; sonuç ekranı ve Ezgi laboratuvarı) ──
const KEY_STEPS = { sharp: [38, 35, 39, 36, 33, 37, 34], flat: [34, 37, 33, 36, 32, 35, 31] };   // sol anahtarı (fa: −14)
/** Natürel işareti (çizgiyle); xr = sağ kenar */
function drawNatural(g, xr, y, half, color) {
  const s = 2 * half;
  g.strokeStyle = color;
  const seg = (x1, y1, x2, y2, w) => { g.lineWidth = w; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); };
  const thin = Math.max(1, s * 0.09), thick = Math.max(1.6, s * 0.2);
  seg(xr - 0.62 * s, y - 1.2 * s, xr - 0.62 * s, y + 0.5 * s, thin);
  seg(xr - 0.18 * s, y - 0.5 * s, xr - 0.18 * s, y + 1.2 * s, thin);
  for (const d of [-0.32, 0.32]) seg(xr - 0.62 * s, y + (d + 0.1) * s, xr - 0.18 * s, y + (d - 0.1) * s, thick);
}
/** Sus işaretleri (yazı tipine bağlı değil): base = 4 / 2 / 1 / 0,5 / 0,25; Y(p) porte basamağından y */
function drawRest(g, base, x, Y, bottom, color, half) {
  const s = 2 * half;
  g.fillStyle = g.strokeStyle = color;
  g.lineCap = 'round';
  if (base === 4) { g.fillRect(x - 0.6 * s, Y(bottom + 6), 1.2 * s, 0.5 * s); return; }
  if (base === 2) { g.fillRect(x - 0.6 * s, Y(bottom + 4) - 0.5 * s, 1.2 * s, 0.5 * s); return; }
  if (base === 1) {
    const cy = Y(bottom + 4);
    g.lineWidth = Math.max(1.6, s * 0.22);
    g.beginPath();
    g.moveTo(x - 0.25 * s, cy - 1.5 * s); g.lineTo(x + 0.3 * s, cy - 0.75 * s); g.lineTo(x - 0.2 * s, cy - 0.05 * s);
    g.lineTo(x + 0.3 * s, cy + 0.65 * s);
    g.quadraticCurveTo(x - 0.45 * s, cy + 0.35 * s, x - 0.05 * s, cy + 1.3 * s);
    g.stroke();
    return;
  }
  const flags = base === 0.5 ? 1 : 2;
  g.lineWidth = Math.max(1.2, s * 0.13);
  const top = Y(bottom + 5.2);
  g.beginPath(); g.moveTo(x + 0.35 * s, top); g.lineTo(x - 0.15 * s, top + (1.4 + flags * 0.55) * s); g.stroke();
  for (let k = 0; k < flags; k++) {
    const yk = top + k * 0.55 * s, xk = x + 0.35 * s - k * 0.2 * s;
    g.beginPath(); g.arc(xk - 0.55 * s, yk + 0.05 * s, 0.17 * s, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.moveTo(xk - 0.55 * s, yk + 0.15 * s); g.quadraticCurveTo(xk - 0.2 * s, yk + 0.3 * s, xk, yk); g.stroke();
  }
}
/**
 * Ritimli tek porte: anahtar, donanım, ölçü rakamı, ölçü çizgileri, nota değerleri (sap, kuyruk, kiriş, nokta, bağ), suslar.
 * opts.score + opts.segs: söylenenler yumuşak renkli şerit (tam: yeşil, kısmi: sarı, uzak/fazla: soluk; kırmızı yok); atlanan
 * notalar boş baş, soluk. opts.curve: [{ t, midi }] perde eğrisi. opts.view: 'notes' | 'curve' | 'both'. opts.romans: gizli
 * akorlar portenin altında. Söylenenler öğrencinin temposuyla hedef ritme oturtulur: q = (t − b) / a (scoreMelodyV2'nin
 * msPerQ ve offsetMs değerleri). Satıra sığmayan ölçüler alt satıra geçer.
 * opts.percussion (ritim tekrarı, istek-6): tek çizgili ritim portesi (vurmalı anahtarı, donanım yok, saplar yukarı).
 */
export function drawRhythmStaff(cv, mel, opts = {}) {
  if (!cv || !cv.clientWidth || !mel?.notes?.length) return;
  const css = getComputedStyle(document.documentElement);
  const col = (v, d) => css.getPropertyValue(v).trim() || d;
  const ink = col('--ink', '#161616'), okC = col('--ok', '#2E8B57'), midC = col('--mustard', '#F4BE2C'), soft = col('--muted', '#888');
  const { score = null, segs = [], curve = null, view = 'both', romans = false, fold = true, percussion = false } = opts;
  const nt = melodyNotation(mel), ev = nt.events, L = mel.measureLen;
  const map = makeStaffMap(mel.notes);
  const steps = mel.notes.map(staffStep);
  const treble = mel.notes.reduce((s, n) => s + n.midi, 0) / mel.notes.length >= 59;
  const bottom = treble ? 30 : 18;
  const W = cv.clientWidth, hs = W < 520 ? 4.5 : clamp(W / 130, 5, 6.5), sp = 2 * hs;
  const missed = (ni) => !!score && !score.notes[ni]?.matched;
  // Saplar: kiriş grubunun ortalamasına, tek notada orta çizgiye göre
  const groupAvg = {};
  for (const e of ev) if (e.beam) (groupAvg[e.beam] ||= []).push(steps[e.ni]);
  for (const e of ev) {
    if (e.kind !== 'note' || e.base >= 4) continue;
    const ref = e.beam ? groupAvg[e.beam].reduce((s, v) => s + v, 0) / groupAvg[e.beam].length : steps[e.ni];
    e.up = percussion || ref < bottom + 4;
  }
  // Yatay yerleşim: olay genişliği süreye göre (karekök), satırlara bölme, satırı yaymak (en çok 2,4 kat)
  const left = 6, right = 8, avail = W - left - right;
  const keyW = Math.abs(nt.keySig) * sp * 0.95 + (nt.keySig ? sp * 0.6 : 0);
  const headW = (first) => sp * 3.6 + keyW + (first ? sp * 2.2 : 0);
  const evW = (e) => sp * 1.25 + sp * 1.6 * Math.sqrt(e.dur) + (e.acc != null ? sp * 0.95 : 0) + (e.dots ? sp * 0.5 : 0);
  const mW = Array.from({ length: mel.measures }, (_, m) => sp * 0.9 + ev.filter((e) => e.measure === m).reduce((s, e) => s + evW(e), 0));
  const lines = [];
  for (let m = 0; m < mel.measures; m++) {
    const ln = lines.at(-1);
    if (ln && headW(ln.first) + ln.w + mW[m] <= avail) { ln.ms.push(m); ln.w += mW[m]; }
    else lines.push({ ms: [m], w: mW[m], first: !lines.length });
  }
  for (const ln of lines) {
    ln.x0 = left + headW(ln.first);
    // satırı doldur; alt satırlar ilk satırdan daha çok yayılmaz (son satır kısa kalabilir)
    ln.f = Math.min(lines[0].f ?? 2.4, (avail - headW(ln.first)) / ln.w);
    ln.anchors = [];
    let x = ln.x0;
    for (const m of ln.ms) {
      ln.anchors.push({ q: m * L, x: x + sp * 0.3 });
      x += sp * 0.9 * ln.f;
      for (const e of ev.filter((z) => z.measure === m)) {
        const w = evW(e) * ln.f;
        e.line = ln; e.x = x + (e.acc != null ? sp * 0.95 : 0) + sp * 0.75;
        ln.anchors.push({ q: e.start, x: e.x });
        x += w;
      }
      ln.anchors.push({ q: (m + 1) * L, x: x - sp * 0.2 });
      ln.bars = [...(ln.bars || []), x];
    }
    ln.q0 = ln.ms[0] * L; ln.q1 = (ln.ms.at(-1) + 1) * L; ln.xEnd = x;
  }
  /** q (dörtlük) → { ln, x }: satırdaki çapalar arasında doğrusal */
  const at = (q) => {
    const ln = lines.find((l) => q < l.q1) || lines.at(-1);
    const A = ln.anchors;
    let k = 0;
    while (k < A.length - 2 && A[k + 1].q <= q) k++;
    const a = A[k], b = A[k + 1];
    const x = b.q > a.q ? a.x + ((q - a.q) / (b.q - a.q)) * (b.x - a.x) : a.x;
    return { ln, x: clamp(x, ln.x0 - sp, ln.xEnd) };
  };
  // Söylenenler: zaman → q
  const a = score?.msPerQ || 60000 / mel.tempo / mel.beat;
  const b = score?.offsetMs ?? (segs[0]?.start ?? 0);
  const toQ = (t) => (t - b) / a;
  const segNote = new Map();
  for (const p of score?.pairs || []) for (const si of p.sis || [p.si]) segNote.set(si, p.ti);
  const noteAtQ = (q) => mel.notes.reduce((best, n) => (Math.abs(n.start + n.dur / 2 - q) < Math.abs(best.start + best.dur / 2 - q) ? n : best), mel.notes[0]);
  const foldTo = (midi, ref) => (fold ? midi + 12 * Math.round((ref - midi) / 12) : midi);
  const sungBars = (view !== 'curve' && score) ? segs.map((s, k) => {
    const ti = segNote.get(k), x = ti != null ? score.notes[ti] : null;
    const pos = x ? map(mel.notes[ti].midi + x.cents / 100) : map(foldTo(s.midi, noteAtQ(toQ(s.start)).midi));
    return { q0: toQ(s.start), q1: toQ(s.end), pos, color: !x ? soft : x.pitch >= 1 ? okC : x.pitch > 0 ? midC : soft };
  }) : [];
  const curvePts = (view !== 'notes' && curve?.length) ? curve.map((f) => { const q = toQ(f.t); return { t: f.t, q, pos: map(foldTo(f.midi, noteAtQ(q).midi)) }; }) : [];
  // Dikey: notalar, saplar, söylenenler (sınırlı), porte
  let lo = bottom - 1, hi = bottom + 9;
  ev.forEach((e) => {
    if (e.kind !== 'note') return;
    const p = steps[e.ni];
    lo = Math.min(lo, p - 1, e.base < 4 && !e.up ? p - 7 : p);
    hi = Math.max(hi, p + 1, e.base < 4 && e.up ? p + 7 : p);
  });
  const nLo = Math.min(...steps) - 5, nHi = Math.max(...steps) + 5;
  for (const v of [...sungBars.map((x) => x.pos), ...curvePts.map((x) => x.pos)]) if (Number.isFinite(v)) { lo = Math.min(lo, Math.max(nLo, v - 1)); hi = Math.max(hi, Math.min(nHi, v + 1)); }
  const padT = 10, padB = romans ? 26 : 10;
  const lineH = Math.round((hi - lo) * hs + padT + padB);
  const H = lineH * lines.length;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.style.height = `${H}px`;
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  const lineIdx = (ln) => lines.indexOf(ln);
  const Yl = (ln, p) => lineIdx(ln) * lineH + padT + (hi - clamp(p, lo - 1, hi + 1)) * hs;
  if (musicGlyphs === null) musicGlyphs = musicGlyphsAvailable();
  // Porte, anahtar, donanım, ölçü rakamı, ölçü çizgileri
  for (const ln of lines) {
    const Y = (p) => Yl(ln, p);
    g.strokeStyle = ink; g.globalAlpha = 0.6; g.lineWidth = 1;
    // Ritim portesi: tek çizgi; ölçü çizgileri çizginin biraz üstünden altına
    const [bTop, bBot] = percussion ? [bottom + 6, bottom + 2] : [bottom + 8, bottom];
    for (let k = percussion ? 4 : 0; k <= (percussion ? 4 : 8); k += 2) { const y = Math.round(Y(bottom + k)) + 0.5; g.beginPath(); g.moveTo(left, y); g.lineTo(ln.xEnd, y); g.stroke(); }
    for (const [k, x] of ln.bars.entries()) {
      const last = ln === lines.at(-1) && k === ln.bars.length - 1;
      g.lineWidth = 1; g.beginPath(); g.moveTo(Math.round(x - (last ? 4 : 0)) + 0.5, Y(bTop)); g.lineTo(Math.round(x - (last ? 4 : 0)) + 0.5, Y(bBot)); g.stroke();
      if (last) { g.globalAlpha = 0.85; g.lineWidth = 3; g.beginPath(); g.moveTo(x - 1, Y(bTop)); g.lineTo(x - 1, Y(bBot)); g.stroke(); g.globalAlpha = 0.6; }
    }
    g.globalAlpha = 0.9; g.fillStyle = g.strokeStyle = ink;
    const cx = left + 2;
    if (percussion) {                              // vurmalı anahtarı: iki kalın dikey çizgi
      g.fillRect(cx + sp * 0.6, Y(bottom + 6), sp * 0.35, Y(bottom + 2) - Y(bottom + 6));
      g.fillRect(cx + sp * 1.3, Y(bottom + 6), sp * 0.35, Y(bottom + 2) - Y(bottom + 6));
    } else if (musicGlyphs) {
      if (treble) fitGlyph(g, '\u{1D11E}', cx, Y(bottom + 11.2), Y(bottom - 2.7));
      else fitGlyph(g, '\u{1D122}', cx, Y(bottom + 8.3), Y(bottom + 1.6));
    } else if (treble) drawTrebleClef(g, cx, Y(bottom + 2), sp);
    else drawBassClef(g, cx, Y(bottom + 6), sp);
    const kx = left + sp * 3.4;
    const ks = nt.keySig > 0 ? KEY_STEPS.sharp : KEY_STEPS.flat;
    for (let k = 0; k < Math.abs(nt.keySig); k++) drawAccidental(g, Math.sign(nt.keySig), kx + (k + 1) * sp * 0.95, Y(ks[k] - (treble ? 0 : 14)), hs, ink);
    if (ln.first) {
      const [num, den] = mel.meter.split('/');
      g.font = `800 ${sp * 2.1}px Georgia, "Times New Roman", serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      const tx = kx + keyW + sp * 1.1;
      g.fillText(num, tx, Y(bottom + 6) + 1); g.fillText(den, tx, Y(bottom + 2) + 1);
    }
    g.globalAlpha = 1;
  }
  // Söylenen notalar (şerit; hedeflerin altında)
  const span = (q0, q1, draw) => {
    for (const ln of lines) {
      const a0 = Math.max(q0, ln === lines[0] ? -Infinity : ln.q0), a1 = Math.min(q1, ln === lines.at(-1) ? Infinity : ln.q1);
      if (a1 <= a0) continue;
      const p0 = at(Math.max(a0, ln.q0 - 1)), p1 = at(Math.min(a1, ln.q1 - 1e-6));
      draw(ln, ln === p0.ln ? p0.x : ln.x0, ln === p1.ln ? p1.x : ln.xEnd);
    }
  };
  g.lineCap = 'round';
  for (const s of sungBars) {
    if (!Number.isFinite(s.pos)) continue;
    g.strokeStyle = s.color; g.globalAlpha = 0.55; g.lineWidth = hs * 1.3;
    span(s.q0, s.q1, (ln, x0, x1) => { const y = Yl(ln, s.pos); g.beginPath(); g.moveTo(x0, y); g.lineTo(Math.max(x0 + 2, x1), y); g.stroke(); });
  }
  g.globalAlpha = 1;
  // Hedef notalar
  const stemEnd = {};
  for (const e of ev) {
    if (e.kind === 'rest') { drawRest(g, e.base, e.x, (p) => Yl(e.line, p), bottom, ink, hs); if (e.dots) { g.beginPath(); g.arc(e.x + sp * 0.9, Yl(e.line, bottom + 5), 1.7, 0, Math.PI * 2); g.fill(); } continue; }
    const p = steps[e.ni], y = Yl(e.line, p), c = missed(e.ni) ? soft : ink, x = e.x;
    g.strokeStyle = g.fillStyle = c; g.lineWidth = 1;
    for (let l = bottom - 2; l >= p; l -= 2) { const yy = Math.round(Yl(e.line, l)) + 0.5; g.beginPath(); g.moveTo(x - hs * 2, yy); g.lineTo(x + hs * 2, yy); g.stroke(); }
    for (let l = bottom + 10; l <= p; l += 2) { const yy = Math.round(Yl(e.line, l)) + 0.5; g.beginPath(); g.moveTo(x - hs * 2, yy); g.lineTo(x + hs * 2, yy); g.stroke(); }
    drawHead(g, x, y, hs, c, !missed(e.ni) && e.base <= 1, 1.6);
    if (e.acc === 0) drawNatural(g, x - hs * 1.8, y, hs, c);
    else if (e.acc != null) drawAccidental(g, e.acc, x - hs * 1.8, y, hs, c);
    if (e.dots) { const dp = (p - bottom) % 2 === 0 ? p + 0.5 : p; g.fillStyle = c; g.beginPath(); g.arc(x + hs * 2.3, Yl(e.line, dp), 1.7, 0, Math.PI * 2); g.fill(); }
    if (e.base >= 4) continue;
    e.sx = e.up ? x + hs * 1.15 : x - hs * 1.15;
    e.sy0 = y;
    e.sy1 = Yl(e.line, e.up ? p + 7 : p - 7);
    if (e.beam) {
      const gr = ev.filter((z) => z.beam === e.beam);
      const ext = e.up ? Math.max(...gr.map((z) => steps[z.ni])) + 7 : Math.min(...gr.map((z) => steps[z.ni])) - 7;
      e.sy1 = Yl(e.line, ext);
      stemEnd[e.beam] = e.sy1;
    }
    g.lineWidth = 1.3; g.strokeStyle = c;
    g.beginPath(); g.moveTo(e.sx, e.sy0); g.lineTo(e.sx, e.sy1); g.stroke();
    if (!e.beam && e.base <= 0.5) {
      const n = e.base === 0.5 ? 1 : 2, dir = e.up ? 1 : -1;
      g.lineWidth = 1.6;
      for (let k = 0; k < n; k++) {
        const y0 = e.sy1 + dir * k * sp * 0.7;
        g.beginPath(); g.moveTo(e.sx, y0);
        g.bezierCurveTo(e.sx + sp * 0.2, y0 + dir * sp * 0.7, e.sx + sp * 1.0, y0 + dir * sp * 0.9, e.sx + sp * 0.75, y0 + dir * sp * 1.9);
        g.stroke();
      }
    }
  }
  // Kirişler (ana kiriş + onaltılıklar için ikinci kiriş ya da kısa parça)
  const beamIds = [...new Set(ev.filter((e) => e.beam).map((e) => e.beam))];
  for (const id of beamIds) {
    const gr = ev.filter((e) => e.beam === id), up = gr[0].up, y = stemEnd[id], th = Math.max(2.5, hs * 0.75), dir = up ? 1 : -1;
    const c = gr.every((e) => missed(e.ni)) ? soft : ink;
    g.fillStyle = c;
    g.fillRect(gr[0].sx - 0.6, up ? y : y - th, gr.at(-1).sx - gr[0].sx + 1.2, th);
    const y2 = up ? y + th * 1.7 : y - th * 2.7;
    gr.forEach((e, k) => {
      if (e.base !== 0.25) return;
      const nb = gr[k + 1]?.base === 0.25 ? gr[k + 1] : null;
      if (nb) g.fillRect(e.sx - 0.6, y2, nb.sx - e.sx + 1.2, th);
      else if (!(gr[k - 1]?.base === 0.25)) { const toL = k === gr.length - 1; g.fillRect(toL ? e.sx - sp * 0.9 : e.sx - 0.6, y2, sp * 0.9 + 0.6, th); }
    });
    void dir;
  }
  // Bağlar
  ev.forEach((e, k) => {
    if (e.kind !== 'note' || !e.tie) return;
    const nx = ev.slice(k + 1).find((z) => z.kind === 'note' && z.ni === e.ni);
    if (!nx) return;
    const down = e.up !== false, p = steps[e.ni];
    g.strokeStyle = missed(e.ni) ? soft : ink; g.lineWidth = 1.4;
    const arc = (ln, x0, x1) => {
      const y = Yl(ln, p) + (down ? hs * 1.4 : -hs * 1.4), bend = down ? hs * 1.2 : -hs * 1.2;
      g.beginPath(); g.moveTo(x0, y); g.quadraticCurveTo((x0 + x1) / 2, y + bend * 1.6, x1, y); g.stroke();
    };
    if (nx.line === e.line) arc(e.line, e.x + hs * 1.3, nx.x - hs * 1.3);
    else { arc(e.line, e.x + hs * 1.3, e.line.xEnd - 2); arc(nx.line, nx.line.x0 - sp * 0.5, nx.x - hs * 1.3); }
  });
  // Perde eğrisi (öğrencinin temposuyla hedef ritme hizalı)
  if (curvePts.length) {
    g.strokeStyle = ink; g.globalAlpha = 0.8; g.lineWidth = 1.6; g.lineJoin = 'round';
    let prev = null;
    g.beginPath();
    for (const pt of curvePts) {
      if (!Number.isFinite(pt.pos)) { prev = null; continue; }
      const { ln, x } = at(pt.q), y = Yl(ln, pt.pos);
      if (prev && prev.ln === ln && pt.t - prev.t < 90 && Math.abs(pt.pos - prev.pos) < 3) g.lineTo(x, y); else g.moveTo(x, y);
      prev = { ln, t: pt.t, pos: pt.pos };
    }
    g.stroke();
    g.globalAlpha = 1;
  }
  // Gizli akorlar (laboratuvar): portenin altında romen rakamlarıyla
  if (romans && mel.chords?.length) {
    g.fillStyle = soft; g.font = `600 ${Math.round(sp * 1.25)}px Georgia, "Times New Roman", serif`;
    g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    for (const c of mel.chords) { const { ln, x } = at(c.start); g.fillText(c.sym, x - hs, lineIdx(ln) * lineH + lineH - 6); }
  }
}

/**
 * Ritim tekrarı sonucu (istek-6): zaman çizelgesi. Üst sıra hedef vuruşlar (kısa çizgi), alt sıra senin vuruşların (nokta), öğrencinin
 * temposuyla hedef zamana oturtulmuş (q = (t − offsetMs) / msPerQ). Renkler yumuşak: tam yeşil, kısmi sarı, uzak soluk; atlanan
 * hedef boş daire, fazladan vuruş "×" (kırmızı yok). Eşleşen hedef ve vuruş ince çizgiyle bağlı.
 */
export function drawTapTimeline(cv, rh, score) {
  if (!cv || !cv.clientWidth || !rh) return;
  const css = getComputedStyle(document.documentElement);
  const col = (v, d) => css.getPropertyValue(v).trim() || d;
  const ink = col('--ink', '#161616'), okC = col('--ok', '#2E8B57'), midC = col('--mustard', '#F4BE2C'), soft = col('--muted', '#888');
  const W = cv.clientWidth, H = 78, dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.style.height = `${H}px`;
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  const left = 14, right = 14, span = rh.totalQ + 0.5;
  const X = (q) => left + (clamp(q, -0.4, span) / span) * (W - left - right);
  const yT = 22, yS = 56;
  const a = score?.msPerQ || 60000 / rh.tempo / rh.beat;
  const b = score?.offsetMs ?? (score?.taps?.[0] ?? 0);
  const toQ = (t) => (t - b) / a;
  // Ölçü ve vuruş çizgileri
  g.strokeStyle = ink; g.lineWidth = 1;
  const step = rh.meter === '6/8' ? 1.5 : 1;
  for (let q = 0; q <= rh.totalQ + 1e-6; q += step) {
    const bar = Math.abs(q / rh.measureLen - Math.round(q / rh.measureLen)) < 1e-6;
    g.globalAlpha = bar ? 0.45 : 0.12;
    g.beginPath(); g.moveTo(Math.round(X(q)) + 0.5, 8); g.lineTo(Math.round(X(q)) + 0.5, H - 6); g.stroke();
  }
  g.globalAlpha = 0.35;
  g.beginPath(); g.moveTo(left, yT); g.lineTo(W - right, yT); g.moveTo(left, yS); g.lineTo(W - right, yS); g.stroke();
  const per = score?.notes || [];
  const colorOf = (x) => (x.rhythm == null || x.rhythm >= 1 ? okC : x.rhythm > 0 ? midC : soft);
  // Eşleşme çizgileri
  g.globalAlpha = 0.35; g.lineWidth = 1;
  for (const x of per) if (x.matched) { g.strokeStyle = colorOf(x); g.beginPath(); g.moveTo(X(rh.notes[x.i].start), yT + 7); g.lineTo(X(toQ(x.tap)), yS - 7); g.stroke(); }
  // Hedef vuruşlar
  g.globalAlpha = 1; g.strokeStyle = ink; g.lineWidth = 2.5; g.lineCap = 'round';
  for (const n of rh.notes) { const x = X(n.start); g.beginPath(); g.moveTo(x, yT - 8); g.lineTo(x, yT + 8); g.stroke(); }
  // Senin vuruşların
  for (const x of per) {
    if (x.matched) { g.fillStyle = colorOf(x); g.beginPath(); g.arc(X(toQ(x.tap)), yS, 6, 0, Math.PI * 2); g.fill(); }
    else { g.strokeStyle = soft; g.lineWidth = 1.6; g.beginPath(); g.arc(X(rh.notes[x.i].start), yS, 6, 0, Math.PI * 2); g.stroke(); }
  }
  g.strokeStyle = soft; g.lineWidth = 2;
  for (const j of score?.extraIdx || []) {
    const x = X(toQ(score.taps[j]));
    g.beginPath(); g.moveTo(x - 5, yS - 5); g.lineTo(x + 5, yS + 5); g.moveTo(x + 5, yS - 5); g.lineTo(x - 5, yS + 5); g.stroke();
  }
}
