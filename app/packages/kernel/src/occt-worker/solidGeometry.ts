import { draw, Plane, type Shape3D } from 'replicad';
import type { Vec3 } from '@3da/core';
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

function uniqueLoopPoints(loop: ProfileLoopMm): readonly { x: number; y: number }[] {
  const points = loop.pointsMm;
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

type ExtrudeSketch = {
  extrude: (distance: number, opts: { extrusionDirection: [number, number, number] }) => Shape3D;
};

function isExtrudeSketch(value: unknown): value is ExtrudeSketch {
  return (
    value !== null &&
    typeof value === 'object' &&
    typeof (value as ExtrudeSketch).extrude === 'function'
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

/** Draws a closed 2D loop and extrudes it on the profile plane. */
export function extrudeLoopSolid(
  loop: ProfileLoopMm,
  profile: KernelProfile2D,
  distanceMm: number,
  direction: Vec3,
  originOverride?: Vec3,
): Shape3D {
  const points = uniqueLoopPoints(loop);
  const first = points[0];
  if (first === undefined || points.length < 3) {
    throw new KernelError('invalid-input', 'A profile loop needs at least three points.');
  }
  let pen = draw([first.x, first.y]);
  for (let i = 1; i < points.length; i += 1) {
    const pt = points[i];
    if (pt === undefined) {
      continue;
    }
    pen = pen.lineTo([pt.x, pt.y]);
  }
  const sketched = pen.close().sketchOnPlane(resolvePlane(profile, originOverride));
  if (!isExtrudeSketch(sketched)) {
    throw new KernelError('kernel-error', 'Failed to sketch the profile on its plane.');
  }
  return asShape3D(sketched.extrude(distanceMm, { extrusionDirection: asPoint(direction) }));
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
    if (acc !== first && acc !== fused) {
      acc.delete();
    }
    if (next !== fused) {
      next.delete();
    }
    acc = fused;
  }
  return acc;
}

/** Extrudes every profile loop and fuses the resulting solids. */
export function createExtrudedSolid(request: ExtrudeRequest): Shape3D {
  const direction = extrusionDirection(request.profile, request.direction);
  const distance = request.direction === 'symmetric' ? request.distanceMm / 2 : request.distanceMm;
  const origin = request.planeOriginMm ?? request.profile.planeOriginMm;
  const solids: Shape3D[] = [];
  for (const loop of profileLoops(request.profile)) {
    let solid = extrudeLoopSolid(loop, request.profile, distance, direction, origin);
    if (request.direction === 'symmetric') {
      const other = extrudeLoopSolid(
        loop,
        request.profile,
        distance,
        scaleVec(direction, -1),
        origin,
      );
      const fused = solid.fuse(other);
      solid.delete();
      other.delete();
      solid = fused;
    }
    solids.push(solid);
  }
  return fuseAll(solids);
}
