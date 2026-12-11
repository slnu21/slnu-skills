// 범용 XLSX 작성기(SpreadsheetML) — 의존성 없음.
// 통합 문서 모델:
//   { title, creator, font: "맑은 고딕", styles: { 이름: 스타일 }, sheets: [시트] }
//   스타일 = { bold, italic, size(pt), color "#RRGGBB", fill "#RRGGBB", border: true | "bottom" | { color },
//             h: left|center|right, v: top|center|bottom, wrap }
//   시트 = { name, cols: [너비(글자 수)], rows: [{ h?: 높이(pt), cells: [ null | { v, s: 스타일 이름, span?: [열 수, 행 수] } ] }],
//           freeze?: 위에서 고정할 행 수, filter?: "A3:F20", printTitles?: [시작 행, 끝 행](1부터),
//           images?: [{ png: Buffer, w, h(px), col, row(0부터), dx?, dy?(px) }],
//           page?: { landscape, fitWidth, margins: { left, right, top, bottom, header, footer }(inch), header: {l,c,r}, footer: {l,c,r} } }
//   머리말/꼬리말 칸 값은 Excel 코드(xlsxHeaderText 로 만듦).
import { zip } from "./zip.mjs";

const XH = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS_MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const NS_R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const EMU = 9525;   // 1px

export const x = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");

export function colName(i) {   // 0 → A
  let s = "", n = i + 1;
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}
export const ref = (c, r) => `${colName(c)}${r + 1}`;

// 시트 이름: 31자, []:*?/\ 금지, 겹치면 (2)
export function sheetNames(names) {
  const used = new Set(), out = [];
  for (const raw of names) {
    let base = String(raw || "Sheet").replace(/[[\]:*?/\\]/g, " ").replace(/\s+/g, " ").trim().replace(/^'+|'+$/g, "") || "Sheet";
    base = [...base].slice(0, 31).join("");
    let name = base, k = 2;
    while (used.has(name.toLowerCase())) { const suf = ` (${k++})`; name = [...base].slice(0, 31 - suf.length).join("") + suf; }
    used.add(name.toLowerCase()); out.push(name);
  }
  return out;
}

// 글자 폭(Excel 열 너비 단위 근사): 한글 · 한자 · 전각 2, 나머지 1
export function textWidth(s) {
  let w = 0;
  for (const ch of String(s ?? "")) { const c = ch.codePointAt(0); w += (c >= 0x1100 && (c <= 0x115f || (c >= 0x2e80 && c <= 0xa4cf) || (c >= 0xac00 && c <= 0xd7a3) || (c >= 0xf900 && c <= 0xfaff) || (c >= 0xfe30 && c <= 0xfe4f) || (c >= 0xff00 && c <= 0xff60) || (c >= 0xffe0 && c <= 0xffe6))) ? 2 : 1; }
  return w;
}

// 머리말/꼬리말 Excel 코드: &P 쪽 · &N 전체 · && 는 & 글자. color: 그 칸 전체 색
export function xlsxHeaderText(text, { bold = false, color = null } = {}) {
  const t = String(text ?? "").replace(/&/g, "&&").replace(/\{page\}/g, "&P").replace(/\{pages\}/g, "&N");
  return (bold ? '&"-,Bold"' : "") + (color ? `&K${color.replace("#", "").toUpperCase()}` : "") + t;
}

const hex = (c) => (c ? "FF" + String(c).replace("#", "").toUpperCase().padEnd(6, "0").slice(0, 6) : null);

function buildStyles(wb) {
  const fonts = [], fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'], borders = ['<border><left/><right/><top/><bottom/><diagonal/></border>'], xfs = [];
  const idx = (arr, xml) => { let i = arr.indexOf(xml); if (i < 0) { arr.push(xml); i = arr.length - 1; } return i; };
  const fontXml = (s) => `<font>${s.bold ? "<b/>" : ""}${s.italic ? "<i/>" : ""}<sz val="${s.size || 10}"/>${s.color ? `<color rgb="${hex(s.color)}"/>` : '<color theme="1"/>'}<name val="${x(wb.font || "맑은 고딕")}"/><family val="2"/></font>`;
  idx(fonts, fontXml({}));
  xfs.push('<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>');
  const map = new Map([["", 0]]);
  for (const [name, s] of Object.entries(wb.styles || {})) {
    const fontId = idx(fonts, fontXml(s));
    const fillId = s.fill ? idx(fills, `<fill><patternFill patternType="solid"><fgColor rgb="${hex(s.fill)}"/><bgColor indexed="64"/></patternFill></fill>`) : 0;
    let borderId = 0;
    if (s.border) {
      const col = hex((s.border && s.border.color) || "#B4BBC4");
      const side = (t) => `<${t} style="thin"><color rgb="${col}"/></${t}>`;
      const xml = s.border === "bottom" ? `<border><left/><right/><top/>${side("bottom")}<diagonal/></border>` : s.border === "box2" ? `<border>${["left", "right", "top", "bottom"].map((t) => `<${t} style="medium"><color rgb="${col}"/></${t}>`).join("")}<diagonal/></border>` : `<border>${side("left")}${side("right")}${side("top")}${side("bottom")}<diagonal/></border>`;
      borderId = idx(borders, xml);
    }
    const align = s.h || s.v || s.wrap ? `<alignment${s.h ? ` horizontal="${s.h}"` : ""} vertical="${s.v || "center"}"${s.wrap ? ' wrapText="1"' : ""}/>` : '<alignment vertical="center"/>';
    xfs.push(`<xf numFmtId="0" fontId="${fontId}" fillId="${fillId}" borderId="${borderId}" xfId="0" applyFont="1"${fillId ? ' applyFill="1"' : ""}${borderId ? ' applyBorder="1"' : ""} applyAlignment="1">${align}</xf>`);
    map.set(name, xfs.length - 1);
  }
  const xml = `${XH}<styleSheet xmlns="${NS_MAIN}"><fonts count="${fonts.length}">${fonts.join("")}</fonts><fills count="${fills.length}">${fills.join("")}</fills><borders count="${borders.length}">${borders.join("")}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length}">${xfs.join("")}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  return { xml, map };
}

// 숫자로 둘 값: 앞자리 0 없는 정수 · 소수(버전 "1.0" 같은 것은 글자로 두려고 정수만)
const isNum = (v) => typeof v === "number" || (typeof v === "string" && /^-?(0|[1-9]\d{0,10})$/.test(v));

// 병합 범위의 나머지 칸을 같은 스타일의 빈 칸으로 채움 — 테두리 · 배경이 범위 전체에 그려지게
export function fillMerged(rows) {
  const out = rows.map((row) => (row ? { ...row, cells: [...(row.cells || [])] } : row));
  out.forEach((row, r) => {
    if (!row) return;
    row.cells.forEach((cell, c) => {
      if (!cell || !cell.span) return;
      const [cs, rs] = cell.span;
      for (let dr = 0; dr < rs; dr++) for (let dc = 0; dc < cs; dc++) {
        if (!dr && !dc) continue;
        const rr = r + dr;
        out[rr] = out[rr] || { cells: [] };
        if (!out[rr].cells[c + dc]) out[rr].cells[c + dc] = { s: cell.s };
      }
    });
  });
  return out;
}

function sheetXml(sh, styleMap, strings, drawingRel) {
  const merges = [];
  const rowsXml = fillMerged(sh.rows).map((row, r) => {
    if (!row) return "";
    const cells = Array.from(row.cells || [], (cell, c) => {
      if (!cell) return "";
      const s = styleMap.get(cell.s || "") ?? 0;
      if (cell.span && (cell.span[0] > 1 || cell.span[1] > 1)) merges.push(`${ref(c, r)}:${ref(c + cell.span[0] - 1, r + cell.span[1] - 1)}`);
      if (cell.v === undefined || cell.v === null || cell.v === "") return `<c r="${ref(c, r)}" s="${s}"/>`;
      if (isNum(cell.v)) return `<c r="${ref(c, r)}" s="${s}"><v>${Number(cell.v)}</v></c>`;
      return `<c r="${ref(c, r)}" s="${s}" t="s"><v>${strings.id(String(cell.v))}</v></c>`;
    }).join("");
    return `<row r="${r + 1}"${row.h ? ` ht="${row.h}" customHeight="1"` : ""}>${cells}</row>`;
  }).join("");
  const freeze = sh.freeze ? `<pane ySplit="${sh.freeze}" topLeftCell="A${sh.freeze + 1}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A${sh.freeze + 1}" sqref="A${sh.freeze + 1}"/>` : "";
  const cols = (sh.cols || []).length ? `<cols>${sh.cols.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>` : "";
  const pg = sh.page || {};
  const m = { left: 0.5, right: 0.5, top: 0.75, bottom: 0.75, header: 0.3, footer: 0.3, ...(pg.margins || {}) };
  const hf = pg.header || pg.footer ? `<headerFooter>${pg.header ? `<oddHeader>${x(["l", "c", "r"].map((k, i) => (pg.header[k] ? ["&L", "&C", "&R"][i] + pg.header[k] : "")).join(""))}</oddHeader>` : ""}${pg.footer ? `<oddFooter>${x(["l", "c", "r"].map((k, i) => (pg.footer[k] ? ["&L", "&C", "&R"][i] + pg.footer[k] : "")).join(""))}</oddFooter>` : ""}</headerFooter>` : "";
  return `${XH}<worksheet xmlns="${NS_MAIN}" xmlns:r="${NS_R}">` +
    `<sheetPr>${pg.fitWidth ? '<pageSetUpPr fitToPage="1"/>' : ""}</sheetPr>` +
    `<sheetViews><sheetView workbookViewId="0"${sh.active ? ' tabSelected="1"' : ""} zoomScale="100">${freeze}</sheetView></sheetViews>` +
    `<sheetFormatPr defaultRowHeight="16.5"/>${cols}<sheetData>${rowsXml}</sheetData>` +
    (sh.filter ? `<autoFilter ref="${sh.filter}"/>` : "") +
    (merges.length ? `<mergeCells count="${merges.length}">${merges.map((mm) => `<mergeCell ref="${mm}"/>`).join("")}</mergeCells>` : "") +
    `<pageMargins left="${m.left}" right="${m.right}" top="${m.top}" bottom="${m.bottom}" header="${m.header}" footer="${m.footer}"/>` +
    `<pageSetup paperSize="9" orientation="${pg.landscape ? "landscape" : "portrait"}"${pg.fitWidth ? ' fitToWidth="1" fitToHeight="0"' : ""}/>` +
    hf + (drawingRel ? `<drawing r:id="${drawingRel}"/>` : "") + `</worksheet>`;
}

function drawingXml(images) {
  const anchors = images.map((im, i) => `<xdr:oneCellAnchor><xdr:from><xdr:col>${im.col}</xdr:col><xdr:colOff>${Math.round((im.dx || 0) * EMU)}</xdr:colOff><xdr:row>${im.row}</xdr:row><xdr:rowOff>${Math.round((im.dy || 0) * EMU)}</xdr:rowOff></xdr:from><xdr:ext cx="${Math.round(im.w * EMU)}" cy="${Math.round(im.h * EMU)}"/>` +
    `<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${i + 2}" name="${x(im.name || "Picture " + (i + 1))}" descr="${x(im.alt || "")}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr>` +
    `<xdr:blipFill><a:blip r:embed="rId${i + 1}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${Math.round(im.w * EMU)}" cy="${Math.round(im.h * EMU)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>`).join("");
  return `${XH}<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${NS_R}">${anchors}</xdr:wsDr>`;
}

export function writeXlsx(wb) {
  const strings = { list: [], map: new Map(), id(s) { if (!this.map.has(s)) { this.map.set(s, this.list.length); this.list.push(s); } return this.map.get(s); } };
  const { xml: stylesXml, map: styleMap } = buildStyles(wb);
  const names = sheetNames(wb.sheets.map((s) => s.name));
  const files = [];
  const ct = [`<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>`, `<Default Extension="xml" ContentType="application/xml"/>`, `<Default Extension="png" ContentType="image/png"/>`,
    `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>`, `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>`,
    `<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>`, `<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>`, `<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>`];
  let imgNo = 0, drawNo = 0;
  const defined = [];
  wb.sheets.forEach((sh, i) => {
    let drawingRel = null;
    if (sh.images && sh.images.length) {
      drawNo++;
      drawingRel = "rId1";
      const imgRels = sh.images.map((im, k) => { imgNo++; files.push({ name: `xl/media/image${imgNo}.png`, data: im.png }); return `<Relationship Id="rId${k + 1}" Type="${NS_R}/image" Target="../media/image${imgNo}.png"/>`; });
      files.push({ name: `xl/drawings/drawing${drawNo}.xml`, data: drawingXml(sh.images) });
      files.push({ name: `xl/drawings/_rels/drawing${drawNo}.xml.rels`, data: `${XH}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${imgRels.join("")}</Relationships>` });
      files.push({ name: `xl/worksheets/_rels/sheet${i + 1}.xml.rels`, data: `${XH}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${NS_R}/drawing" Target="../drawings/drawing${drawNo}.xml"/></Relationships>` });
      ct.push(`<Override PartName="/xl/drawings/drawing${drawNo}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`);
    }
    files.push({ name: `xl/worksheets/sheet${i + 1}.xml`, data: sheetXml({ ...sh, active: i === 0 }, styleMap, strings, drawingRel) });
    ct.push(`<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`);
    const q = `'${names[i].replace(/'/g, "''")}'`;
    if (sh.printTitles) defined.push(`<definedName name="_xlnm.Print_Titles" localSheetId="${i}">${x(q)}!$${sh.printTitles[0]}:$${sh.printTitles[1]}</definedName>`);
    if (sh.filter) defined.push(`<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">${x(q)}!${sh.filter.replace(/([A-Z]+)(\d+)/g, "$$$1$$$2")}</definedName>`);
  });
  const workbook = `${XH}<workbook xmlns="${NS_MAIN}" xmlns:r="${NS_R}"><bookViews><workbookView activeTab="0"/></bookViews><sheets>${names.map((n, i) => `<sheet name="${x(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets>${defined.length ? `<definedNames>${defined.join("")}</definedNames>` : ""}</workbook>`;
  const wbRels = `${XH}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${names.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${NS_R}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${names.length + 1}" Type="${NS_R}/styles" Target="styles.xml"/><Relationship Id="rId${names.length + 2}" Type="${NS_R}/sharedStrings" Target="sharedStrings.xml"/></Relationships>`;
  const shared = `${XH}<sst xmlns="${NS_MAIN}" count="${strings.list.length}" uniqueCount="${strings.list.length}">${strings.list.map((s) => `<si><t xml:space="preserve">${x(s)}</t></si>`).join("")}</sst>`;
  const core = `${XH}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${x(wb.title || "")}</dc:title><dc:creator>${x(wb.creator || "app-docs")}</dc:creator></cp:coreProperties>`;
  const app = `${XH}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>app-docs</Application></Properties>`;
  return zip([
    { name: "[Content_Types].xml", data: `${XH}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">${ct.join("")}</Types>` },
    { name: "_rels/.rels", data: `${XH}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${NS_R}/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="${NS_R}/extended-properties" Target="docProps/app.xml"/></Relationships>` },
    { name: "docProps/core.xml", data: core }, { name: "docProps/app.xml", data: app },
    { name: "xl/workbook.xml", data: workbook }, { name: "xl/_rels/workbook.xml.rels", data: wbRels },
    { name: "xl/styles.xml", data: stylesXml }, { name: "xl/sharedStrings.xml", data: shared },
    ...files
  ]);
}
