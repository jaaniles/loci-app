import { randomUUID } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { authoredNoteId, fixtureNoteId, readPrototypeLayout, replaceLocalFile, savePrototypeNote } from "./layout-store";
import { boardTitles, seedNotes, seedNoteThreads } from "./seed-notes";

const seedMarker = "seed-notes-v1";
const pileFolder = "deletion-pile";
const threadsFile = "threads.json";

function isNoteId(id: unknown): id is string {
  return typeof id === "string" && (authoredNoteId.test(id) || fixtureNoteId.test(id));
}

export function markdownPath(directory: string, id: unknown): string {
  if (!isNoteId(id)) throw new Error("Invalid note ID.");
  return join(directory, "notes", `${id}.md`);
}

export function readMarkdown(directory: string, id: unknown): string | null {
  try {
    return readFileSync(markdownPath(directory, id), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export function loadMarkdownNotes(directory: string, layout: PrototypeLayout, seeded = true): StoredNote[] {
  if (seeded && !existsSync(join(directory, seedMarker))) {
    for (const { id, markdown } of seedNotes) {
      if (readMarkdown(directory, id) === null) replaceLocalFile(join(directory, "notes"), `${id}.md`, markdown);
    }
    // Publish the marker before the board can be used. A missing seed after this is a missing live file.
    replaceLocalFile(directory, seedMarker, "initialized\n");
  }
  const notes: StoredNote[] = [];
  const ids = Object.keys(layout.notes).filter(id => authoredNoteId.test(id));
  if (seeded) ids.unshift(...seedNotes.map(note => note.id));
  for (const id of ids) {
    const markdown = readMarkdown(directory, id);
    if (markdown !== null) notes.push({ id, markdown });
  }
  return notes;
}

function noteThread(fromId: unknown, toId: unknown): NoteThread {
  if (!isNoteId(fromId) || !isNoteId(toId) || fromId === toId) throw new Error("Invalid note thread endpoints.");
  return { fromId, toId };
}

export function readNoteThreads(directory: string, seeded = true): NoteThread[] {
  let text: string;
  try {
    text = readFileSync(join(directory, threadsFile), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return seeded ? [...seedNoteThreads] : [];
    throw error;
  }
  const threads: unknown = JSON.parse(text);
  if (!Array.isArray(threads)) throw new Error("Invalid note threads.");
  return threads.map((thread: unknown) => {
    if (typeof thread !== "object" || thread === null || !("fromId" in thread) || !("toId" in thread)) {
      throw new Error("Invalid note thread.");
    }
    return noteThread(thread.fromId, thread.toId);
  });
}

export function changeMarkdownThread(
  directory: string, from: unknown, to: unknown, action: "connect" | "disconnect", seeded = true,
): NoteThread[] {
  const pair = noteThread(from, to);
  const { fromId, toId } = pair;
  for (const id of [fromId, toId]) {
    if (!lstatSync(markdownPath(directory, id), { throwIfNoEntry: false })?.isFile()) {
      throw new Error("A note thread endpoint is missing.");
    }
  }
  const threads = readNoteThreads(directory, seeded);
  const existing = threads.findIndex(thread => (thread.fromId === fromId && thread.toId === toId)
    || (thread.fromId === toId && thread.toId === fromId));
  if (action === "connect") {
    if (existing !== -1) return threads;
    threads.push(pair);
  } else {
    if (existing === -1) return threads;
    threads.splice(existing, 1);
  }
  replaceLocalFile(directory, threadsFile, JSON.stringify(threads));
  return threads;
}

export function createMarkdown(
  directory: string, layoutDirectory: string, placement: unknown, markdown: unknown,
): StoredNote {
  if (typeof markdown !== "string" || !markdown.trim()) throw new Error("A new note needs Markdown.");
  const id = randomUUID();
  // Publish placement first. A placement without a Markdown file is invisible on load.
  savePrototypeNote(layoutDirectory, id, placement);
  replaceLocalFile(join(directory, "notes"), `${id}.md`, markdown);
  return { id, markdown };
}

function deletionPileExists(pile: string): boolean {
  const entry = lstatSync(pile, { throwIfNoEntry: false });
  if (entry && !entry.isDirectory()) throw new Error("The deletion pile is not a directory.");
  return Boolean(entry);
}

function deletionPileFiles(pile: string): string[] {
  try {
    if (!deletionPileExists(pile)) return [];
    return readdirSync(pile, { withFileTypes: true })
      .filter(entry => entry.isFile() && entry.name.endsWith(".md") && isNoteId(entry.name.slice(0, -3)))
      .map(entry => entry.name);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

function deletedMarkdownPath(directory: string, id: unknown): string {
  if (!isNoteId(id)) throw new Error("Invalid note ID.");
  const pile = join(directory, pileFolder);
  const file = `${id}.md`;
  if (!deletionPileFiles(pile).includes(file)) throw new Error("The note is missing from the deletion pile.");
  return join(pile, file);
}

export function listDeletionPile(directory: string): StoredNote[] {
  const pile = join(directory, pileFolder);
  return deletionPileFiles(pile).flatMap(file => {
    try {
      return [{ id: file.slice(0, -3), markdown: readFileSync(join(pile, file), "utf8") }];
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }
  });
}

export function moveMarkdownToDeletionPile(directory: string, id: unknown): void {
  const source = markdownPath(directory, id);
  const pile = join(directory, pileFolder);
  const destination = join(pile, `${id}.md`);
  const pileExists = deletionPileExists(pile);
  if (!lstatSync(source).isFile() || existsSync(destination)) throw new Error("The note could not be moved to the deletion pile.");
  if (!pileExists) mkdirSync(pile, { recursive: true });
  renameSync(source, destination);
}

export function discardEmptyMarkdown(directory: string, id: unknown): boolean {
  if (typeof id !== "string" || !authoredNoteId.test(id)) throw new Error("Invalid captured note ID.");
  const current = readMarkdown(directory, id);
  if (current === null || current.trim()) return false;
  moveMarkdownToDeletionPile(directory, id);
  return true;
}

export function restoreMarkdownFromDeletionPile(
  directory: string, layoutDirectory: string, id: unknown, limboPosition: unknown, seeded = true,
): RestoredNote {
  if (!isNoteId(id)) throw new Error("Invalid note ID.");
  const source = deletedMarkdownPath(directory, id);
  const destination = markdownPath(directory, id);
  if (existsSync(destination)) throw new Error("The note could not be restored.");
  const markdown = readFileSync(source, "utf8");
  let placement: NotePlacement | undefined = readPrototypeLayout(layoutDirectory).notes[id];
  const regionId = placement?.regionId;
  const placedOnBoard = seeded && boardTitles.some((_, index) => String(index) === regionId);
  const hasDefault = seeded && !placement && seedNotes.some(note => note.id === id);
  if (!hasDefault && regionId !== null && !placedOnBoard) {
    const point = typeof limboPosition === "object" && limboPosition !== null
      && "x" in limboPosition && "y" in limboPosition ? { x: limboPosition.x, y: limboPosition.y } : {};
    placement = savePrototypeNote(layoutDirectory, id, {
      ...point, regionId: null, inLimbo: true,
      ...(placement?.mapScale !== undefined && { mapScale: placement.mapScale }),
      ...(placement?.mapWidth !== undefined && { mapWidth: placement.mapWidth }),
      ...(placement?.mapPassage && { mapPassage: placement.mapPassage }),
      ...(placement?.mapTextStyle && { mapTextStyle: placement.mapTextStyle }),
    });
  }
  mkdirSync(join(directory, "notes"), { recursive: true });
  renameSync(source, destination);
  return { id, markdown, placement };
}

export async function emptyDeletionPile(
  directory: string, confirm: (count: number) => boolean | Promise<boolean>,
): Promise<{ count: number; failed: boolean }> {
  const pile = join(directory, pileFolder);
  const files = deletionPileFiles(pile);
  if (files.length === 0 || !await confirm(files.length)) return { count: files.length, failed: false };
  let failed = false;
  for (const file of files) {
    try {
      rmSync(join(pile, file), { force: true });
    } catch {
      failed = true;
    }
  }
  return { count: deletionPileFiles(pile).length, failed };
}

export async function purgeDeletedMarkdown(
  directory: string, id: unknown, confirm: () => boolean | Promise<boolean>,
): Promise<boolean> {
  const file = deletedMarkdownPath(directory, id);
  if (!await confirm()) return false;
  rmSync(file);
  return true;
}

export function saveMarkdown(
  directory: string, id: unknown, base: unknown, markdown: unknown,
): NoteSaveResult {
  if ((typeof base !== "string" && base !== null) || typeof markdown !== "string") {
    throw new Error("Invalid Markdown save.");
  }
  const current = readMarkdown(directory, id);
  if (current === markdown) return { kind: "saved" };
  if (current !== base || current === null) {
    const recoveryDirectory = join(directory, "recovered");
    const name = `${id}-${randomUUID()}.md`;
    replaceLocalFile(recoveryDirectory, name, markdown);
    return { kind: "conflict", markdown: current, recoveryPath: join(recoveryDirectory, name) };
  }
  replaceLocalFile(join(directory, "notes"), `${id}.md`, markdown);
  return { kind: "saved" };
}
