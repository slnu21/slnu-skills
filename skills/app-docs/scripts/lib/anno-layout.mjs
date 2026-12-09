// 화면 캡처 위 번호 상자 배치 계산 — 좌표는 모두 이미지 실제 픽셀 기준.
//   normalizeBox : 너무 작은 상자를 최소 크기로 넓히고 이미지 안으로 맞춤
//   placeBadges  : 번호 원 위치를 고름 — 다른 번호 원과 겹치지 않게, 다른 상자를 되도록 가리지 않게

export const DEFAULTS = { radius: 19, minSize: 28, gap: 4, margin: 2 };

// 번호 원 후보 위치 (선호 순서). 상자 모서리 → 변 가운데
const CANDIDATES = ["tl", "tr", "bl", "br", "lm", "rm", "tm", "bm"];

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

export function normalizeBox(box, img, opt = {}) {
  const { minSize } = { ...DEFAULTS, ...opt };
  let { x, y, w, h } = box;
  if (w < minSize) { x -= (minSize - w) / 2; w = minSize; }
  if (h < minSize) { y -= (minSize - h) / 2; h = minSize; }
  if (img) {
    w = Math.min(w, img.w); h = Math.min(h, img.h);
    x = clamp(x, 0, img.w - w); y = clamp(y, 0, img.h - h);
  }
  return { ...box, x: round(x), y: round(y), w: round(w), h: round(h) };
}

function round(v) { return Math.round(v * 10) / 10; }

// out: 원 중심을 상자 바깥쪽으로 밀어내는 거리 — 원이 상자 안 글자를 덜 가리게(자리가 없으면 placeBadges 가 안으로 당김)
export function anchorPoint(box, at, out = 0) {
  const L = box.x - out, R = box.x + box.w + out, T = box.y - out, B = box.y + box.h + out, CX = box.x + box.w / 2, CY = box.y + box.h / 2;
  switch (at) {
    case "tl": return [L, T];
    case "tr": return [R, T];
    case "bl": return [L, B];
    case "br": return [R, B];
    case "lm": return [L, CY];
    case "rm": return [R, CY];
    case "tm": return [CX, T];
    case "bm": return [CX, B];
    default: throw new Error("알 수 없는 번호 위치: " + at);
  }
}

// 원과 사각형의 겹침 (사각형 테두리 두께만큼 여유)
function circleHitsRect(cx, cy, r, rect, pad) {
  const nx = clamp(cx, rect.x - pad, rect.x + rect.w + pad);
  const ny = clamp(cy, rect.y - pad, rect.y + rect.h + pad);
  const dx = cx - nx, dy = cy - ny;
  return dx * dx + dy * dy < r * r;
}

function circlesHit(a, b, r, gap) {
  const dx = a[0] - b[0], dy = a[1] - b[1], d = 2 * r + gap;
  return dx * dx + dy * dy < d * d;
}

// boxes: [{ n, x, y, w, h, at? }]  img: { w, h }
// 반환: [{ n, cx, cy, at }] — boxes 순서 그대로. at 이 지정된 상자는 그 위치를 그대로 씀
export function placeBadges(boxes, img, opt = {}) {
  const { radius: r, gap, margin } = { ...DEFAULTS, ...opt };
  const placed = [];
  const result = [];
  boxes.forEach((box, i) => {
    const order = box.at ? [box.at] : CANDIDATES;
    let best = null;
    order.forEach((at, pref) => {
      const [ax, ay] = anchorPoint(box, at, Math.round(r * 0.45));
      const cx = img ? clamp(ax, r + margin, img.w - r - margin) : ax;
      const cy = img ? clamp(ay, r + margin, img.h - r - margin) : ay;
      let score = pref * 0.5;
      if (cx !== ax || cy !== ay) score += 1 + (Math.abs(cx - ax) + Math.abs(cy - ay)) / r;
      for (const p of placed) if (circlesHit([cx, cy], [p.cx, p.cy], r, gap)) score += 1000;
      boxes.forEach((other, j) => { if (j !== i && circleHitsRect(cx, cy, r, other, 2)) score += 20; });
      if (!best || score < best.score) best = { n: box.n, cx: round(cx), cy: round(cy), at, score };
    });
    placed.push(best);
    result.push({ n: best.n, cx: best.cx, cy: best.cy, at: best.at });
  });
  return result;
}
