// 예제 고객 양식(가상 기관 「가온시청」의 산출물 양식) 만들기 — 실제로는 고객이 준 .dotx · .hwpx 를 이 폴더에 둠.
// 표지(고전형 · 명조 글꼴) · 머리말/꼬리말 · {{본문}} 자리를 app-docs 작성기로 만든 뒤, 설치된 Word · 한글로 다시 저장해
// 「진짜 Word · 한글이 쓴 파일」 모양으로 만듦(양식 읽기가 실제 파일을 다루는지 시험하려고).
//   node examples/app-docs/profiles/gaon/templates/make-templates.mjs     (Windows + Word + 한글 필요)
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../../../../..");
const lib = (f) => "file:///" + path.join(ROOT, "skills/app-docs/scripts/lib", f).replace(/\\/g, "/");
const { loadBook } = await import(lib("config.mjs"));
const { prepareBook } = await import(lib("build-book.mjs"));
const { docModel } = await import(lib("docmodel.mjs"));
const { writeDocx } = await import(lib("docx.mjs"));
const { writeHwpx } = await import(lib("hwpx.mjs"));
const { hwpSave } = await import(lib("office.mjs"));
const { launch, findBrowser } = await import(lib("cdp.mjs"));
const { zip, unzip } = await import(lib("zip.mjs"));
const { logoPng } = await import("file:///" + path.join(ROOT, "skills/app-docs/scripts/export.mjs").replace(/\\/g, "/"));

const bookDir = path.join(ROOT, "examples/app-docs/gaon-reservation/design");
const book = loadBook(bookDir, { profile: "none" });
const prep = prepareBook(bookDir, { book, kind: "handover", lang: "ko", mode: "single", date: "2026-12-12" });
const model = docModel(prep, {});
// 양식: 값 자리는 {{빈칸}}, 앞쪽 지면 없음(app-docs 가 채움), 본문 = {{본문}} 한 문단
const set = model.set;
Object.assign(set.vars, { doc: "{{문서명}}", project: "{{사업명}}", docNo: "{{문서번호}}", version: "{{버전}}", customerFull: "{{발주기관}}", vendorFull: "{{수행사}}", customer: "가온시청", vendor: "{{수행사}}", date: "{{작성일}}", security: "{{보안등급}}" });
set.docEn = "{{영문명}}";
set.cover = { layout: "classic", isoDate: "{{작성일}}", dateFmt: "YYYY. MM." };
set.security = { label: "{{보안등급}}", color: "#C00000" };
set.front = [];
set.watermark = null;
set.page = { size: "A4", margin: ["25mm", "22mm", "20mm", "22mm"] };
set.header = { left: "@customer {{사업명}}", center: "", right: "{{문서명}}" };
set.footer = { left: "가온시청", center: "- {page} -", right: "{{문서번호}}" };
model.body = [{ t: "para", runs: [{ text: "{{본문}}" }], style: "body" }];
model.toc = [];
const theme = { color: { brand: "#163d7a", "brand-soft": "#e6edf8", "table-head": "#163d7a", "on-table-head": "#ffffff" } };

const conn = await launch({ browser: findBrowser() });
const customer = await logoPng(conn, path.join(HERE, "..", "ci.svg"));
await conn.close();
const logos = { customer };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gaon-tpl-"));

// DOCX → Word 로 서식 파일(.dotx) 저장
const d = writeDocx(model, { theme, font: "바탕", logos, letter: "G" });
const docxTmp = path.join(tmp, "t.docx");
fs.writeFileSync(docxTmp, d.buf);
const dotx = path.join(HERE, "gaon-template.dotx");
const ps = path.join(tmp, "save.ps1");
fs.writeFileSync(ps, `param([string]$In, [string]$Out)\n$w = New-Object -ComObject Word.Application\n$w.Visible = $false; $w.DisplayAlerts = 0\ntry { $d = $w.Documents.Open($In); $d.SaveAs2($Out, 14); $d.Close($false) } finally { $w.Quit() }\n`);
execFileSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", ps, "-In", docxTmp, "-Out", dotx], { stdio: "inherit" });
console.log("DOCX 양식:", dotx, fs.statSync(dotx).size, "bytes");

// HWPX → 한글로 다시 저장
const h = writeHwpx(model, { theme, font: "함초롬바탕", logos, letter: "G", tocPages: false });
const hwpxTmp = path.join(tmp, "t.hwpx");
fs.writeFileSync(hwpxTmp, h.buf);
const hwpx = path.join(HERE, "gaon-template.hwpx");
console.log("HWPX 양식:", hwpSave(hwpxTmp, hwpx, "HWPX"), hwpx);
// Word · 한글이 적어 넣은 저장한 사람 이름(OS · Office 계정)을 지움 — 공개 예제에 개인 정보가 들어가지 않게
function scrub(file, fix) {
  const files = unzip(fs.readFileSync(file));
  for (const [k, v] of files) { const s = fix(k, v.toString("utf8")); if (s !== null) files.set(k, Buffer.from(s)); }
  const names = [...files.keys()];
  fs.writeFileSync(file, zip(names.map((n) => ({ name: n, data: files.get(n), store: n === "mimetype" }))));
}
scrub(dotx, (k, s) => (k === "docProps/core.xml" ? s.replace(/<cp:lastModifiedBy>[^<]*<\/cp:lastModifiedBy>/, "<cp:lastModifiedBy>app-docs</cp:lastModifiedBy>") : null));
scrub(hwpx, (k, s) => (k === "Contents/content.hpf" ? s.replace(/(<opf:meta name="lastsaveby" content="text")(?:\/>|>[^<]*<\/opf:meta>)/, "$1>app-docs</opf:meta>") : null));
fs.rmSync(tmp, { recursive: true, force: true });
