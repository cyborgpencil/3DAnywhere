import type { ElectronicsProjectData, SchematicBus } from '@3da/core';
import { roundMm } from './geometry';

/**
 * Parses ranged and comma-separated bus expressions into concrete net-label members.
 * Examples:
 * - `DATA[0..7]` -> `['DATA0', 'DATA1', ..., 'DATA7']`
 * - `ADDR[3..0]` -> `['ADDR3', 'ADDR2', 'ADDR1', 'ADDR0']`
 * - `SPI:MOSI,MISO,SCK,CS` -> `['MOSI', 'MISO', 'SCK', 'CS']`
 */
export function parseBusMembers(spec: string): readonly string[] {
  const trimmed = spec.trim();
  if (!trimmed) return [];
  const colonIdx = trimmed.indexOf(':');
  const body = colonIdx >= 0 ? trimmed.slice(colonIdx + 1) : trimmed;
  const parts = body
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  const members: string[] = [];
  for (const token of parts) {
    const rangeMatch = /^([A-Za-z_][A-Za-z0-9_]*)\[(\d+)\.\.(\d+)\]$/.exec(token);
    if (rangeMatch) {
      const prefix = rangeMatch[1] ?? '';
      const start = Number(rangeMatch[2]);
      const end = Number(rangeMatch[3]);
      const step = start <= end ? 1 : -1;
      const count = Math.min(64, Math.abs(end - start) + 1);
      for (let i = 0; i < count; i += 1) {
        members.push(`${prefix}${String(start + i * step)}`);
      }
      continue;
    }
    members.push(token);
  }
  return members;
}

/** Appends one or more orthogonal bus segments to the active schematic sheet. */
export function addBusSegments(
  data: ElectronicsProjectData,
  busName: string,
  segments: readonly {
    readonly x1Mm: number;
    readonly y1Mm: number;
    readonly x2Mm: number;
    readonly y2Mm: number;
  }[],
): ElectronicsProjectData {
  const cleanName = busName.trim();
  if (!cleanName || segments.length === 0) return data;
  const added: SchematicBus[] = segments.map((s) => ({
    id: `bus-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    x1Mm: roundMm(s.x1Mm),
    y1Mm: roundMm(s.y1Mm),
    x2Mm: roundMm(s.x2Mm),
    y2Mm: roundMm(s.y2Mm),
  }));
  return {
    ...data,
    sheets: data.sheets.map((s) =>
      s.id === data.activeSheetId ? { ...s, buses: [...(s.buses ?? []), ...added] } : s,
    ),
  };
}

/** Deletes a bus segment by id from the active sheet. */
export function deleteBusSegment(
  data: ElectronicsProjectData,
  busId: string,
): ElectronicsProjectData {
  return {
    ...data,
    sheets: data.sheets.map((s) =>
      s.id === data.activeSheetId
        ? { ...s, buses: (s.buses ?? []).filter((b) => b.id !== busId) }
        : s,
    ),
  };
}
