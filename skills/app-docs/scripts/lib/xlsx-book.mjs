// 책 → XLSX 통합 문서 모델: 표지 시트(문서 정보 · 결재) · 개정 이력 시트 · 표가 있는 페이지마다 시트 하나.
// 한 페이지에 머리 행이 같은 표가 여럿이면(요구사항 묶음 등) 「구분」 열을 앞에 붙여 하나로 합침 → 거르기 · 틀 고정이 한 번에.
// 인쇄 설정 · 문서번호 · 머리말/꼬리말 해석은 PDF 와 같은 resolvePrint 를 씀.
import { loc } from "./config.mjs";
import { resolvePrint, selectParts, numberedPages, personOf, formatDate, isoOf, fillTokens } from "./print.mjs";
import { textWidth, xlsxHeaderText, colName } from "./xlsx.mjs";

const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", nbsp: " " };
export function htmlText(s) {
  return String(s ?? "")
    .replace(/<a class="hash"[^>]*>[\s\S]*?<\/a>/g, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (m, k) => (ENT[k] !== undefined ? ENT[k] : k[0] === "#" ? String.fromCodePoint(k[1] === "x" || k[1] === "X" ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10)) : m))
    .replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").trim();
}

// 렌더 HTML → 표 목록 [{ heading, headers: [..], rows: [[..]] }] — heading = 바로 앞 h2 · h3 글자
export function extractTables(html) {
  const out = [];
  let heading = "";
  for (const m of String(html).matchAll(/<h([23])\b[^>]*>([\s\S]*?)<\/h\1>|<table\b[\s\S]*?<\/table>/g)) {
    if (m[1]) { heading = htmlText(m[2]); continue; }
    const t = m[0];
    const rowsOf = (part) => [...part.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map((r) => [...r[1].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => htmlText(c[1])));
    const thead = (t.match(/<thead\b[\s\S]*?<\/thead>/) || [""])[0];
    const tbody = (t.match(/<tbody\b[\s\S]*?<\/tbody>/) || [t.replace(thead, "")])[0];
    const headers = rowsOf(thead)[0] || [];
    const rows = rowsOf(tbody).filter((r) => r.length);
    if (headers.length || rows.length) out.push({ heading, headers: headers.length ? headers : rows.shift() || [], rows });
  }
  return out;
}

// 같은 머리 행끼리 묶음(처음 나온 순서). 둘 이상이면 「구분」 열 = 각 표의 제목
export function groupTables(tables, groupLabel = "구분") {
  const groups = new Map();
  for (const t of tables) {
    const key = t.headers.join("\u0001");
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(t);
  }
  return [...groups.values()].map((list) => list.length === 1
    ? { title: list[0].heading, headers: list[0].headers, rows: list[0].rows, merged: false }
    : { title: list.map((t) => t.heading).filter(Boolean).join(" · "), headers: [groupLabel, ...list[0].headers], rows: list.flatMap((t) => t.rows.map((r) => [t.heading, ...r])), merged: true });
}

// 엑셀 글꼴: 시스템 글꼴이면 그 이름, 내장 웹 글꼴(Pretendard 등)이면 받는 쪽에 없을 수 있어 기본 글꼴로
export function excelFont(theme, lang) {
  const f = theme && theme.font && theme.font.body;
  if (f && f.source === "system" && f.family) return String(f.family).split(",")[0].replace(/["']/g, "").trim();
  return lang === "ko" ? "맑은 고딕" : "Calibri";
}

// 머리말/꼬리말 칸: 로고(@customer)는 빼고 글자만. {page} · {pages} → &P · &N
export function excelSlot(tpl, vars, secColor) {
  let t = String(tpl ?? "").trim().replace(/^@(customer|vendor)\b\s*/, "");
  if (!t) return "";
  const isSec = /\{security\}/.test(t);
  const text = t.split(/(\{pages?\})/).map((p) => (p === "{page}" || p === "{pages}" ? p : fillTokens(p, vars).text)).join("");
  return text.trim() ? xlsxHeaderText(text, isSec ? { bold: true, color: secColor } : {}) : "";
}

const ID_LIKE = /^[A-Z][A-Z0-9]*(-[A-Z0-9]+)+$/;

// prep(prepareBook 결과) → { wb, report }
// logos: { customer: { png, w, h }, vendor: { png, w, h } } — 표지에 넣을 PNG(SVG 는 export.mjs 가 그림으로 바꿔 줌)
export function bookWorkbook(prep, { deliverable = null, logos = {} } = {}) {
  const set = resolvePrint(prep, { deliverable });
  const { book, lang, rendered, terms } = prep;
  const LB = set.LB, v = set.vars;
  const c = book.theme.color || {};
  const brand = c.brand || "#3a5ccc", soft = c["brand-soft"] || "#e9eefc";
  const th = c["table-head"] || brand, onTh = c["on-table-head"] || "#ffffff";
  const sec = set.security ? set.security.color : "#c00000";
  const font = excelFont(book.theme, lang);
  const styles = {
    title: { bold: true, size: 15, color: "#1b1f24" }, sub: { size: 9.5, color: "#5b636d", wrap: true }, h2: { bold: true, size: 11, color: brand },
    th: { bold: true, size: 9.5, color: onTh, fill: th, border: true, h: "center", wrap: true },
    td: { size: 9.5, border: true, wrap: true, v: "top" }, tdc: { size: 9.5, border: true, h: "center", v: "top" }, tdId: { size: 9.5, border: true, color: brand, v: "top" },
    k: { bold: true, size: 9.5, fill: soft, border: true }, kc: { bold: true, size: 9.5, fill: soft, border: true, h: "center" },
    coverTitle: { bold: true, size: 24, color: brand }, coverSub: { size: 10, color: "#5b636d" }, coverProj: { bold: true, size: 11, color: "#4a525c" },
    sec: { bold: true, size: 12, color: sec, h: "center", border: { color: sec } }, tag: { bold: true, size: 10, color: brand, h: "center", border: { color: brand } },
    sign: { size: 9.5, border: true }
  };
  const header = {}, footer = {};
  for (const [k, pos] of [["l", "left"], ["c", "center"], ["r", "right"]]) {
    const h = excelSlot(set.header[pos], v, sec), f = excelSlot(set.footer[pos], v, sec);
    if (h) header[k] = h;
    if (f) footer[k] = f;
  }
  const page = (landscape) => ({ landscape, fitWidth: true, header, footer, margins: { left: 0.6, right: 0.6, top: 0.9, bottom: 0.8, header: 0.35, footer: 0.35 } });
  const sheets = [];
  const report = { sheets: [], skipped: [], warnings: [...set.warnings] };

  // ── 표지 ──
  {
    const rows = [], images = [];
    const put = (r, cells, h) => { rows[r] = { h, cells }; };
    if (set.security) put(0, [null, { v: set.security.label, s: "sec", span: [5, 1] }], 22);
    else if (set.label) put(0, [null, { v: set.label, s: "tag", span: [2, 1] }], 20);
    put(1, [], 46);
    const lg = (who, col, alignRight) => {
      const L = logos[who];
      if (!L) return;
      const h = 44, w = Math.round(h * (L.w / L.h));
      images.push({ png: L.png, w, h, col, row: 1, dx: alignRight ? Math.max(0, 120 - w) : 4, dy: 8, alt: who === "customer" ? v.customerFull : v.vendorFull, name: who });
    };
    lg("customer", 1, false); if (logos.vendor) lg("vendor", 5, true);
    put(3, [null, { v: v.doc, s: "coverTitle", span: [5, 1] }], 36);
    if (set.docEn) put(4, [null, { v: set.docEn, s: "coverSub", span: [5, 1] }]);
    if (v.project) put(5, [null, { v: v.project, s: "coverProj", span: [5, 1] }]);
    let r = 7;
    const info = [["doc", v.doc], ["docNo", v.docNo], ["version", v.version], ["project", v.project], ["customer", v.customerFull], ["vendor", v.vendorFull], ["security", v.security], ["date", v.date], ["status", v.status]].filter(([, x]) => x);
    for (const [k, val] of info) { put(r++, [null, { v: LB[k], s: "k" }, { v: val, s: "td", span: [4, 1] }, { s: "td" }, { s: "td" }, { s: "td" }], 20); }
    const ap = set.front.find((f) => f.name === "approval");
    if (ap) {
      r++;
      put(r++, [null, { v: ap.cfg.title || LB.approval, s: "h2" }], 22);
      const roles = Array.isArray(ap.cfg.roles) ? ap.cfg.roles : [LB.author, LB.reviewer, LB.approver];
      const keys = ["author", "reviewer", "approver"];
      const people = roles.map((_, i) => personOf(set.people[keys[i]], i < roles.length - 1 ? v.vendorFull : (v.customerFull || v.vendorFull)));
      put(r++, [null, { v: LB.role || "", s: "th" }, ...roles.map((x) => ({ v: x, s: "th" }))], 20);
      const fields = Array.isArray(ap.cfg.fields) ? ap.cfg.fields : ["org", "name", "sign", "day"];
      for (const f of fields) put(r++, [null, { v: (ap.cfg.labels && ap.cfg.labels[f]) || LB[f] || f, s: "kc" }, ...people.map((p, i) => ({ v: f === "org" ? p.org : f === "name" ? p.name : f === "day" && i === 0 ? v.date : "", s: f === "sign" ? "sign" : "tdc" }))], f === "sign" ? 42 : 20);
    }
    sheets.push({ name: lang === "ko" ? "표지" : "Cover", cols: [2, 16, 20, 20, 20, 20], rows, images, page: page(false) });
  }

  // ── 개정 이력 ──
  const rv = set.front.find((f) => f.name === "revisions");
  if (rv) {
    const cols = Array.isArray(rv.cfg.columns) ? rv.cfg.columns : ["version", "date", "change", "reason", "author", "approver"].filter((k) => k !== "reason" || set.revisions.some((x) => x.reason));
    const label = (k) => (rv.cfg.labels && rv.cfg.labels[k]) || LB.rv[k] || k;
    const val = (x, k) => (k === "date" ? formatDate(isoOf(x.date), set.dateFmt) : loc(x[k], lang) ?? "");
    const blank = Number.isInteger(rv.cfg.blank) ? rv.cfg.blank : 4;
    const rows = [{ h: 24, cells: [{ v: rv.cfg.title || LB.revisions, s: "title", span: [cols.length, 1] }] }, { cells: [] },
      { h: 20, cells: cols.map((k) => ({ v: label(k), s: "th" })) },
      ...set.revisions.map((x) => ({ cells: cols.map((k) => ({ v: val(x, k), s: k === "version" || k === "date" ? "tdc" : "td" })) })),
      ...Array.from({ length: blank }, () => ({ h: 20, cells: cols.map(() => ({ s: "td" })) }))];
    const widths = cols.map((k) => ({ version: 9, date: 14, change: 40, reason: 22, author: 12, approver: 12 }[k] || 16));
    sheets.push({ name: rv.cfg.title || LB.revisions, cols: widths, rows, freeze: 3, printTitles: [3, 3], page: page(false) });
  }

  // ── 페이지마다 시트 ──
  const parts = selectParts(prep.tree, set.parts);
  for (const it of numberedPages(parts, set.numbering)) {
    const p = it.page;
    let tables;
    if (p.type === "glossary") tables = [{ heading: "", headers: [LB.term, lang === "ko" ? "영문" : "Alt", LB.def], rows: [...terms].sort((a, b) => a.term.localeCompare(b.term, lang === "ko" ? "ko" : "en")).map((g) => [g.term, g.alt || "", g.def]) }];
    else tables = extractTables(rendered.get(p.id).html);
    if (!tables.length) { report.skipped.push(p.title); continue; }
    const groups = groupTables(tables, lang === "ko" ? "구분" : "Group");
    // 가장 큰 표를 맨 위에 — 틀 고정 · 거르기 · 반복 인쇄 행을 그 표에
    const main = groups.reduce((a, b) => (b.rows.length > a.rows.length ? b : a));
    const ordered = [main, ...groups.filter((g) => g !== main)];
    const ncol = Math.max(...ordered.map((g) => g.headers.length));
    // 열 너비는 가장 큰 표 기준(작은 범례 표가 열을 넓혀 전체가 작게 인쇄되지 않게). 다른 표는 그 너비 안에서 줄바꿈
    const widths = Array(ncol).fill(6);
    // 맑은 고딕 · 굵은 머리 행은 추정보다 넓어 여유를 둠
    const fitTo = (i, s, extra = 3, cap = 50) => { for (const line of String(s ?? "").split("\n")) widths[i] = Math.max(widths[i], Math.min(cap, Math.ceil(textWidth(line) * 1.1) + extra)); };
    main.headers.forEach((hh, i) => fitTo(i, hh, 5));
    for (const r of main.rows) r.forEach((val, i) => fitTo(i, val));
    for (const g of ordered) if (g !== main) {   // 다른 표: 새 열은 맞춰 넓히고, 겹치는 열은 최대 24 까지만
      g.headers.forEach((hh, i) => fitTo(i, hh, 5, i >= main.headers.length ? 50 : 24));
      for (const r of g.rows) r.forEach((val, i) => fitTo(i, val, 3, i >= main.headers.length ? 50 : 24));
    }
    const span =widths.reduce((a, b) => a + b, 0);
    const lines = (s) => String(s).split("\n").reduce((n, l) => n + Math.max(1, Math.ceil(textWidth(l) / Math.max(20, span - 2))), 0);
    const rows = [{ h: 26, cells: [{ v: `${it.no ? it.no + " " : ""}${p.title}`, s: "title", span: [ncol, 1] }] }];
    if (p.summary) rows.push({ h: 15 * lines(p.summary) + 3, cells: [{ v: p.summary, s: "sub", span: [ncol, 1] }] });
    rows.push({ cells: [] });
    let freeze = null, filter = null, titles = null;
    ordered.forEach((g, gi) => {
      if (gi > 0) { rows.push({ cells: [] }); if (g.title) rows.push({ h: 20, cells: [{ v: g.title, s: "h2", span: [ncol, 1] }] }); }
      else if (g.title && !g.merged && groups.length === 1 && g.title !== p.title) rows.push({ h: 20, cells: [{ v: g.title, s: "h2", span: [ncol, 1] }] });
      const hr = rows.length;
      rows.push({ h: 20, cells: g.headers.map((hh) => ({ v: hh, s: "th" })) });
      for (const r of g.rows) rows.push({ cells: g.headers.map((_, i) => { const val = r[i] ?? ""; return { v: val, s: i <= (g.merged ? 1 : 0) && ID_LIKE.test(val) ? "tdId" : "td" }; }) });
      if (gi === 0) { freeze = hr + 1; titles = [hr + 1, hr + 1]; filter = `A${hr + 1}:${colName(g.headers.length - 1)}${hr + 1 + g.rows.length}`; }
    });
    const total = widths.reduce((a, b) => a + b, 0);
    sheets.push({ name: `${it.no ? it.no + " " : ""}${p.title}`, cols: widths, rows, freeze, filter, printTitles: titles, page: page(total > 95) });
    report.sheets.push({ page: p.id, title: p.title, tables: tables.length, rows: ordered.reduce((a, g) => a + g.rows.length, 0), merged: ordered.some((g) => g.merged) });
  }
  if (!report.sheets.length) report.warnings.push("표가 있는 페이지가 없음 — XLSX 는 표지 · 개정 이력만");
  const wb = { title: [v.docNo, v.doc].filter(Boolean).join(" "), creator: v.vendorFull || "app-docs", font, styles, sheets };
  return { wb, report, set };
}
