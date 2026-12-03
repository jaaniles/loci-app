interface LinkRect extends Point {
  width: number;
  height: number;
}

interface NoteLinkRect extends LinkRect {
  region: MapRegion | undefined;
}

interface LinkPort {
  anchor: Point;
  gate: Point;
}

interface MapLinkRoutes {
  islands: Point[][];
  notes: Point[][];
  routeNote(from: MapNote, to: MapNote): Point[];
}

function enclosesRect(outer: LinkRect, inner: LinkRect): boolean {
  return inner.x >= outer.x && inner.y >= outer.y
    && inner.x + inner.width <= outer.x + outer.width
    && inner.y + inner.height <= outer.y + outer.height;
}

function growRect(rect: LinkRect, margin: number): LinkRect {
  return { x: rect.x - margin, y: rect.y - margin, width: rect.width + 2 * margin, height: rect.height + 2 * margin };
}

function segmentCrossesRect(a: Point, b: Point, rect: LinkRect): boolean {
  const right = rect.x + rect.width;
  const bottom = rect.y + rect.height;
  if (Math.max(a.x, b.x) <= rect.x || Math.min(a.x, b.x) >= right
    || Math.max(a.y, b.y) <= rect.y || Math.min(a.y, b.y) >= bottom) return false;

  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const x1 = dx === 0 ? -Infinity : (rect.x - a.x) / dx;
  const x2 = dx === 0 ? Infinity : (right - a.x) / dx;
  const y1 = dy === 0 ? -Infinity : (rect.y - a.y) / dy;
  const y2 = dy === 0 ? Infinity : (bottom - a.y) / dy;
  const enter = Math.max(0, Math.min(x1, x2), Math.min(y1, y2));
  const exit = Math.min(1, Math.max(x1, x2), Math.max(y1, y2));
  return exit - enter > 1e-9;
}

function linkDistance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function linkPorts(rect: LinkRect, grown: LinkRect): LinkPort[] {
  const x = rect.x + rect.width / 2;
  const y = rect.y + rect.height / 2;
  return [
    { anchor: { x: rect.x, y }, gate: { x: grown.x, y } },
    { anchor: { x: rect.x + rect.width, y }, gate: { x: grown.x + grown.width, y } },
    { anchor: { x, y: rect.y }, gate: { x, y: grown.y } },
    { anchor: { x, y: rect.y + rect.height }, gate: { x, y: grown.y + grown.height } },
  ];
}

function rectCorners(rect: LinkRect): Point[] {
  const right = rect.x + rect.width;
  const bottom = rect.y + rect.height;
  return [{ x: rect.x, y: rect.y }, { x: right, y: rect.y }, { x: right, y: bottom }, { x: rect.x, y: bottom }];
}

function routeLink(from: LinkRect, to: LinkRect, blockers: LinkRect[], clearance: number): Point[] {
  const fromBox = growRect(from, clearance);
  const toBox = growRect(to, clearance);
  const otherBoxes = blockers.filter(box => box !== from && box !== to).map(box => growRect(box, clearance));
  const obstacles = [fromBox, toBox, ...otherBoxes];
  const startPorts = linkPorts(from, fromBox).filter(port =>
    !obstacles.some(box => box !== fromBox && segmentCrossesRect(port.anchor, port.gate, box)));
  const endPorts = linkPorts(to, toBox).filter(port =>
    !obstacles.some(box => box !== toBox && segmentCrossesRect(port.anchor, port.gate, box)));
  if (startPorts.length === 0 || endPorts.length === 0) return [];

  const clear = (a: Point, b: Point) => !obstacles.some(box => segmentCrossesRect(a, b, box));
  let best = Infinity;
  let direct: Point[] = [];
  for (const start of startPorts) {
    for (const end of endPorts) {
      const length = linkDistance(start.gate, end.gate);
      if (length < best && clear(start.gate, end.gate)) {
        best = length;
        direct = [start.anchor, start.gate, end.gate, end.anchor];
      }
    }
  }
  if (direct.length) return direct;

  // The obstacle corners are visibility-graph waypoints. Search from all
  // usable source ports at once and stop at the nearest reachable target port.
  const endIndex = startPorts.length;
  const cornerIndex = endIndex + endPorts.length;
  const points = [
    ...startPorts.map(port => port.gate),
    ...endPorts.map(port => port.gate),
    ...obstacles.flatMap(rectCorners),
  ];
  const costs = points.map((_, index) => index < endIndex ? 0 : Infinity);
  const previous = points.map(() => -1);
  const visited = new Uint8Array(points.length);
  for (;;) {
    let next = -1;
    for (let index = 0; index < points.length; index++) {
      if (!visited[index] && costs[index] < (next === -1 ? Infinity : costs[next])) next = index;
    }
    if (next === -1) return [];
    if (next >= endIndex && next < cornerIndex) {
      const path = [endPorts[next - endIndex].anchor, points[next]];
      while (previous[next] !== -1) {
        next = previous[next];
        path.push(points[next]);
      }
      path.push(startPorts[next].anchor);
      return path.reverse();
    }
    visited[next] = 1;
    for (let index = endIndex; index < points.length; index++) {
      if (visited[index]) continue;
      const cost = costs[next] + linkDistance(points[next], points[index]);
      if (cost < costs[index] && clear(points[next], points[index])) {
        costs[index] = cost;
        previous[index] = next;
      }
    }
  }
}

function pointAlong(start: Point, end: Point, fraction: number): Point {
  return { x: start.x + (end.x - start.x) * fraction, y: start.y + (end.y - start.y) * fraction };
}

function traceLink(
  context: Pick<CanvasRenderingContext2D, "moveTo" | "lineTo" | "quadraticCurveTo">, path: Point[], radius: number,
): void {
  if (path.length === 0) return;
  context.moveTo(path[0].x, path[0].y);
  if (path.length === 4) {
    const [, from, to, end] = path;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const length = Math.hypot(dx, dy);
    const bow = length > 0 ? Math.min(radius, length / 5) / length : 0;
    context.lineTo(from.x, from.y);
    context.quadraticCurveTo((from.x + to.x) / 2 - dy * bow, (from.y + to.y) / 2 + dx * bow, to.x, to.y);
    context.lineTo(end.x, end.y);
    return;
  }

  for (let index = 1; index < path.length - 1; index++) {
    const corner = path[index];
    const incoming = linkDistance(corner, path[index - 1]);
    const outgoing = linkDistance(corner, path[index + 1]);
    const rounding = Math.min(radius, incoming / 2, outgoing / 2);
    if (rounding === 0) continue;
    const start = pointAlong(corner, path[index - 1], rounding / incoming);
    const end = pointAlong(corner, path[index + 1], rounding / outgoing);
    context.lineTo(start.x, start.y);
    context.quadraticCurveTo(corner.x, corner.y, end.x, end.y);
  }
  const end = path[path.length - 1];
  context.lineTo(end.x, end.y);
}

function mapLinkRoutes(
  fixture: MapFixture,
  islands: Map<MapRegion, LinkRect>,
  notes: Map<MapNote, NoteLinkRect>,
  clearance: number,
  limboRadius: number,
): MapLinkRoutes {
  const cards = [...notes.values()];
  const islandRects = [...islands.values()];
  const blockers = (boards: LinkRect[]) => [
    ...boards,
    ...cards.filter(card => !boards.some(board => enclosesRect(board, card))),
  ];
  const limbo = { x: -limboRadius, y: -limboRadius, width: 2 * limboRadius, height: 2 * limboRadius };
  const outsideLimbo = (card: LinkRect) => Math.hypot(card.x + card.width / 2, card.y + card.height / 2) > limboRadius;
  const islandBlockers = [...blockers(islandRects), limbo];
  const routeNote = (from: MapNote, to: MapNote): Point[] => {
    const start = notes.get(from);
    const end = notes.get(to);
    if (!start || !end) return [];
    const unrelated = [...islands.entries()].filter(([island]) => island !== start.region && island !== end.region);
    const obstacles = blockers(unrelated.map(([, rect]) => rect));
    if (outsideLimbo(start) && outsideLimbo(end)) obstacles.push(limbo);
    const path = routeLink(start, end, obstacles, clearance);
    return path.length ? path : routeLink(start, end, obstacles, 5);
  };
  return {
    islands: fixture.islandLinks.map(({ from, to }) => {
      const start = islands.get(from);
      const end = islands.get(to);
      return start && end ? routeLink(start, end, islandBlockers, clearance) : [];
    }),
    notes: fixture.links.map(({ from, to }) => routeNote(from, to)),
    routeNote,
  };
}
