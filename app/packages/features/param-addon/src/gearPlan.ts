import type { DisplayUnit } from '@3da/core';
import type { ParametricPlanResult } from './buildParametricPlan';
import { computeGearGeometry, readGearDims, validateGearDims } from './gearInvolute';
import { readPairDims } from './gearPairFields';
import { buildGearPairPlan } from './gearPairPlan';
import { buildGearRackPlan } from './gearRackPlan';
import { emitGearSolidAt } from './gearSolidEmitter';
import { formatParamLength } from './paramUnits';
import { RuggedPlanBuilder, type PlanMeta } from './ruggedBoxBuilder';
import { r3 } from './ruggedBoxDims';
import { buildWormGearPlan } from './wormGearPlan';

export { computeGearTwistRad } from './gearSolidEmitter';

export function buildGearPlan(
  rawValues: Readonly<Record<string, number | string | boolean>>,
  meta: PlanMeta,
  displayUnit: DisplayUnit = 'mm',
): ParametricPlanResult {
  if (rawValues.gearType === 'worm') {
    return buildWormGearPlan(rawValues, meta, displayUnit);
  }
  const dims = readGearDims(rawValues);
  if (dims.gearType === 'rack') {
    return buildGearRackPlan(dims, meta, displayUnit);
  }
  const geo = computeGearGeometry(dims);
  const pair = readPairDims(meta.values);
  if (pair.pairEnabled) {
    return buildGearPairPlan(dims, geo, meta, displayUnit);
  }

  const { errors, warnings } = validateGearDims(geo);
  if (errors.length > 0) {
    return { valid: false, errors, warnings, summaryLines: [], input: null };
  }
  const b = new RuggedPlanBuilder(meta.idGen);
  emitGearSolidAt(b, geo, { body: 'gear', cx: 0, cy: 0, baseRotRad: 0, labelPrefix: 'Gear' });

  const u = displayUnit;
  const boreDesc =
    dims.boreType === 'd-flat'
      ? `${formatParamLength(dims.boreDia, u, 1)} D-flat (${formatParamLength(dims.dFlatDepth, u, 2)})`
      : dims.boreType === 'keyway'
        ? `${formatParamLength(dims.boreDia, u, 1)} Keyway (${formatParamLength(dims.keywayWidth, u, 1)} x ${formatParamLength(dims.keywayDepth, u, 1)})`
        : dims.boreType === 'hex'
          ? `${formatParamLength(dims.boreDia, u, 1)} Hex`
          : `${formatParamLength(dims.boreDia, u, 1)} Round`;
  const extras = [
    dims.hubEnabled
      ? `Hub ${formatParamLength(dims.hubDia, u, 1)} x ${formatParamLength(dims.hubLength, u, 1)}`
      : null,
    dims.lighteningHoles > 0 ? `${String(dims.lighteningHoles)} web holes` : null,
    dims.toothChamfer > 0.01 ? `${formatParamLength(dims.toothChamfer, u, 2)} chamfer` : null,
  ]
    .filter((item): item is string => item !== null)
    .join(' · ');

  const typeLine =
    dims.gearType === 'spur'
      ? `Spur · m ${String(r3(geo.moduleMm))} · ${String(dims.teeth)}T · PA ${String(dims.pressureAngleDeg)}° · Face ${formatParamLength(dims.faceWidth, u, 1)}`
      : `${dims.gearType === 'herringbone' ? 'Herringbone' : 'Helical'} ${String(dims.helixAngleDeg)}° ${dims.helixHand === 'left' ? 'LH' : 'RH'} · mn ${String(r3(geo.normalModuleMm))} (mt ${String(r3(geo.transverseModuleMm))}) · ${String(dims.teeth)}T · Face ${formatParamLength(dims.faceWidth, u, 1)}`;

  return {
    valid: true,
    errors: [],
    warnings,
    summaryLines: [
      typeLine,
      `Pitch Ø ${formatParamLength(geo.pitchDia, u, 2)} · Outside Ø ${formatParamLength(geo.outsideDia, u, 2)} · Root Ø ${formatParamLength(geo.rootDia, u, 2)} · Base Ø ${formatParamLength(geo.baseDia, u, 2)}`,
      `Ease backlash ${formatParamLength(dims.easeBacklash, u, 2)} · Bore: ${boreDesc}${extras ? ` · ${extras}` : ''} · 1 watertight solid · Lay flat`,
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
