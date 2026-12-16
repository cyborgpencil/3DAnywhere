import { getOC, type Shape3D } from 'replicad';
import type {
  HoleCylinderAxisSpec,
  HoleFeature,
  HoleThreadSpec,
  SweepFeature,
  Vec2Mm,
  Vec3,
  Vec3Mm,
} from '@3da/core';
import type { KernelFacePlane } from '../protocol/types';
import { buildHelixSweepStarts } from './solidHelix';
import {
  addVec,
  buildRevolvedRingCut,
  crossVec,
  makeMeridianProfile,
  normVec,
  perpAxis,
  r3,
} from './solidHoleThreadUtils';

function computeExternalGrooveStarts(
  feature: HoleFeature,
  ts: HoleThreadSpec,
  originMm: Vec3Mm,
  inward: Vec3,
  xAxis: Vec3,
  outerRadiusMm: number,
  depthMm: number,
): readonly Shape3D[] {
  const rCrest = r3(ts.majorDiaMm * 0.5);
  const rMinor = r3(ts.minorDiaMm * 0.5);
  const rCutOuter = r3(Math.max(rCrest, outerRadiusMm) + 0.35);
  const halfAngleRad = (ts.flankAngleDeg * 0.5 * Math.PI) / 180;
  const tanHalf = Math.tan(halfAngleRad);
  const safeMaxHalf = ts.pitchMm * 0.46;
  const halfCrest = Math.min(ts.crestFlatMm * 0.5, safeMaxHalf * 0.7);
  const halfGrooveAtCrest = Math.min(safeMaxHalf, Math.max(0.06, ts.pitchMm * 0.5 - halfCrest));
  const radialToothH = Math.max(0.05, rCrest - rMinor);
  const halfGrooveAtRoot = Math.max(
    0.03,
    Math.min(halfGrooveAtCrest - 0.02, halfGrooveAtCrest - radialToothH * tanHalf),
  );
  const rShoulder = r3(rCrest + 0.02);
  const halfGrooveAtShoulder = r3(Math.min(safeMaxHalf, halfGrooveAtCrest + 0.02 * tanHalf));
  const merNormal = normVec(crossVec(xAxis, inward));
  const contourPts: readonly Vec2Mm[] = [
    { x: rMinor, y: r3(-halfGrooveAtRoot) },
    { x: rShoulder, y: -halfGrooveAtShoulder },
    { x: rCutOuter, y: -halfGrooveAtShoulder },
    { x: rCutOuter, y: halfGrooveAtShoulder },
    { x: rShoulder, y: halfGrooveAtShoulder },
    { x: rMinor, y: r3(halfGrooveAtRoot) },
  ];
  const grooveOrigin = addVec(originMm, inward, ts.pitchMm * 0.5);
  const prof = makeMeridianProfile(
    `${feature.id}:extProf`,
    grooveOrigin,
    merNormal,
    xAxis,
    contourPts,
  );
  const syn: SweepFeature = {
    id: `${feature.id}:extHelix`,
    name: feature.name,
    suppressed: false,
    kind: 'sweep',
    profileSketchId: '',
    pathSketchId: '',
    operation: 'new-body',
    helix: {
      pitchMm: ts.leadMm,
      heightMm: depthMm,
      radiusMm: r3((rMinor + rCrest) * 0.5),
      centerMm: grooveOrigin,
      axis: inward,
      leftHand: ts.leftHand,
      starts: ts.starts,
      trimRangeMm: {
        minAxialMm: -ts.pitchMm * 0.5 - 0.12,
        maxAxialMm: depthMm - ts.pitchMm * 0.5 + 0.08,
        outerRadiusMm: r3(rCutOuter + 1.5),
      },
    },
  };
  return buildHelixSweepStarts(syn, prof);
}

/** Queries live OCCT cylindrical faces to refine a boss cylinder axis, origin, and radius. */
export function tryResolveOcctCylinder(
  targetShape: Shape3D,
  fallback: HoleCylinderAxisSpec,
): HoleCylinderAxisSpec {
  const oc = getOC();
  let bestScore = Infinity;
  let best: HoleCylinderAxisSpec = fallback;
  for (const face of targetShape.faces) {
    if (face.geomType !== 'CYLINDRE') continue;
    let adaptor: InstanceType<typeof oc.BRepAdaptor_Surface> | undefined;
    try {
      adaptor = new oc.BRepAdaptor_Surface(face.wrapped, true);
      if (adaptor.GetType() !== oc.GeomAbs_SurfaceType.GeomAbs_Cylinder) continue;
      const cyl = adaptor.Cylinder();
      const ax = cyl.Axis();
      const loc = ax.Location();
      const dir = ax.Direction();
      try {
        const rawDir = normVec({ x: dir.X(), y: dir.Y(), z: dir.Z() });
        const rawDot =
          rawDir.x * fallback.axis.x + rawDir.y * fallback.axis.y + rawDir.z * fallback.axis.z;
        const dDot = Math.abs(rawDot);
        const locPt = { x: loc.X(), y: loc.Y(), z: loc.Z() };
        const dx = locPt.x - fallback.originMm.x;
        const dy = locPt.y - fallback.originMm.y;
        const dz = locPt.z - fallback.originMm.z;
        const proj = dx * fallback.axis.x + dy * fallback.axis.y + dz * fallback.axis.z;
        const radialErr = Math.hypot(
          dx - proj * fallback.axis.x,
          dy - proj * fallback.axis.y,
          dz - proj * fallback.axis.z,
        );
        const radius = cyl.Radius();
        const score = Math.abs(radius - fallback.radiusMm) + radialErr + (1 - dDot) * 10;
        if (dDot > 0.9 && score < bestScore) {
          bestScore = score;
          const orientedAxis = rawDot >= 0 ? rawDir : { x: -rawDir.x, y: -rawDir.y, z: -rawDir.z };
          const toOrigin =
            (fallback.originMm.x - locPt.x) * orientedAxis.x +
            (fallback.originMm.y - locPt.y) * orientedAxis.y +
            (fallback.originMm.z - locPt.z) * orientedAxis.z;
          best = {
            originMm: addVec(locPt, orientedAxis, toOrigin),
            axis: orientedAxis,
            radiusMm: radius,
            lengthMm: fallback.lengthMm,
          };
        }
      } finally {
        dir.delete();
        loc.delete();
        ax.delete();
        cyl.delete();
      }
    } catch {
      return fallback;
    } finally {
      adaptor?.delete();
    }
  }
  return bestScore < 5 ? best : fallback;
}

/** Builds turning-down, entry chamfer, and helical groove cutters for an external boss thread. */
export function buildExternalThreadCutters(
  targetShape: Shape3D,
  feature: HoleFeature,
  ts: HoleThreadSpec,
  facePlane: KernelFacePlane,
): Shape3D[] {
  const baseCyl = ts.cylinderAxis ?? {
    originMm: facePlane.originMm,
    axis: normVec({ x: -facePlane.normal.x, y: -facePlane.normal.y, z: -facePlane.normal.z }),
    radiusMm: Math.max(ts.majorDiaMm * 0.5, feature.diameterMm * 0.5),
    lengthMm: typeof feature.depth === 'number' ? feature.depth : 20,
  };
  const cyl = tryResolveOcctCylinder(targetShape, baseCyl);
  const inward = normVec(cyl.axis);
  const xAxis = perpAxis(inward, facePlane.xAxis);
  const maxLen = Math.max(0.5, cyl.lengthMm);
  const threadLen = feature.depth === 'through' ? maxLen : Math.min(feature.depth, maxLen);
  const rCrest = ts.majorDiaMm * 0.5;
  const cutters: Shape3D[] = [
    ...computeExternalGrooveStarts(
      feature,
      ts,
      cyl.originMm,
      inward,
      xAxis,
      cyl.radiusMm,
      threadLen,
    ),
  ];
  if (cyl.radiusMm > rCrest + 0.02) {
    const rTurnOut = cyl.radiusMm + 0.55;
    cutters.push(
      buildRevolvedRingCut({
        entryMm: cyl.originMm,
        inward,
        xAxis,
        seamAngleDeg: 29,
        ringPointsRZ: [
          { x: rCrest, y: -0.3 },
          { x: rTurnOut, y: -0.3 },
          { x: rTurnOut, y: threadLen },
          { x: rCrest, y: threadLen },
        ],
      }),
    );
  }
  if (ts.firstTurnChamfer && threadLen > 0.6) {
    const ch = Math.min(Math.max(0.25, ts.pitchMm * 0.45), (rCrest - ts.minorDiaMm * 0.5) * 0.85);
    const rOuterCh = Math.max(rCrest, cyl.radiusMm) + 0.45;
    cutters.push(
      buildRevolvedRingCut({
        entryMm: cyl.originMm,
        inward,
        xAxis,
        seamAngleDeg: 67,
        ringPointsRZ: [
          { x: Math.max(0.2, rCrest - ch), y: -0.2 },
          { x: rOuterCh, y: -0.2 },
          { x: rOuterCh, y: ch },
          { x: rCrest, y: ch },
        ],
      }),
    );
  }
  return cutters;
}
