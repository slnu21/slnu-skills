// 작은 HTML 나무 — app-docs 가 직접 만든 렌더 HTML(markdown-it + 확장)을 문서 모델로 옮길 때 씀.
// 일반 웹 페이지용 파서가 아님: 태그 짝이 맞는 HTML 을 전제로 하고, 짝이 어긋나면 가장 가까운 같은 태그까지 닫음.
// 노드: { tag, attrs: {..}, children: [..] } | { text: "..." }
const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
const RAW = new Set(["script", "style"]);
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", middot: "·", mdash: "—", ndash: "–", hellip: "…", rarr: "→", larr: "←", times: "×", copy: "©" };

export function decodeEntities(s) {
  return String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (m, k) => {
    if (k[0] === "#") {
      const n = k[1] === "x" || k[1] === "X" ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    }
    return ENT[k] !== undefined ? ENT[k] : m;
  });
}

function parseAttrs(s) {
  const attrs = {};
  for (const m of String(s).matchAll(/([^\s"'=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g)) attrs[m[1].toLowerCase()] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? "");
  return attrs;
}

export function parseHtml(html) {
  const root = { tag: "#root", attrs: {}, children: [] };
  const stack = [root];
  const src = String(html ?? "");
  const re = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<!(?:DOCTYPE|doctype)[^>]*>|<\/([a-zA-Z][\w:-]*)\s*>|<([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^'">])*?)(\/?)>/g;
  let last = 0, m;
  const text = (t) => { if (t) stack[stack.length - 1].children.push({ text: decodeEntities(t) }); };
  while ((m = re.exec(src))) {
    text(src.slice(last, m.index));
    last = re.lastIndex;
    if (m[1]) {   // 닫는 태그: 스택에서 같은 이름을 찾아 거기까지 닫음(없으면 무시)
      const name = m[1].toLowerCase();
      for (let i = stack.length - 1; i > 0; i--) if (stack[i].tag === name) { stack.length = i; break; }
    } else if (m[2]) {
      const name = m[2].toLowerCase();
      const node = { tag: name, attrs: parseAttrs(m[3]), children: [] };
      stack[stack.length - 1].children.push(node);
      if (RAW.has(name)) {   // 내용을 그대로 글자로
        const end = src.toLowerCase().indexOf(`</${name}`, last);
        const stop = end < 0 ? src.length : end;
        node.children.push({ text: src.slice(last, stop) });
        const close = src.indexOf(">", stop);
        last = re.lastIndex = close < 0 ? src.length : close + 1;
      } else if (!m[4] && !VOID.has(name)) stack.push(node);
    }
  }
  text(src.slice(last));
  return root;
}

// ── 찾기 도우미 ──
export const hasClass = (n, c) => !!(n && n.attrs && (" " + (n.attrs.class || "") + " ").includes(" " + c + " "));
export const isEl = (n, tag) => !!(n && n.tag && (!tag || n.tag === tag));

export function textOf(n) {
  if (!n) return "";
  if (n.text !== undefined) return n.text;
  if (n.tag === "br") return "\n";
  return (n.children || []).map(textOf).join("");
}

export function find(n, pred) {
  if (!n || !n.children) return null;
  for (const c of n.children) {
    if (c.tag && pred(c)) return c;
    const r = find(c, pred);
    if (r) return r;
  }
  return null;
}

export function findAll(n, pred, out = []) {
  if (!n || !n.children) return out;
  for (const c of n.children) {
    if (c.tag && pred(c)) out.push(c);
    findAll(c, pred, out);
  }
  return out;
}
