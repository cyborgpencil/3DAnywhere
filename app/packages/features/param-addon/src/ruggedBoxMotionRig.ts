import type {
  BodyNode,
  Feature,
  MotionJoint,
  MotionKey,
  MotionProjectData,
  MotionTrack,
  NodeId,
  ParametricObjectInstance,
  ProjectDocument,
} from '@3da/core';
import { RUGGED_BOX_DEFINITION } from './builtinDefinitions';
import { r3 } from './ruggedBoxDims';
import { readRuggedDims } from './ruggedBoxPlan';

const ANIMATION_DURATION_SEC = 5;

export function isAnimatableBoxDefinition(definitionId: string): boolean {
  return definitionId === RUGGED_BOX_DEFINITION.id;
}

type BoxRigBodies = {
  readonly bottomBodyId: NodeId;
  readonly lidBodyId: NodeId;
  readonly latchArms: readonly { readonly id: NodeId; readonly name: string }[];
  readonly lidHardwareIds: readonly NodeId[];
};

function findOwnedFeaturesById(
  doc: ProjectDocument,
  instance: ParametricObjectInstance,
): ReadonlyMap<NodeId, Feature> {
  const comp = doc.nodes[instance.componentId];
  const map = new Map<NodeId, Feature>();
  if (comp?.kind !== 'component') return map;
  const owned = new Set(instance.ownedFeatureIds);
  for (const feat of comp.features) {
    if (owned.has(feat.id)) map.set(feat.id, feat);
  }
  return map;
}

function traceLiveBodyTips(
  instance: ParametricObjectInstance,
  feats: ReadonlyMap<NodeId, Feature>,
): ReadonlyMap<NodeId, NodeId> {
  const tipToRoot = new Map<NodeId, NodeId>();
  const rootToTip = new Map<NodeId, NodeId>();
  for (const featId of instance.ownedFeatureIds) {
    const feat = feats.get(featId);
    if (!feat || feat.suppressed) continue;
    if (
      (feat.kind === 'extrude' || feat.kind === 'loft') &&
      (feat.operation === undefined || feat.operation === 'new-body')
    ) {
      tipToRoot.set(feat.id, feat.id);
      rootToTip.set(feat.id, feat.id);
    } else if (feat.kind === 'cut') {
      const target = feat.targetBodyIds[0];
      const root = target ? (tipToRoot.get(target) ?? target) : undefined;
      if (root) {
        tipToRoot.set(feat.id, root);
        rootToTip.set(root, feat.id);
      }
    }
  }
  return rootToTip;
}

function resolveBoxBodies(
  doc: ProjectDocument,
  instance: ParametricObjectInstance,
): BoxRigBodies | null {
  const feats = findOwnedFeaturesById(doc, instance);
  if (feats.size === 0) return null;
  const rootToTip = traceLiveBodyTips(instance, feats);

  const bodyBySourceFeature = new Map<NodeId, BodyNode>();
  for (const node of Object.values(doc.nodes)) {
    if (node.kind === 'body' && node.sourceFeatureId) {
      bodyBySourceFeature.set(node.sourceFeatureId, node);
    }
  }

  let bottomBodyId: NodeId | null = null;
  let lidBodyId: NodeId | null = null;
  const latchArms: { readonly id: NodeId; readonly name: string }[] = [];
  const lidHardwareIds: NodeId[] = [];

  for (const featId of instance.ownedFeatureIds) {
    const feat = feats.get(featId);
    if (!feat) continue;
    const liveTipId = rootToTip.get(featId) ?? featId;
    const targetId =
      bodyBySourceFeature.get(liveTipId)?.id ?? bodyBySourceFeature.get(featId)?.id ?? liveTipId;
    if (
      !bottomBodyId &&
      (feat.name === 'Bottom Angle Break' ||
        feat.name === 'Bottom Edge Chamfer' ||
        feat.name === 'Bottom Shell')
    ) {
      bottomBodyId = targetId;
    } else if (!lidBodyId && feat.name === 'Top Shell') {
      lidBodyId = targetId;
    } else if (/^Latch Arm \d+$/.test(feat.name)) {
      latchArms.push({ id: targetId, name: feat.name });
    } else if (/^Latch \d+ Top Screw/.test(feat.name)) {
      lidHardwareIds.push(targetId);
    }
  }

  if (!bottomBodyId || !lidBodyId) return null;
  return { bottomBodyId, lidBodyId, latchArms, lidHardwareIds };
}

function addJointWithKeys(
  joints: MotionJoint[],
  tracks: MotionTrack[],
  joint: MotionJoint,
  keys: readonly MotionKey[],
): void {
  joints.push(joint);
  if (keys.length > 0) {
    tracks.push({ jointId: joint.id, keys: [...keys] });
  }
}

function appendLatchAndFastenerJoints(
  joints: MotionJoint[],
  tracks: MotionTrack[],
  bodies: BoxRigBodies,
  dims: {
    readonly latchStyle: string;
    readonly midX: number;
    readonly latchY: number;
    readonly pT: number;
    readonly pB: number;
  },
  prefix: string,
): void {
  const isClip = dims.latchStyle === 'clip';
  const latchOpenDeg = isClip ? -75 : 75;
  const latchMin = isClip ? -75 : 0;
  const latchMax = isClip ? 0 : 75;
  const latchParentId = isClip ? bodies.lidBodyId : bodies.bottomBodyId;
  const latchZ = isClip ? dims.pT : dims.pB;

  bodies.latchArms.forEach((arm, idx) => {
    addJointWithKeys(
      joints,
      tracks,
      {
        id: `${prefix}-latch-${String(idx + 1)}`,
        name: `${arm.name} Pivot`,
        kind: 'revolute',
        parentId: latchParentId,
        childId: arm.id,
        anchor: { x: dims.midX, y: dims.latchY, z: latchZ },
        axis: { x: 1, y: 0, z: 0 },
        min: latchMin,
        max: latchMax,
        value: 0,
      },
      [
        { t: 0, value: 0 },
        { t: 1.0, value: latchOpenDeg },
        { t: 3.8, value: latchOpenDeg },
        { t: 4.8, value: 0 },
        { t: 5.0, value: 0 },
      ],
    );
  });

  bodies.lidHardwareIds.forEach((hwId, idx) => {
    addJointWithKeys(
      joints,
      tracks,
      {
        id: `${prefix}-lid-hw-${String(idx + 1)}`,
        name: `Lid Fastener ${String(idx + 1)}`,
        kind: 'fixed',
        parentId: bodies.lidBodyId,
        childId: hwId,
        anchor: { x: dims.midX, y: dims.latchY, z: dims.pT },
        axis: { x: 1, y: 0, z: 0 },
        min: null,
        max: null,
        value: 0,
      },
      [],
    );
  });
}

/**
 * Builds a staged 5 s motion rig for a generated Rugged Storage Box:
 * latches swing outward about their modeled pivot pins first, then the lid opens 105° about
 * its rear hinge axis, holds open briefly, closes back down, and latches re-engage.
 */
export function buildRuggedBoxMotionRig(
  doc: ProjectDocument,
  instance: ParametricObjectInstance,
): MotionProjectData | null {
  if (!isAnimatableBoxDefinition(instance.definitionId)) return null;
  const bodies = resolveBoxBodies(doc, instance);
  if (!bodies) return null;

  const c = readRuggedDims(instance.values);
  const k = c.k;
  const axY = r3(c.Ol + c.lipOff + 4.5 * k);
  const pT = r3(c.hb + 7 * k);
  const span = c.latchStyle === 'clip' ? 16 * k : 22 * k;
  const pB = r3(pT - span);
  const latchY = r3(-(c.lipOff + 4 * k));
  const midX = r3(c.Ow / 2);

  const joints: MotionJoint[] = [];
  const tracks: MotionTrack[] = [];
  const prefix = `box-rig-${instance.id}`;

  addJointWithKeys(
    joints,
    tracks,
    {
      id: `${prefix}-lid`,
      name: 'Lid Rear Hinge',
      kind: 'revolute',
      parentId: bodies.bottomBodyId,
      childId: bodies.lidBodyId,
      anchor: { x: midX, y: axY, z: c.hb },
      axis: { x: 1, y: 0, z: 0 },
      min: -105,
      max: 0,
      value: 0,
    },
    [
      { t: 0, value: 0 },
      { t: 0.8, value: 0 },
      { t: 2.2, value: -105 },
      { t: 2.8, value: -105 },
      { t: 4.0, value: 0 },
      { t: 5.0, value: 0 },
    ],
  );

  appendLatchAndFastenerJoints(
    joints,
    tracks,
    bodies,
    { latchStyle: c.latchStyle, midX, latchY, pT, pB },
    prefix,
  );

  return { durationSec: ANIMATION_DURATION_SEC, joints, tracks };
}
