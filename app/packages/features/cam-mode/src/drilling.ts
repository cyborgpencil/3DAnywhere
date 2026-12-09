import type { CamStockBox, CamTool, CamToolpathSegment, Vec3Mm } from '@3da/core';
import type { CamDrillHole } from './camDefaults';
import { summarizeCamSegments, type CamToolpathResult } from './dropCutter';

export { detectPartHoles, type CamDrillHole } from './camDefaults';

export type CamDrillCycleKind = 'G73' | 'G81' | 'G82' | 'G83';

export type CamDrillCycle = {
  readonly cycle: CamDrillCycleKind;
  readonly xMm: number;
  readonly yMm: number;
  readonly zBottomMm: number;
  readonly retractZMm: number;
  readonly peckMm: number;
  readonly feedMmMin: number;
  readonly dwellSec?: number | undefined;
  readonly chipBreakRetractMm?: number | undefined;
  readonly safeZMm?: number | undefined;
};

export type DrillingToolpathInput = {
  readonly stock: CamStockBox;
  readonly tool: CamTool;
  readonly holes: readonly CamDrillHole[];
  readonly peckDepthMm: number;
  readonly safeZMm: number;
  readonly cycleKind?: CamDrillCycleKind | undefined;
  readonly dwellSec?: number | undefined;
  readonly chipBreakRetractMm?: number | undefined;
};

export type DrillingToolpathResult = CamToolpathResult & {
  readonly cycles: readonly CamDrillCycle[];
};

function resolveCycleKind(input: DrillingToolpathInput, peck: number): CamDrillCycleKind {
  if (input.cycleKind) return input.cycleKind;
  if (peck > 0) return 'G83';
  if (input.dwellSec && input.dwellSec > 0) return 'G82';
  return 'G81';
}

function appendHoleSegments(
  segments: CamToolpathSegment[],
  x: number,
  y: number,
  topZ: number,
  targetZ: number,
  cycle: CamDrillCycleKind,
  peck: number,
  chipBreakRetractMm: number,
): void {
  const startCut: Vec3Mm = { x, y, z: topZ };
  if ((cycle === 'G83' || cycle === 'G73') && peck > 0) {
    let curZ = topZ;
    while (curZ > targetZ + 1e-4) {
      const nextZ = Math.max(targetZ, curZ - peck);
      const bottom: Vec3Mm = { x, y, z: nextZ };
      segments.push({ start: { x, y, z: curZ }, end: bottom, kind: 'plunge' });
      const retractTo =
        cycle === 'G73' && nextZ > targetZ + 1e-4
          ? Math.min(topZ, nextZ + chipBreakRetractMm)
          : topZ;
      segments.push({ start: bottom, end: { x, y, z: retractTo }, kind: 'rapid' });
      curZ = nextZ;
      if (nextZ <= targetZ + 1e-4) break;
    }
    return;
  }
  const bottom: Vec3Mm = { x, y, z: targetZ };
  segments.push({ start: startCut, end: bottom, kind: 'plunge' });
  segments.push({ start: bottom, end: startCut, kind: 'rapid' });
}

/** Generates rapid positioning + standard/dwell/peck/chip-break drilling segments & cycles. */
export function generateDrillingToolpath(input: DrillingToolpathInput): DrillingToolpathResult {
  const safeZ = input.stock.max.z + input.safeZMm;
  const topZ = input.stock.max.z + 0.5;
  const peck = Math.max(0, input.peckDepthMm);
  const chipBreakRetractMm = Math.max(0.2, input.chipBreakRetractMm ?? 1.0);
  const cycle = resolveCycleKind(input, peck);
  const segments: CamToolpathSegment[] = [];
  const cycles: CamDrillCycle[] = [];
  let pos: Vec3Mm = { x: 0, y: 0, z: safeZ };

  for (const hole of input.holes) {
    const hover: Vec3Mm = { x: hole.x, y: hole.y, z: safeZ };
    if (Math.hypot(hover.x - pos.x, hover.y - pos.y) > 1e-4) {
      segments.push({ start: pos, end: hover, kind: 'rapid' });
    }
    const startCut: Vec3Mm = { x: hole.x, y: hole.y, z: topZ };
    segments.push({ start: hover, end: startCut, kind: 'rapid' });
    const targetZ = Math.max(input.stock.min.z - 0.5, input.stock.max.z - hole.depthMm);
    appendHoleSegments(segments, hole.x, hole.y, topZ, targetZ, cycle, peck, chipBreakRetractMm);
    segments.push({ start: startCut, end: hover, kind: 'rapid' });
    pos = hover;
    cycles.push({
      cycle,
      xMm: hole.x,
      yMm: hole.y,
      zBottomMm: targetZ,
      retractZMm: topZ,
      peckMm: peck,
      feedMmMin: input.tool.plungeMmMin,
      dwellSec: input.dwellSec,
      chipBreakRetractMm,
      safeZMm: safeZ,
    });
  }
  const summary = summarizeCamSegments(segments, input.tool.plungeMmMin, input.holes.length);
  return { ...summary, cycles };
}
