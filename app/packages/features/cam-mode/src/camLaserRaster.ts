import type { CamToolpathSegment } from '@3da/core';
import type { CamEngineHooks } from './computeEngine';
import type { LaserImageInput, LaserToolpathOutput } from './camLaserEngine';
import {
  generateLaserFrameGcode,
  generateLaserGcode,
  scaleLaserPowerS,
  summarizeLaserSegments,
} from './camLaserEngine';

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, v));
}

function applyFloydSteinbergDither(buf: Float32Array, w: number, h: number): void {
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const idx = y * w + x;
      const oldVal = buf[idx] ?? 0;
      const nextVal = oldVal >= 128 ? 255 : 0;
      buf[idx] = nextVal;
      const err = oldVal - nextVal;
      if (x + 1 < w) buf[idx + 1] = (buf[idx + 1] ?? 0) + (err * 7) / 16;
      if (y + 1 < h) {
        if (x > 0) buf[(y + 1) * w + (x - 1)] = (buf[(y + 1) * w + (x - 1)] ?? 0) + (err * 3) / 16;
        buf[(y + 1) * w + x] = (buf[(y + 1) * w + x] ?? 0) + (err * 5) / 16;
        if (x + 1 < w) buf[(y + 1) * w + (x + 1)] = (buf[(y + 1) * w + (x + 1)] ?? 0) + err / 16;
      }
    }
  }
}

function sampleRowRunS(
  buf: Float32Array,
  row: number,
  col: number,
  w: number,
  ltr: boolean,
  binary: boolean,
  maxS: number,
): number {
  const sampleCol = ltr ? col : w - 1 - col;
  const val = buf[row * w + sampleCol] ?? 0;
  if (binary) return val >= 128 ? maxS : 0;
  return Math.round((clampByte(val) / 255) * maxS);
}

function emitRasterRow(args: {
  readonly buf: Float32Array;
  readonly row: number;
  readonly w: number;
  readonly h: number;
  readonly dxMm: number;
  readonly dyMm: number;
  readonly originX: number;
  readonly originY: number;
  readonly binary: boolean;
  readonly maxS: number;
  readonly segments: CamToolpathSegment[];
}): void {
  const { buf, row, w, h, dxMm, dyMm, originX, originY, binary, maxS, segments } = args;
  const y = originY + (h - 1 - row) * dyMm;
  const ltr = row % 2 === 0;
  let col = 0;
  while (col < w) {
    const runS = sampleRowRunS(buf, row, col, w, ltr, binary, maxS);
    let endCol = col + 1;
    while (endCol < w) {
      const nextS = sampleRowRunS(buf, row, endCol, w, ltr, binary, maxS);
      if (Math.abs(nextS - runS) > (binary ? 0 : 40)) break;
      endCol += 1;
    }
    const xStart = originX + (ltr ? col * dxMm : (w - col) * dxMm);
    const xEnd = originX + (ltr ? endCol * dxMm : (w - endCol) * dxMm);
    if (runS > 0) {
      const prev = segments[segments.length - 1]?.end ?? { x: 0, y: 0, z: 0 };
      if (Math.hypot(xStart - prev.x, y - prev.y) > 1e-3) {
        segments.push({ start: prev, end: { x: xStart, y, z: 0 }, kind: 'rapid', laserPowerS: 0 });
      }
      segments.push({
        start: { x: xStart, y, z: 0 },
        end: { x: xEnd, y, z: 0 },
        kind: 'feed',
        laserPowerS: runS,
      });
    }
    col = endCol;
  }
}

/** Generates grayscale or Floyd-Steinberg halftone raster laser toolpaths. */
export function generateLaserImageToolpath(
  input: LaserImageInput,
  hooks?: CamEngineHooks,
): LaserToolpathOutput {
  const w = Math.max(4, Math.min(256, Math.round(input.widthPx)));
  const h = Math.max(4, Math.min(256, Math.round(input.heightPx)));
  const buf = new Float32Array(w * h);
  for (let i = 0; i < w * h; i += 1) {
    buf[i] = clampByte(input.grayscale[i] ?? ((i % w) / w) * 200);
  }
  const binary = input.imageMode === 'halftone';
  if (binary) applyFloydSteinbergDither(buf, w, h);

  const maxS = scaleLaserPowerS(input.powerPct);
  const dxMm = Math.max(0.05, input.widthMm / w);
  const dyMm = Math.max(0.05, input.heightMm / h);
  const segments: CamToolpathSegment[] = [];
  for (let row = 0; row < h; row += 1) {
    if (hooks?.isCancelled()) break;
    emitRasterRow({
      buf,
      row,
      w,
      h,
      dxMm,
      dyMm,
      originX: input.originMm.x,
      originY: input.originMm.y,
      binary,
      maxS,
      segments,
    });
  }

  const summary = summarizeLaserSegments(segments, input.speedMmMin);
  const gcodeText = generateLaserGcode({
    machine: input.machine,
    segments,
    speedMmMin: input.speedMmMin,
    powerMode: input.powerMode,
    powerPct: input.powerPct,
  });
  const frameGcodeText = generateLaserFrameGcode({
    machine: input.machine,
    minMm: summary.minMm,
    maxMm: summary.maxMm,
    speedMmMin: input.speedMmMin,
  });
  return {
    segments,
    passCount: 1,
    cutLengthMm: summary.cutLengthMm,
    rapidLengthMm: summary.rapidLengthMm,
    estMinutes: summary.estMinutes,
    gcodeText,
    frameGcodeText,
    holesFirstApplied: true,
    boundsMinMm: summary.minMm,
    boundsMaxMm: summary.maxMm,
  };
}
