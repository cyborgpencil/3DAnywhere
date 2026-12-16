import type { DisplayUnit, ParametricValues } from '@3da/core';
import type { ParametricPlanResult } from './buildParametricPlan';
import { formatParamLength } from './paramUnits';
import { RuggedPlanBuilder, type PlanMeta } from './ruggedBoxBuilder';
import { r3 } from './ruggedBoxDims';
import {
  emitTTrackInsertSteps,
  resolveInsertFastener,
  type TTrackInsertDims,
  type TTrackInsertType,
} from './tTrackInsertShapes';
import { resolveTTrackProfileDims } from './tTrackProfiles';

function num(v: ParametricValues, key: string, fallback: number): number {
  const raw = v[key];
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : fallback;
}

function readInsertType(raw: unknown): TTrackInsertType {
  if (
    raw === 't-bolt-slider' ||
    raw === 'insert-plate' ||
    raw === 'stop-block' ||
    raw === 'hold-down' ||
    raw === 'end-cap' ||
    raw === 'connector' ||
    raw === 'miter-bar'
  ) {
    return raw;
  }
  return 'insert-plate';
}

const INSERT_TYPE_LABELS: Readonly<Record<TTrackInsertType, string>> = {
  't-bolt-slider': 'T-Bolt Slider',
  'insert-plate': 'Threaded Insert Plate',
  'stop-block': 'Stop Block',
  'hold-down': 'Hold-Down Clamp',
  'end-cap': 'End Cap',
  connector: 'Track Connector',
  'miter-bar': 'Miter Bar Slider',
};

/** Reads resolved T-Track Insert dimensions combining shared slot profile & fastener specs. */
export function readTTrackInsertDims(v: ParametricValues): TTrackInsertDims {
  const resolved = resolveTTrackProfileDims(v);
  const p = resolved.dims;
  const clearance = r3(num(v, 'clearance', 0.25));
  const rawNeck = r3(num(v, 'neckWidth', 0));
  const headWidth = r3(p.slotInnerWidth - 2 * clearance);
  const effNeckWidth = rawNeck > 0 ? rawNeck : r3(p.slotOpening - 2 * clearance);
  const maxHeadHeight = r3(p.depth - p.wallUnderLip - p.lipThickness - clearance);
  return {
    ...p,
    profileId: resolved.profileId,
    profileLabel: resolved.label,
    insertType: readInsertType(v.insertType),
    clearance,
    length: r3(num(v, 'length', 80)),
    headWidth,
    effHeadHeight: r3(num(v, 'headHeight', 3.8)),
    effNeckWidth,
    maxHeadHeight,
    stopHeight: r3(num(v, 'stopHeight', 14)),
    fastener: resolveInsertFastener(v.fastenerSize),
    nutPocket: v.nutPocket !== false,
    holeSpacing: r3(num(v, 'holeSpacing', 40)),
    endHoleOffset: r3(num(v, 'endHoleOffset', 20)),
  };
}

/** Validates insert fit clearances against the selected T-track slot & hardware sizes. */
export function validateTTrackInsertDims(d: TTrackInsertDims): string[] {
  const errs: string[] = [];
  if (d.length < 16 || d.length > 300) errs.push('Insert length must be between 16 and 300 mm.');
  if (d.clearance < 0.05 || d.clearance > 1.0) {
    errs.push('Clearance per side must be between 0.05 and 1.0 mm.');
  }
  if (d.slotOpening > d.slotInnerWidth - 1.0) {
    errs.push('Slot inner width must exceed slot opening by at least 1.0 mm.');
  }
  if (d.wallUnderLip + d.lipThickness > d.depth - 1.5) {
    errs.push('Track depth must leave at least 1.5 mm inner slot pocket height.');
  }
  if (d.insertType !== 'hold-down') {
    if (d.headWidth < 6) errs.push('Clearance leaves slider head width below 6 mm.');
    if (d.effNeckWidth < 3) errs.push('Slider neck width must be at least 3 mm.');
    if (d.effNeckWidth > d.slotOpening - 2 * d.clearance + 0.02) {
      errs.push('Neck width exceeds track slot opening minus 2x clearance.');
    }
    if (d.effHeadHeight < 1.8) errs.push('Head height must be at least 1.8 mm.');
    if (d.effHeadHeight > d.maxHeadHeight + 0.02) {
      errs.push(
        `Head height (${String(d.effHeadHeight)} mm) exceeds slot pocket clearance height (${String(d.maxHeadHeight)} mm).`,
      );
    }
  }
  if (
    (d.insertType === 'insert-plate' ||
      d.insertType === 'connector' ||
      d.insertType === 'miter-bar') &&
    d.endHoleOffset * 2 > d.length - d.fastener.boreDia - 2
  ) {
    errs.push('End hole offsets leave insufficient room inside insert length.');
  }
  if (d.insertType !== 'end-cap' && d.insertType !== 'hold-down') {
    if (d.headWidth < d.fastener.boreDia + 1.6) {
      errs.push(
        `Slider head width (${String(d.headWidth)} mm) is too narrow for ${d.fastener.label} bore (${String(d.fastener.boreDia)} mm).`,
      );
    }
    if (d.insertType === 'stop-block' && d.effNeckWidth < d.fastener.boreDia + 0.4) {
      errs.push(
        `Neck width (${String(d.effNeckWidth)} mm) is too narrow for ${d.fastener.label} stop clamp bore (${String(d.fastener.boreDia)} mm).`,
      );
    }
  }
  return errs;
}

function buildInsertSummary(
  d: TTrackInsertDims,
  holeXs: readonly number[],
  unit: DisplayUnit,
): { readonly summaryLines: readonly string[]; readonly warnings: readonly string[] } {
  const fmt = (mm: number) => formatParamLength(mm, unit, 3, 2);
  const warnings: string[] = [];
  if (d.length > 256) {
    warnings.push(`Length (${fmt(d.length)}) exceeds typical 256 mm build plate.`);
  }
  if (
    d.insertType !== 'end-cap' &&
    d.insertType !== 'hold-down' &&
    d.insertType !== 'stop-block' &&
    d.effNeckWidth < d.fastener.boreDia + 0.6
  ) {
    warnings.push(
      `${d.fastener.label} bore (${fmt(d.fastener.boreDia)}) exceeds track neck (${fmt(d.effNeckWidth)}) — flat T-nut head emitted.`,
    );
  }
  if (
    d.nutPocket &&
    (d.insertType === 't-bolt-slider' ||
      d.insertType === 'insert-plate' ||
      d.insertType === 'connector' ||
      d.insertType === 'miter-bar') &&
    d.fastener.nutAFMm + 0.3 > d.headWidth - 1.4 &&
    d.effNeckWidth >= d.fastener.boreDia + 0.6
  ) {
    warnings.push(
      `${d.fastener.label} hex nut (${fmt(d.fastener.nutAFMm)} AF) exceeds slot wall — top nut boss added.`,
    );
  }
  const label = INSERT_TYPE_LABELS[d.insertType];
  const hwTxt =
    d.insertType === 'end-cap'
      ? 'Push-in cap plug'
      : d.insertType === 'hold-down'
        ? `${d.fastener.label} clamp slot${d.nutPocket ? ' + washer recess' : ''}`
        : `${String(holeXs.length)}× ${d.fastener.label} (Ø${fmt(d.fastener.boreDia)})${d.nutPocket ? ` · Hex ${fmt(d.fastener.nutAFMm)} AF` : ''}`;
  return {
    warnings,
    summaryLines: [
      `${label} (${d.profileLabel}): ${fmt(d.length)} · Head ${fmt(d.headWidth)} · Neck ${fmt(d.effNeckWidth)} · 1 body`,
      `Clearance ${fmt(d.clearance)}/side · ${hwTxt}`,
    ],
  };
}

/** Builds a watertight single-body parametric T-Track Insert plan. */
export function buildTTrackInsertPlan(
  values: ParametricValues,
  meta: PlanMeta,
  displayUnit: DisplayUnit = 'mm',
): ParametricPlanResult {
  const d = readTTrackInsertDims(values);
  const errors = validateTTrackInsertDims(d);
  if (errors.length > 0) {
    return { valid: false, errors, warnings: [], summaryLines: [], input: null };
  }
  const b = new RuggedPlanBuilder(meta.idGen);
  const holeXs = emitTTrackInsertSteps(b, d);
  const out = buildInsertSummary(d, holeXs, displayUnit);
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
