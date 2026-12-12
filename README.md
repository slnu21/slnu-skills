# slnu-skills

SlnU 가 만든 **에이전트 스킬 모음**. 저장소 전체가 아니라 **필요한 스킬만 골라 설치**함. 누구나 상업적으로도 자유롭게 사용 가능(MIT).
**Agent skills by SlnU.** Install **only the skills you need**, not the whole repository. Free for any use, including commercial (MIT).

[한국어](#한국어) · [English](#english) · [스킬 추가 · Adding a skill](CONTRIBUTING.md)

## 스킬 목록 · Skills

<!-- 스킬을 추가하면 이 표에 한 줄 추가 (tests/repo 가 검사) · Add one row per skill (checked by tests/repo) -->
| 스킬 · Skill | 하는 일 · What it does | 필요한 것 · Needs | 버전 · Version |
|---|---|---|---|
| <img src="skills/app-docs/icon.png" width="24" height="24" alt=""> [`app-docs`](skills/app-docs/) | 앱 **사용 설명서**(사용자 · 운영자) · **개발 인수인계** · **설계 문서**(요구사항 → 상세 설계 · 목업)를 실제 화면 캡처 · 번호 설명 · 용어 툴팁 · 도식이 든 단일 HTML 웹북으로 작성, 고객사별 로고 · 색(납품 프로필) 반영, 산출물별 납품용 PDF · XLSX · DOCX · HWPX(고객 양식) · Writes an app's **user/operator manual**, **developer handover** and **design document** as single-file interactive HTML web books, branded per customer (delivery profiles), with deliverable PDF / XLSX / DOCX / HWPX (customer templates) | Node.js 22+, Chrome/Edge (선택 · optional: Word · 한글 Hangul) | 0.6.2 |
| <img src="skills/mock-interview/icon.png" width="24" height="24" alt=""> [`mock-interview`](skills/mock-interview/) | 이력서를 바탕으로 **기술 · 직무 모의 면접**(경험 질문 → 개념 꼬리 질문, 해요체)을 진행하고 답변을 인용해 정확성 · 논리 흐름 · 단어 선택을 코칭, 기술별 깊이 · 이력서 문구 제안이 든 리포트 · Runs a **resume-based mock technical interview** and coaches your answers with quote-based feedback and a report | — (지침만 · instructions only) | 0.1.1 |
| `slide-deck` | 같은 원본에서 발표 자료(HTML 덱 · PPTX) · Presentations from the same sources | — | 계획 · planned |

---

## 한국어

설치 방법은 셋 중 편한 것 하나. 어느 방법이든 **스킬 하나 = 폴더 하나**라 쓸 스킬만 설치됨.

| 방법 | 이럴 때 | 업데이트 |
|---|---|---|
| [A. Claude Code 플러그인](#a-claude-code-플러그인-권장) | Claude Code 사용 (권장) | 명령 한 줄 |
| [B. 에이전트에게 맡기기](#b-에이전트에게-맡기기) | 명령을 외우기 싫을 때 · 다른 에이전트 도구 | 다시 부탁 |
| [C. 직접 복사](#c-직접-복사) | 플러그인 기능이 없는 도구 · 오프라인 | 폴더 교체 |

### A. Claude Code 플러그인 (권장)

Claude Code 안에서 두 줄. 저장소를 마켓플레이스로 한 번 등록하고, 쓸 스킬만 골라 설치함.

```text
/plugin marketplace add slnu21/slnu-skills
/plugin install app-docs@slnu-skills
```

터미널에서 같은 일:

```bash
claude plugin marketplace add slnu21/slnu-skills
claude plugin install app-docs@slnu-skills                   # 나만 (기본: user)
claude plugin install app-docs@slnu-skills --scope project   # 이 프로젝트 팀 전체 (.claude/settings.json 에 기록)
```

- 설치 후 **새 세션**을 열면 스킬이 잡힘. 확인: `claude plugin list` 또는 `/plugin`.
- 다른 스킬이 필요해지면 `claude plugin install <스킬 이름>@slnu-skills` 만 추가로 실행.

업데이트 · 삭제:

```bash
claude plugin marketplace update slnu-skills   # 스킬 목록 · 새 버전 받아 오기
claude plugin update app-docs@slnu-skills      # 설치한 스킬을 새 버전으로
claude plugin uninstall app-docs@slnu-skills   # 스킬 삭제
claude plugin marketplace remove slnu-skills   # 마켓플레이스 등록 해제
```

### B. 에이전트에게 맡기기

셸을 쓸 수 있는 에이전트(Claude Code 등)라면 이렇게 말하면 됨. 에이전트가 저장소를 내려받아 그 스킬 폴더만 복사함.

```text
https://github.com/slnu21/slnu-skills 에서 app-docs 스킬만 내 스킬 폴더에 설치해줘
```

- 이 프로젝트에서만 쓰려면 「이 프로젝트에만」을 덧붙임 → `<프로젝트>/.claude/skills/` 에 설치.
- 설치 뒤 에이전트가 「필요한 것」(예: `node --version` 22 이상)을 확인하게 하면 좋음.

### C. 직접 복사

스킬은 `SKILL.md` 가 든 **폴더 하나**. 그 폴더를 에이전트가 읽는 스킬 폴더에 복사하면 끝.

1. 내려받기 — GitHub 의 **Code → Download ZIP**, 또는
   ```bash
   git clone --depth 1 https://github.com/slnu21/slnu-skills.git
   ```
2. 필요한 `skills/<스킬 이름>/` 폴더만 복사

   | 어디서 쓰나 | 복사할 곳 |
   |---|---|
   | Claude Code — 내 모든 프로젝트 | `~/.claude/skills/<스킬 이름>/` |
   | Claude Code — 이 프로젝트만(팀과 공유) | `<프로젝트>/.claude/skills/<스킬 이름>/` |
   | 다른 에이전트 도구 | 그 도구의 스킬 폴더(SKILL.md 형식을 읽는 도구) |

   Windows PowerShell:
   ```powershell
   Copy-Item -Recurse slnu-skills\skills\app-docs "$HOME\.claude\skills\app-docs"
   ```
   macOS · Linux:
   ```bash
   mkdir -p ~/.claude/skills && cp -R slnu-skills/skills/app-docs ~/.claude/skills/
   ```
3. 업데이트는 새로 받아 폴더를 통째로 바꿈. 직접 복사한 스킬은 자동 업데이트되지 않음.

> [!NOTE]
> 스크립트를 내 컴퓨터에서 실행하는 스킬(`app-docs` 등)은 셸을 쓸 수 있는 에이전트(Claude Code 등)에서만 동작함. 스킬마다 필요한 프로그램은 위 표의 「필요한 것」. npm 설치는 필요 없음.

### 쓰는 법

설치한 뒤에는 에이전트에게 평소처럼 말하면 스킬이 알아서 불려 옴. 스킬별 예시 · 옵션 · 예제는 각 스킬의 README:

- [`app-docs`](skills/app-docs/README.md) — 「이 앱 사용 설명서 만들어줘」 · 「새로 온 개발자용 인수인계 문서 만들어줘」 · 「이 아이디어로 설계 문서 만들어줘(요구사항 정의부터)」
- [`mock-interview`](skills/mock-interview/README.md) — 「모의 면접 해줘」 · 「이 공고로 기술 면접 연습하고 싶어」 · 「면접 예상 질문만 뽑아줘」

---

## English

Pick any one of three ways. Either way, **one skill = one folder**, so only the skills you choose get installed.

| Way | When | Updates |
|---|---|---|
| [A. Claude Code plugin](#a-claude-code-plugin-recommended) | You use Claude Code (recommended) | one command |
| [B. Ask your agent](#b-ask-your-agent) | You'd rather not type commands · other agent tools | ask again |
| [C. Copy the folder](#c-copy-the-folder) | Tools without plugins · offline | replace the folder |

### A. Claude Code plugin (recommended)

Inside Claude Code, two lines: register this repository as a marketplace once, then install only the skills you want.

```text
/plugin marketplace add slnu21/slnu-skills
/plugin install app-docs@slnu-skills
```

From a terminal:

```bash
claude plugin marketplace add slnu21/slnu-skills
claude plugin install app-docs@slnu-skills                   # just you (default scope: user)
claude plugin install app-docs@slnu-skills --scope project   # the whole team on this project (written to .claude/settings.json)
```

- Start a **new session** after installing. Check with `claude plugin list` or `/plugin`.
- Need another skill later? Run `claude plugin install <skill name>@slnu-skills`.

Update · remove:

```bash
claude plugin marketplace update slnu-skills   # fetch the skill list and new versions
claude plugin update app-docs@slnu-skills      # update an installed skill
claude plugin uninstall app-docs@slnu-skills   # remove a skill
claude plugin marketplace remove slnu-skills   # unregister the marketplace
```

### B. Ask your agent

If your agent can use a shell (Claude Code and similar), just ask. It downloads the repository and copies only that skill's folder.

```text
Install only the app-docs skill from https://github.com/slnu21/slnu-skills into my skills folder
```

- Add "for this project only" to install into `<project>/.claude/skills/`.
- It helps to have the agent check the requirements afterwards (e.g. `node --version` 22 or later).

### C. Copy the folder

A skill is **one folder** containing `SKILL.md`. Copy that folder into the skills directory your agent reads.

1. Download — GitHub **Code → Download ZIP**, or
   ```bash
   git clone --depth 1 https://github.com/slnu21/slnu-skills.git
   ```
2. Copy only the `skills/<skill name>/` folders you need

   | Where | Copy to |
   |---|---|
   | Claude Code — all my projects | `~/.claude/skills/<skill name>/` |
   | Claude Code — this project only (shared with the team) | `<project>/.claude/skills/<skill name>/` |
   | Other agent tools | that tool's skills directory (tools that read the SKILL.md format) |

   Windows PowerShell:
   ```powershell
   Copy-Item -Recurse slnu-skills\skills\app-docs "$HOME\.claude\skills\app-docs"
   ```
   macOS · Linux:
   ```bash
   mkdir -p ~/.claude/skills && cp -R slnu-skills/skills/app-docs ~/.claude/skills/
   ```
3. To update, download again and replace the whole folder. Copied skills do not update themselves.

> [!NOTE]
> Skills that run scripts on your machine (such as `app-docs`) work only in agents that can use a shell (Claude Code and similar). Each skill's requirements are in the "Needs" column above. No npm install.

### Use

Once installed, just ask your agent; the skill is picked up automatically. Examples, options and samples are in each skill's README:

- [`app-docs`](skills/app-docs/README.md) — "write a user manual for this app" · "write a handover guide for new developers" · "write a design document for this idea, starting from requirements"
- [`mock-interview`](skills/mock-interview/README.md) — "run a mock interview" · "practice a technical interview for this job posting" · "just give me the questions I should expect"

---

## 저장소 구조 · Repository layout

```text
.claude-plugin/marketplace.json   마켓플레이스 — 스킬마다 플러그인 하나 · marketplace, one plugin per skill
skills/<name>/                    스킬 = 플러그인 루트 · skill folder = plugin root
  SKILL.md · README.md · LICENSE · .claude-plugin/plugin.json
  references/ · scripts/ · assets/
shared/                           여러 스킬이 함께 쓰는 파일의 정본 · canonical files shared by several skills
tests/<name>/ · tests/repo/       스킬별 테스트 · 저장소 구조 검사 · per-skill tests · repository checks
examples/<name>/                  스킬별 예제 · per-skill examples
mockups/                          설계 목업 · design mockups
```

개발 · Development: `npm test` (Node.js 22+; Chrome/Edge 가 있으면 브라우저 통합 테스트도 실행 · browser tests run when Chrome/Edge is present). 스킬 추가 절차 · How to add a skill: [CONTRIBUTING.md](CONTRIBUTING.md).

## 라이선스 · License

[MIT](LICENSE) © 2026 SlnU (slnu21). 상업적 이용 · 수정 · 재배포 자유, 저작권 고지만 유지 · Free for any use, including commercial; keep the copyright notice.

스킬이 만든 결과물(문서 등)의 저작권은 만든 사람에게 있음. `app-docs` 가 만든 HTML 에는 런타임 고지 한 줄이 머리 주석으로 자동으로 들어감 · What you make with these skills is yours. HTML generated by `app-docs` carries a one-line runtime notice in its head comment.

제3자 구성 요소(markdown-it · js-yaml: MIT, Pretendard: OFL 1.1)는 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) · Third-party components: see the notices file.
