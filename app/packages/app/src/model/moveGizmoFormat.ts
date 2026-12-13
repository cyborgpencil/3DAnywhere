import {
  isIdentityScale,
  mmToDisplay,
  precisionToDecimals,
  type UnitSettings,
  type Vec3,
  type Vec3Mm,
} from '@3da/core';
import {
  GIZMO_PLANE_SPECS,
  isRotationHandle,
  isScaleHandle,
  rotationAxisKey,
  scaleAxisKey,
  type GizmoAxis,
  type GizmoHandleId,
  type GizmoMode,
  type GizmoModifiers,
  type GizmoScreenLayout,
  type GizmoSnapMode,
} from '@3da/render';
import type { MoveAxisLabelOverlay, MoveGizmoHandleAnchors, MoveReadoutOverlay } from '@3da/ui';
import { axisForHandle, primaryAxisFromDelta } from './moveGizmoAxis';

export { axisForHandle, primaryAxisFromDelta };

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
  mode: GizmoMode = 'move',
): readonly MoveAxisLabelOverlay[] {
  if (mode === 'rotate') return [];
  const lit = (axis: GizmoAxis): boolean => {
    const id = mode === 'scale' ? (`scale-${axis}` as const) : (`axis-${axis}` as const);
    return activeHandle === id || (activeHandle === null && hoveredHandle === id);
  };
  return [
    {
      axis: 'x',
      x: layout.xLabel.x,
      y: layout.xLabel.y,
      visible: layout.xLabel.visible,
      highlighted: lit('x'),
    },
    {
      axis: 'y',
      x: layout.yLabel.x,
      y: layout.yLabel.y,
      visible: layout.yLabel.visible,
      highlighted: lit('y'),
    },
    {
      axis: 'z',
      x: layout.zLabel.x,
      y: layout.zLabel.y,
      visible: layout.zLabel.visible,
      highlighted: lit('z'),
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
    rotXX: layout.rotX.x,
    rotXY: layout.rotX.y,
    rotYX: layout.rotY.x,
    rotYY: layout.rotY.y,
    rotZX: layout.rotZ.x,
    rotZY: layout.rotZ.y,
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

function formatSignedDeg(deg: number): string {
  const sign = deg < -1e-6 ? '−' : '+';
  return `${sign}${Math.abs(deg).toFixed(1)}°`;
}

function resolveScaleReadoutValue(args: {
  readonly handle: GizmoHandleId | null;
  readonly scale: Vec3;
  readonly typedAxis: GizmoAxis | null;
  readonly typedBuffer: string | null;
}): { readonly badge: string; readonly valueText: string } {
  const axis = scaleAxisKey(args.handle);
  if (axis) {
    const val =
      args.typedAxis === axis && args.typedBuffer !== null && args.typedBuffer.length > 0
        ? `${args.typedBuffer}×`
        : `${args.scale[axis].toFixed(2)}×`;
    return { badge: `S${axis.toUpperCase()}`, valueText: val };
  }
  return {
    badge: 'Scale',
    valueText: `${args.scale.x.toFixed(2)}× · ${args.scale.y.toFixed(2)}× · ${args.scale.z.toFixed(2)}×`,
  };
}

function resolveReadoutValue(args: {
  readonly handle: GizmoHandleId | null;
  readonly deltaMm: Vec3Mm;
  readonly rotationDeg?: Vec3 | undefined;
  readonly scale?: Vec3 | undefined;
  readonly units: UnitSettings;
  readonly typedAxis: GizmoAxis | null;
  readonly typedBuffer: string | null;
}): { readonly badge: string; readonly valueText: string } {
  const { handle, deltaMm, rotationDeg, scale, units, typedAxis, typedBuffer } = args;
  if (isScaleHandle(handle) || (scale && !isIdentityScale(scale) && handle === null)) {
    return resolveScaleReadoutValue({
      handle,
      scale: scale ?? { x: 1, y: 1, z: 1 },
      typedAxis,
      typedBuffer,
    });
  }
  const rotAxis = rotationAxisKey(handle);
  if (rotAxis) {
    const val =
      typedAxis === rotAxis && typedBuffer !== null && typedBuffer.length > 0
        ? `${typedBuffer.startsWith('-') ? '' : '+'}${typedBuffer}°`
        : formatSignedDeg(rotationDeg?.[rotAxis] ?? 0);
    return { badge: `R${rotAxis.toUpperCase()}`, valueText: val };
  }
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
  const nonZeroRotAxes = rotationDeg
    ? (['x', 'y', 'z'] as const).filter((a) => Math.abs(rotationDeg[a]) > 1e-4)
    : [];
  if (nonZeroAxes.length === 0 && nonZeroRotAxes.length === 1 && nonZeroRotAxes[0] && rotationDeg) {
    const a = nonZeroRotAxes[0];
    return { badge: `R${a.toUpperCase()}`, valueText: formatSignedDeg(rotationDeg[a]) };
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
  readonly rotationDeg?: Vec3 | undefined;
  readonly scale?: Vec3 | undefined;
  readonly units: UnitSettings;
  readonly snapMode: GizmoSnapMode;
  readonly snapStepMm: number | null;
  readonly snapDeg?: number | null | undefined;
  readonly snapScaleStep?: number | null | undefined;
  readonly modifiers: GizmoModifiers;
  readonly typedAxis: GizmoAxis | null;
  readonly typedBuffer: string | null;
  readonly pointerPx: { readonly x: number; readonly y: number } | null;
  readonly layout: GizmoScreenLayout;
}): MoveReadoutOverlay | null {
  const hasDelta = Math.hypot(args.deltaMm.x, args.deltaMm.y, args.deltaMm.z) > 1e-6;
  const hasRotation =
    args.rotationDeg !== undefined &&
    Math.hypot(args.rotationDeg.x, args.rotationDeg.y, args.rotationDeg.z) > 1e-4;
  const hasScale = args.scale !== undefined && !isIdentityScale(args.scale);
  const isDragging = args.activeHandle !== null;
  if (!isDragging && !hasDelta && !hasRotation && !hasScale && args.typedBuffer === null) {
    return null;
  }
  const handle = args.activeHandle ?? args.lastActiveHandle;
  const { badge, valueText } = resolveReadoutValue({
    handle,
    deltaMm: args.deltaMm,
    rotationDeg: args.rotationDeg,
    scale: args.scale,
    units: args.units,
    typedAxis: args.typedAxis,
    typedBuffer: args.typedBuffer,
  });
  const anchorX = args.pointerPx ? args.pointerPx.x + 18 : args.layout.center.x + 28;
  const anchorY = args.pointerPx ? args.pointerPx.y + 26 : args.layout.center.y + 44;

  let snapText: string | undefined;
  let ctrlHintText: string | undefined;
  if (isDragging && args.typedBuffer === null) {
    if (isScaleHandle(handle)) {
      if (args.snapScaleStep !== undefined && args.snapScaleStep !== null) {
        snapText = `snap ${String(args.snapScaleStep)}×`;
        if (!args.modifiers.ctrl && !args.modifiers.shift) ctrlHintText = 'off';
      } else {
        snapText = 'free';
        if (args.snapMode === 'off' && !args.modifiers.ctrl) ctrlHintText = 'snap';
      }
    } else if (isRotationHandle(handle)) {
      if (args.snapDeg !== undefined && args.snapDeg !== null) {
        snapText = `snap ${String(args.snapDeg)}°`;
        if (!args.modifiers.ctrl && !args.modifiers.shift) ctrlHintText = 'off';
      } else {
        snapText = 'free';
        if (args.snapMode === 'off' && !args.modifiers.ctrl) ctrlHintText = 'snap';
      }
    } else if (args.snapStepMm !== null) {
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
