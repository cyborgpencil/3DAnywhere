import type { DisplayUnit } from '@3da/core';
import type { ParametricPlanResult } from './buildParametricPlan';
import {
  computeGearGeometry,
  isHelicalGearType,
  validateGearDims,
  type GearDims,
  type GearGeometry,
} from './gearInvolute';
import {
  computePairCenterDistance,
  formatPairRatio,
  readPairDims,
  resolveMateHand,
} from './gearPairFields';
import { emitGearSolidAt } from './gearSolidEmitter';
import { formatParamLength } from './paramUnits';
import { RuggedPlanBuilder, type PlanMeta } from './ruggedBoxBuilder';
import { r3 } from './ruggedBoxDims';

function emitPairMountingPlate(
  b: RuggedPlanBuilder,
  centerMm: number,
  boreDia: number,
  easeBacklash: number,
  thicknessMm: number,
): void {
  const plateClearance = Math.max(0.3, easeBacklash);
  const plateMargin = Math.max(4, boreDia * 0.6);
  const xStart = -r3(boreDia / 2 + plateMargin);
  const plateW = r3(centerMm + boreDia + plateMargin * 2);
  const plateH = r3(Math.max(14, boreDia + plateMargin * 2));
  const plateY = -r3(plateH * 0.5);
  const plateR = r3(Math.min(6, plateH * 0.35));

  const topPlane = b.plane('XY', -r3(plateClearance), 'Pair Mounting Plate Top');
  b.step({
    body: 'gear-plate',
    name: 'Shaft Mounting Plate',
    op: 'new',
    base: 'XY',
    planeId: topPlane,
    distance: r3(thicknessMm),
    direction: 'negative',
    roundedRects: [{ x: xStart, y: plateY, w: plateW, h: plateH, r: plateR }],
  });

  const holePlane = b.plane('XY', r3(-plateClearance + 0.5), 'Pair Plate Bore Cut Plane');
  b.step({
    body: 'gear-plate',
    name: 'Shaft Plate Bores',
    op: 'cut',
    base: 'XY',
    planeId: holePlane,
    distance: r3(thicknessMm + 1),
    direction: 'negative',
    circles: [
      { x: 0, y: 0, d: boreDia },
      { x: r3(centerMm), y: 0, d: boreDia },
    ],
  });
}

export function buildGearPairPlan(
  dims: GearDims,
  geo1: GearGeometry,
  meta: PlanMeta,
  displayUnit: DisplayUnit,
): ParametricPlanResult {
  const pair = readPairDims(meta.values);
  const mateHand = resolveMateHand(dims);
  const dims2: GearDims = {
    ...dims,
    sizeMode: 'module',
    module: geo1.normalModuleMm,
    teeth: pair.pairTeeth2,
    pitchDia: r3(geo1.transverseModuleMm * pair.pairTeeth2),
    helixHand: mateHand,
  };
  const geo2 = computeGearGeometry(dims2);
  const check1 = validateGearDims(geo1);
  const check2 = validateGearDims(geo2);
  const errors = [...check1.errors, ...check2.errors];
  if (pair.pairIncludePlate && (pair.pairPlateThickness < 2 || pair.pairPlateThickness > 20)) {
    errors.push('Plate thickness must be between 2 and 20 mm.');
  }
  const warnings = Array.from(new Set([...check1.warnings, ...check2.warnings]));
  if (errors.length > 0) {
    return { valid: false, errors, warnings, summaryLines: [], input: null };
  }

  const { nominalMm, centerMm } = computePairCenterDistance(
    geo1.transverseModuleMm,
    dims.teeth,
    pair.pairTeeth2,
    dims.easeBacklash,
  );
  const rot2 = pair.pairTeeth2 % 2 === 0 ? Math.PI / pair.pairTeeth2 : 0;

  const b = new RuggedPlanBuilder(meta.idGen);
  emitGearSolidAt(b, geo1, { body: 'gear-1', cx: 0, cy: 0, baseRotRad: 0, labelPrefix: 'Gear 1' });
  emitGearSolidAt(b, geo2, {
    body: 'gear-2',
    cx: r3(centerMm),
    cy: 0,
    baseRotRad: rot2,
    labelPrefix: 'Gear 2',
  });
  if (pair.pairIncludePlate) {
    emitPairMountingPlate(b, centerMm, dims.boreDia, dims.easeBacklash, pair.pairPlateThickness);
  }

  const u = displayUnit;
  const bodyCount = pair.pairIncludePlate ? 3 : 2;
  const handNote = isHelicalGearType(dims.gearType)
    ? ` · Mirrored ${dims.helixHand === 'left' ? 'LH+RH' : 'RH+LH'} ${String(dims.helixAngleDeg)}°`
    : '';
  const plateNote = pair.pairIncludePlate ? ' + Shaft plate' : '';
  return {
    valid: true,
    errors: [],
    warnings,
    summaryLines: [
      `Mating Pair · ${String(dims.teeth)}T : ${String(pair.pairTeeth2)}T · Ratio ${formatPairRatio(dims.teeth, pair.pairTeeth2)}${handNote}`,
      `Center ${formatParamLength(centerMm, u, 2)} (nom ${formatParamLength(nominalMm, u, 2)} + ${formatParamLength(dims.easeBacklash, u, 2)} ease) · mt ${String(r3(geo1.transverseModuleMm))} · Face ${formatParamLength(dims.faceWidth, u, 1)}`,
      `OD1 ${formatParamLength(geo1.outsideDia, u, 2)} · OD2 ${formatParamLength(geo2.outsideDia, u, 2)} · ${String(bodyCount)} watertight solids${plateNote} · Lay flat`,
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
