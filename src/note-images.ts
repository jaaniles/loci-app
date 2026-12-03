import { randomUUID } from "node:crypto";
import { lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { authoredNoteId, replaceLocalFile } from "./layout-store";

export const maxImageBytes = 16 * 1024 * 1024;

function validDimension(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 16384;
}

function imageExtension(bytes: Buffer): "png" | "jpg" | "webp" | undefined {
  if (bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a") return "png";
  if (bytes.subarray(0, 3).toString("hex") === "ffd8ff") return "jpg";
  if (bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP") return "webp";
}

export function importNoteImage(directory: string, contents: unknown, size: unknown): string {
  if (!(contents instanceof ArrayBuffer) || contents.byteLength > maxImageBytes
    || typeof size !== "object" || size === null || !("width" in size) || !("height" in size)
    || !validDimension(size.width) || !validDimension(size.height)) {
    throw new Error("Invalid note image.");
  }
  const bytes = Buffer.from(contents);
  const extension = imageExtension(bytes);
  if (!extension) throw new Error("Use a PNG, JPEG, or WebP image.");
  const imageDirectory = join(directory, "images");
  const entry = lstatSync(imageDirectory, { throwIfNoEntry: false });
  if (entry && !entry.isDirectory()) throw new Error("The World image directory is unavailable.");
  const name = `${randomUUID()}.${size.width}x${size.height}.${extension}`;
  replaceLocalFile(imageDirectory, name, bytes);
  return name;
}

function imageDirectoryFor(directory: string): string | undefined {
  const imageDirectory = join(directory, "images");
  return lstatSync(imageDirectory, { throwIfNoEntry: false })?.isDirectory() ? imageDirectory : undefined;
}

// Resolves a generated image name to its file in the World, or null when the file is gone.
export function noteImagePath(directory: string, name: unknown): string | null {
  if (typeof name !== "string") throw new Error("Invalid note image name.");
  const match = /^([a-f0-9-]+)\.(\d{1,5})x(\d{1,5})\.(png|jpg|webp)$/.exec(name);
  if (!match || !authoredNoteId.test(match[1]) || !validDimension(Number(match[2])) || !validDimension(Number(match[3]))) {
    throw new Error("Invalid note image name.");
  }
  const imageDirectory = imageDirectoryFor(directory);
  if (!imageDirectory) return null;
  const path = join(imageDirectory, name);
  const entry = lstatSync(path, { throwIfNoEntry: false });
  return entry?.isFile() && entry.size <= maxImageBytes ? path : null;
}

export function readNoteImage(directory: string, name: unknown): ArrayBuffer | null {
  const path = noteImagePath(directory, name);
  if (!path) return null;
  const bytes = readFileSync(path);
  if (imageExtension(bytes) !== path.split(".").at(-1)) return null;
  return Uint8Array.from(bytes).buffer;
}

// Copies an image from another World under the same generated name, so pasted references resolve.
export function adoptNoteImage(source: string, target: string, name: string): void {
  if (noteImagePath(target, name)) return;
  const bytes = readNoteImage(source, name);
  if (!bytes) return;
  const entry = lstatSync(join(target, "images"), { throwIfNoEntry: false });
  if (entry && !entry.isDirectory()) throw new Error("The World image directory is unavailable.");
  replaceLocalFile(join(target, "images"), name, Buffer.from(bytes));
}
