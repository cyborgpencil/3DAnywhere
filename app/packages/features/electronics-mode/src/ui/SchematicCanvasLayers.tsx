import type { ReactElement } from 'react';
import type { ElectronicsPointMm, ElectronicsProjectData, SchematicSheet } from '@3da/core';
import { formatElectronicsCoord } from '../model/units';
import type { SchematicSelection } from '../model/schematicOps';

function SchematicWireLayer(props: {
  readonly sheet: SchematicSheet;
  readonly selection: SchematicSelection;
  readonly highlightedNetId: string | null;
  readonly wirePreview: readonly {
    readonly x1Mm: number;
    readonly y1Mm: number;
    readonly x2Mm: number;
    readonly y2Mm: number;
  }[];
}): ReactElement {
  const { sheet, selection, highlightedNetId, wirePreview } = props;
  return (
    <>
      {sheet.wires.map((w) => {
        const isSel = selection.wireIds.includes(w.id);
        const isNet = highlightedNetId !== null && w.netId === highlightedNetId;
        const color = isSel ? '#ff9f1c' : isNet ? '#2ec4c6' : '#8ce0d2';
        return (
          <line
            key={w.id}
            data-testid={`elec-wire-${w.id}`}
            x1={w.x1Mm}
            y1={w.y1Mm}
            x2={w.x2Mm}
            y2={w.y2Mm}
            stroke={color}
            strokeWidth={isNet || isSel ? 0.7 : 0.45}
            strokeLinecap="round"
          />
        );
      })}
      {wirePreview.map((seg, i) => (
        <line
          key={i}
          x1={seg.x1Mm}
          y1={seg.y1Mm}
          x2={seg.x2Mm}
          y2={seg.y2Mm}
          stroke="#2ec4c6"
          strokeWidth={0.5}
          strokeDasharray="1.2 0.8"
        />
      ))}
      {sheet.junctions.map((j) => (
        <circle
          key={j.id}
          data-testid="elec-junction"
          cx={j.xMm}
          cy={j.yMm}
          r={0.85}
          fill={j.netId === highlightedNetId ? '#2ec4c6' : '#8ce0d2'}
        />
      ))}
    </>
  );
}

function SchematicLabelAndNcLayer(props: {
  readonly sheet: SchematicSheet;
  readonly highlightedNetId: string | null;
  readonly pinSnapPoint: ElectronicsPointMm | null;
}): ReactElement {
  const { sheet, highlightedNetId, pinSnapPoint } = props;
  return (
    <>
      {sheet.netLabels.map((lbl) => (
        <g key={lbl.id} data-testid={`elec-label-${lbl.name}`}>
          <rect
            x={lbl.xMm - 0.8}
            y={lbl.yMm - 2.6}
            width={Math.max(8, lbl.name.length * 1.65 + 2.4)}
            height={3.2}
            rx={0.6}
            fill="#1b2229"
            stroke={lbl.netId === highlightedNetId ? '#2ec4c6' : '#c6d4df'}
            strokeWidth={0.35}
          />
          <text x={lbl.xMm + 0.4} y={lbl.yMm - 0.4} fontSize={2.0} fontWeight={700} fill="#f2f6f8">
            {lbl.name}
          </text>
        </g>
      ))}
      {sheet.noConnects.map((nc) => (
        <g key={nc.id} data-testid="elec-nc" stroke="#ff9f1c" strokeWidth={0.55}>
          <line x1={nc.xMm - 1.2} y1={nc.yMm - 1.2} x2={nc.xMm + 1.2} y2={nc.yMm + 1.2} />
          <line x1={nc.xMm + 1.2} y1={nc.yMm - 1.2} x2={nc.xMm - 1.2} y2={nc.yMm + 1.2} />
        </g>
      ))}
      {pinSnapPoint ? (
        <circle
          cx={pinSnapPoint.xMm}
          cy={pinSnapPoint.yMm}
          r={1.3}
          fill="none"
          stroke="#2ec4c6"
          strokeWidth={0.45}
        />
      ) : null}
    </>
  );
}

export function SchematicWireAndLabelLayers(props: {
  readonly sheet: SchematicSheet;
  readonly selection: SchematicSelection;
  readonly highlightedNetId: string | null;
  readonly wirePreview: readonly {
    readonly x1Mm: number;
    readonly y1Mm: number;
    readonly x2Mm: number;
    readonly y2Mm: number;
  }[];
  readonly pinSnapPoint: ElectronicsPointMm | null;
}): ReactElement {
  return (
    <>
      <SchematicWireLayer
        sheet={props.sheet}
        selection={props.selection}
        highlightedNetId={props.highlightedNetId}
        wirePreview={props.wirePreview}
      />
      <SchematicLabelAndNcLayer
        sheet={props.sheet}
        highlightedNetId={props.highlightedNetId}
        pinSnapPoint={props.pinSnapPoint}
      />
    </>
  );
}

export function SchematicStageHud(props: {
  readonly data: ElectronicsProjectData;
  readonly sheet: SchematicSheet;
  readonly snapPt: ElectronicsPointMm;
  readonly activeNetName: string | null;
  readonly onZoomIn: () => void;
  readonly onZoomOut: () => void;
  readonly onPanRight: () => void;
  readonly onFit: () => void;
}): ReactElement {
  return (
    <>
      <div className="elec-stage-hud">
        <button
          type="button"
          className="elec-hud-btn"
          data-testid="elec-zoom-in"
          aria-label="Zoom in"
          onClick={props.onZoomIn}
        >
          +
        </button>
        <button
          type="button"
          className="elec-hud-btn"
          data-testid="elec-zoom-out"
          aria-label="Zoom out"
          onClick={props.onZoomOut}
        >
          −
        </button>
        <button
          type="button"
          className="elec-hud-btn"
          data-testid="elec-pan-right"
          aria-label="Pan right"
          onClick={props.onPanRight}
        >
          Pan
        </button>
        <button
          type="button"
          className="elec-hud-btn"
          data-testid="elec-zoom-fit"
          aria-label="Fit schematic"
          onClick={props.onFit}
        >
          Fit
        </button>
      </div>
      <div className="elec-stage-status" data-testid="elec-status-strip">
        <span>{props.sheet.name}</span>
        <span>
          {formatElectronicsCoord(props.snapPt.xMm, props.data.units)},{' '}
          {formatElectronicsCoord(props.snapPt.yMm, props.data.units)}
        </span>
        <span>Parts: {props.sheet.parts.length}</span>
        <span>Nets: {props.data.nets.length}</span>
        {props.activeNetName ? (
          <span className="elec-net-badge" data-testid="elec-active-net">
            Net: {props.activeNetName}
          </span>
        ) : null}
      </div>
    </>
  );
}
