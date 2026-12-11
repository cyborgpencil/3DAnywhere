import type {
  MotionJoint,
  MotionJointKind,
  MotionKey,
  MotionProjectData,
  NodeId,
  ProjectDocument,
  Vec3,
} from '@3da/core';

export type MotionToolId = 'joint' | 'pose' | 'joints';
export type MotionAxisName = 'x' | 'y' | 'z';
export type MotionJointPreset = 'custom' | 'hinge' | 'latch' | 'slider';

export type MotionPartBounds = {
  readonly min: Vec3;
  readonly max: Vec3;
  readonly center: Vec3;
};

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
  readonly preset?: MotionJointPreset;
  readonly autoKeys?: boolean;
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

function appendUnsyncedFeatureParts(
  doc: ProjectDocument,
  coveredFeatures: ReadonlySet<NodeId>,
  out: MotionPartOption[],
): void {
  for (const node of Object.values(doc.nodes)) {
    if (node.kind !== 'component') continue;
    const tipToRoot = new Map<NodeId, NodeId>();
    const roots: { readonly rootId: NodeId; readonly name: string; tipId: NodeId }[] = [];
    const byRoot = new Map<
      NodeId,
      { readonly rootId: NodeId; readonly name: string; tipId: NodeId }
    >();
    for (const feat of node.features) {
      if (feat.suppressed) continue;
      if (
        (feat.kind === 'extrude' || feat.kind === 'loft') &&
        (feat.operation === undefined || feat.operation === 'new-body') &&
        !coveredFeatures.has(feat.id)
      ) {
        const entry = { rootId: feat.id, name: feat.name, tipId: feat.id };
        roots.push(entry);
        byRoot.set(feat.id, entry);
        tipToRoot.set(feat.id, feat.id);
      } else if (feat.kind === 'cut') {
        const target = feat.targetBodyIds[0];
        const rootId = target ? (tipToRoot.get(target) ?? target) : undefined;
        const entry = rootId ? byRoot.get(rootId) : undefined;
        if (entry) {
          tipToRoot.set(feat.id, entry.rootId);
          entry.tipId = feat.id;
        }
      }
    }
    for (const entry of roots) {
      if (!coveredFeatures.has(entry.tipId)) {
        out.push({ id: entry.tipId, name: entry.name, kind: 'body' });
      }
    }
  }
}

/** Bodies (and nested components, plus unsynced new-body features) a joint can connect. */
export function listMotionParts(doc: ProjectDocument): readonly MotionPartOption[] {
  const out: MotionPartOption[] = [];
  const coveredFeatures = new Set<NodeId>();
  for (const node of Object.values(doc.nodes)) {
    if (node.kind === 'body') {
      out.push({ id: node.id, name: node.name, kind: 'body' });
      if (node.sourceFeatureId) coveredFeatures.add(node.sourceFeatureId);
    } else if (node.kind === 'component' && node.id !== doc.activeComponentId) {
      out.push({ id: node.id, name: node.name, kind: 'component' });
    }
  }
  appendUnsyncedFeatureParts(doc, coveredFeatures, out);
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
    preset: kind === 'slider' ? 'slider' : 'custom',
    autoKeys: false,
  };
}

/** Rear +Y / bottom-Z hinge anchor for a lid or hinged cover from its part bounds. */
export function rearHingeAnchor(b: MotionPartBounds): Vec3 {
  return { x: b.center.x, y: b.max.y, z: b.min.z };
}

/** Front -Y / bottom-Z pivot anchor for a front latch from its part bounds. */
export function frontPivotAnchor(b: MotionPartBounds): Vec3 {
  return { x: b.center.x, y: b.min.y, z: b.min.z };
}

/** Applies a quick Hinge / Latch / Slider / Custom preset to a joint draft. */
export function applyJointPreset(
  draft: MotionJointDraft,
  preset: MotionJointPreset,
  bounds?: MotionPartBounds,
): MotionJointDraft {
  if (preset === 'hinge') {
    return {
      ...draft,
      kind: 'revolute',
      axis: 'x',
      flip: false,
      min: '-105',
      max: '0',
      preset: 'hinge',
      autoKeys: true,
      ...(bounds ? { anchor: rearHingeAnchor(bounds) } : {}),
    };
  }
  if (preset === 'latch') {
    return {
      ...draft,
      kind: 'revolute',
      axis: 'x',
      flip: false,
      min: '-75',
      max: '0',
      preset: 'latch',
      autoKeys: true,
      ...(bounds ? { anchor: frontPivotAnchor(bounds) } : {}),
    };
  }
  if (preset === 'slider') {
    return {
      ...draft,
      kind: 'slider',
      axis: 'x',
      flip: false,
      min: '0',
      max: '40',
      preset: 'slider',
      autoKeys: false,
    };
  }
  return { ...draft, preset: 'custom' };
}

/** Generates a staged open-hold-close keyframe cycle for a revolute or slider joint. */
export function buildSwingCycleKeys(joint: MotionJoint, durationSec = 5): readonly MotionKey[] {
  const dur = Math.max(1, durationSec);
  const openVal =
    (joint.min ?? -105) < 0 && (joint.max ?? 0) <= 0
      ? (joint.min ?? -105)
      : (joint.max ?? (joint.kind === 'slider' ? 30 : 90));
  const roundT = (frac: number): number => Math.round(dur * frac * 100) / 100;
  return [
    { t: 0, value: 0 },
    { t: roundT(0.25), value: openVal },
    { t: roundT(0.55), value: openVal },
    { t: roundT(0.85), value: 0 },
    { t: roundT(1), value: 0 },
  ];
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
