const masonryGap = 44;

function noteEnvelope(notes: MapNote[], boundsFor = (note: MapNote) => mapNoteBounds(note)): LinkRect {
  let x = Infinity;
  let y = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const note of notes) {
    const card = boundsFor(note);
    x = Math.min(x, card.x);
    y = Math.min(y, card.y);
    right = Math.max(right, card.x + card.width);
    bottom = Math.max(bottom, card.y + card.height);
  }
  return { x, y, width: right - x, height: bottom - y };
}

function boardMember(note: MapNote, origin: Point, added = false): BoardMember {
  return { id: note.id, x: note.position.x - origin.x, y: note.position.y - origin.y, ...(added && { added: true }) };
}

function manualBoardPosition(layout: BoardLayout, member: BoardMember): Point {
  return { x: layout.origin.x + member.x, y: layout.origin.y + member.y };
}

function masonryOrigin(layout: BoardLayout): Point {
  return { x: layout.origin.x + (layout.masonryOffset?.x ?? 0), y: layout.origin.y + (layout.masonryOffset?.y ?? 0) };
}

function masonryPositions(
  notes: MapNote[], origin: Point, radius: number, sizeFor = mapNoteSize,
): Map<MapNote, Point> {
  const positions = new Map<MapNote, Point>();
  if (!notes.length) return positions;
  const columns: { width: number; height: number; cards: { note: MapNote; size: NoteImageSize; y: number }[] }[] =
    Array.from({ length: Math.ceil(Math.sqrt(notes.length)) }, () => ({ width: 0, height: 0, cards: [] }));
  for (const note of notes) {
    const size = sizeFor(note);
    const column = columns.reduce((shortest, next) => next.height < shortest.height ? next : shortest);
    column.cards.push({ note, size, y: column.height });
    column.width = Math.max(column.width, size.width);
    column.height += size.height + masonryGap;
  }
  let x = origin.x;
  for (const { width, cards } of columns) {
    for (const { note, size, y } of cards) {
      positions.set(note, { x: x + size.width / 2, y: origin.y + y + size.height / 2 });
    }
    x += width + masonryGap;
  }
  const bounds = noteEnvelope(notes, note => {
    const center = positions.get(note)!;
    const size = sizeFor(note);
    return { ...size, x: center.x - size.width / 2, y: center.y - size.height / 2 };
  });
  if (noteBoundsClearLimbo(bounds, radius)) return positions;
  // Keep the packed surface outside Limbo even when the manual arrangement wraps around it.
  const edge = limboSafeRadius(radius) + 1;
  const xEdge = Math.max(bounds.x, -bounds.x - bounds.width, 0);
  const yEdge = Math.max(bounds.y, -bounds.y - bounds.height, 0);
  const targetX = Math.sqrt(Math.max(0, edge ** 2 - yEdge ** 2));
  const targetY = Math.sqrt(Math.max(0, edge ** 2 - xEdge ** 2));
  const offsets = [
    { x: targetX - bounds.x, y: 0 },
    { x: -targetX - bounds.x - bounds.width, y: 0 },
    { x: 0, y: targetY - bounds.y },
    { x: 0, y: -targetY - bounds.y - bounds.height },
  ];
  const distance = ({ x, y }: Point) => Math.abs(x) + Math.abs(y);
  const offset = offsets.reduce((closest, next) => distance(next) < distance(closest) ? next : closest);
  for (const point of positions.values()) {
    point.x += offset.x;
    point.y += offset.y;
  }
  return positions;
}

function masonryInsertion(notes: MapNote[], note: MapNote, point: Point): string[] {
  if (!notes.length) return [note.id];
  let target = 0;
  let distance = Infinity;
  let centerDistance = Infinity;
  for (const [index, candidate] of notes.entries()) {
    const { x, y, width, height } = mapNoteBounds(candidate);
    const dx = Math.max(x - point.x, point.x - x - width, 0);
    const dy = Math.max(y - point.y, point.y - y - height, 0);
    const edge = dx ** 2 + dy ** 2;
    const center = (point.x - candidate.position.x) ** 2 + (point.y - candidate.position.y) ** 2;
    if (edge > distance || (edge === distance && center >= centerDistance)) continue;
    target = index;
    distance = edge;
    centerDistance = center;
  }
  const order = notes.filter(candidate => candidate !== note).map(candidate => candidate.id);
  if (!notes.includes(note) && point.y > notes[target].position.y) target++;
  order.splice(target, 0, note.id);
  return order;
}

function boardDropObstacles(size: NoteImageSize, occupied: LinkRect[]): LinkRect[] {
  // Expand the occupied rectangles so a collision can be tested at the incoming card's center.
  return occupied.map(rect => ({
    x: rect.x - size.width / 2, y: rect.y - size.height / 2,
    width: rect.width + size.width, height: rect.height + size.height,
  }));
}

function boardDropBlocked(point: Point, obstacles: LinkRect[]): boolean {
  return obstacles.some(rect => point.x > rect.x && point.x < rect.x + rect.width
    && point.y > rect.y && point.y < rect.y + rect.height);
}

function nearestBoardDrop(point: Point, obstacles: LinkRect[]): Point {
  let best = point;
  let distance = Infinity;
  const xs = new Set([point.x, ...obstacles.flatMap(rect => [rect.x, rect.x + rect.width])]);
  const byTop = obstacles.slice().sort((a, b) => a.y - b.y);
  for (const x of xs) {
    const dx = (x - point.x) ** 2;
    if (dx >= distance) continue;
    let top = -Infinity;
    let bottom = -Infinity;
    for (const rect of byTop) {
      if (x <= rect.x || x >= rect.x + rect.width) continue;
      if (rect.y >= point.y && bottom <= point.y) break;
      // Touching intervals leave a free coordinate between them.
      if (rect.y >= bottom) {
        if (bottom > point.y) break;
        top = rect.y;
      }
      bottom = Math.max(bottom, rect.y + rect.height);
    }
    const candidates = top < point.y && point.y < bottom ? [top, bottom] : [point.y];
    for (const y of candidates) {
      const squared = dx + (y - point.y) ** 2;
      if (squared >= distance) continue;
      best = { x, y };
      distance = squared;
    }
  }
  return best;
}

function restoreManualBoard(layout: BoardLayout, notes: MapNote[], outside: LinkRect[]): BoardLayout {
  const byId = new Map(notes.map(note => [note.id, note]));
  const occupied = outside.slice();
  const displaced: BoardMember[] = [];
  const restored = new Map<string, BoardMember>();
  for (const member of layout.members) {
    const note = byId.get(member.id);
    if (!note) continue;
    const point = manualBoardPosition(layout, member);
    if (member.added && boardDropBlocked(point, boardDropObstacles(mapNoteSize(note), occupied))) {
      displaced.push(member);
    } else {
      occupied.push(mapNoteBounds(note, point));
    }
  }
  for (const member of displaced) {
    const note = byId.get(member.id)!;
    const point = nearestBoardDrop(manualBoardPosition(layout, member), boardDropObstacles(mapNoteSize(note), occupied));
    occupied.push(mapNoteBounds(note, point));
    restored.set(member.id, { id: member.id, x: point.x - layout.origin.x, y: point.y - layout.origin.y });
  }
  return {
    origin: layout.origin, order: layout.order, autolayout: false,
    members: layout.members.map(({ id, x, y }) => restored.get(id) ?? { id, x, y }),
  };
}
