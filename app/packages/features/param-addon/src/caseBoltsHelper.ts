import type { ApplyParametricObjectInput, IdGenerator, ParametricValues } from '@3da/core';
import { emitBoltSolid, emitNutSolid } from './boltEmitter';
import { resolveBoltSpec } from './boltTables';
import type { ParametricPlanResult } from './buildParametricPlan';
import { RuggedPlanBuilder } from './ruggedBoxBuilder';

const round2 = (n: number): number => Math.round(n * 100) / 100;

function emitHardwarePair(
  fb: RuggedPlanBuilder,
  spec: ReturnType<typeof resolveBoltSpec>,
  u: number,
  v: number,
  key: string,
  prefix: string,
): void {
  emitBoltSolid(fb, spec, {
    base: 'XY',
    originOffsetMm: 0,
    u,
    v,
    direction: 'positive',
    bodyKey: `${key}-bolt`,
    namePrefix: `${prefix} Bolt`,
    skipPartialThread: true,
  });
  emitNutSolid(fb, spec, {
    base: 'XY',
    originOffsetMm: 0,
    u: u + spec.head.headD + 4,
    v,
    direction: 'positive',
    bodyKey: `${key}-nut`,
    namePrefix: prefix,
  });
}

/** Appends hinge and latch bolts + hex nuts from the shared Nuts & Bolts generator onto a Case with Inserts plan. */
export function emitCaseHardwareBolts(
  dims: { readonly L: number; readonly W: number },
  totalW: number,
  totalH: number,
  meta: { readonly values: ParametricValues; readonly idGen: IdGenerator },
  baseInput: ApplyParametricObjectInput,
  summary0: string,
  extraBodiesCount = 0,
): ParametricPlanResult {
  const boltSize = typeof meta.values.boltSize === 'string' ? meta.values.boltSize : 'M3';
  const hingeLen = Math.max(12, Math.min(40, Math.round(Math.min(36, Math.max(12, dims.L * 0.3)))));
  const latchLen = Math.max(
    12,
    Math.min(35, Math.round(Math.min(28, Math.max(10, dims.L * 0.24)))),
  );
  const mkSpec = (len: number) =>
    resolveBoltSpec({
      system: 'metric',
      metricSize: boltSize,
      headStyle: 'shcs',
      lengthMode: 'custom',
      customLengthMm: len,
      partMode: 'bolt-and-nut',
      nutStyle: 'hex',
      nutClearanceMm: 0.2,
    });
  const specH = mkSpec(hingeLen);
  const specL = mkSpec(latchLen);
  const fb = new RuggedPlanBuilder(meta.idGen);
  const bx = round2(-totalW / 2 + dims.L + 14) + 8;
  const by = round2(-totalH / 2 + dims.W + 14 + specH.head.headD);
  emitHardwarePair(fb, specH, bx, by, 'case-hinge', 'Case Hinge');
  emitHardwarePair(fb, specL, bx, by + specH.head.headD + 8, 'case-latch', 'Case Latch');
  const totalBodies = 7 + extraBodiesCount;
  return {
    valid: true,
    errors: [],
    warnings: [],
    summaryLines: [
      summary0,
      `Plate footprint: ${String(totalW)} × ${String(round2(totalH + 6))} mm · ${String(totalBodies)} bodies (Case + 2× ${boltSize} bolts & hex nuts)`,
    ],
    input: {
      ...baseInput,
      planes: [...baseInput.planes, ...fb.planes],
      sketches: [...baseInput.sketches, ...fb.sketches],
      features: [...baseInput.features, ...fb.features],
    },
  };
}
