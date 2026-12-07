/** @typedef {{x:number,y:number,width:number,depth:number,rotation:number,layer?:string,category?:string,instanceId?:string}} Box */

/**
 * Returns true when an item belongs to the floor layer (e.g. rugs).
 * @param {Partial<Box>|null|undefined} item
 */
export function isFloorLayer(item) {
  return item?.layer === "floor" || item?.category === "Rugs";
}

/** @param {Box} box @param {number} padding */
export function corners(box, padding = 0) {
  const angle = (box.rotation * Math.PI) / 180;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const w = box.width / 2 + padding;
  const h = box.depth / 2 + padding;
  return [
    [-w, -h],
    [w, -h],
    [w, h],
    [-w, h],
  ].map(([x, y]) => ({
    x: box.x + x * c - y * s,
    y: box.y + x * s + y * c,
  }));
}

/**
 * Axis-aligned bounding box of a rotated box in millimetres.
 * @param {Box} box
 */
export function rotatedBounds(box) {
  const radians = (box.rotation * Math.PI) / 180;
  const width = Math.abs(box.width * Math.cos(radians)) + Math.abs(box.depth * Math.sin(radians));
  const height = Math.abs(box.width * Math.sin(radians)) + Math.abs(box.depth * Math.cos(radians));
  return {
    left: box.x - width / 2,
    right: box.x + width / 2,
    top: box.y - height / 2,
    bottom: box.y + height / 2,
    width,
    height,
    cx: box.x,
    cy: box.y,
  };
}

/** Separating-axis test; touching edges are not an overlap.
 * @param {Box} a @param {Box} b @param {number} paddingA @param {number} paddingB */
export function overlaps(a, b, paddingA = 0, paddingB = 0) {
  const pa = corners(a, paddingA);
  const pb = corners(b, paddingB);
  for (const poly of [pa, pb]) {
    for (let i = 0; i < 2; i++) {
      const edge = { x: poly[i + 1].x - poly[i].x, y: poly[i + 1].y - poly[i].y };
      const axis = { x: -edge.y, y: edge.x };
      const aa = pa.map((p) => p.x * axis.x + p.y * axis.y);
      const bb = pb.map((p) => p.x * axis.x + p.y * axis.y);
      if (Math.max(...aa) <= Math.min(...bb) + 1e-7 || Math.max(...bb) <= Math.min(...aa) + 1e-7) {
        return false;
      }
    }
  }
  return true;
}

/**
 * Computes alignment hairlines and nearest orthogonal edge-to-edge gap callouts while dragging.
 * Floor-layer items are ignored when dragging solid furniture.
 * @param {Box} activeBox
 * @param {Box[]} otherBoxes
 * @param {number} thresholdMm
 */
export function computeAlignmentGuides(activeBox, otherBoxes, thresholdMm = 60) {
  const activeIsFloor = isFloorLayer(activeBox);
  const ab = rotatedBounds(activeBox);
  const candidates = otherBoxes.filter((other) => {
    if (other === activeBox) return false;
    if (activeBox.instanceId && other.instanceId === activeBox.instanceId) return false;
    return activeIsFloor ? true : !isFloorLayer(other);
  });

  let bestV = null;
  let bestVDiff = thresholdMm + 1;
  let bestH = null;
  let bestHDiff = thresholdMm + 1;

  let minHGap = null;
  let minVGap = null;

  for (const other of candidates) {
    const ob = rotatedBounds(other);

    for (const aX of [ab.cx, ab.left, ab.right]) {
      for (const bX of [ob.cx, ob.left, ob.right]) {
        const diff = Math.abs(aX - bX);
        if (diff <= thresholdMm && diff < bestVDiff) {
          bestVDiff = diff;
          bestV = {
            orientation: "v",
            pos: bX,
            start: Math.min(ab.top, ob.top) - 250,
            end: Math.max(ab.bottom, ob.bottom) + 250,
          };
        }
      }
    }

    for (const aY of [ab.cy, ab.top, ab.bottom]) {
      for (const bY of [ob.cy, ob.top, ob.bottom]) {
        const diff = Math.abs(aY - bY);
        if (diff <= thresholdMm && diff < bestHDiff) {
          bestHDiff = diff;
          bestH = {
            orientation: "h",
            pos: bY,
            start: Math.min(ab.left, ob.left) - 250,
            end: Math.max(ab.right, ob.right) + 250,
          };
        }
      }
    }

    if (!isFloorLayer(other)) {
      const overlapYTop = Math.max(ab.top, ob.top);
      const overlapYBottom = Math.min(ab.bottom, ob.bottom);
      if (overlapYBottom > overlapYTop) {
        const gapRight = ob.left - ab.right;
        const gapLeft = ab.left - ob.right;
        const hGap = gapRight >= 50 ? { gap: gapRight, x1: ab.right, x2: ob.left }
          : gapLeft >= 50 ? { gap: gapLeft, x1: ob.right, x2: ab.left }
          : null;
        if (hGap && hGap.gap <= 3500 && (!minHGap || hGap.gap < minHGap.distanceMm)) {
          const midY = (overlapYTop + overlapYBottom) / 2;
          minHGap = {
            x1: hGap.x1,
            y1: midY,
            x2: hGap.x2,
            y2: midY,
            distanceMm: Math.round(hGap.gap),
          };
        }
      }

      const overlapXLeft = Math.max(ab.left, ob.left);
      const overlapXRight = Math.min(ab.right, ob.right);
      if (overlapXRight > overlapXLeft) {
        const gapBottom = ob.top - ab.bottom;
        const gapTop = ab.top - ob.bottom;
        const vGap = gapBottom >= 50 ? { gap: gapBottom, y1: ab.bottom, y2: ob.top }
          : gapTop >= 50 ? { gap: gapTop, y1: ob.bottom, y2: ab.top }
          : null;
        if (vGap && vGap.gap <= 3500 && (!minVGap || vGap.gap < minVGap.distanceMm)) {
          const midX = (overlapXLeft + overlapXRight) / 2;
          minVGap = {
            x1: midX,
            y1: vGap.y1,
            x2: midX,
            y2: vGap.y2,
            distanceMm: Math.round(vGap.gap),
          };
        }
      }
    }
  }

  const guides = [bestV, bestH].filter(Boolean);
  const gaps = [minHGap, minVGap].filter(Boolean);
  return { guides, gaps };
}

/**
 * Returns true when an item represents a dining table eligible for surround chairs.
 * @param {Partial<Box & {id?:string,label?:string}>|null|undefined} item
 */
export function isDiningTable(item) {
  if (!item || isFloorLayer(item)) return false;
  const text = `${item.id ?? ""} ${item.label ?? ""} ${item.category ?? ""}`.toLowerCase();
  if (["chair", "bench", "buffet", "coffee", "side", "island"].some((word) => text.includes(word))) {
    return false;
  }
  return text.includes("dining") || text.includes("lisabo");
}

/**
 * Recommends a default dining chair count based on the table's longest side in millimetres.
 * @param {number} width
 * @param {number} depth
 */
export function defaultDiningChairCount(width, depth) {
  const longSide = Math.max(width, depth);
  if (longSide < 1550) return 4;
  if (longSide <= 2150) return 6;
  if (longSide <= 2550) return 8;
  return 10;
}

/**
 * Computes chair positions in the dining table's local coordinate frame (millimetres).
 * @param {number} width
 * @param {number} depth
 * @param {number} count
 * @param {"tucked"|"pulled"} stance
 */
export function computeDiningChairs(width, depth, count = 6, stance = "tucked") {
  const w = Math.max(50, width);
  const d = Math.max(50, depth);
  const chairW = 450;
  const chairD = 440;
  const edgeOffset = stance === "pulled" ? 360 : 100;
  const longIsX = w >= d;
  const L = longIsX ? w : d;
  const S = longIsX ? d : w;
  const endChairs = count >= 8 ? 2 : 0;
  const perSide = Math.max(1, Math.floor((count - endChairs) / 2));
  const chairs = [];

  for (let i = 0; i < perSide; i += 1) {
    const pos = -L / 2 + (L / perSide) * (i + 0.5);
    if (longIsX) {
      chairs.push({ cx: pos, cy: -(S / 2 + edgeOffset), angle: 0, width: chairW, depth: chairD });
      chairs.push({ cx: pos, cy: S / 2 + edgeOffset, angle: 180, width: chairW, depth: chairD });
    } else {
      chairs.push({ cx: -(S / 2 + edgeOffset), cy: pos, angle: 270, width: chairW, depth: chairD });
      chairs.push({ cx: S / 2 + edgeOffset, cy: pos, angle: 90, width: chairW, depth: chairD });
    }
  }

  if (endChairs === 2) {
    if (longIsX) {
      chairs.push({ cx: -(L / 2 + edgeOffset), cy: 0, angle: 270, width: chairW, depth: chairD });
      chairs.push({ cx: L / 2 + edgeOffset, cy: 0, angle: 90, width: chairW, depth: chairD });
    } else {
      chairs.push({ cx: 0, cy: -(L / 2 + edgeOffset), angle: 0, width: chairW, depth: chairD });
      chairs.push({ cx: 0, cy: L / 2 + edgeOffset, angle: 180, width: chairW, depth: chairD });
    }
  }

  return chairs;
}
