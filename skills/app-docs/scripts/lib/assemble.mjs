// 조립: 렌더 결과 → 단일 HTML (또는 분리 출력). 페이지 틀(경로 · 칩 · 이전/다음 · 문서 정보),
// 섹션 개요 카드, 용어 사전 목록, 왼쪽 트리, 런타임 데이터를 여기서 만듦.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ASSETS, loc, isPlainObject } from "./config.mjs";
import { escapeHtml as e } from "./markdown.mjs";
import { indexKey, indexLabel, indexOrder, INDEX_LETTERS } from "./shared/hangul.mjs";
import { fmt } from "./shared/strings.mjs";
import { readImage } from "./images.mjs";
import { securityOf } from "./profile.mjs";

const CHEV = '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 2l4 4-4 4"/></svg>';
const AUD_CLASS = { user: "", ops: " ops", dev: " dev", all: "" };

function sharedRuntimeSource(file) {
  // export 를 떼어 런타임 앞에 그대로 넣음 (shared/*.mjs 는 import 가 없음)
  return fs.readFileSync(file, "utf8").replace(/^export\s+/gm, "");
}

function plainText(html) {
  return html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
}

export function firstSentence(text) {
  const t = String(text || "").trim();
  const m = t.match(/^(.+?[.。!?])(\s|$)/);
  return (m ? m[1] : t).slice(0, 140);
}

function leadOf(html) {
  const m = html.match(/<p class="lead">([\s\S]*?)<\/p>/);
  return m ? plainText(m[1]) : "";
}

function logoHtml(book, cls, assets) {
  if (book.logo && fs.existsSync(book.logo)) {
    const img = readImage(book.logo);
    return `<span class="${cls} img"><img src="${assets.add(img)}" alt=""></span>`;
  }
  const letter = (book.logo_text || String(book.product).trim().charAt(0) || "?").toUpperCase();
  return `<span class="${cls}" aria-hidden="true">${e(letter)}</span>`;
}

// 납품 프로필의 가로형 로고(고객 CI · 수행사). 밝게/어둡게 판이 다르면 둘 다 넣고 CSS 가 고름
function orgLogo(ctx, who, cls) {
  const { assets, lang } = ctx;
  if (!who || !who.logo || !fs.existsSync(who.logo.light)) return "";
  const name = loc(who.name, lang) || who.id;
  const used = (ctx.logosUsed = ctx.logosUsed || []);
  const img = (file, c) => {
    if (!used.some((u) => u.file === file)) used.push({ who: who.id, file });
    return `<img class="${c}" src="${assets.add(readImage(file))}" alt="${c === "lg-dark" ? "" : e(name)}">`;
  };
  const dark = who.logo.dark && who.logo.dark !== who.logo.light && fs.existsSync(who.logo.dark);
  return `<span class="org-logo ${cls}${dark ? " has-dark" : ""}">${img(who.logo.light, "lg-light")}${dark ? img(who.logo.dark, "lg-dark") : ""}</span>`;
}

// 상단 · 표지 왼쪽 로고: 고객 CI → 제품 로고 → 수행사 로고 → 제품 이름 첫 글자
function brandMark(ctx, size) {
  const { book } = ctx, prof = book.delivery && book.delivery.profile;
  const cust = prof && orgLogo(ctx, prof.customer, size);
  if (cust) return { html: cust, who: "customer" };
  if (book.logo && fs.existsSync(book.logo)) return { html: logoHtml(book, size === "lg" ? "logo-lg" : "logo", ctx.assets), who: "product" };
  const ven = prof && orgLogo(ctx, prof.vendor, size);
  if (ven) return { html: ven, who: "vendor" };
  return { html: logoHtml(book, size === "lg" ? "logo-lg" : "logo", ctx.assets), who: "letter" };
}

const SAFE_COLOR = /^#[0-9a-f]{3,8}$/i;

// 상단 오른쪽: 보안 표시 · 꼬리표 · 초안 · 수행사 로고
function deliveryBadges(ctx, brandWho) {
  const { book, strings: S, lang } = ctx, d = book.delivery || {}, prof = d.profile;
  const out = [];
  const sec = prof && securityOf(prof.settings);
  if (sec) out.push(`<span class="sec-pill"${SAFE_COLOR.test(sec.color) ? ` style="--sec:${sec.color}"` : ""}>${e(sec.label)}</span>`);
  else if (prof && prof.settings.label) out.push(`<span class="tag-pill">${e(loc(prof.settings.label, lang))}</span>`);
  if (d.status === "draft") out.push(`<span class="draft-pill">${e(S.draft)}</span>`);
  if (prof && prof.vendor && brandWho !== "vendor") {
    const v = orgLogo(ctx, prof.vendor, "sm");
    if (v) out.push(`<span class="by"><small>${e(S.by)}</small>${v}</span>`);
  }
  return out.length ? `<div class="deliv">${out.join("")}</div>` : "";
}

export function assemble(ctx, rendered) {
  const { book, kind, lang, strings: S, tree, terms, assets } = ctx;
  const kindTitle = loc(book[kind].title, lang);
  const titles = {}, crumbs = {}, secOf = {}, sections = {};
  for (const [id, p] of tree.pages) { titles[id] = p.title; if (p.section) secOf[id] = p.section; }
  for (const part of tree.parts) for (const it of part.items) if (it.section) sections[it.section.id] = it.pages.map((p) => p.id);
  for (const [id, p] of tree.pages) crumbs[id] = p.part + (p.section ? " › " + titles[p.section] : "");

  // 요약: frontmatter summary → 첫 문단 첫 문장
  const summaries = {};
  for (const [id, p] of tree.pages) summaries[id] = p.summary || firstSentence(leadOf(rendered.get(id).html));

  // 용어가 나오는 곳
  const refs = {};
  for (const id of tree.order) for (const t of rendered.get(id).usedTerms) (refs[t] = refs[t] || []).push(id);

  const metaItems = metaLine(ctx);
  const articles = tree.order.map((id) => article(id));

  function chips(p) {
    const out = [];
    if (p.audience && S.aud[p.audience]) out.push(`<span class="chip aud${AUD_CLASS[p.audience] || ""}">${e(S.audience)} · ${e(S.aud[p.audience])}</span>`);
    if (kind === "handover") for (const s of p.sources || []) out.push(`<span class="chip">${e(S.source)} <code>${e(s)}</code></span>`);
    return out.length ? `<div class="chips">${out.join("")}</div>` : "";
  }

  function article(id) {
    const p = tree.pages.get(id), r = rendered.get(id);
    let body = r.html;
    const ch = chips(p);
    if (ch) body = /<p class="lead">[\s\S]*?<\/p>/.test(body) ? body.replace(/(<p class="lead">[\s\S]*?<\/p>)/, `$1\n${ch}`) : ch + body;
    let head;
    if (p.type === "home") {
      // 표지 부제: 설명서는 제품 한 줄 소개, 인수인계는 책 이름(또는 handover.tagline) — 고객용 문구가 개발 문서에 나오지 않게
      const tagline = kind === "handover" ? (loc(book.handover.tagline, lang) || `${book.product} ${kindTitle}`) : loc(book.tagline, lang);
      const sub = [tagline, book.version ? "v" + book.version : ""].filter(Boolean).join(" · ");
      const d = book.delivery || {}, prof = d.profile, sec = prof && securityOf(prof.settings);
      const project = d.project ? loc(isPlainObject(d.project) && d.project.name !== undefined ? d.project.name : d.project, lang) : "";
      const dm = [project ? `${S.project} ${project}` : "", prof && prof.customer ? `${S.customer} ${loc(prof.customer.name, lang)}` : "", prof && prof.vendor ? `${S.by} ${loc(prof.vendor.name, lang)}` : "", sec ? `${S.security} ${sec.label}` : ""].filter(Boolean);
      head = `<div class="hero">${brandMark(ctx, "lg").html}<div><h1>${e(p.title)}</h1>${sub ? `<p class="sub">${e(sub)}</p>` : ""}${dm.length ? `<p class="deliv-meta">${dm.map((x) => `<span>${e(x)}</span>`).join("")}</p>` : ""}</div></div>`;
    } else {
      const crumb = [e(p.part)];
      if (p.section) crumb.push(`<a href="#/${e(p.section)}">${e(titles[p.section])}</a>`);
      head = `<div class="crumb">${crumb.join(" › ")}</div><h1>${e(p.title)}</h1>`;
    }
    let extra = "";
    if (sections[id]) extra += overview(id);
    if (p.type === "glossary") extra += glossaryList(id);
    if (p.type === "home" && Array.isArray(book.contact) && book.contact.length && kind === "manual") {
      extra += `<h2 id="${id}--contact" data-sid="contact" data-label="${e(S.contact)}">${e(S.contact)}<a class="hash" href="#/${id}/contact">#</a></h2><dl class="contact">` +
        book.contact.map((c) => `<dt>${e(loc(c.label, lang))}</dt><dd>${linkify(loc(c.value, lang))}</dd>`).join("") + "</dl>";
    }
    const i = tree.order.indexOf(id), prev = tree.order[i - 1], next = tree.order[i + 1];
    const pager = `<nav class="pager" aria-label="${e(S.prev)} / ${e(S.next)}">` +
      (prev ? `<a class="prev" href="#/${prev}" rel="prev"><small>← ${e(S.prev)}</small><strong>${e(titles[prev])}</strong></a>` : "") +
      (next ? `<a class="next" href="#/${next}" rel="next"><small>${e(S.next)} →</small><strong>${e(titles[next])}</strong></a>` : "") + "</nav>";
    const attrs = [`data-page="${e(id)}"`, `data-title="${e(p.title)}"`];
    if (p.type === "glossary") attrs.push("data-glossary");
    if (p.type === "home") attrs.push("data-home");
    return `<article class="page" ${attrs.join(" ")} hidden>\n${head}\n${body}${extra}\n${pager}<footer class="page-meta">${metaItems}</footer>\n</article>`;
  }

  function overview(id) {
    const cards = sections[id].map((cid) => {
      const p = tree.pages.get(cid), r = rendered.get(cid);
      const heads = r.headings.filter((h) => h.level === 2).map((h) => h.text);
      const aud = p.audience && S.aud[p.audience] ? ` <span class="chip aud${AUD_CLASS[p.audience] || ""}">${e(S.aud[p.audience])}</span>` : "";
      return `<a class="ov-card" href="#/${e(cid)}"><span class="ov-t">${e(p.title)}${aud}</span><span class="ov-s">${e(summaries[cid])}</span>` +
        (heads.length ? `<span class="ov-h">${heads.map(e).join(" · ")}</span>` : "") + "</a>";
    }).join("");
    return `<h2 id="${id}--contents" data-sid="contents" data-label="${e(S.sectionContents)}">${e(S.sectionContents)}<a class="hash" href="#/${id}/contents">#</a></h2><div class="ov-grid">${cards}</div>`;
  }

  function glossaryList(id) {
    const items = [...terms].sort((a, b) => a.term.localeCompare(b.term, lang === "ko" ? "ko" : "en"));
    const groups = new Map();
    for (const g of items) { const k = lang === "ko" ? indexKey(g.term) : (/[A-Za-z]/.test(g.term.charAt(0)) ? g.term.charAt(0).toUpperCase() : "#"); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(g); }
    const keys = lang === "ko"
      ? [...INDEX_LETTERS, ...[...groups.keys()].filter((k) => !INDEX_LETTERS.includes(k)).sort((a, b) => indexOrder(a) - indexOrder(b))]
      : [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ", ...[...groups.keys()].filter((k) => !/^[A-Z]$/.test(k))];
    const label = (k) => (lang === "ko" ? indexLabel(k) : k);
    const auds = kind === "manual" ? ["all", "user", "ops"] : ["all", "user", "ops", "dev"];
    const present = new Set(items.map((g) => g.aud));
    let h = `<div class="gl-tools"><div class="gl-filter"><input id="glq" type="search" placeholder="${e(S.termFilter)}" aria-label="${e(S.termFilter)}" autocomplete="off">` +
      `<div class="gl-aud" role="group"><button type="button" class="on" data-aud="" aria-pressed="true">${e(S.all)}</button>` +
      auds.filter((a) => present.has(a)).map((a) => `<button type="button" data-aud="${a}" aria-pressed="false">${e(S.aud[a])}</button>`).join("") + "</div></div>" +
      `<div class="gl-index">` + keys.map((k) => (groups.has(k) ? `<a href="#/${id}/l-${encodeURIComponent(k)}">${e(label(k))}</a>` : `<span>${e(label(k))}</span>`)).join("") +
      `<span class="gl-count" id="glCount">${e(fmt(S.termCount, { n: items.length }))}</span></div></div>`;
    for (const k of keys) {
      if (!groups.has(k)) continue;
      h += `<section class="gl-group"><h2 class="gl-letter" id="${id}--l-${e(k)}" data-sid="l-${e(encodeURIComponent(k))}" data-label="${e(label(k))}">${e(label(k))}</h2>`;
      for (const g of groups.get(k)) {
        const where = (refs[g.id] || []).map((pid) => `<a href="#/${pid}">${e(titles[pid])}</a>`).join(", ");
        h += `<div class="gl-row" id="${id}--g-${e(g.id)}" data-aud="${g.aud}" data-text="${e([g.term, g.alt, ...(g.aliases || []), g.def].filter(Boolean).join(" "))}">` +
          `<div class="gl-term">${e(g.term)}${g.alt ? `<small>${e(g.alt)}</small>` : ""}</div>` +
          `<div class="gl-def">${e(g.def)}<span class="gl-meta"><span class="chip">${e(S.aud[g.aud])}</span>${where ? `→ ${where}` : ""}</span></div></div>`;
      }
      h += "</section>";
    }
    return h + `<p class="gl-empty" id="glEmpty" hidden>${e(S.termNone)}</p>`;
  }

  // 왼쪽 트리 (현재 위치는 런타임이 표시)
  let nav = "";
  for (const part of tree.parts) {
    nav += `<div class="part">${e(part.title)}</div>`;
    for (const it of part.items) {
      if (!it.section) { nav += `<a href="#/${e(it.id)}" data-id="${e(it.id)}">${e(it.title)}</a>`; continue; }
      const s = it.section;
      nav += `<div class="sec" data-sec="${e(s.id)}"><div class="sec-row"><a href="#/${e(s.id)}" data-id="${e(s.id)}">${e(s.title)}</a>` +
        `<button type="button" class="tog" aria-label="${e(S.toggleSection)}" aria-expanded="false">${CHEV}</button></div><div class="sec-kids">` +
        it.pages.map((p) => `<a href="#/${e(p.id)}" data-id="${e(p.id)}">${e(p.title)}</a>`).join("") + "</div></div>";
    }
  }
  const footBits = [book.version ? `${book.product} v${book.version}` : book.product, ctx.dateLabel].filter(Boolean);
  nav += `<div class="side-foot">${e(footBits.join(" · "))}<br>${e(S.offline)}</div>`;

  const home = tree.order.find((id) => tree.pages.get(id).type === "home") || tree.order[0];
  const data = {
    kind, lang, product: book.product, kindTitle, home, titles, crumbs, secOf, sections,
    glossaryPage: ctx.glossaryPageId, strings: S,
    glossary: terms.map((g) => ({ id: g.id, term: g.term, alt: g.alt, aud: g.aud, def: g.def }))
  };

  const mark = brandMark(ctx, "md");
  const brand = `<a class="brand" href="#/${e(home)}">${mark.html}<span class="pname">${e(book.product)}</span><span class="kind">${e(kindTitle)}</span></a>`;
  const badges = deliveryBadges(ctx, mark.who);
  const bodyHtml = `<a class="skip" href="#content">${lang === "ko" ? "본문으로 건너뛰기" : "Skip to content"}</a>
<header class="topbar">
  <button type="button" class="icon-btn menu-btn" id="menuBtn" aria-label="${e(S.menu)}">☰</button>
  ${brand}
  <div class="spacer"></div>
  <button type="button" class="search-btn" id="searchBtn" aria-label="${e(S.search)}"><svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="7" cy="7" r="5"/><path d="M11 11l4 4"/></svg><span>${e(S.search)}</span><kbd>Ctrl K</kbd></button>
  <button type="button" class="icon-btn" id="themeBtn" aria-label="${e(S.theme)}" title="${e(S.theme)}">◐</button>
  ${badges}
</header>
<div class="layout">
  <nav class="sidebar" id="sidebar" aria-label="${e(S.pages)}">${nav}</nav>
  <main class="content" id="content">
${articles.join("\n")}
  </main>
  <aside class="pagetoc" id="pagetoc" aria-label="${e(S.onThisPage)}"><div class="toc-title" id="tocTitle">${e(S.onThisPage)}</div><ul id="tocList"></ul><a class="toc-top" href="#" id="toTop">↑ ${e(S.toTop)}</a></aside>
</div>
<div id="tip" class="term-tip" role="tooltip" hidden></div>
<div id="search" class="search" hidden><div class="search-box" role="dialog" aria-modal="true" aria-label="${e(S.search)}"><input id="q" type="search" placeholder="${e(S.searchPlaceholder)}" aria-label="${e(S.search)}" autocomplete="off"><ul id="results" role="listbox"></ul><div class="search-foot"><kbd>↑</kbd><kbd>↓</kbd> ${e(S.navMove)} <kbd>Enter</kbd> ${e(S.navOpen)} <kbd>Esc</kbd> ${e(S.navClose)}</div></div></div>
<div id="lightbox" class="lightbox" hidden></div>`;

  return { bodyHtml, data, kindTitle, home, titles };
}

function linkify(v) {
  const s = String(v ?? "");
  if (/^[\w.+-]+@[\w-]+\.[\w.-]+$/.test(s)) return `<a href="mailto:${e(s)}">${e(s)}</a>`;
  if (/^https?:\/\//.test(s)) return `<a href="${e(s)}" target="_blank" rel="noopener">${e(s)}</a>`;
  return e(s);
}

function metaLine(ctx) {
  const { book, kind, strings: S } = ctx;
  const bits = [];
  bits.push(`<span>${e(book.product)}${book.version ? " v" + e(book.version) : ""}</span>`);
  if (ctx.dateLabel) bits.push(`<span>${e(ctx.dateLabel)}</span>`);
  if (kind === "handover" && ctx.commit) bits.push(`<span>${e(fmt(S.commit, { hash: ctx.commit }))}</span>`);
  if (kind === "manual" && Array.isArray(book.contact) && book.contact[0]) bits.push(`<span>${e(S.contact)} ${linkify(loc(book.contact[0].value, ctx.lang))}</span>`);
  if (book.copyright) bits.push(`<span>${e(loc(book.copyright, ctx.lang))}</span>`);
  if (kind === "handover") bits.push(`<span class="ok">✓ ${e(fmt(S.censorOk, { n: ctx.redactedCount }))}</span>`);
  return bits.join("");
}

// 최종 HTML 문자열
// split: CSS · JS 를 파일(book.css · book.js)로 — 인라인 스크립트 · 스타일을 막는 CSP 에서 쓰기 위함.
// 데이터(application/json)는 실행되는 스크립트가 아니라 인라인으로 둠
export function htmlDocument({ lang, kind, title, css, runtimeJs, data, bodyHtml, notice, split = false }) {
  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  if (split) return `<!DOCTYPE html>
<html lang="${lang}" data-theme="light" data-book="${kind}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="app-docs">
<title>${e(title)}</title>
<!--
${notice}
-->
<link rel="stylesheet" href="book.css">
<script src="book.js" defer></script>
</head>
<body>
${bodyHtml}
<script type="application/json" id="book-data">${json}</script>
</body>
</html>
`;
  return `<!DOCTYPE html>
<html lang="${lang}" data-theme="light" data-book="${kind}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="app-docs">
<title>${e(title)}</title>
<!--
${notice}
-->
<style>
${css}
</style>
</head>
<body>
${bodyHtml}
<script type="application/json" id="book-data">${json}</script>
<script>
${runtimeJs}
</script>
</body>
</html>
`;
}

export function runtimeParts() {
  const rt = path.join(ASSETS, "runtime");
  const shared = fileURLToPath(new URL("./shared/hangul.mjs", import.meta.url));
  return {
    css: fs.readFileSync(path.join(rt, "book.css"), "utf8"),
    js: sharedRuntimeSource(shared) + "\n" + fs.readFileSync(path.join(rt, "book.js"), "utf8")
  };
}
