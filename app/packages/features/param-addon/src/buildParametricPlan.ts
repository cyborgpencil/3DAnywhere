import {
  createId,
  type ApplyParametricObjectInput,
  type DisplayUnit,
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
import { buildCaseWithInserts } from './caseWithInsertsPlan';
import { buildClampsPlan } from './clampsPlan';
import { buildClipPlan } from './clipPlan';
import { buildHoseConnectorPlan } from './hoseConnectorPlan';
import { buildVevorHoseAdapterPlan } from './vevorHoseAdapterPlan';
import { buildTophatBracketPlan } from './tophatBracketPlan';
import { buildLBracketPlan } from './lBracketPlan';
import { buildOrganizerBinPlan } from './organizerBinPlan';
import { buildParametricEnclosurePlan } from './enclosure/enclosurePlan';
import type { EnclosureEvaluation } from './enclosure/enclosureTypes';
import { buildRuggedBox } from './ruggedBoxPlan';
import { buildTrackSlidesPlan } from './trackSlidesPlan';
import { buildTTrackPlan } from './tTrackPlan';
import { buildTTrackInsertPlan } from './tTrackInsertPlan';
import { buildHookPlan } from './hookPlan';
import { buildGripCylinderPlan } from './gripCylinderPlan';
import { buildRuggedJarPlan } from './ruggedJarPlan';
import { buildBearingPlan } from './bearingPlan';
import { buildGearPlan } from './gearPlan';
import { evaluateParamExpr } from './paramExpr';

const round3 = (n: number): number => Math.round(n * 1000) / 1000;

export type ParametricPlanResult = {
  readonly valid: boolean;
  readonly errors: readonly string[];
  readonly warnings: readonly string[];
  readonly summaryLines: readonly string[];
  readonly input: ApplyParametricObjectInput | null;
  readonly enclosure?: EnclosureEvaluation | undefined;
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

function resolveBoltDefinitionValues(
  definition: ParametricObjectDefinition,
  resolved: Record<string, number | string | boolean>,
): Record<string, number | string | boolean> {
  if (typeof resolved.partMode === 'string') return resolved;
  const fieldKeys = new Set(definition.fields.map((f) => f.key));
  if (definition.id === 'bolt' || (fieldKeys.has('headStyle') && !fieldKeys.has('nutStyle'))) {
    return { ...resolved, partMode: 'bolt-only' };
  }
  if (definition.id === 'nut' || (fieldKeys.has('nutStyle') && !fieldKeys.has('headStyle'))) {
    return { ...resolved, partMode: 'nut-only' };
  }
  return resolved;
}

/** Validates parameters and builds deterministic planes/sketches/features for an instance. */
export function buildParametricPlan(
  definition: ParametricObjectDefinition,
  rawValues: ParametricValues,
  options: {
    readonly instanceId?: NodeId | undefined;
    readonly componentId: NodeId;
    readonly idGen?: IdGenerator | undefined;
    readonly displayUnit?: DisplayUnit | undefined;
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
  if (definition.generator === 'organizer-bin') return buildOrganizerBinPlan(resolved, meta);
  if (definition.generator === 'rugged-box') return buildRuggedBox(resolved, meta);
  if (definition.generator === 'bolt') {
    return buildBoltPlan(
      resolveBoltDefinitionValues(definition, resolved),
      meta,
      options.displayUnit,
    );
  }
  if (definition.generator === 'l-bracket') {
    return buildLBracketPlan(resolved, meta, options.displayUnit);
  }
  if (definition.generator === 'hose-connector') return buildHoseConnectorPlan(resolved, meta);
  if (definition.generator === 'vevor-hose-adapter-6in') {
    return buildVevorHoseAdapterPlan(resolved, meta, options.displayUnit);
  }
  if (definition.generator === 'tophat-bracket') {
    return buildTophatBracketPlan(resolved, meta, options.displayUnit);
  }
  if (definition.generator === 'clamp') return buildClampsPlan(resolved, meta);
  if (definition.generator === 'track-slide') return buildTrackSlidesPlan(resolved, meta);
  if (definition.generator === 't-track') {
    return buildTTrackPlan(resolved, meta, options.displayUnit);
  }
  if (definition.generator === 't-track-insert') {
    return buildTTrackInsertPlan(resolved, meta, options.displayUnit);
  }
  if (definition.generator === 'clip') return buildClipPlan(resolved, meta);
  if (definition.generator === 'hook') return buildHookPlan(resolved, meta, options.displayUnit);
  if (definition.generator === 'grip-cylinder') {
    return buildGripCylinderPlan(resolved, meta, options.displayUnit);
  }
  if (definition.generator === 'rugged-jar') {
    return buildRuggedJarPlan(resolved, meta, options.displayUnit);
  }
  if (definition.generator === 'bearing') {
    return buildBearingPlan(resolved, meta, options.displayUnit);
  }
  if (definition.generator === 'gear') {
    return buildGearPlan(resolved, meta, options.displayUnit);
  }
  if (definition.generator === 'parametric-enclosure') {
    return buildParametricEnclosurePlan(resolved, meta);
  }
  return buildDeclarative(definition, v, meta);
}
