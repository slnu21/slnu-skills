#!/usr/bin/env node
// 납품 프로필 보관함 관리 — 우리 회사(vendor) 하나 + 고객사(customer) 여럿.
//   node profile.mjs list                         등록된 프로필
//   node profile.mjs show <이름>                   병합 결과(우리 회사 → 고객)와 값마다 정한 프로필
//   node profile.mjs new <이름> --role vendor|customer [--extends <이름>] [--name "표시 이름"]
//   node profile.mjs check <이름>                  로고 · 명암비 · extends 점검
//   공통: [--profiles <보관함 폴더>] [--json]
// 보관함 위치: --profiles > APP_DOCS_PROFILES > ~/.app-docs/profiles
// 끝 코드: 0 성공 · 1 오류 · 2 사용법 오류
import fs from "node:fs";
import path from "node:path";
import { BuildError, deepMerge, readYaml, ASSETS } from "./lib/config.mjs";
import { profilesDir, listProfiles, resolveProfile, profileTemplate, securityOf, ROLES, PROFILE_FILE } from "./lib/profile.mjs";
import { checkContrast } from "./lib/theme.mjs";
import { imageSize, MIME } from "./lib/images.mjs";

const USAGE = `사용법:
  node profile.mjs list
  node profile.mjs show <이름>
  node profile.mjs new <이름> --role vendor|customer [--extends <이름>] [--name "표시 이름"]
  node profile.mjs check <이름>
  공통 옵션: [--profiles <보관함 폴더>] [--json]
보관함 위치: --profiles > APP_DOCS_PROFILES > ~/.app-docs/profiles`;

export function parseArgs(argv) {
  const a = { _: [], profiles: null, json: false, role: null, extends: null, name: null };
  for (let i = 0; i < argv.length; i++) {
    const v = argv[i];
    if (v === "--profiles") a.profiles = argv[++i];
    else if (v === "--role") a.role = argv[++i];
    else if (v === "--extends") a.extends = argv[++i];
    else if (v === "--name") a.name = argv[++i];
    else if (v === "--json") a.json = true;
    else if (v === "-h" || v === "--help") a.help = true;
    else a._.push(v);
  }
  return a;
}

const nameOf = (n) => (n && typeof n === "object" ? Object.values(n)[0] : n) || "";

// 점검: [문제 목록] — 로고 파일 · 형식, 명암비(기본 테마 위에 프로필 테마), extends
export function checkProfile(dir, id) {
  const prof = resolveProfile(dir, id);
  const problems = [];
  for (const [role, who] of [["customer", prof.customer], ["vendor", prof.vendor]]) {
    if (!who) continue;
    if (!who.logo) { problems.push(`${role} ${who.id}: logo 없음 — 웹북 · 표지에 이름만 나옴`); continue; }
    for (const f of new Set([who.logo.light, who.logo.dark])) {
      if (!fs.existsSync(f)) { problems.push(`${role} ${who.id}: 로고 파일 없음 — ${f}`); continue; }
      const ext = path.extname(f).toLowerCase();
      if (ext !== ".svg") {
        const size = imageSize(fs.readFileSync(f), ext);
        if (!size) problems.push(`${role} ${who.id}: 로고 형식을 읽지 못함 — ${f}`);
        else if (size.h < 120) problems.push(`${role} ${who.id}: 로고 해상도가 낮음(${size.w}×${size.h}) — 인쇄용은 세로 240px 이상 또는 SVG 권장`);
      }
      if (!MIME[ext]) problems.push(`${role} ${who.id}: 지원하지 않는 로고 형식 — ${f}`);
    }
  }
  if (!prof.vendor) problems.push(`우리 회사(vendor) 프로필을 extends 하지 않음 — 수행사 로고 · 문서번호 규칙이 빠짐`);
  const theme = deepMerge(readYaml(path.join(ASSETS, "theme", "default.yml")), prof.theme);
  problems.push(...checkContrast(theme));
  return { prof, problems };
}

export async function main(argv, out = console.log, err = console.error) {
  const a = parseArgs(argv);
  const [cmd, id] = a._;
  if (a.help || !cmd) { out(USAGE); return a.help ? 0 : 2; }
  const where = profilesDir({ explicit: a.profiles });
  try {
    if (cmd === "list") {
      const list = listProfiles(where.dir);
      if (a.json) { out(JSON.stringify({ dir: where.dir, profiles: list }, null, 2)); return 0; }
      out(`보관함: ${where.dir}  (${where.from})`);
      if (!list.length) { out("  등록된 프로필 없음 — node profile.mjs new <이름> --role vendor 로 우리 회사부터 만듦"); return 0; }
      for (const p of list) out(p.error ? `  ✖ ${p.id}  ${p.error}` : `  ${p.role === "vendor" ? "◆" : "·"} ${p.id.padEnd(16)} ${p.role.padEnd(8)} ${nameOf(p.name)}${p.extends ? `  ← ${p.extends}` : ""}${p.logo ? "" : "  (로고 없음)"}`);
      return 0;
    }
    if (cmd === "show" && id) {
      const p = resolveProfile(where.dir, id);
      if (a.json) { out(JSON.stringify(p, null, 2)); return 0; }
      out(`${id}: ${p.chain.join(" → ")}  (보관함 ${where.dir})`);
      out(`  고객: ${p.customer ? `${nameOf(p.customer.name)} (${p.customer.id})` : "—"}  · 수행사: ${p.vendor ? `${nameOf(p.vendor.name)} (${p.vendor.id})` : "—"}`);
      const sec = securityOf(p.settings);
      if (sec) out(`  보안 표시: ${sec.label}`);
      out("  값 · 정한 프로필:");
      for (const [k, by] of Object.entries(p.origins).sort()) out(`    ${k.padEnd(34)} ${by}`);
      return 0;
    }
    if (cmd === "new" && id) {
      if (!ROLES.includes(a.role)) { err(`--role 은 ${ROLES.join(" · ")} 중 하나`); return 2; }
      const folder = path.join(where.dir, id);
      if (fs.existsSync(path.join(folder, PROFILE_FILE))) { err(`이미 있음: ${folder}`); return 1; }
      if (a.extends) resolveProfile(where.dir, a.extends);   // 없으면 여기서 오류
      fs.mkdirSync(folder, { recursive: true });
      fs.writeFileSync(path.join(folder, PROFILE_FILE), profileTemplate({ id, role: a.role, extendsId: a.extends, name: a.name }));
      resolveProfile(where.dir, id);                         // 만든 뼈대가 읽히는지
      out(`✔ 만듦: ${path.join(folder, PROFILE_FILE)}\n  로고 파일을 이 폴더에 두고 logo · theme 값을 채운 뒤 node profile.mjs check ${id}`);
      return 0;
    }
    if (cmd === "check" && id) {
      const { prof, problems } = checkProfile(where.dir, id);
      if (a.json) { out(JSON.stringify({ id, chain: prof.chain, problems }, null, 2)); return problems.length ? 1 : 0; }
      out(`${problems.length ? "✖" : "✔"} ${id}: ${prof.chain.join(" → ")}`);
      for (const x of problems) out("    · " + x);
      return problems.length ? 1 : 0;
    }
    out(USAGE); return 2;
  } catch (e) {
    if (e instanceof BuildError) { err("✖ " + e.message); for (const x of e.list) err("    · " + x); return 1; }
    throw e;
  }
}

if (process.argv[1] && process.argv[1].endsWith("profile.mjs")) main(process.argv.slice(2)).then((c) => process.exit(c));
