// 설치된 Word · 한글로 마무리(Windows 만) — 목차 쪽 번호 갱신 · 쪽 글자 읽기 · 다른 형식 저장(.hwp · PDF).
// 없거나 실패하면 null/오류 객체를 돌려줌(fail-soft) — 내보내기는 그대로 끝나고 안내만 함.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const PS1 = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "office", "office.ps1");

export function runOffice(spec, { timeout = 180000 } = {}) {
  if (process.platform !== "win32") return { ok: false, error: "Windows 가 아님" };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "app-docs-office-"));
  const specFile = path.join(dir, "spec.json"), result = path.join(dir, "result.json");
  try {
    fs.writeFileSync(specFile, JSON.stringify({ ...spec, result }), "utf8");
    execFileSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", PS1, "-SpecFile", specFile], { stdio: ["ignore", "pipe", "pipe"], timeout, windowsHide: true });
    return JSON.parse(fs.readFileSync(result, "utf8").replace(/^﻿/, ""));
  } catch (e) {
    // 시간 초과 · 실패: 이 호출이 띄운 Word · 한글만 끝냄(사용자가 열어 둔 창은 건드리지 않음)
    try { const pid = +fs.readFileSync(result + ".pid", "utf8"); if (pid > 0) execFileSync("taskkill", ["/PID", String(pid), "/F"], { stdio: "ignore" }); } catch { /* 없거나 이미 끝남 */ }
    return { ok: false, error: e.code === "ETIMEDOUT" ? `${Math.round(timeout / 1000)}초 안에 끝나지 않음(창 · 대화상자 대기 등) — 띄운 프로세스를 끝냄` : (e.stderr && e.stderr.toString().trim()) || e.message };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

let probed = null;
export function officeApps({ refresh = false } = {}) {
  if (probed && !refresh) return probed;
  const r = runOffice({ action: "probe" }, { timeout: 30000 });
  // 한글: 설치돼 있어도 자동화 보안 모듈이 등록돼 있어야 씀(없으면 파일을 열 때마다 보안 승인 창이 뜸)
  probed = { word: !!(r.ok && r.word), hwp: !!(r.ok && r.hwp), hwpInstalled: !!(r.ok && r.hwpInstalled), hwpModule: (r.ok && r.hwpModule) || null };
  return probed;
}

// 한글 자동화 상태: "ok" · "off"(--no-office) · "none"(한글 없음 · Windows 아님) · "module"(한글은 있으나 보안 모듈 미등록)
export function hwpState(apps, office = true) {
  if (!office) return "off";
  if (apps && apps.hwp) return "ok";
  return apps && apps.hwpInstalled ? "module" : "none";
}
// 못 쓸 때 안내 — 이유와 할 수 있는 일. what = 건너뛴 일("목차 쪽 번호 채우기를")
export function hwpNote(state, what) {
  switch (state) {
    case "off": return `--no-office — ${what} 건너뜀`;
    case "none": return `한글(한컴오피스) 없음 — ${what} 건너뜀. 받는 사람은 한글 · 한글 뷰어로 그대로 열 수 있음`;
    case "module": return `한글은 있지만 자동화 보안 모듈이 등록되지 않아(파일을 열 때마다 보안 승인 창이 뜸) ${what} 건너뜀 — 쓰려면 사용자 확인 후 node scripts/hwp-module.mjs install --yes(한컴 공식 모듈 등록, 되돌리기 remove)`;
    default: return "";
  }
}

export const wordFinish = (file, pdf = null) => runOffice({ action: "word-finish", file: path.resolve(file), pdf: pdf ? path.resolve(pdf) : null });
export const hwpPages = (file) => runOffice({ action: "hwp-pages", file: path.resolve(file) });
export const hwpSave = (file, out, format) => runOffice({ action: "hwp-save", file: path.resolve(file), out: path.resolve(out), format });
