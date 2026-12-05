import {
  addFeatureCommand,
  addSketchEntityCommand,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  findBasePlaneId,
  type EdgeRef,
  type Feature,
  type IdGenerator,
} from '@3da/core';
import { createFakeKernel } from '@3da/kernel';
import { describe, expect, it } from 'vitest';
import type { FilletDraft } from '../../../features/fillet/src/types';
import { createRebuildController } from '../model/rebuildController';
import {
  buildFilletPreviewFeatureList,
  filletDraftMatchesFeature,
  filletToolPreviewTone,
} from './filletSessionHelpers';

function seqIds(): IdGenerator {
  let n = 0;
  return () => {
    n += 1;
    return `id-${String(n)}`;
  };
}

function seedBoxStore() {
  const store = createDocumentStore(createDocument({ name: 'Part.3da', idGenerator: seqIds() }));
  const planeId = findBasePlaneId(store.getDocument(), 'XY');
  if (!planeId) throw new Error('missing XY');
  const sketchId = 'sk-box';
  store.dispatch(createSketchCommand({ id: sketchId, planeId }));
  const pts = [
    { id: 'p0', x: 0, y: 0 },
    { id: 'p1', x: 40, y: 0 },
    { id: 'p2', x: 40, y: 30 },
    { id: 'p3', x: 0, y: 30 },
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
  const lines: Array<[string, string, string]> = [
    ['l0', 'p0', 'p1'],
    ['l1', 'p1', 'p2'],
    ['l2', 'p2', 'p3'],
    ['l3', 'p3', 'p0'],
  ];
  for (const [id, a, b] of lines) {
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
  store.dispatch(
    addFeatureCommand(store.getDocument().activeComponentId, {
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
  return store;
}

const EDGE_A: EdgeRef = { featureId: 'ex-1', roleA: 'cap:end', roleB: 'side:l0' };
const EDGE_B: EdgeRef = { featureId: 'ex-1', roleA: 'cap:end', roleB: 'side:l1' };

const FILLET_DRAFT: FilletDraft = {
  mode: 'fillet',
  edges: [EDGE_A],
  radiusMm: 2,
  chamferType: 'equal',
  distanceMm: 2,
  distance2Mm: 2,
  angleDeg: 45,
  tangentChain: true,
};

const CHAMFER_DRAFT: FilletDraft = {
  mode: 'chamfer',
  edges: [EDGE_A],
  radiusMm: 2,
  chamferType: 'two-distances',
  distanceMm: 2,
  distance2Mm: 1.5,
  angleDeg: 35,
  tangentChain: false,
};

describe('filletSessionHelpers', () => {
  it('resolves tool-preview tone from draft validity and previewError', () => {
    expect(filletToolPreviewTone(null, true, null)).toBeNull();
    expect(filletToolPreviewTone(FILLET_DRAFT, false, null)).toBeNull();
    expect(filletToolPreviewTone(FILLET_DRAFT, true, 'Radius too large')).toBeNull();
    expect(filletToolPreviewTone(FILLET_DRAFT, true, null)).toBe('add');
    expect(filletToolPreviewTone(CHAMFER_DRAFT, true, null)).toBe('add');
  });

  it('builds preview feature lists for new and re-edited fillet and chamfer drafts', () => {
    const base: Feature[] = [
      {
        id: 'ex-1',
        name: 'Extrude 1',
        suppressed: false,
        kind: 'extrude',
        sketchId: 'sk-box',
        profileId: null,
        distanceMm: 10,
        direction: 'positive',
      },
    ];
    const added = buildFilletPreviewFeatureList(base, null, FILLET_DRAFT);
    expect(added).toHaveLength(2);
    expect(added[1]).toMatchObject({
      id: 'preview-fillet',
      name: 'Fillet Preview',
      kind: 'fillet',
      mode: 'fillet',
      radiusMm: 2,
    });

    const chamferTwoDist = buildFilletPreviewFeatureList(base, null, CHAMFER_DRAFT);
    expect(chamferTwoDist[1]).toMatchObject({
      name: 'Chamfer Preview',
      mode: 'chamfer',
      chamferType: 'two-distances',
      distanceMm: 2,
      distance2Mm: 1.5,
    });

    const chamferAngle = buildFilletPreviewFeatureList(base, null, {
      ...CHAMFER_DRAFT,
      chamferType: 'distance-angle',
    });
    expect(chamferAngle[1]).toMatchObject({
      chamferType: 'distance-angle',
      distanceMm: 2,
      angleDeg: 35,
    });

    const withFillet: Feature[] = [
      ...base,
      {
        id: 'fil-1',
        name: 'Fillet 1',
        suppressed: false,
        kind: 'fillet',
        mode: 'fillet',
        edges: [EDGE_A],
        radiusMm: 1,
        tangentChain: true,
      },
    ];
    const edited = buildFilletPreviewFeatureList(withFillet, 'fil-1', FILLET_DRAFT);
    expect(edited).toHaveLength(2);
    expect(edited[1]).toMatchObject({ id: 'fil-1', name: 'Fillet 1', radiusMm: 2 });
  });

  it('matches drafts against stored fillet and chamfer features', () => {
    const storedFillet: Feature = {
      id: 'fil-1',
      name: 'Fillet 1',
      suppressed: false,
      kind: 'fillet',
      mode: 'fillet',
      edges: [{ featureId: 'ex-1', roleA: 'side:l0', roleB: 'cap:end' }],
      radiusMm: 2,
      tangentChain: true,
    };
    expect(filletDraftMatchesFeature(FILLET_DRAFT, storedFillet)).toBe(true);
    expect(filletDraftMatchesFeature(FILLET_DRAFT, undefined)).toBe(false);
    expect(filletDraftMatchesFeature({ ...FILLET_DRAFT, radiusMm: 3 }, storedFillet)).toBe(false);
    expect(filletDraftMatchesFeature({ ...FILLET_DRAFT, tangentChain: false }, storedFillet)).toBe(
      false,
    );
    expect(filletDraftMatchesFeature({ ...FILLET_DRAFT, edges: [EDGE_B] }, storedFillet)).toBe(
      false,
    );

    const storedChamfer: Feature = {
      id: 'chm-1',
      name: 'Chamfer 1',
      suppressed: false,
      kind: 'fillet',
      mode: 'chamfer',
      edges: [EDGE_A],
      radiusMm: 2,
      chamferType: 'two-distances',
      distanceMm: 2,
      distance2Mm: 1.5,
      tangentChain: false,
    };
    expect(filletDraftMatchesFeature(CHAMFER_DRAFT, storedChamfer)).toBe(true);
    expect(filletDraftMatchesFeature({ ...CHAMFER_DRAFT, distance2Mm: 2.5 }, storedChamfer)).toBe(
      false,
    );

    const storedAngle: Feature = {
      ...storedChamfer,
      chamferType: 'distance-angle',
      angleDeg: 35,
    };
    expect(
      filletDraftMatchesFeature({ ...CHAMFER_DRAFT, chamferType: 'distance-angle' }, storedAngle),
    ).toBe(true);
    expect(
      filletDraftMatchesFeature(
        { ...CHAMFER_DRAFT, chamferType: 'distance-angle', angleDeg: 40 },
        storedAngle,
      ),
    ).toBe(false);
  });

  it('populates rebuildController.toolPreview and clears both slots on clearPreview or failure', async () => {
    const store = seedBoxStore();
    const ctrl = createRebuildController(store, createFakeKernel());
    await ctrl.rebuild();
    const comp = store.getDocument().nodes[store.getDocument().activeComponentId];
    const baseFeatures = comp?.kind === 'component' ? comp.features : [];

    const validList = buildFilletPreviewFeatureList(baseFeatures, null, FILLET_DRAFT);
    await Promise.all([ctrl.preview(validList, 'preview'), ctrl.toolPreview(validList, 'preview')]);
    expect(ctrl.getPreviewError()).toBeNull();
    expect(ctrl.getPreviewMeshes()).toHaveLength(1);
    expect(ctrl.getToolPreviewMeshes()).toHaveLength(1);

    const oversizedList = buildFilletPreviewFeatureList(baseFeatures, null, {
      ...FILLET_DRAFT,
      radiusMm: 25,
    });
    await Promise.all([
      ctrl.preview(oversizedList, 'preview'),
      ctrl.toolPreview(oversizedList, 'preview'),
    ]);
    expect(ctrl.getPreviewError()).toContain('too large');
    expect(ctrl.getToolPreviewMeshes()).toBeNull();

    await Promise.all([ctrl.preview(validList, 'preview'), ctrl.toolPreview(validList, 'preview')]);
    expect(ctrl.getToolPreviewMeshes()).toHaveLength(1);
    ctrl.clearPreview();
    expect(ctrl.getPreviewMeshes()).toBeNull();
    expect(ctrl.getToolPreviewMeshes()).toBeNull();
    ctrl.dispose();
  });
});
