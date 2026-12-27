import { deleteSelectedTriangles } from './scanCleanupOps';
import { analyzeScanMesh, fillScanMeshHoles, taubinSmoothMesh } from './scanMeshRepair';
import type {
  ScanBoundaryAnchorPin,
  ScanBoundarySmoothResult,
  ScanDefeatureExpandRings,
  ScanDefeatureResult,
} from './scanMeshOpsTypes';
import { buildPointCloudData } from './scanParsers';
import { buildTriangleAdjacency } from './scanRegionSelect';
import { computeMeshVertexNormals } from './scanStlParser';
import type { ScanPointCloudData } from './scanTypes';

/** Expands a triangle selection by `rings` (`0`, `1`, or `2`) edge-adjacent rings. */
export function expandSelectionRings(
  indices: Uint32Array,
  selectedTriangles: readonly number[],
  rings: ScanDefeatureExpandRings,
): number[] {
  const triCount = Math.floor(indices.length / 3);
  const visited = new Uint8Array(triCount);
  let frontier: number[] = [];
  for (const t of selectedTriangles) {
    if (t >= 0 && t < triCount && visited[t] === 0) {
      visited[t] = 1;
      frontier.push(t);
    }
  }
  if (rings === 0 || frontier.length === 0) return frontier;
  const adj = buildTriangleAdjacency(indices);
  const out = [...frontier];
  for (let r = 0; r < rings; r += 1) {
    const next: number[] = [];
    for (const cur of frontier) {
      for (const n of adj[cur] ?? []) {
        if (visited[n] === 0) {
          visited[n] = 1;
          next.push(n);
          out.push(n);
        }
      }
    }
    frontier = next;
    if (frontier.length === 0) break;
  }
  return out;
}

/**
 * F1.6 De-feature: removes selected detail triangles (optionally expanded by 1–2 rings),
 * refills the resulting holes, and applies boundary-locked Taubin fairing over the patch.
 */
export function defeatureSelectedRegion(
  cloud: ScanPointCloudData,
  selectedTriangles: readonly number[],
  expandRings: ScanDefeatureExpandRings = 1,
  fairingPasses = 8,
): ScanDefeatureResult {
  if (!cloud.mesh || selectedTriangles.length === 0) {
    return {
      cloud,
      removedTriangles: 0,
      expandedTriangles: 0,
      filledHoles: 0,
      addedTriangles: 0,
    };
  }
  const beforeHoles = new Set(
    analyzeScanMesh(cloud.mesh.positions, cloud.mesh.indices).holes.map(
      (h) =>
        `${h.centroidMm.x.toFixed(2)},${h.centroidMm.y.toFixed(2)},${h.centroidMm.z.toFixed(2)}`,
    ),
  );
  const expanded = expandSelectionRings(cloud.mesh.indices, selectedTriangles, expandRings);
  const del = deleteSelectedTriangles(cloud, expanded);
  if (del.removedTriangles === 0 || !del.cloud.mesh) {
    return {
      cloud,
      removedTriangles: 0,
      expandedTriangles: expanded.length,
      filledHoles: 0,
      addedTriangles: 0,
    };
  }
  const afterDiag = analyzeScanMesh(del.cloud.mesh.positions, del.cloud.mesh.indices);
  let working = del.cloud;
  let filledHoles = 0;
  let addedTriangles = 0;
  const inferredAll: number[] = [];
  for (const hole of afterDiag.holes) {
    const key = `${hole.centroidMm.x.toFixed(2)},${hole.centroidMm.y.toFixed(2)},${hole.centroidMm.z.toFixed(2)}`;
    if (beforeHoles.has(key)) continue;
    const fill = fillScanMeshHoles(working, { holeIndex: hole.id });
    if (fill.filledHoleCount > 0) {
      working = fill.cloud;
      filledHoles += fill.filledHoleCount;
      addedTriangles += fill.addedTriangles;
      inferredAll.push(...fill.inferredTriangleIndices);
    }
  }
  if (inferredAll.length > 0 && fairingPasses > 0) {
    working = taubinSmoothMesh(working, {
      iterations: Math.min(20, Math.max(1, Math.round(fairingPasses))),
      selectedTriangles: inferredAll,
    });
  }
  return {
    cloud: working,
    removedTriangles: del.removedTriangles,
    expandedTriangles: expanded.length,
    filledHoles,
    addedTriangles,
  };
}

/** Suggests the sharpest corner vertex along open boundary loops for quick anchor pinning. */
export function suggestBoundaryCornerAnchors(
  cloud: ScanPointCloudData,
  maxPins = 4,
): ScanBoundaryAnchorPin[] {
  if (!cloud.mesh) return [];
  const diag = analyzeScanMesh(cloud.mesh.positions, cloud.mesh.indices);
  const pos = cloud.mesh.positions;
  const scored: { vertexIndex: number; sharpness: number }[] = [];
  for (const hole of diag.holes) {
    const vs = hole.vertexIndices;
    if (vs.length < 3) continue;
    for (let i = 0; i < vs.length; i += 1) {
      const prev = vs[(i - 1 + vs.length) % vs.length] ?? 0;
      const cur = vs[i] ?? 0;
      const next = vs[(i + 1) % vs.length] ?? 0;
      const ax = (pos[prev * 3] ?? 0) - (pos[cur * 3] ?? 0);
      const ay = (pos[prev * 3 + 1] ?? 0) - (pos[cur * 3 + 1] ?? 0);
      const az = (pos[prev * 3 + 2] ?? 0) - (pos[cur * 3 + 2] ?? 0);
      const bx = (pos[next * 3] ?? 0) - (pos[cur * 3] ?? 0);
      const by = (pos[next * 3 + 1] ?? 0) - (pos[cur * 3 + 1] ?? 0);
      const bz = (pos[next * 3 + 2] ?? 0) - (pos[cur * 3 + 2] ?? 0);
      const la = Math.hypot(ax, ay, az);
      const lb = Math.hypot(bx, by, bz);
      if (la < 1e-6 || lb < 1e-6) continue;
      const cosA = (ax * bx + ay * by + az * bz) / (la * lb);
      // Higher cosA means sharper hairpin/corner turn.
      scored.push({ vertexIndex: cur, sharpness: 1 + cosA });
    }
  }
  scored.sort((a, b) => b.sharpness - a.sharpness);
  const seen = new Set<number>();
  const out: ScanBoundaryAnchorPin[] = [];
  for (const item of scored) {
    if (seen.has(item.vertexIndex)) continue;
    seen.add(item.vertexIndex);
    const v = item.vertexIndex;
    out.push({
      vertexIndex: v,
      label: `A${String(out.length + 1)}`,
      positionMm: { x: pos[v * 3] ?? 0, y: pos[v * 3 + 1] ?? 0, z: pos[v * 3 + 2] ?? 0 },
    });
    if (out.length >= maxPins) break;
  }
  return out;
}

/**
 * F1.6 Boundary smoothing: smooths open boundary polyline vertices while holding
 * pinned `anchorVertexIndices` strictly fixed.
 */
export function smoothOpenBoundaryWithAnchors(
  cloud: ScanPointCloudData,
  anchorVertexIndices: readonly number[],
  iterations = 4,
  strength = 0.5,
): ScanBoundarySmoothResult {
  if (!cloud.mesh || iterations <= 0 || strength <= 0) {
    return { cloud, smoothedVertices: 0, loopCount: 0 };
  }
  const diag = analyzeScanMesh(cloud.mesh.positions, cloud.mesh.indices);
  if (diag.holes.length === 0) return { cloud, smoothedVertices: 0, loopCount: 0 };
  const anchors = new Set(anchorVertexIndices);
  const pos = cloud.mesh.positions.slice();
  const next = pos.slice();
  const w = Math.max(0.05, Math.min(0.9, strength));
  const iters = Math.min(20, Math.max(1, Math.round(iterations)));
  const touched = new Set<number>();
  for (let it = 0; it < iters; it += 1) {
    next.set(pos);
    for (const hole of diag.holes) {
      const vs = hole.vertexIndices;
      if (vs.length < 3) continue;
      for (let i = 0; i < vs.length; i += 1) {
        const cur = vs[i] ?? 0;
        if (anchors.has(cur)) continue;
        const prev = vs[(i - 1 + vs.length) % vs.length] ?? 0;
        const nxt = vs[(i + 1) % vs.length] ?? 0;
        const mx = ((pos[prev * 3] ?? 0) + (pos[nxt * 3] ?? 0)) * 0.5;
        const my = ((pos[prev * 3 + 1] ?? 0) + (pos[nxt * 3 + 1] ?? 0)) * 0.5;
        const mz = ((pos[prev * 3 + 2] ?? 0) + (pos[nxt * 3 + 2] ?? 0)) * 0.5;
        next[cur * 3] = (pos[cur * 3] ?? 0) + w * (mx - (pos[cur * 3] ?? 0));
        next[cur * 3 + 1] = (pos[cur * 3 + 1] ?? 0) + w * (my - (pos[cur * 3 + 1] ?? 0));
        next[cur * 3 + 2] = (pos[cur * 3 + 2] ?? 0) + w * (mz - (pos[cur * 3 + 2] ?? 0));
        touched.add(cur);
      }
    }
    pos.set(next);
  }
  const mesh = {
    positions: pos,
    indices: cloud.mesh.indices.slice(),
    normals: computeMeshVertexNormals(pos, cloud.mesh.indices),
  };
  return {
    cloud: buildPointCloudData(mesh.positions, mesh.normals, undefined, mesh),
    smoothedVertices: touched.size,
    loopCount: diag.holes.length,
  };
}
