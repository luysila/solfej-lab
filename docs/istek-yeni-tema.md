# İstek: Yeni tema ve sadeleştirme (yalnızca geliştirici sitesinde)

Önce bu istemin tamamını docs/istek-yeni-tema.md olarak kaydet; bağlam dolarsa buradan yeniden oku.
Siteyi baştan yazma; yalnızca adı geçen yerleri değiştir ve yeni dosyalar ekle. Bilgisayardaki son hâl üzerinde çalış.
Aşamaları sırayla yap. Her aşamadan sonra npm test ve npm run e2e çalıştır; geçerse ayrı commit et. Çözemediğin bir sorun çıkarsa dur ve bana sor. GitHub'a gönderme.

## Temel kural: kullanıcı onaylamadan görmeyecek
- Bu istemdeki BÜTÜN değişiklikler tek bir ayara bağlı olsun: CONFIG.UI.THEME ('klasik' | 'yeni'). Varsayılan 'klasik'.
- Geliştirici sitesinde varsayılan 'yeni'; Ayarlar → Görünüm'de 'klasik' ile karşılaştırmak için geçiş anahtarı olsun.
- Kullanıcı sitesi temayı yalnızca ayarlar.json'dan alır. ayarlar.json değişmediği sürece kullanıcı sitesi bugünkü hâliyle AYNEN kalmalı (görünüm ve davranış). Bunu e2e ile doğrula.
- Yeni tema stilleri ayrı dosyada: css/tema-yeni.css (html[data-theme="yeni"] altında). Davranış farkları kodda tek bir yardımcıyla sorulsun (ör. isYeniTema()), dağınık if'ler olmasın.
- Kod ortak kalsın, kopyalanmasın.
- CLAUDE.md'ye "Yeni tema" bölümü ve "Temayı kullanıcıya açma" adımlarını ekle (geliştirici sitesinde THEME 'yeni' → Yayın ayarlarını indir → ayarlar.json'u klasöre koy → git push).

## AŞAMA 1 — Sadeleştirme (gereksiz bilgiyi kaldır)
Yer: js/ui.js, js/staff.js, index.html, css, CONFIG.TEXTS.
- Hz değerleri öğrenciye hiçbir yerde gösterilmesin (hedef ve okunan Hz, nota kutularındaki Hz, durum satırları). Sent sapması yalnızca renk ve yönlendirme yazısıyla anlatılsın; sayı gerekmiyorsa gösterme.
- Porte/grafiğin yanındaki dikey akort göstergesi (gauge) kaldırılsın.
- Porte varsayılan olarak KAPALI. Aç/kapa düğmesi en altta değil, çalışma alanının üst kısmında, kolay görülen bir yerde olsun (ör. "Porteyi göster" küçük anahtar, başlık satırında).
- Gereksiz açıklama yazıları kısaltılsın ya da kaldırılsın: her bölümde en fazla bir kısa talimat cümlesi. Teknik çipler (algılama türü, örnekleme hızı, gecikme vb.) öğrenciye gösterilmesin; geliştirici sitesinde kalabilir.
- Sayfanın altındaki "Piyano örnekleri: Salamander Grand Piano … · Tone.js · VexFlow · YIN … · MPM …" satırı kaldırılsın.
  ÖNEMLİ: Salamander piyano örneklerinin lisansı (CC BY 3.0) atıf istiyor. Bu yüzden atfı tamamen silme; Yardım bölümünün en altına küçük bir "Hakkında ve lisanslar" kısmına taşı (Salamander Grand Piano – Alexander Holm, CC BY 3.0; Tone.js; VexFlow; YIN – de Cheveigné & Kawahara 2002). Ana ekranlarda görünmesin.

## AŞAMA 2 — Yeni ana ekran
Yer: js/nav.js, Ana sayfa bölümü, js/summary.js, Sınav ve Serbest çalışma bölümleri.
- Ana ekran doğrudan tek ses çalışma alanı olsun: açılınca öğrenci hemen tek ses dinleyip söyleyebilsin (büyük "Çal" düğmesi, nota kutusu, yönlendirme). Ana sayfadaki büyük kutucuklar kalksın.
- Diğer işler (Sınav, Kendi sınavını hazırla, Serbest çalışma türleri: iki ses, üç ses, alıştırma; Ayarlar, Yardım) ekranın üstünde sade bir seçenek çubuğu/menüden seçilsin.
- "Önceki testlerim": sağ altta küçük bir düğme; tıklanınca açılan, tekrar tıklanınca kapanan bir panel. İçinde testler tarihe göre listelensin (ör. "6 Aralık 2026 · Sınav · 78/100"), en yeni üstte. Telefonda panel tam ekran açılabilir.
- "En iyi sonucun" alanı: şimdiye kadarki en iyi sınav puanı ve tarihi, tek satır, sade (ör. "En iyin: 92 · 3 Aralık"). Ana ekranda ya da Önceki testlerim panelinin üstünde.

## AŞAMA 3 — Yerleşim
Yer: css/tema-yeni.css, ilgili bölümlerin HTML yapısı, js/ui.js (setupContour vb. boyutlandırma).
- Bilgisayar (geniş ekran, ör. ≥1100 px): porte/çalışma alanı SOLDA, seçenekler (sınavın veya alıştırmanın nasıl ve ne kadar olacağı, ses ayarları) SAĞDA; ikisi aynı anda görünsün.
- Telefon VE tablet: tek sütun. Tablette ekran büyük olsa da yan yana bölme YAPMA; telefondaki düzenin aynısı (gerekirse yalnızca daha geniş kenar boşluğu).
- Telefon ve tablette seçenekler bir yan panelde: üstte solda "⋮" (üç nokta) düğmesi; tıklanınca seçenekler soldan kayarak açılsın, karartılmış arka plana ya da dışarı dokununca, Esc ile ve kapat düğmesiyle kapansın. Açıkken arkadaki sayfa kaymasın.
- Sınav ekranı telefonda kalabalık görünmesin: sınav sırasında yalnızca soru başlığı, nota kutuları, (açıksa) porte, yönlendirme ve ana düğmeler görünsün; gerisi yan panelde.
- Dokunma alanları en az 44 px; döndürmede bozulma yok.

## AŞAMA 4 — Rastgele tek sesler
Yer: generateSession, planIntervals (tek ses kısmı), serbest çalışmadaki tek ses üretimi (js/pure.js).
- Sorun: tek ses sorularında bazen aynı nota farklı oktavlarda üst üste ya da sık geliyor.
- Çözüm: bir dizide aynı nota adı (perde sınıfı) tekrar gelmesin; 12 nota bitmeden tekrar yok (karıştırılmış torba yöntemi), torba yenilenince ilk nota son notayla aynı olmasın. Oktav register içinde rastgele seçilsin. Ardışık iki soru arasında aynı nota adı hiç gelmesin.
- Birim testi: 1000 tohumla tekrar kuralı.

## AŞAMA 5 — Zorlanılan konuların tekrarı
Yer: js/pure.js (yeni fonksiyonlar), geçmiş kaydı, generateSession ve alıştırma üretimi, CONFIG.
- Uygulama, öğrencinin sürekli zorlandığı öğeleri kaydetsin: belirli tek ses (nota adı), aralık türü, akor türü ve çevrimi (ör. "Eksilmiş · 1. çevrim"). Zorlanma ölçütü: son denemelerde başarısızlık, geçilen soru, uzun sürede doğrulama ya da büyük sapma (eşikler CONFIG'te).
- Bu öğeler sonraki alıştırmalarda ve serbest çalışmada daha sık sorulsun; öğrenci o öğeyi art arda 3 kez başarıyla yapana kadar "zorlandıkların" listesinde kalsın, sonra normal sıklığa dönsün. Standart sınavın dağılımı değişmesin (sınav adil kalsın); bu yalnızca çalışma ve alıştırmalarda geçerli.
- Öğrenciye sade bir satır: "Üzerinde çalıştıkların: Eksilmiş akor · Triton" ve "Bunları çalış" düğmesi (bu öğelerden alıştırma başlatır).
- Veri: solfejlab.zayif.v1 (geliştirici sitesinde solfejlab.dev. önekiyle). Birim testi: öğe ekleme, 3 başarıdan sonra çıkarma, ağırlıklı seçim.

## AŞAMA 6 — Görsel tasarım
Aşağıdaki tasarım dili, örnek olarak verilen 7 görselin (müzik okulu ve tasarım stüdyosu açılış sayfaları, bir müzik öğrenme uygulamasının telefon ekranları) ORTAK özelliklerinden çıkarıldı. Görseller docs/tasarim/ klasöründe; ölçüleri ve hissi görmek için bak, ama tek bir görseli birebir kopyalama. Görsellerdeki marka adlarını, logoları, fotoğrafları, karakter çizimlerini ve metinleri KULLANMA.

### Genel his
Sıcak, samimi, "el yapımı" ama düzenli. Krem zemin üzerinde siyah konturlu kartlar ve hap biçimli düğmeler; az sayıda canlı vurgu rengi (sarı ve turuncu-kırmızı); büyük, kalın başlıklar. Eğlenceli ayrıntılar (küçük yıldızlar, notalar, dalgalı alt çizgi) yalnızca süs olarak ve ölçülü. Çalışma alanı (porte, nota kutuları, yönlendirme) sade ve sakin kalmalı; süsler başlıklarda ve boş durumlarda kullanılsın, çalışırken dikkat dağıtmasın.

### Renkler (:root değişkenleri)
- Zemin (krem): #F6EFE3 — ana sayfa arka planı
- Yüzey (açık krem/kart): #FFFBF3 — kartlar ve paneller
- İkincil yüzey (bej): #E9E0D0 — seçili olmayan alanlar, ayırıcı bantlar
- Mürekkep (metin ve konturlar): #161616 — başlıklar, kenarlıklar, birincil düğme dolgusu
- Soluk metin: #5C574F
- Vurgu 1 (sarı/hardal): #F4BE2C — ana vurgu, seçili çip, ikincil düğme, "En iyin" alanı
- Vurgu 2 (turuncu-kırmızı): #EC5B3B — küçük vurgular, yıldız süsleri, önemli rozetler
- Vurgu 3 (turuncu): #F29E3D — yalnızca süs ve grafiklerde
- Perde bölgeleri (tolerans renkleri, hepsi bu paletle uyumlu): içinde #2E8B57 (koyu yeşil), sınırda #F4BE2C (sarı), dışında #EC5B3B (turuncu-kırmızı)
- Koyu bant (alt bilgi, yan panel başlığı gibi az yerde): #161616 zemin, #F6EFE3 metin
Kontrast: krem zemin üzerinde metin her zaman mürekkep rengi; sarı zemin üzerinde metin mürekkep; turuncu-kırmızı zeminde yalnızca kalın ve büyük metin.

### Yazı tipleri
- Başlıklar: kalın, geniş/karakterli bir grotesk. Öneri: "Bricolage Grotesque" (700–800) Google Fonts'tan; yedek: system-ui, "Segoe UI", sans-serif. Büyük başlıklar sıkı satır aralığı (1.05–1.1) ve hafif negatif harf aralığı.
- Metin ve arayüz: sade geometrik sans. Öneri: "DM Sans" (400/500/700); yedek: system-ui, sans-serif.
- Nota adları ve sayılar için de DM Sans (tabular rakamlar).
- Türkçe karakterleri (ğ, ş, ı, İ, ç, ö, ü) desteklediğini kontrol et; desteklemiyorsa benzerini seç.
- Boyutlar: sayfa başlığı 32–44 px (telefonda 28–32), bölüm başlığı 20–24 px, metin 16 px, küçük etiket 12–13 px büyük harf ve geniş harf aralığı (görsellerdeki "COURSES", "FEATURED PROJECTS" gibi küçük üst etiketler).

### Biçimler
- Kartlar ve paneller: 1.5–2 px mürekkep renginde kontur, köşe yarıçapı 16–20 px, dolgu yüzey rengi. Bazı vurgu kartları sarı ya da turuncu dolgulu olabilir.
- Sert gölge (bulanıksız, ofsetli): birincil düğmelerde ve öne çıkan kartlarda 3–4 px sağ-alt, mürekkep renginde (ör. box-shadow: 4px 4px 0 #161616). Basılınca gölge küçülüp düğme gölgeye doğru kaysın (dokunsal his). Her yerde kullanma; yalnızca önemli öğelerde.
- Düğmeler: hap biçimli (tam yuvarlak uçlu). Birincil: mürekkep dolgu + krem yazı + sağda küçük ok "→". İkincil: sarı dolgu + mürekkep kontur. Üçüncül: yalnızca kontur.
- Seçenek çipleri (soru türü, aralıklar vb.): konturlu hap çipler; seçili olan sarı dolgulu.
- İkonlar: ince-orta kalınlıkta çizgi ikonlar (2 px), yuvarlak uçlu; konturlu daire içinde ikon düğmeleri (ör. "⋮", kapat, ses).
- Süsler (inline SVG, kendin çiz): küçük dört köşeli yıldız/kıvılcım (✦), tek nota ve sol anahtarı, el çizimi dalgalı alt çizgi (başlığın önemli kelimesinin altında), küçük artı işaretleri. Sayfa başına birkaç tane; çalışma alanında yok.
- Boşluk: 8 px tabanlı ölçek (8, 12, 16, 24, 32, 48). Ferah ama düzenli; kartlar arasında 16–24 px.

### Bileşenlere uygulama
- Üst çubuk: krem zemin, solda uygulama adı (kalın başlık yazı tipi) ve küçük bir ✦ ya da nota işareti; seçenekler hap çipler halinde; sağda konturlu yuvarlak ikon düğmeleri. Telefonda solda "⋮".
- Ana çalışma alanı (tek ses): büyük konturlu kart; ortada büyük birincil "▶ Çal" düğmesi (sert gölgeli); altında nota kutusu; yönlendirme yazısı büyük ve kalın.
- Nota kutuları: konturlu yuvarlak kareler; doğrulanınca koyu yeşil dolgu ve krem yazı, sıradaki sarı kontur.
- Porte: krem/açık yüzey üzerinde mürekkep rengi çizgiler; canlı nota başı perde bölgesi renginde.
- Yan panel (telefon/tablet): soldan kayan, yüzey renginde, sağ kenarında kontur; üstünde küçük büyük harf etiket ve kapat düğmesi.
- "Önceki testlerim" düğmesi (sağ alt): sarı dolgulu, konturlu, sert gölgeli yuvarlak düğme; açılan panel konturlu kart, satırlar ince ayırıcı çizgiyle.
- "En iyin" satırı: küçük sarı rozet içinde puan.
- Telefonda alt bölümler için görsellerdeki gibi konturlu, hap biçimli bir alt gezinme çubuğu kullanılabilir (seçili öğe sarı daire) — üst çubukla aynı işi yapıyorsa yalnızca birini kullan.
- Koyu bant: yalnızca "Hakkında ve lisanslar" gibi alt kısımda.

### Kaçınılacaklar
- Fotoğraf ve büyük karakter illüstrasyonu ekleme (sitede fotoğraf yok).
- Morluk/lime gibi tek bir görselde kalan renkleri ana palete katma.
- Çok fazla süs, hareketli animasyon, gradyan; hepsi sadelik isteğine ters.
- Kırmızıyı "hata" anlamında çalışma sırasında öne çıkarma; turuncu-kırmızı yalnızca "dışında" bölgesi ve süs.

Bu tasarım dilini CLAUDE.md'ye "Yeni tema: tasarım dili" başlığıyla kısaca yaz ve css/tema-yeni.css'te uygula. Görsellerden farklı bir karar vermen gerekirse (ör. yazı tipi Türkçe desteklemiyor) gerekçesini özette belirt.

## Test ve çıktı
- npm test ve npm run e2e: iki temada da en az bir tam sınav ve bir alıştırma senaryosu; kullanıcı sitesinin (tema 'klasik') değişmediğini doğrula.
- Playwright ile geliştirici sitesinde yeni temanın ekran görüntüleri: masaüstü, tablet (dikey), telefon; telefonda yan panel açık ve kapalı. docs/tasarim/sonuc/ klasörüne kaydet.

Bitince Türkçe kısa bir özet ver: her aşamada ne değişti (dosya ve fonksiyonlar), çıkardığın tasarım dili (kısaca), test sonuçları, ekran görüntülerinin yeri ve sorularım.
