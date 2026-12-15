import type { ReactNode } from 'react';
import type { NodeId, ScanCropBoxMm, ScanNode, ScanUnit, WorldScanCloud } from '@3da/core';
import type * as ScanModeApi from './index';
import type { ScanToolId } from './scanModeTools';
import type {
  ScanMeshData,
  ScanPointCloudData,
  ScanReconstructOptions,
  ScanSliceOptions,
  ScanSliceResult,
  ScanWorkerJobInput,
  ScanWorkerJobOutput,
} from './scanTypes';

export type ScanModeFeatureApi = Pick<
  typeof ScanModeApi,
  | 'buildPointCloudData'
  | 'buildSampleScanPly'
  | 'buildScanModeRailActions'
  | 'buildSliceSketchCommands'
  | 'computeSectionSlice'
>;

export type ScanChromeRenderProps = {
  readonly activeTool: ScanToolId | null;
  readonly activeScan: ScanNode | null;
  readonly cropBox: ScanCropBoxMm | null;
  readonly sigma: number;
  readonly decimateTarget: number;
  readonly remeshEdgeMm: number;
  readonly reconOpts: ScanReconstructOptions;
  readonly sliceOpts: ScanSliceOptions;
  readonly sliceLoopCount: number;
  readonly busy: boolean;
  readonly progressPct: number;
  readonly error: string | null;
  readonly onImportBytes: (fileName: string, bytes: Uint8Array, units: ScanUnit) => void;
  readonly onImportSample: (units: ScanUnit) => void;
  readonly onSwitchTool: (tool: ScanToolId) => void;
  readonly onChangeCropBox: (box: ScanCropBoxMm) => void;
  readonly onChangeSigma: (sigma: number) => void;
  readonly onResetCropBox: () => void;
  readonly onApplyCrop: () => void;
  readonly onApplyClean: () => void;
  readonly onChangeDecimateTarget: (v: number) => void;
  readonly onChangeRemeshEdgeMm: (v: number) => void;
  readonly onApplyDecimateOrRemesh: () => void;
  readonly onChangeReconOpts: (opts: ScanReconstructOptions) => void;
  readonly onApplyReconstruct: () => void;
  readonly onChangeSliceOpts: (opts: ScanSliceOptions) => void;
  readonly onSendSliceToSketch: () => void;
  readonly onCancelJob: () => void;
  readonly onClose: () => void;
};

export type ScanWorkerRunnerSlice = {
  readonly busy: boolean;
  readonly progressPct: number;
  readonly error: string | null;
  readonly cancelJob: () => void;
  readonly runWorkerJob: (
    key: string,
    input: ScanWorkerJobInput,
  ) => Promise<ScanWorkerJobOutput | null>;
};

export type ScanPreviewOverlaySpec = {
  readonly scanId: NodeId;
  readonly cropBox?: ScanCropBoxMm | undefined;
  readonly sectionSlice?:
    | {
        readonly plane: ScanSliceResult['plane'];
        readonly offsetMm: number;
        readonly boundsMm: ScanCropBoxMm;
        readonly loops: ScanSliceResult['loops3D'];
      }
    | undefined;
};

export type ScanSessionBridge = {
  readonly getScanRecord: (scan: ScanNode) => { readonly cloud: ScanPointCloudData } | undefined;
  readonly setPreviewOverlay: (overlay: ScanPreviewOverlaySpec | null) => void;
  readonly commitImportedScan: (
    mod: ScanModeFeatureApi,
    fileName: string,
    res: Extract<ScanWorkerJobOutput, { readonly op: 'parse' }>,
  ) => { readonly scanId: NodeId; readonly cloud: ScanPointCloudData };
  readonly applyCloudUpdate: (
    mod: ScanModeFeatureApi,
    scan: ScanNode,
    cloud: ScanPointCloudData,
    patch: Partial<ScanNode>,
    label: string,
    toast: string,
  ) => void;
  readonly exportScanAsMeshFile: (
    cloud: ScanPointCloudData,
    scanName: string,
    fmt: 'stl',
  ) => Promise<{
    readonly fileName: string;
    readonly triangleCount: number;
    readonly mesh: ScanMeshData;
  }>;
  readonly exitToSketch: (sketchId: NodeId) => void;
  readonly worldClouds: readonly WorldScanCloud[];
  readonly renderChrome: (props: ScanChromeRenderProps) => ReactNode;
};

export type ScanSessionUiState = {
  readonly active: boolean;
  readonly setActive: (v: boolean) => void;
  readonly feature: ScanModeFeatureApi | null;
  readonly setFeature: (m: ScanModeFeatureApi) => void;
  readonly ensureLoaded: () => Promise<ScanModeFeatureApi>;
  readonly activeTool: ScanToolId | null;
  readonly setActiveTool: (
    v: ScanToolId | null | ((cur: ScanToolId | null) => ScanToolId | null),
  ) => void;
  readonly setSelectedScanId: (id: NodeId | null) => void;
  readonly cropBox: ScanCropBoxMm | null;
  readonly setCropBox: (b: ScanCropBoxMm | null) => void;
  readonly sigma: number;
  readonly setSigma: (s: number) => void;
  readonly decimateTarget: number;
  readonly setDecimateTarget: (v: number) => void;
  readonly remeshEdgeMm: number;
  readonly setRemeshEdgeMm: (v: number) => void;
  readonly reconOpts: ScanReconstructOptions;
  readonly setReconOpts: (opts: ScanReconstructOptions) => void;
  readonly sliceOpts: ScanSliceOptions;
  readonly setSliceOpts: (
    v: ScanSliceOptions | ((cur: ScanSliceOptions) => ScanSliceOptions),
  ) => void;
  readonly activeScan: ScanNode | null;
};

export function buildLazyScanChromeProps(
  s: ScanSessionUiState,
  runner: ScanWorkerRunnerSlice,
  actions: {
    readonly importScanBytes: (name: string, bytes: Uint8Array, units: ScanUnit) => Promise<void>;
    readonly importSample: (units: ScanUnit) => Promise<void>;
    readonly applyCrop: () => Promise<void>;
    readonly applyClean: () => Promise<void>;
    readonly applyDecimateOrRemesh: () => Promise<void>;
    readonly applyReconstruct: () => Promise<void>;
  },
  sliceLoopCount: number,
  sendSliceToSketch: () => void,
): ScanChromeRenderProps {
  return {
    activeTool: s.activeTool,
    activeScan: s.activeScan,
    cropBox: s.cropBox ?? s.activeScan?.boundsMm ?? null,
    sigma: s.sigma,
    decimateTarget: s.decimateTarget,
    remeshEdgeMm: s.remeshEdgeMm,
    reconOpts: s.reconOpts,
    sliceOpts: s.sliceOpts,
    sliceLoopCount,
    busy: runner.busy,
    progressPct: runner.progressPct,
    error: runner.error,
    onImportBytes: (name, bytes, units) => {
      void actions.importScanBytes(name, bytes, units);
    },
    onImportSample: (units) => {
      void actions.importSample(units);
    },
    onSwitchTool: s.setActiveTool,
    onChangeCropBox: s.setCropBox,
    onChangeSigma: s.setSigma,
    onResetCropBox: () => {
      if (s.activeScan) s.setCropBox(s.activeScan.boundsMm);
    },
    onApplyCrop: () => {
      void actions.applyCrop();
    },
    onApplyClean: () => {
      void actions.applyClean();
    },
    onChangeDecimateTarget: s.setDecimateTarget,
    onChangeRemeshEdgeMm: s.setRemeshEdgeMm,
    onApplyDecimateOrRemesh: () => {
      void actions.applyDecimateOrRemesh();
    },
    onChangeReconOpts: s.setReconOpts,
    onApplyReconstruct: () => {
      void actions.applyReconstruct();
    },
    onChangeSliceOpts: s.setSliceOpts,
    onSendSliceToSketch: sendSliceToSketch,
    onCancelJob: runner.cancelJob,
    onClose: () => {
      s.setActiveTool(null);
    },
  };
}
