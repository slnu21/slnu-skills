// 통합 테스트: 예제(Taskboard)를 빌드해 실제 브라우저(CDP)로 열고 상호작용을 확인.
// Chrome · Edge 가 없으면 건너뜀.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildBook } from "../../skills/app-docs/scripts/lib/build-book.mjs";
import { findBrowser, launch, openPage, sleep, fileUrl } from "../../skills/app-docs/scripts/lib/cdp.mjs";
import { verifyFile } from "../../skills/app-docs/scripts/verify.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const BOOK = path.join(ROOT, "examples", "app-docs", "taskboard", "app-docs");
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), "app-docs-e2e-"));
const hasBrowser = !!findBrowser();

function build(kind, lang, extra = {}) {
  const r = buildBook(BOOK, { kind, lang, date: "2026-12-10", commit: "abc1234", ...extra });
  assert.deepEqual(r.report.errors, [], `${kind}/${lang} 빌드 오류`);
  const f = path.join(OUT, `${kind}.${lang}.html`);
  fs.writeFileSync(f, r.html);
  return { file: f, r };
}

test("설명서 상호작용 (CDP)", { skip: !hasBrowser && "브라우저 없음" }, async () => {
  const manual = build("manual", "ko");
  const conn = await launch();
  try {
    const p = await openPage(conn, { width: 1440, height: 900 });
    await p.goto(fileUrl(manual.file));
    await sleep(300);
    const q = (js) => p.eval(js);

    // 첫 화면 = 홈, 왼쪽 트리 현재 위치
    assert.equal(await q(`document.querySelector("article.page:not([hidden])").dataset.page`), "home");
    assert.equal(await q(`document.querySelector("#sidebar a.on").dataset.id`), "home");

    // 페이지 이동 + 섹션 자동 펼침 + 오른쪽 목차
    await q(`location.hash = "#/task-list"`); await sleep(150);
    assert.equal(await q(`document.querySelector("article.page:not([hidden])").dataset.page`), "task-list");
    assert.ok(await q(`document.querySelector('.sec[data-sec="tasks"]').classList.contains("open")`));
    assert.ok(await q(`document.querySelectorAll("#tocList a").length >= 3`));

    // 번호 상자 ↔ 설명 강조
    await p.hover('article[data-page="task-list"] .anno .box[data-step="2"]'); await sleep(100);
    assert.ok(await q(`document.querySelector('article[data-page="task-list"] figure.screen').classList.contains("has-on")`));
    assert.ok(await q(`document.querySelector('article[data-page="task-list"] ol.anno-list > li[data-n="2"]').classList.contains("on")`));
    // 본문 번호 참조 → 그림 강조
    await p.hover('article[data-page="task-list"] .n-ref[data-n="4"]'); await sleep(100);
    assert.ok(await q(`document.querySelector('article[data-page="task-list"] .anno .box[data-step="4"]').classList.contains("on")`));

    // 용어 툴팁 → 누르면 용어 사전 해당 줄
    await p.hover('article[data-page="task-list"] a.term[data-term="board"]'); await sleep(100);
    assert.equal(await q(`document.getElementById("tip").hidden`), false);
    assert.match(await q(`document.getElementById("tip").textContent`), /할 일을 묶는 단위/);
    await p.click('article[data-page="task-list"] a.term[data-term="board"]'); await sleep(200);
    assert.equal(await q(`location.hash`), "#/glossary/g-board");
    assert.equal(await q(`document.querySelector("article.page:not([hidden])").dataset.page`), "glossary");

    // 용어 사전 거르기 (초성)
    await p.type("#glq", "ㅂㄱ"); await sleep(100);
    const shown = await q(`[...document.querySelectorAll(".gl-row")].filter(r => !r.hidden).map(r => r.id.split("--g-")[1])`);
    assert.ok(shown.includes("archive") && shown.includes("retention") && !shown.includes("due"), JSON.stringify(shown));

    // 검색: Ctrl+K → 초성 → Enter
    await p.click("#content"); await p.keyCombo("Control", "k"); await sleep(100);
    assert.equal(await q(`document.getElementById("search").hidden`), false);
    await p.type("#q", "ㅂㄱㅎ"); await sleep(100);
    assert.match(await q(`document.querySelector("#results li a .r-t").textContent`), /보관함/);
    await p.key("Enter"); await sleep(200);
    assert.equal(await q(`document.getElementById("search").hidden`), true);
    assert.match(await q(`location.hash`), /^#\/glossary\/g-archive$/);

    // 섹션 접고 펴기
    await q(`location.hash = "#/home"`); await sleep(150);
    await p.click('.sec[data-sec="data"] .tog'); await sleep(80);
    assert.ok(await q(`document.querySelector('.sec[data-sec="data"]').classList.contains("open")`));

    // 문답 펼치기
    await q(`location.hash = "#/faq"`); await sleep(150);
    await p.click('article[data-page="faq"] details.qa summary'); await sleep(80);
    assert.ok(await q(`document.querySelector('article[data-page="faq"] details.qa').open`));

    // 밝기 전환
    await p.click("#themeBtn");
    assert.equal(await q(`document.documentElement.dataset.theme`), "dark");

    // 앱 도움말 바로가기 (깊은 주소) + 내장 모드 + 테마 지정
    await p.goto(fileUrl(manual.file) + "?embed=1&theme=dark#/task-list/find"); await sleep(300);
    assert.ok(await q(`document.documentElement.classList.contains("embed")`));
    assert.equal(await q(`document.documentElement.dataset.theme`), "dark");
    assert.equal(await q(`document.querySelector("article.page:not([hidden])").dataset.page`), "task-list");
    assert.ok(await q(`Math.abs(document.getElementById("task-list--find").getBoundingClientRect().top) < 140`));

    assert.deepEqual(p.logs, [], "콘솔 오류");
  } finally { await conn.close(); }
});

test("인수인계: 설명서 링크 · 가림 · 개발 용어", () => {
  const manual = buildBook(BOOK, { kind: "manual", lang: "ko", date: "2026-12-10" });
  const { r } = build("handover", "ko", { manualInfo: manual.headingIndex });
  assert.match(r.html, /href="taskboard-manual\.html#\/backup"/);
  assert.doesNotMatch(r.html, /S3cretPw0rd|devpass1234/);
  assert.equal(r.report.redacted, 2);
  assert.match(r.html, /data-term="transition-rule"/);
  // 설명서에는 개발 용어 · 인수인계 링크가 없음
  assert.doesNotMatch(manual.html, /data-term="transition-rule"|taskboard-handover/);
});

test("납품 프로필: 고객 CI · 수행사 로고 · 밝기 전환 · 좁은 화면 (CDP)", { skip: !hasBrowser && "브라우저 없음" }, async () => {
  const { file } = build("manual", "ko", { profile: "gaon", profilesDir: path.join(ROOT, "examples", "app-docs", "profiles") });
  const conn = await launch();
  try {
    const p = await openPage(conn, { width: 1280, height: 900 });
    await p.goto(fileUrl(file) + "?theme=light");
    await sleep(300);
    const q = (js) => p.eval(js);
    const shown = (sel) => q(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return !!e && getComputedStyle(e).display !== "none" && e.getBoundingClientRect().width > 0; })()`);
    // 상단: 고객 CI(밝은 판) · 보안 표시 · 수행사 로고, 표지에 CI 가 제목 위
    assert.ok(await shown(".topbar .brand .org-logo .lg-light"));
    assert.ok(!(await shown(".topbar .brand .org-logo .lg-dark")));
    assert.ok(await shown(".deliv .sec-pill"));
    assert.ok(await shown(".deliv .by .org-logo .lg-light"));
    assert.ok(await q(`(() => { const h = document.querySelector('article[data-home] .hero'); return getComputedStyle(h).flexDirection === "column"; })()`));
    assert.ok(await q(`document.querySelectorAll(".org-logo img").length > 0 && [...document.querySelectorAll(".org-logo img")].every(i => i.complete && i.naturalWidth > 0)`), "로고 그림이 열려야 함");
    // 밝기 전환 → 어두운 판 로고
    await p.click("#themeBtn"); await sleep(100);
    assert.ok(await shown(".topbar .brand .org-logo .lg-dark"));
    assert.ok(!(await shown(".topbar .brand .org-logo .lg-light")));
    // 좁은 화면: 수행사 로고 · 제품 이름 숨김, 보안 표시는 남음
    await p.viewport(390, 800); await sleep(150);
    assert.ok(!(await shown(".deliv .by")));
    assert.ok(!(await shown(".topbar .brand .pname")));
    assert.ok(await shown(".deliv .sec-pill"));
    // 앱 내장(?embed=1): 수행사 로고 숨김
    await p.viewport(1280, 900);
    await p.goto(fileUrl(file) + "?embed=1"); await sleep(300);
    assert.ok(!(await shown(".deliv .by")));
    assert.deepEqual(p.logs, [], "콘솔 오류");
  } finally { await conn.close(); }
});

test("결과물 점검: 여러 폭에서 배치 문제 없음", { skip: !hasBrowser && "브라우저 없음" }, async () => {
  const { file } = build("manual", "ko");
  const res = await verifyFile(file, { widths: [1440, 1024, 390] });
  assert.deepEqual(res.issues, []);
});
