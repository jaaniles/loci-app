interface MapCluster {
  notes: MapNote[];
  anchor?: MapNote;
  layout?: BoardLayout;
  caption?: string;
  territory?: BoardTerritory;
}

interface ClusterLayout {
  clusters: MapCluster[];
  contacts: NoteContact[];
}

interface BoardTerritory {
  footprint: Point[];
  outline: Point[];
  caption?: LinkRect;
}

const clusterJoinGap = 160;
const clusterLeaveGap = 208;
const boardRim = 64;
const boardCaptionRoom = 56;
const boardGutter = 44;

function clusterContactKey(a: string, b: string): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

function mapClusters(
  notes: MapNote[], prior: NoteContact[], radius: number, boards: BoardIdentities,
  boundsFor = (note: MapNote) => mapNoteBounds(note),
  onGround = (note: MapNote) => !note.region && !note.inLimbo,
  boardLayouts: BoardLayout[] = [],
): ClusterLayout {
  const byId = new Map(notes.filter(onGround).map(note => [note.id, note]));
  const assigned = new Set(boardLayouts.flatMap(layout => layout.order));
  const ground = [...byId.values()].filter(note => !assigned.has(note.id)).map(note => ({ note, rect: boundsFor(note) }))
    .filter(({ rect }) => noteBoundsClearLimbo(rect, radius))
    .sort((a, b) => a.note.id.localeCompare(b.note.id));
  const previous = new Set(prior.map(([a, b]) => clusterContactKey(a, b)));
  const neighbors = new Map(ground.map(({ note }) => [note, [] as { note: MapNote; gap: number }[]]));
  const edges: { a: MapNote; b: MapNote; gap: number; retained: boolean }[] = [];
  const contacts: NoteContact[] = [];
  for (const [index, { note: a, rect: from }] of ground.entries()) {
    for (let i = index + 1; i < ground.length; i++) {
      const { note: b, rect: to } = ground[i];
      const dx = Math.max(0, from.x - to.x - to.width, to.x - from.x - from.width);
      const dy = Math.max(0, from.y - to.y - to.height, to.y - from.y - from.height);
      const gapSquared = dx * dx + dy * dy;
      if (gapSquared > clusterLeaveGap ** 2) continue;
      const retained = previous.has(clusterContactKey(a.id, b.id));
      if ((gapSquared > clusterJoinGap ** 2 && !retained)
        || !boardContactClearsLimbo(from, to, radius)) continue;
      edges.push({ a, b, gap: gapSquared, retained });
    }
  }

  // Rebuild existing boards before evaluating new contacts between them.
  // A component with an anchor always keeps that anchor as its root.
  const parents = new Map<MapNote, MapNote>();
  function root(note: MapNote): MapNote {
    let head = note;
    while (parents.has(head)) head = parents.get(head)!;
    if (head !== note) parents.set(note, head);
    return head;
  }
  if (Object.keys(boards).length > 1) {
    edges.sort((a, b) => Number(b.retained) - Number(a.retained) || a.gap - b.gap);
  }
  for (const { a, b, gap } of edges) {
    const first = root(a);
    const second = root(b);
    if (first !== second) {
      if (boards[first.id] && boards[second.id]) continue;
      if (boards[second.id]) parents.set(first, second);
      else parents.set(second, first);
    }
    contacts.push([a.id, b.id]);
    neighbors.get(a)!.push({ note: b, gap });
    neighbors.get(b)!.push({ note: a, gap });
  }

  const clusters: MapCluster[] = [];
  const visited = new Set<MapNote>();
  for (const [note, peers] of neighbors) {
    if ((!peers.length && !boards[note.id]) || visited.has(note)) continue;
    const cluster: MapCluster = { notes: [note] };
    clusters.push(cluster);
    visited.add(note);
    for (const member of cluster.notes) {
      if (boards[member.id]) cluster.anchor = member;
      const nearby = neighbors.get(member)!.sort((a, b) => a.gap - b.gap);
      for (const { note: neighbor } of nearby) {
        if (visited.has(neighbor)) continue;
        visited.add(neighbor);
        cluster.notes.push(neighbor);
      }
    }
  }
  for (const layout of boardLayouts) {
    const members = layout.order.flatMap(id => byId.get(id) ?? []);
    if (!members.length) continue;
    clusters.push({ notes: members, layout, anchor: members.find(note => boards[note.id]) });
  }
  for (const cluster of clusters) {
    const anchor = cluster.anchor;
    if (!anchor) continue;
    const name = boards[anchor.id].name;
    const sameHeadline = anchor.face.kind === "headline" && anchor.face.headlineStyle?.showInOverview
      && name.localeCompare(anchor.face.heading.trim(), undefined, { sensitivity: "accent" }) === 0;
    if (!sameHeadline) cluster.caption = name;
  }
  return { clusters, contacts };
}

function closestAxisPoints(startA: number, endA: number, startB: number, endB: number): [number, number] {
  if (endA < startB) return [endA, startB];
  if (endB < startA) return [startA, endB];
  const middle = (Math.max(startA, startB) + Math.min(endA, endB)) / 2;
  return [middle, middle];
}

function closestBoardContact(from: LinkRect, to: LinkRect): [Point, Point] {
  const [x, endX] = closestAxisPoints(from.x, from.x + from.width, to.x, to.x + to.width);
  const [y, endY] = closestAxisPoints(from.y, from.y + from.height, to.y, to.y + to.height);
  return [{ x, y }, { x: endX, y: endY }];
}

function boardContactClearsLimbo(from: LinkRect, to: LinkRect, radius: number): boolean {
  const [{ x, y }, end] = closestBoardContact(from, to);
  const dx = end.x - x;
  const dy = end.y - y;
  const lengthSquared = dx * dx + dy * dy;
  if (!lengthSquared) return true;
  const along = Math.max(0, Math.min(1, -(x * dx + y * dy) / lengthSquared));
  return Math.hypot(x + along * dx, y + along * dy) > limboSafeRadius(radius);
}

function boardHull(points: Point[]): Point[] {
  points.sort((a, b) => a.x - b.x || a.y - b.y);
  function edge(ordered: Point[]): Point[] {
    const result: Point[] = [];
    for (const point of ordered) {
      while (result.length >= 2) {
        const a = result[result.length - 2];
        const b = result[result.length - 1];
        if ((b.x - a.x) * (point.y - a.y) > (b.y - a.y) * (point.x - a.x)) break;
        result.pop();
      }
      result.push(point);
    }
    result.pop();
    return result;
  }
  return [...edge(points), ...edge(points.reverse())];
}

function boardTerritory(cluster: MapCluster, boundsFor = (note: MapNote) => mapNoteBounds(note)): BoardTerritory {
  if (cluster.territory) return cluster.territory;
  const cards = cluster.notes.map(boundsFor);
  let caption: LinkRect | undefined;
  if (cluster.caption) {
    const top = cards.reduce((first, card) => card.y < first.y || (card.y === first.y && card.x < first.x) ? card : first);
    const left = Math.min(...cards.map(card => card.x));
    const right = Math.max(...cards.map(card => card.x + card.width));
    const width = Math.min(360, right - left);
    const x = Math.min(top.x, right - width);
    caption = { x, y: top.y - boardCaptionRoom, width, height: boardCaptionRoom };
  }
  const footprint = boardHull((caption ? [...cards, caption] : cards).flatMap(({ x, y, width, height }) => [
    { x, y }, { x: x + width, y }, { x: x + width, y: y + height }, { x, y: y + height },
  ]));
  // A shared perimeter keeps every part of the interior usable, including diagonal gaps.
  const outline = footprint.flatMap((corner, index) => {
    const a = footprint[(index + footprint.length - 1) % footprint.length];
    const b = footprint[(index + 1) % footprint.length];
    const lead = Math.hypot(corner.x - a.x, corner.y - a.y);
    const trail = Math.hypot(b.x - corner.x, b.y - corner.y);
    const incoming = { x: (corner.x - a.x) / lead, y: (corner.y - a.y) / lead };
    const outgoing = { x: (b.x - corner.x) / trail, y: (b.y - corner.y) / trail };
    const dot = incoming.x * outgoing.x + incoming.y * outgoing.y;
    const inset = boardRim / (1 + dot);
    const tip = {
      x: corner.x + inset * (incoming.y + outgoing.y),
      y: corner.y - inset * (incoming.x + outgoing.x),
    };
    // Round long shoulders while keeping the curve outside the original footprint.
    const halfTurn = Math.sqrt(Math.max(0, (1 - dot) / 2));
    const run = Math.min(0.42 * lead, 0.42 * trail, 216, 2 * (boardRim - 8) / halfTurn);
    return Array.from({ length: 9 }, (_, step) => {
      const t = step / 8;
      const start = (1 - t) ** 2 * run;
      const end = t ** 2 * run;
      return {
        x: tip.x - start * incoming.x + end * outgoing.x,
        y: tip.y - start * incoming.y + end * outgoing.y,
      };
    });
  });
  return cluster.territory = { footprint, outline, caption };
}

function pointEnvelope(points: Point[]): LinkRect {
  const bounds = { x: Infinity, y: Infinity, width: 0, height: 0 };
  let right = -Infinity;
  let bottom = -Infinity;
  for (const { x, y } of points) {
    bounds.x = Math.min(bounds.x, x);
    bounds.y = Math.min(bounds.y, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  bounds.width = right - bounds.x;
  bounds.height = bottom - bounds.y;
  return bounds;
}

function boardGutterAxis(first: Point[], second: Point[]): { axis: Point; middle: number; gap: number } | undefined {
  let best: { axis: Point; middle: number; gap: number } | undefined;
  for (const footprint of [first, second]) {
    for (const [index, a] of footprint.entries()) {
      const b = footprint[(index + 1) % footprint.length];
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      const axis = { x: (b.y - a.y) / length, y: (a.x - b.x) / length };
      const project = (point: Point) => point.x * axis.x + point.y * axis.y;
      const firstProjection = first.map(project);
      const secondProjection = second.map(project);
      const firstStart = Math.min(...firstProjection);
      const firstEnd = Math.max(...firstProjection);
      const secondStart = Math.min(...secondProjection);
      const secondEnd = Math.max(...secondProjection);
      const forward = secondStart > firstEnd;
      const gap = forward ? secondStart - firstEnd : firstStart - secondEnd;
      if (gap <= (best?.gap ?? 0)) continue;
      const middle = forward ? (firstEnd + secondStart) / 2 : -(firstStart + secondEnd) / 2;
      best = { axis: forward ? axis : { x: -axis.x, y: -axis.y }, middle, gap };
    }
  }
  return best;
}

function trimBoardPadding(outline: Point[], axis: Point, limit: number): Point[] {
  const trimmed: Point[] = [];
  const distance = (point: Point) => point.x * axis.x + point.y * axis.y - limit;
  let previous = outline[outline.length - 1];
  let previousDistance = distance(previous);
  for (const point of outline) {
    const nextDistance = distance(point);
    if ((previousDistance < 0 && nextDistance > 0) || (previousDistance > 0 && nextDistance < 0)) {
      const t = previousDistance / (previousDistance - nextDistance);
      trimmed.push({ x: previous.x + (point.x - previous.x) * t, y: previous.y + (point.y - previous.y) * t });
    }
    if (nextDistance <= 0) trimmed.push(point);
    previous = point;
    previousDistance = nextDistance;
  }
  return trimmed;
}

function prepareBoardTerritories(clusters: MapCluster[], boundsFor = (note: MapNote) => mapNoteBounds(note)): void {
  if (clusters.every(cluster => cluster.territory)) return;
  const boards = clusters.map(cluster => boardTerritory(cluster, boundsFor));
  const boxes = boards.map(board => pointEnvelope(board.outline));
  for (const [index, first] of boards.entries()) {
    const a = boxes[index];
    for (let next = index + 1; next < boards.length; next++) {
      const b = boxes[next];
      if (a.x + a.width + boardGutter < b.x || b.x + b.width + boardGutter < a.x
        || a.y + a.height + boardGutter < b.y || b.y + b.height + boardGutter < a.y) continue;
      const second = boards[next];
      const separation = boardGutterAxis(first.footprint, second.footprint);
      if (!separation) continue;
      // Leave a gap through the added margin. Never crop either board's content.
      const { axis, middle, gap } = separation;
      const half = Math.min(boardGutter, gap / 2) / 2;
      first.outline = trimBoardPadding(first.outline, axis, middle - half);
      second.outline = trimBoardPadding(second.outline, { x: -axis.x, y: -axis.y }, -middle - half);
    }
  }
}

function boardAt(clusters: MapCluster[], point: Point, limbo: number): MapCluster | undefined {
  if (Math.hypot(point.x, point.y) <= limboSafeRadius(limbo)) return;
  prepareBoardTerritories(clusters);
  let nearest: MapCluster | undefined;
  let nearestDistance = Infinity;
  for (let i = clusters.length - 1; i >= 0; i--) {
    const cluster = clusters[i];
    const { outline } = boardTerritory(cluster);
    let inside = false;
    for (const [index, a] of outline.entries()) {
      const b = outline[(index + 1) % outline.length];
      if ((a.y > point.y) !== (b.y > point.y)
        && point.x < a.x + (b.x - a.x) * (point.y - a.y) / (b.y - a.y)) inside = !inside;
    }
    if (!inside) continue;
    let distance = Infinity;
    for (const note of cluster.notes) {
      const { x, y, width, height } = mapNoteBounds(note);
      const dx = Math.max(x - point.x, point.x - x - width, 0);
      const dy = Math.max(y - point.y, point.y - y - height, 0);
      distance = Math.min(distance, dx * dx + dy * dy);
    }
    if (distance < nearestDistance) {
      nearest = cluster;
      nearestDistance = distance;
      if (distance === 0) return nearest;
    }
  }
  return nearest;
}

function traceBoard(drawing: CanvasRenderingContext2D, { outline }: BoardTerritory): void {
  const [first, ...rest] = outline;
  drawing.beginPath();
  drawing.moveTo(first.x, first.y);
  for (const point of rest) drawing.lineTo(point.x, point.y);
  drawing.closePath();
}
