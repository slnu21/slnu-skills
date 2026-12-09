// md → HTML (markdown-it + app-docs 문법).
//   ::: screen <id> "캡션"     화면 캡처 + 번호 상자. 안의 번호 목록 = 영역 설명
//   ::: diagram <id> "캡션"    인라인 SVG 도식(+ 번호 목록 → data-step 강조)
//   ::: details 질문           접고 펴는 문답
//   ::: cards                  링크 목록 → 카드
//   [#2]                        바로 앞 화면 · 도식의 2번 참조
//   [[용어]] · [[용어|표시]]    용어 명시 연결 (그 밖의 용어는 페이지마다 첫 등장 자동 연결)
//   > [!NOTE] · [!TIP] · [!IMPORTANT] · [!WARNING] · [!CAUTION]   콜아웃
//   [글](page-id#heading) · [글](#heading) · [글](manual:page-id#heading)   내부 · 다른 책 링크
//   ## 제목 {#id}               고정 제목 id
import { MarkdownIt } from "./deps.mjs";

const CALLOUT = { NOTE: "note", TIP: "tip", IMPORTANT: "important", WARNING: "warn", CAUTION: "danger" };
const CONTAINERS = new Set(["screen", "diagram", "details", "cards"]);

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// 제목 → id: 글자(한글 포함) · 숫자만 남기고 - 로 이음
export function slugify(text) {
  return String(text).trim().toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "") || "section";
}

// "id \"캡션 문구\"" → { id, caption }
export function parseArgs(args) {
  const m = String(args || "").trim().match(/^([^\s"]+)?\s*(?:"([^"]*)"|“([^”]*)”)?\s*(.*)$/);
  return { id: (m && m[1]) || "", caption: (m && (m[2] ?? m[3])) || "", rest: (m && m[4]) || "" };
}

// ── 블록: ::: 컨테이너 ──
function containerPlugin(md) {
  md.block.ruler.before("fence", "adcontainer", (state, startLine, endLine, silent) => {
    const start = state.bMarks[startLine] + state.tShift[startLine];
    if (state.sCount[startLine] - state.blkIndent >= 4) return false;
    const line = state.src.slice(start, state.eMarks[startLine]);
    const m = line.match(/^:::\s*([a-z]+)\s*(.*)$/);
    if (!m) return false;
    if (silent) return true;
    let next = startLine + 1, depth = 1, closed = false;
    for (; next < endLine; next++) {
      const l = state.src.slice(state.bMarks[next] + state.tShift[next], state.eMarks[next]);
      if (state.sCount[next] < state.blkIndent && l.trim()) break;
      if (/^:::\s*[a-z]+/.test(l)) depth++;
      else if (/^:::\s*$/.test(l) && --depth === 0) { closed = true; break; }
    }
    const oldParent = state.parentType, oldMax = state.lineMax;
    state.parentType = "adcontainer";
    state.lineMax = next;
    const open = state.push("adc_open", "div", 1);
    open.block = true; open.map = [startLine, next]; open.meta = { name: m[1], args: m[2], closed };
    state.md.block.tokenize(state, startLine + 1, next);
    const close = state.push("adc_close", "div", -1);
    close.block = true; close.meta = open.meta;
    state.parentType = oldParent; state.lineMax = oldMax;
    state.line = next + (closed ? 1 : 0);
    return true;
  }, { alt: ["paragraph", "reference", "blockquote", "list"] });
}

// ── 인라인: [#n] · [[용어]] ──
function inlinePlugin(md) {
  md.inline.ruler.before("link", "adref", (state, silent) => {
    const src = state.src, pos = state.pos;
    if (src.charCodeAt(pos) !== 0x5b) return false;
    let m = src.slice(pos).match(/^\[#(\d{1,3})(?:@([a-z0-9][a-z0-9-]*))?\](?!\()/);
    if (m) {
      if (!silent) { const t = state.push("nref", "", 0); t.meta = { n: +m[1], target: m[2] || null }; }
      state.pos += m[0].length; return true;
    }
    m = src.slice(pos).match(/^\[\[([^\]|\n]+)(?:\|([^\]\n]+))?\]\]/);
    if (m) {
      if (!silent) { const t = state.push("term_ref", "", 0); t.meta = { key: m[1].trim(), label: (m[2] || m[1]).trim() }; }
      state.pos += m[0].length; return true;
    }
    return false;
  });
}

// 렌더러 공용 상태는 env 로 넘김
export function createRenderer() {
  const md = new MarkdownIt({ html: true, linkify: false, typographer: false });
  md.use(containerPlugin).use(inlinePlugin);
  md.core.ruler.push("adpost", (state) => postProcess(state.tokens, state.env));
  const r = md.renderer.rules;

  r.heading_open = (tokens, i, opt, env) => {
    const t = tokens[i];
    const lvl = +t.tag.slice(1);
    if (!t.meta || !t.meta.sid) return `<${t.tag}>`;
    return `<${t.tag} id="${escapeHtml(env.page.id + "--" + t.meta.sid)}"${lvl <= 3 ? ` data-sid="${escapeHtml(t.meta.sid)}"` : ""} data-label="${escapeHtml(t.meta.text)}">`;
  };
  r.heading_close = (tokens, i, opt, env) => {
    const open = tokens[i - 2];
    const sid = open && open.meta && open.meta.sid;
    const hash = sid ? `<a class="hash" href="#/${escapeHtml(env.page.id)}/${escapeHtml(sid)}" aria-label="${escapeHtml(env.strings.headingLink)}">#</a>` : "";
    return `${hash}</${tokens[i].tag}>\n`;
  };
  r.paragraph_open = (tokens, i) => (tokens[i].meta && tokens[i].meta.lead ? '<p class="lead">' : "<p>");
  r.ordered_list_open = (tokens, i) => {
    const t = tokens[i];
    const start = t.attrGet("start");
    const cls = t.meta && t.meta.anno ? `anno-list" data-fig="${escapeHtml(t.meta.anno)}` : "steps";
    return `<ol class="${cls}"${start && start !== "1" ? ` start="${start}" style="counter-reset:s ${+start - 1}"` : ""}>\n`;
  };
  // 영역 설명 항목은 번호 원 + 본문 묶음으로 (JS 없이도 · 인쇄에서도 같은 모양)
  r.list_item_open = (tokens, i, opt, env) => {
    const t = tokens[i];
    const anno = !!(t.meta && t.meta.n);
    (env.liStack = env.liStack || []).push(anno);
    return anno ? `<li data-n="${t.meta.n}"><span class="badge" aria-hidden="true">${t.meta.n}</span><div class="li-body">` : "<li>";
  };
  r.list_item_close = (tokens, i, opt, env) => ((env.liStack || []).pop() ? "</div></li>\n" : "</li>\n");
  r.table_open = () => '<div class="table-wrap"><table>\n';
  r.table_close = () => "</table></div>\n";
  r.blockquote_open = (tokens, i, opt, env) => {
    const c = tokens[i].meta && tokens[i].meta.callout;
    if (!c) return "<blockquote>\n";
    return `<div class="callout ${c}" role="note"><span class="label">${escapeHtml(env.strings.callout[c])}</span>\n`;
  };
  r.blockquote_close = (tokens, i) => (tokens[i].meta && tokens[i].meta.callout ? "</div>\n" : "</blockquote>\n");
  r.nref = (tokens, i, opt, env) => {
    const { n, fig } = tokens[i].meta;
    return `<span class="n-ref" data-n="${n}"${fig ? ` data-fig="${escapeHtml(fig)}"` : ""}>${n}</span>`;
  };
  r.term_ref = (tokens, i, opt, env) => termLink(tokens[i].meta.term, tokens[i].meta.label, env);
  r.adc_open = (tokens, i, opt, env) => env.hooks.containerOpen(tokens[i].meta, env);
  r.adc_close = (tokens, i, opt, env) => env.hooks.containerClose(tokens[i].meta, env);
  r.image = (tokens, i, opt, env) => env.hooks.image(tokens[i], env);
  return md;
}

export function termLink(term, label, env) {
  return `<a class="term" data-term="${escapeHtml(term.id)}" href="#/${escapeHtml(env.glossaryPage || "")}/g-${escapeHtml(term.id)}">${escapeHtml(label)}</a>`;
}

// ── 토큰 후처리: 제목 id · 첫 문단(lead) · 콜아웃 · 번호 목록 · 링크 · 용어 ──
function postProcess(tokens, env) {
  const page = env.page;
  const usedSids = new Set();
  let figStack = [], lastFig = null, figCount = 0, firstBlock = true, headingDepth = 0, cardsDepth = 0;
  const linked = env.linkedTerms;
  // 미리 훑기: 페이지 안 화면 · 도식 목록 ([#n@id] 가 뒤쪽 그림도 가리킬 수 있게)
  env.allFigs = tokens.filter((t) => t.type === "adc_open" && (t.meta.name === "screen" || t.meta.name === "diagram")).map((t) => t.meta);
  env.allFigs.forEach((meta) => { Object.assign(meta, parseArgs(meta.args)); });

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (firstBlock && t.level === 0 && t.type !== "html_block") {
      if (t.type === "paragraph_open") t.meta = { ...(t.meta || {}), lead: true };
      firstBlock = false;
    }
    if (t.type === "heading_open") {
      const lvl = +t.tag.slice(1);
      const inline = tokens[i + 1];
      if (lvl === 1) env.problems.warn(`본문 # 제목은 쓰지 않음(페이지 제목은 frontmatter title) — ## 부터`, t.map);
      let sid = null;
      const last = inline.children[inline.children.length - 1];
      const m = last && last.type === "text" && last.content.match(/\s*\{#([a-z0-9][a-z0-9-]*)\}\s*$/);
      if (m) { last.content = last.content.slice(0, -m[0].length); sid = m[1]; }
      const text = inline.children.map((c) => (c.type === "text" || c.type === "code_inline" ? c.content : "")).join("").trim();
      if (!sid) {
        const base = slugify(text);
        sid = base; let k = 2;
        while (usedSids.has(sid)) sid = `${base}-${k++}`;
      } else if (usedSids.has(sid)) env.problems.error(`제목 id 중복 "${sid}"`, t.map);
      usedSids.add(sid);
      t.meta = { ...(t.meta || {}), sid, text, level: lvl };
      env.headings.push({ level: lvl, sid, text });
      headingDepth++;
    }
    if (t.type === "heading_close") headingDepth--;

    if (t.type === "adc_open") {
      const { name, args, closed } = t.meta;
      if (!CONTAINERS.has(name)) env.problems.error(`알 수 없는 블록 ::: ${name}`, t.map);
      if (!closed) env.problems.error(`::: ${name} 블록이 ::: 로 닫히지 않음`, t.map);
      if (name === "screen" || name === "diagram") {
        const figId = `${page.id}-f${++figCount}`;
        Object.assign(t.meta, { figId });   // 닫는 토큰과 같은 객체를 공유하므로 제자리 수정 (id · caption 은 미리 훑기에서)
        figStack.push(t.meta); lastFig = t.meta;
        // 안의 첫 번호 목록 = 영역 설명
        let depth = 0, items = 0;
        for (let j = i + 1; j < tokens.length; j++) {
          const u = tokens[j];
          if (u.type === "adc_close" && u.meta === t.meta) break;
          if (u.type === "ordered_list_open" || u.type === "bullet_list_open") depth++;
          if (u.type === "ordered_list_close" || u.type === "bullet_list_close") depth--;
          if (u.type === "ordered_list_open" && depth === 1) u.meta = { ...(u.meta || {}), anno: figId };
          if (u.type === "list_item_open" && depth === 1) {
            items++;
            const n = +(u.info || items);
            u.meta = { ...(u.meta || {}), n };
          }
        }
        t.meta.items = items;
      }
    }
    if (t.type === "adc_close" && (t.meta.name === "screen" || t.meta.name === "diagram")) figStack.pop();
    if (t.type === "adc_open" && t.meta.name === "cards") cardsDepth++;
    if (t.type === "adc_close" && t.meta.name === "cards") cardsDepth--;
    // 카드: "[제목](id) — 설명" → 제목 링크 뒤 대시를 떼고 설명을 따로 묶음
    if (cardsDepth > 0 && t.type === "inline" && t.children) {
      const k = t.children.findIndex((c) => c.type === "link_close");
      const nx = k >= 0 ? t.children[k + 1] : null;
      if (nx && nx.type === "text") {
        nx.content = nx.content.replace(/^\s*[—–:-]\s*/, "");
        const open = new nx.constructor("html_inline", "", 0); open.content = '<span class="card-desc">';
        const close = new nx.constructor("html_inline", "", 0); close.content = "</span>";
        t.children.splice(k + 1, 0, open); t.children.push(close);
      }
    }

    if (t.type === "blockquote_open") {
      const inline = tokens[i + 2];
      if (tokens[i + 1] && tokens[i + 1].type === "paragraph_open" && inline && inline.type === "inline") {
        const m = inline.content.match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]/i);
        if (m) {
          const type = CALLOUT[m[1].toUpperCase()];
          t.meta = { ...(t.meta || {}), callout: type };
          for (let j = i + 1; j < tokens.length; j++) if (tokens[j].type === "blockquote_close" && tokens[j].level === t.level) { tokens[j].meta = { callout: type }; break; }
          const first = inline.children[0];
          if (first && first.type === "text") {
            first.content = first.content.replace(/^\[![A-Za-z]+\]\s*/, "");
            if (!first.content && inline.children[1] && inline.children[1].type === "softbreak") inline.children.splice(0, 2);
          }
        }
      }
    }

    if (t.type === "inline" && t.children) {
      processInline(t, env, { lastFig, inHeading: headingDepth > 0, linked });
    }
  }
}

function processInline(token, env, { lastFig, inHeading, linked }) {
  const out = [];
  let linkDepth = 0;
  for (const c of token.children) {
    if (c.type === "link_open") { linkDepth++; rewriteLink(c, env, token.map); }
    if (c.type === "link_close") linkDepth--;
    if (c.type === "nref") {
      let fig = lastFig;
      if (c.meta.target) {
        fig = (env.allFigs || []).find((f) => f.id === c.meta.target);
        if (!fig) env.problems.error(`[#${c.meta.n}@${c.meta.target}] — 이 페이지에 그 화면 · 도식 없음`, token.map);
      } else if (!lastFig) env.problems.error(`[#${c.meta.n}] 앞에 화면 · 도식 블록 없음`, token.map);
      else if ((env.allFigs || []).length > 1 && !env.warnedAmbiguous) {
        env.warnedAmbiguous = true;
        env.problems.warn(`화면 · 도식이 여러 개인 페이지 — [#${c.meta.n}] 은 바로 앞 그림(${lastFig.id})을 가리킴. 다른 그림이면 [#n@<id>]`, token.map);
      }
      if (fig) {
        if (!fig.figId) fig.figId = `${env.page.id}-f${env.allFigs.indexOf(fig) + 1}`;
        c.meta.fig = fig.figId;
        env.nrefs.push({ n: c.meta.n, fig, map: token.map });
      }
    }
    if (c.type === "term_ref") {
      const term = env.findTerm(c.meta.key);
      if (!term) {
        env.problems.error(`[[${c.meta.key}]] — 용어 사전에 없음${env.kind === "manual" ? " (개발 용어는 설명서에 쓸 수 없음)" : ""}`, token.map);
        c.type = "text"; c.content = c.meta.label;
      } else { c.meta.term = term; linked.add(term.id); env.usedTerms.add(term.id); }
    }
    if (c.type === "text" && !inHeading && linkDepth === 0 && env.autoTerms && env.autoTerms.length) {
      out.push(...autoLink(c, env, linked));
      continue;
    }
    out.push(c);
  }
  token.children = out;
}

// 텍스트 조각에서 아직 연결 안 된 용어의 첫 등장을 링크로
function autoLink(textToken, env, linked) {
  const pieces = [];
  let rest = textToken.content;
  const Token = textToken.constructor;
  for (;;) {
    let best = null;
    for (const at of env.autoTerms) {
      if (linked.has(at.id)) continue;
      at.re.lastIndex = 0;
      const m = at.re.exec(rest);
      if (m && (!best || m.index < best.index || (m.index === best.index && m[0].length > best.len))) best = { index: m.index, len: m[0].length, term: at.term, text: m[0] };
    }
    if (!best) break;
    if (best.index > 0) { const t = new Token("text", "", 0); t.content = rest.slice(0, best.index); pieces.push(t); }
    const h = new Token("html_inline", "", 0);
    h.content = termLink(best.term, best.text, env);
    pieces.push(h);
    linked.add(best.term.id); env.usedTerms.add(best.term.id);
    rest = rest.slice(best.index + best.len);
  }
  if (rest || !pieces.length) { const t = new Token("text", "", 0); t.content = rest; pieces.push(t); }
  return pieces;
}

export function buildAutoTerms(terms) {
  const out = [];
  for (const term of terms) {
    if (term.auto === false) continue;
    for (const name of [term.term, ...(term.aliases || [])]) {
      if (!name || name.length < 2) continue;
      const esc = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const latin = /^[\x00-\x7f]+$/.test(name);
      // 한글은 조사가 붙으므로 뒤 경계를 보지 않음. 영문은 단어 경계
      const re = latin ? new RegExp(`(?<![A-Za-z0-9_])${esc}(?![A-Za-z0-9_])`, "gi") : new RegExp(`(?<![가-힣A-Za-z0-9])${esc}`, "g");
      out.push({ id: term.id, term, re, len: name.length });
    }
  }
  return out.sort((a, b) => b.len - a.len);
}

// 링크 주소 해석 — 검사는 전체 페이지를 다 읽은 뒤(validateLinks)에서
function rewriteLink(tok, env, map) {
  const href = tok.attrGet("href") || "";
  if (/^(https?:|mailto:|tel:)/i.test(href)) {
    tok.attrSet("target", "_blank"); tok.attrSet("rel", "noopener");
    if (env.kind === "manual" && /^https?:/i.test(href)) env.externalLinks.push({ href, map });
    return;
  }
  let m = href.match(/^(manual|handover):([a-z0-9-]*)(?:#([^\s]+))?$/);
  if (m) {
    const [, book, id, h] = m;
    if (book === env.kind) { tok.attrSet("href", `#/${id}${h ? "/" + h : ""}`); env.links.push({ id, h, map }); return; }
    if (env.kind === "manual") { env.problems.error(`설명서에서 ${book} 문서로 링크할 수 없음 — 고객 전달물에 내부 문서 경로가 새지 않게 함 (${href})`, map); return; }
    tok.attrSet("href", `${env.manualLink}#/${id}${h ? "/" + h : ""}`);
    tok.attrSet("class", "xbook"); tok.attrSet("data-label", env.xbookLabel);
    env.crossLinks.push({ id, h, map });
    return;
  }
  m = href.match(/^#([^\s/]+)$/);
  if (m) { tok.attrSet("href", `#/${env.page.id}/${m[1]}`); env.links.push({ id: env.page.id, h: m[1], map }); return; }
  m = href.match(/^([a-z0-9][a-z0-9-]*)(?:#([^\s]+))?$/);
  if (m) { tok.attrSet("href", `#/${m[1]}${m[2] ? "/" + m[2] : ""}`); env.links.push({ id: m[1], h: m[2], map }); return; }
  env.problems.error(`링크 주소 형식: 페이지 id(예: backup#restore) · #제목 · manual:id · http(s) 중 하나 — "${href}"`, map);
}
