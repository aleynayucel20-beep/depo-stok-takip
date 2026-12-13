// Uygulama kabuğunu önbelleğe alır (ana ekrana eklenince hızlı açılsın diye).
// Stok verisi ASLA önbellekten verilmez: Supabase istekleri her zaman ağa gider.
const SURUM = "depo-stok-v1";
const KABUK = ["./", "index.html", "css/style.css", "js/app.js", "js/api.js", "js/config.js",
  "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(SURUM).then((c) => c.addAll(KABUK)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== SURUM).map((x) => caches.delete(x))))
    .then(() => self.clients.claim()));
});
// Önce ağ, ağ yoksa önbellek (yalnızca kendi dosyalarımız için)
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request).then((y) => {
      const kopya = y.clone();
      caches.open(SURUM).then((c) => c.put(e.request, kopya));
      return y;
    }).catch(() => caches.match(e.request).then((y) => y || caches.match("index.html")))
  );
});
