import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  createDefaultElectronicsProjectData,
  type ElectronicsProjectData,
  type ElectronicsRotationDeg,
  type FeatureHostContext,
} from '@3da/core';
import {
  buildElectronicsPcbRailActions,
  buildElectronicsRailActions,
  ELECTRONICS_TOOL_LABELS,
  PCB_TOOL_LABELS,
  type ElectronicsToolId,
  type ElectronicsWorkspaceView,
  type PcbToolId,
} from './electronicsTools';
import type { DrcFinding, DrcReport } from './model/drcEngine';
import { runSchematicErc, type ErcFinding, type ErcReport } from './model/ercEngine';
import { rotate90Deg } from './model/geometry';
import type { PcbBendFlip, PcbRouteAngleMode, PcbRouteLayer } from './model/pcbRouting';
import type { PcbRoutingAssistMode } from './model/routingAssists';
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
  readonly pcbRightTab: 'route' | 'drc';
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
  readonly onPcbRightTabChange: (tab: 'route' | 'drc') => void;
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
};

export type ElectronicsFeatureSessionDeps = {
  readonly host: FeatureHostContext;
  readonly electronics: ElectronicsProjectData | undefined;
  readonly mechanicalSketches?: readonly MechanicalSketchSource[] | undefined;
  readonly onCommitElectronics: (next: ElectronicsProjectData, label: string) => void;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
  readonly renderChrome: (props: ElectronicsChromeRenderProps) => ReactNode;
};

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
      if (finding.partId) {
        s.setSelection({ ...EMPTY_SELECTION, partIds: [finding.partId] });
      }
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

function buildElectronicsChromeProps(args: {
  readonly s: ReturnType<typeof useElectronicsSessionState>;
  readonly pcb: ReturnType<typeof useElectronicsPcbState>;
  readonly mechanicalSketches: readonly MechanicalSketchSource[];
  readonly actions: ReturnType<typeof useElectronicsEditActions>;
  readonly p2: ReturnType<typeof useElectronicsPhase2Callbacks>;
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
  readonly onToast: (text: string, tone?: 'success' | 'warn') => void;
}): ElectronicsChromeRenderProps {
  const { s, pcb, actions, p2 } = args;
  return {
    data: s.data,
    mechanicalSketches: args.mechanicalSketches,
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
    onCommit: args.onCommit,
    onUndo: args.onUndo,
    onRedo: args.onRedo,
    onToast: args.onToast,
  };
}

function buildActiveRailActions(
  s: ReturnType<typeof useElectronicsSessionState>,
  pcb: ReturnType<typeof useElectronicsPcbState>,
  actions: ReturnType<typeof useElectronicsEditActions>,
) {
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

/** Feature-owned Electronics Mode session hook (Phases 1-3 Schematic, ERC, 2D PCB & Sketch-to-PCB). */
export function useElectronicsModeSession(deps: ElectronicsFeatureSessionDeps) {
  const {
    host,
    electronics,
    mechanicalSketches = [],
    onCommitElectronics,
    onUndo,
    onRedo,
    renderChrome,
  } = deps;
  const s = useElectronicsSessionState(electronics);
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
  useRegisterElectronicsModeSlot({
    host,
    active: s.active,
    tool: s.tool,
    selectedLibraryPartId: s.selectedLibraryPartId,
    exit: s.exit,
    setActive: s.setActive,
    setSelectedLibraryPartId: s.setSelectedLibraryPartId,
  });
  const railActions = useMemo(() => buildActiveRailActions(s, pcb, actions), [actions, pcb, s]);
  const render = (): ReactNode =>
    s.active
      ? renderChrome(
          buildElectronicsChromeProps({
            s,
            pcb,
            mechanicalSketches,
            actions,
            p2,
            onCommit: onCommitElectronics,
            onUndo,
            onRedo,
            onToast,
          }),
        )
      : null;
  return {
    active: s.active,
    activeTool: s.tool,
    activeToolLabel:
      pcb.workspaceView === 'pcb' ? PCB_TOOL_LABELS[pcb.pcbTool] : ELECTRONICS_TOOL_LABELS[s.tool],
    railActions,
    enter: s.enter,
    exit: s.exit,
    renderChrome: render,
  };
}
