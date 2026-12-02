/** Affine transforms and circle fits for SVG import (user space, then sketch mm). */

export type SvgPt = { readonly x: number; readonly y: number };

export type SvgMat = {
  readonly a: number;
  readonly b: number;
  readonly c: number;
  readonly d: number;
  readonly e: number;
  readonly f: number;
};

export const SVG_IDENTITY: SvgMat = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };

const TRANSFORM_FN = /(translate|scale|rotate|matrix|skewX|skewY)\s*\(([^)]*)\)/g;

/** Multiplies matrices so `p' = left * right * p` (right is applied first). */
export function multiplySvgMat(left: SvgMat, right: SvgMat): SvgMat {
  return {
    a: left.a * right.a + left.c * right.b,
    b: left.b * right.a + left.d * right.b,
    c: left.a * right.c + left.c * right.d,
    d: left.b * right.c + left.d * right.d,
    e: left.a * right.e + left.c * right.f + left.e,
    f: left.b * right.e + left.d * right.f + left.f,
  };
}

export function applySvgMat(matrix: SvgMat, point: SvgPt): SvgPt {
  return {
    x: matrix.a * point.x + matrix.c * point.y + matrix.e,
    y: matrix.b * point.x + matrix.d * point.y + matrix.f,
  };
}

function transformNumbers(source: string): number[] {
  if (source.trim() === '') return [];
  return source
    .trim()
    .split(/[\s,]+/)
    .filter((part) => part !== '')
    .map((part) => Number(part))
    .filter((value) => Number.isFinite(value));
}

function translateMat(tx: number, ty: number): SvgMat {
  return { a: 1, b: 0, c: 0, d: 1, e: tx, f: ty };
}

function rotateMat(degrees: number): SvgMat {
  const rad = (degrees * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return { a: cos, b: sin, c: -sin, d: cos, e: 0, f: 0 };
}

function oneTransform(name: string, args: readonly number[]): SvgMat {
  const n0 = args[0] ?? 0;
  if (name === 'translate') return translateMat(n0, args[1] ?? 0);
  if (name === 'scale') return { a: n0, b: 0, c: 0, d: args[1] ?? n0, e: 0, f: 0 };
  if (name === 'rotate' && args.length >= 3) {
    const cx = args[1] ?? 0;
    const cy = args[2] ?? 0;
    return multiplySvgMat(
      translateMat(cx, cy),
      multiplySvgMat(rotateMat(n0), translateMat(-cx, -cy)),
    );
  }
  if (name === 'rotate') return rotateMat(n0);
  if (name === 'skewX') {
    return { a: 1, b: 0, c: Math.tan((n0 * Math.PI) / 180), d: 1, e: 0, f: 0 };
  }
  if (name === 'skewY') {
    return { a: 1, b: Math.tan((n0 * Math.PI) / 180), c: 0, d: 1, e: 0, f: 0 };
  }
  return {
    a: args[0] ?? 1,
    b: args[1] ?? 0,
    c: args[2] ?? 0,
    d: args[3] ?? 1,
    e: args[4] ?? 0,
    f: args[5] ?? 0,
  };
}

/** Parses an SVG transform list. The leftmost function is applied last. */
export function parseSvgTransform(value: string | null): SvgMat {
  if (!value) return SVG_IDENTITY;
  let matrix = SVG_IDENTITY;
  for (const match of value.matchAll(TRANSFORM_FN)) {
    const name = match[1];
    if (!name) continue;
    matrix = multiplySvgMat(matrix, oneTransform(name, transformNumbers(match[2] ?? '')));
  }
  return matrix;
}

export function svgDistance(a: SvgPt, b: SvgPt): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Circle through three points, or null when they are collinear. */
export function circleThrough(a: SvgPt, b: SvgPt, c: SvgPt): { c: SvgPt; r: number } | null {
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  if (Math.abs(d) <= 1e-9) return null;
  const a2 = a.x * a.x + a.y * a.y;
  const b2 = b.x * b.x + b.y * b.y;
  const c2 = c.x * c.x + c.y * c.y;
  const center = {
    x: (a2 * (b.y - c.y) + b2 * (c.y - a.y) + c2 * (a.y - b.y)) / d,
    y: (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / d,
  };
  return { c: center, r: svgDistance(center, a) };
}

function normAngle(rad: number): number {
  const turn = Math.PI * 2;
  const mod = rad % turn;
  return mod < 0 ? mod + turn : mod;
}

/** Point halfway along the arc from `start` to `end` that passes through `probe`. */
export function arcMidpoint(center: SvgPt, start: SvgPt, probe: SvgPt, end: SvgPt): SvgPt {
  const ang = (p: SvgPt): number => Math.atan2(p.y - center.y, p.x - center.x);
  const startAng = ang(start);
  const probeRel = normAngle(ang(probe) - startAng);
  const endRel = normAngle(ang(end) - startAng);
  const clockwise = probeRel <= endRel + 1e-9;
  const delta = clockwise ? endRel : endRel - Math.PI * 2;
  const mid = startAng + delta / 2;
  const radius = svgDistance(center, start);
  return { x: center.x + radius * Math.cos(mid), y: center.y + radius * Math.sin(mid) };
}
