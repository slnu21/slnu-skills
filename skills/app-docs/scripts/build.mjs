#!/usr/bin/env node
// app-docs 빌더 — md 원본 → 단일 HTML 웹북.
//   node build.mjs <원본 폴더> [--kind manual|handover|all] [--lang ko|en|all] [--out <폴더>]
//                  [--split] [--date YYYY-MM-DD] [--allow-id-removal] [--strict] [--json]
//                  [--profile <이름>|none] [--profiles <보관함 폴더>]
// 끝 코드: 0 성공 · 1 오류(결과 파일 안 씀) · 2 사용법 오류
import fs from "node:fs";
import path from "node:path";
import { loadBook, BuildError } from "./lib/config.mjs";
import { buildBook, outputName, compareHelpMap } from "./lib/build-book.mjs";

function parseArgs(argv) {
  const a = { _: [], kind: "all", lang: "all", out: null, split: false, date: null, allowIdRemoval: false, strict: false, json: false, profile: undefined, profiles: null };
  for (let i = 0; i < argv.length; i++) {
    const v = argv[i];
    if (v === "--kind") a.kind = argv[++i];
    else if (v === "--lang") a.lang = argv[++i];
    else if (v === "--out") a.out = argv[++i];
    else if (v === "--date") a.date = argv[++i];
    else if (v === "--profile") a.profile = argv[++i];
    else if (v === "--profiles") a.profiles = argv[++i];
    else if (v === "--split") a.split = true;
    else if (v === "--allow-id-removal") a.allowIdRemoval = true;
    else if (v === "--strict") a.strict = true;
    else if (v === "--json") a.json = true;
    else if (v === "-h" || v === "--help") a.help = true;
    else a._.push(v);
  }
  return a;
}

const USAGE = "사용법: node build.mjs <원본 폴더> [--kind manual|handover|all] [--lang ko|en|all] [--out 폴더] [--split] [--date YYYY-MM-DD] [--allow-id-removal] [--strict] [--json] [--profile 이름|none] [--profiles 보관함 폴더]";

function kb(n) { return n > 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.round(n / 1024) + " KB"; }

function printList(title, list, max = 40) {
  if (!list.length) return;
  console.log(`  ${title} (${list.length})`);
  for (const x of list.slice(0, max)) console.log("    · " + x);
  if (list.length > max) console.log(`    … 외 ${list.length - max}건`);
}

export async function main(argv) {
  const args = parseArgs(argv);
  if (args.help || args._.length !== 1) { console.log(USAGE); return args.help ? 0 : 2; }
  const bookDir = path.resolve(args._[0]);
  let book;
  try { book = loadBook(bookDir, { profile: args.profile, profilesDir: args.profiles }); } catch (e) { report(e); return 1; }
  const outDir = path.resolve(args.out || path.join(bookDir, "dist"));
  const kinds = args.kind === "all" ? ["manual", "handover"].filter((k) => fs.existsSync(path.join(bookDir, k))) : [args.kind];
  const langs = args.lang === "all" ? book.languages : [args.lang];
  if (!kinds.length) { console.error(`manual/ · handover/ 폴더가 없음: ${bookDir}`); return 1; }

  const results = [];
  let failed = false;
  for (const lang of langs) {
    let manualInfo = null;
    for (const kind of kinds.includes("manual") ? ["manual", ...kinds.filter((k) => k !== "manual")] : kinds) {
      if (!fs.existsSync(path.join(bookDir, kind, lang))) {
        // 전체 언어 빌드에서는 그 언어 원본이 없는 책을 건너뜀 (예: 인수인계는 한국어만)
        if (args.lang === "all") { if (!args.json) console.log(`- ${kind}/${lang}: 원본 없음 — 건너뜀`); continue; }
        console.error(`원본 없음: ${kind}/${lang}`); failed = true; continue;
      }
      // 인수인계 → 설명서 링크 검사용 설명서 제목 목록
      if (kind === "handover" && !manualInfo && fs.existsSync(path.join(bookDir, "manual", lang))) {
        try { manualInfo = buildBook(bookDir, { book, kind: "manual", lang, date: args.date, mode: "single" }).headingIndex; } catch { manualInfo = null; }
      }
      let r;
      try { r = buildBook(bookDir, { book, kind, lang, date: args.date, mode: args.split ? "split" : "single", manualInfo }); }
      catch (e) { report(e); failed = true; continue; }
      if (kind === "manual") manualInfo = r.headingIndex;
      const name = outputName(book, kind, lang);
      const rep = r.report;
      // 도움말 id 가 사라졌는지
      if (r.helpMap) {
        const hmFile = path.join(outDir, name.replace(/\.html$/i, ".help-map.json"));
        if (fs.existsSync(hmFile)) {
          const gone = compareHelpMap(JSON.parse(fs.readFileSync(hmFile, "utf8")), r.helpMap);
          if (gone.length && !args.allowIdRemoval) rep.errors.push(`앱 도움말이 쓰던 주소가 사라짐 — id 를 되살리거나 --allow-id-removal: ${gone.join(", ")}`);
          else if (gone.length) rep.warnings.push(`사라진 도움말 주소(허용됨): ${gone.join(", ")}`);
        }
      }
      if (rep.bytes > 15 * 1048576) rep.warnings.push(`결과 파일이 큼(${kb(rep.bytes)}) — 캡처를 WebP 로, 또는 --split`);
      const bad = rep.errors.length || (args.strict && rep.warnings.length);
      if (!bad) {
        fs.mkdirSync(outDir, { recursive: true });
        if (args.split) {
          const dir = path.join(outDir, name.replace(/\.html$/i, ""));
          fs.mkdirSync(path.join(dir, "assets"), { recursive: true });
          for (const [f, buf] of r.assets.files) fs.writeFileSync(path.join(dir, f), buf);
          fs.writeFileSync(path.join(dir, "index.html"), r.html);
        } else fs.writeFileSync(path.join(outDir, name), r.html);
        if (r.helpMap) fs.writeFileSync(path.join(outDir, name.replace(/\.html$/i, ".help-map.json")), JSON.stringify(r.helpMap, null, 2) + "\n");
      }
      results.push({ kind, lang, file: bad ? null : path.join(outDir, args.split ? name.replace(/\.html$/i, "/index.html") : name), ...rep });
      if (!args.json) {
        console.log(`\n${bad ? "✖" : "✔"} ${kind}/${lang} → ${bad ? "(쓰지 않음)" : path.relative(process.cwd(), path.join(outDir, name))}  · 페이지 ${rep.pages} · ${kb(rep.bytes)} · 가림 ${rep.redacted}건`);
        printList("오류", rep.errors);
        printList("경고", rep.warnings);
        printList("민감 정보 확인 목록", rep.censorWarn);
        printList("문체", rep.style, 25);
        printList("안내", rep.info, 20);
      }
      if (bad) failed = true;
    }
  }
  if (args.json) console.log(JSON.stringify(results, null, 2));
  return failed ? 1 : 0;
}

function report(e) {
  if (e instanceof BuildError) {
    console.error("✖ " + e.message);
    for (const x of e.list) console.error("    · " + x);
  } else console.error(e && e.stack ? e.stack : e);
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, "/").replace(/^\//, "")}` || process.argv[1].endsWith("build.mjs")) {
  main(process.argv.slice(2)).then((code) => process.exit(code));
}
