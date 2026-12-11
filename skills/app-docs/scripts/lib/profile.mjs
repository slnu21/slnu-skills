// 납품 프로필 — 우리 회사(vendor) 하나 + 고객사(customer) 여럿을 보관함에 등록해 두고 책마다 골라 씀.
// 보관함: <dir>/<id>/profile.yml (+ 로고 · 고객 양식 파일). 프로필은 extends 로 다른 프로필(이름) 위에 덮어씀.
// 병합 순서(뒤가 이김): 기본 테마 → 우리 회사 → 고객 → book.yml. 이 파일은 순수 로직 + 파일 읽기만 함.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { readYaml, deepMerge, isPlainObject, BuildError } from "./config.mjs";

export const PROFILE_FILE = "profile.yml";
export const ROLES = ["vendor", "customer"];
const ID_RE = /^[a-z0-9][a-z0-9-]*$/;
const IMAGE_RE = /\.(svg|png|webp|jpe?g)$/i;
// 정체성 값 — 층끼리 병합하지 않고 그 프로필에만 속함
const IDENTITY = ["id", "role", "extends", "name", "short", "logo"];

// 보관함 위치: --profiles > book.yml delivery.profiles_dir(책 기준) > APP_DOCS_PROFILES > ~/.app-docs/profiles
export function profilesDir({ explicit, bookDir, bookSetting, env = process.env, home = os.homedir() } = {}) {
  if (explicit) return { dir: path.resolve(explicit), from: "--profiles" };
  if (bookSetting) return { dir: path.resolve(bookDir || ".", bookSetting), from: "book.yml delivery.profiles_dir" };
  if (env.APP_DOCS_PROFILES) return { dir: path.resolve(env.APP_DOCS_PROFILES), from: "APP_DOCS_PROFILES" };
  return { dir: path.join(home, ".app-docs", "profiles"), from: "기본(~/.app-docs/profiles)" };
}

// 로고: "./a.svg" 또는 { light, dark } → { light, dark } 절대 경로
export function normalizeLogo(logo, base) {
  if (!logo) return null;
  const pick = (v) => (typeof v === "string" && IMAGE_RE.test(v) ? path.resolve(base, v) : null);
  if (typeof logo === "string") { const p = pick(logo); return p ? { light: p, dark: p } : null; }
  if (isPlainObject(logo)) {
    const light = pick(logo.light) || pick(logo.dark), dark = pick(logo.dark) || light;
    return light ? { light, dark } : null;
  }
  return null;
}

// 프로필 안의 파일 경로(테마 글꼴 · 로고 · 고객 양식)를 그 프로필 폴더 기준 절대 경로로
function withBase(raw, base) {
  const p = deepMerge(raw);
  if (isPlainObject(p.theme) && isPlainObject(p.theme.font)) {
    for (const f of Object.values(p.theme.font)) {
      if (isPlainObject(f) && Array.isArray(f.files)) f.files = f.files.map((x) => (typeof x === "string" ? path.resolve(base, x) : { ...x, path: path.resolve(base, x.path) }));
      else if (isPlainObject(f) && typeof f.files === "string") f.files = [path.resolve(base, f.files)];
    }
  }
  if (isPlainObject(p.template)) for (const [k, v] of Object.entries(p.template)) if (typeof v === "string") p.template[k] = path.resolve(base, v);
  return p;
}

function readOne(dir, id) {
  if (!ID_RE.test(String(id))) throw new BuildError(`프로필 이름 형식 오류: ${id} — 영문 소문자 · 숫자 · - 만`);
  const folder = path.join(dir, id);
  const file = path.join(folder, PROFILE_FILE);
  if (!fs.existsSync(file)) {
    const have = listProfiles(dir).filter((p) => !p.error).map((p) => p.id);
    throw new BuildError(`프로필 없음: ${id}`, [`보관함: ${dir}`, have.length ? `등록된 프로필: ${have.join(", ")}` : "등록된 프로필 없음 — node scripts/profile.mjs new <이름> 로 만듦"]);
  }
  const raw = readYaml(file);
  const errors = [];
  if (raw.id != null && raw.id !== id) errors.push(`id(${raw.id})가 폴더 이름(${id})과 다름`);
  if (raw.role != null && !ROLES.includes(raw.role)) errors.push(`role 은 ${ROLES.join(" · ")} 중 하나: ${raw.role}`);
  if (raw.extends != null && !ID_RE.test(String(raw.extends))) errors.push(`extends 는 보관함의 프로필 이름(경로 아님): ${raw.extends}`);
  if (errors.length) throw new BuildError(`프로필 오류: ${file}`, errors);
  return { id, file, folder, role: raw.role || "customer", raw: withBase(raw, folder), logo: normalizeLogo(raw.logo, folder) };
}

// 보관함 목록 — profile.yml 이 있는 하위 폴더만. 읽기 실패는 error 로 표시(fail-soft)
export function listProfiles(dir) {
  if (!dir || !fs.existsSync(dir)) return [];
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!ent.isDirectory() || ent.name.startsWith(".") || !fs.existsSync(path.join(dir, ent.name, PROFILE_FILE))) continue;
    try {
      const p = readOne(dir, ent.name);
      out.push({ id: p.id, role: p.role, name: p.raw.name ?? null, extends: p.raw.extends ?? null, logo: p.logo, folder: p.folder });
    } catch (e) { out.push({ id: ent.name, error: e.message + (e.list?.length ? " — " + e.list.join("; ") : "") }); }
  }
  return out.sort((a, b) => (a.role === b.role ? a.id.localeCompare(b.id) : a.role === "vendor" ? -1 : 1));
}

// 이름 하나 → extends 체인을 따라 [가장 바탕, …, 자기 자신]
export function profileChain(dir, id) {
  const chain = [], seen = new Set();
  let cur = id;
  while (cur) {
    if (seen.has(cur)) throw new BuildError(`프로필 extends 순환: ${[...seen, cur].join(" → ")}`);
    seen.add(cur);
    const p = readOne(dir, cur);
    chain.unshift(p);
    cur = p.raw.extends;
  }
  return chain;
}

// 병합 결과: { id, chain: [id…], vendor, customer, theme, settings, origins }
//   vendor / customer = { id, name, short, logo:{light,dark} } — 체인에서 그 역할의 가장 가까운 프로필
//   theme = 프로필 층들의 테마 병합(기본 테마 · 책 테마는 config 가 앞뒤로 붙임)
//   settings = 정체성 · 테마를 뺀 나머지(보안 표시 · 날짜 형식 · 문서번호 · 쪽 설정 · 표지 · 양식 …) 병합
//   origins = { "theme.color.brand": "gaon", … } 마지막으로 정한 프로필
export function resolveProfile(dir, id) {
  const chain = profileChain(dir, id);
  const pick = (role) => {
    const p = [...chain].reverse().find((c) => c.role === role);
    return p ? { id: p.id, name: p.raw.name ?? p.id, short: p.raw.short ?? null, logo: p.logo } : null;
  };
  const strip = (raw) => { const o = { ...raw }; for (const k of IDENTITY) delete o[k]; return o; };
  const layers = chain.map((c) => strip(c.raw));
  const merged = deepMerge(...layers);
  const origins = {};
  chain.forEach((c, i) => { for (const k of leafKeys(layers[i])) origins[k] = c.id; });
  const { theme = {}, ...settings } = merged;
  return { id, chain: chain.map((c) => c.id), roles: Object.fromEntries(chain.map((c) => [c.id, c.role])), vendor: pick("vendor"), customer: pick("customer"), theme, settings, origins, folders: Object.fromEntries(chain.map((c) => [c.id, c.folder])) };
}

export function leafKeys(obj, prefix = "") {
  const out = [];
  for (const [k, v] of Object.entries(obj || {})) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (isPlainObject(v) && Object.keys(v).length) out.push(...leafKeys(v, key));
    else out.push(key);
  }
  return out;
}

// 보안 표시 · 꼬리표: security: "대외비" | { label, color } · label: "사내 한정"
export function securityOf(settings) {
  const s = settings && settings.security;
  if (typeof s === "string" && s.trim()) return { label: s.trim(), color: "#c00000" };
  if (isPlainObject(s) && s.label) return { label: String(s.label), color: s.color || "#c00000" };
  return null;
}

// 새 프로필 뼈대 (profile.mjs new)
export function profileTemplate({ id, role, extendsId, name }) {
  const vendor = role === "vendor";
  return [
    `# 납품 프로필 — ${vendor ? "우리 회사(수행사) 공통. 보관함에 하나" : "고객사 양식"}. 바꿀 값만 적음(나머지는 ${vendor ? "app-docs 기본" : "extends 한 프로필"} 값).`,
    `# 경로는 이 폴더 기준. 고객 로고 · 양식은 공개 저장소에 올리지 않음.`,
    `id: ${id}`,
    `role: ${role}`,
    extendsId ? `extends: ${extendsId}                 # 보관함의 프로필 이름` : `# extends: <우리 회사 프로필 이름>`,
    `name: { ko: ${name || id} }`,
    `# short: ${name || id}                # 꼬리말 등 좁은 곳에 쓰는 짧은 이름`,
    `# logo: ./logo.svg                 # 또는 { light: ./logo.svg, dark: ./logo-dark.svg } — SVG · PNG(투명 배경)`,
    `theme:                             # 디자인 토큰 — source-format.md 7장과 같은 형식`,
    `  color:`,
    `    # brand: "#163d7a"`,
    `    # brand-soft: "#e6edf8"`,
    `    # table-head: "#163d7a"         # 표 머리 행 배경`,
    `    # on-table-head: "#ffffff"      # 표 머리 행 글자`,
    `  # font: { body: { family: "맑은 고딕", source: system } }`,
    vendor ? `# number: "DD-{year}-{seq:03}-{phase}-{doc}"   # 문서번호 규칙(PDF · DOCX 등 내보내기에서 씀)` : `# security: { label: 대외비, color: "#c00000" }   # 보안 표시 — 웹북 상단 · 표지 · 머리말`,
    `# date: "YYYY. MM. DD."`,
    ""
  ].join("\n");
}
