// node --test araclar/tavan-kontrol.test.mjs — ÇSGB belgelerinin 2026-12-05 tarihli metinleriyle (test-veri/).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tabloOku, donemOku, tavanHesapla, karar, veriyeEkle, pdfBaglantilari, donemBitisi } from './tavan-kontrol.mjs';

const k = dirname(fileURLToPath(import.meta.url));
const oku = (f) => readFileSync(join(k, 'test-veri', f), 'utf8');
// veri de o günün kopyası: canlı dosya Ocak'ta büyüyünce eski belge örnekleriyle karşılaştırma bozulmasın (D142)
const veri = JSON.parse(oku('kidem-tavani-2026-12.json'));
const tablo = tabloOku(oku('csgb-yillar.txt'));
const temmuz = donemOku(oku('csgb-donem-2026-07.txt'));

test('formül: 2026 Ocak ve Temmuz katsayılarıyla ÇSGB tutarı kuruşu kuruşuna', () => {
  assert.equal(tavanHesapla(1.387871, 22.722793), 64948.77);
  assert.equal(tavanHesapla(1.575512, 25.794915), 73729.87);
});

test('A) yıllar tablosu: verideki 8 dönemin hepsi tabloda aynı tutarla', () => {
  for (const d of veri.donemler) {
    const t = tablo.find((x) => x.baslangic === d.baslangic);
    assert.ok(t, d.baslangic + ' tabloda yok');
    assert.equal(t.tavan, d.tavan, d.baslangic);
    assert.equal(t.bitis, d.bitis, d.baslangic);
  }
});

test('B) dönem belgesi: katsayılar, yazan sonuç ve hesap', () => {
  assert.deepEqual(temmuz, { baslangic: '2026-07-01', aylik: 1.575512, taban: 25.794915, yazan: 73729.87, hesap: 73729.87 });
});

test('bağlantılar: HTML varlığı çözülür, tam adres', () => {
  const l = pdfBaglantilari(oku('csgb-sayfa-linkler.txt'));
  assert.equal(l.length, 2);
  assert.ok(l[0].startsWith('https://www.csgb.gov.tr/Media/') && l[0].includes('dönem.pdf'));
});

test('bugünkü kaynaklarla karar: aynı (değişiklik yok, uyarı yok)', () => {
  assert.deepEqual(karar(veri, tablo, [temmuz], '2026-12-05'), { karar: 'ayni', yeni: [], uyarilar: [] });
});

// Ocak 2027 benzetimi: tabloya yeni satır + yeni dönem belgesi
const ocak27 = { aylik: 1.7, taban: 28.0 };
const tutar27 = tavanHesapla(ocak27.aylik, ocak27.taban);
const tablo27 = [...tablo, { baslangic: '2027-01-01', bitis: '2027-06-30', tavan: tutar27 }];
const belge27 = { baslangic: '2027-01-01', ...ocak27, yazan: tutar27, hesap: tutar27 };

test('iki kaynak aynı → guncelle; veriye eklenir, sıralı, son_kontrol güncellenir', () => {
  const s = karar(veri, tablo27, [temmuz, belge27], '2027-01-08');
  assert.equal(s.karar, 'guncelle');
  assert.equal(s.yeni.length, 1);
  const v = veriyeEkle(veri, s.yeni, '2027-01-08');
  assert.equal(v.donemler.length, veri.donemler.length + 1);
  assert.deepEqual(v.donemler.at(-1).baslangic, '2027-01-01');
  assert.equal(v.donemler.at(-1).tavan, tutar27);
  assert.equal(v.son_kontrol, '2027-01-08');
  assert.equal(veri.donemler.length, 8, 'özgün veri değişmedi');
});

test('kaynaklar uyuşmazsa → uyarı, yazılmaz', () => {
  const s = karar(veri, tablo27, [temmuz, { ...belge27, hesap: tutar27 + 1 }], '2027-01-08');
  assert.equal(s.karar, 'uyari'); assert.equal(s.yeni.length, 0);
  const s2 = karar(veri, tablo27, [temmuz, { ...belge27, yazan: tutar27 - 0.03 }], '2027-01-08');
  assert.equal(s2.karar, 'uyari');
});

test('ikinci kaynak (dönem belgesi) yoksa → uyarı, yazılmaz', () => {
  const s = karar(veri, tablo27, [temmuz], '2027-01-08');
  assert.equal(s.karar, 'uyari'); assert.match(s.uyarilar[0], /ikinci kaynak yok/);
});

test('geçmiş tutar tabloda değişmişse kendiliğinden değiştirilmez → uyarı', () => {
  const t = tablo.map((x) => (x.baslangic === '2025-07-01' ? { ...x, tavan: 1 } : x));
  const s = karar(veri, t, [temmuz], '2026-12-05');
  assert.equal(s.karar, 'uyari'); assert.match(s.uyarilar[0], /2025-07-01/);
});

test('gecikme: 20 Ocak sonrası yeni dönem hâlâ yoksa uyarı; 20 Ocak ve öncesi sessiz', () => {
  assert.equal(karar(veri, tablo, [temmuz], '2027-01-20').karar, 'ayni');
  assert.equal(karar(veri, tablo, [temmuz], '2027-01-21').karar, 'uyari');
  assert.equal(karar(veri, tablo, [temmuz], '2027-02-03').karar, 'uyari');
});

test('tablo okunamazsa uyarı', () => {
  assert.equal(karar(veri, [], [temmuz], '2026-12-05').karar, 'uyari');
});

test('dönem bitişi', () => {
  assert.equal(donemBitisi('2027-01-01'), '2027-06-30');
  assert.equal(donemBitisi('2027-07-01'), '2027-12-31');
});
