// Chrome/Edge 헤드리스 + DevTools Protocol(CDP) 직접 제어 — 외부 패키지 없이 Node 22+ 내장 WebSocket 사용.
// 캡처(capture.mjs) · 결과물 통합 테스트 · 배치 점검이 함께 씀.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, execFileSync } from "node:child_process";

export function findBrowser(explicit) {
  const cands = [explicit, process.env.CHROME_PATH, process.env.BROWSER_PATH].filter(Boolean);
  if (process.platform === "win32") {
    const pf = [process.env["PROGRAMFILES"], process.env["PROGRAMFILES(X86)"], process.env.LOCALAPPDATA].filter(Boolean);
    for (const base of pf) {
      cands.push(path.join(base, "Google", "Chrome", "Application", "chrome.exe"));
      cands.push(path.join(base, "Microsoft", "Edge", "Application", "msedge.exe"));
      cands.push(path.join(base, "Chromium", "Application", "chrome.exe"));
    }
  } else if (process.platform === "darwin") {
    cands.push("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge", "/Applications/Chromium.app/Contents/MacOS/Chromium");
  } else {
    for (const n of ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge"]) {
      try { cands.push(execFileSync("which", [n], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim()); } catch {}
    }
  }
  return cands.find((c) => c && fs.existsSync(c)) || null;
}

export async function launch({ browser, headless = true, args = [] } = {}) {
  const exe = findBrowser(browser);
  if (!exe) throw new Error("Chrome · Edge · Chromium 을 찾지 못함 — --chrome <경로> 또는 CHROME_PATH 로 지정");
  if (typeof WebSocket === "undefined") throw new Error("Node 22 이상 필요 (내장 WebSocket)");
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "app-docs-cdp-"));
  const proc = spawn(exe, [
    headless ? "--headless=new" : "", "--remote-debugging-port=0", `--user-data-dir=${profile}`,
    "--no-first-run", "--no-default-browser-check", "--hide-scrollbars", "--disable-gpu", "--mute-audio",
    "--disable-extensions", "--disable-background-networking", "--allow-file-access-from-files", ...args, "about:blank"
  ].filter(Boolean), { stdio: ["ignore", "ignore", "pipe"] });
  const wsUrl = await new Promise((resolve, reject) => {
    let buf = "";
    const t = setTimeout(() => reject(new Error("브라우저 시작 시간 초과")), 20000);
    proc.stderr.on("data", (d) => {
      buf += d.toString();
      const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) { clearTimeout(t); resolve(m[1]); }
    });
    proc.on("exit", (c) => { clearTimeout(t); reject(new Error("브라우저가 바로 종료됨 (코드 " + c + ")")); });
  });
  const conn = await connect(wsUrl);
  conn.proc = proc;
  conn.profile = profile;
  return conn;
}

function connect(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    let id = 0;
    const pending = new Map();
    const listeners = new Set();
    ws.onmessage = (ev) => {
      const msg = JSON.parse(typeof ev.data === "string" ? ev.data : ev.data.toString());
      if (msg.id && pending.has(msg.id)) {
        const { res, rej } = pending.get(msg.id); pending.delete(msg.id);
        msg.error ? rej(new Error(msg.error.message)) : res(msg.result);
      } else for (const l of listeners) l(msg);
    };
    ws.onerror = () => reject(new Error("CDP 연결 실패"));
    ws.onopen = () => {
      const conn = {
        send(method, params = {}, sessionId) {
          const mid = ++id;
          ws.send(JSON.stringify({ id: mid, method, params, sessionId }));
          return new Promise((res, rej) => pending.set(mid, { res, rej }));
        },
        on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
        async close() {
          try { await conn.send("Browser.close"); } catch {}
          try { ws.close(); } catch {}
          if (conn.proc) { try { conn.proc.kill(); } catch {} }
          await new Promise((r) => setTimeout(r, 300));
          if (conn.profile) { try { fs.rmSync(conn.profile, { recursive: true, force: true }); } catch {} }
        }
      };
      resolve(conn);
    };
  });
}

// 저장소(쿠키 · localStorage · IndexedDB)가 따로인 새 브라우저 컨텍스트 — 화면마다 깨끗한 상태로 시작
export async function newContext(conn) {
  const { browserContextId } = await conn.send("Target.createBrowserContext", { disposeOnDetach: true });
  return browserContextId;
}
export async function closeContext(conn, id) {
  if (id) await conn.send("Target.disposeBrowserContext", { browserContextId: id }).catch(() => {});
}

// 탭 하나 열기 → 세션 객체
//   mobile: 모바일 화면(뷰포트 · 터치) · userAgent: UA 바꾸기 · init: 페이지마다 먼저 실행할 스크립트 목록
export async function openPage(conn, { width = 1280, height = 800, scale = 1, mobile = false, userAgent = null, touch = false, context = null, init = [] } = {}) {
  const { targetId } = await conn.send("Target.createTarget", context ? { url: "about:blank", browserContextId: context } : { url: "about:blank" });
  const { sessionId } = await conn.send("Target.attachToTarget", { targetId, flatten: true });
  const s = (m, p) => conn.send(m, p, sessionId);
  await s("Page.enable"); await s("Runtime.enable");
  if (userAgent) await s("Emulation.setUserAgentOverride", { userAgent });
  if (touch || mobile) await s("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  for (const src of init) await s("Page.addScriptToEvaluateOnNewDocument", { source: src });
  const logs = [];
  conn.on((msg) => {
    if (msg.sessionId !== sessionId) return;
    if (msg.method === "Runtime.exceptionThrown") logs.push({ type: "exception", text: msg.params.exceptionDetails.exception ? msg.params.exceptionDetails.exception.description : msg.params.exceptionDetails.text });
    if (msg.method === "Runtime.consoleAPICalled" && (msg.params.type === "error" || msg.params.type === "warning")) logs.push({ type: msg.params.type, text: msg.params.args.map((a) => a.value ?? a.description).join(" ") });
  });
  const page = {
    sessionId, targetId, logs,
    send: s,
    async viewport(w, h, sc = scale) { await s("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: sc, mobile: !!mobile }); },
    async goto(url, timeout = 20000) {
      const loaded = new Promise((res) => {
        const off = conn.on((m) => { if (m.sessionId === sessionId && m.method === "Page.loadEventFired") { off(); res(); } });
        setTimeout(() => { off(); res(); }, timeout);
      });
      await s("Page.navigate", { url });
      await loaded;
    },
    async eval(expr) {
      const r = await s("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error("페이지 스크립트 오류: " + (r.exceptionDetails.exception ? r.exceptionDetails.exception.description : r.exceptionDetails.text));
      return r.result.value;
    },
    async waitFor(selector, timeout = 8000) {
      const t0 = Date.now();
      while (Date.now() - t0 < timeout) {
        if (await page.eval(`!!document.querySelector(${JSON.stringify(selector)})`)) return true;
        await sleep(100);
      }
      throw new Error("요소를 기다리다 시간 초과: " + selector);
    },
    // 요소가 보이게 필요한 만큼만 스크롤하고 가운데 좌표 + 원래 스크롤 위치를 돌려줌
    async center(selector) {
      const r = await page.eval(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null; const sx = scrollX, sy = scrollY; e.scrollIntoView({block:"nearest", inline:"nearest"}); const b = e.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, sx, sy }; })()`);
      if (!r) throw new Error("요소 없음: " + selector);
      return r;
    },
    async restoreScroll(p) { if (p) await page.eval(`scrollTo(${p.sx}, ${p.sy})`); },
    // 누른 뒤 스크롤을 원래대로 — 캡처가 스크롤된 채 찍히지 않게 (keepScroll 이면 그대로)
    async click(selector, keepScroll = false) {
      const p = await page.center(selector);
      for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await s("Input.dispatchMouseEvent", { type, x: p.x, y: p.y, button: "left", clickCount: 1 });
      if (!keepScroll) { await sleep(60); await page.restoreScroll(p); }
    },
    async hover(selector, keepScroll = true) {   // 올려 둔 상태가 유지돼야 하므로 기본은 스크롤 유지
      const p = await page.center(selector);
      await s("Input.dispatchMouseEvent", { type: "mouseMoved", x: p.x, y: p.y });
      if (!keepScroll) await page.restoreScroll(p);
    },
    async type(selector, text) {
      await page.eval(`document.querySelector(${JSON.stringify(selector)}).focus()`);
      await s("Input.insertText", { text });
    },
    async key(key) {
      const map = { Enter: 13, Escape: 27, Tab: 9, ArrowDown: 40, ArrowUp: 38, "/": 191 };
      const p = { key, code: key.length === 1 ? undefined : key, windowsVirtualKeyCode: map[key] || key.toUpperCase().charCodeAt(0) };
      await s("Input.dispatchKeyEvent", { type: "keyDown", ...p, text: key.length === 1 ? key : undefined });
      await s("Input.dispatchKeyEvent", { type: "keyUp", ...p });
    },
    async keyCombo(mod, key) {
      const mods = { Control: 2, Meta: 4, Shift: 8, Alt: 1 }[mod] || 0;
      await s("Input.dispatchKeyEvent", { type: "keyDown", key, modifiers: mods, windowsVirtualKeyCode: key.toUpperCase().charCodeAt(0) });
      await s("Input.dispatchKeyEvent", { type: "keyUp", key, modifiers: mods, windowsVirtualKeyCode: key.toUpperCase().charCodeAt(0) });
    },
    async rects(selectors) {
      return page.eval(`(${JSON.stringify(selectors)}).map(s => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return [b.x, b.y, b.width, b.height]; })`);
    },
    async screenshot({ format = "png", quality, clip } = {}) {
      const p = { format, captureBeyondViewport: false };
      if (format !== "png" && quality) p.quality = quality;
      if (clip) p.clip = { ...clip, scale: 1 };
      const { data } = await s("Page.captureScreenshot", p);
      return Buffer.from(data, "base64");
    }
  };
  await page.viewport(width, height, scale);
  return page;
}

export function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

export function fileUrl(p) {
  return "file:///" + path.resolve(p).replace(/\\/g, "/").replace(/^\//, "").split("/").map((seg, i) => (i === 0 && /:$/.test(seg) ? seg : encodeURIComponent(seg))).join("/");
}
