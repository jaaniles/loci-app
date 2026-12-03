import { contextBridge, ipcRenderer } from "electron";

let worldId: string | undefined;

function inWorld(channel: string, ...args: unknown[]) {
  return ipcRenderer.invoke(channel, worldId, ...args);
}

const layout: PrototypeLayoutBridge = {
  load() {
    const result: LayoutLoadResult = ipcRenderer.sendSync("loci:layout:load");
    worldId ??= result.worlds?.activeId;
    return result;
  },
  saveIsland: (id, position) => inWorld("loci:layout:island", id, position),
  saveNoteMoves: (placements, contacts, boards, boardLayouts) =>
    inWorld("loci:layout:note-moves", placements, contacts, boards, boardLayouts),
  setNoteFavorite: (id, favorite) => inWorld("loci:layout:favorite", id, favorite),
};

contextBridge.exposeInMainWorld("lociLayout", layout);

const worlds: WorldsBridge = {
  select: id => inWorld("loci:worlds:select", id),
  create: name => inWorld("loci:worlds:create", name),
  rename: name => inWorld("loci:worlds:rename", name),
  delete: () => inWorld("loci:worlds:delete"),
};

contextBridge.exposeInMainWorld("lociWorlds", worlds);

const notes: NotesBridge = {
  create: (placement, markdown) => inWorld("loci:notes:create", placement, markdown),
  discardEmpty: id => ipcRenderer.sendSync("loci:notes:discard", worldId, id),
  read: id => inWorld("loci:notes:read", id),
  importImage: (contents, size) => inWorld("loci:notes:image:import", contents, size),
  readImage: name => inWorld("loci:notes:image:read", name),
  imagePath: name => inWorld("loci:notes:image:path", name),
  revealImage: name => inWorld("loci:notes:image:reveal", name),
  copyToClipboard: content => inWorld("loci:clipboard:copy", content),
  pasteFromClipboard: () => inWorld("loci:clipboard:paste"),
  save: (id, base, markdown) => inWorld("loci:notes:save", id, base, markdown),
  connect: (fromId, toId) => inWorld("loci:notes:connect", fromId, toId),
  disconnect: (fromId, toId) => inWorld("loci:notes:disconnect", fromId, toId),
  delete: id => inWorld("loci:notes:delete", id),
  deleteMany: ids => inWorld("loci:notes:delete-many", ids),
  listDeletionPile: () => inWorld("loci:notes:list-pile"),
  restoreDeleted: (id, position) => inWorld("loci:notes:restore", id, position),
  purgeDeleted: id => inWorld("loci:notes:purge", id),
  emptyDeletionPile: () => inWorld("loci:notes:empty-pile"),
  openInCode: id => inWorld("loci:notes:open-code", id),
  onWindowClose: listener => {
    ipcRenderer.on("loci:notes:flush-close", () => listener());
    ipcRenderer.send("loci:notes:watch-close");
  },
  finishWindowClose: saved => ipcRenderer.send("loci:notes:finish-close", saved),
  requestWindowClose: () => ipcRenderer.send("loci:window:close"),
};

contextBridge.exposeInMainWorld("lociNotes", notes);

let confirmListener: ((prompt: ConfirmPrompt) => Promise<boolean>) | undefined;
// A prompt that arrives before the map registers its listener, or fails to show, is declined.
ipcRenderer.on("loci:confirm", async (_event, id: number, prompt: ConfirmPrompt) => {
  let confirmed = false;
  try {
    confirmed = await confirmListener?.(prompt) === true;
  } finally {
    ipcRenderer.send("loci:confirm-reply", id, confirmed);
  }
});

const prompts: PromptsBridge = {
  onConfirm: listener => { confirmListener = listener; },
};

contextBridge.exposeInMainWorld("lociPrompts", prompts);
