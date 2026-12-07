import type {
  ParamFieldState,
  PreviewArc,
  PreviewCircle,
  PreviewGeometry,
  PreviewPoint,
  PreviewSegment,
  Vec2Mm,
} from '@3da/core';
import type { TrimCandidate, TrimCleanUp, TrimMode } from '@3da/sketch';
import type { TrimRemoveOption } from './params';

export type TrimSessionState = {
  mode: TrimMode;
  remove: TrimRemoveOption;
  cleanUp: TrimCleanUp;
  shiftExtendActive: boolean;
  hoverCandidate: TrimCandidate | null;
  dragPointerPathMm: Vec2Mm[];
  dragPreviewSegments: PreviewSegment[];
  dragPreviewCircles: PreviewCircle[];
  dragPreviewArcs: PreviewArc[];
  dragPreviewPoints: PreviewPoint[];
  dragPieceCount: number;
};

export function createInitialTrimState(): TrimSessionState {
  return {
    mode: 'trim',
    remove: 'one-piece',
    cleanUp: 'merge-nodes',
    shiftExtendActive: false,
    hoverCandidate: null,
    dragPointerPathMm: [],
    dragPreviewSegments: [],
    dragPreviewCircles: [],
    dragPreviewArcs: [],
    dragPreviewPoints: [],
    dragPieceCount: 0,
  };
}

export function clearTrimHover(state: TrimSessionState): void {
  state.hoverCandidate = null;
  state.shiftExtendActive = false;
}

export function clearTrimDrag(state: TrimSessionState): void {
  state.dragPointerPathMm = [];
  state.dragPreviewSegments = [];
  state.dragPreviewCircles = [];
  state.dragPreviewArcs = [];
  state.dragPreviewPoints = [];
  state.dragPieceCount = 0;
}

export function buildTrimParamValues(
  state: TrimSessionState,
): Readonly<Record<string, ParamFieldState>> {
  const effectiveMode: TrimMode = state.shiftExtendActive ? 'extend' : state.mode;
  return {
    mode: { value: effectiveMode, locked: false },
    remove: { value: state.remove, locked: false },
    cleanUp: { value: state.cleanUp, locked: false },
  };
}

export function buildTrimPreview(state: TrimSessionState): PreviewGeometry | null {
  if (state.dragPieceCount > 0) {
    const noun = state.mode === 'extend' ? 'end' : 'piece';
    const suffix = state.dragPieceCount === 1 ? '' : 's';
    const verb = state.mode === 'extend' ? 'Extend' : 'Remove';
    return {
      points: state.dragPreviewPoints,
      segments: state.dragPreviewSegments,
      circles: state.dragPreviewCircles,
      arcs: state.dragPreviewArcs,
      label: `${verb} ${String(state.dragPieceCount)} ${noun}${suffix}`,
    };
  }
  const cand = state.hoverCandidate;
  if (!cand) return null;
  return {
    points: cand.previewPoints,
    segments: cand.previewSegments,
    circles: cand.previewCircles,
    arcs: cand.previewArcs,
    label: cand.statusLabel,
  };
}
