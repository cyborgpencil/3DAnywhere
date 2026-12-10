import type { NodeId } from './ids';
import type { MotionJoint, MotionProjectData, MotionTrack } from './motionTypes';
import type { ProjectDocument, Vec3 } from './types';

/** Column-major 4 x 4 matrix (16 numbers), the same layout as three.js `Matrix4.elements`. */
export type Mat4Elements = readonly number[];

const DEG = Math.PI / 180;

export function identityMat4(): number[] {
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}

export function isIdentityMat4(m: Mat4Elements): boolean {
  const id = identityMat4();
  return id.every((v, i) => Math.abs((m[i] ?? 0) - v) < 1e-9);
}

/** `a * b` for column-major matrices (b applies first). */
export function multiplyMat4(a: Mat4Elements, b: Mat4Elements): number[] {
  const out = new Array<number>(16).fill(0);
  for (let col = 0; col < 4; col += 1) {
    for (let row = 0; row < 4; row += 1) {
      let sum = 0;
      for (let k = 0; k < 4; k += 1) {
        sum += (a[k * 4 + row] ?? 0) * (b[col * 4 + k] ?? 0);
      }
      out[col * 4 + row] = sum;
    }
  }
  return out;
}

export function normalizeAxis(axis: Vec3): Vec3 {
  const len = Math.hypot(axis.x, axis.y, axis.z);
  if (!(len > 1e-12)) return { x: 0, y: 0, z: 1 };
  return { x: axis.x / len, y: axis.y / len, z: axis.z / len };
}

/** Rotation by `angleDeg` about the line through `anchor` along `axis` (right-handed). */
export function rotationAboutAxisMat4(anchor: Vec3, axis: Vec3, angleDeg: number): number[] {
  const k = normalizeAxis(axis);
  const rad = angleDeg * DEG;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const t = 1 - c;
  const r00 = t * k.x * k.x + c;
  const r01 = t * k.x * k.y - s * k.z;
  const r02 = t * k.x * k.z + s * k.y;
  const r10 = t * k.x * k.y + s * k.z;
  const r11 = t * k.y * k.y + c;
  const r12 = t * k.y * k.z - s * k.x;
  const r20 = t * k.x * k.z - s * k.y;
  const r21 = t * k.y * k.z + s * k.x;
  const r22 = t * k.z * k.z + c;
  // p' = R (p - a) + a  =>  translation = a - R a
  const tx = anchor.x - (r00 * anchor.x + r01 * anchor.y + r02 * anchor.z);
  const ty = anchor.y - (r10 * anchor.x + r11 * anchor.y + r12 * anchor.z);
  const tz = anchor.z - (r20 * anchor.x + r21 * anchor.y + r22 * anchor.z);
  return [r00, r10, r20, 0, r01, r11, r21, 0, r02, r12, r22, 0, tx, ty, tz, 1];
}

export function translationAlongAxisMat4(axis: Vec3, distanceMm: number): number[] {
  const k = normalizeAxis(axis);
  const m = identityMat4();
  m[12] = k.x * distanceMm;
  m[13] = k.y * distanceMm;
  m[14] = k.z * distanceMm;
  return m;
}

/** Clamps a pose value to the joint limits (null limit = open). */
export function clampJointValue(joint: MotionJoint, value: number): number {
  if (joint.kind === 'fixed') return 0;
  let v = Number.isFinite(value) ? value : 0;
  if (joint.min !== null && v < joint.min) v = joint.min;
  if (joint.max !== null && v > joint.max) v = joint.max;
  return v;
}

/** Pose value of a joint at `timeSec`: linear between keys, held before the first and after the last. */
export function evaluateTrackValue(
  joint: MotionJoint,
  track: MotionTrack | undefined,
  timeSec: number,
): number {
  const keys = track?.keys ?? [];
  const first = keys[0];
  const last = keys[keys.length - 1];
  if (!first || !last) return clampJointValue(joint, joint.value);
  if (timeSec <= first.t) return clampJointValue(joint, first.value);
  if (timeSec >= last.t) return clampJointValue(joint, last.value);
  for (let i = 1; i < keys.length; i += 1) {
    const b = keys[i];
    const a = keys[i - 1];
    if (!a || !b || timeSec > b.t) continue;
    const span = b.t - a.t;
    const f = span > 0 ? (timeSec - a.t) / span : 1;
    return clampJointValue(joint, a.value + (b.value - a.value) * f);
  }
  return clampJointValue(joint, last.value);
}

/** Body node ids a part covers: the body itself, or every body under a component or assembly. */
export function motionBodiesUnder(doc: ProjectDocument, nodeId: NodeId): readonly NodeId[] {
  const out: NodeId[] = [];
  const seen = new Set<NodeId>();
  const visit = (id: NodeId): void => {
    if (seen.has(id)) return;
    seen.add(id);
    const node = doc.nodes[id];
    if (!node) return;
    if (node.kind === 'body') {
      out.push(id);
    } else if (node.kind === 'component' || node.kind === 'assembly' || node.kind === 'folder') {
      for (const child of node.childIds) visit(child);
    }
  };
  visit(nodeId);
  return out;
}

/** Local joint motion in the rest frame: rotation about the anchor/axis or a slide along the axis. */
export function jointLocalMatrix(joint: MotionJoint, value: number): number[] {
  if (joint.kind === 'revolute') return rotationAboutAxisMat4(joint.anchor, joint.axis, value);
  if (joint.kind === 'slider') return translationAlongAxisMat4(joint.axis, value);
  return identityMat4();
}

export type MotionPoseOverrides = Readonly<Record<NodeId, number>>;

/**
 * Open-chain forward kinematics. Returns the world matrix of every body that a joint moves (bodies at
 * rest are left out). `poseOverrides` replaces a joint's keyed value (a live pose preview). A joint
 * that would close a loop is skipped, so a bad document never hangs the viewer.
 */
export function evaluateMotionTransforms(
  doc: ProjectDocument,
  timeSec: number,
  poseOverrides?: MotionPoseOverrides,
): ReadonlyMap<NodeId, readonly number[]> {
  const motion = doc.motion;
  const result = new Map<NodeId, readonly number[]>();
  if (!motion || motion.joints.length === 0) return result;
  const allJoints = motion.joints;
  const tracks = new Map<NodeId, MotionTrack>(motion.tracks.map((t) => [t.jointId, t]));
  const childSets = new Map<NodeId, Set<NodeId>>();
  for (const joint of allJoints) {
    childSets.set(joint.id, new Set(motionBodiesUnder(doc, joint.childId)));
  }
  const bodyMatrix = new Map<NodeId, readonly number[]>();
  const visiting = new Set<NodeId>();

  const jointMatrix = (joint: MotionJoint): readonly number[] => {
    const raw =
      poseOverrides?.[joint.id] ?? evaluateTrackValue(joint, tracks.get(joint.id), timeSec);
    const local = jointLocalMatrix(joint, clampJointValue(joint, raw));
    const parentBody = motionBodiesUnder(doc, joint.parentId)[0];
    const parent = parentBody === undefined ? identityMat4() : matrixOfBody(parentBody);
    return multiplyMat4(parent, local);
  };

  function matrixOfBody(bodyId: NodeId): readonly number[] {
    const cached = bodyMatrix.get(bodyId);
    if (cached) return cached;
    if (visiting.has(bodyId)) return identityMat4();
    visiting.add(bodyId);
    let best: MotionJoint | null = null;
    let bestSize = Infinity;
    for (const joint of allJoints) {
      const set = childSets.get(joint.id);
      if (set?.has(bodyId) && set.size < bestSize) {
        best = joint;
        bestSize = set.size;
      }
    }
    const matrix = best ? jointMatrix(best) : identityMat4();
    visiting.delete(bodyId);
    bodyMatrix.set(bodyId, matrix);
    return matrix;
  }

  for (const set of childSets.values()) {
    for (const bodyId of set) {
      const m = matrixOfBody(bodyId);
      if (!isIdentityMat4(m)) result.set(bodyId, m);
    }
  }
  return result;
}

/** Joints in creation order with their keyed value at `timeSec` (for the pose sliders). */
export function evaluateJointValues(
  motion: MotionProjectData | undefined,
  timeSec: number,
): ReadonlyMap<NodeId, number> {
  const out = new Map<NodeId, number>();
  if (!motion) return out;
  const tracks = new Map<NodeId, MotionTrack>(motion.tracks.map((t) => [t.jointId, t]));
  for (const joint of motion.joints) {
    out.set(joint.id, evaluateTrackValue(joint, tracks.get(joint.id), timeSec));
  }
  return out;
}
