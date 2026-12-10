import type { NodeId, ProjectDocument, SketchNode, Vec2Mm } from '@3da/core';
import { buildProfileRegions, detectOpenChainPaths, detectSketchProfiles } from '@3da/sketch';
import type { IndexedMeshData } from './camDefaults';

export type Cam2dLoopGroup = {
  readonly outer: readonly Vec2Mm[];
  readonly islands: readonly (readonly Vec2Mm[])[];
};

export type Cam2dLoopsResult = {
  readonly regions: readonly Cam2dLoopGroup[];
  readonly openChains: readonly (readonly Vec2Mm[])[];
};

function dedupeRing(pts: readonly Vec2Mm[]): readonly Vec2Mm[] {
  const out: Vec2Mm[] = [];
  for (const pt of pts) {
    const prev = out[out.length - 1];
    if (prev && Math.hypot(pt.x - prev.x, pt.y - prev.y) < 1e-4) continue;
    out.push({ x: Number(pt.x.toFixed(4)), y: Number(pt.y.toFixed(4)) });
  }
  const first = out[0];
  const last = out[out.length - 1];
  if (first && last && out.length > 2 && Math.hypot(first.x - last.x, first.y - last.y) < 1e-4) {
    out.pop();
  }
  return out;
}

/** Extracts nested outer+island closed regions and open chains from document sketches. */
export function extractSketchLoops2d(
  doc: ProjectDocument,
  sketchIds?: readonly NodeId[],
): Cam2dLoopsResult {
  const wanted = sketchIds && sketchIds.length > 0 ? new Set(sketchIds) : null;
  const sketches: SketchNode[] = [];
  for (const node of Object.values(doc.nodes)) {
    if (node.kind !== 'sketch') continue;
    if (wanted && !wanted.has(node.id)) continue;
    if (!wanted && !node.visible) continue;
    sketches.push(node);
  }
  const regions: Cam2dLoopGroup[] = [];
  const openChains: (readonly Vec2Mm[])[] = [];
  for (const sk of sketches) {
    const profileSet = detectSketchProfiles(sk);
    for (const r of buildProfileRegions(profileSet.profiles)) {
      const outer = dedupeRing(r.outer.polygonMm);
      if (outer.length < 3) continue;
      const islands = r.holes
        .map((h) => dedupeRing(h.polygonMm))
        .filter((ring) => ring.length >= 3);
      regions.push({ outer, islands });
    }
    for (const chain of detectOpenChainPaths(sk)) {
      const pts = dedupeRing(chain.pointsMm);
      if (pts.length >= 2) openChains.push(pts);
    }
  }
  return { regions, openChains };
}

/** Extracts an XY bounding-rectangle silhouette loop from indexed meshes (solid or imported STL/3MF). */
export function extractMeshSilhouetteLoops2d(meshes: readonly IndexedMeshData[]): Cam2dLoopsResult {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const mesh of meshes) {
    const p = mesh.positions;
    for (let i = 0; i + 2 < p.length; i += 3) {
      const x = p[i] ?? 0;
      const y = p[i + 1] ?? 0;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  if (!Number.isFinite(minX) || maxX - minX < 0.05 || maxY - minY < 0.05) {
    return { regions: [], openChains: [] };
  }
  return {
    regions: [
      {
        outer: [
          { x: minX, y: minY },
          { x: maxX, y: minY },
          { x: maxX, y: maxY },
          { x: minX, y: maxY },
        ],
        islands: [],
      },
    ],
    openChains: [],
  };
}
