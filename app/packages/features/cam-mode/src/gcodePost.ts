import type {
  CamOperation,
  CamStockBox,
  CamStockSetup,
  CamTool,
  CamToolpathSegment,
  Vec3Mm,
} from '@3da/core';
import type { CamDrillCycle } from './drilling';

export type GenerateGcodeInput = {
  readonly setup: CamStockSetup;
  readonly tool: CamTool;
  readonly operation: CamOperation;
  readonly stock: CamStockBox;
  readonly segments: readonly CamToolpathSegment[];
  readonly drillCycles?: readonly CamDrillCycle[] | undefined;
};

function fmt(n: number): string {
  return n.toFixed(3);
}

function wcsPt(pt: Vec3Mm, origin: Vec3Mm): Vec3Mm {
  return { x: pt.x - origin.x, y: pt.y - origin.y, z: pt.z - origin.z };
}

function buildHeader(setup: CamStockSetup, tool: CamTool, operation: CamOperation): string[] {
  const toolLine =
    setup.machine === 'grbl'
      ? `(Tool T${String(tool.toolNumber)} - no auto tool changer)`
      : setup.machine === 'linuxcnc'
        ? `T${String(tool.toolNumber)} M6 G43 H${String(tool.toolNumber)}`
        : `T${String(tool.toolNumber)} M6`;
  return [
    '%',
    `(3DAnywhere CAM - ${operation.name})`,
    `(Post: ${setup.machine} | Tool: T${String(tool.toolNumber)} ${tool.name})`,
    'G21',
    'G90',
    'G17',
    setup.machine === 'linuxcnc' ? 'G64 P0.05' : 'G94',
    setup.wcsCode,
    toolLine,
    `M3 S${String(Math.round(tool.spindleRpm))}`,
  ];
}

function appendDrillCycleLines(
  lines: string[],
  cycles: readonly CamDrillCycle[],
  origin: Vec3Mm,
): void {
  let active = false;
  for (const c of cycles) {
    const x = fmt(c.xMm - origin.x);
    const y = fmt(c.yMm - origin.y);
    const z = fmt(c.zBottomMm - origin.z);
    const r = fmt(c.retractZMm - origin.z);
    if (!active) {
      const q = c.cycle === 'G83' ? ` Q${fmt(c.peckMm)}` : '';
      lines.push(`G98 ${c.cycle} X${x} Y${y} Z${z} R${r}${q} F${String(Math.round(c.feedMmMin))}`);
      active = true;
    } else {
      lines.push(`X${x} Y${y}`);
    }
  }
  if (active) lines.push('G80');
}

/** Deterministic `.nc` G-code post-processor (`carvera-air`, `grbl`, `linuxcnc`, G54-G56, G81/G83). */
export function generateCamGcode(input: GenerateGcodeInput): string {
  const { setup, tool, operation, stock, segments, drillCycles } = input;
  const lines = buildHeader(setup, tool, operation);
  if (drillCycles && drillCycles.length > 0) {
    appendDrillCycleLines(lines, drillCycles, stock.wcsOriginMm);
    lines.push(`G0 Z${fmt(setup.safeZMm)}`, 'M5', 'M30', '%');
    return `${lines.join('\n')}\n`;
  }
  let prevRate = -1;
  let lastEnd: Vec3Mm | null = null;
  for (const seg of segments) {
    const start = wcsPt(seg.start, stock.wcsOriginMm);
    const end = wcsPt(seg.end, stock.wcsOriginMm);
    if (
      !lastEnd ||
      Math.hypot(start.x - lastEnd.x, start.y - lastEnd.y, start.z - lastEnd.z) > 1e-4
    ) {
      lines.push(`G0 X${fmt(start.x)} Y${fmt(start.y)} Z${fmt(start.z)}`);
    }
    if (seg.kind === 'rapid') {
      lines.push(`G0 X${fmt(end.x)} Y${fmt(end.y)} Z${fmt(end.z)}`);
    } else {
      const rate = Math.round(seg.kind === 'plunge' ? tool.plungeMmMin : tool.feedMmMin);
      const feedPart = rate !== prevRate ? ` F${String(rate)}` : '';
      prevRate = rate;
      lines.push(`G1 X${fmt(end.x)} Y${fmt(end.y)} Z${fmt(end.z)}${feedPart}`);
    }
    lastEnd = end;
  }
  lines.push(`G0 Z${fmt(setup.safeZMm)}`, 'M5', 'M30', '%');
  return `${lines.join('\n')}\n`;
}
