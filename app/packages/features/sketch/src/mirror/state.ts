import {
  isReferenceEntity,
  type NodeId,
  type ParamFieldState,
  type PreviewGeometry,
  type PreviewSegment,
  type SketchEntity,
  type SketchNode,
} from '@3da/core';
import { getEntityDisplayName, planSketchMirror, resolveSketchMirrorAxis } from '@3da/sketch';
import type { MirrorAxisKind, MirrorKindOption, MirrorPickStep, MirrorYesNoOption } from './params';

export type MirrorSessionState = {
  readonly selectedEntityIds: readonly NodeId[];
  readonly mirrorLineId: NodeId | null;
  readonly pickStep: MirrorPickStep;
  readonly axisKind: MirrorAxisKind;
  readonly keepOriginal: MirrorYesNoOption;
  readonly keepSymmetric: MirrorYesNoOption;
  readonly kind: MirrorKindOption;
};

export function createInitialMirrorState(
  sketch: SketchNode | null,
  preselectedEntityIds: readonly NodeId[] = [],
): MirrorSessionState {
  const validPreselected = sketch
    ? preselectedEntityIds.filter((id) => {
        const ent = sketch.entities[id];
        return ent !== undefined && !isReferenceEntity(ent);
      })
    : [];
  const unique = [...new Set(validPreselected)];
  return {
    selectedEntityIds: unique,
    mirrorLineId: null,
    pickStep: unique.length > 0 ? 'axis' : 'shapes',
    axisKind: 'line',
    keepOriginal: 'yes',
    keepSymmetric: 'yes',
    kind: 'sketch',
  };
}

export function toggleMirrorShapePick(
  sketch: SketchNode | null,
  state: MirrorSessionState,
  entityId: NodeId,
): MirrorSessionState {
  if (!sketch) return state;
  const ent = sketch.entities[entityId];
  if (!ent || isReferenceEntity(ent)) return state;
  if (state.axisKind === 'line' && state.mirrorLineId === entityId) return state;
  const exists = state.selectedEntityIds.includes(entityId);
  const nextIds = exists
    ? state.selectedEntityIds.filter((id) => id !== entityId)
    : [...state.selectedEntityIds, entityId];
  return { ...state, selectedEntityIds: nextIds };
}

export function pickMirrorLineEntity(
  sketch: SketchNode | null,
  state: MirrorSessionState,
  entityId: NodeId,
): MirrorSessionState {
  if (!sketch) return state;
  const ent = sketch.entities[entityId];
  if (ent?.kind !== 'line') return state;
  return {
    ...state,
    axisKind: 'line',
    mirrorLineId: entityId,
    selectedEntityIds: state.selectedEntityIds.filter((id) => id !== entityId),
  };
}

export function formatMirrorSelectionSummary(
  sketch: SketchNode | null,
  selectedEntityIds: readonly NodeId[],
): string {
  if (!sketch || selectedEntityIds.length === 0) return '—';
  const valid = selectedEntityIds
    .map((id) => sketch.entities[id])
    .filter((e): e is SketchEntity => e !== undefined && !isReferenceEntity(e));
  if (valid.length === 0) return '—';
  const count = valid.length;
  const firstKind = valid[0]?.kind;
  const allSameKind = valid.every((e) => e.kind === firstKind);
  if (allSameKind && firstKind) {
    const noun = firstKind === 'point' ? 'node' : firstKind;
    return `${String(count)} ${count === 1 ? noun : `${noun}s`}`;
  }
  return `${String(count)} ${count === 1 ? 'shape' : 'shapes'}`;
}

export function formatMirrorAxisLabel(
  sketch: SketchNode | null,
  state: MirrorSessionState,
): string {
  if (state.axisKind === 'x') return 'X axis';
  if (state.axisKind === 'y') return 'Y axis';
  if (!state.mirrorLineId || !sketch?.entities[state.mirrorLineId]) return '—';
  return getEntityDisplayName(sketch, state.mirrorLineId);
}

export function isMirrorReady(sketch: SketchNode | null, state: MirrorSessionState): boolean {
  if (!sketch) return false;
  const axis = resolveSketchMirrorAxis(sketch, state.axisKind, state.mirrorLineId);
  if (!axis) return false;
  const axisLineId = axis.kind === 'line' ? axis.lineId : null;
  return state.selectedEntityIds.some((id) => {
    if (id === axisLineId) return false;
    const ent = sketch.entities[id];
    return ent !== undefined && !isReferenceEntity(ent);
  });
}

export function buildMirrorParamValues(
  sketch: SketchNode | null,
  state: MirrorSessionState,
): Readonly<Record<string, ParamFieldState>> {
  return {
    pickStep: { value: state.pickStep, locked: false },
    axisKind: { value: state.axisKind, locked: false },
    keepOriginal: { value: state.keepOriginal, locked: false },
    keepSymmetric: { value: state.keepSymmetric, locked: false },
    kind: { value: state.kind, locked: false },
    mirrorLineLabel: { value: formatMirrorAxisLabel(sketch, state), locked: false },
    selectedSummary: {
      value: formatMirrorSelectionSummary(sketch, state.selectedEntityIds),
      locked: false,
    },
    ready: { value: isMirrorReady(sketch, state) ? 'true' : 'false', locked: false },
  };
}

function previewNextIdFactory(): () => string {
  let seq = 0;
  return () => {
    seq += 1;
    return `mirror-pv-${String(seq)}`;
  };
}

export function buildMirrorPreview(
  sketch: SketchNode | null,
  state: MirrorSessionState,
): PreviewGeometry | null {
  if (!sketch) return null;
  const axis = resolveSketchMirrorAxis(sketch, state.axisKind, state.mirrorLineId);
  const highlightedEntityIds: NodeId[] = [
    ...state.selectedEntityIds.filter((id) => sketch.entities[id] !== undefined),
    ...(axis?.kind === 'line' ? [axis.lineId] : []),
  ];
  const axisSegments: PreviewSegment[] = [];
  if (axis?.kind === 'line') {
    axisSegments.push({
      startMm: axis.startMm,
      endMm: axis.endMm,
      construction: true,
      dashed: true,
    });
  } else if (axis?.kind === 'x') {
    axisSegments.push({
      startMm: { x: -120, y: 0 },
      endMm: { x: 120, y: 0 },
      construction: true,
      dashed: true,
    });
  } else if (axis?.kind === 'y') {
    axisSegments.push({
      startMm: { x: 0, y: -120 },
      endMm: { x: 0, y: 120 },
      construction: true,
      dashed: true,
    });
  }

  const selCount = state.selectedEntityIds.filter((id) => sketch.entities[id] !== undefined).length;
  if (!axis) {
    const label =
      selCount === 0
        ? 'Mirror · pick shapes, then switch Pick to Mirror line'
        : `Mirror · ${formatMirrorSelectionSummary(sketch, state.selectedEntityIds)} selected · pick mirror line`;
    return {
      points: [],
      segments: axisSegments,
      highlightedEntityIds,
      label,
    };
  }

  if (selCount === 0) {
    return {
      points: [],
      segments: axisSegments,
      highlightedEntityIds,
      label: `Mirror · ${formatMirrorAxisLabel(sketch, state)} · pick shapes`,
    };
  }

  const plan = planSketchMirror(
    sketch,
    state.selectedEntityIds,
    axis,
    {
      keepOriginal: state.keepOriginal === 'yes',
      keepSymmetric: state.keepSymmetric === 'yes',
      construction: state.kind === 'construction',
    },
    previewNextIdFactory(),
  );

  return {
    points: plan.previewPoints,
    segments: [...axisSegments, ...plan.previewSegments],
    circles: plan.previewCircles,
    arcs: plan.previewArcs,
    highlightedEntityIds,
    label: `Mirror · ${formatMirrorSelectionSummary(sketch, state.selectedEntityIds)} across ${formatMirrorAxisLabel(sketch, state)} · Enter ✓`,
  };
}

export function hasPendingMirrorWork(
  sketch: SketchNode | null,
  state: MirrorSessionState,
): boolean {
  if (!sketch) return false;
  return state.selectedEntityIds.length > 0 || state.mirrorLineId !== null;
}
