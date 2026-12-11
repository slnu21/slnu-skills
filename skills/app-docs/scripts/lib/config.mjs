// 설정 읽기: book.yml + 테마 병합(기본 → 조직 테마 extends → 납품 프로필[우리 회사 → 고객] → book.yml 에 직접 적은 theme 값).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { yaml } from "./deps.mjs";
import { profilesDir, resolveProfile } from "./profile.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const SKILL_ROOT = path.resolve(HERE, "..", "..");
export const ASSETS = path.join(SKILL_ROOT, "assets");

export class BuildError extends Error {
  constructor(msg, list) { super(msg); this.list = list || []; }
}

export function readYaml(file) {
  try {
    return yaml.load(fs.readFileSync(file, "utf8")) || {};
  } catch (e) {
    throw new BuildError(`YAML 읽기 실패: ${file}\n  ${e.message.split("\n")[0]}`);
  }
}

export function isPlainObject(v) { return v && typeof v === "object" && !Array.isArray(v); }

// 깊은 병합: 뒤가 앞을 덮음. 배열 · 값은 통째로 교체. null 은 "지움"
export function deepMerge(...layers) {
  const out = {};
  for (const layer of layers) {
    if (!isPlainObject(layer)) continue;
    for (const [k, v] of Object.entries(layer)) {
      if (isPlainObject(v) && isPlainObject(out[k])) out[k] = deepMerge(out[k], v);
      else if (isPlainObject(v)) out[k] = deepMerge(v);
      else out[k] = v;
    }
  }
  return out;
}

// 언어별 값: "문자열" 또는 { ko: …, en: … }
export function loc(v, lang, fallbackLang) {
  if (isPlainObject(v)) return v[lang] ?? (fallbackLang ? v[fallbackLang] : undefined) ?? Object.values(v)[0];
  return v;
}

// 테마 파일 체인 해석 — extends 는 그 파일 기준 상대 경로, 여러 단계 가능(순환 금지)
// profileThemes: 조직 테마 위 · 책 값 아래에 끼우는 납품 프로필 테마(경로는 이미 절대 경로)
export function resolveTheme(bookTheme, bookDir, profileThemes = []) {
  const layers = [readYaml(path.join(ASSETS, "theme", "default.yml"))];
  const chain = [];
  const seen = new Set();
  let ext = bookTheme && bookTheme.extends, base = bookDir;
  while (ext) {
    const file = path.resolve(base, ext);
    if (seen.has(file)) throw new BuildError(`테마 extends 순환: ${file}`);
    if (!fs.existsSync(file)) throw new BuildError(`테마 파일 없음: ${file}`);
    seen.add(file);
    const t = readYaml(file);
    chain.unshift({ file, theme: t });
    ext = t.extends; base = path.dirname(file);
  }
  // 조직 테마(우리 회사 공통)는 납품 프로필 아래 — 고객 프로필의 색 · 로고가 이겨야 함. 책에 직접 적은 값은 맨 위
  for (const c of chain) layers.push(withBase(c.theme, path.dirname(c.file)));
  layers.push(...profileThemes);
  if (bookTheme) { const own = { ...bookTheme }; delete own.extends; layers.push(withBase(own, bookDir)); }
  const theme = deepMerge(...layers);
  delete theme.extends;
  return theme;
}

// 테마 안의 파일 경로(폰트 · 로고)를 그 테마 파일 기준 절대 경로로 바꿔 둠
function withBase(theme, base) {
  const t = deepMerge(theme);
  if (isPlainObject(t.font)) {
    for (const key of Object.keys(t.font)) {
      const f = t.font[key];
      if (isPlainObject(f) && Array.isArray(f.files)) f.files = f.files.map((p) => path.resolve(base, p));
      else if (isPlainObject(f) && typeof f.files === "string") f.files = [path.resolve(base, f.files)];
    }
  }
  if (typeof t.logo === "string" && /\.(svg|png|webp|jpe?g)$/i.test(t.logo)) t.logo = path.resolve(base, t.logo);
  return t;
}

const BOOK_DEFAULTS = {
  languages: ["ko"],
  manual: { title: { ko: "사용 설명서", en: "User Guide" }, output: "manual.html" },
  handover: { title: { ko: "개발 인수인계", en: "Developer Handover" }, output: "handover.html", manual_link: "manual.html", release_count: 3 },
  layout: {},
  censor: { allow: [] }
};

// opts: { profile: 이름 | "none" (book.yml delivery.profile 대신), profilesDir: 보관함 경로 }
export function loadBook(bookDir, opts = {}) {
  const file = path.join(bookDir, "book.yml");
  if (!fs.existsSync(file)) throw new BuildError(`book.yml 없음: ${file}`);
  const raw = readYaml(file);
  const book = deepMerge(BOOK_DEFAULTS, raw);
  const errors = [];
  if (!book.product) errors.push("book.yml: product(제품 이름) 필요");
  if (!Array.isArray(book.languages) || !book.languages.length) errors.push("book.yml: languages 는 하나 이상의 목록");
  for (const l of book.languages || []) if (!/^[a-z]{2}(-[A-Z]{2})?$/.test(l)) errors.push(`book.yml: 언어 코드 형식 오류 — ${l}`);
  if (raw.delivery != null && !isPlainObject(raw.delivery)) errors.push("book.yml: delivery 는 { profile: …, project: … } 형태");
  if (errors.length) throw new BuildError("설정 오류", errors);
  book.dir = bookDir;
  book.delivery = deliveryOf(raw.delivery || {}, bookDir, opts);
  book.theme = resolveTheme(raw.theme, bookDir, book.delivery.profile ? [book.delivery.profile.theme] : []);
  if (raw.logo && typeof raw.logo === "string" && /\.(svg|png|webp|jpe?g)$/i.test(raw.logo)) book.logo = path.resolve(bookDir, raw.logo);
  else if (book.theme.logo) book.logo = book.theme.logo;
  if (raw.layout && raw.layout.content_width) book.theme.size["content-width"] = cssLen(raw.layout.content_width);
  return book;
}

// 납품 설정: 프로필(보관함에서 이름으로) + 사업 정보. --profile 이 book.yml 보다 우선, "none" 이면 프로필 없이
function deliveryOf(d, bookDir, opts) {
  const id = opts.profile !== undefined && opts.profile !== null ? opts.profile : d.profile;
  const out = { ...d, profile: null, profilesDir: null };
  if (id && id !== "none") {
    const where = profilesDir({ explicit: opts.profilesDir, bookDir, bookSetting: d.profiles_dir });
    out.profilesDir = where;
    out.profile = resolveProfile(where.dir, String(id));
  }
  return out;
}

export function cssLen(v) { return typeof v === "number" ? v + "px" : String(v); }
