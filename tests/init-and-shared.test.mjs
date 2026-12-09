import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { scaffold } from "../skills/app-docs/scripts/init.mjs";
import { buildBook } from "../skills/app-docs/scripts/lib/build-book.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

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

test("공용 문체 지침: slide-deck 사본과 같음", { skip: !fs.existsSync(path.join(ROOT, "skills", "slide-deck", "references", "writing-style.md")) && "slide-deck 아직 없음" }, () => {
  const a = fs.readFileSync(path.join(ROOT, "skills", "app-docs", "references", "writing-style.md"), "utf8");
  const b = fs.readFileSync(path.join(ROOT, "skills", "slide-deck", "references", "writing-style.md"), "utf8");
  assert.equal(a, b);
});
