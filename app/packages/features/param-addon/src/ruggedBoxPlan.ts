import type { NodeId } from '@3da/core';
import type { ParametricPlanResult } from './buildParametricPlan';
import { RuggedPlanBuilder, type PlanMeta, type Rect } from './ruggedBoxBuilder';
import {
  addBottomReinforcedCorners,
  addLidReinforcedCorners,
  innerCavityProfile,
  outerShellProfile,
} from './ruggedBoxCorners';
import { addHandlePostGussets, addHingeGussets, addLatchGussets } from './ruggedBoxGussets';
import {
  readRuggedDims,
  validateRugged,
  r3,
  screwDims,
  type RuggedBoxDims,
  type ScrewDims,
} from './ruggedBoxDims';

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
  readonly hy: number;
  readonly hz: number;
  readonly zHb: () => NodeId;
};

type HardwareLine = { readonly label: string; readonly spec: string };

function makeCtx(b: RuggedPlanBuilder, c: RuggedBoxDims): Ctx {
  const k = c.k;
  const pT = r3(c.hb + 7 * k);
  const span = c.latchStyle === 'clip' ? 16 * k : 22 * k;
  return {
    b,
    c,
    sd: screwDims(c.d),
    axY: r3(c.Ol + 4.5 * k),
    pT,
    pB: r3(pT - span),
    hy: r3(c.Ol / 2),
    hz: r3(c.hb + c.ht + 8 * k),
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

function bottomShell(x: Ctx): void {
  const { b, c } = x;
  if (c.edgeChamfer >= 0.25) {
    const zCe = b.plane('XY', c.edgeChamfer, 'Rugged bottom chamfer top');
    b.loftStep({
      body: 'bottom',
      name: 'Bottom Edge Chamfer',
      op: 'new',
      ruled: true,
      profileA: {
        name: 'Bottom Chamfer Outer',
        base: 'XY',
        ...outerShellProfile(c, c.edgeChamfer),
      },
      profileB: {
        name: 'Bottom Chamfer Top',
        base: 'XY',
        planeId: zCe,
        ...outerShellProfile(c, 0),
      },
    });
    b.step({
      body: 'bottom',
      name: 'Bottom Shell',
      op: 'add',
      base: 'XY',
      planeId: zCe,
      ...outerShellProfile(c, 0),
      distance: c.hb - c.edgeChamfer,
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
  b.step({
    body: 'bottom',
    name: 'Bottom Cavity',
    op: 'cut',
    base: 'XY',
    planeId: x.zHb(),
    ...innerCavityProfile(c),
    distance: c.hb - c.t,
    direction: NEG,
  });
  addBottomReinforcedCorners(x);
}

function bottomHinge(x: Ctx): void {
  const { b, c } = x;
  const k = c.k;
  const lug = b.plane('YZ', c.x0, 'Rugged hinge start');
  const gap = b.plane('YZ', c.x0 + c.sw - 0.3, 'Rugged hinge gap');
  b.step({
    body: 'bottom',
    name: 'Hinge Lug Bottom',
    op: 'add',
    base: 'YZ',
    planeId: lug,
    rects: [{ x: c.Ol, y: c.hb - 9 * k, w: 9 * k, h: 13.5 * k }],
    distance: c.hingeLen,
    direction: POS,
  });
  b.step({
    body: 'bottom',
    name: 'Hinge Knuckle Gap',
    op: 'cut',
    base: 'YZ',
    planeId: gap,
    rects: [{ x: c.Ol, y: c.hb - 10 * k, w: 10 * k, h: 15.5 * k }],
    distance: c.sw + 0.6,
    direction: POS,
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
      distance: 8 * c.k,
      direction: NEG,
    });
  }
  holeCut(x, 'bottom', 'Catch Ear Hole', [{ x: -4 * c.k, y: x.pB }]);
}

function lidShell(x: Ctx): void {
  const { b, c } = x;
  if (c.edgeChamfer >= 0.25) {
    const zChamferBase = b.plane('XY', c.hb + c.ht - c.edgeChamfer, 'Rugged top chamfer base');
    const zChamferTop = b.plane('XY', c.hb + c.ht, 'Rugged lid top');
    b.step({
      body: 'lid',
      name: 'Top Shell',
      op: 'new',
      base: 'XY',
      planeId: x.zHb(),
      ...outerShellProfile(c, 0),
      distance: c.ht - c.edgeChamfer,
      direction: POS,
    });
    b.loftStep({
      body: 'lid',
      name: 'Top Edge Chamfer',
      op: 'add',
      ruled: true,
      profileA: {
        name: 'Top Chamfer Base',
        base: 'XY',
        planeId: zChamferBase,
        ...outerShellProfile(c, 0),
      },
      profileB: {
        name: 'Top Chamfer Outer',
        base: 'XY',
        planeId: zChamferTop,
        ...outerShellProfile(c, c.edgeChamfer),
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
  b.step({
    body: 'lid',
    name: 'Top Cavity',
    op: 'cut',
    base: 'XY',
    planeId: x.zHb(),
    ...innerCavityProfile(c),
    distance: c.ht - c.t,
    direction: POS,
  });
  addLidReinforcedCorners(x);
}

function lidHingeAndLatch(x: Ctx): void {
  const { b, c } = x;
  const k = c.k;
  const knuckle = b.plane('YZ', c.x0 + c.sw, 'Rugged hinge top knuckle');
  b.step({
    body: 'lid',
    name: 'Hinge Lug Top',
    op: 'add',
    base: 'YZ',
    planeId: knuckle,
    rects: [{ x: c.Ol, y: c.hb - 4.5 * k, w: 9 * k, h: 13.5 * k }],
    distance: c.sw,
    direction: POS,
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
      distance: 8 * k,
      direction: NEG,
    });
  }
  holeCut(x, 'lid', 'Latch Ear Hole', [{ x: -4 * k, y: x.pT }]);
}

function lidHandle(x: Ctx): void {
  const { b, c } = x;
  if (!c.handle) return;
  const k = c.k;
  const post = 5 * k;
  const top = b.plane('XY', c.hb + c.ht, 'Rugged lid top');
  const posts = [
    { x: c.hx0, y: x.hy - 5 * k, w: post, h: 10 * k },
    { x: c.hx0 + c.handleLen - post, y: x.hy - 5 * k, w: post, h: 10 * k },
  ];
  b.step({
    body: 'lid',
    name: 'Handle Posts',
    op: 'add',
    base: 'XY',
    planeId: top,
    rects: posts,
    distance: 16 * k,
    direction: POS,
  });
  addHandlePostGussets(x);
  holeCut(x, 'lid', 'Handle Post Hole', [{ x: x.hy, y: x.hz }]);
}

function latchArms(x: Ctx): void {
  const { b, c } = x;
  const k = c.k;
  const ear = c.earW;
  c.latchCenters.forEach((xc, i) => {
    const xa = xc - c.latchLen / 2;
    const body = `arm${String(i + 1)}`;
    const width = c.latchLen - 2 * ear - 0.6 * k;
    const arm = xzRect(xa + ear + 0.3 * k, x.pB - 4 * k, width, x.pT - x.pB + 8 * k);
    b.step({
      body,
      name: `Latch Arm ${String(i + 1)}`,
      op: 'new',
      base: 'XZ',
      rects: [arm],
      distance: 8 * k,
      direction: NEG,
    });
    holeCut(x, body, `Latch Arm ${String(i + 1)} Holes`, [
      { x: -4 * k, y: x.pT },
      { x: -4 * k, y: x.pB },
    ]);
  });
}

function handleGrip(x: Ctx): void {
  const { b, c } = x;
  if (!c.handle) return;
  const k = c.k;
  const post = 5 * k;
  const plane = b.plane('YZ', c.hx0 + post + 0.3 * k, 'Rugged handle grip');
  const grip = { x: x.hy - 7 * k, y: c.hb + c.ht + 2 * k, w: 14 * k, h: 12 * k };
  b.step({
    body: 'grip',
    name: 'Handle Grip',
    op: 'new',
    base: 'YZ',
    planeId: plane,
    rects: [grip],
    distance: c.handleLen - 2 * post - 0.6 * k,
    direction: POS,
  });
  holeCut(x, 'grip', 'Handle Grip Hole', [{ x: x.hy, y: x.hz }]);
}

/** One screw = three steps on a head plane: head disc (new), shaft (join), hex socket (cut). */
function screw(
  x: Ctx,
  label: string,
  xStart: number,
  y: number,
  z: number,
  len: number,
): HardwareLine {
  const { b, sd } = x;
  const plane = b.plane('YZ', r3(xStart - sd.headH), 'Rugged screw head');
  const body = `screw-${label}`;
  const at = { x: y, y: z };
  b.step({
    body,
    name: `${label} Head`,
    op: 'new',
    base: 'YZ',
    planeId: plane,
    circles: [{ ...at, d: sd.headD }],
    distance: sd.headH,
    direction: POS,
  });
  b.step({
    body,
    name: `${label} Shaft`,
    op: 'add',
    base: 'YZ',
    planeId: plane,
    circles: [{ ...at, d: x.c.d }],
    distance: len + sd.headH,
    direction: POS,
  });
  const socket = { ...at, r: r3(sd.socketAF / Math.sqrt(3)), sides: 6 };
  b.step({
    body,
    name: `${label} Socket`,
    op: 'cut',
    base: 'YZ',
    planeId: plane,
    polygons: [socket],
    distance: sd.socketDepth,
    direction: POS,
  });
  return { label, spec: `M${String(x.c.d)}x${String(len)}` };
}

function hardware(x: Ctx): HardwareLine[] {
  const { c } = x;
  const lines = [screw(x, 'Hinge Screw', c.x0, x.axY, c.hb, c.screwLen)];
  c.latchCenters.forEach((xc, i) => {
    const xa = xc - c.latchLen / 2;
    const n = String(i + 1);
    lines.push(screw(x, `Latch ${n} Top Screw`, xa, -4 * c.k, x.pT, c.screwLen));
    lines.push(screw(x, `Latch ${n} Bottom Screw`, xa, -4 * c.k, x.pB, c.screwLen));
  });
  if (c.handle) lines.push(screw(x, 'Handle Screw', c.hx0, x.hy, x.hz, c.handleScrewLen));
  return lines;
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
  const bodies = 2 + c.latches + (c.handle ? 1 : 0) + lines.length;
  return [
    `Box: ${String(c.Ow)} x ${String(c.Ol)} x ${String(c.hb + c.ht)} mm outer, ${summarizeCorners(c)}`,
    `Hardware (DIN 912, each its own body): ${hw} = ${String(lines.length)} screws`,
    `${String(bodies)} bodies: 2 shells, ${String(c.latches)} latch arm${c.latches === 1 ? '' : 's'}${c.handle ? ', handle grip' : ''}, ${String(lines.length)} screws`,
  ];
}

/** Builds the planes, sketches and features of a rugged storage box with real hardware. */
export function buildRuggedBox(resolved: Values, meta: PlanMeta): ParametricPlanResult {
  const c = readRuggedDims(resolved);
  const errors = validateRugged(c, screwDims(c.d).headH);
  if (errors.length > 0)
    return { valid: false, errors, warnings: [], summaryLines: [], input: null };
  const b = new RuggedPlanBuilder(meta.idGen);
  const x = makeCtx(b, c);
  for (const part of [
    bottomShell,
    bottomHinge,
    bottomLatch,
    lidShell,
    lidHingeAndLatch,
    lidHandle,
    latchArms,
    handleGrip,
  ]) {
    part(x);
  }
  const lines = hardware(x);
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
