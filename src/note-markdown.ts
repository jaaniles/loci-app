interface NoteMarkdown {
  kind: "note" | "headline";
  title: string;
  heading: string;
  body: string;
  bom: string;
  lineBreak: "\n" | "\r\n";
  headlineStyle?: HeadlineStyle;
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
  const kind = !text.trim() && /^loci-kind:[ \t]+headline[ \t]*\r?$/m.test(metadata) ? "headline" : "note";
  const headlineStyle = kind === "headline" ? readHeadlineStyle(metadata) : undefined;
  return { kind, title, heading, body: metadata + text, bom, lineBreak, headlineStyle };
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
  const { title, body } = splitNoteMarkdown(source);
  if (title) return title;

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
