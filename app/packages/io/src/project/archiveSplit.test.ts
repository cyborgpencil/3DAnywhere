import { describe, expect, it } from 'vitest';
import {
  addFeatureCommand,
  createDocument,
  createDocumentStore,
  type SplitFeature,
} from '@3da/core';
import { ImportSafetyError } from '../safety/caps';
import { packProjectArchive, unpackProjectArchive } from './archive';

describe('project archive split tool variants', () => {
  it('round-trips face and body SplitFeature tools and rejects malformed variants', () => {
    const faceSplit: SplitFeature = {
      id: 'split-face',
      name: 'Split 1',
      suppressed: false,
      kind: 'split',
      bodyId: 'ext-1',
      tool: {
        kind: 'face',
        face: { kind: 'face', featureId: 'ext-2', role: 'cap:start' },
        offsetMm: 5,
      },
      keep: 'both',
    };
    const bodySplit: SplitFeature = {
      id: 'split-body',
      name: 'Split 2',
      suppressed: false,
      kind: 'split',
      bodyId: 'ext-1',
      tool: { kind: 'body', toolBodyId: 'ext-2' },
      keep: 'a',
    };
    const store = createDocumentStore(createDocument({ name: 'SplitModes.3da' }));
    const compId = store.getDocument().activeComponentId;
    store.dispatchBatch('Add splits', [
      addFeatureCommand(compId, faceSplit),
      addFeatureCommand(compId, bodySplit),
    ]);
    const packed = packProjectArchive({ document: store.getDocument(), savedAt: 1 });
    const reopened = unpackProjectArchive(packed);
    const comp = reopened.document.nodes[reopened.document.activeComponentId];
    expect(comp?.kind === 'component' ? comp.features : []).toEqual([faceSplit, bodySplit]);

    const packInvalid = (bad: SplitFeature) => {
      const badDoc = createDocument({ name: 'BadSplit.3da' });
      const badStore = createDocumentStore(badDoc);
      badStore.dispatch(addFeatureCommand(badDoc.activeComponentId, bad));
      return packProjectArchive({ document: badStore.getDocument(), savedAt: 1 });
    };

    expect(() =>
      unpackProjectArchive(
        packInvalid({ ...bodySplit, tool: { kind: 'body', toolBodyId: 'ext-1' } }),
      ),
    ).toThrow(ImportSafetyError);
    expect(() =>
      unpackProjectArchive(
        packInvalid({
          ...faceSplit,
          tool: {
            kind: 'face',
            face: { kind: 'face', featureId: '', role: 'cap:start' },
            offsetMm: 0,
          },
        }),
      ),
    ).toThrow(ImportSafetyError);
  });

  it('round-trips tilted face and plane SplitFeatures and rejects non-finite tilts', () => {
    const tiltedFaceSplit: SplitFeature = {
      id: 'split-face-tilt',
      name: 'Split 1',
      suppressed: false,
      kind: 'split',
      bodyId: 'ext-1',
      tool: {
        kind: 'face',
        face: { kind: 'face', featureId: 'ext-1', role: 'top' },
        offsetMm: -4,
        tiltUDeg: 15,
        tiltVDeg: -5,
      },
      keep: 'both',
    };
    const tiltedPlaneSplit: SplitFeature = {
      id: 'split-plane-tilt',
      name: 'Split 2',
      suppressed: false,
      kind: 'split',
      bodyId: 'ext-1',
      tool: {
        kind: 'plane',
        plane: 'YZ',
        offsetMm: 8,
        tiltUDeg: 10,
      },
      keep: 'a',
    };
    const store = createDocumentStore(createDocument({ name: 'TiltedSplits.3da' }));
    const compId = store.getDocument().activeComponentId;
    store.dispatchBatch('Add tilted splits', [
      addFeatureCommand(compId, tiltedFaceSplit),
      addFeatureCommand(compId, tiltedPlaneSplit),
    ]);
    const reopened = unpackProjectArchive(
      packProjectArchive({ document: store.getDocument(), savedAt: 1 }),
    );
    const comp = reopened.document.nodes[reopened.document.activeComponentId];
    expect(comp?.kind === 'component' ? comp.features : []).toEqual([
      tiltedFaceSplit,
      tiltedPlaneSplit,
    ]);

    const badDoc = createDocument({ name: 'BadTilt.3da' });
    const badStore = createDocumentStore(badDoc);
    badStore.dispatch(
      addFeatureCommand(badDoc.activeComponentId, {
        ...tiltedFaceSplit,
        tool: { ...tiltedFaceSplit.tool, tiltUDeg: Number.NaN } as SplitFeature['tool'],
      }),
    );
    expect(() =>
      unpackProjectArchive(packProjectArchive({ document: badStore.getDocument(), savedAt: 1 })),
    ).toThrow(ImportSafetyError);
  });
});
