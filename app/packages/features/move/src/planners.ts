import {
  addNodeCommand,
  breakProjectionLinkCommand,
  findBreakLinkTargets,
  isFeatureEnabled,
  isIdentityScale,
  isUniformScale,
  isZeroVec3Deg,
  rotateVec3EulerDeg,
  setSketchPlaneCommand,
  syncSketchReferencesCommand,
  transformPlaneCommand,
  translatePlaneCommand,
  type BodyNode,
  type Command,
  type Feature,
  type IdGenerator,
  type NodeId,
  type PlaneNode,
  type ProjectDocument,
  type SketchNode,
  type Vec3,
  type Vec3Mm,
} from '@3da/core';
import { getEntityDisplayName, type SketchSolver } from '@3da/sketch';
import { solveEntityMove } from './entityMove';
import { normalComponent, sketchPlane, worldToPlaneDelta } from './geometry';
import { failure, type MoveOptions, type MovePlan, type ResolvedPlaneFrameInput } from './types';

function normalize(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  return len > 1e-12 ? { x: v.x / len, y: v.y / len, z: v.z / len } : v;
}

function describeMany(names: readonly string[], noun: string): string {
  const [first] = names;
  return names.length === 1 && first !== undefined ? first : `${String(names.length)} ${noun}`;
}

function findOwningSolidFeature(features: readonly Feature[], id: NodeId): Feature | undefined {
  const exact = features.find((f) => f.id === id && f.kind !== 'move');
  if (exact) return exact;
  const dot = id.lastIndexOf('.');
  if (dot <= 0) return undefined;
  const baseId = id.slice(0, dot);
  const base = features.find((f) => f.id === baseId && f.kind !== 'move');
  if (
    base &&
    (base.kind === 'split' || base.kind === 'linear-pattern' || base.kind === 'circular-pattern')
  ) {
    return base;
  }
  return undefined;
}

function findImportedBodyNode(doc: ProjectDocument, id: NodeId): BodyNode | undefined {
  const direct = doc.nodes[id];
  if (direct?.kind === 'body' && direct.sourceFeatureId === null) return direct;
  if (id.startsWith('mesh:') || id.startsWith('import:')) {
    const stripped = id.slice(id.indexOf(':') + 1);
    const node = doc.nodes[stripped];
    if (node?.kind === 'body' && node.sourceFeatureId === null) return node;
  }
  return undefined;
}

/** Per-type adapter: solids are transformed by the kernel (or imported display replay) when the timeline replays the Move row. */
export function planSolidMove(
  doc: ProjectDocument,
  featureIds: readonly NodeId[],
  delta: Vec3Mm,
  rotationDeg?: Vec3,
  scaleFactor?: Vec3,
  pivotMm?: Vec3Mm | null,
): MovePlan {
  const component = doc.nodes[doc.activeComponentId];
  const features = component?.kind === 'component' ? component.features : [];
  const names: string[] = [];
  const normalizedTargetIds: NodeId[] = [];
  for (const id of featureIds) {
    const feature = findOwningSolidFeature(features, id);
    if (feature !== undefined) {
      const body = Object.values(doc.nodes).find(
        (n) => n.kind === 'body' && n.sourceFeatureId === id,
      );
      if (body?.locked === true) return failure('locked', `${body.name} is locked.`);
      names.push(body?.name ?? feature.name);
      normalizedTargetIds.push(id);
      continue;
    }
    const importedBody = findImportedBodyNode(doc, id);
    if (importedBody === undefined) {
      return failure('missing', 'That solid is no longer in the model.');
    }
    if (importedBody.locked) return failure('locked', `${importedBody.name} is locked.`);
    names.push(importedBody.name);
    normalizedTargetIds.push(importedBody.id);
  }
  const hasRot = !isZeroVec3Deg(rotationDeg);
  const hasScale = scaleFactor !== undefined && !isIdentityScale(scaleFactor);
  if (scaleFactor !== undefined && !isIdentityScale(scaleFactor)) {
    const valid =
      Number.isFinite(scaleFactor.x) &&
      Number.isFinite(scaleFactor.y) &&
      Number.isFinite(scaleFactor.z) &&
      scaleFactor.x > 0 &&
      scaleFactor.y > 0 &&
      scaleFactor.z > 0;
    if (!valid) return failure('rejected', 'Scale factors must be positive numbers.');
    if (!isUniformScale(scaleFactor) && !isFeatureEnabled('nonUniformBrepScale')) {
      return failure('rejected', 'Enable Uniform scale to apply scaling to CAD solids.');
    }
  }
  const hasPivot =
    pivotMm !== undefined &&
    pivotMm !== null &&
    Number.isFinite(pivotMm.x) &&
    Number.isFinite(pivotMm.y) &&
    Number.isFinite(pivotMm.z);
  return {
    ok: true,
    step: {
      targetKind: 'solid',
      targetIds: normalizedTargetIds,
      deltaMm: delta,
      ...(hasRot ? { rotationDeg } : {}),
      ...(hasScale ? { scale: scaleFactor } : {}),
      ...(hasPivot ? { pivotMm: { ...pivotMm } } : {}),
      commands: [],
      description: describeMany(names, 'solids'),
    },
  };
}

type PlaneUse = {
  readonly plane: PlaneNode;
  readonly sketches: readonly SketchNode[];
};

function groupByPlane(doc: ProjectDocument, sketches: readonly SketchNode[]): PlaneUse[] {
  const uses = new Map<NodeId, { plane: PlaneNode; sketches: SketchNode[] }>();
  for (const sketch of sketches) {
    const plane = sketchPlane(doc, sketch.id);
    if (plane === null) continue;
    const entry = uses.get(plane.id) ?? { plane, sketches: [] };
    entry.sketches.push(sketch);
    uses.set(plane.id, entry);
  }
  return [...uses.values()];
}

/** True when the plane is currently tied to a solid face (direct face or face-backed offset). */
function planeLocksToFace(plane: PlaneNode): boolean {
  if (plane.source.kind === 'face') return true;
  return plane.source.kind === 'offset' && plane.source.face !== undefined;
}

function sharesPlaneWithOthers(doc: ProjectDocument, use: PlaneUse): boolean {
  const selected = new Set(use.sketches.map((s) => s.id));
  return Object.values(doc.nodes).some(
    (n) => n.kind === 'sketch' && n.planeId === use.plane.id && !selected.has(n.id),
  );
}

function transformedPlaneGeom(
  plane: PlaneNode,
  delta: Vec3Mm,
  rotationDeg?: Vec3,
  resolvedFrame?: ResolvedPlaneFrameInput,
) {
  const base = resolvedFrame ?? plane;
  const originMm = {
    x: base.originMm.x + delta.x,
    y: base.originMm.y + delta.y,
    z: base.originMm.z + delta.z,
  };
  if (isZeroVec3Deg(rotationDeg) || !rotationDeg) {
    return { originMm, normal: base.normal, xAxis: base.xAxis };
  }
  return {
    originMm,
    normal: normalize(rotateVec3EulerDeg(base.normal, rotationDeg)),
    xAxis: normalize(rotateVec3EulerDeg(base.xAxis, rotationDeg)),
  };
}

function ownPlaneCommands(
  use: PlaneUse,
  sketch: SketchNode,
  delta: Vec3Mm,
  nextId: IdGenerator,
  options?: MoveOptions,
): Command[] {
  const { plane } = use;
  const geom = transformedPlaneGeom(
    plane,
    delta,
    options?.rotationDeg,
    options?.resolvedPlaneFrames?.[plane.id],
  );
  const detachToFree =
    (options?.unlockPlane ?? false) ||
    !isZeroVec3Deg(options?.rotationDeg) ||
    planeLocksToFace(plane);
  const next: PlaneNode = {
    ...plane,
    id: nextId(),
    name: `${sketch.name} plane`,
    visible: false,
    locked: false,
    originMm: geom.originMm,
    normal: geom.normal,
    xAxis: geom.xAxis,
    source: detachToFree
      ? { kind: 'free' }
      : { kind: 'offset', referencePlaneId: plane.id, offsetMm: normalComponent(plane, delta) },
  };
  return [addNodeCommand(next), setSketchPlaneCommand(sketch.id, next.id)];
}

function detachFaceSketchCommands(use: PlaneUse): Command[] {
  if (!planeLocksToFace(use.plane)) return [];
  const out: Command[] = [];
  for (const sketch of use.sketches) {
    const targets = findBreakLinkTargets(sketch, Object.keys(sketch.entities));
    if (targets.lineIds.length > 0 || targets.pointIds.length > 0) {
      out.push(breakProjectionLinkCommand(sketch.id, Object.keys(sketch.entities)));
    }
    out.push(syncSketchReferencesCommand(sketch.id, [], []));
  }
  return out;
}

/**
 * Moves (and optionally rotates in 3D when unlocked) whole sketches: the sketch plane is moved or
 * tilted so its geometry follows and extrudes rebuild. Base, locked, or shared planes get an own
 * plane first. Moving a face-picked plane detaches it to free so its normal stays aligned while
 * its position moves freely without leaving host face links or ghosts behind.
 */
export function planSketchMove(
  doc: ProjectDocument,
  sketchIds: readonly NodeId[],
  delta: Vec3Mm,
  nextId: IdGenerator,
  options?: MoveOptions,
): MovePlan {
  const sketches: SketchNode[] = [];
  for (const id of sketchIds) {
    const node = doc.nodes[id];
    if (node?.kind !== 'sketch')
      return failure('missing', 'That sketch is no longer in the model.');
    if (node.locked) return failure('locked', `${node.name} is locked.`);
    if (sketchPlane(doc, id) === null) return failure('missing', `${node.name} has no plane.`);
    sketches.push(node);
  }
  const hasRot = !isZeroVec3Deg(options?.rotationDeg);
  const commands: Command[] = [];
  for (const use of groupByPlane(doc, sketches)) {
    const detachFace = planeLocksToFace(use.plane);
    const detachToFree = (options?.unlockPlane ?? false) || hasRot || detachFace;
    const own =
      use.plane.source.kind === 'base' || use.plane.locked || sharesPlaneWithOthers(doc, use);
    if (!own) {
      if (detachToFree) {
        const geom = transformedPlaneGeom(
          use.plane,
          delta,
          options?.rotationDeg,
          options?.resolvedPlaneFrames?.[use.plane.id],
        );
        commands.push(transformPlaneCommand(use.plane.id, { ...geom, source: { kind: 'free' } }));
        commands.push(...detachFaceSketchCommands(use));
      } else {
        commands.push(translatePlaneCommand(use.plane.id, delta));
      }
      continue;
    }
    for (const sketch of use.sketches) {
      commands.push(...ownPlaneCommands(use, sketch, delta, nextId, options));
    }
    if (detachToFree) commands.push(...detachFaceSketchCommands(use));
  }
  return {
    ok: true,
    step: {
      targetKind: 'sketch',
      targetIds: sketchIds,
      deltaMm: delta,
      ...(hasRot ? { rotationDeg: options?.rotationDeg } : {}),
      commands,
      description: describeMany(
        sketches.map((s) => s.name),
        'sketches',
      ),
    },
  };
}

/** Moves construction planes (the base planes are locked and refuse; face-bound planes detach to free). */
export function planPlaneMove(
  doc: ProjectDocument,
  planeIds: readonly NodeId[],
  delta: Vec3Mm,
  options?: MoveOptions,
): MovePlan {
  const names: string[] = [];
  const commands: Command[] = [];
  for (const id of planeIds) {
    const node = doc.nodes[id];
    if (node?.kind !== 'plane') return failure('missing', 'That plane is no longer in the model.');
    if (node.locked) return failure('locked', `${node.name} is locked.`);
    if (planeLocksToFace(node)) {
      const geom = transformedPlaneGeom(node, delta, undefined, options?.resolvedPlaneFrames?.[id]);
      commands.push(transformPlaneCommand(id, { ...geom, source: { kind: 'free' } }));
    } else {
      commands.push(translatePlaneCommand(id, delta));
    }
    names.push(node.name);
  }
  return {
    ok: true,
    step: {
      targetKind: 'plane',
      targetIds: planeIds,
      deltaMm: delta,
      commands,
      description: describeMany(names, 'planes'),
    },
  };
}

/** Moves entities of the active sketch in its plane, solving the constraints that tie them down. */
export function planEntityMove(
  doc: ProjectDocument,
  sketchId: NodeId,
  entityIds: readonly NodeId[],
  delta: Vec3Mm,
  solver: SketchSolver,
): MovePlan {
  const sketch = doc.nodes[sketchId];
  const plane = sketchPlane(doc, sketchId);
  if (sketch?.kind !== 'sketch' || plane === null) {
    return failure('missing', 'That sketch is no longer in the model.');
  }
  if (sketch.locked) return failure('locked', `${sketch.name} is locked.`);
  const present = entityIds.filter((id) => sketch.entities[id] !== undefined);
  if (present.length === 0) return failure('empty', 'Select something to move.');
  if (present.some((id) => sketch.entities[id]?.reference === true)) {
    return failure('locked', 'Reference geometry is locked and cannot be moved.');
  }
  const local = worldToPlaneDelta(plane, delta);
  const solved = solveEntityMove(sketch, present, local, solver);
  if (!solved.ok) {
    return failure('blocked', 'A locked dimension or constraint holds this.', {
      sketchId,
      blockerIds: solved.blockerIds,
    });
  }
  return {
    ok: true,
    step: {
      targetKind: 'entity',
      targetIds: present,
      sketchId,
      deltaMm: { x: local.x, y: local.y, z: 0 },
      commands: solved.commands,
      solvedPositions: solved.positions,
      description: describeMany(
        present.map((id) => getEntityDisplayName(sketch, id)),
        'entities',
      ),
      ...(solved.note ? { note: solved.note } : {}),
    },
  };
}
