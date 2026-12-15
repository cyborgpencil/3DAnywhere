import {
  isFeatureEnabled,
  type CameraState,
  type EdgeRef,
  type NodeId,
  type TopoSignature,
} from '@3da/core';
import type { ModelSelectionRef, WorldSolidMesh } from '@3da/render';
import { edgeRefKey } from '../../../features/fillet/src/edgeRefs';
import type { WorldViewModule } from '../world/worldViewLoader';
import { pickSolidElementAt } from './pickFaceAdapter';
import type { BodyMeshView } from './rebuildController';

export type EdgePickResult =
  | {
      readonly kind: 'pickable';
      readonly handleId: string;
      readonly featureId: NodeId | null;
      readonly edgeId: number;
      readonly ref: EdgeRef;
      readonly tangentChainRefs: readonly EdgeRef[];
    }
  | {
      readonly kind: 'unpickable';
      readonly handleId: string;
      readonly edgeId: number;
      readonly reason: 'Edge has no stable reference yet';
    };

export const UNPICKABLE_EDGE_REASON = 'Edge has no stable reference yet' as const;
const EDGE_PICK_TOLERANCE_PX = 10;

function pointToSegDist2D(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function buildPickedEdgeTopo(
  body: BodyMeshView | undefined,
  edgeId: number,
  ref: EdgeRef,
): TopoSignature | undefined {
  if (!isFeatureEnabled('parametricDagTopo') || !body) return undefined;
  const pos = body.mesh.edgePositionsMm;
  const group = body.mesh.edgeGroups?.find((g) => g.edgeId === edgeId);
  const bbox = body.mesh.boundingBoxMm;
  if (!pos || !group || group.count < 2) return undefined;
  const i0 = group.start * 3;
  const i1 = (group.start + group.count - 1) * 3;
  const ax = pos[i0] ?? 0;
  const ay = pos[i0 + 1] ?? 0;
  const az = pos[i0 + 2] ?? 0;
  const bx = pos[i1] ?? 0;
  const by = pos[i1 + 1] ?? 0;
  const bz = pos[i1 + 2] ?? 0;
  const sx = bbox.max.x - bbox.min.x;
  const sy = bbox.max.y - bbox.min.y;
  const sz = bbox.max.z - bbox.min.z;
  const mx = (ax + bx) / 2;
  const my = (ay + by) / 2;
  const mz = (az + bz) / 2;
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const len = Math.hypot(dx, dy, dz);
  return {
    version: 1,
    normalizedCentroid: {
      x: sx > 1e-6 ? (mx - bbox.min.x) / sx : 0.5,
      y: sy > 1e-6 ? (my - bbox.min.y) / sy : 0.5,
      z: sz > 1e-6 ? (mz - bbox.min.z) / sz : 0.5,
    },
    ...(len > 1e-6 ? { normal: { x: dx / len, y: dy / len, z: dz / len } } : {}),
    adjacentRoles: [ref.roleA, ref.roleB],
  };
}

function classifyPickedEdge(
  meshes: readonly BodyMeshView[],
  handleId: string,
  edgeId: number,
): EdgePickResult {
  const body = meshes.find((m) => m.handleId === handleId);
  const group = body?.mesh.edgeGroups?.find((g) => g.edgeId === edgeId);
  if (group?.ref) {
    const topo = buildPickedEdgeTopo(body, edgeId, group.ref);
    const ref: EdgeRef = topo ? { ...group.ref, topo } : group.ref;
    return {
      kind: 'pickable',
      handleId,
      featureId: body?.featureId ?? null,
      edgeId,
      ref,
      tangentChainRefs: (group.tangentChainRefs ?? []).map((tRef) => {
        const gMatch = body?.mesh.edgeGroups?.find(
          (g) => g.ref && edgeRefKey(g.ref) === edgeRefKey(tRef),
        );
        const chainTopo = gMatch ? buildPickedEdgeTopo(body, gMatch.edgeId, tRef) : undefined;
        return chainTopo ? { ...tRef, topo: chainTopo } : tRef;
      }),
    };
  }
  return { kind: 'unpickable', handleId, edgeId, reason: UNPICKABLE_EDGE_REASON };
}

function fallbackScreenEdgeHit(
  worldView: Pick<WorldViewModule, 'projectWorldToScreen'>,
  camera: CameraState,
  viewport: { readonly width: number; readonly height: number },
  point: { readonly x: number; readonly y: number },
  meshes: readonly BodyMeshView[],
): { readonly handleId: string; readonly edgeId: number } | null {
  let bestDist = EDGE_PICK_TOLERANCE_PX;
  let bestHit: { readonly handleId: string; readonly edgeId: number } | null = null;
  for (const body of meshes) {
    const pos = body.mesh.edgePositionsMm;
    const groups = body.mesh.edgeGroups;
    if (!pos || !groups) continue;
    for (const group of groups) {
      for (let i = 0; i + 1 < group.count; i += 2) {
        const i0 = (group.start + i) * 3;
        const a = worldView.projectWorldToScreen(
          { x: pos[i0] ?? 0, y: pos[i0 + 1] ?? 0, z: pos[i0 + 2] ?? 0 },
          camera,
          viewport,
        );
        const b = worldView.projectWorldToScreen(
          { x: pos[i0 + 3] ?? 0, y: pos[i0 + 4] ?? 0, z: pos[i0 + 5] ?? 0 },
          camera,
          viewport,
        );
        if (!a.visible || !b.visible) continue;
        const dist = pointToSegDist2D(point.x, point.y, a.x, a.y, b.x, b.y);
        if (dist <= bestDist) {
          bestDist = dist;
          bestHit = { handleId: body.handleId, edgeId: group.edgeId };
        }
      }
    }
  }
  return bestHit;
}

/**
 * Picks a solid edge in the 3D view through `pickSolidElementAt` (plus screen-space segment
 * fallback for long edges). Will switch to `pickSolidElement` when BVH picking lands.
 */
export function pickFilletEdgeAt(
  worldView: Pick<WorldViewModule, 'pickWorldSolid' | 'projectWorldToScreen'>,
  args: {
    readonly camera: CameraState;
    readonly viewport: { readonly width: number; readonly height: number };
    readonly point: { readonly x: number; readonly y: number };
    readonly solids: readonly WorldSolidMesh[];
    readonly meshes: readonly BodyMeshView[];
  },
): EdgePickResult | null {
  const hit = pickSolidElementAt(worldView, {
    camera: args.camera,
    viewport: args.viewport,
    point: args.point,
    solids: args.solids,
    filters: { body: false, face: false, edge: true },
  });
  if (hit?.kind === 'edge' && hit.edgeId !== undefined) {
    return classifyPickedEdge(args.meshes, hit.handleId, hit.edgeId);
  }
  const fallback = fallbackScreenEdgeHit(
    worldView,
    args.camera,
    args.viewport,
    args.point,
    args.meshes,
  );
  if (fallback === null) return null;
  return classifyPickedEdge(args.meshes, fallback.handleId, fallback.edgeId);
}

/** Maps picked EdgeRefs back to viewport selection refs for highlighting. */
export function edgeRefsToSelectionRefs(
  refs: readonly EdgeRef[],
  meshes: readonly BodyMeshView[],
): ModelSelectionRef[] {
  const keys = new Set(refs.map(edgeRefKey));
  const out: ModelSelectionRef[] = [];
  for (const body of meshes) {
    for (const group of body.mesh.edgeGroups ?? []) {
      if (group.ref && keys.has(edgeRefKey(group.ref))) {
        out.push({ kind: 'edge', handleId: body.handleId, edgeId: group.edgeId });
      }
    }
  }
  return out;
}

/** Builds a tangent-chain lookup map from current tessellated meshes. */
export function buildTangentChainMap(
  meshes: readonly BodyMeshView[],
): Map<string, readonly EdgeRef[]> {
  const map = new Map<string, readonly EdgeRef[]>();
  for (const body of meshes) {
    for (const group of body.mesh.edgeGroups ?? []) {
      if (group.ref && group.tangentChainRefs && group.tangentChainRefs.length > 0) {
        map.set(edgeRefKey(group.ref), group.tangentChainRefs);
      }
    }
  }
  return map;
}
