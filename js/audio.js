// Solfej Lab — js/audio.js
// Kütüphane yükleyici (CDN adreslerini sırayla dener) ve ses motoru: tek AudioContext, Tone.js piyano, yedek sentez.

import { CONFIG, IS_DEV } from './config.js';
import { isYeniTema, melodyPlaybackPlan, pianoSampleMap, playbackPlan, rhythmPlaybackPlan, tonicChord } from './pure.js';
import { renderEngineChip, showNotice } from './ui.js';
import { T } from './settings.js';

// ───────────────────────────────────────────────────────────────────────
// 2) KÜTÜPHANE YÜKLEYİCİ — klasik <script> (UMD global) ve ES modülü (CDN, sırayla)
// ───────────────────────────────────────────────────────────────────────
export const libCache = new Map();
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function injectScript(url, timeoutMs) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    const done = (fn, arg) => { clearTimeout(t); s.onload = s.onerror = null; fn(arg); };
    const t = setTimeout(() => { s.remove(); done(reject, new Error(`zaman aşımı: ${url}`)); }, timeoutMs);
    s.src = url;
    s.async = true;
    s.onload = () => done(resolve);
    s.onerror = () => { s.remove(); done(reject, new Error(`yüklenemedi: ${url}`)); };
    document.head.append(s);
  });
}

/** UMD betiğini (Tone.js, VexFlow) yükler; getGlobal() hazır nesneyi döndürene kadar adresleri sırayla dener */
export function loadScriptGlobal(urls, getGlobal, name) {
  const ready = getGlobal();
  if (ready) return Promise.resolve(ready);
  if (!libCache.has(name)) {
    const p = (async () => {
      let lastErr = null;
      for (const url of urls) {
        try {
          await injectScript(url, CONFIG.LIBS.TIMEOUT_MS);
          const g = getGlobal();
          if (g) return g;
          lastErr = new Error(`${name} yüklendi ama beklenen nesne bulunamadı (${url})`);
        } catch (err) {
          lastErr = err;
          console.warn(`[${name}]`, err.message);
        }
      }
      throw Object.assign(new Error(`${name} yüklenemedi`), { code: 'LIB_LOAD', lib: name, cause: lastErr });
    })();
    libCache.set(name, p);
    p.catch(() => libCache.delete(name));            // başarısızlıkta yeniden denemeye izin ver
  }
  return libCache.get(name);
}

// pitchy (yalnızca PITCH.ALGORITHM = 'MPM' iken). Not: pitchy McLeod Pitch Method (MPM) uygular, YIN değil.
export let pitchyPromise = null;
export function loadPitchy() {
  if (!pitchyPromise) {
    pitchyPromise = (async () => {
      for (const url of CONFIG.LIBS.PITCHY) {
        try {
          const mod = await Promise.race([import(url), sleep(CONFIG.LIBS.TIMEOUT_MS).then(() => { throw new Error('zaman aşımı'); })]);
          if (mod.PitchDetector) return mod;
        } catch (err) {
          console.warn('[pitchy] yüklenemedi:', url, err);
        }
      }
      throw Object.assign(new Error('pitchy yüklenemedi'), { code: 'PITCHY_LOAD' });
    })().catch((err) => { pitchyPromise = null; throw err; });
  }
  return pitchyPromise;
}


// ───────────────────────────────────────────────────────────────────────
// 3) SES MOTORU — tek AudioContext · Tone.js piyano · yedek sentez
// ───────────────────────────────────────────────────────────────────────
export let audioCtx = null;                    // tek AudioContext: piyano, sentez ve mikrofon analizi aynı saatte
export let masterGain = null;
export let outBus = null, limiter = null;       // çıkış: ses düzeyi (AUDIO.VOLUME) ve MOBILE_FIX açıkken sınırlayıcı
/** Dokunmatik cihaz (telefon / tablet) */
export const isTouchDevice = () => !!window.matchMedia?.('(pointer: coarse)').matches;
/** Mobil düzeltmeler bu cihazda etkin mi (MOBILE_FIX açık ve dokunmatik) */
export const mobileAudio = () => CONFIG.AUDIO.MOBILE_FIX && isTouchDevice();
/** Çıkış zincirini ayara göre kurar (ayar değişince yeniden çağrılır). Varsayılanlarda (VOLUME 1, MOBILE_FIX kapalı) ses değişmez */
export function applyOutputChain() {
  if (!audioCtx) return;
  const A = CONFIG.AUDIO;
  outBus.gain.value = A.VOLUME;
  masterGain.gain.value = mobileAudio() ? A.MOBILE_MASTER_GAIN : A.MASTER_GAIN;
  if (piano.sampler?.volume) piano.sampler.volume.value = mobileAudio() ? A.MOBILE_PIANO_DB : A.PIANO.VOLUME_DB;
  outBus.disconnect();
  if (A.MOBILE_FIX) {
    if (!limiter) limiter = audioCtx.createDynamicsCompressor();
    const L = A.LIMITER;
    limiter.threshold.value = L.THRESHOLD_DB; limiter.knee.value = L.KNEE_DB; limiter.ratio.value = L.RATIO;
    limiter.attack.value = L.ATTACK_S; limiter.release.value = L.RELEASE_S;
    outBus.connect(limiter);
    limiter.connect(audioCtx.destination);
  } else {
    limiter?.disconnect();
    outBus.connect(audioCtx.destination);
  }
}
export let voiceWave = null;
export const activeVoices = new Set();         // susturma için çalan sentez sesleri
export const piano = { state: 'off', sampler: null, promise: null, error: null };   // off · loading · ready · failed
export let toneContextSet = false;

export function createVoiceWave(ctx) {
  // Yedek tını: sinüs temel + hızla sönen birkaç harmonik (yumuşak, net bir referans)
  const amps = [1, 0.30, 0.10, 0.04, 0.015];
  const real = new Float32Array(amps.length + 1);
  const imag = new Float32Array(amps.length + 1);
  amps.forEach((a, i) => { imag[i + 1] = a; });
  return ctx.createPeriodicWave(real, imag);
}

/**
 * AudioContext'i oluşturur. Sayfa açılışında çağrılır (tarayıcı "askıda" başlatır, piyano örnekleri
 * bu sırada çözülür); ilk tıklamada ensureAudio() ile başlatılır.
 */
export function createAudioContext() {
  if (audioCtx) return audioCtx;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) throw Object.assign(new Error('Web Audio API yok'), { code: 'NO_WEBAUDIO' });
  audioCtx = new Ctx({ latencyHint: 'interactive' });
  masterGain = audioCtx.createGain();
  masterGain.gain.value = CONFIG.AUDIO.MASTER_GAIN;
  outBus = audioCtx.createGain();
  masterGain.connect(outBus);
  applyOutputChain();
  voiceWave = createVoiceWave(audioCtx);
  // Ses bağlamı askıya alınınca (iOS arka plan, arama, Android pil tasarrufu) arayüz "Sesi aç" mesajı gösterir (app.js)
  audioCtx.addEventListener?.('statechange', () => window.dispatchEvent(new CustomEvent('solfej:audiostate', { detail: audioCtx.state })));
  return audioCtx;
}
/** Ses bağlamı oluşturulmuş ama çalışmıyor mu (suspended / iOS 'interrupted') */
export const audioSuspended = () => !!audioCtx && audioCtx.state !== 'running' && audioCtx.state !== 'closed';

export async function ensureAudio() {
  createAudioContext();
  // Kullanıcı jesti ("Başlat" dokunuşu) içinde çağrılır. iOS'ta bağlam 'interrupted' iken resume() hiç
  // sonuçlanmayabilir; en fazla 1,5 sn beklenir, hâlâ askıdaysa arayüz "Sesi açmak için dokun" gösterir.
  if (audioCtx.state !== 'running') await Promise.race([audioCtx.resume().catch(() => {}), sleep(1500)]);
  unlockAudio();
}

/**
 * iPhone/iPad: ses ancak dokunuşla başlar. İlk dokunuşta (ve her başlatmada) AudioContext sürdürülür,
 * kısa sessiz bir örnek çalınır (iOS sesi "açar") ve Tone.js yüklüyse başlatılır. Tekrar çağrılması zararsız.
 */
export let audioUnlocked = false;
export function unlockAudio() {
  try {
    createAudioContext();
    if (audioCtx.state !== 'running') audioCtx.resume().catch(() => {});
    if (!audioUnlocked) {
      const buf = audioCtx.createBuffer(1, 1, audioCtx.sampleRate);
      const src = audioCtx.createBufferSource();
      src.buffer = buf;
      src.connect(audioCtx.destination);
      src.start(0);
      audioUnlocked = true;
    }
    window.Tone?.start?.().catch?.(() => {});
  } catch { /* desteklenmiyorsa sessizce geç */ }
}
/** Tarayıcı destekliyorsa (Safari 16.4+) ses oturumu: mikrofon açıkken 'play-and-record' */
export function setAudioSession(type) {
  try { if (navigator.audioSession && navigator.audioSession.type !== type) navigator.audioSession.type = type; } catch { /* yoksay */ }
}

/** Tone.js + Salamander piyano örneklerini hazırlar. Başarısızlıkta false döner (yedek sentez kullanılır). */
export function preparePiano() {
  if (CONFIG.AUDIO.INSTRUMENT !== 'piano') return Promise.resolve(false);
  if (piano.promise) return piano.promise;
  const P = CONFIG.AUDIO.PIANO;
  piano.state = 'loading';
  piano.error = null;
  renderEngineChip();
  piano.promise = (async () => {
    window.TONE_SILENCE_LOGGING = true;
    const Tone = await loadScriptGlobal(CONFIG.LIBS.TONE, () => (window.Tone?.Sampler ? window.Tone : null), 'Tone.js');
    createAudioContext();
    if (!toneContextSet) { Tone.setContext(audioCtx); toneContextSet = true; }   // Tone aynı AudioContext'i kullanır
    const urls = pianoSampleMap(CONFIG.REGISTER, P.SAMPLE_EVERY, P.FILE_PATTERN);
    const sampler = await new Promise((resolve, reject) => {
      let s = null;
      const timer = setTimeout(() => reject(new Error('piyano örnekleri zaman aşımına uğradı')), P.LOAD_TIMEOUT_MS);
      s = new Tone.Sampler({
        urls,
        baseUrl: P.BASE_URL,
        release: P.RELEASE_S,
        onload: () => { clearTimeout(timer); setTimeout(() => resolve(s), 0); },
        onerror: (e) => { clearTimeout(timer); reject(e instanceof Error ? e : new Error(String(e))); },
      });
      // Piyano da ana çıkış zincirinden geçer (ses düzeyi, sınırlayıcı); Tone eski sürümse doğrudan hoparlöre
      if (typeof s.connect === 'function' && (CONFIG.AUDIO.MOBILE_FIX || CONFIG.AUDIO.VOLUME !== 1)) s.connect(outBus);
      else s.toDestination();
      s.volume.value = mobileAudio() ? CONFIG.AUDIO.MOBILE_PIANO_DB : P.VOLUME_DB;
    });
    piano.sampler = sampler;
    piano.state = 'ready';
    renderEngineChip();
    return true;
  })().catch((err) => {
    console.warn('[piyano] kullanılamıyor, dahili sentez kullanılacak:', err);
    piano.state = 'failed';
    piano.error = err;
    renderEngineChip();
    // Yeni tema kullanıcı sitesinde kısa metin; ayrıntı yalnız geliştirici sitesinde (istek-4 A3)
    showNotice(isYeniTema() && !IS_DEV ? T('pianoFailedShort') : `Piyano örnekleri yüklenemedi (internet / CDN); dahili sentez sesi kullanılıyor.${isYeniTema() && err?.message ? ` [${err.message}]` : ''}`);
    return false;
  });
  return piano.promise;
}

export function resetPiano() {
  try { piano.sampler?.dispose?.(); } catch { /* yoksay */ }
  Object.assign(piano, { state: 'off', sampler: null, promise: null, error: null });
}

/** Yedek sentez: tek ses, ADSR benzeri zarf (AudioParam zamanlaması, örnek-hassasiyetinde) */
export function playVoice(freq, when, holdSec, peak) {
  const osc = audioCtx.createOscillator();
  const env = audioCtx.createGain();
  osc.setPeriodicWave(voiceWave);
  osc.frequency.value = freq;

  const attack = 0.03, decayTau = 0.35, sustain = 0.72, tau = CONFIG.AUDIO.SYNTH_RELEASE_TAU;
  const releaseAt = when + holdSec;
  env.gain.value = 0;
  env.gain.setValueAtTime(0, when);
  env.gain.linearRampToValueAtTime(peak, when + attack);             // atak (tıkırtısız)
  env.gain.setTargetAtTime(peak * sustain, when + attack, decayTau);   // yumuşak sönüm
  env.gain.setTargetAtTime(0, releaseAt, tau);                         // bırakma

  osc.connect(env).connect(masterGain);
  osc.start(when);
  osc.stop(releaseAt + tau * 8);

  const voice = { osc, env };
  activeVoices.add(voice);
  osc.onended = () => { osc.disconnect(); env.disconnect(); activeVoices.delete(voice); };
}

/** Sesleri AYNI ANDA (armonik) çalar: piyano hazırsa piyano, değilse yedek sentez */
export function playHarmonic(notes, durationSec, when) {
  if (!notes.length) return 'none';
  if (CONFIG.AUDIO.INSTRUMENT === 'piano' && piano.state === 'ready') {
    try {
      piano.sampler.triggerAttackRelease(notes.map((n) => n.freq), durationSec, when, CONFIG.AUDIO.PIANO.VELOCITY);
      return 'piano';
    } catch (err) {
      console.warn('[piyano] çalınamadı → sentez', err);
    }
  }
  const peak = 0.6 / Math.sqrt(notes.length);                        // ses sayısına göre seviye → kırpılma yok
  for (const n of notes) playVoice(n.freq, when, durationSec, peak);
  return 'synth';
}

/**
 * Çalım planına göre çalar: 'melodic' ayrı ayrı (söyleme sırasıyla; varsayılan alttan yukarı) · 'both' önce ayrı, sonra birlikte · 'harmonic' birlikte.
 * Planı ve süreyi playbackPlan() (PURE) verir. @returns {number} toplam süre (sn)
 */
export function playMelodic(notes, mode = 'melodic', when = audioCtx.currentTime + 0.06) {
  const plan = playbackPlan(mode, notes.length, CONFIG.AUDIO);
  for (const st of plan.steps) playHarmonic(st.indices.map((i) => notes[i]), st.dur, when + st.start);
  return plan.total;
}

/**
 * Ezgi (istek-4 B2): tonik akoru → kısa sessizlik → melodi seçilen tempoda, PLAY_COUNT kez (plan: melodyPlaybackPlan, PURE).
 * Piyano yoksa yedek sentez (playHarmonic). opts: { count, chord }. @returns {number} toplam süre (sn)
 */
export function playMelody(mel, opts = {}, when = audioCtx.currentTime + 0.08) {
  const M = opts.cfg || CONFIG.MELODY;
  const plan = melodyPlaybackPlan(mel, M, opts);
  const chord = tonicChord(mel);
  for (const ev of plan.events) {
    if (ev.kind === 'chord') playHarmonic(chord, ev.dur, when + ev.start);
    else playHarmonic([mel.notes[ev.index]], ev.dur, when + ev.start);
  }
  return plan.total;
}

/**
 * Kısa vurmalı ses (sentez): kind 'block' tahta blok benzeri (perdesi hızla düşen kısa sinüs + bant geçiren gürültü tıkı),
 * 'click' metronom (accent 2 güçlü, 1 yarı, 0 zayıf), 'tap' öğrencinin vuruşu (daha kısık, daha tiz). Susturma için activeVoices'ta.
 */
export function playPercussive(kind, when, accent = 0) {
  if (!audioCtx) return;
  const f = kind === 'block' ? 820 : kind === 'tap' ? 1650 : accent === 2 ? 1500 : accent === 1 ? 1250 : 1000;
  const peak = kind === 'block' ? 0.75 : kind === 'tap' ? 0.28 : accent ? 0.5 : 0.32;
  const decay = kind === 'block' ? 0.07 : 0.035;
  const osc = audioCtx.createOscillator(), env = audioCtx.createGain();
  osc.type = kind === 'block' ? 'sine' : 'triangle';
  osc.frequency.setValueAtTime(f * 1.25, when);
  osc.frequency.exponentialRampToValueAtTime(f, when + 0.012);
  env.gain.setValueAtTime(0, when);
  env.gain.linearRampToValueAtTime(peak, when + 0.002);
  env.gain.setTargetAtTime(0, when + 0.004, decay / 3);
  osc.connect(env).connect(masterGain);
  osc.start(when);
  osc.stop(when + decay * 4 + 0.05);
  const voice = { osc, env };
  activeVoices.add(voice);
  osc.onended = () => { osc.disconnect(); env.disconnect(); activeVoices.delete(voice); };
  if (kind !== 'block') return;
  // Tahta tıkı: 15 ms gürültü, bant geçiren süzgeçle (yaklaşık 2,4 kHz)
  const len = Math.ceil(audioCtx.sampleRate * 0.015), buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate), d = buf.getChannelData(0);
  for (let k = 0; k < len; k++) d[k] = (Math.random() * 2 - 1) * (1 - k / len);
  const src = audioCtx.createBufferSource(), bp = audioCtx.createBiquadFilter(), g = audioCtx.createGain();
  src.buffer = buf; bp.type = 'bandpass'; bp.frequency.value = 2400; bp.Q.value = 3; g.gain.value = 0.5;
  src.connect(bp).connect(g).connect(masterGain);
  src.start(when);
  const v2 = { osc: src, env: g };
  activeVoices.add(v2);
  src.onended = () => { src.disconnect(); bp.disconnect(); g.disconnect(); activeVoices.delete(v2); };
}
/**
 * Ritim (istek-6): bir ölçü metronom sayımı, sonra ritim count kez tek perdede kısa vurmalı sesle (RHYTHM.SOUND: 'blok' sentez ·
 * 'piyano' kısa tek nota; piyano hazır değilse blok). Plan: rhythmPlaybackPlan (PURE). @returns {{ total, startAt, secPerQ }} (sn)
 */
export function playRhythm(rh, opts = {}, when = audioCtx.currentTime + 0.08) {
  const R = opts.cfg || CONFIG.RHYTHM;
  const plan = rhythmPlaybackPlan(rh, opts);
  const usePiano = R.SOUND === 'piyano' && piano.state === 'ready';
  for (const ev of plan.events) {
    if (ev.kind === 'click') playPercussive('click', when + ev.start, ev.accent);
    else if (usePiano) playHarmonic([{ freq: 440 * 2 ** ((72 - 69) / 12) }], Math.min(0.18, ev.dur * 0.8), when + ev.start);
    else playPercussive('block', when + ev.start);
  }
  return { total: plan.total, startAt: plan.startAt, secPerQ: plan.secPerQ };
}

/** Serbest çalışmada tamamlanma ödülü: kısa arpej + son akor */
export function playReward(notes) {
  const t0 = audioCtx.currentTime + 0.1, step = 0.16;
  notes.forEach((n, i) => playHarmonic([n], 0.28, t0 + i * step));
  playHarmonic(notes, 1.4, t0 + notes.length * step + 0.05);
}

export function stopAllVoices() {
  if (!audioCtx) return;
  const now = audioCtx.currentTime;
  for (const { osc, env } of activeVoices) {
    try {
      env.gain.cancelScheduledValues(now);
      env.gain.setTargetAtTime(0, now, 0.015);
      osc.stop(now + 0.12);
    } catch { /* zaten durmuş olabilir */ }
  }
}
export function stopAllSound() {
  stopAllVoices();
  try { piano.sampler?.releaseAll?.(); } catch { /* yoksay */ }
}
