// Solfej Lab — js/config.js
// Merkezi yapılandırma: CONFIG (ayarlar, arayüz metinleri TEXTS, hazır standartlar PRESETS) ve DEFAULT_CONFIG.
// Geliştiricinin en sık değiştireceği dosya. Arayüzdeki "Ayarlar ve standartlar" paneli bunun üzerine yazar (localStorage).

import { deepClone, deepFreeze } from './pure.js';

// ── İki site: kullanıcı (kök index.html) ve geliştirici (gelistirici/index.html) ──
// Aynı js/ ve css/ dosyalarını kullanırlar. gelistirici/index.html modüller yüklenmeden önce
// window.SOLFEJ_APP_MODE = 'gelistirici' yazar; başka her durumda (kullanıcı sitesi, Node'daki testler) 'kullanici'.
export const APP_MODE = globalThis.SOLFEJ_APP_MODE === 'gelistirici' ? 'gelistirici' : 'kullanici';
export const IS_DEV = APP_MODE === 'gelistirici';
// İki site aynı adreste olduğu için tarayıcı hafızasını (localStorage) paylaşır: geliştirici sitesi
// "solfejlab." ile başlayan her anahtarı "solfejlab.dev." önekiyle kullanır (test geçmişi ve tercihler karışmaz).
export const STORAGE_PREFIX = IS_DEV ? 'solfejlab.dev.' : 'solfejlab.';
export const storageKey = (key) => (IS_DEV ? key.replace(/^solfejlab./, STORAGE_PREFIX) : key);
// Yayın ayarları: sitenin kökündeki ayarlar.json (DEFAULT_CONFIG'ten farklı olan ayarlar; başta {}).
// Açılışta sıra: DEFAULT_CONFIG → ayarlar.json → kişisel ayarlar (kullanıcı sitesinde yalnız izin verilenler).
export const PUBLISHED_CONFIG_FILE = 'ayarlar.json';

// ───────────────────────────────────────────────────────────────────────
// 0) MERKEZİ YAPILANDIRMA — tüm ayarlar burada
// ───────────────────────────────────────────────────────────────────────
export const CONFIG = {
  // ══ 1. SINAV STANDARDI ══════════════════════════════════════════════
  TOLERANCE_CENTS: 20,            // Hedeften sapma payı: −20 … +20 sent içi "doğru" (yeşil)
  WARNING_CENTS: 35,              // Göstergede sarı ("sınırda") bandın sınırı; ötesi kırmızı
  SUSTAIN_TIME_MS: 250,           // "na" hecesiyle yeşil bantta KESİNTİSİZ tutma süresi (0,25 sn)
  SUSTAIN_DROPOUT_GRACE_MS: 60,   // Yalnızca ALGILAMA kopmalarına (tek kare sessizlik / düşük netlik) tolerans.
                                  // Bant dışına çıkmaya tolerans yoktur. 0 = tamamen katı.
  QUESTION_COUNTS: { single: 5, double: 5, triple: 5 },   // Sınav yapısı: tek, iki, üç ses
  QUESTION_ORDER: 'grouped',      // 'grouped' → tek → iki → üç ses (sınavdaki sıra) · 'shuffled' → karışık
  REGISTER: { minMidi: 48, maxMidi: 72 },                  // C3 – C5: tüm sesler bu aralıktan seçilir
  A4_HZ: 440,                     // Diyapazon (orkestra çalışması için 442)
  OCTAVE_MODE: 'free',            // Oktav toleransı açıkken:
                                  //   'free'     → her ses kendi en yakın oktavına katlanır (algılama oktav hatalarına en dayanıklı)
                                  //   'anchored' → ilk ses hangi oktavda söylendiyse sorunun geri kalanı da o oktavda (daha katı)
                                  //   'off'      → mutlak oktav (yazıldığı gibi)
                                  //   Not: oktav aralığı sorularında (aynı perde sınıfı iki kez) 'free' otomatik olarak 'anchored' olur.

  CHORD_RULES: {                  // Üç ses soruları: kök durumunda 5'li akorlar
    SET_SIZE: 5,                  // kurallar her 5 soruluk sete ayrı uygulanır
    MAX_ALTERED_PER_SET: 1,       // sette EN FAZLA 1 artmış (aug) / eksilmiş (dim) akor
    ALTERED_CHANCE: 0.5,          // bir sette artmış/eksilmiş akor bulunma olasılığı (0 = hiç, 1 = her sette)
    ALTERED_TYPES: ['augmented', 'diminished'],
    MAIN_WEIGHTS: { major: 1, minor: 1 },                  // geri kalanlar: majör / minör (ağırlıklı seçim)
    MIN_EACH_MAIN: 1,             // her sette en az 1 majör ve 1 minör (yer varsa)
    INVERSIONS: { root: 2, first: 1, second: 1 },   // akor durumlarının ağırlığı: temel durum · 1. çevrim (6) · 2. çevrim (6/4)
    AUGMENTED_INVERSIONS: false,  // artmış akor çevrimleri (simetrik olduğu için kulakta temel durumdan ayırt edilemez) → kapalı: yalnız temel durum
  },
  INTERVAL_RULES: {               // İki ses soruları: aralıklar (alttaki ses kök)
    POOL: ['m2', 'M2', 'm3', 'M3', 'P4', 'A4', 'P5', 'm6', 'M6', 'm7', 'M7', 'P8'],   // 'd5' de eklenebilir
    WEIGHTS: {},                  // ör. { A4: 0.5 } → triton yarı sıklıkta; boş = hepsi eşit
  },
  SPELLING: {
    ALLOW_DOUBLE_ACCIDENTALS: false,   // çift diyez / çift bemol gerektiren köklerden kaçın
    SINGLE_NOTE_ACCIDENTALS: 'mixed',  // tek seste siyah tuş yazımı: 'mixed' | 'sharp' | 'flat'
  },
  NO_REPEAT: true,                // aynı oturumda aynı soru (aynı tip + aynı durum + aynı kök) tekrar etmez
  SING_ORDER: 'bass',             // söyleme sırası: 'bass' → en alttaki sesten yukarı (çevrimde basta 3'lü / 5'li) · 'root' → kökten başla

  // ══ 2. SINAV AKIŞI ══════════════════════════════════════════════════
  EXAM: {
    REVEAL_NOTE_NAMES: 'after',   // 'after' → ses doğrulanınca adı açılır · 'end' → soru bitince · 'always' · 'never'
    LIVE_FEEDBACK: true,          // ibre, perde grafiği ve sustain dolumu (false = sınav provası: körlemesine)
    NEXT_QUESTION_DELAY_MS: 1400, // soru bitince sıradakine geçmeden önce
    QUESTION_TIME_LIMIT_S: 0,     // soru başına dinleme süresi sınırı (sn); 0 = sınırsız
    ALLOW_REPLAY: true,
    ALLOW_SKIP: true,
    PLAYBACK: 'harmonic',         // sınavda çalım biçimi: 'harmonic' → birlikte · 'melodic' → ayrı ayrı (kökten yukarı) · 'both' → önce ayrı, sonra birlikte
  },

  // ══ 2b. SERBEST ÇALIŞMA · ALIŞTIRMA DİZİSİ ══════════════════════════
  // Yeni tema yazı tipleri (Google Fonts; Türkçe karakterli latin-ext dahil). Yüklenemezse sistem yazı tipine düşülür.
  FONTS_YENI: 'https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,700;12..96,800&family=DM+Sans:opsz,wght@9..40,400;9..40,500;9..40,700&display=swap',

  PRACTICE: {
    SHOW_RESULTS: true,           // alıştırma bitince / "Durdur"da soru listesi (durum, sonuç, süre) gösterilsin
    SAVE_HISTORY: true,           // alıştırmalar "Önceki testlerim"e "Alıştırma" etiketiyle kaydedilsin
    DRILL_CHUNK: 10,              // "Ben durdurana kadar" dizisinde bir seferde üretilen soru sayısı
  },

  // ══ 2b'. ZORLANILAN KONULAR (yalnız yeni temada; standart sınavın dağılımı değişmez) ══════════
  // Bir soru "zorlanıldı" sayılır: tam doğrulanmadıysa (kısmi, geçildi, süre doldu) ya da sesleri ortalama SLOW_MS'den
  // uzun sürede doğrulandıysa ya da ortalama sapma ±BIAS_CENTS'ten büyükse. Öğe: tek ses (nota adı), aralık türü,
  // akor türü + çevrim. Öğe art arda CLEAR_STREAK kez başarıyla yapılınca listeden çıkar.
  WEAK: {
    SLOW_MS: 6000,                // bir sesin doğrulanması ortalama bundan uzun sürdüyse zorlanıldı
    BIAS_CENTS: 15,               // ortalama sapma (mutlak, sent) bundan büyükse zorlanıldı
    CLEAR_STREAK: 3,              // art arda bu kadar başarı → "zorlandıkların" listesinden çıkar
    SHARE: 0.4,                   // alıştırma ve serbest çalışmada her sorunun zorlanılan bir öğeyle değiştirilme olasılığı
    MAX_ITEMS: 12,                // listede en fazla bu kadar öğe (en eskiler düşer)
    FOCUS_COUNT: 10,              // "Bunları çalış" alıştırmasının soru sayısı
  },

  // ══ 2c. KLAVYE KISAYOLLARI (Ayarlar → Kısayollar; geçici varsayılanlar) ═════════
  // Tuş adı, tuşun ürettiği karakterdir (Türkçe Q/F klavyede etiket): 'R', '1', '?'; özel: 'Enter', 'Space', 'Escape'. Boş = kısayol yok.
  SHORTCUTS: {
    start: 'Enter',               // Başlat (Teste Başla / Çal & Başla / Alıştırmayı başlat)
    pause: 'Space',               // Duraklat / Devam
    replay: 'R',                  // Tekrar çal
    skip: 'N',                    // Soruyu geç
    end: 'B',                     // Testi bitir / Durdur (yanlışlıkla bitmesin: SHORTCUT_END_CONFIRM_MS içinde iki kez)
    playNext: 'S',                // Sıradaki sesi çal (serbest çalışmada ipucu)
    view: 'V',                    // Görünüm değiştir (Porte · Porte + grafik · Grafik)
    staff: 'P',                   // Porte aç/kapa (sınav)
    octave: 'O',                  // Oktav toleransı aç/kapa
    menu: 'M',                    // Menü
    section1: '1', section2: '2', section3: '3', section4: '4', section5: '5', section6: '6',   // bölümlere git (menü sırası)
    help: '?',                    // Kısayol listesi
  },
  SHORTCUT_END_CONFIRM_MS: 2000,  // "Testi bitir" kısayolu için iki basış arasındaki en uzun süre

  // ══ 3. PUANLAMA ═════════════════════════════════════════════════════
  SCORING: {
    PARTIAL_CREDIT: true,         // 3 sesin 2'si doğrulandıysa sorunun 2/3'ü; false → hepsi ya da hiç
    TYPE_WEIGHTS: { single: 1, double: 1, triple: 1 },
    REPLAY_PENALTY: 0,            // her "tekrar çal" için soru kredisinden düşülen oran (ör. 0.1 = %10)
  },

  // ══ 4. ANALİTİK (teşhis ekranı) — hesap computeDiagnostics() içinde ═══
  ANALYSIS: {
    BIAS_WINDOW_CENTS: 50,        // eğilim hesabına giren kareler: hedefe ±50 sent yakın olanlar
    BIAS_NEUTRAL_CENTS: 5,        // |ortalama sapma| bunun altındaysa "dengeli"
    MIN_FRAMES: 15,               // eğilimi yorumlamak için gereken en az kare
    NOTABLE_DIFFICULTY: 0.3,      // "en çok zorlanılan" yorumu için en düşük zorlanma puanı (0–1)
    DIFFICULTY_WEIGHTS: { failure: 0.45, time: 0.25, replays: 0.15, deviation: 0.15 },
    TIME_REF_MS: 8000,            // ses başına bu süre → süre bileşeni %100
    REPLAY_REF: 2,                // soru başına bu kadar tekrar → %100
    DEVIATION_REF_CENTS: 25,      // ortalama mutlak sapma bu değerde → %100
  },

  // ══ 5. PERDE ALGILAMA ═══════════════════════════════════════════════
  PITCH: {
    ALGORITHM: 'YIN',             // 'YIN' → dahili, kütüphanesiz · 'MPM' → pitchy (McLeod Pitch Method)
    FFT_SIZE: 'auto',             // analiz penceresi (örnek): 'auto' → 48 kHz'de 2048 (≈ 43 ms), 96 kHz'de 4096
    YIN_THRESHOLD: 0.15,          // YIN mutlak eşiği (makalede 0,10–0,15)
    YIN_ADAPTIVE_K: 0.95,         // uyarlamalı eşik: belirgin periyot varken sığ alt-periyot çukurlarını reddeder
                                  // (baskın üst harmonikte oktav-üstü hatasını azaltır). 0 = klasik YIN
    MIN_CLARITY: 0.80,            // netlik (YIN: 1 − d′, MPM: NSDF tepesi) bunun altındaysa kare geçersiz
    MIN_FREQ: 55,                 // Hz — oktav katlamayla bas sesler (≈ A1) de okunabilsin
    MAX_FREQ: 1400,               // Hz
    MEDIAN_FRAMES: 3,             // tek karelik oktav sıçramalarını süzen medyan filtre (1 = kapalı)
    NOISE_GATE_DB: -40,           // gürültü eşiği varsayılanı (dBFS); arayüzdeki kaydırıcıyla değişir
    NOISE_GATE_MIN_DB: -70,
    NOISE_GATE_MAX_DB: -15,
    MAX_FRAME_GAP_MS: 150,        // iki kare arası bundan uzunsa (sekme gizlendi vb.) süreklilik sıfırlanır
    // ── Mobil algılama (istek-4 A5; yalnız AUDIO.MOBILE_FIX açıkken) ──
    WORKLET_HOP: 1024,            // AudioWorklet ölçümü: bu kadar örnekte bir (48 kHz'de ≈ 21 ms) sabit adımlı perde hesabı (çizimden bağımsız)
    AUTO_GATE: {                  // otomatik gürültü eşiği: başlatınca ilk MEASURE_MS oda gürültüsü ölçülür, eşik = gürültü + MARGIN_DB
      MEASURE_MS: 700,
      MARGIN_DB: 10,
      MIN_DB: -62,                // eşik bu aralığın dışına çıkmaz (sessiz odada çok düşük, gürültülüde çok yüksek olmasın)
      MAX_DB: -30,
    },
    MOBILE: {                     // dokunmatik cihazda (MOBILE_FIX açıkken) başlangıç değerleri; masaüstü değerleri değişmez
      MIN_CLARITY: 0.72,
      MEDIAN_FRAMES: 5,
      SUSTAIN_DROPOUT_GRACE_MS: 100,
    },
  },

  // ══ 6. SES (ÇALIM) ══════════════════════════════════════════════════
  AUDIO: {
    INSTRUMENT: 'piano',          // 'piano' → Tone.js + gerçek piyano örnekleri · 'synth' → dahili sentez (çevrimdışı)
    CHORD_DURATION_S: 1.8,        // seslerin aynı anda (armonik) çalınma süresi
    MELODIC_NOTE_S: 0.9,          // ayrı ayrı çalımda her sesin süresi (sn)
    MELODIC_GAP_S: 0.15,          // ayrı ayrı çalımda sesler arası boşluk (sn)
    BOTH_PAUSE_S: 0.4,            // "önce ayrı, sonra birlikte"de ayrı seslerden sonra, akordan önceki bekleme (sn)
    PRACTICE_PLAYBACK: 'harmonic',// serbest çalışmada "Çalım biçimi" varsayılanı (seçim tercihlerde saklanır)
    LISTEN_DELAY_MS: 450,         // çalım bitince dinlemeye başlamadan önce (kuyruk sönsün)
    VERIFIED_HOLD_MS: 650,        // doğrulamadan sonra sıradaki sese geçmeden önce
    MASTER_GAIN: 0.6,             // yedek sentez seviyesi
    SYNTH_RELEASE_TAU: 0.12,      // yedek sentez bırakma zaman sabiti (sn)
    // ── Mobil ses düzeltmeleri (istek-4 A4) ──
    MOBILE_FIX: false,            // mobil ses ve algılama düzeltmeleri (yarı çift yönlü ses, sınırlayıcı, otomatik eşik, mobil algılama profili).
                                  // Geliştirici sitesinde açık; kullanıcı sitesinde ayarlar.json ile açılana kadar kapalı
    DUPLEX: 'otomatik',           // MOBILE_FIX açıkken: 'otomatik' → dokunmatik cihazda yarı (kulaklık algılanırsa tam), bilgisayarda tam ·
                                  // 'yari' → çalarken mikrofon kapatılır, bitince yeniden açılır · 'tam' → mikrofon hep açık (eski davranış)
    REOPEN_SETTLE_MS: 120,        // yarı çift yönlüde mikrofon yeniden açıldıktan sonra dinlemeden önceki en az bekleme (LISTEN_DELAY_MS'ten açılma süresi düşülür)
    VOLUME: 1,                    // kişisel "Ses düzeyi" (çıkış kazancı; 1 = %100). Yeni temada Ayarlar → Ses ve algılama
    MOBILE_MASTER_GAIN: 0.9,      // MOBILE_FIX + dokunmatik cihaz: yedek sentez seviyesi (sınırlayıcı bozulmayı önler)
    MOBILE_PIANO_DB: -2,          // MOBILE_FIX + dokunmatik cihaz: piyano düzeyi (dB; masaüstünde PIANO.VOLUME_DB)
    LIMITER: { THRESHOLD_DB: -3, KNEE_DB: 0, RATIO: 20, ATTACK_S: 0.003, RELEASE_S: 0.25 },   // MOBILE_FIX: ana çıkıştaki sınırlayıcı (DynamicsCompressor)
    PIANO: {
      // Salamander Grand Piano V3 — Alexander Holm, CC BY 3.0 (Tone.js örnek deposu).
      // Başka bir örnek seti (ör. MIDI.js soundfont mp3'leri) için BASE_URL / FILE_PATTERN değiştirilir.
      BASE_URL: 'https://tonejs.github.io/audio/salamander/',
      FILE_PATTERN: '{name}.mp3', // {name} → C4, Ds4, Fs4, A4 ("#" yerine "s")
      SAMPLE_EVERY: 3,            // her 3 yarım seste bir örnek (C, D♯, F♯, A); Tone.Sampler aradakileri kaydırır
      RELEASE_S: 0.8,
      VOLUME_DB: -6,
      VELOCITY: 0.7,
      LOAD_TIMEOUT_MS: 15000,
      WAIT_ON_START_MS: 6000,     // "Teste Başla"da piyano hâlâ yükleniyorsa en fazla bu kadar beklenir
    },
  },

  // ══ 7. ARAYÜZ ═══════════════════════════════════════════════════════
  UI: {
    VIEW_MODE: 'staff+graph',     // görünüm varsayılanı: 'staff' (yalnız porte: hedef ve canlı nota başı) · 'staff+graph' (porte + akan çizgi) · 'graph' (sent grafiği)
                                  // Sınav ve Serbest çalışma için seçim ayrı ayrı hatırlanır (solfejlab.ui.v1)
    YENI_DUZEN: false,            // istek-7 Aşama 6–7 (yalnız yeni temada): sade menü (Alıştırma: Tek ses · Akor · Serbest çalışma) ve tam genişlik düzen.
                                  // Geliştirici sitesinde açık; kullanıcı sitesine ayarlar.json'da true olunca gelir
    COLOR_MODE: 'sistem',         // yeni tema renk modu: 'acik' | 'koyu' | 'sistem' (cihaz ayarına göre). Kişisel ayar: üst çubuktaki ay/güneş düğmesi
                                  // ya da Ayarlar → Görünüm → Renk. Yayın ayarlarına (ayarlar.json) girmez
    THEME: 'klasik',              // tema: 'klasik' (bugünkü görünüm) · 'yeni' (sadeleştirilmiş ekran, yeni yerleşim ve tasarım; css/tema-yeni.css)
                                  // Kullanıcı sitesi temayı yalnız ayarlar.json'dan alır; geliştirici sitesinde varsayılan 'yeni' (js/settings.js → setPublished)
    VIEW_MODE_MOBILE: 'staff',    // telefonda (kısa kenarı ≤ 600 px dokunmatik ekran) görünüm varsayılanı; masaüstü ve tablet VIEW_MODE'u kullanır
    VEXFLOW_PANEL: false,         // ayrı VexFlow porte paneli (yalnızca "Portede göster" açıkken; kütüphane CDN'den yüklenir)
    STAFF_WARN_YELLOW: false,     // portede canlı nota başı ve çizgi: true → sınırdayken (WARNING_CENTS içinde) sarı; false → yalnızca yeşil/kırmızı
    GAUGE_RANGE_CENTS: 100,       // dikey göstergenin yarı ölçeği (± sent); 100 → uçlar tam bir yarım ses aşağı/yukarı
    CONTOUR_SECONDS: 6,           // perde grafiğinin zaman penceresi
    CONTOUR_RANGE_CENTS: 100,     // perde grafiğinin dikey aralığı (± sent)
    NEEDLE_SMOOTHING_MS: 55,      // ibre yumuşatma (yalnızca görsel; puanlama ham değerle yapılır)
    READOUT_INTERVAL_MS: 80,      // sayısal göstergelerin yenileme aralığı
    COACH_INTERVAL_MS: 5000,      // sözlü yönlendirme aralığı: bu sürenin özetinden tek cümle (anlık uyarı yok)
    COACH_FONT_PX: 20,            // yönlendirme yazısının boyutu (px, masaüstü); telefonda 2 px küçük
    COACH_FAR_CENTS: 70,          // ortalama sapma bunu aşarsa "epey pes/tiz" söyleyişi (yoksa "biraz pes/tiz")
  },

  // ══ 7b. DÜZEN (yalnız yeni temada; istek-4 A1) ══════════════════════
  // Bunlar varsayılandır (ayarlar.json ile yayınlanır); kişinin değiştirdiği düzen tarayıcısında saklanır (solfejlab.layout.v1)
  // ve bunların önüne geçer. Geniş ekranda (≥ 1100 px) panel kenarı sürüklenerek, porte alt kenarından boyutlandırılır.
  LAYOUT: {
    PANEL_SIDE: 'sag',            // seçenekler paneli: 'sag' (sağda) | 'sol' (solda)
    PANEL_WIDTH: 360,             // panel genişliği (px)
    PANEL_MIN: 280,               // panel en az (px)
    PANEL_MAX_FRAC: 0.5,          // panel en fazla ekranın bu oranı
    WORKSPACE_MIN: 480,           // çalışma alanına en az bu kadar kalır (px)
    STAFF_HEIGHT: 230,            // porte/grafik alanının yüksekliği (px)
    KEY_STEP: 16,                 // tutamak odaktayken ←/→ (↑/↓) her basışta bu kadar px
    FONT_SCALE: 'normal',         // yazı boyutu (tüm arayüzü ölçekler): 'kucuk' | 'normal' | 'buyuk' | 'cokbuyuk'
    DENSITY: 'normal',            // boşluklar: 'siki' | 'normal' | 'ferah'
    // Kart sırası (geliştirici sitesinde "Düzen düzenleme modu" ile sürükle-bırak; "Yayın ayarlarını indir" ile ayarlar.json'a girer)
    //  workspace: çalışma alanı (notes = Okunacak sesler, tuner = porte ve öneriler kartı)
    //  tuner: kartın içi (porte = porte/grafik, oneri = Öneriler ve süreklilik)
    //  options: seçenekler paneli (sekme = alt sekmeler, kontrol = seçenekler ve düğmeler, ses = ses ayarları)
    ORDER: { workspace: ['notes', 'tuner'], tuner: ['porte', 'oneri'], options: ['sekme', 'kontrol', 'ses'] },
  },

  // ══ 7c. EZGİ (MELODİ) TEKRARI (yalnız yeni temada; istek-4 B) ══════════════
  // Öğrenci melodinin tamamını "na" ile kesintisiz söyler (nota nota kilit yok); sonra perde ve ritim birlikte puanlanır.
  MELODY: {
    PLAY_COUNT: 1,                // melodi kaç kez çalınır (öncesinde bir kez tonik akoru; istek-7: varsayılan bir kez)
    REPLAYS: 1,                   // "Bir kez daha dinle" hakkı, soru başına (sınavda ve çalışmada; kullanılınca kapanır). Eski EXAM_REPLAYS bununla birleşti
    EXAM_COUNT: 3,                // standart sınavın sonundaki "Ezgi tekrarı" bölümünde soru sayısı (0 = bölüm yok)
    EXAM_LEVEL: 'orta',           // standart sınav ezgi seviyesi
    LEVEL: 'baslangic',           // serbest çalışma varsayılanı: 'baslangic' | 'orta' | 'ileri'
    MODES: ['major', 'minor', 'harmonic'],   // tonlar: majör · doğal minör · armonik minör (armonik minör yalnız orta ve ileride)
    TEMPO_MIN: 70,                // BPM (vuruş: x/4'te dörtlük, 6/8'de noktalı dörtlük)
    TEMPO_MAX: 90,
    MIN_STEP_RATIO: 0.6,          // aralıkların en az bu kadarı adım (2'li)
    CHORD_S: 1.2,                 // tonik akoru süresi (sn)
    CHORD_GAP_S: 0.7,             // akordan sonra sessizlik (sn)
    BETWEEN_S: 1.4,               // tekrar çalımlar arası (sn)
    LEGATO: 0.92,                 // her nota süresinin çalınan kısmı (kalan kısa boşluk notaları ayırır)
    // Söyleme ve bitiş
    END_SILENCE_MS: 1500,         // bir şey söylendikten sonra bu kadar sessizlik → bitti (en az ezginin en uzun notası + 0,6 sn)
    MAX_SING_FACTOR: 2.5,         // en uzun söyleme süresi = melodinin süresi × bu + 4 sn
    START_TIMEOUT_MS: 15000,      // hiç başlanmazsa bu süre sonra soru biter
    // Bölütleme (söylenen perde çizgisi → notalar)
    MIN_NOTE_MS: 80,              // daha kısa parçalar yok sayılır
    GAP_MS: 70,                   // bu kadar uzun sessizlik/kopma → yeni nota
    SPLIT_CENTS: 70,              // perde parçanın ortancasından bu kadar uzaklaşırsa …
    CHANGE_MS: 60,                // … ve en az bu kadar sürerse yeni nota (vibrato ve kaymalar tek nota sayılır)
    DIP_DB: 9,                    // aynı perdede seviye bu kadar düşüp yeniden yükselirse yeni nota ("na" hecesi); 0 = kapalı
    // Puanlama (toplam 100)
    WEIGHT_PITCH: 0.5,            // perde ağırlığı (ritim = 1 − bu)
    PITCH_FULL_CENTS: 0,          // tam puan sınırı (± sent); 0 = sarı bandı izle (WARNING_CENTS, ±35): konservatuvarda sarı bant doğru sayılır (istek-7)
    PITCH_PARTIAL_CENTS: 60,      // … ±60 sente kadar doğrusal azalan kısmi puan
    RHYTHM_FULL: 0.25,            // vuruşun %25'ine kadar kayma tam puan …
    RHYTHM_PARTIAL: 0.5,          // … %50'ye kadar kısmi; ötesi 0
    TEMPO_INFO: 0.3,              // genel tempo çalınandan %30'dan fazla farklıysa yalnız bilgi olarak söylenir (ceza yok)
    TREND: 0.15,                  // ikinci yarı ilkinden %15'ten fazla hızlı/yavaşsa "Ritim genel olarak hızlandı/yavaşladı"
    FEEDBACK_MAX: 3,              // en fazla bu kadar açıklama
    // ── Ezgi v2 (istek-5; docs/istek-5.md) ──
    ENGINE: 'v1',                 // 'v1' (istek-4 ezgisi, bugünkü davranış) | 'v2' (müzikal üretim + repertuvar + yeni değerlendirme).
                                  // Geliştirici sitesinde varsayılan 'v2'; kullanıcı sitesine ayarlar.json'da 'v2' olunca geçer
    V2: {
      // Seviyeler: ölçü sayısı [en az, en çok], nota sayısı [en az, en çok] (bağlı notalar tek, suslar sayılmaz), ölçüler, tonlar,
      // en büyük sıçrama ve ezginin çevresi (dizi adımı: 3'lü = 2, 5'li = 4, 6'lı = 5, oktav = 7), arpej olasılığı
      LEVELS: {
        // başlangıç (istek-7): bugünkü başlangıç ile orta arası: 6–8 nota, sıçrama ≤ 4'lü, tonik arpeji olabilir; MIX: her ezgide 1–2 ölçüde
        // LV1 öğesi (sekizlik çifti ya da noktalı dörtlük + sekizlik; sus, bağ, onaltılık yok)
        // RHYTHM_LV: izinli ritim düzeyi (MELODY.V2.RHYTHMS'teki LV; istek-7 Aşama 8'de ayarlanabilir oldu, varsayılan seviyenin sırası)
        baslangic: { MEASURES: [2, 2], NOTES: [6, 8], METERS: ['4/4', '3/4'], MODES: ['major', 'minor'], MAX_LEAP: 3, AMBITUS: 5, ARPEGGIO: 0.3, RHYTHM_LV: 0, MIX: { LV: 1, MIN: 1, MAX: 2 } },
        orta:      { MEASURES: [3, 4], NOTES: [8, 10], METERS: ['4/4', '3/4', '6/8'], MODES: ['major', 'minor', 'harmonic'], MAX_LEAP: 4, AMBITUS: 5, ARPEGGIO: 0.5, RHYTHM_LV: 1 },
        ileri:     { MEASURES: [4, 4], NOTES: [10, 16], METERS: ['4/4', '3/4', '6/8'], MODES: ['major', 'minor', 'harmonic'], MAX_LEAP: 5, AMBITUS: 7, ARPEGGIO: 0.5, RHYTHM_LV: 2 },
      },
      // Gizli akor yürüyüşleri (çalınmaz; ezginin güçlü vuruşları bu akorların seslerinden). LV: en az bu seviyede (0 başlangıç, 1 orta, 2 ileri)
      PROGRESSIONS: {
        major: [
          { LV: 0, CHORDS: ['I', 'V', 'I'] }, { LV: 0, CHORDS: ['I', 'IV', 'V', 'I'] },
          { LV: 1, CHORDS: ['I', 'vi', 'IV', 'V', 'I'] }, { LV: 2, CHORDS: ['I', 'ii', 'V', 'I'] },
        ],
        minor: [
          { LV: 0, CHORDS: ['i', 'V', 'i'] }, { LV: 0, CHORDS: ['i', 'iv', 'V', 'i'] }, { LV: 2, CHORDS: ['i', 'VI', 'iv', 'V', 'i'] },
        ],
      },
      // Ölçü ritim kalıpları (dörtlük = 1; "r1" dörtlük sus, "1_" sonraki notaya bağlı). Toplamı ölçüyü tam doldurmalı.
      // Son ölçüye yalnız son notası güçlü vuruşta başlayan uzun nota olan kalıplar gelir (kendiliğinden seçilir).
      RHYTHMS: {
        '4/4': [
          { LV: 0, R: '1 1 1 1' }, { LV: 0, R: '2 1 1' }, { LV: 0, R: '1 1 2' }, { LV: 0, R: '1 2 1' }, { LV: 0, R: '2 2' }, { LV: 0, R: '4' },
          { LV: 1, R: '.5 .5 1 1 1' }, { LV: 1, R: '1 .5 .5 1 1' }, { LV: 1, R: '1 1 .5 .5 1' }, { LV: 1, R: '1.5 .5 1 1' },
          { LV: 1, R: '1 1 1.5 .5' }, { LV: 1, R: '1.5 .5 2' }, { LV: 1, R: '.5 .5 1 2' }, { LV: 1, R: '1 .5 .5 2' },
          { LV: 1, R: '1 r1 1 1' }, { LV: 1, R: '1 1 r1 1' }, { LV: 1, R: '2 1 r1' },
          { LV: 2, R: '.75 .25 1 1 1' }, { LV: 2, R: '1 .75 .25 1 1' }, { LV: 2, R: '.75 .25 1 2' }, { LV: 2, R: '.5 1 .5 1 1' },
          { LV: 2, R: '.5 1 .5 2' }, { LV: 2, R: '1 .5 1 .5 1' }, { LV: 2, R: '1 1 1 1_' }, { LV: 2, R: '2 1 1_' },
          { LV: 2, R: '.5 r.5 .5 .5 1 1' }, { LV: 2, R: '1 .5 .5_ .5 .5 1' },
        ],
        '3/4': [
          { LV: 0, R: '1 1 1' }, { LV: 0, R: '2 1' }, { LV: 0, R: '1 2' }, { LV: 0, R: '3' },
          { LV: 1, R: '.5 .5 1 1' }, { LV: 1, R: '1 .5 .5 1' }, { LV: 1, R: '1.5 .5 1' }, { LV: 1, R: '1 r1 1' }, { LV: 1, R: '.5 .5 2' },
          { LV: 2, R: '.75 .25 1 1' }, { LV: 2, R: '1 .75 .25 1' }, { LV: 2, R: '.5 1 .5 1' }, { LV: 2, R: '1 1 1_' },
          { LV: 2, R: '.5 r.5 1 1' }, { LV: 2, R: '.75 .25 2' },
        ],
        '6/8': [
          { LV: 1, R: '1.5 1.5' }, { LV: 1, R: '1 .5 1.5' }, { LV: 1, R: '1 .5 1 .5' }, { LV: 1, R: '.5 .5 .5 1.5' },
          { LV: 1, R: '.5 .5 .5 1 .5' }, { LV: 1, R: '1.5 1 .5' }, { LV: 1, R: '1 .5 .5 .5 .5' }, { LV: 1, R: '3' }, { LV: 1, R: '1 r.5 1 .5' },
          { LV: 2, R: '.75 .25 .5 1 .5' }, { LV: 2, R: '1.5 1.5_' }, { LV: 2, R: '.5 1 1.5' }, { LV: 2, R: '.75 .25 .5 1.5' },
        ],
      },
      SEQUENCE_P: 0.5,            // orta: ikinci ölçüde motif aynen değil sekansla (bir derece aşağı/yukarı) gelme olasılığı
    },
    REPERTOIRE_RATIO: 0.3,        // v2: soruların yaklaşık bu kadarı kamu malı eserlerden (js/repertuvar.js; her yerde, sınav dahil); 0 = yalnız üretim
    SPEEDS: [1, 0.75, 0.5],       // v2 serbest çalışma "Yavaşlat": çalım temposu katsayıları (puanlama göreli, etkilenmez)
    RECORD: true,                 // v2 serbest çalışma: "Sesini dinle" için ses yalnız bellekte, o ezgi boyunca kaydedilir (sınavda yok)
    INTERVAL_CREDIT: 0.6,         // v2: kayan öğrenci için nota puanı = en iyisi(mutlak perde, bu × aralık puanı); tek hata ezgiyi sıfırlamaz
    APPROVED_IDS: [],             // v2: öğretmenin onayladığı repertuvar kayıtları (Ezgi laboratuvarı → ayarlar.json); onaysızlar öğrenciye çıkmaz
  },

  // ══ 7c. RİTİM TEKRARI (istek-6; docs/istek-6.md; yalnız yeni temada) ═══════════════════
  // Program kısa bir ritim çalar, öğrenci aynı ritmi DOKUNARAK (ekran, Boşluk, Enter) tekrarlar; mikrofon kullanılmaz.
  // Ritim göreli ölçülür: ilk vuruş başlangıç, öğrencinin kendi temposu (fitTempo); genel hız cezasız, yalnız bilgi.
  // Ölçü kalıpları Ezgi v2'ninkiler (MELODY.V2.RHYTHMS); burada yalnız seviyeler ve akış.
  RHYTHM: {
    ENABLED: false,               // açık mı (geliştirici sitesinde açık; kullanıcı sitesine ayarlar.json'da true olunca gelir)
    LEVEL: 'baslangic',           // serbest çalışma varsayılanı: 'baslangic' | 'orta' | 'ileri'
    // Seviyeler: ölçü sayısı, ölçüler, kalıp seviyesi (MELODY.V2.RHYTHMS'teki LV: 0 dörtlük/ikilik/birlik · 1 sekizlik, noktalı
    // dörtlük, dörtlük sus · 2 noktalı sekizlik + onaltılık, senkop, bağ, sekizlik sus)
    LEVELS: {
      // başlangıç (istek-7): her ritimde en az bir LV1 öğesi (sekizlik çifti ya da noktalı dörtlük + sekizlik; sus yok), aynı ölçü üst üste gelmez
      baslangic: { MEASURES: 2, METERS: ['4/4', '3/4'], LV: 0, MIX: { LV: 1, MIN: 1, MAX: 2 }, MAX_REPEAT: 1 },
      orta:      { MEASURES: 2, METERS: ['4/4', '3/4', '6/8'], LV: 1 },
      ileri:     { MEASURES: 4, METERS: ['4/4', '3/4', '6/8'], LV: 2 },
    },
    MAX_REPEAT: 2,                // aynı ölçü kalıbı üst üste en fazla bu kadar
    TEMPO_MIN: 70,                // BPM (vuruş: x/4'te dörtlük, 6/8'de noktalı dörtlük)
    TEMPO_MAX: 90,
    PLAY_COUNT: 1,                // serbest çalışmada ritim kaç kez çalınır (önce bir ölçü metronom sayımı; istek-7: bir kez)
    EXAM_PLAY_COUNT: 1,           // sınavda kaç kez çalınır
    REPLAYS: 1,                   // "Bir kez daha dinle" hakkı, soru başına (sınavda ve çalışmada). Eski EXAM_REPLAYS bununla birleşti
    EXAM_COUNT: 0,                // standart sınavın sonundaki "Ritim tekrarı" bölümünde soru sayısı (0 = bölüm yok)
    EXAM_LEVEL: 'orta',           // standart sınav ritim seviyesi
    SOUND: 'blok',                // ritmin sesi: 'blok' (tahta blok benzeri sentez) · 'piyano' (tek nota, kısa)
    TAP_SOUND: true,              // her vuruşta kısa tık sesi
    VIBRATE_MS: 12,               // Android'de destek varsa her vuruşta titreşim (ms; 0 = kapalı)
    // Bitiş
    END_SILENCE_MS: 2000,         // son vuruştan sonra bu kadar sessizlik → bitti (beklenen vuruş sayısına ulaşınca hemen biter)
    START_TIMEOUT_MS: 15000,      // hiç vurulmazsa bu süre sonra soru biter
    // Puanlama (toplam 100): her vuruşun bir öncekinden uzaklığı, öğrencinin temposuyla hedef orandan sapma (vuruşun kesri)
    RHYTHM_FULL: 0.25,            // vuruşun %25'ine kadar kayma tam puan … (ezgideki MELODY.RHYTHM_FULL ile aynı varsayılan)
    RHYTHM_PARTIAL: 0.5,          // … %50'ye kadar kısmi; ötesi 0 (atlanan vuruş 0)
    EXTRA_PENALTY: 5,             // her fazladan vuruş toplamdan bu kadar puan düşer
    TEMPO_INFO: 0.3,              // genel tempo çalınandan %30'dan fazla farklıysa yalnız bilgi olarak söylenir (ceza yok)
    TREND: 0.15,                  // ikinci yarı ilkinden %15'ten fazla hızlı/yavaşsa "Genel olarak hızlandın/yavaşladın"
    FEEDBACK_MAX: 3,              // en fazla bu kadar açıklama
  },

  // ══ 8. KAYIT — "Önceki Testlerim" ═══════════════════════════════════
  HISTORY: {
    ENABLED: true,
    STORAGE_KEY: 'solfejlab.history.v1',
    MAX_ENTRIES: 50,
    CHART_LAST_N: 12,             // grafikte gösterilecek son test sayısı
    LIST_LAST_N: 8,               // listede gösterilecek son test sayısı
    SAVE_UNFINISHED: true,        // yarıda bitirilen testler de kaydedilsin
  },

  // ══ 9. DIŞ KÜTÜPHANELER (CDN; sırayla denenir) ══════════════════════
  LIBS: {
    TONE:    ['https://cdn.jsdelivr.net/npm/tone@14.8.49/build/Tone.js', 'https://unpkg.com/tone@14.7.77/build/Tone.js'],
    VEXFLOW: ['https://cdn.jsdelivr.net/npm/vexflow@4.2.5/build/cjs/vexflow.js', 'https://unpkg.com/vexflow@4.2.5/build/cjs/vexflow.js'],
    PITCHY:  ['https://esm.sh/pitchy@4', 'https://cdn.jsdelivr.net/npm/pitchy@4/+esm'],
    TIMEOUT_MS: 15000,
  },

  // ══ 10. ARAYÜZ METİNLERİ ════════════════════════════════════════════
  TEXTS: {
    // Arayüz adları: panel başlıkları, sekmeler, düğmeler, gösterge etiketleri. Arayüz bunları textContent ile yazar.
    // Ayarlar → "Arayüz adları" grubunda kendiliğinden listelenir; "Adları sayfada düzenle" ile yerinde değiştirilir.
    // Kural (validateConfig): ad boş olamaz, en fazla 80 karakter (yönlendirme cümleleri ve …Note açıklamaları en fazla 160).
    panelMode: 'Çalışma modu',
    panelSummary: 'Sınav sonucu · teşhis',
    panelNotes: 'Okunacak sesler',
    panelStaff: 'Porte',
    panelTuner: 'Akort',
    panelHistory: 'Önceki testlerim',
    panelSettings: 'Ayarlar ve standartlar',
    tabExam: 'Sınav',
    tabPractice: 'Serbest çalışma',
    btnStart: '▶ Teste Başla',
    btnNewTest: '▶ Yeni Test',
    btnExamReplay: '↻ Tekrar Çal',
    btnSkip: '⏭ Soruyu Geç',
    btnEnd: '■ Testi Bitir',
    btnPlay: '▶ Çal & Başla',
    btnRestart: '▶ Baştan Başla',
    btnReplay: '↻ Tekrar Çal',
    btnReset: '⟲ Sıfırla',
    btnClose: 'Kapat',
    btnHistoryClear: 'Geçmişi temizle',
    btnHistoryConfirm: 'Silmek için tekrar tıklayın',
    btnApply: 'Kaydet ve uygula',
    btnDefaults: 'Varsayılana dön',
    btnJsonApply: "JSON'u uygula",
    btnJsonExport: 'Dışa aktar (.json)',
    btnJsonImport: 'İçe aktar…',
    btnJsonCopyAll: "Tüm CONFIG'i kopyala",
    btnCopyNames: 'Adları kopyala',
    toggleFold: 'Oktav toleransı',
    toggleEditNames: 'Adları sayfada düzenle',
    labelTarget: 'Hedef',
    labelHeard: 'Okunan',
    labelDeviation: 'hedefe göre',
    labelSustain: 'Süreklilik (sustain)',
    gaugeSharp: 'tiz',
    gaugeFlat: 'pes',
    legendPitch: 'Okunan perde',
    legendHeld: 'Tolerans içinde',
    legendOut: 'Dışında',
    legendGuide: 'Hedef',
    labelPlayback: 'Çalım biçimi',
    playbackHarmonic: 'Birlikte (armonik)',
    playbackMelodic: 'Ayrı ayrı (alttan yukarı)',
    playbackBoth: 'Önce ayrı, sonra birlikte',
    notePlayHint: 'Bu sesi çal',
    // Söyleme talimatı ve akor durumu (Aşama 3)
    singFromBass: 'en alttaki sesten başlayarak',
    singFromRoot: 'kökten başlayarak',
    labelInversion: 'Durum',
    invRoot: 'Temel durum',
    invFirst: '1. çevrim (6)',
    invSecond: '2. çevrim (6/4)',
    // Bölümler ve menü (Aşama 1)
    btnMenu: 'Menü',
    chipCustomConfig: 'Özel ayarlar etkin',
    navHome: 'Ana sayfa',
    navExam: 'Sınav',
    navPractice: 'Serbest çalışma',
    navHistory: 'Önceki testlerim',
    navSettings: 'Ayarlar',
    navHelp: 'Yardım',
    homeTitle: 'Bugün ne çalışalım?',
    tileExam: 'Sınav',
    tileExamDesc: 'Konservatuvar sınavı biçiminde: tek, iki ve üç ses',
    tileCustom: 'Kendi sınavını hazırla',
    tileCustomDesc: 'Soru tiplerini, aralıkları ve kuralları sen seç',
    tilePractice: 'Serbest çalışma',
    tilePracticeDesc: 'Ses, aralık ya da akor seç; kendi hızında çalış',
    tileHistory: 'Önceki testlerim',
    tileHistoryDesc: 'Puanların, eğilimin ve teşhislerin',
    panelExam: 'Sınav',
    panelPractice: 'Serbest çalışma',
    panelHelp: 'Yardım',
    practiceBusyMsg: 'Sürmekte olan bir sınav var; serbest çalışma için önce sınavı bitirin.',
    btnBackToExam: 'Sınava dön',
    btnPause: '⏸ Duraklat',
    btnResume: '▶ Devam',
    statePaused: 'Duraklatıldı',
    labelDevice: 'Mikrofon girişi',
    setTabStd: 'Standart sınav',
    setTabAudio: 'Ses ve algılama',
    setTabView: 'Görünüm',
    setTabNames: 'Arayüz adları',
    setTabAdv: 'Gelişmiş (JSON)',
    // İki site ve yayın ayarları (yalnız geliştirici sitesinde görünür)
    devBanner: 'GELİŞTİRİCİ MODU',
    // Yeni tema
    toggleThemeYeni: 'Yeni tema',
    toggleStaffTop: 'Porteyi göster',
    helpAbout: 'Hakkında ve lisanslar',
    navHomeYeni: 'Tek ses',
    navDrill: 'Alıştırma',
    // Sade menü (istek-7 Aşama 6): üst menüde tek "Alıştırma", içinde alt sekmeler
    navPracticeAll: 'Alıştırma',
    navSubSingle: 'Tek ses',
    navSubChord: 'Akor',
    navSubFree: 'Serbest çalışma',
    btnHomePlay: '▶ Çal',
    homeHint: 'Dinle, sonra “na” hecesiyle söyle.',
    btnHistoryFab: 'Önceki testlerim',
    histPopEmpty: 'Henüz kayıtlı test yok.',
    bestLabel: 'En iyin',
    weakLabel: 'Üzerinde çalıştıkların',
    btnWeakPractice: 'Bunları çalış',
    btnOptions: 'Seçenekler',
    // Ezgi tekrarı (istek-4 B); {n} = nota sırası
    MELODY: {
      navMelody: 'Ezgi',
      title: 'Ezgi tekrarı',
      hint: 'Dinle, sonra ezgiyi “na” ile baştan sona söyle.',
      listening: 'Dinliyor…',
      playing: 'Dinle…',
      btnPlay: '▶ Ezgiyi çal',
      btnDone: '■ Bitirdim',
      btnRetry: '↻ Tekrar dene',
      btnNext: 'Sonraki →',
      btnReplay: '↻ Bir kez daha dinle',
      btnStop: '■ Durdur',
      scorePitch: 'Perde',
      scoreRhythm: 'Ritim',
      scoreTotal: 'Puan',
      missed: '{n}. notayı atladın.',
      wrong: '{n}. notada farklı bir ses söyledin.',
      flat: '{n}. notayı biraz pes söyledin.',
      sharp: '{n}. notayı biraz tiz söyledin.',
      farFlat: '{n}. notayı epey pes söyledin.',
      farSharp: '{n}. notayı epey tiz söyledin.',
      early: '{n}. notayı biraz erken bitirdin.',
      late: '{n}. notayı biraz uzun tuttun.',
      extra: 'Fazladan bir ses söyledin.',
      faster: 'Ritim genel olarak hızlandı.',
      slower: 'Ritim genel olarak yavaşladı.',
      tempoFast: 'Çalınandan epey hızlı söyledin (puanı etkilemez).',
      tempoSlow: 'Çalınandan epey yavaş söyledin (puanı etkilemez).',
      nothing: 'Ses duyulmadı; mikrofona yakın söyle.',
      praise: { a: 'Çok güzel, ezgi yerinde!', b: 'Harika, perde ve ritim doğru.' },
      // Ezgi v2 açıklamaları (istek-5); {n} nota sırası, {m} ölçü, {amt} kayma miktarı, {dir} yön
      v2Early: '{n}. notaya biraz erken girdin.',
      v2Late: '{n}. notaya biraz geç girdin.',
      restEarly: 'Sustan sonra biraz erken girdin.',
      restLate: 'Sustan sonra biraz geç girdin.',
      restFilled: '{m}. ölçüdeki susta sesi uzattın.',
      shortLong: '{m}. ölçüdeki uzun notayı kısa tuttun.',
      tieSplit: '{n}. notadaki bağı bölmeden, tek ses olarak tut.',
      shift: '{n}. notadan sonra ezgi {amt} {dir} devam etti; aralıklar doğruydu.',
      shiftDown: 'aşağıda',
      shiftUp: 'yukarıda',
      semitone: 'yarım ses',
      wholeTone: 'bir ton',
      semis: '{k} yarım ses',
      // Ezgi v2 sonuç ekranı (istek-5 Aşama 4)
      viewBoth: 'Notalar + eğri',
      viewNotes: 'Notalar',
      viewCurve: 'Perde eğrisi',
      lgTarget: '● hedef',
      lgOk: '━ doğru',
      lgMid: '━ yakın',
      lgOff: '━ uzak',
      lgCurve: '∿ senin perden',
      lgMissed: '○ atlanan',
      btnListenSelf: '▶ Sesini dinle',
      btnListenBoth: '▶ Ezgiyle art arda',
      recNote: 'Kayıt yalnız bu ezgi boyunca tutulur.',
      // Çalışma yardımları (istek-5 Aşama 5)
      speedLabel: 'Hız',
      btnRetrySame: '↻ Aynı ezgiyi tekrar dene',
      tries: '{n}. deneme · en iyin {best}',
    },
    // Ritim tekrarı (istek-6); {n} vuruş sırası, {m} ölçü, {k} sayı
    RHYTHM: {
      navRhythm: 'Ritim',
      title: 'Ritim tekrarı',
      hint: 'Dinle, sonra aynı ritmi vur.',
      playing: 'Dinle…',
      countIn: 'Sayım…',
      tapNow: 'Şimdi vur',
      tapArea: 'Vur',
      tapKeys: 'Ekrana dokun ya da Boşluk / Enter',
      between: 'Kaydedildi ✓',
      btnPlay: '▶ Dinle',
      btnDone: '■ Bitirdim',
      btnReplay: '↻ Bir kez daha dinle',
      btnRetry: '↻ Tekrar dene',       // aynı ritim; en iyi deneme sayılır
      btnNext: 'Sonraki →',
      btnStop: '■ Durdur',
      scoreTotal: 'Puan',
      levelLabel: 'Seviye',
      countLabel: 'Sayı',
      countOne: 'Tek ritim',
      countEndless: 'Ben durdurana kadar',
      tries: '{n}. deneme · en iyin {best}',
      lgTarget: '│ hedef',
      lgTap: '● senin vuruşun',
      lgMissed: '○ atlanan',
      lgExtra: '× fazladan',
      missed: '{n}. vuruşu atladın.',
      extra: 'Fazladan bir vuruş vardı.',
      extraMany: '{k} fazladan vuruş vardı.',
      early: '{n}. vuruş biraz erken geldi.',
      late: '{n}. vuruş biraz geç geldi.',
      restEarly: '{m}. ölçüdeki sustan sonra biraz erken vurdun.',
      restLate: '{m}. ölçüdeki sustan sonra biraz geç vurdun.',
      dottedEven: 'Noktalı ritmi eşit vurdun.',
      tieShort: '{m}. ölçüdeki bağlı notayı tam beklemedin.',
      faster: 'Genel olarak hızlandın.',
      slower: 'Genel olarak yavaşladın.',
      tempoFast: 'Çalınandan hızlı vurdun (puanı etkilemez).',
      tempoSlow: 'Çalınandan yavaş vurdun (puanı etkilemez).',
      nothing: 'Vuruş gelmedi; dinledikten sonra ritmi vur.',
      praise: { a: 'Çok iyi, ritim yerinde!', b: 'Harika, tam oturdu.' },
      weakDotted: 'Noktalı ritim',
      weakRest: 'Sus sonrası giriş',
      weakSync: 'Senkop',
      weakTie: 'Bağ',
      weakSixteenth: 'Onaltılık',
      tagRhythm: 'Ritim',
    },
    // Merkezi durdurma (istek-7 Aşama 1): ezgi/ritim sorusu durdurulunca (bölüm değişti, sayfa gizlendi)
    haltedNote: 'Durduruldu. Devam edince bu soru baştan çalınır.',
    btnResumeHalted: '▶ Devam',
    // Yarı çift yönlü ses (istek-4 A4)
    micPreparing: 'Hazırlanıyor…',
    singNow: 'Şimdi söyle',
    quietHint: 'Ses kısık mı? Kulaklık takın ya da hoparlörü açın.',
    // Kısa talimatlar ve bildirim (yeni tema, istek-4 A3)
    singShort: '“na” diye söyle ve sesi tut.',
    listenShort: 'Dinle…',
    pianoFailedShort: 'Piyano sesi yüklenemedi, basit ses kullanılıyor.',
    btnCloseNotice: 'Bildirimi kapat',
    // Renk modu (yeni tema, istek-4 A2)
    btnColorDark: 'Koyu moda geç',
    btnColorLight: 'Açık moda geç',
    // Düzen (yeni tema, istek-4 A1)
    layoutSide: 'Seçenekler paneli',
    layoutRight: 'Sağda',
    layoutLeft: 'Solda',
    layoutPanelWidth: 'Panel genişliği',
    layoutStaffHeight: 'Porte yüksekliği',
    layoutFont: 'Yazı boyutu',
    fontSmall: 'Küçük',
    fontNormal: 'Normal',
    fontLarge: 'Büyük',
    fontXL: 'Çok büyük',
    layoutDensity: 'Yoğunluk',
    densTight: 'Sıkı',
    densNormal: 'Normal',
    densRoomy: 'Ferah',
    layoutCoachFont: 'Yönlendirme yazısı boyutu',
    btnLayoutReset: 'Düzeni sıfırla',
    layoutEditMode: 'Düzen düzenleme modu',
    layoutEditNote: 'Kartları sürükleyin (ya da seçip ↑/↓). Sıra ve panel genişliği “Yayın ayarlarını indir” ile ayarlar.json’a girer.',
    panelResizerLabel: 'Panel genişliği (sürükleyin ya da ←/→)',
    staffResizerLabel: 'Porte yüksekliği (sürükleyin ya da ↑/↓)',
    cardNotes: 'Okunacak sesler',
    cardTuner: 'Porte ve öneriler',
    cardStaff: 'Porte',
    cardCoach: 'Öneriler · süreklilik',
    cardTabs: 'Sekmeler',
    cardControls: 'Seçenekler ve düğmeler',
    cardAudio: 'Ses ayarları',
    btnPublishDownload: 'Yayın ayarlarını indir',
    btnPublishLoad: 'Yayındaki ayarları yükle',
    publishNote: 'Bu dosyayı proje klasörüne koy ve GitHub’a gönder; kullanıcı sitesi bu ayarlarla açılır.',
    helpHowTo: 'Nasıl kullanılır?',
    helpTips: 'İpuçları',
    // Kendi sınavını hazırla (Aşama 4)
    navCustom: 'Kendi sınavını hazırla',
    examTabStd: 'Standart sınav',
    examTabCustom: 'Kendi sınavını hazırla',
    cxName: 'Sınavın adı',
    cxCounts: 'Soru sayıları',
    cxIntervals: 'Aralıklar',
    cxQuickAll: 'Hepsi',
    cxQuickNone: 'Hiçbiri',
    cxQuickPerfect: 'Tam aralıklar',
    cxQuick36: "3'lü ve 6'lılar",
    cxQuick27: "2'li ve 7'liler",
    cxQuickTritone: 'Triton',
    cxChords: 'Akorlar',
    cxAlteredRule: '5 soruda en fazla 1 artmış/eksilmiş',
    cxInversions: 'Akor durumu',
    cxOrder: 'Sıra',
    cxOrderGrouped: 'Gruplu',
    cxOrderShuffled: 'Karışık',
    cxRegister: 'Ses aralığı',
    cxPlayback: 'Çalım biçimi',
    cxPlayHarmonic: 'Birlikte',
    cxPlayMelodic: 'Ayrı ayrı',
    cxPlayBoth: 'Önce ayrı, sonra birlikte',
    cxTime: 'Soru süresi',
    cxTimeNone: 'Yok',
    cxReplay: 'Tekrar çalma',
    cxSkip: 'Soru geçme',
    cxAllow: 'İzin var',
    cxDeny: 'Yok',
    cxReveal: 'Nota adlarının açılması',
    cxRevealAfter: 'Ses doğrulanınca',
    cxRevealEnd: 'Soru bitince',
    cxRevealSession: 'Sınav sonunda',
    cxRevealNever: 'Hiç',
    cxFeedback: 'Canlı geri bildirim',
    cxFeedbackOn: 'Açık',
    cxFeedbackOff: 'Kapalı (prova)',
    cxTolerance: 'Tolerans',
    cxTolLoose: 'Esnek ±30',
    cxTolDefault: 'Varsayılan ±20',
    cxTolStrict: 'Sıkı ±10',
    cxSustain: 'Tutma süresi',
    // Özel sınav: ezgi tekrarı (yalnız yeni tema; istek-4 B4)
    cxMelodyCount: 'Ezgi sayısı',
    cxMelodyLevel: 'Ezgi seviyesi',
    cxMelodyModes: 'Ezgi tonları',
    cxMelodyPlays: 'Ezgi kaç kez çalınsın',
    cxMelodyTempo: 'Ezgi temposu',
    cxMelodyRhythm: 'Ritim toleransı',
    cxRhythmCount: 'Ritim sayısı',
    cxRhythmLevel: 'Ritim seviyesi',
    cxRhythmPlays: 'Ritim kaç kez çalınsın',
    cxRhythmTempo: 'Ritim temposu',
    cxRhythmTol: 'Ritim toleransı (vurma)',
    cxRhythmLoose: 'Esnek',
    cxRhythmMid: 'Orta',
    cxRhythmStrict: 'Sıkı',
    btnCxStart: '▶ Bu sınavı başlat',
    btnCxSave: 'Kaydet',
    btnCxReset: 'Sıfırla',
    cxMyExams: 'Sınavlarım',
    cxEmptyList: 'Henüz kayıtlı sınav yok. Ayarları seçip “Kaydet”e basın.',
    btnCxRun: '▶ Başlat',
    btnCxEdit: 'Düzenle',
    btnCxCopy: 'Kopyala',
    btnCxDelete: 'Sil',
    btnCxConfirmDelete: 'Silinsin mi?',
    sumAnswersTitle: 'Sorular ve cevaplar',
    // Serbest çalışma: alıştırma dizileri (Aşama 5)
    practiceTabSingle: 'Tek soru',
    practiceTabDrill: 'Alıştırma',
    drKinds: 'Soru tipleri',
    drCount: 'Soru sayısı',
    drUntilStop: 'Ben durdurana kadar',
    drReveal: 'Cevabı göster',
    drRevealQuestion: 'Her sorudan sonra',
    drRevealEnd: 'Hepsi bitince',
    drRevealNever: 'Gösterme',
    drThisQuestion: 'Bu soru',
    btnDrillStart: '▶ Alıştırmayı başlat',
    btnDrillSkip: '⏭ Soruyu Geç',
    btnDrillStop: '■ Durdur',
    btnDrillAgain: '▶ Yeniden',
    panelDrillResult: 'Alıştırma sonucu',
    histAll: 'Hepsi',
    histExams: 'Sınav',
    histDrills: 'Alıştırma',
    tagDrill: 'Alıştırma',
    tagMelody: 'Ezgi',
    setTabEzgi: 'Ezgi',
    setTabRitim: 'Ritim',
    // Ezgi laboratuvarı (geliştirici sitesi, istek-5 Aşama 6)
    LAB: {
      nav: 'Laboratuvar',
      title: 'Ezgi laboratuvarı',
      genTitle: 'Üretilen ezgiler',
      genNote: 'Seviye, ton türü, ölçü ve tohum seç; gizli akorlar portenin altında. Beğenmediğin ezgiyi nedeniyle not al.',
      level: 'Seviye', mode: 'Ton', meter: 'Ölçü', meterAuto: 'Otomatik', seed: 'Tohum', speed: 'Hız',
      btnNewSeed: '⟳ Yeni tohum', btnPlay: '▶ Çal', btnStop: '■ Durdur', btnNote: '✎ Not al', btnRemove: 'Notu sil',
      notePlaceholder: 'Neden beğenmedin? (ör. 3. ölçüde sıçrama sert)',
      notesTitle: 'Notlar', btnDownloadNotes: '⤓ Notları indir (JSON)',
      meterNotInLevel: 'Bu ölçü seçili seviyede öğrenciye çıkmaz (yalnız deneme).',
      modeNotInLevel: 'Bu ton türü seçili seviyede öğrenciye çıkmaz; majör üretildi.',
      fellBack: 'Kurallar sağlanamadı, v1 ezgisi üretildi.',
      staffLabel: 'Ezginin portesi',
      repTitle: 'Repertuvar onayı',
      repNote: 'Bellekten yazıldı; dinleyip portede kontrol et. Yalnız onaylananlar öğrenciye çıkar (Do majör / La minör gösterilir; öğrenciye rastgele tonda).',
      filter: 'Göster', filterAll: 'Hepsi', filterPending: 'Bekleyen', filterApproved: 'Onaylı', filterFix: 'Düzeltme',
      groupHalk: 'halk / çocuk', groupKoral: 'Bach korali', groupKlasik: 'Klasik tema', notesWord: 'nota',
      status_pending: 'bekliyor', status_approved: 'onaylı', status_fix: 'düzeltme gerekli',
      btnApprove: '✓ Onayla', btnUnapprove: 'Onayı kaldır', btnFix: 'Düzeltme gerekli',
      fixPlaceholder: 'Düzeltme notu (ör. 2. ölçü 3. nota Re olmalı)',
      approvedCount: 'Onaylı: {n} / {total}',
      btnPublish: '⤓ Yayın ayarlarını indir',
      publishedNote: 'ayarlar.json indirildi ({n} onaylı kayıt). Proje köküne koy, npm test, kaydet ve gönder.',
      setTitle: 'Ayarlar',
      setNote: 'Karışım oranı ve Ezgi v2 kuralları; "Uygula" ile bu tarayıcıda, "Yayın ayarlarını indir" ile ayarlar.json\'a.',
      ratio: 'Gerçek eser oranı', intervalCredit: 'Aralık kredisi', sequenceP: 'Sekans olasılığı (orta)', v2Json: 'MELODY.V2 (JSON)',
      btnApply: 'Uygula', btnResetV2: 'Varsayılana dön', applied: 'Uygulandı.', notApplied: 'Uygulanmadı', jsonError: 'JSON hatalı',
    },
    resumeBackground: 'Uygulama arka plana geçtiği için durakladı; mikrofon ve ses durdu.',
    resumeAudio: 'Ses kapalı (askıda). Sesi açmak için dokun.',
    btnResumeGo: 'Devam et',
    btnAudioOn: 'Sesi aç',
    scTouchNote: 'Dokunmatik ekranda kısayollar yalnızca bağlı bir klavyeyle çalışır.',
    phoneHeadphones: 'Kulaklık takın: hoparlör sesi mikrofona karışır; sessiz modda ses kesilebilir.',
    // Klavye kısayolları (Aşama 6)
    setTabKeys: 'Kısayollar',
    scStart: 'Başlat',
    scPause: 'Duraklat / Devam',
    scReplay: 'Tekrar çal',
    scSkip: 'Soruyu geç',
    scEnd: 'Testi bitir / Durdur (iki kez)',
    scPlayNext: 'Sıradaki sesi çal',
    scView: 'Görünüm değiştir',
    scStaff: 'Porte aç/kapa (sınav)',
    scOctave: 'Oktav toleransı',
    scMenu: 'Menü',
    scSection: 'Bölüme git',
    scHelp: 'Kısayol listesi',
    scHelpTitle: 'Klavye kısayolları',
    scIntro: 'Tuş, klavyenizdeki karakterdir (Türkçe Q ve F klavyede de).',
    scHint: 'Kısayol',
    scPressKey: 'Bir tuşa basın… (Esc: vazgeç)',
    scConflict: 'Aynı tuş birden çok işleve atanmış',
    scEndConfirm: 'Bitirmek için 2 saniye içinde tekrar basın',
    btnScChange: 'Değiştir',
    btnScRemove: 'Kaldır',
    btnScDefault: 'Varsayılana dön',
    btnScCopy: 'Kısayolları kopyala',
    btnScResetAll: 'Tümünü varsayılana döndür',
    // Görünüm seçici ve sınavdaki porte anahtarı (Aşama 2)
    labelView: 'Görünüm',
    viewStaff: 'Porte',
    viewBoth: 'Porte + grafik',
    viewGraph: 'Grafik',
    toggleExamStaff: 'Porte',
    toggleExamStaffHint: 'Kapalı: yalnızca gösterge ve yönlendirme',
    // Yönlendirme cümleleri: çok kısa ve net (2–4 kelime), her durum için 2 söyleyiş; yön için ↑ / ↓.
    // Sırayla kullanılır, aynı cümle üst üste gelmez.
    COACH: {
      idle:      { a: 'Öneriler burada görünür' },
      quiet:     { a: 'Mikrofona yaklaşın', b: 'Biraz daha güçlü söyleyin' },
      unclear:   { a: 'Düz ve net bir “na”', b: 'Vibratosuz, sade söyleyin' },
      blind:     { a: 'Rahat ve düz tutun', b: 'Sabit bir “na” ile sürün' },
      octave:    { a: 'Oktav farklı', b: 'İlk sesin oktavında kalın' },
      octaveOff: { a: 'Oktav farklı', b: 'Yazılı oktavda söyleyin' },
      good:      { a: 'Tam yerinde, tutun', b: 'Çok iyi, böyle kalın' },
      low:       { a: 'Biraz yükseltin ↑', b: 'Hafifçe yukarı ↑' },
      high:      { a: 'Biraz alçaltın ↓', b: 'Hafifçe aşağı ↓' },
      farLow:    { a: 'Daha yukarı ↑↑', b: 'Epey pes, yükseltin ↑↑' },
      farHigh:   { a: 'Daha aşağı ↓↓', b: 'Epey tiz, alçaltın ↓↓' },
      unsteady:  { a: 'Sesi sabit tutun', b: 'Kaydırmadan tutun' },
    },
  },

  // ══ 11. HAZIR STANDARTLAR (Ayarlar panelinden seçilir) ══════════════
  PRESETS: {
    varsayilan: { label: 'Varsayılan · ±20 sent · 0,25 sn', values: {} },
    siki:       { label: 'Sıkı · ±10 sent · 0,5 sn',       values: { TOLERANCE_CENTS: 10, WARNING_CENTS: 25, SUSTAIN_TIME_MS: 500, SUSTAIN_DROPOUT_GRACE_MS: 0 } },
    esnek:      { label: 'Esnek (başlangıç) · ±30 sent · 0,2 sn', values: { TOLERANCE_CENTS: 30, WARNING_CENTS: 50, SUSTAIN_TIME_MS: 200 } },
    prova:      { label: 'Sınav provası · geri bildirim kapalı', values: { EXAM: { LIVE_FEEDBACK: false, REVEAL_NOTE_NAMES: 'end' } } },
  },
};

/** Koddaki varsayılanların dondurulmuş kopyası ("Varsayılana dön" ve özel ayar farkı için) */
export const DEFAULT_CONFIG = deepFreeze(deepClone(CONFIG));
