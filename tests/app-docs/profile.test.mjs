// 납품 프로필: 보관함 위치 · extends 체인 · 병합 순서 · 로고/경로 · 빌드 반영 · CLI
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { profilesDir, listProfiles, profileChain, resolveProfile, normalizeLogo, securityOf, leafKeys } from "../../skills/app-docs/scripts/lib/profile.mjs";
import { loadBook } from "../../skills/app-docs/scripts/lib/config.mjs";
import { buildBook } from "../../skills/app-docs/scripts/lib/build-book.mjs";
import { checkContrast } from "../../skills/app-docs/scripts/lib/theme.mjs";
import { main as profileCli } from "../../skills/app-docs/scripts/profile.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const EXAMPLE = path.join(ROOT, "examples", "app-docs", "profiles");

function tmpDir(files = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "app-docs-prof-"));
  for (const [rel, text] of Object.entries(files)) {
    const f = path.join(dir, rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, text);
  }
  return dir;
}

const BOOK = {
  "book.yml": "product: Demo\nversion: 1.0.0\nlanguages: [ko]\n",
  "manual/ko/00-start/_part.yml": "title: 시작\n",
  "manual/ko/00-start/00-home.md": "---\nid: home\ntitle: 홈\ntype: home\n---\n\n데모 설명서.\n\n| 항목 | 값 |\n|---|---|\n| 가 | 나 |\n"
};

test("보관함 위치: --profiles > book.yml > 환경 변수 > 기본", () => {
  const home = path.join(os.tmpdir(), "home-x");
  assert.equal(profilesDir({ explicit: "a", bookDir: "/b", bookSetting: "c", env: { APP_DOCS_PROFILES: "/d" }, home }).from, "--profiles");
  const byBook = profilesDir({ bookDir: path.resolve("/b"), bookSetting: "../team", env: { APP_DOCS_PROFILES: "/d" }, home });
  assert.equal(byBook.dir, path.resolve("/b", "../team"));
  assert.equal(profilesDir({ env: { APP_DOCS_PROFILES: path.resolve("/d") }, home }).dir, path.resolve("/d"));
  assert.equal(profilesDir({ env: {}, home }).dir, path.join(home, ".app-docs", "profiles"));
});

test("예제 보관함: 고객이 우리 회사를 extends — 역할 · 테마 · 설정 · 정한 프로필", () => {
  const list = listProfiles(EXAMPLE);
  assert.deepEqual(list.map((p) => [p.id, p.role]), [["dodam", "vendor"], ["gaon", "customer"]]);   // 우리 회사가 먼저
  const p = resolveProfile(EXAMPLE, "gaon");
  assert.deepEqual(p.chain, ["dodam", "gaon"]);
  assert.equal(p.customer.id, "gaon");
  assert.equal(p.vendor.id, "dodam");
  assert.equal(p.theme.color.brand, "#163d7a");                 // 고객이 덮음
  assert.equal(p.settings.date, "YYYY. MM. DD.");
  assert.equal(p.origins["theme.color.brand"], "gaon");
  assert.ok(fs.existsSync(p.customer.logo.light) && fs.existsSync(p.customer.logo.dark));
  assert.ok(path.isAbsolute(p.vendor.logo.dark) && p.vendor.logo.dark.endsWith("logo-dark.svg"));
  assert.equal(p.settings.logo, undefined);                     // 로고 · 이름은 병합하지 않음
  assert.deepEqual(securityOf(p.settings), { label: "대외비", color: "#c00000" });
  // 우리 회사만 고르면 고객 없음
  const v = resolveProfile(EXAMPLE, "dodam");
  assert.equal(v.customer, null);
  assert.equal(v.vendor.id, "dodam");
});

test("체인 오류: 순환 · 없는 프로필(등록 목록 안내) · id 불일치 · 역할 · extends 에 경로", () => {
  const dir = tmpDir({
    "a/profile.yml": "role: customer\nextends: b\n",
    "b/profile.yml": "role: vendor\nextends: a\n",
    "c/profile.yml": "id: other\n",
    "d/profile.yml": "role: boss\n",
    "e/profile.yml": "extends: ../a\n",
    "notes/readme.txt": "x"
  });
  assert.throws(() => profileChain(dir, "a"), /순환/);
  assert.throws(() => resolveProfile(dir, "zzz"), (e) => /프로필 없음/.test(e.message) && e.list.some((x) => /등록된 프로필: b, a$/.test(x)));
  assert.throws(() => resolveProfile(dir, "c"), (e) => e.list.some((x) => /폴더 이름/.test(x)));
  assert.throws(() => resolveProfile(dir, "d"), (e) => e.list.some((x) => /role/.test(x)));
  assert.throws(() => resolveProfile(dir, "e"), (e) => e.list.some((x) => /경로 아님/.test(x)));
  assert.throws(() => resolveProfile(dir, "../a"), /형식 오류/);
  const list = listProfiles(dir);
  assert.ok(!list.some((p) => p.id === "notes"));                // profile.yml 없는 폴더는 무시
  assert.ok(list.find((p) => p.id === "c").error);               // 깨진 프로필은 목록에 오류로(fail-soft)
});

test("로고 · 보안 표시 · 키 목록", () => {
  const base = path.resolve("/p");
  assert.deepEqual(normalizeLogo("./a.svg", base), { light: path.join(base, "a.svg"), dark: path.join(base, "a.svg") });
  assert.deepEqual(normalizeLogo({ dark: "d.png" }, base), { light: path.join(base, "d.png"), dark: path.join(base, "d.png") });
  assert.equal(normalizeLogo("./a.txt", base), null);
  assert.equal(normalizeLogo(null, base), null);
  assert.deepEqual(securityOf({ security: "대외비" }), { label: "대외비", color: "#c00000" });
  assert.equal(securityOf({ security: { color: "#f00" } }), null);
  assert.equal(securityOf({}), null);
  assert.deepEqual(leafKeys({ a: { b: 1, c: { d: 2 } }, e: [1] }), ["a.b", "a.c.d", "e"]);
});

test("테마 병합 순서: 기본 → 조직 테마(extends) → 우리 회사 → 고객 → book.yml 에 직접 적은 값", () => {
  const dir = tmpDir({ ...BOOK, "org.yml": "color: { brand: \"#999999\", tip: \"#111111\" }\n", "book.yml": BOOK["book.yml"] + "theme:\n  extends: ./org.yml\n  color: { mark: \"#123456\" }\n" });
  const book = loadBook(dir, { profile: "gaon", profilesDir: EXAMPLE });
  assert.equal(book.theme.color.brand, "#163d7a");               // 고객이 조직 테마를 이김
  assert.equal(book.theme.color.tip, "#111111");                 // 조직 테마(프로필이 안 정한 값)
  assert.equal(book.theme.color.mark, "#123456");                // 책에 직접 적은 값이 이김
  assert.equal(book.theme.color.ink, "#1b1f24");                 // 기본
  const none = loadBook(dir, { profile: "none", profilesDir: EXAMPLE });
  assert.equal(none.delivery.profile, null);
  assert.equal(none.theme.color.brand, "#999999");               // 프로필 없으면 조직 테마
});

test("명암비: 표 머리 글자 · 배경을 둘 다 정했을 때만 검사", () => {
  assert.ok(checkContrast({ color: { "table-head": "#eeeeee", "on-table-head": "#ffffff" } }).some((w) => /표 머리/.test(w)));
  assert.ok(!checkContrast({ color: { "table-head": "#163d7a", "on-table-head": "#ffffff" } }).some((w) => /표 머리/.test(w)));
  assert.ok(!checkContrast({ color: { "table-head": "#163d7a" } }).some((w) => /표 머리/.test(w)));
});

test("빌드 반영: 고객 CI · 수행사 로고 · 보안 표시 · 초안 · 사업명, 로고 보고, 절대 경로 없음", () => {
  const dir = tmpDir({ ...BOOK, "book.yml": BOOK["book.yml"] + "delivery:\n  profile: gaon\n  profiles_dir: " + JSON.stringify(EXAMPLE) + "\n  project: { name: 가온시 통합 예약 시스템 구축 사업 }\n  status: draft\n" });
  const r = buildBook(dir, { kind: "manual", lang: "ko", date: "2026-12-11" });
  assert.deepEqual(r.report.errors, []);
  const body = (html) => html.slice(html.indexOf("<body>"));   // CSS 안의 클래스 정의는 빼고 본문만
  const h = body(r.html);
  assert.match(h, /<span class="sec-pill" style="--sec:#c00000">대외비<\/span>/);
  assert.match(h, /<span class="draft-pill">초안<\/span>/);
  assert.match(h, /class="org-logo md has-dark"><img class="lg-light" src="data:image\/svg\+xml[^"]*" alt="가온시청">/);
  assert.match(h, /<span class="by"><small>수행<\/small><span class="org-logo sm/);
  assert.match(h, /<p class="deliv-meta"><span>사업 가온시 통합 예약 시스템 구축 사업<\/span><span>발주 가온시청<\/span><span>수행 도담소프트 주식회사<\/span><span>보안 등급 대외비<\/span><\/p>/);
  assert.match(r.html, /--table-head:#163d7a/);
  assert.deepEqual(r.report.profile.chain, ["dodam", "gaon"]);
  assert.deepEqual([...new Set(r.report.profile.logos.map((l) => l.who))], ["gaon", "dodam"]);
  assert.ok(!r.html.includes(EXAMPLE) && !r.html.includes(EXAMPLE.replace(/\\/g, "/")), "결과 HTML 에 보관함 경로가 남으면 안 됨");
  // 빌드 때 --profile 로 바꿔 끼움: 우리 회사만 → 고객 CI · 보안 표시 없음, 왼쪽 로고가 수행사라 오른쪽에 다시 안 나옴
  const v = buildBook(dir, { kind: "manual", lang: "ko", date: "2026-12-11", profile: "dodam" });
  assert.doesNotMatch(body(v.html), /sec-pill|alt="가온시청"/);
  assert.match(body(v.html), /alt="도담소프트 주식회사"/);
  assert.doesNotMatch(body(v.html), /<span class="by">/);
  // 프로필 없이
  const n = buildBook(dir, { kind: "manual", lang: "ko", date: "2026-12-11", profile: "none" });
  assert.doesNotMatch(body(n.html), /class="org-logo/);
  assert.equal(n.report.profile, undefined);
});

test("없는 프로필로 빌드하면 등록 목록과 함께 오류", () => {
  const dir = tmpDir(BOOK);
  assert.throws(() => buildBook(dir, { kind: "manual", lang: "ko", profile: "nope", profilesDir: EXAMPLE }), (e) => /프로필 없음: nope/.test(e.message) && e.list.some((x) => /dodam, gaon/.test(x)));
});

test("CLI: new · list · show · check", async () => {
  const dir = tmpDir();
  fs.cpSync(EXAMPLE, dir, { recursive: true });
  const lines = [];
  const out = (s) => lines.push(String(s)), err = (s) => lines.push("ERR " + s);
  assert.equal(await profileCli(["new", "solbit", "--role", "customer", "--extends", "dodam", "--name", "솔빛물류(주)", "--profiles", dir], out, err), 0);
  assert.ok(fs.existsSync(path.join(dir, "solbit", "profile.yml")));
  assert.equal(await profileCli(["new", "solbit", "--role", "customer", "--profiles", dir], out, err), 1);        // 이미 있음
  assert.equal(await profileCli(["new", "x", "--role", "boss", "--profiles", dir], out, err), 2);                 // 역할 오류
  assert.equal(await profileCli(["new", "y", "--role", "customer", "--extends", "nope", "--profiles", dir], out, err), 1);
  lines.length = 0;
  assert.equal(await profileCli(["list", "--profiles", dir], out, err), 0);
  assert.ok(lines.some((l) => /solbit\s+customer 솔빛물류\(주\)\s+← dodam\s+\(로고 없음\)/.test(l)), lines.join("\n"));
  lines.length = 0;
  assert.equal(await profileCli(["show", "gaon", "--profiles", dir], out, err), 0);
  assert.ok(lines.some((l) => /theme\.color\.brand\s+gaon/.test(l)));
  assert.equal(await profileCli(["check", "gaon", "--profiles", dir], out, err), 0);
  lines.length = 0;
  assert.equal(await profileCli(["check", "solbit", "--profiles", dir], out, err), 1);                             // 로고 없음
  assert.ok(lines.some((l) => /logo 없음/.test(l)));
});
