import test from "node:test";
import assert from "node:assert/strict";
import { normalizeBox, placeBadges, anchorPoint, DEFAULTS } from "../../skills/app-docs/scripts/lib/anno-layout.mjs";

const IMG = { w: 1280, h: 760 };
const R = DEFAULTS.radius;

function dist(a, b) { return Math.hypot(a.cx - b.cx, a.cy - b.cy); }

test("작은 상자는 최소 크기로 넓히고 가운데 유지", () => {
  const b = normalizeBox({ n: 1, x: 100, y: 100, w: 10, h: 8 }, IMG);
  assert.equal(b.w, DEFAULTS.minSize);
  assert.equal(b.h, DEFAULTS.minSize);
  assert.equal(b.x + b.w / 2, 105);
  assert.equal(b.y + b.h / 2, 104);
});

test("이미지 밖으로 나간 상자는 안으로 맞춤", () => {
  const b = normalizeBox({ n: 1, x: 1270, y: -5, w: 40, h: 20 }, IMG);
  assert.equal(b.x, 1240);
  assert.equal(b.y, 0);
});

test("겹치지 않는 상자는 첫 후보(왼쪽 위), 원은 모서리에서 바깥쪽으로 조금", () => {
  const p = placeBadges([{ n: 1, x: 300, y: 300, w: 200, h: 100 }], IMG);
  const o = Math.round(R * 0.45);
  assert.deepEqual([p[0].cx, p[0].cy, p[0].at], [300 - o, 300 - o, "tl"]);
});

test("이미지 가장자리에서는 원이 잘리지 않게 안쪽으로", () => {
  const p = placeBadges([{ n: 1, x: 0, y: 0, w: 200, h: 100 }], IMG);
  assert.ok(p[0].cx >= R && p[0].cy >= R);
});

test("목업 사례: 번호 원끼리 겹치지 않음", () => {
  // 목업 「할 일 목록」의 상자 — 3번(탭)과 4번(카드)이 바짝 붙어 있음
  const boxes = [
    { n: 1, x: 8, y: 112, w: 216, h: 196 },
    { n: 2, x: 248, y: 44, w: 436, h: 48 },
    { n: 3, x: 248, y: 158, w: 300, h: 46 },
    { n: 4, x: 248, y: 208, w: 340, h: 168 },
    { n: 5, x: 1092, y: 44, w: 172, h: 48 }
  ];
  const p = placeBadges(boxes, IMG);
  for (let i = 0; i < p.length; i++)
    for (let j = i + 1; j < p.length; j++)
      assert.ok(dist(p[i], p[j]) >= 2 * R, `번호 ${p[i].n} · ${p[j].n} 겹침`);
  assert.equal(p.length, 5);
  assert.deepEqual(p.map((x) => x.n), [1, 2, 3, 4, 5]);
});

test("지정한 위치(at)는 그대로 따름", () => {
  const p = placeBadges([{ n: 1, x: 300, y: 300, w: 200, h: 100, at: "br" }], IMG);
  const o = Math.round(R * 0.45);
  assert.deepEqual([p[0].cx, p[0].cy, p[0].at], [500 + o, 400 + o, "br"]);
});

test("같은 자리에 겹친 두 상자도 원은 따로", () => {
  const box = { x: 400, y: 400, w: 120, h: 60 };
  const p = placeBadges([{ n: 1, ...box }, { n: 2, ...box }], IMG);
  assert.ok(dist(p[0], p[1]) >= 2 * R);
});

test("기준점 계산", () => {
  const b = { x: 10, y: 20, w: 100, h: 50 };
  assert.deepEqual(anchorPoint(b, "br"), [110, 70]);
  assert.deepEqual(anchorPoint(b, "tm"), [60, 20]);
  assert.throws(() => anchorPoint(b, "zz"));
});
