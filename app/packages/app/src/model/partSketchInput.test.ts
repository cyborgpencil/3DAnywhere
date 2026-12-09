import { afterEach, describe, expect, it } from 'vitest';
import {
  addSketchEntityCommand,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  resetFeatureFlags,
  setFeatureFlagOverride,
  setNodeVisibilityCommand,
  type ProjectDocument,
} from '@3da/core';
import { applyHoleDraft } from '../../../features/hole/src/applyHole';
import type { HoleDraft, HoleFacePlane } from '../../../features/hole/src/types';
import { listExtrudableSketchOptions } from './extrudeSketchOptions';
import {
  extractHoleSketchPoints,
  resolveSelectedPartSketchId,
  sketchSelectionRef,
} from './partSketchInput';
import { createInitialSolidToolDraft } from '../solid-tools/solidToolsHelpers';

function buildSketchFixture(): ProjectDocument {
  const store = createDocumentStore(createDocument());
  store.dispatchBatch('Setup sketches', [
    createSketchCommand({ id: 'sk-1', activate: false }),
    addSketchEntityCommand('sk-1', {
      id: 'p1',
      kind: 'point',
      xMm: 10,
      yMm: 20,
      construction: false,
    }),
    addSketchEntityCommand('sk-1', {
      id: 'p2',
      kind: 'point',
      xMm: 30,
      yMm: 0,
      construction: false,
    }),
    addSketchEntityCommand('sk-1', {
      id: 'c1',
      kind: 'circle',
      centerPointId: 'p2',
      diameterMm: 12,
      construction: false,
    }),
    addSketchEntityCommand('sk-1', {
      id: 'p3',
      kind: 'point',
      xMm: 0,
      yMm: 0,
      construction: false,
    }),
    addSketchEntityCommand('sk-1', {
      id: 'p4',
      kind: 'point',
      xMm: 5,
      yMm: 0,
      construction: false,
    }),
    addSketchEntityCommand('sk-1', {
      id: 'l1',
      kind: 'line',
      startPointId: 'p3',
      endPointId: 'p4',
      construction: false,
    }),
    createSketchCommand({ id: 'sk-2', activate: false }),
    addSketchEntityCommand('sk-2', {
      id: 'p5',
      kind: 'point',
      xMm: 0,
      yMm: 0,
      construction: false,
    }),
    addSketchEntityCommand('sk-2', {
      id: 'c2',
      kind: 'circle',
      centerPointId: 'p5',
      diameterMm: 8,
      construction: false,
    }),
  ]);
  return store.getDocument();
}

describe('partSketchInput (Item 11)', () => {
  afterEach(() => {
    resetFeatureFlags();
  });

  it('resolves selected sketch in Part mode only when partSketchInputs flag is enabled', () => {
    const doc = buildSketchFixture();
    setFeatureFlagOverride('partSketchInputs', false);
    expect(
      resolveSelectedPartSketchId({
        doc,
        selectedSolids: [sketchSelectionRef('sk-2')],
      }),
    ).toBeNull();

    setFeatureFlagOverride('partSketchInputs', true);
    expect(
      resolveSelectedPartSketchId({
        doc,
        selectedSolids: [sketchSelectionRef('sk-2')],
        outlinerNodeId: 'sk-1',
      }),
    ).toBe('sk-2');
    expect(
      resolveSelectedPartSketchId({
        doc,
        selectedSolids: [],
        pickedSketchIds: new Set(['sk-1']),
      }),
    ).toBe('sk-1');
    expect(
      resolveSelectedPartSketchId({
        doc,
        selectedSolids: [],
        outlinerNodeId: 'sk-2',
      }),
    ).toBe('sk-2');
  });

  it('extracts standalone points and circle centers for Hole placement', () => {
    const doc = buildSketchFixture();
    const xyPlane: HoleFacePlane = {
      originMm: { x: 0, y: 0, z: 0 },
      normal: { x: 0, y: 0, z: 1 },
      xAxis: { x: 1, y: 0, z: 0 },
    };
    const pts = extractHoleSketchPoints(doc, 'sk-1', xyPlane);
    expect(pts).toEqual([
      { x: 10, y: 20 },
      { x: 30, y: 0 },
    ]);
  });

  it('auto-hides only the consumed sketch on applyHoleDraft OK', () => {
    setFeatureFlagOverride('partSketchInputs', true);
    const store = createDocumentStore(buildSketchFixture());
    const draft: HoleDraft = {
      face: { kind: 'face', featureId: 'ext-1', role: 'top' },
      targetBodyId: 'ext-1',
      faceLabel: 'Extrude 1 · Top',
      facePlane: {
        originMm: { x: 0, y: 0, z: 10 },
        normal: { x: 0, y: 0, z: 1 },
        xAxis: { x: 1, y: 0, z: 0 },
      },
      pointsMm: [{ x: 10, y: 20 }],
      holeType: 'simple',
      diameterMm: 6,
      depthMode: 'through',
      distanceDepthMm: 10,
      counterboreDiameterMm: 10,
      counterboreDepthMm: 4,
      countersinkDiameterMm: 10,
      countersinkAngleDeg: 90,
      consumedSketchId: 'sk-1',
    };
    let seq = 1;
    const applied = applyHoleDraft(store, draft, () => `id-${String((seq += 1))}`);
    expect(applied).not.toBeNull();
    const after = store.getDocument();
    expect(after.nodes['sk-1']?.visible).toBe(false);
    expect(after.nodes['sk-2']?.visible).toBe(true);
  });

  it('lists hidden sketches for Extrude when flag is on and prioritizes selected sketch for Sweep/Loft', () => {
    const store = createDocumentStore(buildSketchFixture());
    store.dispatch(setNodeVisibilityCommand('sk-1', false));
    const doc = store.getDocument();

    setFeatureFlagOverride('partSketchInputs', false);
    expect(listExtrudableSketchOptions(doc).map((o) => o.id)).toEqual(['sk-2']);

    setFeatureFlagOverride('partSketchInputs', true);
    const opts = listExtrudableSketchOptions(doc);
    expect(opts.map((o) => o.id)).toEqual(['sk-1', 'sk-2']);
    expect(opts[0]?.label).toContain('(hidden)');

    const sweepDraft = createInitialSolidToolDraft({
      kind: 'sweep',
      doc,
      built: null,
      meshes: [],
      selectedSolids: [sketchSelectionRef('sk-2')],
    });
    expect(sweepDraft.kind).toBe('sweep');
    if (sweepDraft.kind === 'sweep') {
      expect(sweepDraft.data.profileSketchId).toBe('sk-2');
      expect(sweepDraft.data.pathSketchId).toBe('sk-1');
    }
  });
});
