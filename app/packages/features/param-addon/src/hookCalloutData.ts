import type { DisplayUnit, ParametricValues, Vec3 } from '@3da/core';
import {
  effectiveEndAngleDeg,
  readHookDims,
  resolveEndKinematics,
  type HookDims,
  type HookEndSpec,
} from './hookPlan';
import { resolveSquareRectKinematics } from './hookRectEnd';
import { formatParamLength } from './paramUnits';

export type HookCalloutGroup = 'stock' | 'endA' | 'endB';
export type HookCalloutSide = 'left' | 'right' | 'top' | 'bottom';

export type HookCalloutSpec = {
  readonly id: string;
  readonly label: string;
  readonly anchorMm: Vec3;
  readonly spanMm?: readonly [Vec3, Vec3] | undefined;
  readonly fieldKeys: readonly string[];
  readonly group: HookCalloutGroup;
  readonly preferredSide: HookCalloutSide;
};

export type HookCalloutBuildResult = {
  readonly callouts: readonly HookCalloutSpec[];
  readonly hullMm: readonly Vec3[];
};

const HOOK_PRESET_COPY: Readonly<Record<string, (unit: DisplayUnit) => string>> = {
  's-hook': (u) =>
    `Standard flat-bar S-hook with matching ${formatParamLength(12, u)} round bends facing opposite sides (180° sweep, ${formatParamLength(10, u)} mouth opening, ${formatParamLength(4, u)} rounded tips).`,
  'c-hook': (u) =>
    `Flat-bar C-hook with matching ${formatParamLength(12, u)} round bends facing the same side (180° sweep, ${formatParamLength(10, u)} mouth opening, ${formatParamLength(4, u)} rounded tips).`,
  'j-hook': (u) =>
    `Deep single-ended J-hook: wide ${formatParamLength(14, u)} round hanging loop at End A and a compact 90° flat-tipped bottom foot at End B (${formatParamLength(85, u)} spine).`,
  'double-j': (u) =>
    `Symmetric open Double J-hook with opposing 135° bends, ${formatParamLength(12, u)} openings, and ${formatParamLength(6, u)} rounded tips for quick hang-and-lift clearance.`,
  'round-s-hook': (u) =>
    `Round-wire S-hook swept from ${formatParamLength(6, u)} circular stock with opposing ${formatParamLength(12, u)} round loops and smooth hemispherical end caps.`,
  'square-shelf-s': (u) =>
    `Flat-bar S-hook with ${formatParamLength(22, u)} square loops on both ends to hang flat over shelves, brackets, or square tubing (${formatParamLength(8, u)} flat return lips).`,
  'rect-frame-c': (u) =>
    `Flat-bar C-hook with matching ${formatParamLength(32, u)} × ${formatParamLength(18, u)} rectangular loops facing the same side to slip around flat frames or wide rails (${formatParamLength(8, u)} flat lips).`,
};

/** Plain-language tooltip describing what each built-in Parametric Hook preset makes. */
export function resolveHookPresetTooltip(
  presetId: string,
  displayUnit: DisplayUnit,
): string | null {
  const fn = HOOK_PRESET_COPY[presetId];
  return fn ? fn(displayUnit) : null;
}

/** True when the given active/hovered/focused field key corresponds to this callout. */
export function calloutMatchesField(spec: HookCalloutSpec, activeFieldKey: string | null): boolean {
  if (!activeFieldKey) return false;
  return spec.fieldKeys.includes(activeFieldKey);
}

function endPtToWorld(u: number, v: number, end: HookEndSpec, isEndB: boolean, zMid: number): Vec3 {
  const effRad = (effectiveEndAngleDeg(end) * Math.PI) / 180;
  const c = Math.cos(effRad);
  const s = Math.sin(effRad);
  return { x: u * c, y: isEndB ? -v : v, z: zMid - u * s };
}

function pushRoundEndCallouts(
  out: HookCalloutSpec[],
  hull: Vec3[],
  end: HookEndSpec,
  prefix: 'endA' | 'endB',
  tag: 'End A' | 'End B',
  isEndB: boolean,
  halfH: number,
  halfT: number,
  zMid: number,
  unit: DisplayUnit,
): void {
  const k = resolveEndKinematics(end, halfH, halfT);
  const pt = (u: number, v: number): Vec3 => endPtToWorld(u, v, end, isEndB, zMid);
  const side: HookCalloutSide = isEndB ? 'right' : 'left';
  const rApex = pt(k.c1x, k.cy + k.rIn);
  const outerRad = k.rOut;
  const sweepA = k.alphaRad * 0.72;
  const sweepPt = pt(k.c2x + outerRad * Math.cos(sweepA), k.cy + outerRad * Math.sin(sweepA));
  const mouthStart = pt(-halfT, k.cy);
  const mouthEnd = pt(k.c2x + k.rIn * k.nxOut, k.cy + k.rIn * k.nyOut);
  const mouthMid = pt(
    (-halfT + (k.c2x + k.rIn * k.nxOut)) * 0.5,
    (k.cy + (k.cy + k.rIn * k.nyOut)) * 0.5,
  );
  const tipStart = pt(k.c2x + (k.rIn + halfT) * k.nxOut, k.cy + (k.rIn + halfT) * k.nyOut);
  const tipEnd = pt(
    k.c2x + (k.rIn + halfT) * k.nxOut + k.ux * k.tipLen,
    k.cy + (k.rIn + halfT) * k.nyOut + k.uy * k.tipLen,
  );
  const tipStyleLabel = end.tipStyle === 'round' ? 'Round' : 'Flat';

  hull.push(
    rApex,
    pt(k.c1x, k.cy + outerRad),
    sweepPt,
    pt(k.c2x - outerRad, k.cy),
    mouthStart,
    mouthEnd,
    tipEnd,
  );

  out.push(
    {
      id: `${prefix}-radius`,
      label: `${tag} R: ${formatParamLength(end.radius, unit, 1, 2)}`,
      anchorMm: rApex,
      fieldKeys: [`${prefix}Radius`, `${prefix}Shape`, `${prefix}Direction`, `${prefix}AngleDeg`],
      group: prefix,
      preferredSide: side,
    },
    {
      id: `${prefix}-sweep`,
      label: `${tag} sweep: ${String(Math.round(end.sweepDeg))}°`,
      anchorMm: sweepPt,
      fieldKeys: [`${prefix}SweepDeg`],
      group: prefix,
      preferredSide: isEndB ? 'bottom' : 'top',
    },
    {
      id: `${prefix}-mouth`,
      label: `${tag} mouth: ${formatParamLength(end.opening, unit, 1, 2)}`,
      anchorMm: mouthMid,
      spanMm: [mouthStart, mouthEnd],
      fieldKeys: [`${prefix}Opening`],
      group: prefix,
      preferredSide: side,
    },
    {
      id: `${prefix}-tip`,
      label: `${tag} tip: ${formatParamLength(end.tipLength, unit, 1, 2)} ${tipStyleLabel}`,
      anchorMm: {
        x: (tipStart.x + tipEnd.x) * 0.5,
        y: (tipStart.y + tipEnd.y) * 0.5,
        z: (tipStart.z + tipEnd.z) * 0.5,
      },
      fieldKeys: [`${prefix}TipLength`, `${prefix}TipStyle`, 'edgeFillet'],
      group: prefix,
      preferredSide: side,
    },
  );
}

function pushSquareRectSizeCallouts(
  out: HookCalloutSpec[],
  end: HookEndSpec,
  prefix: 'endA' | 'endB',
  tag: 'End A' | 'End B',
  isEndB: boolean,
  p1: Vec3,
  p2: Vec3,
  widthMid: Vec3,
  depthMid: Vec3,
  width: number,
  depth: number,
  unit: DisplayUnit,
): void {
  const side: HookCalloutSide = isEndB ? 'right' : 'left';
  if (end.shape === 'square') {
    out.push({
      id: `${prefix}-size`,
      label: `${tag} size: ${formatParamLength(width, unit, 1, 2)}`,
      anchorMm: widthMid,
      spanMm: [p1, p2],
      fieldKeys: [
        `${prefix}InnerSize`,
        `${prefix}Shape`,
        `${prefix}Direction`,
        `${prefix}AngleDeg`,
      ],
      group: prefix,
      preferredSide: isEndB ? 'bottom' : 'top',
    });
    return;
  }
  out.push(
    {
      id: `${prefix}-width`,
      label: `${tag} W: ${formatParamLength(width, unit, 1, 2)}`,
      anchorMm: widthMid,
      spanMm: [p1, p2],
      fieldKeys: [
        `${prefix}InnerWidth`,
        `${prefix}Shape`,
        `${prefix}Direction`,
        `${prefix}AngleDeg`,
      ],
      group: prefix,
      preferredSide: isEndB ? 'bottom' : 'top',
    },
    {
      id: `${prefix}-depth`,
      label: `${tag} D: ${formatParamLength(depth, unit, 1, 2)}`,
      anchorMm: depthMid,
      fieldKeys: [`${prefix}InnerDepth`],
      group: prefix,
      preferredSide: side,
    },
  );
}

function pushSquareRectEndCallouts(
  out: HookCalloutSpec[],
  hull: Vec3[],
  end: HookEndSpec,
  prefix: 'endA' | 'endB',
  tag: 'End A' | 'End B',
  isEndB: boolean,
  halfH: number,
  halfT: number,
  zMid: number,
  unit: DisplayUnit,
): void {
  const k = resolveSquareRectKinematics(end, halfH, halfT);
  const pt = (u: number, v: number): Vec3 => endPtToWorld(u, v, end, isEndB, zMid);
  const side: HookCalloutSide = isEndB ? 'right' : 'left';
  const p1 = pt(k.p1.x, k.p1.y);
  const p2 = pt(k.p2.x, k.p2.y);
  const widthMid = pt(-halfT - k.width * 0.5, halfH + k.depth);
  const depthMid = pt(-halfT - k.width, halfH + k.depth * 0.5);
  const mouthStart = pt(-halfT, halfH);
  const mouthEnd = pt(k.p3Base.x, k.p3Base.y);
  const tipPt = pt(k.pTip.x, k.pTip.y);
  hull.push(p1, p2, pt(k.p2.x - halfT * 2, k.p2.y + halfT * 2), mouthStart, mouthEnd, tipPt);
  pushSquareRectSizeCallouts(
    out,
    end,
    prefix,
    tag,
    isEndB,
    p1,
    p2,
    widthMid,
    depthMid,
    k.width,
    k.depth,
    unit,
  );
  out.push(
    {
      id: `${prefix}-corner`,
      label: `${tag} corner R: ${formatParamLength(k.rIn, unit, 1, 2)}`,
      anchorMm: p1,
      fieldKeys: [`${prefix}CornerRadius`],
      group: prefix,
      preferredSide: isEndB ? 'bottom' : 'top',
    },
    {
      id: `${prefix}-mouth`,
      label: `${tag} mouth: ${formatParamLength(end.opening, unit, 1, 2)}`,
      anchorMm: pt((-halfT + k.p3Base.x) * 0.5, halfH),
      spanMm: [mouthStart, mouthEnd],
      fieldKeys: [`${prefix}Opening`],
      group: prefix,
      preferredSide: side,
    },
    {
      id: `${prefix}-tip`,
      label: `${tag} tip: ${formatParamLength(end.tipLength, unit, 1, 2)} ${end.tipStyle === 'round' ? 'Round' : 'Flat'}`,
      anchorMm: tipPt,
      fieldKeys: [`${prefix}TipLength`, `${prefix}TipStyle`, 'edgeFillet'],
      group: prefix,
      preferredSide: side,
    },
  );
}

function pushStockCallouts(
  out: HookCalloutSpec[],
  hull: Vec3[],
  d: HookDims,
  halfH: number,
  halfT: number,
  zMid: number,
  zTop: number,
  unit: DisplayUnit,
): void {
  const spineBot: Vec3 = { x: halfT, y: -halfH, z: zMid };
  const spineTop: Vec3 = { x: halfT, y: halfH, z: zMid };
  hull.push(spineBot, spineTop, { x: -halfT, y: 0, z: 0 }, { x: halfT, y: 0, z: zTop });

  out.push(
    {
      id: 'spine',
      label: `Spine: ${formatParamLength(d.centerLength, unit, 1, 2)}`,
      anchorMm: { x: -halfT, y: 0, z: zMid },
      spanMm: [spineBot, spineTop],
      fieldKeys: ['centerLength'],
      group: 'stock',
      preferredSide: 'left',
    },
    {
      id: 'stock-thickness',
      label:
        d.stockShape === 'round'
          ? `Wire Ø: ${formatParamLength(d.stockThickness, unit, 1, 2)}`
          : `Thick: ${formatParamLength(d.stockThickness, unit, 1, 2)}`,
      anchorMm: { x: halfT, y: -halfH * 0.25, z: zTop },
      fieldKeys: ['stockThickness', 'stockShape'],
      group: 'stock',
      preferredSide: 'right',
    },
  );

  if (d.stockShape === 'flat') {
    out.push({
      id: 'stock-width',
      label: `Width: ${formatParamLength(d.stockWidth, unit, 1, 2)}`,
      anchorMm: { x: halfT, y: halfH * 0.25, z: d.stockWidth },
      spanMm: [
        { x: halfT, y: halfH * 0.25, z: 0 },
        { x: halfT, y: halfH * 0.25, z: d.stockWidth },
      ],
      fieldKeys: ['stockWidth', 'stockShape'],
      group: 'stock',
      preferredSide: 'right',
    });
  }
}

/** Builds live 3D viewport callout specs and hull points for the current Parametric Hook values. */
export function buildHookCalloutSpecs(
  values: ParametricValues,
  unit: DisplayUnit,
): HookCalloutBuildResult {
  const d = readHookDims(values);
  const halfH = d.centerLength * 0.5;
  const halfT = d.stockThickness * 0.5;
  const zMid = d.stockShape === 'round' ? halfT : d.stockWidth * 0.5;
  const zTop = d.stockShape === 'flat' ? d.stockWidth : d.stockThickness;

  const callouts: HookCalloutSpec[] = [];
  const hullMm: Vec3[] = [];

  pushStockCallouts(callouts, hullMm, d, halfH, halfT, zMid, zTop, unit);

  const pushEnd = (
    end: HookEndSpec,
    prefix: 'endA' | 'endB',
    tag: 'End A' | 'End B',
    isEndB: boolean,
  ) => {
    if (end.shape === 'round') {
      pushRoundEndCallouts(callouts, hullMm, end, prefix, tag, isEndB, halfH, halfT, zMid, unit);
    } else {
      pushSquareRectEndCallouts(
        callouts,
        hullMm,
        end,
        prefix,
        tag,
        isEndB,
        halfH,
        halfT,
        zMid,
        unit,
      );
    }
  };

  pushEnd(d.endA, 'endA', 'End A', false);
  pushEnd(d.endB, 'endB', 'End B', true);

  return { callouts, hullMm };
}
