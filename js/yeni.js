// Solfej Lab — js/yeni.js
// Yeni tema (CONFIG.UI.THEME = 'yeni') davranışları; klasik temada bu dosyanın hiçbir işlevi bir şey yapmaz.
//  • Ana ekran: doğrudan tek ses çalışması (Serbest çalışma bölümü "ana ekran" kipinde; büyük "▶ Çal")
//  • "Önceki testlerim": sağ altta küçük düğme, açılıp kapanan panel; "En iyin" satırı
// Görünüm farkları css/tema-yeni.css'te; burada yalnız davranış.

import { CONFIG } from './config.js';
import { bestExam, historyLine, isYeniTema, normalizeDrill } from './pure.js';
import { drillActive, el, examActive, setText, starting } from './ui.js';
import { onStartDrill } from './app.js';
import { T } from './settings.js';
import { loadHistory } from './summary.js';

const $ = (id) => document.getElementById(id);

// ── Ana ekran: tek ses ──
/** Ana ekran kipi mi? (yeni temada #ana-sayfa → Serbest çalışma bölümü, tek ses) */
export const isHome = () => isYeniTema() && $('sec-practice')?.dataset.home === '1';
export function setHomeMode(on) {
  const sec = $('sec-practice');
  if (on) sec.dataset.home = '1';
  else delete sec.dataset.home;
}
/** Ana ekrandaki "▶ Çal": tek seslerden "durdurana kadar" alıştırma; cevap her sorudan sonra */
export function homeDrillDef() {
  return normalizeDrill({ kinds: ['single'], count: 0, reveal: 'end', playback: CONFIG.AUDIO.PRACTICE_PLAYBACK }, CONFIG);
}
export function onHomePlay() { onStartDrill(homeDrillDef()); }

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
    const li = el('li', h.mode === 'drill' ? 'drill' : null);
    setText(li, historyLine(h));
    return li;
  }));
}

/** renderAll her durum değişiminde çağırır: ana ekrandaki "▶ Çal" düğmesi */
export function renderYeni() {
  const b = $('homePlayBtn');
  if (b) b.disabled = starting || drillActive() || examActive();
}

export function bindYeni() {
  $('homePlayBtn').addEventListener('click', onHomePlay);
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
