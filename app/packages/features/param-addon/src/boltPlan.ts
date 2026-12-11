import type { ParametricValues } from '@3da/core';
import { emitBoltSolid, emitNutSolid } from './boltEmitter';
import { resolveBoltSpec, type NutStyle, type ResolvedBoltSpec } from './boltTables';
import type { ParametricPlanResult } from './buildParametricPlan';
import { RuggedPlanBuilder, type PlanMeta } from './ruggedBoxBuilder';
import { r3 } from './ruggedBoxDims';

const POS = 'positive' as const;

const NUT_STYLE_LABELS: Readonly<Record<NutStyle, string>> = {
  hex: 'Hex Nut',
  square: 'Square Nut',
  nyloc: 'Nyloc Nut',
  flange: 'Flange Nut',
  wing: 'Wing Nut',
  cap: 'Cap Nut',
};

function validateBoltSpec(spec: ResolvedBoltSpec): string[] {
  const errors: string[] = [];
  if (spec.partMode !== 'nut-only') {
    if (!Number.isFinite(spec.lengthMm) || spec.lengthMm < 3 || spec.lengthMm > 300) {
      errors.push('Bolt length must be between 3 mm and 300 mm.');
    }
    if (spec.headStyle === 'flat') {
      const minFlatLen = r3(spec.head.headH + Math.max(1.5, spec.dMm * 0.5));
      if (spec.lengthMm < minFlatLen) {
        errors.push(
          `Flat countersunk bolt length (${String(spec.lengthMm)} mm) must be at least ${String(minFlatLen)} mm to clear the ${String(spec.head.headH)} mm countersunk head.`,
        );
      }
    }
  }
  if (spec.nutClearanceMm < 0 || spec.nutClearanceMm > 1.0) {
    errors.push('Nut fit clearance must be between 0 mm and 1.0 mm.');
  }
  if (spec.enableChamfer && spec.chamferMode === 'custom') {
    if (
      !Number.isFinite(spec.chamferSizeMm) ||
      spec.chamferSizeMm < 0.1 ||
      spec.chamferSizeMm > 5.0
    ) {
      errors.push('Chamfer size must be between 0.1 mm and 5.0 mm.');
    }
    if (
      !Number.isFinite(spec.chamferAngleDeg) ||
      spec.chamferAngleDeg < 15 ||
      spec.chamferAngleDeg > 75
    ) {
      errors.push('Chamfer angle must be between 15° and 75°.');
    }
  }
  return errors;
}

function formatBoltSummaryLines(spec: ResolvedBoltSpec, totalZ: number): string[] {
  const headDetail =
    spec.headStyle === 'hex'
      ? `Hex AF ${String(spec.head.hexAF)} mm · Head H ${String(spec.head.headH)} mm`
      : `Head Ø ${String(spec.head.headD)} mm · H ${String(spec.head.headH)} mm · Hex key ${String(spec.head.socketAF)} mm`;
  const nutDetail = `${NUT_STYLE_LABELS[spec.nutStyle]} (${spec.nutStandard}) · AF ${String(spec.nutAFMm)} mm · Bore Ø ${String(r3(spec.dMm + spec.nutClearanceMm))} mm`;

  const bodyCount =
    spec.partMode === 'bolt-and-nut'
      ? `2 bodies (Bolt + ${NUT_STYLE_LABELS[spec.nutStyle]})`
      : spec.partMode === 'nut-only'
        ? `1 body (${NUT_STYLE_LABELS[spec.nutStyle]})`
        : '1 body (Bolt)';
  const threadTag = spec.modelThreads ? 'Modeled threads' : 'Plain shank/bore';
  const chamferTag = spec.enableChamfer
    ? `Chamfer ${String(spec.chamferSizeMm)} mm × ${String(spec.chamferAngleDeg)}° (${spec.chamferMode === 'custom' ? 'Custom' : 'Std'})`
    : 'Chamfer Off';

  return spec.partMode === 'nut-only'
    ? [
        `${spec.sizeLabel} ${NUT_STYLE_LABELS[spec.nutStyle]}`,
        `${spec.nutStandard} · Major Ø ${String(spec.dMm)} mm · Pitch ${spec.threadLabel}`,
        `${nutDetail} · ${bodyCount}`,
        `${threadTag} · ${chamferTag}`,
      ]
    : [
        `${spec.designation}${spec.partMode === 'bolt-and-nut' ? ` + ${NUT_STYLE_LABELS[spec.nutStyle]}` : ''}`,
        `${spec.headStandard}${spec.partMode === 'bolt-and-nut' ? ` / ${spec.nutStandard}` : ''} · Major Ø ${String(spec.dMm)} mm · Pitch ${spec.threadLabel}`,
        `${headDetail} · Overall Z ${String(totalZ)} mm · ${bodyCount}`,
        `${threadTag} · ${chamferTag}`,
      ];
}

/** Validates bolt/nut specs and builds native 3DA features for Metric ISO & SAE ASME fasteners. */
export function buildBoltPlan(values: ParametricValues, meta: PlanMeta): ParametricPlanResult {
  const spec = resolveBoltSpec(values);
  const errors = validateBoltSpec(spec);
  if (errors.length > 0) {
    return { valid: false, errors, warnings: [], summaryLines: [], input: null };
  }
  const b = new RuggedPlanBuilder(meta.idGen);
  let totalZ = spec.nutHMm;

  if (spec.partMode !== 'nut-only') {
    totalZ = emitBoltSolid(b, spec, {
      base: 'XY',
      originOffsetMm: 0,
      u: 0,
      v: 0,
      direction: POS,
      bodyKey: 'bolt',
      namePrefix: 'Bolt',
    });
  }

  if (spec.partMode !== 'bolt-only') {
    const nutR = r3(spec.nutAFMm / Math.sqrt(3));
    const headR = spec.head.headD / 2;
    const nutOffsetX = spec.partMode === 'nut-only' ? 0 : r3(headR + nutR + 6);
    emitNutSolid(b, spec, {
      base: 'XY',
      originOffsetMm: 0,
      u: nutOffsetX,
      v: 0,
      direction: POS,
      bodyKey: 'nut',
      namePrefix: 'Nut',
      hexNutLabel: NUT_STYLE_LABELS[spec.nutStyle],
    });
  }

  const summaryLines = formatBoltSummaryLines(spec, totalZ);

  return {
    valid: true,
    errors: [],
    warnings: [],
    summaryLines,
    input: {
      instanceId: meta.instanceId,
      definitionId: meta.definitionId,
      name: `${meta.name} (${spec.partMode === 'nut-only' ? `${spec.sizeLabel} ${NUT_STYLE_LABELS[spec.nutStyle]}` : spec.designation})`,
      componentId: meta.componentId,
      values: meta.values,
      updatedAt: Date.now(),
      planes: b.planes,
      sketches: b.sketches,
      features: b.features,
    },
  };
}
