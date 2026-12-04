import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { markdown } from "@codemirror/lang-markdown";
import { syntaxHighlighting } from "@codemirror/language";
import { EditorSelection, EditorState } from "@codemirror/state";
import { EditorView, keymap, type Command } from "@codemirror/view";
import { classHighlighter } from "@lezer/highlight";

function toggleEmphasis(mark: string): Command {
  return view => {
    const { state } = view;
    const change = state.changeByRange(range => {
      const selected = state.sliceDoc(range.from, range.to);
      const start = state.doc.lineAt(range.from).from;
      const end = state.doc.lineAt(range.to).to;
      const containsMark = (count: number) => mark.length === 1 ? count % 2 === 1 : count >= 2;
      const before = state.sliceDoc(start, range.from).match(/\*+$/)?.[0].length ?? 0;
      const after = state.sliceDoc(range.to, end).match(/^\*+/)?.[0].length ?? 0;
      if (containsMark(before) && containsMark(after)) {
        const from = range.from - mark.length;
        return {
          changes: { from, to: range.to + mark.length, insert: selected },
          range: EditorSelection.range(range.anchor - mark.length, range.head - mark.length),
        };
      }
      const leading = selected.match(/^\*+/)?.[0].length ?? 0;
      const trailing = selected.match(/\*+$/)?.[0].length ?? 0;
      const wrapped = leading + trailing <= selected.length && containsMark(leading) && containsMark(trailing);
      const insert = wrapped ? selected.slice(mark.length, -mark.length) : mark + selected + mark;
      const inset = wrapped ? 0 : mark.length;
      const from = range.from + inset;
      const to = range.from + insert.length - inset;
      return {
        changes: { from: range.from, to: range.to, insert },
        range: range.anchor <= range.head ? EditorSelection.range(from, to) : EditorSelection.range(to, from),
      };
    });
    view.dispatch({ ...change, scrollIntoView: true, userEvent: "input" });
    return true;
  };
}

const insertLink: Command = view => {
  const { state } = view;
  const change = state.changeByRange(range => {
    const label = state.sliceDoc(range.from, range.to);
    const cursor = label ? range.from + label.length + 3 : range.from + 1;
    return {
      changes: { from: range.from, to: range.to, insert: `[${label}]()` },
      range: EditorSelection.cursor(cursor),
    };
  });
  view.dispatch({ ...change, scrollIntoView: true, userEvent: "input" });
  return true;
};

interface OpenEditor {
  id: string;
  capture?: NoteCapture;
  parts: NoteMarkdown;
  view: EditorView;
  base: string | null;
  protectedText: string;
  recoveryPath: string | undefined;
  revealCaret?: NoteEditorFocus["revealCaret"];
}

interface ColorField {
  element: HTMLElement;
  value: string;
  setPalette(colors: string[]): void;
}

// A native color well beside a hex field that accepts pasted values with or without #.
function makeColorField(label: string, onChange: () => void): ColorField {
  const element = document.createElement("div");
  element.className = "color-field";
  const caption = document.createElement("span");
  caption.className = "color-field-label";
  caption.textContent = label;
  const well = document.createElement("input");
  well.type = "color";
  well.setAttribute("aria-label", `${label} color picker`);
  const hex = document.createElement("input");
  hex.type = "text";
  hex.className = "color-hex";
  hex.maxLength = 7;
  hex.spellcheck = false;
  hex.autocomplete = "off";
  hex.setAttribute("aria-label", `${label} hex value`);
  const palette = document.createElement("div");
  palette.className = "color-palette";
  palette.setAttribute("role", "group");
  palette.setAttribute("aria-label", `${label} from the color blocks in this World`);
  element.append(caption, well, hex, palette);
  let value = defaultBlockColor;
  const show = (next: string, from?: HTMLInputElement) => {
    value = next;
    if (from !== well) well.value = next.toLowerCase();
    if (from !== hex) hex.value = next;
    delete hex.dataset.invalid;
    for (const chip of palette.querySelectorAll<HTMLButtonElement>("button")) chip.setAttribute("aria-pressed", String(chip.value === next));
  };
  well.addEventListener("input", () => {
    show(normalizeHexColor(well.value) ?? value, well);
    onChange();
  });
  hex.addEventListener("input", () => {
    const next = normalizeHexColor(hex.value);
    if (!next) {
      hex.dataset.invalid = "";
      return;
    }
    show(next, hex);
    onChange();
  });
  hex.addEventListener("blur", () => show(value));
  hex.addEventListener("focus", () => hex.select());
  return {
    element,
    get value() { return value; },
    set value(next: string) { show(normalizeHexColor(next) ?? defaultBlockColor); },
    setPalette(colors) {
      palette.replaceChildren(...colors.map(color => {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.value = color;
        chip.title = color;
        chip.setAttribute("aria-label", color);
        chip.setAttribute("aria-pressed", String(color === value));
        chip.style.setProperty("--chip-color", color);
        chip.addEventListener("click", () => {
          show(color);
          onChange();
        });
        return chip;
      }));
      palette.hidden = !colors.length;
    },
  };
}

const blankItemMessages: Partial<Record<NoteKind, string>> = {
  headline: "Enter a headline title.", tag: "Enter a word for the tag.", list: "Add a title or an item.",
};
const titlePlaceholders: Partial<Record<NoteKind, string>> = {
  headline: "Headline", color: "Name (optional)", tag: "Tag", shape: "Label (optional)", list: "List title (optional)",
};

window.mountLociNoteEditor = (panel, notes, onMarkdown, onStatus, palette = () => []) => {
  const editor = panel.querySelector<HTMLElement>("#note-editor");
  const titleInput = panel.querySelector<HTMLTextAreaElement>("#note-title-input");
  const openCode = panel.querySelector<HTMLButtonElement>("#open-in-code");
  const addImage = panel.querySelector<HTMLButtonElement>("#add-note-image");
  const imageInput = panel.querySelector<HTMLInputElement>("#note-image-input");
  const imagePreview = panel.querySelector<HTMLImageElement>("#note-image-preview");
  const imageLocation = panel.querySelector<HTMLElement>("#note-image-location");
  const imagePath = panel.querySelector<HTMLInputElement>("#note-image-path");
  const copyImagePath = panel.querySelector<HTMLButtonElement>("#copy-note-image-path");
  const revealImage = panel.querySelector<HTMLButtonElement>("#reveal-note-image");
  const saveStatus = panel.querySelector<HTMLElement>("#note-save-status");
  const headlineOptions = panel.querySelector<HTMLElement>("#headline-options");
  const headlineScale = panel.querySelector<HTMLInputElement>("#headline-scale");
  const headlineScaleValue = panel.querySelector<HTMLOutputElement>("#headline-scale-value");
  const headlineOverview = panel.querySelector<HTMLInputElement>("#headline-overview");
  const headlineColorInputs = Array.from(panel.querySelectorAll<HTMLInputElement>('input[name="headline-color"]'));
  if (!editor || !titleInput || !openCode || !saveStatus || !addImage || !imageInput || !imagePreview
    || !imageLocation || !imagePath || !copyImagePath || !revealImage
    || !headlineOptions || !headlineScale || !headlineScaleValue || !headlineOverview || !headlineColorInputs.length) {
    throw new Error("The Loci note editor is missing its controls.");
  }

  const itemOptions = document.createElement("div");
  itemOptions.id = "item-options";
  itemOptions.hidden = true;
  editor.before(itemOptions);
  const blockChanged = () => noteChanged();

  // Color block: one color with a copyable hex value.
  const colorOptions = document.createElement("div");
  colorOptions.className = "item-option-group";
  colorOptions.dataset.kind = "color";
  const blockColor = makeColorField("Color", blockChanged);
  const copyColor = document.createElement("button");
  copyColor.type = "button";
  copyColor.className = "copy-color";
  copyColor.textContent = "Copy hex";
  copyColor.addEventListener("click", () => {
    if (!notes.copyToClipboard) return;
    notes.copyToClipboard({ text: blockColor.value, notes: [] }).then(
      () => showStatus(`Copied ${blockColor.value}`),
      () => showStatus("The color could not be copied."),
    );
  });
  blockColor.element.append(copyColor);
  colorOptions.append(blockColor.element);

  // Tag: one word in a pill, in its own color or the note surface.
  const tagOptions = document.createElement("div");
  tagOptions.className = "item-option-group";
  tagOptions.dataset.kind = "tag";
  const tagColored = document.createElement("input");
  tagColored.type = "checkbox";
  const tagColoredLabel = document.createElement("label");
  tagColoredLabel.className = "item-toggle";
  tagColoredLabel.append(tagColored, " Fill with a color");
  const tagColor = makeColorField("Fill", () => {
    tagColored.checked = true;
    blockChanged();
  });
  tagColored.addEventListener("change", blockChanged);
  tagOptions.append(tagColoredLabel, tagColor.element);

  // Shape: type, size, fill and border.
  const shapeOptions = document.createElement("div");
  shapeOptions.className = "item-option-group";
  shapeOptions.dataset.kind = "shape";
  const shapeTypeGroup = document.createElement("fieldset");
  shapeTypeGroup.className = "segmented";
  const shapeLegend = document.createElement("legend");
  shapeLegend.textContent = "Shape";
  shapeTypeGroup.append(shapeLegend);
  const shapeTypeInputs = shapeTypes.map(type => {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "radio";
    input.name = "shape-type";
    input.value = type;
    label.append(input, type[0].toUpperCase() + type.slice(1));
    shapeTypeGroup.append(label);
    return input;
  });
  const sizeRow = document.createElement("div");
  sizeRow.className = "shape-size";
  const sizeInput = (name: string) => {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "number";
    input.min = String(minShapeSize);
    input.max = String(maxShapeSize);
    input.step = "1";
    label.append(name, input);
    sizeRow.append(label);
    return input;
  };
  const shapeWidth = sizeInput("Width");
  const shapeHeight = sizeInput("Height");
  const shapeFill = makeColorField("Fill", blockChanged);
  const shapeStroke = makeColorField("Border", blockChanged);
  const strokeRow = document.createElement("label");
  strokeRow.className = "shape-stroke-width";
  const shapeStrokeWidth = document.createElement("input");
  shapeStrokeWidth.type = "range";
  shapeStrokeWidth.min = "0";
  shapeStrokeWidth.max = String(maxShapeStroke);
  const shapeStrokeValue = document.createElement("output");
  strokeRow.append("Border width", shapeStrokeWidth, shapeStrokeValue);
  shapeOptions.append(shapeTypeGroup, sizeRow, shapeFill.element, shapeStroke.element, strokeRow);
  for (const input of shapeTypeInputs) input.addEventListener("change", () => {
    syncShapeSizeInputs();
    blockChanged();
  });
  for (const input of [shapeWidth, shapeHeight]) input.addEventListener("input", () => {
    if (!input.validity.valid || !input.value) return;
    const square = shapeTypeInputs.find(item => item.checked)?.value !== "rectangle";
    if (square) (input === shapeWidth ? shapeHeight : shapeWidth).value = input.value;
    blockChanged();
  });
  shapeStrokeWidth.addEventListener("input", () => {
    shapeStrokeValue.value = `${shapeStrokeWidth.value} px`;
    blockChanged();
  });

  function syncShapeSizeInputs(): void {
    const square = shapeTypeInputs.find(item => item.checked)?.value !== "rectangle";
    if (square) shapeHeight.value = shapeWidth.value = String(Math.max(shapeWidth.valueAsNumber || 0, shapeHeight.valueAsNumber || 0));
  }

  // List: one row per item. Enter adds a row, Tab nests it and Alt+Up or Alt+Down moves it.
  const listOptions = document.createElement("div");
  listOptions.className = "item-option-group";
  listOptions.dataset.kind = "list";
  const listStyleGroup = document.createElement("fieldset");
  listStyleGroup.className = "segmented";
  const listLegend = document.createElement("legend");
  listLegend.textContent = "Style";
  listStyleGroup.append(listLegend);
  const listStyleInputs = (["bullets", "numbers", "checks"] as const).map(style => {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "radio";
    input.name = "list-style";
    input.value = style;
    label.append(input, { bullets: "Bullets", numbers: "Numbers", checks: "Checklist" }[style]);
    listStyleGroup.append(label);
    input.addEventListener("change", () => {
      listRows.dataset.style = style;
      renumberList();
      blockChanged();
    });
    return input;
  });
  const listRows = document.createElement("ol");
  listRows.className = "list-rows";
  listRows.setAttribute("aria-label", "List items");
  const addListItem = document.createElement("button");
  addListItem.type = "button";
  addListItem.className = "add-list-item";
  addListItem.textContent = "+ Add item";
  addListItem.addEventListener("click", () => {
    const last = listRows.lastElementChild as HTMLLIElement | null;
    focusRow(insertListRow({ text: "", depth: 0, checked: false }, null));
    if (last) renumberList();
    blockChanged();
  });
  const listHint = document.createElement("p");
  listHint.className = "list-hint";
  listHint.textContent = "Enter adds · Tab nests · Alt+↑↓ moves · Ctrl+Enter checks";
  listOptions.append(listStyleGroup, listRows, addListItem, listHint);
  itemOptions.append(colorOptions, tagOptions, shapeOptions, listOptions);

  function listStyle(): ListStyle {
    return (listStyleInputs.find(input => input.checked)?.value as ListStyle | undefined) ?? "bullets";
  }

  function rowParts(row: Element): { input: HTMLInputElement; check: HTMLInputElement } {
    return { input: row.querySelector<HTMLInputElement>(".list-item-text")!, check: row.querySelector<HTMLInputElement>(".list-item-check")! };
  }

  function rowDepth(row: Element | null): number {
    return row instanceof HTMLElement ? Number(row.dataset.depth ?? 0) : -1;
  }

  function setRowDepth(row: HTMLElement, depth: number): void {
    const above = rowDepth(row.previousElementSibling);
    row.dataset.depth = String(Math.max(0, Math.min(maxListDepth, above + 1, depth)));
  }

  function insertListRow(item: ListItem, after: Element | null): HTMLLIElement {
    const row = document.createElement("li");
    row.className = "list-row";
    const check = document.createElement("input");
    check.type = "checkbox";
    check.className = "list-item-check";
    check.checked = item.checked;
    check.setAttribute("aria-label", "Done");
    const marker = document.createElement("span");
    marker.className = "list-row-marker";
    marker.setAttribute("aria-hidden", "true");
    const input = document.createElement("input");
    input.type = "text";
    input.className = "list-item-text";
    input.value = item.text;
    input.placeholder = "List item";
    input.setAttribute("aria-label", "List item");
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "remove-list-item";
    remove.textContent = "×";
    remove.title = "Remove item";
    remove.setAttribute("aria-label", "Remove item");
    row.append(check, marker, input, remove);
    if (after) after.after(row);
    else listRows.append(row);
    setRowDepth(row, item.depth);
    check.addEventListener("change", blockChanged);
    input.addEventListener("input", event => {
      uiSounds.typed(event);
      blockChanged();
    });
    input.addEventListener("keydown", event => listKeydown(row, input, event));
    input.addEventListener("paste", event => pasteListRows(row, input, event));
    remove.addEventListener("click", () => {
      const next = (row.nextElementSibling ?? row.previousElementSibling) as HTMLElement | null;
      row.remove();
      renumberList();
      if (next) focusRow(next);
      else addListItem.focus();
      blockChanged();
    });
    return row;
  }

  function rowBlock(row: Element): Element[] {
    const block = [row];
    for (let item = row.nextElementSibling; item && rowDepth(item) > rowDepth(row); item = item.nextElementSibling) block.push(item);
    return block;
  }

  function focusRow(row: Element, caret?: number): void {
    const { input } = rowParts(row);
    input.focus();
    const position = caret ?? input.value.length;
    input.setSelectionRange(position, position);
  }

  // Numbers and nesting limits follow the rows above each item.
  function renumberList(): void {
    const counters: number[] = [];
    for (const row of listRows.children) {
      if (!(row instanceof HTMLElement)) continue;
      setRowDepth(row, rowDepth(row));
      const depth = rowDepth(row);
      counters.length = depth + 1;
      counters[depth] = (counters[depth] ?? 0) + 1;
      const marker = row.querySelector<HTMLElement>(".list-row-marker")!;
      marker.textContent = listStyle() === "numbers" ? `${counters[depth]}.` : ["•", "◦", "▪", "–"][depth];
    }
  }

  function listKeydown(row: HTMLLIElement, input: HTMLInputElement, event: KeyboardEvent): void {
    if (event.isComposing) return;
    const previous = row.previousElementSibling as HTMLElement | null;
    const next = row.nextElementSibling as HTMLElement | null;
    const atStart = input.selectionStart === 0 && input.selectionEnd === 0;
    let handled = true;
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      const { check } = rowParts(row);
      check.checked = !check.checked;
      blockChanged();
    } else if (event.key === "Enter" && !event.shiftKey) {
      if (!input.value && rowDepth(row) > 0) {
        setRowDepth(row, rowDepth(row) - 1);
      } else {
        const caret = input.selectionStart ?? input.value.length;
        const rest = input.value.slice(caret);
        input.value = input.value.slice(0, caret);
        focusRow(insertListRow({ text: rest, depth: rowDepth(row), checked: false }, row), 0);
      }
      renumberList();
      blockChanged();
    } else if (event.key === "Tab") {
      setRowDepth(row, rowDepth(row) + (event.shiftKey ? -1 : 1));
      renumberList();
      blockChanged();
    } else if (event.key === "Backspace" && atStart && rowDepth(row) > 0) {
      setRowDepth(row, rowDepth(row) - 1);
      renumberList();
      blockChanged();
    } else if (event.key === "Backspace" && atStart && previous) {
      const { input: above } = rowParts(previous);
      const caret = above.value.length;
      above.value += input.value;
      row.remove();
      focusRow(previous, caret);
      renumberList();
      blockChanged();
    } else if (event.key === "ArrowUp" && event.altKey && previous) {
      // An item moves with the items nested under it, past the whole item above.
      let target: Element | null = previous;
      while (target && rowDepth(target) > rowDepth(row)) target = target.previousElementSibling;
      (target ?? previous).before(...rowBlock(row));
      input.focus();
      renumberList();
      blockChanged();
    } else if (event.key === "ArrowDown" && event.altKey) {
      const block = rowBlock(row);
      const after = block.at(-1)!.nextElementSibling;
      if (after) {
        rowBlock(after).at(-1)!.after(...block);
        input.focus();
        renumberList();
        blockChanged();
      }
    } else if (event.key === "ArrowUp" && previous) {
      focusRow(previous, Math.min(input.selectionStart ?? 0, rowParts(previous).input.value.length));
    } else if (event.key === "ArrowDown" && next) {
      focusRow(next, Math.min(input.selectionStart ?? 0, rowParts(next).input.value.length));
    } else if (event.key === "ArrowUp" && !previous) {
      titleInput!.focus();
    } else {
      handled = false;
    }
    if (handled) event.preventDefault();
  }

  // Pasting several lines adds one item per line and drops their list markers.
  function pasteListRows(row: HTMLLIElement, input: HTMLInputElement, event: ClipboardEvent): void {
    const text = event.clipboardData?.getData("text/plain") ?? "";
    const lines = text.split(/\r?\n/).filter(line => line.trim());
    if (lines.length < 2) return;
    event.preventDefault();
    const parsed = readList(lines.join("\n"))?.items
      ?? lines.map(line => ({ text: line.trim(), depth: 0, checked: false }));
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? start;
    const tail = input.value.slice(end);
    input.value = input.value.slice(0, start) + parsed[0].text;
    let last: HTMLLIElement = row;
    for (const item of parsed.slice(1)) last = insertListRow({ ...item, depth: rowDepth(row) + item.depth }, last);
    rowParts(last).input.value += tail;
    focusRow(last, rowParts(last).input.value.length - tail.length);
    renumberList();
    blockChanged();
  }

  function listControls(): MapList {
    const items = Array.from(listRows.children, row => {
      const { input, check } = rowParts(row);
      return { text: input.value, depth: rowDepth(row), checked: check.checked };
    });
    return { style: listStyle(), items };
  }

  function shapeControls(base: ShapeStyle): ShapeStyle {
    const shape = (shapeTypeInputs.find(input => input.checked)?.value as ShapeType | undefined) ?? base.shape;
    const size = (input: HTMLInputElement, fallback: number) => input.validity.valid && input.value
      ? Math.min(maxShapeSize, Math.max(minShapeSize, Math.round(input.valueAsNumber))) : fallback;
    return {
      shape, width: size(shapeWidth, base.width), height: size(shapeHeight, base.height),
      fill: shapeFill.value, stroke: shapeStroke.value, strokeWidth: shapeStrokeWidth.valueAsNumber,
    };
  }

  function syncItemOptions(parts: NoteMarkdown): void {
    itemOptions.hidden = parts.kind === "note" || parts.kind === "headline";
    for (const group of [colorOptions, tagOptions, shapeOptions, listOptions]) group.hidden = group.dataset.kind !== parts.kind;
    const colors = palette();
    for (const field of [tagColor, shapeFill, shapeStroke]) field.setPalette(colors);
    blockColor.setPalette([]);
    if (parts.kind === "color") blockColor.value = parts.color!;
    if (parts.kind === "tag") {
      tagColored.checked = Boolean(parts.tagStyle?.color);
      tagColor.value = parts.tagStyle?.color ?? colors[0] ?? defaultBlockColor;
    }
    if (parts.kind === "shape") {
      const style = parts.shapeStyle!;
      for (const input of shapeTypeInputs) input.checked = input.value === style.shape;
      shapeWidth.value = String(style.width);
      shapeHeight.value = String(style.height);
      shapeFill.value = style.fill;
      shapeStroke.value = style.stroke;
      shapeStrokeWidth.value = String(style.strokeWidth);
      shapeStrokeValue.value = `${style.strokeWidth} px`;
    }
    if (parts.kind === "list") {
      const list = parts.list!;
      for (const input of listStyleInputs) input.checked = input.value === list.style;
      listRows.dataset.style = list.style;
      listRows.replaceChildren();
      let last: HTMLLIElement | null = null;
      for (const item of list.items.length ? list.items : [{ text: "", depth: 0, checked: false }]) last = insertListRow(item, last);
      renumberList();
    }
  }

  let active: OpenEditor | undefined;
  let timer: number | undefined;
  let pending: Promise<boolean> | undefined;
  let importingImage: Promise<void> | undefined;
  let handingOff = false;
  let titleComposing = false;
  let locatedImage: string | undefined;

  function showStatus(message: string): void {
    saveStatus!.textContent = message;
  }

  function editorBody(note: NoteMarkdown): string {
    return panel.dataset.inline === undefined ? note.body : notePassageText(note.body).replace(/\n/g, note.lineBreak);
  }

  // Ctrl+Enter asks the map to save this note and start the next line below it.
  function requestNextLine(): boolean {
    panel.dispatchEvent(new CustomEvent("loci-next-line", { bubbles: true }));
    return true;
  }

  function makeState(note: NoteMarkdown, selection = 0): EditorState {
    const { lineBreak } = note;
    const body = editorBody(note);
    return EditorState.create({
      doc: body,
      selection: { anchor: Math.min(selection, body.split(lineBreak).join("\n").length) },
      extensions: [
        EditorState.lineSeparator.of(lineBreak),
        EditorView.cspNonce.of("loci-note-editor"),
        EditorView.contentAttributes.of({
          "aria-label": "Note Markdown",
          "aria-keyshortcuts": "Control+B Control+I Control+K",
          spellcheck: "true",
        }),
        EditorView.lineWrapping,
        EditorView.theme({}, { dark: true }),
        history(),
        markdown(),
        panel.dataset.inline === undefined ? syntaxHighlighting(classHighlighter) : [],
        keymap.of([
          { key: "Mod-b", run: toggleEmphasis("**"), preventDefault: true },
          { key: "Mod-i", run: toggleEmphasis("*"), preventDefault: true },
          { key: "Mod-k", run: insertLink, preventDefault: true },
          { key: "Mod-s", run: () => { void flush(); return true; }, preventDefault: true },
          { key: "Mod-Enter", run: requestNextLine, preventDefault: true },
          ...defaultKeymap,
          ...historyKeymap,
        ]),
        EditorView.updateListener.of(update => {
          if (update.docChanged) noteChanged();
          // Only edits made in the focused editor tick. Text carried over from the
          // radial menu lands before focus, so its first character sounds once.
          if (update.docChanged && update.view.hasFocus) {
            if (update.transactions.some(tr => tr.isUserEvent("delete"))) uiSounds.keystroke(true);
            else if (update.transactions.some(tr => tr.isUserEvent("input"))) uiSounds.keystroke(false);
          }
          if (update.docChanged || update.selectionSet) revealCaret();
        }),
      ],
    });
  }

  function editorMarkdown(session: OpenEditor): string {
    const { parts } = session;
    const title = titleInput!.value;
    switch (parts.kind) {
      case "headline": return writeHeadlineMarkdown(parts, title, headlineControls());
      case "color": return writeColorMarkdown(parts, title, blockColor.value);
      case "tag": return writeTagMarkdown(parts, title, tagColored.checked ? { color: tagColor.value } : {});
      case "shape": return writeShapeMarkdown(parts, title, shapeControls(parts.shapeStyle!));
      case "list": return writeListMarkdown(parts, title, listControls());
    }
    const body = session.view.state.sliceDoc();
    const metadata = panel.dataset.inline === undefined ? "" : session.parts.body.slice(0, frontMatterLength(session.parts.body));
    return writeNoteMarkdown(session.parts, titleInput!.value, metadata + body);
  }

  function headlineControls(): HeadlineStyle {
    const selected = headlineColorInputs.find(input => input.checked)?.value;
    return {
      scale: headlineScale!.valueAsNumber,
      color: headlineColors.find(color => color === selected) ?? defaultHeadlineStyle.color,
      showInOverview: headlineOverview!.checked,
    };
  }

  function updateHeadlinePreview(style: HeadlineStyle): void {
    headlineScaleValue!.value = `${style.scale}%`;
    titleInput!.style.setProperty("--headline-scale", String(style.scale / 100));
    titleInput!.dataset.headlineColor = style.color;
  }

  function syncEditorMode(parts: NoteMarkdown): void {
    panel.dataset.noteKind = parts.kind;
    const style = parts.headlineStyle;
    editor!.hidden = parts.kind !== "note";
    addImage!.hidden = parts.kind !== "note";
    headlineOptions!.hidden = !style;
    syncItemOptions(parts);
    titleInput!.setAttribute("aria-label", parts.kind === "note" ? "Note title" : titlePlaceholders[parts.kind]!.replace(" (optional)", ""));
    if (style) {
      headlineScale!.value = String(style.scale);
      headlineOverview!.checked = style.showInOverview;
      for (const input of headlineColorInputs) input.checked = input.value === style.color;
      updateHeadlinePreview(style);
    } else {
      titleInput!.style.removeProperty("--headline-scale");
      delete titleInput!.dataset.headlineColor;
    }
  }

  function syncTitlePlaceholder(markdown: string): void {
    if (panel.dataset.inline !== undefined) {
      panel.dataset.hasTitle = String(Boolean(titleInput!.value.trim()));
      titleInput!.placeholder = "Add title";
      return;
    }
    const kind = active?.parts.kind ?? "note";
    if (kind !== "note") titleInput!.placeholder = titlePlaceholders[kind]!;
    else if (!titleInput!.value) titleInput!.placeholder = markdownTitle(markdown);
  }

  function revealCaret(): void {
    const session = active;
    if (!session?.revealCaret || !session.view.hasFocus) return;
    session.view.requestMeasure({
      key: session,
      read: view => view.coordsAtPos(view.state.selection.main.head),
      write: bounds => {
        if (bounds && active === session && session.view.hasFocus) session.revealCaret?.(bounds);
      },
    });
  }

  function syncImagePreview(markdown: string): void {
    const { image } = noteMapContent(markdown);
    imagePreview!.style.height = panel.dataset.inline === undefined
      ? "" : passageImageHeight(image, parseFloat(panel.style.width)) + "px";
    showLocalNoteImage(imagePreview!, image, notes);
    syncImageLocation(panel.dataset.inline === undefined ? image?.name : undefined);
  }

  // Shows where Loci keeps the previewed image, so the writer can reuse the file elsewhere.
  function syncImageLocation(name: string | undefined): void {
    if (name === locatedImage) return;
    locatedImage = name;
    imageLocation!.hidden = true;
    imagePath!.value = "";
    if (!name || !notes.imagePath) return;
    void notes.imagePath(name).then(path => {
      if (locatedImage !== name || !path) return;
      imagePath!.value = path;
      imagePath!.title = path;
      imageLocation!.hidden = false;
    }, () => { /* A missing file keeps the row hidden. */ });
  }

  function noteChanged(): void {
    if (!active) return;
    const markdown = editorMarkdown(active);
    syncTitlePlaceholder(markdown);
    syncImagePreview(markdown);
    const hasText = Boolean(markdown.trim());
    const structured = active.parts.kind !== "note";
    openCode!.disabled = !hasText && (Boolean(active.capture) || structured);
    if (!hasText && (!active.id || structured)) {
      window.clearTimeout(timer);
      showStatus(structured && !active.capture ? blankItemMessages[active.parts.kind] ?? "" : "");
    } else {
      showStatus("Saving…");
      scheduleSave();
    }
  }

  function scheduleSave(): void {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      if (titleComposing || active?.view.composing) scheduleSave();
      else void flush();
    }, 650);
  }

  async function save(session: OpenEditor): Promise<boolean> {
    while (active === session) {
      const text = editorMarkdown(session);
      if (!text && session.parts.kind !== "note" && !session.capture) {
        showStatus(blankItemMessages[session.parts.kind] ?? "");
        return false;
      }
      if (!session.id && !text.trim()) {
        showStatus("");
        return true;
      }
      if (text === session.protectedText) {
        if (!session.recoveryPath) showStatus(session.base === null ? "The Markdown file is missing." : "Saved");
        return true;
      }
      showStatus("Saving…");
      try {
        if (!session.id && session.capture) {
          const placement = session.capture.placementFor(text);
          const created = await notes.create(placement, text);
          session.id = created.id;
          session.base = created.markdown;
          session.protectedText = created.markdown;
          session.capture.onCreated(created, placement);
          continue;
        }
        const result = await notes.save(session.id, session.base, text);
        session.protectedText = text;
        if (result.kind === "conflict") {
          session.recoveryPath = result.recoveryPath;
          if (result.markdown !== null) onMarkdown(session.id, result.markdown);
          const message = `The note changed on disk. Your edits were saved to ${result.recoveryPath}`;
          showStatus(message);
          onStatus(message);
        } else {
          session.base = text;
          session.recoveryPath = undefined;
          onMarkdown(session.id, text);
        }
      } catch {
        showStatus("Could not save. Your edits are still here. Press Ctrl+S to retry.");
        return false;
      }
    }
    return true;
  }

  async function flush(): Promise<boolean> {
    if (importingImage) await importingImage;
    window.clearTimeout(timer);
    if (!active) return true;
    pending ??= save(active).finally(() => { pending = undefined; });
    return pending;
  }

  async function finish(): Promise<boolean> {
    const session = active;
    if (!await flush()) return false;
    if (!session?.capture || active !== session || session.recoveryPath || editorMarkdown(session).trim()) return true;
    if (!session.id) return true;
    try {
      const result = notes.discardEmpty(session.id);
      if (result.error) {
        showStatus(result.error);
        return false;
      }
      if (result.discarded) {
        session.id = "";
        session.capture.onDiscard();
      }
      return true;
    } catch {
      showStatus("The empty note could not be moved to the deletion pile.");
      return false;
    }
  }

  async function refresh(): Promise<void> {
    const session = active;
    if (!session?.id || pending || importingImage || session.recoveryPath || titleComposing || session.view.composing
      || editorMarkdown(session) !== session.protectedText) return;
    const base = session.base;
    try {
      const latest = await notes.read(session.id);
      if (active !== session || pending || session.base !== base || titleComposing || session.view.composing
        || editorMarkdown(session) !== session.protectedText || latest === base) return;
      session.base = latest;
      if (latest === null) {
        showStatus("The Markdown file is missing. Further edits will be saved to a recovery copy.");
        return;
      }
      const parts = splitNoteMarkdown(latest);
      session.parts = parts;
      titleInput!.value = parts.title;
      syncEditorMode(parts);
      const state = session.view.state;
      if (state.sliceDoc() !== editorBody(parts) || state.lineBreak !== parts.lineBreak) {
        session.view.setState(makeState(parts, state.selection.main.head));
      }
      session.protectedText = editorMarkdown(session);
      syncTitlePlaceholder(session.protectedText);
      syncImagePreview(session.protectedText);
      onMarkdown(session.id, latest);
      showStatus("Updated from disk");
    } catch {
      if (active === session && !pending) showStatus("The Markdown file could not be checked for changes.");
    }
  }

  titleInput.addEventListener("input", event => {
    uiSounds.typed(event);
    if (active?.parts.kind === "tag" && /\s/.test(titleInput.value)) {
      const caret = titleInput.selectionStart;
      titleInput.value = titleInput.value.replace(/\s/g, "-");
      titleInput.setSelectionRange(caret, caret);
    }
    const value = titleInput.value;
    if (value.includes("\n")) {
      const caret = value.slice(0, titleInput.selectionStart).replace(/\n/g, "").length;
      titleInput.value = value.replace(/\n/g, "");
      titleInput.setSelectionRange(caret, caret);
    }
    noteChanged();
  });
  function headlineStyleChanged(): void {
    if (active?.parts.kind !== "headline") return;
    updateHeadlinePreview(headlineControls());
    noteChanged();
  }
  headlineScale.addEventListener("input", headlineStyleChanged);
  headlineOverview.addEventListener("change", headlineStyleChanged);
  for (const input of headlineColorInputs) input.addEventListener("change", headlineStyleChanged);
  titleInput.addEventListener("compositionstart", () => { titleComposing = true; });
  titleInput.addEventListener("compositionend", () => {
    titleComposing = false;
    noteChanged();
  });
  titleInput.addEventListener("keydown", event => {
    if (event.isComposing) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      void flush();
    } else if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      requestNextLine();
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (active?.parts.kind === "note") active.view.focus();
      else if (active?.parts.kind === "list") focusRow(listRows.firstElementChild ?? insertListRow({ text: "", depth: 0, checked: false }, null), 0);
      else void flush();
    }
  });

  openCode.addEventListener("click", async () => {
    const session = active;
    if (!session || handingOff) return;
    handingOff = true;
    try {
      if (await flush() && active === session && session.id && !openCode.disabled) await notes.openInCode(session.id);
    } catch {
      if (active === session) showStatus("Could not open VS Code. Check that the desktop app is installed.");
    } finally {
      handingOff = false;
    }
  });

  async function addImages(files: File[]): Promise<void> {
    const session = active;
    if (!session || session.parts.kind !== "note" || !files.length) return;
    const previous = importingImage;
    addImage!.disabled = true;
    const queued = (async () => {
      await previous;
      if (active !== session || session.parts.kind !== "note") return;
      showStatus(files.length === 1 ? "Adding image…" : "Adding images…");
      const { references, failures } = await importImageReferences(notes, files);
      if (active !== session) return;
      if (!references.length) {
        showStatus(failures[0]);
        return;
      }
      const state = session.view.state;
      const content = state.toText(imageReferenceSuffix(state.doc.toString(), references, state.lineBreak));
      session.view.dispatch({
        changes: { from: state.doc.length, insert: content },
        selection: { anchor: state.doc.length + content.length },
        userEvent: "input",
      });
      session.view.focus();
      if (failures.length) onStatus(failures[0]);
    })().catch(() => {
      if (active === session) showStatus("The images could not be added to this note.");
    }).finally(() => {
      if (importingImage === queued) {
        importingImage = undefined;
        addImage!.disabled = false;
      }
    });
    importingImage = queued;
    await queued;
  }

  addImage.addEventListener("click", () => imageInput.click());
  imageInput.addEventListener("change", () => {
    const files = Array.from(imageInput.files ?? []);
    imageInput.value = "";
    void addImages(files);
  });

  imagePath.addEventListener("focus", () => imagePath.select());
  copyImagePath.addEventListener("click", () => {
    if (!imagePath.value || !notes.copyToClipboard) return;
    notes.copyToClipboard({ text: imagePath.value, notes: [] }).then(
      () => showStatus("Image path copied"),
      () => showStatus("The image path could not be copied."),
    );
  });
  revealImage.addEventListener("click", () => {
    if (locatedImage) notes.revealImage?.(locatedImage).catch(() => showStatus("The image file could not be shown."));
  });
  // Pasted images attach to the note like dropped ones. Text paste stays with the editor.
  editor.addEventListener("paste", event => {
    const files = Array.from(event.clipboardData?.files ?? []).filter(file => file.type.startsWith("image/"));
    if (!files.length || !active || active.parts.kind !== "note") return;
    event.preventDefault();
    void addImages(files);
  }, true);

  window.addEventListener("focus", () => { void refresh(); });

  return {
    open(note, capture, focus) {
      const markdown = capture ? captureTemplate(capture.kind) : note.markdown;
      const parts = splitNoteMarkdown(markdown);
      titleInput.value = parts.title;
      const state = makeState(parts);
      const view = new EditorView({ state, parent: editor });
      active = {
        id: note.id, capture, parts, view, base: markdown,
        protectedText: "",
        recoveryPath: undefined,
        revealCaret: focus?.revealCaret,
      };
      syncEditorMode(parts);
      // A new color or shape is worth keeping as it opens, so it saves even if nothing changes.
      active.protectedText = capture && (parts.kind === "color" || parts.kind === "shape") ? "" : editorMarkdown(active);
      syncTitlePlaceholder(active.protectedText);
      syncImagePreview(active.protectedText);
      openCode.disabled = Boolean(capture);
      showStatus(capture ? "" : "Saved");
      if (capture && note.markdown) {
        const input = state.toText(note.markdown);
        view.dispatch({
          changes: { from: 0, insert: input },
          selection: { anchor: input.length },
          userEvent: "input.type",
        });
      }
      if (parts.kind === "color") {
        blockColor.element.querySelector<HTMLInputElement>(".color-hex")!.focus();
      } else if (parts.kind === "list" && !focus?.title) {
        const rows = listRows.children;
        focusRow(rows[parts.list!.items.length ? rows.length - 1 : 0]);
      } else if (parts.kind !== "note" || focus?.title) {
        titleInput.focus({ preventScroll: Boolean(focus) });
      } else {
        if (focus?.point) {
          const anchor = view.posAtCoords(focus.point, false);
          view.dispatch({ selection: { anchor } });
        }
        view.focus();
      }
      if (capture && !active.protectedText && editorMarkdown(active)) noteChanged();
      void refresh();
    },
    addImages,
    flush,
    finish,
    dismiss() {
      window.clearTimeout(timer);
      active?.view.destroy();
      active = undefined;
      delete panel.dataset.noteKind;
      delete panel.dataset.hasTitle;
      imagePreview.style.height = "";
      showLocalNoteImage(imagePreview, undefined, notes);
      syncImageLocation(undefined);
      titleComposing = false;
    },
  };
};
