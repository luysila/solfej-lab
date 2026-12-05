# Üçüncü istek: aynı koddan iki site (kullanıcı ve geliştirici) (5 Aralık 2026)

Aşağıdaki metin kullanıcının isteğidir (olduğu gibi). Uygulamada verilen kararlar `CLAUDE.md` → "İki site ve yayın ayarları".

---

# İstek: Aynı koddan iki site (kullanıcı ve geliştirici)

Siteyi baştan yazma; yalnızca adı geçen yerleri değiştir. Bilgisayardaki son hâl üzerinde çalış.

Hedef: Aynı koddan iki site. Kullanıcı sitesi (kök: index.html) ve geliştirici sitesi (gelistirici/index.html). İkisi de aynı js/ ve css/ dosyalarını kullanır; kod kopyalanmaz, böylece kod değişikliği ikisine birden yansır.

1. Mod bilgisi: js/config.js'e APP_MODE ('kullanici' | 'gelistirici') ekle. gelistirici/index.html bunu 'gelistirici' yapan tek satırlık bir betik içersin; geri kalanı köktekiyle aynı olsun (yollar ../js, ../css). İki HTML'nin farklılaşmaması için ortak kısmı tek yerde tut (ör. gelistirici/index.html kökteki sayfayı yükleyip yalnızca modu değiştirsin) ya da npm run build ile üretilsin; hangisini seçtiğini özette açıkla.

2. Kullanıcı modunda gizlenecekler (Yer: js/settings.js sekmeleri, js/nav.js menü, js/keys.js, js/app.js'teki konsol Geliştirici API'si):
   - Ayarlar → Standart sınav, Arayüz adları, Gelişmiş (JSON) sekmeleri
   - Panel adlarını düzenleme modu, "Adları kopyala" ve "Kısayolları kopyala" düğmeleri, "Özel ayarlar etkin" çipi
   - window üzerindeki geliştirici API'si
   Kullanıcıda kalacaklar: Görünüm, Ses ve algılama (mikrofon, gürültü eşiği), Kısayollar.

3. Yayın ayarları: kökte ayarlar.json (başta boş: {}). Açılışta önce DEFAULT_CONFIG, sonra ayarlar.json, sonra (yalnızca izin verilen kişisel ayarlar için) kullanıcının localStorage tercihleri uygulansın. ayarlar.json validateConfig'ten geçsin; dosya yoksa ya da bozuksa sessizce varsayılanlarla devam et ve konsola uyarı yaz.

4. Geliştirici sitesinde:
   - Üstte belirgin bir "GELİŞTİRİCİ MODU" şeridi.
   - Ayarlar'da "Yayın ayarlarını indir" düğmesi: DEFAULT_CONFIG'ten farklı olan ayarları ayarlar.json olarak indirsin; yanında kısa açıklama: "Bu dosyayı proje klasörüne koy ve GitHub'a gönder; kullanıcı sitesi bu ayarlarla açılır."
   - "Yayındaki ayarları yükle" düğmesi: ayarlar.json'u panele yüklesin.

5. localStorage çakışması: İki site aynı adreste olduğu için tarayıcı hafızasını paylaşır. Geliştirici sitesi kendi anahtarlarını "solfejlab.dev." önekiyle kullansın; kullanıcının test geçmişi ve tercihleri karışmasın.

6. Kullanıcı sitesinin altına geliştirici sitesine bağlantı koyma. gelistirici/ sayfasına <meta name="robots" content="noindex"> ekle.

7. Test: npm test ve npm run e2e; e2e'ye iki kontrol ekle: kullanıcı sitesinde geliştirici sekmeleri görünmüyor, ayarlar.json'daki bir değer (ör. tolerans) kullanıcı sitesinde uygulanıyor. Yerel sunucuda iki adresi de aç.

8. CLAUDE.md'ye "İki site ve yayın ayarları" bölümü ekle: ayar nasıl yayınlanır (adım adım), hangi sekme hangi sitede.

Commit et, GitHub'a gönderme. Bitince Türkçe kısa özet ver: değişen dosyalar ve bölümler, test sonuçları, iki adres.
