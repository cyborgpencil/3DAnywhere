import type { ParametricValues } from '@3da/core';
import { emitBoltSolid, emitNutSolid } from './boltEmitter';
import { resolveBoltSpec, type ResolvedBoltSpec } from './boltTables';
import type { ParametricPlanResult } from './buildParametricPlan';
import { buildBarJaw, buildCornerClamp, buildToggleClamp } from './clampsPlanExtra';
import { RuggedPlanBuilder, type PlanMeta } from './ruggedBoxBuilder';
import { r3 } from './ruggedBoxDims';
import { polyContour } from './ruggedBoxGussets';

const POS = 'positive' as const;
const NEG = 'negative' as const;

export type ClampType =
  'c-clamp' | 'spring-clamp' | 'hose-clamp' | 'corner-clamp' | 'bar-jaw' | 'toggle-clamp';

export type ClampDims = {
  readonly clampType: ClampType;
  readonly jawOpening: number;
  readonly throatDepth: number;
  readonly jawWidth: number;
  readonly wall: number;
  readonly clearance: number;
  readonly spec: ResolvedBoltSpec;
};

function num(v: ParametricValues, key: string, dflt: number): number {
  const raw = v[key];
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : dflt;
}

function readClampDims(v: ParametricValues): ClampDims {
  const rt = v.clampType;
  const clampType: ClampType =
    rt === 'spring-clamp' ||
    rt === 'hose-clamp' ||
    rt === 'corner-clamp' ||
    rt === 'bar-jaw' ||
    rt === 'toggle-clamp'
      ? rt
      : 'c-clamp';
  const jawOpening = num(v, 'jawOpening', 50);
  const throatDepth = num(v, 'throatDepth', 45);
  const wall = num(v, 'wallThickness', 8);
  const clearance = num(v, 'clearance', 0.3);
  const screwLen = r3(Math.max(16, Math.min(140, jawOpening * 0.7 + wall * 2.2)));
  const spec = resolveBoltSpec({
    system: v.screwSystem === 'sae' ? 'sae' : 'metric',
    metricSize: typeof v.metricScrewSize === 'string' ? v.metricScrewSize : 'M8',
    saeSize: typeof v.saeScrewSize === 'string' ? v.saeScrewSize : '5/16',
    headStyle: 'hex',
    lengthMode: 'custom',
    customLengthMm: screwLen,
    partMode: 'bolt-and-nut',
    nutStyle: 'hex',
    nutClearanceMm: clearance,
  });
  return {
    clampType,
    jawOpening,
    throatDepth,
    jawWidth: num(v, 'jawWidth', 24),
    wall,
    clearance,
    spec,
  };
}

function validateClamp(d: ClampDims): string[] {
  const errs: string[] = [];
  if (d.clampType !== 'spring-clamp' && d.jawWidth < d.spec.dMm + 4) {
    errs.push(
      `Jaw width (${String(d.jawWidth)} mm) must be at least ${String(r3(d.spec.dMm + 4))} mm to hold ${d.spec.sizeLabel} hardware.`,
    );
  }
  if (d.throatDepth < 15) errs.push('Throat / arm reach must be at least 15 mm.');
  return errs;
}

function buildCClamp(b: RuggedPlanBuilder, d: ClampDims): string {
  const w = d.wall;
  const armX = r3(w + d.throatDepth);
  const topY = r3(2 * w + d.jawOpening);
  const holeX = r3(w + Math.max(d.throatDepth * 0.68, d.throatDepth - d.spec.head.headD));

  b.step({
    body: 'clamp-frame',
    name: 'C-Clamp Frame',
    op: 'new',
    base: 'XY',
    contours: [
      polyContour([
        [0, 0],
        [armX, 0],
        [armX, w],
        [w + 4, w],
        [w, w + 4],
        [w, w + d.jawOpening - 4],
        [w + 4, w + d.jawOpening],
        [armX, w + d.jawOpening],
        [armX, topY],
        [0, topY],
      ]),
    ],
    distance: d.jawWidth,
    direction: POS,
  });
  b.step({
    body: 'clamp-frame',
    name: 'C-Clamp Screw Bore',
    op: 'cut',
    base: 'XZ',
    planeId: b.plane('XZ', r3(w + d.jawOpening - 1), 'C-clamp bore'),
    circles: [{ x: holeX, y: r3(-d.jawWidth / 2), d: r3(d.spec.dMm + d.clearance) }],
    distance: r3(w + 2),
    direction: POS,
  });
  emitBoltSolid(b, d.spec, {
    base: 'XZ',
    originOffsetMm: r3(topY + d.spec.head.headH + 4),
    u: holeX,
    v: r3(-d.jawWidth / 2),
    direction: NEG,
    bodyKey: 'clamp-screw',
    namePrefix: 'Clamp Screw',
    skipPartialThread: true,
  });
  emitNutSolid(b, d.spec, {
    base: 'XZ',
    originOffsetMm: r3(topY + 0.5),
    u: holeX,
    v: r3(-d.jawWidth / 2),
    direction: POS,
    bodyKey: 'clamp-nut',
    namePrefix: 'Clamp',
  });
  return `3 bodies (C-Frame + ${d.spec.sizeLabel} Screw & Hex Nut)`;
}

function buildSpringClamp(b: RuggedPlanBuilder, d: ClampDims): string {
  const t = r3(Math.max(3, Math.min(d.wall, 9)));
  const open = d.jawOpening;
  const reach = d.throatDepth;
  const handle = r3(Math.max(26, reach * 0.78));
  const halfGap = r3(open * 0.35);
  const midY = r3(halfGap + t);
  b.step({
    body: 'spring-clamp',
    name: 'Spring Clamp Body',
    op: 'new',
    base: 'XY',
    contours: [
      polyContour([
        [-handle, r3(midY + t * 0.4)],
        [0, midY],
        [reach, r3(open * 0.16 + t)],
        [reach, r3(open * 0.16)],
        [r3(reach * 0.45), r3(halfGap * 0.75)],
        [0, halfGap],
        [-r3(t * 0.4), 0],
        [0, -halfGap],
        [r3(reach * 0.45), -r3(halfGap * 0.75)],
        [reach, -r3(open * 0.16)],
        [reach, -r3(open * 0.16 + t)],
        [0, -midY],
        [-handle, -r3(midY + t * 0.4)],
        [-handle, -r3(midY - t * 0.6)],
        [-r3(t * 1.4), -r3(halfGap * 0.5)],
        [-r3(t * 1.9), 0],
        [-r3(t * 1.4), r3(halfGap * 0.5)],
        [-handle, r3(midY - t * 0.6)],
      ]),
    ],
    distance: d.jawWidth,
    direction: POS,
  });
  return '1 body (Compliant Spring Clamp)';
}

function emitHoseEarHardware(
  b: RuggedPlanBuilder,
  d: ClampDims,
  gap: number,
  earWall: number,
  xEarStart: number,
  earLen: number,
): void {
  const boltX = r3(xEarStart + earLen * 0.58);
  const boltSpan = r3(gap + 2 * earWall + d.spec.nutHMm + 6);
  b.step({
    body: 'hose-clamp',
    name: 'Ear Bolt Holes',
    op: 'cut',
    base: 'XZ',
    planeId: b.plane('XZ', r3(-gap / 2 - earWall - 1), 'Hose clamp bolt hole'),
    circles: [{ x: boltX, y: r3(-d.jawWidth / 2), d: r3(d.spec.dMm + d.clearance) }],
    distance: r3(gap + 2 * earWall + 2),
    direction: POS,
  });
  emitBoltSolid(b, d.spec, {
    base: 'XZ',
    originOffsetMm: r3(-gap / 2 - earWall - d.spec.head.headH - 2),
    u: boltX,
    v: r3(-d.jawWidth / 2),
    direction: POS,
    bodyKey: 'hose-clamp-bolt',
    namePrefix: 'Hose Clamp Bolt',
    lengthMm: boltSpan,
    skipPartialThread: true,
  });
  emitNutSolid(b, d.spec, {
    base: 'XZ',
    originOffsetMm: r3(gap / 2 + earWall + 0.5),
    u: boltX,
    v: r3(-d.jawWidth / 2),
    direction: POS,
    bodyKey: 'hose-clamp-nut',
    namePrefix: 'Hose Clamp',
  });
}

function buildHoseClamp(b: RuggedPlanBuilder, d: ClampDims): string {
  const id = r3(d.jawOpening + d.clearance);
  const od = r3(id + 2 * d.wall);
  const gap = r3(Math.max(3, d.clearance * 8));
  const earLen = r3(Math.max(12, d.spec.head.headD * 1.8));
  const earWall = r3(Math.max(3.5, d.wall * 0.9));
  const rInner = r3(id / 2);
  const xEarStart = r3(rInner + d.wall * 0.5);

  b.step({
    body: 'hose-clamp',
    name: 'Hose Collar Outer',
    op: 'new',
    base: 'XY',
    circles: [{ x: 0, y: 0, d: od }],
    distance: d.jawWidth,
    direction: POS,
  });
  b.step({
    body: 'hose-clamp',
    name: 'Hose Clamp Ears',
    op: 'add',
    base: 'XY',
    rects: [
      { x: xEarStart, y: r3(-gap / 2 - earWall), w: earLen, h: earWall },
      { x: xEarStart, y: r3(gap / 2), w: earLen, h: earWall },
    ],
    distance: d.jawWidth,
    direction: POS,
  });
  b.step({
    body: 'hose-clamp',
    name: 'Hose Inner Bore',
    op: 'cut',
    base: 'XY',
    circles: [{ x: 0, y: 0, d: id }],
    distance: d.jawWidth,
    direction: POS,
  });
  b.step({
    body: 'hose-clamp',
    name: 'Clamping Split Slot',
    op: 'cut',
    base: 'XY',
    rects: [{ x: r3(rInner - 1), y: r3(-gap / 2), w: r3(d.wall + earLen + 4), h: gap }],
    distance: d.jawWidth,
    direction: POS,
  });
  emitHoseEarHardware(b, d, gap, earWall, xEarStart, earLen);
  return `3 bodies (Collar + ${d.spec.sizeLabel} Bolt & Hex Nut)`;
}

function dispatchClampVariant(b: RuggedPlanBuilder, d: ClampDims): string {
  if (d.clampType === 'spring-clamp') return buildSpringClamp(b, d);
  if (d.clampType === 'hose-clamp') return buildHoseClamp(b, d);
  if (d.clampType === 'corner-clamp') return buildCornerClamp(b, d);
  if (d.clampType === 'bar-jaw') return buildBarJaw(b, d);
  if (d.clampType === 'toggle-clamp') return buildToggleClamp(b, d);
  return buildCClamp(b, d);
}

/** Builds one of 6 parametric clamp variants using shared Nuts & Bolts hardware. */
export function buildClampsPlan(values: ParametricValues, meta: PlanMeta): ParametricPlanResult {
  const d = readClampDims(values);
  const errors = validateClamp(d);
  if (errors.length > 0)
    return { valid: false, errors, warnings: [], summaryLines: [], input: null };
  const b = new RuggedPlanBuilder(meta.idGen);
  const bodyDesc = dispatchClampVariant(b, d);
  return {
    valid: true,
    errors: [],
    warnings: [],
    summaryLines: [
      `${d.clampType}: Opening ${String(d.jawOpening)} mm · Reach ${String(d.throatDepth)} mm · Width ${String(d.jawWidth)} mm`,
      `Wall ${String(d.wall)} mm · Clearance ${String(d.clearance)} mm · ${bodyDesc}`,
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
