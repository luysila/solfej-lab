# Solfej Lab — proje notu (Claude Code bu dosyayı her oturumun başında okur)

Konservatuvar adayları ve besteciler için web tabanlı işitme eğitimi (solfej) uygulaması.
Kullanıcı sesleri dinler, en alttaki sesten başlayarak "na" hecesiyle sırayla söyler; uygulama mikrofondan
perdeyi ölçer, sesi tolerans içinde yeterince tutunca bir sonrakinin kilidini açar.

## İletişim
- Tüm yanıtlar, açıklamalar, arayüz metinleri ve kod yorumları **Türkçe** olmalı.
  İngilizce bir terim kullanmak gerekirse yanına kısa Türkçe karşılığını yaz.
- Kullanıcı müzisyen (solfej ve armoni bilgisi güçlü); yazılım kavramlarını sade anlat.
- Geliştirme ortamı: kullanıcı iki bilgisayarda çalışır — Windows 11 ve CachyOS (Arch tabanlı Linux).
  Komutlar ve betikler ikisinde de çalışmalı (yol ayırıcı, kabuk sözdizimi farklarına dikkat; mümkünse Node betiği yaz).
  Stüdyoda düşük gecikmeli bir ses kartı var; gerçek mikrofon testini kullanıcı yapar, sonucu sana anlatır.
- Satır sonları `.gitattributes` ile her yerde LF'ye sabitlendi.

## Çalıştırma
- `npm run serve` → http://localhost:8000 (`scripts/serve.mjs`, yalnızca Node; Python gerekmez; `PORT` ile port değişir)
  Kullanıcı sitesi http://localhost:8000/ · geliştirici sitesi http://localhost:8000/gelistirici/ (bkz. "İki site ve yayın ayarları")
  (mikrofon için https ya da localhost şart; dosyayı file:// ile açmak çalışmaz)
- Hata ayıklama: `http://localhost:8000/?debug` → `window.__dbg`; aynı soru seti için `?seed=123`
- Konsol API'si (yalnız geliştirici sitesinde): `solfejLab.setConfig({...})`, `solfejLab.resetConfig()`, `solfejLab.generateSession(42)`

## Testler
- `npm test` → birim testleri (Node 18+, ek paket gerekmez). Her değişiklikten sonra çalıştır; hepsi geçmeli.
- `npm run e2e` → (A–M geliştirici sitesinde; A tam sınav ve K alıştırma kullanıcı sitesinde de, FAST ayarlar.json ile; N iki siteyi karşılaştırır) gerçek Chromium + "sanal şarkıcı" (hedefi +9 sent tiz söyleyen osilatör) ile uçtan uca test.
  Önce bir kez `npm install` ve `npx playwright install chromium`. Ekran görüntüleri `tests/.screenshots/`.
- Birim testleri `js/pure.js` ve `js/config.js`'i doğrudan içe aktarır (ayrı bir çıkarma adımı yok).
  Ayrıca `index.html`'deki sürüm etiketinin ve import map'in (içe aktarma haritası) tutarlı olduğunu,
  `gelistirici/index.html`'in güncel olduğunu ve kökteki `ayarlar.json`'un geçerli olduğunu denetler.
- e2e ayrıca: Y yeni tema denetimleri; Z kullanıcı sitesinin (klasik) "parmak izi": her bölümde görünen öğelerin yeri, rengi,
  yazı tipi ve yazısı `tests/klasik-izi.json`'daki kayıtla karşılaştırılır (işletim sistemine göre; o sistemde kayıt yoksa oluşturulur).
  Klasik görünümü bilerek değiştirirsen: `KLASIK_IZI=yaz npm run e2e` (ayrıntı `tests/.screenshots/klasik-izi/`).
  `ONLY=S npm run e2e` yeni temanın ekran görüntülerini `docs/tasarim/sonuc/`'a yazar (yazı tipleri ağdan).
  `ONLY=V npm run e2e` istek-6 ritim ekran görüntüleri (kurulum, vurma, sonuç; açık/koyu × masaüstü/telefon) → `docs/tasarim/sonuc-4/`.
  `ONLY=T npm run e2e` istek-4 ekran görüntüleri (açık/koyu × masaüstü/tablet/telefon; tek ses, sınav, ezgi) → `docs/tasarim/sonuc-2/`.
- e2e depodaki `ayarlar.json`'u okumaz: her sayfa boş `{}` yayın ayarıyla açılır (senaryo `published` ile kendi dosyasını verir).
  Yayın ayarları değişince uçtan uca beklentiler bozulmaz; depodaki dosyayı birim testi denetler.
- Uçtan uca test `?seed=4242` ile sabit bir soru seti kullanır; soru üreticisini bilerek değiştirirsen
  beklenen değerleri (puan, soru tipleri) de güncelle.

## Yayın ve ortak çalışma
- Site GitHub Pages'te: https://luysila.github.io/solfej-lab/ (depo: https://github.com/luysila/solfej-lab,
  `main` dalının kökünden yayın; `.nojekyll` dosyalar olduğu gibi yayınlansın diye var). `main`'e her gönderim siteyi günceller.
- Her oturumda ilk iş `git pull` ile son hâli al. Kaydedilmemiş değişiklik varsa çekmeden önce kullanıcıya sor.
- Bir iş bitince `npm test` çalıştır; geçerse kaydetmeyi (commit) ve göndermeyi (push) öner.
- Önemli kararları bu dosyaya yaz: konuşma geçmişi başka bilgisayara geçmez, ortak bilgi yalnızca depoda kalır.
- Kayıtlarda kişisel e-posta değil GitHub noreply adresi kullanılır:
  `luysila` · `347091712+luysila@users.noreply.github.com`. Yeni bir bilgisayarda depoyu klonlayınca
  `git config user.name` / `git config user.email` ile bunu ayarla (ya da kullanıcıya hatırlat).

## Mimari (derleme adımı yok, çerçeve yok: tarayıcı ES modüllerini doğrudan yükler)
**Eski istemlerde ve docs/ içindeki belgelerde "tek dosya (index.html)" ya da "PURE bölümü" geçiyorsa bunu bu dosya
düzeni olarak anla (PURE = `js/pure.js`); "Yer:" satırlarındaki fonksiyon ve bölüm adlarını ilgili dosyalarda ara.**

| Dosya | İçerik |
|---|---|
| `index.html` | Yalnızca sayfa iskeleti (HTML, bütün `id`'ler): üst çubuk + menü, bölümler (`main > .section`), çalışma alanı (`#workspace`), lisans satırı; `css/style.css`, import map, `js/app.js`; file:// uyarısı |
| `gelistirici/index.html` | **Üretilir, elle değiştirilmez** (`npm run build`, `scripts/build-dev.mjs`): kökteki index.html'in kopyası; yollar `../js`, `../css`, `noindex`, `SOLFEJ_APP_MODE = 'gelistirici'` |
| `ayarlar.json` | Yayın ayarları (DEFAULT_CONFIG'ten farklı olanlar; başta `{}`). Geliştirici sitesinden indirilir |
| `css/tema-yeni.css` | Yeni tema: bütün kurallar `html[data-theme="yeni"]` altında (klasikte etkisiz); bölümler Aşama 1–6 |
| `css/style.css` | Bütün tasarım; renkler en üstte `:root` değişkenlerinde; bölümler `/* ── … ── */` başlıklarıyla |
| `js/config.js` | `APP_MODE` / `IS_DEV`, `storageKey` (geliştirici öneki), `PUBLISHED_CONFIG_FILE` · **0)** `CONFIG` (TOLERANCE_CENTS, SUSTAIN_TIME_MS, QUESTION_COUNTS, REGISTER, CHORD_RULES, EXAM, SCORING, ANALYSIS, PITCH, AUDIO, UI, HISTORY, LIBS, TEXTS, PRESETS) ve dondurulmuş `DEFAULT_CONFIG`. En sık değişecek dosya |
| `js/pure.js` | **1)** Saf mantık (DOM ve Web Audio yok): yardımcılar, nota teorisi (`buildNotes`, çevrim: `invertTones`, `INVERSIONS`), soru üreticisi (`generateSession`, `planTriads`, `planIntervals`, `pickVoicing`, `pickInversion`, `orderForSinging`), çalım planı (`playbackPlan`), porte konumu (`makeStaffMap`, `semitoneNeighbors`), `compareToTarget`, `YinDetector`, `MedianFilter`, `SustainTracker`, yönlendirme (`CoachWindow`, `coachMessage`), durum makinesi (`S`, `ALLOWED`, `createMachine`), `Exercise`, `ExamSession`, `computeDiagnostics` + `buildAdvice`, `makeHistoryEntry`, özel sınav (`defaultCustomExam`, `normalizeCustomExam`, `validateCustomExam`, `customExamToConfig`, `estimateExamMinutes`), `validateConfig`, `sanitizeOverrides`, `pickOverrides` (kişisel ayar süzgeci), `resolvePublished` (ayarlar.json denetimi), `textLeaves` |
| `js/audio.js` | **2)** Kütüphane yükleyici (`loadScriptGlobal`, `loadPitchy`) · **3)** ses motoru: tek AudioContext, Tone.js piyano (`preparePiano`), yedek sentez, `playHarmonic`, `playMelodic` |
| `js/mic.js` | **4)** Mikrofon (`startMic`, getUserMedia işlemsiz) ve algılayıcı kurulumu (`setupDetector`: YIN / pitchy-MPM); `settings` (oktav toleransı, gürültü eşiği, giriş) |
| `js/ui.js` | **5)** Arayüz: `ui` (DOM bağlantıları), paylaşılan durum (`mode`, `session`, `exercise`, `fsm`, `tracker`…), nota kutuları (`buildNoteBoxes`, `onNoteBoxPlay`), `renderAll` / `renderStatus`, ilerleme şeridi, çipler, dikey akort aleti, yönlendirme satırı (`setCoach`) |
| `js/staff.js` | Perde grafiği (`setupContour`, `pushContour`, `drawContour`), porte görünümü (`drawStaffContour`, anahtar/nota başı çizimi), VexFlow paneli (`setStaffEnabled`, `drawStaff`) |
| `js/summary.js` | Teşhis ekranı (`renderSummary`) ve "Önceki testlerim" (`renderHistory`, localStorage) |
| `js/settings.js` | Arayüz adları (`T`, `applyTexts`, sayfada düzenleme), ayarlar paneli (`SETTINGS_SCHEMA`, `buildField`), kalıcılık (`savePrefs`, `applyOverrides`, `onConfigChanged`, `storageGet/Set/Remove`); iki site: `USER_TABS`, `PERSONAL_PATHS`, yayın ayarları (`loadPublishedConfig`, `baseConfig`, `onPublishDownload`, `onPublishLoad`) |
| `js/custom.js` | "Kendi sınavını hazırla" (Sınav bölümünün ikinci alt sekmesi, `#kendi-sinavim`): kompakt pencere (`buildCustomUI`, `renderCustom`), "Sınavlarım" (`solfejlab.exams.v1`, en fazla 30), alt sekme (`setExamTab`, `renderExamPanel`) |
| `js/drill.js` | Serbest çalışma "Alıştırma" alt sekmesi: kurulum çipleri (`buildDrillUI`, `renderDrill`), sekme (`setPracticeTab`, `renderPracticePanel`), sonuç listesi (`showDrillResult`); başlatma `app.js` → `onStartDrill` |
| `js/nav.js` | Bölümler ve menü: `showSection`, `goSection`, adres çubuğu (`SECTIONS`), geri tuşu, son bölüm (`solfejlab.ui.v1`), menü aç/kapa; bölüm değişince `pauseFlow` |
| `js/yeni.js` | Yeni tema davranışları: ana ekran (`isHome`, `homeDrillDef`), "Önceki testlerim" paneli (`toggleHistoryPop`, `renderHistoryPop`), yerleşim ve yan panel (`placeYeniLayout`, `openDrawer`), zorlanılan konular (`loadWeak`, `recordWeak`, `renderWeakLine`, `onWeakPractice`) |
| `js/duzen.js` | Yeni tema düzeni (istek-4 A1): panel ve porte tutamakları (`bindPanelResizer`, `bindStaffResizer`), `applyLayout` (CSS değişkenleri, kart sırası), Ayarlar → Görünüm → Düzen (`buildLayoutIntro`), geliştirici düzenleme modu (`setEditMode`, `bindReorder`); kişisel düzen `solfejlab.layout.v1` |
| `js/tanilama.js` | Geliştirici sitesi "Algılama tanılama" paneli (istek-4 A5): `bindDiag`, `diagRecord` (measureStep çağırır), `DiagWindow` özeti, "Tanılama kaydını indir" (yalnız sayılar, JSON) |
| `js/ezgi.js` | Ezgi tekrarı (istek-4 B4; yalnız yeni tema): #ezgi bölümü (kurulum çipleri, `startPractice`), sınavın sonundaki ezgi bölümü (`startExamPart`, `abortExamPart`), akış (`playPhase`, `afterPlay`, `listen`, `melodyFrame` ← measureStep, `finishMelody`), sonuç ve porte (`renderResult`, `drawMelodyStaff`) |
| `js/ezgi-lab.js` | Geliştirici sitesi "Ezgi laboratuvarı" (#ezgi-lab; istek-7 Aşama 9'da sadeleşti): yalnız üretilen ezgiler (seviye, ton, ölçü, tohum, "Ezgi üret", porte + gizli akorlar, çal, "Yeni tohum"); son seçimler `solfejlab.lab.v1` |
| `js/ritim.js` | Ritim tekrarı (istek-6; yeni tema + `RHYTHM.ENABLED`): #ritim bölümü (seviye, sayı; `startPractice`), sınavın sonundaki ritim bölümü (`startExamPart`, `abortExamPart`), akış (`playPhase`, `listen`, `onTap`, `finishTaps`), Vur alanı ve klavye (Boşluk / Enter), sonuç (ritim portesi + zaman çizelgesi) |
| `js/worklet/olcum.js` | AudioWorklet işlemcisi (import map dışında; `attachWorklet` yükler): her `PITCH.WORKLET_HOP` örnekte bir parçayı ana iş parçacığına yollar |
| `js/app.js` | Giriş noktası: **6)** `onStateChange` · **7)** ana döngü `frame` · **8)** `bindEvents`, `init`, `window.solfejLab`, `?debug` → `window.__dbg` |

- Modüller birbirini adla içe aktarır (`import { … } from './ui.js'`); okunan değişken her zaman günceldir.
  Başka modülün `let` değişkenine doğrudan atama yapılamaz: sahibi modül bir atayıcı açar
  (ör. `assignSession(x)`, `assignExercise(x)`; dosyaların sonunda "Başka modüllerin değiştirdiği paylaşılan değişkenler").
- Yükleme sırası: `config.js` ve `pure.js` en önce değerlendirilir; diğer modüllerin üst düzeyinde (fonksiyon dışında)
  yalnızca bu ikisinden gelen değerler kullanılır, başlatma `app.js`'teki `init()` ile yapılır.
- Sürüm etiketi: `index.html`'deki `?v=…` etiketleri ve import map tek yerden `npm run stamp` ile yenilenir
  (`scripts/stamp.mjs`). `css/` ya da `js/` değiştiyse göndermeden önce çalıştır; yeni modül eklersen de çalıştır.
  stamp sonunda `gelistirici/index.html`'i de üretir. Yalnız `index.html`'i değiştirdiysen `npm run build` yeter.

Akış: IDLE → PLAYING → LISTENING → VERIFIED → (LISTENING …) → COMPLETE → sıradaki soru PLAYING … → SUMMARY.
Yalnızca `ALLOWED` tablosundaki geçişler serbesttir.

## Kurallar
- **Dosyayı baştan yazma. Yalnızca gereken yerleri düzenle; iş bitince değiştirdiğin fonksiyonları ve satır aralıklarını listele.**
- Mevcut davranışı bozma; yeni özellikleri var olan yapının üzerine ekle.
  Kod yukarıdaki dosya düzeninde durur: yeni kodu ilgili dosyaya koy, yalnızca o dosyayı oku ve değiştir.
  Kullanıcı istemedikçe dosyaları yeniden düzenleme, derleme adımı ekleme ya da bir çerçeveye (React vb.) taşıma.
- Yeni her ayar: `CONFIG`'e (açıklayıcı yorumla), gerekiyorsa `SETTINGS_SCHEMA`'ya (panel) ve `validateConfig`'e (sınırlar).
- `js/pure.js` (ve `js/config.js`) DOM'a ve Web Audio'ya dokunmaz; Node'da test edilebilir kalır.
- Puanlama ham (yumuşatılmamış) perdeyle yapılır; ibre yumuşatması yalnızca görseldir.
- Dış kütüphaneler sürümü sabitlenmiş CDN adresleriyle ve yedek adresle yüklenir; yüklenemezse uygulama çalışmaya devam etmeli.
- Kullanıcı verisi yalnızca tarayıcıda (geliştirici sitesinde `solfejlab.dev.` önekiyle): `solfejlab.history.v1`, `solfejlab.config.v1`, `solfejlab.prefs.v1`,
  `solfejlab.ui.v1` (arayüz durumu: son bölüm, görünüm seçimleri), `solfejlab.exams.v1` (kayıtlı özel sınavlar),
  `solfejlab.zayif.v1` (yeni tema: zorlanılan konular), `solfejlab.layout.v1` (yeni tema: kişisel düzen),
  `solfejlab.boot.v1` (yeni tema: açılışta tema ve renk modu).
  Kayıt biçimini değiştirirsen anahtarın sürüm numarasını artır.
- Nota yazımı harf adımı + yarım sesle yapılır (D♭ majör = D♭–F–A♭); çift diyez/bemolden kaçınılır.
- Dışarıdan gelen metinler (içe aktarılan JSON vb.) DOM'a `textContent` ile yazılır, `innerHTML` ile değil.

## Verilmiş kararlar (değiştirmeden önce kullanıcıya sor)
- pitchy kütüphanesinde YIN yok (MPM kullanıyor). YIN dosyaya yazıldı ve varsayılan; uyarlamalı eşik
  (`PITCH.YIN_ADAPTIVE_K = 0.95`) baskın üst harmonikli ünlülerde oktav yukarı hatasını azaltır.
- Oktav toleransı varsayılanı `'free'` (her ses kendi oktavına katlanır). Oktav aralığı sorularında otomatik
  `'anchored'`: ilk sesin oktavı, tutma sırasındaki karelerin çoğunluk oyuyla belirlenir.
- Tutma (sustain) bant dışına çıkınca sıfırlanır; yalnızca algılama kopmalarına 60 ms pay var (`SUSTAIN_DROPOUT_GRACE_MS`).
- Sınavda nota adları ses doğrulanınca açılır (`EXAM.REVEAL_NOTE_NAMES = 'after'`).
- 5'li akor kuralı: her 5 soruluk sette en fazla 1 artmış/eksilmiş, en az 1 majör + 1 minör.
- **Çevrim akorları** (Aşama 3): üç ses soruları temel durum, 1. çevrim (6; basta 3'lü), 2. çevrim (6/4; basta 5'li).
  Çevrim, alttaki sesler bir oktav yukarı taşınarak üretilir (`invertTones`); yazım harf adımı + yarım sesle (Do majör 1. çevrim = Mi–Sol–Do).
  Ağırlık `CHORD_RULES.INVERSIONS` (varsayılan temel 2 · 1. çevrim 1 · 2. çevrim 1). Artmış akor simetrik olduğu için varsayılan
  olarak yalnız temel durumda (`AUGMENTED_INVERSIONS`). Akor çevrilmiş hâliyle register'a sığar; tekrar etmeme anahtarı çevrimi içerir.
  Başlık: "C Majör · 1. çevrim (6) · E4–G4–C5". Teşhiste üç ses duruma göre de ayrılır (`byInversion`).
- **Söyleme sırası en alttaki (bas) sesten yukarı** (eski "kökten başlayarak" kararının yerine; temel durumda yine kök).
  `SING_ORDER: 'root'` ile kökten başlanır. Nota kutularında roller (Kök, 3'lü, 5'li) görünmeye devam eder.
- **Porte + perde grafiği tek görünüm** (canvas, VexFlow'a bağlı değil): sol ve fa anahtarlı çift porte, ortada Do4.
  Perde konumu nota yazımına göre: hedef sesin tam perdesi o notanın nota başının ortasından geçer
  (Re majörde Fa♯ → Fa'nın yeri, ♯ ile); ara perdeler komşu nota konumları arasında orantılı. Dönüşüm `js/pure.js`'te (`makeStaffMap`).
  Oktav toleransı açıkken çizgi, puanlamadaki gibi hedefin oktavına katlanmış perdeyle çizilir.
  Görünüm seçici (Aşama 2; eski "Portede göster" anahtarının yerine): "Porte" (yalnız porte: hedef ve canlı nota başı,
  akan çizgi yok) · "Porte + grafik" (varsayılan, `UI.VIEW_MODE`) · "Grafik" (sent grafiği). Sınav ve Serbest çalışma için
  ayrı hatırlanır (`solfejlab.ui.v1` → `viewMode`); eski `prefs.staffView` bir kez çevrilir. Sınavda ayrıca "Porte" anahtarı:
  kapalıyken porte/grafik gizli, dikey gösterge ve yönlendirme kalır. Ayrı VexFlow paneli varsayılan gizli (`CONFIG.UI`).
  Sınavda nota başları ve hedef kılavuz çizgisi `EXAM.REVEAL_NOTE_NAMES`'e uyar; `EXAM.LIVE_FEEDBACK` kapalıysa canlı çizgi yok.
- **Dikey akort aleti**: aşağı pes, yukarı tiz; ölçek ±100 sent (uçlar tam komşu yarım seslere denk gelir).
  Ortada hedefin adı, uçlarda bir yarım ses aşağı/yukarı notanın adı; sınavda hedef açılmadıysa yalnızca "pes"/"tiz".
  Yerleşim: porte solda ve geniş, gösterge sağda, aynı yükseklikte (telefonda da yan yana).
- **Canlı nota başı**: okunan ses portede dolu nota başı; tolerans içinde yeşil, dışında kırmızı (çizgi de aynı renk).
  "Sınırdayken sarı" seçeneği var, varsayılan kapalı.
- **Yönlendirme panik yaratmaz**: anlık değişen uyarı yazısı yok (renk ve gösterge anlık kalır). Sözlü yönlendirme
  `UI.COACH_INTERVAL_MS` (5000) aralıkla, son aralığın özetinden tek sakin cümle; aynı cümle üst üste gelmez;
  yeni seste özet sıfırlanır. `LIVE_FEEDBACK` kapalıysa pes/tiz yönü söylenmez, yalnızca teknik uyarılar.
  Aşama 2: cümleler çok kısa (2–4 kelime, her durumda 2 söyleyiş; yön için ↑ / ↓, uzaksa ↑↑ / ↓↓); yazı büyük ve kalın
  (`UI.COACH_FONT_PX`, varsayılan 20 px, telefonda 2 px küçük; Ayarlar → Görünüm).
- **Arayüz adları `CONFIG.TEXTS`'te**: panel başlıkları, sekmeler, düğmeler, gösterge etiketleri, yönlendirme cümleleri.
  Ayarlarda "Arayüz adları" grubu kendiliğinden üretilir; "Adları sayfada düzenle" ile yerinde düzenlenir;
  "Adları kopyala" değişenleri JSON olarak verir. Ad boş olamaz, en fazla 80 karakter.
- **Bölüm bölüm sayfa** (docs/istek-2.md, Aşama 1): üst çubukta uygulama adı + "Menü" (yukarıdan açılan dikey liste;
  seçince / dışarı tıklayınca / Esc ile kapanır), sağda mikrofon ve ses simgeleri. Aynı anda tek bölüm: Ana sayfa · Sınav ·
  Serbest çalışma · Önceki testlerim · Ayarlar · Yardım. Adres: #ana-sayfa, #sinav, #kendi-sinavim, #serbest, #gecmis, #ayarlar,
  #yardim (geri tuşu çalışır); ilk açılışta Ana sayfa, sonra son kullanılan bölüm. Sınav ve Serbest çalışma tek çalışma alanını
  (`#workspace`) paylaşır, alan `setMode` ile bölüme taşınır. Sınav sürerken Serbest çalışma bölümü yalnızca uyarı gösterir.
  Ayarlar sekmeli (Standart sınav · Ses ve algılama · Görünüm · Arayüz adları · Gelişmiş); form tek parça kalır.
  Salamander atfı her bölümün altındaki `.attrib` satırında. Bütün renkler `css/style.css` `:root`'ta (canvas renkleri de oradan okunur).
- **Duraklat / Devam**: bekleyen zamanlayıcılar iptal, ses susar, ölçüm ve soru süresi durur; durum makinesi yerinde bekler.
  Devam: çalım yarıda kaldıysa yeniden çalınır (tekrar sayılmaz), doğrulama / soru sonu bekliyorsa sürer.
  Çalışma alanından başka bölüme geçince kendiliğinden duraklar; geri dönünce kendiliğinden sürmez ("Devam" gerekir).
- **Kendi sınavını hazırla** (Aşama 4): Sınav bölümünde "Standart sınav" · "Kendi sınavını hazırla" alt sekmeleri; menü ve
  ana sayfadaki kutucuk doğrudan #kendi-sinavim'i açar. Kompakt pencere: artı/eksi sayılar, seçim çipleri, canlı özet
  ("15 soru · yaklaşık 8 dk"), hatalıysa başlat kapalı ve neden yazılı. Özel sınav ayarı **yalnız o oturuma** uygulanır:
  `ExamSession.cfg` (`customExamToConfig`), sınav akışı `activeCfg()` ile okur; genel CONFIG değişmez. "5 soruda en fazla 1
  artmış/eksilmiş" kuralı açılıp kapanır; yalnız artmış/eksilmiş seçilince hepsi bu tiplerden gelir. Nota adları için yeni seçenek
  `REVEAL_NOTE_NAMES: 'session'` (sınav sonunda): soru sırasında gizli, teşhis ekranındaki "Sorular ve cevaplar" listesinde açık.
  Teşhis ekranındaki "Yeni Test" biten sınavın aynısını başlatır; standart sekmedeki başlat düğmesi hep standart sınavı.
  Geçmiş kaydına sınavın adı (`name`) eklenir; eski kayıtlar olduğu gibi okunur.
- **Alıştırma dizileri** (Aşama 5): Serbest çalışmada "Tek soru" (kök, oktav, tip, durum) · "Alıştırma" (rastgele dizi).
  Alıştırma sınav altyapısını kullanır: `ExamSession` + `session.drill` (tanım); `isExam()` / `isDrill()` / `drillActive()`
  sınavla alıştırmayı ayırır (`examActive()` artık yalnız sınav). Soru sayısı ya da "Ben durdurana kadar" (sorular
  `PRACTICE.DRILL_CHUNK` kadarlık parçalarla üretilir, `appendQuestions`). Cevap: her sorudan sonra (`REVEAL 'end'`) ·
  hepsi bitince (`'session'`) · gösterme (`'never'`); soru sonunda "Bu soru: C Majör · 1. çevrim (6) ✓". Tolerans, tutma
  süresi, register genel ayardan; canlı geri bildirim açık, tekrar/geçme serbest. Nota kutusuna tıklamak alıştırmada ipucu.
  Bitince ya da "Durdur"da sonuç listesi (`PRACTICE.SHOW_RESULTS`); geçmişe `mode: 'drill'` ve "Alıştırma" etiketiyle kayıt
  (`PRACTICE.SAVE_HISTORY`); "Önceki testlerim"de Hepsi · Sınav · Alıştırma süzgeci. Son kurulum `solfejlab.ui.v1` → `drill`.

- **Klavye kısayolları** (Aşama 6, `js/keys.js`; eşleme `matchShortcut` `js/pure.js`'te): tuş, ürettiği karakterle eşlenir
  (`e.key`; Türkçe Q/F klavyede etiket). `CONFIG.SHORTCUTS` geçici varsayılanlar: Enter başlat · Boşluk duraklat/devam · R tekrar ·
  N geç · B bitir (`SHORTCUT_END_CONFIRM_MS` içinde iki kez) · S sıradaki ses · V görünüm · P porte · O oktav · M menü · 1–6 bölümler · ? liste.
  Yazı kutularında, ad düzenlerken ve tuş atarken çalışmaz; odak düğmedeyken Enter/Boşluk düğmenin kendisi. Kısayol işlevi
  ilgili düğmeye tıklar (aynı kurallar). Ayarlar → Kısayollar: Değiştir / Kaldır / Varsayılana dön, çakışma uyarısı, kopyala
  (özel ayar olarak `solfejlab.config.v1`).
- **Telefon ve tablet** (Aşama 7): telefonda (≤600 px) tek sütun; ana düğmeler (`.mainbar`) altta sabit çubukta, sığmazsa
  iki satır. Dokunmatik geniş ekranda (`pointer: coarse`, ≥740 px) iki sütun: solda kontroller ve okunacak sesler, sağda
  akort paneli (masaüstü düzeni değişmez). Güvenli alan payları (`env(safe-area-inset-*)`), dokunmatikte en az 44 px dokunma
  alanı, giriş kutularında 16 px yazı, `touch-action: manipulation`, fareye özgü etkiler yalnız `(hover: hover)`.
  Ses: ilk dokunuşta `unlockAudio` (AudioContext + sessiz örnek + Tone.start); mikrofon açılınca `navigator.audioSession`
  'play-and-record' (destek varsa); telefonda bir kez kulaklık uyarısı. Çalışma sırasında Screen Wake Lock (`keepAwake`);
  arka plana geçince (`visibilitychange`, `pagehide`) kendiliğinden duraklar. Görünmeyen porte çizilmez; piksel oranı en fazla 2.
  Testler: e2e M (iPhone 13, Pixel 7, iPad; ayrıca WebKit yerleşim testi; ekran görüntüleri `tests/.screenshots/m-*.png`).
  Mobil düzeltmeler: kırılma noktaları telefon ≤600 · tablet 601–1024 · masaüstü >1024 (`--gutter` kenar boşluğu 16 / 20 / 12 px);
  viewport'ta yakınlaştırma serbest. Arka plana geçince (`bgPaused`) dönüşte durum mesajı + "Devam et" (`#resumeBanner`,
  `refreshResumeBanner`): ses ve mikrofon yeniden açılarak sürer; arka planda kopan mikrofon oturumu silmez. Çalışma sürerken
  ses bağlamı askıdaysa "Sesi açmak için dokun" + "Sesi aç". Telefonda (dokunmatik, kısa kenar ≤600 px) görünüm varsayılanı
  `UI.VIEW_MODE_MOBILE` ('staff'). Mikrofon izni reddinde iOS / Android'e göre yol tarifi (`explainError`). Kısayollar
  sekmesinde dokunmatikte kısa uyarı. Tuval: CSS boyutu × devicePixelRatio; resize, döndürme ve piksel oranı değişince yeniden ölçülür.
  e2e M ayrıca iPhone 13 ve iPad 820×1180 dikey/yatay + döndürme (öğe düzeyinde taşma, tuval çözünürlüğü) denetler.

## İki site ve yayın ayarları
Aynı koddan iki site; ikisi de aynı `js/` ve `css/` dosyalarını yükler (kod değişikliği ikisine birden yansır).
- **Kullanıcı sitesi**: `index.html` → https://luysila.github.io/solfej-lab/
- **Geliştirici sitesi**: `gelistirici/index.html` → https://luysila.github.io/solfej-lab/gelistirici/
  (kullanıcı sitesinde bağlantısı yok; `noindex`, yani arama motorları listelemez. Adresi bilen açabilir, gizli değildir.)
- **Sayfa nasıl üretilir**: `gelistirici/index.html` elle yazılmaz. `scripts/build-dev.mjs` kökteki index.html'i kopyalar;
  yolları `../`'ya çevirir, `noindex` ve modlardan önce `window.SOLFEJ_APP_MODE = 'gelistirici'` satırını ekler.
  Neden bu yol: iki HTML hiç ayrışmaz, sayfa ek bir yükleme yapmadan anında açılır; birim testi kopyanın güncel olduğunu denetler.
  `index.html`'i değiştirince `npm run build` (ya da `npm run stamp`).
- **Mod**: `js/config.js` → `APP_MODE` ('kullanici' | 'gelistirici'), `IS_DEV`. Belge kökünde `data-app-mode`.
- **Ayar katmanları** (açılışta, `init` → `loadPublishedConfig`): `DEFAULT_CONFIG` → `ayarlar.json` (temel, `baseConfig()`)
  → tarayıcıdaki kişisel ayarlar (`configOverrides`, temele göre fark). ayarlar.json `resolvePublished` → `validateConfig`'ten
  geçer; yoksa, bozuksa ya da geçersizse hiçbiri uygulanmaz, varsayılanlarla sürer ve konsola `[ayarlar.json]` uyarısı yazar.
  "Varsayılana dön" (ayarlar ve kısayollar) temele, yani yayındaki ayarlara döner.
- **Hangi sekme hangi sitede**:

  | Ayarlar sekmesi | Kullanıcı | Geliştirici |
  |---|---|---|
  | Standart sınav | – | ✓ |
  | Ses ve algılama | ✓ | ✓ |
  | Görünüm | ✓ | ✓ |
  | Arayüz adları (sayfada düzenleme, "Adları kopyala") | – | ✓ |
  | Kısayollar | ✓ ("Kısayolları kopyala" yok) | ✓ |
  | Gelişmiş (JSON) | – | ✓ |

  Kullanıcı sitesinde ayrıca yok: "Özel ayarlar etkin" çipi, `window.solfejLab`, "GELİŞTİRİCİ MODU" şeridi, yayın düğmeleri.
  `?debug` → `window.__dbg` iki sitede de çalışır (uçtan uca testler kullanıcı sitesinde de buna dayanır).
  Kullanıcıda saklanabilen kişisel ayarlar yalnızca `PERSONAL_PATHS` (`js/settings.js`): Ses ve algılama ile Görünüm
  sekmelerindeki alanlar ve `SHORTCUTS`; tarayıcıda kalmış başka bir ayar (ör. eski sürümden tolerans) sessizce yok sayılır
  (`pickOverrides`). Yeni ayarı kullanıcıya açmak için onu bu sekmelerden birine koy.
- **Tarayıcı hafızası**: iki site aynı adreste olduğu için localStorage'ı paylaşır. Geliştirici sitesi `solfejlab.` ile
  başlayan her anahtarı `solfejlab.dev.` önekiyle kullanır (`storageKey`; `storageGet/Set/Remove` içinden), ör.
  `solfejlab.dev.history.v1`. Kullanıcının test geçmişi ve tercihleri karışmaz.
- **Ayar nasıl yayınlanır** (adım adım):
  1. Geliştirici sitesini aç (yerelde http://localhost:8000/gelistirici/ ya da yayındaki adres), **Ayarlar**'a git.
  2. İstersen önce **Yayındaki ayarları yükle**: panel o anki ayarlar.json'la başlar. Bu tarayıcıda yaptığın değişiklikler
     silindiği için, kaydedilmemiş değişiklik varsa düğmeye iki kez basman gerekir.
  3. Ayarları değiştir, **Kaydet ve uygula** (adlar ve kısayollar kendiliğinden kaydedilir). Siteyi deneyerek kontrol et.
  4. **Yayın ayarlarını indir** → `ayarlar.json` iner (yalnız DEFAULT_CONFIG'ten farklı olan ayarlar).
  5. İnen dosyayı proje klasörünün köküne koy (eskisinin yerine), `npm test` çalıştır (dosyayı denetler).
  6. Kaydet (commit) ve GitHub'a gönder (push). Birkaç dakika içinde kullanıcı sitesi bu ayarlarla açılır
     (dosya `cache: 'no-cache'` ile okunur). Kişisel ayar yapmamış kullanıcılar değişikliği hemen görür.
  Bir ayar herkes için kalıcı varsayılan olacaksa onu `js/config.js`'e yazmak da mümkün; ayarlar.json kod değiştirmeden yayın içindir.

## Yeni tema (docs/istek-yeni-tema.md)
- Bütün değişiklikler tek ayara bağlı: `CONFIG.UI.THEME` ('klasik' varsayılan | 'yeni'). Kodda davranış farkı yalnız
  `isYeniTema()` (js/pure.js) ile sorulur; görünüm farkı `css/tema-yeni.css`'te (`<html data-theme>`, `applyTheme` js/ui.js).
  Yalnız yeni temada görünen öğeler `.only-yeni` sınıfıyla (klasikte style.css gizler). Öğeler kopyalanmaz: yeni temada
  ses ayarları, seçenek panelleri ve bölüm listesi yerinden taşınır (`placeYeniLayout`), klasikte özgün yerine döner.
- Kullanıcı sitesi temayı yalnız `ayarlar.json`'dan alır (UI.THEME kişisel ayar değildir). ayarlar.json'da tema yokken kullanıcı
  sitesi bugünkü hâliyle aynı kalır (e2e Z). Geliştirici sitesinde varsayılan 'yeni' (`setPublished`); Ayarlar → Görünüm →
  "Yeni tema" anahtarı klasikle karşılaştırmak için. Geliştiricide "Varsayılana dön" da yeni temaya döner.
- Aşama 1 sadeleştirme: Hz/sent sayıları yok, dikey gösterge yok, porte varsayılan kapalı ("Porteyi göster" başlıkta; P kısayolu),
  teknik çipler kullanıcıya gizli, uzun açıklamalar yerine tek kısa cümle, lisans atfı Yardım → "Hakkında ve lisanslar".
- Aşama 2 ana ekran: #ana-sayfa = tek ses çalışması (Serbest çalışma bölümü, `<html data-home>`); "▶ Çal" tek seslerden
  "durdurana kadar" alıştırma başlatır. Menüde "Tek ses" ve "Alıştırma" (#alistirma). "Önceki testlerim" sağ altta düğme +
  panel (#gecmis paneli açar), "En iyin" satırı (yalnız sınavlar; `bestExam`, `historyLine`).
- Aşama 3 yerleşim: ≥1100 px solda çalışma alanı, sağda seçenekler; altında tek sütun (tablette de), seçenekler ve bölümler "⋮"
  yan panelinde; ana düğmeler altta sabit (yükseklik `--mainbar-h` ölçülür).
- Aşama 4: yeni temada tek sesler tekrarsız torbadan (`nextFromBag`, `pickSingleVoicing`; "durdurana kadar" parçalarında sürer).
  Klasikte soru üreticisi değişmedi.
- Aşama 5 zorlanılan konular (`CONFIG.WEAK`): tek ses (nota adı), aralık türü, akor + çevrim; tam doğrulanmadı / yavaş / büyük
  sapma → listeye; art arda 3 başarıda çıkar. Alıştırma ve ana ekranda daha sık (`mixWeak`), standart sınav etkilenmez;
  "Üzerinde çalıştıkların" + "Bunları çalış" (`generateWeakChunk`).

### Temayı kullanıcıya açma
1. Geliştirici sitesinde Ayarlar → Görünüm → "Yeni tema" açık olsun (varsayılan açık) ve diğer ayarlar istenen gibi olsun.
2. **Yayın ayarlarını indir** → `ayarlar.json` (içinde `"UI": { "THEME": "yeni" }`; mesajda "Dikkat: tema yeni" yazar).
3. Dosyayı proje köküne koy, `npm test` çalıştır.
4. Kaydet (commit) ve `git push`. Kullanıcı sitesi birkaç dakika içinde yeni temayla açılır.
Geri almak için: ayarlar.json'dan `UI.THEME`'i sil (ya da geliştiricide anahtarı kapatıp yeniden indir) ve gönder.
Dikkat: geliştiricide yeni tema açıkken başka bir ayar yayınlamak için indirilen dosya temayı da açar; istemiyorsan önce anahtarı kapat.

### Yeni tema: tasarım dili
- His: sıcak, "el yapımı" ama düzenli; krem zemin, mürekkep konturlu kartlar, hap düğmeler, az ve canlı vurgu, büyük kalın başlıklar.
- Renkler (tema-yeni.css başında): zemin #F6EFE3 · kart #FFFBF3 · bej #E9E0D0 · mürekkep #161616 · soluk #5C574F ·
  sarı #F4BE2C (seçili, ikincil düğme, "En iyin") · turuncu-kırmızı #EC5B3B (küçük vurgu, süs, "dışında") · turuncu #F29E3D (süs) ·
  perde: içinde #2E8B57, sınırda sarı, dışında turuncu-kırmızı. Koyu bant (mürekkep zemin) yalnız "Hakkında ve lisanslar".
- Yazı: başlıklar Bricolage Grotesque 800, metin DM Sans (ikisi de Türkçe karakterli; Google Fonts, yalnız yeni temada
  `CONFIG.FONTS_YENI` ile yüklenir, yoksa sistem yazı tipi). Küçük üst etiketler 12 px büyük harf, geniş aralık.
- Biçim: 1,5 px mürekkep kontur, 16–18 px köşe; düğmeler hap (birincil mürekkep + krem yazı + turuncu sert gölge, basınca
  kayar; ikincil sarı + kontur; üçüncül yalnız kontur); seçili çip/sekme sarı. Sert gölge yalnız önemli öğelerde (ana "Çal",
  "Önceki testlerim" düğmesi ve paneli). Süsler (✦, dalgalı alt çizgi) yalnız başlıklarda; çalışma alanında süs ve
  "hata kırmızısı" yok (kaçırılan nota bej).
- İstekten farklı yapılanlar: birincil düğmelere "→" oku eklenmedi (düğme adları zaten ▶ ile başlıyor; ikisi birlikte kalabalık);
  birincil düğmenin sert gölgesi mürekkep yerine turuncu-kırmızı (mürekkep dolgu üzerinde mürekkep gölge görünmüyor).

## Doğrulanmamış / bilinen sınırlar
- Tone.js (14.8.49) ve VexFlow (4.2.5) gerçek kütüphaneleriyle henüz denenmedi (önceki geliştirme ortamında CDN'ler
  kapalıydı; aynı arayüzü taklit eden sürümlerle test edildi). İlk iş: gerçek tarayıcıda piyano sesini ve porteyi kontrol et.
- Salamander piyano örnekleri CC BY 3.0 lisanslı: yayında atıf gerekli (sayfanın altında yazılı).
- iPhone/Safari ve gerçek ses kartıyla gecikme ölçümü henüz yapılmadı.

## İlgili belgeler
- `docs/ilk-istek.md`: kullanıcının özellik isteğinin tam metni (gereksinimler).
- `docs/istek-5.md`: Ezgi v2 (istek-5-ezgi.md'nin kopyası). `docs/istek-6.md`: Ritim tekrarı (istek-6-ritim.md'nin kopyası).
- `docs/istek-2.md`: bölüm bölüm sayfa ve Aşama 1–7. `docs/istek-3.md`: iki site (kullanıcı / geliştirici) ve yayın ayarları.
- 10 haftalık yol haritası, kullanıcının Claude hesabındaki "İşitme Eğitimi Platformu Yol Haritası" belgesinde
  (Claude Code oradan okuyamaz; gerekirse kullanıcıdan ilgili bölümü iste).

## İstek 4 (docs/istek-4.md): düzen, koyu mod, mobil ses ve algılama, ezgi tekrarı
Görünüm ve davranış değişiklikleri yalnız yeni temada (klasik kullanıcı sitesi aynı kalır; e2e Z). İstisna: A4–A5 mobil ses ve
algılama düzeltmeleri `CONFIG.AUDIO.MOBILE_FIX`'e bağlı (geliştiricide açık, kullanıcıda ayarlar.json ile açılana kadar kapalı).
Uçtan uca: senaryo O (Bölüm A).
- **A1 Düzen** (`js/duzen.js`, `CONFIG.LAYOUT`, tema-yeni.css → "istek-4 A1"): geniş ekranda (≥ 1100 px) çalışma alanı ile panel
  arasındaki tutamak (`#panelResizer`, etkin bölüme taşınır): sürükle (pointer olayları), odaktayken ←/→ (`KEY_STEP`, Shift ×4),
  çift tıklama varsayılan. Sınırlar `panelWidthBounds` (pure): en az `PANEL_MIN` 280, en fazla ekranın `PANEL_MAX_FRAC` %50'si ve
  çalışma alanına `WORKSPACE_MIN` 480 bırakan değer. Porte yüksekliği `#staffResizer` (↑/↓). Telefon ve tablette tutamak yok.
  Ayarlar → Görünüm → "Düzen" (yalnız yeni temada, anında uygulanır): panel sağda/solda, genişlik, porte yüksekliği, yazı boyutu
  (tüm arayüz `zoom` ile: küçük 0,9 · normal 1 · büyük 1,12 · çok büyük 1,25), yoğunluk (sıkı / normal / ferah: `--pad-y/--pad-x/--gap`),
  yönlendirme yazısı (`UI.COACH_FONT_PX`), "Düzeni sıfırla". Kişinin düzeni `solfejlab.layout.v1`'de (`normalizeLayoutPrefs`),
  `CONFIG.LAYOUT` (ayarlar.json) yalnız varsayılan: `effectiveLayout`. Kart sırası CSS `order` ile (DOM taşınmaz): kaplar
  `data-cards` (workspace · tuner · options), kartlar `data-card`; yeni temada `.tuner` ve seçenek panelleri esnek sütun, ara kaplar
  (`.contour`, `#examControls`, `#practiceControls`) `display: contents`. Geliştirici "Düzen düzenleme modu": kart sürükle-bırak
  (ya da odakta ↑/↓); düzenleme modundayken sıra, panel genişliği ve diğer düzen değerleri kişisel kayda değil `CONFIG.LAYOUT`'a
  yazılır → "Yayın ayarlarını indir" ile ayarlar.json'a girer. Klasikte `applyLayout` her izi temizler. Not: `getBoundingClientRect`
  ölçekli (zoom'lu) değer verir; kayıtlar ölçeksiz CSS pikselidir. Klasik parmak izi id ve sınıfları da içerir: klasikte görünen
  öğeye yeni id/sınıf ekleme (yalnız `data-*`).
- **A2 Koyu mod** (`UI.COLOR_MODE`: 'acik' | 'koyu' | 'sistem', varsayılan 'sistem'; kişisel ayar, ayarlar.json'a yazılmaz):
  `<html data-color="acik|koyu">` (`applyColorMode`, js/duzen.js; 'sistem' `prefers-color-scheme` değişince anında). Üst çubukta
  ay/güneş (`#colorBtn`, `toggleColorMode`), Ayarlar → Görünüm → Renk. Renkler yalnız tema-yeni.css'teki **PALET-ACIK** ve
  **PALET-KOYU** bloklarında; bileşenler `--stroke` (kart konturu; koyuda krem %40), `--stroke-strong` (düğme/alan; koyuda %70),
  `--shadow-ink`, `--on-mustard`, `--on-tomato`, `--ok-fill` (yeşil dolgu), `--ink-rgb` … kullanır. Açık mod yumuşatıldı
  (zemin #F3ECDF, kart #FBF6EC); açık modda yeşil dolgu #23744A (krem yazı 4,87:1; perde çizgisi yeşili #2E8B57 aynı).
  Koyu: zemin #1F1B16, kart #29241D, ikincil #353027, metin #F2EADC, soluk #B9AE9B, sarı #F4BE2C (üzerinde #1F1B16),
  turuncu-kırmızı #F2704F, içinde #4FB37A, birincil düğme krem dolgu + koyu yazı. Kontrast birim testi (PALET bloklarından,
  12 çift, ≥ 4,5:1). Parlama yok: index.html'deki küçük betik `solfejlab.boot.v1`'i (yalnız yeni temada yazılır) okuyup
  `data-theme`/`data-color`'ı gövde çizilmeden koyar. Mod değişince tuval renkleri yeniden okunur (`refreshCanvasColors`, staff.js).
- **A3 Görünür düzeltmeler** (tema-yeni.css → "istek-4 A3"): bildirim küçük kutu + "×" (`showNotice` yeni temada `.notice-x` ekler);
  piyano hatası kullanıcı sitesinde kısa (`TEXTS.pianoFailedShort`), ayrıntı yalnız geliştiricide. Kullanıcı sitesinde gürültü eşiği
  (`.meter-row .thr`) ve teknik çipler gizli. Talimat tek cümle (`TEXTS.singShort` "“na” diye söyle ve sesi tut.", çalarken `listenShort`).
  Telefonda (≤ 600 px) düğme çubuğu tek satır: birincil büyük, ikinciller simge + küçük etiket (`splitBtnLabel`, js/yeni.js: düğme adı
  ilk boşluktan `data-ico` / `data-lbl`'e bölünür, ad değişince MutationObserver ile yenilenir); çalışırken devre dışı birincil gizli.
- **A4 Mobil ses** (`CONFIG.AUDIO.MOBILE_FIX`, geliştiricide `setPublished` ile açık; e2e geliştirici senaryoları kapalı açar, `mobileFix: true`
  ile açık). `AUDIO.DUPLEX` 'otomatik' (dokunmatikte yarı; kulaklık adı algılanırsa tam; bilgisayarda tam) | 'yari' | 'tam' (`resolveDuplex`,
  `looksLikeHeadphones` pure). Yarı çift yönlü (js/mic.js `releaseMic` / `reopenMic`, js/app.js `reopenAndListen`): PLAYING başında
  izler `track.stop()` + `navigator.audioSession.type = 'playback'`; çalım bitince "Hazırlanıyor…" (`duplexPhase`, js/ui.js), mikrofon
  yeniden açılır ('play-and-record'), bekleme `listenDelayAfterReopen(LISTEN_DELAY_MS, açılma, REOPEN_SETTLE_MS)`, sonra "Şimdi söyle — …".
  Duraklatma/sıfırlama sırasında açılma biterse akış jetonu (`flowToken`) ile yok sayılır. Çıkış zinciri (js/audio.js `applyOutputChain`):
  masterGain → `outBus` (kişisel `AUDIO.VOLUME`, yeni temada Ayarlar → Ses ve algılama → "Ses düzeyi") → MOBILE_FIX açıkken
  DynamicsCompressor sınırlayıcı (`AUDIO.LIMITER`) → hoparlör. Dokunmatik + MOBILE_FIX: `MOBILE_MASTER_GAIN` 0,9, `MOBILE_PIANO_DB` −2.
  Piyano MOBILE_FIX ya da VOLUME ≠ 1 iken outBus'a bağlanır (ayar açılışta değişirse sayfa yenilenene kadar eski yol). Yeni temada
  yarı çift yönlü çalışırken küçük ipucu `#quietHint` ("Ses kısık mı? …").
  Tarayıcı davranışı (bilinen, gerçek cihazda doğrulanmadı): **iOS Safari** mikrofon açıkken ses oturumunu "play-and-record"a alır,
  çıkış ahizeye/kısığa düşer; Safari 16.4+ `navigator.audioSession` ile 'playback'e dönülebilir, izler bırakılınca hoparlöre döner.
  İzin sayfa yenilenene kadar (site ayarına göre daha uzun) hatırlanır. **Android Chrome** mikrofon açıkken iletişim kipine geçip
  sesi kısabilir (`audioSession` yok); izleri bırakmak normal medya kipine döndürür, izin site için kalıcıdır. Açılma süresi
  cihaza göre ~50–400 ms (geliştiricide `__dbg.lastReopenMs`).
- **A5 Mobil algılama** (yalnız `MOBILE_FIX`): ölçüm `measureStep` (js/app.js) olarak çizimden ayrıldı. MOBILE_FIX açıkken mikrofon
  AudioWorklet'e de bağlanır (`attachWorklet`, js/mic.js; sessiz kazançla hoparlör zincirine bağlı), her parça `onAnalysisChunk` ile
  halka pencereye (`timeBuf`) eklenir ve sabit adımla ölçülür (`analysisMode` 'worklet'); yoksa / kapalıysa `frame` içinde eski yol ('raf').
  Otomatik eşik: `prepareInput` → `calibrateGate` ilk `PITCH.AUTO_GATE.MEASURE_MS` (700) RMS'lerin 80. yüzdeliği + 10 dB
  (`autoGateDb`, sınır −62…−30 dBFS); kişisel eşik kaydına yazılmaz. Mobil profil (`pitchProfile`, MOBILE_FIX + dokunmatik):
  `PITCH.MOBILE` netlik 0,72, medyan 5, kopma payı 100 ms (`tracker.graceMs`); masaüstü değerleri değişmez. Mikrofonun uyguladığı
  ayarlar `track.getSettings()` → `micSettings`; işlem kapatılmadıysa tanılama panelinde uyarı. e2e O: telefon görünümü, −45 dBFS şarkıcı.

### Bölüm B: Ezgi tekrarı (yalnız yeni tema; uçtan uca: senaryo P)
- Öğrenci ezginin tamamını "na" ile kesintisiz söyler; nota nota kilit yok. Akış: tonik akoru + ezgi `MELODY.PLAY_COUNT` (3) kez →
  (yarı çift yönlüde mikrofon yeniden açılır) → "Dinliyor…" + hafif seviye çubuğu (hedef, Hz ve hata işareti yok) → bitiş:
  "■ Bitirdim", söylemeye başladıktan sonra sessizlik (`END_SILENCE_MS`, en az ezginin en uzun notası + 0,6 sn; atlanan uzun nota
  "bitti" sayılmasın) ya da süre (`MAX_SING_FACTOR`, `START_TIMEOUT_MS`). Ölçümler yalnız sayı olarak bellekte; değerlendirmeden sonra atılır.
- Üretici (B1, js/pure.js `generateMelody`): seviyeler başlangıç 4–5 nota (majör, doğal minör; 4/4; adım ağırlıklı) · orta 6–7
  (+ armonik minör, 3/4) · ileri 8–10 (+ 6/8, noktalı ritimler). Tempo 70–90. Yazım harf adımı + yarım ses (`scaleNote`).
- Değerlendirme (B3): `segmentNotes` (perde değişimi `SPLIT_CENTS`/`CHANGE_MS`, boşluk `GAP_MS`, aynı perdede seviye çukuru
  `DIP_DB` = yeni "na") → `alignMelody` (atlanan / fazla notalar) → `scoreMelody`: perde ±20 sent tam, ±50 kısmi; ritim göreli
  (öğrencinin temposuna göre), vuruşun %25'i tam, %50'si kısmi; puan %50 perde + %50 ritim. Tempo farkı > %30 yalnız bilgi.
  `melodyFeedback`: en çok 3 kibar cümle (`TEXTS.MELODY`).
- Sonuç ekranı: puan / perde / ritim, portede hedef (içi boş nota başı) ve söylenen (yumuşak şerit: doğru yeşil, yakın sarı, uzak soluk;
  kırmızı yok), açıklamalar, "↻ Tekrar dene" (sonuç yerine geçer) ve "Sonraki →".
- Yerler: üst menüde "Ezgi" (#ezgi; serbest: seviye, tonlar, tek / 5 / 10 / "Ben durdurana kadar"; son kurulum `solfejlab.ui.v1` → `ezgi`),
  Serbest çalışma sekmelerinde "Ezgi" bağlantısı, standart sınavın sonunda "Ezgi tekrarı" (`MELODY.EXAM_COUNT` 3, 0 = yok;
  `EXAM_LEVEL` orta; `EXAM_REPLAYS` 1 ek dinleme). Sınavda kart sınav bölümüne taşınır (`html[data-ezgi-exam]`), duraklatma yok,
  "Testi Bitir" ezgi bölümünü keser. Kendi sınavını hazırla: ezgi sayısı 0–20, seviye, tonlar, çalım sayısı, tempo (60–75 / 70–90 /
  85–105), ritim toleransı esnek/orta/sıkı (`CUSTOM_RHYTHM`); eski kayıtlarda `melody` yoksa varsayılanla tamamlanır.
- Teşhis ekranı `#sumMelody` (ortalamalar, en sık hata türü, ezgi başına açıklamalar); geçmiş kaydına `melody: {n, total, pitch,
  rhythm, issue}` (eski kayıtlar olduğu gibi okunur), "Önceki testlerim"de etiket. Ayarlar → Standart sınav → "Ezgi tekrarı" (geliştirici).
- Klasik temada hiçbiri görünmez ve sınavda ezgi bölümü çalışmaz (`isYeniTema()`). e2e: yeni temalı geliştirici senaryoları
  `MELODY.EXAM_COUNT: 0` ile açılır (`melody: true` ile açık). Sanal şarkıcı ezgiyi kendi temposunda, notalara ±%15 vuruş kayması
  ve hafif perde sapmasıyla söyler (`__singer.melody`: jitter, cents, skip, speed).

## Ezgi v2 (docs/istek-5.md)
- **Ayar kapısı**: `CONFIG.MELODY.ENGINE` 'v1' (varsayılan; istek-4 ezgisi aynen) | 'v2'. Geliştirici sitesinde 'v2' (`setPublished`);
  kullanıcı sitesine ayarlar.json'da `MELODY.ENGINE: 'v2'` olunca geçer ("Yayın ayarlarını indir" uyarı yazar). v1 fonksiyonları
  (`generateMelody`, `scoreMelody` …) korunur; v2 ayrı fonksiyonlar. Ezgi bölümü yalnız `generateEzgi` çağırır (sürüme göre seçer).
  e2e: geliştirici senaryoları v1'le açılır (`engine: 'v2'` ile v2).
- **Aşama 1 üretici** (js/pure.js `generateMelodyV2`, `harmonyPlan`, `pickRhythmV2`, `parseRhythm`, `v2ChordTones`, `v2IntervalOk`;
  ayarlar `MELODY.V2`): önce iskelet (ölçü sayısı + ritim kalıpları, toplam nota sayısı seviye aralığında; bağlı notalar tek, suslar
  sayılmaz), sonra gizli akor yürüyüşü (ölçü başına 1–2 akor; son ölçü I, öncesi V ile biter; ileride 1–2. ölçü soru V'te, 3–4 cevap
  V–I), sonra perdeler: güçlü vuruşlarda (4/4: 1 ve 3; 3/4: 1; 6/8: 1 ve 4) akor sesi; nota dışı ses yalnız zayıf vuruşta, en fazla
  bir dörtlük, adımla girip adımla akor sesine çözülür; yeden toniğe çıkar (aynı V akorunda başka akor sesine gidebilir); V7'nin
  7'lisi aşağı akor sesine; doğal minörde V'in 3'lüsü kullanılmaz (ezgi doğal kalır, kadans 2→1). Aralıklar: 2'li, 3'lü, tam 4'lü,
  tam 5'li, 6'lı; artmış/eksilmiş yok (armonik minörün artık 2'lisi yalnız ileride). 4'lü ve üstü sıçramadan sonra ters adım;
  aynı ses en fazla 2 kez. Seviyeler (`V2.LEVELS`): başlangıç 2 ölçü / 5–7 nota / sıçrama ≤ 3'lü / çevre ≤ 5'li; orta 3–4 ölçü /
  8–10 / ≤ 5'li / ≤ 6'lı (2. ölçü motifi aynen ya da sekansla, `SEQUENCE_P`); ileri 4 ölçü / 10–16 / ≤ 6'lı / ≤ oktav (3. ölçü
  1. ölçünün ritmiyle başlar). Arpej (orta: tonik, ileri: tonik ya da dominant; 3'lülerle tek yönde, `ARPEGGIO` olasılığı).
  Ritim kalıpları düzenlenebilir yazı: "1 .5 .5 2", sus "r1", bağ "1_" (`V2.RHYTHMS`; ölçüyü tam doldurmalı, susla başlamaz,
  en fazla bir sus); son ölçüye yalnız son notası güçlü vuruşta uzun olanlar. Ölçü sonu bağı son ölçüye ve ileride sorudan cevaba
  geçmez. Ezgi nesnesi v1 biçiminde + `engine`, `seed`, `rests`, `chords`, `half`; bağlı nota tek nota, `parts` bağın parçaları.
  Ezgi register'ın ortasına en yakın oktava yerleşir. Kurallar sağlanamazsa v1 ezgisi (birim testi bunun olmadığını denetler).
- **Aşama 2 repertuvar — istek-7 Aşama 9'da KALDIRILDI** (aşağıdaki not tarihçe içindir) (js/repertuvar.js; js/pure.js `parseRepMeasure`, `repertoireEvents`, `eligibleRepertoire`, `transposeRepertoire`,
  `generateEzgi`): 30 bölüm (12 halk/çocuk, 10 Bach korali sopranosu, 8 Klasik tema), bellekten yazıldı → hepsi `onaylandi: false`
  ve öğrenciye çıkmaz. Öğrenciye çıkan: dosyada onaylı ya da `MELODY.APPROVED_IDS`'te (yayındaki onay listesi; dosyadaki alan
  elle değiştirilmez), seviyesi ve ton türü uyan. Yazı: ölçü başına "d:s" (derece:süre, 0 = tonik, 7 = oktav üstü, eksi aşağı),
  sus "r:s", bağ "d:s_"; öncü vuruşlu cümleler ölçü başından yazıldı. Kurallar (birim testi): ölçüler tam, nota sayısı kendi
  seviyesinin aralığında, 7'li/oktav/artmış/eksilmiş aralık ve kromatik yok, çevre ≤ oktav. Seçilen kayıt rastgele bir tona,
  register'ın ortasına en yakın oktava aktarılır. Karışım `MELODY.REPERTOIRE_RATIO` (0,3) her yerde (sınav dahil); karar
  tohumdan ayrı bir sayı dizisiyle verilir (üretilen ezgi aynı kalır). Eserin adı (`mel.source`) yalnız geliştirici sitesinde
  ezgi başlığında.
- **Aşama 3 değerlendirme** (js/pure.js `segmentNotesV2`, `alignMelodyV2`, `fitTempo`, `scoreMelodyV2`, `melodyFeedbackV2`; ezgi bölümü
  `mel.engine === 'v2'` ise bunları kullanır, v1 ezgisi v1 puanıyla): bölütleme v1'inki. Eşleme iki geçişli: önce perdeyle, sonra
  kestirilen tempoyla başlangıç zamanı farkı da bedele eklenir (aynı perdede art arda notalar); aynı perdede art arda 2–3 parça tek
  notaya birleşebilir ("na" ile bölünmüş uzun nota ya da bağ). Ritim nota başlangıçları arası sürelerle (IOI): tempo, aralık
  oranlarının ağırlıklı ortancasıyla başlayıp Huber benzeri ağırlıklı en küçük karelerle 3 yinelemede kestirilir (tek aykırı aralık
  tempoyu bozmaz); son notanın uzunluğu sayılmaz. Sus yerine ses uzatmak ×0,7, bağı bölmek ×0,75, ≥ 2 vuruşluk notayı yarıdan kısa
  tutmak ×0,85 (o notanın ritim puanı). Perde: çalınan perdeyle; nota puanı = en iyisi(mutlak, `INTERVAL_CREDIT` 0,6 × önceki söylenen
  notaya göre aralık puanı). Bir notadan sonra perde topluca ≥ 70 sent kaydıysa (öncesi doğru, sonrası tutarlı) tek cümle: "3. notadan
  sonra ezgi yarım ses aşağıda devam etti; aralıklar doğruydu." ve kayan notalar tek tek "pes" sayılmaz. Yeni cümleler `TEXTS.MELODY`
  (v2Early/v2Late, restEarly/restLate, restFilled, shortLong, tieSplit, shift …). Birim testi kendi yapay şarkıcısıyla (`singV2`).
- **Aşama 4 sonuç ekranı** (yalnız v2 ezgide; v1 sonucu eski görünümle): `melodyNotation` (js/pure.js: yazılabilir değerlere bölme,
  noktalar, bağlar, donanım `keySig`, ölçü içi değiştirici, kirişler: sekizlik ve kısası aynı vuruş grubunda, 6/8'de noktalı dörtlük) →
  `drawRhythmStaff` (js/staff.js; yazı tipine bağlı değil: suslar, natürel, kuyruk, kiriş çizgiyle; yalnız anahtar yazı tipinden, yoksa
  çizim). Tek porte (ortalama perde ≥ Si3 ise sol, değilse fa anahtarı), satıra sığmayan ölçüler alt satıra, alt satırlar ilk satırdan
  çok yayılmaz. Söylenenler öğrencinin temposuyla hedef ritme oturtulur (q = (t − offsetMs) / msPerQ): "Notalar + eğri" (varsayılan) ·
  "Notalar" (yumuşak şerit: doğru yeşil, yakın sarı, uzak soluk) · "Perde eğrisi"; seçim `solfejlab.ui.v1` → `ezgiView`. Atlanan nota
  boş baş, soluk. Perde eğrisi için kareler (yalnız zaman + perde) sonuçla birlikte tutulur, sonraki ezgide bırakılır.
  **Kendi sesini dinleme** (`MELODY.RECORD`, varsayılan açık): yalnız serbest çalışmada (sınavda sonuç ekranı olmadığı için kayıt yok),
  dinleme sırasında aynı mikrofon akışından MediaRecorder; bitince AudioBuffer'a çözülür (olmazsa nesne adresiyle `<audio>`).
  "▶ Sesini dinle" ve "▶ Ezgiyle art arda" (önce hedef bir kez); sessiz baş atlanır; yarı çift yönlüde çalarken mikrofon kapalı.
  Silinme: yeni çalımda (tekrar dene / tekrar çal dahil), sonraki ezgide, bitişte, bölümden çıkınca, sayfa gizlenince (`dropRecording`).
  Hiçbir yere gönderilmez, saklanmaz. Tanılama: `__dbg.ezgiRec()`.
- **Aşama 5 çalışma yardımları** (yalnız v2 ve serbest çalışmada; sınavda ve v1'de yok): "Hız" %100 / %75 / %50 (`MELODY.SPEEDS`;
  kurulumda ve sonuç ekranında `#ezgiSpeed`, son seçim `solfejlab.ui.v1` → `ezgi.speed`) → `melodyPlaybackPlan(…, { speed })`;
  dinleme süresi ve tempo bilgisi çalınan tempoya göre (puan göreli, değişmez). "↻ Aynı ezgiyi tekrar dene": sonuç ekranında o anki
  deneme, sayılan o ezginin en iyisi; "2. deneme · en iyin 92" (`#ezgiTries`). Serbest v2 ezgi çalışması bitince / durdurulunca /
  bölümden çıkınca bir kez geçmişe yazılır (`makeMelodyHistoryEntry`, `mode: 'ezgi'`, `melody.tries`; `PRACTICE.SAVE_HISTORY`);
  "Önceki testlerim"de "Ezgi" etiketi, "En iyin"e girmez. v1 serbest ezgi bugünkü gibi kaydedilmez.
- **Aşama 6 Ezgi laboratuvarı** (js/ezgi-lab.js; menüde yalnız geliştirici sitesinde, `.only-dev` kullanıcı sitesinde gizli ve
  `#ezgi-lab` kullanıcıda ana sayfaya döner). Üretilen ezgiler: `generateMelodyV2({ level, mode, meter, seed })` (laboratuvar için
  `opts.meter`), porte altında gizli akorlar, çal (tonik akoru + ezgi), hız %100/%75/%50, "⟳ Yeni tohum", "✎ Not al" (tohum, seviye,
  ton, ölçü, akorlar, neden) → "Notları indir (JSON)". Repertuvar onayı: 30 kayıt Do majör / La minörde (öğrenciye rastgele tonda),
  kaynak + ham yazı + porte; "✓ Onayla" → `MELODY.APPROVED_IDS` (bu tarayıcının geliştirici ayarı; `applyOverrides`), "Düzeltme
  gerekli" + not (yerel). "⤓ Yayın ayarlarını indir" onay listesini ayarlar.json'a yazar (mesajda onaylı sayısı). Ayarlar:
  `REPERTOIRE_RATIO`, `INTERVAL_CREDIT`, `V2.SEQUENCE_P` ve `MELODY.V2` JSON'u ("Uygula" `validateConfig`'ten geçer). Yazılar `TEXTS.LAB`.
  Notlar ve son seçimler `solfejlab.lab.v1` (geliştiricide `solfejlab.dev.lab.v1`). e2e Q: üret, not, onay → indirilen ayarlar.json.
- **Aşama 7 uçtan uca** (senaryo Q): v2 ezgi %20 hızlı ve ±%15 kaymalı (yüksek puan, tempo oranı ~0,8), "Aynı ezgiyi tekrar dene"
  (en iyi sayılır), %50 yavaş, geçmiş kaydı, 3. notadan sonra yarım ses kayma (kayma cümlesi, aralık kredisi), sus doğru / sus yerine
  uzatma, 5 ezgide kaydın sonraki ezgide ve bölümden çıkınca silinmesi, telefon (yarı çift yönlü), kullanıcı sitesinde ezgi v1 aynen,
  Ezgi laboratuvarı (üret, not, onay → indirilen ayarlar.json; kullanıcı sitesinde yok). Sanal şarkıcı: `__singer.melody.fillRest`
  (sus yerine uzatır; varsayılan susa uyar), `shiftAt` / `shiftCents` (bir notadan sonra topluca kayma). v2 serbest ezgide adresteki
  `?seed=` ilk çalışmada kullanılır (`nextSeed`); test uygun tohumu sayfa içinde arar (`openPage(…, { seed })`).
  `ONLY=U npm run e2e` → `docs/tasarim/sonuc-3/` (sonuç ekranı açık/koyu × masaüstü/telefon, laboratuvar).
  Geliştirici sitesinde menüde "Laboratuvar" var; ≥ 1100 px'te üst çubuk sığsın diye menü bağlantıları biraz sıkı (yalnız geliştirici).

## Ritim tekrarı (docs/istek-6.md)
- **Ayar kapısı**: `CONFIG.RHYTHM.ENABLED` (varsayılan false). Geliştirici sitesinde açık (`setPublished`); kullanıcı sitesine ayarlar.json'da
  `RHYTHM.ENABLED: true` olunca gelir ("Yayın ayarlarını indir" uyarı yazar). Ezgi gibi yalnız yeni temada: `rhythmEnabled()` = yeni tema + ENABLED.
  Görünürlük `<html data-ritim>` ile (menü bağlantısı, Serbest çalışma sekmesi, bölüm ve özel sınav satırları `.only-ritim`); kapalıyken
  #ritim ana sayfaya döner. e2e: geliştirici senaryoları ritim kapalı açılır (`openPage(…, { rhythm: true })` ile açık).
- **Mikrofon yok**: öğrenci DOKUNARAK tekrarlar. Vur alanı (`#ritimPad`, pointerdown; dokunmatik ve fare), klavyede Boşluk ve Enter (pencerenin
  yakalama evresinde; çalarken ve vururken kısayolları ve odaktaki düğmeyi tetiklemez). Her vuruşta kısa tık (`RHYTHM.TAP_SOUND`), yanıp
  sönme ve destek varsa titreşim (`VIBRATE_MS`). Basılı tutmak süre değildir; yalnız vuruş anları (olay zamanı) ölçülür. Çalım başında mikrofon
  açıksa bırakılır (`releaseMic`); yarı çift yönlü kural gerekmez.
- **Üretici** (js/pure.js `generateRhythm`, `rhythmFromPatterns`): ölçü kalıpları Ezgi v2'ninkiler (`MELODY.V2.RHYTHMS`, `pickRhythmV2` +
  `rhythmEvents`; ikinci kopya yok). `pickRhythmV2`'ye iki seçenek eklendi, varsayılanda etkisiz (ezgiler değişmez): `maxRepeat` (aynı kalıp üst
  üste en çok `RHYTHM.MAX_REPEAT` 2) ve `weight` (zorlanılan kalıplar 3 kat sık). Seviyeler `RHYTHM.LEVELS`: başlangıç 2 ölçü, 4/4–3/4, LV 0 ·
  orta 2 ölçü + 6/8, LV ≤ 1 · ileri 4 ölçü, LV ≤ 2. Son ölçü uzun notayla biter. Ritim nesnesi ezgi biçiminde, notalar Si4 (tek perde) →
  aynı notalama (`melodyNotation`) ve çizim (`drawRhythmStaff(…, { percussion: true })`: tek çizgi, vurmalı anahtarı, saplar yukarı).
  Zorluklar (`rhythmFeatureNotes`): nokta (6/8'de noktalı dörtlük vuruştur, sayılmaz) · sus · senkop · bag · onaltilik.
- **Çalım** (`rhythmPlaybackPlan`, js/audio.js `playRhythm`, `playPercussive`): önce bir ölçü metronom sayımı (ilk vuruş vurgulu; 6/8'de
  sekizliklerle, 4. sekizlik yarı vurgulu), ritim tahta blok benzeri sentezle (`RHYTHM.SOUND: 'piyano'` ile kısa tek nota). Tekrarlar
  arasında bir ölçü (tempo sürer). Serbestte `PLAY_COUNT` 2, sınavda `EXAM_PLAY_COUNT` 1; "Tekrar çal" sınavda `EXAM_REPLAYS` 1. Tempo 70–90.
- **Değerlendirme** (`scoreRhythmTaps`, `rhythmFeedback`), Ezgi v2 ile ortak parçalar: `onsetRhythm` (fitTempo + aralık sapmaları + puan +
  eğilim; `scoreMelodyV2` de bunu kullanır), eşleme `alignMelodyV2`'nin perdesiz kipi (`targetMidis` null, birleştirme yok, zaman bedeli
  ağırlığı 3), açıklama listesi `feedbackList` + `fillText`. `alignTaps`: tempo varsayımları (hedef × 0,5…2; ilk vuruş 1. ya da 2. notada)
  arasından eşleme bedeli en düşük olan, sonra eşleşmelerden tempo kestirip yeniden eşleme. Her vuruşun puanı bir önceki eşleşen vuruştan
  uzaklığından (ilk vuruş başlangıçtır; son notanın uzunluğu ölçülmez): kayma ≤ `RHYTHM_FULL` (vuruşun %25'i) tam, ≤ `RHYTHM_PARTIAL` (%50)
  kısmi; atlanan 0; fazla vuruş başına `EXTRA_PENALTY` 5 puan kesinti. Sus ve bağ sonraki vuruşun gecikmesine yansır (bağ tek vuruş, sus vuruş
  değil). Genel hız cezasız (`tempoRatio`; > `TEMPO_INFO` ise yalnız bilgi). Açıklamalar: atlanan / fazla vuruş, sustan sonra erken/geç
  ("3. ölçüdeki sustan sonra biraz erken vurdun."), noktalı ritmi eşit vurmak (vuruş aralığı eşit bölmeye noktalıdan yakınsa), bağlı notayı
  beklememek, tek vuruş erken/geç, hızlanma/yavaşlama (yalnız ≥ 8 eşleşen vuruşta; kısa ritimde gürültülü), hata yoksa övgü.
- **Bitiş**: beklenen vuruş sayısına ulaşınca (0,25 sn sonra) · son vuruştan sonra sessizlik · "Bitirdim" · hiç vurulmazsa `START_TIMEOUT_MS` 15 sn.
  Sessizlik en az `END_SILENCE_MS` (2 sn) ama ritmin en uzun vuruş aralığı × 1,3 + 0,5 sn'den kısa değil (istekten farklı: yavaş tempoda
  birlik ya da noktalı ikilik 2 sn'yi aşar; vuruş beklenirken bitmesin).
- **Arayüz** (js/ritim.js; tema-yeni.css → "istek-6"): menüde "Ritim" (#ritim), Serbest çalışma sekmelerinde "Ritim". Geniş ekranda (≥ 1100 px)
  seviye ve sayı sağdaki sütunda, dar ekranda kartın üstünde (istekteki "yan panel"; ⋮ çekmecesine taşınmadı). Büyük "▶ Dinle", büyük Vur alanı
  (telefonda ekranın %42'si, vururken görünür bölgeye kaydırılır; çalarken ve vururken "Önceki testlerim" düğmesi gizli: `html[data-ritim-busy]`).
  Sonuç: puan, ritim portesi, zaman çizelgesi (staff.js `drawTapTimeline`: hedef vuruşlar üstte, senin vuruşların altta, öğrencinin temposuyla
  hizalı; tam yeşil, kısmi sarı, uzak soluk, atlanan boş daire, fazla ×; kırmızı yok), en fazla 3 açıklama, "↻ Tekrar dene" (aynı ritim; en iyi
  deneme sayılır, "2. deneme · en iyin 92") ve "Sonraki →". Tek ritim / 5 / 10 / "Ben durdurana kadar"; son kurulum `solfejlab.ui.v1` → `ritim`.
  Geliştirici sitesinde başlıkta tempo ve kalıplar. Tanılama: `__dbg.ritim()`, `__dbg.ritimTap()`.
- **Sınav**: standart sınavın sonunda (ezgi bölümünden sonra) "Ritim tekrarı", `RHYTHM.EXAM_COUNT` (0 = yok; geliştirici açar), `EXAM_LEVEL` orta.
  Kart sınav bölümüne taşınır (`html[data-ritim-exam]`; duraklatma yok, `ezgiExamBusy` ikisini de sayar); "Testi Bitir" bölümü keser. Kendi
  sınavını hazırla: ritim sayısı 0–20, seviye, çalım sayısı, tempo (60–75 / 70–90 / 85–105), tolerans esnek/orta/sıkı (`CUSTOM_RHYTHM`); eski
  kayıtlarda `rhythm` yoksa varsayılanla tamamlanır. Teşhis ekranında `#sumRhythm` (ortalama, en sık hata türü `RHYTHM_ISSUE_LABEL`, ritim başına
  açıklamalar); geçmiş kaydına `rhythm: { n, total, issue }`.
- **Geçmiş**: serbest ritim çalışması bir kez (bitince / durdurunca / bölümden çıkınca) `mode: 'ritim'` ile (`makeRhythmHistoryEntry`; her ritmin en
  iyi denemesi, `rhythm.tries`); "Önceki testlerim"de "Ritim" etiketi, "En iyin"e girmez. Eski kayıtlar olduğu gibi okunur.
- **Zorlanılan konular**: ritim öğeleri `ritim:nokta|sus|senkop|bag|onaltilik` ("Noktalı ritim", "Sus sonrası giriş", "Senkop", "Bağ", "Onaltılık");
  her denemede `rhythmWeakResults` (o zorluğun vuruşları eşleşti ve tam puan aldı mı) → `updateWeak` (`rkey` / `ok`). Ritim serbest çalışmasında
  bu kalıplar daha sık; ses/aralık/akor alıştırmalarına karışmaz. "Bunları çalış" listede yalnız ritim varsa #ritim'e götürür.
- **e2e R**: sanal vurucu (`TAPPER`: sayfa içinde zamanlanmış Boşluk olayı ya da pointerdown; jitter, speed, skip, extraAt): ±%15 + %20 hızlı, bir
  vuruş eksik (en iyi deneme), gerçek klavye (Boşluk / Enter), geçmiş, kendi sınavı satırları, telefon (dokunma; Vur alanı büyük ve görünür), sınavın
  ritim bölümü, kullanıcı sitesinde (yeni tema, ENABLED yok) "Ritim" yok. `ONLY=V npm run e2e` → `docs/tasarim/sonuc-4/`.

## İstek 7 (docs/istek-7.md): düzeltmeler, menü, mobil ses, ezgi ve ritim iyileştirmeleri
Kullanıcının kararları (başlarken soruldu): menü ve görünüm değişiklikleri (Aşama 6–7) yalnız geliştirici sitesinde (ayar kapısı, kullanıcıya
ayarlar.json ile açılır); sınavda sonuçları gizleme yalnız ezgi ve ritim bölümlerinde; ezgi tam puan sınırı sarı bandı (WARNING_CENTS) izler.
- **Aşama 1 merkezi durdurma** (js/audio.js): ses en fazla 0,15 sn önceden Web Audio'ya zamanlanır (`deferAudio`; daha ilerisi bir zamanlayıcıyla
  bekler). `stopAllSound()` çalım kimliğini (`audioEpoch`) artırır, bekleyen ses zamanlayıcılarını iptal eder, sentez seslerini susturur, piyanoyu
  bırakır ve piyano kapısını (`pianoGate`) kapatır (önceden zamanlanmış örnekler de duyulmaz; yeni çalımda açılır). Hata buydu: ezgi/akor notaları
  saniyeler önceden zamanlanıyordu ve Tone `releaseAll()` yalnız çalanları bırakıyordu. app.js `haltAll()` = stopAllSound + `haltEzgi` + `haltRitim`;
  Testi Bitir / Durdur, sayfa gizlenmesi (pagehide dahil) çağırır; bölüm değişimi sınavın ezgi/ritim bölümünü durdurur (nav.js `haltParts`).
  Durdurulan ezgi/ritim sorusu `'halted'` aşamasında: "Durduruldu…" + "▶ Devam" (o soru baştan çalar, tekrar sayılmaz). Önceden sınavın ezgi bölümü
  duraklatılamadığı için sayfa gizlenince sürüyordu. Test için `__dbg.audio()` (çıkış düzeyi `outputLevel`, `audioStats.started`). e2e W.
- **Aşama 2 mobil ses ("görüşme modu", birkaç çalımdan sonra sessizlik)**. Bulunan neden (kodda): yarı çift yönlüde her soruda mikrofon
  bırakılıp açılıyor ve ses oturumu 'playback' ↔ 'play-and-record' değişiyordu; iOS bu değişimlerde (ve mikrofon açılınca) AudioContext'i
  'interrupted'/'suspended' yapabilir. Kod bağlamı yalnız "Başlat" dokunuşunda sürdürüyor, sonraki çalımlardan önce durumunu hiç denetlemiyordu:
  askıdaki bağlamın saati durur, zamanlanan notalar hiç çalmaz (ilk 2–3 çalım duyulur, sonra sessizlik). Ayrıca mikrofon soru aralarında, sonuç
  ekranında ve duraklatınca açık kalıyordu (Android bu sürede "iletişim" kipinde kalır: ses ahizeden/kısık). Gerçek cihazda doğrulanmadı.
  Çözüm: her çalımdan önce `preparePlayback()` (js/mic.js): mikrofon izleri bırakılır (track.stop, kaynak ayrılır), oturum 'playback',
  `ensureRunning()` (js/audio.js: askıdaysa resume en fazla 0,8 sn; 'closed' ya da 'interrupted' ise `rebuildAudio()`: yeni AudioContext, Tone ve
  piyano yeni bağlama); açılamazsa "Sesi aç" mesajı ve dokunuş beklenir (`waitRunning`). Ses sorusu (app.js PLAYING), ezgi (`playPhase`) ve ritim
  (her cihazda) bunu bekler. Mikrofon yalnız dinlerken açık (yarı çift yönlüde): soru sonu (COMPLETE), sonuç ekranı (SUMMARY), duraklatma (menü,
  başka bölüm) ve ezgi dinlemesinin sonu `releaseIfHalf()`; Devam dinlemeye dönerken önce yeniden açar. Beklenmedik askıya alınmada sonraki
  dokunuşta sessizce sürdürülür (belgede pointerdown → unlockAudio). Mikrofon kısıtları (echoCancellation / noiseSuppression / autoGainControl
  kapalı) değişmedi; uygulanan değerler günlükte ve tanılamada. Ses olay günlüğü `audioLog` (`logAudio`: zaman, olay, bağlam durumu, oturum,
  mikrofon, sonuç; en fazla 300): tanılama panelinde son 12 olay, "Tanılama kaydını indir" (v2) tamamını içerir; `__dbg.audioLog()`.
  e2e X: telefonda 10 soru (navigator.audioSession taklidiyle), askıya alınmış bağlamın sürdürülmesi.
- **Aşama 3 ezgi toleransı ve "algılıyorum" çubuğu**: `MELODY.PITCH_FULL_CENTS` 0 = sarı bandı izle (`WARNING_CENTS`, ±35; konservatuvarda sarı
  bant doğru sayılır), geliştirici sabit sayı girebilir; `PITCH_PARTIAL_CENTS` 60. `melodyFullCents`, `melodyCfg` (ezgi bölümü oturumun ayarıyla
  çözer; özel sınavda o oturumun sarı bandı), `melodyPitchScore` (v1 `scoreMelody` ve v2 `scoreMelodyV2` ortak). Dinlerken `#ezgiLive` çubuğu
  (js/ezgi.js `liveBarStart`, `liveBarPush`): soldan sağa zamanla dolar, ses algılanan anlar yeşil, sessiz anlar soluk; uzunluğu en uzun dinleme
  süresi; nota/ölçü işareti ve perde bilgisi yok (eski seviye çubuğunun yerine).
- **Aşama 4 tek çalım, "Bir kez daha dinle", cevap gizleme**: `MELODY.PLAY_COUNT` 1 (önce tonik akoru), `RHYTHM.PLAY_COUNT` 1 (önce bir ölçü sayım);
  `MELODY.REPLAYS` / `RHYTHM.REPLAYS` 1: "↻ Bir kez daha dinle" soru başına bir kez, yalnız dinlerken / vururken; kullanılınca kapanır (sınavda ve
  çalışmada aynı; serbest çalışmadaki "Tekrar dene" yeni deneme olarak kalır). Eski `EXAM_REPLAYS` kaldırıldı; kayıtlı ayarlarda
  (ayarlar.json, kişisel) `migrateOverrides` (sanitizeOverrides başında) onu `REPLAYS`'e taşır. Soru sırasında başlıkta yalnız "Ezgi tekrarı ·
  Başlangıç" / "Ritim tekrarı · Başlangıç" ve soru sırası; ölçü, nota/vuruş sayısı, tempo, kalıplar yalnız sonuçta (çalışmada her sorunun
  sonucunda, sınavda test bitince teşhis ekranında). Ritimdeki vuruş sayacı kaldırıldı. Sınavda soru sonuçları gösterilmez ("Kaydedildi ✓").
- **Aşama 5 başlangıç biraz daha zor**: seviyelerde isteğe bağlı `MIX: { LV, MIN, MAX }` (validateConfig): `pickRhythmV2(…, { mix })` üst seviyeden
  (≤ LV) yalnız uygun kalıpları (`mixPatternOk`: sus, bağ, onaltılık, senkop yok; sekizlik çifti ya da noktalı dörtlük + sekizlik var) havuza
  katar ve bunlardan MIN–MAX ölçü ister. Ezgi başlangıç: 2 ölçü, 6–8 nota, `MIX` LV1 1–2 ölçü, sıçrama ≤ 4'lü (`MAX_LEAP` 3), çevre ≤ 6'lı,
  tonik arpeji olasılığı 0,3 (en fazla bir). Ritim başlangıç: `MIX` LV1 1–2 ölçü, sus yok, seviyeye özel `MAX_REPEAT` 1 (aynı ölçü üst üste
  gelmez). Orta ve ileri değişmedi. (Repertuvarın başlangıç kayıtları eski 5–7 aralığıyla yazılmıştı; Aşama 9'da repertuvar kaldırıldı.)
- e2e Q'daki "sus yerine uzatma" adımı zamanlamaya duyarlı (yük altında bir kez kesinti görülmedi; tek başına geçer).
- **Aşama 6 sade menü** (yalnız geliştirici sitesinde, kullanıcının kararı): `CONFIG.UI.YENI_DUZEN` (varsayılan false; geliştiricide true,
  `setPublished`; kullanıcı sitesine ayarlar.json ile; "Yayın ayarlarını indir" uyarı yazar; Ayarlar → Görünüm → "Yeni düzen"). `yeniDuzen()`
  = yeni tema + YENI_DUZEN → `<html data-yeni-duzen>` (`applyTheme`). Üst menü: Alıştırma · Sınav · Kendi sınavını hazırla · Ezgi · Ritim ·
  (Laboratuvar) · Ayarlar · Yardım; "Tek ses", "Serbest çalışma", eski "Alıştırma" ve "Önceki testlerim" bağlantıları gizli (Önceki testlerim
  sağ alttaki düğmede). Alıştırma'nın alt sekmeleri üst çubuğun altında (`#pracNav`, `html[data-prac-nav]`): Tek ses (#tek-ses = ana ekran) ·
  Akor (#akor = tek soru) · Serbest çalışma (#serbest-calisma = alıştırma dizisi). Eski adresler yönlenir (nav.js `TO_NEW`: #ana-sayfa → #tek-ses,
  #serbest → #akor, #alistirma → #serbest-calisma; kapı kapalıyken `TO_OLD` tersine). Serbest çalışma sekmeleri (Tek soru / Alıştırma / Ezgi /
  Ritim bağlantıları) ve panel başlığı gizli; işlevler yerinde. e2e: geliştirici senaryoları eski menüyle açılır (`openPage(…, { duzen: true })`
  ile yeni); Y senaryosunun başı yeni menüyü denetler.
- **Aşama 7 görünüm** (yalnız `html[data-yeni-duzen]`, tema-yeni.css → "istek-7 Aşama 7"): ≥ 1100 px tam genişlik (`.app` max-width yok,
  yanlarda `--gutter` 28 px; ≥ 1800 px 32 px ve metin satırları ≤ 90ch), ezgi/ritim bölümleri de tam genişlik. Üst çubukta marka, menü
  bağlantıları, düğmeler ve simgeler tek dikey eksende (bağlantılar 40 px yükseklik, satır yüksekliği 1; "Kendi sınavını hazırla"nın `.sub`
  sınıfından gelen genel 4 px üst boşluğu onu aşağı itiyordu). Hata: seçili menü sekmesinin hover'ı (`.top > #menuList a:hover` daha özgül
  olduğu için) dolguyu kaldırıyordu → koyu modda koyu zemin üzerinde koyu yazı; seçili sekme, alt sekme, seçili çip ve sekmelerde hover'da
  dolgu ve yazı rengi korunur (kontrast açık 10,5:1, koyu 10:1). Başlıklardaki dalgalı çizgi kaldırıldı (kıvılcım ✦ kaldı). Telefonda alt
  çubuktaki kısa düğme adı iki satıra inebilir. e2e Y: hover kontrastı, tek satır menü, tam genişlik, dalgalı çizgi yok; `ONLY=5`.
- **Aşama 8 geliştirici ayarlarında "Ezgi" ve "Ritim" sekmeleri** (js/settings.js `EZGI_GROUPS`, `RITIM_GROUPS`; yalnız geliştirici, `devOnly`):
  Ezgi: Genel (motor, çalım, yeniden dinleme, tonik akoru ve sonrası, tempo, yavaşlatma, kayıt, sekans) · Seviye: Başlangıç / Orta / İleri
  (ölçü ve nota aralığı, sıçrama sınırı, çevre, izinli ritim düzeyi `V2.LEVELS.*.RHYTHM_LV` (yeni; varsayılan seviyenin sırası, üretici bunu
  kullanır), karışım MIX, ton türleri, ölçüler, arpej) · Sınav · Puanlama · Dinleme ve bölütleme · Geri bildirim. Ritim: Genel · Seviyeler · Sınav
  · Toleranslar · Bitiş ve zaman aşımı · Ses ve titreşim. Her alanın altında kısa açıklama (`help` → `.field-help`); yeni alan türü `pair`
  ([en az, en çok]) ve sayı değerli seçim (`num`). Her sekmenin başında "Bu sekmeyi varsayılana dön" (yalnız MELODY ya da RHYTHM kişisel
  ayarlarını siler → temele, geliştiricide v2 / ritim açık). Eski "Ezgi tekrarı" ve "Ritim tekrarı" grupları Standart sınav sekmesinden
  kaldırıldı. Değişiklikler "Kaydet ve uygula" + "Yayın ayarlarını indir" ile ayarlar.json'a. e2e N.
- **Aşama 9 repertuvar kaldırıldı, laboratuvar sadeleşti**: js/repertuvar.js, `parseRepMeasure`, `repertoireEvents`, `eligibleRepertoire`,
  `transposeRepertoire`, `MELODY.REPERTOIRE_RATIO`, `MELODY.APPROVED_IDS`, onay akışı ve laboratuvardaki repertuvar / notlar / ayarlar bölümleri
  silindi. `generateEzgi` yalnız üreticiyi çağırır (v2 → generateMelodyV2, v1 → generateMelody; ezgiler değişmedi). Eski ayarlar.json ya da
  kişisel ayarda bu anahtarlar varsa `sanitizeOverrides` "bilinmeyen ayar" uyarısıyla atar (yayın bozulmaz). Laboratuvar: seviye, ton türü, ölçü,
  tohum, "♪ Ezgi üret", porte (gizli akorlar), "▶ Çal" / "■ Durdur", "⟳ Yeni tohum"; ezgi ayarları Ayarlar → Ezgi sekmesinde. `TEXTS.LAB` kısaldı.
