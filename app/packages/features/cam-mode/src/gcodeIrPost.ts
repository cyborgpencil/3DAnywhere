import type { CamOperation, CamStockSetup, CamTool, Vec3Mm } from '@3da/core';
import { CAM_IR_MOVE, type CamToolpathIR } from './toolpathIr';

function fmt(n: number): string {
  if (!Number.isFinite(n)) {
    throw new Error('Non-finite coordinate encountered in G-code post.');
  }
  return n.toFixed(3);
}

function validateFeed(feedMmMin: number): number {
  if (!Number.isFinite(feedMmMin) || feedMmMin <= 0) {
    throw new Error(`Invalid cutting feed rate (${String(feedMmMin)} mm/min); must be > 0.`);
  }
  return Math.round(feedMmMin);
}

function ensureG94(lines: string[], state: { feedMode: 'G93' | 'G94'; prevRate: number }): void {
  if (state.feedMode === 'G94') return;
  lines.push('G94');
  state.feedMode = 'G94';
  state.prevRate = -1;
}

/** Emits arc-aware (`G0`/`G1`/`G2`/`G3`/`G4`) G-code lines directly from a `CamToolpathIR`. */
export function appendToolpathIrLines(
  lines: string[],
  ir: CamToolpathIR,
  tool: CamTool,
  origin: Vec3Mm,
  setup?: CamStockSetup,
  operation?: CamOperation,
): void {
  if (
    setup?.machine === 'grbl' &&
    (ir.endADeg !== undefined ||
      operation?.kind === 'rotary-indexed' ||
      operation?.kind === 'rotary-wrap')
  ) {
    throw new Error('GRBL 1.1 dialect does not support A-axis rotary moves (error:20 guard).');
  }
  const state = { feedMode: 'G94' as 'G93' | 'G94', prevRate: -1 };
  let lastA: number | undefined;
  for (let idx = 0; idx < ir.moveCount; idx += 1) {
    const kind = ir.moveKinds[idx] ?? CAM_IR_MOVE.FEED;
    const x = (ir.endXyz[idx * 3] ?? 0) - origin.x;
    const y = (ir.endXyz[idx * 3 + 1] ?? 0) - origin.y;
    const z = (ir.endXyz[idx * 3 + 2] ?? 0) - origin.z;
    const aVal = ir.endADeg?.[idx];
    const aSuffix = aVal !== undefined && aVal !== lastA ? ` A${fmt(aVal)}` : '';

    if (kind === CAM_IR_MOVE.DWELL) {
      const sec = Math.max(0, ir.dwells[idx] ?? 0);
      lines.push(`G4 P${fmt(sec)}`);
      continue;
    }
    if (kind === CAM_IR_MOVE.RAPID) {
      ensureG94(lines, state);
      lines.push(`G0 X${fmt(x)} Y${fmt(y)} Z${fmt(z)}${aSuffix}`);
      lastA = aVal ?? lastA;
      continue;
    }

    ensureG94(lines, state);
    const defaultRate = kind === CAM_IR_MOVE.PLUNGE ? tool.plungeMmMin : tool.feedMmMin;
    const rawRate = ir.feeds[idx];
    const rate = validateFeed(rawRate && rawRate > 0 ? rawRate : defaultRate);
    const feedPart = rate !== state.prevRate ? ` F${String(rate)}` : '';
    state.prevRate = rate;

    if (kind === CAM_IR_MOVE.ARC_CW || kind === CAM_IR_MOVE.ARC_CCW) {
      const iOff = ir.arcCenterIJ[idx * 2] ?? 0;
      const jOff = ir.arcCenterIJ[idx * 2 + 1] ?? 0;
      const gArc = kind === CAM_IR_MOVE.ARC_CW ? 'G2' : 'G3';
      lines.push(`${gArc} X${fmt(x)} Y${fmt(y)} Z${fmt(z)} I${fmt(iOff)} J${fmt(jOff)}${feedPart}`);
    } else {
      lines.push(`G1 X${fmt(x)} Y${fmt(y)} Z${fmt(z)}${aSuffix}${feedPart}`);
    }
    lastA = aVal ?? lastA;
  }
}
