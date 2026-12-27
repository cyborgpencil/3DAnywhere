import type {
  BridgeOperation,
  ExtrudeDirection,
  ExtrudeOperation,
  FilletMode,
  HoleType,
  NodeId,
  RevolveOperation,
  Vec3,
  Vec3Mm,
} from '@3da/core';

export type ScanSolidTab = 'build' | 'join' | 'carry' | 'relief';
export type ScanBuildKind = 'extrude' | 'revolve' | 'hole' | 'slot' | 'boss';
export type ScanJoinKind = 'bridge' | 'loft' | 'fillet';
export type ScanCarryKind = 'sweep' | 'pipe' | 'shell' | 'split' | 'mirror' | 'pattern';
export type ScanPartsHandoffTool =
  | 'extrude'
  | 'revolve'
  | 'hole'
  | 'bridge'
  | 'loft'
  | 'fillet'
  | 'sweep'
  | 'shell'
  | 'split'
  | 'mirror-body'
  | 'circular-pattern'
  | 'pattern';

export type HybridBooleanBodyKind = 'brep' | 'mesh' | 'scan';
export type HybridBooleanOp = 'union' | 'subtract' | 'intersect';

export type HybridBooleanBodyRef = {
  readonly id: string;
  readonly kind: HybridBooleanBodyKind;
  readonly name: string;
  readonly featureId?: NodeId | null | undefined;
  readonly bodyId?: NodeId | null | undefined;
  readonly scanId?: NodeId | null | undefined;
  readonly watertight?: boolean | undefined;
  readonly triangleCount?: number | undefined;
};

export type HybridBooleanRoute = 'brep-native' | 'hybrid-mesh';

export type HybridBooleanExecutionRequest = {
  readonly operation: HybridBooleanOp;
  readonly target: HybridBooleanBodyRef;
  readonly tool: HybridBooleanBodyRef;
  readonly clearanceMm: number;
  readonly keepTools: boolean;
  readonly buildClosedCutter?: boolean | undefined;
  readonly cutterThicknessMm?: number | undefined;
  readonly flipCutter?: boolean | undefined;
};

export type HybridBooleanExecutionResult = {
  readonly resultKind: 'brep' | 'mesh';
  readonly resultBodyId?: NodeId | null | undefined;
  readonly resultFeatureId?: NodeId | null | undefined;
  readonly triangleCount?: number | undefined;
  readonly watertight?: boolean | undefined;
  readonly volumeMm3?: number | undefined;
  readonly message: string;
};

export type ScanClosedSketchChoice = {
  readonly id: NodeId;
  readonly name: string;
  readonly fromScan: boolean;
  readonly from2DFolder: boolean;
};

export type ScanMountReferenceChoice = {
  readonly id: NodeId;
  readonly kind: 'axis' | 'plane' | 'circle-sketch';
  readonly name: string;
  readonly originMm: Vec3Mm;
  readonly normal: Vec3;
  readonly xAxis: Vec3;
  readonly suggestedDiameterMm: number | null;
};

export type ScanExactBridgePointChoice = {
  readonly key: string;
  readonly sketchId: NodeId;
  readonly pointId: NodeId;
  readonly label: string;
  readonly worldMm: Vec3Mm;
  readonly is3D: boolean;
  readonly isOffsetPlane: boolean;
};

export type ScanTargetSolidChoice = {
  readonly featureId: NodeId;
  readonly bodyId: NodeId | null;
  readonly name: string;
};

export type ScanSolidsOverlayPayload = {
  readonly active: boolean;
  readonly bridgeStart: { readonly label: string; readonly positionMm: Vec3Mm } | null;
  readonly bridgeEnd: { readonly label: string; readonly positionMm: Vec3Mm } | null;
  readonly mountAxis: {
    readonly originMm: Vec3Mm;
    readonly normal: Vec3;
    readonly label: string;
  } | null;
  readonly hybridBadge: {
    readonly positionMm: Vec3Mm;
    readonly label: string;
  } | null;
  readonly reliefPins?:
    | readonly {
        readonly id: string;
        readonly label: string;
        readonly positionMm: Vec3Mm;
      }[]
    | undefined;
  readonly patternGhosts?:
    | readonly {
        readonly id: string;
        readonly label: string;
        readonly positionMm: Vec3Mm;
      }[]
    | undefined;
};

export type ScanSolidsChromeProps = {
  readonly tab: ScanSolidTab;
  readonly buildKind: ScanBuildKind;
  readonly joinKind: ScanJoinKind;
  readonly closedSketches: readonly ScanClosedSketchChoice[];
  readonly mountRefs: readonly ScanMountReferenceChoice[];
  readonly bridgePoints: readonly ScanExactBridgePointChoice[];
  readonly solidTargets: readonly ScanTargetSolidChoice[];
  // Build tab state
  readonly sketchId: NodeId | null;
  readonly targetSolidId: NodeId | null;
  readonly extrudeDepthMm: number;
  readonly extrudeDir: ExtrudeDirection;
  readonly extrudeOp: ExtrudeOperation;
  readonly revolveAngleDeg: number;
  readonly revolveAxisKind: 'base-x' | 'base-y' | 'fitted-axis';
  readonly revolveOp: RevolveOperation;
  readonly mountRefId: NodeId | null;
  readonly holePreset: 'M3' | 'M4' | 'M5' | 'M6' | 'custom';
  readonly holeType: HoleType;
  readonly holeDiaMm: number;
  readonly holeDepthMm: number;
  readonly holeThroughAll: boolean;
  readonly slotLengthMm: number;
  readonly slotWidthMm: number;
  readonly slotDepthMm: number;
  readonly slotAngleDeg: number;
  readonly bossOuterDiaMm: number;
  readonly bossPilotDiaMm: number;
  readonly bossHeightMm: number;
  readonly bossOp: ExtrudeOperation;
  // Join & Finish tab state
  readonly bridgeStartKey: string | null;
  readonly bridgeEndKey: string | null;
  readonly bridgeProfileKind: 'rect' | 'round' | 'sketch';
  readonly bridgeWidthMm: number;
  readonly bridgeThicknessMm: number;
  readonly bridgeDiameterMm: number;
  readonly bridgeCustomSketchId: NodeId | null;
  readonly bridgeOp: BridgeOperation;
  readonly loftSketchIds: readonly NodeId[];
  readonly loftRuled: boolean;
  readonly filletMode: FilletMode;
  readonly filletRadiusMm: number;
  readonly lastStatus: string | null;
  readonly lastError: string | null;
  readonly busy: boolean;
  // Handlers
  readonly onChangeTab: (tab: ScanSolidTab) => void;
  readonly onChangeBuildKind: (kind: ScanBuildKind) => void;
  readonly onChangeJoinKind: (kind: ScanJoinKind) => void;
  readonly onChangeSketchId: (id: NodeId | null) => void;
  readonly onChangeTargetSolidId: (id: NodeId | null) => void;
  readonly onChangeExtrudeDepth: (v: number) => void;
  readonly onChangeExtrudeDir: (v: ExtrudeDirection) => void;
  readonly onChangeExtrudeOp: (v: ExtrudeOperation) => void;
  readonly onChangeRevolveAngle: (v: number) => void;
  readonly onChangeRevolveAxisKind: (v: 'base-x' | 'base-y' | 'fitted-axis') => void;
  readonly onChangeRevolveOp: (v: RevolveOperation) => void;
  readonly onChangeMountRefId: (id: NodeId | null) => void;
  readonly onChangeHolePreset: (p: 'M3' | 'M4' | 'M5' | 'M6' | 'custom') => void;
  readonly onChangeHoleType: (t: HoleType) => void;
  readonly onChangeHoleDia: (v: number) => void;
  readonly onChangeHoleDepth: (v: number) => void;
  readonly onChangeHoleThroughAll: (v: boolean) => void;
  readonly onChangeSlotLength: (v: number) => void;
  readonly onChangeSlotWidth: (v: number) => void;
  readonly onChangeSlotDepth: (v: number) => void;
  readonly onChangeSlotAngle: (v: number) => void;
  readonly onChangeBossOuterDia: (v: number) => void;
  readonly onChangeBossPilotDia: (v: number) => void;
  readonly onChangeBossHeight: (v: number) => void;
  readonly onChangeBossOp: (v: ExtrudeOperation) => void;
  readonly onChangeBridgeStart: (key: string | null) => void;
  readonly onChangeBridgeEnd: (key: string | null) => void;
  readonly onChangeBridgeProfileKind: (k: 'rect' | 'round' | 'sketch') => void;
  readonly onChangeBridgeWidth: (v: number) => void;
  readonly onChangeBridgeThickness: (v: number) => void;
  readonly onChangeBridgeDiameter: (v: number) => void;
  readonly onChangeBridgeCustomSketch: (id: NodeId | null) => void;
  readonly onChangeBridgeOp: (op: BridgeOperation) => void;
  readonly onToggleLoftSketch: (id: NodeId) => void;
  readonly onChangeLoftRuled: (v: boolean) => void;
  readonly onChangeFilletMode: (m: FilletMode) => void;
  readonly onChangeFilletRadius: (v: number) => void;
  readonly onApply: () => void;
  readonly onOpenInParts: (tool: ScanPartsHandoffTool) => void;
  readonly onClose: () => void;
  // P1 Carry-Over & Relief props (F5.3, F5.7, F5.8, F5.9)
  readonly p1?: ScanSolidsP1ChromeSlice | undefined;
};

export type ScanSolidsP1ChromeSlice = {
  readonly carryKind: ScanCarryKind;
  readonly onChangeCarryKind: (k: ScanCarryKind) => void;
  readonly pathChoices: readonly {
    readonly id: NodeId;
    readonly name: string;
    readonly is3D: boolean;
    readonly pointCount: number;
  }[];
  readonly pathSketchId: NodeId | null;
  readonly onChangePathSketchId: (id: NodeId | null) => void;
  readonly sweepOp: 'new-body' | 'join' | 'cut';
  readonly onChangeSweepOp: (v: 'new-body' | 'join' | 'cut') => void;
  readonly pipeOuterDiaMm: number;
  readonly onChangePipeOuterDia: (v: number) => void;
  readonly pipeInnerDiaMm: number;
  readonly onChangePipeInnerDia: (v: number) => void;
  readonly pipeTwistDeg: number;
  readonly onChangePipeTwist: (v: number) => void;
  readonly pipeSegments: number;
  readonly onChangePipeSegments: (v: number) => void;
  readonly shellThicknessMm: number;
  readonly onChangeShellThickness: (v: number) => void;
  readonly shellDirection: 'inside' | 'outside';
  readonly onChangeShellDirection: (v: 'inside' | 'outside') => void;
  readonly shellOpenFaces: 'none' | 'top' | 'bottom' | 'both';
  readonly onChangeShellOpenFaces: (v: 'none' | 'top' | 'bottom' | 'both') => void;
  readonly splitPlane: 'XY' | 'XZ' | 'YZ';
  readonly onChangeSplitPlane: (v: 'XY' | 'XZ' | 'YZ') => void;
  readonly splitOffsetMm: number;
  readonly onChangeSplitOffset: (v: number) => void;
  readonly splitKeep: 'both' | 'a' | 'b';
  readonly onChangeSplitKeep: (v: 'both' | 'a' | 'b') => void;
  readonly planeChoices: readonly { readonly id: string; readonly label: string }[];
  readonly mirrorPlaneId: string;
  readonly onChangeMirrorPlaneId: (id: string) => void;
  readonly mirrorResult: 'new-body' | 'join';
  readonly onChangeMirrorResult: (v: 'new-body' | 'join') => void;
  readonly patternMode: 'linear' | 'circular';
  readonly onChangePatternMode: (v: 'linear' | 'circular') => void;
  readonly patternCount: number;
  readonly onChangePatternCount: (v: number) => void;
  readonly patternSpacingMm: number;
  readonly onChangePatternSpacing: (v: number) => void;
  readonly patternAngleDeg: number;
  readonly onChangePatternAngle: (v: number) => void;
  readonly patternLinearDir: 'X' | 'Y' | 'Z';
  readonly onChangePatternLinearDir: (v: 'X' | 'Y' | 'Z') => void;
  readonly axisChoices: readonly { readonly id: string; readonly label: string }[];
  readonly patternAxisId: string;
  readonly onChangePatternAxisId: (id: string) => void;
  readonly reliefBrushActive: boolean;
  readonly onToggleReliefBrush: () => void;
  readonly reliefMode: 'gap' | 'thickness';
  readonly onChangeReliefMode: (v: 'gap' | 'thickness') => void;
  readonly reliefRadiusMm: number;
  readonly onChangeReliefRadius: (v: number) => void;
  readonly reliefDeltaMm: number;
  readonly onChangeReliefDelta: (v: number) => void;
  readonly reliefUsePressure: boolean;
  readonly onChangeReliefUsePressure: (v: boolean) => void;
  readonly reliefBaseOffsetMm: number;
  readonly onChangeReliefBaseOffset: (v: number) => void;
  readonly reliefBaseThicknessMm: number;
  readonly onChangeReliefBaseThickness: (v: number) => void;
  readonly reliefMinThicknessMm: number;
  readonly onChangeReliefMinThickness: (v: number) => void;
  readonly reliefSmoothIters: number;
  readonly onChangeReliefSmoothIters: (v: number) => void;
  readonly reliefDirection: 'outside' | 'inside' | 'both';
  readonly onChangeReliefDirection: (v: 'outside' | 'inside' | 'both') => void;
  readonly reliefZones: readonly {
    readonly id: string;
    readonly mode: 'gap' | 'thickness';
    readonly radiusMm: number;
    readonly deltaMm: number;
  }[];
  readonly onAddCenterReliefZone: () => void;
  readonly onRemoveReliefZone: (id: string) => void;
  readonly onClearReliefZones: () => void;
  readonly reliefPreviewStats: string | null;
  readonly reliefLegendStops: readonly { readonly valueLabel: string; readonly colorHex: string }[];
  readonly reliefPreviewEnabled: boolean;
  readonly onToggleReliefPreview: () => void;
};

export type ScanHybridBooleanChromeProps = {
  readonly bodies: readonly HybridBooleanBodyRef[];
  readonly operation: HybridBooleanOp;
  readonly targetId: string | null;
  readonly toolId: string | null;
  readonly clearanceMm: number;
  readonly keepTools: boolean;
  readonly buildClosedCutter: boolean;
  readonly cutterThicknessMm: number;
  readonly flipCutter: boolean;
  readonly route: HybridBooleanRoute;
  readonly toolIsOpenScan: boolean;
  readonly targetIsOpenScan: boolean;
  readonly busy: boolean;
  readonly progressPct: number;
  readonly lastStatus: string | null;
  readonly lastError: string | null;
  readonly onChangeOperation: (op: HybridBooleanOp) => void;
  readonly onChangeTargetId: (id: string | null) => void;
  readonly onChangeToolId: (id: string | null) => void;
  readonly onChangeClearanceMm: (v: number) => void;
  readonly onChangeKeepTools: (v: boolean) => void;
  readonly onChangeBuildClosedCutter: (v: boolean) => void;
  readonly onChangeCutterThicknessMm: (v: number) => void;
  readonly onChangeFlipCutter: (v: boolean) => void;
  readonly onApply: () => void;
  readonly onCancelJob: () => void;
  readonly onOpenInParts: () => void;
  readonly onClose: () => void;
};
