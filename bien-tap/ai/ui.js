// Giao diện lớp AI (§9.5, §9.6): ước lượng + đồng ý gửi dữ liệu, bảng nhật ký 3 tab (Nhật ký · Khoá · Tiến độ) chỉ hiện khi có phiên,
// biểu ngữ phiên gián đoạn khi mở lại tài liệu, bookmark "⏸ Điểm dừng AI", chỉ báo "AI k/N" ở thanh trạng thái, nhập khoá từ file sao lưu.
import * as afx from "../autofix/afx.js";
import { Job, openJob, estTok, buildChunks, stateVi, SYS } from "./job.js";
import { readCfg, keysOf, labelOf, tail, addKeys, KeyPool, probe, errKind } from "./client.js";

const CONSENT = "bientap:aiConsent";
const TYPE_VI = { spelling: "chính tả", glue: "chữ dính", repeat: "lặp từ", semantic: "dùng từ", pronoun: "xưng hô" };
const ST_VI = { ready: "Sẵn sàng", busy: "Đang dùng", cool: "Cooldown", day: "Hết hạn mức", bad: "Bị khoá / không hợp lệ", temp: "Lỗi tạm" };

export function initAI(ctx) {
  const { $, panes, toast, fmt, esc, prefs, savePrefs, bm, docKeyOf } = ctx;
  prefs.ai = Object.assign({ model: "", conc: 3, minConf: 0.6, budget: 0, chunk: 6000, scope: "all" }, prefs.ai || {});
  const box = $("#ailog"), logBox = $("#aiLogBox");
  let job = null, jobPane = null, LOG = [], keyT = 0;
  const modelOf = () => (prefs.ai.model || String(readCfg().model || "")).split(",")[0].trim();

  /* ---------- Nhật ký ---------- */
  const lv = { i: 0, ok: 0, w: 1, e: 2 };
  function log(kind, msg) {
    const r = { t: new Date().toLocaleTimeString("vi-VN", { hour12: false }), kind, msg };
    LOG.push(r); if (LOG.length > 2000) LOG.shift();
    if (!box.hidden) appendRow(r);
  }
  function appendRow(r) {
    const min = $("#aiLv").value === "e" ? 2 : $("#aiLv").value === "w" ? 1 : 0;
    if (lv[r.kind] < min) return;
    const d = document.createElement("div"); d.className = "lr " + r.kind; d.textContent = r.t + "  " + r.msg; logBox.appendChild(d);
    while (logBox.childNodes.length > 1000) logBox.firstChild.remove();
    if ($("#aiAuto").checked) logBox.scrollTop = logBox.scrollHeight;
  }
  function repaintLog() { logBox.textContent = ""; LOG.forEach(appendRow); }
  $("#aiLv").addEventListener("change", repaintLog);
  const logText = () => LOG.map((r) => `${r.t} [${r.kind}] ${r.msg}`).join("\n");
  $("#aiCopy").addEventListener("click", async () => { try { await navigator.clipboard.writeText(logText()); toast("Đã sao chép nhật ký."); } catch (e) { toast("Không sao chép được."); } });
  $("#aiExport").addEventListener("click", () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([logText()], { type: "text/plain" })); a.download = "nhat-ky-ai.txt"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); });

  /* ---------- Bảng ---------- */
  box.querySelector(".tabs").addEventListener("click", (e) => {
    const b = e.target.closest("[data-t]"); if (!b) return;
    box.querySelectorAll("[data-t]").forEach((x) => x.setAttribute("aria-selected", String(x === b)));
    box.querySelectorAll(".ai-b").forEach((x) => (x.hidden = x.dataset.p !== b.dataset.t));
    paintAll();
  });
  function show() { box.hidden = false; repaintLog(); paintAll(); clearInterval(keyT); keyT = setInterval(() => { if (!box.hidden) { paintKeys(); paintProg(); } }, 1000); }
  $("#aiClose").addEventListener("click", () => { box.hidden = true; clearInterval(keyT); });
  function paintAll() { paintHead(); paintKeys(); paintProg(); ctx.paintStatus(); }
  function paintHead() {
    const s = job ? job.d.state : "";
    $("#aiSt").textContent = job ? `${stateVi(s)} · ${job.done}/${job.total} đoạn · ${job.d.model}` : "";
    $("#aiPause").hidden = s !== "running";
    $("#aiResume").hidden = !job || !/^(paused|paused-keys|interrupted)$/.test(s);
    $("#aiNow").hidden = s !== "paused-net";
    $("#aiCancel").hidden = !job || !/^(running|paused|paused-net|paused-keys|interrupted)$/.test(s);
    $("#aiDrop").hidden = !job;
    $("#aiClose").hidden = s === "running";
  }
  function paintKeys() {
    if (box.querySelector('[data-p="keys"]').hidden) return;
    const c = readCfg(), now = Date.now();
    const rows = job && job.pool ? job.pool.snapshot() : keysOf(c).map((k, i) => ({ label: labelOf(c, k, i), tail: tail(k), st: probeSt[k]?.st || "", n: 0, err: 0, last: 0, until: 0, why: probeSt[k]?.why || "" }));
    $("#aiKeys").innerHTML = `<tr><th>Khoá</th><th>Trạng thái</th><th>Yêu cầu</th><th>Lỗi</th><th>Dùng lần cuối</th><th>Hồi phục</th></tr>` + (rows.length ? rows.map((r) => `<tr class="${r.st}"><td>${esc(r.label)}</td><td title="${esc(r.why || "")}">${ST_VI[r.st] || (r.st === "ok" ? "Hợp lệ" : "Chưa kiểm tra")}</td><td>${fmt(r.n)}</td><td>${fmt(r.err)}</td><td>${r.last ? new Date(r.last).toLocaleTimeString("vi-VN", { hour12: false }) : ""}</td><td>${r.until > now ? (r.until - now > 3600000 ? new Date(r.until).toLocaleString("vi-VN", { hour12: false, hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" }) : Math.ceil((r.until - now) / 1000) + " giây") : ""}</td></tr>`).join("") : `<tr><td colspan="6" class="hint">Chưa có khoá API. Thêm ở tab Dịch truyện, hoặc dùng "Nhập khoá từ file sao lưu" trong ⚙ của Auto fix.</td></tr>`);
  }
  let t0 = 0, d0 = 0;
  function paintProg() {
    if (box.querySelector('[data-p="prog"]').hidden || !job) return;
    const d = job.done, n = job.total, pct = n ? d / n : 0;
    $("#ailog .ai-bar i").style.width = Math.round(pct * 100) + "%";
    let eta = "";
    if (job.d.state === "running" && d > d0 && t0) { const per = (Date.now() - t0) / (d - d0); eta = ` · còn khoảng ${Math.ceil(per * (n - d) / 60000)} phút`; }
    $("#aiProgT").textContent = `${d}/${n} đoạn (${Math.round(pct * 100)}%)${eta} · ${fmt(job.d.calls)} lượt gọi · token vào ${fmt(job.d.tok.i)}, ra ${fmt(job.d.tok.o)}`;
    const g = $("#aiGrid");
    if (g.childNodes.length !== n) { g.innerHTML = job.d.chunks.map((c) => `<button type="button" data-c="${c.i}" title="Đoạn ${c.i + 1}: dòng ${c.l1}–${c.l2}"></button>`).join(""); }
    job.d.chunks.forEach((c, i) => { const b = g.childNodes[i]; if (b) b.className = c.st; });
  }
  $("#aiGrid").addEventListener("click", (e) => {
    const b = e.target.closest("[data-c]"); if (!b || !job || !jobPane) return;
    const c = job.d.chunks[+b.dataset.c]; ctx.gotoLine(jobPane.ed.view, c.l1);
  });

  /* ---------- Điều khiển ---------- */
  $("#aiPause").addEventListener("click", () => job && job.pause());
  $("#aiResume").addEventListener("click", () => resume());
  $("#aiNow").addEventListener("click", () => job && job.retryNow());
  $("#aiCancel").addEventListener("click", () => job && job.cancel());
  $("#aiDrop").addEventListener("click", async () => {
    if (!job || !confirm("Bỏ phiên AI này? Các gợi ý AI chưa duyệt sẽ bị xoá khỏi danh sách.")) return;
    const j = job; if (j.d.state === "running" || j.d.state === "paused-net") await j.cancel();
    await import("../store.js").then((s) => s.jobDel(j.d.id));
    if (jobPane) { afx.drop(jobPane.ed.view, afx.listIssues(jobPane.ed.view.state).filter((x) => x.issue.ai && x.issue.ai.job === j.d.id).map((x) => x.issue)); bm.setAiStop(jobPane.ed.view, null); hideBanner(jobPane); }
    job = null; jobPane = null; box.hidden = true; clearInterval(keyT); ctx.paintStatus(); toast("Đã bỏ phiên AI.");
  });

  /* ---------- Kết nối phiên với tài liệu ---------- */
  const paneOfJob = (j) => panes.find((p) => docKeyOf(p) === j.d.docKey) || null;
  const ui = {
    log,
    getDoc: () => { const p = paneOfJob(job); if (!p) { setTimeout(() => job && job.d.state === "running" && job.pause("paused", "Tài liệu của phiên không còn mở, tạm dừng."), 0); return null; } jobPane = p; return p.ed.view.state.doc; },
    names: (text) => { const out = []; for (const w of ctx.userWords()) { if (out.length >= 60) break; if (w.length > 1 && text.includes(w)) out.push(w); } return out; },
    hints: (c) => {
      const p = paneOfJob(job); if (!p || job.d.aiOnly) return [];
      const st = p.ed.view.state, a = st.doc.line(c.l1).from, b = st.doc.line(Math.min(c.l2, st.doc.lines)).to;
      return afx.listIssues(st).filter((x) => x.from >= a && x.to <= b && (/^B/.test(x.issue.rule) || x.issue.sev === "suspect") && !x.issue.ai).slice(0, 30)
        .map((x) => `- dòng ${st.doc.lineAt(x.from).number}: "${x.issue.orig}"${x.issue.sugg.length ? " → có thể là: " + x.issue.sugg.slice(0, 4).map((s) => `"${s}"`).join(" | ") : ""}`);
    },
    onResult: (j, c, res) => { addResults(j, [c]); if (c.i === 0 || !t0) { t0 = Date.now(); d0 = j.done; } paintAll(); },
    onState: (j) => { paintHead(); paintProg(); ctx.paintStatus(); stopMark(j); },
  };
  function stopMark(j) {
    const p = paneOfJob(j); if (!p) return;
    const v = p.ed.view;
    if (/^(done|cancelled)$/.test(j.d.state)) { bm.setAiStop(v, null); return; }
    if (j.d.state === "running") return;
    const c = j.firstOpen(); if (c && c.l1 <= v.state.doc.lines) bm.setAiStop(v, v.state.doc.line(c.l1).from);
  }
  // Đưa kết quả của các đoạn đã xong vào danh sách Auto fix (bỏ những gợi ý đã áp dụng / bỏ qua)
  function addResults(j, chunks) {
    const p = paneOfJob(j); if (!p) return;
    const doc = p.ed.view.state.doc, list = [], handled = new Set(j.d.handled);
    for (const c of chunks) for (const r of c.res || []) {
      const key = r.line + "|" + r.orig + "|" + r.sugg; if (handled.has(key)) continue;
      let pos = -1;
      for (const d of [0, -1, 1, -2, 2, -3, 3]) {
        const n = r.line + d; if (n < 1 || n > doc.lines) continue;
        const L = doc.line(n), at = L.text.slice(r.col, r.col + r.orig.length) === r.orig ? r.col : L.text.indexOf(r.orig);
        if (at >= 0) { pos = L.from + at; break; }
      }
      if (pos < 0) continue;
      list.push({ rule: "AI", sev: r.sev, from: pos, to: pos + r.orig.length, orig: r.orig, sugg: [r.sugg], reason: `AI · ${TYPE_VI[r.type] || r.type} (${Math.round(r.conf * 100)}%): ${r.reason}`, ai: { job: j.d.id, key } });
    }
    if (list.length) afx.setIssues(p.ed.view, list);
  }

  /* ---------- Bắt đầu một lượt quét AI ---------- */
  async function startFor(p, l1, l2, aiOnly) {
    const c = readCfg(), ks = keysOf(c), model = modelOf(), doc = p.ed.view.state.doc;
    if (job && job.d.state === "running") return toast("Đang có phiên AI chạy. Tạm dừng hoặc huỷ phiên đó trước.");
    if (!ks.length) return toast("Chưa có khoá API. Thêm khoá ở tab Dịch truyện hoặc nhập từ file sao lưu (⚙ của Auto fix).", 6000);
    if (!model) return toast("Chưa chọn mô hình AI (⚙ của Auto fix hoặc tab Dịch truyện).");
    const docKey = docKeyOf(p); if (!docKey) return toast("Hãy mở hoặc lưu tài liệu trước khi quét AI.");
    const size = +prefs.ai.chunk || 6000, chunks = buildChunks(doc, l1, l2, size);
    // "Chỉ đoạn có nghi vấn offline": bỏ qua đoạn mà bộ soát offline không thấy gì (không áp dụng khi chỉ dùng AI)
    const flagged = prefs.ai.scope === "flagged" && !aiOnly, st0 = p.ed.view.state;
    const marks = flagged ? afx.listIssues(st0).filter((x) => /^B|^C/.test(x.issue.rule) && !x.issue.ai).map((x) => st0.doc.lineAt(x.from).number) : null;
    const skip = flagged ? (c) => !marks.some((n) => n >= c.l1 && n <= c.l2) : null;
    const send = skip ? chunks.filter((c) => !skip(c)) : chunks;
    const text = send.map((c) => doc.sliceString(doc.line(c.l1).from, doc.line(c.l2).to)).join("\n");
    const tin = estTok(text) + send.length * (estTok(SYS) + 200), tout = send.length * 300;
    const over = prefs.ai.budget > 0 && tin > prefs.ai.budget;
    const first = !localStorage.getItem(CONSENT);
    $("#aiDT").textContent = "Quét bằng AI";
    $("#aiDB").innerHTML = `<p>${fmt(send.length)}${skip ? ` / ${fmt(chunks.length)}` : ""} đoạn${skip ? " có nghi vấn offline" : ""}, ${fmt(text.length)} ký tự (dòng ${fmt(l1)}–${fmt(l2)}, mỗi đoạn khoảng ${fmt(size)} ký tự).<br>Ước tính: khoảng <b>${fmt(tin)}</b> token vào, <b>${fmt(tout)}</b> token ra, tối đa <b>${fmt(send.length)}</b> lượt gọi (đoạn đã quét và không đổi sẽ dùng lại kết quả cũ).<br>Mô hình <b>${esc(model)}</b> · ${ks.length} khoá · ${prefs.ai.conc} yêu cầu cùng lúc.</p>`
      + (over ? `<p class="warn">Vượt ngưỡng ${fmt(prefs.ai.budget)} token đã đặt. Hãy thu hẹp phạm vi (vùng chọn hoặc chương hiện tại) hoặc tăng ngưỡng trong ⚙.</p>` : "")
      + (first ? `<label class="consent"><input type="checkbox" id="aiOk"> Tôi đồng ý gửi nội dung các đoạn văn này tới nhà cung cấp AI (${c.prov === "gemini" ? "Google Gemini" : esc(c.prov)}) để soát lỗi.</label>` : `<p class="hint">Nội dung các đoạn sẽ được gửi tới ${c.prov === "gemini" ? "Google Gemini" : esc(c.prov)}.</p>`)
      + `<p class="hint">AI chỉ đề xuất, không tự sửa. Gợi ý AI luôn ở nhóm "Nên xem" hoặc "Nghi ngờ".</p>`;
    const go = $("#aiDlg button[value=ok]"); go.disabled = over || first;
    const ok = $("#aiOk"); if (ok) ok.onchange = () => (go.disabled = over || !ok.checked);
    const ans = await new Promise((res) => { const d = $("#aiDlg"); d.returnValue = ""; d.onclose = () => res(d.returnValue); d.showModal(); });
    if (ans !== "ok") return;
    if (first) localStorage.setItem(CONSENT, String(Date.now()));
    if (job && job.d.docKey !== docKey && /^(paused|paused-net|paused-keys|interrupted)$/.test(job.d.state)) await job.pause("paused", "Chuyển sang phiên mới, phiên cũ vẫn giữ để tiếp tục sau.");
    job = await Job.create({ docKey, name: p.name || "", doc, l1, l2, model, rules: "v1:" + prefs.ai.minConf + ":" + size + (skip ? ":f" : "") + (aiOnly ? ":o" : ""), size, skip, conc: Math.max(1, Math.min(8, +prefs.ai.conc || 3)), minConf: +prefs.ai.minConf || 0.6 }, ui);
    if (aiOnly) { job.d.aiOnly = true; await job.save(true); }
    jobPane = p; LOG = []; t0 = 0; d0 = 0; hideBanner(p);
    addResults(job, job.d.chunks.filter((x) => x.st === "done"));
    show(); job.start();
  }
  async function resume() {
    if (!job) return;
    const p = paneOfJob(job); if (!p) return toast("Hãy mở lại tài liệu của phiên này trước.");
    const ratio = job.reconcile(p.ed.view.state.doc);
    if (ratio > 0.3 && !confirm(`Tài liệu đã đổi nhiều (${Math.round(ratio * 100)}% số đoạn đã quét). Vẫn tiếp tục phiên này? Chọn Huỷ để giữ nguyên, rồi bấm Quét lại từ đầu.`)) return;
    hideBanner(p); show(); job.start();
  }

  /* ---------- Biểu ngữ phiên gián đoạn khi mở lại tài liệu ---------- */
  function hideBanner(p) { const b = p.el.querySelector(".rec.ai"); if (b) b.remove(); }
  async function checkDoc(p) {
    hideBanner(p);
    const key = docKeyOf(p); if (!key) return;
    if (job && job.d.docKey === key) { addResults(job, job.d.chunks.filter((c) => c.st === "done")); stopMark(job); return; }
    const d = await openJob(key); if (!d || docKeyOf(p) !== key) return;
    if (job && job.d.state === "running") return; // đang chạy phiên khác: chỉ hiện khi rảnh
    if (d.state === "running" || d.state === "paused-net") d.state = "interrupted";
    job = new Job(d, ui); jobPane = p; LOG = [];
    addResults(job, d.chunks.filter((c) => c.st === "done")); stopMark(job);
    const c = job.firstOpen(); if (!c) return;
    const bar = document.createElement("div"); bar.className = "rec ai"; bar.setAttribute("role", "status");
    bar.innerHTML = `<span>Phiên AI ${d.state === "interrupted" ? "bị gián đoạn" : "đang tạm dừng"} ở đoạn ${c.i + 1}/${job.total}.</span><button data-a="go">Tiếp tục</button><button data-a="drop">Bỏ phiên</button>`;
    bar.addEventListener("click", (e) => { const b = e.target.closest("[data-a]"); if (!b) return; if (b.dataset.a === "go") resume(); else { show(); $("#aiDrop").click(); } });
    p.el.insertBefore(bar, p.el.querySelector(".host"));
    ctx.paintStatus();
  }

  /* ---------- Khoá: kiểm tra, nhập từ file sao lưu ---------- */
  const probeSt = {};
  async function checkKeys() {
    const c = readCfg(), ks = keysOf(c), m = modelOf(); if (!ks.length) return toast("Chưa có khoá API.");
    let i = 0;
    const worker = async () => { while (i < ks.length) { const k = ks[i++]; try { await probe(c, k, m); probeSt[k] = { st: "ok" }; } catch (e) { const kd = errKind(e); probeSt[k] = { st: kd === "bad" ? "bad" : kd === "day" ? "day" : kd === "rate" ? "cool" : "temp", why: String(e.message || e).slice(0, 160) }; } paintKeys(); } };
    await Promise.all([worker(), worker(), worker()]); // tối đa 3 yêu cầu cùng lúc
    if (job && job.pool) for (const x of job.pool.list) { if (probeSt[x.k]?.st === "ok" && (x.st === "bad" || x.st === "temp")) { x.st = "ready"; x.why = ""; } }
    const ok = ks.filter((k) => probeSt[k].st === "ok").length;
    toast(`Đã kiểm tra ${ks.length} khoá với ${m}: ${ok} hợp lệ.`); paintKeys();
  }
  $("#aiCheck").addEventListener("click", checkKeys);
  // Đọc file sao lưu của tab Dịch truyện: chỉ lấy v, keys, keyNames (và thuật ngữ nếu được yêu cầu)
  async function importBackup(file, mode) {
    let d; try { d = JSON.parse(await file.text()); } catch (e) { return toast("File không phải JSON hợp lệ."); }
    if (mode === "terms") {
      const words = [];
      for (const b of Array.isArray(d.books) ? d.books : []) {
        String(b.gl || "").split(/\r?\n/).forEach((l) => { if (/^\s*===/.test(l)) return; const t = l.split(/\s*[=–|]\s*|\s+-\s+/)[0].trim(); if (t) words.push(t); });
        String(b.chars || "").split(/\r?\n/).forEach((l) => { const t = l.split(/\s*[=–|:]\s*|\s+-\s+/)[0].trim(); if (t) words.push(t); });
        for (const box of [b.auto && b.auto.terms, b.auto && b.auto.chars]) if (box && typeof box === "object") Object.values(box).forEach((x) => { if (x && x.s) words.push(String(x.s)); });
      }
      const n = ctx.addWords(words); return toast(`Đã thêm ${fmt(n)} chữ từ bảng thuật ngữ / nhân vật vào từ điển riêng.`);
    }
    if (d.v !== 1) toast(`File sao lưu có phiên bản định dạng "${d.v}", vẫn thử đọc khoá.`, 4000);
    const names = d.keyNames && typeof d.keyNames === "object" ? d.keyNames : {};
    const list = [...new Set((Array.isArray(d.keys) ? d.keys : []).filter((k) => typeof k === "string").map((k) => k.trim()).filter(Boolean))];
    if (!list.length) return toast("File sao lưu không có khoá API.");
    const have = new Set(keysOf(readCfg()));
    $("#aiDT").textContent = "Nhập khoá từ file sao lưu";
    $("#aiDB").innerHTML = `<p class="warn">File sao lưu chứa khoá API dạng văn bản thường. Không đưa vào Git, không chia sẻ.</p><ul class="kl">${list.map((k, i) => `<li><label><input type="checkbox" data-k="${i}" ${have.has(k) ? "disabled" : "checked"}> ${esc((names[k] || "Khoá #" + (i + 1)) + " " + tail(k))}${have.has(k) ? ' <span class="hint">(đã có)</span>' : ""}</label></li>`).join("")}</ul><p class="hint">Khoá được thêm vào cài đặt chung của ứng dụng (dùng chung với tab Dịch truyện).</p>`;
    const go = $("#aiDlg button[value=ok]"); go.disabled = false;
    const ans = await new Promise((res) => { const dl = $("#aiDlg"); dl.returnValue = ""; dl.onclose = () => res(dl.returnValue); dl.showModal(); });
    if (ans !== "ok") return;
    const pick = [...$("#aiDB").querySelectorAll("input[data-k]:checked")].map((x) => list[+x.dataset.k]);
    const nm = {}; pick.forEach((k, i) => (nm[k] = names[k] || "Khoá #" + (keysOf(readCfg()).length + i + 1)));
    const n = addKeys(pick, nm);
    toast(`Đã thêm ${n} khoá. Đang kiểm tra…`); show(); box.querySelector('[data-t="keys"]').click(); checkKeys();
  }
  $("#aiFile").addEventListener("change", (e) => { const f = e.target.files[0]; const mode = e.target.dataset.mode; e.target.value = ""; if (f) importBackup(f, mode); });

  /* ---------- Cài đặt (gắn vào ⚙ của Auto fix) ---------- */
  function cfgHtml() {
    const c = readCfg();
    return `<fieldset class="ai-cfg"><legend>Lớp AI</legend>
      <label>Mô hình <input id="aiModel" value="${esc(prefs.ai.model)}" placeholder="${esc(String(c.model || "").split(",")[0])} (theo tab Dịch truyện)"></label>
      <label>Yêu cầu cùng lúc <input id="aiConc" type="number" min="1" max="8" value="${prefs.ai.conc}"></label>
      <label>Ngưỡng tin cậy <input id="aiConf" type="number" min="0" max="1" step="0.05" value="${prefs.ai.minConf}"></label>
      <label>Cỡ mỗi đoạn gửi AI <select id="aiChunk">${[3000, 6000, 10000].map((n) => `<option value="${n}"${+prefs.ai.chunk === n ? " selected" : ""}>${fmt(n)} ký tự${n === 3000 ? " (soát kỹ nhất, tốn nhất)" : n === 10000 ? " (ít lượt gọi nhất)" : ""}</option>`).join("")}</select></label>
      <label>AI soát <select id="aiScope"><option value="all"${prefs.ai.scope !== "flagged" ? " selected" : ""}>Toàn bộ phạm vi</option><option value="flagged"${prefs.ai.scope === "flagged" ? " selected" : ""}>Chỉ đoạn có nghi vấn offline (tiết kiệm nhất)</option></select></label>
      <label>Trần token vào mỗi lượt quét (0 = không giới hạn) <input id="aiBudget" type="number" min="0" step="1000" value="${prefs.ai.budget}"></label>
      <div class="ud">${keysOf(c).length} khoá (${esc(c.prov || "gemini")}) ·
      <button type="button" data-ai="keys">Nhập khoá từ file sao lưu…</button><button type="button" data-ai="terms">Nhập thuật ngữ từ file sao lưu…</button><button type="button" data-ai="check">Kiểm tra khoá</button>${localStorage.getItem(CONSENT) ? '<button type="button" data-ai="revoke">Rút lại đồng ý gửi dữ liệu</button>' : ""}</div></fieldset>`;
  }
  function cfgChange(t) {
    const m = { aiModel: ["model", (v) => v.trim()], aiConc: ["conc", (v) => Math.max(1, Math.min(8, +v || 3))], aiConf: ["minConf", (v) => Math.max(0, Math.min(1, +v || 0))], aiBudget: ["budget", (v) => Math.max(0, +v || 0)], aiChunk: ["chunk", (v) => +v || 6000], aiScope: ["scope", (v) => (v === "flagged" ? "flagged" : "all")] }[t.id];
    if (!m) return false; prefs.ai[m[0]] = m[1](t.value); savePrefs(); return true;
  }
  function cfgClick(b) {
    const a = b.dataset.ai; if (!a) return false;
    if (a === "keys" || a === "terms") { $("#aiFile").dataset.mode = a; $("#aiFile").click(); }
    else if (a === "check") { show(); box.querySelector('[data-t="keys"]').click(); checkKeys(); }
    else if (a === "revoke") { localStorage.removeItem(CONSENT); toast("Đã rút lại. Lần quét AI tới sẽ hỏi lại."); b.remove(); }
    return true;
  }

  return {
    startFor, checkDoc, cfgHtml, cfgChange, cfgClick,
    handled(issue) { if (job && issue.ai && issue.ai.job === job.d.id) job.markHandled(issue.ai.key); },
    badge() { return job && /^(running|paused|paused-net|paused-keys|interrupted)$/.test(job.d.state) ? `<button class="sbb" data-sb="ai" title="${esc(stateVi(job.d.state))}">AI ${job.done}/${job.total}${job.d.state === "running" ? "" : " ⏸"}</button>` : ""; },
    open: show,
  };
}
