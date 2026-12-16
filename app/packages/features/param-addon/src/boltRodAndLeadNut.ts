import type { FastenerAxisPlacement } from './boltEmitter';
import type { ResolvedBoltSpec } from './boltTables';
import {
  emitBoltThreadShank,
  fastenerPlaneAt as planeAt,
  resolveBoltTipChamfer,
  shouldUseHelicalEngine,
  type HelixChamferOpts,
} from './boltThreadsChamfer';
import type { RuggedPlanBuilder } from './ruggedBoxBuilder';
import { r3 } from './ruggedBoxDims';

function emitConicalChamfer(
  b: RuggedPlanBuilder,
  place: FastenerAxisPlacement,
  name: string,
  op: 'new' | 'add',
  zA: number,
  dA: number,
  zB: number,
  dB: number,
): void {
  const at = { x: place.u, y: place.v };
  b.loftStep({
    body: place.bodyKey,
    name,
    op,
    ruled: true,
    profileA: {
      name: `${name} Start`,
      base: place.base,
      planeId: planeAt(b, place, zA, `${name} start`),
      circles: [{ ...at, d: dA }],
    },
    profileB: {
      name: `${name} End`,
      base: place.base,
      planeId: planeAt(b, place, zB, `${name} end`),
      circles: [{ ...at, d: dB }],
    },
  });
}

function resolveRodSections(spec: ResolvedBoltSpec, lengthMm: number, chamferH: number) {
  const hasChamfer = chamferH > 0.05 && lengthMm > 0.4;
  const clampedChamfer = hasChamfer ? r3(Math.min(chamferH, lengthMm * 0.22)) : 0;
  const maxPlain = Math.max(0, r3(lengthMm - 2 * clampedChamfer - Math.max(0.8, spec.pitchMm)));
  const startPlain = r3(Math.min(Math.max(0, spec.rodUnthreadedStartMm), maxPlain));
  const endPlain = r3(
    Math.min(Math.max(0, spec.rodUnthreadedEndMm), Math.max(0, maxPlain - startPlain)),
  );
  const threadStartZ = r3(Math.max(clampedChamfer, startPlain));
  const threadEndZ = r3(Math.min(lengthMm - clampedChamfer, lengthMm - endPlain));
  return { clampedChamfer, startPlain, endPlain, threadStartZ, threadEndZ };
}

function emitPlainEndSection(
  b: RuggedPlanBuilder,
  place: FastenerAxisPlacement,
  name: string,
  op: 'new' | 'add',
  startZ: number,
  endZ: number,
  outerD: number,
  tag: string,
): void {
  b.step({
    body: place.bodyKey,
    name,
    op,
    base: place.base,
    planeId: planeAt(b, place, startZ, tag),
    circles: [{ x: place.u, y: place.v, d: outerD }],
    distance: r3(endZ - startZ),
    direction: place.direction,
  });
}

function resolveRodCoreSpan(
  lengthMm: number,
  clampedChamfer: number,
  startPlain: number,
  endPlain: number,
): { readonly coreStart: number; readonly coreEnd: number } {
  const startEdge =
    startPlain > clampedChamfer + 0.05
      ? startPlain - 0.05
      : clampedChamfer > 0.05
        ? clampedChamfer - 0.05
        : 0;
  const endEdge =
    endPlain > clampedChamfer + 0.05
      ? lengthMm - endPlain + 0.05
      : clampedChamfer > 0.05
        ? lengthMm - clampedChamfer + 0.05
        : lengthMm;
  return {
    coreStart: startEdge > 0 ? r3(Math.max(0.02, startEdge)) : 0,
    coreEnd: endEdge < lengthMm ? r3(Math.min(lengthMm - 0.02, endEdge)) : lengthMm,
  };
}

function emitRodThreadedBody(
  b: RuggedPlanBuilder,
  spec: ResolvedBoltSpec,
  place: FastenerAxisPlacement,
  outerD: number,
  coreStart: number,
  coreEnd: number,
  threadStartZ: number,
  threadEndZ: number,
  startedBody: boolean,
  nextOp: () => 'new' | 'add',
  chamfers?: HelixChamferOpts,
): void {
  const minorD = r3(spec.threadProfile.screwMinorDiaMm);
  const useModeledThreads = spec.modelThreads && !place.skipModeledThreads;
  if (useModeledThreads && threadEndZ - threadStartZ >= Math.max(0.8, spec.pitchMm * 0.7)) {
    const needSeparateCore = !startedBody;
    if (needSeparateCore) {
      emitPlainEndSection(
        b,
        place,
        `${place.namePrefix} Thread Core`,
        nextOp(),
        coreStart,
        coreEnd,
        minorD,
        `${place.namePrefix} rod core`,
      );
    }
    emitBoltThreadShank(
      b,
      spec,
      place,
      needSeparateCore ? threadEndZ : coreStart,
      threadStartZ,
      threadEndZ,
      minorD,
      true,
      chamfers,
    );
    return;
  }
  emitPlainEndSection(
    b,
    place,
    `${place.namePrefix} Rod Shaft`,
    nextOp(),
    coreStart,
    coreEnd,
    outerD,
    `${place.namePrefix} rod shaft`,
  );
}

function emitRodBottomCap(
  b: RuggedPlanBuilder,
  place: FastenerAxisPlacement,
  clampedChamfer: number,
  startPlain: number,
  tipEndD: number,
  outerD: number,
  nextOp: () => 'new' | 'add',
): void {
  if (clampedChamfer > 0.05) {
    emitConicalChamfer(
      b,
      place,
      `${place.namePrefix} Bottom Chamfer`,
      nextOp(),
      0,
      tipEndD,
      clampedChamfer,
      outerD,
    );
  }
  if (startPlain > clampedChamfer + 0.05) {
    const z0 = clampedChamfer > 0.05 ? r3(Math.max(0.02, clampedChamfer - 0.05)) : 0;
    emitPlainEndSection(
      b,
      place,
      `${place.namePrefix} Bottom Unthreaded`,
      nextOp(),
      z0,
      startPlain,
      outerD,
      `${place.namePrefix} unthreaded start`,
    );
  }
}

function emitRodTopCap(
  b: RuggedPlanBuilder,
  place: FastenerAxisPlacement,
  lengthMm: number,
  clampedChamfer: number,
  endPlain: number,
  tipEndD: number,
  outerD: number,
): void {
  if (endPlain > clampedChamfer + 0.05) {
    const plainEnd = clampedChamfer > 0.05 ? r3(lengthMm - clampedChamfer + 0.05) : lengthMm;
    emitPlainEndSection(
      b,
      place,
      `${place.namePrefix} Top Unthreaded`,
      'add',
      r3(lengthMm - endPlain),
      plainEnd,
      outerD,
      `${place.namePrefix} unthreaded end`,
    );
  }
  if (clampedChamfer > 0.05) {
    emitConicalChamfer(
      b,
      place,
      `${place.namePrefix} Top Chamfer`,
      'add',
      r3(lengthMm - clampedChamfer),
      outerD,
      lengthMm,
      tipEndD,
    );
  }
}

/**
 * Emits a headless threaded rod or bolt-without-head along `Z = 0..lengthMm` with optional
 * unthreaded end journals, bottom/top lead-in chamfers, and real helical threads.
 */
export function emitThreadedRodSolid(
  b: RuggedPlanBuilder,
  spec: ResolvedBoltSpec,
  place: FastenerAxisPlacement,
): number {
  const lengthMm = place.lengthMm ?? spec.lengthMm;
  const outerD = spec.threadFit.legacyMode ? spec.dMm : spec.threadProfile.majorDiaMm;
  const { tipChamferH, tipEndD } = resolveBoltTipChamfer(
    spec,
    Math.max(0.5, lengthMm * 0.4),
    place.skipTipChamfer === true,
  );
  const { clampedChamfer, startPlain, endPlain, threadStartZ, threadEndZ } = resolveRodSections(
    spec,
    lengthMm,
    tipChamferH,
  );
  const useHelicalModeled =
    spec.modelThreads && !place.skipModeledThreads && shouldUseHelicalEngine(spec);
  const bottomHelixChamfer =
    useHelicalModeled && startPlain <= 0.05 && clampedChamfer > 0.05 ? clampedChamfer : 0;
  const topHelixChamfer =
    useHelicalModeled && endPlain <= 0.05 && clampedChamfer > 0.05 ? clampedChamfer : 0;
  const capBottomChamfer = bottomHelixChamfer > 0 ? 0 : clampedChamfer;
  const capTopChamfer = topHelixChamfer > 0 ? 0 : clampedChamfer;

  let startedBody = false;
  const nextOp = (): 'new' | 'add' => (startedBody ? 'add' : ((startedBody = true), 'new'));

  emitRodBottomCap(b, place, capBottomChamfer, startPlain, tipEndD, outerD, nextOp);
  const { coreStart, coreEnd } = resolveRodCoreSpan(
    lengthMm,
    capBottomChamfer,
    startPlain,
    endPlain,
  );
  const adjCoreStart = bottomHelixChamfer > 0 ? 0 : coreStart;
  const adjCoreEnd = topHelixChamfer > 0 ? lengthMm : coreEnd;
  const adjThreadStart = bottomHelixChamfer > 0 ? 0 : threadStartZ;
  const adjThreadEnd = topHelixChamfer > 0 ? lengthMm : threadEndZ;
  const helixChamfers: HelixChamferOpts | undefined =
    bottomHelixChamfer > 0 || topHelixChamfer > 0
      ? {
          ...(bottomHelixChamfer > 0 ? { startChamferMm: bottomHelixChamfer } : {}),
          ...(topHelixChamfer > 0 ? { endChamferMm: topHelixChamfer } : {}),
        }
      : undefined;

  emitRodThreadedBody(
    b,
    spec,
    place,
    outerD,
    adjCoreStart,
    adjCoreEnd,
    adjThreadStart,
    adjThreadEnd,
    startedBody,
    nextOp,
    helixChamfers,
  );
  emitRodTopCap(b, place, lengthMm, capTopChamfer, endPlain, tipEndD, outerD);
  return r3(lengthMm);
}

/** Computes round/flanged lead-screw nut outer envelope diameters for layout and clearance. */
export function resolveLeadscrewNutEnvelope(spec: ResolvedBoltSpec): {
  readonly barrelD: number;
  readonly flangeD: number;
  readonly flangeH: number;
  readonly bcdRadius: number;
  readonly holeD: number;
} {
  const boreClearD = Math.max(spec.dMm, spec.threadProfile.nutMajorDiaMm);
  const barrelD = r3(Math.max(spec.dMm * 1.42, boreClearD + 2.8, spec.nutAFMm * 0.85));
  const holeD = r3(Math.max(2.6, Math.min(14, spec.dMm * 0.38 + 0.4)));
  const bcdRadius = r3(barrelD / 2 + holeD * 0.85 + 1.2);
  const flangeD = r3(2 * (bcdRadius + holeD * 0.9 + 1.0));
  const flangeH = r3(Math.max(2.4, Math.min(12, spec.nutHMm * 0.28)));
  return { barrelD, flangeD, flangeH, bcdRadius, holeD };
}

/** Emits a cylindrical or 4-hole flanged lead-screw nut body before boring internal threads. */
export function emitLeadScrewNutBody(
  b: RuggedPlanBuilder,
  spec: ResolvedBoltSpec,
  place: FastenerAxisPlacement,
  style: 'leadscrew-round' | 'leadscrew-flange',
  label: string,
): { readonly boreDepth: number; readonly maxChamferOuterD: number } {
  const at = { x: place.u, y: place.v };
  const basePlane = planeAt(b, place, 0, `${place.namePrefix} lead nut base`);
  const env = resolveLeadscrewNutEnvelope(spec);

  if (style === 'leadscrew-round') {
    b.step({
      body: place.bodyKey,
      name: label,
      op: 'new',
      base: place.base,
      planeId: basePlane,
      circles: [{ ...at, d: env.barrelD }],
      distance: spec.nutHMm,
      direction: place.direction,
    });
    return { boreDepth: spec.nutHMm, maxChamferOuterD: r3(env.barrelD * 0.94) };
  }

  b.step({
    body: place.bodyKey,
    name: `${label} Flange`,
    op: 'new',
    base: place.base,
    planeId: basePlane,
    circles: [{ ...at, d: env.flangeD }],
    distance: env.flangeH,
    direction: place.direction,
  });
  const barrelStart = r3(Math.max(0.2, env.flangeH - 0.15));
  b.step({
    body: place.bodyKey,
    name: label,
    op: 'add',
    base: place.base,
    planeId: planeAt(b, place, barrelStart, `${place.namePrefix} barrel`),
    circles: [{ ...at, d: env.barrelD }],
    distance: r3(Math.max(1, spec.nutHMm - barrelStart)),
    direction: place.direction,
  });

  const anglesDeg = [45, 135, 225, 315];
  const mountCircles = anglesDeg.map((deg) => {
    const rad = (deg * Math.PI) / 180;
    return {
      x: r3(place.u + Math.cos(rad) * env.bcdRadius),
      y: r3(place.v + Math.sin(rad) * env.bcdRadius),
      d: env.holeD,
    };
  });
  b.step({
    body: place.bodyKey,
    name: `${label} Mounting Holes`,
    op: 'cut',
    base: place.base,
    planeId: planeAt(b, place, -0.05, `${place.namePrefix} hole cut base`),
    circles: mountCircles,
    distance: r3(env.flangeH + 0.12),
    direction: place.direction,
  });

  return { boreDepth: spec.nutHMm, maxChamferOuterD: r3(env.barrelD * 0.94) };
}
