import { formatLength, type DisplayUnit, type EdgeRef, type Vec3 } from '@3da/core';
import { edgeRefKey } from '../../../features/fillet/src/edgeRefs';
import type { FilletDraft } from '../../../features/fillet/src/types';
import type { BodyMeshView } from '../model/rebuildController';

export type WorldSegment = { readonly a: Vec3; readonly b: Vec3 };

/** World line segments of the picked edges, grouped per edge in pick order (frame `solid-07` bands). */
export function pickedEdgeSegments(
  edges: readonly EdgeRef[],
  meshes: readonly BodyMeshView[],
): WorldSegment[][] {
  const order = new Map(edges.map((ref, index) => [edgeRefKey(ref), index]));
  const out: WorldSegment[][] = edges.map(() => []);
  for (const body of meshes) {
    const pos = body.mesh.edgePositionsMm;
    if (!pos) continue;
    for (const group of body.mesh.edgeGroups ?? []) {
      const index = group.ref ? order.get(edgeRefKey(group.ref)) : undefined;
      if (index === undefined) continue;
      for (let i = 0; i + 1 < group.count; i += 2) {
        const o = (group.start + i) * 3;
        out[index]?.push({
          a: { x: pos[o] ?? 0, y: pos[o + 1] ?? 0, z: pos[o + 2] ?? 0 },
          b: { x: pos[o + 3] ?? 0, y: pos[o + 4] ?? 0, z: pos[o + 5] ?? 0 },
        });
      }
    }
  }
  return out;
}

/** Orange canvas label text: `R 6.00 mm` for Fillet, `D 2.00 mm` (plus angle or second distance) for Chamfer. */
export function filletLabelText(draft: FilletDraft, unit: DisplayUnit, precision: number): string {
  const len = (mm: number): string => formatLength(mm, unit, { precision });
  if (draft.mode === 'fillet') return `R ${len(draft.radiusMm)}`;
  if (draft.chamferType === 'two-distances') {
    return `D ${len(draft.distanceMm)} × ${len(draft.distance2Mm)}`;
  }
  if (draft.chamferType === 'distance-angle') {
    return `D ${len(draft.distanceMm)} · ${String(Math.round(draft.angleDeg))}°`;
  }
  return `D ${len(draft.distanceMm)}`;
}
