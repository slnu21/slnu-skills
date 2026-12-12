#!/usr/bin/env node
// 전달용 내보내기 — PDF · XLSX · DOCX · HWPX(· HWP). 같은 원본 · 같은 납품 프로필로 표지 · 결재 · 개정 이력 · 목차 · 머리말/꼬리말이 든 A4 문서.
//   node export.mjs <원본 폴더> [--format pdf,xlsx,docx,hwpx,hwp] [--kind manual|handover] [--lang ko|en] [--doc <산출물 코드>|all]
//                   [--profile <이름>|none] [--profiles <보관함>] [--out <폴더>] [--date YYYY-MM-DD] [--no-office] [--keep-html] [--chrome <경로>] [--json]
// DOCX · HWPX: 프로필 template.docx · template.hwpx(고객 양식)가 있으면 그 양식의 스타일 · 머리말을 씀.
//   설치된 Word · 한글이 있으면(Windows) 목차 쪽 번호를 채우고, hwp 는 한글로 변환함(--no-office 면 건너뜀).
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
import { zip, unzip } from "./lib/zip.mjs";
import { readImage, dataUri, imageSize } from "./lib/images.mjs";
import { docModel, pageGeometry } from "./lib/docmodel.mjs";
import { writeDocx } from "./lib/docx.mjs";
import { writeHwpx, tocPagesFromTexts } from "./lib/hwpx.mjs";
import { excelFont } from "./lib/xlsx-book.mjs";
import { officeApps, wordFinish, hwpPages, hwpSave, hwpState, hwpNote } from "./lib/office.mjs";
import { launch, openPage, fileUrl, findBrowser } from "./lib/cdp.mjs";

export const FORMATS = ["pdf", "xlsx", "docx", "hwpx", "hwp"];
const PX_MM = 25.4 / 96;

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

// 화면 · 도식 그림 → PNG(2배). 인쇄판 HTML 을 본문 폭으로 열어 그림 요소만 잘라 찍음(번호 상자 · 원이 그려진 채)
export async function rasterFigures(conn, prep, { deliverable = null, model, tmpDir }) {
  const out = new Map();
  if (!model.figures.length) return out;
  const G = pageGeometry(model.set);
  const width = Math.round(G.cw / PX_MM);
  const { html } = printDocument(prep, { deliverable });
  const file = path.join(tmpDir, "figures.html");
  fs.writeFileSync(file, html.replace("</head>", `<style>.wm,.cover,.front{display:none!important} body.print{width:${width}px;margin:0 auto} .pbody .page{margin:0}</style></head>`));
  const page = await openPage(conn, { width: width + 32, height: 1200, scale: 2 });
  try {
    await page.goto(fileUrl(file));
    await page.eval(`Promise.race([document.fonts.ready.then(() => Promise.all([...document.images].map(i => i.decode().catch(() => 0)))), new Promise(r => setTimeout(r, 15000))]).then(() => true)`);
    for (const f of model.figures) {
      const sel = f.kind === "screen" ? `[id="${f.id}"] .shot` : `[id="${f.id}"] > svg`;
      const r = await page.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: "start" }); const b = e.getBoundingClientRect(); return { x: b.x + scrollX, y: b.y + scrollY, w: b.width, h: b.height }; })()`);
      if (!r || r.w < 2 || r.h < 2) continue;
      if (r.h > 1150) await page.viewport(width + 32, Math.ceil(r.h) + 40);
      const png = await page.screenshot({ clip: { x: r.x, y: r.y, width: r.w, height: r.h } });
      out.set(f.id, { png, w: r.w, h: r.h });
      if (r.h > 1150) await page.viewport(width + 32, 1200);
    }
  } finally { await conn.send("Target.closeTarget", { targetId: page.targetId }).catch(() => {}); }
  return out;
}

// 본문 그림(data URI) → { buf, ext, w, h }. PNG · JPEG 는 그대로, 그 밖(SVG · WebP · GIF)은 브라우저로 PNG
export async function resolveImages(conn, blocks) {
  const out = new Map();
  for (const b of blocks) {
    if (out.has(b.src)) continue;
    const m = String(b.src).match(/^data:image\/([a-z+.-]+);base64,(.*)$/i);
    if (!m) continue;
    const buf = Buffer.from(m[2], "base64");
    const type = m[1].toLowerCase();
    if (type === "png" || type === "jpeg" || type === "jpg") {
      const size = imageSize(buf, type === "png" ? ".png" : ".jpg");
      if (size) { out.set(b.src, { buf, ext: type === "png" ? "png" : "jpeg", w: size.w, h: size.h }); continue; }
    }
    const page = await openPage(conn, { width: 1600, height: 1200, scale: 2 });
    try {
      await page.send("Emulation.setDefaultBackgroundColorOverride", { color: { r: 0, g: 0, b: 0, a: 0 } });
      await page.goto("about:blank");
      await page.eval(`(() => { document.body.style.margin = "0"; const i = new Image(); i.id = "l"; i.style.display = "block"; i.src = ${JSON.stringify(b.src)}; document.body.appendChild(i); return i.decode().then(() => true); })()`);
      const [x, y, w, h] = (await page.rects(["#l"]))[0];
      out.set(b.src, { buf: await page.screenshot({ clip: { x, y, width: w, height: h } }), ext: "png", w, h });
    } catch { /* 그림 자리는 대체 글로 */ } finally { await conn.send("Target.closeTarget", { targetId: page.targetId }).catch(() => {}); }
  }
  return out;
}

// Word 로 다시 저장하면 「마지막 수정한 사람」에 이 PC 의 Office 사용자 이름이 들어감 → 수행사 이름으로 바꿈
export function scrubDocx(file, who) {
  const files = unzip(fs.readFileSync(file));
  const core = files.get("docProps/core.xml");
  if (!core) return;
  const name = String(who || "app-docs").replace(/[&<>]/g, "");
  files.set("docProps/core.xml", Buffer.from(core.toString("utf8").replace(/<cp:lastModifiedBy>[^<]*<\/cp:lastModifiedBy>/, `<cp:lastModifiedBy>${name}</cp:lastModifiedBy>`).replace(/<dc:creator>[^<]*<\/dc:creator>/, `<dc:creator>${name}</dc:creator>`)));
  const names = ["[Content_Types].xml", ...[...files.keys()].filter((k) => k !== "[Content_Types].xml")];
  fs.writeFileSync(file, zip(names.map((n) => ({ name: n, data: files.get(n) }))));
}

// DOCX · HWPX · HWP 한 문서. 고객 양식은 프로필 template.docx · template.hwpx
export async function exportDocument(conn, prep, { fmt, deliverable = null, logos = {}, tmpDir, outDir, base, office = true, kind, lang, prof }) {
  const model = docModel(prep, { deliverable });
  const figures = await rasterFigures(conn, prep, { deliverable, model, tmpDir });
  const images = await resolveImages(conn, model.images);
  const book = prep.book;
  const font = excelFont(book.theme, lang);
  const letter = (book.logo_text || String(book.product).charAt(0) || "?").toUpperCase();
  const tplPath = prof && prof.settings && prof.settings.template ? prof.settings.template[fmt === "docx" ? "docx" : "hwpx"] : null;
  const warnings = [...model.set.warnings];
  let template = null;
  if (tplPath) { if (fs.existsSync(tplPath)) template = fs.readFileSync(tplPath); else warnings.push(`고객 양식 파일 없음: ${tplPath} — 기본 모양으로 만듦`); }
  const apps = office ? officeApps() : { word: false, hwp: false };
  const logosOf = (whos) => (whos || []).map((who) => `${prof[who].id}(${path.basename(prof[who].logo.light)})`);
  const used = logosOf(Object.keys(logos));
  const res = { format: fmt, kind, lang, doc: deliverable ? deliverable.doc : null, file: null, pages: null, bytes: 0, profile: prof ? prof.chain : null, logos: used, template: template ? tplPath : null, warnings, console: [] };
  const common = { theme: book.theme, font, figures, images, logos, template, letter };
  try {
    if (fmt === "docx") {
      const r = writeDocx(model, { ...common, updateFields: !apps.word });
      warnings.push(...r.warnings);
      const file = path.join(outDir, base + ".docx");
      fs.writeFileSync(file, r.buf);
      if (apps.word) {
        const w = wordFinish(file);
        if (w.ok) { res.pages = w.pages; scrubDocx(file, model.set.vars.vendorFull); } else warnings.push(`Word 마무리 실패 — 목차 쪽 번호는 문서를 열 때 갱신해야 함: ${w.error}`);
      } else warnings.push(`${office ? "Word 없음" : "--no-office"} — 목차 쪽 번호는 받는 사람이 Word 로 열 때 채워짐(「필드 업데이트」 확인 창 → 예)`);
      res.report = r.report;
      res.logos = logosOf(r.report.logos);
      return Object.assign(res, { file, bytes: fs.statSync(file).size });
    }
    // HWPX: 1차(목차 쪽 칸 00) → 한글로 쪽 글자 읽기 → 2차(쪽 번호 · 전체 쪽 수)
    // 한글 자동화를 못 쓰면(한글 없음 · 보안 모듈 미등록) 목차는 쪽 번호 없이, .hwp 요청은 .hwpx 로 대신 냄
    const hs = hwpState(apps, office);
    res.hwp = hs;
    const hwpxFile = path.join(fmt === "hwp" && hs === "ok" ? tmpDir : outDir, base + ".hwpx");
    let r = writeHwpx(model, { ...common, tocPages: apps.hwp });
    fs.writeFileSync(hwpxFile, r.buf);
    if (apps.hwp) {
      const pg = hwpPages(hwpxFile);
      if (pg.ok) {
        const texts = Array.isArray(pg.texts) ? pg.texts : [pg.texts];
        const t = tocPagesFromTexts(texts, model.toc, { cover: r.cover, startText: r.startText });
        r = writeHwpx(model, { ...common, tocPages: true, pageNums: t.map, totalPages: pg.pages - t.cover });
        fs.writeFileSync(hwpxFile, r.buf);
        res.pages = pg.pages;
        if (t.missing.length) warnings.push(`목차 쪽 번호를 찾지 못한 항목 ${t.missing.length}개: ${t.missing.slice(0, 5).join(", ")}`);
      } else warnings.push(`한글로 쪽을 읽지 못함 — 목차에 쪽 번호 없음: ${pg.error}`);
    } else warnings.push(hwpNote(hs, "목차 쪽 번호 채우기를") + " (목차는 쪽 번호 칸 없이)");
    warnings.push(...r.warnings);
    res.report = r.report;
    res.logos = logosOf(r.report.logos);
    if (fmt === "hwpx") return Object.assign(res, { file: hwpxFile, bytes: fs.statSync(hwpxFile).size });
    if (hs !== "ok") {
      warnings.push(`.hwp 대신 .hwpx 를 냄(한글 자동화를 쓸 수 없음 — 위 안내) — 한글에서 열어 「다른 이름으로 저장 › 한글 문서(*.hwp)」로 바꿀 수 있음`);
      return Object.assign(res, { file: hwpxFile, bytes: fs.statSync(hwpxFile).size, fallback: "hwpx" });
    }
    const file = path.join(outDir, base + ".hwp");
    const s = hwpSave(hwpxFile, file, "HWP");
    if (!s.ok || !fs.existsSync(file)) { warnings.push(`HWP 변환 실패: ${s.error || "파일 없음"}`); return res; }
    return Object.assign(res, { file, bytes: fs.statSync(file).size });
  } catch (e) {
    warnings.push(`${fmt.toUpperCase()} 만들기 실패: ${e && e.message}`);
    res.console.push(String(e && e.stack));
    return res;
  }
}

const USAGE = `사용법: node export.mjs <원본 폴더> [--format pdf,xlsx,docx,hwpx,hwp] [--kind manual|handover] [--lang ko|en] [--doc 코드|all]
                       [--profile 이름|none] [--profiles 보관함] [--out 폴더] [--date YYYY-MM-DD] [--no-office] [--keep-html] [--chrome 경로] [--json]`;

export function parseArgs(argv) {
  const a = { _: [], format: "pdf", kind: null, lang: null, doc: "all", profile: undefined, profiles: null, out: null, date: null, keepHtml: false, office: true, chrome: null, json: false };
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
    else if (v === "--no-office") a.office = false;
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
  if (!formats.length || bad.length) { err(`지원하지 않는 형식: ${bad.join(", ") || a.format} — ${FORMATS.join(" · ")} `); return 2; }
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
      const logos = formats.some((f) => f !== "pdf") ? await profileLogos(conn, prof) : {};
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
          } else if (fmt === "docx" || fmt === "hwpx" || fmt === "hwp") {
            res = await exportDocument(conn, prep, { fmt, deliverable: dv, logos, tmpDir, outDir, base, office: a.office, kind, lang, prof });
            if (!res.file) failed = true;
            if (!a.json) out(res.file ? `\n✔ ${kind}/${lang}${dv ? ` [${dv.doc}]` : ""} ${fmt.toUpperCase()}${res.fallback ? ` (대신 ${res.fallback.toUpperCase()})` : ""} → ${path.relative(process.cwd(), res.file)}  · ${res.pages ? res.pages + "쪽(표지 포함) · " : ""}${Math.round(res.bytes / 1024)} KB${res.template ? ` · 고객 양식 ${path.basename(res.template)}` : ""}` : `\n✖ ${kind}/${lang}${dv ? ` [${dv.doc}]` : ""} ${fmt.toUpperCase()} 실패`);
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
            if (prof) out(`  납품 프로필: ${prof.chain.join(" → ")} · 들어간 로고: ${res.logos.join(", ") || (res.template ? "없음(고객 양식의 표지 · 머리말 그림을 씀)" : "없음")}`);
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
