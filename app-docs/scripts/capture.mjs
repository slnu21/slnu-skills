#!/usr/bin/env node
// 웹 기반 화면 캡처 (Chrome/Edge 헤드리스 + CDP). 데스크톱 앱은 capture-window.ps1 등 OS 캡처를 씀.
//   node capture.mjs <원본 폴더> [--only id1,id2] [--lang ko] [--chrome <경로>] [--show]
// screens/<id>.yml 의 capture 항목대로 화면을 띄워 찍고,
//   이미지          → screens/<image>
//   영역 좌표(px)   → screens/<id>.capture.json   (yml 은 고치지 않음 — 빌더가 두 파일을 합쳐 읽음)
//
// screens/<id>.yml 예:
//   image: tasks-list.webp
//   caption: 할 일 목록 — 샘플 데이터 「디자인팀 보드」
//   capture:
//     url: ../app/index.html        # yml 기준 상대 경로 · http(s) 주소 · "/경로"(book.yml capture.base_url 기준)
//     viewport: [1280, 760]
//     scale: 1                      # 2 로 찍으면 선명(좌표는 자동 환산)
//     wait: 300                     # 불러온 뒤 기다릴 ms
//     steps:                        # 화면 상태 만들기
//       - click: "#newBtn"
//       - type: { selector: ".search", text: "#디자인" }
//       - waitFor: ".modal-bg.open"
//     clip: ".modal"                # (선택) 이 요소 둘레만 찍기
//   regions:
//     - { n: 1, selector: "[data-doc=boards]", label: 보드 목록 }
//     - { n: 2, text: "새 할 일", label: 새 할 일 버튼 }    # 글자로 요소 찾기
//     - { n: 3, rect: [10, 20, 100, 40] }                  # 직접 좌표(이미지 px)
import fs from "node:fs";
import path from "node:path";
import { loadBook, readYaml, BuildError } from "./lib/config.mjs";
import { launch, openPage, sleep, fileUrl } from "./lib/cdp.mjs";

function parseArgs(argv) {
  const a = { _: [], only: null, lang: null, chrome: null, show: false };
  for (let i = 0; i < argv.length; i++) {
    const v = argv[i];
    if (v === "--only") a.only = argv[++i].split(",").map((s) => s.trim());
    else if (v === "--lang") a.lang = argv[++i];
    else if (v === "--chrome") a.chrome = argv[++i];
    else if (v === "--show") a.show = true;
    else a._.push(v);
  }
  return a;
}

function resolveUrl(u, ymlDir, book) {
  if (/^(https?|file):/i.test(u)) return u;
  if (u.startsWith("/") && book.capture && book.capture.base_url) return book.capture.base_url.replace(/\/$/, "") + u;
  const [p, hash] = u.split("#");
  return fileUrl(path.resolve(ymlDir, p)) + (hash !== undefined ? "#" + hash : "");
}

const FIND_BY_TEXT = `(text) => {
  let best = null;
  for (const e of document.querySelectorAll("body *")) {
    const t = (e.innerText || e.value || e.getAttribute("placeholder") || "").trim();
    if (t !== text && !(e.value === text)) continue;
    const b = e.getBoundingClientRect();
    if (!b.width || !b.height) continue;
    if (!best || b.width * b.height < best.area) best = { area: b.width * b.height, r: [b.x, b.y, b.width, b.height] };
  }
  return best && best.r;
}`;

async function runSteps(page, steps) {
  for (const st of steps || []) {
    const [k, v] = Object.entries(st)[0];
    if (k === "click") await page.click(v);
    else if (k === "hover") await page.hover(v);
    else if (k === "type") await page.type(v.selector, String(v.text));
    else if (k === "key") await page.key(String(v));
    else if (k === "wait") await sleep(+v);
    else if (k === "waitFor") await page.waitFor(v);
    else if (k === "eval") await page.eval(String(v));
    else if (k === "scroll") await page.eval(`document.querySelector(${JSON.stringify(v)}).scrollIntoView({block:"start"})`);
    else throw new Error(`알 수 없는 단계: ${k}`);
    await sleep(80);
  }
}

export async function captureOne(conn, file, book, log = console.log) {
  const def = readYaml(file);
  const id = path.basename(file, ".yml");
  const cap = def.capture;
  if (!cap) return { id, skipped: "capture 항목 없음(직접 넣은 이미지)" };
  if (!def.image) throw new BuildError(`${id}: image 항목 필요`);
  const [w, h] = cap.viewport || [1280, 800];
  const scale = +cap.scale || 1;
  const page = await openPage(conn, { width: w, height: h, scale });
  try {
    const url = resolveUrl(cap.url, path.dirname(file), book);
    await page.goto(url);
    await page.eval("document.fonts ? document.fonts.ready.then(() => true) : true");
    if (cap.wait) await sleep(+cap.wait);
    await runSteps(page, cap.steps);
    await sleep(150);
    let clip = null;
    if (cap.clip) {
      const [r] = await page.rects([cap.clip]);
      if (!r) throw new Error(`clip 요소 없음: ${cap.clip}`);
      const m = cap.clip_margin ?? 16;
      clip = { x: Math.max(0, r[0] - m), y: Math.max(0, r[1] - m), width: Math.min(w, r[2] + 2 * m), height: Math.min(h, r[3] + 2 * m) };
    }
    const regions = [];
    for (const [k, rg] of (def.regions || []).entries()) {
      const n = rg.n ?? k + 1;
      let r = null;
      if (rg.selector) [r] = await page.rects([rg.selector]);
      else if (rg.text) r = await page.eval(`(${FIND_BY_TEXT})(${JSON.stringify(String(rg.text))})`);
      else if (rg.rect) { regions.push({ n, rect: rg.rect }); continue; }
      if (!r) { log(`  ! ${id} 영역 ${n}: 요소를 찾지 못함 (${rg.selector || rg.text})`); continue; }
      const pad = rg.pad ?? 4;
      let [x, y, rw, rh] = [r[0] - pad, r[1] - pad, r[2] + 2 * pad, r[3] + 2 * pad];
      if (clip) { x -= clip.x; y -= clip.y; }
      regions.push({ n, rect: [x, y, rw, rh].map((v) => Math.round(v * scale)) });
    }
    const format = (cap.format || path.extname(def.image).slice(1) || "png").replace("jpg", "jpeg");
    const buf = await page.screenshot({ format, quality: cap.quality || (format === "png" ? undefined : 90), clip });
    const imgPath = path.resolve(path.dirname(file), def.image);
    fs.mkdirSync(path.dirname(imgPath), { recursive: true });
    fs.writeFileSync(imgPath, buf);
    const size = clip ? [Math.round(clip.width * scale), Math.round(clip.height * scale)] : [w * scale, h * scale];
    const out = { image: def.image, size, regions, url, at: new Date().toISOString().slice(0, 10) };
    fs.writeFileSync(path.join(path.dirname(file), `${id}.capture.json`), JSON.stringify(out, null, 2) + "\n");
    if (page.logs.length) log(`  ! ${id} 페이지 콘솔 오류 ${page.logs.length}건: ${page.logs[0].text}`);
    return { id, image: imgPath, bytes: buf.length, regions: regions.length, logs: page.logs };
  } finally {
    await conn.send("Target.closeTarget", { targetId: page.targetId }).catch(() => {});
  }
}

export async function main(argv) {
  const a = parseArgs(argv);
  if (a._.length !== 1) { console.log("사용법: node capture.mjs <원본 폴더> [--only id1,id2] [--lang ko] [--chrome 경로] [--show]"); return 2; }
  const bookDir = path.resolve(a._[0]);
  const book = loadBook(bookDir);
  const dirs = [path.join(bookDir, "screens")];
  for (const l of a.lang ? [a.lang] : book.languages) dirs.push(path.join(bookDir, "screens", l));
  const files = dirs.filter((d) => fs.existsSync(d)).flatMap((d) => fs.readdirSync(d).filter((f) => f.endsWith(".yml")).map((f) => path.join(d, f)))
    .filter((f) => !a.only || a.only.includes(path.basename(f, ".yml")));
  if (!files.length) { console.log("캡처할 화면 정의(screens/*.yml) 없음"); return 0; }
  const conn = await launch({ browser: a.chrome, headless: !a.show });
  let fail = 0;
  try {
    for (const f of files) {
      try {
        const r = await captureOne(conn, f, book);
        console.log(r.skipped ? `- ${r.id}: 건너뜀 — ${r.skipped}` : `✔ ${r.id}: ${path.relative(bookDir, r.image)} (${Math.round(r.bytes / 1024)} KB, 영역 ${r.regions})`);
      } catch (e) { fail++; console.error(`✖ ${path.basename(f)}: ${e.message}`); }
    }
  } finally { await conn.close(); }
  return fail ? 1 : 0;
}

if (process.argv[1] && process.argv[1].endsWith("capture.mjs")) main(process.argv.slice(2)).then((c) => process.exit(c));
