import {
  getSketchNode,
  isZeroVec3Deg,
  type DocumentStore,
  type IdGenerator,
  type NodeId,
  type ProjectDocument,
} from '@3da/core';
import type { SketchSolver } from '@3da/sketch';
import { describeBlockedMove } from '../../../features/close-gap/src/index';
import {
  isEmptyMoveSelection,
  type MoveFailure,
  type MovePreview,
  type MoveSelection,
  type ResolvedPlaneFrameInput,
} from '../../../features/move/src/index';
import { resolvePlaneNodeFrame } from '../sketchProjection';
import type { MoveFeatureModule } from './moveFeatureLoader';
import { draftRotationDeg, isZeroDraft, type MoveDraft } from './useMoveDraft';

export type MoveCardPreviewState = {
  readonly status: 'closed' | 'zero' | 'ready' | 'blocked';
  readonly canApply: boolean;
  readonly preview: MovePreview | null;
  readonly blockedHint: string | null;
  readonly blockerIds: readonly NodeId[];
};

const CLOSED_STATE: MoveCardPreviewState = {
  status: 'closed',
  canApply: false,
  preview: null,
  blockedHint: null,
  blockerIds: [],
};

const ZERO_STATE: MoveCardPreviewState = {
  status: 'zero',
  canApply: false,
  preview: null,
  blockedHint: null,
  blockerIds: [],
};

export function blockedMoveFailureHint(doc: ProjectDocument, failure: MoveFailure): string {
  if (failure.reason !== 'blocked') return failure.message;
  const id = failure.sketchId;
  const sketch = id === undefined ? null : (getSketchNode(doc, id) ?? null);
  return describeBlockedMove(sketch, failure.blockerIds, doc.units).hintText;
}

/** Resolves live plane frames for selected sketches/planes so face-bound planes detach from their current pose. */
export function collectResolvedPlaneFrames(
  doc: ProjectDocument,
  selection: MoveSelection,
): Readonly<Record<NodeId, ResolvedPlaneFrameInput>> | undefined {
  const frames: Record<NodeId, ResolvedPlaneFrameInput> = {};
  const addPlane = (planeId: NodeId): void => {
    if (frames[planeId]) return;
    const plane = doc.nodes[planeId];
    if (plane?.kind !== 'plane') return;
    const frame = resolvePlaneNodeFrame(doc, planeId);
    frames[planeId] = { originMm: frame.origin, normal: frame.normal, xAxis: frame.xAxis };
  };
  for (const sketchId of selection.sketches) {
    const sketch = doc.nodes[sketchId];
    if (sketch?.kind === 'sketch') addPlane(sketch.planeId);
  }
  for (const planeId of selection.planes) {
    addPlane(planeId);
  }
  return Object.keys(frames).length > 0 ? frames : undefined;
}

/**
 * Evaluates the live preview for the Move card (`previewMove`) without mutating `store`,
 * returning trial positions/offsets on success or the live `describeBlockedMove` pill hint +
 * disabled OK flag while blocked or zero-delta.
 */
export function computeMoveCardPreview(
  open: boolean,
  zLocked: boolean,
  draft: MoveDraft,
  selection: MoveSelection,
  store: DocumentStore,
  solver: SketchSolver,
  nextId: IdGenerator,
  mod: MoveFeatureModule | null,
  options?: {
    readonly unlockPlane?: boolean | undefined;
    readonly rotationEnabled?: boolean | undefined;
  },
): MoveCardPreviewState {
  if (!open || isEmptyMoveSelection(selection)) return CLOSED_STATE;
  const rotEnabled = Boolean(options?.rotationEnabled);
  if (isZeroDraft(draft, zLocked, rotEnabled)) return ZERO_STATE;
  if (mod === null) {
    return { status: 'ready', canApply: true, preview: null, blockedHint: null, blockerIds: [] };
  }
  const doc = store.getDocument();
  const unlockPlane = Boolean(options?.unlockPlane);
  const rotationDeg = rotEnabled ? draftRotationDeg(draft) : undefined;
  const delta = mod.draftToWorldDeltaForDoc(doc, draft, unlockPlane);
  const resolvedPlaneFrames = collectResolvedPlaneFrames(doc, selection);
  const res = mod.previewMove(
    selection,
    delta,
    { store, solver, nextId },
    {
      unlockPlane,
      ...(resolvedPlaneFrames ? { resolvedPlaneFrames } : {}),
      ...(rotationDeg && !isZeroVec3Deg(rotationDeg) ? { rotationDeg } : {}),
    },
  );
  if (!res.ok) {
    return {
      status: 'blocked',
      canApply: false,
      preview: null,
      blockedHint: blockedMoveFailureHint(doc, res),
      blockerIds: res.blockerIds,
    };
  }
  return {
    status: 'ready',
    canApply: true,
    preview: res,
    blockedHint: null,
    blockerIds: [],
  };
}
