import type { LeftRailPartAction } from '@3da/ui';
import type { MotionToolId } from './motionFormat';

export type MotionModeRailHandlers = {
  readonly activeTool: MotionToolId | null;
  readonly playing: boolean;
  readonly jointCount: number;
  readonly onOpenJoint: () => void;
  readonly onOpenPose: () => void;
  readonly onKeyframe: () => void;
  readonly onTogglePlayback: () => void;
  readonly onOpenJoints: () => void;
};

const NEEDS_JOINT = 'Add a joint first';

function action(
  id: string,
  label: string,
  tooltipLabel: string,
  icon: LeftRailPartAction['icon'],
  enabled: boolean,
  active: boolean,
  disabledReason: string,
  onTap: () => void,
): LeftRailPartAction {
  return {
    id: `motion.${id}`,
    testId: `rail-motion-${id}`,
    label,
    tooltipLabel,
    icon,
    enabled,
    active,
    disabledReason,
    onTap,
  };
}

/** The Motion left rail: Joint, Pose, Keyframe, Playback, Joints (frame `motion-05`). */
export function buildMotionModeRailActions(
  h: MotionModeRailHandlers,
): readonly LeftRailPartAction[] {
  const hasJoints = h.jointCount > 0;
  return [
    action(
      'joint',
      'Joint',
      'Connect two parts with a Fixed, Revolute or Slider joint',
      'constraint',
      true,
      h.activeTool === 'joint',
      '',
      h.onOpenJoint,
    ),
    action(
      'pose',
      'Pose',
      'Pose the joints with sliders',
      'rotate',
      hasJoints,
      h.activeTool === 'pose',
      NEEDS_JOINT,
      h.onOpenPose,
    ),
    action(
      'keyframe',
      'Keyframe',
      'Key every joint at the playhead (◆)',
      'snap',
      hasJoints,
      false,
      NEEDS_JOINT,
      h.onKeyframe,
    ),
    action(
      'playback',
      'Playback',
      h.playing ? 'Pause (Space)' : 'Play (Space)',
      'chevr',
      hasJoints,
      h.playing,
      NEEDS_JOINT,
      h.onTogglePlayback,
    ),
    action(
      'joints',
      'Joints',
      'List, key and delete joints',
      'layers',
      hasJoints,
      h.activeTool === 'joints',
      NEEDS_JOINT,
      h.onOpenJoints,
    ),
  ];
}
