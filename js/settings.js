// Solfej Lab — js/settings.js
// Arayüz adları (CONFIG.TEXTS, sayfada düzenleme), ayarlar paneli (SETTINGS_SCHEMA), kalıcılık (tercihler, özel ayarlar).

import { CONFIG, DEFAULT_CONFIG, IS_DEV, PUBLISHED_CONFIG_FILE, storageKey } from './config.js';
import { INTERVAL_TYPES, MedianFilter, S, clamp, deepClone, deepFreeze, deepMerge, diffConfig, getPath, isPlainObject, midiName, pickOverrides, resolvePublished, sanitizeOverrides, setPath, textLeaves, textMaxLen, validateConfig } from './pure.js';
import { refreshEzgi } from './ezgi.js';
import { refreshRitim } from './ritim.js';
import { applyOutputChain, audioCtx, masterGain, piano, preparePiano, resetPiano } from './audio.js';
import { analyser, assignMedianFilter, medianFilter, refreshPitchProfile, settings, setupDetector } from './mic.js';
import { applyCoachFont, applyTheme, buildTicks, el, examActive, fsm, mode, paintGaugeBackground, renderAll, renderConfigChip, renderDetectorChip, renderEngineChip, selectionChanged, session, setText, showNotice, tracker, ui, uiReady, updateFoldUi, updateHeaderText, updateThresholdUi } from './ui.js';
import { drawContour, examStaffOn, refreshCanvasColors, setExamStaff, staffView, updateVexPanel } from './staff.js';
import { renderHistory } from './summary.js';
import { applyShortcutHints, renderShortcuts } from './keys.js';
import { practicePlayback } from './app.js';
import { currentSection, showSection } from './nav.js';
import { toggleHistoryPop } from './yeni.js';
import { applyColorMode, applyLayout, buildLayoutIntro, renderLayoutControls } from './duzen.js';

// ── Ayarlar paneli (şema ile üretilir: yeni ayar eklemek için SETTINGS_SCHEMA'ya bir satır yeter) ──
// ── Arayüz adları (CONFIG.TEXTS) — yazılar textContent ile; [data-text="yol"] taşıyan her öğe düzenlenebilir ──
export const T = (path) => { const v = getPath(CONFIG.TEXTS, path); return typeof v === 'string' ? v : (getPath(DEFAULT_CONFIG.TEXTS, path) ?? ''); };
/** Durum metninde düğme adı: baştaki simge (▶ ↻ …) atılır → “Teste Başla” */
export const btnName = (path) => T(path).replace(/^[^\p{L}\p{N}]+/u, '').trim();
export function setTextKey(node, path) { node.dataset.text = path; setText(node, T(path)); }
export function applyTexts() { for (const n of document.querySelectorAll('[data-text]')) setText(n, T(n.dataset.text)); }

export const COACH_KEY_LABEL = {
  idle: 'bekleme', quiet: 'ses yok', unclear: 'perde net değil', blind: 'sınav provası', octave: 'oktav farkı',
  octaveOff: 'oktav farkı (tolerans kapalı)', good: 'tam yerinde', low: 'biraz pes', high: 'biraz tiz',
  farLow: 'epey pes', farHigh: 'epey tiz', unsteady: 'dalgalı',
};
/** Ayarlar paneli alanları: DEFAULT_CONFIG.TEXTS'teki her yaprak için bir metin kutusu (kendiliğinden) */
export function textFields(filter) {
  return textLeaves(DEFAULT_CONFIG.TEXTS).filter(([p]) => filter(p)).map(([p, def]) => {
    const coach = p.startsWith('COACH.');
    const [, key, variant] = p.split('.');
    return {
      path: `TEXTS.${p}`, type: 'text', max: textMaxLen(p), placeholder: def, wide: coach,
      label: coach ? `${COACH_KEY_LABEL[key] ?? key} · ${variant}` : `«${def}»`,
    };
  });
}

// "Adları sayfada düzenle": kesik çizgili yazıya tıkla → üstünde metin kutusu (Enter kaydeder, Esc vazgeçer, dışarı tıklamak kaydeder)
export let editNames = false;
export let editing = null;                     // { el, path, input }
export function setEditNames(on) {
  if (on && !IS_DEV) return;                        // ad düzenleme yalnız geliştirici sitesinde
  finishEdit(true);
  editNames = on;
  document.body.classList.toggle('edit-names', on);
  ui.editBar.hidden = !on;
  const t = document.getElementById('editNamesToggle');
  if (t) t.checked = on;
  if (on) unlockForEditing();
  else { renderAll(); renderHistory(); }           // düğmelerin gerçek durumu geri gelir
}
export function unlockForEditing() {
  for (const b of document.querySelectorAll('button[data-text]:disabled')) b.disabled = false;
}
export function onEditClick(e) {
  if (!editNames) return;
  const t = e.target.closest?.('[data-text]');
  if (!t || t.closest('#editBar')) return;
  e.preventDefault();                               // düğme / sekme / anahtar işlemi başlamasın
  e.stopPropagation();
  startEdit(t);
}
export function startEdit(node) {
  finishEdit(true);
  const path = node.dataset.text;
  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'name-editor';
  input.value = T(path);
  input.maxLength = textMaxLen(path);
  input.setAttribute('aria-label', `Yeni ad (şu an: ${T(path)})`);
  input.style.font = getComputedStyle(node).font;
  document.body.append(input);
  editing = { el: node, path, input };
  positionEditor();
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); finishEdit(true); }
    else if (e.key === 'Escape') { e.preventDefault(); finishEdit(false); }
  });
  input.addEventListener('blur', () => finishEdit(true));
  input.focus();
  input.select();
}
/** Düzenleme kutusunu yazının üstüne yerleştirir (açılışta, kaydırmada, pencere boyutu değişince) */
export function positionEditor() {
  if (!editing) return;
  const r = editing.el.getBoundingClientRect(), s = editing.input.style;
  const w = Math.min(window.innerWidth - 16, Math.max(r.width + 32, 200));
  s.left = `${clamp(r.left - 6, 8, window.innerWidth - w - 8)}px`;
  s.top = `${clamp(r.top - 4, 8, window.innerHeight - 48)}px`;
  s.width = `${w}px`;
  s.height = `${Math.max(32, r.height + 8)}px`;
}
export function finishEdit(save) {
  if (!editing) return;
  const { path, input } = editing;
  editing = null;
  const value = input.value.trim();
  input.remove();
  if (!save || value === T(path)) return;
  const r = applyOverrides(deepMerge(configOverrides, { TEXTS: setPath({}, path, value) }));
  if (!r.ok) showNotice(`Ad kaydedilmedi: ${r.errors.join(' · ')}`, 6000);
}
/** Değişen adları JSON olarak panoya kopyalar (varsayılan yapmak için geliştiriciye verilir) */
export async function onCopyNames() {
  const changed = diffConfig(DEFAULT_CONFIG.TEXTS, CONFIG.TEXTS);
  const n = textLeaves(changed).length;
  let msg;
  if (!n) msg = 'Değişen ad yok; kopyalanacak bir şey bulunmadı.';
  else {
    const json = JSON.stringify({ TEXTS: changed }, null, 2);
    try { await navigator.clipboard.writeText(json); msg = `Değişen ${n} ad panoya kopyalandı (JSON).`; }
    catch { ui.jsonArea.value = json; msg = 'Pano kullanılamadı; değişen adlar “Gelişmiş · JSON” kutusuna yazıldı.'; }
  }
  showNotice(msg, 6000);
  showSettingsMsg(msg);
}
/** "Arayüz adları" grubunun başı: düzenleme anahtarı + "Adları kopyala" */
export function buildNamesIntro() {
  const box = el('div', 'set-intro');
  const lab = el('label', 'switch');
  const input = el('input');
  input.type = 'checkbox';
  input.id = 'editNamesToggle';
  input.checked = editNames;
  input.addEventListener('change', () => setEditNames(input.checked));
  const txt = el('span', 'switch-text');
  const name = el('span', null, T('toggleEditNames'));
  name.dataset.text = 'toggleEditNames';
  txt.append(name, el('small', null, 'Açıkken değiştirilebilir yazıların çevresinde kesik çizgi çıkar; tıklayıp yazın.'));
  lab.append(input, el('span', 'track'), txt);
  const copy = el('button', 'btn small', T('btnCopyNames'));
  copy.type = 'button';
  copy.dataset.text = 'btnCopyNames';
  copy.addEventListener('click', onCopyNames);
  box.append(lab, copy);
  return box;
}

/** Geliştirici sitesi: "Yeni tema" anahtarı (kapalı = klasik, kullanıcı sitesinin bugünkü hâli); hemen uygulanır */
export function buildThemeIntro() {
  const box = el('div', 'set-intro');
  const lab = el('label', 'switch');
  const input = el('input');
  input.type = 'checkbox';
  input.id = 'themeToggle';
  input.checked = CONFIG.UI.THEME === 'yeni';
  input.addEventListener('change', () => {
    const r = applyOverrides(deepMerge(configOverrides, { UI: { THEME: input.checked ? 'yeni' : 'klasik' } }));
    if (!r.ok) showSettingsMsg(`Tema değiştirilemedi: ${r.errors.join(' · ')}`, true);
  });
  const txt = el('span', 'switch-text');
  const name = el('span', null, T('toggleThemeYeni'));
  name.dataset.text = 'toggleThemeYeni';
  txt.append(name, el('small', null, 'Kapalıyken klasik tema (kullanıcı sitesinin bugünkü hâli). Kullanıcıya açmak için: Yayın ayarlarını indir.'));
  lab.append(input, el('span', 'track'), txt);
  box.append(lab);
  return box;
}

// ── Ezgi / Ritim ayar sekmeleri (istek-7 Aşama 8) ──
const LEVEL_NAMES = [['baslangic', 'Başlangıç'], ['orta', 'Orta'], ['ileri', 'İleri']];
const LEAP_OPTS = [[1, "2'li (adım)"], [2, "3'lü"], [3, "4'lü"], [4, "5'li"], [5, "6'lı"]].map(([v, t]) => [String(v), t]);
const AMBITUS_OPTS = [[2, "3'lü"], [3, "4'lü"], [4, "5'li"], [5, "6'lı"], [6, "7'li"], [7, 'oktav'], [8, '9\'lu'], [9, "10'lu"]].map(([v, t]) => [String(v), t]);
const LV_OPTS = [['0', 'LV 0: dörtlük, ikilik, birlik'], ['1', 'LV 1: + sekizlik, noktalı dörtlük, dörtlük sus'], ['2', 'LV 2: + onaltılık, senkop, bağ']];
const METER_OPTS = [['4/4', '4/4'], ['3/4', '3/4'], ['6/8', '6/8']];
const MODE_OPTS = [['major', 'majör'], ['minor', 'doğal minör'], ['harmonic', 'armonik minör']];
/** Seviyenin MIX alanları (yalnız varsayılanda MIX olan seviyelerde) */
const mixFields = (base, has) => (has ? [
  { path: `${base}.MIX.LV`, label: 'Karışım: üst kalıp seviyesi', type: 'select', num: true, options: [['1', 'LV 1'], ['2', 'LV 2']], help: 'Bu seviyeye eklenen üst seviye kalıpları (sus, bağ, onaltılık ve senkop olmadan).' },
  { path: `${base}.MIX.MIN`, label: 'Karışım: en az ölçü', type: 'number', min: 0, max: 8, step: 1, help: 'Her soruda üst seviye kalıbıyla en az bu kadar ölçü.' },
  { path: `${base}.MIX.MAX`, label: 'Karışım: en çok ölçü', type: 'number', min: 0, max: 8, step: 1, help: 'Her soruda üst seviye kalıbıyla en çok bu kadar ölçü.' },
] : []);
function EZGI_GROUPS() {
  const M = DEFAULT_CONFIG.MELODY;
  const g = (title, fields) => ({ title, tab: 'ezgi', devOnly: true, fields });
  return [
    g('Genel', [
      { path: 'MELODY.ENGINE', label: 'Ezgi motoru', type: 'select', options: [['v1', 'v1 (istek-4)'], ['v2', 'v2 (müzikal üretim)']], help: 'v2: gizli akor yürüyüşü, motif, gerçek ritim değerleri. Kullanıcı sitesinde ayarlar.json ile.' },
      { path: 'MELODY.PLAY_COUNT', label: 'Çalım sayısı', type: 'number', min: 1, max: 5, step: 1, help: 'Ezgi kaç kez çalınır (önce bir kez tonik akoru).' },
      { path: 'MELODY.REPLAYS', label: 'Yeniden dinleme hakkı', type: 'number', min: 0, max: 3, step: 1, help: '"Bir kez daha dinle" soru başına kaç kez (sınavda ve çalışmada).' },
      { path: 'MELODY.CHORD_S', label: 'Tonik akoru süresi (sn)', type: 'number', min: 0, max: 5, step: 0.1, help: 'Ezgiden önce çalınan tonik akorunun uzunluğu.' },
      { path: 'MELODY.CHORD_GAP_S', label: 'Akordan sonra sessizlik (sn)', type: 'number', min: 0, max: 5, step: 0.1, help: 'Akor ile ezgi arasındaki boşluk.' },
      { path: 'MELODY.TEMPO_MIN', label: 'Tempo en az (BPM)', type: 'number', min: 40, max: 160, step: 1, help: 'Vuruş: x/4\'te dörtlük, 6/8\'de noktalı dörtlük.' },
      { path: 'MELODY.TEMPO_MAX', label: 'Tempo en çok (BPM)', type: 'number', min: 40, max: 160, step: 1, help: 'Her ezginin temposu bu aralıktan rastgele.' },
      { path: 'MELODY.SPEEDS', label: 'Yavaşlatma seçenekleri', type: 'multi', numeric: true, options: [[1, '%100'], [0.9, '%90'], [0.75, '%75'], [0.6, '%60'], [0.5, '%50']], help: 'Serbest çalışmada "Hız" çipleri (puan göreli, etkilenmez).' },
      { path: 'MELODY.RECORD', label: '"Sesini dinle" (kayıt yalnız bellekte)', type: 'bool', help: 'Serbest çalışmada o ezgi boyunca; hiçbir yere gönderilmez.' },
      { path: 'MELODY.V2.SEQUENCE_P', label: 'Orta: sekans olasılığı', type: 'number', min: 0, max: 1, step: 0.05, help: 'Orta seviyede 2. ölçünün motifi aynen değil bir derece kaydırılarak gelme olasılığı.' },
    ]),
    ...LEVEL_NAMES.map(([lv, name]) => {
      const b = `MELODY.V2.LEVELS.${lv}`;
      return g(`Seviye: ${name}`, [
        { path: `${b}.MEASURES`, label: 'Ölçü sayısı', type: 'pair', min: 1, max: 8, help: 'En az – en çok ölçü.' },
        { path: `${b}.NOTES`, label: 'Nota sayısı', type: 'pair', min: 2, max: 32, help: 'En az – en çok nota (bağlı notalar tek, suslar sayılmaz).' },
        { path: `${b}.MAX_LEAP`, label: 'Sıçrama sınırı', type: 'select', num: true, options: LEAP_OPTS, help: 'İki nota arasındaki en büyük aralık.' },
        { path: `${b}.AMBITUS`, label: 'Ezgi çevresi', type: 'select', num: true, options: AMBITUS_OPTS, help: 'En pes ile en tiz nota arası en çok.' },
        { path: `${b}.RHYTHM_LV`, label: 'İzinli ritim düzeyi', type: 'select', num: true, options: LV_OPTS, help: 'Ölçü kalıpları bu düzeye kadar (MELODY.V2.RHYTHMS).' },
        ...mixFields(b, !!M.V2.LEVELS[lv].MIX),
        { path: `${b}.MODES`, label: 'Ton türleri', type: 'multi', options: MODE_OPTS, help: 'Bu seviyede kullanılabilen tonlar.' },
        { path: `${b}.METERS`, label: 'Ölçüler', type: 'multi', options: METER_OPTS, help: 'Bu seviyede kullanılabilen ölçüler.' },
        { path: `${b}.ARPEGGIO`, label: 'Arpej olasılığı', type: 'number', min: 0, max: 1, step: 0.05, help: 'Tonik (ileride dominant) akorunun 3\'lülerle çıkılma olasılığı (en fazla bir kez).' },
      ]);
    }),
    g('Sınav', [
      { path: 'MELODY.EXAM_COUNT', label: 'Ezgi soru sayısı', type: 'number', min: 0, max: 20, step: 1, help: 'Standart sınavın sonundaki "Ezgi tekrarı" (0 = yok).' },
      { path: 'MELODY.EXAM_LEVEL', label: 'Sınav seviyesi', type: 'select', options: LEVEL_NAMES, help: 'Standart sınavdaki ezgilerin seviyesi.' },
    ]),
    g('Puanlama', [
      { path: 'MELODY.WEIGHT_PITCH', label: 'Perde ağırlığı', type: 'number', min: 0, max: 1, step: 0.05, help: 'Toplam = bu × perde + (1 − bu) × ritim.' },
      { path: 'MELODY.PITCH_FULL_CENTS', label: 'Perde: tam puan (± sent)', type: 'number', min: 0, max: 100, step: 1, help: '0 = sarı bandı izle (WARNING_CENTS).' },
      { path: 'MELODY.PITCH_PARTIAL_CENTS', label: 'Perde: kısmi puan (± sent)', type: 'number', min: 1, max: 200, step: 1, help: 'Bu sapmaya kadar doğrusal azalan puan; ötesi 0.' },
      { path: 'MELODY.RHYTHM_FULL', label: 'Ritim: tam puan (vuruşun kesri)', type: 'number', min: 0.05, max: 1, step: 0.05, help: 'Başlangıçlar arası süre sapması bu kadarsa tam puan.' },
      { path: 'MELODY.RHYTHM_PARTIAL', label: 'Ritim: kısmi puan (vuruşun kesri)', type: 'number', min: 0.05, max: 2, step: 0.05, help: 'Bu sapmaya kadar kısmi; ötesi 0.' },
      { path: 'MELODY.INTERVAL_CREDIT', label: 'Aralık kredisi', type: 'number', min: 0, max: 1, step: 0.05, help: 'Kayan öğrenciye: nota puanı = en iyisi(mutlak perde, bu × aralık puanı).' },
      { path: 'MELODY.TEMPO_INFO', label: 'Tempo bilgi eşiği', type: 'number', min: 0, max: 2, step: 0.05, help: 'Genel tempo bu oranda farklıysa yalnız bilgi cümlesi (ceza yok).' },
      { path: 'MELODY.TREND', label: 'Hızlanma/yavaşlama eşiği', type: 'number', min: 0, max: 2, step: 0.05, help: 'İkinci yarı ilkinden bu oranda hızlı/yavaşsa açıklama.' },
    ]),
    g('Dinleme ve bölütleme', [
      { path: 'MELODY.END_SILENCE_MS', label: 'Bitiş sessizliği (ms)', type: 'number', min: 300, max: 10000, step: 100, help: 'Söylemeye başladıktan sonra bu kadar sessizlik → bitti.' },
      { path: 'MELODY.MAX_SING_FACTOR', label: 'En uzun söyleme katsayısı', type: 'number', min: 1, max: 10, step: 0.1, help: 'En uzun dinleme = ezginin süresi × bu + 4 sn ("algılıyorum" çubuğunun uzunluğu).' },
      { path: 'MELODY.START_TIMEOUT_MS', label: 'Başlama zaman aşımı (ms)', type: 'number', min: 2000, max: 120000, step: 500, help: 'Hiç söylenmezse soru bu süre sonra biter.' },
      { path: 'MELODY.MIN_NOTE_MS', label: 'En kısa nota (ms)', type: 'number', min: 0, max: 1000, step: 10, help: 'Daha kısa parçalar yok sayılır.' },
      { path: 'MELODY.GAP_MS', label: 'Kopma (ms)', type: 'number', min: 0, max: 1000, step: 10, help: 'Bu kadar sessizlik ya da algılama kopması → yeni nota.' },
      { path: 'MELODY.SPLIT_CENTS', label: 'Bölme: perde farkı (sent)', type: 'number', min: 20, max: 300, step: 5, help: 'Perde parçanın ortancasından bu kadar uzaklaşırsa …' },
      { path: 'MELODY.CHANGE_MS', label: 'Bölme: süre (ms)', type: 'number', min: 0, max: 1000, step: 10, help: '… ve en az bu kadar sürerse yeni nota (vibrato tek nota sayılır).' },
      { path: 'MELODY.DIP_DB', label: 'Seviye düşüşü (dB)', type: 'number', min: 0, max: 40, step: 1, help: 'Aynı perdede seviye bu kadar düşüp yükselirse yeni "na" (0 = kapalı).' },
    ]),
    g('Geri bildirim', [
      { path: 'MELODY.FEEDBACK_MAX', label: 'En fazla açıklama', type: 'number', min: 1, max: 10, step: 1, help: 'Sonuç ekranındaki kısa cümle sayısı.' },
    ]),
  ];
}
function RITIM_GROUPS() {
  const R = DEFAULT_CONFIG.RHYTHM;
  const g = (title, fields) => ({ title, tab: 'ritim', devOnly: true, fields });
  return [
    g('Genel', [
      { path: 'RHYTHM.ENABLED', label: 'Ritim tekrarı açık', type: 'bool', help: 'Kullanıcı sitesine ayarlar.json ile (Yayın ayarlarını indir).' },
      { path: 'RHYTHM.PLAY_COUNT', label: 'Çalım sayısı (çalışma)', type: 'number', min: 1, max: 5, step: 1, help: 'Önce bir ölçü metronom sayımı.' },
      { path: 'RHYTHM.EXAM_PLAY_COUNT', label: 'Çalım sayısı (sınav)', type: 'number', min: 1, max: 5, step: 1, help: 'Sınavda ritim kaç kez çalınır.' },
      { path: 'RHYTHM.REPLAYS', label: 'Yeniden dinleme hakkı', type: 'number', min: 0, max: 3, step: 1, help: '"Bir kez daha dinle" soru başına kaç kez.' },
      { path: 'RHYTHM.TEMPO_MIN', label: 'Tempo en az (BPM)', type: 'number', min: 40, max: 160, step: 1, help: 'Vuruş: x/4\'te dörtlük, 6/8\'de noktalı dörtlük.' },
      { path: 'RHYTHM.TEMPO_MAX', label: 'Tempo en çok (BPM)', type: 'number', min: 40, max: 160, step: 1, help: 'Her ritmin temposu bu aralıktan rastgele.' },
      { path: 'RHYTHM.MAX_REPEAT', label: 'Aynı kalıp üst üste en çok', type: 'number', min: 1, max: 8, step: 1, help: 'Seviyede ayrıca belirtilmemişse.' },
    ]),
    ...LEVEL_NAMES.map(([lv, name]) => {
      const b = `RHYTHM.LEVELS.${lv}`, L = R.LEVELS[lv];
      return g(`Seviye: ${name}`, [
        { path: `${b}.MEASURES`, label: 'Ölçü sayısı', type: 'number', min: 1, max: 8, step: 1, help: 'Her ritmin ölçü sayısı.' },
        { path: `${b}.LV`, label: 'İzinli ritim düzeyi', type: 'select', num: true, options: LV_OPTS, help: 'Ölçü kalıpları bu düzeye kadar (MELODY.V2.RHYTHMS ile ortak).' },
        ...mixFields(b, !!L.MIX),
        ...(L.MAX_REPEAT !== undefined ? [{ path: `${b}.MAX_REPEAT`, label: 'Aynı kalıp üst üste en çok', type: 'number', min: 1, max: 8, step: 1, help: '1 = aynı ölçü üst üste gelmez.' }] : []),
        { path: `${b}.METERS`, label: 'Ölçüler', type: 'multi', options: METER_OPTS, help: 'Bu seviyede kullanılabilen ölçüler.' },
      ]);
    }),
    g('Sınav', [
      { path: 'RHYTHM.EXAM_COUNT', label: 'Ritim soru sayısı', type: 'number', min: 0, max: 20, step: 1, help: 'Standart sınavın sonundaki "Ritim tekrarı" (0 = yok).' },
      { path: 'RHYTHM.EXAM_LEVEL', label: 'Sınav seviyesi', type: 'select', options: LEVEL_NAMES, help: 'Standart sınavdaki ritimlerin seviyesi.' },
    ]),
    g('Toleranslar', [
      { path: 'RHYTHM.RHYTHM_FULL', label: 'Tam puan (vuruşun kesri)', type: 'number', min: 0.05, max: 1, step: 0.05, help: 'Vuruş aralığının sapması bu kadarsa tam puan.' },
      { path: 'RHYTHM.RHYTHM_PARTIAL', label: 'Kısmi puan (vuruşun kesri)', type: 'number', min: 0.05, max: 2, step: 0.05, help: 'Bu sapmaya kadar kısmi; ötesi 0.' },
      { path: 'RHYTHM.EXTRA_PENALTY', label: 'Fazladan vuruş kesintisi', type: 'number', min: 0, max: 50, step: 1, help: 'Her fazladan vuruş toplamdan bu kadar puan düşer.' },
      { path: 'RHYTHM.TEMPO_INFO', label: 'Tempo bilgi eşiği', type: 'number', min: 0, max: 2, step: 0.05, help: 'Genel hız bu oranda farklıysa yalnız bilgi.' },
      { path: 'RHYTHM.TREND', label: 'Hızlanma/yavaşlama eşiği', type: 'number', min: 0, max: 2, step: 0.05, help: 'En az 8 vuruşta; ikinci yarı ilkinden bu oranda farklıysa.' },
      { path: 'RHYTHM.FEEDBACK_MAX', label: 'En fazla açıklama', type: 'number', min: 1, max: 10, step: 1, help: 'Sonuçtaki kısa cümle sayısı.' },
    ]),
    g('Bitiş ve zaman aşımı', [
      { path: 'RHYTHM.END_SILENCE_MS', label: 'Bitiş sessizliği (ms)', type: 'number', min: 500, max: 10000, step: 100, help: 'Son vuruştan sonra (en az ritmin en uzun aralığı × 1,3 + 0,5 sn).' },
      { path: 'RHYTHM.START_TIMEOUT_MS', label: 'Başlama zaman aşımı (ms)', type: 'number', min: 2000, max: 120000, step: 500, help: 'Hiç vurulmazsa soru bu süre sonra biter.' },
    ]),
    g('Ses ve titreşim', [
      { path: 'RHYTHM.SOUND', label: 'Ritmin sesi', type: 'select', options: [['blok', 'Tahta blok (sentez)'], ['piyano', 'Piyano (kısa tek nota)']], help: 'Çalınan ritmin tınısı.' },
      { path: 'RHYTHM.TAP_SOUND', label: 'Vuruşta tık sesi', type: 'bool', help: 'Her dokunuşta kısa tık.' },
      { path: 'RHYTHM.VIBRATE_MS', label: 'Titreşim (ms)', type: 'number', min: 0, max: 100, step: 1, help: 'Android\'de destek varsa her vuruşta (0 = yok).' },
    ]),
  ];
}
export const MIDI_OPTIONS = Array.from({ length: 61 }, (_, i) => 36 + i);   // C2 – C7
export const SETTINGS_SCHEMA = [
  { title: 'Sınav standardı', tab: 'std', fields: [
    { path: 'TOLERANCE_CENTS', label: 'Tolerans (± sent)', type: 'number', min: 1, max: 100, step: 1 },
    { path: 'WARNING_CENTS', label: 'Sarı bant sınırı (± sent)', type: 'number', min: 1, max: 200, step: 1 },
    { path: 'SUSTAIN_TIME_MS', label: 'Tutma süresi (ms)', type: 'number', min: 20, max: 5000, step: 10 },
    { path: 'SUSTAIN_DROPOUT_GRACE_MS', label: 'Algılama kopması toleransı (ms)', type: 'number', min: 0, max: 500, step: 5 },
    { path: 'A4_HZ', label: 'Diyapazon A4 (Hz)', type: 'number', min: 400, max: 480, step: 0.5 },
    { path: 'OCTAVE_MODE', label: 'Oktav toleransı türü', type: 'select', options: [['free', 'Serbest (her ses ayrı)'], ['anchored', 'Sabit (ilk ses)'], ['off', 'Yok (yazılı oktav)']] },
  ] },
  { title: 'Sınav yapısı', tab: 'std', fields: [
    { path: 'QUESTION_COUNTS.single', label: 'Tek ses · soru sayısı', type: 'number', min: 0, max: 50, step: 1 },
    { path: 'QUESTION_COUNTS.double', label: 'İki ses · soru sayısı', type: 'number', min: 0, max: 50, step: 1 },
    { path: 'QUESTION_COUNTS.triple', label: 'Üç ses · soru sayısı', type: 'number', min: 0, max: 50, step: 1 },
    { path: 'QUESTION_ORDER', label: 'Soru sırası', type: 'select', options: [['grouped', 'Gruplu: tek → iki → üç'], ['shuffled', 'Karışık']] },
    { path: 'REGISTER.minMidi', label: 'Register alt sınırı', type: 'midi' },
    { path: 'REGISTER.maxMidi', label: 'Register üst sınırı', type: 'midi' },
    { path: 'CHORD_RULES.MAX_ALTERED_PER_SET', label: "5'li sette en fazla artmış/eksilmiş", type: 'number', min: 0, max: 10, step: 1 },
    { path: 'CHORD_RULES.ALTERED_CHANCE', label: 'Artmış/eksilmiş bulunma olasılığı (%)', type: 'percent', min: 0, max: 100, step: 5 },
    { path: 'CHORD_RULES.INVERSIONS.root', label: 'Akor durumu ağırlığı · temel durum', type: 'number', min: 0, max: 10, step: 1 },
    { path: 'CHORD_RULES.INVERSIONS.first', label: 'Akor durumu ağırlığı · 1. çevrim (6)', type: 'number', min: 0, max: 10, step: 1 },
    { path: 'CHORD_RULES.INVERSIONS.second', label: 'Akor durumu ağırlığı · 2. çevrim (6/4)', type: 'number', min: 0, max: 10, step: 1 },
    { path: 'SING_ORDER', label: 'Söyleme sırası', type: 'select', options: [['bass', 'En alttaki sesten başla'], ['root', 'Kökten başla']] },
    { path: 'CHORD_RULES.AUGMENTED_INVERSIONS', label: 'Artmış akorun çevrimleri de gelsin', type: 'bool' },
    { path: 'INTERVAL_RULES.POOL', label: 'Aralık havuzu (iki ses)', type: 'multi', wide: true, options: INTERVAL_TYPES.map((t) => [t.id, t.label]) },
  ] },
  { title: 'Sınav akışı ve puan', tab: 'std', fields: [
    { path: 'EXAM.PLAYBACK', label: 'Sınavda çalım biçimi', type: 'select', options: [['harmonic', 'Birlikte (armonik)'], ['melodic', 'Ayrı ayrı (alttan yukarı)'], ['both', 'Önce ayrı, sonra birlikte']] },
    { path: 'EXAM.REVEAL_NOTE_NAMES', label: 'Nota adlarını göster', type: 'select', options: [['after', 'Ses doğrulanınca'], ['end', 'Soru bitince'], ['session', 'Sınav sonunda'], ['always', 'Her zaman'], ['never', 'Hiçbir zaman']] },
    { path: 'EXAM.QUESTION_TIME_LIMIT_S', label: 'Soru süre sınırı (sn · 0 = yok)', type: 'number', min: 0, max: 600, step: 5 },
    { path: 'SCORING.REPLAY_PENALTY', label: 'Tekrar başına kesinti (%)', type: 'percent', min: 0, max: 100, step: 5 },
    { path: 'UI.COACH_INTERVAL_MS', label: 'Yönlendirme aralığı (ms)', type: 'number', min: 1000, max: 30000, step: 500 },
    { path: 'EXAM.LIVE_FEEDBACK', label: 'Canlı geri bildirim (ibre, grafik)', type: 'bool' },
    { path: 'EXAM.ALLOW_REPLAY', label: 'Tekrar çalmaya izin ver', type: 'bool' },
    { path: 'EXAM.ALLOW_SKIP', label: 'Soruyu geçmeye izin ver', type: 'bool' },
    { path: 'SCORING.PARTIAL_CREDIT', label: 'Kısmi puan ver', type: 'bool' },
  ] },
  { title: 'Ses ve algılama', tab: 'audio', fields: [
    { path: 'AUDIO.INSTRUMENT', label: 'Çalgı', type: 'select', options: [['piano', 'Piyano (Tone.js)'], ['synth', 'Sentez (çevrimdışı)']] },
    { path: 'AUDIO.CHORD_DURATION_S', label: 'Çalım süresi (sn)', type: 'number', min: 0.3, max: 8, step: 0.1 },
    { path: 'AUDIO.PRACTICE_PLAYBACK', label: 'Serbest çalışma çalım biçimi (varsayılan)', type: 'select', options: [['harmonic', 'Birlikte (armonik)'], ['melodic', 'Ayrı ayrı (alttan yukarı)'], ['both', 'Önce ayrı, sonra birlikte']] },
    { path: 'AUDIO.MELODIC_NOTE_S', label: 'Ayrı çalımda ses süresi (sn)', type: 'number', min: 0.1, max: 5, step: 0.05 },
    { path: 'AUDIO.MELODIC_GAP_S', label: 'Ayrı çalımda sesler arası boşluk (sn)', type: 'number', min: 0, max: 3, step: 0.05 },
    { path: 'AUDIO.BOTH_PAUSE_S', label: 'Akordan önceki bekleme (sn)', type: 'number', min: 0, max: 5, step: 0.05 },
    { path: 'PITCH.ALGORITHM', label: 'Perde algılama', type: 'select', options: [['YIN', 'YIN (dahili)'], ['MPM', 'MPM (pitchy)']] },
    { path: 'PITCH.YIN_THRESHOLD', label: 'YIN eşiği', type: 'number', min: 0.02, max: 0.5, step: 0.01 },
    { path: 'PITCH.YIN_ADAPTIVE_K', label: 'YIN uyarlamalı eşik (0 = klasik)', type: 'number', min: 0, max: 0.99, step: 0.01 },
    { path: 'PITCH.MIN_CLARITY', label: 'En düşük netlik', type: 'number', min: 0.3, max: 0.99, step: 0.01 },
    { path: 'PITCH.MEDIAN_FRAMES', label: 'Medyan filtre (kare)', type: 'number', min: 1, max: 9, step: 1 },
  ] },
  // Sade menü ve tam genişlik düzen (istek-7 Aşama 6–7; geliştirici; kullanıcıya ayarlar.json ile)
  { title: 'Yeni düzen', tab: 'view', devOnly: true, cls: 'only-yeni', fields: [
    { path: 'UI.YENI_DUZEN', label: 'Sade menü (Alıştırma alt sekmeleri) ve tam genişlik', type: 'bool' },
  ] },
  // Ses düzeyi (kişisel; yalnız yeni temada görünür, istek-4 A4)
  { title: 'Ses düzeyi', tab: 'audio', cls: 'only-yeni', fields: [
    { path: 'AUDIO.VOLUME', label: 'Ses düzeyi (%)', type: 'percent', min: 10, max: 200, step: 5, slider: true },
  ] },
  // ── Ezgi ve Ritim sekmeleri (istek-7 Aşama 8; yalnız geliştirici): her parametre gruplu ve kısa açıklamalı (help) ──
  ...EZGI_GROUPS(),
  ...RITIM_GROUPS(),
  // Mobil ses ve algılama (geliştirici; ayarlar.json ile kullanıcı sitesinde açılır)
  { title: 'Mobil ses (yayın)', tab: 'audio', devOnly: true, fields: [
    { path: 'AUDIO.MOBILE_FIX', label: 'Mobil ses ve algılama düzeltmeleri', type: 'bool' },
    { path: 'AUDIO.DUPLEX', label: 'Mikrofon ve çalım', type: 'select', options: [['otomatik', 'Otomatik (dokunmatikte yarı)'], ['yari', 'Yarı: çalarken mikrofon kapalı'], ['tam', 'Tam: mikrofon hep açık']] },
    { path: 'AUDIO.REOPEN_SETTLE_MS', label: 'Mikrofon açıldıktan sonra en az bekleme (ms)', type: 'number', min: 0, max: 3000, step: 10 },
    { path: 'AUDIO.MOBILE_MASTER_GAIN', label: 'Mobil sentez seviyesi', type: 'number', min: 0.05, max: 1.5, step: 0.05 },
    { path: 'AUDIO.MOBILE_PIANO_DB', label: 'Mobil piyano düzeyi (dB)', type: 'number', min: -30, max: 6, step: 1 },
    { path: 'AUDIO.LIMITER.THRESHOLD_DB', label: 'Sınırlayıcı eşiği (dB)', type: 'number', min: -30, max: 0, step: 1 },
  ] },
  // Tema (yalnız geliştirici sitesinde): anahtar hemen uygular; kullanıcı sitesi temayı yalnız ayarlar.json'dan alır
  { title: 'Tema', tab: 'view', devOnly: true, intro: () => buildThemeIntro(), fields: [] },
  { title: 'Serbest çalışma · alıştırma', tab: 'view', fields: [
    { path: 'PRACTICE.SHOW_RESULTS', label: 'Alıştırma bitince soru listesi', type: 'bool' },
    { path: 'PRACTICE.SAVE_HISTORY', label: 'Alıştırmaları "Önceki testlerim"e kaydet', type: 'bool' },
  ] },
  // Renk modu (yalnız yeni temada görünür; kişisel ayar). Üst çubuktaki ay/güneş düğmesi de bunu değiştirir
  { title: 'Renk', tab: 'view', cls: 'only-yeni', fields: [
    { path: 'UI.COLOR_MODE', label: 'Renk modu', type: 'select', options: [['sistem', 'Cihaza göre'], ['acik', 'Açık'], ['koyu', 'Koyu']] },
  ] },
  // Düzen (yalnız yeni temada görünür; kişisel, anında uygulanır, solfejlab.layout.v1). Alanları yok: intro denetimleri kendisi saklar
  { title: 'Düzen', tab: 'view', cls: 'only-yeni', intro: () => buildLayoutIntro(), fields: [] },
  // Düzen varsayılanları (geliştirici; ayarlar.json'a girer). Kişinin düzeni bunların önüne geçer
  { title: 'Düzen varsayılanları (yayın)', tab: 'view', devOnly: true, fields: [
    { path: 'LAYOUT.PANEL_SIDE', label: 'Seçenekler paneli', type: 'select', options: [['sag', 'Sağda'], ['sol', 'Solda']] },
    { path: 'LAYOUT.PANEL_WIDTH', label: 'Panel genişliği (px)', type: 'number', min: 200, max: 1600, step: 10 },
    { path: 'LAYOUT.PANEL_MIN', label: 'Panel en az (px)', type: 'number', min: 200, max: 600, step: 10 },
    { path: 'LAYOUT.PANEL_MAX_FRAC', label: 'Panel en fazla (ekranın %)', type: 'percent', min: 20, max: 80, step: 5 },
    { path: 'LAYOUT.WORKSPACE_MIN', label: 'Çalışma alanı en az (px)', type: 'number', min: 300, max: 1200, step: 10 },
    { path: 'LAYOUT.STAFF_HEIGHT', label: 'Porte yüksekliği (px)', type: 'number', min: 140, max: 520, step: 10 },
    { path: 'LAYOUT.KEY_STEP', label: 'Tutamakta ok tuşu adımı (px)', type: 'number', min: 2, max: 100, step: 1 },
    { path: 'LAYOUT.FONT_SCALE', label: 'Yazı boyutu', type: 'select', options: [['kucuk', 'Küçük'], ['normal', 'Normal'], ['buyuk', 'Büyük'], ['cokbuyuk', 'Çok büyük']] },
    { path: 'LAYOUT.DENSITY', label: 'Yoğunluk', type: 'select', options: [['siki', 'Sıkı'], ['normal', 'Normal'], ['ferah', 'Ferah']] },
  ] },
  { title: 'Görünüm', tab: 'view', fields: [
    { path: 'UI.VIEW_MODE', label: 'Görünüm varsayılanı', type: 'select', options: [['staff', 'Porte'], ['staff+graph', 'Porte + grafik'], ['graph', 'Grafik (sent)']] },
    { path: 'UI.VIEW_MODE_MOBILE', label: 'Görünüm varsayılanı (telefon)', type: 'select', options: [['staff', 'Porte'], ['staff+graph', 'Porte + grafik'], ['graph', 'Grafik (sent)']] },
    { path: 'UI.COACH_FONT_PX', label: 'Yönlendirme yazı boyutu (px)', type: 'number', min: 12, max: 40, step: 1 },
    { path: 'UI.VEXFLOW_PANEL', label: 'Ayrı VexFlow porte paneli', type: 'bool' },
    { path: 'UI.STAFF_WARN_YELLOW', label: 'Portede sınırdayken sarı', type: 'bool' },
  ] },
  // Arayüz adları: CONFIG.TEXTS'teki her ad kendiliğinden listelenir (yeni ad için TEXTS'e eklemek yeter)
  { title: 'Arayüz adları', tab: 'names', intro: () => buildNamesIntro(), fields: textFields((p) => !p.startsWith('COACH.')) },
  { title: 'Yönlendirme cümleleri', tab: 'names', fields: textFields((p) => p.startsWith('COACH.')) },
];
// ── İki site: kullanıcı sitesinde yalnız bu sekmeler ve bu (kişisel) ayarlar ──
// Standart sınav, Arayüz adları ve Gelişmiş (JSON) yalnız geliştirici sitesinde; sınav standardını ayarlar.json belirler.
export const USER_TABS = ['audio', 'view', 'keys'];
export const PERSONAL_PATHS = [
  ...SETTINGS_SCHEMA.filter((g) => USER_TABS.includes(g.tab) && !g.devOnly).flatMap((g) => g.fields.map((f) => f.path)),
  'SHORTCUTS',
];
export const tabAllowed = (tab) => IS_DEV || USER_TABS.includes(tab);

export const fieldId = (path) => `set-${path.replace(/\./g, '-')}`;

/** Ezgi / Ritim sekmesinin başı: açıklama ve "Varsayılana dön" (yalnız o bölümün ayarları; istek-7 Aşama 8) */
const SECTION_TABS = { ezgi: ['MELODY', 'Ezgi tekrarının bütün ayarları. Değişiklikler "Yayın ayarlarını indir" ile ayarlar.json\'a girer.'], ritim: ['RHYTHM', 'Ritim tekrarının bütün ayarları. Değişiklikler "Yayın ayarlarını indir" ile ayarlar.json\'a girer.'] };
function buildSectionTop(tab) {
  const [sec, note] = SECTION_TABS[tab];
  const box = el('div', 'set-intro section-top');
  box.dataset.tab = tab;
  const btn = el('button', 'btn ghost', 'Bu sekmeyi varsayılana dön');
  btn.type = 'button';
  btn.id = `reset-${tab}`;
  btn.addEventListener('click', () => {
    const o = deepClone(configOverrides);
    delete o[sec];
    const r = applyOverrides(o);
    if (r.ok) fillSettingsForm(CONFIG);
    reportApply(r);
  });
  box.append(el('p', 'small-note', note), btn);
  return box;
}
export function buildSettingsForm() {
  ui.settingsForm.replaceChildren();
  const tops = new Set();
  for (const group of SETTINGS_SCHEMA) {
    if (!tabAllowed(group.tab) || (group.devOnly && !IS_DEV)) continue;   // kullanıcı sitesinde geliştirici grupları hiç kurulmaz
    if (SECTION_TABS[group.tab] && !tops.has(group.tab)) { tops.add(group.tab); ui.settingsForm.append(buildSectionTop(group.tab)); }
    const fs = el('fieldset', 'set-group');
    fs.dataset.tab = group.tab;
    if (group.cls) fs.classList.add(group.cls);
    fs.append(el('legend', null, group.title));
    if (group.intro) fs.append(group.intro());
    const grid = el('div', 'settings-grid');
    for (const f of group.fields) grid.append(buildField(f));
    fs.append(grid);
    ui.settingsForm.append(fs);
  }
}
export function buildField(f) {
  const node = buildFieldInner(f);
  if (!f.help) return node;
  const h = el('small', 'field-help', f.help);       // kısa açıklama (istek-7 Aşama 8)
  if (f.type !== 'bool') { node.append(h); return node; }
  const wrap = el('div', 'field');                  // onay kutusunda açıklama etiketin dışında (sütun sıkışmasın)
  wrap.append(node, h);
  return wrap;
}
function buildFieldInner(f) {
  if (f.type === 'pair') {                          // [en az, en çok] (istek-7 Aşama 8: seviyelerin ölçü / nota aralığı)
    const wrap = el('div', 'field pair');
    wrap.append(el('span', null, f.label));
    const box = el('div', 'pair-box');
    box.dataset.path = f.path;
    box.dataset.kind = 'pair';
    box.id = fieldId(f.path);
    for (const k of ['en az', 'en çok']) {
      const i = el('input');
      i.type = 'number'; i.min = String(f.min); i.max = String(f.max); i.step = '1'; i.inputMode = 'numeric';
      i.setAttribute('aria-label', `${f.label}: ${k}`);
      box.append(i);
      if (k === 'en az') box.append(el('span', 'muted', '–'));
    }
    wrap.append(box);
    return wrap;
  }
  if (f.type === 'text') {                          // arayüz adı (CONFIG.TEXTS)
    const wrap = el('label', `field${f.wide ? ' wide' : ''}`);
    wrap.append(el('span', null, f.label));
    const input = el('input');
    input.type = 'text';
    input.maxLength = f.max;
    input.placeholder = f.placeholder ?? '';
    input.id = fieldId(f.path);
    input.dataset.path = f.path;
    input.dataset.kind = 'text';
    wrap.append(input);
    return wrap;
  }
  if (f.type === 'bool') {
    const wrap = el('label', 'check');
    const input = el('input');
    input.type = 'checkbox';
    input.id = fieldId(f.path);
    input.dataset.path = f.path;
    input.dataset.kind = 'bool';
    wrap.append(input, document.createTextNode(f.label));
    return wrap;
  }
  if (f.type === 'multi') {
    const wrap = el('div', `field${f.wide ? ' wide' : ''}`);
    wrap.append(el('span', null, f.label));
    const box = el('div', 'checks');
    box.dataset.path = f.path;
    box.dataset.kind = 'multi';
    if (f.numeric) box.dataset.num = '1';             // sayı listesi (ör. MELODY.SPEEDS)
    for (const [value, text] of f.options) {
      const lab = el('label', 'check'), input = el('input');
      input.type = 'checkbox';
      input.value = value;
      lab.append(input, document.createTextNode(text));
      box.append(lab);
    }
    wrap.append(box);
    return wrap;
  }
  const wrap = el('label', `field${f.wide ? ' wide' : ''}`);
  wrap.append(el('span', null, f.label));
  let input;
  if (f.type === 'select' || f.type === 'midi') {
    input = el('select');
    const opts = f.type === 'midi' ? MIDI_OPTIONS.map((m) => [String(m), `${midiName(m)} (MIDI ${m})`]) : f.options;
    for (const [value, text] of opts) input.add(new Option(text, value));
  } else {
    input = el('input');
    input.type = f.slider ? 'range' : 'number';
    input.min = String(f.min);
    input.max = String(f.max);
    input.step = String(f.step ?? 'any');
    input.inputMode = 'decimal';
  }
  input.id = fieldId(f.path);
  input.dataset.path = f.path;
  input.dataset.kind = f.type;
  if (f.num) input.dataset.num = '1';               // seçenek değeri sayı olarak okunur
  wrap.append(input);
  return wrap;
}
export function fillSettingsForm(cfg) {
  for (const node of ui.settingsForm.querySelectorAll('[data-path]')) {
    const v = getPath(cfg, node.dataset.path);
    switch (node.dataset.kind) {
      case 'bool':    node.checked = !!v; break;
      case 'pair':    { const [a, b] = node.querySelectorAll('input'); a.value = String(v?.[0] ?? ''); b.value = String(v?.[1] ?? ''); break; }
      case 'multi':   for (const cb of node.querySelectorAll('input')) cb.checked = Array.isArray(v) && v.map(String).includes(cb.value); break;
      case 'percent': node.value = String(Math.round((v ?? 0) * 100)); break;
      default:        node.value = String(v ?? '');
    }
  }
}
/** Formu draft yapılandırmasına okur; hatalı alanların listesini döner */
export function readSettingsForm(draft) {
  const bad = [];
  const labelOf = (path) => SETTINGS_SCHEMA.flatMap((g) => g.fields).find((f) => f.path === path)?.label ?? path;
  for (const node of ui.settingsForm.querySelectorAll('[data-path]')) {
    const path = node.dataset.path;
    switch (node.dataset.kind) {
      case 'bool':   setPath(draft, path, node.checked); break;
      case 'multi':  setPath(draft, path, [...node.querySelectorAll('input:checked')].map((cb) => (node.dataset.num ? Number(cb.value) : cb.value))); break;
      case 'select': setPath(draft, path, node.dataset.num ? Number(node.value) : node.value); break;
      case 'pair': {
        const v = [...node.querySelectorAll('input')].map((i) => parseInt(i.value, 10));
        if (v.some((x) => !Number.isFinite(x))) { bad.push(`${labelOf(path)}: iki sayı girin`); break; }
        setPath(draft, path, v);
        break;
      }
      case 'midi':   setPath(draft, path, parseInt(node.value, 10)); break;
      case 'text':   setPath(draft, path, node.value.trim()); break;
      default: {
        const num = parseFloat(String(node.value).replace(',', '.'));
        if (!Number.isFinite(num)) { bad.push(`${labelOf(path)}: sayı girin`); break; }
        setPath(draft, path, node.dataset.kind === 'percent' ? num / 100 : num);
      }
    }
  }
  return bad;
}
// ── Ayarlar sekmeleri: Standart sınav · Ses ve algılama · Görünüm · Arayüz adları · Kısayollar · Gelişmiş (JSON) ──
// Form tek parça kalır ("Kaydet ve uygula" bütün sekmelerdeki alanları okur); sekme yalnızca görünürlüğü değiştirir.
export let settingsTab = IS_DEV ? 'std' : 'audio';
export function showSettingsTab(tab) {
  if (!tabAllowed(tab)) tab = 'audio';
  settingsTab = tab;
  for (const b of ui.settingsPanel.querySelectorAll('.set-tabs [data-tab]')) b.setAttribute('aria-selected', String(b.dataset.tab === tab));
  for (const n of ui.settingsPanel.querySelectorAll('[data-tab]:not(.tab)')) n.hidden = n.dataset.tab !== tab;
  ui.settingsActions.hidden = tab === 'adv' || tab === 'keys';   // bu iki sekmenin kendi düğmeleri var
}
export function bindSettingsTabs() {
  // Kullanıcı sitesi: geliştirici sekmelerinin düğmeleri kaldırılır (içerikleri gizli kalır)
  for (const b of ui.settingsPanel.querySelectorAll('.set-tabs [data-tab]')) if (!tabAllowed(b.dataset.tab)) b.remove();
  for (const b of ui.settingsPanel.querySelectorAll('.set-tabs [data-tab]')) b.addEventListener('click', () => showSettingsTab(b.dataset.tab));
  showSettingsTab(settingsTab);
}

export function showSettingsMsg(text, isError = false) {
  ui.settingsMsg.textContent = text;
  ui.settingsMsg.classList.toggle('err', isError);
}
export function refreshJsonArea() {
  ui.jsonArea.value = JSON.stringify(configOverrides, null, 2);
}
export function fillPresetSelect() {
  ui.presetSelect.replaceChildren(new Option('— hazır standart seçin —', ''));
  for (const [key, p] of Object.entries(CONFIG.PRESETS)) ui.presetSelect.add(new Option(p.label, key));
}

export function onApplySettings() {
  const draft = deepClone(CONFIG);
  const bad = readSettingsForm(draft);
  if (bad.length) { showSettingsMsg(bad.join(' · '), true); return; }
  const r = applyOverrides(diffConfig(baseConfig(), draft));
  reportApply(r);
}
export function reportApply(r) {
  if (!r.ok) { showSettingsMsg(`Uygulanmadı: ${r.errors.join(' · ')}`, true); return; }
  const base = Object.keys(configOverrides).length ? 'Kaydedildi ve uygulandı.' : (IS_DEV ? 'Yayın ayarları (ayarlar.json) kullanılıyor.' : 'Varsayılan ayarlar kullanılıyor.');
  showSettingsMsg(base + (examActive() ? ' Soru yapısıyla ilgili değişiklikler bir sonraki testte geçerli olur.' : '') + (r.warnings.length ? ` Uyarı: ${r.warnings.join('; ')}` : ''));
}
export function onPresetChange() {
  const p = CONFIG.PRESETS[ui.presetSelect.value];
  if (!p) return;
  fillSettingsForm(deepMerge(baseConfig(), p.values));
  showSettingsMsg(`“${p.label}” forma yüklendi — uygulamak için “Kaydet ve uygula”ya basın.`);
}
export function onJsonApply() {
  let parsed;
  try { parsed = JSON.parse(ui.jsonArea.value || '{}'); }
  catch (err) { showSettingsMsg(`JSON okunamadı: ${err.message}`, true); return; }
  if (isPlainObject(parsed) && isPlainObject(parsed.overrides)) parsed = parsed.overrides;   // dışa aktarılmış dosya biçimi
  reportApply(applyOverrides(parsed));
}
export function onJsonExport() {
  const payload = { app: 'Solfej Lab', type: 'settings', version: 1, exportedAt: new Date().toISOString(), overrides: configOverrides };
  downloadJson(payload, 'solfejlab-ayarlar.json');
}
export async function onJsonImportFile() {
  const file = ui.jsonImport.files?.[0];
  ui.jsonImport.value = '';
  if (!file) return;
  try {
    ui.jsonArea.value = await file.text();
    onJsonApply();
  } catch (err) { showSettingsMsg(`Dosya okunamadı: ${err.message}`, true); }
}
export async function onCopyAll() {
  try {
    await navigator.clipboard.writeText(JSON.stringify(CONFIG, null, 2));
    showSettingsMsg('Etkin CONFIG panoya kopyalandı.');
  } catch {
    ui.jsonArea.value = JSON.stringify(CONFIG, null, 2);
    showSettingsMsg('Pano kullanılamadı; etkin CONFIG kutuya yazıldı (uygulamadan önce yalnızca değiştirmek istediklerinizi bırakın).', true);
  }
}


// ── Kalıcılık: tercihler ve özel ayarlar ──
export const PREFS_KEY = 'solfejlab.prefs.v1';
export const CONFIG_KEY = 'solfejlab.config.v1';
export let configOverrides = {};

// Anahtarlar storageKey'den geçer: geliştirici sitesinde "solfejlab.dev." öneki (kullanıcı verisiyle karışmaz)
export function storageGet(key, fallback) {
  try { const raw = localStorage.getItem(storageKey(key)); return raw == null ? fallback : JSON.parse(raw); }
  catch { return fallback; }
}
export function storageSet(key, value) {
  try { localStorage.setItem(storageKey(key), JSON.stringify(value)); return true; }
  catch { return false; }
}
export function storageRemove(key) { try { localStorage.removeItem(storageKey(key)); } catch { /* yoksay */ } }

export function savePrefs() {
  if (!uiReady) return;
  storageSet(PREFS_KEY, {
    mode, gateDb: settings.rmsDb, fold: settings.fold,   // görünüm seçimi artık solfejlab.ui.v1'de (eski staffView bir kez çevrilir)
    practice: { root: ui.root.value, octave: ui.octave.value, type: ui.type.value, inv: ui.inversion.value },
    playback: practicePlayback(),                   // serbest çalışma "Çalım biçimi"
  });
}

/** CONFIG nesnesinin içeriğini yerinde değiştirir (referansı tutan her yer güncel değeri görür) */
export function replaceConfig(next) {
  for (const k of Object.keys(CONFIG)) delete CONFIG[k];
  Object.assign(CONFIG, deepClone(next));
}

// ── Yayın ayarları (ayarlar.json) ──
// Katmanlar: DEFAULT_CONFIG → yayın ayarları (publishedOverrides) = temel (baseConfig) → kişisel ayarlar (configOverrides).
// configOverrides temele göre farktır; "Varsayılana dön" temele (yayındaki ayarlara) döner.
export let publishedOverrides = {};
let baseCfg = DEFAULT_CONFIG;
export const baseConfig = () => baseCfg;
function setPublished(clean) {
  publishedOverrides = deepClone(clean);
  const base = deepMerge(DEFAULT_CONFIG, clean);
  if (IS_DEV && clean.UI?.THEME === undefined) base.UI.THEME = 'yeni';   // geliştirici sitesinde varsayılan yeni tema
  if (IS_DEV && clean.AUDIO?.MOBILE_FIX === undefined) base.AUDIO.MOBILE_FIX = true;   // geliştiricide mobil ses düzeltmeleri açık (istek-4 A4)
  if (IS_DEV && clean.MELODY?.ENGINE === undefined) base.MELODY.ENGINE = 'v2';   // geliştiricide Ezgi v2 (istek-5)
  if (IS_DEV && clean.RHYTHM?.ENABLED === undefined) base.RHYTHM.ENABLED = true;   // geliştiricide ritim tekrarı açık (istek-6)
  if (IS_DEV && clean.UI?.YENI_DUZEN === undefined) base.UI.YENI_DUZEN = true;   // geliştiricide sade menü ve tam genişlik (istek-7)
  baseCfg = deepFreeze(base);
}
/** ayarlar.json'u okur ve denetler; yoksa ya da bozuksa {} (konsola uyarı). Açılışta ve "Yayındaki ayarları yükle"de. */
export async function fetchPublished() {
  const url = new URL(`../${PUBLISHED_CONFIG_FILE}`, import.meta.url);   // js/ klasörünün bir üstü = sitenin kökü (iki sitede de aynı dosya)
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 4000);
  try {
    const res = await fetch(url, { cache: 'no-cache', signal: ctl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    let raw = JSON.parse(await res.text());
    if (isPlainObject(raw) && isPlainObject(raw.overrides)) raw = raw.overrides;   // "Dışa aktar" biçimi de kabul
    const r = resolvePublished(raw, DEFAULT_CONFIG);
    if (r.errors.length) console.warn(`[ayarlar.json] geçersiz, varsayılanlar kullanılıyor: ${r.errors.join(' · ')}`);
    if (r.warnings.length) console.warn(`[ayarlar.json] ${r.warnings.join('; ')}`);
    return { ok: !r.errors.length, clean: r.clean, error: r.errors[0] || '' };
  } catch (err) {
    console.warn(`[ayarlar.json] okunamadı, varsayılanlar kullanılıyor (${err.name === 'AbortError' ? 'zaman aşımı' : err.message})`);
    return { ok: false, clean: {}, error: err.message };
  } finally { clearTimeout(timer); }
}
/** Açılışta (init) bir kez: yayın ayarlarını temel yapar */
export async function loadPublishedConfig() {
  const r = await fetchPublished();
  setPublished(r.clean);
  replaceConfig(baseCfg);
  return r;
}
/** Geliştirici: DEFAULT_CONFIG'ten farklı olan ayarları ayarlar.json olarak indirir */
export function onPublishDownload() {
  const out = diffConfig(DEFAULT_CONFIG, CONFIG);
  delete out.PRESETS;
  if (out.UI) { delete out.UI.COLOR_MODE; if (!Object.keys(out.UI).length) delete out.UI; }   // renk modu kişiseldir, yayınlanmaz
  downloadJson(out, PUBLISHED_CONFIG_FILE);
  const n = textLeaves(out).length;
  const theme = (out.UI?.THEME === 'yeni' ? ' Dikkat: tema “yeni”; kullanıcı sitesi yeni temayla açılır.' : '')
    + (out.AUDIO?.MOBILE_FIX ? ' Dikkat: mobil ses düzeltmeleri (MOBILE_FIX) kullanıcı sitesinde de açılır.' : '')
    + (out.MELODY?.ENGINE === 'v2' ? ' Dikkat: Ezgi v2 (ENGINE) kullanıcı sitesinde de açılır.' : '')
    + (out.UI?.YENI_DUZEN ? ' Dikkat: sade menü ve tam genişlik düzen (UI.YENI_DUZEN) kullanıcı sitesinde de açılır.' : '')
    + (out.RHYTHM?.ENABLED ? ' Dikkat: Ritim tekrarı (RHYTHM.ENABLED) kullanıcı sitesinde de açılır.' : '');
  showSettingsMsg((n ? `ayarlar.json indirildi (${n} ayar varsayılandan farklı).` : 'ayarlar.json indirildi (boş: bütün ayarlar varsayılan).') + theme);
}
/** Geliştirici: yayındaki ayarlar.json'u panele yükler (bu tarayıcıdaki geliştirici değişiklikleri silinir) */
let publishLoadArmed = 0;
export async function onPublishLoad(e) {
  const btn = e?.currentTarget;
  if (Object.keys(configOverrides).length && !publishLoadArmed) {
    showSettingsMsg('Bu tarayıcıdaki değişiklikler silinecek; onaylamak için 4 saniye içinde yeniden basın.', true);
    publishLoadArmed = setTimeout(() => { publishLoadArmed = 0; }, 4000);
    return;
  }
  clearTimeout(publishLoadArmed);
  publishLoadArmed = 0;
  if (btn) btn.disabled = true;
  const r = await fetchPublished();
  if (btn) btn.disabled = false;
  if (!r.ok && r.error) { showSettingsMsg(`ayarlar.json yüklenemedi: ${r.error}`, true); return; }
  setPublished(r.clean);
  const a = applyOverrides({});
  if (!a.ok) { reportApply(a); return; }
  const n = textLeaves(r.clean).length;
  showSettingsMsg(n ? `Yayındaki ayarlar yüklendi (${n} ayar varsayılandan farklı).` : 'Yayındaki ayarlar yüklendi (ayarlar.json boş: varsayılanlar).');
}
function downloadJson(obj, name) {
  const blob = new Blob([JSON.stringify(obj, null, 2) + '\n'], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/**
 * Kişisel (yerel) ayarları ayıklar, temelle (varsayılan + yayın ayarları) birleştirir, doğrular ve uygular.
 * Kullanıcı sitesinde yalnız PERSONAL_PATHS'teki ayarlar kabul edilir; gerisi sessizce atılır.
 * @returns {{ok:boolean, errors:string[], warnings:string[]}}
 */
export function applyOverrides(over, { persist = true } = {}) {
  const { clean: all, warnings } = sanitizeOverrides(over, DEFAULT_CONFIG);
  const clean = IS_DEV ? all : pickOverrides(all, PERSONAL_PATHS).kept;
  const merged = deepMerge(baseCfg, clean);
  const errors = validateConfig(merged);
  if (errors.length) return { ok: false, errors, warnings };
  const prev = deepClone(CONFIG);
  replaceConfig(merged);
  configOverrides = diffConfig(baseCfg, merged);
  if (persist) {
    if (Object.keys(configOverrides).length) storageSet(CONFIG_KEY, configOverrides);
    else storageRemove(CONFIG_KEY);
  }
  onConfigChanged(prev);
  return { ok: true, errors: [], warnings };
}

/** Yapılandırma değişince arayüz ve alt sistemleri günceller */
export function onConfigChanged(prev) {
  if (!uiReady) return;
  const themeChanged = applyTheme();
  if (applyColorMode() && !themeChanged) refreshCanvasColors();   // yalnız açık/koyu mod değişti
  if (themeChanged) {                               // tema değişti: tuval renkleri, porte görünürlüğü ve açık bölüm yeniden
    refreshCanvasColors();
    setExamStaff(examStaffOn(), { persist: false });
    toggleHistoryPop(false);
    if (currentSection) showSection(currentSection);
  }
  applyOutputChain();                               // ses düzeyi ve sınırlayıcı (istek-4 A4)
  refreshEzgi();                                    // ezgi kurulumu ve adları (istek-4 B4)
  refreshRitim();                                   // ritim tekrarı: görünürlük, kurulum ve adlar (istek-6)
  paintGaugeBackground();
  buildTicks();
  updateHeaderText();
  updateFoldUi();
  updateThresholdUi();
  renderConfigChip();
  tracker.reset();
  refreshPitchProfile();                            // medyan filtre ve kopma payı (mobil profil, istek-4 A5)
  // sentez seviyesi: applyOutputChain (yukarıda; mobilde MOBILE_MASTER_GAIN)
  if (audioCtx && analyser) setupDetector().catch((err) => console.warn('[algılama]', err));
  else renderDetectorChip();

  // Piyano yalnızca ilgili ayar değişince yeniden kurulur (başarısız yükleme her kayıtta tekrar denenmez)
  const pianoChanged = !!prev && (JSON.stringify(prev.REGISTER) !== JSON.stringify(CONFIG.REGISTER)
    || JSON.stringify(prev.AUDIO.PIANO) !== JSON.stringify(CONFIG.AUDIO.PIANO));
  const instrumentChanged = !!prev && prev.AUDIO.INSTRUMENT !== CONFIG.AUDIO.INSTRUMENT;
  if (pianoChanged || (instrumentChanged && piano.state === 'failed')) resetPiano();
  if (CONFIG.AUDIO.INSTRUMENT === 'piano' && (pianoChanged || instrumentChanged || piano.state === 'off')) preparePiano();
  if (piano.sampler) piano.sampler.volume.value = CONFIG.AUDIO.PIANO.VOLUME_DB;
  renderEngineChip();

  if (!session && mode === 'practice' && prev && prev.A4_HZ !== CONFIG.A4_HZ && (fsm.state === S.IDLE || fsm.state === S.COMPLETE)) {
    selectionChanged();
  }
  updateVexPanel();
  applyCoachFont();
  applyLayout();                                    // yeni tema: düzen (CONFIG.LAYOUT + kişisel düzen)
  renderLayoutControls();
  applyShortcutHints();
  renderShortcuts();
  applyTexts();
  fillSettingsForm(CONFIG);
  refreshJsonArea();
  renderHistory();
  renderAll();
  drawContour(performance.now());
}
