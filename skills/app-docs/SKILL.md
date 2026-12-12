---
name: app-docs
description: >-
  Write an app's user/operator manual and/or a developer handover guide as an interactive single-file HTML web book
  (page tree on the left, on-this-page TOC on the right, numbered screenshot callouts, glossary tooltips, diagrams, search).
  Markdown is the source; bundled Node scripts capture real screens with sample data, build, and verify. Two modes that
  also run alone: "manual" (end users + operators, customer-facing, can ship inside the app) and "handover" (developers:
  structure, recent changes, pitfalls — with mandatory secret redaction). A third mode, "design", writes a product design
  document set before or during development in SI deliverable order (requirements → functions → screens → data →
  interfaces → architecture → detailed design → visual design with HTML mockups), with ID rules, traceability, decision
  records and an independent multi-reviewer pass. Customer deliverables pick a delivery profile from a registry (our
  company + many customers: logos, colours, security marking) so one source can be branded per customer. Use when asked to write, update or regenerate a user guide, manual,
  help docs, operator guide, onboarding/handover docs, or design docs / specifications, or "사용 설명서 · 매뉴얼 ·
  운영 매뉴얼 · 인수인계 문서 · 개발 문서 · 설계 문서 · 요구사항 정의서 · 기능 정의서 · 화면 정의서 · 산출물 만들어줘 ·
  고객 양식 · 고객사 로고 · 납품용으로".
---

# app-docs — 앱 설명서 · 인수인계 · 설계 문서 웹북

Three documents from one toolchain:

| Mode | Reader | Purpose | Delivered as |
|---|---|---|---|
| `manual` | end users **and** operators (people who run the app) | how to use and operate the app, screen by screen | customer-facing single HTML; may be served inside the app or a small webview viewer |
| `handover` | developers, including newcomers | code structure, data flow, recent major changes, where to be careful | internal single HTML |
| `design` | product owner + the developers who will build it | requirements → functions → screens → data → interfaces → architecture → detailed design → visual design, decided with the user | internal single HTML (built as `handover`, in its own folder, e.g. `docs/design/`) + HTML mockups |

They share one glossary, one style, one builder. The handover may link **to** the manual; the manual **never** links to the handover.

Requirements: Node.js 22+ (no `npm install`), Chrome/Edge/Chromium for capture and verify. Windows desktop capture uses PowerShell + UI Automation.

## Read before working

Always read `references/writing-style.md` (style rules are the most common failure). Then read only what the step needs:

| When | Read |
|---|---|
| Writing any source file | `references/source-format.md` — folder layout, book.yml, markdown dialect, glossary, screens, theme tokens |
| Manual mode | `references/manual-guide.md` |
| Handover mode | `references/handover-guide.md` |
| Design mode | `references/design-guide.md` — it has its own workflow (interview → outline → definitions → mockups → detailed design → independent review → confirm); steps 1–3 below do not apply |
| Before capturing screens | `references/capture-guide.md` |
| Before drawing a diagram | `references/diagram-guide.md` |
| Document goes to a customer, or the user mentions a customer/company template, logo or CI, or needs a PDF / deliverable files | `references/delivery-profile.md` — profile registry (our company + many customers), pick one per book; §6 PDF export (cover, approval, revisions, TOC, header/footer, one file per deliverable), §7 XLSX, §8 DOCX · HWPX with customer templates (.dotx · .hwpx, `{{본문}}` slot, `{{문서명}}` placeholders) |
| Before delivering | `references/qa-checklist.md` |
| User wants slides | `references/deck-handoff.md` |

Scripts live in `scripts/` next to this file. Claude Code fills in `${CLAUDE_SKILL_DIR}` with this skill's folder; in other agents use the absolute path of the folder that contains this SKILL.md.

## Workflow

Keep `<book>/.progress.md` updated after every step (done items, decisions, what's next) so another session can resume. If `<book>/book.yml` already exists, this is **update mode** — see the end of this file.

**0. Set up.** Confirm with the user: which mode(s); language(s) — **ask ko / en / both**; where the source lives (default `docs/app-docs/` in the app repo) and where outputs go (default `<book>/dist/`); **who receives it** — for a customer deliverable run `profile.mjs list` and pick (or register) a delivery profile, set `delivery.profile` in book.yml (`delivery-profile.md`). Scaffold:
```
node ${CLAUDE_SKILL_DIR}/scripts/init.mjs <book> --product "<App>" --version <x.y.z> --kinds manual,handover --langs ko [--no-ops]
node ${CLAUDE_SKILL_DIR}/scripts/init.mjs docs/design --product "<App>" --kinds design --langs ko    # design mode: own folder, build with --kind handover
```
(`--no-ops` for apps with no operator role — no server, accounts or admin screens; see `manual-guide.md` §2.)

**1. Investigate the app.** Read the README, entry points, routes/screens, settings, build files, tests, git tags. Decide:
- the **stack → capture method** (`capture-guide.md` decision table),
- the **feature list**, and for each feature whether it is **user** or **operator** work (operator = people who run the app: install, configure, accounts, backup, monitoring, data policies). Ambiguous → list it for the user,
- whether **sample data** exists (seed scripts, fixtures, demo mode). Never use real customer/personal data.

**2. ✋ Checkpoint 1 — outline.** Show the page tree (part › section › page, max 3 levels) for each book, the user/operator split, uncertain classifications, and the glossary term candidates. Wait for approval.

**3. ✋ Checkpoint 2 — sample data and screens.** If no sample data exists, propose a minimal realistic data set (fictional names, plausible values) and build it **with** the user. Write `screens/*.yml`, run capture, look at every image yourself, then show the user the screen list plus a check list of anything sensitive visible in the images (real names, emails, internal URLs, tokens). Wait for approval.
```
node ${CLAUDE_SKILL_DIR}/scripts/capture.mjs <book>            # web UI via CDP; kind: window for Windows desktop apps
node ${CLAUDE_SKILL_DIR}/scripts/capture.mjs <book> --list     # desktop: also dump control names/ids to pick regions
```

**4. Write.** Glossary first (it is the canonical vocabulary), then pages, then diagrams. Link instead of repeating: one fact lives on one page. Every section `index.md` gets a short intro; its child cards are generated.

**5. Build and verify.** Fix every error; read every warning, the style list and the censor list.
```
node ${CLAUDE_SKILL_DIR}/scripts/build.mjs <book> [--kind manual|handover] [--lang ko]
node ${CLAUDE_SKILL_DIR}/scripts/verify.mjs <book>/dist/<file>.html --shots <book>/dist/shots
node ${CLAUDE_SKILL_DIR}/scripts/verify.mjs <book>/dist/<file>.html --theme dark --widths 1280 --shots <book>/dist/shots
```
Shots land in `<shots>/<html name>/<width>-<page>.png` (full page height). Open a sample (at least: home, every page with a screen, glossary, one 390px page, one dark page) and look for what the checks cannot see — badges covering text, cramped diagrams, odd crops. Then go through `qa-checklist.md`.

**6. ✋ Checkpoint 3 — deliver.** Report: files, page counts, size, redactions, open questions. For the manual also hand over `*.help-map.json` (stable page/heading ids the app's help buttons can deep-link to: `manual.html#/<page>/<heading>`). If the document goes to a customer who needs files (SI deliverables, approval sign-off, print), export PDF with `export.mjs` (`delivery-profile.md` §6) and look at the first pages of each PDF; table-centric deliverables (requirements lists, table definitions, interface lists) usually also want `--format pdf,xlsx` (§7). If the customer edits or signs off in Word or Hangul (public-sector SI often wants HWP), add `docx` / `hwpx` / `hwp` (§8); if the profile has `template`, check that the customer's cover and styles came through. Hangul is optional: without it (or on macOS/Linux) HWPX is still produced, only the TOC page-number column stays empty and `hwp` falls back to `.hwpx` (the export says so — pass that on to the user). If Hangul is installed but `hwp-module.mjs status` says the security module is not registered, Hangul is skipped on purpose (otherwise every file open pops a security prompt). Offer the user the choice — register Hancom's official module (unsigned example DLL; lets automation open files without prompts for this Windows account) or go without page numbers / .hwp — and run `hwp-module.mjs install --yes` only after a clear yes; `remove --yes` undoes it. Then ask whether a presentation is needed; if yes, follow `references/deck-handoff.md` (it calls the separate `slide-deck` skill if installed).

## Non-negotiables

- **Style**: Korean text uses noun endings (`~함 · ~됨 · ~임`, or a bare noun when the sentence can end in a noun). No `~합니다 / ~해요 / ~한다`. English: short, plain, imperative for steps. Details in `writing-style.md`.
- **Anyone can understand it**: picture first, then words; one idea per sentence; every non-obvious word is a glossary term.
- **Glossary is canonical**: the same thing has the same name everywhere. Add a term before using a new word for it.
- **Manual is customer-facing**: no internal URLs, hostnames, file paths of developer machines, commit hashes, developer jargon, or links to the handover. The builder blocks most of these; you catch the rest.
- **Handover is redacted**: secrets are never written down — write *where* a value comes from, not the value. The builder redacts and counts; review the "확인 목록" (check list) it prints.
- **Stable ids**: page `id` and heading `{#id}` are a contract with the app's help links. Do not rename them casually; the build fails if a published id disappears (`--allow-id-removal` only with user consent).
- **Max 3 levels**: part › section › page. Deeper → split the section.
- **Customer assets stay private**: customer logos and templates live in the profile registry, never in a public repository or this skill folder. Never invent a logo or brand colour — ask for the files. After building, check the "들어간 로고" line: no other customer's logo.
- **Fail-soft**: if a capture method is unavailable, fall back (CDP → OS screenshot → user-provided image with manual `rect`) and say so.

## Update mode

1. Read `.progress.md`, `book.yml`, and the last build date/commit (handover footer or `dist/*.help-map.json`).
2. `git log <last-commit>..HEAD --name-only` → map changed source files to pages via each page's `sources:` frontmatter and to screens via `screens/*.yml` (URLs, selectors).
3. List pages to revise and screens to recapture; confirm with the user; then repeat steps 3–6 for those only.
4. Never drop a page id that apps link to; move content and keep the id, or add a redirect note page.

## Script reference

| Script | Purpose |
|---|---|
| `init.mjs <book> --product X [--kinds manual,handover \| design] [--langs] [--force]` | scaffold a source folder (`design` = design-document parts and starter pages) |
| `capture.mjs <book> [--only ids] [--lang] [--list] [--show] [--chrome path]` | capture screens defined in `screens/*.yml` |
| `build.mjs <book> [--kind] [--lang] [--out dir] [--split] [--date] [--strict] [--allow-id-removal] [--json] [--profile id\|none] [--profiles dir]` | build single-file HTML (+ `help-map.json`); `--split` = html + assets folder for strict CSP hosts; `--profile` swaps the delivery profile |
| `profile.mjs list \| show <id> \| new <id> --role vendor\|customer [--extends id] \| check <id> [--profiles dir]` | manage the delivery-profile registry (`~/.app-docs/profiles` or `APP_DOCS_PROFILES`) |
| `export.mjs <book> [--format pdf,xlsx,docx,hwpx,hwp] [--kind] [--lang] [--doc code\|all] [--profile id\|none] [--profiles dir] [--out dir] [--date] [--no-office] [--keep-html] [--json]` | customer deliverables, one file per `delivery.deliverables` entry: PDF (A4, cover · approval · revisions · TOC with page numbers · header/footer · watermark), XLSX (cover sheet, revisions, one sheet per page with tables; same-header tables merged with a group column), DOCX · HWPX (editable, same front matter, figures as images, customer `.dotx` · `.hwpx` template styles/cover/header; installed Word · Hangul fill TOC page numbers, Hangul converts to .hwp) |
| `verify.mjs <html…> [--widths 1920,1280,1024,800,390] [--shots dir] [--json]` | open in a real browser, check every page at several widths |
| `capture-window.ps1 -SpecFile spec.json` | Windows window capture + UI Automation rects (called by capture.mjs) |
| `hwp-module.mjs status [--json] \| install --yes \| remove --yes` | Hangul automation security module: show state (Hangul installed · module registered · 32/64-bit), install Hancom's official module (download from the URL Hancom's developer site links, SHA-256 pinned, `%LOCALAPPDATA%\HNC\HwpAutomation` + HKCU value) or remove it. Changes the user's PC — only with consent |
| `office/office.ps1 -SpecFile spec.json` | Windows: finish DOCX/HWPX with the installed Word / Hangul — TOC page numbers, page texts, save as .hwp/PDF (called by export.mjs; Hangul only when its security module is registered) |
