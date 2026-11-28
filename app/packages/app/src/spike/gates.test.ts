import type { PointerTraceEvent, SpikeDeviceInfo } from '@3da/input';
import { describe, expect, it } from 'vitest';
import {
  PHASE0_LIMITS,
  buildSpikeResultPayload,
  computeTimingStats,
  evaluatePhase0Gates,
  type SpikeBenchmarkRun,
} from './gates';

const SAMPLE_DEVICE_INFO: SpikeDeviceInfo = {
  userAgent: 'TestAgent/1.0',
  screenWidth: 752,
  screenHeight: 835,
  devicePixelRatio: 3,
  hardwareConcurrency: 8,
  deviceMemoryGiB: 8,
  crossOriginIsolated: true,
};

function makePassingBenchmark(): SpikeBenchmarkRun {
  const rebuildRuns = Array.from({ length: 10 }, (_, index) => ({
    runIndex: index + 1,
    ms: 120 + index * 5,
    volumeMm3: 57123.45,
    ok: true,
  }));
  return {
    coldStart: {
      totalMs: 1100,
      fetchMs: 300,
      compileMs: 500,
      initMs: 300,
      wasmBytes: 12_000_000,
    },
    warmStart: {
      totalMs: 420,
      fetchMs: 20,
      compileMs: 250,
      initMs: 150,
      wasmBytes: 12_000_000,
    },
    rebuildRuns,
    rebuildStats: computeTimingStats(rebuildRuns.map((r) => r.ms)),
    memory: {
      method: 'measureUserAgentSpecificMemory',
      measuredBytes: 120 * 1024 * 1024,
      measuredMiB: 120,
      wasmHeapBytes: 96 * 1024 * 1024,
      wasmHeapMiB: 96,
    },
    stepRoundTrip: {
      originalVolumeMm3: 57123.45,
      importedVolumeMm3: 57123.44,
      relativeDifference: 1.75e-7,
      stepByteSize: 18_432,
      exportMs: 25,
      importMs: 40,
      totalMs: 65,
    },
    planegcs: {
      ok: true,
      status: 0,
      initMs: 22,
      solveMs: 3,
      totalMs: 25,
      solvedWidthMm: 50,
      solvedHeightMm: 30,
    },
  };
}

describe('Phase 0 spike gates & payload', () => {
  it('computes min, median, and max timing stats', () => {
    expect(computeTimingStats([50, 10, 30, 20])).toEqual({
      minMs: 10,
      medianMs: 25,
      maxMs: 50,
    });
    expect(computeTimingStats([9, 1, 5])).toEqual({
      minMs: 1,
      medianMs: 5,
      maxMs: 9,
    });
  });

  it('marks all five gates PASS when metrics are within limits', () => {
    const report = evaluatePhase0Gates(makePassingBenchmark());
    expect(report.overallPassed).toBe(true);
    expect(report.gates.map((g) => g.status)).toEqual(['PASS', 'PASS', 'PASS', 'PASS', 'PASS']);
  });

  it('marks failing gates FAIL when limits are exceeded or a rebuild fails', () => {
    const base = makePassingBenchmark();
    const failingRuns = base.rebuildRuns.map((r, index) =>
      index === 9 ? { ...r, ok: false, volumeMm3: 0, error: 'boom' } : { ...r, ms: 1200 },
    );
    const report = evaluatePhase0Gates({
      ...base,
      coldStart: { ...base.coldStart, totalMs: 3500 },
      rebuildRuns: failingRuns,
      rebuildStats: computeTimingStats(failingRuns.map((r) => r.ms)),
      memory: { ...base.memory, measuredMiB: 310 },
      stepRoundTrip: { ...base.stepRoundTrip, relativeDifference: 0.02 },
    });

    expect(report.overallPassed).toBe(false);
    expect(report.gates.every((g) => g.status === 'FAIL')).toBe(true);
  });

  it('trims raw pointer trace events to 3000 while keeping summary counts', () => {
    const events: PointerTraceEvent[] = Array.from({ length: 3050 }, (_, index) => ({
      eventType: 'pointermove',
      pointerId: 1,
      pointerType: 'pen',
      x: index,
      y: 10,
      pressure: 0.5,
      tiltX: 0,
      tiltY: 0,
      width: 1,
      height: 1,
      coalescedCount: 1,
      timestampMs: 1000 + index * 4,
    }));

    const payload = buildSpikeResultPayload({
      deviceInfo: SAMPLE_DEVICE_INFO,
      benchmark: makePassingBenchmark(),
      pointerEvents: events,
      totalPointerEventsRecorded: 3050,
      generatedAt: '2026-11-28T00:00:00.000Z',
    });

    expect(payload.pointerTrace.events).toHaveLength(PHASE0_LIMITS.maxPointerEvents);
    expect(payload.pointerTrace.summary.totalEvents).toBe(3050);
    expect(payload.pointerTrace.summary.retainedEvents).toBe(3000);
    expect(payload.pointerTrace.summary.truncated).toBe(true);
    expect(payload.gates?.overallPassed).toBe(true);
  });
});
