// Solfej Lab — js/ezgi-lab.js
// Geliştirici sitesi: "Ezgi laboratuvarı" (istek-5 Aşama 6; #ezgi-lab, yalnız geliştirici sitesinde).
// 1) Üretilen ezgiler: seviye, ton türü, ölçü, tohum → ezgi (generateMelodyV2); ritimli porte + gizli akorlar (romen rakamları);
//    çal, yavaşlat, "Yeni tohum". Beğenilmeyen ezginin tohumu ve nedeni "Not al" ile listeye (JSON indir).
// 2) Repertuvar onayı: 30 kayıt (kaynak ve ölçüleriyle); porte (Do majör / La minör), çal, "Onayla" / "Düzeltme gerekli" (not).
//    Onaylananlar CONFIG.MELODY.APPROVED_IDS'e yazılır (bu tarayıcıda) → "Yayın ayarlarını indir" ile ayarlar.json'a.
// 3) Karışım oranı, aralık kredisi, sekans olasılığı ve MELODY.V2 (JSON) buradan da değiştirilir.
// Notlar yalnız bu tarayıcıda: solfejlab.lab.v1 (geliştiricide solfejlab.dev.lab.v1). Yazılar CONFIG.TEXTS.LAB; dışarıdan gelen
// her metin textContent ile yazılır.

import { CONFIG } from './config.js';
import { MELODY_LEVELS, MELODY_LEVEL_LABEL, MELODY_MODES, MELODY_MODE_LABEL, deepClone, deepMerge, generateMelodyV2, repertoireEvents, transposeRepertoire, mulberry32 } from './pure.js';
import { REPERTUVAR } from './repertuvar.js';
import { ensureAudio, playMelody, preparePiano, stopAllSound, audioCtx } from './audio.js';
import { drawRhythmStaff } from './staff.js';
import { el, setText } from './ui.js';
import { applyOverrides, configOverrides, onPublishDownload, storageGet, storageSet } from './settings.js';

const LAB_KEY = 'solfejlab.lab.v1';                 // notlar ve son seçimler (kayıt biçimi değişirse sürümü artır)
const $ = (id) => document.getElementById(id);
const L = () => CONFIG.TEXTS.LAB;
const GROUPS = { halk: 'groupHalk', koral: 'groupKoral', klasik: 'groupKlasik' };

let built = false;
let state = null;                                   // { level, mode, meter, seed, speed, notes: [], rep: { id: { status, note } }, filter }
let mel = null;                                     // laboratuvardaki üretilmiş ezgi

function loadState() {
  const s = storageGet(LAB_KEY, {}) || {};
  return {
    level: MELODY_LEVELS.includes(s.level) ? s.level : 'orta',
    mode: MELODY_MODES.includes(s.mode) ? s.mode : 'major',
    meter: ['auto', '4/4', '3/4', '6/8'].includes(s.meter) ? s.meter : 'auto',
    seed: Number.isInteger(s.seed) && s.seed > 0 ? s.seed : 1,
    speed: [1, 0.75, 0.5].includes(s.speed) ? s.speed : 1,
    notes: Array.isArray(s.notes) ? s.notes.filter((n) => n && typeof n === 'object').slice(-200) : [],
    rep: s.rep && typeof s.rep === 'object' ? s.rep : {},
    filter: ['all', 'pending', 'approved', 'fix'].includes(s.filter) ? s.filter : 'all',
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
const approvedIds = () => new Set(CONFIG.MELODY.APPROVED_IDS || []);

async function play(m) {
  if (!m) return;
  await ensureAudio();
  preparePiano();
  stopAllSound();
  playMelody(m, { count: 1, chord: true, cfg: CONFIG.MELODY, speed: state.speed }, audioCtx.currentTime + 0.08);
}
/** Laboratuvardan çıkınca ses susar */
export function leaveLab() { if (built) stopAllSound(); }

// ── 1) Üretilen ezgiler ──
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
  seedIn.addEventListener('change', () => { const v = Math.max(1, Math.floor(Number(seedIn.value) || 1)); state.seed = v; save(); generate(); });
  const set = (k, v) => () => { state[k] = v; save(); generate(); };
  const meterOk = state.meter === 'auto' || lv.METERS.includes(state.meter);
  const modeOk = lv.MODES.includes(state.mode);
  const head = el('div', 'lab-controls');
  head.append(
    row(t.level, ...MELODY_LEVELS.map((x) => chip(MELODY_LEVEL_LABEL[x], state.level === x, set('level', x)))),
    row(t.mode, ...MELODY_MODES.map((x) => chip(MELODY_MODE_LABEL[x], state.mode === x, set('mode', x)))),
    row(t.meter, ...['auto', '4/4', '3/4', '6/8'].map((x) => chip(x === 'auto' ? t.meterAuto : x, state.meter === x, set('meter', x)))),
    row(t.seed, seedIn, btn(t.btnNewSeed, '', () => { state.seed = 1 + Math.floor(Math.random() * 999999); save(); generate(); })),
  );
  const warn = [];
  if (!meterOk) warn.push(t.meterNotInLevel);
  if (!modeOk) warn.push(t.modeNotInLevel);
  const info = el('p', 'lab-info');
  if (mel) {
    info.append(el('b', null, mel.title), el('span', 'muted', ` · ${t.seed} ${state.seed} · ${mel.tempo} BPM · `), el('span', 'lab-chords', mel.chords.map((c) => c.sym).join(' – ')));
    if (mel.engine !== 'v2') warn.push(t.fellBack);
  }
  const cv = el('canvas', 'lab-staff');
  cv.setAttribute('aria-label', t.staffLabel);
  const speed = row(t.speed, ...[1, 0.75, 0.5].map((v) => chip(`%${v * 100}`, state.speed === v, () => { state.speed = v; save(); renderGen(); })));
  const acts = el('div', 'lab-actions');
  acts.append(btn(t.btnPlay, 'primary', () => play(mel)), btn(t.btnStop, 'ghost', () => stopAllSound()));
  // Not al: tohum + neden
  const reason = el('input', 'lab-note-in');
  reason.type = 'text'; reason.maxLength = 300; reason.placeholder = t.notePlaceholder;
  reason.setAttribute('aria-label', t.notePlaceholder);
  const add = btn(t.btnNote, '', () => {
    if (!mel) return;
    state.notes.push({ kind: 'gen', level: state.level, mode: state.mode, meter: state.meter, seed: state.seed, title: mel.title, chords: mel.chords.map((c) => c.sym), reason: reason.value.trim(), at: Date.now() });
    save();
    renderGen();
  });
  const noteRow = el('div', 'lab-note-row');
  noteRow.append(reason, add);
  const list = el('ol', 'lab-notes');
  state.notes.forEach((n, i) => {
    if (n.kind !== 'gen') return;
    const li = el('li');
    const open = btn(`${MELODY_LEVEL_LABEL[n.level] ?? n.level} · ${MELODY_MODE_LABEL[n.mode] ?? n.mode} · ${n.meter === 'auto' ? t.meterAuto : n.meter} · ${t.seed} ${n.seed}`, 'link', () => {
      Object.assign(state, { level: n.level, mode: n.mode, meter: n.meter, seed: n.seed }); save(); generate();
    });
    const del = btn('×', 'ghost lab-x', () => { state.notes.splice(i, 1); save(); renderGen(); });
    del.setAttribute('aria-label', t.btnRemove);
    li.append(open, el('span', 'muted', n.reason ? ` — ${n.reason}` : ''), del);
    list.append(li);
  });
  const dl = btn(t.btnDownloadNotes, '', downloadNotes);
  box.replaceChildren(el('h2', null, t.genTitle), el('p', 'muted', t.genNote), head,
    ...(warn.length ? [el('p', 'lab-warn', warn.join(' '))] : []), info, cv, speed, acts, el('h3', null, t.notesTitle), noteRow, list, dl);
  requestAnimationFrame(() => drawRhythmStaff(cv, mel, { romans: true }));
}

// ── 2) Repertuvar onayı ──
const repStatus = (id) => (approvedIds().has(id) ? 'approved' : state.rep[id]?.status === 'fix' ? 'fix' : 'pending');
function setApproved(id, on) {
  const ids = [...approvedIds()].filter((x) => x !== id);
  if (on) ids.push(id);
  const r = applyOverrides(deepMerge(configOverrides, { MELODY: { APPROVED_IDS: ids } }));
  if (!r.ok) setText($('labRepMsg'), r.errors.join(' · '));
}
/** Onay için sabit ton: majörde Do, minörde La (porteyi okumak kolay olsun) */
const repMelody = (e) => transposeRepertoire(e, { rng: mulberry32(1), tonic: e.mode === 'major' ? { letter: 0, acc: 0 } : { letter: 5, acc: 0 }, cfg: CONFIG })
  || transposeRepertoire(e, { rng: mulberry32(1), cfg: CONFIG });
function renderRep() {
  const box = $('labRep'), t = L();
  const ids = approvedIds();
  const counts = { all: REPERTUVAR.length, pending: 0, approved: 0, fix: 0 };
  for (const e of REPERTUVAR) counts[repStatus(e.id)]++;
  const filt = row(t.filter, ...[['all', t.filterAll], ['pending', t.filterPending], ['approved', t.filterApproved], ['fix', t.filterFix]]
    .map(([k, lab]) => chip(`${lab} (${counts[k]})`, state.filter === k, () => { state.filter = k; save(); renderRep(); })));
  const publish = btn(t.btnPublish, '', () => { onPublishDownload(); setText($('labRepMsg'), t.publishedNote.replace('{n}', String(ids.size))); });
  const list = el('div', 'lab-rep-list');
  const draws = [];
  for (const e of REPERTUVAR) {
    const st = repStatus(e.id);
    if (state.filter !== 'all' && state.filter !== st) continue;
    const card = el('article', `lab-rep lab-${st}`);
    card.dataset.id = e.id;
    const ev = repertoireEvents(e);
    const head = el('div', 'lab-rep-head');
    head.append(
      el('b', null, `${e.source.composer} — ${e.source.work}`),
      el('span', 'muted', ` · ${t[GROUPS[e.group]] ?? e.group} · ${e.source.measures} · ${MELODY_LEVEL_LABEL[e.level]} · ${MELODY_MODE_LABEL[e.mode]} · ${e.meter} · ${ev ? ev.notes.length : '?'} ${t.notesWord}`),
      el('span', `lab-badge lab-badge-${st}`, t[`status_${st}`]),
    );
    const cv = el('canvas', 'lab-staff');
    cv.setAttribute('aria-label', `${e.source.work}: ${t.staffLabel}`);
    const m = repMelody(e);
    if (m) draws.push([cv, m]);
    const note = el('input', 'lab-note-in');
    note.type = 'text'; note.maxLength = 300; note.placeholder = t.fixPlaceholder; note.value = state.rep[e.id]?.note || '';
    note.setAttribute('aria-label', t.fixPlaceholder);
    note.addEventListener('change', () => { state.rep[e.id] = { ...(state.rep[e.id] || {}), note: note.value.trim() }; save(); });
    const acts = el('div', 'lab-actions');
    acts.append(
      btn(t.btnPlay, '', () => play(m)),
      st === 'approved'
        ? btn(t.btnUnapprove, '', () => { setApproved(e.id, false); renderRep(); })
        : btn(t.btnApprove, 'primary', () => { state.rep[e.id] = { ...(state.rep[e.id] || {}), status: 'ok' }; save(); setApproved(e.id, true); renderRep(); }),
      btn(t.btnFix, st === 'fix' ? 'secondary' : 'ghost', () => {
        state.rep[e.id] = { ...(state.rep[e.id] || {}), status: 'fix', note: note.value.trim() }; save();
        if (ids.has(e.id)) setApproved(e.id, false);
        renderRep();
      }),
    );
    card.append(head, el('p', 'lab-src muted', e.measures.join(' | ')), cv, acts, note);
    list.append(card);
  }
  box.replaceChildren(el('h2', null, t.repTitle), el('p', 'muted', t.repNote), filt,
    el('p', 'lab-count', t.approvedCount.replace('{n}', String(ids.size)).replace('{total}', String(REPERTUVAR.length))), publish,
    el('p', 'lab-msg muted', ''), list);
  box.querySelector('.lab-msg').id = 'labRepMsg';
  requestAnimationFrame(() => { for (const [cv, m] of draws) drawRhythmStaff(cv, m, {}); });
}

// ── 3) Ayarlar (karışım oranı, V2) ──
function renderSettings() {
  const box = $('labSet'), t = L(), MM = CONFIG.MELODY;
  const num = (path, label, min, max, step) => {
    const lab = el('label', 'field');
    const input = el('input');
    input.type = 'number'; input.min = String(min); input.max = String(max); input.step = String(step);
    input.value = String(path.split('.').reduce((o, k) => o?.[k], MM));
    input.dataset.path = path;
    lab.append(el('span', null, label), input);
    return lab;
  };
  const fields = el('div', 'lab-fields');
  fields.append(num('REPERTOIRE_RATIO', t.ratio, 0, 1, 0.05), num('INTERVAL_CREDIT', t.intervalCredit, 0, 1, 0.05), num('V2.SEQUENCE_P', t.sequenceP, 0, 1, 0.05));
  const area = el('textarea', 'lab-json');
  area.spellcheck = false;
  area.rows = 14;
  area.value = JSON.stringify(MM.V2, null, 2);
  area.setAttribute('aria-label', t.v2Json);
  const msg = el('p', 'lab-msg muted', '');
  const apply = btn(t.btnApply, 'primary', () => {
    let v2;
    try { v2 = JSON.parse(area.value); } catch (err) { msg.textContent = `${t.jsonError}: ${err.message}`; return; }
    const patch = { REPERTOIRE_RATIO: 0, INTERVAL_CREDIT: 0, V2: { ...v2 } };
    for (const input of fields.querySelectorAll('input')) {
      const p = input.dataset.path, v = Number(input.value);
      if (p === 'V2.SEQUENCE_P') patch.V2.SEQUENCE_P = v; else patch[p] = v;
    }
    const over = deepClone(configOverrides);
    over.MELODY = { ...(over.MELODY || {}), ...patch };
    const r = applyOverrides(over);
    msg.textContent = r.ok ? t.applied : `${t.notApplied}: ${r.errors.join(' · ')}`;
    if (r.ok) { generate(); renderRep(); }
  });
  const reset = btn(t.btnResetV2, 'ghost', () => {
    const over = deepClone(configOverrides);
    if (over.MELODY) { delete over.MELODY.V2; delete over.MELODY.REPERTOIRE_RATIO; delete over.MELODY.INTERVAL_CREDIT; }
    const r = applyOverrides(over);
    msg.textContent = r.ok ? t.applied : r.errors.join(' · ');
    renderSettings(); generate();
  });
  const acts = el('div', 'lab-actions');
  acts.append(apply, reset);
  box.replaceChildren(el('h2', null, t.setTitle), el('p', 'muted', t.setNote), fields, el('span', 'cx-label', t.v2Json), area, acts, msg);
}

function downloadNotes() {
  const out = {
    at: new Date().toISOString(),
    generated: state.notes.filter((n) => n.kind === 'gen'),
    repertoire: REPERTUVAR.map((e) => ({ id: e.id, status: repStatus(e.id), note: state.rep[e.id]?.note || '' })).filter((x) => x.status !== 'pending' || x.note),
    approved: [...approvedIds()],
  };
  const blob = new Blob([JSON.stringify(out, null, 2) + '\n'], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'ezgi-lab-notlar.json';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Bölüm açılınca (nav.js → showSection): ilk seferde kurulur, sonra güncellenir */
export function renderLab() {
  if (!$('labGen')) return;
  if (!built) { state = loadState(); built = true; }
  setText($('labTitle'), L().title);
  if (!mel) generate(); else renderGen();
  renderRep();
  renderSettings();
}
/** Pencere boyu değişince porteler yeniden çizilir */
export function bindLab() {
  let t = 0;
  window.addEventListener('resize', () => { clearTimeout(t); t = setTimeout(() => { if (built && !$('sec-lab')?.hidden) { renderGen(); renderRep(); } }, 150); });
}
