function mountDeletionPile(
  board: HTMLElement, dialog: HTMLDialogElement, openButton: HTMLButtonElement, notes: NotesBridge,
  nextLimboPosition: (note: StoredNote) => LayoutPoint, onRestore: (note: RestoredNote) => void,
): void {
  const close = board.querySelector<HTMLButtonElement>("#close-deletion-pile")!;
  const empty = board.querySelector<HTMLButtonElement>("#empty-deletion-pile")!;
  const list = board.querySelector<HTMLUListElement>("#deleted-notes")!;
  const status = board.querySelector<HTMLElement>("#deletion-pile-status")!;
  let entries: StoredNote[] = [];
  let busy = false;

  function render(): void {
    const rows = entries.map(note => {
      const row = document.createElement("li");
      const title = document.createElement("span");
      title.textContent = markdownTitle(note.markdown);
      const actions = document.createElement("div");
      actions.className = "pile-note-actions";
      const restore = document.createElement("button");
      restore.type = "button";
      restore.textContent = "Restore";
      restore.setAttribute("aria-label", `Restore ${title.textContent}`);
      restore.addEventListener("click", () => resolveEntry(note, restore, async () => {
        onRestore(await notes.restoreDeleted(note.id, nextLimboPosition(note)));
        return true;
      }, "The note could not be restored."));
      const purge = document.createElement("button");
      purge.type = "button";
      purge.className = "destructive";
      purge.textContent = "Delete…";
      purge.setAttribute("aria-label", `Permanently delete ${title.textContent}`);
      purge.addEventListener("click", () => resolveEntry(note, purge, async () => {
        const purged = await notes.purgeDeleted(note.id);
        if (purged) uiSounds.play("delete");
        return purged;
      }, "The note could not be permanently deleted."));
      actions.append(restore, purge);
      row.append(title, actions);
      return row;
    });
    list.replaceChildren(...rows);
    status.textContent = entries.length ? "" : "The deletion pile is empty.";
  }

  async function resolveEntry(
    note: StoredNote, trigger: HTMLButtonElement, operation: () => Promise<boolean>, error: string,
  ): Promise<void> {
    const index = entries.indexOf(note);
    await run(async () => {
      if (!await operation()) return;
      entries = entries.filter(entry => entry !== note);
      render();
    }, error);
    if (!dialog.open) return;
    if (entries.includes(note)) trigger.focus();
    else (list.children[Math.min(index, entries.length - 1)]?.querySelector("button") ?? close).focus();
  }

  async function run(operation: () => Promise<void>, error: string): Promise<void> {
    if (busy) return;
    busy = true;
    list.inert = true;
    empty.disabled = true;
    try {
      await operation();
    } catch {
      status.textContent = error;
    } finally {
      busy = false;
      list.inert = false;
      empty.disabled = entries.length === 0;
    }
  }

  openButton.addEventListener("click", async () => {
    if (busy || dialog.open) return;
    entries = [];
    list.replaceChildren();
    status.textContent = "Loading notes…";
    dialog.showModal();
    await run(async () => {
      entries = await notes.listDeletionPile();
      entries.sort((a, b) => markdownTitle(a.markdown).localeCompare(markdownTitle(b.markdown)));
      render();
    }, "The deletion pile could not be opened.");
  });

  close.addEventListener("click", () => dialog.close());
  empty.addEventListener("click", async () => {
    await run(async () => {
      const result = await notes.emptyDeletionPile();
      // The count is what remains, so a declined confirmation leaves it unchanged.
      if (result.count < entries.length) uiSounds.play("delete");
      if (result.count === 0) entries = [];
      else if (result.failed || entries.length !== result.count) entries = await notes.listDeletionPile();
      render();
      if (result.failed) status.textContent = "Some notes could not be permanently deleted.";
    }, "The deletion pile could not be emptied.");
    if (dialog.open) (empty.disabled ? close : empty).focus();
  });
}
