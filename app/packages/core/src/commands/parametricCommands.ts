import type { NodeId } from '../document/ids';
import { createDefaultSketchLayer } from '../document/layers';
import type { ParametricObjectInstance, ParametricValues } from '../document/parametricTypes';
import type {
  CircularPatternFeature,
  ComponentNode,
  CutFeature,
  ExtrudeFeature,
  Feature,
  HoleFeature,
  LoftFeature,
  PlaneNode,
  ProjectDocument,
  RevolveAxis,
  RevolveFeature,
  SketchConstraint,
  SketchEntity,
  SketchNode,
  SweepFeature,
  SweepHelixSpec,
  Vec2Mm,
  Vec3Mm,
} from '../document/types';
import { createCommand } from './createCommand';
import { castDraft, type Draft } from './immer';
import {
  removeOwnedArtifacts,
  removeParametricObjectCommand,
  renameParametricObjectCommand,
} from './parametricManageCommands';
import {
  buildParametricFeatureRemap,
  remapDownstreamAfterParametricUpdate,
} from './parametricRemap';

export { removeParametricObjectCommand, renameParametricObjectCommand };
import {
  addChamferedRectToSketch,
  addCircleToSketch,
  addContourToSketch,
  addPolygonToSketch,
  addRoundedRectToSketch,
  type ParametricChamferedRectBuildSpec,
  type ParametricCircleBuildSpec,
  type ParametricContourBuildSpec,
  type ParametricPolygonBuildSpec,
  type ParametricRoundedRectBuildSpec,
} from './parametricSketchShapes';
import type { Command } from './types';

export type {
  ParametricChamferedRectBuildSpec,
  ParametricCircleBuildSpec,
  ParametricContourBuildSpec,
  ParametricContourPoint,
  ParametricContourSegment,
  ParametricPolygonBuildSpec,
  ParametricRoundedRectBuildSpec,
} from './parametricSketchShapes';

/** Base plane a generated plane or sketch hangs from (`XY` when absent). */
export type ParametricBasePlane = 'XY' | 'XZ' | 'YZ';

export type ParametricPlaneFrameSpec = {
  readonly originMm: Vec3Mm;
  readonly normal: Vec3Mm;
  readonly xAxis: Vec3Mm;
};

export type ParametricPlaneBuildSpec = {
  readonly id: NodeId;
  readonly name: string;
  /** Offset along the base plane normal (+Z for XY, +Y for XZ, +X for YZ). */
  readonly offsetMm: number;
  readonly base?: ParametricBasePlane | undefined;
  /** Optional explicit 3D frame; creates a free plane instead of an offset base plane. */
  readonly frame?: ParametricPlaneFrameSpec | undefined;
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
  /** Generated plane to sketch on; null sketches on the `base` plane. */
  readonly planeId: NodeId | null;
  readonly base?: ParametricBasePlane | undefined;
  readonly space?: '2d' | '3d' | undefined;
  readonly rects: readonly ParametricRectBuildSpec[];
  readonly circles?: readonly ParametricCircleBuildSpec[] | undefined;
  readonly polygons?: readonly ParametricPolygonBuildSpec[] | undefined;
  readonly roundedRects?: readonly ParametricRoundedRectBuildSpec[] | undefined;
  readonly chamferedRects?: readonly ParametricChamferedRectBuildSpec[] | undefined;
  readonly contours?: readonly ParametricContourBuildSpec[] | undefined;
  readonly axisLine?: { readonly start: Vec2Mm; readonly end: Vec2Mm } | undefined;
};

export type ParametricFeatureBuildSpec = {
  readonly id: NodeId;
  readonly name: string;
  readonly kind?:
    'extrude' | 'cut' | 'loft' | 'sweep' | 'hole' | 'revolve' | 'circular-pattern' | undefined;
  readonly op: 'new' | 'add' | 'cut';
  readonly sketchId: NodeId;
  readonly pathSketchId?: NodeId | undefined;
  readonly helix?: SweepHelixSpec | undefined;
  readonly hole?: Omit<HoleFeature, 'id' | 'name' | 'suppressed' | 'kind'> | undefined;
  readonly revolveAxis?: RevolveAxis | undefined;
  readonly patternBodyId?: NodeId | undefined;
  readonly patternCount?: number | undefined;
  readonly patternAxis?: 'x' | 'y' | 'z' | undefined;
  readonly patternResult?: 'new-bodies' | 'join' | undefined;
  readonly profileSketchIds?: readonly NodeId[] | undefined;
  readonly ruled?: boolean | undefined;
  readonly distanceMm: number;
  readonly negative?: boolean | undefined;
  /** Explicit direction; overrides `negative` (new, join and cut all honour it). */
  readonly direction?: 'positive' | 'negative' | undefined;
  /** Body to join into or cut: the feature id that last produced that body. */
  readonly targetFeatureId?: NodeId | undefined;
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

function findBasePlaneId(
  draft: Draft<ProjectDocument>,
  component: Draft<ComponentNode>,
  name: ParametricBasePlane,
): NodeId {
  for (const childId of component.childIds) {
    const n = draft.nodes[childId];
    if (n?.kind === 'plane' && n.source.kind === 'base' && n.source.plane === name) return n.id;
  }
  for (const n of Object.values(draft.nodes)) {
    if (n.kind === 'plane' && n.source.kind === 'base' && n.source.plane === name) return n.id;
  }
  throw new Error(`Base ${name} plane is missing.`);
}

type BasePlaneIds = Readonly<Record<ParametricBasePlane, NodeId>>;

function findBasePlaneIds(
  draft: Draft<ProjectDocument>,
  component: Draft<ComponentNode>,
  needed: ReadonlySet<ParametricBasePlane>,
): BasePlaneIds {
  const out: Record<ParametricBasePlane, NodeId> = { XY: '', XZ: '', YZ: '' };
  out.XY = findBasePlaneId(draft, component, 'XY');
  if (needed.has('XZ')) out.XZ = findBasePlaneId(draft, component, 'XZ');
  if (needed.has('YZ')) out.YZ = findBasePlaneId(draft, component, 'YZ');
  return out;
}

const BASE_PLANE_FRAMES: Readonly<
  Record<
    ParametricBasePlane,
    { readonly normal: PlaneNode['normal']; readonly xAxis: PlaneNode['xAxis'] }
  >
> = {
  XY: { normal: { x: 0, y: 0, z: 1 }, xAxis: { x: 1, y: 0, z: 0 } },
  XZ: { normal: { x: 0, y: 1, z: 0 }, xAxis: { x: 1, y: 0, z: 0 } },
  YZ: { normal: { x: 1, y: 0, z: 0 }, xAxis: { x: 0, y: 1, z: 0 } },
};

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
  baseIds: BasePlaneIds,
): PlaneNode {
  if (spec.frame) {
    return {
      id: spec.id,
      kind: 'plane',
      name: spec.name,
      parentId,
      visible: false,
      locked: false,
      originMm: spec.frame.originMm,
      normal: spec.frame.normal,
      xAxis: spec.frame.xAxis,
      source: { kind: 'free' },
    };
  }
  const base = spec.base ?? 'XY';
  const frame = BASE_PLANE_FRAMES[base];
  return {
    id: spec.id,
    kind: 'plane',
    name: spec.name,
    parentId,
    visible: false,
    locked: false,
    originMm: {
      x: frame.normal.x * spec.offsetMm,
      y: frame.normal.y * spec.offsetMm,
      z: frame.normal.z * spec.offsetMm,
    },
    normal: frame.normal,
    xAxis: frame.xAxis,
    source: { kind: 'offset', referencePlaneId: baseIds[base], offsetMm: spec.offsetMm },
  };
}

function createSketchNode(
  spec: ParametricSketchBuildSpec,
  parentId: NodeId,
  baseIds: BasePlaneIds,
): SketchNode {
  const layer = createDefaultSketchLayer();
  const entities: Record<NodeId, SketchEntity> = {};
  const constraints: Record<NodeId, SketchConstraint> = {};
  spec.rects.forEach((rect, idx) => {
    addRectToSketch(entities, constraints, `${spec.id}-r${String(idx)}`, rect, layer.id);
  });
  (spec.circles ?? []).forEach((c, idx) => {
    addCircleToSketch(entities, `${spec.id}-o${String(idx)}`, c, layer.id);
  });
  (spec.polygons ?? []).forEach((p, idx) => {
    addPolygonToSketch(entities, `${spec.id}-g${String(idx)}`, p, layer.id);
  });
  (spec.roundedRects ?? []).forEach((rr, idx) => {
    addRoundedRectToSketch(entities, `${spec.id}-q${String(idx)}`, rr, layer.id);
  });
  (spec.chamferedRects ?? []).forEach((cr, idx) => {
    addChamferedRectToSketch(entities, `${spec.id}-ch${String(idx)}`, cr, layer.id);
  });
  (spec.contours ?? []).forEach((ct, idx) => {
    addContourToSketch(entities, `${spec.id}-ct${String(idx)}`, ct, layer.id);
  });
  if (spec.axisLine) {
    const ax0 = `${spec.id}-ax0`;
    const ax1 = `${spec.id}-ax1`;
    entities[ax0] = {
      id: ax0,
      kind: 'point',
      xMm: spec.axisLine.start.x,
      yMm: spec.axisLine.start.y,
      construction: true,
      layerId: layer.id,
    };
    entities[ax1] = {
      id: ax1,
      kind: 'point',
      xMm: spec.axisLine.end.x,
      yMm: spec.axisLine.end.y,
      construction: true,
      layerId: layer.id,
    };
    entities[`${spec.id}-axis`] = {
      id: `${spec.id}-axis`,
      kind: 'line',
      startPointId: ax0,
      endPointId: ax1,
      construction: true,
      layerId: layer.id,
    };
  }
  return {
    id: spec.id,
    kind: 'sketch',
    name: spec.name,
    parentId,
    visible: false,
    locked: false,
    planeId: spec.planeId ?? baseIds[spec.base ?? 'XY'],
    ...(spec.space ? { space: spec.space } : {}),
    layers: [layer],
    activeLayerId: layer.id,
    entities,
    dimensions: {},
    constraints,
  };
}

function createRevolveOrPatternFeature(
  spec: ParametricFeatureBuildSpec,
  targets: readonly NodeId[],
): Feature | null {
  if (spec.kind === 'revolve') {
    const feat: RevolveFeature = {
      id: spec.id,
      name: spec.name,
      suppressed: false,
      kind: 'revolve',
      sketchId: spec.sketchId,
      profileId: spec.sketchId,
      axis: spec.revolveAxis ?? { kind: 'base', axis: 'z' },
      angleMode: 'full',
      angleDeg: 360,
      flip: false,
      operation: spec.op === 'add' ? 'join' : spec.op === 'cut' ? 'cut' : 'new-body',
      ...(spec.op !== 'new' && targets.length > 0 ? { targetBodyIds: targets } : {}),
    };
    return feat;
  }
  if (spec.kind === 'circular-pattern') {
    const feat: CircularPatternFeature = {
      id: spec.id,
      name: spec.name,
      suppressed: false,
      kind: 'circular-pattern',
      bodyId: spec.patternBodyId ?? spec.targetFeatureId ?? '',
      axis: { kind: 'base', axis: spec.patternAxis ?? 'z' },
      count: spec.patternCount ?? 2,
      totalAngleDeg: 360,
      result: spec.patternResult ?? 'new-bodies',
    };
    return feat;
  }
  return null;
}

function createParamFeature(spec: ParametricFeatureBuildSpec): Feature {
  const targets = spec.targetFeatureId ? [spec.targetFeatureId] : [];
  const revolvedOrPattern = createRevolveOrPatternFeature(spec, targets);
  if (revolvedOrPattern) return revolvedOrPattern;
  if (spec.kind === 'hole' && spec.hole) {
    const targetBodyId = spec.hole.targetBodyId ?? spec.targetFeatureId;
    return {
      id: spec.id,
      name: spec.name,
      suppressed: false,
      kind: 'hole',
      ...spec.hole,
      ...(targetBodyId ? { targetBodyId } : {}),
    };
  }
  if (spec.kind === 'sweep' && (spec.pathSketchId || spec.helix)) {
    const feat: SweepFeature = {
      id: spec.id,
      name: spec.name,
      suppressed: false,
      kind: 'sweep',
      profileSketchId: spec.sketchId,
      pathSketchId: spec.pathSketchId ?? spec.sketchId,
      ...(spec.helix ? { helix: spec.helix } : {}),
      operation: spec.op === 'add' ? 'join' : spec.op === 'cut' ? 'cut' : 'new-body',
      ...(spec.op !== 'new' && targets.length > 0 ? { targetBodyIds: targets } : {}),
    };
    return feat;
  }
  if (spec.kind === 'loft' || (spec.profileSketchIds && spec.profileSketchIds.length >= 2)) {
    const feat: LoftFeature = {
      id: spec.id,
      name: spec.name,
      suppressed: false,
      kind: 'loft',
      profileSketchIds: spec.profileSketchIds ?? [spec.sketchId],
      ruled: spec.ruled ?? true,
      operation: spec.op === 'add' ? 'join' : spec.op === 'cut' ? 'cut' : 'new-body',
      ...(spec.op !== 'new' && targets.length > 0 ? { targetBodyIds: targets } : {}),
    };
    return feat;
  }
  if (spec.op === 'cut') {
    const feat: CutFeature = {
      id: spec.id,
      kind: 'cut',
      name: spec.name,
      suppressed: false,
      sketchId: spec.sketchId,
      profileId: null,
      distanceMm: spec.distanceMm,
      direction: spec.direction ?? (spec.negative === false ? 'positive' : 'negative'),
      targetBodyIds: targets,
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
    direction: spec.direction ?? 'positive',
    operation: spec.op === 'add' ? 'join' : 'new-body',
    ...(spec.op === 'add' && targets.length > 0 ? { targetBodyIds: targets } : {}),
  };
  return feat;
}

/** Creates or regenerates a parametric addon instance in one atomic undoable command. */
export function applyParametricObjectCommand(input: ApplyParametricObjectInput): Command {
  return createCommand('parametric.apply', `Generate ${input.name}`, (draft) => {
    const component = requireComponent(draft, input.componentId);
    const needed = new Set<ParametricBasePlane>();
    for (const p of input.planes) needed.add(p.base ?? 'XY');
    for (const s of input.sketches) if (s.planeId === null) needed.add(s.base ?? 'XY');
    const baseIds = findBasePlaneIds(draft, component, needed);
    const existingList = draft.parametricObjects ?? [];
    const existingIdx = existingList.findIndex((item) => item.id === input.instanceId);
    const prev = existingIdx >= 0 ? existingList[existingIdx] : undefined;
    const prevFeatSet = prev ? new Set(prev.ownedFeatureIds) : null;
    const prevOwnedFeatures = prevFeatSet
      ? (component.features.filter((f) => prevFeatSet.has(f.id)) as Feature[])
      : [];
    const prevOwnedSketches = prev
      ? prev.ownedSketchIds
          .map((id) => draft.nodes[id])
          .filter((n): n is Draft<SketchNode> => n?.kind === 'sketch')
          .map((n) => ({ id: n.id, name: n.name }))
      : [];
    const insertIdx = prev ? removeOwnedArtifacts(draft, component, prev) : -1;

    for (const p of input.planes) {
      draft.nodes[p.id] = castDraft(createOffsetPlane(p, input.componentId, baseIds));
      component.childIds.push(p.id);
    }
    for (const s of input.sketches) {
      draft.nodes[s.id] = castDraft(createSketchNode(s, input.componentId, baseIds));
      component.childIds.push(s.id);
    }
    const builtFeatures = input.features.map((f) => createParamFeature(f));
    const newFeatures = builtFeatures.map((f) => castDraft(f));
    const insertedAt =
      insertIdx >= 0 && insertIdx <= component.features.length
        ? insertIdx
        : component.features.length;
    component.features.splice(insertedAt, 0, ...newFeatures);

    if (prevOwnedFeatures.length > 0) {
      const remap = buildParametricFeatureRemap(
        prevOwnedFeatures,
        builtFeatures,
        prevOwnedSketches,
        input.sketches.map((s) => ({ id: s.id, name: s.name })),
      );
      remapDownstreamAfterParametricUpdate(
        draft,
        component,
        insertedAt + builtFeatures.length,
        remap,
      );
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
