import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseGlossary, glossaryFor } from "../../skills/app-docs/scripts/lib/glossary.mjs";
import { splitFrontmatter, slugOfName, readBookTree } from "../../skills/app-docs/scripts/lib/source.mjs";
import { deepMerge, loc, resolveTheme } from "../../skills/app-docs/scripts/lib/config.mjs";
import { slugify, parseArgs } from "../../skills/app-docs/scripts/lib/markdown.mjs";
import { prefixSvgIds, prepareSvg } from "../../skills/app-docs/scripts/lib/render.mjs";
import { contrast, checkContrast, selectChunks, quoteFamily } from "../../skills/app-docs/scripts/lib/theme.mjs";
import { imageSize } from "../../skills/app-docs/scripts/lib/images.mjs";
import { compareHelpMap, buildBook, RUNTIME_NOTICE } from "../../skills/app-docs/scripts/lib/build-book.mjs";
import { firstSentence } from "../../skills/app-docs/scripts/lib/assemble.mjs";

function tmpBook(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "app-docs-test-"));
  for (const [rel, text] of Object.entries(files)) {
    const f = path.join(dir, rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, text);
  }
  return dir;
}

const BASE = {
  "book.yml": "product: Demo\nversion: 1.0.0\nlanguages: [ko]\ncontact:\n  - { label: 문의, value: help@demo.io }\n",
  "glossary.md": "## 보드 {#board}\n- en: board\n\n할 일을 묶는 단위.\n\n## 저장소 계층 {#store}\n- audience: dev\n\n화면 데이터 계층.\n",
  "manual/ko/00-start/_part.yml": "title: 시작\n",
  "manual/ko/00-start/00-home.md": "---\nid: home\ntitle: 홈\ntype: home\n---\n\n데모 앱 설명서. 보드 사용법.\n\n## 연결 {#links}\n\n[목록](list#find) · [[보드]]\n",
  "manual/ko/10-user/_part.yml": "title: 사용자\n",
  "manual/ko/10-user/10-sec/index.md": "---\nid: sec\ntitle: 섹션\n---\n\n섹션 개요.\n",
  "manual/ko/10-user/10-sec/10-list.md": "---\nid: list\ntitle: 목록\naudience: user\n---\n\n목록 화면. 보드를 고름.\n\n## 찾기 {#find}\n\n1. 입력.\n2. 확인.\n\n> [!WARNING]\n> 되돌릴 수 없음.\n",
  "handover/ko/00-a/_part.yml": "title: 구조\n",
  "handover/ko/00-a/00-overview.md": "---\nid: overview\ntitle: 개요\n---\n\n구조 설명. 저장소 계층 참고.\n\n[목록 화면](manual:list#find)\n\n비밀: password: hunter2xyz\n"
};

test("용어 사전 파싱 · 책별 거르기 · 영어판", () => {
  const g = parseGlossary("## 보드 {#board}\n- en: board\n- aliases: 보드들, 판\n- def_en: A board.\n\n할 일을 묶는\n단위.\n\n## 비밀 {#secret}\n- audience: dev\n- auto: false\n\n개발 용어.\n");
  assert.equal(g.length, 2);
  assert.deepEqual(g[0].aliases, ["보드들", "판"]);
  assert.equal(g[0].def, "할 일을 묶는 단위.");
  assert.equal(g[1].auto, false);
  assert.deepEqual(glossaryFor(g, { kind: "manual", lang: "ko" }).items.map((x) => x.id), ["board"]);
  assert.deepEqual(glossaryFor(g, { kind: "handover", lang: "ko" }).items.map((x) => x.id), ["board", "secret"]);
  const en = glossaryFor(g, { kind: "handover", lang: "en" });
  assert.equal(en.items[0].term, "board");
  assert.equal(en.items[0].def, "A board.");
  assert.ok(en.warnings.some((w) => w.includes("비밀")));
});

test("용어 사전 오류: id 없음 · 잘못된 대상", () => {
  assert.throws(() => parseGlossary("## 보드\n\n뜻.\n"), /용어 사전 오류/);
  assert.throws(() => parseGlossary("## 보드 {#b}\n- audience: boss\n\n뜻.\n"), /용어 사전 오류/);
});

test("frontmatter · 파일 이름 slug", () => {
  const r = splitFrontmatter("---\nid: a\ntitle: 제목\n---\n본문\n");
  assert.equal(r.data.title, "제목");
  assert.equal(r.body, "본문\n");
  assert.equal(r.bodyLine, 5);
  assert.equal(splitFrontmatter("그냥 본문").body, "그냥 본문");
  assert.equal(slugOfName("10-task-list.md"), "task-list");
  assert.equal(slugOfName("Intro.md"), "intro");
});

test("원본 트리: 파트 › 섹션 › 페이지, 순서, 4단계 금지", () => {
  const dir = tmpBook(BASE);
  const t = readBookTree(dir, "manual", "ko");
  assert.deepEqual(t.order, ["home", "sec", "list"]);
  assert.equal(t.pages.get("list").section, "sec");
  assert.equal(t.parts[1].title, "사용자");
  const deep = tmpBook({ ...BASE, "manual/ko/10-user/10-sec/deeper/x.md": "---\ntitle: x\n---\n" });
  assert.throws(() => readBookTree(deep, "manual", "ko"), (e) => e.list.some((m) => m.includes("3단계")));
});

test("설정 병합 · 언어별 값 · 테마 3층", () => {
  assert.deepEqual(deepMerge({ a: { b: 1, c: 2 } }, { a: { c: 3 } }), { a: { b: 1, c: 3 } });
  assert.equal(loc({ ko: "가", en: "A" }, "en"), "A");
  assert.equal(loc("값", "en"), "값");
  const dir = tmpBook({ "org.yml": "color:\n  brand: '#112233'\n  mark: '#aa0000'\n", "book.yml": "x: 1" });
  const theme = resolveTheme({ extends: "./org.yml", color: { mark: "#bb0000" } }, dir);
  assert.equal(theme.color.brand, "#112233");   // 2층(조직)
  assert.equal(theme.color.mark, "#bb0000");    // 3층(책)이 이김
  assert.equal(theme.color.ink, "#1b1f24");     // 1층(기본)
});

test("제목 slug · 블록 인자", () => {
  assert.equal(slugify("할 일 찾기"), "할-일-찾기");
  assert.equal(slugify("API 서버 (v2)!"), "api-서버-v2");
  assert.deepEqual(parseArgs('tasks-list "할 일 목록 — 샘플"'), { id: "tasks-list", caption: "할 일 목록 — 샘플", rest: "" });
});

test("SVG id 접두어 · 역할 · 번호 추출", () => {
  const svg = '<svg viewBox="0 0 10 10" width="10"><defs><marker id="arr"/></defs><path marker-end="url(#arr)"/><g class="node ui" data-step="1"/><g class="edge" data-step="2"/></svg>';
  assert.match(prefixSvgIds(svg, "p1"), /id="p1-arr"[\s\S]*url\(#p1-arr\)/);
  const d = prepareSvg(svg, "p1");
  assert.deepEqual(d.roles, ["ui"]);
  assert.deepEqual(d.steps, [1, 2]);
  assert.ok(d.hasEdge);
  assert.match(d.svg, /^<svg viewBox="0 0 10 10" class="dg" role="img">/);
});

test("명암비 · 글꼴 이름 · 조각 고르기", () => {
  assert.equal(Math.round(contrast("#000", "#fff")), 21);
  assert.ok(checkContrast({ color: { ink: "#999", bg: "#aaa" } }).some((m) => m.includes("본문 글자")));
  assert.equal(quoteFamily("Pretendard Variable, sans-serif"), '"Pretendard Variable", sans-serif');
  const chunks = [{ ranges: [[0x41, 0x5a]] }, { ranges: [[0xac00, 0xac10]] }];
  assert.equal(selectChunks(chunks, new Set([0x41])).length, 1);
  assert.equal(selectChunks(chunks, new Set([0x41, 0xac01])).length, 2);
});

test("이미지 헤더에서 크기 읽기", () => {
  const png = Buffer.alloc(24); png.writeUInt32BE(0x89504e47, 0); png.writeUInt32BE(640, 16); png.writeUInt32BE(480, 20);
  assert.deepEqual(imageSize(png, ".png"), { w: 640, h: 480 });
  assert.deepEqual(imageSize(Buffer.from('<svg viewBox="0 0 300 150">'), ".svg"), { w: 300, h: 150 });
});

test("도움말 id 비교: 사라진 페이지 · 제목", () => {
  const prev = { pages: [{ id: "a", headings: ["x", "y"] }, { id: "b", headings: [] }] };
  const next = { pages: [{ id: "a", headings: ["x"] }] };
  assert.deepEqual(compareHelpMap(prev, next), ["#/a/y", "#/b"]);
  assert.deepEqual(compareHelpMap(null, next), []);
});

test("요약용 첫 문장", () => {
  assert.equal(firstSentence("첫 문장. 둘째 문장."), "첫 문장.");
  assert.equal(firstSentence("마침표 없음"), "마침표 없음");
});

test("빌드: 설명서 — 링크 · 용어 · 콜아웃 · 단계 · 개발 용어 미수록", () => {
  const dir = tmpBook(BASE);
  const r = buildBook(dir, { kind: "manual", lang: "ko", date: "2026-01-01" });
  assert.deepEqual(r.report.errors, []);
  const h = r.html;
  assert.match(h, /href="#\/list\/find"/);
  assert.match(h, /class="term" data-term="board"/);
  assert.match(h, /<div class="callout warn" role="note"><span class="label">주의<\/span>/);
  assert.match(h, /<ol class="steps">/);
  assert.match(h, /class="ov-card" href="#\/list"/);          // 섹션 개요 카드
  assert.doesNotMatch(h, /저장소 계층/);                       // dev 용어는 설명서에 없음
  assert.match(h, /mailto:help@demo\.io/);                    // 문의처
  assert.doesNotMatch(h, /<span>원본 커밋 /);                  // 고객용엔 커밋 없음
  assert.equal(r.helpMap.pages.find((p) => p.id === "list").headings[0], "find");
  assert.match(h, /@font-face\{font-family:"Pretendard Variable"/);
  // 런타임 MIT 고지 · 폰트 OFL 고지가 머리 주석에 들어감
  const head = h.slice(0, h.indexOf("</head>"));
  assert.ok(head.includes(RUNTIME_NOTICE));
  assert.match(RUNTIME_NOTICE, /Copyright \(c\) 2026 SlnU \(slnu21\), MIT License/);
  assert.match(head, /SIL Open Font License 1\.1/);
});

test("빌드: 인수인계 — 다른 책 링크 검사 · 가림 · 커밋 표시", () => {
  const dir = tmpBook(BASE);
  const manual = buildBook(dir, { kind: "manual", lang: "ko", date: "2026-01-01" });
  const r = buildBook(dir, { kind: "handover", lang: "ko", date: "2026-01-01", manualInfo: manual.headingIndex, commit: "abc1234" });
  assert.deepEqual(r.report.errors, []);
  assert.match(r.html, /class="xbook" data-label="사용 설명서" href="manual\.html#\/list\/find"|href="manual\.html#\/list\/find"[^>]*class="xbook"/);
  assert.doesNotMatch(r.html, /hunter2xyz/);
  assert.match(r.html, /\[가림: 비밀 값\]/);
  assert.equal(r.report.redacted, 1);
  assert.match(r.html, /원본 커밋 abc1234/);
  assert.match(r.html, /class="term" data-term="store"/);    // dev 용어 자동 연결
});

test("화면 표시 크기: 원래 크기 이상 키우지 않음 · 세로형 판별 · 번호 원은 보이는 크기 기준", async () => {
  const { screenLayout } = await import("../../skills/app-docs/scripts/lib/render.mjs");
  const phone = screenLayout(780, 1688, 2);
  assert.deepEqual([phone.cssW, phone.cssH, phone.portrait], [390, 844, true]);
  assert.equal(phone.r, 24);                         // 보이는 12px × 배율 2
  const wide = screenLayout(1280, 760, 1);
  assert.equal(wide.portrait, false);
  assert.ok(wide.r > 12 && wide.r < 20);             // 880px 로 줄어 보이므로 조금 큼
  const small = screenLayout(264, 300, 1);
  assert.equal(small.cssW, 264);
  assert.equal(small.r, 12);
});

test("번호 참조: [#n@id] 로 다른 그림 · 그림이 여럿이면 경고", () => {
  const png = (() => { const b = Buffer.alloc(24); b.writeUInt32BE(0x89504e47, 0); b.writeUInt32BE(100, 16); b.writeUInt32BE(50, 20); return b; })();
  const dir = tmpBook({
    ...BASE,
    "manual/ko/10-user/10-sec/10-list.md": "---\nid: list\ntitle: 목록\n---\n\n본문.\n\n::: screen a\n1. 하나\n2. 둘\n:::\n\n::: screen b\n1. 하나\n:::\n\n[#2@a] 와 [#1] 와 [#1@b] [#3@zz]\n",
    "screens/a.yml": "image: a.png\nregions:\n  - { n: 1, rect: [0, 0, 10, 10] }\n  - { n: 2, rect: [20, 0, 10, 10] }\n",
    "screens/b.yml": "image: b.png\nregions:\n  - { n: 1, rect: [0, 0, 10, 10] }\n",
    "screens/a.png": png, "screens/b.png": png
  });
  const r = buildBook(dir, { kind: "manual", lang: "ko", date: "2026-01-01" });
  assert.match(r.html, /class="n-ref" data-n="2" data-fig="list-f1"/);
  assert.match(r.html, /class="n-ref" data-n="1" data-fig="list-f2"/);
  assert.ok(r.report.warnings.some((w) => w.includes("여러 개인 페이지")));
  assert.ok(r.report.errors.some((x) => x.includes("[#3@zz]")));
});

test("분리 출력(--split): CSS · JS 파일, 인라인 실행 스크립트 · style 속성 없음", () => {
  const dir = tmpBook(BASE);
  const r = buildBook(dir, { kind: "manual", lang: "ko", date: "2026-01-01", mode: "split" });
  assert.match(r.html, /<link rel="stylesheet" href="book\.css">/);
  assert.match(r.html, /<script src="book\.js" defer><\/script>/);
  assert.doesNotMatch(r.html, /<script>\n/);
  assert.doesNotMatch(r.html, /<style>/);
  assert.doesNotMatch(r.html, /\sstyle="/);
  assert.ok(r.assets.files.has("book.css") && r.assets.files.has("book.js"));
  assert.match(r.assets.files.get("book.css").toString(), /url\(assets\/[0-9a-f]+\.woff2\)/);
  assert.ok(r.assets.files.get("book.css").toString().includes(RUNTIME_NOTICE));
  assert.ok(r.assets.files.get("book.js").toString().startsWith(`/* ${RUNTIME_NOTICE} */`));
});

test("빌드 오류: 없는 링크 · 설명서→인수인계 링크 · 없는 용어 · 화면 번호 불일치", () => {
  const dir = tmpBook({
    ...BASE,
    "manual/ko/10-user/10-sec/10-list.md": "---\nid: list\ntitle: 목록\n---\n\n본문.\n\n[x](nowhere) [y](list#nope) [z](handover:overview) [[없는말]]\n\n::: screen s1\n1. 하나\n2. 둘\n:::\n",
    "screens/s1.yml": "image: s1.png\nregions:\n  - { n: 1, rect: [0, 0, 10, 10] }\n",
    "screens/s1.png": (() => { const b = Buffer.alloc(24); b.writeUInt32BE(0x89504e47, 0); b.writeUInt32BE(100, 16); b.writeUInt32BE(50, 20); return b; })()
  });
  const r = buildBook(dir, { kind: "manual", lang: "ko", date: "2026-01-01" });
  const errs = r.report.errors.join("\n");
  assert.match(errs, /링크 대상 페이지 없음: nowhere/);
  assert.match(errs, /링크 대상 제목 없음: list#nope/);
  assert.match(errs, /설명서에서 handover 문서로 링크할 수 없음/);
  assert.match(errs, /\[\[없는말\]\]/);
  assert.match(errs, /영역 번호\(1\)와 설명 목록 수\(2\)/);
});
