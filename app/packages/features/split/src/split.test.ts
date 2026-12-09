import { describe, expect, it, vi } from 'vitest';
import { setOC } from 'replicad';
import initOpenCascade from 'replicad-opencascadejs';
import {
  addFeatureCommand,
  addNodeCommand,
  addSketchEntityCommand,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  findBasePlaneId,
  getComponentNode,
  type BodyNode,
  type ExtrudeFeature,
  type SplitFeature,
} from '@3da/core';
import { packProjectArchive, unpackProjectArchive } from '@3da/io';
import { createFakeKernel, type KernelProfile2D } from '@3da/kernel';
import { runRebuild } from '../../../kernel/src/occt-worker/solidRebuild';
import {
  createSolidSession,
  disposeSolidSession,
} from '../../../kernel/src/occt-worker/solidSession';
import {
  createSplitFeatureLoader,
  loadSplitFeature,
  type SplitFeatureModule,
} from '../../../app/src/split/splitFeatureLoader';
import { applySplitDraft, applySplitEdit, defaultSplitDraft } from './index';

function makeIdGen(prefix = 'id') {
  let n = 0;
  return (): string => {
    n += 1;
    return `${prefix}-${String(n)}`;
  };
}

function seedBoxDoc() {
  const nextId = makeIdGen('doc');
  const doc = createDocument({ idGenerator: nextId });
  const store = createDocumentStore(doc);
  const planeId = findBasePlaneId(doc, 'XY') ?? '';
  const sketchId = 'sk-box';
  store.dispatchBatch('Seed box sketch and extrude', [
    createSketchCommand({
      id: sketchId,
      name: 'Sketch 1',
      parentId: doc.activeComponentId,
      planeId,
      activate: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: 'p1',
      kind: 'point',
      xMm: 0,
      yMm: 0,
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: 'p2',
      kind: 'point',
      xMm: 30,
      yMm: 0,
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: 'p3',
      kind: 'point',
      xMm: 30,
      yMm: 20,
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: 'p4',
      kind: 'point',
      xMm: 0,
      yMm: 20,
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: 'l1',
      kind: 'line',
      startPointId: 'p1',
      endPointId: 'p2',
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: 'l2',
      kind: 'line',
      startPointId: 'p2',
      endPointId: 'p3',
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: 'l3',
      kind: 'line',
      startPointId: 'p3',
      endPointId: 'p4',
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: 'l4',
      kind: 'line',
      startPointId: 'p4',
      endPointId: 'p1',
      construction: false,
    }),
    addFeatureCommand(doc.activeComponentId, {
      id: 'ex-1',
      name: 'Extrude 1',
      suppressed: false,
      kind: 'extrude',
      sketchId,
      profileId: null,
      distanceMm: 10,
      direction: 'positive',
    }),
    addNodeCommand({
      id: 'body-1',
      kind: 'body',
      name: 'Extrude 1',
      parentId: doc.activeComponentId,
      visible: true,
      locked: false,
      sourceFeatureId: 'ex-1',
    }),
  ]);
  return { store, componentId: doc.activeComponentId, nextId };
}

function makeBoxProfile(id: string): KernelProfile2D {
  return {
    id,
    closed: true,
    boundsMm: { minX: 0, minY: 0, maxX: 30, maxY: 20 },
    loopsMm: [
      {
        pointsMm: [
          { x: 0, y: 0 },
          { x: 30, y: 0 },
          { x: 30, y: 20 },
          { x: 0, y: 20 },
        ],
      },
    ],
  };
}

function bodiesIn(
  doc: ReturnType<ReturnType<typeof createDocumentStore>['getDocument']>,
): BodyNode[] {
  return Object.values(doc.nodes).filter((n): n is BodyNode => n.kind === 'body');
}

describe('Split body feature', () => {
  it('adds a Split feature + two BodyNodes in one undo step, supports keep a/b, and round-trips .3da', () => {
    const { store, componentId, nextId } = seedBoxDoc();
    const before = store.getDocument();
    const depthBefore = store.getHistorySnapshot().undoDepth;

    const applied = applySplitDraft(store, defaultSplitDraft('ex-1', 'YZ', 10), nextId);
    expect(applied).not.toBeNull();
    expect(store.getHistorySnapshot().undoDepth).toBe(depthBefore + 1);
    const featureId = applied?.featureId ?? '';
    expect(applied?.resultIds).toEqual([`${featureId}.A`, `${featureId}.B`]);

    const after = store.getDocument();
    const comp = getComponentNode(after, componentId);
    expect(comp?.features.map((f) => f.name)).toEqual(['Extrude 1', 'Split 1']);
    expect(comp?.features[1]).toEqual({
      id: featureId,
      name: 'Split 1',
      suppressed: false,
      kind: 'split',
      bodyId: 'ex-1',
      tool: { kind: 'plane', plane: 'YZ', offsetMm: 10 },
      keep: 'both',
    });
    const outBodies = bodiesIn(after);
    expect(outBodies.map((b) => [b.name, b.sourceFeatureId])).toEqual([
      ['Extrude 1', `${featureId}.A`],
      ['Extrude 1 (2)', `${featureId}.B`],
    ]);

    // .3da project archive round-trip preserves SplitFeature and split BodyNodes; corrupt split is rejected.
    const bytes = packProjectArchive({ document: after });
    const unpacked = unpackProjectArchive(bytes);
    expect(unpacked.document).toEqual(after);

    const corruptDoc = structuredClone(after) as unknown as {
      nodes: Record<string, { kind: string; features?: unknown[] }>;
    };
    const corruptComp = corruptDoc.nodes[componentId];
    if (corruptComp?.features?.[1]) {
      (corruptComp.features[1] as { keep: string }).keep = 'neither';
    }
    const corruptBytes = packProjectArchive({
      document: corruptDoc as unknown as typeof after,
    });
    expect(() => unpackProjectArchive(corruptBytes)).toThrow(/invalid split feature/i);

    // One undo restores the exact pre-split document; redo restores the split.
    expect(store.undo()).toBe('document');
    expect(store.getDocument()).toEqual(before);
    expect(store.redo()).toBe('document');
    expect(store.getDocument()).toEqual(after);

    // keep: 'a' and keep: 'b' produce one body and increment Split N; invalid inputs return null.
    const keepA = applySplitDraft(
      store,
      { ...defaultSplitDraft(`${featureId}.A`, 'XY', 5), keep: 'a' },
      nextId,
    );
    expect(keepA?.resultIds).toEqual([`${keepA?.featureId ?? ''}.A`]);
    expect(getComponentNode(store.getDocument(), componentId)?.features.at(-1)?.name).toBe(
      'Split 2',
    );
    const keepB = applySplitDraft(
      store,
      { ...defaultSplitDraft(`${featureId}.B`, 'XZ', 5), keep: 'b' },
      nextId,
    );
    expect(keepB?.resultIds).toEqual([`${keepB?.featureId ?? ''}.B`]);
    expect(applySplitDraft(store, defaultSplitDraft('', 'YZ', 10), nextId)).toBeNull();
    expect(applySplitDraft(store, defaultSplitDraft('ex-1', 'YZ', Number.NaN), nextId)).toBeNull();
  });

  it('re-edits a Split plane and offset in one undo step without touching its bodies', () => {
    const { store, componentId, nextId } = seedBoxDoc();
    const draft = defaultSplitDraft('ex-1', 'YZ', 10);
    const applied = applySplitDraft(store, draft, nextId);
    const featureId = applied?.featureId ?? '';
    const bodiesBefore = bodiesIn(store.getDocument()).map((b) => b.id);
    const depth = store.getHistorySnapshot().undoDepth;

    expect(applySplitEdit(store, featureId, { ...draft, plane: 'XZ', offsetMm: 5 })).toBe(true);
    expect(store.getHistorySnapshot().undoDepth).toBe(depth + 1);
    const row = getComponentNode(store.getDocument(), componentId)?.features.find(
      (f): f is SplitFeature => f.id === featureId,
    );
    expect(row?.tool).toEqual({ kind: 'plane', plane: 'XZ', offsetMm: 5 });
    expect(row?.keep).toBe('both');
    expect(bodiesIn(store.getDocument()).map((b) => b.id)).toEqual(bodiesBefore);

    expect(store.undo()).toBe('document');
    const undone = getComponentNode(store.getDocument(), componentId)?.features.find(
      (f): f is SplitFeature => f.id === featureId,
    );
    expect(undone?.tool).toEqual({ kind: 'plane', plane: 'YZ', offsetMm: 10 });
    expect(applySplitEdit(store, featureId, { ...draft, offsetMm: Number.NaN })).toBe(false);
  });

  it('supports Face and Body split modes with undo, edit, self-body rejection, and .3da round-trip', () => {
    const { store, componentId, nextId } = seedBoxDoc();
    const faceDraft = {
      ...defaultSplitDraft('ex-1', 'YZ', -3),
      toolKind: 'face' as const,
      face: { kind: 'face' as const, featureId: 'ex-1', role: 'top' },
      faceLabel: 'Extrude 1 · top face',
    };
    const faceApplied = applySplitDraft(store, faceDraft, nextId);
    expect(faceApplied).not.toBeNull();
    const faceId = faceApplied?.featureId ?? '';

    const bodyDraft = {
      ...defaultSplitDraft(`${faceId}.A`),
      toolKind: 'body' as const,
      toolBodyId: `${faceId}.B`,
      keep: 'a' as const,
    };
    expect(applySplitDraft(store, { ...bodyDraft, toolBodyId: null }, nextId)).toBeNull();
    expect(applySplitDraft(store, { ...bodyDraft, toolBodyId: `${faceId}.A` }, nextId)).toBeNull();
    const bodyApplied = applySplitDraft(store, bodyDraft, nextId);
    expect(bodyApplied).not.toBeNull();
    const bodySplitId = bodyApplied?.featureId ?? '';

    const after = store.getDocument();
    const features = getComponentNode(after, componentId)?.features ?? [];
    expect(features.find((f) => f.id === faceId)).toMatchObject({
      kind: 'split',
      tool: { kind: 'face', face: { kind: 'face', featureId: 'ex-1', role: 'top' }, offsetMm: -3 },
    });
    expect(features.find((f) => f.id === bodySplitId)).toMatchObject({
      kind: 'split',
      tool: { kind: 'body', toolBodyId: `${faceId}.B` },
      keep: 'a',
    });

    const unpacked = unpackProjectArchive(packProjectArchive({ document: after }));
    expect(unpacked.document).toEqual(after);

    expect(applySplitEdit(store, faceId, { ...faceDraft, offsetMm: -5 })).toBe(true);
    expect(
      getComponentNode(store.getDocument(), componentId)?.features.find((f) => f.id === faceId),
    ).toMatchObject({
      tool: { kind: 'face', face: { kind: 'face', featureId: 'ex-1', role: 'top' }, offsetMm: -5 },
    });
    expect(store.undo()).toBe('document');
    expect(store.getDocument()).toEqual(after);
  });

  it('replays FakeKernel splits (A + B = original, .A/.B ids, keep a/b, miss error, suppress)', async () => {
    const kernel = createFakeKernel();
    const extrude: ExtrudeFeature = {
      id: 'ex-1',
      name: 'Extrude 1',
      suppressed: false,
      kind: 'extrude',
      sketchId: 'sk-1',
      profileId: null,
      distanceMm: 10,
      direction: 'positive',
    };
    const split = (
      plane: 'XY' | 'XZ' | 'YZ',
      offsetMm: number,
      keep: 'both' | 'a' | 'b' = 'both',
      suppressed = false,
    ): SplitFeature => ({
      id: 'sp-1',
      name: 'Split 1',
      suppressed,
      kind: 'split',
      bodyId: 'ex-1',
      tool: { kind: 'plane', plane, offsetMm },
      keep,
    });
    const profiles = { 'sk-1': makeBoxProfile('sk-1') };

    // YZ at 10 mm splits 30x20x10 (6000 mm^3) into A=[10..30] (4000) and B=[0..10] (2000).
    const yzBoth = await kernel.rebuild({ profiles, features: [extrude, split('YZ', 10, 'both')] });
    expect(yzBoth.status).toBe('ok');
    expect(yzBoth.shapes).toHaveLength(2);
    expect(yzBoth.shapes.map((s) => s.featureId)).toEqual(['sp-1.A', 'sp-1.B']);
    expect(yzBoth.shapes[0]?.volumeMm3).toBeCloseTo(4000, 4);
    expect(yzBoth.shapes[1]?.volumeMm3).toBeCloseTo(2000, 4);
    expect((yzBoth.shapes[0]?.volumeMm3 ?? 0) + (yzBoth.shapes[1]?.volumeMm3 ?? 0)).toBeCloseTo(
      6000,
      4,
    );

    // XY at 4 mm and XZ at 5 mm conserve total volume.
    const xyBoth = await kernel.rebuild({ profiles, features: [extrude, split('XY', 4, 'both')] });
    expect(xyBoth.shapes.map((s) => s.volumeMm3)).toEqual([3600, 2400]);
    const xzBoth = await kernel.rebuild({ profiles, features: [extrude, split('XZ', 5, 'both')] });
    expect(xzBoth.shapes.map((s) => s.volumeMm3)).toEqual([4500, 1500]);

    // keep 'a' and keep 'b' drop the opposite side.
    const onlyA = await kernel.rebuild({ profiles, features: [extrude, split('YZ', 10, 'a')] });
    expect(onlyA.shapes.map((s) => [s.featureId, s.volumeMm3])).toEqual([['sp-1.A', 4000]]);
    const onlyB = await kernel.rebuild({ profiles, features: [extrude, split('YZ', 10, 'b')] });
    expect(onlyB.shapes.map((s) => [s.featureId, s.volumeMm3])).toEqual([['sp-1.B', 2000]]);

    // A plane that misses the body marks the feature failed and keeps the last-good solid.
    const missed = await kernel.rebuild({ profiles, features: [extrude, split('YZ', 50, 'both')] });
    expect(missed.status).toBe('rolled-back');
    expect(missed.rolledBackToLastGood).toBe(true);
    expect(missed.error?.message).toBe('plane does not cross the body');
    expect(missed.featureReports.find((r) => r.featureId === 'sp-1')).toMatchObject({
      status: 'failed',
      message: 'plane does not cross the body',
    });
    expect(missed.shapes).toHaveLength(1);
    expect(missed.shapes[0]?.volumeMm3).toBeCloseTo(2000, 4);

    // Suppressing restores the single 6000 mm^3 solid.
    const suppressed = await kernel.rebuild({
      profiles,
      features: [extrude, split('YZ', 10, 'both', true)],
    });
    expect(suppressed.status).toBe('ok');
    expect(suppressed.shapes).toHaveLength(1);
    expect(suppressed.shapes[0]?.volumeMm3).toBeCloseTo(6000, 4);
  });

  it('replays real OCCT WASM split across YZ and XZ, keep a/b, and miss rollback', async () => {
    setOC(await initOpenCascade());
    const session = createSolidSession();
    const profiles = { 'sk-1': makeBoxProfile('sk-1') };
    const extrude: ExtrudeFeature = {
      id: 'ex-1',
      name: 'Extrude 1',
      suppressed: false,
      kind: 'extrude',
      sketchId: 'sk-1',
      profileId: null,
      distanceMm: 10,
      direction: 'positive',
    };
    const makeSplit = (
      plane: 'XY' | 'XZ' | 'YZ',
      offsetMm: number,
      keep: 'both' | 'a' | 'b',
    ): SplitFeature => ({
      id: 'sp-1',
      name: 'Split 1',
      suppressed: false,
      kind: 'split',
      bodyId: 'ex-1',
      tool: { kind: 'plane', plane, offsetMm },
      keep,
    });

    const yz = runRebuild(session, { profiles, features: [extrude, makeSplit('YZ', 10, 'both')] });
    expect(yz.status).toBe('ok');
    expect(yz.shapes.map((s) => s.featureId)).toEqual(['sp-1.A', 'sp-1.B']);
    expect(yz.shapes[0]?.volumeMm3).toBeCloseTo(4000, 2);
    expect(yz.shapes[1]?.volumeMm3).toBeCloseTo(2000, 2);

    // XZ uses +Y normal in 3DAnywhere (not replicad's -Y default), so y >= 5 is A (4500) and y <= 5 is B (1500).
    const xz = runRebuild(session, { profiles, features: [extrude, makeSplit('XZ', 5, 'both')] });
    expect(xz.status).toBe('ok');
    expect(xz.shapes[0]?.volumeMm3).toBeCloseTo(4500, 2);
    expect(xz.shapes[1]?.volumeMm3).toBeCloseTo(1500, 2);

    const keepA = runRebuild(session, { profiles, features: [extrude, makeSplit('YZ', 10, 'a')] });
    expect(keepA.shapes.map((s) => s.featureId)).toEqual(['sp-1.A']);
    expect(keepA.shapes[0]?.volumeMm3).toBeCloseTo(4000, 2);

    const miss = runRebuild(session, {
      profiles,
      features: [extrude, makeSplit('YZ', 50, 'both')],
    });
    expect(miss.status).toBe('rolled-back');
    expect(miss.rolledBackToLastGood).toBe(true);
    expect(miss.error?.message).toBe('plane does not cross the body');
    expect(miss.featureReports.find((r) => r.featureId === 'sp-1')).toMatchObject({
      status: 'failed',
      message: 'plane does not cross the body',
    });
    expect(miss.shapes[0]?.volumeMm3).toBeCloseTo(4000, 2);
    disposeSolidSession(session);
  }, 30_000);

  it('caches the lazy splitFeature loader and retries after failure', async () => {
    const fakeMod = { applySplitDraft: vi.fn() } as unknown as SplitFeatureModule;
    const importer = vi
      .fn<() => Promise<SplitFeatureModule>>()
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce(fakeMod);
    const loader = createSplitFeatureLoader(importer);
    await expect(loader.load()).rejects.toThrow('network');
    expect(loader.getLoaded()).toBeNull();
    const p1 = loader.load();
    const p2 = loader.load();
    expect(p1).toBe(p2);
    await expect(p1).resolves.toBe(fakeMod);
    expect(loader.getLoaded()).toBe(fakeMod);

    const real = await loadSplitFeature();
    expect(typeof real.applySplitDraft).toBe('function');
    expect(typeof real.SplitPanel).toBe('function');
  });

  it('unlocks Keep and target Body on Split edit with Outliner BodyNode sync, 1 undo step, and downstream OCCT rebuild', async () => {
    const { store, componentId, nextId } = seedBoxDoc();
    store.dispatchBatch('Add second body', [
      addFeatureCommand(componentId, {
        id: 'ex-2',
        name: 'Extrude 2',
        suppressed: false,
        kind: 'extrude',
        sketchId: 'sk-box',
        profileId: null,
        distanceMm: 20,
        direction: 'positive',
      }),
      addNodeCommand({
        id: 'body-2',
        kind: 'body',
        name: 'Extrude 2',
        parentId: componentId,
        visible: true,
        locked: false,
        sourceFeatureId: 'ex-2',
      }),
    ]);
    const initialDraft = defaultSplitDraft('ex-1', 'YZ', 10, 'both');
    const applied = applySplitDraft(store, initialDraft, nextId);
    const featureId = applied?.featureId ?? '';
    const afterSplit = store.getDocument();

    // Switch Keep both -> a -> b -> both in 1 undo step each, syncing BodyNodes cleanly.
    const d1 = store.getHistorySnapshot().undoDepth;
    expect(applySplitEdit(store, featureId, { ...initialDraft, keep: 'a' }, nextId)).toBe(true);
    expect(store.getHistorySnapshot().undoDepth).toBe(d1 + 1);
    expect(bodiesIn(store.getDocument()).map((b) => b.sourceFeatureId)).toEqual([
      'ex-2',
      `${featureId}.A`,
    ]);
    expect(applySplitEdit(store, featureId, { ...initialDraft, keep: 'b' }, nextId)).toBe(true);
    expect(bodiesIn(store.getDocument()).map((b) => b.sourceFeatureId)).toEqual([
      'ex-2',
      `${featureId}.B`,
    ]);
    expect(applySplitEdit(store, featureId, { ...initialDraft, keep: 'both' }, nextId)).toBe(true);
    expect(bodiesIn(store.getDocument()).map((b) => b.sourceFeatureId)).toEqual([
      'ex-2',
      `${featureId}.A`,
      `${featureId}.B`,
    ]);

    // Undo back to initial split state.
    expect(store.undo()).toBe('document');
    expect(store.undo()).toBe('document');
    expect(store.undo()).toBe('document');
    expect(store.getDocument()).toEqual(afterSplit);

    // Switch target Body from ex-1 to ex-2 and Keep to 'a' in 1 undo step.
    expect(
      applySplitEdit(store, featureId, { ...initialDraft, bodyId: 'ex-2', keep: 'a' }, nextId),
    ).toBe(true);
    const switched = store.getDocument();
    const spRow = getComponentNode(switched, componentId)?.features.find(
      (f): f is SplitFeature => f.id === featureId,
    );
    expect(spRow?.bodyId).toBe('ex-2');
    expect(spRow?.keep).toBe('a');
    expect(bodiesIn(switched).map((b) => [b.name, b.sourceFeatureId])).toEqual([
      ['Extrude 1', 'ex-1'],
      ['Extrude 2', `${featureId}.A`],
    ]);
    expect(store.undo()).toBe('document');
    expect(store.getDocument()).toEqual(afterSplit);
    expect(store.redo()).toBe('document');
    expect(store.getDocument()).toEqual(switched);

    // Real OCCT WASM rebuild after switching Body + Keep with a downstream Move on split output.
    setOC(await initOpenCascade());
    const session = createSolidSession();
    const compFeatures = getComponentNode(switched, componentId)?.features ?? [];
    const rebuilt = runRebuild(session, {
      profiles: { 'sk-box': makeBoxProfile('sk-box') },
      features: [
        ...compFeatures,
        {
          id: 'mv-after-split',
          name: 'Move 1',
          suppressed: false,
          kind: 'move',
          targetKind: 'solid',
          targetIds: [`${featureId}.A`],
          deltaMm: { x: 50, y: 0, z: 0 },
        },
      ],
    });
    expect(rebuilt.status).toBe('ok');
    expect(rebuilt.shapes).toHaveLength(2);
    const movedPiece = rebuilt.shapes.find((s) => s.featureId === `${featureId}.A`);
    expect(movedPiece?.boundingBoxMm.min.x).toBeCloseTo(60, 1);
    expect(movedPiece?.volumeMm3).toBeCloseTo(8000, 1);
    disposeSolidSession(session);
  }, 30_000);

  it('applies a tilted Face split on the body itself, preserves tilt across archive & undo', async () => {
    const { store, nextId } = seedBoxDoc();
    const tiltedDraft = {
      ...defaultSplitDraft('ex-1', 'YZ', -5, 'both'),
      toolKind: 'face' as const,
      face: { kind: 'face' as const, featureId: 'ex-1', role: 'cap:end' },
      faceLabel: 'Extrude 1 · top face',
      tiltUDeg: 15,
      tiltVDeg: -5,
    };
    const applied = applySplitDraft(store, tiltedDraft, nextId);
    expect(applied).not.toBeNull();
    const featureId = applied?.featureId ?? '';
    const sp = getComponentNode(
      store.getDocument(),
      store.getDocument().activeComponentId,
    )?.features.find((f): f is SplitFeature => f.id === featureId);
    expect(sp?.tool).toEqual({
      kind: 'face',
      face: { kind: 'face', featureId: 'ex-1', role: 'cap:end' },
      offsetMm: -5,
      tiltUDeg: 15,
      tiltVDeg: -5,
    });

    const reopened = unpackProjectArchive(
      packProjectArchive({ document: store.getDocument(), savedAt: 1 }),
    );
    const reopenedSp = getComponentNode(
      reopened.document,
      reopened.document.activeComponentId,
    )?.features.find((f): f is SplitFeature => f.id === featureId);
    expect(reopenedSp?.tool).toEqual(sp?.tool);

    setOC(await initOpenCascade());
    const session = createSolidSession();
    const rebuilt = runRebuild(session, {
      profiles: { 'sk-box': makeBoxProfile('sk-box') },
      features:
        getComponentNode(store.getDocument(), store.getDocument().activeComponentId)?.features ??
        [],
    });
    expect(rebuilt.status).toBe('ok');
    expect(rebuilt.shapes).toHaveLength(2);
    const total = rebuilt.shapes.reduce((acc, s) => acc + s.volumeMm3, 0);
    expect(total).toBeCloseTo(6000, 0);
    disposeSolidSession(session);

    expect(store.undo()).toBe('document');
    expect(
      getComponentNode(store.getDocument(), store.getDocument().activeComponentId)?.features.some(
        (f) => f.kind === 'split',
      ),
    ).toBe(false);
  }, 30_000);
});
