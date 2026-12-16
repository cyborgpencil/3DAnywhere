import type { RuggedPlanBuilder } from './ruggedBoxBuilder';
import { r3 } from './ruggedBoxDims';
import { resolveBoreInscribedDia, type WormGearGeometry } from './wormGearMath';

interface FrameGeometryBounds {
  readonly zMid: number;
  readonly cy: number;
  readonly wheelPinDia: number;
  readonly wormPinDia: number;
  readonly zPlateTop: number;
  readonly stanchionT: number;
  readonly frameXMin: number;
  readonly frameXMax: number;
  readonly wormXMax: number;
  readonly yStanchionStart: number;
  readonly yStanchionEnd: number;
}

function emitFrameStanchionsAndJournals(
  b: RuggedPlanBuilder,
  geo: WormGearGeometry,
  bounds: FrameGeometryBounds,
): void {
  const { dims } = geo;
  const stanchionTop = r3(bounds.zMid + bounds.wormPinDia * 0.5 + 3.0);
  b.step({
    body: 'frame',
    name: 'Worm Stanchions',
    op: 'add',
    base: 'XY',
    planeId: b.plane('XY', r3(bounds.zPlateTop - 0.5), 'Stanchions Base'),
    distance: r3(stanchionTop - bounds.zPlateTop + 0.5),
    direction: 'positive',
    rects: [
      {
        x: r3(bounds.frameXMin),
        y: bounds.yStanchionStart,
        w: bounds.stanchionT,
        h: r3(bounds.yStanchionEnd - bounds.yStanchionStart),
      },
      {
        x: r3(bounds.wormXMax + dims.wormEase),
        y: bounds.yStanchionStart,
        w: bounds.stanchionT,
        h: r3(bounds.yStanchionEnd - bounds.yStanchionStart),
      },
    ],
  });

  b.step({
    body: 'frame',
    name: 'Worm Shaft Journal',
    op: 'add',
    base: 'YZ',
    planeId: b.plane('YZ', r3(bounds.frameXMin + 0.5), 'Worm Pin Start'),
    distance: r3(bounds.frameXMax - bounds.frameXMin - 1.0),
    direction: 'positive',
    circles: [{ x: r3(bounds.cy), y: r3(bounds.zMid), d: bounds.wormPinDia }],
  });
}

export function emitPrintInPlaceFrame(b: RuggedPlanBuilder, geo: WormGearGeometry): void {
  const { dims } = geo;
  if (dims.wormBuildLayout !== 'print-in-place') return;

  const zMid = geo.effectiveWheelFaceWidthMm / 2;
  const cy = geo.centerDistEffMm;
  const wheelTotalZ =
    geo.effectiveWheelFaceWidthMm + (dims.wheelHubEnabled ? dims.wheelHubLength : 0);
  const wheelPinDia = r3(
    Math.max(
      2.0,
      resolveBoreInscribedDia(dims.wheelBoreType, dims.wheelBoreDia) - 2 * dims.wormEase,
    ),
  );
  const wormPinDia = r3(
    Math.max(2.0, resolveBoreInscribedDia(dims.wormBoreType, dims.wormBoreDia) - 2 * dims.wormEase),
  );

  const stanchionT = 5.0;
  const wormLen = geo.effectiveWormLengthMm;
  const wormXMin = -wormLen / 2;
  const wormXMax = wormLen / 2 + (dims.wormHubEnabled ? dims.wormHubLength : 0);
  const frameXMin = wormXMin - dims.wormEase - stanchionT;
  const frameXMax = wormXMax + dims.wormEase + stanchionT;

  const zPlateTop = r3(
    Math.min(-dims.wormEase - 0.5, zMid - geo.wormMaxTipRadiusMm - dims.wormEase - 1.2),
  );
  const plateT = 4.0;
  const plateXMin = r3(Math.min(-wheelPinDia - 4, frameXMin));
  const plateXMax = r3(Math.max(wheelPinDia + 4, frameXMax));
  const yStanchionStart = r3(
    Math.max(geo.wheelOuterRadiusMm + 1.2, cy - Math.max(5.5, wormPinDia * 0.5 + 3)),
  );
  const yStanchionEnd = r3(cy + Math.max(6.0, wormPinDia * 0.5 + 3.5));
  const plateYMin = r3(-(wheelPinDia * 0.5 + 4));

  b.step({
    body: 'frame',
    name: 'Worm Pair Base Plate',
    op: 'new',
    base: 'XY',
    planeId: b.plane('XY', r3(zPlateTop - plateT), 'Frame Base Bottom'),
    distance: plateT,
    direction: 'positive',
    rects: [
      {
        x: plateXMin,
        y: plateYMin,
        w: r3(plateXMax - plateXMin),
        h: r3(yStanchionEnd - plateYMin),
      },
    ],
  });

  b.step({
    body: 'frame',
    name: 'Wheel Shaft Journal',
    op: 'add',
    base: 'XY',
    planeId: b.plane('XY', r3(zPlateTop - 0.5), 'Wheel Pin Base'),
    distance: r3(wheelTotalZ - zPlateTop + 2.5),
    direction: 'positive',
    circles: [{ x: 0, y: 0, d: wheelPinDia }],
  });

  emitFrameStanchionsAndJournals(b, geo, {
    zMid,
    cy,
    wheelPinDia,
    wormPinDia,
    zPlateTop,
    stanchionT,
    frameXMin,
    frameXMax,
    wormXMax,
    yStanchionStart,
    yStanchionEnd,
  });
}
