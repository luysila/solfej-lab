// Solfej Lab — js/pure.js
// Saf mantık (eski "PURE bölümü"): yardımcılar, nota teorisi, soru üreticisi, çalım planı, porte konumu, YIN,
// sustain, yönlendirme, durum makinesi, kilitli ilerleme, sınav oturumu, teşhis, geçmiş kaydı, doğrulama.
// DOM'a ve Web Audio'ya dokunmaz; Node birim testleri bu dosyayı doğrudan içe aktarır.

import { REPERTUVAR } from './repertuvar.js';   // Ezgi v2 repertuvarı (yalnız veri)
import { CONFIG, DEFAULT_CONFIG } from './config.js';

// ───────────────────────────────────────────────────────────────────────
// 1) GENEL YARDIMCILAR
// ───────────────────────────────────────────────────────────────────────
export const clamp   = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const dbToLin = (db) => Math.pow(10, db / 20);
export const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export function deepClone(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
export function deepFreeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.values(o).forEach(deepFreeze); Object.freeze(o); }
  return o;
}
/** base'in derin kopyasına over'ı işler (diziler bütün olarak değiştirilir) */
export function deepMerge(base, over) {
  const out = deepClone(base);
  const walk = (dst, src) => {
    for (const [k, v] of Object.entries(src || {})) {
      if (isPlainObject(v) && isPlainObject(dst[k])) walk(dst[k], v);
      else dst[k] = deepClone(v);
    }
  };
  walk(out, over);
  return out;
}
/** Yalnızca base'den farklı yaprakları döndürür → "özel ayarlar" */
export function diffConfig(base, cur) {
  const out = {};
  for (const [k, v] of Object.entries(cur || {})) {
    const b = base?.[k];
    if (isPlainObject(v) && isPlainObject(b)) {
      const d = diffConfig(b, v);
      if (Object.keys(d).length) out[k] = d;
    } else if (JSON.stringify(v) !== JSON.stringify(b)) out[k] = deepClone(v);
  }
  return out;
}
export function getPath(obj, path) { return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj); }
export function setPath(obj, path, value) {
  const keys = path.split('.');
  let o = obj;
  for (const k of keys.slice(0, -1)) { if (!isPlainObject(o[k])) o[k] = {}; o = o[k]; }
  o[keys[keys.length - 1]] = value;
  return obj;
}

// Yeni anahtar kabul eden sözlükler (değerleri sayı olmalı)
export const OPEN_MAPS = new Set(['INTERVAL_RULES.WEIGHTS', 'CHORD_RULES.MAIN_WEIGHTS', 'SCORING.TYPE_WEIGHTS']);

/**
 * Dışarıdan gelen (localStorage / içe aktarılan JSON) özel ayarları ayıklar:
 * bilinmeyen anahtarlar ve tür uyuşmazlıkları atılır, uyarı listesi döner.
 */
/** Eski ayar adlarını yenilerine taşır (istek-7): MELODY/RHYTHM.EXAM_REPLAYS → REPLAYS (yeni ad zaten varsa o kalır) */
export function migrateOverrides(over) {
  if (!isPlainObject(over)) return over;
  const out = { ...over };
  for (const sec of ['MELODY', 'RHYTHM']) {
    if (!isPlainObject(out[sec]) || !('EXAM_REPLAYS' in out[sec])) continue;
    const { EXAM_REPLAYS, ...rest } = out[sec];
    out[sec] = 'REPLAYS' in rest ? rest : { ...rest, REPLAYS: Math.min(3, EXAM_REPLAYS) };
  }
  return out;
}
export function sanitizeOverrides(over, base = DEFAULT_CONFIG, path = '', warnings = []) {
  if (!path) over = migrateOverrides(over);
  const clean = {};
  if (!isPlainObject(over)) { warnings.push(`${path || 'ayarlar'}: nesne bekleniyordu`); return { clean, warnings }; }
  for (const [k, v] of Object.entries(over)) {
    const p = path ? `${path}.${k}` : k;
    if (!path && k === 'PRESETS') { warnings.push('PRESETS: koddan düzenlenir'); continue; }
    if (!(k in base)) {
      if (OPEN_MAPS.has(path)) {
        if (typeof v === 'number' && Number.isFinite(v) && v >= 0) clean[k] = v;
        else warnings.push(`${p}: sayı bekleniyordu`);
      } else warnings.push(`${p}: bilinmeyen ayar (yok sayıldı)`);
      continue;
    }
    const b = base[k];
    if (isPlainObject(b)) {
      const r = sanitizeOverrides(v, b, p, warnings);
      if (Object.keys(r.clean).length) clean[k] = r.clean;
    } else if (Array.isArray(b)) {
      const want = typeof (b[0] ?? 'string');
      if (Array.isArray(v) && v.every((x) => typeof x === want)) clean[k] = deepClone(v);
      else warnings.push(`${p}: liste bekleniyordu`);
    } else if (typeof b === 'number') {
      if (typeof v === 'number' && Number.isFinite(v)) clean[k] = v;
      else warnings.push(`${p}: sayı bekleniyordu`);
    } else if (typeof v === typeof b || (k === 'FFT_SIZE' && typeof v === 'number')) {
      clean[k] = v;
    } else warnings.push(`${p}: ${typeof b} bekleniyordu`);
  }
  return { clean, warnings };
}

// ── Tema: davranış farkları kodda yalnız bu yardımcıyla sorulur (dağınık karşılaştırma yok) ──
export const THEMES = ['klasik', 'yeni'];
/** Yeni tema mı? (CONFIG.UI.THEME; özel sınav oturumunda da genel ayar geçerlidir) */
export const isYeniTema = (cfg = CONFIG) => cfg?.UI?.THEME === 'yeni';
/** Sade menü ve tam genişlik düzen (istek-7 Aşama 6–7): yeni tema + UI.YENI_DUZEN */
export const yeniDuzen = (cfg = CONFIG) => isYeniTema(cfg) && cfg?.UI?.YENI_DUZEN === true;

// ── Düzen (yeni tema, istek-4 A1): panel genişliği, porte yüksekliği, yazı boyutu, yoğunluk, kart sırası ──
// Kişinin düzeni tarayıcıda (solfejlab.layout.v1); CONFIG.LAYOUT (ayarlar.json) yalnız varsayılandır.
export const PANEL_SIDES = ['sag', 'sol'];
export const FONT_SCALES = { kucuk: 0.9, normal: 1, buyuk: 1.12, cokbuyuk: 1.25 };   // tüm arayüzün ölçeği
export const DENSITIES = ['siki', 'normal', 'ferah'];
export const COLOR_MODES = ['acik', 'koyu', 'sistem'];
/** Sıralanabilen kartlar: kap adı → kart adları (varsayılan sıra) */
export const LAYOUT_CARDS = { workspace: ['notes', 'tuner'], tuner: ['porte', 'oneri'], options: ['sekme', 'kontrol', 'ses'] };
export const STAFF_HEIGHT_RANGE = [140, 520];
/** Kayıtlı sırayı ayıklar: bilinmeyen ve yinelenen adlar atılır, eksik kartlar varsayılan sırayla sona eklenir */
export function normalizeOrder(list, defaults) {
  const out = [];
  for (const n of Array.isArray(list) ? list : []) if (defaults.includes(n) && !out.includes(n)) out.push(n);
  for (const n of defaults) if (!out.includes(n)) out.push(n);
  return out;
}
/** Kişisel düzen kaydı (solfejlab.layout.v1): yalnız geçerli alanlar kalır */
export function normalizeLayoutPrefs(raw) {
  const out = { v: 1 };
  if (!isPlainObject(raw)) return out;
  if (PANEL_SIDES.includes(raw.side)) out.side = raw.side;
  if (Number.isFinite(raw.panelWidth) && raw.panelWidth >= 200 && raw.panelWidth <= 1600) out.panelWidth = Math.round(raw.panelWidth);
  if (Number.isFinite(raw.staffHeight)) out.staffHeight = Math.round(clamp(raw.staffHeight, ...STAFF_HEIGHT_RANGE));
  if (raw.fontScale in FONT_SCALES) out.fontScale = raw.fontScale;
  if (DENSITIES.includes(raw.density)) out.density = raw.density;
  return out;
}
/** Etkin düzen: CONFIG.LAYOUT (varsayılan) + kişinin değiştirdikleri */
export function effectiveLayout(L, prefs = {}) {
  return {
    side: prefs.side ?? L.PANEL_SIDE,
    panelWidth: prefs.panelWidth ?? L.PANEL_WIDTH,
    staffHeight: prefs.staffHeight ?? L.STAFF_HEIGHT,
    fontScale: prefs.fontScale ?? L.FONT_SCALE,
    density: prefs.density ?? L.DENSITY,
    order: Object.fromEntries(Object.entries(LAYOUT_CARDS).map(([k, d]) => [k, normalizeOrder(L.ORDER?.[k], d)])),
  };
}
/**
 * Panel genişliğinin sınırları (px, ölçeksiz CSS pikseli). avail: bölümün iç genişliği, viewport: ekran genişliği,
 * gap: çalışma alanı ile panel arası. En az PANEL_MIN; en fazla ekranın PANEL_MAX_FRAC'ı ve çalışma alanına WORKSPACE_MIN bırakan değer.
 */
export function panelWidthBounds(avail, viewport, L, gap = 20) {
  const max = Math.min(viewport * L.PANEL_MAX_FRAC, avail - L.WORKSPACE_MIN - gap);
  return { min: L.PANEL_MIN, max: Math.max(L.PANEL_MIN, Math.floor(max)) };
}
export const clampPanelWidth = (w, avail, viewport, L, gap = 20) => { const b = panelWidthBounds(avail, viewport, L, gap); return Math.round(clamp(w, b.min, b.max)); };
/** Renk modu: 'sistem' → cihazın tercihi (prefers-color-scheme). @returns {'acik'|'koyu'} */
// ── Mobil ses (istek-4 A4) ──
export const DUPLEX_MODES = ['otomatik', 'yari', 'tam'];
/** Yarı mı tam mı çift yönlü: 'otomatik' dokunmatik cihazda yarı, kulaklık algılandıysa ya da bilgisayarda tam */
export function resolveDuplex(mode, { touch = false, headphones = false } = {}) {
  if (mode === 'yari' || mode === 'tam') return mode;
  return touch && !headphones ? 'yari' : 'tam';
}
const HEADPHONE_RE = /head(phone|set)|earphone|ear ?bud|airpods|kulakl|bluetooth|hands-?free|\bbuds\b/i;
/** Cihaz adlarından (enumerateDevices etiketleri) kulaklık takılı mı tahmini; adlar boşsa false */
export const looksLikeHeadphones = (labels) => (labels || []).some((l) => HEADPHONE_RE.test(String(l || '')));
/** Mikrofon yeniden açıldıktan sonra dinlemeden önceki bekleme: LISTEN_DELAY'den açılma süresi düşülür, en az settle */
export const listenDelayAfterReopen = (listenDelayMs, reopenMs, settleMs) => Math.max(settleMs, Math.round(listenDelayMs - reopenMs));
// ── Mobil algılama (istek-4 A5) ──
/** Otomatik gürültü eşiği (dBFS): ölçülen RMS'lerin (doğrusal) 80. yüzdeliği + MARGIN_DB, [MIN_DB, MAX_DB] içinde */
export function autoGateDb(rmsList, G) {
  const db = (rmsList || []).filter((v) => Number.isFinite(v) && v > 0).map((v) => 20 * Math.log10(v)).sort((a, b) => a - b);
  const noise = db.length ? db[Math.min(db.length - 1, Math.floor(db.length * 0.8))] : -Infinity;
  return Math.round(clamp(noise + G.MARGIN_DB, G.MIN_DB, G.MAX_DB));
}
/** Algılama profili: mobilde (MOBILE_FIX + dokunmatik) PITCH.MOBILE, aksi hâlde masaüstü değerleri */
export function pitchProfile(cfg, mobile) {
  const m = mobile ? cfg.PITCH.MOBILE : null;
  return {
    mobile: !!m,
    MIN_CLARITY: m ? m.MIN_CLARITY : cfg.PITCH.MIN_CLARITY,
    MEDIAN_FRAMES: m ? m.MEDIAN_FRAMES : cfg.PITCH.MEDIAN_FRAMES,
    SUSTAIN_DROPOUT_GRACE_MS: m ? m.SUSTAIN_DROPOUT_GRACE_MS : cfg.SUSTAIN_DROPOUT_GRACE_MS,
  };
}
/** Tanılama: son windowMs içindeki ölçüm kareleri (geçerli kare oranı, ortalama kare aralığı) */
export class DiagWindow {
  constructor(windowMs = 10000) { this.windowMs = windowMs; this.frames = []; }
  push(t, valid, dt) {
    this.frames.push([t, valid ? 1 : 0, dt]);
    while (this.frames.length && this.frames[0][0] < t - this.windowMs) this.frames.shift();
  }
  get count() { return this.frames.length; }
  get validRatio() { return this.frames.length ? this.frames.reduce((s, f) => s + f[1], 0) / this.frames.length : 0; }
  get meanIntervalMs() { return this.frames.length ? this.frames.reduce((s, f) => s + f[2], 0) / this.frames.length : 0; }
}
export const resolveColorMode = (mode, systemDark) => (mode === 'koyu' || (mode === 'sistem' && systemDark) ? 'koyu' : 'acik');

/**
 * Özel ayarlardan yalnızca izin verilen yolları bırakır (kullanıcı sitesinde kişisel ayarlar).
 * Bir yol, kendisini ve altındaki her şeyi kapsar: 'SHORTCUTS' → SHORTCUTS.replay …
 * @returns {{kept:object, dropped:string[]}} dropped: atılan yaprak yolları
 */
export function pickOverrides(over, paths, prefix = '', dropped = []) {
  const kept = {};
  if (!isPlainObject(over)) return { kept, dropped };
  const allowed = (p) => paths.some((a) => p === a || p.startsWith(a + '.'));
  const under = (p) => paths.some((a) => a.startsWith(p + '.'));   // altında izinli bir yol var
  for (const [k, v] of Object.entries(over)) {
    const p = prefix ? `${prefix}.${k}` : k;
    if (allowed(p)) kept[k] = deepClone(v);
    else if (isPlainObject(v) && under(p)) {
      const r = pickOverrides(v, paths, p, dropped);
      if (Object.keys(r.kept).length) kept[k] = r.kept;
    } else dropped.push(p);
  }
  return { kept, dropped };
}

/**
 * Yayın ayarlarını (ayarlar.json) denetler: ayıklanır, varsayılanlarla birleştirilip validateConfig'ten geçer.
 * Geçersizse hiçbir şey uygulanmaz (clean = {}), hatalar döner.
 * @returns {{clean:object, errors:string[], warnings:string[]}}
 */
export function resolvePublished(raw, defaults = DEFAULT_CONFIG) {
  if (!isPlainObject(raw)) return { clean: {}, errors: ['ayarlar.json bir JSON nesnesi olmalı'], warnings: [] };
  const { clean, warnings } = sanitizeOverrides(raw, defaults);
  const errors = validateConfig(deepMerge(defaults, clean));
  return errors.length ? { clean: {}, errors, warnings } : { clean, errors, warnings };
}

// Tohumlanabilir RNG (aynı tohum → aynı soru seti)
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
export function weightedPick(items, weightOf, rng) {
  let total = 0;
  for (const it of items) total += Math.max(0, weightOf(it) || 0);
  if (!(total > 0)) return items[Math.floor(rng() * items.length)];
  let r = rng() * total;
  for (const it of items) { r -= Math.max(0, weightOf(it) || 0); if (r < 0) return it; }
  return items[items.length - 1];
}

// Biçimlendirme (teşhis metinleri için)
export const NF0 = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 });
export const NF1 = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const MINUS = '−';
export function fmtSigned(v, digits = 0) {
  const s = (digits ? NF1 : NF0).format(Math.abs(v));
  if (/^0([.,]0+)?$/.test(s)) return s;
  return (v < 0 ? MINUS : '+') + s;
}
export const fmtSeconds = (ms) => NF1.format(ms / 1000);


// ───────────────────────────────────────────────────────────────────────
// Nota teorisi — doğru enharmonik yazım (C–E♭–G♭ gibi) için diyatonik adım mantığı
// ───────────────────────────────────────────────────────────────────────
export const LETTERS     = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
export const SOLFEGE     = ['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Si'];
export const NATURAL_PC  = [0, 2, 4, 5, 7, 9, 11];                          // doğal notaların yarım ses değerleri
export const ACC_GLYPH   = { '-2': '♭♭', '-1': '♭', '0': '', '1': '♯', '2': '×' };   // × = çift diyez
export const SHARP_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];

export const spell      = (letter, acc) => LETTERS[letter] + ACC_GLYPH[acc];
export const solfege    = (letter, acc) => SOLFEGE[letter] + ACC_GLYPH[acc];
export const midiToFreq = (midi, a4 = CONFIG.A4_HZ) => a4 * Math.pow(2, (midi - 69) / 12);
export const freqToMidi = (freq, a4 = CONFIG.A4_HZ) => 69 + 12 * Math.log2(freq / a4);
export const midiName   = (m) => SHARP_NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);

// Kök listesi (kromatik sırada; enharmonik karşılıkları ayrı yazımlarla)
export const ROOTS = [
  { letter: 0, acc:  0 }, { letter: 0, acc:  1 },                       // C   C♯
  { letter: 1, acc: -1 }, { letter: 1, acc:  0 }, { letter: 1, acc: 1 }, // D♭  D  D♯
  { letter: 2, acc: -1 }, { letter: 2, acc:  0 },                       // E♭  E
  { letter: 3, acc:  0 }, { letter: 3, acc:  1 },                       // F   F♯
  { letter: 4, acc: -1 }, { letter: 4, acc:  0 }, { letter: 4, acc: 1 }, // G♭  G  G♯
  { letter: 5, acc: -1 }, { letter: 5, acc:  0 }, { letter: 5, acc: 1 }, // A♭  A  A♯
  { letter: 6, acc: -1 }, { letter: 6, acc:  0 },                       // B♭  B
];

// Bir soru tipi "tone" listesidir: steps = diyatonik adım (3'lü → 2), semis = yarım ses
export const ROOT_TONE = { steps: 0, semis: 0, role: 'Kök' };
export const third = (semis) => ({ steps: 2, semis, role: "3'lü" });
export const fifth = (semis) => ({ steps: 4, semis, role: "5'li" });
export const upper = (steps, semis) => [ROOT_TONE, { steps, semis, role: 'Üst ses' }];

export const SINGLES   = 'Tek ses';
export const INTERVALS = 'İki ses · aralıklar (kök + üst ses)';
export const CHORDS    = "Üç ses · 5'li akorlar (kök – 3. – 5.)";
export const CHORD_TYPES = [
  { id: 'single',     kind: 'single',   group: SINGLES,   label: 'Tek ses',      tones: [{ steps: 0, semis: 0, role: 'Ses' }] },

  { id: 'm2', kind: 'interval', group: INTERVALS, label: "Küçük 2'li",             tones: upper(1, 1)  },
  { id: 'M2', kind: 'interval', group: INTERVALS, label: "Büyük 2'li",             tones: upper(1, 2)  },
  { id: 'm3', kind: 'interval', group: INTERVALS, label: "Küçük 3'lü",             tones: upper(2, 3)  },
  { id: 'M3', kind: 'interval', group: INTERVALS, label: "Büyük 3'lü",             tones: upper(2, 4)  },
  { id: 'P4', kind: 'interval', group: INTERVALS, label: "Tam 4'lü",               tones: upper(3, 5)  },
  { id: 'A4', kind: 'interval', group: INTERVALS, label: "Artmış 4'lü (triton)",   tones: upper(3, 6)  },
  { id: 'd5', kind: 'interval', group: INTERVALS, label: "Eksilmiş 5'li (triton)", tones: upper(4, 6)  },
  { id: 'P5', kind: 'interval', group: INTERVALS, label: "Tam 5'li",               tones: upper(4, 7)  },
  { id: 'm6', kind: 'interval', group: INTERVALS, label: "Küçük 6'lı",             tones: upper(5, 8)  },
  { id: 'M6', kind: 'interval', group: INTERVALS, label: "Büyük 6'lı",             tones: upper(5, 9)  },
  { id: 'm7', kind: 'interval', group: INTERVALS, label: "Küçük 7'li",             tones: upper(6, 10) },
  { id: 'M7', kind: 'interval', group: INTERVALS, label: "Büyük 7'li",             tones: upper(6, 11) },
  { id: 'P8', kind: 'interval', group: INTERVALS, label: "Tam 8'li (oktav)",       tones: upper(7, 12) },

  { id: 'major',      kind: 'chord', group: CHORDS, label: 'Majör',        tones: [ROOT_TONE, third(4), fifth(7)] },
  { id: 'minor',      kind: 'chord', group: CHORDS, label: 'Minör',        tones: [ROOT_TONE, third(3), fifth(7)] },
  { id: 'augmented',  kind: 'chord', group: CHORDS, label: 'Artmış (+)',   tones: [ROOT_TONE, third(4), fifth(8)] },
  { id: 'diminished', kind: 'chord', group: CHORDS, label: 'Eksilmiş (°)', tones: [ROOT_TONE, third(3), fifth(6)] },
];
export const TYPE_BY_ID     = Object.fromEntries(CHORD_TYPES.map((t) => [t.id, t]));
export const INTERVAL_TYPES = CHORD_TYPES.filter((t) => t.kind === 'interval');

// Akor durumları: temel durum, 1. çevrim (6; basta 3'lü), 2. çevrim (6/4; basta 5'li)
export const INVERSIONS = [
  { id: 0, key: 'root',   label: 'Temel durum', fig: ''    },
  { id: 1, key: 'first',  label: '1. çevrim',   fig: '6'   },
  { id: 2, key: 'second', label: '2. çevrim',   fig: '6/4' },
];
export const INVERSION_LABEL = (inv) => (inv ? `${INVERSIONS[inv].label} (${INVERSIONS[inv].fig})` : INVERSIONS[0].label);
/**
 * Akor seslerini döndürür: alttaki inv ses bir oktav yukarı taşınır (harf adımı +7, yarım ses +12).
 * Sonuç alttan yukarı sıralıdır; roller (Kök, 3'lü, 5'li) korunur. Do majör 1. çevrim → Mi–Sol–Do.
 */
export function invertTones(tones, inv = 0) {
  const k = ((Math.floor(inv) % tones.length) + tones.length) % tones.length;
  if (!k) return tones;
  return [...tones.slice(k), ...tones.slice(0, k).map((t) => ({ ...t, steps: t.steps + 7, semis: t.semis + 12 }))];
}

// Sınav kategorileri
export const KINDS       = ['single', 'double', 'triple'];
export const KIND_LABEL  = { single: 'Tek ses', double: 'İki ses', triple: 'Üç ses' };
export const KIND_DETAIL = { single: 'tek ses tekrarı', double: 'aralık', triple: "5'li akor" };

/**
 * Kök + oktav + tipten nota listesi üretir (alttaki sesten yukarı doğru, sıralı).
 * Yazım: hedef harf = kök harfi + diyatonik adım; değiştirici (♭♭…×) = gerçek MIDI − doğal nota MIDI'si.
 * inversion (yalnız akorlarda): 1 → 1. çevrim, 2 → 2. çevrim (alttaki sesler bir oktav yukarı; kök oktavı korunur).
 */
export function buildNotes(root, octave, type, a4 = CONFIG.A4_HZ, inversion = 0) {
  const rootMidi = 12 * (octave + 1) + NATURAL_PC[root.letter] + root.acc;
  const tones = type.kind === 'chord' ? invertTones(type.tones, inversion) : type.tones;
  return tones.map((tone, i) => {
    const absStep    = root.letter + tone.steps;
    const letter     = absStep % 7;
    const noteOctave = octave + Math.floor(absStep / 7);                  // B → C geçişinde oktav artar
    const midi       = rootMidi + tone.semis;
    const acc        = midi - (12 * (noteOctave + 1) + NATURAL_PC[letter]);
    return {
      index: i,
      role: tone.role,
      letter, acc, midi,
      octave: noteOctave,
      name: spell(letter, acc),
      solfege: solfege(letter, acc),
      fullName: spell(letter, acc) + noteOctave,
      freq: midiToFreq(midi, a4),
    };
  });
}


// ───────────────────────────────────────────────────────────────────────
// SORU ÜRETİCİSİ — register'a sığan, doğru yazılmış, kurallara uyan rastgele sorular
// ───────────────────────────────────────────────────────────────────────
/**
 * Bir tip için register'a sığan rastgele kök + oktav seçer.
 *  1) Tüm (yazım, oktav) adaylarını üret → register ve çift değiştirici süzgeci
 *  2) Kök MIDI'sini eşit olasılıkla seç (siyah tuşun iki yazımı var diye 2 kat seçilmesin)
 *  3) O kök için toplam değiştiricisi en az olan yazımı seç (D♭ majör, C♯ majör'e tercih edilir)
 */
export function pickVoicing(type, cfg = CONFIG, rng = Math.random, avoid = null, inversion = 0) {
  const { minMidi, maxMidi } = cfg.REGISTER;
  const byRoot = new Map();
  for (const root of ROOTS) {
    for (let octave = 0; octave <= 8; octave++) {
      const notes = buildNotes(root, octave, type, cfg.A4_HZ, inversion);
      const lo = notes[0].midi, hi = notes[notes.length - 1].midi;   // çevrilmiş hâliyle bas … en üst ses register'a sığmalı
      if (lo < minMidi || hi > maxMidi) continue;
      if (!cfg.SPELLING.ALLOW_DOUBLE_ACCIDENTALS && notes.some((n) => Math.abs(n.acc) > 1)) continue;
      const key = inversion ? `${type.id}/${inversion}:${lo}` : `${type.id}:${lo}`;   // tekrar etmeme: çevrim ayrı soru
      if (avoid && avoid.has(key)) continue;
      const accCount = notes.reduce((s, n) => s + Math.abs(n.acc), 0);
      if (!byRoot.has(lo)) byRoot.set(lo, []);
      byRoot.get(lo).push({ root, octave, notes, key, accCount });
    }
  }
  if (!byRoot.size) return null;
  const rootMidis = [...byRoot.keys()];
  let cands = byRoot.get(rootMidis[Math.floor(rng() * rootMidis.length)]);
  const minAcc = Math.min(...cands.map((c) => c.accCount));
  cands = cands.filter((c) => c.accCount === minAcc);
  if (cands.length > 1 && type.kind === 'single') {
    const pref = cfg.SPELLING.SINGLE_NOTE_ACCIDENTALS;
    const want = pref === 'sharp' ? 1 : pref === 'flat' ? -1 : 0;
    if (want) { const f = cands.filter((c) => Math.sign(c.notes[0].acc) === want); if (f.length) cands = f; }
  }
  return cands[Math.floor(rng() * cands.length)];
}

// ── Tek ses torbası (yeni tema): aynı nota adı (perde sınıfı) 12'si bitmeden tekrar gelmez ──
/**
 * Karıştırılmış torbadan sıradaki perde sınıfı (0 = Do … 11 = Si). state = { bag: [], last: null } diziler boyunca saklanır.
 * Torba yenilenince ilk çıkan, son çıkanla aynı olmaz (ardışık iki soruda aynı nota adı hiç gelmez).
 */
export function nextFromBag(state, rng = Math.random) {
  if (!state.bag?.length) {
    const bag = shuffle([...Array(12).keys()], rng);   // sondan çekilir
    if (state.last != null && bag[bag.length - 1] === state.last) [bag[0], bag[bag.length - 1]] = [bag[bag.length - 1], bag[0]];
    state.bag = bag;
  }
  const pc = state.bag.pop();
  state.last = pc;
  return pc;
}
/** Verilen perde sınıfından bir tek ses: oktav register içinde rastgele (yazım pickVoicing'teki kurallarla) */
export function pickSingleVoicing(pc, cfg = CONFIG, rng = Math.random, used = null) {
  const { minMidi, maxMidi } = cfg.REGISTER;
  const avoid = new Set(used || []);
  for (let m = minMidi; m <= maxMidi; m++) if (m % 12 !== pc) avoid.add(`single:${m}`);   // başka nota adları elenir
  return pickVoicing(TYPE_BY_ID.single, cfg, rng, avoid) || (used ? pickSingleVoicing(pc, cfg, rng, null) : null);
}

/** İki ses: havuzdan ağırlıklı, mümkün olduğunca tekrarsız ve art arda aynı olmayan aralıklar */
export function planIntervals(count, rules = CONFIG.INTERVAL_RULES, rng = Math.random) {
  const w = (id) => rules.WEIGHTS?.[id] ?? 1;
  const pool = (rules.POOL || []).filter((id) => TYPE_BY_ID[id]?.kind === 'interval' && w(id) > 0);
  if (!pool.length) throw Object.assign(new Error('Aralık havuzu boş: en az bir aralık seçin'), { code: 'CONFIG' });
  const out = [];
  let bag = [];
  for (let i = 0; i < count; i++) {
    if (!bag.length) bag = pool.slice();
    let choices = bag.filter((id) => id !== out[out.length - 1]);
    if (!choices.length) choices = bag;
    const id = weightedPick(choices, w, rng);
    bag.splice(bag.indexOf(id), 1);
    out.push(id);
  }
  return out.map((id) => TYPE_BY_ID[id]);
}

/**
 * Üç ses: her SET_SIZE'lık sette EN FAZLA MAX_ALTERED_PER_SET artmış/eksilmiş akor
 * (ALTERED_CHANCE olasılıkla), geri kalanı majör/minör (MAIN_WEIGHTS; MIN_EACH_MAIN garantisiyle).
 */
export function planTriads(count, rules = CONFIG.CHORD_RULES, rng = Math.random) {
  const setSize  = Math.max(1, Math.floor(rules.SET_SIZE || 5));
  const mainIds  = Object.keys(rules.MAIN_WEIGHTS || {}).filter((id) => TYPE_BY_ID[id]?.kind === 'chord' && rules.MAIN_WEIGHTS[id] > 0);
  const altIds   = (rules.ALTERED_TYPES || []).filter((id) => TYPE_BY_ID[id]?.kind === 'chord');
  if (!mainIds.length && !altIds.length) throw Object.assign(new Error('CHORD_RULES.MAIN_WEIGHTS: en az bir ana akor tipi gerekli'), { code: 'CONFIG' });
  const out = [];
  if (!mainIds.length) {                           // yalnız artmış/eksilmiş seçildi: kural uygulanamaz, hepsi bu tiplerden
    for (let i = 0; i < count; i++) out.push(altIds[Math.floor(rng() * altIds.length)]);
    return out.map((id) => TYPE_BY_ID[id]);
  }
  for (let start = 0; start < count; start += setSize) {
    const size   = Math.min(setSize, count - start);
    const maxAlt = Math.min(Math.max(0, Math.floor(rules.MAX_ALTERED_PER_SET ?? 1)), size);
    let nAlt = 0;
    if (altIds.length && maxAlt > 0 && rng() < (rules.ALTERED_CHANCE ?? 0.5)) nAlt = 1 + Math.floor(rng() * maxAlt);
    const set = [];
    for (let k = 0; k < nAlt; k++) set.push(altIds[Math.floor(rng() * altIds.length)]);
    const mainSlots = size - nAlt;
    const main = [];
    const minEach = Math.max(0, Math.floor(rules.MIN_EACH_MAIN ?? 0));
    for (let r = 0; r < minEach; r++) for (const id of mainIds) if (main.length < mainSlots) main.push(id);
    while (main.length < mainSlots) main.push(weightedPick(mainIds, (id) => rules.MAIN_WEIGHTS[id], rng));
    set.push(...main);
    out.push(...shuffle(set, rng));
  }
  return out.map((id) => TYPE_BY_ID[id]);
}

/**
 * Üç ses sorusunun durumunu ağırlıkla seçer (CHORD_RULES.INVERSIONS: { root, first, second }).
 * Artmış akor simetrik olduğu için çevrimleri kulakta temel durumdan ayırt edilemez:
 * AUGMENTED_INVERSIONS kapalıysa (varsayılan) artmış akor yalnız temel durumda gelir.
 * @returns {0|1|2}
 */
export function pickInversion(typeId, rules = CONFIG.CHORD_RULES, rng = Math.random) {
  const w = rules.INVERSIONS || { root: 1 };
  const allowed = INVERSIONS.filter((v) => !(typeId === 'augmented' && v.id > 0 && !rules.AUGMENTED_INVERSIONS));
  const choices = allowed.filter((v) => (w[v.key] ?? 0) > 0);
  if (!choices.length) return 0;
  if (choices.length === 1) return choices[0].id;
  return weightedPick(choices, (v) => w[v.key], rng).id;
}
/**
 * Söyleme sırası: 'bass' → en alttaki sesten yukarı (varsayılan) · 'root' → kökten başla (kök, 3'lü, 5'li; çevrimde
 * seslerin oktavları korunur). Notalar alttan yukarı sıralı gelir; yalnız 'root' sırası değiştirir.
 */
export function orderForSinging(notes, singOrder = 'bass') {
  if (singOrder !== 'root' || notes.length < 2 || notes[0].role === 'Kök' || !notes.some((n) => n.role === 'Kök')) return notes;
  const rank = { 'Kök': 0, "3'lü": 1, "5'li": 2 };
  return [...notes].sort((a, b) => (rank[a.role] ?? 9) - (rank[b.role] ?? 9)).map((n, i) => ({ ...n, index: i }));
}

// ───────────────────────────────────────────────────────────────────────
// KENDİ SINAVIN — kompakt pencereden gelen tanım → doğrulama → oturuma özel CONFIG (genel CONFIG değişmez)
// ───────────────────────────────────────────────────────────────────────
export const CUSTOM_TIME_LIMITS = [0, 15, 30, 60];
// Özel sınav ezgi ayarları: ritim toleransı (vuruşun kesri: tam · kısmi) ve tempo aralıkları (istek-4 B4)
export const CUSTOM_RHYTHM = { esnek: [0.35, 0.65], orta: [0.25, 0.5], siki: [0.15, 0.35] };
export const CUSTOM_TEMPOS = [[60, 75], [70, 90], [85, 105]];
export const CUSTOM_TOLERANCES = { 30: 50, 20: 35, 10: 25 };   // tolerans → sarı bant sınırı (esnek · varsayılan · sıkı)
export const CUSTOM_REVEALS = ['after', 'end', 'session', 'never'];
export const CUSTOM_CHORDS = ['major', 'minor', 'augmented', 'diminished'];
/** Yeni bir özel sınavın başlangıç değerleri (standart sınavdan) */
export function defaultCustomExam(cfg = CONFIG) {
  return {
    name: 'Sınavım',
    counts: { ...cfg.QUESTION_COUNTS },
    intervals: [...cfg.INTERVAL_RULES.POOL],
    chords: [...CUSTOM_CHORDS],
    alteredRule: true,                              // 5 soruda en fazla 1 artmış/eksilmiş
    inversions: INVERSIONS.filter((v) => (cfg.CHORD_RULES.INVERSIONS?.[v.key] ?? 0) > 0).map((v) => v.key),
    order: cfg.QUESTION_ORDER,
    register: { ...cfg.REGISTER },
    playback: cfg.EXAM.PLAYBACK,
    timeLimit: CUSTOM_TIME_LIMITS.includes(cfg.EXAM.QUESTION_TIME_LIMIT_S) ? cfg.EXAM.QUESTION_TIME_LIMIT_S : 0,
    allowReplay: cfg.EXAM.ALLOW_REPLAY,
    allowSkip: cfg.EXAM.ALLOW_SKIP,
    reveal: CUSTOM_REVEALS.includes(cfg.EXAM.REVEAL_NOTE_NAMES) ? cfg.EXAM.REVEAL_NOTE_NAMES : 'after',
    liveFeedback: cfg.EXAM.LIVE_FEEDBACK,
    tolerance: CUSTOM_TOLERANCES[cfg.TOLERANCE_CENTS] ? cfg.TOLERANCE_CENTS : 20,
    sustainMs: cfg.SUSTAIN_TIME_MS,
    melody: {                                       // ezgi tekrarı (yalnız yeni temada uygulanır)
      count: cfg.MELODY.EXAM_COUNT, level: cfg.MELODY.EXAM_LEVEL, modes: [...cfg.MELODY.MODES], playCount: cfg.MELODY.PLAY_COUNT,
      tempoMin: cfg.MELODY.TEMPO_MIN, tempoMax: cfg.MELODY.TEMPO_MAX,
      rhythm: Object.keys(CUSTOM_RHYTHM).find((k) => CUSTOM_RHYTHM[k][0] === cfg.MELODY.RHYTHM_FULL) ?? 'orta',
    },
    rhythm: {                                       // ritim tekrarı (istek-6; yalnız yeni tema + RHYTHM.ENABLED)
      count: cfg.RHYTHM.EXAM_COUNT, level: cfg.RHYTHM.EXAM_LEVEL, playCount: cfg.RHYTHM.EXAM_PLAY_COUNT,
      tempoMin: cfg.RHYTHM.TEMPO_MIN, tempoMax: cfg.RHYTHM.TEMPO_MAX,
      tolerance: Object.keys(CUSTOM_RHYTHM).find((k) => CUSTOM_RHYTHM[k][0] === cfg.RHYTHM.RHYTHM_FULL) ?? 'orta',
    },
  };
}
/** Dışarıdan / kayıttan gelen tanımı varsayılanlarla tamamlar, türleri düzeltir (bilinmeyen değerler atılır) */
export function normalizeCustomExam(raw, cfg = CONFIG) {
  const d = defaultCustomExam(cfg), x = isPlainObject(raw) ? raw : {};
  const int = (v, lo, hi, fb) => (Number.isFinite(+v) ? clamp(Math.round(+v), lo, hi) : fb);
  const list = (v, allowed, fb) => (Array.isArray(v) ? [...new Set(v.filter((id) => allowed.includes(id)))] : fb);
  const pick = (v, allowed, fb) => (allowed.includes(v) ? v : fb);
  const out = {
    name: typeof x.name === 'string' && x.name.trim() ? x.name.trim().slice(0, 60) : d.name,
    counts: Object.fromEntries(KINDS.map((k) => [k, int(x.counts?.[k], 0, 50, d.counts[k])])),
    intervals: list(x.intervals, INTERVAL_TYPES.map((t) => t.id), d.intervals),
    chords: list(x.chords, CUSTOM_CHORDS, d.chords),
    alteredRule: typeof x.alteredRule === 'boolean' ? x.alteredRule : d.alteredRule,
    inversions: list(x.inversions, INVERSIONS.map((v) => v.key), d.inversions),
    order: pick(x.order, ['grouped', 'shuffled'], d.order),
    register: { minMidi: int(x.register?.minMidi, 21, 108, d.register.minMidi), maxMidi: int(x.register?.maxMidi, 21, 108, d.register.maxMidi) },
    playback: pick(x.playback, PLAYBACK_MODES, d.playback),
    timeLimit: pick(+x.timeLimit, CUSTOM_TIME_LIMITS, d.timeLimit),
    allowReplay: typeof x.allowReplay === 'boolean' ? x.allowReplay : d.allowReplay,
    allowSkip: typeof x.allowSkip === 'boolean' ? x.allowSkip : d.allowSkip,
    reveal: pick(x.reveal, CUSTOM_REVEALS, d.reveal),
    liveFeedback: typeof x.liveFeedback === 'boolean' ? x.liveFeedback : d.liveFeedback,
    tolerance: CUSTOM_TOLERANCES[+x.tolerance] ? +x.tolerance : d.tolerance,
    sustainMs: int(x.sustainMs, 50, 3000, d.sustainMs),
    melody: (() => {                                // eski kayıtlarda yok → varsayılan
      const m = isPlainObject(x.melody) ? x.melody : {}, dm = d.melody;
      const tempo = CUSTOM_TEMPOS.find(([a, b]) => a === +m.tempoMin && b === +m.tempoMax) ?? [dm.tempoMin, dm.tempoMax];
      const modes = list(m.modes, MELODY_MODES, dm.modes);
      return { count: int(m.count, 0, 20, dm.count), level: pick(m.level, MELODY_LEVELS, dm.level), modes: modes.length ? modes : dm.modes,
        playCount: int(m.playCount, 1, 5, dm.playCount), tempoMin: tempo[0], tempoMax: tempo[1], rhythm: pick(m.rhythm, Object.keys(CUSTOM_RHYTHM), dm.rhythm) };
    })(),
    rhythm: (() => {                                // eski kayıtlarda yok → varsayılan
      const r = isPlainObject(x.rhythm) ? x.rhythm : {}, dr = d.rhythm;
      const tempo = CUSTOM_TEMPOS.find(([a, b]) => a === +r.tempoMin && b === +r.tempoMax) ?? [dr.tempoMin, dr.tempoMax];
      return { count: int(r.count, 0, 20, dr.count), level: pick(r.level, RHYTHM_LEVELS, dr.level), playCount: int(r.playCount, 1, 5, dr.playCount),
        tempoMin: tempo[0], tempoMax: tempo[1], tolerance: pick(r.tolerance, Object.keys(CUSTOM_RHYTHM), dr.tolerance) };
    })(),
  };
  if (typeof x.id === 'string') out.id = x.id.slice(0, 40);
  if (Number.isFinite(x.savedAt)) out.savedAt = x.savedAt;
  return out;
}
/** Özel sınav tanımını oturuma özel tam yapılandırmaya çevirir (genel CONFIG'in kopyası üzerine) */
export function customExamToConfig(ex, base = CONFIG) {
  const main = ex.chords.filter((id) => id === 'major' || id === 'minor');
  const alt = ex.chords.filter((id) => id === 'augmented' || id === 'diminished');
  const ruleOn = ex.alteredRule && main.length > 0;   // kural yalnız ana akor da seçiliyse uygulanabilir
  const invW = Object.fromEntries(INVERSIONS.map((v) => [v.key, ex.inversions.includes(v.key) ? (base.CHORD_RULES.INVERSIONS?.[v.key] || 1) : 0]));
  const out = deepMerge(base, {
    QUESTION_COUNTS: { ...ex.counts },
    QUESTION_ORDER: ex.order,
    REGISTER: { ...ex.register },
    INTERVAL_RULES: { POOL: [...ex.intervals] },
    CHORD_RULES: ruleOn
      ? { MAIN_WEIGHTS: Object.fromEntries(main.map((id) => [id, 1])), ALTERED_TYPES: alt, MAX_ALTERED_PER_SET: alt.length ? 1 : 0, MIN_EACH_MAIN: 1,
          INVERSIONS: invW, AUGMENTED_INVERSIONS: base.CHORD_RULES.AUGMENTED_INVERSIONS || !ex.inversions.includes('root') }
      : { MAIN_WEIGHTS: Object.fromEntries((main.length ? ex.chords : alt).map((id) => [id, 1])), ALTERED_TYPES: main.length ? [] : alt, MAX_ALTERED_PER_SET: 0, MIN_EACH_MAIN: 0,
          INVERSIONS: invW, AUGMENTED_INVERSIONS: base.CHORD_RULES.AUGMENTED_INVERSIONS || !ex.inversions.includes('root') },
    EXAM: {
      PLAYBACK: ex.playback, QUESTION_TIME_LIMIT_S: ex.timeLimit, ALLOW_REPLAY: ex.allowReplay, ALLOW_SKIP: ex.allowSkip,
      REVEAL_NOTE_NAMES: ex.reveal, LIVE_FEEDBACK: ex.liveFeedback,
    },
    TOLERANCE_CENTS: ex.tolerance,
    WARNING_CENTS: CUSTOM_TOLERANCES[ex.tolerance] ?? Math.round(ex.tolerance * 1.75),
    SUSTAIN_TIME_MS: ex.sustainMs,
    MELODY: ex.melody ? {
      EXAM_COUNT: ex.melody.count, EXAM_LEVEL: ex.melody.level, PLAY_COUNT: ex.melody.playCount,
      TEMPO_MIN: ex.melody.tempoMin, TEMPO_MAX: ex.melody.tempoMax,
      RHYTHM_FULL: CUSTOM_RHYTHM[ex.melody.rhythm][0], RHYTHM_PARTIAL: CUSTOM_RHYTHM[ex.melody.rhythm][1],
    } : {},
    RHYTHM: ex.rhythm ? {
      EXAM_COUNT: ex.rhythm.count, EXAM_LEVEL: ex.rhythm.level, EXAM_PLAY_COUNT: ex.rhythm.playCount,
      TEMPO_MIN: ex.rhythm.tempoMin, TEMPO_MAX: ex.rhythm.tempoMax,
      RHYTHM_FULL: CUSTOM_RHYTHM[ex.rhythm.tolerance][0], RHYTHM_PARTIAL: CUSTOM_RHYTHM[ex.rhythm.tolerance][1],
    } : {},
  });
  if (ex.melody) out.MELODY.MODES = [...ex.melody.modes];   // liste birleştirilmez, değiştirilir
  // Ağırlık sözlükleri birleştirilmez, tümüyle değiştirilir (yoksa standart sınavın seçilmeyen akorları kalırdı)
  out.CHORD_RULES.MAIN_WEIGHTS = Object.fromEntries((ruleOn || main.length ? (ruleOn ? main : ex.chords) : alt).map((id) => [id, 1]));
  out.CHORD_RULES.INVERSIONS = invW;
  return out;
}
/** Özel sınav tanımındaki hatalar (Türkçe, kullanıcıya gösterilir); boş liste = başlatılabilir */
export function validateCustomExam(ex, base = CONFIG) {
  const errs = [];
  const total = KINDS.reduce((s, k) => s + (ex.counts?.[k] || 0), 0);
  if (!ex.name || !String(ex.name).trim()) errs.push('Sınavın adı boş olamaz');
  if (!total) errs.push('En az bir soru olmalı');
  if (ex.counts?.double > 0 && !ex.intervals?.length) errs.push('İki ses sorusu var ama aralık seçilmemiş');
  if (ex.counts?.triple > 0 && !ex.chords?.length) errs.push('Üç ses sorusu var ama akor seçilmemiş');
  if (ex.counts?.triple > 0 && !ex.inversions?.length) errs.push('Üç ses sorusu var ama akor durumu seçilmemiş');
  if (!(ex.register?.maxMidi > ex.register?.minMidi)) errs.push('Ses aralığının üst sınırı alt sınırdan yüksek olmalı');
  if (ex.melody?.count > 0 && !ex.melody.modes?.length) errs.push('Ezgi var ama ton seçilmemiş');
  if (errs.length) return errs;
  try { generateSession(customExamToConfig(ex, base), mulberry32(1)); }   // dar register vb. burada yakalanır
  catch (err) { errs.push(err.code === 'REGISTER' ? `Ses aralığı çok dar: ${err.message}` : err.message); }
  return errs;
}
/** Yaklaşık süre (dk): soru başına dinleme + söyleme (tek 20 sn, iki 30 sn, üç 40 sn) + çalım biçimi farkı */
export function estimateExamMinutes(ex, audio = CONFIG.AUDIO) {
  const per = { single: 20, double: 30, triple: 40 }, voices = { single: 1, double: 2, triple: 3 };
  let sec = 0;
  for (const k of KINDS) {
    const n = ex.counts?.[k] || 0;
    sec += n * (per[k] + playbackDuration(ex.playback, voices[k], audio) - audio.CHORD_DURATION_S);
  }
  if (ex.melody?.count > 0 && isYeniTema()) sec += ex.melody.count * (15 + 6 * (ex.melody.playCount || 1));   // ezgi: dinleme + söyleme (yaklaşık)
  if (ex.rhythm?.count > 0 && rhythmEnabled()) sec += ex.rhythm.count * (10 + 5 * (ex.rhythm.playCount || 1));  // ritim: sayım + dinleme + vurma
  return Math.max(1, Math.round(sec / 60));
}
/** Kayıtlı sınav listesi: geçersizleri at, en fazla max tane */
export function normalizeCustomExams(raw, max = 30, cfg = CONFIG) {
  if (!Array.isArray(raw)) return [];
  return raw.filter(isPlainObject).map((x) => normalizeCustomExam(x, cfg)).filter((x) => x.id).slice(0, max);
}

// ───────────────────────────────────────────────────────────────────────
// ALIŞTIRMA DİZİSİ — serbest çalışmada rastgele soru dizisi; sınav altyapısını (generateSession, ExamSession) kullanır
//  count > 0 → o kadar soru · count = 0 → "Ben durdurana kadar" (sorular parça parça üretilir)
//  reveal: 'question' → her sorudan sonra · 'end' → hepsi bitince · 'never' → gösterme
// ───────────────────────────────────────────────────────────────────────
export const DRILL_REVEAL_MAP = { question: 'end', end: 'session', never: 'never' };   // → EXAM.REVEAL_NOTE_NAMES
export function defaultDrill(cfg = CONFIG) {
  return {
    kinds: ['double'],
    intervals: [...cfg.INTERVAL_RULES.POOL],
    chords: ['major', 'minor'],
    inversions: INVERSIONS.map((v) => v.key),
    count: 7,
    playback: cfg.AUDIO.PRACTICE_PLAYBACK,
    reveal: 'question',
  };
}
export function normalizeDrill(raw, cfg = CONFIG) {
  const d = defaultDrill(cfg), x = isPlainObject(raw) ? raw : {};
  const list = (v, allowed, fb) => (Array.isArray(v) ? [...new Set(v.filter((id) => allowed.includes(id)))] : fb);
  return {
    kinds: list(x.kinds, KINDS, d.kinds),
    intervals: list(x.intervals, INTERVAL_TYPES.map((t) => t.id), d.intervals),
    chords: list(x.chords, CUSTOM_CHORDS, d.chords),
    inversions: list(x.inversions, INVERSIONS.map((v) => v.key), d.inversions),
    count: Number.isFinite(+x.count) ? clamp(Math.round(+x.count), 0, 50) : d.count,
    playback: PLAYBACK_MODES.includes(x.playback) ? x.playback : d.playback,
    reveal: x.reveal in DRILL_REVEAL_MAP ? x.reveal : d.reveal,
  };
}
export function validateDrill(dr, base = CONFIG) {
  const errs = [];
  if (!dr.kinds?.length) errs.push('En az bir soru tipi seçin');
  if (dr.kinds?.includes('double') && !dr.intervals?.length) errs.push('İki ses seçili ama aralık seçilmemiş');
  if (dr.kinds?.includes('triple') && !dr.chords?.length) errs.push('Üç ses seçili ama akor seçilmemiş');
  if (dr.kinds?.includes('triple') && !dr.inversions?.length) errs.push('Üç ses seçili ama akor durumu seçilmemiş');
  if (errs.length) return errs;
  try { generateDrillChunk(dr, 3, base, mulberry32(1)); }
  catch (err) { errs.push(err.message); }
  return errs;
}
/** Seçili soru tiplerine rastgele dağıtılmış soru sayıları (her soru için tip eşit olasılıkla) */
export function drillCounts(dr, n, rng = Math.random) {
  const counts = Object.fromEntries(KINDS.map((k) => [k, 0]));
  for (let i = 0; i < n; i++) counts[dr.kinds[Math.floor(rng() * dr.kinds.length)]]++;
  return counts;
}
/** Alıştırmanın oturum ayarı: soru yapısı tanımdan; tolerans, tutma süresi, register genel ayardan; tekrar/geçme serbest, canlı geri bildirim açık */
export function drillToConfig(dr, base = CONFIG, counts = drillCounts(dr, dr.count || 10)) {
  const cfg = customExamToConfig({
    ...defaultCustomExam(base), counts, intervals: dr.intervals, chords: dr.chords, alteredRule: false, inversions: dr.inversions,
    order: 'shuffled', playback: dr.playback, timeLimit: 0, allowReplay: true, allowSkip: true, reveal: DRILL_REVEAL_MAP[dr.reveal], liveFeedback: true,
  }, base);
  cfg.TOLERANCE_CENTS = base.TOLERANCE_CENTS;
  cfg.WARNING_CENTS = base.WARNING_CENTS;
  cfg.SUSTAIN_TIME_MS = base.SUSTAIN_TIME_MS;
  cfg.REGISTER = { ...base.REGISTER };
  return cfg;
}
/** Bir soru parçası üretir (count sorulu dizide tamamı, "durdurana kadar"da sıradaki parça) */
export function generateDrillChunk(dr, n, base = CONFIG, rng = Math.random, opts = {}) {
  if (dr.weakKeys?.length) return generateWeakChunk(dr.weakKeys, n, drillToConfig(dr, base), rng);   // "Bunları çalış"
  const qs = generateSession(drillToConfig(dr, base, drillCounts(dr, n, rng)), rng, opts);
  return opts.weak && isYeniTema(base) ? mixWeak(qs, opts.weak, dr.kinds, base, rng) : qs;   // yeni tema: zorlanılanlar daha sık
}

// ───────────────────────────────────────────────────────────────────────
// ZORLANILAN KONULAR (yeni tema) — öğe anahtarları: 'ses:6' (Fa♯) · 'aralik:d5' · 'akor:diminished:1'
//  Kayıt: { v: 1, items: { [anahtar]: { streak, misses, at } } }  (solfejlab.zayif.v1)
// ───────────────────────────────────────────────────────────────────────
export const PC_SOLFEGE = ['Do', 'Do♯', 'Re', 'Mi♭', 'Mi', 'Fa', 'Fa♯', 'Sol', 'La♭', 'La', 'Si♭', 'Si'];
/** Sonuç ya da sorudan öğe anahtarı */
export function weakKey(r) {
  if (r.rkey) return r.rkey;                        // ritim tekrarı: hazır anahtar ('ritim:nokta')
  const typeId = r.typeId ?? r.type?.id, midi = r.notes?.[0]?.midi;
  if (r.kind === 'single') return `ses:${((midi % 12) + 12) % 12}`;
  if (r.kind === 'double') return `aralik:${typeId}`;
  return `akor:${typeId}:${r.inversion || 0}`;
}
/** Öğrenciye görünen ad: "Fa♯ sesi" · "Eksilmiş 5'li (triton)" · "Eksilmiş akor · 1. çevrim (6)" */
export function weakLabel(key) {
  const [k, id, inv] = key.split(':');
  if (k === 'ses') return `${PC_SOLFEGE[+id] ?? '?'} sesi`;
  if (k === 'ritim') return CONFIG.TEXTS.RHYTHM[RHYTHM_WEAK_TEXT[id]] ?? id;
  const t = TYPE_BY_ID[id];
  if (k === 'aralik') return t?.label ?? id;
  return `${(t?.label ?? id).replace(/ *[(][^)]*[)]$/, '')} akor${+inv ? ` · ${INVERSION_LABEL(+inv)}` : ''}`;   // "Eksilmiş (°)" → "Eksilmiş akor"
}
/** Ritim zorluklarının adları (TEXTS.RHYTHM) */
export const RHYTHM_WEAK_TEXT = { nokta: 'weakDotted', sus: 'weakRest', senkop: 'weakSync', bag: 'weakTie', onaltilik: 'weakSixteenth' };
/** Bir soruda zorlanıldı mı? (tam doğrulanmadı · yavaş · büyük sapma); ritim öğesinde ok alanı */
export function struggled(r, cfg = CONFIG) {
  if (r.rkey) return !r.ok;
  if (r.status !== 'done') return true;
  const notes = r.noteResults || [];
  const meanTime = notes.length ? notes.reduce((s, n) => s + (n.timeMs || 0), 0) / notes.length : 0;
  const near = notes.reduce((a, n) => ({ n: a.n + (n.near?.n || 0), sum: a.sum + (n.near?.sum || 0) }), { n: 0, sum: 0 });
  const bias = near.n ? Math.abs(near.sum / near.n) : 0;
  return meanTime > cfg.WEAK.SLOW_MS || bias > cfg.WEAK.BIAS_CENTS;
}
/** Dışarıdan gelen kaydı ayıklar */
export function normalizeWeak(raw) {
  const items = {};
  if (isPlainObject(raw?.items)) {
    for (const [k, v] of Object.entries(raw.items)) {
      if (!/^(ses:\d{1,2}|aralik:[\w-]+|akor:[\w-]+:[012]|ritim:(nokta|sus|senkop|bag|onaltilik))$/.test(k) || !isPlainObject(v)) continue;
      items[k] = { streak: Math.max(0, Math.floor(+v.streak || 0)), misses: Math.max(1, Math.floor(+v.misses || 1)), at: +v.at || 0 };
    }
  }
  return { v: 1, items };
}
/**
 * Bir oturumun cevaplanan sorularıyla kaydı günceller: zorlanılan öğe eklenir (seri sıfırlanır),
 * listede olup başarıyla yapılan öğenin serisi artar; CLEAR_STREAK'e ulaşınca çıkar.
 */
export function updateWeak(store, results, cfg = CONFIG, now = Date.now()) {
  const out = normalizeWeak(store);
  for (const r of results || []) {
    if (r.status === 'pending' || r.status === 'unanswered') continue;
    const key = weakKey(r), it = out.items[key];
    if (struggled(r, cfg)) out.items[key] = { streak: 0, misses: (it?.misses || 0) + 1, at: now };
    else if (it) {
      it.streak++;
      if (it.streak >= cfg.WEAK.CLEAR_STREAK) delete out.items[key];
    }
  }
  const keys = Object.keys(out.items).sort((a, b) => out.items[b].at - out.items[a].at);
  for (const k of keys.slice(cfg.WEAK.MAX_ITEMS)) delete out.items[k];
  return out;
}
/** Listedeki öğeler (en çok zorlanılan önce); kinds verilirse yalnız o soru tiplerinden */
export function weakItems(store, kinds = null) {
  const kindOf = (k) => (k.startsWith('ses:') ? 'single' : k.startsWith('aralik:') ? 'double' : k.startsWith('ritim:') ? 'rhythm' : 'triple');
  return Object.entries(normalizeWeak(store).items)
    .filter(([k]) => !kinds || kinds.includes(kindOf(k)))
    .sort((a, b) => b[1].misses - a[1].misses || b[1].at - a[1].at)
    .map(([k, v]) => ({ key: k, kind: kindOf(k), misses: v.misses, streak: v.streak, label: weakLabel(k) }));
}
/** Ağırlıklı seçim: çok zorlanılan daha sık (ağırlık = misses); avoid: hemen önceki anahtar */
export function pickWeighted(items, rng = Math.random, avoid = null) {
  const pool = items.length > 1 && avoid ? items.filter((i) => i.key !== avoid) : items;
  const total = pool.reduce((s, i) => s + i.misses, 0);
  let x = rng() * total;
  for (const i of pool) { x -= i.misses; if (x < 0) return i; }
  return pool[pool.length - 1] ?? null;
}
/** Anahtardan soru: tek ses (nota adı), aralık türü ya da akor + çevrim; sığmazsa null */
export function questionFromKey(key, cfg = CONFIG, rng = Math.random) {
  const [k, id, inv] = key.split(':');
  const kind = k === 'ses' ? 'single' : k === 'aralik' ? 'double' : 'triple';
  const type = kind === 'single' ? TYPE_BY_ID.single : TYPE_BY_ID[id];
  if (!type) return null;
  const inversion = kind === 'triple' ? +inv || 0 : 0;
  const v = kind === 'single' ? pickSingleVoicing(+id, cfg, rng) : pickVoicing(type, cfg, rng, null, inversion);
  if (!v) return null;
  const notes = orderForSinging(v.notes, cfg.SING_ORDER);
  return { index: 0, kind, type, inversion, notes, key: v.key, title: questionTitle(type, notes, inversion), weak: true };
}
/** Alıştırma ve serbest çalışma: soruların bir kısmı (WEAK.SHARE olasılıkla) zorlanılan öğelerden; ardışık aynı nota adı olmaz */
export function mixWeak(questions, store, kinds, cfg = CONFIG, rng = Math.random) {
  const items = weakItems(store, kinds);
  if (!items.length || !(cfg.WEAK.SHARE > 0)) return questions;
  let prev = null;
  return questions.map((q, i) => {
    let out = q;
    if (rng() < cfg.WEAK.SHARE) {
      const w = pickWeighted(items, rng, prev?.weakKey);
      const nq = w && questionFromKey(w.key, cfg, rng);
      const sameNote = nq && prev && nq.kind === 'single' && prev.kind === 'single' && nq.notes[0].midi % 12 === prev.notes[0].midi % 12;
      const nextSame = nq && questions[i + 1]?.kind === 'single' && nq.kind === 'single' && questions[i + 1].notes[0].midi % 12 === nq.notes[0].midi % 12;
      if (nq && !sameNote && !nextSame) out = { ...nq, index: q.index, weakKey: w.key };
    }
    prev = out;
    return out;
  });
}
/** "Bunları çalış": bütün sorular zorlanılan öğelerden (ağırlıklı, art arda aynı öğe olmadan) */
export function generateWeakChunk(keys, n, cfg = CONFIG, rng = Math.random) {
  const items = keys.map((key) => ({ key, misses: 1 }));
  const out = [];
  let prev = null;
  for (let i = 0; out.length < n && i < n * 4; i++) {
    const w = pickWeighted(items, rng, prev);
    const q = w && questionFromKey(w.key, cfg, rng);
    if (!q) continue;
    out.push({ ...q, index: out.length, weakKey: w.key });
    prev = w.key;
  }
  if (!out.length) throw Object.assign(new Error('Çalışılacak öğe kalmadı'), { code: 'WEAK' });
  return out;
}

// ───────────────────────────────────────────────────────────────────────
// KLAVYE KISAYOLLARI — tuş olayı → işlev. Tuş, fiziksel konumuyla değil ürettiği karakterle eşlenir (e.key):
// Türkçe Q ve F klavyede etikette ne yazıyorsa o çalışır. Harfler Türkçe büyük harfe çevrilir (r → R, i → İ, ı → I).
// ───────────────────────────────────────────────────────────────────────
export const SHORTCUT_ACTIONS = ['start', 'pause', 'replay', 'skip', 'end', 'playNext', 'view', 'staff', 'octave', 'menu',
  'section1', 'section2', 'section3', 'section4', 'section5', 'section6', 'help'];
/** Klavye olayının adı: 'Enter', 'Space', 'Escape', 'R', '1', '?' … ('' → yalnız değiştirici tuş) */
export function keyName(e) {
  const k = e?.key;
  if (!k || ['Shift', 'Control', 'Alt', 'Meta', 'AltGraph', 'CapsLock', 'Dead', 'Unidentified'].includes(k)) return '';
  if (k === ' ' || k === 'Spacebar') return 'Space';
  if (k.length === 1) return k.toLocaleUpperCase('tr-TR');
  return k;                                         // Enter, Escape, ArrowUp, F1 …
}
/** Görüntü için: Space → Boşluk, ArrowUp → ↑ … */
export function keyLabel(name) {
  return { Space: 'Boşluk', Enter: 'Enter', Escape: 'Esc', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', '': '—' }[name] ?? name;
}
const TYPING_TYPES = new Set(['text', 'search', 'email', 'number', 'password', 'tel', 'url', 'date', 'time', 'datetime-local', 'month', 'week', 'color', 'range', 'file']);
/**
 * Tuş olayını kısayol işlevine çevirir; çalışmaması gereken yerde null döner.
 * ev: { key, ctrlKey, metaKey, altKey, shiftKey, repeat, tag, type, editable, role }  (tag/type/editable/role: odaktaki öğe)
 * ctx: { editingNames, capturing } — ad düzenleme modunda ve tuş atarken kısayol yok.
 * Odak bir düğmedeyken Enter/Boşluk düğmenin kendisini çalıştırır (kısayol çift işlem yapmasın).
 */
export function matchShortcut(ev, map, ctx = {}) {
  if (ctx.editingNames || ctx.capturing) return null;
  if (ev.ctrlKey || ev.metaKey || ev.altKey) return null;          // tarayıcı kısayollarına dokunma
  const tag = (ev.tag || '').toUpperCase();
  if (ev.editable || tag === 'TEXTAREA' || tag === 'SELECT' || (tag === 'INPUT' && TYPING_TYPES.has((ev.type || 'text').toLowerCase()))) return null;
  const name = keyName(ev);
  if (!name) return null;
  const onControl = tag === 'BUTTON' || tag === 'A' || tag === 'SUMMARY' || ev.role === 'button' || ev.role === 'tab' || (tag === 'INPUT' && ['checkbox', 'radio', 'button', 'submit'].includes((ev.type || '').toLowerCase()));
  if (onControl && (name === 'Enter' || name === 'Space')) return null;
  for (const id of SHORTCUT_ACTIONS) if (map?.[id] && map[id] === name) return id;
  return null;
}
/** Aynı tuşa atanmış işlevler: { 'R': ['replay', 'skip'] } */
export function shortcutConflicts(map) {
  const by = {};
  for (const id of SHORTCUT_ACTIONS) { const k = map?.[id]; if (k) (by[k] ||= []).push(id); }
  return Object.fromEntries(Object.entries(by).filter(([, ids]) => ids.length > 1));
}

// ───────────────────────────────────────────────────────────────────────
// ÇALIM PLANI — hangi ses ne zaman, ne kadar çalınır; toplam süre kadar beklenip dinlemeye geçilir
//  'harmonic' → hepsi birlikte CHORD_DURATION_S
//  'melodic'  → kökten yukarı tek tek: her ses MELODIC_NOTE_S, aralarında MELODIC_GAP_S
//  'both'     → önce ayrı ayrı, BOTH_PAUSE_S bekleme, sonra birlikte
//  Tek seste 'melodic' ile 'both' aynıdır: ses bir kez, MELODIC_NOTE_S boyunca çalınır.
// ───────────────────────────────────────────────────────────────────────
export const PLAYBACK_MODES = ['harmonic', 'melodic', 'both'];
/** Çalışma alanının görünümü: yalnız porte · porte + grafik · sent grafiği */
export const VIEW_MODES = ['staff', 'staff+graph', 'graph'];

/** @returns {{total:number, steps:Array<{start:number, dur:number, indices:number[]}>}}  süreler saniye */
export function playbackPlan(mode, count, audio = CONFIG.AUDIO) {
  const n = Math.max(0, Math.floor(count || 0));
  if (!n) return { total: 0, steps: [] };
  const all = Array.from({ length: n }, (_, i) => i);
  const chord = (start) => ({ start, dur: audio.CHORD_DURATION_S, indices: all });
  if (mode !== 'melodic' && mode !== 'both') return { total: audio.CHORD_DURATION_S, steps: [chord(0)] };
  const step = audio.MELODIC_NOTE_S + audio.MELODIC_GAP_S;
  const steps = all.map((i) => ({ start: i * step, dur: audio.MELODIC_NOTE_S, indices: [i] }));
  let total = n * audio.MELODIC_NOTE_S + (n - 1) * audio.MELODIC_GAP_S;
  if (mode === 'both' && n > 1) {
    steps.push(chord(total + audio.BOTH_PAUSE_S));
    total += audio.BOTH_PAUSE_S + audio.CHORD_DURATION_S;
  }
  return { total, steps };
}
/** Çalım süresi (sn): biçime ve ses sayısına göre */
export const playbackDuration = (mode, count, audio = CONFIG.AUDIO) => playbackPlan(mode, count, audio).total;

export function questionTitle(type, notes, inversion = 0) {
  if (type.kind === 'single')   return `${notes[0].fullName} · ${notes[0].solfege}`;
  if (type.kind === 'interval') return `${type.label} · ${notes.map((n) => n.fullName).join('–')}`;
  const root = notes.find((n) => n.role === 'Kök') ?? notes[0];
  const bottomUp = [...notes].sort((a, b) => a.midi - b.midi);
  return `${root.name} ${type.label}${inversion ? ` · ${INVERSION_LABEL(inversion)}` : ''} · ${bottomUp.map((n) => n.fullName).join('–')}`;   // ör. C Majör · 1. çevrim (6) · E4–G4–C5
}

/**
 * Sınav oturumu üretir: QUESTION_COUNTS kadar tek / iki / üç ses sorusu.
 * @returns {Array<{index, kind, type, notes, key, title}>}
 */
export function generateSession(cfg = CONFIG, rng = Math.random, { bag = {} } = {}) {   // bag: tek ses torbası (yeni tema; parçalar arasında sürer)
  const plan = [];
  for (const kind of KINDS) {
    const n = Math.max(0, Math.floor(cfg.QUESTION_COUNTS?.[kind] ?? 0));
    if (!n) continue;
    const types = kind === 'single' ? Array.from({ length: n }, () => TYPE_BY_ID.single)
      : kind === 'double' ? planIntervals(n, cfg.INTERVAL_RULES, rng)
      : planTriads(n, cfg.CHORD_RULES, rng);
    for (const type of types) plan.push({ kind, type, inversion: kind === 'triple' ? pickInversion(type.id, cfg.CHORD_RULES, rng) : 0 });
  }
  if (!plan.length) throw Object.assign(new Error('Soru sayılarının hepsi 0: en az bir soru olmalı'), { code: 'CONFIG' });
  if (cfg.QUESTION_ORDER === 'shuffled') shuffle(plan, rng);
  const used = new Set();
  return plan.map(({ kind, type, inversion }, index) => {
    let inv = inversion;
    let v = isYeniTema(cfg) && type.kind === 'single'
      ? pickSingleVoicing(nextFromBag(bag, rng), cfg, rng, cfg.NO_REPEAT ? used : null)   // yeni tema: tekrarsız torba
      : null;
    v ||= pickVoicing(type, cfg, rng, cfg.NO_REPEAT ? used : null, inv) || pickVoicing(type, cfg, rng, null, inv);
    if (!v && inv) { inv = 0; v = pickVoicing(type, cfg, rng, cfg.NO_REPEAT ? used : null, 0) || pickVoicing(type, cfg, rng, null, 0); }   // çevrim sığmazsa temel durum
    if (!v) {
      throw Object.assign(new Error(`Register ${midiName(cfg.REGISTER.minMidi)}–${midiName(cfg.REGISTER.maxMidi)} "${type.label}" için çok dar`), { code: 'REGISTER' });
    }
    used.add(v.key);
    const notes = orderForSinging(v.notes, cfg.SING_ORDER);
    return { index, kind, type, inversion: inv, notes, key: v.key, title: questionTitle(type, notes, inv) };
  });
}


// ───────────────────────────────────────────────────────────────────────
// Sent hesabı, oktav modu ve bölge sınıflandırması
// ───────────────────────────────────────────────────────────────────────
/**
 * cents = 1200 · log2(okunan / hedef). Oktav moduna göre:
 *  'off'      → mutlak karşılaştırma
 *  'free'     → en yakın oktava katlanır ([−600, +600])
 *  'anchored' → ilk ses doğrulanana kadar 'free'; sonra o sesin oktav kayması (anchorK) sabitlenir
 * @returns {{cents:number, octave:number}}  octave = katlanan oktav sayısı (k)
 */
export function compareToTarget(freq, targetFreq, mode = 'free', anchorK = null) {
  const raw = 1200 * Math.log2(freq / targetFreq);
  if (mode === 'off') return { cents: raw, octave: 0 };
  if (mode === 'anchored' && anchorK !== null) return { cents: raw - 1200 * anchorK, octave: anchorK };
  const k = Math.round(raw / 1200);
  return { cents: raw - 1200 * k, octave: k };
}
/** Egzersiz için geçerli oktav modu. 'free' modda aynı perde sınıfı iki kez geçiyorsa (oktav aralığı) sabit oktava geçilir. */
export function octaveModeFor(exercise, foldOn, cfg = CONFIG) {
  if (!foldOn) return 'off';
  if (cfg.OCTAVE_MODE === 'free' && !exercise.foldable) return 'anchored';
  return cfg.OCTAVE_MODE;
}

export function zoneOf(absCents, cfg = CONFIG) {
  if (absCents <= cfg.TOLERANCE_CENTS) return 'perfect';   // ±20 sent → doğru
  if (absCents <= cfg.WARNING_CENTS)   return 'ok';        // ±35 sent → sınırda
  return 'bad';                                            // ötesi → detone
}

export function nearestNoteName(freq, a4 = CONFIG.A4_HZ) {
  return midiName(Math.round(freqToMidi(freq, a4)));
}

export function rootMeanSquare(buf) {
  let sum = 0;
  for (let i = 0; i < buf.length; i++) { const v = buf[i]; sum += v * v; }
  return Math.sqrt(sum / buf.length);
}


// ───────────────────────────────────────────────────────────────────────
// PORTE KONUMU — perde (ondalıklı MIDI) → porte basamağı
//  Basamak = oktav·7 + harf: Do4 = 28, Mi4 = 30 (sol anahtarının alt çizgisi), La3 = 26 (fa anahtarının üst çizgisi).
//  Bir basamak = bir çizgi ya da bir aralık (yarım çizgi aralığı).
//  "Çapalar": doğal notalar kendi yerinde; alıştırmanın notaları YAZILDIKLARI harfin yerinde
//  (Re majörde Fa♯ → Fa'nın yeri). Çapayla çakışan doğal nota çıkarılır. Çapalar arasındaki perdeler
//  sent cinsinden orantılı yerleşir → hedefin tam perdesi nota başının tam ortasından geçer.
// ───────────────────────────────────────────────────────────────────────
export const staffStep = (n) => n.octave * 7 + n.letter;

/** Alıştırmanın yazımına göre perde → basamak dönüştürücüsü üretir (bir kez kurulur, her karede çağrılır) */
export function makeStaffMap(notes = []) {
  const fixed = notes.map((n) => ({ midi: n.midi, pos: staffStep(n) }));
  const all = [...fixed];
  for (let oct = -1; oct <= 9; oct++) {
    for (let letter = 0; letter < 7; letter++) {
      const midi = 12 * (oct + 1) + NATURAL_PC[letter], pos = oct * 7 + letter;
      // Aynı perde, aynı yer ya da sırayı bozan doğal nota alıştırma notasına yer açar
      if (fixed.some((a) => a.midi === midi || a.pos === pos || (a.midi - midi) * (a.pos - pos) < 0)) continue;
      all.push({ midi, pos });
    }
  }
  all.sort((a, b) => a.midi - b.midi || a.pos - b.pos);
  const anchors = [];
  for (const a of all) {
    const p = anchors[anchors.length - 1];
    if (!p || (a.midi > p.midi && a.pos > p.pos)) anchors.push(a);   // kesin artan: perde ↑ → konum ↑
  }
  const n = anchors.length;
  return (midi) => {
    if (!Number.isFinite(midi)) return NaN;
    let lo = 0, hi = n - 1;
    if (midi <= anchors[0].midi) hi = 1;                  // uçlarda en yakın iki çapadan doğrusal uzatma
    else if (midi >= anchors[n - 1].midi) lo = n - 2;
    else {
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (anchors[mid].midi <= midi) lo = mid; else hi = mid; }
    }
    const a = anchors[lo], b = anchors[hi];
    return a.pos + ((midi - a.midi) / (b.midi - a.midi)) * (b.pos - a.pos);
  };
}
/** Tek seferlik kullanım: staffPosition(66, dMajorNotes) → 31 (Fa'nın yeri) */
export function staffPosition(midi, notes = []) { return makeStaffMap(notes)(midi); }

/**
 * Bir yarım ses aşağıdaki ve yukarıdaki notanın yazımı (dikey akort aletinin uçları için).
 * Adaylar: aynı harf (♭ / ♯ eklenerek) ya da komşu harf. Değiştiricisi en az olan seçilir;
 * eşitlikte aynı harf: Mi → alt Mi♭, üst Fa · Do → alt Si, üst Do♯ · Fa♯ → alt Fa, üst Sol.
 */
export function semitoneNeighbors(note) {
  const pick = (dir) => {
    const pc = (((note.midi + dir) % 12) + 12) % 12;
    const l2 = (note.letter + dir + 7) % 7;
    let a2 = (((pc - NATURAL_PC[l2]) % 12) + 12) % 12;
    if (a2 > 6) a2 -= 12;
    const cands = [{ letter: note.letter, acc: note.acc + dir }, { letter: l2, acc: a2 }]
      .filter((c) => Math.abs(c.acc) <= 1);
    const best = cands.length ? cands.reduce((b, c) => (Math.abs(c.acc) < Math.abs(b.acc) ? c : b)) : { letter: l2, acc: a2 };
    return { ...best, name: spell(best.letter, best.acc), solfege: solfege(best.letter, best.acc) };
  };
  return { below: pick(-1), above: pick(1) };
}


// ───────────────────────────────────────────────────────────────────────
// PERDE ALGILAMA — YIN (de Cheveigné & Kawahara, 2002)
//  1) fark fonksiyonu  d(τ) = Σ (x[j] − x[j+τ])²
//  2) birikimli ortalamayla normalize (CMNDF)  d′(τ) = d(τ)·τ / Σ_{k≤τ} d(k)
//  3) mutlak eşik: d′ eşiğin altına inen İLK çukur → oktav-altı hatalarını önler.
//     Uyarlamalı ek: eşik = min(T, 1 − k·(1 − d′min)). Çok belirgin bir periyot varsa (d′min ≈ 0)
//     yarım/üçte bir periyottaki sığ çukurlar reddedilir → baskın üst harmonikli ünlülerde
//     oktav-üstü hata azalır (MPM'deki "anahtar tepe" kuralının YIN karşılığı). k = 0 → klasik YIN.
//  4) parabolik ara değerleme → alt-örnek hassasiyeti
//  Netlik (clarity) = 1 − d′(τ): pitchy'nin "clarity" değeriyle aynı ölçekte (0–1) yorumlanır.
// ───────────────────────────────────────────────────────────────────────
export class YinDetector {
  constructor(size, { threshold = 0.15, adaptiveK = 0.95, minFreq = 55, maxFreq = 1400 } = {}) {
    this.size = size;
    this.w = size >> 1;                         // entegrasyon penceresi W = N/2
    this.d = new Float32Array(this.w + 2);      // bir kez ayrılır → sıcak döngüde bellek tahsisi yok
    this.threshold = threshold;
    this.adaptiveK = adaptiveK;
    this.minFreq = minFreq;
    this.maxFreq = maxFreq;
  }
  /** @returns {[number, number]} [frekans (Hz), netlik 0–1] */
  findPitch(buf, sampleRate) {
    const W = this.w, d = this.d;
    const tauMin = Math.max(2, Math.floor(sampleRate / this.maxFreq));
    const tauMax = Math.min(W, Math.ceil(sampleRate / this.minFreq) + 1);
    if (tauMax <= tauMin + 2 || buf.length < W + tauMax) return [0, 0];

    for (let tau = 1; tau <= tauMax; tau++) {                 // 1) fark fonksiyonu
      let sum = 0;
      for (let j = 0; j < W; j++) { const diff = buf[j] - buf[j + tau]; sum += diff * diff; }
      d[tau] = sum;
    }
    d[0] = 1;                                                 // 2) CMNDF (yerinde)
    let running = 0;
    for (let tau = 1; tau <= tauMax; tau++) {
      running += d[tau];
      d[tau] = running > 0 ? (d[tau] * tau) / running : 1;
    }
    let dMin = 1;                                             // 3) mutlak (uyarlamalı) eşik
    for (let t = tauMin; t < tauMax; t++) if (d[t] < dMin) dMin = d[t];
    const thr = this.adaptiveK > 0 ? Math.min(this.threshold, 1 - this.adaptiveK * (1 - dMin)) : this.threshold;
    let tau = -1;
    for (let t = tauMin; t < tauMax; t++) {
      if (d[t] < thr) {
        while (t + 1 < tauMax && d[t + 1] < d[t]) t++;        // çukurun dibine in
        tau = t;
        break;
      }
    }
    if (tau < 0) {                                            // eşik altı çukur yok → genel minimum (düşük netlik)
      tau = tauMin;
      for (let t = tauMin + 1; t < tauMax; t++) if (d[t] < d[tau]) tau = t;
    }
    let better = tau;                                         // 4) parabolik ara değerleme
    if (tau > 1 && tau < tauMax) {
      const s0 = d[tau - 1], s1 = d[tau], s2 = d[tau + 1];
      const den = s0 - 2 * s1 + s2;
      if (den > 0) better = tau + clamp((s0 - s2) / (2 * den), -1, 1);
    }
    return [sampleRate / better, clamp(1 - d[tau], 0, 1)];
  }
}

/** Tek karelik oktav sıçramalarını süzer (perde MIDI değeri üzerinde, log ölçekte) */
export class MedianFilter {
  constructor(size = 3) { this.size = Math.max(1, Math.floor(size)); this.buf = []; }
  reset() { this.buf.length = 0; }
  push(v) {
    if (this.size <= 1) return v;
    this.buf.push(v);
    if (this.buf.length > this.size) this.buf.shift();
    if (this.buf.length < this.size) return v;
    const s = this.buf.slice().sort((a, b) => a - b);
    return s[(s.length - 1) >> 1];
  }
}


// ───────────────────────────────────────────────────────────────────────
// SÜREKLİLİK (SUSTAIN) FİLTRESİ
//  • Yalnızca ±TOLERANCE_CENTS bandındaki GEÇERLİ kareler süre biriktirir.
//  • Geçerli ama bant DIŞI bir kare → sayaç anında sıfırlanır (glissando koruması).
//  • Geçersiz kare (sessizlik / düşük netlik) → sayaç dondurulur; kopma
//    SUSTAIN_DROPOUT_GRACE_MS'i aşarsa sıfırlanır. 0 → tamamen katı.
//  • Süre kare sayısıyla değil gerçek zamanla (ms) ölçülür; banda giren ilk kare süre eklemez.
//  • Ayarlar her karede CONFIG'ten okunur → panelden yapılan değişiklik anında geçerli olur.
// ───────────────────────────────────────────────────────────────────────
export class SustainTracker {
  constructor(cfg = CONFIG) { this.cfg = cfg; this.reset(); }
  reset() { this.ms = 0; this.dropoutMs = 0; this.armed = false; }
  get requiredMs() { return this.cfg.SUSTAIN_TIME_MS; }
  get progress() { return Math.min(1, this.ms / this.requiredMs); }

  /** @returns {boolean} süreklilik şartı bu karede tamamlandı mı */
  update(dtMs, valid, absCents) {
    const c = this.cfg;
    if (valid) {
      this.dropoutMs = 0;
      if (absCents <= c.TOLERANCE_CENTS) {
        if (this.armed) this.ms = Math.min(c.SUSTAIN_TIME_MS, this.ms + dtMs);
        this.armed = true;
      } else {
        this.ms = 0;                       // yeşil alandan çıktı → baştan
        this.armed = false;
      }
    } else {
      this.dropoutMs += dtMs;
      if (this.dropoutMs > (this.graceMs ?? c.SUSTAIN_DROPOUT_GRACE_MS)) { this.ms = 0; this.armed = false; }   // graceMs: mobil profil (istek-4 A5)
    }
    return this.ms >= c.SUSTAIN_TIME_MS - 1e-6;   // kayan nokta birikimine karşı küçük pay
  }
}


// ───────────────────────────────────────────────────────────────────────
// YÖNLENDİRME (koç) — anlık uyarı yerine her UI.COACH_INTERVAL_MS'de bir, son aralığın özetinden tek sakin cümle
//  CoachWindow: kareleri biriktirir (ses var mı, perde net mi, ortalama sapma, dalgalanma, tolerans içi oran, oktav farkı)
//  coachMessage: özetten bir durum anahtarı seçer, CONFIG.TEXTS.COACH'tan o duruma ait bir söyleyiş verir;
//                aynı cümle üst üste gelmez. Canlı geri bildirim kapalıysa pes/tiz yönü söylenmez.
// ───────────────────────────────────────────────────────────────────────
export class CoachWindow {
  constructor() { this.reset(); }
  reset() { this.ms = 0; this.frames = 0; this.loud = 0; this.valid = 0; this.octave = 0; this.held = 0; this.n = 0; this.sum = 0; this.sumSq = 0; }
  /** Bir dinleme karesi. cents: katlanmış sapma (geçerliyse); held: tolerans içinde mi */
  push(dtMs, { loud = false, valid = false, cents = 0, held = false } = {}) {
    this.ms += dtMs;
    this.frames++;
    if (loud) this.loud++;
    if (!valid) return;
    this.valid++;
    if (held) this.held++;
    if (Math.abs(cents) > 600) { this.octave++; return; }      // oktav farkı: sapma ortalamasına katılmaz
    this.n++;
    this.sum += cents;
    this.sumSq += cents * cents;
  }
  summary() {
    const mean = this.n ? this.sum / this.n : null;
    return {
      ms: this.ms,
      loudRatio: this.frames ? this.loud / this.frames : 0,         // ses var mı
      clearRatio: this.loud ? this.valid / this.loud : 0,           // perde net mi (sesli karelerin geçerli olanı)
      octaveRatio: this.valid ? this.octave / this.valid : 0,       // oktav farkı
      inTolRatio: this.valid ? this.held / this.valid : 0,          // tolerans içinde kalma oranı
      mean,                                                          // ortalama sapma (sent; − pes, + tiz)
      spread: this.n ? Math.sqrt(Math.max(0, this.sumSq / this.n - mean * mean)) : null,   // dalgalanma (std. sapma)
    };
  }
}

/** Özetten durum anahtarı: quiet · unclear · blind · octave · octaveOff · good · farLow · farHigh · low · high · unsteady */
export function coachKeyFor(s, { live = true, fold = true } = {}, cfg = CONFIG) {
  if (!s || s.ms < Math.min(1500, cfg.UI.COACH_INTERVAL_MS / 2)) return null;
  if (s.loudRatio < 0.3) return 'quiet';
  if (s.clearRatio < 0.4) return 'unclear';
  if (!live) return 'blind';                                   // sınav provası: yön söylenmez
  if (s.octaveRatio >= 0.4) return fold ? 'octave' : 'octaveOff';
  if (s.mean == null) return 'unclear';
  const tol = cfg.TOLERANCE_CENTS, far = cfg.UI.COACH_FAR_CENTS;
  if (s.inTolRatio >= 0.6 && s.spread <= tol) return 'good';
  if (Math.abs(s.mean) > far) return s.mean < 0 ? 'farLow' : 'farHigh';
  if (Math.abs(s.mean) >= tol * 0.6) return s.mean < 0 ? 'low' : 'high';
  return 'unsteady';
}

/**
 * Bir sonraki yönlendirme cümlesi. state = { last, turns } çağrılar arasında korunur (aynı cümle üst üste gelmez).
 * @returns {{key, text, path} | null}   path: CONFIG.TEXTS içindeki yer (ör. 'COACH.low.b')
 */
export function coachMessage(summary, state, opts = {}, cfg = CONFIG) {
  const key = coachKeyFor(summary, opts, cfg);
  const group = key && cfg.TEXTS?.COACH?.[key];
  if (!isPlainObject(group)) return null;
  const variants = Object.entries(group).filter(([, t]) => typeof t === 'string' && t.trim());
  if (!variants.length) return null;
  state.turns ||= {};
  let i = ((state.turns[key] ?? -1) + 1) % variants.length;
  if (variants.length > 1 && variants[i][1] === state.last) i = (i + 1) % variants.length;
  state.turns[key] = i;
  state.last = variants[i][1];
  return { key, text: variants[i][1], path: `COACH.${key}.${variants[i][0]}` };
}


// ───────────────────────────────────────────────────────────────────────
// DURUM MAKİNESİ (FSM) — yalnızca tablodaki geçişler serbest
//   IDLE → PLAYING → LISTENING → VERIFIED → (LISTENING …) → COMPLETE → PLAYING (sıradaki soru) … → SUMMARY
// ───────────────────────────────────────────────────────────────────────
export const S = Object.freeze({
  IDLE: 'IDLE', PLAYING: 'PLAYING', LISTENING: 'LISTENING', VERIFIED: 'VERIFIED', COMPLETE: 'COMPLETE', SUMMARY: 'SUMMARY',
});
export const ALLOWED = Object.freeze({
  IDLE:      ['PLAYING'],
  PLAYING:   ['LISTENING', 'IDLE', 'SUMMARY'],
  LISTENING: ['VERIFIED', 'PLAYING', 'COMPLETE', 'IDLE', 'SUMMARY'],   // PLAYING: tekrar çal · COMPLETE: geç / süre doldu
  VERIFIED:  ['LISTENING', 'COMPLETE', 'IDLE', 'SUMMARY'],
  COMPLETE:  ['PLAYING', 'SUMMARY', 'IDLE'],
  SUMMARY:   ['PLAYING', 'IDLE'],
});

export function createMachine(table, initial, onChange) {
  let state = initial;
  return {
    get state() { return state; },
    can(next) { return table[state].includes(next); },
    go(next, payload) {
      if (!table[state].includes(next)) {
        console.warn(`[FSM] yasak geçiş: ${state} → ${next}`);
        return false;
      }
      const prev = state;
      state = next;                                // önce durumu değiştir, sonra dinleyiciyi çağır
      onChange(next, prev, payload);
      return true;
    },
  };
}


// ───────────────────────────────────────────────────────────────────────
// KİLİTLİ İLERLEME — sıradaki nota doğrulanmadan bir sonrakine geçilemez
// ───────────────────────────────────────────────────────────────────────
export class Exercise {
  constructor(notes) {
    this.notes = notes;
    // Aynı perde sınıfından iki nota varsa (oktav aralığı) 'free' katlama anlamsızdır
    this.foldable = new Set(notes.map((n) => ((n.midi % 12) + 12) % 12)).size === notes.length;
    this.restart();
  }
  restart()       { this.index = 0; this.verified = this.notes.map(() => false); this.anchorK = null; this.abandoned = false; }
  get current()   { return this.notes[this.index] ?? null; }
  get finished()  { return this.index >= this.notes.length; }
  markVerified()  { if (!this.finished) this.verified[this.index] = true; }
  advance() {
    if (this.finished || !this.verified[this.index]) throw new Error('Kilit: doğrulanmamış nota atlanamaz');
    this.index++;
    return this.finished;                          // true → tüm notalar tamam
  }
  abandon()       { this.abandoned = true; }       // soru geçildi / süre doldu
}


// ───────────────────────────────────────────────────────────────────────
// SINAV OTURUMU — sorular + her ses için ölçüm kaydı
// ───────────────────────────────────────────────────────────────────────
export function newNoteStats() {
  return {
    verified: false,
    timeMs: 0,                                      // bu ses için dinleme süresi (çalım süresi hariç)
    valid: 0, far: 0,                               // geçerli kare sayısı · hedefe uzak kare sayısı
    near: { n: 0, sum: 0, sumAbs: 0 },              // hedefe ±BIAS_WINDOW içindeki kareler → eğilim
    held: { n: 0, sum: 0 },                         // tolerans içindeki kareler
  };
}
/** Bir ölçüm karesini ses istatistiğine ekler (yalnızca LISTENING sırasında çağrılır) */
export function recordPitchFrame(stats, cents, cfg = CONFIG) {
  stats.valid++;
  const a = Math.abs(cents);
  if (a <= cfg.ANALYSIS.BIAS_WINDOW_CENTS) { stats.near.n++; stats.near.sum += cents; stats.near.sumAbs += a; }
  else stats.far++;
  if (a <= cfg.TOLERANCE_CENTS) { stats.held.n++; stats.held.sum += cents; }
}

export class ExamSession {
  /**
   * cfg: oturumun etkin ayarı (standart sınavda CONFIG; özel sınavda customExamToConfig() sonucu).
   * Sınav akışı (tekrar/geçme izni, süre, tolerans, nota adlarının açılması…) bu ayarı okur; genel CONFIG değişmez.
   */
  constructor(questions, { seed = 0, startedAt = Date.now(), cfg = null, name = null, custom = null, drill = null } = {}) {
    this.questions = questions;
    this.cfg = cfg;
    this.drill = drill;                             // alıştırma tanımı (serbest çalışma "Alıştırma"); sınavda null
    this.name = name;                               // özel sınavın adı (standartta null)
    this.custom = custom;                           // özel sınav tanımı (Yeni Test aynı sınavı başlatır)
    this.seed = seed;
    this.startedAt = startedAt;
    this.finishedAt = null;
    this.aborted = false;
    this.index = 0;
    this.results = questions.map((q) => ({
      kind: q.kind, typeId: q.type.id, label: q.type.label, title: q.title, inversion: q.inversion ?? 0,
      notes: q.notes.map((n) => ({ midi: n.midi, name: n.fullName, role: n.role })),
      noteResults: q.notes.map(() => newNoteStats()),
      replays: 0, listenMs: 0,
      status: 'pending',                            // pending · done · partial · skipped · timeout · unanswered
      endReason: null,
    }));
  }
  /** "Ben durdurana kadar" alıştırması: yeni soru parçasını sona ekler (sıra numaraları sürer) */
  appendQuestions(qs) {
    const base = new ExamSession(qs, { cfg: this.cfg });
    qs.forEach((q, i) => { q.index = this.questions.length + i; });
    this.questions.push(...qs);
    this.results.push(...base.results);
  }
  get current() { return this.questions[this.index] ?? null; }
  get result()  { return this.results[this.index] ?? null; }
  get isLast()  { return this.index >= this.questions.length - 1; }
  /** Geçerli soruyu kapatır. reason: 'done' | 'skipped' | 'timeout' */
  finishQuestion(reason = 'done') {
    const r = this.result;
    if (!r || r.status !== 'pending') return r;
    const ok = r.noteResults.filter((n) => n.verified).length;
    r.endReason = reason;
    r.status = ok === r.noteResults.length ? 'done' : ok > 0 ? 'partial' : reason === 'timeout' ? 'timeout' : 'skipped';
    return r;
  }
  /** Testi yarıda bitirir: hiç denenmemiş sorular "cevaplanmadı" olur */
  abort() {
    this.aborted = true;
    for (const r of this.results) if (r.status === 'pending') r.status = 'unanswered';
  }
  get attempted() { return this.results.filter((r) => r.status !== 'pending' && r.status !== 'unanswered'); }
}


// ───────────────────────────────────────────────────────────────────────
// ANALİTİK — teşhis ekranının tüm hesapları (düzenlenebilir tek fonksiyon)
//  • Puan: soru kredisi (kısmi puan seçeneğiyle) × tip ağırlığı, 0–100
//  • Zorlanma (0–1): başarısızlık, süre, tekrar ve sapma bileşenlerinin ağırlıklı ortalaması
//  • Eğilim: hedefe ±BIAS_WINDOW içindeki karelerin işaretli ortalaması (+ tiz / − pes)
// ───────────────────────────────────────────────────────────────────────
export const TENDENCY_LABEL = { sharp: 'Tiz', flat: 'Pes', balanced: 'Dengeli', unknown: 'Belirsiz' };

export function tendencyOf(bias, A = CONFIG.ANALYSIS) {
  if (bias == null || !Number.isFinite(bias)) return 'unknown';
  if (Math.abs(bias) < A.BIAS_NEUTRAL_CENTS) return 'balanced';
  return bias > 0 ? 'sharp' : 'flat';
}

export function computeDiagnostics(results, cfg = CONFIG) {
  const A = cfg.ANALYSIS, SC = cfg.SCORING;
  const pool = (list) => list.reduce((acc, s) => {
    acc.n += s.n; acc.sum += s.sum; acc.sumAbs += s.sumAbs || 0; return acc;
  }, { n: 0, sum: 0, sumAbs: 0 });

  // 1) Puan
  const credits = results.map((r) => {
    const total = r.noteResults.length;
    const ok = r.noteResults.filter((n) => n.verified).length;
    const base = SC.PARTIAL_CREDIT ? ok / total : (ok === total ? 1 : 0);
    return Math.max(0, base - (SC.REPLAY_PENALTY || 0) * r.replays);
  });
  let wSum = 0, sSum = 0;
  results.forEach((r, i) => { const w = Math.max(0, SC.TYPE_WEIGHTS?.[r.kind] ?? 1); wSum += w; sSum += w * credits[i]; });
  const score = wSum > 0 ? Math.round((1000 * sSum) / wSum) / 10 : 0;

  // 2) Soru tipine göre (ve üç seste duruma göre: temel / 1. çevrim / 2. çevrim)
  const groupStats = (idx) => {
    const rs = idx.map((i) => results[i]);
    const notes = rs.flatMap((r) => r.noteResults);
    const verified = notes.filter((n) => n.verified);
    const accuracy = notes.length ? verified.length / notes.length : 0;
    const meanTimeMs = verified.length ? verified.reduce((s, n) => s + n.timeMs, 0) / verified.length : null;
    const replaysPerQuestion = rs.reduce((s, r) => s + r.replays, 0) / rs.length;
    const near = pool(notes.map((n) => n.near));
    const biasCents = near.n >= A.MIN_FRAMES ? near.sum / near.n : null;
    const meanAbsCents = near.n >= A.MIN_FRAMES ? near.sumAbs / near.n : null;
    const components = {
      failure: 1 - accuracy,
      time: meanTimeMs == null ? 1 : clamp(meanTimeMs / A.TIME_REF_MS, 0, 1),
      replays: clamp(replaysPerQuestion / A.REPLAY_REF, 0, 1),
      deviation: meanAbsCents == null ? 1 : clamp(meanAbsCents / A.DEVIATION_REF_CENTS, 0, 1),
    };
    let wt = 0, acc = 0;
    for (const [k, v] of Object.entries(components)) { const w = Math.max(0, A.DIFFICULTY_WEIGHTS?.[k] ?? 0); wt += w; acc += w * v; }
    return {
      questions: rs.length, notes: notes.length, verified: verified.length,
      accuracy, meanTimeMs, replaysPerQuestion, biasCents, meanAbsCents, frames: near.n,
      difficulty: wt > 0 ? acc / wt : 0, components,
      score: Math.round((1000 * idx.reduce((s, i) => s + credits[i], 0)) / idx.length) / 10,
    };
  };
  const byType = {};
  for (const kind of KINDS) {
    const idx = results.map((r, i) => (r.kind === kind ? i : -1)).filter((i) => i >= 0);
    if (idx.length) byType[kind] = { kind, ...groupStats(idx) };
  }
  const byInversion = {};
  for (const v of INVERSIONS) {
    const idx = results.map((r, i) => (r.kind === 'triple' && (r.inversion ?? 0) === v.id ? i : -1)).filter((i) => i >= 0);
    if (idx.length) byInversion[v.id] = { inversion: v.id, label: INVERSION_LABEL(v.id), ...groupStats(idx) };
  }
  const invRanked = Object.values(byInversion).sort((a, b) => b.difficulty - a.difficulty);

  // 3) Genel eğilim ve ses konumuna göre (kök / 3. ses / 5. ses / üst ses)
  const allNear = pool(results.flatMap((r) => r.noteResults.map((n) => n.near)));
  const overallBias = allNear.n >= A.MIN_FRAMES ? allNear.sum / allNear.n : null;
  const roleMap = {};
  results.forEach((r) => r.noteResults.forEach((n, i) => {
    const role = r.notes[i]?.role ?? '?';
    (roleMap[role] ||= []).push(n.near);
  }));
  const byRole = {};
  for (const [role, list] of Object.entries(roleMap)) {
    const p = pool(list);
    byRole[role] = { frames: p.n, biasCents: p.n >= A.MIN_FRAMES ? p.sum / p.n : null };
  }

  // 4) En çok zorlanılan tip
  const ranked = Object.values(byType).sort((a, b) => b.difficulty - a.difficulty);
  const allNotes = results.flatMap((r) => r.noteResults);
  const diag = {
    score, byType, byRole, byInversion,
    hardestInversion: invRanked.length > 1 ? invRanked[0].inversion : null,
    overall: {
      biasCents: overallBias, tendency: tendencyOf(overallBias, A), frames: allNear.n,
      meanAbsCents: allNear.n >= A.MIN_FRAMES ? allNear.sumAbs / allNear.n : null,
    },
    hardest: ranked.length ? ranked[0].kind : null,
    ranked: ranked.map((t) => t.kind),
    totals: {
      questions: results.length,
      full: results.filter((r) => r.status === 'done').length,
      partial: results.filter((r) => r.status === 'partial').length,
      failed: results.filter((r) => r.status === 'skipped' || r.status === 'timeout').length,
      notes: allNotes.length,
      verified: allNotes.filter((n) => n.verified).length,
    },
  };
  diag.messages = buildAdvice(diag, cfg);
  return diag;
}

/** Teşhis ekranındaki yorum cümleleri */
export function buildAdvice(d, cfg = CONFIG) {
  const A = cfg.ANALYSIS, out = [], t = d.totals;
  const typeCount = Object.keys(d.byType).length;
  out.push(`Tam doğrulanan soru: ${t.full} / ${t.questions}${t.partial ? ` · kısmi: ${t.partial}` : ''}${t.failed ? ` · geçilen: ${t.failed}` : ''}. Doğrulanan ses: ${t.verified} / ${t.notes}.`);

  const h = d.hardest ? d.byType[d.hardest] : null;
  if (h && typeCount > 1 && h.difficulty >= A.NOTABLE_DIFFICULTY) {
    out.push(`En çok zorlandığınız tip: ${KIND_LABEL[h.kind]} (${KIND_DETAIL[h.kind]}). Seslerin %${NF0.format(h.accuracy * 100)} kadarı doğrulandı${h.meanTimeMs != null ? `; doğrulanan ses başına ortalama ${fmtSeconds(h.meanTimeMs)} sn sürdü` : ''}.`);
  } else if (h && typeCount > 1) {
    out.push('Soru tipleri arasında belirgin bir zorlanma farkı yok.');
  }

  const o = d.overall;
  if (o.tendency === 'sharp') {
    out.push(`Genel eğilim tiz: hedefe yakın söylediğiniz anlarda ortalama ${fmtSigned(o.biasCents, 1)} sent yukarıdasınız. Tizleşme sık sık fazla nefes basıncı ya da gerginlikle ilişkilidir; sesi daha rahat, bastırmadan verin.`);
  } else if (o.tendency === 'flat') {
    out.push(`Genel eğilim pes: hedefe yakın söylediğiniz anlarda ortalama ${fmtSigned(o.biasCents, 1)} sent aşağıdasınız. Pes kalma sık sık sesin sonuna doğru düşen nefes desteğiyle ilişkilidir; desteği tutma süresi boyunca koruyun.`);
  } else if (o.tendency === 'balanced') {
    out.push(`Belirgin bir tiz/pes eğilimi yok: ortalama sapma ${fmtSigned(o.biasCents, 1)} sent (±${A.BIAS_NEUTRAL_CENTS} sent içinde).`);
  } else {
    out.push('Tiz/pes eğilimini yorumlamak için yeterli ses verisi toplanamadı.');
  }

  for (const kind of KINDS) {                                   // tipe göre ters / belirgin eğilim
    const bt = d.byType[kind];
    if (!bt || bt.biasCents == null) continue;
    const tk = tendencyOf(bt.biasCents, A);
    if (typeCount > 1 && tk !== 'balanced' && tk !== o.tendency && Math.abs(bt.biasCents) >= A.BIAS_NEUTRAL_CENTS * 1.5) {
      out.push(`${KIND_LABEL[kind]} sorularında eğilim farklı: ${fmtSigned(bt.biasCents, 1)} sent (${TENDENCY_LABEL[tk].toLocaleLowerCase('tr')}).`);
    }
  }

  // Ses konumu (kök / 3'lü / 5'li / üst ses) genel ortalamadan belirgin ayrışıyorsa söyle
  const roles = Object.entries(d.byRole)
    .filter(([, r]) => r.biasCents != null && o.biasCents != null
      && Math.abs(r.biasCents) >= A.BIAS_NEUTRAL_CENTS && Math.abs(r.biasCents - o.biasCents) >= A.BIAS_NEUTRAL_CENTS)
    .sort((a, b) => Math.abs(b[1].biasCents - o.biasCents) - Math.abs(a[1].biasCents - o.biasCents));
  if (roles.length && Object.keys(d.byRole).length > 1) {
    const [role, r] = roles[0];
    out.push(`"${role}" konumundaki sesler genel ortalamadan ayrışıyor: ortalama ${fmtSigned(r.biasCents, 1)} sent (${r.biasCents > 0 ? 'tiz' : 'pes'}).`);
  }

  // Üç seste durum (temel / çevrim) belirgin biçimde zorladıysa söyle
  const hi = d.hardestInversion != null ? d.byInversion?.[d.hardestInversion] : null;
  const invGroups = Object.values(d.byInversion || {});
  if (hi && invGroups.length > 1 && hi.difficulty >= A.NOTABLE_DIFFICULTY && hi.difficulty - Math.min(...invGroups.map((g) => g.difficulty)) >= 0.1) {
    out.push(`Üç ses sorularında en çok ${hi.label.toLocaleLowerCase('tr')} zorladı: seslerin %${NF0.format(hi.accuracy * 100)} kadarı doğrulandı.`);
  }

  const rep = KINDS.map((k) => d.byType[k]).filter((bt) => bt && bt.replaysPerQuestion >= 1)
    .sort((a, b) => b.replaysPerQuestion - a.replaysPerQuestion)[0];
  if (rep) out.push(`${KIND_LABEL[rep.kind]} sorularında soru başına ortalama ${NF1.format(rep.replaysPerQuestion)} kez tekrar dinlediniz; sesleri tek dinleyişte belleğe almayı hedefleyin.`);
  return out;
}


// ───────────────────────────────────────────────────────────────────────
// GEÇMİŞ KAYDI (localStorage'a yazılan özet) ve yapılandırma doğrulama
// ───────────────────────────────────────────────────────────────────────
export const round1 = (v) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10) / 10);
export const round3 = (v) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 1000) / 1000);

// ── Yeni tema: "Önceki testlerim" paneli (tarihe göre kısa satırlar) ve "En iyin" ──
const DATE_LONG = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
const DATE_SHORT = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long' });
const fmtScore = (s) => (Number.isFinite(s) ? String(Math.round(s * 10) / 10).replace('.', ',') : '—');
/** "6 Aralık 2026 · Sınav · 78/100" (özel sınavda adı, alıştırmada "Alıştırma · 7 soru") */
export function historyLine(h) {
  const what = h.mode === 'drill' ? `Alıştırma · ${h.answered ?? 0} soru` : h.mode === 'ezgi' ? `Ezgi · ${h.answered ?? 0} ezgi` : h.mode === 'ritim' ? `Ritim · ${h.answered ?? 0} ritim` : h.name ? h.name : 'Sınav';
  return `${DATE_LONG.format(new Date(h.at))} · ${what} · ${fmtScore(h.score)}/100`;
}
/** En iyi sınav sonucu (alıştırmalar sayılmaz; eşitlikte en yenisi): { score, at, text: "En iyin: 92 · 3 Aralık" } ya da null */
export function bestExam(list, label = 'En iyin') {
  let best = null;
  for (const h of list || []) {
    if (h.mode === 'drill' || h.mode === 'ezgi' || h.mode === 'ritim' || !Number.isFinite(h.score)) continue;
    if (!best || h.score > best.score || (h.score === best.score && h.at > best.at)) best = h;
  }
  return best && { score: best.score, at: best.at, text: `${label}: ${fmtScore(best.score)} · ${DATE_SHORT.format(new Date(best.at))}` };
}

export function makeHistoryEntry(session, diag, cfg = CONFIG) {
  return {
    v: 1,
    id: `${session.startedAt}-${session.seed}`,
    at: session.startedAt,
    durationMs: Math.max(0, (session.finishedAt ?? session.startedAt) - session.startedAt),
    seed: session.seed,
    name: session.name ?? null,                     // özel sınavın adı (eski kayıtlarda yok)
    mode: session.drill ? 'drill' : 'exam',         // "Alıştırma" etiketi ve geçmiş süzgeci (eski kayıtlar: sınav)
    score: diag.score,
    complete: !session.aborted || (!!session.drill && !session.drill.count),   // "durdurana kadar" alıştırması durdurulunca tamamdır
    answered: diag.totals.questions,
    total: session.drill && !session.drill.count ? diag.totals.questions : session.questions.length,
    tendency: diag.overall.tendency,
    biasCents: round1(diag.overall.biasCents),
    hardest: diag.hardest,
    byType: Object.fromEntries(Object.entries(diag.byType).map(([k, t]) => [k, {
      accuracy: round3(t.accuracy), meanTimeMs: t.meanTimeMs == null ? null : Math.round(t.meanTimeMs),
      biasCents: round1(t.biasCents), difficulty: round3(t.difficulty), score: t.score,
    }])),
    byInversion: Object.fromEntries(Object.entries(diag.byInversion || {}).map(([k, t]) => [k, { accuracy: round3(t.accuracy), difficulty: round3(t.difficulty) }])),
    settings: {
      tol: cfg.TOLERANCE_CENTS, sustainMs: cfg.SUSTAIN_TIME_MS, counts: { ...cfg.QUESTION_COUNTS },
      algo: cfg.PITCH.ALGORITHM, a4: cfg.A4_HZ,
    },
  };
}
export function normalizeHistory(raw, max = CONFIG.HISTORY.MAX_ENTRIES) {
  if (!Array.isArray(raw)) return [];
  return raw.filter((e) => isPlainObject(e) && Number.isFinite(e.score) && Number.isFinite(e.at)).slice(-max);
}

/** Piyano örnek haritası: register ±3 yarım ses içindeki her SAMPLE_EVERY'inci nota (C, D♯, F♯, A) */
export function pianoSampleMap(reg, every = 3, pattern = '{name}.mp3') {
  const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const lo = Math.max(21, reg.minMidi - 3), hi = Math.min(108, reg.maxMidi + 3);
  const urls = {};
  for (let m = lo; m <= hi; m++) {
    if (m % every !== 0) continue;
    const name = NAMES[m % 12] + (Math.floor(m / 12) - 1);
    urls[name] = pattern.replace('{name}', name.replace('#', 's'));
  }
  return urls;
}

/** TEXTS ağacının yaprakları: [['btnStart', '▶ Teste Başla'], ['COACH.low.a', '…'], …] */
export function textLeaves(obj, prefix = '') {
  const out = [];
  for (const [k, v] of Object.entries(obj || {})) {
    const p = prefix ? `${prefix}.${k}` : k;
    if (isPlainObject(v)) out.push(...textLeaves(v, p)); else out.push([p, v]);
  }
  return out;
}
/** Ad en fazla 80 karakter; yönlendirme cümleleri (COACH.*) en fazla 160 */
export const textMaxLen = (path) => (path.startsWith('COACH.') || path.endsWith('Note') ? 160 : 80);   // açıklama cümleleri (…Note) daha uzun olabilir

// ───────────────────────────────────────────────────────────────────────
// EZGİ (MELODİ) TEKRARI — üretici (istek-4 B1). Notalar dizi derecesiyle (0 = tonik) kurulur, sonra tona yazılır.
// ───────────────────────────────────────────────────────────────────────
export const MELODY_LEVELS = ['baslangic', 'orta', 'ileri'];
export const MELODY_LEVEL_LABEL = { baslangic: 'Başlangıç', orta: 'Orta', ileri: 'İleri' };
export const MELODY_MODES = ['major', 'minor', 'harmonic'];
export const MELODY_MODE_LABEL = { major: 'majör', minor: 'doğal minör', harmonic: 'armonik minör' };
export const SCALE_PATTERNS = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], harmonic: [0, 2, 3, 5, 7, 8, 11] };
/** Seviye kuralları: nota sayısı, en büyük sıçrama (derece: 3'lü = 2, 5'li = 4, oktav = 7), ölçüler, ritim kalıpları (dörtlük = 1) */
export const MELODY_RULES = {
  baslangic: { notes: [4, 5], maxLeap: 2, meters: ['4/4'], modes: ['major', 'minor'] },
  orta:      { notes: [6, 7], maxLeap: 4, meters: ['4/4', '3/4'], modes: ['major', 'minor', 'harmonic'] },
  ileri:     { notes: [8, 10], maxLeap: 7, meters: ['4/4', '3/4', '6/8'], modes: ['major', 'minor', 'harmonic'] },
};
export const METERS = { '4/4': { len: 4, beat: 1 }, '3/4': { len: 3, beat: 1 }, '6/8': { len: 3, beat: 1.5 } };
// Ölçü kalıpları (dörtlük = 1). end: son ölçü olabilir (son nota uzun). lv: en az bu seviyede
const RP = (lv, durs, end = false) => ({ lv, durs, end });
export const RHYTHM_PATTERNS = {
  '4/4': [
    RP(0, [1, 1, 1, 1]), RP(0, [2, 1, 1]), RP(0, [1, 1, 2], true), RP(0, [1, 2, 1]), RP(0, [2, 2], true),
    RP(1, [0.5, 0.5, 1, 1, 1]), RP(1, [1, 0.5, 0.5, 2], true), RP(1, [1, 1, 0.5, 0.5, 1]), RP(1, [0.5, 0.5, 0.5, 0.5, 2], true),
    RP(2, [1.5, 0.5, 1, 1]), RP(2, [1.5, 0.5, 2], true), RP(2, [1, 1.5, 0.5, 1]),
  ],
  '3/4': [
    RP(1, [1, 1, 1]), RP(1, [2, 1]), RP(1, [1, 2], true), RP(1, [0.5, 0.5, 1, 1]), RP(1, [0.5, 0.5, 2], true),
    RP(2, [1.5, 0.5, 1]),
  ],
  '6/8': [
    RP(2, [1.5, 1.5], true), RP(2, [1, 0.5, 1.5], true), RP(2, [0.5, 0.5, 0.5, 1.5], true), RP(2, [1, 0.5, 1, 0.5]),
    RP(2, [0.5, 0.5, 0.5, 1, 0.5]),
  ],
};
// Tonlar: anahtar değiştiricisi en fazla 4 olanlar (armonik minörde yükseltilmiş 7. de tek değiştirici kalır)
export const MELODY_KEYS = {
  major: [[0, 0], [4, 0], [1, 0], [5, 0], [2, 0], [3, 0], [6, -1], [2, -1], [5, -1]],          // C G D A E F B♭ E♭ A♭
  minor: [[5, 0], [2, 0], [6, 0], [3, 1], [0, 1], [1, 0], [4, 0], [0, 0], [3, 0]],             // A E B F♯ C♯ D G C F
};
MELODY_KEYS.harmonic = MELODY_KEYS.minor;

/** Tona göre bir dizi derecesinin notası (harf adımı + yarım ses; D♭ majörde D♭–E♭–F …) */
export function scaleNote(tonic, tonicOctave, degree, mode, a4 = CONFIG.A4_HZ) {
  const pat = SCALE_PATTERNS[mode];
  const oct = Math.floor(degree / 7), d = ((degree % 7) + 7) % 7;
  const tonicMidi = 12 * (tonicOctave + 1) + NATURAL_PC[tonic.letter] + tonic.acc;
  const midi = tonicMidi + 12 * oct + pat[d];
  const absStep = tonic.letter + degree;
  const letter = ((absStep % 7) + 7) % 7;
  const octave = tonicOctave + Math.floor(absStep / 7);
  const acc = midi - (12 * (octave + 1) + NATURAL_PC[letter]);
  return { degree, midi, letter, acc, octave, name: spell(letter, acc), solfege: solfege(letter, acc), fullName: spell(letter, acc) + octave, freq: midiToFreq(midi, a4) };
}

/** Ritim: ölçüleri tam dolduran kalıplarla tam n nota; son ölçü "end" kalıbı (son nota uzun) */
export function pickRhythm(n, meter, levelIdx, rng) {
  const pats = RHYTHM_PATTERNS[meter].filter((p) => p.lv <= levelIdx);
  const ends = pats.filter((p) => p.end);
  for (let attempt = 0; attempt < 400; attempt++) {
    const measures = [];
    let left = n;
    while (left > 0) {
      const fitsEnd = ends.filter((p) => p.durs.length === left);
      if (fitsEnd.length && (rng() < 0.55 || !pats.some((p) => p.durs.length < left))) { measures.push(fitsEnd[Math.floor(rng() * fitsEnd.length)].durs); left = 0; break; }
      const mid = pats.filter((p) => p.durs.length < left);
      if (!mid.length) break;
      const p = mid[Math.floor(rng() * mid.length)];
      measures.push(p.durs);
      left -= p.durs.length;
    }
    if (left === 0 && measures.length <= 4) return measures;
  }
  return null;
}

/**
 * Tohumlu ezgi üreticisi. opts: { level, mode, tonic {letter, acc}, register {minMidi, maxMidi}, seed, cfg }.
 * Kurallar: tonik ya da dominantla başlar, tonikle biter; aralıkların en az MIN_STEP_RATIO'su adım; sıçrama seviyeye göre sınırlı;
 * 4'lü ve üstü sıçramadan sonra ters yönde adım; aynı nota 3 kez üst üste gelmez; register'a sığar.
 * @returns {{ level, mode, meter, beat, measureLen, tempo, tonic, tonicOctave, notes, measures, totalQ, title } | null}
 */
export function generateMelody(opts = {}) {
  const cfg = opts.cfg || CONFIG, M = cfg.MELODY;
  const rng = typeof opts.rng === 'function' ? opts.rng : mulberry32((opts.seed ?? 1) >>> 0);
  const level = MELODY_LEVELS.includes(opts.level) ? opts.level : M.LEVEL;
  const levelIdx = MELODY_LEVELS.indexOf(level), R = MELODY_RULES[level];
  const allowed = (opts.modes || M.MODES).filter((m) => R.modes.includes(m));
  const modes = allowed.length ? allowed : ['major'];
  const register = opts.register || cfg.REGISTER;
  for (let attempt = 0; attempt < 60; attempt++) {
    const mode = opts.mode && R.modes.includes(opts.mode) ? opts.mode : modes[Math.floor(rng() * modes.length)];
    const n = R.notes[0] + Math.floor(rng() * (R.notes[1] - R.notes[0] + 1));
    const meter = R.meters[Math.floor(rng() * R.meters.length)];
    const rhythm = pickRhythm(n, meter, levelIdx, rng);
    if (!rhythm) continue;
    const degrees = melodyDegrees(n, R.maxLeap, M.MIN_STEP_RATIO, rng);
    if (!degrees) continue;
    // Ton ve oktav: register'a sığan adaylardan
    const keys = opts.tonic ? [[opts.tonic.letter, opts.tonic.acc]] : MELODY_KEYS[mode];
    const order = shuffle([...keys], rng);
    let placed = null;
    for (const [letter, acc] of order) {
      const tonic = { letter, acc };
      const octs = [];
      for (let o = 1; o <= 6; o++) {
        const ns = degrees.map((d) => scaleNote(tonic, o, d, mode, cfg.A4_HZ));
        if (ns.every((x) => x.midi >= register.minMidi && x.midi <= register.maxMidi && Math.abs(x.acc) <= 1)) octs.push({ o, ns });
      }
      if (octs.length) { const pick = octs[Math.floor(rng() * octs.length)]; placed = { tonic, tonicOctave: pick.o, ns: pick.ns }; break; }
    }
    if (!placed) continue;
    const { len, beat } = METERS[meter];
    let t = 0, i = 0;
    const notes = [];
    rhythm.forEach((durs, m) => durs.forEach((dur) => { notes.push({ ...placed.ns[i], index: i, measure: m, start: t, dur }); t += dur; i++; }));
    const tempo = Math.round(M.TEMPO_MIN + rng() * (M.TEMPO_MAX - M.TEMPO_MIN));
    const tonicName = spell(placed.tonic.letter, placed.tonic.acc);
    return {
      level, mode, meter, beat, measureLen: len, tempo, tonic: { ...placed.tonic, name: tonicName },
      tonicOctave: placed.tonicOctave, notes, measures: rhythm.length, totalQ: t,
      title: `${tonicName} ${MELODY_MODE_LABEL[mode]} · ${meter} · ${notes.length} nota`,
    };
  }
  return null;
}

/** Derece dizisi (0 = tonik): kurallara uyan rastgele yürüyüş; uymazsa null */
export function melodyDegrees(n, maxLeap, minStepRatio, rng) {
  for (let attempt = 0; attempt < 300; attempt++) {
    const start = [0, 0, 4, -3][Math.floor(rng() * 4)];          // tonik ya da dominant (üstte / altta)
    const ds = [start];
    let ok = true;
    for (let i = 1; i < n && ok; i++) {
      const prev = ds[i - 1], last = i === n - 1;
      const before = i >= 2 ? prev - ds[i - 2] : 0;
      let cands = [];
      for (let iv = -maxLeap; iv <= maxLeap; iv++) {
        const d = prev + iv;
        if (d < -5 || d > 11) continue;                             // makul ambitus (≈ bir buçuk oktav)
        if (Math.abs(before) >= 3 && !(Math.abs(iv) === 1 && Math.sign(iv) === -Math.sign(before))) continue;   // sıçramadan sonra ters adım
        if (iv === 0 && i >= 2 && ds[i - 2] === prev) continue;   // aynı nota 3 kez üst üste değil
        if (last && ((d % 7) + 7) % 7 !== 0) continue;             // tonikle bitir
        const w = iv === 0 ? 0.25 : Math.abs(iv) === 1 ? 4 : Math.abs(iv) === 2 ? 1.2 : 0.5;
        cands.push([d, w]);
      }
      if (!cands.length) { ok = false; break; }
      ds.push(weightedPick(cands, (c) => c[1], rng)[0]);
    }
    if (!ok) continue;
    const steps = ds.slice(1).filter((d, i) => Math.abs(d - ds[i]) === 1).length;
    if (steps / (n - 1) < minStepRatio) continue;
    return ds;
  }
  return null;
}

/** Çalım planı (sn): tonik akoru → sessizlik → melodi × PLAY_COUNT (aralarında BETWEEN_S). count verilirse o kadar (Tekrar çal: 1, akorsuz) */
export function melodyPlaybackPlan(mel, M, { count = M.PLAY_COUNT, chord = true, speed = 1 } = {}) {
  const secPerQ = 60 / mel.tempo / mel.beat / (speed > 0 ? speed : 1);   // tempo vuruş başına; 6/8'de vuruş noktalı dörtlük; speed: "Yavaşlat" (v2)
  const events = [];
  let t = 0;
  if (chord) { events.push({ kind: 'chord', start: 0, dur: M.CHORD_S }); t = M.CHORD_S + M.CHORD_GAP_S; }
  const melSec = mel.totalQ * secPerQ;
  for (let k = 0; k < count; k++) {
    for (const n of mel.notes) events.push({ kind: 'note', index: n.index, start: t + n.start * secPerQ, dur: n.dur * secPerQ * M.LEGATO });
    t += melSec + (k < count - 1 ? M.BETWEEN_S : 0);
  }
  return { events, total: t, secPerQ, melSec };
}
/** Tonik akoru notaları (majör / minör üçlüsü), tonik oktavında; register üstüne taşarsa bir oktav aşağı */
export function tonicChord(mel, cfg = CONFIG) {
  const type = TYPE_BY_ID[mel.mode === 'major' ? 'major' : 'minor'];
  let notes = buildNotes(mel.tonic, mel.tonicOctave, type, cfg.A4_HZ);
  if (notes[2].midi > cfg.REGISTER.maxMidi + 5) notes = buildNotes(mel.tonic, mel.tonicOctave - 1, type, cfg.A4_HZ);
  return notes;
}

// ───────────────────────────────────────────────────────────────────────
// EZGİ v2 — müzikal üretici (istek-5 Aşama 1). Önce iskelet (ölçü + ritim + gizli akor yürüyüşü), sonra perdeler:
// güçlü vuruşlarda akor sesi, zayıf vuruşlarda geçiş/işleme sesi (adımla girip adımla çözülür), motif tekrarı/sekansı, kadans.
// Ayarlar CONFIG.MELODY.V2 (seviyeler, akor yürüyüşleri, ritim kalıpları). Ezgi nesnesi v1'le aynı biçimde (+ rests, chords, engine).
// ───────────────────────────────────────────────────────────────────────
/** Güçlü vuruşlar (ölçü içi konum, dörtlük): ölçü başı; 4/4'te 3. vuruş; 6/8'de 2. noktalı dörtlük */
export const V2_STRONG = { '4/4': [0, 2], '3/4': [0], '6/8': [0, 1.5] };
/** Ölçü içinde ikinci akorun başladığı yer (ölçü başına iki akor olduğunda) */
export const V2_SPLIT = { '4/4': 2, '3/4': 2, '6/8': 1.5 };
const ROMAN_ROOT = { I: 0, i: 0, ii: 1, iii: 2, III: 2, IV: 3, iv: 3, V: 4, v: 4, VI: 5, vi: 5, vii: 6, VII: 6 };
const mod7 = (d) => ((d % 7) + 7) % 7;
const near = (a, b) => Math.abs(a - b) < 1e-6;
/** Derecenin toniğe göre yarım ses uzaklığı (oktav dahil) */
export const degreeSemis = (d, mode) => 12 * Math.floor(d / 7) + SCALE_PATTERNS[mode][mod7(d)];
/** Akorun dizi dereceleri (0 = tonik). Doğal minörde V'in 3'lüsü (yeden) kullanılmaz: ezgi doğal kalır */
export function v2ChordTones(sym, mode) {
  const r = ROMAN_ROOT[sym] ?? 0;
  const t = [r, mod7(r + 2), mod7(r + 4)];
  return mode === 'minor' && r === 4 ? t.filter((x) => x !== 6) : t;
}
/** Yeden sesi var mı (majör ve armonik minörde 7. derece) */
const hasLeading = (mode) => mode !== 'minor';
/** Aralık izinli mi: 2'li küçük/büyük, 3'lü, tam 4'lü, tam 5'li, 6'lı; artmış/eksilmiş yok (armonik minörün artık 2'lisi yalnız ileri seviyede) */
const OK_SEMIS = { 0: [0], 1: [1, 2], 2: [3, 4], 3: [5], 4: [7], 5: [8, 9] };
export function v2IntervalOk(a, b, mode, levelIdx) {
  const steps = Math.abs(b - a), semis = Math.abs(degreeSemis(b, mode) - degreeSemis(a, mode));
  if (steps === 1 && semis === 3) return levelIdx >= 2 && mode === 'harmonic';
  return (OK_SEMIS[steps] || []).includes(semis);
}
/** Ritim kalıbı yazısını çözer: "1 .5 r.5 1_" → [{dur, rest, tie}]; ölçüyü tam doldurmuyorsa ya da biçim bozuksa null */
export function parseRhythm(str, meterLen) {
  if (typeof str !== 'string' || !str.trim()) return null;
  const toks = str.trim().split(/\s+/).map((t) => {
    const m = /^(r)?(\d*\.?\d+)(_)?$/.exec(t);
    return m ? { dur: +m[2], rest: !!m[1], tie: !!m[3] } : null;
  });
  if (toks.some((t) => !t || !(t.dur > 0) || (t.rest && t.tie))) return null;
  if (toks[0].rest || toks.filter((t) => t.rest).length > 1) return null;   // ölçü susla başlamaz; en fazla bir sus
  for (let i = 0; i < toks.length - 1; i++) if (toks[i].tie && toks[i + 1].rest) return null;
  const sum = toks.reduce((s, t) => s + t.dur, 0);
  if (meterLen != null && !near(sum, meterLen)) return null;
  return toks;
}
/** Kalıbın nota sayısı (bağlı notalar tek, suslar sayılmaz; ölçü sonundaki bağ bir sonraki ölçüde düşülür) */
const rhythmCount = (toks) => toks.filter((t) => !t.rest).length - toks.slice(0, -1).filter((t) => t.tie).length;
/** Son ölçüye uygun mu: son nota güçlü vuruşta başlar, uzundur (6/8'de ≥ noktalı dörtlük, diğerlerinde ≥ ikilik), bağsız */
function rhythmEnds(toks, meter) {
  const last = toks.at(-1);
  if (last.rest || last.tie) return false;
  const onset = toks.slice(0, -1).reduce((s, t) => s + t.dur, 0);
  return V2_STRONG[meter].some((p) => near(p, onset)) && last.dur >= (meter === '6/8' ? 1.5 : 2);
}
/**
 * Ritim iskeleti: ölçü başına kalıp; toplam nota sayısı [lo, hi] aralığında. copy[k] = j → k. ölçü j. ölçünün ritmini alır (motif).
 * Ölçü sonu bağı yalnız sonraki ölçü son ölçü değilse ve noBarTie'de yoksa. Aralığa uyan bulunamazsa en yakını (sonsuz döngü yok).
 */
/** MIX için uygun üst seviye kalıbı (istek-7): sus, bağ, onaltılık ve senkop yok; sekizlik çifti ya da noktalı dörtlük + sekizlik var */
function mixPatternOk(toks) {
  if (toks.some((t) => t.rest || t.tie || ![0.5, 1, 1.5, 2, 3, 4].some((d) => near(d, t.dur)))) return false;
  let x = 0;
  for (const t of toks) { if (t.dur >= 1 && !near(x, Math.round(x))) return false; x += t.dur; }   // vuruş arasında başlayan uzun nota (senkop) yok
  return toks.some((t) => near(t.dur, 0.5));
}
export function pickRhythmV2({ meter, levelIdx, measures, notes: [lo, hi], copy = [], noBarTie = [], rng, cfg = CONFIG, maxRepeat = 0, weight = null, mix = null }) {
  const len = METERS[meter].len;
  const base = (cfg.MELODY.V2.RHYTHMS[meter] || []).filter((p) => (p.LV ?? 0) <= levelIdx).map((p) => parseRhythm(p.R, len)).filter(Boolean);
  // mix (istek-7): üst seviyeden (≤ mix.LV) uygun kalıplar da; ezgide/ritimde bu kalıplardan mix.MIN–MAX ölçü
  const mixPool = mix ? (cfg.MELODY.V2.RHYTHMS[meter] || []).filter((p) => (p.LV ?? 0) > levelIdx && (p.LV ?? 0) <= mix.LV).map((p) => parseRhythm(p.R, len)).filter((t) => t && mixPatternOk(t)) : [];
  const all = [...base, ...mixPool];
  // Ritim tekrarı (istek-6): aynı kalıp üst üste en fazla maxRepeat kez; weight(toks) seçim ağırlığı (zorlanılan kalıplar daha sık)
  const pick = (pool) => {
    if (!weight) return pool[Math.floor(rng() * pool.length)];
    const w = pool.map(weight), tot = w.reduce((s, v) => s + v, 0);
    let x = rng() * tot;
    for (let k = 0; k < pool.length; k++) { x -= w[k]; if (x < 0) return pool[k]; }
    return pool.at(-1);
  };
  if (!all.length) return null;
  const ends = all.filter((t) => rhythmEnds(t, meter));
  let best = null;
  for (let attempt = 0; attempt < 300; attempt++) {
    const ms = [];
    for (let k = 0; k < measures; k++) {
      const last = k === measures - 1;
      if (!last && copy[k] != null && ms[copy[k]]) { ms.push(ms[copy[k]]); continue; }
      const barTieOk = !last && k + 1 < measures - 1 && !noBarTie.includes(k);
      let pool = (last ? ends : all).filter((t) => barTieOk || !t.at(-1).tie);
      if (maxRepeat > 0 && ms.length >= maxRepeat && ms.slice(-maxRepeat).every((t) => t === ms.at(-1))) pool = pool.filter((t) => t !== ms.at(-1));
      if (!pool.length) break;
      ms.push(pick(pool));
    }
    if (ms.length !== measures) continue;
    // Kopyalanan ölçünün sonundaki bağ, ardından son ölçü geliyorsa geçersiz
    if (ms.some((t, k) => t.at(-1).tie && !(k + 1 < measures - 1 && !noBarTie.includes(k)))) continue;
    const count = ms.reduce((s, t) => s + t.filter((x) => !x.rest).length, 0) - ms.reduce((s, t) => s + t.filter((x, i) => x.tie).length, 0);
    const nMix = mixPool.length ? ms.filter((t) => mixPool.includes(t)).length : 0;
    const mixOff = mix && mixPool.length ? (nMix < mix.MIN ? mix.MIN - nMix : nMix > mix.MAX ? nMix - mix.MAX : 0) : 0;
    const dist = (count < lo ? lo - count : count > hi ? count - hi : 0) + 10 * mixOff;
    if (!best || dist < best.dist) best = { ms, dist, count };
    if (!dist) break;
  }
  return best;
}
/** Akorları ölçülere yayar: ilk akor gerekirse uzatılır, fazlası ölçü ikiye bölünerek sığdırılır. Son akor son ölçünün son yarısında */
function realizeChords(seq, k, rng) {
  if (seq.length > 2 * k || k < 1) return null;
  const p = [...seq];
  while (p.length < k) p.unshift(p[0]);
  const splits = new Set(shuffle([...Array(k).keys()], rng).slice(0, p.length - k));
  const out = [];
  let j = 0;
  for (let m = 0; m < k; m++) {
    if (splits.has(m)) { out.push(p[j] === p[j + 1] ? [p[j]] : [p[j], p[j + 1]]); j += 2; } else { out.push([p[j]]); j++; }
  }
  return out;
}
/**
 * Gizli akor yürüyüşü (ölçü başına bir ya da iki akor). Son ölçü tonik, bir önceki ölçü dominantla biter (tam kadans).
 * İleri (4 ölçü): soru (1–2. ölçü) V'te biter (yarım kadans), cevap (3–4) V–I ile.
 * @returns {{ sym, root, measure, start, end }[]} start/end dörtlük cinsinden
 */
export function harmonyPlan({ level, mode, measures, meter, rng, cfg = CONFIG }) {
  const li = MELODY_LEVELS.indexOf(level), minor = mode !== 'major';
  const progs = (cfg.MELODY.V2.PROGRESSIONS[minor ? 'minor' : 'major'] || []).filter((p) => (p.LV ?? 0) <= li && p.CHORDS.length >= 2);
  const tonic = minor ? 'i' : 'I';
  const pick = (list) => list[Math.floor(rng() * list.length)];
  let perMeasure = null;
  for (let attempt = 0; attempt < 20 && !perMeasure; attempt++) {
    const prog = pick(progs)?.CHORDS ?? [tonic, 'V', tonic];
    const prefix = prog.slice(0, -1);                      // son tonik hariç; V ile biter
    if (prefix.at(-1) !== 'V') continue;
    if (li >= 2 && measures === 4) {
      const q = realizeChords(prefix, 2, rng);
      const pre = minor ? [[tonic, 'V'], ['iv', 'V']] : [['I', 'V'], ['IV', 'V'], ['ii', 'V']];
      if (q) perMeasure = [...q, pick(pre), [tonic]];
    } else {
      const head = realizeChords(prefix, measures - 1, rng);
      if (head) perMeasure = [...head, [tonic]];
    }
  }
  if (!perMeasure) perMeasure = [...Array(Math.max(0, measures - 1))].map((_, k) => (k === measures - 2 ? ['V'] : [tonic])).concat([[tonic]]);
  const { len } = METERS[meter], split = V2_SPLIT[meter];
  const out = [];
  perMeasure.forEach((syms, m) => {
    const s = m * len;
    if (syms.length === 1) out.push({ sym: syms[0], root: ROMAN_ROOT[syms[0]], measure: m, start: s, end: s + len });
    else out.push({ sym: syms[0], root: ROMAN_ROOT[syms[0]], measure: m, start: s, end: s + split }, { sym: syms[1], root: ROMAN_ROOT[syms[1]], measure: m, start: s + split, end: s + len });
  });
  return out;
}
/** Ritim iskeletinden nota ve sus olayları (bağlı notalar birleşir; parts bağın parçaları) */
function rhythmEvents(ms, meter) {
  const len = METERS[meter].len, notes = [], rests = [];
  let tiePending = false;
  ms.forEach((toks, m) => {
    let x = m * len;
    for (const t of toks) {
      if (t.rest) rests.push({ start: x, dur: t.dur, measure: m });
      else if (tiePending) { const n = notes.at(-1); n.dur += t.dur; n.parts.push({ start: x, dur: t.dur }); }
      else notes.push({ start: x, dur: t.dur, measure: m, parts: [{ start: x, dur: t.dur }] });
      tiePending = !t.rest && t.tie;
      x += t.dur;
    }
  });
  for (const n of notes) {
    const local = n.start - n.measure * len;
    n.strong = V2_STRONG[meter].some((p) => near(p, local));
    n.local = local;
    if (n.parts.length < 2) delete n.parts;
  }
  return { notes, rests };
}
const chordAt = (chords, q) => chords.find((c) => q >= c.start - 1e-6 && q < c.end - 1e-6) ?? chords.at(-1);
/**
 * Perdeler (dizi derecesi; 0 = tonik). Sırayla, kurallara uyan adaylardan ağırlıklı seçim; çıkmaza girerse yeniden dener.
 * targets[i]: motif tekrarı/sekansı için hedef derece (varsa güçlü öncelik). arp: { from, to, dir } arpej yapılacak notalar.
 */
function pickDegreesV2(ev, chords, { mode, levelIdx, L, targets, arp, halfIdx, beatQ = 1, rng }) {
  const n = ev.length;
  const W = { 0: 0.5, 1: 4, 2: 1.6, 3: 0.6, 4: 0.35, 5: 0.2 };
  for (let attempt = 0; attempt < 200; attempt++) {
    const ds = [], kind = [];                              // kind: 'ct' akor sesi | 'nct' nota dışı | 'sev' V7'nin 7'lisi
    let lo = Infinity, hi = -Infinity, ok = true;
    for (let i = 0; i < n && ok; i++) {
      const e = ev[i], ch = chordAt(chords, e.start), tones = v2ChordTones(ch.sym, mode);
      const prev = ds[i - 1], before = i >= 2 ? prev - ds[i - 2] : 0;
      const inArp = arp && i > arp.from && i <= arp.to;
      const cands = [];
      for (let d = -5; d <= 10; d++) {
        const dm = mod7(d), ct = tones.includes(dm);
        if (Math.max(hi, d) - Math.min(lo, d) > L.AMBITUS) continue;
        if (i === 0) { if (![0, 2, 4].includes(dm) || d < -3 || d > 7) continue; cands.push([d, dm === 0 ? 2 : 1]); continue; }
        const iv = d - prev, ab = Math.abs(iv);
        if (ab > L.MAX_LEAP || !v2IntervalOk(prev, d, mode, levelIdx)) continue;
        if (iv === 0 && i >= 2 && ds[i - 2] === prev) continue;                     // aynı ses en fazla 2 kez
        if (Math.abs(before) >= 3 && !(ab === 1 && Math.sign(iv) === -Math.sign(before))) continue;   // sıçramadan sonra ters adım
        if (kind[i - 1] === 'nct' && !(ab === 1 && ct)) continue;                  // nota dışı ses adımla akor sesine çözülür
        if (kind[i - 1] === 'sev' && !(iv === -1 && ct)) continue;                  // V7'nin 7'lisi aşağı, akor sesine çözülür
        const pm = mod7(prev);
        if (hasLeading(mode) && pm === 6 && kind[i - 1] !== 'nct') {                 // yeden: toniğe çıkar ya da aynı V akorunda kalır
          const sameV = chordAt(chords, ev[i - 1].start) === ch && ch.sym === 'V';
          if (!(iv === 1 || (sameV && ct))) continue;
        }
        if (inArp && !(ct && ab === 2 && Math.sign(iv) === arp.dir)) continue;       // arpej: akor sesleri, 3'lü adımlarla tek yönde
        let k = ct ? 'ct' : null;
        if (!ct) {
          if (e.strong || ab !== 1 || i === n - 1 || e.dur > beatQ + 1e-6) continue;   // nota dışı ses: zayıf vuruşta, kısa, adımla girer
          k = ch.sym === 'V' && dm === 3 ? 'sev' : 'nct';
        }
        if (i === n - 1 && !(dm === 0 && ab === 1)) continue;                         // son nota tonik, adımla
        if (i === n - 2 && ![1, 6].includes(dm)) continue;                            // sondan bir önceki: 2 ya da 7 (2→1, 7→1)
        if (i === halfIdx && !(ch.sym === 'V' && ct)) continue;                       // ileri: soru V'te biter
        let w = (W[ab] ?? 0.1) * (ct ? 1.3 : 1);
        if (targets?.[i] != null) w *= d === targets[i] ? 14 : Math.abs(d - targets[i]) === 1 ? 2 : 0.5;
        cands.push([d, w, k]);
      }
      if (!cands.length) { ok = false; break; }
      const [d, , k] = weightedPick(cands, (c) => c[1], rng);
      ds.push(d);
      kind.push(i === 0 ? 'ct' : k);
      lo = Math.min(lo, d); hi = Math.max(hi, d);
    }
    if (ok) return { degrees: ds, kind };
  }
  return null;
}
/**
 * Ezgi v2 üreticisi. opts: { level, mode, modes, tonic {letter, acc}, register, seed | rng, cfg }. Aynı tohum = aynı ezgi.
 * @returns ezgi nesnesi (v1 biçimi + engine 'v2', rests, chords, seed, half) — kurallar hiç sağlanamazsa v1 ezgisi (geri dönüş)
 */
export function generateMelodyV2(opts = {}) {
  const cfg = opts.cfg || CONFIG, M = cfg.MELODY, V = M.V2;
  const seed = (opts.seed ?? 1) >>> 0;
  const rng = typeof opts.rng === 'function' ? opts.rng : mulberry32(seed);
  const level = MELODY_LEVELS.includes(opts.level) ? opts.level : M.LEVEL;
  const li = MELODY_LEVELS.indexOf(level), L = V.LEVELS[level];
  const allowed = (opts.modes || M.MODES).filter((m) => L.MODES.includes(m));
  const modes = allowed.length ? allowed : ['major'];
  const register = opts.register || cfg.REGISTER;
  const pick = (list) => list[Math.floor(rng() * list.length)];
  for (let attempt = 0; attempt < 40; attempt++) {
    const mode = opts.mode && L.MODES.includes(opts.mode) ? opts.mode : pick(modes);
    // opts.meter (Ezgi laboratuvarı): seviyede olmasa da istenen ölçü (kalıbı varsa); yoksa seviyenin ölçülerinden rastgele
    const rlv = L.RHYTHM_LV ?? li;                       // izinli ritim düzeyi (istek-7 Aşama 8)
    const okMeter = (m) => METERS[m] && (cfg.MELODY.V2.RHYTHMS[m] || []).some((p) => (p.LV ?? 0) <= rlv);
    const meter = opts.meter && okMeter(opts.meter) ? opts.meter : pick(L.METERS.filter(okMeter));
    if (!meter) break;
    const measures = L.MEASURES[0] + Math.floor(rng() * (L.MEASURES[1] - L.MEASURES[0] + 1));
    // Cümle: orta → 2. ölçü motifi tekrar eder/sekanslar; ileri → 3. ölçü (cevap) 1. ölçü gibi başlar
    const copy = [], noBarTie = [];
    if (li === 1 && measures >= 3) copy[1] = 0;
    if (li >= 2 && measures === 4) { copy[2] = 0; noBarTie.push(1); }
    const rh = pickRhythmV2({ meter, levelIdx: rlv, measures, notes: L.NOTES, copy, noBarTie, rng, cfg, mix: L.MIX || null });
    if (!rh || rh.dist) continue;
    const { notes: ev, rests } = rhythmEvents(rh.ms, meter);
    const chords = harmonyPlan({ level, mode, measures, meter, rng, cfg });
    const len = METERS[meter].len;
    // Motif hedefleri (dereceler sonra doldurulur; burada yalnız eşleme ve kaydırma)
    const mapFrom = new Map();
    const shiftOf = {};
    for (const [k, j] of copy.entries()) if (j != null) {
      shiftOf[k] = li === 1 && rng() < V.SEQUENCE_P ? (rng() < 0.5 ? -1 : 1) : 0;
      ev.forEach((e, i) => { if (e.measure === k) { const src = ev.findIndex((x) => x.measure === j && near(x.local, e.local)); if (src >= 0) mapFrom.set(i, src); } });
    }
    // Arpej: tonik (ileride dominant da) akorunun ≥ 3 notalık bölümünde, son ölçü dışında
    let arp = null;
    if (rng() < (L.ARPEGGIO || 0)) {
      const okSyms = li >= 2 ? ['I', 'i', 'V'] : ['I', 'i'];
      const slots = chords.filter((c) => c.measure < measures - 1 && okSyms.includes(c.sym)).map((c) => ev.map((e, i) => (e.start >= c.start - 1e-6 && e.start < c.end - 1e-6 && !mapFrom.has(i) ? i : -1)).filter((i) => i >= 0)).filter((ix) => ix.length >= 3);
      if (slots.length) { const ix = pick(slots); arp = { from: ix[0], to: ix[2], dir: rng() < 0.5 ? 1 : -1 }; }
    }
    const halfIdx = li >= 2 && measures === 4 ? ev.reduce((a, e, i) => (e.measure === 1 ? i : a), -1) : -1;
    // Dereceler: motif hedefi, ilk geçişte belirlenen kaynak dereceden hesaplanır (iki aşamalı: önce serbest, sonra hedefli)
    const beatQ = Math.min(1, METERS[meter].beat);         // nota dışı ses en fazla bir dörtlük
    let res = pickDegreesV2(ev, chords, { mode, levelIdx: li, L, targets: null, arp, halfIdx, beatQ, rng });
    if (res && mapFrom.size) {
      const targets = [];
      for (const [i, src] of mapFrom) targets[i] = res.degrees[src] + (shiftOf[ev[i].measure] || 0);
      // Kaynak ölçüyü sabit tutmak için onun derecelerini de hedef yap
      for (const src of mapFrom.values()) targets[src] = res.degrees[src];
      res = pickDegreesV2(ev, chords, { mode, levelIdx: li, L, targets, arp, halfIdx, beatQ, rng }) || res;
    }
    if (!res) continue;
    // Ton ve oktav: register içinde, ezginin ortası register'ın ortasına en yakın
    const keys = opts.tonic ? [[opts.tonic.letter, opts.tonic.acc]] : shuffle([...MELODY_KEYS[mode]], rng);
    const mid = (register.minMidi + register.maxMidi) / 2;
    let placed = null;
    for (const [letter, acc] of keys) {
      const tonic = { letter, acc };
      let bestO = null;
      for (let o = 1; o <= 6; o++) {
        const ns = res.degrees.map((d) => scaleNote(tonic, o, d, mode, cfg.A4_HZ));
        if (!ns.every((x) => x.midi >= register.minMidi && x.midi <= register.maxMidi && Math.abs(x.acc) <= 1)) continue;
        const c = (Math.min(...ns.map((x) => x.midi)) + Math.max(...ns.map((x) => x.midi))) / 2;
        if (!bestO || Math.abs(c - mid) < bestO.dist) bestO = { o, ns, dist: Math.abs(c - mid) };
      }
      if (bestO) { placed = { tonic, tonicOctave: bestO.o, ns: bestO.ns }; break; }
    }
    if (!placed) continue;
    const notes = ev.map((e, i) => ({ ...placed.ns[i], index: i, measure: e.measure, start: e.start, dur: e.dur, strong: e.strong, kind: res.kind[i], ...(e.parts ? { parts: e.parts } : {}) }));
    const tempo = Math.round(M.TEMPO_MIN + rng() * (M.TEMPO_MAX - M.TEMPO_MIN));
    const tonicName = spell(placed.tonic.letter, placed.tonic.acc);
    return {
      engine: 'v2', seed, level, mode, meter, beat: METERS[meter].beat, measureLen: len, tempo,
      tonic: { ...placed.tonic, name: tonicName }, tonicOctave: placed.tonicOctave, notes, rests, chords,
      measures, totalQ: measures * len, half: halfIdx,
      title: `${tonicName} ${MELODY_MODE_LABEL[mode]} · ${meter} · ${notes.length} nota`,
    };
  }
  return generateMelody({ ...opts, rng });                 // geri dönüş: kurallar sağlanamadı (olmamalı; birim testi denetler)
}

// ── Ezgi v2 notalama (istek-5 Aşama 4): gerçek ritim değerleri, bağlar, noktalar, değiştiriciler, kirişler ──
const NOTE_VALUES = [4, 3, 2, 1.5, 1, 0.75, 0.5, 0.25];          // dörtlük = 1 (noktalılar dahil)
/** Süreyi yazılabilir değerlere böler (büyükten küçüğe; arası bağla): 2,5 → [2, 0,5] */
export function splitNoteValue(d) {
  const out = [];
  let left = d;
  while (left > 1e-6) {
    const v = NOTE_VALUES.find((x) => x <= left + 1e-6);
    if (!v) break;
    out.push(v);
    left -= v;
  }
  return out;
}
/** Değerin temeli ve noktası: 1,5 → { base: 1, dots: 1 } */
export function noteValueInfo(v) {
  for (const base of [4, 2, 1, 0.5, 0.25]) {
    if (near(v, base)) return { base, dots: 0 };
    if (near(v, base * 1.5)) return { base, dots: 1 };
  }
  return { base: 0.25, dots: 0 };
}
/**
 * Ezginin porte yazımı: donanım (keyAcc: harf → değiştirici, keySig: + diyez / − bemol sayısı) ve olaylar
 * [{ kind: 'note'|'rest', ni (nota sırası), start, dur, base, dots, measure, tie (sonrakine bağlı), cont (bağın devamı),
 *    acc (gösterilecek değiştirici; 0 = natürel; null = yok), beam (kiriş grubu; tekse yok) }].
 */
export function melodyNotation(mel) {
  const keyAcc = {};
  const kmode = mel.mode === 'major' ? 'major' : 'minor';              // armonik minör: donanım doğal minörün
  for (let d = 0; d < 7; d++) { const n = scaleNote(mel.tonic, 4, d, kmode); keyAcc[n.letter] = n.acc; }
  const keySig = Object.values(keyAcc).reduce((s, a) => s + a, 0);
  const items = [];
  mel.notes.forEach((n, i) => {
    const parts = n.parts || [{ start: n.start, dur: n.dur }];
    parts.forEach((p, k) => items.push({ kind: 'note', ni: i, start: p.start, dur: p.dur, first: k === 0, last: k === parts.length - 1 }));
  });
  for (const r of mel.rests || []) items.push({ kind: 'rest', start: r.start, dur: r.dur });
  items.sort((a, b) => a.start - b.start);
  const L = mel.measureLen, events = [];
  for (const it of items) {
    let x = it.start;
    const vals = splitNoteValue(it.dur);
    vals.forEach((v, k) => {
      const ev = { kind: it.kind, start: x, dur: v, ...noteValueInfo(v), measure: Math.floor(x / L + 1e-9) };
      if (it.kind === 'note') Object.assign(ev, { ni: it.ni, tie: k < vals.length - 1 || !it.last, cont: k > 0 || !it.first });
      events.push(ev);
      x += v;
    });
  }
  // Değiştiriciler: ölçü içinde aynı basamakta geçerli kalır; bağın devamında yazılmaz
  let cur = {}, curM = -1;
  for (const e of events) {
    if (e.kind !== 'note') continue;
    if (e.measure !== curM) { cur = {}; curM = e.measure; }
    const n = mel.notes[e.ni], step = staffStep(n);
    const now = step in cur ? cur[step] : keyAcc[n.letter];
    e.acc = !e.cont && n.acc !== now ? n.acc : null;
    cur[step] = n.acc;
  }
  // Kirişler: sekizlik ve daha kısa, art arda, aynı vuruş grubunda (6/8: noktalı dörtlük)
  const grp = mel.meter === '6/8' ? 1.5 : 1;
  let id = 0, prev = null;
  for (const e of events) {
    if (e.kind === 'note' && e.base <= 0.5) {
      const g = Math.floor((e.start - e.measure * L) / grp + 1e-9);
      e.beam = prev && prev.measure === e.measure && prev.g === g ? prev.beam : ++id;
      prev = { measure: e.measure, g, beam: e.beam };
    } else prev = null;
  }
  const size = {};
  for (const e of events) if (e.beam) size[e.beam] = (size[e.beam] || 0) + 1;
  for (const e of events) if (e.beam && size[e.beam] < 2) delete e.beam;
  return { keyAcc, keySig, events };
}
// ── Ezgi v2: kamu malı repertuvar (istek-5 Aşama 2; veri js/repertuvar.js) ──
/** Repertuvar ölçüsünü çözer: "d:s", sus "r:s", bağ "d:s_" → [{deg|null, dur, tie}]; bozuksa null */
export function parseRepMeasure(str) {
  if (typeof str !== 'string' || !str.trim()) return null;
  const toks = str.trim().split(/\s+/).map((t) => {
    const m = /^(r|-?\d+):(\d*\.?\d+)(_)?$/.exec(t);
    return m ? { deg: m[1] === 'r' ? null : +m[1], dur: +m[2], tie: !!m[3] } : null;
  });
  return toks.some((t) => !t || !(t.dur > 0) || (t.deg === null && t.tie)) ? null : toks;
}
/** Kaydın notaları ve susları (dereceyle; bağlı notalar birleşir). Ölçüler tam değilse ya da bozuksa null */
export function repertoireEvents(entry) {
  const meter = METERS[entry?.meter];
  if (!meter || !Array.isArray(entry.measures) || !entry.measures.length) return null;
  const notes = [], rests = [];
  let x = 0, tie = false;
  for (const [m, str] of entry.measures.entries()) {
    const toks = parseRepMeasure(str);
    if (!toks || Math.abs(toks.reduce((s, t) => s + t.dur, 0) - meter.len) > 1e-6) return null;
    for (const t of toks) {
      if (t.deg === null) rests.push({ start: x, dur: t.dur, measure: m });
      else if (tie && notes.at(-1).deg === t.deg) { const n = notes.at(-1); n.dur += t.dur; (n.parts ||= [{ start: n.start, dur: n.dur - t.dur }]).push({ start: x, dur: t.dur }); }
      else notes.push({ deg: t.deg, start: x, dur: t.dur, measure: m });
      tie = t.tie;
      x += t.dur;
    }
  }
  for (const n of notes) { const local = n.start - n.measure * meter.len; n.strong = V2_STRONG[entry.meter].some((p) => near(p, local)); }
  return { notes, rests, measures: entry.measures.length, totalQ: x };
}
/** Öğrenciye çıkabilecek kayıtlar: dosyada onaylı ya da yayındaki onay listesinde (MELODY.APPROVED_IDS); seviye ve ton türü uyan */
export function eligibleRepertoire(list, { level, modes, cfg = CONFIG } = {}) {
  const ok = new Set(cfg.MELODY.APPROVED_IDS || []);
  return (list || []).filter((e) => (e.onaylandi === true || ok.has(e.id)) && (!level || e.level === level) && (!modes || modes.includes(e.mode)));
}
/**
 * Repertuvar kaydını register içinde rastgele uygun bir tona aktarır (ezginin ortası register'ın ortasına en yakın oktav).
 * Dönen ezgi v2 biçiminde; eserin adı yalnız `source` alanında (arayüz yalnız geliştiricide gösterir). Sığmazsa null.
 */
export function transposeRepertoire(entry, { rng = Math.random, register, tonic: fixed, cfg = CONFIG } = {}) {
  const ev = repertoireEvents(entry);
  if (!ev) return null;
  register ||= cfg.REGISTER;
  const mode = entry.mode, mid = (register.minMidi + register.maxMidi) / 2;
  const keys = fixed ? [[fixed.letter, fixed.acc]] : shuffle([...MELODY_KEYS[mode]], rng);
  for (const [letter, acc] of keys) {
    const tonic = { letter, acc };
    let best = null;
    for (let o = 1; o <= 6; o++) {
      const ns = ev.notes.map((n) => scaleNote(tonic, o, n.deg, mode, cfg.A4_HZ));
      if (!ns.every((x) => x.midi >= register.minMidi && x.midi <= register.maxMidi && Math.abs(x.acc) <= 1)) continue;
      const c = (Math.min(...ns.map((x) => x.midi)) + Math.max(...ns.map((x) => x.midi))) / 2;
      if (!best || Math.abs(c - mid) < best.dist) best = { o, ns, dist: Math.abs(c - mid) };
    }
    if (!best) continue;
    const notes = ev.notes.map((n, i) => ({ ...best.ns[i], index: i, measure: n.measure, start: n.start, dur: n.dur, strong: n.strong, ...(n.parts ? { parts: n.parts } : {}) }));
    const M = cfg.MELODY, tempo = Math.round(M.TEMPO_MIN + rng() * (M.TEMPO_MAX - M.TEMPO_MIN));
    const tonicName = spell(letter, acc);
    return {
      engine: 'v2', repertoire: entry.id, source: { ...entry.source }, level: entry.level, mode, meter: entry.meter, beat: METERS[entry.meter].beat,
      measureLen: METERS[entry.meter].len, tempo, tonic: { ...tonic, name: tonicName }, tonicOctave: best.o, notes, rests: ev.rests, chords: [],
      measures: ev.measures, totalQ: ev.totalQ, half: -1, title: `${tonicName} ${MELODY_MODE_LABEL[mode]} · ${entry.meter} · ${notes.length} nota`,
    };
  }
  return null;
}
/**
 * Ayardaki sürüme göre bir ezgi (MELODY.ENGINE: 'v1' | 'v2'). Ezgi bölümü yalnız bunu çağırır.
 * v2: soruların ~REPERTOIRE_RATIO'su onaylı repertuvardan (seviye ve ton türü uyan; yoksa üretim), kalanı generateMelodyV2.
 */
export function generateEzgi(opts = {}) {
  const cfg = opts.cfg || CONFIG, M = cfg.MELODY;
  if (M.ENGINE !== 'v2') return generateMelody(opts);
  const seed = (opts.seed ?? 1) >>> 0;
  const pick = mulberry32((seed ^ 0x9e3779b9) >>> 0);            // karışım kararı ayrı tohumdan (üretilen ezgi aynı kalır)
  const level = MELODY_LEVELS.includes(opts.level) ? opts.level : M.LEVEL;
  if (pick() < (M.REPERTOIRE_RATIO ?? 0)) {
    const list = eligibleRepertoire(opts.repertoire ?? REPERTUVAR, { level, modes: opts.modes || M.MODES, cfg });
    if (list.length) {
      const mel = transposeRepertoire(list[Math.floor(pick() * list.length)], { rng: pick, register: opts.register, cfg });
      if (mel) return { ...mel, seed };
    }
  }
  return generateMelodyV2(opts);
}
// ── Ezgi değerlendirme (istek-4 B3): ölçüm kareleri → notalar → hedefle eşleme → perde + ritim puanı → kısa açıklamalar ──
// Kare: { t (ms), midi (medyan süzgeçten geçmiş; geçersizse NaN), db (seviye, isteğe bağlı) }. Ses kaydı tutulmaz; yalnızca bu sayılar.
const medianOf = (arr) => { const s = [...arr].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
/**
 * Perde çizgisini notalara böler: kopma (> GAP_MS) ya da parçanın ortancasından SPLIT_CENTS'ten fazla, en az CHANGE_MS süren
 * sapma yeni nota başlatır (vibrato ve kısa kaymalar aynı notada kalır). Aynı perdede art arda "na"lar için seviye çukuru:
 * parçanın tepesinden DIP_DB aşağı inip yeniden yükselen seviye de yeni nota başlatır. MIN_NOTE_MS'ten kısa parçalar yok sayılır.
 * @returns {{start, end, dur, midi}[]}
 */
export function segmentNotes(frames, M) {
  const segs = [];
  let cur = null, pend = [];
  const startSeg = (fs) => ({ start: fs[0].t, lastT: fs.at(-1).t, vals: fs.map((f) => f.midi), peak: Math.max(-Infinity, ...fs.map((f) => (Number.isFinite(f.db) ? f.db : -Infinity))), dipT: null });
  const close = () => {
    if (cur && cur.lastT - cur.start >= M.MIN_NOTE_MS) segs.push({ start: cur.start, end: cur.lastT, dur: cur.lastT - cur.start, midi: medianOf(cur.vals) });
    cur = null;
  };
  const absorbPend = () => { if (cur && pend.length) { cur.vals.push(...pend.map((p) => p.midi)); cur.lastT = pend.at(-1).t; } pend = []; };
  for (const f of frames) {
    const ref = cur ? (pend.length ? pend.at(-1).t : cur.lastT) : 0;
    if (!Number.isFinite(f.midi)) {
      if (cur && f.t - ref > M.GAP_MS) { absorbPend(); close(); }
      continue;
    }
    if (!cur) { cur = startSeg([f]); continue; }
    if (f.t - ref > M.GAP_MS) { absorbPend(); close(); cur = startSeg([f]); continue; }
    if (Number.isFinite(f.db) && M.DIP_DB > 0) {         // seviye çukuru → yeni hece ("na na")
      if (cur.dipT === null && f.db < cur.peak - M.DIP_DB) cur.dipT = f.t;
      else if (cur.dipT !== null && f.db >= cur.peak - M.DIP_DB / 2 && Math.abs(f.midi - medianOf(cur.vals)) * 100 <= M.SPLIT_CENTS) {
        absorbPend(); close(); cur = startSeg([f]); continue;
      }
      if (cur.dipT === null) cur.peak = Math.max(cur.peak, f.db);
    }
    if (Math.abs(f.midi - medianOf(cur.vals)) * 100 > M.SPLIT_CENTS) {
      pend.push(f);
      if (pend.at(-1).t - pend[0].t >= M.CHANGE_MS) { close(); cur = startSeg(pend); pend = []; }
    } else {
      absorbPend();
      cur.vals.push(f.midi);
      cur.lastT = f.t;
    }
  }
  absorbPend();
  close();
  return segs;
}
/** Perde farkı (yarım ses, işaretli): oktav toleransı açıkken en yakın oktava katlanır */
export const melodyDiff = (sung, target, fold) => { const d = sung - target; return fold ? d - 12 * Math.round(d / 12) : d; };
/**
 * Söylenen notaları hedefle eşler (düzenleme uzaklığı / dinamik programlama). Bedeller: eşleme |fark| (en fazla 4 yarım ses),
 * atlanan hedef 2, fazladan nota 1,2 (çok kısaysa 0,6). @returns {{ pairs: {ti, si}[], missed: number[], extra: number[] }}
 */
export function alignMelody(targetMidis, segs, fold = true) {
  const n = targetMidis.length, m = segs.length, DEL = 2;
  const ins = (j) => (segs[j].dur < 150 ? 0.6 : 1.2);
  const sub = (i, j) => Math.min(Math.abs(melodyDiff(segs[j].midi, targetMidis[i], fold)), 4);
  const D = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
  for (let i = 1; i <= n; i++) D[i][0] = D[i - 1][0] + DEL;
  for (let j = 1; j <= m; j++) D[0][j] = D[0][j - 1] + ins(j - 1);
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) D[i][j] = Math.min(D[i - 1][j - 1] + sub(i - 1, j - 1), D[i - 1][j] + DEL, D[i][j - 1] + ins(j - 1));
  }
  const pairs = [], missed = [], extra = [];
  let i = n, j = m;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && Math.abs(D[i][j] - (D[i - 1][j - 1] + sub(i - 1, j - 1))) < 1e-9) { pairs.push({ ti: i - 1, si: j - 1 }); i--; j--; }
    else if (i > 0 && Math.abs(D[i][j] - (D[i - 1][j] + DEL)) < 1e-9) { missed.push(i - 1); i--; }
    else { extra.push(j - 1); j--; }
  }
  return { pairs: pairs.reverse(), missed: missed.reverse(), extra: extra.reverse() };
}
const partialScore = (v, full, partial) => (v <= full ? 1 : v >= partial ? 0 : 1 - (v - full) / (partial - full));
/**
 * Perde ve ritim puanı (toplam 100). Ritim GÖRELİ: öğrencinin temposu (dörtlük başına ms) eşleşen ardışık notaların
 * başlangıç aralıklarından (ortanca) tahmin edilir; her nota sonraki eşleşen notaya kadarki aralığın beklenenden sapmasıyla
 * (vuruşun kesri) puanlanır. Genel tempo farkı cezalandırılmaz; %TEMPO_INFO'dan fazlaysa yalnız bilgi.
 */
export function scoreMelody(mel, segs, M, fold = true) {
  const notes = mel.notes, n = notes.length;
  const al = alignMelody(notes.map((x) => x.midi), segs, fold);
  const bySi = new Map(al.pairs.map((p) => [p.ti, segs[p.si]]));
  const per = notes.map((x, i) => ({ i, matched: bySi.has(i), cents: null, pitch: 0, rhythm: 0, dev: null }));
  for (const p of al.pairs) {
    const c = melodyDiff(segs[p.si].midi, notes[p.ti].midi, fold) * 100;
    per[p.ti].cents = c;
    per[p.ti].pitch = melodyPitchScore(Math.abs(c), M);
  }
  // Göreli tempo
  const ratios = [];
  for (let k = 1; k < al.pairs.length; k++) {
    const a = al.pairs[k - 1], b = al.pairs[k];
    const tq = notes[b.ti].start - notes[a.ti].start, ms = segs[b.si].start - segs[a.si].start;
    if (tq > 0 && ms > 0) ratios.push({ at: k, r: ms / tq });
  }
  const msPerQ = ratios.length ? medianOf(ratios.map((x) => x.r)) : null;
  const beatMs = msPerQ ? msPerQ * mel.beat : null;
  if (msPerQ) {
    for (let k = 0; k < al.pairs.length; k++) {
      const a = al.pairs[k], next = al.pairs[k + 1], x = per[a.ti];
      let dev;
      if (next) dev = ((segs[next.si].start - segs[a.si].start) - (notes[next.ti].start - notes[a.ti].start) * msPerQ) / beatMs;
      else {                                                   // son eşleşen nota: süresi (uzun tutmak ceza değil; nefes için %25 erken bırakma payı)
        const want = notes[a.ti].dur * msPerQ, sung = segs[a.si].dur;
        const d = (sung < want * 0.75 ? sung - want * 0.75 : Math.max(0, sung - want)) / beatMs;
        dev = a.ti === n - 1 ? Math.min(0, d) : d;
      }
      x.dev = dev;
      x.rhythm = partialScore(Math.abs(dev), M.RHYTHM_FULL, M.RHYTHM_PARTIAL);
    }
  }
  const mean = (arr) => (arr.length ? arr.reduce((s, v) => s + v, 0) / arr.length : 0);
  const pitch = Math.round(mean(per.map((x) => x.pitch)) * 100);
  const rhythm = Math.round(mean(per.map((x) => x.rhythm)) * 100);
  const total = Math.round(M.WEIGHT_PITCH * pitch + (1 - M.WEIGHT_PITCH) * rhythm);
  // Genel tempo ve gidişat (bilgi)
  const targetMsPerQ = 60000 / mel.tempo / mel.beat;
  const tempoRatio = msPerQ ? msPerQ / targetMsPerQ : null;
  let trend = 0;
  if (ratios.length >= 4) {
    const h1 = medianOf(ratios.slice(0, ratios.length >> 1).map((x) => x.r)), h2 = medianOf(ratios.slice(ratios.length >> 1).map((x) => x.r));
    trend = h2 / h1 - 1;                                     // < 0: hızlandı (dörtlük kısaldı)
  }
  const extra = al.extra.filter((j) => segs[j].dur >= 150).length;
  return { pitch, rhythm, total, notes: per, pairs: al.pairs, missed: al.missed, extra, msPerQ, tempoRatio, trend, sung: segs.length, nothing: !segs.length };
}
/** En önemli en fazla FEEDBACK_MAX hatayı kısa, kibar cümlelere çevirir (metinler TEXTS.MELODY); hata yoksa övgü */
export function melodyFeedback(score, T, M) {
  if (score.nothing) return [T.nothing];
  const issues = [];
  const say = (key, i, sev, kind) => issues.push({ text: T[key].replace('{n}', String(i + 1)), sev, kind });
  for (const x of score.notes) {
    if (!x.matched) { say('missed', x.i, 3, 'atlama'); continue; }
    const a = Math.abs(x.cents);
    if (a >= 80) say('wrong', x.i, 2.5, 'perde');
    else if (x.pitch < 1) say(x.cents < 0 ? (x.pitch === 0 ? 'farFlat' : 'flat') : (x.pitch === 0 ? 'farSharp' : 'sharp'), x.i, 1 + (1 - x.pitch), 'perde');
    if (x.rhythm < 1 && x.dev != null) say(x.dev < 0 ? 'early' : 'late', x.i, 0.8 + (1 - x.rhythm), 'ritim');
  }
  if (score.extra) issues.push({ text: T.extra, sev: 1.2, kind: 'fazla' });
  if (score.trend < -M.TREND) issues.push({ text: T.faster, sev: 1.5, kind: 'ritim' });
  else if (score.trend > M.TREND) issues.push({ text: T.slower, sev: 1.5, kind: 'ritim' });
  issues.sort((a, b) => b.sev - a.sev);
  const out = issues.slice(0, M.FEEDBACK_MAX).map((x) => x.text);
  const tempoInfo = score.tempoRatio && Math.abs(score.tempoRatio - 1) > M.TEMPO_INFO ? (score.tempoRatio < 1 ? T.tempoFast : T.tempoSlow) : null;
  if (!out.length) out.push(score.total % 2 ? T.praise.a : T.praise.b);
  if (tempoInfo && out.length < M.FEEDBACK_MAX) out.push(tempoInfo);
  return out;
}
// ── Ezgi v2 değerlendirme (istek-5 Aşama 3) ──
// Ritim nota BAŞLANGIÇLARI arası sürelerle (IOI) ve öğrencinin kendi temposuna göre (sağlam ölçek kestirimi); son notanın
// uzunluğu sayılmaz. Perde önce çalınan perdeyle; bir yerden sonra kayan öğrenciye aralıklarla kısmi puan (INTERVAL_CREDIT).
/** Bölütleme: v1 kuralları aynen (kopma, perde değişimi, "na" seviye çukuru); bölünmüş uzun notalar eşlemede birleştirilir */
export const segmentNotesV2 = (frames, M) => segmentNotes(frames, M);
/**
 * Eşleme (dinamik programlama): eşle · atla (hedef yok) · fazla (söylenen fazladan) · BİRLEŞTİR: aynı perdede art arda 2–3 parça
 * tek hedef notaya ("na" ile bölünmüş uzun nota ya da bağ). timing verilirse ({ q: hedef başlangıçları (dörtlük), a, b, beatMs })
 * eşleme bedeline başlangıç zamanı farkı da eklenir (aynı perdede art arda notalarda hangi parçanın hangi notaya ait olduğu).
 * @returns {{ pairs: {ti, si, sis}[], missed, extra }}
 */
export function alignMelodyV2(targetMidis, segs, fold = true, timing = null, { maxMerge = 3, n: nTargets = null } = {}) {
  // Ritim tekrarı (istek-6) aynı eşlemeyi perdesiz kullanır: targetMidis null (yalnız zaman bedeli), maxMerge 1, timing.w ağırlık
  const n = targetMidis ? targetMidis.length : nTargets, m = segs.length, DEL = 2, MERGE = 0.25, TW = timing?.w ?? 0.6;
  const ins = (j) => (segs[j].dur < 150 ? 0.6 : 1.2);
  const sub = (i, midi, j) => (targetMidis ? Math.min(Math.abs(melodyDiff(midi, targetMidis[i], fold)), 4) : 0)
    + (timing ? TW * Math.min(1, Math.abs(segs[j].start - (timing.b + timing.a * timing.q[i])) / timing.beatMs) : 0);
  const group = (j, k) => {                                        // segs[j..j+k-1] tek nota olabilir mi → birleşik perde
    if (j + k > m) return null;
    for (let x = j + 1; x < j + k; x++) if (Math.abs(segs[x].midi - segs[j].midi) > 0.6 || segs[x].start - segs[x - 1].end > 400) return null;
    const w = segs.slice(j, j + k), tot = w.reduce((s, g) => s + g.dur, 0) || 1;
    return w.reduce((s, g) => s + g.midi * g.dur, 0) / tot;
  };
  const D = Array.from({ length: n + 1 }, () => new Float64Array(m + 1).fill(Infinity));
  const B = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(null));
  D[0][0] = 0;
  for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
    const cur = D[i][j];
    if (!Number.isFinite(cur)) continue;
    const relax = (a, b, v, op) => { if (v < D[a][b] - 1e-9) { D[a][b] = v; B[a][b] = op; } };
    if (i < n) relax(i + 1, j, cur + DEL, { op: 'del' });
    if (j < m) relax(i, j + 1, cur + ins(j), { op: 'ins' });
    if (i < n) for (let k = 1; k <= maxMerge; k++) {
      const midi = group(j, k);
      if (midi == null) continue;
      relax(i + 1, j + k, cur + sub(i, midi, j) + MERGE * (k - 1), { op: 'sub', k });
    }
  }
  const pairs = [], missed = [], extra = [];
  let i = n, j = m;
  while (i > 0 || j > 0) {
    const b = B[i][j];
    if (b.op === 'sub') { const sis = [...Array(b.k).keys()].map((x) => j - b.k + x); pairs.push({ ti: i - 1, si: sis[0], sis }); i--; j -= b.k; }
    else if (b.op === 'del') { missed.push(i - 1); i--; }
    else { extra.push(j - 1); j--; }
  }
  return { pairs: pairs.reverse(), missed: missed.reverse(), extra: extra.reverse(), cost: D[n][m] };
}
/** Ağırlıklı ortanca */
function weightedMedian(items) {
  const s = items.filter((x) => Number.isFinite(x.v) && x.w > 0).sort((a, b) => a.v - b.v);
  const tot = s.reduce((a, x) => a + x.w, 0);
  let acc = 0;
  for (const x of s) { acc += x.w; if (acc >= tot / 2) return x.v; }
  return null;
}
/**
 * Tempo kestirimi: söylenen başlangıçlar s ≈ b + a·q (q dörtlük). Başlangıç: ardışık aralık oranlarının (Δq ağırlıklı) ortancası;
 * sonra Huber benzeri ağırlıklı en küçük karelerle 3 yineleme (aykırı tek aralık tempoyu bozmaz). @returns {{a, b}} a = ms/dörtlük
 */
export function fitTempo(q, s, beat = 1) {
  if (q.length < 2) return null;
  const ratios = [];
  for (let k = 1; k < q.length; k++) { const dq = q[k] - q[k - 1], ds = s[k] - s[k - 1]; if (dq > 0 && ds > 0) ratios.push({ v: ds / dq, w: dq }); }
  let a = weightedMedian(ratios);
  if (!a) return null;
  let b = medianOf(q.map((x, k) => s[k] - a * x));
  for (let it = 0; it < 3; it++) {
    const scale = 0.25 * a * beat;
    const w = q.map((x, k) => { const e = (s[k] - (a * x + b)) / scale; return 1 / (1 + e * e); });
    const W = w.reduce((t, v) => t + v, 0), mq = w.reduce((t, v, k) => t + v * q[k], 0) / W, ms = w.reduce((t, v, k) => t + v * s[k], 0) / W;
    const cov = w.reduce((t, v, k) => t + v * (q[k] - mq) * (s[k] - ms), 0), varq = w.reduce((t, v, k) => t + v * (q[k] - mq) ** 2, 0);
    if (!(varq > 0)) break;
    const na = cov / varq;
    if (!(na > 0)) break;
    a = na; b = ms - a * mq;
  }
  return { a, b };
}
/**
 * Başlangıçlar arası ritim (Ezgi v2 ve ritim tekrarı ortak): q hedef başlangıçlar (dörtlük), s gerçek başlangıçlar (ms), eşleşen
 * sırayla. Tempo fitTempo ile; her ardışık aralığın sapması dev[k] (k → k+1, vuruşun kesri: (Δs − a·Δq) / (a·beat)) ve puanı
 * point[k] (≤ full tam, partial'a kadar kısmi, ötesi 0); trend: ikinci yarının aralık oranı ilk yarınınkine göre (− hızlandı).
 */
export function onsetRhythm(q, s, beat, { full, partial }) {
  const fit = fitTempo(q, s, beat);
  if (!fit) return { fit: null, beatMs: null, dev: [], point: [], trend: 0 };
  const beatMs = fit.a * beat, dev = [], point = [];
  for (let k = 0; k < q.length - 1; k++) {
    dev.push(((s[k + 1] - s[k]) - fit.a * (q[k + 1] - q[k])) / beatMs);
    point.push(partialScore(Math.abs(dev[k]), full, partial));
  }
  let trend = 0;
  if (q.length >= 5) {
    const r = [];
    for (let k = 1; k < q.length; k++) { const dq = q[k] - q[k - 1]; if (dq > 0) r.push((s[k] - s[k - 1]) / dq); }
    if (r.length >= 4) trend = medianOf(r.slice(r.length >> 1)) / medianOf(r.slice(0, r.length >> 1)) - 1;
  }
  return { fit, beatMs, dev, point, trend };
}
/** Ezgi perde puanının tam puan sınırı: PITCH_FULL_CENTS (> 0) ya da sarı bant (WARNING_CENTS) — istek-7 Aşama 3 */
export const melodyFullCents = (M, cfg = CONFIG) => (M.PITCH_FULL_CENTS > 0 ? M.PITCH_FULL_CENTS : (M.WARNING_CENTS ?? cfg.WARNING_CENTS));
/** Ezgi ayarları, tam puan sınırı çözülmüş (ezgi bölümü bununla puanlar; özel sınavda oturumun sarı bandı) */
export const melodyCfg = (cfg = CONFIG) => ({ ...cfg.MELODY, WARNING_CENTS: cfg.WARNING_CENTS, PITCH_FULL_CENTS: melodyFullCents(cfg.MELODY, cfg) });
/** Bir notanın perde puanı (0–1): sapma ≤ tam puan sınırı → 1, ≤ PITCH_PARTIAL_CENTS → doğrusal azalan, ötesi 0 (v1 ve v2) */
export const melodyPitchScore = (absCents, M) => partialScore(absCents, melodyFullCents(M), Math.max(M.PITCH_PARTIAL_CENTS, melodyFullCents(M)));
/**
 * Ezgi v2 puanı (toplam 100 = WEIGHT_PITCH × perde + kalan × ritim).
 * Perde: her nota max(mutlak perde puanı, INTERVAL_CREDIT × önceki söylenen notaya göre aralık puanı).
 * Ritim: eşleşen ardışık notaların başlangıç aralığı, kestirilen tempoyla beklenenden sapma (vuruşun kesri); son nota ve son
 * eşleşen notanın uzunluğu sayılmaz. Sus yerine ses uzatmak ve bağlı notayı bölmek hafif kesinti; uzun notayı çok kısa tutmak da.
 */
export function scoreMelodyV2(mel, segs, M, fold = true) {
  const notes = mel.notes, n = notes.length, rests = mel.rests || [];
  const targets = notes.map((x) => x.midi);
  // İki geçiş: perdeyle eşle → tempo kestir → zamanlamayla yeniden eşle (aynı perdede art arda notalar için)
  let al = alignMelodyV2(targets, segs, fold);
  {
    const f0 = fitTempo(al.pairs.map((p) => notes[p.ti].start), al.pairs.map((p) => segs[p.si].start), mel.beat);
    if (f0) al = alignMelodyV2(targets, segs, fold, { q: notes.map((x) => x.start), a: f0.a, b: f0.b, beatMs: f0.a * mel.beat });
  }
  const sungOf = (p) => {
    const w = p.sis.map((k) => segs[k]), tot = w.reduce((s, g) => s + g.dur, 0) || 1;
    return { start: w[0].start, end: w.at(-1).end, dur: w.at(-1).end - w[0].start, midi: w.reduce((s, g) => s + g.midi * g.dur, 0) / tot };
  };
  const per = notes.map((x, i) => ({ i, matched: false, cents: null, abs: 0, int: null, pitch: 0, rhythm: null, dev: null, split: false, flags: [] }));
  const sung = new Map();
  for (const p of al.pairs) { sung.set(p.ti, sungOf(p)); per[p.ti].matched = true; per[p.ti].split = p.sis.length > 1; }
  const IC = M.INTERVAL_CREDIT ?? 0.6;
  let prevI = null;
  for (const p of al.pairs) {
    const i = p.ti, x = per[i], g = sung.get(i);
    x.cents = melodyDiff(g.midi, notes[i].midi, fold) * 100;
    x.abs = melodyPitchScore(Math.abs(x.cents), M);
    if (prevI != null) {
      const want = notes[i].midi - notes[prevI].midi, got = g.midi - sung.get(prevI).midi;
      x.int = melodyDiff(got, want, fold) * 100;                    // aralık farkı (sent)
      x.pitch = Math.max(x.abs, IC * melodyPitchScore(Math.abs(x.int), M));
    } else x.pitch = x.abs;
    prevI = i;
  }
  // Tempo ve ritim (başlangıçlar arası)
  const mi = al.pairs.map((p) => p.ti);
  const ons = onsetRhythm(mi.map((i) => notes[i].start), mi.map((i) => sung.get(i).start), mel.beat, { full: M.RHYTHM_FULL, partial: M.RHYTHM_PARTIAL });
  const fit = ons.fit;
  if (fit) {
    for (let k = 0; k < mi.length - 1; k++) {
      const i = mi[k], j = mi[k + 1], x = per[i], g = sung.get(i);
      x.dev = ons.dev[k];
      let r = ons.point[k];
      const endQ = notes[i].start + notes[i].dur;
      const rest = rests.find((z) => Math.abs(z.start - endQ) < 1e-6);
      if (rest && j === i + 1) {
        x.flags.push('afterRest');
        const restStartMs = fit.b + fit.a * rest.start;
        if (g.end > restStartMs + 0.5 * fit.a * rest.dur) { r *= 0.7; x.flags.push('restFilled'); }
      }
      if (notes[i].dur >= 2 && !rest && g.dur < 0.55 * fit.a * notes[i].dur) { r *= 0.85; x.flags.push('shortLong'); }
      if (notes[i].parts && x.split) { r *= 0.75; x.flags.push('tieSplit'); }
      x.rhythm = r;
    }
  }
  // Kayma: bir notadan sonra perde topluca kaydı, aralıklar doğru
  let shift = null;
  const off = mi.map((i) => per[i].cents);
  for (let k = 1; k < mi.length - 1 && !shift; k++) {
    const tail = off.slice(k), head = off.slice(0, k), med = medianOf(tail);
    if (Math.abs(med) >= 70 && tail.every((c) => Math.abs(c - med) <= 35) && head.every((c) => Math.abs(c) <= M.PITCH_PARTIAL_CENTS)) shift = { at: mi[k], semis: Math.round(med / 100) || Math.sign(med) };
  }
  const mean = (arr) => (arr.length ? arr.reduce((s, v) => s + v, 0) / arr.length : 0);
  const pitch = Math.round(mean(per.map((x) => x.pitch)) * 100);
  const rhy = per.slice(0, -1).filter((x) => !x.matched || x.rhythm != null).map((x) => (x.matched ? x.rhythm : 0));
  const rhythm = fit ? Math.round(mean(rhy) * 100) : 0;
  const total = Math.round(M.WEIGHT_PITCH * pitch + (1 - M.WEIGHT_PITCH) * rhythm);
  const targetMsPerQ = 60000 / mel.tempo / mel.beat;
  const trend = ons.trend;
  const extra = al.extra.filter((j) => segs[j].dur >= 150).length;
  return {
    engine: 'v2', pitch, rhythm, total, notes: per, pairs: al.pairs, missed: al.missed, extra, msPerQ: fit?.a ?? null, offsetMs: fit?.b ?? null,
    tempoRatio: fit ? fit.a / targetMsPerQ : null, trend, shift, sung: segs.length, nothing: !segs.length,
  };
}
/** Yazıdaki {anahtar} yerlerini doldurur */
export const fillText = (s, o) => Object.entries(o).reduce((t, [k, v]) => t.replace(`{${k}}`, String(v)), s);
/** Açıklama toplayıcı (aynı cümle bir kez); finish: önem sırasıyla en fazla max cümle, hata yoksa övgü, yer kalırsa tempo bilgisi */
function feedbackList() {
  const issues = [];
  return {
    issues,
    add(text, sev, kind) { if (!issues.some((x) => x.text === text)) issues.push({ text, sev, kind }); },
    finish({ max, total, praise, tempoRatio, tempoInfo, tempoFast, tempoSlow }) {
      issues.sort((a, b) => b.sev - a.sev);
      const out = issues.slice(0, max).map((x) => x.text);
      const info = tempoRatio && Math.abs(tempoRatio - 1) > tempoInfo ? (tempoRatio < 1 ? tempoFast : tempoSlow) : null;
      if (!out.length) out.push(total % 2 ? praise.a : praise.b);
      if (info && out.length < max) out.push(info);
      return out;
    },
  };
}
/** Ezgi v2 açıklamaları: en önemli en fazla FEEDBACK_MAX kısa, kibar cümle (TEXTS.MELODY); hata yoksa övgü */
export function melodyFeedbackV2(score, T, M, mel) {
  if (score.nothing) return [T.nothing];
  const fb = feedbackList(), fill = fillText, add = fb.add;
  const measureOf = (i) => (mel?.notes?.[i]?.measure ?? 0) + 1;
  const shiftAt = score.shift ? score.shift.at : Infinity;
  if (score.shift) {
    const k = Math.abs(score.shift.semis);
    const amt = k === 1 ? T.semitone : k === 2 ? T.wholeTone : fill(T.semis, { k });
    add(fill(T.shift, { n: score.shift.at, amt, dir: score.shift.semis < 0 ? T.shiftDown : T.shiftUp }), 3.2, 'perde');
  }
  for (const x of score.notes) {
    if (!x.matched) { add(fill(T.missed, { n: x.i + 1 }), 3, 'atlama'); continue; }
    if (x.i < shiftAt) {
      const a = Math.abs(x.cents);
      if (a >= 80) add(fill(T.wrong, { n: x.i + 1 }), 2.5, 'perde');
      else if (x.abs < 1) add(fill(T[x.cents < 0 ? (x.abs === 0 ? 'farFlat' : 'flat') : (x.abs === 0 ? 'farSharp' : 'sharp')], { n: x.i + 1 }), 1 + (1 - x.abs), 'perde');
    }
    if (x.rhythm != null && x.dev != null && Math.abs(x.dev) > M.RHYTHM_FULL) {
      const sev = 0.8 + Math.min(1, Math.abs(x.dev));
      if (x.flags.includes('afterRest')) add(x.dev < 0 ? T.restEarly : T.restLate, sev, 'ritim');
      else add(fill(x.dev < 0 ? T.v2Early : T.v2Late, { n: x.i + 2 }), sev, 'ritim');
    }
    if (x.flags.includes('restFilled')) add(fill(T.restFilled, { m: measureOf(x.i) }), 1.1, 'ritim');
    if (x.flags.includes('shortLong')) add(fill(T.shortLong, { m: measureOf(x.i) }), 1.0, 'ritim');
    if (x.flags.includes('tieSplit')) add(fill(T.tieSplit, { n: x.i + 1 }), 0.9, 'ritim');
  }
  if (score.extra) add(T.extra, 1.2, 'fazla');
  if (score.trend < -M.TREND) add(T.faster, 1.5, 'ritim');
  else if (score.trend > M.TREND) add(T.slower, 1.5, 'ritim');
  return fb.finish({ max: M.FEEDBACK_MAX, total: score.total, praise: T.praise, tempoRatio: score.tempoRatio, tempoInfo: M.TEMPO_INFO, tempoFast: T.tempoFast, tempoSlow: T.tempoSlow });
}
/** Sınavın ezgi sonuçlarının özeti (geçmiş kaydı): ortalama puanlar ve en sık hata türü */
export function melodySummary(results) {
  const n = results.length, avg = (k) => (n ? Math.round(results.reduce((s, r) => s + (r[k] || 0), 0) / n) : 0);
  const issues = results.map((r) => r.issue).filter(Boolean);
  const top = issues.sort((a, b) => issues.filter((x) => x === b).length - issues.filter((x) => x === a).length)[0] ?? null;
  return { n, total: avg('total'), pitch: avg('pitch'), rhythm: avg('rhythm'), issue: top };
}
/**
 * Serbest ezgi çalışmasının geçmiş kaydı (Ezgi v2, istek-5 Aşama 5): her ezginin EN İYİ denemesi sayılır.
 * results: [{ total, pitch, rhythm, issue, tries }] · mode 'ezgi' ("Önceki testlerim"de "Ezgi" etiketi; "En iyin"e girmez)
 */
export function makeMelodyHistoryEntry({ results, startedAt, finishedAt = startedAt, level = null, seed = 0 }) {
  const sum = melodySummary(results);
  return {
    v: 1, id: `${startedAt}-ezgi-${seed}`, at: startedAt, durationMs: Math.max(0, finishedAt - startedAt), seed, name: null, mode: 'ezgi',
    score: sum.total, complete: true, answered: sum.n, total: sum.n, tendency: null, biasCents: null, hardest: null, byType: {}, byInversion: {},
    melody: { ...sum, level, tries: results.reduce((s, r) => s + (r.tries || 1), 0) },
  };
}
export const MELODY_ISSUE_LABEL = { perde: 'perde', ritim: 'ritim', atlama: 'atlanan nota' };
/** En sık hata türü (teşhis ve geçmiş için): 'perde' | 'ritim' | 'atlama' | null */
export function melodyMainIssue(scores) {
  const c = { perde: 0, ritim: 0, atlama: 0 };
  for (const s of scores) for (const x of s.notes) {
    if (!x.matched) c.atlama++;
    else { if (x.pitch < 1) c.perde++; if (x.rhythm != null && x.rhythm < 1) c.ritim++; }   // v2: son notanın ritmi yok (null)
  }
  const best = Object.entries(c).sort((a, b) => b[1] - a[1])[0];
  return best[1] ? best[0] : null;
}

// ───────────────────────────────────────────────────────────────────────
// RİTİM TEKRARI (istek-6; docs/istek-6.md): ölçü kalıpları Ezgi v2'ninkiler (MELODY.V2.RHYTHMS, pickRhythmV2, rhythmEvents).
// Ritim nesnesi ezgi nesnesinin biçiminde (notalama ve çizim aynı fonksiyonlarla): notalar tek perdede (Si4, porte orta çizgisi).
// ───────────────────────────────────────────────────────────────────────
export const RHYTHM_LEVELS = MELODY_LEVELS;
/** Ritmin içerdiği zorluklar (zorlanılan konular ve açıklamalar): nokta · sus · senkop · bag · onaltilik */
export const RHYTHM_FEATURES = ['nokta', 'sus', 'senkop', 'bag', 'onaltilik'];
/** Notanın hangi zorluklara ait olduğu (o notanın GİRİŞİ ölçülür: önceki vuruştan uzaklık) → { özellik: [nota sıraları] } */
export function rhythmFeatureNotes(rh) {
  const out = {}, add = (f, i) => { if (i < rh.notes.length) (out[f] ||= []).push(i); };
  const beatQ = rh.meter === '6/8' ? 0.5 : 1;                      // senkop: vuruş (6/8'de sekizlik) arasında başlayıp vuruşu aşan nota
  rh.notes.forEach((n, i) => {
    const d = n.parts ? n.parts[0].dur : n.dur;
    if ((near(d, 1.5) && rh.meter !== '6/8') || near(d, 0.75)) add('nokta', i + 1);   // noktalı değerden sonraki nota (6/8'de noktalı dörtlük vuruştur)
    if (n.parts) add('bag', i + 1);
    if (n.dur <= 0.25 + 1e-6) add('onaltilik', i), add('onaltilik', i + 1);
    const off = n.local / beatQ;
    if (Math.abs(off - Math.round(off)) > 1e-6 && n.local + n.dur > (Math.floor(off) + 1) * beatQ + 1e-6) add('senkop', i), add('senkop', i + 1);
  });
  for (const r of rh.rests || []) { const j = rh.notes.findIndex((n) => n.start > r.start); if (j >= 0) add('sus', j); }
  for (const f of Object.keys(out)) out[f] = [...new Set(out[f])].filter((i) => i > 0);
  for (const f of Object.keys(out)) if (!out[f].length) delete out[f];
  return out;
}
/** Bir ölçü kalıbının zorlukları (seçim ağırlığı için) */
function patternFeatures(toks, meter) {
  const fs = new Set();
  let x = 0;
  toks.forEach((t, k) => {
    if (t.rest) fs.add('sus');
    if (t.tie) fs.add('bag');
    if (near(t.dur, 0.25)) fs.add('onaltilik');
    if (!t.rest && ((near(t.dur, 1.5) && meter !== '6/8') || near(t.dur, 0.75)) && k < toks.length - 1) fs.add('nokta');
    const st = meter === '6/8' ? 0.5 : 1, o = x / st;
    if (!t.rest && Math.abs(o - Math.round(o)) > 1e-6 && x + t.dur > (Math.floor(o) + 1) * st + 1e-6) fs.add('senkop');
    x += t.dur;
  });
  return fs;
}
/**
 * Ritim üretici: seviyeye göre ölçü sayısı, ölçü ve kalıp seviyesi (RHYTHM.LEVELS); kalıplar MELODY.V2.RHYTHMS'ten.
 * Aynı kalıp üst üste en fazla MAX_REPEAT kez; son ölçü uzun notayla biter (rhythmEnds). Tohumlu (aynı tohum → aynı ritim).
 * opts.focus: ['nokta', …] zorlanılan zorluklar (o kalıplar 3 kat sık). @returns ritim nesnesi
 */
export function generateRhythm(opts = {}) {
  const cfg = opts.cfg || CONFIG, R = cfg.RHYTHM;
  const level = RHYTHM_LEVELS.includes(opts.level) ? opts.level : R.LEVEL;
  const L = R.LEVELS[level];
  const seed = (opts.seed ?? Math.floor(Math.random() * 2 ** 32)) >>> 0;
  const rng = opts.rng || mulberry32(seed);
  const meters = L.METERS.filter((m) => (cfg.MELODY.V2.RHYTHMS[m] || []).some((p) => (p.LV ?? 0) <= L.LV));
  const meter = opts.meter && METERS[opts.meter] ? opts.meter : meters[Math.floor(rng() * meters.length)];
  const focus = new Set(opts.focus || []);
  const weight = focus.size ? (toks) => ([...patternFeatures(toks, meter)].some((f) => focus.has(f)) ? 3 : 1) : null;
  const r = pickRhythmV2({ meter, levelIdx: L.LV, measures: L.MEASURES, notes: [1, 999], rng, cfg, maxRepeat: L.MAX_REPEAT ?? R.MAX_REPEAT, weight, mix: L.MIX || null });
  if (r?.dist) return null;                                  // MIX kuralı sağlanamadı (olmamalı; birim testi denetler)
  if (!r) return null;
  const tempo = Math.round(R.TEMPO_MIN + rng() * (R.TEMPO_MAX - R.TEMPO_MIN));
  return rhythmFromPatterns(r.ms, meter, { tempo, level, seed });
}
/** Ölçü kalıplarından ritim nesnesi (yazı "1 .5 r.5 1_" ya da çözülmüş kalıp); bozuk kalıp varsa null */
export function rhythmFromPatterns(patterns, meter, { tempo = 80, level = 'orta', seed = 0 } = {}) {
  const len = METERS[meter]?.len;
  if (!len) return null;
  const ms = patterns.map((p) => (typeof p === 'string' ? parseRhythm(p, len) : p));
  if (!ms.length || ms.some((x) => !x)) return null;
  const { notes: ev, rests } = rhythmEvents(ms, meter);
  // Tek perde: Si4 (sol anahtarlı portenin orta çizgisi; ritim portesinde tek çizgi)
  const notes = ev.map((e, i) => ({ midi: 71, letter: 6, acc: 0, octave: 4, index: i, measure: e.measure, start: e.start, dur: e.dur, strong: e.strong, local: e.local, ...(e.parts ? { parts: e.parts } : {}) }));
  const rh = {
    engine: 'ritim', seed, level, meter, beat: METERS[meter].beat, measureLen: len, measures: ms.length, totalQ: ms.length * len, tempo,
    mode: 'major', tonic: { letter: 0, acc: 0, name: 'C' }, notes, rests, patterns: ms.map((toks) => toks.map((t) => `${t.rest ? 'r' : ''}${t.dur}${t.tie ? '_' : ''}`).join(' ')),
    title: `${MELODY_LEVEL_LABEL[level] ?? level} · ${meter} · ${notes.length} vuruş`,
  };
  rh.features = Object.keys(rhythmFeatureNotes(rh));
  return rh;
}
/**
 * Çalım planı: önce bir ölçü metronom sayımı (ilk vuruş vurgulu; 6/8'de sekizliklerle, 4. sekizlik yarı vurgulu), sonra ritim
 * count kez; tekrarlar arasında bir ölçü boşluk (tempo sürer). @returns {{ events: {kind:'click'|'hit', start, accent?, index?}[], total, secPerQ, startAt }}
 * startAt: ilk çalımın ritim başlangıcı (sn).
 */
export function rhythmPlaybackPlan(rh, { count = 1, countIn = true } = {}) {
  const secPerQ = 60 / rh.tempo / rh.beat, events = [], measSec = rh.measureLen * secPerQ;
  let t = 0;
  if (countIn) {
    const step = rh.meter === '6/8' ? 0.5 : 1, n = Math.round(rh.measureLen / step);
    for (let k = 0; k < n; k++) events.push({ kind: 'click', start: k * step * secPerQ, accent: k === 0 ? 2 : rh.meter === '6/8' && k === 3 ? 1 : 0 });
    t = measSec;
  }
  const startAt = t;
  for (let c = 0; c < count; c++) {
    for (const n of rh.notes) events.push({ kind: 'hit', index: n.index, start: t + n.start * secPerQ, dur: n.dur * secPerQ });
    t += rh.totalQ * secPerQ + (c < count - 1 ? measSec : 0);
  }
  return { events, total: t, secPerQ, startAt };
}

/** Ritim tekrarı açık mı (yeni tema + RHYTHM.ENABLED) */
export const rhythmEnabled = (cfg = CONFIG) => isYeniTema(cfg) && cfg.RHYTHM.ENABLED === true;
/**
 * Vuruşları ritme eşler: tempo varsayımları (hedef tempo × 0,5…2, ilk vuruş 1. ya da 2. notada) arasından eşleme bedeli en düşük
 * olan; sonra eşleşmelerden tempo (fitTempo) ve yeniden eşleme. Eşleme alignMelodyV2'nin perdesiz kipi (atlanan / fazla vuruş).
 */
export function alignTaps(q, taps, beat, msPerQGuess) {
  const segs = taps.map((t) => ({ start: t, end: t, dur: 1000, midi: 0 }));
  const run = (a, b) => alignMelodyV2(null, segs, false, { q, a, b, beatMs: a * beat, w: 3 }, { maxMerge: 1, n: q.length });
  let best = null;
  for (let k = -20; k <= 20; k++) {
    const a = msPerQGuess * 2 ** (k / 20);
    for (const i0 of [0, 1]) {
      if (i0 >= q.length) continue;
      const b = taps[0] - a * q[i0], al = run(a, b);
      if (!best || al.cost < best.cost - 1e-9) best = al;
    }
  }
  for (let it = 0; it < 2; it++) {
    const f = fitTempo(best.pairs.map((p) => q[p.ti]), best.pairs.map((p) => taps[p.si]), beat);
    if (!f) break;
    const al = run(f.a, f.b);
    if (al.cost > best.cost + 1e-9) break;
    best = al;
  }
  return best;
}
/**
 * Dokunarak ritim puanı (istek-6; toplam 100): vuruşlar eşlenir (atlanan 0, fazla EXTRA_PENALTY kesinti); her vuruşun bir önceki
 * eşleşen vuruştan uzaklığı öğrencinin temposuyla (onsetRhythm) hedef orana göre: kayma ≤ RHYTHM_FULL tam, ≤ RHYTHM_PARTIAL kısmi.
 * İlk vuruş başlangıçtır (ölçülmez); son notanın uzunluğu ölçülmez. Genel hız cezasız (tempoRatio yalnız bilgi).
 * Notalar: { i, matched, tap, dev, rhythm, flags: afterRest | afterTie | dottedEven }
 */
export function scoreRhythmTaps(rh, taps, R) {
  const notes = rh.notes, n = notes.length, q = notes.map((x) => x.start);
  const per = notes.map((x, i) => ({ i, matched: false, tap: null, dev: null, rhythm: null, flags: [] }));
  const empty = { engine: 'ritim', total: 0, rhythm: 0, notes: per, pairs: [], missed: [...Array(n).keys()], extra: 0, extraIdx: [], msPerQ: null, offsetMs: null, tempoRatio: null, trend: 0, taps: [], nothing: true };
  if (!taps?.length) return empty;
  const targetMsPerQ = 60000 / rh.tempo / rh.beat;
  const al = alignTaps(q, taps, rh.beat, targetMsPerQ);
  for (const p of al.pairs) { per[p.ti].matched = true; per[p.ti].tap = taps[p.si]; }
  const mi = al.pairs.map((p) => p.ti);
  const ons = onsetRhythm(mi.map((i) => q[i]), mi.map((i) => per[i].tap), rh.beat, { full: R.RHYTHM_FULL, partial: R.RHYTHM_PARTIAL });
  for (let k = 1; k < mi.length && ons.fit; k++) { const x = per[mi[k]]; x.dev = ons.dev[k - 1]; x.rhythm = ons.point[k - 1]; x.prev = mi[k - 1]; }
  const feat = rhythmFeatureNotes(rh);
  for (const x of per) {
    if (x.dev == null || x.prev !== x.i - 1) continue;
    if ((feat.sus || []).includes(x.i)) x.flags.push('afterRest');
    if ((feat.bag || []).includes(x.i)) x.flags.push('afterTie');
  }
  // Noktalı ritim eşit vurulmuş: noktalı değer ile ardından gelen kısa notanın başlangıç aralığı eşit bölmeye daha yakın
  if (ons.fit) for (const i of feat.nokta || []) {
    const a = notes[i - 1], b = notes[i], x = per[i];
    const d1 = a.parts ? a.parts[0].dur : a.dur;
    if (!per[i - 1].matched || !x.matched || x.prev !== i - 1 || !near(d1, 3 * b.dur) || a.parts) continue;
    const got = (x.tap - per[i - 1].tap) / ons.fit.a, even = (d1 + b.dur) / 2;
    if (got < (d1 + even) / 2) x.flags.push('dottedEven');
  }
  const items = per.map((x) => (!x.matched ? 0 : x.rhythm)).filter((v) => v != null);
  const mean = items.length ? items.reduce((s2, v) => s2 + v, 0) / items.length : 0;
  const extra = al.extra.length;
  const total = Math.max(0, Math.round(mean * 100) - extra * R.EXTRA_PENALTY);
  return {
    engine: 'ritim', total, rhythm: total, notes: per, pairs: al.pairs, missed: al.missed, extra, extraIdx: al.extra,
    msPerQ: ons.fit?.a ?? null, offsetMs: ons.fit?.b ?? null, tempoRatio: ons.fit ? ons.fit.a / targetMsPerQ : null, trend: mi.length >= 8 ? ons.trend : 0, taps: taps.slice(), nothing: false,   // kısa ritimde eğilim söylenmez (gürültülü)
  };
}
/** Ritim açıklamaları: en fazla FEEDBACK_MAX kısa, kibar cümle (TEXTS.RHYTHM); hata yoksa övgü */
export function rhythmFeedback(score, T, R, rh) {
  if (score.nothing) return [T.nothing];
  const fb = feedbackList(), add = fb.add;
  const measureOf = (i) => (rh.notes[i]?.measure ?? 0) + 1;
  const restBefore = (i) => (rh.rests || []).find((r) => r.start < rh.notes[i].start && r.start >= (rh.notes[i - 1]?.start ?? -1));
  for (const x of score.notes) {
    if (!x.matched) { add(fillText(T.missed, { n: x.i + 1 }), 3, 'atlama'); continue; }
    if (x.flags.includes('dottedEven')) add(T.dottedEven, 2.2, 'nokta');
    if (x.dev == null || Math.abs(x.dev) <= R.RHYTHM_FULL || x.flags.includes('dottedEven')) continue;
    const sev = 0.8 + Math.min(1, Math.abs(x.dev));
    if (x.flags.includes('afterRest')) add(fillText(x.dev < 0 ? T.restEarly : T.restLate, { m: (restBefore(x.i)?.measure ?? rh.notes[x.i].measure) + 1 }), sev + 0.3, 'sus');
    else if (x.flags.includes('afterTie') && x.dev < 0) add(fillText(T.tieShort, { m: measureOf(x.i - 1) }), sev + 0.2, 'bag');
    else add(fillText(x.dev < 0 ? T.early : T.late, { n: x.i + 1 }), sev, 'zamanlama');
  }
  if (score.extra) add(score.extra === 1 ? T.extra : fillText(T.extraMany, { k: score.extra }), 1.2, 'fazla');
  if (score.trend < -R.TREND) add(T.faster, 1.5, 'zamanlama');
  else if (score.trend > R.TREND) add(T.slower, 1.5, 'zamanlama');
  return fb.finish({ max: R.FEEDBACK_MAX, total: score.total, praise: T.praise, tempoRatio: score.tempoRatio, tempoInfo: R.TEMPO_INFO, tempoFast: T.tempoFast, tempoSlow: T.tempoSlow });
}
export const RHYTHM_ISSUE_LABEL = { atlama: 'atlanan vuruş', fazla: 'fazladan vuruş', zamanlama: 'zamanlama', sus: 'sus sonrası giriş', nokta: 'noktalı ritim', bag: 'bağ' };
/** En sık hata türü (teşhis ve geçmiş): RHYTHM_ISSUE_LABEL anahtarı ya da null */
export function rhythmMainIssue(scores) {
  const c = {};
  const inc = (k, v = 1) => { c[k] = (c[k] || 0) + v; };
  for (const s of scores) {
    if (s.nothing) { inc('atlama', s.notes.length); continue; }
    for (const x of s.notes) {
      if (!x.matched) inc('atlama');
      else if (x.flags.includes('dottedEven')) inc('nokta');
      else if (x.rhythm != null && x.rhythm < 1) inc(x.flags.includes('afterRest') ? 'sus' : x.flags.includes('afterTie') ? 'bag' : 'zamanlama');
    }
    if (s.extra) inc('fazla', s.extra);
  }
  const best = Object.entries(c).sort((a, b) => b[1] - a[1])[0];
  return best ? best[0] : null;
}
/** Ritim sonuçlarının özeti (sınav teşhisi ve geçmiş): ortalama puan ve en sık hata türü */
export function rhythmSummary(results) {
  const n = results.length, total = n ? Math.round(results.reduce((s, r) => s + (r.total || 0), 0) / n) : 0;
  const issues = results.map((r) => r.issue).filter(Boolean);
  const top = issues.sort((a, b) => issues.filter((x) => x === b).length - issues.filter((x) => x === a).length)[0] ?? null;
  return { n, total, issue: top };
}
/** Serbest ritim çalışmasının geçmiş kaydı: her ritmin en iyi denemesi; mode 'ritim' ("En iyin"e girmez) */
export function makeRhythmHistoryEntry({ results, startedAt, finishedAt = startedAt, level = null, seed = 0 }) {
  const sum = rhythmSummary(results);
  return {
    v: 1, id: `${startedAt}-ritim-${seed}`, at: startedAt, durationMs: Math.max(0, finishedAt - startedAt), seed, name: null, mode: 'ritim',
    score: sum.total, complete: true, answered: sum.n, total: sum.n, tendency: null, biasCents: null, hardest: null, byType: {}, byInversion: {},
    rhythm: { ...sum, level, tries: results.reduce((s, r) => s + (r.tries || 1), 0) },
  };
}
/**
 * Zorlanılan konular için: ritmin her zorluğu (nokta, sus, senkop, bag, onaltilik) bu denemede başarıldı mı.
 * Başarı: o zorluğa ait bütün vuruşlar eşleşti, tam puan aldı ve noktalı ritim eşit vurulmadı. → [{ rkey: 'ritim:nokta', ok }]
 */
export function rhythmWeakResults(rh, score) {
  const feat = rhythmFeatureNotes(rh);
  return Object.entries(feat).map(([f, idx]) => ({
    rkey: `ritim:${f}`,
    ok: idx.every((i) => { const x = score.notes[i]; return x?.matched && (x.rhythm == null || x.rhythm >= 1) && !x.flags.includes('dottedEven'); }),
  }));
}

/** Birleştirilmiş yapılandırmayı denetler; hata listesi döner (boş = geçerli) */
export function validateConfig(cfg) {
  const errs = [];
  const num = (v, lo, hi, name) => {
    if (typeof v !== 'number' || !Number.isFinite(v) || v < lo || v > hi) errs.push(`${name}: ${lo}–${hi} arasında olmalı`);
  };
  const oneOf = (v, list, name) => { if (!list.includes(v)) errs.push(`${name}: ${list.join(' | ')} olmalı`); };
  // Seviyenin isteğe bağlı MIX'i (istek-7): { LV: üst kalıp seviyesi 1–2, MIN–MAX: bu kalıplardan ölçü sayısı }
  const mixCheck = (X, p) => {
    if (X === undefined || X === null) return;
    if (!isPlainObject(X) || ![1, 2].includes(X.LV) || !Number.isInteger(X.MIN) || !Number.isInteger(X.MAX) || X.MIN < 0 || X.MAX > 8 || X.MIN > X.MAX) errs.push(`${p}.MIX: { LV: 1–2, MIN ≤ MAX (0–8) } olmalı`);
  };

  num(cfg.TOLERANCE_CENTS, 1, 200, 'TOLERANCE_CENTS');
  num(cfg.WARNING_CENTS, 1, 600, 'WARNING_CENTS');
  if (cfg.WARNING_CENTS < cfg.TOLERANCE_CENTS) errs.push('WARNING_CENTS, TOLERANCE_CENTS değerinden küçük olamaz');
  num(cfg.SUSTAIN_TIME_MS, 20, 10000, 'SUSTAIN_TIME_MS');
  num(cfg.SUSTAIN_DROPOUT_GRACE_MS, 0, 1000, 'SUSTAIN_DROPOUT_GRACE_MS');
  num(cfg.A4_HZ, 380, 480, 'A4_HZ');
  for (const k of KINDS) num(cfg.QUESTION_COUNTS?.[k], 0, 100, `QUESTION_COUNTS.${k}`);
  num(cfg.REGISTER?.minMidi, 21, 108, 'REGISTER.minMidi');
  num(cfg.REGISTER?.maxMidi, 21, 108, 'REGISTER.maxMidi');
  if (!(cfg.REGISTER?.maxMidi > cfg.REGISTER?.minMidi)) errs.push('REGISTER: üst sınır alt sınırdan büyük olmalı');
  oneOf(cfg.OCTAVE_MODE, ['anchored', 'free', 'off'], 'OCTAVE_MODE');
  oneOf(cfg.QUESTION_ORDER, ['grouped', 'shuffled'], 'QUESTION_ORDER');
  oneOf(cfg.EXAM?.REVEAL_NOTE_NAMES, ['after', 'end', 'session', 'always', 'never'], 'EXAM.REVEAL_NOTE_NAMES');
  num(cfg.EXAM?.QUESTION_TIME_LIMIT_S, 0, 3600, 'EXAM.QUESTION_TIME_LIMIT_S');
  num(cfg.EXAM?.NEXT_QUESTION_DELAY_MS, 0, 20000, 'EXAM.NEXT_QUESTION_DELAY_MS');
  oneOf(cfg.SPELLING?.SINGLE_NOTE_ACCIDENTALS, ['mixed', 'sharp', 'flat'], 'SPELLING.SINGLE_NOTE_ACCIDENTALS');
  num(cfg.CHORD_RULES?.SET_SIZE, 1, 100, 'CHORD_RULES.SET_SIZE');
  num(cfg.CHORD_RULES?.MAX_ALTERED_PER_SET, 0, 100, 'CHORD_RULES.MAX_ALTERED_PER_SET');
  num(cfg.CHORD_RULES?.ALTERED_CHANCE, 0, 1, 'CHORD_RULES.ALTERED_CHANCE');
  for (const v of INVERSIONS) num(cfg.CHORD_RULES?.INVERSIONS?.[v.key], 0, 10, `CHORD_RULES.INVERSIONS.${v.key}`);
  if (!INVERSIONS.some((v) => cfg.CHORD_RULES?.INVERSIONS?.[v.key] > 0)) errs.push('CHORD_RULES.INVERSIONS: en az bir akor durumunun ağırlığı 0\'dan büyük olmalı');
  oneOf(cfg.SING_ORDER, ['bass', 'root'], 'SING_ORDER');
  num(cfg.PRACTICE?.DRILL_CHUNK, 3, 50, 'PRACTICE.DRILL_CHUNK');
  num(cfg.WEAK?.SLOW_MS, 500, 60000, 'WEAK.SLOW_MS');
  num(cfg.WEAK?.BIAS_CENTS, 1, 100, 'WEAK.BIAS_CENTS');
  num(cfg.WEAK?.CLEAR_STREAK, 1, 10, 'WEAK.CLEAR_STREAK');
  num(cfg.WEAK?.SHARE, 0, 1, 'WEAK.SHARE');
  num(cfg.WEAK?.MAX_ITEMS, 1, 50, 'WEAK.MAX_ITEMS');
  num(cfg.WEAK?.FOCUS_COUNT, 1, 50, 'WEAK.FOCUS_COUNT');
  for (const id of SHORTCUT_ACTIONS) {
    const k = cfg.SHORTCUTS?.[id];
    if (typeof k !== 'string' || k.length > 20) errs.push(`SHORTCUTS.${id}: tuş adı (en fazla 20 karakter) olmalı; boş = kısayol yok`);
  }
  num(cfg.SHORTCUT_END_CONFIRM_MS, 500, 5000, 'SHORTCUT_END_CONFIRM_MS');
  for (const id of Object.keys(cfg.CHORD_RULES?.MAIN_WEIGHTS || {})) {
    if (TYPE_BY_ID[id]?.kind !== 'chord') errs.push(`CHORD_RULES.MAIN_WEIGHTS: bilinmeyen akor "${id}"`);
  }
  for (const id of cfg.CHORD_RULES?.ALTERED_TYPES || []) {
    if (TYPE_BY_ID[id]?.kind !== 'chord') errs.push(`CHORD_RULES.ALTERED_TYPES: bilinmeyen akor "${id}"`);
  }
  for (const id of cfg.INTERVAL_RULES?.POOL || []) {
    if (TYPE_BY_ID[id]?.kind !== 'interval') errs.push(`INTERVAL_RULES.POOL: bilinmeyen aralık "${id}"`);
  }
  num(cfg.SCORING?.REPLAY_PENALTY, 0, 1, 'SCORING.REPLAY_PENALTY');
  oneOf(cfg.PITCH?.ALGORITHM, ['YIN', 'MPM'], 'PITCH.ALGORITHM');
  if (!(cfg.PITCH?.FFT_SIZE === 'auto' || [1024, 2048, 4096, 8192, 16384].includes(cfg.PITCH?.FFT_SIZE))) {
    errs.push('PITCH.FFT_SIZE: "auto" ya da 1024 / 2048 / 4096 / 8192 / 16384 olmalı');
  }
  num(cfg.PITCH?.YIN_THRESHOLD, 0.01, 0.9, 'PITCH.YIN_THRESHOLD');
  num(cfg.PITCH?.YIN_ADAPTIVE_K, 0, 0.99, 'PITCH.YIN_ADAPTIVE_K');
  num(cfg.PITCH?.MIN_CLARITY, 0, 1, 'PITCH.MIN_CLARITY');
  num(cfg.PITCH?.WORKLET_HOP, 128, 4096, 'PITCH.WORKLET_HOP');
  const MM = cfg.MELODY || {};
  num(MM.PLAY_COUNT, 1, 6, 'MELODY.PLAY_COUNT');
  num(MM.REPLAYS, 0, 3, 'MELODY.REPLAYS');
  num(MM.EXAM_COUNT, 0, 20, 'MELODY.EXAM_COUNT');
  oneOf(MM.EXAM_LEVEL, MELODY_LEVELS, 'MELODY.EXAM_LEVEL');
  oneOf(MM.LEVEL, MELODY_LEVELS, 'MELODY.LEVEL');
  if (!Array.isArray(MM.MODES) || !MM.MODES.length || MM.MODES.some((m) => !MELODY_MODES.includes(m))) errs.push(`MELODY.MODES: ${MELODY_MODES.join(' | ')} listesi olmalı`);
  num(MM.TEMPO_MIN, 40, 160, 'MELODY.TEMPO_MIN');
  num(MM.TEMPO_MAX, 40, 160, 'MELODY.TEMPO_MAX');
  if (MM.TEMPO_MAX < MM.TEMPO_MIN) errs.push('MELODY.TEMPO_MAX, TEMPO_MIN değerinden küçük olamaz');
  num(MM.MIN_STEP_RATIO, 0, 1, 'MELODY.MIN_STEP_RATIO');
  for (const k of ['CHORD_S', 'CHORD_GAP_S', 'BETWEEN_S']) num(MM[k], 0, 10, `MELODY.${k}`);
  num(MM.LEGATO, 0.3, 1, 'MELODY.LEGATO');
  num(MM.END_SILENCE_MS, 300, 10000, 'MELODY.END_SILENCE_MS');
  num(MM.MAX_SING_FACTOR, 1, 10, 'MELODY.MAX_SING_FACTOR');
  num(MM.START_TIMEOUT_MS, 2000, 120000, 'MELODY.START_TIMEOUT_MS');
  for (const k of ['MIN_NOTE_MS', 'GAP_MS', 'CHANGE_MS']) num(MM[k], 0, 1000, `MELODY.${k}`);
  num(MM.DIP_DB, 0, 40, 'MELODY.DIP_DB');
  num(MM.SPLIT_CENTS, 20, 300, 'MELODY.SPLIT_CENTS');
  num(MM.WEIGHT_PITCH, 0, 1, 'MELODY.WEIGHT_PITCH');
  num(MM.PITCH_FULL_CENTS, 0, 200, 'MELODY.PITCH_FULL_CENTS');   // 0 = sarı bandı izle
  num(MM.PITCH_PARTIAL_CENTS, 1, 300, 'MELODY.PITCH_PARTIAL_CENTS');
  if (MM.PITCH_PARTIAL_CENTS < melodyFullCents(MM, cfg)) errs.push('MELODY.PITCH_PARTIAL_CENTS, tam puan sınırından (PITCH_FULL_CENTS ya da sarı bant) küçük olamaz');
  num(MM.RHYTHM_FULL, 0, 2, 'MELODY.RHYTHM_FULL');
  num(MM.RHYTHM_PARTIAL, 0, 2, 'MELODY.RHYTHM_PARTIAL');
  if (MM.RHYTHM_PARTIAL < MM.RHYTHM_FULL) errs.push('MELODY.RHYTHM_PARTIAL, RHYTHM_FULL değerinden küçük olamaz');
  num(MM.TEMPO_INFO, 0, 2, 'MELODY.TEMPO_INFO');
  num(MM.TREND, 0, 2, 'MELODY.TREND');
  num(MM.FEEDBACK_MAX, 1, 10, 'MELODY.FEEDBACK_MAX');
  // Ezgi v2 (istek-5)
  if (!['v1', 'v2'].includes(MM.ENGINE)) errs.push("MELODY.ENGINE: 'v1' ya da 'v2' olmalı");
  const V2 = MM.V2 || {};
  for (const lv of MELODY_LEVELS) {
    const L = V2.LEVELS?.[lv], p = `MELODY.V2.LEVELS.${lv}`;
    if (!isPlainObject(L)) { errs.push(`${p}: eksik`); continue; }
    const pair = (v, lo, hi, name) => { if (!Array.isArray(v) || v.length !== 2 || !v.every((x) => Number.isInteger(x) && x >= lo && x <= hi) || v[0] > v[1]) errs.push(`${p}.${name}: [en az, en çok] (${lo}–${hi}) olmalı`); };
    pair(L.MEASURES, 1, 8, 'MEASURES');
    pair(L.NOTES, 2, 32, 'NOTES');
    if (!Array.isArray(L.METERS) || !L.METERS.length || L.METERS.some((m) => !METERS[m])) errs.push(`${p}.METERS: ${Object.keys(METERS).join(' | ')} listesi olmalı`);
    if (!Array.isArray(L.MODES) || !L.MODES.length || L.MODES.some((m) => !MELODY_MODES.includes(m))) errs.push(`${p}.MODES: ${MELODY_MODES.join(' | ')} listesi olmalı`);
    num(L.MAX_LEAP, 1, 5, `${p}.MAX_LEAP`);
    num(L.AMBITUS, 2, 9, `${p}.AMBITUS`);
    num(L.ARPEGGIO, 0, 1, `${p}.ARPEGGIO`);
    if (L.RHYTHM_LV !== undefined) num(L.RHYTHM_LV, 0, 2, `${p}.RHYTHM_LV`);
    mixCheck(L.MIX, p);
  }
  for (const key of ['major', 'minor']) {
    const list = V2.PROGRESSIONS?.[key];
    if (!Array.isArray(list) || !list.length) { errs.push(`MELODY.V2.PROGRESSIONS.${key}: en az bir yürüyüş olmalı`); continue; }
    list.forEach((pr, i) => {
      if (!Array.isArray(pr?.CHORDS) || pr.CHORDS.length < 3 || pr.CHORDS.some((c) => !(c in ROMAN_ROOT)) || pr.CHORDS.at(-2) !== 'V' || ROMAN_ROOT[pr.CHORDS.at(-1)] !== 0 || ROMAN_ROOT[pr.CHORDS[0]] !== 0)
        errs.push(`MELODY.V2.PROGRESSIONS.${key}[${i}]: tonikle başlayıp V–I ile biten romen rakamları olmalı`);
    });
  }
  for (const [meter, list] of Object.entries(V2.RHYTHMS || {})) {
    if (!METERS[meter] || !Array.isArray(list)) { errs.push(`MELODY.V2.RHYTHMS.${meter}: bilinmeyen ölçü`); continue; }
    list.forEach((r, i) => { if (!parseRhythm(r?.R, METERS[meter].len)) errs.push(`MELODY.V2.RHYTHMS.${meter}[${i}]: "${r?.R}" ölçüyü tam doldurmuyor ya da biçimi bozuk`); });
  }
  num(V2.SEQUENCE_P, 0, 1, 'MELODY.V2.SEQUENCE_P');
  num(MM.REPERTOIRE_RATIO, 0, 1, 'MELODY.REPERTOIRE_RATIO');
  num(MM.INTERVAL_CREDIT, 0, 1, 'MELODY.INTERVAL_CREDIT');
  if (typeof MM.RECORD !== 'boolean') errs.push('MELODY.RECORD: açık/kapalı olmalı');
  if (!Array.isArray(MM.SPEEDS) || !MM.SPEEDS.length || MM.SPEEDS.length > 5 || MM.SPEEDS.some((x) => !(x >= 0.25 && x <= 1.5))) errs.push('MELODY.SPEEDS: 1–5 katsayı, her biri 0,25–1,5');
  if (!Array.isArray(MM.APPROVED_IDS) || MM.APPROVED_IDS.some((x) => typeof x !== 'string' || x.length > 80)) errs.push('MELODY.APPROVED_IDS: kayıt kimliklerinin listesi olmalı');
  // Ritim tekrarı (istek-6)
  const RR = cfg.RHYTHM || {};
  if (typeof RR.ENABLED !== 'boolean') errs.push('RHYTHM.ENABLED: açık/kapalı olmalı');
  if (typeof cfg.UI?.YENI_DUZEN !== 'boolean') errs.push('UI.YENI_DUZEN: açık/kapalı olmalı');
  oneOf(RR.LEVEL, RHYTHM_LEVELS, 'RHYTHM.LEVEL');
  oneOf(RR.EXAM_LEVEL, RHYTHM_LEVELS, 'RHYTHM.EXAM_LEVEL');
  for (const lv of RHYTHM_LEVELS) {
    const L = RR.LEVELS?.[lv], p = `RHYTHM.LEVELS.${lv}`;
    if (!isPlainObject(L)) { errs.push(`${p}: eksik`); continue; }
    if (!Number.isInteger(L.MEASURES) || L.MEASURES < 1 || L.MEASURES > 8) errs.push(`${p}.MEASURES: 1–8 tam sayı olmalı`);
    num(L.LV, 0, 2, `${p}.LV`);
    mixCheck(L.MIX, p);
    if (L.MAX_REPEAT !== undefined) num(L.MAX_REPEAT, 1, 8, `${p}.MAX_REPEAT`);
    if (!Array.isArray(L.METERS) || !L.METERS.length || L.METERS.some((m) => !METERS[m])) errs.push(`${p}.METERS: ${Object.keys(METERS).join(' | ')} listesi olmalı`);
    else if (!L.METERS.some((m) => (MM.V2?.RHYTHMS?.[m] || []).some((r) => (r.LV ?? 0) <= L.LV))) errs.push(`${p}: bu ölçüler ve kalıp seviyesi için MELODY.V2.RHYTHMS'te kalıp yok`);
  }
  num(RR.MAX_REPEAT, 1, 8, 'RHYTHM.MAX_REPEAT');
  num(RR.TEMPO_MIN, 40, 160, 'RHYTHM.TEMPO_MIN');
  num(RR.TEMPO_MAX, 40, 160, 'RHYTHM.TEMPO_MAX');
  if (RR.TEMPO_MAX < RR.TEMPO_MIN) errs.push('RHYTHM.TEMPO_MAX, TEMPO_MIN değerinden küçük olamaz');
  num(RR.PLAY_COUNT, 1, 5, 'RHYTHM.PLAY_COUNT');
  num(RR.EXAM_PLAY_COUNT, 1, 5, 'RHYTHM.EXAM_PLAY_COUNT');
  num(RR.REPLAYS, 0, 3, 'RHYTHM.REPLAYS');
  num(RR.EXAM_COUNT, 0, 20, 'RHYTHM.EXAM_COUNT');
  oneOf(RR.SOUND, ['blok', 'piyano'], 'RHYTHM.SOUND');
  if (typeof RR.TAP_SOUND !== 'boolean') errs.push('RHYTHM.TAP_SOUND: açık/kapalı olmalı');
  num(RR.VIBRATE_MS, 0, 100, 'RHYTHM.VIBRATE_MS');
  num(RR.END_SILENCE_MS, 500, 10000, 'RHYTHM.END_SILENCE_MS');
  num(RR.START_TIMEOUT_MS, 2000, 120000, 'RHYTHM.START_TIMEOUT_MS');
  num(RR.RHYTHM_FULL, 0, 2, 'RHYTHM.RHYTHM_FULL');
  num(RR.RHYTHM_PARTIAL, 0, 2, 'RHYTHM.RHYTHM_PARTIAL');
  if (RR.RHYTHM_PARTIAL < RR.RHYTHM_FULL) errs.push('RHYTHM.RHYTHM_PARTIAL, RHYTHM_FULL değerinden küçük olamaz');
  num(RR.EXTRA_PENALTY, 0, 50, 'RHYTHM.EXTRA_PENALTY');
  num(RR.TEMPO_INFO, 0, 2, 'RHYTHM.TEMPO_INFO');
  num(RR.TREND, 0, 2, 'RHYTHM.TREND');
  num(RR.FEEDBACK_MAX, 1, 10, 'RHYTHM.FEEDBACK_MAX');
  num(cfg.PITCH?.AUTO_GATE?.MEASURE_MS, 100, 3000, 'PITCH.AUTO_GATE.MEASURE_MS');
  num(cfg.PITCH?.AUTO_GATE?.MARGIN_DB, 0, 30, 'PITCH.AUTO_GATE.MARGIN_DB');
  num(cfg.PITCH?.AUTO_GATE?.MIN_DB, -90, -10, 'PITCH.AUTO_GATE.MIN_DB');
  num(cfg.PITCH?.AUTO_GATE?.MAX_DB, -90, -10, 'PITCH.AUTO_GATE.MAX_DB');
  if (cfg.PITCH?.AUTO_GATE?.MAX_DB < cfg.PITCH?.AUTO_GATE?.MIN_DB) errs.push('PITCH.AUTO_GATE: üst sınır alt sınırdan küçük olamaz');
  num(cfg.PITCH?.MOBILE?.MIN_CLARITY, 0, 1, 'PITCH.MOBILE.MIN_CLARITY');
  num(cfg.PITCH?.MOBILE?.MEDIAN_FRAMES, 1, 9, 'PITCH.MOBILE.MEDIAN_FRAMES');
  num(cfg.PITCH?.MOBILE?.SUSTAIN_DROPOUT_GRACE_MS, 0, 1000, 'PITCH.MOBILE.SUSTAIN_DROPOUT_GRACE_MS');
  num(cfg.PITCH?.MEDIAN_FRAMES, 1, 15, 'PITCH.MEDIAN_FRAMES');
  num(cfg.PITCH?.MIN_FREQ, 20, 500, 'PITCH.MIN_FREQ');
  num(cfg.PITCH?.MAX_FREQ, 200, 4000, 'PITCH.MAX_FREQ');
  if (!(cfg.PITCH?.MAX_FREQ > cfg.PITCH?.MIN_FREQ)) errs.push('PITCH: MAX_FREQ, MIN_FREQ değerinden büyük olmalı');
  num(cfg.PITCH?.NOISE_GATE_DB, -100, 0, 'PITCH.NOISE_GATE_DB');
  oneOf(cfg.AUDIO?.INSTRUMENT, ['piano', 'synth'], 'AUDIO.INSTRUMENT');
  num(cfg.AUDIO?.CHORD_DURATION_S, 0.2, 10, 'AUDIO.CHORD_DURATION_S');
  num(cfg.AUDIO?.MELODIC_NOTE_S, 0.1, 5, 'AUDIO.MELODIC_NOTE_S');
  num(cfg.AUDIO?.MELODIC_GAP_S, 0, 3, 'AUDIO.MELODIC_GAP_S');
  num(cfg.AUDIO?.BOTH_PAUSE_S, 0, 5, 'AUDIO.BOTH_PAUSE_S');
  oneOf(cfg.AUDIO?.PRACTICE_PLAYBACK, PLAYBACK_MODES, 'AUDIO.PRACTICE_PLAYBACK');
  if (typeof cfg.AUDIO?.MOBILE_FIX !== 'boolean') errs.push('AUDIO.MOBILE_FIX: true | false olmalı');
  oneOf(cfg.AUDIO?.DUPLEX, DUPLEX_MODES, 'AUDIO.DUPLEX');
  num(cfg.AUDIO?.REOPEN_SETTLE_MS, 0, 3000, 'AUDIO.REOPEN_SETTLE_MS');
  num(cfg.AUDIO?.VOLUME, 0.1, 2, 'AUDIO.VOLUME');
  num(cfg.AUDIO?.MOBILE_MASTER_GAIN, 0.05, 1.5, 'AUDIO.MOBILE_MASTER_GAIN');
  num(cfg.AUDIO?.MOBILE_PIANO_DB, -30, 6, 'AUDIO.MOBILE_PIANO_DB');
  num(cfg.AUDIO?.LIMITER?.THRESHOLD_DB, -30, 0, 'AUDIO.LIMITER.THRESHOLD_DB');
  num(cfg.AUDIO?.LIMITER?.KNEE_DB, 0, 40, 'AUDIO.LIMITER.KNEE_DB');
  num(cfg.AUDIO?.LIMITER?.RATIO, 1, 20, 'AUDIO.LIMITER.RATIO');
  num(cfg.AUDIO?.LIMITER?.ATTACK_S, 0, 1, 'AUDIO.LIMITER.ATTACK_S');
  num(cfg.AUDIO?.LIMITER?.RELEASE_S, 0, 1, 'AUDIO.LIMITER.RELEASE_S');
  oneOf(cfg.EXAM?.PLAYBACK, PLAYBACK_MODES, 'EXAM.PLAYBACK');
  num(cfg.AUDIO?.PIANO?.SAMPLE_EVERY, 1, 12, 'AUDIO.PIANO.SAMPLE_EVERY');
  num(cfg.UI?.CONTOUR_SECONDS, 1, 30, 'UI.CONTOUR_SECONDS');
  num(cfg.UI?.CONTOUR_RANGE_CENTS, 20, 1200, 'UI.CONTOUR_RANGE_CENTS');
  num(cfg.UI?.COACH_INTERVAL_MS, 1000, 60000, 'UI.COACH_INTERVAL_MS');
  num(cfg.UI?.COACH_FAR_CENTS, 30, 600, 'UI.COACH_FAR_CENTS');
  num(cfg.UI?.COACH_FONT_PX, 12, 40, 'UI.COACH_FONT_PX');
  oneOf(cfg.UI?.VIEW_MODE, VIEW_MODES, 'UI.VIEW_MODE');
  oneOf(cfg.UI?.THEME, THEMES, 'UI.THEME');
  oneOf(cfg.UI?.VIEW_MODE_MOBILE, VIEW_MODES, 'UI.VIEW_MODE_MOBILE');
  oneOf(cfg.UI?.COLOR_MODE, COLOR_MODES, 'UI.COLOR_MODE');
  const L = cfg.LAYOUT;                                          // düzen (yeni tema)
  oneOf(L?.PANEL_SIDE, PANEL_SIDES, 'LAYOUT.PANEL_SIDE');
  num(L?.PANEL_MIN, 200, 600, 'LAYOUT.PANEL_MIN');
  num(L?.PANEL_WIDTH, 200, 1600, 'LAYOUT.PANEL_WIDTH');
  if (L?.PANEL_WIDTH < L?.PANEL_MIN) errs.push('LAYOUT.PANEL_WIDTH, LAYOUT.PANEL_MIN değerinden küçük olamaz');
  num(L?.PANEL_MAX_FRAC, 0.2, 0.8, 'LAYOUT.PANEL_MAX_FRAC');
  num(L?.WORKSPACE_MIN, 300, 1200, 'LAYOUT.WORKSPACE_MIN');
  num(L?.STAFF_HEIGHT, ...STAFF_HEIGHT_RANGE, 'LAYOUT.STAFF_HEIGHT');
  num(L?.KEY_STEP, 2, 100, 'LAYOUT.KEY_STEP');
  oneOf(L?.FONT_SCALE, Object.keys(FONT_SCALES), 'LAYOUT.FONT_SCALE');
  oneOf(L?.DENSITY, DENSITIES, 'LAYOUT.DENSITY');
  for (const [k, names] of Object.entries(L?.ORDER || {})) {
    if (!LAYOUT_CARDS[k]) { errs.push(`LAYOUT.ORDER.${k}: bilinmeyen kap`); continue; }
    if (!Array.isArray(names) || names.some((n) => !LAYOUT_CARDS[k].includes(n))) errs.push(`LAYOUT.ORDER.${k}: yalnız ${LAYOUT_CARDS[k].join(', ')}`);
  }
  num(cfg.HISTORY?.MAX_ENTRIES, 1, 1000, 'HISTORY.MAX_ENTRIES');
  for (const [p, v] of textLeaves(cfg.TEXTS)) {                // arayüz adları: boş olamaz, uzunluk sınırı
    if (typeof v !== 'string' || !v.trim()) errs.push(`TEXTS.${p}: ad boş olamaz`);
    else if (v.length > textMaxLen(p)) errs.push(`TEXTS.${p}: en fazla ${textMaxLen(p)} karakter`);
  }
  // Uygulanabilirlik: bu ayarlarla bir oturum gerçekten üretilebiliyor mu? (dar register vb. burada yakalanır)
  if (!errs.length) {
    try { generateSession(cfg, mulberry32(1)); }
    catch (err) { errs.push(err.message); }
  }
  return errs;
}
