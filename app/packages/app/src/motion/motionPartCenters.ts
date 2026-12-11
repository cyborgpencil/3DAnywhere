import type { NodeId, ProjectDocument, Vec3 } from '@3da/core';
import { motionBodiesUnder } from '@3da/core';
import type { WorldSolidMesh } from '@3da/render';

type Bounds = {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
};

function meshBounds(positions: Float32Array): Bounds | null {
  if (positions.length < 3) return null;
  const b: Bounds = {
    minX: Infinity,
    minY: Infinity,
    minZ: Infinity,
    maxX: -Infinity,
    maxY: -Infinity,
    maxZ: -Infinity,
  };
  for (let i = 0; i + 2 < positions.length; i += 3) {
    const x = positions[i] ?? 0;
    const y = positions[i + 1] ?? 0;
    const z = positions[i + 2] ?? 0;
    if (x < b.minX) b.minX = x;
    if (y < b.minY) b.minY = y;
    if (z < b.minZ) b.minZ = z;
    if (x > b.maxX) b.maxX = x;
    if (y > b.maxY) b.maxY = y;
    if (z > b.maxZ) b.maxZ = z;
  }
  return b;
}

function mergeBounds(a: Bounds | undefined, b: Bounds): Bounds {
  if (!a) return { ...b };
  return {
    minX: Math.min(a.minX, b.minX),
    minY: Math.min(a.minY, b.minY),
    minZ: Math.min(a.minZ, b.minZ),
    maxX: Math.max(a.maxX, b.maxX),
    maxY: Math.max(a.maxY, b.maxY),
    maxZ: Math.max(a.maxZ, b.maxZ),
  };
}

/**
 * Bounding-box centre of every body and of every component (all its bodies), in world mm at the
 * canonical `t = 0` pose. Feeds the Joint card's `Part A / Part B / Origin` anchor presets.
 */
export type PartBounds = {
  readonly min: Vec3;
  readonly max: Vec3;
  readonly center: Vec3;
};

/** Axis-aligned min, max and center of each body or component in world mm, for default joint anchors. */
export function computePartBounds(
  doc: ProjectDocument,
  solids: readonly WorldSolidMesh[],
): Readonly<Record<NodeId, PartBounds>> {
  const byKey = new Map<NodeId, Bounds>();
  for (const solid of solids) {
    const key = solid.bodyId ?? solid.featureId;
    if (!key || solid.preview) continue;
    const b = meshBounds(solid.mesh.positionsMm);
    if (b) byKey.set(key, mergeBounds(byKey.get(key), b));
  }
  const out: Record<NodeId, PartBounds> = {};
  const toPartBounds = (b: Bounds): PartBounds => ({
    min: { x: b.minX, y: b.minY, z: b.minZ },
    max: { x: b.maxX, y: b.maxY, z: b.maxZ },
    center: {
      x: (b.minX + b.maxX) / 2,
      y: (b.minY + b.maxY) / 2,
      z: (b.minZ + b.maxZ) / 2,
    },
  });
  for (const [key, b] of byKey.entries()) {
    out[key] = toPartBounds(b);
  }
  for (const node of Object.values(doc.nodes)) {
    if (node.kind !== 'body' && node.kind !== 'component') continue;
    let bounds: Bounds | undefined;
    for (const bodyId of motionBodiesUnder(doc, node.id)) {
      const b = byKey.get(bodyId);
      if (b) bounds = mergeBounds(bounds, b);
    }
    if (bounds) out[node.id] = toPartBounds(bounds);
  }
  return out;
}

export function computePartCenters(
  doc: ProjectDocument,
  solids: readonly WorldSolidMesh[],
): Readonly<Record<NodeId, Vec3>> {
  const bounds = computePartBounds(doc, solids);
  const centers: Record<NodeId, Vec3> = {};
  for (const [id, b] of Object.entries(bounds)) {
    centers[id] = b.center;
  }
  return centers;
}
