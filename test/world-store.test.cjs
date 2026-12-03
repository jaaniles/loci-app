const assert = require("node:assert/strict");
const fs = require("node:fs");
const { existsSync, mkdtempSync, mkdirSync, readFileSync, renameSync, rmSync } = fs;
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { test } = require("node:test");
const { readPrototypeLayout, savePrototypeIsland, savePrototypeNote } = require("../dist/layout-store.js");
const {
  changeMarkdownThread, createMarkdown, listDeletionPile, loadMarkdownNotes, moveMarkdownToDeletionPile,
  readMarkdown, readNoteThreads, saveMarkdown,
} = require("../dist/note-store.js");
const { WorldStore } = require("../dist/world-store.js");

const limbo = { x: 0, y: 0, regionId: null, inLimbo: true };

test("starts with an unseeded World when there is no legacy notebook", t => {
  const userData = mkdtempSync(join(tmpdir(), "loci-empty-world-"));
  t.after(() => rmSync(userData, { recursive: true, force: true }));
  const store = new WorldStore(userData);
  const world = store.directories(store.state.activeId);
  assert.equal(world.seeded, false);
  assert.deepEqual(readPrototypeLayout(world.layout), { islands: {}, notes: {} });
  assert.deepEqual(loadMarkdownNotes(world.notebook, readPrototypeLayout(world.layout), world.seeded), []);
});

test("resumes migration and keeps each World's layout, Markdown, threads and pile independent", async t => {
  const userData = mkdtempSync(join(tmpdir(), "loci-worlds-"));
  t.after(() => rmSync(userData, { recursive: true, force: true }));
  const oldLayout = join(userData, "prototype-layout-v1");
  const oldNotebook = join(userData, "prototype-notes-v1");
  const sample = loadMarkdownNotes(oldNotebook, readPrototypeLayout(oldLayout))[0];
  const originalNote = createMarkdown(oldNotebook, oldLayout, limbo, "# First draft");
  savePrototypeIsland(oldLayout, "0", { x: -740, y: 130 });
  const originalMovedBoard = readPrototypeLayout(oldLayout).islands[0];
  const originalThreads = changeMarkdownThread(oldNotebook, originalNote.id, sample.id, "connect");
  moveMarkdownToDeletionPile(oldNotebook, sample.id);

  const root = join(userData, "prototype-worlds-v1");
  const migratedOriginal = join(root, "original");
  mkdirSync(migratedOriginal, { recursive: true });
  renameSync(oldLayout, join(migratedOriginal, "layout"));
  let store = new WorldStore(userData);
  const originalId = store.state.activeId;
  const original = store.directories(originalId);
  assert.equal(existsSync(oldNotebook), false);
  assert.deepEqual(readPrototypeLayout(original.layout).islands[0], originalMovedBoard);
  assert.deepEqual(readPrototypeLayout(original.layout).notes[originalNote.id], limbo);
  assert.equal(readMarkdown(original.notebook, originalNote.id), originalNote.markdown);
  assert.deepEqual(listDeletionPile(original.notebook), [sample]);
  assert.deepEqual(readNoteThreads(original.notebook, original.seeded), originalThreads);

  assert.throws(() => store.create(originalId, " notebook "), /already has that name/);
  store.rename(originalId, "First book");
  store.create(originalId, "Second book");
  const secondId = store.state.activeId;
  const second = store.directories(secondId);
  assert.deepEqual(loadMarkdownNotes(second.notebook, readPrototypeLayout(second.layout), second.seeded), []);
  assert.deepEqual(readNoteThreads(second.notebook, second.seeded), []);
  assert.deepEqual(listDeletionPile(second.notebook), []);
  assert.equal(readMarkdown(second.notebook, originalNote.id), null);

  const secondNote = createMarkdown(second.notebook, second.layout, limbo, "# Second draft");
  const secondPlacement = savePrototypeNote(second.layout, secondNote.id, { ...limbo, y: 70 });
  saveMarkdown(store.directories(originalId).notebook, originalNote.id, originalNote.markdown, "# Delayed first draft");

  store.select(secondId, originalId);
  assert.equal(store.state.activeId, originalId);
  assert.equal(readMarkdown(original.notebook, secondNote.id), null);
  store.select(originalId, secondId);

  store = new WorldStore(userData);
  assert.equal(store.state.activeId, secondId);
  assert.deepEqual(store.state.worlds.map(world => world.name), ["First book", "Second book"]);
  const catalog = join(root, "worlds.json");
  const before = readFileSync(catalog, "utf8");
  assert.equal(await store.delete(secondId, (world, last) => {
    assert.equal(world.name, "Second book");
    assert.equal(last, false);
    return false;
  }), false);
  assert.equal(readFileSync(catalog, "utf8"), before);
  assert.equal(readMarkdown(second.notebook, secondNote.id), secondNote.markdown);
  assert.deepEqual(readPrototypeLayout(second.layout).notes[secondNote.id], secondPlacement);

  assert.equal(await store.delete(secondId, () => true), true);
  assert.throws(() => store.directories(secondId), /unavailable/);
  assert.equal(existsSync(join(root, secondId)), false);
  store = new WorldStore(userData);
  assert.equal(store.state.activeId, originalId);
  assert.equal(readMarkdown(original.notebook, originalNote.id), "# Delayed first draft");
  assert.deepEqual(readPrototypeLayout(original.layout).islands[0], originalMovedBoard);
  assert.deepEqual(listDeletionPile(original.notebook), [sample]);
  assert.deepEqual(readNoteThreads(original.notebook, original.seeded), originalThreads);

  await store.delete(originalId, (_world, last) => last);
  store = new WorldStore(userData);
  const replacement = store.directories(store.state.activeId);
  assert.equal(store.state.worlds.length, 1);
  assert.equal(existsSync(migratedOriginal), false);
  assert.deepEqual(loadMarkdownNotes(replacement.notebook, readPrototypeLayout(replacement.layout), replacement.seeded), []);
});

test("keeps a locked legacy notebook in place after its layout has migrated", async t => {
  const userData = mkdtempSync(join(tmpdir(), "loci-locked-world-"));
  t.after(() => rmSync(userData, { recursive: true, force: true }));
  const oldLayout = join(userData, "prototype-layout-v1");
  const oldNotebook = join(userData, "prototype-notes-v1");
  const migrated = join(userData, "prototype-worlds-v1", "original");
  const note = createMarkdown(oldNotebook, oldLayout, limbo, "# Ferry clerk");
  mkdirSync(migrated, { recursive: true });
  renameSync(oldLayout, join(migrated, "layout"));

  const rename = t.mock.method(fs, "renameSync", (source, destination) => {
    if (source === oldNotebook) throw Object.assign(new Error("Folder is locked."), { code: "EPERM" });
    return renameSync(source, destination);
  });
  let store = new WorldStore(userData);
  const original = store.state.activeId;
  assert.deepEqual(store.directories(original), {
    seeded: true, layout: join(migrated, "layout"), notebook: oldNotebook,
  });
  assert.equal(existsSync(join(migrated, "notebook")), false);
  rename.mock.restore();

  store = new WorldStore(userData);
  const { notebook, layout } = store.directories(original);
  assert.equal(notebook, oldNotebook);
  assert.deepEqual(readPrototypeLayout(layout).notes[note.id], limbo);
  assert.equal(saveMarkdown(notebook, note.id, note.markdown, "# Ferry schedule").kind, "saved");
  assert.equal(readMarkdown(oldNotebook, note.id), "# Ferry schedule");
  assert.equal(await store.delete(original, () => false), false);
  assert.equal(existsSync(oldNotebook), true);

  store.create(original, "Second notebook");
  const second = store.state.activeId;
  assert.notEqual(store.directories(second).notebook, oldNotebook);
  store.select(second, original);
  const remove = t.mock.method(fs, "rmSync", (path, options) => {
    if (path === oldNotebook) throw Object.assign(new Error("Folder is locked."), { code: "EPERM" });
    return rmSync(path, options);
  });
  const log = t.mock.method(console, "error", () => {});
  assert.equal(await store.delete(original, () => true), true);
  assert.equal(store.state.cleanupPending, true);
  assert.equal(existsSync(oldNotebook), true);
  remove.mock.restore();
  log.mock.restore();

  store = new WorldStore(userData);
  assert.equal(existsSync(oldNotebook), false);
  assert.equal(existsSync(migrated), false);
  assert.equal(store.state.activeId, second);
  assert.equal(store.state.cleanupPending, false);
});
