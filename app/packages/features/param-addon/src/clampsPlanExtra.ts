import { emitBoltSolid, emitNutSolid } from './boltEmitter';
import type { ClampDims } from './clampsPlan';
import type { RuggedPlanBuilder } from './ruggedBoxBuilder';
import { r3 } from './ruggedBoxDims';
import { polyContour } from './ruggedBoxGussets';

const POS = 'positive' as const;
const NEG = 'negative' as const;

function emitCornerLegBolts(b: RuggedPlanBuilder, d: ClampDims, boltPos: number): void {
  const boreD = r3(d.spec.dMm + d.clearance);
  const screwLen = r3(Math.max(18, d.jawOpening * 0.6 + d.wall));
  const legs = [
    { base: 'XZ' as const, tag: 'A', key: 'corner-bolt-a', v: r3(-d.jawWidth / 2) },
    { base: 'YZ' as const, tag: 'B', key: 'corner-bolt-b', v: r3(d.jawWidth / 2) },
  ];
  for (const leg of legs) {
    b.step({
      body: 'corner-clamp',
      name: `Corner Leg ${leg.tag} Bore`,
      op: 'cut',
      base: leg.base,
      planeId: b.plane(leg.base, -1, `Corner ${leg.tag} bore`),
      circles: [{ x: boltPos, y: leg.v, d: boreD }],
      distance: r3(d.wall + 2),
      direction: POS,
    });
    emitBoltSolid(b, d.spec, {
      base: leg.base,
      originOffsetMm: r3(-d.spec.head.headH - 4),
      u: boltPos,
      v: leg.v,
      direction: POS,
      bodyKey: leg.key,
      namePrefix: `Clamp Bolt ${leg.tag}`,
      lengthMm: screwLen,
      skipPartialThread: true,
    });
  }
}

export function buildCornerClamp(b: RuggedPlanBuilder, d: ClampDims): string {
  const w = d.wall;
  const leg = r3(Math.max(d.throatDepth, d.jawOpening + w + 16));
  const boltPos = r3(leg - Math.max(12, d.spec.head.headD));

  b.step({
    body: 'corner-clamp',
    name: '90° Corner Frame',
    op: 'new',
    base: 'XY',
    contours: [
      polyContour([
        [0, 0],
        [leg, 0],
        [leg, w],
        [w, w],
        [w, leg],
        [0, leg],
      ]),
    ],
    distance: d.jawWidth,
    direction: POS,
  });
  b.step({
    body: 'corner-clamp',
    name: 'Corner Relief Gusset',
    op: 'add',
    base: 'XY',
    contours: [
      polyContour([
        [w - 0.5, w - 0.5],
        [w + 10, w - 0.5],
        [w - 0.5, w + 10],
      ]),
    ],
    distance: d.jawWidth,
    direction: POS,
  });
  emitCornerLegBolts(b, d, boltPos);
  return `3 bodies (90° Frame + 2× ${d.spec.sizeLabel} Clamping Bolts)`;
}

export function buildBarJaw(b: RuggedPlanBuilder, d: ClampDims): string {
  const barH = r3(Math.max(10, Math.min(35, d.jawOpening * 0.45)));
  const bodyLen = r3(Math.max(24, barH + 2 * d.wall));
  const jawLen = r3(d.wall + d.throatDepth);
  const slotW = r3(Math.max(4.5, d.wall * 0.72) + d.clearance);

  b.step({
    body: 'bar-jaw',
    name: 'Bar Clamp Jaw',
    op: 'new',
    base: 'XY',
    contours: [
      polyContour([
        [0, 0],
        [jawLen, 0],
        [jawLen, d.wall],
        [bodyLen, d.wall],
        [bodyLen, r3(barH + 2 * d.wall)],
        [0, r3(barH + 2 * d.wall)],
      ]),
    ],
    distance: d.jawWidth,
    direction: POS,
  });
  b.step({
    body: 'bar-jaw',
    name: 'Bar Rail Slot',
    op: 'cut',
    base: 'XY',
    rects: [{ x: r3((bodyLen - slotW) / 2), y: d.wall, w: slotW, h: barH }],
    distance: d.jawWidth,
    direction: POS,
  });
  const screwX = r3(jawLen - Math.max(10, d.spec.head.headD));
  b.step({
    body: 'bar-jaw',
    name: 'Jaw Screw Bore',
    op: 'cut',
    base: 'XZ',
    planeId: b.plane('XZ', -1, 'Bar jaw screw bore'),
    circles: [{ x: screwX, y: r3(-d.jawWidth / 2), d: r3(d.spec.dMm + d.clearance) }],
    distance: r3(d.wall + 2),
    direction: POS,
  });
  emitBoltSolid(b, d.spec, {
    base: 'XZ',
    originOffsetMm: r3(-d.spec.head.headH - 4),
    u: screwX,
    v: r3(-d.jawWidth / 2),
    direction: POS,
    bodyKey: 'bar-jaw-bolt',
    namePrefix: 'Jaw Screw',
    skipPartialThread: true,
  });
  emitNutSolid(b, d.spec, {
    base: 'XZ',
    originOffsetMm: r3(d.wall + 0.5),
    u: screwX,
    v: r3(-d.jawWidth / 2),
    direction: POS,
    bodyKey: 'bar-jaw-nut',
    namePrefix: 'Jaw',
  });
  return `3 bodies (Sliding Jaw + ${d.spec.sizeLabel} Screw & Hex Nut)`;
}

function emitToggleArmAndSpindle(
  b: RuggedPlanBuilder,
  d: ClampDims,
  baseW: number,
  earT: number,
  armZ: number,
): void {
  const armLen = r3(d.throatDepth);
  const armW = r3(Math.max(8, baseW - 2 * earT - 2 * d.clearance));
  const armY = r3((baseW - armW) / 2);
  b.step({
    body: 'toggle-arm',
    name: 'Toggle Hold-Down Arm',
    op: 'new',
    base: 'XY',
    planeId: b.plane('XY', armZ, 'Toggle arm plane'),
    rects: [{ x: 6, y: armY, w: armLen, h: armW }],
    distance: d.wall,
    direction: POS,
  });
  const tipX = r3(6 + armLen - Math.max(10, d.spec.head.headD));
  b.step({
    body: 'toggle-arm',
    name: 'Spindle Hole',
    op: 'cut',
    base: 'XY',
    planeId: b.plane('XY', armZ, 'Spindle hole plane'),
    circles: [{ x: tipX, y: r3(baseW / 2), d: r3(d.spec.dMm + d.clearance) }],
    distance: d.wall,
    direction: POS,
  });
  emitBoltSolid(b, d.spec, {
    base: 'XY',
    originOffsetMm: r3(armZ + d.wall + d.spec.head.headH + 2),
    u: tipX,
    v: r3(baseW / 2),
    direction: NEG,
    bodyKey: 'toggle-spindle',
    namePrefix: 'Hold-Down Spindle',
    lengthMm: r3(Math.max(18, d.jawOpening)),
    skipPartialThread: true,
  });
  emitNutSolid(b, d.spec, {
    base: 'XY',
    originOffsetMm: r3(armZ - d.spec.nutHMm - 0.5),
    u: tipX,
    v: r3(baseW / 2),
    direction: POS,
    bodyKey: 'toggle-nut',
    namePrefix: 'Hold-Down',
  });
}

export function buildToggleClamp(b: RuggedPlanBuilder, d: ClampDims): string {
  const baseL = r3(Math.max(40, d.throatDepth * 0.72));
  const baseW = d.jawWidth;
  const baseT = r3(Math.max(4, d.wall * 0.75));
  const clevisH = r3(Math.max(16, d.jawOpening * 0.75));
  const earT = r3(Math.max(4, (baseW - Math.max(8, d.wall)) / 2));
  const armZ = r3(baseT + clevisH * 0.58);

  b.step({
    body: 'toggle-base',
    name: 'Toggle Baseplate',
    op: 'new',
    base: 'XY',
    rects: [{ x: 0, y: 0, w: baseL, h: baseW }],
    distance: baseT,
    direction: POS,
  });
  b.step({
    body: 'toggle-base',
    name: 'Toggle Clevis Ears',
    op: 'add',
    base: 'XY',
    planeId: b.plane('XY', r3(baseT - 0.3), 'Clevis ear base'),
    rects: [
      { x: 4, y: 0, w: r3(baseL * 0.55), h: earT },
      { x: 4, y: r3(baseW - earT), w: r3(baseL * 0.55), h: earT },
    ],
    distance: clevisH,
    direction: POS,
  });
  b.step({
    body: 'toggle-base',
    name: 'Base Mount Holes',
    op: 'cut',
    base: 'XY',
    circles: [
      { x: r3(baseL - 8), y: r3(baseW * 0.25), d: 5.2 },
      { x: r3(baseL - 8), y: r3(baseW * 0.75), d: 5.2 },
    ],
    distance: baseT,
    direction: POS,
  });
  emitToggleArmAndSpindle(b, d, baseW, earT, armZ);
  return `4 bodies (Base + Arm + ${d.spec.sizeLabel} Spindle & Hex Nut)`;
}
