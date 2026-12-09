// 민감 정보 검사 · 가림.
//   scan(text, { book, allow })  → 찾은 항목 목록
//   redact(text, findings, lang) → 가린 본문 + 가린 건수
// 등급: block = 반드시 가림(결과물에 남으면 안 됨) · warn = 사람이 확인할 목록
// 책마다 기준이 다름: 설명서(고객 전달물)는 내부 주소 · 사설 IP 까지 block.

// 값이 아니라 자리 표시인 경우 (가리지 않음)
const PLACEHOLDER = /^(?:<[^>]*>|\$\{[^}]*\}|\$[A-Z_][A-Z0-9_]*|%[A-Z_]+%|\*{3,}|x{3,}|\.{3}|…|your[-_]|example|changeme|placeholder|dummy|sample|process\.env|os\.environ|env\(|getenv|\[가림|\[redacted)/i;
// 값 자리에 타입 · 설명이 온 경우 (예: "password: string")
const TYPE_WORD = /^(?:string|number|boolean|null|undefined|none|true|false|required|optional|text|필수|선택)$/i;

// label: 가림 표시에 들어갈 이름 (ko / en)
export const RULES = [
  { id: "private-key", label: ["개인 키", "private key"], re: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, level: { manual: "block", handover: "block" } },
  { id: "aws-key", label: ["접근 키", "access key"], re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g, level: { manual: "block", handover: "block" } },
  { id: "github-token", label: ["토큰", "token"], re: /\bgh[pousr]_[A-Za-z0-9]{30,}\b/g, level: { manual: "block", handover: "block" } },
  { id: "slack-token", label: ["토큰", "token"], re: /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g, level: { manual: "block", handover: "block" } },
  { id: "api-key", label: ["API 키", "API key"], re: /\b(?:sk-[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{35})\b/g, level: { manual: "block", handover: "block" } },
  { id: "jwt", label: ["토큰", "token"], re: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, level: { manual: "block", handover: "block" } },
  { id: "url-credential", label: ["접속 정보", "credentials"], re: /\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@'"`]+:([^\s/@'"`]+)@[^\s'"`)]+/gi, group: 1, level: { manual: "block", handover: "block" } },
  { id: "secret-assign", label: ["비밀 값", "secret"], re: /(?<![A-Za-z0-9_])(?:password|passwd|pwd|secret|token|api[_-]?key|access[_-]?key|client[_-]?secret|비밀번호|암호)(?![A-Za-z0-9_])["']?\s*[:=]\s*["']?([^\s"'`,;]{4,})/gi, group: 1, level: { manual: "block", handover: "block" } },
  { id: "rrn", label: ["주민등록번호", "national ID"], re: /\b\d{6}-[1-4]\d{6}\b/g, level: { manual: "block", handover: "block" } },
  { id: "local-path", label: ["사용자 경로", "user path"], re: /\b[A-Za-z]:\\Users\\[^\\\s"'`]+|\/(?:home|Users)\/[^/\s"'`]+/g, level: { manual: "block", handover: "warn" } },
  { id: "private-ip", label: ["내부 주소", "internal address"], re: /\b(?:10\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])|192\.168)\.\d{1,3}\.\d{1,3}\b/g, level: { manual: "block", handover: "warn" } },
  { id: "internal-host", label: ["내부 주소", "internal host"], re: /\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:internal|corp|intra|lan|local)\b/gi, level: { manual: "block", handover: "warn" } },
  { id: "phone", label: ["전화번호", "phone"], re: /\b01[016789]-?\d{3,4}-?\d{4}\b/g, level: { manual: "warn", handover: "warn" } },
  { id: "email", label: ["메일 주소", "email"], re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, level: { manual: "warn", handover: "warn" } }
];

// 늘 허용하는 값: 예시용 도메인 · 루프백
const ALWAYS_ALLOW = [/@example\.(?:com|org|net)$/i, /^127\./, /\blocalhost\b/i, /\.example\.(?:com|org|net)/i];

function lineCol(text, index) {
  let line = 1, last = -1;
  for (let i = 0; i < index; i++) if (text.charCodeAt(i) === 10) { line++; last = i; }
  return { line, col: index - last };
}

function allowed(value, allow) {
  if (ALWAYS_ALLOW.some((re) => re.test(value))) return true;
  return (allow || []).some((a) => (a instanceof RegExp ? a.test(value) : value === a || value.toLowerCase() === String(a).toLowerCase()));
}

// book: "manual" | "handover"  allow: 허용 값(문자열·정규식) — 예: book.yml 의 문의 메일
export function scan(text, { book = "handover", allow = [] } = {}) {
  const src = String(text || "");
  const found = [];
  for (const rule of RULES) {
    const level = rule.level[book];
    if (!level) continue;
    rule.re.lastIndex = 0;
    let m;
    while ((m = rule.re.exec(src))) {
      const value = rule.group ? m[rule.group] : m[0];
      if (!value) continue;
      const start = rule.group ? m.index + m[0].lastIndexOf(value) : m.index;
      if (PLACEHOLDER.test(value) || TYPE_WORD.test(value) || allowed(value, allow)) continue;
      // 앞선(더 구체적인) 규칙이 잡은 구간과 겹치면 건너뜀 (예: url-credential 과 겹치는 email)
      if (found.some((f) => start < f.end && start + value.length > f.start)) continue;
      found.push({ rule: rule.id, level, label: rule.label, value, start, end: start + value.length, ...lineCol(src, start) });
    }
  }
  return found.sort((a, b) => a.start - b.start);
}

// block 등급만 가림. warn 은 그대로 두고 보고만 함. 반환: { text, count }
export function redact(text, findings, lang = "ko") {
  const src = String(text || "");
  const blocks = findings.filter((f) => f.level === "block").sort((a, b) => b.start - a.start);
  let out = src;
  for (const f of blocks) {
    const mark = lang === "en" ? `[redacted: ${f.label[1]}]` : `[가림: ${f.label[0]}]`;
    out = out.slice(0, f.start) + mark + out.slice(f.end);
  }
  return { text: out, count: blocks.length };
}
