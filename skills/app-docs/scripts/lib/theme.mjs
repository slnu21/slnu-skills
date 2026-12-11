// 테마 토큰 → CSS 변수 · 글꼴 내장 · 명암비 검사.
import fs from "node:fs";
import path from "node:path";
import { ASSETS } from "./config.mjs";

// ── 색 · 명암비 (WCAG 2) ──
export function parseColor(c) {
  const s = String(c || "").trim();
  let m = s.match(/^#([0-9a-f]{3})$/i);
  if (m) return m[1].split("").map((h) => parseInt(h + h, 16));
  m = s.match(/^#([0-9a-f]{6})(?:[0-9a-f]{2})?$/i);
  if (m) return [0, 2, 4].map((k) => parseInt(m[1].slice(k, k + 2), 16));
  m = s.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i);
  if (m) return [+m[1], +m[2], +m[3]];
  return null;
}

function luminance([r, g, b]) {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

export function contrast(a, b) {
  const ca = parseColor(a), cb = parseColor(b);
  if (!ca || !cb) return null;
  const la = luminance(ca), lb = luminance(cb);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

// [앞, 뒤, 최소, 설명]
const PAIRS = [
  ["ink", "bg", 4.5, "본문 글자"], ["ink-2", "bg", 4.5, "보조 글자"], ["ink-3", "bg", 3, "흐린 글자"],
  ["brand", "bg", 4.5, "링크"], ["on-brand", "brand", 3, "로고 글자(on-brand)"], ["on-mark", "mark", 3, "번호 원 글자(on-mark)"],
  ["on-table-head", "table-head", 4.5, "표 머리 글자(on-table-head)"]   // 둘 다 정했을 때만 검사
];

export function checkContrast(theme) {
  const out = [];
  for (const [mode, colors] of [["light", theme.color || {}], ["dark", { ...(theme.color || {}), ...(theme.dark || {}) }]]) {
    for (const [fg, bg, min, what] of PAIRS) {
      const a = fg.startsWith("#") ? fg : colors[fg], b = colors[bg];
      const r = contrast(a, b);
      if (r !== null && r < min) out.push(`명암비 부족(${mode}) — ${what}: ${fg} 대 ${bg} = ${r.toFixed(2)} (최소 ${min})`);
    }
  }
  return out;
}

// ── 글꼴 ──
const FORMAT = { ".woff2": "woff2", ".woff": "woff", ".ttf": "truetype", ".otf": "opentype" };
let PRETENDARD = null;

export function pretendardChunks() {
  if (PRETENDARD) return PRETENDARD;
  const dir = path.join(ASSETS, "fonts", "pretendard");
  const css = fs.readFileSync(path.join(dir, "subset.css"), "utf8");
  PRETENDARD = [...css.matchAll(/src:\s*url\(([^)]+)\)[^;]*;\s*unicode-range:\s*([^;]+);/g)].map((m) => {
    const file = path.join(dir, path.basename(m[1].replace(/['"]/g, "")));
    const ranges = m[2].split(",").map((r) => {
      const [a, b] = r.trim().replace(/^U\+/i, "").split("-");
      return [parseInt(a, 16), parseInt(b || a, 16)];
    });
    return { file, ranges, unicodeRange: m[2].trim() };
  });
  return PRETENDARD;
}

export function usedCodepoints(text) {
  const set = new Set();
  for (const ch of text) set.add(ch.codePointAt(0));
  return set;
}

export function selectChunks(chunks, codepoints) {
  return chunks.filter((c) => {
    for (const cp of codepoints) for (const [a, b] of c.ranges) if (cp >= a && cp <= b) return true;
    return false;
  });
}

const GENERIC = /^(serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-monospace|ui-sans-serif|ui-serif|-apple-system|BlinkMacSystemFont)$/;

// 글꼴 이름 목록에 따옴표: 일반 계열(sans-serif 등)과 이미 따옴표 친 이름은 그대로
export function quoteFamily(f) {
  return String(f).split(",").map((s) => s.trim()).filter(Boolean)
    .map((s) => (GENERIC.test(s) || /^['"]/.test(s) ? s : `"${s}"`)).join(", ");
}

// 반환: { css, notes: [경고 · 안내], bytes, families: { body, heading, mono } }
export function buildFonts(theme, textForSubset, assets) {
  const fonts = theme.font || {};
  const notes = [];
  let css = "";
  let bytes = 0;
  const families = {};
  const done = new Set();
  for (const role of ["body", "heading", "mono"]) {
    const f = fonts[role] || (role === "heading" ? fonts.body : null);
    if (!f) continue;
    families[role] = f.family;
    const key = `${f.source}:${f.family}:${(f.files || []).join("|")}`;
    if (done.has(key)) continue;
    done.add(key);
    if (f.source === "pretendard") {
      const chunks = selectChunks(pretendardChunks(), usedCodepoints(textForSubset));
      for (const c of chunks) {
        const buf = fs.readFileSync(c.file);
        bytes += buf.length;
        const src = assets.add({ buf, ext: ".woff2", mime: "font/woff2", bytes: buf.length, file: c.file });
        css += `@font-face{font-family:"${f.family}";font-style:normal;font-display:swap;font-weight:45 920;src:url(${src}) format("woff2");unicode-range:${c.unicodeRange};}\n`;
      }
      notes.push(`글꼴: Pretendard 조각 ${chunks.length}개 내장 (${(bytes / 1024).toFixed(0)} KB, 쓴 글자만)`);
    } else if (f.source === "file") {
      const files = (f.files || []).map((x) => (typeof x === "string" ? { path: x } : x));
      if (!files.length) notes.push(`글꼴 ${role}: source=file 인데 files 없음`);
      if (!f.license) notes.push(`글꼴 「${f.family}」: license 항목 없음 — 웹 문서 내장(임베딩)이 허용되는 라이선스인지 확인 필요`);
      for (const file of files) {
        const p = file.path;
        if (!fs.existsSync(p)) { notes.push(`글꼴 파일 없음: ${p}`); continue; }
        const ext = path.extname(p).toLowerCase();
        if (!FORMAT[ext]) { notes.push(`지원하지 않는 글꼴 형식: ${p}`); continue; }
        const buf = fs.readFileSync(p);
        bytes += buf.length;
        const src = assets.add({ buf, ext, mime: ext === ".woff2" ? "font/woff2" : ext === ".woff" ? "font/woff" : ext === ".otf" ? "font/otf" : "font/ttf", bytes: buf.length, file: p });
        css += `@font-face{font-family:"${f.family}";font-style:${file.style || "normal"};font-display:swap;font-weight:${file.weight || f.weight || "100 900"};src:url(${src}) format("${FORMAT[ext]}");}\n`;
      }
      if (bytes > 3 * 1024 * 1024) notes.push(`글꼴 파일이 큼(${(bytes / 1048576).toFixed(1)} MB) — woff2 · 글자 줄이기(subset) 권장`);
    } else if (f.source === "url") {
      css = `@import url("${f.url}");\n` + css;
      notes.push(`글꼴 「${f.family}」: 외부 주소(url) — 오프라인 · 앱 내장 환경에서는 대체 글꼴로 보임`);
    }
  }
  return { css, notes, bytes, families };
}

// ── CSS 변수 ──
export function themeVars(theme, families) {
  const fb = theme.font && theme.font.fallback ? theme.font.fallback : "sans-serif";
  const body = `${quoteFamily(families.body || "sans-serif")}, ${fb}`;
  const heading = families.heading ? `${quoteFamily(families.heading)}, ${fb}` : "var(--font)";
  const mono = quoteFamily(families.mono || "monospace");
  const vars = (obj) => Object.entries(obj || {}).filter(([, v]) => v != null).map(([k, v]) => `--${k}:${v}`).join(";");
  const size = theme.size || {};
  let css = `:root{${vars(theme.color)};--font:${body};--font-heading:${heading};--mono:${mono};` +
    `--base:${size.base || "16px"};--radius:${size.radius || "12px"};--content-max:${size["content-width"] || "900px"};` +
    `--sidebar-w:${size["sidebar-width"] || "290px"};--toc-w:${size["toc-width"] || "256px"}}\n`;
  css += `[data-theme="dark"]{${vars(theme.dark)}}\n`;
  if (theme.css) css += String(theme.css) + "\n";   // 마지막 탈출구: 원하는 CSS 를 그대로 덧붙임
  return css;
}
