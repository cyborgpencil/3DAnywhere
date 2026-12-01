import {
  addHolesInFace,
  basicFaceExtrusion,
  cast,
  draw,
  getOC,
  makeFace,
  Plane,
  Vector,
  type Face,
  type Shape3D,
  type Wire,
} from 'replicad';
import type { Vec2Mm, Vec3 } from '@3da/core';
import { KernelError } from '../api/types';
import type { ExtrudeRequest, KernelProfile2D, ProfileLoopMm } from '../protocol/types';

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

function profileLoops(profile: KernelProfile2D): readonly ProfileLoopMm[] {
  if (profile.loopsMm !== undefined && profile.loopsMm.length > 0) {
    return profile.loopsMm;
  }
  return [boundsLoop(profile)];
}

function resolvePlane(profile: KernelProfile2D, originOverride?: Vec3): Plane {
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

type WireSketchWithDelete = {
  readonly wire: Wire;
  readonly delete: () => void;
};

function isWireSketchWithDelete(value: unknown): value is WireSketchWithDelete {
  return (
    value !== null &&
    typeof value === 'object' &&
    'wire' in value &&
    'delete' in value &&
    typeof (value as WireSketchWithDelete).delete === 'function'
  );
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

function sketchClosedPoints(points: readonly Vec2Mm[], plane: Plane): WireSketchWithDelete {
  const unique = uniqueLoopPoints(points);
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
  const sketched: unknown = pen.close().sketchOnPlane(plane);
  if (!isWireSketchWithDelete(sketched)) {
    throw new KernelError('kernel-error', 'Failed to sketch the profile on its plane.');
  }
  return sketched;
}

/** Draws a closed outer loop (with optional hole loops) and extrudes the resulting face. */
export function extrudeLoopSolid(
  loop: ProfileLoopMm,
  profile: KernelProfile2D,
  distanceMm: number,
  direction: Vec3,
  originOverride?: Vec3,
): Shape3D {
  const plane = resolvePlane(profile, originOverride);
  let outerSketch: WireSketchWithDelete | null = null;
  const holeSketches: WireSketchWithDelete[] = [];
  let outerFace: Face | null = null;
  let finalFace: Face | null = null;
  let extrusionVec: Vector | null = null;
  try {
    outerSketch = sketchClosedPoints(loop.pointsMm, plane);
    outerFace = makeFace(outerSketch.wire);
    if (loop.holesMm && loop.holesMm.length > 0) {
      for (const holePoints of loop.holesMm) {
        holeSketches.push(sketchClosedPoints(holePoints, plane));
      }
      finalFace = addHolesInFace(
        outerFace,
        holeSketches.map((sketch) => sketch.wire),
      );
    } else {
      finalFace = outerFace;
    }
    extrusionVec = new Vector(asPoint(scaleVec(direction, distanceMm)));
    return asShape3D(basicFaceExtrusion(finalFace, extrusionVec));
  } finally {
    extrusionVec?.delete();
    if (finalFace && finalFace !== outerFace) {
      finalFace.delete();
    }
    outerFace?.delete();
    for (const hole of holeSketches) {
      hole.delete();
    }
    outerSketch?.delete();
    plane.delete();
  }
}

function fuseAll(solids: Shape3D[]): Shape3D {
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

/** Extrudes one open polyline into a surface (a shell) on the profile plane. */
function extrudeOpenPolylineSurface(
  line: ProfileLoopMm,
  profile: KernelProfile2D,
  distanceMm: number,
  direction: Vec3,
  originOverride?: Vec3,
): Shape3D {
  const pts = line.pointsMm;
  const first = pts[0];
  if (first === undefined || pts.length < 2) {
    throw new KernelError('invalid-input', 'An open path needs at least two points.');
  }
  let pen = draw([first.x, first.y]);
  for (let i = 1; i < pts.length; i += 1) {
    const pt = pts[i];
    if (pt !== undefined) pen = pen.lineTo([pt.x, pt.y]);
  }
  const plane = resolvePlane(profile, originOverride);
  const sketched: unknown = pen.done().sketchOnPlane(plane);
  if (!hasWire(sketched)) {
    plane.delete();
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
  const prism = new oc.BRepPrimAPI_MakePrism(sketched.wire.wrapped, vec, false, true);
  const shape = cast(prism.Shape() as Parameters<typeof cast>[0]);
  prism.delete();
  vec.delete();
  sketched.delete?.();
  plane.delete();
  return asShape3D(shape);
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
