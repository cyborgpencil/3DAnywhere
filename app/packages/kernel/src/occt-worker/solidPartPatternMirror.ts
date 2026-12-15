import { Compound, Plane } from 'replicad';
import type {
  BasePlaneName,
  CircularPatternFeature,
  MirrorBodyFeature,
  NodeId,
  Vec3,
  Vec3Mm,
} from '@3da/core';
import { KernelError } from '../api/types';
import type {
  KernelAxisFrame,
  KernelPlaneFrame,
  KernelShapeSummary,
  KernelTaggedFace,
} from '../protocol/types';
import { attachCarriedFacesAndEdges, rotateFaceInfosAroundAxis } from './solidFaceAttach';
import { requireShape, summarizeShape, type SolidSession } from './solidSession';

function asTuple(v: Vec3 | Vec3Mm): [number, number, number] {
  return [v.x, v.y, v.z];
}

/** Resolves a target body in `built` by `handleId` or `featureId`. */
export function resolvePartTarget(
  built: readonly KernelShapeSummary[],
  bodyId: NodeId,
  featureId: NodeId,
  label: string,
): { readonly index: number; readonly summary: KernelShapeSummary } {
  const index = built.findIndex((s) => s.handleId === bodyId || s.featureId === bodyId);
  const summary = index >= 0 ? built[index] : undefined;
  if (!summary) {
    throw new KernelError('not-found', `${label} target body "${bodyId}" not found.`, featureId);
  }
  return { index, summary };
}

/** Resolves a Plane reference (base name or construction plane frame). */
export function planeFromNameOrFrame(
  ref: NodeId,
  planes?: Readonly<Record<NodeId, KernelPlaneFrame>>,
): Plane | BasePlaneName {
  if (ref === 'XY' || ref === 'XZ' || ref === 'YZ') return ref;
  const frame = planes?.[ref];
  if (frame) {
    return new Plane(asTuple(frame.originMm), asTuple(frame.xAxis), asTuple(frame.normal));
  }
  return 'XY';
}

function resolveCircularAxisFrame(
  feature: CircularPatternFeature,
  axes?: Readonly<Record<NodeId, KernelAxisFrame>>,
): KernelAxisFrame {
  if (feature.axis.kind === 'axis-node') {
    return (
      axes?.[feature.axis.axisId] ?? {
        originMm: { x: 0, y: 0, z: 0 },
        direction: { x: 0, y: 0, z: 1 },
      }
    );
  }
  return {
    originMm: { x: 0, y: 0, z: 0 },
    direction:
      feature.axis.axis === 'x'
        ? { x: 1, y: 0, z: 0 }
        : feature.axis.axis === 'y'
          ? { x: 0, y: 1, z: 0 }
          : { x: 0, y: 0, z: 1 },
  };
}

/** Replays a CircularPatternFeature in OCCT, attaching carried faces and edges. */
export function applyCircularPattern(
  session: SolidSession,
  feature: CircularPatternFeature,
  built: KernelShapeSummary[],
  axes?: Readonly<Record<NodeId, KernelAxisFrame>>,
): readonly KernelShapeSummary[] {
  const { index, summary: target } = resolvePartTarget(
    built,
    feature.bodyId,
    feature.id,
    'Circular',
  );
  const source = requireShape(session, target.handleId, 'to circular-pattern');
  const axisFrame = resolveCircularAxisFrame(feature, axes);
  const stepDeg =
    feature.totalAngleDeg >= 360 - 1e-5
      ? 360 / feature.count
      : feature.totalAngleDeg / Math.max(1, feature.count - 1);
  if (feature.result === 'join') {
    let cur = source.clone();
    for (let i = 1; i < feature.count; i += 1) {
      const rot = source
        .clone()
        .rotate(stepDeg * i, asTuple(axisFrame.originMm), asTuple(axisFrame.direction));
      const fused = cur.fuse(rot);
      rot.delete();
      cur.delete();
      cur = fused;
    }
    if (cur instanceof Compound) {
      cur.delete();
      throw new KernelError(
        'invalid-input',
        'Circular pattern join bodies do not touch. Use New bodies instead.',
        feature.id,
      );
    }
    const rawSummary = summarizeShape(session, cur, target.featureId);
    const { summary } = attachCarriedFacesAndEdges({
      session,
      shape: cur,
      rawSummary,
      prevFaces: target.faces,
      ownerFeatureId: target.featureId ?? feature.id,
    });
    built[index] = summary;
    return [summary];
  }
  const out: KernelShapeSummary[] = [];
  for (let i = 1; i < feature.count; i += 1) {
    const angle = stepDeg * i;
    const rot = source
      .clone()
      .rotate(angle, asTuple(axisFrame.originMm), asTuple(axisFrame.direction));
    const copyId = `${feature.id}.${String(i)}`;
    const rawSummary = summarizeShape(session, rot, copyId);
    const { summary } = attachCarriedFacesAndEdges({
      session,
      shape: rot,
      rawSummary,
      candidateFaces: rotateFaceInfosAroundAxis(
        target.faces,
        axisFrame.originMm,
        axisFrame.direction,
        angle,
      ),
      ownerFeatureId: copyId,
    });
    built.push(summary);
    out.push(summary);
  }
  return out;
}

/** Replays a MirrorBodyFeature in OCCT, attaching carried/fallback faces and edges. */
export function applyMirrorBody(
  session: SolidSession,
  feature: MirrorBodyFeature,
  built: KernelShapeSummary[],
  planes?: Readonly<Record<NodeId, KernelPlaneFrame>>,
): { readonly summary: KernelShapeSummary; readonly taggedFaces: readonly KernelTaggedFace[] } {
  const { index, summary: target } = resolvePartTarget(built, feature.bodyId, feature.id, 'Mirror');
  const source = requireShape(session, target.handleId, 'to mirror');
  const planeArg: Plane | BasePlaneName =
    feature.plane.kind === 'base'
      ? feature.plane.plane
      : planeFromNameOrFrame(feature.plane.planeId, planes);
  const mirrored = source.clone().mirror(planeArg);
  if (feature.result === 'join') {
    const joined = source.clone().fuse(mirrored);
    mirrored.delete();
    if (joined instanceof Compound) {
      joined.delete();
      throw new KernelError('invalid-input', 'Mirror join bodies do not touch.', feature.id);
    }
    const rawSummary = summarizeShape(session, joined, target.featureId);
    const attached = attachCarriedFacesAndEdges({
      session,
      shape: joined,
      rawSummary,
      prevFaces: target.faces,
      ownerFeatureId: target.featureId ?? feature.id,
    });
    built[index] = attached.summary;
    return attached;
  }
  const rawSummary = summarizeShape(session, mirrored, feature.id);
  const attached = attachCarriedFacesAndEdges({
    session,
    shape: mirrored,
    rawSummary,
    ownerFeatureId: feature.id,
  });
  built.push(attached.summary);
  return attached;
}
