import type { ElectronicsLibraryPart } from './libraryTypes';

function makePowerSymbol(id: string, netName: string, isGround: boolean): ElectronicsLibraryPart {
  return {
    id,
    name: `${netName} Power Symbol`,
    category: 'power',
    refPrefix: '#PWR',
    defaultValue: netName,
    footprintId: '',
    description: isGround
      ? 'Global ground reference symbol.'
      : `Global ${netName} power rail symbol.`,
    keywords: ['power', 'rail', 'symbol', netName.toLowerCase(), isGround ? 'ground' : 'supply'],
    powerSymbol: true,
    netOverride: netName,
    pins: [
      {
        number: '1',
        name: netName,
        xMm: 0,
        yMm: isGround ? -2.54 : 2.54,
        direction: 'power_in',
      },
    ],
    graphics: isGround
      ? [
          { kind: 'line', x1Mm: 0, y1Mm: -2.54, x2Mm: 0, y2Mm: 0.4 },
          { kind: 'line', x1Mm: -2.6, y1Mm: 0.4, x2Mm: 2.6, y2Mm: 0.4 },
          { kind: 'line', x1Mm: -1.7, y1Mm: 1.5, x2Mm: 1.7, y2Mm: 1.5 },
          { kind: 'line', x1Mm: -0.8, y1Mm: 2.6, x2Mm: 0.8, y2Mm: 2.6 },
        ]
      : [
          { kind: 'line', x1Mm: 0, y1Mm: 2.54, x2Mm: 0, y2Mm: -0.8 },
          { kind: 'line', x1Mm: -2.2, y1Mm: -0.8, x2Mm: 2.2, y2Mm: -0.8 },
        ],
    bodyWidthMm: 5.5,
    bodyHeightMm: 5.5,
    footprintPads: [],
    primitive3d: { shape: 'box', wMm: 0, dMm: 0, hMm: 0, colorHex: '#2ec4c6' },
  };
}

function makeMountingHole(size: string, drillMm: number, padMm: number): ElectronicsLibraryPart {
  return {
    id: `mh-${size.toLowerCase()}`,
    name: `Mounting Hole ${size}`,
    category: 'mechanical',
    refPrefix: 'H',
    defaultValue: size,
    footprintId: `MountingHole_${size}`,
    description: `Non-plated mechanical mounting hole (${String(drillMm)} mm drill).`,
    keywords: ['mounting', 'hole', size.toLowerCase(), 'mechanical', 'standoff'],
    pins: [],
    graphics: [
      { kind: 'circle', cxMm: 0, cyMm: 0, rMm: 2.8 },
      { kind: 'circle', cxMm: 0, cyMm: 0, rMm: 1.4 },
    ],
    bodyWidthMm: 6.0,
    bodyHeightMm: 6.0,
    footprintPads: [
      {
        number: '1',
        xMm: 0,
        yMm: 0,
        wMm: padMm,
        hMm: padMm,
        kind: 'npth',
        drillMm,
        shape: 'round',
      },
    ],
    primitive3d: { shape: 'cylinder', wMm: padMm, dMm: padMm, hMm: 1.6, colorHex: '#c0c4c9' },
  };
}

export const POWER_MECHANICAL_LIBRARY: readonly ElectronicsLibraryPart[] = [
  makePowerSymbol('pwr-5v', '+5V', false),
  makePowerSymbol('pwr-3v3', '+3V3', false),
  makePowerSymbol('pwr-vcc', 'VCC', false),
  makePowerSymbol('pwr-12v', '+12V', false),
  makePowerSymbol('pwr-24v', '+24V', false),
  makePowerSymbol('pwr-gnd', 'GND', true),
  makeMountingHole('M2', 2.2, 4.4),
  makeMountingHole('M2.5', 2.7, 5.2),
  makeMountingHole('M3', 3.2, 6.2),
  makeMountingHole('M4', 4.3, 8.2),
];
