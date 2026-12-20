// Solfej Lab — gerçek Chromium (headless) uçtan uca testi
//  Çalıştırma: bir kez `npm install` ve `npx playwright install chromium`, sonra `npm run e2e`
//  Tek senaryo: `ONLY=A npm run e2e` (R ritim tekrarı; V ritim ekran görüntüleri → docs/tasarim/sonuc-4/) (A tam sınav · B Tone/VexFlow taklidi · C sınav provası · D telefon · E zorlanan şarkıcı
//               · F 6 sn −60 sent pes, sonra düzeltme · G arayüz adlarını sayfada düzenleme · H bölümler, menü, duraklatma · I görünüm seçici · J kendi sınavın · K alıştırma · L kısayollar · M telefon/tablet
//               · O düzen, koyu mod, görünür düzeltmeler (istek-4 A) · Y yeni tema · Z kullanıcı sitesi (klasik) parmak izi · N iki site: kullanıcı sitesinde geliştirici sekmeleri yok, ayarlar.json uygulanıyor; geliştiricide yayın ayarları)
//  • A–M geliştirici sitesinde (gelistirici/index.html) çalışır: ayar paneli, ad düzenleme ve konsol API'si orada.
//    A (tam sınav) ve K (alıştırma) ayrıca kullanıcı sitesinde de çalışır; orada hızlandırma (FAST) ayarlar.json ile verilir,
//    yalnız geliştiriciye özgü adımlar (ayarlar paneli, solfejLab) atlanır; ekran görüntüleri u-e2e-*.png.
//  • Sayfa localhost'tan sunulur (güvenli bağlam → getUserMedia).
//  • Mikrofon = "sanal şarkıcı": o anki hedef sesi (+9 sent tiz) söyleyen osilatör → MediaStream.
//  • CDN'ler: senaryo 'offline' → hepsi engellenir (yedek yollar); 'stub' → Tone.js / VexFlow taklitleri.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { makeDevPage } from '../scripts/build-dev.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, '.screenshots');
fs.mkdirSync(OUT, { recursive: true });
const HTML = fs.readFileSync(process.argv[2] || path.join(HERE, '..', 'index.html'), 'utf8');
const T0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - T0) / 1000).toFixed(1).padStart(5)}s]`, ...a);

// index.html + proje dosyaları (css/, js/) — ES modülleri doğru içerik türüyle sunulmalı
const ROOT = path.resolve(HERE, '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json' };
const served = [];
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  served.push(req.url);
  if (p === '/' || p === '/index.html') { res.writeHead(200, { 'content-type': TYPES['.html'] }); res.end(HTML); return; }
  if (p === '/gelistirici/' || p === '/gelistirici/index.html') { res.writeHead(200, { 'content-type': TYPES['.html'] }); res.end(makeDevPage(HTML)); return; }
  const file = path.resolve(ROOT, '.' + p);
  if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const USER_BASE = `http://127.0.0.1:${server.address().port}/index.html`;               // kullanıcı sitesi
const BASE = `http://127.0.0.1:${server.address().port}/gelistirici/index.html`;          // geliştirici sitesi (A–M)

const SINGER = `(() => {
  const S = window.__singer = { bias: 9, jitter: 3, reactMs: 120, level: 0.3, octave: {}, silent: new Set(), wrongFirst: {}, delay: {}, enabled: true, practiceOctave: 0,
    melody: { jitter: 0.15, cents: 8, skip: -1, speed: 1, startMs: 400, octave: 0, fillRest: false, shiftAt: -1, shiftCents: 0 } };
  navigator.mediaDevices.getUserMedia = async () => {
    const ctx = new AudioContext();
    try { await ctx.resume(); } catch {}
    const osc = ctx.createOscillator(); osc.type = 'sawtooth';
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1500;
    const g = ctx.createGain(); g.gain.value = 0;
    const dest = ctx.createMediaStreamDestination();
    osc.connect(lp).connect(g).connect(dest); osc.start();
    let listenStart = 0, lastKey = '';
    setInterval(() => {
      const d = window.__dbg;
      const mute = () => g.gain.setTargetAtTime(0, ctx.currentTime, 0.01);
      if (!d || !S.enabled) return mute();
      // Ezgi (istek-4 B5): melodiyi kendi temposunda söyler; notalara ±jitter vuruş kayması, hafif perde sapması, istenirse bir notayı atlar
      const ez = d.ezgi;
      if (ez && ez.phase === 'listening' && ez.mel) {
        const M = S.melody, mel = ez.mel, key = mel.title + '|' + ez.index + '|' + ez.t0;
        if (S._mk !== key) { S._mk = key; S._mj = mel.notes.map(() => (Math.random() * 2 - 1) * M.jitter); S._mc = mel.notes.map(() => (Math.random() * 2 - 1) * M.cents); }
        const msPerQ = 60000 / mel.tempo / mel.beat * M.speed, beatMs = msPerQ * mel.beat;
        const t = performance.now() - ez.t0 - M.startMs;
        const on = (k) => mel.notes[k].start * msPerQ + S._mj[k] * beatMs;
        let k = -1;
        for (let i = 0; i < mel.notes.length; i++) if (t >= on(i)) k = i;
        if (k < 0 || k === M.skip) return mute();
        // "na" arası kısa boşluk; v2'de sus varsa nota kendi süresinde biter (fillRest: sus yerine uzatır)
        const n = mel.notes[k], gap = Math.min(90, 0.3 * n.dur * msPerQ);
        const restAfter = (mel.rests || []).some((r) => Math.abs(r.start - (n.start + n.dur)) < 1e-6);
        const own = restAfter && !M.fillRest ? (n.start + n.dur) * msPerQ + S._mj[k] * beatMs : Infinity;
        const end = k + 1 < mel.notes.length ? Math.min(on(k + 1), own) - gap : on(k) + n.dur * msPerQ * 0.9;
        if (t > end) return mute();
        const drift = M.shiftAt >= 0 && k >= M.shiftAt ? M.shiftCents : 0;   // v2: bir notadan sonra topluca kayma
        osc.frequency.setTargetAtTime(n.freq * Math.pow(2, M.octave + (S._mc[k] + drift) / 1200), ctx.currentTime, 0.006);
        g.gain.setTargetAtTime(S.level, ctx.currentTime, 0.008);
        return;
      }
      const st = d.state, ex = d.exercise, sess = d.session, qi = sess ? sess.index : -1;
      const key = st + '|' + qi + '|' + (ex && ex.index);
      if (key !== lastKey) { lastKey = key; listenStart = performance.now(); }
      if (st !== 'LISTENING' || !ex || !ex.current || S.silent.has(qi)) return mute();
      const since = performance.now() - listenStart;
      if (since < S.reactMs + (S.delay[qi] || 0)) return mute();
      let target = ex.current.freq;
      const wf = S.wrongFirst[qi];
      if (wf && ex.index === wf.note && since < S.reactMs + wf.ms) target = ex.notes[wf.note - 1].freq;
      const oct = qi === -1 ? S.practiceOctave : (S.octave[qi] || 0);
      const cents = S.bias + (Math.random() - 0.5) * 2 * S.jitter;
      osc.frequency.setTargetAtTime(target * Math.pow(2, oct + cents / 1200), ctx.currentTime, 0.006);
      g.gain.setTargetAtTime(S.level, ctx.currentTime, 0.008);
    }, 12);
    return dest.stream;
  };
})();`;

const TONE_STUB = `window.__toneCalls = [];
window.Tone = {
  setContext(c) { window.__toneCalls.push(['setContext', c instanceof AudioContext]); },
  Sampler: class {
    constructor(o) { this.o = o; this.volume = { value: 0 }; window.__toneCalls.push(['Sampler', Object.keys(o.urls), o.baseUrl, o.release]); setTimeout(() => o.onload && o.onload(), 40); }
    toDestination() { window.__toneCalls.push(['toDestination']); return this; }
    triggerAttackRelease(notes, dur, time, vel) { window.__toneCalls.push(['tar', notes, dur, time, vel]); }
    releaseAll() { window.__toneCalls.push(['releaseAll']); }
    dispose() {}
  },
};`;

const VEX_STUB = `(() => {
  const calls = window.__vexCalls = [];
  const NS = 'http://www.w3.org/2000/svg';
  class Renderer { constructor(el, b) { this.svg = document.createElementNS(NS, 'svg'); el.appendChild(this.svg); calls.push(['Renderer', b]); }
    resize(w, h) { this.svg.setAttribute('width', w); this.svg.setAttribute('height', h); this.svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h); return this; }
    getContext() { return { svg: this.svg }; } }
  Renderer.Backends = { CANVAS: 1, SVG: 2 };
  class Stave { constructor(x, y, w) { Object.assign(this, { x, y, w }); } addClef(c) { this.clef = c; return this; } setContext(ctx) { this.ctx = ctx; return this; }
    draw() { for (let i = 0; i < 5; i++) { const l = document.createElementNS(NS, 'line'); l.setAttribute('x1', this.x); l.setAttribute('x2', this.x + this.w); l.setAttribute('y1', this.y + 30 + i * 10); l.setAttribute('y2', this.y + 30 + i * 10); l.setAttribute('stroke', '#333'); this.ctx.svg.appendChild(l); } calls.push(['Stave', this.clef]); return this; } }
  class StaveConnector { setType(t) { calls.push(['conn', t]); return this; } setContext() { return this; } draw() { return this; } }
  StaveConnector.type = { SINGLE_RIGHT: 0, SINGLE_LEFT: 1, SINGLE: 1, DOUBLE: 2, BRACE: 3, BRACKET: 4 };
  class Accidental { constructor(t) { if (!['#', '##', 'b', 'bb', 'n'].includes(t)) throw new Error('bad acc ' + t); this.t = t; } setStyle(s) { this.style = s; return this; } }
  class StaveNote { constructor(o) { if (!o.keys?.length || !o.duration) throw new Error('keys/duration'); for (const k of o.keys) if (!/^[a-g](#|##|b|bb)?\\/\\d$/.test(k)) throw new Error('bad key ' + k); this.o = o; this.styles = {}; calls.push(['StaveNote', o.clef, o.keys.join(' ')]); }
    addModifier(m, i) { if (!(m instanceof Accidental) || typeof i !== 'number' || i >= this.o.keys.length) throw new Error('addModifier(mod, index)'); calls.push(['acc', m.t, i]); return this; }
    setKeyStyle(i, s) { this.styles[i] = s.fillStyle; calls.push(['style', i, s.fillStyle]); return this; } }
  class GhostNote { constructor(o) { this.ghost = true; } }
  class Voice { constructor(t) { this.t = t; } setMode(m) { this.mode = m; return this; } addTickables(n) { this.notes = n; return this; }
    draw(ctx, stave) { for (const n of this.notes) { if (n.ghost) continue; n.o.keys.forEach((k, i) => { const e = document.createElementNS(NS, 'ellipse'); e.setAttribute('cx', stave.x + stave.w / 2); e.setAttribute('cy', stave.y + 60 - i * 5); e.setAttribute('rx', 7); e.setAttribute('ry', 5); e.setAttribute('fill', n.styles[i] || '#111'); ctx.svg.appendChild(e); }); } calls.push(['draw', stave.clef]); return this; } }
  Voice.Mode = { STRICT: 1, SOFT: 2, FULL: 3 };
  class Formatter { joinVoices() { return this; } format(v, w) { calls.push(['format', v.length, w]); return this; } }
  window.Vex = { Flow: { Renderer, Stave, StaveConnector, Accidental, StaveNote, GhostNote, Voice, Formatter } };
})();`;

const ONLY = process.env.ONLY || '';
const run = (k) => !ONLY || ONLY.includes(k);
const FAST = { AUDIO: { CHORD_DURATION_S: 0.5, LISTEN_DELAY_MS: 120, VERIFIED_HOLD_MS: 150 }, EXAM: { NEXT_QUESTION_DELAY_MS: 250 } };

const browser = await chromium.launch({
  args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
});

async function openPage(scenario, overrides, { width = 980, height = 1400, hash = 'sinav', device = null, site = 'dev', published = null, theme = null, mobileFix = false, melody = false, engine = 'v1', seed = 4242, rhythm = false, duzen = false } = {}) {
  const pre = site === 'dev' ? 'solfejlab.dev.' : 'solfejlab.';   // geliştirici sitesi kendi hafıza önekini kullanır
  // Geliştirici sitesinin varsayılanı yeni tema; eski senaryolar (A–M) klasik temayla açılır, theme: 'yeni' ile yeni tema
  if (site === 'dev') overrides = { ...(overrides || {}), UI: { ...(overrides?.UI || {}), THEME: theme || 'klasik' } };
  // Geliştiricide mobil ses düzeltmeleri varsayılan açık; eski senaryolar kapalı açar (mobileFix: true ile açık)
  // Yeni temalı geliştirici senaryolarında sınavın ezgi bölümü varsayılan kapalı (melody: true ile açık; P senaryosu)
  if (site === 'dev' && theme === 'yeni' && !melody) overrides = { ...overrides, MELODY: { EXAM_COUNT: 0, ...(overrides?.MELODY || {}) } };
  // Geliştiricide Ezgi v2 varsayılan; eski senaryolar v1 açar (engine: 'v2' ile v2)
  if (site === 'dev' && !overrides?.MELODY?.ENGINE) overrides = { ...overrides, MELODY: { ...(overrides?.MELODY || {}), ENGINE: engine } };
  // Geliştiricide ritim tekrarı varsayılan açık (istek-6); eski senaryolar kapalı açar (rhythm: true ile açık)
  // Geliştiricide sade menü ve tam genişlik (istek-7) varsayılan açık; eski senaryolar kapalı açar (duzen: true ile açık)
  if (site === 'dev' && !duzen) overrides = { ...overrides, UI: { ...(overrides?.UI || {}), YENI_DUZEN: false } };
  if (site === 'dev' && !rhythm) overrides = { ...overrides, RHYTHM: { ...(overrides?.RHYTHM || {}), ENABLED: false } };
  if (site === 'dev' && !mobileFix) overrides = { ...overrides, AUDIO: { ...(overrides?.AUDIO || {}), MOBILE_FIX: false } };
  const context = await browser.newContext(device ? { ...device, permissions: ['microphone'] } : { viewport: { width, height }, permissions: ['microphone'] });
  await context.addInitScript(SINGER);
  // Hafıza anahtarı: geliştirici sitesinde 'solfejlab.dev.' öneki (testler iki sitede de aynı kodla okur)
  await context.addInitScript(`window.__key = (k) => (window.SOLFEJ_APP_MODE === 'gelistirici' ? 'solfejlab.dev.' : 'solfejlab.') + k;`);
  await context.addInitScript(`(() => { try { if (!sessionStorage.getItem('__init')) { sessionStorage.setItem('__init', '1'); localStorage.clear(); ${overrides ? `localStorage.setItem('${pre}config.v1', ${JSON.stringify(JSON.stringify(overrides))});` : ''} } } catch (e) {} })();`);
  const requests = [];
  await context.route(/cdn\.jsdelivr\.net|unpkg\.com|esm\.sh|tonejs\.github\.io|fonts\.googleapis\.com|fonts\.gstatic\.com/, (route) => {
    const url = route.request().url();
    requests.push(url);
    if (scenario === 'stub' && /tone@/.test(url)) return route.fulfill({ status: 200, contentType: 'application/javascript', body: TONE_STUB });
    if (scenario === 'stub' && /vexflow@/.test(url)) return route.fulfill({ status: 200, contentType: 'application/javascript', body: VEX_STUB });
    return route.abort();
  });
  // ayarlar.json: published verilirse o içerik (metin ya da nesne), verilmezse boş {} — testler depodaki yayın ayarlarından bağımsız
  // (depodaki dosyayı birim testi denetler; yayındaki ayarlar değişince uçtan uca beklentiler bozulmasın)
  if (published == null) published = {};
  await context.route(/\/ayarlar\.json(\?|$)/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: typeof published === 'string' ? published : JSON.stringify(published) }));
  const page = await context.newPage();
  const consoleMsgs = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) consoleMsgs.push(`${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => consoleMsgs.push(`PAGEERROR: ${e.message}`));
  await page.goto(`${site === 'dev' ? BASE : USER_BASE}?debug&seed=${seed}${hash ? '#' + hash : ''}`);   // varsayılan: doğrudan Sınav bölümü
  await page.waitForFunction((dev) => window.__dbg && (!dev || window.solfejLab), site === 'dev');
  return { context, page, consoleMsgs, requests };
}
const snap = (page) => page.evaluate(() => {
  const d = window.__dbg, g = (id) => document.getElementById(id);
  return {
    state: d.state, q: d.session ? d.session.index : -1, note: d.exercise.index, nNotes: d.exercise.notes.length,
    status: g('statusLine').textContent, alert: g('alert').hidden ? '' : g('alert').textContent, notice: g('notice').hidden ? '' : g('notice').textContent,
    engine: g('engineChipText').textContent, det: g('detChip').textContent, mic: g('micChipText').textContent,
    names: [...document.querySelectorAll('.note .name')].map((n) => n.textContent).join(' '),
    noteStates: [...document.querySelectorAll('.note')].map((n) => n.dataset.state).join(','),
  };
});
/** Bölüme git (adres çubuğu → menüdeki gibi) */
async function go(page, key) { await page.evaluate((k) => { location.hash = k; }, key); await page.waitForFunction((k) => !document.querySelector(`main > .section[data-sec="${k}"]`)?.hidden || k === 'kendi-sinavim', key); }
async function waitFor(page, fn, arg, timeout = 30000) { await page.waitForFunction(fn, arg, { timeout, polling: 50 }); }

// ═══ SENARYO A: CDN'ler kapalı → yedek ses (sentez) + YIN; tam sınav ═══
async function scenarioA(site = 'dev', theme = null) {
  const dev = site === 'dev', pfx = (dev ? '' : 'u-') + (theme === 'yeni' ? 'y-' : '');   // ekran görüntüleri: u- kullanıcı sitesi, y- yeni tema
  log(`A) çevrimdışı CDN senaryosu · ${dev ? 'geliştirici' : 'kullanıcı'} sitesi · tema ${theme || 'klasik'}`);
  // Kullanıcı sitesinde tarayıcıda yalnız kişisel ayarlar saklanır: hızlandırma (FAST) yayın ayarı olarak (ayarlar.json) verilir
  const { context, page, consoleMsgs, requests } = await openPage('offline', dev ? FAST : null, dev ? { theme, ...(theme === 'yeni' ? { width: 1280 } : {}) } : { site: 'user', published: FAST });   // yeni tema masaüstünde (dar ekran: Y)
  if (!dev) assert.equal(await page.evaluate(() => typeof window.solfejLab), 'undefined');
  await page.waitForFunction(() => window.__dbg.piano.state === 'failed', null, { timeout: 20000 });
  let s = await snap(page);
  log('başlangıç:', JSON.stringify(s));
  assert.equal(s.state, 'IDLE');
  assert.match(s.engine, /sentez/);
  assert.match(await page.textContent('#examInfo'), /15 soru · 5 tek ses, 5 iki ses, 5 üç ses/);
  assert.match(await page.textContent('#subLine'), /±20 sent içinde 0,25 saniye/);
  await page.screenshot({ path: `${OUT}/${pfx}e2e-1-idle.png`, fullPage: true });

  // Şarkıcı senaryosu: soru 2 (index 1) oktav aşağı; soru 4 (index 3) sessiz → geç; soru 7 (index 6) ikinci seste
  // önce ilk sesi tutar (kilit testi); soru 9 (index 8) bir kez tekrar çalınır.
  await page.evaluate(() => { const S = window.__singer; S.octave[1] = -1; S.silent.add(3); S.wrongFirst[6] = { note: 1, ms: 700 }; });
  await page.click('#startBtn');
  log('▶ Teste Başla');
  const seen = new Set();
  let midShot = false;
  const deadline = Date.now() + 150000;
  while (Date.now() < deadline) {
    s = await snap(page);
    if (s.alert) throw new Error('UYARI: ' + s.alert);
    const key = `${s.state}|${s.q}|${s.note}`;
    if (!seen.has(key)) {
      seen.add(key);
      if (s.state === 'PLAYING' && s.note === 0) log(`soru ${s.q + 1}: ${s.nNotes} ses · kutular "${s.names}"`);
    }
    if (s.state === 'LISTENING' && s.q === 3 && !seen.has('skip')) {
      await page.waitForTimeout(1200);
      seen.add('skip');
      assert.equal(await page.isDisabled('#skipBtn'), false);
      await page.click('#skipBtn');
      log('soru 4: sessiz → ⏭ Soruyu Geç');
    }
    if (s.state === 'LISTENING' && s.q === 8 && !seen.has('replay')) {
      seen.add('replay');
      await page.click('#examReplayBtn');
      log('soru 9: ↻ Tekrar Çal');
    }
    if (!midShot && s.state === 'LISTENING' && s.q === 10 && s.note === 1) {
      await page.waitForTimeout(260);
      midShot = true;
      await page.screenshot({ path: `${OUT}/${pfx}e2e-2-mid-question.png`, fullPage: true });
      const tunerText = await page.evaluate(() => ({ cents: document.getElementById('centsVal').textContent, zone: document.getElementById('tuner').dataset.zone, sustain: document.getElementById('sustainText').textContent, pts: 0 }));
      log('soru 11 ikinci ses sırasında ibre:', JSON.stringify(tunerText));
    }
    if (s.state === 'SUMMARY') break;
    await page.waitForTimeout(40);
  }
  assert.equal(s.state, 'SUMMARY', 'sınav bitmeliydi');
  log('test bitti');

  const R = await page.evaluate(() => {
    const d = window.__dbg, sess = d.session, diag = d.diag;
    return {
      statuses: sess.results.map((r) => r.status),
      replays: sess.results.map((r) => r.replays),
      kinds: sess.questions.map((q) => q.kind),
      types: sess.questions.map((q) => q.type.id),
      titles: sess.questions.map((q) => q.title),
      q7note2: sess.results[6].noteResults[1].timeMs,
      q2: sess.results[1].noteResults.map((n) => ({ v: n.verified, near: n.near.n, bias: n.near.n ? n.near.sum / n.near.n : null })),
      score: diag.score, tendency: diag.overall.tendency, bias: diag.overall.biasCents, hardest: diag.hardest,
      byType: Object.fromEntries(Object.entries(diag.byType).map(([k, t]) => [k, { acc: t.accuracy, time: Math.round(t.meanTimeMs), bias: +t.biasCents.toFixed(1), diff: +t.difficulty.toFixed(2), rep: t.replaysPerQuestion }])),
      messages: diag.messages,
      history: JSON.parse(localStorage.getItem(window.__key('history.v1')) || '[]'),
      summaryVisible: !document.getElementById('summaryPanel').hidden,
      rows: document.querySelectorAll('#sumRows tr:not(.sub-row)').length, subRows: document.querySelectorAll('#sumRows tr.sub-row').length,
      inversions: sess.questions.filter((q) => q.kind === 'triple').map((q) => q.inversion),
      sumScore: document.getElementById('sumScore').textContent, sumTendency: document.getElementById('sumTendency').textContent,
      sumHardest: document.getElementById('sumHardest').textContent, segs: [...document.querySelectorAll('.seg')].map((x) => x.dataset.s).join(','),
      historyItems: document.querySelectorAll('#historyList li').length, chartBars: document.querySelectorAll('#historyChart .hc-bar').length,
    };
  });
  log('sorular:', R.types.join(' '));
  log('durumlar:', R.statuses.join(' '));
  log('teşhis:', JSON.stringify({ score: R.score, tendency: R.tendency, bias: R.bias?.toFixed(2), hardest: R.hardest, byType: R.byType }));
  log('yorumlar:\n   - ' + R.messages.join('\n   - '));
  assert.deepEqual(R.kinds, [...Array(5).fill('single'), ...Array(5).fill('double'), ...Array(5).fill('triple')]);
  assert.equal(R.statuses.filter((x) => x === 'done').length, 14);
  assert.equal(R.statuses[3], 'skipped');
  assert.ok(R.q2.every((n) => n.v), 'oktav aşağıdan söylenen soru doğrulanmalı');
  assert.ok(R.q7note2 >= 700, `kilit: yanlış ses tutulurken doğrulanmamalı (süre ${R.q7note2} ms)`);
  assert.equal(R.replays[8], 1);
  assert.equal(R.tendency, 'sharp');
  assert.ok(R.bias > 5 && R.bias < 13, `eğilim ≈ +9 sent olmalı: ${R.bias}`);
  assert.equal(R.score, 93.3);
  assert.equal(R.history.length, 1);
  assert.equal(R.history[0].score, 93.3);
  assert.equal(R.history[0].seed, 4242);
  assert.ok(R.summaryVisible && R.rows === 3, 'teşhis ekranı 3 ana satır');
  log('üç ses durumları:', R.inversions.join(' '), '· alt satır', R.subRows);
  assert.equal(R.subRows, new Set(R.inversions).size, 'üç ses: her durum için bir alt satır');
  assert.ok(R.titles.filter((t, i) => R.kinds[i] === 'triple').some((t) => /çevrim/.test(t)), 'seed 4242: en az bir çevrim');
  assert.equal(R.historyItems, 1);
  assert.equal(R.chartBars, 1);
  log('teşhis ekranı:', R.sumScore, '|', R.sumTendency, '|', R.sumHardest, '| şerit:', R.segs);
  await page.screenshot({ path: `${OUT}/${pfx}e2e-3-summary.png`, fullPage: true });
  const sum = await page.$('#summaryPanel');
  await sum.screenshot({ path: `${OUT}/${pfx}e2e-3b-summary-panel.png` });

  if (dev) {   // ── ayarlar paneli (Standart sınav, JSON) ve konsol API'si yalnız geliştirici sitesinde ──
  // Aynı tohum (seed) → aynı sorular (öğretmen aynı seti paylaşabilir)
  const same = await page.evaluate(() => JSON.stringify(window.solfejLab.generateSession(4242).map((q) => q.title)));
  assert.equal(same, JSON.stringify(R.titles));

  // ── Ayarlar paneli: tolerans 15, uygula → CONFIG + başlık + çip + localStorage ──
  await go(page, 'ayarlar');
  await page.fill('#set-TOLERANCE_CENTS', '15');
  await page.fill('#set-SUSTAIN_TIME_MS', '400');
  await page.uncheck('#settingsForm [data-path="INTERVAL_RULES.POOL"] input[value="A4"]');
  await page.click('#applySettings');
  const afterApply = await page.evaluate(() => ({
    tol: window.solfejLab.CONFIG.TOLERANCE_CENTS, sus: window.solfejLab.CONFIG.SUSTAIN_TIME_MS, pool: window.solfejLab.CONFIG.INTERVAL_RULES.POOL.join(','),
    msg: document.getElementById('settingsMsg').textContent, chip: !document.getElementById('cfgChip').hidden,
    stored: localStorage.getItem('solfejlab.dev.config.v1'), sub: document.getElementById('subLine').textContent,
    ticks: [...document.querySelectorAll('#ticks .tick')].map((t) => t.textContent).join(' '),
  }));
  log('ayar uygulandı:', JSON.stringify(afterApply));
  assert.equal(afterApply.tol, 15);
  assert.equal(afterApply.sus, 400);
  assert.ok(!afterApply.pool.includes('A4'));
  assert.ok(afterApply.chip);
  assert.match(afterApply.sub, /±15 sent içinde 0,40 saniye/);
  assert.match(afterApply.ticks, /−15/);
  await page.screenshot({ path: `${OUT}/${pfx}e2e-4-settings.png`, fullPage: true });
  // Geçersiz: tolerans > uyarı bandı → reddedilmeli
  await page.fill('#set-TOLERANCE_CENTS', '60');
  await page.click('#applySettings');
  const rej = await page.evaluate(() => ({ msg: document.getElementById('settingsMsg').textContent, err: document.getElementById('settingsMsg').classList.contains('err'), tol: window.solfejLab.CONFIG.TOLERANCE_CENTS }));
  log('geçersiz ayar:', JSON.stringify(rej));
  assert.ok(rej.err && rej.tol === 15);
  // JSON: dar register → reddedilmeli; bozuk JSON → hata
  await page.click('#settingsPanel [data-tab="adv"].tab');   // JSON: Gelişmiş sekmesi
  await page.fill('#jsonArea', '{"REGISTER":{"minMidi":60,"maxMidi":64}}');
  await page.click('#jsonApply');
  assert.match(await page.textContent('#settingsMsg'), /çok dar|Uygulanmadı/);
  await page.fill('#jsonArea', '{bozuk');
  await page.click('#jsonApply');
  assert.match(await page.textContent('#settingsMsg'), /JSON okunamadı/);
  // Ön ayar "Sıkı" → forma yüklenir → uygula
  await page.click('#settingsPanel [data-tab="std"].tab');
  await page.selectOption('#presetSelect', 'siki');
  await page.click('#applySettings');
  assert.equal(await page.evaluate(() => window.solfejLab.CONFIG.TOLERANCE_CENTS), 10);
  // Varsayılana dön
  await page.click('#resetSettings');
  const reset = await page.evaluate(() => ({ tol: window.solfejLab.CONFIG.TOLERANCE_CENTS, stored: localStorage.getItem('solfejlab.dev.config.v1'), chip: !document.getElementById('cfgChip').hidden, json: document.getElementById('jsonArea').value }));
  log('varsayılana dönüldü:', JSON.stringify(reset));
  assert.equal(reset.tol, 20);
  assert.equal(reset.stored, null);
  assert.equal(reset.chip, false);
  // Geliştirici sitesinde "Varsayılana dön" yayın ayarlarına döner (temada varsayılan yeni): senaryonun temasına geri dön
  await page.evaluate((t) => window.solfejLab.setConfig({ UI: { THEME: t } }), theme || 'klasik');

  // ── Porte görünümü varsayılan açık; ayrı VexFlow paneli varsayılan gizli ──
  await go(page, 'sinav');
  assert.equal(await page.evaluate(() => window.__dbg.viewMode), 'staff+graph', 'görünüm varsayılanı Porte + grafik');
  assert.equal(await page.isHidden('#staffPanel'), true, 'VexFlow paneli varsayılan gizli');
  // ── VexFlow paneli açılır ama yüklenemez → anlaşılır mesaj, uygulama çalışmaya devam eder ──
  await page.evaluate(() => window.solfejLab.setConfig({ UI: { VEXFLOW_PANEL: true } }));
  await page.waitForFunction(() => /yüklenemedi/.test(document.getElementById('staffMsg').textContent), null, { timeout: 20000 });
  log('porte (CDN kapalı):', await page.textContent('#staffMsg'));
  }

  // ── Yeniden yükleme: geçmiş korunur ──
  await page.reload();
  await page.waitForFunction(() => window.__dbg);
  const hist = await page.evaluate(() => ({ items: document.querySelectorAll('#historyList li').length, text: document.querySelector('#historyList li')?.textContent, bars: document.querySelectorAll('#historyChart .hc-bar').length, staffOn: !document.getElementById('staffPanel').hidden }));
  log('yeniden yükleme sonrası geçmiş:', JSON.stringify(hist));
  assert.equal(hist.items, 1);
  assert.equal(hist.bars, 1);
  if (dev) assert.ok(hist.staffOn, '"Portede göster" tercihi korunmalı');

  // ── Serbest çalışma: E♭ majör, oktav aşağıdan söyleme ──
  await go(page, 'serbest');
  await page.selectOption('#rootSelect', '5');           // E♭
  await page.selectOption('#octaveSelect', '4');
  await page.selectOption('#typeSelect', 'major');
  // Akor seçilince "Durum" görünür: Mi♭ majör 1. çevrim → Sol–Si♭–Mi♭ (alttan yukarı); sonra temel duruma dön
  assert.equal(await page.isVisible('#inversionField'), true);
  await page.selectOption('#inversionSelect', '1');
  assert.equal((await snap(page)).names, 'G B♭ E♭');
  assert.match(await page.textContent('#exTitle'), /1\. çevrim \(6\)/);
  await page.selectOption('#inversionSelect', '0');
  await page.evaluate(() => { window.__singer.practiceOctave = -1; });
  await page.click('#playBtn');
  await waitFor(page, () => window.__dbg.state === 'COMPLETE', null, 20000);
  const pr = await snap(page);
  log('serbest çalışma:', pr.state, '|', pr.names, '|', pr.noteStates, '|', pr.status);
  assert.equal(pr.names, 'E♭ G B♭');
  assert.equal(pr.noteStates, 'done,done,done');
  await page.screenshot({ path: `${OUT}/${pfx}e2e-5-practice.png`, fullPage: true });

  const cdn = [...new Set(requests.map((u) => new URL(u).host + new URL(u).pathname.split('/').slice(0, 3).join('/')))];
  log('CDN istekleri (engellendi):', cdn.join(' · '));
  const unexpected = consoleMsgs.filter((m) => !/ERR_FAILED|Failed to load resource|yüklenemedi|piyano|Tone\.js|VexFlow|AudioContext was not allowed|net::/.test(m));
  log(`konsol: ${consoleMsgs.length} uyarı/hata, beklenmeyen ${unexpected.length}`);
  unexpected.forEach((m) => log('   ', m.slice(0, 220)));
  assert.equal(unexpected.length, 0);
  await context.close();
}
if (run('A')) { await scenarioA('dev'); await scenarioA('user'); await scenarioA('dev', 'yeni'); }   // kullanıcı sitesinde ve yeni temada da

// ═══ SENARYO B: Tone.js ve VexFlow taklitleri → piyano yolu + porte çizim kodu ═══
if (run('B')) {
  log('B) taklit kütüphane senaryosu (Tone.js + VexFlow arayüzü)');
  const { context, page, consoleMsgs } = await openPage('stub', { ...FAST, UI: { VEXFLOW_PANEL: true }, QUESTION_COUNTS: { single: 1, double: 1, triple: 2 }, CHORD_RULES: { ALTERED_CHANCE: 1 } });
  await page.waitForFunction(() => window.__dbg.piano.state === 'ready', null, { timeout: 20000 });
  assert.match(await page.textContent('#engineChipText'), /piyano/);
  await page.click('#startBtn');
  await waitFor(page, () => window.__dbg.state === 'SUMMARY', null, 60000);
  const B = await page.evaluate(() => ({
    tone: window.__toneCalls, vex: window.__vexCalls,
    statuses: window.__dbg.session.results.map((r) => r.status),
    types: window.__dbg.session.questions.map((q) => q.type.id + ':' + q.notes.map((n) => n.fullName).join('-')),
    staffMsg: document.getElementById('staffMsg').textContent, staffSvg: !!document.querySelector('#staff svg'),
  }));
  const sampler = B.tone.find((c) => c[0] === 'Sampler');
  const tars = B.tone.filter((c) => c[0] === 'tar');
  log('Tone çağrıları: setContext(native AudioContext)=', B.tone.find((c) => c[0] === 'setContext')?.[1], '· örnekler', sampler[1].join(','), '· çalım', tars.length, 'kez · ses sayıları', tars.map((t) => t[1].length).join(','));
  assert.equal(B.tone.find((c) => c[0] === 'setContext')[1], true);
  assert.deepEqual(sampler[1], ['A2', 'C3', 'D#3', 'F#3', 'A3', 'C4', 'D#4', 'F#4', 'A4', 'C5', 'D#5']);
  assert.equal(sampler[2], 'https://tonejs.github.io/audio/salamander/');
  assert.deepEqual(tars.map((t) => t[1].length), [1, 2, 3, 3]);
  assert.ok(tars.every((t) => t[1].every((f) => f > 120 && f < 540) && t[2] === 0.5 && typeof t[3] === 'number' && t[4] === 0.7));
  log('sorular:', B.types.join(' | '), '· durumlar', B.statuses.join(','));
  assert.ok(B.types.slice(2).some((t) => /^(augmented|diminished)/.test(t)), 'ALTERED_CHANCE=1 → her sette 1 artmış/eksilmiş');
  const accs = B.vex.filter((c) => c[0] === 'acc'), notesV = B.vex.filter((c) => c[0] === 'StaveNote'), styles = B.vex.filter((c) => c[0] === 'style');
  log('VexFlow çağrıları: nota', notesV.length, '· değiştirici', accs.length, '· renk', styles.length, '· son nota', JSON.stringify(notesV.at(-1)), '· bağlayıcı', [...new Set(B.vex.filter((c) => c[0] === 'conn').map((c) => c[1]))].join(','));
  assert.ok(B.staffSvg && notesV.length > 0);
  assert.ok(B.vex.some((c) => c[0] === 'Stave' && c[1] === 'bass') && B.vex.some((c) => c[0] === 'Stave' && c[1] === 'treble'));
  await page.screenshot({ path: `${OUT}/e2e-6-stub-staff.png`, fullPage: true });
  const unexpected = consoleMsgs.filter((m) => !/ERR_FAILED|Failed to load resource|AudioContext was not allowed|net::/.test(m));
  unexpected.forEach((m) => log('   ', m.slice(0, 220)));
  assert.equal(unexpected.length, 0);
  await context.close();
}

// ═══ SENARYO C: sınav provası (canlı geri bildirim kapalı) + soru süre sınırı ═══
if (run('C')) {
  log('C) sınav provası + süre sınırı');
  const { context, page, consoleMsgs } = await openPage('offline', {
    ...FAST, QUESTION_COUNTS: { single: 1, double: 1, triple: 1 },
    EXAM: { ...FAST.EXAM, LIVE_FEEDBACK: false, REVEAL_NOTE_NAMES: 'end', QUESTION_TIME_LIMIT_S: 2 },
  });
  await page.evaluate(() => { window.__singer.silent.add(1); });
  await page.click('#startBtn');
  await waitFor(page, () => window.__dbg.state === 'LISTENING' && window.__dbg.session.index === 0, null, 15000);
  await page.waitForTimeout(150);
  const blind = await page.evaluate(() => ({ names: [...document.querySelectorAll('.note .name')].map((n) => n.textContent).join(' '), target: document.getElementById('targetName').textContent, cents: document.getElementById('centsVal').textContent, timer: document.getElementById('progressTimer').textContent }));
  log('körlemesine:', JSON.stringify(blind));
  assert.equal(blind.names, '?');
  assert.equal(blind.cents, '—');
  assert.match(blind.timer, /kalan \d sn/);
  await waitFor(page, () => window.__dbg.state === 'SUMMARY', null, 30000);
  const C = await page.evaluate(() => ({ statuses: window.__dbg.session.results.map((r) => r.status), reasons: window.__dbg.session.results.map((r) => r.endReason), score: window.__dbg.diag.score }));
  log('durumlar:', C.statuses.join(','), 'nedenler:', C.reasons.join(','), 'puan:', C.score);
  assert.deepEqual(C.statuses, ['done', 'timeout', 'done']);
  assert.equal(C.score, 66.7);
  assert.equal(consoleMsgs.filter((m) => /PAGEERROR/.test(m)).length, 0);
  await context.close();
}

// ═══ SENARYO D: dar ekran (390 px) — yatay taşma yok ═══
if (run('D')) {
  log('D) telefon genişliği');
  const { context, page } = await openPage('offline', FAST, { width: 390, height: 1600 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  log('yatay taşma (px):', overflow);
  assert.ok(overflow <= 0, `yatay taşma ${overflow}px`);
  await go(page, 'ayarlar');
  const overflow2 = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(overflow2 <= 0, `ayarlar açıkken yatay taşma ${overflow2}px`);
  await page.screenshot({ path: `${OUT}/e2e-7-mobile.png`, fullPage: true });
  // Modüller: her dosya bir kez yüklenir (giriş betiği ile import map adresi aynı → app.js iki kez çalışmaz)
  const mods = await page.evaluate(() => performance.getEntriesByType('resource').map((r) => new URL(r.name).pathname + new URL(r.name).search).filter((u) => /\/(js|css)\//.test(u)));
  const names = mods.map((u) => u.split('/').pop());
  log('yüklenen modüller:', names.join(' '));
  assert.equal(new Set(names).size, names.length, 'her dosya bir kez yüklenmeli');
  const jsCount = fs.readdirSync(path.join(ROOT, 'js')).filter((f) => f.endsWith('.js')).length;
  const cssCount = fs.readdirSync(path.join(ROOT, 'css')).filter((f) => f.endsWith('.css')).length;
  assert.equal(names.length, jsCount + cssCount, 'her modül + her stil dosyası (style.css, tema-yeni.css)');
  assert.ok(names.every((n) => /\?v=[\w.-]+$/.test(n)), 'her adreste sürüm etiketi olmalı');
  await context.close();
  // file:// ile açılırsa modüller yüklenemez → "npm run serve" uyarısı
  const fctx = await browser.newContext();
  const fpage = await fctx.newPage();
  await fpage.goto(new URL('../index.html', import.meta.url).href);
  await fpage.waitForTimeout(300);
  const warn = await fpage.evaluate(() => ({ hidden: document.getElementById('alert').hidden, text: document.getElementById('alert').textContent }));
  log('file:// uyarısı:', warn.text.slice(0, 70) + '…');
  assert.ok(!warn.hidden && /npm run serve/.test(warn.text));
  await fctx.close();
}


// ═══ SENARYO E: zorlanan şarkıcı (−12 sent pes, oktav aşağı, üç seste geç tepki) + oktav aralığı + yarıda bitirme ═══
if (run('E')) {
  log('E) zorlanan şarkıcı + oktav aralığı + yarıda bitirme');
  const { context, page, consoleMsgs } = await openPage('offline', { ...FAST, QUESTION_COUNTS: { single: 2, double: 2, triple: 2 }, INTERVAL_RULES: { POOL: ['P8', 'M3'] } });
  await page.evaluate(() => { const S = window.__singer; S.bias = -12; for (let q = 0; q < 6; q++) S.octave[q] = -1; S.delay[4] = 1800; S.silent.add(5); });
  await page.click('#startBtn');
  await waitFor(page, () => window.__dbg.state === 'LISTENING' && window.__dbg.session.index === 5, null, 40000);
  await page.waitForTimeout(800);
  await page.click('#endBtn');
  log('soru 6: ■ Testi Bitir');
  await waitFor(page, () => window.__dbg.state === 'SUMMARY', null, 10000);
  const E = await page.evaluate(() => {
    const d = window.__dbg, g = (id) => document.getElementById(id).textContent;
    return {
      types: d.session.questions.map((q) => q.type.id + ':' + q.notes.map((n) => n.fullName).join('-')),
      statuses: d.session.results.map((r) => r.status), aborted: d.session.aborted,
      score: d.diag.score, tendency: d.diag.overall.tendency, bias: d.diag.overall.biasCents, hardest: d.diag.hardest,
      diffs: Object.fromEntries(Object.entries(d.diag.byType).map(([k, t]) => [k, +t.difficulty.toFixed(2)])),
      meta: g('sumMeta'), hard: g('sumHardest'), why: g('sumHardestWhy'), tend: g('sumTendency'),
      advice: [...document.querySelectorAll('#sumAdvice li')].map((li) => li.textContent),
      hist: JSON.parse(localStorage.getItem('solfejlab.dev.history.v1') || '[]').map((h) => ({ complete: h.complete, answered: h.answered, total: h.total, score: h.score })),
      histText: document.querySelector('#historyList li')?.textContent,
    };
  });
  log('sorular:', E.types.join(' | '));
  log('durumlar:', E.statuses.join(','), '· yarıda:', E.aborted, '· puan', E.score, '· eğilim', E.tendency, E.bias?.toFixed(1), '· zorlanma', JSON.stringify(E.diffs));
  log('teşhis kutuları:', E.meta, '|', E.hard, '|', E.why, '|', E.tend);
  log('yorumlar:\n   - ' + E.advice.join('\n   - '));
  log('geçmiş:', JSON.stringify(E.hist), '|', E.histText);
  assert.ok(E.types.some((t) => t.startsWith('P8:')), 'oktav aralığı sorusu olmalı');
  assert.deepEqual(E.statuses, ['done', 'done', 'done', 'done', 'done', 'skipped']);
  assert.equal(E.aborted, false === true ? false : true);
  assert.equal(E.tendency, 'flat');
  assert.ok(E.bias < -8 && E.bias > -16);
  assert.equal(E.hardest, 'triple');
  assert.ok(E.diffs.triple >= 0.3, 'üç ses belirgin zorlanma');
  assert.match(E.hard, /Üç ses/);
  assert.match(E.meta, /yarıda bitirildi/);
  assert.deepEqual(E.hist, [{ complete: false, answered: 6, total: 6, score: 83.3 }]);
  await (await page.$('#summaryPanel')).screenshot({ path: `${OUT}/e2e-8-struggling-summary.png` });
  assert.equal(consoleMsgs.filter((m) => /PAGEERROR/.test(m)).length, 0);
  await context.close();
}

// ═══ SENARYO F: serbest çalışma · 6 sn boyunca 60 sent pes, sonra düzeltme → kırmızıdan yeşile ═══
if (run('F')) {
  log('F) serbest çalışma: 6 sn −60 sent, sonra düzeltme');
  const { context, page, consoleMsgs } = await openPage('offline', FAST);
  await go(page, 'serbest');
  await page.selectOption('#rootSelect', '0');            // Do
  await page.selectOption('#octaveSelect', '4');
  await page.selectOption('#typeSelect', 'single');
  const staffOn = (await page.evaluate(() => window.__dbg.viewMode)) !== 'graph';
  assert.ok(staffOn, 'serbest çalışmada porte görünümü açık (varsayılan Porte + grafik)');
  await page.evaluate(() => { const S = window.__singer; S.bias = -60; S.jitter = 2; });
  await page.click('#playBtn');
  await waitFor(page, () => window.__dbg.state === 'LISTENING', null, 15000);
  const t0 = Date.now();
  await page.waitForTimeout(5600);                         // 5 sn'lik yönlendirme aralığı dolsun
  const flat = await page.evaluate(() => ({
    state: window.__dbg.state, zone: document.getElementById('tuner').dataset.zone,
    zones: window.__dbg.contour.pts.filter((p) => Number.isFinite(p.s)).map((p) => p.z),
    gauge: ['vgAbove', 'vgTarget', 'vgBelow'].map((id) => document.getElementById(id).textContent).join(' / '),
    coachKey: document.getElementById('coachLine').dataset.key, coach: document.getElementById('coachLine').textContent,
  }));
  log('pes evre:', flat.state, '· bölge', flat.zone, '· gösterge', flat.gauge, '· kare', flat.zones.length);
  log('yönlendirme:', flat.coachKey, '·', flat.coach);
  assert.equal(flat.coachKey, 'low', '5 sn sonunda "pes" yönlendirmesi');
  assert.match(flat.coach, /↑/, 'pes → yukarı oku');
  assert.equal(flat.state, 'LISTENING', '−60 sentte doğrulanmamalı');
  assert.equal(flat.zone, 'bad');
  // Sanal şarkıcının osilatörü başta 440 Hz'den hedefe kayarken birkaç kare yeşilden geçebilir → %95 yeterli
  const badShare = flat.zones.filter((z) => z === 'bad').length / flat.zones.length;
  assert.ok(flat.zones.length > 50 && badShare >= 0.95, `çizgi kırmızı olmalı (kırmızı oranı ${badShare.toFixed(2)})`);
  assert.equal(flat.gauge, 'Do♯ / Do / Si');
  await (await page.$('#tuner')).screenshot({ path: `${OUT}/e2e-9a-flat-red.png` });
  await page.waitForTimeout(Math.max(0, 6000 - (Date.now() - t0)));
  await page.evaluate(() => { window.__singer.bias = 3; });  // düzeltme
  await waitFor(page, () => window.__dbg.state === 'COMPLETE', null, 10000);
  const fixed = await page.evaluate(() => {
    const z = window.__dbg.contour.pts.filter((p) => Number.isFinite(p.s)).map((p) => p.z);
    const firstGreenAfterRed = z.findIndex((x, i) => x === 'perfect' && z.slice(0, i).filter((y) => y === 'bad').length > 50);
    return { redsBefore: z.slice(0, firstGreenAfterRed).filter((x) => x === 'bad').length, firstGreenAfterRed, last: z[z.length - 1], greens: z.filter((x) => x === 'perfect').length, coachKey: document.getElementById('coachLine').dataset.key };
  });
  assert.equal(fixed.coachKey, 'low', 'yönlendirme anlık değişmez; yeni sese geçene kadar kalır');
  log('düzeltme sonrası:', JSON.stringify(fixed));
  assert.ok(fixed.firstGreenAfterRed > 0 && fixed.redsBefore > 50, 'önce uzun bir kırmızı parça, sonra yeşil');
  assert.equal(fixed.last, 'perfect');
  assert.ok(fixed.greens >= 5, 'yeşil parça olmalı');
  await (await page.$('#tuner')).screenshot({ path: `${OUT}/e2e-9b-corrected-green.png` });
  assert.equal(consoleMsgs.filter((m) => /PAGEERROR/.test(m)).length, 0);
  await context.close();
}

// ═══ SENARYO G: arayüz adları — ayarlar grubu, sayfada düzenleme, kopyalama, kalıcılık ═══
if (run('G')) {
  log('G) arayüz adları: sayfada düzenleme');
  const { context, page, consoleMsgs } = await openPage('offline', FAST);
  await go(page, 'ayarlar');
  await page.click('#settingsPanel [data-tab="names"].tab');
  const fields = await page.evaluate(() => ({
    n: document.querySelectorAll('#settingsForm [data-kind="text"]').length,
    leaves: (function walk(o) { return Object.values(o).reduce((s, v) => s + (v && typeof v === 'object' ? walk(v) : 1), 0); })(window.solfejLab.defaults.TEXTS),
    start: document.getElementById('set-TEXTS-btnStart')?.value,
  }));
  log('ayarlardaki ad alanları:', fields.n, '/', fields.leaves);
  assert.equal(fields.n, fields.leaves, 'TEXTS\'teki her ad ayarlarda kendiliğinden çıkmalı');
  assert.equal(fields.start, '▶ Teste Başla');

  await page.check('#editNamesToggle', { force: true });
  assert.ok(await page.evaluate(() => document.body.classList.contains('edit-names')));
  assert.ok(await page.isVisible('#editBar'));
  await go(page, 'sinav');
  // Düğmeye tıklamak işlemi başlatmaz, düzenleyici açılır; Enter kaydeder
  await page.click('#startBtn');
  await page.waitForSelector('.name-editor');
  assert.equal(await page.evaluate(() => window.__dbg.state), 'IDLE', 'düzenleme modunda test başlamamalı');
  await page.fill('.name-editor', 'Başlat');
  await page.screenshot({ path: `${OUT}/e2e-10-edit-names.png` });
  await page.press('.name-editor', 'Enter');
  // Devre dışı düğme de düzenlenebilir; Esc vazgeçer
  await page.click('#skipBtn');
  await page.fill('.name-editor', 'Bunu kaydetme');
  await page.press('.name-editor', 'Escape');
  // Yeni panel başlığı
  await page.click('#tuner .panel-head h2');
  await page.fill('.name-editor', 'Akort aleti');
  await page.press('.name-editor', 'Enter');
  // Boş ad reddedilir, menü açılmaz
  await page.click('#menuBtn [data-text]');
  await page.fill('.name-editor', '   ');
  await page.press('.name-editor', 'Enter');
  const G1 = await page.evaluate(() => ({
    texts: window.solfejLab.CONFIG.TEXTS, start: document.getElementById('startBtn').textContent,
    skip: document.getElementById('skipBtn').textContent, tuner: document.querySelector('#tuner .panel-head h2').textContent,
    status: document.getElementById('statusLine').textContent, notice: document.getElementById('notice').textContent,
    hash: location.hash, menuOpen: !document.getElementById('menuList').hidden, state: window.__dbg.state,
    stored: JSON.parse(localStorage.getItem('solfejlab.dev.config.v1') || '{}'),
  }));
  log('düzenleme sonrası:', G1.start, '|', G1.skip, '|', G1.tuner, '|', G1.status.slice(0, 40), '| uyarı:', G1.notice);
  assert.equal(G1.start, 'Başlat');
  assert.equal(G1.skip, '⏭ Soruyu Geç', 'Esc vazgeçmeli');
  assert.equal(G1.tuner, 'Akort aleti');
  assert.match(G1.status, /^“Başlat” düğmesine basın/, 'durum metnindeki düğme adı da değişmeli');
  assert.match(G1.notice, /boş olamaz/);
  assert.equal(G1.texts.btnMenu, 'Menü');
  assert.equal(G1.hash, '#sinav', 'bölüm değişmemeli');
  assert.equal(G1.menuOpen, false, 'düzenleme modunda menü açılmamalı');
  assert.equal(G1.state, 'IDLE');
  assert.deepEqual(G1.stored.TEXTS, { btnStart: 'Başlat', panelTuner: 'Akort aleti' });
  // Adları kopyala → JSON (pano yoksa JSON kutusuna)
  await page.click('#editCopyBtn');
  await page.waitForFunction(() => /ad panoya|kutusuna/.test(document.getElementById('notice').textContent));
  const copied = await page.evaluate(async () => {
    const n = document.getElementById('notice').textContent;
    if (/kutusuna/.test(n)) return JSON.parse(document.getElementById('jsonArea').value);
    try { return JSON.parse(await navigator.clipboard.readText()); } catch { return { note: n }; }
  });
  log('kopyalanan:', JSON.stringify(copied));
  if (copied.TEXTS) assert.deepEqual(copied, { TEXTS: { btnStart: 'Başlat', panelTuner: 'Akort aleti' } });
  // Bitir → düğmelerin gerçek durumu geri gelir; yeniden yüklemede adlar korunur
  await page.click('#editDoneBtn');
  assert.equal(await page.isDisabled('#skipBtn'), true);
  assert.equal(await page.isHidden('#editBar'), true);
  await page.reload();
  await page.waitForFunction(() => window.__dbg);
  assert.equal(await page.textContent('#startBtn'), 'Başlat');
  assert.equal(await page.textContent('#tuner .panel-head h2'), 'Akort aleti');
  assert.equal(consoleMsgs.filter((m) => /PAGEERROR/.test(m)).length, 0);
  await context.close();
}

// ═══ SENARYO H: bölümler ve menü · adres çubuğu / geri tuşu · son bölüm · Duraklat / Devam ═══
if (run('H')) {
  log('H) bölümler, menü, duraklatma');
  const { context, page, consoleMsgs } = await openPage('offline', FAST, { hash: '' });
  const visible = () => page.evaluate(() => [...document.querySelectorAll('main > .section')].filter((s) => !s.hidden).map((s) => s.dataset.sec));
  const shown = (k) => page.waitForFunction((x) => !document.querySelector('main > .section[data-sec="' + x + '"]').hidden, k);
  // İlk açılış: Ana sayfa, adres #ana-sayfa; büyük kutucuklar
  assert.deepEqual(await visible(), ['ana-sayfa']);
  assert.equal(await page.evaluate(() => location.hash), '#ana-sayfa');
  assert.equal(await page.locator('.tile').count(), 4);
  await page.screenshot({ path: `${OUT}/e2e-11-home.png` });
  // Menü: aç → liste görünür; Esc kapatır; dışarı tıklama kapatır; seçince bölüm açılır ve menü kapanır
  await page.click('#menuBtn');
  assert.equal(await page.isVisible('#menuList'), true);
  assert.equal(await page.getAttribute('#menuBtn', 'aria-expanded'), 'true');
  await page.screenshot({ path: `${OUT}/e2e-12-menu.png` });
  await page.keyboard.press('Escape');
  assert.equal(await page.isHidden('#menuList'), true);
  await page.click('#menuBtn');
  await page.mouse.click(600, 700);
  assert.equal(await page.isHidden('#menuList'), true, 'dışarı tıklayınca kapanmalı');
  await page.click('#menuBtn');
  await page.click('#menuList a[data-sec="yardim"]');
  await shown('yardim');
  assert.deepEqual(await visible(), ['yardim']);
  assert.equal(await page.isHidden('#menuList'), true);
  // Kutucuk → Serbest çalışma; tarayıcının geri tuşu → Yardım
  await go(page, 'ana-sayfa');
  await page.click('.tile[href="#serbest"]');
  await shown('serbest');
  assert.deepEqual(await visible(), ['serbest']);
  assert.equal(await page.evaluate(() => !!document.querySelector('#practiceSlot #workspace')), true, 'çalışma alanı Serbest çalışmaya taşınmalı');
  await page.goBack();
  await page.waitForFunction(() => location.hash === '#ana-sayfa');
  await page.goBack();
  await page.waitForFunction(() => location.hash === '#yardim');
  await shown('yardim');
  assert.deepEqual(await visible(), ['yardim']);
  // "Özel ayarlar etkin" çipi Ayarlar bölümünü açar
  await page.evaluate(() => window.solfejLab.setConfig({ TOLERANCE_CENTS: 18 }));
  await page.click('#cfgChip');
  await shown('ayarlar');
  assert.deepEqual(await visible(), ['ayarlar']);
  await page.evaluate(() => window.solfejLab.resetConfig());
  await page.evaluate(() => window.solfejLab.setConfig({ UI: { THEME: 'klasik' } }));   // sıfırlama geliştiricide yeni temaya döner
  // Sınav: başlat → dinlerken Duraklat → soru süresi durur, durum "Duraklatıldı" → Devam
  await go(page, 'sinav');
  assert.equal(await page.evaluate(() => !!document.querySelector('#examSlot #workspace')), true);
  await page.evaluate(() => { window.__singer.enabled = false; });
  await page.click('#startBtn');
  await waitFor(page, () => window.__dbg.state === 'LISTENING', null, 15000);
  await page.waitForTimeout(300);
  await page.click('#examPauseBtn');
  const p1 = await page.evaluate(() => ({ paused: window.__dbg.paused, ms: window.__dbg.session.result.listenMs, status: document.getElementById('statusLine').textContent, label: document.getElementById('stateLabel').textContent, btn: document.getElementById('examPauseBtn').textContent }));
  await page.waitForTimeout(700);
  const ms2 = await page.evaluate(() => window.__dbg.session.result.listenMs);
  log('duraklatıldı:', JSON.stringify(p1), '→ 0,7 sn sonra listenMs', Math.round(ms2));
  assert.equal(p1.paused, true);
  assert.match(p1.status, /^Duraklatıldı/);
  assert.equal(p1.label, 'Duraklatıldı');
  assert.equal(p1.btn, '▶ Devam');
  assert.equal(ms2, p1.ms, 'duraklatılınca soru süresi durmalı');
  assert.equal(await page.isDisabled('#skipBtn'), true, 'duraklatılmışken geçme kapalı');
  await page.screenshot({ path: `${OUT}/e2e-13-paused.png` });
  await page.click('#examPauseBtn');
  await page.evaluate(() => { window.__singer.enabled = true; });
  await waitFor(page, () => !window.__dbg.paused && window.__dbg.session.index >= 1, null, 15000);
  log('devam: sıradaki soruya geçildi');
  // Sınav sürerken başka bölüme geçmek → kendiliğinden duraklar; Serbest çalışma uyarı gösterir; dönünce Devam ile sürer
  await page.evaluate(() => { window.__singer.enabled = false; });
  await waitFor(page, () => window.__dbg.state === 'LISTENING', null, 15000);
  await go(page, 'gecmis');
  assert.equal(await page.evaluate(() => window.__dbg.paused), true, 'bölüm değişince sınav duraklamalı');
  await go(page, 'serbest');
  assert.equal(await page.isVisible('#practiceBusy'), true);
  assert.equal(await page.isHidden('#practiceControls'), true);
  await go(page, 'sinav');
  assert.equal(await page.evaluate(() => window.__dbg.paused), true, 'geri dönünce kendiliğinden sürmemeli');
  await page.click('#examPauseBtn');
  assert.equal(await page.evaluate(() => window.__dbg.paused), false);
  await page.click('#endBtn');
  await waitFor(page, () => window.__dbg.state === 'SUMMARY', null, 10000);
  assert.equal(await page.isVisible('#summaryPanel'), true, 'teşhis ekranı Sınav bölümünde');
  // Yeniden açılış: adreste bölüm yoksa son kullanılan bölüm açılır
  await go(page, 'gecmis');
  await page.goto(`${BASE}?debug`);
  await page.waitForFunction(() => window.__dbg);
  assert.deepEqual(await visible(), ['gecmis'], 'son kullanılan bölüm');
  assert.equal(consoleMsgs.filter((m) => /PAGEERROR/.test(m)).length, 0);
  await context.close();
}

// ═══ SENARYO I: görünüm seçici (Porte · Porte + grafik · Grafik), bölüme göre hatırlama, sınavda "Porte" anahtarı, yönlendirme yazısı ═══
if (run('I')) {
  log('I) görünüm seçici ve yönlendirme yazısı');
  const { context, page, consoleMsgs } = await openPage('offline', FAST);
  const vm = () => page.evaluate(() => ({ mode: window.__dbg.viewMode, staff: window.__dbg.contour.staffMode, line: window.__dbg.contour.lineMode }));
  assert.deepEqual(await vm(), { mode: 'staff+graph', staff: true, line: true });
  // Sınavda "Porte": yalnız porte (akan çizgi yok); serbest çalışmada "Grafik"
  await page.click('#viewSeg [data-view="staff"]');
  assert.deepEqual(await vm(), { mode: 'staff', staff: true, line: false });
  assert.equal(await page.getAttribute('#viewSeg [data-view="staff"]', 'aria-pressed'), 'true');
  await go(page, 'serbest');
  assert.equal((await vm()).mode, 'staff+graph', 'serbest çalışmanın kendi seçimi');
  await page.click('#viewSeg [data-view="graph"]');
  assert.deepEqual(await vm(), { mode: 'graph', staff: false, line: true });
  assert.equal(await page.isVisible('.contour .ch-cents >> nth=0'), true, 'sent grafiği başlığı');
  await go(page, 'sinav');
  assert.equal((await vm()).mode, 'staff', 'sınav seçimi hatırlanmalı');
  // Yeniden yükleme: seçimler korunur (solfejlab.ui.v1)
  await page.reload();
  await page.waitForFunction(() => window.__dbg);
  assert.equal((await vm()).mode, 'staff');
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('solfejlab.dev.ui.v1')).viewMode);
  assert.deepEqual(stored, { exam: 'staff', practice: 'graph' });
  // Yalnız porte görünümünde dinlerken: canlı nota başı var, akan çizgi çizilmez
  await page.click('#startBtn');
  await waitFor(page, () => window.__dbg.state === 'LISTENING', null, 15000);
  await page.waitForTimeout(500);
  await (await page.$('#tuner')).screenshot({ path: `${OUT}/e2e-14-view-staff-only.png` });
  // Sınavda "Porte" kapalı: porte/grafik gizli, gösterge ve yönlendirme görünür
  assert.equal(await page.isVisible('#examStaffSwitch'), true);
  await page.uncheck('#examStaffToggle', { force: true });
  const off = await page.evaluate(() => ({ canvas: getComputedStyle(document.getElementById('contour')).display, gauge: !!document.querySelector('.vgauge').offsetParent, coach: !!document.getElementById('coachLine').offsetParent }));
  log('porte kapalı:', JSON.stringify(off));
  assert.deepEqual(off, { canvas: 'none', gauge: true, coach: true });
  await (await page.$('#tuner')).screenshot({ path: `${OUT}/e2e-15-exam-staff-off.png` });
  await page.check('#examStaffToggle', { force: true });
  assert.notEqual(await page.evaluate(() => getComputedStyle(document.getElementById('contour')).display), 'none');
  await page.click('#endBtn');
  // Serbest çalışmada "Porte" anahtarı görünmez
  await go(page, 'serbest');
  assert.equal(await page.isHidden('#examStaffSwitch'), true);
  // Yönlendirme yazısı: masaüstünde 20 px kalın; ayardan değişir; telefonda 2 px küçük
  const fs1 = await page.evaluate(() => { const c = getComputedStyle(document.getElementById('coachLine')); document.getElementById('coachLine').classList.remove('idle'); const d = getComputedStyle(document.getElementById('coachLine')); return { size: d.fontSize, weight: d.fontWeight }; });
  assert.deepEqual(fs1, { size: '20px', weight: '700' });
  await page.evaluate(() => window.solfejLab.setConfig({ UI: { COACH_FONT_PX: 24 } }));
  assert.equal(await page.evaluate(() => { document.getElementById('coachLine').classList.remove('idle'); return getComputedStyle(document.getElementById('coachLine')).fontSize; }), '24px');
  await page.setViewportSize({ width: 390, height: 900 });
  assert.equal(await page.evaluate(() => { document.getElementById('coachLine').classList.remove('idle'); return getComputedStyle(document.getElementById('coachLine')).fontSize; }), '22px');
  assert.equal(consoleMsgs.filter((m) => /PAGEERROR/.test(m)).length, 0);
  await context.close();
}

// ═══ SENARYO J: Kendi sınavını hazırla — kompakt pencere, doğrulama, Sınavlarım, oturuma özel ayar, cevaplar, geçmişte ad ═══
if (run('J')) {
  log('J) kendi sınavını hazırla');
  const { context, page, consoleMsgs } = await openPage('offline', FAST, { hash: 'ana-sayfa' });
  await page.click('.tile[href="#kendi-sinavim"]');
  await page.waitForFunction(() => !document.getElementById('customExam').hidden);
  assert.equal(await page.getAttribute('#examTabs [data-etab="custom"]', 'aria-selected'), 'true');
  assert.equal(await page.isHidden('#workspace'), true, 'pencere tek ekranda: çalışma alanı gizli');
  assert.match(await page.textContent('.cx-sum'), /^15 soru · yaklaşık 8 dk$/);
  // Ad, sayılar (artı/eksi), aralık hızlı seçimi, akor ve durum çipleri, süre, nota adları, tolerans
  await page.fill('#cxName', 'Triton ve çevrimler');
  const minus = async (k, n) => { for (let i = 0; i < n; i++) await page.click(`.cx-count:has(#cxCount-${k}) .stepper button:first-child`); };
  await minus('single', 5);                                                           // 5 → 0 (sonra − düğmesi kapanır)
  assert.equal(await page.isDisabled('.cx-count:has(#cxCount-single) .stepper button:first-child'), true, '0 sınırında eksi kapalı');
  await page.click('.cx-count:has(#cxCount-single) .stepper button:last-child');     // 1
  await minus('double', 4);                                                           // 1
  await minus('triple', 3);                                                           // 2
  const quick = (txt) => page.click(`.cx-quick .cx-chip:text-is("${txt}")`);
  await quick('Hiçbiri');
  const blocked = await page.evaluate(() => ({ dis: document.getElementById('cxStart').disabled, err: document.querySelector('.cx-err').textContent }));
  log('aralık yokken:', JSON.stringify(blocked));
  assert.equal(blocked.dis, true);
  assert.match(blocked.err, /aralık seçilmemiş/);
  await quick('Triton');
  await page.click('.cx-chip[data-value="major"]');                                    // majörü kaldır → minör, artmış, eksilmiş
  await page.click('.cx-chip[data-value="augmented"]');
  await page.click('.cx-chip[data-value="root"]');                                     // yalnız çevrimler
  await page.click('.cx-chip:text-is("Sınav sonunda")');
  await page.click('.cx-chip:text-is("Sıkı ±10")');
  await page.click('.cx-chip:text-is("Ayrı ayrı")');
  const state = await page.evaluate(() => ({ sum: document.querySelector('.cx-sum').textContent, dis: document.getElementById('cxStart').disabled, err: document.querySelector('.cx-err').textContent }));
  log('özet:', JSON.stringify(state));
  assert.match(state.sum, /^4 soru · yaklaşık \d+ dk$/);
  assert.equal(state.dis, false);
  await page.screenshot({ path: `${OUT}/e2e-16-custom-builder.png`, fullPage: true });
  // Kaydet → Sınavlarım; yenile → durur; kopyala → 2; sil (iki tıklamayla) → 1
  await page.click('#cxSave');
  assert.equal(await page.locator('#cxList .cx-item').count(), 1);
  await page.reload();
  await page.waitForFunction(() => window.__dbg && !document.getElementById('customExam').hidden);
  assert.equal(await page.locator('#cxList .cx-item').count(), 1, 'solfejlab.exams.v1 korunmalı');
  await page.click('#cxList .cx-item >> nth=0 >> button:text-is("Kopyala")');
  assert.equal(await page.locator('#cxList .cx-item').count(), 2);
  const del = page.locator('#cxList .cx-item >> nth=1 >> button:text-is("Sil")');
  await del.click();
  await page.click('#cxList .cx-item >> nth=1 >> button:text-is("Silinsin mi?")');
  assert.equal(await page.locator('#cxList .cx-item').count(), 1);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('solfejlab.dev.exams.v1')));
  assert.equal(stored.length, 1);
  assert.equal(stored[0].name, 'Triton ve çevrimler');
  // Kayıtlı sınavı başlat → oturuma özel ayar (genel CONFIG değişmez); pencere gizlenir, sekmeler kilitlenir
  await page.evaluate(() => { const S = window.__singer; S.bias = 2; S.jitter = 2; });
  await page.click('#cxList .cx-item >> nth=0 >> button:text-is("▶ Başlat")');
  await waitFor(page, () => window.__dbg.session && window.__dbg.state === 'LISTENING', null, 15000);
  const run1 = await page.evaluate(() => {
    const s = window.__dbg.session;
    return { name: s.name, tol: s.cfg.TOLERANCE_CENTS, global: window.solfejLab.CONFIG.TOLERANCE_CENTS, reveal: s.cfg.EXAM.REVEAL_NOTE_NAMES, playback: s.cfg.EXAM.PLAYBACK,
      kinds: s.questions.map((q) => q.kind).join(','), triInv: s.questions.filter((q) => q.kind === 'triple').map((q) => q.inversion), types: s.questions.map((q) => q.type.id).join(','),
      tabsDisabled: document.querySelector('#examTabs [data-etab="std"]').disabled, builderHidden: document.getElementById('customExam').hidden, info: document.getElementById('examInfo').textContent,
      names: [...document.querySelectorAll('.note .name')].map((n) => n.textContent).join(' ') };
  });
  log('özel sınav:', JSON.stringify(run1));
  assert.equal(run1.name, 'Triton ve çevrimler');
  assert.equal(run1.tol, 10);
  assert.equal(run1.global, 20, 'genel CONFIG değişmemeli');
  assert.equal(run1.reveal, 'session');
  assert.equal(run1.playback, 'melodic');
  assert.equal(run1.kinds, 'single,double,triple,triple');
  assert.ok(run1.triInv.every((v) => v > 0), 'yalnız çevrimler');
  assert.ok(run1.types.split(',').slice(1, 2).every((t) => ['A4', 'd5'].includes(t)));
  assert.ok(run1.tabsDisabled && run1.builderHidden);
  assert.match(run1.info, /Triton ve çevrimler/);
  assert.equal(run1.names, '?', '"sınav sonunda": soru sırasında ad gizli');
  await waitFor(page, () => window.__dbg.state === 'SUMMARY', null, 60000);
  const end = await page.evaluate(() => ({
    answersOpen: document.getElementById('sumAnswersWrap').open, answers: [...document.querySelectorAll('#sumAnswers li')].map((li) => li.textContent),
    hist: JSON.parse(localStorage.getItem('solfejlab.dev.history.v1') || '[]').map((h) => h.name), histText: document.querySelector('#historyList li')?.textContent,
    gaugeTol: [...document.querySelectorAll('#ticks .tick')].map((t) => t.textContent).join(' '),
  }));
  log('teşhis:', JSON.stringify(end).slice(0, 300));
  assert.equal(end.answersOpen, true);
  assert.equal(end.answers.length, 4);
  assert.ok(end.answers.some((a) => /çevrim/.test(a)), 'cevaplarda çevrim');
  assert.deepEqual(end.hist, ['Triton ve çevrimler']);
  assert.match(end.gaugeTol, /−10/, 'gösterge bantları oturumun toleransıyla');
  await page.screenshot({ path: `${OUT}/e2e-17-custom-summary.png`, fullPage: true });
  // "Yeni Test" aynı özel sınavı yeniden başlatır
  await page.click('#sumNewBtn');
  await waitFor(page, () => window.__dbg.state === 'LISTENING', null, 15000);
  assert.equal(await page.evaluate(() => window.__dbg.session.name), 'Triton ve çevrimler');
  await page.click('#endBtn');
  await waitFor(page, () => window.__dbg.state === 'SUMMARY', null, 10000);
  // Standart sınav sekmesine dönünce genel ayar geçerli (gösterge ±20)
  await go(page, 'sinav');
  await page.click('#startBtn');
  await waitFor(page, () => window.__dbg.state === 'LISTENING', null, 15000);
  const std = await page.evaluate(() => ({ name: window.__dbg.session.name, tol: window.__dbg.session.cfg.TOLERANCE_CENTS, n: window.__dbg.session.questions.length }));
  assert.deepEqual(std, { name: null, tol: 20, n: 15 });
  assert.equal(consoleMsgs.filter((m) => /PAGEERROR/.test(m)).length, 0);
  await context.close();
}

// ═══ SENARYO K: serbest çalışma alıştırma dizileri — 7 iki ses (her sorudan sonra cevap), durdurana kadar yalnız çevrimler ═══
async function scenarioK(site = 'dev', theme = null) {
  const dev = site === 'dev', pfx = (dev ? '' : 'u-') + (theme === 'yeni' ? 'y-' : '');   // ekran görüntüleri: u- kullanıcı sitesi, y- yeni tema
  log(`K) alıştırma dizileri · ${dev ? 'geliştirici' : 'kullanıcı'} sitesi · tema ${theme || 'klasik'}`);
  const { context, page, consoleMsgs } = await openPage('offline', dev ? FAST : null, dev ? { hash: 'serbest', theme, ...(theme === 'yeni' ? { width: 1280 } : {}) } : { hash: 'serbest', site: 'user', published: FAST });
  await page.click('#practiceTabs [data-ptab="drill"]');
  assert.equal(await page.isVisible('#drillSetup'), true);
  assert.equal(await page.isHidden('#singleFields'), true);
  // Rastgele 7 tane iki ses (varsayılan kurulum: iki ses, 7 soru, cevap her sorudan sonra)
  assert.equal(await page.textContent('#drCount'), '7');
  assert.equal(await page.getAttribute('#drillSetup .cx-chip[data-value="double"]', 'aria-pressed'), 'true');
  await page.evaluate(() => { const S = window.__singer; S.bias = 3; S.jitter = 2; S.enabled = false; });
  await page.click('#drillStartBtn');
  await waitFor(page, () => window.__dbg.state === 'LISTENING', null, 15000);
  const during = await page.evaluate(() => ({ names: [...document.querySelectorAll('.note .name')].map((n) => n.textContent).join(' '), title: document.getElementById('exTitle').textContent, drill: !!window.__dbg.session.drill, n: window.__dbg.session.questions.length, kinds: [...new Set(window.__dbg.session.questions.map((q) => q.kind))].join() }));
  log('alıştırma soru 1:', JSON.stringify(during));
  assert.deepEqual(during, { names: '? ?', title: 'Alıştırma · soru 1/7 · İki ses', drill: true, n: 7, kinds: 'double' });
  // Nota kutusu ipucu: dinlerken tek sesi çalar (PLAYING), sonra aynı sesten dinleme sürer
  await page.click('.note >> nth=1', { force: true });
  assert.equal(await page.evaluate(() => window.__dbg.state), 'PLAYING');
  await waitFor(page, () => window.__dbg.state === 'LISTENING', null, 5000);
  await page.evaluate(() => { window.__singer.enabled = true; });
  await waitFor(page, () => window.__dbg.state === 'COMPLETE', null, 15000);
  const st1 = await page.textContent('#statusLine');
  log('soru 1 sonu:', st1);
  assert.match(st1, /^Bu soru: .+ ✓/);
  await waitFor(page, () => window.__dbg.state === 'SUMMARY', null, 60000);
  const r1 = await page.evaluate(() => ({ visible: !document.getElementById('drillResult').hidden, items: [...document.querySelectorAll('#drillList li')].map((li) => li.textContent), meta: document.getElementById('drillMeta').textContent, summaryHidden: document.getElementById('summaryPanel').hidden,
    hist: JSON.parse(localStorage.getItem(window.__key('history.v1')) || '[]').map((h) => ({ mode: h.mode, answered: h.answered, complete: h.complete })) }));
  log('sonuç:', r1.meta, '|', r1.items[0]);
  assert.equal(r1.visible, true);
  assert.equal(r1.items.length, 7);
  assert.ok(r1.items.every((t) => /✓ tam|kısmi|geçildi/.test(t) && /sn$/.test(t)));
  assert.match(r1.meta, /^7 soru · tam \d/);
  assert.equal(r1.summaryHidden, true, 'alıştırmada sınav teşhis ekranı açılmaz');
  assert.deepEqual(r1.hist, [{ mode: 'drill', answered: 7, complete: true }]);
  await page.screenshot({ path: `${OUT}/${pfx}e2e-18-drill-result.png`, fullPage: true });
  // Ben durdurana kadar, yalnız çevrim akorları (major/minor), cevap gösterme
  await page.click('#drillSetup .cx-chip[data-value="double"]');
  await page.click('#drillSetup .cx-chip[data-value="triple"]');
  await page.click('#drillSetup .cx-chip[data-value="root"]');
  await page.click('#drUntil');
  await page.click('#drillSetup .cx-chip:text-is("Gösterme")');
  assert.equal(await page.textContent('#drCount'), '∞');
  await page.click('#drillStartBtn');
  await waitFor(page, () => window.__dbg.session && window.__dbg.session.index >= 9, null, 90000);
  const mid = await page.evaluate(() => ({ n: window.__dbg.session.questions.length, invs: [...new Set(window.__dbg.session.questions.map((q) => q.inversion))].sort().join(), kinds: [...new Set(window.__dbg.session.questions.map((q) => q.kind))].join(), names: [...document.querySelectorAll('.note .name')].map((n) => n.textContent).join(' '), progressHidden: document.getElementById('examProgress').hidden }));
  log('durdurana kadar:', JSON.stringify(mid));
  assert.ok(mid.n > 10, 'yeni parça eklenmeli');
  assert.equal(mid.invs, '1,2', 'yalnız çevrimler');
  assert.equal(mid.kinds, 'triple');
  assert.equal(mid.progressHidden, true);
  await page.click('#drillStopBtn');
  await waitFor(page, () => window.__dbg.state === 'SUMMARY', null, 10000);
  const r2 = await page.evaluate(() => ({ items: [...document.querySelectorAll('#drillList li')].map((li) => li.textContent), hist: JSON.parse(localStorage.getItem(window.__key('history.v1'))).map((h) => ({ mode: h.mode, complete: h.complete, total: h.total, answered: h.answered })) }));
  log('durduruldu:', r2.items.length, 'soru ·', r2.items[0]);
  assert.ok(r2.items.length >= 9 && r2.items.every((t) => /çevrim/.test(t)));
  assert.deepEqual(r2.hist[1], { mode: 'drill', complete: true, total: r2.items.length, answered: r2.items.length });
  // Önceki testlerim: "Alıştırma" etiketi ve süzgeç (yeni temada sağ alttaki panel)
  if (theme === 'yeni') {
    await page.click('#historyFab');
    const items = await page.evaluate(() => [...document.querySelectorAll('#histPopList li')].map((li) => li.textContent));
    assert.equal(items.length, 2);
    assert.ok(items.every((t) => /· Alıştırma · \d+ soru ·/.test(t)), 'panelde iki alıştırma');
    await page.click('#historyFab');
  } else {
  await go(page, 'gecmis');
  assert.equal(await page.locator('#historyList li').count(), 2);
  assert.match(await page.textContent('#historyList li >> nth=0'), /Alıştırma/);
  await page.click('#historyFilter [data-hf="exam"]');
  assert.equal(await page.locator('#historyList li').count(), 0);
  await page.click('#historyFilter [data-hf="drill"]');
  assert.equal(await page.locator('#historyList li').count(), 2);
  }
  // Tek soruya dönünce alıştırma kapanır; tek soru çalışır
  await go(page, 'serbest');
  await page.click('#practiceTabs [data-ptab="single"]');
  assert.equal(await page.evaluate(() => window.__dbg.session), null);
  assert.equal(await page.isHidden('#drillResult'), true);
  assert.equal(await page.isDisabled('#playBtn'), false);
  assert.equal(consoleMsgs.filter((m) => /PAGEERROR/.test(m)).length, 0);
  await context.close();
}
if (run('K')) { await scenarioK('dev'); await scenarioK('user'); await scenarioK('dev', 'yeni'); }   // kullanıcı sitesinde ve yeni temada da

// ═══ SENARYO L: klavye kısayolları ═══
if (run('L')) {
  log('L) klavye kısayolları');
  const { context, page, consoleMsgs } = await openPage('offline', FAST);
  const st = () => page.evaluate(() => ({ state: window.__dbg.state, q: window.__dbg.session?.index ?? -1, paused: window.__dbg.paused, replays: window.__dbg.session?.result?.replays ?? 0 }));
  await page.evaluate(() => { window.__singer.enabled = false; document.activeElement?.blur(); });
  // İpucu: düğmelerin üzerinde kısayol
  assert.equal(await page.getAttribute('#startBtn', 'data-sc'), 'Kısayol: Enter');
  assert.equal(await page.getAttribute('#examPauseBtn', 'data-sc'), 'Kısayol: Boşluk');
  // Enter → başlat; Boşluk → duraklat / devam (sayfa kaymaz); R → tekrar çal; N → geç
  await page.keyboard.press('Enter');
  await waitFor(page, () => window.__dbg.state === 'LISTENING', null, 15000);
  const y0 = await page.evaluate(() => window.scrollY);
  await page.keyboard.press(' ');
  assert.equal((await st()).paused, true);
  assert.equal(await page.evaluate(() => window.scrollY), y0, 'Boşluk sayfayı kaydırmamalı');
  await page.keyboard.press(' ');
  assert.equal((await st()).paused, false);
  await page.keyboard.press('r');
  await waitFor(page, () => window.__dbg.state === 'PLAYING', null, 3000);
  await waitFor(page, () => window.__dbg.state === 'LISTENING', null, 5000);
  assert.equal((await st()).replays, 1);
  await page.keyboard.press('n');
  await waitFor(page, () => (window.__dbg.session?.index ?? 0) >= 1 && window.__dbg.state === 'LISTENING', null, 8000);
  log('kısayollarla:', JSON.stringify(await st()));
  // Odak bir düğmedeyken Enter düğmenin kendisini bir kez çalıştırır (kısayol ikinci kez çalışmaz)
  await page.focus('#examReplayBtn');
  await page.keyboard.press('Enter');
  await waitFor(page, () => window.__dbg.state === 'PLAYING', null, 3000);
  await waitFor(page, () => window.__dbg.state === 'LISTENING', null, 5000);
  assert.equal((await st()).replays, 1, 'düğmede Enter tek işlem');
  await page.evaluate(() => document.activeElement.blur());
  // B: bir kez → uyarı; iki kez (2 sn içinde) → test biter
  await page.keyboard.press('b');
  assert.match(await page.textContent('#notice'), /tekrar basın/);
  assert.notEqual((await st()).state, 'SUMMARY');
  await page.keyboard.press('b');
  await waitFor(page, () => window.__dbg.state === 'SUMMARY', null, 5000);
  // V → görünüm değişir; O → oktav toleransı; P → sınav portesi
  const vm0 = await page.evaluate(() => window.__dbg.viewMode);
  await page.keyboard.press('v');
  assert.notEqual(await page.evaluate(() => window.__dbg.viewMode), vm0);
  const fold0 = await page.isChecked('#foldToggle');
  await page.keyboard.press('o');
  assert.equal(await page.isChecked('#foldToggle'), !fold0);
  await page.keyboard.press('o');
  await page.keyboard.press('p');
  assert.equal(await page.isChecked('#examStaffToggle'), false);
  await page.keyboard.press('p');
  // M → menü; Esc kapatır; 1–6 → bölümler (Türkçe Q/F'de rakamlar aynı)
  await page.keyboard.press('m');
  assert.equal(await page.isVisible('#menuList'), true);
  await page.keyboard.press('Escape');
  assert.equal(await page.isHidden('#menuList'), true);
  await page.keyboard.press('4');
  await page.waitForFunction(() => location.hash === '#gecmis');
  await page.keyboard.press('3');
  await page.waitForFunction(() => location.hash === '#serbest');
  // ? → kısayol listesi (Esc kapatır)
  await page.keyboard.press('Shift+Slash');
  if (!(await page.evaluate(() => document.getElementById('shortcutHelp').open))) await page.keyboard.type('?');
  assert.equal(await page.evaluate(() => document.getElementById('shortcutHelp').open), true);
  const helpRows = await page.locator('#scHelpList dt').count();
  await page.screenshot({ path: `${OUT}/e2e-19-shortcut-help.png` });
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => document.getElementById('shortcutHelp').open), false);
  assert.equal(helpRows, 17);
  // Yazı kutusunda kısayol çalışmaz
  await page.keyboard.press('2');
  await page.waitForFunction(() => location.hash === '#sinav');
  await page.click('#examTabs [data-etab="custom"]');
  await page.waitForFunction(() => !document.getElementById('customExam').hidden);
  await page.fill('#cxName', '');
  await page.type('#cxName', 'B1m');
  assert.equal(await page.inputValue('#cxName'), 'B1m');
  assert.equal(await page.evaluate(() => location.hash), '#kendi-sinavim', '"1" bölüm değiştirmemeli');
  // Ayarlar → Kısayollar: Tekrar çal'ı T yap (Değiştir → tuşa bas); N'ye atayınca çakışma uyarısı; varsayılana dön; kopyala
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press('5');
  await page.waitForFunction(() => location.hash === '#ayarlar');
  await page.click('#settingsPanel [data-tab="keys"].tab');
  assert.equal(await page.isHidden('#settingsActions'), true);
  const row = (id) => `#shortcutsPanel .sc-row[data-sc="${id}"]`;
  await page.click(`${row('replay')} button:text-is("Değiştir")`);
  assert.match(await page.textContent(`${row('replay')} kbd`), /Bir tuşa basın/);
  await page.keyboard.press('t');
  assert.equal(await page.textContent(`${row('replay')} kbd`), 'T');
  assert.equal(await page.evaluate(() => window.solfejLab.CONFIG.SHORTCUTS.replay), 'T');
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('solfejlab.dev.config.v1')).SHORTCUTS.replay), 'T');
  await page.click(`${row('replay')} button:text-is("Değiştir")`);
  await page.keyboard.press('n');
  assert.match(await page.textContent('#scConflictMsg'), /Aynı tuş/);
  assert.equal(await page.evaluate((s) => document.querySelector(s).classList.contains('conflict'), row('skip')), true);
  await page.screenshot({ path: `${OUT}/e2e-20-shortcuts-settings.png`, fullPage: true });
  await page.click(`${row('replay')} button:text-is("Değiştir")`);
  await page.keyboard.press('Escape');
  assert.equal(await page.textContent(`${row('replay')} kbd`), 'N', 'Esc vazgeçer');
  await page.click('#scCopy');
  await page.waitForFunction(() => /kısayol/.test(document.getElementById('notice').textContent));
  await page.click(`${row('replay')} button:text-is("Varsayılana dön")`);
  assert.equal(await page.textContent(`${row('replay')} kbd`), 'R');
  assert.equal(await page.textContent('#scConflictMsg'), '');
  // Ad düzenleme modunda kısayol çalışmaz
  await page.click('#settingsPanel [data-tab="names"].tab');
  await page.check('#editNamesToggle', { force: true });
  await page.keyboard.press('2');
  assert.equal(await page.evaluate(() => location.hash), '#ayarlar', 'ad düzenlerken bölüm değişmemeli');
  await page.click('#editDoneBtn');
  assert.equal(consoleMsgs.filter((m) => /PAGEERROR/.test(m)).length, 0);
  await context.close();
}

// ═══ SENARYO M: telefon ve tablet — iPhone 13, Pixel 7, iPad (Chromium) + WebKit (Safari motoru) yerleşim ═══
if (run('M')) {
  log('M) telefon ve tablet');
  const { devices, webkit } = await import('playwright');
  const SECS = ['ana-sayfa', 'sinav', 'kendi-sinavim', 'serbest', 'gecmis', 'ayarlar', 'yardim'];
  /** Bir cihazda: her bölümün ekran görüntüsü, yatay taşma, dokunma alanı, giriş yazısı */
  async function layoutCheck(page, name, isPhone, isTablet) {
    for (const sec of SECS) {
      await go(page, sec);
      await page.waitForTimeout(150);
      const m = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        bar: (() => { const b = [...document.querySelectorAll('.mainbar')].find((x) => x.offsetParent || getComputedStyle(x).position === 'fixed' && x.getClientRects().length); if (!b || !b.getClientRects().length) return null; const r = b.getBoundingClientRect(); return { pos: getComputedStyle(b).position, bottom: Math.round(innerHeight - r.bottom), minBtn: Math.min(...[...b.querySelectorAll('.btn')].filter((x) => x.offsetParent).map((x) => x.getBoundingClientRect().height)) }; })(),
        inputFont: Math.min(...[...document.querySelectorAll('input, select, textarea')].filter((x) => x.offsetParent && x.type !== 'checkbox' && x.type !== 'range' && x.type !== 'file').map((x) => parseFloat(getComputedStyle(x).fontSize)), 99),
        smallTargets: [...document.querySelectorAll('main .btn, main .tab, main .cx-chip, main .seg-ctl button')].filter((x) => x.offsetParent && x.getBoundingClientRect().height < 40).length,
      }));
      if (m.overflow > 0) throw new Error(`${name} ${sec}: yatay taşma ${m.overflow}px`);
      assert.ok(m.inputFont >= 16, `${name} ${sec}: giriş yazısı ${m.inputFont}px (iPhone büyütmesin diye ≥16)`);
      assert.equal(m.smallTargets, 0, `${name} ${sec}: 40 px'ten küçük dokunma alanı`);
      if (isPhone && (sec === 'sinav' || sec === 'serbest')) {
        assert.ok(m.bar && m.bar.pos === 'fixed' && m.bar.bottom === 0, `${name} ${sec}: ana düğmeler altta sabit çubukta ${JSON.stringify(m.bar)}`);
        assert.ok(m.bar.minBtn >= 44, `${name} ${sec}: çubuk düğmesi ${m.bar.minBtn}px`);
        const off = await page.evaluate(() => [...document.querySelectorAll('.mainbar .btn')].filter((b) => b.offsetParent && (b.getBoundingClientRect().right > innerWidth + 1 || b.getBoundingClientRect().left < -1)).length);
        assert.equal(off, 0, `${name} ${sec}: alt çubuktaki düğmelerin hepsi ekranda`);
      }
      await page.screenshot({ path: `${OUT}/m-${name}-${sec}.png` });
    }
    if (isPhone) {                                  // telefonda görünüm varsayılanı "Porte" (CONFIG.UI.VIEW_MODE_MOBILE)
      await go(page, 'sinav');
      const vm = await page.evaluate(() => document.querySelector('#viewSeg [aria-pressed="true"]')?.dataset.view);
      assert.equal(vm, 'staff', `${name}: telefonda görünüm varsayılanı Porte`);
    }
    if (isTablet) {                                 // iki sütun: solda kontroller, sağda porte ve gösterge
      await go(page, 'sinav');
      const two = await page.evaluate(() => { const a = document.getElementById('examPanel').getBoundingClientRect(), t = document.getElementById('tuner').getBoundingClientRect(); return { left: Math.round(a.left), tunerLeft: Math.round(t.left), aRight: Math.round(a.right) }; });
      log(`${name} iki sütun:`, JSON.stringify(two));
      assert.ok(two.tunerLeft >= two.aRight, 'tablette porte ve gösterge sağ sütunda');
    }
  }
  for (const [name, dev, phone, tablet] of [['iphone13', devices['iPhone 13'], true, false], ['pixel7', devices['Pixel 7'], true, false], ['ipad', devices['iPad (gen 7)'], false, true]]) {
    const { context, page, consoleMsgs } = await openPage('offline', { ...FAST, QUESTION_COUNTS: { single: 1, double: 1, triple: 1 } }, { device: dev });
    await layoutCheck(page, name, phone, tablet);
    if (name === 'iphone13') {
      // Sanal şarkıcı telefonda: alttaki çubuktan dokunarak başlat → kısa sınav biter
      await go(page, 'sinav');
      await page.tap('#startBtn');
      await waitFor(page, () => window.__dbg.state === 'LISTENING', null, 15000);
      assert.match(await page.textContent('#notice'), /Kulaklık/, 'telefonda kulaklık uyarısı');
      // Arka plana geçince kendiliğinden duraklar; dönünce "Devam"
      await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
      assert.equal(await page.evaluate(() => window.__dbg.paused), true, 'arka planda duraklamalı');
      await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); });
      assert.equal(await page.evaluate(() => window.__dbg.paused), true, 'dönünce kendiliğinden sürmemeli');
      const banner = await page.evaluate(() => { const b = document.getElementById('resumeBanner'); return { shown: !b.hidden, kind: b.dataset.kind, btn: document.getElementById('resumeBtn').textContent }; });
      assert.ok(banner.shown && banner.kind === 'resumeBackground' && /Devam et/.test(banner.btn), `arka plandan dönüşte durum mesajı ve "Devam et" ${JSON.stringify(banner)}`);
      await page.screenshot({ path: `${OUT}/m-iphone13-background.png` });
      await page.tap('#resumeBtn');
      await waitFor(page, () => !window.__dbg.paused && document.getElementById('resumeBanner').hidden, null, 5000);
      await waitFor(page, () => window.__dbg.state === 'SUMMARY', null, 40000);
      const sc = await page.evaluate(() => ({ score: window.__dbg.diag.score, statuses: window.__dbg.session.results.map((r) => r.status).join(',') }));
      log('iPhone 13 sınav:', JSON.stringify(sc));
      assert.equal(sc.statuses, 'done,done,done');
      await page.screenshot({ path: `${OUT}/m-iphone13-summary.png`, fullPage: true });
    }
    assert.equal(consoleMsgs.filter((m) => /PAGEERROR/.test(m)).length, 0, `${name}: sayfa hatası`);
    await context.close();
  }
  // Dikey ve yatay: iPhone 13 (390×844) ve iPad (820×1180). Ekran görüntüsü, ekrandan taşan öğe, tuval iç çözünürlüğü
  {
    const ipad = { ...devices['iPad (gen 7)'], viewport: { width: 820, height: 1180 }, screen: { width: 820, height: 1180 } };
    const ipadL = { ...ipad, viewport: { width: 1180, height: 820 }, screen: { width: 1180, height: 820 } };
    for (const [name, dev] of [['iphone13-dikey', devices['iPhone 13']], ['iphone13-yatay', devices['iPhone 13 landscape']], ['ipad820-dikey', ipad], ['ipad820-yatay', ipadL]]) {
      const { context, page, consoleMsgs } = await openPage('offline', FAST, { device: dev });
      const measure = () => page.evaluate(() => {
        const W = document.documentElement.clientWidth;
        const out = [...document.querySelectorAll('main *, header *')].filter((x) => {
          if (!x.getClientRects().length || x.closest('[hidden], dialog:not([open])')) return false;
          const b = x.getBoundingClientRect();
          if (b.width === 0 || b.right <= W + 1) return false;
          for (let q = x.parentElement; q && q !== document.body; q = q.parentElement) { const o = getComputedStyle(q).overflowX; if (o !== 'visible') return false; }   // kendi içinde kayan / kırpılan kutu
          return true;
        }).slice(0, 3).map((x) => `${x.tagName.toLowerCase()}#${x.id}.${[...x.classList].join('.')} → ${Math.round(x.getBoundingClientRect().right)}/${W}`);
        const cv = document.getElementById('contour'), cr = cv.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
        return { scroll: document.documentElement.scrollWidth - innerWidth, out, canvas: cv.offsetParent ? { w: cv.width, h: cv.height, expect: Math.round(Math.round(cr.width) * dpr), expectH: Math.round(Math.round(cr.height) * dpr) } : null };
      });
      for (const sec of ['ana-sayfa', 'sinav', 'serbest', 'ayarlar']) {
        await go(page, sec);
        await page.waitForTimeout(200);
        const r = await measure();
        assert.ok(r.scroll <= 0 && r.out.length === 0, `${name} ${sec}: yatay taşma ${r.scroll}px · ${r.out.join(' | ')}`);
        if (r.canvas) assert.ok(r.canvas.w === r.canvas.expect && r.canvas.h === r.canvas.expectH, `${name} ${sec}: tuval iç çözünürlüğü = CSS boyutu × devicePixelRatio ${JSON.stringify(r.canvas)}`);
        await page.screenshot({ path: `${OUT}/m-${name}-${sec}.png` });
      }
      // Döndürme: aynı sayfada boyut değişince tuval yeniden ölçülür, taşma olmaz
      const vp = dev.viewport;
      await go(page, 'sinav');
      await page.setViewportSize({ width: vp.height, height: vp.width });
      await page.waitForTimeout(400);
      const rot = await measure();
      assert.ok(rot.scroll <= 0 && rot.out.length === 0, `${name}: döndürünce yatay taşma ${rot.scroll}px · ${rot.out.join(' | ')}`);
      if (rot.canvas) assert.ok(rot.canvas.w === rot.canvas.expect && rot.canvas.h === rot.canvas.expectH, `${name}: döndürünce tuval yeniden boyutlanmalı ${JSON.stringify(rot.canvas)}`);
      await page.screenshot({ path: `${OUT}/m-${name}-dondurulmus.png` });
      log(`${name}: yerleşim ve döndürme tamam`, JSON.stringify(rot.canvas));
      assert.equal(consoleMsgs.filter((m) => /PAGEERROR/.test(m)).length, 0, `${name}: sayfa hatası`);
      await context.close();
    }
  }
  // WebKit (Safari motoru): yerleşim ve sayfa hataları
  let wk = null;
  try { wk = await webkit.launch(); } catch (e) { log('WebKit kurulu değil, atlandı:', e.message.split('\n')[0]); }
  if (wk) {
    for (const [name, dev, phone, tablet] of [['webkit-iphone13', devices['iPhone 13'], true, false], ['webkit-ipad', devices['iPad (gen 7)'], false, true]]) {
      const context = await wk.newContext({ ...dev });
      await context.addInitScript(`try { localStorage.clear(); localStorage.setItem('solfejlab.dev.config.v1', '{"UI":{"THEME":"klasik"}}'); } catch (e) {}`);   // M: klasik tema
      await context.route(/cdn\.jsdelivr\.net|unpkg\.com|esm\.sh|tonejs\.github\.io|fonts\.googleapis\.com|fonts\.gstatic\.com/, (r) => r.abort());
      const page = await context.newPage();
      const errs = [];
      page.on('pageerror', (e) => errs.push(e.message));
      await page.goto(`${BASE}?debug#ana-sayfa`);
      await page.waitForFunction(() => window.__dbg && window.solfejLab);
      await layoutCheck(page, name, phone, tablet);
      assert.deepEqual(errs, [], `${name}: sayfa hatası`);
      log(`${name}: yerleşim tamam`);
      await context.close();
    }
    await wk.close();
  }
}

// ═══ SENARYO Y: yeni tema (geliştirici sitesinde varsayılan) — aşama aşama denetimler ═══
if (run('Y')) {
  log('Y) yeni tema');
  // istek-7 Aşama 6: sade menü — Alıştırma (Tek ses · Akor · Serbest çalışma), eski adresler yönlenir, işlevler yerinde
  {
    const { context, page, consoleMsgs } = await openPage('offline', FAST, { theme: 'yeni', hash: 'ana-sayfa', width: 1280, height: 900, duzen: true, rhythm: true });
    const menu = await page.evaluate(() => [...document.querySelectorAll('#menuList a')].filter((a) => a.offsetParent !== null).map((a) => a.textContent.trim()));
    log('sade menü:', JSON.stringify(menu), await page.evaluate(() => location.hash));
    assert.deepEqual(menu, ['Alıştırma', 'Sınav', 'Kendi sınavını hazırla', 'Ezgi', 'Ritim', 'Laboratuvar', 'Ayarlar', 'Yardım']);
    assert.equal(await page.evaluate(() => location.hash), '#tek-ses', '#ana-sayfa → #tek-ses');
    // istek-7 Aşama 7: tam genişlik, menü tek eksende, seçili sekme hover okunur, dalgalı çizgi yok
    await page.hover('#menuList a[aria-current="page"]');
    await page.waitForTimeout(200);
    const look = await page.evaluate(() => {
      const cur = getComputedStyle(document.querySelector('#menuList a[aria-current="page"]'));
      const tops = [...document.querySelectorAll('#menuList a')].filter((x) => x.offsetParent).map((x) => Math.round(x.getBoundingClientRect().top));
      const wavy = [...document.querySelectorAll('.wavy')].map((w) => getComputedStyle(w).backgroundImage);
      return { fg: cur.color, bg: cur.backgroundColor, tops: [...new Set(tops)], appW: document.querySelector('.app').getBoundingClientRect().width, vw: innerWidth, wavy: [...new Set(wavy)] };
    });
    log('görünüm:', JSON.stringify(look));
    assert.equal(look.bg, 'rgb(244, 190, 44)', 'seçili sekme hover: sarı dolgu kalır');
    assert.equal(look.fg, 'rgb(22, 22, 22)', 'seçili sekme hover: koyu yazı (kontrast 10,5:1)');
    assert.equal(look.tops.length, 1, 'menü bağlantıları aynı satırda');
    assert.ok(look.appW >= look.vw - 80, `tam genişlik (${look.appW}/${look.vw})`);
    assert.deepEqual(look.wavy, ['none'], 'başlıklarda dalgalı çizgi yok');
    await page.mouse.move(640, 880);
    const sub = async () => page.evaluate(() => ({ hash: location.hash, sub: [...document.querySelectorAll('#pracNav a')].filter((a) => a.offsetParent !== null).map((a) => a.textContent + (a.getAttribute('aria-current') ? '*' : '')).join(','),
      top: document.querySelector('#menuList a[aria-current]')?.textContent.trim(), home: document.documentElement.dataset.home === '1', homePlay: !!document.getElementById('homePlayBtn').offsetParent,
      single: !!document.getElementById('singleFields').offsetParent, drill: !!document.getElementById('drillSetup').offsetParent, ptabs: !!document.getElementById('practiceTabs').offsetParent }));
    const a = await sub();
    assert.deepEqual([a.sub, a.top, a.home, a.homePlay], ['Tek ses*,Akor,Serbest çalışma', 'Alıştırma', true, true], JSON.stringify(a));
    const clickSub = async (k) => { await page.click(`#pracNav a[data-psec="${k}"]`); await waitFor(page, (x) => document.documentElement.dataset.pracNav === x, k, 5000); };
    await clickSub('akor');
    const b = await sub();
    assert.deepEqual([b.hash, b.sub, b.top, b.home, b.single, b.drill, b.ptabs], ['#akor', 'Tek ses,Akor*,Serbest çalışma', 'Alıştırma', false, true, false, false], JSON.stringify(b));
    await clickSub('serbest-calisma');
    const c = await sub();
    assert.deepEqual([c.hash, c.sub, c.single, c.drill], ['#serbest-calisma', 'Tek ses,Akor,Serbest çalışma*', false, true], JSON.stringify(c));
    // Eski adresler yeni yerlerine
    for (const [from, to] of [['serbest', '#akor'], ['alistirma', '#serbest-calisma'], ['ana-sayfa', '#tek-ses']]) {
      await page.evaluate((h) => { location.hash = h; }, from);
      await page.waitForTimeout(150);
      assert.equal(await page.evaluate(() => location.hash), to, `#${from} → ${to}`);
    }
    // Ezgi ve Ritim yalnız kendi üst sekmelerinden (Alıştırma içinde bağlantı yok); Akor'da tek soru çalışır
    assert.equal(await page.evaluate(() => [...document.querySelectorAll('#sec-practice a[href="#ezgi"], #sec-practice a[href="#ritim"]')].filter((x) => x.offsetParent !== null).length), 0);
    await clickSub('akor');
    await page.click('#playBtn');
    await waitFor(page, () => ['LISTENING', 'COMPLETE'].includes(window.__dbg.state), null, 15000);
    await page.screenshot({ path: `${OUT}/y-0-sade-menu.png` });
    assert.deepEqual(consoleMsgs.filter((m) => /PAGEERROR/.test(m)), []);
    await context.close();
  }
  // Aşama 1: sadeleştirme
  {
    const { context, page } = await openPage('offline', FAST, { theme: 'yeni', hash: 'serbest' });
    await page.click('#playBtn');
    await waitFor(page, () => window.__dbg.state === 'LISTENING' || window.__dbg.state === 'COMPLETE', null, 15000);
    const y = await page.evaluate(() => {
      const vis = (sel) => { const e = document.querySelector(sel); return !!e && e.getClientRects().length > 0; };
      const text = document.body.innerText;
      return {
        theme: document.documentElement.dataset.theme, hz: /\bHz\b/.test(text), gauge: vis('.vgauge'), readouts: vis('.tuner .readouts'),
        canvas: vis('#contour'), topSwitch: vis('#staffTopSwitch'), topOn: document.getElementById('staffTopToggle').checked,
        examSwitch: vis('#examStaffSwitch'), attrib: vis('footer.attrib'), tech: vis('.tech-info'),
      };
    });
    log('yeni tema · serbest çalışma:', JSON.stringify(y));
    assert.deepEqual(y, { theme: 'yeni', hz: false, gauge: false, readouts: false, canvas: false, topSwitch: true, topOn: false, examSwitch: false, attrib: false, tech: true },
      'yeni tema: Hz yok, gösterge yok, porte varsayılan kapalı, başlıkta anahtar, atıf satırı yok (teknik çipler geliştiricide kalır)');
    await page.click('#staffTopSwitch');
    assert.equal(await page.evaluate(() => document.getElementById('contour').getClientRects().length > 0), true, '"Porteyi göster" porteyi açar');
    await page.screenshot({ path: `${OUT}/y-1-sade.png`, fullPage: true });
    await page.keyboard.press('p');                                   // kısayol P: yeni temada da porte aç/kapa
    assert.equal(await page.evaluate(() => document.getElementById('staffTopToggle').checked), false);
    await go(page, 'yardim');
    assert.equal(await page.evaluate(() => document.getElementById('aboutLicenses').getClientRects().length > 0 && /Salamander Grand Piano – Alexander Holm \(CC BY 3\.0\)/.test(document.getElementById('aboutLicenses').textContent)), true, 'atıf Yardım → Hakkında ve lisanslar');
    // Geliştirici: tema anahtarı → klasik (karşılaştırma)
    await go(page, 'ayarlar');
    await page.click('#settingsPanel [data-tab="view"].tab');
    await page.click('label:has(#themeToggle)');
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'klasik');
    await page.click('label:has(#themeToggle)');
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'yeni');
    await context.close();
  }
  // Aşama 2: ana ekran = tek ses çalışması; "Önceki testlerim" sağ altta; seçenekler üstte
  {
    const { context, page } = await openPage('offline', FAST, { theme: 'yeni', hash: 'ana-sayfa' });
    const h = await page.evaluate(() => {
      const vis = (sel) => { const e = document.querySelector(sel); return !!e && e.getClientRects().length > 0; };
      return { practice: !document.getElementById('sec-practice').hidden, home: !document.getElementById('sec-home').hidden,
        play: vis('#homePlayBtn'), tabs: vis('#practiceTabs'), fields: vis('#singleFields'), notes: vis('#notes'), coach: vis('#coachLine'),
        fab: vis('#historyFab'), pop: vis('#historyPop'), drillLink: !!document.querySelector('#menuList a[data-sec="alistirma"]'), tiles: vis('.tiles') };
    });
    log('yeni tema · ana ekran:', JSON.stringify(h));
    assert.deepEqual(h, { practice: true, home: false, play: true, tabs: false, fields: false, notes: true, coach: true, fab: true, pop: false, drillLink: true, tiles: false });
    await page.screenshot({ path: `${OUT}/y-2-ana-ekran.png`, fullPage: true });
    // "▶ Çal": tek seslerden durdurana kadar alıştırma
    await page.click('#homePlayBtn');
    await waitFor(page, () => window.__dbg.state === 'COMPLETE' && window.__dbg.session?.drill, null, 15000);
    const d = await page.evaluate(() => ({ kinds: [...new Set(window.__dbg.session.questions.map((q) => q.kind))].join(), until: window.__dbg.session.drill.count, n: window.__dbg.exercise.notes.length }));
    assert.deepEqual(d, { kinds: 'single', until: 0, n: 1 });
    await waitFor(page, () => window.__dbg.session?.index >= 2, null, 20000);
    await page.click('#drillStopBtn');
    await waitFor(page, () => window.__dbg.state === 'SUMMARY', null, 10000);
    // Önceki testlerim: düğmeyle aç / kapa; tarih · tür · puan; en yeni üstte
    await page.click('#historyFab');
    const pop = await page.evaluate(() => ({ open: !document.getElementById('historyPop').hidden, items: [...document.querySelectorAll('#histPopList li')].map((li) => li.textContent), best: document.getElementById('bestLine').hidden }));
    log('önceki testlerim paneli:', JSON.stringify(pop));
    assert.equal(pop.open, true);
    assert.equal(pop.items.length, 1);
    assert.match(pop.items[0], /^\d{1,2} \S+ \d{4} · Alıştırma · \d+ soru · [\d,]+\/100$/);
    assert.equal(pop.best, true, 'sınav yokken "En iyin" gizli');
    await page.screenshot({ path: `${OUT}/y-3-onceki-testlerim.png` });
    await page.click('#historyFab');
    assert.equal(await page.evaluate(() => document.getElementById('historyPop').hidden), true, 'yeniden basınca kapanır');
    // #gecmis adresi: ana ekran + panel açık
    await page.evaluate(() => { location.hash = 'gecmis'; });
    await waitFor(page, () => !document.getElementById('historyPop').hidden && location.hash === '#ana-sayfa', null, 5000);
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => document.getElementById('historyPop').hidden), true, 'Esc kapatır');
    // #alistirma → Alıştırma sekmesi (kurulum görünür); #serbest → tek soru
    await page.evaluate(() => { location.hash = 'alistirma'; });
    await waitFor(page, () => document.querySelector('#practiceTabs [data-ptab="drill"]').getAttribute('aria-selected') === 'true' && !document.getElementById('drillSetup').hidden, null, 5000);
    await go(page, 'serbest');
    assert.equal(await page.evaluate(() => document.querySelector('#practiceTabs [data-ptab="single"]').getAttribute('aria-selected')), 'true');
    await context.close();
  }
  // Aşama 3: yerleşim — masaüstünde iki sütun; tablet ve telefonda tek sütun + "⋮" yan panel
  {
    const R = (sel) => page.evaluate((q) => { const e = document.querySelector(q); if (!e || !e.getClientRects().length) return null; const r = e.getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), b: Math.round(r.bottom), w: Math.round(r.width) }; }, sel);
    let page, context;
    ({ context, page } = await openPage('offline', FAST, { theme: 'yeni', hash: 'serbest', width: 1280, height: 900 }));
    const ws = await R('#practiceSlot'), panel = await R('#practicePanel');
    const d = await page.evaluate(() => ({ audioIn: !!document.querySelector('#practicePanel .audio-row'), menu: document.getElementById('menuList').parentElement.id, opts: document.getElementById('optsBtn').getClientRects().length > 0 }));
    log('masaüstü:', JSON.stringify({ ws, panel, ...d }));
    assert.ok(ws && panel && panel.l >= ws.r && Math.abs(panel.t - ws.t) < 200, 'masaüstü: çalışma alanı solda, seçenekler sağda');
    assert.deepEqual(d, { audioIn: true, menu: 'topbar', opts: false });
    await page.screenshot({ path: `${OUT}/y-4-masaustu.png` });
    await context.close();
    for (const [name, vp] of [['tablet', { width: 820, height: 1180 }], ['telefon', { width: 390, height: 844 }]]) {
      ({ context, page } = await openPage('offline', FAST, { theme: 'yeni', hash: 'sinav', device: { viewport: vp, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } }));
      await page.click('#startBtn', { force: true });   // ana düğmeler altta sabit çubukta (yan panel kapalıyken de görünür)
      await waitFor(page, () => window.__dbg.state === 'LISTENING', null, 15000);
      const m = await page.evaluate(() => {
        const vis = (q) => { const e = document.querySelector(q); return !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility === 'visible'; };
        const r = (q) => document.querySelector(q).getBoundingClientRect();
        return { title: vis('#exTitle'), notes: vis('#notes'), coach: vis('#coachLine'), start: vis('#endBtn'), info: vis('#examInfo'), tabs: vis('#examTabs'), audio: vis('.audio-row'),
          inDrawer: document.getElementById('examPanel').parentElement.id, opts: vis('#optsBtn'), mainbarBottom: Math.round(innerHeight - r('#examControls .mainbar').bottom),
          wsWidth: Math.round(r('#examSlot').width), scroll: document.documentElement.scrollWidth - innerWidth };
      });
      log(`${name} (sınav sırasında):`, JSON.stringify(m));
      assert.deepEqual([m.title, m.notes, m.coach, m.start, m.info, m.tabs, m.audio, m.inDrawer, m.opts, m.mainbarBottom], [true, true, true, true, false, false, false, 'drawerSlot', true, 0],
        `${name}: ekranda yalnız başlık, notalar, yönlendirme ve ana düğmeler; seçenekler yan panelde`);
      assert.ok(m.wsWidth >= vp.width - 80, `${name}: tek sütun (${m.wsWidth} px)`);
      assert.ok(m.scroll <= 0, `${name}: yatay taşma ${m.scroll}px`);
      await page.screenshot({ path: `${OUT}/y-5-${name}-kapali.png` });
      await page.tap('#optsBtn');
      await waitFor(page, () => document.documentElement.classList.contains('drawer-open'), null, 3000);
      await page.waitForTimeout(300);
      const o = await page.evaluate(() => ({ info: document.getElementById('examInfo').getBoundingClientRect().left >= 0 && getComputedStyle(document.getElementById('examInfo')).visibility === 'visible', menu: document.getElementById('menuList').parentElement.id, lock: getComputedStyle(document.body).overflow }));
      assert.deepEqual(o, { info: true, menu: 'drawerNav', lock: 'hidden' }, `${name}: yan panel açık — seçenekler ve bölümler görünür, sayfa kaymaz`);
      await page.screenshot({ path: `${OUT}/y-5-${name}-acik.png` });
      await page.mouse.click(vp.width - 10, vp.height / 2);   // karartılmış arka plana dokun
      await waitFor(page, () => !document.documentElement.classList.contains('drawer-open'), null, 3000);
      await page.tap('#optsBtn');
      await page.keyboard.press('Escape');
      assert.equal(await page.evaluate(() => document.documentElement.classList.contains('drawer-open')), false, 'Esc kapatır');
      // Döndürme: yatay taşma yok, düzen bozulmaz
      await page.setViewportSize({ width: vp.height, height: vp.width });
      await page.waitForTimeout(350);
      const rot = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth - innerWidth, wide: document.documentElement.classList.contains('yeni-narrow') }));
      assert.ok(rot.scroll <= 0, `${name} döndürülünce yatay taşma ${rot.scroll}px`);
      await context.close();
    }
  }
  // Aşama 5: zorlanılan konular — satır, "Bunları çalış", kayıt
  {
    const { context, page } = await openPage('offline', FAST, { theme: 'yeni', hash: 'ana-sayfa', width: 1280, height: 900 });
    assert.equal(await page.evaluate(() => document.getElementById('weakLine').hidden), true, 'kayıt yokken satır gizli');
    await page.evaluate(() => localStorage.setItem('solfejlab.dev.zayif.v1', JSON.stringify({ v: 1, items: { 'aralik:d5': { streak: 0, misses: 2, at: 1 }, 'akor:diminished:1': { streak: 1, misses: 1, at: 2 } } })));
    await page.reload();
    await page.waitForFunction(() => window.__dbg && window.solfejLab);
    const line = await page.evaluate(() => ({ hidden: document.getElementById('weakLine').hidden, text: document.getElementById('weakLine').textContent }));
    log('zorlandıkların:', JSON.stringify(line));
    assert.equal(line.hidden, false);
    assert.equal(line.text, "Üzerinde çalıştıkların: Eksilmiş 5'li (triton) · Eksilmiş akor · 1. çevrim (6)Bunları çalış");
    await page.screenshot({ path: `${OUT}/y-6-zorlandiklarin.png` });
    await page.click('#weakBtn');
    await waitFor(page, () => window.__dbg.state === 'LISTENING' && window.__dbg.session?.drill, null, 15000);
    const q = await page.evaluate(() => window.__dbg.session.questions.map((x) => x.type.id + ':' + x.inversion));
    log('"Bunları çalış" soruları:', q.join(' '));
    assert.equal(q.length, 10);
    assert.ok(q.every((x) => x === 'd5:0' || x === 'diminished:1'), 'yalnız zorlanılan öğeler');
    await page.click('#drillStopBtn');
    await waitFor(page, () => window.__dbg.state === 'SUMMARY', null, 10000);
    const st = await page.evaluate(() => JSON.parse(localStorage.getItem('solfejlab.dev.zayif.v1')));
    assert.ok(st && st.v === 1 && st.items, 'kayıt güncellendi');
    assert.equal(await page.evaluate(() => localStorage.getItem('solfejlab.zayif.v1')), null, 'geliştirici kendi önekini kullanır');
    await context.close();
  }
  // Kullanıcı sitesi: tema yalnız ayarlar.json'dan; teknik çipler gizli; tema anahtarı yok
  {
    const { context, page } = await openPage('offline', { UI: { THEME: 'yeni' } }, { site: 'user', hash: 'sinav', published: { UI: { THEME: 'yeni' } } });
    const u = await page.evaluate(() => ({ theme: document.documentElement.dataset.theme, tech: document.querySelector('.tech-info').getClientRects().length > 0, toggle: !!document.getElementById('themeToggle') }));
    assert.deepEqual(u, { theme: 'yeni', tech: false, toggle: false });
    await context.close();
    const r2 = await openPage('offline', { UI: { THEME: 'yeni' } }, { site: 'user', hash: 'sinav' });   // kişisel ayarda tema yok sayılır
    assert.equal(await r2.page.evaluate(() => document.documentElement.dataset.theme), 'klasik', 'kullanıcı sitesi temayı tarayıcı ayarından almaz');
    await r2.context.close();
  }
}

// ═══ SENARYO O: istek-4 Bölüm A — düzen (A1), koyu mod (A2), görünür düzeltmeler (A3); yalnız yeni temada ═══
if (run('O')) {
  log('O) düzen, koyu mod, görünür düzeltmeler (yeni tema)');
  // A1: panel tutamağı (sürükle, klavye, çift tıklama, sınırlar), panel solda, yazı boyutu, yoğunluk, porte yüksekliği
  {
    const { context, page, consoleMsgs } = await openPage('offline', FAST, { theme: 'yeni', hash: 'sinav', width: 1440, height: 900 });
    const geo = () => page.evaluate(() => {
      const r = (id) => document.getElementById(id).getBoundingClientRect();
      const h = r('panelResizer');
      return { panel: Math.round(r('examPanel').width), panelL: Math.round(r('examPanel').left), ws: Math.round(r('examSlot').left), wsW: Math.round(r('examSlot').width),
        handle: Math.round(h.left + h.width / 2), visible: h.width > 0, stored: JSON.parse(localStorage.getItem(window.__key('layout.v1')) || 'null') };
    });
    let g = await geo();
    log('düzen başlangıç:', JSON.stringify(g));
    assert.equal(g.panel, 360, 'varsayılan panel genişliği');
    assert.ok(g.visible, 'geniş ekranda tutamak görünür');
    const drag = async (sel, dx, dy = 0) => {
      const b = await page.locator(sel).boundingBox();
      const x = b.x + b.width / 2, y = b.y + Math.min(b.height / 2, 200);
      await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 4 }); await page.mouse.move(x + dx, y + dy, { steps: 4 }); await page.mouse.up();
    };
    await drag('#panelResizer', -100);
    g = await geo();
    assert.ok(Math.abs(g.panel - 460) <= 3, `sola sürükle → panel ~460 (${g.panel})`);
    assert.equal(g.stored.panelWidth, g.panel, 'kişisel düzen kaydedildi (layout.v1)');
    await page.focus('#panelResizer');
    await page.keyboard.press('ArrowRight');
    g = await geo();
    assert.equal(g.panel, g.stored.panelWidth);
    assert.ok(Math.abs(g.panel - 444) <= 3, `→ 16 px daraltır (${g.panel})`);
    await drag('#panelResizer', -900);
    g = await geo();
    assert.ok(g.panel <= 720 && g.wsW >= 480, `en fazla ekranın yarısı, çalışma alanı ≥ 480 (${g.panel}, ${g.wsW})`);
    await drag('#panelResizer', 900);
    assert.equal((await geo()).panel, 280, 'en az 280');
    await page.dblclick('#panelResizer');
    g = await geo();
    assert.equal(g.panel, 360, 'çift tıklama → varsayılan');
    assert.equal(g.stored, null, 'kişisel değer silindi');
    // Ayarlar → Görünüm → Düzen
    await go(page, 'ayarlar');
    await page.click('#settingsPanel [data-tab="view"].tab');
    assert.equal(await page.locator('#layoutBox').isVisible(), true, 'Düzen grubu yeni temada görünür');
    await page.click('#layoutBox [data-value="sol"]');
    await page.click('#layoutFont [data-value="buyuk"]');
    await page.click('#layoutDensity [data-value="ferah"]');
    await go(page, 'sinav');
    g = await geo();
    const look = await page.evaluate(() => ({ zoom: getComputedStyle(document.querySelector('.app')).zoom, pad: getComputedStyle(document.getElementById('examPanel')).paddingTop }));
    log('panel solda, büyük yazı, ferah:', JSON.stringify({ ...g, ...look }));
    assert.ok(g.panelL < g.ws, 'panel solda');
    assert.equal(+look.zoom, 1.12, 'yazı boyutu "büyük" → tüm arayüz ×1,12');
    assert.equal(look.pad, '22px', 'yoğunluk "ferah"');
    assert.ok(Math.abs(g.panel - 360 * 1.12) <= 2, 'ekranda ölçekli genişlik');
    const before = g.panel;
    await drag('#panelResizer', 60);                                  // panel solda: sağa sürükle → genişler
    g = await geo();
    assert.ok(Math.abs(g.panel - before - 60) <= 3, `solda sağa sürükle → genişler (${before} → ${g.panel})`);
    assert.ok(Math.abs(g.stored.panelWidth - (360 + 60 / 1.12)) <= 3, `kayıt ölçeksiz CSS pikseli (${g.stored.panelWidth})`);
    await page.screenshot({ path: `${OUT}/o-1-duzen-solda.png` });
    // Porte yüksekliği (porte açıkken alt kenar)
    await page.click('#staffTopSwitch');
    const ch = () => page.evaluate(() => Math.round(document.getElementById('contour').getBoundingClientRect().height));
    const h0 = await ch();
    await drag('#staffResizer', 0, 56);
    const h1 = await ch();
    assert.ok(Math.abs(h1 - h0 - 56) <= 4, `porte alt kenarından uzar (${h0} → ${h1})`);
    await page.focus('#staffResizer');
    await page.keyboard.press('ArrowUp');
    assert.ok(Math.abs((await ch()) - h1 + 16 * 1.12) <= 3, '↑ kısaltır');
    // Düzeni sıfırla
    await go(page, 'ayarlar');
    await page.click('#layoutReset');
    await go(page, 'sinav');
    g = await geo();
    assert.deepEqual([g.panel, g.stored, g.panelL > g.ws], [360, null, true], 'sıfırla → varsayılan (sağda, 360)');
    // Geliştirici: düzen düzenleme modu → sıra ve panel genişliği CONFIG.LAYOUT'a, ayarlar.json'a girer
    await go(page, 'ayarlar');
    await page.click('label:has(#layoutEditToggle)');
    await go(page, 'sinav');
    assert.equal(await page.evaluate(() => document.documentElement.classList.contains('layout-edit')), true);
    await page.focus('#tuner');
    await page.keyboard.press('ArrowUp');                              // "Porte ve öneriler" kartı yukarı
    const ord = await page.evaluate(() => ({ cfg: window.solfejLab.CONFIG.LAYOUT.ORDER.workspace, tunerTop: document.getElementById('tuner').getBoundingClientRect().top, notesTop: document.querySelector('[data-card="notes"]').getBoundingClientRect().top }));
    assert.deepEqual(ord.cfg, ['tuner', 'notes']);
    assert.ok(ord.tunerTop < ord.notesTop, 'kart ekranda da üstte');
    // Seçenekler panelinde sürükle-bırak: "Ses ayarları" grubunu en üste
    const sesBox = await page.locator('#examAudioSlot').boundingBox(), tabsBox = await page.locator('#examTabs').boundingBox();
    await page.mouse.move(sesBox.x + 30, sesBox.y + 10); await page.mouse.down();
    await page.mouse.move(sesBox.x + 30, sesBox.y - 40, { steps: 5 }); await page.mouse.move(tabsBox.x + 30, tabsBox.y + 2, { steps: 8 }); await page.mouse.up();
    assert.equal((await page.evaluate(() => window.solfejLab.CONFIG.LAYOUT.ORDER.options))[0], 'ses', 'sürükle-bırak: ses ayarları en üstte');
    await drag('#panelResizer', -40);
    const pw = await page.evaluate(() => window.solfejLab.CONFIG.LAYOUT.PANEL_WIDTH);
    assert.ok(Math.abs(pw - 400) <= 3, `düzenleme modunda genişlik yayın ayarına (${pw})`);
    assert.equal((await geo()).stored, null, 'düzenleme modunda kişisel kayıt yok');
    await page.screenshot({ path: `${OUT}/o-2-duzenleme-modu.png` });
    await go(page, 'ayarlar');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#publishDownload')]);
    const pub = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
    log('ayarlar.json (düzen):', JSON.stringify(pub.LAYOUT));
    assert.deepEqual(pub.LAYOUT.ORDER.workspace, ['tuner', 'notes']);
    assert.equal(pub.LAYOUT.ORDER.options[0], 'ses');
    assert.equal(pub.LAYOUT.PANEL_WIDTH, pw);
    await page.click('label:has(#layoutEditToggle)');
    assert.deepEqual(consoleMsgs.filter((m) => /PAGEERROR/.test(m)), []);
    await context.close();
  }
  // A1: ayarlar.json'daki düzen kullanıcı sitesinde varsayılan; kişinin düzeni önde. Telefonda tutamak yok, yazı boyutu geçerli
  {
    const PUBL = { UI: { THEME: 'yeni' }, LAYOUT: { PANEL_WIDTH: 420, ORDER: { workspace: ['tuner', 'notes'] } } };
    const { context, page } = await openPage('offline', null, { site: 'user', hash: 'sinav', width: 1440, height: 900, published: PUBL });
    let w = await page.evaluate(() => Math.round(document.getElementById('examPanel').getBoundingClientRect().width));
    assert.equal(w, 420, 'kullanıcı sitesi ayarlar.json düzeniyle açılır');
    assert.ok(await page.evaluate(() => document.getElementById('tuner').getBoundingClientRect().top < document.querySelector('[data-card="notes"]').getBoundingClientRect().top), 'yayındaki kart sırası');
    await page.evaluate(() => localStorage.setItem('solfejlab.layout.v1', JSON.stringify({ v: 1, panelWidth: 300 })));
    await page.reload();
    await page.waitForFunction(() => window.__dbg);
    w = await page.evaluate(() => Math.round(document.getElementById('examPanel').getBoundingClientRect().width));
    assert.equal(w, 300, 'kişinin düzeni ayarlar.json\'ın önünde');
    assert.equal(await page.locator('#layoutEditToggle').count(), 0, 'kullanıcı sitesinde düzenleme modu yok');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => localStorage.setItem('solfejlab.layout.v1', JSON.stringify({ v: 1, fontScale: 'cokbuyuk', density: 'siki' })));
    await page.reload();
    await page.waitForFunction(() => window.__dbg);
    const ph = await page.evaluate(() => ({ handle: document.getElementById('panelResizer').getClientRects().length, zoom: getComputedStyle(document.querySelector('.app')).zoom, over: document.documentElement.scrollWidth - innerWidth }));
    log('telefon düzeni:', JSON.stringify(ph));
    assert.deepEqual([ph.handle, +ph.zoom], [0, 1.25], 'telefonda tutamak yok; yazı boyutu geçerli');
    assert.ok(ph.over <= 0, 'telefonda yatay taşma yok');
    await context.close();
  }
  // A2: koyu mod — 'sistem' cihaza uyar, ay/güneş düğmesi kişisel ayar, tuval renkleri, açılışta parlama yok
  {
    const { context, page, consoleMsgs } = await openPage('offline', FAST, { theme: 'yeni', hash: 'sinav', width: 1280, height: 900 });
    const st = () => page.evaluate(() => ({
      color: document.documentElement.dataset.color, bg: getComputedStyle(document.body).backgroundColor,
      staff: window.__dbg.contour.colors.staff, mode: window.__dbg.CONFIG.UI.COLOR_MODE,
      btn: document.getElementById('colorBtnText').textContent, boot: JSON.parse(localStorage.getItem(window.__key('boot.v1')) || 'null'),
    }));
    let s = await st();
    assert.deepEqual([s.color, s.mode], ['acik', 'sistem'], 'varsayılan: cihaza göre (açık)');
    assert.equal(s.bg, 'rgb(243, 236, 223)', 'açık mod zemini yumuşatıldı (#F3ECDF)');
    await page.emulateMedia({ colorScheme: 'dark' });
    await waitFor(page, () => document.documentElement.dataset.color === 'koyu', null, 3000);
    s = await st();
    log('koyu mod (sistem):', JSON.stringify(s));
    assert.equal(s.bg, 'rgb(31, 27, 22)', 'koyu zemin #1F1B16 (simsiyah değil)');
    assert.match(s.staff, /242, 234, 220/, 'tuval (porte) renkleri koyu moda göre yeniden okundu');
    assert.equal(s.btn, 'Açık moda geç');
    await page.click('#staffTopSwitch');
    await page.click('#startBtn');
    await waitFor(page, () => window.__dbg.state === 'LISTENING', null, 15000);
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${OUT}/o-3-koyu-sinav.png` });
    await page.click('#colorBtn');                                   // güneş → açık (kişisel ayar)
    s = await st();
    assert.deepEqual([s.color, s.mode, s.boot.color], ['acik', 'acik', 'acik'], 'düğme açık moda geçirir; kaydedilir');
    assert.match(s.staff, /22, 22, 22/);
    await page.click('#colorBtn');
    assert.equal((await st()).color, 'koyu');
    await page.click('#endBtn');
    // Yayın ayarlarına girmez (kişisel)
    await go(page, 'ayarlar');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#publishDownload')]);
    assert.equal(JSON.parse(fs.readFileSync(await dl.path(), 'utf8')).UI?.COLOR_MODE, undefined, 'renk modu ayarlar.json\'a yazılmaz');
    // Açılışta parlama yok: mod, sayfanın gövdesi oluşmadan uygulanır
    await page.addInitScript(() => {
      new MutationObserver((_, o) => { if (document.body) { window.__early = document.documentElement.dataset.color || 'yok'; o.disconnect(); } }).observe(document, { childList: true, subtree: true });
    });
    await page.reload();
    await page.waitForFunction(() => window.__dbg);
    assert.equal(await page.evaluate(() => window.__early), 'koyu', 'koyu mod gövde çizilmeden önce uygulanır');
    assert.deepEqual(consoleMsgs.filter((m) => /PAGEERROR/.test(m)), []);
    await context.close();
  }
  // Kullanıcı sitesi: tema ayarlar.json'dan; renk modu kişisel (izinli), klasikte iz yok
  {
    const { context, page } = await openPage('offline', { UI: { COLOR_MODE: 'koyu' } }, { site: 'user', hash: 'ana-sayfa', published: { UI: { THEME: 'yeni' } } });
    assert.equal(await page.evaluate(() => document.documentElement.dataset.color), 'koyu', 'kullanıcı sitesinde kişisel renk modu');
    await page.screenshot({ path: `${OUT}/o-4-kullanici-koyu.png` });
    await context.close();
    const k = await openPage('offline', { UI: { COLOR_MODE: 'koyu' } }, { site: 'user', hash: 'ana-sayfa' });
    assert.deepEqual(await k.page.evaluate(() => [document.documentElement.dataset.theme, document.documentElement.dataset.color ?? null, localStorage.getItem('solfejlab.boot.v1')]),
      ['klasik', null, null], 'klasik temada renk modu yok');
    await k.context.close();
  }
  // A3: küçük kapatılabilir bildirim, kısa talimat, kullanıcıda teknik öğeler gizli, telefonda kompakt düğme çubuğu
  {
    const { context, page } = await openPage('offline', FAST, {
      site: 'user', hash: 'sinav', published: { UI: { THEME: 'yeni' } },
      device: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 },
    });
    await page.evaluate(() => { window.__singer.enabled = false; });   // talimat yazısı dinlerken okunur (doğrulanmadan)
    await page.click('#startBtn');
    await waitFor(page, () => window.__dbg.state === 'LISTENING', null, 15000);
    await page.waitForTimeout(400);
    const m = await page.evaluate(() => {
      const vis = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
      const bar = document.querySelector('#examControls .mainbar');
      const btns = [...bar.querySelectorAll('.btn')].filter(vis).map((b) => b.getBoundingClientRect());
      const fab = document.getElementById('historyFab').getBoundingClientRect();
      const n = document.getElementById('notice');
      return {
        barH: Math.round(bar.getBoundingClientRect().height), rows: new Set(btns.map((r) => Math.round(r.top))).size, count: btns.length,
        fabOverBar: fab.bottom > bar.getBoundingClientRect().top, status: document.getElementById('statusLine').textContent,
        notice: n.hidden ? '' : n.textContent, closeBtn: !!n.querySelector('.notice-x'), noticeW: Math.round(n.getBoundingClientRect().width),
        thr: vis(document.querySelector('.meter-row .thr')), tech: vis(document.querySelector('.tech-info')),
        lbl: document.getElementById('skipBtn').dataset.lbl, over: document.documentElement.scrollWidth - innerWidth,
      };
    });
    log('telefon (kullanıcı, yeni tema):', JSON.stringify(m));
    assert.equal(m.rows, 1, 'düğme çubuğu tek satır');
    assert.ok(m.barH <= 80, `düğme çubuğu kompakt (${m.barH} px)`);
    assert.equal(m.fabOverBar, false, '"Önceki testlerim" düğme çubuğuyla çakışmıyor');
    assert.equal(m.lbl, 'Soruyu Geç', 'ikincil düğmede küçük etiket');
    assert.equal(m.count, 4, 'çalışırken devre dışı birincil düğme gizli');
    assert.equal(m.status, '“na” diye söyle ve sesi tut.', 'tek kısa talimat');
    assert.ok(['Piyano sesi yüklenemedi, basit ses kullanılıyor.', 'Kulaklık takın: hoparlör sesi mikrofona karışır; sessiz modda ses kesilebilir.'].includes(m.notice.replace('×', '')), 'kullanıcıya kısa bildirim (piyano ayrıntısı yok)');
    assert.ok(!/CDN|internet/.test(m.notice));
    assert.ok(m.closeBtn && m.noticeW < 390, 'bildirim küçük ve kapatılabilir');
    assert.deepEqual([m.thr, m.tech, m.over], [false, false, 0], 'gürültü eşiği ve algılama çipi kullanıcıya gizli; taşma yok');
    await page.screenshot({ path: `${OUT}/o-5-telefon-kompakt.png` });
    await page.click('#notice .notice-x');
    assert.equal(await page.evaluate(() => document.getElementById('notice').hidden), true, 'bildirim kapatılır');
    await context.close();
  }
  // A4: yarı çift yönlü ses — çalarken mikrofon izleri bırakılır, bitince yeniden açılır ("Hazırlanıyor…" → "Şimdi söyle"),
  // izin yeniden sorulmaz (sahte izin), akış ve puanlama sürer; sınırlayıcı çıkış zincirinde
  {
    const { context, page, consoleMsgs } = await openPage('offline',
      { ...FAST, QUESTION_COUNTS: { single: 2, double: 1, triple: 0 }, AUDIO: { ...FAST.AUDIO, DUPLEX: 'yari' } },
      { theme: 'yeni', hash: 'sinav', width: 1280, height: 900, mobileFix: true });
    await page.evaluate(() => {
      window.__gum = 0; window.__trackLog = [];
      const orig = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = async (c) => { window.__gum++; const s = await orig(c); window.__lastTrack = s.getAudioTracks()[0]; return s; };
      setInterval(() => {
        const d = window.__dbg, st = document.getElementById('statusLine').textContent;
        window.__trackLog.push([d.state, window.__lastTrack?.readyState || 'yok', st]);
      }, 40);
    });
    await page.click('#startBtn');
    await waitFor(page, () => window.__dbg.state === 'SUMMARY', null, 60000);
    const r = await page.evaluate(() => {
      const log = window.__trackLog;
      return {
        gum: window.__gum, reopenMs: window.__dbg.lastReopenMs,
        playingLive: log.filter(([s, t, st]) => s === 'PLAYING' && st !== 'Hazırlanıyor…' && t === 'live').length,   // çalım sırasında (hazırlık hariç)
        playingEnded: log.filter(([s, t]) => s === 'PLAYING' && t === 'ended').length,
        preparing: log.some(([s, , st]) => s === 'PLAYING' && st === 'Hazırlanıyor…'),
        singNow: log.some(([s, , st]) => s === 'LISTENING' && st.startsWith('Şimdi söyle')),
        listenEnded: log.filter(([s, t]) => s === 'LISTENING' && t === 'ended').length,
        limiter: !!window.__dbg.limiter, half: window.__dbg.halfDuplex,
      };
    });
    log('yarı çift yönlü:', JSON.stringify(r));
    assert.ok(r.gum >= 3, 'her soruda mikrofon yeniden açıldı');
    assert.equal(r.playingLive, 0, 'çalarken mikrofon izi açık değil');
    assert.ok(r.playingEnded > 0);
    assert.equal(r.listenEnded, 0, 'dinlerken mikrofon açık');
    assert.ok(r.preparing && r.singNow, '"Hazırlanıyor…" ve "Şimdi söyle"');
    assert.ok(r.limiter && r.half, 'sınırlayıcı ve yarı çift yön etkin');
    const done = await page.evaluate(() => window.__dbg.session.results.filter((x) => x.status === 'done').length);
    assert.equal(done, 3, 'bütün sorular doğrulandı');
    assert.deepEqual(consoleMsgs.filter((m) => /PAGEERROR/.test(m)), []);
    await context.close();
  }
  // A5: telefon görünümünde düşük seviyeli (−45 dBFS) ses: AudioWorklet ölçümü, otomatik eşik, mobil profil, tanılama kaydı
  {
    const { context, page, consoleMsgs } = await openPage('offline', { ...FAST, QUESTION_COUNTS: { single: 2, double: 1, triple: 1 } }, {
      theme: 'yeni', hash: 'sinav', mobileFix: true,
      device: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 },
    });
    await page.evaluate(() => { window.__singer.level = 0.0097; window.__rms = []; });   // testere dişi ≈ −45 dBFS RMS
    await page.click('#startBtn');
    await waitFor(page, () => window.__dbg.state === 'LISTENING', null, 15000);
    const early = await page.evaluate(() => ({ mode: window.__dbg.analysisMode, mobile: window.__dbg.prof.mobile, clarity: window.__dbg.prof.MIN_CLARITY, gate: window.__dbg.gateDb, half: window.__dbg.halfDuplex }));
    const poll = setInterval(() => page.evaluate(() => { const d = window.__dbg.diagLive; if (window.__dbg.state === 'LISTENING' && d.rms > 0) window.__rms.push(20 * Math.log10(d.rms)); }).catch(() => {}), 100);
    await waitFor(page, () => window.__dbg.state === 'SUMMARY', null, 60000);
    clearInterval(poll);
    const r = await page.evaluate(() => {
      const v = window.__rms.filter((x) => x > -70).sort((a, b) => a - b);
      return { ...{ done: window.__dbg.session.results.filter((x) => x.status === 'done').length, n: window.__dbg.session.results.length },
        rmsMedian: v.length ? Math.round(v[Math.floor(v.length / 2)]) : null, interval: Math.round(window.__dbg.diagWin.meanIntervalMs * 10) / 10,
        hopMs: Math.round(window.__dbg.CONFIG.PITCH.WORKLET_HOP / (window.__dbg.sampleRate || 48000) * 10000) / 10 };
    });
    log('mobil algılama:', JSON.stringify({ ...early, ...r }));
    assert.deepEqual([early.mode, early.mobile, early.clarity, early.half], ['worklet', true, 0.72, true], 'AudioWorklet ölçümü, mobil profil, yarı çift yön');
    assert.ok(early.gate <= -50, `otomatik eşik sessiz odada düşük (${early.gate} dBFS)`);
    assert.ok(r.rmsMedian <= -42 && r.rmsMedian >= -48, `şarkıcı ≈ −45 dBFS (${r.rmsMedian})`);
    assert.equal(r.done, r.n, '−45 dBFS ses bütün sorularda doğru algılandı');
    assert.ok(Math.abs(r.interval - r.hopMs) < 0.35 * r.hopMs, `sabit ölçüm adımı ≈ WORKLET_HOP / örnekleme hızı (${r.hopMs} ms; 48 kHz'de ≈ 21, 96 kHz'de ≈ 11)`);
    // Tanılama paneli ve kaydı (yalnız sayılar)
    await go(page, 'sinav');
    await page.evaluate(() => { document.getElementById('diagPanel').open = true; });
    await page.waitForTimeout(400);
    const diagText = await page.evaluate(() => document.getElementById('diagBody').textContent);
    // Sonuç ekranında mikrofon kapalı (istek-7 Aşama 2): ölçüm yolu sınav sırasında denetlendi (early.mode); panelde ses olay günlüğü
    assert.match(diagText, /Ses olay günlüğü/);
    assert.match(diagText, /mikrofon kapalı/);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => document.getElementById('diagDownload').click())]);
    const j = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
    log('tanılama kaydı:', JSON.stringify({ keys: Object.keys(j), samples: j.samples.length, mic: j.micSettings }));
    assert.ok(Array.isArray(j.audioLog) && j.audioLog.some((e) => e.kind === 'play') && j.audioLog.some((e) => e.kind === 'listen' && e.mic), 'ses olay günlüğü kayıtta');
    assert.ok(j.audioLog.every((e) => Object.keys(e).every((k) => ['t', 'kind', 'ctx', 'session', 'mic', 'ok', 'from', 'settings'].includes(k))), 'günlükte yalnız sayılar ve durumlar');
    assert.ok(j.samples.length > 0 && Object.keys(j.samples[0]).every((k) => ['t', 'rmsDb', 'clarity', 'pitchHz', 'validRatio10s', 'intervalMs'].includes(k)), 'yalnız sayılar');
    assert.deepEqual(consoleMsgs.filter((m) => /PAGEERROR/.test(m)), []);
    await context.close();
  }
}

// ═══ SENARYO P: istek-4 Bölüm B — ezgi tekrarı (yeni tema; sanal şarkıcı ezgiyi söyler) ═══
if (run('P')) {
  log('P) ezgi tekrarı (yeni tema)');
  const ezgiState = (page) => page.evaluate(() => {
    const e = window.__dbg.ezgi, g = (id) => document.getElementById(id);
    return { phase: e?.phase ?? null, total: e?.last?.score.total, pitch: e?.last?.score.pitch, rhythm: e?.last?.score.rhythm, missed: e?.last?.score.missed,
      fb: [...g('ezgiFeedback').children].map((li) => li.textContent), status: g('ezgiStatus').textContent, title: g('ezgiTitle').textContent };
  });
  // 1) Serbest çalışma, masaüstü: tek ezgi; küçük zaman kaymaları (±%15 vuruş) ve hafif perde sapmaları → yüksek puan
  {
    const { context, page, consoleMsgs } = await openPage('offline', { ...FAST, MELODY: { ENGINE: 'v1', PLAY_COUNT: 1, CHORD_S: 0.4, CHORD_GAP_S: 0.2, TEMPO_MIN: 110, TEMPO_MAX: 120, END_SILENCE_MS: 900 } },
      { theme: 'yeni', hash: 'ezgi', width: 1280, height: 900 });
    await page.evaluate(() => { window.__singer.melody.jitter = 0.15; window.__singer.melody.cents = 8; });
    const setupVisible = await page.evaluate(() => !document.getElementById('ezgiSetup').hidden && document.getElementById('sec-ezgi').hidden === false);
    assert.ok(setupVisible, '#ezgi bölümü ve kurulum görünür');
    await page.click('#ezgiSetup .cx-row:nth-child(1) .cx-chip:nth-child(3)');   // Orta (1. çocuk etiket)
    await page.click('#ezgiStart');
    await waitFor(page, () => window.__dbg.ezgi?.phase === 'listening', null, 20000);
    const listen = await ezgiState(page);
    assert.equal(listen.status, 'Dinliyor…', 'söylerken sade "Dinliyor…"');
    assert.ok(!/♯|♭|[A-G]\d/.test(listen.title), 'hedef notalar gizli');
    // "Algılıyorum" çubuğu (istek-7 Aşama 3): söylerken yeşil dolgu ilerler; çubukta yazı ya da işaret yok
    await page.waitForTimeout(1500);
    const bar = await page.evaluate(() => {
      const cv = document.getElementById('ezgiLive'), g = cv.getContext('2d'), d = g.getImageData(0, 0, cv.width, cv.height).data;
      let green = 0, soft = 0, filled = 0;
      for (let i = 0; i < d.length; i += 4) { if (!d[i + 3]) continue; filled++; if (d[i + 1] > d[i] + 30 && d[i + 1] > d[i + 2]) green++; else soft++; }
      const wrap = document.getElementById('ezgiMeterWrap');
      return { visible: !wrap.hidden && wrap.offsetHeight > 8, green, soft, cols: cv.width, text: wrap.textContent.trim(), children: wrap.children.length };
    });
    log('algılıyorum çubuğu:', JSON.stringify(bar));
    assert.ok(bar.visible && bar.green > 0, 'çubuk görünür, ses algılanan anlar yeşil');
    assert.deepEqual([bar.text, bar.children], ['', 1], 'çubukta yazı/işaret yok');
    await page.screenshot({ path: `${OUT}/p-0-ezgi-dinleme-cubugu.png` });
    await waitFor(page, () => window.__dbg.ezgi?.phase === 'result', null, 30000);
    const r1 = await ezgiState(page);
    log('ezgi (küçük kaymalar):', JSON.stringify(r1));
    assert.ok(r1.total >= 85 && r1.pitch >= 85 && r1.rhythm >= 80, `küçük kaymalar yüksek puan (${r1.total})`);
    assert.ok(r1.fb.length >= 1 && r1.fb.length <= 3);
    await page.screenshot({ path: `${OUT}/p-1-ezgi-sonuc.png` });
    // 2) Bir notayı atla → açıklama doğru notayı söyler
    await page.evaluate(() => { window.__singer.melody.skip = 2; window.__singer.melody.jitter = 0.05; });
    await page.click('#ezgiRetry');
    await waitFor(page, () => window.__dbg.ezgi?.phase === 'listening', null, 20000);
    await waitFor(page, () => window.__dbg.ezgi?.phase === 'result', null, 30000);
    const r2 = await ezgiState(page);
    log('ezgi (3. nota atlandı):', JSON.stringify(r2));
    assert.deepEqual(r2.missed, [2], 'atlanan nota bulundu');
    assert.equal(r2.fb[0], '3. notayı atladın.', 'atlanan nota doğru açıklandı');
    assert.deepEqual(consoleMsgs.filter((m) => /PAGEERROR/.test(m)), []);
    // Koyu modda sonuç ekranı
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.waitForTimeout(300);
    await page.evaluate(() => window.dispatchEvent(new Event('resize')));
    await page.screenshot({ path: `${OUT}/p-2-ezgi-koyu.png` });
    await context.close();
  }
  // 3) Standart sınavın sonunda "Ezgi tekrarı" bölümü → teşhis ekranında ezgi sonuçları, geçmiş kaydında ezgi
  {
    const { context, page, consoleMsgs } = await openPage('offline',
      { ...FAST, QUESTION_COUNTS: { single: 1, double: 0, triple: 0 }, MELODY: { ENGINE: 'v1', EXAM_COUNT: 2, EXAM_LEVEL: 'baslangic', PLAY_COUNT: 1, CHORD_S: 0.4, CHORD_GAP_S: 0.2, TEMPO_MIN: 110, TEMPO_MAX: 120, END_SILENCE_MS: 900 } },
      { theme: 'yeni', hash: 'sinav', width: 1280, height: 900, melody: true });
    await page.click('#startBtn');
    try { await waitFor(page, () => window.__dbg.ezgi?.ctx === 'exam', null, 30000); }
    catch (err) { log('ezgi bölümü başlamadı:', JSON.stringify(await page.evaluate(() => [window.__dbg.state, window.__dbg.session?.index, document.getElementById('statusLine').textContent, window.__dbg.session?.cfg?.MELODY?.EXAM_COUNT, window.__dbg.CONFIG.MELODY.EXAM_COUNT])), consoleMsgs.join(' | ')); throw err; }
    await waitFor(page, () => window.__dbg.ezgi?.phase === 'listening', null, 20000);
    const eHidden = await page.evaluate(() => document.getElementById('ezgiCard').innerText);
    log('sınavda ezgi sorusu (görünen yazı):', JSON.stringify(eHidden.replace(/\s+/g, ' ')));
    assert.ok(!/\b\d\/\d\b|nota|♩|ölçü/.test(eHidden), 'ölçü / nota sayısı / tempo gizli (istek-7 Aşama 4)');
    await page.click('#ezgiReplay');
    await waitFor(page, () => window.__dbg.ezgi?.phase === 'playing', null, 5000);
    await waitFor(page, () => window.__dbg.ezgi?.phase === 'listening', null, 20000);
    assert.equal(await page.evaluate(() => document.getElementById('ezgiReplay').hidden), true, '"Bir kez daha dinle" ikinci kez kullanılamaz');
    const inExam = await page.evaluate(() => ({ card: document.getElementById('ezgiCard').parentElement.id, ws: getComputedStyle(document.querySelector('#sec-exam > .ws-slot')).display, info: document.getElementById('examInfo').textContent }));
    assert.equal(inExam.card, 'sec-exam', 'ezgi kartı sınav bölümünde');
    assert.equal(inExam.ws, 'none', 'sınavın çalışma alanı gizli');
    await waitFor(page, () => window.__dbg.state === 'SUMMARY' && !window.__dbg.ezgi, null, 60000);
    const s = await page.evaluate(() => ({ sum: document.getElementById('sumMelody').textContent, hidden: document.getElementById('sumMelody').hidden,
      hist: JSON.parse(localStorage.getItem(window.__key('history.v1')) || '[]').at(-1)?.melody, card: document.getElementById('ezgiCard').parentElement.id }));
    log('sınav ezgi bölümü:', JSON.stringify(s));
    assert.equal(s.hidden, false);
    assert.match(s.sum, /Perde \d+ · Ritim \d+/);
    assert.match(s.sum, /\d\/4 · \d+ nota/, 'test bitince ölçü ve nota sayısı özette görünür');
    assert.ok(s.hist && s.hist.n === 2 && s.hist.total >= 70, 'geçmiş kaydında ezgi özeti');
    assert.equal(s.card, 'sec-ezgi', 'kart yerine döndü');
    await page.screenshot({ path: `${OUT}/p-3-sinav-ezgi.png`, fullPage: true });
    assert.deepEqual(consoleMsgs.filter((m) => /PAGEERROR/.test(m)), []);
    await context.close();
  }
  // 4) Telefon görünümü (yarı çift yönlü): ezgi
  {
    const { context, page, consoleMsgs } = await openPage('offline', { ...FAST, MELODY: { ENGINE: 'v1', PLAY_COUNT: 1, CHORD_S: 0.4, CHORD_GAP_S: 0.2, TEMPO_MIN: 110, TEMPO_MAX: 120, END_SILENCE_MS: 900 } }, {
      theme: 'yeni', hash: 'ezgi', mobileFix: true,
      device: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 },
    });
    await page.evaluate(() => { window.__singer.melody.jitter = 0.1; });
    await page.click('#ezgiStart');
    await waitFor(page, () => window.__dbg.ezgi?.phase === 'result', null, 40000);
    const r = await ezgiState(page);
    const m = await page.evaluate(() => ({ half: window.__dbg.halfDuplex, over: document.documentElement.scrollWidth - innerWidth }));
    log('ezgi (telefon):', JSON.stringify({ ...r, ...m }));
    assert.ok(r.total >= 80, `telefonda yüksek puan (${r.total})`);
    assert.deepEqual([m.half, m.over], [true, 0]);
    await page.screenshot({ path: `${OUT}/p-4-telefon.png` });
    assert.deepEqual(consoleMsgs.filter((m) => /PAGEERROR/.test(m)), []);
    await context.close();
  }
}

// ═══ SENARYO Q: Ezgi v2 (istek-5): değerlendirme, sonuç ekranı (porte + eğri), kendi sesini dinleme, telefon ═══
const V2FAST = { ENGINE: 'v2', REPERTOIRE_RATIO: 0, PLAY_COUNT: 1, CHORD_S: 0.4, CHORD_GAP_S: 0.2, TEMPO_MIN: 100, TEMPO_MAX: 110, END_SILENCE_MS: 900 };
const ezgiV2State = (page) => page.evaluate(() => {
  const e = window.__dbg.ezgi, g = (id) => document.getElementById(id);
  return { phase: e?.phase ?? null, engine: e?.last?.mel?.engine, total: e?.last?.score.total, pitch: e?.last?.score.pitch, rhythm: e?.last?.score.rhythm,
    missed: e?.last?.score.missed, shift: e?.last?.score.shift, tempoRatio: e?.last?.score.tempoRatio && +e.last.score.tempoRatio.toFixed(2),
    fb: [...g('ezgiFeedback').children].map((li) => li.textContent), view: !g('ezgiView').hidden, listen: !g('ezgiListen').hidden,
    rec: window.__dbg.ezgiRec?.(), staffH: g('ezgiStaff').clientHeight };
});
if (run('Q')) {
  log('Q) Ezgi v2');
  {
    const { context, page, consoleMsgs } = await openPage('offline', { ...FAST, MELODY: { ...V2FAST } }, { theme: 'yeni', hash: 'ezgi', width: 1280, height: 900, engine: 'v2' });
    // 1) Genel %20 hızlı, ±%15 kaymalar → yüksek puan, tempo bilgisi yok; kayıt düğmesi
    await page.evaluate(() => { Object.assign(window.__singer.melody, { jitter: 0.15, cents: 6, speed: 0.8 }); });
    await page.click('#ezgiSetup .cx-row:nth-child(1) .cx-chip:nth-child(3)');   // Orta
    await page.click('#ezgiStart');
    await waitFor(page, () => window.__dbg.ezgi?.phase === 'listening', null, 20000);
    assert.equal((await ezgiV2State(page)).rec.recording, true, 'dinlerken kayıt sürüyor');
    await waitFor(page, () => window.__dbg.ezgi?.phase === 'result', null, 30000);
    await waitFor(page, () => !document.getElementById('ezgiListen').hidden, null, 5000);
    const r1 = await ezgiV2State(page);
    log('v2 (%20 hızlı, kaymalar):', JSON.stringify(r1));
    assert.equal(r1.engine, 'v2');
    assert.ok(r1.total >= 80 && r1.pitch >= 85 && r1.rhythm >= 75, `hızlı ve kaymalı söyleyiş yüksek puan (${r1.total})`);
    assert.ok(r1.tempoRatio > 0.72 && r1.tempoRatio < 0.88, 'tempo oranı ~0,8');
    assert.ok(r1.view && r1.listen && r1.rec.has, 'görünüm seçici ve "Sesini dinle"');
    await page.screenshot({ path: `${OUT}/q-1-v2-sonuc.png` });
    await page.click('#ezgiListenSelf');
    await page.waitForTimeout(300);
    // 2) Aynı ezgiyi tekrar dene: kötü deneme (bir nota atlandı) → en iyi deneme sayılır, deneme sayısı görünür; önceki kayıt silinir
    await page.evaluate(() => Object.assign(window.__singer.melody, { skip: 2, speed: 1, jitter: 0.05 }));
    assert.equal(await page.textContent('#ezgiRetry'), '↻ Aynı ezgiyi tekrar dene');
    await page.click('#ezgiRetry');
    await waitFor(page, () => window.__dbg.ezgi?.phase === 'playing', null, 5000);
    assert.equal((await ezgiV2State(page)).rec.has, false, 'yeni denemede önceki kayıt silindi');
    await waitFor(page, () => window.__dbg.ezgi?.phase === 'result', null, 30000);
    const r2 = await ezgiV2State(page);
    const t2 = await page.evaluate(() => ({ tries: document.getElementById('ezgiTries').textContent, counted: window.__dbg.ezgi.results.map((r) => r.score.total) }));
    log('v2 tekrar (3. nota atlandı):', JSON.stringify({ total: r2.total, missed: r2.missed, fb: r2.fb, ...t2 }));
    assert.deepEqual(r2.missed, [2]);
    assert.equal(r2.fb[0], '3. notayı atladın.');
    assert.equal(t2.tries, `2. deneme · en iyin ${r1.total}`, 'deneme sayısı ve en iyi');
    assert.deepEqual(t2.counted, [r1.total], 'sayılan en iyi deneme');
    // 3) Yavaşlat %50: çalım yarı hızda; öğrenci de yavaş söyler → tempo uyarısı yok
    await page.click('#ezgiSpeed .cx-chip:nth-child(4)');                       // 1. çocuk etiket: %100 %75 %50
    await page.evaluate(() => Object.assign(window.__singer.melody, { skip: -1, speed: 2 }));
    await page.click('#ezgiRetry');
    await waitFor(page, () => window.__dbg.ezgi?.phase === 'playing', null, 5000);
    assert.equal(await page.evaluate(() => window.__dbg.ezgi.playedSpeed), 0.5);
    await waitFor(page, () => window.__dbg.ezgi?.phase === 'result', null, 40000);
    const r3 = await ezgiV2State(page);
    log('v2 %50 yavaş:', JSON.stringify({ total: r3.total, tempoRatio: r3.tempoRatio, fb: r3.fb }));
    assert.ok(r3.total >= 85 && !r3.fb.some((t) => /epey (yavaş|hızlı)/.test(t)), 'yavaşlatılmış çalıma göre');
    // 4) Bitti → geçmişe "Ezgi" kaydı (en iyi deneme, deneme sayısı)
    await page.click('#ezgiFinish');
    const hist = await page.evaluate(() => JSON.parse(localStorage.getItem(window.__key('history.v1')) || '[]').at(-1));
    log('ezgi geçmiş kaydı:', JSON.stringify({ mode: hist?.mode, score: hist?.score, melody: hist?.melody }));
    assert.equal(hist.mode, 'ezgi');
    assert.equal(hist.melody.tries, 3);
    assert.equal(hist.score, Math.max(r1.total, r3.total));
    assert.deepEqual(consoleMsgs.filter((m) => /PAGEERROR/.test(m)), []);
    await context.close();
  }
  /** Adres tohumu: ilk ezgisi koşulu sağlayan (?seed=; ezgi.js → nextSeed). Sayfa içinde aynı üreticiyle aranır */
  const findSeed = async (page, level, cond) => page.evaluate(async ({ level, cond }) => {
    const P = await import('/js/pure.js'), cfg = window.__dbg.CONFIG, test = new Function('m', `return (${cond})(m)`);
    for (let u = 1; u < 20000; u++) { const r = P.mulberry32(u); const m = P.generateEzgi({ level, modes: [...cfg.MELODY.MODES], seed: Math.floor(r() * 2 ** 32), cfg }); if (test(m)) return u; }
    return null;
  }, { level, cond });
  const levelChip = { baslangic: 2, orta: 3, ileri: 4 };
  /** v2 ezgiyi tek başına söyletir; sonuç durumunu döndürür */
  const singV2Once = async (opts, singer, level = 'orta', cond = null) => {
    let { context, page, consoleMsgs } = await openPage('offline', { ...FAST, MELODY: { ...V2FAST } }, { theme: 'yeni', hash: 'ezgi', engine: 'v2', ...opts });
    if (cond) {
      const seed = await findSeed(page, level, cond);
      assert.ok(seed, 'uygun tohum bulundu');
      await context.close();
      ({ context, page, consoleMsgs } = await openPage('offline', { ...FAST, MELODY: { ...V2FAST } }, { theme: 'yeni', hash: 'ezgi', engine: 'v2', seed, ...opts }));
    }
    await page.evaluate((s) => Object.assign(window.__singer.melody, s), singer);
    await page.click(`#ezgiSetup .cx-row:nth-child(1) .cx-chip:nth-child(${levelChip[level]})`);
    await page.click('#ezgiStart');
    await waitFor(page, () => window.__dbg.ezgi?.phase === 'result', null, 40000);
    return { context, page, consoleMsgs, r: await ezgiV2State(page), mel: await page.evaluate(() => { const m = window.__dbg.ezgi.last.mel; return { n: m.notes.length, rests: m.rests, notes: m.notes.map((x) => ({ start: x.start, dur: x.dur, measure: x.measure })) }; }) };
  };
  // 5) 3. notadan sonra yarım ses aşağı kayma → kayma cümlesi, aralıklar kısmi puan
  {
    const { context, page, consoleMsgs, r, mel } = await singV2Once({ width: 1280, height: 900 }, { jitter: 0.05, cents: 4, speed: 1, shiftAt: 3, shiftCents: -100 }, 'ileri',
      '(m) => m.notes.length >= 10');
    const expect = Math.round(((3 + 0.6 * (mel.n - 3)) / mel.n) * 100);
    log('v2 kayma (3. notadan sonra −100 sent):', JSON.stringify({ pitch: r.pitch, expect, shift: r.shift, fb: r.fb }));
    assert.deepEqual(r.shift, { at: 3, semis: -1 });
    assert.equal(r.fb[0], '3. notadan sonra ezgi yarım ses aşağıda devam etti; aralıklar doğruydu.');
    assert.ok(r.pitch >= expect - 6 && r.pitch <= expect + 4, `aralık kredisi (${r.pitch} ~ ${expect})`);
    assert.ok(r.rhythm >= 85, 'ritim etkilenmez');
    assert.deepEqual(consoleMsgs.filter((m) => /PAGEERROR/.test(m)), []);
    await context.close();
  }
  // 6) Sus yerine uzatma → hafif ritim kesintisi ve açıklama
  {
    const cond = '(m) => m.rests.some((z) => m.notes.some((x, i) => i < m.notes.length - 1 && Math.abs(x.start + x.dur - z.start) < 1e-6)) && !m.notes.some((x) => x.parts)';
    const ok = await singV2Once({ width: 1280, height: 900 }, { jitter: 0.04, cents: 4, speed: 1 }, 'ileri', cond);
    log('v2 suslu (doğru):', JSON.stringify({ total: ok.r.total, rhythm: ok.r.rhythm, fb: ok.r.fb }));
    assert.ok(ok.r.rhythm >= 90, 'sus doğru: yüksek ritim');
    await ok.context.close();
    // Sanal şarkıcının uzattığı nota yük altında "na" seviye çukuru sayılıp bölünebiliyor (test şarkıcısının zamanlaması):
    // kesinti görülmezse bir kez yeniden söyletilir (tam çalıştırmada iki kez görüldü; tek başına her zaman geçer)
    let fill = await singV2Once({ width: 1280, height: 900 }, { jitter: 0.04, cents: 4, speed: 1, fillRest: true }, 'ileri', cond);
    if (fill.r.rhythm >= ok.r.rhythm) {
      log('v2 sus yerine uzatma: kesinti görülmedi, yeniden söyletiliyor', JSON.stringify(fill.r.fb));
      await fill.context.close();
      fill = await singV2Once({ width: 1280, height: 900 }, { jitter: 0.04, cents: 4, speed: 1, fillRest: true }, 'ileri', cond);
    }
    const { context, page, consoleMsgs, r, mel } = fill;
    const ri = mel.notes.findIndex((x) => mel.rests.some((z) => Math.abs(x.start + x.dur - z.start) < 1e-6));
    log('v2 sus yerine uzatma:', JSON.stringify({ total: r.total, rhythm: r.rhythm, pitch: r.pitch, fb: r.fb }));
    assert.ok(r.pitch >= 90 && r.rhythm < ok.r.rhythm && r.rhythm >= 75, 'sus yerine uzatma: hafif kesinti');
    assert.ok(r.fb.includes(`${mel.notes[ri].measure + 1}. ölçüdeki susta sesi uzattın.`), r.fb.join(' | '));
    await page.screenshot({ path: `${OUT}/q-2-sus.png` });
    assert.deepEqual(consoleMsgs.filter((m) => /PAGEERROR/.test(m)), []);
    await context.close();
  }
  // 7) 5 ezgilik dizi: kayıt düğmesi görünür, sonraki ezgide kayıt silinir
  {
    const { context, page, consoleMsgs } = await openPage('offline', { ...FAST, MELODY: { ...V2FAST } }, { theme: 'yeni', hash: 'ezgi', engine: 'v2', width: 1280, height: 900 });
    await page.evaluate(() => Object.assign(window.__singer.melody, { jitter: 0.08, cents: 5 }));
    await page.click('#ezgiSetup .cx-row:nth-child(1) .cx-chip:nth-child(2)');   // Başlangıç
    await page.click('#ezgiSetup .cx-row:nth-child(3) .cx-chip:nth-child(3)');   // 5 ezgi
    await page.click('#ezgiStart');
    await waitFor(page, () => window.__dbg.ezgi?.phase === 'result', null, 30000);
    await waitFor(page, () => !document.getElementById('ezgiListen').hidden, null, 5000);
    assert.equal((await ezgiV2State(page)).rec.has, true);
    await page.click('#ezgiNext');
    const after = await ezgiV2State(page);
    assert.deepEqual([after.rec.has, after.listen], [false, false], 'sonraki ezgide kayıt silindi');
    await waitFor(page, () => window.__dbg.ezgi?.phase === 'result' && window.__dbg.ezgi.index === 2, null, 30000);
    // Bölümden çıkınca da silinir
    await waitFor(page, () => !document.getElementById('ezgiListen').hidden, null, 5000);
    await page.evaluate(() => { location.hash = 'ayarlar'; });
    await page.waitForTimeout(200);
    assert.equal((await page.evaluate(() => window.__dbg.ezgiRec())).has, false, 'bölümden çıkınca kayıt silindi');
    assert.deepEqual(consoleMsgs.filter((m) => /PAGEERROR/.test(m)), []);
    await context.close();
  }
  // 8) Telefon (yarı çift yönlü): v2 akışı, sonuç ekranı taşmaz
  {
    const { context, page, consoleMsgs, r } = await singV2Once({ mobileFix: true, device: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } }, { jitter: 0.1, cents: 6, speed: 0.9 });
    const m = await page.evaluate(() => ({ half: window.__dbg.halfDuplex, over: document.documentElement.scrollWidth - innerWidth, staffW: document.getElementById('ezgiStaff').clientWidth }));
    log('v2 telefon:', JSON.stringify({ total: r.total, view: r.view, ...m }));
    assert.ok(r.total >= 80 && r.view, `telefonda v2 (${r.total})`);
    assert.deepEqual([m.half, m.over], [true, 0]);
    await page.screenshot({ path: `${OUT}/q-3-telefon.png`, fullPage: true });
    assert.deepEqual(consoleMsgs.filter((m) => /PAGEERROR/.test(m)), []);
    await context.close();
  }
  // 9) Kullanıcı sitesi (ENGINE v1, yeni tema yayında): ezgi bugünkü gibi — v2 öğeleri yok
  {
    const { context, page, consoleMsgs } = await openPage('offline', null, { site: 'user', hash: 'ezgi', width: 1280, height: 900,
      published: { UI: { THEME: 'yeni' }, MELODY: { PLAY_COUNT: 1, CHORD_S: 0.4, CHORD_GAP_S: 0.2, TEMPO_MIN: 110, TEMPO_MAX: 120, END_SILENCE_MS: 900 } } });
    const setupRows = await page.evaluate(() => [...document.querySelectorAll('#ezgiSetup .cx-label')].map((x) => x.textContent));
    assert.deepEqual(setupRows, ['Seviye', 'Ton', 'Sayı'], 'kullanıcıda hız seçeneği yok');
    await page.click('#ezgiStart');
    await waitFor(page, () => window.__dbg.ezgi?.phase === 'result', null, 30000);
    const u = await page.evaluate(() => ({ engine: window.__dbg.ezgi.last.mel.engine ?? 'v1', view: !document.getElementById('ezgiView').hidden, listen: !document.getElementById('ezgiListen').hidden,
      speed: !document.getElementById('ezgiSpeed').hidden, retry: document.getElementById('ezgiRetry').textContent, cfg: window.__dbg.CONFIG.MELODY.ENGINE }));
    log('kullanıcı sitesi ezgi:', JSON.stringify(u));
    assert.deepEqual(u, { engine: 'v1', view: false, listen: false, speed: false, retry: '↻ Tekrar dene', cfg: 'v1' });
    assert.deepEqual(consoleMsgs.filter((m) => /PAGEERROR/.test(m)), []);
    await context.close();
  }
  // Ezgi laboratuvarı (geliştirici): üret, tohum, not al; repertuvar onayı → APPROVED_IDS → yayın ayarları; kullanıcı sitesinde yok
  {
    const { context, page, consoleMsgs } = await openPage('offline', { ...FAST }, { theme: 'yeni', hash: 'ezgi-lab', width: 1280, height: 900, engine: 'v2' });
    await waitFor(page, () => document.querySelectorAll('#labRep .lab-rep').length === 30, null, 5000);
    const g0 = await page.evaluate(() => document.querySelector('#labGen .lab-info').textContent);
    await page.fill('#labGen .lab-seed', '4242');
    await page.dispatchEvent('#labGen .lab-seed', 'change');
    const g1 = await page.evaluate(() => document.querySelector('#labGen .lab-info').textContent);
    assert.ok(/Tohum 4242/.test(g1) && g1 !== g0, 'tohumla üretim');
    await page.fill('#labGen .lab-note-in', 'deneme notu');
    await page.click('#labGen .lab-note-row .btn');
    assert.equal(await page.locator('#labGen .lab-notes li').count(), 1, 'not listesi');
    // Onayla → APPROVED_IDS
    const id = 'halk-frere-jacques';
    await page.click(`#labRep .lab-rep[data-id="${id}"] .btn.primary`);
    const ap = await page.evaluate(() => window.__dbg.CONFIG.MELODY.APPROVED_IDS);
    assert.deepEqual(ap, [id], 'onay listesine girdi');
    assert.match(await page.textContent('#labRep .lab-count'), /Onaylı: 1 \/ 30/);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#labRep > .btn')]);
    const pub = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
    assert.deepEqual(pub.MELODY.APPROVED_IDS, [id], 'yayın ayarlarında onay listesi');
    // Onaylı kayıt v2'de seçilir (oran 1)
    const pick = await page.evaluate(async () => { const P = await import('/js/pure.js'); const cfg = P.deepMerge(window.__dbg.CONFIG, { MELODY: { REPERTOIRE_RATIO: 1, ENGINE: 'v2' } }); return P.generateEzgi({ level: 'orta', seed: 5, modes: ['major'], cfg }).repertoire; });
    assert.equal(pick, id);
    await page.screenshot({ path: `${OUT}/q-lab.png` });
    assert.deepEqual(consoleMsgs.filter((m) => /PAGEERROR/.test(m)), []);
    await context.close();
  }
  {
    const { context, page } = await openPage('offline', { ...FAST }, { site: 'user', hash: 'ezgi-lab', width: 1280, height: 900 });
    const u = await page.evaluate(() => ({ hash: location.hash, shown: !document.getElementById('sec-lab').hidden, link: getComputedStyle(document.querySelector('a[data-sec="ezgi-lab"]')).display }));
    assert.deepEqual([u.shown, u.link], [false, 'none'], 'kullanıcı sitesinde laboratuvar yok');
    await context.close();
  }
}

// ═══ SENARYO R: Ritim tekrarı (istek-6): dokunarak; masaüstünde Boşluk, telefonda dokunma; sınavın ritim bölümü; kullanıcı sitesi ═══
const RFAST = { TEMPO_MIN: 100, TEMPO_MAX: 110, PLAY_COUNT: 1, EXAM_PLAY_COUNT: 1, END_SILENCE_MS: 900 };
/** Sanal vurucu: ritim "vur" aşamasına geçince vuruşları sayfa içinde zamanlar (klavye: Boşluk olayı · dokunma: pointerdown).
 *  jitter: vuruşun ±kesri (rastgele) · speed: tempo katsayısı (0,8 = %20 hızlı) · skip: atlanan vuruş · extraAt: fazladan vuruş (dörtlük) */
const TAPPER = `(() => {
  window.__tapper = { on: true, mode: 'key', jitter: 0, speed: 1, skip: null, extraAt: null, seed: 7, armed: false, fired: 0 };
  setInterval(() => {
    const T = window.__tapper, st = window.__dbg?.ritim?.();
    if (!st || st.phase !== 'tapping') { T.armed = false; return; }
    if (T.armed || !T.on) return;
    T.armed = true;
    let x = T.seed >>> 0; const rnd = () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 4294967296; };
    const rh = st.rh, msPerQ = 60000 / rh.tempo / rh.beat * T.speed, beatMs = msPerQ * rh.beat;
    const tap = () => {
      T.fired++;
      if (T.mode === 'pointer') document.getElementById('ritimPad').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' }));
      else window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true }));
    };
    const times = rh.notes.map((n, i) => (i === T.skip ? null : 400 + n.start * msPerQ + (i ? (rnd() * 2 - 1) * T.jitter * beatMs : 0))).filter((t) => t != null);
    if (T.extraAt != null) times.push(400 + T.extraAt * msPerQ);
    for (const t of times) setTimeout(tap, t);
  }, 20);
})();`;
const ritimState = (page) => page.evaluate(() => {
  const s = window.__dbg.ritim?.(), g = (id) => document.getElementById(id);
  return { phase: s?.phase ?? null, total: s?.last?.total, fb: [...g('ritimFeedback').children].map((li) => li.textContent), tries: g('ritimTries').hidden ? '' : g('ritimTries').textContent,
    staffH: g('ritimStaff').clientHeight, lineH: g('ritimTimeline').clientHeight, title: g('ritimTitle').textContent };
});
if (run('R')) {
  log('R) Ritim tekrarı');
  // 1) Masaüstü: menüde "Ritim"; ±%15 kayma, genel %20 hızlı → yüksek puan; Boşluk tuşu (gerçek klavye) vuruş sayılır
  {
    const { context, page, consoleMsgs } = await openPage('offline', { ...FAST, RHYTHM: { ...RFAST } }, { theme: 'yeni', hash: 'ritim', width: 1280, height: 900, rhythm: true });
    await page.addScriptTag({ content: TAPPER });
    const vis = await page.evaluate(() => ({ sec: !document.getElementById('sec-ritim').hidden, link: getComputedStyle(document.querySelector('#menuList a[data-sec="ritim"]')).display !== 'none',
      flag: document.documentElement.dataset.ritim !== undefined, hint: document.getElementById('ritimStatus').textContent }));
    log('ritim bölümü:', JSON.stringify(vis));
    assert.deepEqual([vis.sec, vis.link, vis.flag], [true, true, true]);
    assert.equal(vis.hint, 'Dinle, sonra aynı ritmi vur.');
    await page.click('#ritimSetup .cx-row:nth-child(1) .cx-chip:nth-child(3)');   // Orta (1. çocuk etiket)
    await page.click('#ritimSetup .cx-row:nth-child(2) .cx-chip:nth-child(5)');   // Ben durdurana kadar
    await page.evaluate(() => Object.assign(window.__tapper, { jitter: 0.15, speed: 0.8 }));
    await page.click('#ritimStart');
    await waitFor(page, () => window.__dbg.ritim()?.phase === 'playing', null, 10000);
    const pl = await page.evaluate(() => ({ pad: !document.getElementById('ritimPadWrap').hidden, mic: !!window.__dbg.micStream }));
    await waitFor(page, () => window.__dbg.ritim()?.phase === 'result', null, 30000);
    const r1 = await ritimState(page);
    const sc1 = await page.evaluate(() => { const l = window.__dbg.ritim().last; return { missed: window.__dbg.ritim().rh && l, ratio: null }; });
    const tr = await page.evaluate(() => +(window.__dbg.ritimScore?.()?.tempoRatio ?? 0).toFixed(2));
    log('ritim (±%15, %20 hızlı):', JSON.stringify({ ...r1, pl, tr }));
    assert.ok(pl.pad, 'çalarken Vur alanı görünür (soluk)');
    assert.ok(r1.total >= 80, `kaymalı ve hızlı vuruş yüksek puan (${r1.total})`);
    assert.ok(r1.staffH > 40 && r1.lineH > 40, 'ritim portesi ve zaman çizelgesi çizildi');
    assert.ok(tr > 0.7 && tr < 0.92, `tempo oranı ~0,8 (${tr})`);
    void sc1;
    await page.screenshot({ path: `${OUT}/r-1-sonuc.png` });
    // 2) Aynı ritmi tekrar dene: bir vuruş eksik → atlama cümlesi; en iyi deneme sayılır
    await page.evaluate(() => Object.assign(window.__tapper, { jitter: 0.05, speed: 1, skip: 2 }));
    await page.click('#ritimRetry');
    await waitFor(page, () => window.__dbg.ritim()?.phase === 'result' && window.__dbg.ritim().last.tries === 2, null, 30000);
    const r2 = await ritimState(page);
    log('ritim (bir vuruş eksik):', JSON.stringify(r2));
    assert.ok(r2.fb.includes('3. vuruşu atladın.'), r2.fb.join(' | '));
    assert.match(r2.tries, /^2\. deneme · en iyin \d+$/);
    assert.equal(+r2.tries.match(/\d+$/)[0], Math.max(r1.total, r2.total), 'en iyi deneme sayılır');
    // 3) Gerçek klavye: Boşluk tuşuna basmak vuruş sayılır (kısayol çalışmaz, sayfa kaymaz)
    await page.evaluate(() => { window.__tapper.on = false; });
    await page.click('#ritimNext');
    await waitFor(page, () => window.__dbg.ritim()?.phase === 'tapping', null, 20000);
    const nNotes = await page.evaluate(() => window.__dbg.ritim().notes);
    for (let k = 0; k < 2; k++) { await page.keyboard.press('Space'); await page.waitForTimeout(250); }
    await page.keyboard.press('Enter');
    const kb = await page.evaluate(() => ({ taps: window.__dbg.ritim().taps, paused: window.__dbg.paused, y: scrollY, count: document.getElementById('ritimCount')?.textContent }));
    log('gerçek klavye:', JSON.stringify(kb));
    assert.equal(kb.taps, 3, 'Boşluk ve Enter vuruş sayılır');
    assert.equal(kb.count, undefined, 'vuruş sayısı gösterilmez (istek-7 Aşama 4)');
    void nNotes;
    await page.click('#ritimDone');
    await waitFor(page, () => window.__dbg.ritim()?.phase === 'result', null, 5000);
    // 4) Durdur → geçmiş kaydı (her ritmin en iyisi)
    await page.click('#ritimStop');
    const h = await page.evaluate(() => JSON.parse(localStorage.getItem(window.__key('history.v1')) || '[]').at(-1));
    log('ritim geçmiş kaydı:', JSON.stringify({ mode: h?.mode, score: h?.score, rhythm: h?.rhythm }));
    assert.equal(h.mode, 'ritim');
    assert.equal(h.answered, 2);
    assert.equal(h.rhythm.tries, 3);
    const weak = await page.evaluate(() => JSON.parse(localStorage.getItem(window.__key('zayif.v1')) || '{}'));
    log('zorlanılan:', JSON.stringify(Object.keys(weak.items || {})));
    // Kendi sınavını hazırla: ritim satırları (sayı, seviye, çalım, tempo, tolerans) ve özet
    await page.evaluate(() => { location.hash = 'kendi-sinavim'; });
    await waitFor(page, () => !document.getElementById('sec-exam').hidden, null, 5000);
    const plus = page.locator('#cxRhythmCount + button');
    await plus.click(); await plus.click();
    await page.click('[data-text="cxRhythmTol"] ~ .chips-row [data-value="siki"]');
    const cx = await page.evaluate(() => ({ n: document.getElementById('cxRhythmCount').textContent, sum: document.querySelector('.cx-sum')?.textContent,
      rows: ['cxRhythmCount', 'cxRhythmLevel', 'cxRhythmPlays', 'cxRhythmTempo', 'cxRhythmTol'].every((k) => { const l = document.querySelector(`.cx-label[data-text="${k}"]`); return l && l.offsetParent !== null; }) }));
    log('kendi sınavı (ritim):', JSON.stringify(cx));
    assert.equal(cx.n, '2');
    assert.ok(cx.rows, 'ritim satırları görünür');
    assert.match(cx.sum, /\+ 2 ritim/);
    assert.deepEqual(consoleMsgs.filter((m) => /PAGEERROR/.test(m)), []);
    await context.close();
  }
  // 5) Telefon: dokunma (pointerdown), Vur alanı ekranın alt yarısı, taşma yok
  {
    const { context, page, consoleMsgs } = await openPage('offline', { ...FAST, RHYTHM: { ...RFAST } }, {
      theme: 'yeni', hash: 'ritim', mobileFix: true, rhythm: true,
      device: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 },
    });
    await page.addScriptTag({ content: TAPPER });
    await page.evaluate(() => Object.assign(window.__tapper, { mode: 'pointer', jitter: 0.1 }));
    await page.click('#ritimStart');
    await waitFor(page, () => window.__dbg.ritim()?.phase === 'tapping', null, 20000);
    const pad = await page.evaluate(() => { const r = document.getElementById('ritimPad').getBoundingClientRect(), bar = document.querySelector('#ritimCard .mainbar').getBoundingClientRect(); return { h: Math.round(r.height), vh: innerHeight, above: r.bottom <= bar.top + 1, fab: getComputedStyle(document.getElementById('historyFab')).display }; });
    await page.screenshot({ path: `${OUT}/r-2-telefon-vur.png` });
    await waitFor(page, () => window.__dbg.ritim()?.phase === 'result', null, 30000);
    const r = await ritimState(page);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    log('ritim (telefon):', JSON.stringify({ ...r, pad, over }));
    assert.ok(pad.h >= 0.4 * pad.vh, `Vur alanı büyük (${pad.h}/${pad.vh})`);
    assert.ok(pad.above, 'Vur alanı alttaki düğme çubuğunun üstünde, tamamı görünür');
    assert.equal(pad.fab, 'none', 'Önceki testlerim düğmesi vururken gizli');
    assert.ok(r.total >= 85, `dokunarak yüksek puan (${r.total})`);
    assert.equal(over, 0);
    await page.screenshot({ path: `${OUT}/r-3-telefon-sonuc.png` });
    assert.deepEqual(consoleMsgs.filter((m) => /PAGEERROR/.test(m)), []);
    await context.close();
  }
  // 6) Standart sınavın sonunda "Ritim tekrarı" → teşhis ekranında ritim sonuçları, geçmiş kaydında ritim
  {
    const { context, page, consoleMsgs } = await openPage('offline',
      { ...FAST, QUESTION_COUNTS: { single: 1, double: 0, triple: 0 }, RHYTHM: { ...RFAST, EXAM_COUNT: 2, EXAM_LEVEL: 'baslangic' } },
      { theme: 'yeni', hash: 'sinav', width: 1280, height: 900, rhythm: true });
    await page.addScriptTag({ content: TAPPER });
    const info = await page.textContent('#examInfo');
    assert.match(info, /sonunda 2 ritim/);
    await page.evaluate(() => { window.__tapper.on = false; });
    await page.click('#startBtn');
    await waitFor(page, () => window.__dbg.ritim()?.ctx === 'exam' && window.__dbg.ritim()?.phase === 'tapping', null, 30000);
    // Soru sırasında cevap niteliğinde bilgi yok (istek-7 Aşama 4): ölçü, vuruş sayısı, tempo, kalıp
    const hidden = await page.evaluate(() => document.getElementById('ritimCard').innerText);
    log('sınavda ritim sorusu (görünen yazı):', JSON.stringify(hidden.replace(/\s+/g, ' ')));
    assert.ok(!/\b\d\/\d\b|vuruş|♩|=\s*\d|0\.5|\d+ \/ \d+ vuruş/.test(hidden.replace(/Ritim \d+ \/ \d+/g, '')), 'ölçü / vuruş sayısı / tempo gizli');
    // "Bir kez daha dinle": bir kez kullanılır, sonra kapanır
    assert.equal(await page.textContent('#ritimReplay'), '↻ Bir kez daha dinle');
    await page.click('#ritimReplay');
    await waitFor(page, () => window.__dbg.ritim()?.phase === 'playing', null, 5000);
    await page.evaluate(() => { window.__tapper.on = true; });
    await waitFor(page, () => window.__dbg.ritim()?.phase === 'tapping', null, 20000);
    assert.equal(await page.evaluate(() => document.getElementById('ritimReplay').hidden), true, '"Bir kez daha dinle" ikinci kez kullanılamaz');
    const inExam = await page.evaluate(() => ({ card: document.getElementById('ritimCard').parentElement.id, ws: getComputedStyle(document.querySelector('#sec-exam > .ws-slot')).display, pause: document.getElementById('examPauseBtn').disabled }));
    assert.equal(inExam.card, 'sec-exam', 'ritim kartı sınav bölümünde');
    assert.equal(inExam.ws, 'none');
    await waitFor(page, () => window.__dbg.state === 'SUMMARY' && !window.__dbg.ritim(), null, 60000);
    const s = await page.evaluate(() => ({ sum: document.getElementById('sumRhythm').textContent, hidden: document.getElementById('sumRhythm').hidden,
      hist: JSON.parse(localStorage.getItem(window.__key('history.v1')) || '[]').at(-1)?.rhythm, card: document.getElementById('ritimCard').parentElement.id }));
    log('sınav ritim bölümü:', JSON.stringify(s));
    assert.equal(s.hidden, false);
    assert.match(s.sum, /Puan \d+/);
    assert.match(s.sum, /\d\/4 · \d+ vuruş/, 'test bitince ölçü ve vuruş sayısı özette görünür');
    assert.ok(s.hist && s.hist.n === 2 && s.hist.total >= 85, 'geçmiş kaydında ritim özeti');
    assert.equal(s.card, 'ritimMain', 'kart yerine döndü');
    await page.screenshot({ path: `${OUT}/r-4-sinav-ritim.png`, fullPage: true });
    assert.deepEqual(consoleMsgs.filter((m) => /PAGEERROR/.test(m)), []);
    await context.close();
  }
  // 7) Kullanıcı sitesi (yeni tema yayında, RHYTHM.ENABLED yok): "Ritim" görünmez, #ritim ana sayfaya döner
  {
    const { context, page, consoleMsgs } = await openPage('offline', null, { site: 'user', hash: 'ritim', width: 1280, height: 900, published: { UI: { THEME: 'yeni' } } });
    const u = await page.evaluate(() => ({ hash: location.hash, sec: !document.getElementById('sec-ritim').hidden, flag: document.documentElement.dataset.ritim !== undefined,
      links: [...document.querySelectorAll('a[href="#ritim"]')].filter((a) => a.offsetParent !== null).length, enabled: window.__dbg.CONFIG.RHYTHM.ENABLED }));
    log('kullanıcı sitesi (ritim kapalı):', JSON.stringify(u));
    assert.deepEqual([u.sec, u.flag, u.links, u.enabled], [false, false, 0, false]);
    assert.deepEqual(consoleMsgs.filter((m) => /PAGEERROR/.test(m)), []);
    await context.close();
  }
}

// ═══ SENARYO W: merkezi durdurma (istek-7 Aşama 1): akor, ezgi ve ritim çalarken "Testi Bitir" → 300 ms içinde sessizlik ═══
/** "Testi Bitir"den sonra: 300 ms içinde çıkış düzeyi ~0, sonraki 1,5 sn'de yeni ses başlamıyor */
async function expectSilenceAfter(page, endSel, label) {
  const before = await page.evaluate(() => window.__dbg.audio());
  assert.ok(before.started > 0, `${label}: ses çalıyordu`);
  await page.click(endSel);
  await page.waitForTimeout(300);
  const a = await page.evaluate(() => window.__dbg.audio());
  await page.waitForTimeout(1500);
  const b = await page.evaluate(() => window.__dbg.audio());
  log(`${label}:`, JSON.stringify({ before: before.started, level300: +a.level.toFixed(5), started300: a.started, started1800: b.started, level1800: +b.level.toFixed(5) }));
  assert.ok(a.level < 0.002, `${label}: 300 ms içinde ses çıkışı sıfır (${a.level})`);
  assert.equal(b.started, a.started, `${label}: yeni nota başlamıyor`);
  assert.ok(b.level < 0.002, `${label}: sessiz kalıyor`);
}
if (run('W')) {
  log('W) merkezi durdurma');
  // 1) Akor çalarken (üç ses, ayrı ayrı + birlikte)
  {
    const { context, page, consoleMsgs } = await openPage('offline', { ...FAST, QUESTION_COUNTS: { single: 0, double: 0, triple: 2 }, EXAM: { ...FAST.EXAM, PLAYBACK: 'both' } }, { theme: 'yeni', hash: 'sinav', width: 1280, height: 900 });
    await page.click('#startBtn');
    await waitFor(page, () => window.__dbg.state === 'PLAYING' && window.__dbg.audio().started > 0, null, 15000);
    await page.waitForTimeout(250);
    await expectSilenceAfter(page, '#endBtn', 'akor çalarken Testi Bitir');
    assert.equal(await page.evaluate(() => window.__dbg.state), 'SUMMARY');
    assert.deepEqual(consoleMsgs.filter((m) => /PAGEERROR/.test(m)), []);
    await context.close();
  }
  // 2) Sınavın ezgi bölümünde ezgi çalarken; 3) sayfa gizlenince ezgi durur ("Durduruldu", dönünce Devam)
  {
    const { context, page, consoleMsgs } = await openPage('offline',
      { ...FAST, QUESTION_COUNTS: { single: 1, double: 0, triple: 0 }, MELODY: { ENGINE: 'v1', EXAM_COUNT: 2, PLAY_COUNT: 2, CHORD_S: 0.4, CHORD_GAP_S: 0.2, TEMPO_MIN: 70, TEMPO_MAX: 75 } },
      { theme: 'yeni', hash: 'sinav', width: 1280, height: 900, melody: true });
    await page.click('#startBtn');
    await waitFor(page, () => window.__dbg.ezgi?.phase === 'playing', null, 30000);
    await page.waitForTimeout(900);
    // Sayfa gizlenir → ezgi durur
    await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
    await page.waitForTimeout(300);
    const h = await page.evaluate(() => ({ phase: window.__dbg.ezgi?.phase, a: window.__dbg.audio(), resume: !document.getElementById('ezgiResume').hidden }));
    await page.waitForTimeout(1200);
    const h2 = await page.evaluate(() => window.__dbg.audio());
    log('sayfa gizlenince ezgi:', JSON.stringify({ phase: h.phase, level: +h.a.level.toFixed(5), started: h.a.started, later: h2.started, resume: h.resume }));
    assert.equal(h.phase, 'halted');
    assert.ok(h.a.level < 0.002 && h2.started === h.a.started, 'gizlenince ses durdu, yeni nota yok');
    await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); });
    assert.ok(h.resume, '"▶ Devam" görünür');
    await page.click('#ezgiResume');
    await waitFor(page, () => window.__dbg.ezgi?.phase === 'playing', null, 5000);
    await page.waitForTimeout(700);
    await expectSilenceAfter(page, '#ezgiEnd', 'ezgi çalarken Testi Bitir');
    assert.equal(await page.evaluate(() => window.__dbg.state), 'SUMMARY');
    assert.deepEqual(consoleMsgs.filter((m) => /PAGEERROR/.test(m)), []);
    await context.close();
  }
  // 4) Sınavın ritim bölümünde ritim (sayım + ritim) çalarken
  {
    const { context, page, consoleMsgs } = await openPage('offline',
      { ...FAST, QUESTION_COUNTS: { single: 1, double: 0, triple: 0 }, RHYTHM: { EXAM_COUNT: 1, EXAM_PLAY_COUNT: 2, TEMPO_MIN: 70, TEMPO_MAX: 72 } },
      { theme: 'yeni', hash: 'sinav', width: 1280, height: 900, rhythm: true });
    await page.click('#startBtn');
    await waitFor(page, () => window.__dbg.ritim()?.phase === 'playing', null, 30000);
    await page.waitForTimeout(1200);
    await expectSilenceAfter(page, '#ritimEnd', 'ritim çalarken Testi Bitir');
    assert.deepEqual(consoleMsgs.filter((m) => /PAGEERROR/.test(m)), []);
    await context.close();
  }
}

// ═══ SENARYO X: mobil ses (istek-7 Aşama 2): telefonda art arda 10 soru; her çalımda bağlam 'running', mikrofon kapalı, oturum 'playback'; her dinlemede mikrofon açık ═══
if (run('X')) {
  log('X) mobil ses: art arda 10 soru');
  const { context, page, consoleMsgs } = await openPage('offline', { ...FAST, QUESTION_COUNTS: { single: 4, double: 3, triple: 3 } }, {
    theme: 'yeni', hash: 'sinav', mobileFix: true,
    device: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 },
  });
  // Safari 16.4+'teki navigator.audioSession'ın taklidi (Chromium'da yok): oturum türünü gözlemek için
  await page.evaluate(() => {
    if (!navigator.audioSession) Object.defineProperty(navigator, 'audioSession', { configurable: true, value: { type: 'auto' } });
  });
  await page.click('#startBtn');
  await waitFor(page, () => window.__dbg.state === 'SUMMARY', null, 120000);
  const r = await page.evaluate(() => {
    const L = window.__dbg.audioLog();
    const plays = L.filter((e) => e.kind === 'play'), listens = L.filter((e) => e.kind === 'listen');
    return { plays: plays.length, listens: listens.length, playsBad: plays.filter((e) => e.ctx !== 'running' || e.mic || e.session !== 'playback' || !e.ok),
      listensBad: listens.filter((e) => !e.mic || e.session !== 'play-and-record'), done: window.__dbg.session.results.filter((x) => x.status === 'done').length,
      micAfter: !!window.__dbg.micStream, sessionAfter: navigator.audioSession.type, kinds: [...new Set(L.map((e) => e.kind))] };
  });
  log('mobil ses günlüğü:', JSON.stringify(r));
  assert.ok(r.plays >= 10, `en az 10 çalım (${r.plays})`);
  assert.ok(r.listens >= 10, `en az 10 dinleme (${r.listens})`);
  assert.deepEqual(r.playsBad, [], 'her çalımda bağlam running, mikrofon kapalı, oturum playback');
  assert.deepEqual(r.listensBad, [], 'her dinlemede mikrofon açık (play-and-record)');
  assert.equal(r.done, 10, 'bütün sorular doğrulandı');
  assert.deepEqual([r.micAfter, r.sessionAfter], [false, 'playback'], 'sonuç ekranında mikrofon kapalı');
  // Beklenmedik askıya alınma: bağlam askıya alınır → sonraki çalım önce sürdürür
  await page.evaluate(async () => { const P = await import('/js/audio.js'); await P.audioCtx.suspend(); });
  const st = await page.evaluate(async () => { const M = await import('/js/mic.js'); const ok = await M.preparePlayback(); const A = await import('/js/audio.js'); return { ok, ctx: A.audioCtx.state }; });
  log('askıdan sürdürme:', JSON.stringify(st));
  assert.deepEqual(st, { ok: true, ctx: 'running' });
  assert.deepEqual(consoleMsgs.filter((m) => /PAGEERROR/.test(m)), []);
  await context.close();
}

// ═══ SENARYO V: istek-6 ritim tekrarı ekran görüntüleri → docs/tasarim/sonuc-4/ (yalnız ONLY=V ile; yazı tipleri ağdan) ═══
// Ritim ekranı (kurulum, vurma) ve sonuç ekranı: açık / koyu × masaüstü / telefon.
if (process.env.ONLY && ONLY.includes('V')) {
  log('V) istek-6 ekran görüntüleri → docs/tasarim/sonuc-4/');
  const DOC = path.join(ROOT, 'docs', 'tasarim', 'sonuc-4');
  fs.mkdirSync(DOC, { recursive: true });
  const cfg = { ...FAST, RHYTHM: { ...RFAST, ENABLED: true }, MELODY: { EXAM_COUNT: 0 }, AUDIO: { ...FAST.AUDIO, MOBILE_FIX: false } };
  const sizes = [
    ['masaustu', { viewport: { width: 1440, height: 900 } }],
    ['telefon', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }],
  ];
  const hide = (page) => page.evaluate(() => { document.getElementById('notice').hidden = true; document.getElementById('alert').hidden = true; });
  for (const [mode, scheme] of [['acik', 'light'], ['koyu', 'dark']]) {
    for (const [size, dev] of sizes) {
      const context = await browser.newContext({ ...dev, colorScheme: scheme, permissions: ['microphone'] });
      await context.addInitScript(SINGER);
      await context.addInitScript(`(() => { try { if (!sessionStorage.getItem('__init')) { sessionStorage.setItem('__init', '1'); localStorage.clear();
        localStorage.setItem('solfejlab.dev.config.v1', ${JSON.stringify(JSON.stringify(cfg))}); } } catch (e) {} })();`);
      await context.route(/cdn.jsdelivr.net|unpkg.com|esm.sh|tonejs.github.io/, (r) => r.abort());
      await context.route(/\/ayarlar\.json(\?|$)/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
      const page = await context.newPage();
      await page.goto(`${BASE}?debug&seed=31#ritim`);
      await page.waitForFunction(() => document.documentElement.dataset.theme === 'yeni');
      await page.evaluate(() => document.fonts.ready);
      await page.addScriptTag({ content: TAPPER });
      await page.click('#ritimSetup .cx-row:nth-child(1) .cx-chip:nth-child(4)', { force: true });   // İleri
      await hide(page);
      await page.waitForTimeout(300);
      await page.screenshot({ path: path.join(DOC, `${size}-${mode}-kurulum.png`) });
      // Vurma ekranı: vurucu kapalıyken (görüntü için), sonra yeniden çal ve vur
      await page.evaluate(() => { window.__tapper.on = false; });
      await page.click('#ritimStart', { force: true });
      await page.waitForFunction(() => window.__dbg.ritim()?.phase === 'tapping', null, { timeout: 40000 });
      await hide(page);
      await page.waitForTimeout(300);
      await page.screenshot({ path: path.join(DOC, `${size}-${mode}-vur.png`) });
      log('  ', `${size}-${mode}-vur`);
      // Sonuç: bir vuruş eksik, hafif kaymalı, noktalı ritim eşit (açıklamalar görünsün)
      await page.evaluate(() => Object.assign(window.__tapper, { on: true, jitter: 0.18, speed: 0.9, skip: 4, seed: 11, armed: false }));
      await page.click('#ritimDone', { force: true });
      await page.waitForFunction(() => window.__dbg.ritim()?.phase === 'result', null, { timeout: 10000 });
      await page.click('#ritimRetry', { force: true });
      await page.waitForFunction(() => window.__dbg.ritim()?.phase === 'result' && window.__dbg.ritim().last.tries === 2, null, { timeout: 40000 });
      await hide(page);
      await page.waitForTimeout(400);
      if (!dev.hasTouch) await page.mouse.move(dev.viewport.width / 2, dev.viewport.height - 4);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: path.join(DOC, `${size}-${mode}-sonuc.png`) });
      log('  ', `${size}-${mode}-sonuc`);
      if (size === 'telefon') {
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        await page.waitForTimeout(300);
        await page.screenshot({ path: path.join(DOC, `${size}-${mode}-sonuc-2.png`) });
      }
      await context.close();
    }
  }
}

// ═══ SENARYO 5: istek-7 ekran görüntüleri → docs/tasarim/sonuc-5/ (yalnız ONLY=5 ile; yazı tipleri ağdan) ═══
// Masaüstü 1440 / 1920, tablet, telefon × açık / koyu: Alıştırma (Tek ses · Akor · Serbest çalışma), ezgi dinleme çubuğu, ritim sorusu,
// geliştirici Ezgi / Ritim ayar sekmeleri (varsa), seçili sekmenin hover durumu (masaüstü; kontrast ≥ 4,5:1 denetlenir).
if (process.env.ONLY && ONLY.includes('5')) {
  log('5) istek-7 ekran görüntüleri → docs/tasarim/sonuc-5/');
  const DOC = path.join(ROOT, 'docs', 'tasarim', 'sonuc-5');
  fs.mkdirSync(DOC, { recursive: true });
  const cfg = { ...FAST, MELODY: { ...V2FAST, EXAM_COUNT: 0, END_SILENCE_MS: 5000 }, RHYTHM: { ...RFAST }, AUDIO: { ...FAST.AUDIO, MOBILE_FIX: false } };
  const sizes = [
    ['masaustu-1440', { viewport: { width: 1440, height: 900 } }],
    ['masaustu-1920', { viewport: { width: 1920, height: 1080 } }],
    ['tablet', { viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }],
    ['telefon', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }],
  ];
  const lum = (c) => { const [r, g, b] = c.match(/\d+(\.\d+)?/g).slice(0, 3).map((v) => { v = +v / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  for (const [mode, scheme] of [['acik', 'light'], ['koyu', 'dark']]) {
    for (const [size, dev] of sizes) {
      const context = await browser.newContext({ ...dev, colorScheme: scheme, permissions: ['microphone'] });
      await context.addInitScript(SINGER);
      await context.addInitScript(`(() => { try { if (!sessionStorage.getItem('__init')) { sessionStorage.setItem('__init', '1'); localStorage.clear();
        localStorage.setItem('solfejlab.dev.config.v1', ${JSON.stringify(JSON.stringify(cfg))}); } } catch (e) {} })();`);
      await context.route(/cdn.jsdelivr.net|unpkg.com|esm.sh|tonejs.github.io/, (r) => r.abort());
      await context.route(/\/ayarlar\.json(\?|$)/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
      const page = await context.newPage();
      const shot = async (name, full = false) => {
        await page.evaluate(() => { document.getElementById('notice').hidden = true; document.getElementById('alert').hidden = true; window.scrollTo(0, 0); });
        await page.waitForTimeout(250);
        await page.screenshot({ path: path.join(DOC, `${size}-${mode}-${name}.png`), fullPage: full && !dev.hasTouch });
      };
      const go = async (hash) => { await page.evaluate((h) => { location.hash = h; }, hash); await page.waitForTimeout(350); };
      await page.goto(`${BASE}?debug&seed=31#tek-ses`);
      await page.waitForFunction(() => document.documentElement.dataset.theme === 'yeni');
      await page.evaluate(() => document.fonts.ready);
      await page.addScriptTag({ content: TAPPER });
      if (!dev.hasTouch) await page.mouse.move(dev.viewport.width / 2, dev.viewport.height - 4);
      await shot('alistirma-tek-ses');
      await go('akor'); await shot('alistirma-akor');
      await go('serbest-calisma'); await shot('alistirma-serbest');
      // Seçili sekmenin hover durumu (fare olan ekranlarda): kontrast ≥ 4,5:1
      if (!dev.hasTouch && dev.viewport.width >= 1100) {
        await page.hover('#menuList a[aria-current="page"]');
        await page.waitForTimeout(250);
        const c = await page.evaluate(() => { const s = getComputedStyle(document.querySelector('#menuList a[aria-current="page"]')); return { fg: s.color, bg: s.backgroundColor }; });
        const ratio = contrast(c.fg, c.bg);
        log('  ', `${size}-${mode} seçili sekme hover:`, JSON.stringify({ ...c, ratio: +ratio.toFixed(2) }));
        assert.ok(ratio >= 4.5, `seçili sekme hover kontrastı ${ratio.toFixed(2)}`);
        await page.screenshot({ path: path.join(DOC, `${size}-${mode}-secili-hover.png`), clip: { x: 0, y: 0, width: dev.viewport.width, height: 140 } });
        await page.mouse.move(dev.viewport.width / 2, dev.viewport.height - 4);
      }
      // Ezgi: dinleme çubuğu
      await go('ezgi');
      await page.evaluate(() => Object.assign(window.__singer.melody, { jitter: 0.08, cents: 8 }));
      await page.click('#ezgiStart', { force: true });
      await page.waitForFunction(() => window.__dbg.ezgi?.phase === 'listening', null, { timeout: 40000 });
      await page.waitForTimeout(1800);
      await shot('ezgi-dinleme');
      await page.click('#ezgiStop', { force: true });
      // Ritim sorusu (vururken)
      await go('ritim');
      await page.evaluate(() => { window.__tapper.on = false; });
      await page.click('#ritimStart', { force: true });
      await page.waitForFunction(() => window.__dbg.ritim()?.phase === 'tapping', null, { timeout: 40000 });
      await page.evaluate(() => { document.getElementById('notice').hidden = true; });
      await page.screenshot({ path: path.join(DOC, `${size}-${mode}-ritim-soru.png`) });
      await page.click('#ritimStop', { force: true });
      // Geliştirici ayarları: Ezgi ve Ritim sekmeleri (istek-7 Aşama 8)
      if (!dev.hasTouch || size === 'tablet') {
        await go('ayarlar');
        for (const tab of ['ezgi', 'ritim']) {
          const b = await page.$(`#settingsPanel .set-tabs [data-tab="${tab}"]`);
          if (!b) continue;
          await b.click();
          await shot(`ayarlar-${tab}`, true);
        }
      }
      log('  ', `${size}-${mode}`);
      await context.close();
    }
  }
}

// ═══ SENARYO U: istek-5 Ezgi v2 ekran görüntüleri → docs/tasarim/sonuc-3/ (yalnız ONLY=U ile; yazı tipleri ağdan) ═══
// Sonuç ekranı (porte + eğri): açık / koyu × masaüstü / telefon; ayrıca Ezgi laboratuvarı.
if (process.env.ONLY && ONLY.includes('U')) {
  log('U) istek-5 ekran görüntüleri → docs/tasarim/sonuc-3/');
  const DOC = path.join(ROOT, 'docs', 'tasarim', 'sonuc-3');
  fs.mkdirSync(DOC, { recursive: true });
  const cfg = { ...FAST, MELODY: { ...V2FAST, EXAM_COUNT: 0 }, AUDIO: { ...FAST.AUDIO, MOBILE_FIX: false } };
  const sizes = [
    ['masaustu', { viewport: { width: 1440, height: 900 } }],
    ['telefon', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }],
  ];
  for (const [mode, scheme] of [['acik', 'light'], ['koyu', 'dark']]) {
    for (const [size, dev] of sizes) {
      const context = await browser.newContext({ ...dev, colorScheme: scheme, permissions: ['microphone'] });
      await context.addInitScript(SINGER);
      await context.addInitScript(`(() => { try { if (!sessionStorage.getItem('__init')) { sessionStorage.setItem('__init', '1'); localStorage.clear();
        localStorage.setItem('solfejlab.dev.config.v1', ${JSON.stringify(JSON.stringify(cfg))}); } } catch (e) {} })();`);
      await context.route(/cdn.jsdelivr.net|unpkg.com|esm.sh|tonejs.github.io/, (r) => r.abort());
      await context.route(/\/ayarlar\.json(\?|$)/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
      const page = await context.newPage();
      await page.goto(`${BASE}?debug&seed=4242#ezgi`);
      await page.waitForFunction(() => document.documentElement.dataset.theme === 'yeni');
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(() => Object.assign(window.__singer.melody, { jitter: 0.05, cents: 12, speed: 0.9, shiftAt: 6, shiftCents: -35 }));
      await page.click('#ezgiSetup .cx-row:nth-child(1) .cx-chip:nth-child(4)', { force: true });   // İleri
      await page.click('#ezgiStart', { force: true });
      await page.waitForFunction(() => window.__dbg.ezgi?.phase === 'result', null, { timeout: 40000 });
      await page.waitForFunction(() => !document.getElementById('ezgiListen').hidden, null, { timeout: 5000 }).catch(() => {});
      await page.evaluate(() => { document.getElementById('notice').hidden = true; document.getElementById('alert').hidden = true; });
      await page.waitForTimeout(400);
      if (!dev.hasTouch) await page.mouse.move(dev.viewport.width / 2, dev.viewport.height - 4);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: path.join(DOC, `${size}-${mode}-sonuc.png`) });
      log('  ', `${size}-${mode}-sonuc`);
      if (size === 'telefon') {                                   // telefonda ekranın devamı (sabit alt çubuk tam sayfa görüntüsünü bozar)
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        await page.waitForTimeout(300);
        await page.screenshot({ path: path.join(DOC, `${size}-${mode}-sonuc-2.png`) });
      }
      if (size === 'masaustu') {
        await page.goto(`${BASE}?debug&seed=4242#ezgi-lab`);
        await page.waitForTimeout(800);
        await page.screenshot({ path: path.join(DOC, `laboratuvar-${mode}.png`), fullPage: true });
        log('  ', `laboratuvar-${mode}`);
      }
      await context.close();
    }
  }
}

// ═══ SENARYO S: yeni temanın sonuç ekran görüntüleri → docs/tasarim/sonuc/ (yalnız ONLY=S ile; yazı tipleri ağdan yüklenir) ═══
if (process.env.ONLY && ONLY.includes('S')) {
  log('S) yeni tema ekran görüntüleri → docs/tasarim/sonuc/');
  const DOC = path.join(ROOT, 'docs', 'tasarim', 'sonuc');
  fs.mkdirSync(DOC, { recursive: true });
  const day = (d) => new Date(d).getTime();
  const H = (at, score, mode = 'exam', answered = 15) => ({ v: 1, id: at + '-1', at, durationMs: 300000, seed: 1, name: null, mode, score, complete: true, answered, total: answered,
    tendency: 'sharp', biasCents: 4.2, hardest: 'triple', byType: {}, byInversion: {}, settings: { tol: 20, sustainMs: 250, counts: { single: 5, double: 5, triple: 5 }, algo: 'YIN', a4: 440 } });
  const hist = [H(day('2026-12-03T18:00'), 92), H(day('2026-12-05T10:00'), 100, 'drill', 7), H(day('2026-12-06T09:30'), 78)];
  const weak = { v: 1, items: { 'aralik:d5': { streak: 0, misses: 2, at: 2 }, 'akor:diminished:1': { streak: 1, misses: 1, at: 1 } } };
  const shots = [
    ['masaustu-ana-ekran', { viewport: { width: 1440, height: 900 } }, 'ana-sayfa', null],
    ['masaustu-sinav', { viewport: { width: 1440, height: 900 } }, 'sinav', 'exam'],
    ['masaustu-onceki-testlerim', { viewport: { width: 1440, height: 900 } }, 'ana-sayfa', 'history'],
    ['tablet-dikey-ana-ekran', { viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }, 'ana-sayfa', null],
    ['tablet-dikey-sinav', { viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }, 'sinav', 'exam'],
    ['telefon-ana-ekran', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }, 'ana-sayfa', null],
    ['telefon-sinav-yan-panel-kapali', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }, 'sinav', 'exam'],
    ['telefon-sinav-yan-panel-acik', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }, 'sinav', 'drawer'],
    ['telefon-onceki-testlerim', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }, 'ana-sayfa', 'history'],
  ];
  for (const [name, dev, hash, act] of shots) {
    const context = await browser.newContext({ ...dev, permissions: ['microphone'] });
    await context.addInitScript(SINGER);
    await context.addInitScript(`(() => { try { if (!sessionStorage.getItem('__init')) { sessionStorage.setItem('__init', '1'); localStorage.clear();
      localStorage.setItem('solfejlab.dev.history.v1', ${JSON.stringify(JSON.stringify(hist))});
      localStorage.setItem('solfejlab.dev.zayif.v1', ${JSON.stringify(JSON.stringify(weak))});
      localStorage.setItem('solfejlab.dev.config.v1', ${JSON.stringify(JSON.stringify(FAST))}); } } catch (e) {} })();`);
    await context.route(/cdn.jsdelivr.net|unpkg.com|esm.sh|tonejs.github.io/, (r) => r.abort());   // piyano yok; yazı tipleri serbest
    const page = await context.newPage();
    await page.goto(`${BASE}?seed=4242#${hash}`);
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'yeni');
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(600);
    if (act === 'exam' || act === 'drawer') {
      await page.click('#startBtn', { force: true });
      await page.waitForFunction(() => document.getElementById('stateLabel').dataset.s === 'LISTENING', null, { timeout: 15000 });
      await page.waitForTimeout(900);
    }
    if (act === 'drawer') { await page.click('#optsBtn'); await page.waitForTimeout(400); }
    if (act === 'history') { await page.click('#historyFab'); await page.waitForTimeout(200); }
    await page.evaluate(() => { document.getElementById('notice').hidden = true; document.getElementById('alert').hidden = true; });   // geçici uyarılar görüntüde olmasın
    if (!dev.hasTouch) await page.mouse.move(dev.viewport.width / 2, dev.viewport.height - 4);   // fare ipucu görüntüde olmasın
    await page.screenshot({ path: path.join(DOC, `${name}.png`) });
    log('  ', name, await page.evaluate(() => document.fonts.check('800 20px "Bricolage Grotesque"') ? 'yazı tipi: Bricolage Grotesque + DM Sans' : 'yazı tipi: sistem (ağ yok)'));
    await context.close();
  }
}

// ═══ SENARYO T: istek-4 sonuç ekran görüntüleri → docs/tasarim/sonuc-2/ (yalnız ONLY=T ile; yazı tipleri ağdan) ═══
// Geliştirici sitesi, açık ve koyu mod; masaüstü, tablet, telefon; tek ses, sınav (dinlerken), ezgi (dinlerken ve sonuç).
if (process.env.ONLY && ONLY.includes('T')) {
  log('T) istek-4 ekran görüntüleri → docs/tasarim/sonuc-2/');
  const DOC = path.join(ROOT, 'docs', 'tasarim', 'sonuc-2');
  fs.mkdirSync(DOC, { recursive: true });
  const cfg = { ...FAST, MELODY: { PLAY_COUNT: 1, CHORD_S: 0.5, CHORD_GAP_S: 0.3, TEMPO_MIN: 100, TEMPO_MAX: 110, END_SILENCE_MS: 900 } };
  const sizes = [
    ['masaustu', { viewport: { width: 1440, height: 900 } }],
    ['tablet', { viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }],
    ['telefon', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }],
  ];
  for (const [mode, scheme] of [['acik', 'light'], ['koyu', 'dark']]) {
    for (const [size, dev] of sizes) {
      const context = await browser.newContext({ ...dev, colorScheme: scheme, permissions: ['microphone'] });
      await context.addInitScript(SINGER);
      await context.addInitScript(`(() => { try { if (!sessionStorage.getItem('__init')) { sessionStorage.setItem('__init', '1'); localStorage.clear();
        localStorage.setItem('solfejlab.dev.config.v1', ${JSON.stringify(JSON.stringify(cfg))}); } } catch (e) {} })();`);
      await context.route(/cdn.jsdelivr.net|unpkg.com|esm.sh|tonejs.github.io/, (r) => r.abort());
      const page = await context.newPage();
      const shot = async (name) => {
        await page.evaluate(() => { document.getElementById('notice').hidden = true; document.getElementById('alert').hidden = true; });
        if (!dev.hasTouch) await page.mouse.move(dev.viewport.width / 2, dev.viewport.height - 4);
        await page.screenshot({ path: path.join(DOC, `${size}-${mode}-${name}.png`) });
        log('  ', `${size}-${mode}-${name}`);
      };
      await page.goto(`${BASE}?debug&seed=4242#ana-sayfa`);
      await page.waitForFunction(() => document.documentElement.dataset.theme === 'yeni');
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(600);
      assert.equal(await page.evaluate(() => document.documentElement.dataset.color), mode);
      await shot('tek-ses');
      await page.goto(`${BASE}?debug&seed=4242#sinav`);
      await page.waitForTimeout(500);
      await page.click('#startBtn', { force: true });
      await page.waitForFunction(() => document.getElementById('stateLabel').dataset.s === 'LISTENING', null, { timeout: 15000 });
      await page.waitForTimeout(900);
      await shot('sinav');
      await page.click('#endBtn', { force: true }); await page.waitForTimeout(150); await page.click('#endBtn', { force: true }).catch(() => {});
      await page.goto(`${BASE}?debug&seed=4242#ezgi`);
      await page.waitForTimeout(500);
      await shot('ezgi-kurulum');
      await page.evaluate(() => { window.__singer.melody.jitter = 0.12; window.__singer.melody.cents = 14; });
      await page.click('#ezgiStart');
      await page.waitForFunction(() => window.__dbg.ezgi?.phase === 'listening', null, { timeout: 20000 });
      await page.waitForTimeout(700);
      await shot('ezgi-dinliyor');
      await page.waitForFunction(() => window.__dbg.ezgi?.phase === 'result', null, { timeout: 30000 });
      await page.waitForTimeout(300);
      await shot('ezgi-sonuc');
      await context.close();
    }
  }
}

// ═══ SENARYO Z: kullanıcı sitesi (tema 'klasik') değişmedi mi? Görünen her öğenin "parmak izi" ═══
// Her bölümde görünen öğelerin yeri, boyutu, renkleri, yazı tipi ve kendi yazısı toplanır; özeti (SHA-256) kayıtlı izle
// karşılaştırılır (tests/klasik-izi.json, işletim sistemine göre: yazı tipleri sistemden gelir, ölçüler değişir).
// Bu sistemde kayıt yoksa oluşturulur. Bilerek değiştirildiyse: KLASIK_IZI=yaz npm run e2e (ayrıntı: tests/.screenshots/klasik-izi/).
if (run('Z')) {
  log('Z) kullanıcı sitesi (klasik) parmak izi');
  const { createHash } = await import('node:crypto');
  const IZ = path.join(HERE, 'klasik-izi.json'), DET = path.join(OUT, 'klasik-izi');
  fs.mkdirSync(DET, { recursive: true });
  const all = fs.existsSync(IZ) ? JSON.parse(fs.readFileSync(IZ, 'utf8')) : {};
  const key = process.platform, write = process.env.KLASIK_IZI === 'yaz' || !all[key];
  const base = all[key] || {}, now = {};
  const fingerprint = () => [...document.querySelectorAll('body *')].filter((e) => {
    if (e.closest('svg') && e.tagName.toLowerCase() !== 'svg') return false;
    const cs = getComputedStyle(e);
    return e.getClientRects().length && cs.visibility !== 'hidden' && cs.display !== 'contents';
  }).map((e) => {
    const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
    const own = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).filter(Boolean).join(' ').slice(0, 80);
    const val = e.matches('input, select, textarea') ? `=${e.type === 'checkbox' ? e.checked : e.value}` : '';
    return [e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).join('.') : ''),
      [r.x, r.y + scrollY, r.width, r.height].map((v) => Math.round(v)).join(','),
      cs.color, cs.backgroundColor, cs.backgroundImage.slice(0, 60), cs.fontFamily, cs.fontSize, cs.fontWeight,
      cs.borderTopWidth + ' ' + cs.borderTopColor, cs.borderRadius, cs.boxShadow.slice(0, 60), cs.opacity, own + val].join(' | ');
  });
  for (const [vp, size] of [['masaustu', { width: 1280, height: 900 }], ['telefon', { width: 390, height: 844 }]]) {
    const { context, page } = await openPage('offline', null, { site: 'user', hash: 'ana-sayfa', ...size });
    await page.waitForFunction(() => window.__dbg.piano.state === 'failed', null, { timeout: 20000 });
    await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; caret-color: transparent !important; }' });   // ölçüm geçişin ortasına denk gelmesin
    const steps = [
      ['ana-sayfa', async () => go(page, 'ana-sayfa')],
      ['sinav', async () => go(page, 'sinav')],
      ['kendi-sinavim', async () => { await go(page, 'kendi-sinavim'); await page.waitForTimeout(100); }],
      ['serbest', async () => go(page, 'serbest')],
      ['serbest-alistirma', async () => page.click('#practiceTabs [data-ptab="drill"]')],
      ['gecmis', async () => go(page, 'gecmis')],
      ['ayarlar-ses', async () => go(page, 'ayarlar')],
      ['ayarlar-gorunum', async () => page.click('#settingsPanel [data-tab="view"].tab')],
      ['ayarlar-kisayol', async () => page.click('#settingsPanel [data-tab="keys"].tab')],
      ['yardim', async () => go(page, 'yardim')],
      ['menu', async () => page.click('#menuBtn')],
    ];
    for (const [name, act] of steps) {
      await act();
      await page.waitForTimeout(150);
      const fp = await page.evaluate(fingerprint);
      const id = `${vp}:${name}`;
      const text = fp.join('\n') + '\n';
      now[id] = createHash('sha256').update(text).digest('hex').slice(0, 16);
      fs.writeFileSync(path.join(DET, `${write ? 'kayit' : 'simdi'}-${vp}-${name}.txt`), text);
      if (!write) assert.equal(now[id], base[id], `klasik tema değişti: ${id} (karşılaştır: tests/.screenshots/klasik-izi/kayit-… ve simdi-${vp}-${name}.txt)`);
    }
    await context.close();
  }
  if (write) {
    all[key] = now;
    fs.writeFileSync(IZ, JSON.stringify(all, null, 2) + '\n');
    log(`klasik izi kaydedildi (${key}, ${Object.keys(now).length} görünüm) → tests/klasik-izi.json`);
  } else log(`klasik tema aynı: ${Object.keys(now).length} görünümün hepsi kayıtlı izle eşleşti (${key})`);
}

// ═══ SENARYO N: iki site (kullanıcı / geliştirici) ve yayın ayarları (ayarlar.json) ═══
if (run('N')) {
  log('N) iki site ve yayın ayarları');
  const PUB = { TOLERANCE_CENTS: 17, SUSTAIN_TIME_MS: 300 };
  // 1) Kullanıcı sitesi: ayarlar.json uygulanır; kişisel ayarlardan yalnız izinliler (görünüm) kalır
  {
    const { context, page, consoleMsgs } = await openPage('offline', { TOLERANCE_CENTS: 5, UI: { COACH_FONT_PX: 24 } }, { site: 'user', hash: 'ayarlar', published: PUB });
    const u = await page.evaluate(() => ({
      api: typeof window.solfejLab, mode: document.documentElement.dataset.appMode,
      tabs: [...document.querySelectorAll('#settingsPanel .set-tabs [data-tab]')].map((b) => b.dataset.tab).join(),
      selected: document.querySelector('#settingsPanel .set-tabs [aria-selected="true"]')?.dataset.tab,
      banner: !document.getElementById('devBanner').hidden, publish: !document.getElementById('publishBox').hidden,
      chip: !document.getElementById('cfgChip').hidden, adv: !document.querySelector('.set-adv').hidden,
      names: !!document.getElementById('editNamesToggle'), stdFields: !!document.querySelector('[data-path="TOLERANCE_CENTS"]'),
      tol: window.__dbg.CONFIG.TOLERANCE_CENTS, sus: window.__dbg.CONFIG.SUSTAIN_TIME_MS, font: window.__dbg.CONFIG.UI.COACH_FONT_PX,
      sub: document.getElementById('subLine').textContent,
    }));
    log('kullanıcı sitesi:', JSON.stringify(u));
    assert.equal(u.api, 'undefined', 'kullanıcı sitesinde window.solfejLab olmamalı');
    assert.equal(u.mode, 'kullanici');
    assert.equal(u.tabs, 'audio,view,keys', 'kullanıcıda yalnız Ses ve algılama · Görünüm · Kısayollar');
    assert.equal(u.selected, 'audio');
    assert.deepEqual([u.banner, u.publish, u.chip, u.adv, u.names, u.stdFields], [false, false, false, false, false, false], 'geliştirici öğeleri görünmemeli');
    assert.equal(u.tol, 17, 'ayarlar.json → tolerans 17 (kişisel tolerans 5 yok sayılır)');
    assert.equal(u.sus, 300);
    assert.equal(u.font, 24, 'izinli kişisel ayar (yönlendirme yazı boyutu) uygulanır');
    assert.match(u.sub, /±17 sent/);
    await page.click('#settingsPanel [data-tab="keys"].tab');
    assert.equal(await page.locator('#scCopy').count(), 0, '"Kısayolları kopyala" kullanıcıda yok');
    assert.equal(await page.locator('#shortcutsPanel .sc-row').count() > 0, true, 'kısayol listesi kullanıcıda var');
    // Görünüm sekmesinde kaydet → yalnız kişisel ayar saklanır, ayarlar.json değeri yerinde kalır
    await page.click('#settingsPanel [data-tab="view"].tab');
    await page.fill('[data-path="UI.COACH_FONT_PX"]', '26');
    await page.click('#applySettings');
    const saved = await page.evaluate(() => ({ stored: JSON.parse(localStorage.getItem('solfejlab.config.v1')), dev: localStorage.getItem('solfejlab.dev.config.v1'), tol: window.__dbg.CONFIG.TOLERANCE_CENTS }));
    assert.deepEqual(saved.stored, { UI: { COACH_FONT_PX: 26 } });
    assert.equal(saved.dev, null, 'kullanıcı sitesi geliştirici anahtarlarına yazmaz');
    assert.equal(saved.tol, 17);
    await page.screenshot({ path: `${OUT}/n-1-user-settings.png` });
    const bad = consoleMsgs.filter((m) => !/ERR_FAILED|Failed to load resource|yüklenemedi|piyano|Tone\.js|AudioContext was not allowed|net::/.test(m));
    assert.deepEqual(bad, [], 'kullanıcı sitesinde beklenmeyen konsol uyarısı');
    await context.close();
  }
  // 2) Bozuk ayarlar.json: sessizce varsayılanlar + konsolda uyarı
  {
    const { context, page, consoleMsgs } = await openPage('offline', null, { site: 'user', hash: 'ana-sayfa', published: '{ bozuk json' });
    assert.equal(await page.evaluate(() => window.__dbg.CONFIG.TOLERANCE_CENTS), 20);
    assert.ok(consoleMsgs.some((m) => /ayarlar\.json/.test(m)), 'bozuk ayarlar.json konsola uyarı yazmalı');
    await context.close();
    const r2 = await openPage('offline', null, { site: 'user', hash: 'ana-sayfa', published: { TOLERANCE_CENTS: 999 } });
    assert.equal(await r2.page.evaluate(() => window.__dbg.CONFIG.TOLERANCE_CENTS), 20, 'geçersiz değer → hiçbiri uygulanmaz');
    assert.ok(r2.consoleMsgs.some((m) => /ayarlar\.json.*TOLERANCE_CENTS/.test(m)));
    await r2.context.close();
  }
  // 3) Geliştirici sitesi: şerit, bütün sekmeler, yayın ayarlarını indir / yükle, ayrı hafıza
  {
    const { context, page } = await openPage('offline', null, { hash: 'ayarlar', published: PUB });
    const d = await page.evaluate(() => ({
      banner: !document.getElementById('devBanner').hidden, text: document.getElementById('devBanner').textContent,
      publish: !document.getElementById('publishBox').hidden,
      tabs: [...document.querySelectorAll('#settingsPanel .set-tabs [data-tab]')].map((b) => b.dataset.tab).join(),
      tol: window.solfejLab.CONFIG.TOLERANCE_CENTS, published: window.solfejLab.published,
      robots: document.querySelector('meta[name="robots"]')?.content,
    }));
    log('geliştirici sitesi:', JSON.stringify(d));
    assert.deepEqual([d.banner, d.text, d.publish], [true, 'GELİŞTİRİCİ MODU', true]);
    assert.equal(d.tabs, 'std,audio,view,ezgi,ritim,names,keys,adv');
    // istek-7 Aşama 8: Ezgi ve Ritim sekmeleri (gruplu, açıklamalı); değişiklik kaydedilir, sekmenin "Varsayılana dön"ü yalnız o bölümü sıfırlar
    await page.click('#settingsPanel .set-tabs [data-tab="ezgi"]');
    const ez = await page.evaluate(() => {
      const vis = [...document.querySelectorAll('#settingsForm fieldset[data-tab="ezgi"]')].filter((x) => !x.hidden);
      return { groups: vis.map((x) => x.querySelector('legend').textContent), helps: document.querySelectorAll('fieldset[data-tab="ezgi"] .field-help').length,
        fields: document.querySelectorAll('fieldset[data-tab="ezgi"] [data-path]').length, reset: !!document.getElementById('reset-ezgi')?.offsetParent };
    });
    log('ezgi ayar sekmesi:', JSON.stringify(ez));
    assert.deepEqual(ez.groups, ['Genel', 'Seviye: Başlangıç', 'Seviye: Orta', 'Seviye: İleri', 'Sınav', 'Puanlama', 'Dinleme ve bölütleme', 'Geri bildirim']);
    assert.ok(ez.fields >= 50 && ez.helps === ez.fields && ez.reset, 'her alan açıklamalı, sekmede Varsayılana dön');
    const nb = page.locator('[data-path="MELODY.V2.LEVELS.baslangic.NOTES"] input');
    await nb.nth(0).fill('6'); await nb.nth(1).fill('7');
    await page.selectOption('[data-path="MELODY.V2.LEVELS.orta.MAX_LEAP"]', '3');
    await page.click('#settingsPanel .set-tabs [data-tab="ritim"]');
    await page.fill('[data-path="RHYTHM.TEMPO_MAX"]', '84');
    await page.click('#applySettings');
    const afterEz = await page.evaluate(() => ({ notes: window.solfejLab.CONFIG.MELODY.V2.LEVELS.baslangic.NOTES, leap: window.solfejLab.CONFIG.MELODY.V2.LEVELS.orta.MAX_LEAP, tmax: window.solfejLab.CONFIG.RHYTHM.TEMPO_MAX }));
    assert.deepEqual(afterEz, { notes: [6, 7], leap: 3, tmax: 84 });
    await page.click('#reset-ritim');
    const afterEz2 = await page.evaluate(() => ({ notes: window.solfejLab.CONFIG.MELODY.V2.LEVELS.baslangic.NOTES, tmax: window.solfejLab.CONFIG.RHYTHM.TEMPO_MAX }));
    assert.deepEqual(afterEz2, { notes: [6, 7], tmax: 90 }, 'Ritim sekmesinin Varsayılana dön\'ü yalnız ritim ayarlarını sıfırlar');
    await page.click('#settingsPanel .set-tabs [data-tab="ezgi"]');
    await page.click('#reset-ezgi');
    assert.deepEqual(await page.evaluate(() => window.solfejLab.CONFIG.MELODY.V2.LEVELS.baslangic.NOTES), [6, 8], 'Ezgi sekmesi varsayılana döndü');
    await page.click('#settingsPanel .set-tabs [data-tab="std"]');
    assert.equal(d.tol, 17, 'geliştirici sitesi de ayarlar.json ile açılır');
    assert.deepEqual(d.published, PUB);
    assert.equal(d.robots, 'noindex');
    // Geliştirici bir ayarı değiştirir → indirilen ayarlar.json = DEFAULT_CONFIG'ten farklı olanların hepsi
    await page.fill('[data-path="SUSTAIN_TIME_MS"]', '400');
    await page.click('#applySettings');
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('solfejlab.dev.config.v1')).SUSTAIN_TIME_MS), 400);
    assert.equal(await page.evaluate(() => localStorage.getItem('solfejlab.config.v1')), null, 'geliştirici kullanıcı anahtarına yazmaz');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#publishDownload')]);
    assert.equal(dl.suggestedFilename(), 'ayarlar.json');
    const file = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
    log('indirilen ayarlar.json:', JSON.stringify(file));
    // Ezgi / Ritim sekmeleri varsayılana döndürüldü → geliştirici sitesinin temeli (Ezgi v2, ritim açık) DEFAULT_CONFIG'ten farklı olduğu için dosyada
    assert.deepEqual(file, { TOLERANCE_CENTS: 17, SUSTAIN_TIME_MS: 400, MELODY: { ENGINE: 'v2' }, RHYTHM: { ENABLED: true } });
    await page.screenshot({ path: `${OUT}/n-2-dev-settings.png` });
    // "Yayındaki ayarları yükle": yerel değişiklik varken iki basış ister; sonra ayarlar.json'a döner
    await page.click('#publishLoad');
    assert.equal(await page.evaluate(() => window.solfejLab.CONFIG.SUSTAIN_TIME_MS), 400, 'ilk basış yalnız onay ister');
    await page.click('#publishLoad');
    await waitFor(page, () => window.solfejLab.CONFIG.SUSTAIN_TIME_MS === 300, null, 5000);
    const after = await page.evaluate(() => ({ form: document.querySelector('[data-path="SUSTAIN_TIME_MS"]').value, stored: localStorage.getItem('solfejlab.dev.config.v1'), msg: document.getElementById('settingsMsg').textContent }));
    assert.deepEqual([after.form, after.stored], ['300', null]);
    assert.match(after.msg, /Yayındaki ayarlar yüklendi/);
    await context.close();
  }
}

await browser.close();
server.close();
log('TÜM UÇTAN UCA TESTLER GEÇTİ');
