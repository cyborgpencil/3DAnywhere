import type { SketchNode } from '@3da/core';
import { boundaryEdges, buildEdgeTable, faceCountOf } from '@3da/mesh';
import { describe, expect, it } from 'vitest';
import { buildPolygonMeshFromSketch, type SketchPlaneFrame } from './sketchToMesh';

const XY_FRAME: SketchPlaneFrame = {
  origin: { x: 0, y: 0, z: 0 },
  normal: { x: 0, y: 0, z: 1 },
  xAxis: { x: 1, y: 0, z: 0 },
  yAxis: { x: 0, y: 1, z: 0 },
};

function makeSketch(id: string, name: string): SketchNode {
  return {
    id,
    kind: 'sketch',
    name,
    parentId: 'comp-1',
    visible: true,
    locked: false,
    planeId: 'pl-xy',
    space: '2d',
    entities: {},
    dimensions: {},
    constraints: {},
  };
}

function addPolygonLoop(
  sketch: SketchNode,
  prefix: string,
  coords: readonly (readonly [number, number])[],
): void {
  const entities = sketch.entities as Record<string, SketchNode['entities'][string]>;
  const ptIds: string[] = [];
  coords.forEach(([xMm, yMm], i) => {
    const id = `${prefix}-p${String(i)}`;
    ptIds.push(id);
    entities[id] = { id, kind: 'point', xMm, yMm, construction: false };
  });
  for (let i = 0; i < ptIds.length; i += 1) {
    const lineId = `${prefix}-l${String(i)}`;
    const a = ptIds[i] as string;
    const b = ptIds[(i + 1) % ptIds.length] as string;
    entities[lineId] = {
      id: lineId,
      kind: 'line',
      startPointId: a,
      endPointId: b,
      construction: false,
    };
  }
}

describe('buildPolygonMeshFromSketch', () => {
  it('converts a closed rectangle into a watertight extruded PolygonMesh', () => {
    const sketch = makeSketch('sk-rect', 'Rect');
    addPolygonLoop(sketch, 'r', [
      [0, 0],
      [40, 0],
      [40, 20],
      [0, 20],
    ]);

    const mesh = buildPolygonMeshFromSketch(sketch, XY_FRAME);
    expect(mesh).not.toBeNull();
    if (!mesh) return;
    expect(faceCountOf(mesh)).toBeGreaterThanOrEqual(8);
    expect(boundaryEdges(buildEdgeTable(mesh))).toEqual([]);
  });

  it('supports a closed outer profile with an interior rectangular hole without open edges', () => {
    const solidRect = makeSketch('sk-solid', 'Solid');
    addPolygonLoop(solidRect, 'o', [
      [0, 0],
      [60, 0],
      [60, 60],
      [0, 60],
    ]);
    const solidMesh = buildPolygonMeshFromSketch(solidRect, XY_FRAME);

    const hollowRect = makeSketch('sk-hole', 'Hollow');
    addPolygonLoop(hollowRect, 'o', [
      [0, 0],
      [60, 0],
      [60, 60],
      [0, 60],
    ]);
    addPolygonLoop(hollowRect, 'h', [
      [20, 20],
      [40, 20],
      [40, 40],
      [20, 40],
    ]);
    const hollowMesh = buildPolygonMeshFromSketch(hollowRect, XY_FRAME);

    expect(solidMesh).not.toBeNull();
    expect(hollowMesh).not.toBeNull();
    if (!solidMesh || !hollowMesh) return;
    expect(faceCountOf(hollowMesh)).toBeGreaterThan(faceCountOf(solidMesh));
    expect(boundaryEdges(buildEdgeTable(hollowMesh))).toEqual([]);
  });

  it('thickens an open line chain into a watertight ribbon PolygonMesh when no closed loop exists', () => {
    const sketch = makeSketch('sk-open', 'OpenLine');
    const entities = sketch.entities as Record<string, SketchNode['entities'][string]>;
    entities['p0'] = { id: 'p0', kind: 'point', xMm: 0, yMm: 0, construction: false };
    entities['p1'] = { id: 'p1', kind: 'point', xMm: 30, yMm: 0, construction: false };
    entities['l0'] = {
      id: 'l0',
      kind: 'line',
      startPointId: 'p0',
      endPointId: 'p1',
      construction: false,
    };

    const mesh = buildPolygonMeshFromSketch(sketch, XY_FRAME);
    expect(mesh).not.toBeNull();
    if (!mesh) return;
    expect(faceCountOf(mesh)).toBeGreaterThan(0);
    expect(boundaryEdges(buildEdgeTable(mesh))).toEqual([]);
  });

  it('returns null for an empty sketch', () => {
    const sketch = makeSketch('sk-empty', 'Empty');
    expect(buildPolygonMeshFromSketch(sketch, XY_FRAME)).toBeNull();
  });
});
