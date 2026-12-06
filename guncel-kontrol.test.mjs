// node --test — resmî sayfaların 2026-12-06 örnekleriyle (test-veri/). 2027 rakamları SAHTE TEST değeridir; geçici klasörde kalır.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import * as o from './okuyucu.mjs';
import * as k from './karar.mjs';
import { kontrol, MEVZUAT, ASGARI, ISKUR, RG } from './guncel-kontrol.mjs';

const t = (f) => readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'test-veri', f), 'utf8');
const V = JSON.parse(t('guncel-veri-2026-12.json')), T = V.turler, D = JSON.parse(t('durum-2026-12.json')), G = '2026-12-07';
const mev = { 193: t('mevzuat-193.txt'), 5510: t('mevzuat-5510.txt'), 4447: t('mevzuat-4447.txt'), 3095: t('mevzuat-3095.txt') };
const tarife = [190000, 400000, 1500000, 5300000], tcmb = o.tcmbOku(t('tcmb-reeskont.html'));

test('ÇSGB sayfası', () => assert.deepEqual(o.asgariOku(t('csgb-asgari-2026.html')), { baslangic: '2026-01-01', bitis: '2026-12-31', brut: 33030, net: 28075.5 }));
test('ÇSGB: net brütle tutmazsa, boşsa ya da biçim değişirse null', () => {
  const h = t('csgb-asgari-2026.html');
  assert.equal(o.asgariOku(h.replaceAll('28.075,50', '28.175,50')), null);
  assert.equal(o.asgariOku(h.replaceAll('NETİNİN HESABI', 'HESABI')), null);
  assert.equal(o.asgariOku('<html>Bakım çalışması</html>'), null);
});
test('GVK m.103 ücret tarifesi; tek rakam bozulursa null', () => {
  assert.deepEqual(o.tarifeOku(mev[193]), tarife);
  assert.equal(o.tarifeOku(mev[193].replaceAll('1.500.000', '1.600.000')), null);
  assert.equal(o.tarifeOku(mev[193].replaceAll('367.500', '367.000')), null);
  assert.equal(o.tarifeOku(''), null);
});
test('TCMB tablosu', () => { assert.deepEqual(tcmb.at(-1), { baslangic: '2025-12-20', reeskont: 38.75, avans: 39.75 }); assert.equal(tcmb.length, 34); assert.deepEqual(o.tcmbOku('<p>hata</p>'), []); });
test('SGK tavanı: kat kanundan, günlük kuruş yuvarlaması', () => { assert.equal(o.tavanKati(mev[5510]), 9); assert.equal(o.sgkTavani(33030, 9), 297270); assert.equal(o.sgkTavani(13414.5, 7.5), 100608.9); });
test('kanun kuralları metinde; metin değişirse yakalanır', () => {
  assert.deepEqual(o.kuralDenetle(mev), []);
  assert.equal(o.kuralDenetle({ ...mev, 4447: mev[4447].replace('yüzde seksenini', 'yüzde yüzünü') }).length, 1);
  assert.deepEqual(o.damgaDenetle(t('iskur-odenek.html')), []); assert.equal(o.damgaDenetle(t('iskur-odenek.html').replaceAll('0,00759', '0,00810')).length, 1); assert.equal(o.damgaDenetle('').length, 1);
  assert.equal(o.kuralDenetle({}).length, o.KURALLAR.length);
});
test('Resmî Gazete fihristi: belge, mükerrer, yayımlanmamış gün', () => {
  assert.equal(o.fihristOku(t('rg-2025-12-26.html'), '2025-12-26').belgeler[0].tur, 'asgari_ucret');
  assert.equal(o.fihristOku(t('rg-2025-12-31.html'), '2025-12-31').mukerrer.length, 6);
  assert.match(o.fihristOku(t('rg-2025-12-31-m5.html'), '2025-12-31').belgeler[0].baslik, /Seri No:332/);
  assert.equal(o.fihristOku(t('rg-2026-11-03.html'), '2026-11-03').belgeler[0].tur, 'avukatlik_ucreti');
  assert.equal(o.fihristOku(t('rg-2026-11-03.html'), '2026-12-25').yayimlandi, false);
});
test('OCR sayıları', () => assert.deepEqual([...o.sayilar('günlük 1.101,00 (bin) %38,75 190.000 TL')], [1101, 38.75, 190000]));

test('reeskont tebliği OCR metni; bozuk metin null', () => {
  assert.deepEqual(o.faizTebligi(t('rg-reeskont-2025-12-20.ocr.txt')), [38.75, 39.75]); assert.equal(o.faizTebligi('yüzde 38.75 ve 39.75'), null);
});

// SAHTE TEST rakamları
const teblig = (r, a) => `iskonto faiz oranı yıllık yüzde ${r}, avans işlemlerinde uygulanacak faiz oranı ise yıllık yüzde ${a} olarak`;
const SB = 40020, SN = 34017, ST = [250000, 500000, 2000000, 7000000], ilan = { tarih: '2026-12-26', url: 'x', metin: 'günlük 1.334,00' };
const csgb27 = { baslangic: '2027-01-01', bitis: '2027-12-31', brut: SB, net: SN };
const yazilmaz = (s, re) => { assert.deepEqual(s.yeni, []); assert.match(s.uyarilar.join(' '), re); };
const A = T.asgari_ucret.donemler;
test('asgari ücret: iki kaynak aynı → eklenir', () => assert.equal(k.asgariKarar(A, csgb27, [ilan], '2026-12-27').yeni[0].brut, SB));
test('asgari ücret: eksik, farklı, aşırı, bozuk → yazılmaz', () => {
  yazilmaz(k.asgariKarar(A, csgb27, [], '2026-12-27'), /bulunamadı/);
  yazilmaz(k.asgariKarar(A, csgb27, [{ ...ilan, metin: 'günlük 1.335,00' }], '2026-12-27'), /bulunamadı/);
  yazilmaz(k.asgariKarar(A, { ...csgb27, brut: 400200, net: 340170 }, [ilan], '2026-12-27'), /Olağan dışı/);
  yazilmaz(k.asgariKarar(A, null, [ilan], '2026-12-27'), /okunamadı/);
  yazilmaz(k.asgariKarar(A, { ...A.at(-1), brut: 1 }, [], G), /Değiştirilmedi/);
  yazilmaz(k.asgariKarar(A, A.at(-1), [ilan], '2026-12-31'), /yeni asgari ücret kararı var/);
  yazilmaz(k.asgariKarar(A, A.at(-1), [], '2027-01-02'), /için asgari ücret yok/);
});
test('yıl ortası zam: önceki dönemin yalnız bitişi kısalır, tutarı değişmez', () => {
  const l = k.ekle(A, [{ baslangic: '2026-07-01', bitis: '2026-12-31', brut: 1 }]);
  assert.equal(l.at(-2).bitis, '2026-06-30'); assert.equal(l.at(-2).brut, 33030); assert.equal(A.at(-1).bitis, '2026-12-31');
});
test('SGK tavanı: kat değişirse ya da okunamazsa yazılmaz', () => {
  const a = k.ekle(A, [{ ...csgb27, kaynaklar: [] }]), l = T.sgk_tavani.donemler;
  assert.deepEqual(k.sgkKarar(l, a, 9, '2026-12-30'), { yeni: [], uyarilar: [] });
  assert.equal(k.sgkKarar(l, a, 9, '2027-01-01').yeni[0].tavan, SB * 9);
  yazilmaz(k.sgkKarar(l, a, 10, '2027-01-01'), /katı değişti/); yazilmaz(k.sgkKarar(l, a, null, G), /okunamadı/); yazilmaz(k.sgkKarar(l, a, 10, G), /Değiştirilmedi/);
});
test('gelir vergisi: iki kaynak aynıysa eklenir; tebliğ yoksa, farklıysa, gecikirse yazılmaz', () => {
  const l = T.gelir_vergisi.donemler, b = { tarih: '2026-12-31', url: 'x', metin: '250.000 500.000 2.000.000 7.000.000' };
  assert.deepEqual(k.vergiKarar(l, ST, [b], '2027-01-02').yeni[0].dilimler, ST);
  yazilmaz(k.vergiKarar(l, ST, [], '2027-01-02'), /bulunamadı/);
  yazilmaz(k.vergiKarar(l, ST, [{ ...b, metin: '250.000 500.000 2.100.000 7.000.000' }], '2027-01-02'), /bulunamadı/);
  yazilmaz(k.vergiKarar(l, tarife, [b], '2027-01-05'), /hâlâ yok/); yazilmaz(k.vergiKarar(l, ST, [b], '2026-08-01'), /değişmiş/); yazilmaz(k.vergiKarar(l, null, [b], G), /okunamadı/);
  assert.deepEqual(k.vergiKarar(l, ST, [b], '2026-12-31'), { yeni: [], uyarilar: [] });
});
test('reeskont: yalnız tebliğle doğrulanan satır; tablo bozulursa ya da gecikirse uyarı', () => {
  const l = T.reeskont.donemler, y = { baslangic: '2026-12-19', reeskont: 30, avans: 31 }, b = { tarih: '2026-12-19', url: 'x', metin: teblig(30, 31) };
  assert.equal(k.reeskontKarar(l, [...tcmb, y], [b], '2026-12-20').yeni.length, 1);
  yazilmaz(k.reeskontKarar(l, [...tcmb, y], [{ ...b, metin: teblig(31, 32) }], '2026-12-20'), /doğrulanamadı/);
  yazilmaz(k.reeskontKarar(l, [...tcmb, y], [], '2026-12-20'), /doğrulanamadı/); yazilmaz(k.reeskontKarar(l, tcmb, [b], '2026-12-20'), /karşılığı yok/); yazilmaz(k.reeskontKarar(l, [], [], G), /farklı/);
});
test('kanuni faiz: %80, 5 puan kuralı, gazete taranmadan yazılmaz', () => {
  const l = T.yasal_faiz.donemler, R = (h) => [...T.reeskont.donemler, { baslangic: '2026-12-19', reeskont: 30 }, { baslangic: '2027-06-10', reeskont: h }];
  assert.equal(k.faizKarar(l, R(25), '2027-01-01', '2027-01-01').yeni[0].oran, 0.24);
  assert.deepEqual(k.faizKarar(l, R(25), '2027-07-01', '2027-07-01').yeni.map((x) => x.oran), [0.24, 0.2]);
  assert.deepEqual(k.faizKarar(l, R(25.5), '2027-07-01', '2027-07-01').yeni.map((x) => x.oran), [0.24, 0.24]);
  yazilmaz(k.faizKarar(l, R(25), '2026-12-30', '2027-01-04'), /taran/);
  assert.deepEqual(k.faizKarar(l, R(25), G, G).yeni, []);
});
test('avukatlık tarifesi: yeni tarife çıkınca ya da 400 gün geçince uyarı', () => {
  const l = T.avukatlik_ucreti.donemler;
  assert.deepEqual(k.avukatlikKarar(l, D.rg_bulunan.filter((b) => b.tur === 'avukatlik_ucreti'), G).uyarilar, []);
  yazilmaz(k.avukatlikKarar(l, [{ tarih: '2027-01-08', baslik: 'Değişiklik', url: 'x' }], '2027-01-08'), /elle yazın/); yazilmaz(k.avukatlikKarar(l, [], '2028-01-01'), /400/);
});

// ---- uçtan uca "1 Ocak 2027" provası: gerçek akış, sahte ağ, geçici klasör ----
function ortam() {
  const kok = mkdtempSync(join(tmpdir(), 'prova-')), y = (f, s) => writeFileSync(join(kok, f), s);
  y('guncel-veri.json', JSON.stringify(V)); y('durum.json', JSON.stringify(D)); y('kidem-tavani.json', t('kidem-tavani-2026-12.json'));
  const s = { gun: G, csgb: 2026, gvk: 2026, tcmbYeni: false, kapali: false, bozuk: false };
  const belge = { '2026-12-19': ['r', 'Reeskont ve Avans İşlemlerinde Uygulanacak Faiz Oranlarının Tespiti', teblig('30', '31')],
    '2026-12-26': ['a', 'Asgari Ücret Tespit Komisyonu Kararı', 'günlük 1.334,00'], '2026-12-31': ['g', 'Gelir Vergisi Genel Tebliği (Seri No: 999)', '2027 250.000 500.000 2.000.000 7.000.000'] };
  const a = (u, b) => `<a href="${u}">–– ${b}</a>`;
  const kapi = () => { if (s.kapali) throw Object.assign(new Error('zaman aşımı'), { erisim: true }); };
  const gvk27 = () => { const e = [...tarife, ...o.birikmisVergi(tarife)], n = [...ST, ...o.birikmisVergi(ST)], f = (x) => x.toLocaleString('tr-TR'); let m = mev[193];
    e.forEach((x, i) => { m = m.replaceAll('(' + f(x), '(#' + i + '#'); }); n.forEach((x, i) => { m = m.replaceAll('#' + i + '#', f(x)); }); return m; };
  const ag = {
    html: async (u) => { kapi();
      if (u === ASGARI) return s.bozuk ? '<html>yeni tasarım</html>' : s.csgb === 2026 ? t('csgb-asgari-2026.html') : '01/01/2027 - 31/12/2027 ASGARİ ÜCRETİN NETİNİN HESABI (TL / AY) ASGARİ ÜCRET 40.020,00 SGK NET ASGARİ ÜCRET 34.017,00 ';
      if (u === ISKUR) return t('iskur-odenek.html');
      if (u === k.TCMB) return t('tcmb-reeskont.html') + (s.tcmbYeni ? ' 19.12.2026 30,00 31,00 son' : '');
      const [, g, m] = u.match(/tarih=([\d-]+)(&mukerrer=1)?/), b = belge[g], key = g.replaceAll('-', '');
      if (g > s.gun) return '<html></html>';
      if (m) return a(`${RG}/eskiler/${key}-${b[0]}.pdf`, b[1]);
      return a(`${RG}/eskiler/${key}-1.pdf`, 'Yönetmelik') + (b ? a(`/fihrist?tarih=${g}&amp;mukerrer=1`, 'mükerrer') : ''); },
    pdf: async (u) => { kapi(); const no = Object.keys(mev).find((n) => MEVZUAT(n) === u); return no === '193' && s.gvk === 2027 ? gvk27() : mev[no]; },
    belge: async (u) => { kapi(); return Object.entries(belge).find(([g]) => u.includes(g.replaceAll('-', '')))[1][2]; },
  };
  return { s, oku: (f) => JSON.parse(readFileSync(join(kok, f), 'utf8')), gun: (g) => { s.gun = g; return kontrol({ kok, bugun: g, yaz: true, ag }); }, sil: () => rmSync(kok, { recursive: true }) };
}
const uyari = (r) => Object.entries(r).filter(([, x]) => x.uyarilar.length).map(([a]) => a);
test('PROVA 2027 (SAHTE rakamlar): Aralık → 1 Ocak → Temmuz; her tür kendiliğinden eklenir, eskiler aynı kalır', async () => {
  const e = ortam();
  try {
    assert.deepEqual(uyari(await e.gun('2026-12-18')), []); assert.equal(e.oku('guncel-veri.json').degisti, V.degisti);
    e.s.tcmbYeni = true; assert.equal((await e.gun('2026-12-20')).reeskont.eklenen.length, 1);
    e.s.csgb = 2027; const r = await e.gun('2026-12-27'); assert.deepEqual(uyari(r), []); assert.equal(r.asgari_ucret.eklenen[0].brut, SB); assert.equal(r.sgk_tavani.eklenen.length, 0);
    const kt = e.oku('kidem-tavani.json'), kt0 = JSON.parse(t('kidem-tavani-2026-12.json'));
    assert.equal(kt.asgari_ucret.at(-1).brut, SB); assert.deepEqual(kt.donemler, kt0.donemler); assert.deepEqual(Object.keys(kt), Object.keys(kt0)); assert.deepEqual(Object.keys(kt.asgari_ucret[1]), Object.keys(kt0.asgari_ucret[0]));
    const o1 = await e.gun('2027-01-01'); assert.deepEqual(uyari(o1), []); assert.equal(o1.sgk_tavani.eklenen[0].tavan, SB * 9); assert.equal(o1.yasal_faiz.eklenen[0].oran, 0.24); assert.equal(o1.gelir_vergisi.eklenen.length, 0);
    e.s.gvk = 2027; assert.deepEqual((await e.gun('2027-01-03')).gelir_vergisi.eklenen[0].dilimler, ST);
    const n = e.oku('guncel-veri.json').turler;
    for (const a of Object.keys(T)) (T[a].donemler || []).forEach((d, i) => assert.deepEqual(n[a].donemler[i], d, a));
    for (const g of ['2027-03-25', '2027-06-20']) assert.deepEqual(uyari(await e.gun(g)), []);
    assert.equal((await e.gun('2027-07-01')).yasal_faiz.eklenen.length, 1);
  } finally { e.sil(); }
});
test('PROVA: kimse yeni rakam yayımlamazsa hiçbir şey uydurulmaz, iş kırmızı olur', async () => {
  const e = ortam(); e.s.csgb = 2026;
  try { const r = await e.gun('2027-01-06'); assert.deepEqual(uyari(r), ['asgari_ucret', 'gelir_vergisi', 'reeskont', 'yasal_faiz']); assert.deepEqual(e.oku('guncel-veri.json'), V); } finally { e.sil(); }
});
test('PROVA: sayfa değişirse yalnız o tür durur; erişim kesilirse 7 gün beklenir, sonra uyarı; veri aynı kalır', async () => {
  const e = ortam();
  try {
    e.s.bozuk = true; assert.deepEqual(uyari(await e.gun('2026-12-08')), ['asgari_ucret']);
    e.s.bozuk = false; assert.deepEqual(uyari(await e.gun('2026-12-09')), []);
    e.s.kapali = true; const r = await e.gun('2026-12-12'); assert.deepEqual(uyari(r), []); assert.equal(r.asgari_ucret.sonuc, 'ulasilamadi');
    assert.ok(uyari(await e.gun('2026-12-17')).includes('asgari_ucret')); assert.deepEqual(e.oku('guncel-veri.json'), V);
  } finally { e.sil(); }
});
test('yayımlanan veride sahte test rakamı yok', () => {
  const v = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'guncel-veri.json'), 'utf8'); assert.ok(!/SAHTE/.test(v) && !JSON.parse(v).turler.gelir_vergisi.donemler.some((d) => JSON.stringify(d.dilimler) === JSON.stringify(ST)));
});
