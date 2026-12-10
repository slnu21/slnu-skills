import test from "node:test";
import assert from "node:assert/strict";
import { checkSentence, lintMarkdown } from "../../skills/app-docs/scripts/lib/style-lint.mjs";

const rule = (s) => (checkSentence(s) || {}).rule || null;

test("명사 종결형은 통과", () => {
  assert.equal(rule("검색 상자 누름."), null);
  assert.equal(rule("목록이 바로 걸러짐."), null);
  assert.equal(rule("할 일 목록 화면."), null);
  assert.equal(rule("복원 전에 반드시 수동 백업 먼저."), null);
  assert.equal(rule("Taskboard 중심 기능"), null);
});

test("높임 종결은 경고", () => {
  assert.equal(rule("저장 버튼을 누릅니다."), "polite-ending");
  assert.equal(rule("설정에서 바꿀 수 있어요."), "polite-ending");
  assert.equal(rule("먼저 백업하세요!"), "polite-ending");
});

test("평서 종결은 경고, 「다」로 끝나는 명사는 예외", () => {
  assert.equal(rule("목록이 갱신된다."), "plain-ending");
  assert.equal(rule("기본값은 30일이다."), "plain-ending");
  assert.equal(rule("화면 배경은 바다"), null);
});

test("「~임」은 생략 제안(info), 「게임」 같은 명사는 예외", () => {
  const h = checkSentence("로그인 직후 나타나는 기본 화면임.");
  assert.deepEqual([h.rule, h.level], ["redundant-im", "info"]);
  assert.equal(rule("보드 게임"), null);
  assert.equal(rule("사용자에게는 실패로만 보임."), null);   // 동사 명사형
  assert.equal(rule("상자가 겹쳐 놓임."), null);
  assert.equal(rule("이 값이 정본임."), "redundant-im");
  assert.equal(rule("하루 150 kcal씩 움직임."), null);
  assert.equal(rule("남은 시간이 깜박임."), null);
  assert.equal(rule("주소를 붙임."), null);
});

test("한글이 없거나 끝이 한글이 아니면 대상 아님", () => {
  assert.equal(rule("Run npm test."), null);
  assert.equal(rule("버전은 v1.4.0"), null);
});

test("md 검사: frontmatter · 코드 · 인용 UI 문구 제외, 줄 번호 보고", () => {
  const md = [
    "---",
    "title: 이것은 제목입니다",
    "---",
    "# 할 일 목록",
    "",
    "등록한 할 일을 모아 봅니다. 로그인 직후 나타남.",
    "",
    "```",
    "echo 이건 코드입니다",
    "```",
    "",
    "버튼 「저장합니다」 누름.",
    "- `npm test` 를 실행한다",
    "> [!NOTE] 보관은 30일 뒤.",
    "| 항목 | 설명 |",
    "|---|---|",
    "| 제목 | 100자 이내입니다 |"
  ].join("\n");
  const r = lintMarkdown(md);
  assert.deepEqual(r.map((x) => [x.line, x.rule]), [[6, "polite-ending"], [13, "plain-ending"], [17, "polite-ending"]]);
  assert.ok(r[0].hint.includes("명사 종결형"));
});

test("영어 문서는 검사하지 않음", () => {
  assert.deepEqual(lintMarkdown("이것은 문장입니다.", { lang: "en" }), []);
});

test("링크 · 용어 · 번호 참조 문법은 글자만 보고 판단", () => {
  const md = "[#2] [[보관함]]으로 옮겨짐. 자세한 내용은 [보관 정책](retention)입니다.";
  assert.deepEqual(lintMarkdown(md).map((x) => x.rule), ["polite-ending"]);
});
