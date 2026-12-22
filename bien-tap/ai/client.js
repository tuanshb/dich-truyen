// Gọi AI cho trình biên tập (§9.2, §9.5), bám theo cách tab Dịch truyện (dich-truyen.html) gọi Gemini:
// cùng endpoint generativelanguage v1beta, khoá truyền bằng header x-goog-api-key, cùng cách đọc lỗi 429 (quotaId,
// retryDelay, limit 0), cùng nhận diện khoá bị từ chối (401/402/403, API_KEY_INVALID). Khoá lấy từ cài đặt chung
// localStorage "dichtruyen:cfg" (cùng nguồn gốc trang). Không bao giờ ghi hay hiển thị khoá đầy đủ: chỉ nhãn + 4 ký tự cuối.

export const CFG_KEY = "dichtruyen:cfg";
export function readCfg() {
  const c = { prov: "gemini", key: "", model: "gemini-2.5-flash", base: "", names: {}, rpd: 0 };
  try { Object.assign(c, JSON.parse(localStorage.getItem(CFG_KEY) || "{}")); } catch (e) { /* cài đặt hỏng */ }
  return c;
}
const allKeysOf = (c) => [...new Set(String(c.key || "").split(/[;\n]+/).map((x) => x.trim()).filter(Boolean))];
// Key tạm tắt ở tab Dịch truyện (cfg.off) cũng không dùng khi soát lỗi bằng AI
export const keysOf = (c) => allKeysOf(c).filter((k) => !(c.off && c.off[k]));
export const tail = (k) => "…" + String(k).slice(-4);
export const labelOf = (c, k, i) => ((c.names && c.names[k]) || "Khoá #" + (i + 1)) + " " + tail(k);
// Thêm khoá vào cài đặt chung (dùng cho "Nhập từ file sao lưu"), giữ nguyên các trường khác
export function addKeys(list, names) {
  let c = {}; try { c = JSON.parse(localStorage.getItem(CFG_KEY) || "{}") || {}; } catch (e) { c = {}; }
  const have = allKeysOf(c), add = list.filter((k) => !have.includes(k));
  c.key = [...have, ...add].join("\n");
  c.names = Object.assign({}, names || {}, c.names || {});
  localStorage.setItem(CFG_KEY, JSON.stringify(c));
  return add.length;
}

const SAFETY = ["HARM_CATEGORY_HARASSMENT", "HARM_CATEGORY_HATE_SPEECH", "HARM_CATEGORY_SEXUALLY_EXPLICIT", "HARM_CATEGORY_DANGEROUS_CONTENT"].map((category) => ({ category, threshold: "BLOCK_NONE" }));
const BLOCK_FR = /^(?:SAFETY|RECITATION|PROHIBITED_CONTENT|BLOCKLIST|SPII|LANGUAGE|IMAGE_SAFETY)$/;
const noThink = {};
const thinkCfg = (m) => (noThink[m] ? {} : /^gemini-2\.5-flash/.test(m) ? { thinkingConfig: { thinkingBudget: 0 } } : /^gemini-3[\w.-]*flash/.test(m) ? { thinkingConfig: { thinkingLevel: "minimal" } } : {});
const PRESET = { openai: "https://api.openai.com/v1", deepseek: "https://api.deepseek.com/v1", openrouter: "https://openrouter.ai/api/v1", groq: "https://api.groq.com/openai/v1" };

function fail(r, j) {
  const e = new Error((j && j.error && j.error.message) || "Lỗi " + r.status);
  e.status = r.status; e.ra = +(r.headers && r.headers.get("retry-after")) || 0;
  try { e.detail = JSON.stringify((j && j.error) || j).slice(0, 4000); } catch (x) { /* bỏ qua */ }
  return e;
}
// Một lượt gọi. Trả về { text, u: { i, o } }. Ném lỗi có e.status / e.blocked / e.net.
export async function call(c, k, model, sys, user, sig) {
  const m = model.trim();
  let r;
  try {
    if (c.prov === "gemini") {
      const gc = Object.assign({ temperature: 0.2, responseMimeType: "application/json", maxOutputTokens: 8192 }, thinkCfg(m));
      r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`, { method: "POST", signal: sig, headers: { "Content-Type": "application/json", "x-goog-api-key": k }, body: JSON.stringify({ systemInstruction: { parts: [{ text: sys }] }, contents: [{ role: "user", parts: [{ text: user }] }], safetySettings: SAFETY, generationConfig: gc }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { const e = fail(r, j); if (r.status === 400 && gc.thinkingConfig && /thinking/i.test(e.message)) { noThink[m] = true; e.retryNow = true; } throw e; }
      const um = j.usageMetadata || {}, u = { i: um.promptTokenCount || 0, o: (um.candidatesTokenCount || 0) + (um.thoughtsTokenCount || 0) };
      const pf = j.promptFeedback || {}; if (pf.blockReason) throw Object.assign(new Error("Bị bộ lọc chặn (" + pf.blockReason + ")"), { blocked: pf.blockReason });
      const cd = (j.candidates || [])[0] || {}, fr = cd.finishReason || "";
      if (BLOCK_FR.test(fr)) throw Object.assign(new Error("Bị bộ lọc chặn (" + fr + ")"), { blocked: fr });
      const p = (cd.content || {}).parts || [];
      return { text: p.filter((x) => !x.thought).map((x) => x.text || "").join(""), u, trunc: fr === "MAX_TOKENS" };
    }
    const base = (String(c.base || "").trim() || PRESET[c.prov] || "").replace(/\/+$/, "");
    if (!base) throw new Error("Chưa có Base URL của nhà cung cấp (đặt ở tab Dịch truyện).");
    r = await fetch(base + "/chat/completions", { method: "POST", signal: sig, headers: { "Content-Type": "application/json", Authorization: "Bearer " + k }, body: JSON.stringify({ model: m, temperature: 0.2, messages: [{ role: "system", content: sys }, { role: "user", content: user }] }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw fail(r, j);
    const ch = (j.choices || [])[0]; if (!ch) throw new Error("Nhà cung cấp không trả về nội dung.");
    if (ch.finish_reason === "content_filter") throw Object.assign(new Error("Bị bộ lọc chặn"), { blocked: "content_filter" });
    const uo = j.usage || {};
    return { text: (ch.message && ch.message.content) || "", u: { i: uo.prompt_tokens || 0, o: uo.completion_tokens || 0 }, trunc: ch.finish_reason === "length" };
  } catch (e) {
    if (e.name === "AbortError") throw e;
    if (!r && !e.status && !e.blocked) e.net = true; // fetch không tới được máy chủ: lỗi mạng
    throw e;
  }
}

/* ---------- Phân loại lỗi (giống errKind / quotaOf của tab Dịch truyện) ---------- */
export function quotaOf(e) {
  const d = String(e.detail || ""), t = d + " " + String(e.message || "");
  const ids = [...d.matchAll(/"quotaId"\s*:\s*"([^"]+)"/g)].map((x) => x[1]), idt = ids.join(" ");
  const dm = d.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/);
  const lim0 = /"quotaValue"\s*:\s*"0"/.test(d) || /limit:\s*0(?!\d)/.test(t);
  const kind = lim0 ? "nomodel" : /PerDay|Daily/i.test(idt) || (!ids.length && /per ?day|PerDay|per-day|daily/i.test(t)) ? "day" : /Token/i.test(idt) ? "tpm" : /PerMinute/i.test(idt) ? "rpm" : "";
  return { kind, ids, delay: dm ? +dm[1] : 0 };
}
// "bad" khoá bị từ chối · "day" hết hạn mức ngày · "rate" giới hạn theo phút / quá tải · "temp" 5xx, timeout · "net" mạng · "other"
export function errKind(e) {
  if (e.net) return "net";
  const t = String(e.message || "") + " " + String(e.detail || "");
  if ([401, 402, 403].includes(e.status) || (e.status === 400 && /API[ _]?key[ _]?(not valid|invalid|expired)|API_KEY_INVALID|API key expired/i.test(t))) return "bad";
  if (e.status === 429) {
    if (/insufficient_quota|insufficient balance/i.test(t)) return "bad";
    const q = quotaOf(e); if (q.kind === "day" || q.kind === "nomodel") return "day";
    return "rate";
  }
  if (e.status >= 500 || e.status === 408) return "temp";
  return "other";
}
export function retryMs(e) {
  const q = quotaOf(e); let s = q.delay;
  if (!s) { const t = String(e.detail || e.message || ""), m = t.match(/retryDelay\W+(\d+(?:\.\d+)?)s/i) || t.match(/retry in (\d+(?:\.\d+)?)\s*s/i); s = m ? +m[1] : 0; }
  if (!s && e.ra) s = e.ra;
  return s ? Math.min(120000, Math.max(3000, Math.ceil(s * 1000) + 1000 + Math.random() * 2000)) : 65000;
}
// Hạn mức ngày của Gemini làm mới lúc 0 giờ giờ Thái Bình Dương
export function dayReset(prov) {
  const now = Date.now();
  if (prov !== "gemini") return (Math.floor(now / 864e5) + 1) * 864e5;
  const p = {}; new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hourCycle: "h23", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(now).forEach((x) => (p[x.type] = +x.value));
  return now + (86400 - (p.hour * 3600 + p.minute * 60 + p.second)) * 1000;
}

/* ---------- Đếm lượt trong ngày và trạng thái khoá dùng chung với tab Dịch truyện ---------- */
const ptDay = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(Date.now());
const kId = (k, m) => String(k).slice(-10) + "|" + m;
function kday() { let d = {}; try { d = JSON.parse(localStorage.getItem("dichtruyen:kday") || "{}") || {}; } catch (e) { d = {}; } if (d.d !== ptDay()) d = { d: ptDay(), n: {} }; return d; }
export const kUsed = (k, m) => kday().n[kId(k, m)] || 0;
export function kCount(k, m) { const d = kday(), id = kId(k, m); d.n[id] = (d.n[id] || 0) + 1; try { localStorage.setItem("dichtruyen:kday", JSON.stringify(d)); } catch (e) { /* đầy */ } }
function kstat() { try { return JSON.parse(localStorage.getItem("dichtruyen:keystat") || "{}") || {}; } catch (e) { return {}; } }
// Khoá đã bị tab Dịch truyện đánh dấu hết lượt ngày với đúng model này
export function sharedDayLock(c, k, m) { const t = kstat()[k]; return t && t.s === "day" && t.prov === c.prov && t.model === m && t.until > Date.now() ? t.until : 0; }
export function sharedMark(c, k, s, m, x) { const all = kstat(); all[k] = Object.assign({ s, at: Date.now(), prov: c.prov, model: m }, x); try { localStorage.setItem("dichtruyen:keystat", JSON.stringify(all)); } catch (e) { /* đầy */ } }

/* ---------- Bộ xoay khoá ---------- */
// Trạng thái: ready · busy · cool (theo phút) · day (hết lượt ngày) · bad (bị từ chối, loại khỏi vòng) · temp (lỗi tạm)
export class KeyPool {
  constructor(c, model) {
    this.c = c; this.model = model;
    this.list = keysOf(c).map((k, i) => ({ k, label: labelOf(c, k, i), st: "ready", until: 0, n: 0, err: 0, last: 0, why: "", fails: 0 }));
    const now = Date.now();
    for (const x of this.list) { const u = sharedDayLock(c, x.k, model); if (u > now) Object.assign(x, { st: "day", until: u, why: "Tab Dịch truyện đã ghi nhận hết lượt ngày" }); }
  }
  refresh() { const now = Date.now(); for (const x of this.list) if ((x.st === "cool" || x.st === "day" || x.st === "temp") && x.until <= now) { x.st = "ready"; x.why = ""; } }
  pick() {
    this.refresh();
    const ok = this.list.filter((x) => x.st === "ready");
    ok.sort((a, b) => kUsed(a.k, this.model) - kUsed(b.k, this.model) || a.last - b.last);
    const x = ok[0]; if (x) { x.st = "busy"; x.last = Date.now(); x.n++; }
    return x || null;
  }
  // Thời điểm sớm nhất có khoá dùng lại được (Infinity nếu mọi khoá đều bị từ chối)
  nextFree() { this.refresh(); if (this.list.some((x) => x.st === "ready" || x.st === "busy")) return Date.now(); const t = this.list.filter((x) => x.st !== "bad").map((x) => x.until); return t.length ? Math.min(...t) : Infinity; }
  ok(x) { x.st = "ready"; x.fails = 0; x.why = ""; kCount(x.k, this.model); }
  // Trả về loại lỗi để bên gọi ghi nhật ký
  fail(x, e) {
    const kind = errKind(e), why = String(e.message || e).replace(/\s+/g, " ").slice(0, 160);
    if (kind === "net") { x.st = "ready"; return kind; } // lỗi mạng không phải lỗi của khoá
    x.err++;
    if (kind !== "other" && kind !== "temp") kCount(x.k, this.model);
    if (kind === "bad") { Object.assign(x, { st: "bad", until: 0, why: (e.status ? "HTTP " + e.status + ": " : "") + why }); sharedMark(this.c, x.k, "bad", this.model, { why }); }
    else if (kind === "day") { const u = dayReset(this.c.prov); Object.assign(x, { st: "day", until: u, why }); sharedMark(this.c, x.k, "day", this.model, { until: u, why }); }
    else if (kind === "rate") { x.fails++; const w = Math.min(600000, retryMs(e) * 2 ** Math.min(x.fails - 1, 3) * (0.85 + Math.random() * 0.3)); Object.assign(x, { st: "cool", until: Date.now() + w, why }); }
    else { x.fails++; const w = Math.min(300000, 5000 * 2 ** Math.min(x.fails, 5) * (0.75 + Math.random() * 0.5)); Object.assign(x, { st: "temp", until: Date.now() + w, why }); }
    return kind;
  }
  release(x) { if (x.st === "busy") x.st = "ready"; }
  snapshot() { return this.list.map(({ k, ...r }) => ({ ...r, tail: tail(k) })); }
}

// Kiểm tra khoá bằng một yêu cầu nhỏ, không tốn lượt (Gemini: đọc thông tin model)
export async function probe(c, k, model) {
  const sig = AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined;
  if (c.prov === "gemini") {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}`, { signal: sig, headers: { "x-goog-api-key": k } });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw fail(r, j); return true;
  }
  await call(c, k, model, "Trả lời {\"ok\":true}", "OK", sig); return true;
}
