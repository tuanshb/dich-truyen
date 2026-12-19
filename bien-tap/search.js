// Thanh tìm & thay thế (§6.3): 2 hàng Tìm / Thay bằng, phân biệt hoa/thường, nguyên từ, regex ($1),
// chỉ trong vùng chọn, đếm n/N, tô mọi kết quả trong khung nhìn (kết quả hiện tại nổi hơn),
// Thay / Thay tất cả (một bước undo), danh sách thay thế đã lưu.
import {
  StateField, StateEffect, EditorSelection, RangeSetBuilder,
  EditorView, ViewPlugin, Decoration, showPanel, SearchQuery,
} from "./vendor/codemirror.js";

const MAX_MATCHES = 200000;
// Truy vấn dùng chung cho cả hai panel (gõ ở panel nào thì panel kia cũng tìm được ngay)
export const shared = { search: "", replace: "", caseSensitive: false, wholeWord: false, regexp: false };

/* ---------- Trạng thái theo từng editor ---------- */
const setBar = StateEffect.define();      // { open, replace }
const setQuery = StateEffect.define();    // { spec, range }
const setRange = StateEffect.define();    // {from,to} | null
const barField = StateField.define({
  create: () => ({ open: false, replace: false }),
  update: (v, tr) => { for (const e of tr.effects) if (e.is(setBar)) v = e.value; return v; },
  provide: (f) => showPanel.from(f, (v) => (v.open ? (view) => createBar(view) : null)),
});
const queryField = StateField.define({
  create: () => ({ query: null, range: null }),
  update(v, tr) {
    let { query, range } = v;
    if (range && tr.docChanged) range = { from: tr.changes.mapPos(range.from, -1), to: tr.changes.mapPos(range.to, 1) };
    for (const e of tr.effects) {
      if (e.is(setQuery)) query = e.value;
      if (e.is(setRange)) range = e.value;
    }
    return query === v.query && range === v.range ? v : { query, range };
  },
});

function makeQuery(spec) {
  if (!spec.search) return null;
  const q = new SearchQuery({ search: spec.search, caseSensitive: spec.caseSensitive, wholeWord: spec.wholeWord, regexp: spec.regexp, literal: !spec.regexp });
  return q.valid ? q : null;
}

/* ---------- Danh sách kết quả: đếm dần theo từng lát thời gian, không chặn giao diện ----------
   Khi đã đếm xong thì có mảng vị trí để biết "n/N" và nhảy nhanh; trong lúc đang đếm, nhảy kết quả dùng con trỏ tìm trực tiếp. */
const cache = new WeakMap(); // view -> { doc, query, range, pos, n, done, truncated }
const listeners = new WeakMap(); // view -> hàm vẽ lại bộ đếm
export function matchesOf(view) {
  const st = view.state, { query, range } = st.field(queryField);
  let c = cache.get(view);
  if (c && c.doc === st.doc && c.query === query && c.range === range) return c;
  c = { doc: st.doc, query, range, pos: new Int32Array(1024), n: 0, done: !query, truncated: false };
  cache.set(view, c);
  if (query) {
    const from = range ? range.from : 0, to = range ? range.to : st.doc.length;
    const cur = query.getCursor(st, from, to);
    const step = () => {
      if (cache.get(view) !== c) return; // truy vấn hoặc văn bản đã đổi
      const t0 = performance.now();
      for (let r = cur.next(); ; r = cur.next()) {
        if (r.done) { c.done = true; break; }
        if (c.n * 2 + 2 > c.pos.length) { const nb = new Int32Array(c.pos.length * 2); nb.set(c.pos); c.pos = nb; }
        c.pos[c.n * 2] = r.value.from; c.pos[c.n * 2 + 1] = r.value.to; c.n++;
        if (c.n >= MAX_MATCHES) { c.truncated = true; c.done = true; break; }
        if ((c.n & 255) === 0 && performance.now() - t0 > 12) break;
      }
      const l = listeners.get(view); if (l) l();
      if (!c.done) setTimeout(step, 0);
    };
    step();
  }
  return c;
}
// Chỉ số kết quả đầu tiên có from >= pos
function lowerBound(m, pos) { let lo = 0, hi = m.n; while (lo < hi) { const mid = (lo + hi) >> 1; if (m.pos[mid * 2] < pos) lo = mid + 1; else hi = mid; } return lo; }
function currentIndex(view) {
  const m = matchesOf(view), s = view.state.selection.main;
  if (!m.done && (m.n === 0 || m.pos[(m.n - 1) * 2] < s.from)) return -1;
  const i = lowerBound(m, s.from);
  return i < m.n && m.pos[i * 2] === s.from && m.pos[i * 2 + 1] === s.to ? i : -1;
}
// Tìm trực tiếp (khi chưa đếm xong): kết quả đầu tiên từ pos, hoặc kết quả cuối cùng trước pos
function scanForward(view, pos) {
  const { query, range } = view.state.field(queryField), lo = range ? range.from : 0, hi = range ? range.to : view.state.doc.length;
  let r = query.getCursor(view.state, Math.max(lo, pos), hi).next();
  if (r.done) r = query.getCursor(view.state, lo, hi).next();
  return r.done ? null : r.value;
}
function scanBackward(view, pos) {
  const { query, range } = view.state.field(queryField), lo = range ? range.from : 0, hi = range ? range.to : view.state.doc.length;
  const last = (a, z) => { let best = null; const c = query.getCursor(view.state, a, z); for (let r = c.next(); !r.done; r = c.next()) if (r.value.from < pos || z !== pos) best = r.value; return best; };
  for (let w = 65536; ; w *= 4) { const a = Math.max(lo, pos - w), r = last(a, pos); if (r) return r; if (a === lo) break; }
  return last(lo, hi); // quay vòng về cuối
}

/* ---------- Tô kết quả trong khung nhìn ---------- */
const markAll = Decoration.mark({ class: "cm-searchMatch" }), markCur = Decoration.mark({ class: "cm-searchMatch cm-searchMatch-selected" });
const rangeMark = Decoration.mark({ class: "cm-searchRange" });
const highlighter = ViewPlugin.fromClass(class {
  constructor(view) { this.deco = this.build(view); }
  update(u) {
    const changed = u.docChanged || u.viewportChanged || u.selectionSet || u.startState.field(queryField) !== u.state.field(queryField);
    if (changed) this.deco = this.build(u.view);
  }
  build(view) {
    const { query, range } = view.state.field(queryField);
    const b = new RangeSetBuilder();
    if (!query && !range) return b.finish();
    const sel = view.state.selection.main, marks = [];
    for (const { from, to } of view.visibleRanges) {
      if (range) { const a = Math.max(from, range.from), z = Math.min(to, range.to); if (a < z) marks.push([a, z, rangeMark, 0]); }
      if (!query) continue;
      const a = range ? Math.max(from, range.from) : from, z = range ? Math.min(to, range.to) : to;
      if (a >= z) continue;
      const cur = query.getCursor(view.state, Math.max(0, a - 500), Math.min(view.state.doc.length, z + 500));
      let k = 0;
      for (let r = cur.next(); !r.done && k < 3000; r = cur.next(), k++) {
        const { from: f, to: t } = r.value;
        if (t < a || f > z || f === t) continue;
        if (range && (f < range.from || t > range.to)) continue;
        marks.push([f, t, f === sel.from && t === sel.to ? markCur : markAll, 1]);
      }
    }
    marks.sort((x, y) => x[0] - y[0] || x[3] - y[3]);
    for (const [f, t, d] of marks) b.add(f, t, d);
    return b.finish();
  }
}, { decorations: (v) => v.deco });

/* ---------- Thay thế: hỗ trợ $1, $&, \n, \t ---------- */
function unescape(s) { return s.replace(/\\(n|t|\\)/g, (_, c) => (c === "n" ? "\n" : c === "t" ? "\t" : "\\")); }
function replacementFor(view, from, to, spec) {
  const rep = unescape(spec.replace || "");
  if (!spec.regexp) return rep;
  const text = view.state.sliceDoc(from, to);
  let re; try { re = new RegExp(spec.search, "u" + (spec.caseSensitive ? "" : "i")); } catch (e) { return rep; }
  const m = re.exec(text);
  if (!m) return rep;
  return rep.replace(/\$(\$|&|\d{1,2}|<([^>]+)>)/g, (all, k, name) => {
    if (k === "$") return "$"; if (k === "&") return m[0];
    if (name) return (m.groups && m.groups[name]) ?? "";
    const i = +k; return i < m.length ? (m[i] ?? "") : all;
  });
}
// Thay tất cả theo một truy vấn (dùng cho nút "Thay tất cả" và danh sách đã lưu). Trả về số chỗ đã thay.
export function replaceAllWith(view, spec, range = null) {
  if (view.state.readOnly) return -1;
  const q = makeQuery(spec); if (!q) return 0;
  const st = view.state, from = range ? range.from : 0, to = range ? range.to : st.doc.length;
  const changes = [], cur = q.getCursor(st, from, to);
  for (let r = cur.next(); !r.done; r = cur.next()) changes.push({ from: r.value.from, to: r.value.to, insert: replacementFor(view, r.value.from, r.value.to, spec) });
  if (changes.length) view.dispatch({ changes, userEvent: "input.replace.all" });
  return changes.length;
}

/* ---------- Thanh tìm kiếm ---------- */
const savedKey = "bientap:replacements";
export const savedList = { get: () => { try { return JSON.parse(localStorage.getItem(savedKey)) || []; } catch (e) { return []; } }, set: (l) => { try { localStorage.setItem(savedKey, JSON.stringify(l)); } catch (e) { /* đầy */ } } };
export const hooks = { toast: () => {}, openSaved: () => {}, markAll: null };

function createBar(view) {
  const dom = document.createElement("div");
  dom.className = "fr";
  dom.innerHTML = `
  <div class="fr-row">
    <input class="fr-in" name="search" placeholder="Tìm" aria-label="Tìm" autocomplete="off" spellcheck="false">
    <span class="fr-count" aria-live="polite"></span>
    <button data-f="prev" title="Kết quả trước (Shift+Enter)" aria-label="Kết quả trước">↑</button>
    <button data-f="next" title="Kết quả kế tiếp (Enter)" aria-label="Kết quả kế tiếp">↓</button>
    <button data-f="toggleRep" title="Hiện/ẩn ô Thay bằng (Ctrl+H)" aria-label="Hiện ô thay thế">⇄</button>
    <button data-f="close" title="Đóng (Esc)" aria-label="Đóng">✕</button>
  </div>
  <div class="fr-row fr-opts">
    <label title="Phân biệt hoa/thường"><input type="checkbox" name="caseSensitive"> Aa</label>
    <label title="Khớp nguyên từ"><input type="checkbox" name="wholeWord"> Nguyên từ</label>
    <label title="Biểu thức chính quy; dùng $1, $2… ở ô Thay bằng"><input type="checkbox" name="regexp"> Regex</label>
    <label title="Chỉ tìm trong vùng đang chọn"><input type="checkbox" name="inSel"> Trong vùng chọn</label>
  </div>
  <div class="fr-row fr-rep">
    <input class="fr-in" name="replace" placeholder="Thay bằng ($1, \\n…)" aria-label="Thay bằng" autocomplete="off" spellcheck="false">
    <button data-f="replace" title="Thay kết quả hiện tại">Thay</button>
    <button data-f="replaceAll" title="Thay tất cả (một bước hoàn tác)">Thay tất cả</button>
    <button data-f="mark" title="Đánh dấu mọi kết quả thành bookmark" hidden>Bookmark</button>
    <button data-f="saved" title="Danh sách thay thế đã lưu">Đã lưu…</button>
  </div>`;
  const q = (n) => dom.querySelector(`[name=${n}]`);
  const cnt = dom.querySelector(".fr-count");
  q("search").value = shared.search; q("replace").value = shared.replace;
  ["caseSensitive", "wholeWord", "regexp"].forEach((k) => (q(k).checked = shared[k]));
  const sel = view.state.selection.main;
  let userSel = { from: sel.from, to: sel.to };
  if (!sel.empty && view.state.doc.lineAt(sel.from).number === view.state.doc.lineAt(sel.to).number && sel.to - sel.from < 200) q("search").value = view.state.sliceDoc(sel.from, sel.to);
  if (hooks.markAll) dom.querySelector("[data-f=mark]").hidden = false;

  let t = 0;
  const spec = () => ({ search: q("search").value, replace: q("replace").value, caseSensitive: q("caseSensitive").checked, wholeWord: q("wholeWord").checked, regexp: q("regexp").checked });
  const apply = () => {
    Object.assign(shared, spec());
    const qq = makeQuery(shared);
    dom.classList.toggle("bad", !!shared.search && !qq);
    view.dispatch({ effects: setQuery.of(qq) });
    paintCount();
  };
  const paintCount = () => {
    const m = matchesOf(view), i = currentIndex(view);
    cnt.textContent = !shared.search ? "" : dom.classList.contains("bad") ? "regex lỗi" : m.n || !m.done ? `${i >= 0 ? (i + 1).toLocaleString("vi-VN") : "–"}/${m.n.toLocaleString("vi-VN")}${m.truncated ? "+" : m.done ? "" : "…"}` : "0/0";
  };
  listeners.set(view, () => paintCount());
  q("search").addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => { apply(); findFrom(view, view.state.selection.main.from, false); paintCount(); }, 120); });
  q("replace").addEventListener("input", () => { shared.replace = q("replace").value; });
  ["caseSensitive", "wholeWord", "regexp"].forEach((k) => q(k).addEventListener("change", apply));
  q("inSel").addEventListener("change", () => {
    const s = userSel;
    if (q("inSel").checked && s.from === s.to) { q("inSel").checked = false; hooks.toast("Hãy chọn một vùng văn bản trước."); return; }
    view.dispatch({ effects: setRange.of(q("inSel").checked ? { from: s.from, to: s.to } : null) });
    paintCount();
  });
  const act = {
    next: () => { findNext(view, 1); paintCount(); },
    prev: () => { findNext(view, -1); paintCount(); },
    close: () => closeFind(view),
    toggleRep: () => view.dispatch({ effects: setBar.of({ open: true, replace: !view.state.field(barField).replace }) }),
    replace: () => { replaceOne(view, spec()); paintCount(); },
    replaceAll: () => {
      const n = replaceAllWith(view, spec(), view.state.field(queryField).range);
      hooks.toast(n < 0 ? "Panel đang khoá chỉ đọc." : n ? `Đã thay ${n.toLocaleString("vi-VN")} chỗ. Ctrl+Z để hoàn tác.` : "Không có chỗ nào để thay.");
      paintCount();
    },
    mark: () => { const m = matchesOf(view); if (hooks.markAll) hooks.markAll(view, m); },
    saved: () => hooks.openSaved(view, spec()),
  };
  dom.addEventListener("click", (e) => { const b = e.target.closest("[data-f]"); if (b) { e.preventDefault(); act[b.dataset.f](); } });
  dom.addEventListener("keydown", (e) => {
    const mod = (e.ctrlKey || e.metaKey) && !e.altKey, k = e.key.toLowerCase();
    if (mod && (k === "h" || k === "f")) { e.preventDefault(); openFind(view, k === "h"); return; }
    if (e.key === "Escape") { e.preventDefault(); closeFind(view); }
    else if (e.key === "Enter" && e.target.name === "search") { e.preventDefault(); clearTimeout(t); apply(); act[e.shiftKey ? "prev" : "next"](); }
    else if (e.key === "Enter" && e.target.name === "replace") { e.preventDefault(); act[e.ctrlKey || e.metaKey ? "replaceAll" : "replace"](); }
  });
  return {
    dom, top: true,
    mount() { this.update({ state: view.state, startState: null }); setTimeout(apply, 0); },
    update(u) {
      const bar = u.state.field(barField);
      dom.classList.toggle("with-rep", bar.replace);
      if (!u.startState || u.docChanged || u.selectionSet || u.state.field(queryField) !== u.startState.field(queryField)) paintCount();
      if (bar.focus !== dom.dataset.focusTok) { dom.dataset.focusTok = bar.focus; setTimeout(() => { const el = q(bar.replace && bar.focusRep ? "replace" : "search"); el.focus(); el.select(); }, 0); }
      if (!u.state.field(queryField).range) q("inSel").checked = false;
      if (u.startState && u.selectionSet && !u.transactions.some((tr) => tr.isUserEvent("select.search"))) { const m = u.state.selection.main; userSel = { from: m.from, to: m.to }; }
    },
  };
}

function select(view, from, to) {
  view.dispatch({ selection: EditorSelection.range(from, to), effects: EditorView.scrollIntoView(from, { y: "center" }), userEvent: "select.search" });
}
function findFrom(view, pos, wrapMsg = true) {
  const m = matchesOf(view);
  if (m.done) {
    if (!m.n) return false;
    let i = lowerBound(m, pos); if (i >= m.n) { i = 0; if (wrapMsg) hooks.toast("Đã quay lại từ đầu"); }
    select(view, m.pos[i * 2], m.pos[i * 2 + 1]); return true;
  }
  const r = view.state.field(queryField).query && scanForward(view, pos); if (!r) return false;
  select(view, r.from, r.to); return true;
}
export function findNext(view, dir) {
  const q = view.state.field(queryField).query; if (!q) return false;
  const m = matchesOf(view), s = view.state.selection.main;
  if (m.done) {
    if (!m.n) { hooks.toast("Không tìm thấy."); return false; }
    let i;
    if (dir > 0) { i = lowerBound(m, s.from + (currentIndex(view) >= 0 || !s.empty ? 1 : 0)); if (i >= m.n) { i = 0; hooks.toast("Đã quay lại từ đầu"); } }
    else { i = lowerBound(m, s.from) - 1; if (i < 0) { i = m.n - 1; hooks.toast("Đã quay về cuối"); } }
    select(view, m.pos[i * 2], m.pos[i * 2 + 1]); return true;
  }
  const r = dir > 0 ? scanForward(view, s.empty ? s.from : s.from + 1) : scanBackward(view, s.from);
  if (!r) { hooks.toast("Không tìm thấy."); return false; }
  select(view, r.from, r.to); return true;
}
function replaceOne(view, spec) {
  if (view.state.readOnly) { hooks.toast("Panel đang khoá chỉ đọc."); return; }
  if (currentIndex(view) < 0) { findNext(view, 1); return; }
  const s = view.state.selection.main, insert = replacementFor(view, s.from, s.to, spec);
  view.dispatch({ changes: { from: s.from, to: s.to, insert }, selection: EditorSelection.cursor(s.from + insert.length), userEvent: "input.replace" });
  findFrom(view, s.from + insert.length);
}

let tok = 0;
export function openFind(view, withReplace) {
  const cur = view.state.field(barField);
  view.dispatch({ effects: setBar.of({ open: true, replace: withReplace || (cur.open && cur.replace), focus: String(++tok), focusRep: withReplace && cur.open }) });
}
export function closeFind(view) {
  view.dispatch({ effects: [setBar.of({ open: false, replace: false }), setQuery.of(null), setRange.of(null)] });
  view.focus();
}
export const searchExtension = [barField, queryField, highlighter];
export const searchKeys = [
  { key: "Mod-f", run: (v) => { openFind(v, false); return true; } },
  { key: "Mod-h", run: (v) => { openFind(v, true); return true; } },
  { key: "F3", run: (v) => findNext(v, 1) },
  { key: "Shift-F3", run: (v) => findNext(v, -1) },
  { key: "Escape", run: (v) => { if (!v.state.field(barField).open) return false; closeFind(v); return true; } },
];
