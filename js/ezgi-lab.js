// Solfej Lab — js/ezgi-lab.js
// Geliştirici sitesi: "Ezgi laboratuvarı" (istek-5 Aşama 6, istek-7 Aşama 9'da sadeleşti; #ezgi-lab, yalnız geliştirici sitesinde).
// Yalnız üretilen ezgiler: seviye, ton türü, ölçü, tohum → "Ezgi üret" (generateMelodyV2); ritimli porte + gizli akorlar (romen rakamları);
// çal / durdur, "Yeni tohum". Kamu malı repertuvar, onay listesi ve notlar kaldırıldı; ezgi ayarları Ayarlar → Ezgi sekmesinde.
// Son seçimler yalnız bu tarayıcıda: solfejlab.lab.v1 (geliştiricide solfejlab.dev.lab.v1; eski kayıttaki notlar yok sayılır).

import { CONFIG } from './config.js';
import { MELODY_LEVELS, MELODY_LEVEL_LABEL, MELODY_MODES, MELODY_MODE_LABEL, generateMelodyV2 } from './pure.js';
import { ensureAudio, playMelody, preparePiano, stopAllSound, audioCtx } from './audio.js';
import { drawRhythmStaff } from './staff.js';
import { el, setText } from './ui.js';
import { storageGet, storageSet } from './settings.js';

const LAB_KEY = 'solfejlab.lab.v1';                 // son seçimler (kayıt biçimi değişirse sürümü artır)
const $ = (id) => document.getElementById(id);
const L = () => CONFIG.TEXTS.LAB;

let built = false;
let state = null;                                   // { level, mode, meter, seed }
let mel = null;                                     // laboratuvardaki üretilmiş ezgi

function loadState() {
  const s = storageGet(LAB_KEY, {}) || {};
  return {
    level: MELODY_LEVELS.includes(s.level) ? s.level : 'orta',
    mode: MELODY_MODES.includes(s.mode) ? s.mode : 'major',
    meter: ['auto', '4/4', '3/4', '6/8'].includes(s.meter) ? s.meter : 'auto',
    seed: Number.isInteger(s.seed) && s.seed > 0 ? s.seed : 1,
  };
}
const save = () => storageSet(LAB_KEY, state);

function chip(label, pressed, onClick) {
  const b = el('button', 'cx-chip', label);
  b.type = 'button';
  b.setAttribute('aria-pressed', String(pressed));
  b.addEventListener('click', onClick);
  return b;
}
function btn(label, cls, onClick) {
  const b = el('button', `btn ${cls || ''}`.trim(), label);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}
const row = (label, ...kids) => { const r = el('div', 'cx-row'); r.append(el('span', 'cx-label', label), ...kids); return r; };

async function play(m) {
  if (!m) return;
  await ensureAudio();
  preparePiano();
  stopAllSound();
  playMelody(m, { count: 1, chord: true, cfg: CONFIG.MELODY }, audioCtx.currentTime + 0.08);
}
/** Laboratuvardan çıkınca ses susar */
export function leaveLab() { if (built) stopAllSound(); }

function generate() {
  const opts = { level: state.level, mode: state.mode, modes: [state.mode], seed: state.seed, cfg: CONFIG };
  if (state.meter !== 'auto') opts.meter = state.meter;
  mel = generateMelodyV2(opts);
  renderGen();
}
function renderGen() {
  const box = $('labGen'), t = L();
  const lv = CONFIG.MELODY.V2.LEVELS[state.level];
  const seedIn = el('input', 'lab-seed');
  seedIn.type = 'number'; seedIn.min = '1'; seedIn.step = '1'; seedIn.value = String(state.seed);
  seedIn.setAttribute('aria-label', t.seed);
  seedIn.addEventListener('change', () => { state.seed = Math.max(1, Math.floor(Number(seedIn.value) || 1)); save(); });
  const set = (k, v) => () => { state[k] = v; save(); generate(); };
  const head = el('div', 'lab-controls');
  head.append(
    row(t.level, ...MELODY_LEVELS.map((x) => chip(MELODY_LEVEL_LABEL[x], state.level === x, set('level', x)))),
    row(t.mode, ...MELODY_MODES.map((x) => chip(MELODY_MODE_LABEL[x], state.mode === x, set('mode', x)))),
    row(t.meter, ...['auto', '4/4', '3/4', '6/8'].map((x) => chip(x === 'auto' ? t.meterAuto : x, state.meter === x, set('meter', x)))),
    row(t.seed, seedIn, btn(t.btnGenerate, 'primary', () => { state.seed = Math.max(1, Math.floor(Number(seedIn.value) || 1)); save(); generate(); }),
      btn(t.btnNewSeed, '', () => { state.seed = 1 + Math.floor(Math.random() * 999999); save(); generate(); })),
  );
  const warn = [];
  if (state.meter !== 'auto' && !lv.METERS.includes(state.meter)) warn.push(t.meterNotInLevel);
  if (!lv.MODES.includes(state.mode)) warn.push(t.modeNotInLevel);
  const info = el('p', 'lab-info');
  if (mel) {
    info.append(el('b', null, mel.title), el('span', 'muted', ` · ${t.seed} ${state.seed} · ${mel.tempo} BPM · `), el('span', 'lab-chords', (mel.chords || []).map((c) => c.sym).join(' – ')));
    if (mel.engine !== 'v2') warn.push(t.fellBack);
  }
  const cv = el('canvas', 'lab-staff');
  cv.setAttribute('aria-label', t.staffLabel);
  const acts = el('div', 'lab-actions');
  acts.append(btn(t.btnPlay, 'primary', () => play(mel)), btn(t.btnStop, 'ghost', () => stopAllSound()));
  box.replaceChildren(el('h2', null, t.genTitle), el('p', 'muted', t.genNote), head,
    ...(warn.length ? [el('p', 'lab-warn', warn.join(' '))] : []), info, cv, acts);
  requestAnimationFrame(() => drawRhythmStaff(cv, mel, { romans: true }));
}

/** Bölüm açılınca (nav.js → showSection): ilk seferde kurulur, sonra güncellenir */
export function renderLab() {
  if (!$('labGen')) return;
  if (!built) { state = loadState(); built = true; }
  setText($('labTitle'), L().title);
  if (!mel) generate(); else renderGen();
}
/** Pencere boyu değişince porte yeniden çizilir */
export function bindLab() {
  let t = 0;
  window.addEventListener('resize', () => { clearTimeout(t); t = setTimeout(() => { if (built && !$('sec-lab')?.hidden) renderGen(); }, 150); });
}
