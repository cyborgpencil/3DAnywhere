import { describe, expect, it } from 'vitest';
import {
  FRAME_BUDGET_MS,
  frameLedgerToCsv,
  frameLedgerToJson,
  percentile,
  summarizeFrames,
  type FrameLedger,
  type FrameLedgerRow,
} from './frameLedger';

function row(overrides: Partial<FrameLedgerRow> = {}): FrameLedgerRow {
  return {
    triangles: 10_000,
    gesture: 'orbit',
    frames: 4,
    p50Ms: 10,
    p95Ms: 20,
    p99Ms: 30,
    maxMs: 30,
    droppedFramePct: 50,
    longTasks: 1,
    longTaskTotalMs: 40,
    meshBuildMs: 5,
    timedOut: false,
    longTaskSupported: true,
    ...overrides,
  };
}

const ledger: FrameLedger = {
  kind: 'frame-time-ledger',
  frameBudgetMs: FRAME_BUDGET_MS,
  note: 'test',
  softwareRenderer: true,
  renderer: 'software',
  pixelRatio: 1,
  pixelRatioUsed: 1,
  bufferWidth: 1280,
  bufferHeight: 720,
  warmupFrames: 3,
  rows: [row(), row({ triangles: 50_000, gesture: 'pan', p50Ms: 12 })],
  sustained: row({ triangles: 100_000, gesture: 'orbit', frames: 1000 }),
};

describe('frame-time ledger', () => {
  it('uses nearest-rank percentiles and treats an empty sample as zero', () => {
    expect(percentile([], 0.5)).toBe(0);
    expect(percentile([10, 20, 30, 40], 0.5)).toBe(20);
    expect(percentile([10, 20, 30, 40], 0.95)).toBe(40);
    expect(percentile([10, 20, 30, 40], 0.99)).toBe(40);
  });

  it('counts frames over 16.7 ms as dropped and sums long tasks', () => {
    const stats = summarizeFrames([10, 16.7, 16.8, 40], [12, 8]);
    expect(stats.frames).toBe(4);
    expect(stats.p50Ms).toBe(16.7);
    expect(stats.droppedFramePct).toBe(50);
    expect(stats.longTasks).toBe(2);
    expect(stats.longTaskTotalMs).toBe(20);
    expect(stats.maxMs).toBe(40);
  });

  it('writes JSON and a CSV with gesture rows plus the sustained row', () => {
    const json = JSON.parse(frameLedgerToJson(ledger)) as FrameLedger;
    expect(json.kind).toBe('frame-time-ledger');
    expect(json.rows).toHaveLength(2);
    expect(json.sustained?.triangles).toBe(100_000);
    const csv = frameLedgerToCsv(ledger);
    expect(csv.split('\n')[0]).toContain('droppedFramePct');
    expect(csv).toContain('gesture,10000,orbit');
    expect(csv).toContain('gesture,50000,pan');
    expect(csv).toContain('sustained,100000,orbit');
  });
});
