const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { test } = require("node:test");
const { runInNewContext } = require("node:vm");
const { EditorState } = require("@codemirror/state");

const script = readFileSync(join(__dirname, "..", "dist", "note-markdown.js"), "utf8");
const {
  splitNoteMarkdown, writeNoteMarkdown, writeHeadlineMarkdown, markdownTitle, headlineFrontMatter, noteMapContent, notePassageText,
} = runInNewContext(
  script + "\n({ splitNoteMarkdown, writeNoteMarkdown, writeHeadlineMarkdown, markdownTitle, headlineFrontMatter, noteMapContent, notePassageText });",
);

test("the map passage and editor preserve consecutive blank rows and the source line spacing", () => {
  const metadata = "---\r\nstatus: draft\r\n---\r\n";
  const lines = ["  Spare key  ", "", "  \t", "", "*Check the lock*", ""];
  const source = metadata + "# Lost property\r\n\r\n" + lines.join("\r\n");
  const note = splitNoteMarkdown(source);
  const passage = noteMapContent(source).passage;
  const editorText = notePassageText(note.body).replace(/\n/g, note.lineBreak);
  const editor = EditorState.create({ doc: editorText, extensions: EditorState.lineSeparator.of(note.lineBreak) });
  assert.equal(passage, lines.join("\n"));
  assert.deepEqual(Array.from({ length: editor.doc.lines }, (_, index) => editor.doc.line(index + 1).text), lines);
  assert.equal(writeNoteMarkdown(note, note.title, metadata + editor.sliceDoc()), source);
  assert.equal(noteMapContent(source).text, "Spare key Check the lock");
});

test("a title edits the Markdown heading and preserves the note body", () => {
  const source = "\uFEFF# Market ##\r\n\r\nThe bell rings.\r\n";
  const note = splitNoteMarkdown(source);
  assert.equal(note.title, "Market");
  assert.equal(note.body, "The bell rings.\r\n");
  assert.equal(writeNoteMarkdown(note, note.title, note.body), source);
  assert.equal(writeNoteMarkdown(note, "Harbor", note.body), "\uFEFF# Harbor\r\n\r\nThe bell rings.\r\n");
  assert.equal(writeNoteMarkdown(note, "", note.body), "\uFEFFThe bell rings.\r\n");

  const titleOnly = writeNoteMarkdown(splitNoteMarkdown(""), "Week #", "");
  assert.equal(markdownTitle(titleOnly), "Week #");
  const original = splitNoteMarkdown("# Landing");
  assert.equal(writeNoteMarkdown(original, original.title, "New body"), "# Landing\n\nNew body");

  const metadata = "---\nstatus: draft\n---\n";
  const headed = splitNoteMarkdown(metadata + "# Landing\n\nBody");
  assert.equal(headed.title, "Landing");
  assert.equal(headed.body, metadata + "Body");
  assert.equal(writeNoteMarkdown(headed, "Pier", headed.body), metadata + "# Pier\n\nBody");
});

test("an untitled note gets a short label from its first meaningful text", () => {
  const source = "---\nstatus: draft\n---\n\n```md\n# Example heading\n```\n\n- [ ] **Check** the [ferry sign](sign.md). Then open.";
  assert.equal(markdownTitle(source), "Check the ferry sign.");
  assert.equal(markdownTitle("The unlocked ferry market has a small brass bell beside the ticket window"),
    "The unlocked ferry market has a small brass…");
  assert.equal(markdownTitle("\n---\n"), "Untitled note");
  assert.equal(markdownTitle("\n🪞"), "🪞");
  assert.equal(markdownTitle("```js\nconst map_note_id = 2;\n```"), "const map_note_id = 2;");
});

test("only an explicitly marked title without a body opens as a headline", () => {
  const draft = splitNoteMarkdown(headlineFrontMatter);
  assert.equal(draft.kind, "headline");
  const source = writeNoteMarkdown(draft, "Last crossing", draft.body);
  const saved = splitNoteMarkdown(source);
  assert.equal(saved.kind, "headline");
  assert.equal(saved.title, "Last crossing");
  assert.equal(saved.body, headlineFrontMatter);
  assert.equal(splitNoteMarkdown("# Last crossing").kind, "note");
  assert.equal(splitNoteMarkdown(source + "\n\nThe clerk kept the key.").kind, "note");
});

test("headline options round trip in front matter and preserve unrelated metadata", () => {
  const source = "\uFEFF---\r\nloci-kind: headline\r\ndraft: true\r\n---\r\n# Last crossing\r\n";
  const note = splitNoteMarkdown(source);
  assert.equal(note.headlineStyle.scale, 100);
  assert.equal(note.headlineStyle.color, "ivory");
  assert.equal(note.headlineStyle.showInOverview, true);
  const style = { scale: 275, color: "clay", showInOverview: false };
  const saved = writeHeadlineMarkdown(note, note.title, style);
  assert.equal(saved, "\uFEFF---\r\nloci-kind: headline\r\ndraft: true\r\nloci-headline-scale: 275\r\nloci-headline-color: clay\r\nloci-headline-overview: false\r\n---\r\n# Last crossing\r\n");
  const restored = splitNoteMarkdown(saved);
  assert.equal(restored.headlineStyle.scale, 275);
  assert.equal(restored.headlineStyle.color, "clay");
  assert.equal(restored.headlineStyle.showInOverview, false);
  assert.equal(writeHeadlineMarkdown(restored, restored.title, note.headlineStyle), source);
});

const blocks = runInNewContext(script + `
({ splitNoteMarkdown, writeColorMarkdown, writeListMarkdown, writeTagMarkdown, writeShapeMarkdown, normalizeHexColor,
  noteCopyText, markdownTitle, captureTemplate, inkOnColor });`);

test("a note with only a hex color becomes a color block with an optional name", () => {
  assert.equal(blocks.normalizeHexColor("3a7"), "#33AA77");
  assert.equal(blocks.normalizeHexColor(" #1c1b1a "), "#1C1B1A");
  assert.equal(blocks.normalizeHexColor("#12345"), undefined);
  const bare = blocks.splitNoteMarkdown("#3a7bd5\n");
  assert.equal(bare.kind, "color");
  assert.equal(bare.color, "#3A7BD5");
  assert.equal(blocks.markdownTitle("#3a7bd5\n"), "#3a7bd5");
  const named = blocks.splitNoteMarkdown("# Harbor blue\n\n#3A7BD5\n");
  assert.equal(named.kind, "color");
  assert.equal(named.title, "Harbor blue");
  assert.equal(blocks.writeColorMarkdown(named, "Harbor blue", "e3a389"), "# Harbor blue\n\n#E3A389\n");
  assert.equal(blocks.writeColorMarkdown(bare, "", "#fff"), "#FFFFFF\n");
  assert.equal(blocks.noteCopyText("# Harbor blue\n\n#3A7BD5\n"), "#3A7BD5");
  assert.equal(blocks.splitNoteMarkdown("#3A7BD5 is the sea").kind, "note");
  assert.equal(blocks.splitNoteMarkdown("# 3A7BD5").kind, "note");
  assert.equal(blocks.inkOnColor("#FFFFFF"), "#1C1B1A");
  assert.equal(blocks.inkOnColor("#1C1B1A"), "#E8E4DE");
});

test("a list keeps its items, nesting and checkboxes", () => {
  const source = "---\nloci-kind: list\n---\n# Packing\n\n- [ ] Lantern\n  - [x] Spare wick\n- [ ] Map\n";
  const list = blocks.splitNoteMarkdown(source);
  assert.equal(list.kind, "list");
  assert.equal(list.title, "Packing");
  assert.equal(list.list.style, "checks");
  assert.deepEqual(JSON.parse(JSON.stringify(list.list.items)), [
    { text: "Lantern", depth: 0, checked: false },
    { text: "Spare wick", depth: 1, checked: true },
    { text: "Map", depth: 0, checked: false },
  ]);
  assert.equal(blocks.writeListMarkdown(list, list.title, list.list), source);
  const numbered = blocks.writeListMarkdown(list, "", {
    style: "numbers",
    items: [{ text: "First", depth: 0 }, { text: "", depth: 0 }, { text: "Inner", depth: 3 }, { text: "Second", depth: 0 }],
  });
  assert.equal(numbered, "---\nloci-kind: list\n---\n1. First\n  1. Inner\n2. Second\n");
  assert.equal(blocks.writeListMarkdown(list, "", { style: "bullets", items: [{ text: " ", depth: 0 }] }), "");
  assert.equal(blocks.noteCopyText(source), "Packing\n- [ ] Lantern\n  - [x] Spare wick\n- [ ] Map");
  // A list file edited into prose opens as an ordinary note.
  assert.equal(blocks.splitNoteMarkdown("---\nloci-kind: list\n---\n- One\nA loose sentence\n").kind, "note");
  assert.equal(blocks.splitNoteMarkdown(blocks.captureTemplate("list")).kind, "list");
});

test("a tag holds one word and an optional fill", () => {
  const tag = blocks.splitNoteMarkdown(blocks.captureTemplate("tag"));
  assert.equal(tag.kind, "tag");
  const saved = blocks.writeTagMarkdown(tag, " open question ", { color: "#E3A389" });
  assert.equal(saved, "---\nloci-kind: tag\nloci-tag-color: #E3A389\n---\n# open-question");
  const parsed = blocks.splitNoteMarkdown(saved);
  assert.equal(parsed.title, "open-question");
  assert.equal(parsed.tagStyle.color, "#E3A389");
  assert.equal(blocks.writeTagMarkdown(parsed, "open-question", {}), "---\nloci-kind: tag\n---\n# open-question");
  assert.equal(blocks.writeTagMarkdown(tag, "  ", {}), "");
});

test("a shape stores its type, size, fill and border", () => {
  const shape = blocks.splitNoteMarkdown(blocks.captureTemplate("shape"));
  assert.equal(shape.kind, "shape");
  assert.equal(blocks.markdownTitle(blocks.captureTemplate("shape")), "Rectangle");
  const style = { ...shape.shapeStyle, shape: "circle", width: 90, height: 120, stroke: "#E8E4DE", strokeWidth: 3 };
  const saved = blocks.writeShapeMarkdown(shape, "Dock", style);
  assert.equal(saved, "---\nloci-kind: shape\nloci-shape-type: circle\nloci-shape-size: 120x120\n"
    + "loci-shape-fill: #94A8BC\nloci-shape-stroke: #E8E4DE\nloci-shape-stroke-width: 3\n---\n# Dock");
  const parsed = blocks.splitNoteMarkdown(saved);
  assert.deepEqual(JSON.parse(JSON.stringify(parsed.shapeStyle)),
    { shape: "circle", width: 120, height: 120, fill: "#94A8BC", stroke: "#E8E4DE", strokeWidth: 3 });
  assert.equal(blocks.markdownTitle(saved), "Dock");
  const resized = blocks.writeShapeMarkdown(parsed, "", { ...parsed.shapeStyle, shape: "rectangle", width: 300, height: 80, strokeWidth: 0 });
  assert.equal(resized, "---\nloci-kind: shape\nloci-shape-type: rectangle\nloci-shape-size: 300x80\nloci-shape-fill: #94A8BC\n---\n");
});
