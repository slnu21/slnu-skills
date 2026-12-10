#!/usr/bin/env node
// 웹 기반 화면 캡처 (Chrome/Edge 헤드리스 + CDP). 데스크톱 앱은 capture-window.ps1 등 OS 캡처를 씀.
//   node capture.mjs <원본 폴더> [--only id1,id2] [--lang ko] [--chrome <경로>] [--show] [--list]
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
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { loadBook, readYaml, BuildError } from "./lib/config.mjs";
import { launch, openPage, sleep, fileUrl, newContext, closeContext } from "./lib/cdp.mjs";

function parseArgs(argv) {
  const a = { _: [], only: null, lang: null, chrome: null, show: false, list: false };
  for (let i = 0; i < argv.length; i++) {
    const v = argv[i];
    if (v === "--only") a.only = argv[++i].split(",").map((s) => s.trim());
    else if (v === "--lang") a.lang = argv[++i];
    else if (v === "--chrome") a.chrome = argv[++i];
    else if (v === "--show") a.show = true;
    else if (v === "--list") a.list = true;
    else if (v === "--help" || v === "-h") a.help = true;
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

// 단계 — 각 항목은 키 하나: click · hover · type · key · wait · waitFor · eval · script · scroll · reload
//   click 뒤에는 스크롤을 원래대로 돌림(keep_scroll: true 면 그대로). scroll 은 { selector, offset } 도 가능
export const STEP_KINDS = ["click", "hover", "type", "key", "wait", "waitFor", "eval", "script", "scroll", "reload"];
async function runSteps(page, steps, baseDir) {
  for (const st of steps || []) {
    const [k, v] = Object.entries(st).find(([key]) => STEP_KINDS.includes(key)) || [];
    if (!k) throw new Error(`알 수 없는 단계: ${JSON.stringify(st)} — 쓸 수 있는 것: ${STEP_KINDS.join(", ")}`);
    if (k === "click") await page.click(v, !!st.keep_scroll);
    else if (k === "hover") await page.hover(v);
    else if (k === "type") await page.type(v.selector, String(v.text));
    else if (k === "key") await page.key(String(v));
    else if (k === "wait") await sleep(+v);
    else if (k === "waitFor") await page.waitFor(v);
    else if (k === "eval") await page.eval(String(v));
    else if (k === "script") await page.eval(readScript(v, baseDir));
    else if (k === "reload") { await page.goto(await page.eval("location.href")); }
    else if (k === "scroll") {
      const sel = typeof v === "string" ? v : v.selector, off = typeof v === "string" ? 0 : +(v.offset || 0);
      await page.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) throw new Error("scroll 대상 없음: " + ${JSON.stringify(sel)}); scrollTo(0, e.getBoundingClientRect().top + scrollY - ${off}); })()`);
    }
    await sleep(80);
  }
}

// 공용 스크립트 파일(시드 데이터 등) — yml 기준 상대 경로
function readScript(p, baseDir) {
  const f = path.resolve(baseDir, String(p));
  if (!fs.existsSync(f)) throw new Error(`스크립트 파일 없음: ${f}`);
  return fs.readFileSync(f, "utf8");
}

// init: 페이지가 뜨기 전에 실행 — 문자열(코드) 또는 .js 파일 경로, 목록 가능
function initScripts(init, baseDir) {
  return [].concat(init || []).map((x) => (/\.m?js$/i.test(String(x)) && fs.existsSync(path.resolve(baseDir, String(x))) ? readScript(x, baseDir) : String(x)));
}

// PNG → WebP/JPEG 변환 (브라우저 canvas 로 — 외부 도구 없이)
export async function convertImage(conn, pngBuf, format, quality = 0.9) {
  const page = await openPage(conn, { width: 200, height: 200 });
  try {
    const url = `data:image/png;base64,${pngBuf.toString("base64")}`;
    const out = await page.eval(`new Promise((res, rej) => { const i = new Image(); i.onload = () => { const c = document.createElement("canvas"); c.width = i.naturalWidth; c.height = i.naturalHeight; c.getContext("2d").drawImage(i, 0, 0); res(c.toDataURL("image/${format}", ${quality})); }; i.onerror = () => rej(new Error("이미지 읽기 실패")); i.src = ${JSON.stringify(url)}; })`);
    return Buffer.from(out.split(",")[1], "base64");
  } finally { await conn.send("Target.closeTarget", { targetId: page.targetId }).catch(() => {}); }
}

// 데스크톱 창 캡처 (Windows: UI Automation 으로 컨트롤 위치까지)
async function captureWindow(conn, file, def, id, log, listElements) {
  if (process.platform !== "win32") throw new Error(`${id}: 창 캡처(kind: window)는 Windows 전용 — macOS 는 screencapture -l, Linux 는 gnome-screenshot 등으로 찍고 regions 에 rect 를 직접 지정`);
  const cap = def.capture;
  const dir = path.dirname(file);
  const imgPath = path.resolve(dir, def.image);
  const ext = path.extname(imgPath).toLowerCase();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "app-docs-win-"));
  const pngPath = ext === ".png" ? imgPath : path.join(tmp, "shot.png");
  const resultPath = path.join(tmp, "result.json");
  const spec = {
    process: cap.process || null, title: cap.title || null, launch: cap.launch ? path.resolve(dir, cap.launch) : null, launchArgs: cap.launch_args || "",
    waitSec: cap.wait_sec || 8, out: pngPath, result: resultPath, pad: cap.pad ?? 4, list: !!listElements,
    regions: (def.regions || []).filter((r) => !r.rect).map((r, k) => ({ n: r.n ?? k + 1, automationId: r.automationId || r.automation_id, name: r.name, className: r.className || r.class_name, controlType: r.controlType || r.control_type }))
  };
  const specPath = path.join(tmp, "spec.json");
  fs.writeFileSync(specPath, JSON.stringify(spec), "utf8");   // 한글 인자는 파일로 넘김
  fs.mkdirSync(path.dirname(imgPath), { recursive: true });
  const ps = path.join(path.dirname(fileURLToPath(import.meta.url)), "capture-window.ps1");
  try {
    execFileSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", ps, "-SpecFile", specPath], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  } catch (e) { throw new Error(`${id}: 창 캡처 실패 — ${(e.stderr || e.message).split("\n").find((l) => l.trim()) || e.message}`); }
  const res = JSON.parse(fs.readFileSync(resultPath, "utf8").replace(/^﻿/, ""));
  let buf = fs.readFileSync(pngPath);
  if (ext === ".webp" || ext === ".jpg" || ext === ".jpeg") { buf = await convertImage(conn, buf, ext === ".webp" ? "webp" : "jpeg", (cap.quality || 90) / 100); fs.writeFileSync(imgPath, buf); }
  const regions = [].concat(res.regions || []).map((r) => ({ n: r.n, rect: [].concat(r.rect) }));
  for (const r of def.regions || []) if (r.rect) regions.push({ n: r.n, rect: r.rect });
  const missing = [].concat(res.missing || []);
  if (missing.length) log(`  ! ${id}: UI Automation 으로 찾지 못한 영역 ${missing.join(", ")}번 — automationId · name 확인 또는 rect 직접 지정`);
  fs.writeFileSync(path.join(dir, `${id}.capture.json`), JSON.stringify({ image: def.image, size: res.size, scale: res.scale || 1, regions, window: true, at: new Date().toISOString().slice(0, 10) }, null, 2) + "\n");
  if (listElements) {
    const els = [].concat(res.elements || []);
    fs.writeFileSync(path.join(dir, `${id}.elements.json`), JSON.stringify(els, null, 1) + "\n");
    log(`  · ${id}: 컨트롤 ${els.length}개 목록 → ${id}.elements.json (regions 고를 때 참고, 커밋하지 않음)`);
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  return { id, image: imgPath, bytes: buf.length, regions: regions.length, logs: [] };
}

export async function captureOne(conn, file, book, log = console.log, opts = {}) {
  const def = readYaml(file);
  const id = path.basename(file, ".yml");
  const cap = def.capture;
  if (!cap) return { id, skipped: "capture 항목 없음(직접 넣은 이미지)" };
  if (!def.image) throw new BuildError(`${id}: image 항목 필요`);
  if (cap.kind === "window") return captureWindow(conn, file, def, id, log, opts.list);
  const [w, h0] = cap.viewport || [1280, 800];
  let h = h0 === "auto" ? 800 : h0;
  const scale = +cap.scale || 1;
  const dir = path.dirname(file);
  const dev = cap.device || {};
  // 화면마다 새 컨텍스트(저장소 분리) — 앞 화면이 넣은 데이터가 섞이지 않게. shared_session: true 면 함께 씀
  const context = cap.shared_session ? null : await newContext(conn);
  const page = await openPage(conn, { width: w, height: h, scale, mobile: !!dev.mobile, userAgent: dev.user_agent || null, touch: !!dev.touch, context, init: initScripts(cap.init, dir) });
  try {
    const url = resolveUrl(cap.url, dir, book);
    await page.goto(url);
    await page.eval("document.fonts ? document.fonts.ready.then(() => true) : true");
    if (cap.wait) await sleep(+cap.wait);
    await runSteps(page, cap.steps, dir);
    await sleep(150);
    // 전체 높이: full_page: true 또는 viewport [폭, auto]
    if (cap.full_page || h0 === "auto") {
      const full = await page.eval("Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0)");
      h = Math.min(Math.max(+full || h, 200), cap.max_height || 4000);
      await page.viewport(w, h, scale);
      await page.eval("scrollTo(0, 0)");
      await sleep(200);
    }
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
    // url 은 yml 에 적은 그대로 — 절대 경로(사용자 폴더 이름)가 기록 파일에 남지 않게
    const out = { image: def.image, size, scale, regions, url: cap.url, at: new Date().toISOString().slice(0, 10) };
    fs.writeFileSync(path.join(path.dirname(file), `${id}.capture.json`), JSON.stringify(out, null, 2) + "\n");
    if (page.logs.length) log(`  ! ${id} 페이지 콘솔 오류 ${page.logs.length}건: ${page.logs[0].text}`);
    return { id, image: imgPath, bytes: buf.length, regions: regions.length, logs: page.logs };
  } finally {
    await conn.send("Target.closeTarget", { targetId: page.targetId }).catch(() => {});
    await closeContext(conn, context);
  }
}

export async function main(argv) {
  const a = parseArgs(argv);
  if (a._.length !== 1 || a.help) { console.log("사용법: node capture.mjs <원본 폴더> [--only id1,id2] [--lang ko] [--chrome 경로] [--show] [--list]"); return 2; }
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
        const r = await captureOne(conn, f, book, console.log, { list: a.list });
        console.log(r.skipped ? `- ${r.id}: 건너뜀 — ${r.skipped}` : `✔ ${r.id}: ${path.relative(bookDir, r.image)} (${Math.round(r.bytes / 1024)} KB, 영역 ${r.regions})`);
      } catch (e) { fail++; console.error(`✖ ${path.basename(f)}: ${e.message}`); }
    }
  } finally { await conn.close(); }
  return fail ? 1 : 0;
}

if (process.argv[1] && process.argv[1].endsWith("capture.mjs")) main(process.argv.slice(2)).then((c) => process.exit(c));
