import type { ParametricRoundedRectBuildSpec, ParametricValues } from '@3da/core';
import type { ParametricPlanResult } from './buildParametricPlan';
import { RuggedPlanBuilder, type PlanMeta } from './ruggedBoxBuilder';
import { r3 } from './ruggedBoxDims';

const POS = 'positive' as const;

type EndShape = 'round' | 'square' | 'rectangle';
type ConnectorType = 'coupler' | 'funnel' | 'elbow-45' | 'elbow-90' | 'tee' | 'y-splitter';

type EndProfile = {
  readonly shape: EndShape;
  readonly ow: number;
  readonly oh: number;
  readonly iw: number;
  readonly ih: number;
  readonly len: number;
};

type HoseDims = {
  readonly connectorType: ConnectorType;
  readonly wall: number;
  readonly clearanceFit: number;
  readonly transLen: number;
  readonly endA: EndProfile;
  readonly endB: EndProfile;
  readonly barbCount: number;
  readonly barbHeight: number;
  readonly threadedEnd: 'none' | 'endA' | 'endB' | 'both';
  readonly threadPitch: number;
  readonly flange: boolean;
  readonly flangeWidth: number;
  readonly flangeHoles: number;
};

function num(v: ParametricValues, key: string, dflt: number): number {
  const raw = v[key];
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : dflt;
}

function readEnd(
  v: ParametricValues,
  prefix: 'endA' | 'endB',
  sizeMode: 'outer' | 'inner',
  wall: number,
  clearanceFit: number,
  dfltSize: number,
): EndProfile {
  const rawShape = v[`${prefix}Shape`];
  const shape: EndShape = rawShape === 'square' || rawShape === 'rectangle' ? rawShape : 'round';
  const rawW = num(v, `${prefix}Size`, dfltSize) + clearanceFit;
  const rawH = shape === 'rectangle' ? num(v, `${prefix}Height`, dfltSize) + clearanceFit : rawW;
  const ow = sizeMode === 'inner' ? r3(rawW + 2 * wall) : r3(rawW);
  const oh = sizeMode === 'inner' ? r3(rawH + 2 * wall) : r3(rawH);
  return {
    shape,
    ow,
    oh,
    iw: r3(ow - 2 * wall),
    ih: r3(oh - 2 * wall),
    len: num(v, `${prefix}Length`, 32),
  };
}

function readHoseDims(v: ParametricValues): HoseDims {
  const rt = v.connectorType;
  const connectorType: ConnectorType =
    rt === 'funnel' || rt === 'elbow-45' || rt === 'elbow-90' || rt === 'tee' || rt === 'y-splitter'
      ? rt
      : 'coupler';
  const sizeMode = v.sizeMode === 'inner' ? 'inner' : 'outer';
  const wall = num(v, 'wallThickness', 3.0);
  const clearanceFit = num(v, 'clearanceFit', 0.2);
  const te = v.threadedEnd;
  return {
    connectorType,
    wall,
    clearanceFit,
    transLen: num(v, 'transitionLength', 30),
    endA: readEnd(v, 'endA', sizeMode, wall, clearanceFit, 63.5),
    endB: readEnd(v, 'endB', sizeMode, wall, clearanceFit, 47.625),
    barbCount: Math.max(0, Math.round(num(v, 'barbCount', 0))),
    barbHeight: num(v, 'barbHeight', 1.5),
    threadedEnd: te === 'endA' || te === 'endB' || te === 'both' ? te : 'none',
    threadPitch: num(v, 'threadPitch', 2.5),
    flange: v.flange === true,
    flangeWidth: num(v, 'flangeWidth', 12),
    flangeHoles: Math.max(0, Math.round(num(v, 'flangeHoles', 4))),
  };
}

function shapeRect(
  shape: EndShape,
  w: number,
  h: number,
  cx = 0,
  cy = 0,
): ParametricRoundedRectBuildSpec {
  const r = shape === 'round' ? r3(Math.min(w, h) / 2) : r3(Math.min(2.0, w * 0.15, h * 0.15));
  return { x: r3(cx - w / 2), y: r3(cy - h / 2), w: r3(w), h: r3(h), r };
}

function validateHose(d: HoseDims): string[] {
  const errs: string[] = [];
  if (d.wall < 1) errs.push('Wall thickness must be at least 1 mm.');
  if (d.endA.iw < 3 || d.endA.ih < 3) {
    errs.push('End A inner passage must be at least 3 mm after subtracting wall thickness.');
  }
  if (d.endB.iw < 3 || d.endB.ih < 3) {
    errs.push('End B inner passage must be at least 3 mm after subtracting wall thickness.');
  }
  if (d.barbCount > 0 && d.endB.len < d.barbCount * 4.5) {
    errs.push('End B length is too short for the requested number of hose barbs.');
  }
  return errs;
}

function emitEndBarbsAndThreads(b: RuggedPlanBuilder, d: HoseDims, zStartB: number): void {
  if (d.barbCount > 0 && d.connectorType !== 'elbow-90') {
    const step = r3(Math.min(7.5, (d.endB.len - 3) / d.barbCount));
    const barbH = r3(Math.max(1.6, step * 0.52));
    for (let i = 0; i < d.barbCount; i += 1) {
      const z0 = r3(zStartB + 2 + i * step);
      b.loftStep({
        body: 'hose',
        name: `Hose Barb ${String(i + 1)}`,
        op: 'add',
        ruled: true,
        profileA: {
          name: `Barb ${String(i + 1)} Base`,
          base: 'XY',
          planeId: b.plane('XY', z0, `Barb ${String(i + 1)} base`),
          roundedRects: [
            shapeRect(d.endB.shape, d.endB.ow + 2 * d.barbHeight, d.endB.oh + 2 * d.barbHeight),
          ],
        },
        profileB: {
          name: `Barb ${String(i + 1)} Taper`,
          base: 'XY',
          planeId: b.plane('XY', r3(z0 + barbH), `Barb ${String(i + 1)} taper`),
          roundedRects: [shapeRect(d.endB.shape, d.endB.ow - 0.1, d.endB.oh - 0.1)],
        },
      });
    }
  }
  const emitThreadsAt = (end: EndProfile, zFrom: number, tag: string) => {
    const count = Math.min(
      4,
      Math.max(1, Math.floor((end.len - 4) / Math.max(1.5, d.threadPitch))),
    );
    const ribH = r3(Math.max(0.8, d.threadPitch * 0.45));
    const ridge = r3(Math.min(1.4, d.wall * 0.45));
    for (let i = 0; i < count; i += 1) {
      const z = r3(zFrom + 2 + i * d.threadPitch);
      b.step({
        body: 'hose',
        name: `${tag} Thread ${String(i + 1)}`,
        op: 'add',
        base: 'XY',
        planeId: b.plane('XY', z, `${tag} thread ${String(i + 1)}`),
        roundedRects: [shapeRect(end.shape, end.ow + 2 * ridge, end.oh + 2 * ridge)],
        distance: ribH,
        direction: POS,
      });
    }
  };
  if (d.threadedEnd === 'endA' || d.threadedEnd === 'both') emitThreadsAt(d.endA, 0, 'End A');
  if ((d.threadedEnd === 'endB' || d.threadedEnd === 'both') && d.connectorType !== 'elbow-90') {
    emitThreadsAt(d.endB, zStartB, 'End B');
  }
}

function emitFlange(b: RuggedPlanBuilder, d: HoseDims): void {
  if (!d.flange) return;
  const thick = r3(Math.max(3.2, d.wall * 1.4));
  b.step({
    body: 'hose',
    name: 'Mount Flange',
    op: 'add',
    base: 'XY',
    roundedRects: [
      shapeRect(d.endA.shape, r3(d.endA.ow + 2 * d.flangeWidth), r3(d.endA.oh + 2 * d.flangeWidth)),
    ],
    distance: thick,
    direction: POS,
  });
  if (d.flangeHoles > 0) {
    const holeD = r3(Math.min(6.0, Math.max(3.2, d.flangeWidth * 0.42)));
    const rx = r3((d.endA.ow + d.flangeWidth) / 2);
    const ry = r3((d.endA.oh + d.flangeWidth) / 2);
    const holes = Array.from({ length: d.flangeHoles }, (_, i) => {
      const a = (2 * Math.PI * i) / d.flangeHoles + Math.PI / 4;
      return { x: r3(rx * Math.cos(a)), y: r3(ry * Math.sin(a)), d: holeD };
    });
    b.step({
      body: 'hose',
      name: 'Flange Holes',
      op: 'cut',
      base: 'XY',
      circles: holes,
      distance: thick,
      direction: POS,
    });
  }
}

function emitStraightOrAngledBore(
  b: RuggedPlanBuilder,
  d: HoseDims,
  zA: number,
  zB0: number,
  shiftX: number,
): void {
  b.step({
    body: 'hose',
    name: 'End A Bore',
    op: 'cut',
    base: 'XY',
    roundedRects: [shapeRect(d.endA.shape, d.endA.iw, d.endA.ih)],
    distance: zA,
    direction: POS,
  });
  b.loftStep({
    body: 'hose',
    name: 'Transition Bore',
    op: 'cut',
    ruled: true,
    profileA: {
      name: 'Bore Transition Start',
      base: 'XY',
      planeId: b.plane('XY', r3(zA - 0.5), 'Bore trans start'),
      roundedRects: [shapeRect(d.endA.shape, d.endA.iw, d.endA.ih)],
    },
    profileB: {
      name: 'Bore Transition End',
      base: 'XY',
      planeId: b.plane('XY', r3(zB0 + 0.5), 'Bore trans end'),
      roundedRects: [shapeRect(d.endB.shape, d.endB.iw, d.endB.ih, shiftX, 0)],
    },
  });
  b.step({
    body: 'hose',
    name: 'End B Bore',
    op: 'cut',
    base: 'XY',
    planeId: b.plane('XY', zB0, 'Bore B start'),
    roundedRects: [shapeRect(d.endB.shape, d.endB.iw, d.endB.ih, shiftX, 0)],
    distance: d.endB.len,
    direction: POS,
  });
}

function buildStraightOrAngled(b: RuggedPlanBuilder, d: HoseDims): void {
  const zA = d.endA.len;
  const zB0 = r3(zA + d.transLen);
  const shiftX = d.connectorType === 'elbow-45' ? r3(d.transLen * 0.72) : 0;

  b.step({
    body: 'hose',
    name: 'End A Shell',
    op: 'new',
    base: 'XY',
    roundedRects: [shapeRect(d.endA.shape, d.endA.ow, d.endA.oh)],
    distance: zA,
    direction: POS,
  });
  b.loftStep({
    body: 'hose',
    name: 'Transition Shell',
    op: 'add',
    ruled: true,
    profileA: {
      name: 'Transition Start',
      base: 'XY',
      planeId: b.plane('XY', r3(zA - 0.5), 'Transition start'),
      roundedRects: [shapeRect(d.endA.shape, d.endA.ow, d.endA.oh)],
    },
    profileB: {
      name: 'Transition End',
      base: 'XY',
      planeId: b.plane('XY', zB0, 'Transition end'),
      roundedRects: [shapeRect(d.endB.shape, d.endB.ow, d.endB.oh, shiftX, 0)],
    },
  });
  b.step({
    body: 'hose',
    name: 'End B Shell',
    op: 'add',
    base: 'XY',
    planeId: b.plane('XY', r3(zB0 - 0.5), 'End B start'),
    roundedRects: [shapeRect(d.endB.shape, d.endB.ow, d.endB.oh, shiftX, 0)],
    distance: r3(d.endB.len + 0.5),
    direction: POS,
  });
  emitFlange(b, d);
  emitEndBarbsAndThreads(b, d, zB0);
  emitStraightOrAngledBore(b, d, zA, zB0, shiftX);
}

function buildElbow90(b: RuggedPlanBuilder, d: HoseDims): void {
  const zKnee = r3(d.endA.len + d.endB.oh * 0.5 + d.wall);
  const zArmCenter = r3(d.endA.len + d.endB.oh * 0.5);
  const armLen = r3(Math.max(d.endA.ow * 0.5, 14) + d.endB.len);

  b.step({
    body: 'hose',
    name: 'Elbow Vertical Leg',
    op: 'new',
    base: 'XY',
    roundedRects: [shapeRect(d.endA.shape, d.endA.ow, d.endA.oh)],
    distance: zKnee,
    direction: POS,
  });
  b.step({
    body: 'hose',
    name: 'Elbow Horizontal Leg',
    op: 'add',
    base: 'YZ',
    roundedRects: [shapeRect(d.endB.shape, d.endB.ow, d.endB.oh, 0, zArmCenter)],
    distance: armLen,
    direction: POS,
  });
  emitFlange(b, d);
  b.step({
    body: 'hose',
    name: 'Elbow Vertical Bore',
    op: 'cut',
    base: 'XY',
    roundedRects: [shapeRect(d.endA.shape, d.endA.iw, d.endA.ih)],
    distance: r3(zKnee - d.wall),
    direction: POS,
  });
  b.step({
    body: 'hose',
    name: 'Elbow Horizontal Bore',
    op: 'cut',
    base: 'YZ',
    roundedRects: [shapeRect(d.endB.shape, d.endB.iw, d.endB.ih, 0, zArmCenter)],
    distance: armLen,
    direction: POS,
  });
}

function buildTee(b: RuggedPlanBuilder, d: HoseDims): void {
  const trunkH = r3(d.endA.len + d.endB.oh + d.endB.len);
  const branchZ = r3(d.endA.len + d.endB.oh * 0.5);
  const branchLen = r3(d.endA.ow * 0.5 + d.endB.len);
  b.step({
    body: 'hose',
    name: 'Tee Main Trunk',
    op: 'new',
    base: 'XY',
    roundedRects: [shapeRect(d.endA.shape, d.endA.ow, d.endA.oh)],
    distance: trunkH,
    direction: POS,
  });
  b.step({
    body: 'hose',
    name: 'Tee Branch',
    op: 'add',
    base: 'YZ',
    roundedRects: [shapeRect(d.endB.shape, d.endB.ow, d.endB.oh, 0, branchZ)],
    distance: branchLen,
    direction: POS,
  });
  emitFlange(b, d);
  b.step({
    body: 'hose',
    name: 'Tee Trunk Bore',
    op: 'cut',
    base: 'XY',
    roundedRects: [shapeRect(d.endA.shape, d.endA.iw, d.endA.ih)],
    distance: trunkH,
    direction: POS,
  });
  b.step({
    body: 'hose',
    name: 'Tee Branch Bore',
    op: 'cut',
    base: 'YZ',
    roundedRects: [shapeRect(d.endB.shape, d.endB.iw, d.endB.ih, 0, branchZ)],
    distance: branchLen,
    direction: POS,
  });
}

function emitYSplitBranch(
  b: RuggedPlanBuilder,
  d: HoseDims,
  zA: number,
  zSplitEnd: number,
  spanX: number,
  op: 'add' | 'cut',
): void {
  const isCut = op === 'cut';
  const wA = isCut ? d.endA.iw : d.endA.ow;
  const hA = isCut ? d.endA.ih : d.endA.oh;
  const wB = isCut ? d.endB.iw : d.endB.ow;
  const hB = isCut ? d.endB.ih : d.endB.oh;
  const label = isCut ? 'Bore' : 'Shell';
  for (const [tag, dirX] of [
    ['Left', -1],
    ['Right', 1],
  ] as const) {
    const cx = r3(dirX * spanX);
    b.loftStep({
      body: 'hose',
      name: `Y ${tag} Split ${label}`,
      op,
      ruled: true,
      profileA: {
        name: `Y ${tag} ${label} Base`,
        base: 'XY',
        planeId: b.plane('XY', r3(zA - 0.5), `Y ${tag} ${label} base`),
        roundedRects: [shapeRect(d.endA.shape, wA, hA)],
      },
      profileB: {
        name: `Y ${tag} ${label} Neck`,
        base: 'XY',
        planeId: b.plane('XY', isCut ? r3(zSplitEnd + 0.5) : zSplitEnd, `Y ${tag} ${label} neck`),
        roundedRects: [shapeRect(d.endB.shape, wB, hB, cx, 0)],
      },
    });
    b.step({
      body: 'hose',
      name: `Y ${tag} Port ${label}`,
      op,
      base: 'XY',
      planeId: b.plane('XY', isCut ? zSplitEnd : r3(zSplitEnd - 0.5), `Y ${tag} ${label} port`),
      roundedRects: [shapeRect(d.endB.shape, wB, hB, cx, 0)],
      distance: isCut ? d.endB.len : r3(d.endB.len + 0.5),
      direction: POS,
    });
  }
}

function buildYSplitter(b: RuggedPlanBuilder, d: HoseDims): void {
  const zA = d.endA.len;
  const zSplitEnd = r3(zA + d.transLen);
  const spanX = r3(Math.max(d.endB.ow * 0.72, d.endA.ow * 0.52));
  b.step({
    body: 'hose',
    name: 'Y Base Trunk',
    op: 'new',
    base: 'XY',
    roundedRects: [shapeRect(d.endA.shape, d.endA.ow, d.endA.oh)],
    distance: zA,
    direction: POS,
  });
  emitYSplitBranch(b, d, zA, zSplitEnd, spanX, 'add');
  emitFlange(b, d);
  b.step({
    body: 'hose',
    name: 'Y Trunk Bore',
    op: 'cut',
    base: 'XY',
    roundedRects: [shapeRect(d.endA.shape, d.endA.iw, d.endA.ih)],
    distance: zA,
    direction: POS,
  });
  emitYSplitBranch(b, d, zA, zSplitEnd, spanX, 'cut');
}

/** Builds a hollow parametric hose/tubing connector with shape transitions, barbs, threads, and flange. */
export function buildHoseConnectorPlan(
  values: ParametricValues,
  meta: PlanMeta,
): ParametricPlanResult {
  const d = readHoseDims(values);
  const errors = validateHose(d);
  if (errors.length > 0)
    return { valid: false, errors, warnings: [], summaryLines: [], input: null };
  const b = new RuggedPlanBuilder(meta.idGen);
  if (d.connectorType === 'elbow-90') buildElbow90(b, d);
  else if (d.connectorType === 'tee') buildTee(b, d);
  else if (d.connectorType === 'y-splitter') buildYSplitter(b, d);
  else buildStraightOrAngled(b, d);
  return {
    valid: true,
    errors: [],
    warnings: [],
    summaryLines: [
      `${d.connectorType}: End A ${d.endA.shape} (${String(d.endA.ow)}×${String(d.endA.oh)} OD / ${String(d.endA.iw)} ID) → End B ${d.endB.shape} (${String(d.endB.ow)}×${String(d.endB.oh)} OD)`,
      `Wall ${String(r3(d.wall))} mm · Barbs ${String(d.barbCount)} · Threads ${d.threadedEnd} · Flange ${d.flange ? 'ON' : 'OFF'} · 1 body`,
    ],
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
