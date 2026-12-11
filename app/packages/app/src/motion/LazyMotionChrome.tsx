import { Suspense, lazy, type ReactElement } from 'react';
import type {
  MotionJointDraft,
  MotionPartBounds,
  MotionPartOption,
  MotionToolId,
} from '../../../features/motion-mode/src/index';
import type { MotionJoint, MotionProjectData, NodeId, TimeCursorStore, Vec3 } from '@3da/core';
import { loadMotionModeFeature } from './motionModeLoader';

const LazyJoint = lazy(() =>
  loadMotionModeFeature().then((mod) => ({ default: mod.MotionJointPanel })),
);
const LazyJoints = lazy(() =>
  loadMotionModeFeature().then((mod) => ({ default: mod.MotionJointsPanel })),
);
const LazyTransport = lazy(() =>
  loadMotionModeFeature().then((mod) => ({ default: mod.MotionTransport })),
);
const LazyBoxPreview = lazy(() =>
  loadMotionModeFeature().then((mod) => ({ default: mod.BoxAnimatePreviewBar })),
);

export type LazyMotionChromeProps = {
  readonly activeTool: MotionToolId | null;
  readonly motion: MotionProjectData | undefined;
  readonly parts: readonly MotionPartOption[];
  readonly centers: Readonly<Record<NodeId, Vec3>>;
  readonly bounds?: Readonly<Record<NodeId, MotionPartBounds>> | undefined;
  readonly draft: MotionJointDraft | null;
  readonly timeCursor: TimeCursorStore;
  readonly poseOverrides: Readonly<Record<NodeId, number>>;
  readonly onChangeDraft: (draft: MotionJointDraft) => void;
  readonly onCreateJoint: () => void;
  readonly onCloseTool: () => void;
  readonly onPose: (jointId: NodeId, value: number) => void;
  readonly onKey: (jointId: NodeId, value: number) => void;
  readonly onRemoveKey: (jointId: NodeId) => void;
  readonly onDeleteJoint: (jointId: NodeId) => void;
  readonly onSwingKeys?: ((joint: MotionJoint) => void) | undefined;
  readonly onAutoRigBox?: (() => void) | undefined;
  readonly onSetDuration: (durationSec: number) => void;
};

function MotionToolBody(props: LazyMotionChromeProps): ReactElement | null {
  if (props.activeTool === 'joint' && props.draft) {
    return (
      <LazyJoint
        draft={props.draft}
        parts={props.parts}
        centers={props.centers}
        bounds={props.bounds}
        onChangeDraft={props.onChangeDraft}
        onCreate={props.onCreateJoint}
        onCancel={props.onCloseTool}
      />
    );
  }
  if (props.activeTool === 'pose' || props.activeTool === 'joints') {
    return (
      <LazyJoints
        view={props.activeTool}
        motion={props.motion}
        parts={props.parts}
        timeCursor={props.timeCursor}
        poseOverrides={props.poseOverrides}
        onPose={props.onPose}
        onKey={props.onKey}
        onRemoveKey={props.onRemoveKey}
        onDeleteJoint={props.onDeleteJoint}
        onSwingKeys={props.onSwingKeys}
        onAutoRigBox={props.onAutoRigBox}
        onClose={props.onCloseTool}
      />
    );
  }
  return null;
}

/** Motion Mode chrome: the active tool card plus the bottom playback bar (lazy chunk). */
export function LazyMotionChrome(props: LazyMotionChromeProps): ReactElement {
  return (
    <Suspense fallback={null}>
      <MotionToolBody {...props} />
      <LazyTransport
        motion={props.motion}
        timeCursor={props.timeCursor}
        onSetDuration={props.onSetDuration}
      />
    </Suspense>
  );
}

/** Lazy-loaded Part-mode preview playback bar for Parametric Box animations. */
export function LazyBoxAnimatePreviewBar(props: {
  readonly title: string;
  readonly motion: MotionProjectData;
  readonly timeCursor: TimeCursorStore;
  readonly onEditInMotion: () => void;
  readonly onClose: () => void;
}): ReactElement {
  return (
    <Suspense fallback={null}>
      <LazyBoxPreview {...props} />
    </Suspense>
  );
}
