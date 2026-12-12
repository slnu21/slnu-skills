// DOCX 작성기 — 의존성 없음(직접 쓰는 WordprocessingML + zip.mjs). 중간 문서 모델(docmodel.mjs) → .docx.
//   기본: 프로필 토큰(색 · 글꼴 · 쪽 설정 · 머리말/꼬리말 칸)으로 스타일 · 표지 · 앞쪽 지면 · 본문을 만듦.
//   고객 양식(.dotx/.docx)이 있으면: 양식의 스타일 · 테마 · 머리말/꼬리말 · 쪽 설정을 그대로 두고 본문만 채움.
//     - 양식 본문에 {{본문}} (또는 {{body}}) 문단이 있으면 그 자리에 앞쪽 지면 + 본문을 넣고, 앞뒤(고객 표지 등)는 빈칸만 채워 유지
//     - 없으면 양식 본문은 버리고 표지를 만들어 씀(스타일 · 머리말은 양식 것)
//     - 같은 이름의 스타일(제목 1 · 캡션 · 목차 1 …)은 양식 것을 쓰고, 없는 스타일만 덧붙임
// 목차는 Word 필드(TOC). 쪽 번호는 Word 가 채움 — 열 때 필드 갱신(updateFields) 또는 export 의 Word 후처리.
import crypto from "node:crypto";
import { zip, unzip } from "./zip.mjs";
import { runsText, circled, paletteOf, tint, pageGeometry, slotParts, colWidths, ID_LIKE, fillPlaceholders, placeholderValues } from "./docmodel.mjs";
import { formatDate, isoOf, personOf } from "./print.mjs";
import { loc } from "./config.mjs";

const NS_W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const NS_R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const REL = {
  doc: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument",
  styles: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles",
  settings: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings",
  header: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/header",
  footer: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer",
  image: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/image",
  link: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink",
  core: "http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties",
  app: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties"
};
const CT = {
  doc: "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml",
  tpl: "application/vnd.openxmlformats-officedocument.wordprocessingml.template.main+xml",
  styles: "application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml",
  settings: "application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml",
  header: "application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml",
  footer: "application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml",
  core: "application/vnd.openxmlformats-package.core-properties+xml",
  app: "application/vnd.openxmlformats-officedocument.extended-properties+xml"
};
const ROOT_NS = `xmlns:w="${NS_W}" xmlns:r="${NS_R}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w10="urn:schemas-microsoft-com:office:word"`;
const XH = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

export const xe = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
export const twip = (mm) => Math.round((mm * 1440) / 25.4);
export const emu = (mm) => Math.round(mm * 36000);
const hx = (c) => String(c || "000000").replace(/^#/, "").toUpperCase();
const PX_MM = 25.4 / 96;

// ── 스타일 정의(이름 = Word 내장 이름 → 양식에 같은 이름이 있으면 그것) ──
function styleDefs(P, font, mono, cw) {
  const tocTab = `<w:tabs><w:tab w:val="right" w:leader="dot" w:pos="${twip(cw) - 10}"/></w:tabs>`;
  const H = (n, sz, extra = {}) => ({ id: `Heading${n}`, name: `heading ${n}`, type: "paragraph", basedOn: "Normal", next: "Normal", builtin: true,
    pPr: `<w:keepNext/><w:keepLines/>${extra.bdr || ""}<w:spacing w:before="${extra.before ?? 320}" w:after="${extra.after ?? 120}" w:line="276" w:lineRule="auto"/><w:outlineLvl w:val="${n - 1}"/>`,
    rPr: `<w:b/><w:bCs/><w:color w:val="${hx(extra.color || P.ink)}"/><w:sz w:val="${sz * 2}"/><w:szCs w:val="${sz * 2}"/>` });
  return [
    { id: "Normal", name: "Normal", type: "paragraph", default: true, builtin: true, pPr: `<w:spacing w:after="120" w:line="300" w:lineRule="auto"/><w:jc w:val="both"/>`, rPr: `<w:color w:val="${hx(P.ink)}"/>` },
    H(1, 16, { color: P.brand, before: 0, after: 240, bdr: `<w:pBdr><w:bottom w:val="single" w:sz="8" w:space="4" w:color="${hx(P.brand)}"/></w:pBdr>` }),
    H(2, 13, { before: 360 }), H(3, 11.5), H(4, 10.5, { before: 240 }), H(5, 10, { before: 200, color: P.ink2 }), H(6, 10, { before: 200, color: P.ink2 }),
    { id: "Caption", name: "caption", type: "paragraph", basedOn: "Normal", next: "Normal", builtin: true, pPr: `<w:spacing w:before="60" w:after="240"/><w:jc w:val="center"/>`, rPr: `<w:color w:val="${hx(P.ink2)}"/><w:sz w:val="18"/>` },
    ...[1, 2, 3].map((n) => ({ id: `TOC${n}`, name: `toc ${n}`, type: "paragraph", basedOn: "Normal", next: "Normal", builtin: true, pPr: `${tocTab}<w:spacing w:before="${n === 1 ? 120 : 0}" w:after="${n === 1 ? 40 : 20}" w:line="276" w:lineRule="auto"/><w:ind w:left="${(n - 1) * 400}"/><w:jc w:val="left"/>`, rPr: n === 1 ? "<w:b/><w:bCs/>" : "" })),
    { id: "TOCHeading", name: "TOC Heading", type: "paragraph", basedOn: "Normal", next: "Normal", builtin: true, pPr: `<w:pBdr><w:bottom w:val="single" w:sz="8" w:space="4" w:color="${hx(P.brand)}"/></w:pBdr><w:spacing w:after="240"/>`, rPr: `<w:b/><w:bCs/><w:color w:val="${hx(P.brand)}"/><w:sz w:val="32"/>` },
    { id: "Header", name: "header", type: "paragraph", basedOn: "Normal", builtin: true, pPr: `<w:spacing w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="left"/>`, rPr: `<w:color w:val="${hx(P.ink2)}"/><w:sz w:val="16"/>` },
    { id: "Footer", name: "footer", type: "paragraph", basedOn: "Normal", builtin: true, pPr: `<w:spacing w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="left"/>`, rPr: `<w:color w:val="${hx(P.ink2)}"/><w:sz w:val="16"/>` },
    { id: "Hyperlink", name: "Hyperlink", type: "character", builtin: true, rPr: `<w:color w:val="${hx(P.brand)}"/><w:u w:val="single"/>` },
    { id: "AdLead", name: "AppDocs Lead", type: "paragraph", basedOn: "Normal", next: "Normal", pPr: `<w:spacing w:after="200"/>`, rPr: `<w:color w:val="${hx(P.ink2)}"/><w:sz w:val="21"/>` },
    { id: "AdSmall", name: "AppDocs Small", type: "paragraph", basedOn: "Normal", next: "Normal", pPr: `<w:spacing w:after="120"/>`, rPr: `<w:color w:val="${hx(P.ink2)}"/><w:sz w:val="17"/>` },
    { id: "AdCode", name: "AppDocs Code", type: "paragraph", basedOn: "Normal", pPr: `<w:shd w:val="clear" w:color="auto" w:fill="${hx(P.codeBg)}"/><w:spacing w:after="0" w:line="240" w:lineRule="auto"/><w:ind w:left="120" w:right="120"/><w:jc w:val="left"/>`, rPr: `<w:rFonts w:ascii="${xe(mono)}" w:hAnsi="${xe(mono)}" w:eastAsia="${xe(font)}" w:cs="${xe(mono)}"/><w:sz w:val="17"/>` },
    { id: "AdTable", name: "AppDocs Table Text", type: "paragraph", basedOn: "Normal", pPr: `<w:spacing w:after="0" w:line="264" w:lineRule="auto"/><w:jc w:val="left"/>`, rPr: `<w:sz w:val="18"/>` },
    { id: "AdList", name: "AppDocs List", type: "paragraph", basedOn: "Normal", pPr: `<w:spacing w:after="80"/><w:jc w:val="left"/>`, rPr: "" },
    { id: "AdFront", name: "AppDocs Front Title", type: "paragraph", basedOn: "Normal", next: "Normal", pPr: `<w:keepNext/><w:pBdr><w:bottom w:val="single" w:sz="8" w:space="4" w:color="${hx(P.brand)}"/></w:pBdr><w:spacing w:after="240"/>`, rPr: `<w:b/><w:bCs/><w:color w:val="${hx(P.brand)}"/><w:sz w:val="30"/>` },
    { id: "AdFrontSub", name: "AppDocs Front Subtitle", type: "paragraph", basedOn: "Normal", next: "Normal", pPr: `<w:keepNext/><w:spacing w:before="360" w:after="120"/>`, rPr: `<w:b/><w:bCs/><w:sz w:val="23"/>` }
  ];
}

function styleXml(d, id) {
  return `<w:style w:type="${d.type}"${d.default ? ' w:default="1"' : ""} w:styleId="${id}"${d.builtin ? "" : ' w:customStyle="1"'}><w:name w:val="${xe(d.name)}"/>${d.basedOn ? `<w:basedOn w:val="${d.basedOn}"/>` : ""}${d.next ? `<w:next w:val="${d.next}"/>` : ""}<w:qFormat/>${d.pPr ? `<w:pPr>${d.pPr}</w:pPr>` : ""}${d.rPr ? `<w:rPr>${d.rPr}</w:rPr>` : ""}</w:style>`;
}

function stylesDoc(defs, font, lang) {
  const ea = lang === "ko" ? "ko-KR" : "en-US";
  return `${XH}<w:styles xmlns:w="${NS_W}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${xe(font)}" w:eastAsia="${xe(font)}" w:hAnsi="${xe(font)}" w:cs="${xe(font)}"/><w:kern w:val="2"/><w:sz w:val="20"/><w:szCs w:val="20"/><w:lang w:val="${ea}" w:eastAsia="${ea}" w:bidi="ar-SA"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="300" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>${defs.map((d) => styleXml(d, d.id)).join("")}</w:styles>`;
}

// 양식 styles.xml 에 우리 스타일 합치기 → { xml, ids: 이름 → 쓸 styleId, numbered: 번호 매기기가 걸린 제목 스타일 이름 }
export function mergeStyles(tplXml, defs) {
  const have = new Map(), numbered = new Set();
  for (const m of tplXml.matchAll(/<w:style\b([^>]*)>([\s\S]*?)<\/w:style>/g)) {
    const id = (m[1].match(/w:styleId="([^"]*)"/) || [])[1];
    const name = (m[2].match(/<w:name w:val="([^"]*)"/) || [])[1];
    if (id && name) { have.set(name.toLowerCase(), id); if (/<w:numPr>/.test(m[2])) numbered.add(name.toLowerCase()); }
  }
  const usedIds = new Set([...tplXml.matchAll(/w:styleId="([^"]*)"/g)].map((m) => m[1]));
  const ids = {}, added = [];
  for (const d of defs) {
    const hit = have.get(d.name.toLowerCase());
    if (hit) { ids[d.id] = hit; continue; }
    let id = d.id;
    if (usedIds.has(id)) { let k = 2; while (usedIds.has(`${d.id}Ad${k}`)) k++; id = `${d.id}Ad${k}`; }
    usedIds.add(id); ids[d.id] = id; added.push({ ...d, id });
  }
  // 덧붙인 스타일이 참조하는 basedOn · next 도 양식 쪽 id 로
  const fix = (v) => (v && ids[v] ? ids[v] : v);
  const xml = tplXml.replace(/<\/w:styles>\s*$/, added.map((d) => styleXml({ ...d, basedOn: fix(d.basedOn), next: fix(d.next) }, d.id)).join("") + "</w:styles>");
  return { xml, ids, added: added.map((d) => d.name), numbered: [...numbered] };
}

// ── 작성 상태: 관계(rels) · 그림 · 책갈피 · 그림 번호 ──
class Part {
  constructor(name, shared) { this.name = name; this.rels = []; this.shared = shared; this.seq = 0; }
  rel(type, target, external = false) {
    const hit = this.rels.find((r) => r.type === type && r.target === target);
    if (hit) return hit.id;
    const id = `rAd${++this.seq}`;
    this.rels.push({ id, type, target, external });
    return id;
  }
  image(buf, ext) { return this.rel(REL.image, this.shared.media(buf, ext)); }
}
class Shared {
  constructor() { this.files = new Map(); this.byHash = new Map(); this.docPr = 0; this.hf = 0; }
  media(buf, ext) {
    const h = crypto.createHash("sha1").update(buf).digest("hex").slice(0, 12);
    if (!this.byHash.has(h)) { const name = `media/ad-${h}.${ext}`; this.byHash.set(h, name); this.files.set(`word/${name}`, buf); }
    return this.byHash.get(h);
  }
}

// ── 빌딩 블록 ──
const rPrOf = (o = {}) => {
  let s = "";
  if (o.style) s += `<w:rStyle w:val="${o.style}"/>`;
  if (o.font) s += `<w:rFonts w:ascii="${xe(o.font)}" w:hAnsi="${xe(o.font)}" w:cs="${xe(o.font)}"${o.eastAsia ? ` w:eastAsia="${xe(o.eastAsia)}"` : ""}/>`;
  if (o.b) s += "<w:b/><w:bCs/>";
  if (o.i) s += "<w:i/><w:iCs/>";
  if (o.strike) s += "<w:strike/>";
  if (o.color) s += `<w:color w:val="${hx(o.color)}"/>`;
  if (o.spacing) s += `<w:spacing w:val="${o.spacing}"/>`;
  if (o.sz) s += `<w:sz w:val="${Math.round(o.sz * 2)}"/><w:szCs w:val="${Math.round(o.sz * 2)}"/>`;
  if (o.u) s += `<w:u w:val="single"/>`;
  if (o.shd) s += `<w:shd w:val="clear" w:color="auto" w:fill="${hx(o.shd)}"/>`;
  return s ? `<w:rPr>${s}</w:rPr>` : "";
};
function textRun(text, o = {}) {
  const pieces = String(text ?? "").split(/(\n|\t)/);
  const inner = pieces.map((p) => (p === "\n" ? "<w:br/>" : p === "\t" ? "<w:tab/>" : p ? `<w:t xml:space="preserve">${xe(p)}</w:t>` : "")).join("");
  return inner ? `<w:r>${rPrOf(o)}${inner}</w:r>` : "";
}
function pPrOf(o = {}) {
  let s = "";
  if (o.style) s += `<w:pStyle w:val="${o.style}"/>`;
  if (o.keepNext) s += "<w:keepNext/>";
  if (o.keepLines) s += "<w:keepLines/>";
  if (o.pageBreak) s += "<w:pageBreakBefore/>";
  if (o.bdr) s += `<w:pBdr>${o.bdr}</w:pBdr>`;
  if (o.shd) s += `<w:shd w:val="clear" w:color="auto" w:fill="${hx(o.shd)}"/>`;
  if (o.tabs) s += `<w:tabs>${o.tabs}</w:tabs>`;
  if (o.spacing) s += `<w:spacing${Object.entries(o.spacing).map(([k, v]) => ` w:${k}="${v}"`).join("")}/>`;
  if (o.ind) s += `<w:ind${Object.entries(o.ind).map(([k, v]) => ` w:${k}="${v}"`).join("")}/>`;
  if (o.align) s += `<w:jc w:val="${o.align === "justify" ? "both" : o.align}"/>`;
  if (o.rPr) s += `<w:rPr>${o.rPr}</w:rPr>`;
  if (o.sectPr) s += o.sectPr;
  return s ? `<w:pPr>${s}</w:pPr>` : "";
}
const para = (inner, o = {}) => `<w:p>${pPrOf(o)}${inner || ""}</w:p>`;
const spacer = (pt) => para("", { spacing: { before: 0, after: 0, line: Math.max(20, Math.round(pt * 20)), lineRule: "exact" }, rPr: `<w:sz w:val="2"/>` });
const fieldRuns = (instr, o = {}, cached = "1") => `<w:r>${rPrOf(o)}<w:fldChar w:fldCharType="begin"/></w:r><w:r>${rPrOf(o)}<w:instrText xml:space="preserve"> ${instr} </w:instrText></w:r><w:r>${rPrOf(o)}<w:fldChar w:fldCharType="separate"/></w:r>${textRun(cached, o)}<w:r>${rPrOf(o)}<w:fldChar w:fldCharType="end"/></w:r>`;

function drawing(S, rid, wmm, hmm, alt = "") {
  const id = ++S.docPr, cx = emu(wmm), cy = emu(hmm);
  return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="${id}" name="그림 ${id}" descr="${xe(alt)}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="img${id}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
}

const bd = (side, sz, color, space = 0) => `<w:${side} w:val="${sz ? "single" : "nil"}"${sz ? ` w:sz="${sz}" w:space="${space}" w:color="${hx(color)}"` : ""}/>`;
const box = (sz, color) => ["top", "left", "bottom", "right"].map((s) => bd(s, sz, color)).join("");
// rows: [{ cells: [{ xml, fill, borders, w(twip), span, vAlign, mar }], header, h(twip), exact }]
function table(widths, rows, o = {}) {
  const total = widths.reduce((a, b) => a + b, 0);
  const tblBorders = o.borders ?? `${box(4, o.line || "B4BBC4")}${bd("insideH", 4, o.line || "B4BBC4")}${bd("insideV", 4, o.line || "B4BBC4")}`;
  const mar = o.mar || [40, 85, 40, 85];
  const pr = `<w:tblPr><w:tblW w:w="${total}" w:type="dxa"/>${o.align ? `<w:jc w:val="${o.align}"/>` : ""}<w:tblBorders>${tblBorders}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="${mar[0]}" w:type="dxa"/><w:left w:w="${mar[1]}" w:type="dxa"/><w:bottom w:w="${mar[2]}" w:type="dxa"/><w:right w:w="${mar[3]}" w:type="dxa"/></w:tblCellMar><w:tblLook w:val="0000" w:firstRow="0" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="1" w:noVBand="1"/></w:tblPr>`;
  const grid = `<w:tblGrid>${widths.map((w) => `<w:gridCol w:w="${Math.round(w)}"/>`).join("")}</w:tblGrid>`;
  const trs = rows.map((r) => {
    let ci = 0;
    const tcs = r.cells.map((c) => {
      const span = c.span || 1;
      const w = widths.slice(ci, ci + span).reduce((a, b) => a + b, 0);
      ci += span;
      const tcPr = `<w:tcPr><w:tcW w:w="${Math.round(w)}" w:type="dxa"/>${span > 1 ? `<w:gridSpan w:val="${span}"/>` : ""}${c.vMerge ? `<w:vMerge${c.vMerge === "restart" ? ' w:val="restart"' : ""}/>` : ""}${c.borders ? `<w:tcBorders>${c.borders}</w:tcBorders>` : ""}${c.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${hx(c.fill)}"/>` : ""}${c.mar ? `<w:tcMar><w:top w:w="${c.mar[0]}" w:type="dxa"/><w:left w:w="${c.mar[1]}" w:type="dxa"/><w:bottom w:w="${c.mar[2]}" w:type="dxa"/><w:right w:w="${c.mar[3]}" w:type="dxa"/></w:tcMar>` : ""}<w:vAlign w:val="${c.vAlign || "top"}"/></w:tcPr>`;
      const inner = /<\/w:p>\s*$/.test(c.xml || "") ? c.xml : (c.xml || "") + para("", { style: o.cellStyle });
      return `<w:tc>${tcPr}${inner}</w:tc>`;
    });
    const trPr = `${r.cantSplit !== false ? "<w:cantSplit/>" : ""}${r.h ? `<w:trHeight w:val="${r.h}"${r.exact ? ' w:hRule="exact"' : ""}/>` : ""}${r.header ? "<w:tblHeader/>" : ""}`;
    return `<w:tr>${trPr ? `<w:trPr>${trPr}</w:trPr>` : ""}${tcs.join("")}</w:tr>`;
  });
  return `<w:tbl>${pr}${grid}${trs.join("")}</w:tbl>`;
}

// ── 워터마크(초안): VML 글상자 — Word 의 「워터마크」와 같은 방식 ──
function watermarkXml(text, font) {
  return `<w:p><w:pPr><w:pStyle w:val="Header"/></w:pPr><w:r><w:rPr><w:noProof/></w:rPr><w:pict><v:shapetype id="_x0000_t136" coordsize="21600,21600" o:spt="136" adj="10800" path="m@7,l@8,m@5,21600l@6,21600e"><v:formulas><v:f eqn="sum #0 0 10800"/><v:f eqn="prod #0 2 1"/><v:f eqn="sum 21600 0 @1"/><v:f eqn="sum 0 0 @2"/><v:f eqn="sum 21600 0 @3"/><v:f eqn="if @0 @3 0"/><v:f eqn="if @0 21600 @1"/><v:f eqn="if @0 0 @2"/><v:f eqn="if @0 @4 21600"/><v:f eqn="mid @5 @6"/><v:f eqn="mid @8 @5"/><v:f eqn="mid @7 @8"/><v:f eqn="mid @6 @7"/><v:f eqn="sum @6 0 @5"/></v:formulas><v:path textpathok="t" o:connecttype="custom" o:connectlocs="@9,0;@10,10800;@11,21600;@12,10800" o:connectangles="270,180,90,0"/><v:textpath on="t" fitshape="t"/><v:handles><v:h position="#0,bottomRight" xrange="6629,14971"/></v:handles><o:lock v:ext="edit" text="t" shapetype="t"/></v:shapetype><v:shape id="PowerPlusWaterMarkObject1" o:spid="_x0000_s1025" type="#_x0000_t136" style="position:absolute;margin-left:0;margin-top:0;width:380pt;height:126pt;rotation:315;z-index:-251657216;mso-position-horizontal:center;mso-position-horizontal-relative:margin;mso-position-vertical:center;mso-position-vertical-relative:margin" o:allowincell="f" fillcolor="#c8ccd2" stroked="f"><v:fill opacity=".35"/><v:textpath style="font-family:&quot;${xe(font)}&quot;;font-size:1pt" string="${xe(text)}"/><w10:wrap anchorx="margin" anchory="margin"/></v:shape></w:pict></w:r></w:p>`;
}

// ── 문서 쓰기 ──
// model: docModel() 결과. opts:
//   theme, font, mono, figures: Map(id → { png, w, h })  w · h = 화면 px(그림 크기 기준)
//   images: Map(src → { buf, ext, w, h }) · logos: { customer: { png, w, h }, vendor }
//   template: Buffer(.dotx/.docx) | null · updateFields: 열 때 필드(목차 쪽 번호) 갱신 요청
export function writeDocx(model, opts = {}) {
  const { set, lang } = model;
  const LB = set.LB, v = set.vars;
  const P = paletteOf(opts.theme, set);
  const font = opts.font || (lang === "ko" ? "맑은 고딕" : "Calibri"), mono = opts.mono || "Consolas";
  const G = pageGeometry(set);
  const S = new Shared();
  const doc = new Part("word/document.xml", S);
  const warnings = [], report = { template: null, placeholders: [], unknown: [], styles: { added: [], reused: [] }, figures: 0, images: 0, missingFigures: [] };
  const figures = opts.figures || new Map(), images = opts.images || new Map(), logos = opts.logos || {};
  const usedLogos = new Set();   // 실제로 들어간 로고(고객 양식이 표지 · 머리말을 대신하면 안 들어감)
  const useLogo = (L) => { for (const k of Object.keys(logos)) if (logos[k] === L) usedLogos.add(k); return L; };

  // 양식
  let T = null;
  if (opts.template) {
    T = readTemplate(opts.template);
    report.template = { main: T.mainPath, marker: T.marker, headers: T.sectHasHeader, styles: 0 };
  }
  const defs = styleDefs(P, font, mono, G.cw);
  let ids = Object.fromEntries(defs.map((d) => [d.id, d.id])), numbered = [], stylesOut;
  if (T && T.files.has("word/styles.xml")) {
    const mg = mergeStyles(T.files.get("word/styles.xml").toString("utf8"), defs);
    ids = mg.ids; numbered = mg.numbered; stylesOut = mg.xml;
    report.styles.added = mg.added; report.styles.reused = defs.filter((d) => !mg.added.includes(d.name)).map((d) => d.name);
  } else stylesOut = stylesDoc(defs, font, lang);
  const st = (k) => ids[k] || k;
  const headingNumbered = (lvl) => numbered.includes(`heading ${lvl}`);

  // 조각 → run XML
  const runsXml = (runs, base = {}) => runs.map((r) => {
    if (r.br) return "<w:r><w:br/></w:r>";
    if (r.nref) return textRun(circled(r.nref), { ...base, b: true, color: P.mark });
    const o = { ...base, b: base.b || r.b, i: r.i, strike: r.strike };
    if (r.code) Object.assign(o, { font: mono, eastAsia: font, shd: P.codeBg, sz: (base.sz || 10) - 0.5 });
    if (r.link) {
      const id = doc.rel(REL.link, r.link, true);
      return `<w:hyperlink r:id="${id}" w:history="1">${textRun(r.text, { ...o, style: st("Hyperlink") })}</w:hyperlink>`;
    }
    return textRun(r.text, o);
  }).join("");

  // 그림 한 장(mm) — 폭 maxW 안, 높이 maxH 안
  const picture = (part, buf, ext, wpx, hpx, maxW, maxH, alt) => {
    let w = wpx * PX_MM, h = hpx * PX_MM;
    if (w > maxW) { h *= maxW / w; w = maxW; }
    if (h > maxH) { w *= maxH / h; h = maxH; }
    return drawing(S, part.image(buf, ext), w, h, alt);
  };

  // ── 블록 → XML (width = 쓸 수 있는 폭 mm) ──
  let bmId = 0;
  const bookmarks = new Map();   // anchor → 책갈피 이름
  const renderBlocks = (blocks, width, ctx = {}) => blocks.map((b, i) => renderBlock(b, width, ctx, blocks[i + 1])).join("");
  const renderBlock = (b, width, ctx, next) => {
    switch (b.t) {
      case "heading": {
        const lvl = Math.min(6, b.level);
        const text = `${b.no && !headingNumbered(lvl) ? b.no + " " : ""}${b.text}`;
        let inner = textRun(text);
        if (b.anchor && b.level <= 3) {
          const name = `_Ad${++bmId}`; bookmarks.set(b.anchor, name);
          inner = `<w:bookmarkStart w:id="${bmId}" w:name="${name}"/>${inner}<w:bookmarkEnd w:id="${bmId}"/>`;
        }
        return para(inner, { style: st(`Heading${lvl}`), pageBreak: b.pageBreak });
      }
      case "para": {
        const style = b.style === "lead" ? "AdLead" : b.style === "small" ? "AdSmall" : b.style === "caption" ? "Caption" : ctx.cell ? "AdTable" : null;
        return para(runsXml(b.runs, ctx.cell ? { sz: 9 } : {}), { style: style ? st(style) : undefined });
      }
      case "list": return listXml(b, width, ctx, 0);
      case "table": return tableXml(b, width, ctx);
      case "code": return b.text.split("\n").map((line, i, arr) => para(textRun(line || " "), { style: st("AdCode"), spacing: { before: i === 0 ? 60 : 0, after: i === arr.length - 1 ? 180 : 0 } })).join("");
      case "hr": return para("", { bdr: bd("bottom", 6, P.rule, 1), spacing: { after: 200 } });
      case "figure": {
        const f = figures.get(b.id);
        if (!f) { report.missingFigures.push(b.id); return para(textRun(`[${b.caption || b.id}]`, { i: true, color: P.ink3 }), { align: "center" }); }
        report.figures++;
        const img = para(picture(doc, f.png, "png", f.w, f.h, Math.min(width, 165), (G.h - G.top - G.bottom) * 0.72, b.caption), { align: "center", keepNext: !!b.caption, spacing: { before: 120, after: b.caption ? 40 : 200 } });
        return img + (b.caption ? para(textRun(b.caption), { style: st("Caption") }) : "");
      }
      case "image": {
        const im = images.get(b.src);
        if (!im) return para(textRun(`[${b.alt || "그림"}]`, { i: true, color: P.ink3 }));
        report.images++;
        const w = b.w || im.w, h = b.h || (im.h * (b.w ? b.w / im.w : 1));
        return para(picture(doc, im.buf, im.ext, w, h, width, (G.h - G.top - G.bottom) * 0.7, b.alt), { align: "center", spacing: { before: 80, after: 160 } });
      }
      case "callout": {
        const c = P[b.kind] || P.note;
        const inner = (b.label ? para(textRun(b.label, { b: true, color: c, sz: 9.5 }), { style: st("AdTable"), spacing: { after: 40 } }) : "") + renderBlocks(b.blocks, width - 10, { ...ctx, cell: true });
        return table([twip(width)], [{ cantSplit: false, cells: [{ xml: inner, fill: tint(c, 0.07), borders: `${bd("top", 0)}${bd("bottom", 0)}${bd("right", 0)}${bd("left", 24, c)}`, mar: [100, 200, 100, 160] }] }], { borders: `${bd("top", 0)}${bd("left", 0)}${bd("bottom", 0)}${bd("right", 0)}` }) + spacer(8);
      }
      case "quote": return table([twip(width)], [{ cantSplit: false, cells: [{ xml: renderBlocks(b.blocks, width - 10, { ...ctx, cell: true }), borders: `${bd("top", 0)}${bd("bottom", 0)}${bd("right", 0)}${bd("left", 16, P.rule)}`, mar: [60, 200, 60, 160] }] }], { borders: "" }) + spacer(6);
      case "details": return para(textRun(b.summary, { b: true }), { keepNext: true, spacing: { before: 120, after: 60 } }) + renderBlocks(b.blocks, width, ctx);
      default: return "";
    }
  };
  const listXml = (b, width, ctx, depth) => b.items.map((it, i) => {
    const mark = it.n ? circled(it.n) : b.ordered ? `${b.start + i}.` : "•";
    const ind = { left: 360 + depth * 360, hanging: 360 };
    const markRun = textRun(mark + "\t", it.n ? { b: true, color: P.mark } : b.ordered ? { b: true, color: P.brand } : { color: P.brand });
    const first = it.blocks[0];
    let out = "";
    const rest = first && first.t === "para" ? it.blocks.slice(1) : it.blocks;
    out += para(markRun + (first && first.t === "para" ? runsXml(first.runs, ctx.cell ? { sz: 9 } : {}) : ""), { style: st(ctx.cell ? "AdTable" : "AdList"), ind, tabs: `<w:tab w:val="left" w:pos="${ind.left}"/>`, spacing: ctx.cell ? { after: 40 } : undefined });
    for (const sb of rest) {
      if (sb.t === "list") out += listXml(sb, width, ctx, depth + 1);
      else if (sb.t === "para") out += para(runsXml(sb.runs, ctx.cell ? { sz: 9 } : {}), { style: st(ctx.cell ? "AdTable" : "AdList"), ind: { left: ind.left } });
      else out += renderBlock(sb, width - (depth + 1) * 6.35, ctx);
    }
    return out;
  }).join("") + (depth === 0 && !ctx.cell ? spacer(4) : "");
  const tableXml = (b, width, ctx) => {
    const w = colWidths(b.head, b.rows, twip(width));
    const cellPara = (c, th, col) => {
      const isId = !th && col === 0 && ID_LIKE.test(runsText(c.runs));
      return para(runsXml(c.runs, th ? { b: true, color: P.onTh, sz: 9 } : isId ? { color: P.brand, sz: 9 } : { sz: 9 }), { style: st("AdTable"), align: th ? (c.align === "left" ? "left" : "center") : c.align });
    };
    const rows = [];
    if (b.head.length) rows.push({ header: true, cells: b.head.map((c, i) => ({ xml: cellPara(c, true, i), fill: P.th, vAlign: "center" })) });
    for (const r of b.rows) rows.push({ cells: Array.from({ length: w.length }, (_, i) => ({ xml: cellPara(r[i] || { runs: [] }, false, i) })) });
    return table(w, rows, { line: P.line, cellStyle: st("AdTable") }) + (ctx.cell ? "" : spacer(8));
  };

  // ── 머리말 · 꼬리말 칸 ──
  const slotXml = (part, tpl, side, pos) => {
    const sp = slotParts(tpl, v);
    let inner = "";
    for (const x of sp.parts) {
      if (x.logo) { const L = logos[x.logo]; if (L) useLogo(L), inner += drawing(S, part.image(L.png, "png"), (4.6 * L.w) / L.h, 4.6, x.logo) + textRun("  "); }
      else if (x.field === "page") inner += fieldRuns("PAGE", sp.security ? { b: true, color: P.sec } : {}, "1");
      else if (x.field === "pages") inner += fieldRuns("SECTIONPAGES", {}, "1");
      else inner += textRun(x.text, sp.security ? { b: true, color: P.sec, sz: 9, spacing: 30 } : {});
    }
    return para(inner, { style: st(side === "header" ? "Header" : "Footer"), align: pos === "center" ? "center" : pos === "right" ? "right" : "left" });
  };
  const headerFooter = (side, withSlots, wm) => {
    const part = new Part(`word/ad-${side}${++S.hf}.xml`, S);
    let body = "";
    if (wm) body += watermarkXml(wm, font);
    if (withSlots) {
      const cw = twip(G.cw);
      const cols = [Math.round(cw * 0.4), Math.round(cw * 0.2), cw - Math.round(cw * 0.4) - Math.round(cw * 0.2)];
      const line = bd(side === "header" ? "bottom" : "top", 4, tint(P.brand, 0.45));
      body += table(cols, [{ cells: ["left", "center", "right"].map((pos) => ({ xml: slotXml(part, set[side][pos], side, pos), vAlign: side === "header" ? "bottom" : "top", borders: `${bd("top", 0)}${bd("left", 0)}${bd("right", 0)}${bd("bottom", 0)}${line}` })) }], { borders: "", mar: side === "header" ? [0, 0, 60, 0] : [60, 0, 0, 0] });
    }
    body += para("", { style: st(side === "header" ? "Header" : "Footer") });
    const tag = side === "header" ? "hdr" : "ftr";
    return { part, xml: `${XH}<w:${tag} ${ROOT_NS}>${body}</w:${tag}>` };
  };

  // ── 표지 ──
  const coverXml = () => {
    const cust = logos.customer, ven = logos.vendor;
    const logoPara = (L, hmm, align = "left", after = 0) => (L && useLogo(L) ? para(drawing(S, doc.image(L.png, "png"), (hmm * L.w) / L.h, hmm, "logo"), { align, spacing: { before: 0, after } }) : "");
    const date = formatDate(set.cover.isoDate, set.cover.dateFmt);
    const secBox = set.security ? table([twip(34)], [{ cells: [{ xml: para(textRun(set.security.label, { b: true, color: P.sec, sz: 12, spacing: 60 }), { align: "center", spacing: { before: 0, after: 0 } }), borders: box(12, P.sec), vAlign: "center" }] }], { align: "center", borders: "", mar: [60, 80, 60, 80] }) : set.label ? para(textRun(set.label, { b: true, color: P.brand, sz: 10 }), { align: "center" }) : "";
    const metaRows = [[LB.docNo, v.docNo], [LB.version, v.version], [LB.security, v.security]].filter(([, x]) => x);
    const metaTable = (wmm, align) => metaRows.length ? table([twip(wmm * 0.32), twip(wmm * 0.68)], metaRows.map(([k, x]) => ({ cells: [{ xml: para(textRun(k, { b: true, sz: 9.5 }), { style: st("AdTable") }), fill: P.soft, vAlign: "center" }, { xml: para(textRun(x, { sz: 9.5 }), { style: st("AdTable") }), vAlign: "center" }] })), { line: P.line, align }) : "";
    const title = (color, sub, center) => (v.project ? para(textRun(v.project, { color: sub, sz: 11 }), { align: center ? "center" : "left", spacing: { after: 160 } }) : "") +
      para(textRun(v.doc, { b: true, color, sz: 28 }), { align: center ? "center" : "left", spacing: { after: 80, line: 240, lineRule: "auto" } }) +
      (set.docEn ? para(textRun(set.docEn, { color: sub, sz: 10 }), { align: center ? "center" : "left", spacing: { after: 0 } }) : "");
    const accent = P.accent || P.brand;
    const cw = G.cw;
    switch (set.cover.layout) {
      case "band": {
        const band = table([twip(cw)], [{ cells: [{ xml: title("#FFFFFF", "#DDE5F2", false), fill: P.brand, borders: `${bd("top", 0)}${bd("left", 0)}${bd("right", 0)}${bd("bottom", 36, accent)}`, mar: [520, 560, 520, 560] }] }], { borders: "" });
        const foot = table([twip(cw / 2), twip(cw / 2)], [{ cells: [
          { xml: (v.customerFull ? para(textRun(LB.customer, { sz: 8, color: P.ink3 }), { spacing: { after: 20 } }) + para(textRun(v.customerFull, { b: true, sz: 12 }), { spacing: { after: 0 } }) : para("")), borders: `${bd("top", 4, "D6DAE0")}${bd("left", 0)}${bd("bottom", 0)}${bd("right", 0)}` },
          { xml: (v.vendorFull || ven ? para(textRun(LB.vendor, { sz: 8, color: P.ink3 }), { align: "right", spacing: { after: 20 } }) + (ven ? logoPara(ven, 8, "right") : para(textRun(v.vendorFull, { b: true, sz: 12 }), { align: "right", spacing: { after: 0 } })) : para("")), borders: `${bd("top", 4, "D6DAE0")}${bd("left", 0)}${bd("bottom", 0)}${bd("right", 0)}` }
        ] }], { borders: "", mar: [140, 0, 0, 0] });
        return secBox + spacer(18) + logoPara(cust || ven, 15) + spacer(95) + band + spacer(26) + metaTable(100) + spacer(120) + para(textRun(date, { b: true, sz: 14, spacing: 20 }), { align: "center", spacing: { after: 0 } }) + spacer(36) + foot;
      }
      case "classic":
        return secBox + logoPara(cust || ven, 13, "right") + spacer(150) + title(P.brand, P.ink2, true) + spacer(120) +
          [v.docNo && `${LB.docNo} ${v.docNo}`, [v.version && `${LB.version} ${v.version}`, date].filter(Boolean).join(" · ")].filter(Boolean).map((t) => para(textRun(t, { sz: 10.5, color: P.ink2 }), { align: "center", spacing: { after: 40 } })).join("") +
          (ven && cust ? spacer(90) + para(textRun(LB.submit, { sz: 8.5, color: P.ink3 }), { align: "center", spacing: { after: 60 } }) + logoPara(ven, 10, "center") : "");
      case "stripe": {
        const block = table([twip(cw)], [{ cells: [{ xml: title(P.brand, P.ink2, false), borders: `${bd("top", 0)}${bd("bottom", 0)}${bd("right", 0)}${bd("left", 48, P.brand)}`, mar: [200, 400, 200, 400] }] }], { borders: "" });
        return secBox + spacer(20) + logoPara(ven || cust, 12) + spacer(170) + block + spacer(40) + metaTable(100);
      }
      default: {
        let mark = logoPara(cust || ven, 16, "center", 240);
        if (!mark) mark = para(textRun(String(opts.letter || "?"), { b: true, color: P.brand, sz: 36 }), { align: "center", spacing: { after: 240 } });
        return secBox + spacer(190) + mark + para(textRun(v.doc, { b: true, sz: 26, color: P.ink }), { align: "center", spacing: { after: 80 } }) +
          para(textRun([v.product, v.project].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(" · "), { color: P.ink2, sz: 10.5 }), { align: "center" }) + spacer(130) +
          [v.docNo, [v.version && `${LB.version} ${v.version}`, date].filter(Boolean).join(" · ")].filter(Boolean).map((t) => para(textRun(t, { sz: 10, color: P.ink2 }), { align: "center", spacing: { after: 40 } })).join("");
      }
    }
  };

  // ── 앞쪽 고정 지면 ──
  const frontXml = () => {
    let out = "", first = !(T && T.marker && T.markerBreak);   // {{본문}} 문단이 「앞에서 쪽 나눔」이면 첫 지면도 새 쪽에서
    const cw = G.cw;
    const kv = (k, x) => ({ cells: [{ xml: para(textRun(k, { b: true, sz: 9.5 }), { style: st("AdTable") }), fill: P.soft, vAlign: "center" }, { xml: para(textRun(x, { sz: 9.5 }), { style: st("AdTable") }), vAlign: "center" }], h: 400 });
    const title = (t) => { const x = para(textRun(t), { style: st("AdFront"), pageBreak: !first }); first = false; return x; };
    for (let i = 0; i < set.front.length; i++) {
      const { name, cfg } = set.front[i];
      if (name === "doc-info") {
        const keys = Array.isArray(cfg.rows) ? cfg.rows : ["doc", "docNo", "version", "project", "customer", "vendor", "security", "date", "status"];
        const val = { doc: v.doc, docNo: v.docNo, version: v.version, project: v.project, customer: v.customerFull, vendor: v.vendorFull, security: v.security, date: v.date, status: v.status };
        out += title(cfg.title || LB.docInfo) + table([twip(cw * 0.25), twip(cw * 0.75)], keys.filter((k) => val[k]).map((k) => kv((cfg.labels && cfg.labels[k]) || LB[k] || k, val[k])), { line: P.line }) + spacer(6);
      } else if (name === "approval") {
        const roles = Array.isArray(cfg.roles) ? cfg.roles : [LB.author, LB.reviewer, LB.approver];
        const keys = ["author", "reviewer", "approver"];
        const people = roles.map((_, k) => personOf(set.people[keys[k]] || (Array.isArray(set.people.list) ? set.people.list[k] : null), k < roles.length - 1 ? v.vendorFull : (v.customerFull || v.vendorFull)));
        const fields = Array.isArray(cfg.fields) ? cfg.fields : ["org", "name", "sign", "day"];
        const prevInfo = i > 0 && set.front[i - 1].name === "doc-info";
        out += prevInfo ? para(textRun(cfg.title || LB.approval), { style: st("AdFrontSub") }) : title(cfg.title || LB.approval);
        const w0 = cw * 0.18, wr = (cw - w0) / roles.length;
        const c = (t, o = {}) => para(textRun(t, { sz: 9.5, ...o }), { style: st("AdTable"), align: "center" });
        const rows = [{ header: true, cells: [{ xml: c(LB.role, { b: true, color: P.onTh }), fill: P.th, vAlign: "center" }, ...roles.map((r) => ({ xml: c(r, { b: true, color: P.onTh }), fill: P.th, vAlign: "center" }))], h: 400 }];
        for (const f of fields) rows.push({ h: f === "sign" ? 900 : 400, cells: [{ xml: c((cfg.labels && cfg.labels[f]) || LB[f] || f, { b: true }), fill: P.soft, vAlign: "center" }, ...people.map((p, k) => ({ xml: c(f === "org" ? p.org : f === "name" ? p.name : f === "day" && k === 0 ? v.date : ""), vAlign: "center" }))] });
        out += table([twip(w0), ...roles.map(() => twip(wr))], rows, { line: P.line }) + spacer(6);
      } else if (name === "revisions") {
        const cols = Array.isArray(cfg.columns) ? cfg.columns : ["version", "date", "change", "reason", "author", "approver"].filter((k) => k !== "reason" || set.revisions.some((r) => r.reason));
        const label = (k) => (cfg.labels && cfg.labels[k]) || LB.rv[k] || k;
        const val = (r, k) => (k === "date" ? formatDate(isoOf(r.date), set.dateFmt) : loc(r[k], lang) ?? "");
        const blank = Number.isInteger(cfg.blank) ? cfg.blank : 4;
        const unit = { version: 9, date: 15, change: 40, reason: 22, author: 12, approver: 12 };
        const tot = cols.reduce((a, k) => a + (unit[k] || 16), 0);
        const widths = cols.map((k) => twip((cw * (unit[k] || 16)) / tot));
        const center = (k) => k === "version" || k === "date" || k === "author" || k === "approver";
        const rows = [{ header: true, h: 400, cells: cols.map((k) => ({ xml: para(textRun(label(k), { b: true, color: P.onTh, sz: 9.5 }), { style: st("AdTable"), align: "center" }), fill: P.th, vAlign: "center" })) },
          ...set.revisions.map((r) => ({ h: 400, cells: cols.map((k) => ({ xml: para(textRun(val(r, k), { sz: 9.5 }), { style: st("AdTable"), align: center(k) ? "center" : "left" }), vAlign: "center" })) })),
          ...Array.from({ length: blank }, () => ({ h: 400, cells: cols.map(() => ({ xml: para("", { style: st("AdTable") }) })) }))];
        out += title(cfg.title || LB.revisions) + table(widths, rows, { line: P.line }) + spacer(6);
      } else if (name === "toc") {
        const depth = Number.isInteger(cfg.depth) ? cfg.depth : 3;
        out += para(textRun(cfg.title || LB.toc), { style: st("TOCHeading"), pageBreak: !first }); first = false;
        const entries = model.toc.filter((t) => t.level <= depth);
        const lv = Math.max(1, ...entries.map((t) => t.level));   // 파트 · 페이지 단계까지(페이지 안 소제목은 빼서 PDF 목차와 같게)
        const begin = `<w:r><w:fldChar w:fldCharType="begin" w:dirty="true"/></w:r><w:r><w:instrText xml:space="preserve"> TOC \\o "1-${lv}" \\h \\z \\u </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>`;
        const end = `<w:r><w:fldChar w:fldCharType="end"/></w:r>`;
        if (!entries.length) out += para(begin + end);
        entries.forEach((t, k) => {
          const bm = bookmarks.get(t.target);
          const label = textRun(`${t.no ? t.no + " " : ""}${t.title}`);
          const pr = bm ? `<w:r><w:tab/></w:r><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGEREF ${bm} \\h </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t></w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>` : "";
          const linked = bm ? `<w:hyperlink w:anchor="${bm}" w:history="1">${label}${pr}</w:hyperlink>` : label;
          out += para((k === 0 ? begin : "") + linked + (k === entries.length - 1 ? end : ""), { style: st(`TOC${Math.min(3, t.level)}`) });
        });
      }
    }
    return out;
  };

  // 본문을 먼저 그려 책갈피를 잡고(목차가 참조), 그다음 앞쪽 지면
  const bodyXml = renderBlocks(model.body, G.cw);
  const front = frontXml();
  const vals = placeholderValues(set);

  // ── 구역 ──
  const pgSz = `<w:pgSz w:w="${twip(G.w)}" w:h="${twip(G.h)}"${G.w > G.h ? ' w:orient="landscape"' : ""}/>`;
  const pgMar = `<w:pgMar w:top="${twip(G.top)}" w:right="${twip(G.right)}" w:bottom="${twip(G.bottom)}" w:left="${twip(G.left)}" w:header="${twip(G.header)}" w:footer="${twip(G.footer)}" w:gutter="0"/>`;
  const parts = [];   // 머리말 · 꼬리말 부품
  let body;
  if (T && T.marker) {
    // 고객 양식 본문: {{본문}} 자리에 앞쪽 지면 + 본문
    const fill = (xml) => { const r = fillPlaceholders(xml, "w:t", vals); report.placeholders.push(...r.used.map((k) => `본문:${k}`)); report.unknown.push(...r.unknown); return r.xml; };
    // 앞쪽 지면이 없으면 본문 첫 파트 제목의 쪽 나눔은 {{본문}} 문단을 따름(빈 쪽 방지)
    const ins = front ? front + bodyXml : T.markerBreak ? bodyXml : bodyXml.replace("<w:pageBreakBefore/>", "");
    body = fill(T.before) + ins + fill(T.after) + T.finalSect;
  } else {
    const wmHeader = set.watermark ? headerFooter("header", false, set.watermark) : null;
    if (wmHeader) parts.push(wmHeader);
    let mainSect;
    if (T && T.sectHasHeader) {
      mainSect = withPgStart(T.finalSect);
    } else {
      const hd = headerFooter("header", true, set.watermark), ft = headerFooter("footer", true, null);
      parts.push(hd, ft);
      mainSect = `<w:sectPr><w:headerReference w:type="default" r:id="${doc.rel(REL.header, hd.part.name.replace(/^word\//, ""))}"/><w:footerReference w:type="default" r:id="${doc.rel(REL.footer, ft.part.name.replace(/^word\//, ""))}"/>${T ? sectInner(T.finalSect) : pgSz + pgMar}<w:pgNumType w:start="1"/><w:cols w:space="425"/><w:docGrid w:linePitch="360"/></w:sectPr>`;
    }
    const coverSect = `<w:sectPr>${wmHeader ? `<w:headerReference w:type="default" r:id="${doc.rel(REL.header, wmHeader.part.name.replace(/^word\//, ""))}"/>` : ""}${T ? sectInner(T.finalSect) : pgSz + pgMar}<w:cols w:space="425"/><w:docGrid w:linePitch="360"/></w:sectPr>`;
    const cover = coverXml();
    // 표지 구역은 표지 마지막 문단의 sectPr 로 끝냄(표 뒤에는 빈 문단)
    body = cover + para("", { sectPr: coverSect, spacing: { before: 0, after: 0, line: 20, lineRule: "exact" } }) + front + bodyXml + mainSect;
  }
  // 양식이 있으면 양식 문서의 뿌리 태그(w14 · mc 등 확장 이름공간 선언 포함)를 쓰고 우리 것 중 없는 선언만 더함
  const docOpen = T ? withNamespaces(T.docOpen, ROOT_NS) : `<w:document ${ROOT_NS}>`;
  const documentXml = `${XH}${docOpen}<w:body>${body}</w:body></w:document>`;

  // ── 꾸러미 ──
  const files = new Map();
  const relsXml = (rels) => `${XH}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.map((r) => `<Relationship Id="${r.id}" Type="${r.type}" Target="${xe(r.target)}"${r.external ? ' TargetMode="External"' : ""}/>`).join("")}</Relationships>`;
  for (const hp of parts) { files.set(hp.part.name, Buffer.from(hp.xml)); if (hp.part.rels.length) files.set(hp.part.name.replace(/^word\//, "word/_rels/") + ".rels", Buffer.from(relsXml(hp.part.rels))); }
  for (const [k, buf] of S.files) files.set(k, buf);
  const iso0 = isoOf(set.cover.isoDate);
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(iso0) ? iso0 : null;   // 날짜가 아니면(양식 빈칸 등) 만든 날짜를 적지 않음 — Word 가 손상으로 봄
  const core = `${XH}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xe([v.docNo, v.doc].filter(Boolean).join(" "))}</dc:title><dc:subject>${xe(v.project || "")}</dc:subject><dc:creator>${xe(v.vendorFull || "app-docs")}</dc:creator><dc:language>${lang === "ko" ? "ko-KR" : "en-US"}</dc:language>${iso ? `<dcterms:created xsi:type="dcterms:W3CDTF">${iso}T00:00:00Z</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${iso}T00:00:00Z</dcterms:modified>` : ""}</cp:coreProperties>`;
  const app = `${XH}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>app-docs</Application><Company>${xe(v.vendorFull || "")}</Company></Properties>`;

  let out;
  if (T) {
    // 양식 꾸러미 위에 덮어씀
    const tf = new Map(T.files);
    const fillAll = (xml, where) => { const r = fillPlaceholders(xml, "w:t", vals); report.placeholders.push(...r.used.map((k) => `${where}:${k}`)); report.unknown.push(...r.unknown); return r.xml; };
    tf.set(T.mainPath, Buffer.from(documentXml));
    for (const [k, buf] of tf) {
      if (!/^word\/(header|footer)\d*\.xml$/.test(k)) continue;
      let x = fillAll(buf.toString("utf8"), k.replace(/^word\//, ""));
      // 초안: 양식 머리말에도 Word 워터마크를 끼워 넣음(양식 머리말이 쓰이는 모든 쪽)
      if (set.watermark && /^word\/header/.test(k)) x = x.replace(/<w:hdr\b[^>]*>/, (m) => withNamespaces(m, ROOT_NS) + watermarkXml(set.watermark, font));
      tf.set(k, Buffer.from(x));
    }
    tf.set("word/styles.xml", Buffer.from(stylesOut));
    // 관계: 양식 것 + 우리 것(이름 충돌 없음: rAd…)
    const relPath = T.mainPath.replace(/([^/]+)$/, "_rels/$1.rels");
    const tplRels = tf.has(relPath) ? tf.get(relPath).toString("utf8") : `${XH}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>`;
    // 양식 본문을 버려도 그 그림 관계가 남는 것은 무해
    tf.set(relPath, Buffer.from(tplRels.replace(/<\/Relationships>\s*$/, doc.rels.map((r) => `<Relationship Id="${r.id}" Type="${r.type}" Target="${xe(r.target)}"${r.external ? ' TargetMode="External"' : ""}/>`).join("") + "</Relationships>")));
    for (const [k, buf] of files) tf.set(k, buf);
    // 설정: 열 때 필드 갱신 · 양식 연결 끊기
    if (tf.has("word/settings.xml")) {
      let s = tf.get("word/settings.xml").toString("utf8").replace(/<w:attachedTemplate [^>]*\/>/, "").replace(/<w:updateFields [^>]*\/>/, "");
      if (opts.updateFields) s = s.replace(/(<w:settings\b[^>]*>)/, '$1<w:updateFields w:val="true"/>');
      tf.set("word/settings.xml", Buffer.from(s));
    }
    tf.set("docProps/core.xml", Buffer.from(core));
    tf.set("docProps/app.xml", Buffer.from(app));   // 양식의 회사 · 작성자 흔적 대신 수행사
    tf.delete("docProps/custom.xml");
    // 내용 형식: 서식 파일(.dotx) → 문서(.docx)
    let ct = tf.get("[Content_Types].xml").toString("utf8").replace(CT.tpl, CT.doc);
    if (!/Extension="png"/i.test(ct)) ct = ct.replace(/(<Types\b[^>]*>)/, '$1<Default Extension="png" ContentType="image/png"/>');
    if (!/Extension="jpeg"/i.test(ct)) ct = ct.replace(/(<Types\b[^>]*>)/, '$1<Default Extension="jpeg" ContentType="image/jpeg"/>');
    for (const hp of parts) if (!ct.includes(`/${hp.part.name}"`)) ct = ct.replace(/<\/Types>/, `<Override PartName="/${hp.part.name}" ContentType="${/header/.test(hp.part.name) ? CT.header : CT.footer}"/></Types>`);
    if (!ct.includes('"/docProps/core.xml"')) ct = ct.replace(/<\/Types>/, `<Override PartName="/docProps/core.xml" ContentType="${CT.core}"/></Types>`);
    if (!ct.includes('"/docProps/app.xml"')) ct = ct.replace(/<\/Types>/, `<Override PartName="/docProps/app.xml" ContentType="${CT.app}"/></Types>`);
    tf.set("[Content_Types].xml", Buffer.from(ct));
    let rootRels = tf.get("_rels/.rels").toString("utf8");
    if (!/core-properties/.test(rootRels)) rootRels = rootRels.replace(/<\/Relationships>/, `<Relationship Id="rAdCore" Type="${REL.core}" Target="docProps/core.xml"/></Relationships>`);
    if (!/extended-properties/.test(rootRels)) rootRels = rootRels.replace(/<\/Relationships>/, `<Relationship Id="rAdApp" Type="${REL.app}" Target="docProps/app.xml"/></Relationships>`);
    tf.set("_rels/.rels", Buffer.from(rootRels));
    if (report.unknown.length) warnings.push(`양식 빈칸 중 모르는 이름: ${[...new Set(report.unknown)].map((k) => `{{${k}}}`).join(", ")}`);
    // 꾸러미 순서: [Content_Types].xml 먼저
    const names = ["[Content_Types].xml", ...[...tf.keys()].filter((k) => k !== "[Content_Types].xml")];
    out = zip(names.map((n) => ({ name: n, data: tf.get(n) })));
  } else {
    doc.rels.unshift({ id: "rAdStyles", type: REL.styles, target: "styles.xml" }, { id: "rAdSettings", type: REL.settings, target: "settings.xml" });
    const settings = `${XH}<w:settings xmlns:w="${NS_W}">${opts.updateFields ? '<w:updateFields w:val="true"/>' : ""}<w:defaultTabStop w:val="800"/><w:characterSpacingControl w:val="compressPunctuation"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat><w:themeFontLang w:val="en-US" w:eastAsia="ko-KR"/></w:settings>`;
    const ct = `${XH}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="${CT.doc}"/><Override PartName="/word/styles.xml" ContentType="${CT.styles}"/><Override PartName="/word/settings.xml" ContentType="${CT.settings}"/>${parts.map((hp) => `<Override PartName="/${hp.part.name}" ContentType="${/header/.test(hp.part.name) ? CT.header : CT.footer}"/>`).join("")}<Override PartName="/docProps/core.xml" ContentType="${CT.core}"/><Override PartName="/docProps/app.xml" ContentType="${CT.app}"/></Types>`;
    const rootRels = `${XH}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL.doc}" Target="word/document.xml"/><Relationship Id="rId2" Type="${REL.core}" Target="docProps/core.xml"/><Relationship Id="rId3" Type="${REL.app}" Target="docProps/app.xml"/></Relationships>`;
    out = zip([
      { name: "[Content_Types].xml", data: ct }, { name: "_rels/.rels", data: rootRels },
      { name: "word/document.xml", data: documentXml }, { name: "word/_rels/document.xml.rels", data: relsXml(doc.rels) },
      { name: "word/styles.xml", data: stylesOut }, { name: "word/settings.xml", data: settings },
      ...[...files].map(([name, data]) => ({ name, data })),
      { name: "docProps/core.xml", data: core }, { name: "docProps/app.xml", data: app }
    ]);
  }
  if (report.missingFigures.length) warnings.push(`그림 ${report.missingFigures.length}개를 만들지 못해 자리 표시로 넣음: ${report.missingFigures.join(", ")}`);
  report.logos = [...usedLogos];
  return { buf: out, warnings, report, bookmarks: [...bookmarks.values()] };
}

// ── 양식 읽기 ──
// → { files: Map, mainPath, before, after, marker, finalSect, sectHasHeader }
export function readTemplate(buf) {
  const files = unzip(buf);
  const rels = (files.get("_rels/.rels") || Buffer.from("")).toString("utf8");
  const mainPath = ((rels.match(/Type="[^"]*\/officeDocument"[^>]*Target="\/?([^"]+)"/) || rels.match(/Target="\/?([^"]+)"[^>]*Type="[^"]*\/officeDocument"/) || [])[1]) || "word/document.xml";
  if (!files.has(mainPath)) throw new Error(`양식에 본문(${mainPath})이 없음 — Word 문서 · 서식 파일(.docx · .dotx)인지 확인`);
  const xml = files.get(mainPath).toString("utf8");
  const docOpen = (xml.match(/<w:document\b[^>]*>/) || ["<w:document>"])[0];
  const bodyM = xml.match(/<w:body>([\s\S]*)<\/w:body>/);
  const inner = bodyM ? bodyM[1] : "";
  // 문서 끝 구역 설정 = 본문 맨 끝의 sectPr(문단 안 sectPr 이 아닌 마지막 것)
  const at = inner.lastIndexOf("<w:sectPr");
  const tail = at >= 0 ? inner.slice(at) : "";
  const isFinal = at >= 0 && /^<w:sectPr\b(?:[^>]*\/>|[\s\S]*<\/w:sectPr>)\s*$/.test(tail) && !/<\/w:p>/.test(tail);
  const finalSect = isFinal ? tail.trim() : "<w:sectPr/>";
  const content = isFinal ? inner.slice(0, at) : inner;
  // {{본문}} 문단: 그 문단(<w:p> … </w:p>)을 통째로 자리로 씀
  let marker = false, markerBreak = false, before = content, after = "";
  const paras = [...content.matchAll(/<w:p\b(?:(?!<w:p\b)[\s\S])*?<\/w:p>/g)];
  for (const p of paras) {
    const text = [...p[0].matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)].map((m) => m[1]).join("");
    if (/\{\{\s*(본문|body)\s*\}\}/.test(text)) { marker = true; markerBreak = /<w:pageBreakBefore(?:\s+w:val="(?:1|true|on)")?\s*\/>/.test(p[0]); before = content.slice(0, p.index); after = content.slice(p.index + p[0].length); break; }
  }
  // 양식 본문이 Word 의 "문서 끝 구역" 문단 안 sectPr 을 갖고 있으면 그대로 둠
  return { files, mainPath, docOpen, before, after, marker, markerBreak, finalSect, sectHasHeader: /<w:(header|footer)Reference\b/.test(finalSect) };
}
// 뿌리 태그에 없는 이름공간 선언만 덧붙임
export function withNamespaces(open, ns) {
  let out = open;
  for (const m of ns.matchAll(/xmlns:([\w]+)="([^"]*)"/g)) if (!new RegExp(`xmlns:${m[1]}=`).test(out)) out = out.replace(/>$/, ` xmlns:${m[1]}="${m[2]}">`);
  return out;
}
// sectPr 안에서 머리말 참조 · 쪽 번호 · 구역 종류를 뺀 쪽 설정(pgSz · pgMar …)만
function sectInner(sect) {
  const m = String(sect).match(/<w:sectPr\b[^>]*>([\s\S]*)<\/w:sectPr>/);
  if (!m) return "";
  return (m[1].match(/<w:pgSz\b[^>]*\/>/) || [""])[0] + (m[1].match(/<w:pgMar\b[^>]*\/>/) || [""])[0];
}
function withPgStart(sect) {
  let s = String(sect).replace(/<w:pgNumType\b[^>]*\/>/, "");
  // pgNumType 은 pgMar(· paperSrc · pgBorders · lnNumType) 뒤, cols 앞
  if (/<w:cols\b/.test(s)) return s.replace(/<w:cols\b/, '<w:pgNumType w:start="1"/><w:cols');
  return s.replace(/<\/w:sectPr>/, '<w:pgNumType w:start="1"/></w:sectPr>');
}
