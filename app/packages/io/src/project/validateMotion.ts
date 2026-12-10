import { MOTION_MAX_DURATION_SEC, MOTION_MAX_JOINTS, MOTION_MAX_KEYS_PER_TRACK } from '@3da/core';
import { ImportSafetyError } from '../safety/caps';

const JOINT_KINDS = new Set(['fixed', 'revolute', 'slider']);

function fail(message: string): never {
  throw new ImportSafetyError('corrupt', message);
}

function record(v: unknown, label: string): Record<string, unknown> {
  if (typeof v !== 'object' || v === null || Array.isArray(v))
    fail(`Motion ${label} is malformed.`);
  return v as Record<string, unknown>;
}

function finite(v: unknown, label: string): number {
  if (typeof v !== 'number' || !Number.isFinite(v))
    fail(`Motion ${label} must be a finite number.`);
  return v;
}

function text(v: unknown, label: string): string {
  if (typeof v !== 'string' || v.length === 0 || v.length > 200) {
    fail(`Motion ${label} must be a short non-empty string.`);
  }
  return v;
}

function vec3(v: unknown, label: string): void {
  const r = record(v, label);
  finite(r.x, `${label}.x`);
  finite(r.y, `${label}.y`);
  finite(r.z, `${label}.z`);
}

function limit(v: unknown, label: string): void {
  if (v !== null) finite(v, label);
}

function validateJoint(raw: unknown, index: number): string {
  const j = record(raw, `joint ${String(index)}`);
  const id = text(j.id, 'joint id');
  text(j.name, 'joint name');
  if (typeof j.kind !== 'string' || !JOINT_KINDS.has(j.kind)) fail('Motion joint kind is unknown.');
  text(j.parentId, 'joint Part A');
  text(j.childId, 'joint Part B');
  vec3(j.anchor, 'joint anchor');
  vec3(j.axis, 'joint axis');
  limit(j.min, 'joint min');
  limit(j.max, 'joint max');
  finite(j.value, 'joint value');
  return id;
}

function validateTrack(raw: unknown, jointIds: ReadonlySet<string>, durationSec: number): void {
  const track = record(raw, 'track');
  const jointId = text(track.jointId, 'track joint');
  if (!jointIds.has(jointId)) fail('Motion track points at a missing joint.');
  if (!Array.isArray(track.keys) || track.keys.length > MOTION_MAX_KEYS_PER_TRACK) {
    fail('Motion track has too many keys.');
  }
  let last = -Infinity;
  for (const rawKey of track.keys as unknown[]) {
    const key = record(rawKey, 'key');
    const t = finite(key.t, 'key time');
    finite(key.value, 'key value');
    if (t < 0 || t > durationSec + 1e-6 || t < last)
      fail('Motion keys must be sorted inside the timeline.');
    last = t;
  }
}

/** Validates the optional `ProjectDocument.motion` payload (joints, keyframe tracks, length). */
export function validateMotionProjectData(motion: unknown): void {
  if (motion === undefined) return;
  const m = record(motion, 'data');
  const durationSec = finite(m.durationSec, 'length');
  if (durationSec <= 0 || durationSec > MOTION_MAX_DURATION_SEC)
    fail('Motion length is out of range.');
  if (!Array.isArray(m.joints) || m.joints.length > MOTION_MAX_JOINTS)
    fail('Motion has too many joints.');
  if (!Array.isArray(m.tracks) || m.tracks.length > MOTION_MAX_JOINTS)
    fail('Motion has too many tracks.');
  const ids = new Set<string>();
  (m.joints as unknown[]).forEach((raw, i) => {
    const id = validateJoint(raw, i);
    if (ids.has(id)) fail('Motion joint ids must be unique.');
    ids.add(id);
  });
  for (const raw of m.tracks as unknown[]) validateTrack(raw, ids, durationSec);
}
