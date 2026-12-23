import type {
  CustomElectronicsPart,
  CustomFootprintPad,
  CustomSymbolGraphic,
  CustomSymbolPin,
} from '@3da/core';
import { roundMm } from './geometry';

export type IpcPackageFamily = 'CHIP' | 'SOIC' | 'QFP' | 'QFN' | 'DIP' | 'BGA';
export type IpcDensityLevel = 'L' | 'N' | 'M';

export type IpcPackageSpec = {
  readonly family: IpcPackageFamily;
  readonly density: IpcDensityLevel;
  readonly pinCount: number;
  readonly pitchMm: number;
  readonly bodyWidthMm: number;
  readonly bodyLengthMm: number;
  readonly bodyHeightMm: number;
  readonly leadSpanMm?: number | undefined;
  readonly leadWidthMm?: number | undefined;
  readonly leadLengthMm?: number | undefined;
  readonly thermalPadMm?: number | undefined;
  readonly drillMm?: number | undefined;
  readonly bgaRows?: number | undefined;
  readonly bgaCols?: number | undefined;
  readonly nameOverride?: string | undefined;
};

type DensityFillets = {
  readonly toe: number;
  readonly heel: number;
  readonly side: number;
  readonly courtyard: number;
};

const IPC_GULL_WING: Record<IpcDensityLevel, DensityFillets> = {
  L: { toe: 0.15, heel: 0.25, side: 0.01, courtyard: 0.1 },
  N: { toe: 0.35, heel: 0.35, side: 0.03, courtyard: 0.25 },
  M: { toe: 0.55, heel: 0.45, side: 0.05, courtyard: 0.5 },
};

const IPC_CHIP: Record<IpcDensityLevel, DensityFillets> = {
  L: { toe: 0.15, heel: -0.05, side: -0.05, courtyard: 0.1 },
  N: { toe: 0.35, heel: 0.0, side: 0.0, courtyard: 0.25 },
  M: { toe: 0.55, heel: 0.0, side: 0.05, courtyard: 0.5 },
};

const BGA_ROWS = 'ABCDEFGHJKLMNPRTUVWY';

function fmtIpcDim(mm: number): string {
  return String(Math.round(mm * 100));
}

function buildIpcName(spec: IpcPackageSpec): string {
  if (spec.nameOverride?.trim()) return spec.nameOverride.trim();
  const base = `${spec.family}${fmtIpcDim(spec.pitchMm)}P${fmtIpcDim(spec.bodyWidthMm)}X${fmtIpcDim(spec.bodyHeightMm)}`;
  if (spec.family === 'BGA') {
    const r = Math.max(1, spec.bgaRows ?? Math.round(Math.sqrt(spec.pinCount)));
    const c = Math.max(1, spec.bgaCols ?? Math.ceil(spec.pinCount / r));
    return `${base}-${String(r * c)}${spec.density}`;
  }
  return `${base}-${String(spec.pinCount)}${spec.density}`;
}

function buildChipPads(spec: IpcPackageSpec): readonly CustomFootprintPad[] {
  const f = IPC_CHIP[spec.density];
  const termLen = spec.leadLengthMm ?? spec.bodyLengthMm * 0.22;
  const termW = spec.leadWidthMm ?? spec.bodyWidthMm;
  const padL = roundMm(termLen + f.toe + f.heel);
  const padW = roundMm(Math.max(0.25, termW + f.side * 2));
  const centerX = roundMm((spec.bodyLengthMm - termLen) / 2 + (f.toe - f.heel) / 2);
  return [
    { number: '1', xMm: -centerX, yMm: 0, wMm: padL, hMm: padW, kind: 'smd', shape: 'rect' },
    { number: '2', xMm: centerX, yMm: 0, wMm: padL, hMm: padW, kind: 'smd', shape: 'rect' },
  ];
}

function buildSoicPads(spec: IpcPackageSpec): readonly CustomFootprintPad[] {
  const f = IPC_GULL_WING[spec.density];
  const n = Math.max(4, Math.round(spec.pinCount / 2) * 2);
  const perSide = n / 2;
  const leadW = spec.leadWidthMm ?? spec.pitchMm * 0.35;
  const leadL = spec.leadLengthMm ?? 0.65;
  const span = spec.leadSpanMm ?? spec.bodyWidthMm + 2.1;
  const padL = roundMm(leadL + f.toe + f.heel);
  const padW = roundMm(Math.max(0.2, leadW + f.side * 2));
  const x = roundMm((span - leadL) / 2 + (f.toe - f.heel) / 2);
  const pads: CustomFootprintPad[] = [];
  for (let i = 0; i < perSide; i += 1) {
    const y = roundMm((i - (perSide - 1) / 2) * spec.pitchMm);
    pads.push({
      number: String(i + 1),
      xMm: -x,
      yMm: y,
      wMm: padL,
      hMm: padW,
      kind: 'smd',
      shape: 'rect',
    });
  }
  for (let i = 0; i < perSide; i += 1) {
    const y = roundMm(((perSide - 1) / 2 - i) * spec.pitchMm);
    pads.push({
      number: String(perSide + i + 1),
      xMm: x,
      yMm: y,
      wMm: padL,
      hMm: padW,
      kind: 'smd',
      shape: 'rect',
    });
  }
  return pads;
}

function buildQuadPads(spec: IpcPackageSpec): readonly CustomFootprintPad[] {
  const isQfn = spec.family === 'QFN';
  const f = isQfn ? IPC_CHIP[spec.density] : IPC_GULL_WING[spec.density];
  const perSide = Math.max(1, Math.round(spec.pinCount / 4));
  const leadW = spec.leadWidthMm ?? spec.pitchMm * 0.45;
  const leadL = spec.leadLengthMm ?? (isQfn ? 0.5 : 0.75);
  const spanX = spec.leadSpanMm ?? spec.bodyWidthMm + (isQfn ? 0.2 : 2.0);
  const spanY = spec.leadSpanMm ?? spec.bodyLengthMm + (isQfn ? 0.2 : 2.0);
  const padL = roundMm(leadL + f.toe + f.heel);
  const padW = roundMm(Math.max(0.18, leadW + f.side * 2));
  const offX = roundMm((spanX - leadL) / 2 + (f.toe - f.heel) / 2);
  const offY = roundMm((spanY - leadL) / 2 + (f.toe - f.heel) / 2);
  const pads: CustomFootprintPad[] = [];
  let pin = 1;
  for (let i = 0; i < perSide; i += 1) {
    const y = roundMm((i - (perSide - 1) / 2) * spec.pitchMm);
    pads.push({
      number: String(pin++),
      xMm: -offX,
      yMm: y,
      wMm: padL,
      hMm: padW,
      kind: 'smd',
      shape: 'rect',
    });
  }
  for (let i = 0; i < perSide; i += 1) {
    const x = roundMm((i - (perSide - 1) / 2) * spec.pitchMm);
    pads.push({
      number: String(pin++),
      xMm: x,
      yMm: offY,
      wMm: padW,
      hMm: padL,
      kind: 'smd',
      shape: 'rect',
    });
  }
  for (let i = 0; i < perSide; i += 1) {
    const y = roundMm(((perSide - 1) / 2 - i) * spec.pitchMm);
    pads.push({
      number: String(pin++),
      xMm: offX,
      yMm: y,
      wMm: padL,
      hMm: padW,
      kind: 'smd',
      shape: 'rect',
    });
  }
  for (let i = 0; i < perSide; i += 1) {
    const x = roundMm(((perSide - 1) / 2 - i) * spec.pitchMm);
    pads.push({
      number: String(pin++),
      xMm: x,
      yMm: -offY,
      wMm: padW,
      hMm: padL,
      kind: 'smd',
      shape: 'rect',
    });
  }
  if (isQfn && spec.thermalPadMm && spec.thermalPadMm > 0) {
    const ep = roundMm(spec.thermalPadMm);
    pads.push({
      number: 'EP',
      xMm: 0,
      yMm: 0,
      wMm: ep,
      hMm: ep,
      kind: 'smd',
      shape: 'rect',
    });
  }
  return pads;
}

function buildDipPads(spec: IpcPackageSpec): readonly CustomFootprintPad[] {
  const n = Math.max(4, Math.round(spec.pinCount / 2) * 2);
  const perSide = n / 2;
  const drill = spec.drillMm ?? 0.8;
  const annular = spec.density === 'L' ? 0.3 : spec.density === 'N' ? 0.4 : 0.5;
  const padDia = roundMm(drill + annular * 2);
  const rowHalf = roundMm((spec.leadSpanMm ?? spec.bodyWidthMm) / 2);
  const pads: CustomFootprintPad[] = [];
  for (let i = 0; i < perSide; i += 1) {
    const y = roundMm((i - (perSide - 1) / 2) * spec.pitchMm);
    pads.push({
      number: String(i + 1),
      xMm: -rowHalf,
      yMm: y,
      wMm: padDia,
      hMm: padDia,
      kind: 'tht',
      drillMm: roundMm(drill),
      shape: i === 0 ? 'rect' : 'round',
    });
  }
  for (let i = 0; i < perSide; i += 1) {
    const y = roundMm(((perSide - 1) / 2 - i) * spec.pitchMm);
    pads.push({
      number: String(perSide + i + 1),
      xMm: rowHalf,
      yMm: y,
      wMm: padDia,
      hMm: padDia,
      kind: 'tht',
      drillMm: roundMm(drill),
      shape: 'round',
    });
  }
  return pads;
}

function buildBgaPads(spec: IpcPackageSpec): readonly CustomFootprintPad[] {
  const rows = Math.max(1, spec.bgaRows ?? Math.round(Math.sqrt(spec.pinCount)));
  const cols = Math.max(1, spec.bgaCols ?? Math.ceil(spec.pinCount / rows));
  const ballDia = spec.leadWidthMm ?? spec.pitchMm * 0.5;
  const nsmdScale = spec.density === 'L' ? 0.72 : spec.density === 'N' ? 0.8 : 0.88;
  const padDia = roundMm(Math.max(0.15, ballDia * nsmdScale));
  const pads: CustomFootprintPad[] = [];
  for (let r = 0; r < rows; r += 1) {
    const rowLetter = BGA_ROWS[r % BGA_ROWS.length] ?? 'A';
    const y = roundMm((r - (rows - 1) / 2) * spec.pitchMm);
    for (let c = 0; c < cols; c += 1) {
      const x = roundMm((c - (cols - 1) / 2) * spec.pitchMm);
      pads.push({
        number: `${rowLetter}${String(c + 1)}`,
        xMm: x,
        yMm: y,
        wMm: padDia,
        hMm: padDia,
        kind: 'smd',
        shape: 'round',
      });
    }
  }
  return pads;
}

function buildSymbolForPads(pads: readonly CustomFootprintPad[]): {
  readonly pins: readonly CustomSymbolPin[];
  readonly graphics: readonly CustomSymbolGraphic[];
  readonly bodyWidthMm: number;
  readonly bodyHeightMm: number;
} {
  const leftCount = Math.ceil(pads.length / 2);
  const rightCount = pads.length - leftCount;
  const maxSide = Math.max(1, leftCount, rightCount);
  const pitch = 2.54;
  const bodyW = 10.16;
  const bodyH = roundMm(Math.max(5.08, (maxSide + 1) * pitch));
  const halfW = bodyW / 2;
  const pins: CustomSymbolPin[] = [];
  for (let i = 0; i < leftCount; i += 1) {
    const pad = pads[i];
    if (!pad) continue;
    const y = roundMm((i - (leftCount - 1) / 2) * pitch);
    pins.push({
      number: pad.number,
      name: `P${pad.number}`,
      xMm: roundMm(-(halfW + 2.54)),
      yMm: y,
      direction: 'passive',
    });
  }
  for (let i = 0; i < rightCount; i += 1) {
    const pad = pads[leftCount + i];
    if (!pad) continue;
    const y = roundMm(((rightCount - 1) / 2 - i) * pitch);
    pins.push({
      number: pad.number,
      name: `P${pad.number}`,
      xMm: roundMm(halfW + 2.54),
      yMm: y,
      direction: 'passive',
    });
  }
  return {
    pins,
    graphics: [{ kind: 'rect', xMm: -halfW, yMm: -bodyH / 2, wMm: bodyW, hMm: bodyH }],
    bodyWidthMm: bodyW,
    bodyHeightMm: bodyH,
  };
}

/**
 * Generates an IPC-7351B/C compliant custom device (symbol + footprint + 1:1 pin map + 3D body)
 * for CHIP, SOIC, QFP, QFN, DIP, or BGA families across density levels L / N / M.
 */
export function generateIpcPackagePart(spec: IpcPackageSpec): CustomElectronicsPart {
  const footprintId = buildIpcName(spec);
  const pads =
    spec.family === 'CHIP'
      ? buildChipPads(spec)
      : spec.family === 'SOIC'
        ? buildSoicPads(spec)
        : spec.family === 'QFP' || spec.family === 'QFN'
          ? buildQuadPads(spec)
          : spec.family === 'DIP'
            ? buildDipPads(spec)
            : buildBgaPads(spec);
  const sym = buildSymbolForPads(pads);
  const slug = footprintId.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const pinToPadMap = Object.fromEntries(sym.pins.map((p) => [p.number, p.number]));
  return {
    id: `ipc-${slug}`,
    name: footprintId,
    category: spec.family === 'CHIP' ? 'passives' : 'ics',
    refPrefix: spec.family === 'CHIP' ? 'R' : 'U',
    defaultValue: spec.family,
    footprintId,
    description: `IPC-7351 ${spec.family} (${spec.density}) ${String(pads.length)}-pad package`,
    keywords: ['ipc', spec.family.toLowerCase(), footprintId.toLowerCase()],
    pins: sym.pins,
    graphics: sym.graphics,
    bodyWidthMm: sym.bodyWidthMm,
    bodyHeightMm: sym.bodyHeightMm,
    footprintPads: pads,
    primitive3d: {
      shape: 'box',
      wMm: roundMm(Math.max(0.6, spec.bodyWidthMm)),
      dMm: roundMm(Math.max(0.6, spec.bodyLengthMm)),
      hMm: roundMm(Math.max(0.4, spec.bodyHeightMm)),
      colorHex: spec.family === 'CHIP' ? '#4a3d31' : '#262b30',
    },
    pinToPadMap,
    source: 'ipc',
    version: 1,
  };
}

/** Default starter specs for the IPC-7351 package generator UI. */
export const DEFAULT_IPC_SPECS: Record<IpcPackageFamily, IpcPackageSpec> = {
  CHIP: {
    family: 'CHIP',
    density: 'N',
    pinCount: 2,
    pitchMm: 2.0,
    bodyWidthMm: 1.25,
    bodyLengthMm: 2.0,
    bodyHeightMm: 0.55,
    leadLengthMm: 0.45,
    leadWidthMm: 1.25,
  },
  SOIC: {
    family: 'SOIC',
    density: 'N',
    pinCount: 8,
    pitchMm: 1.27,
    bodyWidthMm: 3.9,
    bodyLengthMm: 4.9,
    bodyHeightMm: 1.75,
    leadSpanMm: 6.0,
    leadLengthMm: 0.65,
    leadWidthMm: 0.41,
  },
  QFP: {
    family: 'QFP',
    density: 'N',
    pinCount: 32,
    pitchMm: 0.8,
    bodyWidthMm: 7.0,
    bodyLengthMm: 7.0,
    bodyHeightMm: 1.4,
    leadSpanMm: 9.0,
    leadLengthMm: 0.6,
    leadWidthMm: 0.35,
  },
  QFN: {
    family: 'QFN',
    density: 'N',
    pinCount: 16,
    pitchMm: 0.5,
    bodyWidthMm: 3.0,
    bodyLengthMm: 3.0,
    bodyHeightMm: 0.9,
    leadSpanMm: 3.0,
    leadLengthMm: 0.4,
    leadWidthMm: 0.25,
    thermalPadMm: 1.65,
  },
  DIP: {
    family: 'DIP',
    density: 'N',
    pinCount: 8,
    pitchMm: 2.54,
    bodyWidthMm: 6.35,
    bodyLengthMm: 9.8,
    bodyHeightMm: 3.3,
    leadSpanMm: 7.62,
    drillMm: 0.8,
  },
  BGA: {
    family: 'BGA',
    density: 'N',
    pinCount: 16,
    pitchMm: 0.8,
    bodyWidthMm: 4.0,
    bodyLengthMm: 4.0,
    bodyHeightMm: 1.0,
    leadWidthMm: 0.4,
    bgaRows: 4,
    bgaCols: 4,
  },
};
