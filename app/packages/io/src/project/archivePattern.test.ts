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
});
