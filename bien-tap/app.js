// Trình biên tập — giai đoạn 1: khung, 2 panel, toolbar, thanh trạng thái, đi đến dòng, mở/lưu cơ bản.
import { EditorView, EditorSelection, openSearchPanel } from "./vendor/codemirror.js";
import { createEditor, countText } from "./editor.js";
import { pickFile, readFile, saveFile, canWriteBack } from "./file.js";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const PREF_KEY = "bientap:prefs";
const COARSE = matchMedia("(pointer:coarse)").matches;
const LIGHT_MB = COARSE ? 15 : 50; // từ ngưỡng này bật chế độ nhẹ

const prefs = Object.assign({ split: true, ratio: 50, wrap: true, fs: 16, theme: "dark" }, safeJSON(localStorage.getItem(PREF_KEY)));
function safeJSON(s) { try { return JSON.parse(s) || {}; } catch (e) { return {}; } }
const savePrefs = () => { try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch (e) { /* bộ nhớ đầy */ } };

let toastT = 0;
function toast(msg, ms = 3500) { const t = $("#toast"); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), ms); }

/* ---------- Panel ---------- */
const panes = [1, 2].map((n) => {
  const el = $("#pane" + n);
  const p = { n, el, name: "", handle: null, enc: "UTF-8", eol: "LF", mixed: false, dirty: false, light: false, counts: null, countT: 0 };
  p.ed = createEditor($(".host", el), {
    onUpdate: (u) => {
      if (u.docChanged) { if (!p.dirty) { p.dirty = true; paintHeader(p); } p.counts = null; scheduleCount(p); }
      if (u.docChanged || u.selectionSet || u.focusChanged) { if (p === active) paintStatus(); }
    },
    onFocus: () => setActive(p),
    keys: [
      { key: "Mod-g", run: () => { openGoto(); return true; } },
      { key: "Mod-h", run: (v) => { openSearchPanel(v); setTimeout(() => v.dom.querySelector(".cm-search [name=replace]")?.focus(), 0); return true; } },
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
  $('[data-cmd=lock]').setAttribute("aria-checked", String(p.ed.readOnly));
  paintStatus();
}

function paintHeader(p) {
  $(".fn", p.el).textContent = p.name || "Chưa có file";
  $(".fn", p.el).title = p.name || "";
  $(".dirty", p.el).hidden = !p.dirty;
  $(".lk", p.el).hidden = !p.ed.readOnly;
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

const fmt = (n) => n.toLocaleString("vi-VN");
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
    const w = (t.match(/\S+/g) || []).length;
    parts.push(`<span>Đang chọn <b>${fmt(w)}</b> từ · <b>${fmt(t.replace(/\n/g, "").length)}</b> ký tự</span>`);
  }
  parts.push(`<span>${p.enc}</span>`, `<span title="${p.mixed ? "File gốc lẫn lộn CRLF và LF; khi lưu sẽ thống nhất" : "Kiểu xuống dòng"}">${p.eol}${p.mixed ? "*" : ""}</span>`);
  parts.push(`<span>${p.ed.readOnly ? "Chỉ đọc · " : ""}${p.dirty ? "Chưa lưu" : p.name ? "Đã lưu" : "Tài liệu trống"}</span>`);
  $("#sb").innerHTML = parts.join("");
}

/* ---------- Mở / lưu ---------- */
async function loadInto(p, file, handle) {
  const mb = file.size / 1048576;
  toast(`Đang mở ${file.name}…`, 60000);
  await new Promise((r) => setTimeout(r, 30)); // cho thông báo kịp hiện
  const t0 = performance.now();
  const r = await readFile(file);
  p.light = mb >= LIGHT_MB;
  p.ed.load(r.text);
  if (p.light) p.ed.setWrap(false); else p.ed.setWrap(prefs.wrap);
  Object.assign(p, { name: file.name, handle, enc: r.enc, eol: r.eol, mixed: r.mixed, dirty: false, counts: null });
  paintHeader(p); scheduleCount(p); setActive(p); paintStatus();
  p.ed.view.focus();
  const ms = Math.round(performance.now() - t0);
  toast(`Đã mở ${file.name} (${mb.toFixed(1)} MB, ${fmt(p.ed.view.state.doc.lines)} dòng, ${ms} ms)${p.light ? " · chế độ nhẹ" : ""}${r.enc !== "UTF-8" ? " · " + r.enc : ""}`);
}

async function open() {
  try { const r = await pickFile($("#fileIn")); if (r) await loadInto(active, r.file, r.handle); }
  catch (e) { toast("Không mở được file: " + (e.message || e)); }
}

async function save() {
  const p = active;
  try {
    const r = await saveFile(p.ed.view.state.doc.toString(), { name: p.name || "van-ban.txt", handle: p.handle, enc: p.enc, eol: p.eol });
    const changedEnc = r.enc !== p.enc;
    p.enc = r.enc; p.mixed = false; p.dirty = false; if (!p.name) p.name = "van-ban.txt";
    paintHeader(p); paintStatus();
    toast((r.how === "write" ? "Đã lưu vào " + p.name : "Đã tải về " + p.name + (canWriteBack ? "" : " (trình duyệt này không cho ghi đè file gốc)")) + (changedEnc ? " · lưu dạng UTF-8" : ""));
  } catch (e) { toast("Không lưu được: " + (e.message || e)); }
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
export function gotoLine(v, n) {
  if (!Number.isFinite(n)) return;
  const doc = v.state.doc, line = doc.line(Math.min(Math.max(1, n), doc.lines));
  v.dispatch({ selection: EditorSelection.cursor(line.from), effects: EditorView.scrollIntoView(line.from, { y: "center" }) });
}

/* ---------- Chia đôi, thanh kéo ---------- */
const paneBox = $("#panes"), gut = $(".gut");
function applySplit() {
  paneBox.classList.toggle("split", prefs.split);
  $('[data-cmd=split]').setAttribute("aria-pressed", String(prefs.split));
  $("#pane1").style.flexBasis = prefs.ratio + "%";
  $("#pane2").style.flexBasis = 100 - prefs.ratio + "%";
  if (!prefs.split && active === panes[1]) { setActive(panes[0]); }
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
  $('[data-cmd=wrap]').setAttribute("aria-checked", String(prefs.wrap));
  panes.forEach((p) => p.ed.view.requestMeasure());
}
function zoom(d) { prefs.fs = d === 0 ? 16 : Math.min(30, Math.max(11, prefs.fs + d)); applyLook(); savePrefs(); }

/* ---------- Toolbar và menu ---------- */
const pop = $(".pop"), menuBtn = $('[data-cmd=menu]');
const closeMenu = () => { pop.hidden = true; menuBtn.setAttribute("aria-expanded", "false"); };
const CMD = {
  open, save, copy, paste, goto: openGoto,
  find: () => { openSearchPanel(active.ed.view); },
  split: () => { prefs.split = !prefs.split; applySplit(); savePrefs(); },
  menu: () => { pop.hidden = !pop.hidden; menuBtn.setAttribute("aria-expanded", String(!pop.hidden)); if (!pop.hidden) pop.querySelector("button").focus(); },
  wrap: () => { prefs.wrap = !prefs.wrap; panes.forEach((p) => { if (!p.light) p.ed.setWrap(prefs.wrap); }); applyLook(); savePrefs(); if (active.light) toast("Panel này đang ở chế độ nhẹ nên luôn tắt wrap."); },
  lock: () => { const p = active; p.ed.setReadOnly(!p.ed.readOnly); $('[data-cmd=lock]').setAttribute("aria-checked", String(p.ed.readOnly)); paintHeader(p); paintStatus(); },
  zoomIn: () => zoom(1), zoomOut: () => zoom(-1), zoomReset: () => zoom(0),
  theme: () => { prefs.theme = prefs.theme === "dark" ? "light" : "dark"; applyLook(); savePrefs(); },
  newDoc: () => {
    const p = active;
    if (p.dirty && !confirm("Panel này có thay đổi chưa lưu. Vẫn mở tài liệu trống?")) return;
    p.ed.load(""); Object.assign(p, { name: "", handle: null, enc: "UTF-8", eol: "LF", mixed: false, dirty: false, light: false, counts: null });
    p.ed.setWrap(prefs.wrap); paintHeader(p); scheduleCount(p); paintStatus(); p.ed.view.focus();
  },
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
  else if (!inEditor && (k === "f" || k === "h")) { openSearchPanel(active.ed.view); e.preventDefault(); }
});

/* ---------- Kéo thả file vào panel ---------- */
panes.forEach((p) => {
  p.el.addEventListener("dragover", (e) => { if ([...e.dataTransfer.types].includes("Files")) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; } });
  p.el.addEventListener("drop", async (e) => {
    const f = e.dataTransfer.files[0]; if (!f) return;
    e.preventDefault(); e.stopPropagation();
    let handle = null;
    try { const it = e.dataTransfer.items[0]; if (it && it.getAsFileSystemHandle) { const h = await it.getAsFileSystemHandle(); if (h && h.kind === "file") handle = h; } } catch (er) { /* không có handle thì lưu bằng tải về */ }
    if (p.dirty && !confirm("Panel này có thay đổi chưa lưu. Vẫn mở file mới?")) return;
    await loadInto(p, f, handle);
  });
});

// Cảnh báo khi rời trang mà còn thay đổi chưa lưu (giai đoạn 2 sẽ có nháp tự động)
addEventListener("beforeunload", (e) => { if (panes.some((p) => p.dirty)) { e.preventDefault(); e.returnValue = ""; } });

applyLook(); applySplit();
panes.forEach((p) => { p.ed.setWrap(prefs.wrap); paintHeader(p); scheduleCount(p); });
paintStatus();
window.bientap = { panes, get active() { return active; }, gotoLine, loadInto }; // để kiểm thử và để trang chính gọi sau này
