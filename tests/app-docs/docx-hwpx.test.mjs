// DOCX · HWPX: HTML 나무 · 문서 모델(블록 · 글자 조각) · 공용 도우미(머리말 칸 · 열 너비 · 양식 빈칸) · 목차 쪽 찾기,
// 작성기 꾸러미 구조(기본 · 고객 양식), 그리고 내보내기 CLI 와(설치돼 있으면) 실제 Word · 한글로 열기
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { unzip } from "../../skills/app-docs/scripts/lib/zip.mjs";
import { parseHtml, textOf, findAll, hasClass, decodeEntities } from "../../skills/app-docs/scripts/lib/html-tree.mjs";
import { pageBlocks, tidyRuns, runsText, circled, docModel, modelText, slotParts, colWidths, toMm, pageGeometry, tint, paletteOf, fillPlaceholders, placeholderValues } from "../../skills/app-docs/scripts/lib/docmodel.mjs";
import { writeDocx, mergeStyles, readTemplate, withNamespaces } from "../../skills/app-docs/scripts/lib/docx.mjs";
import { writeHwpx, readHwpxTemplate, tocPagesFromTexts, topParagraphs } from "../../skills/app-docs/scripts/lib/hwpx.mjs";
import { prepareBook } from "../../skills/app-docs/scripts/lib/build-book.mjs";
import { loadBook } from "../../skills/app-docs/scripts/lib/config.mjs";
import { findBrowser } from "../../skills/app-docs/scripts/lib/cdp.mjs";
import { officeApps, wordFinish, hwpPages } from "../../skills/app-docs/scripts/lib/office.mjs";
import { main as exportCli, scrubDocx } from "../../skills/app-docs/scripts/export.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const DESIGN = path.join(ROOT, "examples", "app-docs", "gaon-reservation", "design");
const TASKBOARD = path.join(ROOT, "examples", "app-docs", "taskboard", "app-docs");
const PROFILES = path.join(ROOT, "examples", "app-docs", "profiles");
const TPL_DOCX = path.join(PROFILES, "gaon", "templates", "gaon-template.dotx");
const TPL_HWPX = path.join(PROFILES, "gaon", "templates", "gaon-template.hwpx");
const hasBrowser = !!findBrowser();
const apps = process.platform === "win32" && !process.env.CI ? officeApps() : { word: false, hwp: false };

// 짝이 맞는 XML 인지(태그 스택) — 꾸러미 안 XML 이 망가지지 않았는지 보는 최소 검사
function wellFormed(xml) {
  const stack = [];
  const body = String(xml).replace(/^<\?xml[^>]*\?>/, "").replace(/<!--[\s\S]*?-->/g, "");
  for (const m of body.matchAll(/<(\/?)([A-Za-z_][\w:.-]*)((?:"[^"]*"|'[^']*'|[^'">])*?)(\/?)>/g)) {
    if (m[1]) { const top = stack.pop(); if (top !== m[2]) return `닫는 태그 ${m[2]} ≠ ${top}`; }
    else if (!m[4]) stack.push(m[2]);
  }
  if (stack.length) return `안 닫힌 태그: ${stack.slice(-3).join(", ")}`;
  if (/&(?!(amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);)/i.test(body.replace(/<[^>]*>/g, ""))) return "이스케이프 안 된 &";
  return null;
}
const allXml = (files) => { for (const [k, v] of files) if (/\.(xml|rels|hpf)$/.test(k)) { const e = wellFormed(v.toString("utf8")); if (e) return `${k}: ${e}`; } return null; };

const designPrep = (opts = {}) => {
  const book = loadBook(DESIGN, { profilesDir: PROFILES, ...opts });
  return prepareBook(DESIGN, { book, kind: "handover", lang: "ko", mode: "single", date: "2026-12-12" });
};

test("HTML 나무: 글자 참조 · 빈 요소 · 짝 안 맞는 닫기 · 찾기", () => {
  assert.equal(decodeEntities("a&amp;b &lt;c&gt; &#44032;&#xAC01; &nbsp;&unknown;"), "a&b <c> 가각 \u00a0&unknown;");
  const r = parseHtml('<p class="lead x">가<br>나 <img src="a.png" alt="그림"><b>굵게</i></b></p><hr><div><span class="n-ref" data-n="3">3</span></div>');
  assert.equal(r.children.length, 3);
  assert.equal(textOf(r.children[0]), "가\n나 굵게");
  assert.ok(hasClass(r.children[0], "lead") && hasClass(r.children[0], "x") && !hasClass(r.children[0], "le"));
  assert.equal(findAll(r, (n) => n.tag === "img")[0].attrs.alt, "그림");
  assert.equal(r.children[1].tag, "hr");
  const s = parseHtml("<style>a<b{}</style><p>x</p>");
  assert.equal(textOf(s.children[0]), "a<b{}");
  assert.equal(s.children[1].tag, "p");
});

test("문서 모델: 제목 단계 · 문단 · 목록 · 영역 설명 · 표 · 콜아웃 · 코드 · 문답 · 그림 · 카드", () => {
  const html = `<p class="lead">첫 <a class="term" href="#/g/g-x">용어</a> 문단</p>
<h2 id="p--a">소제목<a class="hash" href="#/p/a">#</a></h2><h3>작은 제목</h3>
<ol class="steps"><li><p><span class="n-ref" data-n="2">2</span> 누름 <code>/</code></p><ul><li>안쪽</li></ul></li><li>둘째</li></ol>
<div class="screen-block"><figure class="screen" id="p-f1"><div class="shot"><img src="data:x"><svg class="anno"></svg></div><figcaption>목록 화면</figcaption></figure>
<div class="screen-notes"><ol class="anno-list" data-fig="p-f1"><li data-n="1"><span class="badge">1</span><div class="li-body"><strong>보드</strong> — 설명</div></li></ol></div></div>
<figure class="diagram" id="p-f2" aria-label="흐름"><svg></svg></figure><div class="legend"><span><i></i>화면</span><span>→ 흐름</span></div>
<div class="table-wrap"><table><thead><tr><th>ID</th><th style="text-align:center">값</th></tr></thead><tbody><tr><td>REQ-F-001</td><td style="text-align:center">A&amp;B</td></tr></tbody></table></div>
<div class="callout warn" role="note"><span class="label">주의</span><p>조심 <a href="https://x.test" target="_blank">링크</a></p></div>
<pre><code class="language-bash">npm test
  두 줄</code></pre>
<details class="qa"><summary>질문?</summary><div class="qa-body"><p>답.</p></div></details>
<div class="cards"><ul><li><a href="#/a">사용자</a><span class="card-desc">할 일 관리</span></li></ul></div>
<p><img class="pic" src="data:image/png;base64,AA" alt="사진" width="300" height="200"></p>`;
  const b = pageBlocks(html, 2);
  const t = b.map((x) => x.t);
  assert.deepEqual(t, ["para", "heading", "heading", "list", "figure", "list", "figure", "para", "table", "callout", "code", "details", "list", "image"]);
  assert.equal(b[0].style, "lead");
  assert.equal(runsText(b[0].runs), "첫 용어 문단");
  assert.deepEqual([b[1].level, b[1].text, b[1].anchor, b[2].level], [3, "소제목", "p--a", 4]);
  const steps = b[3];
  assert.equal(steps.ordered, true);
  assert.deepEqual(steps.items[0].blocks[0].runs.map((r) => r.nref || r.text), [2, " 누름 ", "/"]);
  assert.equal(steps.items[0].blocks[0].runs[2].code, true);
  assert.equal(steps.items[0].blocks[1].t, "list");
  assert.deepEqual([b[4].id, b[4].kind, b[4].caption], ["p-f1", "screen", "목록 화면"]);
  assert.equal(b[5].anno, true);
  assert.equal(b[5].items[0].n, 1);
  assert.equal(runsText(b[5].items[0].blocks[0].runs), "보드 — 설명");
  assert.deepEqual([b[6].kind, b[6].caption], ["diagram", "흐름"]);
  assert.equal(runsText(b[7].runs), "화면  ·  → 흐름");
  assert.equal(b[8].head.length, 2);
  assert.equal(b[8].head[1].align, "center");
  assert.equal(runsText(b[8].rows[0][1].runs), "A&B");
  assert.deepEqual([b[9].kind, b[9].label], ["warn", "주의"]);
  assert.equal(b[9].blocks[0].runs.find((r) => r.link).link, "https://x.test");
  assert.deepEqual([b[10].lang, b[10].text], ["bash", "npm test\n  두 줄"]);
  assert.equal(b[11].summary, "질문?");
  assert.equal(runsText(b[12].items[0].blocks[0].runs), "사용자 — 할 일 관리");
  assert.deepEqual([b[13].alt, b[13].w, b[13].h], ["사진", 300, 200]);
  assert.match(modelText(b), /① 보드 — 설명/);
});

test("글자 조각 정리 · 번호 원 · 머리말 칸 · 열 너비 · 단위 · 색", () => {
  assert.deepEqual(tidyRuns([{ text: "  a " }, { text: "b" }, { br: true }, { text: " c", b: true }, { text: "d", b: true }, { text: "  " }]), [{ text: "a b" }, { br: true }, { text: "cd", b: true }]);
  assert.deepEqual([1, 20, 21, 35, 36, 50, 51].map(circled), ["①", "⑳", "㉑", "㉟", "㊱", "㊿", "(51)"]);
  const sp = slotParts("@customer {project} - {page} / {pages}", { project: "사업" });
  assert.deepEqual(sp.parts, [{ logo: "customer" }, { text: "사업 - " }, { field: "page" }, { text: " / " }, { field: "pages" }]);
  assert.equal(slotParts("{security}", { security: "대외비" }).security, true);
  assert.deepEqual(slotParts("{nope} x", {}).missing, ["nope"]);
  const w = colWidths([{ runs: [{ text: "ID" }] }, { runs: [{ text: "요구사항" }] }], [[{ runs: [{ text: "REQ-F-001" }] }, { runs: [{ text: "아주 긴 요구사항 설명 문장이 여기에 들어감" }] }]], 1000);
  assert.equal(Math.round(w.reduce((a, b) => a + b, 0)), 1000);
  assert.ok(w[1] > w[0] && w[0] >= 70);
  assert.deepEqual([toMm("22mm"), toMm("2cm"), toMm(15), toMm("1in"), toMm("x", 9)], [22, 20, 15, 25.4, 9]);
  const g = pageGeometry({ page: { size: "A4", margin: ["22mm", "20mm", "18mm", "20mm"] } });
  assert.deepEqual([g.w, g.h, g.cw, g.top], [210, 297, 170, 22]);
  assert.equal(pageGeometry({ page: { size: "A4 landscape", margin: ["20mm", "20mm", "20mm", "20mm"] } }).w, 297);
  assert.equal(tint("#000000", 0.5), "#808080");
  const P = paletteOf({ color: { brand: "#163d7a", "table-head": "#112233" } }, { security: { color: "#ff0000" }, cover: {} });
  assert.deepEqual([P.brand, P.th, P.onTh, P.sec, P.note, P.tip], ["#163D7A", "#112233", "#FFFFFF", "#FF0000", "#163D7A", "#2F8A5B"]);   // 참고 색은 없으면 브랜드색
});

test("양식 빈칸: 조각으로 쪼개진 {{빈칸}} · 한글 이름 · 모르는 이름 · 이스케이프", () => {
  const xml = '<w:p><w:r><w:t>문서: {{</w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>문서명</w:t></w:r><w:r><w:t>}} / {{docNo}} {{모름}}</w:t></w:r></w:p><w:p><w:r><w:t xml:space="preserve">{{사업명}}</w:t></w:r></w:p>';
  const r = fillPlaceholders(xml, "w:t", { 문서명: "요구 & 정의", docNo: "N-01", 사업명: " 사업 " });
  assert.equal(r.xml, '<w:p><w:r><w:t>문서: 요구 &amp; 정의</w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t></w:t></w:r><w:r><w:t> / N-01 {{모름}}</w:t></w:r></w:p><w:p><w:r><w:t xml:space="preserve"> 사업 </w:t></w:r></w:p>'.replace("<w:t> / N-01", '<w:t xml:space="preserve"> / N-01'));
  assert.deepEqual(r.unknown, ["모름"]);
  assert.deepEqual(r.used.sort(), ["docNo", "문서명", "사업명"]);
  const h = fillPlaceholders('<hp:run><hp:t>{{문서번호}}</hp:t></hp:run>', "hp:t", { 문서번호: "A<1>" });
  assert.equal(h.xml, "<hp:run><hp:t>A&lt;1&gt;</hp:t></hp:run>");
  const vals = placeholderValues({ vars: { doc: "D", docNo: "N", customerFull: "가온시청" }, people: { author: { name: "김" } }, docEn: "E" });
  assert.deepEqual([vals.문서명, vals.문서번호, vals.발주기관, vals.작성자, vals.영문명], ["D", "N", "가온시청", "김", "E"]);
});

test("HWPX 목차 쪽 찾기 · 맨 바깥 문단 · 양식 스타일 합치기 · 이름공간", () => {
  const toc = [{ no: "1.", title: "요구사항 정의", target: "a" }, { no: "1.1", title: "액터", target: "b" }, { no: "1.2", title: "없는 것", target: "c" }];
  const texts = ["표지 요구사항 정의서", "문서 정보", "목차\n1. 요구사항 정의 ..... 00\n1.1 액터 00", "1. 요구사항 정의\n1.1 액터", "본문"];
  const r = tocPagesFromTexts(texts, toc, { startText: "문서 정보" });
  assert.deepEqual([...r.map], [["a", 3], ["b", 3]]);
  assert.deepEqual([r.missing, r.cover, r.tocEnd], [["c"], 1, 3]);
  assert.equal(tocPagesFromTexts(texts, toc, { cover: 0 }).map.get("a"), 4);
  const tp = topParagraphs('<hp:p a="1"><hp:run><hp:tbl><hp:tc><hp:p b="2">안</hp:p></hp:tc></hp:tbl></hp:run></hp:p><hp:p c="3"/><hp:p d="4">끝</hp:p>');
  assert.deepEqual(tp.map((p) => p.xml.slice(0, 11)), ['<hp:p a="1"', '<hp:p c="3"', '<hp:p d="4"']);
  const tpl = '<w:styles><w:style w:type="paragraph" w:styleId="1"><w:name w:val="heading 1"/><w:pPr><w:numPr><w:numId w:val="3"/></w:numPr></w:pPr></w:style><w:style w:type="paragraph" w:styleId="AdLead"><w:name w:val="Other"/></w:style></w:styles>';
  const mg = mergeStyles(tpl, [{ id: "Heading1", name: "heading 1", type: "paragraph" }, { id: "AdLead", name: "AppDocs Lead", type: "paragraph", basedOn: "Heading1" }]);
  assert.equal(mg.ids.Heading1, "1");
  assert.equal(mg.ids.AdLead, "AdLeadAd2");
  assert.deepEqual(mg.numbered, ["heading 1"]);
  assert.match(mg.xml, /w:styleId="AdLeadAd2"[^]*<w:basedOn w:val="1"\/>/);
  assert.equal(withNamespaces('<w:document xmlns:w="W" xmlns:w14="X">', 'xmlns:w="W" xmlns:r="R"'), '<w:document xmlns:w="W" xmlns:w14="X" xmlns:r="R">');
});

test("DOCX 작성: 꾸러미 · 스타일 · 표지 · 결재 · 목차 필드 · 머리말 로고 · 초안 워터마크", () => {
  const prep = designPrep();
  const dv = prep.book.delivery.deliverables[0];
  const model = docModel(prep, { deliverable: dv });
  const png = Buffer.from("89504e470d0a1a0a0000000d49484452000000040000000208060000007f", "hex");
  const r = writeDocx(model, { theme: prep.book.theme, logos: { customer: { png, w: 40, h: 20 }, vendor: { png, w: 40, h: 20 } }, updateFields: true });
  const f = unzip(r.buf);
  for (const n of ["[Content_Types].xml", "_rels/.rels", "word/document.xml", "word/_rels/document.xml.rels", "word/styles.xml", "word/settings.xml", "docProps/core.xml"]) assert.ok(f.has(n), n);
  assert.equal(allXml(f), null);
  const doc = f.get("word/document.xml").toString();
  assert.match(doc, /요구사항 정의서/);
  assert.match(doc, /GAON-RSV-AN-RQ-01/);
  assert.match(doc, /TOC \\o "1-2" \\h \\z \\u/);
  assert.match(doc, /PAGEREF _Ad1 \\h/);
  assert.match(doc, /<w:bookmarkStart w:id="1" w:name="_Ad1"\/>/);
  assert.match(doc, /<w:pgNumType w:start="1"\/>/);
  assert.equal((doc.match(/<w:sectPr>/g) || []).length, 2);                     // 표지 구역 + 본문 구역
  assert.match(doc, /박승인/);
  assert.match(f.get("word/settings.xml").toString(), /<w:updateFields w:val="true"\/>/);
  const hdrs = [...f.keys()].filter((k) => /^word\/ad-header\d+\.xml$/.test(k)).map((k) => f.get(k).toString());
  assert.ok(hdrs.some((h) => /PowerPlusWaterMarkObject/.test(h) && /string="초안"/.test(h)), "초안 워터마크");
  assert.ok(hdrs.some((h) => /대외비/.test(h) && /<w:drawing>/.test(h)), "머리말: 보안 표시 · 로고");
  assert.ok([...f.keys()].some((k) => /^word\/_rels\/ad-header\d+\.xml\.rels$/.test(k)));
  assert.match(f.get("word/styles.xml").toString(), /w:styleId="Heading1"[^]*<w:outlineLvl w:val="0"\/>/);
  assert.match(f.get("[Content_Types].xml").toString(), /document\.main\+xml/);
});

test("DOCX 고객 양식: {{본문}} 자리 · 양식 표지 빈칸 · 양식 스타일 재사용 · 머리말 빈칸", () => {
  const prep = designPrep();
  const model = docModel(prep, { deliverable: prep.book.delivery.deliverables[0] });
  const T = readTemplate(fs.readFileSync(TPL_DOCX));
  assert.equal(T.marker, true);
  assert.ok(T.sectHasHeader);
  const r = writeDocx(model, { theme: prep.book.theme, template: fs.readFileSync(TPL_DOCX) });
  const f = unzip(r.buf);
  assert.equal(allXml(f), null);
  const doc = f.get("word/document.xml").toString();
  assert.doesNotMatch(doc, /\{\{/);
  assert.match(doc, /가온시 통합 예약 시스템 구축 사업/);                       // 양식 표지 {{사업명}}
  const text = [...doc.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)].map((m) => m[1]).join("");
  assert.match(text, /문서번호 GAON-RSV-AN-RQ-01/);                              // 조각으로 나뉜 글자를 이어서
  assert.match(doc, /xmlns:w14=/);                                                // 양식 뿌리 태그의 확장 이름공간 유지
  for (const k of [...f.keys()].filter((k) => /^word\/(header|footer)\d+\.xml$/.test(k))) assert.doesNotMatch(f.get(k).toString(), /\{\{/, k);
  const hd = [...f.keys()].filter((k) => /^word\/header\d+\.xml$/.test(k)).map((k) => f.get(k).toString());
  assert.ok(hd.length && hd.every((h) => /PowerPlusWaterMarkObject/.test(h) && /xmlns:v=/.test(h)), "초안: 양식 머리말에도 워터마크");
  assert.ok(r.report.styles.reused.includes("heading 1"));
  assert.match(f.get("[Content_Types].xml").toString(), /document\.main\+xml/);
  assert.doesNotMatch(f.get("[Content_Types].xml").toString(), /template\.main/);
  assert.deepEqual(r.warnings, []);
});

test("HWPX 작성: 꾸러미 · ID 표 개수 · 스타일(개요 · 차례) · 목차 쪽 칸 · 새 번호", () => {
  const prep = designPrep();
  const model = docModel(prep, { deliverable: prep.book.delivery.deliverables[0] });
  const r1 = writeHwpx(model, { theme: prep.book.theme, tocPages: true });
  const f = unzip(r1.buf);
  assert.equal([...f.keys()][0], "mimetype");
  assert.equal(f.get("mimetype").toString(), "application/hwp+zip");
  assert.equal(allXml(f), null);
  const head = f.get("Contents/header.xml").toString();
  for (const [list, item] of [["borderFills", "borderFill"], ["charProperties", "charPr"], ["paraProperties", "paraPr"], ["styles", "style"], ["tabProperties", "tabPr"]]) {
    const cnt = +head.match(new RegExp(`<hh:${list} itemCnt="(\\d+)"`))[1];
    assert.equal((head.match(new RegExp(`<hh:${item} id=`, "g")) || []).length, cnt, list);
  }
  for (const s of ["바탕글", "본문", "개요 1", "개요 2", "캡션", "차례 1"]) assert.match(head, new RegExp(`name="${s}"`));
  const sec = f.get("Contents/section0.xml").toString();
  assert.match(sec, /<hp:newNum num="1" numType="PAGE"\/>/);
  assert.match(sec, /<hp:t>00<\/hp:t>/);                                          // 1차: 쪽 칸 자리
  assert.equal(r1.startText, "문서 정보");
  const r2 = writeHwpx(model, { theme: prep.book.theme, tocPages: true, pageNums: new Map(model.toc.map((t, i) => [t.target, i + 4])), totalPages: 9 });
  assert.doesNotMatch(unzip(r2.buf).get("Contents/section0.xml").toString(), /<hp:t>00<\/hp:t>/);
});

test("HWPX 고객 양식: 양식 정의 뒤에 덧붙임 · 빈칸 채움 · {{본문}} 자리", () => {
  const prep = designPrep();
  const model = docModel(prep, { deliverable: prep.book.delivery.deliverables[0] });
  const T = readHwpxTemplate(fs.readFileSync(TPL_HWPX));
  assert.equal(T.marker, true);
  const r = writeHwpx(model, { theme: prep.book.theme, template: fs.readFileSync(TPL_HWPX), tocPages: false });
  const f = unzip(r.buf);
  assert.equal(allXml(f), null);
  const head = f.get("Contents/header.xml").toString();
  for (const [list, item] of [["borderFills", "borderFill"], ["charProperties", "charPr"], ["paraProperties", "paraPr"], ["styles", "style"]]) {
    const cnt = +head.match(new RegExp(`<hh:${list} itemCnt="(\\d+)"`))[1];
    const ids = [...head.matchAll(new RegExp(`<hh:${item} id="(\\d+)"`, "g"))].map((m) => +m[1]);
    assert.equal(ids.length, cnt, list);
    assert.equal(new Set(ids).size, ids.length, `${list} 번호 겹침`);
  }
  const sec = f.get("Contents/section0.xml").toString();
  assert.doesNotMatch(sec, /\{\{/);
  assert.match(sec, /가온시 통합 예약 시스템 구축 사업/);
  assert.ok(r.report.styles.reused.includes("개요 1"));
  const hpf = f.get("Contents/content.hpf").toString();
  for (const k of [...f.keys()].filter((k) => k.startsWith("BinData/"))) assert.ok(hpf.includes(`href="${k}"`), k);
});

test("내보내기 CLI: DOCX · HWPX (그림 · 콜아웃이 든 설명서, 기본 모양) + 설치된 Word · 한글로 열기", { skip: !hasBrowser && "Chrome · Edge 없음", timeout: 400000 }, async () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "app-docs-docx-"));
  const lines = [];
  // 고객 양식 없는 프로필(dodam)로: 기본 표지 · 머리말 경로
  const code = await exportCli([TASKBOARD, "--kind", "manual", "--lang", "ko", "--profiles", PROFILES, "--profile", "dodam", "--format", "docx,hwpx", "--no-office", "--out", out, "--date", "2026-12-12", "--json"], (s) => lines.push(s), (s) => lines.push(s));
  assert.equal(code, 0, lines.join("\n"));
  const res = JSON.parse(lines.join("\n"));
  const docx = res.find((x) => x.format === "docx"), hwpx = res.find((x) => x.format === "hwpx");
  assert.ok(docx.report.figures >= 3, "화면 · 도식 그림");
  assert.deepEqual(docx.report.missingFigures, []);
  assert.ok(hwpx.report.figures >= 3);
  const f = unzip(fs.readFileSync(docx.file));
  assert.ok([...f.keys()].filter((k) => k.startsWith("word/media/")).length >= 4);
  assert.equal(allXml(f), null);
  assert.equal(allXml(unzip(fs.readFileSync(hwpx.file))), null);
  if (apps.word) {
    const w = wordFinish(docx.file); assert.ok(w.ok && w.pages >= 8, JSON.stringify(w));
    scrubDocx(docx.file, "도담소프트");
    assert.match(unzip(fs.readFileSync(docx.file)).get("docProps/core.xml").toString(), /<cp:lastModifiedBy>도담소프트<\/cp:lastModifiedBy>/);   // PC 사용자 이름이 남지 않음
  }
  if (apps.hwp) { const h = hwpPages(hwpx.file); assert.ok(h.ok && h.pages >= 8, JSON.stringify(h).slice(0, 200)); }
  fs.rmSync(out, { recursive: true, force: true });
});

test("한글 자동화를 못 쓸 때: 상태 · 안내 · 보안 모듈 도우미(순수 부분 · --yes 없이는 아무것도 안 함)", async () => {
  const { hwpState, hwpNote } = await import("../../skills/app-docs/scripts/lib/office.mjs");
  const hm = await import("../../skills/app-docs/scripts/hwp-module.mjs");
  assert.deepEqual([hwpState({ hwp: true }), hwpState({ hwp: true }, false), hwpState({ hwpInstalled: true }), hwpState({}), hwpState(null)], ["ok", "off", "module", "none", "none"]);
  assert.match(hwpNote("module", "X를"), /보안 모듈이 등록되지 않아[^]*X를 건너뜀[^]*hwp-module\.mjs install --yes/);
  assert.match(hwpNote("none", "X를"), /한글\(한컴오피스\) 없음/);
  assert.equal(hwpNote("ok", "X"), "");
  // reg query 출력(콘솔 코드 페이지라 「(기본값)」이 깨져도 괄호로 알아봄)
  const out = "\r\nHKEY_CURRENT_USER\\Software\\HNC\\HwpAutomation\\Modules\r\n    (\u00b1\u00e2\u00ba\u00bb\u00b0\u00aa)    REG_SZ    {2291CF00}\r\n    FilePathCheckerModuleExample    REG_SZ    C:\\x\\a b.dll\r\n";
  assert.equal(hm.parseRegValue(out, null), "{2291CF00}");
  assert.equal(hm.parseRegValue(out, "filepathcheckermoduleexample"), "C:\\x\\a b.dll");
  assert.equal(hm.parseRegValue(out, "없음"), null);
  assert.equal(hm.exeFromCommand("C:\\Program Files (x86)\\Hnc\\Bin\\Hwp.exe -Automation"), "C:\\Program Files (x86)\\Hnc\\Bin\\Hwp.exe");
  assert.equal(hm.exeFromCommand('"C:\\A B\\Hwp.exe" /x'), "C:\\A B\\Hwp.exe");
  const pe = (machine) => { const b = Buffer.alloc(0x100); b.writeUInt16LE(0x5a4d, 0); b.writeUInt32LE(0x80, 0x3c); b.writeUInt32LE(0x4550, 0x80); b.writeUInt16LE(machine, 0x84); return b; };
  assert.deepEqual([hm.peMachine(pe(0x14c)), hm.peMachine(pe(0x8664)), hm.peMachine(Buffer.from("not pe"))], ["x86", "x64", null]);
  const files = new Map([["src/FilePathCheckerModuleExample/FilePathCheckerModuleExample.dll", Buffer.from("deep")], ["FilePathCheckerModuleExample.dll", Buffer.from("top")], ["레지스트리.JPG", Buffer.from("j")]]);
  assert.equal(hm.pickModuleDll(files).toString(), "top");
  assert.equal(hm.pickModuleDll(new Map([["a.txt", Buffer.from("")]])), null);
  assert.match(hm.MODULE.sha256, /^[0-9A-F]{64}$/);
  assert.match(hm.MODULE.url, /^https:\/\/github\.com\/hancom-io\//);
  // --yes 없이: 할 일만 알리고 끝(설정을 바꾸지 않음)
  const lines = [];
  assert.equal(await hm.main(["install"], (s) => lines.push(s)), 2);
  assert.match(lines.join("\n"), /SHA-256[^]*--yes/);
  assert.equal(await hm.main(["remove"], () => {}), 2);
  assert.equal(await hm.main(["엉뚱"], () => {}), 2);
});

test("내보내기 CLI: 한글 자동화 없이 .hwp 요청 → .hwpx 로 대신 내고 성공(창 없음)", { skip: !hasBrowser && "Chrome · Edge 없음", timeout: 200000 }, async () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "app-docs-hwp-"));
  const lines = [];
  const code = await exportCli([DESIGN, "--format", "hwp", "--doc", "RQ", "--no-office", "--out", out, "--date", "2026-12-12", "--json"], (s) => lines.push(s), (s) => lines.push(s));
  assert.equal(code, 0, lines.join("\n"));
  const [r] = JSON.parse(lines.join("\n"));
  assert.equal(r.fallback, "hwpx");
  assert.equal(r.hwp, "off");
  assert.match(r.file, /\.hwpx$/);
  assert.ok(r.warnings.some((w) => /\.hwp 대신 \.hwpx/.test(w)));
  assert.deepEqual(fs.readdirSync(out), ["GAON-RSV-AN-RQ-01_요구사항 정의서.hwpx"]);
  assert.doesNotMatch(unzip(fs.readFileSync(r.file)).get("Contents/section0.xml").toString(), /<hp:t>00<\/hp:t>/);   // 쪽 번호 칸은 비움(00 자리 없음)
  fs.rmSync(out, { recursive: true, force: true });
});
