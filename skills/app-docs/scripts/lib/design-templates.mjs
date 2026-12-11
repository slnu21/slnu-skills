// design 모드 뼈대 — SI 산출물 순서(요구사항 → 기능 → 화면 → 데이터 → 인터페이스 → 아키텍처 → 상세 설계 → 화면 디자인)의
// 파트 폴더와 시작 페이지. 페이지 id · 제목 · 표 머리는 references/design-guide.md 와 맞춰 둠.
// 빈 칸은 TODO 로 남기고, 빌드가 통과하도록 링크는 이 뼈대 안의 페이지 id 만 가리킴.

const page = (id, title, summary, body, extra = "") => `---\nid: ${id}\ntitle: ${title}\n${extra}summary: ${summary}\nsources: []\n---\n\n${body.trim()}\n`;

const KO = {
  bookTitle: "설계 문서",
  parts: {
    "00-start": "시작하기", "10-requirements": "요구사항 정의", "20-functions": "기능 정의", "30-screens": "화면 정의",
    "40-data": "데이터 정의", "50-interfaces": "인터페이스 정의", "60-architecture": "아키텍처 정의",
    "65-detail": "상세 설계", "70-design": "화면 디자인", "90-appendix": "부록"
  },
  pages: (p) => ({
    "00-start/00-overview.md": page("overview", "한눈에 보기", `${p}이 무엇이고 어떻게 생겼는지, 이 설계 문서를 읽는 순서.`, `
${p} 한 줄 소개 — TODO(무엇을 · 누구에게 · 왜).

## 전체 구조 {#map}

TODO — 전체 구조 도식(\`::: diagram overview\`)과 번호 설명. 상자 6 ~ 9개.

## 이 문서 읽는 법 {#how-to-read}

| 순서 | 파트 | 답하는 질문 |
|---|---|---|
| 1 | [요구사항 정의](actors) | 누가 무엇을 원하나 · 얼마나 잘 돌아야 하나 |
| 2 | [기능 정의](function-map) | 어떤 기능으로 요구사항을 채우나 |
| 3 | [화면 정의](screen-map) | 사람은 어떤 화면에서 무엇을 하나 |
| 4 | [데이터 정의](storage) | 무엇을 어디에 어떤 모양으로 저장하나 |
| 5 | [인터페이스 정의](interfaces) | 외부 시스템 · 장치와 무엇을 주고받나 |
| 6 | [아키텍처 정의](arch-layers) | 어떤 구조 · 기술로 만드나 |
| 7 | [상세 설계](dd-overview) | 코드가 어떤 모양이 되나 |
| 8 | [화면 디자인](design-principles) | 화면이 어떻게 보이나 |

> [!NOTE]
> 결정은 [결정 기록](decisions)에, 남은 질문은 [미결 사항](open-questions)에 모음.

## 문서 ID 규칙 {#ids}

같은 대상은 문서 전체에서 같은 ID로 부름. 표 · 도식 · 추적표가 이 ID로 이어짐. 한 번 쓴 ID는 바꾸거나 다시 쓰지 않음.

| 대상 | 형식 | 예 | 정의된 곳 |
|---|---|---|---|
| 기능 요구사항 | \`REQ-F-nnn\` | REQ-F-001 | [기능 요구사항](req-functional) |
| 비기능 요구사항 | \`REQ-N-nnn\` | REQ-N-001 | [비기능 요구사항](req-nonfunctional) |
| 기능 | \`FN-nnn\` | FN-001 | [기능 지도](function-map) |
| 화면 | \`SCR-nnn\` | SCR-001 | [화면 목록](screen-map) |
| 인터페이스 | \`IF-nnn\` | IF-001 | [인터페이스 목록](interfaces) |
| 결정 | \`ADR-nnnn\` | ADR-0001 | [결정 기록](decisions) |
| 상세 설계 | \`DD-nn\` | DD-01 | [상세 설계 목록](dd-overview) |
| 테이블 | TODO 명명 규칙 | TODO | [ERD와 명명 규칙](erd) |
`, "type: home\n"),
    "00-start/10-scope.md": page("scope", "범위와 단계", "이번에 만드는 것 · 만들지 않는 것, 단계별 목표.", `
## 범위 {#scope}

| 구분 | 내용 |
|---|---|
| 넣음 | TODO |
| 뺌(비목표) | TODO — 왜 빼는지 함께 |

## 단계 {#phases}

| 단계 | 목표 | 끝났다는 기준 |
|---|---|---|
| P0 | TODO | TODO — 측정할 수 있는 기준 |
| P1 | TODO | TODO |
`),
    "10-requirements/10-actors.md": page("actors", "액터와 유스케이스", "시스템과 상호작용하는 사람 · 시스템, 그리고 그들이 하는 일.", `
## 시스템 컨텍스트 {#context}

TODO — 가운데 시스템, 둘레에 사람 · 외부 시스템 · 장치(\`::: diagram context\`).

## 사람 액터 {#people}

| 액터 | 누구 | 하는 일 | 권한 |
|---|---|---|---|
| TODO | TODO | TODO | TODO |

## 유스케이스 {#usecases}

| ID | 유스케이스 | 액터 | 관련 요구사항 |
|---|---|---|---|
| UC-01 | TODO | TODO | TODO |
`),
    "10-requirements/20-functional.md": page("req-functional", "기능 요구사항", "시스템이 해야 하는 일. 묶음별 표, 우선순위 · 단계 표시.", `
## 우선순위 읽는 법 {#priority}

| 표시 | 뜻 |
|---|---|
| Must | 없으면 그 단계를 끝낼 수 없음 |
| Should | 그 단계에 넣는 것이 목표. 밀리면 다음 단계 |
| Could | 여유가 있으면 |

## TODO 묶음 이름 {#group-1}

| ID | 요구사항 | 우선 | 단계 |
|---|---|---|---|
| REQ-F-001 | TODO — 한 줄에 하나, 확인할 수 있게 | Must | P1 |
`),
    "10-requirements/30-nonfunctional.md": page("req-nonfunctional", "비기능 요구사항", "성능 · 가용성 · 보안 · 데이터 · 확장성 · 배포 · 라이선스 기준.", `
## 성능 {#perf}

| ID | 요구사항 | 기준 | 측정 방법 |
|---|---|---|---|
| REQ-N-001 | TODO | TODO — 숫자(p99 · 처리량 · 시간) | TODO — 누가 어떻게 재나 |

## 보안 {#security}

| ID | 요구사항 | 기준 | 측정 방법 |
|---|---|---|---|
| REQ-N-020 | TODO | TODO | TODO |
`),
    "10-requirements/40-constraints.md": page("constraints", "제약과 확정 사항", "바꿀 수 없는 조건과 이미 정한 것.", `
| 구분 | 내용 | 근거 |
|---|---|---|
| 제약 | TODO — 플랫폼 · 하드웨어 · 법규 · 예산 | TODO |
| 확정 | TODO — 사용자와 정한 것 | [결정 기록](decisions) |
`),
    "20-functions/10-function-map.md": page("function-map", "기능 지도", "기능 묶음과 기능 목록, 요구사항과의 추적표.", `
## 기능 분해 {#map}

TODO — 기능 분해 도식(묶음 → 기능).

## 기능 목록 {#list}

| ID | 기능 | 하는 일 | 요구사항 |
|---|---|---|---|
| FN-001 | TODO | TODO | REQ-F-001 |

## 요구사항 추적 {#trace}

| 요구사항 | 기능 | 확인 방법 |
|---|---|---|
| REQ-F-001 | FN-001 | TODO — 시험 · 측정 · 시연 |
`),
    "20-functions/20-main-flow.md": page("main-flow", "주요 처리 흐름", "가장 중요한 처리 하나가 처음부터 끝까지 지나가는 길.", `
TODO — 순서 도식(\`::: diagram\`, 왼쪽 → 오른쪽, 번호 = 단계)과 단계별 설명.

## 오류 처리 {#errors}

| 단계 | 실패 | 처리 | 사용자에게 보이는 것 |
|---|---|---|---|
| TODO | TODO | TODO | TODO |
`),
    "20-functions/30-states.md": page("states", "상태와 전이", "시스템 상태와 상태를 바꾸는 동작, 상태별로 허용되는 일.", `
TODO — 상태 도식(상태 상자 + 전이 화살표, 라벨 = 동작).

| 상태 | 뜻 | 들어오는 동작 | 허용되는 일 |
|---|---|---|---|
| TODO | TODO | TODO | TODO |
`),
    "30-screens/10-screen-map.md": page("screen-map", "화면 목록과 흐름", "화면 목록 · 화면 사이 이동 · 권한별 접근 · 공통 규칙.", `
## 화면 흐름 {#flow}

TODO — 화면 흐름 도식(화면 상자 + 이동 화살표, 상자에 링크).

## 화면 목록 {#list}

| ID | 화면 | 묶음 | 주 사용자 | 관련 기능 |
|---|---|---|---|---|
| SCR-001 | TODO | TODO | TODO | FN-001 |

## 권한별 접근 {#permissions}

| 화면 | TODO 역할 1 | TODO 역할 2 |
|---|---|---|
| TODO | TODO | TODO |

## 공통 규칙 {#common}

TODO — 막힌 동작 표시 · 빈 상태 · 오류 문구 · 단축키처럼 모든 화면에 같은 규칙.
`),
    "40-data/10-storage.md": page("storage", "저장 구조", "무엇을 어디에 저장하나 — 저장소별 역할 · 보존 정책.", `
| 데이터 | 저장소 | 이유 | 보존 |
|---|---|---|---|
| TODO — 설정 · 상태 · 결과 · 파일 | TODO | TODO | TODO |

## 보존 정책 {#retention}

TODO — 기간 · 용량 · 정리 방식.
`),
    "40-data/20-erd.md": page("erd", "ERD와 명명 규칙", "테이블 관계와 이름 붙이는 규칙.", `
## 명명 규칙 {#naming}

| 대상 | 규칙 | 예 |
|---|---|---|
| 테이블 | TODO — 예: \`<앱코드>_<유형>_<이름>\`, 유형 m 마스터 · h 이력 · d 상세 · s 상태 · q 큐 | TODO |
| 컬럼 | TODO — 소문자 snake_case, 시각은 \`_at\` | TODO |

## ERD {#erd}

TODO — ERD 도식(\`::: diagram\`, 저장소 역할 \`data\`).
`),
    "40-data/30-tables.md": page("tables", "테이블 정의", "테이블마다 컬럼 · 타입 · 필수 · 키 · 기본값 · 설명.", `
## TODO_table — TODO 설명 {#todo-table}

| 컬럼 | 타입 | 필수 | 키 | 기본값 | 설명 |
|---|---|---|---|---|---|
| id | TEXT | ○ | PK | | TODO |
`),
    "40-data/40-codes.md": page("codes", "코드 정의", "상태 · 종류 · 오류 · 알람 같은 코드 값과 화면 표시 이름.", `
## TODO 코드 {#todo-code}

| 값 | 표시 이름 | 뜻 |
|---|---|---|
| \`todo\` | TODO | TODO |
`),
    "50-interfaces/10-interfaces.md": page("interfaces", "인터페이스 목록", "외부 시스템 · 장치와 주고받는 것. 인터페이스마다 방향 · 방식 · 형식 · 오류 처리.", `
| ID | 상대 | 방향 | 방식 | 주기 · 시점 |
|---|---|---|---|---|
| IF-001 | TODO | 보냄 · 받음 | TODO — HTTP · 파일 · 메시지 · 필드버스 | TODO |

## IF-001 TODO {#if-001}

| 항목 | 내용 |
|---|---|
| 형식 | TODO — 필드 표 또는 예시 |
| 순서 | TODO — 주고받는 순서 도식 |
| 오류 · 시간 초과 | TODO |
`),
    "60-architecture/10-layers.md": page("arch-layers", "계층 구조", "구성 요소와 의존 방향.", `
TODO — 계층 도식(위가 화면, 아래가 저장소, 화살표 = 의존 방향).

| 계층 | 맡는 일 | 의존해도 되는 것 |
|---|---|---|
| TODO | TODO | TODO |
`),
    "60-architecture/20-runtime.md": page("arch-runtime", "실행 구조", "실행 중에 무엇이 어떤 순서 · 스레드 · 프로세스로 도는지.", `
TODO — 실행 도식과 성능 기준([비기능 요구사항](req-nonfunctional#perf))을 지키는 방법.
`),
    "60-architecture/30-deployment.md": page("arch-deployment", "배치 구성", "어디에 무엇을 설치하고 어떻게 연결하나.", `
TODO — 배치 도식(PC · 서버 · 외부 시스템, 역할 \`ops\` · \`ext\`)과 구성별 표.
`),
    "60-architecture/40-tech-stack.md": page("tech-stack", "기술 스택과 라이선스", "쓰는 기술과 라이선스 확인 결과.", `
| 영역 | 기술 | 버전 | 라이선스 | 확인 · 주의 |
|---|---|---|---|---|
| TODO | TODO | TODO | TODO — 공식 출처로 확인 | TODO — 판매 · 배포 조건 |
`),
    "60-architecture/50-decisions.md": page("decisions", "결정 기록", "무엇을 왜 정했나. 결정마다 대안과 결과.", `
| ID | 결정 | 상태 | 날짜 |
|---|---|---|---|
| [ADR-0001](#adr-0001) | TODO | 제안 | TODO |

상태: **제안**은 문서에 쓴 상태, 사용자 확인 뒤 **확정**. 뒤집으면 새 ADR을 쓰고 옛것은 「대체됨」.

## ADR-0001 TODO {#adr-0001}

| 항목 | 내용 |
|---|---|
| 결정 | TODO |
| 이유 | TODO |
| 대안 | TODO — 왜 고르지 않았나 |
| 결과 | TODO — 이 결정으로 생기는 일 · 비용 |
`),
    "65-detail/00-overview.md": page("dd-overview", "상세 설계 목록", "구현 전에 정할 상세 설계 항목과 진행 상태.", `
정의 문서가 「무엇을 · 어떤 구조로」라면, 상세 설계는 「코드가 어떤 모양이 되나」를 정함.

| ID | 항목 | 정하는 것 | 상태 |
|---|---|---|---|
| DD-01 | TODO | TODO | 초안 |

상태: **초안** → 리뷰 → **확정**. 확정되면 [미결 사항](open-questions)에서 지움.
`),
    "70-design/10-design-principles.md": page("design-principles", "디자인 원칙", "화면의 방향 · 디자인 토큰 · 테마 · 다국어 · 접근성 · 목업 파일.", `
## 방향 {#direction}

| 결정 | 이유 |
|---|---|
| TODO | TODO — 사용자 · 현장에서 나온 근거 |

## 디자인 토큰 {#tokens}

| 역할 | 값 | 쓰는 곳 |
|---|---|---|
| TODO | TODO | TODO |

## 목업 파일 {#mockup}

| 항목 | 내용 |
|---|---|
| 파일 | \`mockups/<제품>-mockup.html\` — 독립 HTML 한 파일, 가상 데이터 |
| 고정 장면 | \`#<화면>&freeze\` — 캡처용 |
`),
    "90-appendix/10-open-questions.md": page("open-questions", "미결 사항", "아직 정하지 않은 것. 정해지면 해당 페이지 · 결정 기록에 반영하고 여기서 지움.", `
| # | 질문 | 지금 가정 | 정할 사람 · 시점 |
|---|---|---|---|
| 1 | TODO | TODO | TODO |
`)
  })
};

const EN = {
  bookTitle: "Design Document",
  parts: {
    "00-start": "Getting started", "10-requirements": "Requirements", "20-functions": "Functions", "30-screens": "Screens",
    "40-data": "Data", "50-interfaces": "Interfaces", "60-architecture": "Architecture",
    "65-detail": "Detailed design", "70-design": "Visual design", "90-appendix": "Appendix"
  },
  pages: (p) => {
    const t = {
      "00-start/00-overview.md": ["overview", "Overview", `What ${p} is and how to read this document.`, "type: home\n"],
      "00-start/10-scope.md": ["scope", "Scope and phases", "What is in, what is out, and the goal of each phase."],
      "10-requirements/10-actors.md": ["actors", "Actors and use cases", "People and systems around the product and what they do."],
      "10-requirements/20-functional.md": ["req-functional", "Functional requirements", "What the system must do, grouped, with priority and phase."],
      "10-requirements/30-nonfunctional.md": ["req-nonfunctional", "Non-functional requirements", "Performance, availability, security, data, deployment, licensing."],
      "10-requirements/40-constraints.md": ["constraints", "Constraints and decisions", "Fixed conditions and what is already decided."],
      "20-functions/10-function-map.md": ["function-map", "Function map", "Function groups, the function list and traceability."],
      "20-functions/20-main-flow.md": ["main-flow", "Main flow", "The most important process from start to end."],
      "20-functions/30-states.md": ["states", "States", "System states, transitions and what each state allows."],
      "30-screens/10-screen-map.md": ["screen-map", "Screen map", "Screen list, navigation, access by role, common rules."],
      "40-data/10-storage.md": ["storage", "Storage", "What is stored where, and for how long."],
      "40-data/20-erd.md": ["erd", "ERD and naming", "Table relations and naming rules."],
      "40-data/30-tables.md": ["tables", "Tables", "Columns, types, keys and defaults per table."],
      "40-data/40-codes.md": ["codes", "Codes", "Code values and their display names."],
      "50-interfaces/10-interfaces.md": ["interfaces", "Interfaces", "What is exchanged with external systems and devices."],
      "60-architecture/10-layers.md": ["arch-layers", "Layers", "Components and dependency direction."],
      "60-architecture/20-runtime.md": ["arch-runtime", "Runtime", "What runs where and in what order."],
      "60-architecture/30-deployment.md": ["arch-deployment", "Deployment", "What is installed where and how it connects."],
      "60-architecture/40-tech-stack.md": ["tech-stack", "Tech stack and licenses", "Technologies and license checks."],
      "60-architecture/50-decisions.md": ["decisions", "Decisions", "What was decided, why, alternatives and consequences."],
      "65-detail/00-overview.md": ["dd-overview", "Detailed design", "Items to settle before implementation and their status."],
      "70-design/10-design-principles.md": ["design-principles", "Design principles", "Direction, tokens, themes, localization, mockup files."],
      "90-appendix/10-open-questions.md": ["open-questions", "Open questions", "What is not decided yet."]
    };
    const out = {};
    for (const [rel, [id, title, summary, extra = ""]] of Object.entries(t)) {
      // 영어판은 제목 · 요약만 바꾸고 본문 표는 TODO 로 둠(표 머리는 작성자가 언어에 맞게 씀)
      out[rel] = page(id, title, summary, rel === "00-start/00-overview.md"
        ? `${p} in one line — TODO.\n\n## How to read {#how-to-read}\n\n| Order | Part | Question it answers |\n|---|---|---|\n| 1 | [Requirements](actors) | Who wants what, how well must it run |\n| 2 | [Functions](function-map) | Which functions meet the requirements |\n| 3 | [Screens](screen-map) | What people do on which screen |\n| 4 | [Data](storage) | What is stored where |\n| 5 | [Interfaces](interfaces) | What is exchanged with other systems |\n| 6 | [Architecture](arch-layers) | Structure and technology |\n| 7 | [Detailed design](dd-overview) | What the code looks like |\n| 8 | [Visual design](design-principles) | How screens look |\n\nDecisions are in [Decisions](decisions); open items in [Open questions](open-questions).\n`
        : "TODO\n", extra);
    }
    return out;
  }
};

export function designPages(lang, product) {
  const L = lang === "ko" ? KO : EN;
  return { parts: L.parts, pages: L.pages(product), bookTitle: L.bookTitle };
}
export const designTitle = { ko: KO.bookTitle, en: EN.bookTitle };
