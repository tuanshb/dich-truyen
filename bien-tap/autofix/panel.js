// Panel Auto fix (§8.5): quét nền bằng Worker, danh sách nhóm theo quy tắc, áp dụng / bỏ qua / thêm từ điển / bookmark,
// áp dụng hàng loạt nhóm Chắc chắn có xem trước (một bước undo), quét lại dòng vừa sửa, từ điển riêng (§8.3 tầng 3).
import * as afx from "./afx.js";
import { RULES, defaultOpts, FUNC_WORDS, scanLines, collectNames, glossaryTerms } from "./rules.js";
import { loadDict } from "./dict.js";

const UD_KEY = "bientap:userdict";
const SEV = { safe: "Chắc chắn", review: "Nên xem", suspect: "Nghi ngờ" };
const vis = (s) => (s === "" ? "∅" : s.replace(/ /g, "·").replace(/\t/g, "→").replace(/\u00a0/g, "⍽").replace(/\u3000/g, "□"));

export function initAutofix(ctx) {
  const { $, panes, toast, fmt, esc, prefs, savePrefs, bm, paneBox } = ctx;
  const box = $("#afx"), list = $("#afxList"), dlg = $("#afxDlg");
  prefs.afx = Object.assign(defaultOpts(), prefs.afx || {});
  prefs.afx.rules = Object.assign(defaultOpts().rules, prefs.afx.rules || {});
  if (!prefs.afx.func) prefs.afx.func = FUNC_WORDS;

  // Từ điển riêng + danh sách "luôn bỏ qua"
  const ud = (() => { try { const j = JSON.parse(localStorage.getItem(UD_KEY)); if (j && j.schemaVersion === 1) return { words: new Set(j.words || []), ignore: new Set(j.ignore || []) }; } catch (e) { /* hỏng thì làm lại */ } return { words: new Set(), ignore: new Set() }; })();
  const saveUd = () => { try { localStorage.setItem(UD_KEY, JSON.stringify({ schemaVersion: 1, words: [...ud.words], ignore: [...ud.ignore] })); } catch (e) { toast("Không lưu được từ điển riêng (bộ nhớ trình duyệt đầy?)"); } };
  const optsPlain = () => ({ ...prefs.afx, user: [...ud.words], ignore: [...ud.ignore] });
  let dict = null; loadDict().then((d) => { dict = d; });
  const optsSets = () => { const o = optsPlain(); o.user = new Set(o.user); o.ignore = new Set(o.ignore); o.dict = dict; return o; };
  // Bảng thuật ngữ của truyện mở từ tab Dịch truyện (lưu theo mã truyện) và tên riêng học được ở lần quét gần nhất
  const glOf = (p) => { try { return p.bookId ? localStorage.getItem("bientap:gl:" + p.bookId) || "" : ""; } catch (e) { return ""; } };
  const termCache = new Map();
  const termsOf = (p) => { const g = glOf(p); if (!termCache.has(g)) { termCache.clear(); termCache.set(g, glossaryTerms(g)); } return termCache.get(g); };

  const filt = { safe: true, review: true, suspect: true };
  const more = {};
  let job = null, renderT = 0, cur = [];
  const paneOf = (view) => panes.find((p) => p.ed.view === view);
  const act = () => ctx.active();

  /* ---------- Quét ---------- */
  function rangeFor(p, scope) {
    const v = p.ed.view, doc = v.state.doc;
    if (scope === "sel") {
      const s = v.state.selection.main; if (s.empty) { toast("Hãy chọn một vùng văn bản trước."); return null; }
      return [doc.lineAt(s.from).number, doc.lineAt(s.to).number];
    }
    if (scope === "ch") {
      const chs = p.chapters || [], ln = doc.lineAt(v.state.selection.main.head).number;
      let i = -1; for (let k = 0; k < chs.length; k++) if (chs[k].line <= ln) i = k;
      if (i < 0) { toast("Không xác định được chương hiện tại, quét toàn bộ."); return [1, doc.lines]; }
      return [chs[i].line, i + 1 < chs.length ? chs[i + 1].line - 1 : doc.lines];
    }
    return [1, doc.lines];
  }
  function scan(p, l1, l2, quiet, then) {
    stop(true);
    const v = p.ed.view, doc = v.state.doc, a = doc.line(l1), b = doc.line(l2);
    afx.setIssues(v, [], a.from, b.to);
    const w = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
    job = { p, w, changes: null, quiet, n: 0, t0: performance.now() };
    const me = job;
    w.onmessage = (e) => {
      if (job !== me) return;
      const { issues, done, pct, names } = e.data;
      if (names) p.afxNames = new Set(names);
      if (me.changes) issues.forEach((i) => { i.from = me.changes.mapPos(i.from, 1); i.to = me.changes.mapPos(i.to, -1); });
      me.n += issues.length;
      if (issues.length) afx.setIssues(v, issues);
      progress(pct);
      if (done) {
        w.terminate(); job = null; p.afxOn = true; progress(null);
        if (then) then(); else if (!quiet) toast(me.n ? `Tìm thấy ${fmt(me.n)} chỗ cần xem (${((performance.now() - me.t0) / 1000).toFixed(1)} giây).` : "Không thấy lỗi nào trong phạm vi đã quét.");
      }
    };
    w.onerror = (e) => { if (job === me) { job = null; progress(null); toast("Quét lỗi: " + (e.message || "không rõ")); } };
    w.postMessage({ id: 1, text: doc.sliceString(a.from, b.to), base: a.from, prev: l1 > 1 ? doc.line(l1 - 1).text : null, opts: optsPlain(), gl: glOf(p), full: l1 > 1 || l2 < doc.lines ? doc.toString() : null });
    progress(0);
  }
  function stop(silent) {
    if (!job) return; job.w.terminate(); const p = job.p; job = null; progress(null); p.afxOn = true;
    if (!silent) toast("Đã dừng quét, giữ các kết quả đã có.");
  }
  function progress(pct) {
    $("#afxProg").hidden = pct == null; $("#afxStop").hidden = pct == null; $("#afxScan").hidden = pct != null;
    if (pct != null) $("#afxProg i").style.width = Math.round(pct * 100) + "%";
  }
  // Quét lại các dòng vừa sửa (chạy ngay trên luồng chính, phần nhỏ)
  const dirty = new Map();
  function rescan(p) {
    const r = dirty.get(p); dirty.delete(p); if (!r) return;
    const v = p.ed.view, doc = v.state.doc, l1 = Math.max(1, Math.min(r[0], doc.lines)), l2 = Math.max(l1, Math.min(r[1], doc.lines));
    if (l2 - l1 > 3000) return scan(p, l1, l2, true);
    const a = doc.line(l1), b = doc.line(l2), lines = doc.sliceString(a.from, b.to).split("\n");
    const o = optsSets(); o.names = collectNames(lines, new Set(p.afxNames || [])); o.terms = termsOf(p);
    afx.setIssues(v, scanLines(lines, a.from, l1 > 1 ? doc.line(l1 - 1).text : null, o), a.from, b.to);
  }
  afx.hooks.onEdited = (view, l1, l2) => {
    const p = paneOf(view); if (!p || !p.afxOn) return;
    if (job && job.p === p) return;
    const r = dirty.get(p); dirty.set(p, r ? [Math.min(r[0], l1), Math.max(r[1], l2)] : [l1, l2]);
    clearTimeout(p.afxT); p.afxT = setTimeout(() => rescan(p), 700);
  };
  afx.hooks.onChanges = (view, ch) => { if (job && job.p.ed.view === view) job.changes = job.changes ? job.changes.compose(ch) : ch; };
  afx.hooks.onChange = (view) => { if (view === act().ed.view) schedule(); };
  afx.hooks.onJump = (view, issue) => { if (!box.hidden) { schedule(); setTimeout(() => list.querySelector(`.it[data-i="${cur.findIndex((x) => x.issue === issue)}"]`)?.scrollIntoView({ block: "nearest" }), 200); } };

  /* ---------- Danh sách ---------- */
  function schedule() { if (box.hidden) return; clearTimeout(renderT); renderT = setTimeout(render, 150); }
  // Giữ khung nhìn danh sách khi vẽ lại: neo vào mục vừa thao tác (hoặc mục đầu đang thấy), sửa xong thì mục kế tiếp
  // nằm đúng chỗ mục cũ, không nhảy về đầu panel. Nhớ cả nhóm đang thu gọn.
  let anchor = null; const closed = new Set();
  function takeAnchor(el) {
    const lt = list.getBoundingClientRect().top;
    const it = el || [...list.querySelectorAll(".it")].find((x) => x.getBoundingClientRect().bottom > lt + 4);
    if (!it) return null;
    const i = +it.dataset.i; return { order: cur.map((x) => x.issue), i, issue: cur[i]?.issue, off: it.getBoundingClientRect().top - lt };
  }
  function render() {
    if (box.hidden) return;
    const an = anchor || takeAnchor(); anchor = null;
    list.querySelectorAll("details[data-r]").forEach((d) => (d.open ? closed.delete(d.dataset.r) : closed.add(d.dataset.r)));
    const p = act(), v = p.ed.view, st = v.state, all = afx.listIssues(st);
    $("#afxWho").textContent = `panel ${p.n}${p.name ? " · " + p.name : ""}`;
    const cnt = { safe: 0, review: 0, suspect: 0 }; all.forEach((x) => cnt[x.issue.sev]++);
    $("#afxF").innerHTML = Object.keys(SEV).map((k) => `<button type="button" class="chip ${k}" data-f="${k}" aria-pressed="${filt[k]}">${SEV[k]} <b>${fmt(cnt[k])}</b></button>`).join("");
    $("#afxAll").disabled = !cnt.safe;
    cur = all.filter((x) => filt[x.issue.sev]);
    if (!all.length) { list.innerHTML = `<p class="hint pad">${p.afxOn ? "Không còn chỗ nào cần sửa." : "Bấm <b>Quét</b> để kiểm tra chính tả, dấu câu và khoảng trắng. Không gửi dữ liệu đi đâu."}</p>`; return; }
    const groups = new Map(); cur.forEach((x, i) => { const g = groups.get(x.issue.rule) || []; g.push(i); groups.set(x.issue.rule, g); });
    const parts = [];
    for (const rule of Object.keys(RULES)) {
      const g = groups.get(rule); if (!g) continue;
      const lim = more[rule] || 50;
      parts.push(`<details${closed.has(rule) ? "" : " open"} data-r="${rule}"><summary>${RULES[rule].name} <b>${fmt(g.length)}</b></summary>`);
      for (const i of g.slice(0, lim)) parts.push(itemHtml(st, cur[i], i));
      if (g.length > lim) parts.push(`<button type="button" class="moreb" data-more="${rule}">Xem thêm ${fmt(Math.min(100, g.length - lim))} / còn ${fmt(g.length - lim)}</button>`);
      parts.push("</details>");
    }
    list.innerHTML = parts.join("");
    if (an && an.issue) {
      // Mục neo còn thì giữ nó; đã sửa / bỏ qua thì lấy mục kế tiếp theo thứ tự cũ
      const pos = new Map(cur.map((x, k) => [x.issue, k])); let k = pos.get(an.issue);
      for (let j = an.i + 1; k == null && j < an.order.length; j++) k = pos.get(an.order[j]);
      for (let j = an.i - 1; k == null && j >= 0; j--) k = pos.get(an.order[j]);
      const el = k == null ? null : list.querySelector(`.it[data-i="${k}"]`);
      if (el) list.scrollTop += el.getBoundingClientRect().top - list.getBoundingClientRect().top - an.off;
    }
  }
  function itemHtml(st, x, i) {
    const { issue } = x, line = st.doc.lineAt(x.from), col = x.from - line.from, end = x.to - line.from;
    const pre = line.text.slice(Math.max(0, col - 28), col), post = line.text.slice(end, end + 28);
    const ap = issue.sugg.length ? issue.sugg.map((s, k) => `<button type="button" data-a="ap" data-k="${k}" class="ok" title="Áp dụng">✓ ${issue.sugg.length > 1 || issue.rule[0] !== "A" ? esc(vis(s)) : "Sửa"}</button>`).join("") : "";
    const dict = /^(B|A8|A7)/.test(issue.rule) ? `<button type="button" data-a="dict" title="Thêm từ này vào từ điển riêng, không báo nữa">+ Từ điển</button>` : "";
    return `<div class="it ${issue.sev}" data-i="${i}"><div class="ctx"><span class="ln">${fmt(line.number)}</span>${col > 28 ? "…" : ""}${esc(pre)}<del>${esc(vis(issue.orig))}</del>${issue.sugg.length ? `<ins>${esc(vis(issue.sugg[0]))}</ins>` : ""}${esc(post)}${line.text.length > end + 28 ? "…" : ""}</div><div class="why">${esc(issue.reason)}</div><div class="acts">${ap}<button type="button" data-a="ig" title="Bỏ qua chỗ này">Bỏ qua</button><button type="button" data-a="igf" title="Không báo lại chữ này với quy tắc này">Luôn bỏ qua</button>${dict}<button type="button" data-a="bm" title="Đặt bookmark ở dòng này">🔖</button></div>${/^(B|C|A7|AI)/.test(issue.rule) ? `<div class="own"><input type="text" data-own enterkeyhint="done" autocapitalize="off" autocomplete="off" spellcheck="false" placeholder="Nhập từ thay thế…" aria-label="Từ thay thế tự nhập" value="${esc(issue.sugg[0] || issue.orig)}"><button type="button" data-a="own" title="Thay bằng từ đã nhập và thêm từ đó vào từ điển riêng">✓ Thay + từ điển</button></div>` : ""}</div>`;
  }
  const wordAt = (st, pos) => { const l = st.doc.lineAt(pos), c = pos - l.from; const m = [...l.text.matchAll(/[\p{L}\p{M}]+/gu)].find((m) => m.index <= c && m.index + m[0].length > c); return m ? m[0] : ""; };
  list.addEventListener("click", (e) => {
    const more1 = e.target.closest("[data-more]"); if (more1) { more[more1.dataset.more] = (more[more1.dataset.more] || 50) + 100; render(); return; }
    if (e.target.closest("[data-own]")) return;
    const it = e.target.closest(".it"); if (!it) return;
    const x = cur[+it.dataset.i]; if (!x) return;
    const p = act(), v = p.ed.view, b = e.target.closest("button[data-a]");
    if (!b) { afx.select(v, x.issue); if (!ctx.COARSE) v.focus(); return; }
    const a = b.dataset.a;
    if (a !== "bm") { ctx.ai()?.handled(x.issue); anchor = takeAnchor(it); }
    if (a === "ap") afx.apply(v, x.issue, +b.dataset.k);
    else if (a === "own") ownApply(v, x.issue, it);
    else if (a === "ig") afx.drop(v, [x.issue]);
    else if (a === "igf") {
      const key = x.issue.rule + "|" + x.issue.orig.toLowerCase(); ud.ignore.add(key); saveUd();
      afx.drop(v, afx.listIssues(v.state).filter((y) => y.issue.rule + "|" + y.issue.orig.toLowerCase() === key).map((y) => y.issue));
    } else if (a === "dict") {
      const r = afx.locate(v.state, x.issue); if (!r) return;
      const w = x.issue.rule === "A8" ? wordAt(v.state, r.from) : x.issue.orig; if (!w) return;
      ud.words.add(w); saveUd();
      afx.drop(v, afx.listIssues(v.state).filter((y) => (y.issue.rule === "A8" ? wordAt(v.state, y.from) : y.issue.orig) === w).map((y) => y.issue));
      toast(`Đã thêm "${w}" vào từ điển riêng.`);
    } else if (a === "bm") {
      const r = afx.locate(v.state, x.issue); if (r) { bm.setLabel(v, r.from, "Auto fix: " + RULES[x.issue.rule].name); toast("Đã đặt bookmark."); }
    }
  });
  // Thay bằng từ tự nhập, đồng thời thêm từ đó vào từ điển riêng để không bị báo lỗi nữa
  function ownApply(v, issue, it) {
    const inp = it.querySelector("[data-own]"), val = (inp?.value || "").replace(/\s+/g, " ").trim();
    if (!val) { toast("Hãy nhập từ muốn thay."); inp?.focus(); return; }
    issue.sugg = [...issue.sugg, val];
    if (!afx.apply(v, issue, issue.sugg.length - 1)) { toast("Đoạn văn đã thay đổi, không thay được chỗ này."); return; }
    const before = ud.words.size;
    val.split(/[\s,;/|]+/).forEach((w) => { w = w.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, ""); if (w && /\p{L}/u.test(w)) ud.words.add(w); });
    const n = ud.words.size - before; if (n) saveUd();
    toast(n ? `Đã thay bằng "${val}" và thêm vào từ điển riêng.` : `Đã thay bằng "${val}".`);
  }
  list.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || !e.target.matches("[data-own]")) return;
    e.preventDefault(); e.target.closest(".own").querySelector("[data-a=own]").click();
  });
  // Toàn màn hình
  const setFull = (on) => {
    box.classList.toggle("full", on); const b = $("#afxFull");
    b.classList.toggle("on", on); b.textContent = on ? "✕ Thoát toàn màn hình" : "⛶";
    b.title = on ? "Thoát toàn màn hình, về chế độ thường" : "Mở Auto fix toàn màn hình"; b.setAttribute("aria-label", b.title);
  };
  $("#afxFull").addEventListener("click", () => setFull(!box.classList.contains("full")));
  box.addEventListener("keydown", (e) => { if (e.key === "Escape" && box.classList.contains("full") && !e.target.matches("[data-own]")) { e.stopPropagation(); setFull(false); } });
  $("#afxF").addEventListener("click", (e) => { const b = e.target.closest("[data-f]"); if (!b) return; filt[b.dataset.f] = !filt[b.dataset.f]; render(); });
  $("#afxScan").addEventListener("click", () => {
    const p = act(), r = rangeFor(p, $("#afxScope").value); if (!r) return;
    prefs.afxAi = $("#afxAi").checked; prefs.afxAiOnly = prefs.afxAi && $("#afxAiOnly").checked; savePrefs();
    // Chỉ AI: không chạy bộ soát offline, giữ nguyên các kết quả offline đã có, gửi thẳng cho AI
    if (prefs.afxAiOnly) { p.afxOn = true; ctx.ai().startFor(p, r[0], r[1], true); return; }
    scan(p, r[0], r[1], false, prefs.afxAi ? () => ctx.ai().startFor(p, r[0], r[1]) : null);
  });
  $("#afxAi").checked = !!prefs.afxAi; $("#afxAiOnly").checked = !!prefs.afxAiOnly; $("#afxAiOnlyL").hidden = !prefs.afxAi;
  $("#afxAi").addEventListener("change", () => { $("#afxAiOnlyL").hidden = !$("#afxAi").checked; });
  $("#afxStop").addEventListener("click", () => stop());

  /* ---------- Áp dụng tất cả nhóm Chắc chắn ---------- */
  let pending = null;
  $("#afxAll").addEventListener("click", () => {
    const p = act(), v = p.ed.view, items = afx.listIssues(v.state).filter((x) => x.issue.sev === "safe");
    if (!items.length) return;
    const byLine = new Map();
    for (const x of items) { const n = v.state.doc.lineAt(x.from).number; (byLine.get(n) || byLine.set(n, []).get(n)).push(x); }
    const rows = [];
    for (const [n, xs] of [...byLine].slice(0, 300)) {
      const l = v.state.doc.line(n); let before = "", after = "", pos = 0;
      for (const x of xs.sort((a, b) => a.from - b.from)) { const f = x.from - l.from, t = x.to - l.from; if (f < pos) continue; const keep = esc(l.text.slice(pos, f)); before += keep + `<del>${esc(vis(x.issue.orig))}</del>`; after += keep + `<ins>${esc(vis(x.issue.sugg[0] ?? ""))}</ins>`; pos = t; }
      const tail = esc(l.text.slice(pos)); rows.push(`<div class="pv"><span class="ln">${fmt(n)}</span><div>${before + tail}</div><div>${after + tail}</div></div>`);
    }
    $("#afxDT").textContent = `Sửa ${fmt(items.length)} chỗ trên ${fmt(byLine.size)} dòng?`;
    $("#afxDB").innerHTML = rows.join("") + (byLine.size > 300 ? `<p class="hint">… và ${fmt(byLine.size - 300)} dòng nữa.</p>` : "") + `<p class="hint">Có thể hoàn tác toàn bộ bằng một lần Ctrl+Z.</p>`;
    pending = { p, lines: [...byLine.keys()] }; dlg.returnValue = ""; dlg.showModal();
  });
  dlg.addEventListener("close", () => {
    if (dlg.returnValue !== "ok" || !pending) { pending = null; return; }
    const { p, lines } = pending; pending = null;
    const v = p.ed.view, n = afx.applyMany(v, afx.listIssues(v.state).filter((x) => x.issue.sev === "safe"));
    toast(`Đã sửa ${fmt(n)} chỗ. Ctrl+Z để hoàn tác.`, 5000);
    // Quét lại vùng vừa sửa để bắt lỗi lộ ra sau khi sửa (ví dụ sau khi chuẩn hoá NFC)
    if (lines.length) { const doc = v.state.doc; scan(p, Math.min(lines[0], doc.lines), Math.min(lines[lines.length - 1], doc.lines), true); }
  });

  /* ---------- Cài đặt ---------- */
  function paintCfg() {
    const o = prefs.afx, sel = (id, val, opts) => `<select id="${id}">${opts.map(([v, t]) => `<option value="${v}"${v === val ? " selected" : ""}>${t}</option>`).join("")}</select>`;
    $("#afxCfg").innerHTML = `<table><thead><tr><th>Quy tắc</th><th title="Văn xuôi">Văn</th><th title="Lời thoại">Thoại</th></tr></thead><tbody>${Object.entries(RULES).filter(([, r]) => !r.ai).map(([k, r]) => `<tr><td>${k} · ${r.name}</td><td><input type="checkbox" data-r="${k}" data-c="p"${o.rules[k].p ? " checked" : ""} aria-label="${r.name} trong văn xuôi"></td><td><input type="checkbox" data-r="${k}" data-c="d"${o.rules[k].d ? " checked" : ""} aria-label="${r.name} trong lời thoại"></td></tr>`).join("")}</tbody></table>
      <label>Dấu ba chấm ${sel("afxEll", o.ellipsis, [["...", "... (ba dấu chấm)"], ["…", "… (một ký tự)"]])}</label>
      <label>Ngoặc kép ${sel("afxQ", o.quote, [["curly", "“…” (cong)"], ["straight", "\"…\" (thẳng)"], ["keep", "Giữ nguyên"]])}</label>
      <label>Gạch thoại ${sel("afxDash", o.dash, [["-", "- (gạch nối)"], ["–", "– (gạch ngắn)"], ["—", "— (gạch dài)"]])}</label>
      <label>Đặt dấu thanh ${sel("afxTone", o.tone, [["old", "Kiểu cũ: hòa, thúy"], ["new", "Kiểu mới: hoà, thuý"], ["keep", "Giữ nguyên"]])}</label>
      <label class="col">Hư từ (A9), cách nhau bằng dấu phẩy<textarea id="afxFunc" rows="2">${esc(o.func.join(", "))}</textarea></label>
      <div class="ud">Từ điển riêng: <b>${fmt(ud.words.size)}</b> từ · Luôn bỏ qua: <b>${fmt(ud.ignore.size)}</b><br>
      <button type="button" id="udEdit">Xem / sửa</button><button type="button" id="udImp">Nhập file</button><button type="button" id="udExp">Xuất</button><button type="button" id="udClr">Xoá danh sách bỏ qua</button></div>
      <p class="hint">Đổi cài đặt xong hãy bấm Quét lại.</p>${ctx.ai() ? ctx.ai().cfgHtml() : ""}`;
  }
  $("#afxCfgB").addEventListener("click", () => { const c = $("#afxCfg"); c.hidden = !c.hidden; if (!c.hidden) paintCfg(); });
  $("#afxCfg").addEventListener("change", (e) => {
    const t = e.target, o = prefs.afx;
    if (ctx.ai() && ctx.ai().cfgChange(t)) return;
    if (t.dataset.r) o.rules[t.dataset.r][t.dataset.c] = t.checked;
    else if (t.id === "afxEll") o.ellipsis = t.value; else if (t.id === "afxQ") o.quote = t.value;
    else if (t.id === "afxDash") o.dash = t.value; else if (t.id === "afxTone") o.tone = t.value;
    else if (t.id === "afxFunc") o.func = t.value.split(/[,\n]/).map((s) => s.trim().toLowerCase()).filter(Boolean);
    savePrefs();
  });
  $("#afxCfg").addEventListener("click", async (e) => {
    const id = e.target.id;
    if (e.target.dataset.ai && ctx.ai()) { ctx.ai().cfgClick(e.target); return; }
    if (id === "udEdit") { $("#udTa").value = [...ud.words].sort((a, b) => a.localeCompare(b, "vi")).join("\n"); $("#udDlg").returnValue = ""; $("#udDlg").showModal(); }
    else if (id === "udExp") { const blob = new Blob([JSON.stringify({ schemaVersion: 1, words: [...ud.words], ignore: [...ud.ignore] }, null, 1)], { type: "application/json" }); const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "tu-dien-rieng.json"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
    else if (id === "udImp") $("#udFile").click();
    else if (id === "udClr") { if (confirm("Xoá toàn bộ danh sách \"luôn bỏ qua\"?")) { ud.ignore.clear(); saveUd(); paintCfg(); } }
  });
  $("#udDlg").addEventListener("close", () => {
    if ($("#udDlg").returnValue !== "ok") return;
    ud.words = new Set($("#udTa").value.split("\n").map((s) => s.trim()).filter(Boolean)); saveUd(); paintCfg();
  });
  // Nhập: JSON của Biên tập, mảng chữ, bảng thuật ngữ {gốc: dịch} (lấy phần dịch), hoặc văn bản mỗi dòng một từ / "gốc=dịch"
  $("#udFile").addEventListener("change", async (e) => {
    const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    const txt = await f.text(), add = [];
    try {
      const j = JSON.parse(txt);
      if (Array.isArray(j)) j.forEach((x) => add.push(typeof x === "string" ? x : x && (x.vi || x.dich || x.target || x.to || "")));
      else if (j && Array.isArray(j.words)) { add.push(...j.words); (j.ignore || []).forEach((k) => ud.ignore.add(k)); }
      else if (j && typeof j === "object") Object.values(j.glossary || j.terms || j).forEach((x) => add.push(typeof x === "string" ? x : x && (x.vi || x.dich || "")));
    } catch (err) { txt.split(/\r?\n/).forEach((l) => add.push(l.includes("=") ? l.split("=").pop() : l)); }
    let n = 0;
    // Tên nhiều chữ: thêm từng chữ (từ điển riêng tra theo từng âm tiết)
    add.filter(Boolean).forEach((s) => String(s).split(/[\s,;/|]+/).forEach((w) => { w = w.trim().replace(/^[^\p{L}]+|[^\p{L}]+$/gu, ""); if (w && !ud.words.has(w)) { ud.words.add(w); n++; } }));
    saveUd(); paintCfg(); toast(`Đã thêm ${fmt(n)} từ vào từ điển riêng.`);
  });

  /* ---------- Mở / đóng panel ---------- */
  function paint() {
    box.hidden = !prefs.afxOpen; if (box.hidden) setFull(false); paneBox.classList.toggle("afxOn", !!prefs.afxOpen);
    $("[data-cmd=autofix]").setAttribute("aria-pressed", String(!!prefs.afxOpen));
    if (prefs.afxOpen) render();
  }
  paint();
  function addWords(list) {
    let n = 0;
    list.filter(Boolean).forEach((s) => String(s).split(/[\s,;/|]+/).forEach((w) => { w = w.trim().replace(/^[^\p{L}]+|[^\p{L}]+$/gu, ""); if (w && !ud.words.has(w)) { ud.words.add(w); n++; } }));
    saveUd(); if (!$("#afxCfg").hidden) paintCfg(); return n;
  }
  return {
    addWords, userWords: () => ud.words,
    toggle() { prefs.afxOpen = !prefs.afxOpen; savePrefs(); paint(); },
    refresh: schedule,
    reset(p) { if (job && job.p === p) stop(true); p.afxOn = false; dirty.delete(p); schedule(); },
  };
}
