// Solfej Lab — js/duzen.js
// Düzen (yalnız yeni temada; istek-4 A1):
//  • Geniş ekranda (≥ 1100 px) çalışma alanı ile seçenekler paneli arasındaki tutamak: sürükle (fare / dokunmatik,
//    pointer olayları), klavye (odaktayken ←/→, Shift ile 4 kat), çift tıklama → varsayılan genişlik
//  • Porte/grafik alanının alt kenarındaki tutamak: yükseklik (↑/↓)
//  • Ayarlar → Görünüm → "Düzen": panel sağda/solda, panel genişliği, porte yüksekliği, yazı boyutu, yoğunluk,
//    yönlendirme yazısı boyutu, "Düzeni sıfırla"
//  • Kişinin düzeni tarayıcıda (solfejlab.layout.v1); CONFIG.LAYOUT (ayarlar.json) yalnız varsayılan
//  • Geliştirici sitesi: "Düzen düzenleme modu" — kartlar sürükle-bırak (ya da odakta ↑/↓) ile sıralanır; sıra ve panel
//    genişliği CONFIG.LAYOUT'a yazılır, "Yayın ayarlarını indir" ile ayarlar.json'a girer
// Klasik temada hiçbir şey uygulanmaz (applyLayout temizler). Görünüm kuralları css/tema-yeni.css → "istek-4 A1".

import { CONFIG, IS_DEV } from './config.js';
import { FONT_SCALES, LAYOUT_CARDS, STAFF_HEIGHT_RANGE, clamp, deepMerge, effectiveLayout, isYeniTema, normalizeLayoutPrefs, panelWidthBounds, resolveColorMode } from './pure.js';
import { T, applyOverrides, configOverrides, setTextKey, storageGet, storageRemove, storageSet } from './settings.js';
import { el, setText } from './ui.js';
import { refreshCanvasColors } from './staff.js';
import { isWide } from './yeni.js';

const $ = (id) => document.getElementById(id);
export const LAYOUT_KEY = 'solfejlab.layout.v1';     // geliştirici sitesinde solfejlab.dev.layout.v1
let prefs = { v: 1 };
export let editMode = false;

export function loadLayoutPrefs() { prefs = normalizeLayoutPrefs(storageGet(LAYOUT_KEY, null)); }
export const layoutPrefs = () => ({ ...prefs });
/** Etkin düzen: CONFIG.LAYOUT + kişinin değiştirdikleri */
export const currentLayout = () => effectiveLayout(CONFIG.LAYOUT, prefs);
const zoomOf = () => FONT_SCALES[currentLayout().fontScale] ?? 1;
const activeSection = () => document.querySelector('#sec-exam:not([hidden]), #sec-practice:not([hidden])');

/** Kişisel düzeni kaydeder (null → o alan varsayılana döner) */
function savePrefs(patch) {
  const next = { ...prefs, ...patch };
  for (const [k, v] of Object.entries(patch)) if (v == null) delete next[k];
  prefs = normalizeLayoutPrefs(next);
  if (Object.keys(prefs).length > 1) storageSet(LAYOUT_KEY, prefs); else storageRemove(LAYOUT_KEY);
}
/** Geliştirici düzenleme modu: değer CONFIG.LAYOUT'a (yayın ayarı) yazılır; aynı alandaki kişisel değer silinir */
function publish(patch, prefKeys = []) {
  if (prefKeys.length) savePrefs(Object.fromEntries(prefKeys.map((k) => [k, null])));
  const r = applyOverrides(deepMerge(configOverrides, { LAYOUT: patch }));
  if (!r.ok) console.warn('[düzen]', r.errors.join(' · '));
}
/** Değişikliği kaydeder: düzenleme modunda yayın ayarına, yoksa kişisel düzene */
function commit(prefKey, cfgKey, value) {
  if (editMode && IS_DEV) publish({ [cfgKey]: value }, [prefKey]);
  else { savePrefs({ [prefKey]: value }); applyLayout(); }
  renderLayoutControls();
}

// ── Panel genişliği ──
/** Etkin bölümdeki sınırlar (ölçeksiz CSS pikseli) */
function widthBounds() {
  const z = zoomOf(), sec = activeSection();
  const avail = (sec ? sec.getBoundingClientRect().width : window.innerWidth) / z;
  return panelWidthBounds(avail, window.innerWidth / z, CONFIG.LAYOUT);
}
const shownWidth = (w) => { const b = widthBounds(); return Math.round(clamp(w, b.min, b.max)); };
let liveWidth = 0;
function setLiveWidth(w) {
  liveWidth = shownWidth(w);
  document.documentElement.style.setProperty('--panel-w', `${liveWidth}px`);
  const h = $('panelResizer'), b = widthBounds();
  h.setAttribute('aria-valuenow', String(liveWidth));
  h.setAttribute('aria-valuemin', String(b.min));
  h.setAttribute('aria-valuemax', String(b.max));
}
export const panelWidthNow = () => liveWidth;

/** Düzeni sayfaya uygular (açılışta, ayar ve tema değişince, bölüm değişince, ekran boyutu değişince) */
export function applyLayout() {
  const root = document.documentElement, st = root.style;
  if (!isYeniTema()) {                                 // klasik: hiçbir iz kalmaz
    for (const v of ['--panel-w', '--staff-h', '--ui-zoom', '--ws-min']) st.removeProperty(v);
    delete root.dataset.panelSide;
    delete root.dataset.density;
    for (const n of document.querySelectorAll('[data-card]')) n.style.removeProperty('order');
    if (editMode) setEditMode(false);
    return;
  }
  const L = currentLayout();
  root.dataset.panelSide = L.side;
  root.dataset.density = L.density;
  st.setProperty('--ui-zoom', String(FONT_SCALES[L.fontScale] ?? 1));
  st.setProperty('--staff-h', `${L.staffHeight}px`);
  st.setProperty('--ws-min', `${CONFIG.LAYOUT.WORKSPACE_MIN}px`);
  applyOrder(L.order);
  placeResizer();
  setLiveWidth(L.panelWidth);
  const s = $('staffResizer');
  s.setAttribute('aria-valuenow', String(L.staffHeight));
  s.setAttribute('aria-valuemin', String(STAFF_HEIGHT_RANGE[0]));
  s.setAttribute('aria-valuemax', String(STAFF_HEIGHT_RANGE[1]));
}
/** Kart sırası: kabın içindeki kartlara CSS order (DOM taşınmaz; klasik düzen etkilenmez) */
function applyOrder(order) {
  for (const [box, names] of Object.entries(order)) {
    for (const c of document.querySelectorAll(`[data-cards="${box}"]`)) {
      names.forEach((n, i) => { for (const e of c.querySelectorAll(`[data-card="${n}"]`)) e.style.order = String(i + 1); });
    }
  }
}
/** Panel tutamağı etkin bölümde durur (bölüme göre konumlanır) */
export function placeResizer() {
  const h = $('panelResizer'), sec = activeSection();
  if (isYeniTema() && sec && h.parentNode !== sec) sec.prepend(h);
}

function bindPanelResizer() {
  const h = $('panelResizer');
  let drag = null;
  h.addEventListener('pointerdown', (e) => {
    if (!isYeniTema() || !isWide() || e.button > 0) return;
    e.preventDefault();
    h.setPointerCapture?.(e.pointerId);
    drag = { r: activeSection().getBoundingClientRect(), z: zoomOf(), side: currentLayout().side };
    document.documentElement.classList.add('resizing');
  });
  h.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const { r, z, side } = drag, half = 10 * z;          // tutamak çalışma alanı ile panel arasındaki boşluğun ortasında
    setLiveWidth(side === 'sag' ? (r.right - e.clientX - half) / z : (e.clientX - r.left - half) / z);
  });
  const end = () => {
    if (!drag) return;
    drag = null;
    document.documentElement.classList.remove('resizing');
    commit('panelWidth', 'PANEL_WIDTH', liveWidth);
  };
  h.addEventListener('pointerup', end);
  h.addEventListener('pointercancel', end);
  h.addEventListener('lostpointercapture', end);
  h.addEventListener('dblclick', resetPanelWidth);
  h.addEventListener('keydown', (e) => {
    const dir = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    if (!dir) return;
    e.preventDefault();
    e.stopPropagation();
    const step = CONFIG.LAYOUT.KEY_STEP * (e.shiftKey ? 4 : 1);
    const sign = currentLayout().side === 'sag' ? -dir : dir;   // panel sağdaysa ← paneli genişletir (tutamak sola gider)
    setLiveWidth(liveWidth + sign * step);
    commit('panelWidth', 'PANEL_WIDTH', liveWidth);
  });
}
/** Çift tıklama: varsayılan genişlik (kişisel değer silinir; düzenleme modunda kod varsayılanı) */
export function resetPanelWidth() {
  savePrefs({ panelWidth: null });
  applyLayout();
  renderLayoutControls();
}

// ── Porte yüksekliği ──
function setStaffHeight(hpx, save) {
  const v = Math.round(clamp(hpx, ...STAFF_HEIGHT_RANGE));
  document.documentElement.style.setProperty('--staff-h', `${v}px`);
  $('staffResizer').setAttribute('aria-valuenow', String(v));
  if (save) commit('staffHeight', 'STAFF_HEIGHT', v);
  return v;
}
function bindStaffResizer() {
  const h = $('staffResizer');
  let drag = null, last = 0;
  h.addEventListener('pointerdown', (e) => {
    if (!isYeniTema() || e.button > 0) return;
    e.preventDefault();
    h.setPointerCapture?.(e.pointerId);
    drag = { y: e.clientY, h0: currentLayout().staffHeight, z: zoomOf() };
    last = drag.h0;
    document.documentElement.classList.add('resizing-v');
  });
  h.addEventListener('pointermove', (e) => { if (drag) last = setStaffHeight(drag.h0 + (e.clientY - drag.y) / drag.z, false); });
  const end = () => {
    if (!drag) return;
    drag = null;
    document.documentElement.classList.remove('resizing-v');
    setStaffHeight(last, true);
  };
  h.addEventListener('pointerup', end);
  h.addEventListener('pointercancel', end);
  h.addEventListener('lostpointercapture', end);
  h.addEventListener('dblclick', () => { savePrefs({ staffHeight: null }); applyLayout(); renderLayoutControls(); });
  h.addEventListener('keydown', (e) => {
    const dir = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
    if (!dir) return;
    e.preventDefault();
    e.stopPropagation();
    setStaffHeight(currentLayout().staffHeight + dir * CONFIG.LAYOUT.KEY_STEP * (e.shiftKey ? 4 : 1), true);
  });
}

// ── Geliştirici: düzen düzenleme modu (kart sırası) ──
const CARD_LABEL = { notes: 'cardNotes', tuner: 'cardTuner', porte: 'cardStaff', oneri: 'cardCoach', sekme: 'cardTabs', kontrol: 'cardControls', ses: 'cardAudio' };
export function setEditMode(on) {
  on = !!on && IS_DEV && isYeniTema();
  editMode = on;
  document.documentElement.classList.toggle('layout-edit', on);
  for (const c of document.querySelectorAll('[data-card]')) {
    if (on) { c.dataset.cardLabel = T(CARD_LABEL[c.dataset.card]); if (!c.hasAttribute('tabindex')) { c.tabIndex = 0; c.dataset.cardTab = '1'; } }
    else { delete c.dataset.cardLabel; if (c.dataset.cardTab) { c.removeAttribute('tabindex'); delete c.dataset.cardTab; } }
  }
  const sw = $('layoutEditToggle');
  if (sw) sw.checked = on;
}
/** Kartın bulunduğu kap (kartın kendisi de kap olabilir: tuner) */
const boxOf = (card) => card.parentElement?.closest('[data-cards]');
/** Kaptaki görünen kartların sırası ve ekrandaki dikey orta noktaları */
function cardMids(box, names) {
  return names.map((n) => {
    const rs = [...box.querySelectorAll(`[data-card="${n}"]`)].map((e) => e.getBoundingClientRect()).filter((r) => r.height > 0);
    return rs.length ? { n, mid: (Math.min(...rs.map((r) => r.top)) + Math.max(...rs.map((r) => r.bottom))) / 2 } : { n, mid: NaN };
  });
}
function moveCard(boxName, name, toIndex) {
  const L = currentLayout(), list = L.order[boxName].filter((n) => n !== name);
  list.splice(clamp(toIndex, 0, list.length), 0, name);
  return list;
}
function bindReorder() {
  let drag = null;
  document.addEventListener('pointerdown', (e) => {
    if (!editMode || e.button > 0) return;
    const card = e.target.closest('[data-card]');
    if (!card || e.target.closest('input, select, textarea, .panel-resizer, .staff-resizer')) return;
    const box = boxOf(card);
    if (!box) return;
    drag = { card, box, boxName: box.dataset.cards, name: card.dataset.card, y: e.clientY, moved: false, order: null };
  }, true);
  document.addEventListener('pointermove', (e) => {
    if (!drag) return;
    if (!drag.moved && Math.abs(e.clientY - drag.y) < 6) return;
    drag.moved = true;
    e.preventDefault();
    for (const c of drag.box.querySelectorAll(`[data-card="${drag.name}"]`)) c.classList.add('dragging');
    const L = currentLayout();
    const others = cardMids(drag.box, L.order[drag.boxName]).filter((m) => m.n !== drag.name && Number.isFinite(m.mid));
    const before = others.findIndex((m) => e.clientY < m.mid);
    const list = others.map((m) => m.n);
    list.splice(before < 0 ? list.length : before, 0, drag.name);
    drag.order = [...list, ...L.order[drag.boxName].filter((n) => !list.includes(n))];   // gizli kartlar sonda
    applyOrder({ [drag.boxName]: drag.order });
  });
  const end = (e) => {
    if (!drag) return;
    const d = drag;
    drag = null;
    for (const c of document.querySelectorAll('.dragging')) c.classList.remove('dragging');
    if (d.moved) {
      e?.preventDefault?.();
      // Sürükleme sonrası tıklama (düğmeye bırakıldıysa) işlem başlatmasın
      window.addEventListener('click', (ev) => { ev.stopPropagation(); ev.preventDefault(); }, { capture: true, once: true });
      if (d.order) saveOrder(d.boxName, d.order);
    }
  };
  document.addEventListener('pointerup', end, true);
  document.addEventListener('pointercancel', end, true);
  // Klavye: kart odaktayken ↑/↓ sırayı değiştirir
  document.addEventListener('keydown', (e) => {
    if (!editMode || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    const card = document.activeElement?.closest?.('[data-card]');
    if (!card || document.activeElement !== card) return;
    const box = boxOf(card);
    if (!box) return;
    e.preventDefault();
    e.stopPropagation();
    const L = currentLayout(), list = L.order[box.dataset.cards];
    const i = list.indexOf(card.dataset.card) + (e.key === 'ArrowUp' ? -1 : 1);
    saveOrder(box.dataset.cards, moveCard(box.dataset.cards, card.dataset.card, i));
    card.focus({ preventScroll: true });
  }, true);
}
/** Sıra CONFIG.LAYOUT.ORDER'a (geliştirici yayın ayarı) yazılır */
function saveOrder(boxName, order) {
  publish({ ORDER: { ...currentLayout().order, [boxName]: order } });
  setEditMode(true);                                     // ayar değişince kart etiketleri yenilenir
}

// ── Ayarlar → Görünüm → "Düzen" (yalnız yeni temada görünür; değişiklik anında uygulanır) ──
let controls = null;
const segOf = (items, current, onPick) => {
  const box = el('div', 'seg-ctl');
  for (const [value, key] of items) {
    const b = el('button', null, T(key));
    b.type = 'button';
    b.dataset.text = key;
    b.dataset.value = value;
    b.setAttribute('aria-pressed', String(value === current));
    b.addEventListener('click', () => onPick(value));
    box.append(b);
  }
  return box;
};
const rangeOf = (min, max, step, onInput, onChange) => {
  const r = el('input');
  r.type = 'range';
  Object.assign(r, { min: String(min), max: String(max), step: String(step) });
  r.addEventListener('input', () => onInput(+r.value));
  r.addEventListener('change', () => onChange(+r.value));
  return r;
};
function row(labelKey, ctl, out) {
  const wrap = el('div', 'field layout-field');
  const lab = el('span', null, T(labelKey));
  lab.dataset.text = labelKey;
  const line = el('div', 'layout-line');
  line.append(ctl);
  if (out) line.append(out);
  wrap.append(lab, line);
  return wrap;
}
export function buildLayoutIntro() {
  const box = el('div', 'layout-box');
  box.id = 'layoutBox';
  loadLayoutPrefs();                                     // ayarlar formu bindLayout'tan önce kurulur
  const L = currentLayout();
  const side = segOf([['sag', 'layoutRight'], ['sol', 'layoutLeft']], L.side, (v) => commit('side', 'PANEL_SIDE', v));
  const wOut = el('span', 'mono muted');
  const width = rangeOf(CONFIG.LAYOUT.PANEL_MIN, 900, 10, (v) => { setLiveWidth(v); setText(wOut, `${liveWidth} px`); }, (v) => { setLiveWidth(v); commit('panelWidth', 'PANEL_WIDTH', liveWidth); });
  width.id = 'layoutWidth';
  const hOut = el('span', 'mono muted');
  const height = rangeOf(...STAFF_HEIGHT_RANGE, 10, (v) => { setStaffHeight(v, false); setText(hOut, `${v} px`); }, (v) => setStaffHeight(v, true));
  height.id = 'layoutStaffHeight';
  const font = segOf([['kucuk', 'fontSmall'], ['normal', 'fontNormal'], ['buyuk', 'fontLarge'], ['cokbuyuk', 'fontXL']], L.fontScale, (v) => commit('fontScale', 'FONT_SCALE', v));
  font.id = 'layoutFont';
  const dens = segOf([['siki', 'densTight'], ['normal', 'densNormal'], ['ferah', 'densRoomy']], L.density, (v) => commit('density', 'DENSITY', v));
  dens.id = 'layoutDensity';
  const cOut = el('span', 'mono muted');
  const coach = rangeOf(12, 40, 1, (v) => setText(cOut, `${v} px`), (v) => {
    const r = applyOverrides(deepMerge(configOverrides, { UI: { COACH_FONT_PX: v } }));
    if (!r.ok) console.warn('[düzen]', r.errors.join(' · '));
  });
  coach.id = 'layoutCoachFont';
  const reset = el('button', 'btn small ghost', T('btnLayoutReset'));
  reset.type = 'button';
  reset.id = 'layoutReset';
  reset.dataset.text = 'btnLayoutReset';
  reset.addEventListener('click', () => { prefs = { v: 1 }; storageRemove(LAYOUT_KEY); applyLayout(); renderLayoutControls(); });
  box.append(row('layoutSide', side), row('layoutPanelWidth', width, wOut), row('layoutStaffHeight', height, hOut),
    row('layoutFont', font), row('layoutDensity', dens), row('layoutCoachFont', coach, cOut));
  const actions = el('div', 'actions');
  actions.append(reset);
  box.append(actions);
  if (IS_DEV) {                                          // geliştirici: düzen düzenleme modu
    const lab = el('label', 'switch');
    const input = el('input');
    input.type = 'checkbox';
    input.id = 'layoutEditToggle';
    input.addEventListener('change', () => setEditMode(input.checked));
    const txt = el('span', 'switch-text');
    const name = el('span', null, T('layoutEditMode'));
    name.dataset.text = 'layoutEditMode';
    const hint = el('small', null, T('layoutEditNote'));
    hint.dataset.text = 'layoutEditNote';
    txt.append(name, hint);
    lab.append(input, el('span', 'track'), txt);
    box.append(lab);
  }
  controls = { side, width, wOut, height, hOut, font, dens, coach, cOut };
  renderLayoutControls();
  return box;
}
/** Düzen denetimlerini etkin değerlerle doldurur */
export function renderLayoutControls() {
  if (!controls) return;
  const L = currentLayout(), c = controls;
  const pick = (seg, v) => { for (const b of seg.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.value === v)); };
  pick(c.side, L.side);
  pick(c.font, L.fontScale);
  pick(c.dens, L.density);
  c.width.min = String(CONFIG.LAYOUT.PANEL_MIN);
  c.width.value = String(L.panelWidth);
  setText(c.wOut, `${L.panelWidth} px`);
  c.height.value = String(L.staffHeight);
  setText(c.hOut, `${L.staffHeight} px`);
  c.coach.value = String(CONFIG.UI.COACH_FONT_PX);
  setText(c.cOut, `${CONFIG.UI.COACH_FONT_PX} px`);
  const sw = $('layoutEditToggle');
  if (sw) sw.checked = editMode;
}

// ── Açık / koyu mod (istek-4 A2) ──
// <html data-color="acik|koyu">; 'sistem' cihazın tercihine uyar (değişince anında). Açılışta index.html'deki küçük betik
// aynı kaydı (solfejlab.boot.v1) okuyup modu sayfa çizilmeden uygular; klasikte kayıt silinir.
export const BOOT_KEY = 'solfejlab.boot.v1';
const mqDark = window.matchMedia?.('(prefers-color-scheme: dark)');
export const isDark = () => document.documentElement.dataset.color === 'koyu';
/** @returns {boolean} mod değiştiyse true (tuval renkleri yeniden okunmalı) */
export function applyColorMode() {
  const root = document.documentElement;
  if (!isYeniTema()) {
    const had = !!root.dataset.color;
    delete root.dataset.color;
    storageRemove(BOOT_KEY);
    return had;
  }
  const c = resolveColorMode(CONFIG.UI.COLOR_MODE, !!mqDark?.matches);
  const changed = root.dataset.color !== c;
  root.dataset.color = c;
  storageSet(BOOT_KEY, { theme: 'yeni', color: CONFIG.UI.COLOR_MODE });
  const t = $('colorBtnText');
  if (t) setTextKey(t, c === 'koyu' ? 'btnColorLight' : 'btnColorDark');
  const b = $('colorBtn');
  if (b) { b.title = T(c === 'koyu' ? 'btnColorLight' : 'btnColorDark'); b.setAttribute('aria-pressed', String(c === 'koyu')); }
  return changed;
}
/** Üst çubuktaki ay/güneş: etkin modun tersine geçer (kişisel ayar olarak saklanır) */
export function toggleColorMode() {
  const r = applyOverrides(deepMerge(configOverrides, { UI: { COLOR_MODE: isDark() ? 'acik' : 'koyu' } }));
  if (!r.ok) console.warn('[renk modu]', r.errors.join(' · '));
}

export function bindLayout() {
  loadLayoutPrefs();
  $('colorBtn').addEventListener('click', toggleColorMode);
  mqDark?.addEventListener?.('change', () => { if (applyColorMode()) refreshCanvasColors(); });
  bindPanelResizer();
  bindStaffResizer();
  bindReorder();
  let raf = 0;
  window.addEventListener('resize', () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (isYeniTema()) setLiveWidth(currentLayout().panelWidth); }); });
}
export { LAYOUT_CARDS };
