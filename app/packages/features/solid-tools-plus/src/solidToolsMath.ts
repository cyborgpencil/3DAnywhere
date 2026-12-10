import type {
  BasePlaneName,
  DirectEditMode,
  FacePlaneSource,
  NodeId,
  PatternBaseAxis,
  PatternResultMode,
  ShellDirection,
  SolidOpCombineMode,
  Vec3Mm,
} from '@3da/core';

export type SolidExtraToolKind =
  'shell' | 'draft' | 'sweep' | 'loft' | 'circular-pattern' | 'mirror-body' | 'direct-edit';

export type SelectOptionItem = {
  readonly id: string;
  readonly label: string;
};

export type ShellDraft = {
  readonly editingFeatureId?: NodeId | undefined;
  readonly bodyId: NodeId;
  readonly thicknessMm: number;
  readonly direction: ShellDirection;
  readonly openFaces: readonly FacePlaneSource[];
  readonly faceLabel: string;
};

export type DraftToolDraft = {
  readonly editingFeatureId?: NodeId | undefined;
  readonly bodyId: NodeId;
  readonly angleDeg: number;
  readonly neutralPlane: NodeId;
  readonly pullSign: 1 | -1;
  readonly faces: readonly FacePlaneSource[];
  readonly faceLabel: string;
};

export type SweepDraft = {
  readonly editingFeatureId?: NodeId | undefined;
  readonly profileSketchId: NodeId;
  readonly pathSketchId: NodeId;
  readonly operation: SolidOpCombineMode;
  readonly targetBodyIds: readonly NodeId[];
};

export type LoftDraft = {
  readonly editingFeatureId?: NodeId | undefined;
  readonly sketchAId: NodeId;
  readonly sketchBId: NodeId;
  /** Optional ordered 2+ sketch profiles (when absent, falls back to `[sketchAId, sketchBId]`). */
  readonly profileSketchIds?: readonly NodeId[] | undefined;
  readonly ruled: boolean;
  readonly operation: SolidOpCombineMode;
  readonly targetBodyIds: readonly NodeId[];
};

export type CircularPatternDraft = {
  readonly editingFeatureId?: NodeId | undefined;
  readonly bodyId: NodeId;
  readonly axisKind: 'base' | 'axis-node';
  readonly baseAxis: PatternBaseAxis;
  readonly axisId: NodeId;
  readonly count: number;
  readonly totalAngleDeg: number;
  readonly result: PatternResultMode;
};

export type MirrorBodyDraft = {
  readonly editingFeatureId?: NodeId | undefined;
  readonly bodyId: NodeId;
  readonly planeKind: 'base' | 'plane-node';
  readonly basePlane: BasePlaneName;
  readonly planeId: NodeId;
  readonly result: 'join' | 'new-body';
};

export type DirectEditDraft = {
  readonly editingFeatureId?: NodeId | undefined;
  readonly bodyId: NodeId;
  readonly mode: DirectEditMode;
  readonly face: FacePlaneSource | null;
  readonly faceLabel: string;
  readonly distanceMm: number;
  readonly deltaMm: Vec3Mm;
  readonly broken?: boolean | undefined;
};

/** Translates unique vertex indices belonging to an imported STL/3MF mesh coplanar face patch (`DE2`). */
export function offsetMeshFacePatch(
  positions: Float32Array,
  vertexIndices: readonly number[],
  deltaMm: Vec3Mm,
): Float32Array {
  const out = new Float32Array(positions);
  const visited = new Set<number>();
  for (const vi of vertexIndices) {
    if (visited.has(vi) || vi < 0) continue;
    visited.add(vi);
    const off = vi * 3;
    if (off + 2 < out.length) {
      out[off] = (out[off] ?? 0) + deltaMm.x;
      out[off + 1] = (out[off + 1] ?? 0) + deltaMm.y;
      out[off + 2] = (out[off + 2] ?? 0) + deltaMm.z;
    }
  }
  return out;
}

export function validateShellDraft(d: ShellDraft): string | null {
  if (!d.bodyId) return 'Select a target solid body.';
  if (!Number.isFinite(d.thicknessMm) || d.thicknessMm <= 0) return 'Thickness must be positive.';
  return null;
}

export function validateDraftTool(d: DraftToolDraft): string | null {
  if (!d.bodyId) return 'Select a target solid body.';
  if (!Number.isFinite(d.angleDeg) || Math.abs(d.angleDeg) >= 89) return 'Angle must be < 89°.';
  return null;
}

export function validateSweepDraft(d: SweepDraft): string | null {
  if (!d.profileSketchId || !d.pathSketchId) return 'Pick both a profile and a path sketch.';
  if (d.profileSketchId === d.pathSketchId) return 'Profile and path must be different sketches.';
  return null;
}

export function resolveLoftProfileIds(
  d: Pick<LoftDraft, 'sketchAId' | 'sketchBId' | 'profileSketchIds'>,
): readonly NodeId[] {
  if (d.profileSketchIds && d.profileSketchIds.length > 0) return d.profileSketchIds;
  return [d.sketchAId, d.sketchBId];
}

export function validateLoftDraft(d: LoftDraft): string | null {
  const profiles = resolveLoftProfileIds(d);
  if (profiles.length < 2 || profiles.some((id) => !id)) {
    return 'Pick at least two closed sketches.';
  }
  if (new Set(profiles).size < profiles.length) {
    return 'Pick distinct sketches for every loft profile.';
  }
  return null;
}

export function validateCircularPatternDraft(d: CircularPatternDraft): string | null {
  if (!d.bodyId) return 'Select a body to pattern.';
  if (!Number.isInteger(d.count) || d.count < 2 || d.count > 200) return 'Count must be 2..200.';
  if (!Number.isFinite(d.totalAngleDeg) || d.totalAngleDeg <= 0 || d.totalAngleDeg > 360) {
    return 'Total angle must be 1..360°.';
  }
  return null;
}

export function validateDirectEditDraft(d: DirectEditDraft): string | null {
  if (!d.bodyId) return 'Select a solid body.';
  if (!d.face || d.broken) return 'Pick a planar face on a solid.';
  return null;
}
