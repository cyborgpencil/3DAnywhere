import type { ReactNode } from 'react';
import type {
  CamFixturePresetId,
  CamGuideCurveVisual,
  CamOperation,
  CamOverlaySpec,
  CamPlateGridKind,
  CamPostFlavor,
  CamProbeMacroKind,
  CamProjectData,
  CamSetupRecord,
  CamStockBox,
  CamStockSetup,
  CamTool,
  CamToolpathSegment,
  FeatureHostContext,
  HostBodyMeshView,
  ProjectDocument,
  Vec3Mm,
} from '@3da/core';
import type { CamSetupMetaPatch } from './CamSetupPanel';
import type { LeftRailPartAction } from '@3da/ui';
import type { Cam25dDraft } from './Cam25dPanel';
import type { Cam4AxisDraft } from './Cam4AxisPanel';
import type { CamDrillHole, DrillingToolpathResult } from './drilling';
import type { CamLaserDraft } from './CamLaserPanel';
import type { CamMeshIntakeAnalysis } from './cam3dRelief';
import type { CamRotaryToolpathResult } from './cam4Axis';
import type { CamToolpathResult } from './dropCutter';
import type { CylinderSimulationResult } from './camCylinderSim';
import type { DrillingDraft } from './CamDrillingPanel';
import type { FinishingDraft } from './CamFinishingPanel';
import type { FlowlinePickTarget } from './CamFlowlineFields';
import type { FlowlineFaceOption, FlowlineGuideOption } from './camFlowlineGeometry';
import type { LaserToolpathOutput } from './camLaserEngine';
import type { LaserSimulationResult } from './camLaserSim';
import type { RoughingDraft } from './CamRoughingPanel';
import type { StockSimulationResult } from './stockSim';

export type CamPanelKind =
  | 'none'
  | 'setup'
  | 'tools'
  | 'ops25d'
  | 'roughing'
  | 'finishing'
  | 'drilling'
  | 'rotary'
  | 'laser'
  | 'controller'
  | 'simulate'
  | 'ops'
  | 'post';

export type CamRunnerStateSlice = {
  readonly active: boolean;
  readonly setActive: (v: boolean) => void;
  readonly panel: CamPanelKind;
  readonly setPanel: (p: CamPanelKind) => void;
  readonly featureLoaded: boolean;
  readonly setupDraft: CamStockSetup | null;
  readonly setSetupDraft: (
    fn: CamStockSetup | null | ((c: CamStockSetup | null) => CamStockSetup | null),
  ) => void;
  readonly finishingDraft: FinishingDraft | null;
  readonly setFinishingDraft: (
    fn: FinishingDraft | null | ((c: FinishingDraft | null) => FinishingDraft | null),
  ) => void;
  readonly roughingDraft: RoughingDraft | null;
  readonly setRoughingDraft: (
    fn: RoughingDraft | null | ((c: RoughingDraft | null) => RoughingDraft | null),
  ) => void;
  readonly drillingDraft: DrillingDraft | null;
  readonly setDrillingDraft: (
    fn: DrillingDraft | null | ((c: DrillingDraft | null) => DrillingDraft | null),
  ) => void;
  readonly draft25d: Cam25dDraft | null;
  readonly setDraft25d: (
    fn: Cam25dDraft | null | ((c: Cam25dDraft | null) => Cam25dDraft | null),
  ) => void;
  readonly draft4Axis: Cam4AxisDraft | null;
  readonly setDraft4Axis: (
    fn: Cam4AxisDraft | null | ((c: Cam4AxisDraft | null) => Cam4AxisDraft | null),
  ) => void;
  readonly activeToolId: string;
  readonly busy: boolean;
  readonly setBusy: (v: boolean) => void;
  readonly progressText: string | null;
  readonly result: CamToolpathResult | null;
  readonly rotaryResult: CamRotaryToolpathResult | null;
  readonly cylSimResult: CylinderSimulationResult | null;
  readonly drillResult: DrillingToolpathResult | null;
  readonly ncText: string | null;
  readonly simResult: StockSimulationResult | null;
  readonly setSimResult: (r: StockSimulationResult | null) => void;
  readonly laserDraft: CamLaserDraft | null;
  readonly setLaserDraft: (
    fn: CamLaserDraft | null | ((c: CamLaserDraft | null) => CamLaserDraft | null),
  ) => void;
  readonly laserResult: LaserToolpathOutput | null;
  readonly laserSimResult: LaserSimulationResult | null;
  readonly lastExportLabel: string | null;
  readonly flowOpts: {
    readonly faces: readonly FlowlineFaceOption[];
    readonly guides: readonly FlowlineGuideOption[];
  };
  readonly flowlinePickTarget: FlowlinePickTarget;
  readonly setFlowlinePickTarget: (target: FlowlinePickTarget) => void;
  readonly flowlineGuideCurves: readonly CamGuideCurveVisual[];
  readonly ensureLoaded: () => Promise<void>;
  readonly openPanel: (panel: Exclude<CamPanelKind, 'none'>) => Promise<void>;
  readonly onApplySetup: () => void;
  readonly savedSetups?: readonly CamSetupRecord[] | undefined;
  readonly activeSetupId?: string | undefined;
  readonly setupMeta?:
    | {
        readonly materialId: string;
        readonly fixturePreset: CamFixturePresetId;
        readonly flipAxis: 'off' | 'x' | 'y';
        readonly showPlateGrid: boolean;
        readonly plateGridKind: CamPlateGridKind;
        readonly clamps: string;
        readonly notes: string;
      }
    | undefined;
  readonly onChangeSetupMeta?: ((patch: CamSetupMetaPatch) => void) | undefined;
  readonly onSelectSavedSetup?: ((id: string) => void) | undefined;
  readonly onSaveSetup?: (() => void) | undefined;
  readonly onSaveSetupAs?: ((name: string) => void) | undefined;
  readonly onDuplicateSetup?: ((id: string) => void) | undefined;
  readonly onRenameSetup?: ((id: string, name: string) => void) | undefined;
  readonly onDeleteSetup?: ((id: string) => void) | undefined;
  readonly hydrateSavedSetups?:
    ((doc: ProjectDocument, camData: CamProjectData) => CamStockSetup) | undefined;
  readonly onSaveTool: (tool: CamTool) => void;
  readonly onDeleteTool?: ((toolId: string) => void) | undefined;
  readonly onImportTools: (tools: readonly CamTool[]) => void;
  readonly onGenerate25d: () => Promise<void>;
  readonly onGenerate4Axis: () => Promise<void>;
  readonly onRunCylinderSim: (progress01?: number) => Promise<void>;
  readonly onEmitProbeNc: (nc: string, kind: CamProbeMacroKind) => void;
  readonly onGenerateFinishing: () => Promise<void>;
  readonly onGenerateRoughing: () => Promise<void>;
  readonly onGenerateDrilling: () => Promise<void>;
  readonly onToggleOpSuppressed: (opId: string) => void;
  readonly onRecalcOp: (op: CamOperation) => void;
  readonly onDeleteOp: (opId: string) => void;
  readonly onChangePostDialect: (dialect: CamPostFlavor) => void;
  readonly onExportNc: () => void;
  readonly onShareNc?: (() => void) | undefined;
  readonly onGenerateLaser: () => Promise<void>;
  readonly onSimulateLaser: (progress01?: number) => Promise<void>;
  readonly onDownloadTmpGcode: () => void;
  readonly onDownloadFrameGcode: () => void;
};

export type CamChromeRenderProps = {
  readonly active: boolean;
  readonly panel: CamPanelKind;
  readonly camV2Enabled: boolean;
  readonly camThreadMillEnabled: boolean;
  readonly meshIntake: CamMeshIntakeAnalysis | null;
  readonly projectName: string;
  readonly setupDraft: CamStockSetup | null;
  readonly stockPreview: CamStockBox | null;
  readonly tools: readonly CamTool[];
  readonly sketches?: readonly { readonly id: string; readonly name: string }[] | undefined;
  readonly operations: readonly CamOperation[];
  readonly currentGeometryHash: string;
  readonly selectedToolId: string;
  readonly finishingDraft: FinishingDraft | null;
  readonly flowlineFaces: readonly FlowlineFaceOption[];
  readonly flowlineGuides: readonly FlowlineGuideOption[];
  readonly flowlinePickTarget: FlowlinePickTarget;
  readonly onFlowlinePickTarget: (target: FlowlinePickTarget) => void;
  readonly roughingDraft: RoughingDraft | null;
  readonly drillingDraft: DrillingDraft | null;
  readonly draft25d: Cam25dDraft | null;
  readonly draft4Axis: Cam4AxisDraft | null;
  readonly laserDraft: CamLaserDraft | null;
  readonly laserResult: LaserToolpathOutput | null;
  readonly laserSimResult: LaserSimulationResult | null;
  readonly lastLaserExportLabel: string | null;
  readonly detectedHoles: readonly CamDrillHole[];
  readonly busy: boolean;
  readonly progressText: string | null;
  readonly result: CamToolpathResult | null;
  readonly rotaryResult: CamRotaryToolpathResult | null;
  readonly cylSimResult: CylinderSimulationResult | null;
  readonly drillResult: DrillingToolpathResult | null;
  readonly ncText: string | null;
  readonly simProgress01: number;
  readonly simPlaying: boolean;
  readonly simSpeed: number;
  readonly onChangeSimSpeed: (speed: number) => void;
  readonly showMillHeadAndHolder?: boolean | undefined;
  readonly onToggleShowMillHead?: ((show: boolean) => void) | undefined;
  readonly cylProgress01: number;
  readonly cylPlaying: boolean;
  readonly onScrubCylSim: (p01: number) => void;
  readonly onTogglePlayCylSim: () => void;
  readonly simResult: StockSimulationResult | null;
  readonly onChangeSetup: (patch: Partial<CamStockSetup>) => void;
  readonly onApplySetup: () => void;
  readonly savedSetups?: readonly CamSetupRecord[] | undefined;
  readonly activeSetupId?: string | undefined;
  readonly materialId?: string | undefined;
  readonly fixturePreset?: CamFixturePresetId | undefined;
  readonly flipAxis?: 'off' | 'x' | 'y' | undefined;
  readonly showPlateGrid?: boolean | undefined;
  readonly plateGridKind?: CamPlateGridKind | undefined;
  readonly clamps?: string | undefined;
  readonly notes?: string | undefined;
  readonly onSelectSavedSetup?: ((id: string) => void) | undefined;
  readonly onSaveSetup?: (() => void) | undefined;
  readonly onSaveSetupAs?: ((name: string) => void) | undefined;
  readonly onDuplicateSetup?: ((id: string) => void) | undefined;
  readonly onRenameSetup?: ((id: string, name: string) => void) | undefined;
  readonly onDeleteSetup?: ((id: string) => void) | undefined;
  readonly onChangeSetupMeta?: ((patch: CamSetupMetaPatch) => void) | undefined;
  readonly onSelectTool: (toolId: string) => void;
  readonly onSaveTool: (tool: CamTool) => void;
  readonly onDeleteTool?: ((toolId: string) => void) | undefined;
  readonly onImportTools: (tools: readonly CamTool[]) => void;
  readonly onChange25d: (patch: Partial<Cam25dDraft>) => void;
  readonly onGenerate25d: () => void;
  readonly onChange4Axis: (patch: Partial<Cam4AxisDraft>) => void;
  readonly onGenerate4Axis: () => void;
  readonly onRunCylinderSim: () => void;
  readonly onChangeLaser: (patch: Partial<CamLaserDraft>) => void;
  readonly onGenerateLaser: () => void;
  readonly onSimulateLaser: (progress01?: number) => void;
  readonly onDownloadTmpGcode: () => void;
  readonly onDownloadFrameGcode: () => void;
  readonly onEmitProbeNc: (nc: string, macroKind: CamProbeMacroKind) => void;
  readonly onChangeFinishing: (patch: Partial<FinishingDraft>) => void;
  readonly onGenerateFinishing: () => void;
  readonly onChangeRoughing: (patch: Partial<RoughingDraft>) => void;
  readonly onGenerateRoughing: () => void;
  readonly onChangeDrilling: (patch: Partial<DrillingDraft>) => void;
  readonly onGenerateDrilling: () => void;
  readonly onToggleOpSuppressed: (opId: string) => void;
  readonly onRecalcOp: (op: CamOperation) => void;
  readonly onDeleteOp: (opId: string) => void;
  readonly onChangePostDialect: (dialect: CamPostFlavor) => void;
  readonly onScrubSim: (p01: number) => void;
  readonly onTogglePlaySim: () => void;
  readonly onRunSim: () => void;
  readonly onRunSimNc: () => void;
  readonly onCleanStockView?: (() => void) | undefined;
  readonly onExportNc: () => void;
  readonly onShareNc?: (() => void) | undefined;
  readonly onOpenPost: () => void;
  readonly onOpen25d: () => void;
  readonly onOpenController?: (() => void) | undefined;
  readonly onClosePanel: () => void;
};

export type CamFeatureSessionBridge = {
  readonly resolveCamProject: (doc: ProjectDocument) => {
    readonly setup: CamStockSetup;
    readonly tools: readonly CamTool[];
    readonly operations: readonly CamOperation[];
  };
  readonly computeStockBox: (
    meshes: readonly HostBodyMeshView[],
    setup: CamStockSetup,
  ) => CamStockBox;
  readonly detectPartHoles: (
    doc: ProjectDocument,
    stockThicknessMm: number,
  ) => readonly CamDrillHole[];
  readonly computeCamGeometryHash: (doc: ProjectDocument, setup: CamStockSetup) => string;
  readonly analyzeCamMeshIntake: (meshes: readonly HostBodyMeshView[]) => CamMeshIntakeAnalysis;
  readonly buildCamMachineVisual: (args: {
    readonly stockPreview: CamStockBox;
    readonly panel: CamPanelKind;
    readonly toolId: string;
    readonly segments: readonly CamToolpathSegment[];
    readonly simProgress01: number;
    readonly hasSimMesh: boolean;
    readonly tools: readonly CamTool[];
    readonly fixturePreset?: CamFixturePresetId | undefined;
    readonly showPlateGrid?: boolean | undefined;
    readonly plateGridKind?: CamPlateGridKind | undefined;
    readonly showMillHeadAndHolder?: boolean | undefined;
    readonly showInCleanView?: boolean | undefined;
    readonly simToolTipMm?: Vec3Mm | undefined;
  }) => CamOverlaySpec['machine'];
  readonly buildCamRailActions: (args: {
    readonly panel: CamPanelKind;
    readonly hasNc: boolean;
    readonly hasToolpath: boolean;
    readonly hasOps: boolean;
    readonly onOpenPanel: (panel: CamPanelKind) => void;
    readonly onPost: () => void;
  }) => readonly LeftRailPartAction[];
  readonly initDraftsOnEnter: (doc: ProjectDocument, state: CamRunnerStateSlice) => Promise<void>;
  readonly runStockSimAt: (args: {
    readonly meshes: readonly HostBodyMeshView[];
    readonly setupDraft: CamStockSetup | null;
    readonly toolId: string;
    readonly segments: CamToolpathResult['segments'];
    readonly progress01: number;
    readonly gcodeText?: string | undefined;
  }) => Promise<StockSimulationResult | null>;
  readonly renderChrome: (props: CamChromeRenderProps) => ReactNode;
};

export type CamFeatureSessionDeps = {
  readonly host: FeatureHostContext;
  readonly doc: ProjectDocument;
  readonly meshes: readonly HostBodyMeshView[];
  readonly state: CamRunnerStateSlice;
  readonly bridge: CamFeatureSessionBridge;
};
