const assert = require("node:assert/strict");
const { mkdtempSync, readdirSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { test } = require("node:test");
const { readPrototypeLayout, savePrototypeIsland, savePrototypeNote, savePrototypeNoteMoves } = require("../dist/layout-store.js");

test("stores independent placements and restores the latest files after reopening", t => {
  const directory = mkdtempSync(join(tmpdir(), "loci-layout-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  assert.deepEqual(readPrototypeLayout(directory), { islands: {}, notes: {} });

  savePrototypeNote(directory, "0-2", { x: 3, y: 9, regionId: "1" });
  savePrototypeIsland(directory, "1", { x: 613, y: 168 });
  savePrototypeIsland(directory, "1", { x: 647, y: 180 });
  savePrototypeNote(directory, "1-3", { x: -25, y: 48, regionId: null });
  const reopened = readPrototypeLayout(directory);
  assert.equal(reopened.islands["1"].x, 647);
  assert.equal(reopened.islands["1"].y, 180);
  assert.deepEqual(reopened.notes["0-2"], { x: 3, y: 9, regionId: "1" });
  assert.deepEqual(reopened.notes["1-3"], { x: -25, y: 48, regionId: null });
  assert.ok(readdirSync(directory).every(name => name.endsWith(".json")));
});

test("rejects invalid placement IDs and coordinates before creating files", t => {
  const directory = mkdtempSync(join(tmpdir(), "loci-layout-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  assert.throws(() => savePrototypeIsland(directory, "../not-an-island", { x: 0, y: 0 }));
  assert.throws(() => savePrototypeNote(directory, "0-1", { x: Infinity, y: 0, regionId: "1" }));
  assert.throws(() => savePrototypeNote(directory, "0-1", { x: 0, y: 0, regionId: "../1" }));
  assert.throws(() => savePrototypeNote(directory, "0-1", {
    x: 0, y: 0, regionId: null, mapPassage: { width: 841, shown: true },
  }), /Invalid map passage/);
  assert.throws(() => savePrototypeNote(directory, "0-1", {
    x: 0, y: 0, regionId: null, mapPassage: { width: 440, shown: "true" },
  }), /Invalid map passage/);
  assert.deepEqual(readdirSync(directory), []);
});

test("validates and preserves explicit board layouts during independent writes", t => {
  const directory = mkdtempSync(join(tmpdir(), "loci-layout-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const layout = {
    origin: { x: 300, y: 60 },
    autolayout: true,
    members: [{ id: "0-2", x: 20, y: 80 }, { id: "0-3", x: 20, y: 100, added: true }],
    order: ["0-3", "0-2"],
  };
  const placement = { x: 320, y: 140, regionId: null };
  savePrototypeNoteMoves(directory, { "0-2": placement }, [], undefined, [layout]);
  savePrototypeNoteMoves(directory, {}, [], { "0-2": { name: "Ferry", color: "#353c43" } });
  savePrototypeNote(directory, "0-2", { ...placement, mapScale: 1.5 });
  assert.deepEqual(readPrototypeLayout(directory).boardLayouts, [layout]);

  assert.throws(() => savePrototypeNoteMoves(directory, {}, [], undefined, [layout, layout]), /Invalid board member/);
  assert.throws(() => savePrototypeNoteMoves(directory, {}, [], undefined, [{ ...layout, order: ["0-3", "0-3"] }]),
    /Invalid board reading order/);
  assert.throws(() => savePrototypeNoteMoves(directory, {}, [], undefined, [{ ...layout, autolayout: false }]),
    /Invalid board member/);
  assert.deepEqual(readPrototypeLayout(directory).boardLayouts, [layout]);
  savePrototypeNoteMoves(directory, {}, [], undefined, []);
  assert.deepEqual(readPrototypeLayout(directory).boardLayouts, []);
});
