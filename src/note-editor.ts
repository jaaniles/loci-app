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

window.mountLociNoteEditor = (panel, notes, onMarkdown, onStatus) => {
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
    if (session.parts.kind === "headline") {
      return writeHeadlineMarkdown(session.parts, titleInput!.value, headlineControls());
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
    editor!.hidden = Boolean(style);
    addImage!.hidden = Boolean(style);
    headlineOptions!.hidden = !style;
    titleInput!.setAttribute("aria-label", style ? "Headline title" : "Note title");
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
    if (!titleInput!.value) titleInput!.placeholder = active?.parts.kind === "headline" ? "Headline" : markdownTitle(markdown);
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
    const headline = active.parts.kind === "headline";
    openCode!.disabled = !hasText && (Boolean(active.capture) || headline);
    if (!hasText && (!active.id || headline)) {
      window.clearTimeout(timer);
      showStatus(headline && !active.capture ? "Enter a headline title." : "");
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
      if (!text && session.parts.kind === "headline" && !session.capture) {
        showStatus("Enter a headline title.");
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
      if (active?.parts.kind === "headline") void flush();
      else active?.view.focus();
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
    if (!session || session.parts.kind === "headline" || !files.length) return;
    const previous = importingImage;
    addImage!.disabled = true;
    const queued = (async () => {
      await previous;
      if (active !== session || session.parts.kind === "headline") return;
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
    if (!files.length || !active || active.parts.kind === "headline") return;
    event.preventDefault();
    void addImages(files);
  }, true);

  window.addEventListener("focus", () => { void refresh(); });

  return {
    open(note, capture, focus) {
      const markdown = capture ? (capture.kind === "headline" ? headlineFrontMatter : "") : note.markdown;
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
      active.protectedText = editorMarkdown(active);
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
      if (parts.kind === "headline" || focus?.title) {
        titleInput.focus({ preventScroll: Boolean(focus) });
      } else {
        if (focus?.point) {
          const anchor = view.posAtCoords(focus.point, false);
          view.dispatch({ selection: { anchor } });
        }
        view.focus();
      }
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
