import { isFeatureEnabled } from '@3da/core';
import type {
  CircularPatternFeature,
  DirectEditFeature,
  DraftFeature,
  FacePlaneSource,
  Feature,
  LoftFeature,
  MirrorBodyFeature,
  NodeId,
  ProjectDocument,
  ShellFeature,
  SweepFeature,
} from '@3da/core';
import type { RebuildResult } from '@3da/kernel';
import type { ModelSelectionRef } from '@3da/render';
import {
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
  type SelectOptionItem,
  type ShellDraft,
  type SolidExtraToolKind,
  type SweepDraft,
} from '../../../features/solid-tools-plus/src/solidToolsMath';
import { resolveFacePlane } from '../../../features/sketch-on-face/src/index';
import type { BodyMeshView } from '../model/rebuildController';
import { resolveSelectedPartSketchId } from '../model/partSketchInput';
import { resolveSplitFacePick } from '../split/splitSessionHelpers';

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

export function listSolidBodyOptions(
  doc: ProjectDocument,
  meshes: readonly BodyMeshView[],
): readonly SelectOptionItem[] {
  const seen = new Set<string>();
  const out: SelectOptionItem[] = [];
  for (const mesh of meshes) {
    const id = mesh.featureId ?? mesh.handleId;
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const bodyNode = Object.values(doc.nodes).find(
      (n) => n.kind === 'body' && n.sourceFeatureId === id,
    );
    const featName = bodyNode?.name ?? id;
    out.push({ id, label: featName });
  }
  return out;
}

export function listSketchSelectOptions(doc: ProjectDocument): readonly SelectOptionItem[] {
  const comp = doc.nodes[doc.activeComponentId];
  if (comp?.kind !== 'component') return [];
  const out: SelectOptionItem[] = [];
  for (const id of comp.childIds) {
    const node = doc.nodes[id];
    if (node?.kind === 'sketch') out.push({ id: node.id, label: node.name });
  }
  return out;
}

export function listUserPlaneOptions(doc: ProjectDocument): readonly SelectOptionItem[] {
  return Object.values(doc.nodes)
    .filter(
      (n) => n.kind === 'plane' && n.parentId === doc.activeComponentId && n.source.kind !== 'base',
    )
    .map((n) => ({ id: n.id, label: n.name }));
}

export function listAllDraftPlaneOptions(doc: ProjectDocument): readonly SelectOptionItem[] {
  return [
    { id: 'XY', label: 'XY plane' },
    { id: 'XZ', label: 'XZ plane' },
    { id: 'YZ', label: 'YZ plane' },
    ...listUserPlaneOptions(doc),
  ];
}

export function listUserAxisOptions(doc: ProjectDocument): readonly SelectOptionItem[] {
  return Object.values(doc.nodes)
    .filter((n) => n.kind === 'axis' && n.parentId === doc.activeComponentId)
    .map((n) => ({ id: n.id, label: n.name }));
}

export function resolvePickedFaceForTool(
  doc: ProjectDocument,
  lastRebuild: RebuildResult | null,
  meshes: readonly BodyMeshView[],
  selectedSolids: readonly ModelSelectionRef[],
): { readonly bodyId: NodeId; readonly face: FacePlaneSource; readonly faceLabel: string } | null {
  for (const hit of selectedSolids) {
    const picked = resolveSplitFacePick(doc, lastRebuild, meshes, hit);
    if (picked.status === 'ok') {
      const solid = meshes.find((m) => m.handleId === hit.handleId);
      const bodyId = solid?.featureId ?? solid?.handleId ?? picked.face.featureId;
      return { bodyId, face: picked.face, faceLabel: picked.faceLabel };
    }
  }
  return null;
}

function defaultBodyId(
  bodies: readonly SelectOptionItem[],
  meshes: readonly BodyMeshView[],
  selectedSolids: readonly ModelSelectionRef[],
): NodeId {
  for (const sel of selectedSolids) {
    const m = meshes.find((item) => item.handleId === sel.handleId);
    const id = m?.featureId ?? m?.handleId;
    if (id && bodies.some((b) => b.id === id)) return id;
  }
  return bodies[bodies.length - 1]?.id ?? '';
}

function initialSolidExtraDraftPartB(
  kind: 'loft' | 'circular-pattern' | 'mirror-body' | 'direct-edit',
  deps: {
    readonly doc: ProjectDocument;
    readonly sketches: readonly SelectOptionItem[];
    readonly bodyId: NodeId;
    readonly facePick: ReturnType<typeof resolvePickedFaceForTool>;
  },
): AnySolidToolsDraft {
  const { doc, sketches, bodyId, facePick } = deps;
  if (kind === 'loft') {
    return {
      kind,
      data: {
        sketchAId: sketches[0]?.id ?? '',
        sketchBId: sketches[1]?.id ?? '',
        ruled: false,
        operation: 'new-body',
        targetBodyIds: bodyId ? [bodyId] : [],
      },
    };
  }
  if (kind === 'circular-pattern') {
    return {
      kind,
      data: {
        bodyId,
        axisKind: 'base',
        baseAxis: 'z',
        axisId: listUserAxisOptions(doc)[0]?.id ?? '',
        count: 4,
        totalAngleDeg: 360,
        result: 'new-bodies',
      },
    };
  }
  if (kind === 'mirror-body') {
    return {
      kind,
      data: {
        bodyId,
        planeKind: 'base',
        basePlane: 'YZ',
        planeId: listUserPlaneOptions(doc)[0]?.id ?? '',
        result: 'new-body',
      },
    };
  }
  return {
    kind: 'direct-edit',
    data: {
      bodyId: facePick?.bodyId ?? bodyId,
      mode: 'push-pull',
      face: facePick?.face ?? null,
      faceLabel: facePick ? facePick.faceLabel : 'Tap a planar face…',
      distanceMm: 5,
      deltaMm: { x: 0, y: 0, z: 5 },
      broken: false,
    },
  };
}

export function createInitialSolidToolDraft(deps: {
  readonly kind: SolidExtraToolKind;
  readonly doc: ProjectDocument;
  readonly built: RebuildResult | null;
  readonly meshes: readonly BodyMeshView[];
  readonly selectedSolids: readonly ModelSelectionRef[];
}): AnySolidToolsDraft {
  const { kind, doc, built, meshes, selectedSolids } = deps;
  const bodies = listSolidBodyOptions(doc, meshes);
  const bodyId = defaultBodyId(bodies, meshes, selectedSolids);
  const facePick = resolvePickedFaceForTool(doc, built, meshes, selectedSolids);
  const rawSketches = listSketchSelectOptions(doc);
  const selectedSketchId = isFeatureEnabled('partSketchInputs')
    ? resolveSelectedPartSketchId({ doc, selectedSolids })
    : null;
  const sketches = selectedSketchId
    ? [
        ...rawSketches.filter((s) => s.id === selectedSketchId),
        ...rawSketches.filter((s) => s.id !== selectedSketchId),
      ]
    : rawSketches;
  if (kind === 'shell') {
    return {
      kind,
      data: {
        bodyId: facePick?.bodyId ?? bodyId,
        thicknessMm: 2,
        direction: 'inside',
        openFaces: facePick ? [facePick.face] : [],
        faceLabel: facePick ? facePick.faceLabel : 'Closed (or tap face)',
      },
    };
  }
  if (kind === 'draft') {
    return {
      kind,
      data: {
        bodyId: facePick?.bodyId ?? bodyId,
        angleDeg: 5,
        neutralPlane: 'XY',
        pullSign: 1,
        faces: facePick ? [facePick.face] : [],
        faceLabel: facePick ? facePick.faceLabel : 'Side walls (auto)',
      },
    };
  }
  if (kind === 'sweep') {
    return {
      kind,
      data: {
        profileSketchId: sketches[0]?.id ?? '',
        pathSketchId: sketches[1]?.id ?? '',
        operation: 'new-body',
        targetBodyIds: bodyId ? [bodyId] : [],
      },
    };
  }
  return initialSolidExtraDraftPartB(kind, { doc, sketches, bodyId, facePick });
}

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
    return {
      kind: 'loft',
      data: {
        editingFeatureId: feature.id,
        sketchAId: feature.profileSketchIds[0] ?? '',
        sketchBId: feature.profileSketchIds[1] ?? '',
        ruled: feature.ruled,
        operation: feature.operation,
        targetBodyIds: feature.targetBodyIds ?? [],
      },
    };
  }
  return draftFromPatternMirrorOrDirect(doc, built, feature, reportStatus);
}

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
      profileSketchIds: [draft.data.sketchAId, draft.data.sketchBId],
      ruled: draft.data.ruled,
      operation: draft.data.operation,
      ...(draft.data.targetBodyIds.length > 0
        ? { targetBodyIds: [...draft.data.targetBodyIds] }
        : {}),
    };
  }
  return buildPatternMirrorOrDirectFeature(id, features, draft);
}
