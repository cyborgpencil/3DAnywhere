import {
  createDocument,
  type BodyNode,
  type BooleanFeature,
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

function rectPoints(x0: number, y0: number, x1: number, y1: number): readonly Vec2Mm[] {
  return [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
  ];
}

/** Three separate wall bodies (`Body 1`, `Body 2`, `Body 3`) with outer inner-face nodes crossing `Body 2` (24 mm). */
export function buildMultiBodyThreeWallArchive(): Uint8Array {
  let seq = 0;
  const doc = createDocument({
    name: 'MultiBodyThreeWallSelfIntersect',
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
  const features: ExtrudeFeature[] = [];

  const wallSpecs = [
    {
      skId: 'sk-w1',
      skName: 'Sketch 1',
      exId: 'ex-1',
      exName: 'Extrude 1',
      bId: 'body-1',
      bName: 'Body 1',
      pts: rectPoints(0, 15, 20, 50),
    },
    {
      skId: 'sk-w2',
      skName: 'Sketch 2',
      exId: 'ex-2',
      exName: 'Extrude 2',
      bId: 'body-2',
      bName: 'Body 2',
      pts: rectPoints(68, 15, 92, 50),
    },
    {
      skId: 'sk-w3',
      skName: 'Sketch 3',
      exId: 'ex-3',
      exName: 'Extrude 3',
      bId: 'body-3',
      bName: 'Body 3',
      pts: rectPoints(140, 15, 160, 50),
    },
  ] as const;

  for (const w of wallSpecs) {
    const sk = buildClosedPolygonSketch(w.skId, w.skName, compId, xyPlaneId, w.pts);
    const ex: ExtrudeFeature = {
      id: w.exId,
      name: w.exName,
      suppressed: false,
      kind: 'extrude',
      sketchId: sk.id,
      profileId: null,
      distanceMm: 40,
      direction: 'positive',
    };
    const body: BodyNode = {
      id: w.bId,
      kind: 'body',
      name: w.bName,
      parentId: compId,
      visible: true,
      locked: false,
      sourceFeatureId: ex.id,
    };
    nodes[sk.id] = sk;
    nodes[body.id] = body;
    childIds.push(sk.id, body.id);
    features.push(ex);
  }

  const faceNodeSpecs = [
    {
      sketchId: 'sk-n1',
      sketchName: 'Sketch 4',
      planeId: 'pl-n1',
      featureId: 'ex-1',
      role: 'side:l1',
      pointId: 'pt-n1',
    },
    {
      sketchId: 'sk-n2',
      sketchName: 'Sketch 5',
      planeId: 'pl-n2',
      featureId: 'ex-3',
      role: 'side:l3',
      pointId: 'pt-n2',
    },
  ] as const;

  for (const fn of faceNodeSpecs) {
    const pl: PlaneNode = {
      id: fn.planeId,
      kind: 'plane',
      name: `${fn.sketchName} Plane`,
      parentId: compId,
      visible: false,
      locked: false,
      originMm: { x: 0, y: 0, z: 0 },
      normal: { x: 0, y: 0, z: 1 },
      xAxis: { x: 1, y: 0, z: 0 },
      source: { kind: 'face', featureId: fn.featureId, role: fn.role },
    };
    const sk: SketchNode = {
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
    nodes[pl.id] = pl;
    nodes[sk.id] = sk;
    childIds.push(pl.id, sk.id);
  }

  nodes[compId] = { ...comp, childIds, features };
  return packProjectArchive({ document: { ...doc, nodes } });
}

function makeCircleSketch(args: {
  readonly id: NodeId;
  readonly name: string;
  readonly parentId: NodeId;
  readonly planeId: NodeId;
  readonly cx: number;
  readonly cy: number;
  readonly r: number;
}): SketchNode {
  return {
    id: args.id,
    kind: 'sketch',
    name: args.name,
    parentId: args.parentId,
    visible: false,
    locked: false,
    planeId: args.planeId,
    entities: {
      c1: {
        id: 'c1',
        kind: 'circle',
        centerPointId: 'pc1',
        diameterMm: args.r * 2,
        construction: false,
      },
      pc1: {
        id: 'pc1',
        kind: 'point',
        xMm: args.cx,
        yMm: args.cy,
        construction: true,
      },
    },
    constraints: {},
    dimensions: {},
  };
}

/** Model 1 baseline: unioned L-bracket (60x40x5 + 5x40x45 upright + 30 dia x 8 disc boss) plus two offset-plane gusset nodes. */
export function buildModel1LBracketArchive(): Uint8Array {
  let seq = 0;
  const doc = createDocument({
    name: 'Model1LBracket',
    idGenerator: () => {
      seq += 1;
      return `id-${String(seq)}`;
    },
  });
  const compId = doc.activeComponentId;
  const comp = doc.nodes[compId] as ComponentNode;
  const xyPlaneId = comp.childIds[0] ?? 'id-3';

  const plZ5: PlaneNode = {
    id: 'pl-z5',
    kind: 'plane',
    name: 'Base Top Offset',
    parentId: compId,
    visible: false,
    locked: false,
    originMm: { x: 0, y: 0, z: 5 },
    normal: { x: 0, y: 0, z: 1 },
    xAxis: { x: 1, y: 0, z: 0 },
    source: { kind: 'offset', referencePlaneId: xyPlaneId, offsetMm: 5 },
  };
  const plDisc: PlaneNode = {
    id: 'pl-disc-top',
    kind: 'plane',
    name: 'Disc Top Offset',
    parentId: compId,
    visible: false,
    locked: false,
    originMm: { x: 0, y: 0, z: 13 },
    normal: { x: 0, y: 0, z: 1 },
    xAxis: { x: 1, y: 0, z: 0 },
    source: { kind: 'offset', referencePlaneId: xyPlaneId, offsetMm: 13 },
  };
  const plUpright: PlaneNode = {
    id: 'pl-upright-mid',
    kind: 'plane',
    name: 'Upright Offset',
    parentId: compId,
    visible: false,
    locked: false,
    originMm: { x: 0, y: 0, z: 30 },
    normal: { x: 0, y: 0, z: 1 },
    xAxis: { x: 1, y: 0, z: 0 },
    source: { kind: 'offset', referencePlaneId: xyPlaneId, offsetMm: 30 },
  };

  const skBase = buildClosedPolygonSketch('sk-m1-base', 'Sketch 1', compId, xyPlaneId, [
    { x: 0, y: 0 },
    { x: 60, y: 0 },
    { x: 60, y: 40 },
    { x: 0, y: 40 },
  ]);
  const skUpright = buildClosedPolygonSketch('sk-m1-upright', 'Sketch 2', compId, plZ5.id, [
    { x: 55, y: 0 },
    { x: 60, y: 0 },
    { x: 60, y: 40 },
    { x: 55, y: 40 },
  ]);
  const skDisc = makeCircleSketch({
    id: 'sk-m1-disc',
    name: 'Sketch 3',
    parentId: compId,
    planeId: plZ5.id,
    cx: 20,
    cy: 20,
    r: 15,
  });
  const skDiscNode: SketchNode = {
    id: 'sk-disc-node',
    kind: 'sketch',
    name: 'Sketch 4',
    parentId: compId,
    visible: true,
    locked: false,
    planeId: plDisc.id,
    entities: {
      'pt-disc': { id: 'pt-disc', kind: 'point', xMm: 20, yMm: 20, construction: false },
    },
    constraints: {},
    dimensions: {},
  };
  const skUprightNode: SketchNode = {
    id: 'sk-upright-node',
    kind: 'sketch',
    name: 'Sketch 5',
    parentId: compId,
    visible: true,
    locked: false,
    planeId: plUpright.id,
    entities: {
      'pt-up': { id: 'pt-up', kind: 'point', xMm: 55, yMm: 20, construction: false },
    },
    constraints: {},
    dimensions: {},
  };

  const exBase: ExtrudeFeature = {
    id: 'ex-m1-base',
    name: 'Extrude 1',
    suppressed: false,
    kind: 'extrude',
    sketchId: skBase.id,
    profileId: null,
    distanceMm: 5,
    direction: 'positive',
  };
  const exUpright: ExtrudeFeature = {
    id: 'ex-m1-upright',
    name: 'Extrude 2',
    suppressed: false,
    kind: 'extrude',
    sketchId: skUpright.id,
    profileId: null,
    distanceMm: 45,
    direction: 'positive',
    operation: 'new-body',
  };
  const exDisc: ExtrudeFeature = {
    id: 'ex-m1-disc',
    name: 'Extrude 3',
    suppressed: false,
    kind: 'extrude',
    sketchId: skDisc.id,
    profileId: null,
    distanceMm: 8,
    direction: 'positive',
    operation: 'new-body',
  };
  const boolBracket: BooleanFeature = {
    id: 'bool-m1',
    name: 'Boolean 1',
    suppressed: false,
    kind: 'boolean',
    operation: 'union',
    targetBodyId: exBase.id,
    toolBodyIds: [exUpright.id, exDisc.id],
    keepTools: false,
  };
  const body1: BodyNode = {
    id: 'body-m1',
    kind: 'body',
    name: 'Body 1',
    parentId: compId,
    visible: true,
    locked: false,
    sourceFeatureId: exBase.id,
  };

  const nodes: Record<string, ProjectDocument['nodes'][string]> = {
    ...doc.nodes,
    [plZ5.id]: plZ5,
    [plDisc.id]: plDisc,
    [plUpright.id]: plUpright,
    [skBase.id]: skBase,
    [skUpright.id]: skUpright,
    [skDisc.id]: skDisc,
    [skDiscNode.id]: skDiscNode,
    [skUprightNode.id]: skUprightNode,
    [body1.id]: body1,
  };
  nodes[compId] = {
    ...comp,
    childIds: [
      ...comp.childIds,
      plZ5.id,
      plDisc.id,
      plUpright.id,
      skBase.id,
      skUpright.id,
      skDisc.id,
      skDiscNode.id,
      skUprightNode.id,
      body1.id,
    ],
    features: [exBase, exUpright, exDisc, boolBracket],
  };
  return packProjectArchive({ document: { ...doc, nodes } });
}
