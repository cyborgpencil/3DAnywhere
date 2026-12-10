import type {
  CircularPatternFeature,
  DirectEditFeature,
  DraftFeature,
  Feature,
  LoftFeature,
  MirrorBodyFeature,
  NodeId,
  ProjectDocument,
  ShellFeature,
  SweepFeature,
} from '@3da/core';
import type { RebuildResult } from '@3da/kernel';
import {
  resolveLoftProfileIds,
  validateCircularPatternDraft,
  validateDirectEditDraft,
  validateDraftTool,
  validateLoftDraft,
  validateShellDraft,
  validateSweepDraft,
  type CircularPatternDraft,
  type DirectEditDraft,
  type DraftToolDraft,
  type LoftDraft,
  type MirrorBodyDraft,
  type ShellDraft,
  type SweepDraft,
} from '../../../features/solid-tools-plus/src/solidToolsMath';
import { resolveFacePlane } from '../../../features/sketch-on-face/src/index';

export type AnySolidToolsDraft =
  | { readonly kind: 'shell'; readonly data: ShellDraft }
  | { readonly kind: 'draft'; readonly data: DraftToolDraft }
  | { readonly kind: 'sweep'; readonly data: SweepDraft }
  | { readonly kind: 'loft'; readonly data: LoftDraft }
  | { readonly kind: 'circular-pattern'; readonly data: CircularPatternDraft }
  | { readonly kind: 'mirror-body'; readonly data: MirrorBodyDraft }
  | { readonly kind: 'direct-edit'; readonly data: DirectEditDraft };

export type SolidExtraFeature =
  | ShellFeature
  | DraftFeature
  | SweepFeature
  | LoftFeature
  | CircularPatternFeature
  | MirrorBodyFeature
  | DirectEditFeature;

function draftFromPatternMirrorOrDirect(
  doc: ProjectDocument,
  built: RebuildResult | null,
  feature: CircularPatternFeature | MirrorBodyFeature | DirectEditFeature,
  reportStatus?: string,
): AnySolidToolsDraft {
  if (feature.kind === 'circular-pattern') {
    return {
      kind: 'circular-pattern',
      data: {
        editingFeatureId: feature.id,
        bodyId: feature.bodyId,
        axisKind: feature.axis.kind,
        baseAxis: feature.axis.kind === 'base' ? feature.axis.axis : 'z',
        axisId: feature.axis.kind === 'axis-node' ? feature.axis.axisId : '',
        count: feature.count,
        totalAngleDeg: feature.totalAngleDeg,
        result: feature.result,
      },
    };
  }
  if (feature.kind === 'mirror-body') {
    return {
      kind: 'mirror-body',
      data: {
        editingFeatureId: feature.id,
        bodyId: feature.bodyId,
        planeKind: feature.plane.kind,
        basePlane: feature.plane.kind === 'base' ? feature.plane.plane : 'YZ',
        planeId: feature.plane.kind === 'plane-node' ? feature.plane.planeId : '',
        result: feature.result,
      },
    };
  }
  const planeOk = resolveFacePlane(doc, built, feature.face) !== null;
  const broken = reportStatus === 'warning' || reportStatus === 'failed' || !planeOk;
  return {
    kind: 'direct-edit',
    data: {
      editingFeatureId: feature.id,
      bodyId: feature.bodyId,
      mode: feature.mode,
      face: feature.face,
      faceLabel: broken ? 'Missing face' : `${feature.face.role} (${feature.face.featureId})`,
      distanceMm: feature.distanceMm,
      deltaMm: feature.deltaMm ?? { x: 0, y: 0, z: 0 },
      broken,
    },
  };
}

/** Converts an existing solid-tools feature back into an editable panel draft. */
export function solidToolDraftFromFeature(
  doc: ProjectDocument,
  built: RebuildResult | null,
  feature: SolidExtraFeature,
  reportStatus?: string,
): AnySolidToolsDraft {
  if (feature.kind === 'shell') {
    return {
      kind: 'shell',
      data: {
        editingFeatureId: feature.id,
        bodyId: feature.bodyId,
        thicknessMm: feature.thicknessMm,
        direction: feature.direction,
        openFaces: feature.openFaces,
        faceLabel:
          feature.openFaces.length > 0 ? `${String(feature.openFaces.length)} face(s)` : 'Closed',
      },
    };
  }
  if (feature.kind === 'draft') {
    return {
      kind: 'draft',
      data: {
        editingFeatureId: feature.id,
        bodyId: feature.bodyId,
        angleDeg: feature.angleDeg,
        neutralPlane: feature.neutralPlane,
        pullSign: feature.pullSign ?? 1,
        faces: feature.faces,
        faceLabel:
          feature.faces.length > 0
            ? `${String(feature.faces.length)} face(s)`
            : 'Side walls (auto)',
      },
    };
  }
  if (feature.kind === 'sweep') {
    return {
      kind: 'sweep',
      data: {
        editingFeatureId: feature.id,
        profileSketchId: feature.profileSketchId,
        pathSketchId: feature.pathSketchId,
        operation: feature.operation,
        targetBodyIds: feature.targetBodyIds ?? [],
      },
    };
  }
  if (feature.kind === 'loft') {
    const profileIds = [...feature.profileSketchIds];
    return {
      kind: 'loft',
      data: {
        editingFeatureId: feature.id,
        sketchAId: profileIds[0] ?? '',
        sketchBId: profileIds[1] ?? '',
        profileSketchIds: profileIds,
        ruled: feature.ruled,
        operation: feature.operation,
        targetBodyIds: feature.targetBodyIds ?? [],
      },
    };
  }
  return draftFromPatternMirrorOrDirect(doc, built, feature, reportStatus);
}

/** Validates any active solid-tools draft; returns null when ready to apply. */
export function validateAnySolidToolsDraft(draft: AnySolidToolsDraft): string | null {
  if (draft.kind === 'shell') return validateShellDraft(draft.data);
  if (draft.kind === 'draft') return validateDraftTool(draft.data);
  if (draft.kind === 'sweep') return validateSweepDraft(draft.data);
  if (draft.kind === 'loft') return validateLoftDraft(draft.data);
  if (draft.kind === 'circular-pattern') return validateCircularPatternDraft(draft.data);
  if (draft.kind === 'mirror-body') return draft.data.bodyId ? null : 'Select a body to mirror.';
  return validateDirectEditDraft(draft.data);
}

function nextFeatureName(features: readonly Feature[], prefix: string): string {
  let n = 1;
  while (features.some((f) => f.name === `${prefix} ${String(n)}`)) n += 1;
  return `${prefix} ${String(n)}`;
}

function buildPatternMirrorOrDirectFeature(
  id: NodeId,
  features: readonly Feature[],
  draft: Extract<
    AnySolidToolsDraft,
    { readonly kind: 'circular-pattern' | 'mirror-body' | 'direct-edit' }
  >,
): SolidExtraFeature | null {
  if (draft.kind === 'circular-pattern') {
    return {
      id,
      kind: 'circular-pattern',
      name: nextFeatureName(features, 'Circular pattern'),
      suppressed: false,
      bodyId: draft.data.bodyId,
      axis:
        draft.data.axisKind === 'axis-node' && draft.data.axisId
          ? { kind: 'axis-node', axisId: draft.data.axisId }
          : { kind: 'base', axis: draft.data.baseAxis },
      count: draft.data.count,
      totalAngleDeg: draft.data.totalAngleDeg,
      result: draft.data.result,
    };
  }
  if (draft.kind === 'mirror-body') {
    return {
      id,
      kind: 'mirror-body',
      name: nextFeatureName(features, 'Mirror body'),
      suppressed: false,
      bodyId: draft.data.bodyId,
      plane:
        draft.data.planeKind === 'plane-node' && draft.data.planeId
          ? { kind: 'plane-node', planeId: draft.data.planeId }
          : { kind: 'base', plane: draft.data.basePlane },
      result: draft.data.result,
    };
  }
  if (!draft.data.face) return null;
  return {
    id,
    kind: 'direct-edit',
    name:
      draft.data.mode === 'move-face'
        ? nextFeatureName(features, 'Move face')
        : nextFeatureName(features, 'Push/Pull'),
    suppressed: false,
    bodyId: draft.data.bodyId,
    mode: draft.data.mode,
    face: draft.data.face,
    distanceMm: draft.data.distanceMm,
    deltaMm: draft.data.deltaMm,
  };
}

/** Materializes a `SolidExtraFeature` record from an active solid-tools draft. */
export function buildSolidExtraFeature(
  id: NodeId,
  features: readonly Feature[],
  draft: AnySolidToolsDraft,
): SolidExtraFeature | null {
  if (draft.kind === 'shell') {
    return {
      id,
      kind: 'shell',
      name: nextFeatureName(features, 'Shell'),
      suppressed: false,
      bodyId: draft.data.bodyId,
      thicknessMm: draft.data.thicknessMm,
      direction: draft.data.direction,
      openFaces: [...draft.data.openFaces],
    };
  }
  if (draft.kind === 'draft') {
    return {
      id,
      kind: 'draft',
      name: nextFeatureName(features, 'Draft'),
      suppressed: false,
      bodyId: draft.data.bodyId,
      angleDeg: draft.data.angleDeg,
      neutralPlane: draft.data.neutralPlane,
      pullSign: draft.data.pullSign,
      faces: [...draft.data.faces],
    };
  }
  if (draft.kind === 'sweep') {
    return {
      id,
      kind: 'sweep',
      name: nextFeatureName(features, 'Sweep'),
      suppressed: false,
      profileSketchId: draft.data.profileSketchId,
      pathSketchId: draft.data.pathSketchId,
      operation: draft.data.operation,
      ...(draft.data.targetBodyIds.length > 0
        ? { targetBodyIds: [...draft.data.targetBodyIds] }
        : {}),
    };
  }
  if (draft.kind === 'loft') {
    return {
      id,
      kind: 'loft',
      name: nextFeatureName(features, 'Loft'),
      suppressed: false,
      profileSketchIds: [...resolveLoftProfileIds(draft.data)],
      ruled: draft.data.ruled,
      operation: draft.data.operation,
      ...(draft.data.targetBodyIds.length > 0
        ? { targetBodyIds: [...draft.data.targetBodyIds] }
        : {}),
    };
  }
  return buildPatternMirrorOrDirectFeature(id, features, draft);
}
