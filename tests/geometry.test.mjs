import test from "node:test";
import assert from "node:assert/strict";
import {
  computeAlignmentGuides,
  computeDiningChairs,
  defaultDiningChairCount,
  isDiningTable,
  isFloorLayer,
  overlaps,
  rotatedBounds,
} from "../app/geometry.mjs";

const box = { x: 0, y: 0, width: 2000, depth: 200, rotation: 45 };

test("parallel rotated furniture can have intersecting bounds without colliding", () => {
  assert.equal(overlaps(box, { ...box, x: -300, y: 300 }), false);
  assert.equal(overlaps(box, { ...box, x: -50, y: 50 }), true);
});

test("touching, separation, containment and clearance are distinct", () => {
  const a = { ...box, width: 1000, depth: 1000, rotation: 0 };
  assert.equal(overlaps(a, { ...a, x: 1000 }), false);
  assert.equal(overlaps(a, { ...a, width: 50, depth: 50, rotation: 37 }), true);
  const b = { ...a, x: 1500 };
  assert.equal(overlaps(a, b), false);
  assert.equal(overlaps(a, b, 600), true);
  assert.equal(overlaps(a, b, 400), false);
});

test("identifies floor-layer rugs vs solid furniture", () => {
  assert.equal(isFloorLayer({ layer: "floor", category: "Rugs" }), true);
  assert.equal(isFloorLayer({ category: "Rugs" }), true);
  assert.equal(isFloorLayer({ layer: "furniture", category: "Tables" }), false);
  assert.equal(isFloorLayer(null), false);
});

test("computes rotated axis-aligned bounds", () => {
  const bounds = rotatedBounds({ x: 1000, y: 2000, width: 2000, depth: 1000, rotation: 90 });
  assert.equal(Math.round(bounds.width), 1000);
  assert.equal(Math.round(bounds.height), 2000);
  assert.equal(Math.round(bounds.left), 500);
  assert.equal(Math.round(bounds.right), 1500);
});

test("computes alignment guides and nearest orthogonal edge gaps", () => {
  const active = { instanceId: "a", x: 1020, y: 1000, width: 1000, depth: 600, rotation: 0 };
  const neighbor = { instanceId: "b", x: 1000, y: 2000, width: 1000, depth: 600, rotation: 0 };
  const rugUnderneath = { instanceId: "rug", x: 1000, y: 1500, width: 3000, depth: 2000, rotation: 0, layer: "floor", category: "Rugs" };

  const result = computeAlignmentGuides(active, [active, neighbor, rugUnderneath], 60);
  assert.equal(result.guides.some((g) => g.orientation === "v" && g.pos === 1000), true);
  assert.equal(result.gaps.length, 1);
  assert.equal(result.gaps[0].distanceMm, 400);
});

test("identifies dining tables vs non-table items", () => {
  assert.equal(isDiningTable({ id: "dining-6", label: "Dining table · 6", category: "Tables" }), true);
  assert.equal(isDiningTable({ id: "lisabo", label: "IKEA LISABO dining table", category: "Dining" }), true);
  assert.equal(isDiningTable({ id: "dining-chair", label: "Dining chair", category: "Dining" }), false);
  assert.equal(isDiningTable({ id: "coffee", label: "Coffee table", category: "Tables" }), false);
  assert.equal(isDiningTable({ id: "island-2500", label: "Island bench", category: "Tables" }), false);
  assert.equal(isDiningTable({ id: "lohals-200x300", label: "IKEA LOHALS rug", category: "Rugs", layer: "floor" }), false);
});

test("chooses default chair count from table length", () => {
  assert.equal(defaultDiningChairCount(1200, 800), 4);
  assert.equal(defaultDiningChairCount(1800, 900), 6);
  assert.equal(defaultDiningChairCount(2200, 850), 8);
  assert.equal(defaultDiningChairCount(2800, 1000), 10);
});

test("computes tucked and pulled-out dining chairs in landscape and portrait", () => {
  assert.equal(computeDiningChairs(1800, 900, 4, "tucked").length, 4);
  assert.equal(computeDiningChairs(1800, 900, 6, "tucked").length, 6);
  assert.equal(computeDiningChairs(2200, 900, 8, "tucked").length, 8);
  assert.equal(computeDiningChairs(2600, 1000, 10, "tucked").length, 10);

  const tucked = computeDiningChairs(1800, 900, 6, "tucked");
  const pulled = computeDiningChairs(1800, 900, 6, "pulled");
  assert.equal(Math.abs(tucked[0].cy) < Math.abs(pulled[0].cy), true);

  const portrait = computeDiningChairs(900, 1800, 8, "tucked");
  assert.equal(portrait.length, 8);
  assert.equal(portrait.some((c) => c.cy === -(1800 / 2 + 100) && c.cx === 0), true);
});
