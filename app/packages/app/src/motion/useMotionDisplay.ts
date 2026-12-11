import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MOTION_DEFAULT_DURATION_SEC,
  createEmptyMotionData,
  createTimeCursorStore,
  evaluateMotionTransforms,
  type MotionJoint,
  type MotionProjectData,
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
  readonly previewMotion?: MotionProjectData | null | undefined;
};

/** Adds ephemeral BodyNode stubs in the evaluation copy for feature-backed solids without BodyNodes. */
function withVirtualFeatureBodies(doc: ProjectDocument): ProjectDocument {
  const joints = doc.motion?.joints;
  if (!joints || joints.length === 0) return doc;
  let extra: Record<NodeId, ProjectDocument['nodes'][string]> | null = null;
  for (const j of joints) {
    for (const id of [j.parentId, j.childId]) {
      if (!id || doc.nodes[id] || extra?.[id]) continue;
      extra ??= { ...doc.nodes };
      extra[id] = {
        id,
        kind: 'body',
        name: id,
        parentId: doc.activeComponentId,
        visible: true,
        locked: false,
        sourceFeatureId: id,
      };
    }
  }
  return extra ? { ...doc, nodes: extra } : doc;
}

/** The document with a not-yet-created joint added, so the Joint card can preview `Pose now`. */
function docWithDraft(doc: ProjectDocument, draft: MotionJoint | null): ProjectDocument {
  if (!draft) return withVirtualFeatureBodies(doc);
  const base = doc.motion ?? createEmptyMotionData();
  return withVirtualFeatureBodies({ ...doc, motion: { ...base, joints: [...base.joints, draft] } });
}

function useAttachDisplayScene(eager: boolean): DisplayScene | null {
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
    if (eager) void loadWorldView().catch(() => undefined);
    return unsub;
  }, [displayScene, eager]);
  return displayScene;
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
  const displayScene = useAttachDisplayScene(inputs.active || Boolean(inputs.previewMotion));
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
      const { doc, solids, active, draftJoint, overrides, previewMotion } = latest.current;
      const liveMotion = active ? null : (previewMotion ?? null);
      const poseActive = active || liveMotion !== null;
      if (!poseActive && !posed.current) return;
      const evalDoc = active
        ? docWithDraft(doc, draftJoint)
        : liveMotion
          ? withVirtualFeatureBodies({ ...doc, motion: liveMotion })
          : doc;
      const moved = poseActive
        ? evaluateMotionTransforms(evalDoc, timeSec, active ? overrides : undefined)
        : null;
      posed.current = poseActive && (moved?.size ?? 0) > 0;
      for (const solid of solids) {
        const key = solid.bodyId ?? solid.featureId;
        const m = key ? moved?.get(key) : undefined;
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
    inputs.previewMotion,
  ]);

  useEffect(() => {
    const duration =
      (!inputs.active ? inputs.previewMotion?.durationSec : undefined) ??
      inputs.doc.motion?.durationSec ??
      MOTION_DEFAULT_DURATION_SEC;
    timeCursor.setDuration(duration);
  }, [
    timeCursor,
    inputs.active,
    inputs.doc.motion?.durationSec,
    inputs.previewMotion?.durationSec,
  ]);

  const display = useMemo<MotionDisplayProps>(
    () => ({ displayScene, timeCursor, onTimeCursorTick }),
    [displayScene, timeCursor, onTimeCursorTick],
  );
  return { timeCursor, display };
}
