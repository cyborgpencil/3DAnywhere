import { describe, expect, it } from 'vitest';
import {
  addSketchEntityCommand,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  transformPointTransform,
  type MoveFeature,
} from '@3da/core';
import type { WorldSolidMesh } from '@3da/render';
import { computeMoveEditBasePivot } from './moveGizmoEditPreview';
import {
  computeSelectionCenterMm,
  computeSketchMovePivot,
  computeSolidsAabbCenter,
  resolveMoveSolidRefs,
} from './moveGizmoPivot';

function makeBoxMesh(handleId: string, featureId: string, bodyId: string): WorldSolidMesh {
  return {
    handleId,
    featureId,
    bodyId,
    mesh: {
      positionsMm: new Float32Array([0, 0, 0, 20, 0, 0, 20, 10, 30]),
      normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
      indices: new Uint32Array([0, 1, 2]),
      triangleCount: 1,
    },
  };
}

describe('moveGizmoPivot (B4)', () => {
  it('computes synchronous AABB center and Outliner/Features fallback refs immediately', () => {
    const doc = createDocument({ name: 'Move test' });
    const solid = makeBoxMesh('h1', 'feat-1', 'body-1');
    expect(computeSolidsAabbCenter([solid], ['h1'])).toEqual({ x: 10, y: 5, z: 15 });

    const fromTimeline = resolveMoveSolidRefs(doc, [solid], [], null, 'feat-1');
    expect(fromTimeline).toEqual([{ kind: 'body', handleId: 'h1' }]);

    const store = createDocumentStore(createDocument({ name: 'Sketch test' }));
    store.dispatch(createSketchCommand({ id: 'sk-1' }));
    store.dispatch(
      addSketchEntityCommand('sk-1', {
        id: 'p1',
        kind: 'point',
        xMm: 10,
        yMm: 20,
        construction: false,
      }),
    );
    store.dispatch(
      addSketchEntityCommand('sk-1', {
        id: 'p2',
        kind: 'point',
        xMm: 30,
        yMm: 40,
        construction: false,
      }),
    );
    store.dispatch(
      addSketchEntityCommand('sk-1', {
        id: 'l1',
        kind: 'line',
        startPointId: 'p1',
        endPointId: 'p2',
        construction: false,
      }),
    );
    const skPivot = computeSketchMovePivot(store.getDocument(), ['l1']);
    expect(skPivot?.planePivotMm).toEqual({ x: 20, y: 30 });
  });

  it('computes default selection center for single body, multi-body, face, edge, and vertex selections', () => {
    const solidA: WorldSolidMesh = {
      handleId: 'hA',
      featureId: 'feat-a',
      bodyId: 'body-a',
      mesh: {
        positionsMm: new Float32Array([
          0, 0, 0, 20, 0, 0, 20, 10, 0, 0, 10, 0, 0, 0, 30, 20, 0, 30, 20, 10, 30, 0, 10, 30,
        ]),
        normals: new Float32Array(24),
        indices: new Uint32Array([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]),
        triangleCount: 4,
        faceGroups: [
          { start: 0, count: 2, faceId: 10 },
          { start: 2, count: 2, faceId: 20 },
        ],
        edgePositionsMm: new Float32Array([0, 0, 0, 20, 0, 0, 20, 0, 30, 20, 10, 30]),
        edgeGroups: [
          { start: 0, count: 2, edgeId: 101 },
          { start: 2, count: 2, edgeId: 102 },
        ],
      },
    };
    const solidB: WorldSolidMesh = {
      handleId: 'hB',
      featureId: 'feat-b',
      bodyId: 'body-b',
      mesh: {
        positionsMm: new Float32Array([40, 0, 0, 60, 20, 30]),
        normals: new Float32Array(6),
        indices: new Uint32Array([]),
        triangleCount: 0,
      },
    };

    expect(computeSelectionCenterMm([solidA, solidB], [{ kind: 'body', handleId: 'hA' }])).toEqual({
      x: 10,
      y: 5,
      z: 15,
    });
    expect(
      computeSelectionCenterMm(
        [solidA, solidB],
        [
          { kind: 'body', handleId: 'hA' },
          { kind: 'body', handleId: 'hB' },
        ],
      ),
    ).toEqual({ x: 30, y: 10, z: 15 });
    expect(
      computeSelectionCenterMm([solidA], [{ kind: 'face', handleId: 'hA', faceId: 20 }]),
    ).toEqual({ x: 10, y: 5, z: 30 });
    expect(
      computeSelectionCenterMm([solidA], [{ kind: 'edge', handleId: 'hA', edgeId: 102 }]),
    ).toEqual({ x: 20, y: 5, z: 30 });
    expect(
      computeSelectionCenterMm(
        [solidA],
        [{ kind: 'vertex', handleId: 'hA', vertexId: 1, pointMm: { x: 20, y: 10, z: 0 } }],
      ),
    ).toEqual({ x: 20, y: 10, z: 0 });
  });

  it('inverts custom-pivot rotation, scale, and delta accurately when reopening a MoveFeature edit', () => {
    const pivotMm = { x: 0, y: 0, z: 0 };
    const deltaMm = { x: 15, y: -5, z: 10 };
    const rotationDeg = { x: 0, y: 0, z: 90 };
    const scale = { x: 2, y: 2, z: 2 };
    const origCorners = [
      { x: 0, y: 0, z: 0 },
      { x: 20, y: 10, z: 30 },
    ] as const;
    const xCorners = origCorners.map((pt) =>
      transformPointTransform(pt, pivotMm, deltaMm, rotationDeg, scale),
    );
    const [c0, c1] = xCorners;
    if (!c0 || !c1) throw new Error('missing transformed corners');
    const transformedSolid: WorldSolidMesh = {
      handleId: 'h1',
      featureId: 'feat-1',
      bodyId: 'body-1',
      mesh: {
        positionsMm: new Float32Array([c0.x, c0.y, c0.z, c1.x, c1.y, c1.z]),
        normals: new Float32Array([0, 0, 1, 0, 0, 1]),
        indices: new Uint32Array([0, 1, 0]),
        triangleCount: 1,
      },
    };
    const feature: MoveFeature = {
      id: 'mv-edit',
      kind: 'move',
      name: 'Transform 1',
      suppressed: false,
      targetKind: 'solid',
      targetIds: ['feat-1'],
      deltaMm,
      rotationDeg,
      scale,
      pivotMm,
    };
    const { handles, basePivotMm } = computeMoveEditBasePivot([transformedSolid], feature);
    expect(handles).toEqual(['h1']);
    expect(basePivotMm.x).toBeCloseTo(10, 5);
    expect(basePivotMm.y).toBeCloseTo(5, 5);
    expect(basePivotMm.z).toBeCloseTo(15, 5);
  });

  it('centers whole-sketch Move on non-reference sketch bounds and resolves parametric Outliner/edit targets', () => {
    const store = createDocumentStore(createDocument({ name: 'Whole sketch pivot' }));
    store.dispatch(createSketchCommand({ id: 'sk-off' }));
    store.dispatch(
      addSketchEntityCommand('sk-off', {
        id: 'cp',
        kind: 'point',
        xMm: 60,
        yMm: 40,
        construction: false,
      }),
    );
    store.dispatch(
      addSketchEntityCommand('sk-off', {
        id: 'c1',
        kind: 'circle',
        centerPointId: 'cp',
        diameterMm: 20,
        construction: false,
      }),
    );
    store.dispatch(
      addSketchEntityCommand('sk-off', {
        id: 'ref-p',
        kind: 'point',
        xMm: -200,
        yMm: -200,
        construction: true,
        reference: true,
      }),
    );
    expect(computeSketchMovePivot(store.getDocument(), null)?.planePivotMm).toEqual({
      x: 60,
      y: 40,
    });

    const baseDoc = createDocument({ name: 'Param move target' });
    const paramDoc = {
      ...baseDoc,
      parametricObjects: [
        {
          id: 'inst-hook',
          definitionId: 'hook-gen',
          name: 'Parametric Hook',
          componentId: baseDoc.activeComponentId,
          values: {},
          ownedPlaneIds: [],
          ownedSketchIds: ['sk-cap'],
          ownedFeatureIds: ['feat-sweep', 'feat-cap'],
          updatedAt: 1,
        },
      ],
    };
    const hookSolid: WorldSolidMesh = {
      handleId: 'h-hook',
      featureId: 'feat-cap',
      mesh: {
        positionsMm: new Float32Array([10, 0, 0, 50, 20, 6]),
        normals: new Float32Array([0, 0, 1, 0, 0, 1]),
        indices: new Uint32Array([0, 1, 0]),
        triangleCount: 1,
      },
    };
    expect(resolveMoveSolidRefs(paramDoc, [hookSolid], [], 'param:inst-hook', null)).toEqual([
      { kind: 'body', handleId: 'h-hook' },
    ]);
    const editRes = computeMoveEditBasePivot(
      [hookSolid],
      {
        id: 'mv-hook',
        kind: 'move',
        name: 'Move 1',
        suppressed: false,
        targetKind: 'solid',
        targetIds: ['feat-sweep'],
        deltaMm: { x: 10, y: 0, z: 0 },
      },
      paramDoc,
    );
    expect(editRes.handles).toEqual(['h-hook']);
    expect(editRes.basePivotMm).toEqual({ x: 20, y: 10, z: 3 });
  });
});
