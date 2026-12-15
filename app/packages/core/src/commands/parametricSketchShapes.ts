import type { NodeId } from '../document/ids';
import type { SketchEntity } from '../document/types';

export type ParametricCircleBuildSpec = {
  /** Centre in sketch coordinates (mm). */
  readonly x: number;
  readonly y: number;
  readonly d: number;
};

export type ParametricPolygonBuildSpec = {
  /** Centre in sketch coordinates (mm); first vertex sits on the sketch +u axis. */
  readonly x: number;
  readonly y: number;
  /** Circumradius (vertices on the circle). */
  readonly r: number;
  readonly sides: number;
};

export type ParametricRoundedRectBuildSpec = {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  /** Corner radius (clamped to half the shorter side). */
  readonly r: number;
};

export type ParametricChamferedRectBuildSpec = {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  /** Corner chamfer size along X and Y (clamped to half the shorter side). */
  readonly c: number;
};

export type ParametricContourPoint = {
  readonly x: number;
  readonly y: number;
  readonly z?: number | undefined;
};

export type ParametricContourSegment =
  | { readonly kind: 'line'; readonly to: ParametricContourPoint }
  | {
      readonly kind: 'arc';
      readonly to: ParametricContourPoint;
      readonly mid: ParametricContourPoint;
    };

export type ParametricContourBuildSpec = {
  readonly start: ParametricContourPoint;
  readonly segments: readonly ParametricContourSegment[];
  readonly open?: boolean | undefined;
};

type Entities = Record<NodeId, SketchEntity>;

function addPoint(
  entities: Entities,
  id: string,
  xMm: number,
  yMm: number,
  layerId: NodeId,
  zMm?: number,
): void {
  entities[id] = {
    id,
    kind: 'point',
    xMm,
    yMm,
    ...(zMm !== undefined ? { zMm } : {}),
    construction: false,
    layerId,
  };
}

function addLine(entities: Entities, id: string, a: string, b: string, layerId: NodeId): void {
  entities[id] = {
    id,
    kind: 'line',
    startPointId: a,
    endPointId: b,
    construction: false,
    layerId,
  };
}

/** A full circle: centre point plus a diameter-driven circle entity. */
export function addCircleToSketch(
  entities: Entities,
  seed: string,
  circle: ParametricCircleBuildSpec,
  layerId: NodeId,
): void {
  const cid = `${seed}-c`;
  addPoint(entities, cid, circle.x, circle.y, layerId);
  entities[`${seed}-circle`] = {
    id: `${seed}-circle`,
    kind: 'circle',
    centerPointId: cid,
    diameterMm: circle.d,
    construction: false,
    layerId,
  };
}

/** A closed regular polygon from straight lines (a hex socket uses sides = 6). */
export function addPolygonToSketch(
  entities: Entities,
  seed: string,
  poly: ParametricPolygonBuildSpec,
  layerId: NodeId,
): void {
  const n = Math.max(3, Math.round(poly.sides));
  const pIds: string[] = [];
  for (let i = 0; i < n; i += 1) {
    const a = (2 * Math.PI * i) / n;
    const pid = `${seed}-p${String(i)}`;
    pIds.push(pid);
    addPoint(
      entities,
      pid,
      Math.round((poly.x + poly.r * Math.cos(a)) * 1e4) / 1e4,
      Math.round((poly.y + poly.r * Math.sin(a)) * 1e4) / 1e4,
      layerId,
    );
  }
  for (let i = 0; i < n; i += 1) {
    const a = pIds[i];
    const b = pIds[(i + 1) % n];
    if (a && b) addLine(entities, `${seed}-l${String(i)}`, a, b, layerId);
  }
}

/** A rectangle with filleted corners: four lines and four three-point arcs. */
export function addRoundedRectToSketch(
  entities: Entities,
  seed: string,
  rect: ParametricRoundedRectBuildSpec,
  layerId: NodeId,
): void {
  const r = Math.max(0, Math.min(rect.r, rect.w / 2 - 0.01, rect.h / 2 - 0.01));
  const { x, y, w, h } = rect;
  const k = r * (1 - Math.SQRT1_2);
  // Tangent points, counter-clockwise from the bottom edge start.
  const pts: readonly [string, number, number][] = [
    ['t0', x + r, y],
    ['t1', x + w - r, y],
    ['t2', x + w, y + r],
    ['t3', x + w, y + h - r],
    ['t4', x + w - r, y + h],
    ['t5', x + r, y + h],
    ['t6', x, y + h - r],
    ['t7', x, y + r],
  ];
  for (const [name, px, py] of pts) addPoint(entities, `${seed}-${name}`, px, py, layerId);
  // Arc mid points sit on the corner arcs (bottom-right, top-right, top-left, bottom-left).
  const mids: readonly [string, number, number][] = [
    ['m0', x + w - k, y + k],
    ['m1', x + w - k, y + h - k],
    ['m2', x + k, y + h - k],
    ['m3', x + k, y + k],
  ];
  for (const [name, px, py] of mids) addPoint(entities, `${seed}-${name}`, px, py, layerId);
  addLine(entities, `${seed}-lb`, `${seed}-t0`, `${seed}-t1`, layerId);
  addLine(entities, `${seed}-lr`, `${seed}-t2`, `${seed}-t3`, layerId);
  addLine(entities, `${seed}-lt`, `${seed}-t4`, `${seed}-t5`, layerId);
  addLine(entities, `${seed}-ll`, `${seed}-t6`, `${seed}-t7`, layerId);
  const arcs: readonly [string, string, string, string][] = [
    ['a0', 't1', 't2', 'm0'],
    ['a1', 't3', 't4', 'm1'],
    ['a2', 't5', 't6', 'm2'],
    ['a3', 't7', 't0', 'm3'],
  ];
  for (const [aid, s, e, m] of arcs) {
    entities[`${seed}-${aid}`] = {
      id: `${seed}-${aid}`,
      kind: 'arc',
      startPointId: `${seed}-${s}`,
      endPointId: `${seed}-${e}`,
      midPointId: `${seed}-${m}`,
      construction: false,
      layerId,
    };
  }
}

/** An octagon-like rectangle with four 45-degree chamfered corners. */
export function addChamferedRectToSketch(
  entities: Entities,
  seed: string,
  rect: ParametricChamferedRectBuildSpec,
  layerId: NodeId,
): void {
  const c = Math.max(0, Math.min(rect.c, rect.w / 2 - 0.01, rect.h / 2 - 0.01));
  const { x, y, w, h } = rect;
  const pts: readonly [number, number][] = [
    [x + c, y],
    [x + w - c, y],
    [x + w, y + c],
    [x + w, y + h - c],
    [x + w - c, y + h],
    [x + c, y + h],
    [x, y + h - c],
    [x, y + c],
  ];
  const pIds = pts.map(([px, py], i) => {
    const pid = `${seed}-p${String(i)}`;
    addPoint(entities, pid, px, py, layerId);
    return pid;
  });
  for (let i = 0; i < pIds.length; i += 1) {
    const a = pIds[i];
    const b = pIds[(i + 1) % pIds.length];
    if (a && b) addLine(entities, `${seed}-l${String(i)}`, a, b, layerId);
  }
}

/** A closed or open loop made of straight lines and three-point arcs. */
export function addContourToSketch(
  entities: Entities,
  seed: string,
  contour: ParametricContourBuildSpec,
  layerId: NodeId,
): void {
  const isOpen = contour.open === true;
  if (contour.segments.length < (isOpen ? 1 : 2)) return;
  const startId = `${seed}-p0`;
  addPoint(entities, startId, contour.start.x, contour.start.y, layerId, contour.start.z);
  let curId = startId;
  contour.segments.forEach((seg, idx) => {
    const isLast = idx === contour.segments.length - 1;
    const closesToStart =
      !isOpen &&
      isLast &&
      Math.hypot(
        seg.to.x - contour.start.x,
        seg.to.y - contour.start.y,
        (seg.to.z ?? 0) - (contour.start.z ?? 0),
      ) < 1e-4;
    const endId = closesToStart ? startId : `${seed}-p${String(idx + 1)}`;
    if (!closesToStart) addPoint(entities, endId, seg.to.x, seg.to.y, layerId, seg.to.z);
    if (seg.kind === 'arc') {
      const midId = `${seed}-m${String(idx)}`;
      addPoint(entities, midId, seg.mid.x, seg.mid.y, layerId, seg.mid.z);
      entities[`${seed}-s${String(idx)}`] = {
        id: `${seed}-s${String(idx)}`,
        kind: 'arc',
        startPointId: curId,
        endPointId: endId,
        midPointId: midId,
        construction: false,
        layerId,
      };
    } else {
      addLine(entities, `${seed}-s${String(idx)}`, curId, endId, layerId);
    }
    curId = endId;
  });
  if (!isOpen && curId !== startId) {
    addLine(entities, `${seed}-sclose`, curId, startId, layerId);
  }
}
