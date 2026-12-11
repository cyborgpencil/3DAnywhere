import { useCallback, useEffect, type ReactNode } from 'react';
import {
  addMotionJointCommand,
  removeMotionJointCommand,
  setMotionDurationCommand,
  setMotionKeyCommand,
  type Command,
  type MotionProjectData,
  type ProjectDocument,
  type TimeCursorStore,
} from '@3da/core';
import type { AppRuntime } from '../runtime';
import { LazyBoxAnimatePreviewBar } from './LazyMotionChrome';
import type { MotionModeFeatureModule } from './motionModeLoader';

export type BoxPreviewState = {
  readonly title: string;
  readonly motion: MotionProjectData;
};

/** Commits all joints, keys, and duration from a generated rig into `doc.motion` in one undo step. */
export function commitMotionRig(
  runtime: AppRuntime,
  doc: ProjectDocument,
  rig: MotionProjectData,
  label: string,
): void {
  const existing = doc.motion?.joints ?? [];
  const rigNames = new Set(rig.joints.map((j) => j.name));
  const rigIds = new Set(rig.joints.map((j) => j.id));
  const cmds: Command[] = [];
  for (const j of existing) {
    if (rigIds.has(j.id) || rigNames.has(j.name)) {
      cmds.push(removeMotionJointCommand(j.id));
    }
  }
  cmds.push(setMotionDurationCommand(rig.durationSec));
  for (const joint of rig.joints) cmds.push(addMotionJointCommand(joint));
  for (const track of rig.tracks) {
    for (const key of track.keys) {
      cmds.push(setMotionKeyCommand(track.jointId, key.t, key.value));
    }
  }
  if (cmds.length > 0) runtime.store.dispatchBatch(label, cmds);
}

function useAutoRigBoxHandler(
  runtime: AppRuntime,
  doc: ProjectDocument,
  timeCursor: TimeCursorStore,
  showToast: (text: string, tone?: 'success' | 'warn') => void,
) {
  return useCallback(async () => {
    const addon = await import('../../../features/param-addon/src/index');
    const instances = Object.values(doc.parametricObjects ?? {});
    const target = [...instances]
      .reverse()
      .find((inst) => addon.isAnimatableBoxDefinition(inst.definitionId));
    if (!target) {
      showToast('Generate a Rugged Storage Box first in Part › More › Parametric Objects', 'warn');
      return;
    }
    const rig = addon.buildRuggedBoxMotionRig(doc, target);
    if (!rig) {
      showToast('Could not locate Rugged Box lid and latch bodies to rig', 'warn');
      return;
    }
    commitMotionRig(runtime, doc, rig, `Auto-rig ${target.name}`);
    timeCursor.setTime(0);
    showToast(`Rigged ${String(rig.joints.length)} joints for ${target.name}`, 'success');
  }, [doc, runtime, showToast, timeCursor]);
}

function usePreviewAutoStop(
  preview: BoxPreviewState | null,
  motionActive: boolean,
  activeSketchId: string | null,
  timeCursor: TimeCursorStore,
  setPreview: (next: BoxPreviewState | null) => void,
): void {
  useEffect(() => {
    if (!preview) return;
    if (motionActive || activeSketchId !== null) {
      timeCursor.pause();
      timeCursor.setTime(0);
      setPreview(null);
    }
  }, [activeSketchId, motionActive, preview, setPreview, timeCursor]);
}

/**
 * Manages the Part-mode display-only Box Animate preview (`previewMotion`) and `Edit in Motion`
 * / `Auto-rig Box` actions without mutating saved document geometry.
 */
export function useBoxMotionPreview(deps: {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly motionActive: boolean;
  readonly preview: BoxPreviewState | null;
  readonly setPreview: (next: BoxPreviewState | null) => void;
  readonly timeCursor: TimeCursorStore;
  readonly ensureLoaded: () => Promise<MotionModeFeatureModule>;
  readonly enterMotionMode: () => Promise<void>;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
}) {
  const {
    runtime,
    doc,
    motionActive,
    preview,
    setPreview,
    timeCursor,
    ensureLoaded,
    enterMotionMode,
    showToast,
  } = deps;

  const stopBoxPreview = useCallback(() => {
    timeCursor.pause();
    timeCursor.setTime(0);
    setPreview(null);
  }, [setPreview, timeCursor]);

  usePreviewAutoStop(preview, motionActive, doc.activeSketchId, timeCursor, setPreview);

  const startBoxPreview = useCallback(
    async (motion: MotionProjectData, title: string) => {
      await ensureLoaded();
      setPreview({ title, motion });
      timeCursor.setDuration(motion.durationSec);
      timeCursor.setLoop(true);
      timeCursor.setTime(0);
      timeCursor.play();
    },
    [ensureLoaded, setPreview, timeCursor],
  );

  const commitPreviewToMotion = useCallback(async () => {
    if (!preview) return;
    const { motion, title } = preview;
    timeCursor.pause();
    setPreview(null);
    commitMotionRig(runtime, doc, motion, `Edit ${title} in Motion`);
    await enterMotionMode();
    timeCursor.setTime(0);
    showToast(`${title} joints added to Motion`);
  }, [doc, enterMotionMode, preview, runtime, setPreview, showToast, timeCursor]);

  const autoRigBox = useAutoRigBoxHandler(runtime, doc, timeCursor, showToast);

  const renderPreviewChrome = useCallback(
    (): ReactNode =>
      preview && !motionActive ? (
        <LazyBoxAnimatePreviewBar
          title={preview.title}
          motion={preview.motion}
          timeCursor={timeCursor}
          onEditInMotion={() => {
            void commitPreviewToMotion();
          }}
          onClose={stopBoxPreview}
        />
      ) : null,
    [commitPreviewToMotion, motionActive, preview, stopBoxPreview, timeCursor],
  );

  return {
    previewMotion: preview?.motion ?? null,
    previewActive: preview !== null && !motionActive,
    startBoxPreview,
    stopBoxPreview,
    autoRigBox,
    renderPreviewChrome,
  };
}
