import type { ParametricValues, Vec2Mm } from '@3da/core';
import { evaluateTileRelief, getGripTileSpec } from './gripPatternTiles';
import type { GripPatternParams, GripResolvedSpec, GripRingSection } from './gripPatternTypes';
import type { RuggedPlanBuilder } from './ruggedBoxBuilder';
import { r3 } from './ruggedBoxDims';

const MAX_RING_POINTS = 240;
const MAX_AXIAL_SLICES = 48;

/** Resolves counts, pitches, active Z span, and ring resolution from cylinder geometry & params. */
export function resolveGripPattern(
  outerRadiusMm: number,
  cylinderHeightMm: number,
  params: GripPatternParams,
  options?: {
    readonly maxRingPoints?: number | undefined;
    readonly maxAxialSlices?: number | undefined;
  },
): GripResolvedSpec {
  const tile = getGripTileSpec(params.pattern);
  const circ = Math.PI * 2 * Math.max(1, outerRadiusMm);
  const countAround =
    params.spacingMode === 'count'
      ? Math.max(8, Math.min(180, Math.round(params.countAround)))
      : Math.max(8, Math.min(180, Math.round(circ / Math.max(0.5, params.pitchAroundMm))));
  const pitchAroundMm = r3(circ / countAround);

  const activeStartZMm = r3(Math.max(0, params.bandStartMm + params.marginBottomMm));
  const rawEnd = params.bandStartMm + params.bandHeightMm - params.marginTopMm;
  const activeEndZMm = r3(Math.min(cylinderHeightMm, rawEnd));
  const activeBandHeightMm = r3(Math.max(0, activeEndZMm - activeStartZMm));

  const rows =
    params.spacingMode === 'count'
      ? Math.max(2, Math.min(40, Math.round(params.rows)))
      : Math.max(
          2,
          Math.min(40, Math.round(activeBandHeightMm / Math.max(0.5, params.pitchAlongMm))),
        );
  const pitchAlongMm = rows > 0 ? r3(activeBandHeightMm / rows) : 0;

  const mult = Math.max(1, Math.min(3, tile.samplesPerTile));
  const maxRing = Math.max(24, options?.maxRingPoints ?? MAX_RING_POINTS);
  const ringPointCount = Math.min(maxRing, Math.max(24, countAround * mult));

  return {
    tile,
    outerRadiusMm,
    cylinderHeightMm,
    relief: params.relief,
    countAround,
    pitchAroundMm,
    rows,
    pitchAlongMm,
    depthMm: params.depthMm,
    helixAngleDeg: params.helixAngleDeg,
    activeStartZMm,
    activeEndZMm,
    activeBandHeightMm,
    ringPointCount,
    ...(options?.maxAxialSlices !== undefined ? { maxAxialSlices: options.maxAxialSlices } : {}),
  };
}

/** Validates resolved grip-pattern bounds in plain language. */
export function validateGripPattern(spec: GripResolvedSpec): string[] {
  const errors: string[] = [];
  if (spec.outerRadiusMm < 4) errors.push('Outer diameter must be at least 8 mm.');
  if (spec.cylinderHeightMm < 4) errors.push('Cylinder height must be at least 4 mm.');
  if (spec.tile.id === 'none') return errors;
  if (spec.depthMm <= 0 || spec.depthMm > 4) {
    errors.push('Relief depth must be between 0.05 mm and 4 mm.');
  }
  if (spec.relief === 'cut' && spec.outerRadiusMm - spec.depthMm < 2.5) {
    errors.push('Cut depth cannot leave less than 2.5 mm core radius.');
  }
  if (spec.activeBandHeightMm < 1.0) {
    errors.push('Grip band height minus margins must be at least 1.0 mm within cylinder height.');
  }
  if (spec.helixAngleDeg < -65 || spec.helixAngleDeg > 65) {
    errors.push('Helix angle must stay between -65 and +65 degrees.');
  }
  return errors;
}

function wrapSignedHalf(x: number): number {
  const m = ((x % 1) + 1) % 1;
  return m >= 0.5 ? m - 1 : m;
}

function buildSmoothRingPoints(rMm: number, count: number): Vec2Mm[] {
  const pts: Vec2Mm[] = [];
  for (let i = 0; i < count; i += 1) {
    const theta = (2 * Math.PI * i) / count;
    pts.push({ x: r3(rMm * Math.cos(theta)), y: r3(rMm * Math.sin(theta)) });
  }
  return pts;
}

/**
 * Generates stacked Z-slice ring sections from `z = 0` to `cylinderHeightMm`
 * by unrolling cylindrical coordinates `(R * theta, z)` into tile cell space `(u, v)`.
 */
export function buildGripRingSections(spec: GripResolvedSpec): GripRingSection[] {
  const n = spec.ringPointCount;
  if (spec.tile.id === 'none' || !spec.tile.contour) {
    return [
      { zMm: 0, pointsMm: buildSmoothRingPoints(spec.outerRadiusMm, 48) },
      { zMm: r3(spec.cylinderHeightMm), pointsMm: buildSmoothRingPoints(spec.outerRadiusMm, 48) },
    ];
  }

  const sections: GripRingSection[] = [];
  const pushSmooth = (z: number): void => {
    const last = sections[sections.length - 1];
    if (last && Math.abs(last.zMm - z) < 0.02) return;
    sections.push({ zMm: r3(z), pointsMm: buildSmoothRingPoints(spec.outerRadiusMm, n) });
  };

  pushSmooth(0);
  if (spec.activeStartZMm > 0.05) pushSmooth(spec.activeStartZMm);

  const rowH = spec.activeBandHeightMm / Math.max(1, spec.rows);
  const maxSlices = Math.max(4, spec.maxAxialSlices ?? MAX_AXIAL_SLICES);
  const subSlices = Math.min(maxSlices, Math.max(4, spec.rows * spec.tile.slicesPerRow));
  const tanH = Math.tan((spec.helixAngleDeg * Math.PI) / 180);
  const sign = spec.relief === 'cut' ? -1 : 1;

  for (let s = 1; s < subSlices; s += 1) {
    const frac = s / subSlices;
    const z = spec.activeStartZMm + frac * spec.activeBandHeightMm;
    const vContinuous = (z - spec.activeStartZMm) / Math.max(0.2, rowH);
    const rowIdx = Math.floor(vContinuous);
    const vCell = vContinuous - rowIdx - 0.5;
    const stagger = (rowIdx % 2) * spec.tile.rowStagger;
    const helixPhase = ((z - spec.activeStartZMm) * tanH) / Math.max(0.5, spec.pitchAroundMm);
    const cellRotDeg =
      spec.tile.helixMode === 'twist'
        ? 0
        : spec.tile.helixMode === 'cross-knurl'
          ? spec.helixAngleDeg * 0.25
          : 0;

    const pts: Vec2Mm[] = [];
    for (let i = 0; i < n; i += 1) {
      const uContinuous = (i / n) * spec.countAround + stagger + helixPhase;
      const uCell = wrapSignedHalf(uContinuous);
      const relief01 = evaluateTileRelief(spec.tile, uCell, vCell, cellRotDeg);
      const rMm = spec.outerRadiusMm + sign * spec.depthMm * relief01;
      const theta = (2 * Math.PI * i) / n;
      pts.push({ x: r3(rMm * Math.cos(theta)), y: r3(rMm * Math.sin(theta)) });
    }
    sections.push({ zMm: r3(z), pointsMm: pts });
  }

  pushSmooth(spec.activeEndZMm);
  if (spec.cylinderHeightMm - spec.activeEndZMm > 0.05) pushSmooth(spec.cylinderHeightMm);
  return sections;
}

/** Emits the planes, closed ring sketches, and single ruled `LoftFeature` for a grip cylinder. */
export function emitGripCylinderLoft(
  b: RuggedPlanBuilder,
  opts: {
    readonly spec: GripResolvedSpec;
    readonly bodyKey: string;
    readonly featureName: string;
    readonly baseZMm?: number | undefined;
    readonly centerMm?: { readonly x: number; readonly y: number } | undefined;
    readonly valuesForMeta?: ParametricValues | undefined;
  },
): number {
  const baseZ = opts.baseZMm ?? 0;
  const cx = opts.centerMm?.x ?? 0;
  const cy = opts.centerMm?.y ?? 0;
  if (opts.spec.tile.id === 'none') {
    const planeId = Math.abs(baseZ) > 1e-4 ? b.plane('XY', r3(baseZ), 'Grip Base') : undefined;
    b.step({
      body: opts.bodyKey,
      name: opts.featureName,
      op: 'new',
      base: 'XY',
      planeId,
      circles: [{ x: r3(cx), y: r3(cy), d: r3(opts.spec.outerRadiusMm * 2) }],
      distance: r3(opts.spec.cylinderHeightMm),
      direction: 'positive',
    });
    return 2;
  }

  const sections = buildGripRingSections(opts.spec);
  const loftProfiles = sections.map((sec, idx) => {
    const zWorld = r3(baseZ + sec.zMm);
    const planeId =
      Math.abs(zWorld) > 1e-4 ? b.plane('XY', zWorld, `Grip Ring Z ${String(idx)}`) : undefined;
    const pts = sec.pointsMm.map((pt) => ({ x: r3(pt.x + cx), y: r3(pt.y + cy) }));
    const first = pts[0] ?? { x: r3(opts.spec.outerRadiusMm + cx), y: r3(cy) };
    const segs = [];
    for (let k = 1; k < pts.length; k += 1) {
      const pt = pts[k];
      if (pt) segs.push({ kind: 'line' as const, to: pt });
    }
    segs.push({ kind: 'line' as const, to: first });
    return {
      name: `Grip Ring ${String(idx)}`,
      base: 'XY' as const,
      planeId,
      contours: [{ start: first, segments: segs }],
    };
  });

  const firstProf = loftProfiles[0];
  const lastProf = loftProfiles[loftProfiles.length - 1];
  if (!firstProf || !lastProf || loftProfiles.length < 2) return sections.length;
  b.loftStep({
    body: opts.bodyKey,
    name: opts.featureName,
    op: 'new',
    ruled: true,
    profileA: firstProf,
    midProfiles: loftProfiles.slice(1, -1),
    profileB: lastProf,
  });
  return sections.length;
}
