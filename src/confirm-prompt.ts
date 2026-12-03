interface ConfirmPromptControl {
  ask(prompt: ConfirmPrompt): Promise<boolean>;
  isOpen(): boolean;
}

// Loci's own confirmation for destructive actions. It replaces the system message box and its sound.
function mountConfirmPrompt(container: HTMLElement): ConfirmPromptControl {
  const dialog = document.createElement("dialog");
  dialog.id = "confirm-prompt";
  dialog.className = "map-dialog";
  dialog.setAttribute("aria-labelledby", "confirm-prompt-title");
  dialog.setAttribute("aria-describedby", "confirm-prompt-message");
  const title = document.createElement("h1");
  title.id = "confirm-prompt-title";
  const message = document.createElement("p");
  message.id = "confirm-prompt-message";
  const detail = document.createElement("p");
  detail.className = "confirm-prompt-detail";
  const footer = document.createElement("footer");
  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.textContent = "Cancel";
  const confirm = document.createElement("button");
  confirm.type = "button";
  confirm.className = "destructive";
  footer.append(cancel, confirm);
  dialog.append(title, message, detail, footer);
  container.append(dialog);

  let settle: ((confirmed: boolean) => void) | undefined;
  // Prompts that arrive together are shown one after another.
  let queue: Promise<unknown> = Promise.resolve();

  function finish(confirmed: boolean): void {
    const resolve = settle;
    if (!resolve) return;
    settle = undefined;
    if (dialog.open) dialog.close();
    if (!confirmed) uiSounds.play("cancel");
    resolve(confirmed);
  }

  cancel.addEventListener("click", () => finish(false));
  confirm.addEventListener("click", () => finish(true));
  dialog.addEventListener("cancel", event => {
    event.preventDefault();
    finish(false);
  });
  dialog.addEventListener("close", () => finish(false));

  function show(prompt: ConfirmPrompt): Promise<boolean> {
    return new Promise(resolve => {
      title.textContent = prompt.title;
      message.textContent = prompt.message;
      detail.textContent = prompt.detail ?? "";
      detail.hidden = !prompt.detail;
      confirm.textContent = prompt.confirm;
      settle = resolve;
      dialog.showModal();
      // Cancel holds focus, so Enter keeps the files unless the writer chooses otherwise.
      cancel.focus();
      uiSounds.play("open");
    });
  }

  return {
    ask(prompt) {
      const answer = queue.then(() => show(prompt));
      queue = answer.catch(() => false);
      return answer;
    },
    isOpen: () => Boolean(settle),
  };
}
