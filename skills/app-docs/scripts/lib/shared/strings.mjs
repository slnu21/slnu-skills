// 결과물 화면 문구 (언어별). 빌더가 고른 언어의 표만 결과 HTML 에 넣음.
// 이 파일도 런타임과 공용 — import 없이 export const 만 둠.

export const STRINGS = {
  ko: {
    search: "검색", searchPlaceholder: "페이지 · 제목 · 용어 · 본문 검색 (초성 가능)", searchHint: "검색어 입력 — 페이지 제목, 소제목, 용어, 본문 모두 대상",
    noResults: "결과 없음", navMove: "이동", navOpen: "열기", navClose: "닫기",
    onThisPage: "이 페이지", indexTitle: "가나다 색인", toTop: "맨 위로",
    prev: "이전", next: "다음", theme: "밝기 전환", menu: "목차 열기", pages: "페이지 목록", toggleSection: "하위 페이지 펼치기/접기",
    audience: "대상", source: "근거", sectionContents: "이 섹션의 내용", glossary: "용어 사전",
    termClick: "누르면 용어 사전으로 이동", termFilter: "용어 · 뜻 바로 거르기", termCount: "{n}개 용어", termNone: "맞는 용어 없음", all: "전체",
    aud: { all: "공통", user: "사용자", ops: "운영자", dev: "개발자" },
    callout: { note: "참고", tip: "팁", important: "중요", warn: "주의", danger: "위험" },
    roles: { ui: "화면", logic: "로직", data: "데이터", ops: "운영 작업", ext: "외부", flow: "흐름" },
    offline: "단일 HTML · 오프라인 열람", built: "{date} 빌드", published: "{date} 발행", commit: "원본 커밋 {hash}",
    censorOk: "민감 정보 검사 통과 · 가림 {n}건", contact: "문의", version: "문서 버전", zoom: "확대", headingLink: "이 제목 링크", by: "수행", customer: "발주", draft: "초안", security: "보안 등급", project: "사업",
    redactedLabel: "가림", where: "나오는 곳"
  },
  en: {
    search: "Search", searchPlaceholder: "Search pages, headings, terms, text", searchHint: "Type to search page titles, headings, terms and text",
    noResults: "No results", navMove: "move", navOpen: "open", navClose: "close",
    onThisPage: "On this page", indexTitle: "A–Z index", toTop: "Back to top",
    prev: "Previous", next: "Next", theme: "Toggle theme", menu: "Open menu", pages: "Pages", toggleSection: "Expand/collapse",
    audience: "For", source: "Source", sectionContents: "In this section", glossary: "Glossary",
    termClick: "Click to open the glossary", termFilter: "Filter terms", termCount: "{n} terms", termNone: "No matching terms", all: "All",
    aud: { all: "General", user: "User", ops: "Operator", dev: "Developer" },
    callout: { note: "Note", tip: "Tip", important: "Important", warn: "Warning", danger: "Danger" },
    roles: { ui: "UI", logic: "Logic", data: "Data", ops: "Operations", ext: "External", flow: "flow" },
    offline: "Single HTML · works offline", built: "Built {date}", published: "Published {date}", commit: "Commit {hash}",
    censorOk: "Sensitive-data check passed · {n} redacted", contact: "Contact", version: "Document version", zoom: "Zoom", headingLink: "Link to this heading", by: "By", customer: "For", draft: "Draft", security: "Classification", project: "Project",
    redactedLabel: "redacted", where: "Used in"
  }
};

export function fmt(s, vars) {
  return String(s).replace(/\{(\w+)\}/g, (m, k) => (vars && k in vars ? vars[k] : m));
}
