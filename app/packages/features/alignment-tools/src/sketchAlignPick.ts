import { isReferenceEntity, type SketchNode } from '@3da/core';

export const SKETCH_ALIGN_HINTS = {
  empty: 'Pick a circle, line, arc, or point.',
  fixed: 'That edge stays fixed. Pick the circle or line that should move.',
  second: 'Pick a second item. The first one moves.',
  cant: "These two can't align.",
  edge: 'Pick a straight edge to align to.',
} as const;

export type SketchAlignPickState = {
  readonly picking: 'from' | 'to';
  readonly fromId: string | null;
  readonly toId: string | null;
};

export type SketchAlignPickResult = SketchAlignPickState & {
  readonly hint: string | null;
  readonly resetAnchor: boolean;
};

function movableKind(kind: string): boolean {
  return kind === 'point' || kind === 'line' || kind === 'circle' || kind === 'arc';
}

/** First pick moves. A face-outline or projected edge stays fixed and is only a valid second pick. */
export function applySketchAlignPick(
  sketch: SketchNode,
  state: SketchAlignPickState,
  entityId: string | null,
): SketchAlignPickResult {
  if (!entityId || !sketch.entities[entityId]) {
    return { ...state, hint: SKETCH_ALIGN_HINTS.empty, resetAnchor: false };
  }
  const entity = sketch.entities[entityId];
  if (state.picking === 'from' || !state.fromId) {
    if (isReferenceEntity(entity)) {
      return { ...state, hint: SKETCH_ALIGN_HINTS.fixed, resetAnchor: false };
    }
    if (!movableKind(entity.kind)) {
      return { ...state, hint: SKETCH_ALIGN_HINTS.cant, resetAnchor: false };
    }
    return {
      picking: 'to',
      fromId: entity.id,
      toId: null,
      hint: null,
      resetAnchor: true,
    };
  }
  if (entity.id === state.fromId) {
    return { ...state, hint: SKETCH_ALIGN_HINTS.second, resetAnchor: false };
  }
  return {
    picking: 'to',
    fromId: state.fromId,
    toId: entity.id,
    hint: null,
    resetAnchor: true,
  };
}
