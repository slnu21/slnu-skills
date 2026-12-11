// 인쇄판(PDF): 같은 원본 렌더 결과로 표지 → 앞쪽 고정 지면(문서 정보 · 결재 · 개정 이력 · 목차) → 본문을 A4 쪽으로.
// 쪽 크기 · 여백 · 머리말/꼬리말은 CSS @page(여백 칸), 워터마크는 position: fixed(모든 쪽 반복).
// 목차 쪽 번호는 두 번 인쇄: 1차 PDF 의 이름 붙은 위치(/Dests)에서 쪽을 읽어 2차에 채움(export.mjs).
import fs from "node:fs";
import path from "node:path";
import { ASSETS, loc, isPlainObject } from "./config.mjs";
import { escapeHtml as e } from "./markdown.mjs";
import { readImage, dataUri } from "./images.mjs";
import { securityOf } from "./profile.mjs";
import { buildFonts, themeVars } from "./theme.mjs";
import { runtimeParts } from "./assemble.mjs";
import { slugOfName } from "./source.mjs";

export const COVER_LAYOUTS = ["band", "classic", "stripe", "minimal"];
export const FRONT_ITEMS = ["doc-info", "approval", "revisions", "toc"];

export const L = {
  ko: { docInfo: "문서 정보", approval: "결재", revisions: "개정 이력", toc: "목차", doc: "문서명", docNo: "문서번호", version: "버전", project: "사업명", customer: "발주기관", vendor: "수행사", security: "보안 등급", date: "작성일", status: "상태",
    role: "구분", org: "소속", name: "성명", sign: "서명", day: "일자", author: "작성", reviewer: "검토", approver: "승인",
    rv: { version: "버전", date: "일자", change: "개정 내용", reason: "개정 사유", author: "작성자", approver: "승인자" }, term: "용어", def: "뜻", submit: "제출", draft: "초안", final: "확정" },
  en: { docInfo: "Document information", approval: "Approval", revisions: "Revision history", toc: "Contents", doc: "Title", docNo: "Document no.", version: "Version", project: "Project", customer: "Client", vendor: "Contractor", security: "Classification", date: "Date", status: "Status",
    role: "", org: "Organization", name: "Name", sign: "Signature", day: "Date", author: "Prepared", reviewer: "Reviewed", approver: "Approved",
    rv: { version: "Version", date: "Date", change: "Change", reason: "Reason", author: "Author", approver: "Approver" }, term: "Term", def: "Definition", submit: "Submitted by", draft: "Draft", final: "Final" }
};

// ── 순수 도우미 ──
// YAML 은 2026-12-11 을 Date 로 읽음 → "YYYY-MM-DD"
export function isoOf(v) {
  if (v instanceof Date && !isNaN(v)) return v.toISOString().slice(0, 10);
  return v == null ? "" : String(v);
}

export function formatDate(iso, fmt = "YYYY-MM-DD") {
  const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return String(iso || "");
  return String(fmt).replace(/YYYY/g, m[1]).replace(/MM/g, m[2]).replace(/DD/g, m[3]);
}

// "{project}-{doc}-{seq:02}" — 값 없는 토큰은 빈칸 + missing 에 기록
export function fillTokens(tpl, vars) {
  const missing = [];
  const text = String(tpl ?? "").replace(/\{([a-zA-Z][\w.]*)(?::(\d+))?\}/g, (_, k, pad) => {
    const v = vars[k];
    if (v === undefined || v === null || v === "") { missing.push(k); return ""; }
    return pad ? String(v).padStart(parseInt(pad, 10), "0") : String(v);
  });
  return { text, missing };
}

export function cssString(s) { return `"${String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/[\r\n]+/g, " ")}"`; }

// 머리말 · 꼬리말 한 칸: "@customer {project}" · "- {page} -" · "{page} / {pages}"
//   → { content: CSS content 값, logo: "customer"|"vendor"|null, security: bool, missing }
export function slotContent(tpl, vars, total) {
  let t = String(tpl ?? "").trim();
  let logo = null;
  const m = t.match(/^@(customer|vendor)\b\s*/);
  if (m) { logo = m[1]; t = t.slice(m[0].length); }
  const parts = [], missing = [];
  for (const piece of t.split(/(\{pages?\})/)) {
    if (piece === "{page}") parts.push("counter(page)");
    else if (piece === "{pages}") parts.push(total ? cssString(String(total)) : "counter(pages)");
    else if (piece) { const r = fillTokens(piece, vars); missing.push(...r.missing); if (r.text) parts.push(cssString(r.text)); }
  }
  // 값이 빠져 생긴 앞뒤 구분자(" · ", " v") 정리는 하지 않음 — 템플릿을 고치게 경고로 알림
  return { content: parts.length ? parts.join(" ") : '""', logo, security: /\{security\}/.test(String(tpl)), missing };
}

// 1차 PDF 에서 이름 붙은 위치 → 쪽 번호(1부터, 표지 포함 실제 쪽)
export function pdfDestPages(buf) {
  const s = Buffer.isBuffer(buf) ? buf.toString("latin1") : String(buf);
  const objs = new Map();
  for (const m of s.matchAll(/(?:^|[\r\n])(\d+) 0 obj\b([\s\S]*?)endobj/g)) objs.set(+m[1], m[2]);
  const catalog = [...objs.values()].find((v) => /\/Type\s*\/Catalog/.test(v)) || "";
  const rootRef = catalog.match(/\/Pages\s+(\d+) 0 R/);
  const leaves = [];
  const walk = (n, depth = 0) => {
    const o = objs.get(n) || "";
    if (depth < 32 && /\/Type\s*\/Pages\b/.test(o)) {
      const kids = o.match(/\/Kids\s*\[([^\]]*)\]/);
      for (const k of kids ? kids[1].matchAll(/(\d+) 0 R/g) : []) walk(+k[1], depth + 1);
    } else leaves.push(n);
  };
  if (rootRef) walk(+rootRef[1]);
  const pageOf = new Map(leaves.map((n, i) => [n, i + 1]));
  const dests = new Map();
  const destRef = catalog.match(/\/Dests\s+(\d+) 0 R/);
  const destText = destRef ? objs.get(+destRef[1]) || "" : (catalog.match(/\/Dests\s*(<<[\s\S]*?>>)/) || [])[1] || "";
  for (const m of destText.matchAll(/\/([^\s/[\]<>()]+)\s*\[\s*(\d+) 0 R/g)) if (pageOf.has(+m[2])) dests.set(decodePdfName(m[1]), pageOf.get(+m[2]));
  if (!dests.size) {   // 이름 나무(/Names /Dests)로 쓰는 PDF
    for (const v of objs.values()) for (const m of v.matchAll(/\(((?:[^()\\]|\\.)*)\)\s*\[\s*(\d+) 0 R/g)) if (pageOf.has(+m[2])) dests.set(m[1], pageOf.get(+m[2]));
  }
  return { pages: leaves.length, dests };
}

export function decodePdfName(n) {
  const bytes = [];
  for (let i = 0; i < n.length; i++) {
    if (n[i] === "#" && /^[0-9a-f]{2}$/i.test(n.slice(i + 1, i + 3))) { bytes.push(parseInt(n.slice(i + 1, i + 3), 16)); i += 2; }
    else bytes.push(n.charCodeAt(i));
  }
  return Buffer.from(bytes).toString("utf8");
}

// 내부 링크(#/페이지/제목) → 인쇄판 id(#페이지--제목 · #pg-페이지)
export function rewriteLinks(html) {
  return String(html).replace(/href="#\/([^"/]+)\/([^"]+)"/g, 'href="#$1--$2"').replace(/href="#\/([^"/]+)"/g, 'href="#pg-$1"');
}

function normMargin(m) {
  if (m == null) return null;
  const arr = (Array.isArray(m) ? m : [m]).map((v) => (typeof v === "number" ? `${v}mm` : String(v)));
  return arr.length === 1 ? [arr[0], arr[0], arr[0], arr[0]] : arr.length === 2 ? [arr[0], arr[1], arr[0], arr[1]] : arr.length === 3 ? [arr[0], arr[1], arr[2], arr[1]] : arr.slice(0, 4);
}

// front: ["doc-info", { approval: { roles: [...] } }, "revisions", "toc"] → [{ name, cfg }]
export function normFront(list, hasRevisions) {
  const raw = Array.isArray(list) ? list : ["doc-info", ...(hasRevisions ? ["revisions"] : []), "toc"];
  const out = [];
  for (const it of raw) {
    if (typeof it === "string") out.push({ name: it, cfg: {} });
    else if (isPlainObject(it)) for (const [k, v] of Object.entries(it)) out.push({ name: k, cfg: isPlainObject(v) ? v : {} });
  }
  return out;
}

// 책 · 프로필 · (산출물) → 인쇄 설정
export function resolvePrint(prep, { deliverable } = {}) {
  const { book, kind, lang, ctx } = prep;
  const d = book.delivery || {};
  const prof = d.profile || null;
  const ps = prof ? prof.settings : {};
  const dv = deliverable || {};
  const LB = L[lang] || L.en;
  const kindTitle = loc(book[kind].title, lang);
  const project = d.project ? loc(isPlainObject(d.project) && d.project.name !== undefined ? d.project.name : d.project, lang) : "";
  const isoDate = isoOf(dv.date || d.date || ctx.date);
  const dateFmt = ps.date || "YYYY-MM-DD";
  const sec = securityOf(ps);
  const nm = (who, short) => (who ? loc((short && who.short) || who.name, lang) || who.id : "");
  const version = String(dv.version || d.version || book.version || "");
  const vars = {
    product: book.product, project, projectCode: isPlainObject(d.project) ? d.project.code : undefined, phase: d.phase,
    doc: loc(dv.title, lang) || kindTitle, docCode: dv.doc || d.doc, seq: dv.seq ?? 1, version,
    date: formatDate(isoDate, dateFmt), year: String(isoDate || "").slice(0, 4), security: sec ? sec.label : "",
    customer: nm(prof && prof.customer, true), vendor: nm(prof && prof.vendor, true),
    customerFull: nm(prof && prof.customer, false), vendorFull: nm(prof && prof.vendor, false),
    status: d.status === "draft" ? LB.draft : d.status === "final" ? LB.final : ""
  };
  const warnings = [];
  let docNo = dv.number || d.number || "";
  if (!docNo && ps.number) {
    const r = fillTokens(ps.number, { project: vars.projectCode, phase: vars.phase, doc: vars.docCode, seq: vars.seq, year: vars.year });
    docNo = r.missing.length ? "" : r.text;   // 값이 빠진 반쪽 번호는 쓰지 않음
    if (r.missing.length) warnings.push(`문서번호 규칙 「${ps.number}」에 값 없음: ${r.missing.join(", ")} — book.yml delivery 의 project.code · phase · deliverables[].doc · seq`);
  }
  vars.docNo = docNo;
  const cv = isPlainObject(ps.cover) ? ps.cover : {};
  const layout = cv.layout || (prof && prof.customer ? "band" : prof && prof.vendor ? "stripe" : "minimal");
  if (!COVER_LAYOUTS.includes(layout)) warnings.push(`표지 틀 「${layout}」 없음 — ${COVER_LAYOUTS.join(" · ")} 중 하나(minimal 로 대신함)`);
  const front = normFront(ps.front, (dv.revisions || d.revisions || []).length > 0);
  for (const f of front) if (!FRONT_ITEMS.includes(f.name)) warnings.push(`앞쪽 지면 「${f.name}」 모름 — ${FRONT_ITEMS.join(" · ")}`);
  const docEn = loc(dv.title_en, lang) || (lang !== "en" ? loc(book[kind].title, "en") : "") || "";
  return {
    lang, LB, vars, prof, kindTitle, docEn, warnings, dateFmt,
    page: { size: (isPlainObject(ps.page) && ps.page.size) || "A4", margin: normMargin(isPlainObject(ps.page) ? ps.page.margin : null) || ["22mm", "20mm", "20mm", "20mm"] },
    cover: { layout: COVER_LAYOUTS.includes(layout) ? layout : "minimal", accent: cv.accent || null, dateFmt: cv.date || dateFmt, isoDate },
    front: front.filter((f) => FRONT_ITEMS.includes(f.name)),
    header: { left: "{project}", center: "{security}", right: version ? "{doc} v{version}" : "{doc}", ...(isPlainObject(ps.header) ? ps.header : {}) },
    footer: { left: "{customer}", center: "- {page} -", right: "{vendor}", ...(isPlainObject(ps.footer) ? ps.footer : {}) },
    watermark: d.status === "draft" ? loc(isPlainObject(ps.watermark) && ps.watermark.draft, lang) || LB.draft : null,
    security: sec, label: ps.label ? loc(ps.label, lang) : "",
    numbering: ps.numbering !== false,
    revisions: dv.revisions || d.revisions || [], people: isPlainObject(d.people) ? d.people : {},
    parts: Array.isArray(dv.parts) ? dv.parts : null
  };
}

// ── 로고 ──
function logoFor(set, who, used) {
  const w = who === "customer" ? set.prof && set.prof.customer : who === "vendor" ? set.prof && set.prof.vendor : null;
  if (!w || !w.logo || !fs.existsSync(w.logo.light)) return null;
  const img = readImage(w.logo.light);
  if (!used.some((u) => u.file === img.file)) used.push({ who: w.id, file: img.file });
  return { uri: dataUri(img), ratio: img.size ? img.size.w / img.size.h : 3, alt: loc(w.name, set.lang) || w.id };
}
const imgTag = (lg, extra = "") => (lg ? `<img class="logo-img" src="${lg.uri}" alt="${e(lg.alt)}"${extra}>` : "");

// ── 표지 ──
function coverHtml(set, book, used) {
  const v = set.vars, LB = set.LB;
  const cust = logoFor(set, "customer", used), ven = logoFor(set, "vendor", used);
  const date = formatDate(set.cover.isoDate, set.cover.dateFmt);
  const sec = set.security ? `<div class="c-sec"><span>${e(set.security.label)}</span></div>` : "";
  const metaRows = [[LB.docNo, v.docNo], [LB.version, v.version], [LB.security, v.security]].filter(([, x]) => x);
  const metaTable = metaRows.length ? `<table class="dt"><tbody>${metaRows.map(([k, x]) => `<tr><td class="k">${e(k)}</td><td>${e(x)}</td></tr>`).join("")}</tbody></table>` : "";
  const titleBlock = `${v.project ? `<div class="c-proj">${e(v.project)}</div>` : ""}<div class="c-title">${e(v.doc)}</div>${set.docEn ? `<div class="c-en">${e(set.docEn)}</div>` : ""}`;
  const style = set.cover.accent ? ` style="--accent:${e(set.cover.accent)}"` : "";
  switch (set.cover.layout) {
    case "band":
      return `<section class="cover cv-band"${style}>${sec}${imgTag(cust || ven, ' style="position:absolute;top:28mm;left:20mm;height:15mm"')}
<div class="c-band">${titleBlock}</div><div class="c-meta">${metaTable}</div><div class="c-date">${e(date)}</div>
<div class="c-foot"><div>${v.customerFull ? `<small class="lbl">${e(LB.customer)}</small><b>${e(v.customerFull)}</b>` : ""}</div><div class="r">${v.vendorFull || ven ? `<small class="lbl">${e(LB.vendor)}</small>${ven ? imgTag(ven) : `<b>${e(v.vendorFull)}</b>`}` : ""}</div></div></section>`;
    case "classic":
      return `<section class="cover cv-classic"${style}>${set.security ? sec : set.label ? `<div class="c-tag">${e(set.label)}</div>` : ""}${imgTag(cust || ven, ' style="position:absolute;top:20mm;right:20mm;height:13mm"')}
<div class="c-mid">${titleBlock}</div><div class="c-meta">${[v.docNo && `${LB.docNo} ${v.docNo}`, [v.version && `${LB.version} ${v.version}`, date].filter(Boolean).join(" · ")].filter(Boolean).map(e).join("<br>")}</div>
${ven && cust ? `<div class="c-by"><small class="lbl">${e(LB.submit)}</small>${imgTag(ven)}</div>` : ""}</section>`;
    case "stripe":
      return `<section class="cover cv-stripe"${style}>${sec}${imgTag(ven || cust, ' style="position:absolute;top:24mm;left:24mm;height:12mm"')}
<div class="c-mid">${titleBlock}</div><div class="c-meta">${metaTable}</div></section>`;
    default: {
      let mark = imgTag(cust || ven, ' style="height:16mm;margin:0 auto 6mm"');
      if (!mark && book.logo && fs.existsSync(book.logo)) mark = `<img class="logo-img" src="${dataUri(readImage(book.logo))}" alt="" style="height:16mm;margin:0 auto 6mm">`;
      if (!mark) mark = `<div class="c-letter">${e((book.logo_text || String(book.product).charAt(0) || "?").toUpperCase())}</div>`;
      return `<section class="cover cv-minimal"${style}>${sec}<div class="c-mid">${mark}<div class="c-title">${e(v.doc)}</div><div class="c-en">${e([book.product, v.project].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(" · "))}</div></div>
<div class="c-meta">${[v.docNo, [v.version && `${LB.version} ${v.version}`, date].filter(Boolean).join(" · ")].filter(Boolean).map(e).join("<br>")}</div></section>`;
    }
  }
}

// ── 앞쪽 고정 지면 ──
export function personOf(p, fallbackOrg) {
  if (!p) return { name: "", org: fallbackOrg || "" };
  if (typeof p === "string") return { name: p, org: fallbackOrg || "" };
  return { name: p.name || "", org: p.org || fallbackOrg || "" };
}

function frontHtml(set, toc, pageNums) {
  const v = set.vars, LB = set.LB, lang = set.lang;
  const out = [];
  for (const { name, cfg } of set.front) {
    if (name === "doc-info") {
      const keys = Array.isArray(cfg.rows) ? cfg.rows : ["doc", "docNo", "version", "project", "customer", "vendor", "security", "date", "status"];
      const val = { doc: v.doc, docNo: v.docNo, version: v.version, project: v.project, customer: v.customerFull, vendor: v.vendorFull, security: v.security, date: v.date, status: v.status };
      const rows = keys.filter((k) => val[k]).map((k) => `<tr><td class="k">${e((cfg.labels && cfg.labels[k]) || LB[k] || k)}</td><td>${e(val[k])}</td></tr>`).join("");
      // 결재가 바로 뒤에 오면 같은 쪽에
      out.push({ html: `<h2 class="fh">${e(cfg.title || LB.docInfo)}</h2><table class="dt"><tbody>${rows}</tbody></table>`, join: true });
    } else if (name === "approval") {
      const roles = Array.isArray(cfg.roles) ? cfg.roles : [LB.author, LB.reviewer, LB.approver];
      const keys = ["author", "reviewer", "approver"];
      const people = roles.map((_, i) => personOf(set.people[keys[i]] || (Array.isArray(set.people.list) ? set.people.list[i] : null), i < roles.length - 1 ? v.vendorFull : (v.customerFull || v.vendorFull)));
      const fields = Array.isArray(cfg.fields) ? cfg.fields : ["org", "name", "sign", "day"];
      const cell = (f, p, i) => f === "org" ? e(p.org) : f === "name" ? e(p.name) : f === "day" ? (i === 0 ? e(v.date) : "") : "";
      const rows = fields.map((f) => `<tr><td class="k c">${e((cfg.labels && cfg.labels[f]) || LB[f === "day" ? "day" : f] || f)}</td>${people.map((p, i) => `<td class="c${f === "sign" ? " sign" : ""}">${cell(f, p, i)}</td>`).join("")}</tr>`).join("");
      const html = `<h3 class="fs">${e(cfg.title || LB.approval)}</h3><table class="dt"><thead><tr><th class="c" style="width:18%">${e(LB.role)}</th>${roles.map((r) => `<th class="c">${e(r)}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table>`;
      if (out.length && out[out.length - 1].join) out[out.length - 1].html += html; else out.push({ html: `<h2 class="fh">${e(LB.approval)}</h2>` + html.replace(/<h3 class="fs">[^<]*<\/h3>/, "") });
    } else if (name === "revisions") {
      const cols = Array.isArray(cfg.columns) ? cfg.columns : ["version", "date", "change", "reason", "author", "approver"].filter((k) => k !== "reason" || set.revisions.some((r) => r.reason));
      const label = (k) => (cfg.labels && cfg.labels[k]) || LB.rv[k] || k;
      const val = (r, k) => (k === "date" ? formatDate(isoOf(r.date), set.dateFmt) : loc(r[k], lang) ?? "");
      const blank = Number.isInteger(cfg.blank) ? cfg.blank : 4;
      const rows = set.revisions.map((r) => `<tr>${cols.map((k) => `<td${k === "version" || k === "date" ? ' class="c"' : ""}>${e(val(r, k))}</td>`).join("")}</tr>`).join("") +
        Array.from({ length: blank }, () => `<tr>${cols.map(() => "<td>&nbsp;</td>").join("")}</tr>`).join("");
      out.push({ html: `<h2 class="fh">${e(cfg.title || LB.revisions)}</h2><table class="dt blank-rows"><thead><tr>${cols.map((k) => `<th${k === "version" || k === "date" ? ' class="c"' : ""}>${e(label(k))}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table>` });
    } else if (name === "toc") {
      const depth = Number.isInteger(cfg.depth) ? cfg.depth : 3;
      const rows = toc.filter((t) => t.level <= depth).map((t) => {
        const n = pageNums ? pageNums.get(t.target) : null;
        return `<div class="toc-row l${t.level}"><a href="#${e(t.target)}">${t.no ? `${e(t.no)} ` : ""}${e(t.title)}</a><span class="dots"></span><span class="pn">${n != null ? n : "00"}</span></div>`;
      }).join("");
      out.push({ html: `<h2 class="fh">${e(cfg.title || LB.toc)}</h2>${rows}` });
    }
  }
  return out.map((o) => `<section class="front">${o.html}</section>`).join("\n");
}

// ── 본문 ──
// 산출물의 parts(파트 폴더 이름 또는 id)로 거름. 없으면 전부
export function selectParts(tree, parts) {
  const want = parts ? new Set(parts.map((x) => slugOfName(String(x)))) : null;
  return tree.parts.filter((p) => !want || want.has(p.id) || want.has(slugOfName(p.id)));
}

// 파트 › 항목 › (섹션 자식) 순서로 [{ page, no, depth, part, partNo }] — 장 번호 1. · 1.1 · 1.1.1
export function numberedPages(parts, numbering = true) {
  const out = [];
  parts.forEach((part, i) => part.items.forEach((it, j) => {
    const no = numbering ? `${i + 1}.${j + 1}` : "";
    const p = it.section ? it.section : it;
    out.push({ page: p, no, depth: 2, part, partNo: i + 1 });
    if (it.section) it.pages.forEach((c, k) => out.push({ page: c, no: numbering ? `${no}.${k + 1}` : "", depth: 3, part, partNo: i + 1 }));
  }));
  return out;
}

function bodyHtml(prep, set) {
  const { tree, rendered, terms, glossaryPage, lang } = prep;
  const LB = set.LB;
  const parts = selectParts(tree, set.parts);
  const toc = [], out = [];
  const pageHtml = (p, no, depth) => {
    let body;
    if (p.type === "glossary") {
      const items = [...terms].sort((a, b) => a.term.localeCompare(b.term, lang === "ko" ? "ko" : "en"));
      body = `<table class="gl-print"><thead><tr><th>${e(LB.term)}</th><th>${e(LB.def)}</th></tr></thead><tbody>${items.map((g) => `<tr id="${e(p.id)}--g-${e(g.id)}"><td class="t">${e(g.term)}${g.alt ? `<small>${e(g.alt)}</small>` : ""}</td><td>${e(g.def)}</td></tr>`).join("")}</tbody></table>`;
    } else body = rewriteLinks(rendered.get(p.id).html).replace(/\sloading="lazy"/g, "");   // 인쇄 때 화면 밖 그림도 바로 불러옴
    return `<article class="page d${depth}" id="pg-${e(p.id)}"><h1 class="pt">${no ? `<span class="no">${e(no)}</span>` : ""}${e(p.title)}</h1>\n${body}\n</article>`;
  };
  parts.forEach((part, i) => {
    const pno = set.numbering ? `${i + 1}.` : "";
    toc.push({ level: 1, no: pno, title: part.title, target: `part-${part.id}` });
    out.push(`<h1 class="ch-head" id="part-${e(part.id)}">${pno ? `<span class="no">${e(pno)}</span>` : ""}${e(part.title)}</h1>`);
    part.items.forEach((it, j) => {
      const no = set.numbering ? `${i + 1}.${j + 1}` : "";
      const p = it.section ? it.section : it;
      toc.push({ level: 2, no, title: p.title, target: `pg-${p.id}` });
      out.push(pageHtml(p, no, 2));
      if (it.section) it.pages.forEach((c, k) => {
        const cno = set.numbering ? `${no}.${k + 1}` : "";
        toc.push({ level: 3, no: cno, title: c.title, target: `pg-${c.id}` });
        out.push(pageHtml(c, cno, 3));
      });
    });
  });
  void glossaryPage;
  return { html: out.join("\n"), toc, parts };
}

// ── 머리말 · 꼬리말 CSS ──
function pageCss(set, logos, fontFamily, total) {
  const boxes = { header: ["top-left", "top-center", "top-right"], footer: ["bottom-left", "bottom-center", "bottom-right"] };
  const brand = (set.prof && set.prof.theme && set.prof.theme.color && set.prof.theme.color.brand) || null;
  const line = /^#[0-9a-f]{6}$/i.test(brand || "") ? brand + "66" : "#c9ced5";
  const missing = [];
  let rules = "";
  for (const side of ["header", "footer"]) {
    ["left", "center", "right"].forEach((pos, i) => {
      const box = boxes[side][i];
      const sc = slotContent(set[side][pos], set.vars, total);
      missing.push(...sc.missing);
      let st = `content: ${sc.content}; font-family: ${fontFamily}; font-size: 8pt; color: #5b636d; vertical-align: middle; text-align: ${pos};`;
      st += side === "header" ? ` border-bottom: .3mm solid ${line}; vertical-align: bottom; padding-bottom: 2mm;` : ` border-top: .3mm solid ${line}; vertical-align: top; padding-top: 2mm;`;
      if (sc.security) st += ` color: ${set.security ? set.security.color : "#c00000"}; font-weight: 800; font-size: 9pt; letter-spacing: .15em;`;
      const lg = sc.logo && logos[sc.logo];
      if (lg) { const h = 4.6, w = +(h * lg.ratio).toFixed(1); st += ` background: url("${lg.uri}") no-repeat ${pos === "right" ? "right" : "left"} ${side === "header" ? "bottom 2mm" : "top 2mm"} / auto ${h}mm; padding-${pos === "right" ? "right" : "left"}: ${(w + 2.5).toFixed(1)}mm;`; }
      rules += `@${box} { ${st} }\n`;
    });
  }
  const none = [...boxes.header, ...boxes.footer].map((b) => `@${b} { content: none; }`).join(" ");
  return {
    css: `@page { size: ${set.page.size}; margin: ${set.page.margin.join(" ")};\n${rules}}\n@page cover { margin: 0; counter-increment: page 0; ${none} }\n`,
    missing: [...new Set(missing)].filter((k) => !["security", "customer", "vendor", "project"].includes(k))
  };
}

// opts: { deliverable, pageNums: Map(target → 쪽 번호) | null, total: 본문 쪽 수 | null }
export function printDocument(prep, opts = {}) {
  const { book, assets } = prep;
  const set = resolvePrint(prep, opts);
  const used = [];
  const logos = { customer: logoFor(set, "customer", used), vendor: logoFor(set, "vendor", used) };
  const body = bodyHtml(prep, set);
  const cover = coverHtml(set, book, used);
  const front = frontHtml(set, body.toc, opts.pageNums || null);
  const wm = set.watermark ? `<div class="wm" aria-hidden="true"><span>${e(set.watermark)}</span></div>` : "";
  const bodyMarkup = `${wm}\n${cover}\n${front}\n<main class="pbody">\n${body.html}\n</main>`;
  const fonts = buildFonts(book.theme, bodyMarkup, assets);
  const family = `${["body"].map((r) => fonts.families[r]).filter(Boolean).map((f) => (/^["']/.test(f) ? f : `"${f}"`))[0] || "sans-serif"}, ${(book.theme.font && book.theme.font.fallback) || "sans-serif"}`;
  const pc = pageCss(set, logos, family, opts.total || null);
  const warnings = [...set.warnings, ...fonts.notes.filter((n) => !n.startsWith("글꼴: "))];
  if (pc.missing.length) warnings.push(`머리말/꼬리말 값 없음: ${pc.missing.join(", ")}`);
  if (!body.parts.length) warnings.push(`인쇄할 파트 없음 — deliverables[].parts 확인: ${(set.parts || []).join(", ")}`);
  const sec = set.security ? `--sec:${set.security.color};` : "";
  const css = fonts.css + themeVars(book.theme, fonts.families) + `:root{${sec}${set.cover.accent ? `--accent:${set.cover.accent};` : ""}}\n` + runtimeParts().css + "\n" + fs.readFileSync(path.join(ASSETS, "runtime", "print.css"), "utf8") + "\n" + pc.css;
  const html = `<!DOCTYPE html>
<html lang="${e(set.lang)}" data-theme="light" data-book="${e(prep.kind)}">
<head>
<meta charset="utf-8">
<meta name="generator" content="app-docs">
<title>${e(set.vars.doc)}${set.vars.docNo ? " — " + e(set.vars.docNo) : ""}</title>
<style>
${css}
</style>
</head>
<body class="print">
${bodyMarkup}
</body>
</html>
`;
  return { html, set, toc: body.toc, logosUsed: used, warnings, fontNotes: fonts.notes };
}
