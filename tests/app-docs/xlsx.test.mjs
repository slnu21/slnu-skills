// XLSX: zip 왕복 · 셀 주소 · 시트 이름 · 글자 폭 · 머리말 코드 · 병합 채우기 · 꾸러미 구조, 책 → 통합 문서(표 추출 · 합치기),
// 그리고 내보내기 CLI 와(Excel 이 있으면) 실제 Excel 로 열기
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { zip, unzip } from "../../skills/app-docs/scripts/lib/zip.mjs";
import { colName, ref, sheetNames, textWidth, xlsxHeaderText, fillMerged, writeXlsx } from "../../skills/app-docs/scripts/lib/xlsx.mjs";
import { htmlText, extractTables, groupTables, excelFont, excelSlot, bookWorkbook } from "../../skills/app-docs/scripts/lib/xlsx-book.mjs";
import { prepareBook } from "../../skills/app-docs/scripts/lib/build-book.mjs";
import { loadBook } from "../../skills/app-docs/scripts/lib/config.mjs";
import { findBrowser } from "../../skills/app-docs/scripts/lib/cdp.mjs";
import { main as exportCli } from "../../skills/app-docs/scripts/export.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const DESIGN = path.join(ROOT, "examples", "app-docs", "gaon-reservation", "design");
const PROFILES = path.join(ROOT, "examples", "app-docs", "profiles");
const hasBrowser = !!findBrowser();
const hasExcel = process.platform === "win32" && (() => { try { execFileSync("reg", ["query", "HKCR\\Excel.Application"], { stdio: "ignore" }); return true; } catch { return false; } })();

test("zip: 쓰고 다시 읽으면 같음 · 무압축 항목 · 같은 입력 = 같은 파일", () => {
  const entries = [{ name: "mimetype", data: "application/x", store: true }, { name: "a/한글.xml", data: "<a>" + "가".repeat(500) + "</a>" }, { name: "b.bin", data: Buffer.from([0, 1, 2, 255]) }];
  const buf = zip(entries);
  const back = unzip(buf);
  assert.equal(back.get("mimetype").toString(), "application/x");
  assert.equal(back.get("a/한글.xml").toString(), "<a>" + "가".repeat(500) + "</a>");
  assert.deepEqual([...back.get("b.bin")], [0, 1, 2, 255]);
  assert.equal(buf.toString("latin1", 30, 38), "mimetype");          // 첫 항목 이름이 바로 뒤에(압축 없음)
  assert.ok(zip(entries).equals(buf));
});

test("셀 주소 · 시트 이름 · 글자 폭 · 머리말 코드 · 병합 채우기", () => {
  assert.deepEqual([0, 25, 26, 27, 701, 702].map(colName), ["A", "Z", "AA", "AB", "ZZ", "AAA"]);
  assert.equal(ref(2, 9), "C10");
  assert.deepEqual(sheetNames(["1.2 기능: 요구사항/목록", "표지", "표지", "x".repeat(40), "'인용'"]), ["1.2 기능  요구사항 목록".replace(/\s+/g, " "), "표지", "표지 (2)", "x".repeat(31), "인용"]);
  assert.equal(textWidth("ab가나"), 6);
  assert.equal(xlsxHeaderText("A&B - {page} / {pages}"), "A&&B - &P / &N");
  assert.equal(xlsxHeaderText("대외비", { bold: true, color: "#c00000" }), '&"-,Bold"&KC00000대외비');
  const rows = fillMerged([{ cells: [null, { v: "t", s: "x", span: [3, 2] }] }]);
  assert.deepEqual(rows[0].cells.slice(1).map((c) => c && c.s), ["x", "x", "x"]);
  assert.deepEqual(rows[1].cells.slice(1).map((c) => c && c.s), ["x", "x", "x"]);
});

test("꾸러미 구조: 시트 · 공유 문자열 · 스타일 · 병합 · 고정 · 거르기 · 반복 행 · 그림 · 머리말", () => {
  const png = Buffer.from("89504e470d0a1a0a0000000d4948445200000001000000010806000000", "hex");
  const buf = writeXlsx({ title: "T", font: "맑은 고딕", styles: { th: { bold: true, fill: "#163d7a", color: "#ffffff", border: true } },
    sheets: [{ name: "표지", rows: [{ cells: [{ v: "제목 & <표>", s: "th", span: [2, 1] }] }], images: [{ png, w: 10, h: 10, col: 1, row: 1 }] },
      { name: "목록", cols: [10, 20], rows: [{ cells: [{ v: "ID", s: "th" }, { v: "값", s: "th" }] }, { cells: [{ v: "REQ-1" }, { v: "12" }] }, { cells: [{ v: "007" }, { v: 3 }] }], freeze: 1, filter: "A1:B3", printTitles: [1, 1], page: { landscape: true, fitWidth: true, header: { c: "&P" }, footer: { r: "x&&y" } } }] });
  const f = unzip(buf);
  for (const n of ["[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/styles.xml", "xl/sharedStrings.xml", "xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml", "xl/drawings/drawing1.xml", "xl/media/image1.png", "xl/worksheets/_rels/sheet1.xml.rels"]) assert.ok(f.has(n), n);
  const wb = f.get("xl/workbook.xml").toString();
  assert.match(wb, /<sheet name="표지" sheetId="1" r:id="rId1"\/>/);
  assert.match(wb, /<definedName name="_xlnm.Print_Titles" localSheetId="1">&apos;목록&apos;!\$1:\$1<\/definedName>|<definedName name="_xlnm.Print_Titles" localSheetId="1">'목록'!\$1:\$1<\/definedName>/);
  assert.match(f.get("xl/sharedStrings.xml").toString(), /<t xml:space="preserve">제목 &amp; &lt;표&gt;<\/t>/);
  const s1 = f.get("xl/worksheets/sheet1.xml").toString();
  assert.match(s1, /<mergeCell ref="A1:B1"\/>/);
  assert.match(s1, /<c r="B1" s="1"\/>/);                                      // 병합 범위도 같은 스타일
  const s2 = f.get("xl/worksheets/sheet2.xml").toString();
  assert.match(s2, /state="frozen"/);
  assert.match(s2, /<autoFilter ref="A1:B3"\/>/);
  assert.match(s2, /<c r="B2" s="0"><v>12<\/v><\/c>/);                        // 정수는 숫자
  assert.match(s2, /<c r="A3" s="0" t="s">/);                                 // 007 은 글자
  assert.match(s2, /orientation="landscape" fitToWidth="1" fitToHeight="0"/);
  assert.match(s2, /<oddHeader>&amp;C&amp;P<\/oddHeader><oddFooter>&amp;Rx&amp;&amp;y<\/oddFooter>/);
  assert.match(f.get("xl/styles.xml").toString(), /<fgColor rgb="FF163D7A"\/>/);
});

test("표 추출 · 같은 머리 행 합치기 · 글꼴 · 머리말 칸", () => {
  assert.equal(htmlText('<code>a&amp;b</code> &lt;x&gt;<br>둘 &#39;셋&#39; <a class="hash" href="#">#</a>'), "a&b <x>\n둘 '셋'");
  const html = `<h2 id="x">묶음 A<a class="hash" href="#/p/a">#</a></h2><div class="table-wrap"><table><thead><tr><th>ID</th><th>요구사항</th></tr></thead><tbody><tr><td><code>R-1</code></td><td>하나</td></tr></tbody></table></div>
    <h2>범례</h2><table><thead><tr><th>표시</th><th>뜻</th></tr></thead><tbody><tr><td>M</td><td>꼭</td></tr></tbody></table>
    <h3>묶음 B</h3><table><thead><tr><th>ID</th><th>요구사항</th></tr></thead><tbody><tr><td>R-2</td><td>둘</td></tr><tr><td>R-3</td><td>셋</td></tr></tbody></table>`;
  const t = extractTables(html);
  assert.deepEqual(t.map((x) => x.heading), ["묶음 A", "범례", "묶음 B"]);
  assert.deepEqual(t[0].rows, [["R-1", "하나"]]);
  const g = groupTables(t);
  assert.equal(g.length, 2);
  assert.deepEqual(g[0].headers, ["구분", "ID", "요구사항"]);
  assert.deepEqual(g[0].rows, [["묶음 A", "R-1", "하나"], ["묶음 B", "R-2", "둘"], ["묶음 B", "R-3", "셋"]]);
  assert.equal(g[1].merged, false);
  assert.equal(excelFont({ font: { body: { family: "Pretendard Variable", source: "pretendard" } } }, "ko"), "맑은 고딕");
  assert.equal(excelFont({ font: { body: { family: "'Noto Sans KR', sans-serif", source: "system" } } }, "ko"), "Noto Sans KR");
  assert.equal(excelSlot("@customer {project}", { project: "사업 A&B" }, "#c00000"), "사업 A&&B");
  assert.equal(excelSlot("{security}", { security: "대외비" }, "#c00000"), '&"-,Bold"&KC00000대외비');
  assert.equal(excelSlot("- {page} -", {}, null), "- &P -");
  assert.equal(excelSlot("{nope}", {}, null), "");
});

test("책 → 통합 문서: 표지 · 개정 이력 · 페이지 시트 · 구분 합치기 · 표 없는 페이지 건너뜀", () => {
  const book = loadBook(DESIGN, { profilesDir: PROFILES });
  const prep = prepareBook(DESIGN, { book, kind: "handover", lang: "ko", date: "2026-12-12", mode: "single" });
  const rq = book.delivery.deliverables[0];
  const { wb, report } = bookWorkbook(prep, { deliverable: rq, logos: { customer: { png: Buffer.alloc(8), w: 300, h: 100 } } });
  assert.deepEqual(wb.sheets.map((s) => s.name), ["표지", "개정 이력", "1.1 액터와 유스케이스", "1.2 기능 요구사항", "1.3 비기능 요구사항", "1.4 제약과 확정 사항"]);
  const cover = wb.sheets[0];
  assert.equal(cover.rows[0].cells[1].v, "대외비");
  assert.equal(cover.images.length, 1);
  assert.ok(cover.rows.some((r) => r && r.cells[2] && r.cells[2].v === "GAON-RSV-AN-RQ-01"));
  const fr = wb.sheets[3];
  const head = fr.rows.find((r) => r && r.cells[0] && r.cells[0].v === "구분");
  assert.ok(head, "요구사항 묶음이 「구분」 열로 합쳐짐");
  assert.equal(fr.freeze, fr.rows.indexOf(head) + 1);
  assert.match(fr.filter, /^A\d+:E\d+$/);
  assert.equal(fr.rows.filter((r) => r && r.cells[1] && /^REQ-F-/.test(r.cells[1].v)).length, 8);
  assert.equal(fr.page.header.c, '&"-,Bold"&KC00000대외비');
  assert.equal(fr.page.footer.c, "- &P -");
  assert.equal(wb.font, "맑은 고딕");
  assert.deepEqual(report.skipped, []);
  // 개정 이력: 날짜는 프로필 형식, 빈 줄 4
  const rv = wb.sheets[1];
  assert.equal(rv.rows[3].cells[1].v, "2026. 11. 20.");
  assert.equal(rv.rows.length, 3 + 3 + 4);
});

test("CLI: --format xlsx · pdf,xlsx 함께 · 모르는 형식 (CDP)", { skip: !hasBrowser && "브라우저 없음" }, async () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "app-docs-xlsx-"));
  const lines = [];
  const code = await exportCli([DESIGN, "--format", "pdf,xlsx", "--doc", "TB", "--out", out, "--date", "2026-12-12"], (s) => lines.push(s), (s) => lines.push("ERR " + s));
  assert.equal(code, 0, lines.join("\n"));
  assert.deepEqual(fs.readdirSync(out).sort(), ["GAON-RSV-AN-TB-01_테이블 정의서.pdf", "GAON-RSV-AN-TB-01_테이블 정의서.xlsx"]);
  const f = unzip(fs.readFileSync(path.join(out, "GAON-RSV-AN-TB-01_테이블 정의서.xlsx")));
  assert.ok(f.has("xl/media/image1.png") && f.has("xl/media/image2.png"), "고객 · 수행사 로고 PNG");
  assert.match(f.get("xl/sharedStrings.xml").toString(), /rsv_m_facility/);
  assert.equal(await exportCli([DESIGN, "--format", "docx"], () => {}, () => {}), 2);
  if (hasExcel) {
    // 실제 Excel 로 열어 봄(경고 창 없이) — 시트 수
    const ps = `$x = New-Object -ComObject Excel.Application; $x.DisplayAlerts = $false; try { $w = $x.Workbooks.Open('${path.join(out, "GAON-RSV-AN-TB-01_테이블 정의서.xlsx").replace(/'/g, "''")}', 0, $true); [Console]::Out.Write($w.Worksheets.Count); $w.Close($false) } finally { $x.Quit() }`;
    const n = execFileSync("powershell", ["-NoProfile", "-Command", ps], { encoding: "utf8", timeout: 90000 }).trim();
    assert.equal(n, "6", "Excel 이 연 시트 수");
  }
});
