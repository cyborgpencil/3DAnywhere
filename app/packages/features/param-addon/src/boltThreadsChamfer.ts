import {
  isFeatureEnabled,
  type NodeId,
  type ParametricBasePlane,
  type ParametricContourBuildSpec,
} from '@3da/core';
import type { NutStyle, ResolvedBoltSpec } from './boltTables';
import type { LoftProfileSpec, RuggedPlanBuilder } from './ruggedBoxBuilder';
import { r3 } from './ruggedBoxDims';
import { computeThreadToothProfile, type ToothProfile2DPoint } from './threadProfiles';

export type FastenerPlacementCoords = {
  readonly base: ParametricBasePlane;
  readonly originOffsetMm: number;
  readonly u: number;
  readonly v: number;
  readonly direction: 'positive' | 'negative';
  readonly bodyKey: string;
  readonly namePrefix: string;
};

/** Computes local Z coordinate plane on the fastener axis (returns `undefined` at exact base 0). */
export function fastenerPlaneAt(
  b: RuggedPlanBuilder,
  p: FastenerPlacementCoords,
  localZ: number,
  label: string,
): NodeId | undefined {
  const sign = p.direction === 'positive' ? 1 : -1;
  const offset = r3(p.originOffsetMm + sign * localZ);
  if (Math.abs(offset) < 1e-4) return undefined;
  return b.plane(p.base, offset, label);
}

/** Resolves axial chamfer height and reduced tip diameter from `ResolvedBoltSpec`. */
export function resolveBoltTipChamfer(
  spec: ResolvedBoltSpec,
  shankAvailLen: number,
  skipTipChamfer: boolean,
): { readonly tipChamferH: number; readonly tipEndD: number } {
  const baseD =
    spec.modelThreads && !spec.threadFit.legacyMode ? spec.threadProfile.majorDiaMm : spec.dMm;
  if (!spec.enableChamfer || skipTipChamfer || !spec.threadFit.firstTurnChamfer) {
    return { tipChamferH: 0, tipEndD: baseD };
  }
  const rawH = Math.min(spec.chamferSizeMm, Math.max(0.15, shankAvailLen * 0.35));
  const tipChamferH = r3(Math.max(0.1, rawH));
  const angleRad = (spec.chamferAngleDeg * Math.PI) / 180;
  const radialDrop = tipChamferH * Math.tan(angleRad);
  const tipEndD = r3(Math.max(baseD * 0.35, Math.min(baseD - 0.12, baseD - 2 * radialDrop)));
  return { tipChamferH, tipEndD };
}

function buildRingProfiles(
  b: RuggedPlanBuilder,
  p: FastenerPlacementCoords,
  zOffsets: readonly number[],
  diameters: readonly number[],
  tag: string,
): LoftProfileSpec[] {
  const at = { x: p.u, y: p.v };
  return zOffsets.map((z, idx) => ({
    name: `${tag} ${String(idx)}`,
    base: p.base,
    planeId: fastenerPlaneAt(b, p, z, `${tag} z${String(idx)}`),
    circles: [{ ...at, d: diameters[idx] ?? diameters[0] ?? 1 }],
  }));
}

function emitLoftSections(
  b: RuggedPlanBuilder,
  op: 'add' | 'cut',
  name: string,
  bodyKey: string,
  sections: readonly LoftProfileSpec[],
): void {
  const first = sections[0];
  const last = sections[sections.length - 1];
  if (!first || !last || sections.length < 2) return;
  b.loftStep({
    body: bodyKey,
    name,
    op,
    ruled: true,
    profileA: first,
    midProfiles: sections.length > 2 ? sections.slice(1, -1) : undefined,
    profileB: last,
  });
}

export function shouldUseHelicalEngine(spec: ResolvedBoltSpec): boolean {
  return spec.usesHelicalEngine || isFeatureEnabled('paramThreadsPlus');
}

type Vec3 = { readonly x: number; readonly y: number; readonly z: number };

const BASE_AXIS_FRAMES: Readonly<
  Record<ParametricBasePlane, { readonly xAxis: Vec3; readonly yAxis: Vec3; readonly normal: Vec3 }>
> = {
  XY: { xAxis: { x: 1, y: 0, z: 0 }, yAxis: { x: 0, y: 1, z: 0 }, normal: { x: 0, y: 0, z: 1 } },
  XZ: { xAxis: { x: 1, y: 0, z: 0 }, yAxis: { x: 0, y: 0, z: -1 }, normal: { x: 0, y: 1, z: 0 } },
  YZ: { xAxis: { x: 0, y: 1, z: 0 }, yAxis: { x: 0, y: 0, z: 1 }, normal: { x: 1, y: 0, z: 0 } },
};

function resolveHelixPlane(
  p: FastenerPlacementCoords,
  localZ: number,
): { readonly originMm: Vec3; readonly axis: Vec3; readonly xAxis: Vec3; readonly normal: Vec3 } {
  const f = BASE_AXIS_FRAMES[p.base];
  const sign = p.direction === 'positive' ? 1 : -1;
  const dist = p.originOffsetMm + sign * localZ;
  const axis: Vec3 = { x: f.normal.x * sign, y: f.normal.y * sign, z: f.normal.z * sign };
  const originMm: Vec3 = {
    x: r3(f.xAxis.x * p.u + f.yAxis.x * p.v + f.normal.x * dist),
    y: r3(f.xAxis.y * p.u + f.yAxis.y * p.v + f.normal.y * dist),
    z: r3(f.xAxis.z * p.u + f.yAxis.z * p.v + f.normal.z * dist),
  };
  const normal: Vec3 = {
    x: f.xAxis.y * axis.z - f.xAxis.z * axis.y,
    y: f.xAxis.z * axis.x - f.xAxis.x * axis.z,
    z: f.xAxis.x * axis.y - f.xAxis.y * axis.x,
  };
  return { originMm, axis, xAxis: f.xAxis, normal };
}

function toothToContour(pts: readonly ToothProfile2DPoint[]): ParametricContourBuildSpec {
  const first = pts[0] ?? { r: 1, z: 0 };
  const ordered = [...pts.slice(1), first];
  return {
    start: { x: first.r, y: first.z },
    segments: ordered.map((pt) => ({ kind: 'line' as const, to: { x: pt.r, y: pt.z } })),
  };
}

export type HelixChamferOpts = {
  readonly startChamferMm?: number | undefined;
  readonly endChamferMm?: number | undefined;
};

function emitHelicalBoltShank(
  b: RuggedPlanBuilder,
  spec: ResolvedBoltSpec,
  p: FastenerPlacementCoords,
  shankBaseZ: number,
  threadStartZ: number,
  tipStartZ: number,
  alreadyHasRunout: boolean,
  chamfers?: HelixChamferOpts,
): void {
  const { dMm, pitchMm } = spec;
  const at = { x: p.u, y: p.v };
  const coreD = r3(spec.threadProfile.screwMinorDiaMm);
  const span = r3(tipStartZ - threadStartZ);
  if (tipStartZ > shankBaseZ + 0.1) {
    b.step({
      body: p.bodyKey,
      name: `${p.namePrefix} Thread Core`,
      op: 'add',
      base: p.base,
      planeId: fastenerPlaneAt(b, p, shankBaseZ, `${p.namePrefix} core start`),
      circles: [
        {
          ...at,
          d:
            span >= Math.max(0.8, pitchMm * 0.7)
              ? coreD
              : spec.threadFit.legacyMode
                ? dMm
                : spec.threadProfile.majorDiaMm,
        },
      ],
      distance: r3(tipStartZ - shankBaseZ),
      direction: p.direction,
    });
  }
  if (span >= Math.max(0.8, pitchMm * 0.7)) {
    const tooth = computeThreadToothProfile(spec.threadProfile, 'external');
    // Bury helix trim base slightly inside the head so OCCT does not fuse coplanar end faces.
    const shoulderEmbed =
      !alreadyHasRunout && !chamfers?.startChamferMm && threadStartZ > shankBaseZ + 0.1
        ? r3(Math.min(0.2, (threadStartZ - shankBaseZ) * 0.4))
        : 0;
    const effStartZ = r3(threadStartZ - shoulderEmbed);
    const effSpan = r3(tipStartZ - effStartZ);
    const hp = resolveHelixPlane(p, effStartZ);
    b.helixSweepStep({
      body: p.bodyKey,
      name: `${p.namePrefix} Helical Thread`,
      op: 'add',
      contour: toothToContour(tooth.profile),
      originMm: hp.originMm,
      xAxis: hp.xAxis,
      normal: hp.normal,
      helix: {
        pitchMm: spec.threadProfile.leadMm,
        heightMm: effSpan,
        radiusMm: tooth.helixRadiusMm,
        centerMm: hp.originMm,
        axis: hp.axis,
        leftHand: spec.threadProfile.hand === 'left',
        starts: spec.threadProfile.starts,
        trimRangeMm: { minAxialMm: 0, maxAxialMm: effSpan, outerRadiusMm: tooth.trimOuterRadiusMm },
        ...(chamfers?.startChamferMm ? { startChamferMm: r3(chamfers.startChamferMm) } : {}),
        ...(chamfers?.endChamferMm ? { endChamferMm: r3(chamfers.endChamferMm) } : {}),
        ...(chamfers?.startChamferMm || chamfers?.endChamferMm
          ? {
              chamferAngleDeg: spec.chamferAngleDeg,
              chamferOuterRadiusMm: r3(
                (spec.threadFit.legacyMode ? spec.dMm : spec.threadProfile.majorDiaMm) * 0.5,
              ),
            }
          : {}),
      },
    });
  }
}

/** Emits modeled external thread crests along a bolt shank via real OCCT helix or legacy loft. */
export function emitBoltThreadShank(
  b: RuggedPlanBuilder,
  spec: ResolvedBoltSpec,
  p: FastenerPlacementCoords,
  shankBaseZ: number,
  threadStartZ: number,
  tipStartZ: number,
  minorD: number,
  alreadyHasRunout: boolean,
  chamfers?: HelixChamferOpts,
): void {
  if (shouldUseHelicalEngine(spec)) {
    emitHelicalBoltShank(
      b,
      spec,
      p,
      shankBaseZ,
      threadStartZ,
      tipStartZ,
      alreadyHasRunout,
      chamfers,
    );
    return;
  }
  const { dMm, pitchMm } = spec;
  const at = { x: p.u, y: p.v };

  let startZ = threadStartZ;
  if (!alreadyHasRunout) {
    const neckEnd = r3(Math.min(tipStartZ - 1.2, threadStartZ + Math.min(0.4, pitchMm * 0.35)));
    if (neckEnd > shankBaseZ + 0.15) {
      b.step({
        body: p.bodyKey,
        name: `${p.namePrefix} Neck`,
        op: 'add',
        base: p.base,
        planeId: fastenerPlaneAt(b, p, shankBaseZ, `${p.namePrefix} neck start`),
        circles: [{ ...at, d: dMm }],
        distance: r3(neckEnd - shankBaseZ),
        direction: p.direction,
      });
      startZ = neckEnd;
    }
  }

  const span = tipStartZ - startZ;
  if (span < Math.max(1.2, pitchMm * 1.4)) {
    b.step({
      body: p.bodyKey,
      name: `${p.namePrefix} Shaft`,
      op: 'add',
      base: p.base,
      planeId: fastenerPlaneAt(b, p, startZ, `${p.namePrefix} shaft fallback`),
      circles: [{ ...at, d: dMm }],
      distance: r3(span),
      direction: p.direction,
    });
    return;
  }

  const crests = Math.min(16, Math.max(2, Math.floor(span / Math.max(pitchMm, 0.55))));
  const halfSteps = crests * 2 + 1;
  const stepH = span / halfSteps;
  const leadIn = r3(Math.min(0.08, stepH * 0.35));
  const zOffsets: number[] = [r3(startZ - leadIn)];
  const diameters: number[] = [minorD];
  for (let i = 1; i <= halfSteps; i++) {
    zOffsets.push(r3(startZ + i * stepH));
    diameters.push(i % 2 === 1 ? dMm : minorD);
  }
  const sections = buildRingProfiles(b, p, zOffsets, diameters, `${p.namePrefix} th`);
  emitLoftSections(b, 'add', `${p.namePrefix} Thread Geometry`, p.bodyKey, sections);
}

function emitNutChamferCone(
  b: RuggedPlanBuilder,
  p: FastenerPlacementCoords,
  name: string,
  zOuter: number,
  outerD: number,
  zInner: number,
  innerD: number,
): void {
  const at = { x: p.u, y: p.v };
  b.loftStep({
    body: p.bodyKey,
    name,
    op: 'cut',
    ruled: true,
    profileA: {
      name: `${name} Outer`,
      base: p.base,
      planeId: fastenerPlaneAt(b, p, zOuter, `${name} outer`),
      circles: [{ ...at, d: outerD }],
    },
    profileB: {
      name: `${name} Inner`,
      base: p.base,
      planeId: fastenerPlaneAt(b, p, zInner, `${name} inner`),
      circles: [{ ...at, d: innerD }],
    },
  });
}

function emitNutCutThread(
  b: RuggedPlanBuilder,
  spec: ResolvedBoltSpec,
  p: FastenerPlacementCoords,
  label: string,
  boreD: number,
  boreMinorD: number,
  tStart: number,
  span: number,
  helical: boolean,
): void {
  if (helical) {
    if (span < Math.max(0.8, spec.pitchMm * 0.7)) return;
    const tooth = computeThreadToothProfile(spec.threadProfile, 'internal');
    const hp = resolveHelixPlane(p, tStart);
    b.helixSweepStep({
      body: p.bodyKey,
      name: `${label} Helical Thread`,
      op: 'cut',
      contour: toothToContour(tooth.profile),
      originMm: hp.originMm,
      xAxis: hp.xAxis,
      normal: hp.normal,
      helix: {
        pitchMm: spec.threadProfile.leadMm,
        heightMm: span,
        radiusMm: tooth.helixRadiusMm,
        centerMm: hp.originMm,
        axis: hp.axis,
        leftHand: spec.threadProfile.hand === 'left',
        starts: spec.threadProfile.starts,
        trimRangeMm: { minAxialMm: 0, maxAxialMm: span, outerRadiusMm: tooth.trimOuterRadiusMm },
      },
    });
    return;
  }
  const crests = Math.min(8, Math.max(2, Math.floor(span / Math.max(spec.pitchMm, 0.6))));
  if (span < 1.2) return;
  const cutInnerD = r3(Math.max(0.4, boreMinorD - 0.04));
  const zOffsets: number[] = [];
  const diameters: number[] = [];
  const steps = crests * 2;
  for (let i = 0; i <= steps; i++) {
    zOffsets.push(r3(tStart + (span * i) / steps));
    diameters.push(i % 2 === 1 ? boreD : cutInnerD);
  }
  const sections = buildRingProfiles(b, p, zOffsets, diameters, `${p.namePrefix} nth`);
  emitLoftSections(b, 'cut', `${label} Thread Geometry`, p.bodyKey, sections);
}

/** Cuts the nut bore plus optional modeled internal threads and entry/exit lead-in chamfers. */
export function emitNutBoreThreadsAndChamfer(
  b: RuggedPlanBuilder,
  spec: ResolvedBoltSpec,
  p: FastenerPlacementCoords,
  style: NutStyle,
  label: string,
  boreD: number,
  boreDepth: number,
  skipThreads: boolean,
  skipChamfer: boolean,
  maxChamferOuterD?: number,
): void {
  const at = { x: p.u, y: p.v };
  const helical = shouldUseHelicalEngine(spec);
  const useThreads = spec.modelThreads && !skipThreads;
  const useChamfer = spec.enableChamfer && !skipChamfer && spec.threadFit.firstTurnChamfer;
  const minorD = helical
    ? r3(spec.threadProfile.screwMinorDiaMm)
    : r3(Math.max(spec.dMm * 0.72, spec.dMm - 1.0825 * spec.pitchMm));
  const clearance = Math.max(0, boreD - spec.dMm);
  const boreMinorD = helical ? r3(spec.threadProfile.nutMinorDiaMm) : r3(minorD + clearance);
  const coreBoreD = useThreads ? boreMinorD : boreD;
  const topOver = style === 'cap' ? 0 : 0.04;

  b.step({
    body: p.bodyKey,
    name: `${label} Bore`,
    op: 'cut',
    base: p.base,
    planeId: fastenerPlaneAt(b, p, -0.04, `${p.namePrefix} bore bottom`),
    circles: [{ ...at, d: coreBoreD }],
    distance: r3(boreDepth + 0.04 + topOver),
    direction: p.direction,
  });

  const chamferH = useChamfer ? r3(Math.min(spec.chamferSizeMm, boreDepth * 0.28)) : 0;
  if (useThreads) {
    const tStart = r3(Math.max(0.2, chamferH * 0.7));
    const tEnd = r3(boreDepth - (style === 'cap' ? 0.25 : Math.max(0.2, chamferH * 0.7)));
    emitNutCutThread(b, spec, p, label, boreD, boreMinorD, tStart, r3(tEnd - tStart), helical);
  }

  if (useChamfer && chamferH >= 0.08) {
    const radialDelta = chamferH * Math.tan((spec.chamferAngleDeg * Math.PI) / 180);
    const wallLimit = maxChamferOuterD ?? spec.nutAFMm * 0.92;
    const outerD = r3(Math.min(wallLimit, Math.max(coreBoreD + 0.24, coreBoreD + 2 * radialDelta)));
    const innerCutD = r3(Math.max(0.4, coreBoreD - 0.04));
    emitNutChamferCone(b, p, `${label} Entry Chamfer`, -0.04, outerD, chamferH, innerCutD);
    if (style !== 'cap') {
      emitNutChamferCone(
        b,
        p,
        `${label} Exit Chamfer`,
        r3(boreDepth + 0.04),
        outerD,
        r3(boreDepth - chamferH),
        innerCutD,
      );
    }
  }
}

/** Emits a partial-thread shank (grip section + runout groove + plain or threaded section). */
export function emitPartialBoltShank(
  b: RuggedPlanBuilder,
  spec: ResolvedBoltSpec,
  p: FastenerPlacementCoords,
  shankBaseZ: number,
  grooveZ: number,
  grooveH: number,
  tipStartZ: number,
  minorD: number,
  useModeledThreads: boolean,
  chamfers?: HelixChamferOpts,
): void {
  const { dMm } = spec;
  const at = { x: p.u, y: p.v };
  const grooveOverlap = r3(Math.min(0.06, grooveH * 0.25));
  b.step({
    body: p.bodyKey,
    name: `${p.namePrefix} Grip Shank`,
    op: 'add',
    base: p.base,
    planeId: fastenerPlaneAt(b, p, shankBaseZ, `${p.namePrefix} grip start`),
    circles: [{ ...at, d: dMm }],
    distance: r3(grooveZ - shankBaseZ),
    direction: p.direction,
  });
  b.step({
    body: p.bodyKey,
    name: `${p.namePrefix} Thread Runout`,
    op: 'add',
    base: p.base,
    planeId: fastenerPlaneAt(b, p, grooveZ - grooveOverlap, `${p.namePrefix} runout start`),
    circles: [{ ...at, d: minorD }],
    distance: r3(grooveH + grooveOverlap * 2),
    direction: p.direction,
  });
  if (useModeledThreads) {
    emitBoltThreadShank(
      b,
      spec,
      p,
      r3(grooveZ + grooveH),
      r3(grooveZ + grooveH),
      tipStartZ,
      minorD,
      true,
      chamfers,
    );
    return;
  }
  b.step({
    body: p.bodyKey,
    name: `${p.namePrefix} Threaded Shaft`,
    op: 'add',
    base: p.base,
    planeId: fastenerPlaneAt(b, p, grooveZ + grooveH, `${p.namePrefix} thread start`),
    circles: [{ ...at, d: dMm }],
    distance: r3(tipStartZ - (grooveZ + grooveH)),
    direction: p.direction,
  });
}
