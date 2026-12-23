import type {
  ElectronicsLibraryPart,
  FootprintPad,
  SymbolGraphic,
  SymbolPin,
} from './libraryTypes';

const TWO_PIN_H: readonly SymbolPin[] = [
  { number: '1', name: '1', xMm: -5.08, yMm: 0, direction: 'passive' },
  { number: '2', name: '2', xMm: 5.08, yMm: 0, direction: 'passive' },
];

const RES_GRAPHICS: readonly SymbolGraphic[] = [
  { kind: 'line', x1Mm: -5.08, y1Mm: 0, x2Mm: -2.54, y2Mm: 0 },
  { kind: 'rect', xMm: -2.54, yMm: -1.1, wMm: 5.08, hMm: 2.2 },
  { kind: 'line', x1Mm: 2.54, y1Mm: 0, x2Mm: 5.08, y2Mm: 0 },
];

const CAP_GRAPHICS: readonly SymbolGraphic[] = [
  { kind: 'line', x1Mm: -5.08, y1Mm: 0, x2Mm: -0.7, y2Mm: 0 },
  { kind: 'line', x1Mm: -0.7, y1Mm: -2.2, x2Mm: -0.7, y2Mm: 2.2 },
  { kind: 'line', x1Mm: 0.7, y1Mm: -2.2, x2Mm: 0.7, y2Mm: 2.2 },
  { kind: 'line', x1Mm: 0.7, y1Mm: 0, x2Mm: 5.08, y2Mm: 0 },
];

const CAP_POL_GRAPHICS: readonly SymbolGraphic[] = [
  ...CAP_GRAPHICS,
  { kind: 'line', x1Mm: -2.6, y1Mm: -1.6, x2Mm: -1.4, y2Mm: -1.6 },
  { kind: 'line', x1Mm: -2.0, y1Mm: -2.2, x2Mm: -2.0, y2Mm: -1.0 },
];

const IND_GRAPHICS: readonly SymbolGraphic[] = [
  { kind: 'line', x1Mm: -5.08, y1Mm: 0, x2Mm: -2.54, y2Mm: 0 },
  { kind: 'rect', xMm: -2.54, yMm: -1.2, wMm: 5.08, hMm: 2.4, fill: true },
  { kind: 'line', x1Mm: 2.54, y1Mm: 0, x2Mm: 5.08, y2Mm: 0 },
];

const DIODE_GRAPHICS: readonly SymbolGraphic[] = [
  { kind: 'line', x1Mm: -5.08, y1Mm: 0, x2Mm: -1.5, y2Mm: 0 },
  {
    kind: 'poly',
    points: [
      { xMm: -1.5, yMm: -1.8 },
      { xMm: -1.5, yMm: 1.8 },
      { xMm: 1.5, yMm: 0 },
    ],
    closed: true,
    fill: true,
  },
  { kind: 'line', x1Mm: 1.5, y1Mm: -1.8, x2Mm: 1.5, y2Mm: 1.8 },
  { kind: 'line', x1Mm: 1.5, y1Mm: 0, x2Mm: 5.08, y2Mm: 0 },
];

const LED_GRAPHICS: readonly SymbolGraphic[] = [
  ...DIODE_GRAPHICS,
  { kind: 'line', x1Mm: -0.6, y1Mm: -2.4, x2Mm: 1.0, y2Mm: -4.0 },
  { kind: 'line', x1Mm: 0.8, y1Mm: -2.2, x2Mm: 2.4, y2Mm: -3.8 },
];

const FUSE_GRAPHICS: readonly SymbolGraphic[] = [
  { kind: 'line', x1Mm: -5.08, y1Mm: 0, x2Mm: 5.08, y2Mm: 0 },
  { kind: 'rect', xMm: -2.8, yMm: -1.3, wMm: 5.6, hMm: 2.6 },
];

function smdPads(pitchMm: number, wMm: number, hMm: number): readonly FootprintPad[] {
  return [
    { number: '1', xMm: -pitchMm / 2, yMm: 0, wMm, hMm, kind: 'smd', shape: 'rect' },
    { number: '2', xMm: pitchMm / 2, yMm: 0, wMm, hMm, kind: 'smd', shape: 'rect' },
  ];
}

function thtPads(pitchMm: number, padMm: number, drillMm: number): readonly FootprintPad[] {
  return [
    {
      number: '1',
      xMm: -pitchMm / 2,
      yMm: 0,
      wMm: padMm,
      hMm: padMm,
      kind: 'tht',
      drillMm,
      shape: 'round',
    },
    {
      number: '2',
      xMm: pitchMm / 2,
      yMm: 0,
      wMm: padMm,
      hMm: padMm,
      kind: 'tht',
      drillMm,
      shape: 'round',
    },
  ];
}

type SmdPkg = {
  readonly pkg: string;
  readonly pitch: number;
  readonly pw: number;
  readonly ph: number;
  readonly bw: number;
  readonly bd: number;
  readonly bh: number;
};

const SMD_PKGS: readonly SmdPkg[] = [
  { pkg: '0603', pitch: 1.6, pw: 0.8, ph: 0.9, bw: 1.6, bd: 0.8, bh: 0.5 },
  { pkg: '0805', pitch: 2.0, pw: 1.0, ph: 1.25, bw: 2.0, bd: 1.25, bh: 0.6 },
  { pkg: '1206', pitch: 3.1, pw: 1.2, ph: 1.8, bw: 3.2, bd: 1.6, bh: 0.7 },
];

const POLAR_TWO_PIN: readonly SymbolPin[] = [
  { number: '1', name: 'A', xMm: -5.08, yMm: 0, direction: 'passive' },
  { number: '2', name: 'K', xMm: 5.08, yMm: 0, direction: 'passive' },
];

function smdPart(
  id: string,
  name: string,
  refPrefix: string,
  defaultValue: string,
  footprintId: string,
  desc: string,
  keywords: readonly string[],
  pins: readonly SymbolPin[],
  graphics: readonly SymbolGraphic[],
  s: SmdPkg,
  hScale: number,
  colorHex: string,
): ElectronicsLibraryPart {
  return {
    id,
    name,
    category: 'passives',
    refPrefix,
    defaultValue,
    footprintId,
    description: desc,
    keywords,
    pins,
    graphics,
    bodyWidthMm: 10.16,
    bodyHeightMm: 5,
    footprintPads: smdPads(s.pitch, s.pw, s.ph),
    primitive3d: { shape: 'box', wMm: s.bw, dMm: s.bd, hMm: s.bh * hScale, colorHex },
  };
}

function buildSmdPassives(): ElectronicsLibraryPart[] {
  return SMD_PKGS.flatMap((s) => [
    smdPart(
      `r-${s.pkg}`,
      `Resistor ${s.pkg}`,
      'R',
      '10k',
      `R_${s.pkg}`,
      `Clean-room ${s.pkg} SMD chip resistor.`,
      ['resistor', 'r', 'smd', s.pkg],
      TWO_PIN_H,
      RES_GRAPHICS,
      s,
      1,
      '#252930',
    ),
    smdPart(
      `c-${s.pkg}`,
      `Capacitor ${s.pkg}`,
      'C',
      '100nF',
      `C_${s.pkg}`,
      `Clean-room ${s.pkg} MLCC ceramic capacitor.`,
      ['capacitor', 'cap', 'c', 'mlcc', 'smd', s.pkg],
      TWO_PIN_H,
      CAP_GRAPHICS,
      s,
      1.2,
      '#9c7852',
    ),
    smdPart(
      `l-${s.pkg}`,
      `Inductor ${s.pkg}`,
      'L',
      '10uH',
      `L_${s.pkg}`,
      `Clean-room ${s.pkg} SMD chip inductor.`,
      ['inductor', 'l', 'choke', 'smd', s.pkg],
      TWO_PIN_H,
      IND_GRAPHICS,
      s,
      1.4,
      '#4b5059',
    ),
    smdPart(
      `led-${s.pkg}`,
      `LED ${s.pkg}`,
      'D',
      'Green',
      `LED_${s.pkg}`,
      `Clean-room ${s.pkg} SMD indicator LED.`,
      ['led', 'light', 'diode', 'smd', s.pkg],
      POLAR_TWO_PIN,
      LED_GRAPHICS,
      s,
      1.3,
      '#2ec4c6',
    ),
    smdPart(
      `d-${s.pkg}`,
      `Diode ${s.pkg}`,
      'D',
      '1N4148W',
      `D_${s.pkg}`,
      `Clean-room ${s.pkg} SMD signal diode.`,
      ['diode', 'd', 'rectifier', 'smd', s.pkg],
      POLAR_TWO_PIN,
      DIODE_GRAPHICS,
      s,
      1.3,
      '#1f2328',
    ),
  ]);
}

const THT_PASSIVES: readonly ElectronicsLibraryPart[] = [
  {
    id: 'r-axial-025w',
    name: 'Resistor Axial 0.25W',
    category: 'passives',
    refPrefix: 'R',
    defaultValue: '1k',
    footprintId: 'R_Axial_10.16mm',
    description: 'Through-hole 1/4 W axial film resistor (10.16 mm pitch).',
    keywords: ['resistor', 'axial', 'tht', 'through-hole', '0.25w'],
    pins: TWO_PIN_H,
    graphics: RES_GRAPHICS,
    bodyWidthMm: 10.16,
    bodyHeightMm: 4,
    footprintPads: thtPads(10.16, 1.8, 0.9),
    primitive3d: { shape: 'cylinder', wMm: 6.5, dMm: 2.4, hMm: 2.4, colorHex: '#c8b08a' },
  },
  {
    id: 'r-axial-05w',
    name: 'Resistor Axial 0.5W',
    category: 'passives',
    refPrefix: 'R',
    defaultValue: '470R',
    footprintId: 'R_Axial_12.7mm',
    description: 'Through-hole 1/2 W axial resistor (12.7 mm pitch).',
    keywords: ['resistor', 'axial', 'tht', '0.5w'],
    pins: TWO_PIN_H,
    graphics: RES_GRAPHICS,
    bodyWidthMm: 10.16,
    bodyHeightMm: 4,
    footprintPads: thtPads(12.7, 2.0, 1.0),
    primitive3d: { shape: 'cylinder', wMm: 9.0, dMm: 3.2, hMm: 3.2, colorHex: '#4f7cac' },
  },
  {
    id: 'd-axial-do41',
    name: 'Diode DO-41 (1N4007)',
    category: 'passives',
    refPrefix: 'D',
    defaultValue: '1N4007',
    footprintId: 'D_DO41_10.16mm',
    description: 'Axial rectifier diode DO-41 package.',
    keywords: ['diode', '1n4007', 'do-41', 'axial', 'tht'],
    pins: [
      { number: '1', name: 'A', xMm: -5.08, yMm: 0, direction: 'passive' },
      { number: '2', name: 'K', xMm: 5.08, yMm: 0, direction: 'passive' },
    ],
    graphics: DIODE_GRAPHICS,
    bodyWidthMm: 10.16,
    bodyHeightMm: 5,
    footprintPads: thtPads(10.16, 2.0, 1.0),
    primitive3d: { shape: 'cylinder', wMm: 5.2, dMm: 2.7, hMm: 2.7, colorHex: '#202226' },
  },
  {
    id: 'd-axial-1n4148',
    name: 'Diode DO-35 (1N4148)',
    category: 'passives',
    refPrefix: 'D',
    defaultValue: '1N4148',
    footprintId: 'D_DO35_7.62mm',
    description: 'Axial fast switching signal diode.',
    keywords: ['diode', '1n4148', 'do-35', 'axial', 'tht'],
    pins: [
      { number: '1', name: 'A', xMm: -5.08, yMm: 0, direction: 'passive' },
      { number: '2', name: 'K', xMm: 5.08, yMm: 0, direction: 'passive' },
    ],
    graphics: DIODE_GRAPHICS,
    bodyWidthMm: 10.16,
    bodyHeightMm: 5,
    footprintPads: thtPads(7.62, 1.7, 0.8),
    primitive3d: { shape: 'cylinder', wMm: 4.0, dMm: 1.9, hMm: 1.9, colorHex: '#cf6d2b' },
  },
  {
    id: 'f-axial-tht',
    name: 'Fuse Axial THT',
    category: 'passives',
    refPrefix: 'F',
    defaultValue: '2A',
    footprintId: 'Fuse_Axial_10.16mm',
    description: 'Through-hole protection fuse.',
    keywords: ['fuse', 'protection', 'axial', 'tht'],
    pins: TWO_PIN_H,
    graphics: FUSE_GRAPHICS,
    bodyWidthMm: 10.16,
    bodyHeightMm: 4,
    footprintPads: thtPads(10.16, 2.0, 1.0),
    primitive3d: { shape: 'cylinder', wMm: 8.0, dMm: 3.0, hMm: 3.0, colorHex: '#d9d9d9' },
  },
  {
    id: 'c-rad-5mm',
    name: 'Electrolytic Cap 5mm',
    category: 'passives',
    refPrefix: 'C',
    defaultValue: '100uF',
    footprintId: 'CP_Radial_5mm',
    description: 'Radial polarized electrolytic capacitor (5 mm body, 2.54 mm pitch).',
    keywords: ['capacitor', 'electrolytic', 'radial', 'tht', '5mm'],
    pins: [
      { number: '1', name: '+', xMm: -5.08, yMm: 0, direction: 'passive' },
      { number: '2', name: '-', xMm: 5.08, yMm: 0, direction: 'passive' },
    ],
    graphics: CAP_POL_GRAPHICS,
    bodyWidthMm: 10.16,
    bodyHeightMm: 6,
    footprintPads: thtPads(2.54, 1.8, 0.9),
    primitive3d: { shape: 'cylinder', wMm: 5.0, dMm: 5.0, hMm: 11.0, colorHex: '#1b365d' },
  },
  {
    id: 'c-rad-8mm',
    name: 'Electrolytic Cap 8mm',
    category: 'passives',
    refPrefix: 'C',
    defaultValue: '470uF',
    footprintId: 'CP_Radial_8mm',
    description: 'Radial polarized electrolytic capacitor (8 mm body, 3.5 mm pitch).',
    keywords: ['capacitor', 'electrolytic', 'radial', 'tht', '8mm'],
    pins: [
      { number: '1', name: '+', xMm: -5.08, yMm: 0, direction: 'passive' },
      { number: '2', name: '-', xMm: 5.08, yMm: 0, direction: 'passive' },
    ],
    graphics: CAP_POL_GRAPHICS,
    bodyWidthMm: 10.16,
    bodyHeightMm: 6,
    footprintPads: thtPads(3.5, 2.0, 1.0),
    primitive3d: { shape: 'cylinder', wMm: 8.0, dMm: 8.0, hMm: 12.0, colorHex: '#162c4a' },
  },
  {
    id: 'c-disc-5mm',
    name: 'Ceramic Disc Cap',
    category: 'passives',
    refPrefix: 'C',
    defaultValue: '100nF',
    footprintId: 'C_Disc_5.08mm',
    description: 'Radial ceramic disc capacitor (5.08 mm pitch).',
    keywords: ['capacitor', 'ceramic', 'disc', 'radial', 'tht'],
    pins: TWO_PIN_H,
    graphics: CAP_GRAPHICS,
    bodyWidthMm: 10.16,
    bodyHeightMm: 5,
    footprintPads: thtPads(5.08, 1.7, 0.8),
    primitive3d: { shape: 'disc', wMm: 5.0, dMm: 2.5, hMm: 5.0, colorHex: '#d48d3b' },
  },
  {
    id: 'led-tht-5mm',
    name: 'LED 5mm THT',
    category: 'passives',
    refPrefix: 'D',
    defaultValue: 'Red',
    footprintId: 'LED_5mm_THT',
    description: 'Standard 5 mm radial through-hole LED.',
    keywords: ['led', '5mm', 'radial', 'tht'],
    pins: [
      { number: '1', name: 'A', xMm: -5.08, yMm: 0, direction: 'passive' },
      { number: '2', name: 'K', xMm: 5.08, yMm: 0, direction: 'passive' },
    ],
    graphics: LED_GRAPHICS,
    bodyWidthMm: 10.16,
    bodyHeightMm: 6,
    footprintPads: thtPads(2.54, 1.8, 0.9),
    primitive3d: { shape: 'cylinder', wMm: 5.0, dMm: 5.0, hMm: 8.6, colorHex: '#d64545' },
  },
];

export const PASSIVES_LIBRARY: readonly ElectronicsLibraryPart[] = [
  ...buildSmdPassives(),
  ...THT_PASSIVES,
];
