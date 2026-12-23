import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import type { ElectronicsPointMm, ElectronicsProjectData } from '@3da/core';
import { computeAllCopperPours } from '../model/copperPourEngine';
import type { DrcFinding } from '../model/drcEngine';
import {
  computeRouteSegments,
  findNearestPadSnap,
  resolveNetRouteRules,
} from '../model/pcbRouting';
import { computeRatsnest, computeWorldPads } from '../model/ratsnest';
import { computeTeardropPolygons } from '../model/routingAssists';
import { snapToGrid } from '../model/units';
import {
  handlePcbKey,
  localStagePos,
  triggerDropVia,
  usePcbPointerHandlers,
  type PcbCanvasProps,
} from './pcbCanvasHandlers';
import {
  PcbBoardOutlineLayer,
  PcbCopperAndRatsnestLayer,
  PcbFootprintsAndPadsLayer,
  PcbPoursAndKeepoutsLayer,
} from './PcbCanvasLayers';
import { PcbFloatingControls } from './PcbFloatingControls';
import {
  fitSheetViewport,
  useNonPassiveWheelPreventDefault,
  viewBoxFor,
  zoomViewportAt,
  type SchematicViewportState,
} from './schematicViewport';

export type { PcbCanvasProps };

function boardBounds(data: ElectronicsProjectData) {
  const pts = data.pcb2d.boardOutlineMm;
  if (pts.length === 0) return { minX: 0, minY: 0, w: 60, h: 40 };
  const minX = Math.min(...pts.map((p) => p.xMm));
  const maxX = Math.max(...pts.map((p) => p.xMm));
  const minY = Math.min(...pts.map((p) => p.yMm));
  const maxY = Math.max(...pts.map((p) => p.yMm));
  return { minX, minY, w: Math.max(maxX - minX, 20), h: Math.max(maxY - minY, 20) };
}

function usePcbViewport(
  stageRef: React.RefObject<HTMLDivElement | null>,
  data: ElectronicsProjectData,
) {
  const [size, setSize] = useState({ width: 640, height: 520 });
  const [view, setView] = useState<SchematicViewportState>({ panX: 60, panY: 60, pxPerMm: 7.5 });
  const [fitted, setFitted] = useState(false);

  const fitWithSize = (w: number, h: number): void => {
    const b = boardBounds(data);
    const fit = fitSheetViewport(b.w + 12, b.h + 16, w, h);
    setView({
      pxPerMm: fit.pxPerMm,
      panX: fit.panX - (b.minX - 6) * fit.pxPerMm,
      panY: fit.panY - (b.minY - 6) * fit.pxPerMm,
    });
  };

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;
    const update = (): void => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 40 || rect.height <= 40) return;
      setSize({ width: rect.width, height: rect.height });
      if (!fitted) {
        fitWithSize(rect.width, rect.height);
        setFitted(true);
      }
    };
    update();
    const obs = new ResizeObserver(update);
    obs.observe(el);
    return () => {
      obs.disconnect();
    };
  });
  return {
    size,
    view,
    setView,
    fitBoard: () => {
      fitWithSize(size.width, size.height);
    },
  };
}

function PcbStageHud(props: {
  readonly onPanRight: () => void;
  readonly onZoomIn: () => void;
  readonly onZoomOut: () => void;
  readonly onFit: () => void;
}): ReactElement {
  return (
    <div
      className="elec-stage-hud"
      onPointerDown={(e) => {
        e.stopPropagation();
      }}
      onPointerUp={(e) => {
        e.stopPropagation();
      }}
      onPointerMove={(e) => {
        e.stopPropagation();
      }}
    >
      <button
        type="button"
        data-testid="pcb-pan-right"
        className="elec-hud-btn"
        aria-label="Pan PCB right"
        onClick={props.onPanRight}
      >
        →
      </button>
      <button
        type="button"
        data-testid="pcb-zoom-in"
        className="elec-hud-btn"
        aria-label="Zoom PCB in"
        onClick={props.onZoomIn}
      >
        +
      </button>
      <button
        type="button"
        data-testid="pcb-zoom-out"
        className="elec-hud-btn"
        aria-label="Zoom PCB out"
        onClick={props.onZoomOut}
      >
        −
      </button>
      <button type="button" data-testid="pcb-fit" className="elec-hud-btn" onClick={props.onFit}>
        Fit
      </button>
    </div>
  );
}

function PcbCanvasSvg(props: {
  readonly data: ElectronicsProjectData;
  readonly view: SchematicViewportState;
  readonly size: { readonly width: number; readonly height: number };
  readonly gridStep: number;
  readonly worldPads: ReturnType<typeof computeWorldPads>;
  readonly pours: ReturnType<typeof computeAllCopperPours>;
  readonly teardrops: ReturnType<typeof computeTeardropPolygons>;
  readonly drcFocus: DrcFinding | null;
  readonly airwires: ReturnType<typeof computeRatsnest>['airwires'];
  readonly previewSegs: ReturnType<typeof computeRouteSegments>;
  readonly previewLayer: PcbCanvasProps['layer'];
  readonly previewWidthMm: number;
  readonly selectedFootprintIds: readonly string[];
  readonly highlightedNetId: string | null;
  readonly snappedPadId: string | null;
  readonly onFootprintPointerDown: (fpId: string, e: React.PointerEvent<SVGGElement>) => void;
}): ReactElement {
  return (
    <svg
      className="elec-svg"
      viewBox={viewBoxFor(props.view, props.size)}
      role="img"
      aria-label="2D PCB layout canvas"
    >
      <defs>
        <pattern
          id="pcb-grid-dots"
          width={props.gridStep}
          height={props.gridStep}
          patternUnits="userSpaceOnUse"
        >
          <circle cx={0} cy={0} r={0.12} fill="#2d363e" />
        </pattern>
      </defs>
      <rect x={-500} y={-500} width={1200} height={1200} fill="url(#pcb-grid-dots)" />
      <PcbBoardOutlineLayer data={props.data} />
      <PcbPoursAndKeepoutsLayer
        data={props.data}
        pours={props.pours}
        teardrops={props.teardrops}
        drcFocus={props.drcFocus}
      />
      <PcbCopperAndRatsnestLayer
        data={props.data}
        airwires={props.airwires}
        highlightedNetId={props.highlightedNetId}
        previewSegs={props.previewSegs}
        previewLayer={props.previewLayer}
        previewWidthMm={props.previewWidthMm}
      />
      <PcbFootprintsAndPadsLayer
        footprints={props.data.pcb2d.footprints}
        worldPads={props.worldPads}
        selectedFootprintIds={props.selectedFootprintIds}
        highlightedNetId={props.highlightedNetId}
        snappedPadId={props.snappedPadId}
        silkscreenVisible={props.data.pcb2d.silkscreenVisible !== false}
        view={props.view}
        onFootprintPointerDown={props.onFootprintPointerDown}
      />
    </svg>
  );
}

function usePcbRoutingState(props: PcbCanvasProps) {
  const [cursorMm, setCursorMm] = useState<ElectronicsPointMm>({ xMm: 20, yMm: 20 });
  const [routeStart, setRouteStart] = useState<ElectronicsPointMm | null>(null);
  const [routeNetId, setRouteNetId] = useState<string | null>(null);
  const worldPads = useMemo(() => computeWorldPads(props.data), [props.data]);
  const pours = useMemo(
    () => computeAllCopperPours(props.data, worldPads),
    [props.data, worldPads],
  );
  const teardrops = useMemo(
    () => computeTeardropPolygons(props.data, worldPads),
    [props.data, worldPads],
  );
  const ratsnest = useMemo(() => computeRatsnest(props.data, worldPads), [props.data, worldPads]);
  const gridStep = Math.max(0.5, Math.min(2.54, props.data.gridMm));
  const snappedPad = useMemo(
    () => findNearestPadSnap(worldPads, cursorMm.xMm, cursorMm.yMm, 2.2, routeNetId),
    [cursorMm.xMm, cursorMm.yMm, routeNetId, worldPads],
  );
  const activePt = snappedPad
    ? { xMm: snappedPad.xMm, yMm: snappedPad.yMm }
    : { xMm: snapToGrid(cursorMm.xMm, gridStep), yMm: snapToGrid(cursorMm.yMm, gridStep) };
  const activeNetId = routeNetId ?? props.highlightedNetId ?? props.data.nets[0]?.id ?? null;
  const activeRules = resolveNetRouteRules(props.data, activeNetId);
  const previewSegs =
    props.tool === 'route' && routeStart
      ? computeRouteSegments(routeStart, activePt, props.angleMode, props.bendFlip)
      : [];
  return {
    worldPads,
    pours,
    teardrops,
    ratsnest,
    gridStep,
    snappedPad,
    activePt,
    activeNetId,
    activeRules,
    previewSegs,
    routeStart,
    routeNetId,
    setRouteStart,
    setRouteNetId,
    setCursorMm,
  };
}

function PcbStageOverlayBar(props: {
  readonly canvasProps: PcbCanvasProps;
  readonly r: ReturnType<typeof usePcbRoutingState>;
  readonly netName: string | null;
}): ReactElement {
  const { canvasProps, r, netName } = props;
  return (
    <>
      <PcbFloatingControls
        layer={canvasProps.layer}
        layerCount={canvasProps.data.pcb2d.layerCount}
        angleMode={canvasProps.angleMode}
        bendFlip={canvasProps.bendFlip}
        assistMode={canvasProps.assistMode}
        highlightedNetName={netName}
        routingActive={r.routeStart !== null}
        onLayerChange={canvasProps.onLayerChange}
        onDropVia={() => {
          triggerDropVia(canvasProps, r.activeNetId, r.routeStart ?? r.activePt);
        }}
        onAngleModeChange={canvasProps.onAngleModeChange}
        onToggleBendFlip={canvasProps.onToggleBendFlip}
        onAssistModeChange={canvasProps.onAssistModeChange}
        onQuickRoute={canvasProps.onQuickRoute}
        onClearNet={() => {
          canvasProps.onHighlightNet(null);
        }}
      />
      <div className="elec-stage-status pcb-status-strip" data-testid="pcb-status-strip">
        <span>{canvasProps.data.pcb2d.layerCount}L</span>
        <span data-testid="pcb-ratsnest-count">{String(r.ratsnest.unroutedCount)} unrouted</span>
        <span>
          {r.activePt.xMm.toFixed(1)}, {r.activePt.yMm.toFixed(1)} mm
        </span>
      </div>
    </>
  );
}

/** Interactive 2D PCB SVG canvas with pad snapping, 45/90 deg routing, vias, ratsnest, and net highlight. */
export function PcbCanvas(props: PcbCanvasProps): ReactElement {
  const stageRef = useRef<HTMLDivElement | null>(null);
  useNonPassiveWheelPreventDefault(stageRef);
  const { size, view, setView, fitBoard } = usePcbViewport(stageRef, props.data);
  const r = usePcbRoutingState(props);
  const ptr = usePcbPointerHandlers({ props, stageRef, view, setView, ...r });
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      handlePcbKey(e, props, () => {
        r.setRouteStart(null);
        r.setRouteNetId(null);
      });
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  });
  const netName =
    props.highlightedNetId !== null
      ? (props.data.nets.find((n) => n.id === props.highlightedNetId)?.name ?? null)
      : null;
  return (
    <div
      ref={stageRef}
      data-testid="pcb-canvas"
      data-pan-x={String(Math.round(view.panX * 10) / 10)}
      data-pan-y={String(Math.round(view.panY * 10) / 10)}
      data-px-per-mm={String(Math.round(view.pxPerMm * 100) / 100)}
      data-snapped-pad={r.snappedPad?.id ?? ''}
      data-highlighted-net={props.highlightedNetId ?? ''}
      className="elec-stage pcb-stage"
      onPointerDown={ptr.onStagePointerDown}
      onPointerMove={ptr.onStagePointerMove}
      onPointerUp={ptr.onStagePointerUp}
      onWheel={(e) => {
        const pos = localStagePos(stageRef.current, e);
        setView((prev) => zoomViewportAt(prev, e.deltaY < 0 ? 1.15 : 0.87, pos.x, pos.y));
      }}
      onContextMenu={(e) => {
        e.preventDefault();
      }}
    >
      <PcbStageHud
        onPanRight={() => {
          setView((prev) => ({ ...prev, panX: prev.panX + 40 }));
        }}
        onZoomIn={() => {
          setView((prev) => zoomViewportAt(prev, 1.25, size.width / 2, size.height / 2));
        }}
        onZoomOut={() => {
          setView((prev) => zoomViewportAt(prev, 0.8, size.width / 2, size.height / 2));
        }}
        onFit={fitBoard}
      />
      <PcbCanvasSvg
        data={props.data}
        view={view}
        size={size}
        gridStep={r.gridStep}
        worldPads={r.worldPads}
        pours={r.pours}
        teardrops={r.teardrops}
        drcFocus={props.drcFocus}
        airwires={r.ratsnest.airwires}
        previewSegs={r.previewSegs}
        previewLayer={props.layer}
        previewWidthMm={r.activeRules.widthMm}
        selectedFootprintIds={props.selectedFootprintIds}
        highlightedNetId={props.highlightedNetId}
        snappedPadId={r.snappedPad?.id ?? null}
        onFootprintPointerDown={ptr.onFootprintPointerDown}
      />
      <PcbStageOverlayBar canvasProps={props} r={r} netName={netName} />
    </div>
  );
}
