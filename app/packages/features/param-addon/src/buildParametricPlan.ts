import {
  createId,
  type ApplyParametricObjectInput,
  type IdGenerator,
  type NodeId,
  type ParametricFeatureBuildSpec,
  type ParametricObjectDefinition,
  type ParametricPlaneBuildSpec,
  type ParametricRectBuildSpec,
  type ParametricSketchBuildSpec,
  type ParametricValues,
} from '@3da/core';
import { resolveDefinitionValues } from './builtinDefinitions';
import { buildBoltPlan } from './boltPlan';
import { buildRuggedBox } from './ruggedBoxPlan';
import { evaluateParamExpr } from './paramExpr';

const round2 = (n: number): number => Math.round(n * 100) / 100;
const round3 = (n: number): number => Math.round(n * 1000) / 1000;

export type ParametricPlanResult = {
  readonly valid: boolean;
  readonly errors: readonly string[];
  readonly warnings: readonly string[];
  readonly summaryLines: readonly string[];
  readonly input: ApplyParametricObjectInput | null;
};

function numericVars(
  values: Readonly<Record<string, number | string | boolean>>,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(values)) {
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
  }
  return out;
}

function makeGridRects(
  box: ParametricRectBuildSpec,
  cols: number,
  rows: number,
  tOuter: number,
  tDiv: number,
): readonly ParametricRectBuildSpec[] {
  const cellW = (box.w - 2 * tOuter - (rows - 1) * tDiv) / rows;
  const cellH = (box.h - 2 * tOuter - (cols - 1) * tDiv) / cols;
  const rects: ParametricRectBuildSpec[] = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      rects.push({
        x: round3(box.x + tOuter + r * (cellW + tDiv)),
        y: round3(box.y + tOuter + c * (cellH + tDiv)),
        w: round3(cellW),
        h: round3(cellH),
      });
    }
  }
  return rects;
}

type BuiltStepSpec = {
  readonly sketchName: string;
  readonly featureName: string;
  readonly op: 'new' | 'add' | 'cut';
  readonly planeOffsetMm?: number | undefined;
  readonly planeName?: string | undefined;
  readonly distanceMm: number;
  readonly negative?: boolean | undefined;
  readonly rects: readonly ParametricRectBuildSpec[];
};

function assemblePlan(
  meta: {
    instanceId: NodeId;
    definitionId: string;
    name: string;
    componentId: NodeId;
    values: ParametricValues;
    idGen: IdGenerator;
  },
  steps: readonly BuiltStepSpec[],
): ApplyParametricObjectInput {
  const planes: ParametricPlaneBuildSpec[] = [];
  const sketches: ParametricSketchBuildSpec[] = [];
  const features: ParametricFeatureBuildSpec[] = [];
  for (const step of steps) {
    let planeId: NodeId | null = null;
    if (step.planeOffsetMm !== undefined && step.planeOffsetMm > 0) {
      planeId = meta.idGen();
      planes.push({
        id: planeId,
        name: step.planeName ?? `Param Plane ${String(planes.length + 1)}`,
        offsetMm: round3(step.planeOffsetMm),
      });
    }
    const sketchId = meta.idGen();
    sketches.push({ id: sketchId, name: step.sketchName, planeId, rects: step.rects });
    features.push({
      id: meta.idGen(),
      name: step.featureName,
      op: step.op,
      sketchId,
      distanceMm: round3(step.distanceMm),
      negative: step.negative,
    });
  }
  return {
    instanceId: meta.instanceId,
    definitionId: meta.definitionId,
    name: meta.name,
    componentId: meta.componentId,
    values: meta.values,
    updatedAt: Date.now(),
    planes,
    sketches,
    features,
  };
}

type CaseDims = {
  readonly L: number;
  readonly W: number;
  readonly H_base: number;
  readonly t_wall: number;
  readonly t_floor: number;
  readonly H_in: number;
  readonly cols: number;
  readonly rows: number;
  readonly t_div: number;
  readonly H_lid: number;
  readonly lid_top: number;
  readonly clearance: number;
  readonly W_in: number;
  readonly D_in: number;
  readonly cellW: number;
  readonly cellH: number;
};

function readCaseDims(v: Readonly<Record<string, number>>): CaseDims {
  const L = v.L ?? 110;
  const W = v.W ?? 76;
  const t_wall = v.t_wall ?? 2.4;
  const clearance = v.clearance ?? 0.5;
  const cols = Math.max(1, Math.round(v.cols ?? 2));
  const rows = Math.max(1, Math.round(v.rows ?? 2));
  const t_div = v.t_div ?? 2.0;
  const W_in = round2(L - 2 * t_wall - 2 * clearance);
  const D_in = round2(W - 2 * t_wall - 2 * clearance);
  return {
    L,
    W,
    H_base: v.H_base ?? 32,
    t_wall,
    t_floor: v.t_floor ?? 2.0,
    H_in: v.H_in ?? 26,
    cols,
    rows,
    t_div,
    H_lid: v.H_lid ?? 10,
    lid_top: v.lid_top ?? 2.2,
    clearance,
    W_in,
    D_in,
    cellW: (D_in - 2 * t_div - (rows - 1) * t_div) / rows,
    cellH: (W_in - 2 * t_div - (cols - 1) * t_div) / cols,
  };
}

function buildCaseBaseSteps(
  c: CaseDims,
  base: ParametricRectBuildSpec,
  cutW: number,
  cutH: number,
): BuiltStepSpec[] {
  const hingeW = Math.min(36, Math.max(12, round2(c.L * 0.3)));
  const latchW = Math.min(28, Math.max(10, round2(c.L * 0.24)));
  return [
    {
      sketchName: 'Case Base Outer',
      featureName: 'Case Base',
      op: 'new',
      distanceMm: c.H_base,
      rects: [base],
    },
    {
      sketchName: 'Case Base Lugs',
      featureName: 'Hinge & Latch',
      op: 'add',
      distanceMm: round2(c.H_base * 0.55),
      rects: [
        {
          x: round2(base.x + c.L / 2 - hingeW / 2),
          y: round2(base.y + c.W - 0.5),
          w: hingeW,
          h: 7.5,
        },
        { x: round2(base.x + c.L / 2 - latchW / 2), y: round2(base.y - 5.5), w: latchW, h: 6.0 },
      ],
    },
    {
      sketchName: 'Case Base Cavity',
      featureName: 'Base Cavity Cut',
      op: 'cut',
      planeOffsetMm: c.H_base,
      planeName: 'Case Base Top',
      distanceMm: round2(c.H_base - c.t_floor),
      negative: true,
      rects: [{ x: round2(base.x + c.t_wall), y: round2(base.y + c.t_wall), w: cutW, h: cutH }],
    },
  ];
}

function buildCaseTrayAndLidSteps(
  c: CaseDims,
  insert: ParametricRectBuildSpec,
  lid: ParametricRectBuildSpec,
  cutW: number,
  cutH: number,
): BuiltStepSpec[] {
  return [
    {
      sketchName: 'Insert Tray Outer',
      featureName: 'Insert Tray',
      op: 'new',
      distanceMm: c.H_in,
      rects: [insert],
    },
    {
      sketchName: 'Insert Pockets',
      featureName: 'Insert Pockets Cut',
      op: 'cut',
      planeOffsetMm: c.H_in,
      planeName: 'Insert Top',
      distanceMm: round2(c.H_in - c.t_floor),
      negative: true,
      rects: makeGridRects(insert, c.cols, c.rows, c.t_div, c.t_div),
    },
    {
      sketchName: 'Case Lid Outer',
      featureName: 'Case Lid',
      op: 'new',
      distanceMm: c.H_lid,
      rects: [lid],
    },
    {
      sketchName: 'Case Lid Rim',
      featureName: 'Lid Recess Cut',
      op: 'cut',
      planeOffsetMm: c.H_lid,
      planeName: 'Lid Top',
      distanceMm: round2(c.H_lid - c.lid_top),
      negative: true,
      rects: [{ x: round2(lid.x + c.t_wall), y: round2(lid.y + c.t_wall), w: cutW, h: cutH }],
    },
  ];
}

function buildCaseSteps(c: CaseDims): { steps: BuiltStepSpec[]; totalW: number; totalH: number } {
  const gap = 14;
  const totalW = round2(c.L + gap + c.D_in);
  const totalH = round2(Math.max(2 * c.W + gap, c.W_in));
  const ox = round2(-totalW / 2);
  const oy = round2(-totalH / 2);
  const base = { x: ox, y: oy, w: c.L, h: c.W };
  const lid = { x: ox, y: round2(oy + c.W + gap), w: c.L, h: c.W };
  const insert = { x: round2(ox + c.L + gap), y: oy, w: c.D_in, h: c.W_in };
  const cutW = round2(c.L - 2 * c.t_wall);
  const cutH = round2(c.W - 2 * c.t_wall);
  const steps = [
    ...buildCaseBaseSteps(c, base, cutW, cutH),
    ...buildCaseTrayAndLidSteps(c, insert, lid, cutW, cutH),
  ];
  return { steps, totalW, totalH };
}

function buildCaseWithInserts(
  v: Readonly<Record<string, number>>,
  meta: {
    instanceId: NodeId;
    definitionId: string;
    name: string;
    componentId: NodeId;
    values: ParametricValues;
    idGen: IdGenerator;
  },
): ParametricPlanResult {
  const c = readCaseDims(v);
  const errors: string[] = [];
  if (c.W_in < 10 || c.D_in < 10)
    errors.push('Wall and clearance leave too little room for the insert.');
  if (c.cellW < 3 || c.cellH < 3) errors.push('Insert compartments are narrower than 3 mm.');
  if (c.t_floor >= c.H_base || c.t_floor >= c.H_in)
    errors.push('Floor thickness must be less than base and insert heights.');
  if (c.lid_top >= c.H_lid) errors.push('Lid top thickness must be less than lid height.');
  if (errors.length > 0) {
    return { valid: false, errors, warnings: [], summaryLines: [], input: null };
  }

  const { steps, totalW, totalH } = buildCaseSteps(c);
  const warnings =
    totalW > 256 || totalH + 12 > 256
      ? [
          `Plate footprint ${String(totalW)} × ${String(round2(totalH + 6))} mm exceeds 256 × 256 mm build plate.`,
        ]
      : [];
  const summaryLines = [
    `Insert: ${String(c.W_in)} × ${String(c.D_in)} × ${String(c.H_in)} mm (${String(c.cols)}×${String(c.rows)}, ${String(round2(c.clearance))} mm clearance)`,
    `Plate footprint: ${String(totalW)} × ${String(round2(totalH + 6))} mm · 3 bodies`,
  ];
  return { valid: true, errors: [], warnings, summaryLines, input: assemblePlan(meta, steps) };
}

function buildOrganizerBin(
  v: Readonly<Record<string, number>>,
  meta: {
    instanceId: NodeId;
    definitionId: string;
    name: string;
    componentId: NodeId;
    values: ParametricValues;
    idGen: IdGenerator;
  },
): ParametricPlanResult {
  const L = v.L ?? 120;
  const W = v.W ?? 80;
  const H = v.H ?? 35;
  const t_wall = v.t_wall ?? 2.4;
  const t_floor = v.t_floor ?? 2.0;
  const cols = Math.max(1, Math.round(v.cols ?? 3));
  const rows = Math.max(1, Math.round(v.rows ?? 2));
  const t_div = v.t_div ?? 1.8;

  const cellW = (L - 2 * t_wall - (cols - 1) * t_div) / cols;
  const cellH = (W - 2 * t_wall - (rows - 1) * t_div) / rows;
  const errors: string[] = [];
  if (cellW < 3 || cellH < 3) errors.push('Divider compartments are narrower than 3 mm.');
  if (t_floor >= H) errors.push('Floor thickness must be less than bin height.');
  if (errors.length > 0)
    return { valid: false, errors, warnings: [], summaryLines: [], input: null };

  const outer: ParametricRectBuildSpec = { x: round2(-L / 2), y: round2(-W / 2), w: L, h: W };
  const pockets = makeGridRects(outer, rows, cols, t_wall, t_div);
  const steps: BuiltStepSpec[] = [
    {
      sketchName: 'Bin Outer',
      featureName: 'Organizer Bin',
      op: 'new',
      distanceMm: H,
      rects: [outer],
    },
    {
      sketchName: 'Bin Compartments',
      featureName: 'Bin Pockets Cut',
      op: 'cut',
      planeOffsetMm: H,
      planeName: 'Bin Top',
      distanceMm: round2(H - t_floor),
      negative: true,
      rects: pockets,
    },
  ];
  return {
    valid: true,
    errors: [],
    warnings: L > 256 || W > 256 ? ['Bin exceeds 256 × 256 mm build plate.'] : [],
    summaryLines: [
      `Bin: ${String(L)} × ${String(W)} × ${String(H)} mm (${String(cols)}×${String(rows)} grid, cell ${String(round2(cellW))} × ${String(round2(cellH))} mm)`,
    ],
    input: assemblePlan(meta, steps),
  };
}

function buildDeclarative(
  definition: ParametricObjectDefinition,
  v: Readonly<Record<string, number>>,
  meta: {
    instanceId: NodeId;
    definitionId: string;
    name: string;
    componentId: NodeId;
    values: ParametricValues;
    idGen: IdGenerator;
  },
): ParametricPlanResult {
  const ops = definition.ops ?? [];
  if (ops.length === 0) {
    return {
      valid: false,
      errors: ['Declarative definition has no operations.'],
      warnings: [],
      summaryLines: [],
      input: null,
    };
  }
  const steps: BuiltStepSpec[] = [];
  const errors: string[] = [];
  for (const opSpec of ops) {
    try {
      const planeOffsetMm = evaluateParamExpr(opSpec.planeOffsetExpr, v);
      const distanceMm = evaluateParamExpr(opSpec.depthExpr, v);
      if (distanceMm <= 0) {
        errors.push(`${opSpec.name}: depth must be positive.`);
        continue;
      }
      const rects = opSpec.rects.map((r) => {
        const w = evaluateParamExpr(r.wExpr, v);
        const h = evaluateParamExpr(r.hExpr, v);
        if (w <= 0 || h <= 0) throw new Error(`${opSpec.name}: width and height must be positive.`);
        return {
          x: round3(evaluateParamExpr(r.xExpr, v)),
          y: round3(evaluateParamExpr(r.yExpr, v)),
          w: round3(w),
          h: round3(h),
        };
      });
      steps.push({
        sketchName: `${opSpec.name} Sketch`,
        featureName: opSpec.name,
        op: opSpec.op,
        planeOffsetMm: planeOffsetMm > 0 ? planeOffsetMm : undefined,
        distanceMm,
        negative: opSpec.negative ?? opSpec.op === 'cut',
        rects,
      });
    } catch (err) {
      errors.push(err instanceof Error ? err.message : String(err));
    }
  }
  if (errors.length > 0)
    return { valid: false, errors, warnings: [], summaryLines: [], input: null };
  return {
    valid: true,
    errors: [],
    warnings: [],
    summaryLines: [`Custom template: ${String(steps.length)} parametric feature step(s)`],
    input: assemblePlan(meta, steps),
  };
}

/** Validates parameters and builds deterministic planes/sketches/features for an instance. */
export function buildParametricPlan(
  definition: ParametricObjectDefinition,
  rawValues: ParametricValues,
  options: {
    readonly instanceId?: NodeId | undefined;
    readonly componentId: NodeId;
    readonly idGen?: IdGenerator | undefined;
  },
): ParametricPlanResult {
  const idGen = options.idGen ?? createId;
  const resolved = resolveDefinitionValues(definition, rawValues);
  const v = numericVars(resolved);
  const meta = {
    instanceId: options.instanceId ?? idGen(),
    definitionId: definition.id,
    name: definition.name,
    componentId: options.componentId,
    values: resolved,
    idGen,
  };
  if (definition.generator === 'case-with-inserts') return buildCaseWithInserts(v, meta);
  if (definition.generator === 'organizer-bin') return buildOrganizerBin(v, meta);
  if (definition.generator === 'rugged-box') return buildRuggedBox(resolved, meta);
  if (definition.generator === 'bolt') return buildBoltPlan(resolved, meta);
  return buildDeclarative(definition, v, meta);
}
