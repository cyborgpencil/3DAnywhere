import {
  createDocument,
  type BodyNode,
  type ComponentNode,
  type ExtrudeFeature,
  type ProjectDocument,
  type SketchEntity,
  type SketchNode,
  type Vec2Mm,
} from '@3da/core';
import { packProjectArchive } from '@3da/io';

function rectangleSketch(
  id: string,
  name: string,
  parentId: string,
  planeId: string,
  min: Vec2Mm,
  max: Vec2Mm,
): SketchNode {
  const pts: readonly Vec2Mm[] = [min, { x: max.x, y: min.y }, max, { x: min.x, y: max.y }];
  const entities: Record<string, SketchEntity> = {};
  pts.forEach((pt, i) => {
    entities[`p${String(i)}`] = {
      id: `p${String(i)}`,
      kind: 'point',
      xMm: pt.x,
      yMm: pt.y,
      construction: false,
    };
  });
  pts.forEach((_pt, i) => {
    entities[`l${String(i)}`] = {
      id: `l${String(i)}`,
      kind: 'line',
      startPointId: `p${String(i)}`,
      endPointId: `p${String((i + 1) % pts.length)}`,
      construction: false,
    };
  });
  return {
    id,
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

/** A base plate and a tall arm standing beside it: two separate bodies for the joint journeys. */
export function buildTwoBodyArchive(): Uint8Array {
  let seq = 0;
  const doc = createDocument({
    name: 'Hinged',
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
  const parts = [
    { key: 'base', name: 'Base', min: { x: 0, y: 0 }, max: { x: 80, y: 40 }, height: 10 },
    { key: 'arm', name: 'Arm', min: { x: 0, y: 42 }, max: { x: 80, y: 52 }, height: 40 },
  ] as const;
  for (const part of parts) {
    const sketch = rectangleSketch(
      `sk-${part.key}`,
      `Sketch ${part.name}`,
      compId,
      xyPlaneId,
      part.min,
      part.max,
    );
    const extrude: ExtrudeFeature = {
      id: `ex-${part.key}`,
      name: `Extrude ${part.name}`,
      suppressed: false,
      kind: 'extrude',
      sketchId: sketch.id,
      profileId: null,
      distanceMm: part.height,
      direction: 'positive',
    };
    const body: BodyNode = {
      id: `body-${part.key}`,
      kind: 'body',
      name: part.name,
      parentId: compId,
      visible: true,
      locked: false,
      sourceFeatureId: extrude.id,
    };
    nodes[sketch.id] = sketch;
    nodes[body.id] = body;
    childIds.push(sketch.id, body.id);
    features.push(extrude);
  }
  nodes[compId] = { ...comp, childIds, features };
  return packProjectArchive({ document: { ...doc, nodes } });
}
