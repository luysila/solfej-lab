// Solfej Lab — js/tanilama.js
// Geliştirici sitesi: "Algılama tanılama" paneli (istek-4 A5). Canlı RMS, netlik, bulunan perde, son 10 sn'de geçerli kare oranı,
// kare aralığı, örnekleme hızı, ölçüm yolu (AudioWorklet / çizim döngüsü), otomatik eşik ve tarayıcının uyguladığı mikrofon ayarları.
// "Tanılama kaydını indir": yalnızca bu sayılar (JSON). Ses kaydı YOKTUR.

import { CONFIG, IS_DEV } from './config.js';
import { DiagWindow } from './pure.js';
import { audioCtx, audioLog, audioSessionType, isTouchDevice, mobileAudio } from './audio.js';
import { analysisMode, autoGate, halfDuplex, lastReopenMs, micSettings, prof, settings } from './mic.js';
import { el } from './ui.js';

const $ = (id) => document.getElementById(id);
/** Ölçüm adımlarının özeti (app.js → measureStep doldurur) */
export const diagWin = new DiagWindow(10000);
export const diagLive = { rms: 0, clarity: 0, pitch: 0, valid: false, dt: 0 };
const samples = [];                                 // saniyede bir özet (en fazla 600 = 10 dk)
let lastSampleTs = 0;

/** measureStep her adımda çağırır (yalnız sayılar) */
export function diagRecord(ts, { rms, clarity, pitch, valid, dt, listening }) {
  Object.assign(diagLive, { rms, clarity, pitch, valid, dt });
  if (!listening) return;
  diagWin.push(ts, valid, dt);
  if (ts - lastSampleTs >= 1000) {
    lastSampleTs = ts;
    samples.push(snapshotNumbers(ts));
    if (samples.length > 600) samples.shift();
  }
}
const db = (v) => (v > 0 ? Math.round(20 * Math.log10(v) * 10) / 10 : null);
const r3 = (v) => Math.round(v * 1000) / 1000;
function snapshotNumbers(ts) {
  return {
    t: Math.round(ts), rmsDb: db(diagLive.rms), clarity: r3(diagLive.clarity), pitchHz: diagLive.pitch ? Math.round(diagLive.pitch * 10) / 10 : null,
    validRatio10s: r3(diagWin.validRatio), intervalMs: Math.round(diagWin.meanIntervalMs * 10) / 10,
  };
}
const MIC_KEYS = ['echoCancellation', 'noiseSuppression', 'autoGainControl', 'sampleRate', 'channelCount', 'latency'];
function report() {
  const ms = micSettings ? Object.fromEntries(MIC_KEYS.filter((k) => k in micSettings).map((k) => [k, micSettings[k]])) : null;
  return {
    sampleRate: audioCtx?.sampleRate ?? null, analysis: analysisMode, hop: CONFIG.PITCH.WORKLET_HOP,
    touch: isTouchDevice(), mobileProfile: mobileAudio(), halfDuplex: halfDuplex(), lastReopenMs,
    gateDb: settings.rmsDb, autoGate, profile: { ...prof }, micSettings: ms,
    audioState: audioCtx?.state ?? null, audioSession: audioSessionType(),
    live: snapshotNumbers(performance.now()),
  };
}
function render() {
  const box = $('diagBody');
  if (!box || !$('diagPanel').open) return;
  const r = report();
  const rows = [
    ['Ölçüm yolu', `${r.analysis === 'worklet' ? 'AudioWorklet' : 'çizim döngüsü (rAF)'}${r.analysis === 'worklet' ? ` · ${r.hop} örnek` : ''}`],
    ['Örnekleme hızı', r.sampleRate ? `${r.sampleRate} Hz` : '—'],
    ['RMS', r.live.rmsDb != null ? `${r.live.rmsDb} dBFS` : '—'],
    ['Eşik', `${r.gateDb} dBFS${r.autoGate ? ' (otomatik)' : ''}`],
    ['Netlik', String(r.live.clarity)],
    ['Bulunan perde', r.live.pitchHz ? `${r.live.pitchHz} Hz` : '—'],
    ['Geçerli kare (10 sn)', `%${Math.round(r.live.validRatio10s * 100)}`],
    ['Kare aralığı', `${r.live.intervalMs} ms`],
    ['Profil', r.mobileProfile ? `mobil (netlik ${r.profile.MIN_CLARITY}, medyan ${r.profile.MEDIAN_FRAMES}, pay ${r.profile.SUSTAIN_DROPOUT_GRACE_MS} ms)` : 'masaüstü'],
    ['Çift yön', r.halfDuplex ? `yarı · açılma ${r.lastReopenMs} ms` : 'tam'],
    ['Ses bağlamı', `${r.audioState ?? '—'} · oturum ${r.audioSession ?? 'desteklenmiyor'}`],
    ['Mikrofon ayarları', r.micSettings ? MIC_KEYS.filter((k) => k in r.micSettings).map((k) => `${k}: ${r.micSettings[k]}`).join(' · ') : '—'],
  ];
  const dl = el('dl', 'diag-list');
  for (const [k, v] of rows) dl.append(el('dt', null, k), el('dd', null, v));
  const processing = r.micSettings && ['echoCancellation', 'noiseSuppression', 'autoGainControl'].filter((k) => r.micSettings[k] === true);
  const warn = processing?.length ? el('p', 'diag-warn', `Uyarı: tarayıcı şu işlemleri kapatmadı: ${processing.join(', ')}`) : null;
  // Ses olay günlüğü (istek-7 Aşama 2): son 12 olay; zaman, bağlam durumu, oturum, mikrofon, sonuç
  const KIND = { play: 'çalım', listen: 'dinleme', release: 'mikrofon kapandı', open: 'mikrofon açıldı', state: 'bağlam', resume: 'sürdürme', rebuild: 'yeniden kurma', blocked: 'ses kapalı (dokunuş bekleniyor)' };
  const log = el('ol', 'diag-log');
  for (const e of audioLog.slice(-12).reverse()) {
    log.append(el('li', e.ok === false ? 'diag-warn' : null, `${(e.t / 1000).toFixed(1)} sn · ${KIND[e.kind] ?? e.kind} · bağlam ${e.ctx ?? '—'} · oturum ${e.session ?? '—'} · mikrofon ${e.mic ? 'açık' : 'kapalı'}${e.ok === false ? ' · başarısız' : ''}`));
  }
  box.replaceChildren(dl, ...(warn ? [warn] : []), el('p', 'diag-sub', 'Ses olay günlüğü'), log);
}
function download() {
  const data = { kind: 'solfej-lab-tanilama', v: 2, created: new Date().toISOString(), ...report(), samples, audioLog };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const a = el('a');
  a.href = url;
  a.download = 'algilama-tanilama.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
/** Yalnız geliştirici sitesinde: paneli ses ayarları satırına ekler */
export function bindDiag() {
  if (!IS_DEV) return;
  const host = document.querySelector('.audio-row');
  if (!host) return;
  const d = el('details', 'diag-panel');
  d.id = 'diagPanel';
  const btn = el('button', 'btn ghost', 'Tanılama kaydını indir');
  btn.type = 'button';
  btn.id = 'diagDownload';
  btn.addEventListener('click', download);
  const body = el('div');
  body.id = 'diagBody';
  d.append(el('summary', null, 'Algılama tanılama'), body, btn);
  host.append(d);
  d.addEventListener('toggle', render);
  setInterval(render, 250);
}
