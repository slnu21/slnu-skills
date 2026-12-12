<img src="icon.png" width="72" height="72" alt="" align="right">

# app-docs

앱의 **사용 설명서**(사용자 · 운영자) · **개발 인수인계** · **설계 문서**(요구사항 → 상세 설계 · 목업)를 단일 HTML 웹북으로 만드는 에이전트 스킬.
Agent skill that writes an app's **user/operator manual**, **developer handover** and **design document** (requirements → detailed design, with mockups) as single-file interactive HTML web books.

[slnu-skills](../../README.md) 의 스킬 · Part of slnu-skills · [한국어](#한국어) · [English](#english)

---

## 한국어

### 한눈에

- **md 원본 → 단일 HTML.** 왼쪽 페이지 트리(파트 › 섹션 › 페이지), 오른쪽 「이 페이지」 목차, 이전/다음, 검색(초성 검색), 다크 모드, 인쇄.
- **실제 화면 + 번호 상자.** 샘플 데이터로 앱을 띄워 캡처(웹: Chrome/Edge 헤드리스, Windows 데스크톱: UI Automation). 번호에 마우스를 올리면 그림과 설명이 함께 강조됨.
- **용어 사전이 정본.** 본문 용어에 툴팁, 누르면 사전으로. 설명서에는 개발 용어가 실리지 않음.
- **고객 전달물 · 앱 내장 대비.** 오프라인 단일 파일, `#/페이지/제목` 깊은 주소 + `help-map.json`, `?embed=1`, 엄격한 CSP 용 `--split`.
- **인수인계는 검열 필수.** 비밀 값 자동 가림 · 건수 표시, 내부 주소 확인 목록.
- **디자인 토큰 · 글꼴 덮어쓰기.** 기본 → 조직 테마 → 책 설정 3층. 글꼴은 Pretendard 기본(쓴 글자 조각만 내장).
- **납품 프로필(고객 양식).** 우리 회사 하나 + 고객사 여럿의 로고 · 색 · 글꼴 · 보안 표시를 보관함에 등록해 두고 책마다 골라 씀. 같은 원본을 고객별로 바꿔 끼워 빌드(`--profile`). 고객 자산은 보관함(개인 · 팀 공유 폴더)에만.
- **납품용 PDF.** 표지 · 문서 정보 · 결재란 · 개정 이력 · 쪽 번호가 든 목차 · 머리말/꼬리말(고객 CI · 보안 표시) · 문서번호 · 초안 워터마크가 든 A4 문서. 요구사항 정의서 · 테이블 정의서처럼 산출물마다 파일 하나(`export.mjs`). 표 중심 산출물은 **XLSX** 로도 — 표지 · 결재 시트, 페이지마다 시트, 같은 머리 행 표는 「구분」 열로 합쳐 거르기 · 정렬이 한 번에.
- **납품용 DOCX · HWPX(· HWP).** 고객이 고쳐 쓰는 Word · 한글 문서 — 같은 표지 · 결재 · 개정 이력 · 목차에 본문(번호 상자가 그려진 화면 그림 · 도식 · 표 · 콜아웃). **고객 양식(.dotx · .hwpx)** 을 프로필에 등록하면 양식의 스타일 · 표지 · 머리말을 그대로 쓰고 `{{본문}}` 자리에 내용을, `{{문서명}}` · `{{문서번호}}` 같은 빈칸에 값을 채움. 설치된 Word · 한글이 있으면 목차 쪽 번호를 채우고 .hwp 로도 변환(한글은 선택 — 없으면 HWPX 만, 목차 쪽 번호 칸 없이).
- **설계 문서 모드(design).** 개발 전 · 개발 중 제품의 설계를 SI 산출물 순서(요구사항 → 기능 → 화면 → 데이터 → 인터페이스 → 아키텍처 → 상세 설계 → 화면 디자인)로. ID 규칙 · 추적표 · 결정 기록 · HTML 목업 · 관점별 독립 검토까지 절차로 안내.
- **한국어 · 영어.** 시작할 때 언어를 확인함. 한국어는 명사 종결형 문체.

### 필요한 것

- **Node.js 22 이상.** npm 설치 없음(라이브러리 동봉).
- **Chrome · Edge · Chromium 중 하나.** 웹 화면 캡처와 배치 점검에 씀. 데스크톱 앱 캡처는 Windows PowerShell.

### 설치

이 스킬만 따로 설치됨. 방법 셋(플러그인 · 에이전트에게 맡기기 · 직접 복사)은 [루트 README](../../README.md#한국어) 참고. 요약:

```text
/plugin marketplace add slnu21/slnu-skills
/plugin install app-docs@slnu-skills
```

### 쓰는 법

앱 저장소에서 에이전트에게 말함:

- 「이 앱 사용 설명서 만들어줘」 · 「운영자용 설명서도 넣어줘」
- 「새로 온 개발자용 인수인계 문서 만들어줘」
- 「이 아이디어로 설계 문서 만들어줘(요구사항 정의부터)」 — 원본은 `docs/design/`, 결과는 `dist/design.html`
- 「가온시청 납품용으로, 고객 로고 넣어서」 — 등록된 고객 프로필을 고르거나 새로 등록(로고 · 색은 받은 파일에서)
- 「요구사항 정의서 · 테이블 정의서를 PDF 로」 — 산출물마다 결재란 · 개정 이력 · 목차가 든 PDF
- 「가온시청 양식(.hwpx)으로 요구사항 정의서 한글 파일도」 — 고객 양식 표지 · 스타일로 HWPX(필요하면 HWP)
- 「지난번 설명서 갱신해줘」 — 바뀐 소스를 보고 고칠 페이지 · 다시 찍을 화면을 골라 줌

스킬은 앱을 조사한 뒤 **세 번 확인**을 받음: ① 목차 초안 → ② 샘플 데이터 · 캡처 결과 → ③ 완성본(+ 발표 자료 필요 여부). 원본은 기본으로 앱 저장소의 `docs/app-docs/`, 결과 HTML 은 그 안의 `dist/` 에 생김(시작할 때 바꿀 수 있음).

### 스크립트 (직접 돌릴 때)

| 스크립트 | 하는 일 |
|---|---|
| `scripts/init.mjs <원본 폴더> --product "이름" [--kinds manual,handover \| design]` | 원본 폴더 뼈대(design = 설계 문서 파트 · 시작 페이지) |
| `scripts/capture.mjs <원본 폴더>` | `screens/*.yml` 대로 화면 캡처 · 번호 영역 기록 |
| `scripts/build.mjs <원본 폴더> [--kind manual\|handover] [--lang ko\|en] [--split] [--profile 이름]` | 단일 HTML 빌드 · 링크 · 용어 · 검열 검사 |
| `scripts/profile.mjs list \| show \| new \| check` | 납품 프로필 보관함 관리(`~/.app-docs/profiles` 또는 `APP_DOCS_PROFILES`) |
| `scripts/hwp-module.mjs status \| install --yes \| remove --yes` | (선택 · Windows) 한글 자동화 보안 모듈 — 있으면 HWPX 목차 쪽 번호 · .hwp 변환. 없어도 HWPX 는 만들어짐 |
| `scripts/export.mjs <원본 폴더> [--format pdf,xlsx,docx,hwpx,hwp] [--doc 코드] [--profile 이름] [--no-office]` | 납품용 PDF · XLSX · DOCX · HWPX · HWP(산출물마다 파일 하나) |
| `scripts/verify.mjs <결과.html> [--theme dark]` | 여러 화면 폭에서 배치 점검 · 사진 |

모든 스크립트는 `--help` 로 옵션을 보여 줌. 원본 문법과 작성 규칙: [SKILL.md](SKILL.md) · [references/](references/).

### 예제

저장소의 [`examples/app-docs/taskboard/`](../../examples/app-docs/taskboard/) — 가상 앱 Taskboard(데모 웹앱 + 한/영 설명서 + 인수인계 원본). 저장소 루트에서:

```bash
npm run app-docs:example:capture
npm run app-docs:example:build
npm run app-docs:example:verify
npm run app-docs:example:build:gaon   # 예제 납품 프로필 적용 — 가상 고객 가온시청 · 가상 수행사 도담소프트(examples/app-docs/profiles/)
npm run app-docs:example:export       # 예제 설계 문서(가상 사업 examples/app-docs/gaon-reservation/) → 산출물별 PDF · XLSX · DOCX · HWPX 3개씩
```

---

## English

### At a glance

- **Markdown in, one HTML file out.** Page tree on the left (part › section › page), on-this-page TOC on the right, prev/next, search (incl. Korean initial-consonant search), dark mode, print.
- **Real screens with numbered callouts.** The app runs with sample data and is captured (web: headless Chrome/Edge via CDP; Windows desktop: UI Automation). Hover a number to highlight the area and its description together.
- **Canonical glossary.** Terms get tooltips and link to the glossary. Developer terms never appear in the manual.
- **Ready to ship with the app.** Offline single file, deep links `#/page/heading` plus `help-map.json`, `?embed=1`, `--split` for strict CSP hosts.
- **Handover is redacted.** Secrets are masked and counted; internal addresses are listed for review.
- **Overridable design tokens and fonts** in three layers: defaults → organization theme → book. Pretendard by default (only the subsets actually used are embedded).
- **Delivery profiles (customer templates).** Register your company once and each customer's logo, colours, fonts and security marking in a profile registry, then pick one per book — or swap at build time (`--profile`) to brand the same sources for another customer. Customer assets stay in the registry (personal or team-shared folder).
- **Deliverable PDFs.** A4 documents with cover, document information, approval table, revision history, table of contents with page numbers, header/footer (customer logo, security marking), document numbers and a draft watermark — one file per deliverable such as a requirements specification (`export.mjs`). Table-centric deliverables also export as **XLSX**: cover and approval sheet, one sheet per page, tables with the same header merged under a group column for one-step filtering.
- **Deliverable DOCX / HWPX (/ HWP).** Editable Word and Hangul documents with the same front matter and the body (screenshots with numbered boxes, diagrams, tables, callouts). Register the customer's **template (.dotx / .hwpx)** in the profile and its styles, cover and header are kept: content goes into the `{{본문}}` (`{{body}}`) slot and placeholders such as `{{문서명}}` (`{{doc}}`) are filled. An installed Word or Hangul fills table-of-contents page numbers; Hangul also converts to .hwp (Hangul is optional — without it you still get HWPX, with a contents list without page numbers).
- **Design mode (`design`).** A product design document, before or during development, in SI deliverable order (requirements → functions → screens → data → interfaces → architecture → detailed design → visual design), guided step by step: ID rules, traceability, decision records, HTML mockups and an independent multi-reviewer pass.
- **Korean and English.** The skill asks which language at the start.

### Requirements

- **Node.js 22+.** No npm install (libraries are bundled).
- **Chrome, Edge or Chromium**, for capturing web screens and checking layout. Desktop capture uses Windows PowerShell.

### Install

This skill installs on its own. For the three ways (plugin · ask your agent · copy the folder), see the [root README](../../README.md#english). In short:

```text
/plugin marketplace add slnu21/slnu-skills
/plugin install app-docs@slnu-skills
```

### Use

In your app's repository, ask your agent:

- "write a user manual for this app" · "include an operator guide too"
- "write a handover guide for new developers"
- "write a design document for this idea, starting from requirements" — sources in `docs/design/`, output `dist/design.html`
- "make it a deliverable for Gaon City, with their logo" — picks a registered customer profile or registers one (logo and colours from the files you give)
- "export the requirements and table specifications as PDF" — one PDF per deliverable with approval table, revision history and contents
- "also a Hangul file using the customer's .hwpx template" — HWPX (or HWP) with the customer's cover and styles
- "update the manual" — picks the pages to fix and screens to recapture from what changed in the source

The skill investigates the app and stops for your approval **three times**: ① outline → ② sample data and screenshots → ③ final result (and whether you want slides). By default, sources go to `docs/app-docs/` in your app repository and the HTML to `dist/` inside it (you can change this at the start).

### Scripts (to run them yourself)

| Script | Purpose |
|---|---|
| `scripts/init.mjs <source dir> --product "Name" [--kinds manual,handover \| design]` | scaffold a source folder (`design` = design-document parts and starter pages) |
| `scripts/capture.mjs <source dir>` | capture screens from `screens/*.yml`, record numbered regions |
| `scripts/build.mjs <source dir> [--kind manual\|handover] [--lang ko\|en] [--split] [--profile id]` | build one HTML file; check links, terms, secrets |
| `scripts/profile.mjs list \| show \| new \| check` | manage the delivery-profile registry (`~/.app-docs/profiles` or `APP_DOCS_PROFILES`) |
| `scripts/hwp-module.mjs status \| install --yes \| remove --yes` | (optional, Windows) Hangul automation security module — enables HWPX TOC page numbers and .hwp conversion; HWPX is produced without it too |
| `scripts/export.mjs <source dir> [--format pdf,xlsx,docx,hwpx,hwp] [--doc code] [--profile id] [--no-office]` | deliverable PDF / XLSX / DOCX / HWPX / HWP (one file per deliverable) |
| `scripts/verify.mjs <book.html> [--theme dark]` | check layout at several widths, take screenshots |

Every script prints its options with `--help`. Source syntax and writing rules: [SKILL.md](SKILL.md) · [references/](references/) (Korean).

### Example

[`examples/app-docs/taskboard/`](../../examples/app-docs/taskboard/) in the repository: a fictional app (demo web app + Korean/English manual + Korean handover sources). From the repository root, run the three `npm run app-docs:example:*` commands above.

---

라이선스 · License: [MIT](LICENSE) © 2026 SlnU (slnu21). 생성 HTML 머리 주석의 런타임 고지 한 줄은 지우지 말 것 · Keep the one-line runtime notice in generated HTML. 제3자 고지 · Notices: [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)
