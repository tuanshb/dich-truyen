// Service worker: cài app, mở nhanh và dùng được khi mất mạng.
// - Trang và dữ liệu: ưu tiên mạng (để bản mới hiện ngay), nhưng quá 3 giây thì mở bản đã lưu cho nhanh.
// - Ảnh bìa (data/covers/): có trong bộ nhớ thì dùng luôn, không hỏi mạng (tên ảnh có ?v=<hash> nên bìa đổi sẽ tự tải lại).
// Các lệnh gọi API và proxy là cross-origin nên không bao giờ bị cache ở đây.
const CACHE = "dich-truyen-v16";
const COVERS = "covers-v1";
const FONTS = "fonts-v1";
const MAX_COVERS = 500;
const SHELL = ["./", "index.html", "dich-truyen.html", "reader.html", "cao-truyen.html", "manifest.webmanifest", "icon.svg", "cover-template.jpg", "icon-192.png", "icon-512.png", "apple-touch-icon.png"];

self.addEventListener("install", (e) => {
  // Cache từng file riêng, thiếu một file không làm hỏng cả quá trình cài.
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(SHELL.map((u) => c.add(u).catch(() => {})))));
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== COVERS && k !== FONTS).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function coverFirst(req) {
  const c = await caches.open(COVERS);
  const hit = await c.match(req);
  if (hit) return hit;
  try {
    const res = await fetch(req);
    if (res.ok) {
      c.put(req, res.clone());
      c.keys().then((ks) => { if (ks.length > MAX_COVERS) ks.slice(0, ks.length - MAX_COVERS).forEach((k) => c.delete(k)); });
    }
    return res;
  } catch (e) {
    return Response.error();
  }
}

async function fontFirst(req) { // phông chữ ít thay đổi: có trong bộ nhớ thì dùng luôn
  const c = await caches.open(FONTS), hit = await c.match(req);
  if (hit) return hit;
  try { const res = await fetch(req); if (res.ok) c.put(req, res.clone()); return res; } catch (e) { return Response.error(); }
}

function netFirst(req) {
  const net = fetch(req, { cache: "no-cache" }).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
    return res;
  });
  net.catch(() => {}); // tránh báo lỗi khi mạng hỏng sau khi đã trả bản đã lưu
  const slow = new Promise((ok) => setTimeout(() => ok(null), 3000)).then(() => caches.match(req));
  return Promise.race([net, slow])
    .then((r) => r || net)
    .catch(() => caches.match(req).then((hit) => hit || caches.match("./")));
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.includes("/data/covers/")) { e.respondWith(coverFirst(req)); return; }
  if (url.pathname.includes("/fonts/")) { e.respondWith(fontFirst(req)); return; }
  e.respondWith(netFirst(req));
});
