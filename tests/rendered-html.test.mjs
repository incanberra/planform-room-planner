import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";

async function render() {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);

  return worker.fetch(
    new Request("http://localhost/", { headers: { accept: "text/html" } }),
    { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } },
    { waitUntil() {}, passThroughOnException() {} },
  );
}

test("server-renders the Planform workspace and requested furniture", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = (await response.text()).replace(/<!--.*?-->/g, "");
  assert.match(html, /<title>Planform — Local furniture planner<\/title>/i);
  assert.match(html, /Your collection/);
  assert.match(html, /Dining table<\/strong><small>2,200 mm × 850 mm/);
  assert.match(html, /Lounge<\/strong><small>2,500 mm × 1,000 mm/);
  assert.match(html, /Island bench<\/strong><small>2,500 mm × 950 mm/);
  assert.match(html, /Calibrate from two points/);
  assert.match(html, /Measure point to point/);
  assert.match(html, /Saved layouts/);
  assert.match(html, /Export backup/);
  assert.match(html, /IKEA LOHALS rug/);
  assert.match(html, /80 × 150/);
  assert.match(html, /133 × 195/);
  assert.match(html, /160 × 230/);
  assert.match(html, /200 × 300/);
  assert.match(html, /Show dining chairs/);
  assert.match(html, />Chairs</);
  assert.doesNotMatch(html, /3-seat sofa|Armchair|Queen bed/);
  assert.doesNotMatch(html, /codex-preview|Your site is taking shape/);
});

test("keeps calibration, rescaling, persistence, and accessibility in the product source", async () => {
  const [page, css] = await Promise.all([
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/globals.css", import.meta.url), "utf8"),
  ]);

  assert.match(page, /normalizedDistance/);
  assert.match(page, /const ratio = nextWidth \/ planWidth/);
  assert.match(page, /x: item\.x \* ratio, y: item\.y \* ratio/);
  assert.match(page, /planform-library-v1/);
  assert.match(page, /Export backup/);
  assert.match(page, /Import backup/);
  assert.match(page, /measurementDistance/);
  assert.match(page, /Math\.hypot\(measurementPoints\[1\]\.x - measurementPoints\[0\]\.x, measurementPoints\[1\]\.y - measurementPoints\[0\]\.y\) \* planWidth/);
  assert.match(page, /className="measurement-overlay"/);
  assert.match(page, /className="floor-layer"/);
  assert.match(page, /isFloorLayer/);
  assert.match(page, /computeDiningChairs/);
  assert.match(page, /removeRetiredItems/);
  assert.doesNotMatch(page, /id: "(?:sofa-3|armchair|queen)"/);
  assert.match(page, /role="button"/);
  assert.match(page, /tabIndex=\{0\}/);
  assert.match(css, /:focus-visible/);
  assert.match(css, /min-height:\s*44px/);

  assert.deepEqual(await readdir(new URL("../app/_sites-preview", import.meta.url)), []);
});

test("draws furniture with absolute jsPDF path coordinates", async () => {
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");

  assert.match(page, /corners\.slice\(1\)\.map/);
  assert.match(page, /c:\s*\[corner\.x,\s*corner\.y\]/);
  assert.match(page, /const availableDrawingHeight = pageHeight - drawingY - margin/);
  assert.match(page, /Math\.min\(availableDrawingWidth \/ planWidth, availableDrawingHeight \/ planHeight\)/);
  assert.match(page, /doc\.addImage\(dataUrl, "PNG", drawingX, drawingY, drawingWidth, drawingHeight\)/);
  assert.doesNotMatch(page, /next\.x\s*-\s*corner\.x/);
  assert.doesNotMatch(page, /next\.y\s*-\s*corner\.y/);
});
