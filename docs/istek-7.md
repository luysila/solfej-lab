# İstek 7: Düzeltmeler, menü sadeleştirme, mobil ses, ezgi ve ritim iyileştirmeleri

Önce bu istemin tamamını docs/istek-7.md olarak kaydet; bağlam dolarsa buradan yeniden oku.
Siteyi baştan yazma; yalnızca adı geçen yerleri değiştir. Bilgisayardaki son hâl üzerinde çalış.
Aşamaları sırayla yap. Her aşamadan sonra npm test ve npm run e2e çalıştır; geçerse ayrı commit et. Çözemediğin ya da iki türlü anlaşılabilecek bir şey çıkarsa dur ve bana sor. GitHub'a gönderme.
Yeni ayarlar CONFIG'e (açıklamalı), geliştirici ayarlar paneline ve validateConfig'e; yazılar CONFIG.TEXTS'e. Kararları CLAUDE.md'ye işle.

Not: Kullanıcı sitesi ayarlar.json ile zaten yeni temayı ve MOBILE_FIX'i kullanıyor. Bu yüzden düzen, menü ve hata düzeltmeleri gönderilince öğrencilere de yansır (bu istenen bir şey). Ezgi v2 (MELODY.ENGINE) ve ritim (RHYTHM.ENABLED) kapıları olduğu gibi kalsın: bunlar yine yalnız geliştirici sitesinde.

## AŞAMA 1 — Durdurunca her şey dursun (hata)
Sorun: Sınav ezgi ya da nota sesleri bitmeden durdurulunca/bitirilince ezgiler çalmaya devam ediyor.
Yer: js/audio.js (stopAllSound ve tüm çalma fonksiyonları: playHarmonic, playMelodic, playMelody/ezgi çalımı, playRhythm, metronom sayımı, tonik akoru), js/ezgi.js, js/ritim.js, js/app.js (Durdur, Testi bitir, Duraklat, bölüm değiştirme, sayfa gizlenmesi).
- Tek bir merkezi "hepsini durdur" işlevi olsun: zamanlanmış bütün sesleri (Tone.js Sampler releaseAll + Transport/zamanlanmış olaylar, yedek sentezin osilatörleri), bütün setTimeout/zamanlayıcıları, metronomu, dinleme ve kaydı anında durdursun. Her çalım bir "çalım kimliği" taşısın; durdurulan çalımın geç kalan olayları hiçbir şey çalmasın.
- Testi bitir, Durdur, Duraklat, bölüm değiştirme, menüden başka sekmeye geçme ve sayfanın arka plana geçmesi bu işlevi çağırsın.
- e2e: ezgi çalarken, akor çalarken ve ritim çalarken "Testi bitir" → 300 ms içinde ses çıkışı sıfır ve yeni nota başlamıyor.

## AŞAMA 2 — Mobil ve tablette ses (telefon görüşmesi modu)
Sorun: Telefon ve tablette notalar ilk 2–3 kez duyuluyor, sonra hiç duyulmuyor. Ses telefon görüşmesindeymiş gibi ahizeden ve kısık geliyor; görüşme modu algılamayı da zorlaştırıyor olabilir. Mevcut yarı çift yönlü düzen (js/mic.js halfDuplex, resolveDuplex; js/audio.js setAudioSession) sorunu çözmemiş.
Yer: js/audio.js, js/mic.js, js/app.js, js/ezgi.js, js/ritim.js, js/tanilama.js, CONFIG.AUDIO.
- Önce nedeni bul ve CLAUDE.md'ye yaz. Olası nedenler: mikrofon her açılıp kapandığında AudioContext'in 'suspended' ya da iOS'ta 'interrupted' durumuna düşüp geri dönmemesi; Tone.js'nin kendi bağlamının askıda kalması; ses oturumu türünün (navigator.audioSession.type) 'play-and-record'da kalması; getUserMedia'nın sık açılıp kapanması.
- Hedef: referans sesler, akorlar, ezgi ve ritim HER ZAMAN hoparlörden, normal medya sesi düzeyinde çıksın.
  • Her çalımdan hemen önce: mikrofon izleri tamamen bırakılmış olsun (track.stop, kaynak düğümü ayrılmış), ses oturumu 'playback', AudioContext 'running' (değilse resume; 'interrupted'/'closed' ise yeniden kur ve Tone.js'yi yeni bağlama bağla). Bunu doğrulamadan çalmaya başlama.
  • Dinlemeye geçerken mikrofonu aç, oturumu 'play-and-record' yap; dinleme bitince mikrofonu hemen bırak ve oturumu 'playback'e döndür. Mikrofon yalnız gerçekten dinlerken açık olsun (soru aralarında, sonuç ekranında, menüde kapalı).
  • AudioContext 'statechange' olayını dinle; beklenmedik askıya alınmada sonraki dokunuşta sessizce sürdür, gerekiyorsa kısa bir "Sesi açmak için dokun" düğmesi göster.
  • Mikrofon kısıtları mobilde de echoCancellation/noiseSuppression/autoGainControl kapalı kalsın; uygulanan değerleri tanılamaya yaz.
- Tanılama paneline (geliştirici) ses olay günlüğü ekle: her çalım ve dinleme için zaman, AudioContext durumu, audioSession.type, mikrofon açık/kapalı, çalım başarılı mı. "Tanılama kaydını indir" bu günlüğü de içersin (ses kaydı yok).
- e2e (telefon görünümü): art arda 10 soru çal → her çalımda AudioContext 'running', mikrofon kapalı, oturum 'playback'; her dinlemede mikrofon açık.
- Gerçek iPhone ve Android'de denememiz gereken adımları özette listele.

## AŞAMA 3 — Ezgi: dinlerken "algılıyorum" çubuğu ve tolerans
Yer: js/ezgi.js (dinleme ekranı, render), css/tema-yeni.css, CONFIG.MELODY.
- Dinleme sırasında YouTube zaman çizelgesi gibi yatay bir çubuk: soldan sağa zamanla ilerler; ses algılanan anlar YEŞİL, sessiz anlar açık gri/soluk dolgu. Çubuğun uzunluğu en uzun dinleme süresine (MAX_SING_FACTOR'dan hesaplanan) karşılık gelsin; nota sınırı, nota sayısı, ölçü çizgisi ya da ritim kalıbını belli eden hiçbir işaret OLMASIN. Perde/nota bilgisi gösterme. Açık ve koyu modda okunur.
- Tolerans: konservatuvarda sarı bant (WARNING_CENTS, şu an ±35) genelde doğru kabul edildiği için ezgide sarı bant içindeki her nota TAM puan alsın: PITCH_FULL_CENTS varsayılanı WARNING_CENTS değerini izlesin (35), kısmi puan ±60 sente kadar (PITCH_PARTIAL_CENTS 60). Hem v1 hem v2'de geçerli. Geliştirici ayarından değiştirilebilir.
- Birim testi: 30 sent sapma tam puan; 50 sent kısmi.

## AŞAMA 4 — Ezgi ve ritim: tek çalım + bir kez yeniden dinleme hakkı; cevap gizleme
Yer: js/ezgi.js, js/ritim.js, CONFIG.MELODY, CONFIG.RHYTHM.
- Ezgi ve ritim varsayılan olarak bir kez çalınsın (ezgide önce tonik akoru, ritimde önce bir ölçü sayım). Sonra isteğe bağlı "Bir kez daha dinle" düğmesi: soru başına yalnız 1 kez kullanılabilsin, kullanılınca kapansın. Bu, sınavda ve çalışmada aynı. Ayarlar: MELODY.PLAY_COUNT 1, MELODY.REPLAYS 1, RHYTHM.PLAY_COUNT 1, RHYTHM.REPLAYS 1 (geliştirici değiştirebilir; eski EXAM_REPLAYS ayarlarını bunlarla birleştir, eski kayıtlı ayarlar bozulmasın).
- Cevap niteliğinde hiçbir şey soru sırasında görünmesin: ritimde sağ alttaki vuruş sayısı, üstteki süre değerleri; ezgide nota sayısı, ölçü sayısı, tempo, ölçü türü vb. Bunlar yalnız sonuçta görünsün: çalışmada her sorunun sonuç ekranında, sınavda ise yalnız test bittikten sonraki özet ve sonuç ekranında. Sınav sırasında soru sonuçları da gösterilmesin (yalnız "Kaydedildi" gibi nötr bir onay).
- e2e: sınavda ritim ve ezgi sırasında DOM'da vuruş/nota sayısı ve süre değerleri görünmüyor; test bitince görünüyor. "Bir kez daha dinle" ikinci kez kullanılamıyor.

## AŞAMA 5 — Başlangıç seviyesi biraz daha zor
Yer: CONFIG.MELODY.V2.LEVELS ve RHYTHMS, CONFIG.RHYTHM.LEVELS, generateMelodyV2, generateRhythm.
- Ezgi başlangıç: bugünkü başlangıç ile orta arasında. 2 ölçü, 6–8 nota; LV0 kalıplarına ek olarak her ezgide en az bir, en fazla iki ölçüde LV1 öğesi (sekizlik çifti ya da noktalı dörtlük + sekizlik; sus yok); sıçrama ≤ 4'lü; tonik arpeji olabilir (en fazla bir kez).
- Ritim başlangıç: 2 ölçü; her ritimde en az bir LV1 öğesi (sekizlik çifti ya da noktalı dörtlük + sekizlik), suslar yok; aynı ölçü üst üste gelmesin.
- Orta ve ileri değişmesin. Birim testlerini yeni kurallara göre güncelle.

## AŞAMA 6 — Menü sadeleştirme
Yer: index.html (üst menü ve bölümler), js/nav.js, js/yeni.js (placeYeniLayout), js/drill.js, CONFIG.TEXTS.
- Üst menüden "Tek ses" ve "Serbest çalışma" sekmelerini kaldır. Yerine tek bir "Alıştırma" sekmesi olsun; içinde alt başlıklar (alt sekmeler):
  • Tek ses — bugünkü "Tek ses" ana ekranı (açılışta varsayılan bu)
  • Akor — bugünkü "tek soru" (aralık/akor seçip söyleme)
  • Serbest çalışma — bugünkü alıştırma dizisi (rastgele sorular, sayı ya da "Ben durdurana kadar")
  Hiçbir işlev kaybolmasın; yalnız yerleri değişsin. Eski adresler (#ana-sayfa, #serbest, #alistirma) yeni yerlerine yönlensin.
- Alıştırma içinden Ezgi ve Ritim seçeneklerini kaldır (aynı yere götürüyordu). Ezgi ve Ritim yalnız kendi üst sekmelerinden açılsın.
- Üst menü sırası: Alıştırma · Sınav · Kendi sınavını hazırla · Ezgi · Ritim · Ayarlar · Yardım (geliştiricide ayrıca Laboratuvar). Önceki testlerim sağ alttaki düğmede kalsın.
- e2e ve ekran görüntüsü senaryolarını yeni menüye göre güncelle.

## AŞAMA 7 — Görünüm düzeltmeleri
Yer: css/tema-yeni.css, js/duzen.js, index.html.
- Bilgisayarda sayfa ortada dar bir sütunda kalmasın; tüm genişliği kullansın (yanlarda yalnız makul kenar boşluğu, ör. 24–32 px). Çalışma alanı ve seçenekler paneli birlikte ekranı doldursun; panel genişliği ayarı ve sürükleme çalışmaya devam etsin. Çok geniş ekranlarda (≥1800 px) içerik yine de okunur kalsın (porte/çalışma alanı büyür, metin satırları aşırı uzamaz).
- Hizalama: üst çubuktaki menü yazıları, düğmeler ve ikonlar aynı dikey eksende ortalansın (aynı satır yüksekliği, aynı yatay çizgi). Bölüm başlıkları, kart başlıkları ve etiketler ortak bir hizalama ızgarasına otursun; aynı türden öğeler aynı sol kenarda ve aynı taban çizgisinde başlasın. Düzensiz kalan yerleri ekran görüntüleriyle kontrol et ve düzelt.
- Hata: üst menüde SEÇİLİ sekmenin üstüne fare gelince arka plan siyaha dönüyor ve yazı okunmuyor (ör. Alıştırma seçiliyken). Seçili sekmenin hover durumu ayrı tanımlansın: yazı her durumda okunur (açık ve koyu modda kontrast ≥ 4.5:1). Diğer düğmelerde de aynı hatayı ara ve düzelt.
- Başlıkların altındaki dalgalı kırmızı çizgiyi (süs) kaldır.

## AŞAMA 8 — Geliştirici ayarlarına "Ezgi" ve "Ritim" sekmeleri
Yer: js/settings.js (geliştirici ayarlar paneli), CONFIG.MELODY, CONFIG.RHYTHM.
- Ayarlar'da (yalnız geliştirici) ayrı "Ezgi" sekmesi: ezgi tekrarının bütün parametreleri, gruplu ve her biri için kısa Türkçe açıklamayla:
  • Genel: motor (v1/v2), çalım sayısı, yeniden dinleme hakkı, tonik akoru süresi, tempo aralığı, yavaşlatma seçenekleri
  • Seviyeler: her seviye için ölçü sayısı, nota aralığı, sıçrama sınırı, ezgi çevresi, izinli ritim düzeyi, ton türleri
  • Sınav: ezgi soru sayısı, seviye
  • Puanlama: perde/ritim ağırlığı, perde tam/kısmi sent, ritim tam/kısmi, aralık kredisi, tempo bilgi eşiği
  • Dinleme ve bölütleme: bitiş sessizliği, en uzun söyleme katsayısı, başlama zaman aşımı, en kısa nota, kopma, bölme sent/süre, seviye düşüşü (dB)
  • Geri bildirim: en fazla açıklama sayısı
- Aynı biçimde ayrı "Ritim" sekmesi (açık/kapalı, çalım ve yeniden dinleme, tempo, seviyeler, sınav soru sayısı, toleranslar, bitiş sessizliği, zaman aşımı, tık sesi ve titreşim).
- Her sekmede "Varsayılana dön". Değişiklikler "Yayın ayarlarını indir" ile ayarlar.json'a girsin.

## AŞAMA 9 — Ezgi laboratuvarını sadeleştir
Yer: js/ezgi-lab.js, js/repertuvar.js, CONFIG.MELODY.
- Laboratuvarda yalnız "üretilen ezgiler" kısmı kalsın: seviye, ton türü, ölçü, tohum, ezgi üret, portede göster, çal, "Yeni tohum".
- Repertuvar (besteciler, koral ve eser bölümleri, onay listesi, notlar) laboratuvardan tamamen kaldırılsın. Kamu malı eser kullanımı da kapatılsın: REPERTOIRE_RATIO 0, repertuvar verisi ve onay akışı koddan çıkarılsın (APPROVED_IDS dahil); eski ayarlar.json'da bu anahtarlar varsa yok sayılsın. Ezgiler yalnız üreticiden gelsin.
- İlgili testleri güncelle.

## Test ve çıktı
- npm test, npm run e2e.
- Playwright ekran görüntüleri: docs/tasarim/sonuc-5/ — masaüstü (geniş ekran, 1440 ve 1920 px), tablet ve telefon; açık ve koyu; Alıştırma (üç alt sekme), Ezgi dinleme çubuğu, Ritim sorusu, geliştirici Ezgi/Ritim ayar sekmeleri, seçili sekmenin hover durumu.

## Bitince
Türkçe kısa özet: her aşamada ne değişti (dosya ve fonksiyonlar), mobil ses sorununun bulunan nedeni ve çözümü, test sonuçları, gerçek telefonda (iPhone ve Android) denememiz gerekenler, sorularım.
