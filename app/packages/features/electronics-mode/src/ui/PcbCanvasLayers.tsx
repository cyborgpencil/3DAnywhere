import type { ReactElement } from 'react';
import type {
  ElectronicsPointMm,
  ElectronicsProjectData,
  PcbCopperLayer,
  PcbFootprintInstance,
} from '@3da/core';
import type { ComputedPourRegion } from '../model/copperPourEngine';
import type { DrcFinding } from '../model/drcEngine';
import type { RouteSegmentCoords } from '../model/pcbRouting';
import type { RatsnestAirwire, WorldPad } from '../model/ratsnest';
import type { TeardropPolygon } from '../model/routingAssists';
import { PcbPanelizationOverlay } from './PcbPanelOverlay';
import { worldToScreen, type SchematicViewportState } from './schematicViewport';

function layerColorHex(layer: PcbCopperLayer): string {
  if (layer === 'bottom') return '#4ea8de';
  if (layer === 'in1') return '#a855f7';
  if (layer === 'in2') return '#eab308';
  return '#e76f51';
}

function PcbPourRegionGroup(props: { readonly pour: ComputedPourRegion }): ReactElement {
  const { pour } = props;
  const col = layerColorHex(pour.layer);
  return (
    <g data-testid={`pcb-pour-${pour.pourId}`}>
      {pour.polygonsMm.map((poly, idx) => (
        <polygon
          key={`${pour.pourId}-p${String(idx)}`}
          points={pointsAttr(poly)}
          fill={col}
          fillOpacity={pour.fillStyle === 'hatched' ? 0.14 : 0.28}
          stroke={col}
          strokeWidth={0.18}
        />
      ))}
      {pour.hatchLinesMm.map((ln, idx) => (
        <line
          key={`${pour.pourId}-h${String(idx)}`}
          x1={ln.x1Mm}
          y1={ln.y1Mm}
          x2={ln.x2Mm}
          y2={ln.y2Mm}
          stroke={col}
          strokeWidth={0.16}
          opacity={0.45}
        />
      ))}
      {pour.thermalSpokesMm.map((sp, idx) => (
        <line
          key={`${pour.pourId}-s${String(idx)}`}
          x1={sp.x1Mm}
          y1={sp.y1Mm}
          x2={sp.x2Mm}
          y2={sp.y2Mm}
          stroke={col}
          strokeWidth={sp.widthMm}
          opacity={0.85}
        />
      ))}
    </g>
  );
}

export function PcbPoursAndKeepoutsLayer(props: {
  readonly data: ElectronicsProjectData;
  readonly pours: readonly ComputedPourRegion[];
  readonly teardrops: readonly TeardropPolygon[];
  readonly drcFocus: DrcFinding | null;
}): ReactElement {
  return (
    <g pointerEvents="none">
      <PcbPanelizationOverlay data={props.data} />
      {props.pours.map((pour) => (
        <PcbPourRegionGroup key={pour.pourId} pour={pour} />
      ))}
      {props.teardrops.map((td) => (
        <polygon
          key={td.id}
          data-testid="pcb-teardrop"
          points={pointsAttr(td.pointsMm)}
          fill={layerColorHex(td.layer)}
          opacity={0.88}
        />
      ))}
      {(props.data.pcb2d.keepouts ?? []).map((ko) => (
        <polygon
          key={ko.id}
          data-testid={`pcb-keepout-${ko.id}`}
          points={pointsAttr(ko.pointsMm)}
          fill="rgb(231 76 60 / 0.14)"
          stroke="#e74c3c"
          strokeWidth={0.28}
          strokeDasharray="1.1,0.7"
        />
      ))}
      {props.drcFocus && (
        <g data-testid="pcb-drc-focus-ring">
          <circle
            cx={props.drcFocus.xMm}
            cy={props.drcFocus.yMm}
            r={3.2}
            fill="none"
            stroke={props.drcFocus.severity === 'error' ? '#ff6b6b' : '#ffd166'}
            strokeWidth={0.48}
            strokeDasharray="1.2,0.8"
          />
          <circle
            cx={props.drcFocus.xMm}
            cy={props.drcFocus.yMm}
            r={0.8}
            fill={props.drcFocus.severity === 'error' ? '#ff6b6b' : '#ffd166'}
          />
        </g>
      )}
    </g>
  );
}

function pointsAttr(pts: readonly ElectronicsPointMm[]): string {
  return pts.map((p) => `${String(p.xMm)},${String(p.yMm)}`).join(' ');
}

function resolveNetColor(data: ElectronicsProjectData, netId: string): string {
  const net = data.nets.find((n) => n.id === netId);
  if (!net) return '#2ec4c6';
  const nc = data.netClasses.find((c) => c.id === net.classId);
  return nc?.color ?? '#2ec4c6';
}

export function PcbBoardOutlineLayer(props: {
  readonly data: ElectronicsProjectData;
}): ReactElement {
  const { data } = props;
  const outline = data.pcb2d.boardOutlineMm;
  const cutouts = data.pcb2d.cutouts ?? [];
  const holes = data.pcb2d.mountingHoles ?? [];
  return (
    <g>
      {outline.length >= 3 && (
        <polygon
          data-testid="pcb-board-outline"
          points={pointsAttr(outline)}
          fill="#102117"
          stroke="#e8edf0"
          strokeWidth={0.35}
        />
      )}
      {cutouts.map((cut) => (
        <polygon
          key={cut.id}
          data-testid={`pcb-cutout-${cut.id}`}
          points={pointsAttr(cut.pointsMm)}
          fill="#0b0e11"
          stroke="#ff9f1c"
          strokeWidth={0.25}
          strokeDasharray="1.2,0.8"
        />
      ))}
      {holes.map((hole) => {
        const padR = (hole.padDiameterMm ?? hole.drillMm + 1.6) / 2;
        return (
          <g
            key={hole.id}
            data-testid={`pcb-hole-${hole.id}`}
            data-locked={hole.locked ? 'true' : 'false'}
          >
            <circle
              cx={hole.xMm}
              cy={hole.yMm}
              r={padR}
              fill={hole.plated ? '#c9a252' : '#2d353b'}
              stroke={hole.locked ? '#2ec4c6' : '#9aa5ad'}
              strokeWidth={0.22}
            />
            <circle cx={hole.xMm} cy={hole.yMm} r={hole.drillMm / 2} fill="#0b0e11" />
            <text
              x={hole.xMm}
              y={hole.yMm - padR - 2.4 < 0 ? hole.yMm + padR + 2.0 : hole.yMm - padR - 0.8}
              textAnchor="middle"
              fontSize={1.5}
              fill={hole.locked ? '#2ec4c6' : '#b7c2ca'}
            >
              {hole.locked ? `${hole.name} L` : hole.name}
            </text>
          </g>
        );
      })}
    </g>
  );
}

function viaRingColor(kind: string | undefined, hi: boolean): string {
  if (hi) return '#ffffff';
  if (kind === 'blind') return '#a855f7';
  if (kind === 'buried') return '#eab308';
  if (kind === 'micro') return '#2ec4c6';
  return '#d6c185';
}

function PcbViasAndAirwires(props: {
  readonly data: ElectronicsProjectData;
  readonly airwires: readonly RatsnestAirwire[];
  readonly highlightedNetId: string | null;
}): ReactElement {
  const { data, airwires, highlightedNetId } = props;
  return (
    <g>
      {data.pcb2d.vias.map((v) => {
        const hi = highlightedNetId !== null && v.netId === highlightedNetId;
        const dimmed = highlightedNetId !== null && v.netId !== highlightedNetId;
        return (
          <g
            key={v.id}
            data-testid={`pcb-via-${v.id}`}
            data-via-kind={v.viaKind ?? 'through'}
            data-net-id={v.netId}
            opacity={dimmed ? 0.35 : 1}
          >
            <circle
              cx={v.xMm}
              cy={v.yMm}
              r={v.diameterMm / 2}
              fill={viaRingColor(v.viaKind, hi)}
              stroke={hi ? '#2ec4c6' : '#1b2025'}
              strokeWidth={0.18}
            />
            <circle cx={v.xMm} cy={v.yMm} r={v.drillMm / 2} fill="#0b0e11" />
          </g>
        );
      })}
      {airwires.map((a) => {
        const hi = highlightedNetId !== null && a.netId === highlightedNetId;
        const dimmed = highlightedNetId !== null && a.netId !== highlightedNetId;
        return (
          <line
            key={a.id}
            data-testid="pcb-ratsnest-wire"
            data-net-id={a.netId}
            x1={a.x1Mm}
            y1={a.y1Mm}
            x2={a.x2Mm}
            y2={a.y2Mm}
            stroke={hi ? '#ffffff' : resolveNetColor(data, a.netId)}
            strokeWidth={hi ? 0.36 : 0.2}
            strokeDasharray="1.1,0.9"
            opacity={dimmed ? 0.22 : 0.9}
            pointerEvents="none"
          />
        );
      })}
    </g>
  );
}

export function PcbCopperAndRatsnestLayer(props: {
  readonly data: ElectronicsProjectData;
  readonly airwires: readonly RatsnestAirwire[];
  readonly highlightedNetId: string | null;
  readonly previewSegs: readonly RouteSegmentCoords[];
  readonly previewLayer: PcbCopperLayer;
  readonly previewWidthMm: number;
}): ReactElement {
  const { data, airwires, highlightedNetId, previewSegs, previewLayer, previewWidthMm } = props;
  const traces = data.pcb2d.traces;
  const renderTrace = (t: (typeof traces)[number]): ReactElement => {
    const hi = highlightedNetId !== null && t.netId === highlightedNetId;
    const dimmed = highlightedNetId !== null && t.netId !== highlightedNetId;
    const base = layerColorHex(t.layer);
    return (
      <line
        key={t.id}
        data-testid={`pcb-trace-${t.id}`}
        data-net-id={t.netId}
        data-layer={t.layer}
        x1={t.x1Mm}
        y1={t.y1Mm}
        x2={t.x2Mm}
        y2={t.y2Mm}
        stroke={hi ? '#ffffff' : base}
        strokeWidth={hi ? t.widthMm + 0.35 : t.widthMm}
        strokeLinecap="round"
        opacity={dimmed ? 0.28 : 0.92}
      />
    );
  };
  return (
    <g>
      {traces.filter((t) => t.layer === 'bottom').map(renderTrace)}
      {traces.filter((t) => t.layer !== 'bottom').map(renderTrace)}
      <PcbViasAndAirwires data={data} airwires={airwires} highlightedNetId={highlightedNetId} />
      {previewSegs.map((s, idx) => (
        <line
          key={`prev-${String(idx)}`}
          data-testid="pcb-route-preview"
          x1={s.x1Mm}
          y1={s.y1Mm}
          x2={s.x2Mm}
          y2={s.y2Mm}
          stroke={layerColorHex(previewLayer)}
          strokeWidth={previewWidthMm}
          strokeLinecap="round"
          strokeDasharray="0.9,0.6"
          opacity={0.85}
          pointerEvents="none"
        />
      ))}
    </g>
  );
}

function PcbFootprintBox(props: {
  readonly fp: PcbFootprintInstance;
  readonly fpPads: readonly WorldPad[];
  readonly selected: boolean;
  readonly silkscreenVisible: boolean;
  readonly view: SchematicViewportState;
  readonly onPointerDown: (fpId: string, e: React.PointerEvent<SVGGElement>) => void;
}): ReactElement {
  const { fp, fpPads, selected, silkscreenVisible, view } = props;
  const screen = worldToScreen(fp.xMm, fp.yMm, view);
  const minX =
    fpPads.length > 0 ? Math.min(...fpPads.map((p) => p.xMm - p.wMm / 2)) - 0.8 : fp.xMm - 2.5;
  const maxX =
    fpPads.length > 0 ? Math.max(...fpPads.map((p) => p.xMm + p.wMm / 2)) + 0.8 : fp.xMm + 2.5;
  const minY =
    fpPads.length > 0 ? Math.min(...fpPads.map((p) => p.yMm - p.hMm / 2)) - 0.8 : fp.yMm - 1.8;
  const maxY =
    fpPads.length > 0 ? Math.max(...fpPads.map((p) => p.yMm + p.hMm / 2)) + 0.8 : fp.yMm + 1.8;
  return (
    <g
      data-testid={`pcb-fp-${fp.refDes}`}
      data-fp-id={fp.id}
      data-side={fp.side}
      data-locked={fp.locked ? 'true' : 'false'}
      data-screen-x={String(Math.round(screen.x * 10) / 10)}
      data-screen-y={String(Math.round(screen.y * 10) / 10)}
      onPointerDown={(e) => {
        props.onPointerDown(fp.id, e);
      }}
      style={{ cursor: fp.locked ? 'not-allowed' : 'grab' }}
    >
      <rect
        x={minX}
        y={minY}
        width={Math.max(maxX - minX, 3)}
        height={Math.max(maxY - minY, 2.5)}
        rx={0.4}
        fill={fp.side === 'bottom' ? 'rgb(78 168 222 / 0.12)' : 'rgb(231 111 81 / 0.12)'}
        stroke={selected ? '#ff9f1c' : fp.side === 'bottom' ? '#4ea8de' : '#e0e6ea'}
        strokeWidth={selected ? 0.45 : 0.22}
        strokeDasharray={fp.side === 'bottom' ? '0.9,0.5' : undefined}
      />
      {silkscreenVisible && (
        <g pointerEvents="none">
          <text
            x={(minX + maxX) / 2}
            y={minY - 0.7}
            textAnchor="middle"
            fontSize={1.8}
            fontWeight={700}
            fill={selected ? '#ff9f1c' : '#f2f4f5'}
          >
            {fp.refDes}
            {fp.side === 'bottom' ? ' B' : ''}
            {fp.locked ? ' L' : ''}
          </text>
          {fp.value && (
            <text
              x={(minX + maxX) / 2}
              y={maxY + 2.0}
              textAnchor="middle"
              fontSize={1.35}
              fill="#9aa5ad"
            >
              {fp.value}
            </text>
          )}
        </g>
      )}
    </g>
  );
}

function PcbPadsLayer(props: {
  readonly worldPads: readonly WorldPad[];
  readonly highlightedNetId: string | null;
  readonly snappedPadId: string | null;
}): ReactElement {
  return (
    <g>
      {props.worldPads.map((pad) => {
        const hi = props.highlightedNetId !== null && pad.netId === props.highlightedNetId;
        const snapped = props.snappedPadId === pad.id;
        const padFill = hi
          ? '#2ec4c6'
          : pad.kind === 'tht'
            ? '#d9b561'
            : pad.side === 'bottom'
              ? '#4ea8de'
              : '#e76f51';
        return (
          <g key={pad.id} data-testid={`pcb-pad-${pad.id}`} pointerEvents="none">
            {pad.shape === 'round' ? (
              <circle cx={pad.xMm} cy={pad.yMm} r={Math.max(pad.wMm, pad.hMm) / 2} fill={padFill} />
            ) : (
              <rect
                x={pad.xMm - pad.wMm / 2}
                y={pad.yMm - pad.hMm / 2}
                width={pad.wMm}
                height={pad.hMm}
                rx={0.18}
                fill={padFill}
              />
            )}
            {pad.kind === 'tht' && pad.drillMm !== undefined && (
              <circle cx={pad.xMm} cy={pad.yMm} r={pad.drillMm / 2} fill="#0b0e11" />
            )}
            {snapped && (
              <circle
                cx={pad.xMm}
                cy={pad.yMm}
                r={Math.max(pad.wMm, pad.hMm) * 0.9 + 0.8}
                fill="none"
                stroke="#2ec4c6"
                strokeWidth={0.3}
                strokeDasharray="0.7,0.4"
              />
            )}
          </g>
        );
      })}
    </g>
  );
}

export function PcbFootprintsAndPadsLayer(props: {
  readonly footprints: readonly PcbFootprintInstance[];
  readonly worldPads: readonly WorldPad[];
  readonly selectedFootprintIds: readonly string[];
  readonly highlightedNetId: string | null;
  readonly snappedPadId: string | null;
  readonly silkscreenVisible: boolean;
  readonly view: SchematicViewportState;
  readonly onFootprintPointerDown: (fpId: string, e: React.PointerEvent<SVGGElement>) => void;
}): ReactElement {
  return (
    <g>
      {props.footprints.map((fp) => (
        <PcbFootprintBox
          key={fp.id}
          fp={fp}
          fpPads={props.worldPads.filter((p) => p.footprintId === fp.id)}
          selected={props.selectedFootprintIds.includes(fp.id)}
          silkscreenVisible={props.silkscreenVisible}
          view={props.view}
          onPointerDown={props.onFootprintPointerDown}
        />
      ))}
      <PcbPadsLayer
        worldPads={props.worldPads}
        highlightedNetId={props.highlightedNetId}
        snappedPadId={props.snappedPadId}
      />
    </g>
  );
}
