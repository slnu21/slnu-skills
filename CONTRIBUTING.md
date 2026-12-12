# 스킬 추가 · 관리 · Adding and maintaining skills

이 저장소는 스킬을 계속 추가하는 **스킬 모음**. 스킬마다 따로 설치되므로 **스킬 폴더 하나가 그 자체로 완결**되어야 함.
This repository keeps growing, one skill at a time. Each skill installs on its own, so **every skill folder must be self-contained**.

[한국어](#한국어) · [English](#english)

---

## 한국어

### 원칙

1. **스킬 폴더는 자기 완결.** 설치하면 `skills/<이름>/` 만 사용자에게 감. 다른 스킬 · 저장소 루트 파일을 참조하지 않음(`../` 금지). 쓰는 라이브러리는 폴더 안에 동봉.
2. **사용자 환경에 의존하지 않음.** 특정 PC 경로 · 개인 계정 · 사내 도구를 넣지 않음. 결과 파일에 절대 경로가 남지 않게 함.
3. **필요한 것은 적게, 분명하게.** 새 런타임 · 외부 서비스가 필요하면 스킬 README 「필요한 것」과 루트 표에 적음.
4. **함께 쓰는 지침은 정본 한 곳.** 여러 스킬이 같은 파일(예: 문체 지침)을 쓰면 `shared/` 에 정본을 두고 각 스킬에는 사본. 정본만 고치고 `npm run sync-shared`.

### 새 스킬 체크리스트

`tests/repo/structure.test.mjs` 가 ①–⑤ 를 자동으로 검사함(`npm test`).

1. `skills/<이름>/` — 이름은 영어 kebab-case, 하는 일이 보이는 짧은 이름(`app-docs`, `slide-deck`)
2. `skills/<이름>/SKILL.md` — frontmatter `name: <이름>`, `description`(언제 쓰는지 · 한국어 호출 문구 포함)
3. `skills/<이름>/.claude-plugin/plugin.json` — `name`(= 폴더 이름) · `version`(SemVer, 처음은 `0.1.0`) · `description` · `author` · `homepage` · `repository` · `license: "MIT"` · `keywords`
4. `skills/<이름>/LICENSE` — 루트 `LICENSE` 사본(그대로 복사), `skills/<이름>/README.md` — 한국어 · English, 필요한 것 · 설치 · 쓰는 법
5. `.claude-plugin/marketplace.json` 의 `plugins` 에 항목 추가(`"source": "./skills/<이름>"`), 루트 `README.md` 「스킬 목록」 표에 한 줄(`[`<이름>`](skills/<이름>/)`)
6. 테스트는 `tests/<이름>/*.test.mjs`(Node 내장 `node:test`, 새 의존성 없이), 예제는 `examples/<이름>/`
7. 제3자 구성 요소를 넣었으면 루트와 스킬 폴더의 `THIRD-PARTY-NOTICES.md` 에 적고 라이선스 원문을 함께 둠
8. 공용 파일을 쓰면 `shared/manifest.json` 에 사본 경로를 추가하고 `npm run sync-shared`
9. 검증:
   ```bash
   npm test
   claude plugin validate .
   claude plugin validate skills/<이름>
   ```

### 버전 · 릴리스

- 버전은 **스킬마다 따로**: `skills/<이름>/.claude-plugin/plugin.json` 의 `version` 이 단일 원본. 루트 README 표의 버전도 같이 고침.
- 태그는 `<이름>-v<버전>`(예: `app-docs-v0.2.0`). 릴리스 노트는 그 스킬의 변경만. 노트 파일은 `releasenotes/<이름>/v<버전>.md`(한/영), 목록은 `releasenotes/README.md`.
- 사용자는 `claude plugin marketplace update slnu-skills` → `claude plugin update <이름>@slnu-skills` 로 받음.

### 스킬 이름 바꾸기 · 빼기

설치된 이름이 바뀌면 기존 사용자의 업데이트가 끊김. 이름은 되도록 바꾸지 않음. 빼야 하면 marketplace.json · README 표 · 폴더를 함께 지우고, 릴리스 노트에 남김.

---

## English

### Principles

1. **A skill folder is self-contained.** Installing copies only `skills/<name>/` to the user. Never reference other skills or repository-root files (no `../`). Bundle the libraries you use.
2. **No dependence on anyone's environment.** No machine-specific paths, personal accounts or in-house tools. No absolute paths left in output files.
3. **Few, clearly stated requirements.** If a skill needs a new runtime or an external service, list it under "Requirements" in the skill README and in the root table.
4. **One canonical copy of shared guidance.** When several skills use the same file (e.g. writing-style rules), keep the canonical file in `shared/` and a copy in each skill. Edit only the canonical file, then run `npm run sync-shared`.

### New skill checklist

`tests/repo/structure.test.mjs` checks items 1–5 automatically (`npm test`).

1. `skills/<name>/`: English kebab-case, short and descriptive (`app-docs`, `slide-deck`)
2. `skills/<name>/SKILL.md`: frontmatter `name: <name>` and a `description` (when to use it)
3. `skills/<name>/.claude-plugin/plugin.json`: `name` (= folder name), `version` (SemVer, start at `0.1.0`), `description`, `author`, `homepage`, `repository`, `license: "MIT"`, `keywords`
4. `skills/<name>/LICENSE`: an exact copy of the root `LICENSE`. `skills/<name>/README.md`: Korean and English; requirements, install, use
5. Add an entry to `plugins` in `.claude-plugin/marketplace.json` (`"source": "./skills/<name>"`) and a row to the Skills table in the root `README.md` (`[`<name>`](skills/<name>/)`)
6. Tests in `tests/<name>/*.test.mjs` (built-in `node:test`, no new dependencies), examples in `examples/<name>/`
7. Third-party components: list them in both `THIRD-PARTY-NOTICES.md` files and include their license texts
8. Shared files: add the copy path to `shared/manifest.json`, then `npm run sync-shared`
9. Validate:
   ```bash
   npm test
   claude plugin validate .
   claude plugin validate skills/<name>
   ```

### Versions · releases

- **Each skill has its own version**: `version` in `skills/<name>/.claude-plugin/plugin.json` is the single source. Update the version in the root README table too.
- Tags are `<name>-v<version>` (e.g. `app-docs-v0.2.0`). Release notes cover only that skill. Notes live in `releasenotes/<name>/v<version>.md` (Korean + English), listed in `releasenotes/README.md`.
- Users get updates with `claude plugin marketplace update slnu-skills`, then `claude plugin update <name>@slnu-skills`.

### Renaming or removing a skill

Renaming breaks updates for existing users, so avoid it. To remove a skill, delete the marketplace entry, the README row and the folder together, and say so in the release notes.
