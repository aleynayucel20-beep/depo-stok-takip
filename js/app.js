// Mobil Depo ve Stok Takip Sistemi — arayüz
import * as api from "./api.js";

// =====================================================================
// Yardımcılar
// =====================================================================
const $ekran = document.getElementById("ekran");
const $ust = document.getElementById("ust");
const $bildirim = document.getElementById("bildirim");

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const sayi = (n) => Number(n ?? 0).toLocaleString("tr-TR", { maximumFractionDigits: 3 });
const bk = (b) => String(b || "").toLowerCase();
const tarih = (t) => new Date(t).toLocaleString("tr-TR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const bas = (ad) => String(ad || "?").split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toLocaleUpperCase("tr-TR");

function islemNoUret() {
  if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
  return "x" + Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
}

// Türkçe ekler: "Depo 1" → "Depo 1'de" / "Depo 1'den" / "Depo 1'e"
const RAKAM_EK = {
  de:  { 0: "da", 1: "de", 2: "de", 3: "te", 4: "te", 5: "te", 6: "da", 7: "de", 8: "de", 9: "da" },
  den: { 0: "dan", 1: "den", 2: "den", 3: "ten", 4: "ten", 5: "ten", 6: "dan", 7: "den", 8: "den", 9: "dan" },
  e:   { 0: "a", 1: "e", 2: "ye", 3: "e", 4: "e", 5: "e", 6: "ya", 7: "ye", 8: "e", 9: "a" },
};
function ek(ad, tur) {
  const s = String(ad || "").trim();
  const son = s.slice(-1).toLocaleLowerCase("tr-TR");
  if (/[0-9]/.test(son)) return s + "'" + RAKAM_EK[tur][son];
  const unluler = s.toLocaleLowerCase("tr-TR").replace(/[^aeıioöuü]/g, "");
  const kalin = /[aıou]/.test(unluler.slice(-1));
  const sert = "fstkçşhp".includes(son);
  const unluBiter = "aeıioöuü".includes(son);
  if (tur === "e") return s + "'" + (unluBiter ? "y" : "") + (kalin ? "a" : "e");
  const d = sert ? "t" : "d";
  return s + "'" + d + (kalin ? "a" : "e") + (tur === "den" ? "n" : "");
}

// Miktar alanı: virgül veya nokta kabul edilir (2.3 satır 7)
function miktarCoz(metin, birim, sifirSerbest = false) {
  const t = String(metin ?? "").trim().replace(/\s/g, "").replace(",", ".");
  if (t === "") return { hata: "Miktar boş bırakılamaz." };
  if (!/^-?\d+(\.\d+)?$/.test(t)) return { hata: "Geçerli bir sayı giriniz." };
  const d = Number(t);
  if (sifirSerbest ? d < 0 : d <= 0) return { hata: sifirSerbest ? "Miktar 0 veya daha büyük olmalıdır." : "Miktar 0'dan büyük olmalıdır." };
  if (birim === "ADET" && !Number.isInteger(d)) return { hata: "Tam sayı giriniz (adet birimli ürün)." };
  if ((t.split(".")[1] || "").length > 3) return { hata: "En fazla 3 ondalık basamak girilebilir." };
  if (d > 999999999) return { hata: "Miktar çok büyük." };
  return { deger: d };
}

let bildirimZamani;
function bildir(mesaj, sure = 3200) {
  $bildirim.textContent = mesaj;
  $bildirim.hidden = false;
  clearTimeout(bildirimZamani);
  bildirimZamani = setTimeout(() => { $bildirim.hidden = true; }, sure);
}

// Küçük SVG simge seti
const IKON = {
  giris: '<path d="M12 17V3"/><path d="m6 11 6 6 6-6"/><path d="M19 21H5"/>',
  cikis: '<path d="m18 9-6-6-6 6"/><path d="M12 3v14"/><path d="M5 21h14"/>',
  transfer: '<path d="M8 3 4 7l4 4"/><path d="M4 7h16"/><path d="m16 21 4-4-4-4"/><path d="M20 17H4"/>',
  sayim: '<rect width="8" height="4" x="8" y="2" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>',
  ara: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  gecmis: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  kritik: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  tamam: '<path d="M20 6 9 17l-5-5"/>',
  carpi: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  kamyon: '<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>',
  etiket: '<path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r="1"/>',
  saat: '<path d="M5 22h14"/><path d="M5 2h14"/><path d="M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22"/><path d="M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2"/>',
  bilgi: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
  baglantiYok: '<path d="M12 20h.01"/><path d="M8.5 16.429a5 5 0 0 1 7 0"/><path d="M5 12.859a10 10 0 0 1 5.17-2.69"/><path d="M19 12.859a10 10 0 0 0-2.007-1.523"/><path d="M2 8.82a15 15 0 0 1 4.177-2.643"/><path d="M22 8.82a15 15 0 0 0-11.288-3.764"/><path d="m2 2 20 20"/>',
  qr: '<rect width="5" height="5" x="3" y="3" rx="1"/><rect width="5" height="5" x="16" y="3" rx="1"/><rect width="5" height="5" x="3" y="16" rx="1"/><path d="M21 16h-3a2 2 0 0 0-2 2v3"/><path d="M21 21v.01"/><path d="M12 7v3a2 2 0 0 1-2 2H7"/><path d="M3 12h.01"/><path d="M12 3h.01"/><path d="M12 16v.01"/><path d="M16 12h1"/><path d="M21 12v.01"/><path d="M12 21v-1"/>',
  geri: '<path d="m15 18-6-6 6-6"/>',
  yasak: '<circle cx="12" cy="12" r="10"/><path d="m4.9 4.9 14.2 14.2"/>',
  yenile: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
};
const ikon = (ad, boy = 22) =>
  `<svg width="${boy}" height="${boy}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IKON[ad] || ""}</svg>`;

const DURUM_ROZET = {
  "tamamlandı": ["yesil", "Tamamlandı"], "yolda": ["", "Yolda"], "bekliyor": ["sari", "Bekliyor"],
  "reddedildi": ["kirmizi", "Reddedildi"], "onaylandı": ["yesil", "Onaylandı"],
};
const rozet = (durum) => {
  const [r, ad] = DURUM_ROZET[durum] || ["gri", durum];
  return `<span class="rozet ${r}">${esc(ad)}</span>`;
};
const uyariKutu = (tur, metin, ikonAd) =>
  `<div class="uyari ${tur}" role="alert"><span class="i">${ikon(ikonAd || (tur === "kirmizi" ? "kritik" : tur === "yesil" ? "tamam" : "bilgi"), 20)}</span><div>${metin}</div></div>`;
const yukleniyor = (m = "Yükleniyor…") => `<div class="yukleniyor"><span class="donen"></span>${esc(m)}</div>`;

// =====================================================================
// Durum ve yönlendirme
// =====================================================================
const durum = { oturum: null, urunOnbellek: null };
let temizle = null; // ekrandan çıkarken çalışacak (kamera kapatma vb.)
// Ekran sürümü: kullanıcı başka ekrana geçtikten sonra gelen geç yanıtlar ekrana yazılmaz
let ekranSurumu = 0;
const guncel = (v) => v === ekranSurumu;

const kullanici = () => durum.oturum && durum.oturum.kullanici;
const rol = () => (kullanici() ? kullanici().rol : null);

const ROTALAR = [
  { yol: /^$/, baslik: "Ana ekran", fn: anaEkran },
  { yol: /^islem\/giris$/, baslik: "Stok girişi (mal kabul)", rol: "personel", fn: () => hareketFormu("giriş") },
  { yol: /^islem\/cikis$/, baslik: "Stok çıkışı", rol: "personel", fn: () => hareketFormu("çıkış") },
  { yol: /^transfer$/, baslik: "Depolar arası transfer", rol: "personel", fn: () => hareketFormu("transfer") },
  { yol: /^sayim$/, baslik: "Sayım girişi", rol: "personel", fn: () => hareketFormu("sayım") },
  { yol: /^transferler$/, baslik: "Transferler", fn: transferlerEkrani },
  { yol: /^sayimlar$/, baslik: "Sayımlar", fn: () => sayimlarEkrani("bekleyen") },
  { yol: /^ara$/, baslik: "Ürün ara / stok sorgula", fn: araEkrani },
  { yol: /^gecmis$/, baslik: "İşlem geçmişi", fn: gecmisEkrani },
  { yol: /^kritik$/, baslik: "Kritik stoklar", fn: kritikEkrani },
  { yol: /^urunler$/, baslik: "Ürün kartları", rol: "sorumlu", fn: urunlerEkrani },
  { yol: /^urun\/(yeni|\d+)$/, baslik: "Ürün kartı", rol: "sorumlu", fn: (m) => urunFormu(m[1]) },
];

function git(yol) {
  if (location.hash === "#/" + yol) yonlendir(); else location.hash = "#/" + yol;
}

function ustCubuk(baslik, anaMi) {
  $ust.hidden = false;
  if (anaMi) {
    $ust.innerHTML = `<h1>Mobil Depo ve Stok Takip</h1>
      <button class="ikon-dugme" id="cikis-dugme" aria-label="Oturumu kapat">Çıkış</button>`;
    document.getElementById("cikis-dugme").onclick = oturumuKapat;
  } else {
    $ust.innerHTML = `<button class="geri" id="geri-dugme" aria-label="Geri">${ikon("geri")}</button><h1>${esc(baslik)}</h1>`;
    document.getElementById("geri-dugme").onclick = () => git("");
  }
}

async function yonlendir() {
  if (temizle) { try { temizle(); } catch (_) {} temizle = null; }
  const v = ++ekranSurumu;
  window.scrollTo(0, 0);
  if (!api.ayarlarTamam()) return ayarEkrani();
  if (!durum.oturum) return girisEkrani();
  const yol = location.hash.replace(/^#\/?/, "");
  for (const r of ROTALAR) {
    const m = yol.match(r.yol);
    if (!m) continue;
    ustCubuk(r.baslik, r.yol.source === "^$");
    // Şablon 7 "Yetkisiz erişim": rolü uymayan ekran açılmaz (sunucu da ayrıca reddeder)
    if (r.rol && r.rol !== rol()) return yetkisizEkran();
    try { await r.fn(m); } catch (e) { if (guncel(v)) hataGoster(e); }
    return;
  }
  git("");
}

function hataGoster(e, tekrar) {
  if (e instanceof api.OturumHatasi) {
    durum.oturum = null;
    api.cikisYap();
    bildir(e.message, 4500);
    return yonlendir();
  }
  const baglanti = e instanceof api.BaglantiHatasi;
  $ekran.innerHTML = `<div class="kart sonuc hata">
      <div class="buyuk-ikon">${ikon(baglanti ? "baglantiYok" : "kritik", 34)}</div>
      <h2>${baglanti ? "Bağlantı kesildi" : "Bir sorun oluştu"}</h2>
      <p class="soluk">${esc(baglanti ? "İnternet bağlantınızı kontrol edip yeniden deneyin." : e.message)}</p>
      <div class="dugmeler"><button class="dugme" id="tekrar">Yeniden dene</button></div>
    </div>`;
  document.getElementById("tekrar").onclick = tekrar || yonlendir;
}

async function oturumuKapat() {
  await api.cikisYap();
  durum.oturum = null;
  durum.urunOnbellek = null;
  history.replaceState(null, "", "#/");
  yonlendir();
}

// =====================================================================
// Kurulum eksikse
// =====================================================================
function ayarEkrani() {
  $ust.hidden = true;
  $ekran.innerHTML = `<div class="kart"><h2>Kurulum tamamlanmamış</h2>
    <p><code>js/config.js</code> dosyasına Supabase proje adresini ve yayınlanabilir (publishable/anon) anahtarı yazın.
    Ayrıntılar README.md dosyasındadır.</p></div>`;
}

// =====================================================================
// 1.0 Giriş — kimlik kartındaki QR kod ile
// =====================================================================
const QR_KUTUPHANE = "https://cdn.jsdelivr.net/npm/html5-qrcode@2.3.8/html5-qrcode.min.js";
function scriptYukle(src) {
  return new Promise((coz, reddet) => {
    if (window.Html5Qrcode) return coz();
    const s = document.createElement("script");
    s.src = src; s.async = true;
    s.onload = () => coz();
    s.onerror = () => reddet(new Error("QR okuyucu yüklenemedi"));
    document.head.appendChild(s);
  });
}

function girisEkrani(hataMesaji) {
  $ust.hidden = true;
  $ekran.innerHTML = `<div class="giris-sayfa">
    <img class="logo" src="icons/icon-192.png" alt="">
    <h1>Mobil Depo ve Stok Takip</h1>
    <p class="alt-baslik">Kimlik kartınızdaki QR kodu okutarak giriş yapın.</p>
    <div id="giris-hata">${hataMesaji ? uyariKutu("kirmizi", esc(hataMesaji)) : ""}</div>
    <div id="kamera-kutu" hidden>
      <div class="qr-alan"><div id="qr-okuyucu"></div><div class="qr-cerceve"></div></div>
      <p class="qr-ipucu">Kartı çerçevenin içine tutun.</p>
      <div class="dugmeler"><button class="dugme hafif" id="kamera-kapat">Kamerayı kapat</button></div>
    </div>
    <div class="dugmeler" id="kamera-ac-kutu">
      <button class="dugme" id="kamera-ac">${ikon("qr")} QR kodu okut</button>
    </div>
    <div class="ayirici">veya</div>
    <form id="elle-form" autocomplete="off">
      <div class="alan">
        <label for="kart-kodu">Kart kodunu elle girin</label>
        <input id="kart-kodu" type="password" placeholder="Kartın altındaki kod" autocapitalize="off" spellcheck="false">
        <div class="ipucu">Kamera açılamazsa kartın QR kodunun altındaki kodu yazın.</div>
      </div>
      <button class="dugme ikincil" type="submit" id="elle-giris">Giriş yap</button>
    </form>
  </div>`;

  let okuyucu = null;
  let mesgul = false;
  const kameraKapat = async () => {
    if (okuyucu) { try { await okuyucu.stop(); okuyucu.clear(); } catch (_) {} okuyucu = null; }
    document.getElementById("kamera-kutu").hidden = true;
    document.getElementById("kamera-ac-kutu").hidden = false;
  };
  temizle = () => { if (okuyucu) { okuyucu.stop().catch(() => {}); okuyucu = null; } };

  const hataYaz = (m) => { document.getElementById("giris-hata").innerHTML = m ? uyariKutu("kirmizi", esc(m)) : ""; };

  async function dene(metin) {
    if (mesgul) return;
    mesgul = true;
    hataYaz("");
    const dugme = document.getElementById("elle-giris");
    dugme.disabled = true; dugme.innerHTML = '<span class="donen"></span> Kontrol ediliyor…';
    try {
      await api.girisYap(metin);
      const r = await api.rpc("oturum");
      if (!r.ok) { await api.cikisYap(); throw new api.SunucuHatasi(r.mesaj); }  // 2.3 satır 11: pasif hesap
      await kameraKapat();
      durum.oturum = r;
      bildir("Hoş geldiniz, " + r.kullanici.ad_soyad);
      history.replaceState(null, "", "#/");
      yonlendir();
    } catch (e) {
      hataYaz(e instanceof api.BaglantiHatasi ? "Bağlantı kesildi. İnternet bağlantınızı kontrol edin." : e.message);
      dugme.disabled = false; dugme.textContent = "Giriş yap";
      mesgul = false;
    }
  }

  document.getElementById("kamera-ac").onclick = async () => {
    hataYaz("");
    document.getElementById("kamera-kutu").hidden = false;
    document.getElementById("kamera-ac-kutu").hidden = true;
    try {
      await scriptYukle(QR_KUTUPHANE);
      okuyucu = new window.Html5Qrcode("qr-okuyucu", { verbose: false, experimentalFeatures: { useBarCodeDetectorIfSupported: true } });
      await okuyucu.start({ facingMode: "environment" }, { fps: 10, qrbox: (w, h) => { const k = Math.floor(Math.min(w, h) * 0.64); return { width: k, height: k }; } },
        (metin) => { dene(metin); }, () => {});
    } catch (e) {
      await kameraKapat();
      hataYaz("Kameraya erişilemedi. Tarayıcının kamera iznini kontrol edin veya kart kodunu elle girin.");
    }
  };
  document.getElementById("kamera-kapat").onclick = kameraKapat;
  document.getElementById("elle-form").onsubmit = (ev) => {
    ev.preventDefault();
    const v = document.getElementById("kart-kodu").value;
    if (!v.trim()) return hataYaz("Kart kodunu giriniz.");
    dene(v);
  };
}

// =====================================================================
// Ana ekran
// =====================================================================
function kutucuk(href, ikonAd, etiket, alt, sayac, sayacRenk) {
  return `<a class="kutucuk" href="#/${href}">
    <span class="simge" style="color:var(--ana)">${ikon(ikonAd)}</span>
    <span><span class="etiket">${esc(etiket)}</span>${alt ? `<br><span class="alt">${esc(alt)}</span>` : ""}</span>
    ${sayac ? `<span class="sayac ${sayacRenk || ""}">${sayac}</span>` : ""}
  </a>`;
}

async function anaEkran() {
  const v = ekranSurumu;
  const k = kullanici();
  const depolar = durum.oturum.yetkili_depolar.map((d) => d.depo_adi).join(", ");
  $ekran.innerHTML = `<div class="karsilama">
      <div class="avatar">${esc(bas(k.ad_soyad))}</div>
      <div><div class="ad">${esc(k.ad_soyad)}</div>
        <div class="soluk kucuk"><span class="rozet">${k.rol === "sorumlu" ? "Depo sorumlusu" : "Depo personeli"}</span>
        ${k.rol === "sorumlu" ? "Tüm depolar" : esc(depolar || "Yetkili depo yok")}</div></div>
    </div>
    <div id="ozet-uyari"></div>
    <div class="kutucuklar" id="kutucuklar">${yukleniyor()}</div>`;

  let o = {};
  try {
    const r = await api.rpc("ana_ozet");
    if (r.ok) o = r;
  } catch (e) {
    if (e instanceof api.OturumHatasi) return hataGoster(e);
    bildir("Sayaçlar yüklenemedi (bağlantı).");
  }
  if (!guncel(v)) return;

  let html;
  if (k.rol === "personel") {
    html = [
      kutucuk("islem/giris", "giris", "Stok girişi", "Mal kabul"),
      kutucuk("islem/cikis", "cikis", "Stok çıkışı", "Üretime malzeme"),
      kutucuk("transfer", "transfer", "Transfer", "Depolar arası"),
      kutucuk("transferler", "kamyon", "Gelen transferler", "Teslim al / reddet", o.gelen_transfer),
      kutucuk("sayim", "sayim", "Sayım", "Fiziksel sayım gir"),
      kutucuk("sayimlar", "saat", "Sayımlarım", "Onay durumu", o.bekleyen_sayim, "sari"),
      kutucuk("ara", "ara", "Ürün ara", "Stok sorgula"),
      kutucuk("gecmis", "gecmis", "İşlem geçmişi", "Depolarımın hareketleri"),
    ].join("");
  } else {
    html = [
      kutucuk("sayimlar", "sayim", "Onay bekleyen sayımlar", "Farkı onayla / reddet", o.bekleyen_sayim),
      kutucuk("kritik", "kritik", "Kritik stoklar", "Seviyenin altındakiler", o.kritik),
      kutucuk("transferler", "kamyon", "Yoldaki transferler", "Teslim bekleyenler", o.yoldaki_transfer, "sari"),
      kutucuk("urunler", "etiket", "Ürün kartları", "Tanımla / kritik seviye"),
      kutucuk("ara", "ara", "Ürün ara", "Stok sorgula"),
      kutucuk("gecmis", "gecmis", "Hareket geçmişi", "Tüm depolar"),
    ].join("");
  }
  document.getElementById("kutucuklar").innerHTML = html;
  if (o.bekletilen_islem) {
    document.getElementById("ozet-uyari").innerHTML = uyariKutu("sari",
      `Onay bekleyen sayım nedeniyle bekletilen <b>${o.bekletilen_islem}</b> işlem var. Sayım sonuçlanınca güncel stoğa göre yeniden kontrol edilecek.`, "saat");
  }
}

function yetkisizEkran() {
  $ekran.innerHTML = `<div class="kart sonuc hata">
    <div class="buyuk-ikon">${ikon("yasak", 34)}</div>
    <h2>Bu ekran için yetkiniz yok</h2>
    <p class="soluk">${rol() === "sorumlu" ? "Stok hareketlerini depo personeli yapar." : "Bu işlemi yalnızca depo sorumlusu yapabilir."}</p>
    <div class="dugmeler"><a class="dugme" href="#/">Ana ekrana dön</a></div></div>`;
}

// =====================================================================
// Ürün seçici (3.0 Stok sorgulama) — kod veya adla arama
// =====================================================================
function urunSecici(kap, { onSec, yeniUrunBaglantisi }) {
  kap.innerHTML = `<input type="search" id="urun-ara" placeholder="Ürün kodu veya adı (ör. VID-M8, cıvata)" autocomplete="off" enterkeyhint="search">
    <div id="urun-sonuc" class="sonuc-listesi"></div>`;
  const $g = kap.querySelector("#urun-ara");
  const $s = kap.querySelector("#urun-sonuc");
  let zaman, sira = 0;
  const ara = async () => {
    const metin = $g.value.trim();
    if (metin.length < 2) { $s.innerHTML = metin ? `<div class="soluk kucuk">En az 2 karakter yazın.</div>` : ""; return; }
    const benim = ++sira;
    $s.innerHTML = yukleniyor("Aranıyor…");
    try {
      const r = await api.rpc("urun_ara", { p_metin: metin });
      if (benim !== sira) return;
      if (!r.urunler.length) {
        // 2.3 satır 14: mal kabulde yeni ürün tanımlı değil
        $s.innerHTML = uyariKutu("sari", rol() === "sorumlu" && yeniUrunBaglantisi
          ? `Ürün bulunamadı. <a href="#/urun/yeni">Yeni ürün kartı açın.</a>`
          : "Ürün bulunamadı, depo sorumlusuna bildirin. Ürün kartı tanımlandıktan sonra işleme devam edebilirsiniz.");
        return;
      }
      $s.innerHTML = r.urunler.map((u, i) => {
        const toplam = u.stoklar.reduce((a, s) => a + Number(s.miktar), 0);
        return `<button class="urun-satir" data-i="${i}" type="button">
          <span><span class="kod">${esc(u.urun_kodu)}</span><br><span class="ad">${esc(u.urun_adi)}</span></span>
          <span class="sag">${sayi(toplam)} ${esc(bk(u.birim))}<br>yetkili depolarda</span></button>`;
      }).join("");
      $s.querySelectorAll(".urun-satir").forEach((b) => { b.onclick = () => onSec(r.urunler[Number(b.dataset.i)]); });
    } catch (e) {
      if (benim !== sira) return;
      if (e instanceof api.OturumHatasi) return hataGoster(e);
      $s.innerHTML = uyariKutu("kirmizi", e instanceof api.BaglantiHatasi ? "Bağlantı kesildi. Yeniden deneyin." : esc(e.message));
    }
  };
  $g.oninput = () => { clearTimeout(zaman); zaman = setTimeout(ara, 300); };
  $g.onkeydown = (ev) => { if (ev.key === "Enter") { ev.preventDefault(); clearTimeout(zaman); ara(); } };
  setTimeout(() => $g.focus(), 50);
}

function stokTablosu(u, vurguDepo) {
  return `<table class="stok-tablo">${u.stoklar.map((s) => `<tr>
      <td>${esc(s.depo_adi)} ${s.kritik ? '<span class="rozet kirmizi">Kritik</span>' : ""} ${s.bekleyen_sayim ? '<span class="rozet sari">Sayım onayda</span>' : ""}</td>
      <td${Number(s.depo_id) === Number(vurguDepo) ? ' style="color:var(--ana)"' : ""}>${sayi(s.miktar)} ${esc(bk(u.birim))}</td></tr>`).join("")}
    ${Number(u.yolda) > 0 ? `<tr><td class="soluk">Yolda (teslim bekliyor)</td><td class="soluk">${sayi(u.yolda)} ${esc(bk(u.birim))}</td></tr>` : ""}
  </table>`;
}

async function urunYenile(u) {
  const r = await api.rpc("urun_ara", { p_metin: u.urun_kodu });
  return (r.urunler || []).find((x) => x.urun_id === u.urun_id) || u;
}

// =====================================================================
// 4.0 / 5.0 / 6.0 — Stok girişi, çıkışı, transfer ve sayım formu
// Adımlar: form → özet (Onayla / Düzenle / İptal) → sonuç  [2.2 normal işlem]
// =====================================================================
const TUR = {
  "giriş":    { depoEtiket: "Giriş yapılacak depo", ikon: "giris", aciklamaYer: "Ör. tedarikçi, irsaliye no" },
  "çıkış":    { depoEtiket: "Çıkış yapılacak depo", ikon: "cikis", aciklamaYer: "Ör. Üretim hattı 2 için" },
  "transfer": { depoEtiket: "Kaynak depo", ikon: "transfer", aciklamaYer: "Ör. hat besleme" },
  "sayım":    { depoEtiket: "Sayım yapılan depo", ikon: "sayim", aciklamaYer: "Ör. fark nedeni, sayım notu (zorunlu)" },
};

function hareketFormu(tur) {
  const v = ekranSurumu;
  const yetkili = durum.oturum.yetkili_depolar;
  const F = {
    tur, islem_no: islemNoUret(), urun: null,
    depo_id: yetkili.length ? yetkili[0].depo_id : null, hedef_id: "",
    miktar: "", aciklama: "", adim: "form", hata: null, alanHata: {}, sonuc: null, gonderiliyor: false,
    baglantiKesildi: false,
  };
  const t = TUR[tur];
  const depoAdi = (id) => (durum.oturum.tum_depolar.find((d) => Number(d.depo_id) === Number(id)) || {}).depo_adi || "";
  const depoStok = (id) => { const s = F.urun && F.urun.stoklar.find((x) => Number(x.depo_id) === Number(id)); return s ? Number(s.miktar) : 0; };

  if (!yetkili.length) {
    $ekran.innerHTML = uyariKutu("sari", "Size tanımlı bir depo yetkisi yok. Bilgi işlem birimine başvurun.");
    return;
  }

  const onlineDinle = () => { if (F.adim === "baglanti") gonder(); };
  window.addEventListener("online", onlineDinle);
  temizle = () => window.removeEventListener("online", onlineDinle);

  function ciz() {
    if (!guncel(v)) return;
    if (F.adim === "form") return formCiz();
    if (F.adim === "ozet") return ozetCiz();
    if (F.adim === "baglanti") return baglantiCiz();
    return sonucCiz();
  }

  function formCiz() {
    const he = (alan) => (F.alanHata[alan] ? `<div class="hata">${esc(F.alanHata[alan])}</div>` : "");
    const hc = (alan) => (F.alanHata[alan] ? " hatali" : "");
    const birim = F.urun ? F.urun.birim : "";
    const hedefler = durum.oturum.tum_depolar.filter((d) => Number(d.depo_id) !== Number(F.depo_id));
    $ekran.innerHTML = `
      ${F.hata ? uyariKutu("kirmizi", esc(F.hata)) : ""}
      ${tur === "sayım" ? uyariKutu("mavi", "Sayımı yaptığınız miktarı girin. Fark çıkarsa stok, depo sorumlusu onaylayana kadar değişmez.") : ""}
      <div class="kart">
        <div class="alan${hc("urun")}">
          <span class="etiket">Ürün</span>
          <div id="urun-kap"></div>${he("urun")}
        </div>
        <div class="alan${hc("depo")}">
          <label for="depo">${t.depoEtiket}</label>
          <select id="depo">${yetkili.map((d) => `<option value="${d.depo_id}" ${Number(d.depo_id) === Number(F.depo_id) ? "selected" : ""}>${esc(d.depo_adi)}</option>`).join("")}</select>
          ${F.urun && tur !== "sayım" ? `<div class="ipucu">Bu depoda şu an: <b>${sayi(depoStok(F.depo_id))} ${esc(bk(birim))}</b></div>` : ""}
          ${he("depo")}
        </div>
        ${tur === "transfer" ? `<div class="alan${hc("hedef")}">
          <label for="hedef">Hedef depo</label>
          <select id="hedef"><option value="">Seçiniz</option>${hedefler.map((d) => `<option value="${d.depo_id}" ${Number(d.depo_id) === Number(F.hedef_id) ? "selected" : ""}>${esc(d.depo_adi)}</option>`).join("")}</select>
          ${he("hedef")}</div>` : ""}
        <div class="alan${hc("miktar")}">
          <label for="miktar">${tur === "sayım" ? "Sayılan miktar" : "Miktar"}</label>
          <div class="miktar-satir"><input id="miktar" type="text" inputmode="decimal" autocomplete="off" value="${esc(F.miktar)}" placeholder="0">
          <span class="birim-kutu">${esc(birim || "—")}</span></div>
          ${birim === "ADET" ? '<div class="ipucu">Adet birimli üründe tam sayı girilir.</div>' : ""}
          ${he("miktar")}
        </div>
        <div class="alan${hc("aciklama")}">
          <label for="aciklama">Açıklama${tur === "sayım" ? "" : ' <span class="soluk">(isteğe bağlı)</span>'}</label>
          <textarea id="aciklama" maxlength="300" placeholder="${esc(t.aciklamaYer)}">${esc(F.aciklama)}</textarea>
          ${he("aciklama")}
        </div>
        <div class="dugmeler"><button class="dugme" id="devam">Devam</button>
          <button class="dugme hafif" id="iptal">İptal</button></div>
      </div>`;

    const kap = document.getElementById("urun-kap");
    if (F.urun) {
      kap.innerHTML = `<div class="secili-urun"><div class="ust-satir">
          <div><span class="kod" style="font-family:ui-monospace,monospace;font-weight:700;color:var(--ana-koyu)">${esc(F.urun.urun_kodu)}</span>
            <div style="font-weight:700">${esc(F.urun.urun_adi)}</div>
            <div class="soluk kucuk">Birim: ${esc(F.urun.birim)}${Number(F.urun.kritik_seviye) > 0 ? ` · Kritik seviye: ${sayi(F.urun.kritik_seviye)}` : ""}</div></div>
          <button class="baglanti" id="urun-degistir" type="button">Değiştir</button></div>
          ${tur === "sayım" ? '<div class="soluk kucuk" style="margin-top:6px">Tarafsız sayım için sistemdeki miktar gösterilmez.</div>' : stokTablosu(F.urun, F.depo_id)}
        </div>`;
      document.getElementById("urun-degistir").onclick = () => { formOku(); F.urun = null; ciz(); };
    } else {
      urunSecici(kap, { onSec: (u) => { formOku(); F.urun = u; F.alanHata = {}; ciz(); } });
    }

    document.getElementById("depo").onchange = () => { formOku(); if (Number(F.hedef_id) === Number(F.depo_id)) F.hedef_id = ""; ciz(); };
    document.getElementById("devam").onclick = devam;
    document.getElementById("iptal").onclick = iptal;
  }

  function formOku() {
    const g = (id) => document.getElementById(id);
    if (g("depo")) F.depo_id = Number(g("depo").value);
    if (g("hedef")) F.hedef_id = g("hedef").value;
    if (g("miktar")) F.miktar = g("miktar").value;
    if (g("aciklama")) F.aciklama = g("aciklama").value;
  }

  function devam() {
    formOku();
    F.hata = null;
    F.alanHata = {};
    if (!F.urun) F.alanHata.urun = "Ürün seçiniz.";
    if (!F.depo_id) F.alanHata.depo = "Depo seçiniz.";
    if (tur === "transfer" && !F.hedef_id) F.alanHata.hedef = "Hedef depoyu seçiniz.";
    if (tur === "transfer" && Number(F.hedef_id) === Number(F.depo_id)) F.alanHata.hedef = "Kaynak ve hedef depo aynı olamaz.";
    const m = miktarCoz(F.miktar, F.urun ? F.urun.birim : null, tur === "sayım");
    if (m.hata) F.alanHata.miktar = m.hata;
    if (tur === "sayım" && !F.aciklama.trim()) F.alanHata.aciklama = "Sayım için açıklama giriniz.";
    if (Object.keys(F.alanHata).length) { ciz(); return; }  // diğer alanlar korunur
    F.miktarDeger = m.deger;
    F.adim = "ozet";
    ciz();
  }

  function iptal() {
    // 2.3 satır 12: kaydetmeden iptal → stok değişmez, kayıt oluşmaz, ana ekrana dönülür
    bildir("İşlem iptal edildi; stok değişmedi.");
    git("");
  }

  function ozetCumle() {
    const u = F.urun, m = `${sayi(F.miktarDeger)} ${bk(u.birim)}`;
    if (tur === "giriş") return `${u.urun_adi} – ${ek(depoAdi(F.depo_id), "e")} ${m} giriş`;
    if (tur === "çıkış") return `${u.urun_adi} – ${ek(depoAdi(F.depo_id), "den")} ${m} çıkış`;
    if (tur === "transfer") return `${u.urun_adi} – ${ek(depoAdi(F.depo_id), "den")} ${ek(depoAdi(F.hedef_id), "e")} ${m} transfer`;
    return `${u.urun_adi} – ${depoAdi(F.depo_id)} sayımı: ${m}`;
  }

  function ozetCiz() {
    const u = F.urun;
    $ekran.innerHTML = `<div class="kart">
      <div class="soluk kucuk" style="font-weight:700;text-transform:uppercase;letter-spacing:.04em">Kaydetmeden önce kontrol edin</div>
      <div class="ozet-cumle">${esc(ozetCumle())}</div>
      <dl class="tanim">
        <dt>Ürün</dt><dd>${esc(u.urun_kodu)} – ${esc(u.urun_adi)}</dd>
        <dt>${tur === "transfer" ? "Kaynak depo" : "Depo"}</dt><dd>${esc(depoAdi(F.depo_id))}</dd>
        ${tur === "transfer" ? `<dt>Hedef depo</dt><dd>${esc(depoAdi(F.hedef_id))}</dd>` : ""}
        <dt>${tur === "sayım" ? "Sayılan" : "Miktar"}</dt><dd>${sayi(F.miktarDeger)} ${esc(u.birim)}</dd>
        ${tur === "çıkış" || tur === "transfer" ? `<dt>Kalacak</dt><dd${depoStok(F.depo_id) - F.miktarDeger < 0 ? ' style="color:var(--kirmizi)"' : ""}>${sayi(depoStok(F.depo_id) - F.miktarDeger)} ${esc(u.birim)}</dd>` : ""}
        ${tur === "giriş" ? `<dt>Olacak</dt><dd>${sayi(depoStok(F.depo_id) + F.miktarDeger)} ${esc(u.birim)}</dd>` : ""}
        <dt>Açıklama</dt><dd>${esc(F.aciklama.trim() || "—")}</dd>
        ${tur !== "sayım" ? `<dt>İşlem no</dt><dd class="soluk" style="font-family:ui-monospace,monospace;font-weight:500">${esc(F.islem_no.slice(0, 8))}</dd>` : ""}
      </dl>
      ${tur === "transfer" ? uyariKutu("mavi", "Miktar kaynak depodan düşer ve hedef depo teslim alana kadar “yolda” görünür; bu sürede hiçbir depoda kullanılamaz.") : ""}
      ${(tur === "çıkış" || tur === "transfer") && depoStok(F.depo_id) - F.miktarDeger < 0
        ? uyariKutu("sari", "Ekranda görünen stok bu miktar için yetersiz. Kayıt anında stok yeniden kontrol edilir; yetersizse işlem kaydedilmez.")
        : tur === "çıkış" || tur === "transfer" ? '<p class="soluk kucuk">Stok, kayıt anında yeniden kontrol edilir.</p>' : ""}
      <div class="dugmeler">
        <button class="dugme" id="onayla" ${F.gonderiliyor ? "disabled" : ""}>${F.gonderiliyor ? '<span class="donen"></span> Kaydediliyor…' : ikon("tamam") + " Onayla ve kaydet"}</button>
        <div class="dugmeler yan" style="margin-top:0">
          <button class="dugme ikincil" id="duzenle" ${F.gonderiliyor ? "disabled" : ""}>Düzenle</button>
          <button class="dugme hafif" id="iptal" ${F.gonderiliyor ? "disabled" : ""}>İptal</button>
        </div>
      </div></div>`;
    document.getElementById("onayla").onclick = gonder;
    document.getElementById("duzenle").onclick = () => { F.adim = "form"; ciz(); };
    document.getElementById("iptal").onclick = iptal;
  }

  async function gonder() {
    if (F.gonderiliyor) return;      // 2.3 satır 2: buton basıldıktan sonra pasif
    F.gonderiliyor = true;
    if (F.adim === "ozet") ciz(); else baglantiCiz();
    const u = F.urun;
    let r;
    try {
      if (tur === "giriş" || tur === "çıkış") {
        r = await api.rpc("stok_islemi", {
          p_islem_no: F.islem_no, p_tur: tur, p_urun_id: u.urun_id, p_depo_id: F.depo_id,
          p_miktar: F.miktarDeger, p_aciklama: F.aciklama.trim() || null,
          p_gorulen_miktar: tur === "çıkış" ? depoStok(F.depo_id) : null,
        });
      } else if (tur === "transfer") {
        r = await api.rpc("transfer_gonder", {
          p_islem_no: F.islem_no, p_urun_id: u.urun_id, p_kaynak_depo_id: F.depo_id, p_hedef_depo_id: Number(F.hedef_id),
          p_miktar: F.miktarDeger, p_aciklama: F.aciklama.trim() || null, p_gorulen_miktar: depoStok(F.depo_id),
        });
      } else {
        r = await api.rpc("sayim_gir", {
          p_urun_id: u.urun_id, p_depo_id: F.depo_id, p_sayilan_miktar: F.miktarDeger, p_aciklama: F.aciklama.trim(),
        });
      }
    } catch (e) {
      F.gonderiliyor = false;
      if (e instanceof api.BaglantiHatasi) {
        // 2.3 satır 4: bağlantı kesildi; form korunur, aynı işlem numarasıyla yeniden sorgulanır
        F.adim = "baglanti"; F.baglantiKesildi = true; ciz(); return;
      }
      if (e instanceof api.OturumHatasi) return hataGoster(e);
      if (!guncel(v)) return;
      F.adim = "form"; F.hata = e.message; ciz(); return;
    }
    F.gonderiliyor = false;
    if (r.ok) { F.adim = "sonuc"; F.sonuc = r; ciz(); return; }
    if (tur === "sayım" && r.kod === "SAYIM_ZATEN_BEKLIYOR" && F.baglantiKesildi) {
      F.adim = "sonuc"; F.sonuc = { ok: true, kod: "ONAY_BEKLIYOR", mesaj: "Sayımınız bağlantı kesilmeden önce kaydedilmiş; depo sorumlusunun onayını bekliyor." };
      ciz(); return;
    }
    // İş kuralı uyarısı: kayıt yapılmaz, form korunur (yetersiz stok, yetkisiz depo, geçersiz miktar…)
    F.adim = "form";
    F.hata = r.mesaj;
    if (r.kod === "GECERSIZ_MIKTAR") F.alanHata = { miktar: r.mesaj };
    try { F.urun = await urunYenile(u); } catch (_) {}
    ciz();
  }

  function baglantiCiz() {
    $ekran.innerHTML = `<div class="kart sonuc hata">
      <div class="buyuk-ikon">${ikon("baglantiYok", 34)}</div>
      <h2>Bağlantı kesildi</h2>
      <p>İşleminizin kaydedilip kaydedilmediği henüz bilinmiyor. Bağlantı gelince
      ${tur === "sayım" ? "sayım yeniden gönderilir; aynı sayım iki kez onaya gitmez." : "<b>aynı işlem numarasıyla</b> kontrol edilir; mükerrer kayıt oluşmaz."}</p>
      <p class="soluk kucuk">Form bilgileriniz korunuyor. İnternet geri geldiğinde otomatik denenecek.</p>
      <div class="dugmeler">
        <button class="dugme" id="yeniden" ${F.gonderiliyor ? "disabled" : ""}>${F.gonderiliyor ? '<span class="donen"></span> Kontrol ediliyor…' : ikon("yenile") + " Yeniden dene"}</button>
      </div></div>`;
    document.getElementById("yeniden").onclick = gonder;
  }

  function sonucCiz() {
    const r = F.sonuc, u = F.urun;
    const SINIF = { KAYDEDILDI: "basari", FARK_YOK: "basari", ZATEN_KAYITLI: "bilgi", YOLDA: "bilgi", BEKLETILDI: "bekle", ONAY_BEKLIYOR: "bekle" };
    const IK = { KAYDEDILDI: "tamam", FARK_YOK: "tamam", ZATEN_KAYITLI: "bilgi", YOLDA: "kamyon", BEKLETILDI: "saat", ONAY_BEKLIYOR: "saat" };
    const BASLIK = { KAYDEDILDI: "Kaydedildi", FARK_YOK: "Fark yok", ZATEN_KAYITLI: "Bu işlem zaten kaydedildi", YOLDA: "Transfer gönderildi", BEKLETILDI: "İşlem bekletildi", ONAY_BEKLIYOR: "Sayım onaya gönderildi" };
    const kalanVar = r.kalan !== undefined && r.kalan !== null;
    const kalanDepo = r.depo_adi || depoAdi(F.depo_id);
    $ekran.innerHTML = `<div class="kart sonuc ${SINIF[r.kod] || "bilgi"}">
        <div class="buyuk-ikon">${ikon(IK[r.kod] || "bilgi", 36)}</div>
        <h2>${esc(BASLIK[r.kod] || r.mesaj)}</h2>
        ${r.kod !== "KAYDEDILDI" ? `<p>${esc(r.mesaj)}</p>` : `<p class="soluk">${esc(ozetCumle())}</p>`}
        ${kalanVar ? `<div class="kalan">${sayi(r.kalan)} ${esc(bk(r.birim || u.birim))}</div><div class="soluk">${esc(ek(kalanDepo, "de"))} ${r.kod === "ZATEN_KAYITLI" ? "güncel miktar" : "kalan miktar"}</div>` : ""}
      </div>
      ${r.kritik ? uyariKutu("sari", `Kalan miktar kritik seviyede veya altında (kritik seviye: ${sayi(r.kritik_seviye)} ${esc(bk(r.birim))}). Ürün, depo sorumlusunun kritik stok listesinde işaretlendi.`, "kritik") : ""}
      <div class="dugmeler">
        <button class="dugme" id="yeni">${ikon(t.ikon)} Yeni ${tur === "sayım" ? "sayım" : tur === "transfer" ? "transfer" : tur} işlemi</button>
        <a class="dugme ikincil" href="#/">Ana ekran</a>
      </div>`;
    document.getElementById("yeni").onclick = () => hareketFormu(tur);
  }

  ciz();
}

// =====================================================================
// 5.0 — Transferler (gelen: teslim al / reddet · yoldakiler)
// =====================================================================
async function transferlerEkrani() {
  const v = ekranSurumu;
  $ekran.innerHTML = yukleniyor();
  const r = await api.rpc("bekleyen_transferler");
  if (!guncel(v)) return;
  const liste = r.liste || [];
  const gelen = liste.filter((h) => h.teslim_alabilir);
  const diger = liste.filter((h) => !h.teslim_alabilir);
  const kartHtml = (h) => `<div class="satir-kart" data-id="${h.hareket_id}">
      <div class="bas"><div><div class="baslik">${esc(h.urun_adi)}</div>
        <div class="meta">${esc(h.urun_kodu)} · ${esc(h.kaynak_depo)} → <b>${esc(h.hedef_depo)}</b></div></div>
        <div class="miktar">${sayi(h.miktar)} ${esc(bk(h.birim))}</div></div>
      <div class="meta">Gönderen: ${esc(h.kullanici)} · ${esc(tarih(h.islem_tarihi))}</div>
      ${h.aciklama ? `<div class="not">${esc(h.aciklama)}</div>` : ""}
      ${h.teslim_alabilir ? `<div class="islem-dugmeleri">
          <button class="dugme yesil kucuk" data-islem="kabul">${ikon("tamam", 18)} Teslim al</button>
          <button class="dugme ikincil kucuk" data-islem="ret">Reddet</button></div>
        <div class="ret-kutu" hidden>
          <div class="alan" style="margin:12px 0 8px"><label>Ret gerekçesi</label>
          <textarea maxlength="300" placeholder="Ör. hasarlı ambalaj, eksik miktar"></textarea></div>
          <div class="islem-dugmeleri" style="margin-top:0">
            <button class="dugme tehlike kucuk" data-islem="ret-onay">Reddet ve kaynağa iade et</button>
            <button class="dugme hafif kucuk" data-islem="vazgec">Vazgeç</button></div></div>` : `<div class="meta"><span class="rozet">Yolda</span> Hedef depo teslim alana kadar hiçbir depoda kullanılamaz.</div>`}
    </div>`;

  $ekran.innerHTML = rol() === "personel"
    ? `<div class="bolum-baslik">Bana gelen, teslim bekleyen (${gelen.length})</div>
       ${gelen.length ? gelen.map(kartHtml).join("") : '<div class="bos">Teslim bekleyen transfer yok.</div>'}
       <div class="bolum-baslik">Depolarımdan gönderilen, yolda (${diger.length})</div>
       ${diger.length ? diger.map(kartHtml).join("") : '<div class="bos">Yolda transfer yok.</div>'}`
    : `<div class="bolum-baslik">Yoldaki transferler (${liste.length})</div>
       ${liste.length ? liste.map(kartHtml).join("") : '<div class="bos">Yolda transfer yok.</div>'}`;

  $ekran.querySelectorAll(".satir-kart").forEach((kart) => {
    const id = Number(kart.dataset.id);
    const retKutu = kart.querySelector(".ret-kutu");
    kart.querySelectorAll("button[data-islem]").forEach((b) => {
      b.onclick = async () => {
        const islem = b.dataset.islem;
        if (islem === "ret") { retKutu.hidden = false; retKutu.querySelector("textarea").focus(); return; }
        if (islem === "vazgec") { retKutu.hidden = true; return; }
        const gerekce = islem === "ret-onay" ? retKutu.querySelector("textarea").value : null;
        kart.querySelectorAll("button").forEach((x) => { x.disabled = true; });
        b.innerHTML = '<span class="donen"></span>';
        try {
          const s = await api.rpc("transfer_teslim", { p_hareket_id: id, p_kabul: islem === "kabul", p_gerekce: gerekce });
          bildir(s.mesaj, 4500);
          if (s.ok) return transferlerEkrani();
          kart.querySelectorAll("button").forEach((x) => { x.disabled = false; });
          b.textContent = islem === "kabul" ? "Teslim al" : "Reddet ve kaynağa iade et";
          kart.insertAdjacentHTML("afterbegin", uyariKutu("kirmizi", esc(s.mesaj)));
        } catch (e) {
          if (e instanceof api.OturumHatasi) return hataGoster(e);
          bildir(e instanceof api.BaglantiHatasi ? "Bağlantı kesildi. Liste yenilenince durumu kontrol edin." : e.message, 4500);
          transferlerEkrani().catch(() => {});
        }
      };
    });
  });
}

// =====================================================================
// 6.0 — Sayımlar (sorumlu: onay / ret · personel: durum takibi)
// =====================================================================
async function sayimlarEkrani(sekme = "bekleyen") {
  const v = ekranSurumu;
  $ekran.innerHTML = yukleniyor();
  const r = await api.rpc("sayim_listesi");
  if (!guncel(v)) return;
  const tum = r.liste || [];
  const liste = sekme === "bekleyen" ? tum.filter((s) => s.onay_durumu === "bekliyor") : tum;
  const sorumlu = rol() === "sorumlu";
  $ekran.innerHTML = `<div class="sekmeler">
      <button class="sekme ${sekme === "bekleyen" ? "secili" : ""}" data-s="bekleyen">Onay bekleyen (${tum.filter((s) => s.onay_durumu === "bekliyor").length})</button>
      <button class="sekme ${sekme === "tumu" ? "secili" : ""}" data-s="tumu">Tümü</button></div>
    ${!sorumlu ? uyariKutu("mavi", "Sayım farkını depo sorumlusu onaylar. Onaylanana kadar stok değişmez.") : ""}
    ${liste.length ? liste.map((s) => `<div class="satir-kart" data-id="${s.sayim_id}">
      <div class="bas"><div><div class="baslik">${esc(s.urun_adi)}</div><div class="meta">${esc(s.urun_kodu)} · ${esc(s.depo_adi)}</div></div>${rozet(s.onay_durumu)}</div>
      <div class="rakamlar">
        <div><b>${sayi(s.sistem_miktari)}</b><span>Sistemde</span></div>
        <div><b>${sayi(s.sayilan_miktar)}</b><span>Sayılan</span></div>
        <div><b style="color:${Number(s.fark) < 0 ? "var(--kirmizi)" : Number(s.fark) > 0 ? "var(--yesil)" : "inherit"}">${Number(s.fark) > 0 ? "+" : ""}${sayi(s.fark)}</b><span>Fark (${esc(bk(s.birim))})</span></div>
      </div>
      <div class="not">${esc(s.aciklama)}</div>
      <div class="meta">Sayan: ${esc(s.sayan)} · ${esc(tarih(s.sayim_tarihi))}${s.onaylayan ? ` · Karar: ${esc(s.onaylayan)}` : ""}</div>
      ${s.onay_durumu === "bekliyor" && Number(s.bekletilen_islem) > 0 ? `<div style="margin-top:10px">${uyariKutu("sari", `Bu ürün için bekletilen ${s.bekletilen_islem} işlem var; karar verilince güncel stoğa göre yeniden kontrol edilecek.`, "saat")}</div>` : ""}
      ${sorumlu && s.onay_durumu === "bekliyor" ? `<div class="islem-dugmeleri">
          <button class="dugme yesil kucuk" data-islem="onay">${ikon("tamam", 18)} Onayla</button>
          <button class="dugme ikincil kucuk" data-islem="ret">Reddet</button></div>
        <div class="karar-kutu" hidden style="margin-top:10px"></div>` : ""}
    </div>`).join("") : `<div class="bos">${sekme === "bekleyen" ? "Onay bekleyen sayım yok." : "Sayım kaydı yok."}</div>`}`;

  $ekran.querySelectorAll(".sekme").forEach((b) => { b.onclick = () => sayimlarEkrani(b.dataset.s).catch(hataGoster); });
  $ekran.querySelectorAll(".satir-kart").forEach((kart) => {
    const id = Number(kart.dataset.id);
    const s = tum.find((x) => Number(x.sayim_id) === id);
    const kutu = kart.querySelector(".karar-kutu");
    kart.querySelectorAll("button[data-islem]").forEach((b) => {
      b.onclick = () => {
        const onay = b.dataset.islem === "onay";
        kutu.hidden = false;
        kutu.innerHTML = uyariKutu(onay ? "mavi" : "sari", onay
          ? `Onaylarsanız düzeltme kaydı oluşur ve ${esc(s.depo_adi)} stoğu <b>${sayi(s.sayilan_miktar)} ${esc(bk(s.birim))}</b> olur.`
          : "Reddederseniz stok değişmez; sayım kaydı saklanır.")
          + `<div class="islem-dugmeleri" style="margin-top:0"><button class="dugme ${onay ? "yesil" : "tehlike"} kucuk" id="kesin-${id}">${onay ? "Evet, onayla" : "Evet, reddet"}</button>
             <button class="dugme hafif kucuk" id="vaz-${id}">Vazgeç</button></div>`;
        document.getElementById("vaz-" + id).onclick = () => { kutu.hidden = true; };
        document.getElementById("kesin-" + id).onclick = async (ev) => {
          ev.target.disabled = true; ev.target.innerHTML = '<span class="donen"></span>';
          try {
            const x = await api.rpc("sayim_karar", { p_sayim_id: id, p_onay: onay });
            bildir(x.mesaj, 6000);
            sayimlarEkrani(sekme).catch(hataGoster);
          } catch (e) {
            if (e instanceof api.OturumHatasi) return hataGoster(e);
            bildir(e instanceof api.BaglantiHatasi ? "Bağlantı kesildi. Liste yenilenince durumu kontrol edin." : e.message, 4500);
            sayimlarEkrani(sekme).catch(() => {});
          }
        };
      };
    });
  });
}

// =====================================================================
// 3.0 — Ürün ara / stok sorgula
// =====================================================================
function araEkrani() {
  $ekran.innerHTML = `<div class="arama"><input type="search" id="ara-g" placeholder="Ürün kodu veya adı" autocomplete="off" enterkeyhint="search"></div>
    <div id="ara-s"><div class="bos">Aramak için ürün kodu veya adı yazın.</div></div>`;
  const $g = document.getElementById("ara-g"), $s = document.getElementById("ara-s");
  let zaman, sira = 0;
  const ara = async () => {
    const metin = $g.value.trim();
    if (metin.length < 2) { $s.innerHTML = `<div class="bos">Aramak için en az 2 karakter yazın.</div>`; return; }
    const benim = ++sira;
    $s.innerHTML = yukleniyor("Aranıyor…");
    try {
      const r = await api.rpc("urun_ara", { p_metin: metin });
      if (benim !== sira) return;
      $s.innerHTML = r.urunler.length ? r.urunler.map((u) => `<div class="satir-kart">
          <div class="bas"><div><div class="baslik">${esc(u.urun_adi)}</div>
          <div class="meta"><span style="font-family:ui-monospace,monospace;font-weight:700;color:var(--ana-koyu)">${esc(u.urun_kodu)}</span> · ${esc(u.birim)}${Number(u.kritik_seviye) > 0 ? ` · kritik ${sayi(u.kritik_seviye)}` : ""}</div></div>
          ${rol() === "sorumlu" ? `<a class="baglanti" href="#/urun/${u.urun_id}">Düzenle</a>` : ""}</div>
          ${stokTablosu(u)}</div>`).join("")
        : uyariKutu("sari", rol() === "sorumlu" ? `Ürün bulunamadı. <a href="#/urun/yeni">Yeni ürün kartı açın.</a>` : "Ürün bulunamadı, depo sorumlusuna bildirin.");
    } catch (e) {
      if (e instanceof api.OturumHatasi) return hataGoster(e);
      $s.innerHTML = uyariKutu("kirmizi", e instanceof api.BaglantiHatasi ? "Bağlantı kesildi. Yeniden deneyin." : esc(e.message));
    }
  };
  $g.oninput = () => { clearTimeout(zaman); zaman = setTimeout(ara, 300); };
  $g.onkeydown = (ev) => { if (ev.key === "Enter") { ev.preventDefault(); clearTimeout(zaman); ara(); } };
  setTimeout(() => $g.focus(), 50);
}

// =====================================================================
// 7.0 — İşlem geçmişi
// =====================================================================
const TUR_ETIKET = { "giriş": "Giriş", "çıkış": "Çıkış", "transfer": "Transfer", "düzeltme": "Sayım düzeltmesi" };
async function gecmisEkrani() {
  $ekran.innerHTML = `<div class="arama"><input type="search" id="gec-g" placeholder="Ürüne göre süz (kod veya ad)" autocomplete="off"></div><div id="gec-s">${yukleniyor()}</div>`;
  const $g = document.getElementById("gec-g"), $s = document.getElementById("gec-s");
  let zaman, sira = 0;
  const yukle = async () => {
    const benim = ++sira;
    try {
      const r = await api.rpc("hareket_gecmisi", { p_metin: $g.value.trim(), p_limit: 150 });
      if (benim !== sira || !$s.isConnected) return;
      const l = r.liste || [];
      $s.innerHTML = l.length ? l.map((h) => {
        const isaret = h.hareket_turu === "giriş" || (h.hareket_turu === "düzeltme" && h.hedef_depo_id) ? ["arti", "+"]
          : h.hareket_turu === "transfer" ? ["", ""] : ["eksi", "−"];
        const yer = h.hareket_turu === "transfer" ? `${esc(h.kaynak_depo)} → ${esc(h.hedef_depo)}` : esc(h.kaynak_depo || h.hedef_depo);
        return `<div class="satir-kart">
          <div class="bas"><div><div class="baslik">${esc(TUR_ETIKET[h.hareket_turu] || h.hareket_turu)} · ${esc(h.urun_adi)}</div>
            <div class="meta">${esc(h.urun_kodu)} · ${yer}</div></div>
            <div style="text-align:right"><div class="miktar ${isaret[0]}">${isaret[1]}${sayi(h.miktar)} ${esc(bk(h.birim))}</div>${rozet(h.durum)}</div></div>
          ${h.aciklama ? `<div class="not">${esc(h.aciklama)}</div>` : ""}
          ${h.ret_gerekcesi ? `<div class="not kirmizi">Gerekçe: ${esc(h.ret_gerekcesi)}</div>` : ""}
          <div class="meta">${esc(h.kullanici)} · ${esc(tarih(h.islem_tarihi))}</div></div>`;
      }).join("") : '<div class="bos">Kayıt bulunamadı.</div>';
    } catch (e) {
      if (e instanceof api.OturumHatasi) return hataGoster(e);
      $s.innerHTML = uyariKutu("kirmizi", e instanceof api.BaglantiHatasi ? "Bağlantı kesildi. Yeniden deneyin." : esc(e.message));
    }
  };
  $g.oninput = () => { clearTimeout(zaman); zaman = setTimeout(yukle, 350); };
  await yukle();
}

// =====================================================================
// 7.0 — Kritik stoklar (2.3 satır 13)
// =====================================================================
async function kritikEkrani() {
  const v = ekranSurumu;
  $ekran.innerHTML = yukleniyor();
  const r = await api.rpc("kritik_stoklar");
  if (!guncel(v)) return;
  const l = r.liste || [];
  $ekran.innerHTML = `${uyariKutu("mavi", "Stok, kritik seviyenin üzerine çıktığında ürün bu listeden kendiliğinden düşer.")}
    ${l.length ? l.map((k) => {
      const oran = Math.max(0, Math.min(100, (Number(k.miktar) / Number(k.kritik_seviye)) * 100));
      return `<div class="satir-kart"><div class="bas"><div><div class="baslik">${esc(k.urun_adi)}</div>
        <div class="meta">${esc(k.urun_kodu)} · ${esc(k.depo_adi)}</div></div>
        <div class="miktar eksi">${sayi(k.miktar)} ${esc(bk(k.birim))}</div></div>
        <div style="height:8px;border-radius:99px;background:#ECEFF3;margin-top:10px;overflow:hidden"><div style="width:${oran}%;height:100%;background:var(--kirmizi)"></div></div>
        <div class="meta">Kritik seviye: ${sayi(k.kritik_seviye)} ${esc(bk(k.birim))}</div></div>`;
    }).join("") : '<div class="bos">Kritik seviyede ürün yok.</div>'}`;
}

// =====================================================================
// 2.0 — Ürün kartları (yalnızca sorumlu) · 2.3 satır 9 ve 14
// =====================================================================
async function urunlerEkrani() {
  const v = ekranSurumu;
  $ekran.innerHTML = yukleniyor();
  const r = await api.rpc("urun_ara", { p_metin: "" });
  durum.urunOnbellek = r.urunler || [];
  if (!guncel(v)) return;
  const ciz = (f) => {
    const n = f ? f.toLocaleLowerCase("tr-TR") : "";
    const l = durum.urunOnbellek.filter((u) => !n || u.urun_kodu.toLocaleLowerCase("tr-TR").includes(n) || u.urun_adi.toLocaleLowerCase("tr-TR").includes(n));
    document.getElementById("ur-s").innerHTML = l.length ? l.map((u) => `<a class="urun-satir" href="#/urun/${u.urun_id}" style="text-decoration:none;color:inherit">
        <span><span class="kod">${esc(u.urun_kodu)}</span><br><span class="ad">${esc(u.urun_adi)}</span></span>
        <span class="sag">${esc(u.birim)}<br>kritik ${sayi(u.kritik_seviye)}</span></a>`).join("") : '<div class="bos">Ürün yok.</div>';
  };
  $ekran.innerHTML = `<div class="dugmeler" style="margin:0 0 12px"><a class="dugme" href="#/urun/yeni">${ikon("etiket")} Yeni ürün kartı</a></div>
    <div class="arama"><input type="search" id="ur-g" placeholder="Listede ara" autocomplete="off"></div>
    <div id="ur-s" class="sonuc-listesi"></div>`;
  ciz("");
  document.getElementById("ur-g").oninput = (e) => ciz(e.target.value.trim());
}

async function urunFormu(idStr) {
  const v = ekranSurumu;
  const yeni = idStr === "yeni";
  let u = { urun_kodu: "", urun_adi: "", birim: "ADET", kritik_seviye: 0 };
  if (!yeni) {
    if (!durum.urunOnbellek) { $ekran.innerHTML = yukleniyor(); durum.urunOnbellek = (await api.rpc("urun_ara", { p_metin: "" })).urunler || []; }
    if (!guncel(v)) return;
    u = durum.urunOnbellek.find((x) => Number(x.urun_id) === Number(idStr));
    if (!u) { $ekran.innerHTML = uyariKutu("kirmizi", "Ürün bulunamadı."); return; }
  }
  let hata = null, alanHata = {};
  const ciz = () => {
    if (!guncel(v)) return;
    $ekran.innerHTML = `${hata ? uyariKutu("kirmizi", esc(hata)) : ""}<div class="kart">
      <div class="alan${alanHata.kod ? " hatali" : ""}"><label for="u-kod">Ürün kodu</label>
        <input id="u-kod" type="text" autocapitalize="characters" value="${esc(u.urun_kodu)}" ${yeni ? "" : "disabled"} placeholder="Ör. VID-M8">
        <div class="ipucu">${yeni ? "Büyük/küçük harf ve boşluk farkı aynı kod sayılır." : "Kod, hareket geçmişi bozulmasın diye değiştirilemez."}</div>
        ${alanHata.kod ? `<div class="hata">${esc(alanHata.kod)}</div>` : ""}</div>
      <div class="alan${alanHata.ad ? " hatali" : ""}"><label for="u-ad">Ürün adı</label>
        <input id="u-ad" type="text" value="${esc(u.urun_adi)}" placeholder="Ör. M8 cıvata">${alanHata.ad ? `<div class="hata">${esc(alanHata.ad)}</div>` : ""}</div>
      <div class="alan"><label for="u-birim">Birim</label>
        <select id="u-birim" ${yeni ? "" : "disabled"}>${["ADET", "KG", "LT", "M"].map((b) => `<option ${u.birim === b ? "selected" : ""}>${b}</option>`).join("")}</select></div>
      <div class="alan${alanHata.kritik ? " hatali" : ""}"><label for="u-kritik">Kritik seviye</label>
        <input id="u-kritik" type="text" inputmode="decimal" value="${esc(String(u.kritik_seviye).replace(".", ","))}">
        <div class="ipucu">Stok bu miktara veya altına inince ürün kritik stok listesinde işaretlenir. 0 = takip yok.</div>
        ${alanHata.kritik ? `<div class="hata">${esc(alanHata.kritik)}</div>` : ""}</div>
      <div class="dugmeler"><button class="dugme" id="u-kaydet">Kaydet</button><a class="dugme hafif" href="#/urunler">Vazgeç</a></div></div>`;
    document.getElementById("u-kaydet").onclick = kaydet;
  };
  const kaydet = async () => {
    const g = (id) => document.getElementById(id).value;
    u = { ...u, urun_kodu: yeni ? g("u-kod") : u.urun_kodu, urun_adi: g("u-ad"), birim: yeni ? g("u-birim") : u.birim, kritik_seviye: g("u-kritik") };
    hata = null; alanHata = {};
    if (yeni && !u.urun_kodu.trim()) alanHata.kod = "Ürün kodu boş bırakılamaz.";
    if (!u.urun_adi.trim()) alanHata.ad = "Ürün adı boş bırakılamaz.";
    const k = miktarCoz(u.kritik_seviye, u.birim, true);
    if (k.hata) alanHata.kritik = k.hata;
    if (Object.keys(alanHata).length) return ciz();
    const b = document.getElementById("u-kaydet");
    b.disabled = true; b.innerHTML = '<span class="donen"></span> Kaydediliyor…';
    try {
      const r = await api.rpc("urun_kaydet", { p_urun_id: yeni ? null : u.urun_id, p_urun_kodu: u.urun_kodu, p_urun_adi: u.urun_adi, p_birim: u.birim, p_kritik_seviye: k.deger });
      if (!r.ok) { hata = r.mesaj; if (r.kod === "MUKERRER_KOD") alanHata.kod = r.mesaj; return ciz(); }
      bildir(r.mesaj);
      durum.urunOnbellek = null;
      git("urunler");
    } catch (e) {
      if (e instanceof api.OturumHatasi) return hataGoster(e);
      hata = e instanceof api.BaglantiHatasi ? "Bağlantı kesildi. Kayıt yapılmadıysa yeniden kaydedin; aynı kod iki kez açılamaz." : e.message;
      ciz();
    }
  };
  ciz();
}

// =====================================================================
// Başlat
// =====================================================================
function baglantiSeridi() { document.getElementById("baglanti-seridi").hidden = navigator.onLine; }
window.addEventListener("online", baglantiSeridi);
window.addEventListener("offline", baglantiSeridi);
window.addEventListener("hashchange", yonlendir);

async function basla() {
  baglantiSeridi();
  if ("serviceWorker" in navigator && location.protocol === "https:") {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
  if (api.ayarlarTamam() && api.oturumVarMi()) {
    try {
      const r = await api.rpc("oturum");
      if (r.ok) durum.oturum = r;
      else { await api.cikisYap(); return girisEkrani(r.mesaj); }
    } catch (e) {
      if (e instanceof api.BaglantiHatasi) return hataGoster(e, basla);
      await api.cikisYap();
    }
  }
  yonlendir();
}
basla();
