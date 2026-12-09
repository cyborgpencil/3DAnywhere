import {
  Compound,
  genericSweep,
  measureVolume,
  Plane,
  type FaceFinder,
  type Shape3D,
  type Sketch,
} from 'replicad';
import type {
  BasePlaneName,
  CircularPatternFeature,
  DraftFeature,
  LoftFeature,
  MirrorBodyFeature,
  NodeId,
  ShellFeature,
  SolidOpCombineMode,
  SweepFeature,
  Vec3,
  Vec3Mm,
} from '@3da/core';
import { DEFAULT_VOLUME_TOLERANCE_MM3, KernelError } from '../api/types';
import type {
  FeatureRebuildReport,
  KernelAxisFrame,
  KernelPlaneFrame,
  KernelProfile2D,
  KernelShapeSummary,
  KernelTaggedFace,
  RebuildRequest,
} from '../protocol/types';
import { extractTaggedFaces } from '../rebuild/faceTagging';
import { hashFeatureInput } from '../rebuild/helpers';
import { recordFeatureLineage } from '../rebuild/holeHelpers';
import { applySolidBridge } from './solidBridge';
import { applySolidDirectEdit } from './solidDirectEdit';
import { inspectShapeFaces } from './solidFaceTags';
import {
  drawingFromClosedContour,
  drawingFromOpenContour,
  profileLoops,
  resolvePlane,
} from './solidGeometry';
import { requireShape, summarizeShape, type SolidSession } from './solidSession';

export type PartExtraFeature =
  | ShellFeature
  | DraftFeature
  | SweepFeature
  | LoftFeature
  | CircularPatternFeature
  | MirrorBodyFeature;

function findBodyIndex(built: readonly KernelShapeSummary[], bodyId: NodeId): number {
  return built.findIndex((s) => s.handleId === bodyId || s.featureId === bodyId);
}

function resolveTarget(
  built: readonly KernelShapeSummary[],
  bodyId: NodeId,
  featureId: NodeId,
  label: string,
): { readonly index: number; readonly summary: KernelShapeSummary } {
  const index = findBodyIndex(built, bodyId);
  const summary = index >= 0 ? built[index] : undefined;
  if (!summary) {
    throw new KernelError('not-found', `${label} target body "${bodyId}" not found.`, featureId);
  }
  return { index, summary };
}

function asTuple(v: Vec3 | Vec3Mm): [number, number, number] {
  return [v.x, v.y, v.z];
}

function planeFromNameOrFrame(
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

function combineOp(
  session: SolidSession,
  built: KernelShapeSummary[],
  lineage: Map<NodeId, Set<NodeId>>,
  feature: {
    readonly id: NodeId;
    readonly operation: SolidOpCombineMode;
    readonly targetBodyIds?: readonly NodeId[] | undefined;
  },
  tool: Shape3D,
): { readonly summary: KernelShapeSummary; readonly taggedFaces: readonly KernelTaggedFace[] } {
  if (feature.operation === 'new-body' || built.length === 0) {
    if (measureVolume(tool) <= DEFAULT_VOLUME_TOLERANCE_MM3) {
      tool.delete();
      throw new KernelError('volume-check-failed', 'Operation produced empty volume.', feature.id);
    }
    const summary = summarizeShape(session, tool, feature.id);
    const taggedFaces = extractTaggedFaces(inspectShapeFaces(tool)) ?? [];
    recordFeatureLineage(lineage, feature.id, []);
    return { summary, taggedFaces };
  }
  const targetId = feature.targetBodyIds?.[0] ?? built[built.length - 1]?.featureId ?? '';
  const { index, summary: target } = resolveTarget(built, targetId, feature.id, feature.operation);
  const base = requireShape(session, target.handleId, `to combine (${feature.operation})`);
  let next: Shape3D;
  try {
    next = feature.operation === 'cut' ? base.cut(tool) : base.fuse(tool);
  } finally {
    tool.delete();
  }
  if (measureVolume(next) <= DEFAULT_VOLUME_TOLERANCE_MM3) {
    next.delete();
    throw new KernelError('volume-check-failed', 'Combine produced empty volume.', feature.id);
  }
  const summary = summarizeShape(session, next, target.featureId);
  built[index] = summary;
  const taggedFaces = extractTaggedFaces(inspectShapeFaces(next)) ?? [];
  recordFeatureLineage(lineage, feature.id, feature.targetBodyIds ?? []);
  return { summary, taggedFaces };
}

function resolveFacePoints(
  shape: Shape3D,
  refs: readonly { readonly featureId: NodeId; readonly role: string }[],
  featureFaces: ReadonlyMap<NodeId, readonly KernelTaggedFace[]>,
): readonly Vec3Mm[] {
  const pts: Vec3Mm[] = [];
  for (const ref of refs) {
    const m = featureFaces.get(ref.featureId)?.find((f) => f.role === ref.role);
    if (m) pts.push(m.plane.originMm);
  }
  if (pts.length > 0) return pts;
  const faces = shape.faces;
  let best: Vec3Mm | null = null;
  let bestZ = -Infinity;
  try {
    for (const f of faces) {
      const c = f.center;
      const tup = c.toTuple();
      c.delete();
      if (tup[2] > bestZ) {
        bestZ = tup[2];
        best = { x: tup[0], y: tup[1], z: tup[2] };
      }
    }
  } finally {
    for (const f of faces) f.delete();
  }
  return best ? [best] : [];
}

function pointMatchFilter(points: readonly Vec3Mm[]): (f: FaceFinder) => FaceFinder {
  const first = points[0];
  if (!first) return (f) => f;
  if (points.length === 1) return (f) => f.containsPoint(asTuple(first));
  return (f) => f.either(points.map((p) => (sub: FaceFinder) => sub.containsPoint(asTuple(p))));
}

function applyShell(
  session: SolidSession,
  feature: ShellFeature,
  built: KernelShapeSummary[],
  featureFaces: ReadonlyMap<NodeId, readonly KernelTaggedFace[]>,
): KernelShapeSummary {
  const { index, summary: target } = resolveTarget(built, feature.bodyId, feature.id, 'Shell');
  const source = requireShape(session, target.handleId, 'to shell');
  const openPts = resolveFacePoints(source, feature.openFaces, featureFaces);
  if (openPts.length === 0) {
    throw new KernelError('invalid-input', 'Pick at least one face to open for Shell.', feature.id);
  }
  const signed = feature.direction === 'outside' ? feature.thicknessMm : -feature.thicknessMm;
  const next = source.shell(signed, pointMatchFilter(openPts));
  if (measureVolume(next) <= DEFAULT_VOLUME_TOLERANCE_MM3) {
    next.delete();
    throw new KernelError('volume-check-failed', 'Shell wall exceeds solid thickness.', feature.id);
  }
  const summary = summarizeShape(session, next, target.featureId);
  built[index] = summary;
  return summary;
}

function applyDraft(
  session: SolidSession,
  feature: DraftFeature,
  built: KernelShapeSummary[],
  featureFaces: ReadonlyMap<NodeId, readonly KernelTaggedFace[]>,
  planes?: Readonly<Record<NodeId, KernelPlaneFrame>>,
): KernelShapeSummary {
  const { index, summary: target } = resolveTarget(built, feature.bodyId, feature.id, 'Draft');
  const source = requireShape(session, target.handleId, 'to draft');
  const neutral = planeFromNameOrFrame(feature.neutralPlane, planes);
  const angle = feature.angleDeg * (feature.pullSign ?? 1);
  const explicitPts = feature.faces
    .map((ref) => featureFaces.get(ref.featureId)?.find((f) => f.role === ref.role)?.plane.originMm)
    .filter((p): p is Vec3Mm => p !== undefined);
  const filterFn: (f: FaceFinder) => FaceFinder =
    explicitPts.length > 0
      ? pointMatchFilter(explicitPts)
      : (f) => f.not((sub) => sub.parallelTo(neutral));
  const next = source.draft(angle, filterFn, neutral);
  if (measureVolume(next) <= DEFAULT_VOLUME_TOLERANCE_MM3) {
    next.delete();
    throw new KernelError('volume-check-failed', 'Draft angle removed solid volume.', feature.id);
  }
  const summary = summarizeShape(session, next, target.featureId);
  built[index] = summary;
  return summary;
}

function applySweep(
  session: SolidSession,
  feature: SweepFeature,
  profiles: Readonly<Record<NodeId, KernelProfile2D>>,
  built: KernelShapeSummary[],
  lineage: Map<NodeId, Set<NodeId>>,
): { readonly summary: KernelShapeSummary; readonly taggedFaces: readonly KernelTaggedFace[] } {
  const prof = profiles[feature.profileSketchId];
  const pathProf = profiles[feature.pathSketchId];
  if (!prof || !pathProf) {
    throw new KernelError('not-found', 'Sweep profile or path sketch not found.', feature.id);
  }
  const profLoop = profileLoops(prof)[0];
  const pathContour = pathProf.openPolylinesMm?.[0] ?? pathProf.loopsMm?.[0];
  if (!profLoop || !pathContour) {
    throw new KernelError('invalid-input', 'Sweep needs a closed profile and a path.', feature.id);
  }
  const spineSketch = (
    pathProf.openPolylinesMm?.[0]
      ? drawingFromOpenContour(pathContour)
      : drawingFromClosedContour(pathContour)
  ).sketchOnPlane(resolvePlane(pathProf)) as Sketch;
  const profSketch = drawingFromClosedContour(profLoop).sketchOnPlane(resolvePlane(prof)) as Sketch;
  let swept: Shape3D;
  try {
    swept = genericSweep(profSketch.wire, spineSketch.wire, {
      forceProfileSpineOthogonality: false,
    });
  } finally {
    profSketch.delete();
    spineSketch.delete();
  }
  const res = combineOp(session, built, lineage, feature, swept);
  if (feature.operation === 'new-body') built.push(res.summary);
  return res;
}

function applyLoft(
  session: SolidSession,
  feature: LoftFeature,
  profiles: Readonly<Record<NodeId, KernelProfile2D>>,
  built: KernelShapeSummary[],
  lineage: Map<NodeId, Set<NodeId>>,
): { readonly summary: KernelShapeSummary; readonly taggedFaces: readonly KernelTaggedFace[] } {
  const sketches: Sketch[] = [];
  for (const sid of feature.profileSketchIds) {
    const prof = profiles[sid];
    const loop = prof ? profileLoops(prof)[0] : undefined;
    if (!prof || !loop) {
      for (const s of sketches) s.delete();
      throw new KernelError(
        'invalid-input',
        `Loft profile "${sid}" has no closed loop.`,
        feature.id,
      );
    }
    sketches.push(drawingFromClosedContour(loop).sketchOnPlane(resolvePlane(prof)) as Sketch);
  }
  const first = sketches[0];
  if (!first || sketches.length < 2) {
    for (const s of sketches) s.delete();
    throw new KernelError(
      'invalid-input',
      'Loft requires at least two closed sketches.',
      feature.id,
    );
  }
  const lofted = first.loftWith(sketches.slice(1), { ruled: feature.ruled });
  const res = combineOp(session, built, lineage, feature, lofted);
  if (feature.operation === 'new-body') built.push(res.summary);
  return res;
}

function applyCircularPattern(
  session: SolidSession,
  feature: CircularPatternFeature,
  built: KernelShapeSummary[],
  axes?: Readonly<Record<NodeId, KernelAxisFrame>>,
): readonly KernelShapeSummary[] {
  const { index, summary: target } = resolveTarget(built, feature.bodyId, feature.id, 'Circular');
  const source = requireShape(session, target.handleId, 'to circular-pattern');
  const axisFrame: KernelAxisFrame =
    feature.axis.kind === 'axis-node'
      ? (axes?.[feature.axis.axisId] ?? {
          originMm: { x: 0, y: 0, z: 0 },
          direction: { x: 0, y: 0, z: 1 },
        })
      : {
          originMm: { x: 0, y: 0, z: 0 },
          direction:
            feature.axis.axis === 'x'
              ? { x: 1, y: 0, z: 0 }
              : feature.axis.axis === 'y'
                ? { x: 0, y: 1, z: 0 }
                : { x: 0, y: 0, z: 1 },
        };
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
    const summary = summarizeShape(session, cur, target.featureId);
    built[index] = summary;
    return [summary];
  }
  const out: KernelShapeSummary[] = [];
  for (let i = 1; i < feature.count; i += 1) {
    const rot = source
      .clone()
      .rotate(stepDeg * i, asTuple(axisFrame.originMm), asTuple(axisFrame.direction));
    const summary = summarizeShape(session, rot, `${feature.id}.${String(i)}`);
    built.push(summary);
    out.push(summary);
  }
  return out;
}

function applyMirrorBody(
  session: SolidSession,
  feature: MirrorBodyFeature,
  built: KernelShapeSummary[],
  planes?: Readonly<Record<NodeId, KernelPlaneFrame>>,
): KernelShapeSummary {
  const { index, summary: target } = resolveTarget(built, feature.bodyId, feature.id, 'Mirror');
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
    const summary = summarizeShape(session, joined, target.featureId);
    built[index] = summary;
    return summary;
  }
  const summary = summarizeShape(session, mirrored, feature.id);
  built.push(summary);
  return summary;
}

/** Dispatches Schema 7 Part solid features (`shell`, `draft`, `sweep`, `loft`, `circular-pattern`, `mirror-body`). */
export function replaySolidPartExtra(args: {
  readonly session: SolidSession;
  readonly feature: PartExtraFeature;
  readonly request: RebuildRequest;
  readonly built: KernelShapeSummary[];
  readonly featureFaces: Map<NodeId, readonly KernelTaggedFace[]>;
  readonly lineage: Map<NodeId, Set<NodeId>>;
  readonly prevHash: string;
}): { readonly nextHash: string; readonly report: FeatureRebuildReport } {
  const { session, feature, request, built, featureFaces, lineage, prevHash } = args;
  const cacheKey = `${feature.id}:${hashFeatureInput(feature, undefined, prevHash)}`;
  let summary: KernelShapeSummary;
  let taggedFaces: readonly KernelTaggedFace[] | undefined;
  if (feature.kind === 'shell') {
    summary = applyShell(session, feature, built, featureFaces);
  } else if (feature.kind === 'draft') {
    summary = applyDraft(session, feature, built, featureFaces, request.planes);
  } else if (feature.kind === 'sweep') {
    const res = applySweep(session, feature, request.profiles, built, lineage);
    summary = res.summary;
    taggedFaces = res.taggedFaces;
  } else if (feature.kind === 'loft') {
    const res = applyLoft(session, feature, request.profiles, built, lineage);
    summary = res.summary;
    taggedFaces = res.taggedFaces;
  } else if (feature.kind === 'circular-pattern') {
    const outs = applyCircularPattern(session, feature, built, request.axes);
    const resolved = outs[0] ?? built[0];
    if (!resolved)
      throw new KernelError('not-found', 'Circular pattern output missing.', feature.id);
    summary = resolved;
  } else {
    summary = applyMirrorBody(session, feature, built, request.planes);
  }
  if (taggedFaces && taggedFaces.length > 0) featureFaces.set(feature.id, taggedFaces);
  return {
    nextHash: cacheKey,
    report: {
      featureId: feature.id,
      status: 'ok',
      skipped: false,
      cached: false,
      handleId: summary.handleId,
      volumeMm3: summary.volumeMm3,
      ...(taggedFaces && taggedFaces.length > 0 ? { taggedFaces } : {}),
    },
  };
}

/** Dispatches any Schema 7 solid feature (`shell`, `draft`, `sweep`, `loft`, `circular-pattern`, `mirror-body`, `direct-edit`). */
export function tryReplaySchema7Solid(args: {
  readonly session: SolidSession;
  readonly feature: RebuildRequest['features'][number];
  readonly request: RebuildRequest;
  readonly built: KernelShapeSummary[];
  readonly featureFaces: Map<NodeId, readonly KernelTaggedFace[]>;
  readonly lineage: Map<NodeId, Set<NodeId>>;
  readonly prevHash: string;
}): { readonly nextHash: string; readonly report: FeatureRebuildReport } | null {
  const { feature } = args;
  if (feature.kind === 'direct-edit') {
    return applySolidDirectEdit({ ...args, feature });
  }
  if (feature.kind === 'bridge') {
    return applySolidBridge({ ...args, feature });
  }
  if (
    feature.kind === 'shell' ||
    feature.kind === 'draft' ||
    feature.kind === 'sweep' ||
    feature.kind === 'loft' ||
    feature.kind === 'circular-pattern' ||
    feature.kind === 'mirror-body'
  ) {
    return replaySolidPartExtra({ ...args, feature });
  }
  return null;
}
