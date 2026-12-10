import { describe, expect, it } from 'vitest';
import {
  applyParametricObjectCommand,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  isFeatureEnabled,
  removeParametricObjectCommand,
  setActiveSketchCommand,
  type ApplyParametricObjectInput,
} from '@3da/core';

function makePlan(
  instanceId: string,
  heightMm: number,
  suffix: string,
): ApplyParametricObjectInput {
  return {
    instanceId,
    definitionId: 'organizer-bin',
    name: 'Organizer Bin',
    componentId: 'comp-1',
    values: { L: 100, W: 60, H: heightMm },
    updatedAt: 1000,
    planes: [{ id: `pl-${suffix}`, name: 'Bin Top', offsetMm: heightMm }],
    sketches: [
      {
        id: `sk-outer-${suffix}`,
        name: 'Bin Outer',
        planeId: null,
        rects: [{ x: -50, y: -30, w: 100, h: 60 }],
      },
      {
        id: `sk-pocket-${suffix}`,
        name: 'Bin Pocket',
        planeId: `pl-${suffix}`,
        rects: [{ x: -45, y: -25, w: 90, h: 50 }],
      },
    ],
    features: [
      {
        id: `f-base-${suffix}`,
        name: 'Bin Base',
        op: 'new',
        sketchId: `sk-outer-${suffix}`,
        distanceMm: heightMm,
      },
      {
        id: `f-cut-${suffix}`,
        name: 'Bin Cut',
        op: 'cut',
        sketchId: `sk-pocket-${suffix}`,
        distanceMm: heightMm - 2,
        negative: true,
      },
    ],
  };
}

describe('parametric addon commands and flag', () => {
  it('defaults paramAddon feature flag ON', () => {
    expect(isFeatureEnabled('paramAddon')).toBe(true);
  });

  it('creates, regenerates in place, and removes parametric instance in atomic undoable steps', () => {
    const base = createSketchCommand({ id: 'sk-user' }).apply(
      createDocument({ name: 'Param Test' }),
    ).nextDoc;
    const compId = base.activeComponentId;
    const sketchId = 'sk-user';
    expect(base.activeSketchId).toBe(sketchId);
    const store = createDocumentStore(base);

    const planA: ApplyParametricObjectInput = {
      ...makePlan('inst-1', 30, 'a'),
      componentId: compId,
    };
    store.dispatch(applyParametricObjectCommand(planA));

    let doc = store.getDocument();
    expect(doc.activeSketchId).toBeNull();
    expect(doc.parametricObjects).toHaveLength(1);
    expect(doc.parametricObjects?.[0]?.ownedFeatureIds).toEqual(['f-base-a', 'f-cut-a']);
    const comp = doc.nodes[compId];
    expect(comp?.kind).toBe('component');
    if (comp?.kind === 'component') {
      expect(comp.features.map((f) => f.id)).toEqual(['f-base-a', 'f-cut-a']);
    }
    expect(doc.nodes['pl-a']?.kind).toBe('plane');
    expect(doc.nodes['sk-outer-a']?.kind).toBe('sketch');

    // Undo restores prior activeSketchId and removes all generated nodes/features in 1 step
    store.undo();
    doc = store.getDocument();
    expect(doc.activeSketchId).toBe(sketchId);
    expect(doc.parametricObjects ?? []).toHaveLength(0);
    expect(doc.nodes['pl-a']).toBeUndefined();

    // Redo then regenerate in place with new height/IDs
    store.redo();
    const planB: ApplyParametricObjectInput = {
      ...makePlan('inst-1', 42, 'b'),
      componentId: compId,
    };
    store.dispatch(applyParametricObjectCommand(planB));
    doc = store.getDocument();
    expect(doc.parametricObjects).toHaveLength(1);
    expect(doc.parametricObjects?.[0]?.values.H).toBe(42);
    expect(doc.nodes['pl-a']).toBeUndefined();
    expect(doc.nodes['pl-b']?.kind).toBe('plane');
    const compAfter = doc.nodes[compId];
    if (compAfter?.kind === 'component') {
      expect(compAfter.features.map((f) => f.id)).toEqual(['f-base-b', 'f-cut-b']);
    }

    // 1 undo rolls back regeneration cleanly to previous height/artifacts
    store.undo();
    doc = store.getDocument();
    expect(doc.parametricObjects?.[0]?.values.H).toBe(30);
    expect(doc.nodes['pl-a']?.kind).toBe('plane');
    expect(doc.nodes['pl-b']).toBeUndefined();

    // Remove instance + geometry cleanly
    store.dispatch(setActiveSketchCommand(null));
    store.dispatch(removeParametricObjectCommand('inst-1', true));
    doc = store.getDocument();
    expect(doc.parametricObjects ?? []).toHaveLength(0);
    expect(doc.nodes['pl-a']).toBeUndefined();
  });

  it('creates chamferedRects, arc/line contours, and LoftFeature with 1-step undo/redo', () => {
    const base = createDocument({ name: 'Corner Shapes' });
    const store = createDocumentStore(base);
    const plan: ApplyParametricObjectInput = {
      instanceId: 'inst-corners',
      definitionId: 'rugged-box',
      name: 'Corner Box',
      componentId: base.activeComponentId,
      values: { cornerStyle: 'chamfered', edgeChamfer: 2 },
      updatedAt: 2000,
      planes: [{ id: 'pl-chamfer', name: 'Chamfer Top', offsetMm: 2 }],
      sketches: [
        {
          id: 'sk-a',
          name: 'Chamfer Base',
          planeId: null,
          rects: [],
          chamferedRects: [{ x: 2, y: 2, w: 96, h: 76, c: 8 }],
        },
        {
          id: 'sk-b',
          name: 'Chamfer Top',
          planeId: 'pl-chamfer',
          rects: [],
          chamferedRects: [{ x: 0, y: 0, w: 100, h: 80, c: 9.17 }],
        },
        {
          id: 'sk-bumper',
          name: 'Corner Bumper',
          planeId: 'pl-chamfer',
          rects: [],
          contours: [
            {
              start: { x: -2, y: 10 },
              segments: [
                { kind: 'line', to: { x: -2, y: 4 } },
                { kind: 'arc', to: { x: 4, y: -2 }, mid: { x: -0.24, y: -0.24 } },
                { kind: 'line', to: { x: 10, y: -2 } },
                { kind: 'line', to: { x: 10, y: 1.4 } },
                { kind: 'line', to: { x: 1.4, y: 1.4 } },
                { kind: 'line', to: { x: 1.4, y: 10 } },
                { kind: 'line', to: { x: -2, y: 10 } },
              ],
            },
          ],
        },
      ],
      features: [
        {
          id: 'f-loft',
          name: 'Bottom Chamfer Loft',
          kind: 'loft',
          op: 'new',
          sketchId: 'sk-a',
          profileSketchIds: ['sk-a', 'sk-b'],
          ruled: true,
          distanceMm: 0,
        },
        {
          id: 'f-bumper',
          name: 'Corner Bumper',
          op: 'add',
          sketchId: 'sk-bumper',
          distanceMm: 20,
          direction: 'positive',
          targetFeatureId: 'f-loft',
        },
      ],
    };

    store.dispatch(applyParametricObjectCommand(plan));
    let doc = store.getDocument();
    const skA = doc.nodes['sk-a'];
    const skBumper = doc.nodes['sk-bumper'];
    expect(skA?.kind).toBe('sketch');
    if (skA?.kind === 'sketch') {
      const lines = Object.values(skA.entities).filter((e) => e.kind === 'line');
      expect(lines).toHaveLength(8);
    }
    expect(skBumper?.kind).toBe('sketch');
    if (skBumper?.kind === 'sketch') {
      const arcs = Object.values(skBumper.entities).filter((e) => e.kind === 'arc');
      const lines = Object.values(skBumper.entities).filter((e) => e.kind === 'line');
      expect(arcs).toHaveLength(1);
      expect(lines).toHaveLength(6);
    }
    const comp = doc.nodes[base.activeComponentId];
    expect(comp?.kind).toBe('component');
    if (comp?.kind === 'component') {
      expect(comp.features[0]).toMatchObject({
        kind: 'loft',
        profileSketchIds: ['sk-a', 'sk-b'],
        ruled: true,
        operation: 'new-body',
      });
    }

    store.undo();
    doc = store.getDocument();
    expect(doc.parametricObjects ?? []).toHaveLength(0);
    expect(doc.nodes['sk-a']).toBeUndefined();
    store.redo();
    doc = store.getDocument();
    expect(doc.parametricObjects).toHaveLength(1);
  });
});
