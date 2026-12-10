import {
  generateParallelFinishing,
  generateWaterlineFinishing,
  type CamToolpathResult,
  type FinishingToolpathInput,
} from './dropCutter';
import { generateContour3d, generatePocketRoughing, type RoughingToolpathInput } from './roughing';
import {
  generateDrillingToolpath,
  type DrillingToolpathInput,
  type DrillingToolpathResult,
} from './drilling';
import {
  simulateStockRemoval,
  type StockSimulationInput,
  type StockSimulationResult,
} from './stockSim';
import type { Cam25dInput } from './cam25dOps';
import { generateCam25dToolpath } from './cam25dPocketVcarve';
import { segmentsToToolpathIr, type CamToolpathIR } from './toolpathIr';

export type CamEngineHooks = {
  readonly isCancelled: () => boolean;
  readonly onProgress: (done: number, total: number) => void;
};

/** Swappable compute-engine contract (ADR 0003: pure TS today, drop-in WASM later). */
export interface CamComputeEngine {
  readonly engineId: string;
  readonly version: string;
  computeFinishing(input: FinishingToolpathInput, hooks?: CamEngineHooks): CamToolpathResult;
  computeRoughing(input: RoughingToolpathInput, hooks?: CamEngineHooks): CamToolpathResult;
  computeContour(input: RoughingToolpathInput, hooks?: CamEngineHooks): CamToolpathResult;
  computeDrilling(input: DrillingToolpathInput): DrillingToolpathResult;
  compute25d(input: Cam25dInput, hooks?: CamEngineHooks): CamToolpathResult;
  simulateStock(input: StockSimulationInput): StockSimulationResult;
  toToolpathIr(
    result: CamToolpathResult,
    meta: {
      readonly toolId: string;
      readonly operationId: string;
      readonly setupId?: string | undefined;
      readonly feedMmMin: number;
      readonly plungeMmMin: number;
    },
  ): CamToolpathIR;
}

/** Creates the default pure-TypeScript `CamComputeEngine` implementation. */
export function createDefaultTsCamEngine(): CamComputeEngine {
  return {
    engineId: 'ts-pure',
    version: '1.0.0',
    computeFinishing(input, hooks) {
      return input.kind === 'waterline-finishing'
        ? generateWaterlineFinishing(input, hooks)
        : generateParallelFinishing(input, hooks);
    },
    computeRoughing(input, hooks) {
      return generatePocketRoughing(input, hooks);
    },
    computeContour(input, hooks) {
      return generateContour3d(input, hooks);
    },
    computeDrilling(input) {
      return generateDrillingToolpath(input);
    },
    compute25d(input, hooks) {
      return generateCam25dToolpath(input, hooks);
    },
    simulateStock(input) {
      return simulateStockRemoval(input);
    },
    toToolpathIr(result, meta) {
      return segmentsToToolpathIr(result.segments, {
        ...meta,
        passCount: result.passCount,
      });
    },
  };
}
