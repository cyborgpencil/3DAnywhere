import { describe, expect, it } from 'vitest';
import { createDocumentStore } from '../store/documentStore';
import { addFeatureCommand, reorderFeatureCommand } from '../commands/featureCommands';
import { createDocument } from './factory';
import {
  buildDagParentMap,
  buildFeatureDag,
  canReorderFeature,
  getDownstreamFeatureIds,
  getUpstreamFeatureIds,
} from './featureDag';
import { resetFeatureFlags, setFeatureFlagOverride } from '../featureFlags';
import type { SketchNode } from './types';

function createDagTestDoc() {
  let doc = createDocument({ name: 'DAGTest' });
  const basePlaneId = Object.values(doc.nodes).find((n) => n.kind === 'plane')?.id ?? 'plane-xy';
  const sk1: SketchNode = {
    id: 'sk-1',
    kind: 'sketch',
    name: 'Sketch 1',
    parentId: doc.activeComponentId,
    visible: true,
    locked: false,
    planeId: basePlaneId,
    entities: {},
    dimensions: {},
    constraints: {},
  };
  const sk2: SketchNode = {
    id: 'sk-2',
    kind: 'sketch',
    name: 'Sketch 2',
    parentId: doc.activeComponentId,
    visible: true,
    locked: false,
    planeId: 'pl-face-1',
    entities: {},
    dimensions: {},
    constraints: {},
  };
  doc = {
    ...doc,
    nodes: {
      ...doc.nodes,
      'sk-1': sk1,
      'sk-2': sk2,
      'pl-face-1': {
        id: 'pl-face-1',
        kind: 'plane',
        name: 'Top Plane',
        parentId: doc.activeComponentId,
        visible: true,
        locked: false,
        originMm: { x: 0, y: 0, z: 20 },
        normal: { x: 0, y: 0, z: 1 },
        xAxis: { x: 1, y: 0, z: 0 },
        source: { kind: 'face', featureId: 'ex-1', role: 'cap:end' },
      },
      'body-1': {
        id: 'body-1',
        kind: 'body',
        name: 'Body 1',
        parentId: doc.activeComponentId,
        visible: true,
        locked: false,
        sourceFeatureId: 'ex-1',
      },
    },
  };
  const store = createDocumentStore(doc);
  store.dispatch(
    addFeatureCommand(doc.activeComponentId, {
      id: 'ex-1',
      kind: 'extrude',
      name: 'Extrude 1',
      suppressed: false,
      sketchId: 'sk-1',
      profileId: null,
      distanceMm: 20,
      direction: 'positive',
    }),
  );
  store.dispatch(
    addFeatureCommand(doc.activeComponentId, {
      id: 'ex-2',
      kind: 'extrude',
      name: 'Extrude 2',
      suppressed: false,
      sketchId: 'sk-1',
      profileId: null,
      distanceMm: 10,
      direction: 'positive',
    }),
  );
  store.dispatch(
    addFeatureCommand(doc.activeComponentId, {
      id: 'cut-1',
      kind: 'cut',
      name: 'Cut 1',
      suppressed: false,
      sketchId: 'sk-2',
      profileId: null,
      distanceMm: 5,
      direction: 'positive',
      targetBodyIds: ['body-1'],
    }),
  );
  store.dispatch(
    addFeatureCommand(doc.activeComponentId, {
      id: 'fil-1',
      kind: 'fillet',
      mode: 'fillet',
      name: 'Fillet 1',
      suppressed: false,
      edges: [{ featureId: 'ex-1', roleA: 'cap:end', roleB: 'side:s1' }],
      radiusMm: 2,
      tangentChain: false,
    }),
  );
  store.dispatch(
    addFeatureCommand(doc.activeComponentId, {
      id: 'hol-1',
      kind: 'hole',
      name: 'Hole 1',
      suppressed: false,
      face: { kind: 'face', featureId: 'ex-1', role: 'cap:end' },
      pointsMm: [{ x: 5, y: 5 }],
      holeType: 'simple',
      diameterMm: 4,
      depth: 10,
    }),
  );
  return store.getDocument();
}

describe('featureDag', () => {
  it('tracks direct, indirect sketch-on-face, BodyNode, and body-mutation DAG edges', () => {
    const doc = createDagTestDoc();
    const dag = buildFeatureDag(doc);
    expect(dag.cycles).toHaveLength(0);
    expect(dag.nodes['ex-1']?.parentFeatureIds).toEqual([]);
    expect(dag.nodes['ex-2']?.parentFeatureIds).toEqual([]);
    // Cut 1 depends on ex-1 both via pl-face-1 (sketch plane) and targetBodyIds: ['body-1'].
    expect(dag.nodes['cut-1']?.parentFeatureIds).toEqual(['ex-1']);
    // Fillet 1 modifies ex-1 after cut-1, and Hole 1 follows fillet-1 on the same body.
    expect(dag.nodes['fil-1']?.parentFeatureIds).toEqual(['ex-1', 'cut-1']);
    expect(dag.nodes['hol-1']?.parentFeatureIds).toEqual(['ex-1', 'fil-1']);
    expect(getUpstreamFeatureIds(dag, 'hol-1')).toEqual(['ex-1', 'cut-1', 'fil-1']);
    expect(getDownstreamFeatureIds(dag, 'ex-1')).toEqual(['cut-1', 'fil-1', 'hol-1']);
    expect(getDownstreamFeatureIds(dag, 'ex-2')).toEqual([]);
    expect(buildDagParentMap(dag)['ex-2']).toEqual([]);
  });

  it('validates feature reordering and blocks cyclic moves by default with flag-off opt-out', () => {
    resetFeatureFlags();
    try {
      const doc = createDagTestDoc();
      const dag = buildFeatureDag(doc);
      // Independent ex-2 can move before ex-1.
      expect(canReorderFeature(dag, 'ex-2', 0)).toEqual({ ok: true });
      // Dependent hol-1 cannot move before ex-1 / fil-1.
      const bad = canReorderFeature(dag, 'hol-1', 0);
      expect(bad.ok).toBe(false);

      // Default ON rejects invalid dependency-breaking reorder with clear error.
      expect(() =>
        createDocumentStore(doc).dispatch(reorderFeatureCommand(doc.activeComponentId, 'hol-1', 0)),
      ).toThrow(/Cannot move before upstream dependency/);
      // Independent move succeeds.
      expect(() =>
        createDocumentStore(doc).dispatch(reorderFeatureCommand(doc.activeComponentId, 'ex-2', 0)),
      ).not.toThrow();

      // Explicit flag OFF preserves legacy behavior.
      setFeatureFlagOverride('parametricDagTopo', false);
      expect(() =>
        createDocumentStore(doc).dispatch(reorderFeatureCommand(doc.activeComponentId, 'hol-1', 0)),
      ).not.toThrow();
    } finally {
      resetFeatureFlags();
    }
  });
});
