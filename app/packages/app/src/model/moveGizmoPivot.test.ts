import { describe, expect, it } from 'vitest';
import {
  addSketchEntityCommand,
  createDocument,
  createDocumentStore,
  createSketchCommand,
} from '@3da/core';
import type { WorldSolidMesh } from '@3da/render';
import {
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
});
