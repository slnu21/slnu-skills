// 중간 문서 모델 — DOCX · HWPX 가 함께 쓰는 블록 나무. 같은 원본 렌더 결과(HTML)와 같은 인쇄 설정(resolvePrint)에서 만듦.
// 블록:
//   { t: "heading", level 1–6, no, text, anchor, pageBreak }      파트 = 1, 페이지 = 2(섹션 자식은 3), 본문 ## = 페이지 단계 + 1 …
//   { t: "para", runs, style: "body"|"lead"|"small"|"term" }
//   { t: "list", ordered, start, anno, items: [{ n?, blocks }] }   anno = 화면 · 도식 영역 설명(번호 원)
//   { t: "table", head: [cell], rows: [[cell]], kind?: "glossary" }  cell = { runs, align: "left"|"center"|"right" }
//   { t: "figure", id, kind: "screen"|"diagram", caption }         그림은 export 가 브라우저로 PNG 로 만들어 채움(figures 맵)
//   { t: "image", src, alt, w, h }                                 본문 그림(data URI)
//   { t: "callout", kind, label, blocks } · { t: "quote", blocks } · { t: "details", summary, blocks }
//   { t: "code", text, lang } · { t: "hr" }
// 글자 조각(run): { text, b, i, code, strike, link, nref, br }
import { resolvePrint, selectParts, numberedPages } from "./print.mjs";
import { parseHtml, hasClass, textOf, find } from "./html-tree.mjs";

const INLINE = new Set(["#text", "a", "strong", "b", "em", "i", "code", "kbd", "span", "br", "sup", "sub", "del", "s", "mark", "small", "abbr", "u", "img", "time", "var", "samp", "q", "cite"]);
const tagOf = (n) => (n.text !== undefined ? "#text" : n.tag);

// 번호 원 글자: ① … ⑳ · ㉑ … ㊿, 그 밖은 (51)
export function circled(n) {
  n = +n;
  if (n >= 1 && n <= 20) return String.fromCodePoint(0x2460 + n - 1);
  if (n >= 21 && n <= 35) return String.fromCodePoint(0x3251 + n - 21);
  if (n >= 36 && n <= 50) return String.fromCodePoint(0x32b1 + n - 36);
  return `(${n})`;
}

// ── 글자 조각 ──
function runsOf(nodes, st = {}, out = [], pre = false) {
  for (const n of nodes) {
    if (n.text !== undefined) {
      const t = pre ? n.text : n.text.replace(/\s+/g, " ");
      if (t) out.push({ text: t, ...st });
      continue;
    }
    const tg = n.tag;
    if (tg === "br") { out.push({ br: true }); continue; }
    if (tg === "a" && hasClass(n, "hash")) continue;
    if (tg === "span" && hasClass(n, "badge")) continue;
    if (tg === "span" && hasClass(n, "card-desc")) { out.push({ text: " — ", ...st }); runsOf(n.children, st, out, pre); continue; }
    if (tg === "span" && hasClass(n, "n-ref")) { out.push({ nref: +(n.attrs["data-n"] || textOf(n)), ...pick(st, "b") }); continue; }
    if (tg === "img") { out.push({ text: n.attrs.alt ? `[${n.attrs.alt}]` : "", ...st }); continue; }
    if (tg === "svg" || tg === "script" || tg === "style") continue;
    const s = { ...st };
    if (tg === "strong" || tg === "b") s.b = true;
    if (tg === "em" || tg === "i" || tg === "cite") s.i = true;
    if (tg === "code" || tg === "kbd" || tg === "samp" || tg === "var") s.code = true;
    if (tg === "del" || tg === "s") s.strike = true;
    if (tg === "a" && /^(https?:|mailto:)/i.test(n.attrs.href || "")) s.link = n.attrs.href;
    runsOf(n.children, s, out, pre);
  }
  return out;
}
const pick = (o, ...k) => Object.fromEntries(k.filter((x) => o[x]).map((x) => [x, o[x]]));

// 앞뒤 빈칸 정리 · 이웃한 같은 모양 조각 합치기
export function tidyRuns(runs) {
  const out = [];
  for (const r of runs) {
    const prev = out[out.length - 1];
    if (prev && r.text !== undefined && prev.text !== undefined && !r.nref && !prev.nref && !r.br && !prev.br && sameStyle(prev, r)) prev.text += r.text;
    else out.push({ ...r });
  }
  // 줄 앞뒤 빈칸
  const trimEdge = (i, side) => { const r = out[i]; if (r && r.text !== undefined) r.text = side === "start" ? r.text.replace(/^\s+/, "") : r.text.replace(/\s+$/, ""); };
  trimEdge(0, "start"); trimEdge(out.length - 1, "end");
  out.forEach((r, i) => { if (r.br) { trimEdge(i - 1, "end"); trimEdge(i + 1, "start"); } });
  return out.filter((r) => r.br || r.nref || (r.text !== undefined && r.text !== ""));
}
const sameStyle = (a, b) => ["b", "i", "code", "strike", "link"].every((k) => (a[k] || false) === (b[k] || false));
export const runsText = (runs) => runs.map((r) => (r.br ? "\n" : r.nref ? circled(r.nref) : r.text)).join("");

// ── 블록 ──
function alignOf(n) {
  const s = (n.attrs.style || "") + " " + (n.attrs.align || "");
  return /center/.test(s) ? "center" : /right/.test(s) ? "right" : "left";
}

function tableOf(t) {
  const head = [], rows = [];
  const rowsIn = (n, into) => { for (const c of n.children) if (c.tag === "tr") into.push(c.children.filter((x) => x.tag === "th" || x.tag === "td").map((x) => ({ runs: tidyRuns(runsOf(x.children)), align: alignOf(x), th: x.tag === "th" }))); };
  for (const c of t.children) {
    if (c.tag === "thead") { const hr = []; rowsIn(c, hr); if (hr[0]) head.push(...hr[0]); }
    else if (c.tag === "tbody" || c.tag === "tfoot") rowsIn(c, rows);
    else if (c.tag === "tr") rowsIn({ children: [c] }, rows);
  }
  if (!head.length && rows.length && rows[0].every((x) => x.th)) head.push(...rows.shift());
  return { t: "table", head, rows };
}

function imageOf(n) {
  const w = parseInt(n.attrs.width, 10), h = parseInt(n.attrs.height, 10);
  return { t: "image", src: n.attrs.src || "", alt: n.attrs.alt || "", w: Number.isFinite(w) ? w : null, h: Number.isFinite(h) ? h : null };
}

// ctx: { base: 본문 ## 의 단계(페이지 단계 + 1 - 2) }
export function blocksOf(nodes, ctx = { base: 2 }) {
  const out = [];
  let inl = [];
  const flush = () => {
    if (!inl.length) return;
    const runs = tidyRuns(runsOf(inl));
    if (runs.length) out.push({ t: "para", runs, style: "body" });
    inl = [];
  };
  for (const n of nodes) {
    const tg = tagOf(n);
    if (tg === "img") { flush(); out.push(imageOf(n)); continue; }   // 본문 그림은 문단 밖 블록으로
    if (INLINE.has(tg)) {
      if (tg === "#text" && !inl.length && !n.text.trim()) continue;
      inl.push(n); continue;
    }
    flush();
    const m = /^h([1-6])$/.exec(tg);
    if (m) { out.push({ t: "heading", level: Math.min(6, +m[1] + ctx.base - 2 + 1), text: runsText(tidyRuns(runsOf(n.children))), anchor: n.attrs.id || null }); continue; }
    if (tg === "p") {
      const kids = n.children.filter((c) => c.text === undefined || c.text.trim());
      if (kids.length && kids.every((c) => c.tag === "img")) { for (const c of kids) out.push(imageOf(c)); continue; }
      const runs = tidyRuns(runsOf(n.children));
      if (runs.length) out.push({ t: "para", runs, style: hasClass(n, "lead") ? "lead" : "body" });
      continue;
    }
    if (tg === "ul" || tg === "ol") {
      const anno = hasClass(n, "anno-list");
      const start = parseInt(n.attrs.start, 10);
      const items = n.children.filter((c) => c.tag === "li").map((li) => {
        const body = anno ? (find(li, (x) => hasClass(x, "li-body")) || li) : li;
        return { n: anno && li.attrs["data-n"] ? +li.attrs["data-n"] : null, blocks: blocksOf(body.children, ctx) };
      });
      out.push({ t: "list", ordered: tg === "ol", start: Number.isFinite(start) ? start : 1, anno, items });
      continue;
    }
    if (tg === "table") { out.push(tableOf(n)); continue; }
    if (tg === "pre") {
      const code = n.children.find((c) => c.tag === "code");
      const lang = code && ((code.attrs.class || "").match(/language-([\w-]+)/) || [])[1];
      out.push({ t: "code", text: textOf(n).replace(/\n$/, ""), lang: lang || null });
      continue;
    }
    if (tg === "blockquote") { out.push({ t: "quote", blocks: blocksOf(n.children, ctx) }); continue; }
    if (tg === "hr") { out.push({ t: "hr" }); continue; }
    if (tg === "details") {
      const sum = n.children.find((c) => c.tag === "summary");
      out.push({ t: "details", summary: sum ? textOf(sum).trim() : "", blocks: blocksOf(n.children.filter((c) => c !== sum), ctx) });
      continue;
    }
    if (tg === "summary") continue;
    if (tg === "figure") {
      const cap = n.children.find((c) => c.tag === "figcaption");
      const caption = cap ? textOf(cap).trim() : (n.attrs["aria-label"] || "");
      if (hasClass(n, "missing")) { out.push({ t: "para", runs: [{ text: `[${caption || "그림 없음"}]`, i: true }], style: "small" }); continue; }
      const kind = hasClass(n, "screen") ? "screen" : hasClass(n, "diagram") ? "diagram" : null;
      if (kind && n.attrs.id) { out.push({ t: "figure", id: n.attrs.id, kind, caption }); continue; }
      const img = find(n, (x) => x.tag === "img");
      if (img) out.push(imageOf(img));
      if (caption) out.push({ t: "para", runs: [{ text: caption }], style: "caption" });
      continue;
    }
    if (tg === "svg") continue;   // 떠도는 SVG(도식은 figure 로 처리)
    if (tg === "div" || tg === "section" || tg === "article" || tg === "main" || tg === "aside" || tg === "nav" || tg === "header" || tg === "footer") {
      if (hasClass(n, "callout")) {
        const lab = n.children.find((c) => c.tag === "span" && hasClass(c, "label"));
        const kind = ["note", "tip", "important", "warn", "danger"].find((k) => hasClass(n, k)) || "note";
        out.push({ t: "callout", kind, label: lab ? textOf(lab).trim() : "", blocks: blocksOf(n.children.filter((c) => c !== lab), ctx) });
        continue;
      }
      if (hasClass(n, "legend")) {   // 도식 범례: 역할 이름을 · 로 이어 한 줄
        const items = n.children.filter((c) => c.tag === "span").map((c) => textOf(c).trim()).filter(Boolean);
        if (items.length) out.push({ t: "para", runs: [{ text: items.join("  ·  ") }], style: "small" });
        continue;
      }
      out.push(...blocksOf(n.children, ctx));
      continue;
    }
    out.push(...blocksOf(n.children || [], ctx));
  }
  flush();
  return out;
}

export function pageBlocks(html, pageLevel = 2) {
  return blocksOf(parseHtml(html).children, { base: pageLevel });
}

// 그림 블록 모으기(브라우저로 PNG 를 만들 대상)
export function collectBlocks(blocks, pred, out = []) {
  for (const b of blocks) {
    if (pred(b)) out.push(b);
    if (b.blocks) collectBlocks(b.blocks, pred, out);
    if (b.items) for (const it of b.items) collectBlocks(it.blocks, pred, out);
  }
  return out;
}

// prep(prepareBook) + 산출물 → { set, toc, body, figures: [figure 블록], images: [image 블록] }
export function docModel(prep, { deliverable = null } = {}) {
  const set = resolvePrint(prep, { deliverable });
  const { tree, rendered, terms, lang } = prep;
  const LB = set.LB;
  const parts = selectParts(tree, set.parts);
  const body = [], toc = [];
  const pages = numberedPages(parts, set.numbering);
  parts.forEach((part, i) => {
    const pno = set.numbering ? `${i + 1}.` : "";
    toc.push({ level: 1, no: pno, title: part.title, target: `part-${part.id}` });
    body.push({ t: "heading", level: 1, no: pno, text: part.title, anchor: `part-${part.id}`, pageBreak: true });
    for (const it of pages.filter((x) => x.part === part)) {
      const p = it.page;
      toc.push({ level: it.depth, no: it.no, title: p.title, target: `pg-${p.id}` });
      body.push({ t: "heading", level: it.depth, no: it.no, text: p.title, anchor: `pg-${p.id}` });
      if (p.type === "glossary") {
        const items = [...terms].sort((a, b) => a.term.localeCompare(b.term, lang === "ko" ? "ko" : "en"));
        body.push({ t: "table", kind: "glossary", head: [{ runs: [{ text: LB.term }] }, { runs: [{ text: LB.def }] }], rows: items.map((g) => [{ runs: [{ text: g.term, b: true }, ...(g.alt ? [{ br: true }, { text: g.alt }] : [])] }, { runs: [{ text: g.def }] }]) });
      } else body.push(...pageBlocks(rendered.get(p.id).html, it.depth));
    }
  });
  return { set, toc, body, lang, figures: collectBlocks(body, (b) => b.t === "figure"), images: collectBlocks(body, (b) => b.t === "image") };
}

// ── 작성기 공용 도우미 ──
// 색: 테마 토큰 + 인쇄 설정(보안 · 표지 강조)
export function paletteOf(theme, set) {
  const c = (theme && theme.color) || {};
  const hex = (v, d) => (/^#[0-9a-f]{6}$/i.test(String(v || "")) ? String(v).toUpperCase() : d);
  const brand = hex(c.brand, "#3A5CCC");
  return {
    brand, soft: hex(c["brand-soft"], "#E9EEFC"), th: hex(c["table-head"], brand), onTh: hex(c["on-table-head"], "#FFFFFF"),
    ink: hex(c.ink, "#1B1F24"), ink2: hex(c["ink-2"], "#4A525C"), ink3: hex(c["ink-3"], "#7A838E"), line: "#B4BBC4", rule: hex(c.line, "#E3E6EA"),
    codeBg: hex(c["bg-soft"], "#F6F7F9"), mark: hex(c.mark, "#E5484D"),
    note: hex(c.note, brand), tip: hex(c.tip, "#2F8A5B"), warn: hex(c.warn, "#B7791F"), danger: hex(c.danger, "#C53B3B"), important: brand,
    accent: hex(set && set.cover && set.cover.accent, null), sec: hex(set && set.security && set.security.color, "#C00000")
  };
}
// 흰 바탕에 섞은 옅은 색(콜아웃 배경 등)
export function tint(hex, k = 0.08) {
  const n = parseInt(String(hex).slice(1), 16);
  const mix = (v) => Math.round(255 - (255 - v) * k).toString(16).padStart(2, "0");
  return "#" + [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(mix).join("").toUpperCase();
}

// "22mm" · "2cm" · "1in" · 22 → mm
export function toMm(v, d = 20) {
  if (typeof v === "number") return v;
  const m = String(v ?? "").trim().match(/^([\d.]+)\s*(mm|cm|in|pt|px)?$/);
  if (!m) return d;
  const n = parseFloat(m[1]);
  return { mm: n, cm: n * 10, in: n * 25.4, pt: (n * 25.4) / 72, px: (n * 25.4) / 96 }[m[2] || "mm"];
}
const PAPER = { A4: [210, 297], A3: [297, 420], B5: [182, 257], LETTER: [215.9, 279.4], LEGAL: [215.9, 355.6] };
// 쪽 크기 · 여백(mm). 머리말 · 꼬리말은 여백 안쪽 가장자리에서 8–10mm
export function pageGeometry(set) {
  const sz = String((set.page && set.page.size) || "A4").toUpperCase().split(/\s+/);
  const [w, h] = PAPER[sz[0]] || PAPER.A4;
  const land = sz.includes("LANDSCAPE");
  const [top, right, bottom, left] = (set.page.margin || ["22mm", "20mm", "20mm", "20mm"]).map((v) => toMm(v));
  return { w: land ? h : w, h: land ? w : h, top, right, bottom, left, header: Math.max(6, Math.min(12, top - 10)), footer: Math.max(6, Math.min(12, bottom - 9)), cw: (land ? h : w) - left - right };
}

// 머리말 · 꼬리말 한 칸 → 조각 [{ logo }, { text }, { field: "page"|"pages" }] + 보안 표시 여부
export function slotParts(tpl, vars) {
  let t = String(tpl ?? "").trim();
  const parts = [];
  const m = t.match(/^@(customer|vendor)\b\s*/);
  if (m) { parts.push({ logo: m[1] }); t = t.slice(m[0].length); }
  const missing = [];
  for (const piece of t.split(/(\{pages?\})/)) {
    if (piece === "{page}") parts.push({ field: "page" });
    else if (piece === "{pages}") parts.push({ field: "pages" });
    else if (piece) {
      const r = String(piece).replace(/\{([a-zA-Z][\w.]*)(?::(\d+))?\}/g, (_, k, pad) => { const v = vars[k]; if (v === undefined || v === null || v === "") { missing.push(k); return ""; } return pad ? String(v).padStart(+pad, "0") : String(v); });
      if (r) parts.push({ text: r });
    }
  }
  return { parts, security: /\{security\}/.test(String(tpl ?? "")), missing };
}

// 표 열 너비: 열마다 가장 긴 줄(한글 2칸)로 비례 배분. 너무 좁거나 넓은 열을 막음
export function colWidths(head, rows, total, { min = 0.07, cap = 46 } = {}) {
  const n = Math.max(head.length, ...rows.map((r) => r.length), 1);
  const need = Array(n).fill(3);
  const measure = (cells, extra) => cells.forEach((c, i) => {
    for (const line of runsText(c.runs || []).split("\n")) need[i] = Math.max(need[i], Math.min(cap, textWidthOf(line) + extra));
  });
  measure(head, 2);
  rows.forEach((r) => measure(r, 1));
  const sum = need.reduce((a, b) => a + b, 0);
  let w = need.map((x) => Math.max(total * min, (total * x) / sum));
  const k = total / w.reduce((a, b) => a + b, 0);
  w = w.map((x) => x * k);
  return w;
}
function textWidthOf(s) {
  let w = 0;
  for (const ch of String(s ?? "")) { const c = ch.codePointAt(0); w += (c >= 0x1100 && (c <= 0x115f || (c >= 0x2e80 && c <= 0xa4cf) || (c >= 0xac00 && c <= 0xd7a3) || (c >= 0xf900 && c <= 0xfaff) || (c >= 0xff00 && c <= 0xff60))) ? 2 : 1; }
  return w;
}
export const ID_LIKE = /^[A-Z][A-Z0-9]*(-[A-Z0-9]+)+$/;

// 고객 양식의 빈칸: {{문서명}} · {{docNo}} … — 이름(영문 · 한글) → 값
export const PLACEHOLDER_ALIASES = {
  doc: ["문서명", "산출물명", "title"], docNo: ["문서번호", "문서 번호", "number"], version: ["버전", "문서버전"], project: ["사업명", "프로젝트명", "과제명"],
  customer: ["발주기관", "고객사", "고객"], vendor: ["수행사", "수행기관", "작성기관"], date: ["작성일", "일자", "날짜"], security: ["보안등급", "보안 등급"],
  status: ["상태"], docEn: ["영문명", "영문 문서명"], product: ["제품명", "시스템명"], phase: ["단계"], author: ["작성자"], reviewer: ["검토자"], approver: ["승인자"], year: ["연도"]
};
export function placeholderValues(set) {
  const v = set.vars;
  const person = (k) => { const p = set.people && set.people[k]; return !p ? "" : typeof p === "string" ? p : p.name || ""; };
  const base = { doc: v.doc, docNo: v.docNo, version: v.version, project: v.project, customer: v.customerFull, vendor: v.vendorFull, customerShort: v.customer, vendorShort: v.vendor, date: v.date, security: v.security, status: v.status, docEn: set.docEn, product: v.product, phase: v.phase, year: v.year, author: person("author"), reviewer: person("reviewer"), approver: person("approver") };
  const out = { ...base };
  for (const [k, names] of Object.entries(PLACEHOLDER_ALIASES)) for (const nm of names) out[nm] = base[k];
  return out;
}

// XML 글자 마디(<w:t> · <hp:t>)를 문서 순서로 이어 {{이름}} 을 찾아 채움 — 빈칸이 여러 조각(run)으로 쪼개져 있어도 됨.
//   첫 조각에 값을 넣고 나머지 조각에서 빈칸 글자를 지움(그 조각의 글자 모양은 유지). 모르는 이름은 그대로 두고 unknown 에.
export function fillPlaceholders(xml, textTag, values) {
  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
  const unesc = (s) => String(s).replace(/&(lt|gt|quot|apos|amp);/g, (m, k) => ({ lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" }[k]));
  const re = new RegExp(`(<${textTag}(?:\\s[^>]*)?>)([\\s\\S]*?)(</${textTag}>)`, "g");
  const nodes = [];
  let full = "";
  for (const m of xml.matchAll(re)) { const text = unesc(m[2]); nodes.push({ index: m.index, len: m[0].length, open: m[1], close: m[3], text, off: full.length }); full += text; }
  const found = [], unknown = [], used = [];
  for (const m of full.matchAll(/\{\{\s*([^{}\n]{1,40}?)\s*\}\}/g)) found.push({ s: m.index, e: m.index + m[0].length, key: m[1] });
  if (!found.length) return { xml, used, unknown };
  for (const f of found.reverse()) {
    if (!(f.key in values)) { unknown.push(f.key); continue; }
    used.push(f.key);
    const val = String(values[f.key] ?? "");
    const a = nodes.findIndex((n) => f.s >= n.off && f.s < n.off + n.text.length);
    const b = nodes.findIndex((n) => f.e - 1 >= n.off && f.e - 1 < n.off + n.text.length);
    if (a < 0 || b < 0) continue;
    const A = nodes[a], B = nodes[b];
    const tail = B.text.slice(f.e - B.off);
    A.text = A.text.slice(0, f.s - A.off) + val + (a === b ? tail : "");
    for (let i = a + 1; i < b; i++) nodes[i].text = "";
    if (b !== a) B.text = tail;
  }
  // 뒤에서부터 바꿔 넣음(위치가 밀리지 않게)
  let out = xml;
  for (const n of [...nodes].reverse()) {
    let open = n.open;
    if (textTag === "w:t" && /^\s|\s$/.test(n.text) && !/xml:space=/.test(open)) open = open.replace(/>$/, ' xml:space="preserve">');
    out = out.slice(0, n.index) + open + esc(n.text) + n.close + out.slice(n.index + n.len);
  }
  return { xml: out, used: [...new Set(used)], unknown: [...new Set(unknown)] };
}

// 문서 모델 → 글자만(검사 · 미리보기용)
export function modelText(blocks) {
  const out = [];
  const walk = (bs) => {
    for (const b of bs) {
      if (b.t === "heading") out.push(`${b.no ? b.no + " " : ""}${b.text}`);
      else if (b.t === "para") out.push(runsText(b.runs));
      else if (b.t === "table") { out.push(b.head.map((c) => runsText(c.runs)).join(" | ")); for (const r of b.rows) out.push(r.map((c) => runsText(c.runs)).join(" | ")); }
      else if (b.t === "figure") out.push(`[그림 ${b.id}] ${b.caption}`);
      else if (b.t === "code") out.push(b.text);
      else if (b.t === "callout") { out.push(`[${b.label}]`); walk(b.blocks); }
      else if (b.t === "details") { out.push(b.summary); walk(b.blocks); }
      else if (b.t === "quote") walk(b.blocks);
      else if (b.t === "list") b.items.forEach((it, i) => { const sub = []; const save = out.length; walk(it.blocks); const added = out.splice(save); sub.push(...added); out.push(`${it.n ? circled(it.n) : b.ordered ? `${b.start + i}.` : "•"} ${sub.join(" / ")}`); });
    }
  };
  walk(blocks);
  return out.join("\n");
}
