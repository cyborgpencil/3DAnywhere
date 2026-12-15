import { describe, expect, it } from 'vitest';
import {
  addFeatureCommand,
  createDocument,
  createDocumentStore,
  resetFeatureFlags,
  setFeatureFlagOverride,
  type FacePlaneSource,
  type SketchNode,
} from '@3da/core';
import type { RebuildResult } from '@3da/kernel';
import { attachFaceTopoSignature } from './pickFaceTopo';
import { buildFeatureStatusMap } from './workspacePackHelpers';

function buildDagStatusDoc() {
  let doc = createDocument({ name: 'DagStatusTest' });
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
  doc = {
    ...doc,
    nodes: { ...doc.nodes, 'sk-1': sk1 },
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
      face: { kind: 'face', featureId: 'ex-missing', role: 'cap:end' },
      pointsMm: [{ x: 5, y: 5 }],
      holeType: 'simple',
      diameterMm: 4,
      depth: 8,
    }),
  );
  return store.getDocument();
}

describe('pickFaceTopo and buildFeatureStatusMap', () => {
  it('attaches TopoSignature to FacePlaneSource by default and skips when parametricDagTopo is OFF', () => {
    resetFeatureFlags();
    try {
      const face: FacePlaneSource = { kind: 'face', featureId: 'ex-1', role: 'cap:end' };
      const rebuild: RebuildResult = {
        status: 'ok',
        rolledBackToLastGood: false,
        featureReports: [],
        shapes: [
          {
            handleId: 'h-1',
            featureId: 'ex-1',
            volumeMm3: 1000,
            boundingBoxMm: { min: { x: 0, y: 0, z: 0 }, max: { x: 10, y: 10, z: 10 } },
            faceCount: 1,
            edgeCount: 0,
            faces: [
              {
                faceId: 42,
                planar: true,
                geomType: 'plane',
                role: 'cap:end',
                sourceFeatureId: 'ex-1',
                normalizedCentroid: { x: 0.5, y: 0.5, z: 1 },
                plane: {
                  originMm: { x: 5, y: 5, z: 10 },
                  normal: { x: 0, y: 0, z: 1 },
                  xAxis: { x: 1, y: 0, z: 0 },
                },
              },
            ],
          },
        ],
      };

      const tagged = attachFaceTopoSignature(face, rebuild, 'ex-1', 42);
      expect(tagged.topo?.version).toBe(1);
      expect(tagged.topo?.geomType).toBe('plane');
      expect(tagged.topo?.normalizedCentroid).toEqual({ x: 0.5, y: 0.5, z: 1 });

      setFeatureFlagOverride('parametricDagTopo', false);
      expect(attachFaceTopoSignature(face, rebuild, 'ex-1', 42).topo).toBeUndefined();
    } finally {
      resetFeatureFlags();
    }
  });

  it('populates DAG dependency counts, reorder guards, and brokenRefKind under parametricDagTopo', () => {
    resetFeatureFlags();
    try {
      const doc = buildDagStatusDoc();
      const rebuild: RebuildResult = {
        status: 'rolled-back',
        rolledBackToLastGood: false,
        shapes: [],
        featureReports: [
          {
            featureId: 'ex-1',
            status: 'ok',
            skipped: false,
            cached: false,
            handleId: 'h-1',
            volumeMm3: 1000,
          },
          {
            featureId: 'hol-1',
            status: 'failed',
            skipped: false,
            cached: false,
            handleId: null,
            volumeMm3: null,
            message: 'Face plane missing',
            brokenRef: { kind: 'face', refLabel: 'face', reason: 'Face plane missing' },
          },
        ],
      };

      const onMap = buildFeatureStatusMap(rebuild, doc);
      expect(onMap['ex-1']?.downstreamCount).toBe(1);
      expect(onMap['ex-1']?.downstreamIds).toEqual(['fil-1']);
      expect(onMap['fil-1']?.canMoveUp).toBe(false);
      expect(onMap['fil-1']?.moveUpBlockedReason).toMatch(/upstream dependency/i);
      expect(onMap['hol-1']?.brokenRefKind).toBe('face');

      setFeatureFlagOverride('parametricDagTopo', false);
      const offMap = buildFeatureStatusMap(rebuild, doc);
      expect(offMap['ex-1']?.downstreamCount).toBeUndefined();
      expect(offMap['hol-1']?.brokenRefKind).toBeUndefined();
    } finally {
      resetFeatureFlags();
    }
  });
});
