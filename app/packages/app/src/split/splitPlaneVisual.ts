import {
  baseSplitPlaneBasis,
  computeBodyMidpointOffsetMm,
  computeSplitPlaneFrame,
  faceSplitPlaneBasis,
  projectPointOntoPlane,
  type ProjectDocument,
  type SplitPlaneBasis,
  type Vec3Mm,
} from '@3da/core';
import type { BoundingBoxMm, RebuildResult } from '@3da/kernel';
import type { WorldPlanePreview } from '@3da/render';
import { resolveFacePlane } from '../../../features/sketch-on-face/src/index';
import type { SplitBodyOption, SplitDraft } from '../../../features/split/src/index';

export type SplittableBodyWithBox = SplitBodyOption & {
  readonly boundingBoxMm: BoundingBoxMm;
};

export type SplitPlaneVisual = {
  readonly base: SplitPlaneBasis;
  readonly moved: SplitPlaneBasis;
  readonly centerMm: Vec3Mm;
  readonly planeSizeMm: number;
  readonly midpointOffsetMm: number;
  readonly previewPlanes: readonly WorldPlanePreview[];
};

function resolveBasePlane(
  doc: ProjectDocument,
  lastRebuild: RebuildResult | null,
  draft: SplitDraft,
): SplitPlaneBasis | null {
  if (draft.toolKind === 'plane') return baseSplitPlaneBasis(draft.plane);
  if (draft.toolKind !== 'face' || !draft.face) return null;
  const resolved = resolveFacePlane(doc, lastRebuild, draft.face);
  return resolved ? faceSplitPlaneBasis(resolved) : null;
}

/** Computes the translucent cutting plane preview and 3D gizmo basis for Face / Axis Split. */
export function resolveSplitPlaneVisual(args: {
  readonly doc: ProjectDocument;
  readonly lastRebuild: RebuildResult | null;
  readonly bodies: readonly SplittableBodyWithBox[];
  readonly draft: SplitDraft | null;
  readonly previewOk: boolean;
}): SplitPlaneVisual | null {
  const { doc, lastRebuild, bodies, draft, previewOk } = args;
  if (!draft) return null;
  const base = resolveBasePlane(doc, lastRebuild, draft);
  if (!base) return null;

  const moved = computeSplitPlaneFrame(base, draft.offsetMm, draft.tiltUDeg, draft.tiltVDeg);
  const target = bodies.find((b) => b.id === draft.bodyId) ?? null;
  let bodyCenter: Vec3Mm = moved.originMm;
  let bodyDiagMm = 40;
  let midpointOffsetMm = 0;
  if (target) {
    const { min, max } = target.boundingBoxMm;
    bodyCenter = {
      x: (min.x + max.x) * 0.5,
      y: (min.y + max.y) * 0.5,
      z: (min.z + max.z) * 0.5,
    };
    bodyDiagMm = Math.max(10, Math.hypot(max.x - min.x, max.y - min.y, max.z - min.z));
    midpointOffsetMm = computeBodyMidpointOffsetMm(target.boundingBoxMm, base);
  }

  const centerMm =
    draft.toolKind === 'face'
      ? moved.originMm
      : projectPointOntoPlane(bodyCenter, moved.originMm, moved.normal);
  const planeSizeMm = Math.max(40, Math.min(280, bodyDiagMm * 1.45));

  const previewPlanes: WorldPlanePreview[] = [];
  if (
    draft.toolKind === 'face' &&
    (Math.abs(draft.offsetMm) > 0.05 ||
      Math.abs(draft.tiltUDeg) > 0.1 ||
      Math.abs(draft.tiltVDeg) > 0.1)
  ) {
    previewPlanes.push({
      id: 'split-face-origin-ghost',
      frame: {
        origin: base.originMm,
        normal: base.normal,
        xAxis: base.xAxis,
        yAxis: base.yAxis,
      },
      ghost: true,
      sizeMm: planeSizeMm * 0.85,
      fillOpacity: 0.08,
    });
  }
  previewPlanes.push({
    id: 'split-plane-active',
    frame: {
      origin: centerMm,
      normal: moved.normal,
      xAxis: moved.xAxis,
      yAxis: moved.yAxis,
    },
    ghost: false,
    sizeMm: planeSizeMm,
    tintColor: previewOk ? 0x2ec4c6 : 0xff8a3d,
    fillOpacity: 0.24,
  });

  return { base, moved, centerMm, planeSizeMm, midpointOffsetMm, previewPlanes };
}
