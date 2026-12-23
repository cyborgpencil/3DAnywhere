import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  createDefaultElectronicsProjectData,
  type ElectronicsProjectData,
  type ElectronicsRotationDeg,
  type FeatureHostContext,
} from '@3da/core';
import {
  buildElectronicsRailActions,
  ELECTRONICS_TOOL_LABELS,
  type ElectronicsToolId,
} from './electronicsTools';
import { rotate90Deg } from './model/geometry';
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

/** Props passed to the lazy-loaded `ElectronicsChrome` component. */
export type ElectronicsChromeRenderProps = {
  readonly data: ElectronicsProjectData;
  readonly tool: ElectronicsToolId;
  readonly selection: SchematicSelection;
  readonly selectedLibraryPartId: string;
  readonly placementRotation: ElectronicsRotationDeg;
  readonly highlightedNetId: string | null;
  readonly pendingLabelName: string;
  readonly hasClipboard: boolean;
  readonly onToolChange: (tool: ElectronicsToolId) => void;
  readonly onSelectLibraryPart: (partId: string) => void;
  readonly onSelectionChange: (sel: SchematicSelection) => void;
  readonly onHighlightNet: (netId: string | null) => void;
  readonly onPendingLabelChange: (name: string) => void;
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
    data,
    dataRef,
    exit,
    enter,
  };
}

/** Feature-owned Electronics Mode session hook (Phase 1 schematic state & left-rail actions). */
export function useElectronicsModeSession(deps: ElectronicsFeatureSessionDeps) {
  const { host, electronics, onCommitElectronics, onUndo, onRedo, renderChrome } = deps;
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
    () =>
      buildElectronicsRailActions({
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
      }),
    [actions.onDeleteSelection, actions.onMirrorSelection, actions.onRotateSelection, s],
  );
  const render = (): ReactNode => {
    if (!s.active) return null;
    const chromeProps: ElectronicsChromeRenderProps = {
      data: s.data,
      tool: s.tool,
      selection: s.selection,
      selectedLibraryPartId: s.selectedLibraryPartId,
      placementRotation: s.placementRotation,
      highlightedNetId: s.highlightedNetId,
      pendingLabelName: s.pendingLabelName,
      ...actions,
      onToolChange: s.setTool,
      onSelectLibraryPart: s.setSelectedLibraryPartId,
      onSelectionChange: s.setSelection,
      onHighlightNet: s.setHighlightedNetId,
      onPendingLabelChange: s.setPendingLabelName,
      onCommit: onCommitElectronics,
      onUndo,
      onRedo,
      onToast,
    };
    return renderChrome(chromeProps);
  };
  return {
    active: s.active,
    activeTool: s.tool,
    activeToolLabel: ELECTRONICS_TOOL_LABELS[s.tool],
    railActions,
    enter: s.enter,
    exit: s.exit,
    renderChrome: render,
  };
}
