# slnu-skills

SlnU 가 만든 **에이전트 스킬 모음**. 스킬마다 따로 설치할 수 있음.
**Agent skills by SlnU.** Each skill installs on its own.

| 스킬 · Skill | 하는 일 · What it does | 상태 · Status |
|---|---|---|
| [`app-docs`](skills/app-docs/) | 앱의 **사용 설명서**(사용자 · 운영자)와 **개발 인수인계** 문서를 실제 화면 캡처 · 번호 설명 · 용어 툴팁 · 도식이 든 **단일 HTML 웹북**으로 만듦 · Builds an app's **user/operator manual** and **developer handover** as single-file interactive HTML web books | 0.1.0 |
| `slide-deck` | 같은 원본에서 발표 자료(HTML 덱 · PPTX) · Presentations from the same sources | 계획 · planned |

---

## 한국어

### app-docs 한눈에

- **md 원본 → 단일 HTML.** 왼쪽 페이지 트리(파트 › 섹션 › 페이지), 오른쪽 「이 페이지」 목차, 이전/다음, 검색(초성 검색), 다크 모드.
- **실제 화면 + 번호 상자.** 샘플 데이터로 앱을 띄워 캡처(웹: Chrome/Edge 헤드리스, Windows 데스크톱: UI Automation). 번호에 마우스를 올리면 그림과 설명이 함께 강조됨.
- **용어 사전이 정본.** 본문 용어에 툴팁, 누르면 사전으로. 설명서에는 개발 용어가 실리지 않음.
- **고객 전달물 · 앱 내장 대비.** 오프라인 단일 파일, `#/페이지/제목` 깊은 주소 + `help-map.json`, `?embed=1`, 엄격한 CSP 용 `--split`.
- **인수인계는 검열 필수.** 비밀 값 자동 가림 · 건수 표시, 내부 주소 확인 목록.
- **디자인 토큰 · 글꼴 덮어쓰기.** 기본 → 조직 테마 → 책 설정 3층. 글꼴은 Pretendard 기본(쓴 글자 조각만 내장).
- **필요한 것**: Node.js 22 이상(npm 설치 없음), 캡처 · 점검에 Chrome/Edge/Chromium.

### 설치

Claude Code 플러그인으로:
```
/plugin marketplace add slnu21/<저장소>
/plugin install app-docs@slnu-skills
```
또는 `skills/app-docs/` 폴더를 `~/.claude/skills/app-docs/` 로 복사(다른 에이전트 도구에서도 SKILL.md 형식 그대로 사용 가능).

### 쓰는 법

에이전트에게 말하면 됨: 「이 앱 사용 설명서 만들어줘」 · 「새로 온 개발자용 인수인계 문서 만들어줘」 · 「설명서 갱신해줘」.
스킬이 앱을 조사하고 **세 번 확인**을 받음: 목차 → 샘플 데이터 · 캡처 → 완성본(+ 발표 자료 여부).

직접 돌릴 수 있는 스크립트(`skills/app-docs/scripts/`): `init.mjs`(뼈대) · `capture.mjs`(캡처) · `build.mjs`(빌드) · `verify.mjs`(여러 화면 폭 점검).

### 예제

`examples/taskboard/` — 가상 앱 Taskboard(데모 웹앱 + 한/영 설명서 + 인수인계 원본).
```
npm run example:capture && npm run example:build && npm run example:verify
```

---

## English

### app-docs at a glance

- **Markdown in, one HTML file out.** Page tree on the left (part › section › page), on-this-page TOC on the right, prev/next, search (incl. Korean initial-consonant search), dark mode.
- **Real screens with numbered callouts.** The app runs with sample data and is captured (web: headless Chrome/Edge via CDP; Windows desktop: UI Automation). Hover a number to highlight the area and its description together.
- **Canonical glossary.** Terms get tooltips and link to the glossary. Developer terms never appear in the manual.
- **Ready to ship with the app.** Offline single file, deep links `#/page/heading` plus `help-map.json`, `?embed=1`, `--split` for strict CSP hosts.
- **Handover is redacted.** Secrets are masked and counted; internal addresses are listed for review.
- **Design tokens and fonts are overridable** in three layers: defaults → organization theme → book. Pretendard by default (only the subsets actually used are embedded).
- **Requirements**: Node.js 22+ (no npm install); Chrome/Edge/Chromium for capture and verification.

### Install

As a Claude Code plugin:
```
/plugin marketplace add slnu21/<repo>
/plugin install app-docs@slnu-skills
```
Or copy `skills/app-docs/` to `~/.claude/skills/app-docs/` (the SKILL.md format also works in other agent tools).

### Use

Ask your agent: "write a user manual for this app", "write a handover guide for new developers", "update the manual". The skill investigates the app and stops for your approval three times: outline → sample data & screenshots → final result (and whether you want slides).

Scripts you can run yourself (`skills/app-docs/scripts/`): `init.mjs`, `capture.mjs`, `build.mjs`, `verify.mjs`.

### Example

`examples/taskboard/` — a fictional app (demo web app + Korean/English manual + Korean handover sources).

---

## Repository layout · 저장소 구조

```
.claude-plugin/marketplace.json   마켓플레이스(스킬마다 플러그인 하나) · marketplace (one plugin per skill)
skills/<name>/                    스킬 = 플러그인 루트 · skill folder = plugin root
  SKILL.md · references/ · scripts/ · assets/ · .claude-plugin/plugin.json
examples/                         예제 원본 · example sources
tests/                            node:test (단위 + 브라우저 통합) · unit + browser integration
mockups/                          설계 목업 · design mockups
```

개발 · Development: `npm test` (Node 22+, Chrome/Edge 있으면 브라우저 테스트도 실행 · browser tests run when Chrome/Edge is present).

## License · 라이선스

[MIT](LICENSE) © 2026 SlnU (slnu21). 상업적 이용 · 수정 · 재배포 자유, 저작권 고지만 유지 · Free for any use, including commercial; keep the copyright notice.

생성된 문서(HTML)에는 런타임 저작권 한 줄이 머리 주석으로 자동으로 들어감. 문서 내용 자체의 저작권은 문서를 만든 사람에게 있음 · Generated HTML carries a one-line runtime notice in its head comment; the document content belongs to its author.

제3자 구성 요소(markdown-it · js-yaml: MIT, Pretendard: OFL 1.1)는 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) · Third-party components: see the notices file.
