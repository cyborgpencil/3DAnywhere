import type {
  CamOperation,
  CamStockBox,
  CamStockSetup,
  CamTool,
  CamToolpathSegment,
  Vec3Mm,
} from '@3da/core';

export type GenerateGcodeInput = {
  readonly setup: CamStockSetup;
  readonly tool: CamTool;
  readonly operation: CamOperation;
  readonly stock: CamStockBox;
  readonly segments: readonly CamToolpathSegment[];
};

function fmt(n: number): string {
  return n.toFixed(3);
}

function wcsPt(pt: Vec3Mm, origin: Vec3Mm): Vec3Mm {
  return { x: pt.x - origin.x, y: pt.y - origin.y, z: pt.z - origin.z };
}

/** Deterministic `.nc` G-code post-processor (`carvera-air`, `grbl`, `linuxcnc`). */
export function generateCamGcode(input: GenerateGcodeInput): string {
  const { setup, tool, operation, stock, segments } = input;
  const lines: string[] = [
    '%',
    `(3DAnywhere CAM - ${operation.name})`,
    `(Post: ${setup.machine} | Tool: T${String(tool.toolNumber)} ${tool.name})`,
    'G21',
    'G90',
    'G17',
    setup.machine === 'linuxcnc' ? 'G64 P0.05' : 'G94',
    setup.wcsCode,
    setup.machine === 'grbl'
      ? `(Tool T${String(tool.toolNumber)})`
      : `T${String(tool.toolNumber)} M6`,
    `M3 S${String(Math.round(tool.spindleRpm))}`,
  ];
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
