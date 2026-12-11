# Source format — 원본 폴더 · book.yml · md 문법 · 용어 · 화면 · 테마

## 1. 폴더 구조

```
<book>/                         기본: 앱 저장소의 docs/app-docs/
  book.yml                      설정 (제품 · 언어 · 문의처 · 테마 · 출력 이름)
  glossary.md                   용어 정본 — 두 책 · 모든 언어 공용
  .progress.md                  작업 진행 기록 (세션 이어가기)
  screens/                      화면 정의 <id>.yml + 이미지 + <id>.capture.json(캡처 결과)
    <lang>/                     (선택) 언어별 덮어쓰기 — 같은 이름이 있으면 이쪽 우선
  diagrams/                     도식 <id>.svg   (diagrams/<lang>/ 덮어쓰기 가능)
  images/                       (선택) 본문 일반 이미지
  manual/<lang>/                설명서 원본
  handover/<lang>/              인수인계 원본
  dist/                         빌드 결과 (gitignore 권장 — 배포 방식은 팀 결정)
```

책 안은 **파트 › 섹션 › 페이지** 3단계:

```
manual/ko/
  00-start/                     파트 폴더 — 이름 앞 숫자가 순서
    _part.yml                   title: 시작하기
    00-home.md                  페이지 (type: home → 표지)
    10-screens.md
  10-user/
    _part.yml                   title: 사용자 안내
    10-tasks/                   섹션 폴더 — 왼쪽 트리에서 접고 펴짐
      index.md                  섹션 개요 (짧은 소개만 — 하위 페이지 카드는 자동)
      10-list.md                섹션 안 페이지
      20-add.md
  90-appendix/
    _part.yml                   title: 부록
    90-glossary.md              type: glossary → 용어 사전 목록 자동
```

- 섹션 폴더 안에 또 폴더를 만들면 오류(4단계 금지). 커지면 섹션을 둘로 나눔.
- `_` · `.` 로 시작하는 파일은 페이지가 아님.
- 용어 사전 페이지가 없으면 「부록」 끝에 자동으로 붙음.

## 2. book.yml

```yaml
product: Taskboard
version: 1.4.0                    # 표지 · 바닥 정보에 표시
tagline: { ko: 팀의 할 일을 보드로 모아 관리하는 앱, en: ... }   # 언어별 값은 { ko:, en: } 형태 어디서나 가능
languages: [ko, en]               # 빌드 1회 = 언어 1개. 여러 개면 출력 이름에 .ko/.en 이 붙음
logo: ./logo.svg                  # (선택) 없으면 제품 이름 첫 글자
copyright: © 2026 회사
contact:                          # 설명서 표지 · 바닥에 표시. 검열 허용 목록에도 자동 추가
  - { label: { ko: 기술 지원, en: Support }, value: support@example.com }
manual:   { title: { ko: 사용 설명서, en: User Guide }, output: manual.html }
handover: { title: { ko: 개발 인수인계, en: Developer Handover }, output: handover.html,
            manual_link: manual.html,  # 인수인계 → 설명서 링크가 가리킬 경로(배포 위치 기준 상대 경로)
            repo: ../.. }              # (선택) 커밋 해시를 읽을 저장소 — 기본은 원본 폴더 위치
censor: { allow: [ops@example.com] }   # 검열에서 허용할 값
capture: { base_url: http://localhost:5173 }   # screens 의 url 이 "/경로" 일 때 앞에 붙음
layout: { content_width: 900 }
theme: { extends: ./org-theme.yml, color: { brand: "#0a7" } }   # 7장 참고
delivery:                         # (선택) 납품 프로필 — delivery-profile.md
  profile: gaon                   # 보관함의 프로필 이름. 빌드 때 --profile 로 바꿔 끼움, none 이면 없이
  profiles_dir: ../../profiles    # (선택) 보관함 위치(이 파일 기준). 없으면 APP_DOCS_PROFILES → ~/.app-docs/profiles
  project: { name: 가온시 통합 예약 시스템 구축 사업, code: RSV }   # 표지 아래 「사업」
  status: draft                   # draft 면 상단에 「초안」 · PDF 워터마크
  # PDF 내보내기용(phase · people · revisions · deliverables) — delivery-profile.md 6장
```

## 3. 페이지 md

```md
---
id: task-list                # 고정 id (영문 소문자 · 숫자 · -). 없으면 파일 이름에서. 앱 도움말 링크가 씀
title: 할 일 목록
summary: 보드별로 할 일을 모아 보는 기본 화면.   # 섹션 카드 · 검색에 쓰임. 없으면 첫 문단 첫 문장
audience: user               # 설명서만: user | ops  → 「대상」 칩
sources: [src/ui/pages/TaskList.tsx]   # 이 페이지의 근거 소스 — 갱신 모드 · 인수인계 칩
type: page                   # page(기본) | home(표지) | glossary(용어 사전)
---

첫 문단은 요약(lead)으로 크게 표시됨. 본문 제목은 ## 부터(# 쓰지 않음).

## 화면 구성 {#screen}          ← {#id} 로 제목 id 고정 (링크 · 도움말 대상이면 꼭)
```

### 문법 요약

| 문법 | 결과 |
|---|---|
| `::: screen <id> "캡션"` … `:::` | 화면 캡처 + 번호 상자. 안의 **번호 목록 = 영역 설명**(개수가 screens/<id>.yml 의 regions 수와 같아야 함). 캡션 생략 시 yml 의 caption |
| `::: diagram <id> "캡션"` … `:::` | diagrams/<id>.svg 인라인 + (선택) 번호 목록 → SVG 의 data-step 과 연동 |
| `[#2]` | 바로 앞 화면 · 도식의 2번 참조(빨간 원, 마우스를 올리면 그림 강조) |
| `[#2@tasks-list]` | 이 페이지의 특정 화면 · 도식(`::: screen tasks-list`)의 2번. **한 페이지에 그림이 둘 이상이면 이 형식을 씀** — 빌드가 경고함 |
| `[[보관함]]` · `[[보관함\|이 기능]]` | 용어 명시 연결. 그 밖의 용어는 **페이지마다 첫 등장 자동 연결**(두 글자 이상 · `auto: false` 아닌 용어만 — 한 글자 용어는 `[[ ]]` 로) |
| `> [!NOTE]` `[!TIP]` `[!IMPORTANT]` `[!WARNING]` `[!CAUTION]` | 콜아웃: 참고 · 팁 · 중요 · 주의 · 위험 |
| `[글](page-id)` · `[글](page-id#heading)` · `[글](#heading)` | 내부 링크(빌드 때 검사). 파일 경로(`../x.md`)는 쓰지 않음 |
| `[글](manual:page-id#heading)` | 인수인계 → 설명서 링크(설명서 쪽 id 도 검사). 설명서에서 `handover:` 는 오류 |
| `::: details 질문` … `:::` | 접고 펴는 문답(FAQ) |
| `::: cards` + `- [제목](id) — 설명` | 카드 묶음(표지의 「어디서부터 볼까」 등) |
| 번호 목록 `1.` | 회색 사각 번호의 「따라 하는 순서」 |
| `![설명](images/x.png)` | 본문 이미지(파일로 내장). 외부 URL 이미지는 오프라인에서 안 보여 경고 |
| HTML | 그대로 통과. 예: `<kbd>/</kbd>`, `<p class="release"><code>v1.4.0</code> 2026-11-28</p>` |

## 4. glossary.md

```md
## 보관함 {#archive}                ← 표제어 + 고정 id(필수)
- en: archive                        ← 원어 / 영어판 표제어
- aliases: 보관 목록, 아카이브        ← 본문에서 같은 용어로 알아볼 다른 표기
- audience: all                    ← all · user · ops · dev   (dev 는 설명서에 실리지 않음)
- auto: false                      ← 자동 연결 제외(너무 흔하거나 뜻이 갈리는 말 — 「할 일」 같은)
- def_en: Where done tasks go …    ← 영어판 정의
- aliases_en: archived list

보관 기간이 지난 완료 할 일이 옮겨지는 곳. 목록에는 안 보이지만 검색과 복원 가능.   ← 정의(한 문단, 명사 종결)
```

- 정의는 툴팁에 그대로 나가므로 1~2문장. 자세한 설명은 본문 페이지에 두고 링크 · 「나오는 곳」이 이어 줌.
- 「나오는 곳」은 빌드가 자동으로 채움.

## 5. screens/<id>.yml

```yaml
image: tasks-list.webp            # 캡처 결과(또는 직접 넣은 이미지). WebP 권장(작음)
caption: { ko: 할 일 목록 — 샘플 데이터 「디자인팀 보드」, en: ... }
display_scale: 2                  # (선택) 직접 넣은 이미지의 배율 — 문서에는 이미지 px ÷ 이 값 크기로 보임
capture:                          # 없으면 직접 넣은 이미지로 보고 캡처를 건너뜀
  url: ../../app/index.html       # yml 기준 상대 경로 · http(s) · "/경로"(book.yml capture.base_url)
  viewport: [1280, 760]           # [폭, auto] 또는 full_page: true → 페이지 전체 높이(최대 max_height, 기본 4000)
  scale: 1                        # 2 = 선명. 문서에는 「CSS 크기」(이미지 ÷ scale)로 보이고 더 키우지 않음
  format: webp                    # webp | png | jpeg (기본: image 확장자) · quality: 90
  wait: 300                       # 불러온 뒤 기다릴 ms
  device: { mobile: true, touch: true, user_agent: "Mozilla/5.0 (iPhone; …)" }   # (선택) 모바일 흉내
  init: ./seed/init.js            # (선택) 페이지가 뜨기 전 실행 — 코드 문자열 · .js 파일 · 목록
  shared_session: false           # 기본 false: 화면마다 새 브라우저 컨텍스트(저장소 · 쿠키 분리). true 면 앞 화면 상태를 이어 씀
  steps:                          # 화면 상태 만들기 — 위에서부터 차례로
    - click: "#newBtn"            # 누른 뒤 스크롤은 원래대로(keep_scroll: true 면 그대로)
    - type: { selector: ".search", text: "#디자인" }
    - key: Enter
    - hover: ".card"
    - waitFor: ".modal.open"
    - wait: 200
    - eval: "localStorage.setItem('k', '1')"     # 페이지 안에서 실행할 코드
    - script: ./seed/tasks.js                    # 공용 시드 스크립트 파일(여러 화면이 함께 씀)
    - reload: true                               # 넣은 데이터를 앱이 다시 읽게
    - scroll: { selector: "#trend", offset: 64 } # 고정 머리막대 높이만큼 덜 내림
  clip: ".modal"                  # (선택) 이 요소 둘레만 · clip_margin: 16
  # 데스크톱 창(Windows): kind: window, process: MyApp, title: "부분 제목", launch: ./bin/MyApp.exe, wait_sec: 8
regions:                          # 번호 순서 = 본문 영역 설명 순서
  - { n: 1, selector: "[data-doc=boards]", label: { ko: 보드 목록 } }   # 웹: CSS 셀렉터
  - { n: 2, text: "새 할 일", pad: 6 }                                  # 웹: 보이는 글자로 · pad: 상자 여백(기본 4, 이웃과 붙으면 0)
  - { n: 3, automationId: SearchBox }                                  # 데스크톱: UI Automation id / name / className / controlType
  - { n: 4, rect: [10, 20, 100, 40], at: br }                          # 직접 좌표(이미지 px). at: 번호 원 위치 고정(tl·tr·bl·br·lm·rm·tm·bm)
```

좌표는 `rect` 가 우선, 없으면 캡처가 남긴 `<id>.capture.json`(scale 도 기록됨). 이미지 크기가 캡처 기록과 다르면 빌드 오류(다시 캡처). 번호 원은 모서리 바깥쪽에 놓이고 자리가 없으면 안으로 들어옴 — 원이 중요한 글자를 가리면 `at` 으로 옮김.

`book.yml` 의 `handover.release_count`(기본 3)는 「최근 주요 변경」에 담을 릴리스 수 — 빌드가 쓰지 않는 작성 기준 값.

## 6. diagrams/<id>.svg

`diagram-guide.md` 참고. 요점: `class="node ui|logic|data|ops|ext"`, `class="edge"`, 번호는 `class="dbadge" data-step="n"`, 색은 쓰지 않음(테마가 칠함).

## 7. 테마 — 디자인 토큰 · 글꼴 덮어쓰기

병합: **기본**(`assets/theme/default.yml`) → **조직 테마**(`theme.extends` — 여러 단계 가능) → **납품 프로필**(우리 회사 → 고객, `delivery.profile` 이 있을 때 — `delivery-profile.md`) → **book.yml 의 theme 에 직접 적은 값**. 뒤가 이김. 바꿀 토큰만 적음.

```yaml
# org-theme.yml (회사 · 브랜드 공통)
color: { brand: "#0b6e4f", brand-soft: "#e3f3ec", mark: "#d9480f", on-brand: "#ffffff" }
dark:  { brand: "#5fd3a5", brand-soft: "#16352a", on-brand: "#0b1210" }
font:
  body:    { family: "Noto Sans KR", source: file, files: [./fonts/NotoSansKR-VF.woff2], weight: "100 900", license: OFL }
  heading: { family: "Pretendard Variable", source: pretendard }
  mono:    { family: "D2Coding, Consolas, monospace", source: system }
size: { base: 16px, radius: 10px, content-width: 860px }
css: |                              # 마지막 탈출구 — 그대로 덧붙는 CSS
  .hero h1 { letter-spacing: -.04em; }
```

- 색 토큰: `brand · brand-soft · bg · bg-soft · bg-mute · line · ink · ink-2 · ink-3 · mark · on-brand · on-mark · note · tip · warn · danger · role-*(-line)`. `dark:` 는 같은 이름의 어두운 판.
- 선택 토큰: `table-head · on-table-head` — 표 머리 행 배경 · 글자(없으면 연한 회색 배경). 둘 다 정하면 명암비 검사.
- 글꼴 `source`: `pretendard`(동봉, 쓴 글자 조각만 내장) · `file`(woff2/woff/ttf/otf 내장 — `license` 적기, 웹 임베딩 허용 라이선스만) · `system`(내장 없이 이름만) · `url`(CDN — 오프라인에서 대체 글꼴로 보여 경고).
- 빌드가 명암비(WCAG)를 검사해 경고함. 앱 자체의 토큰(CSS 변수 · tailwind 설정)이 있으면 그 값을 옮겨 와 설명서가 앱과 같은 느낌이 나게 함.
