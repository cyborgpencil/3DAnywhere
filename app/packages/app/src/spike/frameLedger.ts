// Frame-time ledger math for the /spike device harness.
// Pure: the browser runner and the tests share one definition of p50, p95, p99 and dropped frames.

/** Desktop frame budget (ARCHITECTURE.md section 16). A frame slower than this is dropped. */
export const FRAME_BUDGET_MS = 16.7;

export const LEDGER_TRIANGLE_COUNTS = [10_000, 50_000, 100_000, 500_000] as const;

export const LEDGER_GESTURES = ['orbit', 'pan', 'zoom'] as const;

export type FrameGesture = (typeof LEDGER_GESTURES)[number];

/** Gesture passes collect this many frames, or stop at the timeout, whichever comes first. */
export const LEDGER_TARGET_FRAMES = 90;

/** Wall-clock cap for one gesture so a slow GPU still finishes the ledger. */
export const LEDGER_GESTURE_TIMEOUT_MS = 20_000;

/** Frames dropped from the start of each gesture so shader compile is not the p50. */
export const LEDGER_WARMUP_FRAMES = 3;

/** Sustained orbit length on the button. Smoke and tests pass a shorter duration. */
export const LEDGER_SUSTAIN_MS = 5 * 60 * 1000;

export const LEDGER_SUSTAIN_TRIANGLES = 100_000;

export type FrameSampleStats = {
  readonly frames: number;
  readonly p50Ms: number;
  readonly p95Ms: number;
  readonly p99Ms: number;
  readonly maxMs: number;
  readonly droppedFramePct: number;
  readonly longTasks: number;
  readonly longTaskTotalMs: number;
};

export type FrameLedgerRow = FrameSampleStats & {
  readonly triangles: number;
  readonly gesture: FrameGesture;
  readonly meshBuildMs: number;
  readonly timedOut: boolean;
  readonly longTaskSupported: boolean;
};

export type FrameLedger = {
  readonly kind: 'frame-time-ledger';
  readonly frameBudgetMs: typeof FRAME_BUDGET_MS;
  readonly note: string;
  readonly softwareRenderer: boolean;
  readonly renderer: string;
  readonly pixelRatio: number;
  readonly pixelRatioUsed: number;
  readonly bufferWidth: number;
  readonly bufferHeight: number;
  readonly warmupFrames: number;
  readonly rows: readonly FrameLedgerRow[];
  readonly sustained: FrameLedgerRow | null;
};

export const FRAME_LEDGER_NOTE =
  'Frame times are for this browser tab. Software WebGL (llvmpipe, SwiftShader, or a headless VM) is not phone or desktop GPU data.';

const round2 = (n: number): number => Math.round(n * 100) / 100;

/** Reads the abort flag without the checker treating it as always false. */
export function isAbortRequested(signal: AbortSignal): boolean {
  return signal.aborted;
}

/** Nearest-rank percentile. `sorted` must be ascending. Empty input is 0. */
export function percentile(sorted: readonly number[], q: number): number {
  if (sorted.length === 0) return 0;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1));
  return sorted[index] ?? 0;
}

export function summarizeFrames(
  deltasMs: readonly number[],
  longTaskMs: readonly number[],
): FrameSampleStats {
  const sorted = [...deltasMs].sort((a, b) => a - b);
  const dropped = sorted.reduce((count, ms) => (ms > FRAME_BUDGET_MS ? count + 1 : count), 0);
  const droppedFramePct = sorted.length === 0 ? 0 : (dropped / sorted.length) * 100;
  return {
    frames: sorted.length,
    p50Ms: round2(percentile(sorted, 0.5)),
    p95Ms: round2(percentile(sorted, 0.95)),
    p99Ms: round2(percentile(sorted, 0.99)),
    maxMs: round2(sorted[sorted.length - 1] ?? 0),
    droppedFramePct: round2(droppedFramePct),
    longTasks: longTaskMs.length,
    longTaskTotalMs: round2(longTaskMs.reduce((sum, ms) => sum + ms, 0)),
  };
}

const CSV_HEADER = [
  'section',
  'triangles',
  'gesture',
  'frames',
  'p50Ms',
  'p95Ms',
  'p99Ms',
  'maxMs',
  'droppedFramePct',
  'longTasks',
  'longTaskTotalMs',
  'meshBuildMs',
  'timedOut',
  'longTaskSupported',
].join(',');

function csvRow(section: string, row: FrameLedgerRow): string {
  return [
    section,
    String(row.triangles),
    row.gesture,
    String(row.frames),
    String(row.p50Ms),
    String(row.p95Ms),
    String(row.p99Ms),
    String(row.maxMs),
    String(row.droppedFramePct),
    String(row.longTasks),
    String(row.longTaskTotalMs),
    String(row.meshBuildMs),
    row.timedOut ? 'yes' : 'no',
    row.longTaskSupported ? 'yes' : 'no',
  ].join(',');
}

/** CSV the owner can paste into a spreadsheet. Gesture rows, then the sustained row when present. */
export function frameLedgerToCsv(ledger: FrameLedger): string {
  const lines = [CSV_HEADER];
  for (const row of ledger.rows) lines.push(csvRow('gesture', row));
  if (ledger.sustained) lines.push(csvRow('sustained', ledger.sustained));
  return `${lines.join('\n')}\n`;
}

export function frameLedgerToJson(ledger: FrameLedger): string {
  return `${JSON.stringify(ledger, null, 2)}\n`;
}
