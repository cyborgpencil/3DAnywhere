export type SelectBoxPx = {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
};

export type ScreenSample = {
  readonly id: string;
  readonly points: readonly { readonly x: number; readonly y: number }[];
  readonly closed?: boolean | undefined;
};

type Rect = {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
};

/** Left-to-right is inside; right-to-left is crossing. */
export function isCrossingSelectBox(box: SelectBoxPx): boolean {
  return box.x2 < box.x1;
}

function rectOf(box: SelectBoxPx): Rect {
  return {
    minX: Math.min(box.x1, box.x2),
    maxX: Math.max(box.x1, box.x2),
    minY: Math.min(box.y1, box.y2),
    maxY: Math.max(box.y1, box.y2),
  };
}

function pointIn(p: { readonly x: number; readonly y: number }, r: Rect): boolean {
  return p.x >= r.minX && p.x <= r.maxX && p.y >= r.minY && p.y <= r.maxY;
}

function orient(
  o: { readonly x: number; readonly y: number },
  a: { readonly x: number; readonly y: number },
  b: { readonly x: number; readonly y: number },
): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

function segmentsCross(
  a: { readonly x: number; readonly y: number },
  b: { readonly x: number; readonly y: number },
  c: { readonly x: number; readonly y: number },
  d: { readonly x: number; readonly y: number },
): boolean {
  const d1 = orient(c, d, a);
  const d2 = orient(c, d, b);
  const d3 = orient(a, b, c);
  const d4 = orient(a, b, d);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

function segmentHitsRect(
  a: { readonly x: number; readonly y: number },
  b: { readonly x: number; readonly y: number },
  r: Rect,
): boolean {
  if (pointIn(a, r) || pointIn(b, r)) return true;
  const corners = [
    { x: r.minX, y: r.minY },
    { x: r.maxX, y: r.minY },
    { x: r.maxX, y: r.maxY },
    { x: r.minX, y: r.maxY },
  ];
  return corners.some((corner, index) => {
    const next = corners[(index + 1) % corners.length];
    return next !== undefined && segmentsCross(a, b, corner, next);
  });
}

function chainHits(sample: ScreenSample, r: Rect): boolean {
  for (let i = 1; i < sample.points.length; i += 1) {
    const a = sample.points[i - 1];
    const b = sample.points[i];
    if (a && b && segmentHitsRect(a, b, r)) return true;
  }
  const first = sample.points[0];
  const last = sample.points[sample.points.length - 1];
  return Boolean(sample.closed && first && last && segmentHitsRect(last, first, r));
}

/** Inside requires every sample point. Crossing hits a point or a segment. */
export function sampleHitsBox(sample: ScreenSample, box: SelectBoxPx): boolean {
  if (sample.points.length === 0) return false;
  const rect = rectOf(box);
  if (!isCrossingSelectBox(box)) return sample.points.every((point) => pointIn(point, rect));
  return sample.points.some((point) => pointIn(point, rect)) || chainHits(sample, rect);
}

/** Ids whose screen samples fall inside or cross the drag box. */
export function idsInsideSelectBox(samples: readonly ScreenSample[], box: SelectBoxPx): string[] {
  return samples.filter((sample) => sampleHitsBox(sample, box)).map((sample) => sample.id);
}
