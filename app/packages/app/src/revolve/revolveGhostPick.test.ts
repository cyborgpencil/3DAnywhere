import { describe, expect, it, vi } from 'vitest';
import {
  addSketchEntityCommand,
  createDefaultCamera,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  type ProjectDocument,
} from '@3da/core';
import { createFakeKernel } from '@3da/kernel';
import {
  availableBaseAxesForSketch,
  pickDefaultAxis,
  validateRevolveDraft,
  type RevolveDraft,
} from '../../../features/revolve/src/index';
import { prepareKernelInput } from '../model/buildKernelProfiles';
import {
  ghostAxisHoverKey,
  ghostAxisSources,
  parseGhostAxisHoverKey,
  pickGhostAxisAt,
} from '../model/ghostAxisPick';
import {
  buildRevolvePickState,
  revolveAxisPickPatch,
  revolveProfilePickPatch,
} from './revolveGhostBinding';
import { revolveDraftMatchesFeature, revolveToolPreviewFeature } from './revolveSessionHelpers';
import { XY_PLANE_FRAME } from '../../../features/view-cube/src/index';
import { projectSketchToCanvas } from '../sketchProjection';
import { defaultIsoCamera } from '../../../features/view-cube/src/index';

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

function line(sketchId: string, n: string, x0: number, y0: number, x1: number, y1: number) {
  return [
    addSketchEntityCommand(sketchId, {
      id: `a${n}`,
      kind: 'point',
      xMm: x0,
      yMm: y0,
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: `b${n}`,
      kind: 'point',
      xMm: x1,
      yMm: y1,
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: `l${n}`,
      kind: 'line',
      startPointId: `a${n}`,
      endPointId: `b${n}`,
      construction: false,
    }),
  ];
}

function xzPlaneId(doc: ProjectDocument): string {
  const found = Object.values(doc.nodes).find(
    (node) => node.kind === 'plane' && node.source.kind === 'base' && node.source.plane === 'XZ',
  );
  if (!found) throw new Error('no XZ plane');
  return found.id;
}

/**
 * sk-1 (XY): circles of 10 mm at x 20 and 20 mm at x 60, none crossing the Y axis.
 * sk-2 (XY): a vertical line at x -10. sk-3 (XZ): a line (other plane).
 */
function scene(): ProjectDocument {
  const store = createDocumentStore(createDocument());
  store.dispatchBatch('Sketch 1 and 2', [
    createSketchCommand({ id: 'sk-1', activate: false }),
    ...circle('sk-1', '1', 20, 10),
    ...circle('sk-1', '2', 60, 20),
    createSketchCommand({ id: 'sk-2', activate: false }),
    ...line('sk-2', '1', -10, -20, -10, 20),
  ]);
  store.dispatchBatch('Sketch 3', [
    createSketchCommand({ id: 'sk-3', activate: false, planeId: xzPlaneId(store.getDocument()) }),
    ...line('sk-3', '2', 0, 0, 0, 30),
  ]);
  return store.getDocument();
}

const draft: RevolveDraft = {
  sketchId: 'sk-1',
  profileId: null,
  axis: { kind: 'base', axis: 'y' },
  angleMode: 'full',
  angleDeg: 360,
  angle2Deg: 0,
  flip: false,
  operation: 'new-body',
  targetBodyIds: [],
};

describe('Revolve takes a ghost sketch profile or axis (frame mt-15)', () => {
  const doc = scene();
  const ghosts = ['sk-1', 'sk-2', 'sk-3'];

  it('offers only ghost lines in the profile sketch plane as axes', () => {
    const sources = ghostAxisSources({
      doc,
      ghostSketchIds: ghosts,
      profileSketchId: 'sk-1',
      built: null,
    });
    expect(sources.map((s) => s.sketchId)).toEqual(['sk-2']);
    expect(sources[0]?.lines.map((l) => l.entityId)).toEqual(['l1']);
    // With no profile sketch yet every ghost line qualifies.
    const all = ghostAxisSources({
      doc,
      ghostSketchIds: ghosts,
      profileSketchId: null,
      built: null,
    });
    expect(all.map((s) => s.sketchId)).toEqual(['sk-2', 'sk-3']);
  });

  it('hits the nearest ghost line within 6 px and round-trips the hover key', () => {
    const sources = ghostAxisSources({
      doc,
      ghostSketchIds: ghosts,
      profileSketchId: 'sk-1',
      built: null,
    });
    const camera = defaultIsoCamera(createDefaultCamera());
    const viewport = { width: 800, height: 600 };
    const mid = projectSketchToCanvas({ x: -10, y: 0 }, viewport, camera, XY_PLANE_FRAME);
    expect(pickGhostAxisAt(sources, mid, camera, viewport)).toEqual({
      sketchId: 'sk-2',
      entityId: 'l1',
    });
    expect(pickGhostAxisAt(sources, { x: mid.x + 40, y: mid.y }, camera, viewport)).toBeNull();
    const hit = { sketchId: 'sk-2', entityId: 'l1' };
    expect(parseGhostAxisHoverKey(ghostAxisHoverKey(hit))).toEqual(hit);
    expect(parseGhostAxisHoverKey('ghost|a|b')).toBeNull();
    expect(parseGhostAxisHoverKey(null)).toBeNull();
  });

  it('a ghost profile click takes that sketch and exactly that profile, keeping a valid axis', () => {
    const patch = revolveProfilePickPatch(
      doc,
      draft,
      { sketchId: 'sk-1', regionId: 'profile-1' },
      { validateRevolveDraft, pickDefaultAxis },
    );
    expect(patch).toMatchObject({
      sketchId: 'sk-1',
      profileIds: ['profile-1'],
      ghostPick: true,
      axis: { kind: 'base', axis: 'y' },
    });
  });

  it('keeps an axis line of the old sketch as another sketch line and falls back when invalid', () => {
    const lineDraft: RevolveDraft = {
      ...draft,
      sketchId: 'sk-2',
      axis: { kind: 'line', entityId: 'l1' },
    };
    const patch = revolveProfilePickPatch(
      doc,
      lineDraft,
      { sketchId: 'sk-1', regionId: 'profile-1' },
      { validateRevolveDraft, pickDefaultAxis },
    );
    expect(patch.axis).toEqual({ kind: 'line', entityId: 'l1', sketchId: 'sk-2' });
    // A base axis that crosses the new profile is replaced by the default axis.
    const crossing = revolveProfilePickPatch(
      doc,
      { ...draft, axis: { kind: 'base', axis: 'x' } },
      { sketchId: 'sk-1', regionId: 'profile-1' },
      { validateRevolveDraft, pickDefaultAxis },
    );
    expect(crossing.axis).toEqual(pickDefaultAxis(doc, 'sk-1'));
  });

  it('a ghost line click sets the axis, marked with its sketch when it is another one', () => {
    expect(revolveAxisPickPatch(draft, { sketchId: 'sk-2', entityId: 'l1' })).toEqual({
      axis: { kind: 'line', entityId: 'l1', sketchId: 'sk-2' },
    });
    expect(revolveAxisPickPatch(draft, { sketchId: 'sk-1', entityId: 'l9' })).toEqual({
      axis: { kind: 'line', entityId: 'l9' },
    });
  });

  it('validates a picked subset and a coplanar foreign axis line', () => {
    const picked: RevolveDraft = {
      ...draft,
      profileIds: ['profile-1'],
      axis: { kind: 'line', entityId: 'l1', sketchId: 'sk-2' },
    };
    expect(validateRevolveDraft(doc, picked, false).ok).toBe(true);
    const onePicked = validateRevolveDraft(doc, picked, false);
    if (!onePicked.ok) throw new Error('expected ok');
    expect(onePicked.netAreaMm2).toBeCloseTo(Math.PI * 25, 3);
    // Nothing picked, and a line from another plane, are both refused.
    expect(validateRevolveDraft(doc, { ...picked, profileIds: [] }, false)).toEqual({
      ok: false,
      reason: 'Pick a closed profile first.',
    });
    const offPlane = validateRevolveDraft(
      doc,
      { ...picked, axis: { kind: 'line', entityId: 'l2', sketchId: 'sk-3' } },
      false,
    );
    expect(offPlane).toEqual({
      ok: false,
      reason: 'Revolve axis line must lie in the profile plane.',
    });
    expect(availableBaseAxesForSketch(doc, 'sk-1').some((a) => a.available)).toBe(true);
  });

  it('the tool preview carries only the picked profiles and the axis sketch (regression: it drew them all)', () => {
    const picked: RevolveDraft = {
      ...draft,
      profileIds: ['profile-2'],
      axis: { kind: 'line', entityId: 'l1', sketchId: 'sk-2' },
    };
    expect(revolveToolPreviewFeature(picked)).toMatchObject({
      profileIds: ['profile-2'],
      axis: { kind: 'line', entityId: 'l1', sketchId: 'sk-2' },
    });
    expect(revolveToolPreviewFeature({ ...picked, profileIds: undefined })).not.toHaveProperty(
      'profileIds',
    );
    expect(revolveToolPreviewFeature({ ...picked, profileIds: [] })).not.toHaveProperty(
      'profileIds',
    );
  });

  it('a stored feature matches its draft only with the same picks and axis sketch', () => {
    const feature = {
      id: 'rev-1',
      name: 'Revolve 1',
      suppressed: false,
      kind: 'revolve' as const,
      sketchId: 'sk-1',
      profileId: null,
      profileIds: ['profile-1'],
      axis: { kind: 'line' as const, entityId: 'l1', sketchId: 'sk-2' },
      angleMode: 'full' as const,
      angleDeg: 360,
      flip: false,
      operation: 'new-body' as const,
    };
    const same: RevolveDraft = {
      ...draft,
      profileIds: ['profile-1'],
      axis: { kind: 'line', entityId: 'l1', sketchId: 'sk-2' },
    };
    expect(revolveDraftMatchesFeature(same, feature)).toBe(true);
    expect(revolveDraftMatchesFeature({ ...same, profileIds: ['profile-2'] }, feature)).toBe(false);
    expect(revolveDraftMatchesFeature({ ...same, profileIds: undefined }, feature)).toBe(false);
    expect(
      revolveDraftMatchesFeature({ ...same, axis: { kind: 'line', entityId: 'l1' } }, feature),
    ).toBe(false);
  });

  it('revolves only the picked circle around the other sketch line in the kernel', async () => {
    const feature = {
      id: 'rev-1',
      name: 'Revolve 1',
      suppressed: false,
      kind: 'revolve' as const,
      sketchId: 'sk-1',
      profileId: null,
      profileIds: ['profile-1'],
      axis: { kind: 'line' as const, entityId: 'l1', sketchId: 'sk-2' },
      angleMode: 'full' as const,
      angleDeg: 360,
      flip: false,
      operation: 'new-body' as const,
    };
    const input = prepareKernelInput(doc, [feature]);
    const mapped = input.features[0];
    if (mapped?.kind !== 'revolve') throw new Error('expected a revolve feature');
    const prof = mapped.profileId ? input.profiles[mapped.profileId] : undefined;
    expect(prof?.loopsMm).toHaveLength(1);
    expect(prof?.areaMm2).toBeCloseTo(Math.PI * 25, 1);
    expect(mapped.axis.kind === 'line' && prof?.axisLinesMm?.[mapped.axis.entityId]).toEqual({
      startMm: { x: -10, y: -20 },
      endMm: { x: -10, y: 20 },
    });
    const result = await createFakeKernel().rebuild(input);
    expect(result.status).toBe('ok');
    // Pappus: 2 * pi * 30 mm (centroid to axis) * 25 pi mm2 for the 10 mm circle at x = 20.
    expect(result.shapes[0]?.volumeMm3).toBeCloseTo(2 * Math.PI * 30 * 25 * Math.PI, 1);
  });

  it('builds the canvas pick state: sources, hint, and nothing while re-editing or with no mod', () => {
    const updateDraft = vi.fn();
    const base = {
      doc,
      draft,
      editingFeatureId: null,
      updateDraft,
      mod: { validateRevolveDraft, pickDefaultAxis },
      ghostSketchIds: ghosts,
      built: null,
      hoveredKey: null,
      setHoveredKey: vi.fn(),
    };
    const state = buildRevolvePickState(base);
    expect(state.hint).toBe('pick a profile or axis');
    expect(state.binding?.ghosts?.sources.map((s) => s.sketchId)).toEqual(['sk-1']);
    expect(state.binding?.axes?.sources.map((s) => s.sketchId)).toEqual(['sk-2']);
    expect(state.binding?.active).toBe(false);
    state.binding?.ghosts?.onPick({ sketchId: 'sk-1', regionId: 'profile-2' });
    expect(updateDraft).toHaveBeenCalledWith(
      expect.objectContaining({ sketchId: 'sk-1', profileIds: ['profile-2'], ghostPick: true }),
    );
    state.binding?.axes?.onPick({ sketchId: 'sk-2', entityId: 'l1' });
    expect(updateDraft).toHaveBeenLastCalledWith({
      axis: { kind: 'line', entityId: 'l1', sketchId: 'sk-2' },
    });
    expect(buildRevolvePickState({ ...base, editingFeatureId: 'rev-1' }).binding).toBeNull();
    expect(buildRevolvePickState({ ...base, mod: null }).binding).toBeNull();
    expect(buildRevolvePickState({ ...base, draft: null }).binding).toBeNull();
    expect(buildRevolvePickState({ ...base, ghostSketchIds: [] }).binding).toBeNull();
  });

  it('after a ghost pick the draft sketch regions toggle on click and are not ghost sources', () => {
    const updateDraft = vi.fn();
    const picked: RevolveDraft = { ...draft, profileIds: ['profile-1'], ghostPick: true };
    const state = buildRevolvePickState({
      doc,
      draft: picked,
      editingFeatureId: null,
      updateDraft,
      mod: { validateRevolveDraft, pickDefaultAxis },
      ghostSketchIds: ['sk-1'],
      built: null,
      hoveredKey: null,
      setHoveredKey: vi.fn(),
    });
    expect(state.binding?.active).toBe(true);
    expect(state.binding?.ghosts).toBeUndefined();
    expect(state.binding?.pickedIds).toEqual(['profile-1']);
    state.binding?.onToggleRegion('profile-2');
    expect(updateDraft).toHaveBeenCalledWith({ profileIds: ['profile-1', 'profile-2'] });
  });
});
