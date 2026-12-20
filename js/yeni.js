// Solfej Lab — js/yeni.js
// Yeni tema (CONFIG.UI.THEME = 'yeni') davranışları; klasik temada bu dosyanın hiçbir işlevi bir şey yapmaz.
//  • Ana ekran: doğrudan tek ses çalışması (Serbest çalışma bölümü "ana ekran" kipinde; büyük "▶ Çal")
//  • "Önceki testlerim": sağ altta küçük düğme, açılıp kapanan panel; "En iyin" satırı
//  • Zorlanılan konular: kayıt (solfejlab.zayif.v1), "Üzerinde çalıştıkların" satırı, "Bunları çalış"
//  • Yerleşim: geniş ekranda (≥ 1100 px) solda çalışma alanı, sağda seçenekler; telefon ve tablette tek sütun,
//    seçenekler ve bölümler "⋮" ile soldan açılan yan panelde. Öğeler kopyalanmaz, yerinden taşınır (placeYeniLayout);
//    klasik temada her şey özgün yerine döner.
// Görünüm farkları css/tema-yeni.css'te; burada yalnız davranış.

import { CONFIG } from './config.js';
import { bestExam, historyLine, isYeniTema, normalizeDrill, normalizeWeak, rhythmEnabled, updateWeak, weakItems } from './pure.js';
import { goSection } from './nav.js';
import { drillActive, el, examActive, mode, setText, starting } from './ui.js';
import { onStartDrill } from './app.js';
import { T, storageGet, storageSet } from './settings.js';
import { loadHistory } from './summary.js';
import { applyLayout } from './duzen.js';

const $ = (id) => document.getElementById(id);

// ── Ana ekran: tek ses ──
/** Ana ekran kipi mi? (yeni temada #ana-sayfa → Serbest çalışma bölümü, tek ses) */
// İşaret sayfanın kökünde (<html data-home>): dar ekranda seçenek paneli yan panele taşınsa da CSS bulur
export const isHome = () => isYeniTema() && document.documentElement.dataset.home === '1';
export function setHomeMode(on) {
  if (on) document.documentElement.dataset.home = '1';
  else delete document.documentElement.dataset.home;
}
/** Ana ekrandaki "▶ Çal": tek seslerden "durdurana kadar" alıştırma; cevap her sorudan sonra */
export function homeDrillDef() {
  return normalizeDrill({ kinds: ['single'], count: 0, reveal: 'end', playback: CONFIG.AUDIO.PRACTICE_PLAYBACK }, CONFIG);
}
export function onHomePlay() { onStartDrill(homeDrillDef()); }

// ── Zorlanılan konular ──
export const WEAK_KEY = 'solfejlab.zayif.v1';      // geliştirici sitesinde solfejlab.dev.zayif.v1 (storageKey)
export function loadWeak() { return normalizeWeak(storageGet(WEAK_KEY, null)); }
/** Oturum bitince (sınav ya da alıştırma): cevaplanan sorularla kayıt güncellenir */
export function recordWeak(sess) {
  if (!isYeniTema() || !sess) return;
  storageSet(WEAK_KEY, updateWeak(loadWeak(), sess.results, CONFIG));
  renderWeakLine();
}
/** Ritim tekrarı (istek-6): ritim zorluklarının sonuçları ([{ rkey, ok }]) zorlanılan konulara işlenir */
export function recordWeakItems(items) {
  if (!isYeniTema() || !items?.length) return;
  storageSet(WEAK_KEY, updateWeak(loadWeak(), items, CONFIG));
  renderWeakLine();
}
/** "Üzerinde çalıştıkların: Eksilmiş akor · Triton" + "Bunları çalış" (liste boşsa gizli) */
export function renderWeakLine() {
  if (!isYeniTema()) return;
  const items = weakItems(loadWeak());
  $('weakLine').hidden = !items.length;
  setText($('weakList'), items.slice(0, 4).map((i) => i.label).join(' · ') + (items.length > 4 ? ` · +${items.length - 4}` : ''));
}
/** "Bunları çalış": yalnız zorlanılan öğelerden alıştırma (cevap her sorudan sonra) */
export function onWeakPractice() {
  const all = weakItems(loadWeak());
  if (!all.length) return;
  const items = all.filter((i) => i.kind !== 'rhythm');   // ritim konuları ritim bölümünde çalışılır (orada daha sık gelir)
  if (!items.length) { if (rhythmEnabled()) goSection('ritim'); return; }
  const kinds = [...new Set(items.map((i) => i.kind))];
  const def = normalizeDrill({ kinds, count: CONFIG.WEAK.FOCUS_COUNT, reveal: 'end', playback: CONFIG.AUDIO.PRACTICE_PLAYBACK }, CONFIG);
  onStartDrill({ ...def, weakKeys: items.map((i) => i.key) });
}

// ── "Önceki testlerim" paneli ──
export function historyPopOpen() { return !$('historyPop').hidden; }
export function toggleHistoryPop(force) {
  const pop = $('historyPop'), fab = $('historyFab');
  const open = typeof force === 'boolean' ? force : pop.hidden;
  pop.hidden = !open;
  fab.setAttribute('aria-expanded', String(open));
  document.documentElement.classList.toggle('hist-open', open);   // telefonda tam ekran: arkadaki sayfa kaymaz
  if (open) { renderHistoryPop(); $('historyPopClose').focus({ preventScroll: true }); }
}
/** Liste: en yeni üstte, "6 Aralık 2026 · Sınav · 78/100"; üstte "En iyin: 92 · 3 Aralık" */
export function renderHistoryPop() {
  if (!isYeniTema()) return;
  const list = loadHistory();
  const best = bestExam(list, T('bestLabel'));
  const bestEl = $('bestLine');
  bestEl.hidden = !best;
  if (best) {
    const [label, rest] = best.text.split(': ');
    bestEl.replaceChildren(el('span', 'best-label', label), el('b', 'best-score', rest.split(' · ')[0]), el('span', 'best-date', rest.split(' · ').slice(1).join(' · ')));
  }
  $('histPopEmpty').hidden = list.length > 0;
  $('histPopList').replaceChildren(...[...list].sort((a, b) => b.at - a.at).map((h) => {
    const li = el('li', h.mode === 'drill' || h.mode === 'ezgi' || h.mode === 'ritim' ? 'drill' : null);
    setText(li, historyLine(h));
    return li;
  }));
}

// ── Yerleşim: seçenek paneli, ses ayarları ve bölümler ──
export const WIDE_QUERY = '(min-width: 1100px)';
const mqWide = window.matchMedia?.(WIDE_QUERY);
export const isWide = () => !!mqWide?.matches;
let anchors = null;                                 // özgün yerler (yorum düğümü): klasikte ya da geniş ekranda geri dönülür
function ensureAnchors() {
  if (anchors) return;
  const mark = (node, name) => { const c = document.createComment(name); node.before(c); return c; };
  anchors = {
    examPanel: mark($('examPanel'), 'examPanel'), practicePanel: mark($('practicePanel'), 'practicePanel'),
    menu: mark($('menuList'), 'menuList'), audio: mark(document.querySelector('.tuner .meter-row'), 'ses-ayarlari'),
  };
  anchors.meter = document.querySelector('.tuner .meter-row');
  anchors.audioRow = document.querySelector('.tuner .audio-row');
}
/** Açık bölümün seçenek paneli: Sınav → #examPanel, Serbest çalışma → #practicePanel, diğerleri → yok */
function activePanelId() {
  const sec = document.querySelector('main > .section:not([hidden])')?.id;
  return sec === 'sec-exam' ? 'examPanel' : sec === 'sec-practice' ? 'practicePanel' : null;
}
/**
 * Öğeleri temaya ve ekran genişliğine göre yerleştirir (bölüm değişince, tema değişince, genişlik eşiği aşılınca).
 *  yeni:   ses ayarları → çalışma alanının bulunduğu bölümün seçeneklerine; dar ekranda bölüm listesi ve açık bölümün
 *          seçenekleri yan panele
 *  klasik: hepsi özgün yerinde
 */
export function placeYeniLayout() {
  ensureAnchors();
  const yeni = isYeniTema(), narrow = yeni && !isWide();
  const slot = yeni && $(mode === 'exam' ? 'examAudioSlot' : 'practiceAudioSlot');
  if (slot) { if (anchors.audioRow.parentNode !== slot) slot.append(anchors.meter, anchors.audioRow); }
  else if (anchors.meter.previousSibling !== anchors.audio) anchors.audio.after(anchors.meter, anchors.audioRow);
  const act = activePanelId();
  for (const id of ['examPanel', 'practicePanel']) {
    const p = $(id);
    if (narrow && id === act) { if (p.parentNode !== $('drawerSlot')) $('drawerSlot').append(p); }
    else if (p.previousSibling !== anchors[id]) anchors[id].after(p);
  }
  const menu = $('menuList');
  if (narrow) { if (menu.parentNode !== $('drawerNav')) $('drawerNav').append(menu); }
  else if (menu.previousSibling !== anchors.menu) anchors.menu.after(menu);
  if (!narrow) closeDrawer();
  document.documentElement.classList.toggle('yeni-narrow', narrow);
  applyLayout();                                    // düzen: panel tutamağı etkin bölüme, genişlik bölüme göre sınırlanır
}
export const drawerOpen = () => document.documentElement.classList.contains('drawer-open');
export function openDrawer() {
  if (!isYeniTema() || isWide()) return;
  document.documentElement.classList.add('drawer-open');
  $('optsBtn').setAttribute('aria-expanded', 'true');
  $('drawerClose').focus({ preventScroll: true });
}
export function closeDrawer() {
  if (!drawerOpen()) return;
  document.documentElement.classList.remove('drawer-open');
  $('optsBtn').setAttribute('aria-expanded', 'false');
}
export function toggleDrawer() { if (drawerOpen()) closeDrawer(); else openDrawer(); }

/** renderAll her durum değişiminde çağırır: ana ekrandaki "▶ Çal" düğmesi */
export function renderYeni() {
  const busy = starting || drillActive() || examActive();
  $('homePlayBtn').disabled = busy;
  $('weakBtn').disabled = busy;
}

/** Telefonda kompakt düğme çubuğu (istek-4 A3): ikincil düğmeler simge + küçük etiket olarak çizilir. Düğme adı
 *  ("↻ Tekrar Çal") ilk boşluktan bölünür ve data-ico / data-lbl'e yazılır (CSS ::before / ::after); ad değişince
 *  (Duraklat ↔ Devam, sayfada ad düzenleme) yeniden bölünür. Yalnız data-* değişir: klasik görünüm etkilenmez. */
export function splitBtnLabel(btn) {
  const t = (btn.textContent || '').trim();
  const i = t.indexOf(' ');
  const ico = i > 0 && i <= 2 ? t.slice(0, i) : '';
  const lbl = ico ? t.slice(i + 1) : t;
  if (btn.dataset.ico !== ico) btn.dataset.ico = ico;
  if (btn.dataset.lbl !== lbl) btn.dataset.lbl = lbl;
}
function bindCompactBar() {
  const btns = document.querySelectorAll('.mainbar .btn:not(.primary)');
  btns.forEach(splitBtnLabel);
  const mo = new MutationObserver((recs) => {
    for (const r of recs) { const b = (r.target.nodeType === 1 ? r.target : r.target.parentElement)?.closest?.('.btn'); if (b) splitBtnLabel(b); }
  });
  btns.forEach((b) => mo.observe(b, { childList: true, characterData: true, subtree: true }));
}

export function bindYeni() {
  bindCompactBar();
  $('homePlayBtn').addEventListener('click', onHomePlay);
  $('weakBtn').addEventListener('click', onWeakPractice);
  renderWeakLine();
  // Yan panel: "⋮" açar; karartılmış arka plan, kapat düğmesi, Esc ve bölüm seçimi kapatır
  $('optsBtn').addEventListener('click', (e) => { e.stopPropagation(); toggleDrawer(); });
  $('drawerClose').addEventListener('click', () => { closeDrawer(); $('optsBtn').focus(); });
  $('drawerBackdrop').addEventListener('click', closeDrawer);
  $('drawerNav').addEventListener('click', (e) => { if (e.target.closest('a')) closeDrawer(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && drawerOpen()) { closeDrawer(); $('optsBtn').focus(); } });
  mqWide?.addEventListener?.('change', () => placeYeniLayout());
  // Alttaki sabit düğme çubuğunun yüksekliği (satır sayısı ekrana göre değişir): sayfanın alt boşluğu ve
  // "Önceki testlerim" düğmesi bunun üstünde kalır (--mainbar-h)
  if ('ResizeObserver' in window) {
    const measure = () => {
      let h = 0;
      for (const b of document.querySelectorAll('.mainbar')) {
        if (b.getClientRects().length && getComputedStyle(b).position === 'fixed') h = Math.max(h, b.getBoundingClientRect().height);
      }
      document.documentElement.style.setProperty('--mainbar-h', `${Math.round(h)}px`);
    };
    const ro = new ResizeObserver(measure);
    for (const b of document.querySelectorAll('.mainbar')) ro.observe(b);
    window.addEventListener('hashchange', () => requestAnimationFrame(measure));
  }
  $('historyFab').addEventListener('click', (e) => { e.stopPropagation(); toggleHistoryPop(); });
  $('historyPopClose').addEventListener('click', () => { toggleHistoryPop(false); $('historyFab').focus(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && historyPopOpen()) { toggleHistoryPop(false); $('historyFab').focus(); }
  });
  // Panel dışına tıklayınca kapanır (düğmeye yeniden basmak da kapatır)
  document.addEventListener('click', (e) => {
    if (historyPopOpen() && !e.target.closest('#historyPop') && !e.target.closest('#historyFab')) toggleHistoryPop(false);
  });
}
