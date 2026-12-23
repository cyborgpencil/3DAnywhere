import type { ReactElement } from 'react';
import type { SchematicPartInstance } from '@3da/core';
import {
  resolvePartActiveSymbol,
  type ElectronicsLibraryPart,
  type SymbolGraphic,
  type SymbolPin,
} from '../library';
import { worldToScreen, type SchematicViewportState } from './schematicViewport';

function renderGraphic(g: SymbolGraphic, idx: number, stroke: string): ReactElement {
  if (g.kind === 'rect') {
    return (
      <rect
        key={idx}
        x={g.xMm}
        y={g.yMm}
        width={g.wMm}
        height={g.hMm}
        fill={g.fill ? stroke : 'rgba(22, 26, 30, 0.9)'}
        stroke={stroke}
        strokeWidth={0.45}
      />
    );
  }
  if (g.kind === 'line') {
    return (
      <line
        key={idx}
        x1={g.x1Mm}
        y1={g.y1Mm}
        x2={g.x2Mm}
        y2={g.y2Mm}
        stroke={stroke}
        strokeWidth={0.45}
        strokeLinecap="round"
      />
    );
  }
  if (g.kind === 'circle') {
    return (
      <circle
        key={idx}
        cx={g.cxMm}
        cy={g.cyMm}
        r={g.rMm}
        fill={g.fill ? stroke : 'none'}
        stroke={stroke}
        strokeWidth={0.45}
      />
    );
  }
  const pts = g.points.map((p) => `${String(p.xMm)},${String(p.yMm)}`).join(' ');
  return g.closed ? (
    <polygon
      key={idx}
      points={pts}
      fill={g.fill ? stroke : 'none'}
      stroke={stroke}
      strokeWidth={0.45}
    />
  ) : (
    <polyline key={idx} points={pts} fill="none" stroke={stroke} strokeWidth={0.45} />
  );
}

function PinMarker(props: { readonly pin: SymbolPin; readonly stroke: string }): ReactElement {
  const { pin, stroke } = props;
  const tx = pin.xMm < 0 ? pin.xMm + 3.2 : pin.xMm > 0 ? pin.xMm - 3.2 : pin.xMm;
  const ty =
    pin.xMm === 0 && pin.yMm > 0
      ? pin.yMm - 3.6
      : pin.xMm === 0 && pin.yMm < 0
        ? pin.yMm + 4.0
        : pin.yMm + 0.7;
  const anchor = pin.xMm < 0 ? 'start' : pin.xMm > 0 ? 'end' : 'middle';
  return (
    <g>
      <circle cx={pin.xMm} cy={pin.yMm} r={0.55} fill={stroke} />
      {pin.showName ? (
        <text x={tx} y={ty} fontSize={1.7} textAnchor={anchor} fill="#b8c3cc">
          {pin.name}
        </text>
      ) : null}
      {pin.showNumber ? (
        <text x={pin.xMm + 1.2} y={pin.yMm - 0.6} fontSize={1.4} fill="#8a96a3">
          {pin.number}
        </text>
      ) : null}
    </g>
  );
}

function PartLabels(props: {
  readonly part: SchematicPartInstance;
  readonly sym: ReturnType<typeof resolvePartActiveSymbol>;
  readonly libPart: ElectronicsLibraryPart;
  readonly stroke: string;
  readonly displayValue: string;
  readonly dnp: boolean;
}): ReactElement {
  const { part, sym, libPart, stroke, displayValue, dnp } = props;
  const isPower = Boolean(part.powerSymbol || libPart.powerSymbol);
  const rad = (part.rotationDeg * Math.PI) / 180;
  const sinR = Math.sin(rad);
  const cosR = Math.cos(rad);
  const sx = part.mirrored ? -1 : 1;
  const isVertical = part.rotationDeg === 90 || part.rotationDeg === 270;
  const halfH = (isVertical ? sym.bodyWidthMm : sym.bodyHeightMm) / 2;
  const pinYs = sym.pins.map((p) => p.xMm * sx * sinR + p.yMm * cosR);
  const minBoundY = Math.min(-halfH, ...pinYs);
  const maxBoundY = Math.max(halfH, ...pinYs);
  const labelY = isPower ? (libPart.netOverride === 'GND' ? 6.8 : -4.8) : minBoundY - 1.8;
  const refLabel = sym.gateDef ? `${part.refDes}${sym.gateDef.suffix}` : part.refDes;
  if (isPower) {
    return (
      <text
        x={part.xMm}
        y={part.yMm + labelY}
        fontSize={2.3}
        fontWeight={700}
        textAnchor="middle"
        fill={stroke}
      >
        {displayValue}
      </text>
    );
  }
  return (
    <>
      <text
        x={part.xMm}
        y={part.yMm + labelY}
        fontSize={2.3}
        fontWeight={700}
        textAnchor="middle"
        fill={stroke}
      >
        {refLabel}
      </text>
      <text
        x={part.xMm}
        y={part.yMm + maxBoundY + 3.0}
        fontSize={2.0}
        textAnchor="middle"
        fill={dnp ? '#ff9f1c' : '#9fb0bf'}
      >
        {dnp ? `${displayValue} [DNP]` : displayValue}
      </text>
    </>
  );
}

export type SchematicPartSvgProps = {
  readonly part: SchematicPartInstance;
  readonly libPart: ElectronicsLibraryPart;
  readonly view: SchematicViewportState;
  readonly selected: boolean;
  readonly ghost?: boolean | undefined;
  readonly displayValue?: string | undefined;
  readonly dnp?: boolean | undefined;
  readonly onPointerDown?:
    ((partId: string, e: React.PointerEvent<SVGGElement>) => void) | undefined;
};

/** Renders one clean-room schematic symbol with pins, RefDes, gate suffix, Value, and DNP badge. */
export function SchematicPartSvg(props: SchematicPartSvgProps): ReactElement {
  const { part, libPart, view, selected, ghost } = props;
  const sym = resolvePartActiveSymbol(part, libPart);
  const stroke = ghost ? '#2ec4c6' : selected ? '#ff9f1c' : props.dnp ? '#b8864b' : '#e4eaee';
  const screen = worldToScreen(part.xMm, part.yMm, view);
  const scaleX = part.mirrored ? -1 : 1;
  const transform = `translate(${String(part.xMm)} ${String(part.yMm)}) rotate(${String(part.rotationDeg)}) scale(${String(scaleX)} 1)`;
  const displayValue = props.displayValue ?? part.value;
  return (
    <g
      data-testid={ghost ? 'elec-part-ghost' : `elec-part-${part.refDes}`}
      data-part-id={ghost ? undefined : part.id}
      data-refdes={part.refDes}
      data-gate={sym.gateDef?.id}
      data-dnp={props.dnp ? 'true' : undefined}
      data-world-x={part.xMm.toFixed(2)}
      data-world-y={part.yMm.toFixed(2)}
      data-screen-x={screen.x.toFixed(1)}
      data-screen-y={screen.y.toFixed(1)}
      opacity={ghost ? 0.65 : props.dnp ? 0.72 : 1}
      className={ghost ? 'elec-part-ghost' : 'elec-part'}
      onPointerDown={
        ghost || !props.onPointerDown
          ? undefined
          : (e) => {
              props.onPointerDown?.(part.id, e);
            }
      }
    >
      <g transform={transform}>
        {selected && !ghost ? (
          <rect
            x={-sym.bodyWidthMm / 2 - 1.2}
            y={-sym.bodyHeightMm / 2 - 1.2}
            width={sym.bodyWidthMm + 2.4}
            height={sym.bodyHeightMm + 2.4}
            rx={1}
            fill="rgba(255, 159, 28, 0.12)"
            stroke="#ff9f1c"
            strokeWidth={0.3}
            strokeDasharray="1.2 0.8"
          />
        ) : null}
        {sym.graphics.map((g, idx) => renderGraphic(g, idx, stroke))}
        {sym.pins.map((pin) => (
          <PinMarker
            key={`${pin.number}-${String(pin.xMm)}-${String(pin.yMm)}`}
            pin={pin}
            stroke={stroke}
          />
        ))}
      </g>
      <PartLabels
        part={part}
        sym={sym}
        libPart={libPart}
        stroke={stroke}
        displayValue={displayValue}
        dnp={Boolean(props.dnp)}
      />
    </g>
  );
}
