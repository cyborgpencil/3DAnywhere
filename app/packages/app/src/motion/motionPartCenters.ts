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
export function computePartCenters(
  doc: ProjectDocument,
  solids: readonly WorldSolidMesh[],
): Readonly<Record<NodeId, Vec3>> {
  const byBody = new Map<NodeId, Bounds>();
  for (const solid of solids) {
    if (!solid.bodyId || solid.preview) continue;
    const b = meshBounds(solid.mesh.positionsMm);
    if (b) byBody.set(solid.bodyId, mergeBounds(byBody.get(solid.bodyId), b));
  }
  const centers: Record<NodeId, Vec3> = {};
  for (const node of Object.values(doc.nodes)) {
    if (node.kind !== 'body' && node.kind !== 'component') continue;
    let bounds: Bounds | undefined;
    for (const bodyId of motionBodiesUnder(doc, node.id)) {
      const b = byBody.get(bodyId);
      if (b) bounds = mergeBounds(bounds, b);
    }
    if (bounds) {
      centers[node.id] = {
        x: (bounds.minX + bounds.maxX) / 2,
        y: (bounds.minY + bounds.maxY) / 2,
        z: (bounds.minZ + bounds.maxZ) / 2,
      };
    }
  }
  return centers;
}
