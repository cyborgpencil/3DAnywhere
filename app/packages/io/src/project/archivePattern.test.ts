import { describe, expect, it } from 'vitest';
import {
  addFeatureCommand,
  createDocument,
  createDocumentStore,
  type LinearPatternFeature,
} from '@3da/core';
import { packProjectArchive, unpackProjectArchive } from './archive';

describe('LinearPatternFeature .3da archive validation', () => {
  it('round-trips base/vector directions, spacing/total, join/new-bodies and rejects invalid fields', () => {
    const store = createDocumentStore(createDocument({ name: 'Pattern archive' }));
    const compId = store.getDocument().activeComponentId;
    const p1: LinearPatternFeature = {
      id: 'pat-1',
      name: 'Pattern 1',
      suppressed: false,
      kind: 'linear-pattern',
      bodyId: 'ex-1',
      direction: { kind: 'base', axis: 'y', flip: true },
      count: 4,
      distanceMode: 'spacing',
      distanceMm: 15,
      result: 'join',
    };
    const p2: LinearPatternFeature = {
      id: 'pat-2',
      name: 'Pattern 2',
      suppressed: false,
      kind: 'linear-pattern',
      bodyId: 'ex-1',
      direction: { kind: 'vector', dir: { x: 1, y: 1, z: 0 }, label: 'Line 1' },
      count: 3,
      distanceMode: 'total',
      distanceMm: 40,
      result: 'new-bodies',
    };
    store.dispatch(addFeatureCommand(compId, p1));
    store.dispatch(addFeatureCommand(compId, p2));

    const doc = store.getDocument();
    const unpacked = unpackProjectArchive(packProjectArchive({ document: doc }));
    expect(unpacked.document).toEqual(doc);

    const mutateAndUnpack = (patch: Record<string, unknown>): void => {
      const badDoc = structuredClone(doc) as unknown as {
        nodes: Record<string, { kind: string; features?: unknown[] }>;
      };
      const comp = badDoc.nodes[compId];
      if (comp?.features?.[0]) {
        Object.assign(comp.features[0], patch);
      }
      unpackProjectArchive(packProjectArchive({ document: badDoc as unknown as typeof doc }));
    };

    expect(() => {
      mutateAndUnpack({ count: 1 });
    }).toThrow(/invalid linear pattern feature/i);
    expect(() => {
      mutateAndUnpack({ count: 201 });
    }).toThrow(/invalid linear pattern feature/i);
    expect(() => {
      mutateAndUnpack({ distanceMm: 0 });
    }).toThrow(/invalid linear pattern feature/i);
    expect(() => {
      mutateAndUnpack({ direction: { kind: 'vector', dir: { x: 0, y: 0, z: 0 } } });
    }).toThrow(/invalid linear pattern feature/i);
    expect(() => {
      mutateAndUnpack({ result: 'replace' });
    }).toThrow(/invalid linear pattern feature/i);
  });

  it('round-trips feature-targeted Linear, Grid, and Circular patterns and validates new constraints', () => {
    const store = createDocumentStore(createDocument({ name: 'Feature array archive' }));
    const compId = store.getDocument().activeComponentId;
    const gridHole: LinearPatternFeature = {
      id: 'pat-grid',
      name: 'Pattern 1',
      suppressed: false,
      kind: 'linear-pattern',
      targetKind: 'features',
      featureIds: ['ho-1', 'fi-1'],
      bodyId: 'ex-1',
      arrangement: 'grid',
      direction: { kind: 'base', axis: 'x' },
      count: 3,
      distanceMode: 'spacing',
      distanceMm: 12,
      direction2: { kind: 'base', axis: 'y', flip: true },
      count2: 2,
      distanceMode2: 'total',
      distance2Mm: 18,
      result: 'join',
    };
    const circHole: LinearPatternFeature = {
      id: 'pat-circ',
      name: 'Pattern 2',
      suppressed: false,
      kind: 'linear-pattern',
      targetKind: 'features',
      featureIds: ['ho-1'],
      bodyId: 'ex-1',
      arrangement: 'circular',
      direction: { kind: 'base', axis: 'z' },
      count: 6,
      distanceMode: 'spacing',
      distanceMm: 15,
      circularAxis: {
        kind: 'point-normal',
        originMm: { x: 10, y: 10, z: 5 },
        dir: { x: 0, y: 0, z: 1 },
        label: 'Top face',
      },
      totalAngleDeg: 360,
      angleMode: 'total',
      centerMode: 'body-center',
      result: 'join',
    };
    store.dispatch(addFeatureCommand(compId, gridHole));
    store.dispatch(addFeatureCommand(compId, circHole));

    const doc = store.getDocument();
    const unpacked = unpackProjectArchive(packProjectArchive({ document: doc }));
    expect(unpacked.document).toEqual(doc);

    const mutateAt = (index: number, patch: Record<string, unknown>): void => {
      const badDoc = structuredClone(doc) as unknown as {
        nodes: Record<string, { kind: string; features?: unknown[] }>;
      };
      const comp = badDoc.nodes[compId];
      if (comp?.features?.[index]) {
        Object.assign(comp.features[index], patch);
      }
      unpackProjectArchive(packProjectArchive({ document: badDoc as unknown as typeof doc }));
    };

    expect(() => {
      mutateAt(0, { featureIds: [] });
    }).toThrow(/invalid linear pattern/i);
    expect(() => {
      mutateAt(0, { count2: 100 });
    }).toThrow(/invalid linear pattern/i);
    expect(() => {
      mutateAt(1, { totalAngleDeg: 361 });
    }).toThrow(/invalid linear pattern/i);
    expect(() => {
      mutateAt(1, {
        circularAxis: {
          kind: 'point-normal',
          originMm: { x: 0, y: 0, z: 0 },
          dir: { x: 0, y: 0, z: 0 },
        },
      });
    }).toThrow(/invalid linear pattern/i);
  });
});
