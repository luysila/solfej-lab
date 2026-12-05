// Solfej Lab — geliştirici sitesi sayfasını üretir: gelistirici/index.html
// Kökteki index.html tek kaynaktır; bu betik onu kopyalayıp yalnızca şunları değiştirir:
//   • css/ ve js/ yolları bir üst klasöre (../css, ../js; import map dahil) → kod kopyalanmaz, iki site aynı dosyaları yükler
//   • <meta name="robots" content="noindex"> (arama motorları listelemesin)
//   • modüllerden önce çalışan tek satır: window.SOLFEJ_APP_MODE = 'gelistirici' (js/config.js → APP_MODE)
//   • sayfa başlığına "· Geliştirici"
// Kullanım: npm run build   (npm run stamp da sonunda bunu çalıştırır). gelistirici/index.html'i elle değiştirmeyin.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DEV_PAGE = path.join(ROOT, 'gelistirici', 'index.html');

/** Kökteki index.html metninden geliştirici sayfasını üretir (saf fonksiyon; birim testi de bunu kullanır) */
export function makeDevPage(html) {
  let out = html.replace(/(["'])\.\/(css|js)\//g, '$1../$2/');
  const must = (re, repl, what) => {
    if (!re.test(out)) throw new Error(`index.html içinde ${what} bulunamadı`);
    out = out.replace(re, repl);
  };
  must(/<title>([^<]*)<\/title>/, '<title>$1 · Geliştirici</title>', '<title>');
  must(/(<meta name="viewport"[^>]*>\n)/, `$1<meta name="robots" content="noindex">
<!-- OTOMATİK ÜRETİLDİ (scripts/build-dev.mjs): elle değiştirmeyin. Kaynak kökteki index.html; yenilemek için npm run build -->
<script>window.SOLFEJ_APP_MODE = 'gelistirici';</script>
`, 'viewport satırı');
  return out;
}

export function buildDevPage() {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  fs.mkdirSync(path.dirname(DEV_PAGE), { recursive: true });
  fs.writeFileSync(DEV_PAGE, makeDevPage(html));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  buildDevPage();
  console.log('gelistirici/index.html üretildi (kaynak: index.html)');
}
