import { useState } from 'react';
import type { ElectronicsPointMm, ElectronicsProjectData } from '@3da/core';
import type { PcbToolId } from '../electronicsTools';
import type { DrcFinding } from '../model/drcEngine';
import { DRC_PRESETS } from '../model/drcPresets';
import { addMountingHole, moveFootprint } from '../model/pcbOps';
import {
  commitPcbRouteSegments,
  dropViaAndSwitchLayer,
  findNearestPadSnap,
  hitTestCopper,
  resolveNetRouteRules,
  ripUpTraceOrVia,
  type PcbBendFlip,
  type PcbRouteAngleMode,
  type PcbRouteLayer,
} from '../model/pcbRouting';
import type { WorldPad } from '../model/ratsnest';
import { computeAssistedRoute, type PcbRoutingAssistMode } from '../model/routingAssists';
import { snapToGrid } from '../model/units';
import { screenToWorld, type SchematicViewportState } from './schematicViewport';

export type PcbCanvasProps = {
  readonly data: ElectronicsProjectData;
  readonly tool: PcbToolId;
  readonly layer: PcbRouteLayer;
  readonly angleMode: PcbRouteAngleMode;
  readonly bendFlip: PcbBendFlip;
  readonly assistMode: PcbRoutingAssistMode;
  readonly drcFocus: DrcFinding | null;
  readonly selectedFootprintIds: readonly string[];
  readonly highlightedNetId: string | null;
  readonly onToolChange: (tool: PcbToolId) => void;
  readonly onLayerChange: (layer: PcbRouteLayer) => void;
  readonly onAngleModeChange: (mode: PcbRouteAngleMode) => void;
  readonly onToggleBendFlip: () => void;
  readonly onAssistModeChange: (mode: PcbRoutingAssistMode) => void;
  readonly onQuickRoute: () => void;
  readonly onSelectFootprints: (ids: readonly string[]) => void;
  readonly onHighlightNet: (netId: string | null) => void;
  readonly onRotateFootprint: () => void;
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
  readonly onToast: (text: string, tone?: 'success' | 'warn') => void;
};

type PcbDragState =
  | {
      readonly kind: 'pan';
      readonly startX: number;
      readonly startY: number;
      readonly origPanX: number;
      readonly origPanY: number;
    }
  | {
      readonly kind: 'move-fp';
      readonly fpId: string;
      readonly startWorld: ElectronicsPointMm;
      readonly origX: number;
      readonly origY: number;
    };

export function localStagePos(
  el: HTMLDivElement | null,
  e: { readonly clientX: number; readonly clientY: number },
) {
  const r = el?.getBoundingClientRect();
  return { x: e.clientX - (r?.left ?? 0), y: e.clientY - (r?.top ?? 0) };
}

export function handlePcbKey(
  e: KeyboardEvent,
  props: PcbCanvasProps,
  clearRoute: () => void,
): void {
  const tag = (e.target as HTMLElement | null)?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  const mod = e.ctrlKey || e.metaKey;
  if (e.key === 'Escape') {
    clearRoute();
    props.onToolChange('select');
  } else if (e.key === 'r' || e.key === 'R') props.onRotateFootprint();
  else if (mod && (e.key === 'z' || e.key === 'Z')) {
    e.preventDefault();
    if (e.shiftKey) props.onRedo();
    else props.onUndo();
  } else if (mod && (e.key === 'y' || e.key === 'Y')) {
    e.preventDefault();
    props.onRedo();
  }
}

export function triggerDropVia(
  props: PcbCanvasProps,
  netId: string | null,
  pt: ElectronicsPointMm,
): void {
  if (!netId) {
    props.onToast('Select or route a net first', 'warn');
    return;
  }
  const res = dropViaAndSwitchLayer(props.data, {
    netId,
    xMm: pt.xMm,
    yMm: pt.yMm,
    currentLayer: props.layer,
  });
  if (res.blockedReason) props.onToast(res.blockedReason, 'warn');
  else {
    props.onCommit(res.data, 'Place via');
    props.onLayerChange(res.nextLayer);
    props.onToast(`Via dropped → ${res.nextLayer.toUpperCase()} layer`);
  }
}

function handleRouteClick(
  props: PcbCanvasProps,
  pt: ElectronicsPointMm,
  padHit: WorldPad | null,
  routeStart: ElectronicsPointMm | null,
  routeNetId: string | null,
  setRouteStart: (pt: ElectronicsPointMm | null) => void,
  setRouteNetId: (id: string | null) => void,
): void {
  if (!routeStart) {
    setRouteStart(pt);
    const startNet = padHit?.netId ?? props.highlightedNetId ?? props.data.nets[0]?.id ?? null;
    setRouteNetId(startNet);
    if (startNet) props.onHighlightNet(startNet);
    return;
  }
  const netId = routeNetId ?? padHit?.netId ?? props.data.nets[0]?.id ?? 'net-manual';
  const rules = resolveNetRouteRules(props.data, netId);
  const clearance = DRC_PRESETS[props.data.pcb2d.drcPreset].minClearanceMm;
  const assisted = computeAssistedRoute(props.data, {
    start: routeStart,
    end: pt,
    netId,
    layer: props.layer,
    widthMm: rules.widthMm,
    angleMode: props.angleMode,
    bendFlip: props.bendFlip,
    assistMode: props.assistMode,
    clearanceMm: clearance,
  });
  const baseData =
    assisted.shovedCount > 0
      ? { ...props.data, pcb2d: { ...props.data.pcb2d, traces: assisted.updatedTraces } }
      : props.data;
  props.onCommit(
    commitPcbRouteSegments(baseData, {
      netId,
      layer: props.layer,
      widthMm: rules.widthMm,
      segments: assisted.segments,
    }),
    assisted.shovedCount > 0
      ? `Route + shove ${String(assisted.shovedCount)} trace(s)`
      : 'Route PCB trace',
  );
  if (padHit && padHit.netId === netId) {
    setRouteStart(null);
    setRouteNetId(null);
  } else setRouteStart(pt);
}

function handlePcbStageToolClick(args: {
  readonly props: PcbCanvasProps;
  readonly world: ElectronicsPointMm;
  readonly pt: ElectronicsPointMm;
  readonly padHit: WorldPad | null;
  readonly routeStart: ElectronicsPointMm | null;
  readonly routeNetId: string | null;
  readonly activeNetId: string | null;
  readonly setRouteStart: (pt: ElectronicsPointMm | null) => void;
  readonly setRouteNetId: (id: string | null) => void;
}): void {
  const { props, world, pt, padHit } = args;
  if (props.tool === 'route') {
    handleRouteClick(
      props,
      pt,
      padHit,
      args.routeStart,
      args.routeNetId,
      args.setRouteStart,
      args.setRouteNetId,
    );
    return;
  }
  if (props.tool === 'via') {
    triggerDropVia(props, args.activeNetId ?? 'net-manual', pt);
    return;
  }
  if (props.tool === 'ripup') {
    const hit = hitTestCopper(props.data, world.xMm, world.yMm);
    if (hit) {
      props.onCommit(ripUpTraceOrVia(props.data, hit), `Rip up ${hit.kind}`);
      props.onToast(`Ripped up ${hit.kind}`);
    }
    return;
  }
  if (props.tool === 'hole') {
    props.onCommit(
      addMountingHole(props.data, {
        name: `MH${String((props.data.pcb2d.mountingHoles?.length ?? 0) + 1)}`,
        xMm: pt.xMm,
        yMm: pt.yMm,
        drillMm: 3.2,
        padDiameterMm: 5.0,
        plated: false,
        locked: false,
      }),
      'Add M3 mounting hole',
    );
    return;
  }
  if (padHit?.netId) {
    props.onHighlightNet(padHit.netId);
    return;
  }
  const copperHit = hitTestCopper(props.data, world.xMm, world.yMm);
  if (copperHit) props.onHighlightNet(copperHit.netId);
  else {
    props.onSelectFootprints([]);
    props.onHighlightNet(null);
  }
}

export function usePcbPointerHandlers(args: {
  readonly props: PcbCanvasProps;
  readonly stageRef: React.RefObject<HTMLDivElement | null>;
  readonly view: SchematicViewportState;
  readonly setView: React.Dispatch<React.SetStateAction<SchematicViewportState>>;
  readonly worldPads: readonly WorldPad[];
  readonly gridStep: number;
  readonly routeStart: ElectronicsPointMm | null;
  readonly routeNetId: string | null;
  readonly activeNetId: string | null;
  readonly setRouteStart: (pt: ElectronicsPointMm | null) => void;
  readonly setRouteNetId: (id: string | null) => void;
  readonly setCursorMm: (pt: ElectronicsPointMm) => void;
}) {
  const [drag, setDrag] = useState<PcbDragState | null>(null);
  const onStagePointerDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    const pos = localStagePos(args.stageRef.current, e);
    if (e.button === 1 || (e.button === 0 && e.shiftKey)) {
      setDrag({
        kind: 'pan',
        startX: pos.x,
        startY: pos.y,
        origPanX: args.view.panX,
        origPanY: args.view.panY,
      });
      return;
    }
    if (e.button !== 0) return;
    const world = screenToWorld(pos.x, pos.y, args.view);
    const padHit = findNearestPadSnap(args.worldPads, world.xMm, world.yMm, 2.2, args.routeNetId);
    const pt = padHit
      ? { xMm: padHit.xMm, yMm: padHit.yMm }
      : { xMm: snapToGrid(world.xMm, args.gridStep), yMm: snapToGrid(world.yMm, args.gridStep) };
    handlePcbStageToolClick({ ...args, world, pt, padHit });
  };
  const onStagePointerMove = (e: React.PointerEvent<HTMLDivElement>): void => {
    const pos = localStagePos(args.stageRef.current, e);
    args.setCursorMm(screenToWorld(pos.x, pos.y, args.view));
    if (drag?.kind === 'pan') {
      args.setView((prev) => ({
        ...prev,
        panX: drag.origPanX + (pos.x - drag.startX),
        panY: drag.origPanY + (pos.y - drag.startY),
      }));
    }
  };
  const onStagePointerUp = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (drag?.kind === 'move-fp') {
      const endWorld = screenToWorld(
        localStagePos(args.stageRef.current, e).x,
        localStagePos(args.stageRef.current, e).y,
        args.view,
      );
      const dx = snapToGrid(endWorld.xMm - drag.startWorld.xMm, args.gridStep);
      const dy = snapToGrid(endWorld.yMm - drag.startWorld.yMm, args.gridStep);
      if (Math.abs(dx) > 0.05 || Math.abs(dy) > 0.05) {
        const res = moveFootprint(args.props.data, drag.fpId, drag.origX + dx, drag.origY + dy);
        if (res.blockedReason) args.props.onToast(res.blockedReason, 'warn');
        else args.props.onCommit(res.data, 'Move PCB footprint');
      }
    }
    setDrag(null);
  };
  const onFootprintPointerDown = (fpId: string, e: React.PointerEvent<SVGGElement>): void => {
    if (args.props.tool !== 'select' || e.button !== 0 || e.shiftKey) return;
    e.stopPropagation();
    const fp = args.props.data.pcb2d.footprints.find((f) => f.id === fpId);
    if (!fp) return;
    args.props.onSelectFootprints([fpId]);
    const pos = localStagePos(args.stageRef.current, e);
    setDrag({
      kind: 'move-fp',
      fpId,
      startWorld: screenToWorld(pos.x, pos.y, args.view),
      origX: fp.xMm,
      origY: fp.yMm,
    });
  };
  return { onStagePointerDown, onStagePointerMove, onStagePointerUp, onFootprintPointerDown };
}
