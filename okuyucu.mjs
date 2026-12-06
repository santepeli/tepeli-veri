// Resmî sayfa ve belgelerin metninden rakam okuyan saf işlevler (ağ yok). Okunamayan şey null/boş döner, tahmin edilmez.
export const gunEkle = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
export const kurus = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
/** "33.030,00" → 33030 */
export const sayi = (s) => Number(String(s).replace(/\./g, '').replace(',', '.'));
const iso = (s) => s.split(/[./]/).reverse().join('-');

export function htmlMetni(h) {
  return h.replace(/<(style|script|svg|head)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&#x([0-9a-f]+);/gi, (_, k) => String.fromCodePoint(parseInt(k, 16)))
    .replace(/&#(\d+);/g, (_, k) => String.fromCodePoint(+k)).replace(/&amp;/g, '&').replace(/\s+/g, ' ');
}
/** Metindeki Türkçe biçimli sayılar (OCR çıktısı dahil) → Set */
export function sayilar(metin) {
  return new Set([...metin.matchAll(/(?<![\d.,])\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?(?![\d])|(?<![\d.,])\d+(?:,\d{1,2})?(?![\d])/g)].map((m) => sayi(m[0])));
}

/** Resmî Gazete günlük fihristi → { yayimlandi, mukerrer: [yol], belgeler: [{tur, baslik, url}] } */
const RG_TUR = [['asgari_ucret', /asgari ücret tespit komisyonu/i], ['gelir_vergisi', /gelir vergisi genel tebliği/i],
  ['yasal_faiz', /reeskont ve avans|kanuni faiz/i], ['avukatlik_ucreti', /avukatlık asgari ücret tarifesi/i]];
export function fihristOku(html, gun) {
  const anahtar = gun.replace(/-/g, '');
  const l = [...html.matchAll(/<a [^>]*href="([^"]*)"[^>]*>([^<]*)/g)].map((m) => ({ url: m[1].replace(/&amp;/g, '&'), baslik: m[2].replace(/^[\s–-]+/, '').trim() }));
  const belgeler = l.filter((x) => x.url.includes('/' + anahtar)).flatMap((x) => { const t = RG_TUR.find(([, re]) => re.test(x.baslik)); return t ? [{ tur: t[0], ...x }] : []; });
  return { yayimlandi: l.some((x) => x.url.includes('/' + anahtar)), belgeler, mukerrer: [...new Set(l.map((x) => x.url).filter((u) => u.includes(`tarih=${gun}&mukerrer=`)))] };
}

/** ÇSGB asgari ücret sayfası → { baslangic, bitis, brut, net } ya da null. Net = brüt − %14 − %1 tutmuyorsa null. */
export function asgariOku(html) {
  const m = htmlMetni(html).match(/(\d{2}\/\d{2}\/\d{4}) ?[-–] ?(\d{2}\/\d{2}\/\d{4}) ASGARİ ÜCRETİN NETİNİN HESABI.{0,30}? ASGARİ ÜCRET ([\d.]+,\d{2}) .*?NET ASGARİ ÜCRET ([\d.]+,\d{2})/);
  if (!m) return null;
  const s = { baslangic: iso(m[1]), bitis: iso(m[2]), brut: sayi(m[3]), net: sayi(m[4]) };
  return s.baslangic < s.bitis && Math.abs(s.brut * 0.85 - s.net) < 0.02 ? s : null;
}

/** TCMB tablosu → [{ baslangic, reeskont, avans }] (yüzde, 2005 sonrası, tarih sıralı) */
export function tcmbOku(html) {
  return [...htmlMetni(html).matchAll(/(\d{2}\.\d{2}\.\d{4}) (\d{1,2}(?:,\d{1,2})?) (\d{1,2}(?:,\d{1,2})?)(?= )/g)]
    .map((m) => ({ baslangic: iso(m[1]), reeskont: sayi(m[2]), avans: sayi(m[3]) })).filter((r) => r.baslangic >= '2005-01-01').sort((a, b) => a.baslangic.localeCompare(b.baslangic));
}

/** Reeskont tebliği (OCR) → [reeskont, avans] ya da null; oranlar "38,75" ya da "38.75" basılabilir */
export function faizTebligi(metin) {
  const m = metin.replace(/\s+/g, ' ').match(/iskonto faiz oranı yıllık (?:yüzde|%) ?(\d{1,2}(?:[.,]\d{1,2})?)\D.{0,20}?avans işlemlerinde uygulanacak faiz oranı ise yıllık (?:yüzde|%) ?(\d{1,2}(?:[.,]\d{1,2})?)/);
  return m ? [m[1], m[2]].map((x) => Number(x.replace(',', '.'))) : null;
}

export const GV_ORAN = [0.15, 0.20, 0.27, 0.35, 0.40];
/** Dilim sınırlarından birikmiş vergiler: tarifede basılı tutarlarla karşılaştırmak için */
export function birikmisVergi(d) { let t = 0, alt = 0; return d.map((ust, i) => { t = kurus(t + (ust - alt) * GV_ORAN[i]); alt = ust; return t; }); }
/** GVK m.103 (mevzuat.gov.tr) → ücret tarifesinin dört sınırı ya da null. Sınırlardan hesaplanan vergiler metindekilerle aynı olmalı. */
export function tarifeOku(metin) {
  const b = metin.replace(/\s+/g, ' ').match(/Madde 103 ?[–-] ?\(Değişik(.*?)oranında vergilendirilir/);
  if (!b) return null;
  const ilk = b[1].match(/\(([\d.]+) TL\) ?kadar/), ust = [...b[1].matchAll(/TL[’']nin \(([\d.]+) TL\)/g)].map((m) => sayi(m[1]));
  if (!ilk || ust.length !== 5) return null;
  const d = [sayi(ilk[1]), ust[0], ust[2], ust[4]], basili = new Set([...b[1].matchAll(/\(([\d.]{5,})/g)].map((m) => sayi(m[1])));
  return d.every((x, i) => !i || x > d[i - 1]) && birikmisVergi(d).every((v) => basili.has(v)) ? d : null;
}

/** 5510 m.82: prime esas kazanç üst sınırı, günlük alt sınırın kaç katı? */
export function tavanKati(metin) { const m = metin.replace(/\s+/g, ' ').match(/günlük kazanç alt sınırının (\d+(?:,\d+)?) katı/); return m ? sayi(m[1]) : null; }
/** SGK günlük tavanı kuruşa yuvarlar, sonra 30 ile çarpar */
export const sgkTavani = (brut, kat) => kurus(kurus(brut / 30 * kat) * 30);

/** Hesaplayıcılardaki oranların kanun metnindeki yeri; biri bulunamazsa kanun değişmiş olabilir. */
export const KURALLAR = [
  ['5510', 'SGK işçi payı: uzun vade %9', /%9[’']u sigortalı hissesi/],
  ['5510', 'SGK işçi payı: genel sağlık %5', /%5[’']i sigortalı/],
  ['4447', 'İşsizlik sigortası işçi payı %1', /% ?1 sigortalı, % ?2 işveren/],
  ['4447', 'İşsizlik ödeneği %40', /brüt kazancının yüzde kırkıdır/],
  ['4447', 'İşsizlik ödeneği tavanı %80', /ücretin brüt tutarının yüzde seksenini geçemez/],
  ['4447', 'İşsizlik ödeneği 600/900/1080 gün', /600 gün sigortalı.*?180 gün.*?900 gün sigortalı.*?240 gün.*?1080 gün sigortalı.*?300 gün/],
  ['3095', 'Kanuni faiz: reeskontun %80’i', /31 Aralık günü kısa vadeli kredi işlemlerinde uyguladığı reeskont oranının yüzde sekseni/],
  ['3095', 'Kanuni faiz: 30 Haziran 5 puan kuralı', /30 Haziran günü.{0,90}reeskont oranından beş puan veya daha çok farklı ise/],
];
export function kuralDenetle(metinler) { return KURALLAR.filter(([no, , re]) => !re.test((metinler[no] || '').replace(/\s+/g, ' '))).map(([no, ad]) => `${no} sayılı Kanun: "${ad}" metinde bulunamadı`); }

/** İŞKUR örnek tablosu (brüt → ödenek → damga → net): %40 ve binde 7,59 hâlâ geçerli mi? (488'in PDF tablosu sürüme göre farklı diziliyor) */
export function damgaDenetle(html) {
  const r = [...htmlMetni(html).matchAll(/([\d.]+,\d{2}) ([\d.]+,\d{2})(?: ?\(\*\))? ([\d.]+,\d{2}) ([\d.]+,\d{2})/g)].map((m) => m.slice(1).map(sayi)).filter(([b, o]) => Math.abs(b * 0.4 - o) < 0.02);
  return r.length && r.every(([, o, d, n]) => Math.abs(o * 0.00759 - d) < 0.011 && Math.abs(o - d - n) < 0.011) ? [] : ['İŞKUR örnek tablosunda %40 ödenek ve binde 7,59 damga vergisi doğrulanamadı.'];
}
