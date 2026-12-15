import { cast, getOC, HASH_CODE_MAX, type Face, type Shape3D } from 'replicad';
import type { Vec3 } from '@3da/core';
import type { BoundingBoxMm, KernelFaceInfo, KernelFacePlane } from '../protocol/types';
import { computeFaceXAxis } from '../rebuild/faceTagging';
import { normalizePointInBox, toTopoGeomKind } from '../rebuild/topoNaming';

type OcRawShape = Parameters<typeof cast>[0] & {
  readonly IsSame: (other: unknown) => boolean;
  readonly delete: () => void;
};

type OcExplorer = {
  readonly More: () => boolean;
  readonly Current: () => OcRawShape;
  readonly Next: () => void;
  readonly delete: () => void;
};

type OcTopoBindings = {
  readonly TopExp_Explorer: new (shape: unknown, toFind: unknown, toAvoid: unknown) => OcExplorer;
  readonly TopAbs_ShapeEnum: {
    readonly TopAbs_FACE: unknown;
    readonly TopAbs_EDGE: unknown;
    readonly TopAbs_SHAPE: unknown;
  };
  readonly ReplicadShapeHasher: {
    readonly HashCode: (shape: unknown, upper: number) => number;
  };
};

function normalizeVec(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  return len < 1e-12 ? { x: 0, y: 0, z: 1 } : { x: v.x / len, y: v.y / len, z: v.z / len };
}

function collectUniqueRawShapes(shape: Shape3D, kind: 'face' | 'edge'): OcRawShape[] | null {
  const wrapped = (shape as unknown as { readonly wrapped?: unknown }).wrapped;
  if (!wrapped) return null;
  let oc: OcTopoBindings;
  try {
    oc = getOC() as unknown as OcTopoBindings;
  } catch {
    return null;
  }
  const targetEnum =
    kind === 'face' ? oc.TopAbs_ShapeEnum.TopAbs_FACE : oc.TopAbs_ShapeEnum.TopAbs_EDGE;
  const explorer = new oc.TopExp_Explorer(wrapped, targetEnum, oc.TopAbs_ShapeEnum.TopAbs_SHAPE);
  const byHash = new Map<number, OcRawShape[]>();
  const unique: OcRawShape[] = [];
  try {
    while (explorer.More()) {
      const item = explorer.Current();
      const h = oc.ReplicadShapeHasher.HashCode(item, HASH_CODE_MAX);
      const bucket = byHash.get(h);
      if (!bucket) {
        byHash.set(h, [item]);
        unique.push(item);
      } else if (bucket.some((s) => s.IsSame(item))) {
        item.delete();
      } else {
        bucket.push(item);
        unique.push(item);
      }
      explorer.Next();
    }
  } finally {
    explorer.delete();
  }
  return unique;
}

/** Counts unique faces or edges in O(N) hash-bucketed time without `replicad`'s O(N²) `iterTopo`. */
export function countUniqueTopo(shape: Shape3D, kind: 'face' | 'edge'): number {
  const unique = collectUniqueRawShapes(shape, kind);
  if (!unique) {
    const items = kind === 'face' ? shape.faces : shape.edges;
    const len = items.length;
    for (const item of items) item.delete();
    return len;
  }
  const count = unique.length;
  for (const item of unique) item.delete();
  return count;
}

function isReplicadFace(val: unknown): val is Face {
  return (
    typeof val === 'object' &&
    val !== null &&
    'geomType' in val &&
    'normalAt' in val &&
    'center' in val
  );
}

/**
 * Inspects high-facet solids in O(N) time: retains full plane metadata for cap faces (`|nz| > 0.999`)
 * while skipping expensive `BRepGProp` calls on thousands of micro-facets.
 */
export function inspectHighFacetCapFaces(shape: Shape3D, box: BoundingBoxMm): KernelFaceInfo[] {
  const unique = collectUniqueRawShapes(shape, 'face');
  if (!unique) return [];
  const result: KernelFaceInfo[] = [];
  try {
    for (const rawFace of unique) {
      const wrapped = cast(rawFace);
      if (!isReplicadFace(wrapped)) continue;
      const face = wrapped;
      try {
        const faceId = face.hashCode;
        const geomType = toTopoGeomKind(face.geomType);
        if (geomType !== 'plane') {
          result.push({ faceId, planar: false, geomType });
          continue;
        }
        let normalVec: ReturnType<Face['normalAt']> | undefined;
        let centerVec: Face['center'] | undefined;
        try {
          normalVec = face.normalAt();
          const n = normalVec.toTuple();
          const normal = normalizeVec({ x: n[0], y: n[1], z: n[2] });
          if (
            Math.abs(normal.z) < 0.999 &&
            Math.abs(normal.x) < 0.999 &&
            Math.abs(normal.y) < 0.999
          ) {
            result.push({ faceId, planar: true, geomType });
            continue;
          }
          centerVec = face.center;
          const c = centerVec.toTuple();
          const centroidPt = { x: c[0], y: c[1], z: c[2] };
          const plane: KernelFacePlane = {
            originMm: centroidPt,
            normal,
            xAxis: computeFaceXAxis(normal),
          };
          result.push({
            faceId,
            planar: true,
            geomType,
            normalizedCentroid: normalizePointInBox(centroidPt, box),
            plane,
          });
        } catch {
          result.push({ faceId, planar: true, geomType });
        } finally {
          normalVec?.delete();
          centerVec?.delete();
        }
      } finally {
        if ((face.wrapped as unknown) !== (rawFace as unknown)) {
          face.delete();
        }
      }
    }
  } finally {
    for (const item of unique) item.delete();
  }
  return result;
}
