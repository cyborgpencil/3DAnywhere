import type { DisplayUnit, ParametricValues } from '@3da/core';
import type { ParametricPlanResult } from './buildParametricPlan';
import { formatParamLength } from './paramUnits';
import { RuggedPlanBuilder, type PlanMeta } from './ruggedBoxBuilder';
import { r3 } from './ruggedBoxDims';
import { polyContour } from './ruggedBoxGussets';
import {
  resolveTTrackProfileDims,
  type TTrackProfileDims,
  type TTrackProfileId,
} from './tTrackProfiles';

export type TTrackMode = 'solid' | 'cutter';

export type TTrackDims = TTrackProfileDims & {
  readonly profileId: TTrackProfileId;
  readonly profileLabel: string;
  readonly mode: TTrackMode;
  readonly length: number;
  readonly mountHoles: boolean;
  readonly holeSpacing: number;
  readonly endHoleOffset: number;
  readonly holeDia: number;
  readonly countersinkDia: number;
  readonly countersinkAngleDeg: number;
  readonly cutterClearance: number;
  readonly cutterOvercut: number;
};

function num(v: ParametricValues, key: string, fallback: number): number {
  const raw = v[key];
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : fallback;
}

/** Reads resolved T-Track dimensions from definition values. */
export function readTTrackDims(v: ParametricValues): TTrackDims {
  const resolved = resolveTTrackProfileDims(v);
  const angleRaw = v.countersinkAngle;
  const countersinkAngleDeg = angleRaw === '90' || angleRaw === 90 ? 90 : 82;
  return {
    ...resolved.dims,
    profileId: resolved.profileId,
    profileLabel: resolved.label,
    mode: v.mode === 'cutter' ? 'cutter' : 'solid',
    length: r3(num(v, 'length', 300)),
    mountHoles: v.mountHoles !== false,
    holeSpacing: r3(num(v, 'holeSpacing', 100)),
    endHoleOffset: r3(num(v, 'endHoleOffset', 25)),
    holeDia: r3(num(v, 'holeDia', 4.0)),
    countersinkDia: r3(num(v, 'countersinkDia', 7.6)),
    countersinkAngleDeg,
    cutterClearance: r3(num(v, 'cutterClearance', 0.2)),
    cutterOvercut: r3(num(v, 'cutterOvercut', 0.2)),
  };
}

/** Computes symmetric mounting hole X stations along `[endOffset, length - endOffset]`. */
export function computeTTrackHolePositions(
  lengthMm: number,
  spacingMm: number,
  endOffsetMm: number,
): number[] {
  const span = lengthMm - 2 * endOffsetMm;
  if (span < 10) return [r3(lengthMm / 2)];
  const intervals = Math.max(1, Math.round(span / Math.max(10, spacingMm)));
  const step = span / intervals;
  const xs: number[] = [];
  for (let i = 0; i <= intervals; i += 1) {
    xs.push(r3(endOffsetMm + i * step));
  }
  return xs;
}

/** Validates T-track wall thicknesses, slot geometry, and mounting hole bounds. */
export function validateTTrackDims(d: TTrackDims): string[] {
  const errs: string[] = [];
  if (d.length < 20 || d.length > 1500) errs.push('Track length must be between 20 and 1500 mm.');
  if (d.slotInnerWidth > d.trackWidth - 2.0) {
    errs.push(
      'Side walls must each be at least 1.0 mm thick (trackWidth - slotInnerWidth >= 2 mm).',
    );
  }
  if (d.slotOpening > d.slotInnerWidth - 1.0) {
    errs.push('Slot inner width must exceed slot opening by at least 1.0 mm.');
  }
  if (d.wallUnderLip + d.lipThickness > d.depth - 1.5) {
    errs.push('Track depth must leave at least 1.5 mm inner slot pocket height.');
  }
  if (d.mode === 'solid' && d.mountHoles) {
    if (d.endHoleOffset * 2 > d.length - d.holeDia) {
      errs.push('End hole offsets leave no room for mounting holes inside track length.');
    }
    if (d.countersinkDia <= d.holeDia + 0.4) {
      errs.push("C'sink Ø must exceed Screw bore Ø by at least 0.4 mm.");
    }
    if (d.countersinkDia > d.slotInnerWidth - 0.2) {
      errs.push("C'sink Ø cannot exceed the T-slot inner pocket width.");
    }
  }
  return errs;
}

/** Builds closed CCW 12-point T-track cross-section on YZ (`y` across width, `z` bottom `0`..`depth`). */
export function buildTTrackCrossSection(d: TTrackDims): [number, number][] {
  const hw = r3(d.trackWidth / 2);
  const hi = r3(d.slotInnerWidth / 2);
  const ho = r3(d.slotOpening / 2);
  const zFloor = r3(d.wallUnderLip);
  const zCeiling = r3(d.depth - d.lipThickness);
  const zTop = r3(d.depth);
  return [
    [-hw, 0],
    [hw, 0],
    [hw, zTop],
    [ho, zTop],
    [ho, zCeiling],
    [hi, zCeiling],
    [hi, zFloor],
    [-hi, zFloor],
    [-hi, zCeiling],
    [-ho, zCeiling],
    [-ho, zTop],
    [-hw, zTop],
  ];
}

function buildTrackSummary(
  d: TTrackDims,
  holeXs: readonly number[],
  unit: DisplayUnit,
): { readonly summaryLines: readonly string[]; readonly warnings: readonly string[] } {
  const fmt = (mm: number) => formatParamLength(mm, unit, 3, 2);
  const warnings: string[] = [];
  if (d.length > 256) {
    warnings.push(
      `Length (${fmt(d.length)}) exceeds typical 256 mm build plate (split or print diagonally).`,
    );
  }
  if (d.mode === 'cutter') {
    const cutW = r3(d.trackWidth + 2 * d.cutterClearance);
    const cutD = r3(d.depth + d.cutterOvercut);
    return {
      warnings,
      summaryLines: [
        `Groove Cutter (${d.profileLabel}): ${fmt(d.length)} × ${fmt(cutW)} × ${fmt(cutD)} · 1 solid cutter body`,
        `Clearance +${fmt(d.cutterClearance)}/side · Overcut +${fmt(d.cutterOvercut)} · Negative boolean tool`,
      ],
    };
  }
  const holeTxt = d.mountHoles
    ? `${String(holeXs.length)}× Ø${fmt(d.holeDia)} (${String(d.countersinkAngleDeg)}° C'sink Ø${fmt(d.countersinkDia)})`
    : 'No mount holes';
  return {
    warnings,
    summaryLines: [
      `${d.profileLabel}: ${fmt(d.length)} × ${fmt(d.trackWidth)} × ${fmt(d.depth)} · 1 body`,
      `Slot inner ${fmt(d.slotInnerWidth)} / open ${fmt(d.slotOpening)} / floor ${fmt(d.wallUnderLip)} · ${holeTxt}`,
    ],
  };
}

function emitTTrackSteps(b: RuggedPlanBuilder, d: TTrackDims): number[] {
  if (d.mode === 'cutter') {
    const hw = r3(d.trackWidth / 2 + d.cutterClearance);
    b.step({
      body: 't-track',
      name: 'T-Track Groove Cutter',
      op: 'new',
      base: 'YZ',
      rects: [{ x: -hw, y: 0, w: r3(hw * 2), h: r3(d.depth + d.cutterOvercut) }],
      distance: d.length,
      direction: 'positive',
    });
    return [];
  }
  b.step({
    body: 't-track',
    name: 'T-Track Profile',
    op: 'new',
    base: 'YZ',
    contours: [polyContour(buildTTrackCrossSection(d))],
    distance: d.length,
    direction: 'positive',
  });
  const holeXs = d.mountHoles
    ? computeTTrackHolePositions(d.length, d.holeSpacing, d.endHoleOffset)
    : [];
  if (holeXs.length > 0) {
    b.holeStep({
      body: 't-track',
      name: 'Mounting Holes',
      throughDepthMm: r3(d.wallUnderLip + 1.5),
      hole: {
        face: { kind: 'face', featureId: '', role: 'param-t-track-floor' },
        facePlane: {
          originMm: { x: 0, y: 0, z: r3(d.wallUnderLip) },
          normal: { x: 0, y: 0, z: 1 },
          xAxis: { x: 1, y: 0, z: 0 },
        },
        pointsMm: holeXs.map((x) => ({ x, y: 0 })),
        holeType: 'countersink',
        diameterMm: d.holeDia,
        countersinkDiameterMm: d.countersinkDia,
        countersinkAngleDeg: d.countersinkAngleDeg,
        depth: 'through',
      },
    });
  }
  return holeXs;
}

/** Builds a watertight solid T-track (with optional countersunk floor holes) or negative groove cutter. */
export function buildTTrackPlan(
  values: ParametricValues,
  meta: PlanMeta,
  displayUnit: DisplayUnit = 'mm',
): ParametricPlanResult {
  const d = readTTrackDims(values);
  const errors = validateTTrackDims(d);
  if (errors.length > 0) {
    return { valid: false, errors, warnings: [], summaryLines: [], input: null };
  }
  const b = new RuggedPlanBuilder(meta.idGen);
  const holeXs = emitTTrackSteps(b, d);
  const out = buildTrackSummary(d, holeXs, displayUnit);
  return {
    valid: true,
    errors: [],
    warnings: out.warnings,
    summaryLines: out.summaryLines,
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
