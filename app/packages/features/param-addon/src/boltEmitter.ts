import type { NodeId, ParametricBasePlane } from '@3da/core';
import { emitLeadScrewNutBody } from './boltRodAndLeadNut';
import type { BoltHeadStyle, NutStyle, ResolvedBoltSpec } from './boltTables';
import {
  emitBoltThreadShank,
  emitNutBoreThreadsAndChamfer,
  emitPartialBoltShank,
  fastenerPlaneAt as planeAt,
  resolveBoltTipChamfer,
  shouldUseHelicalEngine,
} from './boltThreadsChamfer';
import type { RuggedPlanBuilder } from './ruggedBoxBuilder';
import { r3 } from './ruggedBoxDims';

export type FastenerAxisPlacement = {
  readonly base: ParametricBasePlane;
  readonly originOffsetMm: number;
  readonly u: number;
  readonly v: number;
  readonly direction: 'positive' | 'negative';
  readonly bodyKey: string;
  readonly namePrefix: string;
  readonly lengthMm?: number | undefined;
  readonly headStyle?: BoltHeadStyle | undefined;
  readonly nutStyle?: NutStyle | undefined;
  readonly clearanceMm?: number | undefined;
  readonly skipPartialThread?: boolean | undefined;
  readonly skipTipChamfer?: boolean | undefined;
  readonly skipModeledThreads?: boolean | undefined;
  readonly skipNutChamfer?: boolean | undefined;
  readonly hexNutLabel?: string | undefined;
};

function emitButtonOrFlatHead(
  b: RuggedPlanBuilder,
  spec: ResolvedBoltSpec,
  p: FastenerAxisPlacement,
  headStyle: 'button' | 'flat',
  basePlane: NodeId | undefined,
): void {
  const { head, dMm } = spec;
  const at = { x: p.u, y: p.v };
  if (headStyle === 'button') {
    const pMid = planeAt(b, p, head.headH * 0.45, `${p.namePrefix} dome mid`);
    const pTop = planeAt(b, p, head.headH, `${p.namePrefix} dome shoulder`);
    b.loftStep({
      body: p.bodyKey,
      name: `${p.namePrefix} Button Head`,
      op: 'new',
      ruled: false,
      profileA: {
        name: `${p.namePrefix} Button Crown`,
        base: p.base,
        planeId: basePlane,
        circles: [{ ...at, d: r3(head.headD * 0.56) }],
      },
      midProfiles: [
        {
          name: `${p.namePrefix} Button Mid`,
          base: p.base,
          planeId: pMid,
          circles: [{ ...at, d: r3(head.headD * 0.88) }],
        },
      ],
      profileB: {
        name: `${p.namePrefix} Button Shoulder`,
        base: p.base,
        planeId: pTop,
        circles: [{ ...at, d: head.headD }],
      },
    });
    return;
  }

  const pEnd = planeAt(b, p, head.headH, `${p.namePrefix} countersunk neck`);
  b.loftStep({
    body: p.bodyKey,
    name: `${p.namePrefix} Flat Head`,
    op: 'new',
    ruled: true,
    profileA: {
      name: `${p.namePrefix} Countersunk Face`,
      base: p.base,
      planeId: basePlane,
      circles: [{ ...at, d: head.headD }],
    },
    profileB: {
      name: `${p.namePrefix} Countersunk Neck`,
      base: p.base,
      planeId: pEnd,
      circles: [{ ...at, d: dMm }],
    },
  });
}

function emitHead(
  b: RuggedPlanBuilder,
  spec: ResolvedBoltSpec,
  p: FastenerAxisPlacement,
  headStyle: BoltHeadStyle,
): void {
  const { head } = spec;
  const basePlane = planeAt(b, p, 0, `${p.namePrefix} head base`);
  const at = { x: p.u, y: p.v };
  if (headStyle === 'hex') {
    b.step({
      body: p.bodyKey,
      name: `${p.namePrefix} Hex Head`,
      op: 'new',
      base: p.base,
      planeId: basePlane,
      polygons: [{ ...at, r: r3(head.hexAF / Math.sqrt(3)), sides: 6 }],
      distance: head.headH,
      direction: p.direction,
    });
    return;
  }
  if (headStyle === 'shcs') {
    b.step({
      body: p.bodyKey,
      name: `${p.namePrefix} Head`,
      op: 'new',
      base: p.base,
      planeId: basePlane,
      circles: [{ ...at, d: head.headD }],
      distance: head.headH,
      direction: p.direction,
    });
    return;
  }
  emitButtonOrFlatHead(b, spec, p, headStyle, basePlane);
}

function emitShank(
  b: RuggedPlanBuilder,
  spec: ResolvedBoltSpec,
  p: FastenerAxisPlacement,
  headStyle: BoltHeadStyle,
  lengthMm: number,
  tipStartZ: number,
  totalZ: number,
  tipChamferH: number,
  minorD: number,
): void {
  const { head, dMm, pitchMm, partialThread, threadLengthMm } = spec;
  const at = { x: p.u, y: p.v };
  const overlap = r3(Math.min(0.18, head.headH * 0.15));
  const gripLen = r3(lengthMm - threadLengthMm);
  const grooveH = r3(Math.min(0.6, Math.max(0.25, pitchMm * 0.5)));
  const hasPartialCue =
    !p.skipPartialThread &&
    partialThread &&
    headStyle !== 'flat' &&
    gripLen >= Math.max(2, pitchMm * 2) &&
    tipStartZ > head.headH + gripLen + grooveH + 0.5;
  const shankBaseZ =
    headStyle === 'flat' || hasPartialCue ? r3(Math.max(0.05, head.headH - overlap)) : 0;
  const useModeledThreads = spec.modelThreads && !p.skipModeledThreads;
  const useHelicalChamfer = useModeledThreads && shouldUseHelicalEngine(spec);
  const endZ = useHelicalChamfer ? totalZ : tipStartZ;
  const helixChamfers =
    useHelicalChamfer && tipChamferH > 0.05 ? { endChamferMm: tipChamferH } : undefined;

  if (!hasPartialCue) {
    if (useModeledThreads) {
      emitBoltThreadShank(b, spec, p, shankBaseZ, head.headH, endZ, minorD, false, helixChamfers);
      return;
    }
    b.step({
      body: p.bodyKey,
      name: `${p.namePrefix} Shaft`,
      op: 'add',
      base: p.base,
      planeId: planeAt(b, p, shankBaseZ, `${p.namePrefix} shaft start`),
      circles: [{ ...at, d: dMm }],
      distance: r3(tipStartZ - shankBaseZ),
      direction: p.direction,
    });
    return;
  }

  emitPartialBoltShank(
    b,
    spec,
    p,
    shankBaseZ,
    r3(head.headH + gripLen),
    grooveH,
    endZ,
    minorD,
    useModeledThreads,
    helixChamfers,
  );
}

/** Emits a native 3DA bolt solid along `place.base` starting at `place.originOffsetMm`. */
export function emitBoltSolid(
  b: RuggedPlanBuilder,
  spec: ResolvedBoltSpec,
  place: FastenerAxisPlacement,
): number {
  const headStyle = place.headStyle ?? spec.headStyle;
  const lengthMm = place.lengthMm ?? spec.lengthMm;
  const { head, dMm } = spec;
  const at = { x: place.u, y: place.v };

  emitHead(b, spec, place, headStyle);
  const totalZ = headStyle === 'flat' ? lengthMm : r3(head.headH + lengthMm);
  const shankAvailLen = headStyle === 'flat' ? Math.max(0.5, lengthMm - head.headH) : lengthMm;
  const { tipChamferH, tipEndD } = resolveBoltTipChamfer(
    spec,
    shankAvailLen,
    place.skipTipChamfer === true,
  );
  const tipStartZ = r3(totalZ - tipChamferH);
  const minorD = r3(spec.threadProfile.screwMinorDiaMm);
  const cutTipInHelix =
    spec.modelThreads && !place.skipModeledThreads && shouldUseHelicalEngine(spec);

  emitShank(b, spec, place, headStyle, lengthMm, tipStartZ, totalZ, tipChamferH, minorD);
  if (tipChamferH > 0.05 && !cutTipInHelix) {
    const tipBaseD =
      spec.modelThreads && !spec.threadFit.legacyMode ? spec.threadProfile.majorDiaMm : dMm;
    b.loftStep({
      body: place.bodyKey,
      name: `${place.namePrefix} Tip Chamfer`,
      op: 'add',
      ruled: true,
      profileA: {
        name: `${place.namePrefix} Tip Shoulder`,
        base: place.base,
        planeId: planeAt(b, place, tipStartZ, `${place.namePrefix} tip start`),
        circles: [{ ...at, d: tipBaseD }],
      },
      profileB: {
        name: `${place.namePrefix} Tip End`,
        base: place.base,
        planeId: planeAt(b, place, totalZ, `${place.namePrefix} tip end`),
        circles: [{ ...at, d: tipEndD }],
      },
    });
  }
  if (headStyle !== 'hex' && head.socketAF > 0) {
    const socketDepth = r3(Math.min(head.headH * 0.62, head.headH - 0.35));
    if (socketDepth >= 0.3) {
      b.step({
        body: place.bodyKey,
        name: `${place.namePrefix} Socket`,
        op: 'cut',
        base: place.base,
        planeId: planeAt(b, place, 0, `${place.namePrefix} socket base`),
        polygons: [{ ...at, r: r3(head.socketAF / Math.sqrt(3)), sides: 6 }],
        distance: socketDepth,
        direction: place.direction,
      });
    }
  }
  return r3(totalZ);
}

function emitWingOrFlangeNut(
  b: RuggedPlanBuilder,
  spec: ResolvedBoltSpec,
  place: FastenerAxisPlacement,
  style: 'wing' | 'flange',
  label: string,
): number {
  const basePlane = planeAt(b, place, 0, `${place.namePrefix} nut base`);
  const at = { x: place.u, y: place.v };
  const nutR = r3(spec.nutAFMm / Math.sqrt(3));
  if (style === 'flange') {
    const flangeH = r3(Math.max(0.8, spec.nutHMm * 0.32));
    const hexStart = r3(Math.max(0.2, flangeH - 0.15));
    const hexH = r3(spec.nutHMm * 0.84);
    b.step({
      body: place.bodyKey,
      name: `${label} Flange`,
      op: 'new',
      base: place.base,
      planeId: basePlane,
      circles: [{ ...at, d: r3(spec.nutAFMm * 1.42) }],
      distance: flangeH,
      direction: place.direction,
    });
    b.step({
      body: place.bodyKey,
      name: label,
      op: 'add',
      base: place.base,
      planeId: planeAt(b, place, hexStart, `${place.namePrefix} nut hex`),
      polygons: [{ ...at, r: nutR, sides: 6 }],
      distance: hexH,
      direction: place.direction,
    });
    return r3(hexStart + hexH);
  }
  const bossD = r3(Math.max(spec.nutAFMm * 1.05, spec.dMm * 1.9));
  const wingThick = r3(Math.max(1.8, spec.dMm * 0.44));
  const wingSpan = r3(Math.max(5.5, spec.nutAFMm * 0.85));
  const rWing = r3(Math.max(0.6, wingThick * 0.45));
  b.step({
    body: place.bodyKey,
    name: label,
    op: 'new',
    base: place.base,
    planeId: basePlane,
    circles: [{ ...at, d: bossD }],
    distance: spec.nutHMm,
    direction: place.direction,
  });
  b.step({
    body: place.bodyKey,
    name: `${label} Wings`,
    op: 'add',
    base: place.base,
    planeId: basePlane,
    roundedRects: [
      {
        x: r3(place.u - bossD * 0.45 - wingSpan),
        y: r3(place.v - wingThick / 2),
        w: r3(wingSpan + bossD * 0.15),
        h: wingThick,
        r: rWing,
      },
      {
        x: r3(place.u + bossD * 0.3),
        y: r3(place.v - wingThick / 2),
        w: r3(wingSpan + bossD * 0.15),
        h: wingThick,
        r: rWing,
      },
    ],
    distance: r3(spec.nutHMm * 1.55),
    direction: place.direction,
  });
  return spec.nutHMm;
}

function emitNylocNut(
  b: RuggedPlanBuilder,
  spec: ResolvedBoltSpec,
  place: FastenerAxisPlacement,
  boreD: number,
  label: string,
): number {
  const basePlane = planeAt(b, place, 0, `${place.namePrefix} nut base`);
  const at = { x: place.u, y: place.v };
  const nutR = r3(spec.nutAFMm / Math.sqrt(3));
  const collarStart = r3(spec.nutHMm * 0.9);
  const collarEnd = r3(spec.nutHMm * 1.42);
  const collarBaseD = r3(Math.max(boreD + 1.0, spec.nutAFMm * 0.96));
  b.step({
    body: place.bodyKey,
    name: label,
    op: 'new',
    base: place.base,
    planeId: basePlane,
    polygons: [{ ...at, r: nutR, sides: 6 }],
    distance: spec.nutHMm,
    direction: place.direction,
  });
  b.loftStep({
    body: place.bodyKey,
    name: `${label} Nylon Collar`,
    op: 'add',
    ruled: true,
    profileA: {
      name: `${place.namePrefix} Collar Base`,
      base: place.base,
      planeId: planeAt(b, place, collarStart, `${place.namePrefix} collar base`),
      circles: [{ ...at, d: collarBaseD }],
    },
    profileB: {
      name: `${place.namePrefix} Collar Top`,
      base: place.base,
      planeId: planeAt(b, place, collarEnd, `${place.namePrefix} collar top`),
      circles: [{ ...at, d: r3(Math.max(boreD + 0.5, boreD + (collarBaseD - boreD) * 0.5)) }],
    },
  });
  return collarEnd;
}

function emitCapNut(
  b: RuggedPlanBuilder,
  spec: ResolvedBoltSpec,
  place: FastenerAxisPlacement,
  label: string,
): number {
  const basePlane = planeAt(b, place, 0, `${place.namePrefix} nut base`);
  const at = { x: place.u, y: place.v };
  const nutR = r3(spec.nutAFMm / Math.sqrt(3));
  const hexH = r3(spec.nutHMm * 0.9);
  const capBaseD = r3(spec.nutAFMm * 0.96);
  b.step({
    body: place.bodyKey,
    name: label,
    op: 'new',
    base: place.base,
    planeId: basePlane,
    polygons: [{ ...at, r: nutR, sides: 6 }],
    distance: hexH,
    direction: place.direction,
  });
  b.loftStep({
    body: place.bodyKey,
    name: `${label} Acorn Dome`,
    op: 'add',
    ruled: false,
    profileA: {
      name: `${place.namePrefix} Dome Base`,
      base: place.base,
      planeId: planeAt(b, place, r3(hexH * 0.88), `${place.namePrefix} dome base`),
      circles: [{ ...at, d: capBaseD }],
    },
    midProfiles: [
      {
        name: `${place.namePrefix} Dome Mid`,
        base: place.base,
        planeId: planeAt(b, place, r3(spec.nutHMm * 1.32), `${place.namePrefix} dome mid`),
        circles: [{ ...at, d: r3(capBaseD * 0.72) }],
      },
    ],
    profileB: {
      name: `${place.namePrefix} Dome Crown`,
      base: place.base,
      planeId: planeAt(b, place, r3(spec.nutHMm * 1.62), `${place.namePrefix} dome crown`),
      circles: [{ ...at, d: r3(Math.max(1.0, capBaseD * 0.34)) }],
    },
  });
  return r3(spec.nutHMm * 0.92);
}

function emitNylocOrCapNut(
  b: RuggedPlanBuilder,
  spec: ResolvedBoltSpec,
  place: FastenerAxisPlacement,
  style: 'nyloc' | 'cap',
  boreD: number,
  label: string,
): number {
  return style === 'nyloc'
    ? emitNylocNut(b, spec, place, boreD, label)
    : emitCapNut(b, spec, place, label);
}

/** Emits a native 3DA nut solid (Hex, Square, Nyloc, Flange, Wing, or Cap/Acorn) with clearance bore. */
export function emitNutSolid(
  b: RuggedPlanBuilder,
  spec: ResolvedBoltSpec,
  place: FastenerAxisPlacement,
): void {
  const style = place.nutStyle ?? spec.nutStyle;
  const boreD =
    place.clearanceMm !== undefined
      ? r3(spec.dMm + Math.max(0, place.clearanceMm))
      : spec.threadFit.legacyMode
        ? r3(spec.dMm + Math.max(0, spec.nutClearanceMm))
        : r3(spec.dMm + 2 * spec.threadFit.internalRadialOffsetMm);
  const basePlane = planeAt(b, place, 0, `${place.namePrefix} nut base`);
  const at = { x: place.u, y: place.v };
  const label = place.hexNutLabel ?? `${place.namePrefix} Nut`;
  let boreDepth = spec.nutHMm;
  let maxChamferOuterD: number | undefined;

  if (style === 'leadscrew-round' || style === 'leadscrew-flange') {
    const res = emitLeadScrewNutBody(b, spec, place, style, label);
    boreDepth = res.boreDepth;
    maxChamferOuterD = res.maxChamferOuterD;
  } else if (style === 'square') {
    const af = spec.nutAFMm;
    b.step({
      body: place.bodyKey,
      name: label,
      op: 'new',
      base: place.base,
      planeId: basePlane,
      rects: [{ x: r3(place.u - af / 2), y: r3(place.v - af / 2), w: af, h: af }],
      distance: spec.nutHMm,
      direction: place.direction,
    });
  } else if (style === 'flange' || style === 'wing') {
    boreDepth = emitWingOrFlangeNut(b, spec, place, style, label);
  } else if (style === 'nyloc' || style === 'cap') {
    boreDepth = emitNylocOrCapNut(b, spec, place, style, boreD, label);
  } else {
    b.step({
      body: place.bodyKey,
      name: label,
      op: 'new',
      base: place.base,
      planeId: basePlane,
      polygons: [{ ...at, r: r3(spec.nutAFMm / Math.sqrt(3)), sides: 6 }],
      distance: spec.nutHMm,
      direction: place.direction,
    });
  }

  emitNutBoreThreadsAndChamfer(
    b,
    spec,
    place,
    style,
    label,
    boreD,
    boreDepth,
    place.skipModeledThreads === true,
    place.skipNutChamfer === true,
    maxChamferOuterD,
  );
}
