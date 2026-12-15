import {
  type ApplyParametricObjectInput,
  type DisplayUnit,
  type IdGenerator,
  type NodeId,
  type ParametricValues,
} from '@3da/core';
import type { ParametricPlanResult } from './buildParametricPlan';
import { readGripPatternParams } from './gripPatternFields';
import { emitGripCylinderLoft, resolveGripPattern, validateGripPattern } from './gripPatternPlan';
import { formatParamLength } from './paramUnits';
import { RuggedPlanBuilder } from './ruggedBoxBuilder';

/** Builds the parametric plan for `Grip Pattern Cylinder`. */
export function buildGripCylinderPlan(
  v: Readonly<Record<string, number | string | boolean>>,
  meta: {
    readonly instanceId: NodeId;
    readonly definitionId: string;
    readonly name: string;
    readonly componentId: NodeId;
    readonly values: ParametricValues;
    readonly idGen: IdGenerator;
  },
  displayUnit: DisplayUnit = 'mm',
): ParametricPlanResult {
  const outerDiameterMm = typeof v.outerDiameter === 'number' ? v.outerDiameter : 56;
  const heightMm = typeof v.height === 'number' ? v.height : 39.25;
  const params = readGripPatternParams(v);
  const spec = resolveGripPattern(outerDiameterMm / 2, heightMm, params);
  const errors = validateGripPattern(spec);
  if (errors.length > 0) {
    return { valid: false, errors, warnings: [], summaryLines: [], input: null };
  }

  const b = new RuggedPlanBuilder(meta.idGen);
  const sectionsCount = emitGripCylinderLoft(b, {
    spec,
    bodyKey: 'grip-cylinder',
    featureName: `Grip Cylinder (${spec.tile.label})`,
  });

  const diaTxt = formatParamLength(outerDiameterMm, displayUnit, 2, 2);
  const hTxt = formatParamLength(heightMm, displayUnit, 2, 2);
  const depthTxt = formatParamLength(spec.depthMm, displayUnit, 2, 2);
  const summaryLines = [
    spec.tile.id === 'none'
      ? `Smooth cylinder ${diaTxt} × ${hTxt}`
      : `${spec.tile.label} (${spec.relief}) · ${diaTxt} × ${hTxt} · ${String(spec.countAround)}×${String(spec.rows)} tiles`,
    spec.tile.id === 'none'
      ? 'No grip relief applied'
      : `Depth ${depthTxt} · helix ${String(spec.helixAngleDeg)}° · ${String(sectionsCount)} stacked loft rings`,
  ];

  const input: ApplyParametricObjectInput = {
    instanceId: meta.instanceId,
    definitionId: meta.definitionId,
    name: meta.name,
    componentId: meta.componentId,
    values: meta.values,
    updatedAt: Date.now(),
    planes: b.planes,
    sketches: b.sketches,
    features: b.features,
  };

  return {
    valid: true,
    errors: [],
    warnings: [],
    summaryLines,
    input,
  };
}
