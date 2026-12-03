type SnapAxis = "x" | "y";
type SnapRange = [start: number, end: number];

type PlacementSnap =
  | { kind: "grid"; position: number }
  | { kind: "alignment"; position: number; edge: number; span: SnapRange }
  | { kind: "spacing"; position: number; across: number; gaps: [SnapRange, SnapRange] };

type PlacementSnaps = Partial<Record<SnapAxis, PlacementSnap>>;

interface ResizeGuide {
  axis: SnapAxis;
  target: LinkRect;
}

interface ResizeSnap extends ResizeGuide {
  scale: number;
}

const snapAxes: readonly SnapAxis[] = ["x", "y"];
const snapGridStep = 32;
const snapSettingKey = "loci-placement-snapping";
const objectSnapEnter = 5;
const objectSnapRelease = 8;

function snapSize(rect: LinkRect, axis: SnapAxis): number {
  return axis === "x" ? rect.width : rect.height;
}

function snapNeighborReach(zoom: number): number {
  return Math.min(160, 120 / zoom);
}

function placementSnaps(
  bounds: LinkRect, targets: LinkRect[], scale: number, previous: PlacementSnaps,
): PlacementSnaps {
  const snaps: PlacementSnaps = {};
  const enter = objectSnapEnter / scale;
  const release = objectSnapRelease / scale;
  for (const axis of snapAxes) {
    const cross = axis === "x" ? "y" : "x";
    const raw = bounds[axis];
    const size = snapSize(bounds, axis);
    const low = bounds[cross];
    const high = low + snapSize(bounds, cross);
    const reach = snapNeighborReach(scale);
    const gridReach = Math.min(3 / scale, snapGridStep / 8);
    const held = previous[axis];
    let retained: PlacementSnap | undefined;
    let nearest: PlacementSnap | undefined;
    function accept(candidate: PlacementSnap, range = enter): void {
      const distance = Math.abs(candidate.position - raw);
      if (candidate.kind === held?.kind && Math.abs(candidate.position - held.position) < 0.000001
        && distance <= (candidate.kind === "grid" ? gridReach : release)) {
        retained = candidate;
      }
      if (distance <= range && (!nearest || distance < Math.abs(nearest.position - raw)
        || (distance === Math.abs(nearest.position - raw) && candidate.kind === "spacing"))) {
        nearest = candidate;
      }
    }

    const row: LinkRect[] = [];
    for (const target of targets) {
      const start = target[cross];
      const end = start + snapSize(target, cross);
      const gap = Math.max(low - end, start - high, 0);
      if (gap <= reach) {
        const span: SnapRange = end <= low ? [end, low] : high <= start ? [high, start]
          : [Math.max(low, start), Math.min(high, end)];
        for (const fraction of [0, 0.5, 1]) {
          const edge = target[axis] + snapSize(target, axis) * fraction;
          accept({ kind: "alignment", position: edge - size * fraction, edge, span });
        }
      }
      if (gap <= enter) row.push(target);
    }
    row.sort((a, b) => a[axis] - b[axis]);
    let previousEnd = -Infinity;
    let left: LinkRect | undefined;
    for (const [index, right] of row.entries()) {
      const rightEnd = right[axis] + snapSize(right, axis);
      if (left) {
        const edge = left[axis] + snapSize(left, axis);
        const gap = right[axis] - edge;
        const top = Math.max(left[cross], right[cross], low);
        const bottom = Math.min(left[cross] + snapSize(left, cross), right[cross] + snapSize(right, cross), high);
        if (gap > 0 && gap <= 160 && top - bottom <= enter) {
          const across = (top + bottom) / 2;
          const sourceGap: SnapRange = [edge, right[axis]];
          const before = left[axis] - gap - size;
          const after = rightEnd + gap;
          if (before >= previousEnd) {
            accept({ kind: "spacing", position: before, across, gaps: [[before + size, left[axis]], sourceGap] });
          }
          if (after + size <= (row[index + 1]?.[axis] ?? Infinity)) {
            accept({ kind: "spacing", position: after, across, gaps: [sourceGap, [rightEnd, after]] });
          }
          if (gap > size) {
            const middle = edge + (gap - size) / 2;
            accept({ kind: "spacing", position: middle, across, gaps: [[edge, middle], [middle + size, right[axis]]] });
          }
        }
        if (rightEnd <= edge) continue;
        previousEnd = edge;
      }
      left = right;
    }

    // Nearby object relationships take precedence over the grid.
    if (!nearest && !retained) {
      accept({ kind: "grid", position: Math.round(raw / snapGridStep) * snapGridStep }, gridReach);
    }
    snaps[axis] = retained ?? nearest;
  }
  return snaps;
}

function matchResize(
  origin: Point, size: NoteImageSize, rawScale: number, targets: LinkRect[], zoom: number, held?: ResizeGuide,
): ResizeSnap | undefined {
  const boundedScale = clampMapNoteScale(rawScale);
  const right = origin.x + size.width * boundedScale;
  const bottom = origin.y + size.height * boundedScale;
  const reach = snapNeighborReach(zoom);
  const diagonal = Math.hypot(size.width, size.height) * zoom;
  let best: ResizeSnap | undefined;
  let bestTravel = Infinity;
  let bestGap = Infinity;
  for (const target of targets) {
    const gap = Math.hypot(Math.max(origin.x - target.x - target.width, target.x - right, 0),
      Math.max(origin.y - target.y - target.height, target.y - bottom, 0));
    if (gap > reach) continue;
    for (const axis of snapAxes) {
      const base = axis === "x" ? size.width : size.height;
      const scale = snapSize(target, axis) / base;
      if (scale < minMapNoteScale || scale > maxMapNoteScale) continue;
      const travel = Math.abs(scale - rawScale) * diagonal;
      if (held?.target === target && held.axis === axis && travel <= objectSnapRelease) return { axis, scale, target };
      if (travel <= objectSnapEnter && (travel < bestTravel || (travel === bestTravel && gap < bestGap))) {
        best = { axis, scale, target };
        bestTravel = travel;
        bestGap = gap;
      }
    }
  }
  return best;
}

function matchResizeWidth(
  bounds: LinkRect, rawWidth: number, targets: LinkRect[], zoom: number, [min, max]: SnapRange, held?: LinkRect,
): LinkRect | undefined {
  const width = Math.min(max, Math.max(min, rawWidth));
  const reach = snapNeighborReach(zoom);
  let best: LinkRect | undefined;
  let bestTravel = Infinity;
  for (const target of targets) {
    if (target.width < min || target.width > max) continue;
    const gap = Math.hypot(Math.max(bounds.x - target.x - target.width, target.x - bounds.x - width, 0),
      Math.max(bounds.y - target.y - target.height, target.y - bounds.y - bounds.height, 0));
    if (gap > reach) continue;
    const travel = Math.abs(target.width - rawWidth) * zoom;
    if (target === held && travel <= objectSnapRelease) return target;
    if (travel <= objectSnapEnter && travel < bestTravel) {
      best = target;
      bestTravel = travel;
    }
  }
  return best;
}

function traceSnapLine(
  context: CanvasRenderingContext2D, axis: SnapAxis, from: number, across: number, to: number, other: number,
): void {
  context.moveTo(...(axis === "x" ? [from, across] as const : [across, from] as const));
  context.lineTo(...(axis === "x" ? [to, other] as const : [other, to] as const));
}

function traceSnapMeasure(
  context: CanvasRenderingContext2D, axis: SnapAxis, [from, to]: SnapRange, across: number, tick: number,
): void {
  traceSnapLine(context, axis, from, across, to, across);
  traceSnapLine(context, axis, from, across - tick, from, across + tick);
  traceSnapLine(context, axis, to, across - tick, to, across + tick);
}

function tracePlacementGuides(context: CanvasRenderingContext2D, snaps: PlacementSnaps, bounds: LinkRect, scale: number): void {
  const tick = 3 / scale;
  for (const axis of snapAxes) {
    const snap = snaps[axis];
    if (!snap) continue;
    if (snap.kind === "spacing") {
      for (const gap of snap.gaps) traceSnapMeasure(context, axis, gap, snap.across, tick);
    } else if (snap.kind === "alignment") {
      traceSnapLine(context, axis, snap.edge, snap.span[0] - tick, snap.edge, snap.span[1] + tick);
    } else {
      const corner = axis === "x" ? bounds.y : bounds.x;
      traceSnapLine(context, axis, snap.position, corner - tick * 3, snap.position, corner - tick);
    }
  }
}

function traceResizeGuides(context: CanvasRenderingContext2D, { axis, target }: ResizeGuide, bounds: LinkRect, zoom: number): void {
  const cross = axis === "x" ? "y" : "x";
  for (const rect of [bounds, target]) {
    traceSnapMeasure(context, axis, [rect[axis], rect[axis] + snapSize(rect, axis)], rect[cross] - 6 / zoom, 3 / zoom);
  }
}
