interface Point {
  x: number;
  y: number;
}

interface Camera extends Point {
  scale: number;
}

interface MapRegion extends Point {
  id: string;
  title: string;
  tint: "cool" | "warm";
}

interface MapNote {
  id: string;
  title: string;
  body: string;
  face: MapNoteFace;
  mapScale?: number;
  mapWidth?: number;
  mapPassage?: MapPassage;
  mapTextStyle?: MapTextStyle;
  passageSize?: NoteImageSize;
  position: Point;
  region: MapRegion | undefined;
  inLimbo?: true;
}

interface MapLink {
  from: MapNote;
  to: MapNote;
}

interface IslandLink {
  from: MapRegion;
  to: MapRegion;
}

interface MapFixture {
  regions: MapRegion[];
  notes: MapNote[];
  links: MapLink[];
  islandLinks: IslandLink[];
}

function resolveNoteThreads(threads: NoteThread[], notes: MapNote[]): MapLink[] {
  const byId = new Map(notes.map(note => [note.id, note]));
  const links: MapLink[] = [];
  for (const { fromId, toId } of threads) {
    const from = byId.get(fromId);
    const to = byId.get(toId);
    if (from && to) links.push({ from, to });
  }
  return links;
}

const regionWidth = 520;
const regionHeight = 344;
const regionStepX = 616;
const regionCorner = 12;
const mapDetailScale = 0.62;
const openNoteScale = 1.8;
const maxMapScale = 3.2;
const emptyLimboRadius = 124;
const limboSafeMargin = 32;

function limboSafeRadius(radius: number): number {
  return radius + limboSafeMargin;
}

function noteClearsLimbo(note: MapNote, position: Point, radius: number): boolean {
  return noteBoundsClearLimbo(mapNoteBounds(note, position), radius);
}

function noteBoundsClearLimbo({ x, y, width, height }: LinkRect, radius: number): boolean {
  return Math.hypot(Math.max(x, -x - width, 0), Math.max(y, -y - height, 0)) > limboSafeRadius(radius);
}

function limboCamera(viewport: Point, radius: number): Camera {
  const scale = Math.min(boardScale(viewport.x), Math.max(1, Math.min(viewport.x, viewport.y) - 104) / (2 * radius));
  return cameraAt({ x: 0, y: 0 }, { x: viewport.x / 2, y: viewport.y / 2 }, scale);
}

function limboRadius(notes: MapNote[]): number {
  let count = 0;
  let edge = 0;
  for (const note of notes) {
    if (!note.inLimbo) continue;
    count++;
    const { width, height } = mapNoteSize(note);
    edge = Math.max(edge, Math.hypot(Math.abs(note.position.x) + width / 2, Math.abs(note.position.y) + height / 2));
  }
  return Math.max(Math.sqrt(emptyLimboRadius ** 2 + count * 2300), edge + 16);
}

function firstLimboPosition(notes: MapNote[], size: NoteImageSize = blankMapFace): Point {
  const looseNotes = notes.filter(note => !note.region).map(note => ({ ...mapNoteSize(note), position: note.position }));
  const { width, height } = size;
  const stepX = width + 16;
  const stepY = height + 16;
  const widest = Math.max(width, ...looseNotes.map(note => note.width));
  const tallest = Math.max(height, ...looseNotes.map(note => note.height));
  const blockedPerNote = (1 + Math.ceil((width + widest + 16) / stepX))
    * (1 + Math.ceil((height + tallest + 16) / stepY));
  const rings = 1 + Math.ceil(Math.sqrt(looseNotes.length * blockedPerNote + 1) / 2);
  let closest: Point | undefined;
  let distance = Infinity;
  for (let y = -rings * stepY; y <= rings * stepY; y += stepY) {
    for (let x = -rings * stepX; x <= rings * stepX; x += stepX) {
      const edge = Math.hypot(Math.abs(x) + width / 2, Math.abs(y) + height / 2);
      if (edge >= distance || looseNotes.some(note =>
        Math.abs(note.position.x - x) < (width + note.width) / 2 + 8
        && Math.abs(note.position.y - y) < (height + note.height) / 2 + 8)) continue;
      closest = { x, y };
      distance = edge;
    }
  }
  return closest!;
}

const islandLimboGap = 12;

function islandDistanceFromLimbo(x: number, y: number): number {
  return Math.hypot(Math.max(x, -x - regionWidth, 0), Math.max(y, -y - regionHeight, 0));
}

function clearOfLimbo(position: Point, radius: number): Point {
  const target = radius + islandLimboGap;
  if (islandDistanceFromLimbo(position.x, position.y) >= target) return position;

  const centerX = position.x + regionWidth / 2;
  const centerY = position.y + regionHeight / 2;
  const length = Math.hypot(centerX, centerY);
  const dx = length ? centerX / length : 0;
  const dy = length ? centerY / length : -1;
  let low = 0;
  let high = target + Math.hypot(regionWidth, regionHeight);
  for (let step = 0; step < 24; step++) {
    const middle = (low + high) / 2;
    if (islandDistanceFromLimbo(position.x + dx * middle, position.y + dy * middle) < target) low = middle;
    else high = middle;
  }
  return { x: position.x + dx * high, y: position.y + dy * high };
}

function limboBoardPositions(homes: Map<MapRegion, Point>, radius: number): Map<MapRegion, Point> {
  const targets = new Map<MapRegion, Point>();
  const distance = (point: Point) => Math.hypot(point.x + regionWidth / 2, point.y + regionHeight / 2);
  const innerFirst = [...homes].sort((a, b) => distance(a[1]) - distance(b[1]));
  for (const [region, home] of innerFirst) {
    const target = { ...clearOfLimbo(home, radius) };
    for (const [inner, previous] of targets) {
      const innerHome = homes.get(inner)!;
      if (previous.x === innerHome.x && previous.y === innerHome.y) continue;
      if (Math.abs(target.x - previous.x) >= regionWidth || Math.abs(target.y - previous.y) >= regionHeight) continue;
      // Keep an inner board from crowding a previously separate neighbor as it moves outward.
      if (home.x >= innerHome.x + regionWidth && home.x + regionWidth / 2 >= 0) {
        target.x = Math.max(target.x, previous.x + regionWidth + 12);
      } else if (home.x + regionWidth <= innerHome.x && home.x + regionWidth / 2 <= 0) {
        target.x = Math.min(target.x, previous.x - regionWidth - 12);
      } else if (home.y >= innerHome.y + regionHeight && home.y + regionHeight / 2 >= 0) {
        target.y = Math.max(target.y, previous.y + regionHeight + 12);
      } else if (home.y + regionHeight <= innerHome.y && home.y + regionHeight / 2 <= 0) {
        target.y = Math.min(target.y, previous.y - regionHeight - 12);
      }
    }
    targets.set(region, target);
  }
  return targets;
}

function worldPoint(camera: Camera, screen: Point): Point {
  return { x: (screen.x - camera.x) / camera.scale, y: (screen.y - camera.y) / camera.scale };
}

function screenPoint(camera: Camera, position: Point): Point {
  return { x: camera.x + position.x * camera.scale, y: camera.y + position.y * camera.scale };
}

function cameraAt(position: Point, target: Point, scale: number): Camera {
  return { x: target.x - position.x * scale, y: target.y - position.y * scale, scale };
}

function blendCamera(from: Camera, to: Camera, amount: number): Camera {
  return {
    x: from.x + (to.x - from.x) * amount,
    y: from.y + (to.y - from.y) * amount,
    scale: from.scale + (to.scale - from.scale) * amount,
  };
}

function approachesZoomStop(shown: number, requested: number, stop: number): boolean {
  return shown < stop && shown >= stop / 1.32 && requested >= stop / 1.12 && requested <= stop * 1.12;
}

function containsPoint(region: MapRegion, point: Point, margin: number): boolean {
  const x = point.x - region.x;
  const y = point.y - region.y;
  if (x < -margin || x > regionWidth + margin || y < -margin || y > regionHeight + margin) return false;
  const cornerX = Math.max(regionCorner - x, x - (regionWidth - regionCorner), 0);
  const cornerY = Math.max(regionCorner - y, y - (regionHeight - regionCorner), 0);
  return Math.hypot(cornerX, cornerY) <= regionCorner + margin;
}

function regionAt(regions: MapRegion[], point: Point, previous: MapRegion | undefined): MapRegion | undefined {
  const margin = 10;
  if (previous && containsPoint(previous, point, margin)) return previous;
  return topRegionAt(regions, point, -margin);
}

function topRegionAt(regions: MapRegion[], point: Point, margin = 0): MapRegion | undefined {
  for (let index = regions.length - 1; index >= 0; index--) {
    if (containsPoint(regions[index], point, margin)) return regions[index];
  }
}

function overviewCamera(regions: MapRegion[], viewport: Point, radius = 0, notes: MapNote[] = []): Camera {
  let left = Math.min(-radius, ...regions.map(region => region.x));
  let top = Math.min(-radius, ...regions.map(region => region.y));
  let right = Math.max(radius, ...regions.map(region => region.x + regionWidth));
  let bottom = Math.max(radius, ...regions.map(region => region.y + regionHeight));
  for (const note of notes) {
    if (note.region || note.inLimbo) continue;
    const { x, y, width, height } = mapNoteBounds(note);
    const margin = boardRim;
    left = Math.min(left, x - margin);
    top = Math.min(top, y - margin - boardCaptionRoom);
    right = Math.max(right, x + width + margin);
    bottom = Math.max(bottom, y + height + margin);
  }
  const scale = Math.min(0.55, Math.max(1, viewport.x - 48) / (right - left),
    Math.max(1, viewport.y - 96) / (bottom - top));
  return cameraAt({ x: (left + right) / 2, y: (top + bottom) / 2 },
    { x: viewport.x / 2, y: (viewport.y - 32) / 2 }, scale);
}

function boardScale(width: number): number {
  return Math.min(1, Math.max(0.7, (width - 48) / (regionStepX + regionWidth)));
}

function savedNotePlacement(note: MapNote): NotePlacement {
  return {
    x: note.position.x - (note.region?.x ?? 0),
    y: note.position.y - (note.region?.y ?? 0),
    regionId: note.region?.id ?? null,
    ...(note.inLimbo && { inLimbo: true }),
    ...(note.mapScale !== undefined && note.mapScale !== 1 && { mapScale: note.mapScale }),
    ...(note.mapWidth !== undefined && { mapWidth: note.mapWidth }),
    ...(note.mapPassage && { mapPassage: note.mapPassage }),
    ...(note.mapTextStyle && { mapTextStyle: note.mapTextStyle }),
  };
}

function restoreMapLayout(
  fixture: MapFixture, layout: PrototypeLayout, measurePassage: (note: MapNote, width: number) => NoteImageSize,
): void {
  const regions = new Map(fixture.regions.map(region => [region.id, region]));
  const seeded = fixture.notes.map(savedNotePlacement);
  for (const region of fixture.regions) {
    const saved = layout.islands[region.id];
    if (saved) {
      region.x = saved.x;
      region.y = saved.y;
    }
  }
  fixture.regions.sort((a, b) => (layout.islands[a.id]?.placedAt ?? 0) - (layout.islands[b.id]?.placedAt ?? 0));
  fixture.notes.forEach((note, index) => {
    const saved = layout.notes[note.id];
    const placement = saved && (saved.regionId === null || regions.has(saved.regionId)) ? saved : seeded[index];
    note.region = placement.regionId === null ? undefined : regions.get(placement.regionId);
    note.inLimbo = placement.inLimbo;
    note.mapScale = saved?.mapScale;
    note.mapPassage = saved?.mapPassage;
    note.mapTextStyle = saved?.mapTextStyle;
    note.mapWidth = saved?.mapWidth;
    if (note.mapTextStyle || note.mapWidth !== undefined) refreshMapNoteFace(note);
    if (note.mapPassage?.shown && note.face.passage) note.passageSize = measurePassage(note, note.mapPassage.width);
    note.position = {
      x: placement.x + (note.region?.x ?? 0),
      y: placement.y + (note.region?.y ?? 0),
    };
  });
  for (const note of fixture.notes) {
    const formerRegion = layout.notes[note.id]?.regionId;
    if (formerRegion == null || regions.has(formerRegion) || note.region) continue;
    note.position = firstLimboPosition(fixture.notes.filter(other => other !== note), mapNoteSize(note));
    note.inLimbo = true;
  }
}
