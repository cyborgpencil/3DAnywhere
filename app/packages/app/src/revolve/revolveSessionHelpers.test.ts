import {
  addSketchEntityCommand,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  findBasePlaneId,
  type Feature,
  type IdGenerator,
} from '@3da/core';
import { createFakeKernel } from '@3da/kernel';
import { describe, expect, it } from 'vitest';
import type { RevolveDraft } from '../../../features/revolve/src/index';
import { createRebuildController } from '../model/rebuildController';
import {
  revolveDraftMatchesFeature,
  revolveToolPreviewFeature,
  revolveToolPreviewTone,
} from './revolveSessionHelpers';

function seqIds(): IdGenerator {
  let n = 0;
  return () => {
    n += 1;
    return `id-${String(n)}`;
  };
}

function seedOffAxisRectSketch() {
  const store = createDocumentStore(createDocument({ name: 'Part.3da', idGenerator: seqIds() }));
  const planeId = findBasePlaneId(store.getDocument(), 'XY');
  if (!planeId) throw new Error('missing XY');
  const sketchId = 'sk-rev';
  store.dispatch(createSketchCommand({ id: sketchId, planeId }));
  const pts = [
    { id: 'p0', x: 10, y: -10 },
    { id: 'p1', x: 30, y: -10 },
    { id: 'p2', x: 30, y: 10 },
    { id: 'p3', x: 10, y: 10 },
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
  return { store, sketchId };
}

const BASE_DRAFT: RevolveDraft = {
  sketchId: 'sk-rev',
  profileId: null,
  axis: { kind: 'base', axis: 'y' },
  angleMode: 'one-side',
  angleDeg: 180,
  angle2Deg: 0,
  flip: false,
  operation: 'new-body',
  targetBodyIds: [],
};

describe('revolveSessionHelpers', () => {
  it('builds a standalone new-body preview-tool feature even for cut or join', () => {
    expect(revolveToolPreviewFeature({ ...BASE_DRAFT, sketchId: null })).toBeNull();
    expect(revolveToolPreviewFeature({ ...BASE_DRAFT, axis: null })).toBeNull();

    const cutPreview = revolveToolPreviewFeature({
      ...BASE_DRAFT,
      operation: 'cut',
      targetBodyIds: ['body-1'],
      angleMode: 'two-sides',
      angleDeg: 90,
      angle2Deg: 45,
      flip: true,
    });
    expect(cutPreview).toEqual({
      id: 'preview-tool',
      name: 'Preview Tool',
      suppressed: false,
      kind: 'revolve',
      sketchId: 'sk-rev',
      profileId: null,
      axis: { kind: 'base', axis: 'y' },
      angleMode: 'two-sides',
      angleDeg: 90,
      angle2Deg: 45,
      flip: true,
      operation: 'new-body',
    });

    const fullPreview = revolveToolPreviewFeature({
      ...BASE_DRAFT,
      angleMode: 'full',
      angleDeg: 120,
      operation: 'join',
    });
    expect(fullPreview?.angleDeg).toBe(360);
    expect(fullPreview?.operation).toBe('new-body');
  });

  it('maps revolve tool-preview tones for new-body, join, cut, and invalid drafts', () => {
    expect(revolveToolPreviewTone(null, true)).toBeNull();
    expect(revolveToolPreviewTone(BASE_DRAFT, false)).toBeNull();
    expect(revolveToolPreviewTone(BASE_DRAFT, true)).toBe('add');
    expect(revolveToolPreviewTone({ ...BASE_DRAFT, operation: 'join' }, true)).toBe('add');
    expect(revolveToolPreviewTone({ ...BASE_DRAFT, operation: 'cut' }, true)).toBe('remove');
  });

  it('compares drafts against stored revolve features so unchanged OK adds no undo step', () => {
    const stored: Feature = {
      id: 'rev-1',
      name: 'Revolve 1',
      suppressed: false,
      kind: 'revolve',
      sketchId: 'sk-rev',
      profileId: null,
      axis: { kind: 'base', axis: 'y' },
      angleMode: 'one-side',
      angleDeg: 180,
      flip: false,
      operation: 'new-body',
    };
    expect(revolveDraftMatchesFeature(BASE_DRAFT, stored)).toBe(true);
    expect(revolveDraftMatchesFeature(BASE_DRAFT, undefined)).toBe(false);
    expect(revolveDraftMatchesFeature({ ...BASE_DRAFT, angleDeg: 90 }, stored)).toBe(false);
    expect(revolveDraftMatchesFeature({ ...BASE_DRAFT, flip: true }, stored)).toBe(false);
    expect(
      revolveDraftMatchesFeature({ ...BASE_DRAFT, axis: { kind: 'line', entityId: 'ax' } }, stored),
    ).toBe(false);
    expect(revolveDraftMatchesFeature({ ...BASE_DRAFT, operation: 'cut' }, stored)).toBe(false);

    const cutStored: Feature = {
      ...stored,
      operation: 'cut',
      targetBodyIds: ['b1'],
    };
    expect(
      revolveDraftMatchesFeature(
        { ...BASE_DRAFT, operation: 'cut', targetBodyIds: ['b1'] },
        cutStored,
      ),
    ).toBe(true);
    expect(
      revolveDraftMatchesFeature(
        { ...BASE_DRAFT, operation: 'cut', targetBodyIds: ['b2'] },
        cutStored,
      ),
    ).toBe(false);
  });

  it('populates rebuildController.toolPreview for a cut revolve draft without prior bodies', async () => {
    const { store } = seedOffAxisRectSketch();
    const ctrl = createRebuildController(store, createFakeKernel());
    const toolFeat = revolveToolPreviewFeature({
      ...BASE_DRAFT,
      operation: 'cut',
      targetBodyIds: ['missing-body'],
    });
    expect(toolFeat).not.toBeNull();
    if (!toolFeat) return;

    const meshes = await ctrl.toolPreview([toolFeat], 'preview');
    expect(meshes).toHaveLength(1);
    expect(ctrl.getToolPreviewMeshes()).toHaveLength(1);

    ctrl.clearPreview();
    expect(ctrl.getToolPreviewMeshes()).toBeNull();
    ctrl.dispose();
  });
});
