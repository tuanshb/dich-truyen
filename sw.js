// Service worker: cài app, mở nhanh và dùng được khi mất mạng.
// - Dịch truyện dùng trang và script của lần cài thành công gần nhất.
// - Các trang khác ưu tiên mạng và dùng bản đã lưu khi chậm hoặc ngoại tuyến.
// - Ảnh bìa (data/covers/): có trong bộ nhớ thì dùng luôn, không hỏi mạng (tên ảnh có ?v=<hash> nên bìa đổi sẽ tự tải lại).
// Các lệnh gọi API và proxy là cross-origin nên không bao giờ bị cache ở đây.
const CACHE = "dich-truyen-v41";
const COVERS = "covers-v1";
const FONTS = "fonts-v1";
const MAX_COVERS = 500;
const SHELL = ["./", "index.html", "dich-truyen.html", "book-input.js", "book-profile.js", "book-profile-ui.js", "translation-memory.js", "api-ops.js", "api-ops-ui.js", "epub-check.js", "epub-publish.js", "review-engine.js", "review-panel.js", "hanviet/hanviet.js", "translation/storage.js", "translation/state.js", "translation/text.js", "translation/terminology.js", "translation/dictionary.js", "translation/api.js", "translation/prompt.js", "translation/translate.js", "translation/export.js", "translation/glossary-scan.js", "translation/queue.js", "translation/qa.js", "translation/segments.js", "translation/progress.js", "translation/run.js", "translation/epub.js", "translation/workspace.js", "translation/settings.js", "translation/new-book.js", "translation/backup.js", "translation/editor-input.js", "translation/editor-tools.js", "translation/editor-review.js", "translation/editor-ui.js", "translation/tabs.js", "translation/field-controls.js", "hanviet/chars.json", "hanviet/words.json", "reader.html", "cao-truyen.html", "bien-tap.html", "bien-tap/app.js", "bien-tap/editor.js", "bien-tap/file.js", "bien-tap/store.js", "bien-tap/search.js", "bien-tap/bookmarks.js", "bien-tap/nav.js", "bien-tap/diff-worker.js", "bien-tap/autofix/syllable.js", "bien-tap/autofix/rules.js", "bien-tap/autofix/afx.js", "bien-tap/autofix/panel.js", "bien-tap/autofix/worker.js", "bien-tap/autofix/dict.js", "bien-tap/autofix/dict/freq.txt", "bien-tap/autofix/dict/words.txt", "bien-tap/autofix/dict/en-telex.txt", "bien-tap/ai/client.js", "bien-tap/ai/job.js", "bien-tap/ai/ui.js", "bien-tap/bien-tap.css", "bien-tap/vendor/codemirror.js", "manifest.webmanifest", "icon.svg", "cover-template.jpg", "icon-192.png", "icon-512.png", "apple-touch-icon.png"];

// Cài đồng bộ trang Dịch và các script. Cache.addAll hủy cả nhóm nếu một tệp lỗi.
const CORE = SHELL.filter(path => path === "dich-truyen.html" || path.startsWith("translation/") ||
  path === "hanviet/hanviet.js" || /^[^/]+\.js$/.test(path));
const CORE_URLS = new Set(CORE.map(path => new URL(path, self.location.href).href));

self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(CORE.map(path => new Request(path, { cache: "reload" })));
    await Promise.all(SHELL.filter(path => !CORE.includes(path)).map(path => c.add(path).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter(k => /^dich-truyen-v\d+$/.test(k) && k !== CACHE).map(k => caches.delete(k))))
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

// Báo cho trang biết khi bản vừa tải từ mạng khác bản đã lưu (trang đang hiện bản cũ vì mạng chậm).
const tagOf = (r) => r && (r.headers.get("etag") || r.headers.get("last-modified") || "");
async function tellNew(req, res) {
  const old = await caches.match(req);
  if (old && tagOf(old) && tagOf(res) && tagOf(old) !== tagOf(res)) {
    const cs = await self.clients.matchAll({ includeUncontrolled: true });
    cs.forEach((c) => c.postMessage({ type: "app-update", url: req.url }));
  }
}

function netFirst(req) {
  let usedCache = false;
  const net = fetch(req, { cache: "no-cache" }).then(async (res) => {
    if (!res.ok && req.destination === "script") {
      const hit = await caches.match(req);
      if (hit) return hit;
    }
    if (res.ok) {
      const copy = res.clone();
      (usedCache && req.mode === "navigate" ? tellNew(req, res) : Promise.resolve()).catch(() => {})
        .then(() => caches.open(CACHE)).then((c) => c.put(req, copy));
    }
    return res;
  });
  net.catch(() => {}); // tránh báo lỗi khi mạng hỏng sau khi đã trả bản đã lưu
  // Trang chính (điều hướng) chờ mạng lâu hơn để ít khi mở nhầm bản cũ; quá hạn thì mở bản đã lưu và báo khi bản mới về
  const wait = req.mode === "navigate" ? 6000 : 3000;
  const slow = new Promise((ok) => setTimeout(() => ok(null), wait)).then(() => caches.match(req)).then((hit) => { if (hit) usedCache = true; return hit; });
  return Promise.race([net, slow])
    .then((r) => r || net)
    .catch(() => caches.match(req).then((hit) => hit || (req.mode === "navigate" ? caches.match("./") : Response.error())));
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // Một trang và các script đi cùng phải thuộc cùng lần cài, kể cả khi máy chủ đang cập nhật.
  if (CORE_URLS.has(url.href)) {
    e.respondWith(caches.match(req, {cacheName: CACHE}).then(hit => hit || netFirst(req)));
    return;
  }
  if (url.pathname.includes("/data/covers/")) { e.respondWith(coverFirst(req)); return; }
  if (url.pathname.includes("/fonts/")) { e.respondWith(fontFirst(req)); return; }
  e.respondWith(netFirst(req));
});
