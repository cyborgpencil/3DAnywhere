import { useCallback, useMemo, useState } from 'react';
import type { FeatureHostContext } from '@3da/core';
import type { ScanSessionBridge, ScanSessionUiState } from './scanSessionBridge';
import type {
  ScanExportOptions,
  ScanHistoryEntry,
  ScanValidateChromeProps,
  ScanValidateExportTab,
  ScanValidationChecklistSummary,
  ScanValidationIssue,
  ScanValidationOverlayState,
} from './scanValidationTypes';

const DEFAULT_EXPORT_OPTS: ScanExportOptions = {
  format: '3mf',
  units: 'mm',
  resolution: 'standard',
  layFlat: true,
  finishedPartOnly: true,
};

function useValidateState() {
  const [tab, setTab] = useState<ScanValidateExportTab>('check');
  const [expectedBodyCount, setExpectedBodyCount] = useState(1);
  const [historyExpanded, setHistoryExpanded] = useState(true);
  const [activeIssueId, setActiveIssueId] = useState<string | null>(null);
  const [lastRebuildNote, setLastRebuildNote] = useState<string | null>(null);
  const [exportOptions, setExportOptions] = useState<ScanExportOptions>(DEFAULT_EXPORT_OPTS);
  const [exporting, setExporting] = useState(false);
  const [checkNonce, setCheckNonce] = useState(0);
  return {
    tab,
    setTab,
    expectedBodyCount,
    setExpectedBodyCount,
    historyExpanded,
    setHistoryExpanded,
    activeIssueId,
    setActiveIssueId,
    lastRebuildNote,
    setLastRebuildNote,
    exportOptions,
    setExportOptions,
    exporting,
    setExporting,
    checkNonce,
    bumpCheck: () => {
      setCheckNonce((n) => n + 1);
    },
  };
}

function useValidateDerived(
  host: FeatureHostContext,
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  st: ReturnType<typeof useValidateState>,
) {
  const doc = host.document.getDocument();
  const summary = useMemo<ScanValidationChecklistSummary | null>(() => {
    if (s.activeTool !== 'validate' || !s.feature?.validateFinishedPartBodies) return null;
    const sources = bridge.listFinishedPartCheckSources?.() ?? [];
    return s.feature.validateFinishedPartBodies(sources, st.expectedBodyCount);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bridge, doc, s.activeTool, s.feature, st.checkNonce, st.expectedBodyCount]);

  const historyEntries = useMemo<readonly ScanHistoryEntry[]>(() => {
    if (s.activeTool !== 'validate' || !s.feature?.collectLinkedReHistory) return [];
    return s.feature.collectLinkedReHistory(doc);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, s.activeTool, s.feature, st.checkNonce]);

  return { summary, historyEntries };
}

function buildValidatePanelProps(args: {
  readonly host: FeatureHostContext;
  readonly s: ScanSessionUiState;
  readonly st: ReturnType<typeof useValidateState>;
  readonly summary: ScanValidationChecklistSummary | null;
  readonly historyEntries: readonly ScanHistoryEntry[];
  readonly onZoomToIssue: (issue: ScanValidationIssue) => void;
  readonly onEditHistoryParam: (entry: ScanHistoryEntry, nextValue: number) => void;
  readonly onRebuildHistory: () => void;
  readonly runExport: (mode: 'download' | 'share') => void;
  readonly onExitToParts: () => void;
}): ScanValidateChromeProps {
  const { host, s, st, summary, historyEntries } = args;
  return {
    tab: st.tab,
    expectedBodyCount: st.expectedBodyCount,
    summary,
    historyEntries,
    historyExpanded: st.historyExpanded,
    activeIssueId: st.activeIssueId,
    lastRebuildNote: st.lastRebuildNote,
    exportOptions: st.exportOptions,
    exporting: st.exporting,
    canUndo: host.document.store.canUndo(),
    canRedo: host.document.store.canRedo(),
    onChangeTab: st.setTab,
    onChangeExpectedBodyCount: (c) => {
      st.setExpectedBodyCount(Math.max(1, Math.round(c)));
    },
    onRecheck: st.bumpCheck,
    onZoomToIssue: args.onZoomToIssue,
    onToggleHistoryExpanded: () => {
      st.setHistoryExpanded((v) => !v);
    },
    onEditHistoryParam: args.onEditHistoryParam,
    onRebuildHistory: args.onRebuildHistory,
    onUndo: () => {
      host.document.store.undo();
      st.bumpCheck();
    },
    onRedo: () => {
      host.document.store.redo();
      st.bumpCheck();
    },
    onChangeExportOptions: st.setExportOptions,
    onDownloadExport: () => {
      args.runExport('download');
    },
    onShareExport: () => {
      args.runExport('share');
    },
    onOpenInParts: args.onExitToParts,
    onClose: () => {
      s.setActiveTool(null);
    },
  };
}

function useValidateCallbacks(
  host: FeatureHostContext,
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  st: ReturnType<typeof useValidateState>,
) {
  const onZoomToIssue = useCallback(
    (issue: ScanValidationIssue) => {
      st.setActiveIssueId(issue.id);
      if (issue.focusPointMm) bridge.zoomCameraToIssuePoint?.(issue.focusPointMm);
    },
    [bridge, st],
  );
  const onEditHistoryParam = useCallback(
    (entry: ScanHistoryEntry, nextValue: number) => {
      if (!s.feature?.buildHistoryParamEditCommand) return;
      const cmd = s.feature.buildHistoryParamEditCommand(
        host.document.getDocument(),
        entry,
        nextValue,
      );
      if (!cmd) return;
      host.document.store.dispatch(cmd);
      st.setLastRebuildNote(`Updated ${entry.name} (${String(nextValue)})`);
      st.bumpCheck();
    },
    [host.document, s.feature, st],
  );
  const onRebuildHistory = useCallback(() => {
    if (!bridge.rebuildFinishedPart || !s.feature?.runSafeHistoryRebuild) {
      st.setLastRebuildNote('Checklist refreshed.');
      st.bumpCheck();
      return;
    }
    const runRebuild = bridge.rebuildFinishedPart;
    void s.feature.runSafeHistoryRebuild(runRebuild).then((res) => {
      st.setLastRebuildNote(res.note);
      st.bumpCheck();
    });
  }, [bridge, s.feature, st]);
  const runExport = useCallback(
    (mode: 'download' | 'share') => {
      if (!bridge.exportFinishedPartFromScan || st.exporting) return;
      st.setExporting(true);
      void bridge.exportFinishedPartFromScan(st.exportOptions, mode).finally(() => {
        st.setExporting(false);
      });
    },
    [bridge, st],
  );
  return { onZoomToIssue, onEditHistoryParam, onRebuildHistory, runExport };
}

/** Validation, linked parametric history & CAD/print export actions hook (F6.3, F6.4). */
export function useScanValidateExportActions(
  host: FeatureHostContext,
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  onExitToParts: () => void,
) {
  const st = useValidateState();
  const { summary, historyEntries } = useValidateDerived(host, bridge, s, st);
  const { onZoomToIssue, onEditHistoryParam, onRebuildHistory, runExport } = useValidateCallbacks(
    host,
    bridge,
    s,
    st,
  );
  const overlayState = useMemo<ScanValidationOverlayState>(
    () => ({
      issues: s.activeTool === 'validate' && summary ? summary.issues : [],
      activeIssueId: st.activeIssueId,
    }),
    [s.activeTool, st.activeIssueId, summary],
  );
  const panelProps = useMemo(
    () =>
      buildValidatePanelProps({
        host,
        s,
        st,
        summary,
        historyEntries,
        onZoomToIssue,
        onEditHistoryParam,
        onRebuildHistory,
        runExport,
        onExitToParts,
      }),
    [
      historyEntries,
      host,
      onEditHistoryParam,
      onExitToParts,
      onRebuildHistory,
      onZoomToIssue,
      runExport,
      s,
      st,
      summary,
    ],
  );
  return { panelProps, overlayState, onZoomToIssue };
}
