// Solfej Lab — js/mic.js
// Mikrofon (getUserMedia, işlemsiz giriş) ve perde algılama kurulumu (YIN / pitchy-MPM).

import { CONFIG } from './config.js';
import { MedianFilter, YinDetector, autoGateDb, dbToLin, looksLikeHeadphones, pitchProfile, resolveDuplex, rootMeanSquare } from './pure.js';
import { audioCtx, isTouchDevice, loadPitchy, mobileAudio, setAudioSession, sleep, ensureRunning, logAudio, setMicOpenFlag, waitRunning } from './audio.js';
import { bgPaused, examActive, renderDetectorChip, setMicChip, showAlert, showNotice, tracker, ui, updateLatencyChip, updateThresholdUi } from './ui.js';
import { assignRafId, frame, hardReset, onAnalysisChunk, rafId } from './app.js';

// ───────────────────────────────────────────────────────────────────────
// 4) MİKROFON & PERDE ALGILAMA
// ───────────────────────────────────────────────────────────────────────
export const settings = { fold: true, rmsDb: CONFIG.PITCH.NOISE_GATE_DB, deviceId: null };
export let rmsLinear = dbToLin(settings.rmsDb);

export let micStream = null, micSource = null, analyser = null;
export let detector = null, detectorKey = '';
export let timeBuf = new Float32Array(2048);
export let medianFilter = new MedianFilter(CONFIG.PITCH.MEDIAN_FRAMES);

/** Analiz penceresi: 'auto' → 48 kHz'de 2048 örnek (≈ 43 ms); 96 kHz'de 4096 (aynı süre) */
export function analysisSize(sampleRate) {
  const c = CONFIG.PITCH.FFT_SIZE;
  return c === 'auto' ? 2048 * Math.max(1, Math.round(sampleRate / 48000)) : c;
}

/** Algılayıcıyı gerçek çıktısıyla sınar: 220 Hz temiz sinüs → ≈ 220 Hz ve yüksek netlik beklenir */
export function probeDetector(det, sampleRate) {
  const probe = new Float32Array(det.size);
  for (let i = 0; i < probe.length; i++) probe[i] = 0.5 * Math.sin((2 * Math.PI * 220 * i) / sampleRate);
  const [pitch, clarity] = det.findPitch(probe, sampleRate);
  if (!(Math.abs(pitch - 220) < 2.2 && clarity > 0.9)) throw new Error(`beklenmeyen çıktı: ${pitch} Hz / netlik ${clarity}`);
  return det;
}

/** YIN; 88,2/96 kHz gibi yüksek örnekleme hızlarında 48 kHz eşdeğerine indirgenir (CPU yükü sabit kalır) */
export function createYinDetector(size, sampleRate) {
  const factor = Math.max(1, Math.round(sampleRate / 48000));
  const n = Math.floor(size / factor);
  const P = CONFIG.PITCH;
  const yin = new YinDetector(n, { threshold: P.YIN_THRESHOLD, adaptiveK: P.YIN_ADAPTIVE_K, minFreq: P.MIN_FREQ, maxFreq: P.MAX_FREQ });
  const tmp = factor > 1 ? new Float32Array(n) : null;
  return probeDetector({
    name: 'YIN',
    size,
    findPitch(buf, sr) {
      if (!tmp) return yin.findPitch(buf, sr);
      for (let i = 0; i < n; i++) {
        let s = 0;
        for (let k = 0; k < factor; k++) s += buf[i * factor + k];
        tmp[i] = s / factor;
      }
      return yin.findPitch(tmp, sr / factor);
    },
  }, sampleRate);
}

export function createMpmDetector(pitchy, size, sampleRate) {
  try {
    const det = pitchy.PitchDetector.forFloat32Array(size);
    return probeDetector({ name: 'MPM', size, findPitch: (buf, sr) => det.findPitch(buf, sr) }, sampleRate);
  } catch (err) {
    throw Object.assign(new Error(`pitchy uyumsuz: ${err?.message || err}`), { code: 'PITCHY_API' });
  }
}

/** CONFIG.PITCH'e göre algılayıcıyı (yeniden) kurar. MPM yüklenemezse YIN'e düşer. */
export async function setupDetector() {
  const sr = audioCtx.sampleRate, size = analysisSize(sr), P = CONFIG.PITCH;
  const key = [P.ALGORITHM, size, P.YIN_THRESHOLD, P.YIN_ADAPTIVE_K, P.MIN_FREQ, P.MAX_FREQ].join('|');
  if (detector && key === detectorKey) return detector;
  let det = null;
  if (P.ALGORITHM === 'MPM') {
    try { det = createMpmDetector(await loadPitchy(), size, sr); }
    catch (err) {
      console.warn('[MPM] kullanılamıyor, YIN ile devam ediliyor:', err);
      showNotice('pitchy (MPM) yüklenemedi; dahili YIN algılayıcı kullanılıyor.');
    }
  }
  if (!det) det = createYinDetector(size, sr);
  detector = det;
  detectorKey = key;
  if (timeBuf.length !== size) timeBuf = new Float32Array(size);
  if (analyser && analyser.fftSize !== size) analyser.fftSize = size;
  refreshPitchProfile();
  renderDetectorChip();
  return det;
}

export async function startMic(deviceId) {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw Object.assign(new Error('getUserMedia yok'), { code: 'INSECURE' });
  }
  stopMic();

  const audio = {
    echoCancellation: false,    // tarayıcının "ses iyileştirmeleri" perdeyi bozar ve gecikme ekler
    noiseSuppression: false,
    autoGainControl: false,
    channelCount: 1,
    latency: { ideal: 0 },      // mümkün olan en küçük giriş tamponu (ipucu)
  };
  if (deviceId) audio.deviceId = { exact: deviceId };

  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio });
  } catch (err) {
    if (err.name === 'OverconstrainedError' && deviceId) {          // seçili cihaz artık yok → varsayılana dön
      settings.deviceId = null;
      return startMic(null);
    }
    throw err;
  }

  const track = stream.getAudioTracks()[0];
  track?.addEventListener('ended', onMicLost);
  micSettings = track?.getSettings?.() || null;     // tarayıcının gerçekten uyguladığı ayarlar (tanılama)
  micStream = stream;
  setAudioSession('play-and-record');               // iOS: mikrofon + çalım aynı oturumda (destek varsa)
  setMicOpenFlag(true);
  logAudio('open', { settings: micSettings ? { ec: micSettings.echoCancellation ?? null, ns: micSettings.noiseSuppression ?? null, agc: micSettings.autoGainControl ?? null } : null });
  micSource = audioCtx.createMediaStreamSource(stream);
  analyser = audioCtx.createAnalyser();
  analyser.fftSize = analysisSize(audioCtx.sampleRate);
  analyser.smoothingTimeConstant = 0;
  micSource.connect(analyser);                                       // hoparlöre BAĞLANMAZ → geri besleme yok

  setMicChip(true, 'Mikrofon açık');
  if (track) updateLatencyChip(track);
  refreshDevices();
  if (CONFIG.AUDIO.MOBILE_FIX) detectHeadphones();
  await attachWorklet();
  if (!rafId) assignRafId(requestAnimationFrame(frame));
}

// ── Yarı çift yönlü ses (istek-4 A4) ──
// Telefonda mikrofon açıkken işletim sistemi ses oturumunu "görüşme" kipine alır: ses ahizeden ve kısık gelir. Yarı çift yönlüde
// referans ses çalarken mikrofon izleri tamamen bırakılır (track.stop) ve oturum 'playback' olur; çalım bitince yeniden açılır.
// İzin bir kez verildikten sonra aynı sayfada yeniden sorulmaz (getUserMedia izni hatırlar).
export let micReleased = false, lastReopenMs = 0, headphonesLikely = false;
export const halfDuplex = () => CONFIG.AUDIO.MOBILE_FIX
  && resolveDuplex(CONFIG.AUDIO.DUPLEX, { touch: isTouchDevice(), headphones: headphonesLikely }) === 'yari';
/**
 * Çalımdan hemen önce (istek-7 Aşama 2): mikrofon izleri bırakılmış (track.stop, kaynak ayrılmış), ses oturumu 'playback', AudioContext
 * 'running' (değilse sürdürülür / yeniden kurulur). Bağlam açılamazsa "Sesi aç" beklenir (dokununca sürer). @returns {Promise<boolean>}
 */
export async function preparePlayback() {
  if (micStream) releaseMic();
  setAudioSession('playback');
  let ok = await ensureRunning();
  if (!ok) { logAudio('blocked', { ok: false }); window.dispatchEvent(new CustomEvent('solfej:audiostate', { detail: audioCtx?.state })); ok = await waitRunning(); }
  logAudio('play', { ok });
  return ok;
}
/** Dinleme bittiğinde / soru aralarında (yarı çift yönlü): mikrofon hemen bırakılır, oturum 'playback' */
export function releaseIfHalf() { if (halfDuplex() && micStream) releaseMic(); }
/** Çalım başında: mikrofonu bırak, oturumu 'playback' yap */
export function releaseMic() {
  if (!micStream) return;
  detachWorklet();
  micStream.getTracks().forEach((t) => t.stop());
  if (micSource) micSource.disconnect();
  micStream = null; micSource = null; analyser = null;
  micReleased = true;
  setAudioSession('playback');
  setMicOpenFlag(false);
  logAudio('release');
  setMicChip(false, 'Mikrofon beklemede');
}
/** Çalım sonunda: mikrofonu yeniden aç; açılma süresini (ms) döndürür */
export async function reopenMic() {
  const t0 = performance.now();
  await startMic(settings.deviceId);
  micReleased = false;
  lastReopenMs = Math.round(performance.now() - t0);
  return lastReopenMs;
}
/** Kulaklık tahmini: cihaz adlarında kulaklık/headset/AirPods/Bluetooth geçiyor mu (adlar izinden sonra görünür) */
export async function detectHeadphones() {
  try {
    const list = await navigator.mediaDevices.enumerateDevices();
    headphonesLikely = looksLikeHeadphones(list.filter((d) => d.kind === 'audiooutput' || d.kind === 'audioinput').map((d) => d.label));
  } catch { headphonesLikely = false; }
  return headphonesLikely;
}

// ── Mobil algılama (istek-4 A5) ──
// AudioWorklet: ölçüm çizimden ayrı, sabit adımlarla (PITCH.WORKLET_HOP); yoksa ya da MOBILE_FIX kapalıysa çizim döngüsünde (eski yol).
export let workletNode = null, workletSink = null, analysisMode = 'raf', micSettings = null, autoGate = null;
export let prof = pitchProfile(CONFIG, false);     // algılama profili (mobil / masaüstü)
let workletLoadedFor = null;
export async function attachWorklet() {
  detachWorklet();
  if (!CONFIG.AUDIO.MOBILE_FIX || !micSource || !audioCtx?.audioWorklet || typeof AudioWorkletNode === 'undefined') return false;
  try {
    if (workletLoadedFor !== audioCtx) {
      const u = new URL('./worklet/olcum.js', import.meta.url);
      u.search = new URL(import.meta.url).search;   // sürüm etiketi (önbellek)
      await audioCtx.audioWorklet.addModule(u.href);
      workletLoadedFor = audioCtx;
    }
    if (!micSource) return false;                   // bu arada mikrofon bırakıldı
    const node = new AudioWorkletNode(audioCtx, 'solfej-olcum', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], processorOptions: { hop: CONFIG.PITCH.WORKLET_HOP } });
    const sink = audioCtx.createGain();
    sink.gain.value = 0;                            // sessiz: işlemcinin çalışması için hoparlör zincirine bağlı
    micSource.connect(node);
    node.connect(sink);
    sink.connect(audioCtx.destination);
    node.port.onmessage = (e) => onAnalysisChunk(e.data);
    workletNode = node; workletSink = sink; analysisMode = 'worklet';
    return true;
  } catch (err) {
    console.warn('[AudioWorklet] kullanılamıyor, çizim döngüsüyle ölçülüyor:', err);
    detachWorklet();
    return false;
  }
}
export function detachWorklet() {
  if (workletNode) {
    workletNode.port.onmessage = null;
    try { workletNode.disconnect(); workletSink.disconnect(); } catch { /* yoksay */ }
  }
  workletNode = null; workletSink = null; analysisMode = 'raf';
}
/** Profil ve ona bağlı süzgeçler: mobilde (MOBILE_FIX + dokunmatik) PITCH.MOBILE */
export function refreshPitchProfile() {
  prof = pitchProfile(CONFIG, mobileAudio());
  medianFilter = new MedianFilter(prof.MEDIAN_FRAMES);
  tracker.graceMs = prof.mobile ? prof.SUSTAIN_DROPOUT_GRACE_MS : undefined;
}
/** Otomatik gürültü eşiği: ilk AUTO_GATE.MEASURE_MS oda gürültüsü → eşik = gürültü + MARGIN_DB (sınırlar içinde). Yalnız MOBILE_FIX */
export async function calibrateGate() {
  if (!CONFIG.AUDIO.MOBILE_FIX || !analyser) return null;
  const G = CONFIG.PITCH.AUTO_GATE, buf = new Float32Array(analyser.fftSize), list = [];
  const t0 = performance.now();
  while (performance.now() - t0 < G.MEASURE_MS) {
    await sleep(40);
    if (!analyser) return null;
    analyser.getFloatTimeDomainData(buf);
    list.push(rootMeanSquare(buf));
  }
  const db = autoGateDb(list, G);
  settings.rmsDb = db;
  rmsLinear = dbToLin(db);
  autoGate = { db, frames: list.length };
  updateThresholdUi();
  return db;
}

export function stopMic() {
  detachWorklet();
  if (micStream) micStream.getTracks().forEach((t) => { t.onended = null; t.stop(); });
  if (micSource) micSource.disconnect();
  micStream = null; micSource = null; analyser = null;
  setMicChip(false, 'Mikrofon kapalı');
  setMicOpenFlag(false);
}

export async function ensureMic() {
  if (analyser && micStream?.active && micStream.getAudioTracks()[0]?.readyState !== 'ended') return;
  await startMic(settings.deviceId);
}

export function onMicLost() {
  stopMic();
  // Telefon arka plana geçince tarayıcı mikrofonu kapatabilir: oturum silinmez, dönünce "Devam et" mikrofonu yeniden açar
  if (document.hidden || bgPaused) { setMicChip(false, 'Mikrofon durdu'); return; }
  setMicChip(false, 'Giriş koptu');
  hardReset();
  showAlert('Ses girişi kesildi (cihaz çıkarılmış olabilir). Girişi kontrol edip yeniden başlayın.');
}

export async function refreshDevices() {
  if (!navigator.mediaDevices?.enumerateDevices) return;
  const list = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput');
  ui.device.replaceChildren();
  list.forEach((d, i) => ui.device.add(new Option(d.label || `Giriş ${i + 1}`, d.deviceId)));
  const current = micStream?.getAudioTracks()[0]?.getSettings().deviceId;
  if (current && [...ui.device.options].some((o) => o.value === current)) ui.device.value = current;
  ui.device.disabled = list.length === 0 || examActive();      // sınav sürerken giriş değiştirilemez
}

export function explainError(err) {
  if (err?.code === 'PITCHY_LOAD') return 'Perde algılama kütüphanesi (pitchy) yüklenemedi. İnternet bağlantınızı kontrol edin ya da Ayarlar\'dan YIN\'i seçin.';
  if (err?.code === 'PITCHY_API')  return 'pitchy beklenen biçimde çalışmadı (sürüm / API uyumsuzluğu olabilir). Ayrıntı için tarayıcı konsoluna bakın.';
  if (err?.code === 'NO_WEBAUDIO') return 'Bu tarayıcı Web Audio API desteklemiyor.';
  if (err?.code === 'INSECURE' || err?.name === 'SecurityError') return 'Mikrofon için sayfa https veya http://localhost üzerinden açılmalıdır.';
  switch (err?.name) {
    case 'NotAllowedError':  return micDeniedText();
    case 'NotFoundError':    return 'Ses girişi bulunamadı. Ses kartınızın bağlı ve işletim sisteminde etkin olduğundan emin olun.';
    case 'NotReadableError': return mobileDevice()
      ? 'Mikrofon açılamadı: başka bir uygulama (telefon görüşmesi, ses kaydı, görüntülü arama) kullanıyor olabilir. O uygulamayı kapatıp "Başlat"a yeniden dokunun.'
      : 'Ses girişi açılamadı; başka bir uygulama (ör. ASIO/özel mod) kullanıyor olabilir.';
    case 'AbortError':       return 'Mikrofon açılırken kesildi (ör. arama geldi ya da uygulama arka plana geçti). "Başlat"a yeniden dokunun.';
    case 'OverconstrainedError': return 'Seçili ses girişi bu ayarlarla açılamadı. Ayarlar → Ses ve algılama bölümünden başka bir giriş seçin.';
    default:                 return `Beklenmeyen hata: ${err?.message || err}`;
  }
}
/** Dokunmatik ana işaretçi (telefon / tablet) */
const mobileDevice = () => !!window.matchMedia?.('(pointer: coarse)').matches;
/** Mikrofon izni reddedildi: cihaza göre nereden açılacağını söyler */
function micDeniedText() {
  const ua = navigator.userAgent || '';
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const head = 'Mikrofon izni verilmedi; uygulama sesinizi duyamıyor.';
  if (ios) return `${head} iPhone/iPad: adres çubuğundaki "aA" (ya da ⓘ) simgesine dokunun → Web Sitesi Ayarları → Mikrofon → İzin Ver. İzin sorulmuyorsa Ayarlar → Safari → Mikrofon bölümüne bakın. Sonra "Başlat"a yeniden dokunun.`;
  if (/Android/.test(ua)) return `${head} Android: adres çubuğundaki kilit simgesine dokunun → İzinler → Mikrofon → İzin ver. Hâlâ olmuyorsa telefonun Ayarlar → Uygulamalar → tarayıcı → İzinler bölümünde mikrofonu açın. Sonra "Başlat"a yeniden dokunun.`;
  return `${head} Adres çubuğundaki izin simgesinden mikrofona izin verip tekrar deneyin.`;
}

// ── Başka modüllerin değiştirdiği paylaşılan değişkenler ──
// ES modüllerinde içe aktarılan bir değişkene atama yapılamaz (okuma her zaman güncel değeri verir).
// Bu yüzden değişkenin sahibi olan modül küçük atayıcılar (setter) dışa açar.
export function assignRmsLinear(v) { rmsLinear = v; }
export function assignMedianFilter(v) { medianFilter = v; }
