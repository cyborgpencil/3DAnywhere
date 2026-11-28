import { createOcctWorkerKernel, type OcctWorkerKernel } from '@3da/kernel';
import { runPlanegcsSpike } from '@3da/sketch';
import {
  PHASE0_LIMITS,
  computeTimingStats,
  type RebuildRunRecord,
  type SpikeBenchmarkRun,
  type SpikeMemoryMeasurement,
} from './gates';

type PerformanceWithUaMemory = Performance & {
  measureUserAgentSpecificMemory?: () => Promise<{ readonly bytes: number }>;
};

async function tryMeasureUaSpecificMemory(): Promise<number | null> {
  if (!globalThis.crossOriginIsolated) {
    return null;
  }
  const perf = globalThis.performance as PerformanceWithUaMemory;
  if (typeof perf.measureUserAgentSpecificMemory !== 'function') {
    return null;
  }
  try {
    const timeout = new Promise<null>((resolve) => {
      setTimeout(() => {
        resolve(null);
      }, 5000);
    });
    const measurement = await Promise.race([perf.measureUserAgentSpecificMemory(), timeout]);
    if (measurement !== null && Number.isFinite(measurement.bytes) && measurement.bytes > 0) {
      return measurement.bytes;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Measures worker memory via `performance.measureUserAgentSpecificMemory()` when
 * cross-origin isolated, falling back to the worker's WASM heap buffer size while
 * always also reporting WASM heap bytes.
 */
export async function measureSpikeMemory(
  worker: OcctWorkerKernel,
): Promise<SpikeMemoryMeasurement> {
  const wasmMem = await worker.memory();
  const uaBytes = await tryMeasureUaSpecificMemory();

  if (uaBytes !== null) {
    return {
      method: 'measureUserAgentSpecificMemory',
      measuredBytes: uaBytes,
      measuredMiB: uaBytes / (1024 * 1024),
      wasmHeapBytes: wasmMem.wasmHeapBytes,
      wasmHeapMiB: wasmMem.wasmHeapMiB,
    };
  }

  return {
    method: 'wasm-heap',
    measuredBytes: wasmMem.wasmHeapBytes,
    measuredMiB: wasmMem.wasmHeapMiB,
    wasmHeapBytes: wasmMem.wasmHeapBytes,
    wasmHeapMiB: wasmMem.wasmHeapMiB,
  };
}

async function runTenRebuildIterations(
  worker: OcctWorkerKernel,
  onProgress?: (stage: string) => void,
): Promise<readonly RebuildRunRecord[]> {
  const runs: RebuildRunRecord[] = [];
  for (let index = 1; index <= PHASE0_LIMITS.requiredRebuildRuns; index += 1) {
    onProgress?.(
      `Running 10-feature rebuild (${String(index)}/${String(PHASE0_LIMITS.requiredRebuildRuns)})...`,
    );
    try {
      const result = await worker.rebuild10();
      const valid = Number.isFinite(result.volumeMm3) && result.volumeMm3 > 0;
      runs.push({
        runIndex: index,
        ms: result.ms,
        volumeMm3: result.volumeMm3,
        ok: valid,
        error: valid ? undefined : `Invalid volume ${String(result.volumeMm3)}`,
      });
    } catch (error: unknown) {
      runs.push({
        runIndex: index,
        ms: 0,
        volumeMm3: 0,
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return runs;
}

/**
 * Executes the full Phase 0 spike benchmark: cold start, warm start, 10x 10-feature
 * rebuild, memory measurement, STEP round-trip, and planegcs solve.
 */
export async function runAllSpikeBenchmarks(
  onProgress?: (stage: string) => void,
): Promise<SpikeBenchmarkRun> {
  onProgress?.('Cold start: initializing first OCCT worker...');
  const coldWorker = createOcctWorkerKernel();
  let coldStart;
  try {
    coldStart = await coldWorker.init();
  } finally {
    coldWorker.terminate();
  }

  onProgress?.('Warm start: initializing second OCCT worker...');
  const warmWorker = createOcctWorkerKernel();
  try {
    const warmStart = await warmWorker.init();
    const rebuildRuns = await runTenRebuildIterations(warmWorker, onProgress);
    const rebuildStats = computeTimingStats(
      rebuildRuns.filter((run) => run.ok).map((run) => run.ms),
    );

    onProgress?.('Measuring memory...');
    const memory = await measureSpikeMemory(warmWorker);

    onProgress?.('Running STEP round-trip...');
    const stepRoundTrip = await warmWorker.stepRoundTrip();

    onProgress?.('Running planegcs sketch solve...');
    const planegcs = await runPlanegcsSpike();

    return {
      coldStart,
      warmStart,
      rebuildRuns,
      rebuildStats,
      memory,
      stepRoundTrip,
      planegcs,
    };
  } finally {
    warmWorker.terminate();
  }
}
