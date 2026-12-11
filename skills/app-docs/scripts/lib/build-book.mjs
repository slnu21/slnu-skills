// 책 하나(kind × lang) 빌드 — CLI(build.mjs)와 테스트가 함께 씀.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { loadBook, loc, BuildError } from "./config.mjs";
import { readBookTree } from "./source.mjs";
import { readGlossary, glossaryFor } from "./glossary.mjs";
import { renderBook, AssetStore } from "./render.mjs";
import { assemble, htmlDocument, runtimeParts } from "./assemble.mjs";
import { buildFonts, themeVars, checkContrast } from "./theme.mjs";
import { scan, redact } from "./censor.mjs";
import { lintMarkdown } from "./style-lint.mjs";
import { STRINGS } from "./shared/strings.mjs";

// 생성 문서에 인라인으로 들어가는 런타임(book.css · book.js)의 MIT 고지 — 지우지 말 것
export const RUNTIME_NOTICE = "app-docs runtime — Copyright (c) 2026 SlnU (slnu21), MIT License (https://github.com/slnu21/slnu-skills)";

const SPECIAL_SIDS = /^(contents|contact|g-[a-z0-9-]+|l-.+)$/;

export function gitCommit(dir) {
  try { return execFileSync("git", ["-C", dir, "rev-parse", "--short", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); }
  catch { return null; }
}

export function today(date) {
  if (date) return date;
  if (process.env.SOURCE_DATE_EPOCH) return new Date(+process.env.SOURCE_DATE_EPOCH * 1000).toISOString().slice(0, 10);
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function outputName(book, kind, lang) {
  const base = book[kind].output || `${kind}.html`;
  return book.languages.length > 1 ? base.replace(/\.html$/i, `.${lang}.html`) : base;
}

// opts: { kind, lang, mode: "single"|"split", date, manualInfo, profile, profilesDir }
export function buildBook(bookDir, opts) {
  const prep = prepareBook(bookDir, opts);
  const { book, kind, lang, S, tree, ctx, rendered, assets, report, problems } = prep;
  const { bodyHtml, data, kindTitle } = assemble(ctx, rendered);
  const runtime = runtimeParts();
  const fonts = buildFonts(book.theme, bodyHtml + JSON.stringify(data), assets);
  report.info.push(...fonts.notes.filter((n) => n.startsWith("글꼴: ")));
  report.warnings.push(...fonts.notes.filter((n) => !n.startsWith("글꼴: ")));
  report.warnings.push(...checkContrast(book.theme));
  // 납품 프로필: 어떤 프로필 · 로고가 들어갔는지 — 다른 고객 로고가 섞이지 않았는지 사람이 확인
  reportProfile(book, ctx, report);
  const css = fonts.css + themeVars(book.theme, fonts.families) + runtime.css;
  const notice = noticeOf(book, kindTitle);
  const split = opts.mode === "split";
  const html = htmlDocument({ lang, kind, title: `${book.product} ${kindTitle}`, css, runtimeJs: runtime.js, data, bodyHtml, notice, split });
  if (split) {
    assets.files.set("book.css", Buffer.from(`/*\n${notice}\n*/\n` + css));
    assets.files.set("book.js", Buffer.from(`/* ${RUNTIME_NOTICE} */\n` + runtime.js));
  }

  // 도움말 연결 표 (설명서): 페이지 id · 제목 id — 앱 도움말 버튼과의 약속
  const helpMap = kind === "manual" ? {
    product: book.product, version: book.version || null, lang, file: outputName(book, kind, lang),
    pages: tree.order.map((id) => ({ id, title: tree.pages.get(id).title, url: `#/${id}`, headings: rendered.get(id).headings.filter((h) => h.level <= 3).map((h) => h.sid) }))
  } : null;

  finishReport(report, problems);
  report.bytes = Buffer.byteLength(html) + [...assets.files.values()].reduce((s, b) => s + b.length, 0);
  const headingIndex = new Map([...rendered].map(([id, r]) => [id, new Set(r.headings.map((h) => h.sid))]));
  void S;
  return { html, helpMap, assets, report, headingIndex, book };
}

export function noticeOf(book, kindTitle) {
  return [
    `${book.product} — ${kindTitle} · app-docs 로 생성`,
    RUNTIME_NOTICE,
    `Pretendard: Copyright (c) 2021 Kil Hyung-jin, SIL Open Font License 1.1 (https://github.com/orioncactus/pretendard)`
  ].join("\n");
}

export function reportProfile(book, ctx, report) {
  const prof = book.delivery && book.delivery.profile;
  if (!prof) return;
  report.profile = { id: prof.id, chain: prof.chain, customer: prof.customer && prof.customer.id, vendor: prof.vendor && prof.vendor.id, logos: ctx.logosUsed || [] };
  report.info.push(`납품 프로필: ${prof.chain.join(" → ")} (보관함 ${book.delivery.profilesDir.dir})`);
  report.info.push(`들어간 로고: ${(ctx.logosUsed || []).map((l) => `${l.who}(${path.basename(l.file)})`).join(", ") || "없음"}`);
  for (const r of [prof.customer, prof.vendor]) for (const f of r && r.logo ? new Set([r.logo.light, r.logo.dark]) : []) if (!fs.existsSync(f)) report.warnings.push(`로고 파일 없음: ${f}`);
}

export function finishReport(report, problems) {
  report.errors = problems.filter((p) => p.level === "error").map((p) => `${p.where} ${p.msg}`);
  report.warnings.push(...problems.filter((p) => p.level === "warn").map((p) => `${p.where} ${p.msg}`));
}

// 원본 읽기 · 검열 · 렌더 · 링크 검사까지 — 웹북(buildBook)과 인쇄판(PDF 내보내기)이 함께 씀
export function prepareBook(bookDir, opts) {
  const book = opts.book || loadBook(bookDir, { profile: opts.profile, profilesDir: opts.profilesDir });
  const { kind, lang } = opts;
  const S = STRINGS[lang] || STRINGS.en;
  const problems = [];
  const report = { kind, lang, warnings: [], info: [], style: [], censorWarn: [], errors: [] };

  const tree = readBookTree(bookDir, kind, lang);
  const all = readGlossary(path.join(bookDir, "glossary.md"));
  const { items: terms, warnings: gw } = glossaryFor(all, { kind, lang });
  report.warnings.push(...gw);

  // 용어 사전 페이지가 없으면 「부록」 파트 끝에 자동으로 붙임
  let glossaryPage = [...tree.pages.values()].find((p) => p.type === "glossary");
  if (!glossaryPage && terms.length) {
    glossaryPage = { id: "glossary", title: S.glossary, type: "glossary", body: "", bodyLine: 1, rel: "(auto) glossary", file: path.join(tree.root, "glossary.md"), sources: [], part: lang === "ko" ? "부록" : "Appendix", partId: "appendix", section: null, depth: 2 };
    let part = tree.parts.find((pt) => pt.id === "appendix");
    if (!part) { part = { id: "appendix", title: glossaryPage.part, items: [] }; tree.parts.push(part); }
    glossaryPage.part = part.title;
    part.items.push(glossaryPage); tree.pages.set("glossary", glossaryPage); tree.order.push("glossary");
  }

  // 검열: block 은 가리고 건수 기록, warn 은 확인 목록으로
  const allow = [...(book.censor.allow || []), ...((book.contact || []).map((c) => String(loc(c.value, lang))))];
  let redacted = 0;
  for (const p of tree.pages.values()) {
    const found = scan(p.body, { book: kind, allow });
    if (found.length) {
      const r = redact(p.body, found, lang);
      p.body = r.text; redacted += r.count;
      for (const f of found) (f.level === "block" ? report.info : report.censorWarn).push(`${p.rel}:${p.bodyLine + f.line - 1} ${f.level === "block" ? "가림" : "확인"} — ${f.label[0]}: ${f.level === "block" ? "(값 숨김)" : f.value}`);
    }
    for (const s of lintMarkdown(p.body, { lang })) report.style.push(`${p.rel}:${p.bodyLine + s.line - 1} [${s.level}] ${s.text} — ${s.hint}`);
  }
  for (const g of terms) {
    const found = scan(g.def, { book: kind, allow });
    if (found.some((f) => f.level === "block")) { g.def = redact(g.def, found, lang).text; redacted += found.filter((f) => f.level === "block").length; }
  }

  const assets = new AssetStore(opts.mode || "single");
  const manualLink = loc(book.handover.manual_link, lang) || outputName(book, "manual", lang);
  const ctx = {
    book, kind, lang, strings: S, tree, terms, assets, bookDir,
    glossaryPageId: glossaryPage ? glossaryPage.id : "",
    manualLink, xbookLabel: loc(book.manual.title, lang),
    redactedCount: redacted
  };
  const rendered = renderBook(ctx);

  // 링크 검사 (페이지 · 제목)
  const sids = new Map();
  for (const [id, r] of rendered) sids.set(id, new Set(r.headings.map((h) => h.sid)));
  for (const [id, r] of rendered) {
    const p = tree.pages.get(id);
    problems.push(...r.problems);
    for (const l of r.links) {
      if (!sids.has(l.id)) problems.push({ level: "error", where: p.rel, msg: `링크 대상 페이지 없음: ${l.id}` });
      else if (l.h && !sids.get(l.id).has(l.h) && !SPECIAL_SIDS.test(l.h)) problems.push({ level: "error", where: p.rel, msg: `링크 대상 제목 없음: ${l.id}#${l.h}` });
    }
    for (const l of r.crossLinks) {
      const mi = opts.manualInfo;
      if (!mi) { report.warnings.push(`${p.rel}: 설명서 원본이 없어 manual:${l.id} 링크를 검사하지 못함`); continue; }
      if (!mi.has(l.id)) problems.push({ level: "error", where: p.rel, msg: `설명서에 없는 페이지: manual:${l.id}` });
      else if (l.h && !mi.get(l.id).has(l.h) && !SPECIAL_SIDS.test(l.h)) problems.push({ level: "error", where: p.rel, msg: `설명서에 없는 제목: manual:${l.id}#${l.h}` });
    }
    if (kind === "manual") for (const x of r.externalLinks) report.info.push(`${p.rel}: 외부 링크 — 앱 내장 · 오프라인에서는 열리지 않을 수 있음: ${x.href}`);
    if (p.depth === 3 && !p.summary && !/<p class="lead">/.test(r.html)) report.warnings.push(`${p.rel}: 요약(summary)도 첫 문단도 없음 — 섹션 카드가 비어 보임`);
  }
  // 쓰이지 않은 용어: 링크된 것 + 본문에 글자로 나온 것(한 글자 · auto: false 용어 포함)은 「쓰임」.
  // 인수인계에서는 사용자 · 운영자 전용 용어는 안 쓰여도 정상이라 빼고 봄
  const used = new Set(); for (const r of rendered.values()) for (const t of r.usedTerms) used.add(t);
  const allText = [...tree.pages.values()].map((p) => p.body).join("\n").toLowerCase();
  const unused = terms
    .filter((t) => !(kind === "handover" && (t.aud === "user" || t.aud === "ops")))
    .filter((t) => !used.has(t.id) && ![t.term, ...(t.aliases || [])].some((n) => n && allText.includes(n.toLowerCase())))
    .map((t) => t.term);
  if (unused.length) report.info.push(`본문에서 쓰이지 않은 용어 ${unused.length}개: ${unused.slice(0, 12).join(", ")}${unused.length > 12 ? " …" : ""}`);

  const date = today(opts.date);
  ctx.dateLabel = (kind === "manual" ? S.published : S.built).replace("{date}", date);
  if (kind === "handover") {
    const repo = book.handover.repo ? path.resolve(bookDir, book.handover.repo) : bookDir;
    ctx.commit = opts.commit !== undefined ? opts.commit : gitCommit(repo);
  }

  report.redacted = redacted;
  report.pages = tree.order.length;
  ctx.date = date;
  return { book, kind, lang, S, tree, terms, ctx, rendered, assets, report, problems, glossaryPage };
}

// help-map 비교: 예전에 있던 id 가 사라졌는지
export function compareHelpMap(prev, next) {
  if (!prev || !Array.isArray(prev.pages)) return [];
  const now = new Map(next.pages.map((p) => [p.id, new Set(p.headings)]));
  const gone = [];
  for (const p of prev.pages) {
    if (!now.has(p.id)) { gone.push(`#/${p.id}`); continue; }
    for (const h of p.headings || []) if (!now.get(p.id).has(h)) gone.push(`#/${p.id}/${h}`);
  }
  return gone;
}

export { BuildError };
