# İstek: Ezgi tekrarını yeniden tasarla (Ezgi v2)

Önce bu istemin tamamını docs/istek-5.md olarak kaydet; bağlam dolarsa buradan yeniden oku.
Siteyi baştan yazma; yalnızca adı geçen yerleri değiştir ve yeni dosyalar ekle. Bilgisayardaki son hâl üzerinde çalış.
Aşamaları sırayla yap. Her aşamadan sonra npm test ve npm run e2e çalıştır; geçerse ayrı commit et. Çözemediğin bir sorun çıkarsa dur ve bana sor. GitHub'a gönderme.
Yeni her ayar CONFIG.MELODY'ye (açıklamalı), geliştirici sitesindeki ayarlar paneline ve validateConfig'e; yeni her yazı CONFIG.TEXTS'e eklensin. Kararları CLAUDE.md'ye "Ezgi v2" başlığıyla işle.

## Temel kural: kullanıcılar onaylayana kadar görmeyecek
Ezgi bugün kullanıcı sitesinde de açık (ayarlar.json). Bu yüzden yeni sürüm bir ayara bağlansın: CONFIG.MELODY.ENGINE ('v1' | 'v2'). Varsayılan 'v1' (bugünkü davranış AYNEN kalır). Geliştirici sitesinde 'v2'. Kullanıcı sitesine ancak ayarlar.json'da ENGINE 'v2' olunca geçer. Mevcut kod (generateMelody, scoreMelody vb.) v1 olarak korunur; v2 ayrı fonksiyonlarla gelir. e2e'de kullanıcı sitesinin v1 ile değişmediğini doğrula.

## Verilen kararlar (kullanıcının seçimleri)
- Görev: yalnızca "Duy ve tekrar et" (ezgi belleği). Başka görev türü yok.
- Ezgi kaynağı: (1) daha müzikal otomatik üretim, (2) kamu malı eserlerden kısa bölümler: Batı halk ve çocuk şarkıları, Bach koralleri (soprano ezgisi), Klasik dönem temaları (Mozart, Haydn, Beethoven vb.). Türk halk ezgileri yok.
- Karışım: üretilen ezgiler ve gerçek eserler HER YERDE karışık gelir (sınav dahil). Oran CONFIG.MELODY.REPERTOIRE_RATIO (varsayılan 0.3 = sorulardan ~%30'u gerçek eser); 0 yapılırsa yalnız üretim.
- Gerçek eserin adı öğrenciye gösterilmez (yalnız geliştirici sitesinde görünür).
- Cümle yapısı seviyeye göre: Başlangıç = tek motif + kadans; Orta = motif + tekrarı ya da sekansı + kadans; İleri = soru–cevap cümlesi (ilk yarı yarım kadansla, ikinci yarı tam kadansla).
- Ezgi gizli bir akor yürüyüşüne dayansın (akorlar çalınmaz).
- Ritim öğeleri: sus (es), noktalı sekizlik + onaltılık, bağ ve senkop (seviyeye göre dağıt; aşağıda). Anakruz yok.
- Aralık öğeleri: akor arpejleri eklenir. Büyük sıçramalar (7'li, oktav), kromatik sesler ve tona geçki YOK.
- Ritim ölçümü göreli kalır (öğrenci istediği an, kendi temposunda başlar); ama aşağıdaki gibi iyileştirilir.
- Sınav formatı: tek genel format; bugünkü yayın ayarları korunur (2 ezgi, 1 çalım, 1 tekrar hakkı, Orta seviye). Seviyeler: 3 seviye, öğrenci seçer.
- Uzunluk: ölçü sayısı + nota sınırı. Başlangıç 2 ölçü / 5–7 nota; Orta 3–4 ölçü / 8–10 nota; İleri 4 ölçü / 10–16 nota.
- Ses aralığı: bugünkü gibi (REGISTER).
- Perde puanı: ezgi ÇALINAN perdeden söylenmeli (oktav farkı serbest, mevcut oktav toleransıyla). Ama bir notadan sonra kayan öğrenci için aralıklar da sayılır (aşağıda).
- Sonuç ekranı: portede karşılaştırma, perde eğrisi, kendi sesini dinleme.
- Çalışma yardımları (yalnız serbest çalışmada; sınavda kapalı): Yavaşlat (%75, %50), Aynı ezgiyi tekrar dene (en iyi deneme sayılır).
- Kendi ses kaydı yalnızca o soru boyunca tutulur; sonraki ezgiye geçince silinir. Hiçbir yere gönderilmez, kalıcı olarak saklanmaz.

## AŞAMA 1 — Müzikal ezgi üreticisi (PURE)
Yer: js/pure.js (yeni: generateMelodyV2, harmonyPlan, motif yardımcıları), CONFIG.MELODY.V2.
Yaklaşım: önce iskelet, sonra süsleme.
1. Uzunluk = ölçü sayısı + nota sınırı. Önce ölçü sayısı seçilir, sonra ritim kalıpları toplam nota sayısı seviyenin aralığında kalacak biçimde seçilir (bağlı notalar tek nota sayılır, suslar sayılmaz):
   - Başlangıç: 2 ölçü (4/4 ya da 3/4), 5–7 nota.
   - Orta: 3–4 ölçü (4/4, 3/4, 6/8), 8–10 nota.
   - İleri: 4 ölçü (4/4, 3/4, 6/8; 2+2 soru–cevap), 10–16 nota.
   Ölçü ve nota aralıkları CONFIG.MELODY.V2.LEVELS'ta düzenlenebilir olsun. Aralığa uyan ritim bulunamazsa en yakın uygun kalıba geç; sonsuz döngüye girme.
   - Sınav: bugünkü gibi Orta seviye (EXAM_LEVEL 'orta').
2. Gizli akor yürüyüşü (ölçü başına bir ya da iki akor), seviyeye göre kalıplardan seçilir:
   - Majör: I–V–I; I–IV–V–I; I–vi–IV–V–I; I–ii–V–I (ileri).
   - Minör (doğal ve armonik): i–V–i; i–iv–V–i; i–VI–iv–V–i (ileri). Dominant armonik minörden (yeden sesi).
   - İleride soru–cevap: ilk yarı V'te biter (yarım kadans), ikinci yarı V–I ile biter (tam kadans).
3. Ritim iskeleti: ölçüyü tam dolduran ritim kalıpları seviyeye göre:
   - Başlangıç: dörtlük, ikilik (son nota ikilik ya da birlik).
   - Orta: + sekizlik çiftleri, noktalı dörtlük + sekizlik, dörtlük sus (ölçü ortasında en fazla bir sus).
   - İleri: + noktalı sekizlik + onaltılık, bağ (ölçü çizgisi üzerinden ya da vuruş arası), basit senkop (sekizlik–dörtlük–sekizlik), sekizlik sus.
   - Kalıplar CONFIG.MELODY.V2.RHYTHMS'te düzenlenebilir veri olsun (geliştirici yeni kalıp ekleyebilsin).
4. Perde seçimi:
   - Güçlü vuruşlarda (ölçü başı ve x/4'te 3. vuruş, 6/8'de 1 ve 4) o anın akor sesi (kök, 3'lü, 5'li); zayıf vuruşlarda ve kısa notalarda ayrıca geçiş sesi ve işleme sesi (adımla girip adımla çıkar).
   - Nota dışı ses hep adımla çözülür. Yeden (7. derece) tonikte ya da 5. derecede kadansta yukarı çözülür; V7'nin 7'lisi (4. derece) aşağı çözülür.
   - Akor arpejleri: Orta'da tonik arpeji (en fazla bir kez), İleri'de tonik ya da dominant arpeji; arpej ölçü içinde kalır.
   - Sıçrama sınırları: Başlangıç ≤ 3'lü; Orta ≤ 5'li (arpej içinde 6'lı olabilir); İleri ≤ 6'lı. 7'li, oktav, artmış/eksilmiş sıçrama yok (armonik minörün artık 2'lisi yalnız İleri'de ve adım olarak).
   - 4'lü ve üstü sıçramadan sonra ters yönde adım. Aynı ses üst üste en fazla 2 kez (bağ hariç).
   - Ezginin çevresi (en pes–en tiz) seviyeye göre en fazla: 5'li / 6'lı / oktav; REGISTER içinde ve tonik çevresinde rahat bölgede.
5. Motif ve cümle:
   - Motif: 1 ölçülük ritim + perde konturu.
   - Orta: motif ikinci ölçüde ya aynen (akora uydurularak) ya da sekansla (bir derece aşağı/yukarı) tekrar; son ölçü kadans.
   - İleri: soru (2 ölçü: motif + gelişme, yarım kadans) + cevap (2 ölçü: motif aynı ya da benzer başlar, tam kadansla biter). Ritim kalıbı cevapta en az bir ölçüde sorudakine benzesin.
   - Bitiş: tonikte, güçlü vuruşta, uzun değerle; son iki nota 2→1 ya da 7→1 (ya da 3→1 sıçrama yerine adım).
   - Başlangıç: tonik akorunun bir sesiyle.
6. Tohumlu ve tekrar üretilebilir (aynı tohum = aynı ezgi). Ton rastgele (doğru enharmonik yazım mevcut kuralla).
7. Birim testleri (1000 tohum × 3 seviye × ton türleri): ölçü doluluğu; güçlü vuruşların ≥ %80'i akor sesi; nota dışı seslerin adımla çözülmesi; sıçrama ve çevre sınırları; kadans biçimi; İleri'de ilk yarının V'te bitmesi; tekrar üretilebilirlik; seviyelerin ölçü sayısı ve nota sayısı aralıkları (5–7 / 8–10 / 10–16).

## AŞAMA 2 — Kamu malı repertuvar
Yer: yeni data/repertuvar.json (ya da js/repertuvar.js), js/pure.js (seçim ve aktarım), CONFIG.MELODY.REPERTOIRE_RATIO.
- Yalnızca bestecisi 70 yıldan uzun süre önce ölmüş eserler ve geleneksel halk/çocuk şarkıları (telifsiz). Modern bir düzenlemeyi/baskıyı kopyalama; ezgiyi kendin yaz.
- Her kayıt: kimlik, kaynak (besteci, eser, ölçü numaraları — yalnız geliştirici görür), seviye, ton türü, ölçü, notalar (toniğe göre derece + oktav + süre), "onaylandi": false.
- Başlangıçta 30 bölüm: 12 Batı halk/çocuk şarkısı (Başlangıç–Orta), 10 Bach koralinden soprano cümleleri (Orta–İleri), 8 Klasik dönem teması (İleri). Her biri 1–4 ölçü; seviyesine göre nota sayısı o seviyenin aralığında (5–7 / 8–10 / 10–16); Ezgi v2 sınırlarına uygun (büyük sıçrama ve kromatik varsa o bölümü seçme).
- ÖNEMLİ: Ezgileri bellekten yazacağın için yanlış olabilirler. Bu yüzden "onaylandi": false olanlar öğrenciye ÇIKMAZ. Geliştirici sitesinde onay ekranı olacak (Aşama 6); öğretmen dinleyip portede kontrol edip onaylar. Onaylananlar ayarlar.json yoluyla yayına girer (repertuvar dosyasındaki onay değişmez; yayındaki onay listesi CONFIG.MELODY.APPROVED_IDS).
- Seçilen eser REGISTER içine, rastgele uygun bir tona aktarılır. Adı öğrenciye gösterilmez.
- Birim testleri: her kaydın ölçüleri tam, sınırlara uygun; aktarım register içinde; onaysızlar seçilmiyor.

## AŞAMA 3 — Değerlendirme iyileştirmeleri (PURE)
Yer: js/pure.js (segmentNotesV2, alignMelodyV2, scoreMelodyV2, melodyFeedbackV2).
- Ritim göreli kalır ama NOTA BAŞLANGIÇLARI arası sürelere (inter-onset interval) göre ölçülsün, nota uzunluklarına göre değil. Böylece:
  • Sus: susun süresi bir sonraki notanın başlangıcına yansır; sus sırasında ses olmaması doğru sayılır, sus yerine ses uzatılırsa hafif kesinti.
  • Bağ: bağlı iki nota tek uzun nota olarak beklenir (arada yeni başlangıç olmamalı).
  • Senkop ve noktalı ritimler: başlangıçların oranlarıyla doğru değerlendirilir.
- Tempo tahmini sağlam olsun: söylenen başlangıç aralıklarını hedef aralıklara en iyi oturtan tek ölçek katsayısı (ör. ortancalı ya da ağırlıklı en küçük kareler); aykırı tek bir aralık tempoyu bozmasın. Genel hızlanma/yavaşlama cezasız, yalnız bilgi (mevcut TEMPO_INFO, TREND).
- Son notanın uzunluğu ritim puanına katılmasın (öğrenci sonu istediği kadar uzatabilir).
- Perde: her nota önce çalınan perdeyle karşılaştırılır (mevcut tam/kısmi sent eşikleri, oktav toleransı). Bir notadan sonra öğrenci kaydıysa: o notanın puanı = en iyisi(mutlak perde puanı, INTERVAL_CREDIT × aralık puanı). Aralık puanı = söylenen önceki notaya göre aralığın hedef aralıkla farkı (aynı sent eşikleri). INTERVAL_CREDIT varsayılan 0.6 (ayarlanabilir). Böylece tek bir hata tüm ezgiyi sıfırlamaz.
- Eşleme (alignment) atlanan, fazla ve bölünmüş notaları doğru bulsun (ör. "na" hecesiyle bölünmüş uzun nota tek nota sayılsın).
- Geri bildirim cümleleri (en fazla 3, kibar, kısa): perde ("4. nota biraz pesti."), kayma ("3. notadan sonra ezgi bir ton aşağıda devam etti; aralıklar doğruydu."), ritim ("2. ölçüdeki uzun notayı kısa tuttun.", "Sustan sonra biraz erken girdin."), atlama ("5. notayı atladın."). Hiç hata yoksa kısa övgü.
- Birim testleri: yapay söyleyişlerle — kusursuz; tümü %20 hızlı (ceza yok); bir nota pes; 3. notadan sonra yarım ses kayma (aralıklar kısmi puan); sus yerine uzatma; bağlı nota bölünmüş; atlanan nota; son nota çok uzun (ceza yok).

## AŞAMA 4 — Sonuç ekranı
Yer: js/ezgi.js (render, drawMelodyStaff), js/staff.js, css/tema-yeni.css (açık ve koyu mod).
- Portede karşılaştırma: hedef ezgi doğru ritim değerleri ve ölçü çizgileriyle (suslar ve bağlar dahil); öğrencinin söylediği notalar aynı portede üst üste, yumuşak renklerle (doğru / kısmi / yanlış; kırmızı yok); atlanan notalar boş baş.
- Perde eğrisi: söylenen perde çizgisi hedef notaların üzerinde, zaman ekseni hedef ritme hizalı (tempo katsayısıyla ölçeklenmiş). Porte görünümü ile eğri arasında geçiş ya da üst üste gösterim.
- Kendi sesini dinleme: söyleme sırasında MediaRecorder ile aynı mikrofon akışından kayıt (bellekte, Blob). Sonuçta "Sesini dinle" ve "Ezgiyle art arda dinle" (önce hedef, sonra kayıt). Sonraki ezgiye geçince, bölümden çıkınca ya da sayfa gizlenince kayıt silinsin (URL.revokeObjectURL). Mobilde yarı çift yönlü ses kuralıyla uyumlu olsun (kayıt çalınırken mikrofon kapalı). MediaRecorder yoksa düğme gizlensin. Sınavda da kayıt o soru boyunca dinlenebilir; sınav sonunda hepsi silinmiş olur.
- Puanlar: toplam, perde ve ritim ayrı; nota nota ayrıntı yok (sade).

## AŞAMA 5 — Çalışma yardımları
Yer: js/ezgi.js (kurulum ve oynatma), js/audio.js (melodi çalımı tempo katsayısı), CONFIG.
- Serbest çalışmada "Yavaşlat": %100 / %75 / %50 (çalım temposu). Ritim puanı göreli olduğu için puanlama etkilenmez.
- "Aynı ezgiyi tekrar dene": aynı ezgi yeniden çalınır ve söylenir; o ezgi için en iyi deneme geçmişe yazılır; deneme sayısı gösterilir.
- Sınavda ikisi de kapalı.

## AŞAMA 6 — Geliştirici sitesi: Ezgi laboratuvarı
Yer: yeni js/ezgi-lab.js, geliştirici menüsünde "Ezgi laboratuvarı" (yalnız geliştirici sitesinde).
- Üretilen ezgiler: seviye, ton türü, ölçü ve tohum seçip ezgi üret; portede göster (gizli akorlar portenin altında romen rakamlarıyla), çal, yavaşlat, "Yeni tohum". Beğenilmeyen bir ezginin tohumunu ve nedenini "Not al" ile listeye ekle (JSON indir), böylece kuralları birlikte düzeltiriz.
- Repertuvar onayı: 30 bölümün listesi (kaynak adı ve ölçüleriyle), her biri için porte + çal + "Onayla" / "Düzeltme gerekli" (not alanı). Onaylananlar APPROVED_IDS'e girer ve "Yayın ayarlarını indir" ile ayarlar.json'a yazılır.
- Karışım oranı ve V2 ayarları buradan da değiştirilebilsin.

## AŞAMA 7 — Uçtan uca test
- Sanal şarkıcıya v2 ezgiyi söyletme: küçük zaman kaymaları (±%15), genel %20 hızlı tempo, bir senaryoda 3. notadan sonra yarım ses kayma, bir senaryoda sus yerine uzatma. Beklenen puan aralıklarını ve açıklamaları doğrula.
- Kayıt düğmesinin görünmesi ve sonraki soruda kaydın silinmesi.
- Telefon görünümünde v2 ezgi akışı.
- Kullanıcı sitesinin (ENGINE 'v1') değişmediği.
- Playwright ile v2 sonuç ekranının (porte + eğri) açık ve koyu modda masaüstü ve telefon görüntülerini docs/tasarim/sonuc-3/ klasörüne kaydet; Ezgi laboratuvarının da bir görüntüsünü al.

## Bitince
Türkçe kısa özet: her aşamada ne değişti (dosya ve fonksiyonlar), örnek olarak her seviyeden 2 üretilmiş ezginin tohumu (laboratuvarda açıp dinleyelim), test sonuçları, repertuvar listesi (onay bekleyenler), gerçek sesle denememiz gerekenler ve sorularım.
