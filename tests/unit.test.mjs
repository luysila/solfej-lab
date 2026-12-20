// Solfej Lab — saf mantık birim testleri. Çalıştırma: npm test
// js/pure.js (saf mantık) ve js/config.js (ayarlar) doğrudan içe aktarılır; DOM ve Web Audio gerekmez.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as P from '../js/pure.js';
import * as C from '../js/config.js';

const M = { ...P, ...C };

const cents = (f, ref) => 1200 * Math.log2(f / ref);

// ── Sinyal üreticileri ──
function sine(f, sr, n, amp = 0.5, phase = 0) {
  const b = new Float32Array(n);
  for (let i = 0; i < n; i++) b[i] = amp * Math.sin(2 * Math.PI * f * i / sr + phase);
  return b;
}
/** /a/ ünlüsüne benzer harmonik ses: formant ağırlıklı harmonikler (isteğe bağlı zayıf temel) */
function vowel(f, sr, n, { weakFundamental = false, vibratoCents = 0, vibratoHz = 5.5, noise = 0 } = {}) {
  const b = new Float32Array(n);
  const formants = [[730, 90], [1090, 110], [2440, 170]];
  const H = Math.floor(5000 / f);
  const amps = [];
  for (let h = 1; h <= H; h++) {
    const fh = h * f;
    let a = 0;
    for (const [fc, bw] of formants) a += 1 / (1 + ((fh - fc) / bw) ** 2);
    a = a * 0.9 + 0.12 / h;                       // spektral eğim + formant
    if (h === 1 && weakFundamental) a *= 0.15;
    amps.push(a);
  }
  const norm = amps.reduce((s, a) => s + a, 0);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const inst = f * Math.pow(2, (vibratoCents * Math.sin(2 * Math.PI * vibratoHz * i / sr)) / 1200);
    phase += 2 * Math.PI * inst / sr;
    let s = 0;
    for (let h = 1; h <= amps.length; h++) s += amps[h - 1] * Math.sin(h * phase + h * 0.3);
    b[i] = 0.6 * s / norm + (noise ? noise * (Math.random() * 2 - 1) : 0);
  }
  return b;
}

/** Gerçekçi şarkı sesi: gırtlak kaynağı −12 dB/oktav (1/h²) × formant rezonansları */
const VOWELS = { a: [[730, 90], [1090, 110], [2440, 170]], i: [[270, 60], [2290, 100], [3010, 120]], u: [[300, 60], [870, 80], [2240, 120]], e: [[530, 70], [1840, 100], [2480, 120]], o: [[570, 70], [840, 80], [2410, 120]], n: [[250, 60], [1000, 300], [2200, 300]] };
function sung(f, sr, n, formants) {
  const H = Math.floor(6000 / f), amps = [];
  for (let h = 1; h <= H; h++) {
    const fh = h * f; let g = 1;
    for (const [fc, bw] of formants) g *= Math.sqrt(1 / (((1 - (fh / fc) ** 2) ** 2) + (fh * bw / fc ** 2) ** 2));
    amps.push(g / (h * h));
  }
  const norm = amps.reduce((s, a) => s + a, 0), b = new Float32Array(n);
  for (let i = 0; i < n; i++) { let s = 0; for (let h = 1; h <= amps.length; h++) s += amps[h - 1] * Math.sin(2 * Math.PI * h * f * i / sr + 0.4 * h); b[i] = 0.6 * s / norm; }
  return b;
}

test('YIN: sinüs ve gerçekçi şarkı sesi (6 ünlü, C2–C6) ±3 sent içinde, netlik yüksek', () => {
  for (const sr of [44100, 48000]) {
    const yin = new M.YinDetector(2048);
    for (let midi = 36; midi <= 84; midi += 2) {
      const f = 440 * 2 ** ((midi - 69) / 12);
      const cases = [['sinüs', sine(f, sr, 2048)], ...Object.entries(VOWELS).map(([v, fm]) => [`/${v}/`, sung(f, sr, 2048, fm)])];
      for (const [label, buf] of cases) {
        const [p, c] = yin.findPitch(buf, sr);
        const e = cents(p, f);
        assert.ok(Math.abs(e) < 3, `${sr} Hz · ${label} · ${M.midiName(midi)} → ${p.toFixed(2)} Hz (${e.toFixed(2)} sent)`);
        assert.ok(c > 0.85, `${label} ${M.midiName(midi)} netlik ${c.toFixed(3)}`);
      }
    }
  }
});

test('YIN: zorlayıcı sette (zayıf temel, baskın üst harmonik) uyarlamalı eşik oktav-üstü hatayı azaltır, oktav-altı hata yok', () => {
  const run = (adaptiveK) => {
    let up = 0, down = 0, n = 0;
    for (const sr of [44100, 48000]) for (let midi = 36; midi <= 86; midi++) {
      const f = 440 * 2 ** ((midi - 69) / 12);
      const yin = new M.YinDetector(2048, { adaptiveK });
      for (const weak of [false, true]) {
        const e = cents(yin.findPitch(vowel(f, sr, 2048, { weakFundamental: weak }), sr)[0], f);
        n++;
        if (e > 600) up++;
        if (e < -600) down++;
      }
    }
    return { up, down, n };
  };
  const classic = run(0), adaptive = run(0.95);
  assert.equal(adaptive.down, 0, 'oktav-altı hata olmamalı');
  assert.ok(adaptive.up < classic.up, `uyarlamalı ${adaptive.up} < klasik ${classic.up}`);
  assert.ok(adaptive.up / adaptive.n < 0.03, `zorlayıcı sette hata oranı ${(adaptive.up / adaptive.n * 100).toFixed(1)} %`);
});

test('YIN: gürültülü (SNR ≈ 20 dB) ve vibratolu seste kabul edilebilir doğruluk', () => {
  const sr = 48000, yin = new M.YinDetector(2048);
  for (const f of [130.81, 220, 349.23, 523.25]) {
    const [p1, c1] = yin.findPitch(vowel(f, sr, 2048, { noise: 0.03 }), sr);
    assert.ok(Math.abs(cents(p1, f)) < 6, `gürültülü ${f}: ${cents(p1, f).toFixed(2)} sent`);
    assert.ok(c1 > 0.8, `gürültülü netlik ${c1.toFixed(3)}`);
    const [p2] = yin.findPitch(vowel(f, sr, 2048, { vibratoCents: 30 }), sr);
    assert.ok(Math.abs(cents(p2, f)) < 35, `vibratolu ${f}: ${cents(p2, f).toFixed(2)} sent`);
  }
});

test('YIN: beyaz gürültü ve sessizlik düşük netlik verir', () => {
  const sr = 48000, yin = new M.YinDetector(2048);
  const noise = new Float32Array(2048).map(() => Math.random() * 2 - 1);
  assert.ok(yin.findPitch(noise, sr)[1] < 0.6, 'gürültü netliği düşük olmalı');
  assert.equal(yin.findPitch(new Float32Array(2048), sr)[1], 0, 'sessizlik netliği 0');
});

test('YIN: 96 kHz → 2:1 indirgeme yolu doğru frekansı verir', () => {
  const sr = 96000, size = 4096, factor = 2, n = size / factor;
  const yin = new M.YinDetector(n);
  for (const f of [110, 261.63, 659.25]) {
    const buf = vowel(f, sr, size), tmp = new Float32Array(n);
    for (let i = 0; i < n; i++) tmp[i] = (buf[2 * i] + buf[2 * i + 1]) / 2;
    const [p] = yin.findPitch(tmp, sr / factor);
    assert.ok(Math.abs(cents(p, f)) < 3, `${f}: ${cents(p, f).toFixed(2)}`);
  }
});

test('Medyan filtre tek karelik oktav sıçramasını süzer', () => {
  const mf = new M.MedianFilter(3);
  const out = [60, 60.1, 72.1, 60.05, 60.1].map((v) => mf.push(v));
  assert.ok(out.slice(2).every((v) => Math.abs(v - 60) < 0.2), JSON.stringify(out));
});

test('Yazım: akorlar doğru harf ve yarım ses ile yazılır', () => {
  const T = M.TYPE_BY_ID;
  const name = (notes) => notes.map((n) => n.name).join('-');
  const root = (l, a) => M.ROOTS.find((r) => r.letter === l && r.acc === a);
  assert.equal(name(M.buildNotes(root(1, -1), 4, T.major)), 'D♭-F-A♭');
  assert.equal(name(M.buildNotes(root(2, -1), 4, T.diminished)), 'E♭-G♭-B♭♭');
  assert.equal(name(M.buildNotes(root(0, 0), 4, T.augmented)), 'C-E-G♯');
  assert.equal(name(M.buildNotes(root(6, 0), 3, T.major)), 'B-D♯-F♯');
  assert.equal(name(M.buildNotes(root(5, 0), 3, T.A4)), 'A-D♯');
  assert.equal(name(M.buildNotes(root(5, 0), 3, T.d5)), 'A-E♭');
  for (const t of M.CHORD_TYPES) {
    for (const r of M.ROOTS) {
      const notes = M.buildNotes(r, 4, t);
      notes.forEach((n, i) => {
        assert.equal(n.midi - notes[0].midi, t.tones[i].semis, `${t.id} yarım ses`);
        assert.equal((n.letter - notes[0].letter + 7) % 7, t.tones[i].steps % 7, `${t.id} harf adımı`);
      });
    }
  }
});

test('Porte konumu: hedef perde nota başının ortasında, ara perdeler orantılı, yazıma göre', () => {
  const T = M.TYPE_BY_ID;
  const root = (l, a) => M.ROOTS.find((r) => r.letter === l && r.acc === a);
  const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg}: ${a} ≠ ${b}`);
  // Bağlamsız: doğal notalar kendi yerinde, siyah tuşlar ortada; Mi–Fa ve Si–Do yarım sesi tam bir basamak
  near(M.staffPosition(60), 28, 'Do4');
  near(M.staffPosition(64), 30, 'Mi4 (sol anahtarının alt çizgisi)');
  near(M.staffPosition(57), 26, 'La3 (fa anahtarının üst çizgisi)');
  near(M.staffPosition(61), 28.5, 'Do♯4 bağlamsız');
  near(M.staffPosition(64.5), 30.5, 'Mi4 + 50 sent');
  // Re majör: Fa♯ Fa'nın yerinde; Fa doğal, Mi ile Fa♯ arasında ortada; Fa♯ + 50 sent, Fa♯ ile Sol arasında ortada
  const D = M.buildNotes(root(1, 0), 4, T.major);
  assert.equal(D.map((n) => n.name).join('-'), 'D-F♯-A');
  const mapD = M.makeStaffMap(D);
  near(mapD(66), 31, 'Re majörde Fa♯4');
  near(mapD(65), 30.5, 'Re majörde Fa doğal');
  near(mapD(66.5), 31.5, 'Fa♯4 + 50 sent');
  near(mapD(62), 29, 'Re4');
  near(mapD(69), 33, 'La4');
  // Mi♭ majör: Mi♭ Mi'nin yerinde, Mi doğal Mi♭ ile Fa arasında
  const Eb = M.buildNotes(root(2, -1), 4, T.major);
  near(M.staffPosition(63, Eb), 30, 'Mi♭4');
  near(M.staffPosition(64, Eb), 30.5, 'Mi♭ majörde Mi doğal');
  // Si♯ ve Do♭: harf yerinde, oktav sınırını doğru geçer
  const Gs = M.buildNotes(root(4, 1), 3, T.major);              // Sol♯ Si♯ Re♯
  assert.equal(Gs.map((n) => n.fullName).join('-'), 'G♯3-B♯3-D♯4');
  near(M.staffPosition(60, Gs), 27, 'Si♯3 (perdesi Do4)');
  const Ab = M.buildNotes(root(5, -1), 3, T.minor);             // La♭ Do♭ Mi♭
  assert.equal(Ab.map((n) => n.fullName).join('-'), 'A♭3-C♭4-E♭4');
  near(M.staffPosition(59, Ab), 28, 'Do♭4 (perdesi Si3)');
  assert.ok(Number.isNaN(M.staffPosition(NaN)), 'NaN → NaN');
  // Tüm sorularda: her nota kendi harfinin yerinde, dönüşüm kesin artan (perde ↑ → konum ↑)
  for (let seed = 1; seed <= 60; seed++) {
    for (const q of M.generateSession(M.CONFIG, M.mulberry32(seed))) {
      const map = M.makeStaffMap(q.notes);
      for (const n of q.notes) near(map(n.midi), n.octave * 7 + n.letter, `${q.title} · ${n.fullName}`);
      let prev = -Infinity;
      for (let m = 30; m <= 90; m += 0.25) {
        const p = map(m);
        assert.ok(p > prev, `${q.title}: ${m} konumu artmıyor`);
        prev = p;
      }
    }
  }
});

test('Dikey akort aleti: bir yarım ses aşağı/yukarı notanın adı', () => {
  const root = (l, a) => M.ROOTS.find((r) => r.letter === l && r.acc === a);
  const nb = (l, a) => {
    const n = M.buildNotes(root(l, a), 4, M.TYPE_BY_ID.single)[0];
    const r = M.semitoneNeighbors(n);
    return `${r.below.solfege} < ${n.solfege} < ${r.above.solfege}`;
  };
  assert.equal(nb(2, 0), 'Mi♭ < Mi < Fa');
  assert.equal(nb(0, 0), 'Si < Do < Do♯');
  assert.equal(nb(3, 1), 'Fa < Fa♯ < Sol');
  assert.equal(nb(6, -1), 'La < Si♭ < Si');
  assert.equal(nb(3, 0), 'Mi < Fa < Fa♯');
  assert.equal(nb(5, 0), 'La♭ < La < La♯');
  // Her kökte: perdeler tam bir yarım ses, değiştirici en fazla bir tane
  for (const r of M.ROOTS) {
    const n = M.buildNotes(r, 4, M.TYPE_BY_ID.single)[0];
    const { below, above } = M.semitoneNeighbors(n);
    for (const [x, d] of [[below, -1], [above, 1]]) {
      const pc = [0, 2, 4, 5, 7, 9, 11][x.letter] + x.acc;
      assert.equal(((pc % 12) + 12) % 12, (((n.midi + d) % 12) + 12) % 12, `${n.name} komşusu ${x.name}`);
      assert.ok(Math.abs(x.acc) <= 1);
    }
  }
});

test('Yönlendirme: 5 sn özeti → tek sakin cümle, tekrar yok, sınav provasında yön yok', () => {
  const cfg = M.CONFIG;
  // 5 sn, 60 kare/sn; gen(i) → kare
  const run = (gen, ms = 5000) => {
    const w = new M.CoachWindow(), n = Math.round(ms / 16.7);
    for (let i = 0; i < n; i++) w.push(16.7, gen(i));
    return w.summary();
  };
  const sing = (c) => () => ({ loud: true, valid: true, cents: c, held: Math.abs(c) <= cfg.TOLERANCE_CENTS });
  const key = (s, o) => M.coachKeyFor(s, o, cfg);

  const flat = run(sing(-60));
  assert.ok(Math.abs(flat.mean + 60) < 1e-9 && flat.spread < 1e-6 && flat.inTolRatio === 0, JSON.stringify(flat));
  assert.equal(key(flat), 'low');
  assert.equal(key(run(sing(+30))), 'high');
  assert.equal(key(run(sing(-120))), 'farLow');
  assert.equal(key(run(sing(+95))), 'farHigh');
  assert.equal(key(run(sing(4))), 'good');
  assert.equal(key(run((i) => sing(i % 2 ? 28 : -28)())), 'unsteady');        // ortalama 0, dalgalı
  assert.equal(key(run(() => ({ loud: false }))), 'quiet');
  assert.equal(key(run((i) => ({ loud: true, valid: i % 5 === 0, cents: 0, held: true }))), 'unclear');
  assert.equal(key(run(sing(-1195))), 'octave');                              // oktav aşağı, sabit oktav modu
  assert.equal(key(run(sing(-1195)), { fold: false }), 'octaveOff');
  assert.equal(key(run(sing(-60), 800)), null, 'çok kısa aralık → cümle yok');

  // Sınav provası (canlı geri bildirim kapalı): pes/tiz yönü söylenmez, teknik uyarılar kalır
  for (const c of [-60, 30, -120, 4]) assert.equal(key(run(sing(c)), { live: false }), 'blind');
  assert.equal(key(run(() => ({ loud: false })), { live: false }), 'quiet');

  // Aynı cümle üst üste gelmez; her durumda 2 söyleyiş var, metinler CONFIG.TEXTS.COACH'tan
  const state = {};
  const texts = Array.from({ length: 6 }, () => M.coachMessage(flat, state, {}, cfg));
  assert.ok(texts.every((m) => m.key === 'low' && m.path.startsWith('COACH.low.')));
  for (let i = 1; i < texts.length; i++) assert.notEqual(texts[i].text, texts[i - 1].text);
  for (const [k, g] of Object.entries(cfg.TEXTS.COACH)) {
    if (k !== 'idle') assert.equal(Object.keys(g).length, 2, `${k}: 2 söyleyiş`);
    // Çok kısa ve net: en fazla 5 sözcük (ok işaretleri sözcük sayılmaz)
    for (const t of Object.values(g)) {
      const words = t.replace(/[↑↓]/g, '').trim().split(/\s+/).filter(Boolean);
      assert.ok(words.length >= 1 && words.length <= 5, `${k}: "${t}" kısa olmalı`);
    }
  }
  // Pes → yukarı ↑, tiz → aşağı ↓; çok uzaksa çift ok
  for (const t of Object.values(cfg.TEXTS.COACH.low)) assert.match(t, /↑/);
  for (const t of Object.values(cfg.TEXTS.COACH.high)) assert.match(t, /↓/);
  for (const t of Object.values(cfg.TEXTS.COACH.farLow)) assert.match(t, /↑↑/);
  for (const t of Object.values(cfg.TEXTS.COACH.farHigh)) assert.match(t, /↓↓/);
});

test('Görünüm ve yönlendirme yazısı ayarları: VIEW_MODE ve COACH_FONT_PX doğrulanır', () => {
  const D = M.DEFAULT_CONFIG;
  assert.equal(D.UI.VIEW_MODE, 'staff+graph');
  assert.equal(D.UI.COACH_FONT_PX, 20);
  assert.deepEqual(M.VIEW_MODES, ['staff', 'staff+graph', 'graph']);
  for (const v of M.VIEW_MODES) assert.deepEqual(M.validateConfig(M.deepMerge(D, { UI: { VIEW_MODE: v } })), []);
  assert.match(M.validateConfig(M.deepMerge(D, { UI: { VIEW_MODE: 'porte' } })).join(), /UI\.VIEW_MODE/);
  assert.match(M.validateConfig(M.deepMerge(D, { UI: { COACH_FONT_PX: 8 } })).join(), /UI\.COACH_FONT_PX/);
  assert.deepEqual(M.validateConfig(M.deepMerge(D, { UI: { COACH_FONT_PX: 26 } })), []);
});

test('Arayüz adları: boş olamaz, en fazla 80 karakter (cümleler 160), dışarıdan gelen ad ayıklanır', () => {
  const D = M.DEFAULT_CONFIG;
  assert.deepEqual(M.validateConfig(D), [], 'varsayılan adlar geçerli');
  const leaves = M.textLeaves(D.TEXTS);
  assert.ok(leaves.some(([p]) => p === 'btnStart') && leaves.some(([p]) => p === 'COACH.low.a'));
  assert.ok(leaves.every(([, v]) => typeof v === 'string' && v.trim()));
  const withText = (path, v) => M.deepMerge(D, { TEXTS: M.setPath({}, path, v) });
  assert.match(M.validateConfig(withText('btnStart', '   ')).join(), /TEXTS\.btnStart: ad boş olamaz/);
  assert.match(M.validateConfig(withText('tabExam', 'x'.repeat(81))).join(), /TEXTS\.tabExam: en fazla 80 karakter/);
  assert.deepEqual(M.validateConfig(withText('tabExam', 'x'.repeat(80))), []);
  assert.deepEqual(M.validateConfig(withText('COACH.low.a', 'y'.repeat(150))), []);
  assert.match(M.validateConfig(withText('COACH.low.a', 'y'.repeat(161))).join(), /en fazla 160/);
  assert.equal(M.textMaxLen('panelTuner'), 80);
  assert.equal(M.textMaxLen('COACH.good.b'), 160);
  // İçe aktarılan JSON: bilinmeyen ad ve metin olmayan değer atılır, geçerli ad kalır
  const r = M.sanitizeOverrides({ TEXTS: { btnStart: 'Başlat', yokBoyleBirAd: 'x', tabExam: 5, COACH: { low: { a: 'Biraz pes.' } } } });
  assert.deepEqual(r.clean, { TEXTS: { btnStart: 'Başlat', COACH: { low: { a: 'Biraz pes.' } } } });
  assert.equal(r.warnings.length, 2);
});

test('Çalım planı: birlikte / ayrı ayrı / önce ayrı sonra birlikte — süre ve sıra', () => {
  const A = M.CONFIG.AUDIO;
  const close = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg}: ${a} ≠ ${b}`);
  assert.equal(A.MELODIC_NOTE_S, 0.9);
  assert.equal(A.MELODIC_GAP_S, 0.15);
  assert.equal(A.BOTH_PAUSE_S, 0.4);
  assert.equal(M.CONFIG.EXAM.PLAYBACK, 'harmonic', 'sınav varsayılanı birlikte');

  // Birlikte: ses sayısından bağımsız, tek adım
  const h = M.playbackPlan('harmonic', 3);
  close(h.total, 1.8, 'birlikte 3 ses');
  assert.deepEqual(h.steps, [{ start: 0, dur: 1.8, indices: [0, 1, 2] }]);
  // Ayrı ayrı: kökten yukarı, 3·0,9 + 2·0,15 = 3,0 sn
  const m = M.playbackPlan('melodic', 3);
  close(m.total, 3.0, 'ayrı 3 ses');
  assert.deepEqual(m.steps.map((s) => s.indices), [[0], [1], [2]]);
  m.steps.forEach((s, i) => { close(s.start, i * 1.05, `ayrı ${i}. ses başlangıcı`); close(s.dur, 0.9, 'ses süresi'); });
  // Önce ayrı, sonra birlikte: 3,0 + 0,4 + 1,8 = 5,2 sn; akor 3,4. sn'de
  const b = M.playbackPlan('both', 3);
  close(b.total, 5.2, 'önce ayrı sonra birlikte 3 ses');
  assert.equal(b.steps.length, 4);
  close(b.steps[3].start, 3.4, 'akor başlangıcı');
  assert.deepEqual(b.steps[3].indices, [0, 1, 2]);
  close(M.playbackDuration('both', 2), 2 * 0.9 + 0.15 + 0.4 + 1.8, 'iki ses');
  // Tek ses: ayrı ve "önce ayrı sonra birlikte" aynı (bir kez); birlikte → akor süresi
  close(M.playbackDuration('melodic', 1), 0.9, 'tek ses ayrı');
  close(M.playbackDuration('both', 1), 0.9, 'tek ses önce ayrı');
  assert.equal(M.playbackPlan('both', 1).steps.length, 1);
  close(M.playbackDuration('harmonic', 1), 1.8, 'tek ses birlikte');
  // Boş ve bilinmeyen biçim; özel ayarlar
  assert.deepEqual(M.playbackPlan('melodic', 0), { total: 0, steps: [] });
  close(M.playbackDuration('bilinmeyen', 3), 1.8, 'bilinmeyen → birlikte');
  close(M.playbackDuration('both', 3, { ...A, MELODIC_NOTE_S: 0.5, MELODIC_GAP_S: 0, BOTH_PAUSE_S: 1, CHORD_DURATION_S: 2 }), 4.5, 'özel ayar');
  // Doğrulama: biçim adları ve sınırlar
  const D = M.DEFAULT_CONFIG;
  assert.match(M.validateConfig(M.deepMerge(D, { EXAM: { PLAYBACK: 'arpej' } })).join(), /EXAM\.PLAYBACK/);
  assert.match(M.validateConfig(M.deepMerge(D, { AUDIO: { MELODIC_NOTE_S: 0 } })).join(), /AUDIO\.MELODIC_NOTE_S/);
  assert.match(M.validateConfig(M.deepMerge(D, { AUDIO: { BOTH_PAUSE_S: -1 } })).join(), /AUDIO\.BOTH_PAUSE_S/);
  assert.deepEqual(M.validateConfig(M.deepMerge(D, { EXAM: { PLAYBACK: 'both' }, AUDIO: { MELODIC_GAP_S: 0 } })), []);
});

test('Çevrimler: yazım, alttan yukarı ses sırası, roller, register, söyleme sırası', () => {
  const T = M.TYPE_BY_ID;
  const root = (l, a) => M.ROOTS.find((r) => r.letter === l && r.acc === a);
  const names = (notes) => notes.map((n) => n.fullName).join('–');
  const C = root(0, 0);
  assert.equal(names(M.buildNotes(C, 4, T.major, 440, 0)), 'C4–E4–G4');
  assert.equal(names(M.buildNotes(C, 4, T.major, 440, 1)), 'E4–G4–C5', '1. çevrim: basta 3\'lü');
  assert.equal(names(M.buildNotes(C, 4, T.major, 440, 2)), 'G4–C5–E5', '2. çevrim: basta 5\'li');
  assert.equal(M.buildNotes(C, 4, T.major, 440, 1).map((n) => n.role).join(' '), "3'lü 5'li Kök");
  // Yazım harf adımı + yarım sesle korunur
  assert.equal(names(M.buildNotes(root(1, -1), 3, T.major, 440, 1)), 'F3–A♭3–D♭4');
  assert.equal(names(M.buildNotes(root(1, 0), 4, T.minor, 440, 2)), 'A4–D5–F5');
  assert.equal(names(M.buildNotes(root(6, 0), 3, T.diminished, 440, 1)), 'D4–F4–B4');
  assert.equal(names(M.buildNotes(root(4, 1), 3, T.major, 440, 2)), 'D♯4–G♯4–B♯4');
  // Her akor, her kök, her durum: alttan yukarı kesin artan; perde sınıfları temel durumla aynı; genişlik ≤ 6'lı
  for (const t of M.CHORD_TYPES.filter((x) => x.kind === 'chord')) {
    for (const r of M.ROOTS) {
      const base = M.buildNotes(r, 4, t, 440, 0);
      for (const inv of [1, 2]) {
        const n = M.buildNotes(r, 4, t, 440, inv);
        for (let i = 1; i < n.length; i++) assert.ok(n[i].midi > n[i - 1].midi, `${t.id} ${inv}: sıra`);
        assert.deepEqual(n.map((x) => ((x.midi % 12) + 12) % 12).sort(), base.map((x) => ((x.midi % 12) + 12) % 12).sort());
        assert.ok(n.at(-1).midi - n[0].midi <= 9, `${t.id} ${inv}: genişlik`);
        assert.equal(n[0].role, inv === 1 ? "3'lü" : "5'li");
      }
    }
  }
  // Register: çevrilmiş hâliyle sığar
  const rng = M.mulberry32(3);
  for (let k = 0; k < 300; k++) {
    const v = M.pickVoicing(T.minor, M.CONFIG, rng, null, 1 + (k % 2));
    assert.ok(v && v.notes[0].midi >= 48 && v.notes.at(-1).midi <= 72, 'çevrim register dışı');
    assert.match(v.key, /^minor\/[12]:/);
  }
  // Söyleme sırası: 'root' → kökten başla (oktavlar korunur)
  const inv1 = M.buildNotes(C, 4, T.major, 440, 1);
  assert.equal(names(M.orderForSinging(inv1, 'root')), 'C5–E4–G4');
  assert.equal(names(M.orderForSinging(inv1, 'bass')), 'E4–G4–C5');
  assert.equal(M.orderForSinging(inv1, 'root').map((n) => n.index).join(''), '012');
});

test('Çevrim seçimi: ağırlık 2:1:1, artmış yalnız temel durum (ayarla açılır), tekrar etmeme ve başlık', () => {
  const rules = M.CONFIG.CHORD_RULES;
  assert.deepEqual(rules.INVERSIONS, { root: 2, first: 1, second: 1 });
  const rng = M.mulberry32(11), cnt = [0, 0, 0];
  for (let i = 0; i < 8000; i++) cnt[M.pickInversion('major', rules, rng)]++;
  assert.ok(Math.abs(cnt[0] / 8000 - 0.5) < 0.03 && Math.abs(cnt[1] / 8000 - 0.25) < 0.03, `dağılım ${cnt}`);
  for (let i = 0; i < 300; i++) assert.equal(M.pickInversion('augmented', rules, rng), 0, 'artmış varsayılan: temel durum');
  const augOn = { ...rules, AUGMENTED_INVERSIONS: true };
  assert.ok(new Set(Array.from({ length: 300 }, () => M.pickInversion('augmented', augOn, rng))).size === 3);
  assert.equal(M.pickInversion('minor', { ...rules, INVERSIONS: { root: 0, first: 0, second: 3 } }, rng), 2);
  // Oturum: üç seste durum karışık, başlık durumu gösterir, aynı soru (tip + durum + kök) tekrar etmez, 5'li kural korunur
  let seen = [0, 0, 0];
  for (let seed = 1; seed <= 200; seed++) {
    const qs = M.generateSession(M.CONFIG, M.mulberry32(seed));
    const tri = qs.filter((q) => q.kind === 'triple');
    assert.equal(new Set(qs.map((q) => q.key)).size, qs.length, 'tekrar yok');
    assert.ok(tri.filter((q) => ['augmented', 'diminished'].includes(q.type.id)).length <= 1);
    for (const q of tri) {
      seen[q.inversion]++;
      if (q.type.id === 'augmented') assert.equal(q.inversion, 0);
      if (q.inversion) assert.match(q.title, new RegExp(`· ${q.inversion}\\. çevrim \\(${q.inversion === 1 ? '6' : '6/4'}\\) · `));
      else assert.ok(!/çevrim/.test(q.title));
      for (let i = 1; i < q.notes.length; i++) assert.ok(q.notes[i].midi > q.notes[i - 1].midi, 'alttan yukarı');
    }
  }
  assert.ok(seen.every((n) => n > 50), `her durum çıkmalı: ${seen}`);
  const root = M.ROOTS.find((r) => r.letter === 0 && r.acc === 0);
  assert.equal(M.questionTitle(M.TYPE_BY_ID.major, M.buildNotes(root, 4, M.TYPE_BY_ID.major, 440, 1), 1), 'C Majör · 1. çevrim (6) · E4–G4–C5');
  assert.match(M.validateConfig(M.deepMerge(M.DEFAULT_CONFIG, { CHORD_RULES: { INVERSIONS: { root: 0, first: 0, second: 0 } } })).join(), /INVERSIONS/);
  assert.match(M.validateConfig(M.deepMerge(M.DEFAULT_CONFIG, { SING_ORDER: 'top' })).join(), /SING_ORDER/);
});

test('Teşhis: üç ses soruları duruma göre ayrılır, en zor durum bulunur', () => {
  const mk = (inv, verified) => ({
    kind: 'triple', typeId: 'major', inversion: inv, replays: 0, status: verified === 3 ? 'done' : 'partial',
    notes: [{ role: 'Kök' }, { role: "3'lü" }, { role: "5'li" }],
    noteResults: [0, 1, 2].map((i) => ({ verified: i < verified, timeMs: 900, valid: 40, far: 0, near: { n: 20, sum: 40, sumAbs: 100 }, held: { n: 20, sum: 40 } })),
  });
  const d = M.computeDiagnostics([mk(0, 3), mk(0, 3), mk(1, 3), mk(2, 1), mk(2, 0)], M.CONFIG);
  assert.deepEqual(Object.keys(d.byInversion), ['0', '1', '2']);
  assert.equal(d.byInversion[0].accuracy, 1);
  assert.equal(d.byInversion[2].accuracy, 1 / 6);
  assert.equal(d.hardestInversion, 2);
  assert.ok(d.messages.some((m) => /2\. çevrim/.test(m)), d.messages.join(' | '));
  assert.equal(d.byType.triple.questions, 5);
});

test('Kendi sınavın: varsayılanlar, doğrulama, oturuma özel CONFIG (genel CONFIG değişmez), süre tahmini', () => {
  const C = M.CONFIG, before = JSON.stringify(C);
  const d = M.defaultCustomExam(C);
  assert.deepEqual(d.counts, { single: 5, double: 5, triple: 5 });
  assert.deepEqual(d.inversions, ['root', 'first', 'second']);
  assert.deepEqual(M.validateCustomExam(d, C), []);
  assert.equal(M.estimateExamMinutes(d, C.AUDIO), 8, '15 soru · yaklaşık 8 dk');
  // Hatalar: başlat düğmesi kapanır, neden yazılır
  const bad = (patch) => M.validateCustomExam({ ...d, ...patch }, C).join(' | ');
  assert.match(bad({ intervals: [] }), /aralık seçilmemiş/);
  assert.match(bad({ chords: [] }), /akor seçilmemiş/);
  assert.match(bad({ inversions: [] }), /akor durumu seçilmemiş/);
  assert.match(bad({ counts: { single: 0, double: 0, triple: 0 } }), /En az bir soru/);
  assert.match(bad({ register: { minMidi: 60, maxMidi: 64 } }), /çok dar/);
  assert.match(bad({ register: { minMidi: 60, maxMidi: 60 } }), /üst sınırı/);
  assert.match(bad({ name: '  ' }), /adı boş/);
  assert.deepEqual(M.validateCustomExam({ ...d, counts: { single: 3, double: 0, triple: 0 }, intervals: [], chords: [] }, C), [], 'iki/üç ses yoksa seçim gerekmez');
  // Oturuma özel ayar: soru yapısı, akış ve tolerans; genel CONFIG değişmez
  const ex = { ...d, name: 'Triton ve 6\'lılar', counts: { single: 0, double: 6, triple: 4 }, intervals: ['A4', 'd5', 'm6', 'M6'], chords: ['minor', 'diminished'],
    inversions: ['first', 'second'], order: 'shuffled', playback: 'both', timeLimit: 30, allowReplay: false, allowSkip: false, reveal: 'session', liveFeedback: false, tolerance: 10, sustainMs: 400 };
  const cfg = M.customExamToConfig(ex, C);
  assert.equal(JSON.stringify(C), before, 'genel CONFIG değişmemeli');
  assert.deepEqual(M.validateConfig(cfg), []);
  assert.equal(cfg.TOLERANCE_CENTS, 10); assert.equal(cfg.WARNING_CENTS, 25); assert.equal(cfg.SUSTAIN_TIME_MS, 400);
  assert.deepEqual(cfg.EXAM, { ...C.EXAM, PLAYBACK: 'both', QUESTION_TIME_LIMIT_S: 30, ALLOW_REPLAY: false, ALLOW_SKIP: false, REVEAL_NOTE_NAMES: 'session', LIVE_FEEDBACK: false });
  for (let seed = 1; seed <= 60; seed++) {
    const qs = M.generateSession(cfg, M.mulberry32(seed));
    assert.equal(qs.length, 10);
    assert.ok(qs.filter((q) => q.kind === 'double').every((q) => ex.intervals.includes(q.type.id)));
    const tri = qs.filter((q) => q.kind === 'triple');
    assert.ok(tri.every((q) => ['minor', 'diminished'].includes(q.type.id)));
    assert.ok(tri.every((q) => q.inversion > 0), 'yalnız çevrimler');
    assert.ok(tri.filter((q) => q.type.id === 'diminished').length <= 1, '5 soruda en fazla 1 eksilmiş');
  }
  // Yalnız artmış seçilince de çalışır (kural uygulanamaz → hepsi artmış); kural kapalıyken artmış/eksilmiş serbest
  const onlyAug = M.customExamToConfig({ ...d, counts: { single: 0, double: 0, triple: 5 }, chords: ['augmented'] }, C);
  assert.ok(M.generateSession(onlyAug, M.mulberry32(5)).every((q) => q.type.id === 'augmented'));
  const free = M.customExamToConfig({ ...d, counts: { single: 0, double: 0, triple: 10 }, alteredRule: false }, C);
  let maxAlt = 0;
  for (let seed = 1; seed <= 80; seed++) maxAlt = Math.max(maxAlt, M.generateSession(free, M.mulberry32(seed)).slice(0, 5).filter((q) => ['augmented', 'diminished'].includes(q.type.id)).length);
  assert.ok(maxAlt >= 2, 'kural kapalı: bir 5\'li sette 2+ artmış/eksilmiş olabilmeli');
  // Kayıt: bozuk alanlar ayıklanır, en fazla 30, kimliksizler atılır
  const raw = [{ id: 'a1', name: 'X', counts: { single: 99, double: 'abc' }, intervals: ['m3', 'yok'], reveal: 'bilinmeyen', tolerance: 15 }, { name: 'kimliksiz' }, 5];
  const list = M.normalizeCustomExams(raw, 30, C);
  assert.equal(list.length, 1);
  assert.deepEqual(list[0].counts, { single: 50, double: 5, triple: 5 });
  assert.deepEqual(list[0].intervals, ['m3']);
  assert.equal(list[0].reveal, 'after'); assert.equal(list[0].tolerance, 20);
  assert.equal(M.normalizeCustomExams(Array.from({ length: 40 }, (_, i) => ({ id: `e${i}` })), 30, C).length, 30);
  // Oturum ayarı ve adı ExamSession'da, geçmiş kaydına ad eklenir
  const sess = new M.ExamSession(M.generateSession(cfg, M.mulberry32(1)), { seed: 1, cfg, name: ex.name, custom: ex });
  assert.equal(sess.cfg, cfg); assert.equal(sess.name, ex.name);
  sess.finishQuestion('done'); sess.abort();
  const entry = M.makeHistoryEntry(sess, M.computeDiagnostics(sess.attempted, cfg), cfg);
  assert.equal(entry.name, ex.name);
  assert.equal(entry.settings.tol, 10);
  assert.deepEqual(M.normalizeHistory([{ score: 50, at: 1 }]).length, 1, 'eski (adsız) kayıtlar bozulmaz');
});

test('Alıştırma: "7 tane iki ses", "durdurana kadar şu aralık ve akorlar", "yalnız çevrimler"; parça ekleme', () => {
  const C = M.CONFIG, before = JSON.stringify(C);
  const d = M.defaultDrill(C);
  assert.deepEqual(M.validateDrill(d, C), []);
  // Rastgele 7 tane iki ses (aralık)
  const seven = M.generateDrillChunk({ ...d, kinds: ['double'], count: 7 }, 7, C, M.mulberry32(4));
  assert.equal(seven.length, 7);
  assert.ok(seven.every((q) => q.kind === 'double'));
  // Durdurana kadar yalnız şu aralık ve akorlar: parça parça üretilir, hep seçilenlerden
  const pick = { ...d, kinds: ['double', 'triple'], intervals: ['M3', 'P5'], chords: ['minor', 'diminished'], count: 0 };
  const cfg = M.drillToConfig(pick, C, M.drillCounts(pick, 10, M.mulberry32(1)));
  assert.equal(cfg.EXAM.LIVE_FEEDBACK, true); assert.equal(cfg.EXAM.ALLOW_REPLAY, true); assert.equal(cfg.EXAM.QUESTION_TIME_LIMIT_S, 0);
  assert.equal(cfg.TOLERANCE_CENTS, C.TOLERANCE_CENTS, 'tolerans genel ayardan');
  const sess = new M.ExamSession(M.generateDrillChunk(pick, 10, C, M.mulberry32(2)), { cfg, drill: pick });
  for (let k = 0; k < 3; k++) sess.appendQuestions(M.generateDrillChunk(pick, 10, C, M.mulberry32(10 + k)));
  assert.equal(sess.questions.length, 40);
  assert.equal(sess.results.length, 40);
  assert.deepEqual(sess.questions.map((q) => q.index), Array.from({ length: 40 }, (_, i) => i), 'sıra numaraları sürer');
  for (const q of sess.questions) {
    if (q.kind === 'double') assert.ok(['M3', 'P5'].includes(q.type.id));
    else assert.ok(['minor', 'diminished'].includes(q.type.id));
  }
  assert.ok(new Set(sess.questions.map((q) => q.kind)).size === 2, 'iki tip karışık');
  // Yalnız çevrim akorları
  const inv = { ...d, kinds: ['triple'], chords: ['major', 'minor'], inversions: ['first', 'second'] };
  const qs = M.generateDrillChunk(inv, 30, C, M.mulberry32(9));
  assert.ok(qs.every((q) => q.kind === 'triple' && q.inversion > 0 && /çevrim/.test(q.title)));
  // Cevabın gösterilmesi → nota adları seçeneği
  assert.equal(M.drillToConfig({ ...d, reveal: 'question' }, C).EXAM.REVEAL_NOTE_NAMES, 'end');
  assert.equal(M.drillToConfig({ ...d, reveal: 'end' }, C).EXAM.REVEAL_NOTE_NAMES, 'session');
  assert.equal(M.drillToConfig({ ...d, reveal: 'never' }, C).EXAM.REVEAL_NOTE_NAMES, 'never');
  // Doğrulama ve ayıklama
  assert.match(M.validateDrill({ ...d, kinds: [] }, C).join(), /soru tipi/);
  assert.match(M.validateDrill({ ...d, kinds: ['double'], intervals: [] }, C).join(), /aralık/);
  assert.match(M.validateDrill({ ...d, kinds: ['triple'], inversions: [] }, C).join(), /akor durumu/);
  assert.deepEqual(M.normalizeDrill({ kinds: ['double', 'x'], count: 999, reveal: 'z' }, C).count, 50);
  assert.deepEqual(M.normalizeDrill({ kinds: ['double', 'x'] }, C).kinds, ['double']);
  // Geçmiş: "Alıştırma" kaydı
  sess.finishQuestion('done'); sess.abort();
  const entry = M.makeHistoryEntry(sess, M.computeDiagnostics(sess.attempted, cfg), cfg);
  assert.equal(entry.mode, 'drill');
  assert.equal(JSON.stringify(C), before, 'genel CONFIG değişmemeli');
});

test('Kısayollar: tuş adı (Türkçe Q/F), engellenen yerler, düğmede Enter/Boşluk, çakışma', () => {
  const map = M.CONFIG.SHORTCUTS;
  const ev = (key, extra = {}) => ({ key, tag: 'BODY', ...extra });
  const hit = (e, ctx) => M.matchShortcut(e, map, ctx);
  // Tuş adları: karakterle eşleşir; harfler Türkçe büyük harfe çevrilir
  assert.equal(M.keyName({ key: 'r' }), 'R');
  assert.equal(M.keyName({ key: 'R' }), 'R');
  assert.equal(M.keyName({ key: 'i' }), 'İ');
  assert.equal(M.keyName({ key: 'ı' }), 'I');
  assert.equal(M.keyName({ key: ' ' }), 'Space');
  assert.equal(M.keyName({ key: 'Shift' }), '');
  assert.equal(M.keyLabel('Space'), 'Boşluk');
  // Varsayılanlar
  assert.equal(hit(ev('Enter')), 'start');
  assert.equal(hit(ev(' ')), 'pause');
  assert.equal(hit(ev('r')), 'replay');
  assert.equal(hit(ev('n')), 'skip');
  assert.equal(hit(ev('b')), 'end');
  assert.equal(hit(ev('s')), 'playNext');
  assert.equal(hit(ev('v')), 'view');
  assert.equal(hit(ev('p')), 'staff');
  assert.equal(hit(ev('o')), 'octave');
  assert.equal(hit(ev('m')), 'menu');
  for (let i = 1; i <= 6; i++) assert.equal(hit(ev(String(i))), `section${i}`);
  assert.equal(hit(ev('?', { shiftKey: true })), 'help', '? Türkçe Q ve F klavyede Shift ile gelir');
  // Türkçe F klavye: R tuşunun yeri farklı ama karakteri "r" → çalışır; "ğ" gibi atanmamış harf → yok
  assert.equal(hit(ev('ğ')), null);
  // Engeller: değiştirici tuşlar, yazı kutuları, ad düzenleme, tuş atama
  assert.equal(hit(ev('r', { ctrlKey: true })), null);
  assert.equal(hit(ev('r', { metaKey: true })), null);
  assert.equal(hit(ev('r', { tag: 'INPUT', type: 'text' })), null);
  assert.equal(hit(ev('r', { tag: 'TEXTAREA' })), null);
  assert.equal(hit(ev('r', { tag: 'SELECT' })), null);
  assert.equal(hit(ev('r', { tag: 'DIV', editable: true })), null);
  assert.equal(hit(ev('r', { tag: 'INPUT', type: 'range' })), null, 'kaydırıcıda da yazı/ok tuşları onundur');
  assert.equal(hit(ev('r'), { editingNames: true }), null);
  assert.equal(hit(ev('r'), { capturing: true }), null);
  // Odak düğmedeyken Enter/Boşluk düğmenin kendisi (çift işlem yok); harf kısayolları çalışır
  assert.equal(hit(ev('Enter', { tag: 'BUTTON' })), null);
  assert.equal(hit(ev(' ', { tag: 'BUTTON' })), null);
  assert.equal(hit(ev(' ', { tag: 'DIV', role: 'button' })), null);
  assert.equal(hit(ev(' ', { tag: 'INPUT', type: 'checkbox' })), null);
  assert.equal(hit(ev('r', { tag: 'BUTTON' })), 'replay');
  // Çakışma ve kaldırma
  assert.deepEqual(M.shortcutConflicts(map), {});
  assert.deepEqual(M.shortcutConflicts({ ...map, replay: 'N' }), { N: ['replay', 'skip'] });
  assert.equal(M.matchShortcut(ev('r'), { ...map, replay: '' }), null, 'kaldırılan kısayol çalışmaz');
  assert.equal(M.matchShortcut(ev('t'), { ...map, replay: 'T' }), 'replay');
  // Doğrulama
  assert.deepEqual(M.validateConfig(M.DEFAULT_CONFIG), []);
  assert.match(M.validateConfig(M.deepMerge(M.DEFAULT_CONFIG, { SHORTCUTS: { replay: 5 } })).join(), /SHORTCUTS\.replay/);
  assert.deepEqual(M.validateConfig(M.deepMerge(M.DEFAULT_CONFIG, { SHORTCUTS: { replay: '' } })), []);
});

test('pickVoicing: register ve çift değiştirici kuralı, en az değiştiricili yazım', () => {
  const cfg = M.CONFIG, rng = M.mulberry32(7);
  for (const t of M.CHORD_TYPES) {
    for (let k = 0; k < 200; k++) {
      const v = M.pickVoicing(t, cfg, rng);
      assert.ok(v, `${t.id} için aday yok`);
      assert.ok(v.notes[0].midi >= 48 && v.notes.at(-1).midi <= 72, `${t.id} register dışı`);
      assert.ok(v.notes.every((n) => Math.abs(n.acc) <= 1), `${t.id} çift değiştirici: ${v.notes.map((n) => n.name)}`);
    }
  }
  // D♭ majör C♯ majörden (3 diyez) az değiştiricili → hep D♭
  const seen = new Set();
  for (let s = 0; s < 400; s++) {
    const v = M.pickVoicing(M.TYPE_BY_ID.major, cfg, M.mulberry32(s));
    if (v.notes[0].midi % 12 === 1) seen.add(v.notes[0].name);
  }
  assert.deepEqual([...seen], ['D♭']);
});

test('Oturum üreticisi: 5/5/5, gruplu sıra, register, tekrarsızlık, tohum belirlenimi', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const qs = M.generateSession(M.CONFIG, M.mulberry32(seed));
    assert.equal(qs.length, 15);
    assert.deepEqual(qs.map((q) => q.kind), [...Array(5).fill('single'), ...Array(5).fill('double'), ...Array(5).fill('triple')]);
    assert.equal(new Set(qs.map((q) => q.key)).size, 15, 'aynı soru tekrar etmemeli');
    for (const q of qs) {
      assert.ok(q.notes.every((n) => n.midi >= 48 && n.midi <= 72), 'register');
      assert.equal(q.notes.length, q.kind === 'single' ? 1 : q.kind === 'double' ? 2 : 3);
    }
    const doubles = qs.filter((q) => q.kind === 'double').map((q) => q.type.id);
    assert.equal(new Set(doubles).size, 5, 'havuz 12 aralık → 5 soruda tekrar yok');
  }
  const a = JSON.stringify(M.generateSession(M.CONFIG, M.mulberry32(99)).map((q) => q.key));
  const b = JSON.stringify(M.generateSession(M.CONFIG, M.mulberry32(99)).map((q) => q.key));
  assert.equal(a, b, 'aynı tohum aynı soruları üretmeli');
});

test("CHORD_RULES: 5'li sette en fazla 1 artmış/eksilmiş, en az 1 majör + 1 minör, olasılık ≈ %50", () => {
  let setsWithAltered = 0;
  const N = 4000;
  for (let seed = 1; seed <= N; seed++) {
    const types = M.planTriads(5, M.CONFIG.CHORD_RULES, M.mulberry32(seed)).map((t) => t.id);
    const alt = types.filter((id) => id === 'augmented' || id === 'diminished').length;
    assert.ok(alt <= 1, `sette ${alt} artmış/eksilmiş`);
    assert.ok(types.includes('major') && types.includes('minor'), `majör+minör yok: ${types}`);
    if (alt) setsWithAltered++;
  }
  const rate = setsWithAltered / N;
  assert.ok(rate > 0.46 && rate < 0.54, `oran ${rate}`);
  // 10 üç ses sorusu → iki set, her biri ayrı kurala tabi
  for (let seed = 1; seed <= 500; seed++) {
    const ids = M.planTriads(10, M.CONFIG.CHORD_RULES, M.mulberry32(seed)).map((t) => t.id);
    for (const set of [ids.slice(0, 5), ids.slice(5)]) {
      assert.ok(set.filter((id) => id === 'augmented' || id === 'diminished').length <= 1);
    }
  }
  // ALTERED_CHANCE = 1 → her sette tam 1
  const always = { ...M.CONFIG.CHORD_RULES, ALTERED_CHANCE: 1 };
  for (let seed = 1; seed <= 200; seed++) {
    const ids = M.planTriads(5, always, M.mulberry32(seed)).map((t) => t.id);
    assert.equal(ids.filter((id) => id === 'augmented' || id === 'diminished').length, 1);
  }
});

test('compareToTarget: oktav modları ve çapa', () => {
  const C4 = 261.6256, C3 = C4 / 2;
  assert.ok(Math.abs(M.compareToTarget(C3, C4, 'free').cents) < 1e-6);
  assert.equal(M.compareToTarget(C3, C4, 'free').octave, -1);
  assert.ok(Math.abs(M.compareToTarget(C3, C4, 'off').cents + 1200) < 1e-6);
  // sabit oktav: ilk ses (çapa yok) serbest katlanır, çapa k = −1 ise üst sesin bir oktav altı beklenir
  assert.ok(Math.abs(M.compareToTarget(C3, C4, 'anchored', null).cents) < 1e-6);
  assert.ok(Math.abs(M.compareToTarget(C4, C4 * 2, 'anchored', -1).cents) < 1e-6, 'C4–C5 oktavında C3 → C4 doğru');
  assert.ok(Math.abs(M.compareToTarget(C3, C4 * 2, 'anchored', -1).cents + 1200) < 1e-6, 'aynı sesi tekrar etmek kabul edilmez');
  const ex = new M.Exercise([{ midi: 60 }, { midi: 72 }]);
  assert.equal(ex.foldable, false);
  assert.equal(M.octaveModeFor(ex, true, { OCTAVE_MODE: 'free' }), 'anchored');
  assert.equal(M.octaveModeFor(ex, false, { OCTAVE_MODE: 'anchored' }), 'off');
});

test('SustainTracker: 250 ms kesintisiz, bant dışında sıfırlanır, 60 ms algılama kopması toleransı', () => {
  const cfg = { TOLERANCE_CENTS: 20, SUSTAIN_TIME_MS: 250, SUSTAIN_DROPOUT_GRACE_MS: 60 };
  const t = new M.SustainTracker(cfg);
  let frames = 0, passed = false;
  while (!passed && frames < 100) { passed = t.update(1000 / 60, true, 12); frames++; }
  assert.equal(frames, 16, `16 kare (ilk kare yalnızca kurar) bekleniyordu, ${frames}`);
  t.reset();
  for (let i = 0; i < 10; i++) t.update(16.67, true, 5);
  t.update(16.67, true, 25);                                   // bant dışı → sıfır
  assert.equal(t.ms, 0);
  for (let i = 0; i < 10; i++) t.update(16.67, true, 5);
  const before = t.ms;
  for (let i = 0; i < 3; i++) t.update(16.67, false, 0);      // 50 ms kopma → dondur
  assert.equal(t.ms, before);
  t.update(16.67, false, 0);                                   // 66,7 ms → sıfırla
  assert.equal(t.ms, 0);
  cfg.SUSTAIN_TIME_MS = 500;                                   // canlı yapılandırma
  t.reset();
  frames = 0; passed = false;
  while (!passed && frames < 100) { passed = t.update(1000 / 60, true, 0); frames++; }
  assert.equal(frames, 31);
});

test('Durum makinesi: yasak geçişler reddedilir', () => {
  const log = [];
  const fsm = M.createMachine(M.ALLOWED, 'IDLE', (n, p) => log.push(`${p}>${n}`));
  assert.equal(fsm.go('LISTENING'), false);
  assert.equal(fsm.go('PLAYING'), true);
  assert.equal(fsm.go('VERIFIED'), false);
  assert.equal(fsm.go('LISTENING'), true);
  assert.equal(fsm.go('COMPLETE'), true);
  assert.equal(fsm.go('SUMMARY'), true);
  assert.equal(fsm.go('VERIFIED'), false);
  assert.deepEqual(log, ['IDLE>PLAYING', 'PLAYING>LISTENING', 'LISTENING>COMPLETE', 'COMPLETE>SUMMARY']);
});

test('Kilitli ilerleme: doğrulanmamış nota atlanamaz', () => {
  const ex = new M.Exercise([{ midi: 60 }, { midi: 64 }, { midi: 67 }]);
  assert.throws(() => ex.advance(), /Kilit/);
  ex.markVerified();
  assert.equal(ex.advance(), false);
  assert.equal(ex.index, 1);
});

// ── Sentetik sınav sonuçlarıyla teşhis ──
function fakeSession(spec) {
  const qs = M.generateSession(M.CONFIG, M.mulberry32(5));
  const s = new M.ExamSession(qs, { seed: 5, startedAt: 1_000_000 });
  qs.forEach((q, i) => {
    s.index = i;
    const r = s.result, sp = spec(q, i);
    r.replays = sp.replays ?? 0;
    r.noteResults.forEach((n, j) => {
      const ok = sp.verified ? sp.verified(j) : true;
      n.verified = ok;
      n.timeMs = ok ? sp.timeMs : 0;
      for (let k = 0; k < 40; k++) M.recordPitchFrame(n, sp.bias(j) + (k % 5) - 2);
    });
    s.finishQuestion(r.noteResults.every((n) => n.verified) ? 'done' : 'skipped');
  });
  s.finishedAt = 1_000_000 + 300_000;
  return s;
}

test('computeDiagnostics: puan, en zor tip, tiz eğilimi, ses konumu', () => {
  const s = fakeSession((q) => q.kind === 'single' ? { timeMs: 1200, bias: () => 4 }
    : q.kind === 'double' ? { timeMs: 2500, bias: () => 8, replays: 1 }
    : { timeMs: 6000, bias: (j) => (j === 1 ? 22 : 9), replays: 2, verified: (j) => j < 2 });
  const d = M.computeDiagnostics(s.attempted, M.CONFIG);
  // puan: 5 + 5 + 5 × (2/3) = 13,33 / 15 → %88,9
  assert.equal(d.score, 88.9);
  assert.equal(d.hardest, 'triple');
  assert.equal(d.overall.tendency, 'sharp');
  assert.ok(d.overall.biasCents > 5);
  assert.equal(d.byType.single.accuracy, 1);
  assert.ok(Math.abs(d.byType.triple.accuracy - 2 / 3) < 1e-9);
  assert.ok(d.byRole["3'lü"].biasCents > 15, 'üçlüler daha tiz');
  assert.equal(d.totals.full, 10);
  assert.equal(d.totals.partial, 5);
  assert.ok(d.messages.some((m) => m.includes('Üç ses')), d.messages.join('\n'));
  assert.ok(d.messages.some((m) => m.startsWith('Genel eğilim tiz')));
  assert.ok(d.messages.some((m) => m.startsWith(`"3'lü" konumundaki sesler genel ortalamadan ayrışıyor`)), d.messages.join('\n'));
  const e = M.makeHistoryEntry(s, d, M.CONFIG);
  assert.equal(e.score, 88.9);
  assert.equal(e.total, 15);
  assert.equal(e.settings.tol, 20);
  assert.deepEqual(M.normalizeHistory([e, { junk: 1 }, null]), [e]);
});

test('computeDiagnostics: pes ve dengeli eğilim, kısmi puan kapalı, tekrar cezası', () => {
  const flat = fakeSession(() => ({ timeMs: 2000, bias: () => -11 }));
  assert.equal(M.computeDiagnostics(flat.attempted).overall.tendency, 'flat');
  const bal = fakeSession(() => ({ timeMs: 2000, bias: () => 1 }));
  assert.equal(M.computeDiagnostics(bal.attempted).overall.tendency, 'balanced');
  const part = fakeSession((q) => ({ timeMs: 2000, bias: () => 0, verified: (j) => j === 0, replays: 1 }));
  const cfg = M.deepMerge(M.CONFIG, { SCORING: { PARTIAL_CREDIT: false, REPLAY_PENALTY: 0.1 } });
  const d = M.computeDiagnostics(part.attempted, cfg);
  // yalnızca tek ses soruları tam (1 − 0,1) → 5 × 0,9 / 15 = %30
  assert.equal(d.score, 30);
});

test('Yapılandırma: doğrulama, ayıklama, fark/birleştirme', () => {
  assert.deepEqual(M.validateConfig(M.CONFIG), []);
  const bad1 = M.deepMerge(M.CONFIG, { TOLERANCE_CENTS: 40, WARNING_CENTS: 30 });
  assert.ok(M.validateConfig(bad1).some((e) => e.includes('WARNING_CENTS')));
  const narrow = M.deepMerge(M.CONFIG, { REGISTER: { minMidi: 60, maxMidi: 66 } });
  assert.ok(M.validateConfig(narrow).some((e) => e.includes('çok dar')), M.validateConfig(narrow).join());
  const pool = M.deepMerge(M.CONFIG, { INTERVAL_RULES: { POOL: ['M3', 'X9'] } });
  assert.ok(M.validateConfig(pool).some((e) => e.includes('X9')));
  const { clean, warnings } = M.sanitizeOverrides({ TOLERANCE_CENTS: '15', FOO: 1, PITCH: { MIN_CLARITY: 0.7, BAR: 2 }, INTERVAL_RULES: { WEIGHTS: { A4: 0.5 } }, PRESETS: {} });
  assert.deepEqual(clean, { PITCH: { MIN_CLARITY: 0.7 }, INTERVAL_RULES: { WEIGHTS: { A4: 0.5 } } });
  assert.equal(warnings.length, 4, warnings.join(' | '));
  const merged = M.deepMerge(M.DEFAULT_CONFIG, { EXAM: { LIVE_FEEDBACK: false }, QUESTION_COUNTS: { triple: 10 } });
  assert.deepEqual(M.diffConfig(M.DEFAULT_CONFIG, merged), { QUESTION_COUNTS: { triple: 10 }, EXAM: { LIVE_FEEDBACK: false } });
  assert.equal(merged.QUESTION_COUNTS.single, 5);
  assert.ok(Object.isFrozen(M.DEFAULT_CONFIG.PITCH));
  // ön ayarlar geçerli olmalı
  for (const [key, p] of Object.entries(M.CONFIG.PRESETS)) {
    assert.deepEqual(M.validateConfig(M.deepMerge(M.DEFAULT_CONFIG, p.values)), [], `ön ayar ${key}`);
  }
});

test('Piyano örnek haritası: C3–C5 için Salamander dosya adları', () => {
  const map = M.pianoSampleMap({ minMidi: 48, maxMidi: 72 }, 3, '{name}.mp3');
  assert.deepEqual(map, {
    A2: 'A2.mp3', C3: 'C3.mp3', 'D#3': 'Ds3.mp3', 'F#3': 'Fs3.mp3', A3: 'A3.mp3', C4: 'C4.mp3',
    'D#4': 'Ds4.mp3', 'F#4': 'Fs4.mp3', A4: 'A4.mp3', C5: 'C5.mp3', 'D#5': 'Ds5.mp3',
  });
});

test('Biçim: işaretli sayı ve nota adı', () => {
  assert.equal(M.fmtSigned(9.24, 1), '+9,2');
  assert.equal(M.fmtSigned(-11, 0), '−11');
  assert.equal(M.fmtSigned(0.02, 1), '0,0');
  assert.equal(M.midiName(48), 'C3');
  assert.equal(M.nearestNoteName(440), 'A4');
});

test("index.html: sürüm etiketi tek ve tutarlı, her modül import map'te (npm run stamp)", () => {
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const tags = new Set([...html.matchAll(/\?v=([\w.-]+)/g)].map((m) => m[1]));
  assert.equal(tags.size, 1, `tek etiket olmalı: ${[...tags].join(', ')}`);
  const [tag] = tags;
  const map = JSON.parse(html.match(/<script type="importmap">\n([\s\S]*?)\n<\/script>/)[1]).imports;
  const mods = fs.readdirSync(new URL('../js/', import.meta.url)).filter((f) => f.endsWith('.js')).sort();
  assert.deepEqual(Object.keys(map).sort(), mods.map((f) => `./js/${f}`), "js/ klasöründeki her modül import map'te olmalı");
  for (const [k, v] of Object.entries(map)) assert.equal(v, `${k}?v=${tag}`);
  // Giriş betiğinin adresi import map'teki adresle birebir aynı olmalı (yoksa app.js iki kez yüklenir)
  assert.ok(html.includes(`<script type="module" src="./js/app.js?v=${tag}"></script>`));
  assert.ok(html.includes(`<link rel="stylesheet" href="./css/style.css?v=${tag}">`));
  assert.ok(!/<style>/.test(html) && !/<script type="module">/.test(html), 'index.html yalnızca iskelet ve bağlantılar');
});

// ── İki site ve yayın ayarları ──
test('İki site: Node\'da (ve kullanıcı sitesinde) APP_MODE kullanici; hafıza anahtarları değişmez', () => {
  assert.equal(C.APP_MODE, 'kullanici');
  assert.equal(C.IS_DEV, false);
  assert.equal(C.storageKey('solfejlab.history.v1'), 'solfejlab.history.v1');
  assert.equal(C.PUBLISHED_CONFIG_FILE, 'ayarlar.json');
});

test('pickOverrides: yalnız izinli yollar (alt yollar dahil) kalır, gerisi atılır', () => {
  const over = { TOLERANCE_CENTS: 5, UI: { VIEW_MODE: 'graph', COACH_INTERVAL_MS: 2000 }, SHORTCUTS: { replay: 'T' }, AUDIO: { INSTRUMENT: 'synth' } };
  const { kept, dropped } = M.pickOverrides(over, ['UI.VIEW_MODE', 'SHORTCUTS', 'AUDIO.INSTRUMENT']);
  assert.deepEqual(kept, { UI: { VIEW_MODE: 'graph' }, SHORTCUTS: { replay: 'T' }, AUDIO: { INSTRUMENT: 'synth' } });
  assert.deepEqual(dropped.sort(), ['TOLERANCE_CENTS', 'UI.COACH_INTERVAL_MS']);
  assert.deepEqual(M.pickOverrides(null, ['UI']).kept, {});
});

test('resolvePublished (ayarlar.json): geçerli değer kalır; geçersizse hiçbiri uygulanmaz', () => {
  assert.deepEqual(M.resolvePublished({}).clean, {});
  const ok = M.resolvePublished({ TOLERANCE_CENTS: 15, BILINMEYEN: 1 });
  assert.deepEqual(ok.clean, { TOLERANCE_CENTS: 15 });
  assert.equal(ok.errors.length, 0);
  assert.match(ok.warnings.join(), /BILINMEYEN/);
  const bad = M.resolvePublished({ TOLERANCE_CENTS: 500, SUSTAIN_TIME_MS: 300 });
  assert.deepEqual(bad.clean, {});
  assert.match(bad.errors.join(), /TOLERANCE_CENTS/);
  assert.ok(M.resolvePublished([1, 2]).errors.length);
  assert.ok(M.resolvePublished('x').errors.length);
});

test('Kökteki ayarlar.json geçerli bir JSON nesnesi ve validateConfig\'ten geçiyor', () => {
  const raw = JSON.parse(fs.readFileSync(new URL('../ayarlar.json', import.meta.url), 'utf8'));
  const r = M.resolvePublished(raw);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.warnings, [], 'ayarlar.json içinde bilinmeyen ya da yanlış türde ayar olmamalı');
});

test('gelistirici/index.html kökteki index.html\'den üretilmiş ve güncel (npm run build)', async () => {
  const { makeDevPage } = await import('../scripts/build-dev.mjs');
  const root = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const dev = fs.readFileSync(new URL('../gelistirici/index.html', import.meta.url), 'utf8');
  assert.equal(dev, makeDevPage(root), 'gelistirici/index.html eski: npm run build (ya da npm run stamp) çalıştırın');
  assert.match(dev, /<meta name="robots" content="noindex">/);
  assert.match(dev, /window\.SOLFEJ_APP_MODE = 'gelistirici'/);
  assert.ok(!/["']\.\/(js|css)\//.test(dev), 'geliştirici sayfasında bütün yollar ../js, ../css olmalı');
  assert.ok(!/(href|src)="[^"]*gelistirici/.test(root), 'kullanıcı sitesinde geliştirici sitesine bağlantı olmamalı');
  assert.ok(!/noindex/.test(root));
});

// ── Yeni tema ──
test('Yeni tema: isYeniTema ve UI.THEME doğrulaması', () => {
  assert.equal(M.CONFIG.UI.THEME, 'klasik', 'varsayılan klasik (kullanıcı sitesi değişmez)');
  assert.equal(M.isYeniTema(), false);
  assert.equal(M.isYeniTema({ UI: { THEME: 'yeni' } }), true);
  const bad = M.deepMerge(M.DEFAULT_CONFIG, { UI: { THEME: 'mor' } });
  assert.match(M.validateConfig(bad).join(), /UI\.THEME/);
});

test('Önceki testlerim satırı ve "En iyin" (alıştırmalar sayılmaz)', () => {
  const at = (d) => new Date(d).getTime();
  const list = [
    { at: at('2026-12-03T10:00'), mode: 'exam', score: 92 },
    { at: at('2026-12-06T10:00'), mode: 'exam', score: 78 },
    { at: at('2026-12-05T10:00'), mode: 'drill', score: 100, answered: 7 },
    { at: at('2026-12-04T10:00'), score: 88.5, name: 'Triton' },
  ];
  assert.equal(M.historyLine(list[1]), '6 Aralık 2026 · Sınav · 78/100');
  assert.equal(M.historyLine(list[2]), '5 Aralık 2026 · Alıştırma · 7 soru · 100/100');
  assert.equal(M.historyLine(list[3]), '4 Aralık 2026 · Triton · 88,5/100');
  assert.deepEqual(M.bestExam(list), { score: 92, at: list[0].at, text: 'En iyin: 92 · 3 Aralık' });
  assert.equal(M.bestExam([list[2]]), null);
  assert.equal(M.bestExam([]), null);
});

test('Yeni tema · tek ses torbası: 1000 tohumda 12 nota bitmeden tekrar yok, ardışık aynı nota adı yok', () => {
  const yeni = M.deepMerge(M.DEFAULT_CONFIG, { UI: { THEME: 'yeni' } });
  const dr = M.normalizeDrill({ kinds: ['single'], count: 0 }, yeni);
  for (let seed = 1; seed <= 1000; seed++) {
    const rng = M.mulberry32(seed), bag = {};
    // "durdurana kadar": iki parça, torba parçalar arasında sürer
    const qs = [...M.generateDrillChunk(dr, 20, yeni, rng, { bag }), ...M.generateDrillChunk(dr, 16, yeni, rng, { bag })];
    const pcs = qs.map((q) => q.notes[0].midi % 12);
    assert.equal(pcs.length, 36);
    for (let i = 1; i < pcs.length; i++) assert.notEqual(pcs[i], pcs[i - 1], `tohum ${seed}: ardışık aynı nota (${i})`);
    for (let b = 0; b < 3; b++) assert.equal(new Set(pcs.slice(b * 12, b * 12 + 12)).size, 12, `tohum ${seed}: torba ${b + 1} tekrarsız`);
    for (const q of qs) assert.ok(q.notes[0].midi >= yeni.REGISTER.minMidi && q.notes[0].midi <= yeni.REGISTER.maxMidi);
    // Standart sınav: 5 tek ses hepsi farklı nota adı
    const ex = M.generateSession(yeni, M.mulberry32(seed)).filter((q) => q.kind === 'single').map((q) => q.notes[0].midi % 12);
    assert.equal(new Set(ex).size, ex.length, `tohum ${seed}: sınavda tek sesler farklı`);
  }
});

test('Klasik tema: soru üreticisi değişmedi (aynı tohum → aynı sorular, torba yok)', () => {
  const a = M.generateSession(M.DEFAULT_CONFIG, M.mulberry32(4242)).map((q) => q.title);
  const b = M.generateSession(M.DEFAULT_CONFIG, M.mulberry32(4242), { bag: {} }).map((q) => q.title);
  assert.deepEqual(a, b);
  assert.equal(a.length, 15);
});

test('nextFromBag: torba yenilenince ilk nota son notayla aynı olmaz', () => {
  for (let seed = 1; seed <= 500; seed++) {
    const rng = M.mulberry32(seed), st = {};
    let prev = null;
    for (let i = 0; i < 60; i++) { const pc = M.nextFromBag(st, rng); assert.notEqual(pc, prev); prev = pc; }
  }
});

test('Zorlanılan konular: ekleme, 3 başarıdan sonra çıkarma, ölçütler', () => {
  const cfg = M.DEFAULT_CONFIG;
  const note = (t = 1500, bias = 3) => ({ verified: true, timeMs: t, near: { n: 10, sum: bias * 10 } });
  const r = (kind, typeId, midi, status, extra = {}) => ({ kind, typeId, inversion: extra.inv || 0, notes: [{ midi }], status, noteResults: extra.notes || [note()] });
  // Zorlanma: geçilen, kısmi, yavaş, büyük sapma
  let st = M.updateWeak(null, [
    r('single', 'single', 66, 'skipped'),                                   // Fa♯ geçildi
    r('double', 'd5', 60, 'partial'),                                       // triton kısmi
    r('triple', 'diminished', 60, 'done', { inv: 1, notes: [note(9000)] }), // eksilmiş 1. çevrim yavaş
    r('single', 'single', 62, 'done', { notes: [note(1500, 30)] }),        // Re büyük sapma
    r('single', 'single', 64, 'done'),                                      // Mi sorunsuz → eklenmez
    r('single', 'single', 65, 'pending'),                                   // cevaplanmadı → yok sayılır
  ], cfg, 1000);
  assert.deepEqual(Object.keys(st.items).sort(), ['akor:diminished:1', 'aralik:d5', 'ses:2', 'ses:6']);
  assert.deepEqual(M.weakItems(st).map((i) => i.label).sort(), ["Eksilmiş akor · 1. çevrim (6)", 'Fa♯ sesi', 'Re sesi', M.TYPE_BY_ID.d5.label].sort());
  // Fa♯: iki kez başarı → kalır; üçüncü başarı → çıkar; arada zorlanma seriyi sıfırlar
  const ok = r('single', 'single', 54, 'done');                             // Fa♯3 (aynı nota adı, başka oktav)
  st = M.updateWeak(st, [ok, ok], cfg, 2000);
  assert.equal(st.items['ses:6'].streak, 2);
  st = M.updateWeak(st, [r('single', 'single', 66, 'timeout')], cfg, 3000);
  assert.equal(st.items['ses:6'].streak, 0);
  assert.equal(st.items['ses:6'].misses, 2);
  st = M.updateWeak(st, [ok, ok, ok], cfg, 4000);
  assert.equal(st.items['ses:6'], undefined, '3 başarı → listeden çıkar');
  // Bozuk kayıt ayıklanır
  assert.deepEqual(M.normalizeWeak({ items: { 'kötü': {}, 'ses:3': { streak: 1, misses: 2, at: 5 } } }).items, { 'ses:3': { streak: 1, misses: 2, at: 5 } });
});

test('Zorlanılan konular: ağırlıklı seçim ve alıştırmaya katma (sınav etkilenmez)', () => {
  const items = [{ key: 'a', misses: 9 }, { key: 'b', misses: 1 }];
  const rng = M.mulberry32(7);
  let a = 0;
  for (let i = 0; i < 2000; i++) if (M.pickWeighted(items, rng).key === 'a') a++;
  assert.ok(a > 1650 && a < 1950, `ağırlık 9:1 → ~%90 (${a})`);
  assert.equal(M.pickWeighted(items, rng, 'a').key, 'b', 'hemen önceki öğe tekrar seçilmez');
  const yeni = M.deepMerge(M.DEFAULT_CONFIG, { UI: { THEME: 'yeni' } });
  const store = { v: 1, items: { 'aralik:d5': { streak: 0, misses: 3, at: 1 }, 'akor:diminished:1': { streak: 0, misses: 1, at: 1 } } };
  const dr = M.normalizeDrill({ kinds: ['double'], intervals: ['M3', 'P5'], count: 0 }, yeni);
  let weak = 0, total = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const qs = M.generateDrillChunk(dr, 10, yeni, M.mulberry32(seed), { bag: {}, weak: store });
    total += qs.length;
    weak += qs.filter((q) => q.type.id === 'd5').length;
    assert.ok(qs.every((q) => q.kind === 'double'), 'yalnız seçili soru tipleri (akor eklenmez)');
  }
  assert.ok(weak / total > 0.3 && weak / total < 0.5, `triton ~%40 (${(weak / total).toFixed(2)})`);
  // Klasik temada karışım yok; "Bunları çalış" yalnız zorlanılan öğelerden
  const plain = M.generateDrillChunk(dr, 10, M.DEFAULT_CONFIG, M.mulberry32(3), { weak: store });
  assert.ok(plain.every((q) => q.type.id !== 'd5'));
  const focus = M.generateDrillChunk({ ...M.normalizeDrill({ kinds: ['double', 'triple'], count: 10 }, yeni), weakKeys: ['aralik:d5', 'akor:diminished:1'] }, 10, yeni, M.mulberry32(5));
  assert.equal(focus.length, 10);
  assert.ok(focus.every((q) => (q.type.id === 'd5') || (q.type.id === 'diminished' && q.inversion === 1)));
  for (let i = 1; i < focus.length; i++) assert.notEqual(focus[i].weakKey, focus[i - 1].weakKey, 'art arda aynı öğe yok');
});

// ── istek-4 A1: düzen ──
test('Düzen: kişisel kayıt ayıklanır, varsayılanın önüne geçer; kart sırası onarılır', () => {
  const L = M.DEFAULT_CONFIG.LAYOUT;
  assert.deepEqual(M.normalizeLayoutPrefs({ side: 'sol', panelWidth: 412.4, staffHeight: 9999, fontScale: 'dev', density: 'ferah', x: 1 }),
    { v: 1, side: 'sol', panelWidth: 412, staffHeight: 520, density: 'ferah' }, 'bilinmeyen ve geçersiz alanlar atılır, porte sınırda');
  assert.deepEqual(M.normalizeLayoutPrefs('bozuk'), { v: 1 });
  const e = M.effectiveLayout(L, { panelWidth: 420, fontScale: 'buyuk' });
  assert.equal(e.panelWidth, 420, 'kişinin değeri geçerli');
  assert.equal(e.side, L.PANEL_SIDE, 'değiştirmediği alan varsayılandan (ayarlar.json)');
  assert.equal(e.fontScale, 'buyuk');
  assert.deepEqual(M.effectiveLayout({ ...L, ORDER: { workspace: ['tuner', 'tuner', 'yok'] } }).order.workspace, ['tuner', 'notes'], 'yinelenen/bilinmeyen atılır, eksik sona');
  assert.deepEqual(M.normalizeOrder(null, ['a', 'b']), ['a', 'b']);
});

test('Düzen: panel genişliği sınırları (en az 280, en fazla ekranın %50\'si, çalışma alanına en az 480)', () => {
  const L = M.DEFAULT_CONFIG.LAYOUT;
  assert.deepEqual(M.panelWidthBounds(1256, 1280, L), { min: 280, max: 640 }, 'geniş ekranda ekranın yarısı');
  assert.deepEqual(M.panelWidthBounds(1076, 1100, L), { min: 280, max: 550 }, '1100 px: yarısı (550)');
  assert.equal(M.panelWidthBounds(900, 1100, L).max, 400, 'dar bölüm: çalışma alanına 480 + aralık kalır');
  assert.equal(M.clampPanelWidth(100, 1256, 1280, L), 280);
  assert.equal(M.clampPanelWidth(5000, 1256, 1280, L), 640);
  assert.equal(M.clampPanelWidth(360.4, 1256, 1280, L), 360);
  assert.deepEqual(M.panelWidthBounds(500, 600, L), { min: 280, max: 280 }, 'yer yoksa en az değer');
});

test('Düzen: validateConfig LAYOUT sınırlarını denetler', () => {
  const v = (over) => M.validateConfig(M.deepMerge(M.DEFAULT_CONFIG, { LAYOUT: over }));
  assert.deepEqual(v({}), []);
  assert.ok(v({ PANEL_SIDE: 'orta' }).some((e) => /PANEL_SIDE/.test(e)));
  assert.ok(v({ PANEL_WIDTH: 250 }).some((e) => /PANEL_WIDTH/.test(e)), 'PANEL_MIN\'den küçük olamaz');
  assert.ok(v({ FONT_SCALE: 'dev' }).some((e) => /FONT_SCALE/.test(e)));
  assert.ok(v({ ORDER: { workspace: ['notes', 'x'] } }).some((e) => /ORDER\.workspace/.test(e)));
  assert.ok(v({ ORDER: { yok: [] } }).some((e) => /ORDER\.yok/.test(e)));
  // ayarlar.json'dan gelen sıra kabul edilir (dizi değerli sözlük ayıklamadan geçer)
  const r = M.resolvePublished({ LAYOUT: { ORDER: { workspace: ['tuner', 'notes'] }, PANEL_WIDTH: 420 } });
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.clean.LAYOUT.ORDER.workspace, ['tuner', 'notes']);
});

// ── istek-4 A2: açık / koyu mod kontrastı (WCAG AA ≥ 4,5:1) ──
/** css/tema-yeni.css'teki PALET-ACIK / PALET-KOYU bloklarından onaltılık renkler (koyu blok açığın üzerine) */
export function themePalettes() {
  const css = fs.readFileSync(new URL('../css/tema-yeni.css', import.meta.url), 'utf8');
  const block = (mark) => { const i = css.indexOf(mark); return css.slice(i, css.indexOf('\n}', i)); };
  const vars = (txt) => Object.fromEntries([...txt.matchAll(/--([\w-]+):\s*(#[0-9A-Fa-f]{6})\b/g)].map((m) => [m[1], m[2]]));
  const acik = vars(block('PALET-ACIK'));
  return { acik, koyu: { ...acik, ...vars(block('PALET-KOYU')) } };
}
const lum = (hex) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
export const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
export const CONTRAST_PAIRS = [
  ['ink', 'cream', 'metin / zemin'], ['ink', 'surface', 'metin / kart'], ['ink', 'beige', 'metin / ikincil yüzey'],
  ['muted-c', 'cream', 'soluk metin / zemin'], ['muted-c', 'surface', 'soluk metin / kart'], ['muted-c', 'beige', 'soluk metin / ikincil yüzey'],
  ['on-mustard', 'mustard', 'sarı üzerinde yazı'], ['cream', 'ink', 'birincil düğme'], ['on-tomato', 'tomato', 'turuncu-kırmızı üzerinde yazı'],
  ['cream', 'ok-fill', 'doğrulanan nota (yeşil dolgu)'], ['alert-fg', 'alert-bg', 'uyarı'], ['ink', 'notice-bg', 'bildirim'],
];
test('Yeni tema: açık ve koyu modda yazı/zemin kontrastı en az 4,5:1 (WCAG AA)', () => {
  const pal = themePalettes();
  for (const mode of ['acik', 'koyu']) {
    for (const [fg, bg, what] of CONTRAST_PAIRS) {
      const a = pal[mode][fg], b = pal[mode][bg];
      assert.ok(a && b, `${mode}: --${fg} / --${bg} paletde yok`);
      const r = contrast(a, b);
      assert.ok(r >= 4.5, `${mode} · ${what}: ${a} / ${b} = ${r.toFixed(2)}:1 (en az 4,5)`);
    }
  }
  assert.equal(pal.koyu.cream, '#1F1B16', 'koyu mod simsiyah değil (sıcak koyu kahve-gri)');
});

// ── istek-4 A4: mobil ses (yarı çift yönlü) ──
test('Mobil ses: çift yön seçimi, kulaklık tahmini, dinleme beklemesi, ayar denetimi', () => {
  assert.equal(P.resolveDuplex('otomatik', { touch: true }), 'yari', 'dokunmatikte yarı');
  assert.equal(P.resolveDuplex('otomatik', { touch: true, headphones: true }), 'tam', 'kulaklıkla tam');
  assert.equal(P.resolveDuplex('otomatik', { touch: false }), 'tam', 'bilgisayarda tam (bugünkü davranış)');
  assert.equal(P.resolveDuplex('yari', { touch: false }), 'yari');
  assert.equal(P.resolveDuplex('tam', { touch: true }), 'tam');
  assert.equal(P.looksLikeHeadphones(['Varsayılan', 'AirPods Pro']), true);
  assert.equal(P.looksLikeHeadphones(['Kablolu kulaklık']), true);
  assert.equal(P.looksLikeHeadphones(['Headset Microphone (USB)']), true);
  assert.equal(P.looksLikeHeadphones(['Speaker', 'Built-in Microphone', '']), false);
  assert.equal(P.looksLikeHeadphones([]), false, 'adlar boşsa (izin yok) tahmin yok');
  assert.equal(P.listenDelayAfterReopen(450, 200, 120), 250, 'açılma süresi beklemeden düşülür');
  assert.equal(P.listenDelayAfterReopen(450, 900, 120), 120, 'en az yerleşme beklemesi');
  assert.deepEqual(P.validateConfig(C.DEFAULT_CONFIG), []);
  const bad = structuredClone(C.DEFAULT_CONFIG);
  bad.AUDIO.DUPLEX = 'yarım'; bad.AUDIO.VOLUME = 5; bad.AUDIO.MOBILE_FIX = 'evet';
  const errs = P.validateConfig(bad).join(' · ');
  assert.match(errs, /AUDIO\.DUPLEX/); assert.match(errs, /AUDIO\.VOLUME/); assert.match(errs, /AUDIO\.MOBILE_FIX/);
  assert.equal(C.DEFAULT_CONFIG.AUDIO.MOBILE_FIX, false, 'kullanıcı sitesinde varsayılan kapalı');
});

// ── istek-4 A5: mobil algılama ──
test('Mobil algılama: otomatik eşik, mobil profil, tanılama penceresi', () => {
  const G = C.DEFAULT_CONFIG.PITCH.AUTO_GATE;
  const lin = (db) => 10 ** (db / 20);
  assert.equal(P.autoGateDb(Array(20).fill(lin(-55)), G), -45, 'gürültü −55 dB → eşik −45 dB');
  assert.equal(P.autoGateDb([...Array(18).fill(lin(-55)), lin(-20), lin(-20)], G), -45, 'kısa bir tıkırtı eşiği yükseltmez (80. yüzdelik)');
  assert.equal(P.autoGateDb([], G), G.MIN_DB, 'ölçüm yoksa (sessiz) alt sınır');
  assert.equal(P.autoGateDb([0, 0, 0], G), G.MIN_DB);
  assert.equal(P.autoGateDb(Array(10).fill(lin(-25)), G), G.MAX_DB, 'gürültülü odada üst sınır');
  const D = C.DEFAULT_CONFIG;
  assert.deepEqual(P.pitchProfile(D, false), { mobile: false, MIN_CLARITY: D.PITCH.MIN_CLARITY, MEDIAN_FRAMES: D.PITCH.MEDIAN_FRAMES, SUSTAIN_DROPOUT_GRACE_MS: D.SUSTAIN_DROPOUT_GRACE_MS }, 'masaüstü değişmez');
  assert.deepEqual(P.pitchProfile(D, true), { mobile: true, MIN_CLARITY: 0.72, MEDIAN_FRAMES: 5, SUSTAIN_DROPOUT_GRACE_MS: 100 }, 'mobil profil');
  const t = new P.SustainTracker({ ...D, SUSTAIN_TIME_MS: 300, SUSTAIN_DROPOUT_GRACE_MS: 60, TOLERANCE_CENTS: 20 });
  t.update(20, true, 0); t.update(100, true, 0); t.update(80, false, 0);
  assert.equal(t.ms, 0, 'masaüstü: 80 ms kopma sıfırlar');
  t.graceMs = 100; t.update(20, true, 0); t.update(100, true, 0); t.update(80, false, 0);
  assert.equal(t.ms, 100, 'mobil: 100 ms pay');
  const w = new P.DiagWindow(1000);
  for (let i = 0; i < 100; i++) w.push(i * 20, i % 4 !== 0, 20);
  assert.equal(w.count, 51, 'yalnız son 1 sn');
  assert.ok(Math.abs(w.validRatio - 0.745) < 0.03 && w.meanIntervalMs === 20);
});

// ── istek-4 B1: ezgi üreticisi ──
test('Ezgi üreticisi: 1000 tohumda kurallar, ölçü doluluğu, register, yazım, tekrar üretilebilirlik', () => {
  const D = C.DEFAULT_CONFIG;
  const counts = { baslangic: 0, orta: 0, ileri: 0 }, meters = new Set(), modes = new Set();
  let failed = 0, steps = 0, ivs = 0;
  for (let seed = 1; seed <= 1000; seed++) {
    const level = P.MELODY_LEVELS[seed % 3];
    const m = P.generateMelody({ level, seed, cfg: D });
    if (!m) { failed++; continue; }
    counts[level]++; meters.add(m.meter); modes.add(m.mode);
    const R = P.MELODY_RULES[level], ns = m.notes, ds = ns.map((n) => n.degree);
    assert.ok(ns.length >= R.notes[0] && ns.length <= R.notes[1], `${seed}: nota sayısı ${ns.length}`);
    assert.ok(R.meters.includes(m.meter) && R.modes.includes(m.mode), `${seed}: ölçü/ton seviyeye uygun`);
    assert.ok([0, 4, -3].includes(ds[0]), `${seed}: tonik ya da dominantla başlar`);
    assert.equal(((ds.at(-1) % 7) + 7) % 7, 0, `${seed}: tonikle biter`);
    let st = 0;
    for (let i = 1; i < ds.length; i++) {
      const iv = ds[i] - ds[i - 1];
      assert.ok(Math.abs(iv) <= R.maxLeap, `${seed}: sıçrama sınırı`);
      if (Math.abs(iv) === 1) st++;
      if (i >= 2 && Math.abs(ds[i - 1] - ds[i - 2]) >= 3) assert.ok(Math.abs(iv) === 1 && Math.sign(iv) === -Math.sign(ds[i - 1] - ds[i - 2]), `${seed}: sıçramadan sonra ters adım`);
      if (i >= 2) assert.ok(!(ds[i] === ds[i - 1] && ds[i - 1] === ds[i - 2]), `${seed}: 3 kez aynı nota`);
    }
    assert.ok(st / (ds.length - 1) >= D.MELODY.MIN_STEP_RATIO, `${seed}: adım oranı`);
    steps += st; ivs += ds.length - 1;
    // Ölçüler tam dolu, son nota uzun
    const { len } = P.METERS[m.meter];
    for (let k = 0; k < m.measures; k++) {
      const sum = ns.filter((n) => n.measure === k).reduce((s, n) => s + n.dur, 0);
      assert.ok(Math.abs(sum - len) < 1e-9, `${seed}: ölçü ${k + 1} dolu (${sum}/${len})`);
    }
    assert.ok(Math.abs(m.totalQ - m.measures * len) < 1e-9);
    assert.ok(ns.at(-1).dur >= 1.5 && ns.at(-1).dur >= Math.max(...ns.filter((n) => n.measure === m.measures - 1).map((n) => n.dur)), `${seed}: son nota uzun`);
    if (level === 'baslangic') assert.ok(ns.every((n) => [1, 2].includes(n.dur)), `${seed}: başlangıçta dörtlük ve ikilik`);
    // Register, yazım (çift değiştirici yok; harf adımı)
    for (let i = 0; i < ns.length; i++) {
      const n = ns[i];
      assert.ok(n.midi >= D.REGISTER.minMidi && n.midi <= D.REGISTER.maxMidi, `${seed}: register`);
      assert.ok(Math.abs(n.acc) <= 1, `${seed}: çift değiştirici yok (${n.name})`);
      assert.equal(((n.letter - m.tonic.letter - n.degree) % 7 + 7) % 7, 0, `${seed}: harf adımı`);
    }
  }
  assert.equal(failed, 0, 'her tohumda ezgi üretildi');
  assert.ok(Object.values(counts).every((c) => c > 300));
  assert.deepEqual([...meters].sort(), ['3/4', '4/4', '6/8']);
  assert.deepEqual([...modes].sort(), ['harmonic', 'major', 'minor']);
  // Tekrar üretilebilirlik
  assert.deepEqual(P.generateMelody({ level: 'orta', seed: 77, cfg: D }), P.generateMelody({ level: 'orta', seed: 77, cfg: D }));
  assert.notDeepEqual(P.generateMelody({ level: 'orta', seed: 77, cfg: D }).notes, P.generateMelody({ level: 'orta', seed: 78, cfg: D }).notes);
  // Yazım örneği: E♭ majörde 4. derece A♭, armonik la minörde 7. derece G♯
  assert.equal(P.scaleNote({ letter: 2, acc: -1 }, 4, 3, 'major').name, 'A♭');
  assert.equal(P.scaleNote({ letter: 5, acc: 0 }, 3, 6, 'harmonic').name, 'G♯');
  assert.equal(P.scaleNote({ letter: 3, acc: 1 }, 3, 6, 'harmonic').name, 'E♯');
  // Çalım planı: akor + 3 çalım; 6/8'de vuruş noktalı dörtlük
  const m = P.generateMelody({ level: 'baslangic', seed: 5, cfg: D });
  const plan = P.melodyPlaybackPlan(m, D.MELODY, { count: 3 });
  assert.equal(D.MELODY.PLAY_COUNT, 1, 'istek-7: varsayılan bir kez çalınır');
  assert.equal(P.melodyPlaybackPlan(m, D.MELODY).events.filter((e) => e.kind === 'note').length, m.notes.length);
  assert.equal(plan.events.filter((e) => e.kind === 'chord').length, 1);
  assert.equal(plan.events.filter((e) => e.kind === 'note').length, m.notes.length * 3);
  assert.ok(Math.abs(plan.secPerQ - 60 / m.tempo) < 1e-9 && m.tempo >= 70 && m.tempo <= 90);
  assert.ok(Math.abs(plan.total - (D.MELODY.CHORD_S + D.MELODY.CHORD_GAP_S + 3 * plan.melSec + 2 * D.MELODY.BETWEEN_S)) < 1e-9);
  assert.equal(P.melodyPlaybackPlan({ ...m, meter: '6/8', beat: 1.5 }, D.MELODY).secPerQ, 60 / m.tempo / 1.5);
  assert.equal(P.melodyPlaybackPlan(m, D.MELODY, { count: 1, chord: false }).events.length, m.notes.length);
  assert.equal(P.tonicChord(m, D).length, 3);
  console.log(`  ezgi: adım oranı ortalaması %${Math.round((steps / ivs) * 100)}`);
});

// ── istek-4 B3: ezgi değerlendirme (yapay perde çizgileriyle) ──
/** Yapay şarkıcı: her nota onset'ten süresinin %88'i kadar, 20 ms karelerle; sonra kısa sessizlik. opt: tempo çarpanı, kaymalar, sapmalar */
function singFrames(mel, { speed = 1, shift = () => 0, cents = () => 0, skip = -1, vibrato = 0, octave = 0 } = {}) {
  const msPerQ = (60000 / mel.tempo / mel.beat) * speed, beatMs = msPerQ * mel.beat, frames = [];
  const t0 = 500;
  for (let t = 0; t < t0; t += 20) frames.push({ t, midi: NaN });
  mel.notes.forEach((n, i) => {
    const on = t0 + n.start * msPerQ + shift(i) * beatMs, len = n.dur * msPerQ * 0.88;
    const next = i + 1 < mel.notes.length ? t0 + mel.notes[i + 1].start * msPerQ + shift(i + 1) * beatMs : on + len + 300;
    for (let t = on; t < next; t += 20) {
      const sing = i !== skip && t < on + Math.min(len, next - on - 40);
      frames.push({ t, midi: sing ? n.midi + 12 * octave + cents(i) / 100 + (vibrato ? (vibrato / 100) * Math.sin((2 * Math.PI * 5.5 * t) / 1000) : 0) : NaN });
    }
  });
  return frames;
}
test('Ezgi değerlendirme: bölütleme, eşleme, perde ve göreli ritim puanı, açıklamalar', () => {
  const D = C.DEFAULT_CONFIG, M = D.MELODY, TX = D.TEXTS.MELODY;
  const mel = P.generateMelody({ level: 'ileri', seed: 11, cfg: D });
  const run = (o, fold = true) => { const segs = P.segmentNotes(singFrames(mel, o), M); const s = P.scoreMelody(mel, segs, M, fold); return { segs, s, fb: P.melodyFeedback(s, TX, M) }; };
  // Tam doğru
  let r = run({});
  assert.equal(r.segs.length, mel.notes.length, 'her nota bir parça');
  assert.deepEqual([r.s.pitch, r.s.rhythm, r.s.total], [100, 100, 100]);
  assert.ok([TX.praise.a, TX.praise.b].includes(r.fb[0]) && r.fb.length === 1, 'hata yoksa kısa övgü');
  // Vibrato (±40 sent) tek nota sayılır
  r = run({ vibrato: 40 });
  assert.equal(r.segs.length, mel.notes.length, 'vibrato bölmez');
  assert.ok(r.s.pitch >= 95);
  // %20 ritim kayması (vuruşun %20'si) → tam puana yakın
  r = run({ shift: (i) => (i % 2 ? 0.2 : 0) });
  assert.ok(r.s.rhythm >= 95, `ritim ${r.s.rhythm}`);
  // Hepsi %15 hızlı → ceza yok, bilgi de yok
  r = run({ speed: 0.85 });
  assert.equal(r.s.rhythm, 100);
  assert.ok(Math.abs(r.s.tempoRatio - 0.85) < 0.02 && !r.fb.includes(TX.tempoFast));
  // %40 yavaş → ceza yok, yalnız bilgi
  r = run({ speed: 1.4 });
  assert.equal(r.s.rhythm, 100);
  assert.ok(r.fb.includes(TX.tempoSlow), r.fb.join(' | '));
  // Bir nota (3.) biraz pes
  r = run({ cents: (i) => (i === 2 ? -35 : 0) });
  assert.ok(r.s.notes[2].pitch > 0 && r.s.notes[2].pitch < 1);
  assert.equal(r.fb[0], '3. notayı biraz pes söyledin.');
  // Bir nota (5.) atlandı
  r = run({ skip: 4 });
  assert.deepEqual(r.s.missed, [4]);
  assert.equal(r.fb[0], '5. notayı atladın.');
  assert.ok(r.s.total < 95 && r.s.total > 70, `toplam ${r.s.total}`);
  // Bir oktav aşağı söyleme: oktav toleransı açıkken tam puan, kapalıyken eşleşmez
  assert.equal(run({ octave: -1 }).s.pitch, 100);
  assert.ok(run({ octave: -1 }, false).s.pitch < 30);
  // Sessizlik
  const none = P.scoreMelody(mel, [], M);
  assert.deepEqual([none.total, P.melodyFeedback(none, TX, M)[0]], [0, TX.nothing]);
  // En fazla 3 açıklama, en önemlisi önce
  r = run({ skip: 1, cents: (i) => (i === 3 ? 30 : i === 5 ? -45 : 0), shift: (i) => (i === 6 ? 0.45 : 0) });
  assert.ok(r.fb.length <= 3 && r.fb[0] === '2. notayı atladın.', r.fb.join(' | '));
  assert.equal(P.melodyMainIssue([r.s]) !== null, true);
  // Aynı perdede art arda iki nota kısa sessizlikle ayrılır
  const rep = Array.from({ length: 31 }, (_, k) => ({ t: k * 20, midi: k >= 13 && k <= 17 ? NaN : 60 }));   // 0–240 ms · 100 ms sessiz · 360–600 ms
  assert.equal(P.segmentNotes(rep, M).length, 2);
  // Perde sürerken seviye çukuru ("na na") da ayırır; düz seviyede tek nota
  const dip = Array.from({ length: 31 }, (_, k) => ({ t: k * 20, midi: 60, db: k >= 14 && k <= 16 ? -40 : -20 }));
  assert.equal(P.segmentNotes(dip, M).length, 2);
  assert.equal(P.segmentNotes(dip.map((f) => ({ ...f, db: -20 + Math.sin(f.t / 30) * 3 })), M).length, 1, 'küçük seviye dalgası bölmez');
});

test('istek-4 B4: özel sınavda ezgi ayarları (eski kayıt, dönüşüm, doğrulama)', () => {
  const old = P.normalizeCustomExam({ name: 'Eski', counts: { single: 2, double: 0, triple: 0 } });
  assert.equal(old.melody.count, C.DEFAULT_CONFIG.MELODY.EXAM_COUNT, 'eski kayıtta ezgi varsayılanla tamamlanır');
  assert.deepEqual(old.melody.modes, C.DEFAULT_CONFIG.MELODY.MODES);
  const ex = P.normalizeCustomExam({ name: 'E', counts: { single: 1, double: 0, triple: 0 },
    melody: { count: 99, level: 'ileri', modes: ['minor', 'x'], playCount: 2, tempoMin: 60, tempoMax: 75, rhythm: 'siki' } });
  assert.deepEqual([ex.melody.count, ex.melody.level, ex.melody.modes, ex.melody.playCount, ex.melody.tempoMin, ex.melody.rhythm], [20, 'ileri', ['minor'], 2, 60, 'siki']);
  const cfg = P.customExamToConfig(ex, C.DEFAULT_CONFIG);
  assert.deepEqual([cfg.MELODY.EXAM_COUNT, cfg.MELODY.EXAM_LEVEL, cfg.MELODY.MODES, cfg.MELODY.PLAY_COUNT, cfg.MELODY.TEMPO_MAX, cfg.MELODY.RHYTHM_FULL], [20, 'ileri', ['minor'], 2, 75, 0.15]);
  assert.deepEqual(P.validateConfig(cfg), []);
  assert.deepEqual(C.DEFAULT_CONFIG.MELODY.MODES, ['major', 'minor', 'harmonic'], 'genel ayar değişmez');
  assert.match(P.validateCustomExam({ ...ex, melody: { ...ex.melody, modes: [] } }).join(), /ton seçilmemiş/);
  const s = P.melodySummary([{ total: 90, pitch: 100, rhythm: 80, issue: 'ritim' }, { total: 70, pitch: 60, rhythm: 80, issue: 'ritim' }, { total: 80, pitch: 80, rhythm: 80, issue: 'perde' }]);
  assert.deepEqual(s, { n: 3, total: 80, pitch: 80, rhythm: 80, issue: 'ritim' });
});

test('istek-5 Aşama 1: Ezgi v2 üreticisi (1000 tohum × 3 seviye × ton türleri)', () => {
  const cfg = C.DEFAULT_CONFIG, V = cfg.MELODY.V2;
  let strongCt = 0, strongAll = 0;
  const seen = { meters: new Set(), rest: 0, tie: 0, arp: 0 };
  for (const level of P.MELODY_LEVELS) {
    const L = V.LEVELS[level], li = P.MELODY_LEVELS.indexOf(level);
    for (const mode of ['major', 'minor', 'harmonic']) {
      for (let seed = 1; seed <= 1000; seed++) {
        const m = P.generateMelodyV2({ level, mode, seed, cfg });
        const at = `${level}/${mode}/${seed}`;
        assert.equal(m.engine, 'v2', `${at}: v2 üretildi (geri dönüş yok)`);
        assert.ok(L.MODES.includes(m.mode), at);
        seen.meters.add(m.meter);
        const len = P.METERS[m.meter].len;
        // Ölçü ve nota sayısı
        assert.ok(m.measures >= L.MEASURES[0] && m.measures <= L.MEASURES[1], `${at}: ölçü sayısı ${m.measures}`);
        assert.ok(m.notes.length >= L.NOTES[0] && m.notes.length <= L.NOTES[1], `${at}: nota sayısı ${m.notes.length}`);
        // Ölçüler tam dolu: notalar ve suslar boşluksuz art arda
        const evs = [...m.notes.map((n) => ({ s: n.start, d: n.dur })), ...m.rests.map((r) => ({ s: r.start, d: r.dur }))].sort((a, b) => a.s - b.s);
        let x = 0;
        for (const e of evs) { assert.ok(Math.abs(e.s - x) < 1e-6, `${at}: boşluk/çakışma ${x}`); x += e.d; }
        assert.ok(Math.abs(x - m.measures * len) < 1e-6 && m.totalQ === m.measures * len, `${at}: ölçüler tam`);
        assert.equal(m.notes[0].start, 0, `${at}: anakruz yok`);
        if (m.rests.length) seen.rest++;
        if (m.notes.some((n) => n.parts)) seen.tie++;
        // Register, ilk nota tonik akorundan
        assert.ok(m.notes.every((n) => n.midi >= cfg.REGISTER.minMidi && n.midi <= cfg.REGISTER.maxMidi), `${at}: register`);
        const deg = m.notes.map((n) => n.degree), d7 = (d) => ((d % 7) + 7) % 7;
        assert.ok([0, 2, 4].includes(d7(deg[0])), `${at}: tonik akoruyla başlar`);
        const chordOf = (q) => m.chords.find((c) => q >= c.start - 1e-6 && q < c.end - 1e-6);
        const isCt = (i) => P.v2ChordTones(chordOf(m.notes[i].start).sym, m.mode).includes(d7(deg[i]));
        for (let i = 0; i < deg.length; i++) {
          const n = m.notes[i];
          if (n.strong) { strongAll++; if (isCt(i)) strongCt++; }
          if (i > 0) {
            const iv = deg[i] - deg[i - 1];
            assert.ok(Math.abs(iv) <= L.MAX_LEAP, `${at}: sıçrama ${iv}`);
            assert.ok(P.v2IntervalOk(deg[i - 1], deg[i], m.mode, li), `${at}: aralık ${deg[i - 1]}→${deg[i]}`);
            if (i >= 2 && Math.abs(deg[i - 1] - deg[i - 2]) >= 3) assert.ok(Math.abs(iv) === 1 && Math.sign(iv) === -Math.sign(deg[i - 1] - deg[i - 2]), `${at}: sıçramadan sonra ters adım`);
            if (i >= 2) assert.ok(!(deg[i] === deg[i - 1] && deg[i - 1] === deg[i - 2]), `${at}: aynı ses 3 kez`);
          }
          if (!isCt(i)) {                                    // nota dışı ses: adımla girer, adımla akor sesine çözülür
            assert.ok(i > 0 && i < deg.length - 1 && !n.strong, `${at}: nota dışı ses ${i} yerinde değil`);
            assert.equal(Math.abs(deg[i] - deg[i - 1]), 1, `${at}: nota dışı ses ${i} adımla girmeli`);
            assert.equal(Math.abs(deg[i + 1] - deg[i]), 1, `${at}: nota dışı ses ${i} adımla çözülmeli`);
            assert.ok(isCt(i + 1), `${at}: çözülme akor sesine`);
          }
        }
        assert.ok(Math.max(...deg) - Math.min(...deg) <= L.AMBITUS, `${at}: çevre`);
        // Kadans: tonikte, güçlü vuruşta, uzun değerle; sondan önceki 2 ya da 7
        const last = m.notes.at(-1), pen = deg.at(-2);
        assert.equal(d7(deg.at(-1)), 0, `${at}: tonikle biter`);
        assert.equal(Math.abs(deg.at(-1) - pen), 1, `${at}: 2→1 ya da 7→1`);
        assert.ok(last.strong && last.dur >= (m.meter === '6/8' ? 1.5 : 2), `${at}: son nota güçlü vuruşta ve uzun`);
        assert.equal(m.chords.at(-1).sym.toLowerCase(), 'i', `${at}: son akor tonik`);
        assert.equal(m.chords.at(-2).sym, 'V', `${at}: tam kadans V–I`);
        if (level === 'ileri') {
          const q = m.chords.filter((c) => c.measure === 1).at(-1);
          assert.equal(q.sym, 'V', `${at}: soru V'te biter`);
          assert.ok(m.half >= 0 && m.notes[m.half].measure === 1 && isCt(m.half) && chordOf(m.notes[m.half].start).sym === 'V', `${at}: soru cümlesinin son notası V akor sesi`);
        }
      }
    }
  }
  assert.ok(strongCt / strongAll >= 0.8, `güçlü vuruşların ${(100 * strongCt / strongAll).toFixed(1)}%'i akor sesi`);
  assert.deepEqual([...seen.meters].sort(), ['3/4', '4/4', '6/8']);
  assert.ok(seen.rest > 100 && seen.tie > 20, `sus ve bağ da üretiliyor (${seen.rest}, ${seen.tie})`);
  // Tekrar üretilebilirlik
  for (const level of P.MELODY_LEVELS) assert.deepEqual(P.generateMelodyV2({ level, seed: 77 }), P.generateMelodyV2({ level, seed: 77 }));
  assert.notDeepEqual(P.generateMelodyV2({ level: 'orta', seed: 1 }).notes, P.generateMelodyV2({ level: 'orta', seed: 2 }).notes);
  // Ritim kalıbı çözümleyici ve ayar denetimi
  assert.deepEqual(P.parseRhythm('1 r.5 .5_ 2', 4), [{ dur: 1, rest: false, tie: false }, { dur: 0.5, rest: true, tie: false }, { dur: 0.5, rest: false, tie: true }, { dur: 2, rest: false, tie: false }]);
  assert.equal(P.parseRhythm('1 1 1', 4), null);
  assert.equal(P.parseRhythm('r1 1 2', 4), null);
  assert.deepEqual(P.validateConfig(cfg), []);
  const bad = P.deepMerge(cfg, { MELODY: { ENGINE: 'v3', V2: { RHYTHMS: { '4/4': [{ LV: 0, R: '1 1' }] } } } });
  const errs = P.validateConfig(bad).join(' | ');
  assert.match(errs, /ENGINE/); assert.match(errs, /RHYTHMS/);
});

test('istek-5 Aşama 2: kamu malı repertuvar (kayıtlar, aktarım, onay)', async () => {
  const { REPERTUVAR } = await import('../js/repertuvar.js');
  const cfg = C.DEFAULT_CONFIG, V = cfg.MELODY.V2;
  assert.equal(REPERTUVAR.length, 30);
  const groups = {};
  for (const e of REPERTUVAR) groups[e.group] = (groups[e.group] || 0) + 1;
  assert.deepEqual(groups, { halk: 12, koral: 10, klasik: 8 });
  assert.equal(new Set(REPERTUVAR.map((e) => e.id)).size, 30, 'kimlikler tek');
  for (const e of REPERTUVAR) {
    const at = e.id;
    assert.equal(e.onaylandi, false, `${at}: dosyada onaysız`);
    assert.ok(e.source?.composer && e.source?.work && e.source?.measures, `${at}: kaynak`);
    assert.ok(P.MELODY_LEVELS.includes(e.level) && P.MELODY_MODES.includes(e.mode) && P.METERS[e.meter], `${at}: seviye / ton / ölçü`);
    assert.ok(e.measures.length >= 1 && e.measures.length <= 4, `${at}: 1–4 ölçü`);
    const ev = P.repertoireEvents(e);
    assert.ok(ev, `${at}: ölçüler tam ve biçim doğru`);
    const L = V.LEVELS[e.level];
    // repertuvar istek-5'in seviye aralıklarıyla yazıldı (başlangıç 5–7); istek-7'de başlangıç 6–8 oldu (repertuvar Aşama 9'da kaldırılacak)
    assert.ok(ev.notes.length >= Math.min(5, L.NOTES[0]) && ev.notes.length <= L.NOTES[1], `${at}: nota sayısı ${ev.notes.length} seviyeye uygun`);
    const deg = ev.notes.map((n) => n.deg);
    for (let i = 1; i < deg.length; i++) assert.ok(P.v2IntervalOk(deg[i - 1], deg[i], e.mode, 2), `${at}: aralık ${deg[i - 1]}→${deg[i]} (7'li, oktav, artmış/eksilmiş yok)`);
    assert.ok(Math.max(...deg) - Math.min(...deg) <= 7, `${at}: çevre en fazla oktav`);
    // Aktarım: her tohumda register içinde, adı başlıkta yok
    for (let s = 1; s <= 20; s++) {
      const m = P.transposeRepertoire(e, { rng: P.mulberry32(s), cfg });
      assert.ok(m, `${at}: aktarılabilir`);
      assert.ok(m.notes.every((n) => n.midi >= cfg.REGISTER.minMidi && n.midi <= cfg.REGISTER.maxMidi), `${at}: register`);
      assert.ok(!m.title.includes(e.source.work) && m.repertoire === e.id);
    }
  }
  // Onaysızlar seçilmez; onay listesindekiler seçilir; oran 0 → yalnız üretim
  const all = P.deepMerge(cfg, { MELODY: { ENGINE: 'v2', REPERTOIRE_RATIO: 1 } });
  for (let s = 1; s <= 200; s++) assert.equal(P.generateEzgi({ level: 'orta', seed: s, cfg: all }).repertoire, undefined, 'onaysız kayıt çıkmamalı');
  const ok = P.deepMerge(all, { MELODY: { APPROVED_IDS: ['halk-frere-jacques', 'klasik-haydn-surprise'] } });
  const got = new Set();
  for (let s = 1; s <= 200; s++) {
    const m = P.generateEzgi({ level: 'orta', seed: s, cfg: ok });
    assert.equal(m.repertoire, 'halk-frere-jacques', 'orta seviyede yalnız onaylı orta kayıt');
    got.add(m.tonic.name);
  }
  assert.ok(got.size >= 3, 'farklı tonlara aktarılır');
  const mix = P.deepMerge(ok, { MELODY: { REPERTOIRE_RATIO: 0.3 } });
  let rep = 0;
  for (let s = 1; s <= 1000; s++) if (P.generateEzgi({ level: 'ileri', seed: s, cfg: mix }).repertoire) rep++;
  assert.ok(rep > 230 && rep < 370, `oran ~%30 (${rep}/1000)`);
  const none = P.deepMerge(ok, { MELODY: { REPERTOIRE_RATIO: 0 } });
  for (let s = 1; s <= 100; s++) assert.equal(P.generateEzgi({ level: 'ileri', seed: s, cfg: none }).repertoire, undefined);
  assert.deepEqual(P.generateEzgi({ level: 'ileri', seed: 9, cfg: mix }), P.generateEzgi({ level: 'ileri', seed: 9, cfg: mix }), 'tekrar üretilebilir');
  assert.equal(P.generateEzgi({ level: 'orta', seed: 3, cfg }).engine, undefined, "varsayılan ENGINE 'v1'");
  assert.match(P.validateConfig(P.deepMerge(cfg, { MELODY: { REPERTOIRE_RATIO: 2, APPROVED_IDS: 'x' } })).join(), /REPERTOIRE_RATIO.*APPROVED_IDS|APPROVED_IDS.*REPERTOIRE_RATIO/s);
});

// ── istek-5 Aşama 3: Ezgi v2 değerlendirme (yapay söyleyişler) ──
/** v2 yapay şarkıcı: her nota kendi başlangıcından bir sonraki başlangıca (ya da susa) kadar, araya 80 ms "na" boşluğu; 20 ms kareler */
function singV2(mel, { speed = 1, jitter = () => 0, cents = () => 0, skip = -1, fillRest = false, splitTie = false, lastLong = 1, start = 500 } = {}) {
  const msPerQ = (60000 / mel.tempo / mel.beat) * speed, beatMs = msPerQ * mel.beat, gap = 80;
  // küçük kaymalar (≤ %30 vuruş) kısa notalarda orantılı küçülür; büyük, bilerek verilen kaymalar olduğu gibi
  const lim = (i) => 0.15 * Math.min(1, mel.notes[i].dur, i > 0 ? mel.notes[i - 1].dur : 1);
  const jit = (i) => (Math.abs(jitter(i)) > 0.3 ? jitter(i) : Math.max(-lim(i), Math.min(lim(i), jitter(i))));
  const on = (i) => start + mel.notes[i].start * msPerQ + jit(i) * beatMs;
  const ns = mel.notes.length, spans = [];
  mel.notes.forEach((n, i) => {
    const own = start + (n.start + n.dur) * msPerQ + jit(i) * beatMs;
    const g = Math.min(gap, 0.12 * n.dur * msPerQ);                 // kısa notalarda kısa boşluk
    let end = i + 1 < ns ? (fillRest ? on(i + 1) : Math.min(on(i + 1), own)) - g : on(i) + n.dur * msPerQ * lastLong;
    if (i === skip) return;
    if (splitTie && n.parts) {                                     // bağın ortasında yeniden "na"
      const cut = start + n.parts[1].start * msPerQ;
      spans.push({ a: on(i), b: cut - 90, midi: n.midi + cents(i) / 100 }, { a: cut, b: end, midi: n.midi + cents(i) / 100 });
    } else spans.push({ a: on(i), b: end, midi: n.midi + cents(i) / 100 });
  });
  const tEnd = spans.at(-1).b + 1500, frames = [];
  for (let t = 0; t < tEnd; t += 20) {
    const s = spans.find((x) => t >= x.a && t < x.b);
    frames.push({ t, midi: s ? s.midi : NaN, db: s ? (t - s.a < 40 ? -40 : -20) : -80 });   // "n" ünsüzünde kısa seviye düşüşü
  }
  return frames;
}
test('istek-5 Aşama 3: Ezgi v2 değerlendirme', () => {
  const D = P.deepMerge(C.DEFAULT_CONFIG, { MELODY: { ENGINE: 'v2' } }), M = D.MELODY, TX = D.TEXTS.MELODY;
  const find = (pred, level = 'ileri') => { for (let s = 1; s < 3000; s++) { const m = P.generateMelodyV2({ level, seed: s, cfg: D }); if (pred(m)) return m; } throw new Error('ezgi bulunamadı'); };
  const run = (mel, o = {}) => { const segs = P.segmentNotesV2(singV2(mel, o), M); const s = P.scoreMelodyV2(mel, segs, M, true); return { segs, s, fb: P.melodyFeedbackV2(s, TX, M, mel) }; };
  const plain = find((m) => m.notes.length >= 10 && !m.rests.length && !m.notes.some((n) => n.parts) && m.notes.every((n, i) => i === 0 || n.midi !== m.notes[i - 1].midi));
  // Kusursuz
  let r = run(plain);
  assert.deepEqual([r.s.pitch, r.s.rhythm, r.s.total], [100, 100, 100], 'kusursuz');
  assert.equal(r.fb.length, 1);
  assert.ok([TX.praise.a, TX.praise.b].includes(r.fb[0]));
  // Tümü %20 hızlı: ceza yok, bilgi yok (eşik %30)
  r = run(plain, { speed: 0.8 });
  assert.equal(r.s.total, 100, '%20 hızlı cezasız');
  assert.ok(Math.abs(r.s.tempoRatio - 0.8) < 0.03, `tempo oranı ${r.s.tempoRatio}`);
  // %40 yavaş: yalnız bilgi
  r = run(plain, { speed: 1.4 });
  assert.equal(r.s.total, 100);
  assert.ok(r.fb.includes(TX.tempoSlow));
  // ±%15 küçük kaymalar: yüksek ritim
  r = run(plain, { jitter: (i) => [0.1, -0.12, 0.15, -0.05, 0.08, -0.15, 0.12, 0, -0.1, 0.05][i % 10] });
  assert.ok(r.s.rhythm >= 80 && r.s.pitch === 100, `küçük kaymalar ritim ${r.s.rhythm}`);
  // Bir nota pes (40 sent)
  r = run(plain, { cents: (i) => (i === 4 ? -40 : 0) });
  assert.ok(r.s.pitch < 100 && r.s.pitch > 90, `bir nota pes → perde ${r.s.pitch}`);
  assert.equal(r.fb[0], '5. notayı biraz pes söyledin.');
  // 3. notadan sonra yarım ses aşağı kayma: aralıklar kısmi puan, açıklama kaymayı söyler
  r = run(plain, { cents: (i) => (i >= 3 ? -100 : 0) });
  const n = plain.notes.length, expect = Math.round(((3 + 0 + 0.6 * (n - 4)) / n) * 100);
  assert.equal(r.s.pitch, expect, `kayma → perde ${r.s.pitch} (beklenen ${expect})`);
  assert.deepEqual(r.s.shift, { at: 3, semis: -1 });
  assert.equal(r.fb[0], '3. notadan sonra ezgi yarım ses aşağıda devam etti; aralıklar doğruydu.');
  assert.ok(!r.fb.some((t) => /pes söyledin/.test(t)), 'kayan notalar tek tek pes sayılmaz');
  // Kredi 0 → aralıklar sayılmaz
  const r0 = P.scoreMelodyV2(plain, P.segmentNotesV2(singV2(plain, { cents: (i) => (i >= 3 ? -100 : 0) }), M), { ...M, INTERVAL_CREDIT: 0 }, true);
  assert.equal(r0.pitch, Math.round((3 / n) * 100));
  // Atlanan nota
  r = run(plain, { skip: 5 });
  assert.deepEqual(r.s.missed, [5]);
  assert.equal(r.fb[0], '6. notayı atladın.');
  assert.ok(r.s.rhythm >= 80, 'atlanan nota tempoyu bozmaz');
  // Son nota çok uzun: ceza yok
  r = run(plain, { lastLong: 3 });
  assert.equal(r.s.total, 100, 'son nota uzunluğu sayılmaz');
  // Tek aykırı aralık tempoyu bozmaz: yalnız o aralık
  r = run(plain, { jitter: (i) => (i === 6 ? 0.6 : 0) });
  assert.ok(Math.abs(r.s.tempoRatio - 1) < 0.02, 'tempo sağlam');
  const bad = r.s.notes.filter((x) => x.rhythm != null && x.rhythm < 1).map((x) => x.i);
  assert.deepEqual(bad, [5, 6], 'yalnız aykırı başlangıcın iki yanı');
  assert.equal(r.fb[0], '7. notaya biraz geç girdin.');
  // Sus yerine uzatma: hafif kesinti + açıklama
  const withRest = find((m) => m.rests.some((z) => m.notes.some((x, i) => i < m.notes.length - 1 && Math.abs(x.start + x.dur - z.start) < 1e-6)) && !m.notes.some((x) => x.parts));
  r = run(withRest);
  assert.equal(r.s.total, 100, 'sus doğru');
  r = run(withRest, { fillRest: true });
  const restNote = withRest.notes.findIndex((x) => withRest.rests.some((z) => Math.abs(x.start + x.dur - z.start) < 1e-6));
  assert.ok(r.s.rhythm < 100 && r.s.rhythm >= 90 && r.s.pitch === 100, `sus yerine uzatma → ritim ${r.s.rhythm}`);
  assert.ok(r.fb.includes(`${withRest.notes[restNote].measure + 1}. ölçüdeki susta sesi uzattın.`), r.fb.join(' | '));
  // Sustan sonra erken giriş
  r = run(withRest, { jitter: (i) => (i === restNote + 1 ? -0.45 : 0) });
  assert.ok(r.fb.includes(TX.restEarly), r.fb.join(' | '));
  // Bağlı nota bölünmüş: tek nota sayılır (atlama/fazla yok), hafif kesinti
  const tied = find((m) => m.notes.some((x, i) => x.parts && i < m.notes.length - 1));
  r = run(tied, { splitTie: true });
  assert.equal(r.segs.length, tied.notes.length + tied.notes.filter((x) => x.parts).length, 'bölünmüş bağ iki parça');
  assert.deepEqual([r.s.missed, r.s.extra, r.s.pitch], [[], 0, 100], 'birleştirildi');
  assert.ok(r.s.rhythm < 100 && r.s.rhythm >= 90, `bağ bölme hafif kesinti (${r.s.rhythm})`);
  assert.ok(r.fb.some((t) => /bağı bölmeden/.test(t)));
  // "na" ile bölünmüş uzun nota (bağsız) da tek nota: kesinti yok
  const longN = find((m) => m.notes.some((x, i) => x.dur >= 2 && i < m.notes.length - 1 && !x.parts) && !m.rests.length, 'orta');
  const li = longN.notes.findIndex((x, i) => x.dur >= 2 && i < longN.notes.length - 1);
  const fr = singV2(longN);
  const mid = 500 + (longN.notes[li].start + longN.notes[li].dur / 2) * (60000 / longN.tempo / longN.beat);
  for (const f of fr) if (f.t >= mid && f.t < mid + 100) { f.midi = NaN; f.db = -80; }
  const s2 = P.scoreMelodyV2(longN, P.segmentNotesV2(fr, M), M, true);
  assert.deepEqual([s2.missed, s2.extra, s2.total], [[], 0, 100], '"na" ile bölünmüş uzun nota');
  // Sessizlik
  const s0 = P.scoreMelodyV2(plain, [], M, true);
  assert.equal(s0.total, 0);
  assert.deepEqual(P.melodyFeedbackV2(s0, TX, M, plain), [TX.nothing]);
});

test('istek-5 Aşama 4: ezgi notalama (ritim değerleri, bağlar, değiştiriciler, kirişler)', async () => {
  const D = P.deepMerge(C.DEFAULT_CONFIG, { MELODY: { ENGINE: 'v2' } });
  assert.deepEqual(P.splitNoteValue(2.5), [2, 0.5]);
  assert.deepEqual(P.splitNoteValue(1.75), [1.5, 0.25]);
  assert.deepEqual(P.noteValueInfo(0.75), { base: 0.5, dots: 1 });
  const { REPERTUVAR } = await import('../js/repertuvar.js');
  const mels = [];
  for (const level of P.MELODY_LEVELS) for (let s = 1; s <= 150; s++) mels.push(P.generateMelodyV2({ level, seed: s, modes: ['major', 'minor', 'harmonic'], cfg: D }));
  for (const e of REPERTUVAR) mels.push(P.transposeRepertoire(e, { rng: P.mulberry32(5), cfg: D }));
  let ties = 0, beams = 0, harmAcc = 0;
  for (const mel of mels) {
    const nt = P.melodyNotation(mel);
    const per = Array(mel.measures).fill(0);
    for (const e of nt.events) {
      per[e.measure] += e.dur;
      assert.ok(e.start - e.measure * mel.measureLen + e.dur <= mel.measureLen + 1e-6, `${mel.title}: olay ölçü çizgisini aşmamalı`);
    }
    assert.ok(per.every((x) => Math.abs(x - mel.measureLen) < 1e-6), `${mel.title}: ölçüler tam yazılır`);
    assert.equal(nt.events.filter((e) => e.kind === 'note' && !e.cont).length, mel.notes.length, 'her nota bir kez başlar');
    ties += nt.events.filter((e) => e.tie).length;
    beams += nt.events.filter((e) => e.beam).length;
    for (const e of nt.events.filter((x) => x.kind === 'note' && x.acc != null)) {
      const n = mel.notes[e.ni];
      assert.ok(mel.mode === 'harmonic', `${mel.title}: değiştirici yalnız armonik minörün yedenine (${n.name})`);
      harmAcc++;
    }
  }
  assert.ok(ties > 3 && beams > 100 && harmAcc > 5, `bağ ${ties}, kiriş ${beams}, armonik değiştirici ${harmAcc}`);
  // Donanım: Re majör 2 diyez, Fa majör 1 bemol, Si minör 2 diyez
  const key = (letter, acc, mode) => P.melodyNotation({ ...mels[0], tonic: { letter, acc }, mode, notes: [], rests: [] }).keySig;
  assert.deepEqual([key(1, 0, 'major'), key(3, 0, 'major'), key(6, 0, 'minor'), key(0, 0, 'harmonic')], [2, -1, 2, -3]);
});

test('istek-5 Aşama 5: yavaşlatma ve serbest ezgi geçmiş kaydı', () => {
  const D = P.deepMerge(C.DEFAULT_CONFIG, { MELODY: { ENGINE: 'v2' } }), M = D.MELODY;
  const mel = P.generateMelodyV2({ level: 'orta', seed: 4, cfg: D });
  const p1 = P.melodyPlaybackPlan(mel, M, { count: 1, chord: false }), p5 = P.melodyPlaybackPlan(mel, M, { count: 1, chord: false, speed: 0.5 });
  assert.ok(Math.abs(p5.total - 2 * p1.total) < 1e-9, '%50 → iki kat süre');
  assert.equal(P.melodyPlaybackPlan(mel, M, {}).total, P.melodyPlaybackPlan(mel, M, { speed: 1 }).total, 'varsayılan hız 1');
  const h = P.makeMelodyHistoryEntry({ results: [{ total: 90, pitch: 95, rhythm: 85, issue: 'ritim', tries: 3 }, { total: 70, pitch: 80, rhythm: 60, issue: 'ritim' }], startedAt: 1000, finishedAt: 61000, level: 'orta', seed: 2 });
  assert.equal(h.mode, 'ezgi');
  assert.deepEqual([h.score, h.answered, h.melody.tries, h.melody.issue, h.durationMs], [80, 2, 4, 'ritim', 60000]);
  assert.equal(P.normalizeHistory([h]).length, 1, 'geçmiş süzgecinden geçer');
  assert.match(P.historyLine(h), /Ezgi · 2 ezgi · 80\/100$/);
  assert.equal(P.bestExam([h]), null, '"En iyin" yalnız sınavlar');
  assert.equal(P.validateConfig(P.deepMerge(D, { MELODY: { SPEEDS: [] } })).some((e) => /SPEEDS/.test(e)), true);
  assert.deepEqual(P.validateConfig(D), []);
});

// ── istek-6: Ritim tekrarı ──
test('istek-6 Aşama 1: ritim üretici (ölçü doluluğu, seviye kuralları, tekrar üretilebilirlik) ve çalım planı', () => {
  const D = C.DEFAULT_CONFIG, R = D.RHYTHM;
  assert.equal(R.ENABLED, false, 'varsayılan kapalı (kullanıcı sitesi değişmez)');
  assert.deepEqual(P.validateConfig(D), []);
  const norm = (r) => r.split(' ').map((t) => t.replace(/^(r?)\./, '$10.')).join(' ');
  const lvOf = (meter, tok) => Math.min(...D.MELODY.V2.RHYTHMS[meter].filter((p) => norm(p.R) === tok).map((p) => p.LV ?? 0));
  const seen = { meters: new Set(), feats: new Set() };
  for (const level of P.RHYTHM_LEVELS) {
    const L = R.LEVELS[level];
    for (let seed = 1; seed <= 150; seed++) {
      const rh = P.generateRhythm({ level, seed });
      assert.ok(rh, `${level}/${seed} üretilmeli`);
      assert.equal(rh.engine, 'ritim');
      assert.equal(rh.measures, L.MEASURES, 'ölçü sayısı');
      assert.ok(L.METERS.includes(rh.meter), `${level}: ölçü ${rh.meter}`);
      seen.meters.add(`${level}:${rh.meter}`);
      assert.ok(rh.tempo >= R.TEMPO_MIN && rh.tempo <= R.TEMPO_MAX, 'tempo');
      // Ölçüler tam dolu: notalar + suslar ölçüyü kesintisiz doldurur
      const items = [...rh.notes.map((n) => [n.start, n.dur]), ...rh.rests.map((r) => [r.start, r.dur])].sort((a, b) => a[0] - b[0]);
      let x = 0;
      for (const [s, d] of items) { assert.ok(Math.abs(s - x) < 1e-6, `${rh.title}: boşluk/çakışma ${s} ≠ ${x}`); x += d; }
      assert.ok(Math.abs(x - rh.totalQ) < 1e-6, 'toplam süre');
      for (const p of rh.patterns) {
        assert.ok(P.parseRhythm(p, rh.measureLen), `kalıp ölçüyü doldurur: ${p}`);
        assert.ok(lvOf(rh.meter, p) <= (L.MIX?.LV ?? L.LV), `${level}: kalıp seviyesi (${p})`);
      }
      // Aynı kalıp üst üste en fazla MAX_REPEAT kez
      for (let k = R.MAX_REPEAT; k < rh.patterns.length; k++) assert.ok(!rh.patterns.slice(k - R.MAX_REPEAT, k + 1).every((p) => p === rh.patterns[k]), `${rh.title}: ${rh.patterns.join(' | ')}`);
      // Son ölçü uzun notayla biter (son nota güçlü vuruşta, en az ikilik / 6/8'de noktalı dörtlük)
      const last = rh.notes.at(-1);
      assert.ok(last.strong && last.dur >= (rh.meter === '6/8' ? 1.5 : 2) && last.start + last.dur === rh.totalQ, `son nota uzun: ${rh.patterns.at(-1)}`);
      if (level === 'baslangic') {               // istek-7: en az bir LV1 öğesi (sekizlik çifti / noktalı dörtlük + sekizlik), sus ve bağ yok, ölçü tekrarı yok
        assert.ok(!rh.rests.length && rh.notes.every((n) => !n.parts && n.dur >= 0.5), `başlangıç: sus/bağ/onaltılık yok (${rh.patterns.join(' | ')})`);
        const lv1 = rh.patterns.filter((p) => lvOf(rh.meter, p) === 1);
        assert.ok(lv1.length >= 1 && lv1.length <= 2, `başlangıç: 1–2 LV1 ölçüsü (${rh.patterns.join(' | ')})`);
        assert.notEqual(rh.patterns[0], rh.patterns[1], 'aynı ölçü üst üste gelmez');
      }
      rh.features.forEach((f) => seen.feats.add(f));
    }
  }
  for (const m of ['baslangic:4/4', 'baslangic:3/4', 'orta:6/8', 'ileri:6/8', 'ileri:4/4']) assert.ok(seen.meters.has(m), `ölçü görüldü: ${m}`);
  for (const f of P.RHYTHM_FEATURES) assert.ok(seen.feats.has(f), `zorluk görüldü: ${f}`);
  assert.ok(![...seen.meters].includes('baslangic:6/8'));
  // Tekrar üretilebilirlik
  assert.deepEqual(P.generateRhythm({ level: 'ileri', seed: 77 }), P.generateRhythm({ level: 'ileri', seed: 77 }));
  assert.notDeepEqual(P.generateRhythm({ level: 'ileri', seed: 77 }).patterns, P.generateRhythm({ level: 'ileri', seed: 78 }).patterns);
  // Ezgi v2 ezgileri değişmedi (kalıp seçicisine eklenen seçenekler varsayılanda etkisiz)
  assert.equal(P.generateMelodyV2({ level: 'orta', seed: 4 }).title, P.generateMelodyV2({ level: 'orta', seed: 4 }).title);
  // Çalım planı: bir ölçü sayım (ilk vuruş vurgulu), ritim count kez, tekrarlar arasında bir ölçü
  const rh = P.generateRhythm({ level: 'orta', seed: 3, meter: '4/4' });
  const p = P.rhythmPlaybackPlan(rh, { count: 2 }), spq = 60 / rh.tempo;
  const clicks = p.events.filter((e) => e.kind === 'click'), hits = p.events.filter((e) => e.kind === 'hit');
  assert.deepEqual(clicks.map((c) => c.accent), [2, 0, 0, 0]);
  assert.equal(hits.length, 2 * rh.notes.length);
  assert.ok(Math.abs(p.startAt - 4 * spq) < 1e-9 && Math.abs(hits[0].start - p.startAt) < 1e-9);
  assert.ok(Math.abs(hits[rh.notes.length].start - (p.startAt + (rh.totalQ + 4) * spq)) < 1e-9, 'ikinci çalım bir ölçü sonra');
  assert.ok(Math.abs(p.total - (4 + 2 * rh.totalQ + 4) * spq) < 1e-9);
  const r68 = P.generateRhythm({ level: 'orta', seed: 3, meter: '6/8' });
  assert.deepEqual(P.rhythmPlaybackPlan(r68, {}).events.filter((e) => e.kind === 'click').map((c) => c.accent), [2, 0, 0, 1, 0, 0], '6/8 sayımı sekizliklerle');
  // Zorlanılan kalıplar daha sık (focus)
  const cnt = (focus) => { let n = 0; for (let s = 1; s <= 200; s++) if (P.generateRhythm({ level: 'ileri', seed: s, focus }).features.includes('nokta')) n++; return n; };
  assert.ok(cnt(['nokta']) > cnt([]), 'focus: noktalı ritim daha sık');
  // Ayar denetimi
  const bad = P.deepMerge(D, { RHYTHM: { LEVELS: { baslangic: { METERS: ['6/8'], LV: 0 } }, TEMPO_MAX: 50, ENABLED: 'evet' } });
  const errs = P.validateConfig(bad).join(' ');
  assert.match(errs, /RHYTHM\.LEVELS\.baslangic/); assert.match(errs, /RHYTHM\.TEMPO_MAX/); assert.match(errs, /RHYTHM\.ENABLED/);
});

/** Yapay vuruşlar: hedef başlangıçlar × msPerQ (+ kayma, hız, eksik/fazla vuruş) */
function tapsFor(rh, { msPerQ = 60000 / rh.tempo / rh.beat, jitter = 0, seed = 1, skip = null, extraAt = null, move = {} } = {}) {
  const rng = P.mulberry32(seed), beatMs = msPerQ * rh.beat;
  const out = [];
  rh.notes.forEach((n, i) => {
    if (i === skip) return;
    let t = 1000 + n.start * msPerQ + (i ? (rng() * 2 - 1) * jitter * beatMs : 0);
    if (move[i] != null) t += move[i] * msPerQ;
    out.push(t);
  });
  if (extraAt != null) out.push(1000 + extraAt * msPerQ);
  return out.sort((a, b) => a - b);
}
test('istek-6 Aşama 2: dokunarak ritim değerlendirmesi (göreli tempo, eşleme, açıklamalar)', () => {
  const R = C.DEFAULT_CONFIG.RHYTHM, TX = C.DEFAULT_CONFIG.TEXTS.RHYTHM;
  const mk = (meter, pats, tempo = 80) => P.rhythmFromPatterns(pats, meter, { tempo });
  const rh = mk('4/4', ['1 .5 .5 1 1', '1.5 .5 1 1', '1 1 r1 1', '2 2']);
  const run = (taps, r = rh) => { const s = P.scoreRhythmTaps(r, taps, R); return { s, fb: P.rhythmFeedback(s, TX, R, r) }; };
  // Kusursuz
  let { s, fb } = run(tapsFor(rh));
  assert.equal(s.total, 100);
  assert.ok([TX.praise.a, TX.praise.b].includes(fb[0]), fb.join(' | '));
  // Tümü %20 hızlı: ceza yok, yalnız tempo oranı
  ({ s, fb } = run(tapsFor(rh, { msPerQ: 0.8 * 60000 / 80 })));
  assert.equal(s.total, 100, 'genel hız cezasız');
  assert.ok(Math.abs(s.tempoRatio - 0.8) < 0.02, `tempo oranı ${s.tempoRatio}`);
  // Çok yavaş: yalnız bilgi cümlesi
  ({ s, fb } = run(tapsFor(rh, { msPerQ: 1.6 * 60000 / 80 })));
  assert.equal(s.total, 100);
  assert.ok(fb.includes(TX.tempoSlow), fb.join(' | '));
  // ±%15 rastgele kayma: yüksek puan (birkaç tohum)
  for (const seed of [1, 2, 3, 4, 5]) {
    ({ s } = run(tapsFor(rh, { jitter: 0.15, seed })));
    assert.ok(s.total >= 85, `±%15 kayma → ${s.total} (tohum ${seed})`);
    assert.equal(s.missed.length + s.extra, 0);
  }
  // Noktalı ritim eşit vurulmuş: 2. ölçüdeki 1,5 + 0,5 → 1 + 1
  const dot = rh.notes.findIndex((n) => n.measure === 1 && n.dur === 1.5);
  ({ s, fb } = run(tapsFor(rh, { move: { [dot + 1]: -0.5 } })));
  assert.ok(fb.includes(TX.dottedEven), fb.join(' | '));
  assert.ok(s.total < 100 && s.total >= 80, `noktalı eşit → ${s.total}`);
  // Sus atlanmış (erken giriş): 3. ölçüdeki sustan sonraki vuruş bir dörtlük erken
  const afterRest = rh.notes.findIndex((n) => n.measure === 2 && n.local === 3);
  ({ s, fb } = run(tapsFor(rh, { move: { [afterRest]: -1 } })));
  assert.ok(fb.includes(TX.restEarly.replace('{m}', '3')), fb.join(' | '));
  // Bir vuruş eksik: tek hata ritmi sıfırlamaz
  ({ s, fb } = run(tapsFor(rh, { skip: 5 })));
  assert.deepEqual(s.missed, [5]);
  assert.ok(fb.includes(TX.missed.replace('{n}', '6')), fb.join(' | '));
  assert.ok(s.total >= 80 && s.total < 100, `bir eksik → ${s.total}`);
  // Bir vuruş fazla
  ({ s, fb } = run(tapsFor(rh, { extraAt: 2.25 })));
  assert.equal(s.extra, 1);
  assert.equal(s.total, 100 - R.EXTRA_PENALTY);
  assert.ok(fb.includes(TX.extra), fb.join(' | '));
  // İlk vuruş atlanmış ve %20 hızlı: eşleme yine doğru
  ({ s } = run(tapsFor(rh, { skip: 0, msPerQ: 0.8 * 60000 / 80 })));
  assert.deepEqual(s.missed, [0]);
  // Hiç vuruş yok
  ({ s, fb } = run([]));
  assert.ok(s.nothing && s.total === 0 && fb[0] === TX.nothing);
  // Hızlanma eğilimi
  const accel = tapsFor(rh).map((t, k, a) => 1000 + (t - 1000) * (1 - 0.25 * (t - 1000) / (a.at(-1) - 1000)));
  ({ s, fb } = run(accel));
  assert.ok(fb.includes(TX.faster), fb.join(' | '));
  // Bağ: 6/8 ve bağlı nota (bağ tek vuruş; süresi sonraki vuruşa yansır)
  const tie = mk('4/4', ['1 1 1 1_', '2 2']);
  assert.equal(tie.notes.length, 5, 'bağlı nota tek vuruş');
  ({ s } = run(tapsFor(tie), tie));
  assert.equal(s.total, 100);
  ({ s, fb } = run(tapsFor(tie, { move: { 4: -1 } }), tie));
  assert.ok(fb.includes(TX.tieShort.replace('{m}', '1')), fb.join(' | '));
  const r68 = mk('6/8', ['1 .5 1 .5', '.5 .5 .5 1.5'], 70);
  ({ s } = run(tapsFor(r68, { jitter: 0.1 }), r68));
  assert.ok(s.total >= 90, `6/8 → ${s.total}`);
  // Zorlanılan konular ve en sık hata
  const w = P.rhythmWeakResults(rh, P.scoreRhythmTaps(rh, tapsFor(rh, { move: { [dot + 1]: -0.5 } }), R), R);
  assert.deepEqual(w.find((x) => x.rkey === 'ritim:nokta'), { rkey: 'ritim:nokta', ok: false });
  assert.ok(w.find((x) => x.rkey === 'ritim:sus').ok);
  assert.equal(P.rhythmMainIssue([P.scoreRhythmTaps(rh, tapsFor(rh, { skip: 5 }), R)]), 'atlama');
});

test('istek-6 Aşama 3: özel sınavda ritim, zorlanılan ritim konuları, geçmiş kaydı', () => {
  const D = C.DEFAULT_CONFIG;
  // Özel sınav: varsayılan, eski kayıt (rhythm yok), oturum ayarı
  const ex = P.defaultCustomExam(D);
  assert.deepEqual(ex.rhythm, { count: 0, level: 'orta', playCount: 1, tempoMin: 70, tempoMax: 90, tolerance: 'orta' });
  const old = P.normalizeCustomExam({ name: 'eski', counts: { single: 1, double: 0, triple: 0 } }, D);
  assert.deepEqual(old.rhythm, ex.rhythm, 'eski kayıt varsayılanla tamamlanır');
  const n = P.normalizeCustomExam({ ...ex, rhythm: { count: 4, level: 'ileri', playCount: 2, tempoMin: 85, tempoMax: 105, tolerance: 'siki' } }, D);
  const cfg = P.customExamToConfig(n, D);
  assert.deepEqual([cfg.RHYTHM.EXAM_COUNT, cfg.RHYTHM.EXAM_LEVEL, cfg.RHYTHM.EXAM_PLAY_COUNT, cfg.RHYTHM.TEMPO_MIN, cfg.RHYTHM.RHYTHM_FULL], [4, 'ileri', 2, 85, 0.15]);
  assert.deepEqual(P.validateConfig(cfg), []);
  assert.equal(P.normalizeCustomExam({ ...ex, rhythm: { count: 99, level: 'x', tolerance: 'y' } }, D).rhythm.count, 20);
  // Açık mı: yeni tema + ENABLED
  assert.equal(P.rhythmEnabled(D), false);
  assert.equal(P.rhythmEnabled(P.deepMerge(D, { RHYTHM: { ENABLED: true } })), false, 'klasik temada kapalı');
  assert.equal(P.rhythmEnabled(P.deepMerge(D, { RHYTHM: { ENABLED: true }, UI: { THEME: 'yeni' } })), true);
  // Zorlanılan konular: ritim öğeleri eklenir, art arda başarıyla çıkar; ses/aralık soruları etkilenmez
  let st = P.updateWeak(null, [{ rkey: 'ritim:nokta', ok: false }, { rkey: 'ritim:sus', ok: true }], D);
  assert.deepEqual(Object.keys(st.items), ['ritim:nokta']);
  const it = P.weakItems(st);
  assert.deepEqual([it[0].kind, it[0].label], ['rhythm', D.TEXTS.RHYTHM.weakDotted]);
  assert.equal(P.weakItems(st, ['single', 'double', 'triple']).length, 0, 'alıştırmalara karışmaz');
  assert.deepEqual(P.normalizeWeak(st), st, 'kayıt süzgecinden geçer');
  for (let k = 0; k < D.WEAK.CLEAR_STREAK; k++) st = P.updateWeak(st, [{ rkey: 'ritim:nokta', ok: true }], D);
  assert.equal(Object.keys(st.items).length, 0);
  for (const f of P.RHYTHM_FEATURES) assert.ok(P.weakLabel(`ritim:${f}`).length > 2);
  // Geçmiş kaydı
  const h = P.makeRhythmHistoryEntry({ results: [{ total: 90, issue: 'nokta', tries: 2 }, { total: 70, issue: 'nokta' }], startedAt: 1000, finishedAt: 31000, level: 'orta' });
  assert.deepEqual([h.mode, h.score, h.answered, h.rhythm.tries, h.rhythm.issue], ['ritim', 80, 2, 3, 'nokta']);
  assert.match(P.historyLine(h), /Ritim · 2 ritim · 80\/100$/);
  assert.equal(P.bestExam([h]), null);
  assert.equal(P.normalizeHistory([h]).length, 1);
});

test('istek-7 Aşama 3: ezgi perde toleransı sarı bandı izler (30 sent tam, 50 sent kısmi; v1 ve v2)', () => {
  const D = C.DEFAULT_CONFIG, M = P.melodyCfg(D);
  assert.equal(D.MELODY.PITCH_FULL_CENTS, 0, 'varsayılan: sarı bandı izle');
  assert.equal(M.PITCH_FULL_CENTS, D.WARNING_CENTS);
  assert.equal(P.melodyPitchScore(30, M), 1, '30 sent tam puan');
  const half = P.melodyPitchScore(50, M);
  assert.ok(half > 0 && half < 1, `50 sent kısmi (${half})`);
  assert.equal(P.melodyPitchScore(61, M), 0);
  // Sarı bant değişince birlikte değişir; geliştirici sabit sayı da girebilir
  assert.equal(P.melodyCfg(P.deepMerge(D, { WARNING_CENTS: 45 })).PITCH_FULL_CENTS, 45);
  assert.equal(P.melodyCfg(P.deepMerge(D, { MELODY: { PITCH_FULL_CENTS: 20 } })).PITCH_FULL_CENTS, 20);
  assert.deepEqual(P.validateConfig(D), []);
  assert.match(P.validateConfig(P.deepMerge(D, { MELODY: { PITCH_PARTIAL_CENTS: 30 } })).join(), /PITCH_PARTIAL_CENTS/);
  // Ezgide uygulanışı: her nota 30 sent tiz söylenmiş → perde tam (v1 ve v2)
  const sing = (mel, cents) => mel.notes.map((n, i) => ({ start: 1000 + n.start * 600, end: 1000 + (n.start + n.dur) * 600 - 80, dur: n.dur * 600 - 80, midi: n.midi + cents / 100 }));
  const m1 = P.generateMelody({ level: 'orta', seed: 3 });
  assert.equal(P.scoreMelody(m1, sing(m1, 30), M).pitch, 100);
  const m2 = P.generateMelodyV2({ level: 'orta', seed: 3 });
  assert.equal(P.scoreMelodyV2(m2, sing(m2, 30), M).pitch, 100);
  const s50 = P.scoreMelodyV2(m2, sing(m2, 50), { ...M, INTERVAL_CREDIT: 0 });
  assert.ok(s50.pitch > 0 && s50.pitch < 100, `50 sent kısmi (${s50.pitch})`);
});

test('istek-7 Aşama 4: bir kez çalım, "Bir kez daha dinle" hakkı, eski EXAM_REPLAYS ayarı taşınır', () => {
  const D = C.DEFAULT_CONFIG;
  assert.deepEqual([D.MELODY.PLAY_COUNT, D.MELODY.REPLAYS, D.RHYTHM.PLAY_COUNT, D.RHYTHM.REPLAYS], [1, 1, 1, 1]);
  assert.ok(!('EXAM_REPLAYS' in D.MELODY) && !('EXAM_REPLAYS' in D.RHYTHM));
  // Eski kayıtlı ayar (ayarlar.json ya da kişisel): EXAM_REPLAYS → REPLAYS; uyarısız, geçerli
  const r = P.resolvePublished({ MELODY: { EXAM_REPLAYS: 2, PLAY_COUNT: 1 }, RHYTHM: { EXAM_REPLAYS: 0 } }, D);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.clean, { MELODY: { REPLAYS: 2, PLAY_COUNT: 1 }, RHYTHM: { REPLAYS: 0 } });
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(P.migrateOverrides({ MELODY: { EXAM_REPLAYS: 2, REPLAYS: 1 } }), { MELODY: { REPLAYS: 1 } }, 'yeni ad varsa o kalır');
  assert.match(P.validateConfig(P.deepMerge(D, { RHYTHM: { REPLAYS: 9 } })).join(), /RHYTHM\.REPLAYS/);
});

test('istek-7 Aşama 5: başlangıç biraz daha zor (ezgi 6–8 nota, 1–2 ölçüde sekizlik/noktalı; ritim en az bir LV1 öğesi)', () => {
  const D = P.deepMerge(C.DEFAULT_CONFIG, { MELODY: { ENGINE: 'v2' } });
  let withLeap4 = 0;
  for (let seed = 1; seed <= 400; seed++) {
    const m = P.generateMelodyV2({ level: 'baslangic', seed, cfg: D });
    assert.equal(m.engine, 'v2', `${seed}: v2 kurallarıyla üretildi (geri dönüş yok)`);
    assert.equal(m.measures, 2);
    assert.ok(m.notes.length >= 6 && m.notes.length <= 8, `${seed}: ${m.notes.length} nota`);
    assert.ok(!m.rests.length && m.notes.every((n) => !n.parts && n.dur >= 0.5 && n.dur !== 0.75), `${seed}: sus, bağ, onaltılık yok`);
    const lv1 = [0, 1].filter((k) => m.notes.some((n) => n.measure === k && n.dur === 0.5));
    assert.ok(lv1.length >= 1 && lv1.length <= 2, `${seed}: 1–2 ölçüde sekizlik çifti / noktalı dörtlük + sekizlik`);
    for (let i = 1; i < m.notes.length; i++) {
      const steps = Math.abs(m.notes[i].degree - m.notes[i - 1].degree);
      assert.ok(steps <= 3, `${seed}: sıçrama ≤ 4'lü`);
      if (steps === 3) withLeap4++;
    }
  }
  assert.ok(withLeap4 > 20, `4'lü sıçrama kullanılıyor (${withLeap4})`);
  // Orta ve ileri değişmedi
  assert.deepEqual(D.MELODY.V2.LEVELS.orta.NOTES, [8, 10]);
  assert.deepEqual(D.RHYTHM.LEVELS.orta, { MEASURES: 2, METERS: ['4/4', '3/4', '6/8'], LV: 1 });
  assert.match(P.validateConfig(P.deepMerge(D, { RHYTHM: { LEVELS: { baslangic: { MIX: { LV: 3, MIN: 2, MAX: 1 } } } } })).join(), /baslangic\.MIX/);
});
