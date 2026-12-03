const assert = require("node:assert/strict");
const { mkdtempSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { test } = require("node:test");
const { NoteClipboard } = require("../dist/note-clipboard.js");
const { importNoteImage, noteImagePath, readNoteImage } = require("../dist/note-images.js");

const sampleImage = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAQAAAACCAYAAAB/qH1jAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAAZSURBVBhXY2BgYGBwa9ryH0SjgIKGCWBBAFKFBPuOwfq3AAAAAElFTkSuQmCC", "base64");

function fakeClipboard() {
  const system = { text: "", image: undefined, files: [], written: [] };
  system.access = {
    readText: async () => system.text,
    readImage: async () => system.image,
    readFilePaths: async () => system.files,
    async write(content) {
      system.written.push(content);
      // Windows stores line breaks as CRLF.
      system.text = content.text.replace(/\n/g, "\r\n");
      system.image = undefined;
    },
  };
  return system;
}

function worlds(t) {
  const directory = mkdtempSync(join(tmpdir(), "loci-clipboard-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  return { directory, first: join(directory, "first"), second: join(directory, "second") };
}

test("resolves image files by generated name and rejects other names", t => {
  const { first } = worlds(t);
  const name = importNoteImage(first, Uint8Array.from(sampleImage).buffer, { width: 4, height: 2 });
  assert.equal(noteImagePath(first, name), join(first, "images", name));
  assert.equal(noteImagePath(first, "00000000-0000-4000-8000-000000000000.4x2.png"), null);
  assert.throws(() => noteImagePath(first, "../" + name));
  assert.throws(() => noteImagePath(first, "notes.md"));
});

test("copies notes with their image and pastes them back into another World", async t => {
  const { first, second } = worlds(t);
  const name = importNoteImage(first, Uint8Array.from(sampleImage).buffer, { width: 4, height: 2 });
  const system = fakeClipboard();
  const clipboard = new NoteClipboard(system.access);
  const notes = [
    { markdown: `![Breakwater](../images/${name})`, x: -40, y: 0, mapScale: 1.5 },
    { markdown: "# Harbor\n\nTide tables.", x: 40, y: 0 },
  ];
  await clipboard.copy("one", first, { text: "# Harbor\n\nTide tables.", notes });
  assert.deepEqual(system.written.at(-1), { text: "# Harbor\n\nTide tables." });

  const pasted = await clipboard.paste("two", second, world => world === "one" ? first : undefined);
  assert.deepEqual(pasted, { kind: "notes", notes });
  assert.deepEqual(Buffer.from(readNoteImage(second, name)), sampleImage);

  await clipboard.copy("one", first, { text: "", image: name, notes: notes.slice(0, 1) });
  assert.deepEqual(system.written.at(-1), { text: join(first, "images", name), imagePath: join(first, "images", name) });
  assert.equal((await clipboard.paste("one", first, () => undefined)).kind, "notes");

  await clipboard.copy("one", first, { text: "C:\\path.png", notes: [] });
  assert.deepEqual(await clipboard.paste("one", first, () => undefined), { kind: "text", text: "C:\\path.png" });
  await assert.rejects(clipboard.copy("one", first, { text: "x", notes: [{ markdown: 3, x: 0, y: 0 }] }));
});

test("pastes outside text, a copied bitmap or copied image files", async t => {
  const { directory, first } = worlds(t);
  const system = fakeClipboard();
  const clipboard = new NoteClipboard(system.access);
  system.text = "Buy rope\r\nand tar";
  assert.deepEqual(await clipboard.paste("one", first, () => undefined), { kind: "text", text: "Buy rope\nand tar" });

  system.text = "  ";
  system.image = { bytes: Uint8Array.from(sampleImage), type: "image/png" };
  const bitmap = await clipboard.paste("one", first, () => undefined);
  assert.equal(bitmap.kind, "images");
  assert.deepEqual(Buffer.from(bitmap.images[0].bytes), sampleImage);

  system.image = undefined;
  const photo = join(directory, "Ferry deck.PNG");
  const notes = join(directory, "notes.txt");
  writeFileSync(photo, sampleImage);
  writeFileSync(notes, "not an image");
  system.files = [notes, photo, join(directory, "missing.jpg")];
  const files = await clipboard.paste("one", first, () => undefined);
  assert.deepEqual(files.images.map(({ name, type }) => ({ name, type })), [{ name: "Ferry deck", type: "image/png" }]);

  system.files = [notes];
  assert.equal(await clipboard.paste("one", first, () => undefined), null);
});
