import type { DisplayUnit, ParametricValues } from '@3da/core';
import { emitBoltSolid, emitNutSolid } from './boltEmitter';
import { emitThreadedRodSolid, resolveLeadscrewNutEnvelope } from './boltRodAndLeadNut';
import {
  isHeadlessPartMode,
  isLeadScrewNutStyle,
  resolveBoltSpec,
  type NutStyle,
  type ResolvedBoltSpec,
} from './boltTables';
import type { ParametricPlanResult } from './buildParametricPlan';
import { formatParamLength } from './paramUnits';
import { RuggedPlanBuilder, type PlanMeta } from './ruggedBoxBuilder';
import { r3 } from './ruggedBoxDims';
import { getLargeThreadFitHint } from './threadFit';

const POS = 'positive' as const;

const NUT_STYLE_LABELS: Readonly<Record<NutStyle, string>> = {
  hex: 'Hex Nut',
  square: 'Square Nut',
  nyloc: 'Nyloc Nut',
  flange: 'Flange Nut',
  wing: 'Wing Nut',
  cap: 'Cap Nut',
  'leadscrew-round': 'Round Lead Nut',
  'leadscrew-flange': 'Flanged Lead Nut',
};

function validateBoltSpec(spec: ResolvedBoltSpec, values: ParametricValues): string[] {
  const errors: string[] = [];
  if (spec.system === 'custom') {
    if (!Number.isFinite(spec.dMm) || spec.dMm < 2 || spec.dMm > 250) {
      errors.push('Custom thread major diameter must be between 2 mm and 250 mm.');
    }
    if (!Number.isFinite(spec.pitchMm) || spec.pitchMm < 0.4 || spec.pitchMm > 25) {
      errors.push('Custom thread pitch must be between 0.4 mm and 25 mm.');
    }
    const rawAng = Number(values.customFlankAngleDeg ?? 60);
    if (!Number.isFinite(rawAng) || rawAng < 10 || rawAng > 90) {
      errors.push('Custom thread flank angle must be between 10° and 90°.');
    }
  }
  const rawStarts = Number(values.threadStarts ?? 1);
  if (!Number.isFinite(rawStarts) || rawStarts < 1 || rawStarts > 8) {
    errors.push('Thread starts must be between 1 and 8.');
  }
  if (spec.partMode !== 'nut-only') {
    if (!Number.isFinite(spec.lengthMm) || spec.lengthMm < 3 || spec.lengthMm > 300) {
      errors.push('Length must be between 3 mm and 300 mm.');
    }
    if (isHeadlessPartMode(spec.partMode)) {
      if (spec.rodUnthreadedStartMm + spec.rodUnthreadedEndMm >= spec.lengthMm - spec.pitchMm) {
        errors.push('Combined unthreaded rod ends must leave room for threads.');
      }
    } else if (spec.headStyle === 'flat') {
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
  if (!spec.threadFit.legacyMode) {
    const rawFitGap = Number(values.fitRadialClearanceMm ?? 0.2);
    const rawCrest = Number(values.fitCrestTruncationMm ?? 0.1);
    const rawRoot = Number(values.fitRootClearanceMm ?? 0.1);
    if (!Number.isFinite(rawFitGap) || rawFitGap < 0 || rawFitGap > 1.0) {
      errors.push('Radial clearance must be between 0 mm and 1.0 mm.');
    }
    if (!Number.isFinite(rawCrest) || rawCrest < 0 || rawCrest > 1.0) {
      errors.push('Crest truncation must be between 0 mm and 1.0 mm.');
    }
    if (!Number.isFinite(rawRoot) || rawRoot < 0 || rawRoot > 1.0) {
      errors.push('Root clearance must be between 0 mm and 1.0 mm.');
    }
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

function formatNutSummaryText(
  spec: ResolvedBoltSpec,
  len: (mm: number) => string,
): { readonly detail: string; readonly bodyCount: string } {
  const boreShownMm = spec.threadFit.legacyMode
    ? r3(spec.dMm + spec.nutClearanceMm)
    : spec.threadProfile.nutMajorDiaMm;
  const nutOuterLabel = isLeadScrewNutStyle(spec.nutStyle)
    ? (() => {
        const env = resolveLeadscrewNutEnvelope(spec);
        return spec.nutStyle === 'leadscrew-flange'
          ? `Flange Ø ${len(env.flangeD)} (Barrel Ø ${len(env.barrelD)}, 4×Ø${len(env.holeD)})`
          : `Barrel Ø ${len(env.barrelD)}`;
      })()
    : `AF ${len(spec.nutAFMm)}`;
  const detail = `${NUT_STYLE_LABELS[spec.nutStyle]} (${spec.nutStandard}) · ${nutOuterLabel} · Height ${len(spec.nutHMm)} · Bore Ø ${len(boreShownMm)}`;
  const nutLabel = NUT_STYLE_LABELS[spec.nutStyle];
  const bodyCount =
    spec.partMode === 'bolt-and-nut'
      ? `2 bodies (Bolt + ${nutLabel})`
      : spec.partMode === 'rod-and-nut'
        ? `2 bodies (Threaded Rod + ${nutLabel})`
        : spec.partMode === 'nut-only'
          ? `1 body (${nutLabel})`
          : spec.partMode === 'bolt-no-head'
            ? '1 body (Bolt without head)'
            : spec.partMode === 'threaded-rod'
              ? '1 body (Threaded Rod)'
              : '1 body (Bolt)';
  return { detail, bodyCount };
}

function formatBoltSummaryLines(
  spec: ResolvedBoltSpec,
  totalZ: number,
  displayUnit: DisplayUnit = 'mm',
): string[] {
  const len = (mm: number): string =>
    displayUnit === 'in' ? formatParamLength(mm, 'in', 2, 3) : `${String(mm)} mm`;
  const headDetail =
    spec.headStyle === 'hex'
      ? `Hex AF ${len(spec.head.hexAF)} · Head H ${len(spec.head.headH)}`
      : `Head Ø ${len(spec.head.headD)} · H ${len(spec.head.headH)} · Hex key ${len(spec.head.socketAF)}`;
  const { detail: nutDetail, bodyCount } = formatNutSummaryText(spec, len);
  const headless = isHeadlessPartMode(spec.partMode);
  const threadTag = spec.modelThreads
    ? spec.usesHelicalEngine
      ? `Helical ${String(spec.threadProfile.starts)}-start ${spec.threadProfile.hand === 'left' ? 'LH' : 'RH'} (${String(spec.threadProfile.flankAngleDeg)}°)`
      : 'Modeled threads'
    : 'Plain shank/bore';
  const chamferTag = spec.enableChamfer
    ? `Chamfer ${len(spec.chamferSizeMm)} × ${String(spec.chamferAngleDeg)}° (${spec.chamferMode === 'custom' ? 'Custom' : 'Std'})`
    : 'Chamfer Off';

  const splitTag = spec.threadFit.matesWithMetal ? '100% printed (metal mate)' : '50/50 split';
  const fitLines = spec.threadFit.legacyMode
    ? []
    : [
        `Fit: ${spec.threadFit.presetLabel} (${splitTag}) · Bolt Ø ${len(spec.threadProfile.majorDiaMm)}/${len(spec.threadProfile.screwMinorDiaMm)} · Nut Ø ${len(spec.threadProfile.nutMajorDiaMm)}/${len(spec.threadProfile.nutMinorDiaMm)}`,
      ];

  const primaryLine = headless
    ? `Threaded Rod ${spec.designation}${spec.includeNut ? ` + ${NUT_STYLE_LABELS[spec.nutStyle]}` : ''}`
    : `${spec.designation}${spec.partMode === 'bolt-and-nut' ? ` + ${NUT_STYLE_LABELS[spec.nutStyle]}` : ''}`;
  const stdLine = headless
    ? `${spec.nutStandard} · Major Ø ${len(spec.dMm)} · Pitch ${spec.threadLabel}`
    : `${spec.headStandard}${spec.includeNut ? ` / ${spec.nutStandard}` : ''} · Major Ø ${len(spec.dMm)} · Pitch ${spec.threadLabel}`;
  const dimsLine = headless
    ? `Rod Ø ${len(spec.dMm)} · Length ${len(totalZ)}${spec.includeNut ? ` · ${nutDetail}` : ''} · ${bodyCount}`
    : `${headDetail} · Overall Z ${len(totalZ)} · ${bodyCount}`;

  return spec.partMode === 'nut-only'
    ? [
        `${spec.sizeLabel} ${NUT_STYLE_LABELS[spec.nutStyle]}`,
        `${spec.nutStandard} · Major Ø ${len(spec.dMm)} · Pitch ${spec.threadLabel}`,
        `${nutDetail} · ${bodyCount}`,
        `${threadTag} · ${chamferTag}`,
        ...fitLines,
      ]
    : [primaryLine, stdLine, dimsLine, `${threadTag} · ${chamferTag}`, ...fitLines];
}

/** Validates bolt/nut specs and builds native 3DA features for Metric/SAE/Tr/ACME/Custom fasteners. */
export function buildBoltPlan(
  values: ParametricValues,
  meta: PlanMeta,
  displayUnit: DisplayUnit = 'mm',
): ParametricPlanResult {
  const spec = resolveBoltSpec(values);
  const errors = validateBoltSpec(spec, values);
  if (errors.length > 0) {
    return { valid: false, errors, warnings: [], summaryLines: [], input: null };
  }
  const b = new RuggedPlanBuilder(meta.idGen);
  let totalZ = spec.nutHMm;

  if (spec.partMode !== 'nut-only') {
    const place = {
      base: 'XY' as const,
      originOffsetMm: 0,
      u: 0,
      v: 0,
      direction: POS,
      bodyKey: isHeadlessPartMode(spec.partMode) ? 'rod' : 'bolt',
      namePrefix: isHeadlessPartMode(spec.partMode) ? 'Threaded Rod' : 'Bolt',
    };
    totalZ = isHeadlessPartMode(spec.partMode)
      ? emitThreadedRodSolid(b, spec, place)
      : emitBoltSolid(b, spec, place);
  }

  if (spec.includeNut) {
    const nutOuterR = isLeadScrewNutStyle(spec.nutStyle)
      ? (() => {
          const env = resolveLeadscrewNutEnvelope(spec);
          return r3((spec.nutStyle === 'leadscrew-flange' ? env.flangeD : env.barrelD) / 2);
        })()
      : r3(spec.nutAFMm / Math.sqrt(3));
    const maleR = isHeadlessPartMode(spec.partMode) ? r3(spec.dMm / 2) : spec.head.headD / 2;
    const nutOffsetX = spec.partMode === 'nut-only' ? 0 : r3(maleR + nutOuterR + 6);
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

  const summaryLines = formatBoltSummaryLines(spec, totalZ, displayUnit);
  const largeThreadHint = getLargeThreadFitHint(spec.dMm, spec.threadFit);

  const instanceLabel =
    spec.partMode === 'nut-only'
      ? `${spec.sizeLabel} ${NUT_STYLE_LABELS[spec.nutStyle]}`
      : isHeadlessPartMode(spec.partMode)
        ? `Threaded Rod ${spec.designation}`
        : spec.designation;

  return {
    valid: true,
    errors: [],
    warnings: largeThreadHint ? [largeThreadHint] : [],
    summaryLines,
    input: {
      instanceId: meta.instanceId,
      definitionId: meta.definitionId,
      name: `${meta.name} (${instanceLabel})`,
      componentId: meta.componentId,
      values: meta.values,
      updatedAt: Date.now(),
      planes: b.planes,
      sketches: b.sketches,
      features: b.features,
    },
  };
}
