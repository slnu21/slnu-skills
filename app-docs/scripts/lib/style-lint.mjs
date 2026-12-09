// 문체 검사 (한국어 명사 종결형). 오탐이 있을 수 있어 오류가 아니라 경고 · 제안으로만 보고함.
//   polite-ending : ~습니다 · ~해요 같은 높임 종결 → warn
//   plain-ending  : ~한다 · ~이다 같은 평서 종결 → warn
//   redundant-im  : 명사로 끝낼 수 있는데 「~임」을 붙인 경우 → info
// 검사에서 빼는 것: frontmatter · 코드 블록 · 인라인 코드 · HTML 태그 · 링크 주소 · 따옴표 안 UI 문구
import { jongseongIndexOf } from "./shared/hangul.mjs";

const POLITE = /(습니다|입니다|니다|십시오|세요|해요|에요|예요|어요|아요|여요|지요|네요|군요|거든요|잖아요|죠)$/;
// 「다」로 끝나는 명사 (평서 종결로 보지 않음)
const NOUN_DA = new Set(["바다", "수다", "다다", "판다", "보다"]);
// 「임」으로 끝나는 명사 (생략 제안 대상 아님)
const NOUN_IM = new Set(["게임", "모임", "타임", "프레임", "네임"]);
// 받침 있는 어간 + 「이다/히다/기다」 계열 동사의 명사형 (움직임 · 깜박임 · 붙임 …) — 「~임 생략」 대상 아님
const VERB_IM_STEMS = ["움직", "깜박", "깜빡", "반짝", "번쩍", "흔들", "끄덕", "출렁", "붙", "속", "먹", "녹", "줄", "늘", "기울", "덮", "섞", "꺾", "깎", "끓", "닦", "묶", "쌓", "놓", "읽", "갇", "닫", "밟", "박", "끼", "숙", "높", "낮", "좁", "넓", "굳", "익", "죽", "삭", "붉", "식", "꾸밈"];

const HANGUL = /[가-힣]/;

function stripInline(s) {
  return s
    .replace(/`[^`]*`/g, " ")                       // 인라인 코드
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")          // 이미지
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (m, a, b) => b || a)  // [[용어]] · [[용어|표시]]
    .replace(/\[#\d+\]/g, " ")                      // [#2] 번호 참조
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")        // 링크 → 글자만
    .replace(/<[^>]+>/g, " ")                       // HTML 태그
    .replace(/「[^」]*」|『[^』]*』|“[^”]*”|"[^"]*"/g, "「」") // UI 문구 · 인용 (자리만 남김)
    .replace(/\*\*|__|~~/g, "")
    .replace(/^\s*>\s*(\[![A-Z]+\]\s*)?/, "")      // 인용 · 콜아웃 표시
    .replace(/^\s*(?:[-*+]|\d+[.)])\s+/, "")        // 목록 표시
    .replace(/^\s*#{1,6}\s+/, "");                  // 제목 표시
}

function sentencesOf(line) {
  return line.split(/(?<=[.!?。])\s+/).map((s) => s.trim()).filter(Boolean);
}

function lastWord(sentence) {
  const s = sentence.replace(/[\s.!?。…:;,)\]」』"'”’—–-]+$/u, "");
  const words = s.split(/\s+/);
  return words[words.length - 1] || "";
}

export function checkSentence(sentence) {
  if (!HANGUL.test(sentence)) return null;
  const w = lastWord(sentence);
  if (!w || !HANGUL.test(w.slice(-1))) return null;
  if (POLITE.test(w)) return { rule: "polite-ending", level: "warn" };
  if (w.endsWith("다") && w.length >= 2 && !NOUN_DA.has(w)) return { rule: "plain-ending", level: "warn" };
  // 「명사 + 임」만 제안: 앞 음절에 받침이 있을 때(화면임 · 기능임). 「보임 · 쓰임」 같은 동사 명사형과
  // 「놓임 · 쌓임 · 묶임」(받침 ㅎ · ㄲ · ㄶ)은 제외
  if (w.endsWith("임") && w.length >= 2 && !NOUN_IM.has(w) && !VERB_IM_STEMS.some((s) => w.slice(0, -1).endsWith(s))) {
    const j = jongseongIndexOf(w.charAt(w.length - 2));
    if (j > 0 && ![2, 6, 27].includes(j)) return { rule: "redundant-im", level: "info" };
  }
  return null;
}

export const HINTS = {
  "polite-ending": "명사 종결형으로 (예: 「저장합니다」 → 「저장함」)",
  "plain-ending": "명사 종결형으로 (예: 「표시한다」 → 「표시함」)",
  "redundant-im": "명사로 끝낼 수 있으면 「임」 생략 (예: 「기본 화면임」 → 「기본 화면」)"
};

// md 원문 전체 검사. lang 이 ko 가 아니면 검사하지 않음.
export function lintMarkdown(md, { lang = "ko" } = {}) {
  if (lang !== "ko") return [];
  const lines = String(md || "").split(/\r?\n/);
  const out = [];
  let i = 0, fence = null;
  if (lines[0] && lines[0].trim() === "---") {
    for (i = 1; i < lines.length; i++) if (lines[i].trim() === "---") { i++; break; }
  }
  for (; i < lines.length; i++) {
    const raw = lines[i];
    const f = raw.match(/^\s*(```|~~~)/);
    if (f) { fence = fence === f[1] ? null : fence || f[1]; continue; }
    if (fence) continue;
    if (/^\s*(:::|<!--|-->|\|?\s*:?-{3,})/.test(raw) || !raw.trim()) continue;
    const cells = raw.includes("|") && /^\s*\|/.test(raw) ? raw.split("|") : [raw];
    for (const cell of cells) {
      const text = stripInline(cell);
      for (const s of sentencesOf(text)) {
        const hit = checkSentence(s);
        if (hit) out.push({ line: i + 1, text: s.length > 60 ? s.slice(0, 57) + "…" : s, ...hit, hint: HINTS[hit.rule] });
      }
    }
  }
  return out;
}
