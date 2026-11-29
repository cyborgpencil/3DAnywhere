import type { ProjectDocument, SketchNode, Vec2Mm, Vec3 } from '@3da/core';
import { detectSketchProfiles } from '@3da/sketch';
import type { KernelProfile2D, ProfileLoopMm } from '@3da/kernel';
import { planeFrameFromNode, type PlaneFrame } from '../../../features/view-cube/src/index';

function boundsOf(points: readonly Vec2Mm[]): KernelProfile2D['boundsMm'] {
  let minX = points[0]?.x ?? 0;
  let maxX = minX;
  let minY = points[0]?.y ?? 0;
  let maxY = minY;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  return { minX, minY, maxX, maxY };
}

function frameForSketch(doc: ProjectDocument, sketch: SketchNode): PlaneFrame {
  const plane = doc.nodes[sketch.planeId];
  if (plane?.kind === 'plane') {
    return planeFrameFromNode(plane);
  }
  return planeFrameFromNode({
    originMm: { x: 0, y: 0, z: 0 },
    normal: { x: 0, y: 0, z: 1 },
    xAxis: { x: 1, y: 0, z: 0 },
  });
}

/** Builds kernel profiles (closed loops + plane) for every closed profile in a sketch. */
export function buildKernelProfiles(
  doc: ProjectDocument,
  sketch: SketchNode,
): Record<string, KernelProfile2D> {
  const frame = frameForSketch(doc, sketch);
  const analysis = detectSketchProfiles(sketch);
  const records: Record<string, KernelProfile2D> = {};
  for (const profile of analysis.profiles) {
    const loops: ProfileLoopMm[] = [{ pointsMm: profile.polygonMm }];
    records[profile.id] = {
      id: profile.id,
      closed: true,
      boundsMm: boundsOf(profile.polygonMm),
      areaMm2: profile.areaMm2,
      loopsMm: loops,
      planeOriginMm: frame.origin,
      planeNormal: frame.normal,
      planeXAxis: frame.xAxis,
    };
  }
  records[sketch.id] = combineSketchProfile(sketch.id, Object.values(records), frame.normal);
  return records;
}

function combineSketchProfile(
  sketchId: string,
  profiles: readonly KernelProfile2D[],
  fallbackNormal: Vec3,
): KernelProfile2D {
  const closed = profiles.filter((p) => p.id !== sketchId && p.closed);
  if (closed.length === 0) {
    return {
      id: sketchId,
      closed: false,
      boundsMm: { minX: 0, minY: 0, maxX: 0, maxY: 0 },
      areaMm2: 0,
      loopsMm: [],
      planeOriginMm: { x: 0, y: 0, z: 0 },
      planeNormal: fallbackNormal,
      planeXAxis: { x: 1, y: 0, z: 0 },
    };
  }
  const first = closed[0];
  if (first === undefined) {
    return {
      id: sketchId,
      closed: false,
      boundsMm: { minX: 0, minY: 0, maxX: 0, maxY: 0 },
      areaMm2: 0,
      loopsMm: [],
      planeOriginMm: { x: 0, y: 0, z: 0 },
      planeNormal: fallbackNormal,
      planeXAxis: { x: 1, y: 0, z: 0 },
    };
  }
  let minX = first.boundsMm.minX;
  let minY = first.boundsMm.minY;
  let maxX = first.boundsMm.maxX;
  let maxY = first.boundsMm.maxY;
  let area = 0;
  const loops: ProfileLoopMm[] = [];
  for (const p of closed) {
    minX = Math.min(minX, p.boundsMm.minX);
    minY = Math.min(minY, p.boundsMm.minY);
    maxX = Math.max(maxX, p.boundsMm.maxX);
    maxY = Math.max(maxY, p.boundsMm.maxY);
    area += p.areaMm2 ?? 0;
    loops.push(...(p.loopsMm ?? []));
  }
  return {
    id: sketchId,
    closed: true,
    boundsMm: { minX, minY, maxX, maxY },
    areaMm2: area,
    loopsMm: loops,
    planeOriginMm: first.planeOriginMm,
    planeNormal: first.planeNormal,
    planeXAxis: first.planeXAxis,
  };
}

export function getSketchKernelProfiles(
  doc: ProjectDocument,
  sketchId: string,
): Record<string, KernelProfile2D> {
  const node = doc.nodes[sketchId];
  if (node?.kind !== 'sketch') return {};
  return buildKernelProfiles(doc, node);
}
