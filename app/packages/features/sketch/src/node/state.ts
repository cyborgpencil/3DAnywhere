import type { ParamFieldState, PreviewGeometry, SnapResult, UnitSettings, Vec2Mm } from '@3da/core';
import { formatDimValue } from '../shared/helpers';
import type { NodeTypeOption } from './params';

export type NodeSessionState = {
  readonly pointMm: Vec2Mm | null;
  readonly lockedX: boolean;
  readonly lockedY: boolean;
  readonly nodeType: NodeTypeOption;
  readonly snap?: SnapResult | undefined;
};

export function createInitialNodeState(): NodeSessionState {
  return {
    pointMm: null,
    lockedX: false,
    lockedY: false,
    nodeType: 'sketch',
  };
}

export function applyNodePosition(
  state: NodeSessionState,
  posMm: Vec2Mm,
  snap?: SnapResult,
): NodeSessionState {
  const prev = state.pointMm;
  return {
    ...state,
    pointMm: {
      x: state.lockedX && prev ? prev.x : posMm.x,
      y: state.lockedY && prev ? prev.y : posMm.y,
    },
    snap: !state.lockedX && !state.lockedY ? snap : undefined,
  };
}

export function applyTypedNodeCoordinate(
  state: NodeSessionState,
  axis: 'x' | 'y',
  valueMm: number,
): NodeSessionState {
  const base = state.pointMm ?? { x: 0, y: 0 };
  return {
    ...state,
    pointMm: axis === 'x' ? { x: valueMm, y: base.y } : { x: base.x, y: valueMm },
    lockedX: axis === 'x' ? true : state.lockedX,
    lockedY: axis === 'y' ? true : state.lockedY,
  };
}

export function buildNodeParamValues(
  state: NodeSessionState,
): Readonly<Record<string, ParamFieldState>> {
  return {
    x: { value: state.pointMm ? state.pointMm.x : null, locked: state.lockedX },
    y: { value: state.pointMm ? state.pointMm.y : null, locked: state.lockedY },
    type: { value: state.nodeType, locked: false },
  };
}

export function buildNodePreview(
  state: NodeSessionState,
  dragPointMm: Vec2Mm | null,
  hoverPointMm: Vec2Mm | null,
  lastSnap: SnapResult | null,
  units: UnitSettings,
): PreviewGeometry | null {
  const activePos = dragPointMm ? applyNodePosition(state, dragPointMm).pointMm : state.pointMm;
  const points = [];
  const dimensions = [];
  if (activePos) {
    points.push({ id: 'node-active', positionMm: activePos, style: 'active' as const });
    dimensions.push({
      label: 'X',
      value: formatDimValue(activePos.x, units),
      unit: units.displayUnit,
      locked: state.lockedX,
      positionMm: { x: activePos.x, y: 0 },
    });
    dimensions.push({
      label: 'Y',
      value: formatDimValue(activePos.y, units),
      unit: units.displayUnit,
      locked: state.lockedY,
      positionMm: { x: 0, y: activePos.y },
    });
  } else if (hoverPointMm) {
    points.push({ id: 'node-hover', positionMm: hoverPointMm, style: 'hover' as const });
  }
  if (points.length === 0) {
    return null;
  }
  return {
    points,
    segments: [],
    dimensions,
    snap: lastSnap ?? undefined,
  };
}

export function hasPendingNodeWork(state: NodeSessionState): boolean {
  return state.pointMm !== null;
}
