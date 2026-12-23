// Service worker uPVC Master POS.
// Aturan keselamatan: hanya menyentuh permintaan GET ke asal yang sama (situs ini).
// Semua permintaan ke Supabase (data, login) dan font Google dilewatkan apa adanya,
// tidak pernah disimpan, sehingga data toko & sesi login tidak masuk cache.
const VERSION = "v1";
const STATIC_CACHE = `upvc-static-${VERSION}`;
const PAGE_CACHE = `upvc-pages-${VERSION}`;
const OFFLINE_URL = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(PAGE_CACHE)
      .then((c) => c.addAll([OFFLINE_URL, "/icon-192.png"]))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("upvc-") && k !== STATIC_CACHE && k !== PAGE_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Supabase, font, dll: jangan disentuh
  if (url.pathname === "/sw.js") return;

  // Halaman: ambil dari jaringan dulu (selalu versi terbaru); offline -> salinan terakhir / halaman offline
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(PAGE_CACHE).then((c) => c.put("/", copy));
          }
          return res;
        })
        .catch(async () => (await caches.match("/")) || (await caches.match(OFFLINE_URL)))
    );
    return;
  }

  // Berkas statis ber-hash (/_next/static) dan ikon: cache dulu, aman karena nama berkas berubah tiap build
  if (url.pathname.startsWith("/_next/static/") || /^\/(icon-|apple-touch-icon)/.test(url.pathname)) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(STATIC_CACHE).then((c) => c.put(req, copy));
            }
            return res;
          })
      )
    );
  }
});
