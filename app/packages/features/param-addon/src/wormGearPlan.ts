import type { DisplayUnit, ParametricContourBuildSpec, ParametricContourSegment } from '@3da/core';
import type { ParametricPlanResult } from './buildParametricPlan';
import {
  buildDFlatBoreContour,
  buildKeywayBoreContour,
  buildSpurGearContour,
  computeGearGeometry,
  GEAR_DEFAULTS,
  type GearGeometry,
} from './gearInvolute';
import { formatParamLength } from './paramUnits';
import { RuggedPlanBuilder, type LoftProfileSpec, type PlanMeta } from './ruggedBoxBuilder';
import { r3 } from './ruggedBoxDims';
import {
  computeWormGearGeometry,
  readWormGearDims,
  resolveBoreInscribedDia,
  validateWormGearDims,
  type WormBoreType,
  type WormGearGeometry,
} from './wormGearMath';
import { buildThroatedWheelLoftSections } from './wormGearThroat';

function translateContour(
  spec: ParametricContourBuildSpec,
  dx: number,
  dy: number,
): ParametricContourBuildSpec {
  const shift = (pt: { readonly x: number; readonly y: number }) => ({
    x: r3(pt.x + dx),
    y: r3(pt.y + dy),
  });
  const segments: ParametricContourSegment[] = spec.segments.map((seg) =>
    seg.kind === 'arc'
      ? { kind: 'arc' as const, mid: shift(seg.mid), to: shift(seg.to) }
      : { kind: 'line' as const, to: shift(seg.to) },
  );
  return { start: shift(spec.start), segments };
}

function buildBoreSpec(
  boreType: WormBoreType,
  boreDia: number,
  cx: number,
  cy: number,
): {
  readonly circles?: readonly { readonly x: number; readonly y: number; readonly d: number }[];
  readonly polygons?: readonly {
    readonly x: number;
    readonly y: number;
    readonly r: number;
    readonly sides: number;
  }[];
  readonly contours?: readonly ParametricContourBuildSpec[];
} {
  if (boreType === 'round') {
    return { circles: [{ x: r3(cx), y: r3(cy), d: r3(boreDia) }] };
  }
  if (boreType === 'hex') {
    return { polygons: [{ x: r3(cx), y: r3(cy), r: r3(boreDia / Math.sqrt(3)), sides: 6 }] };
  }
  if (boreType === 'd-flat') {
    const flatDepth = r3(Math.max(0.2, Math.min(1.5, boreDia * 0.1)));
    return { contours: [translateContour(buildDFlatBoreContour(boreDia, flatDepth), cx, cy)] };
  }
  const kwWidth = r3(Math.max(1.2, Math.round(boreDia * 0.28 * 2) / 2));
  const kwDepth = r3(Math.max(0.5, Math.min(3.5, boreDia * 0.18)));
  return {
    contours: [translateContour(buildKeywayBoreContour(boreDia, kwWidth, kwDepth), cx, cy)],
  };
}

function buildWheelGearGeometry(geo: WormGearGeometry): GearGeometry {
  const { dims } = geo;
  return computeGearGeometry({
    ...GEAR_DEFAULTS,
    gearType: 'spur',
    helixAngleDeg: 0,
    helixHand: 'right',
    sizeMode: 'module',
    module: geo.moduleMm,
    pitchDia: geo.d2,
    teeth: geo.z2,
    pressureAngleDeg: geo.alphaDeg,
    faceWidth: geo.effectiveWheelFaceWidthMm,
    profileShift: 0,
    easeBacklash: r3(dims.wormEase * 0.5),
    toothChamfer: dims.wheelChamfer,
    boreType: dims.wheelBoreType,
    boreDia: dims.wheelBoreDia,
    hubEnabled: dims.wheelHubEnabled,
    hubDia: dims.wheelHubDia,
    hubLength: dims.wheelHubLength,
    lighteningHoles: 0,
  });
}

function buildWheelLoftSections(b: RuggedPlanBuilder, geo: WormGearGeometry): LoftProfileSpec[] {
  const { dims } = geo;
  const wheelGeo = buildWheelGearGeometry(geo);
  const w = geo.effectiveWheelFaceWidthMm;
  const zMid = w / 2;
  const handSign = dims.wormHand === 'left' ? -1 : 1;
  const rotMid = Math.PI / 2 + Math.PI / geo.z2;
  const rotAt = (z: number): number =>
    rotMid + handSign * (((z - zMid) * Math.tan(geo.leadAngleRad)) / Math.max(1e-4, geo.r2));

  if (dims.wormType === 'single-enveloping') {
    return buildThroatedWheelLoftSections(b, geo, wheelGeo, rotAt);
  }

  const totalArc = Math.abs(w * Math.tan(geo.leadAngleRad));
  const midSteps = Math.max(
    4,
    Math.min(10, Math.ceil(totalArc / Math.max(0.5, 0.65 * geo.moduleMm))),
  );
  const c = dims.wheelChamfer > 0.01 ? r3(dims.wheelChamfer) : 0;

  const sections: LoftProfileSpec[] = [];
  if (c > 0) {
    sections.push({
      name: 'Wheel Bottom Bevel',
      base: 'XY',
      contours: [buildSpurGearContour(wheelGeo, { insetMm: c, rotationRad: rotAt(0) })],
    });
    const span = w - 2 * c;
    for (let i = 0; i <= midSteps; i += 1) {
      const z = r3(c + (span * i) / midSteps);
      sections.push({
        name: `Wheel Sec ${String(i)}`,
        base: 'XY',
        planeId: b.plane('XY', z, `Wheel Z ${String(z)}`),
        contours: [buildSpurGearContour(wheelGeo, { rotationRad: rotAt(z) })],
      });
    }
    sections.push({
      name: 'Wheel Top Bevel',
      base: 'XY',
      planeId: b.plane('XY', r3(w), `Wheel Top ${String(r3(w))}`),
      contours: [buildSpurGearContour(wheelGeo, { insetMm: c, rotationRad: rotAt(w) })],
    });
  } else {
    for (let i = 0; i <= midSteps; i += 1) {
      const z = r3((w * i) / midSteps);
      sections.push({
        name: `Wheel Sec ${String(i)}`,
        base: 'XY',
        planeId: z > 1e-4 ? b.plane('XY', z, `Wheel Z ${String(z)}`) : undefined,
        contours: [buildSpurGearContour(wheelGeo, { rotationRad: rotAt(z) })],
      });
    }
  }
  return sections;
}

function emitWormWheelBody(b: RuggedPlanBuilder, geo: WormGearGeometry): void {
  const { dims } = geo;
  const w = geo.effectiveWheelFaceWidthMm;
  const sections = buildWheelLoftSections(b, geo);
  const first = sections[0];
  const last = sections[sections.length - 1];
  if (first && last && sections.length >= 2) {
    b.loftStep({
      body: 'wheel',
      name: 'Worm Wheel Teeth',
      op: 'new',
      ruled: true,
      profileA: first,
      midProfiles: sections.slice(1, -1),
      profileB: last,
    });
  }

  if (dims.wheelHubEnabled) {
    const overlap = 0.2;
    b.step({
      body: 'wheel',
      name: 'Wheel Hub Boss',
      op: 'add',
      base: 'XY',
      planeId: b.plane('XY', r3(w - overlap), 'Wheel Hub Base'),
      distance: r3(dims.wheelHubLength + overlap),
      direction: 'positive',
      circles: [{ x: 0, y: 0, d: r3(dims.wheelHubDia) }],
    });
  }

  const totalZ = dims.wheelHubEnabled ? w + dims.wheelHubLength : w;
  b.step({
    body: 'wheel',
    name: 'Wheel Shaft Bore',
    op: 'cut',
    base: 'XY',
    planeId: b.plane('XY', r3(totalZ + 1), 'Wheel Bore Cut Plane'),
    distance: r3(totalZ + 2),
    direction: 'negative',
    ...buildBoreSpec(dims.wheelBoreType, dims.wheelBoreDia, 0, 0),
  });
}

function buildWormToothContour(geo: WormGearGeometry): ParametricContourBuildSpec {
  const m = geo.moduleMm;
  const rRootEmbed = Math.max(0.8, geo.rf1 - 0.15 * m);
  const sPitch = geo.axialPitchMm * 0.5 - geo.dims.wormEase * 0.5;
  const tanA = Math.tan(geo.alphaRad);
  const hwTip = Math.max(0.08 * m, sPitch * 0.5 - (geo.ra1 - geo.r1) * tanA);
  const hwRoot = Math.min(geo.axialPitchMm * 0.46, sPitch * 0.5 + (geo.r1 - rRootEmbed) * tanA);
  const p0 = { x: r3(rRootEmbed), y: r3(-hwRoot) };
  const p1 = { x: r3(geo.ra1), y: r3(-hwTip) };
  const p2 = { x: r3(geo.ra1), y: r3(hwTip) };
  const p3 = { x: r3(rRootEmbed), y: r3(hwRoot) };
  return {
    start: p0,
    segments: [
      { kind: 'line', to: p1 },
      { kind: 'line', to: p2 },
      { kind: 'line', to: p3 },
      { kind: 'line', to: p0 },
    ],
  };
}

function emitWormHelixThread(b: RuggedPlanBuilder, geo: WormGearGeometry): void {
  const { dims } = geo;
  const zMid = geo.effectiveWheelFaceWidthMm / 2;
  const cy = geo.centerDistEffMm;
  const nLeads = Math.ceil(dims.wormLength / 2 / geo.leadMm) + 1;
  const xStart = -nLeads * geo.leadMm;
  const totalSpan = 2 * nLeads * geo.leadMm;
  const centerMm = { x: r3(xStart), y: r3(cy), z: r3(zMid) };
  const trimMin = nLeads * geo.leadMm - dims.wormLength / 2;
  const trimMax = nLeads * geo.leadMm + dims.wormLength / 2;
  const c = dims.wormChamfer > 0.01 ? r3(dims.wormChamfer) : 0;

  b.helixSweepStep({
    body: 'worm',
    name: 'Worm Helical Thread',
    op: 'add',
    contour: buildWormToothContour(geo),
    originMm: centerMm,
    xAxis: { x: 0, y: -1, z: 0 },
    normal: { x: 0, y: 0, z: 1 },
    helix: {
      pitchMm: r3(geo.leadMm),
      heightMm: r3(totalSpan),
      radiusMm: r3((Math.max(0.8, geo.rf1 - 0.15 * geo.moduleMm) + geo.ra1) * 0.5),
      centerMm,
      axis: { x: 1, y: 0, z: 0 },
      leftHand: dims.wormHand === 'left',
      starts: geo.z1,
      trimRangeMm: {
        minAxialMm: r3(trimMin),
        maxAxialMm: r3(trimMax),
        outerRadiusMm: r3(geo.ra1 + 2),
      },
      ...(c > 0
        ? {
            startChamferMm: c,
            endChamferMm: c,
            chamferAngleDeg: 45,
            chamferOuterRadiusMm: r3(geo.ra1),
          }
        : {}),
    },
  });
}

function emitWormBody(b: RuggedPlanBuilder, geo: WormGearGeometry): void {
  const { dims } = geo;
  const zMid = geo.effectiveWheelFaceWidthMm / 2;
  const cy = geo.centerDistEffMm;
  const xMin = -dims.wormLength / 2;
  const xMax = dims.wormLength / 2;

  const seamAng = (23 * Math.PI) / 180;
  const wormCorePlane = b.customPlane('Worm Core Start', {
    originMm: { x: r3(xMin), y: r3(cy), z: r3(zMid) },
    xAxis: { x: 0, y: r3(Math.cos(seamAng)), z: r3(Math.sin(seamAng)) },
    normal: { x: 1, y: 0, z: 0 },
  });
  b.step({
    body: 'worm',
    name: 'Cylindrical Worm',
    op: 'new',
    base: 'YZ',
    planeId: wormCorePlane,
    distance: r3(dims.wormLength),
    direction: 'positive',
    circles: [{ x: 0, y: 0, d: r3(2 * geo.rf1) }],
  });

  emitWormHelixThread(b, geo);

  if (dims.wormHubEnabled) {
    const overlap = 0.2;
    b.step({
      body: 'worm',
      name: 'Worm Hub Boss',
      op: 'add',
      base: 'YZ',
      planeId: b.plane('YZ', r3(xMax - overlap), 'Worm Hub Base'),
      distance: r3(dims.wormHubLength + overlap),
      direction: 'positive',
      circles: [{ x: r3(cy), y: r3(zMid), d: r3(dims.wormHubDia) }],
    });
  }

  const totalLen = dims.wormLength + (dims.wormHubEnabled ? dims.wormHubLength : 0);
  const cutX = xMax + (dims.wormHubEnabled ? dims.wormHubLength : 0) + 1;
  b.step({
    body: 'worm',
    name: 'Worm Shaft Bore',
    op: 'cut',
    base: 'YZ',
    planeId: b.plane('YZ', r3(cutX), 'Worm Bore Cut Plane'),
    distance: r3(totalLen + 2),
    direction: 'negative',
    ...buildBoreSpec(dims.wormBoreType, dims.wormBoreDia, cy, zMid),
  });
}

interface FrameGeometryBounds {
  readonly zMid: number;
  readonly cy: number;
  readonly wheelPinDia: number;
  readonly wormPinDia: number;
  readonly zPlateTop: number;
  readonly stanchionT: number;
  readonly frameXMin: number;
  readonly frameXMax: number;
  readonly wormXMax: number;
  readonly yStanchionStart: number;
  readonly yStanchionEnd: number;
}

function emitFrameStanchionsAndJournals(
  b: RuggedPlanBuilder,
  geo: WormGearGeometry,
  bounds: FrameGeometryBounds,
): void {
  const { dims } = geo;
  const stanchionTop = r3(bounds.zMid + bounds.wormPinDia * 0.5 + 3.0);
  b.step({
    body: 'frame',
    name: 'Worm Stanchions',
    op: 'add',
    base: 'XY',
    planeId: b.plane('XY', r3(bounds.zPlateTop - 0.5), 'Stanchions Base'),
    distance: r3(stanchionTop - bounds.zPlateTop + 0.5),
    direction: 'positive',
    rects: [
      {
        x: r3(bounds.frameXMin),
        y: bounds.yStanchionStart,
        w: bounds.stanchionT,
        h: r3(bounds.yStanchionEnd - bounds.yStanchionStart),
      },
      {
        x: r3(bounds.wormXMax + dims.wormEase),
        y: bounds.yStanchionStart,
        w: bounds.stanchionT,
        h: r3(bounds.yStanchionEnd - bounds.yStanchionStart),
      },
    ],
  });

  b.step({
    body: 'frame',
    name: 'Worm Shaft Journal',
    op: 'add',
    base: 'YZ',
    planeId: b.plane('YZ', r3(bounds.frameXMin + 0.5), 'Worm Pin Start'),
    distance: r3(bounds.frameXMax - bounds.frameXMin - 1.0),
    direction: 'positive',
    circles: [{ x: r3(bounds.cy), y: r3(bounds.zMid), d: bounds.wormPinDia }],
  });
}

function emitPrintInPlaceFrame(b: RuggedPlanBuilder, geo: WormGearGeometry): void {
  const { dims } = geo;
  if (dims.wormBuildLayout !== 'print-in-place') return;

  const zMid = geo.effectiveWheelFaceWidthMm / 2;
  const cy = geo.centerDistEffMm;
  const wheelTotalZ =
    geo.effectiveWheelFaceWidthMm + (dims.wheelHubEnabled ? dims.wheelHubLength : 0);
  const wheelPinDia = r3(
    Math.max(
      2.0,
      resolveBoreInscribedDia(dims.wheelBoreType, dims.wheelBoreDia) - 2 * dims.wormEase,
    ),
  );
  const wormPinDia = r3(
    Math.max(2.0, resolveBoreInscribedDia(dims.wormBoreType, dims.wormBoreDia) - 2 * dims.wormEase),
  );

  const stanchionT = 5.0;
  const wormXMin = -dims.wormLength / 2;
  const wormXMax = dims.wormLength / 2 + (dims.wormHubEnabled ? dims.wormHubLength : 0);
  const frameXMin = wormXMin - dims.wormEase - stanchionT;
  const frameXMax = wormXMax + dims.wormEase + stanchionT;

  const zPlateTop = r3(Math.min(-dims.wormEase - 0.5, zMid - geo.ra1 - dims.wormEase - 1.2));
  const plateT = 4.0;
  const plateXMin = r3(Math.min(-wheelPinDia - 4, frameXMin));
  const plateXMax = r3(Math.max(wheelPinDia + 4, frameXMax));
  const yStanchionStart = r3(
    Math.max(geo.wheelOuterRadiusMm + 1.2, cy - Math.max(5.5, wormPinDia * 0.5 + 3)),
  );
  const yStanchionEnd = r3(cy + Math.max(6.0, wormPinDia * 0.5 + 3.5));
  const plateYMin = r3(-(wheelPinDia * 0.5 + 4));

  b.step({
    body: 'frame',
    name: 'Worm Pair Base Plate',
    op: 'new',
    base: 'XY',
    planeId: b.plane('XY', r3(zPlateTop - plateT), 'Frame Base Bottom'),
    distance: plateT,
    direction: 'positive',
    rects: [
      {
        x: plateXMin,
        y: plateYMin,
        w: r3(plateXMax - plateXMin),
        h: r3(yStanchionEnd - plateYMin),
      },
    ],
  });

  b.step({
    body: 'frame',
    name: 'Wheel Shaft Journal',
    op: 'add',
    base: 'XY',
    planeId: b.plane('XY', r3(zPlateTop - 0.5), 'Wheel Pin Base'),
    distance: r3(wheelTotalZ - zPlateTop + 2.5),
    direction: 'positive',
    circles: [{ x: 0, y: 0, d: wheelPinDia }],
  });

  emitFrameStanchionsAndJournals(b, geo, {
    zMid,
    cy,
    wheelPinDia,
    wormPinDia,
    zPlateTop,
    stanchionT,
    frameXMin,
    frameXMax,
    wormXMax,
    yStanchionStart,
    yStanchionEnd,
  });
}

export function buildWormGearPlan(
  rawValues: Readonly<Record<string, number | string | boolean>>,
  meta: PlanMeta,
  displayUnit: DisplayUnit = 'mm',
): ParametricPlanResult {
  const dims = readWormGearDims(rawValues);
  const geo = computeWormGearGeometry(dims);
  const { errors, warnings } = validateWormGearDims(geo);
  if (errors.length > 0) {
    return { valid: false, errors, warnings, summaryLines: [], input: null };
  }
  const b = new RuggedPlanBuilder(meta.idGen);
  emitWormWheelBody(b, geo);
  emitWormBody(b, geo);
  emitPrintInPlaceFrame(b, geo);

  const u = displayUnit;
  const ratioStr = Number.isInteger(geo.ratio)
    ? `${String(geo.ratio)}:1`
    : `${geo.ratio.toFixed(2)}:1`;
  const lockTag = geo.staticallySelfLocking ? 'Static self-locking' : 'Back-drivable';
  const bodiesCount = dims.wormBuildLayout === 'print-in-place' ? 3 : 2;

  const typeSummary =
    dims.wormType === 'single-enveloping'
      ? `Single-enveloping · dt=${formatParamLength(geo.throatDiaMm, u, 2)} · rt=${formatParamLength(geo.throatRadiusMm, u, 2)} · wrap=${String(r3(geo.wrapAngleDeg))}° · OD=${formatParamLength(geo.wheelOuterDiaMm, u, 2)} · face=${formatParamLength(geo.effectiveWheelFaceWidthMm, u, 2)}`
      : `q=${String(r3(geo.q))} (Worm Ø ${formatParamLength(geo.d1, u, 2)} / OD ${formatParamLength(2 * geo.ra1, u, 2)}) · Wheel Ø ${formatParamLength(geo.d2, u, 2)} (OD ${formatParamLength(2 * geo.ra2, u, 2)})`;

  return {
    valid: true,
    errors: [],
    warnings,
    summaryLines: [
      `Ratio ${ratioStr} (z1=${String(geo.z1)} -> z2=${String(geo.z2)}) · m ${String(r3(geo.moduleMm))} · PA ${String(geo.alphaDeg)}° · ${dims.wormHand === 'left' ? 'Left' : 'Right'} hand`,
      typeSummary,
      `Lead γ=${geo.leadAngleDeg.toFixed(2)}° · Center dist a=${formatParamLength(geo.centerDistNomMm, u, 2)} (+${formatParamLength(dims.wormEase, u, 2)} ease = ${formatParamLength(geo.centerDistEffMm, u, 2)})`,
      `${lockTag} (μ=${String(geo.frictionMu)}, φ=${geo.frictionAngleDeg.toFixed(2)}° — not a brake) · ${String(bodiesCount)} watertight solids · Lay flat`,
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
