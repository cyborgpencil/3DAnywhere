import type { ParametricValues } from '@3da/core';
import type { ParametricPlanResult } from './buildParametricPlan';
import { RuggedPlanBuilder, type PlanMeta } from './ruggedBoxBuilder';
import { r3 } from './ruggedBoxDims';
import { polyContour } from './ruggedBoxGussets';

const POS = 'positive' as const;

type LBracketDims = {
  readonly legA: number;
  readonly legB: number;
  readonly width: number;
  readonly thickness: number;
  readonly holeDia: number;
  readonly legAHoles: number;
  readonly legBHoles: number;
  readonly holeEdgeOffset: number;
  readonly holeSpacing: number;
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

function readLBracketDims(v: ParametricValues): LBracketDims {
  return {
    legA: num(v, 'legA', 101.6),
    legB: num(v, 'legB', 101.6),
    width: num(v, 'width', 50.8),
    thickness: num(v, 'thickness', 6.35),
    holeDia: num(v, 'holeDia', 9.525),
    legAHoles: Math.max(0, Math.round(num(v, 'legAHoles', 2))),
    legBHoles: Math.max(0, Math.round(num(v, 'legBHoles', 2))),
    holeEdgeOffset: num(v, 'holeEdgeOffset', 25.4),
    holeSpacing: num(v, 'holeSpacing', 38.1),
    cornerGusset: v.cornerGusset !== false,
    gussetSize: num(v, 'gussetSize', 25),
    gussetThickness: num(v, 'gussetThickness', 5),
    mountingDisc: v.mountingDisc === true,
    discJoinMode: v.discJoinMode === 'boolean' ? 'boolean' : 'bridge',
    discDia: num(v, 'discDia', 25.4),
    discHoles: Math.max(0, Math.round(num(v, 'discHoles', 4))),
    discHoleDia: num(v, 'discHoleDia', 3.2),
    bridgeLength: num(v, 'bridgeLength', 20),
  };
}

function validateLBracket(d: LBracketDims): string[] {
  const errs: string[] = [];
  if (d.thickness * 2 >= d.legA || d.thickness * 2 >= d.legB) {
    errs.push('Leg A and Leg B lengths must be more than twice the wall thickness.');
  }
  if (d.holeDia >= d.width - 2) {
    errs.push('Hole diameter must leave at least 1 mm margin on each side of bracket width.');
  }
  const minHoleX = d.thickness + d.holeDia * 0.6;
  if (d.legAHoles > 0) {
    const lastA = d.legA - d.holeEdgeOffset - (d.legAHoles - 1) * d.holeSpacing;
    if (d.holeEdgeOffset <= d.holeDia * 0.5 || lastA < minHoleX) {
      errs.push(
        'Leg A holes extend outside Leg A clear span; reduce hole count, spacing, or offset.',
      );
    }
  }
  if (d.legBHoles > 0) {
    const lastB = d.legB - d.holeEdgeOffset - (d.legBHoles - 1) * d.holeSpacing;
    if (d.holeEdgeOffset <= d.holeDia * 0.5 || lastB < minHoleX) {
      errs.push(
        'Leg B holes extend outside Leg B clear span; reduce hole count, spacing, or offset.',
      );
    }
  }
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
      x: r3(d.legA - d.holeEdgeOffset - i * d.holeSpacing),
      y: r3(-d.width / 2),
      d: d.holeDia,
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
      x: r3(d.legB - d.holeEdgeOffset - i * d.holeSpacing),
      y: r3(d.width / 2),
      d: d.holeDia,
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

/** Builds a parametric L-bracket with holes, optional corner gusset, and optional bridged/joined disc. */
export function buildLBracketPlan(values: ParametricValues, meta: PlanMeta): ParametricPlanResult {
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

  const totalHoles = d.legAHoles + d.legBHoles + (d.mountingDisc ? d.discHoles : 0);
  const warnings: string[] = [];
  if ((d.legAHoles >= 2 || d.legBHoles >= 2) && d.holeSpacing < d.holeDia) {
    warnings.push(
      `Hole spacing (${String(r3(d.holeSpacing))} mm) is smaller than hole diameter (${String(r3(d.holeDia))} mm); adjacent holes will overlap.`,
    );
  }
  if (d.legA > 256 || d.legB > 256) {
    warnings.push('Bracket exceeds 256 × 256 mm build plate.');
  }
  return {
    valid: true,
    errors: [],
    warnings,
    summaryLines: [
      `L-Bracket: ${String(r3(d.legA))} × ${String(r3(d.legB))} × ${String(r3(d.width))} mm (wall ${String(r3(t))} mm)`,
      `${String(totalHoles)} mounting hole(s) · Gusset ${d.cornerGusset ? 'ON' : 'OFF'} · Disc ${d.mountingDisc ? `ON (${d.discJoinMode})` : 'OFF'} · 1 body`,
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
