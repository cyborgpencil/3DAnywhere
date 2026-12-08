import type { RevolveFeature } from '@3da/core';
import type {
  KernelFaceInfo,
  KernelHandleId,
  KernelProfile2D,
  KernelShapeSummary,
  KernelTaggedFace,
} from '../protocol/types';
import { expectedRevolveCandidates, extractTaggedFaces } from '../rebuild/faceTagging';
import {
  computeRevolveBoundingBox,
  resolveRevolveAxis3D,
  resolveRevolveSweep,
} from '../rebuild/revolveMath';
import { runVolumeCheck, type FeatureShapeState } from './featureShapes';
import { computeBooleanBox } from './geometry';

type ResolveTargetFn = (
  targetBodyIds: readonly string[],
  featureId: string,
  opLabel: string,
  builtShapes: readonly KernelShapeSummary[],
  liveShapes: ReadonlyMap<KernelHandleId, KernelShapeSummary>,
) => KernelShapeSummary;

function buildFakeRevolveBoolean(args: {
  readonly feature: RevolveFeature;
  readonly handleId: KernelHandleId;
  readonly volumeMm3: number;
  readonly boundingBoxMm: KernelShapeSummary['boundingBoxMm'];
  readonly faces: readonly KernelFaceInfo[];
  readonly edgeCount: number;
  readonly builtShapes: readonly KernelShapeSummary[];
  readonly state: FeatureShapeState;
  readonly resolveTarget: ResolveTargetFn;
}): {
  readonly shape: KernelShapeSummary;
  readonly taggedFaces?: readonly KernelTaggedFace[] | undefined;
} {
  const { feature, handleId, volumeMm3, boundingBoxMm, faces, edgeCount } = args;
  const opLabel =
    feature.operation === 'join'
      ? 'Revolve Join'
      : feature.operation === 'intersect'
        ? 'Revolve Intersect'
        : 'Revolve Cut';
  const target = args.resolveTarget(
    feature.targetBodyIds ?? [],
    feature.id,
    opLabel,
    args.builtShapes,
    args.state.shapes,
  );
  const toolSummary: KernelShapeSummary = {
    handleId: `${handleId}-tool`,
    featureId: feature.id,
    volumeMm3,
    boundingBoxMm,
    faceCount: faces.length,
    edgeCount,
  };
  const booleanOp =
    feature.operation === 'join'
      ? 'union'
      : feature.operation === 'intersect'
        ? 'intersect'
        : 'cut';
  const combined = computeBooleanBox(booleanOp, target, toolSummary);
  runVolumeCheck(
    args.state.volumeCheck,
    {
      op: 'boolean',
      booleanOp,
      featureId: feature.id,
      volumeBeforeMm3: target.volumeMm3,
      volumeAfterMm3: combined.volumeMm3,
    },
    feature.id,
  );
  return {
    shape: {
      handleId,
      featureId: feature.id,
      volumeMm3: combined.volumeMm3,
      boundingBoxMm: combined.boundingBoxMm,
      faceCount: target.faceCount + faces.length,
      edgeCount: target.edgeCount + edgeCount,
      faces: [...(target.faces ?? []), ...faces],
    },
    taggedFaces: extractTaggedFaces(faces),
  };
}

export function buildFakeRevolveShape(
  feature: RevolveFeature,
  profile: KernelProfile2D,
  handleId: KernelHandleId,
  builtShapes: readonly KernelShapeSummary[],
  state: FeatureShapeState,
  resolveTarget: ResolveTargetFn,
): {
  readonly shape: KernelShapeSummary;
  readonly taggedFaces?: readonly KernelTaggedFace[] | undefined;
} {
  const axis = resolveRevolveAxis3D(feature, profile);
  const sweep = resolveRevolveSweep(feature);
  const volumeMm3 =
    (sweep.totalSweepDeg / 360) * 2 * Math.PI * axis.centroidRadiusMm * axis.areaMm2;
  const boundingBoxMm = computeRevolveBoundingBox(profile, axis, sweep);
  const capCandidates = expectedRevolveCandidates(feature, profile, feature.operation === 'cut');
  const faces: KernelFaceInfo[] = [
    ...capCandidates.map((c, idx) => ({
      faceId: idx,
      role: c.role,
      planar: true,
      plane: c.plane,
    })),
    { faceId: capCandidates.length, planar: false },
  ];
  const edgeCount = sweep.isFull ? 4 : 6;
  if (feature.operation === 'new-body') {
    runVolumeCheck(
      state.volumeCheck,
      {
        op: 'revolve',
        featureId: feature.id,
        volumeBeforeMm3: 0,
        volumeAfterMm3: volumeMm3,
      },
      feature.id,
    );
    return {
      shape: {
        handleId,
        featureId: feature.id,
        volumeMm3,
        boundingBoxMm,
        faceCount: faces.length,
        edgeCount,
        faces,
      },
      taggedFaces: extractTaggedFaces(faces),
    };
  }
  return buildFakeRevolveBoolean({
    feature,
    handleId,
    volumeMm3,
    boundingBoxMm,
    faces,
    edgeCount,
    builtShapes,
    state,
    resolveTarget,
  });
}
