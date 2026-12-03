const assert = require("node:assert/strict");
const { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { test } = require("node:test");
const { readPrototypeLayout, savePrototypeNote } = require("../dist/layout-store.js");
const {
  changeMarkdownThread, createMarkdown, discardEmptyMarkdown, emptyDeletionPile, listDeletionPile,
  loadMarkdownNotes, markdownPath, moveMarkdownToDeletionPile, readMarkdown, readNoteThreads,
  restoreMarkdownFromDeletionPile, saveMarkdown,
} = require("../dist/note-store.js");
const { seedNotes, seedNoteThreads } = require("../dist/seed-notes.js");

test("reopens the same Markdown file and placement after saving", t => {
  const directory = mkdtempSync(join(tmpdir(), "loci-notes-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const layout = join(directory, "layout");
  const placement = { x: 0, y: 48, regionId: null, inLimbo: true };
  const initial = "# Market";
  const note = createMarkdown(directory, layout, placement, initial);
  const content = "# Market\r\n\r\n**Rain** rattled the shutters.\r\n";
  const path = markdownPath(directory, note.id);

  assert.equal(readFileSync(path, "utf8"), initial);
  assert.deepEqual(saveMarkdown(directory, note.id, initial, content), { kind: "saved" });
  assert.equal(readFileSync(path, "utf8"), content);
  const reopened = readPrototypeLayout(layout);
  assert.deepEqual(reopened.notes[note.id], placement);
  assert.deepEqual(loadMarkdownNotes(directory, reopened).find(item => item.id === note.id), { id: note.id, markdown: content });
});

test("connects only distinct live notes and saves each pair once", t => {
  const directory = mkdtempSync(join(tmpdir(), "loci-notes-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const layoutDirectory = join(directory, "layout");
  const placement = { x: 0, y: 48, regionId: null, inLimbo: true };
  const note = createMarkdown(directory, layoutDirectory, placement, "# Market");
  const draft = createMarkdown(directory, layoutDirectory, placement, "# Spare key");
  const [seed, neighbor] = loadMarkdownNotes(directory, readPrototypeLayout(layoutDirectory));
  const file = join(directory, "threads.json");
  const connect = (from, to) => changeMarkdownThread(directory, from, to, "connect");
  const disconnect = (from, to) => changeMarkdownThread(directory, from, to, "disconnect");

  assert.deepEqual(connect(neighbor.id, seed.id), seedNoteThreads);
  assert.throws(() => connect(note.id, note.id), /Invalid note thread endpoints/);
  assert.throws(() => connect(note.id, "../notes"), /Invalid note thread endpoints/);
  assert.equal(existsSync(file), false);

  const remaining = seedNoteThreads.slice(1);
  assert.deepEqual(disconnect(neighbor.id, seed.id), remaining);
  assert.deepEqual(disconnect(seed.id, neighbor.id), remaining);
  assert.deepEqual(readNoteThreads(directory), remaining);

  const expected = [...remaining, { fromId: seed.id, toId: note.id }];
  assert.deepEqual(connect(seed.id, note.id), expected);
  assert.deepEqual(connect(note.id, seed.id), expected);
  moveMarkdownToDeletionPile(directory, note.id);
  assert.throws(() => connect(draft.id, note.id), /endpoint is missing/);
  assert.deepEqual(readNoteThreads(directory), expected);

  const second = [...expected, { fromId: seed.id, toId: draft.id }];
  assert.deepEqual(connect(seed.id, draft.id), second);
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), second);
});

test("keeps an external edit and saves a divergent edit as a recovery copy", t => {
  const directory = mkdtempSync(join(tmpdir(), "loci-notes-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const initial = "# First draft";
  const note = createMarkdown(directory, join(directory, "layout"), { x: 12, y: 34, regionId: "1" }, initial);
  const path = markdownPath(directory, note.id);
  writeFileSync(path, "# From VS Code\n");
  const result = saveMarkdown(directory, note.id, initial, "# From Loci\n");

  assert.equal(result.kind, "conflict");
  assert.equal(result.markdown, "# From VS Code\n");
  assert.equal(readFileSync(result.recoveryPath, "utf8"), "# From Loci\n");
  assert.equal(readMarkdown(directory, note.id), "# From VS Code\n");
  assert.deepEqual(saveMarkdown(directory, note.id, result.markdown, "# Merged\n"), { kind: "saved" });
  assert.equal(readMarkdown(directory, note.id), "# Merged\n");
});

test("keeps unsaved captures off disk and moves a saved empty capture to the pile", t => {
  const directory = mkdtempSync(join(tmpdir(), "loci-notes-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const layout = join(directory, "layout");
  const placement = { x: 0, y: 0, regionId: null, inLimbo: true };
  assert.throws(() => createMarkdown(directory, layout, placement, " \n"));
  assert.deepEqual(readPrototypeLayout(layout).notes, {});
  assert.equal(existsSync(join(directory, "notes")), false);

  const note = createMarkdown(directory, layout, placement, "First line\n");
  assert.deepEqual(saveMarkdown(directory, note.id, note.markdown, ""), { kind: "saved" });
  writeFileSync(markdownPath(directory, note.id), "# From VS Code");
  assert.equal(discardEmptyMarkdown(directory, note.id), false);
  assert.equal(readMarkdown(directory, note.id), "# From VS Code");

  assert.deepEqual(saveMarkdown(directory, note.id, "# From VS Code", " \n"), { kind: "saved" });
  assert.equal(discardEmptyMarkdown(directory, note.id), true);
  assert.equal(readMarkdown(directory, note.id), null);
  assert.equal(readFileSync(join(directory, "deletion-pile", `${note.id}.md`), "utf8"), " \n");
  assert.equal(discardEmptyMarkdown(directory, note.id), false);
});

test("seeding resumes without replacing existing Markdown and never recreates a deleted seed", async t => {
  const directory = mkdtempSync(join(tmpdir(), "loci-notes-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const layoutDirectory = join(directory, "layout");
  const placement = { x: 12, y: 34, regionId: "1" };
  const [seed, liveSeed] = seedNotes;
  const priorText = "# A partial install already saved this\n";
  mkdirSync(join(directory, "notes"));
  writeFileSync(markdownPath(directory, seed.id), priorText);
  savePrototypeNote(layoutDirectory, seed.id, placement);
  const authored = createMarkdown(directory, layoutDirectory, placement, "# Authored\n");
  const liveAuthored = createMarkdown(directory, layoutDirectory, placement, "# Still on the map\n");
  const layout = readPrototypeLayout(layoutDirectory);
  const initial = loadMarkdownNotes(directory, layout);
  assert.equal(initial.length, 62);
  assert.equal(initial.find(note => note.id === seed.id).markdown, priorText);
  assert.deepEqual(layout.notes[seed.id], placement);

  const edited = "# Revised landing\r\n\r\nThe river rose.\r\n";
  assert.deepEqual(saveMarkdown(directory, seed.id, priorText, edited), { kind: "saved" });
  assert.equal(loadMarkdownNotes(directory, layout).find(note => note.id === seed.id).markdown, edited);
  moveMarkdownToDeletionPile(directory, seed.id);
  moveMarkdownToDeletionPile(directory, authored.id);
  assert.throws(() => moveMarkdownToDeletionPile(directory, "../live"));
  const stale = saveMarkdown(directory, seed.id, edited, "# Stale editor\n");
  assert.equal(stale.kind, "conflict");
  assert.equal(stale.markdown, null);
  assert.equal(readFileSync(stale.recoveryPath, "utf8"), "# Stale editor\n");

  const pile = join(directory, "deletion-pile");
  const seedFile = join(pile, `${seed.id}.md`);
  const authoredFile = join(pile, `${authored.id}.md`);
  const unrelated = join(pile, "keep.txt");
  writeFileSync(unrelated, "outside the notebook format");
  const reopened = () => loadMarkdownNotes(directory, readPrototypeLayout(layoutDirectory));
  assert.equal(reopened().length, 60);
  assert.deepEqual(listDeletionPile(directory).sort((a, b) => a.id.localeCompare(b.id)),
    [{ id: seed.id, markdown: edited }, authored].sort((a, b) => a.id.localeCompare(b.id)));
  assert.equal(readFileSync(seedFile, "utf8"), edited);
  assert.equal(readFileSync(authoredFile, "utf8"), authored.markdown);
  assert.deepEqual(await emptyDeletionPile(directory, count => {
    assert.equal(count, 2);
    return false;
  }), { count: 2, failed: false });
  assert.ok(existsSync(seedFile) && existsSync(authoredFile));

  assert.deepEqual(await emptyDeletionPile(directory, () => true), { count: 0, failed: false });
  assert.equal(existsSync(seedFile), false);
  assert.equal(existsSync(authoredFile), false);
  assert.equal(existsSync(unrelated), true);
  assert.equal(existsSync(stale.recoveryPath), true);
  const final = reopened();
  assert.deepEqual(final.find(note => note.id === liveSeed.id), liveSeed);
  assert.deepEqual(final.find(note => note.id === liveAuthored.id), liveAuthored);
  assert.equal(final.some(note => note.id === seed.id || note.id === authored.id), false);
});

test("restores a seed to its default slot and an authored note with no saved placement to Limbo", t => {
  const directory = mkdtempSync(join(tmpdir(), "loci-notes-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const layoutDirectory = join(directory, "layout");
  const [seed] = loadMarkdownNotes(directory, readPrototypeLayout(layoutDirectory));
  const authored = createMarkdown(directory, layoutDirectory, { x: 80, y: 88, regionId: "1" }, "# Draft");
  moveMarkdownToDeletionPile(directory, seed.id);
  moveMarkdownToDeletionPile(directory, authored.id);
  rmSync(join(layoutDirectory, `note-${authored.id}.json`));
  const position = { x: 0, y: 64 };

  assert.deepEqual(restoreMarkdownFromDeletionPile(directory, layoutDirectory, seed.id, position), { ...seed, placement: undefined });
  writeFileSync(markdownPath(directory, authored.id), "External replacement");
  assert.throws(() => restoreMarkdownFromDeletionPile(directory, layoutDirectory, authored.id, position));
  assert.deepEqual(listDeletionPile(directory), [authored]);
  assert.equal(readMarkdown(directory, authored.id), "External replacement");
  rmSync(markdownPath(directory, authored.id));

  const expected = { ...position, regionId: null, inLimbo: true };
  assert.deepEqual(restoreMarkdownFromDeletionPile(directory, layoutDirectory, authored.id, position), { ...authored, placement: expected });
  const layout = readPrototypeLayout(layoutDirectory);
  assert.deepEqual(layout.notes[authored.id], expected);
  assert.deepEqual(loadMarkdownNotes(directory, layout).find(note => note.id === authored.id), authored);
  assert.deepEqual(listDeletionPile(directory), []);
});
