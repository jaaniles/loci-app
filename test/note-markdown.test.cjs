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
