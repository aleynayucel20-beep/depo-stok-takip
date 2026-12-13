"""Kimlik kartı (QR) üretici — bilgi işlem birimi yeni kullanıcı açtığında kullanır.

Kullanım:
  python3 tools/kart_uret.py cikti.pdf "PRS-001|76KQH4XBLXSqkejN|Ahmet Yılmaz|Depo personeli" ...
Her argüman: KART KODU | GİZLİ ANAHTAR | AD SOYAD | ROL
QR içeriği: <KART KODU>.<GİZLİ ANAHTAR>  (uygulama bunu Supabase Auth e-posta/şifresine çevirir)
Gereksinim: pip install reportlab
"""
import sys
from reportlab.graphics import renderPDF
from reportlab.graphics.barcode.qr import QrCodeWidget
from reportlab.graphics.shapes import Drawing
from reportlab.lib.colors import HexColor, white
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

ANA = HexColor("#235D92")
W, H = 85.6 * mm, 54 * mm   # kimlik kartı boyutu (ISO/IEC 7810 ID-1)


def font_kaydet():
    for ad, yol in [("Kart", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
                    ("KartB", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf")]:
        try:
            pdfmetrics.registerFont(TTFont(ad, yol))
        except Exception:
            return "Helvetica", "Helvetica-Bold"
    return "Kart", "KartB"


def kart(c, kod, gizli, ad, rol, yazi, kalin):
    c.setPageSize((W, H))
    c.setFillColor(white)
    c.rect(0, 0, W, H, stroke=0, fill=1)
    c.setFillColor(ANA)
    c.rect(0, H - 11 * mm, W, 11 * mm, stroke=0, fill=1)
    c.setFillColor(white)
    c.setFont(kalin, 9)
    c.drawString(4 * mm, H - 7 * mm, "Mobil Depo ve Stok Takip")
    c.setFont(yazi, 6)
    c.drawRightString(W - 4 * mm, H - 7 * mm, "TEST KARTI")

    icerik = f"{kod}.{gizli}"
    q = QrCodeWidget(icerik, barLevel="M")
    x1, y1, x2, y2 = q.getBounds()
    boy = 34 * mm
    d = Drawing(boy, boy, transform=[boy / (x2 - x1), 0, 0, boy / (y2 - y1), 0, 0])
    d.add(q)
    renderPDF.draw(d, c, W - boy - 3 * mm, 5.5 * mm)

    c.setFillColor(HexColor("#1B2430"))
    c.setFont(kalin, 10.5)
    c.drawString(4 * mm, H - 19 * mm, ad)
    c.setFont(yazi, 8)
    c.setFillColor(HexColor("#5B6676"))
    c.drawString(4 * mm, H - 24 * mm, rol)
    c.setFillColor(HexColor("#1B2430"))
    c.setFont(kalin, 9)
    c.drawString(4 * mm, H - 31 * mm, kod)
    c.setFont(yazi, 5.2)
    c.setFillColor(HexColor("#5B6676"))
    c.drawString(4 * mm, 10 * mm, "Elle giriş kodu:")
    c.setFont(kalin, 5.6)
    c.setFillColor(HexColor("#1B2430"))
    c.drawString(4 * mm, 6.5 * mm, icerik)
    c.setFont(yazi, 4.6)
    c.setFillColor(HexColor("#8A94A3"))
    c.drawString(4 * mm, 3 * mm, "Sentetik test hesabıdır, gerçek kişi değildir.")
    c.showPage()


def main():
    if len(sys.argv) < 3:
        print(__doc__)
        sys.exit(1)
    yazi, kalin = font_kaydet()
    c = canvas.Canvas(sys.argv[1], pagesize=(W, H))
    c.setTitle("Test kimlik kartları")
    for arg in sys.argv[2:]:
        kod, gizli, ad, rol = [p.strip() for p in arg.split("|")]
        kart(c, kod, gizli, ad, rol, yazi, kalin)
    c.save()
    print("yazıldı:", sys.argv[1])


if __name__ == "__main__":
    main()
