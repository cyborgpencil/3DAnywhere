import { mmToDisplay, precisionToDecimals, type UnitSettings, type Vec3Mm } from '@3da/core';
import {
  GIZMO_PLANE_SPECS,
  type GizmoAxis,
  type GizmoHandleId,
  type GizmoModifiers,
  type GizmoScreenLayout,
  type GizmoSnapMode,
} from '@3da/render';
import type { MoveAxisLabelOverlay, MoveGizmoHandleAnchors, MoveReadoutOverlay } from '@3da/ui';

export function axisForHandle(handle: GizmoHandleId | null): GizmoAxis | null {
  if (handle === 'axis-x' || handle === 'plane-xy') return 'x';
  if (handle === 'axis-y' || handle === 'plane-yz') return 'y';
  if (handle === 'axis-z' || handle === 'plane-zx') return 'z';
  return null;
}

export function primaryAxisFromDelta(
  handle: GizmoHandleId | null,
  deltaMm: Vec3Mm,
): GizmoAxis | null {
  const fromHandle = axisForHandle(handle);
  if (fromHandle) return fromHandle;
  if (Math.abs(deltaMm.x) > 1e-6) return 'x';
  if (Math.abs(deltaMm.y) > 1e-6) return 'y';
  if (Math.abs(deltaMm.z) > 1e-6) return 'z';
  return null;
}

function formatSignedValue(valueMm: number, units: UnitSettings): string {
  const display = mmToDisplay(valueMm, units.displayUnit);
  const decimals = precisionToDecimals(units.precision);
  const sign = display < -1e-9 ? '−' : '+';
  return `${sign}${Math.abs(display).toFixed(decimals)}`;
}

function formatSnapStepLabel(stepMm: number, units: UnitSettings): string {
  const val = mmToDisplay(stepMm, units.displayUnit);
  const text = Number.isInteger(val) ? String(val) : val.toFixed(1);
  return `snap ${text} ${units.displayUnit}`;
}

export function buildGizmoLabels(
  layout: GizmoScreenLayout,
  hoveredHandle: GizmoHandleId | null,
  activeHandle: GizmoHandleId | null,
): readonly MoveAxisLabelOverlay[] {
  const lit = (id: GizmoHandleId): boolean =>
    activeHandle === id || (activeHandle === null && hoveredHandle === id);
  return [
    {
      axis: 'x',
      x: layout.xLabel.x,
      y: layout.xLabel.y,
      visible: layout.xLabel.visible,
      highlighted: lit('axis-x'),
    },
    {
      axis: 'y',
      x: layout.yLabel.x,
      y: layout.yLabel.y,
      visible: layout.yLabel.visible,
      highlighted: lit('axis-y'),
    },
    {
      axis: 'z',
      x: layout.zLabel.x,
      y: layout.zLabel.y,
      visible: layout.zLabel.visible,
      highlighted: lit('axis-z'),
    },
  ];
}

export function buildGizmoAnchors(layout: GizmoScreenLayout): MoveGizmoHandleAnchors {
  return {
    centerX: layout.center.x,
    centerY: layout.center.y,
    xTipX: layout.xTip.x,
    xTipY: layout.xTip.y,
    yTipX: layout.yTip.x,
    yTipY: layout.yTip.y,
    zTipX: layout.zTip.x,
    zTipY: layout.zTip.y,
    planeXyX: layout.planeXY.x,
    planeXyY: layout.planeXY.y,
  };
}

function formatPlaneValueText(
  plane: 'xy' | 'yz' | 'zx',
  deltaMm: Vec3Mm,
  units: UnitSettings,
  typedAxis: GizmoAxis | null,
  typedBuffer: string | null,
): string {
  const spec = GIZMO_PLANE_SPECS[plane];
  const fmt = (axis: GizmoAxis): string => {
    if (typedAxis === axis && typedBuffer !== null && typedBuffer.length > 0) {
      const prefix = typedBuffer.startsWith('-') ? '' : '+';
      return `${axis.toUpperCase()} ${prefix}${typedBuffer}`;
    }
    return `${axis.toUpperCase()} ${formatSignedValue(deltaMm[axis], units)}`;
  };
  return `${fmt(spec.axisA)} · ${fmt(spec.axisB)} ${units.displayUnit}`;
}

function resolveReadoutValue(args: {
  readonly handle: GizmoHandleId | null;
  readonly deltaMm: Vec3Mm;
  readonly units: UnitSettings;
  readonly typedAxis: GizmoAxis | null;
  readonly typedBuffer: string | null;
}): { readonly badge: string; readonly valueText: string } {
  const { handle, deltaMm, units, typedAxis, typedBuffer } = args;
  if (handle === 'plane-xy' || handle === 'plane-yz' || handle === 'plane-zx') {
    const plane = handle.slice('plane-'.length) as 'xy' | 'yz' | 'zx';
    return {
      badge: plane.toUpperCase(),
      valueText: formatPlaneValueText(plane, deltaMm, units, typedAxis, typedBuffer),
    };
  }
  if (handle === 'axis-x' || handle === 'axis-y' || handle === 'axis-z') {
    const axis = handle.slice('axis-'.length) as GizmoAxis;
    const val =
      typedAxis === axis && typedBuffer !== null && typedBuffer.length > 0
        ? `${typedBuffer.startsWith('-') ? '' : '+'}${typedBuffer} ${units.displayUnit}`
        : `${formatSignedValue(deltaMm[axis], units)} ${units.displayUnit}`;
    return { badge: axis.toUpperCase(), valueText: val };
  }
  const nonZeroAxes = (['x', 'y', 'z'] as const).filter((a) => Math.abs(deltaMm[a]) > 1e-6);
  if (nonZeroAxes.length === 1 && nonZeroAxes[0]) {
    const a = nonZeroAxes[0];
    return {
      badge: a.toUpperCase(),
      valueText: `${formatSignedValue(deltaMm[a], units)} ${units.displayUnit}`,
    };
  }
  if (nonZeroAxes.length === 2 && nonZeroAxes[0] && nonZeroAxes[1]) {
    const pair = `${nonZeroAxes[0]}${nonZeroAxes[1]}`;
    const plane = pair === 'xy' ? 'xy' : pair === 'yz' ? 'yz' : 'zx';
    return {
      badge: plane.toUpperCase(),
      valueText: formatPlaneValueText(plane, deltaMm, units, typedAxis, typedBuffer),
    };
  }
  return {
    badge: 'Free',
    valueText: `X ${formatSignedValue(deltaMm.x, units)} · Y ${formatSignedValue(deltaMm.y, units)} · Z ${formatSignedValue(deltaMm.z, units)} ${units.displayUnit}`,
  };
}

/** Builds the live delta readout chip overlay when dragging or when a non-zero delta is active. */
export function buildMoveReadout(args: {
  readonly activeHandle: GizmoHandleId | null;
  readonly lastActiveHandle: GizmoHandleId | null;
  readonly deltaMm: Vec3Mm;
  readonly units: UnitSettings;
  readonly snapMode: GizmoSnapMode;
  readonly snapStepMm: number | null;
  readonly modifiers: GizmoModifiers;
  readonly typedAxis: GizmoAxis | null;
  readonly typedBuffer: string | null;
  readonly pointerPx: { readonly x: number; readonly y: number } | null;
  readonly layout: GizmoScreenLayout;
}): MoveReadoutOverlay | null {
  const hasDelta = Math.hypot(args.deltaMm.x, args.deltaMm.y, args.deltaMm.z) > 1e-6;
  const isDragging = args.activeHandle !== null;
  if (!isDragging && !hasDelta && args.typedBuffer === null) {
    return null;
  }
  const handle = args.activeHandle ?? args.lastActiveHandle;
  const { badge, valueText } = resolveReadoutValue({
    handle,
    deltaMm: args.deltaMm,
    units: args.units,
    typedAxis: args.typedAxis,
    typedBuffer: args.typedBuffer,
  });
  const anchorX = args.pointerPx ? args.pointerPx.x + 18 : args.layout.center.x + 28;
  const anchorY = args.pointerPx ? args.pointerPx.y + 18 : args.layout.center.y + 44;

  let snapText: string | undefined;
  let ctrlHintText: string | undefined;
  if (isDragging && args.typedBuffer === null) {
    if (args.snapStepMm !== null) {
      snapText = formatSnapStepLabel(args.snapStepMm, args.units);
      if (!args.modifiers.ctrl && !args.modifiers.shift) {
        ctrlHintText = 'off';
      }
    } else {
      snapText = 'free';
      if (args.snapMode === 'off' && !args.modifiers.ctrl) {
        ctrlHintText = 'snap';
      }
    }
  }
  return { x: anchorX, y: anchorY, badge, valueText, snapText, ctrlHintText };
}
