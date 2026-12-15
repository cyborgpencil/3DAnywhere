import { genericSweep, measureVolume, type FaceFinder, type Shape3D, type Sketch } from 'replicad';
import type {
  CircularPatternFeature,
  DraftFeature,
  LoftFeature,
  MirrorBodyFeature,
  NodeId,
  ShellFeature,
  SolidOpCombineMode,
  SweepFeature,
  Vec3Mm,
} from '@3da/core';
import { DEFAULT_VOLUME_TOLERANCE_MM3, KernelError } from '../api/types';
import type {
  FeatureRebuildReport,
  KernelPlaneFrame,
  KernelProfile2D,
  KernelShapeSummary,
  KernelTaggedFace,
  RebuildRequest,
} from '../protocol/types';
import { extractTaggedFaces } from '../rebuild/faceTagging';
import { hashFeatureInput } from '../rebuild/helpers';
import { recordFeatureLineage, resolveTaggedFacePlane } from '../rebuild/holeHelpers';
import { applySolidBridge } from './solidBridge';
import { applySolidDirectEdit } from './solidDirectEdit';
import { attachCarriedFacesAndEdges } from './solidFaceAttach';
import {
  drawingFromClosedContour,
  drawingFromOpenContour,
  profileLoops,
  resolvePlane,
} from './solidGeometry';
import { wireFromCurve3D } from './solidCurve3d';
import { applyHelixSweepOp, buildHelixSweepSolid, buildHelixSweepStarts } from './solidHelix';
import {
  applyCircularPattern,
  applyMirrorBody,
  planeFromNameOrFrame,
  resolvePartTarget,
} from './solidPartPatternMirror';
import { requireShape, summarizeShape, type SolidSession } from './solidSession';

export type PartExtraFeature =
  | ShellFeature
  | DraftFeature
  | SweepFeature
  | LoftFeature
  | CircularPatternFeature
  | MirrorBodyFeature;

const resolveTarget = resolvePartTarget;

function asTuple(v: Vec3Mm): [number, number, number] {
  return [v.x, v.y, v.z];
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
    const rawSummary = summarizeShape(session, tool, feature.id);
    const { summary, taggedFaces } = attachCarriedFacesAndEdges({
      session,
      shape: tool,
      rawSummary,
      ownerFeatureId: feature.id,
    });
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
  const rawSummary = summarizeShape(session, next, target.featureId);
  const { summary, taggedFaces } = attachCarriedFacesAndEdges({
    session,
    shape: next,
    rawSummary,
    prevFaces: target.faces,
    ownerFeatureId: target.featureId ?? feature.id,
  });
  built[index] = summary;
  recordFeatureLineage(lineage, feature.id, feature.targetBodyIds ?? []);
  return { summary, taggedFaces };
}

function resolveFacePoints(
  shape: Shape3D,
  target: KernelShapeSummary,
  refs: readonly { readonly featureId: NodeId; readonly role: string }[],
  featureFaces: ReadonlyMap<NodeId, readonly KernelTaggedFace[]>,
): readonly Vec3Mm[] {
  const pts: Vec3Mm[] = [];
  for (const ref of refs) {
    const plane = resolveTaggedFacePlane(ref, target, featureFaces);
    if (plane) pts.push(plane.originMm);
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
): { readonly summary: KernelShapeSummary; readonly taggedFaces: readonly KernelTaggedFace[] } {
  const { index, summary: target } = resolveTarget(built, feature.bodyId, feature.id, 'Shell');
  const source = requireShape(session, target.handleId, 'to shell');
  const openPts = resolveFacePoints(source, target, feature.openFaces, featureFaces);
  if (openPts.length === 0) {
    throw new KernelError('invalid-input', 'Pick at least one face to open for Shell.', feature.id);
  }
  const signed = feature.direction === 'outside' ? feature.thicknessMm : -feature.thicknessMm;
  let next: Shape3D;
  try {
    next = source.shell(signed, pointMatchFilter(openPts));
  } catch (err) {
    if (err instanceof KernelError) throw err;
    throw new KernelError(
      'rebuild-failed',
      err instanceof Error ? err.message : 'Shell failed.',
      feature.id,
    );
  }
  if (measureVolume(next) <= DEFAULT_VOLUME_TOLERANCE_MM3) {
    next.delete();
    throw new KernelError('volume-check-failed', 'Shell wall exceeds solid thickness.', feature.id);
  }
  const rawSummary = summarizeShape(session, next, target.featureId);
  const attached = attachCarriedFacesAndEdges({
    session,
    shape: next,
    rawSummary,
    prevFaces: target.faces,
    ownerFeatureId: target.featureId ?? feature.id,
  });
  built[index] = attached.summary;
  return attached;
}

function applyDraft(
  session: SolidSession,
  feature: DraftFeature,
  built: KernelShapeSummary[],
  featureFaces: ReadonlyMap<NodeId, readonly KernelTaggedFace[]>,
  planes?: Readonly<Record<NodeId, KernelPlaneFrame>>,
): { readonly summary: KernelShapeSummary; readonly taggedFaces: readonly KernelTaggedFace[] } {
  const { index, summary: target } = resolveTarget(built, feature.bodyId, feature.id, 'Draft');
  const source = requireShape(session, target.handleId, 'to draft');
  const neutral = planeFromNameOrFrame(feature.neutralPlane, planes);
  const angle = feature.angleDeg * (feature.pullSign ?? 1);
  const explicitPts = feature.faces
    .map((ref) => resolveTaggedFacePlane(ref, target, featureFaces)?.originMm)
    .filter((p): p is Vec3Mm => p !== undefined);
  const filterFn: (f: FaceFinder) => FaceFinder =
    explicitPts.length > 0
      ? pointMatchFilter(explicitPts)
      : (f) => f.not((sub) => sub.parallelTo(neutral));
  let next: Shape3D;
  try {
    next = source.draft(angle, filterFn, neutral);
  } catch (err) {
    if (err instanceof KernelError) throw err;
    throw new KernelError(
      'rebuild-failed',
      err instanceof Error ? err.message : 'Draft failed.',
      feature.id,
    );
  }
  if (measureVolume(next) <= DEFAULT_VOLUME_TOLERANCE_MM3) {
    next.delete();
    throw new KernelError('volume-check-failed', 'Draft angle removed solid volume.', feature.id);
  }
  const rawSummary = summarizeShape(session, next, target.featureId);
  const attached = attachCarriedFacesAndEdges({
    session,
    shape: next,
    rawSummary,
    prevFaces: target.faces,
    ownerFeatureId: target.featureId ?? feature.id,
  });
  built[index] = attached.summary;
  return attached;
}

/** Builds the raw OCCT Shape3D for a SweepFeature without combining onto `built`. */
export function buildSweepSolid(
  feature: SweepFeature,
  profiles: Readonly<Record<NodeId, KernelProfile2D>>,
): Shape3D {
  const prof = profiles[feature.profileSketchId];
  if (feature.helix) {
    if (!prof) {
      throw new KernelError('not-found', 'Sweep profile sketch not found.', feature.id);
    }
    return buildHelixSweepSolid(feature, prof);
  }
  const pathProf = profiles[feature.pathSketchId];
  if (!prof || !pathProf) {
    throw new KernelError('not-found', 'Sweep profile or path sketch not found.', feature.id);
  }
  const profLoop = profileLoops(prof)[0];
  const curve3d = pathProf.curves3dMm?.[0];
  const pathContour = pathProf.openPolylinesMm?.[0] ?? pathProf.loopsMm?.[0];
  if (!profLoop || (!curve3d && !pathContour)) {
    throw new KernelError('invalid-input', 'Sweep needs a closed profile and a path.', feature.id);
  }
  const profSketch = drawingFromClosedContour(profLoop).sketchOnPlane(resolvePlane(prof)) as Sketch;
  if (curve3d) {
    const spineWire = wireFromCurve3D(curve3d, feature.id);
    try {
      return genericSweep(profSketch.wire, spineWire, {
        forceProfileSpineOthogonality: false,
      });
    } catch (err) {
      if (err instanceof KernelError) throw err;
      throw new KernelError(
        'rebuild-failed',
        err instanceof Error ? err.message : '3D Sweep failed.',
        feature.id,
      );
    } finally {
      profSketch.delete();
      spineWire.delete();
    }
  }
  if (!pathContour) {
    profSketch.delete();
    throw new KernelError('invalid-input', 'Sweep needs a closed profile and a path.', feature.id);
  }
  const spineSketch = (
    pathProf.openPolylinesMm?.[0]
      ? drawingFromOpenContour(pathContour)
      : drawingFromClosedContour(pathContour)
  ).sketchOnPlane(resolvePlane(pathProf)) as Sketch;
  try {
    return genericSweep(profSketch.wire, spineSketch.wire, {
      forceProfileSpineOthogonality: false,
    });
  } catch (err) {
    if (err instanceof KernelError) throw err;
    throw new KernelError(
      'rebuild-failed',
      err instanceof Error ? err.message : 'Sweep failed.',
      feature.id,
    );
  } finally {
    profSketch.delete();
    spineSketch.delete();
  }
}

function applySweep(
  session: SolidSession,
  feature: SweepFeature,
  profiles: Readonly<Record<NodeId, KernelProfile2D>>,
  built: KernelShapeSummary[],
  lineage: Map<NodeId, Set<NodeId>>,
): { readonly summary: KernelShapeSummary; readonly taggedFaces: readonly KernelTaggedFace[] } {
  if (feature.helix) {
    const prof = profiles[feature.profileSketchId];
    if (!prof) {
      throw new KernelError('not-found', 'Sweep profile sketch not found.', feature.id);
    }
    const starts = buildHelixSweepStarts(feature, prof);
    return applyHelixSweepOp(session, built, lineage, feature, starts);
  }
  const swept = buildSweepSolid(feature, profiles);
  const res = combineOp(session, built, lineage, feature, swept);
  if (feature.operation === 'new-body') built.push(res.summary);
  return res;
}

/** Builds the raw OCCT Shape3D for a LoftFeature without combining onto `built`. */
export function buildLoftSolid(
  feature: LoftFeature,
  profiles: Readonly<Record<NodeId, KernelProfile2D>>,
): Shape3D {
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
  try {
    return first.loftWith(sketches.slice(1), { ruled: feature.ruled });
  } catch (err) {
    if (err instanceof KernelError) throw err;
    throw new KernelError(
      'rebuild-failed',
      err instanceof Error ? err.message : 'Loft failed.',
      feature.id,
    );
  } finally {
    for (const s of sketches) s.delete();
  }
}

function applyLoft(
  session: SolidSession,
  feature: LoftFeature,
  profiles: Readonly<Record<NodeId, KernelProfile2D>>,
  built: KernelShapeSummary[],
  lineage: Map<NodeId, Set<NodeId>>,
): { readonly summary: KernelShapeSummary; readonly taggedFaces: readonly KernelTaggedFace[] } {
  const lofted = buildLoftSolid(feature, profiles);
  const res = combineOp(session, built, lineage, feature, lofted);
  if (feature.operation === 'new-body') built.push(res.summary);
  return res;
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
    const res = applyShell(session, feature, built, featureFaces);
    summary = res.summary;
    taggedFaces = res.taggedFaces;
  } else if (feature.kind === 'draft') {
    const res = applyDraft(session, feature, built, featureFaces, request.planes);
    summary = res.summary;
    taggedFaces = res.taggedFaces;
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
    taggedFaces = extractTaggedFaces(resolved.faces);
    for (const copy of outs) {
      if (copy.featureId) {
        const tf = extractTaggedFaces(copy.faces);
        if (tf && tf.length > 0) featureFaces.set(copy.featureId, tf);
        recordFeatureLineage(lineage, copy.featureId, [feature.bodyId]);
      }
    }
  } else {
    const res = applyMirrorBody(session, feature, built, request.planes);
    summary = res.summary;
    taggedFaces = res.taggedFaces;
  }
  if (taggedFaces && taggedFaces.length > 0) {
    featureFaces.set(feature.id, taggedFaces);
    if (summary.featureId) featureFaces.set(summary.featureId, taggedFaces);
  }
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
