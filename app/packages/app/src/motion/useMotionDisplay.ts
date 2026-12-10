import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MOTION_DEFAULT_DURATION_SEC,
  createEmptyMotionData,
  createTimeCursorStore,
  evaluateMotionTransforms,
  type MotionJoint,
  type NodeId,
  type ProjectDocument,
  type TimeCursorStore,
} from '@3da/core';
import type { DisplayScene, WorldSolidMesh } from '@3da/render';
import {
  getLoadedWorldView,
  loadWorldView,
  subscribeWorldViewLoaded,
} from '../world/worldViewLoader';

const IDENTITY = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

export type MotionDisplayProps = {
  readonly displayScene: DisplayScene | null;
  readonly timeCursor: TimeCursorStore;
  readonly onTimeCursorTick: (timeSec: number) => void;
};

type PoseInputs = {
  readonly doc: ProjectDocument;
  readonly solids: readonly WorldSolidMesh[];
  readonly active: boolean;
  readonly draftJoint: MotionJoint | null;
  readonly overrides: Readonly<Record<NodeId, number>>;
};

/** The document with a not-yet-created joint added, so the Joint card can preview `Pose now`. */
function docWithDraft(doc: ProjectDocument, draft: MotionJoint | null): ProjectDocument {
  if (!draft) return doc;
  const base = doc.motion ?? createEmptyMotionData();
  return { ...doc, motion: { ...base, joints: [...base.joints, draft] } };
}

/**
 * Owns the ephemeral display side of Motion Mode: the `TimeCursorStore` and `DisplayScene` the
 * retained renderer animates. Posing writes matrices only (no geometry rebuild, no undo entry, no
 * autosave write); outside Motion Mode every body is put back to its canonical `t = 0` transform.
 */
export function useMotionDisplay(inputs: PoseInputs, onOverridesCleared: () => void) {
  const timeCursor = useMemo(
    () => createTimeCursorStore({ durationSec: MOTION_DEFAULT_DURATION_SEC }),
    [],
  );
  const [displayScene, setDisplayScene] = useState<DisplayScene | null>(
    () => getLoadedWorldView()?.createDisplayScene() ?? null,
  );
  useEffect(() => {
    if (displayScene) return undefined;
    const attach = (): void => {
      const mod = getLoadedWorldView();
      if (mod) setDisplayScene((cur) => cur ?? mod.createDisplayScene());
    };
    attach();
    const unsub = subscribeWorldViewLoaded(attach);
    if (inputs.active) void loadWorldView().catch(() => undefined);
    return unsub;
  }, [displayScene, inputs.active]);
  const latest = useRef(inputs);
  const posed = useRef(false);
  const clearedRef = useRef(onOverridesCleared);
  useEffect(() => {
    latest.current = inputs;
    clearedRef.current = onOverridesCleared;
  });

  const applyPose = useCallback(
    (timeSec: number) => {
      if (!displayScene) return;
      const { doc, solids, active, draftJoint, overrides } = latest.current;
      if (!active && !posed.current) return;
      const moved = active
        ? evaluateMotionTransforms(docWithDraft(doc, draftJoint), timeSec, overrides)
        : null;
      posed.current = active && (moved?.size ?? 0) > 0;
      for (const solid of solids) {
        const m = solid.bodyId ? moved?.get(solid.bodyId) : undefined;
        displayScene.setBodyTransform(solid.handleId, m ? Float32Array.from(m) : IDENTITY);
      }
    },
    [displayScene],
  );

  const onTimeCursorTick = useCallback(
    (timeSec: number) => {
      if (Object.keys(latest.current.overrides).length > 0) clearedRef.current();
      applyPose(timeSec);
    },
    [applyPose],
  );

  useEffect(() => {
    if (!displayScene) return;
    displayScene.syncBodies(inputs.solids.map((s) => ({ id: s.handleId, meshRef: s.mesh })));
    applyPose(timeCursor.getState().timeSec);
  }, [applyPose, displayScene, inputs.solids, timeCursor]);

  useEffect(() => {
    applyPose(timeCursor.getState().timeSec);
  }, [
    applyPose,
    timeCursor,
    inputs.active,
    inputs.doc.motion,
    inputs.draftJoint,
    inputs.overrides,
  ]);

  useEffect(() => {
    timeCursor.setDuration(inputs.doc.motion?.durationSec ?? MOTION_DEFAULT_DURATION_SEC);
  }, [timeCursor, inputs.doc.motion?.durationSec]);

  const display = useMemo<MotionDisplayProps>(
    () => ({ displayScene, timeCursor, onTimeCursorTick }),
    [displayScene, timeCursor, onTimeCursorTick],
  );
  return { timeCursor, display };
}
