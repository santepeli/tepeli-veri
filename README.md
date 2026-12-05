# tepeli-veri

Kıdem tazminatı tavanı verisi (Türkiye, 1475 sayılı İş Kanunu m.14). [tepeliavukatlik.com](https://tepeliavukatlik.com) kıdem tazminatı hesaplayıcısı bu dosyayı okur:

https://santepeli.github.io/tepeli-veri/kidem-tavani.json

**Nasıl güncellenir:** GitHub Actions Ocak ve Temmuz boyunca her gün T.C. Çalışma ve Sosyal Güvenlik Bakanlığı'nın [kıdem tazminatı tavan sayfasındaki](https://www.csgb.gov.tr/%C4%B1statistikler/calisma-hayati-%C4%B1statistikleri/kidem-tazminati-tavan-miktari/) iki belgeyi okur:

1. Yıllar tablosu (dönem → tutar).
2. Dönem belgesindeki aylık katsayı ve taban aylık katsayısı; tutar bunlarla yeniden hesaplanır: `aylık katsayı × 30.425 + taban aylık katsayısı × 1.000`.

Üçü (tablo, belgede yazan, hesap) aynıysa yeni dönem eklenir. Uyuşmazsa hiçbir şey yazılmaz, iş hata verir. Geçmiş dönem tutarları kendiliğinden değiştirilmez.

Tutarlar brüttür, bilgi amaçlıdır. Resmi kaynak: T.C. Çalışma ve Sosyal Güvenlik Bakanlığı.
