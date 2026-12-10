import type { NodeId } from './ids';
import type { Vec3 } from './types';

/** Joint families of Motion Mode v1 (open-chain tree kinematics, `design/motion/`). */
export type MotionJointKind = 'fixed' | 'revolute' | 'slider';

/**
 * One joint between two parts. `parentId` (Part A) stays put, `childId` (Part B) moves with it.
 * A part is a body or a component node; a component moves all bodies under it as one rigid group.
 * `anchor` and `axis` are world coordinates in the canonical `t = 0` pose.
 */
export type MotionJoint = {
  readonly id: NodeId;
  readonly name: string;
  readonly kind: MotionJointKind;
  readonly parentId: NodeId;
  readonly childId: NodeId;
  /** Pivot point (revolute) or any point on the sliding line (slider), in mm. */
  readonly anchor: Vec3;
  /** Unit vector: hinge axis (revolute) or travel direction (slider). */
  readonly axis: Vec3;
  /** Pose limits: degrees for revolute, mm for slider; null = unlimited. */
  readonly min: number | null;
  readonly max: number | null;
  /** Static pose used while the joint has no keyframes (degrees or mm). */
  readonly value: number;
};

export type MotionKey = {
  readonly t: number;
  readonly value: number;
};

/** Keyframes of one joint, sorted by time, linearly interpolated. */
export type MotionTrack = {
  readonly jointId: NodeId;
  readonly keys: readonly MotionKey[];
};

/**
 * Optional `ProjectDocument.motion` (additive, no schema bump). Joints and keys are authored
 * data and undoable; the playhead, playback and pose preview are view state and never enter it.
 */
export type MotionProjectData = {
  readonly durationSec: number;
  readonly joints: readonly MotionJoint[];
  readonly tracks: readonly MotionTrack[];
};

export const MOTION_DEFAULT_DURATION_SEC = 5;
export const MOTION_MAX_DURATION_SEC = 600;
export const MOTION_MAX_JOINTS = 64;
export const MOTION_MAX_KEYS_PER_TRACK = 512;
/** Keys closer than this in time replace each other (1 ms). */
export const MOTION_KEY_TIME_EPSILON_SEC = 0.001;

export function createEmptyMotionData(
  durationSec: number = MOTION_DEFAULT_DURATION_SEC,
): MotionProjectData {
  return { durationSec, joints: [], tracks: [] };
}
