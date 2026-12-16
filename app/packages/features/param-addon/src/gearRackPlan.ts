import type { DisplayUnit, ParametricContourBuildSpec, ParametricContourSegment } from '@3da/core';
import type { ParametricPlanResult } from './buildParametricPlan';
import { computeGearGeometry, validateGearDims, type GearDims } from './gearInvolute';
import { readRackDims, validateRackDims, type GearRackDims } from './gearPairFields';
import { emitGearSolidAt } from './gearSolidEmitter';
import { formatParamLength } from './paramUnits';
import { RuggedPlanBuilder, type PlanMeta } from './ruggedBoxBuilder';
import { r3 } from './ruggedBoxDims';

function computeRackPitchMetrics(dims: GearDims, rack: GearRackDims) {
  const m = dims.module;
  const pitch = Math.PI * m;
  const alpha = (dims.pressureAngleDeg * Math.PI) / 180;
  const yPitch = rack.rackHeight - m;
  const yRoot = rack.rackHeight - 2.25 * m;
  const nTeeth = Math.max(2, Math.floor((rack.rackLength - 0.6 * m) / pitch));
  return { m, pitch, alpha, yPitch, yRoot, nTeeth };
}

/** Builds a CCW planar ISO 53 basic rack contour centered along X with teeth pointing +Y. */
export function buildRackContour(
  dims: GearDims,
  rack: GearRackDims,
  insetMm = 0,
): ParametricContourBuildSpec {
  const { m, pitch, alpha, yRoot, nTeeth } = computeRackPitchMetrics(dims, rack);
  const cosA = Math.cos(alpha);
  const tanA = Math.tan(alpha);
  const xMin = r3(-rack.rackLength / 2 + insetMm);
  const xMax = r3(rack.rackLength / 2 - insetMm);
  const yBot = r3(insetMm);
  const yRootEff = r3(yRoot + insetMm);
  const yTipEff = r3(rack.rackHeight - insetMm);
  const wPitch = Math.max(0.2 * m, pitch / 4 - dims.easeBacklash / 2);
  const xTipHalf = Math.max(0.05 * m, wPitch - m * tanA - insetMm / cosA);
  const xRootHalf = Math.min(pitch * 0.48 - 0.04 * m, wPitch + 1.25 * m * tanA - insetMm / cosA);

  const pts: { readonly x: number; readonly y: number }[] = [
    { x: xMin, y: yBot },
    { x: xMax, y: yBot },
    { x: xMax, y: yRootEff },
  ];
  for (let k = nTeeth - 1; k >= 0; k -= 1) {
    const xc = (k - (nTeeth - 1) / 2) * pitch;
    pts.push({ x: r3(xc + xRootHalf), y: yRootEff });
    pts.push({ x: r3(xc + xTipHalf), y: yTipEff });
    pts.push({ x: r3(xc - xTipHalf), y: yTipEff });
    pts.push({ x: r3(xc - xRootHalf), y: yRootEff });
  }
  pts.push({ x: xMin, y: yRootEff });

  const start = pts[0] ?? { x: xMin, y: yBot };
  const segments: ParametricContourSegment[] = [
    ...pts.slice(1).map((p) => ({ kind: 'line' as const, to: p })),
    { kind: 'line' as const, to: start },
  ];
  return { start, segments };
}

function emitRackBody(b: RuggedPlanBuilder, dims: GearDims, rack: GearRackDims): void {
  const { faceWidth, toothChamfer } = dims;
  const { yRoot } = computeRackPitchMetrics(dims, rack);
  if (toothChamfer > 0.01) {
    const c = r3(toothChamfer);
    const bevel = buildRackContour(dims, rack, c);
    const full = buildRackContour(dims, rack, 0);
    const pLow = b.plane('XY', c, 'Rack Chamfer Bottom');
    const pHigh = b.plane('XY', r3(faceWidth - c), 'Rack Chamfer Top');
    const pTop = b.plane('XY', faceWidth, 'Rack Top Face');
    b.loftStep({
      body: 'rack',
      name: 'Linear Rack',
      op: 'new',
      ruled: true,
      profileA: { name: 'Rack Bottom Bevel', base: 'XY', contours: [bevel] },
      midProfiles: [
        { name: 'Rack Lower Full', base: 'XY', planeId: pLow, contours: [full] },
        { name: 'Rack Upper Full', base: 'XY', planeId: pHigh, contours: [full] },
      ],
      profileB: { name: 'Rack Top Bevel', base: 'XY', planeId: pTop, contours: [bevel] },
    });
  } else {
    b.step({
      body: 'rack',
      name: 'Linear Rack',
      op: 'new',
      base: 'XY',
      distance: faceWidth,
      direction: 'positive',
      contours: [buildRackContour(dims, rack, 0)],
    });
  }

  if (rack.rackMountHoles) {
    const holeD = r3(Math.min(3.4, Math.max(2.0, yRoot * 0.52)));
    const holeY = r3(yRoot * 0.5);
    const xOff = r3(rack.rackLength / 2 - Math.max(4.5, holeD * 1.4));
    const holePlane = b.plane('XY', r3(faceWidth + 1), 'Rack Mounting Holes Plane');
    b.step({
      body: 'rack',
      name: 'Rack Mounting Holes',
      op: 'cut',
      base: 'XY',
      planeId: holePlane,
      distance: r3(faceWidth + 2),
      direction: 'negative',
      circles: [
        { x: -xOff, y: holeY, d: holeD },
        { x: xOff, y: holeY, d: holeD },
      ],
    });
  }
}

export function buildGearRackPlan(
  dims: GearDims,
  meta: PlanMeta,
  displayUnit: DisplayUnit,
): ParametricPlanResult {
  const rack = readRackDims(meta.values);
  const errors = validateRackDims(dims, rack);
  const warnings: string[] = [];
  const { pitch, yPitch, nTeeth } = computeRackPitchMetrics(dims, rack);

  const pinionDims: GearDims = {
    ...dims,
    gearType: 'spur',
    sizeMode: 'module',
    hubEnabled: false,
    lighteningHoles: 0,
  };
  const pinionGeo = computeGearGeometry(pinionDims);
  if (rack.rackIncludePinion) {
    const pCheck = validateGearDims(pinionGeo);
    errors.push(...pCheck.errors);
    warnings.push(...pCheck.warnings);
  }
  if (errors.length > 0) {
    return { valid: false, errors, warnings, summaryLines: [], input: null };
  }

  const b = new RuggedPlanBuilder(meta.idGen);
  emitRackBody(b, dims, rack);

  if (rack.rackIncludePinion) {
    const rot = nTeeth % 2 === 1 ? -Math.PI / 2 + Math.PI / pinionGeo.dims.teeth : -Math.PI / 2;
    const pinionCy = r3(
      yPitch + pinionGeo.rp + dims.profileShift * dims.module + dims.easeBacklash,
    );
    emitGearSolidAt(b, pinionGeo, {
      body: 'pinion',
      cx: 0,
      cy: pinionCy,
      baseRotRad: rot,
      labelPrefix: 'Pinion',
    });
  }

  const u = displayUnit;
  const solidLabel = rack.rackIncludePinion
    ? `2 watertight solids (Rack + ${String(pinionGeo.dims.teeth)}T Pinion)`
    : '1 watertight solid';
  return {
    valid: true,
    errors: [],
    warnings,
    summaryLines: [
      `Linear Rack · m ${String(r3(dims.module))} · ${String(nTeeth)} teeth · Pitch ${formatParamLength(pitch, u, 2)} · PA ${String(dims.pressureAngleDeg)}°`,
      `Length ${formatParamLength(rack.rackLength, u, 1)} · Height ${formatParamLength(rack.rackHeight, u, 1)} · Face ${formatParamLength(dims.faceWidth, u, 1)} · ${rack.rackMountHoles ? '2 M3 end holes' : 'No mount holes'}`,
      `Ease backlash ${formatParamLength(dims.easeBacklash, u, 2)} · ${solidLabel} · Lay flat`,
    ],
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
