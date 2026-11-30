import {
  addFeatureCommand,
  addSketchEntityCommand,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  findBasePlaneId,
  getComponentNode,
  suppressFeatureCommand,
  removeFeatureCommand,
  updateFeatureCommand,
  type IdGenerator,
} from '@3da/core';
import { createFakeKernel } from '@3da/kernel';
import { describe, expect, it } from 'vitest';
import { getSketchKernelProfiles } from './buildKernelProfiles';
import { createRebuildController } from './rebuildController';

function seqIds(): IdGenerator {
  let n = 0;
  return () => {
    n += 1;
    return `id-${String(n)}`;
  };
}

function seedRectSketch() {
  const store = createDocumentStore(createDocument({ name: 'Part.3da', idGenerator: seqIds() }));
  const doc0 = store.getDocument();
  const planeId = findBasePlaneId(doc0, 'XY');
  if (!planeId) throw new Error('missing XY');
  const sketchId = 'sk-rect';
  store.dispatch(createSketchCommand({ id: sketchId, planeId }));
  const pts = [
    { id: 'p0', x: 0, y: 0 },
    { id: 'p1', x: 60, y: 0 },
    { id: 'p2', x: 60, y: 40 },
    { id: 'p3', x: 0, y: 40 },
  ];
  for (const p of pts) {
    store.dispatch(
      addSketchEntityCommand(sketchId, {
        id: p.id,
        kind: 'point',
        xMm: p.x,
        yMm: p.y,
        construction: false,
      }),
    );
  }
  const pairs: Array<[string, string, string]> = [
    ['l0', 'p0', 'p1'],
    ['l1', 'p1', 'p2'],
    ['l2', 'p2', 'p3'],
    ['l3', 'p3', 'p0'],
  ];
  for (const [id, a, b] of pairs) {
    store.dispatch(
      addSketchEntityCommand(sketchId, {
        id,
        kind: 'line',
        startPointId: a,
        endPointId: b,
        construction: false,
      }),
    );
  }
  return { store, sketchId, componentId: store.getDocument().activeComponentId };
}

describe('kernel profiles and rebuild', () => {
  it('builds a closed profile for a rectangle and rebuilds an extrude through the fake kernel', async () => {
    const { store, sketchId, componentId } = seedRectSketch();
    const profiles = getSketchKernelProfiles(store.getDocument(), sketchId);
    const combined = profiles[sketchId];
    expect(combined?.closed).toBe(true);
    expect(combined?.areaMm2).toBeCloseTo(2400, 3);
    expect((combined?.loopsMm ?? []).length).toBeGreaterThan(0);

    store.dispatch(
      addFeatureCommand(componentId, {
        id: 'ex-1',
        name: 'Extrude 1',
        suppressed: false,
        kind: 'extrude',
        sketchId,
        profileId: null,
        distanceMm: 10,
        direction: 'positive',
      }),
    );

    const kernel = createFakeKernel();
    const controller = createRebuildController(store, kernel);
    const first = await controller.rebuild();
    expect(first.status).toBe('ok');
    expect(first.rolledBackToLastGood).toBe(false);
    expect(controller.getMeshes().length).toBe(1);
    const volume1 = first.shapes[0]?.volumeMm3;
    expect(volume1).toBeCloseTo(24000, 3);

    store.dispatch(updateFeatureCommand(componentId, 'ex-1', { distanceMm: 20 }));
    const second = await controller.rebuild();
    expect(second.shapes[0]?.volumeMm3).toBeCloseTo(48000, 3);

    store.dispatch(suppressFeatureCommand(componentId, 'ex-1', true));
    const suppressed = await controller.rebuild();
    expect(suppressed.shapes).toHaveLength(0);
    expect(getComponentNode(store.getDocument(), componentId)?.features[0]?.suppressed).toBe(true);

    controller.dispose();
  });

  it('clears the meshes when the last feature is removed', async () => {
    const { store, componentId, sketchId } = seedRectSketch();
    store.dispatch(
      addFeatureCommand(componentId, {
        id: 'ex-1',
        name: 'Extrude 1',
        suppressed: false,
        kind: 'extrude',
        sketchId,
        profileId: null,
        distanceMm: 10,
        direction: 'positive',
      }),
    );
    const controller = createRebuildController(store, createFakeKernel());
    await controller.rebuild();
    expect(controller.getMeshes()).toHaveLength(1);
    store.dispatch(removeFeatureCommand(componentId, 'ex-1'));
    const cleared = await controller.rebuild();
    expect(cleared.shapes).toHaveLength(0);
    expect(controller.getMeshes()).toHaveLength(0);
    controller.dispose();
  });

  it('clearPreview cancels an in-flight preview so getPreviewMeshes stays null', async () => {
    const { store, sketchId } = seedRectSketch();
    const controller = createRebuildController(store, createFakeKernel());
    const pending = controller.preview([
      {
        id: 'ex-prev',
        name: 'Preview',
        suppressed: false,
        kind: 'extrude',
        sketchId,
        profileId: null,
        distanceMm: 10,
        direction: 'positive',
      },
    ]);
    controller.clearPreview();
    await pending;
    expect(controller.getPreviewMeshes()).toBeNull();
    controller.dispose();
  });
});
