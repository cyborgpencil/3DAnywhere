import type { Vec3Mm } from '@3da/core';
import type { ScanMeshData } from './scanTypes';

export type ScanPartBodyKind = 'brep' | 'mesh-body' | 'imported-mesh' | 'scan';

export type ScanPartCheckSource = {
  readonly id: string;
  readonly name: string;
  readonly kind: ScanPartBodyKind;
  readonly mesh: ScanMeshData;
  readonly featureId?: string | undefined;
};

export type ScanValidationIssueKind =
  'open-boundary' | 'non-manifold' | 'flipped-normal' | 'body-count' | 'mesh-only';

export type ScanValidationIssue = {
  readonly id: string;
  readonly bodyId: string;
  readonly bodyName: string;
  readonly kind: ScanValidationIssueKind;
  readonly severity: 'error' | 'warning';
  readonly message: string;
  readonly count: number;
  readonly focusPointMm: Vec3Mm | null;
};

export type ScanPartValidationReport = {
  readonly bodyId: string;
  readonly bodyName: string;
  readonly kind: ScanPartBodyKind;
  readonly triangleCount: number;
  readonly openBoundaryEdges: number;
  readonly nonManifoldEdges: number;
  readonly inconsistentEdges: number;
  readonly signedVolumeMm3: number;
  readonly closed: boolean;
  readonly manifold: boolean;
  readonly consistentlyOriented: boolean;
  readonly issues: readonly ScanValidationIssue[];
};

export type ScanStepExportKind = 'brep' | 'mixed' | 'mesh-only' | 'empty';

export type ScanValidationChecklistSummary = {
  readonly bodyCount: number;
  readonly expectedBodyCount: number;
  readonly bodyCountOk: boolean;
  readonly closed: boolean;
  readonly manifold: boolean;
  readonly consistentlyOriented: boolean;
  readonly allReadyForPrint: boolean;
  readonly stepExportKind: ScanStepExportKind;
  readonly stepMessage: string;
  readonly meshOnlyBodyNames: readonly string[];
  readonly reports: readonly ScanPartValidationReport[];
  readonly issues: readonly ScanValidationIssue[];
};

export type ScanHistoryEntrySource = 'scan-re' | 'parts-feature';

export type ScanHistoryEntry = {
  readonly id: string;
  readonly source: ScanHistoryEntrySource;
  readonly kind: string;
  readonly name: string;
  readonly suppressed: boolean;
  readonly scanId?: string | undefined;
  readonly linkedNodeId?: string | undefined;
  readonly paramKey?: string | undefined;
  readonly paramLabel?: string | undefined;
  readonly paramValue?: number | undefined;
  readonly paramMin?: number | undefined;
  readonly paramMax?: number | undefined;
  readonly paramUnit?: string | undefined;
};

export type ScanExportFormat = '3mf' | 'stl' | 'step';
export type ScanExportUnits = 'mm' | 'in';
export type ScanExportResolution = 'draft' | 'standard' | 'fine';

export type ScanExportOptions = {
  readonly format: ScanExportFormat;
  readonly units: ScanExportUnits;
  readonly resolution: ScanExportResolution;
  readonly layFlat: boolean;
  readonly finishedPartOnly: boolean;
};

export type ScanValidateExportTab = 'check' | 'history' | 'export';

export type ScanValidationOverlayState = {
  readonly issues: readonly ScanValidationIssue[];
  readonly activeIssueId: string | null;
};

export type ScanValidateChromeProps = {
  readonly tab: ScanValidateExportTab;
  readonly expectedBodyCount: number;
  readonly summary: ScanValidationChecklistSummary | null;
  readonly historyEntries: readonly ScanHistoryEntry[];
  readonly historyExpanded: boolean;
  readonly activeIssueId: string | null;
  readonly lastRebuildNote: string | null;
  readonly exportOptions: ScanExportOptions;
  readonly exporting: boolean;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly onChangeTab: (tab: ScanValidateExportTab) => void;
  readonly onChangeExpectedBodyCount: (count: number) => void;
  readonly onRecheck: () => void;
  readonly onZoomToIssue: (issue: ScanValidationIssue) => void;
  readonly onToggleHistoryExpanded: () => void;
  readonly onEditHistoryParam: (entry: ScanHistoryEntry, nextValue: number) => void;
  readonly onRebuildHistory: () => void;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
  readonly onChangeExportOptions: (opts: ScanExportOptions) => void;
  readonly onDownloadExport: () => void;
  readonly onShareExport: () => void;
  readonly onOpenInParts: () => void;
  readonly onClose: () => void;
};
