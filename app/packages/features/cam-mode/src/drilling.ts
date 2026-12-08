import type { CamStockBox, CamTool, CamToolpathSegment, ProjectDocument, Vec3Mm } from '@3da/core';
import { summarizeCamSegments, type CamToolpathResult } from './dropCutter';

export type CamDrillHole = {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly diameterMm: number;
  readonly depthMm: number;
};

export type CamDrillCycle = {
  readonly cycle: 'G81' | 'G83';
  readonly xMm: number;
  readonly yMm: number;
  readonly zBottomMm: number;
  readonly retractZMm: number;
  readonly peckMm: number;
  readonly feedMmMin: number;
};

export type DrillingToolpathInput = {
  readonly stock: CamStockBox;
  readonly tool: CamTool;
  readonly holes: readonly CamDrillHole[];
  readonly peckDepthMm: number;
  readonly safeZMm: number;
};

export type DrillingToolpathResult = CamToolpathResult & {
  readonly cycles: readonly CamDrillCycle[];
};

/** Extracts hole coordinates and depths from HoleFeature entries in the active component. */
export function detectPartHoles(doc: ProjectDocument, stockHeightMm = 10): CamDrillHole[] {
  const out: CamDrillHole[] = [];
  const comp = doc.nodes[doc.activeComponentId];
  if (!comp || comp.kind !== 'component') return out;
  let seq = 1;
  for (const feat of comp.features) {
    if (feat.suppressed || feat.kind !== 'hole') continue;
    const depthMm = feat.depth === 'through' ? stockHeightMm : Math.max(1, feat.depth);
    for (const pt of feat.pointsMm) {
      out.push({
        id: `hole-${String(seq)}`,
        x: pt.x,
        y: pt.y,
        diameterMm: feat.diameterMm,
        depthMm,
      });
      seq += 1;
    }
  }
  return out;
}

/** Generates rapid positioning + G81 standard or G83 peck drilling segments & cycles. */
export function generateDrillingToolpath(input: DrillingToolpathInput): DrillingToolpathResult {
  const safeZ = input.stock.max.z + input.safeZMm;
  const topZ = input.stock.max.z + 0.5;
  const peck = Math.max(0, input.peckDepthMm);
  const usePeck = peck > 0;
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
    if (usePeck) {
      let curZ = topZ;
      while (curZ > targetZ + 1e-4) {
        const nextZ = Math.max(targetZ, curZ - peck);
        const bottom: Vec3Mm = { x: hole.x, y: hole.y, z: nextZ };
        segments.push({ start: { x: hole.x, y: hole.y, z: curZ }, end: bottom, kind: 'plunge' });
        segments.push({ start: bottom, end: startCut, kind: 'rapid' });
        curZ = nextZ;
      }
    } else {
      const bottom: Vec3Mm = { x: hole.x, y: hole.y, z: targetZ };
      segments.push({ start: startCut, end: bottom, kind: 'plunge' });
      segments.push({ start: bottom, end: startCut, kind: 'rapid' });
    }
    segments.push({ start: startCut, end: hover, kind: 'rapid' });
    pos = hover;
    cycles.push({
      cycle: usePeck ? 'G83' : 'G81',
      xMm: hole.x,
      yMm: hole.y,
      zBottomMm: targetZ,
      retractZMm: topZ,
      peckMm: peck,
      feedMmMin: input.tool.plungeMmMin,
    });
  }
  const summary = summarizeCamSegments(segments, input.tool.plungeMmMin, input.holes.length);
  return { ...summary, cycles };
}
