# İstek: Ritim tekrarı (en basit hâli: dokunarak)

Önce bu istemin tamamını docs/istek-6.md olarak kaydet; bağlam dolarsa buradan yeniden oku.
Siteyi baştan yazma; yalnızca adı geçen yerleri değiştir ve yeni dosyalar ekle. Bilgisayardaki son hâl üzerinde çalış. Mevcut parçaları yeniden kullan (CONFIG.MELODY.V2.RHYTHMS ritim kalıpları, fitTempo, Ezgi v2'nin başlangıçlar arası ritim puanlaması, eşleme ve geri bildirim yapısı); aynı işi yapan ikinci bir kod yazma, gerekiyorsa ortak fonksiyona ayır.
Aşamaları sırayla yap. Her aşamadan sonra npm test ve npm run e2e çalıştır; geçerse ayrı commit et. Çözemediğin bir sorun çıkarsa dur ve bana sor. GitHub'a gönderme.
Yeni ayarlar CONFIG.RHYTHM'e (açıklamalı), geliştirici ayarlar paneline ve validateConfig'e; yazılar CONFIG.TEXTS'e. Kararları CLAUDE.md'ye "Ritim tekrarı" başlığıyla işle.

## Temel kural
Ritim tekrarı önce yalnızca geliştirici sitesinde görünsün: CONFIG.RHYTHM.ENABLED (varsayılan false; geliştirici sitesinde true). Kullanıcı sitesine ancak ayarlar.json'da true olunca gelir. e2e'de kullanıcı sitesinin değişmediğini doğrula.

## Kararlar
- Görev: program kısa bir ritim çalar, öğrenci aynı ritmi DOKUNARAK tekrarlar. Mikrofon kullanılmaz (alkış algılama sonraki bir adım olabilir).
- Giriş: ekranda büyük bir "Vur" alanı (pointerdown; dokunmatik ve fare), klavyede Boşluk ve Enter. Her vuruşta kısa bir tık sesi ve görsel yanıp sönme; Android'de destek varsa çok kısa titreşim. Basılı tutmak süre anlamına gelmez; yalnızca vuruş anları ölçülür.
- Ritim göreli ölçülür (ezgideki gibi): öğrenci istediği an başlar, ilk vuruş başlangıçtır; kendi temposunda vurur. Genel hızlı/yavaş vurmak cezasız (yalnız bilgi). Puan, vuruşlar arası sürelerin hedef oranlarla uyumuna göre (fitTempo + mevcut RHYTHM_FULL / RHYTHM_PARTIAL eşikleri).
- Sus ve bağ: susun ve bağın süresi bir sonraki vuruşun gecikmesine yansır; bağlı notalar tek vuruş, sus vuruş değildir. Son notanın uzunluğu ölçülmez.
- Bitiş: beklenen vuruş sayısına ulaşılınca ya da son vuruştan sonra 2 sn sessizlikte (ya da "Bitirdim" düğmesiyle). Hiç başlanmazsa 15 sn sonra soru biter.
- Eksik/fazla vuruşlar eşlemeyle bulunur (atlanan, fazladan vuruş); tek bir hata tüm ritmi sıfırlamaz.

## AŞAMA 1 — Ritim üretici ve çalım (PURE + ses)
Yer: js/pure.js (generateRhythm), js/audio.js (playRhythm), CONFIG.RHYTHM.
- generateRhythm({seviye, ölçü, tohum}): mevcut RHYTHMS kalıplarından ölçüleri seçerek ritim dizisi üretir. Tohumlu.
- Seviyeler (3, öğrenci seçer; CONFIG.RHYTHM.LEVELS'ta düzenlenebilir):
  • Başlangıç: 2 ölçü, 4/4 ya da 3/4, LV 0 kalıpları (dörtlük, ikilik, birlik).
  • Orta: 2 ölçü, 4/4, 3/4, 6/8, LV 0–1 (sekizlik, noktalı dörtlük, dörtlük sus).
  • İleri: 4 ölçü, LV 0–2 (noktalı sekizlik + onaltılık, senkop, bağ, sekizlik sus).
  Aynı ölçü kalıbı üst üste en fazla 2 kez; son ölçü uzun bir notayla biter.
- Çalım: önce bir ölçü metronom sayımı (yalnız tempo duygusu için, ilk vuruş daha vurgulu), sonra ritim tek perdede kısa, vurmalı bir sesle (tahta blok benzeri sentez ya da piyanoda tek nota, kısa). Tempo 70–90 BPM (ayar). Çalım sayısı: çalışmada 2, sınavda CONFIG.RHYTHM.EXAM_PLAY_COUNT (varsayılan 1); "Tekrar çal" sınavda 1 kez.
- Mobilde mevcut yarı çift yönlü ses kuralına gerek yok (mikrofon kullanılmıyor); ritim çalarken mikrofon açıksa kapat.
- Birim testleri: ölçü doluluğu, seviye kuralları, tekrar üretilebilirlik.

## AŞAMA 2 — Değerlendirme (PURE)
Yer: js/pure.js (scoreRhythmTaps, rhythmFeedback; Ezgi v2'nin ritim kısmını ortak fonksiyona ayırarak kullan).
- Girdi: vuruş zamanları (ms, performance.now). Hedef: vuruş başlangıçları (dörtlük cinsinden).
- Eşleme → tempo katsayısı (fitTempo) → her vuruş için kayma oranı (vuruşun yüzdesi) → tam/kısmi/sıfır puan; atlanan vuruş 0, fazla vuruş küçük kesinti. Toplam 100.
- Geri bildirim (en fazla 3, kibar, kısa): "2. ölçüdeki sustan sonra biraz erken vurdun.", "Noktalı ritmi eşit vurdun.", "3. vuruşu atladın.", "Genel olarak hızlandın." Hata yoksa kısa övgü.
- Birim testleri: kusursuz; tümü %20 hızlı (ceza yok); ±%15 rastgele kayma (yüksek puan); noktalı ritim eşit vurulmuş; sus atlanmış (erken giriş); bir vuruş eksik; bir vuruş fazla.

## AŞAMA 3 — Arayüz
Yer: js/nav.js ve js/yeni.js (üst çubukta "Ritim" seçeneği; Serbest çalışma türü olarak da), yeni js/ritim.js, css/tema-yeni.css (açık ve koyu mod), js/custom.js, js/summary.js, geçmiş.
- Ekran sade: seviye seçimi (yan panelde), büyük "▶ Dinle" düğmesi, sonra büyük "Vur" alanı (telefonda ekranın alt yarısı), kısa talimat: "Dinle, sonra aynı ritmi vur."
- Sonuç: ritim notası (tek çizgili ritim portesi, ölçü çizgileri, suslar ve bağlar dahil) ve altında zaman çizelgesi: hedef vuruşlar ve senin vuruşların üst üste (yumuşak renkler, kırmızı yok); puan ve en fazla 3 açıklama; "Tekrar dene" (aynı ritim, en iyi deneme sayılır) ve "Sonraki".
- Serbest çalışma: tek ritim ya da alıştırma dizisi (sayı ya da "Ben durdurana kadar").
- Kendi sınavını hazırla: ritim soru sayısı (0–20), seviye, çalım sayısı, tempo aralığı, tolerans (esnek/orta/sıkı).
- Standart sınav: sonunda ayrı "Ritim tekrarı" bölümü; soru sayısı CONFIG.RHYTHM.EXAM_COUNT (varsayılan 0 = bölüm yok; geliştirici açar).
- Önceki testlerim ve teşhis: ritim sonuçları (ortalama puan, en sık hata türü) eklensin; eski kayıtlar bozulmasın.
- Zorlanılan konular listesine ritim kalıpları da eklenebilsin (ör. "Noktalı ritim", "Sus sonrası giriş").

## AŞAMA 4 — Test
- e2e: sanal vuruşlarla (rastgele ±%15 kayma, genel %20 hızlı, bir eksik vuruş) ritim akışı; masaüstünde Boşluk tuşu, telefon görünümünde dokunma.
- Kullanıcı sitesinde (ENABLED false) "Ritim" görünmüyor.
- Playwright ile ritim ekranı ve sonuç ekranının açık/koyu mod, masaüstü ve telefon görüntüleri: docs/tasarim/sonuc-4/.

## Bitince
Türkçe kısa özet: değişen dosyalar ve fonksiyonlar, test sonuçları, gerçek telefonda denememiz gerekenler (dokunma gecikmesi hissi, tık sesi), sorularım.
