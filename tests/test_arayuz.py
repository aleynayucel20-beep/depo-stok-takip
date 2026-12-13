"""Arayüz uçtan uca testi: telefon boyutunda gerçek Chrome ile.
Önce: python3 -I tests/yerel_sunucu.py 8080 depo_ui   (temiz örnek veriyle)
Çalıştırma: python3 -I tests/test_arayuz.py [cikti_klasoru]
"""
import sys, time
from pathlib import Path
from playwright.sync_api import sync_playwright

URL = "http://localhost:8080/"
CIKTI = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/ekranlar")
CIKTI.mkdir(parents=True, exist_ok=True)
KART = {
    "PRS-001": "PRS-001.76KQH4XBLXSqkejN",
    "PRS-002": "PRS-002.TCvAr7rq4xOCdO5o",
    "SRM-001": "SRM-001.Ty7rV2BrWOO55Qdc",
    "PRS-099": "PRS-099.PKjiGq6yDRNnT9bQ",
}
sonuc = []
konsol_hatalari = []


def kontrol(ad, kosul, detay=""):
    sonuc.append((ad, bool(kosul)))
    print(("GEÇTİ  " if kosul else "KALDI  ") + ad + ("" if kosul else f"  → {detay}"))


def foto(s, ad):
    s.wait_for_timeout(250)
    s.screenshot(path=str(CIKTI / f"{ad}.png"), full_page=True)


def giris(s, kart):
    s.goto(URL + "#/")
    s.wait_for_selector("#kart-kodu")
    s.fill("#kart-kodu", KART[kart])
    s.click("#elle-giris")


def cikis(s):
    s.goto(URL + "#/")
    s.click("#cikis-dugme")
    s.wait_for_selector("#kart-kodu")


def urun_sec(s, ara, kod):
    s.fill("#urun-ara", ara)
    s.wait_for_selector(f".urun-satir:has-text('{kod}')")
    s.click(f".urun-satir:has-text('{kod}')")
    s.wait_for_selector(".secili-urun")


def main():
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
        ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="tr-TR")
        s = ctx.new_page()
        global SAYFA
        SAYFA = s
        # Yalnızca JavaScript hataları sayılır; testin bilerek yaptığı hatalı giriş (400) ve
        # kopardığı bağlantı (ERR_FAILED) ağ kaydıdır, hata değildir.
        s.on("pageerror", lambda e: konsol_hatalari.append(str(e)))

        # 01 Giriş ekranı
        s.goto(URL)
        s.wait_for_selector("#kart-kodu")
        foto(s, "01_giris")
        kontrol("Giriş ekranı açılır, QR düğmesi var", s.is_visible("#kamera-ac"))

        # Yanlış kart
        s.fill("#kart-kodu", "PRS-001.yanlis")
        s.click("#elle-giris")
        s.wait_for_selector("#giris-hata .uyari")
        kontrol("Yanlış kart: 'Kart tanınmadı'", "Kart tanınmadı" in s.inner_text("#giris-hata"))

        # Pasif hesap (2.3-11)
        s.fill("#kart-kodu", KART["PRS-099"])
        s.click("#elle-giris")
        s.wait_for_function("document.querySelector('#giris-hata') && document.querySelector('#giris-hata').innerText.includes('aktif değil')")
        foto(s, "02_pasif_hesap")
        kontrol("Pasif hesap: 'Hesabınız aktif değil'", "Hesabınız aktif değil" in s.inner_text("#giris-hata"))

        # Personel girişi
        s.fill("#kart-kodu", KART["PRS-001"])
        s.click("#elle-giris")
        s.wait_for_selector(".kutucuk")
        s.wait_for_selector("#kutucuklar a")
        foto(s, "03_personel_ana")
        kontrol("Personel ana ekranı: 8 kutucuk", s.locator(".kutucuk").count() == 8, s.locator(".kutucuk").count())

        # Yetkisiz erişim: personel sorumlu ekranına gider
        s.goto(URL + "#/urunler")
        s.wait_for_selector("text=Bu ekran için yetkiniz yok")
        foto(s, "04_yetkisiz")
        kontrol("Personel ürün kartları ekranını açamaz", True)

        # Stok çıkışı: yetersiz stok (2.3-1)
        s.goto(URL + "#/islem/cikis")
        urun_sec(s, "civata", "VID-M8")
        foto(s, "05_cikis_urun_secildi")
        s.fill("#miktar", "0")
        s.click("#devam")
        kontrol("Geçersiz miktar alan altında uyarı (2.3-7)", "0'dan büyük" in s.inner_text(".alan.hatali"))
        s.fill("#miktar", "2,5")
        s.click("#devam")
        kontrol("Adet üründe ondalık engellenir", "Tam sayı" in s.inner_text(".alan.hatali"))
        foto(s, "06_gecersiz_miktar")
        s.fill("#miktar", "200")
        s.fill("#aciklama", "Üretim hattı 2")
        s.click("#devam")
        s.wait_for_selector(".ozet-cumle")
        foto(s, "07_ozet")
        kontrol("Özet cümlesi", s.inner_text(".ozet-cumle") == "M8 cıvata – Depo 1'den 200 adet çıkış", s.inner_text(".ozet-cumle"))
        s.click("#onayla")
        s.wait_for_selector(".uyari.kirmizi")
        foto(s, "08_yetersiz_stok")
        kontrol("Yetersiz stok uyarısı, form korunur",
                "Depo 1'de 120 adet var, 200 adet çıkış yapılamaz." in s.inner_text(".uyari.kirmizi") and s.input_value("#aciklama") == "Üretim hattı 2")

        # Normal çıkış (2.2) → kritik seviye (2.3-13)
        s.fill("#miktar", "75")
        s.click("#devam")
        s.wait_for_selector("#onayla")
        s.click("#onayla")
        s.wait_for_selector(".sonuc.basari")
        foto(s, "09_kaydedildi_kritik")
        kontrol("Kaydedildi, kalan 45 adet ve kritik uyarısı",
                "45 adet" in s.inner_text(".kalan") and "kritik" in s.inner_text("main").lower())

        # İptal (2.3-12)
        s.click("#yeni")
        urun_sec(s, "VID-M10", "VID-M10")
        s.fill("#miktar", "5")
        s.click("#devam")
        s.click("#iptal")
        s.wait_for_selector(".kutucuk")
        kontrol("İptal: ana ekrana döner, bildirim gösterilir", "iptal edildi" in s.inner_text("#bildirim"))

        # Bağlantı kesildi (2.3-4): sunucu kaydeder ama yanıt telefona ulaşmaz
        s.goto(URL + "#/islem/giris")
        urun_sec(s, "SOM-M8", "SOM-M8")
        s.fill("#miktar", "50")
        s.click("#devam")
        s.wait_for_selector("#onayla")

        def kopar(route):
            route.fetch()      # istek sunucuya ulaşır ve kaydedilir
            route.abort()      # ama yanıt telefona gelmez
        s.route("**/rest/v1/rpc/stok_islemi", kopar)
        s.click("#onayla")
        s.wait_for_selector("text=Bağlantı kesildi")
        foto(s, "10_baglanti_kesildi")
        s.unroute("**/rest/v1/rpc/stok_islemi")
        s.click("#yeniden")
        s.wait_for_selector("text=Bu işlem zaten kaydedildi")
        foto(s, "11_zaten_kaydedildi")
        kontrol("Bağlantı sonrası yeniden deneme mükerrer kayıt oluşturmaz (250 adet)",
                "250 adet" in s.inner_text(".kalan"), s.inner_text(".kalan"))

        # Transfer Depo 1 → Depo 3 (Ahmet'in Depo 3 yetkisi yok, Ayşe'nin var)
        s.goto(URL + "#/transfer")
        urun_sec(s, "SAC", "SAC-DKP2")
        s.select_option("#hedef", label="Depo 3")
        s.fill("#miktar", "10")
        s.fill("#aciklama", "Kaynak hattı")
        s.click("#devam")
        s.wait_for_selector(".ozet-cumle")
        kontrol("Transfer özeti", s.inner_text(".ozet-cumle") == "2 mm DKP sac levha – Depo 1'den Depo 3'e 10 adet transfer", s.inner_text(".ozet-cumle"))
        foto(s, "12_transfer_ozet")
        s.click("#onayla")
        s.wait_for_selector("text=Transfer gönderildi")
        foto(s, "13_transfer_yolda")
        kontrol("Transfer yolda, kaynakta 35 kaldı", "35 adet" in s.inner_text(".kalan"))

        # Sayım + bekletme (2.3-8, 2.3-10)
        s.goto(URL + "#/sayim")
        urun_sec(s, "VID-M10", "VID-M10")
        s.fill("#miktar", "55")
        s.click("#devam")
        kontrol("Sayımda açıklama zorunlu", "açıklama" in s.inner_text(".alan.hatali").lower())
        s.fill("#aciklama", "Kolide 5 eksik çıktı")
        s.click("#devam")
        s.click("#onayla")
        s.wait_for_selector("text=Sayım onaya gönderildi")
        foto(s, "14_sayim_onayda")
        s.goto(URL + "#/islem/cikis")
        urun_sec(s, "VID-M10", "VID-M10")
        s.fill("#miktar", "58")
        s.click("#devam")
        s.click("#onayla")
        s.wait_for_selector("text=İşlem bekletildi")
        foto(s, "15_islem_bekletildi")
        kontrol("Onay bekleyen sayım varken çıkış bekletilir", True)

        s.goto(URL + "#/gecmis")
        s.wait_for_selector(".satir-kart")
        foto(s, "16_gecmis_personel")
        kontrol("Geçmişte 'Bekliyor' ve 'Yolda' durumları görünür",
                "Bekliyor" in s.inner_text("main") and "Yolda" in s.inner_text("main"))
        cikis(s)

        # Ayşe: gelen transferi reddeder (2.3-6)
        giris(s, "PRS-002")
        s.wait_for_selector("#kutucuklar a")
        kontrol("Ayşe'nin ana ekranında 1 gelen transfer", s.locator(".kutucuk:has-text('Gelen transferler') .sayac").inner_text() == "1")
        s.goto(URL + "#/transferler")
        s.wait_for_selector("button[data-islem=kabul]")
        foto(s, "17_gelen_transfer")
        s.click("button[data-islem=ret]")
        s.click("button[data-islem=ret-onay]")
        s.wait_for_selector(".uyari.kirmizi")
        kontrol("Gerekçesiz ret engellenir", "gerekçe" in s.inner_text(".uyari.kirmizi").lower())
        s.click("button[data-islem=ret]")
        s.fill(".ret-kutu textarea", "Ölçüler siparişle uyuşmuyor")
        s.click("button[data-islem=ret-onay]")
        s.wait_for_selector("text=Teslim bekleyen transfer yok.")
        kontrol("Ret sonrası iade bildirimi", "iade edildi" in s.inner_text("#bildirim"))
        cikis(s)

        # Sorumlu
        giris(s, "SRM-001")
        s.wait_for_selector("#kutucuklar a")
        foto(s, "18_sorumlu_ana")
        kontrol("Sorumlu ana ekranı: 6 kutucuk ve bekletilen işlem uyarısı",
                s.locator(".kutucuk").count() == 6 and "bekletilen" in s.inner_text("#ozet-uyari"))
        s.goto(URL + "#/kritik")
        s.wait_for_selector(".satir-kart")
        foto(s, "19_kritik")
        kontrol("Kritik listesinde VID-M8 Depo 1 (45 ≤ 50)", "VID-M8 · Depo 1" in s.inner_text("main"))
        s.goto(URL + "#/sayimlar")
        s.wait_for_selector("button[data-islem=onay]")
        foto(s, "20_sayim_onay")
        s.click("button[data-islem=onay]")
        s.click("[id^=kesin-]")
        s.wait_for_selector("text=Onay bekleyen sayım yok.")
        kontrol("Onay: düzeltme + bekletilen işlem yeniden kontrol edildi (58 > 55 → reddedildi)",
                "1 reddedildi" in s.inner_text("#bildirim"), s.inner_text("#bildirim"))
        foto(s, "21_sayim_onaylandi")

        # Ürün kartı: mükerrer (2.3-9) ve yeni
        s.goto(URL + "#/urun/yeni")
        s.fill("#u-kod", " vid-m8 ")
        s.fill("#u-ad", "Deneme")
        s.click("#u-kaydet")
        s.wait_for_selector(".uyari.kirmizi")
        foto(s, "22_mukerrer_urun")
        kontrol("Mükerrer ürün kodu engellenir", "zaten kayıtlı: VID-M8 – M8 cıvata" in s.inner_text(".uyari.kirmizi"))
        s.fill("#u-kod", "PUL-M8")
        s.fill("#u-ad", "M8 pul")
        s.fill("#u-kritik", "100")
        s.click("#u-kaydet")
        s.wait_for_selector("text=PUL-M8")
        kontrol("Yeni ürün kartı listede", True)
        s.goto(URL + "#/islem/giris")
        s.wait_for_selector("text=Bu ekran için yetkiniz yok")
        kontrol("Sorumlu stok giriş ekranını açamaz (rol ayrımı)", True)

        s.goto(URL + "#/gecmis")
        s.wait_for_selector(".satir-kart")
        foto(s, "23_gecmis_sorumlu")
        kontrol("Geçmişte sayım düzeltmesi ve ret gerekçesi görünür",
                "Sayım düzeltmesi" in s.inner_text("main") and "Gerekçe:" in s.inner_text("main"))
        s.goto(URL + "#/ara")
        s.fill("#ara-g", "rulman")
        s.wait_for_selector(".stok-tablo")
        foto(s, "24_urun_ara")

        # Veri kalıcılığı: sayfayı kapatıp yeni oturumla aç
        ctx2 = b.new_context(viewport={"width": 390, "height": 844}, is_mobile=True)
        s2 = ctx2.new_page()
        giris(s2, "PRS-001")
        s2.wait_for_selector("#kutucuklar a")
        s2.goto(URL + "#/ara")
        s2.fill("#ara-g", "VID-M10")
        s2.wait_for_selector(".stok-tablo")
        kontrol("Veri kalıcılığı: başka cihazda VID-M10 Depo 1 = 55", "55 adet" in s2.inner_text(".stok-tablo"), s2.inner_text(".stok-tablo"))
        ctx2.close()
        b.close()

    kontrol("Sayfada JavaScript hatası yok", not konsol_hatalari, konsol_hatalari)
    g = sum(1 for _, ok in sonuc if ok)
    print(f"\n{g}/{len(sonuc)} arayüz kontrolü geçti")
    sys.exit(0 if g == len(sonuc) else 1)


if __name__ == "__main__":
    try:
        main()
    except Exception:
        import traceback; traceback.print_exc()
        try:
            SAYFA.screenshot(path=str(CIKTI / "HATA.png"), full_page=True)
            print("HATA ANINDA EKRAN:", SAYFA.inner_text("main")[:600])
        except Exception:
            pass
        sys.exit(2)
