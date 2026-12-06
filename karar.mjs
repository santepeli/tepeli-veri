// Karar işlevleri (ağ yok): mevcut veri + okunan kaynaklar + gün → { yeni: [...], uyarilar: [...] }.
// Kural: yeni değer yalnız bağımsız resmî okumalar aynıysa eklenir; uyarı varsa o türde hiçbir şey yazılmaz.
// Yayımlanmış bir tutar hiçbir zaman kendiliğinden değişmez.
import { gunEkle, kurus, sgkTavani, sayilar } from './okuyucu.mjs';
export const kapsayan = (l, gun) => l.find((d) => d.baslangic <= gun && gun <= d.bitis);
const son = (l) => l[l.length - 1];
const ayni = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Asgari ücret: ÇSGB sayfası (brüt, net) = Resmî Gazete kararı (OCR: günlük tutar = brüt ÷ 30). */
export function asgariKarar(l, okunan, rg, bugun) {
  const u = [], yeni = [], s = son(l);
  if (!okunan) return { yeni, uyarilar: ['ÇSGB asgari ücret sayfası okunamadı (biçim ya da kesinti oranı değişmiş olabilir).'] };
  const eski = l.find((d) => d.baslangic === okunan.baslangic);
  if (eski) { if (eski.brut !== okunan.brut || eski.net !== okunan.net) u.push(`${eski.baslangic} dönemi: veride ${eski.brut}/${eski.net}, ÇSGB'de ${okunan.brut}/${okunan.net}. Değiştirilmedi.`); }
  else if (okunan.baslangic < s.baslangic) u.push(`ÇSGB sayfası eski dönem gösteriyor: ${okunan.baslangic}.`);
  else {
    const gunluk = kurus(okunan.brut / 30), k = rg.filter((b) => b.tarih > s.rg_tarih && sayilar(b.metin || '').has(gunluk));
    if (!/^\d{4}-0[17]-01$/.test(okunan.baslangic)) u.push(`Beklenmeyen dönem başlangıcı: ${okunan.baslangic}. Yazılmadı.`);
    else if (!(okunan.brut >= s.brut && okunan.brut < s.brut * 2.5)) u.push(`Olağan dışı tutar: ${s.brut} → ${okunan.brut}. Yazılmadı.`);
    else if (!k.length) u.push(`ÇSGB ${okunan.baslangic} için brüt ${okunan.brut} diyor; Resmî Gazete kararında günlük ${gunluk} bulunamadı. Yazılmadı.`);
    else yeni.push({ ...okunan, rg_tarih: son(k).tarih, kaynaklar: ['https://www.csgb.gov.tr/poco-pages/asgari-ucret/', son(k).url], eklendi: bugun });
  }
  const bekleyen = rg.find((b) => b.tarih > s.rg_tarih && gunEkle(b.tarih, 5) <= bugun);
  if (!yeni.length && bekleyen) u.push(`Resmî Gazete'de yeni asgari ücret kararı var (${bekleyen.tarih}, ${bekleyen.url}) ama ÇSGB sayfasıyla doğrulanamadı.`);
  if (!kapsayan([...l, ...yeni], gunEkle(bugun, -1)) && !kapsayan([...l, ...yeni], bugun)) u.push(`Bugün (${bugun}) için asgari ücret yok.`);
  return { yeni, uyarilar: u };
}

/** SGK tavanı = doğrulanmış brüt asgari ücret × 5510 m.82'deki kat; dönem başlamadan yazılmaz (kat yılbaşında değişebilir). */
export function sgkKarar(l, asgari, kat, bugun) {
  const a = kapsayan(asgari, bugun), d = kapsayan(l, bugun);
  if (!kat) return { yeni: [], uyarilar: ['5510 m.82 okunamadı: prime esas kazanç üst sınırının katı bulunamadı.'] };
  if (!a) return { yeni: [], uyarilar: [] }; // asgari ücret türü zaten uyarır
  const tavan = sgkTavani(a.brut, kat);
  if (d && d.baslangic >= a.baslangic) return { yeni: [], uyarilar: d.tavan === tavan ? [] : [`SGK tavanı: veride ${d.tavan}, kanundaki ${kat} katla ${tavan}. Değiştirilmedi.`] };
  if (kat !== son(l).kat) return { yeni: [], uyarilar: [`SGK tavanı katı değişti: ${son(l).kat} → ${kat}. Elle doğrulayın; yazılmadı.`] };
  return { yeni: [{ baslangic: a.baslangic, bitis: a.bitis, tavan, kat, kaynaklar: ['https://www.mevzuat.gov.tr/MevzuatMetin/1.5.5510.pdf', ...a.kaynaklar], eklendi: bugun }], uyarilar: [] };
}

/** Gelir vergisi ücret tarifesi: GVK m.103 (mevzuat.gov.tr) = yılbaşı Gelir Vergisi Genel Tebliği (OCR). */
export function vergiKarar(l, dilim, rg, bugun) {
  const s = son(l), yil = +bugun.slice(0, 4), varMi = s.yil >= yil;
  if (!dilim) return { yeni: [], uyarilar: ['GVK m.103 ücret tarifesi okunamadı (biçim, oran ya da kanun değişmiş olabilir).'] };
  if (ayni(dilim, s.dilimler)) return { yeni: [], uyarilar: varMi || bugun < `${yil}-01-05` ? [] : [`${yil} gelir vergisi tarifesi hâlâ yok: mevzuat.gov.tr ${s.yil} tarifesini gösteriyor. Resmî Gazete tebliğinden elle doğrulayın.`] };
  if (varMi && bugun >= `${yil}-12-25`) return { yeni: [], uyarilar: [] }; // kanun metni yeni yılın tutarlarını erken göstermiş olabilir
  if (varMi) return { yeni: [], uyarilar: [`GVK m.103 değişmiş: veride ${s.yil} için ${s.dilimler}, metinde ${dilim}. Değiştirilmedi.`] };
  const k = rg.find((b) => b.tarih >= `${yil - 1}-12-15` && b.tarih <= `${yil}-01-15` && dilim.every((x) => sayilar(b.metin || '').has(x)));
  if (!k || dilim.some((x, i) => x < s.dilimler[i])) return { yeni: [], uyarilar: [`${yil} tarifesi: kanun metninde ${dilim}; yılbaşı tebliğinde aynı dört tutar bulunamadı. Yazılmadı.`] };
  return { yeni: [{ yil, baslangic: `${yil}-01-01`, bitis: `${yil}-12-31`, dilimler: dilim, kaynaklar: ['https://www.mevzuat.gov.tr/MevzuatMetin/1.4.193.pdf', k.url], eklendi: bugun }], uyarilar: [] };
}

/** TCMB reeskont/avans satırları: yeni satır yalnız aynı günlerdeki Resmî Gazete tebliğinde iki oran da varsa eklenir. */
export function reeskontKarar(l, tablo, rg, bugun) {
  const u = [], yeni = [], s = son(l);
  for (const e of l) { const t = tablo.find((x) => x.baslangic === e.baslangic); if (!t || t.reeskont !== e.reeskont || t.avans !== e.avans) u.push(`TCMB tablosunda ${e.baslangic} satırı yok ya da farklı. Değiştirilmedi.`); }
  const yakin = (t, b) => Math.abs(Date.parse(t) - Date.parse(b)) <= 5 * 864e5;
  for (const t of tablo.filter((x) => x.baslangic > s.baslangic)) {
    const k = rg.find((b) => yakin(t.baslangic, b.tarih) && sayilar(b.metin || '').has(t.reeskont) && sayilar(b.metin || '').has(t.avans));
    if (k) yeni.push({ ...t, kaynaklar: [k.url], eklendi: bugun }); else u.push(`TCMB'de yeni oran ${t.baslangic} %${t.reeskont}/%${t.avans}; Resmî Gazete tebliğiyle doğrulanamadı. Yazılmadı.`);
  }
  for (const b of rg) if (b.tarih > s.baslangic && !yeni.some((t) => yakin(t.baslangic, b.tarih))) u.push(`Resmî Gazete'de faiz kararı var (${b.tarih}, ${b.url}) ama TCMB tablosunda karşılığı yok.`);
  return { yeni, uyarilar: u };
}

/** Kanuni faiz (3095 m.1): 31 Aralık reeskontu × %80; 30 Haziran'da 5+ puan fark varsa 2. yarıda 30 Haziran oranı × %80. */
export function faizKarar(l, reeskont, rgTaranan, bugun) {
  const yeni = [], oran = (g) => son(reeskont.filter((r) => r.baslangic <= g)).reeskont;
  for (let b = gunEkle(son(l).bitis, 1); b <= bugun; b = gunEkle(son(yeni).bitis, 1)) {
    const y = +b.slice(0, 4), ilk = b.slice(5) === '01-01';
    if (rgTaranan < b) return { yeni, uyarilar: bugun > gunEkle(b, 2) ? [`${b} kanuni faizi yazılmadı: Resmî Gazete ${rgTaranan} gününe kadar tarandı.`] : [] };
    const aralik = oran(`${y - 1}-12-31`), haziran = oran(`${y}-06-30`), r = !ilk && Math.abs(haziran - aralik) >= 5 ? haziran : aralik;
    yeni.push({ baslangic: b, bitis: ilk ? `${y}-06-30` : `${y}-12-31`, oran: Math.round(r * 80) / 10000, reeskont: r,
      kaynaklar: ['https://www.mevzuat.gov.tr/MevzuatMetin/1.5.3095.pdf', TCMB], eklendi: bugun });
  }
  return { yeni, uyarilar: [] };
}
export const TCMB = 'https://www.tcmb.gov.tr/wps/wcm/connect/TR/TCMB+TR/Main+Menu/Temel+Faaliyetler/Para+Politikasi/Reeskont+ve+Avans+Faiz+Oranlari';

/** Avukatlık Asgari Ücret Tarifesi: elle girilir, izlenir. Yeni tarife ya da değişiklik çıkınca iş hata verir. */
export function avukatlikKarar(l, rg, bugun) {
  const s = son(l), b = rg.filter((x) => x.tarih > s.rg_tarih);
  const uyarilar = b.map((x) => `Yeni Avukatlık Asgari Ücret Tarifesi / değişikliği: ${x.tarih} ${x.baslik} ${x.url}. Sözlü danışma tutarını guncel-veri.json'a elle yazın (tutar değişmediyse yalnız rg_tarih).`);
  if (!b.length && gunEkle(s.baslangic, 400) < bugun) uyarilar.push(`Avukatlık tarifesi ${s.baslangic} tarihli; 400 günü geçti, yenisini arayın.`);
  return { yeni: [], uyarilar };
}

/** Dönemi ekler. Yıl ortasında başlayan yeni dönem yalnız öncekinin bitiş gününü kısaltır; tutarlar değişmez. */
export function ekle(l, yeni) {
  const r = structuredClone(l);
  for (const d of yeni) { const s = son(r); if (s.bitis && s.bitis >= d.baslangic) s.bitis = gunEkle(d.baslangic, -1); r.push(d); }
  return r;
}
