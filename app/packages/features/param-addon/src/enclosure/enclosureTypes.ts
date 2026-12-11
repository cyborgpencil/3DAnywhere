export type EnclosureUnits = 'mm' | 'in';
export type DimensionMode = 'outside' | 'inside';
export type SheetPresetId =
  'ply-23/32' | 'baltic-18' | 'ply-15/32' | 'ply-12mm' | 'ply-19/32' | 'ply-7/32' | 'custom';
export type FitMode = 'press' | 'snug' | 'slip';
export type JoineryKind = 'butt' | 'rabbet' | 'dado' | 'tabSlot' | 'box';
export type CarcassLayout = 'sidesThrough' | 'topBottomThrough';
export type FastenerKind =
  'confirmat' | 'pocket' | 'cam' | 'screw' | 'dowel' | 'biscuit' | 'domino' | 'glueOnly';
export type ReliefKind = 'dogbone' | 'tbone' | 'none';
export type BackType = 'none' | 'overlay' | 'rabbet' | 'groove';
export type DoorStyle =
  'none' | 'inset' | 'fullOverlay' | 'halfOverlay' | 'french' | 'single' | 'sliding' | 'liftOff';
export type SingleDoorOverlay = 'fullOverlay' | 'inset' | 'halfOverlay';
export type HingeSide = 'left' | 'right';
export type SlidingTrackType = 'woodDado' | 'plasticStrip' | 'aluminumKit';
export type SlidingPanelMaterial = 'acrylic' | 'polycarbonate' | 'glass' | 'plywood';
export type SlidingFingerPull = 'routedCup' | 'throughHole' | 'none';
export type HingeType = 'euro' | 'butt' | 'piano' | 'flag';
export type LatchType = 'magnet' | 'ball' | 'draw' | 'none';
export type GlazingMaterial = 'acrylic' | 'polycarbonate' | 'glass';
export type WindowMount = 'rabbet' | 'dado' | 'overlay';
export type EnclosureFace = 'door' | 'front' | 'back' | 'left' | 'right' | 'top';
export type FanSize = 'none' | '80' | '92' | '120' | '140';
export type VentSlotKind = 'none' | 'slots' | 'holes';
export type DuctNominal = 'none' | '75' | '100' | '150';
export type GlandThread =
  'none' | 'M16' | 'M20' | 'M25' | 'M32' | 'PG7' | 'PG9' | 'PG11' | 'PG13.5' | 'PG16' | 'PG21';
export type GrommetSize = 'none' | '60' | '80';
export type DrawerSlideType = 'side' | 'under';

export type EnclosureParams = {
  readonly units: EnclosureUnits;
  readonly dimensionMode: DimensionMode;
  readonly W: number;
  readonly D: number;
  readonly H: number;
  readonly payloadSideClear: number;
  readonly payloadTopClear: number;
  readonly payloadFrontBackClear: number;
  readonly payloadWeightKg: number;
  readonly sheetPreset: SheetPresetId;
  readonly t: number;
  readonly topBottomTOverride: number;
  readonly doorTOverride: number;
  readonly sheetW: number;
  readonly sheetH: number;
  readonly grain: 'length' | 'width' | 'free';
  readonly kerf: number;
  readonly fit: FitMode;
  readonly joinery: JoineryKind;
  readonly layout: CarcassLayout;
  readonly dadoDepthRatio: number;
  readonly rabbetDepthRatio: number;
  readonly fasteners: FastenerKind;
  readonly bitDia: number;
  readonly relief: ReliefKind;
  readonly tabSpacing: number;
  readonly backType: BackType;
  readonly backT: number;
  readonly backSetback: number;
  readonly doorStyle: DoorStyle;
  readonly doorOverlayMode: SingleDoorOverlay;
  readonly hingeSide: HingeSide;
  readonly doorHandle: boolean;
  readonly hingeType: HingeType;
  readonly hingeCupC: number;
  readonly hingePlateH: number;
  readonly hingeFdFull: number;
  readonly hingeFdHalf: number;
  readonly hingeCountOverride: number;
  readonly reveal: number;
  readonly centerGap: number;
  readonly latchType: LatchType;
  readonly doorGasket: boolean;
  readonly gasketFreeT: number;
  readonly gasketCompression: number;
  readonly slidingTrackType: SlidingTrackType;
  readonly slidingTopGrooveMm: number;
  readonly slidingBottomGrooveMm: number;
  readonly slidingGrooveClearMm: number;
  readonly slidingOverlapMm: number;
  readonly slidingGrooveWebMm: number;
  readonly slidingPanelMaterial: SlidingPanelMaterial;
  readonly slidingPanelT: number;
  readonly slidingFingerPull: SlidingFingerPull;
  readonly windowEnabled: boolean;
  readonly windowFace: EnclosureFace;
  readonly windowW: number;
  readonly windowH: number;
  readonly windowMaterial: GlazingMaterial;
  readonly windowT: number;
  readonly windowMount: WindowMount;
  readonly windowBite: number;
  readonly windowClearance: number;
  readonly windowCornerR: number;
  readonly windowDarkTint: boolean;
  readonly fanSize: FanSize;
  readonly fanFace: Exclude<EnclosureFace, 'door'>;
  readonly fanHoleSpacing: number;
  readonly fanHoleDia: number;
  readonly fanCutoutDia: number;
  readonly ventKind: VentSlotKind;
  readonly ventFace: Exclude<EnclosureFace, 'door'>;
  readonly ventCount: number;
  readonly ventSlotW: number;
  readonly ventSlotH: number;
  readonly ventPitch: number;
  readonly ductNominal: DuctNominal;
  readonly ductFace: Exclude<EnclosureFace, 'door'>;
  readonly glandThread: GlandThread;
  readonly glandFace: Exclude<EnclosureFace, 'door'>;
  readonly grommetSize: GrommetSize;
  readonly baseEnabled: boolean;
  readonly baseHeight: number;
  readonly drawerCount: number;
  readonly drawerSlide: DrawerSlideType;
  readonly drawerSlideLen: number;
  readonly casterCount: number;
  readonly casterRatingKg: number;
};

export type PanelCutoutKind =
  | 'window'
  | 'windowRabbet'
  | 'fan'
  | 'vent'
  | 'duct'
  | 'gland'
  | 'grommet'
  | 'hingeCup'
  | 'trackGroove'
  | 'fingerPull'
  | 'fingerPullCup';

export type PanelCutout = {
  readonly id: string;
  readonly kind: PanelCutoutKind;
  readonly label: string;
  /** Center X on panel face (mm from panel left edge, 0..widthMm). */
  readonly cx: number;
  /** Center Y on panel face (mm from panel bottom edge, 0..lengthMm). */
  readonly cy: number;
  readonly w: number;
  readonly h: number;
  readonly cornerR?: number | undefined;
  readonly dia?: number | undefined;
  readonly blindDepthMm?: number | undefined;
  readonly circles?:
    readonly { readonly dx: number; readonly dy: number; readonly d: number }[] | undefined;
  readonly rects?:
    | readonly {
        readonly dx: number;
        readonly dy: number;
        readonly w: number;
        readonly h: number;
      }[]
    | undefined;
};

export type PanelRole =
  | 'side'
  | 'topBottom'
  | 'back'
  | 'door'
  | 'glazing'
  | 'baseSide'
  | 'basePlate'
  | 'drawer'
  | 'drawerFront'
  | 'caster'
  | 'trackRail';

export type PanelWorldPlacement = {
  readonly base: 'XY' | 'YZ' | 'XZ';
  readonly planeOffsetMm: number;
  readonly direction: 'positive' | 'negative';
  /** Origin in (u, v) on the panel's 3D sketch plane. */
  readonly u0: number;
  readonly v0: number;
  readonly uSize: number;
  readonly vSize: number;
  readonly thicknessMm: number;
  /** Panel local X maps to +u (false => flipped). */
  readonly uIsWidth: boolean;
};

export type PanelSpec = {
  readonly id: string;
  readonly name: string;
  readonly role: PanelRole;
  readonly qty: number;
  /** Cut list length L (mm), typically vertical or X-span. */
  readonly lengthMm: number;
  /** Cut list width W (mm). */
  readonly widthMm: number;
  readonly thicknessMm: number;
  readonly grain: 'length' | 'width' | 'free';
  readonly material: string;
  readonly materialKind?: 'wood' | GlazingMaterial | 'hardware' | undefined;
  readonly edgeBanding: string;
  readonly joineryNotes: string;
  readonly cutouts: readonly PanelCutout[];
  readonly placements: readonly PanelWorldPlacement[];
};

export type CarcassDims = {
  readonly W: number;
  readonly D: number;
  readonly H: number;
  readonly Wi: number;
  readonly Di: number;
  readonly Hi: number;
  readonly zBase: number;
};

export type DoorCalcMeta = {
  readonly enabled: boolean;
  readonly doorStyle: DoorStyle;
  readonly hingeSide: HingeSide;
  readonly isSliding: boolean;
  readonly leafCount: number;
  readonly leafW: number;
  readonly leafH: number;
  readonly doorT: number;
  readonly overlayMm: number;
  readonly hingeCountPerLeaf: number;
  readonly recommendedHingesPerLeaf: number;
  readonly leafWeightKg: number;
  readonly minRevealMm: number;
  readonly gasketClosedGapMm: number;
  readonly doorPerimMm: number;
  readonly slidingPanelW: number;
  readonly slidingPanelH: number;
  readonly slidingGrooveW: number;
  readonly slidingTopEngagementMm: number;
  readonly slidingLiftClearanceMm: number;
  readonly slidingTotalTrackDepthMm: number;
  readonly slidingThermalClearMm: number;
};

export type DrawerCalcMeta = {
  readonly enabled: boolean;
  readonly drawerCount: number;
  readonly openingW: number;
  readonly openingH: number;
  readonly drawerOuterW: number;
  readonly drawerMaxH: number;
  readonly drawerDepthMm: number;
};

export type ValidationLevel = 'error' | 'warning' | 'info';

export type ValidationIssue = {
  readonly rule: string;
  readonly level: ValidationLevel;
  readonly message: string;
};

export type CutListRow = {
  readonly id: string;
  readonly name: string;
  readonly qty: number;
  readonly lengthMm: number;
  readonly widthMm: number;
  readonly thicknessMm: number;
  readonly grain: string;
  readonly edgeBanding: string;
  readonly material: string;
  readonly joineryNotes: string;
};

export type BomLineItem = {
  readonly item: string;
  readonly qtyLabel: string;
  readonly note: string;
};

export type BomSummary = {
  readonly sheetAreaM2: number;
  readonly sheetCount: number;
  readonly wastePct: number;
  readonly glazingAreaM2: number;
  readonly glazingCount: number;
  readonly glazingThermalClearMm: number;
  readonly woodWeightKg: number;
  readonly glazingWeightKg: number;
  readonly totalWeightKg: number;
  readonly requiredCasterLoadKg: number;
  readonly hardware: readonly BomLineItem[];
};

export type EnclosureEvaluation = {
  readonly params: EnclosureParams;
  readonly carcassDims: CarcassDims;
  readonly panels: readonly PanelSpec[];
  readonly doorMeta: DoorCalcMeta;
  readonly drawerMeta: DrawerCalcMeta;
  readonly issues: readonly ValidationIssue[];
  readonly cutList: readonly CutListRow[];
  readonly bom: BomSummary;
  readonly csvText: string;
  readonly summaryLines: readonly string[];
};
