import type {
  NodeId,
  ParamFieldState,
  PreviewDimension,
  PreviewGeometry,
  PreviewPoint,
  PreviewSegment,
  SnapResult,
  UnitSettings,
  Vec2Mm,
} from '@3da/core';
import {
  computeLineEndpointFromPolar,
  computeLineMetrics,
  distanceMm,
  midpointMm,
  roundCoordMm,
} from '@3da/sketch';
import { formatDimValue } from '../shared/helpers';
import type { LineTypeOption } from './params';

export type LineSessionNode = {
  readonly positionMm: Vec2Mm;
  readonly existingPointId?: NodeId | undefined;
  readonly snap?: SnapResult | undefined;
};

export type LineSessionSegment = {
  readonly startIndex: number;
  readonly endIndex: number;
  readonly lockedLengthMm: number | null;
  readonly lockedAngleDeg: number | null;
  readonly endSnap?: SnapResult | undefined;
};

export type LineSessionState = {
  readonly nodes: readonly LineSessionNode[];
  readonly segments: readonly LineSessionSegment[];
  readonly closed: boolean;
  readonly lineType: LineTypeOption;
  readonly pendingLengthMm: number | null;
  readonly pendingAngleDeg: number | null;
  readonly pendingStartX: number | null;
  readonly pendingStartY: number | null;
};

export function createInitialLineState(): LineSessionState {
  return {
    nodes: [],
    segments: [],
    closed: false,
    lineType: 'sketch',
    pendingLengthMm: null,
    pendingAngleDeg: null,
    pendingStartX: null,
    pendingStartY: null,
  };
}

export function resolveConstrainedLineTarget(
  startMm: Vec2Mm,
  rawTargetMm: Vec2Mm,
  pendingLengthMm: number | null,
  pendingAngleDeg: number | null,
): Vec2Mm {
  if (pendingLengthMm === null && pendingAngleDeg === null) {
    return rawTargetMm;
  }
  const rawMetrics = computeLineMetrics(startMm, rawTargetMm);
  const length = pendingLengthMm ?? rawMetrics.lengthMm;
  const angle = pendingAngleDeg ?? rawMetrics.angleDeg;
  if (length <= 1e-6) {
    return rawTargetMm;
  }
  return computeLineEndpointFromPolar(startMm, length, angle);
}

function closeLoopToFirstNode(
  state: LineSessionState,
  lastIndex: number,
  lastNode: LineSessionNode,
): LineSessionState {
  const firstNode = state.nodes[0];
  if (!firstNode) {
    return state;
  }
  const closingLength = roundCoordMm(distanceMm(lastNode.positionMm, firstNode.positionMm));
  if (closingLength <= 1e-6) {
    return state;
  }
  return {
    ...state,
    segments: [
      ...state.segments,
      {
        startIndex: lastIndex,
        endIndex: 0,
        lockedLengthMm: closingLength,
        lockedAngleDeg: state.pendingAngleDeg,
      },
    ],
    closed: true,
    pendingLengthMm: null,
    pendingAngleDeg: null,
  };
}

function placeFirstLineNode(
  state: LineSessionState,
  targetMm: Vec2Mm,
  snap: SnapResult,
  openEndIds: ReadonlySet<NodeId> | undefined,
): LineSessionState {
  const startPos: Vec2Mm = {
    x: state.pendingStartX ?? targetMm.x,
    y: state.pendingStartY ?? targetMm.y,
  };
  const noTypedStart = state.pendingStartX === null && state.pendingStartY === null;
  const reuseOpenEnd =
    noTypedStart &&
    snap.kind === 'point' &&
    snap.targetId !== undefined &&
    Boolean(openEndIds?.has(snap.targetId));
  return {
    ...state,
    nodes: [
      {
        positionMm: startPos,
        existingPointId: reuseOpenEnd ? snap.targetId : undefined,
        snap: noTypedStart && !reuseOpenEnd ? snap : undefined,
      },
    ],
  };
}

export function placeLinePoint(
  state: LineSessionState,
  targetMm: Vec2Mm,
  snap: SnapResult,
  openEndIds?: ReadonlySet<NodeId>,
): LineSessionState {
  if (state.closed) {
    return state;
  }
  if (state.nodes.length === 0) {
    return placeFirstLineNode(state, targetMm, snap, openEndIds);
  }

  const lastIndex = state.nodes.length - 1;
  const lastNode = state.nodes[lastIndex];
  if (!lastNode) {
    return state;
  }

  if (
    state.nodes.length >= 3 &&
    snap.kind === 'point' &&
    snap.closesLoop &&
    snap.targetId === undefined
  ) {
    return closeLoopToFirstNode(state, lastIndex, lastNode);
  }

  const isOptionBClose =
    snap.kind === 'point' && snap.targetId !== undefined && Boolean(snap.closesLoop);
  const endMm = isOptionBClose
    ? snap.positionMm
    : resolveConstrainedLineTarget(
        lastNode.positionMm,
        targetMm,
        state.pendingLengthMm,
        state.pendingAngleDeg,
      );

  if (distanceMm(lastNode.positionMm, endMm) <= 1e-6) {
    return state;
  }

  const exactLength = roundCoordMm(distanceMm(lastNode.positionMm, endMm));
  const lockedLengthMm = isOptionBClose ? exactLength : state.pendingLengthMm;
  const reuseEndOpenEnd =
    !isConstrained(state) &&
    snap.kind === 'point' &&
    snap.targetId !== undefined &&
    (isOptionBClose || Boolean(openEndIds?.has(snap.targetId)));
  const recordedSnap = !isConstrained(state) && !reuseEndOpenEnd ? snap : undefined;

  return {
    ...state,
    nodes: [
      ...state.nodes,
      {
        positionMm: endMm,
        existingPointId: reuseEndOpenEnd ? snap.targetId : undefined,
        snap: recordedSnap,
      },
    ],
    segments: [
      ...state.segments,
      {
        startIndex: lastIndex,
        endIndex: state.nodes.length,
        lockedLengthMm,
        lockedAngleDeg: state.pendingAngleDeg,
        endSnap: recordedSnap,
      },
    ],
    closed: isOptionBClose,
    pendingLengthMm: null,
    pendingAngleDeg: null,
  };
}

function isConstrained(state: LineSessionState): boolean {
  return state.pendingLengthMm !== null || state.pendingAngleDeg !== null;
}

export function applyTypedLineStart(
  state: LineSessionState,
  axis: 'x' | 'y',
  valueMm: number,
): LineSessionState {
  if (state.nodes.length === 0) {
    const nextX = axis === 'x' ? valueMm : (state.pendingStartX ?? 0);
    const nextY = axis === 'y' ? valueMm : (state.pendingStartY ?? 0);
    return {
      ...state,
      pendingStartX: axis === 'x' ? valueMm : state.pendingStartX,
      pendingStartY: axis === 'y' ? valueMm : state.pendingStartY,
      nodes: [{ positionMm: { x: nextX, y: nextY } }],
    };
  }
  const first = state.nodes[0];
  if (!first || state.segments.length > 0) {
    return state;
  }
  const updated: LineSessionNode = {
    positionMm:
      axis === 'x' ? { x: valueMm, y: first.positionMm.y } : { x: first.positionMm.x, y: valueMm },
  };
  return {
    ...state,
    pendingStartX: axis === 'x' ? valueMm : state.pendingStartX,
    pendingStartY: axis === 'y' ? valueMm : state.pendingStartY,
    nodes: [updated, ...state.nodes.slice(1)],
  };
}

export function buildLineParamValues(
  state: LineSessionState,
  liveTargetMm: Vec2Mm | null,
): Readonly<Record<string, ParamFieldState>> {
  const lastNode = state.nodes[state.nodes.length - 1];
  const lastSeg = state.segments[state.segments.length - 1];
  let lengthVal: number | null = state.pendingLengthMm;
  let angleVal: number | null = state.pendingAngleDeg;
  let lengthLocked = state.pendingLengthMm !== null;
  let angleLocked = state.pendingAngleDeg !== null;

  if (!state.closed && lastNode && liveTargetMm) {
    const resolved = resolveConstrainedLineTarget(
      lastNode.positionMm,
      liveTargetMm,
      state.pendingLengthMm,
      state.pendingAngleDeg,
    );
    const metrics = computeLineMetrics(lastNode.positionMm, resolved);
    lengthVal = state.pendingLengthMm ?? roundCoordMm(metrics.lengthMm);
    angleVal = state.pendingAngleDeg ?? roundCoordMm(metrics.angleDeg);
  } else if (state.closed && lastSeg) {
    const a = state.nodes[lastSeg.startIndex];
    const b = state.nodes[lastSeg.endIndex];
    if (a && b) {
      const metrics = computeLineMetrics(a.positionMm, b.positionMm);
      lengthVal = lastSeg.lockedLengthMm ?? roundCoordMm(metrics.lengthMm);
      angleVal = lastSeg.lockedAngleDeg ?? roundCoordMm(metrics.angleDeg);
      lengthLocked = lastSeg.lockedLengthMm !== null;
      angleLocked = lastSeg.lockedAngleDeg !== null;
    }
  }

  return {
    length: { value: lengthVal, locked: lengthLocked },
    angle: { value: angleVal, locked: angleLocked },
    startX: { value: lastNode ? lastNode.positionMm.x : state.pendingStartX, locked: false },
    startY: { value: lastNode ? lastNode.positionMm.y : state.pendingStartY, locked: false },
    type: { value: state.lineType, locked: false },
  };
}

export function buildLinePreview(
  state: LineSessionState,
  liveTargetMm: Vec2Mm | null,
  hoverMm: Vec2Mm | null,
  lastSnap: SnapResult | null,
  units: UnitSettings,
): PreviewGeometry | null {
  const points: PreviewPoint[] = state.nodes.map((node, index) => ({
    id: `line-node-${String(index)}`,
    positionMm: node.positionMm,
    style: 'active',
  }));
  const segments: PreviewSegment[] = [];
  const dimensions: PreviewDimension[] = [];
  const construction = state.lineType === 'construction';

  for (const seg of state.segments) {
    const a = state.nodes[seg.startIndex];
    const b = state.nodes[seg.endIndex];
    if (!a || !b) {
      continue;
    }
    segments.push({ startMm: a.positionMm, endMm: b.positionMm, construction });
    const len = roundCoordMm(distanceMm(a.positionMm, b.positionMm));
    dimensions.push({
      label: 'L',
      value: formatDimValue(len, units),
      unit: units.displayUnit,
      locked: seg.lockedLengthMm !== null,
      positionMm: midpointMm(a.positionMm, b.positionMm),
    });
  }

  const lastNode = state.nodes[state.nodes.length - 1];
  if (!state.closed && lastNode && liveTargetMm) {
    const endMm = resolveConstrainedLineTarget(
      lastNode.positionMm,
      liveTargetMm,
      state.pendingLengthMm,
      state.pendingAngleDeg,
    );
    segments.push({ startMm: lastNode.positionMm, endMm, construction, dashed: true });
    points.push({ id: 'line-live', positionMm: endMm, style: 'snap' });
    const metrics = computeLineMetrics(lastNode.positionMm, endMm);
    dimensions.push({
      label: 'L',
      value: formatDimValue(metrics.lengthMm, units),
      unit: units.displayUnit,
      locked: state.pendingLengthMm !== null,
      positionMm: midpointMm(lastNode.positionMm, endMm),
    });
  } else if (state.nodes.length === 0 && hoverMm) {
    points.push({ id: 'line-hover', positionMm: hoverMm, style: 'hover' });
  }

  if (points.length === 0 && segments.length === 0) {
    return null;
  }

  const closedPolygonMm =
    state.closed && state.nodes.length >= 3 ? state.nodes.map((n) => n.positionMm) : undefined;

  return {
    points,
    segments,
    dimensions,
    snap: lastSnap ?? undefined,
    closedPolygonMm,
  };
}

export function hasPendingLineWork(state: LineSessionState): boolean {
  return state.nodes.length > 0;
}
