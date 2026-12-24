import type { DisplayUnit, ParametricValues } from '@3da/core';
import type { ParametricPlanResult } from './buildParametricPlan';
import { migrateLBracketValues } from './lBracketDefinition';
import {
  buildLegHoleFeaturePayload,
  effectiveLegHoleDiaMm,
  formatLegHoleTypeShort,
  outerFeatureDiaMm,
  resolveLegHoleConfig,
  validateLegHoleConfig,
  type LBracketLegHoleConfig,
} from './lBracketHoles';
import { formatParamLength } from './paramUnits';
import { RuggedPlanBuilder, type PlanMeta } from './ruggedBoxBuilder';
import { r3 } from './ruggedBoxDims';
import { polyContour } from './ruggedBoxGussets';

const POS = 'positive' as const;

export type LBracketDims = {
  readonly width: number;
  readonly thickness: number;
  readonly legA: number;
  readonly legAHoles: number;
  readonly legAHoleDia: number;
  readonly legAHoleEdgeOffset: number;
  readonly legAHoleSpacing: number;
  readonly legACfg: LBracketLegHoleConfig;
  readonly legB: number;
  readonly legBHoles: number;
  readonly legBHoleDia: number;
  readonly legBHoleEdgeOffset: number;
  readonly legBHoleSpacing: number;
  readonly legBCfg: LBracketLegHoleConfig;
  readonly cornerGusset: boolean;
  readonly gussetSize: number;
  readonly gussetThickness: number;
  readonly mountingDisc: boolean;
  readonly discJoinMode: 'bridge' | 'boolean';
  readonly discDia: number;
  readonly discHoles: number;
  readonly discHoleDia: number;
  readonly bridgeLength: number;
};

function num(v: ParametricValues, key: string, dflt: number): number {
  const raw = v[key];
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : dflt;
}

/** Reads L-bracket dimensions, automatically migrating legacy shared hole keys. */
export function readLBracketDims(v: ParametricValues): LBracketDims {
  const m = migrateLBracketValues(v) ?? v;
  const legACfg = resolveLegHoleConfig(m, 'A');
  const legBCfg = resolveLegHoleConfig(m, 'B');
  return {
    width: num(m, 'width', 50.8),
    thickness: num(m, 'thickness', 6.35),
    legA: num(m, 'legA', 101.6),
    legAHoles: legACfg.holes,
    legAHoleDia: effectiveLegHoleDiaMm(legACfg),
    legAHoleEdgeOffset: legACfg.edgeOffsetMm,
    legAHoleSpacing: legACfg.spacingMm,
    legACfg,
    legB: num(m, 'legB', 101.6),
    legBHoles: legBCfg.holes,
    legBHoleDia: effectiveLegHoleDiaMm(legBCfg),
    legBHoleEdgeOffset: legBCfg.edgeOffsetMm,
    legBHoleSpacing: legBCfg.spacingMm,
    legBCfg,
    cornerGusset: m.cornerGusset !== false,
    gussetSize: num(m, 'gussetSize', 25),
    gussetThickness: num(m, 'gussetThickness', 5),
    mountingDisc: m.mountingDisc === true,
    discJoinMode: m.discJoinMode === 'boolean' ? 'boolean' : 'bridge',
    discDia: num(m, 'discDia', 25.4),
    discHoles: Math.max(0, Math.round(num(m, 'discHoles', 4))),
    discHoleDia: num(m, 'discHoleDia', 3.2),
    bridgeLength: num(m, 'bridgeLength', 20),
  };
}

function validateLBracket(d: LBracketDims, unit: DisplayUnit): string[] {
  const errs: string[] = [];
  if (d.thickness * 2 >= d.legA || d.thickness * 2 >= d.legB) {
    errs.push(
      'The legs are too short for the wall thickness - make the legs longer or the wall thinner.',
    );
  }
  errs.push(
    ...validateLegHoleConfig('Leg A', d.legA, d.width, d.thickness, d.legACfg, unit),
    ...validateLegHoleConfig('Leg B', d.legB, d.width, d.thickness, d.legBCfg, unit),
  );
  if (d.cornerGusset) {
    if (d.gussetThickness > d.width) {
      errs.push('The corner brace is thicker than the bracket is wide - make it thinner.');
    }
    if (d.thickness + d.gussetSize >= Math.min(d.legA, d.legB)) {
      errs.push('The corner brace is too big for the shorter leg - make it smaller.');
    }
  }
  if (d.mountingDisc && d.discHoles > 0 && d.discHoleDia * 2.5 >= d.discDia) {
    errs.push('The round mounting plate is too small for its bolt holes - make it wider.');
  }
  return errs;
}

function emitLegHoles(b: RuggedPlanBuilder, d: LBracketDims): void {
  const throughDepth = r3(d.thickness + 2);
  if (d.legACfg.holes > 0) {
    b.holeStep({
      body: 'bracket',
      name: 'Leg A Holes',
      throughDepthMm: throughDepth,
      hole: buildLegHoleFeaturePayload('A', '', d.thickness, d.width, d.legA, d.legACfg),
    });
  }
  if (d.legBCfg.holes > 0) {
    b.holeStep({
      body: 'bracket',
      name: 'Leg B Holes',
      throughDepthMm: throughDepth,
      hole: buildLegHoleFeaturePayload('B', '', d.thickness, d.width, d.legB, d.legBCfg),
    });
  }
}

function emitMountingDisc(b: RuggedPlanBuilder, d: LBracketDims): void {
  const t = d.thickness;
  const discR = d.discDia / 2;
  const discX = r3(d.legA - Math.min(d.legA * 0.25, discR + 6));
  const discY = d.discJoinMode === 'bridge' ? r3(-(d.bridgeLength + discR)) : r3(-(discR - 0.6));
  if (d.discJoinMode === 'bridge') {
    const stripW = r3(Math.min(d.discDia * 0.55, Math.max(8, t * 2)));
    b.step({
      body: 'bracket',
      name: 'Disc Bridge',
      op: 'add',
      base: 'XY',
      rects: [
        {
          x: r3(discX - stripW / 2),
          y: r3(discY + discR * 0.35),
          w: stripW,
          h: r3(d.bridgeLength + discR * 0.7),
        },
      ],
      distance: t,
      direction: POS,
    });
  }
  b.step({
    body: 'bracket',
    name: 'Mounting Disc',
    op: 'add',
    base: 'XY',
    circles: [{ x: discX, y: discY, d: d.discDia }],
    distance: t,
    direction: POS,
  });
  if (d.discHoles > 0) {
    const boltR = r3(discR * 0.55);
    const discCircles = Array.from({ length: d.discHoles }, (_, i) => {
      const a = (2 * Math.PI * i) / d.discHoles + Math.PI / 4;
      return {
        x: r3(discX + boltR * Math.cos(a)),
        y: r3(discY + boltR * Math.sin(a)),
        d: d.discHoleDia,
      };
    });
    b.step({
      body: 'bracket',
      name: 'Disc Holes',
      op: 'cut',
      base: 'XY',
      circles: discCircles,
      distance: t,
      direction: POS,
    });
  }
}

function collectLBracketWarnings(d: LBracketDims, unit: DisplayUnit): string[] {
  const warnings: string[] = [];
  const fmt = (mm: number) => formatParamLength(mm, unit, 3, 3);
  const outerA = outerFeatureDiaMm(d.legACfg);
  const outerB = outerFeatureDiaMm(d.legBCfg);
  if (d.legACfg.holes >= 2 && d.legACfg.spacingMm < outerA) {
    warnings.push(
      `Leg A holes are too close together (${fmt(d.legACfg.spacingMm)} apart for ${fmt(outerA)} holes) - they will overlap. Space them farther apart.`,
    );
  }
  if (d.legBCfg.holes >= 2 && d.legBCfg.spacingMm < outerB) {
    warnings.push(
      `Leg B holes are too close together (${fmt(d.legBCfg.spacingMm)} apart for ${fmt(outerB)} holes) - they will overlap. Space them farther apart.`,
    );
  }
  if (d.legA > 256 || d.legB > 256) {
    warnings.push(`The bracket is bigger than the ${fmt(256)} × ${fmt(256)} print bed.`);
  }
  return warnings;
}

function formatLegDesc(cfg: LBracketLegHoleConfig, unit: DisplayUnit): string {
  if (cfg.holes <= 0) return '0 holes';
  const fmtLen = (mm: number) => formatParamLength(mm, unit, 3, 3);
  const countPart =
    cfg.rows > 1 ? `${String(cfg.holes)}×${String(cfg.rows)}` : `${String(cfg.holes)}×`;
  const tag = formatLegHoleTypeShort(cfg);
  const diaText = `Ø${fmtLen(effectiveLegHoleDiaMm(cfg))}`;
  return tag ? `${countPart} ${diaText} ${tag}` : `${countPart} ${diaText}`;
}

function formatLBracketSummary(d: LBracketDims, unit: DisplayUnit): readonly string[] {
  const totalHoles =
    d.legACfg.holes * d.legACfg.rows +
    d.legBCfg.holes * d.legBCfg.rows +
    (d.mountingDisc ? d.discHoles : 0);
  const fmtNum = (mm: number) => formatParamLength(mm, unit, 3, 3).replace(/ (?:mm|in)$/, '');
  const fmtLen = (mm: number) => formatParamLength(mm, unit, 3, 3);
  const legADesc = formatLegDesc(d.legACfg, unit);
  const legBDesc = formatLegDesc(d.legBCfg, unit);
  return [
    `L-Bracket: ${fmtNum(d.legA)} × ${fmtNum(d.legB)} × ${fmtLen(d.width)} (wall ${fmtLen(d.thickness)})`,
    `${String(totalHoles)} mounting hole(s) · Leg A: ${legADesc} · Leg B: ${legBDesc} · Gusset ${d.cornerGusset ? 'ON' : 'OFF'} · Disc ${d.mountingDisc ? `ON (${d.discJoinMode})` : 'OFF'} · 1 body`,
  ];
}

/** Builds a parametric L-bracket with independent Leg A/B hole matrices, gusset, and optional disc. */
export function buildLBracketPlan(
  values: ParametricValues,
  meta: PlanMeta,
  displayUnit: DisplayUnit = 'mm',
): ParametricPlanResult {
  const d = readLBracketDims(values);
  const errors = validateLBracket(d, displayUnit);
  if (errors.length > 0) {
    return { valid: false, errors, warnings: [], summaryLines: [], input: null };
  }
  const b = new RuggedPlanBuilder(meta.idGen);
  const t = d.thickness;
  b.step({
    body: 'bracket',
    name: 'L-Bracket Body',
    op: 'new',
    base: 'XY',
    contours: [
      polyContour([
        [0, 0],
        [d.legA, 0],
        [d.legA, t],
        [t, t],
        [t, d.legB],
        [0, d.legB],
      ]),
    ],
    distance: d.width,
    direction: POS,
  });
  if (d.cornerGusset) {
    const gz = r3((d.width - d.gussetThickness) / 2);
    const ov = r3(Math.min(0.6, t * 0.25));
    b.step({
      body: 'bracket',
      name: 'Corner Gusset',
      op: 'add',
      base: 'XY',
      planeId: gz > 0 ? b.plane('XY', gz, 'Gusset base') : undefined,
      contours: [
        polyContour([
          [t - ov, t - ov],
          [t + d.gussetSize, t - ov],
          [t - ov, t + d.gussetSize],
        ]),
      ],
      distance: d.gussetThickness,
      direction: POS,
    });
  }
  emitLegHoles(b, d);
  if (d.mountingDisc) emitMountingDisc(b, d);

  return {
    valid: true,
    errors: [],
    warnings: collectLBracketWarnings(d, displayUnit),
    summaryLines: formatLBracketSummary(d, displayUnit),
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
