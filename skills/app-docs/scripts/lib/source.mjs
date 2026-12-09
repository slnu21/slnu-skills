// 원본 폴더 읽기 → 책 트리(파트 › 섹션 › 페이지).
//   <book>/<kind>/<lang>/
//     NN-<part>/            파트 폴더 — _part.yml 의 title (없으면 폴더 이름)
//       NN-<page>.md        페이지
//       NN-<section>/       섹션 폴더 — index.md(개요) + 하위 페이지 md
// 순서는 이름 앞 숫자(NN-) 기준. 4단계 이상(섹션 안의 폴더)은 오류.
import fs from "node:fs";
import path from "node:path";
import { yaml } from "./deps.mjs";
import { BuildError, readYaml, loc } from "./config.mjs";

const ID_RE = /^[a-z0-9][a-z0-9-]*$/;

export function splitFrontmatter(text) {
  const src = String(text).replace(/^﻿/, "");
  const m = src.match(/^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/);
  if (!m) return { data: {}, body: src, bodyLine: 1 };
  let data;
  try { data = yaml.load(m[1]) || {}; } catch (e) { throw new BuildError("frontmatter YAML 오류: " + e.message.split("\n")[0]); }
  return { data, body: src.slice(m[0].length), bodyLine: m[0].split("\n").length };
}

export function slugOfName(name) {
  return name.replace(/\.md$/i, "").replace(/^\d+[-_.\s]*/, "").toLowerCase();
}

function sorted(dir) {
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter((d) => !d.name.startsWith(".") && !d.name.startsWith("_"))
    .sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
}

function readPage(file, ctx) {
  const { data, body, bodyLine } = splitFrontmatter(fs.readFileSync(file, "utf8"));
  const isIndex = path.basename(file).toLowerCase() === "index.md";
  const id = String(data.id || slugOfName(isIndex ? path.basename(path.dirname(file)) : path.basename(file)));
  const title = loc(data.title, ctx.lang);
  return {
    id, title, file, rel: path.relative(ctx.root, file).replace(/\\/g, "/"),
    summary: loc(data.summary, ctx.lang) || null,
    audience: data.audience || null,
    sources: Array.isArray(data.sources) ? data.sources.map(String) : data.sources ? [String(data.sources)] : [],
    type: data.type || "page",
    body, bodyLine, data
  };
}

// kind: "manual" | "handover"  → { parts: [{ title, items: [page | { section: page, pages: [page] }] }], pages: Map(id → page), order: [id] }
export function readBookTree(bookDir, kind, lang) {
  const root = path.join(bookDir, kind, lang);
  if (!fs.existsSync(root)) throw new BuildError(`원본 폴더 없음: ${root}`);
  const ctx = { root, lang };
  const errors = [];
  const pages = new Map();
  const parts = [];
  const order = [];
  function add(p, extra) {
    Object.assign(p, extra);
    if (!p.title) errors.push(`${p.rel}: title 필요`);
    if (!ID_RE.test(p.id)) errors.push(`${p.rel}: id 는 영문 소문자 · 숫자 · - 만 — "${p.id}"`);
    if (pages.has(p.id)) errors.push(`${p.rel}: id 중복 "${p.id}" (${pages.get(p.id).rel})`);
    pages.set(p.id, p); order.push(p.id);
  }
  for (const pd of sorted(root)) {
    if (!pd.isDirectory()) { if (/\.md$/i.test(pd.name)) errors.push(`${pd.name}: 페이지는 파트 폴더 안에 둠`); continue; }
    const pdir = path.join(root, pd.name);
    const meta = fs.existsSync(path.join(pdir, "_part.yml")) ? readYaml(path.join(pdir, "_part.yml")) : {};
    const part = { id: slugOfName(pd.name), title: loc(meta.title, lang) || slugOfName(pd.name), items: [] };
    parts.push(part);
    for (const e of sorted(pdir)) {
      const full = path.join(pdir, e.name);
      if (e.isFile() && /\.md$/i.test(e.name)) {
        const p = readPage(full, ctx); add(p, { part: part.title, partId: part.id, section: null, depth: 2 });
        part.items.push(p);
      } else if (e.isDirectory()) {
        const idx = path.join(full, "index.md");
        if (!fs.existsSync(idx)) { errors.push(`${path.relative(root, full)}: 섹션 폴더에 index.md(개요) 필요`); continue; }
        const sec = readPage(idx, ctx); add(sec, { part: part.title, partId: part.id, section: null, depth: 2, isSection: true });
        const item = { section: sec, pages: [] };
        for (const c of sorted(full)) {
          const cf = path.join(full, c.name);
          if (c.isDirectory()) { errors.push(`${path.relative(root, cf)}: 3단계(파트 › 섹션 › 페이지)까지만 — 섹션을 나누어 주세요`); continue; }
          if (!/\.md$/i.test(c.name) || c.name.toLowerCase() === "index.md") continue;
          const p = readPage(cf, ctx); add(p, { part: part.title, partId: part.id, section: sec.id, depth: 3 });
          item.pages.push(p);
        }
        part.items.push(item);
      }
    }
    if (!part.items.length) errors.push(`${pd.name}: 빈 파트`);
  }
  if (!pages.size) errors.push(`${root}: 페이지 없음`);
  if (errors.length) throw new BuildError(`원본 구조 오류 (${kind}/${lang})`, errors);
  return { root, parts, pages, order };
}
