# İstek: Düzen ayarları, koyu mod, mobil ses ve algılama + Ezgi tekrarı

Önce bu istemin tamamını docs/istek-4.md olarak kaydet; bağlam dolarsa buradan yeniden oku.
Siteyi baştan yazma; yalnızca adı geçen yerleri değiştir ve yeni dosyalar ekle. Bilgisayardaki son hâl üzerinde çalış (yeni tema: css/tema-yeni.css, js/yeni.js; iki site düzeni).
İki bölüm var: önce BÖLÜM A, sonra BÖLÜM B. Her aşamadan sonra npm test ve npm run e2e çalıştır; geçerse ayrı commit et. Çözemediğin bir sorun çıkarsa dur ve bana sor. GitHub'a gönderme.
Yeni her ayar CONFIG'e (açıklamalı), geliştirici sitesindeki ayarlar paneline ve validateConfig'e; yeni her yazı CONFIG.TEXTS'e eklensin. Kaydedilen yeni veriler için sürüm numaralı anahtar (geliştirici sitesinde solfejlab.dev. önekiyle). Kararları CLAUDE.md'ye işle.

## Temel kural (değişmedi)
Bu istemdeki bütün görünüm ve davranış değişiklikleri yalnızca yeni temada (CONFIG.UI.THEME = 'yeni', geliştirici sitesi) görünsün. Kullanıcı sitesi (ayarlar.json'da tema yokken 'klasik') bugünkü hâliyle AYNEN kalsın; e2e'deki kullanıcı sitesi parmak izi testi geçmeye devam etmeli. İSTİSNA: A4 ve A5'teki mobil ses ve algılama düzeltmeleri hata düzeltmesidir; bunlar CONFIG.AUDIO.MOBILE_FIX ayarına bağlansın: geliştirici sitesinde açık, kullanıcı sitesinde ayarlar.json ile açılana kadar kapalı.

# BÖLÜM A — Düzen, koyu mod, mobil ses ve algılama

## A1 — Yeniden boyutlandırılabilir panel ve düzen ayarları
Yer: js/yeni.js, css/tema-yeni.css, yeni CONFIG.LAYOUT, ayarlar paneli (Görünüm sekmesi).
- Bilgisayarda (geniş ekran) çalışma alanı ile seçenekler paneli arasındaki kenar tutulup sürüklenerek panel genişliği değiştirilebilsin. Kenarda görünür, ince bir tutamak olsun (fare üzerine gelince imleç değişsin; pointer olaylarıyla dokunmatik ekranda da sürüklenebilsin). Klavyeyle de ayarlanabilsin (tutamak odaktayken ←/→). Çift tıklama varsayılan genişliğe döndürsün.
- Sınırlar: panel en az 280 px, en fazla ekranın %50'si; çalışma alanı en az 480 px. Sınırlar CONFIG.LAYOUT'ta.
- Porte/grafik alanının yüksekliği de (açıkken) alt kenarından sürüklenerek değiştirilebilsin.
- Ayarlar → Görünüm'de "Düzen" grubu:
  • Seçenekler paneli: sağda / solda
  • Panel genişliği (kaydırıcı; sürüklemeyle aynı değer)
  • Porte yüksekliği
  • Yazı boyutu: küçük / normal / büyük / çok büyük (tüm arayüzü ölçekler)
  • Yoğunluk: sıkı / normal / ferah (boşluklar)
  • Yönlendirme yazısı boyutu
  • "Düzeni sıfırla" düğmesi
- Kişinin düzen değişiklikleri kendi tarayıcısında saklansın (solfejlab.layout.v1). ayarlar.json'daki düzen değerleri yalnızca varsayılan olsun; kişi değiştirdiyse kişinin ayarı geçerli.
- Geliştirici sitesinde ek olarak "Düzen düzenleme modu": açılınca çalışma alanındaki kartlar (Okunacak sesler, Öneriler/Süreklilik, porte) ve seçenekler panelindeki gruplar sürükle-bırak ile yeniden sıralanabilsin; kart başlıklarında tutamak görünsün. Bu sıralama ve panel genişliği "Yayın ayarlarını indir" ile ayarlar.json'a girsin (CONFIG.LAYOUT.ORDER, CONFIG.LAYOUT.PANEL_WIDTH); böylece kullanıcıların varsayılan düzeni olur. Kullanıcı sitesinde bu mod yok.
- Telefon ve tablette sürükleyerek boyutlandırma yok (tek sütun kalır); yazı boyutu ve yoğunluk ayarları orada da geçerli.

## A2 — Koyu mod
Yer: css/tema-yeni.css (:root değişkenleri), js/yeni.js, CONFIG.UI.COLOR_MODE ('acik' | 'koyu' | 'sistem'), Görünüm ayarları, üst çubuk.
- Yeni temanın açık ve koyu iki hâli olsun. Varsayılan 'sistem' (cihaz ayarına göre, prefers-color-scheme). Üst çubukta küçük bir ay/güneş düğmesiyle de değiştirilebilsin; seçim kişisel ayar olarak saklansın.
- Koyu mod simsiyah OLMASIN; aynı paletin sıcak, koyu hâli. Başlangıç değerleri (kontrast için gerekirse ayarla, değişikliği özette yaz):
  • Zemin: #1F1B16 (sıcak koyu kahve-gri)
  • Yüzey/kart: #29241D
  • İkincil yüzey: #353027
  • Metin: #F2EADC (krem)
  • Soluk metin: #B9AE9B
  • Konturlar: krem rengin %40 opaklığı (rgba(242,234,220,.4)); öne çıkan kartlarda %70
  • Vurgu 1 (sarı): #F4BE2C (aynı; üzerindeki yazı #1F1B16)
  • Vurgu 2 (turuncu-kırmızı): #F2704F
  • Perde bölgeleri: içinde #4FB37A, sınırda #F4BE2C, dışında #F2704F
  • Sert gölge: rgba(0,0,0,.55)
  • Birincil düğme: krem dolgu (#F2EADC) + koyu yazı
- Açık mod da daha az göz yorsun: zemini bir ton yumuşat (ör. #F3ECDF), konturları 1.5 px yap, büyük krem alanların parlaklığını azalt.
- Yazı/zemin kontrastı her iki modda en az WCAG AA (4.5:1) olsun; ölç ve özette bildir.
- Porte (canvas), grafikler, yan panel, Önceki testlerim paneli, uyarılar ve tüm durum renkleri koyu modda da doğru çizilsin: canvas renkleri CSS değişkenlerinden okunsun, mod değişince yeniden çizilsin.
- Mod değişimi sayfa yenilemeden anında olsun; açılışta beyaz parlama olmasın (mod, sayfa çizilmeden önce uygulanır).

## A3 — Ekran görüntülerinden görünür düzeltmeler
- "Piyano örnekleri yüklenemedi…" uyarısı geniş bir bant olmasın: küçük, kapatılabilir bir bildirim olsun. Kullanıcıya kısa metin ("Piyano sesi yüklenemedi, basit ses kullanılıyor."), ayrıntı yalnızca geliştirici sitesinde.
- Seçenekler panelindeki "Gürültü eşiği (RMS)" ve "Algılama: YIN" gibi teknik öğeler kullanıcı görünümünde gizli kalsın.
- Telefonda alttaki düğme çubuğu ekranın büyük kısmını kaplıyor: daha kompakt yap (tek satırda büyük birincil düğme + diğerleri etiketli küçük ikon düğmeleri). Sağ alttaki "Önceki testlerim" düğmesi içerikle ve düğme çubuğuyla çakışmasın.
- Talimatlar tek kısa cümle kalsın (ör. "'na' diye söyle ve sesi tut.").

## A4 — Mobil ses: "telefon görüşmesi" sorunu
Sorun: Telefonda mikrofon açıkken cihaz ses oturumunu görüşme moduna alıyor; ses yalnızca ahizeden ve kısık geliyor. Bugün mikrofon sürekli açık tutuluyor (js/mic.js startMic; js/audio.js setAudioSession('play-and-record')).
Yer: js/mic.js (startMic, stopMic), js/audio.js (setAudioSession, çalma fonksiyonları), js/app.js (çalma ↔ dinleme geçişleri), CONFIG.AUDIO.
- Yarı çift yönlü (half-duplex) ses: telefon ve tablette referans ses/akor/melodi ÇALARKEN mikrofon akışının izleri tamamen bırakılsın (track.stop) ve ses oturumu 'playback' olsun; çalma bitince (kuyruk sönünce) mikrofon yeniden açılsın ve oturum 'play-and-record' olsun. İzin bir kez verildikten sonra yeniden sorulmamalı. Yeniden açılma süresini ölç ve LISTEN_DELAY ile birleştir; mikrofon hazır olana kadar "Hazırlanıyor…", hazır olunca "Şimdi söyle" göster.
- Bunu CONFIG.AUDIO.DUPLEX ('otomatik' | 'yari' | 'tam') yönetsin: 'otomatik' = dokunmatik cihazlarda yarı, bilgisayarda tam (bugünkü davranış). Geliştirici sitesinde değiştirilebilsin.
- Çıkış seviyesi: mobilde ana kazancı ve Tone.js düzeyini gözden geçir; bozulmadan daha yüksek çıkış için ana zincire hafif bir sınırlayıcı (DynamicsCompressor, limiter ayarlı) ekle. Ayarlar'da kişisel "Ses düzeyi" kaydırıcısı olsun.
- Kulaklık takılıysa (algılanabiliyorsa) tam çift yönlüye geçilebilir; algılanamıyorsa varsayılan yarı kalsın.
- Ses yine kısık gelirse kısa ipucu: "Ses kısık mı? Kulaklık takın ya da hoparlörü açın."
- iOS Safari ve Android Chrome davranışını CLAUDE.md'ye yaz; gerçek cihazda denememiz gereken adımları özette listele.

## A5 — Mobilde algılama kalitesi
Yer: js/app.js (frame), js/mic.js, js/pure.js (YinDetector, MedianFilter, SustainTracker), CONFIG.PITCH.
- Ölçümü ekran çiziminden ayır: perde analizi requestAnimationFrame'e bağlı kalmasın (telefonda kare atlıyor). AudioWorklet ile sabit adımlarla (ör. 512–1024 örnek) analiz penceresi topla; perde hesabı sabit aralıkla yapılsın; çizim rAF ile ayrı kalsın. AudioWorklet yoksa bugünkü yönteme dön.
- Gürültü eşiğini otomatik ayarla: mikrofon her açıldığında ilk ~0,7 sn oda gürültüsünü ölç, eşiği gürültü + 10 dB yap (CONFIG sınırları içinde). Telefon mikrofonları genelde daha kısık; sabit −40 dB eşik sesi kesik algılatıyor olabilir.
- Tarayıcının gerçekten uyguladığı mikrofon ayarlarını (track.getSettings(): echoCancellation, noiseSuppression, autoGainControl, sampleRate, channelCount) kaydet; telefon bu işlemleri kapatmıyorsa geliştirici sitesinde göster.
- Mobil için ayrı başlangıç değerleri (CONFIG.PITCH.MOBILE): MIN_CLARITY (ör. 0.72), medyan filtre penceresi (5 kare), tutmadaki kopma affı (ör. 100 ms). Masaüstü değerleri değişmesin.
- Geliştirici sitesinde "Algılama tanılama" paneli: canlı RMS, netlik, bulunan perde, son 10 sn'de geçerli kare oranı, kare aralığı (ms), örnekleme hızı, uygulanan mikrofon ayarları; "Tanılama kaydını indir" düğmesi (yalnızca bu sayılar, JSON; ses kaydı YOK).
- Birim testleri: otomatik eşik hesabı, mobil profilin seçilmesi. e2e: sanal şarkıcıyla telefon görünümünde düşük seviyeli (−45 dB) ses doğru algılanıyor.

# BÖLÜM B — Ezgi (melodi) tekrarı
Bölüm A bittikten ve testleri geçtikten sonra başla. Ezgi de yalnızca yeni temada (geliştirici sitesinde) görünsün; kullanıcı sitesinde biz açana kadar yok.

## B0 — Verilen kararlar
- Söyleme biçimi: serbest akış. Öğrenci melodinin tamamını kesintisiz söyler, sonra değerlendirilir. Nota nota kilit YOK. Amaç sınava yakın olmak; %100 doğruluk beklenmez, kısmi puan verilir.
- Hece: "na".
- Değerlendirme: perde ve ritim birlikte, eşit ağırlık (%50 perde, %50 ritim; ayarlanabilir).
- Küçük ritim kaymaları hata sayılmaz. Esnek tolerans (varsayılan): vuruşun %25'ine kadar kayma tam puan, %50'ye kadar kısmi puan (doğrusal azalan), ötesi o nota için ritim puanı 0. Perde için de tolerans: ±20 sent tam, ±50 sent'e kadar kısmi. Hepsi ayarlanabilir.
- Söyleme sırasında "yanlış" uyarısı ve kırmızı işaret GÖSTERME. Hatalar melodi bittikten sonra (sınavda sınav sonunda da özet olarak) kibar, kısa ve net cümlelerle açıklansın. Örnekler: "3. notayı biraz pes söyledin.", "5. notayı biraz erken bitirdin.", "Ritim genel olarak hızlandı." En fazla 3 açıklama, en önemlileri önce; hiç hata yoksa kısa bir övgü.
- Çalınma sayısı: varsayılan 3 (CONFIG.MELODY.PLAY_COUNT); geliştirici ayarlarından ve "Kendi sınavını hazırla"dan değiştirilebilsin.
- Melodiden önce tonik akoru çalınsın, ardından melodi.
- Öğrenci istediği an başlasın (metronom sayımı yok). Ritim bu yüzden GÖRELİ ölçülsün: öğrencinin kendi temposu, söylediği nota sürelerinden tahmin edilir; nota süreleri bu tempoya göre normalize edilip hedef süre oranlarıyla karşılaştırılır. Genel tempo farkı (biraz hızlı/yavaş söylemek) cezalandırılmasın, yalnızca notalar arası oran hataları puanı etkilesin. Tempo çok farklıysa (ör. %30'dan fazla) bunu yalnızca bilgi olarak geri bildirimde söyle.
- Seviyeler: Başlangıç 4–5 nota, Orta 6–7 nota, İleri 8–10 nota.
- Tonlar: majör, doğal minör, armonik minör (armonik minör orta ve ileri seviyede).
- Ritim değerleri seviyeye göre: Başlangıç dörtlük ve ikilik, 4/4. Orta: sekizlik eklenir, 3/4 de olabilir. İleri: noktalı dörtlük ve 6/8 de olabilir.
- Tempo: 70–90 BPM arası (ayarlanabilir).
- Yer: Sınavda ayrı bölüm, Serbest çalışmada, "Kendi sınavını hazırla"da ve üstteki seçenek çubuğunda ayrı "Ezgi" seçeneği (yeni temada ana sayfa kutucukları yok).

## B1 — Ezgi üreticisi (PURE)
Yer: js/pure.js (yeni fonksiyonlar), js/config.js (CONFIG.MELODY).
- generateMelody({seviye, ton, dizi, register, tohum}) → nota listesi (perde + süre) ve ölçü bilgisi. Tohumlu; aynı tohum aynı melodiyi üretsin.
- Kurallar: tonik ya da dominantla başla, tonikle bitir; çoğunlukla adım (varsayılan en az %60); sıçrama sınırı seviyeye göre (Başlangıç en fazla 3'lü, Orta 5'li, İleri oktav); 4'lü ve üstü sıçramadan sonra ters yönde adım; armonik minörde artık 2'li yalnızca orta/ileri; aynı notanın 3 kez üst üste gelmemesi; melodi register sınırına ve öğrencinin ses aralığı ayarına sığsın.
- Ritim kalıpları ölçüyü tam doldursun; son nota uzun değer olsun.
- Doğru enharmonik yazım mevcut kuralla (harf adımı + yarım ses).
- Birim testleri: kurallara uyum (1000 tohumla), ölçü doluluğu, register, tekrar üretilebilirlik.

## B2 — Çalma
Yer: js/audio.js (playbackPlan ve yeni playMelody), CONFIG.MELODY.
- Önce tonik akoru (kısa), kısa bir sessizlik, sonra melodi seçilen tempoda; PLAY_COUNT kadar, aralarında kısa ara. "Tekrar çal" düğmesi sınavda ayara göre sınırlansın.
- Piyano (Tone.js) yoksa mevcut yedek sentez kullanılsın.

## B3 — Kayıt ve değerlendirme (PURE çekirdek)
Yer: js/pure.js (segmentNotes, alignMelody, scoreMelody, melodyFeedback), js/app.js (frame içindeki ölçüm).
- Söyleme süresince her karenin (zaman, frekans, netlik, seviye) kaydını tut. Mikrofon sesi kaydedilmez ve hiçbir yere gönderilmez; yalnızca bu ölçümler bellekte tutulur.
- Bitiş: sessizlik (ör. 1,5 sn) ya da "Bitirdim" düğmesi; ayrıca en uzun süre sınırı.
- segmentNotes: perde çizgisini notalara böl (perde değişimi + kısa sessizlikler; median filtreden geçmiş değerle). Çok kısa parçaları (ör. <80 ms) yok say; vibrato ve kaymaları tek nota say.
- alignMelody: söylenen nota dizisini hedefle eşleştir (düzenleme uzaklığı / dinamik programlama); atlanan, fazla ve yanlış notaları bul. Oktav toleransı ayarı burada da geçerli olsun.
- scoreMelody: her nota için perde puanı ve ritim puanı (yukarıdaki toleranslarla, göreli tempo), toplam 100 üzerinden; ağırlıklar CONFIG'ten.
- melodyFeedback: en önemli en fazla 3 hatayı kibar, kısa Türkçe cümlelere çevir (metinler CONFIG.TEXTS.MELODY'de, değiştirilebilir).
- Birim testleri: yapay perde çizgileriyle (tam doğru, %20 ritim kayması → tam puana yakın, bir nota pes, bir nota atlanmış, tümü %15 hızlı → ceza yok).

## B4 — Arayüz ve yerleşim
Yer: js/nav.js ve js/yeni.js (yeni bölüm #ezgi ve üst çubukta "Ezgi" seçeneği), Sınav bölümü, Serbest çalışma, js/custom.js, js/summary.js, js/staff.js.
- Söyleme sırasında: sade "Dinliyor…" durumu ve hafif bir ses seviyesi göstergesi; hedef notalar gizli; Hz yok; hata işareti yok. Mobilde A4'teki yarı çift yönlü kural burada da geçerli (melodi çalarken mikrofon kapalı, bitince açılır).
- Bitince: puan (perde ve ritim ayrı), portede hedef melodi ile söylenen notalar üst üste (renkler yumuşak, kırmızı değil; açık ve koyu modda okunur), kısa açıklamalar, "Tekrar dene" ve "Sonraki".
- Serbest çalışma: "Ezgi" seçeneği; seviye, ton, tek melodi ya da alıştırma dizisi (sayı ya da "Ben durdurana kadar").
- Kendi sınavını hazırla: ezgi soru sayısı (0–20), seviye, tonlar, çalınma sayısı, tempo aralığı, ritim toleransı (esnek/orta/sıkı).
- Standart sınav: ayrı bir "Ezgi tekrarı" bölümü; varsayılan soru sayısı CONFIG'te (ör. 3), standart sınavda açılıp kapatılabilsin.
- Teşhis ve Önceki testlerim: ezgi sonuçları (ortalama perde ve ritim puanı, en sık hata türü) eklensin; eski kayıtlar bozulmasın.

## B5 — Uçtan uca test
- Sanal şarkıcıya melodi söyleme ekle: rastgele küçük zaman kaymaları (±%15), hafif perde sapmaları ve bir senaryoda bir notayı atlama. Beklenen: küçük kaymalar yüksek puan, atlanan nota doğru açıklanıyor.
- Telefon görünümünde de çalıştır.

# Bitince
Bana Türkçe bir özet ver:
- Her aşamada ne değişti (dosya ve fonksiyonlar)
- Açık ve koyu mod renklerinin son hâli ve kontrast sonuçları
- Test sonuçları
- Gerçek telefonda (iPhone ve Android) ve gerçek sesle denememiz gerekenlerin kısa listesi
- Sorularım (varsa)
Playwright ile geliştirici sitesinin açık ve koyu modda masaüstü, tablet ve telefon ekran görüntülerini (ezgi ekranı dahil) docs/tasarim/sonuc-2/ klasörüne kaydet.
