import { useCallback, useState } from 'react';
import type { ElectronicsProjectData } from '@3da/core';
import type { ElectronicsWorkspaceView, PcbToolId } from './electronicsTools';
import { runPcbDrc, type DrcFinding, type DrcReport } from './model/drcEngine';
import { flipFootprintSide, rotateFootprint, toggleFootprintLock } from './model/pcbOps';
import type { PcbBendFlip, PcbRouteAngleMode, PcbRouteLayer } from './model/pcbRouting';
import type { PcbRoutingAssistMode } from './model/routingAssists';
import { EMPTY_SELECTION, type SchematicSelection } from './model/schematicOps';
import { setActiveSheet } from './model/sheetOps';

export type ElectronicsPcbInnerTab = 'board' | 'route' | 'drc' | 'adv';

function usePcbCrossProbeCallbacks(args: {
  readonly dataRef: { readonly current: ElectronicsProjectData };
  readonly setSelection: (sel: SchematicSelection) => void;
  readonly setSelectedFootprintIds: (ids: readonly string[]) => void;
  readonly setWorkspaceView: (view: ElectronicsWorkspaceView) => void;
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
  readonly onToast: (text: string, tone?: 'success' | 'warn') => void;
}) {
  const onSelectFootprints = useCallback(
    (ids: readonly string[]) => {
      args.setSelectedFootprintIds(ids);
      const firstId = ids[0];
      if (!firstId) return;
      const fp = args.dataRef.current.pcb2d.footprints.find((f) => f.id === firstId);
      if (!fp) return;
      const matchingPartIds: string[] = [];
      for (const sheet of args.dataRef.current.sheets) {
        for (const p of sheet.parts) {
          if ((p.deviceGroupId ?? p.id) === fp.partId) matchingPartIds.push(p.id);
        }
      }
      if (matchingPartIds.length > 0) {
        args.setSelection({ ...EMPTY_SELECTION, partIds: matchingPartIds });
      }
    },
    [args],
  );

  const syncSelectionFromSchematic = useCallback(
    (sel: SchematicSelection) => {
      args.setSelection(sel);
      const partId = sel.partIds[0];
      if (!partId) return;
      for (const sheet of args.dataRef.current.sheets) {
        const part = sheet.parts.find((p) => p.id === partId);
        if (!part) continue;
        const devId = part.deviceGroupId ?? part.id;
        const fp = args.dataRef.current.pcb2d.footprints.find((f) => f.partId === devId);
        if (fp) args.setSelectedFootprintIds([fp.id]);
        break;
      }
    },
    [args],
  );

  const onCrossProbeToSchematic = useCallback(
    (footprintId: string) => {
      const fp = args.dataRef.current.pcb2d.footprints.find((f) => f.id === footprintId);
      if (!fp) return;
      for (const sheet of args.dataRef.current.sheets) {
        const part = sheet.parts.find((p) => (p.deviceGroupId ?? p.id) === fp.partId);
        if (!part) continue;
        if (args.dataRef.current.activeSheetId !== sheet.id) {
          args.onCommit(setActiveSheet(args.dataRef.current, sheet.id), `Switch to ${sheet.name}`);
        }
        args.setSelection({ ...EMPTY_SELECTION, partIds: [part.id] });
        args.setWorkspaceView('schematic');
        args.onToast(`Cross-probed ${part.refDes} on ${sheet.name}`);
        return;
      }
    },
    [args],
  );

  return { onSelectFootprints, syncSelectionFromSchematic, onCrossProbeToSchematic };
}

function usePcbDrcHandlers(args: {
  readonly dataRef: { readonly current: ElectronicsProjectData };
  readonly setPcbLayer: (layer: PcbRouteLayer) => void;
  readonly setSelectedFootprintIds: (ids: readonly string[]) => void;
  readonly setPcbRightTab: (tab: 'route' | 'drc' | 'adv') => void;
  readonly onToast: (text: string, tone?: 'success' | 'warn') => void;
}) {
  const [drcReport, setDrcReport] = useState<DrcReport | null>(null);
  const [drcFocus, setDrcFocus] = useState<DrcFinding | null>(null);
  const onRunDrc = useCallback(() => {
    const next = runPcbDrc(args.dataRef.current);
    setDrcReport(next);
    args.setPcbRightTab('drc');
    args.onToast(
      `DRC (${next.presetLabel.split(' ')[0] ?? 'PCB'}): ${String(next.errorCount)} err, ${String(next.warningCount)} warn`,
      next.errorCount > 0 ? 'warn' : 'success',
    );
  }, [args]);
  const onFocusDrcFinding = useCallback(
    (finding: DrcFinding) => {
      if (finding.layer) args.setPcbLayer(finding.layer);
      if (finding.footprintId) args.setSelectedFootprintIds([finding.footprintId]);
      setDrcFocus(finding);
    },
    [args],
  );
  return { drcReport, drcFocus, onRunDrc, onFocusDrcFinding };
}

/** Shared 2D PCB workspace state, cross-probing, routing assists & DRC handlers. */
export function useElectronicsPcbState(args: {
  readonly dataRef: { readonly current: ElectronicsProjectData };
  readonly setSelection: (sel: SchematicSelection) => void;
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
  readonly onToast: (text: string, tone?: 'success' | 'warn') => void;
}) {
  const [workspaceView, setWorkspaceView] = useState<ElectronicsWorkspaceView>('schematic');
  const [pcbTool, setPcbTool] = useState<PcbToolId>('select');
  const [pcbLayer, setPcbLayer] = useState<PcbRouteLayer>('top');
  const [pcbAngleMode, setPcbAngleMode] = useState<PcbRouteAngleMode>('45');
  const [pcbBendFlip, setPcbBendFlip] = useState<PcbBendFlip>('a');
  const [routingAssistMode, setRoutingAssistMode] = useState<PcbRoutingAssistMode>('walk-around');
  const [selectedFootprintIds, setSelectedFootprintIds] = useState<readonly string[]>([]);
  const [activeNetClassId, setActiveNetClassId] = useState('nc-power');
  const [pcbRightTab, setPcbRightTab] = useState<'route' | 'drc' | 'adv'>('route');
  const probe = usePcbCrossProbeCallbacks({ ...args, setSelectedFootprintIds, setWorkspaceView });
  const drc = usePcbDrcHandlers({
    dataRef: args.dataRef,
    setPcbLayer,
    setSelectedFootprintIds,
    setPcbRightTab,
    onToast: args.onToast,
  });
  const onRotateSelectedFootprint = useCallback(() => {
    const id = selectedFootprintIds[0];
    if (!id) return;
    const res = rotateFootprint(args.dataRef.current, id);
    if (res.blockedReason) args.onToast(res.blockedReason, 'warn');
    else args.onCommit(res.data, 'Rotate PCB footprint');
  }, [args, selectedFootprintIds]);
  const onFlipSelectedFootprint = useCallback(() => {
    const id = selectedFootprintIds[0];
    if (!id) return;
    const res = flipFootprintSide(args.dataRef.current, id);
    if (res.blockedReason) args.onToast(res.blockedReason, 'warn');
    else args.onCommit(res.data, 'Flip PCB footprint side');
  }, [args, selectedFootprintIds]);
  const onToggleSelectedFootprintLock = useCallback(() => {
    const id = selectedFootprintIds[0];
    if (!id) return;
    args.onCommit(toggleFootprintLock(args.dataRef.current, id), 'Toggle footprint lock');
  }, [args, selectedFootprintIds]);
  const onToggleBendFlip = useCallback(() => {
    setPcbBendFlip((prev) => (prev === 'a' ? 'b' : 'a'));
  }, []);
  return {
    workspaceView,
    setWorkspaceView,
    pcbTool,
    setPcbTool,
    pcbLayer,
    setPcbLayer,
    pcbAngleMode,
    setPcbAngleMode,
    pcbBendFlip,
    onToggleBendFlip,
    routingAssistMode,
    setRoutingAssistMode,
    selectedFootprintIds,
    activeNetClassId,
    setActiveNetClassId,
    pcbRightTab,
    setPcbRightTab,
    ...probe,
    ...drc,
    onRotateSelectedFootprint,
    onFlipSelectedFootprint,
    onToggleSelectedFootprintLock,
  };
}

export type ElectronicsPcbState = ReturnType<typeof useElectronicsPcbState>;
