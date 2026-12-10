import type { NodeId } from '../document/ids';
import {
  MOTION_DEFAULT_DURATION_SEC,
  MOTION_KEY_TIME_EPSILON_SEC,
  MOTION_MAX_DURATION_SEC,
  MOTION_MAX_KEYS_PER_TRACK,
  type MotionJoint,
  type MotionProjectData,
} from '../document/motionTypes';
import { createCommand } from './createCommand';
import { castDraft, type Draft } from './immer';
import type { Command } from './types';

function ensureMotion(draft: Draft<{ motion?: MotionProjectData | undefined }>) {
  draft.motion ??= { durationSec: MOTION_DEFAULT_DURATION_SEC, joints: [], tracks: [] };
  return draft.motion;
}

function clampDuration(durationSec: number): number {
  if (!Number.isFinite(durationSec) || durationSec <= 0) return MOTION_DEFAULT_DURATION_SEC;
  return Math.min(MOTION_MAX_DURATION_SEC, durationSec);
}

export function addMotionJointCommand(joint: MotionJoint): Command {
  return createCommand('motion.addJoint', `Add ${joint.name}`, (draft) => {
    const motion = ensureMotion(draft);
    motion.joints.push(castDraft(joint));
  });
}

export function updateMotionJointCommand(
  jointId: NodeId,
  patch: Partial<Omit<MotionJoint, 'id'>>,
): Command {
  return createCommand('motion.updateJoint', 'Update joint', (draft) => {
    const motion = ensureMotion(draft);
    const idx = motion.joints.findIndex((j) => j.id === jointId);
    const current = motion.joints[idx];
    if (idx < 0 || !current) return;
    motion.joints[idx] = castDraft({ ...current, ...patch, id: jointId });
  });
}

/** Removes a joint and its keyframe track. */
export function removeMotionJointCommand(jointId: NodeId): Command {
  return createCommand('motion.removeJoint', 'Delete joint', (draft) => {
    const motion = ensureMotion(draft);
    motion.joints = motion.joints.filter((j) => j.id !== jointId);
    motion.tracks = motion.tracks.filter((t) => t.jointId !== jointId);
  });
}

/** Adds a key at `timeSec`, or replaces the key already within 1 ms of it. Keys stay sorted. */
export function setMotionKeyCommand(jointId: NodeId, timeSec: number, value: number): Command {
  return createCommand('motion.setKey', 'Set keyframe', (draft) => {
    const motion = ensureMotion(draft);
    if (!motion.joints.some((j) => j.id === jointId)) return;
    const t = Math.max(0, Math.min(motion.durationSec, timeSec));
    let track = motion.tracks.find((tr) => tr.jointId === jointId);
    if (!track) {
      motion.tracks.push({ jointId, keys: [] });
      track = motion.tracks[motion.tracks.length - 1];
    }
    if (!track) return;
    const existing = track.keys.findIndex((k) => Math.abs(k.t - t) <= MOTION_KEY_TIME_EPSILON_SEC);
    if (existing >= 0) {
      track.keys[existing] = { t: track.keys[existing]?.t ?? t, value };
      return;
    }
    if (track.keys.length >= MOTION_MAX_KEYS_PER_TRACK) return;
    track.keys.push({ t, value });
    track.keys.sort((a, b) => a.t - b.t);
  });
}

/** Removes the key at `timeSec` (within 1 ms); an empty track is dropped. */
export function removeMotionKeyCommand(jointId: NodeId, timeSec: number): Command {
  return createCommand('motion.removeKey', 'Delete keyframe', (draft) => {
    const motion = ensureMotion(draft);
    const track = motion.tracks.find((tr) => tr.jointId === jointId);
    if (!track) return;
    track.keys = track.keys.filter((k) => Math.abs(k.t - timeSec) > MOTION_KEY_TIME_EPSILON_SEC);
    if (track.keys.length === 0) {
      motion.tracks = motion.tracks.filter((tr) => tr.jointId !== jointId);
    }
  });
}

/** Sets the timeline length; keys past the new end are clamped onto it. */
export function setMotionDurationCommand(durationSec: number): Command {
  return createCommand('motion.setDuration', 'Set motion length', (draft) => {
    const motion = ensureMotion(draft);
    const next = clampDuration(durationSec);
    motion.durationSec = next;
    for (const track of motion.tracks) {
      for (let i = 0; i < track.keys.length; i += 1) {
        const key = track.keys[i];
        if (key && key.t > next) track.keys[i] = { t: next, value: key.value };
      }
    }
  });
}
