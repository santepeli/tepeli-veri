// Kıdem tavanı otomatik güncelleme (kullanıcı 2026-12-05: "iki kaynak aynıysa kendiliğinden yayına çıksın, görevi yaz").
//
// İki kaynak, ikisi de T.C. Çalışma ve Sosyal Güvenlik Bakanlığı (ÇSGB) sayfasından okunur:
//   A) "Kıdem tazminatı tavan miktarı" yıllar tablosu (PDF): dönem → tutar.
//   B) Dönem belgesi (PDF, ör. "kıdem-tazminatı-2026_temmuz-dönem.pdf"): Hazine ve Maliye Bakanlığı genelgesindeki aylık
//      katsayı ve taban aylık katsayısı. Tutarı bu katsayılarla KENDİMİZ hesaplarız:
//        tavan = aylık katsayı × (1500 + 8000 + 500 + 9500 × 2,15) + taban aylık katsayısı × 1000
//              = aylık katsayı × 30.425 + taban aylık katsayısı × 1.000
//      (formül ÇSGB belgesinin kendisinde; 2026 Ocak ve Temmuz tutarlarıyla kuruşu kuruşuna doğrulandı.)
// Yeni dönem YALNIZ A tablosu = B hesabı = B belgesinde yazan sonuç ise veriye yazılır (karar "guncelle").
// Biri eksikse ya da uyuşmazsa hiçbir şey yazılmaz, karar "uyari" olur (teknik uyarı santepeli@gmail.com'a gider).
// Hazine sitesi (muhasebat.hmb.gov.tr) tarayıcıda çalışan uygulama olduğundan makineyle okunamıyor (2026-12-05 denendi).
//
// Kullanım (depo kökünde):
//   node tavan-kontrol.mjs         → yalnız kontrol; sonucu JSON yazar (çıkış 0: değişiklik yok / güncellenebilir, 2: uyarı)
//   node tavan-kontrol.mjs --yaz   → "guncelle" ise kidem-tavani.json'a yeni dönemi ekler (GitHub Actions bunu çalıştırır, Pages yayınlar)
// Gerekli: pdftotext (poppler-utils). GitHub Actions'ta: sudo apt-get install -y poppler-utils
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

export const CSGB = 'https://www.csgb.gov.tr';
export const CSGB_SAYFA = CSGB + '/%C4%B1statistikler/calisma-hayati-%C4%B1statistikleri/kidem-tazminati-tavan-miktari/';
const AYLAR = ['ocak', 'şubat', 'mart', 'nisan', 'mayıs', 'haziran', 'temmuz', 'ağustos', 'eylül', 'ekim', 'kasım', 'aralık'];

/** "73.729,87" → 73729.87 */
export function sayi(s) { return Number(String(s).replace(/\./g, '').replace(',', '.')); }
/** "01.07.2026" → "2026-07-01" */
export function tarih(s) { const [g, a, y] = s.split('.'); return `${y}-${a}-${g}`; }
export function kurus(n) { return Math.round((n + Number.EPSILON) * 100) / 100; }

/** ÇSGB sayfasındaki PDF bağlantıları (HTML varlıkları çözülür). */
export function pdfBaglantilari(html) {
  return [...html.matchAll(/href="([^"]+\.pdf)"/gi)].map((m) => m[1].replace(/&#(\d+);/g, (_, k) => String.fromCharCode(+k)).replace(/&amp;/g, '&'))
    .map((u) => (u.startsWith('http') ? u : CSGB + u));
}

/** A) Yıllar tablosu metni → [{baslangic, bitis, tavan}] (yalnız 2000 sonrası TL satırları; sağ sütun). */
export function tabloOku(metin) {
  const sonuc = [];
  for (const m of metin.matchAll(/(\d{2}\.\d{2}\.\d{4})\s*-\s*(\d{2}\.\d{2}\.\d{4})\s+(?:\(\*+\)\s*)?([\d.]+,\d{2})\s*(?:₺|TL)?\s*$/gm)) {
    const b = tarih(m[1]);
    if (b >= '2005-01-01') sonuc.push({ baslangic: b, bitis: tarih(m[2]), tavan: sayi(m[3]) });
  }
  return sonuc;
}

/** B) Dönem belgesi metni → {baslangic, aylik, taban, yazan, hesap} ya da null. */
export function donemOku(metin) {
  const bas = metin.match(/(\d{2}\.\d{2}\.\d{4})\s+tarihi\s+itibar[ıi]yla/i);
  const aylik = metin.match(/^\s*1500\s+x\s+([\d,]+)\s/m);
  const taban = metin.match(/^\s*1000\s+x\s+([\d,]+)\s/m);
  const yazan = [...metin.matchAll(/^\s*=\s*([\d.]+,\d{2})\s*$/gm)].pop();
  if (!bas || !aylik || !taban || !yazan) return null;
  const ak = sayi(aylik[1]), tak = sayi(taban[1]);
  return { baslangic: tarih(bas[1]), aylik: ak, taban: tak, yazan: sayi(yazan[1]), hesap: tavanHesapla(ak, tak) };
}

/** Formül: aylık katsayı × 30.425 + taban aylık katsayısı × 1.000 (en yüksek devlet memurunun bir yıllık emeklilik ikramiyesi). */
export function tavanHesapla(aylik, taban) { return kurus(aylik * (1500 + 8000 + 500 + 9500 * 2.15) + taban * 1000); }

/** Dönem bitişi: 1 Ocak → 30 Haziran, 1 Temmuz → 31 Aralık. */
export function donemBitisi(bas) { return bas.slice(5) === '01-01' ? bas.slice(0, 4) + '-06-30' : bas.slice(0, 4) + '-12-31'; }

/**
 * Karar: mevcut veri + A tablosu + B dönem belgeleri + bugün → { karar: 'ayni'|'guncelle'|'uyari', yeni: [...], uyarilar: [...] }
 * Kurallar: tabloda olup veride olmayan dönem → B belgesi o dönem için var, B hesabı = B yazan = A tutarı ise "guncelle".
 * Veride olan bir dönemin tutarı tabloda farklıysa → uyarı (geçmiş tutar kendiliğinden değiştirilmez).
 * Ocak/Temmuz'un 20'si geçtiği hâlde bugünün dönemi hiçbir kaynakta yoksa → uyarı.
 */
export function karar(veri, tablo, donemBelgeleri, bugun) {
  const uyarilar = [], yeni = [];
  const var_ = new Map(veri.donemler.map((d) => [d.baslangic, d]));
  if (!tablo.length) uyarilar.push('ÇSGB yıllar tablosu okunamadı (biçim değişmiş olabilir).');
  for (const t of tablo) {
    const eski = var_.get(t.baslangic);
    if (eski) {
      if (Math.abs(eski.tavan - t.tavan) > 0.001) uyarilar.push(`${t.baslangic} dönemi: veride ${eski.tavan}, ÇSGB tablosunda ${t.tavan}. Geçmiş tutar kendiliğinden değiştirilmedi.`);
      continue;
    }
    if (t.baslangic < veri.donemler[0].baslangic) continue; // tablo başlangıcından eski dönemler kapsam dışı
    const b = donemBelgeleri.find((d) => d.baslangic === t.baslangic);
    if (!b) { uyarilar.push(`${t.baslangic} dönemi ÇSGB tablosunda var (${t.tavan}) ama dönem belgesi (katsayılar) bulunamadı; ikinci kaynak yok, yazılmadı.`); continue; }
    if (b.hesap !== t.tavan || b.yazan !== t.tavan) {
      uyarilar.push(`${t.baslangic} dönemi kaynaklar uyuşmuyor: tablo ${t.tavan}, belgede yazan ${b.yazan}, katsayılarla hesap ${b.hesap} (aylık ${b.aylik}, taban ${b.taban}). Yazılmadı.`);
      continue;
    }
    if (t.bitis !== donemBitisi(t.baslangic)) { uyarilar.push(`${t.baslangic} dönemi beklenmeyen bitiş tarihi: ${t.bitis}. Yazılmadı.`); continue; }
    yeni.push({ baslangic: t.baslangic, bitis: t.bitis, tavan: t.tavan, aylik: b.aylik, taban: b.taban });
  }
  // açıklanması geciken dönem
  const [y, a, g] = bugun.split('-').map(Number);
  const donemBas = `${y}-${a <= 6 ? '01' : '07'}-01`;
  const bilinen = new Set([...var_.keys(), ...yeni.map((d) => d.baslangic)]);
  if (!bilinen.has(donemBas) && (a !== 1 && a !== 7 || g > 20)) uyarilar.push(`Bugünün dönemi (${donemBas}) için tavan hâlâ bulunamadı. Sayfa "henüz açıklanmadı" notunu gösteriyor.`);
  return { karar: uyarilar.length ? 'uyari' : (yeni.length ? 'guncelle' : 'ayni'), yeni, uyarilar };
}

/** Veriye yeni dönemleri ekler (sıralı); kaynak bilgisini yazar. Saf işlev: yeni nesne döner. */
export function veriyeEkle(veri, yeni, bugun) {
  const v = structuredClone(veri);
  for (const d of yeni) {
    const anahtar = 'csgb-' + d.baslangic.slice(0, 7);
    const ay = AYLAR[+d.baslangic.slice(5, 7) - 1];
    v.kaynaklar[anahtar] = { ad: `T.C. Çalışma ve Sosyal Güvenlik Bakanlığı, Kıdem tazminatı hesap tablosu, ${d.baslangic.slice(8)}.${d.baslangic.slice(5, 7)}.${d.baslangic.slice(0, 4)} dönemi`, url: d.url || CSGB_SAYFA };
    v.donemler.push({ baslangic: d.baslangic, bitis: d.bitis, tavan: d.tavan, kaynak: anahtar,
      not: `Otomatik eklendi (${bugun}): ÇSGB yıllar tablosu ile ${ay} dönemi belgesindeki katsayılarla hesap (aylık ${String(d.aylik).replace('.', ',')}, taban ${String(d.taban).replace('.', ',')}) aynı tutarı verdi.`,
      dogrulanmadi: false });
  }
  v.donemler.sort((x, y) => x.baslangic.localeCompare(y.baslangic));
  if (yeni.length) v.son_kontrol = bugun;
  return v;
}

async function indir(url) {
  const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (tavan-kontrol; tepeliavukatlik.com)' }, signal: AbortSignal.timeout(60_000) });
  if (!r.ok) throw new Error(`${url} → HTTP ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}
function pdfMetni(buf) {
  const k = mkdtempSync(join(tmpdir(), 'tavan-'));
  try { const f = join(k, 'b.pdf'); writeFileSync(f, buf); return execFileSync('pdftotext', ['-layout', '-enc', 'UTF-8', f, '-'], { encoding: 'utf8' }); }
  finally { rmSync(k, { recursive: true, force: true }); }
}

async function calistir() {
  const kok = dirname(fileURLToPath(import.meta.url));
  const ai = process.argv.indexOf('--veri');
  const veriYolu = ai > 0 ? process.argv[ai + 1] : join(kok, 'kidem-tavani.json');
  const veri = JSON.parse(readFileSync(veriYolu, 'utf8'));
  const bugun = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10); // Türkiye saati
  const baglantilar = pdfBaglantilari((await indir(CSGB_SAYFA)).toString('utf8'));
  const tabloUrl = baglantilar.find((u) => /y[ıi]llar/i.test(decodeURIComponent(u)));
  const tablo = tabloUrl ? tabloOku(pdfMetni(await indir(tabloUrl))) : [];
  const belgeler = [];
  for (const u of baglantilar.filter((x) => x !== tabloUrl && /d(ö|o|%C3%B6)nem/i.test(decodeURIComponent(x)))) {
    const d = donemOku(pdfMetni(await indir(encodeURI(decodeURI(u)))));
    if (d) belgeler.push({ ...d, url: u });
  }
  const s = karar(veri, tablo, belgeler, bugun);
  s.yeni = s.yeni.map((d) => ({ ...d, url: belgeler.find((b) => b.baslangic === d.baslangic)?.url }));
  const rapor = { bugun, tabloUrl, tabloSatir: tablo.length, belgeler: belgeler.map(({ baslangic, aylik, taban, yazan, hesap, url }) => ({ baslangic, aylik, taban, yazan, hesap, url })), ...s };
  if (process.argv.includes('--yaz') && s.karar === 'guncelle') {
    writeFileSync(veriYolu, JSON.stringify(veriyeEkle(veri, s.yeni, bugun), null, 2) + '\n');
    rapor.yazildi = true;
  }
  console.log(JSON.stringify(rapor, null, 2));
  process.exit(s.karar === 'uyari' ? 2 : 0);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) calistir().catch((e) => { console.error('tavan-kontrol hata:', e.message); process.exit(1); });
