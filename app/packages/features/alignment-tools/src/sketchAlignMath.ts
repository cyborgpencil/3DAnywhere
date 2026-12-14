/** Sketch-plane align math: circle quadrants, edge gaps, and one-time moves. */

export type SketchAlignAnchor = 'bottom' | 'top' | 'left' | 'right' | 'center';

export type AlignVec2 = { readonly x: number; readonly y: number };

const QUAD: Readonly<Record<Exclude<SketchAlignAnchor, 'center'>, AlignVec2>> = {
  right: { x: 1, y: 0 },
  left: { x: -1, y: 0 },
  top: { x: 0, y: 1 },
  bottom: { x: 0, y: -1 },
};

const PARALLEL_SIN = Math.sin((1 * Math.PI) / 180);

export function subtract(a: AlignVec2, b: AlignVec2): AlignVec2 {
  return { x: a.x - b.x, y: a.y - b.y };
}

export function add(a: AlignVec2, b: AlignVec2): AlignVec2 {
  return { x: a.x + b.x, y: a.y + b.y };
}

export function midpoint(a: AlignVec2, b: AlignVec2): AlignVec2 {
  return { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 };
}

export function lineFrame(
  a: AlignVec2,
  b: AlignVec2,
): { dir: AlignVec2; normal: AlignVec2 } | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-9) return null;
  return { dir: { x: dx / len, y: dy / len }, normal: { x: -dy / len, y: dx / len } };
}

function signedDistance(point: AlignVec2, origin: AlignVec2, normal: AlignVec2): number {
  return (point.x - origin.x) * normal.x + (point.y - origin.y) * normal.y;
}

/** Unit normal pointing from the line toward `point`, plus that point's distance. */
export function orientNormalToward(
  point: AlignVec2,
  a: AlignVec2,
  b: AlignVec2,
): { readonly normal: AlignVec2; readonly distance: number } | null {
  const frame = lineFrame(a, b);
  if (!frame) return null;
  const signed = signedDistance(point, a, frame.normal);
  if (signed >= 0) return { normal: frame.normal, distance: signed };
  return {
    normal: { x: -frame.normal.x, y: -frame.normal.y },
    distance: -signed,
  };
}

/** Quadrant whose offset points most toward the edge. Ties keep Bottom, then Top, Left, Right. */
export function nearestQuadrantTowardEdge(
  center: AlignVec2,
  a: AlignVec2,
  b: AlignVec2,
): Exclude<SketchAlignAnchor, 'center'> | null {
  const frame = lineFrame(a, b);
  if (!frame) return null;
  const signed = signedDistance(center, a, frame.normal);
  if (Math.abs(signed) < 1e-6) return 'bottom';
  const toward = signed >= 0 ? { x: -frame.normal.x, y: -frame.normal.y } : frame.normal;
  const order = ['bottom', 'top', 'left', 'right'] as const;
  let best: Exclude<SketchAlignAnchor, 'center'> = 'bottom';
  let bestDot = -Infinity;
  for (const name of order) {
    const q = QUAD[name];
    const dot = q.x * toward.x + q.y * toward.y;
    if (dot > bestDot + 1e-9) {
      bestDot = dot;
      best = name;
    }
  }
  return best;
}

function projectOntoLine(point: AlignVec2, a: AlignVec2, b: AlignVec2): AlignVec2 {
  const frame = lineFrame(a, b);
  if (!frame) return a;
  const t = (point.x - a.x) * frame.dir.x + (point.y - a.y) * frame.dir.y;
  return { x: a.x + t * frame.dir.x, y: a.y + t * frame.dir.y };
}

export type CirclePlacement = {
  readonly delta: AlignVec2;
  readonly newCenter: AlignVec2;
  readonly touch: AlignVec2;
  readonly foot: AlignVec2;
};

/** Moves a circle so `anchor` sits `offsetMm` off the line, on the center's current side. */
export function placeCircleOnEdge(input: {
  readonly center: AlignVec2;
  readonly radius: number;
  readonly anchor: SketchAlignAnchor;
  readonly a: AlignVec2;
  readonly b: AlignVec2;
  readonly offsetMm: number;
}): CirclePlacement | null {
  const oriented = orientNormalToward(input.center, input.a, input.b);
  if (!oriented || input.radius < 0) return null;
  const q = input.anchor === 'center' ? { x: 0, y: 0 } : QUAD[input.anchor];
  const qOff = { x: q.x * input.radius, y: q.y * input.radius };
  const current = oriented.distance + qOff.x * oriented.normal.x + qOff.y * oriented.normal.y;
  const t = input.offsetMm - current;
  const delta = { x: t * oriented.normal.x, y: t * oriented.normal.y };
  const newCenter = add(input.center, delta);
  const touch = add(newCenter, qOff);
  return { delta, newCenter, touch, foot: projectOntoLine(touch, input.a, input.b) };
}

export function linesParallel(a1: AlignVec2, b1: AlignVec2, a2: AlignVec2, b2: AlignVec2): boolean {
  const d1 = lineFrame(a1, b1);
  const d2 = lineFrame(a2, b2);
  if (!d1 || !d2) return false;
  const cross = d1.dir.x * d2.dir.y - d1.dir.y * d2.dir.x;
  return Math.abs(cross) <= PARALLEL_SIN;
}

export function arcCenterFromThree(
  start: AlignVec2,
  end: AlignVec2,
  mid: AlignVec2,
): { readonly center: AlignVec2; readonly radius: number } | null {
  const d = 2 * (start.x * (end.y - mid.y) + end.x * (mid.y - start.y) + mid.x * (start.y - end.y));
  if (Math.abs(d) < 1e-9) return null;
  const s2 = start.x * start.x + start.y * start.y;
  const e2 = end.x * end.x + end.y * end.y;
  const m2 = mid.x * mid.x + mid.y * mid.y;
  const x = (s2 * (end.y - mid.y) + e2 * (mid.y - start.y) + m2 * (start.y - end.y)) / d;
  const y = (s2 * (mid.x - end.x) + e2 * (start.x - mid.x) + m2 * (end.x - start.x)) / d;
  return { center: { x, y }, radius: Math.hypot(start.x - x, start.y - y) };
}
