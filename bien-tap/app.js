// Trình biên tập — giai đoạn 1–2: khung, 2 panel, toolbar, thanh trạng thái, đi đến dòng,
// mở/lưu (giữ encoding, CRLF/LF), nháp tự động, bản sao lưu xoay vòng, nhớ phiên, khôi phục sau sự cố,
// phát hiện file bị sửa bên ngoài, mở truyện từ tab Dịch truyện.
import { EditorView, EditorSelection } from "./vendor/codemirror.js";
import { openFind, replaceAllWith, savedList, hooks as findHooks } from "./search.js";
import { createEditor, countText } from "./editor.js";
import { pickFile, readFile, saveFile, canWriteBack } from "./file.js";
import * as store from "./store.js";
import * as bm from "./bookmarks.js";

const $ = (s, r = document) => r.querySelector(s);
const PREF_KEY = "bientap:prefs", SESS_KEY = "bientap:session";
const COARSE = matchMedia("(pointer:coarse)").matches;
const LIGHT_MB = COARSE ? 15 : 50; // từ ngưỡng này bật chế độ nhẹ
const DRAFT_MS = 5000, DOC_KEEP = 20;
const ENCS = ["UTF-8", "UTF-8 BOM", "UTF-16 LE", "UTF-16 BE"];

const prefs = Object.assign({ split: true, ratio: 50, wrap: true, fs: 16, theme: "dark" }, safeJSON(localStorage.getItem(PREF_KEY)));
function safeJSON(s) { try { return JSON.parse(s) || {}; } catch (e) { return {}; } }
const savePrefs = () => { try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch (e) { /* bộ nhớ đầy */ } };

let toastT = 0;
function toast(msg, ms = 3500) { const t = $("#toast"); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), ms); }
const fmt = (n) => n.toLocaleString("vi-VN");
const hhmm = (t) => new Date(t).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" });
const kchars = (n) => (n < 1000 ? fmt(n) + " ký tự" : fmt(Math.round(n / 1000)) + " nghìn ký tự");
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

/* ---------- Bookmark: lưu theo tài liệu (tên file, hoặc truyện) trong localStorage ---------- */
const BM_KEY = "bientap:bookmarks";
const bmAll = () => { const j = safeJSON(localStorage.getItem(BM_KEY)); return j.schemaVersion === 1 ? j.data || {} : {}; };
const bmKeyOf = (p) => (p.kind === "file" ? "f:" + p.name.toLowerCase() : p.kind === "book" ? "b:" + p.bookId + ":" + p.name : p.docId ? "d:" + p.docId : "");
function bmSave(p) {
  const k = bmKeyOf(p); if (!k) return;
  const all = bmAll(), list = [...bm.serialize(p.ed.view.state), ...(p.orphans || [])];
  if (list.length) all[k] = list; else delete all[k];
  try { localStorage.setItem(BM_KEY, JSON.stringify({ schemaVersion: 1, data: all })); } catch (e) { /* đầy */ }
}
function bmRestore(p) { const k = bmKeyOf(p); p.orphans = k ? bm.restore(p.ed.view, bmAll()[k]) : []; if (p.orphans.length) toast(`${p.orphans.length} bookmark không khớp được dòng nào (file đã đổi). Xem trong danh sách bookmark.`, 5000); }
bm.hooks.toast = (m) => toast(m);
bm.hooks.onChange = (view) => { const p = panes.find((q) => q.ed.view === view); if (!p) return; clearTimeout(p.bmT); p.bmT = setTimeout(() => bmSave(p), 700); };

/* ---------- Panel ---------- */
const blankMeta = () => ({ docId: null, name: "", kind: "blank", handle: null, enc: "UTF-8", eol: "LF", mixed: false, dirty: false, light: false, fileMtime: 0, bookId: null });
const panes = [1, 2].map((n) => {
  const el = $("#pane" + n);
  const p = { n, el, ...blankMeta(), counts: null, countT: 0, draftT: 0 };
  p.ed = createEditor($(".host", el), {
    onUpdate: (u) => {
      if (u.docChanged) {
        if (!p.dirty) { p.dirty = true; paintHeader(p); }
        p.counts = null; scheduleCount(p); scheduleDraft(p);
      }
      if (u.docChanged || u.selectionSet || u.focusChanged) { if (p === active) paintStatus(); }
      if (u.selectionSet || u.viewportChanged) scheduleSession();
    },
    onFocus: () => setActive(p),
    keys: [
      { key: "Mod-g", run: () => { openGoto(); return true; } },
      { key: "Mod-s", run: () => { save(); return true; } },
      { key: "Mod-o", run: () => { open(); return true; } },
    ],
  });
  el.addEventListener("pointerdown", () => setActive(p));
  return p;
});
let active = panes[0];

function setActive(p) {
  if (active === p) return;
  active = p;
  panes.forEach((q) => q.el.classList.toggle("active", q === p));
  $("[data-cmd=lock]").setAttribute("aria-checked", String(p.ed.readOnly));
  paintStatus(); scheduleSession();
}

function paintHeader(p) {
  const fn = $(".fn", p.el);
  fn.textContent = p.name || "Chưa có file";
  fn.title = p.name ? p.name + (p.kind === "book" ? " (từ tab Dịch truyện)" : p.handle ? "" : " (lưu bằng cách tải về)") : "";
  $(".dirty", p.el).hidden = !p.dirty;
  $(".lk", p.el).hidden = !p.ed.readOnly;
  $(".cls", p.el).hidden = !p.docId && !p.name;
}

/* ---------- Đếm từ: chạy chậm sau khi ngừng gõ; tắt ở chế độ nhẹ ---------- */
function scheduleCount(p) {
  clearTimeout(p.countT);
  if (p.light) return;
  const big = p.ed.view.state.doc.length > 3e6;
  p.countT = setTimeout(() => {
    const go = () => { p.counts = countText(p.ed.view.state.doc); if (p === active) paintStatus(); };
    window.requestIdleCallback ? requestIdleCallback(go, { timeout: 2000 }) : go();
  }, big ? 1500 : 400);
}

function paintStatus() {
  const p = active, st = p.ed.view.state, doc = st.doc, sel = st.selection.main;
  const line = doc.lineAt(sel.head), col = sel.head - line.from + 1;
  const parts = [
    `<span>Dòng <b class="cur">${fmt(line.number)}</b>, cột <b>${fmt(col)}</b></span>`,
    `<span><b>${fmt(doc.lines)}</b> dòng</span>`,
    p.light ? `<span title="Chế độ nhẹ cho file lớn: tắt wrap và đếm từ">Chế độ nhẹ</span>` : (p.counts ? `<span><b>${fmt(p.counts.words)}</b> từ · <b>${fmt(p.counts.chars)}</b> ký tự</span>` : `<span>Đang đếm…</span>`),
  ];
  if (!sel.empty) {
    const t = st.sliceDoc(sel.from, sel.to);
    parts.push(`<span>Đang chọn <b>${fmt((t.match(/\S+/g) || []).length)}</b> từ · <b>${fmt(t.replace(/\n/g, "").length)}</b> ký tự</span>`);
  }
  parts.push(`<button class="sbb" data-sb="enc" title="Bấm để đổi encoding khi lưu">${p.enc}</button>`,
    `<button class="sbb" data-sb="eol" title="${p.mixed ? "File gốc lẫn lộn CRLF và LF; khi lưu sẽ thống nhất. " : ""}Bấm để đổi kiểu xuống dòng khi lưu">${p.eol}${p.mixed ? "*" : ""}</button>`);
  parts.push(`<span>${p.ed.readOnly ? "Chỉ đọc · " : ""}${p.dirty ? "Chưa lưu · có nháp tự động" : p.name ? "Đã lưu" : "Tài liệu trống"}</span>`);
  $("#sb").innerHTML = parts.join("");
}
$("#sb").addEventListener("click", (e) => {
  const b = e.target.closest("[data-sb]"); if (!b) return;
  const p = active;
  if (b.dataset.sb === "enc") p.enc = ENCS[(ENCS.indexOf(p.enc) + 1) % ENCS.length] || "UTF-8";
  else { p.eol = p.eol === "CRLF" ? "LF" : "CRLF"; p.mixed = false; }
  p.dirty = true; paintHeader(p); paintStatus(); scheduleDraft(p);
  toast(b.dataset.sb === "enc" ? `Khi lưu sẽ dùng ${p.enc}` : `Khi lưu sẽ dùng xuống dòng ${p.eol}`);
});

/* ---------- Tài liệu: tạo, nháp, lưu, sao lưu ---------- */
const metaOf = (p, extra) => ({ id: p.docId, name: p.name, kind: p.kind, handle: p.handle, enc: p.enc, eol: p.eol, mixed: p.mixed, dirty: p.dirty, fileMtime: p.fileMtime, bookId: p.bookId, ...extra });

// Nạp văn bản vào panel như một tài liệu mới (lưu bản gốc làm bản sao lưu đầu tiên)
async function openDoc(p, { text, name, kind, handle = null, enc = "UTF-8", eol = "LF", mixed = false, fileMtime = 0, bookId = null, size = text.length }) {
  p.light = size / 1048576 >= LIGHT_MB;
  p.ed.load(text);
  p.ed.setWrap(p.light ? false : prefs.wrap);
  Object.assign(p, { docId: store.newId(), name, kind, handle, enc, eol, mixed, fileMtime, bookId, dirty: false, counts: null });
  clearTimeout(p.draftT); p.draftT = 0; hideRecover(p); bmRestore(p);
  paintHeader(p); scheduleCount(p); setActive(p); paintStatus(); scheduleSession();
  try {
    await store.putDoc(metaOf(p, { text, savedAt: Date.now(), draftAt: 0 }));
    if (text) await store.addBak(p.docId, text, "Bản gốc khi mở");
    pruneDocs();
  } catch (e) { toast("Không ghi được vào bộ nhớ trình duyệt (có thể đã đầy): " + (e.message || e), 6000); }
}

function scheduleDraft(p) {
  clearTimeout(p.draftT);
  if (!p.docId) p.docId = store.newId();
  p.draftT = setTimeout(() => writeDraft(p), p.light ? DRAFT_MS * 3 : DRAFT_MS);
}
async function writeDraft(p) {
  clearTimeout(p.draftT); p.draftT = 0;
  if (!p.docId) return;
  try { const old = await store.getDoc(p.docId); await store.putDoc(metaOf(p, { text: p.ed.view.state.doc.toString(), savedAt: old ? old.savedAt : 0, draftAt: Date.now() })); scheduleSession(); }
  catch (e) { toast("Không lưu được nháp: " + (e.message || e), 6000); }
}

async function loadInto(p, file, handle) {
  toast(`Đang mở ${file.name}…`, 60000);
  await new Promise((r) => setTimeout(r, 30)); // cho thông báo kịp hiện
  const t0 = performance.now();
  const r = await readFile(file);
  await openDoc(p, { text: r.text, name: file.name, kind: "file", handle, enc: r.enc, eol: r.eol, mixed: r.mixed, fileMtime: file.lastModified, size: file.size });
  p.ed.view.focus();
  toast(`Đã mở ${file.name} (${(file.size / 1048576).toFixed(1)} MB, ${fmt(p.ed.view.state.doc.lines)} dòng, ${Math.round(performance.now() - t0)} ms)${p.light ? " · chế độ nhẹ" : ""}${r.enc !== "UTF-8" ? " · " + r.enc : ""}`);
}

const confirmDiscard = (p) => !p.dirty || confirm(`Panel ${p.n} có thay đổi chưa lưu (${p.name || "tài liệu trống"}). Bản nháp vẫn nằm trong "Tài liệu gần đây". Mở tài liệu khác?`);
async function open() {
  const p = active;
  if (!confirmDiscard(p)) return;
  try { const r = await pickFile($("#fileIn")); if (r) await loadInto(p, r.file, r.handle); }
  catch (e) { toast("Không mở được file: " + (e.message || e)); }
}

async function save() {
  const p = active;
  try {
    const text = p.ed.view.state.doc.toString();
    const r = await saveFile(text, { name: p.name || "van-ban.txt", handle: p.handle, enc: p.enc, eol: p.eol });
    const changedEnc = r.enc !== p.enc;
    p.enc = r.enc; p.mixed = false; p.dirty = false; if (!p.name) p.name = "van-ban.txt";
    if (r.how === "write") { try { p.fileMtime = (await p.handle.getFile()).lastModified; } catch (e) { /* bỏ qua */ } }
    clearTimeout(p.draftT); p.draftT = 0;
    if (!p.docId) p.docId = store.newId();
    await store.putDoc(metaOf(p, { text, savedAt: Date.now(), draftAt: 0 }));
    await store.addBak(p.docId, text, r.how === "write" ? "Đã lưu" : "Đã tải về");
    hideRecover(p); paintHeader(p); paintStatus();
    toast((r.how === "write" ? "Đã lưu vào " + p.name : "Đã tải về " + p.name + (canWriteBack ? "" : " (trình duyệt này không cho ghi đè file gốc)")) + (changedEnc ? " · lưu dạng UTF-8" : ""));
  } catch (e) { toast("Không lưu được: " + (e.message || e)); }
}

// Giữ tối đa DOC_KEEP tài liệu trong bộ nhớ (bỏ tài liệu cũ nhất không nằm trong panel và không có nháp chưa lưu)
const lastAt = (d) => Math.max(d.savedAt || 0, d.draftAt || 0);
async function pruneDocs() {
  const list = (await store.allDocsMeta()).sort((a, b) => lastAt(b) - lastAt(a));
  const inPane = new Set(panes.map((p) => p.docId));
  for (const d of list.slice(DOC_KEEP)) if (!inPane.has(d.id) && !d.dirty) { await store.delDoc(d.id); await store.delBaksOf(d.id); }
}

/* ---------- Khôi phục nháp sau khi mở lại ---------- */
function showRecover(p, at) {
  hideRecover(p);
  const bar = document.createElement("div");
  bar.className = "rec"; bar.setAttribute("role", "status");
  bar.innerHTML = `<span>Đã khôi phục bản nháp chưa lưu (${hhmm(at)}).</span><button data-rec="keep">Giữ nháp</button><button data-rec="drop">Bỏ nháp</button>`;
  bar.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-rec]"); if (!b) return;
    if (b.dataset.rec === "drop") {
      const last = (await store.listBaks(p.docId))[0];
      const text = last ? await store.getBakText(last.id) : "";
      p.ed.load(text ?? ""); p.dirty = false; clearTimeout(p.draftT); p.draftT = 0; bmRestore(p);
      paintHeader(p); scheduleCount(p); paintStatus();
      await store.putDoc(metaOf(p, { text: text ?? "", savedAt: Date.now(), draftAt: 0 }));
      toast(last ? `Đã quay về bản "${last.label}" lúc ${hhmm(last.at)}` : "Đã bỏ nháp");
    }
    hideRecover(p);
  });
  p.el.insertBefore(bar, $(".host", p.el));
}
function hideRecover(p) { const r = $(".rec", p.el); if (r) r.remove(); }

/* ---------- Phiên làm việc ---------- */
let sessT = 0;
function scheduleSession() { clearTimeout(sessT); sessT = setTimeout(saveSession, 800); }
function saveSession() {
  const s = {
    active: active.n,
    panes: panes.map((p) => {
      const v = p.ed.view;
      let top = 0; try { top = v.lineBlockAtHeight(v.scrollDOM.scrollTop).from; } catch (e) { /* chưa vẽ */ }
      return { docId: p.docId, anchor: v.state.selection.main.head, top, ro: p.ed.readOnly };
    }),
  };
  try { localStorage.setItem(SESS_KEY, JSON.stringify(s)); } catch (e) { /* đầy */ }
}
function applyDoc(p, d) {
  p.light = (d.text || "").length / 1048576 >= LIGHT_MB;
  p.ed.load(d.text || "");
  p.ed.setWrap(p.light ? false : prefs.wrap);
  Object.assign(p, { docId: d.id, name: d.name, kind: d.kind, handle: d.handle || null, enc: d.enc, eol: d.eol, mixed: !!d.mixed, dirty: !!d.dirty, fileMtime: d.fileMtime || 0, bookId: d.bookId || null, counts: null });
  clearTimeout(p.draftT); p.draftT = 0; bmRestore(p);
}
async function restoreSession() {
  const s = safeJSON(localStorage.getItem(SESS_KEY));
  if (!s.panes) return;
  for (let i = 0; i < 2; i++) {
    const ps = s.panes[i], p = panes[i];
    if (!ps || !ps.docId) continue;
    let d; try { d = await store.getDoc(ps.docId); } catch (e) { d = null; }
    if (!d) continue;
    applyDoc(p, d);
    if (ps.ro) p.ed.setReadOnly(true);
    const v = p.ed.view, len = v.state.doc.length;
    v.dispatch({ selection: EditorSelection.cursor(Math.min(ps.anchor || 0, len)), effects: EditorView.scrollIntoView(Math.min(ps.top || 0, len), { y: "start" }) });
    paintHeader(p); scheduleCount(p);
    if (d.dirty) showRecover(p, d.draftAt || Date.now());
  }
  const a = panes[(s.active || 1) - 1]; if (a) { active = null; setActive(a); }
  paintStatus();
}
const flushAll = () => { saveSession(); panes.forEach((p) => { if (p.draftT) writeDraft(p); }); };
addEventListener("pagehide", flushAll);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushAll(); else checkExternal(); });
addEventListener("focus", checkExternal);
// Chỉ cảnh báo khi rời trang mà bản nháp mới nhất chưa kịp ghi
addEventListener("beforeunload", (e) => { if (panes.some((p) => p.draftT)) { flushAll(); e.preventDefault(); e.returnValue = ""; } });

/* ---------- File bị sửa bên ngoài ---------- */
let checking = false;
async function checkExternal() {
  if (checking) return; checking = true;
  try {
    for (const p of panes) {
      if (!p.handle || !p.fileMtime) continue;
      let f; try { if ((await p.handle.queryPermission?.({ mode: "read" })) !== "granted") continue; f = await p.handle.getFile(); } catch (e) { continue; }
      if (f.lastModified <= p.fileMtime + 1000) continue;
      p.fileMtime = f.lastModified;
      const msg = `File "${p.name}" vừa bị sửa bởi chương trình khác.\n\nOK = tải lại bản trên ổ đĩa${p.dirty ? " (bản đang sửa được cất vào Bản sao lưu)" : ""}.\nHuỷ = giữ bản đang mở.`;
      if (confirm(msg)) {
        if (p.dirty) await store.addBak(p.docId, p.ed.view.state.doc.toString(), "Trước khi tải lại");
        const r = await readFile(f);
        p.ed.load(r.text); Object.assign(p, { enc: r.enc, eol: r.eol, mixed: r.mixed, dirty: false }); bmRestore(p);
        clearTimeout(p.draftT); p.draftT = 0;
        await store.putDoc(metaOf(p, { text: r.text, savedAt: Date.now(), draftAt: 0 }));
        paintHeader(p); scheduleCount(p); paintStatus(); toast("Đã tải lại " + p.name);
      } else await store.putDoc(metaOf(p, { text: p.ed.view.state.doc.toString(), savedAt: Date.now(), draftAt: p.dirty ? Date.now() : 0 }));
    }
  } finally { checking = false; }
}

/* ---------- Tài liệu gần đây & bản sao lưu ---------- */
const listDlg = $("#listDlg");
function showList(title, rows, empty) {
  $("#listT").textContent = title;
  const ul = $("#listBody"); ul.innerHTML = rows.length ? "" : `<li class="hint">${empty}</li>`;
  rows.forEach((r) => { const li = document.createElement("li"); li.innerHTML = r.html; li.querySelectorAll("button").forEach((b) => (b.type = "button")); Object.entries(r.on || {}).forEach(([k, fn]) => li.querySelector(`[data-a=${k}]`)?.addEventListener("click", fn)); ul.appendChild(li); });
  if (!listDlg.open) listDlg.showModal();
}
async function showRecent() {
  const inPane = new Map(panes.map((p) => [p.docId, p.n]));
  const docs = (await store.allDocsMeta()).sort((a, b) => lastAt(b) - lastAt(a));
  showList("Tài liệu gần đây", docs.map((d) => ({
    html: `<div class="li-main"><b>${esc(d.name || "Tài liệu trống")}</b><span class="hint">${d.kind === "book" ? "Từ tab Dịch truyện · " : ""}${kchars(d.size)} · ${hhmm(lastAt(d))}${d.dirty ? " · có nháp chưa lưu" : ""}${inPane.has(d.id) ? " · đang mở ở panel " + inPane.get(d.id) : ""}</span></div><button data-a="o">Mở</button><button data-a="x" title="Xoá khỏi bộ nhớ trình duyệt">Xoá</button>`,
    on: {
      o: async () => { listDlg.close(); await reopenDoc(active, d.id); },
      x: async () => { if (inPane.has(d.id)) return toast("Tài liệu đang mở, hãy mở tài liệu khác ở panel đó trước."); if (d.dirty && !confirm("Tài liệu có nháp chưa lưu. Xoá hẳn?")) return; await store.delDoc(d.id); await store.delBaksOf(d.id); showRecent(); },
    },
  })), "Chưa có tài liệu nào.");
}
async function reopenDoc(p, id) {
  if (p.docId === id) return;
  if (!confirmDiscard(p)) return;
  const d = await store.getDoc(id); if (!d) return toast("Không tìm thấy tài liệu.");
  applyDoc(p, d);
  hideRecover(p); paintHeader(p); scheduleCount(p); setActive(p); paintStatus(); scheduleSession(); p.ed.view.focus();
}
async function showBaks() {
  const p = active;
  if (!p.docId) return toast("Panel này chưa có tài liệu.");
  const list = await store.listBaks(p.docId);
  showList(`Bản sao lưu: ${p.name || "tài liệu"}`, list.map((b) => ({
    html: `<div class="li-main"><b>${esc(b.label)}</b><span class="hint">${hhmm(b.at)} · ${kchars(b.size)}</span></div><button data-a="r">Khôi phục</button>`,
    on: {
      r: async () => {
        const text = await store.getBakText(b.id); if (text == null) return;
        const v = p.ed.view;
        v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: text } }); // một bước, Ctrl+Z để hoàn tác
        listDlg.close(); toast(`Đã khôi phục bản "${b.label}" lúc ${hhmm(b.at)}. Ctrl+Z để hoàn tác.`);
      },
    },
  })), "Chưa có bản sao lưu.");
}

/* ---------- Danh sách bookmark (§6.5) ---------- */
function showBookmarks() {
  const p = active, v = p.ed.view, list = bm.listOf(v.state);
  const rows = list.map((b) => ({
    html: `<div class="li-main" data-a="go" role="button" tabindex="0"><b>${b.kind === "ai" ? "⏸ " : ""}Dòng ${fmt(b.line)}${b.label ? " · " + esc(b.label) : ""}</b><span class="hint">${esc(b.text.slice(0, 90)) || "(dòng trống)"}</span></div>${b.kind ? "" : `<button data-a="l">Nhãn</button><button data-a="x" title="Bỏ bookmark">✕</button>`}`,
    on: {
      go: () => { listDlg.close(); bm.goto(v, b.pos); },
      l: () => { const t = prompt("Nhãn cho bookmark dòng " + b.line + ":", b.label || ""); if (t != null) { bm.setLabel(v, b.pos, t.trim()); showBookmarks(); } },
      x: () => { bm.removeBookmark(v, b.pos); showBookmarks(); },
    },
  }));
  (p.orphans || []).forEach((o, i) => rows.push({
    html: `<div class="li-main"><b>Mồ côi · dòng cũ ${fmt(o.line)}${o.label ? " · " + esc(o.label) : ""}</b><span class="hint">Không còn dòng nào khớp nội dung đã đánh dấu</span></div><button data-a="x">Xoá</button>`,
    on: { x: () => { p.orphans.splice(i, 1); bmSave(p); showBookmarks(); } },
  }));
  showList(`Bookmark · panel ${p.n}${p.name ? " · " + p.name : ""}`, rows, "Chưa có bookmark. Bấm vào cột bên phải số dòng hoặc Ctrl+F2 để đánh dấu; F2 / Shift+F2 để nhảy.");
  if (list.length) {
    const tools = document.createElement("li"); tools.className = "li-tools";
    tools.innerHTML = `<button type="button" data-a="clr">Bỏ tất cả bookmark</button>`;
    tools.addEventListener("click", () => { if (confirm("Bỏ tất cả bookmark của tài liệu này?")) { bm.restore(v, []); p.orphans = []; bmSave(p); showBookmarks(); } });
    $("#listBody").appendChild(tools);
  }
}
findHooks.markAll = (view, m) => {
  const pos = []; for (let i = 0; i < m.n && pos.length < 5000; i++) pos.push(m.pos[i * 2]);
  const n = bm.addBookmarks(view, pos);
  toast(m.n ? `Đã thêm ${fmt(n)} bookmark từ ${fmt(m.n)} kết quả${m.done ? "" : " (đang đếm, mới lấy phần đã đếm)"}.` : "Không có kết quả nào.");
};

/* ---------- Danh sách thay thế đã lưu (§6.3) ---------- */
findHooks.toast = (m) => toast(m);
const flagTxt = (r) => [r.regexp && "regex", r.caseSensitive && "Aa", r.wholeWord && "nguyên từ"].filter(Boolean).join(", ");
function showSaved(view, cur) {
  const list = savedList.get();
  const run = (r) => { const n = replaceAllWith(view, r); return n < 0 ? (toast("Panel đang khoá chỉ đọc."), -1) : n; };
  showList("Danh sách thay thế đã lưu", list.map((r, i) => ({
    html: `<div class="li-main"><b>${esc(r.name)}</b><span class="hint">${esc(r.search)} → ${esc(r.replace) || "(xoá)"}${flagTxt(r) ? " · " + flagTxt(r) : ""}</span></div><button data-a="r">Chạy</button><button data-a="x" title="Xoá">✕</button>`,
    on: {
      r: () => { const n = run(r); if (n >= 0) toast(n ? `"${r.name}": đã thay ${fmt(n)} chỗ. Ctrl+Z để hoàn tác.` : `"${r.name}": không có chỗ nào.`); },
      x: () => { const l = savedList.get(); l.splice(i, 1); savedList.set(l); showSaved(view, cur); },
    },
  })), "Chưa có cặp nào. Gõ ở thanh tìm rồi bấm Lưu cặp hiện tại.");
  const tools = document.createElement("li"); tools.className = "li-tools";
  tools.innerHTML = `<button type="button" data-a="add">Lưu cặp hiện tại</button><button type="button" data-a="all">Chạy tất cả</button><button type="button" data-a="exp">Xuất JSON</button><button type="button" data-a="imp">Nhập JSON</button>`;
  tools.addEventListener("click", async (e) => {
    const a = e.target.closest("[data-a]")?.dataset.a; if (!a) return;
    if (a === "add") {
      if (!cur.search) return toast("Ô Tìm đang trống.");
      const name = prompt("Tên cho cặp thay thế này:", cur.search.slice(0, 40)); if (!name) return;
      const l = savedList.get(); l.push({ name, search: cur.search, replace: cur.replace, caseSensitive: cur.caseSensitive, wholeWord: cur.wholeWord, regexp: cur.regexp }); savedList.set(l); showSaved(view, cur);
    } else if (a === "all") {
      let tot = 0; for (const r of savedList.get()) { const n = run(r); if (n < 0) return; tot += n; }
      toast(`Đã chạy ${savedList.get().length} cặp, thay ${fmt(tot)} chỗ. Mỗi cặp là một bước hoàn tác.`);
    } else if (a === "exp") {
      const b = new Blob([JSON.stringify({ schemaVersion: 1, replacements: savedList.get() }, null, 2)], { type: "application/json" });
      const x = document.createElement("a"); x.href = URL.createObjectURL(b); x.download = "danh-sach-thay-the.json"; x.click(); setTimeout(() => URL.revokeObjectURL(x.href), 5000);
    } else if (a === "imp") {
      const inp = document.createElement("input"); inp.type = "file"; inp.accept = ".json,application/json";
      inp.onchange = async () => {
        try {
          const j = JSON.parse(await inp.files[0].text()), arr = Array.isArray(j) ? j : j.replacements;
          const ok = (arr || []).filter((r) => r && typeof r.search === "string").map((r) => ({ name: String(r.name || r.search).slice(0, 80), search: r.search, replace: String(r.replace ?? ""), caseSensitive: !!r.caseSensitive, wholeWord: !!r.wholeWord, regexp: !!r.regexp }));
          savedList.set([...savedList.get(), ...ok]); showSaved(view, cur); toast(`Đã nhập ${ok.length} cặp.`);
        } catch (er) { toast("File JSON không hợp lệ."); }
      };
      inp.click();
    }
  });
  $("#listBody").appendChild(tools);
}
findHooks.openSaved = showSaved;

/* ---------- Mở truyện từ tab Dịch truyện (trang chính gọi vào) ---------- */
// book: { id, title, tr, src } — tr là bản dịch (panel 1), src là bản gốc (panel 2, nếu có)
async function openBook(book) {
  await ready;
  if (!confirmDiscard(panes[0]) || (book.src && !confirmDiscard(panes[1]))) return false;
  await openDoc(panes[0], { text: book.tr, name: book.title + ".txt", kind: "book", bookId: book.id });
  if (book.src) {
    await openDoc(panes[1], { text: book.src, name: book.title + " (bản gốc).txt", kind: "book", bookId: book.id });
    if (!prefs.split) { prefs.split = true; applySplit(); savePrefs(); }
  }
  setActive(panes[0]); panes[0].ed.view.focus();
  toast(`Đã mở "${book.title}"${book.src ? ": bản dịch ở panel 1, bản gốc ở panel 2" : ""}. Lưu sẽ tải về file .txt.`, 6000);
  return true;
}

/* ---------- Sao chép / Dán ---------- */
async function copy() {
  const v = active.ed.view, s = v.state.selection.main;
  const text = s.empty ? v.state.doc.lineAt(s.head).text + "\n" : v.state.sliceDoc(s.from, s.to);
  try { await navigator.clipboard.writeText(text); toast(s.empty ? "Đã sao chép cả dòng hiện tại" : "Đã sao chép vùng chọn"); }
  catch (e) { toast("Trình duyệt không cho ghi vào clipboard. Hãy dùng Ctrl+C."); }
  v.focus();
}
async function paste() {
  const v = active.ed.view;
  if (active.ed.readOnly) return toast("Panel đang khoá chỉ đọc.");
  try { const t = await navigator.clipboard.readText(); v.dispatch(v.state.replaceSelection(t)); }
  catch (e) { toast("Trình duyệt không cho đọc clipboard. Hãy dùng Ctrl+V (trên điện thoại: giữ để dán)."); }
  v.focus();
}

/* ---------- Đi đến dòng ---------- */
function openGoto() {
  const d = $("#gotoDlg"), inp = $("#gotoN"), n = active.ed.view.state.doc.lines;
  $("label[for=gotoN]").textContent = `Nhập số dòng từ 1 đến ${fmt(n)}`;
  inp.max = n; inp.value = "";
  d.returnValue = "";
  d.showModal(); inp.focus();
}
$("#gotoN").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); $("#gotoDlg").close("ok"); } });
$("#gotoDlg").addEventListener("close", () => {
  const d = $("#gotoDlg"), v = active.ed.view;
  if (d.returnValue === "ok") gotoLine(v, parseInt($("#gotoN").value, 10));
  v.focus();
});
function gotoLine(v, n) {
  if (!Number.isFinite(n)) return;
  const doc = v.state.doc, line = doc.line(Math.min(Math.max(1, n), doc.lines));
  v.dispatch({ selection: EditorSelection.cursor(line.from), effects: EditorView.scrollIntoView(line.from, { y: "center" }) });
}

/* ---------- Chia đôi, thanh kéo ---------- */
const paneBox = $("#panes"), gut = $(".gut");
function applySplit() {
  paneBox.classList.toggle("split", prefs.split);
  $("[data-cmd=split]").setAttribute("aria-pressed", String(prefs.split));
  $("#pane1").style.flexBasis = prefs.ratio + "%";
  $("#pane2").style.flexBasis = 100 - prefs.ratio + "%";
  if (!prefs.split && active === panes[1]) setActive(panes[0]);
}
const landscape = () => getComputedStyle(paneBox).flexDirection === "row";
gut.addEventListener("pointerdown", (e) => {
  gut.setPointerCapture(e.pointerId); gut.classList.add("drag");
  const box = paneBox.getBoundingClientRect();
  const move = (ev) => {
    const r = landscape() ? (ev.clientX - box.left) / box.width : (ev.clientY - box.top) / box.height;
    prefs.ratio = Math.round(Math.min(85, Math.max(15, r * 100)));
    applySplit();
  };
  const up = () => { gut.classList.remove("drag"); gut.removeEventListener("pointermove", move); gut.removeEventListener("pointerup", up); savePrefs(); };
  gut.addEventListener("pointermove", move); gut.addEventListener("pointerup", up);
});
gut.addEventListener("keydown", (e) => {
  const d = { ArrowLeft: -5, ArrowUp: -5, ArrowRight: 5, ArrowDown: 5 }[e.key];
  if (d) { prefs.ratio = Math.min(85, Math.max(15, prefs.ratio + d)); applySplit(); savePrefs(); e.preventDefault(); }
});

/* ---------- Giao diện: wrap, cỡ chữ, theme, khoá ---------- */
function applyLook() {
  document.documentElement.dataset.theme = prefs.theme;
  document.documentElement.style.setProperty("--fs", prefs.fs + "px");
  $("[data-cmd=wrap]").setAttribute("aria-checked", String(prefs.wrap));
  panes.forEach((p) => p.ed.view.requestMeasure());
}
function zoom(d) { prefs.fs = d === 0 ? 16 : Math.min(30, Math.max(11, prefs.fs + d)); applyLook(); savePrefs(); }

/* ---------- Toolbar và menu ---------- */
const pop = $(".pop"), menuBtn = $("[data-cmd=menu]");
const closeMenu = () => { pop.hidden = true; menuBtn.setAttribute("aria-expanded", "false"); };
const CMD = {
  open, save, copy, paste, goto: openGoto,
  find: () => openFind(active.ed.view, false),
  split: () => { prefs.split = !prefs.split; applySplit(); savePrefs(); },
  menu: () => { pop.hidden = !pop.hidden; menuBtn.setAttribute("aria-expanded", String(!pop.hidden)); if (!pop.hidden) pop.querySelector("button").focus(); },
  wrap: () => { prefs.wrap = !prefs.wrap; panes.forEach((p) => { if (!p.light) p.ed.setWrap(prefs.wrap); }); applyLook(); savePrefs(); if (active.light) toast("Panel này đang ở chế độ nhẹ nên luôn tắt wrap."); },
  lock: () => { const p = active; p.ed.setReadOnly(!p.ed.readOnly); $("[data-cmd=lock]").setAttribute("aria-checked", String(p.ed.readOnly)); paintHeader(p); paintStatus(); scheduleSession(); },
  zoomIn: () => zoom(1), zoomOut: () => zoom(-1), zoomReset: () => zoom(0),
  theme: () => { prefs.theme = prefs.theme === "dark" ? "light" : "dark"; applyLook(); savePrefs(); },
  recent: showRecent, baks: showBaks, bookmarks: showBookmarks, full: () => toggleFull(),
  newDoc: async () => { const p = active; if (!confirmDiscard(p)) return; await openDoc(p, { text: "", name: "", kind: "blank" }); p.ed.view.focus(); },
};
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-cmd]");
  if (b && !b.disabled && CMD[b.dataset.cmd]) { const inMenu = b.closest(".pop"); CMD[b.dataset.cmd](); if (inMenu) closeMenu(); return; }
  if (!e.target.closest(".menu")) closeMenu();
});

// Phím tắt toàn trang (khi con trỏ không nằm trong ô soạn thảo)
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !pop.hidden) { closeMenu(); menuBtn.focus(); return; }
  const mod = e.ctrlKey || e.metaKey;
  if (!mod || e.altKey) return;
  const k = e.key.toLowerCase();
  const inEditor = e.target.closest && e.target.closest(".cm-content");
  if (k === "=" || k === "+") { zoom(1); e.preventDefault(); }
  else if (k === "-") { zoom(-1); e.preventDefault(); }
  else if (k === "0") { zoom(0); e.preventDefault(); }
  else if (!inEditor && k === "o") { open(); e.preventDefault(); }
  else if (!inEditor && k === "s") { save(); e.preventDefault(); }
  else if (!inEditor && k === "g") { openGoto(); e.preventDefault(); }
  else if (!inEditor && !e.target.closest?.(".fr") && (k === "f" || k === "h")) { openFind(active.ed.view, k === "h"); e.preventDefault(); }
});

/* ---------- Kéo thả file vào panel ---------- */
panes.forEach((p) => {
  p.el.addEventListener("dragover", (e) => { if ([...e.dataTransfer.types].includes("Files")) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; } });
  p.el.addEventListener("drop", async (e) => {
    const f = e.dataTransfer.files[0]; if (!f) return;
    e.preventDefault(); e.stopPropagation();
    let handle = null;
    try { const it = e.dataTransfer.items[0]; if (it && it.getAsFileSystemHandle) { const h = await it.getAsFileSystemHandle(); if (h && h.kind === "file") handle = h; } } catch (er) { /* không có handle thì lưu bằng tải về */ }
    if (!confirmDiscard(p)) return;
    await loadInto(p, f, handle);
  });
});

/* ---------- Đóng file ở một panel (nút ✕ cuối tên file) ---------- */
async function closeDoc(p) {
  if (p.dirty && !confirm(`Đóng "${p.name || "tài liệu"}" khi còn thay đổi chưa lưu? Bản nháp vẫn giữ trong "Tài liệu gần đây".`)) return;
  if (p.draftT) await writeDraft(p);
  if (p.bmT) { clearTimeout(p.bmT); bmSave(p); }
  p.ed.load(""); p.ed.setWrap(prefs.wrap);
  Object.assign(p, blankMeta(), { counts: null, orphans: [] });
  hideRecover(p); paintHeader(p); scheduleCount(p); paintStatus(); scheduleSession();
}
document.addEventListener("click", (e) => { const b = e.target.closest("[data-close]"); if (b) { e.stopPropagation(); closeDoc(panes[+b.dataset.close - 1]); } }, true);

/* ---------- Toàn màn hình ----------
   Trong tab Biên tập (iframe): nhờ trang chính phóng khung lên phủ cả màn hình (chạy được cả trên iPhone).
   Mở ở trang riêng: dùng Fullscreen API; luôn có nút ↩ để về ứng dụng. */
const inFrame = window.parent !== window;
const fullBtn = $("[data-cmd=full]");
let pseudoFull = false;
function paintFull() {
  const on = inFrame ? pseudoFull : !!document.fullscreenElement;
  fullBtn.setAttribute("aria-pressed", String(on));
  fullBtn.title = on ? "Thoát toàn màn hình (Esc)" : "Toàn màn hình";
  fullBtn.setAttribute("aria-label", fullBtn.title);
}
async function toggleFull() {
  if (inFrame) {
    try { pseudoFull = window.parent.bientapFull ? window.parent.bientapFull(!pseudoFull) : false; } catch (e) { pseudoFull = false; }
  } else if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
  else if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen().catch(() => toast("Trình duyệt này không hỗ trợ toàn màn hình."));
  else toast("Trình duyệt này không hỗ trợ toàn màn hình.");
  paintFull();
}
document.addEventListener("fullscreenchange", paintFull);
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && inFrame && pseudoFull && !document.querySelector("dialog[open]") && !e.target.closest?.(".fr")) toggleFull(); });
if (!inFrame) $(".home").hidden = false;
if (!inFrame && !document.documentElement.requestFullscreen) fullBtn.hidden = true;
paintFull();

/* ---------- Khởi động ---------- */
applyLook(); applySplit();
panes.forEach((p) => { p.ed.setWrap(prefs.wrap); paintHeader(p); scheduleCount(p); });
paintStatus();
const ready = restoreSession().catch((e) => toast("Không mở lại được phiên trước: " + (e.message || e)));
window.bientap = { panes, get active() { return active; }, gotoLine, loadInto, openBook, ready, store, flush: () => Promise.all(panes.map((p) => (p.draftT ? writeDraft(p) : null))) };
