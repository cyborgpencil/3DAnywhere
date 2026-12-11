import type { NodeId, ParametricBasePlane } from '@3da/core';
import type { NutStyle, ResolvedBoltSpec } from './boltTables';
import type { LoftProfileSpec, RuggedPlanBuilder } from './ruggedBoxBuilder';
import { r3 } from './ruggedBoxDims';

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
  if (!spec.enableChamfer || skipTipChamfer) {
    return { tipChamferH: 0, tipEndD: spec.dMm };
  }
  const rawH = Math.min(spec.chamferSizeMm, Math.max(0.15, shankAvailLen * 0.35));
  const tipChamferH = r3(Math.max(0.1, rawH));
  const angleRad = (spec.chamferAngleDeg * Math.PI) / 180;
  const radialDrop = tipChamferH * Math.tan(angleRad);
  const tipEndD = r3(
    Math.max(spec.dMm * 0.35, Math.min(spec.dMm - 0.12, spec.dMm - 2 * radialDrop)),
  );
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

/** Emits modeled external thread crests along a bolt shank via a single ruled circular loft. */
export function emitBoltThreadShank(
  b: RuggedPlanBuilder,
  spec: ResolvedBoltSpec,
  p: FastenerPlacementCoords,
  shankBaseZ: number,
  threadStartZ: number,
  tipStartZ: number,
  minorD: number,
  alreadyHasRunout: boolean,
): void {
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
): void {
  const at = { x: p.u, y: p.v };
  const useThreads = spec.modelThreads && !skipThreads;
  const useChamfer = spec.enableChamfer && !skipChamfer;
  const minorD = r3(Math.max(spec.dMm * 0.72, spec.dMm - 1.0825 * spec.pitchMm));
  const clearance = Math.max(0, boreD - spec.dMm);
  const boreMinorD = r3(minorD + clearance);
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
    const span = tEnd - tStart;
    const crests = Math.min(8, Math.max(2, Math.floor(span / Math.max(spec.pitchMm, 0.6))));
    if (span >= 1.2) {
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
  }

  if (useChamfer && chamferH >= 0.08) {
    const radialDelta = chamferH * Math.tan((spec.chamferAngleDeg * Math.PI) / 180);
    const outerD = r3(
      Math.min(spec.nutAFMm * 0.92, Math.max(coreBoreD + 0.24, coreBoreD + 2 * radialDelta)),
    );
    const innerCutD = r3(Math.max(0.4, coreBoreD - 0.04));
    emitNutChamferCone(
      b,
      p,
      `${label} Entry Chamfer`,
      -0.04,
      outerD,
      chamferH,
      innerCutD,
    );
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
