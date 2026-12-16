import {
  cast,
  getOC,
  isShape3D,
  makeCylinder,
  makeHelix,
  measureVolume,
  type Shape3D,
  type Sketch,
} from 'replicad';
import type { NodeId, SolidOpCombineMode, SweepFeature, SweepHelixSpec, Vec3Mm } from '@3da/core';
import { DEFAULT_VOLUME_TOLERANCE_MM3, KernelError } from '../api/types';
import type { KernelProfile2D, KernelShapeSummary, KernelTaggedFace } from '../protocol/types';
import { recordFeatureLineage } from '../rebuild/holeHelpers';
import { fuseShapesWithSwapFallback } from './solidBoolean';
import { attachCarriedFacesAndEdges } from './solidFaceAttach';
import { drawingFromClosedContour, profileLoops, resolvePlane } from './solidGeometry';
import { buildRevolvedRingCut, perpAxis } from './solidHoleThreadUtils';
import { resolvePartTarget } from './solidPartPatternMirror';
import { requireShape, summarizeShape, type SolidSession } from './solidSession';

function normalizeAxis(axis: Vec3Mm, featureId: NodeId): Vec3Mm {
  const len = Math.hypot(axis.x, axis.y, axis.z);
  if (!(len > 1e-9)) {
    throw new KernelError('invalid-input', 'Helix axis must be non-zero.', featureId);
  }
  return { x: axis.x / len, y: axis.y / len, z: axis.z / len };
}

function addScaled(origin: Vec3Mm, dir: Vec3Mm, scalar: number): Vec3Mm {
  return {
    x: origin.x + dir.x * scalar,
    y: origin.y + dir.y * scalar,
    z: origin.z + dir.z * scalar,
  };
}

function asTuple(v: Vec3Mm): [number, number, number] {
  return [v.x, v.y, v.z];
}

function buildPipeShellSolid(
  profSketch: Sketch,
  spineWire: ReturnType<typeof makeHelix>,
  axis: Vec3Mm,
  featureId: NodeId,
): Shape3D {
  const oc = getOC();
  const sweepBuilder = new oc.BRepOffsetAPI_MakePipeShell(spineWire.wrapped);
  const biNormal = new oc.gp_Dir(axis.x, axis.y, axis.z);
  try {
    sweepBuilder.SetTransitionMode(oc.BRepBuilderAPI_TransitionMode.BRepBuilderAPI_RightCorner);
    sweepBuilder.SetMode(biNormal);
    sweepBuilder.Add(profSketch.wire.wrapped, false, false);
    sweepBuilder.Build();
    if (!sweepBuilder.IsDone()) {
      throw new KernelError('rebuild-failed', 'Helical pipe shell sweep failed.', featureId);
    }
    sweepBuilder.MakeSolid();
    const shape = cast(sweepBuilder.Shape());
    if (!isShape3D(shape)) {
      throw new KernelError('rebuild-failed', 'Helical sweep did not yield a 3D solid.', featureId);
    }
    return shape;
  } finally {
    biNormal.delete();
    sweepBuilder.delete();
  }
}

function trimHelixStartToCylinder(
  raw: Shape3D,
  helix: SweepHelixSpec,
  axis: Vec3Mm,
  featureId: NodeId,
): Shape3D {
  const trim = helix.trimRangeMm;
  if (!trim) return raw;
  const trimHeight = trim.maxAxialMm - trim.minAxialMm;
  if (!(trimHeight > 0.05) || !(trim.outerRadiusMm > 0.05)) {
    raw.delete();
    throw new KernelError(
      'invalid-input',
      'Helix trim cylinder bounds must be positive.',
      featureId,
    );
  }
  const trimBase = addScaled(helix.centerMm, axis, trim.minAxialMm);
  const trimCyl = makeCylinder(trim.outerRadiusMm, trimHeight, asTuple(trimBase), asTuple(axis));
  try {
    const trimmed = raw.intersect(trimCyl);
    if (measureVolume(trimmed) <= DEFAULT_VOLUME_TOLERANCE_MM3) {
      trimmed.delete();
      throw new KernelError(
        'volume-check-failed',
        'Trimmed helical sweep produced empty volume.',
        featureId,
      );
    }
    return trimmed;
  } finally {
    raw.delete();
    trimCyl.delete();
  }
}

function rotateHelixStarts(
  baseSolid: Shape3D,
  centerMm: Vec3Mm,
  axis: Vec3Mm,
  starts: number,
): readonly Shape3D[] {
  if (starts === 1) return [baseSolid];
  const shapes: Shape3D[] = [baseSolid];
  const rotCenter = asTuple(centerMm);
  const rotAxis = asTuple(axis);
  try {
    for (let i = 1; i < starts; i += 1) {
      const deg = (360 * i) / starts;
      shapes.push(baseSolid.clone().rotate(deg, rotCenter, rotAxis));
    }
    return shapes;
  } catch (err) {
    for (const s of shapes) s.delete();
    throw err;
  }
}

function alignHelixWireToXAxis(
  spineWire: ReturnType<typeof makeHelix>,
  centerMm: Vec3Mm,
  axis: Vec3Mm,
  targetXRaw: Vec3Mm | undefined,
): ReturnType<typeof makeHelix> {
  if (!targetXRaw) return spineWire;
  const dotA = targetXRaw.x * axis.x + targetXRaw.y * axis.y + targetXRaw.z * axis.z;
  const tx = targetXRaw.x - dotA * axis.x;
  const ty = targetXRaw.y - dotA * axis.y;
  const tz = targetXRaw.z - dotA * axis.z;
  const tLen = Math.hypot(tx, ty, tz);
  if (!(tLen > 1e-6)) return spineWire;
  const startP = spineWire.startPoint;
  const [sx0, sy0, sz0] = startP.toTuple();
  startP.delete();
  const dx = sx0 - centerMm.x;
  const dy = sy0 - centerMm.y;
  const dz = sz0 - centerMm.z;
  const dotAx = dx * axis.x + dy * axis.y + dz * axis.z;
  const rx = dx - dotAx * axis.x;
  const ry = dy - dotAx * axis.y;
  const rz = dz - dotAx * axis.z;
  const rLen = Math.hypot(rx, ry, rz);
  if (!(rLen > 1e-6)) return spineWire;
  const ux = rx / rLen;
  const uy = ry / rLen;
  const uz = rz / rLen;
  const vx = tx / tLen;
  const vy = ty / tLen;
  const vz = tz / tLen;
  const cosA = ux * vx + uy * vy + uz * vz;
  const cx = uy * vz - uz * vy;
  const cy = uz * vx - ux * vz;
  const cz = ux * vy - uy * vx;
  const sinA = cx * axis.x + cy * axis.y + cz * axis.z;
  const angleDeg = (Math.atan2(sinA, cosA) * 180) / Math.PI;
  if (Math.abs(angleDeg) > 1e-3) {
    return spineWire.rotate(angleDeg, asTuple(centerMm), asTuple(axis));
  }
  return spineWire;
}

/**
 * Builds one clean Solid per helical start using OCCT `makeHelix` + Fixed Binormal
 * `BRepOffsetAPI_MakePipeShell` and optional flush cylindrical end trims.
 */
export function buildHelixSweepStarts(
  feature: SweepFeature,
  prof: KernelProfile2D,
): readonly Shape3D[] {
  const helix = feature.helix;
  if (!helix) {
    throw new KernelError('invalid-input', 'Missing helix specification.', feature.id);
  }
  const profLoop = profileLoops(prof)[0];
  if (!profLoop) {
    throw new KernelError('invalid-input', 'Helical sweep requires a closed profile.', feature.id);
  }
  const starts = Math.round(helix.starts ?? 1);
  if (starts < 1 || starts > 8) {
    throw new KernelError(
      'invalid-input',
      'Helical start count must be between 1 and 8.',
      feature.id,
    );
  }
  if (!(helix.pitchMm > 0) || !(helix.heightMm > 0) || !(helix.radiusMm > 0)) {
    throw new KernelError(
      'invalid-input',
      'Helix pitch, height, and radius must be positive.',
      feature.id,
    );
  }
  const axis = normalizeAxis(helix.axis, feature.id);
  const leadMm = helix.pitchMm;
  const backOffsetMm = helix.trimRangeMm
    ? Math.floor((helix.trimRangeMm.minAxialMm - 0.5 * leadMm) / leadMm) * leadMm
    : 0;
  const endOffsetMm = helix.trimRangeMm ? helix.trimRangeMm.maxAxialMm + leadMm : helix.heightMm;
  const sweepHeightMm = endOffsetMm - backOffsetMm;
  const helixStartCenter = addScaled(helix.centerMm, axis, backOffsetMm);
  const profBaseOrigin = prof.planeOriginMm ?? { x: 0, y: 0, z: 0 };
  const shiftedProfOrigin = addScaled(profBaseOrigin, axis, backOffsetMm);
  const profSketch = drawingFromClosedContour(profLoop).sketchOnPlane(
    resolvePlane(prof, shiftedProfOrigin),
  ) as Sketch;
  let spineWire = makeHelix(
    leadMm,
    sweepHeightMm,
    helix.radiusMm,
    asTuple(helixStartCenter),
    asTuple(axis),
    Boolean(helix.leftHand),
  );
  let baseSolid: Shape3D;
  try {
    spineWire = alignHelixWireToXAxis(spineWire, helixStartCenter, axis, prof.planeXAxis);
    const raw = buildPipeShellSolid(profSketch, spineWire, axis, feature.id);
    baseSolid = trimHelixStartToCylinder(raw, helix, axis, feature.id);
  } finally {
    profSketch.delete();
    spineWire.delete();
  }
  return rotateHelixStarts(baseSolid, helix.centerMm, axis, starts);
}

function fuseAllHelixStarts(starts: readonly Shape3D[], featureId: NodeId): Shape3D {
  let acc = starts[0];
  if (!acc) {
    throw new KernelError('rebuild-failed', 'Helical sweep produced no solids.', featureId);
  }
  let assignedAcc = false;
  try {
    for (let i = 1; i < starts.length; i += 1) {
      const nextTool = starts[i];
      if (!nextTool) continue;
      const fused = fuseShapesWithSwapFallback(acc, nextTool, featureId);
      acc.delete();
      nextTool.delete();
      acc = fused;
      assignedAcc = true;
    }
    return acc;
  } catch (err) {
    for (const s of starts) s.delete();
    if (assignedAcc) acc.delete();
    throw err;
  }
}

/** Builds a single combined OCCT Shape3D for a helical SweepFeature. */
export function buildHelixSweepSolid(feature: SweepFeature, prof: KernelProfile2D): Shape3D {
  return fuseAllHelixStarts(buildHelixSweepStarts(feature, prof), feature.id);
}

function combineNewHelixStarts(
  session: SolidSession,
  built: KernelShapeSummary[],
  lineage: Map<NodeId, Set<NodeId>>,
  featureId: NodeId,
  starts: readonly Shape3D[],
): { readonly summary: KernelShapeSummary; readonly taggedFaces: readonly KernelTaggedFace[] } {
  const combined = fuseAllHelixStarts(starts, featureId);
  if (measureVolume(combined) <= DEFAULT_VOLUME_TOLERANCE_MM3) {
    combined.delete();
    throw new KernelError('volume-check-failed', 'Operation produced empty volume.', featureId);
  }
  const rawSummary = summarizeShape(session, combined, featureId);
  const { summary, taggedFaces } = attachCarriedFacesAndEdges({
    session,
    shape: combined,
    rawSummary,
    ownerFeatureId: featureId,
  });
  built.push(summary);
  recordFeatureLineage(lineage, featureId, []);
  return { summary, taggedFaces };
}

function unwrapSingleSolid(shape: Shape3D): { readonly s: Shape3D; readonly owned: boolean } {
  if (shape.constructor.name !== 'Compound') return { s: shape, owned: false };
  const solids = shape.solids;
  if (solids.length === 1 && solids[0]) {
    return { s: solids[0], owned: true };
  }
  for (const x of solids) x.delete();
  return { s: shape, owned: false };
}

function cutSingleEndChamfer(
  acc: Shape3D,
  entryMm: Vec3Mm,
  inward: Vec3Mm,
  xAxis: Vec3Mm,
  chamferH: number,
  angleDeg: number,
  outerR: number,
  seamAngleDeg: number,
): Shape3D {
  const rad = (Math.max(10, Math.min(80, angleDeg)) * Math.PI) / 180;
  const tanA = Math.tan(rad);
  const margin = 0.25;
  const rInner = Math.max(0.2, outerR - (chamferH + margin) * tanA);
  const rSlopeTop = outerR + margin * tanA;
  const rOuter = rSlopeTop + 1.5;
  const cutter = buildRevolvedRingCut({
    entryMm,
    inward,
    xAxis,
    seamAngleDeg,
    ringPointsRZ: [
      { x: rInner, y: -margin },
      { x: rOuter, y: -margin },
      { x: rOuter, y: chamferH + margin },
      { x: rSlopeTop, y: chamferH + margin },
    ],
  });
  const uAcc = unwrapSingleSolid(acc);
  const uCut = unwrapSingleSolid(cutter);
  try {
    return uAcc.s.cut(uCut.s);
  } finally {
    if (uAcc.owned) uAcc.s.delete();
    if (uCut.owned) uCut.s.delete();
    cutter.delete();
  }
}

function applyHelixEndChamfers(
  acc: Shape3D,
  helix: SweepHelixSpec | undefined,
  featureId: NodeId,
): Shape3D {
  if (!helix?.trimRangeMm) return acc;
  const startCh = helix.startChamferMm ?? 0;
  const endCh = helix.endChamferMm ?? 0;
  if (!(startCh > 0.05) && !(endCh > 0.05)) return acc;
  const beforeVol = measureVolume(acc);
  const axis = normalizeAxis(helix.axis, 'helix-chamfer');
  const xAxis = perpAxis(axis);
  const angleDeg = helix.chamferAngleDeg ?? 45;
  const outerR = helix.chamferOuterRadiusMm ?? Math.max(0.5, helix.trimRangeMm.outerRadiusMm - 0.5);
  let cur = acc;
  try {
    if (startCh > 0.05) {
      const startPt = addScaled(helix.centerMm, axis, helix.trimRangeMm.minAxialMm);
      const next = cutSingleEndChamfer(cur, startPt, axis, xAxis, startCh, angleDeg, outerR, 67);
      if (cur !== acc) cur.delete();
      cur = next;
    }
    if (endCh > 0.05) {
      const endPt = addScaled(helix.centerMm, axis, helix.trimRangeMm.maxAxialMm);
      const inwardEnd: Vec3Mm = { x: -axis.x, y: -axis.y, z: -axis.z };
      const next = cutSingleEndChamfer(cur, endPt, inwardEnd, xAxis, endCh, angleDeg, outerR, 113);
      if (cur !== acc) cur.delete();
      cur = next;
    }
    const afterVol = cur !== acc ? measureVolume(cur) : beforeVol;
    if (cur !== acc && (afterVol <= DEFAULT_VOLUME_TOLERANCE_MM3 || afterVol < beforeVol * 0.5)) {
      throw new KernelError(
        'volume-check-failed',
        'Chamfer cut produced empty or collapsed volume.',
        featureId,
      );
    }
    return cur;
  } catch (err) {
    if (cur !== acc) cur.delete();
    throw err;
  }
}

/** Applies multiple helical start solids sequentially against `built` via fuse/cut or new body. */
export function applyHelixSweepOp(
  session: SolidSession,
  built: KernelShapeSummary[],
  lineage: Map<NodeId, Set<NodeId>>,
  feature: {
    readonly id: NodeId;
    readonly operation: SolidOpCombineMode;
    readonly targetBodyIds?: readonly NodeId[] | undefined;
    readonly helix?: SweepHelixSpec | undefined;
  },
  starts: readonly Shape3D[],
): { readonly summary: KernelShapeSummary; readonly taggedFaces: readonly KernelTaggedFace[] } {
  if (feature.operation === 'new-body' || built.length === 0) {
    return combineNewHelixStarts(session, built, lineage, feature.id, starts);
  }

  const targetId = feature.targetBodyIds?.[0] ?? built[built.length - 1]?.featureId ?? '';
  const { index, summary: target } = resolvePartTarget(
    built,
    targetId,
    feature.id,
    feature.operation,
  );
  let acc = requireShape(session, target.handleId, `to combine (${feature.operation})`);
  try {
    for (let i = 0; i < starts.length; i += 1) {
      const tool = starts[i];
      if (!tool) continue;
      let next: Shape3D;
      try {
        next =
          feature.operation === 'cut'
            ? acc.cut(tool)
            : fuseShapesWithSwapFallback(acc, tool, feature.id);
      } finally {
        tool.delete();
      }
      if (i > 0) acc.delete();
      acc = next;
    }
    if (feature.operation === 'join') {
      const next = applyHelixEndChamfers(acc, feature.helix, feature.id);
      if (next !== acc) {
        acc.delete();
        acc = next;
      }
    }
    if (measureVolume(acc) <= DEFAULT_VOLUME_TOLERANCE_MM3) {
      acc.delete();
      throw new KernelError('volume-check-failed', 'Combine produced empty volume.', feature.id);
    }
    const rawSummary = summarizeShape(session, acc, target.featureId);
    const { summary, taggedFaces } = attachCarriedFacesAndEdges({
      session,
      shape: acc,
      rawSummary,
      prevFaces: target.faces,
      ownerFeatureId: target.featureId ?? feature.id,
    });
    built[index] = summary;
    recordFeatureLineage(lineage, feature.id, feature.targetBodyIds ?? []);
    return { summary, taggedFaces };
  } catch (err) {
    for (const s of starts) {
      try {
        s.delete();
      } catch {
        // Already deleted in loop above.
      }
    }
    throw err;
  }
}
