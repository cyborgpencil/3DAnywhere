import type { DisplayUnit, ParametricContourBuildSpec } from '@3da/core';
import type { ParametricPlanResult } from './buildParametricPlan';
import {
  buildDFlatBoreContour,
  buildGearSectionContour,
  buildKeywayBoreContour,
  buildSpurGearContour,
  computeGearGeometry,
  readGearDims,
  validateGearDims,
  type GearGeometry,
} from './gearInvolute';
import { formatParamLength } from './paramUnits';
import { RuggedPlanBuilder, type LoftProfileSpec, type PlanMeta } from './ruggedBoxBuilder';
import { r3 } from './ruggedBoxDims';

/** Computes planar rotation angle (rad) at axial height `zMm` for spur, helical, or herringbone teeth. */
export function computeGearTwistRad(geo: GearGeometry, zMm: number): number {
  const { gearType, helixHand, faceWidth } = geo.dims;
  if (gearType === 'spur') return 0;
  const handSign = helixHand === 'left' ? -1 : 1;
  const tanB = Math.tan(geo.helixAngleRad);
  const effZ = gearType === 'herringbone' ? (zMm <= faceWidth * 0.5 ? zMm : faceWidth - zMm) : zMm;
  return (handSign * effZ * tanB) / geo.rp;
}

function buildTwistedStations(
  geo: GearGeometry,
): readonly { readonly z: number; readonly inset: number; readonly label: string }[] {
  const { gearType, faceWidth, toothChamfer } = geo.dims;
  const hasChamfer = toothChamfer > 0.01;
  const c = hasChamfer ? r3(toothChamfer) : 0;
  const zLow = c;
  const zHigh = hasChamfer ? r3(faceWidth - c) : faceWidth;
  const peakDeg = Math.abs((geo.totalTwistRad * 180) / Math.PI);
  const stations: { readonly z: number; readonly inset: number; readonly label: string }[] = [];
  if (hasChamfer) stations.push({ z: 0, inset: c, label: 'Gear Bottom Bevel' });

  if (gearType === 'herringbone') {
    const halfW = r3(faceWidth * 0.5);
    const nHalf = Math.max(2, Math.min(4, Math.ceil(peakDeg / 5)));
    for (let i = 0; i <= nHalf; i += 1) {
      const z = r3(zLow + ((halfW - zLow) * i) / nHalf);
      stations.push({
        z,
        inset: 0,
        label: i === nHalf ? 'Gear Mid Chevron' : `Gear Lower ${String(i)}`,
      });
    }
    for (let i = 1; i <= nHalf; i += 1) {
      const z = r3(halfW + ((zHigh - halfW) * i) / nHalf);
      stations.push({ z, inset: 0, label: `Gear Upper ${String(i)}` });
    }
  } else {
    const nSteps = Math.max(2, Math.min(6, Math.ceil(peakDeg / 5)));
    for (let i = 0; i <= nSteps; i += 1) {
      const z = r3(zLow + ((zHigh - zLow) * i) / nSteps);
      stations.push({ z, inset: 0, label: `Gear Helical ${String(i)}` });
    }
  }
  if (hasChamfer) stations.push({ z: r3(faceWidth), inset: c, label: 'Gear Top Bevel' });
  return stations;
}

function emitTwistedGearBody(b: RuggedPlanBuilder, geo: GearGeometry): void {
  const stations = buildTwistedStations(geo);
  const profiles: LoftProfileSpec[] = stations.map((st, idx) => ({
    name: st.label,
    base: 'XY',
    planeId: idx === 0 && st.z === 0 ? undefined : b.plane('XY', st.z, `${st.label} Plane`),
    contours: [
      buildGearSectionContour(geo, {
        insetMm: st.inset,
        rotationRad: computeGearTwistRad(geo, st.z),
      }),
    ],
  }));
  const first = profiles[0];
  const last = profiles[profiles.length - 1];
  if (!first || !last || profiles.length < 2) return;
  b.loftStep({
    body: 'gear',
    name: geo.dims.gearType === 'herringbone' ? 'Herringbone Gear Teeth' : 'Helical Gear Teeth',
    op: 'new',
    ruled: true,
    profileA: first,
    midProfiles: profiles.slice(1, -1),
    profileB: last,
  });
}

function emitGearTeethAndHub(b: RuggedPlanBuilder, geo: GearGeometry): void {
  const { gearType, faceWidth, toothChamfer } = geo.dims;
  if (gearType !== 'spur') {
    emitTwistedGearBody(b, geo);
  } else if (toothChamfer > 0.01) {
    const c = r3(toothChamfer);
    const botBevel = buildSpurGearContour(geo, { insetMm: c });
    const fullContour = buildSpurGearContour(geo);
    const pLow = b.plane('XY', c, 'Gear Chamfer Bottom');
    const pHigh = b.plane('XY', r3(faceWidth - c), 'Gear Chamfer Top');
    const pTop = b.plane('XY', faceWidth, 'Gear Top Face');
    b.loftStep({
      body: 'gear',
      name: 'Spur Gear Teeth',
      op: 'new',
      ruled: true,
      profileA: { name: 'Gear Bottom Bevel', base: 'XY', contours: [botBevel] },
      midProfiles: [
        { name: 'Gear Lower Full', base: 'XY', planeId: pLow, contours: [fullContour] },
        { name: 'Gear Upper Full', base: 'XY', planeId: pHigh, contours: [fullContour] },
      ],
      profileB: { name: 'Gear Top Bevel', base: 'XY', planeId: pTop, contours: [botBevel] },
    });
  } else {
    b.step({
      body: 'gear',
      name: 'Spur Gear Teeth',
      op: 'new',
      base: 'XY',
      distance: faceWidth,
      direction: 'positive',
      contours: [buildSpurGearContour(geo)],
    });
  }

  if (geo.dims.hubEnabled) {
    const overlap = 0.2;
    const hubPlane = b.plane('XY', r3(faceWidth - overlap), 'Gear Hub Base');
    b.step({
      body: 'gear',
      name: 'Gear Hub Boss',
      op: 'add',
      base: 'XY',
      planeId: hubPlane,
      distance: r3(geo.dims.hubLength + overlap),
      direction: 'positive',
      circles: [{ x: 0, y: 0, d: geo.dims.hubDia }],
    });
  }
}

function emitGearBoreCut(b: RuggedPlanBuilder, geo: GearGeometry): void {
  const totalZ = geo.dims.hubEnabled ? geo.dims.faceWidth + geo.dims.hubLength : geo.dims.faceWidth;
  const cutPlane = b.plane('XY', r3(totalZ + 1), 'Gear Bore Cut Plane');
  const { boreType, boreDia, dFlatDepth, keywayWidth, keywayDepth } = geo.dims;
  const boreCircles = boreType === 'round' ? [{ x: 0, y: 0, d: boreDia }] : undefined;
  const borePolygons =
    boreType === 'hex' ? [{ x: 0, y: 0, r: r3(boreDia / Math.sqrt(3)), sides: 6 }] : undefined;
  let boreContours: readonly ParametricContourBuildSpec[] | undefined;
  if (boreType === 'd-flat') boreContours = [buildDFlatBoreContour(boreDia, dFlatDepth)];
  else if (boreType === 'keyway') {
    boreContours = [buildKeywayBoreContour(boreDia, keywayWidth, keywayDepth)];
  }
  b.step({
    body: 'gear',
    name: 'Gear Shaft Bore',
    op: 'cut',
    base: 'XY',
    planeId: cutPlane,
    distance: r3(totalZ + 2),
    direction: 'negative',
    ...(boreCircles ? { circles: boreCircles } : {}),
    ...(borePolygons ? { polygons: borePolygons } : {}),
    ...(boreContours ? { contours: boreContours } : {}),
  });
}

function emitGearLighteningHoles(b: RuggedPlanBuilder, geo: GearGeometry): void {
  const count = geo.dims.lighteningHoles;
  if (count <= 0) return;
  const { faceWidth } = geo.dims;
  const holePlane = b.plane('XY', r3(faceWidth + 1), 'Gear Web Holes Plane');
  const circles = Array.from({ length: count }, (_, i) => {
    const ang = (2 * Math.PI * i) / count;
    return {
      x: r3(geo.holeRingRadius * Math.cos(ang)),
      y: r3(geo.holeRingRadius * Math.sin(ang)),
      d: r3(geo.holeDia),
    };
  });
  b.step({
    body: 'gear',
    name: 'Lightening Holes',
    op: 'cut',
    base: 'XY',
    planeId: holePlane,
    distance: r3(faceWidth + 2),
    direction: 'negative',
    circles,
  });
}

function emitGearBody(b: RuggedPlanBuilder, geo: GearGeometry): void {
  emitGearTeethAndHub(b, geo);
  emitGearBoreCut(b, geo);
  emitGearLighteningHoles(b, geo);
}

export function buildGearPlan(
  rawValues: Readonly<Record<string, number | string | boolean>>,
  meta: PlanMeta,
  displayUnit: DisplayUnit = 'mm',
): ParametricPlanResult {
  const dims = readGearDims(rawValues);
  const geo = computeGearGeometry(dims);
  const { errors, warnings } = validateGearDims(geo);
  if (errors.length > 0) {
    return { valid: false, errors, warnings, summaryLines: [], input: null };
  }
  const b = new RuggedPlanBuilder(meta.idGen);
  emitGearBody(b, geo);

  const u = displayUnit;
  const boreDesc =
    dims.boreType === 'd-flat'
      ? `${formatParamLength(dims.boreDia, u, 1)} D-flat (${formatParamLength(dims.dFlatDepth, u, 2)})`
      : dims.boreType === 'keyway'
        ? `${formatParamLength(dims.boreDia, u, 1)} Keyway (${formatParamLength(dims.keywayWidth, u, 1)} x ${formatParamLength(dims.keywayDepth, u, 1)})`
        : dims.boreType === 'hex'
          ? `${formatParamLength(dims.boreDia, u, 1)} Hex`
          : `${formatParamLength(dims.boreDia, u, 1)} Round`;
  const extras = [
    dims.hubEnabled
      ? `Hub ${formatParamLength(dims.hubDia, u, 1)} x ${formatParamLength(dims.hubLength, u, 1)}`
      : null,
    dims.lighteningHoles > 0 ? `${String(dims.lighteningHoles)} web holes` : null,
    dims.toothChamfer > 0.01 ? `${formatParamLength(dims.toothChamfer, u, 2)} chamfer` : null,
  ]
    .filter((item): item is string => item !== null)
    .join(' · ');

  const typeLine =
    dims.gearType === 'spur'
      ? `Spur · m ${String(r3(geo.moduleMm))} · ${String(dims.teeth)}T · PA ${String(dims.pressureAngleDeg)}° · Face ${formatParamLength(dims.faceWidth, u, 1)}`
      : `${dims.gearType === 'herringbone' ? 'Herringbone' : 'Helical'} ${String(dims.helixAngleDeg)}° ${dims.helixHand === 'left' ? 'LH' : 'RH'} · mn ${String(r3(geo.normalModuleMm))} (mt ${String(r3(geo.transverseModuleMm))}) · ${String(dims.teeth)}T · Face ${formatParamLength(dims.faceWidth, u, 1)}`;

  return {
    valid: true,
    errors: [],
    warnings,
    summaryLines: [
      typeLine,
      `Pitch Ø ${formatParamLength(geo.pitchDia, u, 2)} · Outside Ø ${formatParamLength(geo.outsideDia, u, 2)} · Root Ø ${formatParamLength(geo.rootDia, u, 2)} · Base Ø ${formatParamLength(geo.baseDia, u, 2)}`,
      `Ease backlash ${formatParamLength(dims.easeBacklash, u, 2)} · Bore: ${boreDesc}${extras ? ` · ${extras}` : ''} · 1 watertight solid · Lay flat`,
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
