import type { GearGeometry } from './gearInvolute';
import { buildSpurGearContour } from './gearInvolute';
import type { LoftProfileSpec, RuggedPlanBuilder } from './ruggedBoxBuilder';
import { r3 } from './ruggedBoxDims';
import type { WormGearDims, WormGearGeometry } from './wormGearMath';

export function computeThroatMetrics(
  dims: WormGearDims,
  moduleMm: number,
  q: number,
  d1Eff: number,
  d2: number,
  ra2: number,
) {
  const isThroated = dims.wormType !== 'cylindrical';
  const throatDiaNomMm = d2 + 2 * moduleMm;
  const throatRadiusNomMm = Math.max(0.5 * moduleMm, d1Eff / 2 - moduleMm);
  const throatDiaMm = isThroated && dims.wheelThroatOverride ? dims.wheelThroatDia : throatDiaNomMm;
  const throatRadiusMm =
    isThroated && dims.wheelThroatOverride ? dims.wheelThroatRadius : throatRadiusNomMm;
  const wrapAngleDeg = dims.wheelWrapAngleDeg;
  const wrapAngleRad = (wrapAngleDeg * Math.PI) / 180;
  const recommendedFaceWidthMm =
    Math.round(2 * moduleMm * Math.sqrt(Math.max(1, q + 1)) * 1000) / 1000;
  const effectiveWheelFaceWidthMm = isThroated
    ? dims.wheelFaceWidthAuto
      ? recommendedFaceWidthMm
      : dims.wheelThroatFaceWidth
    : dims.wheelFaceWidth;
  const throatHalfChordMm = Math.min(
    effectiveWheelFaceWidthMm * 0.5,
    throatRadiusMm * Math.sin(wrapAngleRad * 0.5),
  );
  const sinPhi = Math.min(0.98, throatHalfChordMm / Math.max(1e-4, throatRadiusMm));
  const flareAtWrapMm = throatRadiusMm * (1 - Math.cos(Math.asin(sinPhi)));
  const wheelOuterDiaNomMm = throatDiaMm + Math.min(moduleMm, 2 * flareAtWrapMm);
  const wheelOuterDiaMm = isThroated
    ? dims.wheelThroatOverride
      ? dims.wheelOutsideDia
      : wheelOuterDiaNomMm
    : 2 * ra2;
  return {
    throatDiaNomMm,
    throatRadiusNomMm,
    throatDiaMm,
    throatRadiusMm,
    wrapAngleDeg,
    wrapAngleRad,
    recommendedFaceWidthMm,
    effectiveWheelFaceWidthMm,
    throatHalfChordMm,
    wheelOuterDiaNomMm,
    wheelOuterDiaMm,
    wheelOuterRadiusMm: wheelOuterDiaMm * 0.5,
  };
}

export function validateThroatParams(geo: WormGearGeometry, errors: string[]): void {
  const d = geo.dims;
  if (d.wormType === 'cylindrical') return;
  if (d.wheelWrapAngleDeg < 60 || d.wheelWrapAngleDeg > 90) {
    errors.push('Wrap (face) angle must be between 60 and 90 degrees.');
  }
  if (geo.throatRadiusMm < 0.8) {
    errors.push('Throat radius rt must be at least 0.8 mm.');
  }
  if (geo.throatDiaMm <= 2 * geo.rf2 + 1.2 * geo.moduleMm) {
    errors.push('Throat diameter dt must exceed wheel root diameter plus tooth depth.');
  }
  if (geo.throatDiaMm > 2 * (geo.centerDistEffMm - geo.rf1) + 0.5) {
    errors.push('Throat diameter dt clips into the cylindrical worm core.');
  }
  if (geo.wheelOuterDiaMm < geo.throatDiaMm) {
    errors.push('Wheel outside diameter must be at least throat diameter dt.');
  }
}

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
