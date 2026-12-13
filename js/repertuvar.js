// Solfej Lab — js/repertuvar.js
// Ezgi v2 kamu malı repertuvarı (istek-5 Aşama 2). Yalnız veri; DOM ve Web Audio yok (birim testleri doğrudan içe aktarır).
// Kaynaklar: geleneksel halk/çocuk şarkıları ve bestecisi 70 yıldan uzun süre önce ölmüş eserler (telifsiz). Ezgiler bir baskıdan
// kopyalanmadı, bellekten yazıldı: YANLIŞ OLABİLİR. Bu yüzden hepsi "onaylandi: false"; öğrenciye yalnız yayındaki onay listesindekiler
// çıkar (CONFIG.MELODY.APPROVED_IDS; Ezgi laboratuvarında dinlenip onaylanır). Buradaki "onaylandi" alanı elle değiştirilmez.
//
// Biçim: measures = ölçü başına yazı. "d:s" = derece:süre (derece toniğe göre dizi derecesi, 0 = tonik, 7 = bir oktav üstü,
// -3 = alttaki 5. derece; süre dörtlük = 1). "r:s" sus, "d:s_" sonraki notaya bağlı. Ton türü 'major' | 'minor' (doğal) | 'harmonic'.
// Eserin adı ve ölçü numaraları (source) yalnız geliştirici sitesinde görünür. Öncü vuruşla başlayan cümleler ölçü başından yazıldı.

export const REPERTUVAR = [
  // ── Batı halk ve çocuk şarkıları (Başlangıç–Orta) ──
  { id: 'halk-old-macdonald', group: 'halk', source: { composer: 'Geleneksel (ABD/İngiltere)', work: 'Old MacDonald Had a Farm', measures: '3–4 ("E-I-E-I-O")' },
    level: 'baslangic', mode: 'major', meter: '4/4', measures: ['2:1 2:1 1:1 1:1', '0:4'], onaylandi: false },
  { id: 'halk-mary-lamb', group: 'halk', source: { composer: 'Geleneksel (ABD; L. Mason ezgisi)', work: 'Mary Had a Little Lamb', measures: '1–2' },
    level: 'baslangic', mode: 'major', meter: '4/4', measures: ['2:1 1:1 0:1 1:1', '2:1 2:1 2:2'], onaylandi: false },
  { id: 'halk-hot-cross-buns', group: 'halk', source: { composer: 'Geleneksel (İngiltere)', work: 'Hot Cross Buns', measures: '1–2' },
    level: 'baslangic', mode: 'major', meter: '4/4', measures: ['2:1 1:1 0:2', '2:1 1:1 0:2'], onaylandi: false },
  { id: 'halk-hanschen-klein', group: 'halk', source: { composer: 'Geleneksel (Almanya)', work: 'Hänschen klein', measures: '1–2' },
    level: 'baslangic', mode: 'major', meter: '4/4', measures: ['4:1 2:1 2:2', '3:1 1:1 1:2'], onaylandi: false },
  { id: 'halk-london-bridge', group: 'halk', source: { composer: 'Geleneksel (İngiltere)', work: 'London Bridge Is Falling Down', measures: '1–2 (2/4 ölçüleri birleştirildi)' },
    level: 'baslangic', mode: 'major', meter: '4/4', measures: ['4:.75 5:.25 4:.5 3:.5 2:.5 3:.5 4:1'], onaylandi: false },
  { id: 'halk-alle-meine-entchen', group: 'halk', source: { composer: 'Geleneksel (Almanya)', work: 'Alle meine Entchen', measures: '1–2' },
    level: 'baslangic', mode: 'major', meter: '4/4', measures: ['0:1 1:1 2:1 3:1', '4:2 4:2'], onaylandi: false },
  { id: 'halk-this-old-man', group: 'halk', source: { composer: 'Geleneksel (İngiltere)', work: 'This Old Man', measures: '1–2' },
    level: 'baslangic', mode: 'major', meter: '4/4', measures: ['4:1 2:1 4:2', '4:1 2:1 4:2'], onaylandi: false },
  { id: 'halk-aunt-rhody', group: 'halk', source: { composer: 'Geleneksel (ABD; J.-J. Rousseau ezgisinden)', work: 'Go Tell Aunt Rhody', measures: '1–2' },
    level: 'baslangic', mode: 'major', meter: '4/4', measures: ['2:2 2:1 1:1', '0:2 0:2'], onaylandi: false },
  { id: 'halk-frere-jacques', group: 'halk', source: { composer: 'Geleneksel (Fransa)', work: 'Frère Jacques', measures: '1–2' },
    level: 'orta', mode: 'major', meter: '4/4', measures: ['0:1 1:1 2:1 0:1', '0:1 1:1 2:1 0:1'], onaylandi: false },
  { id: 'halk-row-your-boat', group: 'halk', source: { composer: 'Geleneksel (ABD)', work: 'Row, Row, Row Your Boat', measures: '1–4' },
    level: 'orta', mode: 'major', meter: '6/8', measures: ['0:1.5 0:1.5', '0:1 1:.5 2:1.5', '2:1 1:.5 2:1 3:.5', '4:3'], onaylandi: false },
  { id: 'halk-yankee-doodle', group: 'halk', source: { composer: 'Geleneksel (ABD)', work: 'Yankee Doodle', measures: '1–2 (sekizlikler dörtlük yazıldı)' },
    level: 'orta', mode: 'major', meter: '4/4', measures: ['0:1 0:1 1:1 2:1', '0:1 2:1 1:1 -3:1'], onaylandi: false },
  { id: 'halk-jingle-bells', group: 'halk', source: { composer: 'J. Pierpont (1822–1893)', work: 'Jingle Bells (nakarat)', measures: 'nakarat 1–3' },
    level: 'orta', mode: 'major', meter: '4/4', measures: ['2:1 2:1 2:2', '2:1 2:1 2:2', '2:1 4:1 0:1.5 1:.5'], onaylandi: false },

  // ── Bach koralleri: soprano ezgisi (Orta–İleri) ──
  { id: 'koral-ein-feste-burg', group: 'koral', source: { composer: 'M. Luther / J. S. Bach', work: 'Ein feste Burg ist unser Gott (BWV 302)', measures: '1. cümle' },
    level: 'orta', mode: 'major', meter: '4/4', measures: ['0:1 0:1 0:1 -3:1', '-2:1 -1:1 0:1 -1:1', '-2:2 -3:2'], onaylandi: false },
  { id: 'koral-nun-danket', group: 'koral', source: { composer: 'J. Crüger / J. S. Bach', work: 'Nun danket alle Gott (BWV 386)', measures: '1–2. cümle' },
    level: 'ileri', mode: 'major', meter: '4/4', measures: ['0:1 0:1 0:1 1:1', '1:1 2:2 2:1', '3:1 2:1 1:1 1:1', '0:4'], onaylandi: false },
  { id: 'koral-lobe-den-herren', group: 'koral', source: { composer: 'Stralsund 1665 / J. S. Bach', work: 'Lobe den Herren (BWV 137)', measures: '1. cümle' },
    level: 'orta', mode: 'major', meter: '3/4', measures: ['0:2 0:1', '4:2 2:1', '1:1.5 0:.5 -1:1', '-2:2 -3:1'], onaylandi: false },
  { id: 'koral-wer-nur-den-lieben-gott', group: 'koral', source: { composer: 'G. Neumark / J. S. Bach', work: 'Wer nur den lieben Gott läßt walten (BWV 93)', measures: '1. cümle' },
    level: 'orta', mode: 'harmonic', meter: '4/4', measures: ['0:1 0:1 1:1 2:1', '1:1 0:1 1:1 -1:1', '0:4'], onaylandi: false },
  { id: 'koral-christ-lag', group: 'koral', source: { composer: 'M. Luther / J. S. Bach', work: 'Christ lag in Todes Banden (BWV 4)', measures: '1. cümle' },
    level: 'orta', mode: 'minor', meter: '4/4', measures: ['0:1 0:1 -1:1 0:1', '2:1 3:1 2:1 1:1', '0:4'], onaylandi: false },
  { id: 'koral-wachet-auf', group: 'koral', source: { composer: 'Ph. Nicolai / J. S. Bach', work: 'Wachet auf, ruft uns die Stimme (BWV 140)', measures: '1. cümle' },
    level: 'orta', mode: 'major', meter: '4/4', measures: ['0:1 2:1 4:2', '4:1 4:1 5:1 4:1', '4:4'], onaylandi: false },
  { id: 'koral-in-dulci-jubilo', group: 'koral', source: { composer: 'Geleneksel / J. S. Bach', work: 'In dulci jubilo (BWV 368)', measures: '1–4' },
    level: 'baslangic', mode: 'major', meter: '3/4', measures: ['0:2 0:1', '2:2 3:1', '4:2 5:1', '4:3'], onaylandi: false },
  { id: 'koral-allein-gott', group: 'koral', source: { composer: 'N. Decius / J. S. Bach', work: 'Allein Gott in der Höh sei Ehr (BWV 260)', measures: '1. cümle' },
    level: 'orta', mode: 'major', meter: '4/4', measures: ['0:1 1:1 2:1 0:1', '1:1 2:1 3:1 2:1', '1:4'], onaylandi: false },
  { id: 'koral-herr-gott-dich-loben', group: 'koral', source: { composer: 'L. Bourgeois (Old Hundredth) / J. S. Bach', work: 'Herr Gott, dich loben alle wir (BWV 130)', measures: '1. cümle' },
    level: 'orta', mode: 'major', meter: '4/4', measures: ['0:2 0:1 -1:1', '-2:1 -3:2 0:1', '1:1 2:3'], onaylandi: false },
  { id: 'koral-vom-himmel-hoch', group: 'koral', source: { composer: 'M. Luther / J. S. Bach', work: 'Vom Himmel hoch, da komm ich her (BWV 248/9)', measures: '1. cümle' },
    level: 'baslangic', mode: 'major', meter: '4/4', measures: ['0:1 -1:1 -2:1 -3:1', '-2:1 -1:1 0:2'], onaylandi: false },

  // ── Klasik dönem temaları (İleri) ──
  { id: 'klasik-beethoven-ode-1', group: 'klasik', source: { composer: 'L. van Beethoven', work: '9. Senfoni op. 125, IV. bölüm ("Neşeye Övgü")', measures: '92–95 (tema, 1. cümle)' },
    level: 'ileri', mode: 'major', meter: '4/4', measures: ['2:1 2:1 3:1 4:1', '4:1 3:1 2:1 1:1', '0:1 0:1 1:1 2:1', '2:1.5 1:.5 1:2'], onaylandi: false },
  { id: 'klasik-beethoven-ode-2', group: 'klasik', source: { composer: 'L. van Beethoven', work: '9. Senfoni op. 125, IV. bölüm ("Neşeye Övgü")', measures: '96–99 (tema, 2. cümle)' },
    level: 'ileri', mode: 'major', meter: '4/4', measures: ['2:1 2:1 3:1 4:1', '4:1 3:1 2:1 1:1', '0:1 0:1 1:1 2:1', '1:1.5 0:.5 0:2'], onaylandi: false },
  { id: 'klasik-mozart-k265', group: 'klasik', source: { composer: 'W. A. Mozart', work: '"Ah, vous dirai-je, maman" Çeşitlemeleri K. 265, tema', measures: '1–4' },
    level: 'ileri', mode: 'major', meter: '4/4', measures: ['0:1 0:1 4:1 4:1', '5:1 5:1 4:2', '3:1 3:1 2:1 2:1', '1:1 1:1 0:2'], onaylandi: false },
  { id: 'klasik-mozart-k525', group: 'klasik', source: { composer: 'W. A. Mozart', work: 'Eine kleine Nachtmusik K. 525, I. bölüm', measures: '1–3' },
    level: 'ileri', mode: 'major', meter: '4/4', measures: ['0:1 r:.5 -3:.5 0:1 r:.5 -3:.5', '0:.5 -3:.5 0:.5 2:.5 4:1 r:1', '3:1 r:.5 1:.5 3:1 r:.5 1:.5'], onaylandi: false },
  { id: 'klasik-mozart-k550', group: 'klasik', source: { composer: 'W. A. Mozart', work: '40. Senfoni K. 550, I. bölüm', measures: '1–3 (öncü vuruş ölçü başına alındı)' },
    level: 'ileri', mode: 'minor', meter: '4/4', measures: ['5:.5 4:.5 4:1 5:.5 4:.5 4:1', '5:.5 4:.5 4:1 9:2'], onaylandi: false },
  { id: 'klasik-haydn-surprise', group: 'klasik', source: { composer: 'J. Haydn', work: '94. Senfoni "Sürpriz", II. bölüm', measures: '1–4 (2/4 ölçüleri birleştirildi)' },
    level: 'ileri', mode: 'major', meter: '4/4', measures: ['0:.5 0:.5 2:.5 2:.5 4:.5 4:.5 2:1', '3:.5 3:.5 1:.5 1:.5 -1:.5 -1:.5 -3:1'], onaylandi: false },
  { id: 'klasik-haydn-kaiserhymne', group: 'klasik', source: { composer: 'J. Haydn', work: '"Gott erhalte Franz den Kaiser" Hob. XXVI:43', measures: '1–3' },
    level: 'ileri', mode: 'major', meter: '4/4', measures: ['0:1.5 1:.5 2:1 1:1', '3:1 2:1 1:.5 -1:.5 0:1', '0:1.5 1:.5 2:1 1:1'], onaylandi: false },
  { id: 'klasik-mozart-k331', group: 'klasik', source: { composer: 'W. A. Mozart', work: 'Piyano Sonatı K. 331, I. bölüm (tema)', measures: '1–2' },
    level: 'ileri', mode: 'major', meter: '6/8', measures: ['2:.75 3:.25 2:.5 4:1 4:.5', '1:.75 2:.25 1:.5 3:1 3:.5'], onaylandi: false },
];
