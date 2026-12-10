import test from "node:test";
import assert from "node:assert/strict";
import { scan, redact } from "../../skills/app-docs/scripts/lib/censor.mjs";

const ids = (fs) => fs.map((f) => f.rule);

test("비밀 값 대입은 값만 찾음", () => {
  const f = scan("DB_PASSWORD 설정\npassword: hunter2xyz\n");
  assert.deepEqual(ids(f), ["secret-assign"]);
  assert.equal(f[0].value, "hunter2xyz");
  assert.equal(f[0].line, 2);
  assert.equal(f[0].level, "block");
});

test("자리 표시 · 타입 · 환경 변수 참조는 가리지 않음", () => {
  const src = [
    "password: <비밀번호>",
    "password: ${DB_PASS}",
    "token = process.env.TOKEN",
    "password: string",
    "api_key: your-api-key",
    "secret: ********"
  ].join("\n");
  assert.deepEqual(scan(src), []);
});

test("한글 키 이름도 찾음", () => {
  const f = scan("관리자 비밀번호: qwer1234!");
  assert.deepEqual(ids(f), ["secret-assign"]);
});

test("URL 안 접속 정보는 비밀번호 부분만", () => {
  const f = scan("SMTP_URL=smtp://mailer:S3cretPw@mail.acme.io:587");
  assert.equal(f.length, 1);
  assert.equal(f[0].rule, "url-credential");
  assert.equal(f[0].value, "S3cretPw");
});

test("토큰 · 키 종류", () => {
  const src = "AKIAIOSFODNN7EXAMPLE ghp_" + "a".repeat(36) + " sk-" + "b".repeat(24) + " eyJhbGciOiJIUzI1.eyJzdWIiOiIxMjM0.SflKxwRJSMeKKF2QT4";
  assert.deepEqual(ids(scan(src)), ["aws-key", "github-token", "api-key", "jwt"]);
});

test("개인 키 블록", () => {
  const f = scan("-----BEGIN RSA PRIVATE KEY-----\nMIIEow\n-----END RSA PRIVATE KEY-----");
  assert.deepEqual(ids(f), ["private-key"]);
});

test("책마다 기준이 다름: 사설 IP · 내부 주소 · 사용자 경로", () => {
  const src = "서버 192.168.0.12, 접속 api.corp, 경로 C:\\Users\\kim\\app";
  const m = scan(src, { book: "manual" });
  const h = scan(src, { book: "handover" });
  assert.deepEqual(m.map((f) => f.level), ["block", "block", "block"]);
  assert.deepEqual(h.map((f) => f.level), ["warn", "warn", "warn"]);
});

test("메일: 예시 도메인 · 허용 목록은 통과, 나머지는 확인 목록", () => {
  assert.deepEqual(scan("문의 support@example.com"), []);
  assert.deepEqual(scan("문의 help@acme.io", { allow: ["help@acme.io"] }), []);
  const f = scan("담당 kim@acme.io");
  assert.deepEqual([f[0].rule, f[0].level], ["email", "warn"]);
});

test("루프백 · localhost 는 대상 아님", () => {
  assert.deepEqual(scan("http://localhost:3000 과 127.0.0.1", { book: "manual" }), []);
});

test("가림: block 만 바꾸고 건수 보고, 언어별 표시", () => {
  const src = "password: hunter2xyz / 담당 kim@acme.io";
  const f = scan(src);
  const ko = redact(src, f, "ko");
  assert.equal(ko.count, 1);
  assert.equal(ko.text, "password: [가림: 비밀 값] / 담당 kim@acme.io");
  const en = redact(src, f, "en");
  assert.equal(en.text, "password: [redacted: secret] / 담당 kim@acme.io");
});

test("이미 가린 표시는 다시 잡지 않음", () => {
  assert.deepEqual(scan("password: [가림: 비밀 값]"), []);
});
