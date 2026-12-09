// 페이지 렌더: md 본문 → 기사 HTML 조각 + 제목 목록 + 검사 결과.
// 화면(screens/<id>.yml + 이미지) · 도식(diagrams/<id>.svg) · 본문 이미지를 여기서 읽어 넣음.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRenderer, buildAutoTerms, escapeHtml } from "./markdown.mjs";
import { readYaml, loc } from "./config.mjs";
import { readImage, dataUri } from "./images.mjs";
import { normalizeBox, placeBadges } from "./anno-layout.mjs";

// 이미지 · 폰트를 단일 파일(data URI) 또는 분리 출력(assets/ 파일)으로
export class AssetStore {
  constructor(mode) { this.mode = mode; this.files = new Map(); this.bytes = 0; }
  add(img) {
    this.bytes += img.bytes;
    if (this.mode !== "split") return dataUri(img);
    const hash = crypto.createHash("sha1").update(img.buf).digest("hex").slice(0, 12);
    const name = `assets/${hash}${img.ext}`;
    this.files.set(name, img.buf);
    return name;
  }
}

// 언어별 덮어쓰기: <dir>/<lang>/<name> 이 있으면 그것, 없으면 <dir>/<name>
function langFile(bookDir, sub, lang, name) {
  const a = path.join(bookDir, sub, lang, name);
  if (fs.existsSync(a)) return a;
  const b = path.join(bookDir, sub, name);
  return fs.existsSync(b) ? b : null;
}

export function loadScreen(bookDir, lang, id) {
  const yml = langFile(bookDir, "screens", lang, `${id}.yml`);
  if (!yml) return { error: `화면 정의 없음: screens/${id}.yml` };
  const def = readYaml(yml);
  const imgPath = def.image ? path.resolve(path.dirname(yml), def.image) : null;
  if (!imgPath || !fs.existsSync(imgPath)) return { error: `화면 이미지 없음: ${def.image || "(image 항목 없음)"} — screens/${id}.yml` };
  const img = readImage(imgPath);
  if (!img.size) return { error: `이미지 크기를 읽을 수 없음: ${imgPath}` };
  // 좌표: yml 의 rect(직접 지정)가 우선, 없으면 캡처 도구가 남긴 <id>.capture.json
  const capFile = path.join(path.dirname(yml), `${id}.capture.json`);
  const cap = fs.existsSync(capFile) ? JSON.parse(fs.readFileSync(capFile, "utf8")) : null;
  const capRect = new Map(((cap && cap.regions) || []).map((r) => [r.n, r.rect]));
  const missing = [];
  const regions = (def.regions || []).map((r, k) => {
    const n = r.n ?? k + 1;
    const rect = Array.isArray(r.rect) ? r.rect : capRect.get(n) || (r.x != null ? [r.x, r.y, r.w, r.h] : null);
    if (!rect) { missing.push(n); return null; }
    return { n, x: +rect[0], y: +rect[1], w: +rect[2], h: +rect[3], at: r.at, label: loc(r.label, lang) };
  }).filter(Boolean);
  if (missing.length) return { error: `화면 ${id}: 영역 ${missing.join(", ")}번 좌표 없음 — 캡처(capture.mjs)를 돌리거나 rect 지정` };
  if (cap && cap.size && (cap.size[0] !== img.size.w || cap.size[1] !== img.size.h)) return { error: `화면 ${id}: 이미지 크기(${img.size.w}×${img.size.h})가 캡처 기록(${cap.size.join("×")})과 다름 — 다시 캡처` };
  // 표시 배율: yml display_scale → 캡처 기록 scale → capture.scale → 1
  const scale = +(def.display_scale || (cap && cap.scale) || (def.capture && def.capture.scale) || 1);
  return { def, img, regions, file: yml, scale };
}

// SVG 안의 id 가 다른 도식과 겹치지 않게 접두어를 붙임
export function prefixSvgIds(svg, prefix) {
  const ids = [...svg.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  let out = svg;
  for (const id of ids) {
    const esc = id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp(`(\\sid=")${esc}(")`, "g"), `$1${prefix}-${id}$2`)
      .replace(new RegExp(`url\\(#${esc}\\)`, "g"), `url(#${prefix}-${id})`)
      .replace(new RegExp(`(href=")#${esc}(")`, "g"), `$1#${prefix}-${id}$2`);
  }
  return out;
}

const ROLES = ["ui", "logic", "data", "ops", "ext"];

export function prepareSvg(raw, prefix) {
  let svg = raw.replace(/<\?xml[\s\S]*?\?>/, "").replace(/<!DOCTYPE[\s\S]*?>/i, "").replace(/<!--[\s\S]*?-->/g, "").trim();
  svg = prefixSvgIds(svg, prefix);
  svg = svg.replace(/<svg\b([^>]*)>/, (m, attrs) => {
    let a = attrs.replace(/\s(width|height)="[^"]*"/g, "");
    if (/\sclass="/.test(a)) a = a.replace(/\sclass="([^"]*)"/, ' class="dg $1"');
    else a += ' class="dg"';
    if (!/\srole=/.test(a)) a += ' role="img"';
    return `<svg${a}>`;
  });
  const roles = ROLES.filter((r) => new RegExp(`class="[^"]*\\bnode\\b[^"]*\\b${r}\\b|class="[^"]*\\b${r}\\b[^"]*\\bnode\\b`).test(svg));
  const steps = [...new Set([...svg.matchAll(/data-step="(\d+)"/g)].map((m) => +m[1]))];
  const hasEdge = /class="[^"]*\bedge\b/.test(svg);
  return { svg, roles, steps, hasEdge };
}

export function renderBook(ctx) {
  const md = createRenderer();
  const autoTerms = buildAutoTerms(ctx.terms);
  const termIndex = new Map();
  for (const t of ctx.terms) {
    termIndex.set(t.id, t);
    for (const n of [t.term, ...(t.aliases || [])]) if (n) termIndex.set(n.toLowerCase(), t);
  }
  const results = new Map();
  for (const id of ctx.tree.order) {
    const page = ctx.tree.pages.get(id);
    results.set(id, renderPage(md, page, ctx, autoTerms, termIndex));
  }
  return results;
}

function renderPage(md, page, ctx, autoTerms, termIndex) {
  const problems = [];
  const at = (map) => (map ? `${page.rel}:${page.bodyLine + map[0]}` : page.rel);
  const env = {
    page, kind: ctx.kind, lang: ctx.lang, strings: ctx.strings,
    glossaryPage: ctx.glossaryPageId, manualLink: ctx.manualLink, xbookLabel: ctx.xbookLabel,
    autoTerms: page.type === "glossary" ? [] : autoTerms,
    linkedTerms: new Set(), usedTerms: new Set(),
    findTerm: (key) => termIndex.get(key) || termIndex.get(String(key).toLowerCase()),
    headings: [], links: [], crossLinks: [], externalLinks: [], nrefs: [], figures: [],
    problems: {
      error: (msg, map) => problems.push({ level: "error", where: at(map), msg }),
      warn: (msg, map) => problems.push({ level: "warn", where: at(map), msg })
    },
    hooks: {
      containerOpen: (meta, e) => containerOpen(meta, e, ctx),
      containerClose: (meta) => containerClose(meta),
      image: (tok, e) => inlineImage(tok, e, ctx, page)
    }
  };
  let html = md.render(page.body, env);
  // 가림 표시 → 강조 span
  html = html.replace(/\[(가림|redacted): ([^\]<]{1,40})\]/g, '<span class="redacted">[$1: $2]</span>');
  // 화면 번호 수와 영역 설명 수 대조
  for (const f of env.figures) {
    if (f.kind === "screen" && f.regions) {
      const ns = f.regions.map((r) => r.n).sort((a, b) => a - b).join(",");
      const expect = Array.from({ length: f.meta.items }, (_, k) => k + 1).join(",");
      if (ns !== expect) problems.push({ level: "error", where: page.rel, msg: `화면 ${f.meta.id}: 영역 번호(${ns || "없음"})와 설명 목록 수(${f.meta.items})가 맞지 않음` });
    }
  }
  for (const r of env.nrefs) {
    const f = env.figures.find((x) => x.meta.figId === r.fig.figId);
    const max = f ? (f.kind === "screen" ? (f.regions || []).length : r.fig.items) : 0;
    if (r.n < 1 || r.n > max) problems.push({ level: "error", where: at(r.map), msg: `[#${r.n}] — ${r.fig.id} 에 ${r.n}번 없음` });
  }
  return { html, headings: env.headings, links: env.links, crossLinks: env.crossLinks, externalLinks: env.externalLinks, usedTerms: env.usedTerms, figures: env.figures, problems };
}

function containerOpen(meta, env, ctx) {
  const name = meta.name;
  if (name === "details") return `<details class="qa"><summary>${escapeHtml(meta.args.trim())}</summary>\n<div class="qa-body">\n`;
  if (name === "cards") return '<div class="cards">\n';
  if (name === "screen") {
    const s = loadScreen(ctx.bookDir, ctx.lang, meta.id);
    const fig = { kind: "screen", meta };
    env.figures.push(fig);
    if (s.error) { env.problems.error(s.error); return `<div class="screen-block"><figure class="screen missing" id="${escapeHtml(meta.figId)}"><figcaption>${escapeHtml(s.error)}</figcaption></figure>\n<div class="screen-notes">\n`; }
    fig.regions = s.regions;
    const { w, h } = s.img.size;
    const lay = screenLayout(w, h, s.scale);
    const boxes = s.regions.map((r) => normalizeBox(r, s.img.size, { minSize: Math.round(20 * lay.k) }));
    const badges = placeBadges(boxes, s.img.size, { radius: lay.r, gap: Math.round(3 * lay.k), margin: Math.round(2 * lay.k) });
    const caption = meta.caption || loc(s.def.caption, ctx.lang) || "";
    const src = ctx.assets.add(s.img);
    // 굵기 · 크기는 SVG 속성으로(인라인 style 없음 → 엄격한 CSP 에서도 그대로)
    const boxSvg = boxes.map((b, k) => {
      const p = badges[k];
      const label = b.label ? `${b.n}. ${b.label}` : String(b.n);
      return `<g class="box" data-step="${b.n}" tabindex="0" role="button" aria-label="${escapeHtml(label)}"><rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="${Math.round(4 * lay.k)}" stroke-width="${lay.sw}"/>` +
        `<circle cx="${p.cx}" cy="${p.cy}" r="${lay.r}" stroke-width="${(lay.sw * 0.7).toFixed(1)}"/><text x="${p.cx}" y="${p.cy}" font-size="${lay.fs}">${b.n}</text></g>`;
    }).join("");
    return `<div class="screen-block${lay.portrait ? " portrait" : ""}"><figure class="screen" id="${escapeHtml(meta.figId)}" data-screen="${escapeHtml(meta.id)}">` +
      `<div class="shot"><img src="${src}" width="${lay.cssW}" height="${lay.cssH}" alt="${escapeHtml(caption)}" loading="lazy" decoding="async">` +
      `<svg class="anno" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">${boxSvg}</svg></div>` +
      (caption ? `<figcaption>${escapeHtml(caption)}</figcaption>` : "") + `</figure>\n<div class="screen-notes">\n`;
  }
  if (name === "diagram") {
    const file = langFile(ctx.bookDir, "diagrams", ctx.lang, `${meta.id}.svg`);
    const fig = { kind: "diagram", meta };
    env.figures.push(fig);
    if (!file) { env.problems.error(`도식 파일 없음: diagrams/${meta.id}.svg`); return `<figure class="diagram missing" id="${escapeHtml(meta.figId)}"></figure>\n<div class="diagram-notes">\n`; }
    const d = prepareSvg(fs.readFileSync(file, "utf8"), meta.figId);
    fig.steps = d.steps;
    if (meta.items && d.steps.length && meta.items !== d.steps.length) env.problems.warn(`도식 ${meta.id}: 번호(data-step) ${d.steps.length}개, 설명 ${meta.items}개`);
    const legend = d.roles.length ? `<div class="legend">${d.roles.map((r) => `<span><i class="${r}"></i>${escapeHtml(ctx.strings.roles[r])}</span>`).join("")}${d.hasEdge ? `<span>→ ${escapeHtml(ctx.strings.roles.flow)}</span>` : ""}</div>` : "";
    return `<figure class="diagram" id="${escapeHtml(meta.figId)}" aria-label="${escapeHtml(meta.caption)}">${d.svg}${meta.caption ? `<figcaption>${escapeHtml(meta.caption)}</figcaption>` : ""}</figure>${legend}\n<div class="diagram-notes">\n`;
  }
  return "<div>\n";
}

function containerClose(meta) {
  if (meta.name === "details") return "</div></details>\n";
  if (meta.name === "screen") return "</div></div>\n";   // .screen-notes + .screen-block
  return "</div>\n";
}

// 화면 표시 크기 계산: 캡처 배율(scale)로 나눈 CSS 크기 이상으로는 키우지 않음.
// 번호 원 · 선 굵기는 「화면에 보이는 크기」 기준으로 정해 이미지 px 로 환산(k = 이미지 px / 보이는 px)
export const CONTENT_PX = 880;
export function screenLayout(w, h, scale = 1) {
  const sc = scale > 0 ? scale : 1;
  const cssW = Math.round(w / sc), cssH = Math.round(h / sc);
  const portrait = h > w * 1.15 && cssW <= 560;
  const shownW = Math.min(cssW, CONTENT_PX);
  const k = w / shownW;
  return { cssW, cssH, portrait, k, r: Math.round(12 * k), sw: +(2.5 * k).toFixed(1), fs: Math.round(13 * k) };
}

function inlineImage(tok, env, ctx, page) {
  const src = tok.attrGet("src") || "";
  const alt = tok.children ? tok.children.map((c) => c.content).join("") : tok.content;
  if (/^(https?:|data:)/i.test(src)) {
    if (/^https?:/i.test(src)) env.problems.warn(`외부 이미지는 오프라인에서 안 보임 — 파일로 넣어 주세요: ${src}`);
    return `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}">`;
  }
  const candidates = [path.resolve(path.dirname(page.file), src), path.resolve(ctx.bookDir, src), path.resolve(ctx.bookDir, "images", src)];
  const file = candidates.find((f) => fs.existsSync(f));
  if (!file) { env.problems.error(`이미지 없음: ${src}`); return `<span class="missing">[${escapeHtml(alt || src)}]</span>`; }
  const img = readImage(file);
  const size = img.size ? ` width="${img.size.w}" height="${img.size.h}"` : "";
  return `<img class="pic" src="${ctx.assets.add(img)}" alt="${escapeHtml(alt)}"${size} loading="lazy" decoding="async">`;
}
