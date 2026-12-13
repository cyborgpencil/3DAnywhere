import {
  DEFAULT_MAX_POINTER_TRACE_EVENTS,
  summarizePointerTrace,
  trimPointerTraceEvents,
  type PointerTraceEvent,
  type PointerTraceSummary,
  type SpikeDeviceInfo,
} from '@3da/input';
import type { SpikeInitResult, SpikeStepRoundTripResult } from '@3da/kernel';
import type { PlanegcsSpikeResult } from '@3da/sketch';
import type { WasmFeatureReport } from './wasmProbe';

export const PHASE0_LIMITS = {
  coldStartMaxMs: 3000,
  rebuildMedianMaxMs: 1000,
  memoryMaxMiB: 300,
  stepRelativeTolerance: 1e-3,
  requiredRebuildRuns: 10,
  maxPointerEvents: DEFAULT_MAX_POINTER_TRACE_EVENTS,
} as const;

export type TimingStats = {
  readonly minMs: number;
  readonly medianMs: number;
  readonly maxMs: number;
};

export type RebuildRunRecord = {
  readonly runIndex: number;
  readonly ms: number;
  readonly volumeMm3: number;
  readonly ok: boolean;
  readonly error?: string | undefined;
};

export type SpikeMemoryMeasurement = {
  readonly method: 'measureUserAgentSpecificMemory' | 'wasm-heap';
  readonly measuredBytes: number;
  readonly measuredMiB: number;
  readonly wasmHeapBytes: number;
  readonly wasmHeapMiB: number;
};

export type SpikeBenchmarkRun = {
  readonly coldStart: SpikeInitResult;
  readonly warmStart: SpikeInitResult;
  readonly rebuildRuns: readonly RebuildRunRecord[];
  readonly rebuildStats: TimingStats;
  readonly memory: SpikeMemoryMeasurement;
  readonly stepRoundTrip: SpikeStepRoundTripResult;
  readonly planegcs: PlanegcsSpikeResult;
};

export type GateId = 'cold-start' | 'rebuild-10' | 'worker-memory' | 'step-round-trip' | 'no-crash';

export type GateEvaluation = {
  readonly id: GateId;
  readonly label: string;
  readonly status: 'PASS' | 'FAIL';
  readonly actualText: string;
  readonly limitText: string;
};

export type Phase0GateReport = {
  readonly overallPassed: boolean;
  readonly gates: readonly GateEvaluation[];
};

export type SpikeResultPayload = {
  readonly schemaVersion: 1;
  readonly generatedAt: string;
  readonly kernelCandidate: string;
  readonly solverCandidate: string;
  readonly deviceInfo: SpikeDeviceInfo;
  readonly wasmFeatures: WasmFeatureReport;
  readonly benchmark: SpikeBenchmarkRun | null;
  readonly gates: Phase0GateReport | null;
  readonly pointerTrace: {
    readonly summary: PointerTraceSummary;
    readonly events: readonly PointerTraceEvent[];
  };
};

/**
 * Computes min, median, and max from a list of positive durations in ms.
 */
export function computeTimingStats(values: readonly number[]): TimingStats {
  if (values.length === 0) {
    return { minMs: 0, medianMs: 0, maxMs: 0 };
  }
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const medianMs =
    sorted.length % 2 === 1
      ? (sorted[mid] ?? 0)
      : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
  return {
    minMs: sorted[0] ?? 0,
    medianMs,
    maxMs: sorted[sorted.length - 1] ?? 0,
  };
}

function roundMs(value: number): string {
  return `${value.toFixed(1)} ms`;
}

/**
 * Evaluates all five Phase 0 spike gates from a completed benchmark run.
 */
export function evaluatePhase0Gates(benchmark: SpikeBenchmarkRun): Phase0GateReport {
  const coldOk = benchmark.coldStart.totalMs <= PHASE0_LIMITS.coldStartMaxMs;
  const rebuildOk =
    benchmark.rebuildRuns.length === PHASE0_LIMITS.requiredRebuildRuns &&
    benchmark.rebuildRuns.every((run) => run.ok) &&
    benchmark.rebuildStats.medianMs <= PHASE0_LIMITS.rebuildMedianMaxMs;
  const memoryOk = benchmark.memory.measuredMiB < PHASE0_LIMITS.memoryMaxMiB;
  const stepOk =
    Number.isFinite(benchmark.stepRoundTrip.relativeDifference) &&
    benchmark.stepRoundTrip.importedVolumeMm3 > 0 &&
    benchmark.stepRoundTrip.relativeDifference <= PHASE0_LIMITS.stepRelativeTolerance;
  const noCrashOk =
    benchmark.rebuildRuns.length === PHASE0_LIMITS.requiredRebuildRuns &&
    benchmark.rebuildRuns.every(
      (run) => run.ok && Number.isFinite(run.volumeMm3) && run.volumeMm3 > 0,
    );

  const gates: readonly GateEvaluation[] = [
    {
      id: 'cold-start',
      label: 'Cold start',
      status: coldOk ? 'PASS' : 'FAIL',
      actualText: roundMs(benchmark.coldStart.totalMs),
      limitText: `<= ${String(PHASE0_LIMITS.coldStartMaxMs)} ms`,
    },
    {
      id: 'rebuild-10',
      label: 'Ten-feature rebuild (median / max)',
      status: rebuildOk ? 'PASS' : 'FAIL',
      actualText: `${roundMs(benchmark.rebuildStats.medianMs)} / ${roundMs(benchmark.rebuildStats.maxMs)}`,
      limitText: `<= ${String(PHASE0_LIMITS.rebuildMedianMaxMs)} ms median`,
    },
    {
      id: 'worker-memory',
      label: 'Worker memory',
      status: memoryOk ? 'PASS' : 'FAIL',
      actualText: `${benchmark.memory.measuredMiB.toFixed(1)} MiB (${benchmark.memory.method})`,
      limitText: `< ${String(PHASE0_LIMITS.memoryMaxMiB)} MiB`,
    },
    {
      id: 'step-round-trip',
      label: 'STEP round-trip volume tolerance',
      status: stepOk ? 'PASS' : 'FAIL',
      actualText: `${(benchmark.stepRoundTrip.relativeDifference * 100).toExponential(2)}%`,
      limitText: `<= ${String(PHASE0_LIMITS.stepRelativeTolerance)} rel diff`,
    },
    {
      id: 'no-crash',
      label: 'No crash after repeated rebuilds',
      status: noCrashOk ? 'PASS' : 'FAIL',
      actualText: `${String(benchmark.rebuildRuns.filter((r) => r.ok).length)}/${String(PHASE0_LIMITS.requiredRebuildRuns)} valid`,
      limitText: `${String(PHASE0_LIMITS.requiredRebuildRuns)}/${String(PHASE0_LIMITS.requiredRebuildRuns)} valid`,
    },
  ];

  return {
    overallPassed: gates.every((gate) => gate.status === 'PASS'),
    gates,
  };
}

/**
 * Builds the serializable Phase 0 spike JSON payload, trimming pointer trace events
 * to at most 3000 while preserving total-count summary metadata.
 */
export function buildSpikeResultPayload(params: {
  readonly deviceInfo: SpikeDeviceInfo;
  readonly wasmFeatures: WasmFeatureReport;
  readonly benchmark: SpikeBenchmarkRun | null;
  readonly pointerEvents: readonly PointerTraceEvent[];
  readonly totalPointerEventsRecorded?: number;
  readonly generatedAt?: string;
}): SpikeResultPayload {
  const trimmedEvents = trimPointerTraceEvents(
    params.pointerEvents,
    PHASE0_LIMITS.maxPointerEvents,
  );
  const totalRecorded = params.totalPointerEventsRecorded ?? params.pointerEvents.length;
  const summary = summarizePointerTrace(trimmedEvents, totalRecorded);
  const gates = params.benchmark === null ? null : evaluatePhase0Gates(params.benchmark);

  return {
    schemaVersion: 1,
    generatedAt: params.generatedAt ?? new Date().toISOString(),
    kernelCandidate: 'replicad@1.2.1 + replicad-opencascadejs@1.2.1 (single-threaded)',
    solverCandidate: '@salusoft89/planegcs@1.3.0',
    deviceInfo: params.deviceInfo,
    wasmFeatures: params.wasmFeatures,
    benchmark: params.benchmark,
    gates,
    pointerTrace: {
      summary,
      events: trimmedEvents,
    },
  };
}
