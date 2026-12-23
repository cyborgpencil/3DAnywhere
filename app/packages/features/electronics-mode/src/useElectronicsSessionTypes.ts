import type { ReactNode } from 'react';
import type {
  CustomFootprintModel3D,
  ElectronicsProjectData,
  ElectronicsRotationDeg,
  ElectronicsSimulationConfig,
  FeatureHostContext,
  Pcb3dOverlaySpec,
} from '@3da/core';
import type { SpiceSimulationResult } from './model/spiceSolverEngine';
import type { ElectronicsToolId, ElectronicsWorkspaceView, PcbToolId } from './electronicsTools';
import type { AutorouterOptions } from './model/autorouterEngine';
import type { DrcFinding, DrcReport } from './model/drcEngine';
import type { ErcFinding, ErcReport } from './model/ercEngine';
import type { Pcb3dClearanceFinding, Pcb3dClearanceReport } from './model/pcb3dClearance';
import type { PcbBendFlip, PcbRouteAngleMode, PcbRouteLayer } from './model/pcbRouting';
import type { PcbRoutingAssistMode } from './model/routingAssists';
import type { SchematicSelection } from './model/schematicOps';
import type { MechanicalSketchSource } from './model/sketchToPcb';
import type { PcbCamProfileId } from './model/pcbCamHandoff';
import type { EnclosureBodySummary } from './ui/Pcb3dEnclosurePanel';

export type ElectronicsRightTab = 'inspect' | 'sheets' | 'erc';

/** Props passed to the lazy-loaded `ElectronicsChrome` component. */
export type ElectronicsChromeRenderProps = {
  readonly data: ElectronicsProjectData;
  readonly mechanicalSketches: readonly MechanicalSketchSource[];
  readonly workspaceView: ElectronicsWorkspaceView;
  readonly tool: ElectronicsToolId;
  readonly pcbTool: PcbToolId;
  readonly pcbLayer: PcbRouteLayer;
  readonly pcbAngleMode: PcbRouteAngleMode;
  readonly pcbBendFlip: PcbBendFlip;
  readonly routingAssistMode: PcbRoutingAssistMode;
  readonly selectedFootprintIds: readonly string[];
  readonly activeNetClassId: string;
  readonly pcbRightTab: 'route' | 'drc' | 'adv';
  readonly drcReport: DrcReport | null;
  readonly drcFocus: DrcFinding | null;
  readonly selection: SchematicSelection;
  readonly selectedLibraryPartId: string;
  readonly placementRotation: ElectronicsRotationDeg;
  readonly highlightedNetId: string | null;
  readonly pendingLabelName: string;
  readonly pendingBusName: string;
  readonly rightTab: ElectronicsRightTab;
  readonly ercReport: ErcReport | null;
  readonly ercFocus: ErcFinding | null;
  readonly hasClipboard: boolean;
  readonly onWorkspaceViewChange: (view: ElectronicsWorkspaceView) => void;
  readonly onToolChange: (tool: ElectronicsToolId) => void;
  readonly onPcbToolChange: (tool: PcbToolId) => void;
  readonly onPcbLayerChange: (layer: PcbRouteLayer) => void;
  readonly onPcbAngleModeChange: (mode: PcbRouteAngleMode) => void;
  readonly onToggleBendFlip: () => void;
  readonly onRoutingAssistModeChange: (mode: PcbRoutingAssistMode) => void;
  readonly onSelectFootprints: (ids: readonly string[]) => void;
  readonly onActiveNetClassChange: (id: string) => void;
  readonly onPcbRightTabChange: (tab: 'route' | 'drc' | 'adv') => void;
  readonly onRunDrc: () => void;
  readonly onFocusDrcFinding: (finding: DrcFinding) => void;
  readonly onCrossProbeToSchematic: (footprintId: string) => void;
  readonly onRotateFootprint: () => void;
  readonly onFlipFootprint: () => void;
  readonly onToggleFootprintLock: () => void;
  readonly onSelectLibraryPart: (partId: string) => void;
  readonly onSelectionChange: (sel: SchematicSelection) => void;
  readonly onHighlightNet: (netId: string | null) => void;
  readonly onPendingLabelChange: (name: string) => void;
  readonly onPendingBusNameChange: (name: string) => void;
  readonly onRightTabChange: (tab: ElectronicsRightTab) => void;
  readonly onRunErc: () => void;
  readonly onFocusFinding: (finding: ErcFinding) => void;
  readonly onPickBusMemberLabel: (memberName: string) => void;
  readonly onRotatePlacement: () => void;
  readonly onRotateSelection: () => void;
  readonly onMirrorSelection: () => void;
  readonly onCopySelection: () => void;
  readonly onPasteClipboard: () => void;
  readonly onDeleteSelection: () => void;
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
  readonly onToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly enclosureBodies: readonly EnclosureBodySummary[];
  readonly clearanceReport: Pcb3dClearanceReport | null;
  readonly pcb3dFocusRefDes: string | null;
  readonly onPcb3dOverlayChange: (spec: Pcb3dOverlaySpec | null) => void;
  readonly onPush2dTo3d: () => void;
  readonly onPull3dTo2d: () => void;
  readonly onCreateEnclosureShell: (lidHeightAboveBoardMm: number) => void;
  readonly onRunClearanceCheck: () => void;
  readonly onFocusClearanceFinding: (finding: Pcb3dClearanceFinding) => void;
  readonly onExportPcb3dStl: () => void;
  readonly onExportPcb3dStep: () => void;
  readonly renderClashOverlay: () => ReactNode;
  readonly onExportGerberZip: () => void;
  readonly onExportOdbZip: () => void;
  readonly onExportBomCsv: (variantId?: string) => void;
  readonly onExportCplCsv: (side: 'top' | 'bottom', variantId?: string) => void;
  readonly onExportDrawingsSvg: (variantId?: string) => void;
  readonly onExportDrawingsPdf: (variantId?: string) => void;
  readonly onSendPcbToCam: (opts: {
    readonly profileId: PcbCamProfileId;
    readonly side: 'top' | 'bottom';
    readonly cutDepthMm?: number | undefined;
    readonly isolationPasses?: number | undefined;
  }) => void;
  readonly autorouterStatus: string | null;
  readonly autorouterRunning: boolean;
  readonly onRunAutorouter: (options: AutorouterOptions) => void;
  readonly onCancelAutorouter: () => void;
  readonly onExportUsedLibraryJson: () => void;
  readonly onImportLibraryFile: (fileName: string, content: string) => void;
  readonly onImportFootprint3dModel: (
    fileName: string,
    bytes: Uint8Array,
    onAttached: (model: CustomFootprintModel3D) => void,
  ) => void;
  readonly spiceResult: SpiceSimulationResult | null;
  readonly spiceRunning: boolean;
  readonly spiceStatus: string | null;
  readonly onRunSpiceSim: (config: ElectronicsSimulationConfig) => void;
  readonly onCancelSpiceSim: () => void;
};

export type ElectronicsFeatureSessionDeps = {
  readonly host: FeatureHostContext;
  readonly electronics: ElectronicsProjectData | undefined;
  readonly mechanicalSketches?: readonly MechanicalSketchSource[] | undefined;
  readonly enclosureBodies?: readonly EnclosureBodySummary[] | undefined;
  readonly clearanceReport?: Pcb3dClearanceReport | null | undefined;
  readonly pcb3dFocusRefDes?: string | null | undefined;
  readonly onCommitElectronics: (next: ElectronicsProjectData, label: string) => void;
  readonly onPush2dTo3d?: ((data: ElectronicsProjectData) => void) | undefined;
  readonly onPull3dTo2d?: ((data: ElectronicsProjectData) => void) | undefined;
  readonly onCreateEnclosureShell?:
    ((data: ElectronicsProjectData, lidHeightAboveBoardMm: number) => void) | undefined;
  readonly onRunClearanceCheck?: ((data: ElectronicsProjectData) => void) | undefined;
  readonly onFocusClearanceFinding?: ((finding: Pcb3dClearanceFinding) => void) | undefined;
  readonly onExportPcb3dStl?: ((data: ElectronicsProjectData) => void) | undefined;
  readonly onExportPcb3dStep?: ((data: ElectronicsProjectData) => void) | undefined;
  readonly onExportGerberZip?: ((data: ElectronicsProjectData) => void) | undefined;
  readonly onExportOdbZip?: ((data: ElectronicsProjectData) => void) | undefined;
  readonly onExportBomCsv?:
    ((data: ElectronicsProjectData, variantId?: string) => void) | undefined;
  readonly onExportCplCsv?:
    | ((data: ElectronicsProjectData, side: 'top' | 'bottom', variantId?: string) => void)
    | undefined;
  readonly onExportDrawingsSvg?:
    ((data: ElectronicsProjectData, variantId?: string) => void) | undefined;
  readonly onExportDrawingsPdf?:
    ((data: ElectronicsProjectData, variantId?: string) => void) | undefined;
  readonly onSendPcbToCam?:
    | ((
        data: ElectronicsProjectData,
        opts: {
          readonly profileId: PcbCamProfileId;
          readonly side: 'top' | 'bottom';
          readonly cutDepthMm?: number | undefined;
          readonly isolationPasses?: number | undefined;
        },
      ) => void)
    | undefined;
  readonly autorouterStatus?: string | null | undefined;
  readonly autorouterRunning?: boolean | undefined;
  readonly onRunAutorouter?:
    ((data: ElectronicsProjectData, options: AutorouterOptions) => void) | undefined;
  readonly onCancelAutorouter?: (() => void) | undefined;
  readonly onExportUsedLibraryJson?: ((data: ElectronicsProjectData) => void) | undefined;
  readonly onImportLibraryFile?:
    ((data: ElectronicsProjectData, fileName: string, content: string) => void) | undefined;
  readonly onImportFootprint3dModel?:
    | ((
        fileName: string,
        bytes: Uint8Array,
        onAttached: (model: CustomFootprintModel3D) => void,
      ) => void)
    | undefined;
  readonly spiceResult?: SpiceSimulationResult | null | undefined;
  readonly spiceRunning?: boolean | undefined;
  readonly spiceStatus?: string | null | undefined;
  readonly onRunSpiceSim?:
    ((data: ElectronicsProjectData, config: ElectronicsSimulationConfig) => void) | undefined;
  readonly onCancelSpiceSim?: (() => void) | undefined;
  readonly renderClashOverlay?: (() => ReactNode) | undefined;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
  readonly renderChrome: (props: ElectronicsChromeRenderProps) => ReactNode;
};
