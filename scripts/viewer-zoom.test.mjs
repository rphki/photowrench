import test from "node:test";
import assert from "node:assert/strict";
import { layout, nextScale } from "../src/lib/viewerZoom.js";

const photo = { width: 4000, height: 3000 };
const screen = { width: 1100, height: 700, dpr: 2 };
const center = { x: 0.5, y: 0.5 };

test("fit follows each viewport and zoom steps start at the actual fit ratio", () => {
  const fit = layout(photo, screen, null, center);
  assert.equal(fit.y.size, 700);
  assert.equal(fit.y.movable, false);
  assert.equal(nextScale(fit.scale, true), 0.5);
  assert.equal(nextScale(fit.scale, false), 1 / 3);
  assert.equal(nextScale(1, true), 1.5);
  assert.equal(nextScale(8, true), 8);
  assert.equal(nextScale(0.05, false), 0.05);
  assert.equal(layout(photo, { ...screen, width: 500 }, null, center).x.size, 500);
});

test("actual size uses physical pixels, including fractional display scaling", () => {
  for (const dpr of [1, 1.25, 2]) {
    const { x, y } = layout(photo, { ...screen, dpr }, 1, { x: 0.44222, y: 0.5 });
    assert.equal(x.size * dpr, 4000);
    assert.equal(y.size * dpr, 3000);
    assert.ok(Number.isInteger(x.offset * dpr));
  }
});

test("pan stops at edges and preserves relative position across different images", () => {
  const extreme = layout(photo, screen, 1, { x: -1, y: 2 });
  assert.equal(extreme.x.offset, 0);
  assert.equal(extreme.y.offset, -800);
  const position = { x: 0.35, y: 0.65 };
  const larger = layout({ width: 6000, height: 4000 }, screen, 1, position);
  assert.equal(larger.x.center, position.x);
  assert.equal(larger.y.center, position.y);
  const small = layout({ width: 500, height: 400 }, screen, 1, position);
  assert.equal(small.x.center, 0.5);
  assert.equal(small.y.movable, false);
});
