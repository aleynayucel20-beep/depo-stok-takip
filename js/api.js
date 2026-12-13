// Supabase ile konuşan küçük istemci (harici kütüphane gerektirmez).
// Kimlik doğrulama: Supabase Auth (GoTrue) · Veri: PostgREST RPC (veritabanı fonksiyonları)

const AYAR = window.DEPO_AYAR || {};
const URL_ = (AYAR.SUPABASE_URL || "").replace(/\/+$/, "");
const ANAHTAR = AYAR.SUPABASE_ANAHTAR || "";
const OTURUM_ANAHTARI = "depo.oturum";
const ZAMAN_ASIMI_MS = 15000;

export class BaglantiHatasi extends Error {
  constructor() { super("Bağlantı kesildi"); this.name = "BaglantiHatasi"; }
}
export class OturumHatasi extends Error {
  constructor(m) { super(m || "Oturumunuz sona erdi, lütfen yeniden giriş yapın."); this.name = "OturumHatasi"; }
}
export class SunucuHatasi extends Error {
  constructor(m) { super(m || "Sunucu hatası"); this.name = "SunucuHatasi"; }
}

export function ayarlarTamam() {
  return /^https?:\/\//.test(URL_) && !URL_.includes("PROJE-KODUNUZ") && ANAHTAR && !ANAHTAR.startsWith("BURAYA");
}

// ---- Oturum saklama (tarayıcı depolaması bazı ortamlarda kapalı olabilir) ----
let bellekOturum = null;
function oturumOku() {
  try { const s = localStorage.getItem(OTURUM_ANAHTARI); if (s) return JSON.parse(s); } catch (_) {}
  return bellekOturum;
}
function oturumYaz(o) {
  bellekOturum = o;
  try { if (o) localStorage.setItem(OTURUM_ANAHTARI, JSON.stringify(o)); else localStorage.removeItem(OTURUM_ANAHTARI); } catch (_) {}
}
export function oturumVarMi() { return !!oturumOku(); }

async function istek(yol, secenek = {}) {
  const kontrol = new AbortController();
  const zamanlayici = setTimeout(() => kontrol.abort(), ZAMAN_ASIMI_MS);
  try {
    return await fetch(URL_ + yol, { ...secenek, signal: kontrol.signal });
  } catch (_) {
    throw new BaglantiHatasi();
  } finally {
    clearTimeout(zamanlayici);
  }
}

async function jsonOku(yanit) {
  const metin = await yanit.text();
  try { return metin ? JSON.parse(metin) : null; } catch (_) { return { message: metin }; }
}

function oturumKaydet(j) {
  oturumYaz({
    access_token: j.access_token,
    refresh_token: j.refresh_token,
    expires_at: Date.now() + (j.expires_in || 3600) * 1000,
  });
}

// QR içeriği: "<KART KODU>.<GİZLİ ANAHTAR>"  →  e-posta: kartkodu@depo.local, şifre: gizli anahtar
export function qrCoz(metin) {
  const t = String(metin || "").trim();
  const i = t.indexOf(".");
  if (i < 1 || i === t.length - 1) return null;
  const kart = t.slice(0, i).trim();
  const gizli = t.slice(i + 1).trim();
  if (!/^[A-Za-z0-9-]{2,40}$/.test(kart)) return null;
  return { kart: kart.toUpperCase(), eposta: kart.toLowerCase() + "@depo.local", sifre: gizli };
}

export async function girisYap(qrMetni) {
  const k = qrCoz(qrMetni);
  if (!k) throw new SunucuHatasi("Kart tanınmadı. QR kodu yeniden okutun.");
  const y = await istek("/auth/v1/token?grant_type=password", {
    method: "POST",
    headers: { apikey: ANAHTAR, "Content-Type": "application/json" },
    body: JSON.stringify({ email: k.eposta, password: k.sifre }),
  });
  const j = await jsonOku(y);
  if (!y.ok) {
    if (y.status === 400 || y.status === 401 || y.status === 422) throw new SunucuHatasi("Kart tanınmadı. Bilgi işlem birimine başvurun.");
    if (y.status === 429) throw new SunucuHatasi("Çok fazla deneme yapıldı. Biraz sonra tekrar deneyin.");
    throw new SunucuHatasi((j && (j.error_description || j.msg || j.message)) || "Giriş yapılamadı.");
  }
  oturumKaydet(j);
}

async function tokenYenile() {
  const o = oturumOku();
  if (!o || !o.refresh_token) throw new OturumHatasi();
  const y = await istek("/auth/v1/token?grant_type=refresh_token", {
    method: "POST",
    headers: { apikey: ANAHTAR, "Content-Type": "application/json" },
    body: JSON.stringify({ refresh_token: o.refresh_token }),
  });
  if (!y.ok) { oturumYaz(null); throw new OturumHatasi(); }
  oturumKaydet(await jsonOku(y));
}

export async function cikisYap() {
  const o = oturumOku();
  oturumYaz(null);
  if (o) {
    try {
      await istek("/auth/v1/logout", { method: "POST", headers: { apikey: ANAHTAR, Authorization: "Bearer " + o.access_token } });
    } catch (_) { /* çevrimdışıyken de yerel oturum kapanır */ }
  }
}

// Veritabanı fonksiyonu çağırır. Sonuç {ok, kod, mesaj, ...} biçimindedir.
export async function rpc(ad, parametreler = {}) {
  let o = oturumOku();
  if (!o) throw new OturumHatasi();
  if (o.expires_at - Date.now() < 60000) { await tokenYenile(); o = oturumOku(); }
  const gonder = (token) => istek("/rest/v1/rpc/" + ad, {
    method: "POST",
    headers: { apikey: ANAHTAR, Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify(parametreler),
  });
  let y = await gonder(o.access_token);
  if (y.status === 401) {
    await tokenYenile();
    y = await gonder(oturumOku().access_token);
  }
  const j = await jsonOku(y);
  if (y.status === 401 || y.status === 403) throw new OturumHatasi();
  if (!y.ok) throw new SunucuHatasi((j && j.message) || "Sunucu hatası (" + y.status + ")");
  return j;
}
