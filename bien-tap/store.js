// Lưu trữ của trình biên tập trong IndexedDB "bientap" (tách khỏi CSDL "dichtruyen" của tab Dịch truyện).
//  docs: mỗi tài liệu đang/đã mở — { id, name, kind: "file"|"book"|"blank", handle?, enc, eol, text, dirty,
//        savedAt, draftAt, fileMtime?, bookId? }. text là bản mới nhất (nháp nếu dirty) để mở lại phiên và khôi phục sau sự cố.
//  baks/bakm: bản sao lưu xoay vòng theo tài liệu — nội dung { id, text } và thông tin { id, docId, at, label, size }.
const DB_NAME = "bientap", VER = 2;
export const BAK_KEEP = 5;
let dbp = null;
function db() {
  if (!dbp) dbp = new Promise((ok, no) => {
    const r = indexedDB.open(DB_NAME, VER);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains("docs")) d.createObjectStore("docs", { keyPath: "id" });
      if (!d.objectStoreNames.contains("baks")) d.createObjectStore("baks", { keyPath: "id", autoIncrement: true });
      if (!d.objectStoreNames.contains("bakm")) d.createObjectStore("bakm", { keyPath: "id" }).createIndex("doc", "docId");
      // Giai đoạn 8 (lớp AI): cache kết quả theo băm, phiên AI (ảnh chụp trạng thái) và nhật ký ghi nối tiếp
      if (!d.objectStoreNames.contains("aicache")) d.createObjectStore("aicache", { keyPath: "h" });
      if (!d.objectStoreNames.contains("jobs")) d.createObjectStore("jobs", { keyPath: "id" }).createIndex("doc", "docKey");
      if (!d.objectStoreNames.contains("journal")) d.createObjectStore("journal", { keyPath: "n", autoIncrement: true }).createIndex("job", "job");
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
  return dbp;
}
async function tx(store, mode, fn) {
  const d = await db();
  return new Promise((ok, no) => {
    const t = d.transaction(store, mode), s = t.objectStore(store);
    let res; const r = fn(s);
    if (r && "onsuccess" in r) r.onsuccess = () => { res = r.result; };
    t.oncomplete = () => ok(res);
    t.onerror = () => no(t.error); t.onabort = () => no(t.error || new Error("Giao dịch bị huỷ (có thể bộ nhớ trình duyệt đã đầy)"));
  });
}
export const newId = () => "d" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const getDoc = (id) => tx("docs", "readonly", (s) => s.get(id));
export const putDoc = (doc) => tx("docs", "readwrite", (s) => s.put(doc));
export const delDoc = (id) => tx("docs", "readwrite", (s) => s.delete(id));
export const allDocsMeta = async () => (await tx("docs", "readonly", (s) => s.getAll())).map(({ text, ...m }) => ({ ...m, size: text ? text.length : 0 }));

// Thêm một bản sao lưu và chỉ giữ BAK_KEEP bản mới nhất của tài liệu đó.
// Nội dung (baks) và thông tin (bakm) để riêng, để liệt kê không phải đọc cả văn bản lớn.
export async function addBak(docId, text, label) {
  const id = await tx("baks", "readwrite", (s) => s.add({ text }));
  await tx("bakm", "readwrite", (s) => s.put({ id, docId, at: Date.now(), label, size: text.length }));
  const list = await listBaks(docId);
  for (const b of list.slice(BAK_KEEP)) await delBak(b.id);
}
async function delBak(id) { await tx("baks", "readwrite", (s) => s.delete(id)); await tx("bakm", "readwrite", (s) => s.delete(id)); }
// Danh sách bản sao lưu, mới nhất trước (không kèm nội dung).
export async function listBaks(docId) {
  const list = (await tx("bakm", "readonly", (s) => s.index("doc").getAll(docId))) || [];
  return list.sort((a, b) => b.at - a.at || b.id - a.id);
}
export async function getBakText(id) { const b = await tx("baks", "readonly", (s) => s.get(id)); return b ? b.text : null; }
export async function delBaksOf(docId) { for (const b of await listBaks(docId)) await delBak(b.id); }

/* ---------- Lớp AI ---------- */
export const cacheGet = (h) => tx("aicache", "readonly", (s) => s.get(h));
export const cachePut = (h, issues) => tx("aicache", "readwrite", (s) => s.put({ h, issues, at: Date.now() }));
export const jobGet = (id) => tx("jobs", "readonly", (s) => s.get(id));
export const jobPut = (job) => tx("jobs", "readwrite", (s) => s.put(job));
export const jobsOfDoc = (docKey) => tx("jobs", "readonly", (s) => s.index("doc").getAll(docKey));
export const allJobs = () => tx("jobs", "readonly", (s) => s.getAll());
// Ghi một sự kiện nhật ký (không chứa nội dung văn bản hay khoá đầy đủ)
export const jrnAdd = (ev) => tx("journal", "readwrite", (s) => s.add(ev));
export const jrnOf = (job) => tx("journal", "readonly", (s) => s.index("job").getAll(job));
export async function jobDel(id) {
  await tx("jobs", "readwrite", (s) => s.delete(id));
  const d = await db();
  await new Promise((ok, no) => {
    const t = d.transaction("journal", "readwrite"), r = t.objectStore("journal").index("job").openKeyCursor(IDBKeyRange.only(id));
    r.onsuccess = () => { const c = r.result; if (c) { t.objectStore("journal").delete(c.primaryKey); c.continue(); } };
    t.oncomplete = ok; t.onerror = () => no(t.error);
  });
}
