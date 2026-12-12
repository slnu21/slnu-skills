// HWPX 작성기 — 의존성 없음(직접 쓰는 OWPML + zip.mjs). 중간 문서 모델(docmodel.mjs) → .hwpx (한글 2014 이상 · 한컴오피스).
//   서식은 ID 표: 글자 모양(charPr) · 문단 모양(paraPr) · 테두리/배경(borderFill) 을 쓰는 만큼 만들어 번호로 참조.
//   스타일은 한글 이름(바탕글 · 본문 · 개요 1–6 · 캡션 · 차례 제목 · 차례 1–3 · 머리말)으로 정의 → 고객 양식에 같은 이름이 있으면 그 모양을 씀.
//   고객 양식(.hwpx): 양식의 글꼴 · 모양 · 스타일 · 쪽 설정 · 머리말/꼬리말을 두고 우리 정의는 그 뒤 번호로 덧붙임.
//     - 양식 본문에 {{본문}} 문단이 있으면 그 자리에 앞쪽 지면 + 본문, 앞뒤(고객 표지 등)는 빈칸만 채워 유지
//     - 없으면 양식 첫 문단의 구역 설정 · 머리말/꼬리말만 쓰고 표지를 만들어 씀
// 목차 쪽 번호는 한글이 있어야 알 수 있음 → export 가 한글로 1차 파일의 쪽 글자를 읽어(tocPagesFromTexts) 2차에 채움.
import { zip, unzip } from "./zip.mjs";
import { runsText, circled, paletteOf, tint, pageGeometry, slotParts, colWidths, ID_LIKE, fillPlaceholders, placeholderValues } from "./docmodel.mjs";
import { formatDate, isoOf, personOf } from "./print.mjs";
import { imageSize } from "./images.mjs";
import { loc } from "./config.mjs";

export const U = (mm) => Math.round((mm * 7200) / 25.4);   // mm → HWPUNIT(1/7200 인치)
const PX_MM = 25.4 / 96;
export const hx = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
const XH = `<?xml version="1.0" encoding="UTF-8" standalone="yes" ?>`;
const NS = `xmlns:ha="http://www.hancom.co.kr/hwpml/2011/app" xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph" xmlns:hp10="http://www.hancom.co.kr/hwpml/2016/paragraph" xmlns:hs="http://www.hancom.co.kr/hwpml/2011/section" xmlns:hc="http://www.hancom.co.kr/hwpml/2011/core" xmlns:hh="http://www.hancom.co.kr/hwpml/2011/head" xmlns:hhs="http://www.hancom.co.kr/hwpml/2011/history" xmlns:hm="http://www.hancom.co.kr/hwpml/2011/master-page" xmlns:hpf="http://www.hancom.co.kr/schema/2011/hpf" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:opf="http://www.idpf.org/2007/opf/" xmlns:ooxmlchart="http://www.hancom.co.kr/hwpml/2016/ooxmlchart" xmlns:hwpunitchar="http://www.hancom.co.kr/hwpml/2016/HwpUnitChar" xmlns:epub="http://www.idpf.org/2007/ops" xmlns:config="urn:oasis:names:tc:opendocument:xmlns:config:1.0"`;
const LANGS = ["hangul", "latin", "hanja", "japanese", "other", "symbol", "user"];
const all = (v) => LANGS.map((l) => `${l}="${v}"`).join(" ");

// 같은 정의는 한 번만(번호 재사용). base = 양식 정의 뒤에 붙일 때 시작 번호
function registry(render, base = 0) {
  const items = [], keys = new Map();
  return {
    get(spec) { const k = JSON.stringify(spec); if (!keys.has(k)) { keys.set(k, items.length); items.push(spec); } return keys.get(k) + base; },
    xml: () => items.map((s, i) => render(i + base, s)).join(""), count: () => items.length, base
  };
}

// 1차 파일의 쪽 글자(한글 GetPageText) → 목차 항목마다 쪽 번호.
//   startText: 쪽 번호 1 이 붙는 첫 문단의 글자(앞쪽 지면 첫 제목 등) — 그 글자가 처음 나오는 쪽 = 1쪽(그 앞은 표지).
//   없거나 못 찾으면 cover 쪽 수만큼 뺌. 목차 쪽은 「제목 + 00」(1차 자리 숫자)이 든 쪽 → 그 뒤부터 항목 제목을 차례로 찾음
export function tocPagesFromTexts(texts, toc, { cover = 1, startText = null, placeholder = "00" } = {}) {
  const norm = (s) => String(s ?? "").replace(/[\s\u00a0·.…]+/g, "");
  const pages = texts.map(norm);
  if (startText) { const k = pages.findIndex((p) => p.includes(norm(startText))); if (k >= 0) cover = k; }
  const labels = toc.map((t) => norm(`${t.no || ""}${t.title}`));
  let start = 0;
  pages.forEach((p, i) => { if (labels.some((l) => l && p.includes(l + placeholder))) start = i + 1; });
  const map = new Map(), missing = [];
  let cur = start;
  toc.forEach((t, k) => {
    const l = labels[k];
    let found = -1;
    for (let i = cur; i < pages.length; i++) if (pages[i].includes(l)) { found = i; break; }
    if (found < 0) { missing.push(t.target); return; }
    map.set(t.target, found + 1 - cover);
    cur = found;
  });
  return { map, missing, tocEnd: start, cover };
}

// ── 양식 header.xml 읽기: 개수 · 스타일 이름 → 번호 ──
function readHead(xml) {
  const cnt = (tag) => { const m = xml.match(new RegExp(`<hh:${tag}\\b[^>]*itemCnt="(\\d+)"`)); return m ? +m[1] : 0; };
  const maxId = (tag) => { let mx = -1; for (const m of xml.matchAll(new RegExp(`<hh:${tag} id="(\\d+)"`, "g"))) mx = Math.max(mx, +m[1]); return mx; };
  const styles = new Map();
  for (const m of xml.matchAll(/<hh:style id="(\d+)" type="(PARA|CHAR)" name="([^"]*)" engName="([^"]*)" paraPrIDRef="(\d+)" charPrIDRef="(\d+)"/g)) {
    const s = { id: +m[1], type: m[2], name: m[3], engName: m[4], paraPr: +m[5], charPr: +m[6] };
    styles.set(m[3], s); if (m[4]) styles.set(m[4].toLowerCase(), s);
  }
  // 개요(제목) 문단 모양에 자동 번호가 걸렸는지
  const outlined = new Set();
  for (const m of xml.matchAll(/<hh:paraPr id="(\d+)"[\s\S]*?<\/hh:paraPr>/g)) if (/<hh:heading type="(OUTLINE|NUMBER)"/.test(m[0])) outlined.add(+m[1]);
  const fontCnt = {};
  for (const m of xml.matchAll(/<hh:fontface lang="([A-Z]+)" fontCnt="(\d+)">([\s\S]*?)<\/hh:fontface>/g)) fontCnt[m[1]] = { n: +m[2], faces: [...m[3].matchAll(/face="([^"]*)"/g)].map((x) => x[1]) };
  return {
    bf: Math.max(cnt("borderFills"), maxId("borderFill")),   // borderFill id 는 1부터 → 다음 번호 = 개수 + 1
    cp: Math.max(cnt("charProperties"), maxId("charPr") + 1), pp: Math.max(cnt("paraProperties"), maxId("paraPr") + 1),
    tab: Math.max(cnt("tabProperties"), maxId("tabPr") + 1), style: Math.max(cnt("styles"), maxId("style") + 1),
    styles, outlined, fontCnt
  };
}

// model: docModel() 결과. opts: theme, font, mono, figures, images, logos, template(Buffer .hwpx), letter,
//   pageNums: Map(target → 쪽) | null, totalPages: 본문 쪽 수 | null
export function writeHwpx(model, opts = {}) {
  const { set, lang } = model;
  const LB = set.LB, v = set.vars;
  const P = paletteOf(opts.theme, set);
  const font = opts.font || (lang === "ko" ? "맑은 고딕" : "Calibri"), mono = opts.mono || "Consolas";
  const G = pageGeometry(set);
  const TW = U(G.cw);
  const warnings = [], report = { template: null, placeholders: [], unknown: [], styles: { reused: [], added: [] }, figures: 0, images: 0, missingFigures: [] };
  const figures = opts.figures || new Map(), images = opts.images || new Map(), logos = opts.logos || {};
  const usedLogos = new Set();   // 실제로 들어간 로고(고객 양식이 표지 · 머리말을 대신하면 안 들어감)
  const useLogo = (L) => { for (const k of Object.keys(logos)) if (logos[k] === L) usedLogos.add(k); return L; };

  // 양식
  let T = null;
  if (opts.template) {
    T = readHwpxTemplate(opts.template);
    report.template = { marker: T.marker, sections: T.sectionCount };
    if (T.sectionCount > 1) warnings.push(`양식 구역 파일이 ${T.sectionCount}개 — 첫 구역(section0)만 씀`);
  }
  const H = T ? readHead(T.head) : null;

  // 글꼴: 양식이 있으면 그 목록 뒤에(같은 이름이면 그 번호)
  const fontIds = {};
  const faces = [font, mono];
  const fontAdd = {};   // lang → 덧붙일 이름
  for (const L of LANGS.map((x) => x.toUpperCase())) {
    const have = H && H.fontCnt[L] ? H.fontCnt[L].faces : [];
    fontAdd[L] = [];
    faces.forEach((f) => {
      let idx = have.indexOf(f);
      if (idx < 0) { idx = have.length + fontAdd[L].length; fontAdd[L].push(f); }
      (fontIds[L] = fontIds[L] || {})[f] = idx;
    });
  }
  const fref = (f) => `<hh:fontRef ${LANGS.map((l) => `${l}="${fontIds[l.toUpperCase()][f]}"`).join(" ")}/>`;

  // ── ID 표 ──
  const BF = registry((id, s) => {
    const side = (tag, b) => (b ? `<hh:${tag} type="${b[2] || "SOLID"}" width="${b[0]} mm" color="${b[1]}"/>` : `<hh:${tag} type="NONE" width="0.1 mm" color="#000000"/>`);
    return `<hh:borderFill id="${id + 1}" threeD="0" shadow="0" centerLine="NONE" breakCellSeparateLine="0"><hh:slash type="NONE" Crooked="0" isCounter="0"/><hh:backSlash type="NONE" Crooked="0" isCounter="0"/>${side("leftBorder", s.l)}${side("rightBorder", s.r)}${side("topBorder", s.t)}${side("bottomBorder", s.b)}<hh:diagonal type="SOLID" width="0.1 mm" color="#000000"/>${s.fill ? `<hc:fillBrush><hc:winBrush faceColor="${s.fill}" hatchColor="#999999" alpha="0"/></hc:fillBrush>` : ""}</hh:borderFill>`;
  }, H ? H.bf : 0);
  const bf = (s) => BF.get(s) + 1;
  const BF_NONE = bf({});
  const box = (w, c) => ({ l: [w, c], r: [w, c], t: [w, c], b: [w, c] });
  const CP = registry((id, s) => `<hh:charPr id="${id}" height="${Math.round(s.pt * 100)}" textColor="${s.color || P.ink}" shadeColor="${s.shade || "none"}" useFontSpace="0" useKerning="0" symMark="NONE" borderFillIDRef="${BF_NONE}">${fref(s.mono ? mono : font)}<hh:ratio ${all(100)}/><hh:spacing ${all(s.sp || 0)}/><hh:relSz ${all(100)}/><hh:offset ${all(0)}/>${s.bold ? "<hh:bold/>" : ""}${s.italic ? "<hh:italic/>" : ""}<hh:underline type="${s.u ? "BOTTOM" : "NONE"}" shape="SOLID" color="${s.color || "#000000"}"/><hh:strikeout shape="${s.strike ? "SOLID" : "NONE"}" color="#000000"/><hh:outline type="NONE"/><hh:shadow type="NONE" color="#C0C0C0" offsetX="10" offsetY="10"/></hh:charPr>`, H ? H.cp : 0);
  const cp = (s = {}) => CP.get({ pt: 10, ...s });
  const TB = registry((id, s) => `<hh:tabPr id="${id}" autoTabLeft="0" autoTabRight="${s.autoRight ? 1 : 0}">${(s.items || []).map((t) => `<hh:tabItem pos="${t.pos}" type="${t.type}" leader="${t.leader || "NONE"}"/>`).join("")}</hh:tabPr>`, H ? H.tab : 0);
  const TAB0 = TB.get({});
  const PP = registry((id, s) => {
    const m = (k) => `<hh:margin><hc:intent value="${(s.indent || 0) * k}" unit="HWPUNIT"/><hc:left value="${(s.left || 0) * k}" unit="HWPUNIT"/><hc:right value="${(s.right || 0) * k}" unit="HWPUNIT"/><hc:prev value="${(s.prev || 0) * k}" unit="HWPUNIT"/><hc:next value="${(s.next || 0) * k}" unit="HWPUNIT"/></hh:margin><hh:lineSpacing type="PERCENT" value="${s.line || 160}" unit="HWPUNIT"/>`;
    return `<hh:paraPr id="${id}" tabPrIDRef="${s.tab ?? TAB0}" condense="0" fontLineHeight="0" snapToGrid="1" suppressLineNumbers="0" checked="0" textDir="LTR"><hh:align horizontal="${s.align || "JUSTIFY"}" vertical="BASELINE"/><hh:heading type="NONE" idRef="0" level="0"/><hh:breakSetting breakLatinWord="KEEP_WORD" breakNonLatinWord="KEEP_WORD" widowOrphan="1" keepWithNext="${s.keep ? 1 : 0}" keepLines="0" pageBreakBefore="0" lineWrap="BREAK"/><hh:autoSpacing eAsianEng="0" eAsianNum="0"/><hp:switch><hp:case hp:required-namespace="http://www.hancom.co.kr/hwpml/2016/HwpUnitChar">${m(1)}</hp:case><hp:default>${m(2)}</hp:default></hp:switch><hh:border borderFillIDRef="${s.bf || BF_NONE}" offsetLeft="0" offsetRight="0" offsetTop="0" offsetBottom="${s.ob || 0}" connect="0" ignoreMargin="0"/></hh:paraPr>`;
  }, H ? H.pp : 0);
  const pp = (s = {}) => PP.get(s);

  // ── 스타일(한글 이름). 양식에 같은 이름이 있으면 그 번호 · 모양 ──
  const NEW_STYLES = [];
  const styleBase = H ? H.style : 0;
  const defineStyle = (name, engName, paraPr, charPr, type = "PARA") => {
    if (H) {
      const hit = H.styles.get(name) || H.styles.get(engName.toLowerCase());
      if (hit) { report.styles.reused.push(name); return { id: hit.id, pp: hit.paraPr, cp: hit.charPr, tpl: true, outlined: H.outlined.has(hit.paraPr) }; }
    }
    const id = styleBase + NEW_STYLES.length;
    NEW_STYLES.push({ id, name, engName, paraPr, charPr, type });
    if (H) report.styles.added.push(name);
    return { id, pp: paraPr, cp: charPr, tpl: false, outlined: false };
  };
  const CP0 = cp({}), PP0 = pp({ line: 160, next: 400 });
  const ST = {
    normal: defineStyle("바탕글", "Normal", pp({ line: 160 }), CP0),
    body: defineStyle("본문", "Body", PP0, CP0),
    h: [1, 2, 3, 4, 5, 6].map((n) => {
      const sz = [16, 13, 11.5, 10.5, 10, 10][n - 1];
      const ppS = n === 1 ? pp({ align: "LEFT", line: 140, next: 900, ob: 400, keep: true, bf: bf({ b: ["0.4", P.brand] }) }) : pp({ align: "LEFT", line: 140, prev: n === 2 ? 1600 : 1100, next: 500, keep: true });
      return defineStyle(`개요 ${n}`, `Outline ${n}`, ppS, cp({ pt: sz, bold: true, color: n === 1 ? P.brand : n >= 5 ? P.ink2 : P.ink }));
    }),
    caption: defineStyle("캡션", "Caption", pp({ align: "CENTER", line: 140, prev: 200, next: 900 }), cp({ pt: 9, color: P.ink2 })),
    tocTitle: defineStyle("차례 제목", "TOC Heading", pp({ align: "LEFT", line: 140, next: 900, ob: 400, bf: bf({ b: ["0.4", P.brand] }) }), cp({ pt: 15, bold: true, color: P.brand })),
    toc: [1, 2, 3].map((n) => defineStyle(`차례 ${n}`, `TOC ${n}`, pp({ align: "LEFT", line: 140, left: (n - 1) * 1400, prev: n === 1 ? 500 : 0, next: 160 }), cp({ pt: 10, bold: n === 1 }))),
    header: defineStyle("머리말", "Header", pp({ align: "LEFT", line: 100 }), cp({ pt: 8, color: P.ink2 }))
  };
  const headingNumbered = (lvl) => ST.h[lvl - 1].outlined;

  // ── 그림 ──
  const BIN = [];
  let uid = 1000;
  const binOf = (buf, ext) => {
    const hit = BIN.find((b) => b.buf.equals(buf));
    if (hit) return hit.id;
    const id = `adimage${BIN.length + 1}`;
    BIN.push({ id, buf, ext: ext === "jpeg" ? "jpg" : ext });
    return id;
  };
  const pic = (buf, ext, wMM, hMM) => {
    const id = binOf(buf, ext);
    const size = imageSize(buf, ext === "png" ? ".png" : ".jpg") || { w: 100, h: 100 };
    const w = U(wMM), h = U(hMM), ow = size.w * 75, oh = size.h * 75;
    const i1 = uid++, i2 = uid++;
    return `<hp:pic id="${i1}" zOrder="${i1}" numberingType="PICTURE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" href="" groupLevel="0" instid="${i2}" reverse="0"><hp:offset x="0" y="0"/><hp:orgSz width="${ow}" height="${oh}"/><hp:curSz width="${w}" height="${h}"/><hp:flip horizontal="0" vertical="0"/><hp:rotationInfo angle="0" centerX="${w >> 1}" centerY="${h >> 1}" rotateimage="1"/><hp:renderingInfo><hc:transMatrix e1="1" e2="0" e3="0" e4="0" e5="1" e6="0"/><hc:scaMatrix e1="${(w / ow).toFixed(6)}" e2="0" e3="0" e4="0" e5="${(h / oh).toFixed(6)}" e6="0"/><hc:rotMatrix e1="1" e2="0" e3="0" e4="0" e5="1" e6="0"/></hp:renderingInfo><hc:img binaryItemIDRef="${id}" bright="0" contrast="0" effect="REAL_PIC" alpha="0"/><hp:imgRect><hc:pt0 x="0" y="0"/><hc:pt1 x="${ow}" y="0"/><hc:pt2 x="${ow}" y="${oh}"/><hc:pt3 x="0" y="${oh}"/></hp:imgRect><hp:imgClip left="0" right="${ow}" top="0" bottom="${oh}"/><hp:inMargin left="0" right="0" top="0" bottom="0"/><hp:imgDim dimwidth="${ow}" dimheight="${oh}"/><hp:effects/><hp:sz width="${w}" widthRelTo="ABSOLUTE" height="${h}" heightRelTo="ABSOLUTE" protect="0"/><hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="COLUMN" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/><hp:outMargin left="0" right="0" top="0" bottom="0"/></hp:pic>`;
  };
  const fitPic = (buf, ext, wpx, hpx, maxW, maxH) => {
    let w = wpx * PX_MM, h = hpx * PX_MM;
    if (w > maxW) { h *= maxW / w; w = maxW; }
    if (h > maxH) { w *= maxH / h; h = maxH; }
    return pic(buf, ext, w, h);
  };

  // ── 문단 · 글자 ──
  const tText = (t) => hx(t).replace(/\t/g, "<hp:tab/>").replace(/\n/g, "<hp:lineBreak/>");
  const run = (t, c = CP0) => (t === "" || t == null ? "" : `<hp:run charPrIDRef="${c}"><hp:t>${tText(t)}</hp:t></hp:run>`);
  const rawRun = (inner, c = CP0) => `<hp:run charPrIDRef="${c}">${inner}</hp:run>`;
  const para = (runs, p = PP0, o = {}) => `<hp:p id="0" paraPrIDRef="${p}" styleIDRef="${o.style ?? ST.body.id}" pageBreak="${o.pageBreak ? 1 : 0}" columnBreak="0" merged="0">${[].concat(runs).join("") || `<hp:run charPrIDRef="${o.cp ?? CP0}"/>`}</hp:p>`;
  const spacer = (pt) => para(`<hp:run charPrIDRef="${cp({ pt: Math.max(1, pt) })}"/>`, pp({ line: 100 }));
  // 모델 조각 → run. base = 글자 모양 바탕(크기 · 굵기 · 색)
  const runsXml = (runs, base = {}) => runs.map((r) => {
    if (r.br) return `<hp:run charPrIDRef="${cp(base)}"><hp:t><hp:lineBreak/></hp:t></hp:run>`;
    if (r.nref) return run(circled(r.nref), cp({ ...base, bold: true, color: P.mark }));
    const s = { ...base };
    if (r.b) s.bold = true;
    if (r.i) s.italic = true;
    if (r.strike) s.strike = true;
    if (r.code) Object.assign(s, { mono: true, pt: (base.pt || 10) - 0.5, shade: P.codeBg });
    if (r.link) Object.assign(s, { color: P.brand, u: true });
    return run(r.text, cp(s));
  }).join("");

  // ── 표 ──
  // cell: { paras: [xml] | text, cp, pp, bf, span:[cs,rs], h(mm), valign }
  const table = (cols, rows, { bf: tbf = bf(box("0.12", P.line)), headerRows = 0, inM = [1.8, 1.8, 0.8, 0.8], align = "LEFT" } = {}) => {
    const tid = uid++;
    const W = cols.reduce((a, b) => a + b, 0);
    const occ = new Set();
    let Ht = 0;
    const trs = rows.map((r, ri) => {
      let ci = 0, rowH = 0;
      const tcs = r.map((c) => {
        while (occ.has(`${ri},${ci}`)) ci++;
        const [cs, rs] = c.span || [1, 1];
        for (let a = 0; a < rs; a++) for (let b = 0; b < cs; b++) occ.add(`${ri + a},${ci + b}`);
        const w = cols.slice(ci, ci + cs).reduce((a, b) => a + b, 0);
        const h = U(c.h || 7);
        rowH = Math.max(rowH, h);
        const body = c.paras ? c.paras.join("") : para(run(c.text ?? "", c.cp || CP0), c.pp || pp({ align: "LEFT", line: 130 }));
        const xml = `<hp:tc name="" header="${ri < headerRows ? 1 : 0}" hasMargin="${c.inM ? 1 : 0}" protect="0" editable="0" dirty="0" borderFillIDRef="${c.bf || tbf}"><hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="${c.valign || "CENTER"}" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">${body}</hp:subList><hp:cellAddr colAddr="${ci}" rowAddr="${ri}"/><hp:cellSpan colSpan="${cs}" rowSpan="${rs}"/><hp:cellSz width="${w}" height="${h}"/><hp:cellMargin left="${U((c.inM || inM)[0])}" right="${U((c.inM || inM)[1])}" top="${U((c.inM || inM)[2])}" bottom="${U((c.inM || inM)[3])}"/></hp:tc>`;
        ci += cs;
        return xml;
      });
      Ht += rowH;
      return `<hp:tr>${tcs.join("")}</hp:tr>`;
    });
    return `<hp:tbl id="${tid}" zOrder="${uid++}" numberingType="TABLE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" pageBreak="CELL" repeatHeader="${headerRows ? 1 : 0}" rowCnt="${rows.length}" colCnt="${cols.length}" cellSpacing="0" borderFillIDRef="${tbf}" noAdjust="0"><hp:sz width="${W}" widthRelTo="ABSOLUTE" height="${Ht}" heightRelTo="ABSOLUTE" protect="0"/><hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="PARA" vertAlign="TOP" horzAlign="${align}" vertOffset="0" horzOffset="0"/><hp:outMargin left="0" right="0" top="0" bottom="0"/><hp:inMargin left="${U(inM[0])}" right="${U(inM[1])}" top="${U(inM[2])}" bottom="${U(inM[3])}"/>${trs.join("")}</hp:tbl>`;
  };
  const tablePara = (t, align = "LEFT", next = 0) => para(rawRun(t), pp({ align, line: 100, next }));
  const mmCols = (...mm) => { const u = mm.map(U); u[u.length - 1] += TW - u.reduce((a, b) => a + b, 0); return u; };

  // 자주 쓰는 모양
  const S = {
    td: cp({ pt: 9 }), tdB: cp({ pt: 9, bold: true }), th: cp({ pt: 9, bold: true, color: P.onTh }), id: cp({ pt: 9, color: P.brand }),
    lead: cp({ pt: 10.5, color: P.ink2 }), small: cp({ pt: 8.5, color: P.ink2 }), hd: cp({ pt: 8, color: P.ink2 }), hdSec: cp({ pt: 8.5, bold: true, color: P.sec, sp: 20 }),
    code: cp({ pt: 9, mono: true })
  };
  const PS = { cellL: pp({ align: "LEFT", line: 130 }), cellC: pp({ align: "CENTER", line: 130 }), cellR: pp({ align: "RIGHT", line: 130 }), left: pp({ align: "LEFT", line: 130 }), center: pp({ align: "CENTER", line: 130 }), right: pp({ align: "RIGHT", line: 130 }), lead: pp({ line: 160, next: 700 }), small: pp({ line: 150, next: 400 }), code: pp({ align: "LEFT", line: 120 }) };
  const BFS = { cell: bf(box("0.12", P.line)), th: bf({ ...box("0.12", P.line), fill: P.th }), lbl: bf({ ...box("0.12", P.line), fill: P.soft }), none: BF_NONE, code: bf({ fill: P.codeBg }) };
  const cellAlign = (a) => (a === "center" ? PS.cellC : a === "right" ? PS.cellR : PS.cellL);

  // ── 블록 → XML (width mm) ──
  const renderBlocks = (blocks, width, ctx = {}) => blocks.map((b) => renderBlock(b, width, ctx)).join("");
  const renderBlock = (b, width, ctx) => {
    switch (b.t) {
      case "heading": {
        const lvl = Math.min(6, b.level), st = ST.h[lvl - 1];
        const label = `${b.no && !headingNumbered(lvl) ? b.no + " " : ""}${b.text}`;
        return para(run(label, st.cp), st.pp, { style: st.id, pageBreak: b.pageBreak });
      }
      case "para": {
        if (ctx.cell) return para(runsXml(b.runs, { pt: 9 }), PS.cellL);
        if (b.style === "lead") return para(runsXml(b.runs, { pt: 10.5, color: P.ink2 }), PS.lead);
        if (b.style === "small") return para(runsXml(b.runs, { pt: 8.5, color: P.ink2 }), PS.small);
        if (b.style === "caption") return para(runsXml(b.runs, { pt: 9, color: P.ink2 }), ST.caption.pp, { style: ST.caption.id });
        return para(runsXml(b.runs), ST.body.pp, { style: ST.body.id });
      }
      case "list": return listXml(b, width, ctx, 0);
      case "table": return tableXml(b, width, ctx);
      case "code": return tablePara(table([U(width)], [[{ paras: b.text.split("\n").map((l) => para(run(l || " ", S.code), PS.code)), bf: BFS.code, valign: "TOP" }]], { bf: BF_NONE, inM: [2.5, 2.5, 1.6, 1.6] }), "LEFT", 500);
      case "hr": return para("", pp({ line: 100, next: 400, ob: 200, bf: bf({ b: ["0.12", P.rule] }) }));
      case "figure": {
        const f = figures.get(b.id);
        if (!f) { report.missingFigures.push(b.id); return para(run(`[${b.caption || b.id}]`, cp({ italic: true, color: P.ink3 })), PS.center); }
        report.figures++;
        const img = para(rawRun(fitPic(f.png, "png", f.w, f.h, Math.min(width, 165), (G.h - G.top - G.bottom) * 0.7)), pp({ align: "CENTER", line: 100, prev: 300, next: b.caption ? 100 : 600, keep: !!b.caption }));
        return img + (b.caption ? para(run(b.caption, ST.caption.cp), ST.caption.pp, { style: ST.caption.id }) : "");
      }
      case "image": {
        const im = images.get(b.src);
        if (!im) return para(run(`[${b.alt || "그림"}]`, cp({ italic: true, color: P.ink3 })), PS.left);
        report.images++;
        const w = b.w || im.w, h = b.h || (im.h * (b.w ? b.w / im.w : 1));
        return para(rawRun(fitPic(im.buf, im.ext, w, h, width, (G.h - G.top - G.bottom) * 0.7)), pp({ align: "CENTER", line: 100, prev: 200, next: 500 }));
      }
      case "callout": {
        const c = P[b.kind] || P.note;
        const inner = [...(b.label ? [para(run(b.label, cp({ pt: 9.5, bold: true, color: c })), pp({ align: "LEFT", line: 130, next: 150 }))] : []), renderBlocks(b.blocks, width - 10, { ...ctx, cell: true })];
        return tablePara(table([U(width)], [[{ paras: inner, bf: bf({ l: ["1.0", c], fill: tint(c, 0.07) }), valign: "TOP" }]], { bf: BF_NONE, inM: [3.5, 3, 1.8, 1.8] }), "LEFT", 500);
      }
      case "quote": return tablePara(table([U(width)], [[{ paras: [renderBlocks(b.blocks, width - 10, { ...ctx, cell: true })], bf: bf({ l: ["0.7", P.rule] }), valign: "TOP" }]], { bf: BF_NONE, inM: [3.5, 3, 1, 1] }), "LEFT", 400);
      case "details": return para(run(b.summary, cp({ bold: true })), pp({ align: "LEFT", line: 150, prev: 300, next: 150, keep: true })) + renderBlocks(b.blocks, width, ctx);
      default: return "";
    }
  };
  const listXml = (b, width, ctx, depth) => b.items.map((it, i) => {
    const mark = it.n ? circled(it.n) : b.ordered ? `${b.start + i}.` : "•";
    const left = U(6.5 + depth * 6), base = ctx.cell ? { pt: 9 } : {};
    const markCp = cp({ ...base, bold: !!(it.n || b.ordered), color: it.n ? P.mark : P.brand });
    const pFirst = pp({ align: "LEFT", line: ctx.cell ? 130 : 155, left, indent: -U(6.5), next: ctx.cell ? 100 : 200 });
    const pRest = pp({ align: "LEFT", line: ctx.cell ? 130 : 155, left, next: ctx.cell ? 100 : 200 });
    const first = it.blocks[0];
    let out = para(run(mark + " ", markCp) + (first && first.t === "para" ? runsXml(first.runs, base) : ""), pFirst);
    for (const sb of first && first.t === "para" ? it.blocks.slice(1) : it.blocks) {
      if (sb.t === "list") out += listXml(sb, width, ctx, depth + 1);
      else if (sb.t === "para") out += para(runsXml(sb.runs, base), pRest);
      else out += renderBlock(sb, width - (depth + 1) * 6, ctx);
    }
    return out;
  }).join("") + (depth === 0 && !ctx.cell ? spacer(4) : "");
  const tableXml = (b, width, ctx) => {
    const w = colWidths(b.head, b.rows, U(width)).map(Math.round);
    w[w.length - 1] += U(width) - w.reduce((a, x) => a + x, 0);
    const rows = [];
    if (b.head.length) rows.push(b.head.map((c) => ({ paras: [para(runsXml(c.runs, { pt: 9, bold: true, color: P.onTh }), c.align === "left" ? PS.cellL : PS.cellC)], bf: BFS.th })));
    for (const r of b.rows) rows.push(w.map((_, i) => {
      const c = r[i] || { runs: [] };
      const isId = i === 0 && ID_LIKE.test(runsText(c.runs));
      return { paras: [para(runsXml(c.runs, isId ? { pt: 9, color: P.brand } : { pt: 9 }), cellAlign(c.align))], bf: BFS.cell, valign: "TOP" };
    }));
    return tablePara(table(w, rows, { headerRows: b.head.length ? 1 : 0 }), "LEFT", ctx.cell ? 100 : 500);
  };

  // ── 머리말 · 꼬리말 (표 1행 3칸) ──
  const total = opts.totalPages || null;
  const slotCell = (tpl, pos, side) => {
    const sp = slotParts(tpl, v);
    let inner = "";
    for (const x of sp.parts) {
      if (x.logo) { const L = logos[x.logo]; if (L) useLogo(L), inner += rawRun(pic(L.png, "png", (4.6 * L.w) / L.h, 4.6)) + run("  ", S.hd); }
      else if (x.field === "page") inner += rawRun(`<hp:ctrl><hp:autoNum num="1" numType="PAGE"><hp:autoNumFormat type="DIGIT" userChar="" prefixChar="" suffixChar="" supscript="0"/></hp:autoNum></hp:ctrl>`, S.hd);
      else if (x.field === "pages") inner += total ? run(String(total), S.hd) : rawRun(`<hp:ctrl><hp:autoNum num="1" numType="TOTAL_PAGE"><hp:autoNumFormat type="DIGIT" userChar="" prefixChar="" suffixChar="" supscript="0"/></hp:autoNum></hp:ctrl>`, S.hd);
      else inner += run(x.text, sp.security ? S.hdSec : S.hd);
    }
    const line = side === "header" ? { b: ["0.12", tint(P.brand, 0.45)] } : { t: ["0.12", tint(P.brand, 0.45)] };
    return { paras: [para(inner, pos === "center" ? PS.center : pos === "right" ? PS.right : PS.left, { style: ST.header.id })], bf: bf(line), valign: side === "header" ? "BOTTOM" : "TOP" };
  };
  const hfTable = (side) => {
    const cols = [Math.round(TW * 0.4), Math.round(TW * 0.2)]; cols.push(TW - cols[0] - cols[1]);
    return table(cols, [["left", "center", "right"].map((pos) => slotCell(set[side][pos], pos, side))], { bf: BF_NONE, inM: side === "header" ? [0, 0, 0, 1] : [0, 0, 1, 0] });
  };
  const sub = (inner, h) => `<hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="TOP" linkListIDRef="0" linkListNextIDRef="0" textWidth="${TW}" textHeight="${U(h)}" hasTextRef="0" hasNumRef="0">${inner}</hp:subList>`;

  // ── 표지 ──
  const coverXml = () => {
    const cust = logos.customer, ven = logos.vendor;
    const logoP = (L, hmm, align = "LEFT") => (L && useLogo(L) ? para(rawRun(pic(L.png, "png", (hmm * L.w) / L.h, hmm)), pp({ align, line: 100 })) : "");
    const date = formatDate(set.cover.isoDate, set.cover.dateFmt);
    const secBox = set.security ? tablePara(table([U(30)], [[{ text: set.security.label, cp: cp({ pt: 12, bold: true, color: P.sec, sp: 30 }), pp: PS.center, bf: bf(box("0.4", P.sec)), h: 8 }]], { bf: BF_NONE, inM: [1, 1, 0.6, 0.6], align: "CENTER" }), "CENTER")
      : set.label ? para(run(set.label, cp({ bold: true, color: P.brand })), PS.center) : spacer(8);
    const metaRows = [[LB.docNo, v.docNo], [LB.version, v.version], [LB.security, v.security]].filter(([, x]) => x);
    const meta = (wmm) => (metaRows.length ? tablePara(table([U(wmm * 0.3), U(wmm * 0.7)], metaRows.map(([k, x]) => [{ text: k, cp: S.tdB, pp: PS.cellL, bf: BFS.lbl }, { text: x, cp: S.td, pp: PS.cellL, bf: BFS.cell }]))) : "");
    const titleParas = (color, subC, align) => [
      ...(v.project ? [para(run(v.project, cp({ pt: 11, color: subC })), pp({ align, line: 130, next: 800 }))] : []),
      para(run(v.doc, cp({ pt: 28, bold: true, color })), pp({ align, line: 120 })),
      ...(set.docEn ? [para(run(set.docEn, cp({ pt: 9.5, color: subC })), pp({ align, line: 130, prev: 400 }))] : [])
    ];
    const accent = P.accent || P.brand;
    switch (set.cover.layout) {
      case "band": {
        const band = tablePara(table([TW], [[{ paras: titleParas("#FFFFFF", "#DDE5F2", "LEFT"), bf: bf({ fill: P.brand, b: ["2.0", accent] }), h: 56 }]], { bf: BF_NONE, inM: [12, 12, 10, 10] }));
        const foot = tablePara(table([Math.round(TW / 2), TW - Math.round(TW / 2)], [[
          { paras: v.customerFull ? [para(run(LB.customer, cp({ pt: 7.5, color: P.ink3 })), PS.left), para(run(v.customerFull, cp({ pt: 12, bold: true })), PS.left)] : [para("", PS.left)], bf: bf({ t: ["0.12", "#D6DAE0"] }) },
          { paras: [para(run(LB.vendor, cp({ pt: 7.5, color: P.ink3 })), PS.right), ven ? logoP(ven, 8, "RIGHT") : para(run(v.vendorFull, cp({ pt: 12, bold: true })), PS.right)], bf: bf({ t: ["0.12", "#D6DAE0"] }) }
        ]], { bf: BF_NONE, inM: [0, 0, 3, 0] }));
        return [secBox, spacer(14), logoP(cust || ven, 15), spacer(60), band, spacer(26), meta(100), spacer(70), para(run(date, cp({ pt: 14, bold: true, sp: 10 })), pp({ align: "CENTER", line: 100 })), spacer(30), foot];
      }
      case "classic":
        return [secBox, logoP(cust || ven, 13, "RIGHT"), spacer(140), ...titleParas(P.brand, P.ink2, "CENTER"), spacer(110),
          ...[v.docNo && `${LB.docNo} ${v.docNo}`, [v.version && `${LB.version} ${v.version}`, date].filter(Boolean).join(" · ")].filter(Boolean).map((t) => para(run(t, cp({ pt: 10.5, color: P.ink2 })), PS.center)),
          ...(ven && cust ? [spacer(80), para(run(LB.submit, cp({ pt: 8.5, color: P.ink3 })), PS.center), logoP(ven, 10, "CENTER")] : [])];
      case "stripe":
        return [secBox, spacer(16), logoP(ven || cust, 12), spacer(150), tablePara(table([TW], [[{ paras: titleParas(P.brand, P.ink2, "LEFT"), bf: bf({ l: ["3.0", P.brand] }) }]], { bf: BF_NONE, inM: [8, 6, 4, 4] })), spacer(40), meta(100)];
      default: {
        const mark = logoP(cust || ven, 16, "CENTER") || para(run(String(opts.letter || "?"), cp({ pt: 36, bold: true, color: P.brand })), PS.center);
        return [secBox, spacer(170), mark, spacer(10), para(run(v.doc, cp({ pt: 26, bold: true })), PS.center), para(run([v.product, v.project].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(" · "), cp({ pt: 10.5, color: P.ink2 })), PS.center), spacer(120),
          ...[v.docNo, [v.version && `${LB.version} ${v.version}`, date].filter(Boolean).join(" · ")].filter(Boolean).map((t) => para(run(t, cp({ color: P.ink2 })), PS.center))];
      }
    }
  };

  // ── 앞쪽 고정 지면 ──
  const pageNums = opts.pageNums || null;
  const frontXml = (firstBreak) => {
    const out = [];
    let first = !firstBreak;
    const fTitle = (t, extra = "") => { const x = para(extra + run(t, ST.tocTitle.cp), ST.tocTitle.pp, { style: ST.tocTitle.id, pageBreak: !first }); first = false; return x; };
    for (let i = 0; i < set.front.length; i++) {
      const { name, cfg } = set.front[i];
      if (name === "doc-info") {
        const keys = Array.isArray(cfg.rows) ? cfg.rows : ["doc", "docNo", "version", "project", "customer", "vendor", "security", "date", "status"];
        const val = { doc: v.doc, docNo: v.docNo, version: v.version, project: v.project, customer: v.customerFull, vendor: v.vendorFull, security: v.security, date: v.date, status: v.status };
        out.push(fTitle(cfg.title || LB.docInfo), tablePara(table(mmCols(G.cw * 0.25, G.cw * 0.75), keys.filter((k) => val[k]).map((k) => [{ text: (cfg.labels && cfg.labels[k]) || LB[k] || k, cp: S.tdB, pp: PS.cellL, bf: BFS.lbl }, { text: val[k], cp: S.td, pp: PS.cellL, bf: BFS.cell }])), "LEFT", 300));
      } else if (name === "approval") {
        const roles = Array.isArray(cfg.roles) ? cfg.roles : [LB.author, LB.reviewer, LB.approver];
        const keys = ["author", "reviewer", "approver"];
        const people = roles.map((_, k) => personOf(set.people[keys[k]] || (Array.isArray(set.people.list) ? set.people.list[k] : null), k < roles.length - 1 ? v.vendorFull : (v.customerFull || v.vendorFull)));
        const fields = Array.isArray(cfg.fields) ? cfg.fields : ["org", "name", "sign", "day"];
        const joined = i > 0 && set.front[i - 1].name === "doc-info";
        out.push(joined ? para(run(cfg.title || LB.approval, cp({ pt: 11.5, bold: true })), pp({ align: "LEFT", line: 140, prev: 1200, next: 400, keep: true })) : fTitle(cfg.title || LB.approval));
        const w0 = G.cw * 0.18, wr = (G.cw - w0) / roles.length;
        const c = (t, o = {}) => ({ text: t, cp: o.cp || S.td, pp: PS.cellC, bf: o.bf || BFS.cell, h: o.h });
        out.push(tablePara(table(mmCols(w0, ...roles.map(() => wr)), [
          [c(LB.role, { cp: S.th, bf: BFS.th }), ...roles.map((r) => c(r, { cp: S.th, bf: BFS.th }))],
          ...fields.map((f) => [c((cfg.labels && cfg.labels[f]) || LB[f] || f, { cp: S.tdB, bf: BFS.lbl, h: f === "sign" ? 16 : 7 }), ...people.map((p, k) => c(f === "org" ? p.org : f === "name" ? p.name : f === "day" && k === 0 ? v.date : "", { h: f === "sign" ? 16 : 7 }))])
        ], { headerRows: 1 }), "LEFT", 300));
      } else if (name === "revisions") {
        const cols = Array.isArray(cfg.columns) ? cfg.columns : ["version", "date", "change", "reason", "author", "approver"].filter((k) => k !== "reason" || set.revisions.some((r) => r.reason));
        const label = (k) => (cfg.labels && cfg.labels[k]) || LB.rv[k] || k;
        const val = (r, k) => (k === "date" ? formatDate(isoOf(r.date), set.dateFmt) : loc(r[k], lang) ?? "");
        const blank = Number.isInteger(cfg.blank) ? cfg.blank : 4;
        const unit = { version: 9, date: 15, change: 40, reason: 22, author: 12, approver: 12 };
        const tot = cols.reduce((a, k) => a + (unit[k] || 16), 0);
        const center = (k) => k === "version" || k === "date" || k === "author" || k === "approver";
        out.push(fTitle(cfg.title || LB.revisions), tablePara(table(mmCols(...cols.map((k) => (G.cw * (unit[k] || 16)) / tot)), [
          cols.map((k) => ({ text: label(k), cp: S.th, pp: PS.cellC, bf: BFS.th })),
          ...set.revisions.map((r) => cols.map((k) => ({ text: val(r, k), cp: S.td, pp: center(k) ? PS.cellC : PS.cellL, bf: BFS.cell }))),
          ...Array.from({ length: blank }, () => cols.map(() => ({ text: "", cp: S.td, bf: BFS.cell })))
        ], { headerRows: 1 }), "LEFT", 300));
      } else if (name === "toc") {
        const depth = Number.isInteger(cfg.depth) ? cfg.depth : 3;
        out.push(fTitle(cfg.title || LB.toc));
        // 차례: 제목 칸 | 쪽 칸 (테두리 없는 표 — 한글 · 다른 편집기 모두 같은 모양). 1차 파일은 쪽 칸에 00
        const entries = model.toc.filter((t) => t.level <= depth);
        const showPages = opts.tocPages !== false;
        const cw = [TW - U(14), U(14)];
        const rows = entries.map((t) => {
          const st = ST.toc[Math.min(3, t.level) - 1];
          const n = pageNums ? pageNums.get(t.target) : null;
          const lp = pp({ align: "LEFT", line: 130, left: (Math.min(3, t.level) - 1) * 1400, prev: t.level === 1 ? 300 : 0 });
          return [{ paras: [para(run(`${t.no ? t.no + " " : ""}${t.title}`, st.cp), lp, { style: st.id })], bf: bf({ b: ["0.12", "#D9DDE2", "DOT"] }), h: 6.5, valign: "BOTTOM" },
            { paras: [para(run(showPages ? (n != null ? String(n) : "00") : "", st.cp), PS.cellR)], bf: bf({ b: ["0.12", "#D9DDE2", "DOT"] }), h: 6.5, valign: "BOTTOM" }];
        });
        if (rows.length) out.push(tablePara(table(cw, rows, { bf: BF_NONE, inM: [0.5, 0.5, 0.6, 0.6] })));
      }
    }
    return out.join("");
  };

  // ── 구역 정의 · 머리말/꼬리말 ──
  const vals = placeholderValues(set);
  const fillT = (xml, where) => { const r = fillPlaceholders(xml, "hp:t", vals); report.placeholders.push(...r.used.map((k) => `${where}:${k}`)); report.unknown.push(...r.unknown); return r.xml; };
  const pg = G;
  const secPr = `<hp:secPr id="" textDirection="HORIZONTAL" spaceColumns="1134" tabStop="8000" tabStopVal="4000" tabStopUnit="HWPUNIT" outlineShapeIDRef="1" memoShapeIDRef="0" textVerticalWidthHead="0" masterPageCnt="0"><hp:grid lineGrid="0" charGrid="0" wonggojiFormat="0"/><hp:startNum pageStartsOn="BOTH" page="0" pic="0" tbl="0" equation="0"/><hp:visibility hideFirstHeader="1" hideFirstFooter="1" hideFirstMasterPage="0" border="SHOW_ALL" fill="SHOW_ALL" hideFirstPageNum="1" hideFirstEmptyLine="0" showLineNumber="0"/><hp:lineNumberShape restartType="0" countBy="0" distance="0" startNumber="0"/><hp:pagePr landscape="${pg.w > pg.h ? "NARROWLY" : "WIDELY"}" width="${U(Math.min(pg.w, pg.h))}" height="${U(Math.max(pg.w, pg.h))}" gutterType="LEFT_ONLY"><hp:margin header="${U(pg.header)}" footer="${U(pg.footer)}" gutter="0" left="${U(pg.left)}" right="${U(pg.right)}" top="${U(pg.top)}" bottom="${U(pg.bottom)}"/></hp:pagePr><hp:footNotePr><hp:autoNumFormat type="DIGIT" userChar="" prefixChar="" suffixChar=")" supscript="0"/><hp:noteLine length="-1" type="SOLID" width="0.12 mm" color="#000000"/><hp:noteSpacing betweenNotes="283" belowLine="567" aboveLine="850"/><hp:numbering type="CONTINUOUS" newNum="1"/><hp:placement place="EACH_COLUMN" beneathText="0"/></hp:footNotePr><hp:endNotePr><hp:autoNumFormat type="DIGIT" userChar="" prefixChar="" suffixChar=")" supscript="0"/><hp:noteLine length="14692344" type="SOLID" width="0.12 mm" color="#000000"/><hp:noteSpacing betweenNotes="0" belowLine="567" aboveLine="850"/><hp:numbering type="CONTINUOUS" newNum="1"/><hp:placement place="END_OF_DOCUMENT" beneathText="0"/></hp:endNotePr>${["BOTH", "EVEN", "ODD"].map((t) => `<hp:pageBorderFill type="${t}" borderFillIDRef="${BF_NONE}" textBorder="PAPER" headerInside="0" footerInside="0" fillArea="PAPER"><hp:offset left="1417" right="1417" top="1417" bottom="1417"/></hp:pageBorderFill>`).join("")}</hp:secPr>`;
  if (set.watermark && T) warnings.push(`HWPX 고객 양식의 머리말을 써서 「${set.watermark}」 표시는 넣지 않음`);
  else if (set.watermark) warnings.push(`HWPX 는 「${set.watermark}」 워터마크 대신 머리말 오른쪽에 「[${set.watermark}]」 표시`);
  const draftMark = set.watermark ? run(`[${set.watermark}]  `, cp({ pt: 8, bold: true, color: P.sec })) : "";
  const ownHeaderCtrls = () => {
    const hd = hfTable("header");
    return `<hp:ctrl><hp:colPr id="" type="NEWSPAPER" layout="LEFT" colCount="1" sameSz="1" sameGap="0"/></hp:ctrl>`
      + `<hp:ctrl><hp:header id="1" applyPageType="BOTH">${sub((draftMark ? para(draftMark, PS.right, { style: ST.header.id }) : "") + tablePara(hd), pg.header)}</hp:header></hp:ctrl>`
      + `<hp:ctrl><hp:footer id="2" applyPageType="BOTH">${sub(tablePara(hfTable("footer")), pg.footer)}</hp:footer></hp:ctrl>`;
  };
  const newNum = `<hp:ctrl><hp:newNum num="1" numType="PAGE"/></hp:ctrl>`;

  // 본문 · 앞쪽 지면
  const bodyXml = renderBlocks(model.body, G.cw);
  let sectionInner;
  if (T && T.marker) {
    // {{본문}} 문단의 쪽 나눔 · 새 번호 등 조판 부호를 첫 문단으로 옮김(빈 쪽 · 번호 누락 방지)
    const front = frontXml(false);
    let ins = front ? front + bodyXml : bodyXml.replace(/pageBreak="1"/, 'pageBreak="0"');
    ins = ins.replace(/<hp:p ([^>]*?)pageBreak="\d"([^>]*)>/, (m, a, b) => `<hp:p ${a}pageBreak="${T.markerBreak ? 1 : 0}"${b}>${T.markerCtrls ? rawRun(T.markerCtrls, CP0) : ""}`);
    sectionInner = fillT(T.before, "양식") + ins + fillT(T.after, "양식");
  } else {
    let firstRuns;
    if (T) {
      // 양식 첫 문단의 구역 설정 · 머리말/꼬리말(글자는 빈칸 채움) — 표지 쪽엔 숨김
      const ctrl = fillT(T.firstCtrls, "머리말").replace(/<hp:visibility\b[^>]*\/>/, (m) => m.replace(/hideFirstHeader="\d"/, 'hideFirstHeader="1"').replace(/hideFirstFooter="\d"/, 'hideFirstFooter="1"').replace(/hideFirstPageNum="\d"/, 'hideFirstPageNum="1"'));
      firstRuns = rawRun(ctrl, CP0);
    } else firstRuns = rawRun(secPr + ownHeaderCtrls(), CP0);
    const cover = coverXml().filter(Boolean);
    // 구역 설정은 첫 문단의 첫 run 에 — 표지 첫 블록 앞에 빈 문단 하나
    const head = para(firstRuns, pp({ line: 100 }));
    const front = frontXml(false);
    // 표지 다음 쪽부터 쪽 번호 1: 앞쪽 지면 첫 문단 앞에 새 번호 문단(쪽 나눔)
    const startNum = para(rawRun(newNum, CP0), pp({ line: 100 }), { pageBreak: true });
    // 앞쪽 지면이 없으면 본문 첫 제목의 쪽 나눔은 새 번호 문단이 이미 함
    sectionInner = head + cover.join("") + startNum + (front ? front + bodyXml : bodyXml.replace(/pageBreak="1"/, 'pageBreak="0"'));
  }
  const sectionXml = T ? `${T.secOpen}${sectionInner}</hs:sec>` : `${XH}<hs:sec ${NS}>${sectionInner}</hs:sec>`;

  // ── header.xml ──
  const fontfaceXml = (L, list, startIdx) => list.map((f, i) => `<hh:font id="${startIdx + i}" face="${hx(f)}" type="TTF" isEmbedded="0"><hh:typeInfo familyType="FCAT_GOTHIC" weight="6" proportion="4" contrast="0" strokeVariation="1" armStyle="1" letterform="1" midline="1" xHeight="1"/></hh:font>`).join("");
  const stylesXml = NEW_STYLES.map((s) => `<hh:style id="${s.id}" type="${s.type}" name="${hx(s.name)}" engName="${hx(s.engName)}" paraPrIDRef="${s.paraPr}" charPrIDRef="${s.charPr}" nextStyleIDRef="${s.name.startsWith("개요") ? ST.body.id : s.id}" langID="1042" lockForm="0"/>`).join("");
  let headXml;
  if (T) {
    let h = T.head;
    // 글꼴 덧붙임
    h = h.replace(/<hh:fontface lang="([A-Z]+)" fontCnt="(\d+)">([\s\S]*?)<\/hh:fontface>/g, (m, L, n, inner) => {
      const add = fontAdd[L] || [];
      return add.length ? `<hh:fontface lang="${L}" fontCnt="${+n + add.length}">${inner}${fontfaceXml(L, add, +n)}</hh:fontface>` : m;
    });
    const append = (tag, itemTag, reg) => {
      if (!reg.count()) return;
      const re = new RegExp(`<hh:${tag} itemCnt="(\\d+)">([\\s\\S]*?)</hh:${tag}>`);
      if (re.test(h)) h = h.replace(re, (m, n, inner) => `<hh:${tag} itemCnt="${reg.base + reg.count()}">${inner}${reg.xml()}</hh:${tag}>`);
      else h = h.replace(/<\/hh:refList>/, `<hh:${tag} itemCnt="${reg.count()}">${reg.xml()}</hh:${tag}></hh:refList>`);
      void itemTag;
    };
    append("borderFills", "borderFill", BF); append("charProperties", "charPr", CP); append("tabProperties", "tabPr", TB); append("paraProperties", "paraPr", PP);
    if (NEW_STYLES.length) h = h.replace(/<hh:styles itemCnt="(\d+)">([\s\S]*?)<\/hh:styles>/, (m, n, inner) => `<hh:styles itemCnt="${styleBase + NEW_STYLES.length}">${inner}${stylesXml}</hh:styles>`);
    headXml = h;
  } else {
    const fontfaces = LANGS.map((l) => l.toUpperCase()).map((L) => `<hh:fontface lang="${L}" fontCnt="${faces.length}">${fontfaceXml(L, faces, 0)}</hh:fontface>`).join("");
    const numbering = `<hh:numberings itemCnt="1"><hh:numbering id="1" start="0">${[["DIGIT", "^1."], ["HANGUL_SYLLABLE", "^2."], ["DIGIT", "^3)"], ["HANGUL_SYLLABLE", "^4)"], ["DIGIT", "(^5)"], ["HANGUL_SYLLABLE", "(^6)"], ["CIRCLED_DIGIT", "^7"]].map(([f, t], i) => `<hh:paraHead start="1" level="${i + 1}" align="LEFT" useInstWidth="1" autoIndent="1" widthAdjust="0" textOffsetType="PERCENT" textOffset="50" numFormat="${f}" charPrIDRef="4294967295" checkable="0">${t}</hh:paraHead>`).join("")}</hh:numbering></hh:numberings>`;
    headXml = `${XH}<hh:head ${NS} version="1.5" secCnt="1"><hh:beginNum page="1" footnote="1" endnote="1" pic="1" tbl="1" equation="1"/><hh:refList><hh:fontfaces itemCnt="7">${fontfaces}</hh:fontfaces><hh:borderFills itemCnt="${BF.count()}">${BF.xml()}</hh:borderFills><hh:charProperties itemCnt="${CP.count()}">${CP.xml()}</hh:charProperties><hh:tabProperties itemCnt="${TB.count()}">${TB.xml()}</hh:tabProperties>${numbering}<hh:paraProperties itemCnt="${PP.count()}">${PP.xml()}</hh:paraProperties><hh:styles itemCnt="${NEW_STYLES.length}">${stylesXml}</hh:styles></hh:refList><hh:compatibleDocument targetProgram="HWP201X"><hh:layoutCompatibility/></hh:compatibleDocument><hh:docOption><hh:linkinfo path="" pageInherit="0" footnoteInherit="0"/></hh:docOption><hh:trackchageConfig flags="56"/></hh:head>`;
  }

  // ── 꾸러미 ──
  const title = [v.docNo, v.doc].filter(Boolean).join(" ");
  const media = (b) => (b.ext === "jpg" ? "image/jpg" : `image/${b.ext}`);
  let files;
  if (T) {
    const tf = new Map(T.files);
    tf.set("Contents/header.xml", Buffer.from(headXml));
    tf.set(T.sectionPath, Buffer.from(sectionXml));
    for (const b of BIN) tf.set(`BinData/${b.id}.${b.ext}`, b.buf);
    let hpf = tf.get("Contents/content.hpf").toString("utf8");
    hpf = hpf.replace(/<\/opf:manifest>/, BIN.map((b) => `<opf:item id="${b.id}" href="BinData/${b.id}.${b.ext}" media-type="${media(b)}" isEmbeded="1"/>`).join("") + "</opf:manifest>");
    hpf = hpf.replace(/<opf:title>[\s\S]*?<\/opf:title>|<opf:title\/>/, `<opf:title>${hx(title)}</opf:title>`);
    // 양식을 저장한 사람 · 만든 사람 이름이 납품 문서에 남지 않게(작성 = 수행사)
    hpf = hpf.replace(/(<opf:meta name="(?:creator|lastsaveby)" content="text")(?:\/>|>[\s\S]*?<\/opf:meta>)/g, (m, open) => `${open}>${/creator/.test(open) ? hx(v.vendorFull || "") : ""}</opf:meta>`);
    tf.set("Contents/content.hpf", Buffer.from(hpf));
    tf.set("Preview/PrvText.txt", Buffer.from(`${v.doc}\r\n${v.project || ""}`));
    tf.delete("Preview/PrvImage.png");
    const hpfOut = tf.get("Contents/content.hpf").toString("utf8").replace(/<opf:item[^>]*href="Preview\/PrvImage\.png"[^>]*\/>/, "");
    tf.set("Contents/content.hpf", Buffer.from(hpfOut));
    const names = ["mimetype", ...[...tf.keys()].filter((k) => k !== "mimetype")];
    files = names.map((n) => ({ name: n, data: tf.get(n), store: n === "mimetype" || /\.(png|jpe?g|gif|bmp)$/i.test(n) }));
    if (report.unknown.length) warnings.push(`양식 빈칸 중 모르는 이름: ${[...new Set(report.unknown)].map((k) => `{{${k}}}`).join(", ")}`);
  } else {
    const hpf = `${XH}<opf:package ${NS} version="" unique-identifier="" id=""><opf:metadata><opf:title>${hx(title)}</opf:title><opf:language>${lang}</opf:language><opf:meta name="creator" content="text">${hx(v.vendorFull || "app-docs")}</opf:meta><opf:meta name="subject" content="text">${hx(v.project || "")}</opf:meta></opf:metadata><opf:manifest><opf:item id="header" href="Contents/header.xml" media-type="application/xml"/>${BIN.map((b) => `<opf:item id="${b.id}" href="BinData/${b.id}.${b.ext}" media-type="${media(b)}" isEmbeded="1"/>`).join("")}<opf:item id="section0" href="Contents/section0.xml" media-type="application/xml"/><opf:item id="settings" href="settings.xml" media-type="application/xml"/></opf:manifest><opf:spine><opf:itemref idref="header" linear="yes"/><opf:itemref idref="section0" linear="yes"/></opf:spine></opf:package>`;
    files = [
      { name: "mimetype", data: "application/hwp+zip", store: true },
      { name: "version.xml", data: `${XH}<hv:HCFVersion xmlns:hv="http://www.hancom.co.kr/hwpml/2011/version" tagetApplication="WORDPROCESSOR" major="5" minor="1" micro="1" buildNumber="0" os="1" xmlVersion="1.5" application="app-docs" appVersion="1"/>` },
      { name: "Contents/header.xml", data: headXml },
      ...BIN.map((b) => ({ name: `BinData/${b.id}.${b.ext}`, data: b.buf, store: true })),
      { name: "Contents/section0.xml", data: sectionXml },
      { name: "Preview/PrvText.txt", data: `${v.doc}\r\n${v.project || ""}` },
      { name: "settings.xml", data: `${XH}<ha:HWPApplicationSetting xmlns:ha="http://www.hancom.co.kr/hwpml/2011/app" xmlns:config="urn:oasis:names:tc:opendocument:xmlns:config:1.0"><ha:CaretPosition listIDRef="0" paraIDRef="0" pos="0"/></ha:HWPApplicationSetting>` },
      { name: "META-INF/container.rdf", data: `${XH}<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about=""><ns0:hasPart xmlns:ns0="http://www.hancom.co.kr/hwpml/2016/meta/pkg#" rdf:resource="Contents/header.xml"/></rdf:Description><rdf:Description rdf:about="Contents/header.xml"><rdf:type rdf:resource="http://www.hancom.co.kr/hwpml/2016/meta/pkg#HeaderFile"/></rdf:Description><rdf:Description rdf:about=""><ns0:hasPart xmlns:ns0="http://www.hancom.co.kr/hwpml/2016/meta/pkg#" rdf:resource="Contents/section0.xml"/></rdf:Description><rdf:Description rdf:about="Contents/section0.xml"><rdf:type rdf:resource="http://www.hancom.co.kr/hwpml/2016/meta/pkg#SectionFile"/></rdf:Description><rdf:Description rdf:about=""><rdf:type rdf:resource="http://www.hancom.co.kr/hwpml/2016/meta/pkg#Document"/></rdf:Description></rdf:RDF>` },
      { name: "Contents/content.hpf", data: hpf },
      { name: "META-INF/container.xml", data: `${XH}<ocf:container xmlns:ocf="urn:oasis:names:tc:opendocument:xmlns:container" xmlns:hpf="http://www.hancom.co.kr/schema/2011/hpf"><ocf:rootfiles><ocf:rootfile full-path="Contents/content.hpf" media-type="application/hwpml-package+xml"/><ocf:rootfile full-path="Preview/PrvText.txt" media-type="text/plain"/><ocf:rootfile full-path="META-INF/container.rdf" media-type="application/rdf+xml"/></ocf:rootfiles></ocf:container>` },
      { name: "META-INF/manifest.xml", data: `${XH}<odf:manifest xmlns:odf="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0"/>` }
    ];
  }
  if (report.missingFigures.length) warnings.push(`그림 ${report.missingFigures.length}개를 만들지 못해 자리 표시로 넣음: ${report.missingFigures.join(", ")}`);
  // 쪽 번호 1 이 붙는 첫 문단의 글자: 우리 표지 다음(새 번호) · 양식 {{본문}} 자리(양식이 그 앞에서 번호를 새로 시작할 때)
  const restart = !T || !T.marker || /<hp:newNum\b[^>]*numType="PAGE"/.test(T.before + (T.markerCtrls || ""));
  const ff = set.front[0];
  const startText = !restart ? null : ff ? (ff.cfg.title || { "doc-info": LB.docInfo, approval: LB.approval, revisions: LB.revisions, toc: LB.toc }[ff.name]) : model.toc[0] ? `${model.toc[0].no || ""}${model.toc[0].title}` : null;
  report.logos = [...usedLogos];
  return { buf: zip(files), warnings, report, cover: restart ? 1 : 0, startText };
}

// ── 양식 읽기(.hwpx) ──
// → { files, head, sectionPath, secOpen, firstCtrls, before, after, marker, sectionCount }
export function readHwpxTemplate(buf) {
  const files = unzip(buf);
  const mt = files.get("mimetype");
  if (!mt || !/hwp\+zip/.test(mt.toString("utf8"))) throw new Error("HWPX 양식이 아님(mimetype) — .hwp 는 한글에서 「다른 이름으로 저장 › HWPX」로 바꿔 씀");
  const head = (files.get("Contents/header.xml") || Buffer.from("")).toString("utf8");
  const sections = [...files.keys()].filter((k) => /^Contents\/section\d+\.xml$/.test(k)).sort();
  const sectionPath = sections[0] || "Contents/section0.xml";
  const sec = files.get(sectionPath).toString("utf8");
  const open = sec.match(/^[\s\S]*?<hs:sec\b[^>]*>/);
  const secOpen = open ? open[0] : `${XH}<hs:sec ${NS}>`;
  const inner = sec.slice(secOpen.length).replace(/<\/hs:sec>\s*$/, "");
  // 첫 문단의 구역 설정(secPr) · 단 · 머리말/꼬리말 ctrl
  const firstP = inner.match(/^<hp:p\b[\s\S]*?<\/hp:p>/);
  let firstCtrls = "";
  if (firstP) {
    const sp = firstP[0].match(/<hp:secPr\b[\s\S]*?<\/hp:secPr>/);
    const ctrls = [...firstP[0].matchAll(/<hp:ctrl>(?:(?!<hp:ctrl>)[\s\S])*?<\/hp:ctrl>/g)].map((m) => m[0]).filter((c) => /<hp:(colPr|header|footer|pageNum)\b/.test(c));
    firstCtrls = (sp ? sp[0] : "") + ctrls.join("");
  }
  // {{본문}} 문단 — 맨 바깥 문단 단위로 찾음(표 안 문단이 아니라)
  let marker = false, markerBreak = false, markerCtrls = "", before = inner, after = "";
  const top = topParagraphs(inner);
  for (const p of top) {
    const text = [...p.xml.matchAll(/<hp:t(?:\s[^>]*)?>([\s\S]*?)<\/hp:t>/g)].map((m) => m[1].replace(/<[^>]+>/g, "")).join("");
    if (/\{\{\s*(본문|body)\s*\}\}/.test(text)) {
      marker = true; before = inner.slice(0, p.start); after = inner.slice(p.end);
      markerBreak = /^<hp:p\b[^>]*\bpageBreak="1"/.test(p.xml);
      markerCtrls = [...p.xml.matchAll(/<hp:ctrl>(?:(?!<hp:ctrl>)[\s\S])*?<\/hp:ctrl>/g)].map((m) => m[0]).filter((c) => /<hp:(newNum|secPr|colPr|header|footer|pageNum|pageHiding)\b/.test(c)).join("");
      break;
    }
  }
  return { files, head, sectionPath, secOpen, firstCtrls, before, after, marker, markerBreak, markerCtrls, sectionCount: sections.length };
}

// 맨 바깥 <hp:p> 들의 위치(표 · 글상자 안 문단은 안쪽이라 건너뜀)
export function topParagraphs(xml) {
  const out = [];
  const re = /<hp:p\b[^>]*?(\/?)>|<\/hp:p>/g;
  let depth = 0, start = -1, m;
  while ((m = re.exec(xml))) {
    if (m[0].startsWith("</")) { depth--; if (depth === 0 && start >= 0) { out.push({ start, end: re.lastIndex, xml: xml.slice(start, re.lastIndex) }); start = -1; } }
    else if (m[1] === "/") { if (depth === 0) out.push({ start: m.index, end: re.lastIndex, xml: m[0] }); }
    else { if (depth === 0) start = m.index; depth++; }
  }
  return out;
}
