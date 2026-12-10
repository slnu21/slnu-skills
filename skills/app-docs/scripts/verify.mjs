#!/usr/bin/env node
// 결과물 점검 — 빌드한 HTML 을 실제 브라우저로 열어 모든 페이지를 여러 폭에서 확인.
//   node verify.mjs <결과.html> [--widths 1920,1280,1024,800,390] [--shots <폴더>] [--theme light|dark] [--viewport-only] [--chrome 경로] [--json]
// 검사: 가로 넘침 · 화면 밖으로 나간 요소 · 떠 있는 요소 · 깨진 이미지(지연 로딩 포함) · 없는 내부 링크 · 콘솔 오류 ·
//       번호 원 겹침 · 상단 막대 요소 겹침 · 빈 페이지. --shots 를 주면 <폴더>/<html 이름>/<폭>-<페이지>.png 로
//       페이지 전체 높이 사진을 남김(눈으로 확인용). 번호 원이 화면 글자를 가리는지는 사진으로 직접 봄.
import fs from "node:fs";
import path from "node:path";
import { launch, openPage, sleep, fileUrl } from "./lib/cdp.mjs";

const AUDIT = `(async () => {
  const out = [];
  const vw = document.documentElement.clientWidth;
  const art = [...document.querySelectorAll("article.page")].find(a => !a.hidden);
  if (!art) return [{ kind: "no-page", msg: "보이는 페이지 없음" }];
  // 지연 로딩 이미지도 실제로 불러와 확인
  await Promise.all([...art.querySelectorAll("img")].map(i => { i.loading = "eager"; return i.decode().catch(() => {}); }));
  // 본문 흐름에서 빠져 떠 있는 요소(겹쳐 그려짐) — 그림 위 겹침 · 도구 막대 · 앵커는 정상
  for (const e of art.querySelectorAll("*")) {
    const pos = getComputedStyle(e).position;
    if ((pos === "absolute" || pos === "fixed") && !e.closest(".shot, figure, .gl-tools, .hash, .cards, svg") && e.getClientRects().length) {
      out.push({ kind: "float", msg: "본문에서 떠 있는 요소(겹침 위험): " + e.tagName.toLowerCase() + (typeof e.className === "string" && e.className ? "." + e.className.trim().split(/\\s+/).join(".") : "") });
      break;
    }
  }
  if (document.scrollingElement.scrollWidth > vw + 1) out.push({ kind: "h-overflow", msg: "가로 스크롤 생김 (" + document.scrollingElement.scrollWidth + " > " + vw + ")" });
  const vis = (e) => { const s = getComputedStyle(e); return s.display !== "none" && s.visibility !== "hidden" && e.getClientRects().length; };
  for (const e of art.querySelectorAll("*")) {
    if (!vis(e)) continue;
    if (e.closest(".table-wrap, pre, .gl-index, .diagram")) continue;   // 일부러 가로 스크롤하는 곳
    const r = e.getBoundingClientRect();
    if (r.width > 0 && r.right > vw + 1 && !["svg"].includes(e.tagName.toLowerCase())) { out.push({ kind: "offscreen", msg: "화면 밖으로 나간 요소: " + e.tagName.toLowerCase() + (e.className && typeof e.className === "string" ? "." + e.className.split(" ")[0] : "") + " (right " + Math.round(r.right) + ")" }); break; }
  }
  for (const img of art.querySelectorAll("img")) if (img.complete && !img.naturalWidth) out.push({ kind: "img", msg: "이미지 깨짐: " + (img.alt || img.src.slice(0, 40)) });
  const ids = new Set([...document.querySelectorAll("article.page")].map(a => a.dataset.page));
  for (const a of art.querySelectorAll('a[href^="#/"]')) {
    const [p, s] = decodeURIComponent(a.getAttribute("href").slice(2)).split("/");
    if (!ids.has(p)) out.push({ kind: "link", msg: "없는 페이지 링크: " + a.getAttribute("href") });
    else if (s && !document.getElementById(p + "--" + s)) out.push({ kind: "link", msg: "없는 제목 링크: " + a.getAttribute("href") });
  }
  for (const fig of art.querySelectorAll("figure.screen")) {
    const cs = [...fig.querySelectorAll(".anno circle")].map(c => c.getBoundingClientRect());
    for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) {
      const a = cs[i], b = cs[j];
      const d = Math.hypot((a.x + a.width / 2) - (b.x + b.width / 2), (a.y + a.height / 2) - (b.y + b.height / 2));
      if (d < (a.width + b.width) / 2 * 0.9) out.push({ kind: "badge", msg: fig.dataset.screen + ": 번호 원 " + (i + 1) + "·" + (j + 1) + " 겹침" });
    }
  }
  const bar = [...document.querySelectorAll(".topbar > *")].filter(vis).map(e => [e, e.getBoundingClientRect()]).filter(([, r]) => r.width);
  for (let i = 0; i < bar.length; i++) for (let j = i + 1; j < bar.length; j++) {
    const a = bar[i][1], b = bar[j][1];
    if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom && b.top < a.bottom) out.push({ kind: "topbar", msg: "상단 막대 요소 겹침: " + bar[i][0].className + " · " + bar[j][0].className });
  }
  if (art.innerText.trim().length < 20) out.push({ kind: "empty", msg: "본문이 거의 없음" });
  return out;
})()`;

// shots: 사진 폴더 · full: 페이지 전체 높이로 찍기(기본, 최대 maxHeight) · theme: light | dark
export async function verifyFile(file, { widths = [1920, 1280, 1024, 800, 390], shots = null, full = true, maxHeight = 7000, theme = "light", browser = null, log = () => {} } = {}) {
  const conn = await launch({ browser });
  const found = [];
  try {
    const page = await openPage(conn, { width: widths[0], height: 900 });
    const url = fileUrl(file) + (theme === "dark" ? "?theme=dark" : "?theme=light");
    await page.goto(url + "#/");
    await sleep(300);
    const ids = await page.eval(`[...document.querySelectorAll("article.page")].map(a => a.dataset.page)`);
    for (const w of widths) {
      await page.viewport(w, 900, 1);
      for (const id of ids) {
        await page.eval(`location.hash = "#/${id}"`);
        await sleep(120);
        const issues = await page.eval(AUDIT);
        for (const it of issues) found.push({ width: w, page: id, ...it });
        if (shots) {
          fs.mkdirSync(shots, { recursive: true });
          if (full) {
            const hgt = Math.min(maxHeight, await page.eval("document.documentElement.scrollHeight"));
            await page.viewport(w, Math.max(900, hgt), 1);
            await page.eval("scrollTo(0, 0)"); await sleep(120);
          }
          fs.writeFileSync(path.join(shots, `${w}-${id}${theme === "dark" ? "-dark" : ""}.png`), await page.screenshot({ format: "png" }));
          if (full) await page.viewport(w, 900, 1);
        }
      }
      log(`  폭 ${w}: 페이지 ${ids.length}개 확인`);
    }
    for (const l of page.logs) found.push({ width: "-", page: "-", kind: "console", msg: `${l.type}: ${l.text}` });
    return { pages: ids.length, widths, issues: found };
  } finally { await conn.close(); }
}

function parseArgs(argv) {
  const a = { _: [], widths: null, shots: null, chrome: null, json: false, theme: "light", viewportOnly: false };
  for (let i = 0; i < argv.length; i++) {
    const v = argv[i];
    if (v === "--widths") a.widths = argv[++i].split(",").map(Number);
    else if (v === "--shots") a.shots = argv[++i];
    else if (v === "--theme") a.theme = argv[++i];
    else if (v === "--viewport-only") a.viewportOnly = true;
    else if (v === "--chrome") a.chrome = argv[++i];
    else if (v === "--json") a.json = true;
    else if (v === "--help" || v === "-h") a.help = true;
    else a._.push(v);
  }
  return a;
}

export async function main(argv) {
  const a = parseArgs(argv);
  if (!a._.length || a.help) { console.log("사용법: node verify.mjs <결과.html> [--widths 1920,1280,1024,800,390] [--shots 폴더] [--theme light|dark] [--viewport-only] [--chrome 경로] [--json]\n  사진은 <폴더>/<html 이름>/<폭>-<페이지>.png (기본: 페이지 전체 높이)"); return 2; }
  let bad = 0;
  for (const f of a._) {
    if (!fs.existsSync(f)) { console.error(`✖ 파일 없음: ${f}`); bad++; continue; }
    const r = await verifyFile(path.resolve(f), { widths: a.widths || undefined, shots: a.shots ? path.resolve(a.shots, path.basename(f, ".html")) : null, full: !a.viewportOnly, theme: a.theme, browser: a.chrome, log: a.json ? () => {} : console.log });
    if (a.json) { console.log(JSON.stringify({ file: f, ...r }, null, 2)); bad += r.issues.length; continue; }
    console.log(`${r.issues.length ? "✖" : "✔"} ${f} — 페이지 ${r.pages} × 폭 ${r.widths.join("/")} · 문제 ${r.issues.length}건`);
    const seen = new Set();
    for (const it of r.issues) {
      const key = it.kind + it.msg + it.page;
      if (seen.has(key)) continue; seen.add(key);
      console.log(`    · [${it.width}px] ${it.page}: ${it.msg}`);
    }
    bad += r.issues.length;
  }
  return bad ? 1 : 0;
}

if (process.argv[1] && process.argv[1].endsWith("verify.mjs")) main(process.argv.slice(2)).then((c) => process.exit(c));
