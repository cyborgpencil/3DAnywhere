import type {
  MotionJoint,
  MotionJointKind,
  MotionProjectData,
  NodeId,
  ProjectDocument,
  Vec3,
} from '@3da/core';

export type MotionToolId = 'joint' | 'pose' | 'joints';
export type MotionAxisName = 'x' | 'y' | 'z';

export type MotionPartOption = {
  readonly id: NodeId;
  readonly name: string;
  readonly kind: 'body' | 'component';
};

/** Everything the Joint card edits before a joint exists. */
export type MotionJointDraft = {
  readonly kind: MotionJointKind;
  /** Part A / Part B node ids; an empty string means not picked yet. */
  readonly parentId: string;
  readonly childId: string;
  readonly axis: MotionAxisName;
  readonly flip: boolean;
  readonly anchor: Vec3;
  /** Limits as typed text; an empty string means no limit. */
  readonly min: string;
  readonly max: string;
  /** The `Pose now` preview value (degrees or mm). */
  readonly value: number;
};

const AXES: Readonly<Record<MotionAxisName, Vec3>> = {
  x: { x: 1, y: 0, z: 0 },
  y: { x: 0, y: 1, z: 0 },
  z: { x: 0, y: 0, z: 1 },
};

const KIND_LABEL: Readonly<Record<MotionJointKind, string>> = {
  fixed: 'Fixed',
  revolute: 'Revolute',
  slider: 'Slider',
};

export function jointKindLabel(kind: MotionJointKind): string {
  return KIND_LABEL[kind];
}

export function unitForJoint(kind: MotionJointKind): string {
  return kind === 'slider' ? 'mm' : kind === 'revolute' ? '°' : '';
}

/** Bodies (and nested components) a joint can connect, in document order. */
export function listMotionParts(doc: ProjectDocument): readonly MotionPartOption[] {
  const out: MotionPartOption[] = [];
  for (const node of Object.values(doc.nodes)) {
    if (node.kind === 'body') {
      out.push({ id: node.id, name: node.name, kind: 'body' });
    } else if (node.kind === 'component' && node.id !== doc.activeComponentId) {
      out.push({ id: node.id, name: node.name, kind: 'component' });
    }
  }
  return out;
}

function parseLimit(text: string): number | null {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  const v = Number(trimmed);
  return Number.isFinite(v) ? v : null;
}

export function axisVector(axis: MotionAxisName, flip: boolean): Vec3 {
  const a = AXES[axis];
  if (!flip) return a;
  return { x: a.x === 0 ? 0 : -a.x, y: a.y === 0 ? 0 : -a.y, z: a.z === 0 ? 0 : -a.z };
}

/** "Hinge 1", "Slider 2", "Fixed 1": the next unused number for this kind. */
export function defaultJointName(kind: MotionJointKind, existing: readonly MotionJoint[]): string {
  const stem = kind === 'revolute' ? 'Hinge' : kind === 'slider' ? 'Slider' : 'Fixed';
  const taken = new Set(existing.map((j) => j.name));
  let n = 1;
  while (taken.has(`${stem} ${String(n)}`)) n += 1;
  return `${stem} ${String(n)}`;
}

/** Why the draft cannot become a joint yet, or null when it is complete. */
export function draftProblem(draft: MotionJointDraft): string | null {
  if (!draft.parentId || !draft.childId) return 'Pick Part A and Part B';
  if (draft.parentId === draft.childId) return 'Part A and Part B must differ';
  const min = parseLimit(draft.min);
  const max = parseLimit(draft.max);
  if (min !== null && max !== null && min > max) return 'Minimum is above the maximum';
  return null;
}

/** Builds the joint for a complete draft (limits parsed, axis oriented, pose clamped). */
export function jointFromDraft(draft: MotionJointDraft, id: NodeId, name: string): MotionJoint {
  const min = draft.kind === 'fixed' ? null : parseLimit(draft.min);
  const max = draft.kind === 'fixed' ? null : parseLimit(draft.max);
  let value = draft.kind === 'fixed' ? 0 : draft.value;
  if (min !== null && value < min) value = min;
  if (max !== null && value > max) value = max;
  return {
    id,
    name,
    kind: draft.kind,
    parentId: draft.parentId,
    childId: draft.childId,
    anchor: draft.anchor,
    axis: axisVector(draft.axis, draft.flip),
    min,
    max,
    value,
  };
}

export function emptyJointDraft(
  kind: MotionJointKind,
  parts: readonly MotionPartOption[],
  centers: Readonly<Record<NodeId, Vec3>>,
): MotionJointDraft {
  const parentId = parts[0]?.id ?? '';
  const childId = parts[1]?.id ?? '';
  return {
    kind,
    parentId,
    childId,
    axis: kind === 'slider' ? 'x' : 'z',
    flip: false,
    anchor: centers[childId] ?? { x: 0, y: 0, z: 0 },
    min: '',
    max: '',
    value: 0,
  };
}

/** "0:02.4" style label for a time in seconds. */
export function formatMotionTime(timeSec: number): string {
  const t = Math.max(0, timeSec);
  const whole = Math.floor(t);
  const tenths = Math.floor((t - whole) * 10 + 1e-9);
  const minutes = Math.floor(whole / 60);
  const secs = whole % 60;
  return `${String(minutes)}:${String(secs).padStart(2, '0')}.${String(tenths)}`;
}

export function formatPoseValue(kind: MotionJointKind, value: number): string {
  if (kind === 'fixed') return 'fixed';
  return `${value.toFixed(1)}${unitForJoint(kind)}`;
}

/** Slider range: the joint limits when both exist, else a generous default per kind. */
export function poseRange(joint: MotionJoint): { readonly min: number; readonly max: number } {
  if (joint.min !== null && joint.max !== null) return { min: joint.min, max: joint.max };
  if (joint.kind === 'slider') {
    return { min: joint.min ?? -100, max: joint.max ?? 100 };
  }
  return { min: joint.min ?? -180, max: joint.max ?? 180 };
}

/** Does the joint have a key within 1 ms of `timeSec`? */
export function hasKeyAt(
  motion: MotionProjectData | undefined,
  jointId: NodeId,
  timeSec: number,
): boolean {
  const track = motion?.tracks.find((t) => t.jointId === jointId);
  return track?.keys.some((k) => Math.abs(k.t - timeSec) <= 0.001) ?? false;
}
