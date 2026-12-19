import type { CamTool, CamToolKind } from '@3da/core';

export const CARVERA_COMMUNITY_GROUP = 'Carvera Community';

export const CARVERA_COMMUNITY_CATEGORIES = [
  'All',
  'Ball',
  'Corn',
  'Drill',
  'V-Bit',
  'O-Flute',
  'Thread',
  'Other',
] as const;

export type CarveraCommunityCategory = (typeof CARVERA_COMMUNITY_CATEGORIES)[number];

export type CarveraCommunityAccessory = {
  readonly id: string;
  readonly name: string;
  readonly kind: 'laser' | 'holder';
  readonly notes: string;
  readonly source: string;
};

/** Verified laser modules from Carvera-Community/Carvera_Community_Profiles (commit 215b6388). */
export const CARVERA_COMMUNITY_LASERS: readonly CarveraCommunityAccessory[] = [
  {
    id: 'cc-laser-air',
    name: 'Carvera Air Laser Core',
    kind: 'laser',
    notes: 'Fusion post default #0',
    source: 'carvera-community:lasers',
  },
  {
    id: 'cc-laser-c1',
    name: 'Carvera C1 Laser Core',
    kind: 'laser',
    notes: 'Fusion post default #0',
    source: 'carvera-community:lasers',
  },
];

/** Verified tool holders from Carvera-Community/Carvera_Community_Profiles (commit 215b6388). */
export const CARVERA_COMMUNITY_TOOLHOLDERS: readonly CarveraCommunityAccessory[] = [
  {
    id: 'cc-holder-standard',
    name: 'Carvera ToolHolder',
    kind: 'holder',
    notes: 'Standard holder with collar',
    source: 'carvera-community:holders',
  },
  {
    id: 'cc-holder-no-collar',
    name: 'Carvera ToolHolderWithoutCollar',
    kind: 'holder',
    notes: 'Holder without depth collar',
    source: 'carvera-community:holders',
  },
  {
    id: 'cc-holder-air-laser',
    name: 'Carvera Air Laser',
    kind: 'holder',
    notes: 'Carvera Air laser module mount',
    source: 'carvera-community:holders',
  },
];

type CutterOpts = {
  readonly id: string;
  readonly name: string;
  readonly kind: CamToolKind;
  readonly category: Exclude<CarveraCommunityCategory, 'All'>;
  readonly toolNumber: number;
  readonly diameterMm: number;
  readonly shankDiameterMm: number;
  readonly fluteLengthMm: number;
  readonly flutes: number;
  readonly tipAngleDeg?: number | undefined;
  readonly tipDiameterMm?: number | undefined;
  readonly cornerRadiusMm?: number | undefined;
  readonly spindleRpm?: number | undefined;
  readonly feedMmMin?: number | undefined;
  readonly plungeMmMin?: number | undefined;
  readonly notes?: string | undefined;
};

function makeCommunityTool(o: CutterOpts): CamTool {
  const rpm = o.spindleRpm ?? (o.kind === 'drill' ? 8000 : o.kind === 'thread' ? 10000 : 12000);
  const feed =
    o.feedMmMin ??
    (o.kind === 'drill'
      ? 220
      : o.kind === 'vbit' || o.kind === 'engrave'
        ? 360
        : Math.max(240, Math.min(1000, Math.round(o.diameterMm * 240))));
  const plunge = o.plungeMmMin ?? Math.max(100, Math.round(feed * 0.35));
  return {
    id: o.id,
    name: o.name,
    kind: o.kind,
    toolNumber: o.toolNumber,
    diameterMm: o.diameterMm,
    shankDiameterMm: o.shankDiameterMm,
    fluteLengthMm: o.fluteLengthMm,
    flutes: o.flutes,
    tipAngleDeg: o.tipAngleDeg,
    tipDiameterMm: o.tipDiameterMm,
    cornerRadiusMm: o.cornerRadiusMm,
    stickOutMm: 25,
    holder: { type: 'collet', colletMm: o.shankDiameterMm },
    group: CARVERA_COMMUNITY_GROUP,
    enabled: true,
    spindleRpm: rpm,
    feedMmMin: feed,
    plungeMmMin: plunge,
    notes: o.notes,
    source: `carvera-community:${o.category.toLowerCase()}`,
  };
}

function fmtSize(n: number): string {
  return String(Number(n.toFixed(3)));
}

function slugSize(n: number): string {
  return fmtSize(n).replace('.', 'p');
}

function buildBallEndmills(startNum: number): CamTool[] {
  // 18 entries: 2-flute ball endmills on 3.175, 4, and 6 mm shanks.
  const specs: readonly (readonly [number, number, number])[] = [
    [1.0, 3.175, 4],
    [1.5, 3.175, 6],
    [2.0, 3.175, 8],
    [2.5, 3.175, 10],
    [3.175, 3.175, 12],
    [1.0, 4, 6],
    [1.5, 4, 8],
    [2.0, 4, 10],
    [2.5, 4, 12],
    [3.0, 4, 12],
    [4.0, 4, 14],
    [1.0, 6, 6],
    [1.5, 6, 8],
    [2.0, 6, 10],
    [2.5, 6, 12],
    [3.0, 6, 14],
    [4.0, 6, 16],
    [6.0, 6, 20],
  ];
  return specs.map(([d, shank, fl], i) =>
    makeCommunityTool({
      id: `cc-ball-${slugSize(d)}-s${slugSize(shank)}`,
      name: `Ball Endmill ${fmtSize(d)} mm (S${fmtSize(shank)})`,
      kind: 'ball',
      category: 'Ball',
      toolNumber: startNum + i,
      diameterMm: d,
      shankDiameterMm: shank,
      fluteLengthMm: fl,
      flutes: 2,
      cornerRadiusMm: d / 2,
      notes: 'Makera Ball Endmills (Fusion default #1)',
    }),
  );
}

function buildCornBits(startNum: number): CamTool[] {
  // 20 entries: 2-flute corn bits D 0.6..3.175 mm on 3.175 mm shank.
  const dias = [
    0.6, 0.7, 0.8, 0.9, 1.0, 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 2.0, 2.2, 2.4, 2.5, 3.0,
    3.175,
  ];
  return dias.map((d, i) =>
    makeCommunityTool({
      id: `cc-corn-${slugSize(d)}`,
      name: `Corn Bit ${fmtSize(d)} mm`,
      kind: 'flat',
      category: 'Corn',
      toolNumber: startNum + i,
      diameterMm: d,
      shankDiameterMm: 3.175,
      fluteLengthMm: Math.max(4, Math.min(12, Math.round(d * 4))),
      flutes: 2,
      notes: 'Makera Corn Bits (Fusion default #1)',
    }),
  );
}

function buildDrillBits(startNum: number): CamTool[] {
  // 30 entries: 2-flute 118 deg drills D 0.2..3.175 mm on 3.175 mm shank.
  const dias = [
    0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0, 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 2.0,
    2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 3.0, 3.175,
  ];
  return dias.map((d, i) =>
    makeCommunityTool({
      id: `cc-drill-${slugSize(d)}`,
      name: `Drill Bit ${fmtSize(d)} mm (118°)`,
      kind: 'drill',
      category: 'Drill',
      toolNumber: startNum + i,
      diameterMm: d,
      shankDiameterMm: 3.175,
      fluteLengthMm: Math.max(6, Math.min(18, Math.round(d * 7))),
      flutes: 2,
      tipAngleDeg: 118,
      notes: 'Makera Drill Bits (Fusion default #5)',
    }),
  );
}

function buildEngravingBits(startNum: number): CamTool[] {
  // 21 entries: 2F 6mm 20° (0.3/0.4/0.5), 1F 30° (0.1..0.5 on 4 & 3.175 shank), 1F 60° (0.1).
  const specs: readonly (readonly [number, number, number, number, number])[] = [
    [6, 20, 0.3, 2, 6],
    [6, 20, 0.4, 2, 6],
    [6, 20, 0.5, 2, 6],
    [4, 30, 0.1, 1, 4],
    [4, 30, 0.2, 1, 4],
    [4, 30, 0.3, 1, 4],
    [4, 30, 0.4, 1, 4],
    [4, 30, 0.5, 1, 4],
    [3.175, 30, 0.1, 1, 3.175],
    [3.175, 30, 0.15, 1, 3.175],
    [3.175, 30, 0.2, 1, 3.175],
    [3.175, 30, 0.25, 1, 3.175],
    [3.175, 30, 0.3, 1, 3.175],
    [3.175, 30, 0.4, 1, 3.175],
    [3.175, 30, 0.5, 1, 3.175],
    [3.175, 60, 0.1, 1, 3.175],
    [4, 60, 0.1, 1, 4],
    [6, 60, 0.1, 1, 6],
    [3.175, 30, 0.35, 1, 3.175],
    [3.175, 30, 0.45, 1, 3.175],
    [4, 30, 0.15, 1, 4],
  ];
  return specs.map(([d, angle, tip, flutes, shank], i) =>
    makeCommunityTool({
      id: `cc-vbit-${String(angle)}-t${slugSize(tip)}-s${slugSize(shank)}`,
      name: `V-Bit ${String(angle)}° ${fmtSize(tip)} tip (S${fmtSize(shank)})`,
      kind: 'vbit',
      category: 'V-Bit',
      toolNumber: startNum + i,
      diameterMm: d,
      shankDiameterMm: shank,
      fluteLengthMm: 10,
      flutes,
      tipAngleDeg: angle,
      tipDiameterMm: tip,
      notes: 'Makera Engraving Bits (Fusion default #1)',
    }),
  );
}

function buildOFluteBits(startNum: number): CamTool[] {
  // 25 entries: 1-flute flat endmills D 1..6 mm.
  const specs: readonly (readonly [number, number, number])[] = [
    [1.0, 3.175, 4],
    [1.2, 3.175, 6],
    [1.5, 3.175, 6],
    [1.8, 3.175, 8],
    [2.0, 3.175, 8],
    [2.0, 3.175, 12],
    [2.5, 3.175, 10],
    [3.0, 3.175, 12],
    [3.175, 3.175, 12],
    [3.175, 3.175, 17],
    [3.175, 3.175, 22],
    [3.175, 3.175, 25],
    [1.5, 4, 8],
    [2.0, 4, 10],
    [2.5, 4, 12],
    [3.0, 4, 15],
    [4.0, 4, 12],
    [4.0, 4, 17],
    [4.0, 4, 22],
    [3.0, 6, 12],
    [4.0, 6, 17],
    [5.0, 6, 17],
    [6.0, 6, 17],
    [6.0, 6, 22],
    [6.0, 6, 25],
  ];
  return specs.map(([d, shank, fl], i) =>
    makeCommunityTool({
      id: `cc-oflute-${slugSize(d)}-fl${String(fl)}-s${slugSize(shank)}`,
      name: `O-Flute ${fmtSize(d)}×${String(fl)} mm (S${fmtSize(shank)})`,
      kind: 'flat',
      category: 'O-Flute',
      toolNumber: startNum + i,
      diameterMm: d,
      shankDiameterMm: shank,
      fluteLengthMm: fl,
      flutes: 1,
      notes: 'Makera O Flute Bits (Fusion default #1)',
    }),
  );
}

function buildThreadAndOther(startNum: number): CamTool[] {
  const threadSizes: readonly (readonly [string, number, number])[] = [
    ['M1', 0.75, 3.175],
    ['M2', 1.5, 3.175],
    ['M2.5', 1.9, 3.175],
    ['M3', 2.3, 3.175],
    ['M4', 3.1, 4],
    ['M5', 3.9, 4],
    ['M6', 4.7, 6],
    ['M8', 6.3, 6],
  ];
  const threads = threadSizes.map(([label, d, shank], i) =>
    makeCommunityTool({
      id: `cc-thread-${label.toLowerCase().replace('.', 'p')}`,
      name: `Thread Mill ${label} (3F)`,
      kind: 'thread',
      category: 'Thread',
      toolNumber: startNum + i,
      diameterMm: d,
      shankDiameterMm: shank,
      fluteLengthMm: Math.max(6, Math.round(d * 2.5)),
      flutes: 3,
      tipAngleDeg: 60,
      notes: 'Makera Thread Mills (Fusion default #6)',
    }),
  );
  const otherStart = startNum + threads.length;
  const others: CamTool[] = [
    makeCommunityTool({
      id: 'cc-other-chamfer-90',
      name: 'Chamfering Bit 90° (1/8" shank)',
      kind: 'chamfer',
      category: 'Other',
      toolNumber: otherStart,
      diameterMm: 3.175,
      shankDiameterMm: 3.175,
      fluteLengthMm: 8,
      flutes: 2,
      tipAngleDeg: 90,
      notes: 'Makera Other Tools (Fusion default #1)',
    }),
    makeCommunityTool({
      id: 'cc-other-uv-mask',
      name: 'UV Solder Mask Removal Bit (D2, 0.3 tip)',
      kind: 'engrave',
      category: 'Other',
      toolNumber: otherStart + 1,
      diameterMm: 2,
      shankDiameterMm: 3.175,
      fluteLengthMm: 6,
      flutes: 1,
      tipDiameterMm: 0.3,
      tipAngleDeg: 30,
      notes: 'Makera Other Tools (Fusion default #3)',
    }),
  ];
  return [...threads, ...others];
}

const BALL = buildBallEndmills(101);
const CORN = buildCornBits(119);
const DRILL = buildDrillBits(139);
const ENGRAVING = buildEngravingBits(169);
const OFLUTE = buildOFluteBits(190);
const THREAD_AND_OTHER = buildThreadAndOther(215);

/** All 124 verified milling, drilling, engraving, thread & specialty cutters from Carvera Community. */
export const CARVERA_COMMUNITY_TOOLS: readonly CamTool[] = [
  ...BALL,
  ...CORN,
  ...DRILL,
  ...ENGRAVING,
  ...OFLUTE,
  ...THREAD_AND_OTHER,
];

/** Returns the community category slug for a tool if it belongs to `Carvera Community`. */
export function getCommunityToolCategory(
  tool: CamTool,
): Exclude<CarveraCommunityCategory, 'All'> | null {
  const src = (tool.source ?? '').toLowerCase();
  if (src === 'carvera-community:ball') return 'Ball';
  if (src === 'carvera-community:corn') return 'Corn';
  if (src === 'carvera-community:drill') return 'Drill';
  if (src === 'carvera-community:v-bit') return 'V-Bit';
  if (src === 'carvera-community:o-flute') return 'O-Flute';
  if (src === 'carvera-community:thread') return 'Thread';
  if (src === 'carvera-community:other') return 'Other';
  return null;
}
