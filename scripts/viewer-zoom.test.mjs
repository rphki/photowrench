import test from "node:test";
import assert from "node:assert/strict";
import { layout, nextScale, pinch, scrollPixels } from "../src/lib/viewerZoom.js";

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

test("pinch keeps the image point under the pointer and keyboard steps continue", () => {
  const before = layout(photo, screen, 1, { x: 0.4, y: 0.6 });
  const result = pinch(before, 1.25, 250, -150);
  const after = layout(photo, screen, result.scale, result.center);
  assert.equal(after.scale, 1.25);
  assert.equal(nextScale(after.scale, true), 1.5);
  assert.equal((800 - after.x.offset) / after.x.size, (800 - before.x.offset) / before.x.size);
  assert.equal((200 - after.y.offset) / after.y.size, (200 - before.y.offset) / before.y.size);
  const back = pinch(after, 0.8, 250, -150);
  assert.deepEqual(layout(photo, screen, back.scale, back.center), before);
});

test("pinch respects zoom limits, centered fitting axes and unusual fit scales", () => {
  const frame = layout(photo, screen, 1, center);
  assert.equal(pinch(frame, 10, 0, 0).scale, 8);
  const small = pinch(frame, 0.01, 500, -300);
  assert.equal(small.scale, 0.05);
  const fitted = layout(photo, screen, small.scale, small.center);
  assert.equal(fitted.x.center, 0.5);
  assert.equal(fitted.y.center, 0.5);
  const tiny = layout({ width: 10, height: 10 }, screen, null, center);
  assert.equal(pinch(tiny, 0.9, 0, 0).scale, tiny.scale * 0.9);
});

test("scroll retains diagonal subpixel motion and converts lines and pages", () => {
  const delta = (deltaMode) => scrollPixels({ deltaMode, deltaX: -0.5, deltaY: 1.25 }, 800, 600);
  assert.deepEqual(delta(0), { x: -0.5, y: 1.25 });
  assert.deepEqual(delta(1), { x: -8, y: 20 });
  assert.deepEqual(delta(2), { x: -400, y: 750 });
});
