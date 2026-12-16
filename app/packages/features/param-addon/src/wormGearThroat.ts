import type { GearGeometry } from './gearInvolute';
import { buildSpurGearContour } from './gearInvolute';
import type { LoftProfileSpec, RuggedPlanBuilder } from './ruggedBoxBuilder';
import { r3 } from './ruggedBoxDims';
import type { WormGearGeometry } from './wormGearMath';

function buildThroatSliceGeometry(
  geo: WormGearGeometry,
  baseWheelGeo: GearGeometry,
  z: number,
): GearGeometry {
  const zMid = geo.effectiveWheelFaceWidthMm * 0.5;
  const absDz = Math.abs(z - zMid);
  const dzClamped = Math.min(absDz, geo.throatHalfChordMm);
  const rt = geo.throatRadiusMm;
  const deltaTip = rt - Math.sqrt(Math.max(0, rt * rt - dzClamped * dzClamped));
  const rTipZ = Math.min(geo.wheelOuterRadiusMm, geo.throatDiaMm * 0.5 + deltaTip);

  const deltaRootRaw = geo.ra1 - Math.sqrt(Math.max(0, geo.ra1 * geo.ra1 - dzClamped * dzClamped));
  const maxRootShift = Math.max(0, rTipZ - baseWheelGeo.rf - 1.25 * geo.moduleMm);
  const deltaShift = Math.min(deltaRootRaw, maxRootShift);

  const rpZ = baseWheelGeo.rp + deltaShift;
  const rfZ = baseWheelGeo.rf + deltaShift;
  const rbZ = rpZ * Math.cos(baseWheelGeo.alphaRad);
  return {
    ...baseWheelGeo,
    rp: rpZ,
    rf: rfZ,
    ra: rTipZ,
    rb: rbZ,
    pitchDia: 2 * rpZ,
    outsideDia: 2 * rTipZ,
    rootDia: 2 * rfZ,
    baseDia: 2 * rbZ,
  };
}

/**
 * Builds multi-section flared involute helical loft profiles for a single-enveloping
 * throated worm wheel (even section count hits the minimum throat diameter at midplane `zMid`).
 */
export function buildThroatedWheelLoftSections(
  b: RuggedPlanBuilder,
  geo: WormGearGeometry,
  baseWheelGeo: GearGeometry,
  rotAt: (z: number) => number,
): LoftProfileSpec[] {
  const w = geo.effectiveWheelFaceWidthMm;
  const c = geo.dims.wheelChamfer > 0.01 ? r3(geo.dims.wheelChamfer) : 0;
  const midSteps = 8;
  const sections: LoftProfileSpec[] = [];

  if (c > 0) {
    sections.push({
      name: 'Throat Bottom Bevel',
      base: 'XY',
      contours: [
        buildSpurGearContour(buildThroatSliceGeometry(geo, baseWheelGeo, 0), {
          insetMm: c,
          rotationRad: rotAt(0),
        }),
      ],
    });
    const span = w - 2 * c;
    for (let i = 0; i <= midSteps; i += 1) {
      const z = r3(c + (span * i) / midSteps);
      sections.push({
        name: `Throat Sec ${String(i)}`,
        base: 'XY',
        planeId: b.plane('XY', z, `Throat Z ${String(z)}`),
        contours: [
          buildSpurGearContour(buildThroatSliceGeometry(geo, baseWheelGeo, z), {
            rotationRad: rotAt(z),
          }),
        ],
      });
    }
    sections.push({
      name: 'Throat Top Bevel',
      base: 'XY',
      planeId: b.plane('XY', r3(w), `Throat Top ${String(r3(w))}`),
      contours: [
        buildSpurGearContour(buildThroatSliceGeometry(geo, baseWheelGeo, w), {
          insetMm: c,
          rotationRad: rotAt(w),
        }),
      ],
    });
    return sections;
  }

  for (let i = 0; i <= midSteps; i += 1) {
    const z = r3((w * i) / midSteps);
    sections.push({
      name: `Throat Sec ${String(i)}`,
      base: 'XY',
      planeId: z > 1e-4 ? b.plane('XY', z, `Throat Z ${String(z)}`) : undefined,
      contours: [
        buildSpurGearContour(buildThroatSliceGeometry(geo, baseWheelGeo, z), {
          rotationRad: rotAt(z),
        }),
      ],
    });
  }
  return sections;
}
