// 용어 정본 glossary.md 읽기. 두 책 · 두 언어가 함께 쓰는 단일 원본.
//
//   ## 보드 {#board}
//   - en: board
//   - aliases: 보드 목록, 보드들        (본문에서 같은 용어로 알아볼 다른 표기)
//   - audience: all                    (all · user · ops · dev — dev 는 설명서에 실리지 않음)
//   - auto: false                      (본문 자동 연결 제외 — 흔하거나 뜻이 갈리는 말)
//   - def_en: A unit that groups tasks.
//   - aliases_en: boards
//
//   할 일을 묶는 단위. 팀이나 프로젝트마다 하나씩 만듦.
import fs from "node:fs";
import { BuildError } from "./config.mjs";

const AUDS = ["all", "user", "ops", "dev"];

function list(v) {
  if (!v) return [];
  return String(v).replace(/^\[|\]$/g, "").split(/\s*,\s*/).map((s) => s.trim()).filter(Boolean);
}

function plain(s) {
  return s.replace(/`([^`]*)`/g, "$1").replace(/\*\*([^*]*)\*\*/g, "$1").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\s+/g, " ").trim();
}

export function parseGlossary(text, file = "glossary.md") {
  const lines = String(text).replace(/^﻿/, "").split(/\r?\n/);
  const out = [];
  const errors = [];
  let cur = null, inFields = false;
  const finish = () => {
    if (!cur) return;
    cur.def = plain(cur.defLines.join(" "));
    delete cur.defLines;
    if (!cur.def) errors.push(`${file}:${cur.line} 「${cur.term}」 정의 없음`);
    out.push(cur);
  };
  lines.forEach((line, i) => {
    const h = line.match(/^##\s+(.+?)\s*(?:\{#([a-z0-9-]+)\})?\s*$/);
    if (h) {
      finish();
      if (!h[2]) errors.push(`${file}:${i + 1} 「${h[1]}」 에 {#id} 필요 (영문 소문자 · 숫자 · -)`);
      cur = { id: h[2] || "", term: h[1].trim(), en: "", aliases: [], audience: "all", auto: true, defEn: "", aliasesEn: [], defLines: [], line: i + 1 };
      inFields = true;
      return;
    }
    if (!cur) return;
    const f = inFields && line.match(/^\s*[-*]\s+([a-z_]+)\s*:\s*(.*)$/);
    if (f) {
      const [, k, v] = f;
      if (k === "en") cur.en = v.trim();
      else if (k === "aliases") cur.aliases = list(v);
      else if (k === "audience") cur.audience = v.trim();
      else if (k === "auto") cur.auto = !/^(false|no|0)$/i.test(v.trim());
      else if (k === "def_en") cur.defEn = plain(v);
      else if (k === "aliases_en") cur.aliasesEn = list(v);
      else errors.push(`${file}:${i + 1} 알 수 없는 항목 "${k}"`);
      return;
    }
    if (line.trim()) { inFields = false; cur.defLines.push(line.trim()); }
  });
  finish();
  const ids = new Set();
  for (const g of out) {
    if (!AUDS.includes(g.audience)) errors.push(`${file}:${g.line} audience 는 ${AUDS.join(" · ")} 중 하나 — "${g.audience}"`);
    if (g.id && ids.has(g.id)) errors.push(`${file}:${g.line} id 중복 "${g.id}"`);
    ids.add(g.id);
  }
  if (errors.length) throw new BuildError("용어 사전 오류", errors);
  return out;
}

export function readGlossary(file) {
  if (!fs.existsSync(file)) return [];
  return parseGlossary(fs.readFileSync(file, "utf8"), file);
}

// 책 · 언어에 맞게 고름: 설명서는 dev 용어 제외. 영어판은 영어 표제어 · 정의(없으면 경고 후 한국어)
export function glossaryFor(all, { kind, lang }) {
  const warnings = [];
  const items = all
    .filter((g) => kind === "handover" || g.audience !== "dev")
    .map((g) => {
      if (lang === "en") {
        if (!g.en) warnings.push(`용어 「${g.term}」: 영어 표제어(en) 없음`);
        if (!g.defEn) warnings.push(`용어 「${g.term}」: 영어 정의(def_en) 없음 — 한국어 정의로 대신함`);
        return { id: g.id, term: g.en || g.term, alt: g.term, aliases: g.aliasesEn, aud: g.audience, auto: g.auto, def: g.defEn || g.def };
      }
      return { id: g.id, term: g.term, alt: g.en, aliases: g.aliases, aud: g.audience, auto: g.auto, def: g.def };
    });
  return { items, warnings };
}
