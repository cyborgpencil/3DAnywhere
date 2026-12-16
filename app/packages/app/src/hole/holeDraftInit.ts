import {
  type FacePlaneSource,
  type HoleFeature,
  type NodeId,
  type ProjectDocument,
} from '@3da/core';
import type { RebuildResult } from '@3da/kernel';
import type { ModelSelectionRef, WorldSolidMesh } from '@3da/render';
import { HOLE_DEFAULTS } from '../../../features/hole/src/manifest';
import {
  computeSensibleHoleOffsetMm,
  type HoleDraft,
  type HoleFacePlane,
} from '../../../features/hole/src/index';
import {
  collectHistoryTaggedFaces,
  evaluateSelectedFaceForSketch,
  formatFaceRoleLabel,
  resolveFacePlane,
} from '../../../features/sketch-on-face/src/index';
import { extractHoleSketchPoints, resolveSelectedPartSketchId } from '../model/partSketchInput';
import type { BodyMeshView } from '../model/rebuildController';
import { estimateFaceSpan2DMm } from './holeFaceReferencePick';

function findFeatureNameInDoc(doc: ProjectDocument, featureId: NodeId): string | undefined {
  for (const node of Object.values(doc.nodes)) {
    if (node.kind !== 'component') continue;
    const found = node.features.find((f) => f.id === featureId);
    if (found) return found.name;
  }
  return undefined;
}

function findFallbackBodyFaceForHole(
  doc: ProjectDocument,
  lastRebuild: RebuildResult | null,
  meshes: readonly BodyMeshView[],
): {
  readonly face: FacePlaneSource;
  readonly targetBodyId: NodeId;
  readonly faceLabel: string;
  readonly facePlane: HoleFacePlane;
} | null {
  for (const mesh of meshes) {
    const featureId = mesh.featureId ?? mesh.handleId;
    const tagged = collectHistoryTaggedFaces(doc, lastRebuild, featureId);
    const featureName = findFeatureNameInDoc(doc, featureId) ?? 'Body';
    let best: {
      readonly face: FacePlaneSource;
      readonly targetBodyId: NodeId;
      readonly faceLabel: string;
      readonly facePlane: HoleFacePlane;
      readonly zScore: number;
    } | null = null;
    for (const face of tagged) {
      const plane = resolveFacePlane(doc, lastRebuild, {
        kind: 'face',
        featureId,
        role: face.role,
      });
      if (!plane) continue;
      const zScore = plane.normal.z > 0.5 ? plane.originMm.z + 1000 : plane.originMm.z;
      if (!best || zScore > best.zScore) {
        best = {
          face: { kind: 'face', featureId, role: face.role },
          targetBodyId: featureId,
          faceLabel: formatFaceRoleLabel(face.role, featureName, plane),
          facePlane: plane,
          zScore,
        };
      }
    }
    if (best) return best;
  }
  return null;
}

export function createInitialHoleDraft(deps: {
  readonly doc: ProjectDocument;
  readonly lastRebuild: RebuildResult | null;
  readonly meshes: readonly BodyMeshView[];
  readonly solids: readonly WorldSolidMesh[];
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly pickedSketchIds?: ReadonlySet<string> | undefined;
}): HoleDraft {
  const evalFace = evaluateSelectedFaceForSketch({
    doc: deps.doc,
    built: deps.lastRebuild,
    solids: deps.meshes,
    selectedSolids: deps.selectedSolids,
  });
  const selectedSketchId = resolveSelectedPartSketchId({
    doc: deps.doc,
    selectedSolids: deps.selectedSolids,
    pickedSketchIds: deps.pickedSketchIds,
  });
  const sel = deps.selectedSolids[0];
  const solid = sel ? deps.solids.find((s) => s.handleId === sel.handleId) : undefined;
  const fallbackFace =
    !evalFace.ok && selectedSketchId
      ? findFallbackBodyFaceForHole(deps.doc, deps.lastRebuild, deps.meshes)
      : null;
  const face = evalFace.ok
    ? { kind: 'face' as const, featureId: evalFace.featureId, role: evalFace.role }
    : (fallbackFace?.face ?? null);
  const facePlane = evalFace.ok ? evalFace.plane : (fallbackFace?.facePlane ?? null);
  const targetBodyId = evalFace.ok
    ? (solid?.featureId ?? evalFace.featureId)
    : (fallbackFace?.targetBodyId ?? null);
  const faceLabel = evalFace.ok ? evalFace.label : (fallbackFace?.faceLabel ?? '');
  const sketchPoints =
    selectedSketchId && facePlane
      ? extractHoleSketchPoints(deps.doc, selectedSketchId, facePlane)
      : [];
  const faceSpanMm = estimateFaceSpan2DMm(deps.meshes, targetBodyId, facePlane);
  const sensibleOffsetMm = computeSensibleHoleOffsetMm(HOLE_DEFAULTS.diameterMm, faceSpanMm);
  return {
    face,
    targetBodyId,
    faceLabel,
    facePlane,
    pointsMm: sketchPoints,
    consumedSketchId: selectedSketchId,
    holeType: HOLE_DEFAULTS.holeType,
    diameterMm: HOLE_DEFAULTS.diameterMm,
    depthMode: HOLE_DEFAULTS.depthMode,
    distanceDepthMm: HOLE_DEFAULTS.distanceDepthMm,
    counterboreDiameterMm: HOLE_DEFAULTS.counterboreDiameterMm,
    counterboreDepthMm: HOLE_DEFAULTS.counterboreDepthMm,
    countersinkDiameterMm: HOLE_DEFAULTS.countersinkDiameterMm,
    countersinkAngleDeg: HOLE_DEFAULTS.countersinkAngleDeg,
    reference: null,
    referencePicking: false,
    referenceOffsetMm: sensibleOffsetMm,
    referenceOffsetYMm: 0,
    referenceOffsetEdited: false,
    holeCount: Math.max(1, sketchPoints.length),
    holeSpacingMm: 15,
    spacingDirection2d: { x: 1, y: 0 },
    faceSpanMm,
  };
}

export function draftFromExistingHole(
  doc: ProjectDocument,
  lastRebuild: RebuildResult | null,
  feature: HoleFeature,
): HoleDraft {
  const plane = resolveFacePlane(doc, lastRebuild, feature.face) ?? feature.facePlane ?? null;
  const featureName = findFeatureNameInDoc(doc, feature.face.featureId) ?? 'Feature';
  const label = formatFaceRoleLabel(feature.face.role, featureName, plane ?? undefined);
  const p0 = feature.pointsMm[0];
  const p1 = feature.pointsMm[1];
  const dist = p0 && p1 ? Math.hypot(p1.x - p0.x, p1.y - p0.y) : 15;
  const dir =
    p0 && p1 && dist > 1e-6 ? { x: (p1.x - p0.x) / dist, y: (p1.y - p0.y) / dist } : { x: 1, y: 0 };
  return {
    face: feature.face,
    targetBodyId: feature.targetBodyId ?? feature.face.featureId,
    faceLabel: label,
    facePlane: plane,
    directFacePlane: feature.facePlane ?? null,
    pointsMm: feature.pointsMm.map((pt) => ({ ...pt })),
    holeType: feature.holeType,
    diameterMm: feature.diameterMm,
    depthMode: feature.depth === 'through' ? 'through' : 'distance',
    distanceDepthMm:
      typeof feature.depth === 'number' ? feature.depth : HOLE_DEFAULTS.distanceDepthMm,
    counterboreDiameterMm: feature.counterboreDiameterMm ?? HOLE_DEFAULTS.counterboreDiameterMm,
    counterboreDepthMm: feature.counterboreDepthMm ?? HOLE_DEFAULTS.counterboreDepthMm,
    countersinkDiameterMm: feature.countersinkDiameterMm ?? HOLE_DEFAULTS.countersinkDiameterMm,
    countersinkAngleDeg: feature.countersinkAngleDeg ?? HOLE_DEFAULTS.countersinkAngleDeg,
    ...(feature.threadSpec
      ? {
          thread: {
            system: feature.threadSpec.system,
            sizeLabel: feature.threadSpec.sizeLabel,
            threadSeries: feature.threadSpec.threadSeries ?? 'coarse',
            customMajorDiaMm: feature.threadSpec.majorDiaMm,
            customPitchMm: feature.threadSpec.pitchMm,
            starts: feature.threadSpec.starts,
            leftHand: feature.threadSpec.leftHand,
            flankAngleDeg: feature.threadSpec.flankAngleDeg,
            crestFlatMm: feature.threadSpec.crestFlatMm,
            rootFlatMm: feature.threadSpec.rootFlatMm,
            fitPreset: feature.threadSpec.fitPreset,
            radialClearanceMm: feature.threadSpec.radialClearanceMm,
            matesWithMetal: feature.threadSpec.matesWithMetal,
            crestTruncationMm: feature.threadSpec.crestTruncationMm,
            rootClearanceMm: feature.threadSpec.rootClearanceMm,
            firstTurnChamfer: feature.threadSpec.firstTurnChamfer,
            entryMode: feature.threadSpec.entryMode,
            cylinderAxis: feature.threadSpec.cylinderAxis ?? null,
            resolvedSpec: feature.threadSpec,
          },
        }
      : {}),
    reference: null,
    referencePicking: false,
    referenceOffsetMm: computeSensibleHoleOffsetMm(feature.diameterMm),
    referenceOffsetYMm: 0,
    referenceOffsetEdited: false,
    holeCount: Math.max(1, feature.pointsMm.length),
    holeSpacingMm: Math.round(dist * 1000) / 1000 || 15,
    spacingDirection2d: dir,
  };
}
