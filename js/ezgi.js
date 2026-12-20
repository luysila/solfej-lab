// Solfej Lab — js/ezgi.js
// Ezgi (melodi) tekrarı (istek-4 B4; yalnız yeni temada). Öğrenci melodinin tamamını "na" ile kesintisiz söyler; nota nota kilit yok.
// Akış: tonik akoru + melodi (PLAY_COUNT kez) → (yarı çift yönlüde mikrofon yeniden açılır) → dinleme (sessizlik / "Bitirdim" / süre)
// → değerlendirme (segmentNotes → scoreMelody → melodyFeedback, js/pure.js) → sonuç: puan, portede hedef + söylenen, kısa açıklamalar.
// Bağlamlar: 'practice' (#ezgi bölümü; tek ezgi ya da dizi) · 'exam' (standart / özel sınavın sonundaki "Ezgi tekrarı" bölümü).
// Mikrofon sesi v1'de kaydedilmez: yalnızca kare ölçümleri (zaman, perde) bellekte tutulur. Ezgi v2'de serbest çalışmada
// "Sesini dinle" için ses yalnız bellekte (MediaRecorder) ve yalnız o ezgi boyunca tutulur; hiçbir yere gönderilmez ve saklanmaz.

import { CONFIG, IS_DEV } from './config.js';
import { MELODY_LEVELS, MELODY_LEVEL_LABEL, MELODY_MODES, MELODY_MODE_LABEL, clamp, makeMelodyHistoryEntry, freqToMidi, generateEzgi, isYeniTema, melodyCfg, makeStaffMap, melodyFeedback, melodyMainIssue, mulberry32, scoreMelody, segmentNotes, staffStep, melodyFeedbackV2, scoreMelodyV2, segmentNotesV2 } from './pure.js';
import { audioCtx, playMelody, preparePiano, stopAllSound } from './audio.js';
import { detector, halfDuplex, medianFilter, micStream, prof, releaseMic, reopenMic, rmsLinear, settings, setupDetector, preparePlayback, releaseIfHalf } from './mic.js';
import { drawRhythmStaff } from './staff.js';
import { el, setText } from './ui.js';
import { T } from './settings.js';
import { loadUiState, saveUiState } from './nav.js';
import { keepAwake, nextSeed, prepareInput } from './app.js';
import { addHistory } from './summary.js';

const $ = (id) => document.getElementById(id);
const M = () => melodyCfg(run?.cfg ?? CONFIG);     // tam puan sınırı çözülmüş (sarı bant; istek-7 Aşama 3)
const TX = () => CONFIG.TEXTS.MELODY;
export let run = null;                              // etkin ezgi çalışması (yoksa null)
let token = 0, timer = 0;

/** Ölçüm döngüsü (app.js → measureStep) dinleme sırasında kareleri buraya verir */
export const melodyListening = () => run?.phase === 'listening';
export const melodyBusy = () => !!run && run.ctx === 'exam';

// ── Kurulum (serbest çalışma) ──
const DEFAULT_SETUP = () => ({ level: CONFIG.MELODY.LEVEL, modes: [...CONFIG.MELODY.MODES], count: 1, speed: 1 });
/** Ezgi v2 açık mı (çalışma yardımları yalnız v2'de; v1 aynen) */
const isV2 = () => CONFIG.MELODY.ENGINE === 'v2';
/** Serbest çalışmadaki çalım temposu katsayısı ("Yavaşlat"); sınavda ve v1'de 1 */
const playSpeed = () => (run?.ctx === 'practice' && isV2() && CONFIG.MELODY.SPEEDS.includes(setup?.speed) ? setup.speed : 1);
function loadSetup() {
  const s = { ...DEFAULT_SETUP(), ...(loadUiState().ezgi || {}) };
  if (!MELODY_LEVELS.includes(s.level)) s.level = CONFIG.MELODY.LEVEL;
  s.modes = (Array.isArray(s.modes) ? s.modes : []).filter((m) => MELODY_MODES.includes(m));
  if (!s.modes.length) s.modes = ['major'];
  if (![1, 5, 10, 0].includes(s.count)) s.count = 1;
  if (!CONFIG.MELODY.SPEEDS.includes(s.speed)) s.speed = 1;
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
    ...(isV2() ? [row(T('MELODY.speedLabel'), speedChips(save))] : []),
  );
  if (setup.level === 'baslangic' && setup.modes.every((m) => m === 'harmonic')) box.append(el('p', 'muted', 'Armonik minör orta ve ileri seviyede; başlangıçta majör çalınır.'));
}

/** "Yavaşlat" çipleri (%100 / %75 / %50): kurulumda ve sonuç ekranında aynı ayar */
function speedChips(after) {
  return CONFIG.MELODY.SPEEDS.map((v) => chip(`%${Math.round(v * 100)}`, setup.speed === v, () => { setup.speed = v; saveUiState({ ezgi: setup }); after(); }));
}

// ── Akış ──
function newRun(ctx, cfg, opts) {
  token++;
  clearTimeout(timer);
  run = { ctx, cfg, index: 0, results: [], phase: 'idle', mel: null, frames: [], replays: 0, startedAt: Date.now(), saved: false, ...opts };
}
/** Serbest çalışma: "▶ Ezgiyi çal" */
export async function startPractice() {
  if (run && run.phase !== 'idle' && run.phase !== 'summary' && run.phase !== 'result') return;
  // v2: adresteki ?seed= ilk çalışmada kullanılır (aynı ezgiler; hata ayıklama ve uçtan uca test); v1 bugünkü gibi rastgele
  newRun('practice', CONFIG, { count: setup.count, level: setup.level, modes: setup.modes, rng: mulberry32(isV2() ? nextSeed() : (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0) });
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
  dropRecording();
  token++;
  clearTimeout(timer);
  stopAllSound();
  run = null;
  placeCard('ezgi');
  render();
}
/**
 * Merkezi durdurma (istek-7 Aşama 1; app.js haltAll): çalım, dinleme ve kayıt anında durur, bekleyen zamanlayıcılar iptal.
 * Etkin bir soru varsa aşama 'halted' olur; "▶ Devam" o soruyu baştan çalar (tekrar sayılmaz). Sınavda da (bölüm değişince, sayfa gizlenince).
 */
export function haltEzgi() {
  if (!run) return;
  const ph = run.phase;
  if (!['playing', 'preparing', 'listening', 'between'].includes(ph)) return;
  token++;
  clearTimeout(timer);
  stopAllSound();
  dropRecording();
  releaseIfHalf();
  run.frames = [];
  run.haltedFrom = ph;
  run.phase = 'halted';
  render();
}
function onResume() {
  if (run?.phase !== 'halted') return;
  if (run.haltedFrom === 'between') nextMelody(); else playPhase({});
}
/** Bölümden ayrılınca serbest çalışma durur */
export function leaveEzgi() {
  dropRecording();                                  // kayıt bölümden çıkınca silinir
  if (run?.ctx === 'practice' && run.phase !== 'summary') { saveRunHistory(); token++; clearTimeout(timer); stopAllSound(); run = null; keepAwake(false); render(); }
}
function nextMelody() {
  if (run.count && run.index >= run.count) { finishRun(); return; }
  const mel = generateEzgi({ level: run.level, modes: run.modes, seed: Math.floor(run.rng() * 2 ** 32), cfg: run.cfg });   // v1 ya da v2 (MELODY.ENGINE)
  if (!mel) { finishRun(); return; }
  run.mel = mel;
  run.index++;
  run.replays = 0;
  run.attempt = 0;
  run.tries = 1;
  playPhase({});
}
function playPhase({ replay = false }) {
  const tok = ++token;
  clearTimeout(timer);
  stopAllSound();
  dropRecording();                                  // yeni çalım: önceki denemenin kaydı silinir
  run.phase = 'playing';
  const speed = playSpeed();
  run.playedSpeed = speed;
  render();
  const go = () => {
    if (tok !== token) return;
    const total = playMelody(run.mel, replay ? { count: 1, chord: false, cfg: M(), speed } : { cfg: M(), speed }, audioCtx.currentTime + 0.08);
    timer = setTimeout(() => { if (tok === token) afterPlay(tok); }, total * 1000 + 150);
  };
  // Telefon (istek-7 Aşama 2): çalımdan önce mikrofon bırakılır, oturum 'playback', bağlam 'running'
  if (halfDuplex()) preparePlayback().then(go); else go();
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
  startRecording();
  render();
  liveBarStart();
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
  const msPerQ = 60000 / run.mel.tempo / run.mel.beat / (run.playedSpeed || 1);   // yavaşlatılmış çalımda öğrenci de yavaş söyler
  const maxMs = run.mel.totalQ * msPerQ * MM.MAX_SING_FACTOR + 4000;
  liveBarPush(t, Number.isFinite(midi), maxMs);
  // Bitiş sessizliği en az ezginin en uzun notası + 0,6 sn (atlanan uzun bir nota "bitti" sayılmasın)
  const endSilence = Math.max(MM.END_SILENCE_MS, Math.max(...run.mel.notes.map((x) => x.dur)) * msPerQ + 600);
  if ((run.started && t - run.lastVoice > endSilence) || t > maxMs || (!run.started && t > MM.START_TIMEOUT_MS)) finishMelody();
}
/**
 * "Algılıyorum" çubuğu (istek-7 Aşama 3): soldan sağa zamanla ilerler; ses algılanan anlar yeşil, sessiz anlar soluk. Uzunluğu en uzun
 * dinleme süresi (MAX_SING_FACTOR); nota sınırı, nota/ölçü sayısı ya da ritmi belli eden işaret ve perde bilgisi yok.
 */
function liveBarStart() {
  const cv = $('ezgiLive');
  if (!cv) { run.live = null; return; }
  const W = cv.clientWidth || 300, H = cv.clientHeight || 14, dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  const css = getComputedStyle(document.documentElement);
  run.live = { g, W, H, x: 0, ok: css.getPropertyValue('--ok').trim() || '#2E8B57', soft: `rgba(${css.getPropertyValue('--ink-rgb').trim() || '22,22,22'}, .22)` };
}
function liveBarPush(t, voiced, maxMs) {
  const L = run?.live;
  if (!L) return;
  const x = Math.min(L.W, (t / maxMs) * L.W);
  if (x <= L.x) return;
  L.g.fillStyle = voiced ? L.ok : L.soft;
  L.g.fillRect(L.x, 0, x - L.x + 0.6, L.H);
  L.x = x;
}
function finishMelody() {
  if (run?.phase !== 'listening') return;
  const MM = M();
  const v2 = run.mel.engine === 'v2';                // Ezgi v2: başlangıçlar arası ritim, aralık kredisi (istek-5)
  const segs = (v2 ? segmentNotesV2 : segmentNotes)(run.frames, MM);
  // Yavaşlatılmış çalımda tempo bilgisi çalınan tempoya göre (puan göreli, değişmez)
  const heard = v2 && run.playedSpeed && run.playedSpeed !== 1 ? { ...run.mel, tempo: run.mel.tempo * run.playedSpeed } : run.mel;
  const score = v2 ? scoreMelodyV2(heard, segs, MM, settings.fold) : scoreMelody(run.mel, segs, MM, settings.fold);
  const fb = v2 ? melodyFeedbackV2(score, TX(), MM, run.mel) : melodyFeedback(score, TX(), MM);
  // v2: perde eğrisi için yalnız sayılar (zaman, perde); sonraki ezgide sonuçla birlikte bırakılır
  const curve = v2 ? run.frames.filter((f) => Number.isFinite(f.midi)).map((f) => ({ t: Math.round(f.t), midi: f.midi })) : null;
  const res = { title: run.mel.title, mel: run.mel, segs, score, fb, curve };
  run.frames = [];                                  // ölçümler değerlendirmeden sonra bırakılır
  releaseIfHalf();                                  // telefon: dinleme bitti → mikrofon hemen kapalı (istek-7 Aşama 2)
  if (v2) {                                         // Ezgi v2: aynı ezginin denemeleri; sayılan en iyisi (istek-5 Aşama 5)
    res.tries = run.tries || 1;
    const prev = run.attempt ? run.results.at(-1) : null;
    const best = prev && prev.score.total > score.total ? prev : res;
    best.tries = res.tries;
    res.best = best.score.total;
    if (prev) run.results[run.results.length - 1] = best; else run.results.push(res);
  } else if (run.attempt) run.results[run.results.length - 1] = res; else run.results.push(res);
  run.last = res;
  stopRecording(res);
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
const slimResult = (r) => ({ title: r.title, total: r.score.total, pitch: r.score.pitch, rhythm: r.score.rhythm, fb: r.fb, issue: melodyMainIssue([r.score]), ...(r.tries ? { tries: r.tries } : {}) });
/** Serbest v2 ezgi çalışması geçmişe (bir kez; her ezginin en iyi denemesi). v1 serbest çalışma bugünkü gibi kaydedilmez */
function saveRunHistory() {
  if (!run || run.ctx !== 'practice' || run.saved || !run.results.length || run.results[0].mel?.engine !== 'v2') return;
  if (!CONFIG.HISTORY.ENABLED || !CONFIG.PRACTICE.SAVE_HISTORY) return;
  run.saved = true;
  addHistory(makeMelodyHistoryEntry({ results: run.results.map(slimResult), startedAt: run.startedAt, finishedAt: Date.now(), level: run.level, seed: run.index }));
}
function finishRun() {
  token++;
  clearTimeout(timer);
  dropRecording();
  if (run.ctx === 'exam') {
    const { sess, done } = run;
    sess.melody.results = run.results.map(slimResult);
    run = null;
    placeCard('ezgi');
    render();
    done();
    return;
  }
  saveRunHistory();
  run.phase = 'summary';
  keepAwake(false);
  render();
}
function onDone() { if (run?.phase === 'listening') finishMelody(); }
/** "Bir kez daha dinle" (istek-7 Aşama 4): soru başına REPLAYS kez (sınavda ve çalışmada), yalnız dinlerken; kullanılınca kapanır */
function onReplay() {
  if (run?.phase !== 'listening' || run.replays >= M().REPLAYS) return;
  run.replays++;
  playPhase({ replay: true });
}
function onRetry() { if (run?.phase === 'result') { run.attempt = 1; run.tries = (run.tries || 1) + 1; playPhase({}); } }
function onNext() { if (run?.phase === 'result') nextMelody(); }
function onStop() {
  if (!run || run.ctx !== 'practice') return;
  token++;
  clearTimeout(timer);
  stopAllSound();
  dropRecording();
  saveRunHistory();
  if (run.results.length) { run.phase = 'summary'; keepAwake(false); render(); } else { run = null; keepAwake(false); render(); }
}

// ── Kendi sesini dinleme (istek-5 Aşama 4): yalnız bellekte, yalnız o ezgi boyunca ──
// Serbest çalışmada (v2) dinleme sırasında mikrofon akışından MediaRecorder ile kayıt; bitince çözülür (AudioBuffer) ve sonuç
// ekranında "Sesini dinle" / "Ezgiyle art arda". Yeni çalımda, sonraki ezgide, bölümden çıkınca ve sayfa gizlenince silinir.
// Sınavda kayıt yok (sınavda sonuç ekranı yok). MediaRecorder yoksa ya da MELODY.RECORD kapalıysa düğmeler görünmez.
const rec = { mr: null, chunks: [], buf: null, url: null, src: null, audio: null, timer: 0, t0: 0, has: false };
export const recordingState = () => ({ recording: !!rec.mr, has: rec.has });   // uçtan uca test ve tanılama için
function startRecording() {
  dropRecording();
  if (typeof MediaRecorder === 'undefined' || !M().RECORD || run?.ctx !== 'practice' || run.mel?.engine !== 'v2' || !micStream) return;
  try {
    const mr = new MediaRecorder(micStream);
    rec.mr = mr; rec.chunks = []; rec.t0 = performance.now() - run.t0;
    mr.ondataavailable = (e) => { if (e.data?.size) rec.chunks.push(e.data); };
    mr.start();
  } catch (err) { console.warn('[kayıt]', err); rec.mr = null; }
}
function stopRecording(res) {
  const mr = rec.mr;
  rec.mr = null;
  if (!mr) return;
  mr.onstop = async () => {
    const blob = rec.chunks.length ? new Blob(rec.chunks, { type: mr.mimeType || 'audio/webm' }) : null;
    rec.chunks = [];
    if (!blob || run?.last !== res) return;
    try { rec.buf = await audioCtx.decodeAudioData(await blob.arrayBuffer()); }
    catch { rec.url = URL.createObjectURL(blob); }                 // çözülemezse <audio> ile (başa sarmadan)
    if (run?.last !== res) { dropRecording(); return; }
    rec.has = true; res.hasRec = true;
    render();
  };
  try { mr.stop(); } catch { /* zaten durmuş */ }
}
function stopRecPlayback() {
  clearTimeout(rec.timer);
  if (rec.src) { try { rec.src.stop(); } catch { /* */ } rec.src = null; }
  if (rec.audio) { rec.audio.pause(); rec.audio = null; }
}
/** Kaydı tamamen siler (bellekten bırakır) */
export function dropRecording() {
  stopRecPlayback();
  if (rec.mr) { rec.mr.onstop = null; try { rec.mr.stop(); } catch { /* */ } rec.mr = null; }
  rec.chunks = []; rec.buf = null; rec.has = false;
  if (rec.url) { URL.revokeObjectURL(rec.url); rec.url = null; }
  if (run?.last) run.last.hasRec = false;
}
/** "Sesini dinle" (after = false) · "Ezgiyle art arda dinle" (önce hedef ezgi bir kez, sonra kayıt) */
function playRecording(afterMelody) {
  if (!rec.has || run?.phase !== 'result') return;
  stopRecPlayback();
  stopAllSound();
  if (halfDuplex()) releaseMic();                   // kayıt çalınırken mikrofon kapalı (yarı çift yönlü)
  const r = run.last;
  const delay = afterMelody ? playMelody(r.mel, { count: 1, chord: false, cfg: M() }, audioCtx.currentTime + 0.08) * 1000 + 300 : 0;
  const from = Math.max(0, ((r.segs[0]?.start ?? 0) - rec.t0) / 1000 - 0.25);   // sessiz baş atlanır
  rec.timer = setTimeout(() => {
    if (!rec.has || run?.last !== r) return;
    if (rec.buf) {
      const src = audioCtx.createBufferSource();
      src.buffer = rec.buf;
      src.connect(audioCtx.destination);
      src.start(audioCtx.currentTime + 0.03, Math.min(from, Math.max(0, rec.buf.duration - 0.5)));
      rec.src = src;
    } else if (rec.url) {
      rec.audio = new Audio(rec.url);
      rec.audio.play().catch(() => {});
    }
  }, delay);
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
  // Soru sırasında cevap niteliğinde bilgi yok (istek-7 Aşama 4): ölçü, nota sayısı, tempo yalnız sonuçta (sınavda test bitince özette)
  setText($('ezgiTitle'), ph === 'result' && run.last ? run.last.title + devSource(run.last.mel) : ph === 'summary' ? tx.title : run?.mel ? `${tx.title} · ${MELODY_LEVEL_LABEL[run.level]}` : tx.title);
  const status = { idle: tx.hint, starting: 'Hazırlanıyor…', playing: tx.playing, preparing: T('micPreparing'), listening: tx.listening, between: 'Kaydedildi ✓', halted: T('haltedNote'), result: '', summary: '' }[ph] ?? '';
  setText($('ezgiStatus'), status);
  card.dataset.phase = ph;
  show('ezgiMeterWrap', ph === 'listening');
  show('ezgiSetup', ctx === 'practice' && (ph === 'idle' || ph === 'summary'));
  show('ezgiResult', ph === 'result');
  const v2res = ph === 'result' && run.last?.mel?.engine === 'v2';
  card.dataset.engine = v2res ? 'v2' : 'v1';
  show('ezgiView', v2res);
  const helps = v2res && ctx === 'practice';         // çalışma yardımları: yalnız serbest çalışmada (sınavda kapalı)
  show('ezgiSpeed', helps);
  show('ezgiTries', helps && (run.last.tries || 1) > 1);
  if (helps) {
    $('ezgiSpeed').replaceChildren(el('span', 'cx-label', T('MELODY.speedLabel')), ...speedChips(render));
    setText($('ezgiTries'), tx.tries.replace('{n}', String(run.last.tries)).replace('{best}', String(run.last.best)));
  }
  setText($('ezgiRetry'), v2res ? tx.btnRetrySame : tx.btnRetry);
  show('ezgiListen', v2res && !!run.last.hasRec);
  show('ezgiSummary', ph === 'summary');
  show('ezgiStart', ctx === 'practice' && (ph === 'idle' || ph === 'summary' || ph === 'starting'));
  $('ezgiStart').disabled = ph === 'starting';
  show('ezgiDone', ph === 'listening');
  show('ezgiResume', ph === 'halted');
  const replayOk = ph === 'listening' && run.replays < MM.REPLAYS;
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
  const v2 = r.mel.engine === 'v2';
  if (v2) renderViewChips();
  renderLegend(v2);
  requestAnimationFrame(() => drawResultStaff(r));
}
/** Sonuç portesi: v2'de ritimli porte + söylenenler / perde eğrisi; v1'de eski görünüm */
function drawResultStaff(r) {
  if (!r) return;
  if (r.mel.engine === 'v2') drawRhythmStaff($('ezgiStaff'), r.mel, { score: r.score, segs: r.segs, curve: r.curve, view: resultView(), fold: settings.fold });
  else drawMelodyStaff($('ezgiStaff'), r);
}
const VIEWS = ['both', 'notes', 'curve'];
const resultView = () => (VIEWS.includes(loadUiState().ezgiView) ? loadUiState().ezgiView : 'both');
function renderViewChips() {
  const tx = TX(), v = resultView();
  const label = { both: tx.viewBoth, notes: tx.viewNotes, curve: tx.viewCurve };
  $('ezgiView').replaceChildren(...VIEWS.map((k) => chip(label[k], v === k, () => { saveUiState({ ezgiView: k }); renderViewChips(); renderLegend(true); drawResultStaff(run?.last); })));
}
/** Açıklama satırı (yazılar TEXTS'ten, textContent) */
function renderLegend(v2) {
  const tx = TX(), box = $('ezgiLegend'), v = resultView();
  if (!box) return;
  const items = v2
    ? [['lg-target', tx.lgTarget], ...(v !== 'curve' ? [['lg-ok', tx.lgOk], ['lg-mid', tx.lgMid], ['lg-off', tx.lgOff]] : []), ...(v !== 'notes' ? [['lg-curve', tx.lgCurve]] : []), ['lg-off', tx.lgMissed]]
    : [['lg-target', '○ hedef'], ['lg-ok', '━ doğru'], ['lg-mid', '━ yakın'], ['lg-off', '━ uzak']];
  box.replaceChildren(...items.map(([c, t]) => el('span', c, t)));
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
  $('ezgiResume').addEventListener('click', onResume);
  $('ezgiEnd').addEventListener('click', () => $('endBtn').click());
  window.addEventListener('resize', () => { if (run?.phase === 'result') drawResultStaff(run.last); });
  // Renk modu değişince portenin renkleri yeniden okunur
  new MutationObserver(() => { if (run?.phase === 'result') drawResultStaff(run.last); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-color'] });
  $('ezgiListenSelf').addEventListener('click', () => playRecording(false));
  $('ezgiListenBoth').addEventListener('click', () => playRecording(true));
  document.addEventListener('visibilitychange', () => { if (document.hidden && rec.has) { dropRecording(); render(); } });
  window.addEventListener('pagehide', () => dropRecording());
  render();
}
