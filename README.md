# tepeli-veri

Kıdem tazminatı tavanı verisi (Türkiye, 1475 sayılı İş Kanunu m.14). [tepeliavukatlik.com](https://tepeliavukatlik.com) kıdem tazminatı hesaplayıcısı bu dosyayı okur:

https://santepeli.github.io/tepeli-veri/kidem-tavani.json

**Nasıl güncellenir:** GitHub Actions Ocak ve Temmuz boyunca her gün T.C. Çalışma ve Sosyal Güvenlik Bakanlığı'nın [kıdem tazminatı tavan sayfasındaki](https://www.csgb.gov.tr/%C4%B1statistikler/calisma-hayati-%C4%B1statistikleri/kidem-tazminati-tavan-miktari/) iki belgeyi okur:

1. Yıllar tablosu (dönem → tutar).
2. Dönem belgesindeki aylık katsayı ve taban aylık katsayısı; tutar bunlarla yeniden hesaplanır: `aylık katsayı × 30.425 + taban aylık katsayısı × 1.000`.

Üçü (tablo, belgede yazan, hesap) aynıysa yeni dönem eklenir. Uyuşmazsa hiçbir şey yazılmaz, iş hata verir. Geçmiş dönem tutarları kendiliğinden değiştirilmez.

Tutarlar brüttür, bilgi amaçlıdır. Resmi kaynak: T.C. Çalışma ve Sosyal Güvenlik Bakanlığı.

## Değişen diğer yasal rakamlar

- https://santepeli.github.io/tepeli-veri/guncel-veri.json: asgari ücret, SGK tavanı, gelir vergisi ücret tarifesi, TCMB reeskont/avans, kanuni faiz, avukatlık tarifesi (sözlü danışma), kesinti oranları. Her dönemde başlangıç günü ve kaynak adresi vardır.
- https://santepeli.github.io/tepeli-veri/durum.json: son kontrol günü ve her türün son başarılı kontrolü.

| Tür | Yöntem |
|---|---|
| Asgari ücret | ÇSGB sayfası = Resmî Gazete kararı |
| SGK tavanı | doğrulanmış asgari ücret × 5510 m.82'deki kat (dönem başlayınca) |
| Gelir vergisi | GVK m.103 (mevzuat.gov.tr) = yılbaşı Gelir Vergisi Genel Tebliği |
| Reeskont, kanuni faiz | TCMB tablosu = Resmî Gazete tebliği; 3095 m.1 hesabı |
| Avukatlık tarifesi, oranlar | elle girilir; yeni tarife çıkınca ya da kanun metni değişince iş hata verir |

**İş kırmızı olduysa:** hata satırı hangi türün neden yazılmadığını söyler. Resmî belgeyi açıp değeri `guncel-veri.json` içinde o türün `donemler` listesine elle ekleyin (asgari ücretse `kidem-tavani.json`'daki `asgari_ucret` listesine de); sonraki çalışma kaynakla yeniden karşılaştırır.
