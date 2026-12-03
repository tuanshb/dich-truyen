// Đồng bộ thư mục Dropbox -> data/library.json + data/covers/*
// Chạy: node scripts/sync-dropbox.mjs   (Node 20+, cần: jszip, fast-xml-parser)
import fs from "node:fs/promises";
import path from "node:path";
import JSZip from "jszip";
import { XMLParser } from "fast-xml-parser";

// Ảnh bìa thu nhỏ (WebP) giúp trang tải nhanh hơn nhiều. Thiếu thư viện sharp thì bỏ qua, website dùng ảnh gốc.
let sharp = null;
try { sharp = (await import("sharp")).default; }
catch { console.warn("Chưa cài sharp: bỏ qua tạo ảnh bìa thu nhỏ (npm install sharp)."); }

const { DROPBOX_APP_KEY, DROPBOX_APP_SECRET, DROPBOX_REFRESH_TOKEN, DROPBOX_FOLDER = "" } = process.env;
for (const k of ["DROPBOX_APP_KEY", "DROPBOX_APP_SECRET", "DROPBOX_REFRESH_TOKEN"]) {
  if (!process.env[k]) { console.error(`Thiếu biến môi trường ${k}`); process.exit(1); }
}

const DATA = "data";
const COVERS = path.join(DATA, "covers");
const STATE = path.join(DATA, "books-state.json");   // dữ liệu thô, dùng để so sánh lần sau
const OUT = path.join(DATA, "library.json");         // file website đọc
const OVERRIDES = path.join(DATA, "overrides.json"); // bạn sửa tay: status, genres, bilingual, title...
const EXTS = new Set([".epub", ".pdf", ".mobi", ".azw3"]);

/* ---------- Dropbox ---------- */
let token = "";
async function refreshToken() {
  const r = await fetch("https://api.dropbox.com/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token", refresh_token: DROPBOX_REFRESH_TOKEN,
      client_id: DROPBOX_APP_KEY, client_secret: DROPBOX_APP_SECRET,
    }),
  });
  if (!r.ok) throw new Error("Không đổi được access token: " + (await r.text()));
  token = (await r.json()).access_token;
}
async function rpc(endpoint, body) {
  const r = await fetch("https://api.dropboxapi.com/2/" + endpoint, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok) {
    const t = await r.text();
    const e = new Error(`${endpoint} ${r.status}: ${t}`);
    e.status = r.status; e.body = t; throw e;
  }
  return r.json();
}
async function diagnose() {
  // In ra những gì token này nhìn thấy, để chép đúng đường dẫn vào DROPBOX_FOLDER
  const root = await rpc("files/list_folder", { path: "", recursive: false });
  const dirs = root.entries.filter((x) => x[".tag"] === "folder");
  console.error(`Token này thấy ${dirs.length} thư mục ở gốc:`);
  for (const d of dirs) {
    console.error("  " + d.path_display);
    try {
      const sub = await rpc("files/list_folder", { path: d.path_lower, recursive: false });
      for (const c of sub.entries.filter((x) => x[".tag"] === "folder").slice(0, 15)) console.error("    " + c.path_display);
    } catch {}
  }
  const hasApps = dirs.some((d) => d.path_lower === "/apps");
  console.error(hasApps
    ? "=> Có thư mục /Apps ở gốc: đây là token Full Dropbox, đường dẫn tính từ gốc Dropbox (ví dụ /Apps/ebLibrary/TênThưMục)."
    : "=> Không có thư mục /Apps ở gốc: đây có thể là token App folder, đường dẫn tính từ BÊN TRONG thư mục app (ví dụ /TênThưMục).");
}
async function listFiles() {
  // DROPBOX_FOLDER có thể chứa nhiều thư mục, ngăn cách bằng dấu |  (ví dụ: /Khác|/Trinh thám). Rỗng = quét từ gốc.
  const folders = DROPBOX_FOLDER.split("|").map((x) => x.trim()).filter(Boolean);
  if (!folders.length) folders.push("");
  const byId = new Map();
  for (const folder of folders) {
    console.log(`Đang quét thư mục: "${folder}" (rỗng = gốc)`);
    let res;
    try {
      res = await rpc("files/list_folder", { path: folder, recursive: true, limit: 2000 });
    } catch (e) {
      if (e.body?.includes("not_found")) { console.error(`Không tìm thấy "${folder}".`); await diagnose(); }
      throw e;
    }
    const all = [...res.entries];
    while (res.has_more) {
      res = await rpc("files/list_folder/continue", { cursor: res.cursor });
      all.push(...res.entries);
    }
    for (const e of all) {
      if (e[".tag"] === "file" && EXTS.has(path.extname(e.name).toLowerCase())) byId.set(e.id, e);
    }
  }
  return [...byId.values()];
}
async function download(id) {
  const r = await fetch("https://content.dropboxapi.com/2/files/download", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Dropbox-API-Arg": JSON.stringify({ path: id }) },
  });
  if (!r.ok) throw new Error(`download ${id} ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}
async function sharedLink(id) {
  let url;
  try {
    url = (await rpc("sharing/create_shared_link_with_settings", { path: id })).url;
  } catch (e) {
    if (e.status === 409 && e.body.includes("shared_link_already_exists")) {
      url = (await rpc("sharing/list_shared_links", { path: id, direct_only: true })).links?.[0]?.url;
    } else throw e;
  }
  if (!url) return "";
  const u = new URL(url); u.searchParams.set("dl", "1"); // dl=1: tải thẳng file
  return u.toString();
}

/* ---------- EPUB ---------- */
const xp = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_", removeNSPrefix: true });
const arr = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
const txt = (x) => (x == null ? "" : typeof x === "object" ? String(x["#text"] ?? "") : String(x));
const stripHtml = (s) =>
  s.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<")
   .replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
const extOfMime = (m = "") =>
  ({ "image/jpeg": "jpg", "image/png": "png", "image/gif": "gif", "image/webp": "webp", "image/svg+xml": "svg" })[m] || "jpg";

async function readEpub(buf) {
  const zip = await JSZip.loadAsync(buf);
  const container = xp.parse(await zip.file("META-INF/container.xml").async("string"));
  const opfPath = arr(container.container.rootfiles.rootfile)[0]["@_full-path"];
  const opf = xp.parse(await zip.file(opfPath).async("string")).package;
  const md = opf.metadata || {};
  const manifest = arr(opf.manifest?.item);
  const base = path.posix.dirname(opfPath);
  const resolve = (h) => path.posix.normalize(path.posix.join(base === "." ? "" : base, decodeURIComponent(h)));

  // Tìm ảnh bìa: EPUB3 (properties=cover-image) -> EPUB2 (meta name=cover) -> đoán theo id
  let item = manifest.find((i) => String(i["@_properties"] || "").split(" ").includes("cover-image"));
  if (!item) {
    const m = arr(md.meta).find((m) => m["@_name"] === "cover");
    if (m) item = manifest.find((i) => i["@_id"] === m["@_content"]);
  }
  if (!item) item = manifest.find((i) => /cover/i.test(i["@_id"] || "") && /^image\//.test(i["@_media-type"] || ""));
  let cover = null;
  if (item) {
    const f = zip.file(resolve(item["@_href"]));
    if (f) cover = { data: await f.async("nodebuffer"), ext: extOfMime(item["@_media-type"]) };
  }

  // Tách người dịch khỏi tác giả; đọc lại dữ liệu làm giàu mà thư viện ghi vào EPUB (meta name="library:enrich")
  const isTr = (c) => /\((dịch|dich|translator|trans\.?)\)|translator/i.test(txt(c)) || c?.["@_role"] === "trl";
  const creators = arr(md.creator);
  const authors = creators.filter((c) => !isTr(c)).map(txt).filter(Boolean);
  const translator = creators.filter(isTr).map((c) => txt(c).replace(/\s*\([^)]*\)\s*/g, "").trim()).filter(Boolean).join("; ");
  let enrich;
  try { const em = arr(md.meta).find((x) => x["@_name"] === "library:enrich"); if (em) enrich = JSON.parse(em["@_content"]); } catch {}
  const year = txt(arr(md.date)[0]).match(/\d{4}/)?.[0] || "";
  return {
    title: arr(md.title).map(txt).filter(Boolean)[0] || "",
    author: (authors.length ? authors : creators.map(txt).filter(Boolean)).join("; "), translator, enrich,
    publisher: txt(arr(md.publisher)[0]),
    year,
    language: txt(arr(md.language)[0]),
    desc: stripHtml(txt(arr(md.description)[0])),
    genres: [...new Set(arr(md.subject).map(txt).filter(Boolean))].slice(0, 30), // thẻ
    chapters: arr(opf.spine?.itemref).length, // gần đúng: gồm cả trang bìa/mục lục
    cover,
  };
}

/* ---------- Chính ---------- */
const readJson = async (p, d) => { try { return JSON.parse(await fs.readFile(p, "utf8")); } catch { return d; } };
const fmtSize = (b) => (b / 1048576).toFixed(1).replace(".", ",") + " MB";
const publicId = (id) => id.replace(/^id:/, "").replace(/[^\w-]/g, "");
const titleFromName = (n) => path.basename(n, path.extname(n)).replace(/[_]+/g, " ").trim();

await fs.mkdir(COVERS, { recursive: true });

const stripQ = (p) => String(p || "").split("?")[0];
const exists = async (p) => { try { await fs.access(p); return true; } catch { return false; } };
// Tạo ảnh bìa nhỏ (240px, cho danh sách) và vừa (520px, cho trang chi tiết); thêm ?v=<hash> để trình duyệt tải lại khi bìa đổi.
async function makeThumbs(list, fresh, sharpLib) {
  for (const rec of list) {
    const src = stripQ(rec.cover);
    if (!src) continue;
    const v = "?v=" + String(rec.hash || "").slice(0, 8);
    if (sharpLib) {
      const tp = path.join(COVERS, `${rec.id}-t.webp`), mp = path.join(COVERS, `${rec.id}-m.webp`);
      try {
        if (fresh.has(rec.id) || !(await exists(tp)) || !(await exists(mp))) {
          const buf = await fs.readFile(src);
          await fs.writeFile(tp, await sharpLib(buf).rotate().resize({ width: 240, withoutEnlargement: true }).webp({ quality: 76 }).toBuffer());
          await fs.writeFile(mp, await sharpLib(buf).rotate().resize({ width: 520, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer());
        }
        rec.thumb = `data/covers/${rec.id}-t.webp` + v;
        rec.med = `data/covers/${rec.id}-m.webp` + v;
      } catch (e) {
        console.warn("  Không tạo được ảnh bìa nhỏ cho", rec.title + ":", e.message);
        delete rec.thumb; delete rec.med;
      }
    }
    rec.cover = src + v;
  }
}
const fresh = new Set(); // sách vừa được xử lý lại trong lần chạy này

await refreshToken();
const files = await listFiles();
console.log(`Dropbox: ${files.length} file sách`);

const prev = new Map((await readJson(STATE, [])).map((b) => [b.dropboxId, b]));
const overrides = await readJson(OVERRIDES, {});
const next = [];

for (const f of files) {
  const id = publicId(f.id);
  const old = prev.get(f.id);
  let rec;
  if (old && old.hash === f.content_hash) {
    rec = { ...old }; // file không đổi -> giữ nguyên, không tải lại (kể cả khi chỉ đổi tên/di chuyển)
  } else {
    console.log("Xử lý:", f.path_display);
    fresh.add(id);
    rec = {
      id, dropboxId: f.id, hash: f.content_hash, title: titleFromName(f.name), original: "", author: "Chưa rõ",
      desc: "", genres: [], chapters: 0, status: "Hoàn thành", cover: "",
    };
    if (path.extname(f.name).toLowerCase() === ".epub") {
      try {
        const m = await readEpub(await download(f.id));
        if (m.title) rec.title = m.title;
        if (m.author) rec.author = m.author;
        if (m.enrich) rec.enrich = m.enrich;
        if (m.translator) rec.translator = m.translator;
        Object.assign(rec, { desc: m.desc, genres: m.genres, chapters: m.chapters, publisher: m.publisher, year: m.year, language: m.language });
        if (m.cover) {
          const rel = `covers/${id}.${m.cover.ext}`;
          await fs.writeFile(path.join(DATA, rel), m.cover.data);
          rec.cover = "data/" + rel;
        }
      } catch (e) {
        console.warn("  Không đọc được EPUB:", e.message);
      }
    }
  }
  rec.path = f.path_display;
  rec.format = path.extname(f.name).slice(1).toUpperCase();
  rec.size = fmtSize(f.size);
  rec.uploaded = f.server_modified.slice(0, 10);
  if (!rec.downloadUrl) {
    try { rec.downloadUrl = await sharedLink(f.id); }
    catch (e) { console.warn("  Không tạo được link tải:", e.message); }
  }
  next.push(rec);
}

// Ảnh bìa nhỏ cho mọi sách (kể cả sách cũ chưa có)
await makeThumbs(next, fresh, sharp);

// Dọn ảnh bìa của sách đã bị xóa
const keep = new Set(next.flatMap((b) => [b.cover, b.thumb, b.med]).map((p) => path.basename(stripQ(p))).filter(Boolean));
for (const name of await fs.readdir(COVERS)) if (!keep.has(name)) await fs.unlink(path.join(COVERS, name));

next.sort((a, b) => b.uploaded.localeCompare(a.uploaded));
await fs.writeFile(STATE, JSON.stringify(next, null, 1));
await fs.writeFile(OUT, JSON.stringify(next.map((b) => ({ ...b, ...(overrides[b.id] || {}) })), null, 1));
console.log(`Xong: ${next.length} sách -> ${OUT}`);
