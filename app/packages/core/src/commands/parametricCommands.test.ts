import { describe, expect, it } from 'vitest';
import {
  addFeatureCommand,
  addPlaneCommand,
  applyParametricObjectCommand,
  createDocument,
  createDocumentStore,
  createSketchCommand,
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

describe('parametric addon commands', () => {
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

  it('remaps downstream Move/Rotate/Scale, Hole, Fillet, Boolean, Split, Shell, Pattern, Mirror, DirectEdit, and Sketch-on-face across parametric updates with 1-step Undo/Redo', () => {
    const base = createDocument({ name: 'Param Chain' });
    const compId = base.activeComponentId;
    const store = createDocumentStore(base);

    const planV1 = {
      ...makePlan('inst-chain', 25, 'v1'),
      componentId: compId,
      features: [
        {
          id: 'f-base-v1',
          name: 'Bin Base',
          op: 'new' as const,
          sketchId: 'sk-outer-v1',
          distanceMm: 25,
        },
        {
          id: 'f-cut-v1',
          name: 'Bin Cut',
          op: 'cut' as const,
          sketchId: 'sk-pocket-v1',
          distanceMm: 20,
          negative: true,
        },
        {
          id: 'f-rib-v1',
          name: 'Bin Rib',
          op: 'add' as const,
          sketchId: 'sk-outer-v1',
          distanceMm: 4,
          targetFeatureId: 'f-cut-v1',
        },
      ],
    } satisfies ApplyParametricObjectInput;
    store.dispatch(applyParametricObjectCommand(planV1));

    const toolDoc = createSketchCommand({ id: 'sk-tool' }).apply(store.getDocument()).nextDoc;
    store.replaceDocument(toolDoc, 'Add tool sketch');

    store.dispatchBatch('Add downstream features', [
      addFeatureCommand(compId, {
        id: 'mv-1',
        kind: 'move',
        name: 'Transform 1',
        suppressed: false,
        targetKind: 'solid',
        targetIds: ['f-cut-v1'],
        deltaMm: { x: 20, y: 10, z: 0 },
        rotationDeg: { x: 0, y: 0, z: 30 },
        scale: { x: 1.5, y: 1.5, z: 1.5 },
        pivotMm: { x: 5, y: 5, z: 0 },
      }),
      addFeatureCommand(compId, {
        id: 'hole-1',
        kind: 'hole',
        name: 'Hole 1',
        suppressed: false,
        face: { kind: 'face', featureId: 'f-base-v1', role: 'cap:end' },
        targetBodyId: 'f-rib-v1',
        pointsMm: [{ x: 0, y: 0 }],
        holeType: 'simple',
        diameterMm: 6,
        depth: 'through',
      }),
      addFeatureCommand(compId, {
        id: 'fillet-1',
        kind: 'fillet',
        name: 'Fillet 1',
        suppressed: false,
        mode: 'fillet',
        edges: [
          {
            featureId: 'f-cut-v1',
            roleA: 'f-base-v1:cap:end',
            roleB: 'f-cut-v1:side:sk-pocket-v1-r0-l0',
          },
        ],
        radiusMm: 1,
        tangentChain: false,
      }),
      addFeatureCommand(compId, {
        id: 'bool-1',
        kind: 'boolean',
        name: 'Boolean 1',
        suppressed: false,
        operation: 'union',
        targetBodyId: 'f-cut-v1',
        toolBodyIds: ['other-body'],
        keepTools: false,
      }),
      addFeatureCommand(compId, {
        id: 'split-1',
        kind: 'split',
        name: 'Split 1',
        suppressed: false,
        bodyId: 'f-cut-v1',
        tool: {
          kind: 'face',
          face: { kind: 'face', featureId: 'f-rib-v1', role: 'cap:end' },
          offsetMm: 0,
        },
        keep: 'both',
      }),
      addFeatureCommand(compId, {
        id: 'shell-1',
        kind: 'shell',
        name: 'Shell 1',
        suppressed: false,
        bodyId: 'f-cut-v1',
        thicknessMm: 2,
        direction: 'inside',
        openFaces: [{ kind: 'face', featureId: 'f-base-v1', role: 'cap:end' }],
      }),
      addFeatureCommand(compId, {
        id: 'pat-1',
        kind: 'linear-pattern',
        name: 'Pattern 1',
        suppressed: false,
        bodyId: 'f-cut-v1',
        direction: { kind: 'base', axis: 'x' },
        count: 2,
        distanceMode: 'spacing',
        distanceMm: 50,
        result: 'new-bodies',
      }),
      addFeatureCommand(compId, {
        id: 'pat-feat-1',
        kind: 'linear-pattern',
        name: 'Feature Pattern 1',
        suppressed: false,
        bodyId: 'f-base-v1',
        targetKind: 'features',
        featureIds: ['f-cut-v1'],
        arrangement: 'linear',
        direction: { kind: 'base', axis: 'x' },
        count: 2,
        distanceMode: 'spacing',
        distanceMm: 20,
        result: 'join',
      }),
      addFeatureCommand(compId, {
        id: 'cpat-1',
        kind: 'circular-pattern',
        name: 'Circ 1',
        suppressed: false,
        bodyId: 'f-cut-v1',
        axis: { kind: 'base', axis: 'z' },
        count: 3,
        totalAngleDeg: 360,
        result: 'new-bodies',
      }),
      addFeatureCommand(compId, {
        id: 'mir-1',
        kind: 'mirror-body',
        name: 'Mirror 1',
        suppressed: false,
        bodyId: 'f-cut-v1',
        plane: { kind: 'base', plane: 'YZ' },
        result: 'new-body',
      }),
      addFeatureCommand(compId, {
        id: 'pushpull-1',
        kind: 'direct-edit',
        name: 'Push/Pull 1',
        suppressed: false,
        bodyId: 'f-cut-v1',
        mode: 'push-pull',
        face: { kind: 'face', featureId: 'f-base-v1', role: 'cap:end' },
        distanceMm: 3,
      }),
      addPlaneCommand({
        id: 'pl-face-host',
        kind: 'plane',
        name: 'Hosted Face Plane',
        parentId: compId,
        visible: true,
        locked: false,
        originMm: { x: 0, y: 0, z: 25 },
        normal: { x: 0, y: 0, z: 1 },
        xAxis: { x: 1, y: 0, z: 0 },
        source: { kind: 'face', featureId: 'f-base-v1', role: 'cap:end' },
      }),
    ]);

    const planV2 = {
      ...makePlan('inst-chain', 40, 'v2'),
      componentId: compId,
      features: [
        {
          id: 'f-base-v2',
          name: 'Bin Base',
          op: 'new' as const,
          sketchId: 'sk-outer-v2',
          distanceMm: 40,
        },
        {
          id: 'f-cut-v2',
          name: 'Bin Cut',
          op: 'cut' as const,
          sketchId: 'sk-pocket-v2',
          distanceMm: 34,
          negative: true,
        },
        {
          id: 'f-rib-v2',
          name: 'Bin Rib',
          op: 'add' as const,
          sketchId: 'sk-outer-v2',
          distanceMm: 6,
          targetFeatureId: 'f-cut-v2',
        },
      ],
    } satisfies ApplyParametricObjectInput;
    store.dispatch(applyParametricObjectCommand(planV2));

    const updatedDoc = store.getDocument();
    const updatedComp = updatedDoc.nodes[compId];
    expect(updatedComp?.kind).toBe('component');
    if (updatedComp?.kind !== 'component') return;
    const byId = new Map(updatedComp.features.map((f) => [f.id, f]));
    expect(byId.get('mv-1')).toMatchObject({
      targetIds: ['f-cut-v2'],
      deltaMm: { x: 20, y: 10, z: 0 },
      rotationDeg: { x: 0, y: 0, z: 30 },
      scale: { x: 1.5, y: 1.5, z: 1.5 },
      pivotMm: { x: 5, y: 5, z: 0 },
    });
    expect(byId.get('hole-1')).toMatchObject({
      face: { kind: 'face', featureId: 'f-base-v2', role: 'cap:end' },
      targetBodyId: 'f-cut-v2',
    });
    expect(byId.get('fillet-1')).toMatchObject({
      edges: [
        {
          featureId: 'f-cut-v2',
          roleA: 'f-base-v2:cap:end',
          roleB: 'f-cut-v2:side:sk-pocket-v2-r0-l0',
        },
      ],
    });
    expect(byId.get('bool-1')).toMatchObject({
      targetBodyId: 'f-cut-v2',
      toolBodyIds: ['other-body'],
    });
    expect(byId.get('split-1')).toMatchObject({
      bodyId: 'f-cut-v2',
      tool: { kind: 'face', face: { kind: 'face', featureId: 'f-rib-v2', role: 'cap:end' } },
    });
    expect(byId.get('shell-1')).toMatchObject({
      bodyId: 'f-cut-v2',
      openFaces: [{ kind: 'face', featureId: 'f-base-v2', role: 'cap:end' }],
    });
    expect(byId.get('pat-1')).toMatchObject({ bodyId: 'f-cut-v2' });
    expect(byId.get('pat-feat-1')).toMatchObject({
      bodyId: 'f-cut-v2',
      featureIds: ['f-cut-v2'],
    });
    expect(byId.get('cpat-1')).toMatchObject({ bodyId: 'f-cut-v2' });
    expect(byId.get('mir-1')).toMatchObject({ bodyId: 'f-cut-v2' });
    expect(byId.get('pushpull-1')).toMatchObject({
      bodyId: 'f-cut-v2',
      face: { kind: 'face', featureId: 'f-base-v2', role: 'cap:end' },
    });
    const hostedPlane = updatedDoc.nodes['pl-face-host'];
    expect(hostedPlane?.kind).toBe('plane');
    if (hostedPlane?.kind === 'plane') {
      expect(hostedPlane.source).toEqual({
        kind: 'face',
        featureId: 'f-base-v2',
        role: 'cap:end',
      });
    }

    store.undo();
    const reverted = store.getDocument();
    const revertedComp = reverted.nodes[compId];
    if (revertedComp?.kind === 'component') {
      const revById = new Map(revertedComp.features.map((f) => [f.id, f]));
      expect(revById.get('mv-1')).toMatchObject({ targetIds: ['f-cut-v1'] });
      expect(revById.get('hole-1')).toMatchObject({ targetBodyId: 'f-rib-v1' });
      expect(revById.get('pat-feat-1')).toMatchObject({
        bodyId: 'f-base-v1',
        featureIds: ['f-cut-v1'],
      });
    }
  });

  it('builds open contours, free-frame planes, and sweep features that remap on regeneration', () => {
    const doc = createDocument({ name: 'Sweep Param Test' });
    const compId = doc.activeComponentId;
    const store = createDocumentStore(doc);

    const makeSweepPlan = (suffix: string, dia: number): ApplyParametricObjectInput => ({
      instanceId: 'inst-sweep',
      definitionId: 'hook',
      name: 'Round Wire Hook',
      componentId: compId,
      values: { dia },
      updatedAt: 1000,
      planes: [
        {
          id: `pl-prof-${suffix}`,
          name: 'Profile Plane',
          offsetMm: 0,
          frame: {
            originMm: { x: 0, y: 0, z: dia / 2 },
            normal: { x: 0, y: 1, z: 0 },
            xAxis: { x: 0, y: 0, z: 1 },
          },
        },
      ],
      sketches: [
        {
          id: `sk-path-${suffix}`,
          name: 'Spine',
          planeId: null,
          rects: [],
          contours: [
            {
              open: true,
              start: { x: 0, y: 0 },
              segments: [{ kind: 'line', to: { x: 0, y: 40 } }],
            },
          ],
        },
        {
          id: `sk-prof-${suffix}`,
          name: 'Wire Section',
          planeId: `pl-prof-${suffix}`,
          rects: [],
          circles: [{ x: 0, y: 0, d: dia }],
        },
      ],
      features: [
        {
          id: `f-sw-${suffix}`,
          name: 'Wire Sweep',
          kind: 'sweep',
          op: 'new',
          sketchId: `sk-prof-${suffix}`,
          pathSketchId: `sk-path-${suffix}`,
          distanceMm: 0,
        },
      ],
    });

    store.dispatch(applyParametricObjectCommand(makeSweepPlan('v1', 6)));
    const d1 = store.getDocument();
    const pl1 = d1.nodes['pl-prof-v1'];
    expect(pl1?.kind).toBe('plane');
    if (pl1?.kind === 'plane') {
      expect(pl1.source).toEqual({ kind: 'free' });
      expect(pl1.originMm).toEqual({ x: 0, y: 0, z: 3 });
    }
    const sk1 = d1.nodes['sk-path-v1'];
    expect(sk1?.kind).toBe('sketch');
    if (sk1?.kind === 'sketch') {
      // Open single-segment contour must NOT add a closing segment
      const lineCount = Object.values(sk1.entities).filter((e) => e.kind === 'line').length;
      expect(lineCount).toBe(1);
    }
    const comp1 = d1.nodes[compId];
    expect(comp1?.kind).toBe('component');
    if (comp1?.kind === 'component') {
      expect(comp1.features[0]).toMatchObject({
        id: 'f-sw-v1',
        kind: 'sweep',
        profileSketchId: 'sk-prof-v1',
        pathSketchId: 'sk-path-v1',
        operation: 'new-body',
      });
    }

    store.dispatch(applyParametricObjectCommand(makeSweepPlan('v2', 8)));
    const d2 = store.getDocument();
    const comp2 = d2.nodes[compId];
    if (comp2?.kind === 'component') {
      expect(comp2.features[0]?.id).toBe('f-sw-v2');
    }
    store.undo();
    const dUndo = store.getDocument();
    const compUndo = dUndo.nodes[compId];
    if (compUndo?.kind === 'component') {
      expect(compUndo.features[0]?.id).toBe('f-sw-v1');
    }
  });
});
