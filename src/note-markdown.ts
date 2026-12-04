type NoteKind = "note" | "headline" | "color" | "list" | "shape" | "tag";

interface NoteMarkdown {
  kind: NoteKind;
  title: string;
  heading: string;
  body: string;
  bom: string;
  lineBreak: "\n" | "\r\n";
  headlineStyle?: HeadlineStyle;
  color?: string;
  list?: MapList;
  shapeStyle?: ShapeStyle;
  tagStyle?: TagStyle;
}

// A color block is a note whose only text is a hex color, with an optional title as its name.
const hexColorPattern = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

function normalizeHexColor(value: string): string | undefined {
  const digits = hexColorPattern.exec(value.trim())?.[1];
  if (!digits) return;
  return "#" + (digits.length === 3 ? Array.from(digits, digit => digit + digit).join("") : digits).toUpperCase();
}

// Dark ink on a light fill and light ink on a dark one.
function inkOnColor(hex: string): string {
  const value = parseInt(normalizeHexColor(hex)?.slice(1) ?? "2B2928", 16);
  const channel = (shift: number) => {
    const c = ((value >> shift) & 255) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0);
  return luminance > 0.18 ? "#1C1B1A" : "#E8E4DE";
}

type ListStyle = "bullets" | "numbers" | "checks";

interface ListItem {
  text: string;
  depth: number;
  checked: boolean;
}

interface MapList {
  style: ListStyle;
  items: ListItem[];
}

const maxListDepth = 3;

type ShapeType = "square" | "rectangle" | "circle";
const shapeTypes: readonly ShapeType[] = ["square", "rectangle", "circle"];

interface ShapeStyle {
  shape: ShapeType;
  width: number;
  height: number;
  fill: string;
  stroke: string;
  strokeWidth: number;
}

const minShapeSize = 16;
const maxShapeSize = 2000;
const maxShapeStroke = 24;
const defaultShapeStyle: ShapeStyle = {
  shape: "rectangle", width: 200, height: 120, fill: "#94A8BC", stroke: "#E8E4DE", strokeWidth: 0,
};

interface TagStyle {
  color?: string;
}

const listFrontMatter = "---\nloci-kind: list\n---\n";
const tagFrontMatter = "---\nloci-kind: tag\n---\n";
const defaultBlockColor = "#94A8BC";

// The Markdown a new item of each kind starts from.
function captureTemplate(kind: NoteKind): string {
  switch (kind) {
    case "headline": return headlineFrontMatter;
    case "list": return listFrontMatter;
    case "tag": return tagFrontMatter;
    case "shape": return shapeFrontMatter();
    case "color": return defaultBlockColor + "\n";
    default: return "";
  }
}

function shapeFrontMatter(shape: ShapeType = "rectangle"): string {
  const size = shape === "rectangle" ? defaultShapeStyle : { width: 140, height: 140 };
  return `---\nloci-kind: shape\nloci-shape-type: ${shape}\nloci-shape-size: ${size.width}x${size.height}\n`
    + `loci-shape-fill: ${defaultShapeStyle.fill}\n---\n`;
}

const headlineColors = ["ivory", "clay", "steel", "ash"] as const;
type HeadlineColor = (typeof headlineColors)[number];

interface HeadlineStyle {
  scale: number;
  color: HeadlineColor;
  showInOverview: boolean;
}

const minHeadlineScale = 50;
const maxHeadlineScale = 300;
const defaultHeadlineStyle: HeadlineStyle = { scale: 100, color: "ivory", showInOverview: true };
const headlineFrontMatter = "---\nloci-kind: headline\n---\n";

interface LocalImageReference extends NoteImageSize {
  name: string;
  alt: string;
}

async function importImageReferences(notes: NotesBridge, files: File[]): Promise<{ references: string[]; failures: string[] }> {
  const references: string[] = [];
  const failures: string[] = [];
  for (const file of files) {
    if (file.size > 16 * 1024 * 1024) {
      failures.push("Choose images no larger than 16 MB.");
      continue;
    }
    let bitmap: ImageBitmap;
    try {
      bitmap = await createImageBitmap(file);
    } catch {
      failures.push("Choose a PNG, JPEG, or WebP image.");
      continue;
    }
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    try {
      const name = await notes.importImage(await file.arrayBuffer(), size);
      const alt = file.name.replace(/\.[^.]+$/, "").replace(/[\r\n]/g, " ").replace(/[\\\[\]]/g, "\\$&");
      references.push(`![${alt}](../images/${name})`);
    } catch {
      failures.push("Could not copy the image. Choose a PNG, JPEG, or WebP image.");
    }
  }
  return { references, failures };
}

function imageReferenceSuffix(markdown: string, references: string[], lineBreak = "\n"): string {
  if (!references.length) return "";
  const paragraphBreak = lineBreak + lineBreak;
  const separator = !markdown || /\r?\n\r?\n$/.test(markdown) ? "" : markdown.endsWith("\n") ? lineBreak : paragraphBreak;
  return separator + references.join(paragraphBreak);
}

function notePassageText(body: string): string {
  return body.slice(frontMatterLength(body)).replace(/\r\n?/g, "\n");
}

function noteMapContent(source: string): {
  headlineStyle?: HeadlineStyle; heading: string; text: string; lines: string[]; passage: string; image?: LocalImageReference;
} {
  const { headlineStyle, title, body } = splitNoteMarkdown(source);
  const passage = notePassageText(body);
  const excerpt: string[] = [];
  let image: LocalImageReference | undefined;
  let fence: string | undefined;
  for (const line of passage.split("\n")) {
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence) {
      if (marker?.startsWith(fence) && /^ {0,3}[`~]+[ \t]*$/.test(line)) fence = undefined;
      else if (line.trim()) excerpt.push(line.trim());
      continue;
    }
    if (marker) {
      fence = marker;
      continue;
    }
    const text = line.replace(
      /!\[((?:\\.|[^\]\\])*)\]\(\.\.\/images\/([a-f0-9-]{36}\.(\d{1,5})x(\d{1,5})\.(?:png|jpg|webp))\)/g,
      (_, alt: string, name: string, width: string, height: string) => {
        const size = { width: Number(width), height: Number(height) };
        if (size.width < 1 || size.height < 1 || size.width > 16384 || size.height > 16384) return _;
        image ??= { name, alt: alt.replace(/\\(.)/g, "$1"), ...size };
        return "";
      },
    ).replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/(\*{1,2}|_{1,2}|`+)(\S(?:.*?\S)?)\1/g, "$2").trim();
    const preview = text.replace(/^(?:\s*[>#-])+\s+/, "");
    if (preview) excerpt.push(preview);
  }
  return {
    headlineStyle, heading: title, text: excerpt.join(" "), lines: excerpt, passage: excerpt.length ? passage : "", image,
  };
}

const shownNoteImages = new WeakMap<HTMLImageElement, { name: string; url?: string }>();

function showLocalNoteImage(element: HTMLImageElement, image: LocalImageReference | undefined, notes: NotesBridge | undefined): void {
  const previous = shownNoteImages.get(element);
  element.alt = image?.alt || (image ? "Photograph" : "");
  if (previous?.name === image?.name) return;
  if (previous?.url) URL.revokeObjectURL(previous.url);
  shownNoteImages.delete(element);
  element.removeAttribute("src");
  element.hidden = !image;
  if (!image || !notes?.readImage) return;
  const current = { name: image.name } as { name: string; url?: string };
  shownNoteImages.set(element, current);
  void notes.readImage(image.name).then(bytes => {
    if (!bytes || shownNoteImages.get(element) !== current) return;
    const extension = image.name.split(".").at(-1);
    current.url = URL.createObjectURL(new Blob([bytes], { type: `image/${extension === "jpg" ? "jpeg" : extension}` }));
    element.src = current.url;
  }).catch(() => { /* A missing attachment leaves its alt text and footprint visible. */ });
}

function frontMatterLength(markdown: string): number {
  const opening = /^---[ \t]*\r?\n/.exec(markdown);
  if (!opening) return 0;
  const rest = markdown.slice(opening[0].length);
  const closing = /^(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/m.exec(rest);
  if (!closing || !/^[\w-]+:[ \t]*/m.test(rest.slice(0, closing.index))) return 0;
  return opening[0].length + closing.index + closing[0].length;
}

function readHeadlineStyle(metadata: string): HeadlineStyle {
  const scale = /^loci-headline-scale:[ \t]*(\d+)[ \t]*\r?$/m.exec(metadata)?.[1];
  const color = /^loci-headline-color:[ \t]*([a-z]+)[ \t]*\r?$/m.exec(metadata)?.[1];
  return {
    scale: scale ? Math.max(minHeadlineScale, Math.min(maxHeadlineScale, Number(scale))) : defaultHeadlineStyle.scale,
    color: headlineColors.find(preset => preset === color) ?? defaultHeadlineStyle.color,
    showInOverview: !/^loci-headline-overview:[ \t]*false[ \t]*\r?$/m.test(metadata),
  };
}

function splitNoteMarkdown(source: string): NoteMarkdown {
  const bom = source.startsWith("\uFEFF") ? "\uFEFF" : "";
  const markdown = source.slice(bom.length);
  const lineBreak = markdown.includes("\r\n") && !/(^|[^\r])\n/.test(markdown) ? "\r\n" : "\n";
  const metadataEnd = frontMatterLength(markdown);
  const firstHeading = /^(?:[ \t]*\r?\n)* {0,3}#[ \t]+([^\r\n]*)(?:\r?\n(?:[ \t]*\r?\n)?|$)/.exec(markdown.slice(metadataEnd));
  const title = firstHeading?.[1].replace(/(^|[ \t])#+[ \t]*$/, "").trim().replace(/\\([\\#])/g, "$1") ?? "";
  const heading = title && firstHeading ? firstHeading[0] : "";
  const metadata = markdown.slice(0, metadataEnd);
  const text = markdown.slice(metadataEnd + heading.length);
  const declared = /^loci-kind:[ \t]+([a-z]+)[ \t]*\r?$/m.exec(metadata)?.[1];
  const blank = !text.trim();
  const parts: NoteMarkdown = { kind: "note", title, heading, body: metadata + text, bom, lineBreak };
  const list = declared === "list" ? readList(text) : undefined;
  const color = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(text.trim()) ? normalizeHexColor(text) : undefined;
  // A file with a body after external editing opens as an ordinary note so the body stays editable.
  if (blank && declared === "headline") {
    parts.kind = "headline";
    parts.headlineStyle = readHeadlineStyle(metadata);
  } else if (blank && declared === "tag") {
    parts.kind = "tag";
    parts.tagStyle = readTagStyle(metadata);
  } else if (blank && declared === "shape") {
    parts.kind = "shape";
    parts.shapeStyle = readShapeStyle(metadata);
  } else if (list) {
    parts.kind = "list";
    parts.list = list;
  } else if (color) {
    parts.kind = "color";
    parts.color = color;
  }
  return parts;
}

function readTagStyle(metadata: string): TagStyle {
  const color = /^loci-tag-color:[ \t]*(#[0-9a-f]{3,6})[ \t]*\r?$/im.exec(metadata)?.[1];
  const normalized = color && normalizeHexColor(color);
  return normalized ? { color: normalized } : {};
}

function readShapeStyle(metadata: string): ShapeStyle {
  const setting = (name: string) => new RegExp(`^loci-shape-${name}:[ \\t]*([^\\r\\n]*?)[ \\t]*\\r?$`, "m").exec(metadata)?.[1];
  const shape = shapeTypes.find(type => type === setting("type")) ?? defaultShapeStyle.shape;
  const size = /^(\d{1,4})x(\d{1,4})$/.exec(setting("size") ?? "");
  const clampSize = (value: number) => Math.min(maxShapeSize, Math.max(minShapeSize, value));
  let width = size ? clampSize(Number(size[1])) : defaultShapeStyle.width;
  let height = size ? clampSize(Number(size[2])) : defaultShapeStyle.height;
  if (shape !== "rectangle" && width !== height) width = height = Math.max(width, height);
  const strokeWidth = Number(setting("stroke-width") ?? defaultShapeStyle.strokeWidth);
  return {
    shape, width, height,
    fill: normalizeHexColor(setting("fill") ?? "") ?? defaultShapeStyle.fill,
    stroke: normalizeHexColor(setting("stroke") ?? "") ?? defaultShapeStyle.stroke,
    strokeWidth: Number.isFinite(strokeWidth) ? Math.min(maxShapeStroke, Math.max(0, Math.round(strokeWidth))) : 0,
  };
}

// Every nonblank line must be a list item. Checkboxes make a checklist and a leading number a numbered list.
function readList(text: string): MapList | undefined {
  const items: ListItem[] = [];
  let style: ListStyle | undefined;
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const match = /^([ \t]*)([-*+]|\d{1,9}[.)])(?:[ \t]+(?:\[([ xX])\](?=[ \t]|$))?[ \t]*(.*?))?[ \t]*$/.exec(line);
    if (!match) return;
    const indent = match[1].replace(/\t/g, "  ").length;
    const checkbox = match[3];
    style ??= checkbox !== undefined ? "checks" : /\d/.test(match[2]) ? "numbers" : "bullets";
    if (checkbox !== undefined) style = "checks";
    items.push({ text: match[4] ?? "", depth: Math.min(maxListDepth, Math.floor(indent / 2)), checked: /x/i.test(checkbox ?? "") });
  }
  return { style: style ?? "bullets", items };
}

function listMarkdownLines(list: MapList): string[] {
  const counters: number[] = [];
  let previousDepth = 0;
  const lines: string[] = [];
  for (const item of list.items) {
    const text = item.text.replace(/[\r\n]+/g, " ").trim();
    if (!text) continue;
    // A nested item can only sit one level below the item above it.
    const depth = Math.min(item.depth, lines.length ? previousDepth + 1 : 0);
    counters.length = depth + 1;
    counters[depth] = (counters[depth] ?? 0) + 1;
    previousDepth = depth;
    const marker = list.style === "numbers" ? `${counters[depth]}.` : list.style === "checks" ? `- [${item.checked ? "x" : " "}]` : "-";
    lines.push("  ".repeat(depth) + marker + " " + text);
  }
  return lines;
}

// Replaces the loci-<group>- settings inside existing front matter.
function replaceFrontMatterSettings(note: NoteMarkdown, group: string, settings: string[]): string {
  const metadataEnd = frontMatterLength(note.body);
  const metadata = note.body.slice(0, metadataEnd).replace(new RegExp(`^loci-${group}-[a-z-]+:[^\\r\\n]*(?:\\r?\\n|$)`, "gm"), "");
  const closing = metadata.lastIndexOf("\n", metadata.length - (metadata.endsWith("\n") ? 2 : 1)) + 1;
  return metadata.slice(0, closing) + settings.map(setting => setting + note.lineBreak).join("")
    + metadata.slice(closing) + note.body.slice(metadataEnd);
}

function noteMetadata(note: NoteMarkdown): string {
  const metadata = note.body.slice(0, frontMatterLength(note.body));
  return metadata && !metadata.endsWith("\n") ? metadata + note.lineBreak : metadata;
}

function writeColorMarkdown(note: NoteMarkdown, name: string, color: string): string {
  const hex = normalizeHexColor(color) ?? note.color ?? defaultBlockColor;
  return writeNoteMarkdown(note, name, noteMetadata(note) + hex + note.lineBreak);
}

function writeListMarkdown(note: NoteMarkdown, title: string, list: MapList): string {
  const lines = listMarkdownLines(list);
  if (!title.trim() && !lines.length) return "";
  const metadata = noteMetadata(note) || listFrontMatter.replace(/\n/g, note.lineBreak);
  return writeNoteMarkdown(note, title, metadata + lines.map(line => line + note.lineBreak).join(""));
}

function tagWord(value: string): string {
  return value.trim().replace(/\s+/g, "-");
}

function writeTagMarkdown(note: NoteMarkdown, word: string, style: TagStyle): string {
  const title = tagWord(word);
  if (!title) return "";
  const body = replaceFrontMatterSettings(note, "tag", style.color ? [`loci-tag-color: ${style.color}`] : []);
  return writeNoteMarkdown({ ...note, body }, title, body);
}

function writeShapeMarkdown(note: NoteMarkdown, label: string, style: ShapeStyle): string {
  const side = Math.max(style.width, style.height);
  // Squares and circles keep equal sides.
  const [width, height] = style.shape === "rectangle" ? [style.width, style.height] : [side, side];
  const body = replaceFrontMatterSettings(note, "shape", [
    `loci-shape-type: ${style.shape}`,
    `loci-shape-size: ${Math.round(width)}x${Math.round(height)}`,
    `loci-shape-fill: ${style.fill}`,
    ...style.strokeWidth > 0 ? [`loci-shape-stroke: ${style.stroke}`, `loci-shape-stroke-width: ${style.strokeWidth}`] : [],
  ]);
  return writeNoteMarkdown({ ...note, body }, label, body);
}

// The text another program receives when the item is copied.
function noteCopyText(source: string): string {
  const parts = splitNoteMarkdown(source);
  if (parts.kind === "color") return parts.color!;
  if (parts.kind === "tag" || parts.kind === "shape") return parts.title;
  if (parts.kind === "list") {
    const lines = listMarkdownLines(parts.list!);
    return (parts.title ? [parts.title, ...lines] : lines).join("\n");
  }
  return notePassageText(source).trim();
}

function writeNoteMarkdown(note: NoteMarkdown, titleInput: string, body: string): string {
  const title = titleInput.trim();
  if (!title) return note.bom + body;
  const metadataEnd = frontMatterLength(body);
  const metadata = body.slice(0, metadataEnd);
  const prefix = note.bom + metadata + (metadata && !metadata.endsWith("\n") ? note.lineBreak : "");
  const text = body.slice(metadataEnd);
  const separator = note.lineBreak.repeat(2);
  if (title === note.title) {
    return prefix + note.heading + (text && !note.heading.endsWith("\n") ? separator : "") + text;
  }
  const literalTitle = title.replace(/\\/g, "\\\\").replace(/(^|[ \t])(#+)$/, "$1\\$2");
  return prefix + "# " + literalTitle + (text ? separator + text : "");
}

function writeHeadlineMarkdown(note: NoteMarkdown, title: string, style: HeadlineStyle): string {
  if (!title.trim()) return "";
  const original = note.headlineStyle ?? defaultHeadlineStyle;
  if (style.scale === original.scale && style.color === original.color && style.showInOverview === original.showInOverview) {
    return writeNoteMarkdown(note, title, note.body);
  }
  const metadataEnd = frontMatterLength(note.body);
  const metadata = note.body.slice(0, metadataEnd)
    .replace(/^loci-headline-(?:scale|color|overview):[^\r\n]*(?:\r?\n|$)/gm, "");
  const closing = metadata.lastIndexOf("\n", metadata.length - (metadata.endsWith("\n") ? 2 : 1)) + 1;
  const settings: string[] = [];
  if (style.scale !== defaultHeadlineStyle.scale) settings.push(`loci-headline-scale: ${style.scale}`);
  if (style.color !== defaultHeadlineStyle.color) settings.push(`loci-headline-color: ${style.color}`);
  if (!style.showInOverview) settings.push("loci-headline-overview: false");
  const body = metadata.slice(0, closing) + settings.map(setting => setting + note.lineBreak).join("")
    + metadata.slice(closing) + note.body.slice(metadataEnd);
  return writeNoteMarkdown(note, title, body);
}

function markdownTitle(source: string): string {
  const { title, body, kind, shapeStyle } = splitNoteMarkdown(source);
  if (title) return title;
  if (kind === "shape") return shapeStyle!.shape[0].toUpperCase() + shapeStyle!.shape.slice(1);

  const lines = body.slice(frontMatterLength(body)).split(/\r?\n/);
  let fence: string | undefined;
  let codeLabel: string | undefined;
  for (const raw of lines) {
    const line = raw.trim();
    const delimiter = /^(`{3,}|~{3,})/.exec(line)?.[0];
    if (fence) {
      if (delimiter?.startsWith(fence) && line === delimiter) fence = undefined;
      else if (!codeLabel && hasTitleText(line)) codeLabel = line;
      continue;
    }
    if (delimiter) {
      fence = delimiter;
      continue;
    }
    const text = line
      .replace(/^(?:>\s*)+/, "")
      .replace(/^(?:#{1,6}|[-+*]|\d+[.)])\s+/, "")
      .replace(/^\[[ xX]\]\s+/, "")
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/(?<![\p{L}\p{N}])(\*{1,2}|_{1,2}|~~|`+)(\S(?:.*?\S)?)\1(?![\p{L}\p{N}])/gu, "$2")
      .replace(/\s+/g, " ")
      .trim();
    if (!hasTitleText(text)) continue;

    const sentence = text.split(/(?<=[.!?])\s/, 1)[0];
    return shortenTitle(sentence.length >= 8 ? sentence : text);
  }
  return codeLabel ? shortenTitle(codeLabel) : "Untitled note";
}

function hasTitleText(text: string): boolean {
  return /[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(text);
}

function shortenTitle(text: string): string {
  const characters = Array.from(text);
  if (characters.length <= 48) return text;
  const preview = characters.slice(0, 47).join("");
  return (preview.replace(/\s+\S*$/, "") || preview) + "…";
}
