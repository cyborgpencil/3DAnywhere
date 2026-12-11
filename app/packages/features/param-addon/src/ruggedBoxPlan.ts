import type { NodeId } from '@3da/core';
import type { ParametricPlanResult } from './buildParametricPlan';
import { RuggedPlanBuilder, type PlanMeta, type Rect } from './ruggedBoxBuilder';
import {
  addBottomReinforcedCorners,
  addBottomSeamLip,
  addLidReinforcedCorners,
  addLidSeamLip,
  innerCavityProfile,
  innerCavityProfileAt,
  outerShellProfile,
} from './ruggedBoxCorners';
import { addHingeGussets, addLatchGussets } from './ruggedBoxGussets';
import { buildHardwareBodies, type HardwareLine } from './ruggedBoxHardware';
import { buildLatchArms } from './ruggedBoxLatches';
import {
  handleMountLayout,
  readRuggedDims,
  r3,
  screwDims,
  type RuggedBoxDims,
  type ScrewDims,
} from './ruggedBoxDims';
import { validateRugged } from './ruggedBoxValidate';

export { readRuggedDims, screwDims } from './ruggedBoxDims';

type Values = Readonly<Record<string, number | string | boolean>>;

/** Everything the step functions share: dimensions, hardware sizes and derived positions. */
type Ctx = {
  readonly b: RuggedPlanBuilder;
  readonly c: RuggedBoxDims;
  readonly sd: ScrewDims;
  /** Hinge axis (y) behind the box, latch pivots (z) and handle pivot. */
  readonly axY: number;
  readonly pT: number;
  readonly pB: number;
  readonly zHb: () => NodeId;
};

function makeCtx(b: RuggedPlanBuilder, c: RuggedBoxDims): Ctx {
  const k = c.k;
  const pT = r3(c.hb + 7 * k);
  const span = c.latchStyle === 'clip' ? 16 * k : 22 * k;
  return {
    b,
    c,
    sd: screwDims(c.d),
    axY: r3(c.Ol + c.lipOff + 4.5 * k),
    pT,
    pB: r3(pT - span),
    zHb: () => b.plane('XY', c.hb, 'Rugged parting plane'),
  };
}

const POS = 'positive' as const;
const NEG = 'negative' as const;

/** A rectangle on the XZ base plane: the sketch v axis points to -z there. */
const xzRect = (x: number, zLow: number, w: number, h: number): Rect => ({
  x,
  y: -(zLow + h),
  w,
  h,
});

/** One-axis hole cut through the whole box width (x), sketched on the YZ base plane. */
function holeCut(x: Ctx, body: string, name: string, circles: { x: number; y: number }[]): void {
  x.b.step({
    body,
    name,
    op: 'cut',
    base: 'YZ',
    circles: circles.map((p) => ({ ...p, d: x.sd.holeD })),
    distance: x.c.Ow,
    direction: POS,
  });
}

function bottomCavity(x: Ctx): void {
  const { b, c } = x;
  const slopeH = c.bottomSlopeH;
  const upperCavH = c.bottomAngleBreak && slopeH > c.t ? c.hb - slopeH : c.hb - c.t;
  b.step({
    body: 'bottom',
    name: 'Bottom Cavity',
    op: 'cut',
    base: 'XY',
    planeId: x.zHb(),
    ...innerCavityProfile(c),
    distance: upperCavH,
    direction: NEG,
  });
  if (c.bottomAngleBreak && slopeH > c.t) {
    const zCavBot = r3(c.t);
    const zCavTop = r3(Math.min(c.hb - 0.5, slopeH + 0.5));
    b.loftStep({
      body: 'bottom',
      name: 'Bottom Cavity Angle Break',
      op: 'cut',
      ruled: true,
      profileA: {
        name: 'Bottom Cavity Break Base',
        base: 'XY',
        planeId: b.plane('XY', zCavBot, 'Rugged bottom cavity floor'),
        ...innerCavityProfileAt(c, c.bottomInnerInset),
      },
      profileB: {
        name: 'Bottom Cavity Break Top',
        base: 'XY',
        planeId: b.plane('XY', zCavTop, 'Rugged bottom cavity break top'),
        ...innerCavityProfile(c),
      },
    });
  }
}

function bottomShell(x: Ctx): void {
  const { b, c } = x;
  const slopeH = c.bottomSlopeH;
  const slopeD = c.bottomSlopeD;
  if (slopeH >= 0.25) {
    const zSlopeTop = b.plane('XY', slopeH, 'Rugged bottom break top');
    b.loftStep({
      body: 'bottom',
      name: c.bottomAngleBreak ? 'Bottom Angle Break' : 'Bottom Edge Chamfer',
      op: 'new',
      ruled: true,
      profileA: {
        name: 'Bottom Slope Outer',
        base: 'XY',
        ...outerShellProfile(c, slopeD),
      },
      profileB: {
        name: 'Bottom Slope Top',
        base: 'XY',
        planeId: zSlopeTop,
        ...outerShellProfile(c, 0),
      },
    });
    b.step({
      body: 'bottom',
      name: 'Bottom Shell',
      op: 'add',
      base: 'XY',
      planeId: zSlopeTop,
      ...outerShellProfile(c, 0),
      distance: c.hb - slopeH,
      direction: POS,
    });
  } else {
    b.step({
      body: 'bottom',
      name: 'Bottom Shell',
      op: 'new',
      base: 'XY',
      ...outerShellProfile(c, 0),
      distance: c.hb,
      direction: POS,
    });
  }
  addBottomSeamLip(x);
  bottomCavity(x);
  addBottomReinforcedCorners(x);
}

function bottomHinge(x: Ctx): void {
  const { b, c } = x;
  const k = c.k;
  const hingeReach = c.lipOff + 9 * k;
  c.hingeCenters.forEach((xc, i) => {
    const start = r3(xc - c.hingeLen / 2);
    const n = String(i + 1);
    const lug = b.plane('YZ', start, `Rugged hinge ${n} start`);
    const gap = b.plane('YZ', r3(start + c.sw - 0.3), `Rugged hinge ${n} gap`);
    b.step({
      body: 'bottom',
      name: `Hinge ${n} Lug Bottom`,
      op: 'add',
      base: 'YZ',
      planeId: lug,
      rects: [{ x: c.Ol, y: c.hb - 9 * k, w: hingeReach, h: 13.5 * k }],
      distance: c.hingeLen,
      direction: POS,
    });
    b.step({
      body: 'bottom',
      name: `Hinge ${n} Knuckle Gap`,
      op: 'cut',
      base: 'YZ',
      planeId: gap,
      rects: [{ x: c.Ol, y: c.hb - 10 * k, w: hingeReach + k, h: 15.5 * k }],
      distance: r3(c.sw + 0.6),
      direction: POS,
    });
  });
  if (c.gussets) addHingeGussets(x, 'bottom');
  holeCut(x, 'bottom', 'Hinge Hole Bottom', [{ x: x.axY, y: c.hb }]);
}

function latchEars(c: RuggedBoxDims, zLow: number): Rect[] {
  const ear = c.earW;
  return c.latchCenters.flatMap((xc) => {
    const xa = xc - c.latchLen / 2;
    return [xzRect(xa, zLow, ear, 14 * c.k), xzRect(xa + c.latchLen - ear, zLow, ear, 14 * c.k)];
  });
}

function bottomLatch(x: Ctx): void {
  const { b, c } = x;
  if (c.latches === 0) return;
  if (c.gussets) {
    addLatchGussets(x, 'bottom');
  } else {
    b.step({
      body: 'bottom',
      name: 'Catch Ears',
      op: 'add',
      base: 'XZ',
      rects: latchEars(c, x.pB - 7 * c.k),
      distance: c.lipOff + 8 * c.k,
      direction: NEG,
    });
  }
  holeCut(x, 'bottom', 'Catch Ear Hole', [{ x: -(c.lipOff + 4 * c.k), y: x.pB }]);
}

function lidCavity(x: Ctx): void {
  const { b, c } = x;
  const slopeH = c.topSlopeH;
  const lowerCavH = c.lidAngleBreak && slopeH > c.t ? c.ht - slopeH : c.ht - c.t;
  b.step({
    body: 'lid',
    name: 'Top Cavity',
    op: 'cut',
    base: 'XY',
    planeId: x.zHb(),
    ...innerCavityProfile(c),
    distance: lowerCavH,
    direction: POS,
  });
  if (c.lidAngleBreak && slopeH > c.t) {
    const zCavStart = r3(Math.max(c.hb + 0.5, c.hb + c.ht - slopeH - 0.5));
    const zCavTop = r3(c.hb + c.ht - c.t);
    b.loftStep({
      body: 'lid',
      name: 'Top Cavity Angle Break',
      op: 'cut',
      ruled: true,
      profileA: {
        name: 'Top Cavity Break Base',
        base: 'XY',
        planeId: b.plane('XY', zCavStart, 'Rugged lid cavity break base'),
        ...innerCavityProfile(c),
      },
      profileB: {
        name: 'Top Cavity Break Top',
        base: 'XY',
        planeId: b.plane('XY', zCavTop, 'Rugged lid cavity top'),
        ...innerCavityProfileAt(c, c.topInnerInset),
      },
    });
  }
}

function lidShell(x: Ctx): void {
  const { b, c } = x;
  const slopeH = c.topSlopeH;
  const slopeD = c.topSlopeD;
  if (slopeH >= 0.25) {
    const zSlopeBase = b.plane('XY', c.hb + c.ht - slopeH, 'Rugged top break base');
    const zTop = b.plane('XY', c.hb + c.ht, 'Rugged lid top');
    b.step({
      body: 'lid',
      name: 'Top Shell',
      op: 'new',
      base: 'XY',
      planeId: x.zHb(),
      ...outerShellProfile(c, 0),
      distance: c.ht - slopeH,
      direction: POS,
    });
    b.loftStep({
      body: 'lid',
      name: c.lidAngleBreak ? 'Lid Angle Break' : 'Top Edge Chamfer',
      op: 'add',
      ruled: true,
      profileA: {
        name: 'Top Slope Base',
        base: 'XY',
        planeId: zSlopeBase,
        ...outerShellProfile(c, 0),
      },
      profileB: {
        name: 'Top Slope Outer',
        base: 'XY',
        planeId: zTop,
        ...outerShellProfile(c, slopeD),
      },
    });
  } else {
    b.step({
      body: 'lid',
      name: 'Top Shell',
      op: 'new',
      base: 'XY',
      planeId: x.zHb(),
      ...outerShellProfile(c, 0),
      distance: c.ht,
      direction: POS,
    });
  }
  addLidSeamLip(x);
  lidCavity(x);
  addLidReinforcedCorners(x);
}

function lidHingeAndLatch(x: Ctx): void {
  const { b, c } = x;
  const k = c.k;
  c.hingeCenters.forEach((xc, i) => {
    const start = r3(xc - c.hingeLen / 2);
    const n = String(i + 1);
    const knuckle = b.plane('YZ', r3(start + c.sw), `Rugged hinge ${n} top knuckle`);
    b.step({
      body: 'lid',
      name: `Hinge ${n} Lug Top`,
      op: 'add',
      base: 'YZ',
      planeId: knuckle,
      rects: [{ x: c.Ol, y: c.hb - 4.5 * k, w: c.lipOff + 9 * k, h: 13.5 * k }],
      distance: c.sw,
      direction: POS,
    });
  });
  if (c.gussets) addHingeGussets(x, 'lid');
  holeCut(x, 'lid', 'Hinge Hole Top', [{ x: x.axY, y: c.hb }]);
  if (c.latches === 0) return;
  if (c.gussets) {
    addLatchGussets(x, 'lid');
  } else {
    b.step({
      body: 'lid',
      name: 'Latch Ears',
      op: 'add',
      base: 'XZ',
      rects: latchEars(c, c.hb),
      distance: c.lipOff + 8 * k,
      direction: NEG,
    });
  }
  holeCut(x, 'lid', 'Latch Ear Hole', [{ x: -(c.lipOff + 4 * k), y: x.pT }]);
}

function bottomHandleMounts(x: Ctx): void {
  const { b, c, sd } = x;
  if (!c.handle) return;
  const layout = handleMountLayout(c, sd.headH);
  if (!layout.separateMounts) return;
  const k = c.k;
  const latchY = -(c.lipOff + 4 * k);
  const ears: Rect[] = [
    xzRect(layout.leftStart, x.pB - 7 * k, layout.mountLen, 14 * k),
    xzRect(r3(layout.rightEnd - layout.mountLen), x.pB - 7 * k, layout.mountLen, 14 * k),
  ];
  b.step({
    body: 'bottom',
    name: 'Handle Mount Ears',
    op: 'add',
    base: 'XZ',
    rects: ears,
    distance: c.lipOff + 8 * k,
    direction: NEG,
  });
  holeCut(x, 'bottom', 'Handle Mount Holes', [{ x: latchY, y: x.pB }]);
}

function latchArms(x: Ctx): void {
  buildLatchArms(x);
}

function handleGrip(x: Ctx): void {
  const { b, c, sd } = x;
  if (!c.handle) return;
  const k = c.k;
  const layout = handleMountLayout(c, sd.headH);
  const latchY = -(c.lipOff + 4 * k);
  const yBack = r3(-(c.lipOff + 0.5 * k));
  const yGripBack = r3(-(c.lipOff + 20 * k));
  const yGripFront = r3(-(c.lipOff + 28 * k));
  const pts: [number, number][] = [
    [layout.xL0, yBack],
    [layout.xL0, yGripFront],
    [layout.xR1, yGripFront],
    [layout.xR1, yBack],
    [layout.xR0, yBack],
    [layout.xR0, yGripBack],
    [layout.xL1, yGripBack],
    [layout.xL1, yBack],
  ];
  const plane = b.plane('XY', r3(x.pB - 4.5 * k), 'Rugged front handle');
  const startPt = pts[0] ?? [0, 0];
  b.step({
    body: 'grip',
    name: 'Handle Grip',
    op: 'new',
    base: 'XY',
    planeId: plane,
    contours: [
      {
        start: { x: startPt[0], y: startPt[1] },
        segments: [...pts.slice(1), startPt].map(([px, py]) => ({
          kind: 'line' as const,
          to: { x: px, y: py },
        })),
      },
    ],
    distance: r3(9 * k),
    direction: POS,
  });
  holeCut(x, 'grip', 'Handle Grip Hole', [{ x: latchY, y: x.pB }]);
}

function summarizeCorners(c: RuggedBoxDims): string {
  const styleText =
    c.cornerStyle === 'chamfered'
      ? `chamfer ${String(c.cornerChamfer)} mm`
      : c.cornerStyle === 'square' || c.cornerSize < 0.25
        ? 'square corners'
        : `corner radius ${String(c.r)} mm (inner ${String(r3(Math.max(0, c.r - c.t)))} mm)`;
  const extras: string[] = [];
  if (c.edgeChamfer >= 0.25) extras.push(`edge chamfer ${String(c.edgeChamfer)} mm`);
  if (c.lip) extras.push(`seam lip ${String(c.lipHeight)}x${String(c.lipDepth)} mm`);
  if (c.lidAngleBreak) {
    extras.push(`lid break ${String(c.lidBreakHeight)}x${String(c.lidBreakInset)} mm`);
  }
  if (c.bottomAngleBreak) {
    extras.push(`bottom break ${String(c.bottomBreakHeight)}x${String(c.bottomBreakInset)} mm`);
  }
  if (c.reinforcedCorners) extras.push('reinforced corners');
  if (c.gussets) {
    extras.push(`latch & hinge gussets ${String(c.gussetThick)}x${String(c.gussetDepth)} mm`);
  }
  return [styleText, ...extras].join(', ');
}

function summarize(c: RuggedBoxDims, lines: readonly HardwareLine[]): string[] {
  const counts = new Map<string, number>();
  for (const h of lines) counts.set(h.spec, (counts.get(h.spec) ?? 0) + 1);
  const hw = [...counts.entries()].map(([spec, n]) => `${String(n)} x ${spec}`).join(', ');
  const nutCount = c.nuts ? lines.length : 0;
  const insertCount = c.threadedInserts ? lines.length : 0;
  const bodies = 2 + c.latches + (c.handle ? 1 : 0) + lines.length + nutCount + insertCount;
  const fasteners = [
    `${hw} = ${String(lines.length)} screws`,
    nutCount > 0 ? `${String(nutCount)} hex nuts` : '',
    insertCount > 0 ? `${String(insertCount)} threaded inserts` : '',
  ]
    .filter((s) => s.length > 0)
    .join(', ');
  const hingeLabel = `${String(c.hingeCenters.length)} hinge${c.hingeCenters.length === 1 ? '' : 's'}`;
  const latchBodyDesc =
    c.latches === 0
      ? '0 latch arms'
      : `${String(c.latches)} latch arm${c.latches === 1 ? '' : 's'} (${c.latchStyle})`;
  return [
    `Box: ${String(c.Ow)} x ${String(c.Ol)} x ${String(c.hb + c.ht)} mm outer, ${hingeLabel}, ${summarizeCorners(c)}`,
    `Hardware (each its own body): ${fasteners}`,
    `${String(bodies)} bodies: 2 shells, ${latchBodyDesc}${c.handle ? ', front handle' : ''}, ${String(lines.length)} screws${nutCount > 0 ? `, ${String(nutCount)} nuts` : ''}${insertCount > 0 ? `, ${String(insertCount)} inserts` : ''}`,
  ];
}

/** Builds the planes, sketches and features of a rugged storage box with real hardware. */
export function buildRuggedBox(resolved: Values, meta: PlanMeta): ParametricPlanResult {
  const c = readRuggedDims(resolved);
  const sd = screwDims(c.d);
  const errors = validateRugged(c, sd);
  if (errors.length > 0)
    return { valid: false, errors, warnings: [], summaryLines: [], input: null };
  const b = new RuggedPlanBuilder(meta.idGen);
  const x = makeCtx(b, c);
  for (const part of [
    bottomShell,
    bottomHinge,
    bottomLatch,
    bottomHandleMounts,
    lidShell,
    lidHingeAndLatch,
    latchArms,
    handleGrip,
  ]) {
    part(x);
  }
  const lines = buildHardwareBodies(b, c, sd, x.axY, x.pT, x.pB);
  return {
    valid: true,
    errors: [],
    warnings: [],
    summaryLines: summarize(c, lines),
    input: {
      instanceId: meta.instanceId,
      definitionId: meta.definitionId,
      name: meta.name,
      componentId: meta.componentId,
      values: meta.values,
      updatedAt: Date.now(),
      planes: b.planes,
      sketches: b.sketches,
      features: b.features,
    },
  };
}
