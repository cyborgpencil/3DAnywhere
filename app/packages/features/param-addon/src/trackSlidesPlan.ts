import type { ParametricValues } from '@3da/core';
import { emitBoltSolid, emitNutSolid } from './boltEmitter';
import { resolveBoltSpec } from './boltTables';
import type { ParametricPlanResult } from './buildParametricPlan';
import { RuggedPlanBuilder, type PlanMeta } from './ruggedBoxBuilder';
import { r3 } from './ruggedBoxDims';
import { polyContour } from './ruggedBoxGussets';

const POS = 'positive' as const;

type RailType =
  'track-saw' | 'tslot-2020' | 'tslot-2040' | 'round-rod-8' | 'round-rod-12' | 'dovetail';

type ClampStyle = 'snap-clip' | 'screw-clamp' | 't-nut';

type TrackDims = {
  readonly railType: RailType;
  readonly clampStyle: ClampStyle;
  readonly len: number;
  readonly width: number;
  readonly thick: number;
  readonly clearance: number;
  readonly holeCount: number;
  readonly holeDia: number;
  readonly holeSpacing: number;
  readonly endStops: boolean;
};

function num(v: ParametricValues, key: string, dflt: number): number {
  const raw = v[key];
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : dflt;
}

function readTrackDims(v: ParametricValues): TrackDims {
  const rr = v.railType;
  const railType: RailType =
    rr === 'tslot-2020' ||
    rr === 'tslot-2040' ||
    rr === 'round-rod-8' ||
    rr === 'round-rod-12' ||
    rr === 'dovetail'
      ? rr
      : 'track-saw';
  const rc = v.clampStyle;
  return {
    railType,
    clampStyle: rc === 'snap-clip' || rc === 't-nut' ? rc : 'screw-clamp',
    len: num(v, 'carriageLength', 80),
    width: num(v, 'carriageWidth', 56),
    thick: num(v, 'carriageThickness', 16),
    clearance: num(v, 'clearance', 0.3),
    holeCount: Math.max(0, Math.round(num(v, 'mountHoleCount', 4))),
    holeDia: num(v, 'mountHoleDia', 5.5),
    holeSpacing: num(v, 'mountHoleSpacing', 40),
    endStops: v.endStops !== false,
  };
}

function minWidthForRail(railType: RailType): number {
  if (railType === 'tslot-2040') return 50;
  if (railType === 'track-saw' || railType === 'dovetail') return 36;
  if (railType === 'tslot-2020') return 30;
  return 24;
}

function validateTrack(d: TrackDims): string[] {
  const errs: string[] = [];
  const minW = minWidthForRail(d.railType);
  if (d.width < minW) {
    errs.push(
      `Carriage width (${String(d.width)} mm) must be at least ${String(minW)} mm for ${d.railType}.`,
    );
  }
  if (d.holeCount > 0) {
    const pairs = Math.max(1, Math.ceil(d.holeCount / 2));
    if (pairs > 1 && (pairs - 1) * d.holeSpacing + d.holeDia + 8 > d.len) {
      errs.push('Mount hole X spacing exceeds carriage length.');
    }
  }
  return errs;
}

function railCrossSection(d: TrackDims): [number, number][] {
  const hw = r3(d.width / 2);
  const c = d.clearance;
  const deckT = r3(Math.max(4, d.thick * 0.42));
  const topZ = d.thick;

  if (d.railType === 'track-saw') {
    const ribW = r3(12 + 2 * c);
    const lipW = r3(8 + 2 * c);
    const chD = r3(Math.min(topZ - deckT, 7.5));
    return [
      [-hw, 0],
      [hw, 0],
      [hw, topZ],
      [r3(ribW / 2 + 6), topZ],
      [r3(ribW / 2 + 6), r3(topZ - 2.2)],
      [r3(lipW / 2), r3(topZ - 2.2)],
      [r3(lipW / 2), r3(topZ - chD)],
      [-r3(lipW / 2), r3(topZ - chD)],
      [-r3(lipW / 2), r3(topZ - 2.2)],
      [-r3(ribW / 2 + 6), r3(topZ - 2.2)],
      [-r3(ribW / 2 + 6), topZ],
      [-hw, topZ],
    ];
  }
  if (d.railType === 'tslot-2020' || d.railType === 'tslot-2040') {
    const railW = (d.railType === 'tslot-2040' ? 40 : 20) + 2 * c;
    const hr = r3(railW / 2);
    const fullW = r3(hr + r3(Math.max(4, (d.width - railW) / 2)));
    const chH = r3(Math.max(6, topZ - deckT));
    const keyW = r3(Math.max(4, 5.6 - 2 * c));
    return [
      [-fullW, 0],
      [fullW, 0],
      [fullW, topZ],
      [r3(hr - 1.5), topZ],
      [hr, r3(topZ - 2)],
      [hr, r3(topZ - chH)],
      [r3(keyW / 2), r3(topZ - chH)],
      [r3(keyW / 2), r3(topZ - chH + 3.2)],
      [-r3(keyW / 2), r3(topZ - chH + 3.2)],
      [-r3(keyW / 2), r3(topZ - chH)],
      [-hr, r3(topZ - chH)],
      [-hr, r3(topZ - 2)],
      [-r3(hr - 1.5), topZ],
      [-fullW, topZ],
    ];
  }
  if (d.railType === 'dovetail') {
    const botW = r3(24 + 2 * c);
    const topOpen = r3(16 + 2 * c);
    const chH = r3(Math.max(6, topZ - deckT));
    return [
      [-hw, 0],
      [hw, 0],
      [hw, topZ],
      [r3(topOpen / 2), topZ],
      [r3(botW / 2), r3(topZ - chH)],
      [-r3(botW / 2), r3(topZ - chH)],
      [-r3(topOpen / 2), topZ],
      [-hw, topZ],
    ];
  }
  const rodD = (d.railType === 'round-rod-12' ? 12 : 8) + 2 * c;
  const hr = r3(rodD / 2);
  const openW = r3(rodD * 0.72);
  const seatZ = r3(Math.max(deckT, topZ - rodD * 0.92));
  return [
    [-hw, 0],
    [hw, 0],
    [hw, topZ],
    [r3(openW / 2), topZ],
    [hr, r3((topZ + seatZ) / 2)],
    [r3(hr * 0.6), seatZ],
    [-r3(hr * 0.6), seatZ],
    [-hr, r3((topZ + seatZ) / 2)],
    [-r3(openW / 2), topZ],
    [-hw, topZ],
  ];
}

function emitMountHoles(b: RuggedPlanBuilder, d: TrackDims, deckT: number): void {
  if (d.holeCount <= 0) return;
  const pairs = Math.max(1, Math.ceil(d.holeCount / 2));
  const xStart = r3(d.len / 2 - ((pairs - 1) * d.holeSpacing) / 2);
  const yOff = r3(Math.max(d.holeDia + 3, d.width * 0.36));
  const holes: { x: number; y: number; d: number }[] = [];
  for (let i = 0; i < pairs; i += 1) {
    const hx = r3(xStart + i * d.holeSpacing);
    holes.push({ x: hx, y: -yOff, d: d.holeDia });
    if (holes.length < d.holeCount) holes.push({ x: hx, y: yOff, d: d.holeDia });
  }
  b.step({
    body: 'carriage',
    name: 'Tool Mount Holes',
    op: 'cut',
    base: 'XY',
    circles: holes,
    distance: deckT,
    direction: POS,
  });
}

function emitClampHardware(b: RuggedPlanBuilder, d: TrackDims): string {
  if (d.clampStyle === 'snap-clip') return '1 body (Snap-fit carriage)';
  const spec = resolveBoltSpec({
    system: 'metric',
    metricSize: 'M5',
    headStyle: 'shcs',
    lengthMode: 'custom',
    customLengthMm: 16,
    partMode: 'bolt-and-nut',
    nutStyle: d.clampStyle === 't-nut' ? 'square' : 'hex',
    nutClearanceMm: 0.2,
  });
  const clampX = r3(d.len * 0.5);
  const clampZ = r3(Math.max(spec.head.headD * 0.6, d.thick - 5));
  b.step({
    body: 'carriage',
    name: 'Clamp Screw Bore',
    op: 'cut',
    base: 'XZ',
    planeId: b.plane('XZ', r3(d.width / 2 - 12), 'Clamp screw bore'),
    circles: [{ x: clampX, y: -clampZ, d: r3(spec.dMm + d.clearance) }],
    distance: 14,
    direction: POS,
  });
  emitBoltSolid(b, spec, {
    base: 'XZ',
    originOffsetMm: r3(d.width / 2 + spec.head.headH + 2),
    u: clampX,
    v: -clampZ,
    direction: 'negative',
    bodyKey: 'slide-clamp-bolt',
    namePrefix: 'Rail Lock Bolt',
    skipPartialThread: true,
  });
  emitNutSolid(b, spec, {
    base: 'XZ',
    originOffsetMm: r3(d.width / 2 - 10),
    u: clampX,
    v: -clampZ,
    direction: POS,
    bodyKey: 'slide-clamp-nut',
    namePrefix: 'Rail Lock',
  });
  return `3 bodies (Carriage + M5 ${d.clampStyle === 't-nut' ? 'T-Nut' : 'Clamp Screw & Nut'})`;
}

/** Builds a parametric linear guide carriage with rail channel, clamp hardware, mounting holes, and end stops. */
export function buildTrackSlidesPlan(
  values: ParametricValues,
  meta: PlanMeta,
): ParametricPlanResult {
  const d = readTrackDims(values);
  const errors = validateTrack(d);
  if (errors.length > 0)
    return { valid: false, errors, warnings: [], summaryLines: [], input: null };

  const b = new RuggedPlanBuilder(meta.idGen);
  const deckT = r3(Math.max(4, d.thick * 0.42));
  b.step({
    body: 'carriage',
    name: 'Track Carriage Body',
    op: 'new',
    base: 'YZ',
    contours: [polyContour(railCrossSection(d))],
    distance: d.len,
    direction: POS,
  });
  if (d.endStops) {
    b.step({
      body: 'carriage',
      name: 'Rail End Stop',
      op: 'add',
      base: 'YZ',
      rects: [{ x: r3(-d.width / 2), y: 0, w: d.width, h: d.thick }],
      distance: 5,
      direction: POS,
    });
  }
  emitMountHoles(b, d, deckT);
  const bodyDesc = emitClampHardware(b, d);
  return {
    valid: true,
    errors: [],
    warnings: [],
    summaryLines: [
      `${d.railType} (${d.clampStyle}): ${String(d.len)} × ${String(d.width)} × ${String(d.thick)} mm · Clear ${String(d.clearance)} mm`,
      `${String(d.holeCount)} mount holes (Ø ${String(d.holeDia)} mm) · End stop ${d.endStops ? 'ON' : 'OFF'} · ${bodyDesc}`,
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
