import type { ParametricContourBuildSpec } from '@3da/core';
import {
  buildDFlatBoreContour,
  buildGearSectionContour,
  buildKeywayBoreContour,
  buildSpurGearContour,
  isHelicalGearType,
  type GearGeometry,
} from './gearInvolute';
import type { RuggedPlanBuilder, LoftProfileSpec } from './ruggedBoxBuilder';
import { r3 } from './ruggedBoxDims';

export type GearPlacementOpts = {
  readonly body: string;
  readonly cx?: number | undefined;
  readonly cy?: number | undefined;
  readonly baseRotRad?: number | undefined;
  readonly labelPrefix?: string | undefined;
};

/** Computes planar twist angle (rad) at axial height `zMm` for spur, helical, or herringbone teeth. */
export function computeGearTwistRad(geo: GearGeometry, zMm: number): number {
  const { gearType, helixHand, faceWidth } = geo.dims;
  if (!isHelicalGearType(gearType)) return 0;
  const handSign = helixHand === 'left' ? -1 : 1;
  const tanB = Math.tan(geo.helixAngleRad);
  const effZ = gearType === 'herringbone' ? (zMm <= faceWidth * 0.5 ? zMm : faceWidth - zMm) : zMm;
  return (handSign * effZ * tanB) / geo.rp;
}

function buildTwistedStations(
  geo: GearGeometry,
  prefix: string,
): readonly { readonly z: number; readonly inset: number; readonly label: string }[] {
  const { gearType, faceWidth, toothChamfer } = geo.dims;
  const hasChamfer = toothChamfer > 0.01;
  const c = hasChamfer ? r3(toothChamfer) : 0;
  const zLow = c;
  const zHigh = hasChamfer ? r3(faceWidth - c) : faceWidth;
  const peakDeg = Math.abs((geo.totalTwistRad * 180) / Math.PI);
  const stations: { readonly z: number; readonly inset: number; readonly label: string }[] = [];
  if (hasChamfer) stations.push({ z: 0, inset: c, label: `${prefix} Bottom Bevel` });

  if (gearType === 'herringbone') {
    const halfW = r3(faceWidth * 0.5);
    const nHalf = Math.max(2, Math.min(4, Math.ceil(peakDeg / 5)));
    for (let i = 0; i <= nHalf; i += 1) {
      const z = r3(zLow + ((halfW - zLow) * i) / nHalf);
      stations.push({
        z,
        inset: 0,
        label: i === nHalf ? `${prefix} Mid Chevron` : `${prefix} Lower ${String(i)}`,
      });
    }
    for (let i = 1; i <= nHalf; i += 1) {
      const z = r3(halfW + ((zHigh - halfW) * i) / nHalf);
      stations.push({ z, inset: 0, label: `${prefix} Upper ${String(i)}` });
    }
  } else {
    const nSteps = Math.max(2, Math.min(6, Math.ceil(peakDeg / 5)));
    for (let i = 0; i <= nSteps; i += 1) {
      const z = r3(zLow + ((zHigh - zLow) * i) / nSteps);
      stations.push({ z, inset: 0, label: `${prefix} Helical ${String(i)}` });
    }
  }
  if (hasChamfer) stations.push({ z: r3(faceWidth), inset: c, label: `${prefix} Top Bevel` });
  return stations;
}

function emitTwistedGearBody(
  b: RuggedPlanBuilder,
  geo: GearGeometry,
  body: string,
  cx: number,
  cy: number,
  baseRotRad: number,
  prefix: string,
): void {
  const stations = buildTwistedStations(geo, prefix);
  const profiles: LoftProfileSpec[] = stations.map((st, idx) => ({
    name: st.label,
    base: 'XY',
    planeId: idx === 0 && st.z === 0 ? undefined : b.plane('XY', st.z, `${st.label} Plane`),
    contours: [
      buildGearSectionContour(geo, {
        insetMm: st.inset,
        rotationRad: baseRotRad + computeGearTwistRad(geo, st.z),
        cx,
        cy,
      }),
    ],
  }));
  const first = profiles[0];
  const last = profiles[profiles.length - 1];
  if (!first || !last || profiles.length < 2) return;
  b.loftStep({
    body,
    name:
      geo.dims.gearType === 'herringbone'
        ? `${prefix} Herringbone Teeth`
        : `${prefix} Helical Teeth`,
    op: 'new',
    ruled: true,
    profileA: first,
    midProfiles: profiles.slice(1, -1),
    profileB: last,
  });
}

function emitGearTeethAndHubAt(
  b: RuggedPlanBuilder,
  geo: GearGeometry,
  body: string,
  cx: number,
  cy: number,
  baseRotRad: number,
  prefix: string,
): void {
  const { gearType, faceWidth, toothChamfer } = geo.dims;
  if (isHelicalGearType(gearType)) {
    emitTwistedGearBody(b, geo, body, cx, cy, baseRotRad, prefix);
  } else if (toothChamfer > 0.01) {
    const c = r3(toothChamfer);
    const botBevel = buildSpurGearContour(geo, { insetMm: c, rotationRad: baseRotRad, cx, cy });
    const fullContour = buildSpurGearContour(geo, { rotationRad: baseRotRad, cx, cy });
    const pLow = b.plane('XY', c, `${prefix} Chamfer Bottom`);
    const pHigh = b.plane('XY', r3(faceWidth - c), `${prefix} Chamfer Top`);
    const pTop = b.plane('XY', faceWidth, `${prefix} Top Face`);
    b.loftStep({
      body,
      name: `${prefix} Spur Teeth`,
      op: 'new',
      ruled: true,
      profileA: { name: `${prefix} Bottom Bevel`, base: 'XY', contours: [botBevel] },
      midProfiles: [
        { name: `${prefix} Lower Full`, base: 'XY', planeId: pLow, contours: [fullContour] },
        { name: `${prefix} Upper Full`, base: 'XY', planeId: pHigh, contours: [fullContour] },
      ],
      profileB: { name: `${prefix} Top Bevel`, base: 'XY', planeId: pTop, contours: [botBevel] },
    });
  } else {
    b.step({
      body,
      name: `${prefix} Spur Teeth`,
      op: 'new',
      base: 'XY',
      distance: faceWidth,
      direction: 'positive',
      contours: [buildSpurGearContour(geo, { rotationRad: baseRotRad, cx, cy })],
    });
  }

  if (geo.dims.hubEnabled) {
    const overlap = 0.2;
    const hubPlane = b.plane('XY', r3(faceWidth - overlap), `${prefix} Hub Base`);
    b.step({
      body,
      name: `${prefix} Hub Boss`,
      op: 'add',
      base: 'XY',
      planeId: hubPlane,
      distance: r3(geo.dims.hubLength + overlap),
      direction: 'positive',
      circles: [{ x: r3(cx), y: r3(cy), d: geo.dims.hubDia }],
    });
  }
}

function emitGearBoreCutAt(
  b: RuggedPlanBuilder,
  geo: GearGeometry,
  body: string,
  cx: number,
  cy: number,
  prefix: string,
): void {
  const totalZ = geo.dims.hubEnabled ? geo.dims.faceWidth + geo.dims.hubLength : geo.dims.faceWidth;
  const cutPlane = b.plane('XY', r3(totalZ + 1), `${prefix} Bore Cut Plane`);
  const { boreType, boreDia, dFlatDepth, keywayWidth, keywayDepth } = geo.dims;
  const xPos = r3(cx);
  const yPos = r3(cy);
  const boreCircles = boreType === 'round' ? [{ x: xPos, y: yPos, d: boreDia }] : undefined;
  const borePolygons =
    boreType === 'hex'
      ? [{ x: xPos, y: yPos, r: r3(boreDia / Math.sqrt(3)), sides: 6 }]
      : undefined;
  let boreContours: readonly ParametricContourBuildSpec[] | undefined;
  if (boreType === 'd-flat') boreContours = [buildDFlatBoreContour(boreDia, dFlatDepth, cx, cy)];
  else if (boreType === 'keyway') {
    boreContours = [buildKeywayBoreContour(boreDia, keywayWidth, keywayDepth, cx, cy)];
  }
  b.step({
    body,
    name: `${prefix} Shaft Bore`,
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

function emitGearLighteningHolesAt(
  b: RuggedPlanBuilder,
  geo: GearGeometry,
  body: string,
  cx: number,
  cy: number,
  prefix: string,
): void {
  const count = geo.dims.lighteningHoles;
  if (count <= 0) return;
  const { faceWidth } = geo.dims;
  const holePlane = b.plane('XY', r3(faceWidth + 1), `${prefix} Web Holes Plane`);
  const circles = Array.from({ length: count }, (_, i) => {
    const ang = (2 * Math.PI * i) / count;
    return {
      x: r3(cx + geo.holeRingRadius * Math.cos(ang)),
      y: r3(cy + geo.holeRingRadius * Math.sin(ang)),
      d: r3(geo.holeDia),
    };
  });
  b.step({
    body,
    name: prefix === 'Gear' ? 'Lightening Holes' : `${prefix} Lightening Holes`,
    op: 'cut',
    base: 'XY',
    planeId: holePlane,
    distance: r3(faceWidth + 2),
    direction: 'negative',
    circles,
  });
}

/** Emits teeth (spur, helical, or herringbone), optional hub, bore, and lightening holes for one gear body. */
export function emitGearSolidAt(
  b: RuggedPlanBuilder,
  geo: GearGeometry,
  opts: GearPlacementOpts,
): void {
  const cx = opts.cx ?? 0;
  const cy = opts.cy ?? 0;
  const rot = opts.baseRotRad ?? 0;
  const prefix = opts.labelPrefix ?? 'Gear';
  emitGearTeethAndHubAt(b, geo, opts.body, cx, cy, rot, prefix);
  emitGearBoreCutAt(b, geo, opts.body, cx, cy, prefix);
  emitGearLighteningHolesAt(b, geo, opts.body, cx, cy, prefix);
}
