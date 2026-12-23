import type { ElectronicsProjectData } from '@3da/core';
import { getLibraryPart, resolvePartFootprintId } from '../library';
import { resolveEffectivePartFields } from './gateAndPartOps';

function csvCell(value: string): string {
  if (/[",\n\r]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

/** Exports the unified netlist as readable text (nets, classes, and connected pins). */
export function exportUnifiedNetlistText(data: ElectronicsProjectData): string {
  const lines: string[] = [
    '# 3DAnywhere Electronics Netlist',
    `# Sheets: ${String(data.sheets.length)} | Nets: ${String(data.nets.length)}`,
    '',
  ];
  for (const net of data.nets) {
    const pinList = net.pins.map((p) => `${p.refDes}.${p.pinNumber}(${p.pinName})`).join(' ');
    lines.push(`NET ${net.name} [class=${net.classId}${net.isPower ? ', power' : ''}]: ${pinList}`);
  }
  return lines.join('\n');
}

/** Exports the unified netlist as structured JSON. */
export function exportUnifiedNetlistJson(data: ElectronicsProjectData): string {
  return JSON.stringify(
    {
      format: '3da-netlist',
      version: 1,
      nets: data.nets.map((n) => ({
        id: n.id,
        name: n.name,
        classId: n.classId,
        isPower: n.isPower,
        pins: n.pins,
      })),
    },
    null,
    2,
  );
}

/** Exports a deduplicated part list CSV grouped by physical device with active variant overrides. */
export function exportPartListCsv(data: ElectronicsProjectData, variantId?: string): string {
  const seen = new Set<string>();
  const rows: string[] = ['RefDes,Value,Footprint,MPN,DNP,Sheets,Attributes'];
  const entries: {
    readonly refDes: string;
    readonly line: string;
  }[] = [];

  for (const sheet of data.sheets) {
    for (const part of sheet.parts) {
      const lib = getLibraryPart(part.libraryPartId);
      if (part.powerSymbol || lib?.powerSymbol) continue;
      const devId = part.deviceGroupId ?? part.id;
      if (seen.has(devId)) continue;
      seen.add(devId);
      const eff = resolveEffectivePartFields(data, part, variantId);
      const fp = lib ? resolvePartFootprintId(part, lib) : '';
      const attrs = Object.entries(eff.attributes)
        .map(([k, v]) => `${k}=${v}`)
        .join('; ');
      entries.push({
        refDes: part.refDes,
        line: [
          csvCell(part.refDes),
          csvCell(eff.value),
          csvCell(fp),
          csvCell(eff.mpn),
          eff.dnp ? 'DNP' : 'NO',
          csvCell(sheet.name),
          csvCell(attrs),
        ].join(','),
      });
    }
  }
  entries.sort((a, b) => a.refDes.localeCompare(b.refDes, undefined, { numeric: true }));
  return [...rows, ...entries.map((e) => e.line)].join('\n');
}
