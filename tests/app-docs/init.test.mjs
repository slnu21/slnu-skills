import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { scaffold } from "../../skills/app-docs/scripts/init.mjs";
import { buildBook } from "../../skills/app-docs/scripts/lib/build-book.mjs";


test("뼈대 만들기: 두 책 · 두 언어, 다시 실행해도 덮어쓰지 않음", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "app-docs-init-"));
  const made = scaffold(dir, { product: "Demo", kinds: ["manual", "handover"], langs: ["ko", "en"] });
  for (const f of ["book.yml", "glossary.md", ".progress.md", "manual/ko/00-start/00-home.md", "manual/en/90-appendix/90-glossary.md", "handover/ko/00-start/00-overview.md"])
    assert.ok(made.includes(f), f);
  assert.match(fs.readFileSync(path.join(dir, "book.yml"), "utf8"), /title: \{ ko: 사용 설명서, en: User Guide \}/);
  assert.deepEqual(scaffold(dir, { product: "Demo", kinds: ["manual"], langs: ["ko"] }), []);
});

test("뼈대 + 페이지 한 장씩 → 빌드 가능 (빈 파트는 오류로 알려 줌)", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "app-docs-init-"));
  scaffold(dir, { product: "Demo", kinds: ["manual"], langs: ["ko"] });
  assert.throws(() => buildBook(dir, { kind: "manual", lang: "ko" }), (e) => e.list.some((m) => m.includes("빈 파트")));
  fs.writeFileSync(path.join(dir, "manual/ko/10-user/10-a.md"), "---\nid: a\ntitle: 가\n---\n\n사용자 페이지.\n");
  fs.writeFileSync(path.join(dir, "manual/ko/20-ops/10-b.md"), "---\nid: b\ntitle: 나\n---\n\n운영자 페이지.\n");
  fs.writeFileSync(path.join(dir, "manual/ko/00-start/00-home.md"), fs.readFileSync(path.join(dir, "manual/ko/00-start/00-home.md"), "utf8").replace("TODO-user-section", "a").replace("TODO-ops-section", "b"));
  const r = buildBook(dir, { kind: "manual", lang: "ko", date: "2026-01-01" });
  assert.deepEqual(r.report.errors, []);
});

test("design 뼈대: 설계 파트 · 시작 페이지가 생기고 바로 빌드됨(오류 0)", () => {
  for (const langs of [["ko"], ["ko", "en"]]) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "app-docs-design-"));
    const made = scaffold(dir, { product: "Demo", kinds: ["design"], langs });
    for (const f of ["handover/ko/10-requirements/20-functional.md", "handover/ko/40-data/30-tables.md", "handover/ko/60-architecture/50-decisions.md", "handover/ko/90-appendix/10-open-questions.md", "mockups/.gitkeep"])
      assert.ok(made.includes(f), f);
    const yml = fs.readFileSync(path.join(dir, "book.yml"), "utf8");
    assert.match(yml, /output: design\.html/);
    assert.match(yml, langs.length > 1 ? /title: \{ ko: 설계 문서, en: Design Document \}/ : /title: 설계 문서/);
    for (const lang of langs) {
      const r = buildBook(dir, { kind: "handover", lang, date: "2026-01-01" });
      assert.deepEqual(r.report.errors, [], lang);
    }
  }
});

test("design 은 manual · handover 와 같은 책에 만들 수 없음", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "app-docs-design-"));
  assert.throws(() => scaffold(dir, { product: "Demo", kinds: ["design", "handover"], langs: ["ko"] }), /단독/);
  assert.equal(fs.existsSync(path.join(dir, "book.yml")), false);
});
