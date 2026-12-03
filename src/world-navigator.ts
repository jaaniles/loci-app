function mountWorldNavigator(
  board: HTMLElement, worlds: WorldsBridge, state: WorldState,
  beforeLeave: (deleting: boolean) => Promise<string | undefined>,
  showMapStatus: (message: string) => void,
): void {
  const opener = board.querySelector<HTMLButtonElement>("#open-worlds")!;
  const switcher = board.querySelector<HTMLElement>("#world-switcher")!;
  const current = board.querySelector<HTMLElement>("#current-world")!;
  const managedName = board.querySelector<HTMLElement>("#managed-world-name")!;
  const list = board.querySelector<HTMLUListElement>("#world-list")!;
  const settings = board.querySelector<HTMLDialogElement>("#settings")!;
  const tools = board.querySelector<HTMLElement>("#world-tools")!;
  const create = board.querySelector<HTMLButtonElement>("#new-world")!;
  const rename = board.querySelector<HTMLButtonElement>("#rename-world")!;
  const remove = board.querySelector<HTMLButtonElement>("#delete-world")!;
  const form = board.querySelector<HTMLFormElement>("#world-name-form")!;
  const input = board.querySelector<HTMLInputElement>("#world-name")!;
  const cancel = board.querySelector<HTMLButtonElement>("#cancel-world-name")!;
  const submit = board.querySelector<HTMLButtonElement>("#save-world-name")!;
  const status = board.querySelector<HTMLElement>("#world-status")!;
  let nameAction: "create" | "rename" | undefined;
  let busy = false;

  function activeWorld(): WorldSummary {
    return state.worlds.find(world => world.id === state.activeId)!;
  }

  function render(): void {
    const active = activeWorld();
    current.textContent = active.name;
    managedName.textContent = active.name;
    opener.setAttribute("aria-label", `World ${active.name}, switch Worlds`);
    opener.title = `Switch World (${active.name})`;
    rename.setAttribute("aria-label", `Rename ${active.name}`);
    remove.setAttribute("aria-label", `Delete ${active.name}`);
    list.replaceChildren(...state.worlds.map(world => {
      const row = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = world.name;
      if (world.id === active.id) {
        button.setAttribute("aria-current", "true");
        button.disabled = true;
      } else {
        button.addEventListener("click", () => run(button, "The World could not be opened.",
          () => leave(false, async () => { await worlds.select(world.id); return true; })));
      }
      row.append(button);
      return row;
    }));
  }

  async function leave(deleting: boolean, operation: () => Promise<boolean>): Promise<boolean> {
    const error = await beforeLeave(deleting);
    if (error) {
      showError(error);
      return false;
    }
    return operation();
  }

  function showError(message: string): void {
    if (settings.open) status.textContent = message;
    else showMapStatus(message);
  }

  async function run(trigger: HTMLElement, error: string, operation: () => Promise<boolean>): Promise<void> {
    if (busy) return;
    busy = true;
    status.textContent = "";
    board.inert = true;
    settings.inert = settings.open;
    try {
      if (await operation()) {
        window.location.reload();
        return;
      }
    } catch {
      showError(error);
    }
    busy = false;
    board.inert = false;
    settings.inert = false;
    let target = trigger;
    if (trigger === input && form.hidden) target = nameButton();
    else if (switcher.contains(trigger) && !switcher.matches(":popover-open")) target = opener;
    target.focus({ preventScroll: true });
  }

  function nameButton(): HTMLButtonElement {
    return nameAction === "rename" ? rename : create;
  }

  function openName(action: "create" | "rename"): void {
    nameAction = action;
    status.textContent = "";
    input.value = action === "rename" ? activeWorld().name : "";
    submit.textContent = action === "rename" ? "Save name" : "Create World";
    form.hidden = false;
    input.focus();
    input.select();
  }

  create.addEventListener("click", () => openName("create"));
  rename.addEventListener("click", () => openName("rename"));
  remove.addEventListener("click", () => run(remove, "The World could not be deleted.",
    () => leave(true, () => worlds.delete())));
  settings.addEventListener("cancel", event => {
    if (busy) event.preventDefault();
  });
  settings.addEventListener("close", () => {
    form.hidden = true;
    status.textContent = "";
  });
  cancel.addEventListener("click", () => {
    form.hidden = true;
    status.textContent = "";
    nameButton().focus();
  });
  form.addEventListener("submit", event => {
    event.preventDefault();
    const name = input.value.trim().normalize("NFC");
    if (!name) {
      status.textContent = "Enter a World name.";
      input.focus();
      return;
    }
    const except = nameAction === "rename" ? state.activeId : undefined;
    if (state.worlds.some(world => world.id !== except && world.name.toLowerCase() === name.toLowerCase())) {
      status.textContent = "A World already has that name.";
      input.focus();
      return;
    }
    if (nameAction === "rename") {
      void run(input, "The World could not be renamed.", async () => {
        state = await worlds.rename(name);
        render();
        form.hidden = true;
        return false;
      });
    } else {
      void run(input, "The World could not be created.",
        () => leave(false, async () => { await worlds.create(name); return true; }));
    }
  });

  render();
  opener.hidden = false;
  tools.hidden = false;
}
