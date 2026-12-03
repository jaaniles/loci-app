import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const islandId = /^\d{1,4}$/;
export const authoredNoteId = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
export const fixtureNoteId = /^\d{1,4}-\d{1,3}$/;
const islandFile = /^island-(\d{1,4})\.json$/;
const noteMovesFile = "note-moves-v1.json";
const favoritesFile = "favorites-v1.json";

function isNoteId(value: unknown): value is string {
  return typeof value === "string" && (fixtureNoteId.test(value) || authoredNoteId.test(value));
}

export function readPrototypeFavorites(directory: string): string[] {
  let saved: unknown;
  try {
    saved = JSON.parse(readFileSync(join(directory, favoritesFile), "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  if (!Array.isArray(saved) || !saved.every(isNoteId) || new Set(saved).size !== saved.length) {
    throw new Error("Invalid World favorites.");
  }
  return saved;
}

export function setPrototypeFavorite(directory: string, id: unknown, favorite: unknown): void {
  if (!isNoteId(id) || typeof favorite !== "boolean") throw new Error("Invalid favorite change.");
  const favorites = readPrototypeFavorites(directory);
  if (favorites.includes(id) === favorite) return;
  const next = favorite ? [...favorites, id] : favorites.filter(entry => entry !== id);
  replaceLocalFile(directory, favoritesFile, JSON.stringify(next));
}

function layoutPoint(value: unknown): LayoutPoint {
  if (typeof value !== "object" || value === null || !("x" in value) || !("y" in value)
    || typeof value.x !== "number" || typeof value.y !== "number"
    || !Number.isFinite(value.x) || !Number.isFinite(value.y)) {
    throw new Error("Invalid prototype layout position.");
  }
  return { x: value.x, y: value.y };
}

function notePlacement(value: unknown): NotePlacement {
  const position = layoutPoint(value);
  if (typeof value !== "object" || value === null || !("regionId" in value)
    || (value.regionId !== null && (typeof value.regionId !== "string" || !islandId.test(value.regionId)))) {
    throw new Error("Invalid prototype note island.");
  }
  const placement: NotePlacement = { ...position, regionId: value.regionId };
  if ("mapScale" in value) {
    const scale = value.mapScale;
    if (typeof scale !== "number" || !Number.isFinite(scale) || scale < 0.5 || scale > 3) {
      throw new Error("Invalid map item scale.");
    }
    if (scale !== 1) placement.mapScale = scale;
  }
  if ("mapWidth" in value) {
    const width = value.mapWidth;
    if (typeof width !== "number" || !Number.isFinite(width) || width < 36 || width > 840) {
      throw new Error("Invalid map item width.");
    }
    placement.mapWidth = width;
  }
  if ("mapPassage" in value) {
    const passage = value.mapPassage;
    if (!passage || typeof passage !== "object" || !("width" in passage) || !("shown" in passage)
      || typeof passage.width !== "number" || !Number.isFinite(passage.width)
      || passage.width < 240 || passage.width > 840 || typeof passage.shown !== "boolean") {
      throw new Error("Invalid map passage.");
    }
    placement.mapPassage = { width: passage.width, shown: passage.shown };
  }
  if ("mapTextStyle" in value) {
    const style = value.mapTextStyle;
    if (!style || typeof style !== "object" || !("font" in style) || !("size" in style)
      || (style.font !== "open-sans" && style.font !== "georgia")
      || typeof style.size !== "number" || !Number.isInteger(style.size) || style.size < 14 || style.size > 40) {
      throw new Error("Invalid map text style.");
    }
    placement.mapTextStyle = { font: style.font, size: style.size };
  }
  if ("inLimbo" in value && value.inLimbo === true && value.regionId === null) placement.inLimbo = true;
  return placement;
}

function islandPlacement(value: unknown): IslandPlacement {
  const position = layoutPoint(value);
  if (typeof value !== "object" || value === null || !("placedAt" in value)
    || typeof value.placedAt !== "number" || !Number.isFinite(value.placedAt)) {
    throw new Error("Invalid prototype island placement time.");
  }
  return { ...position, placedAt: value.placedAt };
}

function boardIdentities(value: unknown): BoardIdentities {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid board identities.");
  const boards: BoardIdentities = {};
  for (const [anchor, board] of Object.entries(value)) {
    if (!isNoteId(anchor) || !board || typeof board.name !== "string" || !board.name.trim()
      || board.name.length > 80 || typeof board.color !== "string" || !/^#[0-9a-f]{6}$/i.test(board.color)) {
      throw new Error("Invalid board identity.");
    }
    boards[anchor] = { name: board.name.trim(), color: board.color.toLowerCase() };
  }
  return boards;
}

function savedBoardLayouts(value: unknown): BoardLayout[] {
  if (!Array.isArray(value)) throw new Error("Invalid board layouts.");
  const assigned = new Set<string>();
  return Array.from(value, (layout: unknown) => {
    if (!layout || typeof layout !== "object" || !("origin" in layout)
      || !("autolayout" in layout) || typeof layout.autolayout !== "boolean"
      || !("members" in layout) || !Array.isArray(layout.members) || !layout.members.length
      || !("order" in layout) || !Array.isArray(layout.order) || layout.order.length !== layout.members.length) {
      throw new Error("Invalid board layout.");
    }
    const members: BoardMember[] = Array.from(layout.members, (member: unknown) => {
      const position = layoutPoint(member);
      if (typeof member !== "object" || !member || !("id" in member) || !isNoteId(member.id)
        || assigned.has(member.id) || ("added" in member && (member.added !== true || !layout.autolayout))) {
        throw new Error("Invalid board member.");
      }
      assigned.add(member.id);
      return { id: member.id, ...position, ...("added" in member && { added: true }) };
    });
    const remaining = new Set(members.map(member => member.id));
    const order = Array.from(layout.order, (id: unknown) => {
      if (!isNoteId(id) || !remaining.delete(id)) throw new Error("Invalid board reading order.");
      return id;
    });
    return {
      origin: layoutPoint(layout.origin), autolayout: layout.autolayout, members, order,
      ...("masonryOffset" in layout && layout.masonryOffset !== undefined && { masonryOffset: layoutPoint(layout.masonryOffset) }),
    };
  });
}

function noteMoves(placements: unknown, contacts: unknown, boards?: unknown, boardLayouts?: unknown): {
  notes: PrototypeLayout["notes"]; contacts: NoteContact[]; boards?: BoardIdentities; boardLayouts?: BoardLayout[];
} {
  if (typeof placements !== "object" || placements === null || Array.isArray(placements) || !Array.isArray(contacts)) {
    throw new Error("Invalid prototype note moves.");
  }
  const notes: PrototypeLayout["notes"] = {};
  for (const [id, placement] of Object.entries(placements)) {
    if (!isNoteId(id)) throw new Error("Invalid prototype note ID.");
    notes[id] = notePlacement(placement);
  }
  const pairs: NoteContact[] = contacts.map(pair => {
    if (!Array.isArray(pair) || pair.length !== 2 || !isNoteId(pair[0]) || !isNoteId(pair[1]) || pair[0] === pair[1]) {
      throw new Error("Invalid prototype cluster contact.");
    }
    return [pair[0], pair[1]];
  });
  return {
    notes, contacts: pairs, boards: boards === undefined ? undefined : boardIdentities(boards),
    boardLayouts: boardLayouts === undefined ? undefined : savedBoardLayouts(boardLayouts),
  };
}

function readNoteMoves(directory: string): ReturnType<typeof noteMoves> | undefined {
  const path = join(directory, noteMovesFile);
  if (!existsSync(path)) return;
  const saved: unknown = JSON.parse(readFileSync(path, "utf8"));
  if (typeof saved !== "object" || saved === null || !("notes" in saved) || !("contacts" in saved)) {
    throw new Error("Invalid prototype note moves.");
  }
  return noteMoves(saved.notes, saved.contacts, "boards" in saved ? saved.boards : undefined,
    "boardLayouts" in saved ? saved.boardLayouts : undefined);
}

export function readPrototypeLayout(directory: string): PrototypeLayout {
  const layout: PrototypeLayout = { islands: {}, notes: {} };
  if (!existsSync(directory)) return layout;

  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const island = islandFile.exec(entry.name);
    const id = entry.name.startsWith("note-") && entry.name.endsWith(".json") ? entry.name.slice(5, -5) : "";
    const note = isNoteId(id);
    if (!island && !note) continue;
    const placement: unknown = JSON.parse(readFileSync(join(directory, entry.name), "utf8"));
    if (island) layout.islands[island[1]] = islandPlacement(placement);
    if (note) layout.notes[id] = notePlacement(placement);
  }
  const moves = readNoteMoves(directory);
  if (moves) {
    Object.assign(layout.notes, moves.notes);
    layout.contacts = moves.contacts;
    if (moves.boards) layout.boards = moves.boards;
    if (moves.boardLayouts) layout.boardLayouts = moves.boardLayouts;
  }
  return layout;
}

export function replaceLocalFile(directory: string, name: string, contents: string | Uint8Array): void {
  mkdirSync(directory, { recursive: true });
  const temporary = join(directory, `${name}.${randomUUID()}.tmp`);
  try {
    writeFileSync(temporary, contents, { flag: "wx", encoding: "utf8", flush: true });
    renameSync(temporary, join(directory, name));
  } finally {
    rmSync(temporary, { force: true });
  }
}

export function savePrototypeIsland(directory: string, id: unknown, value: unknown): void {
  if (typeof id !== "string" || !islandId.test(id)) throw new Error("Invalid prototype island ID.");
  const placement: IslandPlacement = { ...layoutPoint(value), placedAt: Date.now() };
  replaceLocalFile(directory, `island-${id}.json`, JSON.stringify(placement));
}

export function savePrototypeNote(directory: string, id: unknown, value: unknown): NotePlacement {
  if (!isNoteId(id)) throw new Error("Invalid prototype note ID.");
  const placement = notePlacement(value);
  const moves = readNoteMoves(directory);
  if (moves && Object.hasOwn(moves.notes, id)) {
    moves.notes[id] = placement;
    moves.contacts = moves.contacts.filter(pair => !pair.includes(id));
    replaceLocalFile(directory, noteMovesFile, JSON.stringify(moves));
  } else {
    replaceLocalFile(directory, `note-${id}.json`, JSON.stringify(placement));
  }
  return placement;
}

export function savePrototypeNoteMoves(
  directory: string, placements: unknown, contacts: unknown, boards?: unknown, boardLayouts?: unknown,
): void {
  const moves = noteMoves(placements, contacts, boards, boardLayouts);
  const previous = readNoteMoves(directory);
  moves.notes = { ...previous?.notes, ...moves.notes };
  moves.boards ??= previous?.boards;
  moves.boardLayouts ??= previous?.boardLayouts;
  replaceLocalFile(directory, noteMovesFile, JSON.stringify(moves));
}
