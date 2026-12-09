// 한글 초성 · 가나다 색인 · 초성 검색.
// 빌더(Node)와 결과 HTML 안의 런타임 스크립트가 함께 씀 — 빌더가 `export` 를 떼고 그대로 넣으므로
// 이 파일에는 import 를 쓰지 않고, 최상위에 `export function` / `export const` 만 둠.

export const CHOSEONG = ["ㄱ", "ㄲ", "ㄴ", "ㄷ", "ㄸ", "ㄹ", "ㅁ", "ㅂ", "ㅃ", "ㅅ", "ㅆ", "ㅇ", "ㅈ", "ㅉ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ"];
export const INDEX_LETTERS = ["ㄱ", "ㄴ", "ㄷ", "ㄹ", "ㅁ", "ㅂ", "ㅅ", "ㅇ", "ㅈ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ"];
// 자음 단독 글리프는 작게 보이므로 색인에는 음절로 표시함
export const INDEX_LABELS = { "ㄱ": "가", "ㄴ": "나", "ㄷ": "다", "ㄹ": "라", "ㅁ": "마", "ㅂ": "바", "ㅅ": "사", "ㅇ": "아", "ㅈ": "자", "ㅊ": "차", "ㅋ": "카", "ㅌ": "타", "ㅍ": "파", "ㅎ": "하" };
export const LATIN_KEY = "A–Z";
export const OTHER_KEY = "#";

const SYLLABLE_FIRST = 0xac00;
const SYLLABLE_LAST = 0xd7a3;
const DOUBLE_TO_BASE = { "ㄲ": "ㄱ", "ㄸ": "ㄷ", "ㅃ": "ㅂ", "ㅆ": "ㅅ", "ㅉ": "ㅈ" };

export function isSyllable(ch) {
  const c = ch.charCodeAt(0);
  return c >= SYLLABLE_FIRST && c <= SYLLABLE_LAST;
}

// 음절의 초성 (음절이 아니면 null)
export function choseongOf(ch) {
  if (!ch || !isSyllable(ch)) return null;
  return CHOSEONG[Math.floor((ch.charCodeAt(0) - SYLLABLE_FIRST) / 588)];
}

// 음절의 받침 번호 (0 = 받침 없음, 4 = ㄴ, 8 = ㄹ …). 음절이 아니면 -1
export function jongseongIndexOf(ch) {
  if (!ch || !isSyllable(ch)) return -1;
  return (ch.charCodeAt(0) - SYLLABLE_FIRST) % 28;
}

// 용어의 색인 묶음 키: ㄱ…ㅎ(쌍자음은 기본 자음으로) · "A–Z" · "#"
export function indexKey(term) {
  const first = String(term || "").trim().charAt(0);
  if (!first) return OTHER_KEY;
  const cho = choseongOf(first);
  if (cho) return DOUBLE_TO_BASE[cho] || cho;
  if (/[A-Za-z]/.test(first)) return LATIN_KEY;
  return OTHER_KEY;
}

export function indexLabel(key) {
  return INDEX_LABELS[key] || key;
}

// 색인 묶음의 표시 순서: 가나다 → A–Z → #
export function indexOrder(key) {
  const i = INDEX_LETTERS.indexOf(key);
  if (i >= 0) return i;
  return key === LATIN_KEY ? 100 : 200;
}

// 문자열의 음절을 초성으로 바꿈 ("보관함" → "ㅂㄱㅎ"). 음절이 아닌 글자는 그대로 둠
export function toChoseong(text) {
  let out = "";
  for (const ch of String(text || "")) out += choseongOf(ch) || ch;
  return out;
}

// 검색어가 초성만으로 이뤄졌는지 (공백 허용, 최소 1자)
export function isChoseongQuery(q) {
  const s = String(q || "").replace(/\s+/g, "");
  return s.length > 0 && /^[ㄱ-ㅎ]+$/.test(s);
}

// 검색 일치: 일반 부분 일치, 또는 초성 검색어면 초성 비교. 대소문자 · 공백 무시
export function matches(query, text) {
  const q = String(query || "").toLowerCase().replace(/\s+/g, "");
  if (!q) return false;
  const t = String(text || "").toLowerCase().replace(/\s+/g, "");
  if (t.indexOf(q) >= 0) return true;
  return isChoseongQuery(q) && toChoseong(t).indexOf(q) >= 0;
}
