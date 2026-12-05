import {
  CNC_SIM_RAPID_FEED_MM_PER_MIN,
  CNC_SIM_TOOL_CHANGE_SEC,
  parseGcode,
  type GcodeMove,
  type GcodePoint3Mm,
  type GcodeToolNumber,
  type ParsedGcode,
} from './gcodeReader';
import {
  createSimHeightfield,
  findRapidCollision,
  measureHeightfield,
  resetSimHeightfield,
  stampCutSegment,
  type SimHeightfield,
} from './cncSimHeightfield';
import type { CncStockBounds } from './types';

export const CNC_SIM_MAX_MOVES = 200_000;
export const CNC_SIM_CHUNK_SIZE = 20_000;
export const CNC_SIM_MAX_LISTED_FLAGS = 12;
export const CNC_SIM_BELOW_BOTTOM_EPS_MM = 0.001;
export const DEFAULT_CNC_DEPTH_WARNING_SLACK_MM = 0.5;

export type SimFlagKind = 'below-bottom' | 'rapid-in-material';
export type SimFlagSeverity = 'note' | 'warning';

export type SimRunFlag = {
  readonly kind: SimFlagKind;
  readonly severity: SimFlagSeverity;
  readonly firstLine: number;
  readonly lastLine: number;
  readonly moveIndex: number;
  readonly count: number;
  readonly worstValue: number;
  readonly position: GcodePoint3Mm;
};

export type SimTimelineMove = {
  readonly move: GcodeMove;
  readonly lengthMm: number;
  readonly toolChangeSec: number;
  readonly motionDurationSec: number;
  readonly durationSec: number;
  readonly startTimeSec: number;
  readonly motionStartSec: number;
  readonly endTimeSec: number;
};

export type CncSimulationAnalysis = {
  readonly parsed: ParsedGcode;
  readonly stock: CncStockBounds;
  readonly tooLong: boolean;
  readonly timeline: readonly SimTimelineMove[];
  readonly totalCutTimeSec: number;
  readonly flags: readonly SimRunFlag[];
  readonly belowBottomCount: number;
  readonly deepestBelowMm: number;
  readonly belowBottomSeverity: SimFlagSeverity | null;
  readonly rapidInMaterialCount: number;
  readonly finalRemovedVolumeMm3: number;
};

export type CncSimState = {
  readonly timeSec: number;
  readonly moveIndex: number;
  readonly line: number;
  readonly tool: GcodeToolNumber;
  readonly toolPos: GcodePoint3Mm;
  readonly removedVolumeMm3: number;
  readonly paintedCells: number;
  readonly heightfield: SimHeightfield;
};

export type SimPlaybackEngine = {
  readonly stateAt: (timeSeconds: number, forceMoveIndex?: number) => CncSimState;
};

/** Computes per-move durations (4000 mm/min rapid, 15 s per M6) and cumulative timeline. */
export function buildSimTimeline(parsed: ParsedGcode): {
  readonly timeline: readonly SimTimelineMove[];
  readonly totalCutTimeSec: number;
} {
  const timeline: SimTimelineMove[] = [];
  let cum = 0;

  for (const move of parsed.moves) {
    const dx = move.to.x - move.from.x;
    const dy = move.to.y - move.from.y;
    const dz = move.to.z - move.from.z;
    const lengthMm = Math.hypot(dx, dy, dz);
    const feed = move.kind === 'rapid' ? CNC_SIM_RAPID_FEED_MM_PER_MIN : Math.max(1, move.feed);
    const motionDurationSec = (lengthMm / feed) * 60;
    const toolChangeSec = move.toolChangesBefore * CNC_SIM_TOOL_CHANGE_SEC;
    const durationSec = toolChangeSec + motionDurationSec;
    const startTimeSec = cum;
    const motionStartSec = cum + toolChangeSec;
    const endTimeSec = cum + durationSec;
    timeline.push({
      move,
      lengthMm,
      toolChangeSec,
      motionDurationSec,
      durationSec,
      startTimeSec,
      motionStartSec,
      endTimeSec,
    });
    cum = endTimeSec;
  }

  return {
    timeline,
    totalCutTimeSec: cum + parsed.trailingToolChanges * CNC_SIM_TOOL_CHANGE_SEC,
  };
}

type MutableRun = {
  kind: SimFlagKind;
  firstLine: number;
  lastLine: number;
  moveIndex: number;
  count: number;
  worstValue: number;
  position: GcodePoint3Mm;
};

type AnalysisRunner = {
  readonly hf: SimHeightfield;
  readonly bottomLimitZ: number;
  readonly depthSlackMm: number;
  readonly flags: SimRunFlag[];
  activeBelow: MutableRun | null;
  activeRapid: MutableRun | null;
  deepestBelowMm: number;
};

function flushRun(run: MutableRun | null, out: SimRunFlag[], depthSlackMm: number): null {
  if (!run) return null;
  const severity: SimFlagSeverity =
    run.kind === 'rapid-in-material'
      ? 'warning'
      : run.worstValue <= depthSlackMm + 1e-6
        ? 'note'
        : 'warning';
  out.push({
    kind: run.kind,
    severity,
    firstLine: run.firstLine,
    lastLine: run.lastLine,
    moveIndex: run.moveIndex,
    count: run.count,
    worstValue: run.worstValue,
    position: run.position,
  });
  return null;
}

function recordRunStep(
  current: MutableRun | null,
  kind: SimFlagKind,
  moveIndex: number,
  line: number,
  value: number,
  position: GcodePoint3Mm,
): MutableRun {
  if (!current) {
    return {
      kind,
      firstLine: line,
      lastLine: line,
      moveIndex,
      count: 1,
      worstValue: value,
      position,
    };
  }
  current.lastLine = line;
  current.count += 1;
  if (value > current.worstValue) current.worstValue = value;
  return current;
}

function stepRunnerMove(runner: AnalysisRunner, move: GcodeMove, moveIndex: number): void {
  const minZ = Math.min(move.from.z, move.to.z);
  if (minZ < runner.bottomLimitZ) {
    const excessMm = -minZ - runner.hf.stock.thicknessMm;
    if (excessMm > runner.deepestBelowMm) runner.deepestBelowMm = excessMm;
    const pos = move.from.z < runner.bottomLimitZ ? move.from : move.to;
    runner.activeBelow = recordRunStep(
      runner.activeBelow,
      'below-bottom',
      moveIndex,
      move.line,
      excessMm,
      pos,
    );
  } else {
    runner.activeBelow = flushRun(runner.activeBelow, runner.flags, runner.depthSlackMm);
  }

  if (move.kind === 'rapid') {
    const hit = findRapidCollision(runner.hf, move);
    if (hit) {
      runner.activeRapid = recordRunStep(
        runner.activeRapid,
        'rapid-in-material',
        moveIndex,
        move.line,
        1,
        hit,
      );
    } else {
      runner.activeRapid = flushRun(runner.activeRapid, runner.flags, runner.depthSlackMm);
    }
  } else {
    runner.activeRapid = flushRun(runner.activeRapid, runner.flags, runner.depthSlackMm);
    stampCutSegment(runner.hf, move.from, move.to, move.tool, 1);
  }
}

function createRunner(
  stock: CncStockBounds,
  cellSizeOverrideMm?: number,
  depthSlackMm = DEFAULT_CNC_DEPTH_WARNING_SLACK_MM,
): AnalysisRunner {
  return {
    hf: createSimHeightfield(stock, cellSizeOverrideMm),
    bottomLimitZ: -stock.thicknessMm - CNC_SIM_BELOW_BOTTOM_EPS_MM,
    depthSlackMm,
    flags: [],
    activeBelow: null,
    activeRapid: null,
    deepestBelowMm: 0,
  };
}

function finalizeAnalysis(
  parsed: ParsedGcode,
  stock: CncStockBounds,
  timeline: readonly SimTimelineMove[],
  totalCutTimeSec: number,
  runner: AnalysisRunner,
): CncSimulationAnalysis {
  runner.activeBelow = flushRun(runner.activeBelow, runner.flags, runner.depthSlackMm);
  runner.activeRapid = flushRun(runner.activeRapid, runner.flags, runner.depthSlackMm);
  runner.flags.sort((a, b) => a.moveIndex - b.moveIndex);

  let belowBottomCount = 0;
  let rapidInMaterialCount = 0;
  for (const f of runner.flags) {
    if (f.kind === 'below-bottom') belowBottomCount += 1;
    else rapidInMaterialCount += 1;
  }
  const belowBottomSeverity: SimFlagSeverity | null =
    belowBottomCount === 0
      ? null
      : runner.deepestBelowMm <= runner.depthSlackMm + 1e-6
        ? 'note'
        : 'warning';
  const finalMeasure = measureHeightfield(runner.hf);

  return {
    parsed,
    stock,
    tooLong: false,
    timeline,
    totalCutTimeSec,
    flags: runner.flags,
    belowBottomCount,
    deepestBelowMm: runner.deepestBelowMm,
    belowBottomSeverity,
    rapidInMaterialCount,
    finalRemovedVolumeMm3: finalMeasure.removedVolumeMm3,
  };
}

function emptyTooLongAnalysis(parsed: ParsedGcode, stock: CncStockBounds): CncSimulationAnalysis {
  return {
    parsed,
    stock,
    tooLong: true,
    timeline: [],
    totalCutTimeSec: 0,
    flags: [],
    belowBottomCount: 0,
    deepestBelowMm: 0,
    belowBottomSeverity: null,
    rapidInMaterialCount: 0,
    finalRemovedVolumeMm3: 0,
  };
}

/** Runs synchronous full G-code simulation analysis over a heightfield. */
export function analyzeCncGcode(
  gcode: string,
  stock: CncStockBounds,
  cellSizeOverrideMm?: number,
  depthSlackMm = DEFAULT_CNC_DEPTH_WARNING_SLACK_MM,
): CncSimulationAnalysis {
  const parsed = parseGcode(gcode);
  if (parsed.moves.length > CNC_SIM_MAX_MOVES) {
    return emptyTooLongAnalysis(parsed, stock);
  }
  const { timeline, totalCutTimeSec } = buildSimTimeline(parsed);
  const runner = createRunner(stock, cellSizeOverrideMm, depthSlackMm);
  for (let i = 0; i < parsed.moves.length; i += 1) {
    const move = parsed.moves[i];
    if (move) stepRunnerMove(runner, move, i);
  }
  return finalizeAnalysis(parsed, stock, timeline, totalCutTimeSec, runner);
}

export type AnalyzeCncGcodeAsyncOptions = {
  readonly depthSlackMm?: number | undefined;
  readonly chunkSize?: number | undefined;
  readonly cellSizeOverrideMm?: number | undefined;
  readonly isCancelled?: (() => boolean) | undefined;
  readonly onProgress?: ((done: number, total: number) => void) | undefined;
};

function yieldSlice(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

/** Runs chunked G-code simulation analysis with setTimeout(0) yields for cooperative worker cancellation. */
export async function analyzeCncGcodeAsync(
  gcode: string,
  stock: CncStockBounds,
  options?: AnalyzeCncGcodeAsyncOptions,
): Promise<CncSimulationAnalysis | null> {
  const parsed = parseGcode(gcode);
  if (options?.isCancelled?.()) return null;
  if (parsed.moves.length > CNC_SIM_MAX_MOVES) {
    return emptyTooLongAnalysis(parsed, stock);
  }
  const { timeline, totalCutTimeSec } = buildSimTimeline(parsed);
  const total = parsed.moves.length;
  options?.onProgress?.(0, total);
  if (options?.isCancelled?.()) return null;
  if (total > 0) {
    await yieldSlice();
    if (options?.isCancelled?.()) return null;
  }

  const runner = createRunner(stock, options?.cellSizeOverrideMm, options?.depthSlackMm);
  const chunkSize = Math.max(1, Math.floor(options?.chunkSize ?? CNC_SIM_CHUNK_SIZE));

  for (let idx = 0; idx < total;) {
    const chunkEnd = Math.min(total, idx + chunkSize);
    while (idx < chunkEnd) {
      const move = parsed.moves[idx];
      if (move) stepRunnerMove(runner, move, idx);
      idx += 1;
    }
    options?.onProgress?.(idx, total);
    if (options?.isCancelled?.()) return null;
    if (idx < total) {
      await yieldSlice();
      if (options?.isCancelled?.()) return null;
    }
  }

  return finalizeAnalysis(parsed, stock, timeline, totalCutTimeSec, runner);
}

function findTimelineMoveIndex(timeline: readonly SimTimelineMove[], timeSec: number): number {
  let lo = 0;
  let hi = timeline.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    const item = timeline[mid];
    if (item && timeSec >= item.endTimeSec) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  return lo;
}

function interpolatePoint(a: GcodePoint3Mm, b: GcodePoint3Mm, fraction: number): GcodePoint3Mm {
  return {
    x: a.x + (b.x - a.x) * fraction,
    y: a.y + (b.y - a.y) * fraction,
    z: a.z + (b.z - a.z) * fraction,
  };
}

function emptySimState(heightfield: SimHeightfield): CncSimState {
  return {
    timeSec: 0,
    moveIndex: 0,
    line: 0,
    tool: 1,
    toolPos: { x: 0, y: 0, z: 0 },
    removedVolumeMm3: 0,
    paintedCells: 0,
    heightfield,
  };
}

function endSimState(analysis: CncSimulationAnalysis, displayHf: SimHeightfield): CncSimState {
  const { timeline, totalCutTimeSec, parsed } = analysis;
  const last = timeline[timeline.length - 1];
  const measured = measureHeightfield(displayHf);
  return {
    timeSec: totalCutTimeSec,
    moveIndex: timeline.length - 1,
    line: parsed.totalLines || (last?.move.line ?? 0),
    tool: last?.move.tool ?? 1,
    toolPos: last?.move.to ?? { x: 0, y: 0, z: 0 },
    removedVolumeMm3: measured.removedVolumeMm3,
    paintedCells: measured.paintedCells,
    heightfield: displayHf,
  };
}

function moveFractionAtTime(tm: SimTimelineMove, timeSec: number): number {
  if (timeSec <= tm.motionStartSec) return 0;
  return tm.motionDurationSec > 0
    ? Math.max(0, Math.min(1, (timeSec - tm.motionStartSec) / tm.motionDurationSec))
    : 1;
}

/** Creates an incremental forward / rebuild-on-rewind heightfield playback engine. */
export function createSimPlaybackEngine(
  analysis: CncSimulationAnalysis,
  cellSizeOverrideMm?: number,
): SimPlaybackEngine {
  const baseHf = createSimHeightfield(analysis.stock, cellSizeOverrideMm);
  const displayHf = createSimHeightfield(analysis.stock, cellSizeOverrideMm);
  let appliedMoveCount = 0;

  const syncBaseToCompleted = (targetCompleted: number): void => {
    if (targetCompleted < appliedMoveCount) {
      resetSimHeightfield(baseHf);
      appliedMoveCount = 0;
    }
    while (appliedMoveCount < targetCompleted) {
      const tm = analysis.timeline[appliedMoveCount];
      if (tm && tm.move.kind === 'cut') {
        stampCutSegment(baseHf, tm.move.from, tm.move.to, tm.move.tool, 1);
      }
      appliedMoveCount += 1;
    }
    displayHf.cells.set(baseHf.cells);
  };

  const stateAt = (timeSeconds: number, forceMoveIndex?: number): CncSimState => {
    const { timeline, totalCutTimeSec } = analysis;
    if (timeline.length === 0) {
      syncBaseToCompleted(0);
      return emptySimState(displayHf);
    }
    const clampedTime = Math.max(0, Math.min(totalCutTimeSec, timeSeconds));
    if (forceMoveIndex === undefined && clampedTime >= totalCutTimeSec - 1e-9) {
      syncBaseToCompleted(timeline.length);
      return endSimState(analysis, displayHf);
    }
    const moveIndex =
      forceMoveIndex !== undefined
        ? Math.max(0, Math.min(timeline.length - 1, forceMoveIndex))
        : findTimelineMoveIndex(timeline, clampedTime);
    const tm = timeline[moveIndex];
    if (!tm) {
      syncBaseToCompleted(0);
      return emptySimState(displayHf);
    }
    syncBaseToCompleted(moveIndex);
    const frac = forceMoveIndex === undefined ? moveFractionAtTime(tm, clampedTime) : 0;
    if (frac > 0 && tm.move.kind === 'cut') {
      stampCutSegment(displayHf, tm.move.from, tm.move.to, tm.move.tool, frac);
    }
    const measured = measureHeightfield(displayHf);
    return {
      timeSec: forceMoveIndex !== undefined ? tm.startTimeSec : clampedTime,
      moveIndex,
      line: tm.move.line,
      tool: tm.move.tool,
      toolPos: frac > 0 ? interpolatePoint(tm.move.from, tm.move.to, frac) : tm.move.from,
      removedVolumeMm3: measured.removedVolumeMm3,
      paintedCells: measured.paintedCells,
      heightfield: displayHf,
    };
  };

  return { stateAt };
}

/** Formats total cut duration such as `5 min 58 s` or `42 s`. */
export function formatCutTimeLabel(totalSec: number): string {
  const rounded = Math.max(0, Math.round(totalSec));
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  if (mins === 0) return `${String(secs)} s`;
  return `${String(mins)} min ${String(secs)} s`;
}

/** Formats a clock timestamp as `MM:SS` (e.g. `01:53`). */
export function formatMmSs(seconds: number): string {
  const rounded = Math.max(0, Math.round(seconds));
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
