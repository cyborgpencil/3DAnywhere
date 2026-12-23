import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  createDefaultElectronicsProjectData,
  type ElectronicsProjectData,
  type ElectronicsRotationDeg,
  type FeatureHostContext,
  type Pcb3dOverlaySpec,
} from '@3da/core';
import {
  buildElectronicsMfgRailActions,
  buildElectronicsPcb3dRailActions,
  buildElectronicsPcbRailActions,
  buildElectronicsRailActions,
  ELECTRONICS_TOOL_LABELS,
  PCB_TOOL_LABELS,
  type ElectronicsToolId,
} from './electronicsTools';
import { toggleFlipDowelHoles } from './model/designBlocksAndDowels';
import { runSchematicErc, type ErcFinding, type ErcReport } from './model/ercEngine';
import { rotate90Deg } from './model/geometry';
import type { Pcb3dClearanceFinding } from './model/pcb3dClearance';
import {
  copySelectedItems,
  deleteSelectedItems,
  EMPTY_SELECTION,
  mirrorSelectedParts,
  pasteClipboardItems,
  rotateSelectedParts,
  type SchematicClipboard,
  type SchematicSelection,
} from './model/schematicOps';
import { setActiveSheet } from './model/sheetOps';
import type { MechanicalSketchSource } from './model/sketchToPcb';
import { useElectronicsPcbState } from './useElectronicsPcbState';
import type {
  ElectronicsChromeRenderProps,
  ElectronicsFeatureSessionDeps,
  ElectronicsRightTab,
} from './useElectronicsSessionTypes';

export type {
  ElectronicsChromeRenderProps,
  ElectronicsFeatureSessionDeps,
  ElectronicsRightTab,
} from './useElectronicsSessionTypes';

function hasAnySelection(sel: SchematicSelection): boolean {
  return (
    sel.partIds.length > 0 ||
    sel.wireIds.length > 0 ||
    sel.labelIds.length > 0 ||
    sel.noConnectIds.length > 0
  );
}

function useElectronicsEditActions(args: {
  readonly dataRef: { readonly current: ElectronicsProjectData };
  readonly tool: ElectronicsToolId;
  readonly selection: SchematicSelection;
  readonly setSelection: (sel: SchematicSelection) => void;
  readonly setPlacementRotation: (
    fn: (r: ElectronicsRotationDeg) => ElectronicsRotationDeg,
  ) => void;
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
  readonly showToast: (text: string) => void;
}) {
  const [clipboard, setClipboard] = useState<SchematicClipboard | null>(null);
  const onRotatePlacement = useCallback(() => {
    args.setPlacementRotation((r) => rotate90Deg(r));
  }, [args]);
  const onRotateSelection = useCallback(() => {
    if (args.tool === 'place' || args.tool === 'power') {
      args.setPlacementRotation((r) => rotate90Deg(r));
      return;
    }
    if (args.selection.partIds.length > 0) {
      args.onCommit(
        rotateSelectedParts(args.dataRef.current, args.selection.partIds),
        'Rotate part',
      );
    }
  }, [args]);
  const onMirrorSelection = useCallback(() => {
    if (args.selection.partIds.length > 0) {
      args.onCommit(
        mirrorSelectedParts(args.dataRef.current, args.selection.partIds),
        'Mirror part',
      );
    }
  }, [args]);
  const onCopySelection = useCallback(() => {
    if (!hasAnySelection(args.selection)) return;
    setClipboard(copySelectedItems(args.dataRef.current, args.selection));
    args.showToast('Copied schematic selection');
  }, [args]);
  const onPasteClipboard = useCallback(() => {
    if (!clipboard) return;
    const res = pasteClipboardItems(args.dataRef.current, clipboard);
    args.onCommit(res.data, 'Paste schematic');
    args.setSelection(res.selection);
  }, [args, clipboard]);
  const onDeleteSelection = useCallback(() => {
    if (!hasAnySelection(args.selection)) return;
    args.onCommit(deleteSelectedItems(args.dataRef.current, args.selection), 'Delete schematic');
    args.setSelection(EMPTY_SELECTION);
  }, [args]);
  return {
    hasClipboard: clipboard !== null,
    onRotatePlacement,
    onRotateSelection,
    onMirrorSelection,
    onCopySelection,
    onPasteClipboard,
    onDeleteSelection,
  };
}

function useRegisterElectronicsModeSlot(args: {
  readonly host: FeatureHostContext;
  readonly active: boolean;
  readonly tool: ElectronicsToolId;
  readonly selectedLibraryPartId: string;
  readonly exit: () => void;
  readonly setActive: (next: boolean) => void;
  readonly setSelectedLibraryPartId: (next: string) => void;
}): void {
  const { host, active, tool, selectedLibraryPartId, exit, setActive, setSelectedLibraryPartId } =
    args;
  useEffect(
    () =>
      host.modeHost.registerSlot({
        id: 'electronics-session',
        modeId: 'electronics',
        isActive: () => active,
        cancel: exit,
        captureState: () => ({ active, tool, selectedLibraryPartId }),
        restoreState: (state) => {
          if (!state || typeof state !== 'object' || Array.isArray(state)) return;
          const rec = state as Record<string, unknown>;
          if (rec.active === true) setActive(true);
          if (typeof rec.selectedLibraryPartId === 'string') {
            setSelectedLibraryPartId(rec.selectedLibraryPartId);
          }
        },
      }),
    [active, exit, host.modeHost, selectedLibraryPartId, setActive, setSelectedLibraryPartId, tool],
  );
}

function useElectronicsSessionState(electronics: ElectronicsProjectData | undefined) {
  const [active, setActive] = useState(false);
  const [tool, setTool] = useState<ElectronicsToolId>('select');
  const [selection, setSelection] = useState<SchematicSelection>(EMPTY_SELECTION);
  const [selectedLibraryPartId, setSelectedLibraryPartId] = useState('reg-ams1117-3v3');
  const [placementRotation, setPlacementRotation] = useState<ElectronicsRotationDeg>(0);
  const [highlightedNetId, setHighlightedNetId] = useState<string | null>(null);
  const [pendingLabelName, setPendingLabelName] = useState('+3V3');
  const [pendingBusName, setPendingBusName] = useState('DATA[0..3]');
  const [rightTab, setRightTab] = useState<ElectronicsRightTab>('inspect');
  const [ercReport, setErcReport] = useState<ErcReport | null>(null);
  const [ercFocus, setErcFocus] = useState<ErcFinding | null>(null);
  const defaultData = useMemo(() => createDefaultElectronicsProjectData(), []);
  const data = electronics ?? defaultData;
  const dataRef = useRef(data);
  dataRef.current = data;
  const exit = useCallback(() => {
    setActive(false);
  }, []);
  const enter = useCallback(() => {
    setActive(true);
    return Promise.resolve();
  }, []);
  return {
    active,
    setActive,
    tool,
    setTool,
    selection,
    setSelection,
    selectedLibraryPartId,
    setSelectedLibraryPartId,
    placementRotation,
    setPlacementRotation,
    highlightedNetId,
    setHighlightedNetId,
    pendingLabelName,
    setPendingLabelName,
    pendingBusName,
    setPendingBusName,
    rightTab,
    setRightTab,
    ercReport,
    setErcReport,
    ercFocus,
    setErcFocus,
    data,
    dataRef,
    exit,
    enter,
  };
}

function useElectronicsPhase2Callbacks(args: {
  readonly s: ReturnType<typeof useElectronicsSessionState>;
  readonly onCommitElectronics: (next: ElectronicsProjectData, label: string) => void;
  readonly onToast: (text: string, tone?: 'success' | 'warn') => void;
}) {
  const { s, onCommitElectronics, onToast } = args;
  const onRunErc = useCallback(() => {
    const nextReport = runSchematicErc(s.dataRef.current);
    s.setErcReport(nextReport);
    s.setRightTab('erc');
    onToast(
      `ERC: ${String(nextReport.errorCount)} error(s), ${String(nextReport.warningCount)} warning(s)`,
      nextReport.errorCount > 0 ? 'warn' : 'success',
    );
  }, [onToast, s]);
  const onFocusFinding = useCallback(
    (finding: ErcFinding) => {
      if (s.dataRef.current.activeSheetId !== finding.sheetId) {
        onCommitElectronics(
          setActiveSheet(s.dataRef.current, finding.sheetId),
          `Switch to ${finding.sheetName}`,
        );
      }
      if (finding.partId) s.setSelection({ ...EMPTY_SELECTION, partIds: [finding.partId] });
      if (finding.netId) s.setHighlightedNetId(finding.netId);
      s.setErcFocus(finding);
    },
    [onCommitElectronics, s],
  );
  const onPickBusMemberLabel = useCallback(
    (memberName: string) => {
      s.setPendingLabelName(memberName);
      s.setTool('label');
      onToast(`Label armed: ${memberName}`);
    },
    [onToast, s],
  );
  return { onRunErc, onFocusFinding, onPickBusMemberLabel };
}

function usePcb3dSessionBridge(
  deps: ElectronicsFeatureSessionDeps,
  dataRef: { readonly current: ElectronicsProjectData },
  setPcb3dOverlay: (spec: Pcb3dOverlaySpec | null) => void,
) {
  return useMemo(
    () => ({
      enclosureBodies: deps.enclosureBodies ?? [],
      clearanceReport: deps.clearanceReport ?? null,
      pcb3dFocusRefDes: deps.pcb3dFocusRefDes ?? null,
      onPcb3dOverlayChange: setPcb3dOverlay,
      onPush2dTo3d: () => {
        deps.onPush2dTo3d?.(dataRef.current);
      },
      onPull3dTo2d: () => {
        deps.onPull3dTo2d?.(dataRef.current);
      },
      onCreateEnclosureShell: (lidH: number) => {
        deps.onCreateEnclosureShell?.(dataRef.current, lidH);
      },
      onRunClearanceCheck: () => {
        deps.onRunClearanceCheck?.(dataRef.current);
      },
      onFocusClearanceFinding: (finding: Pcb3dClearanceFinding) => {
        deps.onFocusClearanceFinding?.(finding);
      },
      onExportPcb3dStl: () => {
        deps.onExportPcb3dStl?.(dataRef.current);
      },
      onExportPcb3dStep: () => {
        deps.onExportPcb3dStep?.(dataRef.current);
      },
      renderClashOverlay: () => deps.renderClashOverlay?.() ?? null,
      onExportGerberZip: () => {
        deps.onExportGerberZip?.(dataRef.current);
      },
      onExportBomCsv: (variantId?: string) => {
        deps.onExportBomCsv?.(dataRef.current, variantId);
      },
      onExportCplCsv: (side: 'top' | 'bottom', variantId?: string) => {
        deps.onExportCplCsv?.(dataRef.current, side, variantId);
      },
      onExportDrawingsSvg: (variantId?: string) => {
        deps.onExportDrawingsSvg?.(dataRef.current, variantId);
      },
      onExportDrawingsPdf: (variantId?: string) => {
        deps.onExportDrawingsPdf?.(dataRef.current, variantId);
      },
      onSendPcbToCam: (opts: {
        readonly profileId: 'carvera-air' | 'cncest-3040';
        readonly side: 'top' | 'bottom';
        readonly cutDepthMm?: number | undefined;
        readonly isolationPasses?: number | undefined;
      }) => {
        deps.onSendPcbToCam?.(dataRef.current, opts);
      },
    }),
    [dataRef, deps, setPcb3dOverlay],
  );
}

function buildChromeProps(
  s: ReturnType<typeof useElectronicsSessionState>,
  pcb: ReturnType<typeof useElectronicsPcbState>,
  mechanicalSketches: readonly MechanicalSketchSource[],
  actions: ReturnType<typeof useElectronicsEditActions>,
  p2: ReturnType<typeof useElectronicsPhase2Callbacks>,
  pcb3d: ReturnType<typeof usePcb3dSessionBridge>,
  cbs: {
    readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
    readonly onUndo: () => void;
    readonly onRedo: () => void;
    readonly onToast: (text: string, tone?: 'success' | 'warn') => void;
  },
): ElectronicsChromeRenderProps {
  return {
    data: s.data,
    mechanicalSketches,
    workspaceView: pcb.workspaceView,
    tool: s.tool,
    pcbTool: pcb.pcbTool,
    pcbLayer: pcb.pcbLayer,
    pcbAngleMode: pcb.pcbAngleMode,
    pcbBendFlip: pcb.pcbBendFlip,
    routingAssistMode: pcb.routingAssistMode,
    selectedFootprintIds: pcb.selectedFootprintIds,
    activeNetClassId: pcb.activeNetClassId,
    pcbRightTab: pcb.pcbRightTab,
    drcReport: pcb.drcReport,
    drcFocus: pcb.drcFocus,
    selection: s.selection,
    selectedLibraryPartId: s.selectedLibraryPartId,
    placementRotation: s.placementRotation,
    highlightedNetId: s.highlightedNetId,
    pendingLabelName: s.pendingLabelName,
    pendingBusName: s.pendingBusName,
    rightTab: s.rightTab,
    ercReport: s.ercReport,
    ercFocus: s.ercFocus,
    ...actions,
    ...p2,
    ...pcb3d,
    ...cbs,
    onWorkspaceViewChange: pcb.setWorkspaceView,
    onToolChange: s.setTool,
    onPcbToolChange: pcb.setPcbTool,
    onPcbLayerChange: pcb.setPcbLayer,
    onPcbAngleModeChange: pcb.setPcbAngleMode,
    onToggleBendFlip: pcb.onToggleBendFlip,
    onRoutingAssistModeChange: pcb.setRoutingAssistMode,
    onSelectFootprints: pcb.onSelectFootprints,
    onActiveNetClassChange: pcb.setActiveNetClassId,
    onPcbRightTabChange: pcb.setPcbRightTab,
    onRunDrc: pcb.onRunDrc,
    onFocusDrcFinding: pcb.onFocusDrcFinding,
    onCrossProbeToSchematic: pcb.onCrossProbeToSchematic,
    onRotateFootprint: pcb.onRotateSelectedFootprint,
    onFlipFootprint: pcb.onFlipSelectedFootprint,
    onToggleFootprintLock: pcb.onToggleSelectedFootprintLock,
    onSelectLibraryPart: s.setSelectedLibraryPartId,
    onSelectionChange: pcb.syncSelectionFromSchematic,
    onHighlightNet: s.setHighlightedNetId,
    onPendingLabelChange: s.setPendingLabelName,
    onPendingBusNameChange: s.setPendingBusName,
    onRightTabChange: s.setRightTab,
  };
}

function buildActiveRailActions(
  s: ReturnType<typeof useElectronicsSessionState>,
  pcb: ReturnType<typeof useElectronicsPcbState>,
  actions: ReturnType<typeof useElectronicsEditActions>,
  pcb3d: ReturnType<typeof usePcb3dSessionBridge>,
  onCommit: (next: ElectronicsProjectData, label: string) => void,
) {
  if (pcb.workspaceView === 'mfg') {
    const dowelsEnabled = (s.data.pcb2d.flipDowels?.length ?? 0) > 0;
    return buildElectronicsMfgRailActions({
      onExportGerberZip: pcb3d.onExportGerberZip,
      onExportBom: () => {
        pcb3d.onExportBomCsv(s.data.activeVariantId);
      },
      onExportCplTop: () => {
        pcb3d.onExportCplCsv('top', s.data.activeVariantId);
      },
      onExportDrawingsPdf: () => {
        pcb3d.onExportDrawingsPdf(s.data.activeVariantId);
      },
      dowelsEnabled,
      onToggleFlipDowels: () => {
        onCommit(toggleFlipDowelHoles(s.data, !dowelsEnabled), 'Toggle flip dowels');
      },
      onSendToCam: () => {
        pcb3d.onSendPcbToCam({ profileId: 'carvera-air', side: 'top' });
      },
    });
  }
  if (pcb.workspaceView === 'pcb3d') {
    return buildElectronicsPcb3dRailActions({
      onPush2dTo3d: pcb3d.onPush2dTo3d,
      onPull3dTo2d: pcb3d.onPull3dTo2d,
      onRunClearance: pcb3d.onRunClearanceCheck,
      onExportStl: pcb3d.onExportPcb3dStl,
      onExportStep: pcb3d.onExportPcb3dStep,
    });
  }
  const selectedFp = s.data.pcb2d.footprints.find((f) => f.id === pcb.selectedFootprintIds[0]);
  return pcb.workspaceView === 'pcb'
    ? buildElectronicsPcbRailActions({
        activeTool: pcb.pcbTool,
        hasFootprintSelection: pcb.selectedFootprintIds.length > 0,
        isLocked: selectedFp?.locked ?? false,
        onTool: pcb.setPcbTool,
        onRotate: pcb.onRotateSelectedFootprint,
        onFlip: pcb.onFlipSelectedFootprint,
        onToggleLock: pcb.onToggleSelectedFootprintLock,
      })
    : buildElectronicsRailActions({
        activeTool: s.tool,
        hasSelection: hasAnySelection(s.selection),
        hasPartSelection: s.selection.partIds.length > 0,
        onTool: (nextTool) => {
          s.setTool(nextTool);
          if (nextTool === 'power') s.setSelectedLibraryPartId('pwr-3v3');
        },
        onRotate: actions.onRotateSelection,
        onMirror: actions.onMirrorSelection,
        onDelete: actions.onDeleteSelection,
      });
}

/** Feature-owned Electronics Mode session hook (Phases 1-5). */
export function useElectronicsModeSession(deps: ElectronicsFeatureSessionDeps) {
  const { host, electronics, mechanicalSketches = [], onCommitElectronics, onUndo, onRedo } = deps;
  const s = useElectronicsSessionState(electronics);
  const [pcb3dOverlay, setPcb3dOverlay] = useState<Pcb3dOverlaySpec | null>(null);
  const onToast = useCallback(
    (text: string, tone?: 'success' | 'warn') => {
      host.toast.show(text, tone);
    },
    [host.toast],
  );
  const actions = useElectronicsEditActions({
    dataRef: s.dataRef,
    tool: s.tool,
    selection: s.selection,
    setSelection: s.setSelection,
    setPlacementRotation: s.setPlacementRotation,
    onCommit: onCommitElectronics,
    showToast: onToast,
  });
  const pcb = useElectronicsPcbState({
    dataRef: s.dataRef,
    setSelection: s.setSelection,
    onCommit: onCommitElectronics,
    onToast,
  });
  const p2 = useElectronicsPhase2Callbacks({ s, onCommitElectronics, onToast });
  const pcb3d = usePcb3dSessionBridge(deps, s.dataRef, setPcb3dOverlay);
  useRegisterElectronicsModeSlot({
    host,
    active: s.active,
    tool: s.tool,
    selectedLibraryPartId: s.selectedLibraryPartId,
    exit: s.exit,
    setActive: s.setActive,
    setSelectedLibraryPartId: s.setSelectedLibraryPartId,
  });
  const railActions = useMemo(
    () => buildActiveRailActions(s, pcb, actions, pcb3d, onCommitElectronics),
    [actions, onCommitElectronics, pcb, pcb3d, s],
  );
  const render = (): ReactNode =>
    s.active
      ? deps.renderChrome(
          buildChromeProps(s, pcb, mechanicalSketches, actions, p2, pcb3d, {
            onCommit: onCommitElectronics,
            onUndo,
            onRedo,
            onToast,
          }),
        )
      : null;
  const activeOverlay =
    (s.active && pcb.workspaceView === 'pcb3d') || s.data.pcb3d.showInPartMode === true
      ? pcb3dOverlay
      : null;
  return {
    active: s.active,
    workspaceView: pcb.workspaceView,
    pcb3dOverlay: activeOverlay,
    activeTool: s.tool,
    activeToolLabel:
      pcb.workspaceView === 'mfg'
        ? 'Manufacturing'
        : pcb.workspaceView === 'pcb3d'
          ? '3D PCB Sync'
          : pcb.workspaceView === 'pcb'
            ? PCB_TOOL_LABELS[pcb.pcbTool]
            : ELECTRONICS_TOOL_LABELS[s.tool],
    railActions,
    enter: s.enter,
    exit: s.exit,
    renderChrome: render,
  };
}
