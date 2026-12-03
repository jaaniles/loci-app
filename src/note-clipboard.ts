import { lstatSync, readFileSync } from "node:fs";
import { basename, extname } from "node:path";
import { adoptNoteImage, maxImageBytes, noteImagePath } from "./note-images";

// The system clipboard, reduced to the formats Loci reads and writes.
export interface ClipboardAccess {
  readText(): Promise<string>;
  readImage(): Promise<{ bytes: Uint8Array; type: string } | undefined>;
  readFilePaths(): Promise<string[]>;
  write(content: { text: string; imagePath?: string }): Promise<void>;
}

const imageReference = /!\[(?:\\.|[^\]\\])*\]\(\.\.\/images\/([a-f0-9-]{36}\.\d{1,5}x\d{1,5}\.(?:png|jpg|webp))\)/g;
const imageTypes: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp" };
const maxClipboardNotes = 2000;
const maxClipboardFiles = 64;
const maxMarkdownLength = 1024 * 1024;

function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function clipboardNotes(value: unknown): ClipboardNote[] {
  if (!Array.isArray(value) || value.length > maxClipboardNotes) throw new Error("Invalid clipboard notes.");
  return value.map(item => {
    if (typeof item !== "object" || item === null || typeof item.markdown !== "string"
      || item.markdown.length > maxMarkdownLength || !finite(item.x) || !finite(item.y)) {
      throw new Error("Invalid clipboard note.");
    }
    const note: ClipboardNote = { markdown: item.markdown, x: item.x, y: item.y };
    // The layout store validates these on create, so they are carried through unchanged.
    for (const key of ["mapScale", "mapWidth", "mapPassage", "mapTextStyle"] as const) {
      if (item[key] !== undefined) note[key] = item[key];
    }
    return note;
  });
}

function lineFeeds(text: string): string {
  return text.replace(/\r\n?/g, "\n");
}

function referencedImages(notes: ClipboardNote[]): string[] {
  return [...new Set(notes.flatMap(note => Array.from(note.markdown.matchAll(imageReference), match => match[1])))];
}

export class NoteClipboard {
  // The last copy Loci wrote. A paste whose text still matches it duplicates those notes.
  private copied: { text: string; world: string; notes: ClipboardNote[] } | undefined;

  constructor(private readonly access: ClipboardAccess) {}

  async copy(world: string, notebook: string, payload: unknown): Promise<void> {
    if (typeof payload !== "object" || payload === null || !("text" in payload) || typeof payload.text !== "string"
      || ("image" in payload && payload.image !== undefined && typeof payload.image !== "string")) {
      throw new Error("Invalid clipboard content.");
    }
    const notes = clipboardNotes("notes" in payload ? payload.notes : undefined);
    const image = "image" in payload && typeof payload.image === "string" ? noteImagePath(notebook, payload.image) : null;
    let text = payload.text;
    // A copied photo has no text of its own, so other programs receive the image file locations.
    if (!text.trim()) text = referencedImages(notes).flatMap(name => noteImagePath(notebook, name) ?? []).join("\r\n");
    await this.access.write({ text, ...(image && { imagePath: image }) });
    this.copied = text && notes.length ? { text, world, notes } : undefined;
  }

  async paste(
    world: string, notebook: string, sourceNotebook: (world: string) => string | undefined,
  ): Promise<ClipboardPaste | null> {
    // Windows may store line breaks as CRLF, so both sides compare with LF.
    const text = lineFeeds(await this.access.readText());
    const copied = this.copied;
    if (copied && text === lineFeeds(copied.text)) {
      const source = copied.world === world ? undefined : sourceNotebook(copied.world);
      if (source) {
        for (const name of referencedImages(copied.notes)) {
          try {
            adoptNoteImage(source, notebook, name);
          } catch {
            // A missing source image leaves the reference unresolved, as a deleted image would.
          }
        }
      }
      return { kind: "notes", notes: copied.notes };
    }
    if (text.trim()) return { kind: "text", text };
    const image = await this.access.readImage();
    if (image?.bytes.length && image.bytes.length <= maxImageBytes) {
      return { kind: "images", images: [{ bytes: Uint8Array.from(image.bytes).buffer, type: image.type, name: "Pasted image" }] };
    }
    // Files copied in Explorer arrive as paths. Only image files that fit the import limit are read.
    const images: ClipboardImage[] = [];
    for (const path of (await this.access.readFilePaths()).slice(0, maxClipboardFiles)) {
      const type = imageTypes[extname(path).toLowerCase()];
      const entry = type ? lstatSync(path, { throwIfNoEntry: false }) : undefined;
      if (!type || !entry?.isFile() || entry.size > maxImageBytes) continue;
      images.push({ bytes: Uint8Array.from(readFileSync(path)).buffer, type, name: basename(path, extname(path)) });
    }
    if (images.length) return { kind: "images", images };
    return null;
  }
}
