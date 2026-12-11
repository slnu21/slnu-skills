#!/usr/bin/env node
// 전달용 내보내기 — PDF · XLSX. 같은 원본 · 같은 납품 프로필로 표지 · 결재 · 개정 이력 · 목차 · 머리말/꼬리말이 든 A4 문서.
//   node export.mjs <원본 폴더> [--format pdf|xlsx|pdf,xlsx] [--kind manual|handover] [--lang ko|en] [--doc <산출물 코드>|all]
//                   [--profile <이름>|none] [--profiles <보관함>] [--out <폴더>] [--date YYYY-MM-DD] [--keep-html] [--chrome <경로>] [--json]
// book.yml delivery.deliverables 가 있으면 산출물마다 파일 하나(그 파트만), 없으면 책 전체가 파일 하나.
// 끝 코드: 0 성공 · 1 오류 · 2 사용법 오류
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadBook, BuildError, loc } from "./lib/config.mjs";
import { prepareBook, finishReport, outputName } from "./lib/build-book.mjs";
import { printDocument, pdfDestPages, resolvePrint } from "./lib/print.mjs";
import { bookWorkbook } from "./lib/xlsx-book.mjs";
import { writeXlsx } from "./lib/xlsx.mjs";
import { readImage, dataUri } from "./lib/images.mjs";
import { launch, openPage, fileUrl, findBrowser } from "./lib/cdp.mjs";

export const FORMATS = ["pdf", "xlsx"];

// 로고 → PNG(엑셀 · 문서 파일용). SVG 등은 브라우저로 3배 크기 그림, 배경 투명
export async function logoPng(conn, file) {
  const img = readImage(file);
  if (img.ext === ".png" && img.size) return { png: img.buf, w: img.size.w, h: img.size.h };
  const page = await openPage(conn, { width: 900, height: 400, scale: 3 });
  try {
    await page.send("Emulation.setDefaultBackgroundColorOverride", { color: { r: 0, g: 0, b: 0, a: 0 } });
    await page.goto("about:blank");
    await page.eval(`(() => { document.body.style.margin = "0"; const i = new Image(); i.id = "l"; i.style.cssText = "height:120px;display:block"; i.src = ${JSON.stringify(dataUri(img))}; document.body.appendChild(i); return i.decode().then(() => true); })()`);
    const [x, y, w, h] = (await page.rects(["#l"]))[0];
    const png = await page.screenshot({ clip: { x, y, width: w, height: h } });
    return { png, w: Math.round(w * 3), h: Math.round(h * 3) };
  } finally { await conn.send("Target.closeTarget", { targetId: page.targetId }).catch(() => {}); }
}

async function profileLogos(conn, prof) {
  const out = {};
  for (const who of ["customer", "vendor"]) {
    const w = prof && prof[who];
    if (w && w.logo && fs.existsSync(w.logo.light)) out[who] = await logoPng(conn, w.logo.light);
  }
  return out;
}

const USAGE = `사용법: node export.mjs <원본 폴더> [--format pdf|xlsx|pdf,xlsx] [--kind manual|handover] [--lang ko|en] [--doc 코드|all]
                       [--profile 이름|none] [--profiles 보관함] [--out 폴더] [--date YYYY-MM-DD] [--keep-html] [--chrome 경로] [--json]`;

export function parseArgs(argv) {
  const a = { _: [], format: "pdf", kind: null, lang: null, doc: "all", profile: undefined, profiles: null, out: null, date: null, keepHtml: false, chrome: null, json: false };
  for (let i = 0; i < argv.length; i++) {
    const v = argv[i];
    if (v === "--format") a.format = argv[++i];
    else if (v === "--kind") a.kind = argv[++i];
    else if (v === "--lang") a.lang = argv[++i];
    else if (v === "--doc") a.doc = argv[++i];
    else if (v === "--profile") a.profile = argv[++i];
    else if (v === "--profiles") a.profiles = argv[++i];
    else if (v === "--out") a.out = argv[++i];
    else if (v === "--date") a.date = argv[++i];
    else if (v === "--chrome") a.chrome = argv[++i];
    else if (v === "--keep-html") a.keepHtml = true;
    else if (v === "--json") a.json = true;
    else if (v === "-h" || v === "--help") a.help = true;
    else a._.push(v);
  }
  return a;
}

export function safeFileName(s) { return String(s).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "_").replace(/\s+/g, " ").trim().slice(0, 120) || "document"; }

// 산출물 목록: deliverables 중 이 책(kind)에 속한 것. kind 를 안 적으면 handover(설계 · 인수인계 산출물)
export function deliverablesFor(book, kind, docFilter) {
  const list = Array.isArray(book.delivery && book.delivery.deliverables) ? book.delivery.deliverables : [];
  const mine = list.filter((d) => (d.kind || "handover") === kind);
  if (!mine.length) return [null];   // 책 전체 하나
  const pick = docFilter && docFilter !== "all" ? mine.filter((d) => String(d.doc) === String(docFilter)) : mine;
  return pick;
}

// HTML 한 장 → PDF 버퍼 (글꼴 · 그림이 다 열린 뒤)
async function renderPdf(conn, html, tmpDir, name) {
  const file = path.join(tmpDir, name);
  fs.writeFileSync(file, html);
  const page = await openPage(conn, { width: 1000, height: 1400 });
  await page.goto(fileUrl(file));
  // 글꼴 · 그림이 다 열릴 때까지(최대 15초) — 늦게 불러오기(lazy) 그림은 인쇄판에서 이미 뺌
  await page.eval(`Promise.race([document.fonts.ready.then(() => Promise.all([...document.images].map(i => i.decode().catch(() => 0)))), new Promise(r => setTimeout(r, 15000))]).then(() => true)`);
  const { data } = await page.send("Page.printToPDF", { preferCSSPageSize: true, printBackground: true, generateDocumentOutline: true });
  await conn.send("Target.closeTarget", { targetId: page.targetId }).catch(() => {});
  return { buf: Buffer.from(data, "base64"), logs: page.logs };
}

// 한 문서: 1차 인쇄 → 목차 쪽 번호 · 전체 쪽 수 → 2차 인쇄
export async function exportPdf(conn, prep, { deliverable = null, tmpDir }) {
  const first = printDocument(prep, { deliverable });
  const p1 = await renderPdf(conn, first.html, tmpDir, "pass1.html");
  const d1 = pdfDestPages(p1.buf);
  const COVER = 1;
  const pageNums = new Map();
  const missing = [];
  for (const t of first.toc) { const n = d1.dests.get(t.target); if (n) pageNums.set(t.target, n - COVER); else missing.push(t.target); }
  const total = d1.pages - COVER;
  const second = printDocument(prep, { deliverable, pageNums, total });
  const p2 = await renderPdf(conn, second.html, tmpDir, "pass2.html");
  const d2 = pdfDestPages(p2.buf);
  const warnings = [...second.warnings];
  if (missing.length) warnings.push(`목차 쪽 번호를 찾지 못함: ${missing.join(", ")}`);
  if (d2.pages !== d1.pages) warnings.push(`2차 인쇄 쪽 수가 달라짐(${d1.pages} → ${d2.pages}) — 목차 쪽 번호가 어긋날 수 있음`);
  else for (const [t, n] of pageNums) if (d2.dests.get(t) !== n + COVER) { warnings.push(`목차 쪽 번호 어긋남: ${t}`); break; }
  const logs = [...p1.logs, ...p2.logs].map((l) => `${l.type}: ${l.text}`);
  return { pdf: p2.buf, html: second.html, pages: d2.pages, set: second.set, logosUsed: second.logosUsed, warnings, logs, fontNotes: second.fontNotes };
}

export async function main(argv, out = console.log, err = console.error) {
  const a = parseArgs(argv);
  if (a.help || a._.length !== 1) { out(USAGE); return a.help ? 0 : 2; }
  const formats = String(a.format).split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  const bad = formats.filter((f) => !FORMATS.includes(f));
  if (!formats.length || bad.length) { err(`지원하지 않는 형식: ${bad.join(", ") || a.format} — ${FORMATS.join(" · ")} (DOCX · HWPX 는 다음 단계)`); return 2; }
  const bookDir = path.resolve(a._[0]);
  let book;
  try { book = loadBook(bookDir, { profile: a.profile, profilesDir: a.profiles }); }
  catch (e) { report(e, err); return 1; }
  if (!findBrowser(a.chrome)) { err("✖ Chrome · Edge · Chromium 을 찾지 못함 — --chrome 으로 경로 지정"); return 1; }
  const kinds = a.kind ? [a.kind] : ["manual", "handover"].filter((k) => fs.existsSync(path.join(bookDir, k)));
  const langs = a.lang ? [a.lang] : book.languages;
  const outDir = path.resolve(a.out || path.join(bookDir, "dist"));
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "app-docs-pdf-"));
  const results = [];
  let failed = false;
  const conn = await launch({ browser: findBrowser(a.chrome) });
  try {
    for (const kind of kinds) for (const lang of langs) {
      if (!fs.existsSync(path.join(bookDir, kind, lang))) { if (!a.kind || !a.lang) continue; err(`원본 없음: ${kind}/${lang}`); failed = true; continue; }
      let prep;
      try { prep = prepareBook(bookDir, { book, kind, lang, date: a.date, mode: "single" }); }
      catch (e) { report(e, err); failed = true; continue; }
      finishReport(prep.report, prep.problems);
      if (prep.report.errors.length) {
        failed = true;
        results.push({ kind, lang, file: null, errors: prep.report.errors });
        if (!a.json) { err(`✖ ${kind}/${lang}: 원본 오류 — build.mjs 로 먼저 고침`); for (const x of prep.report.errors.slice(0, 20)) err("    · " + x); }
        continue;
      }
      const dvs = deliverablesFor(book, kind, a.doc);
      if (!dvs.length) { err(`산출물 「${a.doc}」 없음 (${kind})`); failed = true; continue; }
      const prof = book.delivery.profile;
      const logos = formats.includes("xlsx") ? await profileLogos(conn, prof) : {};
      for (const dv of dvs) {
        const docNo = resolvePrint(prep, { deliverable: dv }).vars.docNo;
        const base = dv ? safeFileName([docNo, loc(dv.title, lang) || dv.doc].filter(Boolean).join("_")) + (book.languages.length > 1 ? `.${lang}` : "")
          : outputName(book, kind, lang).replace(/\.html$/i, "");
        fs.mkdirSync(outDir, { recursive: true });
        for (const fmt of formats) {
          let res;
          if (fmt === "pdf") {
            const r = await exportPdf(conn, prep, { deliverable: dv, tmpDir });
            const file = path.join(outDir, base + ".pdf");
            fs.writeFileSync(file, r.pdf);
            if (a.keepHtml) fs.writeFileSync(path.join(outDir, base + ".print.html"), r.html);
            res = { format: fmt, kind, lang, doc: dv ? dv.doc : null, file, pages: r.pages, bytes: r.pdf.length, profile: prof ? prof.chain : null, logos: r.logosUsed.map((l) => `${l.who}(${path.basename(l.file)})`), warnings: r.warnings, console: r.logs };
            if (!a.json) out(`\n✔ ${kind}/${lang}${dv ? ` [${dv.doc}]` : ""} PDF → ${path.relative(process.cwd(), file)}  · ${r.pages}쪽(표지 포함) · ${Math.round(r.pdf.length / 1024)} KB`);
          } else {
            const { wb, report: xr } = bookWorkbook(prep, { deliverable: dv, logos });
            const buf = writeXlsx(wb);
            const file = path.join(outDir, base + ".xlsx");
            fs.writeFileSync(file, buf);
            const used = Object.keys(logos).map((who) => `${prof[who].id}(${path.basename(prof[who].logo.light)})`);
            res = { format: fmt, kind, lang, doc: dv ? dv.doc : null, file, sheets: wb.sheets.map((s) => s.name), bytes: buf.length, profile: prof ? prof.chain : null, logos: used, warnings: [...xr.warnings, ...(xr.skipped.length ? [`표 없는 페이지 ${xr.skipped.length}개는 시트로 만들지 않음: ${xr.skipped.join(", ")}`] : [])], console: [] };
            if (!a.json) out(`\n✔ ${kind}/${lang}${dv ? ` [${dv.doc}]` : ""} XLSX → ${path.relative(process.cwd(), file)}  · 시트 ${wb.sheets.length}개(${wb.sheets.map((s) => s.name).join(" · ")}) · ${Math.round(buf.length / 1024)} KB`);
          }
          results.push(res);
          if (!a.json) {
            if (prof) out(`  납품 프로필: ${prof.chain.join(" → ")} · 들어간 로고: ${res.logos.join(", ") || "없음"}`);
            for (const w of res.warnings) out("  " + (/^표 없는 페이지/.test(w) ? "안내" : "경고") + " · " + w);
            for (const l of res.console) out("  콘솔 · " + l);
          }
        }
      }
    }
  } finally {
    await conn.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
  if (a.json) out(JSON.stringify(results, null, 2));
  return failed ? 1 : 0;
}

function report(e, err) {
  if (e instanceof BuildError) { err("✖ " + e.message); for (const x of e.list) err("    · " + x); }
  else err(e && e.stack ? e.stack : String(e));
}

if (process.argv[1] && process.argv[1].endsWith("export.mjs")) main(process.argv.slice(2)).then((c) => process.exit(c));
