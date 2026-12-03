import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { app, BrowserWindow, clipboard, ClipboardItem, ipcMain, Menu, nativeImage, nativeTheme, shell, Tray } from "electron";
import {
  readPrototypeFavorites, readPrototypeLayout, savePrototypeIsland, savePrototypeNoteMoves, setPrototypeFavorite,
} from "./layout-store";
import { NoteClipboard } from "./note-clipboard";
import { importNoteImage, noteImagePath, readNoteImage } from "./note-images";
import {
  changeMarkdownThread, createMarkdown, discardEmptyMarkdown, emptyDeletionPile, listDeletionPile, loadMarkdownNotes,
  markdownPath, moveMarkdownToDeletionPile, purgeDeletedMarkdown, readMarkdown, readNoteThreads,
  restoreMarkdownFromDeletionPile, saveMarkdown,
} from "./note-store";
import { boardTitles } from "./seed-notes";
import { WorldStore } from "./world-store";

const startInTraySwitch = "--start-in-tray";
let windowTray: Tray | undefined;

const clipboardImageTypes = ["image/png", "image/jpeg", "image/webp"];

async function clipboardEntry(type: string): Promise<Blob | undefined> {
  for (const item of await clipboard.read()) {
    if (item.types.includes(type)) return item.getType(type) as Promise<Blob>;
  }
}

const noteClipboard = new NoteClipboard({
  readText: () => clipboard.readText(),
  async readImage() {
    for (const type of clipboardImageTypes) {
      const blob = await clipboardEntry(type);
      if (blob) return { bytes: new Uint8Array(await blob.arrayBuffer()), type };
    }
  },
  async readFilePaths() {
    // Files copied in Explorer are exposed as one file:// URI per line.
    const list = await clipboardEntry("text/uri-list");
    if (!list) return [];
    return (await list.text()).split(/\r?\n/).flatMap(uri => {
      try {
        return uri.startsWith("file:") ? [fileURLToPath(uri)] : [];
      } catch {
        return [];
      }
    });
  },
  async write({ text, imagePath }) {
    const image = imagePath ? nativeImage.createFromPath(imagePath) : undefined;
    const png = image && !image.isEmpty() ? image.toPNG() : undefined;
    await clipboard.write([new ClipboardItem({
      "text/plain": text,
      ...(png && { "image/png": new Blob([new Uint8Array(png)], { type: "image/png" }) }),
    })]);
  },
});

function windowsIcon(): Electron.NativeImage | undefined {
  const filename = nativeTheme.shouldUseDarkColorsForSystemIntegratedUI ? "loci-light.ico" : "loci-dark.ico";
  const icon = nativeImage.createFromPath(join(app.getAppPath(), filename));
  return icon.isEmpty() ? undefined : icon;
}

function showWindow(window: BrowserWindow): void {
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
}

async function openWindow(): Promise<void> {
  nativeTheme.themeSource = "dark";
  const icon = process.platform === "win32" ? windowsIcon() : undefined;

  const window = new BrowserWindow({
    width: 960,
    height: 640,
    backgroundColor: "#1C1B1A",
    icon,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: join(__dirname, "preload.js"),
    },
  });

  let worldStore: WorldStore | undefined;
  function worlds(): WorldStore {
    return worldStore ??= new WorldStore(app.getPath("userData"));
  }
  function checkSender(event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent): void {
    if (event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame) {
      throw new Error("Unexpected Loci sender.");
    }
  }
  function loadWorld(id: string): LayoutLoadResult {
    const { layout: layoutDirectory, notebook, seeded } = worlds().directories(id);
    const layout = readPrototypeLayout(layoutDirectory);
    let favorites: string[] | undefined;
    try {
      favorites = readPrototypeFavorites(layoutDirectory);
    } catch (error) {
      console.error("Loci could not load its World favorites.", error);
    }
    return {
      layout, boardTitles: seeded ? boardTitles : [], notes: loadMarkdownNotes(notebook, layout, seeded),
      threads: readNoteThreads(notebook, seeded), favorites,
    };
  }
  ipcMain.on("loci:layout:load", event => {
    try {
      checkSender(event);
      const state = worlds().state;
      event.returnValue = { ...loadWorld(state.activeId), worlds: state } satisfies LayoutLoadResult;
    } catch (error) {
      console.error("Loci could not load its active World.", error);
      event.returnValue = { worlds: worldStore?.state, error: "This World could not be loaded." } satisfies LayoutLoadResult;
    }
  });
  ipcMain.handle("loci:worlds:select", (event, current: unknown, target: unknown) => {
    checkSender(event);
    loadWorld(worlds().get(target).id);
    worlds().select(current, target);
  });
  ipcMain.handle("loci:worlds:create", (event, current: unknown, name: unknown) => {
    checkSender(event);
    worlds().create(current, name);
  });
  ipcMain.handle("loci:worlds:rename", (event, current: unknown, name: unknown) => {
    checkSender(event);
    return worlds().rename(current, name);
  });
  ipcMain.handle("loci:worlds:delete", (event, current: unknown) => {
    checkSender(event);
    return worlds().delete(current, (world, last) => confirmInWindow({
      title: "Delete World",
      message: `Permanently delete “${world.name}”?`,
      detail: "This removes its map, notes, threads and deletion pile."
        + (last ? " Loci will open a new, empty World." : ""),
      confirm: "Delete World",
    }));
  });
  // Confirmations are decided here but shown in the window, so Loci uses its own prompt and sound
  // instead of the system message box. A reload or closed window declines every open prompt.
  const openPrompts = new Map<number, (confirmed: boolean) => void>();
  let promptCount = 0;
  function confirmInWindow(prompt: ConfirmPrompt): Promise<boolean> {
    if (window.isDestroyed()) return Promise.resolve(false);
    const id = ++promptCount;
    return new Promise(resolve => {
      openPrompts.set(id, resolve);
      window.webContents.send("loci:confirm", id, prompt);
    });
  }
  function declinePrompts(): void {
    for (const resolve of openPrompts.values()) resolve(false);
    openPrompts.clear();
  }
  ipcMain.on("loci:confirm-reply", (event, id: unknown, confirmed: unknown) => {
    checkSender(event);
    if (typeof id !== "number") return;
    const resolve = openPrompts.get(id);
    openPrompts.delete(id);
    resolve?.(confirmed === true);
  });
  window.once("closed", declinePrompts);
  function worldDirectories(event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent, world: unknown) {
    checkSender(event);
    return worlds().directories(world);
  }
  ipcMain.handle("loci:layout:island", (event, world: unknown, id: unknown, position: unknown) => {
    const { layout } = worldDirectories(event, world);
    savePrototypeIsland(layout, id, position);
  });
  ipcMain.handle("loci:layout:note-moves", (
    event, world: unknown, placements: unknown, contacts: unknown, boards: unknown, boardLayouts: unknown,
  ) => {
    const { layout } = worldDirectories(event, world);
    savePrototypeNoteMoves(layout, placements, contacts, boards, boardLayouts);
  });
  ipcMain.handle("loci:layout:favorite", (event, world: unknown, id: unknown, favorite: unknown) => {
    const { layout, notebook } = worldDirectories(event, world);
    if (favorite === true && readMarkdown(notebook, id) === null) throw new Error("The note file is missing.");
    setPrototypeFavorite(layout, id, favorite);
  });
  ipcMain.handle("loci:notes:create", (event, world: unknown, placement: unknown, markdown: unknown) => {
    const { notebook, layout } = worldDirectories(event, world);
    return createMarkdown(notebook, layout, placement, markdown);
  });
  ipcMain.on("loci:notes:discard", (event, world: unknown, id: unknown) => {
    try {
      const { notebook } = worldDirectories(event, world);
      event.returnValue = { discarded: discardEmptyMarkdown(notebook, id) };
    } catch {
      event.returnValue = { error: "The empty note could not be moved to the deletion pile." };
    }
  });
  ipcMain.handle("loci:notes:read", (event, world: unknown, id: unknown) => {
    const { notebook } = worldDirectories(event, world);
    return readMarkdown(notebook, id);
  });
  ipcMain.handle("loci:notes:image:import", (event, world: unknown, contents: unknown, size: unknown) => {
    const { notebook } = worldDirectories(event, world);
    return importNoteImage(notebook, contents, size);
  });
  ipcMain.handle("loci:notes:image:read", (event, world: unknown, name: unknown) => {
    const { notebook } = worldDirectories(event, world);
    return readNoteImage(notebook, name);
  });
  ipcMain.handle("loci:notes:image:path", (event, world: unknown, name: unknown) => {
    const { notebook } = worldDirectories(event, world);
    return noteImagePath(notebook, name);
  });
  ipcMain.handle("loci:notes:image:reveal", (event, world: unknown, name: unknown) => {
    const { notebook } = worldDirectories(event, world);
    const path = noteImagePath(notebook, name);
    if (!path) throw new Error("The image file is missing.");
    shell.showItemInFolder(path);
  });
  ipcMain.handle("loci:clipboard:copy", (event, world: unknown, content: unknown) => {
    const { notebook } = worldDirectories(event, world);
    return noteClipboard.copy(world as string, notebook, content);
  });
  ipcMain.handle("loci:clipboard:paste", (event, world: unknown) => {
    const { notebook } = worldDirectories(event, world);
    return noteClipboard.paste(world as string, notebook, source => {
      try {
        return worlds().directories(source).notebook;
      } catch {
        return undefined;
      }
    });
  });
  ipcMain.handle("loci:notes:save", (event, world: unknown, id: unknown, base: unknown, markdown: unknown) => {
    const { notebook } = worldDirectories(event, world);
    return saveMarkdown(notebook, id, base, markdown);
  });
  ipcMain.handle("loci:notes:connect", (event, world: unknown, fromId: unknown, toId: unknown) => {
    const { notebook, seeded } = worldDirectories(event, world);
    return changeMarkdownThread(notebook, fromId, toId, "connect", seeded);
  });
  ipcMain.handle("loci:notes:disconnect", (event, world: unknown, fromId: unknown, toId: unknown) => {
    const { notebook, seeded } = worldDirectories(event, world);
    return changeMarkdownThread(notebook, fromId, toId, "disconnect", seeded);
  });
  ipcMain.handle("loci:notes:delete", async (event, world: unknown, id: unknown) => {
    const { notebook } = worldDirectories(event, world);
    const confirmed = await confirmInWindow({
      title: "Delete note",
      message: "Move this note to the deletion pile?",
      detail: "You can restore it from the deletion pile until it is permanently deleted.",
      confirm: "Delete",
    });
    if (confirmed) moveMarkdownToDeletionPile(notebook, id);
    return confirmed;
  });
  ipcMain.handle("loci:notes:delete-many", async (event, world: unknown, ids: unknown) => {
    const { notebook } = worldDirectories(event, world);
    if (!Array.isArray(ids) || !ids.length || ids.length > 2000) throw new Error("Invalid note selection.");
    const confirmed = await confirmInWindow({
      title: "Delete notes",
      message: ids.length === 1 ? "Move this note to the deletion pile?" : `Move ${ids.length} notes to the deletion pile?`,
      detail: "You can restore them from the deletion pile until they are permanently deleted.",
      confirm: "Delete",
    });
    if (!confirmed) return [];
    const moved: string[] = [];
    for (const id of ids) {
      try {
        moveMarkdownToDeletionPile(notebook, id);
        moved.push(id);
      } catch (error) {
        console.error("Loci could not move a note to the deletion pile.", error);
      }
    }
    return moved;
  });
  ipcMain.handle("loci:notes:list-pile", (event, world: unknown) => {
    const { notebook } = worldDirectories(event, world);
    return listDeletionPile(notebook);
  });
  ipcMain.handle("loci:notes:restore", (event, world: unknown, id: unknown, position: unknown) => {
    const { notebook, layout, seeded } = worldDirectories(event, world);
    return restoreMarkdownFromDeletionPile(notebook, layout, id, position, seeded);
  });
  ipcMain.handle("loci:notes:purge", (event, world: unknown, id: unknown) => {
    const { notebook } = worldDirectories(event, world);
    return purgeDeletedMarkdown(notebook, id, () => confirmInWindow({
      title: "Permanently delete note",
      message: "Permanently delete this note?",
      detail: "The Markdown file will be removed from the deletion pile.",
      confirm: "Delete permanently",
    }));
  });
  ipcMain.handle("loci:notes:empty-pile", (event, world: unknown) => {
    const { notebook } = worldDirectories(event, world);
    return emptyDeletionPile(notebook, count => confirmInWindow({
      title: "Empty deletion pile",
      message: count === 1 ? "Permanently delete the note in the pile?" : `Permanently delete all ${count} notes in the pile?`,
      confirm: "Empty deletion pile",
    }));
  });
  ipcMain.handle("loci:notes:open-code", (event, world: unknown, id: unknown) => {
    const { notebook } = worldDirectories(event, world);
    if (readMarkdown(notebook, id) === null) throw new Error("The note file is missing.");
    const path = pathToFileURL(markdownPath(notebook, id)).pathname;
    return shell.openExternal(`vscode://file${path}`);
  });

  let closeGuard = false;
  let waitingForSave = false;
  let quitRequested = false;
  function requestQuit(): void {
    quitRequested = true;
    window.close();
  }

  window.webContents.on("did-start-navigation", event => {
    if (event.isMainFrame && !event.isSameDocument) {
      declinePrompts();
      closeGuard = false;
      waitingForSave = false;
      quitRequested = false;
    }
  });
  ipcMain.on("loci:window:close", event => {
    checkSender(event);
    requestQuit();
  });
  ipcMain.on("loci:notes:watch-close", event => {
    checkSender(event);
    closeGuard = true;
  });
  ipcMain.on("loci:notes:finish-close", (event, saved: unknown) => {
    checkSender(event);
    if (!waitingForSave) return;
    waitingForSave = false;
    if (saved === true) {
      closeGuard = false;
      window.close();
    } else {
      quitRequested = false;
      if (!window.isVisible()) showWindow(window);
    }
  });
  window.on("close", event => {
    if (process.platform === "win32" && !quitRequested) {
      event.preventDefault();
      if (windowTray) window.hide();
      else window.minimize();
      return;
    }
    if (!closeGuard || window.webContents.isCrashed()) return;
    event.preventDefault();
    if (waitingForSave) return;
    waitingForSave = true;
    window.webContents.send("loci:notes:flush-close");
  });

  window.removeMenu();
  if (process.platform === "win32") {
    try {
      const trayIcon = icon ?? await app.getFileIcon(process.execPath, { size: "small" });
      if (trayIcon.isEmpty()) throw new Error("The application icon is unavailable.");
      const tray = new Tray(trayIcon);
      windowTray = tray;
      const open = () => showWindow(window);
      tray.setToolTip("Loci");
      tray.setContextMenu(Menu.buildFromTemplate([
        { label: "Open Loci", click: open },
        { label: "Quit Loci", click: requestQuit },
      ]));
      tray.on("click", open);
      window.on("minimize", () => window.hide());
      const refreshIcons = () => {
        const next = windowsIcon();
        if (!next) return;
        window.setIcon(next);
        tray.setImage(next);
      };
      nativeTheme.on("updated", refreshIcons);
      window.once("closed", () => {
        nativeTheme.removeListener("updated", refreshIcons);
        tray.destroy();
        windowTray = undefined;
      });
    } catch (error) {
      windowTray?.destroy();
      windowTray = undefined;
      console.error("Loci could not create its notification area icon.", error);
    }
  }
  if (!windowTray || !process.argv.includes(startInTraySwitch)) {
    window.once("ready-to-show", () => window.show());
  }
  await window.loadFile(join(app.getAppPath(), "renderer", "index.html"));
}

if (app.requestSingleInstanceLock()) {
  app.on("second-instance", (_event, argv) => {
    if (argv.includes(startInTraySwitch)) return;
    const window = BrowserWindow.getAllWindows()[0];
    if (window) showWindow(window);
  });
  app.on("window-all-closed", () => app.quit());
  app.whenReady().then(openWindow).catch((error: unknown) => {
    console.error("Loci could not open its window.", error);
    app.exit(1);
  });
} else {
  app.quit();
}
