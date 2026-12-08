import { describe, expect, it } from 'vitest';
import {
  addSketchEntityCommand,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  type ProjectDocument,
} from '@3da/core';
import type { ExtrudeDraft } from '../../../features/extrude/src/index';
import {
  draftPatchForGhostPick,
  ghostHoverKey,
  ghostProfileLabel,
  ghostProfileSources,
  parseGhostHoverKey,
  partGhostSketchIds,
  pickedGhostSketchForExtrude,
  sketchRegions,
} from './ghostProfilePick';

function circle(sketchId: string, n: string, xMm: number, diameterMm: number) {
  return [
    addSketchEntityCommand(sketchId, {
      id: `p${n}`,
      kind: 'point',
      xMm,
      yMm: 0,
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: `c${n}`,
      kind: 'circle',
      centerPointId: `p${n}`,
      diameterMm,
      construction: false,
    }),
  ];
}

/** Sketch 1 has two circles, Sketch 2 one circle, Sketch 3 only a point (no profile). */
function threeSketches(): ProjectDocument {
  const store = createDocumentStore(createDocument());
  store.dispatchBatch('Sketches', [
    createSketchCommand({ id: 'sk-1', activate: false }),
    ...circle('sk-1', '1', 0, 10),
    ...circle('sk-1', '2', 30, 20),
    createSketchCommand({ id: 'sk-2', activate: false }),
    ...circle('sk-2', '3', 0, 8),
    createSketchCommand({ id: 'sk-3', activate: false }),
    addSketchEntityCommand('sk-3', {
      id: 'p9',
      kind: 'point',
      xMm: 0,
      yMm: 0,
      construction: false,
    }),
  ]);
  return store.getDocument();
}

const draft: ExtrudeDraft = {
  distanceMm: 10,
  direction: 'positive',
  operation: 'add',
  sketchId: 'sk-2',
  targetBodyIds: [],
};

describe('ghost profile picking for Extrude (mt-06)', () => {
  const doc = threeSketches();
  const ghosts = ['sk-1', 'sk-2', 'sk-3'];

  it('offers every eye-on sketch with a closed profile, never one without', () => {
    const sources = ghostProfileSources({
      doc,
      ghostSketchIds: ghosts,
      draft,
      editing: false,
      built: null,
    });
    expect(sources.map((s) => s.sketchId)).toEqual(['sk-1', 'sk-2']);
    expect(sources[0]?.regions).toHaveLength(2);
  });

  it('only offers sketches whose eye is on (hidden sketches are not in the list)', () => {
    const sources = ghostProfileSources({
      doc,
      ghostSketchIds: ['sk-2'],
      draft,
      editing: false,
      built: null,
    });
    expect(sources.map((s) => s.sketchId)).toEqual(['sk-2']);
  });

  it("leaves out the draft's own sketch while its regions are being picked", () => {
    const picking: ExtrudeDraft = { ...draft, regionMode: 'pick', profileIds: ['profile-1'] };
    const sources = ghostProfileSources({
      doc,
      ghostSketchIds: ghosts,
      draft: picking,
      editing: false,
      built: null,
    });
    expect(sources.map((s) => s.sketchId)).toEqual(['sk-1']);
  });

  it('offers nothing while re-editing a feature or extruding an SVG import', () => {
    expect(
      ghostProfileSources({ doc, ghostSketchIds: ghosts, draft, editing: true, built: null }),
    ).toEqual([]);
    const svg: ExtrudeDraft = { ...draft, svgFileName: 'a.svg' };
    expect(
      ghostProfileSources({ doc, ghostSketchIds: ghosts, draft: svg, editing: false, built: null }),
    ).toEqual([]);
  });

  it('a pick switches the Extrude to that sketch with exactly that profile', () => {
    expect(draftPatchForGhostPick({ sketchId: 'sk-1', regionId: 'profile-2' })).toEqual({
      sketchId: 'sk-1',
      regionMode: 'pick',
      profileIds: ['profile-2'],
      ghostPick: true,
    });
  });

  it('round-trips the hover key and ignores plain region ids', () => {
    const hit = { sketchId: 'sk-1', regionId: 'profile-2' };
    expect(parseGhostHoverKey(ghostHoverKey(hit))).toEqual(hit);
    expect(parseGhostHoverKey('profile-2')).toBeNull();
    expect(parseGhostHoverKey(null)).toBeNull();
  });

  it('labels the Profile field like the frame', () => {
    expect(ghostProfileLabel('Sketch 3', 1, 2)).toBe('Sketch 3 · 1 of 2');
    expect(ghostProfileLabel('Sketch 3', 0, 2)).toBe('pick a profile');
  });

  it('opens Extrude on a picked ghost sketch only when it is eye-on and has a profile', () => {
    expect(pickedGhostSketchForExtrude(doc, new Set(['sk-3', 'sk-1']), ghosts)).toBe('sk-1');
    expect(pickedGhostSketchForExtrude(doc, new Set(['sk-1']), ['sk-2'])).toBeNull();
    expect(sketchRegions(doc, 'sk-3')).toEqual([]);
  });

  it('lists visible sketches in Part mode and respects hidden visibility', () => {
    expect(partGhostSketchIds(doc, { mode: 'part', shown: new Set() })).toEqual([
      'sk-1',
      'sk-2',
      'sk-3',
    ]);
    const sk2 = doc.nodes['sk-2'];
    if (!sk2) throw new Error('expected sk-2');
    const hiddenDoc = {
      ...doc,
      nodes: {
        ...doc.nodes,
        'sk-2': { ...sk2, visible: false },
      },
    };
    expect(partGhostSketchIds(hiddenDoc, { mode: 'part', shown: new Set() })).toEqual([
      'sk-1',
      'sk-3',
    ]);
    expect(partGhostSketchIds(doc, { mode: 'sketch', shown: new Set(['sk-1']) })).toEqual([
      'sk-1',
      'sk-2',
      'sk-3',
    ]);
  });
});
