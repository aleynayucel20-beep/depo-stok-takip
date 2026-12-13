# Test sonuçları

Testler yerel PostgreSQL 16 üzerinde, Supabase ile aynı SQL dosyalarıyla çalıştırıldı. Arayüz testi gerçek Google Chrome ile telefon ekranı boyutunda (390×844) yapıldı.

## Veritabanı iş kuralları — 50/50 geçti
`python3 -I tests/test_veritabani.py`

| # | Sonuç | Test |
|---|---|---|
| 1 | ✅ | T1 Stok girişi: 120 + 30 = 150, hareket kaydı oluşur |
| 2 | ✅ | T2 Yetersiz stok engellenir (2.3-1) |
| 3 | ✅ | T2b Mesaj: "Depo 1'de 150 adet var, 200 adet çıkış yapılamaz." |
| 4 | ✅ | T3 Çift gönderim tek kayıt oluşturur (2.3-2, 2.3-4) |
| 5 | ✅ | T4 Geçersiz miktar (0, negatif, ondalık adet, boş) engellenir (2.3-7) |
| 6 | ✅ | T5 Yetkisi olmayan depoda işlem engellenir |
| 7 | ✅ | T5b Personel ürün kartı açamaz |
| 8 | ✅ | T5c Sorumlu stok hareketi yapamaz (rol ayrımı) |
| 9 | ✅ | T5d Tabloya doğrudan yazma reddedilir (RLS / yetki) |
| 10 | ✅ | T5e Giriş yapmamış kullanıcı fonksiyon çağıramaz |
| 11 | ✅ | T5f Personel yalnızca yetkili depolarının stoğunu görür (RLS) |
| 12 | ✅ | T5g İç yardımcı fonksiyonlar istemciye kapalı |
| 13 | ✅ | T6 Mükerrer ürün kodu engellenir, harf/boşluk farkı aynı sayılır (2.3-9) |
| 14 | ✅ | T6b Sorumlu yeni ürün kartı açar (kod büyük harfe çevrilir) |
| 15 | ✅ | T7 Transfer: kaynak düşer, miktar 'yolda', hedef henüz artmaz |
| 16 | ✅ | T7b Hedef depo personeli teslim alınca hedef artar |
| 17 | ✅ | T7c Aynı transfer ikinci kez teslim alınamaz |
| 18 | ✅ | T8 Gönderen, yetkisi olmayan hedef depo adına teslim alamaz |
| 19 | ✅ | T8b Ret gerekçesiz yapılamaz |
| 20 | ✅ | T8c Ret: miktar kaynağa iade edilir, gerekçe kaydedilir (2.3-6) |
| 21 | ✅ | T8d Kaynak ve hedef aynı depo olamaz |
| 22 | ✅ | T9 Eşzamanlı çıkış: ilk işlem kaydedilir, ikincisi kilidi bekleyip reddedilir (2.3-5) |
| 23 | ✅ | T9b Mesaj: "Stok siz işlem yaparken değişti, güncel stok: 0 adet ..." |
| 24 | ✅ | T9c Stok hiçbir koşulda negatife düşmez |
| 25 | ✅ | T10 Çıkış sonrası kritik seviye: kayıt yapılır, uyarı döner, sorumlu listesinde işaretlenir (2.3-13) |
| 26 | ✅ | T10b Stok kritik seviyenin üzerine çıkınca işaret kendiliğinden kalkar |
| 27 | ✅ | T11 Sayım açıklamasız girilemez |
| 28 | ✅ | T11b Sayım farkı onaya gider, stok değişmez (2.3-8) |
| 29 | ✅ | T11c Aynı ürün–depo için ikinci bekleyen sayım açılamaz |
| 30 | ✅ | T12 Onay bekleyen sayım varken yeni hareketler bekletilir, stok değişmez (2.3-10) |
| 31 | ✅ | T12b Personel sayımı onaylayamaz |
| 32 | ✅ | T12c Sorumlu onaylar: düzeltme kaydı oluşur, stok 55 olur; bekletilenler güncel stoğa göre işlenir (58 → reddedildi, 10 → tamamlandı, kalan 45) |
| 33 | ✅ | T13 Fark yoksa sayım saklanır, onaya gitmez |
| 34 | ✅ | T13b Sorumlu reddederse stok aynı kalır |
| 35 | ✅ | T14 Pasif hesap girişi engellenir, işlem yapamaz (2.3-11) |
| 36 | ✅ | T15 Hareket kaydı silinemez (veritabanı sahibi bile) |
| 37 | ✅ | T15b Kaydedilmiş hareketin miktarı değiştirilemez |
| 38 | ✅ | T16 Toplam stok korunur: depolardaki stok + yoldaki = hareketlerin toplamı |
| 39 | ✅ | T17 Ürün adıyla arama Türkçe harfe duyarsız ('civata' → cıvata) |
| 40 | ✅ | T17b Arama sonucu yalnızca yetkili depoları gösterir |
| 41 | ✅ | T18 ana_ozet() [PRS-001] çalışır |
| 42 | ✅ | T18 ana_ozet() [SRM-001] çalışır |
| 43 | ✅ | T18 hareket_gecmisi('',50) [PRS-001] çalışır |
| 44 | ✅ | T18 hareket_gecmisi('',50) [SRM-001] çalışır |
| 45 | ✅ | T18 sayim_listesi() [PRS-001] çalışır |
| 46 | ✅ | T18 sayim_listesi() [SRM-001] çalışır |
| 47 | ✅ | T18 bekleyen_transferler() [PRS-001] çalışır |
| 48 | ✅ | T18 bekleyen_transferler() [SRM-001] çalışır |
| 49 | ✅ | T18 oturum() [PRS-001] çalışır |
| 50 | ✅ | T18 oturum() [SRM-001] çalışır |

## Arayüz (uçtan uca, telefon boyutu) — 29/29 geçti
`python3 -I tests/yerel_sunucu.py 8080 depo_ui` ardından `python3 -I tests/test_arayuz.py`

| # | Sonuç | Test |
|---|---|---|
| 1 | ✅ | Giriş ekranı açılır, QR düğmesi var |
| 2 | ✅ | Yanlış kart: 'Kart tanınmadı' |
| 3 | ✅ | Pasif hesap: 'Hesabınız aktif değil' |
| 4 | ✅ | Personel ana ekranı: 8 kutucuk |
| 5 | ✅ | Personel ürün kartları ekranını açamaz |
| 6 | ✅ | Geçersiz miktar alan altında uyarı (2.3-7) |
| 7 | ✅ | Adet üründe ondalık engellenir |
| 8 | ✅ | Özet cümlesi |
| 9 | ✅ | Yetersiz stok uyarısı, form korunur |
| 10 | ✅ | Kaydedildi, kalan 45 adet ve kritik uyarısı |
| 11 | ✅ | İptal: ana ekrana döner, bildirim gösterilir |
| 12 | ✅ | Bağlantı sonrası yeniden deneme mükerrer kayıt oluşturmaz (250 adet) |
| 13 | ✅ | Transfer özeti |
| 14 | ✅ | Transfer yolda, kaynakta 35 kaldı |
| 15 | ✅ | Sayımda açıklama zorunlu |
| 16 | ✅ | Onay bekleyen sayım varken çıkış bekletilir |
| 17 | ✅ | Geçmişte 'Bekliyor' ve 'Yolda' durumları görünür |
| 18 | ✅ | Ayşe'nin ana ekranında 1 gelen transfer |
| 19 | ✅ | Gerekçesiz ret engellenir |
| 20 | ✅ | Ret sonrası iade bildirimi |
| 21 | ✅ | Sorumlu ana ekranı: 6 kutucuk ve bekletilen işlem uyarısı |
| 22 | ✅ | Kritik listesinde VID-M8 Depo 1 (45 ≤ 50) |
| 23 | ✅ | Onay: düzeltme + bekletilen işlem yeniden kontrol edildi (58 > 55 → reddedildi) |
| 24 | ✅ | Mükerrer ürün kodu engellenir |
| 25 | ✅ | Yeni ürün kartı listede |
| 26 | ✅ | Sorumlu stok giriş ekranını açamaz (rol ayrımı) |
| 27 | ✅ | Geçmişte sayım düzeltmesi ve ret gerekçesi görünür |
| 28 | ✅ | Veri kalıcılığı: başka cihazda VID-M10 Depo 1 = 55 |
| 29 | ✅ | Sayfada JavaScript hatası yok |

## Şablon 7. bölüm test tablosu ile eşleşme
| Şablondaki test | Karşılayan testler |
|---|---|
| Stok girişi | VT T1 · Arayüz "Bağlantı sonrası yeniden deneme…" (giriş) |
| Yetersiz stok | VT T2, T2b · Arayüz "Yetersiz stok uyarısı, form korunur" |
| Transfer A→B | VT T7–T8d · Arayüz "Transfer özeti", "Transfer yolda", "Ret sonrası iade" |
| Yetkisiz erişim | VT T5–T5g · Arayüz "Personel ürün kartları ekranını açamaz", "Sorumlu stok giriş ekranını açamaz" |
| Veri kalıcılığı | Arayüz "Veri kalıcılığı: başka cihazda…" · VT T16 (toplam stok korunumu) |
