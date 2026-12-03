import { randomUUID } from "node:crypto";
import { lstatSync, mkdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { authoredNoteId, replaceLocalFile } from "./layout-store";

const catalogFile = "worlds.json";
const originalId = "original";
const legacyDirectoryNames = { layout: "prototype-layout-v1", notebook: "prototype-notes-v1" };
type WorldFolder = keyof typeof legacyDirectoryNames;

interface WorldCatalog {
  activeId: string;
  worlds: WorldSummary[];
  pendingDeletion: string[];
  legacyFolders?: WorldFolder[];
}

interface WorldDirectories {
  layout: string;
  notebook: string;
  seeded: boolean;
}

function isWorldId(value: unknown): value is string {
  return typeof value === "string" && (value === originalId || authoredNoteId.test(value));
}

function readWorldName(value: unknown): string {
  if (typeof value !== "string") throw new Error("Invalid World name.");
  const name = value.trim().normalize("NFC");
  if (!name || name.length > 80 || /[\u0000-\u001f\u007f]/.test(name)) throw new Error("Invalid World name.");
  return name;
}

function readCatalog(value: unknown): WorldCatalog {
  if (typeof value !== "object" || value === null || !("activeId" in value) || !isWorldId(value.activeId)
    || !("worlds" in value) || !Array.isArray(value.worlds)
    || !("pendingDeletion" in value) || !Array.isArray(value.pendingDeletion)) {
    throw new Error("Invalid World catalog.");
  }
  const worlds = value.worlds.map((world: unknown) => {
    if (typeof world !== "object" || world === null || !("id" in world) || !isWorldId(world.id) || !("name" in world)) {
      throw new Error("Invalid World entry.");
    }
    return { id: world.id, name: readWorldName(world.name) };
  });
  const ids = new Set(worlds.map(world => world.id));
  const pendingDeletion = value.pendingDeletion as unknown[];
  if (ids.size !== worlds.length || !ids.has(value.activeId)
    || !pendingDeletion.every((id): id is string => isWorldId(id) && !ids.has(id))) {
    throw new Error("Invalid World catalog references.");
  }
  const legacyFolders = "legacyFolders" in value ? value.legacyFolders : [];
  if (!Array.isArray(legacyFolders)
    || !legacyFolders.every((folder): folder is WorldFolder => folder === "layout" || folder === "notebook")
    || new Set(legacyFolders).size !== legacyFolders.length
    || (legacyFolders.length > 0 && !ids.has(originalId) && !pendingDeletion.includes(originalId))) {
    throw new Error("Invalid legacy World folders.");
  }
  return {
    activeId: value.activeId, worlds, pendingDeletion,
    ...(legacyFolders.length > 0 && { legacyFolders }),
  };
}

export class WorldStore {
  private readonly directory: string;
  private catalog: WorldCatalog;

  constructor(private readonly userData: string) {
    this.directory = join(userData, "prototype-worlds-v1");
    mkdirSync(this.directory, { recursive: true });
    if (!lstatSync(this.directory).isDirectory()) throw new Error("The Worlds folder is not a directory.");

    let text: string | undefined;
    try {
      text = readFileSync(join(this.directory, catalogFile), "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    if (text === undefined) {
      const { id, legacyFolders } = this.migrate();
      this.catalog = {
        activeId: id, worlds: [{ id, name: "Notebook" }], pendingDeletion: [],
        ...(legacyFolders.length > 0 && { legacyFolders }),
      };
      this.publish(this.catalog);
    } else {
      this.catalog = readCatalog(JSON.parse(text));
    }
    this.cleanDeletedWorlds();
  }

  get state(): WorldState {
    return {
      activeId: this.catalog.activeId,
      worlds: this.catalog.worlds,
      cleanupPending: this.catalog.pendingDeletion.length > 0,
    };
  }

  private publish(next: WorldCatalog): void {
    replaceLocalFile(this.directory, catalogFile, JSON.stringify(next));
    this.catalog = next;
  }

  private migrate(): { id: string; legacyFolders: WorldFolder[] } {
    const root = join(this.directory, originalId);
    const existing = lstatSync(root, { throwIfNoEntry: false });
    if (existing && !existing.isDirectory()) throw new Error("The original World folder is not a directory.");
    let migrated = false;
    const legacyFolders: WorldFolder[] = [];
    for (const folder of ["layout", "notebook"] as const) {
      const source = join(this.userData, legacyDirectoryNames[folder]);
      const destination = join(root, folder);
      const entry = lstatSync(source, { throwIfNoEntry: false });
      const moved = lstatSync(destination, { throwIfNoEntry: false });
      if ((moved && (!moved.isDirectory() || entry)) || (entry && !entry.isDirectory())) {
        throw new Error("The original notebook could not be migrated.");
      }
      if (entry) {
        mkdirSync(root, { recursive: true });
        try {
          renameSync(source, destination);
        } catch (error) {
          const code = (error as NodeJS.ErrnoException).code;
          if (!["EACCES", "EBUSY", "EPERM", "EXDEV"].includes(code ?? "")
            || !lstatSync(source, { throwIfNoEntry: false })?.isDirectory()
            || lstatSync(destination, { throwIfNoEntry: false })) throw error;
          legacyFolders.push(folder);
        }
      }
      migrated ||= Boolean(moved || entry);
    }
    return { id: migrated ? originalId : randomUUID(), legacyFolders };
  }

  get(id: unknown): WorldSummary {
    const world = this.catalog.worlds.find(candidate => candidate.id === id);
    if (!world) throw new Error("The World is unavailable.");
    return world;
  }

  directories(id: unknown): WorldDirectories {
    const world = this.get(id);
    const root = join(this.directory, world.id);
    const seeded = world.id === originalId;
    const legacyFolders = seeded ? this.catalog.legacyFolders : undefined;
    return {
      layout: legacyFolders?.includes("layout") ? join(this.userData, legacyDirectoryNames.layout) : join(root, "layout"),
      notebook: legacyFolders?.includes("notebook") ? join(this.userData, legacyDirectoryNames.notebook) : join(root, "notebook"),
      seeded,
    };
  }

  private requireActive(id: unknown): void {
    if (id !== this.catalog.activeId) throw new Error("The active World has changed.");
  }

  private uniqueName(value: unknown, except?: string): string {
    const name = readWorldName(value);
    if (this.catalog.worlds.some(world => world.id !== except && world.name.toLowerCase() === name.toLowerCase())) {
      throw new Error("A World already has that name.");
    }
    return name;
  }

  select(current: unknown, target: unknown): void {
    this.requireActive(current);
    const { id } = this.get(target);
    if (id !== current) this.publish({ ...this.catalog, activeId: id });
  }

  create(current: unknown, value: unknown): void {
    this.requireActive(current);
    const world = { id: randomUUID(), name: this.uniqueName(value) };
    this.publish({ ...this.catalog, activeId: world.id, worlds: [...this.catalog.worlds, world] });
  }

  rename(current: unknown, value: unknown): WorldState {
    this.requireActive(current);
    const name = this.uniqueName(value, this.catalog.activeId);
    const worlds = this.catalog.worlds.map(world => world.id === current ? { ...world, name } : world);
    this.publish({ ...this.catalog, worlds });
    return this.state;
  }

  async delete(current: unknown, confirm: (world: WorldSummary, last: boolean) => boolean | Promise<boolean>): Promise<boolean> {
    this.requireActive(current);
    const world = this.get(current);
    if (!await confirm(world, this.catalog.worlds.length === 1)) return false;
    // The catalog can change while the writer reads the prompt, so check the World again.
    this.requireActive(current);
    const worlds = this.catalog.worlds.filter(candidate => candidate.id !== world.id);
    if (!worlds.length) worlds.push({ id: randomUUID(), name: "Notebook" });
    this.publish({ ...this.catalog, activeId: worlds[0].id, worlds, pendingDeletion: [...this.catalog.pendingDeletion, world.id] });
    this.cleanDeletedWorlds();
    return true;
  }

  private cleanDeletedWorlds(): void {
    const pendingDeletion = this.catalog.pendingDeletion.filter(id => {
      try {
        if (id === originalId) {
          for (const folder of this.catalog.legacyFolders ?? []) {
            rmSync(join(this.userData, legacyDirectoryNames[folder]), { recursive: true, force: true });
          }
        }
        rmSync(join(this.directory, id), { recursive: true, force: true });
        return false;
      } catch (error) {
        console.error("Loci could not finish deleting a World.", error);
        return true;
      }
    });
    if (pendingDeletion.length === this.catalog.pendingDeletion.length) return;
    try {
      const legacyFolders = pendingDeletion.includes(originalId) || this.catalog.worlds.some(world => world.id === originalId)
        ? this.catalog.legacyFolders : undefined;
      this.publish({ ...this.catalog, pendingDeletion, legacyFolders });
    } catch (error) {
      console.error("Loci could not update the World deletion record.", error);
    }
  }
}
