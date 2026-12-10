import type { CamPostFlavor, Vec2Mm } from '@3da/core';
import { getMachineProfile } from './machineProfiles';
import { XTOOL_D1_PRO_MAX_S, XTOOL_D1_PRO_Y_ACCEL_MM_S2 } from './camLaserEngine';

export type LaserSimWarning = {
  readonly line: number;
  readonly code: 'OUT_OF_WORK_AREA' | 'REMOTE_READ_FORBIDDEN';
  readonly message: string;
};

export type LaserSimulationResult = {
  readonly width: number;
  readonly height: number;
  readonly originMm: Vec2Mm;
  readonly cellSizeMm: number;
  readonly burnGrid: Uint8Array;
  readonly burnAreaMm2: number;
  readonly maxPowerPct: number;
  readonly cutLengthMm: number;
  readonly rapidLengthMm: number;
  readonly estMinutes: number;
  readonly totalMoves: number;
  readonly executedMoves: number;
  readonly warnings: readonly LaserSimWarning[];
};

type ParsedLaserMove = {
  readonly line: number;
  readonly rapid: boolean;
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
  readonly powerS: number;
  readonly feedMmMin: number;
};

function parseAxisWord(line: string, key: string): number | null {
  const match = new RegExp(`\\b${key}(-?(?:\\d+\\.?\\d*|\\.\\d+))`).exec(line);
  return match ? Number(match[1]) : null;
}

/** Parses exported laser G-code into discrete burn/rapid spans and estimates job timing. */
export function parseLaserGcodeMoves(
  gcodeText: string,
  workAreaMm: { readonly x: number; readonly y: number },
): { readonly moves: readonly ParsedLaserMove[]; readonly warnings: readonly LaserSimWarning[] } {
  const moves: ParsedLaserMove[] = [];
  const warnings: LaserSimWarning[] = [];
  let curX = 0;
  let curY = 0;
  let modalG = 0;
  let modalS = 0;
  let modalF = 1200;
  let laserOn = false;

  const lines = gcodeText.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const raw = (lines[i] ?? '').split(';')[0]?.trim().toUpperCase() ?? '';
    if (!raw) continue;
    if (/\bM0*5\b/.test(raw)) {
      laserOn = false;
      modalS = 0;
    }
    const gVal = parseAxisWord(raw, 'G');
    if (gVal === 0 || gVal === 1) modalG = gVal;
    const sVal = parseAxisWord(raw, 'S');
    if (sVal !== null) modalS = sVal;
    const fVal = parseAxisWord(raw, 'F');
    if (fVal !== null && fVal > 0) modalF = fVal;
    if (/\bM0*[34]\b/.test(raw)) laserOn = modalS > 0;

    const nextX = parseAxisWord(raw, 'X');
    const nextY = parseAxisWord(raw, 'Y');
    if (nextX === null && nextY === null) continue;
    const x1 = nextX ?? curX;
    const y1 = nextY ?? curY;
    if (
      (x1 < -0.5 || y1 < -0.5 || x1 > workAreaMm.x + 0.5 || y1 > workAreaMm.y + 0.5) &&
      warnings.length < 10
    ) {
      warnings.push({
        line: i + 1,
        code: 'OUT_OF_WORK_AREA',
        message: `Move (${x1.toFixed(1)}, ${y1.toFixed(1)}) outside ${String(workAreaMm.x)}x${String(workAreaMm.y)} mm bed.`,
      });
    }
    const effectivePower = modalG === 1 && (laserOn || modalS > 0) ? modalS : 0;
    moves.push({
      line: i + 1,
      rapid: modalG === 0 || effectivePower <= 0,
      x0: curX,
      y0: curY,
      x1,
      y1,
      powerS: effectivePower,
      feedMmMin: modalF,
    });
    curX = x1;
    curY = y1;
  }
  return { moves, warnings };
}

function computeBurnBounds(moves: readonly ParsedLaserMove[]): {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
} {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const m of moves) {
    if (m.rapid) continue;
    minX = Math.min(minX, m.x0, m.x1);
    minY = Math.min(minY, m.y0, m.y1);
    maxX = Math.max(maxX, m.x0, m.x1);
    maxY = Math.max(maxY, m.y0, m.y1);
  }
  return Number.isFinite(minX)
    ? { minX, minY, maxX, maxY }
    : { minX: 0, minY: 0, maxX: 60, maxY: 60 };
}

function rasterizeBurnMove(
  m: ParsedLaserMove,
  grid: Uint8Array,
  dims: {
    readonly width: number;
    readonly height: number;
    readonly originMm: Vec2Mm;
    readonly cellSizeMm: number;
  },
): void {
  const dist = Math.hypot(m.x1 - m.x0, m.y1 - m.y0);
  const addVal = Math.max(12, Math.round((m.powerS / XTOOL_D1_PRO_MAX_S) * 190));
  const steps = Math.max(1, Math.ceil(dist / (dims.cellSizeMm * 0.5)));
  for (let s = 0; s <= steps; s += 1) {
    const t = s / steps;
    const gx = Math.floor((m.x0 + (m.x1 - m.x0) * t - dims.originMm.x) / dims.cellSizeMm);
    const gy = Math.floor((m.y0 + (m.y1 - m.y0) * t - dims.originMm.y) / dims.cellSizeMm);
    if (gx >= 0 && gx < dims.width && gy >= 0 && gy < dims.height) {
      const idx = gy * dims.width + gx;
      grid[idx] = Math.min(255, (grid[idx] ?? 0) + addVal);
    }
  }
}

/** Simulates burn accumulation on material directly from exported G-code up to `progress01`. */
export function simulateLaserGcode(args: {
  readonly machine: CamPostFlavor;
  readonly gcodeText: string;
  readonly progress01?: number | undefined;
  readonly maxGridDim?: number | undefined;
}): LaserSimulationResult {
  const profile = getMachineProfile(args.machine);
  const progress = Math.max(0, Math.min(1, args.progress01 ?? 1));
  const { moves, warnings } = parseLaserGcodeMoves(args.gcodeText, profile.workAreaMm);
  const bounds = computeBurnBounds(moves);
  const originMm = { x: Math.max(0, bounds.minX - 4), y: Math.max(0, bounds.minY - 4) };
  const spanX = Math.max(20, bounds.maxX - originMm.x + 4);
  const spanY = Math.max(20, bounds.maxY - originMm.y + 4);
  const cellSizeMm = Math.max(
    0.25,
    Math.max(spanX, spanY) / Math.max(32, Math.min(180, args.maxGridDim ?? 120)),
  );
  const width = Math.max(16, Math.ceil(spanX / cellSizeMm));
  const height = Math.max(16, Math.ceil(spanY / cellSizeMm));
  const burnGrid = new Uint8Array(width * height);

  const count = Math.round(moves.length * progress);
  let cutLen = 0;
  let rapidLen = 0;
  let burnSec = 0;
  let yTurns = 0;
  let peakS = 0;
  for (let idx = 0; idx < count; idx += 1) {
    const m = moves[idx];
    if (!m) continue;
    const dist = Math.hypot(m.x1 - m.x0, m.y1 - m.y0);
    if (m.rapid) {
      rapidLen += dist;
      burnSec += (dist / 6000) * 60;
      if (Math.abs(m.y1 - m.y0) > 0.02) yTurns += 1;
      continue;
    }
    cutLen += dist;
    burnSec += (dist / Math.max(30, m.feedMmMin)) * 60;
    if (m.powerS > peakS) peakS = m.powerS;
    rasterizeBurnMove(m, burnGrid, { width, height, originMm, cellSizeMm });
  }
  const accelSec = yTurns * (1200 / 60 / XTOOL_D1_PRO_Y_ACCEL_MM_S2);
  let litCells = 0;
  for (const cell of burnGrid) {
    if (cell > 0) litCells += 1;
  }
  return {
    width,
    height,
    originMm,
    cellSizeMm: Number(cellSizeMm.toFixed(3)),
    burnGrid,
    burnAreaMm2: Number((litCells * cellSizeMm * cellSizeMm).toFixed(2)),
    maxPowerPct: Math.round((peakS / XTOOL_D1_PRO_MAX_S) * 100),
    cutLengthMm: Number(cutLen.toFixed(2)),
    rapidLengthMm: Number(rapidLen.toFixed(2)),
    estMinutes: Number(((burnSec + accelSec) / 60).toFixed(3)),
    totalMoves: moves.length,
    executedMoves: count,
    warnings,
  };
}
