# app-docs

앱의 **사용 설명서**(사용자 · 운영자)와 **개발 인수인계** 문서를 단일 HTML 웹북으로 만드는 에이전트 스킬.
Agent skill that builds an app's **user/operator manual** and **developer handover** as single-file interactive HTML web books.

- md 원본 → 단일 HTML: 페이지 트리 · 이 페이지 목차 · 검색 · 다크 모드 · 인쇄 · Markdown in, one HTML file out
- 샘플 데이터로 찍은 실제 화면 + 번호 상자 · Real screenshots with numbered callouts (web via CDP, Windows desktop via UI Automation)
- 용어 사전 툴팁 · 도식 · 검열(인수인계) · 앱 내장용 깊은 주소와 help-map · Glossary tooltips, diagrams, redaction, deep links for in-app help
- Node.js 22+ 만 필요(npm 설치 없음), 캡처 · 점검에 Chrome/Edge · Needs only Node.js 22+ and Chrome/Edge

설치 · Install (Claude Code):

```
/plugin install app-docs --marketplace slnu21/slnu-skills
```

다른 에이전트는 이 폴더를 스킬 폴더에 복사 · For other agents, copy this folder into the skills directory.

에이전트에게 「이 앱 사용 설명서 만들어줘」 / "write a user manual for this app" 라고 하면 SKILL.md 의 절차(조사 → 목차 확인 → 캡처 확인 → 작성 → 빌드 · 점검 → 전달)를 따름.

| Script | Purpose |
|---|---|
| `scripts/init.mjs` | 원본 폴더 뼈대 · scaffold a source folder |
| `scripts/capture.mjs` | 화면 캡처 · capture screens |
| `scripts/build.mjs` | 단일 HTML 빌드 · build |
| `scripts/verify.mjs` | 여러 화면 폭 점검 · check layout at several widths |

자세한 내용 · Details: [SKILL.md](SKILL.md) · [references/](references/) · 제3자 고지 · Notices: [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)

라이선스 · License: [MIT](LICENSE) © 2026 SlnU (slnu21). 생성 HTML 머리 주석의 런타임 고지 한 줄은 지우지 말 것 · Keep the one-line runtime notice in generated HTML.
