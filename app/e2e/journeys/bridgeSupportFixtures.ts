import {
  createDocument,
  type BodyNode,
  type ComponentNode,
  type ExtrudeDirection,
  type ExtrudeFeature,
  type NodeId,
  type PlaneNode,
  type ProjectDocument,
  type SketchEntity,
  type SketchNode,
  type Vec2Mm,
  type Vec3,
} from '@3da/core';
import { packProjectArchive } from '@3da/io';

type FaceNodeSpec = {
  readonly sketchId: NodeId;
  readonly sketchName: string;
  readonly planeId: NodeId;
  readonly role: string;
  readonly pointId: NodeId;
};

function buildClosedPolygonSketch(
  sketchId: NodeId,
  name: string,
  parentId: NodeId,
  planeId: NodeId,
  pts: readonly Vec2Mm[],
): SketchNode {
  const entities: Record<string, SketchEntity> = {};
  const ptIds = pts.map((_pt, i) => `p${String(i)}`);
  for (let i = 0; i < pts.length; i += 1) {
    const pt = pts[i];
    const id = ptIds[i];
    if (!pt || !id) continue;
    entities[id] = { id, kind: 'point', xMm: pt.x, yMm: pt.y, construction: false };
  }
  for (let i = 0; i < pts.length; i += 1) {
    const startPointId = ptIds[i];
    const endPointId = ptIds[(i + 1) % pts.length];
    const lineId = `l${String(i)}`;
    if (!startPointId || !endPointId) continue;
    entities[lineId] = { id: lineId, kind: 'line', startPointId, endPointId, construction: false };
  }
  return {
    id: sketchId,
    kind: 'sketch',
    name,
    parentId,
    visible: false,
    locked: false,
    planeId,
    entities,
    constraints: {},
    dimensions: {},
  };
}

function buildExtrudedPolygonArchive(args: {
  readonly name: string;
  readonly points: readonly Vec2Mm[];
  readonly distanceMm: number;
  readonly direction: ExtrudeDirection;
  readonly customPlane?: { readonly originMm: Vec3; readonly normal: Vec3; readonly xAxis: Vec3 };
  readonly faceNodes: readonly FaceNodeSpec[];
}): Uint8Array {
  let seq = 0;
  const doc = createDocument({
    name: args.name,
    idGenerator: () => {
      seq += 1;
      return `id-${String(seq)}`;
    },
  });
  const compId = doc.activeComponentId;
  const comp = doc.nodes[compId] as ComponentNode;
  const xyPlaneId = comp.childIds[0] ?? 'id-3';

  const nodes: Record<string, ProjectDocument['nodes'][string]> = { ...doc.nodes };
  const childIds = [...comp.childIds];
  let sketchPlaneId = xyPlaneId;
  if (args.customPlane) {
    sketchPlaneId = 'pl-profile';
    const customPlaneNode: PlaneNode = {
      id: sketchPlaneId,
      kind: 'plane',
      name: 'Profile Plane',
      parentId: compId,
      visible: false,
      locked: false,
      originMm: args.customPlane.originMm,
      normal: args.customPlane.normal,
      xAxis: args.customPlane.xAxis,
      source: { kind: 'free' },
    };
    nodes[sketchPlaneId] = customPlaneNode;
    childIds.push(sketchPlaneId);
  }

  const sketch = buildClosedPolygonSketch(
    'sk-base',
    'Sketch 1',
    compId,
    sketchPlaneId,
    args.points,
  );
  nodes[sketch.id] = sketch;
  childIds.push(sketch.id);

  const extrudeId = 'ex-1';
  const extrude: ExtrudeFeature = {
    id: extrudeId,
    name: 'Extrude 1',
    suppressed: false,
    kind: 'extrude',
    sketchId: sketch.id,
    profileId: null,
    distanceMm: args.distanceMm,
    direction: args.direction,
  };
  const body: BodyNode = {
    id: 'body-1',
    kind: 'body',
    name: 'Body 1',
    parentId: compId,
    visible: true,
    locked: false,
    sourceFeatureId: extrudeId,
  };
  nodes[body.id] = body;
  childIds.push(body.id);

  for (const fn of args.faceNodes) {
    const facePlane: PlaneNode = {
      id: fn.planeId,
      kind: 'plane',
      name: `${fn.sketchName} Plane`,
      parentId: compId,
      visible: false,
      locked: false,
      originMm: { x: 0, y: 0, z: 0 },
      normal: { x: 0, y: 0, z: 1 },
      xAxis: { x: 1, y: 0, z: 0 },
      source: { kind: 'face', featureId: extrudeId, role: fn.role },
    };
    const nodeSketch: SketchNode = {
      id: fn.sketchId,
      kind: 'sketch',
      name: fn.sketchName,
      parentId: compId,
      visible: true,
      locked: false,
      planeId: fn.planeId,
      entities: {
        [fn.pointId]: { id: fn.pointId, kind: 'point', xMm: 0, yMm: 0, construction: false },
      },
      constraints: {},
      dimensions: {},
    };
    nodes[facePlane.id] = facePlane;
    nodes[nodeSketch.id] = nodeSketch;
    childIds.push(facePlane.id, nodeSketch.id);
  }

  nodes[compId] = { ...comp, childIds, features: [extrude] };
  return packProjectArchive({ document: { ...doc, nodes } });
}

/** Single U-slot body with two face-center nodes on opposite inner walls (70 mm span). */
export function buildSameBodyUArchive(): Uint8Array {
  return buildExtrudedPolygonArchive({
    name: 'SameBodyU',
    points: [
      { x: 0, y: 0 },
      { x: 120, y: 0 },
      { x: 120, y: 50 },
      { x: 95, y: 50 },
      { x: 95, y: 18 },
      { x: 25, y: 18 },
      { x: 25, y: 50 },
      { x: 0, y: 50 },
    ],
    distanceMm: 40,
    direction: 'positive',
    faceNodes: [
      {
        sketchId: 'sk-left',
        sketchName: 'Sketch 2',
        planeId: 'pl-left',
        role: 'side:l5',
        pointId: 'pt-left',
      },
      {
        sketchId: 'sk-right',
        sketchName: 'Sketch 3',
        planeId: 'pl-right',
        role: 'side:l3',
        pointId: 'pt-right',
      },
    ],
  });
}

/** Single C-bracket overhang body with 1 overhang-underside node (90 mm -Z drop to floor). */
export function buildSupportCBracketArchive(): Uint8Array {
  return buildExtrudedPolygonArchive({
    name: 'SupportCBracket',
    points: [
      { x: 0, y: 0 },
      { x: 90, y: 0 },
      { x: 90, y: 18 },
      { x: 28, y: 18 },
      { x: 28, y: 108 },
      { x: 90, y: 108 },
      { x: 90, y: 126 },
      { x: 0, y: 126 },
    ],
    distanceMm: 50,
    direction: 'negative',
    customPlane: {
      originMm: { x: 0, y: 0, z: 0 },
      normal: { x: 0, y: -1, z: 0 },
      xAxis: { x: 1, y: 0, z: 0 },
    },
    faceNodes: [
      {
        sketchId: 'sk-sup',
        sketchName: 'Sketch 2',
        planeId: 'pl-sup',
        role: 'side:l4',
        pointId: 'pt-sup',
      },
    ],
  });
}

/** Single 3-wall body with outer inner-wall nodes crossing a 24 mm middle wall. */
export function buildThreeWallArchive(): Uint8Array {
  return buildExtrudedPolygonArchive({
    name: 'ThreeWallSelfIntersect',
    points: [
      { x: 0, y: 0 },
      { x: 160, y: 0 },
      { x: 160, y: 50 },
      { x: 140, y: 50 },
      { x: 140, y: 15 },
      { x: 92, y: 15 },
      { x: 92, y: 50 },
      { x: 68, y: 50 },
      { x: 68, y: 15 },
      { x: 20, y: 15 },
      { x: 20, y: 50 },
      { x: 0, y: 50 },
    ],
    distanceMm: 40,
    direction: 'positive',
    faceNodes: [
      {
        sketchId: 'sk-3l',
        sketchName: 'Sketch 2',
        planeId: 'pl-3l',
        role: 'side:l9',
        pointId: 'pt-3l',
      },
      {
        sketchId: 'sk-3r',
        sketchName: 'Sketch 3',
        planeId: 'pl-3r',
        role: 'side:l3',
        pointId: 'pt-3r',
      },
    ],
  });
}
