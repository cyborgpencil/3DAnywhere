import {
  basicFaceExtrusion,
  cast,
  draw,
  drawSingleCircle,
  getOC,
  Plane,
  Vector,
  type Drawing,
  type DrawingPen,
  type Face,
  type Shape3D,
} from 'replicad';
import type { Vec2Mm, Vec3 } from '@3da/core';
import { KernelError } from '../api/types';
import type {
  ExtrudeRequest,
  KernelProfile2D,
  ProfileContourMm,
  ProfileHoleMm,
  ProfileLoopMm,
  ProfileSegmentMm,
} from '../protocol/types';

function asPoint(v: Vec3): [number, number, number] {
  return [v.x, v.y, v.z];
}

function scaleVec(v: Vec3, s: number): Vec3 {
  return { x: v.x * s, y: v.y * s, z: v.z * s };
}

function normalize(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  if (len < 1e-12) {
    return { x: 0, y: 0, z: 1 };
  }
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

function boundsLoop(profile: KernelProfile2D): ProfileLoopMm {
  return {
    pointsMm: [
      { x: profile.boundsMm.minX, y: profile.boundsMm.minY },
      { x: profile.boundsMm.maxX, y: profile.boundsMm.minY },
      { x: profile.boundsMm.maxX, y: profile.boundsMm.maxY },
      { x: profile.boundsMm.minX, y: profile.boundsMm.maxY },
    ],
  };
}

export function profileLoops(profile: KernelProfile2D): readonly ProfileLoopMm[] {
  if (profile.loopsMm !== undefined && profile.loopsMm.length > 0) {
    return profile.loopsMm;
  }
  return [boundsLoop(profile)];
}

export function resolvePlane(profile: KernelProfile2D, originOverride?: Vec3): Plane {
  const origin = originOverride ?? profile.planeOriginMm ?? { x: 0, y: 0, z: 0 };
  const xAxis = profile.planeXAxis ?? { x: 1, y: 0, z: 0 };
  const normal = profile.planeNormal ?? { x: 0, y: 0, z: 1 };
  return new Plane(asPoint(origin), asPoint(xAxis), asPoint(normal));
}

export function extrusionDirection(
  profile: KernelProfile2D,
  direction: ExtrudeRequest['direction'],
): Vec3 {
  const normal = normalize(profile.planeNormal ?? { x: 0, y: 0, z: 1 });
  if (direction === 'negative') {
    return scaleVec(normal, -1);
  }
  return normal;
}

function uniqueLoopPoints(points: readonly Vec2Mm[]): readonly Vec2Mm[] {
  if (points.length < 2) {
    return points;
  }
  const first = points[0];
  const last = points[points.length - 1];
  if (first === undefined || last === undefined) {
    return points;
  }
  if (Math.hypot(first.x - last.x, first.y - last.y) < 1e-9) {
    return points.slice(0, -1);
  }
  return points;
}

type SketchWithFaceAndDelete = {
  readonly face: () => Face;
  readonly delete: () => void;
};

function isSketchWithFaceAndDelete(value: unknown): value is SketchWithFaceAndDelete {
  return (
    value !== null &&
    typeof value === 'object' &&
    'face' in value &&
    typeof (value as SketchWithFaceAndDelete).face === 'function' &&
    'delete' in value &&
    typeof (value as SketchWithFaceAndDelete).delete === 'function'
  );
}

export function extractSketches(value: unknown): SketchWithFaceAndDelete[] {
  if (isSketchWithFaceAndDelete(value)) {
    return [value];
  }
  if (
    value !== null &&
    typeof value === 'object' &&
    'sketches' in value &&
    Array.isArray(value.sketches)
  ) {
    const items = value.sketches.filter(isSketchWithFaceAndDelete);
    if (items.length > 0) {
      return items;
    }
  }
  throw new KernelError('kernel-error', 'Failed to sketch the profile on its plane.');
}

function asShape3D(shape: unknown): Shape3D {
  if (
    shape === null ||
    typeof shape !== 'object' ||
    !('fuse' in shape) ||
    typeof shape.fuse !== 'function'
  ) {
    throw new KernelError('kernel-error', 'Extrude did not produce a solid.');
  }
  return shape as Shape3D;
}

function isPointList(hole: ProfileHoleMm): hole is readonly Vec2Mm[] {
  return Array.isArray(hole);
}

export function normalizeHole(hole: ProfileHoleMm): ProfileContourMm {
  return isPointList(hole) ? { pointsMm: hole } : hole;
}

function appendSegment(
  pen: DrawingPen,
  cur: Vec2Mm,
  seg: ProfileSegmentMm,
): { pen: DrawingPen; cur: Vec2Mm } {
  if (seg.kind === 'circle') {
    throw new KernelError(
      'invalid-input',
      'A full circle cannot be combined with other segments in one loop.',
    );
  }
  if (seg.kind === 'arc') {
    const area2 = Math.abs(
      (seg.endMm.x - cur.x) * (seg.midMm.y - cur.y) - (seg.endMm.y - cur.y) * (seg.midMm.x - cur.x),
    );
    if (area2 > 1e-9) {
      return {
        pen: pen.threePointsArcTo([seg.endMm.x, seg.endMm.y], [seg.midMm.x, seg.midMm.y]),
        cur: seg.endMm,
      };
    }
  }
  if (Math.hypot(seg.endMm.x - cur.x, seg.endMm.y - cur.y) > 1e-9) {
    return { pen: pen.lineTo([seg.endMm.x, seg.endMm.y]), cur: seg.endMm };
  }
  return { pen, cur };
}

export function drawingFromClosedContour(contour: ProfileContourMm): Drawing {
  const segs = contour.segmentsMm;
  if (segs && segs.length > 0) {
    const firstSeg = segs[0];
    if (segs.length === 1 && firstSeg?.kind === 'circle') {
      if (!Number.isFinite(firstSeg.radiusMm) || firstSeg.radiusMm <= 1e-9) {
        throw new KernelError('invalid-input', 'Circle radius must be positive.');
      }
      const base = drawSingleCircle(firstSeg.radiusMm);
      return Math.hypot(firstSeg.centerMm.x, firstSeg.centerMm.y) > 1e-9
        ? base.translate([firstSeg.centerMm.x, firstSeg.centerMm.y])
        : base;
    }
    const start = contour.startMm ?? contour.pointsMm[0];
    if (start === undefined) {
      throw new KernelError('invalid-input', 'A segmented loop needs a start point.');
    }
    let pen = draw([start.x, start.y]);
    let cur = start;
    for (const seg of segs) {
      const next = appendSegment(pen, cur, seg);
      pen = next.pen;
      cur = next.cur;
    }
    return pen.close();
  }
  const unique = uniqueLoopPoints(contour.pointsMm);
  const first = unique[0];
  if (first === undefined || unique.length < 3) {
    throw new KernelError('invalid-input', 'A profile loop needs at least three points.');
  }
  let pen = draw([first.x, first.y]);
  for (let i = 1; i < unique.length; i += 1) {
    const pt = unique[i];
    if (pt !== undefined) {
      pen = pen.lineTo([pt.x, pt.y]);
    }
  }
  return pen.close();
}

export function drawingFromOpenContour(contour: ProfileContourMm): Drawing {
  const segs = contour.segmentsMm;
  if (segs && segs.length > 0) {
    const start = contour.startMm ?? contour.pointsMm[0];
    if (start === undefined) {
      throw new KernelError('invalid-input', 'An open segmented path needs a start point.');
    }
    let pen = draw([start.x, start.y]);
    let cur = start;
    for (const seg of segs) {
      const next = appendSegment(pen, cur, seg);
      pen = next.pen;
      cur = next.cur;
    }
    return pen.done();
  }
  const pts = contour.pointsMm;
  const first = pts[0];
  if (first === undefined || pts.length < 2) {
    throw new KernelError('invalid-input', 'An open path needs at least two points.');
  }
  let pen = draw([first.x, first.y]);
  for (let i = 1; i < pts.length; i += 1) {
    const pt = pts[i];
    if (pt !== undefined) {
      pen = pen.lineTo([pt.x, pt.y]);
    }
  }
  return pen.done();
}

/** Draws a closed outer loop (with optional hole loops via Drawing.cut) and extrudes the face. */
export function extrudeLoopSolid(
  loop: ProfileLoopMm,
  profile: KernelProfile2D,
  distanceMm: number,
  direction: Vec3,
  originOverride?: Vec3,
): Shape3D {
  const plane = resolvePlane(profile, originOverride);
  let sketchedItems: SketchWithFaceAndDelete[] = [];
  let extrusionVec: Vector | null = null;
  try {
    let drawing = drawingFromClosedContour(loop);
    for (const rawHole of loop.holesMm ?? []) {
      drawing = drawing.cut(drawingFromClosedContour(normalizeHole(rawHole)));
    }
    sketchedItems = extractSketches(drawing.sketchOnPlane(plane));
    extrusionVec = new Vector(asPoint(scaleVec(direction, distanceMm)));
    const solids: Shape3D[] = [];
    for (const item of sketchedItems) {
      const face = item.face();
      try {
        solids.push(asShape3D(basicFaceExtrusion(face, extrusionVec)));
      } finally {
        face.delete();
      }
    }
    return fuseAll(solids);
  } finally {
    extrusionVec?.delete();
    for (const item of sketchedItems) {
      item.delete();
    }
    plane.delete();
  }
}

export function fuseAll(solids: Shape3D[]): Shape3D {
  const first = solids[0];
  if (first === undefined) {
    throw new KernelError('invalid-input', 'No solid was produced from the profile.');
  }
  let acc = first;
  for (let i = 1; i < solids.length; i += 1) {
    const next = solids[i];
    if (next === undefined) {
      continue;
    }
    const fused = acc.fuse(next);
    if (acc !== fused) {
      acc.delete();
    }
    if (next !== fused) {
      next.delete();
    }
    acc = fused;
  }
  return acc;
}

type WireSketch = {
  readonly wire: { readonly wrapped: unknown };
  readonly delete?: () => void;
};

function hasWire(value: unknown): value is WireSketch {
  return value !== null && typeof value === 'object' && 'wire' in value;
}

/** Extrudes one open path (lines and true 3-point arcs) into a surface on the profile plane. */
function extrudeOpenPolylineSurface(
  line: ProfileLoopMm,
  profile: KernelProfile2D,
  distanceMm: number,
  direction: Vec3,
  originOverride?: Vec3,
): Shape3D {
  const plane = resolvePlane(profile, originOverride);
  let sketched: unknown = null;
  try {
    sketched = drawingFromOpenContour(line).sketchOnPlane(plane);
    if (!hasWire(sketched)) {
      throw new KernelError('kernel-error', 'Failed to place the open path on its plane.');
    }
    const oc = getOC() as unknown as {
      gp_Vec: new (x: number, y: number, z: number) => { delete: () => void };
      BRepPrimAPI_MakePrism: new (
        shape: unknown,
        vec: unknown,
        copy: boolean,
        canonize: boolean,
      ) => { Shape: () => unknown; delete: () => void };
    };
    // This OCCT build exposes overloads without the _N suffix (as replicad itself uses).
    const vec = new oc.gp_Vec(
      direction.x * distanceMm,
      direction.y * distanceMm,
      direction.z * distanceMm,
    );
    try {
      const prism = new oc.BRepPrimAPI_MakePrism(sketched.wire.wrapped, vec, false, true);
      try {
        return asShape3D(cast(prism.Shape() as Parameters<typeof cast>[0]));
      } finally {
        prism.delete();
      }
    } finally {
      vec.delete();
    }
  } finally {
    if (hasWire(sketched)) {
      sketched.delete?.();
    }
    plane.delete();
  }
}

/** Open sketch at 0 mm thickness: extrudes each open path into a surface (DESIGN.md §8). */
function createExtrudedSurface(request: ExtrudeRequest): Shape3D {
  const direction = extrusionDirection(request.profile, request.direction);
  const origin = request.planeOriginMm ?? request.profile.planeOriginMm;
  const symmetric = request.direction === 'symmetric';
  const distance = request.distanceMm;
  const lines = request.profile.openPolylinesMm ?? [];
  if (lines.length === 0) {
    throw new KernelError('invalid-input', 'The open sketch has no path to extrude.');
  }
  const shells: Shape3D[] = [];
  for (const line of lines) {
    if (symmetric) {
      // Shift the start back half the distance by extruding from the far side.
      const back = scaleVec(direction, -request.distanceMm / 2);
      const base = origin ?? { x: 0, y: 0, z: 0 };
      shells.push(
        extrudeOpenPolylineSurface(line, request.profile, distance, direction, {
          x: base.x + back.x,
          y: base.y + back.y,
          z: base.z + back.z,
        }),
      );
    } else {
      shells.push(extrudeOpenPolylineSurface(line, request.profile, distance, direction, origin));
    }
  }
  return fuseAll(shells);
}

/** True for a surface profile (open sketch, 0 mm thickness). */
export function isSurfaceProfile(profile: KernelProfile2D): boolean {
  return profile.surface === true;
}

/** Extrudes every profile region (outer + holes) and fuses the resulting solids. */
export function createExtrudedSolid(request: ExtrudeRequest): Shape3D {
  if (isSurfaceProfile(request.profile)) {
    return createExtrudedSurface(request);
  }
  const direction = extrusionDirection(request.profile, request.direction);
  const baseOrigin = request.planeOriginMm ?? request.profile.planeOriginMm ?? { x: 0, y: 0, z: 0 };
  const origin =
    request.direction === 'symmetric'
      ? {
          x: baseOrigin.x - direction.x * (request.distanceMm / 2),
          y: baseOrigin.y - direction.y * (request.distanceMm / 2),
          z: baseOrigin.z - direction.z * (request.distanceMm / 2),
        }
      : baseOrigin;
  const solids: Shape3D[] = [];
  for (const loop of profileLoops(request.profile)) {
    solids.push(extrudeLoopSolid(loop, request.profile, request.distanceMm, direction, origin));
  }
  return fuseAll(solids);
}
