import test from "node:test";
import assert from "node:assert/strict";
import { overlaps } from "../app/geometry.mjs";
const box = {x:0,y:0,width:2000,depth:200,rotation:45};
test("parallel rotated furniture can have intersecting bounds without colliding", () => {
  assert.equal(overlaps(box,{...box,x:-300,y:300}),false);
  assert.equal(overlaps(box,{...box,x:-50,y:50}),true);
});
test("touching, separation, containment and clearance are distinct", () => {
  const a = {...box,width:1000,depth:1000,rotation:0};
  assert.equal(overlaps(a,{...a,x:1000}),false);
  assert.equal(overlaps(a,{...a,width:50,depth:50,rotation:37}),true);
  const b = {...a,x:1500};
  assert.equal(overlaps(a,b),false);
  assert.equal(overlaps(a,b,600),true);
  assert.equal(overlaps(a,b,400),false);
});
