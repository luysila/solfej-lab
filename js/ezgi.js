// Solfej Lab — js/ezgi.js
// Ezgi (melodi) tekrarı (istek-4 B4; yalnız yeni temada). Öğrenci melodinin tamamını "na" ile kesintisiz söyler; nota nota kilit yok.
// Akış: tonik akoru + melodi (PLAY_COUNT kez) → (yarı çift yönlüde mikrofon yeniden açılır) → dinleme (sessizlik / "Bitirdim" / süre)
// → değerlendirme (segmentNotes → scoreMelody → melodyFeedback, js/pure.js) → sonuç: puan, portede hedef + söylenen, kısa açıklamalar.
// Bağlamlar: 'practice' (#ezgi bölümü; tek ezgi ya da dizi) · 'exam' (standart / özel sınavın sonundaki "Ezgi tekrarı" bölümü).
// Mikrofon sesi kaydedilmez: yalnızca kare ölçümleri (zaman, perde) bellekte tutulur.

import { CONFIG, IS_DEV } from './config.js';
import { MELODY_LEVELS, MELODY_LEVEL_LABEL, MELODY_MODES, MELODY_MODE_LABEL, clamp, freqToMidi, generateEzgi, isYeniTema, makeStaffMap, melodyFeedback, melodyMainIssue, mulberry32, scoreMelody, segmentNotes, staffStep, melodyFeedbackV2, scoreMelodyV2, segmentNotesV2 } from './pure.js';
import { audioCtx, playMelody, preparePiano, stopAllSound } from './audio.js';
import { detector, halfDuplex, medianFilter, prof, releaseMic, reopenMic, rmsLinear, settings, setupDetector } from './mic.js';
import { el, setText } from './ui.js';
import { T } from './settings.js';
import { loadUiState, saveUiState } from './nav.js';
import { keepAwake, prepareInput } from './app.js';

const $ = (id) => document.getElementById(id);
const M = () => run?.cfg?.MELODY ?? CONFIG.MELODY;
const TX = () => CONFIG.TEXTS.MELODY;
export let run = null;                              // etkin ezgi çalışması (yoksa null)
let token = 0, timer = 0;

/** Ölçüm döngüsü (app.js → measureStep) dinleme sırasında kareleri buraya verir */
export const melodyListening = () => run?.phase === 'listening';
export const melodyBusy = () => !!run && run.ctx === 'exam';

// ── Kurulum (serbest çalışma) ──
const DEFAULT_SETUP = () => ({ level: CONFIG.MELODY.LEVEL, modes: [...CONFIG.MELODY.MODES], count: 1 });
function loadSetup() {
  const s = { ...DEFAULT_SETUP(), ...(loadUiState().ezgi || {}) };
  if (!MELODY_LEVELS.includes(s.level)) s.level = CONFIG.MELODY.LEVEL;
  s.modes = (Array.isArray(s.modes) ? s.modes : []).filter((m) => MELODY_MODES.includes(m));
  if (!s.modes.length) s.modes = ['major'];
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
  const box = $('ezgiSetup');
  if (!box) return;
  const row = (label, chips) => { const r = el('div', 'cx-row'); r.append(el('span', 'cx-label', label), ...chips); return r; };
  const save = () => { saveUiState({ ezgi: setup }); renderSetup(); };
  box.replaceChildren(
    row('Seviye', MELODY_LEVELS.map((lv) => chip(MELODY_LEVEL_LABEL[lv], setup.level === lv, () => { setup.level = lv; save(); }))),
    row('Ton', MELODY_MODES.map((m) => chip(MELODY_MODE_LABEL[m], setup.modes.includes(m), () => {
      const on = setup.modes.includes(m);
      if (on && setup.modes.length === 1) return;     // en az bir ton
      setup.modes = on ? setup.modes.filter((x) => x !== m) : [...setup.modes, m];
      save();
    }))),
    row('Sayı', [[1, 'Tek ezgi'], [5, '5'], [10, '10'], [0, 'Ben durdurana kadar']].map(([n, lab]) => chip(lab, setup.count === n, () => { setup.count = n; save(); }))),
  );
  if (setup.level === 'baslangic' && setup.modes.every((m) => m === 'harmonic')) box.append(el('p', 'muted', 'Armonik minör orta ve ileri seviyede; başlangıçta majör çalınır.'));
}

// ── Akış ──
function newRun(ctx, cfg, opts) {
  token++;
  clearTimeout(timer);
  run = { ctx, cfg, index: 0, results: [], phase: 'idle', mel: null, frames: [], replays: 0, ...opts };
}
/** Serbest çalışma: "▶ Ezgiyi çal" */
export async function startPractice() {
  if (run && run.phase !== 'idle' && run.phase !== 'summary' && run.phase !== 'result') return;
  newRun('practice', CONFIG, { count: setup.count, level: setup.level, modes: setup.modes, rng: mulberry32((Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0) });
  run.phase = 'starting';
  render();
  preparePiano();
  if (!(await prepareInput())) { run = null; render(); return; }
  keepAwake(true);
  nextMelody();
}
/** Sınavın "Ezgi tekrarı" bölümü (app.js → finishSession). done(): bölüm bitti (sonuçlar session.melody'de) */
export async function startExamPart(sess, done) {
  const cfg = sess.cfg ?? CONFIG;
  newRun('exam', cfg, { count: cfg.MELODY.EXAM_COUNT, level: cfg.MELODY.EXAM_LEVEL, modes: cfg.MELODY.MODES, rng: mulberry32(((sess.seed ?? 1) ^ 0x5eed1) >>> 0), sess, done });
  sess.melody = { results: [] };
  placeCard('exam');
  nextMelody();
}
/** "Testi Bitir" sırasında: ezgi bölümü yarıda kesilir (o ana kadarki sonuçlar kalır) */
export function abortExamPart() {
  if (run?.ctx !== 'exam') return;
  token++;
  clearTimeout(timer);
  stopAllSound();
  run = null;
  placeCard('ezgi');
  render();
}
/** Bölümden ayrılınca serbest çalışma durur */
export function leaveEzgi() {
  if (run?.ctx === 'practice' && run.phase !== 'summary') { token++; clearTimeout(timer); stopAllSound(); run = null; keepAwake(false); render(); }
}
function nextMelody() {
  if (run.count && run.index >= run.count) { finishRun(); return; }
  const mel = generateEzgi({ level: run.level, modes: run.modes, seed: Math.floor(run.rng() * 2 ** 32), cfg: run.cfg });   // v1 ya da v2 (MELODY.ENGINE)
  if (!mel) { finishRun(); return; }
  run.mel = mel;
  run.index++;
  run.replays = 0;
  run.attempt = 0;
  playPhase({});
}
function playPhase({ replay = false }) {
  const tok = ++token;
  clearTimeout(timer);
  stopAllSound();
  run.phase = 'playing';
  if (halfDuplex()) releaseMic();                   // telefonda çalarken mikrofon kapalı (istek-4 A4)
  const total = playMelody(run.mel, replay ? { count: 1, chord: false, cfg: M() } : { cfg: M() }, audioCtx.currentTime + 0.08);
  render();
  timer = setTimeout(() => { if (tok === token) afterPlay(tok); }, total * 1000 + 150);
}
async function afterPlay(tok) {
  if (halfDuplex() || !detector) {
    run.phase = 'preparing';
    render();
    try { await reopenMic(); await setupDetector(); } catch (err) { console.error(err); }
    if (tok !== token) return;
  }
  timer = setTimeout(() => { if (tok === token) listen(); }, CONFIG.AUDIO.LISTEN_DELAY_MS);
}
function listen() {
  Object.assign(run, { phase: 'listening', frames: [], t0: performance.now(), started: false, lastVoice: 0, invalidMs: 0 });
  medianFilter.reset();
  render();
}
/** Bir ölçüm adımı (dinlerken): kare kaydı, bitiş denetimi. buf: zaman penceresi, rms: doğrusal seviye */
export function melodyFrame(buf, rms, dt, ts) {
  if (run?.phase !== 'listening') return;
  const t = ts - run.t0, P = CONFIG.PITCH, MM = M();
  let midi = NaN;
  if (rms >= rmsLinear && detector) {
    const [pitch, c] = detector.findPitch(buf, audioCtx.sampleRate);
    if (c >= prof.MIN_CLARITY && pitch >= P.MIN_FREQ && pitch <= P.MAX_FREQ) midi = medianFilter.push(freqToMidi(pitch));
  }
  if (Number.isFinite(midi)) { run.started = true; run.lastVoice = t; run.invalidMs = 0; }
  else if ((run.invalidMs += dt) > prof.SUSTAIN_DROPOUT_GRACE_MS) medianFilter.reset();
  run.frames.push({ t, midi, db: rms > 0 ? 20 * Math.log10(rms) : -120 });
  const meter = $('ezgiMeter');
  if (meter) meter.style.transform = `scaleX(${rms > 0 ? clamp((20 * Math.log10(rms) + 60) / 48, 0, 1) : 0})`;
  const msPerQ = 60000 / run.mel.tempo / run.mel.beat;
  const maxMs = run.mel.totalQ * msPerQ * MM.MAX_SING_FACTOR + 4000;
  // Bitiş sessizliği en az ezginin en uzun notası + 0,6 sn (atlanan uzun bir nota "bitti" sayılmasın)
  const endSilence = Math.max(MM.END_SILENCE_MS, Math.max(...run.mel.notes.map((x) => x.dur)) * msPerQ + 600);
  if ((run.started && t - run.lastVoice > endSilence) || t > maxMs || (!run.started && t > MM.START_TIMEOUT_MS)) finishMelody();
}
function finishMelody() {
  if (run?.phase !== 'listening') return;
  const MM = M();
  const v2 = run.mel.engine === 'v2';                // Ezgi v2: başlangıçlar arası ritim, aralık kredisi (istek-5)
  const segs = (v2 ? segmentNotesV2 : segmentNotes)(run.frames, MM);
  const score = v2 ? scoreMelodyV2(run.mel, segs, MM, settings.fold) : scoreMelody(run.mel, segs, MM, settings.fold);
  const fb = v2 ? melodyFeedbackV2(score, TX(), MM, run.mel) : melodyFeedback(score, TX(), MM);
  const res = { title: run.mel.title, mel: run.mel, segs, score, fb };
  run.frames = [];                                  // ölçümler değerlendirmeden sonra bırakılır
  if (run.attempt) run.results[run.results.length - 1] = res; else run.results.push(res);
  run.last = res;
  if (run.ctx === 'exam') {
    run.sess.melody.results = run.results.map(slimResult);
    run.phase = 'between';
    render();
    const tok = token;
    timer = setTimeout(() => { if (tok === token) nextMelody(); }, 900);
    return;
  }
  run.phase = 'result';
  render();
}
const slimResult = (r) => ({ title: r.title, total: r.score.total, pitch: r.score.pitch, rhythm: r.score.rhythm, fb: r.fb, issue: melodyMainIssue([r.score]) });
function finishRun() {
  token++;
  clearTimeout(timer);
  if (run.ctx === 'exam') {
    const { sess, done } = run;
    sess.melody.results = run.results.map(slimResult);
    run = null;
    placeCard('ezgi');
    render();
    done();
    return;
  }
  run.phase = 'summary';
  keepAwake(false);
  render();
}
function onDone() { if (run?.phase === 'listening') finishMelody(); }
function onReplay() {
  if (!run || !['listening', 'result'].includes(run.phase)) return;
  if (run.ctx === 'exam' && run.replays >= M().EXAM_REPLAYS) return;
  run.replays++;
  if (run.phase === 'result') run.attempt = 1;
  playPhase({ replay: true });
}
function onRetry() { if (run?.phase === 'result') { run.attempt = 1; playPhase({}); } }
function onNext() { if (run?.phase === 'result') nextMelody(); }
function onStop() {
  if (!run || run.ctx !== 'practice') return;
  token++;
  clearTimeout(timer);
  stopAllSound();
  if (run.results.length) { run.phase = 'summary'; keepAwake(false); render(); } else { run = null; keepAwake(false); render(); }
}

// ── Kart: #sec-ezgi'de; sınav bölümünde sınavın çalışma alanının yerine ──
function placeCard(where) {
  const card = $('ezgiCard');
  if (!card) return;
  if (where === 'exam') { $('sec-exam').insertBefore(card, $('examSlot')); document.documentElement.dataset.ezgiExam = ''; }
  else { $('sec-ezgi').append(card); delete document.documentElement.dataset.ezgiExam; }
}

// ── Görünüm ──
/** Gerçek eserin adı yalnız geliştirici sitesinde (öğrenciye gösterilmez; istek-5) */
const devSource = (mel) => (IS_DEV && mel?.source ? ` · ${mel.source.composer}: ${mel.source.work}` : '');
const show = (id, on) => { const n = $(id); if (n) n.hidden = !on; };
export function render() {
  const card = $('ezgiCard');
  if (!card || !isYeniTema()) return;
  const ph = run?.phase ?? 'idle', ctx = run?.ctx ?? 'practice', MM = M(), tx = TX();
  const n = run?.count || 0;
  const prog = !run || ph === 'summary' ? '' : `${ctx === 'exam' ? `${tx.title} · ` : ''}Ezgi ${run.index}${n ? ` / ${n}` : ''}`;
  setText($('ezgiProgress'), prog);
  setText($('ezgiTitle'), ph === 'result' && run.last ? run.last.title + devSource(run.last.mel) : ph === 'summary' ? tx.title : run?.mel ? `${MELODY_LEVEL_LABEL[run.level]} · ${run.mel.meter}${devSource(run.mel)}` : tx.title);
  const status = { idle: tx.hint, starting: 'Hazırlanıyor…', playing: tx.playing, preparing: T('micPreparing'), listening: tx.listening, between: 'Kaydedildi ✓', result: '', summary: '' }[ph] ?? '';
  setText($('ezgiStatus'), status);
  card.dataset.phase = ph;
  show('ezgiMeterWrap', ph === 'listening');
  show('ezgiSetup', ctx === 'practice' && (ph === 'idle' || ph === 'summary'));
  show('ezgiResult', ph === 'result');
  show('ezgiSummary', ph === 'summary');
  show('ezgiStart', ctx === 'practice' && (ph === 'idle' || ph === 'summary' || ph === 'starting'));
  $('ezgiStart').disabled = ph === 'starting';
  show('ezgiDone', ph === 'listening');
  const replayOk = ph === 'listening' && (ctx === 'practice' || run.replays < MM.EXAM_REPLAYS);
  show('ezgiReplay', replayOk);
  show('ezgiRetry', ph === 'result');
  show('ezgiNext', ph === 'result' && !(n && run.index >= n));
  show('ezgiFinish', ph === 'result' && !!n && run.index >= n);
  show('ezgiStop', ctx === 'practice' && !!run && !['idle', 'summary', 'starting'].includes(ph));
  show('ezgiEnd', ctx === 'exam' && !!run);
  if (ph === 'result') renderResult(run.last);
  if (ph === 'summary') renderRunSummary(run.results);
}
function scoreBox(label, v, big = false) { const d = el('div', `ezgi-score${big ? ' big' : ''}`); d.append(el('span', 'label', label), el('b', null, String(v))); return d; }
function renderResult(r) {
  const tx = TX();
  $('ezgiScores').replaceChildren(scoreBox(tx.scoreTotal, r.score.total, true), scoreBox(tx.scorePitch, r.score.pitch), scoreBox(tx.scoreRhythm, r.score.rhythm));
  $('ezgiFeedback').replaceChildren(...r.fb.map((s) => el('li', null, s)));
  requestAnimationFrame(() => drawMelodyStaff($('ezgiStaff'), r));
}
function renderRunSummary(results) {
  const box = $('ezgiSummary');
  const avg = (k) => Math.round(results.reduce((s, r) => s + r.score[k], 0) / Math.max(1, results.length));
  const tx = TX();
  const head = el('div', 'ezgi-scores');
  head.append(scoreBox(tx.scoreTotal, avg('total'), true), scoreBox(tx.scorePitch, avg('pitch')), scoreBox(tx.scoreRhythm, avg('rhythm')));
  const list = el('ol', 'ezgi-list');
  for (const r of results) { const li = el('li'); li.append(el('span', null, r.title), el('b', null, String(r.score.total))); list.append(li); }
  box.replaceChildren(el('h3', 'set-h3', `${results.length} ezgi`), head, list);
}

/**
 * Sonuç portesi: hedef notalar içi boş nota başı (mürekkep), söylenen notalar yumuşak renkli şerit (tam: yeşil, kısmi: sarı,
 * uzak/fazla: soluk). Kırmızı kullanılmaz. Söylenenler öğrencinin temposuna göre hedef zamana oturtulur.
 */
export function drawMelodyStaff(cv, r) {
  if (!cv || !cv.clientWidth) return;
  const css = getComputedStyle(document.documentElement);
  const col = (v, d) => css.getPropertyValue(v).trim() || d;
  const ink = col('--ink', '#161616'), ok = col('--ok', '#2E8B57'), mid = col('--mustard', '#F4BE2C'), soft = col('--muted', '#888');
  const { mel, segs, score } = r;
  const map = makeStaffMap(mel.notes);
  const treble = mel.notes.reduce((s, n) => s + n.midi, 0) / mel.notes.length >= 59;
  const bottom = treble ? 30 : 18;                  // alt çizgi: Mi4 (sol anahtarı) · Sol2 (fa anahtarı)
  // Söylenenlerin zamanı: öğrencinin temposu (dörtlük başına ms) ve başlangıç kayması, eşleşen notalardan
  const msPerQ = score.msPerQ || 60000 / mel.tempo / mel.beat;
  const segOf = new Map((score.pairs || []).map((pr) => [pr.si, score.notes[pr.ti]]));
  const offs = (score.pairs || []).map((pr) => segs[pr.si].start - mel.notes[pr.ti].start * msPerQ).sort((a, b) => a - b);
  const off = offs.length ? offs[offs.length >> 1] : (segs[0]?.start ?? 0);
  const steps = mel.notes.map(staffStep);
  const sungPos = segs.map((s, k) => {
    const x = segOf.get(k);
    const m = x ? mel.notes[x.i].midi + x.cents / 100 : s.midi;
    return map(m);
  });
  const all = [...steps, ...sungPos.filter(Number.isFinite), bottom, bottom + 8];
  const lo = Math.min(...all), hi = Math.max(...all);
  const hs = 6, padT = 18, padB = 16;
  const H = Math.round((hi - lo) * hs + padT + padB + 8);
  const W = cv.clientWidth, dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.style.height = `${H}px`;
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  const y = (p) => padT + 4 + (hi - p) * hs;
  const left = 46, right = 14, X = (q) => left + (q / mel.totalQ) * (W - left - right - 16);
  // Porte, anahtar, ölçü çizgileri
  g.strokeStyle = ink; g.globalAlpha = 0.55; g.lineWidth = 1;
  for (let k = 0; k <= 8; k += 2) { g.beginPath(); g.moveTo(8, y(bottom + k)); g.lineTo(W - right, y(bottom + k)); g.stroke(); }
  for (let m = 1; m <= mel.measures; m++) { const xq = X(m * mel.measureLen) + 8; g.beginPath(); g.moveTo(xq, y(bottom + 8)); g.lineTo(xq, y(bottom)); g.stroke(); }
  g.globalAlpha = 0.85; g.fillStyle = ink;
  g.font = `${hs * 7}px "Segoe UI Symbol", "Noto Music", "Apple Symbols", serif`;
  g.textBaseline = 'alphabetic';
  g.fillText(treble ? '𝄞' : '𝄢', 10, treble ? y(bottom - 1.5) : y(bottom + 3.2));
  g.globalAlpha = 1;
  // Söylenen notalar (önce, hedeflerin altında kalsın)
  segs.forEach((s, k) => {
    const p = sungPos[k];
    if (!Number.isFinite(p)) return;
    const x = segOf.get(k);
    g.strokeStyle = !x ? soft : x.pitch >= 1 ? ok : x.pitch > 0 ? mid : soft;
    g.globalAlpha = 0.6; g.lineWidth = hs * 1.1; g.lineCap = 'round';
    const x0 = X((s.start - off) / msPerQ) + 8, x1 = Math.max(x0 + 2, X((s.end - off) / msPerQ) + 8);
    g.beginPath(); g.moveTo(clamp(x0, left, W - right), y(p)); g.lineTo(clamp(x1, left, W - right), y(p)); g.stroke();
  });
  g.globalAlpha = 1;
  // Hedef notalar: içi boş nota başı, yardımcı çizgiler, değiştirici
  mel.notes.forEach((n, i) => {
    const p = steps[i], cx = X(n.start) + 8, cy = y(p), missed = !score.notes[i].matched;
    g.strokeStyle = missed ? soft : ink; g.fillStyle = missed ? soft : ink; g.lineWidth = 1;
    // yardımcı çizgiler (porte altında / üstünde)
    for (let l = bottom - 2; l >= p; l -= 2) { g.beginPath(); g.moveTo(cx - 9, y(l)); g.lineTo(cx + 9, y(l)); g.stroke(); }
    for (let l = bottom + 10; l <= p; l += 2) { g.beginPath(); g.moveTo(cx - 9, y(l)); g.lineTo(cx + 9, y(l)); g.stroke(); }
    g.lineWidth = 1.8;
    g.beginPath(); g.ellipse(cx, cy, hs * 1.05, hs * 0.78, -0.35, 0, Math.PI * 2); g.stroke();
    if (n.acc) { g.font = `${hs * 3}px "Segoe UI Symbol", serif`; g.fillText(n.acc > 0 ? '♯' : '♭', cx - hs * 3, cy + hs * 0.7); }
  });
}

/** Ayarlar ve adlar değişince */
export function refreshEzgi() { setup = loadSetup(); renderSetup(); render(); }
export function bindEzgi() {
  setup = loadSetup();
  renderSetup();
  $('ezgiStart').addEventListener('click', startPractice);
  $('ezgiDone').addEventListener('click', onDone);
  $('ezgiReplay').addEventListener('click', onReplay);
  $('ezgiRetry').addEventListener('click', onRetry);
  $('ezgiNext').addEventListener('click', onNext);
  $('ezgiFinish').addEventListener('click', () => { if (run?.phase === 'result') finishRun(); });
  $('ezgiStop').addEventListener('click', onStop);
  $('ezgiEnd').addEventListener('click', () => $('endBtn').click());
  window.addEventListener('resize', () => { if (run?.phase === 'result') drawMelodyStaff($('ezgiStaff'), run.last); });
  render();
}
