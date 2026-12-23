import type {
  ElectronicsLibraryPart,
  FootprintPad,
  LibraryGateDef,
  SymbolGraphic,
} from './libraryTypes';

function dualRowPads(
  count: number,
  xOffset: number,
  pitchMm: number,
  kind: 'smd' | 'tht',
): readonly FootprintPad[] {
  const half = count / 2;
  const pads: FootprintPad[] = [];
  for (let i = 0; i < half; i += 1) {
    const yMm = (i - (half - 1) / 2) * pitchMm;
    pads.push({
      number: String(i + 1),
      xMm: -xOffset,
      yMm,
      wMm: kind === 'tht' ? 1.6 : 1.5,
      hMm: kind === 'tht' ? 1.6 : 0.65,
      kind,
      ...(kind === 'tht' ? { drillMm: 0.9 } : {}),
      shape: i === 0 ? 'rect' : 'round',
    });
  }
  for (let i = 0; i < half; i += 1) {
    const yMm = ((half - 1) / 2 - i) * pitchMm;
    pads.push({
      number: String(half + i + 1),
      xMm: xOffset,
      yMm,
      wMm: kind === 'tht' ? 1.6 : 1.5,
      hMm: kind === 'tht' ? 1.6 : 0.65,
      kind,
      ...(kind === 'tht' ? { drillMm: 0.9 } : {}),
      shape: 'round',
    });
  }
  return pads;
}

const OPAMP_GRAPHICS: readonly SymbolGraphic[] = [
  {
    kind: 'poly',
    points: [
      { xMm: -5.08, yMm: -5.08 },
      { xMm: -5.08, yMm: 5.08 },
      { xMm: 5.08, yMm: 0 },
    ],
    closed: true,
  },
  { kind: 'line', x1Mm: -7.62, y1Mm: -2.54, x2Mm: -5.08, y2Mm: -2.54 },
  { kind: 'line', x1Mm: -7.62, y1Mm: 2.54, x2Mm: -5.08, y2Mm: 2.54 },
  { kind: 'line', x1Mm: 5.08, y1Mm: 0, x2Mm: 7.62, y2Mm: 0 },
  { kind: 'line', x1Mm: -4.2, y1Mm: -2.54, x2Mm: -2.6, y2Mm: -2.54 },
  { kind: 'line', x1Mm: -4.2, y1Mm: 2.54, x2Mm: -2.6, y2Mm: 2.54 },
  { kind: 'line', x1Mm: -3.4, y1Mm: 1.74, x2Mm: -3.4, y2Mm: 3.34 },
];

const NAND_GRAPHICS: readonly SymbolGraphic[] = [
  { kind: 'rect', xMm: -5.08, yMm: -3.81, wMm: 8.89, hMm: 7.62 },
  { kind: 'circle', cxMm: 4.5, cyMm: 0, rMm: 0.8 },
  { kind: 'line', x1Mm: -7.62, y1Mm: -2.54, x2Mm: -5.08, y2Mm: -2.54 },
  { kind: 'line', x1Mm: -7.62, y1Mm: 2.54, x2Mm: -5.08, y2Mm: 2.54 },
  { kind: 'line', x1Mm: 5.3, y1Mm: 0, x2Mm: 7.62, y2Mm: 0 },
];

const PWR_GATE_GRAPHICS: readonly SymbolGraphic[] = [
  { kind: 'rect', xMm: -3.81, yMm: -5.08, wMm: 7.62, hMm: 10.16 },
  { kind: 'line', x1Mm: 0, y1Mm: -7.62, x2Mm: 0, y2Mm: -5.08 },
  { kind: 'line', x1Mm: 0, y1Mm: 5.08, x2Mm: 0, y2Mm: 7.62 },
];

function makeOpAmpGate(id: string, inNeg: string, inPos: string, out: string): LibraryGateDef {
  return {
    id,
    suffix: id,
    swappableGroup: 'opamp',
    swappablePinGroups: [[inNeg, inPos]],
    pins: [
      { number: inNeg, name: 'IN-', xMm: -7.62, yMm: -2.54, direction: 'input', showNumber: true },
      { number: inPos, name: 'IN+', xMm: -7.62, yMm: 2.54, direction: 'input', showNumber: true },
      { number: out, name: 'OUT', xMm: 7.62, yMm: 0, direction: 'output', showNumber: true },
    ],
    graphics: OPAMP_GRAPHICS,
    bodyWidthMm: 15.24,
    bodyHeightMm: 10.16,
  };
}

function makeNandGate(id: string, inA: string, inB: string, out: string): LibraryGateDef {
  return {
    id,
    suffix: id,
    swappableGroup: 'nand',
    swappablePinGroups: [[inA, inB]],
    pins: [
      { number: inA, name: 'A', xMm: -7.62, yMm: -2.54, direction: 'input', showNumber: true },
      { number: inB, name: 'B', xMm: -7.62, yMm: 2.54, direction: 'input', showNumber: true },
      { number: out, name: 'Y', xMm: 7.62, yMm: 0, direction: 'output', showNumber: true },
    ],
    graphics: NAND_GRAPHICS,
    bodyWidthMm: 15.24,
    bodyHeightMm: 7.62,
  };
}

const LM358_GATES: readonly LibraryGateDef[] = [
  makeOpAmpGate('A', '2', '3', '1'),
  makeOpAmpGate('B', '6', '5', '7'),
  {
    id: 'PWR',
    suffix: 'P',
    pins: [
      { number: '8', name: 'VCC', xMm: 0, yMm: -7.62, direction: 'power_in', showName: true },
      { number: '4', name: 'GND', xMm: 0, yMm: 7.62, direction: 'power_in', showName: true },
    ],
    graphics: PWR_GATE_GRAPHICS,
    bodyWidthMm: 7.62,
    bodyHeightMm: 15.24,
  },
];

const HC00_GATES: readonly LibraryGateDef[] = [
  makeNandGate('A', '1', '2', '3'),
  makeNandGate('B', '4', '5', '6'),
  makeNandGate('C', '9', '10', '8'),
  makeNandGate('D', '12', '13', '11'),
  {
    id: 'PWR',
    suffix: 'P',
    pins: [
      { number: '14', name: 'VCC', xMm: 0, yMm: -7.62, direction: 'power_in', showName: true },
      { number: '7', name: 'GND', xMm: 0, yMm: 7.62, direction: 'power_in', showName: true },
    ],
    graphics: PWR_GATE_GRAPHICS,
    bodyWidthMm: 7.62,
    bodyHeightMm: 15.24,
  },
];

const SOIC8_PADS = dualRowPads(8, 2.7, 1.27, 'smd');
const DIP8_PADS = dualRowPads(8, 3.81, 2.54, 'tht');
const SOIC14_PADS = dualRowPads(14, 2.7, 1.27, 'smd');
const DIP14_PADS = dualRowPads(14, 3.81, 2.54, 'tht');

/** Clean-room MIT multi-gate IC starter parts (op-amp & logic gates invoked gate by gate). */
export const MULTI_GATE_LIBRARY: readonly ElectronicsLibraryPart[] = [
  {
    id: 'ic-lm358-dual',
    name: 'LM358 Dual Op-Amp',
    category: 'ics',
    refPrefix: 'U',
    defaultValue: 'LM358',
    footprintId: 'SOIC-8',
    description: 'Clean-room dual op-amp with invokable gates A, B, and PWR.',
    keywords: ['lm358', 'opamp', 'dual', 'multigate', 'soic-8', 'dip-8', 'analog'],
    pins: LM358_GATES[0]?.pins ?? [],
    graphics: LM358_GATES[0]?.graphics ?? [],
    bodyWidthMm: 15.24,
    bodyHeightMm: 10.16,
    footprintPads: SOIC8_PADS,
    primitive3d: { shape: 'box', wMm: 4.9, dMm: 3.9, hMm: 1.5, colorHex: '#202429' },
    gates: LM358_GATES,
    packageVariants: [
      {
        id: 'SOIC-8',
        footprintId: 'SOIC-8',
        footprintPads: SOIC8_PADS,
        primitive3d: { shape: 'box', wMm: 4.9, dMm: 3.9, hMm: 1.5, colorHex: '#202429' },
      },
      {
        id: 'DIP-8',
        footprintId: 'DIP-8',
        footprintPads: DIP8_PADS,
        primitive3d: { shape: 'box', wMm: 9.8, dMm: 6.4, hMm: 3.3, colorHex: '#202429' },
      },
    ],
  },
  {
    id: 'ic-74hc00-quad',
    name: '74HC00 Quad NAND',
    category: 'ics',
    refPrefix: 'U',
    defaultValue: '74HC00',
    footprintId: 'SOIC-14',
    description: 'Clean-room quad 2-input NAND gate IC with invokable gates A-D and PWR.',
    keywords: ['74hc00', 'nand', 'logic', 'quad', 'multigate', 'soic-14', 'dip-14'],
    pins: HC00_GATES[0]?.pins ?? [],
    graphics: HC00_GATES[0]?.graphics ?? [],
    bodyWidthMm: 15.24,
    bodyHeightMm: 7.62,
    footprintPads: SOIC14_PADS,
    primitive3d: { shape: 'box', wMm: 8.65, dMm: 3.9, hMm: 1.5, colorHex: '#202429' },
    gates: HC00_GATES,
    packageVariants: [
      {
        id: 'SOIC-14',
        footprintId: 'SOIC-14',
        footprintPads: SOIC14_PADS,
        primitive3d: { shape: 'box', wMm: 8.65, dMm: 3.9, hMm: 1.5, colorHex: '#202429' },
      },
      {
        id: 'DIP-14',
        footprintId: 'DIP-14',
        footprintPads: DIP14_PADS,
        primitive3d: { shape: 'box', wMm: 19.2, dMm: 6.4, hMm: 3.3, colorHex: '#202429' },
      },
    ],
  },
];
