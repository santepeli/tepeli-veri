// Sitedeki değişen yasal rakamların resmî kaynaklardan kontrolü (D142). Kıdem tavanı ayrı: tavan-kontrol.mjs.
//   node guncel-kontrol.mjs          → kontrol eder, yazmaz      node guncel-kontrol.mjs --yaz  → doğrulananı yazar
//   node guncel-kontrol.mjs --sinama → OCR yolunu 2025 sonundaki gerçek Resmî Gazete belgeleriyle dener, yazmaz
// Çıkış: 0 tamam, 2 uyarı (o türde hiçbir şey yazılmadı; GitHub işi kırmızı olur), 1 beklenmeyen hata.
// Geçici erişim sorunu: son başarılı kontrolün üstünden 7 gün (20 Aralık – 20 Ocak: 2 gün) geçince uyarıya döner.
// Gerekli: pdftotext, pdftoppm (poppler-utils), tesseract (tesseract-ocr-tur).
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import * as o from './okuyucu.mjs';
import * as k from './karar.mjs';

export const RG = 'https://www.resmigazete.gov.tr', ASGARI = 'https://www.csgb.gov.tr/poco-pages/asgari-ucret/';
export const ISKUR = 'https://www.iskur.gov.tr/is-arayan/issizlik-sigortasi/issizlik-odenegi/';
export const MEVZUAT = (no) => `https://www.mevzuat.gov.tr/MevzuatMetin/${no === '193' ? '1.4' : '1.5'}.${no}.pdf`;
class Erisim extends Error {}

async function indir(url) {
  let h;
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (tepeli-veri kontrol)' }, signal: AbortSignal.timeout(45_000) });
      if (r.ok) return Buffer.from(await r.arrayBuffer());
      h = `HTTP ${r.status}`;
    } catch (e) { h = e.cause?.code || e.message; }
    await new Promise((c) => setTimeout(c, 2000 * (i + 1)));
  }
  throw new Erisim(`${url} → ${h}`);
}
function gecici(is) { const d = mkdtempSync(join(tmpdir(), 'guncel-')); try { return is(d); } finally { rmSync(d, { recursive: true, force: true }); } }
const pdfMetni = (buf) => gecici((d) => { writeFileSync(join(d, 'b.pdf'), buf); return execFileSync('pdftotext', ['-layout', '-enc', 'UTF-8', join(d, 'b.pdf'), '-'], { encoding: 'utf8', maxBuffer: 5e7 }); });
// Resmî Gazete PDF'lerinin çoğu tarama ya da bozuk yazı tipli: resme çevrilip OCR ile okunur (ilk 6 sayfa)
const ocr = (buf) => gecici((d) => {
  writeFileSync(join(d, 'b.pdf'), buf);
  execFileSync('pdftoppm', ['-r', '300', '-gray', '-l', '6', '-png', join(d, 'b.pdf'), join(d, 's')]);
  return readdirSync(d).filter((f) => f.endsWith('.png')).sort().map((f) => execFileSync('tesseract', [join(d, f), '-', '-l', 'tur', '--psm', '6'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })).join('\n');
});
const gercek = {
  html: async (u) => (await indir(u)).toString('utf8'),
  pdf: async (u) => pdfMetni(await indir(u)),
  belge: async (u) => (u.endsWith('.pdf') ? ocr(await indir(u)) : o.htmlMetni(new TextDecoder('windows-1254').decode(await indir(u)))),
};

/** Resmî Gazete fihristlerini son taranan günden (3 gün geriden) bugüne okur; mükerrer sayılar dahil. */
async function gazeteTara(durum, bugun, ag) {
  for (let g = o.gunEkle(durum.rg_taranan, -3), n = 0; g <= bugun && n < 90; g = o.gunEkle(g, 1), n++) {
    const f = o.fihristOku(await ag.html(`${RG}/fihrist?tarih=${g}`), g);
    if (!f.yayimlandi) { if (g < o.gunEkle(bugun, -1)) return [`Resmî Gazete ${g} fihristi okunamadı (biçim değişmiş olabilir).`]; return []; }
    for (const m of f.mukerrer) f.belgeler.push(...o.fihristOku(await ag.html(RG + m.replace(RG, '')), g).belgeler);
    for (const b of f.belgeler) if (!durum.rg_bulunan.some((x) => x.url === b.url)) durum.rg_bulunan.push({ tarih: g, ...b });
    if (g > durum.rg_taranan) durum.rg_taranan = g;
  }
  return [];
}

export async function kontrol({ kok, bugun, yaz = false, ag = gercek }) {
  const oku = (f) => JSON.parse(readFileSync(join(kok, f), 'utf8'));
  const veri = oku('guncel-veri.json'), durum = oku('durum.json'), kidem = oku('kidem-tavani.json'), T = veri.turler, rapor = {};
  let kidemDegisti = false;
  const tur = async (ad, is) => {
    const d = durum.turler[ad] ||= { son_basarili: bugun };
    let s;
    try { s = await is(); } catch (e) {
      if (!(e instanceof Erisim) && !e.erisim) throw e;
      const sinir = /-(12-(2|3)|01-(0|1|20))/.test(bugun) ? 2 : 7, gec = d.son_basarili < o.gunEkle(bugun, -sinir);
      s = { yeni: [], uyarilar: gec ? [`${d.son_basarili} gününden beri kaynağa ulaşılamıyor: ${e.message}`] : [], erisim: e.message };
    }
    const tamam = !s.uyarilar.length && !s.erisim;
    if (tamam) d.son_basarili = bugun;
    d.sonuc = tamam ? 'tamam' : s.uyarilar.length ? 'uyari' : 'ulasilamadi';
    d.aciklama = s.uyarilar.join(' ') || s.erisim || undefined;
    rapor[ad] = { sonuc: d.sonuc, eklenen: tamam ? s.yeni : [], uyarilar: s.uyarilar, erisim: s.erisim };
    if (tamam && s.yeni.length) { T[ad].donemler = k.ekle(T[ad].donemler, s.yeni.map((d) => ({ ...d, eklendi: bugun }))); veri.degisti = bugun; return s.yeni; }
    return [];
  };
  // yalnız henüz işlenmemiş belgeler indirilip okunur
  const belgeler = async (ad, sonTarih) => Promise.all(durum.rg_bulunan.filter((b) => b.tur === ad && b.tarih > sonTarih).sort((a, b) => a.tarih.localeCompare(b.tarih))
    .map(async (b) => ({ ...b, metin: await ag.belge(b.url) })));
  const metinler = {}, mevzuat = async (no) => (metinler[no] ??= await ag.pdf(MEVZUAT(no)));
  const sonu = (ad) => T[ad].donemler.at(-1);

  await tur('resmi_gazete', async () => ({ yeni: [], uyarilar: await gazeteTara(durum, bugun, ag) }));
  const eklenen = await tur('asgari_ucret', async () => k.asgariKarar(T.asgari_ucret.donemler, o.asgariOku(await ag.html(ASGARI)), await belgeler('asgari_ucret', sonu('asgari_ucret').rg_tarih), bugun));
  for (const d of eklenen) { // bugünkü site asgari ücreti kidem-tavani.json'dan okur: aynı biçimde oraya da eklenir
    const a = 'csgb-asgari-' + (d.baslangic.endsWith('01-01') ? d.baslangic.slice(0, 4) : d.baslangic.slice(0, 7));
    kidem.kaynaklar[a] = { ad: `T.C. Çalışma ve Sosyal Güvenlik Bakanlığı, asgari ücret (${d.baslangic} – ${d.bitis})`, url: ASGARI };
    kidem.asgari_ucret = k.ekle(kidem.asgari_ucret, [{ baslangic: d.baslangic, bitis: d.bitis, brut: d.brut, net: d.net, kaynak: a, not: `Otomatik eklendi (${bugun}): ÇSGB sayfası ile Resmî Gazete kararı (${d.rg_tarih}) aynı tutarı verdi. Referans ve uyarı için kullanılır, hesaba girmez.` }]);
    if (bugun > kidem.son_kontrol) kidem.son_kontrol = bugun;
    kidemDegisti = true;
  }
  await tur('sgk_tavani', async () => k.sgkKarar(T.sgk_tavani.donemler, T.asgari_ucret.donemler, o.tavanKati(await mevzuat('5510')), bugun));
  await tur('gelir_vergisi', async () => k.vergiKarar(T.gelir_vergisi.donemler, o.tarifeOku(await mevzuat('193')), await belgeler('gelir_vergisi', `${sonu('gelir_vergisi').yil}-12-14`), bugun));
  await tur('reeskont', async () => k.reeskontKarar(T.reeskont.donemler, o.tcmbOku(await ag.html(k.TCMB)), await belgeler('yasal_faiz', sonu('reeskont').baslangic), bugun));
  await tur('yasal_faiz', async () => {
    if (rapor.reeskont.sonuc !== 'tamam') { if (bugun > o.gunEkle(sonu('yasal_faiz').bitis, 3)) return { yeni: [], uyarilar: ['Kanuni faiz hesaplanamadı: reeskont oranı doğrulanmadı.'] }; throw Object.assign(new Error('reeskont oranı doğrulanmadı'), { erisim: true }); }
    const kural = o.kuralDenetle({ 3095: await mevzuat('3095') }).filter((x) => x.startsWith('3095'));
    return kural.length ? { yeni: [], uyarilar: kural } : k.faizKarar(T.yasal_faiz.donemler, T.reeskont.donemler, durum.rg_taranan, bugun);
  });
  await tur('avukatlik_ucreti', async () => k.avukatlikKarar(T.avukatlik_ucreti.donemler, durum.rg_bulunan.filter((b) => b.tur === 'avukatlik_ucreti'), bugun));
  await tur('oranlar', async () => { for (const no of ['5510', '4447', '3095']) await mevzuat(no); return { yeni: [], uyarilar: [...o.kuralDenetle(metinler), ...o.damgaDenetle(await ag.html(ISKUR))] }; });

  durum.son_kontrol = bugun;
  if (yaz) {
    const y = (f, n) => writeFileSync(join(kok, f), JSON.stringify(n, null, 2) + '\n');
    if (veri.degisti === bugun) y('guncel-veri.json', veri);
    if (kidemDegisti) y('kidem-tavani.json', kidem);
    y('durum.json', durum);
  }
  return rapor;
}

async function sinama() {
  const D = [['asgari ücret kararı 26.12.2025', `${RG}/eskiler/2025/12/20251226-6.pdf`, [1101]], ['gelir vergisi tebliği 332', `${RG}/eskiler/2025/12/20251231M5-30.pdf`, [190000, 400000, 1500000, 5300000]],
    ['gelir vergisi 2025 (329)', `${RG}/eskiler/2024/12/20241230M2-12.htm`, [158000, 330000, 1200000, 4300000]], ['gelir vergisi 2024 (324)', `${RG}/eskiler/2023/12/20231230M2-12.pdf`, [110000, 230000, 870000, 3000000]],
    ['gelir vergisi 2023 (323)', `${RG}/eskiler/2022/12/20221230M2-13.htm`, [70000, 150000, 550000, 1900000]], ['gelir vergisi 2022 (317)', `${RG}/eskiler/2021/12/20211221-16.htm`, [32000, 70000, 250000, 880000]],
    ['avukatlık tarifesi eki 03.11.2026', `${RG}/eskiler/2026/11/20261103-3-1.pdf`, [5500, 2400]],
    ['reeskont 20.12.2025', `${RG}/eskiler/2025/12/20251220-12.pdf`, [38.75, 39.75]]];
  let kotu = 0;
  for (const [ad, url, beklenen] of D) {
    const m = await gercek.belge(url), s = o.sayilar(m), eksik = beklenen.filter((x) => !s.has(x) && !o.faizTebligi(m)?.includes(x));
    console.log(`${eksik.length ? 'KALDI' : 'GEÇTİ'} OCR ${ad}${eksik.length ? ' eksik: ' + eksik : ''}`);
    if (eksik.length) { kotu++; console.log(m.slice(0, 6000)); }
  }
  return kotu ? 2 : 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    if (process.argv.includes('--sinama')) process.exitCode = await sinama();
    else {
      const bugun = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10); // Türkiye saati
      const r = await kontrol({ kok: dirname(fileURLToPath(import.meta.url)), bugun, yaz: process.argv.includes('--yaz') });
      console.log(JSON.stringify(r, null, 2));
      for (const [ad, x] of Object.entries(r)) for (const u of x.uyarilar) { console.log(`::error title=${ad}::${u}`); process.exitCode = 2; }
    }
  } catch (e) { console.error('guncel-kontrol hata:', e); process.exitCode = 1; }
}
