// 저장소 구조 검사 — 스킬을 새로 넣을 때 빠뜨리기 쉬운 것을 잡음(CONTRIBUTING.md 체크리스트와 같은 내용).
// Repository structure checks: catches what is easy to forget when adding a skill.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { staleCopies, loadManifest } from "../../scripts/sync-shared.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), "utf8");
const skills = fs.readdirSync(path.join(ROOT, "skills"), { withFileTypes: true })
  .filter((d) => d.isDirectory()).map((d) => d.name).sort();
const marketplace = JSON.parse(read(".claude-plugin", "marketplace.json"));
const rootLicense = read("LICENSE");
const readme = read("README.md");

test("스킬이 하나 이상 있음", () => {
  assert.ok(skills.length > 0);
});

for (const name of skills) {
  test(`스킬 ${name}: 필수 파일 · 이름 일치 · 라이선스`, () => {
    assert.match(name, /^[a-z0-9]+(-[a-z0-9]+)*$/, "폴더 이름은 kebab-case");
    for (const f of ["SKILL.md", "README.md", "LICENSE", ".claude-plugin/plugin.json"]) {
      assert.ok(fs.existsSync(path.join(ROOT, "skills", name, f)), `${f} 없음`);
    }
    const fm = read("skills", name, "SKILL.md").match(/^---\r?\n([\s\S]*?)\r?\n---/);
    assert.ok(fm, "SKILL.md frontmatter 없음");
    assert.match(fm[1], new RegExp(`^name:\\s*${name}\\s*$`, "m"), "SKILL.md name ≠ 폴더 이름");
    assert.match(fm[1], /^description:/m, "SKILL.md description 없음");
    const plugin = JSON.parse(read("skills", name, ".claude-plugin", "plugin.json"));
    assert.equal(plugin.name, name, "plugin.json name ≠ 폴더 이름");
    assert.match(plugin.version, /^\d+\.\d+\.\d+$/, "plugin.json version 은 SemVer");
    assert.equal(plugin.license, "MIT");
    assert.equal(read("skills", name, "LICENSE"), rootLicense, "스킬 LICENSE 는 루트 LICENSE 사본");
  });

  test(`스킬 ${name}: 마켓플레이스 · README 목록에 등록`, () => {
    const entry = marketplace.plugins.find((p) => p.name === name);
    assert.ok(entry, "marketplace.json 에 없음");
    assert.equal(entry.source, `./skills/${name}`);
    assert.ok(readme.includes(`](skills/${name}/)`), "루트 README 스킬 목록에 링크 없음");
  });
}

test("마켓플레이스에 있는 항목은 모두 실제 스킬 폴더", () => {
  for (const p of marketplace.plugins) assert.ok(skills.includes(p.name), `${p.name} 폴더 없음`);
  assert.equal(new Set(marketplace.plugins.map((p) => p.name)).size, marketplace.plugins.length, "이름 중복");
});

test("공용 파일: 사본이 모두 정본(shared/)과 같음 — 다르면 npm run sync-shared", () => {
  assert.deepEqual(staleCopies(), []);
  for (const targets of Object.values(loadManifest())) {
    for (const t of targets) assert.match(t, /^skills\/[^/]+\//, "사본은 스킬 폴더 안에만");
  }
});
