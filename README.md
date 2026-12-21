# Mobil Depo ve Stok Takip Sistemi

CENG 409 Sistem Analizi ve Tasarımı dönem projesi. Üretim işletmesi depolarında mal kabul, üretime malzeme çıkışı, depolar arası transfer, sayım ve stok sorgulamanın telefondan yapıldığı web uygulaması. Telefonda ana ekrana eklenince uygulama gibi açılır (PWA).

| | |
|---|---|
| **Canlı adres** | `https://depo-stok-takip-two.vercel.app` *(Vercel'e yükledikten sonra yazın)* |
| **Geliştirme yolu** | A — AI destekli web uygulaması (Supabase + GitHub + Vercel) |
| **Arayüz** | HTML, CSS, JavaScript (çerçeve ve derleme adımı yok) |
| **Veritabanı** | Supabase (PostgreSQL) — iş kuralları veritabanı fonksiyonlarında, Row Level Security açık |
| **Kimlik doğrulama** | Supabase Auth; kimlik kartındaki QR kod ile giriş |
| **QR okuyucu** | html5-qrcode 2.3.8 (CDN) |

## Test hesapları

Hoca veya değerlendirici, bilgisayar ekranında aşağıdaki QR kodu telefonla okutarak giriş yapabilir. Kamera kullanılamazsa giriş ekranındaki **"Kart kodunu elle girin"** alanına kodu yazmak yeterlidir. Tüm kartlar: [`docs/test_kartlari.pdf`](docs/test_kartlari.pdf)

| Kart | Kişi | Rol | Depolar | Elle giriş kodu |
|---|---|---|---|---|
| ![](docs/kartlar/kart-1.png) | Ahmet Yılmaz | Depo personeli | Depo 1, Depo 2 | `PRS-001.76KQH4XBLXSqkejN` |
| ![](docs/kartlar/kart-2.png) | Ayşe Demir | Depo personeli | Depo 2, Depo 3 | `PRS-002.TCvAr7rq4xOCdO5o` |
| ![](docs/kartlar/kart-3.png) | Mehmet Kaya | Depo sorumlusu | Tüm depolar | `SRM-001.Ty7rV2BrWOO55Qdc` |
| ![](docs/kartlar/kart-4.png) | Ali Pasif | Pasif hesap | — | `PRS-099.PKjiGq6yDRNnT9bQ` |

> Hepsi sentetik test hesabıdır, gerçek kişi verisi yoktur. Ders değerlendirmesi bittikten sonra bu şifreleri değiştirin.

### 5 dakikalık demo senaryosu
1. **Ahmet** ile girin → *Stok çıkışı* → `cıvata` → M8 cıvata, Depo 1, **200** → Devam → Onayla → *"Depo 1'de 120 adet var, 200 adet çıkış yapılamaz."* (stok değişmez)
2. Miktarı **75** yapın → kaydedilir, kalan 45 ve **kritik stok** uyarısı.
3. *Transfer* → 2 mm DKP sac, Depo 1 → **Depo 3**, 10 → miktar **yolda**.
4. *Sayım* → M10 cıvata, Depo 1, **55**, açıklama → fark −5, **sorumlu onayına gider, stok değişmez**. Ardından M10 için çıkış deneyin → **işlem bekletilir**.
5. **Ayşe** ile girin → *Gelen transferler* → gerekçe yazıp **reddet** → miktar Depo 1'e iade edilir.
6. **Mehmet (sorumlu)** ile girin → *Onay bekleyen sayımlar* → onayla → düzeltme kaydı oluşur, bekletilen işlem güncel stoğa göre yeniden kontrol edilir. *Kritik stoklar*, *Hareket geçmişi*, *Ürün kartları* (aynı kodla ikinci ürün açılamaz).
7. **Ali Pasif** ile girmeyi deneyin → *"Hesabınız aktif değil."*

## Kurulum (yaklaşık 20 dakika)

### 1. Supabase
1. [supabase.com](https://supabase.com) → **New project** (bölge: Frankfurt/Avrupa).
2. Sol menü **SQL Editor** → **New query** → aşağıdaki dosyaların içeriğini **sırayla** yapıştırıp **Run**:
   1. `supabase/01_sema.sql` — tablolar (rapor 3.4 ile birebir)
   2. `supabase/02_fonksiyonlar.sql` — iş kuralları
   3. `supabase/03_guvenlik.sql` — Row Level Security ve yetkiler
   4. `supabase/04_ornek_veri.sql` — 3 depo, 10 ürün, açılış stoğu, 4 test hesabı
3. **Authentication → Sign In / Providers**: *Email* açık kalsın. **Allow new users to sign up** seçeneğini **kapatın** (hesapları yalnızca bilgi işlem açar).
4. 4. dosyadaki son blok (Auth hesapları) hata verirse hesapları elle açın: **Authentication → Users → Add user → Create new user**, *Auto Confirm User* işaretli. E-posta `prs-001@depo.local`, şifre `76KQH4XBLXSqkejN` vb. (yukarıdaki tablodaki kodun noktadan sonrası şifredir, öncesi küçük harfle e-postadır).
5. **Project Settings → API** sayfasından **Project URL** ve **publishable** (eski adıyla *anon public*) anahtarı kopyalayın.

### 2. Uygulama ayarı
`js/config.js` dosyasına kopyaladıklarınızı yazın:
```js
window.DEPO_AYAR = {
  SUPABASE_URL: "https://xxxxxxxx.supabase.co",
  SUPABASE_ANAHTAR: "sb_publishable_... veya eyJhbGciOi..."
};
```
> **Kırmızı çizgi (kılavuz §8):** Buraya yalnızca *publishable/anon* anahtar yazılır. **service_role / secret** anahtar asla bu dosyaya, GitHub'a veya bir AI sohbetine konmaz. Publishable anahtar herkese açık olabilir; verinin güvenliğini Row Level Security ve veritabanı fonksiyonları sağlar.

### 3. GitHub
Yeni bir depo açın, bu klasörün içeriğini yükleyin ve hocayı ortak çalışan (collaborator) olarak ekleyin. Kılavuz en az 5 anlamlı commit istiyor; aşağıdaki sırayla commit atmanız önerilir.

### 4. Vercel
[vercel.com](https://vercel.com) → **Add New → Project** → GitHub deposunu seçin → *Framework Preset: Other*, *Build Command* boş, *Output Directory* boş → **Deploy**. Çıkan adresi bu README'nin başına yazın. Her `git push` sonrası Vercel otomatik yeniden yayınlar.

### 5. Telefonda deneyin
Adresi telefonda açın, kamera izni verin, test kartını okutun. **Ana ekrana ekle** (iPhone: Safari → Paylaş → Ana Ekrana Ekle · Android: Chrome menüsü → Ana ekrana ekle) ile uygulama simgesiyle açılır.

## Yeni kullanıcı açmak (bilgi işlem)
1. Supabase **Authentication → Users → Add user**: e-posta `<kart kodu küçük harf>@depo.local`, şifre rastgele 16 karakter, *Auto Confirm* işaretli.
2. SQL Editor:
   ```sql
   insert into kullanici (ad_soyad, kullanici_adi, qr_kod, rol) values ('Ad Soyad', 'ad.soyad', 'PRS-003', 'personel');
   insert into kullanici_depo_yetki (kullanici_id, depo_id)
   select kullanici_id, 1 from kullanici where qr_kod = 'PRS-003';
   ```
3. Kartı basın: `python3 tools/kart_uret.py kart.pdf "PRS-003|<şifre>|Ad Soyad|Depo personeli"` (QR içeriği `PRS-003.<şifre>`).
4. İşten ayrılan personel: `update kullanici set aktif_mi = false where qr_kod = 'PRS-003';` — geçmiş hareketleri silinmez.

## Rapor ile eşleşme

| Rapor | Uygulamadaki karşılığı |
|---|---|
| 3.4 Veri modeli | `01_sema.sql` — 7 tablo, aynı alan adları, PK/FK/UK; `miktar >= 0`, `islem_no` benzersiz |
| 3.3 Seviye 0 — 1.0 Kimlik doğrulama | QR → Supabase Auth → `oturum()` |
| 2.0 Ürün kartı yönetimi | `urun_kaydet()` (yalnızca sorumlu) |
| 3.0 Stok sorgulama | `urun_ara()` (yalnızca yetkili depolar) |
| 4.0 Stok girişi ve çıkışı | `stok_islemi()` |
| 5.0 Transfer (Seviye 1: 5.1–5.4) | `transfer_gonder()` (5.1, 5.2) · `transfer_teslim()` (5.3, 5.4) |
| 6.0 Sayım ve onaylı düzeltme | `sayim_gir()` · `sayim_karar()` |
| 7.0 İzleme | `ana_ozet()`, `kritik_stoklar()`, `bekleyen_transferler()`, `hareket_gecmisi()`, `sayim_listesi()` |
| 3.2 Süreç akışı sırası | işlem numarası → onay bekleyen sayım → kontroller (yetki, miktar, kayıt anındaki stok) → tek adımda kayıt |

| 2.3 satırı | Nerede ele alınıyor |
|---|---|
| 1 Mevcut stoktan fazla çıkış | `stok_islemi()` kayıt anında kontrol + `CHECK (miktar >= 0)` |
| 2 Aynı işlem iki kez | Kaydet düğmesi pasifleşir + `islem_no` benzersiz → "Bu işlem zaten kaydedildi" |
| 3 Yanlış ürün/depo/birim | Kaydetmeden önce özet ekranı (Onayla / Düzenle / İptal) |
| 4 İnternet kesilir | "Bağlantı kesildi" ekranı, form korunur; bağlantı gelince aynı işlem numarasıyla yeniden sorgu |
| 5 İki personel aynı anda | Stok satırı kilidi (`FOR UPDATE`) → ikinciye "Stok siz işlem yaparken değişti, güncel stok: …" |
| 6 Transfer teslim alınmaz | "yolda" durumu; hedef depo personeli teslim alır veya gerekçeyle reddeder → kaynağa iade |
| 7 Geçersiz miktar | Alan altında uyarı + sunucuda aynı kontrol (0, negatif, boş, adet üründe ondalık) |
| 8 Hatalı kayıt sonradan fark edilir | Hareket silinemez (tetikleyici); sayım + açıklama → sorumlu onayı → düzeltme kaydı |
| 9 Mükerrer ürün kartı | Büyük/küçük harf ve boşluk duyarsız benzersiz indeks |
| 10 Onay bekleyen sayım varken hareket | Hareket `bekliyor` olarak kaydedilir, stok değişmez; karar sonrası güncel stoğa göre yeniden kontrol |
| 11 Pasif hesap | `aktif_mi = false` → "Hesabınız aktif değil", hiçbir fonksiyon çalışmaz |
| 12 İptal | Kayıt oluşmaz, stok değişmez, ana ekrana dönülür |
| 13 Kritik seviye | Sonuç ekranında uyarı + sorumlunun kritik stok listesi; stok yükselince kendiliğinden düşer |
| 14 Yeni ürün tanımlı değil | "Ürün bulunamadı, depo sorumlusuna bildirin"; kartı yalnızca sorumlu açar |

## Testler
`tests/` klasöründeki testler yerel PostgreSQL üzerinde çalışır (Supabase'e dokunmaz). Sonuçlar: [`docs/TEST_SONUCLARI.md`](docs/TEST_SONUCLARI.md)
- `test_veritabani.py` — 50 iş kuralı testi (2.3'ün tüm satırları, eşzamanlı çıkış, toplam stok korunumu, RLS)
- `test_arayuz.py` — telefon boyutunda gerçek Chrome ile 29 uçtan uca kontrol
- `yerel_sunucu.py` — testler için Supabase taklidi (yalnızca geliştirme)

## Önerilen commit sırası (kılavuz §7.4)
1. `İskelet: giriş ekranı, ana ekran ve yönlendirme`
2. `Veri: Supabase şeması ve örnek veri (rapor 3.4)`
3. `İşlem: stok girişi/çıkışı uçtan uca`
4. `Rol: QR giriş, personel/sorumlu ayrımı, RLS`
5. `İstisna: transfer, sayım onayı, bekletme ve kötü durumlar`
6. `Doğrulama: testler, test kartları, README`

## Klasör yapısı
```
index.html, manifest.webmanifest, sw.js   uygulama kabuğu (PWA)
css/style.css                             mobil tasarım
js/config.js                              Supabase adresi + publishable anahtar
js/api.js                                 Supabase Auth ve RPC istemcisi
js/app.js                                 ekranlar
supabase/01..04_*.sql                     veritabanı
tools/kart_uret.py                        QR kimlik kartı üretici
tests/                                    yerel testler
docs/                                     test kartları ve test sonuçları
```

## Bilinen sınırlar
- Çevrimdışıyken işlem **kaydedilmez** (bilinçli tercih: stok kontrolü kayıt anında sunucuda yapılmalı). Uygulama "Bağlantı kesildi" der ve bağlantı gelince aynı işlem numarasıyla yeniden dener.
- Kamera için HTTPS gerekir (Vercel adresi HTTPS'tir). iPhone'da Safari kullanın.
- Kullanıcı ve yetki yönetim ekranı kapsam dışıdır (rapor 1.3); bilgi işlem Supabase panelinden yapar.
