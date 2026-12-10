#!/usr/bin/env node
// 공용 파일 정본(shared/) → 각 스킬 안 사본으로 복사. --check 면 다른 사본만 알리고 실패(exit 1).
// Copies canonical shared files (shared/) into each skill. With --check, only reports copies that differ.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function loadManifest(root = ROOT) {
  return JSON.parse(fs.readFileSync(path.join(root, "shared", "manifest.json"), "utf8")).files;
}

// 정본과 다른(또는 없는) 사본 목록 · copies that are missing or differ from the canonical file
export function staleCopies(root = ROOT) {
  const out = [];
  for (const [name, targets] of Object.entries(loadManifest(root))) {
    const src = fs.readFileSync(path.join(root, "shared", name));
    for (const t of targets) {
      const f = path.join(root, t);
      if (!fs.existsSync(f) || !fs.readFileSync(f).equals(src)) out.push({ name, target: t });
    }
  }
  return out;
}

function main() {
  const check = process.argv.includes("--check");
  const stale = staleCopies();
  if (check) {
    for (const s of stale) console.error(`✖ ${s.target} ≠ shared/${s.name}`);
    if (stale.length) process.exit(1);
    console.log("✔ 공용 파일 사본 모두 같음 · all shared copies match");
    return;
  }
  for (const s of stale) {
    const f = path.join(ROOT, s.target);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.copyFileSync(path.join(ROOT, "shared", s.name), f);
    console.log(`→ ${s.target}`);
  }
  console.log(`✔ ${stale.length}개 갱신 · ${stale.length} updated`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
