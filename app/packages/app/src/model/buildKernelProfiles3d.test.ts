import { describe, expect, it } from 'vitest';
import {
  createDocument,
  createSketchCommand,
  createDocumentStore,
  type SketchNode,
  type SweepFeature,
} from '@3da/core';
import { prepareKernelInput } from './buildKernelProfiles';

describe('buildKernelProfiles3d integration', () => {
  it('emits curves3dMm for a 3D sketch path used by SweepFeature without flattening to XY', () => {
    const store = createDocumentStore(createDocument({ name: 'Sweep3D' }));
    store.dispatch(createSketchCommand({ id: 'sk-prof' }));
    const doc0 = store.getDocument();
    const xyPlaneId =
      Object.values(doc0.nodes).find((n) => n.kind === 'plane' && n.source.kind === 'base')?.id ??
      '';
    const circleSk: SketchNode = {
      id: 'sk-prof',
      kind: 'sketch',
      name: 'Sketch 1',
      parentId: doc0.activeComponentId,
      visible: true,
      locked: false,
      planeId: xyPlaneId,
      entities: {
        cpt: { id: 'cpt', kind: 'point', xMm: 0, yMm: 0, construction: false },
        circ: {
          id: 'circ',
          kind: 'circle',
          centerPointId: 'cpt',
          diameterMm: 8,
          construction: false,
        },
      },
      dimensions: {},
      constraints: {},
    };
    const pathSk: SketchNode = {
      id: 'sk-3d-path',
      kind: 'sketch',
      name: '3D Sketch 1',
      parentId: doc0.activeComponentId,
      visible: true,
      locked: false,
      planeId: xyPlaneId,
      space: '3d',
      entities: {
        p1: { id: 'p1', kind: 'point', xMm: 0, yMm: 0, zMm: 0, construction: false },
        p2: { id: 'p2', kind: 'point', xMm: 0, yMm: 0, zMm: 25, construction: false },
        p3: { id: 'p3', kind: 'point', xMm: 25, yMm: 10, zMm: 40, construction: false },
        l1: { id: 'l1', kind: 'line', startPointId: 'p1', endPointId: 'p2', construction: false },
        l2: { id: 'l2', kind: 'line', startPointId: 'p2', endPointId: 'p3', construction: false },
      },
      dimensions: {},
      constraints: {},
    };
    const sweepFeat: SweepFeature = {
      id: 'sw-1',
      name: 'Sweep 1',
      kind: 'sweep',
      suppressed: false,
      profileSketchId: 'sk-prof',
      pathSketchId: 'sk-3d-path',
      operation: 'new-body',
    };
    const doc = {
      ...doc0,
      nodes: {
        ...doc0.nodes,
        'sk-prof': circleSk,
        'sk-3d-path': pathSk,
      },
    };
    const input = prepareKernelInput(doc, [sweepFeat]);
    const pathProf = input.profiles['sk-3d-path'];
    expect(pathProf?.curves3dMm?.length).toBe(1);
    expect(pathProf?.curves3dMm?.[0]?.segments.length).toBe(2);
    expect(pathProf?.surface).toBeUndefined();
  });
});
