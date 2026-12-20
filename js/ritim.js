// Solfej Lab — js/ritim.js
// Ritim tekrarı (istek-6; yalnız yeni temada ve RHYTHM.ENABLED açıkken). Program kısa bir ritim çalar (bir ölçü sayım + ritim),
// öğrenci aynı ritmi DOKUNARAK tekrarlar: büyük "Vur" alanı (pointerdown; dokunmatik ve fare), klavyede Boşluk ve Enter.
// Mikrofon kullanılmaz (açıksa çalım başında bırakılır). Yalnız vuruş anları ölçülür (basılı tutmak süre değildir).
// Değerlendirme: scoreRhythmTaps + rhythmFeedback (js/pure.js; Ezgi v2'nin başlangıçlar arası ritim puanıyla ortak).
// Bağlamlar: 'practice' (#ritim bölümü; tek ritim ya da dizi) · 'exam' (standart / özel sınavın sonundaki "Ritim tekrarı" bölümü).

import { CONFIG, IS_DEV } from './config.js';
import { MELODY_LEVEL_LABEL, RHYTHM_LEVELS, generateRhythm, isYeniTema, makeRhythmHistoryEntry, mulberry32, rhythmEnabled, rhythmFeedback, rhythmMainIssue, rhythmWeakResults, scoreRhythmTaps, weakItems } from './pure.js';
import { audioCtx, ensureAudio, playPercussive, playRhythm, preparePiano, stopAllSound } from './audio.js';
import { preparePlayback } from './mic.js';
import { drawRhythmStaff, drawTapTimeline } from './staff.js';
import { el, setText } from './ui.js';
import { T } from './settings.js';
import { loadUiState, saveUiState } from './nav.js';
import { keepAwake, nextSeed } from './app.js';
import { addHistory } from './summary.js';
import { loadWeak, recordWeakItems } from './yeni.js';

const $ = (id) => document.getElementById(id);
const R = () => run?.cfg?.RHYTHM ?? CONFIG.RHYTHM;
const TX = () => CONFIG.TEXTS.RHYTHM;
export let run = null;                              // etkin ritim çalışması (yoksa null)
let token = 0, timer = 0, poll = 0, statusTimer = 0;

export const rhythmBusy = () => !!run && run.ctx === 'exam';
/** Uçtan uca test ve tanılama: o anki aşama ve vuruş sayısı */
export const rhythmState = () => (run ? { phase: run.phase, ctx: run.ctx, index: run.index, taps: run.taps?.length ?? 0, notes: run.rh?.notes.length ?? 0, rh: run.rh, score: run.last?.score, last: run.last ? { total: run.last.score.total, fb: run.last.fb, tries: run.last.tries, best: run.last.best } : null } : null);

// ── Kurulum (serbest çalışma) ──
const DEFAULT_SETUP = () => ({ level: CONFIG.RHYTHM.LEVEL, count: 1 });
function loadSetup() {
  const s = { ...DEFAULT_SETUP(), ...(loadUiState().ritim || {}) };
  if (!RHYTHM_LEVELS.includes(s.level)) s.level = CONFIG.RHYTHM.LEVEL;
  if (![1, 5, 10, 0].includes(s.count)) s.count = 1;
  return s;
}
let setup = null;
function chip(label, pressed, onClick) {
  const b = el('button', 'cx-chip', label);
  b.type = 'button';
  b.setAttribute('aria-pressed', String(pressed));
  b.addEventListener('click', onClick);
  return b;
}
function renderSetup() {
  const box = $('ritimSetup');
  if (!box) return;
  const tx = TX();
  const row = (label, chips) => { const r = el('div', 'cx-row'); r.append(el('span', 'cx-label', label), ...chips); return r; };
  const save = () => { saveUiState({ ritim: setup }); renderSetup(); };
  box.replaceChildren(
    row(tx.levelLabel, RHYTHM_LEVELS.map((lv) => chip(MELODY_LEVEL_LABEL[lv], setup.level === lv, () => { setup.level = lv; save(); }))),
    row(tx.countLabel, [[1, tx.countOne], [5, '5'], [10, '10'], [0, tx.countEndless]].map(([n, lab]) => chip(lab, setup.count === n, () => { setup.count = n; save(); }))),
  );
}

// ── Akış ──
function clearTimers() { clearTimeout(timer); clearInterval(poll); clearTimeout(statusTimer); }
function newRun(ctx, cfg, opts) {
  token++;
  clearTimers();
  run = { ctx, cfg, index: 0, results: [], phase: 'idle', rh: null, taps: [], replays: 0, startedAt: Date.now(), saved: false, ...opts };
}
/** Serbest çalışma: "▶ Dinle" (ilk ritim). Adresteki ?seed= ilk çalışmada kullanılır (uçtan uca test) */
export async function startPractice() {
  if (run && !['idle', 'summary', 'result'].includes(run.phase)) return;
  if (run?.phase === 'result') { onRetry(); return; }
  newRun('practice', CONFIG, { count: setup.count, level: setup.level, rng: mulberry32(nextSeed()) });
  run.phase = 'starting';
  render();
  if (CONFIG.RHYTHM.SOUND === 'piyano') preparePiano();
  try { await ensureAudio(); } catch (err) { console.error(err); }
  keepAwake(true);
  nextRhythm();
}
/** Sınavın "Ritim tekrarı" bölümü (app.js → finishSession). done(): bölüm bitti (sonuçlar session.rhythm'de) */
export function startExamPart(sess, done) {
  const cfg = sess.cfg ?? CONFIG;
  newRun('exam', cfg, { count: cfg.RHYTHM.EXAM_COUNT, level: cfg.RHYTHM.EXAM_LEVEL, rng: mulberry32(((sess.seed ?? 1) ^ 0x71d3) >>> 0), sess, done });
  sess.rhythm = { results: [] };
  placeCard('exam');
  nextRhythm();
}
/** "Testi Bitir" sırasında: ritim bölümü yarıda kesilir (o ana kadarki sonuçlar kalır) */
export function abortExamPart() {
  if (run?.ctx !== 'exam') return;
  token++;
  clearTimers();
  stopAllSound();
  run = null;
  placeCard('ritim');
  render();
}
/** Merkezi durdurma (istek-7 Aşama 1; app.js haltAll): çalım ve vurma anında durur; "▶ Devam" o ritmi baştan çalar */
export function haltRitim() {
  if (!run) return;
  const ph = run.phase;
  if (!['playing', 'tapping', 'between'].includes(ph)) return;
  token++;
  clearTimers();
  stopAllSound();
  run.taps = [];
  run.haltedFrom = ph;
  run.phase = 'halted';
  render();
}
function onResume() {
  if (run?.phase !== 'halted') return;
  if (run.haltedFrom === 'between') nextRhythm(); else playPhase({});
}
/** Bölümden ayrılınca serbest çalışma durur (geçmişe bir kez yazılır) */
export function leaveRitim() {
  if (run?.ctx === 'practice' && run.phase !== 'summary') { saveRunHistory(); token++; clearTimers(); stopAllSound(); run = null; keepAwake(false); render(); }
}
function nextRhythm() {
  if (run.count && run.index >= run.count) { finishRun(); return; }
  // Serbest çalışmada zorlanılan ritim konuları daha sık (yeni tema, istek-6)
  const focus = run.ctx === 'practice' ? weakItems(loadWeak(), ['rhythm']).map((i) => i.key.split(':')[1]) : [];
  const rh = generateRhythm({ level: run.level, seed: Math.floor(run.rng() * 2 ** 32), cfg: run.cfg, focus });
  if (!rh) { finishRun(); return; }
  run.rh = rh;
  run.index++;
  run.replays = 0;
  run.attempt = 0;
  run.tries = 1;
  playPhase({});
}
function playPhase({ replay = false }) {
  const tok = ++token;
  clearTimers();
  stopAllSound();
  run.phase = 'playing';
  run.taps = [];
  run.counting = true;
  render();
  const count = replay ? 1 : run.ctx === 'exam' ? R().EXAM_PLAY_COUNT : R().PLAY_COUNT;
  // Ritimde mikrofon yok: açıksa bırakılır; oturum 'playback', bağlam 'running' olmadan çalınmaz (istek-7 Aşama 2)
  preparePlayback().then(() => {
    if (tok !== token) return;
    const p = playRhythm(run.rh, { count, countIn: true, cfg: R() }, audioCtx.currentTime + 0.08);
    statusTimer = setTimeout(() => { if (tok === token) { run.counting = false; render(); } }, (p.startAt + 0.08) * 1000);
    timer = setTimeout(() => { if (tok === token) listen(); }, (p.total + 0.08) * 1000 + 200);
  });
}
function listen() {
  Object.assign(run, { phase: 'tapping', taps: [], t0: performance.now(), lastTap: 0 });
  render();
  const pad = $('ritimPad');
  pad?.focus({ preventScroll: true });              // odak düğmede kalmasın (Boşluk / Enter vuruş sayılır)
  // Dar ekranda Vur alanı görünür bölgeye (alttaki sabit düğme çubuğunun üstüne)
  if (pad && innerWidth <= 600) { const r = pad.getBoundingClientRect(), bar = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--mainbar-h')) || 80; if (r.bottom > innerHeight - bar) scrollBy({ top: r.bottom - (innerHeight - bar) + 12 }); }
  const tok = token;
  // Bitiş sessizliği en az ritmin en uzun vuruş aralığı × 1,3 + 0,5 sn (uzun nota ya da sus 'bitti' sayılmasın)
  const msPerQ = 60000 / run.rh.tempo / run.rh.beat;
  const maxGap = Math.max(...run.rh.notes.slice(1).map((n, i) => n.start - run.rh.notes[i].start), 0);
  const endSilence = Math.max(R().END_SILENCE_MS, maxGap * msPerQ * 1.3 + 500);
  poll = setInterval(() => {
    if (tok !== token || run?.phase !== 'tapping') { clearInterval(poll); return; }
    const now = performance.now(), RR = R();
    if ((!run.taps.length && now - run.t0 > RR.START_TIMEOUT_MS) || (run.taps.length && now - run.lastTap > endSilence)) finishTaps();
  }, 100);
}
/** Bir vuruş (ekran, Boşluk, Enter). ts: olay zamanı (performance.now ile aynı saat) */
export function onTap(ts = performance.now()) {
  if (run?.phase !== 'tapping') return;
  const t = Number.isFinite(ts) && ts > 0 ? ts : performance.now();
  run.taps.push(t);
  run.lastTap = performance.now();
  const RR = R();
  if (RR.TAP_SOUND && audioCtx) playPercussive('tap', audioCtx.currentTime);
  if (RR.VIBRATE_MS > 0) try { navigator.vibrate?.(RR.VIBRATE_MS); } catch { /* desteklenmiyor */ }
  const pad = $('ritimPad');
  if (pad) { pad.classList.remove('hit'); void pad.offsetWidth; pad.classList.add('hit'); }
  setText($('ritimCount'), `${run.taps.length} / ${run.rh.notes.length}`);
  if (run.taps.length >= run.rh.notes.length) { const tok = token; timer = setTimeout(() => { if (tok === token) finishTaps(); }, 250); }
}
function finishTaps() {
  if (run?.phase !== 'tapping') return;
  clearTimers();
  const RR = R(), taps = run.taps.slice();
  const score = scoreRhythmTaps(run.rh, taps, RR);
  const fb = rhythmFeedback(score, TX(), RR, run.rh);
  const res = { title: run.rh.title, rh: run.rh, score, fb, taps };
  // Aynı ritmin denemeleri: sayılan en iyisi
  res.tries = run.tries || 1;
  const prev = run.attempt ? run.results.at(-1) : null;
  const best = prev && prev.score.total > score.total ? prev : res;
  best.tries = res.tries;
  res.best = best.score.total;
  if (prev) run.results[run.results.length - 1] = best; else run.results.push(res);
  run.last = res;
  if (isYeniTema() && !score.nothing) recordWeakItems(rhythmWeakResults(run.rh, score, RR));   // zorlanılan ritim konuları
  if (run.ctx === 'exam') {
    run.sess.rhythm.results = run.results.map(slimResult);
    run.phase = 'between';
    render();
    const tok = token;
    timer = setTimeout(() => { if (tok === token) nextRhythm(); }, 900);
    return;
  }
  run.phase = 'result';
  render();
}
const slimResult = (r) => ({ title: r.title, total: r.score.total, fb: r.fb, issue: rhythmMainIssue([r.score]), tries: r.tries || 1 });
/** Serbest ritim çalışması geçmişe (bir kez; her ritmin en iyi denemesi) */
function saveRunHistory() {
  if (!run || run.ctx !== 'practice' || run.saved || !run.results.length) return;
  if (!CONFIG.HISTORY.ENABLED || !CONFIG.PRACTICE.SAVE_HISTORY) return;
  run.saved = true;
  addHistory(makeRhythmHistoryEntry({ results: run.results.map(slimResult), startedAt: run.startedAt, finishedAt: Date.now(), level: run.level, seed: run.index }));
}
function finishRun() {
  token++;
  clearTimers();
  if (run.ctx === 'exam') {
    const { sess, done } = run;
    sess.rhythm.results = run.results.map(slimResult);
    run = null;
    placeCard('ritim');
    render();
    done();
    return;
  }
  saveRunHistory();
  run.phase = 'summary';
  keepAwake(false);
  render();
}
function onDone() { if (run?.phase === 'tapping') finishTaps(); }
function onReplay() {
  if (!run || !['tapping', 'result'].includes(run.phase)) return;
  if (run.ctx === 'exam' && run.replays >= R().EXAM_REPLAYS) return;
  run.replays++;
  if (run.phase === 'result') { run.attempt = 1; run.tries = (run.tries || 1) + 1; }
  playPhase({ replay: true });
}
function onRetry() { if (run?.phase === 'result') { run.attempt = 1; run.tries = (run.tries || 1) + 1; playPhase({}); } }
function onNext() { if (run?.phase === 'result') nextRhythm(); }
function onStop() {
  if (!run || run.ctx !== 'practice') return;
  token++;
  clearTimers();
  stopAllSound();
  saveRunHistory();
  if (run.results.length) { run.phase = 'summary'; keepAwake(false); render(); } else { run = null; keepAwake(false); render(); }
}

// ── Kart: #sec-ritim'de; sınav bölümünde sınavın çalışma alanının yerine ──
function placeCard(where) {
  const card = $('ritimCard');
  if (!card) return;
  if (where === 'exam') { $('sec-exam').insertBefore(card, $('examSlot')); document.documentElement.dataset.ritimExam = ''; }
  else { $('ritimMain').append(card); delete document.documentElement.dataset.ritimExam; }
}

// ── Görünüm ──
const show = (id, on) => { const n = $(id); if (n) n.hidden = !on; };
/** Ritim tekrarı görünür mü (yeni tema + RHYTHM.ENABLED): <html data-ritim> menü bağlantısını ve sekmeyi açar */
export function applyRitimFlag() {
  const on = rhythmEnabled();
  if (on) document.documentElement.dataset.ritim = ''; else delete document.documentElement.dataset.ritim;
}
export function render() {
  applyRitimFlag();
  const card = $('ritimCard');
  if (!card || !isYeniTema()) return;
  const ph = run?.phase ?? 'idle', ctx = run?.ctx ?? 'practice', RR = R(), tx = TX();
  const n = run?.count || 0;
  setText($('ritimProgress'), !run || ph === 'summary' ? '' : `${ctx === 'exam' ? `${tx.title} · ` : ''}${tx.navRhythm} ${run.index}${n ? ` / ${n}` : ''}`);
  setText($('ritimTitle'), ph === 'result' && run.last ? run.last.title + devInfo(run.last.rh) : run?.rh && ph !== 'summary' ? `${MELODY_LEVEL_LABEL[run.level]} · ${run.rh.meter}${devInfo(run.rh)}` : tx.title);
  const status = { idle: tx.hint, starting: 'Hazırlanıyor…', playing: run?.counting ? tx.countIn : tx.playing, tapping: tx.tapNow, between: tx.between, halted: T('haltedNote'), result: '', summary: '' }[ph] ?? '';
  setText($('ritimStatus'), status);
  card.dataset.phase = ph;
  if (ph === 'playing' || ph === 'tapping') document.documentElement.dataset.ritimBusy = ''; else delete document.documentElement.dataset.ritimBusy;
  show('ritimSetup', ctx === 'practice' && (ph === 'idle' || ph === 'summary'));
  show('ritimPadWrap', ph === 'playing' || ph === 'tapping');
  const pad = $('ritimPad');
  if (pad) { pad.setAttribute('aria-disabled', String(ph !== 'tapping')); setText($('ritimCount'), ph === 'tapping' ? `${run.taps.length} / ${run.rh.notes.length}` : ''); }
  show('ritimResult', ph === 'result');
  show('ritimTries', ph === 'result' && ctx === 'practice' && (run.last.tries || 1) > 1);
  if (ph === 'result') setText($('ritimTries'), tx.tries.replace('{n}', String(run.last.tries)).replace('{best}', String(run.last.best)));
  show('ritimSummary', ph === 'summary');
  show('ritimStart', ctx === 'practice' && (ph === 'idle' || ph === 'summary' || ph === 'starting'));
  $('ritimStart').disabled = ph === 'starting';
  show('ritimDone', ph === 'tapping');
  show('ritimResume', ph === 'halted');
  show('ritimReplay', ph === 'tapping' && (ctx === 'practice' || run.replays < RR.EXAM_REPLAYS));
  show('ritimRetry', ph === 'result');
  show('ritimNext', ph === 'result' && !(n && run.index >= n));
  show('ritimFinish', ph === 'result' && !!n && run.index >= n);
  show('ritimStop', ctx === 'practice' && !!run && !['idle', 'summary', 'starting'].includes(ph));
  show('ritimEnd', ctx === 'exam' && !!run);
  if (ph === 'result') renderResult(run.last);
  if (ph === 'summary') renderRunSummary(run.results);
}
/** Geliştirici sitesinde kalıplar ve tempo (öğrenciye gösterilmez) */
const devInfo = (rh) => (IS_DEV && rh ? ` · ♩=${rh.tempo} · ${rh.patterns.join(' | ')}` : '');
function scoreBox(label, v) { const d = el('div', 'ezgi-score big'); d.append(el('span', 'label', label), el('b', null, String(v))); return d; }
function renderResult(r) {
  const tx = TX();
  $('ritimScores').replaceChildren(scoreBox(tx.scoreTotal, r.score.total));
  $('ritimFeedback').replaceChildren(...r.fb.map((s) => el('li', null, s)));
  $('ritimLegend').replaceChildren(...[['lg-target', tx.lgTarget], ['lg-ok', tx.lgTap], ['lg-off', tx.lgMissed], ['lg-off', tx.lgExtra]].map(([c, t]) => el('span', c, t)));
  requestAnimationFrame(() => drawResult(r));
}
function drawResult(r) {
  if (!r) return;
  drawRhythmStaff($('ritimStaff'), r.rh, { score: r.score, percussion: true });
  drawTapTimeline($('ritimTimeline'), r.rh, r.score);
}
function renderRunSummary(results) {
  const box = $('ritimSummary');
  const avg = Math.round(results.reduce((s, r) => s + r.score.total, 0) / Math.max(1, results.length));
  const tx = TX();
  const head = el('div', 'ezgi-scores');
  head.append(scoreBox(tx.scoreTotal, avg));
  const list = el('ol', 'ezgi-list');
  for (const r of results) { const li = el('li'); li.append(el('span', null, r.title), el('b', null, String(r.score.total))); list.append(li); }
  box.replaceChildren(el('h3', 'set-h3', `${results.length} ritim`), head, list);
}

/** Ayarlar ve adlar değişince */
export function refreshRitim() { setup = loadSetup(); renderSetup(); render(); }
export function bindRitim() {
  setup = loadSetup();
  renderSetup();
  $('ritimStart').addEventListener('click', startPractice);
  $('ritimDone').addEventListener('click', onDone);
  $('ritimReplay').addEventListener('click', onReplay);
  $('ritimRetry').addEventListener('click', onRetry);
  $('ritimNext').addEventListener('click', onNext);
  $('ritimFinish').addEventListener('click', () => { if (run?.phase === 'result') finishRun(); });
  $('ritimStop').addEventListener('click', onStop);
  $('ritimResume').addEventListener('click', onResume);
  $('ritimEnd').addEventListener('click', () => $('endBtn').click());
  // Vur alanı: pointerdown (dokunmatik ve fare); basılı tutmak süre sayılmaz
  $('ritimPad').addEventListener('pointerdown', (e) => { if (run?.phase !== 'tapping') return; e.preventDefault(); onTap(e.timeStamp); });
  $('ritimPad').addEventListener('contextmenu', (e) => e.preventDefault());
  // Klavye: Boşluk ve Enter (pencere yakalama evresi: kısayollardan önce; vuruş sırasında düğmeleri de tetiklemez)
  window.addEventListener('keydown', (e) => {
    if (!run || !['tapping', 'playing'].includes(run.phase) || (e.key !== ' ' && e.key !== 'Enter')) return;
    const t = e.target instanceof Element ? e.target : null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!e.repeat) onTap(e.timeStamp);
  }, true);
  window.addEventListener('keyup', (e) => { if (run && ['tapping', 'playing'].includes(run.phase) && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  window.addEventListener('resize', () => { if (run?.phase === 'result') drawResult(run.last); });
  new MutationObserver(() => { if (run?.phase === 'result') drawResult(run.last); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-color'] });
  render();
}
