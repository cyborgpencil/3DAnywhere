import { useCallback } from 'react';
import type { NodeId } from '@3da/core';
import { applyHoleSpacingPattern, type HoleDraft } from '../../../features/hole/src/index';
import {
  flipHoleReferenceInDraft,
  recomputeDraftForReferences,
  recomputeHolePointForReference2Offset,
  recomputeHolePointForReferenceOffset,
} from './holeFaceReferencePick';
import { resolveOutlinerHoleReference } from './holeReferencePick';
import type { HoleSessionDeps } from './useHoleSession';

function useHolePatternActions(
  draftRef: { current: HoleDraft | null },
  commitDraftState: (next: HoleDraft | null) => void,
) {
  const updateHoleCount = useCallback(
    (count: number) => {
      const current = draftRef.current;
      if (!current) return;
      const nextCount = Math.max(1, Math.min(20, Math.round(count)));
      const anchor = current.pointsMm[0] ?? (current.facePlane ? { x: 0, y: 0 } : null);
      const nextPoints =
        anchor !== null && (current.pointsMm.length > 0 || current.facePlane !== null)
          ? applyHoleSpacingPattern(
              anchor,
              nextCount,
              current.holeSpacingMm ?? 15,
              current.spacingDirection2d ?? { x: 1, y: 0 },
            )
          : current.pointsMm;
      commitDraftState({ ...current, holeCount: nextCount, pointsMm: nextPoints });
    },
    [commitDraftState, draftRef],
  );
  const updateHoleSpacing = useCallback(
    (spacingMm: number) => {
      const current = draftRef.current;
      if (!current) return;
      const anchor = current.pointsMm[0] ?? (current.facePlane ? { x: 0, y: 0 } : null);
      const count = current.holeCount ?? Math.max(1, current.pointsMm.length);
      const nextPoints =
        anchor !== null && count >= 2 && spacingMm > 0
          ? applyHoleSpacingPattern(
              anchor,
              count,
              spacingMm,
              current.spacingDirection2d ?? { x: 1, y: 0 },
            )
          : current.pointsMm;
      commitDraftState({ ...current, holeSpacingMm: spacingMm, pointsMm: nextPoints });
    },
    [commitDraftState, draftRef],
  );
  return { updateHoleCount, updateHoleSpacing };
}

function useHoleSlot2Actions(
  draftRef: { current: HoleDraft | null },
  selectedPointRef: { current: number | null },
  commitDraftState: (next: HoleDraft | null) => void,
) {
  const toggleReference2Picking = useCallback(() => {
    const current = draftRef.current;
    if (!current || !current.reference) return;
    const nextOn = !(current.referencePicking && current.referencePickSlot === 2);
    commitDraftState({
      ...current,
      referencePicking: nextOn,
      referencePickSlot: nextOn ? 2 : null,
    });
  }, [commitDraftState, draftRef]);
  const clearReference2 = useCallback(() => {
    const current = draftRef.current;
    if (!current) return;
    commitDraftState(
      recomputeDraftForReferences(
        {
          ...current,
          reference2: null,
          referencePicking: false,
          referencePickSlot: null,
          reference2Error: null,
        },
        selectedPointRef.current,
      ),
    );
  }, [commitDraftState, draftRef, selectedPointRef]);
  const flipReference = useCallback(() => {
    const current = draftRef.current;
    if (current?.reference) {
      commitDraftState(flipHoleReferenceInDraft(current, 1, selectedPointRef.current));
    }
  }, [commitDraftState, draftRef, selectedPointRef]);
  const flipReference2 = useCallback(() => {
    const current = draftRef.current;
    if (current?.reference2) {
      commitDraftState(flipHoleReferenceInDraft(current, 2, selectedPointRef.current));
    }
  }, [commitDraftState, draftRef, selectedPointRef]);
  const updateReference2Offset = useCallback(
    (offsetMm: number) => {
      const current = draftRef.current;
      if (current) {
        commitDraftState(
          recomputeHolePointForReference2Offset(current, selectedPointRef.current, offsetMm),
        );
      }
    },
    [commitDraftState, draftRef, selectedPointRef],
  );
  return {
    toggleReference2Picking,
    clearReference2,
    flipReference,
    flipReference2,
    updateReference2Offset,
  };
}

function useHoleSlot1PickCallbacks(
  deps: HoleSessionDeps,
  draftRef: { current: HoleDraft | null },
  selectedPointRef: { current: number | null },
  setSelectedPointIndex: (index: number | null) => void,
  commitDraftState: (next: HoleDraft | null) => void,
) {
  const toggleReferencePicking = useCallback(() => {
    const current = draftRef.current;
    if (!current) return;
    const nextOn = !(current.referencePicking && (current.referencePickSlot ?? 1) === 1);
    commitDraftState({
      ...current,
      referencePicking: nextOn,
      referencePickSlot: nextOn ? 1 : null,
    });
  }, [commitDraftState, draftRef]);
  const exitReferencePicking = useCallback(() => {
    const current = draftRef.current;
    if (current?.referencePicking) {
      commitDraftState({ ...current, referencePicking: false, referencePickSlot: null });
    }
  }, [commitDraftState, draftRef]);
  const pickOutlinerReference = useCallback(
    (nodeId: NodeId): boolean => {
      const current = draftRef.current;
      if (!current?.referencePicking) return false;
      const resolved = resolveOutlinerHoleReference(
        deps.doc,
        deps.lastRebuild,
        deps.meshes,
        nodeId,
        current,
        selectedPointRef.current,
        current.referencePickSlot ?? 1,
      );
      if (!resolved) return false;
      setSelectedPointIndex(resolved.nextSelectedPointIndex);
      commitDraftState(resolved.nextDraft);
      return true;
    },
    [
      commitDraftState,
      deps.doc,
      deps.lastRebuild,
      deps.meshes,
      draftRef,
      selectedPointRef,
      setSelectedPointIndex,
    ],
  );
  return { toggleReferencePicking, exitReferencePicking, pickOutlinerReference };
}

/** Hook housing Ref 1 / Ref 2 picking, Flip side, pattern Count/Spacing, and Outliner refs. */
export function useHoleReferenceActions(
  deps: HoleSessionDeps,
  draftRef: { current: HoleDraft | null },
  selectedPointRef: { current: number | null },
  setSelectedPointIndex: (index: number | null) => void,
  commitDraftState: (next: HoleDraft | null) => void,
) {
  const patternActions = useHolePatternActions(draftRef, commitDraftState);
  const slot2Actions = useHoleSlot2Actions(draftRef, selectedPointRef, commitDraftState);
  const slot1Pick = useHoleSlot1PickCallbacks(
    deps,
    draftRef,
    selectedPointRef,
    setSelectedPointIndex,
    commitDraftState,
  );
  const clearReference = useCallback(() => {
    const current = draftRef.current;
    if (!current) return;
    const promoted = current.reference2 ?? null;
    const nextBase: HoleDraft = {
      ...current,
      reference: promoted,
      reference2: null,
      referencePicking: false,
      referencePickSlot: null,
      reference2Error: null,
      ...(promoted
        ? { referenceOffsetMm: current.reference2OffsetMm ?? current.referenceOffsetMm }
        : {}),
    };
    commitDraftState(
      promoted ? recomputeDraftForReferences(nextBase, selectedPointRef.current) : nextBase,
    );
  }, [commitDraftState, draftRef, selectedPointRef]);
  const updateReferenceOffset = useCallback(
    (offsetMm: number, offsetYMm?: number) => {
      const current = draftRef.current;
      if (current) {
        commitDraftState(
          recomputeHolePointForReferenceOffset(
            current,
            selectedPointRef.current,
            offsetMm,
            offsetYMm,
          ),
        );
      }
    },
    [commitDraftState, draftRef, selectedPointRef],
  );
  return {
    ...patternActions,
    ...slot2Actions,
    ...slot1Pick,
    clearReference,
    updateReferenceOffset,
  };
}
