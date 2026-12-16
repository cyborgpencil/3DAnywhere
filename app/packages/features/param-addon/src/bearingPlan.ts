import type { DisplayUnit, ParametricContourBuildSpec } from '@3da/core';
import {
  computeBearingGeometry,
  readBearingDims,
  validateBearingDims,
  type BearingGeometry,
} from './bearingDims';
import { emitBearingRimEngrave } from './bearingEngrave';
import type { ParametricPlanResult } from './buildParametricPlan';
import { RuggedPlanBuilder, type PlanMeta } from './ruggedBoxBuilder';
import { r3 } from './ruggedBoxDims';

function buildInnerRingContour(geo: BearingGeometry): ParametricContourBuildSpec {
  const { rBore, rInnerSh, zMid, dzIn, grooveArcMidIn } = geo;
  const w = geo.dims.width;
  const c = geo.dims.edgeChamfer;
  const gz0 = r3(zMid - dzIn);
  const gz1 = r3(zMid + dzIn);
  // CCW contour in YZ plane (u = radial +Y, v = axial +Z)
  return {
    start: { x: r3(rBore + c), y: 0 },
    segments: [
      { kind: 'line', to: { x: r3(rInnerSh - c), y: 0 } },
      { kind: 'line', to: { x: rInnerSh, y: c } },
      { kind: 'line', to: { x: rInnerSh, y: gz0 } },
      {
        kind: 'arc',
        mid: { x: grooveArcMidIn.r, y: grooveArcMidIn.z },
        to: { x: rInnerSh, y: gz1 },
      },
      { kind: 'line', to: { x: rInnerSh, y: r3(w - c) } },
      { kind: 'line', to: { x: r3(rInnerSh - c), y: w } },
      { kind: 'line', to: { x: r3(rBore + c), y: w } },
      { kind: 'line', to: { x: rBore, y: r3(w - c) } },
      { kind: 'line', to: { x: rBore, y: c } },
      { kind: 'line', to: { x: r3(rBore + c), y: 0 } },
    ],
  };
}

function buildOuterRingContour(geo: BearingGeometry): ParametricContourBuildSpec {
  const { rOuterSh, rOuter, zMid, dzOut, grooveArcMidOut } = geo;
  const w = geo.dims.width;
  const c = geo.dims.edgeChamfer;
  const gz0 = r3(zMid - dzOut);
  const gz1 = r3(zMid + dzOut);
  return {
    start: { x: r3(rOuterSh + c), y: 0 },
    segments: [
      { kind: 'line', to: { x: r3(rOuter - c), y: 0 } },
      { kind: 'line', to: { x: rOuter, y: c } },
      { kind: 'line', to: { x: rOuter, y: r3(w - c) } },
      { kind: 'line', to: { x: r3(rOuter - c), y: w } },
      { kind: 'line', to: { x: r3(rOuterSh + c), y: w } },
      { kind: 'line', to: { x: rOuterSh, y: r3(w - c) } },
      { kind: 'line', to: { x: rOuterSh, y: gz1 } },
      {
        kind: 'arc',
        mid: { x: grooveArcMidOut.r, y: grooveArcMidOut.z },
        to: { x: rOuterSh, y: gz0 },
      },
      { kind: 'line', to: { x: rOuterSh, y: c } },
      { kind: 'line', to: { x: r3(rOuterSh + c), y: 0 } },
    ],
  };
}

function buildBallContour(geo: BearingGeometry): ParametricContourBuildSpec {
  const { rPitch, zMid, rBallEff } = geo;
  const k = Math.SQRT1_2;
  const eps = 0.005;
  const rChord = r3(rPitch + eps);
  const dz = Math.sqrt(Math.max(0.01, rBallEff * rBallEff - eps * eps));
  const zBot = r3(zMid - dz);
  const zTop = r3(zMid + dz);
  // 0.005 mm polar core offset clears OCCT revolve pole singularities (0 open edges) while keeping true ball OD.
  return {
    start: { x: rChord, y: zBot },
    segments: [
      { kind: 'line', to: { x: rChord, y: zTop } },
      {
        kind: 'arc',
        mid: { x: r3(rPitch + rBallEff * k), y: r3(zMid + rBallEff * k) },
        to: { x: r3(rPitch + rBallEff), y: zMid },
      },
      {
        kind: 'arc',
        mid: { x: r3(rPitch + rBallEff * k), y: r3(zMid - rBallEff * k) },
        to: { x: rChord, y: zBot },
      },
    ],
  };
}

function buildShieldContour(
  geo: BearingGeometry,
  z0: number,
  z1: number,
  chamferBottom: boolean,
): ParametricContourBuildSpec {
  const rIn = r3(geo.rInnerSh + geo.shieldGap);
  const rOut = r3(geo.rOuterSh - geo.shieldGap);
  const c = geo.shieldChamfer;
  const botLeft = chamferBottom ? r3(rIn + c) : rIn;
  const botRight = chamferBottom ? r3(rOut - c) : rOut;
  const topLeft = chamferBottom ? rIn : r3(rIn + c);
  const topRight = chamferBottom ? rOut : r3(rOut - c);
  const zChBot = r3(z0 + c);
  const zChTop = r3(z1 - c);
  return {
    start: { x: botLeft, y: z0 },
    segments: [
      { kind: 'line', to: { x: botRight, y: z0 } },
      { kind: 'line', to: { x: rOut, y: chamferBottom ? zChBot : zChTop } },
      { kind: 'line', to: { x: topRight, y: z1 } },
      { kind: 'line', to: { x: topLeft, y: z1 } },
      { kind: 'line', to: { x: rIn, y: chamferBottom ? zChBot : zChTop } },
      { kind: 'line', to: { x: botLeft, y: z0 } },
    ],
  };
}

function emitBearingCage(b: RuggedPlanBuilder, geo: BearingGeometry): void {
  const { rCageIn, rCageOut, cageBaseBotZ, cageBaseTopZ, rPitch, cagePostDia, cagePostTopZ } = geo;
  const c = r3(Math.min(geo.dims.edgeChamfer, (cageBaseTopZ - cageBaseBotZ) * 0.4));
  const ringContour: ParametricContourBuildSpec = {
    start: { x: r3(rCageIn + c), y: cageBaseBotZ },
    segments: [
      { kind: 'line', to: { x: r3(rCageOut - c), y: cageBaseBotZ } },
      { kind: 'line', to: { x: rCageOut, y: r3(cageBaseBotZ + c) } },
      { kind: 'line', to: { x: rCageOut, y: cageBaseTopZ } },
      { kind: 'line', to: { x: rCageIn, y: cageBaseTopZ } },
      { kind: 'line', to: { x: rCageIn, y: r3(cageBaseBotZ + c) } },
      { kind: 'line', to: { x: r3(rCageIn + c), y: cageBaseBotZ } },
    ],
  };
  b.revolveStep({
    body: 'cage',
    name: 'Cage Base Ring',
    op: 'new',
    base: 'YZ',
    axis: 'z',
    contours: [ringContour],
  });
  const overlap = 0.15;
  const postStartZ = r3(cageBaseTopZ - overlap);
  const postHeight = r3(cagePostTopZ - postStartZ);
  const postPlane = b.plane('XY', postStartZ, 'Cage Posts Plane');
  const n = geo.dims.ballCount;
  const circles = Array.from({ length: n }, (_, i) => {
    // Balls occupy YZ +y axis first (world x=0, y=rPitch -> +90 deg from +X); midpoints sit half a step offset.
    const ang = Math.PI / 2 + ((i + 0.5) * 2 * Math.PI) / n;
    return {
      x: r3(rPitch * Math.cos(ang)),
      y: r3(rPitch * Math.sin(ang)),
      d: cagePostDia,
    };
  });
  b.step({
    body: 'cage',
    name: 'Cage Retainer Posts',
    op: 'add',
    base: 'XY',
    planeId: postPlane,
    distance: postHeight,
    direction: 'positive',
    circles,
  });
}

function emitBearingParts(b: RuggedPlanBuilder, geo: BearingGeometry): void {
  const { dims } = geo;
  b.revolveStep({
    body: 'innerRing',
    name: 'Inner Ring',
    op: 'new',
    base: 'YZ',
    axis: 'z',
    contours: [buildInnerRingContour(geo)],
  });
  b.revolveStep({
    body: 'outerRing',
    name: 'Outer Ring',
    op: 'new',
    base: 'YZ',
    axis: 'z',
    contours: [buildOuterRingContour(geo)],
  });
  if (dims.engraveGap) emitBearingRimEngrave(b, geo, 'outerRing');
  b.revolveStep({
    body: 'ball',
    name: 'Bearing Ball',
    op: 'new',
    base: 'YZ',
    axisLine: {
      start: { x: geo.rPitch, y: r3(geo.zMid - geo.rBallEff) },
      end: { x: geo.rPitch, y: r3(geo.zMid + geo.rBallEff) },
    },
    contours: [buildBallContour(geo)],
  });
  b.circularPatternStep({
    body: 'ball',
    name: 'Bearing Balls Pattern',
    count: dims.ballCount,
    axis: 'z',
    result: 'new-bodies',
  });
  if (dims.shields) {
    b.revolveStep({
      body: 'shieldBottom',
      name: 'Bottom ZZ Shield',
      op: 'new',
      base: 'YZ',
      axis: 'z',
      contours: [buildShieldContour(geo, 0, geo.shieldThick, true)],
    });
    b.revolveStep({
      body: 'shieldTop',
      name: 'Top ZZ Shield',
      op: 'new',
      base: 'YZ',
      axis: 'z',
      contours: [buildShieldContour(geo, r3(dims.width - geo.shieldThick), dims.width, false)],
    });
  }
  if (dims.cage) emitBearingCage(b, geo);
}

/** Builds parametric features for metric deep-groove ball bearings (623..6201 + custom size). */
export function buildBearingPlan(
  values: Readonly<Record<string, number | string | boolean>>,
  meta: PlanMeta,
  displayUnit: DisplayUnit = 'mm',
): ParametricPlanResult {
  const dims = readBearingDims(values);
  const errors = validateBearingDims(dims);
  if (errors.length > 0) {
    return { valid: false, errors, warnings: [], summaryLines: [], input: null };
  }
  const geo = computeBearingGeometry(dims);
  const b = new RuggedPlanBuilder(meta.idGen);
  emitBearingParts(b, geo);

  const bodyCount = 2 + dims.ballCount + (dims.shields ? 2 : 0) + (dims.cage ? 1 : 0);
  const sizeLabel = dims.sizePreset === 'custom' ? 'Custom bearing' : dims.sizePreset;
  const modeLabel = dims.mode === 'print-in-place' ? 'Print in place' : 'Replica';
  const unitNote = displayUnit === 'in' ? ' (in)' : '';
  const summaryLines = [
    `${sizeLabel} ${modeLabel}${unitNote}: ${String(dims.bore)} x ${String(dims.outerDia)} x ${String(dims.width)} mm`,
    `Balls: ${String(dims.ballCount)} x ${String(r3(geo.rBallEff * 2))} mm eff. (nominal ${String(dims.ballDia)} mm, pitch ${String(dims.pitchDia)} mm)`,
    `Ease gap: ${dims.easeGap.toFixed(2)} mm/side · ${String(dims.edgeChamfer)} mm bottom chamfers`,
    `Separate bodies: ${String(bodyCount)}${dims.shields ? ' + ZZ shields' : ''}${dims.cage ? ' + cage' : ''}${dims.engraveGap ? ' · engraved' : ''} · Lay flat`,
  ];

  return {
    valid: true,
    errors: [],
    warnings: [],
    summaryLines,
    input: {
      instanceId: meta.instanceId,
      definitionId: meta.definitionId,
      name: meta.name,
      componentId: meta.componentId,
      values: meta.values,
      updatedAt: Date.now(),
      planes: b.planes,
      sketches: b.sketches,
      features: b.features,
    },
  };
}
