import type { SpikeBenchmarkRun } from './gates';

export type BenchmarkDetailsProps = {
  readonly benchmark: SpikeBenchmarkRun | null;
};

function fmtMs(value: number): string {
  return `${value.toFixed(1)} ms`;
}

export function BenchmarkDetails({ benchmark }: BenchmarkDetailsProps) {
  if (benchmark === null) {
    return null;
  }

  const { coldStart, warmStart, rebuildStats, memory, stepRoundTrip, planegcs } = benchmark;

  return (
    <section className="spike-card" data-testid="spike-metrics">
      <h2>Measured timings &amp; kernel numbers</h2>
      <dl className="spike-dl">
        <div className="spike-dl-row">
          <dt>Cold start (total / fetch / compile / init)</dt>
          <dd>
            {fmtMs(coldStart.totalMs)} ({fmtMs(coldStart.fetchMs)} / {fmtMs(coldStart.compileMs)} /{' '}
            {fmtMs(coldStart.initMs)}) · {(coldStart.wasmBytes / (1024 * 1024)).toFixed(2)} MiB WASM
          </dd>
        </div>
        <div className="spike-dl-row">
          <dt>Warm start (total / fetch / compile / init)</dt>
          <dd>
            {fmtMs(warmStart.totalMs)} ({fmtMs(warmStart.fetchMs)} / {fmtMs(warmStart.compileMs)} /{' '}
            {fmtMs(warmStart.initMs)})
          </dd>
        </div>
        <div className="spike-dl-row">
          <dt>10-feature rebuild (min / median / max)</dt>
          <dd>
            {fmtMs(rebuildStats.minMs)} / {fmtMs(rebuildStats.medianMs)} /{' '}
            {fmtMs(rebuildStats.maxMs)}
          </dd>
        </div>
        <div className="spike-dl-row">
          <dt>Memory ({memory.method})</dt>
          <dd>
            {memory.measuredMiB.toFixed(1)} MiB · WASM heap: {memory.wasmHeapMiB.toFixed(1)} MiB
          </dd>
        </div>
        <div className="spike-dl-row">
          <dt>STEP round-trip</dt>
          <dd>
            orig {stepRoundTrip.originalVolumeMm3.toFixed(2)} mm³ → re-imported{' '}
            {stepRoundTrip.importedVolumeMm3.toFixed(2)} mm³ (rel diff{' '}
            {stepRoundTrip.relativeDifference.toExponential(2)},{' '}
            {String(stepRoundTrip.stepByteSize)} B, {fmtMs(stepRoundTrip.totalMs)})
          </dd>
        </div>
        <div className="spike-dl-row">
          <dt>planegcs solve</dt>
          <dd>
            {planegcs.ok ? 'PASS' : 'FAIL'} · init {fmtMs(planegcs.initMs)} · solve{' '}
            {fmtMs(planegcs.solveMs)} · {planegcs.solvedWidthMm.toFixed(2)} ×{' '}
            {planegcs.solvedHeightMm.toFixed(2)} mm
          </dd>
        </div>
      </dl>
    </section>
  );
}
