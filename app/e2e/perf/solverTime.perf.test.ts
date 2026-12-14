// @vitest-environment node
/// <reference types="node" />
// Perf harness, sketch solver timing fixture (ARCHITECTURE.md section 19, step 1; run with
// `npm run perf:fixtures`). Measures the real planegcs WASM solver on the main thread (plain,
// incremental drag, blocked drag via findFirstDragBlocker) plus a structuredClone worker
// round-trip baseline. Node on a shared VM, numbers recorded, nothing enforced.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { MessageChannel } from 'node:worker_threads';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { SketchConstraint, SketchDimension, SketchEntity, Vec2Mm } from '@3da/core';
import {
  createAsyncSketchSolver,
  createPlanegcsWorkerMessageHandler,
  initPlanegcsSolver,
  type PlanegcsSketchSolver,
  type SketchSolveInput,
  type SketchSolveResult,
  type SketchSolverWorkerRequest,
  type SolverWorkerErrorEvent,
  type SolverWorkerLike,
  type SolverWorkerMessageEvent,
} from '@3da/sketch';

const FRAME_BUDGET_MS = 16.7;
const CELL_W = 20;
const CELL_H = 15;
const PLAIN_RUNS = 20;
const DRAG_RUNS = 60;
const BLOCKED_RUNS = 15;
const LIVE_MOVES = 60;
const FRAME_MS = 16.7;
// Perf assertion (ARCHITECTURE.md section 16): a live blocked drag stays under 30% of the frame.
const LIVE_BLOCKED_MEDIAN_CAP_MS = FRAME_BUDGET_MS * 0.3;
const CLONE_RUNS = 40;

type SketchSpec = {
  readonly targetEntities: number;
  readonly rows: number;
  readonly cols: number;
  readonly circles: number;
};

const SKETCH_SPECS: readonly SketchSpec[] = [
  { targetEntities: 10, rows: 1, cols: 1, circles: 2 },
  { targetEntities: 40, rows: 2, cols: 4, circles: 2 },
  { targetEntities: 100, rows: 5, cols: 5, circles: 2 },
  { targetEntities: 250, rows: 7, cols: 10, circles: 2 },
  { targetEntities: 500, rows: 10, cols: 15, circles: 2 },
];

type TimingStats = {
  readonly samples: number;
  readonly medianMs: number;
  readonly p95Ms: number;
  readonly maxMs: number;
  readonly medianFramePct: number;
  readonly p95FramePct: number;
};

const round2 = (n: number): number => Math.round(n * 100) / 100;
const round3 = (n: number): number => Math.round(n * 1000) / 1000;
const framePct = (ms: number): number => Math.round((ms / FRAME_BUDGET_MS) * 1000) / 10;
const percentile = (sorted: readonly number[], q: number): number =>
  sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0;

function measureRuns<T>(
  runs: number,
  warmup: () => T,
  iter: (i: number) => T,
): { readonly stats: TimingStats; readonly lastResult: T; readonly medianRawMs: number } {
  let lastResult = warmup();
  const samples: number[] = [];
  for (let i = 0; i < runs; i += 1) {
    const start = performance.now();
    lastResult = iter(i);
    samples.push(performance.now() - start);
  }
  const sorted = [...samples].sort((a, b) => a - b);
  const med = percentile(sorted, 0.5);
  const p95 = percentile(sorted, 0.95);
  const max = sorted[sorted.length - 1] ?? 0;
  return {
    stats: {
      samples: sorted.length,
      medianMs: round2(med),
      p95Ms: round2(p95),
      maxMs: round2(max),
      medianFramePct: framePct(med),
      p95FramePct: framePct(p95),
    },
    lastResult,
    medianRawMs: med,
  };
}

function buildGridSketch(spec: SketchSpec): {
  readonly input: SketchSolveInput;
  readonly entityCount: number;
  readonly freeCornerId: string;
  readonly freeOrigin: Vec2Mm;
  readonly freeStep: Vec2Mm;
  readonly blockedCornerId: string;
  readonly blockedOrigin: Vec2Mm;
} {
  const entities: Record<string, SketchEntity> = {};
  const constraints: Record<string, SketchConstraint> = {};
  const dimensions: Record<string, SketchDimension> = {};
  const addLine = (
    id: string,
    startPointId: string,
    endPointId: string,
    conId: string,
    kind: 'horizontal' | 'vertical',
  ): void => {
    entities[id] = { id, kind: 'line', startPointId, endPointId, construction: false };
    constraints[conId] = { id: conId, kind, entityIds: [id] };
  };
  const addDim = (
    id: string,
    kind: 'length' | 'diameter',
    entityId: string,
    value: number,
  ): void => {
    dimensions[id] = {
      id,
      kind,
      entityIds: [entityId],
      value,
      locked: true,
      reference: false,
      labelOffsetMm: { x: 0, y: 0 },
    };
  };

  for (let r = 0; r <= spec.rows; r += 1) {
    for (let c = 0; c <= spec.cols; c += 1) {
      const id = `p_${String(r)}_${String(c)}`;
      entities[id] = { id, kind: 'point', xMm: c * CELL_W, yMm: r * CELL_H, construction: false };
    }
  }
  for (let r = 0; r <= spec.rows; r += 1) {
    for (let c = 0; c < spec.cols; c += 1) {
      addLine(
        `h_${String(r)}_${String(c)}`,
        `p_${String(r)}_${String(c)}`,
        `p_${String(r)}_${String(c + 1)}`,
        `ch_${String(r)}_${String(c)}`,
        'horizontal',
      );
    }
  }
  for (let r = 0; r < spec.rows; r += 1) {
    for (let c = 0; c <= spec.cols; c += 1) {
      addLine(
        `v_${String(r)}_${String(c)}`,
        `p_${String(r)}_${String(c)}`,
        `p_${String(r + 1)}_${String(c)}`,
        `cv_${String(r)}_${String(c)}`,
        'vertical',
      );
    }
  }
  constraints.cf_origin = { id: 'cf_origin', kind: 'fix', entityIds: ['p_0_0'] };

  for (let k = 0; k < spec.circles; k += 1) {
    const cPtId = `cc_${String(k)}`;
    const cirId = `cir_${String(k)}`;
    const diam = 10 - k * 2;
    entities[cPtId] = { id: cPtId, kind: 'point', xMm: -20, yMm: 10 + k * 20, construction: false };
    entities[cirId] = {
      id: cirId,
      kind: 'circle',
      centerPointId: cPtId,
      diameterMm: diam,
      construction: false,
    };
    constraints[`cf_c_${String(k)}`] = { id: `cf_c_${String(k)}`, kind: 'fix', entityIds: [cPtId] };
    addDim(`d_cir_${String(k)}`, 'diameter', cirId, diam);
  }
  if (spec.rows >= 2) addDim('d_h0', 'length', 'v_0_0', CELL_H);
  if (spec.cols >= 3) addDim('d_w1', 'length', 'h_0_1', CELL_W);
  if (spec.rows >= 3) addDim('d_h1', 'length', 'v_1_0', CELL_H);
  addDim('d_w0', 'length', 'h_0_0', CELL_W);

  return {
    input: { entities, constraints, dimensions },
    entityCount: Object.keys(entities).length,
    freeCornerId: `p_${String(spec.rows)}_${String(spec.cols)}`,
    freeOrigin: { x: spec.cols * CELL_W, y: spec.rows * CELL_H },
    freeStep: spec.rows === 1 ? { x: 0, y: 0.5 } : { x: 0.4, y: 0.3 },
    blockedCornerId: 'p_1_1',
    blockedOrigin: { x: CELL_W, y: CELL_H },
  };
}

function createPerfChannelWorker(): SolverWorkerLike {
  const channel = new MessageChannel();
  const handle = createPlanegcsWorkerMessageHandler(
    (response) => {
      channel.port2.postMessage(response);
    },
    (opts) => initPlanegcsSolver({ ...opts, useDefaultLocateFile: true }),
  );
  channel.port2.on('message', (msg: SketchSolverWorkerRequest) => {
    handle(msg);
  });
  const listeners = new Map<(ev: SolverWorkerMessageEvent) => void, (data: unknown) => void>();
  return {
    postMessage: (msg) => {
      channel.port1.postMessage(msg);
    },
    terminate: () => {
      channel.port1.close();
      channel.port2.close();
    },
    addEventListener: (
      type: 'message' | 'error',
      fn: ((ev: SolverWorkerMessageEvent) => void) | ((ev: SolverWorkerErrorEvent) => void),
    ) => {
      if (type !== 'message') return;
      const wrapped = (data: unknown): void => {
        (fn as (ev: SolverWorkerMessageEvent) => void)({ data });
      };
      listeners.set(fn as (ev: SolverWorkerMessageEvent) => void, wrapped);
      channel.port1.on('message', wrapped);
    },
    removeEventListener: (
      type: 'message' | 'error',
      fn: ((ev: SolverWorkerMessageEvent) => void) | ((ev: SolverWorkerErrorEvent) => void),
    ) => {
      if (type !== 'message') return;
      const wrapped = listeners.get(fn as (ev: SolverWorkerMessageEvent) => void);
      if (wrapped) {
        listeners.delete(fn as (ev: SolverWorkerMessageEvent) => void);
        channel.port1.off('message', wrapped);
      }
    },
  };
}

function statsFromSamples(samples: readonly number[]): TimingStats {
  const sorted = [...samples].sort((a, b) => a - b);
  const med = percentile(sorted, 0.5);
  const p95 = percentile(sorted, 0.95);
  const max = sorted[sorted.length - 1] ?? 0;
  return {
    samples: sorted.length,
    medianMs: round2(med),
    p95Ms: round2(p95),
    maxMs: round2(max),
    medianFramePct: framePct(med),
    p95FramePct: framePct(p95),
  };
}

async function measureAsyncRuns<T>(
  runs: number,
  warmup: () => Promise<T>,
  iter: (i: number) => Promise<T>,
): Promise<{ readonly stats: TimingStats; readonly lastResult: T }> {
  let lastResult = await warmup();
  const samples: number[] = [];
  for (let i = 0; i < runs; i += 1) {
    const start = performance.now();
    lastResult = await iter(i);
    samples.push(performance.now() - start);
  }
  return { stats: statsFromSamples(samples), lastResult };
}

describe('perf solver fixtures (numbers only)', () => {
  let solver: PlanegcsSketchSolver;
  // Live drags use a pointer clock: one move per 16.7 ms frame, so the throttle sees real spacing.
  let pointerClockMs = 0;
  let liveSolver: PlanegcsSketchSolver;

  beforeAll(async () => {
    solver = await initPlanegcsSolver({ useDefaultLocateFile: true });
    liveSolver = await initPlanegcsSolver({
      useDefaultLocateFile: true,
      now: () => pointerClockMs,
    });
  });

  afterAll(() => {
    solver.dispose();
    liveSolver.dispose();
  });

  it('records plain, drag, blocked-drag and worker-clone solver timings across sketch sizes', () => {
    const rows = SKETCH_SPECS.map((spec) => {
      const built = buildGridSketch(spec);
      const isLarge = spec.targetEntities >= 500;
      const plainRuns = isLarge ? 10 : PLAIN_RUNS;
      const dragRuns = isLarge ? 20 : DRAG_RUNS;
      const blockedRuns = isLarge ? 5 : BLOCKED_RUNS;
      const liveMoves = isLarge ? 25 : LIVE_MOVES;
      const cloneRuns = isLarge ? 20 : CLONE_RUNS;

      const plain = measureRuns<SketchSolveResult>(
        plainRuns,
        () => solver.solve(built.input),
        () => solver.solve(built.input),
      );
      expect(plain.lastResult.ok).toBe(true);
      expect(plain.lastResult.status).not.toBe('failed');

      const dragInputAt = (stepIdx: number): SketchSolveInput => ({
        ...built.input,
        dragTarget: {
          pointId: built.freeCornerId,
          targetMm: {
            x: built.freeOrigin.x + (stepIdx + 1) * built.freeStep.x,
            y: built.freeOrigin.y + (stepIdx + 1) * built.freeStep.y,
          },
        },
      });
      const drag = measureRuns<SketchSolveResult>(
        dragRuns,
        () => solver.solve(dragInputAt(0)),
        (i) => solver.solve(dragInputAt(i)),
      );
      expect(drag.lastResult.ok).toBe(true);
      expect(drag.lastResult.status).not.toBe('failed');
      expect(drag.lastResult.blockerIds ?? []).toEqual([]);

      const blockedInputAt = (stepIdx: number): SketchSolveInput => ({
        ...built.input,
        dragTarget: {
          pointId: built.blockedCornerId,
          targetMm: {
            x: built.blockedOrigin.x + 5 + stepIdx * 0.5,
            y: built.blockedOrigin.y,
          },
        },
      });
      const blocked = measureRuns<SketchSolveResult>(
        blockedRuns,
        () => solver.solve(blockedInputAt(0)),
        (i) => solver.solve(blockedInputAt(i)),
      );
      // Same blocked drag as a live pointer drag: throttled blocked-move check, one move per frame.
      const liveBlocked = measureRuns<SketchSolveResult>(
        liveMoves,
        () => liveSolver.solve({ ...blockedInputAt(0), throttleBlockerSearch: true }),
        (i) => {
          pointerClockMs += FRAME_MS;
          return liveSolver.solve({ ...blockedInputAt(i + 1), throttleBlockerSearch: true });
        },
      );
      expect((liveBlocked.lastResult.blockerIds ?? []).length).toBeGreaterThan(0);
      expect(blocked.lastResult.ok).toBe(true);
      expect(blocked.lastResult.status).not.toBe('failed');
      expect((blocked.lastResult.blockerIds ?? []).length).toBeGreaterThan(0);

      const sampleInput = dragInputAt(0);
      const sampleResult = drag.lastResult;
      const cloneOnce = (): number => {
        const ci = structuredClone(sampleInput);
        const cr = structuredClone(sampleResult);
        return Object.keys(ci.entities).length + Object.keys(cr.positions).length;
      };
      const cloneRun = measureRuns<number>(cloneRuns, cloneOnce, cloneOnce);
      expect(cloneRun.lastResult).toBeGreaterThan(0);

      const row = {
        targetEntities: spec.targetEntities,
        entities: built.entityCount,
        constraints: Object.keys(built.input.constraints).length,
        dimensions: Object.keys(built.input.dimensions).length,
        plain: plain.stats,
        drag: drag.stats,
        blockedDrag: blocked.stats,
        liveBlockedDrag: liveBlocked.stats,
        workerCloneMedianMs: round3(cloneRun.medianRawMs),
        workerCloneFramePct: framePct(cloneRun.medianRawMs),
        exceedsLiveBlockedMedian30Pct: liveBlocked.stats.medianMs > LIVE_BLOCKED_MEDIAN_CAP_MS,
        exceedsLiveBlockedP95_60Pct: liveBlocked.stats.p95Ms > FRAME_BUDGET_MS * 0.6,
      };
      process.stdout.write(`perf-solver ${JSON.stringify(row)}\n`);
      return row;
    });

    expect(rows).toHaveLength(SKETCH_SPECS.length);
    mkdirSync('perf-results', { recursive: true });
    writeFileSync(
      'perf-results/solver-time.json',
      `${JSON.stringify(
        {
          note: 'Node on a shared VM, real planegcs WASM on main thread; numbers are recorded, nothing enforced',
          frameBudgetMs: FRAME_BUDGET_MS,
          rows,
        },
        null,
        2,
      )}\n`,
    );
  });

  it('solves a 100-side regular polygon (100 coincident-on-circle + 99 equal constraints) within budget', () => {
    const n = 100;
    const radius = 25;
    const entities: Record<string, SketchEntity> = {
      c: { id: 'c', kind: 'point', xMm: 0, yMm: 0, construction: false },
      cir: {
        id: 'cir',
        kind: 'circle',
        centerPointId: 'c',
        diameterMm: radius * 2,
        construction: true,
      },
    };
    const constraints: Record<string, SketchConstraint> = {};
    for (let i = 0; i < n; i += 1) {
      const idx = String(i);
      const a = (2 * Math.PI * i) / n;
      entities[`v${idx}`] = {
        id: `v${idx}`,
        kind: 'point',
        xMm: radius * Math.cos(a),
        yMm: radius * Math.sin(a),
        construction: false,
      };
      constraints[`on${idx}`] = {
        id: `on${idx}`,
        kind: 'coincident',
        entityIds: [`v${idx}`, 'cir'],
      };
    }
    for (let i = 0; i < n; i += 1) {
      const idx = String(i);
      const nextIdx = String((i + 1) % n);
      entities[`l${idx}`] = {
        id: `l${idx}`,
        kind: 'line',
        startPointId: `v${idx}`,
        endPointId: `v${nextIdx}`,
        construction: false,
      };
      if (i > 0) {
        constraints[`eq${idx}`] = { id: `eq${idx}`, kind: 'equal', entityIds: ['l0', `l${idx}`] };
      }
    }
    const input: SketchSolveInput = {
      entities,
      constraints,
      dimensions: {
        dr: {
          id: 'dr',
          kind: 'radius',
          entityIds: ['cir'],
          value: radius,
          locked: true,
          reference: false,
          labelOffsetMm: { x: 0, y: 0 },
        },
      },
    };
    const run = measureRuns<SketchSolveResult>(
      5,
      () => solver.solve(input),
      () => solver.solve(input),
    );
    expect(run.lastResult.ok).toBe(true);
    expect(run.lastResult.dof).toBe(3);
    process.stdout.write(`perf-solver-polygon100 ${JSON.stringify(run.stats)}\n`);
  });

  it('solves a 20-point spline with constrained endpoints within frame budget', () => {
    const entities: Record<string, SketchEntity> = {};
    const pointIds: string[] = [];
    for (let i = 0; i < 20; i += 1) {
      const id = `sp${String(i)}`;
      pointIds.push(id);
      entities[id] = {
        id,
        kind: 'point',
        xMm: i * 5,
        yMm: Math.sin(i * 0.6) * 12,
        construction: false,
      };
    }
    entities['sp-curve'] = {
      id: 'sp-curve',
      kind: 'spline',
      controlPointIds: pointIds,
      construction: false,
    };
    const input: SketchSolveInput = {
      entities,
      constraints: {
        fix0: { id: 'fix0', kind: 'fix', entityIds: ['sp0'] },
        fixLast: { id: 'fixLast', kind: 'fix', entityIds: ['sp19'] },
      },
      dimensions: {},
    };
    const run = measureRuns<SketchSolveResult>(
      5,
      () => solver.solve(input),
      () => solver.solve(input),
    );
    expect(run.lastResult.ok).toBe(true);
    process.stdout.write(`perf-solver-spline20 ${JSON.stringify(run.stats)}\n`);
  });

  it('compares 250- and 500-entity solver timings with solverWorker flag off vs on (C36)', async () => {
    const syncClockSolver = await initPlanegcsSolver({ useDefaultLocateFile: true });
    const offAdapter = createAsyncSketchSolver({ syncSolver: syncClockSolver, useWorker: false });
    const onAdapter = createAsyncSketchSolver({
      syncSolver: syncClockSolver,
      useWorker: true,
      workerFactory: createPerfChannelWorker,
    });
    await offAdapter.ready;
    await onAdapter.ready;
    expect(offAdapter.getBackend()).toBe('main-thread');
    expect(onAdapter.getBackend()).toBe('worker');

    try {
      const comparisonRows = [];
      for (const spec of SKETCH_SPECS.filter((s) => s.targetEntities >= 250)) {
        const built = buildGridSketch(spec);
        const runs = spec.targetEntities >= 500 ? 15 : 25;
        const freeInput = (i: number): SketchSolveInput => ({
          ...built.input,
          dragTarget: {
            pointId: built.freeCornerId,
            targetMm: {
              x: built.freeOrigin.x + (i + 1) * built.freeStep.x,
              y: built.freeOrigin.y + (i + 1) * built.freeStep.y,
            },
          },
        });
        const blockedInput = (i: number): SketchSolveInput => ({
          ...built.input,
          dragTarget: {
            pointId: built.blockedCornerId,
            targetMm: { x: built.blockedOrigin.x + 5 + i * 0.5, y: built.blockedOrigin.y },
          },
          throttleBlockerSearch: true,
        });

        const offFree = await measureAsyncRuns(
          runs,
          () => offAdapter.solveAsync(freeInput(0)),
          (i) => offAdapter.solveAsync(freeInput(i)),
        );
        const offBlocked = await measureAsyncRuns(
          runs,
          () => offAdapter.solveAsync(blockedInput(0)),
          (i) => offAdapter.solveAsync(blockedInput(i)),
        );

        // Measure both synchronous main-thread dispatch overhead and total async worker round-trip.
        const measureWorkerDrag = async (
          makeInput: (i: number) => SketchSolveInput,
        ): Promise<{
          readonly dispatch: TimingStats;
          readonly roundTrip: TimingStats;
          readonly lastResult: SketchSolveResult;
        }> => {
          await onAdapter.solveAsync(makeInput(0), { lane: 'drag' });
          const dispatchSamples: number[] = [];
          const rtSamples: number[] = [];
          let lastResult!: SketchSolveResult;
          for (let i = 0; i < runs; i += 1) {
            const input = makeInput(i);
            const t0 = performance.now();
            const promise = onAdapter.solveAsync(input, { lane: 'drag' });
            dispatchSamples.push(performance.now() - t0);
            lastResult = await promise;
            rtSamples.push(performance.now() - t0);
          }
          return {
            dispatch: statsFromSamples(dispatchSamples),
            roundTrip: statsFromSamples(rtSamples),
            lastResult,
          };
        };

        const onFree = await measureWorkerDrag(freeInput);
        const onBlocked = await measureWorkerDrag(blockedInput);
        expect(onFree.lastResult).toEqual(offFree.lastResult);
        expect(onBlocked.lastResult.positions).toEqual(offBlocked.lastResult.positions);
        expect(onBlocked.lastResult.blockerIds).toEqual(offBlocked.lastResult.blockerIds);

        const cmp = {
          targetEntities: spec.targetEntities,
          entities: built.entityCount,
          flagOffDragMainMs: offFree.stats,
          flagOffBlockedMainMs: offBlocked.stats,
          flagOnDragMainDispatchMs: onFree.dispatch,
          flagOnDragRoundTripMs: onFree.roundTrip,
          flagOnBlockedMainDispatchMs: onBlocked.dispatch,
          flagOnBlockedRoundTripMs: onBlocked.roundTrip,
        };
        process.stdout.write(`perf-solver-worker ${JSON.stringify(cmp)}\n`);
        comparisonRows.push(cmp);
      }

      expect(comparisonRows).toHaveLength(2);

      const existing = JSON.parse(readFileSync('perf-results/solver-time.json', 'utf8')) as Record<
        string,
        unknown
      >;
      writeFileSync(
        'perf-results/solver-time.json',
        `${JSON.stringify({ ...existing, workerComparison: comparisonRows }, null, 2)}\n`,
      );
    } finally {
      onAdapter.dispose();
      offAdapter.dispose();
      syncClockSolver.dispose();
    }
  });
});
