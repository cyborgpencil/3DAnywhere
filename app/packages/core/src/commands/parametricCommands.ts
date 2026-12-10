import type { NodeId } from '../document/ids';
import { createDefaultSketchLayer } from '../document/layers';
import type { ParametricObjectInstance, ParametricValues } from '../document/parametricTypes';
import type {
  ComponentNode,
  CutFeature,
  ExtrudeFeature,
  Feature,
  PlaneNode,
  ProjectDocument,
  SketchConstraint,
  SketchEntity,
  SketchNode,
} from '../document/types';
import { createCommand } from './createCommand';
import { castDraft, type Draft } from './immer';
import type { Command } from './types';

export type ParametricPlaneBuildSpec = {
  readonly id: NodeId;
  readonly name: string;
  readonly offsetMm: number;
};

export type ParametricRectBuildSpec = {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
};

export type ParametricSketchBuildSpec = {
  readonly id: NodeId;
  readonly name: string;
  readonly planeId: NodeId | null;
  readonly rects: readonly ParametricRectBuildSpec[];
};

export type ParametricFeatureBuildSpec = {
  readonly id: NodeId;
  readonly name: string;
  readonly op: 'new' | 'add' | 'cut';
  readonly sketchId: NodeId;
  readonly distanceMm: number;
  readonly negative?: boolean | undefined;
};

export type ApplyParametricObjectInput = {
  readonly instanceId: NodeId;
  readonly definitionId: string;
  readonly name: string;
  readonly componentId: NodeId;
  readonly values: ParametricValues;
  readonly updatedAt: number;
  readonly planes: readonly ParametricPlaneBuildSpec[];
  readonly sketches: readonly ParametricSketchBuildSpec[];
  readonly features: readonly ParametricFeatureBuildSpec[];
};

function requireComponent(
  draft: Draft<ProjectDocument>,
  componentId: NodeId,
): Draft<ComponentNode> {
  const node = draft.nodes[componentId];
  if (node?.kind !== 'component') {
    throw new Error(`Node "${componentId}" is not a component.`);
  }
  return node;
}

function findBaseXyPlaneId(draft: Draft<ProjectDocument>, component: Draft<ComponentNode>): NodeId {
  for (const childId of component.childIds) {
    const n = draft.nodes[childId];
    if (n?.kind === 'plane' && n.source.kind === 'base' && n.source.plane === 'XY') {
      return n.id;
    }
  }
  for (const n of Object.values(draft.nodes)) {
    if (n.kind === 'plane' && n.source.kind === 'base' && n.source.plane === 'XY') {
      return n.id;
    }
  }
  throw new Error('Base XY plane is missing.');
}

function addRectToSketch(
  entities: Record<NodeId, SketchEntity>,
  constraints: Record<NodeId, SketchConstraint>,
  seed: string,
  rect: ParametricRectBuildSpec,
  layerId: NodeId,
): void {
  const coords: readonly [number, number][] = [
    [rect.x, rect.y],
    [rect.x + rect.w, rect.y],
    [rect.x + rect.w, rect.y + rect.h],
    [rect.x, rect.y + rect.h],
  ];
  const pIds = coords.map((_, i) => `${seed}-p${String(i)}`);
  coords.forEach(([xMm, yMm], i) => {
    const pid = pIds[i];
    if (pid) entities[pid] = { id: pid, kind: 'point', xMm, yMm, construction: false, layerId };
  });
  const lIds = [0, 1, 2, 3].map((i) => `${seed}-l${String(i)}`);
  lIds.forEach((lid, i) => {
    const startPointId = pIds[i];
    const endPointId = pIds[(i + 1) % 4];
    if (startPointId && endPointId) {
      entities[lid] = {
        id: lid,
        kind: 'line',
        startPointId,
        endPointId,
        construction: false,
        layerId,
      };
    }
  });
  const [l0, l1, l2, l3] = lIds;
  if (l0 && l1 && l2 && l3) {
    constraints[`${seed}-ch0`] = { id: `${seed}-ch0`, kind: 'horizontal', entityIds: [l0] };
    constraints[`${seed}-cv1`] = { id: `${seed}-cv1`, kind: 'vertical', entityIds: [l1] };
    constraints[`${seed}-ch2`] = { id: `${seed}-ch2`, kind: 'horizontal', entityIds: [l2] };
    constraints[`${seed}-cv3`] = { id: `${seed}-cv3`, kind: 'vertical', entityIds: [l3] };
  }
}

function createOffsetPlane(
  spec: ParametricPlaneBuildSpec,
  parentId: NodeId,
  baseXyId: NodeId,
): PlaneNode {
  return {
    id: spec.id,
    kind: 'plane',
    name: spec.name,
    parentId,
    visible: true,
    locked: false,
    originMm: { x: 0, y: 0, z: spec.offsetMm },
    normal: { x: 0, y: 0, z: 1 },
    xAxis: { x: 1, y: 0, z: 0 },
    source: { kind: 'offset', referencePlaneId: baseXyId, offsetMm: spec.offsetMm },
  };
}

function createSketchNode(
  spec: ParametricSketchBuildSpec,
  parentId: NodeId,
  baseXyId: NodeId,
): SketchNode {
  const layer = createDefaultSketchLayer();
  const entities: Record<NodeId, SketchEntity> = {};
  const constraints: Record<NodeId, SketchConstraint> = {};
  spec.rects.forEach((rect, idx) => {
    addRectToSketch(entities, constraints, `${spec.id}-r${String(idx)}`, rect, layer.id);
  });
  return {
    id: spec.id,
    kind: 'sketch',
    name: spec.name,
    parentId,
    visible: false,
    locked: false,
    planeId: spec.planeId ?? baseXyId,
    layers: [layer],
    activeLayerId: layer.id,
    entities,
    dimensions: {},
    constraints,
  };
}

function createParamFeature(spec: ParametricFeatureBuildSpec): Feature {
  if (spec.op === 'cut') {
    const feat: CutFeature = {
      id: spec.id,
      kind: 'cut',
      name: spec.name,
      suppressed: false,
      sketchId: spec.sketchId,
      profileId: null,
      distanceMm: spec.distanceMm,
      direction: spec.negative === false ? 'positive' : 'negative',
      targetBodyIds: [],
    };
    return feat;
  }
  const feat: ExtrudeFeature = {
    id: spec.id,
    kind: 'extrude',
    name: spec.name,
    suppressed: false,
    sketchId: spec.sketchId,
    profileId: null,
    distanceMm: spec.distanceMm,
    direction: 'positive',
    operation: spec.op === 'add' ? 'join' : 'new-body',
  };
  return feat;
}

function removeOwnedArtifacts(
  draft: Draft<ProjectDocument>,
  component: Draft<ComponentNode>,
  prev: ParametricObjectInstance,
): number {
  const featSet = new Set(prev.ownedFeatureIds);
  const firstIdx = component.features.findIndex((f) => featSet.has(f.id));
  component.features = component.features.filter((f) => !featSet.has(f.id));
  const nodeDrop = new Set<NodeId>([...prev.ownedPlaneIds, ...prev.ownedSketchIds]);
  for (const childId of component.childIds) {
    const n = draft.nodes[childId];
    if (n?.kind === 'body' && n.sourceFeatureId && featSet.has(n.sourceFeatureId)) {
      nodeDrop.add(childId);
    }
  }
  component.childIds = component.childIds.filter((id) => !nodeDrop.has(id));
  for (const id of nodeDrop) {
    Reflect.deleteProperty(draft.nodes, id);
  }
  if (draft.activeSketchId && nodeDrop.has(draft.activeSketchId)) {
    draft.activeSketchId = null;
  }
  return firstIdx;
}

/** Creates or regenerates a parametric addon instance in one atomic undoable command. */
export function applyParametricObjectCommand(input: ApplyParametricObjectInput): Command {
  return createCommand('parametric.apply', `Generate ${input.name}`, (draft) => {
    const component = requireComponent(draft, input.componentId);
    const baseXyId = findBaseXyPlaneId(draft, component);
    const existingList = draft.parametricObjects ?? [];
    const existingIdx = existingList.findIndex((item) => item.id === input.instanceId);
    const prev = existingIdx >= 0 ? existingList[existingIdx] : undefined;
    const insertIdx = prev ? removeOwnedArtifacts(draft, component, prev) : -1;

    for (const p of input.planes) {
      draft.nodes[p.id] = castDraft(createOffsetPlane(p, input.componentId, baseXyId));
      component.childIds.push(p.id);
    }
    for (const s of input.sketches) {
      draft.nodes[s.id] = castDraft(createSketchNode(s, input.componentId, baseXyId));
      component.childIds.push(s.id);
    }
    const newFeatures = input.features.map((f) => castDraft(createParamFeature(f)));
    if (insertIdx >= 0 && insertIdx <= component.features.length) {
      component.features.splice(insertIdx, 0, ...newFeatures);
    } else {
      component.features.push(...newFeatures);
    }

    const nextInstance: ParametricObjectInstance = {
      id: input.instanceId,
      definitionId: input.definitionId,
      name: input.name,
      values: { ...input.values },
      componentId: input.componentId,
      ownedPlaneIds: input.planes.map((p) => p.id),
      ownedSketchIds: input.sketches.map((s) => s.id),
      ownedFeatureIds: input.features.map((f) => f.id),
      updatedAt: input.updatedAt,
    };
    const nextList = [...existingList];
    if (existingIdx >= 0) nextList[existingIdx] = castDraft(nextInstance);
    else nextList.push(castDraft(nextInstance));
    draft.parametricObjects = castDraft(nextList);
    draft.activeSketchId = null;
  });
}

/** Removes a parametric addon instance record (and optionally its generated geometry). */
export function removeParametricObjectCommand(
  instanceId: NodeId,
  deleteGeometry: boolean,
): Command {
  return createCommand('parametric.remove', 'Remove parametric object', (draft) => {
    const list = draft.parametricObjects ?? [];
    const target = list.find((item) => item.id === instanceId);
    if (!target) return;
    if (deleteGeometry) {
      const comp = draft.nodes[target.componentId];
      if (comp?.kind === 'component') {
        removeOwnedArtifacts(draft, comp, target);
      }
    }
    draft.parametricObjects = castDraft(list.filter((item) => item.id !== instanceId));
  });
}
