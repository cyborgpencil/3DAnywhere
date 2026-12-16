import { resolveBoltSpec } from './boltTables';
import type { RuggedPlanBuilder } from './ruggedBoxBuilder';
import { r3 } from './ruggedBoxDims';
import { polyContour } from './ruggedBoxGussets';
import { computeTTrackHolePositions } from './tTrackPlan';
import type { TTrackProfileDims, TTrackProfileId } from './tTrackProfiles';

export type TTrackInsertType =
  | 't-bolt-slider'
  | 'insert-plate'
  | 'stop-block'
  | 'hold-down'
  | 'end-cap'
  | 'connector'
  | 'miter-bar';

export type TTrackInsertFastenerSize = 'M6' | 'M8' | '1/4-20' | '5/16-18';

export type ResolvedInsertFastener = {
  readonly key: TTrackInsertFastenerSize;
  readonly label: string;
  readonly boreDia: number;
  readonly nutAFMm: number;
  readonly nutHMm: number;
};

export type TTrackInsertDims = TTrackProfileDims & {
  readonly profileId: TTrackProfileId;
  readonly profileLabel: string;
  readonly insertType: TTrackInsertType;
  readonly clearance: number;
  readonly length: number;
  readonly headWidth: number;
  readonly effHeadHeight: number;
  readonly effNeckWidth: number;
  readonly maxHeadHeight: number;
  readonly stopHeight: number;
  readonly fastener: ResolvedInsertFastener;
  readonly nutPocket: boolean;
  readonly holeSpacing: number;
  readonly endHoleOffset: number;
};

export function resolveInsertFastener(raw: unknown): ResolvedInsertFastener {
  if (raw === 'M8') {
    const b = resolveBoltSpec({ system: 'metric', metricSize: 'M8', partMode: 'nut-only' });
    return {
      key: 'M8',
      label: 'M8',
      boreDia: r3(b.dMm + 0.3),
      nutAFMm: b.nutAFMm,
      nutHMm: b.nutHMm,
    };
  }
  if (raw === '1/4-20') {
    const b = resolveBoltSpec({ system: 'sae', saeSize: '1/4', partMode: 'nut-only' });
    return {
      key: '1/4-20',
      label: '1/4-20',
      boreDia: r3(b.dMm + 0.3),
      nutAFMm: r3(b.nutAFMm),
      nutHMm: r3(b.nutHMm),
    };
  }
  if (raw === '5/16-18') {
    const b = resolveBoltSpec({ system: 'sae', saeSize: '5/16', partMode: 'nut-only' });
    return {
      key: '5/16-18',
      label: '5/16-18',
      boreDia: r3(b.dMm + 0.3),
      nutAFMm: r3(b.nutAFMm),
      nutHMm: r3(b.nutHMm),
    };
  }
  const b = resolveBoltSpec({ system: 'metric', metricSize: 'M6', partMode: 'nut-only' });
  return { key: 'M6', label: 'M6', boreDia: r3(b.dMm + 0.3), nutAFMm: b.nutAFMm, nutHMm: b.nutHMm };
}

/** 6-vertex CCW hex polygon whose flat-to-flat axis aligns with Y (across track width). */
export function hexPocketContour(
  cx: number,
  cy: number,
  acrossFlatsMm: number,
): [number, number][] {
  const rad = acrossFlatsMm / Math.sqrt(3);
  const pts: [number, number][] = [];
  for (let i = 0; i < 6; i += 1) {
    const ang = (i * Math.PI) / 3;
    pts.push([r3(cx + rad * Math.cos(ang)), r3(cy + rad * Math.sin(ang))]);
  }
  return pts;
}

/** 8-vertex CCW inverted-T cross section on YZ (`y` across track width, `z` from `zBase`). */
export function buildTInsertCrossSection(
  headW: number,
  headH: number,
  neckW: number,
  totalH: number,
  zBase = 0,
): [number, number][] {
  const hh = r3(headW / 2);
  const hn = r3(neckW / 2);
  const z0 = r3(zBase);
  const zShoulder = r3(zBase + headH);
  const zTop = r3(zBase + totalH);
  return [
    [-hh, z0],
    [hh, z0],
    [hh, zShoulder],
    [hn, zShoulder],
    [hn, zTop],
    [-hn, zTop],
    [-hn, zShoulder],
    [-hh, zShoulder],
  ];
}

export function resolveInsertHoleXs(d: TTrackInsertDims): number[] {
  if (d.insertType === 'end-cap') return [];
  if (
    d.insertType === 't-bolt-slider' ||
    d.insertType === 'stop-block' ||
    d.insertType === 'hold-down'
  ) {
    return [r3(d.length / 2)];
  }
  const xs = computeTTrackHolePositions(d.length, d.holeSpacing, d.endHoleOffset);
  if (d.insertType === 'connector' && xs.length < 2 && d.length >= 24) {
    return [r3(d.length * 0.25), r3(d.length * 0.75)];
  }
  return xs;
}

function cutBores(
  b: RuggedPlanBuilder,
  xs: readonly number[],
  boreDia: number,
  zTop: number,
): void {
  if (xs.length === 0) return;
  b.step({
    body: 't-track-insert',
    name: 'Fastener Bores',
    op: 'cut',
    base: 'XY',
    planeId: b.plane('XY', -0.5, 'Bore Bottom'),
    circles: xs.map((x) => ({ x, y: 0, d: boreDia })),
    distance: r3(zTop + 1.0),
    direction: 'positive',
  });
}

function emitBottomOrBossNutPockets(
  b: RuggedPlanBuilder,
  d: TTrackInsertDims,
  xs: readonly number[],
  zTop: number,
  allowProudBoss: boolean,
): void {
  if (!d.nutPocket || xs.length === 0) {
    cutBores(b, xs, d.fastener.boreDia, zTop);
    return;
  }
  const pocketAF = r3(d.fastener.nutAFMm + 0.3);
  if (pocketAF <= d.headWidth - 1.4 && d.effHeadHeight >= 2.6) {
    cutBores(b, xs, d.fastener.boreDia, zTop);
    const pocketD = r3(Math.min(d.fastener.nutHMm * 0.72, d.effHeadHeight - 1.2));
    b.step({
      body: 't-track-insert',
      name: 'Bottom Hex Nut Pockets',
      op: 'cut',
      base: 'XY',
      planeId: b.plane('XY', -0.5, 'Pocket Entry'),
      contours: xs.map((x) => polyContour(hexPocketContour(x, 0, pocketAF))),
      distance: r3(pocketD + 0.5),
      direction: 'positive',
    });
    return;
  }
  if (!allowProudBoss) {
    cutBores(b, xs, d.fastener.boreDia, zTop);
    return;
  }
  const bossH = r3(d.fastener.nutHMm + 1.8);
  const bossW = r3(Math.max(d.trackWidth, pocketAF + 3.0));
  const minX = Math.max(0, r3((xs[0] ?? 0) - pocketAF * 0.65 - 2));
  const maxX = Math.min(d.length, r3((xs[xs.length - 1] ?? d.length) + pocketAF * 0.65 + 2));
  b.step({
    body: 't-track-insert',
    name: 'Top Nut Pocket Boss',
    op: 'add',
    base: 'XY',
    planeId: b.plane('XY', r3(zTop - 0.3), 'Nut Boss Base'),
    chamferedRects: [{ x: minX, y: -bossW / 2, w: r3(maxX - minX), h: bossW, c: 1.5 }],
    distance: r3(bossH + 0.3),
    direction: 'positive',
  });
  const totalTop = r3(zTop + bossH);
  cutBores(b, xs, d.fastener.boreDia, totalTop);
  b.step({
    body: 't-track-insert',
    name: 'Top Hex Nut Pockets',
    op: 'cut',
    base: 'XY',
    planeId: b.plane('XY', r3(totalTop - d.fastener.nutHMm), 'Top Pocket Floor'),
    contours: xs.map((x) => polyContour(hexPocketContour(x, 0, pocketAF))),
    distance: r3(d.fastener.nutHMm + 0.5),
    direction: 'positive',
  });
}

function emitHoldDownClamp(b: RuggedPlanBuilder, d: TTrackInsertDims): void {
  const clampW = r3(Math.max(d.trackWidth + 5, 24));
  const beamH = r3(Math.max(8, Math.min(d.stopHeight, 24)));
  const padLen = r3(Math.max(12, Math.min(d.length * 0.24, 24)));
  const beamBaseZ = 5.5;
  const topZ = r3(beamBaseZ + beamH);

  b.step({
    body: 't-track-insert',
    name: 'Hold-Down Beam',
    op: 'new',
    base: 'XY',
    planeId: b.plane('XY', beamBaseZ, 'Clamp Beam Base'),
    roundedRects: [{ x: 0, y: -clampW / 2, w: d.length, h: clampW, r: 3 }],
    distance: beamH,
    direction: 'positive',
  });
  b.step({
    body: 't-track-insert',
    name: 'Clamp Heel & Nose Pads',
    op: 'add',
    base: 'XY',
    rects: [
      { x: 0, y: -clampW / 2, w: padLen, h: clampW },
      { x: r3(d.length - padLen), y: -clampW / 2, w: padLen, h: clampW },
    ],
    distance: 6.2,
    direction: 'positive',
  });
  const slotW = r3(
    Math.max(d.fastener.boreDia + 4, Math.min(d.length - 2 * padLen, d.length * 0.44)),
  );
  const slotX = r3((d.length - slotW) / 2);
  b.step({
    body: 't-track-insert',
    name: 'Hold-Down Adjustment Slot',
    op: 'cut',
    base: 'XY',
    planeId: b.plane('XY', -0.5, 'Slot Entry'),
    roundedRects: [
      {
        x: slotX,
        y: -d.fastener.boreDia / 2,
        w: slotW,
        h: d.fastener.boreDia,
        r: r3(d.fastener.boreDia / 2 - 0.1),
      },
    ],
    distance: r3(topZ + 1.0),
    direction: 'positive',
  });
  if (d.nutPocket) {
    const pocketW = r3(d.fastener.nutAFMm + 1.6);
    const pocketD = r3(Math.min(beamH * 0.35, d.fastener.nutHMm * 0.7));
    b.step({
      body: 't-track-insert',
      name: 'Washer / Nut Channel',
      op: 'cut',
      base: 'XY',
      planeId: b.plane('XY', r3(topZ - pocketD), 'Washer Floor'),
      roundedRects: [{ x: r3(slotX - 2), y: -pocketW / 2, w: r3(slotW + 4), h: pocketW, r: 2 }],
      distance: r3(pocketD + 0.5),
      direction: 'positive',
    });
  }
}

function emitStopBlock(b: RuggedPlanBuilder, d: TTrackInsertDims, totalSlotH: number): void {
  const blockW = r3(Math.max(d.trackWidth + 6, d.headWidth + 10));
  b.step({
    body: 't-track-insert',
    name: 'Stop Block Head',
    op: 'add',
    base: 'XY',
    planeId: b.plane('XY', r3(totalSlotH - 0.3), 'Stop Block Base'),
    chamferedRects: [{ x: 0, y: -blockW / 2, w: d.length, h: blockW, c: 2 }],
    distance: r3(d.stopHeight + 0.3),
    direction: 'positive',
  });
  const topZ = r3(totalSlotH + d.stopHeight);
  const cx = r3(d.length / 2);
  cutBores(b, [cx], d.fastener.boreDia, topZ);
  if (d.nutPocket) {
    const pocketAF = r3(d.fastener.nutAFMm + 0.3);
    b.step({
      body: 't-track-insert',
      name: 'Stop Hex Pocket',
      op: 'cut',
      base: 'XY',
      planeId: b.plane('XY', r3(topZ - d.fastener.nutHMm), 'Stop Hex Floor'),
      contours: [polyContour(hexPocketContour(cx, 0, pocketAF))],
      distance: r3(d.fastener.nutHMm + 0.5),
      direction: 'positive',
    });
  }
}

function emitEndCap(b: RuggedPlanBuilder, d: TTrackInsertDims): void {
  const capThick = r3(Math.min(4.0, Math.max(2.5, d.length * 0.2)));
  b.step({
    body: 't-track-insert',
    name: 'End Cap Plate',
    op: 'new',
    base: 'YZ',
    rects: [{ x: -d.trackWidth / 2, y: 0, w: d.trackWidth, h: d.depth }],
    distance: capThick,
    direction: 'positive',
  });
  const plugTotalH = r3(
    Math.max(d.effHeadHeight + 1.0, d.depth - d.wallUnderLip - d.clearance * 0.5),
  );
  b.step({
    body: 't-track-insert',
    name: 'End Cap T-Plug',
    op: 'add',
    base: 'YZ',
    planeId: b.plane('YZ', r3(capThick - 0.3), 'Plug Start'),
    contours: [
      polyContour(
        buildTInsertCrossSection(
          d.headWidth,
          d.effHeadHeight,
          d.effNeckWidth,
          plugTotalH,
          d.wallUnderLip,
        ),
      ),
    ],
    distance: r3(d.length - capThick + 0.3),
    direction: 'positive',
  });
}

/** Emits single-body watertight parametric steps for the selected T-Track insert type. */
export function emitTTrackInsertSteps(b: RuggedPlanBuilder, d: TTrackInsertDims): number[] {
  if (d.insertType === 'hold-down') {
    emitHoldDownClamp(b, d);
    return resolveInsertHoleXs(d);
  }
  if (d.insertType === 'end-cap') {
    emitEndCap(b, d);
    return [];
  }
  const baseTotalH = r3(Math.max(d.effHeadHeight + 1.4, d.depth - d.wallUnderLip));
  const totalH =
    d.insertType === 'miter-bar' ? r3(Math.max(baseTotalH, d.depth - d.wallUnderLip)) : baseTotalH;
  if (d.insertType === 'stop-block') {
    b.step({
      body: 't-track-insert',
      name: 'Inverted-T Slider Bar',
      op: 'new',
      base: 'YZ',
      contours: [
        polyContour(
          buildTInsertCrossSection(d.headWidth, d.effHeadHeight, d.effNeckWidth, totalH, 0),
        ),
      ],
      distance: d.length,
      direction: 'positive',
    });
    emitStopBlock(b, d, totalH);
    return resolveInsertHoleXs(d);
  }
  const holeXs = resolveInsertHoleXs(d);
  const flatTNut = holeXs.length > 0 && d.effNeckWidth < d.fastener.boreDia + 0.6;
  const barH = flatTNut ? d.effHeadHeight : totalH;
  b.step({
    body: 't-track-insert',
    name: flatTNut ? 'Flat T-Nut Slider Bar' : 'Inverted-T Slider Bar',
    op: 'new',
    base: 'YZ',
    contours: [
      flatTNut
        ? polyContour([
            [-r3(d.headWidth / 2), 0],
            [r3(d.headWidth / 2), 0],
            [r3(d.headWidth / 2), barH],
            [-r3(d.headWidth / 2), barH],
          ])
        : polyContour(
            buildTInsertCrossSection(d.headWidth, d.effHeadHeight, d.effNeckWidth, barH, 0),
          ),
    ],
    distance: d.length,
    direction: 'positive',
  });
  emitBottomOrBossNutPockets(b, d, holeXs, barH, !flatTNut);
  return holeXs;
}
