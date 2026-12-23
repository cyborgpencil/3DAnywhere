import type { ReactElement } from 'react';
import type { ElectronicsPointMm, ElectronicsProjectData, SchematicSheet } from '@3da/core';
import type { ErcFinding } from '../model/ercEngine';
import type { SchematicSelection } from '../model/schematicOps';
import { addSchematicSheet, defaultTitleBlock, setActiveSheet } from '../model/sheetOps';
import { formatElectronicsCoord } from '../model/units';
import { SchematicHierarchyLayer } from './SchematicHierarchyLayer';

export function SchematicFrameAndTitleBlock(props: {
  readonly data: ElectronicsProjectData;
  readonly sheet: SchematicSheet;
}): ReactElement | null {
  const { data, sheet } = props;
  const tb = sheet.titleBlock ?? defaultTitleBlock(sheet.name);
  if (!tb.frameVisible) return null;
  const w = sheet.widthMm;
  const h = sheet.heightMm;
  const boxW = 68;
  const boxH = 22;
  const bx = w - boxW - 2;
  const by = h - boxH - 2;
  return (
    <g data-testid="elec-titleblock-svg" pointerEvents="none">
      <rect
        x={0}
        y={0}
        width={w}
        height={h}
        fill="none"
        stroke="#36424d"
        strokeWidth={0.55}
        strokeDasharray="2.5 1.8"
      />
      <rect
        x={bx}
        y={by}
        width={boxW}
        height={boxH}
        fill="#14191f"
        stroke="#455461"
        strokeWidth={0.45}
      />
      <text x={bx + 2.5} y={by + 5.8} fontSize={2.8} fontWeight={700} fill="#d7e1e9">
        {tb.title || sheet.name}
      </text>
      <text x={bx + 2.5} y={by + 11.2} fontSize={2.1} fill="#9fb0bf">
        Rev {tb.revision} · {tb.paperSize} · Sheet {sheet.index + 1}/{data.sheets.length}
      </text>
      <text x={bx + 2.5} y={by + 16.5} fontSize={1.9} fill="#8292a0">
        {tb.author ? `${tb.author} · ` : ''}
        {tb.date}
      </text>
    </g>
  );
}

function SchematicBusLayer(props: {
  readonly sheet: SchematicSheet;
  readonly isBusTool: boolean;
  readonly busPreview: readonly {
    readonly x1Mm: number;
    readonly y1Mm: number;
    readonly x2Mm: number;
    readonly y2Mm: number;
  }[];
}): ReactElement {
  return (
    <>
      {(props.sheet.buses ?? []).map((bus) => (
        <g key={bus.id} data-testid={`elec-bus-${bus.id}`}>
          <line
            x1={bus.x1Mm}
            y1={bus.y1Mm}
            x2={bus.x2Mm}
            y2={bus.y2Mm}
            stroke="#4ea8de"
            strokeWidth={1.25}
            strokeLinecap="round"
          />
          <text
            x={(bus.x1Mm + bus.x2Mm) / 2}
            y={Math.min(bus.y1Mm, bus.y2Mm) - 1.6}
            fontSize={2.2}
            fontWeight={700}
            textAnchor="middle"
            fill="#8fd3ff"
          >
            {bus.name}
          </text>
        </g>
      ))}
      {props.isBusTool
        ? props.busPreview.map((seg, i) => (
            <line
              key={i}
              x1={seg.x1Mm}
              y1={seg.y1Mm}
              x2={seg.x2Mm}
              y2={seg.y2Mm}
              stroke="#4ea8de"
              strokeWidth={1.1}
              strokeDasharray="1.8 1.2"
            />
          ))
        : null}
    </>
  );
}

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
  readonly ercFocus: ErcFinding | null;
}): ReactElement {
  const { sheet, highlightedNetId, pinSnapPoint, ercFocus } = props;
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
      {ercFocus && ercFocus.sheetId === sheet.id ? (
        <circle
          data-testid="elec-erc-focus"
          cx={ercFocus.xMm}
          cy={ercFocus.yMm}
          r={4.2}
          fill="rgba(255, 107, 107, 0.14)"
          stroke={ercFocus.severity === 'error' ? '#ff6b6b' : '#ff9f1c'}
          strokeWidth={0.65}
          strokeDasharray="1.6 1.0"
        />
      ) : null}
    </>
  );
}

export function SchematicWireAndLabelLayers(props: {
  readonly sheet: SchematicSheet;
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
}): ReactElement {
  return (
    <>
      <SchematicBusLayer
        sheet={props.sheet}
        isBusTool={props.isBusTool}
        busPreview={props.wirePreview}
      />
      <SchematicWireLayer
        sheet={props.sheet}
        selection={props.selection}
        highlightedNetId={props.highlightedNetId}
        wirePreview={props.isBusTool ? [] : props.wirePreview}
      />
      <SchematicLabelAndNcLayer
        sheet={props.sheet}
        highlightedNetId={props.highlightedNetId}
        pinSnapPoint={props.pinSnapPoint}
        ercFocus={props.ercFocus}
      />
      <SchematicHierarchyLayer sheet={props.sheet} />
    </>
  );
}

export function SchematicSheetBar(props: {
  readonly data: ElectronicsProjectData;
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
}): ReactElement {
  return (
    <div
      className="elec-sheet-bar"
      data-testid="elec-sheet-bar"
      role="tablist"
      aria-label="Sheets"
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
      {props.data.sheets.map((s) => {
        const active = s.id === props.data.activeSheetId;
        return (
          <button
            key={s.id}
            type="button"
            role="tab"
            aria-selected={active}
            data-testid={`elec-sheet-tab-${String(s.index + 1)}`}
            className={`elec-hud-btn${active ? ' elec-btn--on' : ''}`}
            onClick={() => {
              props.onCommit(setActiveSheet(props.data, s.id), `Switch to ${s.name}`);
            }}
          >
            {s.name}
          </button>
        );
      })}
      <button
        type="button"
        data-testid="elec-sheet-bar-add"
        className="elec-hud-btn"
        aria-label="Add schematic sheet"
        onClick={() => {
          props.onCommit(addSchematicSheet(props.data).data, 'Add sheet');
        }}
      >
        + Sheet
      </button>
    </div>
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
