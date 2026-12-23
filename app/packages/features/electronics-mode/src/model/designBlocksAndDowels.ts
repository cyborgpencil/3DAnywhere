import type {
  ElectronicsDesignBlock,
  ElectronicsProjectData,
  PcbFlipDowelHole,
  SchematicNetLabel,
  SchematicPartInstance,
  SchematicWire,
} from '@3da/core';
import { getLibraryPart } from '../library';
import { roundMm } from './geometry';
import { recomputeUnifiedModel } from './netlistSync';
import { getActiveSheet } from './schematicOps';

/** Clean-room modular sub-circuit Design Blocks bundled offline. */
export const STARTER_DESIGN_BLOCKS: readonly ElectronicsDesignBlock[] = [
  {
    id: 'blk-led-ind',
    name: 'LED Status Indicator',
    description: '0805 resistor + LED indicator wired in series.',
    parts: [
      {
        id: 'b-r1',
        libraryPartId: 'r-0805',
        refDes: 'R1',
        value: '1k',
        mpn: '',
        xMm: 0,
        yMm: 0,
        rotationDeg: 0,
        mirrored: false,
      },
      {
        id: 'b-d1',
        libraryPartId: 'led-0805',
        refDes: 'D1',
        value: 'GRN',
        mpn: '',
        xMm: 25.4,
        yMm: 0,
        rotationDeg: 0,
        mirrored: false,
      },
    ],
    wires: [{ id: 'b-w1', netId: 'b-n1', x1Mm: 7.62, y1Mm: 0, x2Mm: 17.78, y2Mm: 0 }],
    netLabels: [],
  },
  {
    id: 'blk-ldo-3v3',
    name: '3.3V LDO Regulator',
    description: 'AMS1117-3.3 with input/output decoupling capacitors.',
    parts: [
      {
        id: 'b-u1',
        libraryPartId: 'reg-ams1117-3v3',
        refDes: 'U1',
        value: 'AMS1117-3.3',
        mpn: 'AMS1117-3.3',
        xMm: 20.32,
        yMm: 0,
        rotationDeg: 0,
        mirrored: false,
      },
      {
        id: 'b-c1',
        libraryPartId: 'c-0805',
        refDes: 'C1',
        value: '10uF',
        mpn: '',
        xMm: 0,
        yMm: 0,
        rotationDeg: 90,
        mirrored: false,
      },
      {
        id: 'b-c2',
        libraryPartId: 'c-0805',
        refDes: 'C2',
        value: '10uF',
        mpn: '',
        xMm: 40.64,
        yMm: 0,
        rotationDeg: 90,
        mirrored: false,
      },
    ],
    wires: [],
    netLabels: [],
  },
  {
    id: 'blk-decoupling',
    name: 'Power Decoupling Pair',
    description: '100nF ceramic + 10uF electrolytic bypass caps.',
    parts: [
      {
        id: 'b-c1',
        libraryPartId: 'c-0805',
        refDes: 'C1',
        value: '100nF',
        mpn: '',
        xMm: 0,
        yMm: 0,
        rotationDeg: 90,
        mirrored: false,
      },
      {
        id: 'b-c2',
        libraryPartId: 'c-rad-8mm',
        refDes: 'C2',
        value: '10uF',
        mpn: '',
        xMm: 15.24,
        yMm: 0,
        rotationDeg: 90,
        mirrored: false,
      },
    ],
    wires: [],
    netLabels: [],
  },
];

/** Lists starter + user-saved Design Blocks available for insertion. */
export function listDesignBlocks(data: ElectronicsProjectData): readonly ElectronicsDesignBlock[] {
  return [...STARTER_DESIGN_BLOCKS, ...(data.designBlocks ?? [])];
}

function nextRefDes(existing: readonly SchematicPartInstance[], prefix: string): string {
  const used = new Set(existing.map((p) => p.refDes));
  for (let i = 1; i < 9999; i += 1) {
    const candidate = `${prefix}${String(i)}`;
    if (!used.has(candidate)) return candidate;
  }
  return `${prefix}X`;
}

/** Inserts a Design Block onto the active schematic sheet with fresh UUIDs and non-colliding RefDes. */
export function insertDesignBlock(
  data: ElectronicsProjectData,
  blockId: string,
  offsetXMm = 30.48,
  offsetYMm = 30.48,
): { readonly data: ElectronicsProjectData; readonly insertedCount: number } {
  const block = listDesignBlocks(data).find((b) => b.id === blockId);
  if (!block) return { data, insertedCount: 0 };
  const sheet = getActiveSheet(data);
  const allParts = data.sheets.flatMap((s) => s.parts);
  const runningParts = [...allParts];
  const stamp = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;

  const newParts: SchematicPartInstance[] = block.parts.map((p, idx) => {
    const lib = getLibraryPart(p.libraryPartId);
    const prefix = lib?.refPrefix ?? (/^[A-Za-z]+/.exec(p.refDes)?.[0] || 'U');
    const refDes = p.powerSymbol || lib?.powerSymbol ? p.refDes : nextRefDes(runningParts, prefix);
    const created: SchematicPartInstance = {
      ...p,
      id: `blk-p-${stamp}-${String(idx)}`,
      refDes,
      xMm: roundMm(p.xMm + offsetXMm),
      yMm: roundMm(p.yMm + offsetYMm),
    };
    runningParts.push(created);
    return created;
  });

  const newWires: SchematicWire[] = block.wires.map((w, idx) => ({
    ...w,
    id: `blk-w-${stamp}-${String(idx)}`,
    netId: `blk-net-${stamp}-${w.netId}`,
    x1Mm: roundMm(w.x1Mm + offsetXMm),
    y1Mm: roundMm(w.y1Mm + offsetYMm),
    x2Mm: roundMm(w.x2Mm + offsetXMm),
    y2Mm: roundMm(w.y2Mm + offsetYMm),
  }));

  const newLabels: SchematicNetLabel[] = block.netLabels.map((l, idx) => ({
    ...l,
    id: `blk-l-${stamp}-${String(idx)}`,
    netId: `blk-net-${stamp}-${l.netId}`,
    xMm: roundMm(l.xMm + offsetXMm),
    yMm: roundMm(l.yMm + offsetYMm),
  }));

  const updated = {
    ...data,
    sheets: data.sheets.map((s) =>
      s.id === sheet.id
        ? {
            ...s,
            parts: [...s.parts, ...newParts],
            wires: [...s.wires, ...newWires],
            netLabels: [...s.netLabels, ...newLabels],
          }
        : s,
    ),
  };
  return { data: recomputeUnifiedModel(updated), insertedCount: newParts.length };
}

/** Saves currently selected schematic parts (and local wires) as a reusable project Design Block. */
export function saveSelectionAsDesignBlock(
  data: ElectronicsProjectData,
  name: string,
  description: string,
  partIds: readonly string[],
): ElectronicsProjectData {
  const sheet = getActiveSheet(data);
  const selected = sheet.parts.filter((p) => partIds.includes(p.id));
  if (selected.length === 0) return data;
  const minX = Math.min(...selected.map((p) => p.xMm));
  const minY = Math.min(...selected.map((p) => p.yMm));
  const block: ElectronicsDesignBlock = {
    id: `blk-user-${Date.now().toString(36)}`,
    name: name.trim().slice(0, 80) || 'Custom Block',
    description: description.trim().slice(0, 240) || 'Saved modular sub-circuit.',
    parts: selected.map((p) => ({
      ...p,
      xMm: roundMm(p.xMm - minX),
      yMm: roundMm(p.yMm - minY),
    })),
    wires: [],
    netLabels: [],
  };
  return { ...data, designBlocks: [...(data.designBlocks ?? []), block] };
}

/** Computes symmetric 2-sided CNC flip alignment dowel holes on the horizontal centerline. */
export function computeDefaultFlipDowels(
  data: ElectronicsProjectData,
  drillMm = 3.0,
): readonly PcbFlipDowelHole[] {
  const pts = data.pcb2d.boardOutlineMm;
  const xs = pts.length > 0 ? pts.map((p) => p.xMm) : [0, 60];
  const ys = pts.length > 0 ? pts.map((p) => p.yMm) : [0, 40];
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const yMid = roundMm((Math.min(...ys) + Math.max(...ys)) / 2);
  const inset = Math.min(4, Math.max(2, (maxX - minX) * 0.1));
  const d = Math.max(1.0, Math.min(6.0, roundMm(drillMm)));
  return [
    { id: 'fd-left', name: 'FD1', xMm: roundMm(minX + inset), yMm: yMid, drillMm: d },
    { id: 'fd-right', name: 'FD2', xMm: roundMm(maxX - inset), yMm: yMid, drillMm: d },
  ];
}

/** Enables or disables 2-sided CNC flip alignment dowel holes on `pcb2d.flipDowels`. */
export function toggleFlipDowelHoles(
  data: ElectronicsProjectData,
  enabled: boolean,
  drillMm = 3.0,
): ElectronicsProjectData {
  return {
    ...data,
    pcb2d: {
      ...data.pcb2d,
      flipDowels: enabled ? computeDefaultFlipDowels(data, drillMm) : [],
    },
  };
}
