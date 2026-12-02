import type { UserCurve } from './svgPath';
import { parseSvgPath } from './svgPath';
import type { SvgPt } from './svgMath';
import { coordToUser } from './svgUnits';

export type UserShape =
  | { readonly kind: 'curves'; readonly curves: readonly UserCurve[]; readonly closed: boolean }
  | { readonly kind: 'circle'; readonly c: SvgPt; readonly r: number };

function num(el: Element, name: string, fallback: number, mmPerUser: number): number {
  return coordToUser(el.getAttribute(name), fallback, mmPerUser);
}

function line(a: SvgPt, b: SvgPt): UserCurve {
  return { kind: 'line', a, b };
}

function cornerArc(a: SvgPt, rx: number, ry: number, b: SvgPt): UserCurve {
  return { kind: 'earc', a, rx, ry, rotDeg: 0, large: false, sweep: true, b };
}

function rectangle(el: Element, sx: number, sy: number): UserShape | null {
  const x = num(el, 'x', 0, sx);
  const y = num(el, 'y', 0, sy);
  const w = num(el, 'width', 0, sx);
  const h = num(el, 'height', 0, sy);
  if (!(w > 0) || !(h > 0)) return null;
  const rx = Math.min(num(el, 'rx', num(el, 'ry', 0, sy), sx), w / 2);
  const ry = Math.min(num(el, 'ry', num(el, 'rx', 0, sx), sy), h / 2);
  if (rx <= 1e-6 && ry <= 1e-6) {
    const p1 = { x, y };
    const p2 = { x: x + w, y };
    const p3 = { x: x + w, y: y + h };
    const p4 = { x, y: y + h };
    return {
      kind: 'curves',
      curves: [line(p1, p2), line(p2, p3), line(p3, p4), line(p4, p1)],
      closed: true,
    };
  }
  const arcs: UserCurve[] = [
    line({ x: x + rx, y }, { x: x + w - rx, y }),
    cornerArc({ x: x + w - rx, y }, rx, ry, { x: x + w, y: y + ry }),
    line({ x: x + w, y: y + ry }, { x: x + w, y: y + h - ry }),
    cornerArc({ x: x + w, y: y + h - ry }, rx, ry, { x: x + w - rx, y: y + h }),
    line({ x: x + w - rx, y: y + h }, { x: x + rx, y: y + h }),
    cornerArc({ x: x + rx, y: y + h }, rx, ry, { x, y: y + h - ry }),
    line({ x, y: y + h - ry }, { x, y: y + ry }),
    cornerArc({ x, y: y + ry }, rx, ry, { x: x + rx, y }),
  ];
  return { kind: 'curves', curves: arcs, closed: true };
}

function ellipseArcs(cx: number, cy: number, rx: number, ry: number): UserCurve[] {
  const right = { x: cx + rx, y: cy };
  const left = { x: cx - rx, y: cy };
  return [cornerArc(right, rx, ry, left), cornerArc(left, rx, ry, right)];
}

function parsePoints(raw: string | null): SvgPt[] {
  if (!raw) return [];
  const nums = raw
    .trim()
    .split(/[\s,]+/)
    .map((part) => Number(part))
    .filter((value) => Number.isFinite(value));
  const points: SvgPt[] = [];
  for (let i = 0; i + 1 < nums.length; i += 2) {
    points.push({ x: nums[i] ?? 0, y: nums[i + 1] ?? 0 });
  }
  return points;
}

function polyShape(points: readonly SvgPt[], closed: boolean): UserShape | null {
  if (points.length < 2) return null;
  const curves: UserCurve[] = [];
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    if (a && b) curves.push(line(a, b));
  }
  const first = points[0];
  const last = points[points.length - 1];
  if (closed && first && last) curves.push(line(last, first));
  return curves.length > 0 ? { kind: 'curves', curves, closed } : null;
}

/** Converts one geometry element into user-space shapes. `sx`/`sy` are mm per user unit. */
export function elementToShapes(el: Element, sx: number, sy: number): UserShape[] {
  const tag = el.localName;
  if (tag === 'path') {
    return parseSvgPath(el.getAttribute('d') ?? '').map((sub) => ({
      kind: 'curves' as const,
      curves: sub.curves,
      closed: sub.closed,
    }));
  }
  if (tag === 'rect') {
    const shape = rectangle(el, sx, sy);
    return shape ? [shape] : [];
  }
  if (tag === 'circle') {
    const r = num(el, 'r', 0, (sx + sy) / 2);
    if (!(r > 0)) return [];
    return [{ kind: 'circle', c: { x: num(el, 'cx', 0, sx), y: num(el, 'cy', 0, sy) }, r }];
  }
  if (tag === 'ellipse') {
    const rx = num(el, 'rx', 0, sx);
    const ry = num(el, 'ry', 0, sy);
    if (!(rx > 0) || !(ry > 0)) return [];
    const c = { x: num(el, 'cx', 0, sx), y: num(el, 'cy', 0, sy) };
    if (Math.abs(rx - ry) <= 1e-6) return [{ kind: 'circle', c, r: (rx + ry) / 2 }];
    return [{ kind: 'curves', curves: ellipseArcs(c.x, c.y, rx, ry), closed: true }];
  }
  if (tag === 'line') {
    return [
      {
        kind: 'curves',
        curves: [
          line(
            { x: num(el, 'x1', 0, sx), y: num(el, 'y1', 0, sy) },
            { x: num(el, 'x2', 0, sx), y: num(el, 'y2', 0, sy) },
          ),
        ],
        closed: false,
      },
    ];
  }
  if (tag === 'polyline' || tag === 'polygon') {
    const shape = polyShape(parsePoints(el.getAttribute('points')), tag === 'polygon');
    return shape ? [shape] : [];
  }
  return [];
}

const GRAPHIC = new Set(['path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon']);

export function isSvgGraphic(el: Element): boolean {
  return GRAPHIC.has(el.localName);
}

const SKIP_COUNTED = new Set(['text', 'tspan', 'textPath', 'image', 'use', 'foreignObject']);

export function isSkippedGraphic(el: Element): boolean {
  return SKIP_COUNTED.has(el.localName);
}

const SILENT = new Set([
  'defs',
  'symbol',
  'clipPath',
  'mask',
  'pattern',
  'marker',
  'metadata',
  'style',
  'script',
  'title',
  'desc',
  'linearGradient',
  'radialGradient',
  'filter',
]);

export function isSilentContainer(el: Element): boolean {
  return SILENT.has(el.localName);
}
