import test from "node:test";
import assert from "node:assert/strict";
import { choseongOf, jongseongIndexOf, indexKey, indexLabel, indexOrder, toChoseong, isChoseongQuery, matches } from "../../skills/app-docs/scripts/lib/shared/hangul.mjs";

test("음절의 초성 · 받침", () => {
  assert.equal(choseongOf("보"), "ㅂ");
  assert.equal(choseongOf("까"), "ㄲ");
  assert.equal(choseongOf("A"), null);
  assert.equal(jongseongIndexOf("한"), 4);   // ㄴ
  assert.equal(jongseongIndexOf("하"), 0);
  assert.equal(jongseongIndexOf("x"), -1);
});

test("색인 키: 쌍자음은 기본 자음, 영문 · 기타 분리", () => {
  assert.equal(indexKey("보관함"), "ㅂ");
  assert.equal(indexKey("까다로운 설정"), "ㄱ");
  assert.equal(indexKey("짜임"), "ㅈ");
  assert.equal(indexKey("API"), "A–Z");
  assert.equal(indexKey("api"), "A–Z");
  assert.equal(indexKey("3단계"), "#");
  assert.equal(indexKey(""), "#");
  assert.equal(indexKey("  담당자"), "ㄷ");
});

test("색인 표시 · 순서", () => {
  assert.equal(indexLabel("ㄱ"), "가");
  assert.equal(indexLabel("ㅎ"), "하");
  assert.equal(indexLabel("A–Z"), "A–Z");
  const keys = ["#", "A–Z", "ㅎ", "ㄱ"].sort((a, b) => indexOrder(a) - indexOrder(b));
  assert.deepEqual(keys, ["ㄱ", "ㅎ", "A–Z", "#"]);
});

test("초성 변환 · 초성 검색어 판별", () => {
  assert.equal(toChoseong("보관함"), "ㅂㄱㅎ");
  assert.equal(toChoseong("할 일 v2"), "ㅎ ㅇ v2");
  assert.ok(isChoseongQuery("ㅂㄱ"));
  assert.ok(isChoseongQuery("ㅎ ㅇ"));
  assert.ok(!isChoseongQuery("보관"));
  assert.ok(!isChoseongQuery(""));
});

test("검색 일치: 부분 일치 · 초성 · 공백/대소문자 무시", () => {
  assert.ok(matches("보관", "보관함으로 이동"));
  assert.ok(matches("ㅂㄱㅎ", "보관함"));
  assert.ok(matches("ㅎㅇ", "할 일 목록"));           // 공백 무시
  assert.ok(matches("api", "API 서버"));
  assert.ok(matches("할일", "할 일 추가"));
  assert.ok(!matches("ㅂㄱㅎ", "백업 파일"));
  assert.ok(!matches("", "아무거나"));
});
