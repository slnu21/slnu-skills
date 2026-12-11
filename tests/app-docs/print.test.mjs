// 인쇄판(PDF): 날짜 · 토큰 · 머리말 칸 · PDF 위치 읽기 · 링크 · 설정 해석 · 문서 조립 · 산출물 선택, 그리고 실제 PDF 내보내기(CDP)
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { formatDate, isoOf, fillTokens, slotContent, pdfDestPages, decodePdfName, rewriteLinks, normFront, resolvePrint, printDocument } from "../../skills/app-docs/scripts/lib/print.mjs";
import { prepareBook } from "../../skills/app-docs/scripts/lib/build-book.mjs";
import { loadBook } from "../../skills/app-docs/scripts/lib/config.mjs";
import { deliverablesFor, safeFileName, exportPdf, main as exportCli } from "../../skills/app-docs/scripts/export.mjs";
import { findBrowser, launch } from "../../skills/app-docs/scripts/lib/cdp.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const DESIGN = path.join(ROOT, "examples", "app-docs", "gaon-reservation", "design");
const PROFILES = path.join(ROOT, "examples", "app-docs", "profiles");
const hasBrowser = !!findBrowser();

test("날짜 형식 · YAML 날짜 · 토큰 채우기(자리 맞춤 · 빠진 값)", () => {
  assert.equal(formatDate("2026-12-01", "YYYY. MM. DD."), "2026. 12. 01.");
  assert.equal(formatDate("2026-12-01", "YYYY. MM."), "2026. 12.");
  assert.equal(formatDate("2026-12-01"), "2026-12-01");
  assert.equal(formatDate("미정", "YYYY"), "미정");
  assert.equal(isoOf(new Date("2026-11-20T00:00:00Z")), "2026-11-20");
  assert.equal(isoOf(null), "");
  assert.deepEqual(fillTokens("GAON-{project}-{doc}-{seq:02}", { project: "RSV", doc: "RQ", seq: 1 }), { text: "GAON-RSV-RQ-01", missing: [] });
  assert.deepEqual(fillTokens("{a}-{b}", { a: "x" }), { text: "x-", missing: ["b"] });
});

test("머리말 · 꼬리말 칸: 로고 · 쪽 번호 · 전체 쪽 수 · 보안 표시", () => {
  const v = { project: "가온 \"사업\"", security: "대외비" };
  const a = slotContent("@customer {project}", v);
  assert.equal(a.logo, "customer");
  assert.equal(a.content, '"가온 \\"사업\\""');
  assert.equal(slotContent("- {page} -", v).content, '"- " counter(page) " -"');
  assert.equal(slotContent("{page} / {pages}", v).content, 'counter(page) " / " counter(pages)');
  assert.equal(slotContent("{page} / {pages}", v, 12).content, 'counter(page) " / " "12"');   // 2차: 표지 뺀 쪽 수
  assert.ok(slotContent("{security}", v).security);
  assert.equal(slotContent("", v).content, '""');                                               // 빈 칸도 선은 그리게
  assert.deepEqual(slotContent("{nope}", v).missing, ["nope"]);
});

test("PDF 위치 읽기: 중첩 쪽 나무 · 이름의 #XX 풀기 · 이름 나무 대체", () => {
  const pdf = [
    "1 0 obj\n<</Type /Catalog /Pages 2 0 R /Dests 9 0 R>>\nendobj",
    "2 0 obj\n<</Type /Pages /Count 3 /Kids [3 0 R 4 0 R]>>\nendobj",
    "3 0 obj\n<</Type /Page /Parent 2 0 R>>\nendobj",
    "4 0 obj\n<</Type /Pages /Count 2 /Kids [5 0 R 6 0 R]>>\nendobj",
    "5 0 obj\n<</Type /Page>>\nendobj",
    "6 0 obj\n<</Type /Page>>\nendobj",
    "9 0 obj\n<</pg-a [5 0 R /XYZ 0 800 0]\n/part-#EA#B0#80 [6 0 R /XYZ 0 800 0]>>\nendobj"
  ].join("\n");
  const r = pdfDestPages(Buffer.from(pdf, "latin1"));
  assert.equal(r.pages, 3);
  assert.equal(r.dests.get("pg-a"), 2);
  assert.equal(r.dests.get("part-가"), 3);
  assert.equal(decodePdfName("a#20b"), "a b");
  const named = "1 0 obj\n<</Type /Catalog /Pages 2 0 R /Names 7 0 R>>\nendobj\n2 0 obj\n<</Type /Pages /Kids [3 0 R]>>\nendobj\n3 0 obj\n<</Type /Page>>\nendobj\n8 0 obj\n<</Names [(pg-x) [3 0 R /Fit]]>>\nendobj";
  assert.equal(pdfDestPages(named).dests.get("pg-x"), 1);
});

test("링크 바꾸기 · 앞쪽 지면 목록", () => {
  assert.equal(rewriteLinks('<a href="#/tables/rsv-m-facility">x</a> <a href="#/home">y</a> <a href="https://a.b/#/c">z</a>'),
    '<a href="#tables--rsv-m-facility">x</a> <a href="#pg-home">y</a> <a href="https://a.b/#/c">z</a>');
  assert.deepEqual(normFront(null, false).map((f) => f.name), ["doc-info", "toc"]);
  assert.deepEqual(normFront(null, true).map((f) => f.name), ["doc-info", "revisions", "toc"]);
  assert.deepEqual(normFront(["doc-info", { approval: { roles: ["작성", "승인"] } }]), [{ name: "doc-info", cfg: {} }, { name: "approval", cfg: { roles: ["작성", "승인"] } }]);
});

function prep(profile, date = "2026-12-12") {
  const book = loadBook(DESIGN, { profile, profilesDir: PROFILES });
  return prepareBook(DESIGN, { book, kind: "handover", lang: "ko", date, mode: "single" });
}

test("설정 해석: 문서번호 규칙 · 빠진 값 · 표지 틀 기본값 · 머리말 기본값", () => {
  const p = prep(undefined);                                    // book.yml 의 gaon
  const rq = p.book.delivery.deliverables[0];
  const s = resolvePrint(p, { deliverable: rq });
  assert.equal(s.vars.docNo, "GAON-RSV-AN-RQ-01");
  assert.equal(s.vars.doc, "요구사항 정의서");
  assert.equal(s.vars.date, "2026. 12. 12.");
  assert.equal(s.cover.layout, "band");
  assert.equal(s.watermark, "초안");
  assert.equal(s.vars.customer, "가온시청");
  assert.equal(s.vars.vendor, "도담소프트(주)");                // short 이름
  assert.deepEqual(s.parts, ["10-requirements"]);
  // 산출물 없이(책 전체) → 문서 코드가 없어 번호를 만들지 않고 경고
  const whole = resolvePrint(p, {});
  assert.equal(whole.vars.docNo, "");
  assert.ok(whole.warnings.some((w) => /문서번호 규칙/.test(w) && /doc/.test(w)));
  // 우리 회사만 → stripe, 프로필 없음 → minimal · 기본 머리말
  assert.equal(resolvePrint(prep("dodam"), { deliverable: rq }).cover.layout, "stripe");
  const none = resolvePrint(prep("none"), { deliverable: rq });
  assert.equal(none.cover.layout, "minimal");
  assert.deepEqual(none.header, { left: "{project}", center: "{security}", right: "{doc} v{version}" });
  assert.equal(none.vars.docNo, "");
});

test("인쇄판 조립: 표지 · 결재 · 개정 이력 · 목차(1차 자리 · 2차 번호) · 파트 거르기 · 머리말 CSS", () => {
  const p = prep(undefined);
  const rq = p.book.delivery.deliverables[0];
  const first = printDocument(p, { deliverable: rq });
  const h = first.html;
  assert.match(h, /<section class="cover cv-band" style="--accent:#c8a24a">/);
  assert.match(h, /<div class="c-sec"><span>대외비<\/span><\/div>/);
  assert.match(h, /<td class="k">문서번호<\/td><td>GAON-RSV-AN-RQ-01<\/td>/);
  assert.match(h, /<td class="c">이검토<\/td>/);                 // 결재: 검토자
  assert.match(h, /<td class="c">가온시청 정보통신과<\/td>/);     // 결재: 승인자 소속
  assert.match(h, /<td class="c">2026\. 11\. 20\.<\/td>/);       // 개정 이력 날짜(YAML Date → 프로필 형식)
  assert.match(h, /<span class="pn">00<\/span>/);                 // 1차: 쪽 번호 자리
  assert.match(h, /id="pg-req-functional"/);
  assert.doesNotMatch(h, /id="pg-tables"/);                       // 다른 산출물의 파트는 없음
  assert.match(h, /<div class="wm" aria-hidden="true"><span>초안<\/span><\/div>/);
  assert.match(h, /@page cover \{ margin: 0; counter-increment: page 0;/);
  assert.match(h, /@top-center \{ content: "대외비";[^}]*color: #c00000/);
  assert.match(h, /@top-left \{ content: "가온시 통합 예약 시스템 구축 사업";[^}]*background: url\("data:image\/svg\+xml;base64,/);
  assert.match(h, /@bottom-center \{ content: "- " counter\(page\) " -";/);
  assert.ok(!h.includes(PROFILES) && !h.includes(PROFILES.replace(/\\/g, "/")), "보관함 경로가 남으면 안 됨");
  assert.deepEqual(first.logosUsed.map((l) => l.who), ["gaon", "dodam"]);
  assert.deepEqual(first.toc.map((t) => [t.level, t.no]).slice(0, 3), [[1, "1."], [2, "1.1"], [2, "1.2"]]);
  // 2차: 목차 번호 · 전체 쪽 수
  const nums = new Map(first.toc.map((t, i) => [t.target, i + 4]));
  const second = printDocument(p, { deliverable: rq, pageNums: nums, total: 9 });
  assert.doesNotMatch(second.html, /<span class="pn">00<\/span>/);
  assert.match(second.html, /<a href="#part-requirements">1\. 요구사항 정의<\/a><span class="dots"><\/span><span class="pn">4<\/span>/);
});

test("산출물 선택 · 파일 이름", () => {
  const book = loadBook(DESIGN, { profilesDir: PROFILES });
  assert.deepEqual(deliverablesFor(book, "handover", "all").map((d) => d.doc), ["RQ", "FN", "TB"]);
  assert.deepEqual(deliverablesFor(book, "handover", "TB").map((d) => d.doc), ["TB"]);
  assert.deepEqual(deliverablesFor(book, "handover", "ZZ"), []);
  assert.deepEqual(deliverablesFor(book, "manual", "all"), [null]);          // 설명서는 책 전체 하나
  assert.equal(safeFileName('A/B:C*"D"  E'), "A_B_C_D_ E");
});

test("PDF 내보내기: 산출물 하나 · 목차 쪽 번호가 실제 쪽과 같음 (CDP)", { skip: !hasBrowser && "브라우저 없음" }, async () => {
  const p = prep(undefined);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "app-docs-pdf-test-"));
  const conn = await launch();
  try {
    const r = await exportPdf(conn, p, { deliverable: p.book.delivery.deliverables[0], tmpDir: tmp });
    assert.deepEqual(r.warnings, []);
    assert.deepEqual(r.logs, [], "콘솔 오류");
    assert.ok(r.pdf.subarray(0, 5).toString() === "%PDF-");
    const d = pdfDestPages(r.pdf);
    assert.equal(d.pages, r.pages);
    assert.ok(r.pages >= 5, `쪽 수 ${r.pages}`);
    // 목차에 쓴 번호 = 실제 쪽 - 표지 1
    for (const m of r.html.matchAll(/<a href="#([^"]+)">[^<]*<\/a><span class="dots"><\/span><span class="pn">(\d+)<\/span>/g)) assert.equal(d.dests.get(m[1]) - 1, +m[2], m[1]);
    assert.match(r.pdf.toString("latin1"), /\/Outlines \d+ 0 R/);             // 책갈피(문서 개요)
  } finally { await conn.close(); }
});

test("CLI: 산출물마다 파일 하나 · 잘못된 형식", { skip: !hasBrowser && "브라우저 없음" }, async () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "app-docs-export-"));
  const lines = [];
  const code = await exportCli([DESIGN, "--doc", "TB", "--out", out, "--date", "2026-12-12"], (s) => lines.push(s), (s) => lines.push("ERR " + s));
  assert.equal(code, 0, lines.join("\n"));
  assert.deepEqual(fs.readdirSync(out), ["GAON-RSV-AN-TB-01_테이블 정의서.pdf"]);
  assert.equal(await exportCli([DESIGN, "--format", "docx"], () => {}, () => {}), 2);
});
