interface MapNoteFace extends NoteImageSize {
  kind: "headline" | "line" | "text" | "mixed" | "photo" | "color" | "list" | "shape" | "tag";
  heading: string;
  excerpt: string;
  excerptRows: number;
  passage?: string;
  image?: LocalImageReference;
  imageHeight: number;
  headlineStyle?: HeadlineStyle;
  color?: string;
  list?: MapList;
  listRows?: number[];
  shapeStyle?: ShapeStyle;
  tagStyle?: TagStyle;
}

const blankMapFace: MapNoteFace = {
  kind: "text", heading: "", excerpt: "", excerptRows: 0, width: 148, height: 38, imageHeight: 0,
};

const mapItemTypes: Record<MapNoteFace["kind"], string> = {
  headline: "Headline", line: "Line", photo: "Image", text: "Note", mixed: "Note with image",
  color: "Color", list: "List", shape: "Shape", tag: "Tag",
};

function captureKind(kind: MapNoteFace["kind"]): NoteCapture["kind"] {
  return kind === "headline" || isBlockKind(kind) ? kind as NoteCapture["kind"] : "note";
}

// Items that only the map draws. They take no attached images and no Type control.
function isBlockKind(kind: MapNoteFace["kind"]): boolean {
  return kind === "color" || kind === "list" || kind === "shape" || kind === "tag";
}

let mapTextMetrics: OffscreenCanvasRenderingContext2D | undefined;

const defaultMapTextStyle: MapTextStyle = { font: "open-sans", size: 19 };
const minMapTextSize = 14;
const maxMapTextSize = 40;

function mapTextScale(style = defaultMapTextStyle): number {
  return style.size / defaultMapTextStyle.size;
}

function applyMapTextStyle(element: HTMLElement, style = defaultMapTextStyle): void {
  element.dataset.textFont = style.font;
  element.style.setProperty("--note-text-scale", String(mapTextScale(style)));
}

function minimumReadableScale(element: HTMLElement): number {
  const style = getComputedStyle(element);
  const fontSize = parseFloat(style.fontSize);
  mapTextMetrics ??= new OffscreenCanvas(1, 1).getContext("2d")!;
  mapTextMetrics.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  const xHeight = mapTextMetrics.measureText("x").actualBoundingBoxAscent || fontSize / 2;
  return Math.max(9 / fontSize, 5 / xHeight);
}

function showMapText(element: HTMLElement, readable: boolean): void {
  const skeleton = !element.hidden && !readable;
  if (skeleton === (element.dataset.skeleton !== undefined)) return;
  if (skeleton) element.dataset.skeleton = "";
  else delete element.dataset.skeleton;
}

// A line is a short thought set as type on the board instead of a card.
const maxLineCharacters = 140;
const maxLineRows = 3;
const lineFontSize = 19;
const lineHeight = 25;
const lineGutter = 6;
const lineMaxWidth = 320;

function isMapLine(heading: string, lines: string[], image: LocalImageReference | undefined): boolean {
  // A note with its own title stays a card, so the title keeps its place above the body.
  if (image || heading || !lines.length) return false;
  return lines.length <= maxLineRows && Array.from(lines.join("")).length <= maxLineCharacters;
}

function lineFace(lines: string[], textStyle: MapTextStyle, fixedWidth?: number): MapNoteFace {
  const textScale = mapTextScale(textStyle);
  const family = textStyle.font === "georgia" ? "Georgia" : '"Open Sans"';
  mapTextMetrics ??= new OffscreenCanvas(1, 1).getContext("2d")!;
  mapTextMetrics.font = `500 ${lineFontSize * textScale}px ${family}`;
  mapTextMetrics.letterSpacing = "0px";
  const limit = fixedWidth === undefined ? lineMaxWidth * textScale : Math.max(1, fixedWidth - lineGutter * 2 - 2);
  const space = mapTextMetrics.measureText(" ").width;
  let rows = 0;
  let widest = 0;
  for (const line of lines) {
    let row = 0;
    rows++;
    for (const word of line.split(/\s+/).filter(Boolean)) {
      const width = mapTextMetrics.measureText(word).width;
      if (row && row + space + width > limit) {
        widest = Math.max(widest, row);
        rows++;
        row = Math.min(width, limit);
      } else {
        row = row ? row + space + width : Math.min(width, limit);
      }
    }
    widest = Math.max(widest, row);
  }
  rows = Math.min(rows, fixedWidth === undefined ? maxLineRows + 1 : maxWrappedRows);
  const excerpt = lines.join("\n");
  return {
    ...blankMapFace, kind: "line", excerpt, excerptRows: rows,
    width: fixedWidth ?? Math.max(48, Math.ceil(widest) + lineGutter * 2 + 2),
    height: Math.ceil(rows * lineHeight * textScale + 8),
  };
}

// A side handle sets a fixed width. Text rewraps to it and a photo crops to it.
function mapNoteFace(
  markdown: string, compact = false, textStyle = defaultMapTextStyle, fixedWidth?: number,
): MapNoteFace {
  const parts = splitNoteMarkdown(markdown);
  if (parts.kind === "color") return colorFace(parts.title, parts.color!, fixedWidth);
  if (parts.kind === "tag") return tagFace(parts.title, parts.tagStyle!);
  if (parts.kind === "shape") return { ...blankMapFace, kind: "shape", heading: parts.title, shapeStyle: parts.shapeStyle,
    excerptRows: 0, width: parts.shapeStyle!.width, height: parts.shapeStyle!.height };
  if (parts.kind === "list") return listFace(parts.title, parts.list!, fixedWidth);
  const { headlineStyle, heading, text, lines: contentLines, passage, image } = noteMapContent(markdown);
  if (!headlineStyle && !compact && isMapLine(heading, contentLines, image)) {
    return lineFace(contentLines, textStyle, fixedWidth);
  }
  if (headlineStyle) {
    const scale = headlineStyle.scale / 100;
    mapTextMetrics ??= new OffscreenCanvas(1, 1).getContext("2d")!;
    mapTextMetrics.font = `600 ${19 * scale}px ${getComputedStyle(document.documentElement).fontFamily}`;
    mapTextMetrics.letterSpacing = `${-0.015 * 19 * scale}px`;
    const textWidth = mapTextMetrics.measureText(heading.replace(/[ \t\r\n\f]+/g, " ")).width;
    const naturalWidth = Math.ceil(textWidth) + 16 * scale + 1;
    const width = fixedWidth ?? Math.min(274 * scale, Math.max(64 * scale, naturalWidth));
    const rows = naturalWidth <= width ? 1 : fixedWidth === undefined ? 2
      : wrappedRows(heading, width - 16 * scale - 1, mapTextMetrics);
    return {
      ...blankMapFace, kind: "headline", headlineStyle, heading, excerptRows: rows,
      width, height: (12 + rows * 26) * scale,
    };
  }
  if (image && !heading && !text) {
    const scale = Math.min(256 / image.width, 184 / image.height);
    const height = Math.max(32, Math.round(image.height * scale));
    return {
      kind: "photo", heading: "", excerpt: "", excerptRows: 0, image, imageHeight: height,
      width: fixedWidth ?? Math.max(36, Math.round(image.width * scale)), height,
    };
  }
  const { length } = Array.from(text);
  const naturalWidth = compact && !image ? 144
    : Math.min(244, Math.max(image ? 176 : 144, 85 + Math.ceil(Math.sqrt(length)) * 10, heading.length * 7 + 18));
  const width = fixedWidth ?? naturalWidth;
  const textScale = mapTextScale(textStyle);
  const lineLength = Math.max(1, Math.floor((width - 24) / (7 * textScale)));
  // A narrowed card keeps roughly the excerpt it showed at its natural width.
  const rowLimit = (compact ? 2 : 4) * Math.max(1, Math.ceil(naturalWidth / width));
  const lines = Math.min(rowLimit, maxWrappedRows, Math.ceil(length / lineLength));
  const excerpt = Array.from(text).slice(0, lines * lineLength).join("").trimEnd();
  const imageHeight = image ? Math.max(32, Math.round(Math.min(176, naturalWidth * image.height / image.width))) : 0;
  const titleHeight = heading ? 22 * textScale : 0;
  return {
    kind: image ? "mixed" : "text", heading, excerpt: excerpt.length < text.length ? excerpt + "…" : excerpt,
    excerptRows: lines, passage, image,
    imageHeight, width, height: Math.max(38, imageHeight + titleHeight + lines * 18 * textScale + 18),
  };
}

const colorCaptionHeight = 44;

function colorFace(name: string, color: string, fixedWidth?: number): MapNoteFace {
  const width = fixedWidth ?? 136;
  const swatch = Math.min(160, Math.max(48, Math.round(width * 0.62)));
  return {
    ...blankMapFace, kind: "color", heading: name, excerpt: color, excerptRows: 1, color,
    imageHeight: swatch, width, height: swatch + colorCaptionHeight + (name ? 20 : 0),
  };
}

const tagHeight = 30;

function tagFace(word: string, tagStyle: TagStyle): MapNoteFace {
  mapTextMetrics ??= new OffscreenCanvas(1, 1).getContext("2d")!;
  mapTextMetrics.font = '600 14px "Open Sans"';
  mapTextMetrics.letterSpacing = "0px";
  const width = Math.max(44, Math.ceil(mapTextMetrics.measureText(word || "tag").width) + 30);
  return { ...blankMapFace, kind: "tag", heading: word, excerptRows: 1, tagStyle, width, height: tagHeight };
}

// List rows use 15 px type on 22 px lines. Each depth indents by 18 px past a 22 px marker column.
const listRowHeight = 22;
const listIndent = 18;
const listMarkerWidth = 22;
const listPadding = { x: 12, y: 10 };

function listFace(title: string, list: MapList, fixedWidth?: number): MapNoteFace {
  mapTextMetrics ??= new OffscreenCanvas(1, 1).getContext("2d")!;
  mapTextMetrics.letterSpacing = "0px";
  const items = list.items.filter(item => item.text.trim());
  mapTextMetrics.font = '400 15px "Open Sans"';
  const naturalWidth = Math.min(360, Math.max(168, ...items.map(item => Math.ceil(mapTextMetrics!.measureText(item.text).width)
    + listMarkerWidth + item.depth * listIndent + listPadding.x * 2 + 2)));
  mapTextMetrics.font = '600 15px "Open Sans"';
  const titleWidth = title ? Math.ceil(mapTextMetrics.measureText(title).width) + listPadding.x * 2 + 2 : 0;
  const width = fixedWidth ?? Math.min(360, Math.max(naturalWidth, titleWidth));
  mapTextMetrics.font = '400 15px "Open Sans"';
  const rows = items.map(item => wrappedRows(item.text, width - listPadding.x * 2 - listMarkerWidth - item.depth * listIndent - 2,
    mapTextMetrics!));
  mapTextMetrics.font = '600 15px "Open Sans"';
  const titleRows = title ? wrappedRows(title, width - listPadding.x * 2 - 2, mapTextMetrics) : 0;
  const total = rows.reduce((sum, count) => sum + count, 0);
  return {
    ...blankMapFace, kind: "list", heading: title, excerptRows: titleRows, list: { ...list, items }, listRows: rows, width,
    height: listPadding.y * 2 + titleRows * listRowHeight + (title && total ? 6 : 0) + Math.max(total, title ? 0 : 1) * listRowHeight,
  };
}

function refreshMapNoteFace(note: MapNote, width = note.mapWidth): void {
  note.face = mapNoteFace(note.body, /^\d{1,4}-\d{1,3}$/.test(note.id), note.mapTextStyle,
    width === undefined ? undefined : clampMapWidth(width));
}

const maxWrappedRows = 12;
const minMapWidth = 36;
const maxMapWidth = 840;

function clampMapWidth(width: number): number {
  return Math.min(maxMapWidth, Math.max(minMapWidth, Math.round(width)));
}

function wrappedRows(text: string, limit: number, metrics: OffscreenCanvasRenderingContext2D): number {
  const space = metrics.measureText(" ").width;
  let rows = 1;
  let row = 0;
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const width = metrics.measureText(word).width;
    if (row && row + space + width > limit) {
      rows++;
      row = width;
    } else {
      row = row ? row + space + width : width;
    }
  }
  return Math.min(rows, maxWrappedRows);
}

const minMapNoteScale = 0.5;
const maxMapNoteScale = 3;
const minPassageWidth = 240;
const maxPassageWidth = 840;
const defaultPassageWidth = 440;

function clampPassageWidth(width: number): number {
  return Math.min(maxPassageWidth, Math.max(minPassageWidth, width));
}

function passageImageHeight(image: LocalImageReference | undefined, width: number): number {
  return image ? Math.min(240, Math.ceil(width * image.height / image.width)) : 0;
}

function clampMapNoteScale(scale: number): number {
  return Math.min(maxMapNoteScale, Math.max(minMapNoteScale, scale));
}

function mapNoteSize(note: MapNote, scale = note.mapScale ?? 1, passage = note.passageSize): NoteImageSize {
  const { width, height } = passage ?? note.face;
  return { width: width * scale, height: height * scale };
}

function mapNoteBounds(note: MapNote, position = note.position, size = mapNoteSize(note)): LinkRect {
  const { width, height } = size;
  return { x: position.x - width / 2, y: position.y - height / 2, width, height };
}

// Corners scale an item and the two sides set its width.
type FrameHandle = "nw" | "ne" | "sw" | "se" | "w" | "e";
const frameHandles: readonly FrameHandle[] = ["nw", "ne", "sw", "se", "w", "e"];

// Keeps the corner or side opposite the dragged handle in place. Side handles keep the top edge.
function anchoredNoteBounds(bounds: LinkRect, size: NoteImageSize, handle: FrameHandle): LinkRect {
  return {
    x: handle.endsWith("w") ? bounds.x + bounds.width - size.width : bounds.x,
    y: handle.startsWith("n") ? bounds.y + bounds.height - size.height : bounds.y,
    ...size,
  };
}

function resizedNotePosition(bounds: LinkRect, size: NoteImageSize): Point {
  return { x: bounds.x + size.width / 2, y: bounds.y + size.height / 2 };
}
