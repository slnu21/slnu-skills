#!/usr/bin/env node
// 한글 자동화 보안 모듈 — 상태 보기 · 설치 · 제거 (Windows). 한글(한컴오피스)이 이 모듈 없이 자동화로 파일을 열면
// 매번 「파일 접근 승인」 창이 떠서, export.mjs 는 모듈이 없으면 한글을 쓰지 않음(목차 쪽 번호 · .hwp 변환만 빠짐).
//   node hwp-module.mjs status [--json]     한글 설치 · 모듈 등록 · 파일 · 비트(32/64) 일치
//   node hwp-module.mjs install --yes       한컴 공식 배포본(개발자 사이트가 링크한 hancom-io 저장소)을 받아
//                                           SHA-256 확인 → %LOCALAPPDATA%\HNC\HwpAutomation 에 두고 HKCU 에 등록
//   node hwp-module.mjs remove --yes        등록 값 · 이 도구가 둔 파일 삭제
// 사용자 PC 설정을 바꾸므로 install · remove 는 --yes 가 있어야 실행(에이전트는 사용자 확인 후에만).
// 이 모듈(한컴 예제)은 서명이 없고, 등록하면 이 Windows 계정에서 한글을 자동화하는 프로그램은 승인 창 없이 파일을 엶.
// 끝 코드: 0 성공 · 1 오류 · 2 사용법 · 3 Windows 아님/한글 없음
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { unzip } from "./lib/zip.mjs";
import { officeApps } from "./lib/office.mjs";

export const MODULE = {
  name: "FilePathCheckerModuleExample",
  file: "FilePathCheckerModuleExample.dll",
  page: "https://developer.hancom.com/hwpautomation",
  url: "https://github.com/hancom-io/devcenter-archive/raw/main/hwp-automation/%EB%B3%B4%EC%95%88%EB%AA%A8%EB%93%88(Automation).zip",
  sha256: "9AC5B97C47AC8AED1E8BCA27A3EEF39411361D8F68C262509F0C40A8F9D21BB6",   // 2026-12 확인한 공식 배포본의 DLL
  regKey: "HKCU\\Software\\HNC\\HwpAutomation\\Modules"
};
export const installDir = (env = process.env) => path.join(env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local"), "HNC", "HwpAutomation");

// ── 순수 도우미 ──
export const sha256 = (buf) => crypto.createHash("sha256").update(buf).digest("hex").toUpperCase();

// reg query 출력에서 값 하나: "    Name    REG_SZ    data". name 이 null 이면 기본값(「(기본값)」 · 「(Default)」 — 콘솔 코드 페이지라 괄호만 봄)
export function parseRegValue(out, name) {
  for (const line of String(out || "").split(/\r?\n/)) {
    const m = line.match(/^\s+(.+?)\s{2,}(REG_\w+)\s{2,}(.*)$/);
    if (m && (name == null ? /^\(.*\)$/.test(m[1]) : m[1].toLowerCase() === String(name).toLowerCase())) return m[3].trim();
  }
  return null;
}

// PE 머리글의 기계 종류: x86 · x64 · arm64 · null
export function peMachine(buf) {
  if (!buf || buf.length < 0x40 || buf.readUInt16LE(0) !== 0x5a4d) return null;
  const pe = buf.readUInt32LE(0x3c);
  if (pe + 6 > buf.length || buf.readUInt32LE(pe) !== 0x4550) return null;
  return { 0x14c: "x86", 0x8664: "x64", 0xaa64: "arm64" }[buf.readUInt16LE(pe + 4)] || "other";
}

// 내려받은 zip 에서 모듈 DLL(맨 위든 하위 폴더든 이름이 같은 것 하나)
export function pickModuleDll(files) {
  const hits = [...files.keys()].filter((k) => k.split("/").pop().toLowerCase() === MODULE.file.toLowerCase());
  return hits.length ? files.get(hits.sort((a, b) => a.length - b.length)[0]) : null;
}

// "C:\...\Hwp.exe" /Automation → 경로
export function exeFromCommand(cmd) {
  const s = String(cmd || "").trim();
  const m = s.match(/^"([^"]+)"/) || s.match(/^(.+?\.exe)(?=\s|$)/i);   // 따옴표 없이 빈칸 든 경로도(Program Files (x86))
  return m ? m[1] : null;
}

// ── 시스템 ──
function reg(args) {
  try { return execFileSync("reg", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }); } catch { return null; }
}
function hwpExe() {
  const clsid = parseRegValue(reg(["query", "HKCR\\HWPFrame.HwpObject\\CLSID", "/ve"]), null);
  if (!clsid) return null;
  for (const base of ["HKCR\\CLSID", "HKCR\\WOW6432Node\\CLSID"]) {
    const cmd = parseRegValue(reg(["query", `${base}\\${clsid}\\LocalServer32`, "/ve"]), null);
    const exe = exeFromCommand(cmd);
    if (exe && fs.existsSync(exe)) return exe;
  }
  return null;
}
function registeredValue() {
  try {
    const out = execFileSync("powershell.exe", ["-NoProfile", "-Command", `[Console]::OutputEncoding=[Text.Encoding]::UTF8; (Get-ItemProperty -Path 'HKCU:\\Software\\HNC\\HwpAutomation\\Modules' -Name '${MODULE.name}' -ErrorAction Stop).'${MODULE.name}'`], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], windowsHide: true }).trim();
    return out || null;
  } catch { return null; }
}
const readHead = (file) => { try { const fd = fs.openSync(file, "r"); const b = Buffer.alloc(4096); fs.readSync(fd, b, 0, 4096, 0); fs.closeSync(fd); return b; } catch { return null; } };

export function status() {
  if (process.platform !== "win32") return { windows: false, hangul: false, registered: false, ready: false, note: "Windows 가 아님 — 한글 자동화 없이 HWPX 만(목차 쪽 번호 없음)" };
  const exe = hwpExe();
  const apps = officeApps({ refresh: true });
  // 등록 값은 PowerShell 로 읽음(reg.exe 출력은 콘솔 코드 페이지라 한글 경로가 깨질 수 있음)
  const value = registeredValue();
  const file = value && fs.existsSync(value) ? value : null;
  const hwpBits = exe ? peMachine(readHead(exe)) : null;
  const dllBits = file ? peMachine(readHead(file)) : null;
  const hash = file ? sha256(fs.readFileSync(file)) : null;
  const out = { windows: true, hangul: apps.hwpInstalled || !!exe, hwpExe: exe, hwpBits, registered: !!value, moduleFile: value, fileExists: !!file, dllBits, official: hash ? hash === MODULE.sha256 : null, ready: apps.hwp };
  if (!out.hangul) out.note = "한글(한컴오피스) 없음 — HWPX 는 만들어지지만 목차 쪽 번호 · .hwp 변환은 빠짐";
  else if (!out.registered) out.note = "보안 모듈 미등록 — install --yes 로 등록(사용자 확인 후)";
  else if (!out.fileExists) out.note = "등록 값은 있으나 파일 없음 — install --yes 로 다시";
  else if (hwpBits && dllBits && hwpBits !== dllBits) out.note = `한글(${hwpBits})과 모듈(${dllBits}) 비트가 다름 — 이 모듈로는 자동화 안 됨(한컴 개발자 사이트에서 맞는 모듈 확인)`;
  return out;
}

export async function install({ dir = installDir(), fetchImpl = fetch } = {}) {
  if (process.platform !== "win32") return { ok: false, code: 3, error: "Windows 가 아님" };
  const st = status();
  if (!st.hangul) return { ok: false, code: 3, error: "한글(한컴오피스)이 설치돼 있지 않음 — 모듈이 쓸모없음" };
  if (st.ready) return { ok: true, already: true, file: st.moduleFile };
  const res = await fetchImpl(MODULE.url, { redirect: "follow" });
  if (!res.ok) return { ok: false, code: 1, error: `내려받기 실패 HTTP ${res.status} — ${MODULE.page} 「보안 승인 모듈」에서 직접 받아 설치` };
  const dll = pickModuleDll(unzip(Buffer.from(await res.arrayBuffer())));
  if (!dll) return { ok: false, code: 1, error: `zip 안에 ${MODULE.file} 없음 — 배포본이 바뀌었을 수 있음(${MODULE.page})` };
  const got = sha256(dll);
  if (got !== MODULE.sha256) return { ok: false, code: 1, error: `SHA-256 이 확인된 공식 배포본과 다름(${got.slice(0, 16)}… ≠ ${MODULE.sha256.slice(0, 16)}…) — 설치하지 않음. ${MODULE.page} 에서 배포본이 바뀌었는지 확인` };
  if (st.hwpBits && peMachine(dll) !== st.hwpBits) return { ok: false, code: 1, error: `한글은 ${st.hwpBits}, 모듈은 ${peMachine(dll)} — 비트가 달라 쓸 수 없음` };
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, MODULE.file);
  fs.writeFileSync(file, dll);
  if (reg(["add", MODULE.regKey, "/v", MODULE.name, "/t", "REG_SZ", "/d", file, "/f"]) === null) return { ok: false, code: 1, error: "레지스트리 등록 실패", file };
  const after = status();
  return { ok: after.ready, code: after.ready ? 0 : 1, file, error: after.ready ? null : `등록했지만 한글이 모듈을 받아들이지 않음 — ${after.note || "한글 버전 확인"}` };
}

export function remove({ dir = installDir() } = {}) {
  if (process.platform !== "win32") return { ok: false, code: 3, error: "Windows 가 아님" };
  const value = registeredValue();
  if (value) reg(["delete", MODULE.regKey, "/v", MODULE.name, "/f"]);
  const ours = path.join(dir, MODULE.file);
  let deleted = false;
  // 이 도구가 둔 자리의 파일만 지움(사용자가 다른 곳에 둔 모듈은 남김)
  if (fs.existsSync(ours) && (!value || path.resolve(value).toLowerCase() === ours.toLowerCase())) { fs.rmSync(ours, { force: true }); deleted = true; }
  return { ok: true, removedValue: !!value, deletedFile: deleted ? ours : null, keptFile: value && !deleted ? value : null };
}

const USAGE = `사용법: node hwp-module.mjs status [--json] | install --yes | remove --yes
  한글 자동화 보안 모듈(한컴 공식 예제 모듈) — 있으면 export.mjs 가 HWPX 목차 쪽 번호를 채우고 .hwp 로 변환함.
  install · remove 는 이 PC 의 사용자 설정(HKCU 레지스트리 · %LOCALAPPDATA%)을 바꿈 → --yes 필요.`;

export async function main(argv, out = console.log, err = console.error) {
  const cmd = argv[0], yes = argv.includes("--yes"), json = argv.includes("--json");
  const show = (r) => (json ? out(JSON.stringify(r, null, 2)) : null);
  if (cmd === "status") {
    const s = status();
    if (!show(s) && !json) {
      out(`한글: ${s.hangul ? `설치됨${s.hwpBits ? ` (${s.hwpBits})` : ""}` : "없음"}`);
      out(`보안 모듈: ${s.registered ? `${s.moduleFile}${s.fileExists ? "" : " (파일 없음)"}${s.official === false ? " · 공식 배포본과 다른 파일" : ""}` : "등록 안 됨"}`);
      out(`자동화: ${s.ready ? "사용 가능(목차 쪽 번호 · .hwp 변환)" : "사용 안 함"}${s.note ? ` — ${s.note}` : ""}`);
    }
    return s.windows ? 0 : 3;
  }
  if (cmd === "install" || cmd === "remove") {
    if (!yes) {
      out(cmd === "install"
        ? `할 일: ${MODULE.url}\n  를 받아 ${MODULE.file} 의 SHA-256 을 확인하고 ${path.join(installDir(), MODULE.file)} 에 둔 뒤\n  ${MODULE.regKey} 에 ${MODULE.name} = (그 경로) 를 등록함.\n  주의: 서명 없는 한컴 예제 모듈이며, 등록하면 이 계정에서 한글을 자동화하는 프로그램은 승인 창 없이 파일을 엶.\n사용자 확인 뒤 --yes 를 붙여 다시 실행.`
        : `할 일: ${MODULE.regKey} 의 ${MODULE.name} 값과 ${path.join(installDir(), MODULE.file)} 를 지움. --yes 를 붙여 다시 실행.`);
      return 2;
    }
    const r = cmd === "install" ? await install() : remove();
    if (!show(r)) {
      if (cmd === "install") out(r.ok ? (r.already ? `이미 사용 가능: ${r.file}` : `등록함: ${r.file} — 이제 export.mjs 가 한글로 목차 쪽 번호 · .hwp 변환을 함`) : `✖ ${r.error}`);
      else out(`지움: 등록 값 ${r.removedValue ? "O" : "없었음"} · 파일 ${r.deletedFile || (r.keptFile ? `남김(${r.keptFile} — 이 도구가 둔 것이 아님)` : "없었음")}`);
    }
    return r.ok ? 0 : r.code || 1;
  }
  out(USAGE);
  return cmd === "-h" || cmd === "--help" ? 0 : 2;
}

if (process.argv[1] && process.argv[1].endsWith("hwp-module.mjs")) main(process.argv.slice(2)).then((c) => process.exit(c));
