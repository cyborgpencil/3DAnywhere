import type { DisplayUnit, ParametricValues } from '@3da/core';
import type { ParametricPlanResult } from './buildParametricPlan';
import { migrateLBracketValues } from './lBracketDefinition';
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
  readonly legB: number;
  readonly legBHoles: number;
  readonly legBHoleDia: number;
  readonly legBHoleEdgeOffset: number;
  readonly legBHoleSpacing: number;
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
  return {
    width: num(m, 'width', 50.8),
    thickness: num(m, 'thickness', 6.35),
    legA: num(m, 'legA', 101.6),
    legAHoles: Math.max(0, Math.round(num(m, 'legAHoles', 2))),
    legAHoleDia: num(m, 'legAHoleDia', 9.525),
    legAHoleEdgeOffset: num(m, 'legAHoleEdgeOffset', 25.4),
    legAHoleSpacing: num(m, 'legAHoleSpacing', 38.1),
    legB: num(m, 'legB', 101.6),
    legBHoles: Math.max(0, Math.round(num(m, 'legBHoles', 2))),
    legBHoleDia: num(m, 'legBHoleDia', 9.525),
    legBHoleEdgeOffset: num(m, 'legBHoleEdgeOffset', 25.4),
    legBHoleSpacing: num(m, 'legBHoleSpacing', 38.1),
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

function validateLegHoles(
  legName: 'Leg A' | 'Leg B',
  legLen: number,
  width: number,
  thickness: number,
  count: number,
  dia: number,
  edgeOffset: number,
  spacing: number,
  errs: string[],
): void {
  if (count <= 0) return;
  if (dia >= width - 2) {
    errs.push(
      `${legName} hole diameter must leave at least 1 mm margin on each side of bracket width.`,
    );
  }
  const minHolePos = thickness + dia * 0.6;
  const lastHolePos = legLen - edgeOffset - (count - 1) * spacing;
  if (edgeOffset <= dia * 0.5 || lastHolePos < minHolePos) {
    errs.push(
      `${legName} holes extend outside ${legName} clear span; reduce hole count, spacing, or offset.`,
    );
  }
}

function validateLBracket(d: LBracketDims): string[] {
  const errs: string[] = [];
  if (d.thickness * 2 >= d.legA || d.thickness * 2 >= d.legB) {
    errs.push('Leg A and Leg B lengths must be more than twice the wall thickness.');
  }
  validateLegHoles(
    'Leg A',
    d.legA,
    d.width,
    d.thickness,
    d.legAHoles,
    d.legAHoleDia,
    d.legAHoleEdgeOffset,
    d.legAHoleSpacing,
    errs,
  );
  validateLegHoles(
    'Leg B',
    d.legB,
    d.width,
    d.thickness,
    d.legBHoles,
    d.legBHoleDia,
    d.legBHoleEdgeOffset,
    d.legBHoleSpacing,
    errs,
  );
  if (d.cornerGusset) {
    if (d.gussetThickness > d.width) errs.push('Gusset thickness cannot exceed bracket width.');
    if (d.thickness + d.gussetSize >= Math.min(d.legA, d.legB)) {
      errs.push('Corner gusset size must fit inside the shorter bracket leg.');
    }
  }
  if (d.mountingDisc && d.discHoles > 0 && d.discHoleDia * 2.5 >= d.discDia) {
    errs.push('Disc diameter is too small for the requested disc bolt holes.');
  }
  return errs;
}

function emitLegHoles(b: RuggedPlanBuilder, d: LBracketDims): void {
  if (d.legAHoles > 0) {
    const legACircles = Array.from({ length: d.legAHoles }, (_, i) => ({
      x: r3(d.legA - d.legAHoleEdgeOffset - i * d.legAHoleSpacing),
      y: r3(-d.width / 2),
      d: d.legAHoleDia,
    }));
    b.step({
      body: 'bracket',
      name: 'Leg A Holes',
      op: 'cut',
      base: 'XZ',
      planeId: b.plane('XZ', -1, 'Leg A hole plane'),
      circles: legACircles,
      distance: r3(d.thickness + 2),
      direction: POS,
    });
  }
  if (d.legBHoles > 0) {
    const legBCircles = Array.from({ length: d.legBHoles }, (_, i) => ({
      x: r3(d.legB - d.legBHoleEdgeOffset - i * d.legBHoleSpacing),
      y: r3(d.width / 2),
      d: d.legBHoleDia,
    }));
    b.step({
      body: 'bracket',
      name: 'Leg B Holes',
      op: 'cut',
      base: 'YZ',
      planeId: b.plane('YZ', -1, 'Leg B hole plane'),
      circles: legBCircles,
      distance: r3(d.thickness + 2),
      direction: POS,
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
  if (d.legAHoles >= 2 && d.legAHoleSpacing < d.legAHoleDia) {
    warnings.push(
      `Leg A hole spacing (${fmt(d.legAHoleSpacing)}) is smaller than hole diameter (${fmt(d.legAHoleDia)}); adjacent holes will overlap.`,
    );
  }
  if (d.legBHoles >= 2 && d.legBHoleSpacing < d.legBHoleDia) {
    warnings.push(
      `Leg B hole spacing (${fmt(d.legBHoleSpacing)}) is smaller than hole diameter (${fmt(d.legBHoleDia)}); adjacent holes will overlap.`,
    );
  }
  if (d.legA > 256 || d.legB > 256) {
    warnings.push(`Bracket exceeds ${fmt(256)} × ${fmt(256)} build plate.`);
  }
  return warnings;
}

function formatLBracketSummary(d: LBracketDims, unit: DisplayUnit): readonly string[] {
  const totalHoles = d.legAHoles + d.legBHoles + (d.mountingDisc ? d.discHoles : 0);
  const fmtNum = (mm: number) => {
    const text = formatParamLength(mm, unit, 3, 3);
    return text.replace(/ (?:mm|in)$/, '');
  };
  const fmtLen = (mm: number) => formatParamLength(mm, unit, 3, 3);
  const legADesc =
    d.legAHoles > 0 ? `${String(d.legAHoles)}× Ø${fmtLen(d.legAHoleDia)}` : '0 holes';
  const legBDesc =
    d.legBHoles > 0 ? `${String(d.legBHoles)}× Ø${fmtLen(d.legBHoleDia)}` : '0 holes';
  return [
    `L-Bracket: ${fmtNum(d.legA)} × ${fmtNum(d.legB)} × ${fmtLen(d.width)} (wall ${fmtLen(d.thickness)})`,
    `${String(totalHoles)} mounting hole(s) · Leg A: ${legADesc} · Leg B: ${legBDesc} · Gusset ${d.cornerGusset ? 'ON' : 'OFF'} · Disc ${d.mountingDisc ? `ON (${d.discJoinMode})` : 'OFF'} · 1 body`,
  ];
}

/** Builds a parametric L-bracket with independent Leg A/B holes, gusset, and optional disc. */
export function buildLBracketPlan(
  values: ParametricValues,
  meta: PlanMeta,
  displayUnit: DisplayUnit = 'mm',
): ParametricPlanResult {
  const d = readLBracketDims(values);
  const errors = validateLBracket(d);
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
