#!/usr/bin/env node
// 새 원본 폴더 뼈대 만들기 — 모든 책이 같은 구조로 시작하게 함.
//   node init.mjs <원본 폴더> --product "이름" [--kinds manual,handover | design] [--langs ko,en] [--force]
// design = 설계 문서(요구사항 → 기능 → 화면 → 데이터 → 인터페이스 → 아키텍처 → 상세 설계 → 화면 디자인).
//          handover 형식으로 빌드하므로 handover 와 같은 책에 둘 수 없음 — 다른 폴더(예: docs/design)에 만듦.
// 이미 있는 파일은 건드리지 않음(--force 없이는). 만든 파일 목록을 출력.
import fs from "node:fs";
import path from "node:path";
import { jongseongIndexOf } from "./lib/shared/hangul.mjs";
import { designPages, designTitle } from "./lib/design-templates.mjs";

// 받침에 맞춘 조사: 을/를 (영문 · 숫자로 끝나면 「를」)
export function objJosa(word) { const j = jongseongIndexOf(String(word).trim().slice(-1)); return j > 0 ? "을" : "를"; }

const T = {
  ko: {
    manualTitle: "사용 설명서", handoverTitle: "개발 인수인계",
    start: "시작하기", user: "사용자 안내", ops: "운영자 안내", appendix: "부록", structure: "구조", changes: "변경과 주의점",
    home: (p, ops = true) => `---\nid: home\ntitle: ${p} 사용 설명서\ntype: home\n---\n\n${p}${objJosa(p)} 쓰는 ${ops ? "사용자와 운영하는 운영자를" : "사람을"} 위한 설명서. 실제 화면에 번호를 붙여 영역마다 설명함.\n\n## 어디서부터 볼까 {#start}\n\n::: cards\n- [사용자 안내](TODO-user-section) — 한 줄 설명.\n${ops ? "- [운영자 안내](TODO-ops-section) — 한 줄 설명.\n" : ""}:::\n\n## 읽는 법 {#how-to-read}\n\n- 화면 그림의 빨간 상자와 번호 — 설명 대상 영역. 번호에 마우스를 올리면 그림과 설명이 함께 강조됨.\n- 점선 밑줄 낱말 — 용어 사전에 정의된 말. 마우스를 올리면 뜻 표시, 누르면 용어 사전으로 이동.\n- 회색 사각 번호 — 따라 하는 순서.\n- 모든 화면은 샘플 데이터로 캡처함. 실제 사용자 데이터 아님.\n`,
    overview: (p) => `---\nid: overview\ntitle: 한눈에 보기\ntype: home\nsources: []\n---\n\n${p} 전체 구조를 그림 한 장으로 정리.\n\n## 전체 구조 {#map}\n\n::: diagram overview "${p} 전체 구조"\n1. **TODO** — 설명.\n:::\n\n## 처음 볼 파일 {#first-files}\n\n| 파일 | 하는 일 | 고칠 때 |\n|---|---|---|\n| \`TODO\` | TODO | TODO |\n`,
    glossaryPage: (kind) => `---\nid: glossary\ntitle: 용어 사전\ntype: glossary\n---\n\n${kind === "manual" ? "이 설명서에서 쓰는 주요 용어의 정본. 본문의 점선 밑줄 낱말이 모두 여기로 연결됨." : "설명서와 같은 정본에서 만든 용어 사전. 개발 용어 포함."}\n`,
    glossary: "# 용어 사전\n\n두 책이 함께 쓰는 용어 정본. 형식은 app-docs references/source-format.md 참고.\n\n## 예시 용어 {#example}\n- en: example term\n- audience: all\n- def_en: Replace this entry.\n\n이 항목을 지우고 실제 용어로 바꿈.\n"
  },
  en: {
    manualTitle: "User Guide", handoverTitle: "Developer Handover",
    start: "Getting started", user: "For users", ops: "For operators", appendix: "Appendix", structure: "Structure", changes: "Changes and pitfalls",
    home: (p, ops = true) => `---\nid: home\ntitle: ${p} User Guide\ntype: home\n---\n\nA guide for people who use ${p}${ops ? " and the operators who run it" : ""}. Each screen is shown with numbered areas.\n\n## Where to start {#start}\n\n::: cards\n- [For users](TODO-user-section) — One line.\n${ops ? "- [For operators](TODO-ops-section) — One line.\n" : ""}:::\n`,
    overview: (p) => `---\nid: overview\ntitle: Overview\ntype: home\nsources: []\n---\n\nThe whole of ${p} in one picture.\n\n## Architecture {#map}\n\n::: diagram overview "${p} architecture"\n1. **TODO** — Description.\n:::\n`,
    glossaryPage: (kind) => `---\nid: glossary\ntitle: Glossary\ntype: glossary\n---\n\nThe source of truth for key terms.\n`,
    glossary: "# Glossary\n\n## Example term {#example}\n- en: example term\n- audience: all\n\nReplace this entry.\n"
  }
};

function parseArgs(argv) {
  const a = { _: [], product: null, version: "0.1.0", kinds: ["manual", "handover"], langs: ["ko"], force: false, ops: true };
  for (let i = 0; i < argv.length; i++) {
    const v = argv[i];
    if (v === "--product") a.product = argv[++i];
    else if (v === "--kinds") a.kinds = argv[++i].split(",");
    else if (v === "--langs") a.langs = argv[++i].split(",");
    else if (v === "--force") a.force = true;
    else if (v === "--version") a.version = argv[++i];
    else if (v === "--no-ops") a.ops = false;
    else a._.push(v);
  }
  return a;
}

export function scaffold(dir, { product, kinds, langs, force = false, version = "0.1.0", ops = true }) {
  if (kinds.includes("design") && kinds.length > 1) throw new Error("design 은 단독으로만 만듦 — handover 형식으로 빌드하므로 manual · handover 와 다른 폴더에 만듦");
  const made = [];
  const put = (rel, text) => {
    const f = path.join(dir, rel);
    if (fs.existsSync(f) && !force) return;
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, text);
    made.push(rel.replace(/\\/g, "/"));
  };
  const loc = (key) => (langs.length > 1 ? `{ ${langs.map((l) => `${l}: ${T[l] ? T[l][key] : T.en[key]}`).join(", ")} }` : (T[langs[0]] || T.en)[key]);
  const mBlock = kinds.includes("manual") ? `manual:\n  title: ${loc("manualTitle")}\n  output: manual.html\n` : "";
  const hBlock = kinds.includes("handover") ? `handover:\n  title: ${loc("handoverTitle")}\n  output: handover.html\n  manual_link: manual.html     # 배포 위치 기준 설명서 경로\n  release_count: 3\n` : "";
  const design = kinds.includes("design");
  const dBlock = design ? `handover:\n  title: ${langs.length > 1 ? `{ ${langs.map((l) => `${l}: ${designTitle[l] || designTitle.en}`).join(", ")} }` : (designTitle[langs[0]] || designTitle.en)}\n  output: design.html\n` : "";
  put("book.yml", `product: ${product}\nversion: ${version}\nlanguages: [${langs.join(", ")}]\ncopyright: © ${new Date().getFullYear()} ${product}\ncontact: []   # - { label: 문의, value: support@example.com }\n\n${mBlock}${hBlock}${dBlock}\n# theme:\n#   extends: ./org-theme.yml     # 조직 공통 토큰\n#   color: { brand: "#3a5ccc" }\n#   font: { body: { family: "Pretendard Variable", source: pretendard } }\n\n# delivery:                       # 고객 납품물이면 — references/delivery-profile.md\n#   profile: <보관함의 고객 프로필>  # profile.mjs list 로 확인\n#   project: { name: <사업명> }\n#   status: draft\n`);
  put("glossary.md", (T[langs[0]] || T.en).glossary);
  put("screens/.gitkeep", "");
  put("diagrams/.gitkeep", "");
  if (design) put("mockups/.gitkeep", "");
  put(".progress.md", design ? `# 작업 진행 기록 (app-docs design)\n\n세션이 끊겨도 이어서 작업하기 위한 메모. 단계 · 결정 · 남은 일을 갱신함. 절차는 references/design-guide.md.\n\n- [ ] 1. 구상 인터뷰 · 범위 — 사용자 확인\n- [ ] 2. 목차 · ID 규칙 — 사용자 확인\n- [ ] 3. 요구사항 · 기능 · 화면 · 데이터 · 인터페이스 · 아키텍처 정의\n- [ ] 4. 화면 목업 — 사용자 확인\n- [ ] 5. 상세 설계\n- [ ] 6. 독립 검토 · 반영 — 사용자 확인\n- [ ] 7. 확정 · 전달\n\n## 결정\n\n## 남은 일\n` : `# 작업 진행 기록 (app-docs)\n\n세션이 끊겨도 이어서 작업하기 위한 메모. 단계 · 결정 · 남은 일을 갱신함.\n\n- [ ] 1. 앱 조사\n- [ ] 2. 목차 초안 — 사용자 확인\n- [ ] 3. 샘플 데이터 · 캡처 — 사용자 확인\n- [ ] 4. 용어 사전 · 본문 · 도식\n- [ ] 5. 빌드 · 점검\n- [ ] 6. 전달 — 사용자 확인(발표 자료 여부)\n\n## 결정\n\n## 남은 일\n`);
  for (const lang of langs) {
    const t = T[lang] || T.en;
    if (kinds.includes("manual")) {
      put(`manual/${lang}/00-start/_part.yml`, `title: ${t.start}\n`);
      put(`manual/${lang}/00-start/00-home.md`, t.home(product, ops));
      put(`manual/${lang}/10-user/_part.yml`, `title: ${t.user}\n`);
      if (ops) put(`manual/${lang}/20-ops/_part.yml`, `title: ${t.ops}\n`);   // 운영자 일이 없는 앱은 --no-ops
      put(`manual/${lang}/90-appendix/_part.yml`, `title: ${t.appendix}\n`);
      put(`manual/${lang}/90-appendix/90-glossary.md`, t.glossaryPage("manual"));
    }
    if (design) {
      const d = designPages(lang, product);
      for (const [folder, title] of Object.entries(d.parts)) put(`handover/${lang}/${folder}/_part.yml`, `title: ${title}\n`);
      for (const [rel, text] of Object.entries(d.pages)) put(`handover/${lang}/${rel}`, text);
      put(`handover/${lang}/90-appendix/90-glossary.md`, t.glossaryPage("handover"));
    }
    if (kinds.includes("handover")) {
      put(`handover/${lang}/00-start/_part.yml`, `title: ${t.start}\n`);
      put(`handover/${lang}/00-start/00-overview.md`, t.overview(product));
      put(`handover/${lang}/10-structure/_part.yml`, `title: ${t.structure}\n`);
      put(`handover/${lang}/20-changes/_part.yml`, `title: ${t.changes}\n`);
      put(`handover/${lang}/90-appendix/_part.yml`, `title: ${t.appendix}\n`);
      put(`handover/${lang}/90-appendix/90-glossary.md`, t.glossaryPage("handover"));
    }
  }
  return made;
}

export function main(argv) {
  const a = parseArgs(argv);
  if (a._.length !== 1 || !a.product) { console.log('사용법: node init.mjs <원본 폴더> --product "이름" [--version x.y.z] [--kinds manual,handover | design] [--langs ko,en] [--no-ops] [--force]'); return 2; }
  let made;
  try { made = scaffold(path.resolve(a._[0]), a); } catch (e) { console.log(e.message); return 2; }
  console.log(made.length ? `만든 파일 ${made.length}개:\n` + made.map((m) => "  " + m).join("\n") : "새로 만든 파일 없음(이미 있음)");
  return 0;
}

if (process.argv[1] && process.argv[1].endsWith("init.mjs")) process.exit(main(process.argv.slice(2)));
