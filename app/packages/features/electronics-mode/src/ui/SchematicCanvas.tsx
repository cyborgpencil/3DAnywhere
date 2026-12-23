import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import type {
  ElectronicsPointMm,
  ElectronicsProjectData,
  ElectronicsRotationDeg,
  SchematicSheet,
} from '@3da/core';
import { getLibraryPart } from '../library';
import type { ElectronicsToolId } from '../electronicsTools';
import { addBusSegments } from '../model/busOps';
import type { ErcFinding } from '../model/ercEngine';
import { resolveEffectivePartFields } from '../model/gateAndPartOps';
import {
  distanceToSegmentMm,
  findNearestPinSnap,
  orthogonalWireSegments,
  partBoundsMm,
} from '../model/geometry';
import {
  addNetLabel,
  addNoConnect,
  addWireSegments,
  EMPTY_SELECTION,
  getActiveSheet,
  moveSelectedItems,
  placePartOnSheet,
  type SchematicSelection,
} from '../model/schematicOps';
import { snapToGrid } from '../model/units';
import { SchematicPartSvg } from './SchematicPartSvg';
import {
  SchematicFrameAndTitleBlock,
  SchematicSheetBar,
  SchematicStageHud,
  SchematicWireAndLabelLayers,
} from './SchematicCanvasLayers';
import {
  buildGhostPart,
  fitSheetViewport,
  screenToWorld,
  useNonPassiveWheelPreventDefault,
  viewBoxFor,
  worldToScreen,
  zoomViewportAt,
  type SchematicViewportState,
} from './schematicViewport';

export type SchematicCanvasProps = {
  readonly data: ElectronicsProjectData;
  readonly tool: ElectronicsToolId;
  readonly selection: SchematicSelection;
  readonly selectedLibraryPartId: string;
  readonly placementRotation: ElectronicsRotationDeg;
  readonly highlightedNetId: string | null;
  readonly pendingLabelName: string;
  readonly pendingBusName: string;
  readonly ercFocus: ErcFinding | null;
  readonly onToolChange: (tool: ElectronicsToolId) => void;
  readonly onSelectionChange: (sel: SchematicSelection) => void;
  readonly onHighlightNet: (netId: string | null) => void;
  readonly onRotateSelection: () => void;
  readonly onCopySelection: () => void;
  readonly onPasteClipboard: () => void;
  readonly onDeleteSelection: () => void;
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
};

type DragState =
  | {
      readonly kind: 'pan';
      readonly startX: number;
      readonly startY: number;
      readonly origPanX: number;
      readonly origPanY: number;
    }
  | {
      readonly kind: 'move-part';
      readonly startWorld: ElectronicsPointMm;
      readonly partId: string;
    };

function handleCanvasKeyDown(
  e: KeyboardEvent,
  props: SchematicCanvasProps,
  clearWire: () => void,
): void {
  const target = e.target as HTMLElement | null;
  if (
    target &&
    (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
  )
    return;
  const mod = e.ctrlKey || e.metaKey;
  if (e.key === 'Escape') {
    clearWire();
    props.onToolChange('select');
  } else if (e.key === 'r' || e.key === 'R') props.onRotateSelection();
  else if (e.key === 'Delete' || e.key === 'Backspace') {
    e.preventDefault();
    props.onDeleteSelection();
  } else if (mod && (e.key === 'c' || e.key === 'C')) props.onCopySelection();
  else if (mod && (e.key === 'v' || e.key === 'V')) props.onPasteClipboard();
  else if (mod && (e.key === 'z' || e.key === 'Z')) {
    e.preventDefault();
    if (e.shiftKey) props.onRedo();
    else props.onUndo();
  } else if (mod && (e.key === 'y' || e.key === 'Y')) {
    e.preventDefault();
    props.onRedo();
  }
}

function handleCanvasClickTool(
  props: SchematicCanvasProps,
  targetPt: ElectronicsPointMm,
  wireStart: ElectronicsPointMm | null,
  setWireStart: (pt: ElectronicsPointMm | null) => void,
): boolean {
  const { data, tool } = props;
  if (tool === 'place' || tool === 'power') {
    const placed = placePartOnSheet(
      data,
      props.selectedLibraryPartId,
      targetPt.xMm,
      targetPt.yMm,
      props.placementRotation,
    );
    if (placed) {
      props.onCommit(placed.data, 'Place part');
      props.onSelectionChange({ ...EMPTY_SELECTION, partIds: [placed.partId] });
    }
    return true;
  }
  if (tool === 'wire' || tool === 'bus') {
    if (!wireStart) setWireStart(targetPt);
    else {
      const segs = orthogonalWireSegments(wireStart, targetPt, true);
      if (segs.length > 0) {
        props.onCommit(
          tool === 'bus'
            ? addBusSegments(data, props.pendingBusName, segs)
            : addWireSegments(data, segs),
          tool === 'bus' ? 'Add bus' : 'Add wire',
        );
      }
      setWireStart(null);
    }
    return true;
  }
  if (tool === 'label') {
    props.onCommit(
      addNetLabel(data, props.pendingLabelName, targetPt.xMm, targetPt.yMm),
      'Add net label',
    );
    return true;
  }
  if (tool === 'noconnect') {
    props.onCommit(addNoConnect(data, targetPt.xMm, targetPt.yMm), 'Add No-Connect');
    return true;
  }
  return false;
}

function handleSelectClick(
  sheet: SchematicSheet,
  world: ElectronicsPointMm,
  props: SchematicCanvasProps,
): void {
  const hitWire = sheet.wires.find((w) => distanceToSegmentMm(world.xMm, world.yMm, w) <= 1.5);
  if (hitWire) {
    props.onSelectionChange({ ...EMPTY_SELECTION, wireIds: [hitWire.id] });
    props.onHighlightNet(hitWire.netId === 'net-unassigned' ? null : hitWire.netId);
    return;
  }
  const hitPart = sheet.parts.find((p) => {
    const b = partBoundsMm(p, getLibraryPart(p.libraryPartId));
    return world.xMm >= b.minX && world.xMm <= b.maxX && world.yMm >= b.minY && world.yMm <= b.maxY;
  });
  if (!hitPart) {
    props.onSelectionChange(EMPTY_SELECTION);
    props.onHighlightNet(null);
  }
}

function useCanvasSizing(stageRef: React.RefObject<HTMLDivElement | null>) {
  const [size, setSize] = useState({ width: 640, height: 520 });
  const [view, setView] = useState<SchematicViewportState>({ panX: 40, panY: 40, pxPerMm: 5.5 });
  const [fitted, setFitted] = useState(false);
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;
    const update = (): void => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 40 || rect.height <= 40) return;
      setSize({ width: rect.width, height: rect.height });
      if (!fitted) {
        setView(fitSheetViewport(120, 86, rect.width, rect.height));
        setFitted(true);
      }
    };
    update();
    const obs = new ResizeObserver(update);
    obs.observe(el);
    return () => {
      obs.disconnect();
    };
  }, [fitted, stageRef]);
  return { size, view, setView };
}

function localStagePos(
  stageRef: React.RefObject<HTMLDivElement | null>,
  e: { readonly clientX: number; readonly clientY: number },
) {
  const rect = stageRef.current?.getBoundingClientRect();
  return { x: e.clientX - (rect?.left ?? 0), y: e.clientY - (rect?.top ?? 0) };
}

function trySetPointerCapture(el: Element | null, pointerId: number): void {
  if (!el || pointerId <= 0) return;
  try {
    el.setPointerCapture(pointerId);
  } catch {
    // Ignore synthetic pointer events without an active pointer ID.
  }
}

function resolveSnapPoint(
  sheet: SchematicSheet,
  world: ElectronicsPointMm,
  gridMm: number,
  tool: ElectronicsToolId,
): ElectronicsPointMm {
  const hitPin = findNearestPinSnap(sheet, world, Math.max(2.0, gridMm * 0.9));
  if (hitPin && (tool === 'wire' || tool === 'noconnect' || tool === 'label')) return hitPin.point;
  return { xMm: snapToGrid(world.xMm, gridMm), yMm: snapToGrid(world.yMm, gridMm) };
}

function finishPartMoveDrag(
  drag: DragState | null,
  stageRef: React.RefObject<HTMLDivElement | null>,
  view: SchematicViewportState,
  e: { readonly clientX: number; readonly clientY: number },
  props: SchematicCanvasProps,
): void {
  if (drag?.kind !== 'move-part') return;
  const endWorld = screenToWorld(localStagePos(stageRef, e).x, localStagePos(stageRef, e).y, view);
  const dx = snapToGrid(endWorld.xMm - drag.startWorld.xMm, props.data.gridMm);
  const dy = snapToGrid(endWorld.yMm - drag.startWorld.yMm, props.data.gridMm);
  if (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01) {
    props.onCommit(
      moveSelectedItems(props.data, { ...EMPTY_SELECTION, partIds: [drag.partId] }, dx, dy),
      'Move part',
    );
  }
}

function useSchematicPointerHandlers(
  props: SchematicCanvasProps,
  sheet: SchematicSheet,
  stageRef: React.RefObject<HTMLDivElement | null>,
  view: SchematicViewportState,
  setView: React.Dispatch<React.SetStateAction<SchematicViewportState>>,
) {
  const { data, tool } = props;
  const [cursorMm, setCursorMm] = useState<ElectronicsPointMm>({ xMm: 60.96, yMm: 50.8 });
  const [wireStart, setWireStart] = useState<ElectronicsPointMm | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      handleCanvasKeyDown(e, props, () => {
        setWireStart(null);
      });
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  });
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    const pos = localStagePos(stageRef, e);
    if (e.button === 1 || (e.button === 0 && e.shiftKey)) {
      setDrag({
        kind: 'pan',
        startX: pos.x,
        startY: pos.y,
        origPanX: view.panX,
        origPanY: view.panY,
      });
      trySetPointerCapture(e.currentTarget, e.pointerId);
      return;
    }
    if (e.button !== 0) return;
    const world = screenToWorld(pos.x, pos.y, view);
    const targetPt = resolveSnapPoint(sheet, world, data.gridMm, tool);
    if (!handleCanvasClickTool(props, targetPt, wireStart, setWireStart)) {
      handleSelectClick(sheet, world, props);
    }
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>): void => {
    const pos = localStagePos(stageRef, e);
    setCursorMm(screenToWorld(pos.x, pos.y, view));
    if (drag?.kind === 'pan') {
      setView((prev) => ({
        ...prev,
        panX: drag.origPanX + (pos.x - drag.startX),
        panY: drag.origPanY + (pos.y - drag.startY),
      }));
    }
  };
  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>): void => {
    finishPartMoveDrag(drag, stageRef, view, e, props);
    setDrag(null);
  };
  const onPartPointerDown = (partId: string, e: React.PointerEvent<SVGGElement>): void => {
    if (tool !== 'select' || e.button !== 0 || e.shiftKey) return;
    e.stopPropagation();
    const pos = localStagePos(stageRef, e);
    props.onSelectionChange({ ...EMPTY_SELECTION, partIds: [partId] });
    setDrag({ kind: 'move-part', startWorld: screenToWorld(pos.x, pos.y, view), partId });
    trySetPointerCapture(stageRef.current, e.pointerId);
  };
  return {
    cursorMm,
    wireStart,
    setDrag,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPartPointerDown,
  };
}

function SchematicSvgContent(props: {
  readonly data: ElectronicsProjectData;
  readonly sheet: SchematicSheet;
  readonly view: SchematicViewportState;
  readonly size: { readonly width: number; readonly height: number };
  readonly selection: SchematicSelection;
  readonly highlightedNetId: string | null;
  readonly isBusTool: boolean;
  readonly wirePreview: readonly {
    readonly x1Mm: number;
    readonly y1Mm: number;
    readonly x2Mm: number;
    readonly y2Mm: number;
  }[];
  readonly pinSnapPoint: ElectronicsPointMm | null;
  readonly ercFocus: ErcFinding | null;
  readonly ghost: ReturnType<typeof buildGhostPart>;
  readonly onPartPointerDown: (partId: string, e: React.PointerEvent<SVGGElement>) => void;
}): ReactElement {
  return (
    <svg
      className="elec-svg"
      viewBox={viewBoxFor(props.view, props.size)}
      preserveAspectRatio="none"
    >
      <defs>
        <pattern
          id="elec-dot-grid"
          width={props.data.gridMm * 2}
          height={props.data.gridMm * 2}
          patternUnits="userSpaceOnUse"
        >
          <circle cx={0} cy={0} r={0.28} fill="#36404a" />
        </pattern>
      </defs>
      <rect x={-500} y={-500} width={1500} height={1500} fill="url(#elec-dot-grid)" />
      <SchematicFrameAndTitleBlock data={props.data} sheet={props.sheet} />
      <SchematicWireAndLabelLayers
        sheet={props.sheet}
        selection={props.selection}
        highlightedNetId={props.highlightedNetId}
        isBusTool={props.isBusTool}
        wirePreview={props.wirePreview}
        pinSnapPoint={props.pinSnapPoint}
        ercFocus={props.ercFocus}
      />
      {props.sheet.parts.map((part) => {
        const lib = getLibraryPart(part.libraryPartId);
        if (!lib) return null;
        const eff = resolveEffectivePartFields(props.data, part);
        return (
          <SchematicPartSvg
            key={part.id}
            part={part}
            libPart={lib}
            view={props.view}
            selected={props.selection.partIds.includes(part.id)}
            displayValue={eff.value}
            dnp={eff.dnp}
            onPointerDown={props.onPartPointerDown}
          />
        );
      })}
      {props.ghost ? (
        <SchematicPartSvg
          part={props.ghost.part}
          libPart={props.ghost.lib}
          view={props.view}
          selected={false}
          ghost
        />
      ) : null}
    </svg>
  );
}

function useErcFocusPan(
  focus: ErcFinding | null,
  sheetId: string,
  size: { readonly width: number; readonly height: number },
  setView: React.Dispatch<React.SetStateAction<SchematicViewportState>>,
): void {
  useEffect(() => {
    if (!focus || focus.sheetId !== sheetId) return;
    setView((prev) => ({
      ...prev,
      panX: size.width / 2 - focus.xMm * prev.pxPerMm,
      panY: size.height / 2 - focus.yMm * prev.pxPerMm,
    }));
  }, [focus, setView, sheetId, size.height, size.width]);
}

/** Interactive 2D SVG schematic stage with grid, pan, zoom, snap-to-pin, and unified nets. */
export function SchematicCanvas(props: SchematicCanvasProps): ReactElement {
  const { data, tool, selection } = props;
  const sheet = getActiveSheet(data);
  const stageRef = useRef<HTMLDivElement | null>(null);
  useNonPassiveWheelPreventDefault(stageRef);
  const { size, view, setView } = useCanvasSizing(stageRef);
  const h = useSchematicPointerHandlers(props, sheet, stageRef, view, setView);
  useErcFocusPan(props.ercFocus, sheet.id, size, setView);
  const pinSnap = useMemo(
    () =>
      tool === 'wire' || tool === 'noconnect'
        ? findNearestPinSnap(sheet, h.cursorMm, Math.max(2.0, data.gridMm * 0.9))
        : null,
    [data.gridMm, h.cursorMm, sheet, tool],
  );
  const snapPt = resolveSnapPoint(sheet, h.cursorMm, data.gridMm, tool);
  const ghost = buildGhostPart(tool, props.selectedLibraryPartId, snapPt, props.placementRotation);
  const wirePreview = h.wireStart ? orthogonalWireSegments(h.wireStart, snapPt, true) : [];
  const activeNetName = props.highlightedNetId
    ? (data.nets.find((n) => n.id === props.highlightedNetId)?.name ?? null)
    : null;
  const originScreen = worldToScreen(0, 0, view);

  return (
    <div
      ref={stageRef}
      className="elec-stage"
      data-testid="elec-canvas"
      data-pan-x={view.panX.toFixed(1)}
      data-pan-y={view.panY.toFixed(1)}
      data-px-per-mm={view.pxPerMm.toFixed(3)}
      data-origin-screen-x={originScreen.x.toFixed(1)}
      data-origin-screen-y={originScreen.y.toFixed(1)}
      onPointerDown={h.onPointerDown}
      onPointerMove={h.onPointerMove}
      onPointerUp={h.onPointerUp}
      onPointerCancel={() => {
        h.setDrag(null);
      }}
      onWheel={(e) => {
        const pos = localStagePos(stageRef, e);
        setView((prev) => zoomViewportAt(prev, e.deltaY < 0 ? 1.15 : 1 / 1.15, pos.x, pos.y));
      }}
    >
      <SchematicSvgContent
        data={data}
        sheet={sheet}
        view={view}
        size={size}
        selection={selection}
        highlightedNetId={props.highlightedNetId}
        isBusTool={tool === 'bus'}
        wirePreview={wirePreview}
        pinSnapPoint={pinSnap?.point ?? null}
        ercFocus={props.ercFocus}
        ghost={ghost}
        onPartPointerDown={h.onPartPointerDown}
      />
      <SchematicSheetBar data={data} onCommit={props.onCommit} />
      <SchematicStageHud
        data={data}
        sheet={sheet}
        snapPt={snapPt}
        activeNetName={activeNetName}
        onZoomIn={() => {
          setView((v) => zoomViewportAt(v, 1.25, size.width / 2, size.height / 2));
        }}
        onZoomOut={() => {
          setView((v) => zoomViewportAt(v, 0.8, size.width / 2, size.height / 2));
        }}
        onPanRight={() => {
          setView((v) => ({ ...v, panX: v.panX + 40 }));
        }}
        onFit={() => {
          setView(fitSheetViewport(120, 86, size.width, size.height));
        }}
      />
    </div>
  );
}
