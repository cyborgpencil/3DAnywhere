import { measureArea, measureLength, type Edge, type Face, type Wire } from 'replicad';
import { KernelError } from '../api/types';
import type { MeasureElementRequest, MeasureElementResult } from '../protocol/types';
import { measureElementFromTessellation } from '../rebuild/measureTessellation';
import { tessellateStoredShape } from './solidIo';
import { requireShape, type SolidSession } from './solidSession';

function measureExactEdge(edge: Edge): number | null {
  try {
    const lengthMm = measureLength(edge);
    return Number.isFinite(lengthMm) && lengthMm >= 0 ? lengthMm : null;
  } catch {
    return null;
  }
}

function measureExactFace(
  face: Face,
): { readonly areaMm2: number; readonly perimeterMm: number } | null {
  let outer: Wire | null = null;
  let inners: Wire[] = [];
  try {
    const areaMm2 = measureArea(face);
    // replicad's outerWire()/innerWires() delete `this`, so call them on clones.
    outer = face.clone().outerWire();
    let perimeterMm = measureLength(outer);
    inners = face.clone().innerWires();
    for (const inner of inners) {
      perimeterMm += measureLength(inner);
    }
    if (!Number.isFinite(areaMm2) || !Number.isFinite(perimeterMm)) {
      return null;
    }
    return { areaMm2, perimeterMm };
  } catch {
    return null;
  } finally {
    outer?.delete();
    for (const inner of inners) inner.delete();
  }
}

/** Measures an exact B-rep edge length or face area/perimeter in the OCCT session. */
export function runMeasureElement(
  session: SolidSession,
  request: MeasureElementRequest,
): MeasureElementResult {
  const shape = requireShape(session, request.handleId, 'for measurement');
  if (request.kind === 'edge') {
    if (request.edgeId === undefined) {
      throw new KernelError('invalid-input', 'edgeId is required to measure an edge.');
    }
    const edges = shape.edges;
    try {
      const target = edges.find((edge) => edge.hashCode === request.edgeId);
      if (!target) {
        throw new KernelError(
          'not-found',
          `Edge ${String(request.edgeId)} not found on shape "${request.handleId}".`,
        );
      }
      const exact = measureExactEdge(target);
      if (exact !== null) {
        return { kind: 'edge', approximate: false, lengthMm: exact };
      }
    } finally {
      for (const edge of edges) edge.delete();
    }
    const mesh = tessellateStoredShape(session, request.handleId, 'fine');
    return measureElementFromTessellation(mesh, request);
  }

  if (request.faceId === undefined) {
    throw new KernelError('invalid-input', 'faceId is required to measure a face.');
  }
  const faces = shape.faces;
  try {
    const target = faces.find((face) => face.hashCode === request.faceId);
    if (!target) {
      throw new KernelError(
        'not-found',
        `Face ${String(request.faceId)} not found on shape "${request.handleId}".`,
      );
    }
    const exact = measureExactFace(target);
    if (exact !== null) {
      return {
        kind: 'face',
        approximate: false,
        areaMm2: exact.areaMm2,
        perimeterMm: exact.perimeterMm,
      };
    }
  } finally {
    for (const face of faces) face.delete();
  }
  const mesh = tessellateStoredShape(session, request.handleId, 'fine');
  return measureElementFromTessellation(mesh, request);
}
