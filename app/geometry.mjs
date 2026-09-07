/** @typedef {{x:number,y:number,width:number,depth:number,rotation:number}} Box */
/** @param {Box} box @param {number} padding */
export function corners(box, padding = 0) {
  const angle = box.rotation * Math.PI / 180;
  const c = Math.cos(angle), s = Math.sin(angle);
  const w = box.width / 2 + padding, h = box.depth / 2 + padding;
  return [[-w,-h],[w,-h],[w,h],[-w,h]].map(([x,y]) => ({
    x: box.x + x*c-y*s, y: box.y+x*s+y*c,
  }));
}
/** Separating-axis test; touching edges are not an overlap.
 * @param {Box} a @param {Box} b @param {number} paddingA @param {number} paddingB */
export function overlaps(a, b, paddingA = 0, paddingB = 0) {
  const pa = corners(a, paddingA), pb = corners(b, paddingB);
  for (const poly of [pa,pb]) {
    for (let i=0;i<2;i++) {
      const edge = {x:poly[i+1].x-poly[i].x,y:poly[i+1].y-poly[i].y};
      const axis = {x:-edge.y,y:edge.x};
      const aa = pa.map(p=>p.x*axis.x+p.y*axis.y);
      const bb = pb.map(p=>p.x*axis.x+p.y*axis.y);
      if (Math.max(...aa) <= Math.min(...bb)+1e-7 || Math.max(...bb) <= Math.min(...aa)+1e-7) return false;
    }
  }
  return true;
}
